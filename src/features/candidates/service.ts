import { uniqueSuffix } from "@/lib/id-generator";
import { privateStorage } from "@/server/storage";
import "server-only";

import type { z } from "zod";
import { can, officeScope, isSuperAdmin } from "@/lib/authorization";
import { toAppRole } from "@/lib/roles";
import { AppError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import type { AwaitedSession } from "@/lib/types";
import type { candidateCreateSchema } from "./schemas";

type CandidateInput = z.infer<typeof candidateCreateSchema>;

export async function createCandidate(
  input: CandidateInput,
  session: NonNullable<AwaitedSession>,
) {
  const roleName = session.user.role?.name || "";
  const appRole = toAppRole(roleName);
  const isSuper = appRole === "SUPER_ADMIN";
  const isManager = appRole === "PROCESSING_OFFICER";
  const isFrontDesk = appRole === "CALL_CENTER";

  const canCreate = isSuper || isManager || isFrontDesk || (await can(session, "call-center", "Add")) || (await can(session, "files", "create"));
  if (!canCreate) {
    throw new AppError("FORBIDDEN", "Add permission is required to create candidate.", 403);
  }

  const identifiers = [
    { phone: input.phone },
    ...(input.passportNo ? [{ passportNo: input.passportNo }] : []),
    ...(input.nationalId ? [{ nationalId: input.nationalId }] : []),
  ];
  const duplicate = await prisma.candidate.findFirst({
    where: { OR: identifiers },
    include: {
      files: {
        where: { status: "ACTIVE" },
        select: { fileNo: true, country: true, agent: true },
      },
    },
  });
  if (duplicate) {
    const activeFile = duplicate.files.find(
      (f) => f.agent && !/^(direct|direct office|direct walk-in)$/i.test(f.agent)
    );
    if (activeFile) {
      throw new AppError(
        "DUPLICATE_CANDIDATE",
        `Candidate with this passport/NID already exists (${duplicate.candidateNo}) and is actively in progress for ${activeFile.country} under Agent "${activeFile.agent}". Cannot register under another agent while an active file is running!`,
        409
      );
    }
    throw new AppError(
      "DUPLICATE_CANDIDATE",
      `A candidate already exists as ${duplicate.candidateNo}.`,
      409,
    );
  }

  const { alternatePhones, ...candidateInput } = input;
  const suffix = `${Date.now().toString().slice(-6)}${uniqueSuffix(4)}`;

  // If Processing Manager creates, strictly assign to their own desk/profile
  const targetAssignedToId = isManager
    ? session.userId
    : (input as any).assignedToId || session.userId;
  const targetAccountantId = (input as any).assignedAccountantId || null;

  return prisma.$transaction(async (tx) => {
    const candidate = await tx.candidate.create({
      data: {
        candidateNo: `CAN-${suffix}`,
        registrationNo: `REG-${suffix}`,
        ...candidateInput,
        officeId: session.user.officeId,
        createdById: session.userId,
        assignedToId: targetAssignedToId,
        assignedAccountantId: targetAccountantId,
        status: "VERIFIED",
        phones: {
          create: [
            { phone: input.phone, isPrimary: true },
            ...alternatePhones.map((phone) => ({ phone, isPrimary: false })),
          ],
        },
      },
    });

    if (candidateInput.preferredCountry) {
      const countryNormalized = candidateInput.preferredCountry.includes("Saudi")
        ? "Saudi Arabia"
        : candidateInput.preferredCountry.includes("Dubai")
          ? "Dubai"
          : candidateInput.preferredCountry;
      const fileNo = `FILE-${uniqueSuffix(8)}`;

      const pf = await tx.processingFile.create({
        data: {
          fileNo,
          candidateId: candidate.id,
          country: countryNormalized,
          currentStage: "Passport Entry",
          status: "ACTIVE",
          profession: candidateInput.profession || "General Worker",
          agent: candidateInput.source || "Direct",
          assignedToId: targetAssignedToId,
          officeId: candidate.officeId ?? session.user.officeId,
        },
      });

      if (targetAssignedToId) {
        await tx.fileAssignment.create({
          data: {
            fileId: pf.id,
            officerId: targetAssignedToId,
            assignedBy: session.userId,
            reason: isManager ? "Initial candidate registration by processing manager" : "Assigned upon candidate creation",
          },
        });
      }
    }
    await tx.activityLog.create({
      data: {
        userId: session.userId,
        module: "Candidate",
        recordId: candidate.id,
        action: "CREATE",
        summary: `Registered ${candidate.candidateNo}`,
      },
    });
    await tx.auditLog.create({
      data: {
        userId: session.userId,
        role: session.user.role.name,
        module: "Candidate",
        recordId: candidate.id,
        action: "CREATE",
        newValue: {
          candidateNo: candidate.candidateNo,
          fullName: candidate.fullName,
          phone: candidate.phone,
        },
        correlationId: crypto.randomUUID(),
      },
    });
    return candidate;
  });
}

export async function listCandidates(
  input: { skip: number; take: number; q?: string },
  session: NonNullable<AwaitedSession>,
) {
  if (!(await can(session, "call-center", "View"))) {
    throw new AppError("FORBIDDEN", "View permission is required.", 403);
  }
  const roleName = session.user.role?.name || "";
  const appRole = toAppRole(roleName);
  const isProcessingOfficer = appRole === "PROCESSING_OFFICER";

  const deskFilter = isProcessingOfficer
    ? {
        OR: [
          { assignedToId: session.userId },
          { createdById: session.userId },
          { assignedToId: null },
        ],
      }
    : appRole === "CALL_CENTER"
      ? { createdById: session.userId }
      : {};

  const where = {
    ...officeScope(session),
    ...deskFilter,
    ...(input.q
      ? {
          OR: [
            { candidateNo: { contains: input.q } },
            { fullName: { contains: input.q } },
            { phone: { contains: input.q } },
            { passportNo: { contains: input.q } },
          ],
        }
      : {}),
  };
  const [data, total] = await Promise.all([
    prisma.candidate.findMany({
      where,
      skip: input.skip,
      take: input.take,
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        candidateNo: true,
        registrationNo: true,
        fullName: true,
        phone: true,
        passportNo: true,
        profession: true,
        preferredCountry: true,
        status: true,
        createdAt: true,
        _count: { select: { files: true } },
      },
    }),
    prisma.candidate.count({ where }),
  ]);
  return { data, total };
}

