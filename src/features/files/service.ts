import "server-only";

import { prisma } from "@/lib/prisma";
import { can, officeScope, requireFilePermission, isSuperAdmin } from "@/lib/authorization";
import { toAppRole } from "@/lib/roles";
import { AppError } from "@/lib/errors";
import type { AwaitedSession } from "@/lib/types";
import { getWorkflow } from "@/features/workflow/service";
import type { z } from "zod";
import type { fileCreateSchema } from "./schemas";

type Session = NonNullable<AwaitedSession>;

export async function createFile(
  input: z.infer<typeof fileCreateSchema>,
  session: Session
) {
  await requireFilePermission(session, { country: input.country }, "create");
  const scope = officeScope(session);

  const candidate = await prisma.candidate.findFirst({
    where: { id: input.candidateId, ...scope },
  });
  if (!candidate) {
    throw new AppError("NOT_FOUND", "Candidate not found in your data scope.", 404);
  }

  const existing = await prisma.processingFile.findFirst({
    where: {
      candidateId: candidate.id,
      country: input.country,
      status: { notIn: ["RETURNED", "CANCELLED", "ARCHIVED"] },
    },
  });
  if (existing) {
    throw new AppError(
      "FILE_EXISTS",
      `${candidate.candidateNo} already has an active ${input.country} file (${existing.fileNo}).`,
      409
    );
  }

  // Check if candidate already has an active running file under a different agent
  const activeAgentFile = await prisma.processingFile.findFirst({
    where: {
      candidateId: candidate.id,
      status: "ACTIVE",
      agent: { not: null },
      NOT: [
        { agent: "Direct" },
        { agent: "Direct Office" },
        { agent: "Direct Walk-in" },
        { agent: "" },
      ],
    },
    select: { fileNo: true, country: true, agent: true },
  });

  if (activeAgentFile && input.agent && !/^(direct|direct office|direct walk-in)$/i.test(input.agent.trim())) {
    if (activeAgentFile.agent?.trim().toLowerCase() !== input.agent.trim().toLowerCase()) {
      throw new AppError(
        "CONFLICT",
        `Candidate ${candidate.candidateNo} already has an active file (${activeAgentFile.fileNo} - ${activeAgentFile.country}) in progress under Agent "${activeAgentFile.agent}". Multiple active agents for one candidate are not allowed!`,
        409
      );
    }
  }

  if (input.assignedToId) {
    const assignee = await prisma.user.findFirst({
      where: { id: input.assignedToId, status: "ACTIVE", ...scope },
    });
    if (!assignee) {
      throw new AppError("ASSIGNEE_INVALID", "The selected officer is inactive or outside your office.", 422);
    }
  }

  const workflow = await getWorkflow(input.country);
  const first = workflow.workflow[0];
  if (!first) {
    throw new AppError("WORKFLOW_NOT_CONFIGURED", "The country workflow has no active stages.", 409);
  }

  if (input.demandId) {
    const demand = await prisma.demand.findUnique({
      where: { id: input.demandId },
    });
    if (!demand || demand.status !== "Approved") {
      throw new AppError("DEMAND_INVALID", "An approved demand is required.", 409);
    }
    if (demand.assignedQuantity >= demand.quantity) {
      throw new AppError("DEMAND_FULL", "The demand has no remaining positions.", 409);
    }
  }

  const prefix =
    workflow.code === "UAE"
      ? "DXB"
      : workflow.code === "OTHER"
        ? input.country.slice(0, 3).toUpperCase()
        : workflow.code;

  return prisma.$transaction(async (tx) => {
    const file = await tx.processingFile.create({
      data: {
        fileNo: `${prefix}-${new Date().getFullYear().toString().slice(-2)}-${Date.now().toString().slice(-6)}`,
        candidateId: candidate.id,
        country: input.country,
        currentStage: first.name,
        status: "ACTIVE",
        company: input.company,
        companyId: input.companyId,
        demandId: input.demandId,
        profession: input.profession,
        agent: input.agent,
        vendor: input.vendor,
        officeId: candidate.officeId ?? session.user.officeId,
        assignedToId: input.assignedToId ?? session.userId,
        deadline: input.deadline,
        workflowEvents: {
          create: {
            stage: first.name,
            status: "In Progress",
            completedBy: session.user.name,
            data: { verificationNote: input.verificationNote },
          },
        },
        statusHistory: {
          create: {
            newStage: first.name,
            newStatus: "ACTIVE",
            reason: input.verificationNote,
            actorId: session.userId,
          },
        },
        assignments: {
          create: {
            officerId: input.assignedToId ?? session.userId,
            assignedBy: session.userId,
            reason: "Initial file assignment",
          },
        },
      },
    });

    await tx.candidate.update({
      where: { id: candidate.id },
      data: {
        status: "ACTIVE",
        preferredCountry: input.country,
        profession: input.profession,
      },
    });

    if (input.demandId) {
      await tx.demand.update({
        where: { id: input.demandId },
        data: { assignedQuantity: { increment: 1 } },
      });
    }

    await tx.activityLog.create({
      data: {
        userId: session.userId,
        module: "Files",
        recordId: file.id,
        action: "FILE_OPENED",
        summary: `${file.fileNo} opened for ${candidate.fullName}`,
        metadata: { country: file.country, stage: file.currentStage },
      },
    });

    await tx.auditLog.create({
      data: {
        userId: session.userId,
        role: session.user.role.name,
        module: "Files",
        recordId: file.id,
        action: "CREATE_FILE",
        newValue: {
          fileNo: file.fileNo,
          candidateNo: candidate.candidateNo,
          country: file.country,
          stage: file.currentStage,
          assignedToId: file.assignedToId,
        },
        reason: input.verificationNote,
        correlationId: crypto.randomUUID(),
      },
    });

    return file;
  });
}

