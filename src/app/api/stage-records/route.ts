import { withApiAccess } from "@/lib/api-access";
export const POST = withApiAccess("stage-records", POSTHandler);
import { can, officeScope } from "@/lib/authorization";
import { AppError, errorResponse } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { uploadDocument } from "@/features/documents/service";
import { privateStorage } from "@/server/storage";
import { HOLD_STATUS_ACTIVE, RETURN_STATUS_RETURNED } from "@/features/exceptions/constants";
import { assertExceptionAllowed, placeExceptionInTx } from "@/features/exceptions/service";
import { recordDeposit } from "@/features/payments/service";
import { withUniqueRetry } from "@/lib/id-generator";
import { createHash } from "node:crypto";

const PAYMENT_STAGES = ["First Payment", "Second Payment", "Pending 2nd Payment"];
const EXCEPTION_STAGES = ["Hold File", "E-Visa Hold", "Return File"];
const TERMINAL = ["RETURNED", "EXPIRED", "ARCHIVED", "CANCELLED"];

const value = (form: FormData, key: string) => String(form.get(key) ?? "").trim();
const optional = (form: FormData, key: string) => value(form, key) || undefined;
const required = (form: FormData, key: string) => { const result = value(form, key); if (!result) throw new AppError("FIELD_REQUIRED", `${key} is required.`, 422); return result; };
const date = (form: FormData, key: string) => { const result = optional(form, key); if (!result) return undefined; const parsed = new Date(result); if (Number.isNaN(parsed.getTime())) throw new AppError("DATE_INVALID", `${key} is not a valid date.`, 422); return parsed; };
const requiredDate = (form: FormData, key: string) => { const result = date(form, key); if (!result) throw new AppError("DATE_REQUIRED", `${key} is required.`, 422); return result; };
const checked = (form: FormData, key: string) => form.get(key) === "true";
const number = (form: FormData, key: string, fallback = 0) => { const result = optional(form, key); if (!result) return fallback; const parsed = Number(result); if (!Number.isFinite(parsed)) throw new AppError("NUMBER_INVALID", `${key} must be a number.`, 422); return parsed; };
const jsonFields = (form: FormData) => { const result: Record<string, string> = {}; for (const [key, entry] of form.entries()) if (!["attachment", "fileLookup", "module", "stage"].includes(key) && typeof entry === "string") result[key] = entry; return result; };