export async function assignCandidate(
  input: {
    candidateId: string;
    assignedToId?: string | null;
    assignedAccountantId?: string | null;
    reason?: string;
  },
  session: NonNullable<AwaitedSession>,
) {
  const isSuper = session.user.role.name === "Super Administrator";
  if (!isSuper && !(await can(session, "call-center", "assign")) && !(await can(session, "payment-collection", "assign"))) {
    throw new AppError("FORBIDDEN", "You do not have permission to assign candidate portfolios.", 403);
  }

  const candidate = await prisma.candidate.findFirst({
    where: { id: input.candidateId, ...officeScope(session) },
    include: { files: true },
  });

  if (!candidate) {
    throw new AppError("NOT_FOUND", "Candidate not found in your office scope.", 404);
  }

  let targetOfficerName = "";
  if (input.assignedToId) {
    const targetOfficer = await prisma.user.findFirst({
      where: { id: input.assignedToId, status: "ACTIVE", ...officeScope(session) },
    });
    if (!targetOfficer) {
      throw new AppError("OFFICER_NOT_FOUND", "Processing manager/officer not found or inactive.", 404);
    }
    targetOfficerName = targetOfficer.name;
  }

  let targetAccountantName = "";
  if (input.assignedAccountantId) {
    const targetAccountant = await prisma.user.findFirst({
      where: { id: input.assignedAccountantId, status: "ACTIVE", ...officeScope(session) },
    });
    if (!targetAccountant) {
      throw new AppError("ACCOUNTANT_NOT_FOUND", "Target accountant not found or inactive.", 404);
    }
    targetAccountantName = targetAccountant.name;
  }

  return prisma.$transaction(async (tx) => {
    const updateData: { assignedToId?: string | null; assignedAccountantId?: string | null } = {};
    if (input.assignedToId !== undefined) {
      updateData.assignedToId = input.assignedToId;
    }
    if (input.assignedAccountantId !== undefined) {
      updateData.assignedAccountantId = input.assignedAccountantId;
    }

    const updatedCandidate = await tx.candidate.update({
      where: { id: candidate.id },
      data: updateData,
    });

    if (input.assignedToId !== undefined) {
      for (const file of candidate.files) {
        await tx.processingFile.update({
          where: { id: file.id },
          data: {
            assignedToId: input.assignedToId,
            claimedAt: input.assignedToId ? new Date() : null,
          },
        });

        await tx.fileAssignment.updateMany({
          where: { fileId: file.id, endedAt: null },
          data: { endedAt: new Date() },
        });

        if (input.assignedToId) {
          await tx.fileAssignment.create({
            data: {
              fileId: file.id,
              officerId: input.assignedToId,
              assignedBy: session.userId,
              reason: input.reason || `Assigned to ${targetOfficerName} by ${session.user.name}`,
            },
          });
        }
      }
    }

    await tx.activityLog.create({
      data: {
        userId: session.userId,
        module: "Candidate",
        recordId: candidate.id,
        action: "PORTFOLIO_ASSIGNED",
        summary: `Portfolio updated: Manager (${targetOfficerName || "Unassigned"}), Accountant (${targetAccountantName || "Unassigned"})`,
      },
    });

    await tx.auditLog.create({
      data: {
        userId: session.userId,
        role: session.user.role.name,
        module: "Candidate",
        recordId: candidate.id,
        action: "ASSIGN_PORTFOLIO",
        newValue: updateData,
        correlationId: crypto.randomUUID(),
      },
    });

    return updatedCandidate;
  });
}


