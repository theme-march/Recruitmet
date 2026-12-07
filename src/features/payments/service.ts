import "server-only";
import { Prisma } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { AppError } from "@/lib/errors";
import { requirePermission, officeScope } from "@/lib/authorization";
import { paymentScope } from "@/lib/data-scope";
import { depositSchema, paymentIdentity } from "@/lib/payment-policy";
import { paymentAmounts, moneyCents, normalizedStatus, canTransitionRefund } from "@/lib/payment-calculations";
import { requireSuperAdmin } from "@/lib/authorization";
import { refundSchema } from "./schemas";
import { toAppRole } from "@/lib/roles";
import type { AwaitedSession } from "@/lib/types";
import type { z } from "zod";
import type { paymentCreateSchema } from "./schemas";

type Session = NonNullable<AwaitedSession>;

// Same ordering the file workflow uses; nextStage may only move a file forward within it.
const STAGE_ORDER = ["Passport Entry", "Medical", "Police Clearance", "Payment", "Takamul", "Mofa", "Biometrics", "Visa", "Manpower", "Flight"];
const TERMINAL_FILE_STATUSES = ["RETURNED", "EXPIRED", "ARCHIVED", "CANCELLED", "REJECTED"];
// Statuses that no longer hold a payment title (the money was reversed or never collected).
const TITLE_FREEING_PAYMENT_STATUSES = ["FAILED", "REVERSED", "REFUNDED"];
const REPEATABLE_TITLES = ["adjustment"];
function forwardStage(current: string | null | undefined, next: string | undefined) {
  if (!next) return null;
  const target = STAGE_ORDER.findIndex(stage => stage.toLowerCase() === next.trim().toLowerCase());
  if (target < 0) throw new AppError("INVALID_STAGE", `Unknown stage "${next}".`, 422);
  const from = STAGE_ORDER.findIndex(stage => stage.toLowerCase() === (current ?? "").trim().toLowerCase());
  return from < 0 || target > from ? STAGE_ORDER[target] : null;
}
export async function resolvePaymentFile(session: Session, fileId?: string | null, candidateId?: string | null) {
  if (!fileId && !candidateId) throw new AppError("INVALID_PAYMENT", "Choose a candidate processing file first.", 422);
  const file = await prisma.processingFile.findFirst({
    where: { AND: [officeScope(session), ...(fileId ? [{ id: fileId }] : []), ...(candidateId ? [{ candidateId }] : [])] },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
  });
  if (!file) throw new AppError("NOT_FOUND", "Processing file not found in your data scope.", 404);
  return file;
}