/**
 * Claim an unassigned file from the pool into the officer's own desk.
 */
export async function claimFile(fileId: string, session: Session) {
  const scope = officeScope(session);
  const file = await prisma.processingFile.findFirst({
    where: { id: fileId, ...scope },
    include: { candidate: true },
  });

  if (!file) {
    throw new AppError("NOT_FOUND", "Candidate file not found in your office.", 404);
  }

  if (file.assignedToId && file.assignedToId !== session.userId && !isSuperAdmin(session)) {
    throw new AppError(
      "ALREADY_ASSIGNED",
      "This candidate file is already claimed by another officer.",
      409
    );
  }

  return prisma.$transaction(async (tx) => {
    // Re-check ownership and quota inside the transaction to avoid races.
    const current = await tx.processingFile.findUnique({ where: { id: file.id }, select: { assignedToId: true } });
    if (!current) throw new AppError("NOT_FOUND", "Candidate file not found in your office.", 404);
    if (current.assignedToId && current.assignedToId !== session.userId && !isSuperAdmin(session)) {
      throw new AppError("ALREADY_ASSIGNED", "This candidate file is already claimed by another officer.", 409);
    }

    // Quota check: max active files an officer can hold concurrently (e.g. 35)
    if (!isSuperAdmin(session) && current.assignedToId !== session.userId) {
      const activeCount = await tx.processingFile.count({
        where: { assignedToId: session.userId, status: "ACTIVE" },
      });
      if (activeCount >= 35) {
        throw new AppError(
          "QUOTA_EXCEEDED",
          "Workload limit reached: You currently have 35 active files. Please advance or complete existing files before claiming new ones.",
          429
        );
      }
    }

    // End any open assignment
    await tx.fileAssignment.updateMany({
      where: { fileId: file.id, endedAt: null },
      data: { endedAt: new Date() },
    });

    const updated = await tx.processingFile.update({
      where: { id: file.id },
      data: {
        assignedToId: session.userId,
        claimedAt: new Date(),
      },
    });

    // Also link candidate assignedToId
    await tx.candidate.update({
      where: { id: file.candidateId },
      data: { assignedToId: session.userId },
    });

    // Create assignment history
    await tx.fileAssignment.create({
      data: {
        fileId: file.id,
        officerId: session.userId,
        assignedBy: session.userId,
        reason: "Self-claimed from unassigned pool",
      },
    });

    await tx.activityLog.create({
      data: {
        userId: session.userId,
        module: "Files",
        recordId: file.id,
        action: "FILE_CLAIMED",
        summary: `Claimed file ${file.fileNo} (${file.candidate.fullName})`,
      },
    });

    await tx.auditLog.create({
      data: {
        userId: session.userId,
        role: session.user.role.name,
        module: "Files",
        recordId: file.id,
        action: "FILE_CLAIMED",
        newValue: { fileNo: file.fileNo, assignedToId: session.userId },
        correlationId: crypto.randomUUID(),
      },
    });

    return updated;
  });
}

/**
 * Approve a pending candidate file submitted by an agent or partner.
 * Accessible by: Super Administrator, Processing Manager, or Data Entry / Front Desk.
 * Rule: If Processing Manager approves, the file is automatically assigned to their own profile/desk.
 * If Super Admin or Front Desk approves, they can specify an assignee or leave in pool.
 */