/**
 * Permanently deletes a candidate with everything that hangs off them (files and their stage records, documents, interviews, calls).
 * Super Administrator only. Payments, receipts and refunds linked to the candidate are deleted too;
 * the audit log entry records how many were removed. Everything runs in one transaction, so a failure leaves the data exactly as it was.
 */
export async function deleteCandidatePermanently(
  candidateId: string,
  session: NonNullable<AwaitedSession>,
  db: Pick<typeof prisma, "$transaction"> = prisma,
) {
  if (toAppRole(session.user.role?.name || "") !== "SUPER_ADMIN") {
    throw new AppError("FORBIDDEN", "Only a Super Administrator can delete a candidate.", 403);
  }
  const candidate = await prisma.candidate.findUnique({
    where: { id: candidateId },
    select: { id: true, candidateNo: true, fullName: true, files: { select: { id: true } } },
  });
  if (!candidate) throw new AppError("NOT_FOUND", "Candidate not found.", 404);
  const fileIds = candidate.files.map((f) => f.id);

  const storedKeys: string[] = [];
  try {
    await db.$transaction(async (tx) => {
      const fileScope = fileIds.length ? [{ fileId: { in: fileIds } }] : [];
      const payments = await tx.payment.findMany({
        where: { OR: [{ candidateId }, ...fileScope] },
        select: { id: true },
      });
      const paymentIds = payments.map((p) => p.id);
      if (paymentIds.length) {
        await tx.refund.deleteMany({ where: { paymentId: { in: paymentIds } } });
        await tx.paymentReceipt.deleteMany({ where: { paymentId: { in: paymentIds } } });
        await tx.paymentItem.deleteMany({ where: { paymentId: { in: paymentIds } } });
        await tx.payment.deleteMany({ where: { id: { in: paymentIds } } });
      }
      const docs = await tx.document.findMany({
        where: { OR: [{ candidateId }, ...fileScope] },
        select: { id: true, versions: { select: { storedObjectId: true, storedObject: { select: { objectKey: true } } } } },
      });
      const docIds = docs.map((d) => d.id);
      const storedIds = [...new Set(docs.flatMap((d) => d.versions.map((v) => v.storedObjectId)))];
      docs.forEach((d) => d.versions.forEach((v) => storedKeys.push(v.storedObject.objectKey)));
      if (docIds.length) {
        await tx.documentHistory.deleteMany({ where: { documentId: { in: docIds } } });
        await tx.documentVerification.deleteMany({ where: { documentId: { in: docIds } } });
        await tx.documentVersion.deleteMany({ where: { documentId: { in: docIds } } });
        await tx.document.deleteMany({ where: { id: { in: docIds } } });
      }
      if (storedIds.length) await tx.storedObject.deleteMany({ where: { id: { in: storedIds } } });

      if (fileIds.length) {
        const byFile = { fileId: { in: fileIds } };
        await tx.passportProcess.deleteMany({ where: byFile });
        await tx.medicalProcess.deleteMany({ where: byFile });
        await tx.mofaProcess.deleteMany({ where: byFile });
        await tx.takamulProcess.deleteMany({ where: byFile });
        await tx.biometricProcess.deleteMany({ where: byFile });
        await tx.policeClearance.deleteMany({ where: byFile });
        await tx.visaProcess.deleteMany({ where: byFile });
        await tx.manpowerProcess.deleteMany({ where: byFile });
        await tx.flightPassenger.deleteMany({ where: byFile });
        await tx.holdReturn.deleteMany({ where: byFile });
        await tx.reprocessRequest.deleteMany({ where: byFile });
        await tx.processingFile.deleteMany({ where: { id: { in: fileIds } } });
      }
      await tx.interview.deleteMany({ where: { candidateId } });
      await tx.workCall.deleteMany({ where: { candidateId } });
      await tx.candidate.delete({ where: { id: candidateId } });
      await tx.auditLog.create({
        data: {
          userId: session.userId,
          role: session.user.role.name,
          module: "Candidate",
          recordId: candidateId,
          action: "DELETE",
          oldValue: { candidateNo: candidate.candidateNo, fullName: candidate.fullName, files: fileIds.length, documents: docIds.length, payments: paymentIds.length },
          correlationId: crypto.randomUUID(),
        },
      });
    });
  } catch (error) {
    if ((error as { code?: string } | null)?.code === "P2003") {
      throw new AppError(
        "CANDIDATE_IN_USE",
        `${candidate.fullName} is still linked to other records (for example a flight, a passport handover or an embassy batch), so it cannot be deleted.`,
        409,
      );
    }
    throw error;
  }

  // Stored scan bytes go only after the database commit succeeded.
  const storage = privateStorage();
  await Promise.all(storedKeys.map((key) => storage.remove(key).catch(() => {})));
  return { id: candidate.id, candidateNo: candidate.candidateNo, fullName: candidate.fullName };
}