async function POSTHandler(request: Request) {
  try {
    const session = await getSession();
    if (!session) throw new AppError("UNAUTHORIZED", "Sign in is required.", 401);
    const form = await request.formData();
    const moduleId = required(form, "module");
    const stage = required(form, "stage");
    if (!(await can(session, moduleId, "Add"))) throw new AppError("FORBIDDEN", "Add permission is required for this stage.", 403);
    const lookup = required(form, "fileLookup");
    // Phone/passport/candidate number are not guaranteed unique per file: never guess between several files.
    const matches = await prisma.processingFile.findMany({ where: { AND: [officeScope(session), { OR: [{ fileNo: lookup }, { candidate: { passportNo: lookup } }, { candidate: { phone: lookup } }, { candidate: { candidateNo: lookup } }] }] }, include: { candidate: true }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 10 });
    const exact = matches.find(row => row.fileNo === lookup);
    const live = matches.filter(row => !TERMINAL.includes(row.status));
    const pool = exact ? [exact] : live.length ? live : matches;
    if (pool.length > 1) throw new AppError("FILE_AMBIGUOUS", "More than one file matches this lookup. Use the exact file number.", 409);
    const file = pool[0];
    if (!file) throw new AppError("FILE_NOT_FOUND", "No file matches the file number, passport, phone, or candidate ID.", 404);
    if (EXCEPTION_STAGES.includes(stage) && !(await can(session, "exceptions", stage === "Return File" ? "Return" : "Hold"))) {
      throw new AppError("FORBIDDEN", `${stage === "Return File" ? "Return" : "Hold"} permission is required.`, 403);
    }
    if (EXCEPTION_STAGES.includes(stage)) assertExceptionAllowed(file, stage === "Return File" ? "Return" : "Hold");

    const uploaded = form.get("attachment");
    let documentId: string | undefined;
    let cleanup: { storedObjectId: string; objectKey: string } | undefined;
    if (uploaded instanceof File && uploaded.size > 0) {
      const document = await uploadDocument({ fileId: file.id, type: stage, number: optional(form, "passportNumber") ?? optional(form, "visaNumber") ?? optional(form, "applicationNumber"), expiryDate: date(form, "expiryDate"), file: uploaded }, session);
      documentId = document.id;
      cleanup = { storedObjectId: document.version.storedObjectId, objectKey: document.stored.objectKey };
    }

    let record: { id: string };
    try {
    // Payments go through the payments service (idempotency, terminal-file check, assigned-officer shield,
    // duplicate-title guard, server-decided PAID status); it runs its own transaction.
    let payment: { id: string } | undefined;
    if (PAYMENT_STAGES.includes(stage)) {
      const amount = number(form, "amount"); if (amount <= 0) throw new AppError("AMOUNT_INVALID", "Amount must be greater than zero.", 422);
      const currency = (optional(form, "currency") ?? "BDT").toUpperCase(); if (!/^[A-Z]{3}$/.test(currency)) throw new AppError("CURRENCY_INVALID", "Currency must be a 3-letter ISO code.", 422);
      const rawStatus = (optional(form, "status") ?? "PAID").toUpperCase();
      const collectedAt = date(form, "collectedAt"); const dueDate = date(form, "dueDate");
      if (rawStatus !== "PAID" || (dueDate && !collectedAt)) throw new AppError("PAYMENT_NOT_COLLECTED", "Only collected payments can be recorded here. Use the payments module for dues.", 422);
      const type = stage === "Pending 2nd Payment" ? "Second Payment" : stage;
      const key = request.headers.get("idempotency-key")?.trim() || createHash("sha256").update(JSON.stringify(["stage-records", session.userId, file.id, type, amount, currency, optional(form, "method"), optional(form, "reference"), optional(form, "collectedAt")])).digest("hex");
      payment = await recordDeposit({ fileId: file.id, type, amount, currency, method: optional(form, "method") ?? "Cash", reference: optional(form, "reference"), collectedAt, dueDate, note: optional(form, "remarks") }, key, session);
    }
    record = await withUniqueRetry(() => prisma.$transaction(async (tx) => {
    let record: { id: string };
    if (["Passport Management", "Passport Entry", "Passport List"].includes(stage)) {
      const passportNumber = required(form, "passportNumber");
      const data = { passportNumber, passportType: optional(form, "passportType") ?? "Ordinary", issueDate: date(form, "issueDate")!, issuePlace: optional(form, "issuePlace"), issuingAuthority: optional(form, "issuingAuthority"), expiryDate: date(form, "expiryDate")!, nationality: optional(form, "nationality"), verificationStatus: optional(form, "verificationStatus") ?? "Pending", remarks: optional(form, "remarks"), documentId, enteredBy: session.userId, ...(optional(form, "verificationStatus") === "Verified" ? { verifiedBy: session.userId, verifiedAt: new Date() } : {}) };
      if (!data.issueDate || !data.expiryDate) throw new AppError("DATE_REQUIRED", "Passport issue and expiry dates are required.", 422);
      const duplicate = await tx.passportProcess.findFirst({ where: { passportNumber, NOT: { fileId: file.id } } });
      if (duplicate) throw new AppError("DUPLICATE_PASSPORT", "This passport number is already assigned to another file.", 409);
      record = await tx.passportProcess.upsert({ where: { fileId: file.id }, update: data, create: { fileId: file.id, ...data } });
      await tx.candidate.update({ where: { id: file.candidateId }, data: { passportNo: passportNumber } });
    } else if (stage === "Medical") {
      record = await tx.medicalProcess.create({ data: { fileId: file.id, center: required(form, "center"), appointmentDate: date(form, "appointmentDate"), testDate: date(form, "testDate"), reportDate: date(form, "reportDate"), result: required(form, "result"), expiryDate: date(form, "expiryDate"), isReMedical: checked(form, "isReMedical"), metadata: { responsibleParty: optional(form, "responsibleParty"), fitCardStatus: optional(form, "fitCardStatus"), officeStatus: optional(form, "officeStatus"), contactMedical: checked(form, "contactMedical"), medicalSlip: checked(form, "medicalSlip"), pictureCollected: checked(form, "pictureCollected"), tenFingerDone: checked(form, "tenFingerDone"), termsDone: checked(form, "termsDone"), remarks: optional(form, "remarks"), documentId } } });
    } else if (stage === "MOFA") {
      record = await tx.mofaProcess.create({ data: { fileId: file.id, mofaNumber: optional(form, "mofaNumber"), submitDate: date(form, "submitDate"), doneDate: date(form, "doneDate"), status: required(form, "status"), isReMofa: checked(form, "isReMofa"), metadata: { medicalFitState: optional(form, "medicalFitState"), medicalSlipState: optional(form, "medicalSlipState"), isReMedical: checked(form, "isReMedical"), remarks: optional(form, "remarks"), documentId } } });
    } else if (stage === "Takamul") {
      record = await tx.takamulProcess.create({ data: { fileId: file.id, registrationNumber: optional(form, "registrationNumber"), certificateNumber: optional(form, "certificateNumber"), examDate: date(form, "examDate"), presentDate: date(form, "presentDate"), centerDistrict: optional(form, "centerDistrict"), doneBy: optional(form, "doneBy"), visaProfession: optional(form, "visaProfession"), takamulProfession: optional(form, "takamulProfession"), status: required(form, "status"), reportStatus: optional(form, "reportStatus") || "Pending", remarks: optional(form, "remarks") } });
    } else if (stage === "KSA Bio Finger") {
      record = await tx.biometricProcess.create({ data: { fileId: file.id, type: "KSA Bio Finger", appointmentDate: date(form, "appointmentDate"), presentDate: date(form, "presentDate"), completedAt: date(form, "completedAt"), status: required(form, "status"), evidenceKey: documentId } });
    } else if (stage === "Police Clearance") {
      record = await tx.policeClearance.create({ data: { fileId: file.id, applicationNumber: optional(form, "applicationNumber"), applicationDate: date(form, "applicationDate"), issueDate: date(form, "issueDate"), expiryDate: date(form, "expiryDate"), result: optional(form, "result"), certificateKey: documentId, status: required(form, "status") } });
    } else if (payment) {
      record = payment;
    } else if (["E-Visa Stamping", "Visa Done"].includes(stage)) {
      record = await tx.visaProcess.create({ data: { fileId: file.id, visaNumber: optional(form, "visaNumber"), visaType: optional(form, "visaType"), profession: optional(form, "profession"), applicationDate: date(form, "applicationDate"), submissionDate: date(form, "submissionDate"), issueDate: date(form, "issueDate"), stampingDate: date(form, "stampingDate"), expiryDate: date(form, "expiryDate"), status: optional(form, "status") ?? "Pending", visaObjectKey: documentId } });
    } else if (stage === "Manpower") {
      record = await tx.manpowerProcess.create({ data: { fileId: file.id, reference: optional(form, "reference"), company: optional(form, "company"), profession: optional(form, "profession"), quantity: number(form, "quantity", 1), submittedAt: date(form, "submittedAt"), approvedAt: date(form, "approvedAt"), status: optional(form, "status") ?? "Pending", requirements: { loanNeeded: checked(form, "loanNeeded"), bmetFinger: checked(form, "bmetFinger"), bmetTraining: checked(form, "bmetTraining"), remarks: optional(form, "remarks"), documentId } } });
    } else if (stage === "Flight") {
      record = await tx.flight.create({ data: { flightNo: required(form, "flightNumber"), airline: required(form, "airline"), pnr: optional(form, "pnr"), departureAt: requiredDate(form, "departureAt"), arrivalAt: date(form, "arrivalAt"), departureAirport: required(form, "departureAirport"), destination: required(form, "destination"), ticketFile: documentId, status: "Scheduled", passengers: { create: { fileId: file.id, ticketNo: optional(form, "ticketNumber"), baggage: optional(form, "baggage") } } } });
    } else if (EXCEPTION_STAGES.includes(stage)) {
      const isReturn = stage === "Return File";
      // Re-read under the transaction so concurrent holds/returns cannot both apply.
      const fresh = await tx.processingFile.findFirst({ where: { AND: [{ id: file.id }, officeScope(session)] } });
      if (!fresh) throw new AppError("FILE_NOT_FOUND", "File not found.", 404);
      record = await placeExceptionInTx(tx, fresh, { type: isReturn ? "Return" : "Hold", reason: required(form, "reason"), note: optional(form, "remarks"), actionDate: date(form, "actionDate") ?? new Date(), expectedRelease: date(form, "expectedRelease"), financialImpact: number(form, "financialImpact") || null, attachment: documentId, owner: session.user.name, status: isReturn ? RETURN_STATUS_RETURNED : HOLD_STATUS_ACTIVE }, session);
    } else {
      record = await tx.workflowEvent.create({ data: { fileId: file.id, stage, status: optional(form, "status") ?? "Recorded", completedBy: session.user.name, data: jsonFields(form) } });
    }

    await tx.auditLog.create({ data: { userId: session.userId, role: session.user.role.name, module: moduleId, recordId: record.id, action: `CREATE_${stage.toUpperCase().replaceAll(/[^A-Z0-9]+/g, "_")}`, newValue: { fileId: file.id, fileNo: file.fileNo, stage, documentId }, correlationId: crypto.randomUUID() } });
    await tx.activityLog.create({ data: { userId: session.userId, module: moduleId, recordId: file.id, action: "STAGE_RECORD_CREATED", summary: `${stage} record added to ${file.fileNo}`, metadata: { stage, recordId: record.id } } });
 return record;
    }));
    } catch (error) {
      if (cleanup && documentId) {
        // Roll back the already-stored upload so no orphaned document/object remains.
        await prisma.document.delete({ where: { id: documentId } }).catch(() => {});
        await prisma.storedObject.delete({ where: { id: cleanup.storedObjectId } }).catch(() => {});
        await privateStorage().remove(cleanup.objectKey).catch(() => {});
      }
      throw error;
    }

    return Response.json({ data: { id: record.id, fileId: file.id, fileNo: file.fileNo, stage } }, { status: 201 });
  } catch (error) { return errorResponse(error); }
}