export async function approveFile(
  fileId: string,
  session: NonNullable<AwaitedSession>,
  targetAssignedToId?: string | null
) {
  const roleName = session.user.role?.name || "";
  const appRole = toAppRole(roleName);
  const isSuper = appRole === "SUPER_ADMIN";
  const isManager = appRole === "PROCESSING_OFFICER";
  const isFrontDesk = appRole === "CALL_CENTER";

  const canApprove =
    isSuper ||
    isManager ||
    isFrontDesk ||
    (await can(session, "files", "edit")) ||
    (await can(session, "call-center", "verify"));

  if (!canApprove) {
    throw new AppError("FORBIDDEN", "You do not have permission to approve candidates.", 403);
  }

  const file = await prisma.processingFile.findFirst({
    where: { id: fileId, ...officeScope(session) },
    include: { candidate: true },
  });
  if (!file) throw new AppError("NOT_FOUND", "Candidate file not found.", 404);

  // Only files awaiting approval may be approved (never re-activate HOLD/RETURNED/etc.)
  if (file.status !== "PENDING" && file.status !== "DRAFT") {
    throw new AppError("INVALID_STATE", `Only pending files can be approved (current status: ${file.status}).`, 409);
  }

  const canAssignOthers = isSuper || (await can(session, "files", "assign"));
  let assigneeId: string | null;
  if (isManager) {
    // Processing officers take unassigned files; never steal another officer's file.
    assigneeId = !file.assignedToId || file.assignedToId === session.userId ? session.userId : file.assignedToId;
  } else if (targetAssignedToId !== undefined && targetAssignedToId !== null && targetAssignedToId !== file.assignedToId) {
    if (file.assignedToId && !canAssignOthers) {
      assigneeId = file.assignedToId;
    } else {
      const target = await prisma.user.findFirst({
        where: {
          id: targetAssignedToId,
          status: "ACTIVE",
          ...(isSuper ? {} : session.user.officeId ? { officeId: session.user.officeId } : { officeId: null }),
          ...(file.officeId && !isSuper ? { OR: [{ officeId: file.officeId }, { officeId: null }] } : {}),
        },
        select: { id: true },
      });
      if (!target) throw new AppError("OFFICER_NOT_FOUND", "The selected officer was not found, is inactive, or is outside your office.", 404);
      assigneeId = target.id;
    }
  } else {
    assigneeId = file.assignedToId || null;
  }

  return prisma.$transaction(async (tx) => {
    // 1. Update ProcessingFile status to ACTIVE
    const updated = await tx.processingFile.update({
      where: { id: file.id },
      data: {
        status: "ACTIVE",
        currentStage: file.currentStage === "Agent Submission" ? "Passport Entry" : file.currentStage,
        assignedToId: assigneeId,
        claimedAt: assigneeId ? new Date() : null,
      },
    });

    // 2. Update Candidate status to ACTIVE
    await tx.candidate.update({
      where: { id: file.candidateId },
      data: {
        status: "ACTIVE",
        assignedToId: assigneeId,
      },
    });

    // 3. Record assignment history if assigned
    if (assigneeId) {
      await tx.fileAssignment.create({
        data: {
          fileId: file.id,
          officerId: assigneeId,
          assignedBy: session.userId,
          reason: isManager ? "Self-approved & assigned to manager desk" : "Approved and assigned by staff",
        },
      });
    }

    // 4. Activity and audit
    await tx.activityLog.create({
      data: {
        userId: session.userId,
        module: "Files",
        recordId: file.id,
        action: "FILE_APPROVED",
        summary: `Approved candidate ${file.candidate.fullName} (${file.fileNo}) from agent submission`,
      },
    });

    await tx.auditLog.create({
      data: {
        userId: session.userId,
        role: session.user.role.name,
        module: "Files",
        recordId: file.id,
        action: "APPROVE_FILE",
        oldValue: { status: file.status, assignedToId: file.assignedToId },
        newValue: { status: "ACTIVE", assignedToId: assigneeId },
        correlationId: crypto.randomUUID(),
      },
    });

    return updated;
  });
}

/**
 * Transfer / Handover a file to another active officer.
 * Allowed for the current assigned officer OR Super Administrator.
 */
