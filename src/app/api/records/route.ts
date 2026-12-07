import { withApiAccess } from "@/lib/api-access";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { can, isSuperAdmin, officeScope, processingFileDeskScope, requireFilePermission } from "@/lib/authorization";
import { AppError } from "@/lib/errors";
import { HOLD_STATUS_ACTIVE, HOLD_TYPE, RETURN_STATUS_RETURNED, isHoldType, isReturnType } from "@/features/exceptions/constants";
import { Prisma } from "@prisma/client";
import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import { recordDeposit } from "@/features/payments/service";
import { assertExceptionAllowed, placeExceptionInTx } from "@/features/exceptions/service";
import { withUniqueRetry } from "@/lib/id-generator";

const input = z.object({
  resource: z.enum([
    "lead",
    "candidate",
    "interviewSchedule",
    "file",
    "payment",
    "document",
    "flight",
    "exception",
    "notification",
    "master",
  ]),
  data: z.record(z.string(), z.unknown()),
});

const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");
const required = (data: Record<string, unknown>, key: string) => {
  const value = text(data[key]);
  if (!value) throw new AppError("FIELD_REQUIRED", `${key} is required`, 400);
  return value;
};
const toDate = (value: string, key = "date") => {
  const result = new Date(value);
  if (Number.isNaN(result.getTime())) throw new AppError("DATE_INVALID", `${key} is not a valid date`, 400);
  return result;
};
const suffix = () => randomUUID().replaceAll("-", "").slice(0, 16).toUpperCase();
// Generated identifiers can still collide: retry with a fresh suffix, but only for collisions on a generated key.
const withIdRetry = <T,>(run: () => Promise<T>, attempts = 4) => withUniqueRetry(() => run(), attempts);

// Same forward-only ordering the payments service and file workflow use.
const STAGE_ORDER = ["Passport Entry", "Medical", "Police Clearance", "Payment", "Takamul", "Mofa", "Biometrics", "Visa", "Manpower", "Flight"];
const stageIndex = (value: string | null | undefined) => STAGE_ORDER.findIndex((stage) => stage.toLowerCase() === (value ?? "").trim().toLowerCase());

async function findScopedFileByNo(session: NonNullable<Awaited<ReturnType<typeof getSession>>>, fileNo: string) {
  const file = await prisma.processingFile.findFirst({ where: { AND: [{ fileNo }, processingFileDeskScope(session)] } });
  if (!file) throw new AppError("NOT_FOUND", "File number not found", 404);
  return file;
}

