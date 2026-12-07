import "server-only";
import { prisma } from "@/lib/prisma";
import { Prisma, type RecordStatus } from "@prisma/client";
import { can, officeScope } from "@/lib/authorization";
import { AppError } from "@/lib/errors";
import type { AwaitedSession } from "@/lib/types";
import { ACTIVE_HOLD_STATUS_VARIANTS, HOLD_STATUS_ACTIVE, HOLD_STATUS_RELEASED, HOLD_TYPE_VARIANTS, RETURN_STATUS_AWAITING, isActiveHoldStatus, isHoldType } from "./constants";

type Tx = Prisma.TransactionClient;
const NON_RESTORABLE = ["HOLD", "RETURNED", "EXPIRED", "CANCELLED", "ARCHIVED"];

export function assertExceptionAllowed(file: { status: string }, type: "Hold" | "Return") {
  if (["RETURNED", "EXPIRED"].includes(file.status)) {
    throw new AppError("TERMINAL_FILE", "This terminal file cannot be changed without re-process approval.", 409);
  }
  if (type === "Hold" && file.status === "HOLD") throw new AppError("ALREADY_HELD", "This file is already on hold.", 409);
}

/** Status the file had before it was put on HOLD (kept in FileStatusHistory); falls back to ACTIVE. */
async function statusBeforeHold(tx: Tx, fileId: string): Promise<RecordStatus> {
  const entry = await tx.fileStatusHistory.findFirst({
    where: { fileId, newStatus: "HOLD" },
    orderBy: { createdAt: "desc" },
  });
  const previous = entry?.previousStatus;
  return previous && !NON_RESTORABLE.includes(previous) ? previous : "ACTIVE";
}

/** Shared hold/return placement used by every entry point (service, records, stage-records). */
export async function placeExceptionInTx(
  tx: Tx,
  file: { id: string; status: RecordStatus; currentStage: string },
  input: {
    type: "Hold" | "Return"; reason: string; note?: string | null; expectedRelease?: Date | null; financialImpact?: number | null;
    attachment?: string | null; actionDate?: Date; owner?: string | null; status?: string;
  },
  session: NonNullable<AwaitedSession>
) {
  assertExceptionAllowed(file, input.type);
  const status: RecordStatus = input.type === "Hold" ? "HOLD" : "RETURNED";
  // Conditional update: a concurrent hold/return changes status and makes this fail instead of double-applying.
  const moved = await tx.processingFile.updateMany({ where: { id: file.id, status: file.status }, data: { status } });
  if (moved.count !== 1) throw new AppError("FILE_CHANGED", "The file status changed. Refresh and try again.", 409);
  const row = await tx.holdReturn.create({
    data: {
      fileId: file.id,
      type: input.type,
      previousStage: file.currentStage,
      reason: input.reason,
      note: input.note ?? undefined,
      actionDate: input.actionDate,
      expectedRelease: input.expectedRelease ?? undefined,
      financialImpact: input.financialImpact ?? undefined,
      attachment: input.attachment ?? undefined,
      status: input.status ?? (input.type === "Hold" ? HOLD_STATUS_ACTIVE : RETURN_STATUS_AWAITING),
      owner: input.owner ?? session.userId,
    },
  });
  await tx.fileStatusHistory.create({
    data: {
      fileId: file.id, previousStage: file.currentStage, newStage: file.currentStage,
      previousStatus: file.status, newStatus: status, reason: input.reason, actorId: session.userId,
    },
  });
  await tx.auditLog.create({
    data: {
      userId: session.userId, role: session.user.role.name, module: "Exceptions", recordId: file.id,
      action: input.type.toUpperCase(), oldValue: { stage: file.currentStage, status: file.status },
      newValue: { status, exceptionId: row.id }, reason: input.reason, correlationId: crypto.randomUUID(),
    },
  });
  return row;
}

export async function placeException(
  input: {
    fileId: string;
    type: "Hold" | "Return";
    reason: string;
    note: string;
    expectedRelease?: Date;
    financialImpact?: number;
    attachment?: string;
  },
  session: NonNullable<AwaitedSession>
) {
  const action = input.type === "Hold" ? "Hold" : "Return";
  if (!(await can(session, "exceptions", action)))
    throw new AppError("FORBIDDEN", `${action} permission is required.`, 403);

  return prisma.$transaction(async (tx) => {
    const file = await tx.processingFile.findFirst({ where: { AND: [{ id: input.fileId }, officeScope(session)] } });
    if (!file) throw new AppError("NOT_FOUND", "File not found.", 404);
    return placeExceptionInTx(tx, file, input, session);
  });
}