export async function transferFile(
  fileId: string,
  targetOfficerId: string,
  reason: string,
  session: Session
) {
  const scope = officeScope(session);
  const file = await prisma.processingFile.findFirst({
    where: { id: fileId, ...scope },
    include: { candidate: true },
  });

  if (!file) {
    throw new AppError("NOT_FOUND", "Candidate file not found in your office.", 404);
  }

  const superAdmin = isSuperAdmin(session);
  if (!superAdmin && file.assignedToId !== session.userId) {
    throw new AppError(
      "FORBIDDEN",
      "Only the currently assigned officer or a Super Administrator can transfer this file.",
      403
    );
  }

  const isToPool = !targetOfficerId || targetOfficerId === "pool" || targetOfficerId === "unassigned";

  if (!isToPool && file.assignedToId === targetOfficerId) {
    throw new AppError("INVALID_TRANSFER", "The file is already assigned to this officer.", 400);
  }

  // Validate target officer exists, is active, and is in the office
  let targetOfficer: { id: string; name: string } | null = null;
  if (!isToPool) {
    targetOfficer = await prisma.user.findFirst({
      where: {
        id: targetOfficerId,
        status: "ACTIVE",
        ...(superAdmin ? {} : { officeId: session.user.officeId ?? null }),
      },
      include: { office: true },
    });

    if (!targetOfficer) {
      throw new AppError("OFFICER_NOT_FOUND", "The target officer was not found or is inactive.", 404);
    }
  }

  return prisma.$transaction(async (tx) => {
    // End previous assignment
    await tx.fileAssignment.updateMany({
      where: { fileId: file.id, endedAt: null },
      data: { endedAt: new Date() },
    });

    const newAssigneeId = isToPool ? null : targetOfficer!.id;

    // Update file
    const updated = await tx.processingFile.update({
      where: { id: file.id },
      data: {
        assignedToId: newAssigneeId,
        claimedAt: isToPool ? null : new Date(),
      },
    });

    // Update candidate
    await tx.candidate.update({
      where: { id: file.candidateId },
      data: { assignedToId: newAssigneeId },
    });

    // Create new assignment log
    await tx.fileAssignment.create({
      data: {
        fileId: file.id,
        officerId: newAssigneeId || session.userId,
        assignedBy: session.userId,
        endedAt: isToPool ? new Date() : null,
        reason: isToPool
          ? (reason.trim() || `Transferred to Unassigned Pool by ${session.user.name}`)
          : (reason.trim() || `Transferred to ${targetOfficer!.name} by ${session.user.name}`),
      },
    });

    await tx.activityLog.create({
      data: {
        userId: session.userId,
        module: "Files",
        recordId: file.id,
        action: isToPool ? "FILE_TRANSFERRED_TO_POOL" : "FILE_TRANSFERRED",
        summary: isToPool
          ? `Transferred ${file.fileNo} to unassigned pool (${reason || "Desk transfer"})`
          : `Transferred ${file.fileNo} to ${targetOfficer!.name} (${reason || "Desk transfer"})`,
      },
    });

    await tx.auditLog.create({
      data: {
        userId: session.userId,
        role: session.user.role.name,
        module: "Files",
        recordId: file.id,
        action: isToPool ? "FILE_TRANSFERRED_TO_POOL" : "FILE_TRANSFERRED",
        newValue: {
          fileNo: file.fileNo,
          previousOfficerId: file.assignedToId,
          newOfficerId: newAssigneeId,
          reason,
        },
        correlationId: crypto.randomUUID(),
      },
    });

    return updated;
  });
}

/**
 * Super Admin & Manager Workload Telemetry:
 * Returns live active file counts per officer and count of unassigned pool files.
 */
export async function getStaffWorkload(session: Session) {
  const scope = officeScope(session);

  const [officers, unassignedCount] = await Promise.all([
    prisma.user.findMany({
      where: {
        status: "ACTIVE",
        ...(isSuperAdmin(session) ? {} : { officeId: session.user.officeId ?? null }),
      },
      select: {
        id: true,
        name: true,
        email: true,
        username: true,
        role: { select: { name: true } },
        office: { select: { name: true } },
        assignedFiles: {
          where: { status: "ACTIVE" },
          select: {
            id: true,
            currentStage: true,
            status: true,
          },
        },
      },
      orderBy: { name: "asc" },
    }),
    prisma.processingFile.count({
      where: {
        assignedToId: null,
        status: "ACTIVE",
        ...scope,
      },
    }),
  ]);

  const officerWorkloads = officers.map((officer) => {
    const totalActive = officer.assignedFiles.length;
    const inMedical = officer.assignedFiles.filter((f) =>
      f.currentStage.toLowerCase().includes("medical")
    ).length;
    const inVisa = officer.assignedFiles.filter((f) =>
      f.currentStage.toLowerCase().includes("visa")
    ).length;
    const inFlight = officer.assignedFiles.filter((f) =>
      f.currentStage.toLowerCase().includes("flight")
    ).length;

    return {
      id: officer.id,
      name: officer.name,
      email: officer.email,
      username: officer.username,
      role: officer.role.name,
      office: officer.office?.name ?? "General Office",
      totalActive,
      inMedical,
      inVisa,
      inFlight,
    };
  });

  return {
    officers: officerWorkloads,
    unassignedCount,
  };
}