export async function recordDeposit(raw: unknown, key: string, session: Session) {
  await requirePermission(session, "payment-collection", "create");
  const input = depositSchema.parse(raw);
  forwardStage(null, input.nextStage); // reject unknown stages before any lock or write
  const file = await resolvePaymentFile(session, input.fileId, input.candidateId);

  // Financial Shield: Verify that the user is Super Admin, dedicated Accounts/Cashier, Processing Officer, or the assigned file officer
  const roleName = session.user.role?.name || "";
  const appRole = toAppRole(roleName);
  const isSuper = roleName === "Super Administrator" || appRole === "SUPER_ADMIN";
  const isAccountsOfficer = appRole === "ACCOUNTS";
  const isProcessingOfficer = appRole === "PROCESSING_OFFICER";
  // Unassigned files are only open to super admin / accounts; officers need assignment.
  const isAssignedOfficer = !!file.assignedToId && file.assignedToId === session.userId;

  if (!isSuper && !isAccountsOfficer && !(isProcessingOfficer && isAssignedOfficer)) {
    throw new AppError(
      "FORBIDDEN",
      "Financial Integrity Shield: You can only record deposits/payments for candidates assigned to your own profile, unless you are an authorized Processing Officer, Accounts Officer or Super Administrator.",
      403
    );
  }
  // A server-generated fallback key would make every retry a brand-new payment (double charge).
  const effectiveKey = (key ?? "").trim();
  if (effectiveKey.length < 12 || effectiveKey.length > 200) {
    throw new AppError("IDEMPOTENCY_REQUIRED", "A unique Idempotency-Key header is required.", 422);
  }
  let identity: ReturnType<typeof paymentIdentity>;
  try { identity = paymentIdentity(session.userId, effectiveKey, input); }
  catch { throw new AppError("IDEMPOTENCY_REQUIRED", "A unique Idempotency-Key header is required.", 422); }
  const replay = (payment: NonNullable<Awaited<ReturnType<typeof prisma.payment.findUnique>>>) => {
    if (payment.requestHash !== identity.requestHash || payment.fileId !== file.id) {
      throw new AppError("IDEMPOTENCY_CONFLICT", "This request key was already used for a different payment.", 409);
    }
    return payment;
  };
  try {
    return await prisma.$transaction(async tx => {
      // Serialize updates to this file and verify state again under the lock.
      await tx.$queryRaw`SELECT id FROM ProcessingFile WHERE id = ${file.id} FOR UPDATE`;
      const previous = await tx.payment.findUnique({ where: { idempotencyKey: identity.idempotencyKey } });
      if (previous) return replay(previous);
      // The same payment title may be used only once per candidate file (a failed/reversed/refunded payment frees its title; adjustments may repeat).
      const normalizedTitle = input.type.trim().replace(/\s+/g, " ").toLowerCase();
      const sameTitle = REPEATABLE_TITLES.includes(normalizedTitle) ? [] : await tx.payment.findMany({ where: { fileId: file.id }, select: { type: true, status: true } });
      if (sameTitle.some(row => row.type.trim().replace(/\s+/g, " ").toLowerCase() === normalizedTitle && !TITLE_FREEING_PAYMENT_STATUSES.includes(String(row.status).toUpperCase()))) {
        throw new AppError("DUPLICATE_PAYMENT_TITLE", `A payment titled "${input.type.trim()}" already exists for this candidate. Use a different title (for example "Third Payment").`, 409);
      }
      const current = await tx.processingFile.findUniqueOrThrow({ where: { id: file.id } });
      // Flight completion does not close the receivables ledger.
      if (TERMINAL_FILE_STATUSES.includes(current.status)) {
        throw new AppError("TERMINAL_FILE", "Financial updates are not allowed on this terminal file.", 409);
      }
      const number = randomUUID().replaceAll("-", "").toUpperCase();
      const payment = await tx.payment.create({ data: {
        ...identity, paymentNo: "PAY-" + number, invoiceNo: "INV-" + number,
        fileId: file.id, candidateId: file.candidateId, type: input.type,
        amount: input.amount, currency: input.currency, method: input.method,
        reference: input.reference || null, collectedAt: input.collectedAt ?? new Date(),
        dueDate: input.dueDate, collector: session.user.name, status: "PAID", note: input.note,
        items: { create: input.items ?? [{ category: input.type, amount: input.amount }] },
        receipts: { create: { receiptNo: "RCT-" + number, issuedBy: session.user.name } },
      } });
      if (input.voucher) await tx.document.create({ data: {
        documentNo: "DOC-" + number, candidateId: file.candidateId, fileId: file.id,
        type: "payment_voucher", fileName: input.fileName ?? "Payment voucher",
        url: input.voucher,
      } });
      // A deposit never lifts a HOLD (or any non-processing status) and only moves the file forward.
      const advanceTo = ["ACTIVE", "PENDING", "DRAFT"].includes(current.status) ? forwardStage(current.currentStage, input.nextStage) : null;
      await tx.processingFile.update({ where: { id: file.id }, data: {
        updatedAt: new Date(), ...(advanceTo ? { currentStage: advanceTo, status: "ACTIVE" } : {}),
      } });
      await tx.activityLog.create({ data: { userId: session.userId, module: "Accounts", recordId: payment.id, action: "PAYMENT_COLLECTED", summary: `${input.currency} ${input.amount} collected` } });
      await tx.auditLog.create({ data: { userId: session.userId, role: session.user.role.name, module: "Accounts", recordId: payment.id, action: "PAYMENT_COLLECTED", newValue: { paymentNo: payment.paymentNo, amount: input.amount, currency: input.currency }, correlationId: randomUUID() } });
      return payment;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      const previous = await prisma.payment.findUnique({ where: { idempotencyKey: identity.idempotencyKey } });
      if (previous) return replay(previous);
    }
    throw error;
  }
}
export async function collectPayment(input: z.infer<typeof paymentCreateSchema>, key: string, session: Session) {
  return recordDeposit({ ...input, reference: input.transactionNumber }, key, session);
}

export async function requestRefund(paymentId: string, input: z.infer<typeof refundSchema>, session: Session) {
  await requirePermission(session, "payment-collection", "refund");
  input = refundSchema.parse(input);
  try {
  return await prisma.$transaction(async tx => {
    const scoped = await tx.payment.findFirst({ where: { AND: [{ id: paymentId }, paymentScope(session)] } });
    if (!scoped) throw new AppError("NOT_FOUND", "Payment not found in your data scope.", 404);
    await tx.$queryRaw`SELECT id FROM Payment WHERE id = ${paymentId} FOR UPDATE`;
    const payment = await tx.payment.findUniqueOrThrow({ where: { id: paymentId }, include: { refunds: true } });
    const repeated = payment.refunds.find(refund => refund.transactionRef === input.transactionRef);
    if (repeated) {
      if (repeated.requestedBy === session.userId && moneyCents(repeated.amount) === moneyCents(input.amount) && repeated.reason === input.reason && repeated.method === input.method) return repeated;
      throw new AppError("REFUND_CONFLICT", "This refund reference was already used.", 409);
    }
    if (!["PAID", "PARTIAL"].includes(payment.status)) throw new AppError("PAYMENT_NOT_PAID", "Only collected transactions can be refunded.", 409);
    if (moneyCents(input.amount) > moneyCents(paymentAmounts(payment).refundable)) throw new AppError("REFUND_EXCEEDS_PAYMENT", "Refund exceeds the remaining refundable amount, including pending requests.", 409);
    const refund = await tx.refund.create({ data: { paymentId, ...input, requestedBy: session.userId, status: "Requested" } });
    await tx.auditLog.create({ data: { userId: session.userId, role: session.user.role.name, module: "Accounts", recordId: refund.id, action: "REFUND_REQUEST", newValue: { paymentId, amount: input.amount, reason: input.reason }, correlationId: randomUUID() } });
    return refund;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
  } catch (error) {
    // Refund.transactionRef is globally unique: a reference used on another payment is a conflict, not a 500.
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new AppError("REFUND_CONFLICT", "This refund reference was already used.", 409);
    }
    throw error;
  }
}

// Reviewing a request records an office decision; completion records a refund already paid.
export async function reviewRefund(paymentId: string, refundId: string, status: "Approved" | "Rejected" | "Completed" | "Cancelled", session: Session) {
  await requirePermission(session, "payment-collection", "refund");
  if (status !== "Cancelled") requireSuperAdmin(session);
  return prisma.$transaction(async tx => {
    const scoped = await tx.payment.findFirst({ where: { AND: [{ id: paymentId }, paymentScope(session)] } });
    if (!scoped) throw new AppError("NOT_FOUND", "Payment not found in your data scope.", 404);
    await tx.$queryRaw`SELECT id FROM Payment WHERE id = ${paymentId} FOR UPDATE`;
    const refund = await tx.refund.findFirst({ where: { id: refundId, paymentId } });
    if (!refund) throw new AppError("NOT_FOUND", "Refund request not found.", 404);
    if (status === "Cancelled" && toAppRole(session.user.role.name) !== "SUPER_ADMIN" && (refund.requestedBy !== session.userId || normalizedStatus(refund.status) !== "REQUESTED")) {
      throw new AppError("FORBIDDEN", "Only the requester can cancel their pending request.", 403);
    }
    if (normalizedStatus(refund.status) === normalizedStatus(status)) return refund;
    if (!canTransitionRefund(refund.status, status)) throw new AppError("REFUND_STATE", "This refund cannot be changed to that status.", 409);
    const row = await tx.refund.update({ where: { id: refund.id }, data: { status, ...(status === "Approved" ? { approvedBy: session.userId } : {}), ...(status === "Completed" ? { completedAt: new Date() } : {}) } });
    await tx.auditLog.create({ data: { userId: session.userId, role: session.user.role.name, module: "Accounts", recordId: refund.id, action: `REFUND_${status.toUpperCase()}`, oldValue: { status: refund.status }, newValue: { status, amount: String(refund.amount), paymentId }, correlationId: randomUUID() } });
    return row;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
}