async function releaseFile(
  tx: Tx,
  file: { id: string; status: RecordStatus; currentStage: string },
  holdIds: string[],
  stage: string,
  reason: string,
  session: NonNullable<AwaitedSession>
) {
  for (const id of holdIds) {
    const hold = await tx.holdReturn.findUnique({ where: { id } });
    if (!hold) continue;
    const released = await tx.holdReturn.updateMany({
      where: { id, status: { in: ACTIVE_HOLD_STATUS_VARIANTS } },
      data: { status: HOLD_STATUS_RELEASED, note: `${hold.note || ""}\nRelease: ${reason}` },
    });
    if (released.count !== 1) throw new AppError("HOLD_STATE_INVALID", "Active hold not found.", 409);
  }
  // Only restore from HOLD; restore the status recorded when the hold was placed (never guess).
  const targetStatus = file.status !== "HOLD" ? file.status : await statusBeforeHold(tx, file.id);
  const moved = await tx.processingFile.updateMany({ where: { id: file.id, status: file.status }, data: { status: targetStatus } });
  if (moved.count !== 1) throw new AppError("FILE_CHANGED", "The file status changed. Refresh and try again.", 409);
  await tx.fileStatusHistory.create({
    data: {
      fileId: file.id, previousStage: file.currentStage, newStage: stage, previousStatus: file.status,
      newStatus: targetStatus, reason, actorId: session.userId,
    },
  });
  await tx.auditLog.create({
    data: {
      userId: session.userId, role: session.user.role.name, module: "Exceptions", recordId: file.id,
      action: "RELEASE_HOLD", oldValue: { status: file.status }, newValue: { status: targetStatus },
      reason, correlationId: crypto.randomUUID(),
    },
  });
  return tx.processingFile.findUniqueOrThrow({ where: { id: file.id } });
}

export async function releaseHold(
  exceptionId: string,
  reason: string,
  session: NonNullable<AwaitedSession>
) {
  if (
    !(await can(session, "exceptions", "Reprocess")) &&
    !(await can(session, "exceptions", "Hold"))
  )
    throw new AppError("FORBIDDEN", "Hold release permission is required.", 403);

  const row = await prisma.holdReturn.findFirst({
    where: { AND: [{ id: exceptionId }, { file: officeScope(session) }] },
  });
  if (!row || !isHoldType(row.type) || !isActiveHoldStatus(row.status))
    throw new AppError("HOLD_STATE_INVALID", "Active hold not found.", 409);

  return prisma.$transaction(async (tx) => {
    const file = await tx.processingFile.findUniqueOrThrow({ where: { id: row.fileId } });
    return releaseFile(tx, file, [row.id], row.previousStage || file.currentStage, reason, session);
  });
}

export async function releaseFileHold(
  fileId: string,
  reason: string,
  session: NonNullable<AwaitedSession>
) {
  if (
    !(await can(session, "exceptions", "Reprocess")) &&
    !(await can(session, "exceptions", "Hold"))
  )
    throw new AppError("FORBIDDEN", "Hold release permission is required.", 403);

  return prisma.$transaction(async (tx) => {
    const file = await tx.processingFile.findFirst({ where: { AND: [{ id: fileId }, officeScope(session)] } });
    if (!file) throw new AppError("NOT_FOUND", "File not found.", 404);
    const activeHolds = await tx.holdReturn.findMany({
      where: { fileId: file.id, type: { in: HOLD_TYPE_VARIANTS }, status: { in: ACTIVE_HOLD_STATUS_VARIANTS } },
      orderBy: { createdAt: "desc" },
    });
    return releaseFile(tx, file, activeHolds.map((h) => h.id), file.currentStage, reason, session);
  });
}

export async function requestReprocess(
  input: {
    fileId: string;
    proposedStage: string;
    reason: string;
    targetDate?: Date;
  },
  session: NonNullable<AwaitedSession>
) {
  if (!(await can(session, "exceptions", "Reprocess")))
    throw new AppError("FORBIDDEN", "Re-process permission is required.", 403);

  const file = await prisma.processingFile.findFirst({
    where: { AND: [{ id: input.fileId }, officeScope(session)] },
  });
  if (!file) throw new AppError("NOT_FOUND", "File not found.", 404);

  return prisma.reprocessRequest.create({
    data: {
      fileId: file.id,
      previousStage: file.currentStage,
      proposedStage: input.proposedStage,
      reason: input.reason,
      targetDate: input.targetDate,
      requestedBy: session.userId,
      status: "Requested",
    },
  });
}