async function POSTHandler(request: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const parsed = input.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });

  const { resource, data } = parsed.data;
  if (!(await can(session, resource, "Add"))) {
    return NextResponse.json(
      { error: "You do not have permission to create this record." },
      { status: 403 }
    );
  }

  try {
    let record: { id: string };

    if (resource === "lead") {
      record = await withIdRetry(() => prisma.workCall.create({
        data: {
          leadNo: `LEAD-${suffix()}`,
          fullName: required(data, "fullName"),
          phone: required(data, "phone"),
          alternatePhones: text(data.alternatePhone) ? [text(data.alternatePhone)] : undefined,
          country: text(data.country),
          workCategory: text(data.profession),
          company: text(data.company),
          source: text(data.source) || "Direct",
          purpose: text(data.purpose) || "Overseas employment",
          priority: Number(data.priority) || 3,
          status: text(data.interviewOption) || "New",
          followUpAt: data.date ? toDate(text(data.date), "date") : null,
          notes: {
            subCategory: text(data.subCategory),
            interviewOption: text(data.interviewOption),
            note: text(data.notes),
          },
          assignedToId: session.userId,
        },
      }));
    } else if (resource === "candidate") {
      record = await withIdRetry(() => { const sfx = suffix(); return prisma.candidate.create({
        data: {
          candidateNo: `CAN-${sfx}`,
          registrationNo: `REG-${sfx}`,
          fullName: required(data, "fullName"),
          phone: required(data, "phone"),
          passportNo: text(data.passportNo) || null,
          nationalId: text(data.nationalId) || null,
          dob: data.dateOfBirth ? toDate(text(data.dateOfBirth), "dateOfBirth") : null,
          profession: text(data.profession),
          preferredCountry: text(data.country),
          source: text(data.source) || "Registration",
          address: text(data.address) || null,
          officeId: session.user.officeId,
          status: "VERIFIED",
          phones: {
            create: [
              { phone: required(data, "phone"), label: "Primary", isPrimary: true },
              ...(text(data.alternatePhone)
                ? [{ phone: text(data.alternatePhone), label: "Alternate", isPrimary: false }]
                : []),
            ],
          },
        },
      }); });
    } else if (resource === "interviewSchedule") {
      record = await prisma.interviewSchedule.create({
        data: {
          title: required(data, "title"),
          company: text(data.company) || null,
          profession: text(data.profession) || null,
          scheduledAt: toDate(required(data, "scheduledAt"), "scheduledAt"),
          venue: text(data.venue) || null,
          meetingUrl: text(data.meetingUrl) || null,
          interviewer: text(data.interviewer) || null,
          capacity: (() => { const n = Number(required(data, "capacity")); if (!Number.isInteger(n) || n < 0) throw new AppError("FIELD_INVALID", "capacity must be a whole number", 400); return n; })(),
          instructions: text(data.instructions) || null,
          status: "Scheduled",
        },
      });
    } else if (resource === "file") {
      const lookup = required(data, "candidate");
      const candidate = await prisma.candidate.findFirst({
        where: {
          AND: [
            { OR: [{ candidateNo: lookup }, { passportNo: lookup }, { phone: lookup }] },
            officeScope(session),
          ],
        },
      });
      if (!candidate) throw new AppError("NOT_FOUND", "Candidate ID, passport or phone not found", 404);

      const requestedStage = text(data.stage);
      if (requestedStage && stageIndex(requestedStage) < 0) throw new AppError("STAGE_INVALID", `Unknown stage "${requestedStage}".`, 400);
      const canonicalStage = requestedStage ? STAGE_ORDER[stageIndex(requestedStage)] : "";

      const existingFile = await prisma.processingFile.findFirst({
        where: {
          AND: [
            { candidateId: candidate.id, status: { notIn: ["RETURNED", "CANCELLED", "ARCHIVED", "EXPIRED"] } },
            officeScope(session),
          ],
        },
      });

      if (existingFile) {
        // Permission follows the file's real country, never the client-supplied one.
        await requireFilePermission(session, existingFile, "Add");
        if (!isSuperAdmin(session) && existingFile.assignedToId && existingFile.assignedToId !== session.userId) {
          throw new AppError("FORBIDDEN", "Access Denied: This candidate file is assigned to another Processing Officer.", 403);
        }
        required(data, "country");
        if (["COMPLETED", "HOLD"].includes(existingFile.status) && canonicalStage) {
          throw new AppError("FILE_LOCKED", `A ${existingFile.status.toLowerCase()} file cannot be moved to another stage here.`, 409);
        }
        // Forward-only: a stage may never be moved backwards through this endpoint.
        if (canonicalStage && stageIndex(existingFile.currentStage) >= 0 && stageIndex(canonicalStage) < stageIndex(existingFile.currentStage)) {
          throw new AppError("STAGE_BACKWARD", "A file cannot be moved back to an earlier stage here.", 409);
        }
        const updated = await prisma.processingFile.updateMany({
          where: { id: existingFile.id, status: existingFile.status },
          data: {
            // Country is never changed here, and a HOLD file must be released through the hold workflow.
            currentStage: canonicalStage || existingFile.currentStage,
            company: text(data.company) || existingFile.company,
            profession: text(data.profession) || candidate.profession,
            ...(existingFile.status === "HOLD" || existingFile.status === "COMPLETED" ? {} : { status: "ACTIVE" as const }),
          },
        });
        if (updated.count !== 1) throw new AppError("FILE_CHANGED", "The file changed while saving. Refresh and try again.", 409);
        record = { id: existingFile.id };
      } else {
        const countryInput = required(data, "country");
        const countryRow = await prisma.country.findFirst({ where: { name: countryInput } });
        const country = countryRow?.name ?? countryInput;
        await requireFilePermission(session, { country }, "Add");
        record = await withIdRetry(() => prisma.processingFile.create({
          data: {
            fileNo: `${country.slice(0, 3).toUpperCase() || "OTH"}-${suffix()}`,
            candidateId: candidate.id,
            country,
            currentStage: canonicalStage || "Passport Entry",
            company: text(data.company),
            profession: text(data.profession) || candidate.profession,
            officeId: session.user.officeId,
            assignedToId: session.userId,
            status: "ACTIVE",
            workflowEvents: {
              create: {
                stage: canonicalStage || "Passport Entry",
                status: "In Progress",
                completedBy: session.user.name,
              },
            },
          },
        }));
      }
    } else if (resource === "payment") {
      const file = await findScopedFileByNo(session, required(data, "fileNo"));
      const collectedAt = text(data.collectedAt);
      const amount = Number(data.amount);
      if (!Number.isFinite(amount) || amount <= 0) throw new AppError("AMOUNT_INVALID", "amount must be a number greater than zero", 400);
      const currency = (text(data.currency) || "BDT").toUpperCase();
      if (!/^[A-Z]{3}$/.test(currency)) throw new AppError("CURRENCY_INVALID", "currency must be a 3-letter ISO code", 400);
      // Status is decided by the payments service (collected = PAID); a client can never choose it.
      // Uncollected/due payments are not recorded through this endpoint.
      const requestedStatus = text(data.status).toUpperCase();
      if ((requestedStatus && requestedStatus !== "PAID") || (text(data.dueDate) && !collectedAt)) {
        throw new AppError("PAYMENT_NOT_COLLECTED", "Only collected payments can be recorded here. Use the payments module for dues.", 422);
      }
      const key = request.headers.get("idempotency-key")?.trim()
        || createHash("sha256").update(JSON.stringify(["records", session.userId, file.id, text(data.type) || "First Payment", amount, currency, text(data.method) || "Cash", text(data.reference), collectedAt])).digest("hex");
      record = await recordDeposit({
        fileId: file.id,
        type: text(data.type) || "First Payment",
        amount,
        currency,
        method: text(data.method) || "Cash",
        reference: text(data.reference) || undefined,
        collectedAt: collectedAt ? toDate(collectedAt, "collectedAt") : undefined,
        dueDate: text(data.dueDate) ? toDate(text(data.dueDate), "dueDate") : undefined,
        note: text(data.note) || undefined,
      }, key, session);
    } else if (resource === "document") {
      const file = await findScopedFileByNo(session, required(data, "fileNo"));

      record = await withIdRetry(() => prisma.document.create({
        data: {
          documentNo: `DOC-${suffix()}`,
          fileId: file.id,
          candidateId: file.candidateId,
          type: required(data, "type"),
          number: text(data.number),
          fileName: text(data.fileName),
          url: text(data.fileName),
          issueDate: text(data.issueDate) ? toDate(text(data.issueDate), "issueDate") : null,
          expiryDate: data.date ? toDate(text(data.date), "date") : null,
          remarks: text(data.remarks),
          status: "UPLOADED",
        },
      }));
    } else if (resource === "flight") {
      record = await prisma.flight.create({
        data: {
          flightNo: required(data, "flightNo"),
          airline: required(data, "airline"),
          pnr: text(data.pnr),
          departureAt: toDate(required(data, "date"), "date"),
          arrivalAt: text(data.arrivalAt) ? toDate(text(data.arrivalAt), "arrivalAt") : null,
          departureAirport: text(data.from) || "DAC",
          destination: required(data, "country"),
          status: "Scheduled",
        },
      });
    } else if (resource === "exception") {
      const file = await findScopedFileByNo(session, required(data, "fileNo"));
      const rawKind = text(data.type) || HOLD_TYPE;
      if (!isHoldType(rawKind) && !isReturnType(rawKind)) throw new AppError("TYPE_INVALID", "type must be Hold or Return", 400);
      const isReturn = isReturnType(rawKind);
      assertExceptionAllowed(file, isReturn ? "Return" : "Hold");
      if (!(await can(session, "exceptions", isReturn ? "Return" : "Hold"))) {
        throw new AppError("FORBIDDEN", `${isReturn ? "Return" : "Hold"} permission is required.`, 403);
      }
      const financialImpact = text(data.financialImpact) ? Number(data.financialImpact) : null;
      if (financialImpact !== null && !Number.isFinite(financialImpact)) throw new AppError("FIELD_INVALID", "financialImpact must be a number", 400);
      const reason = required(data, "reason");

      record = await prisma.$transaction(async (tx) => {
        // Re-read under the transaction so a concurrent hold/return cannot be applied twice.
        const fresh = await tx.processingFile.findFirst({ where: { AND: [{ id: file.id }, officeScope(session)] } });
        if (!fresh) throw new AppError("NOT_FOUND", "File number not found", 404);
        return placeExceptionInTx(tx, fresh, {
          type: isReturn ? "Return" : "Hold",
          reason,
          note: text(data.note),
          expectedRelease: text(data.expectedRelease) ? toDate(text(data.expectedRelease), "expectedRelease") : null,
          financialImpact,
          owner: session.user.name,
          status: isReturn ? RETURN_STATUS_RETURNED : HOLD_STATUS_ACTIVE,
        }, session);
      });
    } else if (resource === "notification") {
      record = await prisma.notification.create({
        data: {
          recipient: required(data, "recipient"),
          title: required(data, "title"),
          message: required(data, "message"),
          type: text(data.type) || "Internal",
          priority: text(data.priority) || "Normal",
          channel: text(data.channel) || "In-app",
          status: "Sent",
          sentAt: new Date(),
        },
      });
    } else {
      record = await prisma.masterData.create({
        data: {
          type: text(data.type) || "GENERAL",
          code: required(data, "code").toUpperCase(),
          name: required(data, "name"),
          description: text(data.description),
          country: text(data.country),
          config: { module: text(data.module) },
        },
      });
    }

    await prisma.auditLog.create({
      data: {
        userId: session.userId,
        role: session.user.role.name,
        module: resource,
        recordId: record.id,
        action: "CREATE",
        newValue: JSON.parse(JSON.stringify(data)),
        correlationId: crypto.randomUUID(),
      },
    });

    await prisma.activityLog.create({
      data: {
        userId: session.userId,
        module: resource,
        recordId: record.id,
        action: "CREATE",
        summary: `Created ${resource} record`,
      },
    });

    return NextResponse.json({ ok: true, id: record.id }, { status: 201 });
  } catch (error) {
    if (error instanceof AppError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("[records POST]", error);
    return NextResponse.json({ error: "Unable to create record" }, { status: 400 });
  }
}

export const POST = withApiAccess("records", POSTHandler);
