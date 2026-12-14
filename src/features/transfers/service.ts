import "server-only";
import { prisma } from "@/lib/prisma";
import type { AwaitedSession } from "@/lib/types";
type Session = NonNullable<AwaitedSession>;
import { AppError } from "@/lib/errors";
import { isSuperAdmin, officeScope } from "@/lib/authorization";
import { toAppRole } from "@/lib/roles";
import crypto from "crypto";

export type TransferStatus = "PENDING" | "ACCEPTED" | "REJECTED" | "CANCELLED";

export type TransferRecord = {
  id: string;
  fileId: string | null;
  fileNo: string | null;
  candidateId: string;
  candidateNo: string | null;
  candidateName: string | null;
  senderId: string;
  senderName: string;
  recipientId: string | null;
  recipientName: string | null;
  isPool: boolean;
  status: TransferStatus;
  reason: string | null;
  responseNote: string | null;
  createdAt: string;
  respondedAt: string | null;
  respondedById: string | null;
  respondedByName: string | null;
};

let tableEnsured = false;

export async function ensureTransferTable() {
  if (tableEnsured) return;
  try {
    // Look before creating: MySQL rejects CREATE TABLE IF NOT EXISTS for users
    // without the CREATE privilege, even when the table already exists.
    const existing = await prisma.$queryRawUnsafe<any[]>("SHOW TABLES LIKE 'file_transfer_logs'");
    if (existing.length === 0) await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS file_transfer_logs (
        id VARCHAR(64) PRIMARY KEY,
        fileId VARCHAR(64) NULL,
        fileNo VARCHAR(64) NULL,
        candidateId VARCHAR(64) NOT NULL,
        candidateNo VARCHAR(64) NULL,
        candidateName VARCHAR(255) NULL,
        senderId VARCHAR(64) NOT NULL,
        senderName VARCHAR(255) NOT NULL,
        recipientId VARCHAR(64) NULL,
        recipientName VARCHAR(255) NULL,
        isPool TINYINT(1) NOT NULL DEFAULT 0,
        status VARCHAR(32) NOT NULL DEFAULT 'PENDING',
        reason TEXT NULL,
        responseNote TEXT NULL,
        createdAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        respondedAt DATETIME NULL,
        respondedById VARCHAR(64) NULL,
        respondedByName VARCHAR(255) NULL,
        INDEX idx_fileId_status (fileId, status),
        INDEX idx_candidateId_status (candidateId, status),
        INDEX idx_recipientId_status (recipientId, status),
        INDEX idx_senderId_status (senderId, status),
        INDEX idx_createdAt (createdAt)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    // Safely add missing columns if upgrading existing table
    const cols: any[] = await prisma.$queryRawUnsafe("DESCRIBE file_transfer_logs");
    const colNames = new Set(cols.map((c) => c.Field));
    if (!colNames.has("isPool")) {
      await prisma.$executeRawUnsafe("ALTER TABLE file_transfer_logs ADD COLUMN isPool TINYINT(1) NOT NULL DEFAULT 0 AFTER recipientName");
    }
    if (!colNames.has("candidateName")) {
      await prisma.$executeRawUnsafe("ALTER TABLE file_transfer_logs ADD COLUMN candidateName VARCHAR(255) NULL AFTER candidateId");
    }
    if (!colNames.has("candidateNo")) {
      await prisma.$executeRawUnsafe("ALTER TABLE file_transfer_logs ADD COLUMN candidateNo VARCHAR(64) NULL AFTER candidateId");
    }
    if (!colNames.has("fileNo")) {
      await prisma.$executeRawUnsafe("ALTER TABLE file_transfer_logs ADD COLUMN fileNo VARCHAR(64) NULL AFTER fileId");
    }

    tableEnsured = true;
  } catch (err) {
    console.error("Failed to ensure file_transfer_logs table:", err);
  }
}

/**
 * Initiate transfer of candidate / file.
 * If targetOfficerId === 'pool', releases directly to pool.
 * If targetOfficerId is an officer, creates a PENDING transfer that recipient must accept.
 */
export async function initiateTransfer({
  fileId,
  candidateId,
  targetOfficerId,
  reason,
  session,
}: {
  fileId?: string | null;
  candidateId?: string | null;
  targetOfficerId: string;
  reason: string;
  session: Session;
}) {
  await ensureTransferTable();

  // Find the file or candidate
  let file: any = null;
  let candidate: any = null;

  if (fileId) {
    file = await prisma.processingFile.findFirst({
      where: { id: fileId, ...officeScope(session) },
      include: { candidate: true },
    });
    if (file) {
      candidate = file.candidate;
    }
  }

  if (!candidate && candidateId) {
    candidate = await prisma.candidate.findFirst({
      where: { id: candidateId, ...officeScope(session) },
      include: {
        files: {
          where: { status: { in: ["ACTIVE", "PENDING"] } },
          orderBy: { createdAt: "desc" },
          take: 1,
        },
      },
    });
    if (candidate && candidate.files.length > 0) {
      file = candidate.files[0];
    }
  }

  if (!candidate && !file) {
    throw new AppError("NOT_FOUND", "Candidate or file not found in your office.", 404);
  }

  const actualCandidateId = candidate ? candidate.id : file.candidateId;
  const actualFileId = file ? file.id : null;
  const currentAssignedToId = file ? file.assignedToId : candidate.assignedToId;

  const superAdmin = isSuperAdmin(session);
  // Office Operations may re-route the candidates they registered (for example to a different Processing Officer).
  const isRegisteringFrontDesk =
    toAppRole(session.user?.role?.name || "") === "CALL_CENTER" && candidate?.createdById === session.userId;
  if (!superAdmin && !isRegisteringFrontDesk && currentAssignedToId && currentAssignedToId !== session.userId) {
    throw new AppError(
      "FORBIDDEN",
      "Only the currently assigned officer or a Super Administrator can transfer this candidate/file.",
      403
    );
  }

  const isToPool = !targetOfficerId || targetOfficerId === "pool" || targetOfficerId === "unassigned";

  if (!isToPool && currentAssignedToId === targetOfficerId) {
    throw new AppError("INVALID_TRANSFER", "This candidate/file is already assigned to this officer.", 400);
  }

  // Validate recipient officer if not pool
  let targetOfficer: { id: string; name: string; email: string } | null = null;
  if (!isToPool) {
    targetOfficer = await prisma.user.findFirst({
      where: {
        id: targetOfficerId,
        status: "ACTIVE",
        ...(superAdmin ? {} : { officeId: session.user.officeId ?? null }),
      },
      select: { id: true, name: true, email: true },
    });

    if (!targetOfficer) {
      throw new AppError("OFFICER_NOT_FOUND", "The target officer was not found or is inactive.", 404);
    }
  }

  const transferId = `trf_${crypto.randomUUID().replace(/-/g, "")}`;
  const now = new Date();
  const cleanReason = reason.trim();

  // Everything below is one atomic unit: cancelling older pending transfers, inserting the new one and
  // (for pool releases) moving the file. Nothing is logged as ACCEPTED unless the whole transaction commits.
  await prisma.$transaction(async (tx) => {
    // Serialize concurrent transfers for the same file/candidate and re-verify state under the lock.
    if (actualFileId) {
      await tx.$queryRaw`SELECT id FROM ProcessingFile WHERE id = ${actualFileId} FOR UPDATE`;
      const locked = await tx.processingFile.findUnique({ where: { id: actualFileId }, select: { assignedToId: true } });
      if (!locked || (locked.assignedToId ?? null) !== (currentAssignedToId ?? null)) {
        throw new AppError("FILE_CHANGED", "This file was reassigned by someone else. Refresh and try again.", 409);
      }
    } else {
      await tx.$queryRaw`SELECT id FROM Candidate WHERE id = ${actualCandidateId} FOR UPDATE`;
    }

    await tx.$executeRawUnsafe(
      `UPDATE file_transfer_logs
       SET status = 'CANCELLED', respondedAt = NOW(), respondedById = ?, respondedByName = ?
       WHERE (fileId = ? OR candidateId = ?) AND status = 'PENDING'`,
      session.userId,
      session.user.name,
      actualFileId || "NONE",
      actualCandidateId
    );

    if (isToPool) {
      await tx.$executeRawUnsafe(
        `INSERT INTO file_transfer_logs
         (id, fileId, fileNo, candidateId, candidateNo, candidateName, senderId, senderName, recipientId, recipientName, isPool, status, reason, createdAt, respondedAt, respondedById, respondedByName)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, 'Unassigned Pool', 1, 'ACCEPTED', ?, NOW(), NOW(), ?, ?)`,
        transferId,
        actualFileId,
        file?.fileNo || null,
        actualCandidateId,
        candidate?.candidateNo || null,
        candidate?.fullName || null,
        session.userId,
        session.user.name,
        cleanReason || `Released to Unassigned Pool by ${session.user.name}`,
        session.userId,
        session.user.name
      );

      if (actualFileId) {
        await tx.fileAssignment.updateMany({ where: { fileId: actualFileId, endedAt: null }, data: { endedAt: now } });
        const moved = await tx.processingFile.updateMany({
          where: { id: actualFileId, assignedToId: currentAssignedToId ?? null },
          data: { assignedToId: null, claimedAt: null },
        });
        if (moved.count !== 1) throw new AppError("FILE_CHANGED", "This file was reassigned by someone else. Refresh and try again.", 409);
        await tx.fileAssignment.create({
          data: {
            fileId: actualFileId,
            officerId: session.userId,
            assignedBy: session.userId,
            endedAt: now,
            reason: cleanReason || `Transferred to Unassigned Pool by ${session.user.name}`,
          },
        });
      }

      await tx.candidate.update({ where: { id: actualCandidateId }, data: { assignedToId: null } });

      await tx.activityLog.create({
        data: {
          userId: session.userId,
          module: "Files",
          recordId: actualFileId || actualCandidateId,
          action: "FILE_TRANSFERRED_TO_POOL",
          summary: `Released ${file?.fileNo || candidate?.fullName} to unassigned pool (${reason || "Desk transfer"})`,
        },
      });

      await tx.auditLog.create({
        data: {
          userId: session.userId,
          role: session.user.role.name,
          module: "Files",
          recordId: actualFileId || actualCandidateId,
          action: "FILE_TRANSFERRED_TO_POOL",
          newValue: {
            fileNo: file?.fileNo,
            candidateNo: candidate?.candidateNo,
            candidateName: candidate?.fullName,
            previousOfficerId: currentAssignedToId,
            reason,
          },
          correlationId: crypto.randomUUID(),
        },
      });
      return;
    }

    // Transfer to specific colleague: status = PENDING (Recipient must accept)
    await tx.$executeRawUnsafe(
      `INSERT INTO file_transfer_logs
       (id, fileId, fileNo, candidateId, candidateNo, candidateName, senderId, senderName, recipientId, recipientName, isPool, status, reason, createdAt)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'PENDING', ?, NOW())`,
      transferId,
      actualFileId,
      file?.fileNo || null,
      actualCandidateId,
      candidate?.candidateNo || null,
      candidate?.fullName || null,
      session.userId,
      session.user.name,
      targetOfficer!.id,
      targetOfficer!.name,
      cleanReason || `Transferred to ${targetOfficer!.name} by ${session.user.name}`
    );

    await tx.activityLog.create({
      data: {
        userId: session.userId,
        module: "Files",
        recordId: actualFileId || actualCandidateId,
        action: "TRANSFER_REQUESTED",
        summary: `Transfer requested for ${candidate?.fullName || file?.fileNo} to ${targetOfficer!.name} (Waiting for acceptance)`,
        metadata: { transferId, recipientId: targetOfficer!.id, recipientName: targetOfficer!.name, reason },
      },
    });

    await tx.auditLog.create({
      data: {
        userId: session.userId,
        role: session.user.role.name,
        module: "Files",
        recordId: actualFileId || actualCandidateId,
        action: "TRANSFER_REQUESTED",
        newValue: {
          transferId,
          fileNo: file?.fileNo,
          candidateName: candidate?.fullName,
          senderId: session.userId,
          senderName: session.user.name,
          targetOfficerId: targetOfficer!.id,
          targetOfficerName: targetOfficer!.name,
          reason,
          status: "PENDING",
        },
        correlationId: crypto.randomUUID(),
      },
    });
  });

  if (isToPool) {
    return {
      id: transferId,
      status: "ACCEPTED" as const,
      isPool: true,
      message: `Candidate ${candidate?.fullName || file?.fileNo} released to Unassigned Pool.`,
    };
  }
  return {
    id: transferId,
    status: "PENDING" as const,
    isPool: false,
    recipientName: targetOfficer!.name,
    message: `Transfer sent to ${targetOfficer!.name}. It will be moved to their desk once they accept it.`,
  };
}

/**
 * Accept an incoming transfer.
 * Called by the target recipient officer or Super Admin.
 */
export async function acceptTransfer(transferId: string, session: Session) {
  await ensureTransferTable();

  const rows: any[] = await prisma.$queryRawUnsafe(
    `SELECT * FROM file_transfer_logs WHERE id = ? LIMIT 1`,
    transferId
  );

  if (!rows || rows.length === 0) {
    throw new AppError("NOT_FOUND", "Transfer record not found.", 404);
  }

  const transfer = rows[0];

  if (transfer.status !== "PENDING") {
    throw new AppError(
      "INVALID_STATE",
      `This transfer has already been ${transfer.status.toLowerCase()}.`,
      400
    );
  }

  const superAdmin = isSuperAdmin(session);
  if (!superAdmin && transfer.recipientId !== session.userId) {
    throw new AppError(
      "FORBIDDEN",
      "Only the recipient officer or a Super Administrator can accept this transfer.",
      403
    );
  }

  const now = new Date();

  // Execute acceptance in transaction
  const outcome = await prisma.$transaction(async (tx) => {
    // 1. Claim the transfer atomically: only one concurrent accept can flip PENDING -> ACCEPTED.
    const claimed = await tx.$executeRawUnsafe(
      `UPDATE file_transfer_logs
       SET status = 'ACCEPTED', respondedAt = NOW(), respondedById = ?, respondedByName = ?
       WHERE id = ? AND status = 'PENDING'`,
      session.userId,
      session.user.name,
      transferId
    );
    if (Number(claimed) !== 1) return { error: "ALREADY_RESPONDED" as const };

    const newOfficerId = transfer.recipientId || session.userId;
    const recipient = await tx.user.findFirst({ where: { id: newOfficerId, status: "ACTIVE" }, select: { id: true, officeId: true } });
    const markStale = async () => {
      await tx.$executeRawUnsafe(
        `UPDATE file_transfer_logs SET status = 'CANCELLED', responseNote = ? WHERE id = ?`,
        "Cancelled automatically: file or recipient changed before acceptance",
        transferId
      );
      return { error: "STALE" as const };
    };
    if (!recipient) return markStale();

    // 2. If there is a file, verify it is still the sender's (and inside the accepting user's office), then move it
    if (transfer.fileId) {
      await tx.$queryRaw`SELECT id FROM ProcessingFile WHERE id = ${String(transfer.fileId)} FOR UPDATE`;
      const file = await tx.processingFile.findFirst({
        where: { AND: [{ id: String(transfer.fileId) }, officeScope(session)] },
        select: { id: true, assignedToId: true, status: true, officeId: true },
      });
      if (!file || ["RETURNED", "EXPIRED", "ARCHIVED", "CANCELLED"].includes(file.status)) return markStale();
      const sender = await tx.user.findUnique({ where: { id: String(transfer.senderId) }, include: { role: true } });
      const senderRole = toAppRole(sender?.role?.name || "");
      const senderMayMoveAny = senderRole === "SUPER_ADMIN" || senderRole === "CALL_CENTER";
      if (!senderMayMoveAny && file.assignedToId && file.assignedToId !== transfer.senderId) return markStale();
      if (file.officeId && recipient.officeId && file.officeId !== recipient.officeId && !superAdmin) return markStale();

      const moved = await tx.processingFile.updateMany({
        where: { id: String(transfer.fileId), assignedToId: file.assignedToId ?? null },
        data: { assignedToId: newOfficerId, claimedAt: now },
      });
      if (moved.count !== 1) return markStale();

      await tx.fileAssignment.updateMany({
        where: { fileId: transfer.fileId, endedAt: null },
        data: { endedAt: now },
      });

      await tx.fileAssignment.create({
        data: {
          fileId: transfer.fileId,
          officerId: newOfficerId,
          assignedBy: transfer.senderId,
          reason: `Accepted transfer from ${transfer.senderName}. Note: ${transfer.reason || "None"}`,
        },
      });
    }

    // 3. Update candidate
    if (transfer.candidateId) {
      await tx.candidate.update({
        where: { id: transfer.candidateId },
        data: { assignedToId: newOfficerId },
      });
    }

    // 4. Activity and Audit Logs
    await tx.activityLog.create({
      data: {
        userId: session.userId,
        module: "Files",
        recordId: transfer.fileId || transfer.candidateId,
        action: "TRANSFER_ACCEPTED",
        summary: `Transfer accepted by ${session.user.name} (from ${transfer.senderName})`,
      },
    });

    await tx.auditLog.create({
      data: {
        userId: session.userId,
        role: session.user.role.name,
        module: "Files",
        recordId: transfer.fileId || transfer.candidateId,
        action: "TRANSFER_ACCEPTED",
        newValue: {
          transferId,
          senderId: transfer.senderId,
          senderName: transfer.senderName,
          acceptedById: session.userId,
          acceptedByName: session.user.name,
          newOfficerId,
        },
        correlationId: crypto.randomUUID(),
      },
    });

    return {
      success: true as const,
      transferId,
      fileId: transfer.fileId ? String(transfer.fileId) : null,
      candidateId: String(transfer.candidateId),
      message: `Transfer accepted! Candidate is now on your desk.`,
    };
  });

  if ("error" in outcome) {
    if (outcome.error === "ALREADY_RESPONDED") throw new AppError("INVALID_STATE", "This transfer has already been responded to.", 409);
    throw new AppError("TRANSFER_STALE", "This file is no longer assigned to the sender, so the transfer was cancelled.", 409);
  }
  return outcome;
}

/**
 * Reject an incoming transfer.
 * Called by the target recipient officer or Super Admin.
 */
export async function rejectTransfer(
  transferId: string,
  responseNote: string,
  session: Session
) {
  await ensureTransferTable();

  const rows: any[] = await prisma.$queryRawUnsafe(
    `SELECT * FROM file_transfer_logs WHERE id = ? LIMIT 1`,
    transferId
  );

  if (!rows || rows.length === 0) {
    throw new AppError("NOT_FOUND", "Transfer record not found.", 404);
  }

  const transfer = rows[0];

  if (transfer.status !== "PENDING") {
    throw new AppError(
      "INVALID_STATE",
      `This transfer has already been ${transfer.status.toLowerCase()}.`,
      400
    );
  }

  const superAdmin = isSuperAdmin(session);
  if (!superAdmin && transfer.recipientId !== session.userId) {
    throw new AppError(
      "FORBIDDEN",
      "Only the recipient officer or a Super Administrator can reject this transfer.",
      403
    );
  }

  // Update transfer log to REJECTED (conditional so a concurrent accept/cancel wins cleanly)
  const rejected = await prisma.$executeRawUnsafe(
    `UPDATE file_transfer_logs 
     SET status = 'REJECTED', responseNote = ?, respondedAt = NOW(), respondedById = ?, respondedByName = ?
     WHERE id = ? AND status = 'PENDING'`,
    responseNote.trim() || "Transfer declined by officer",
    session.userId,
    session.user.name,
    transferId
  );
  if (Number(rejected) !== 1) throw new AppError("INVALID_STATE", "This transfer has already been responded to.", 409);

  await prisma.activityLog.create({
    data: {
      userId: session.userId,
      module: "Files",
      recordId: transfer.fileId || transfer.candidateId,
      action: "TRANSFER_REJECTED",
      summary: `Transfer rejected by ${session.user.name} (${responseNote.trim() || "No reason given"})`,
    },
  });

  await prisma.auditLog.create({
    data: {
      userId: session.userId,
      role: session.user.role.name,
      module: "Files",
      recordId: transfer.fileId || transfer.candidateId,
      action: "TRANSFER_REJECTED",
      newValue: {
        transferId,
        senderId: transfer.senderId,
        senderName: transfer.senderName,
        rejectedById: session.userId,
        rejectedByName: session.user.name,
        responseNote,
      },
      correlationId: crypto.randomUUID(),
    },
  });

  return {
    success: true,
    transferId,
    fileId: transfer.fileId ? String(transfer.fileId) : null,
    candidateId: String(transfer.candidateId),
    message: `Transfer rejected. Candidate remains with ${transfer.senderName}.`,
  };
}

/**
 * Cancel an outgoing pending transfer.
 * Called by the sender officer or Super Admin.
 */
export async function cancelTransfer(transferId: string, session: Session) {
  await ensureTransferTable();

  const rows: any[] = await prisma.$queryRawUnsafe(
    `SELECT * FROM file_transfer_logs WHERE id = ? LIMIT 1`,
    transferId
  );

  if (!rows || rows.length === 0) {
    throw new AppError("NOT_FOUND", "Transfer record not found.", 404);
  }

  const transfer = rows[0];

  if (transfer.status !== "PENDING") {
    throw new AppError(
      "INVALID_STATE",
      `This transfer has already been ${transfer.status.toLowerCase()}.`,
      400
    );
  }

  const superAdmin = isSuperAdmin(session);
  if (!superAdmin && transfer.senderId !== session.userId) {
    throw new AppError(
      "FORBIDDEN",
      "Only the sender officer or a Super Administrator can cancel this transfer.",
      403
    );
  }

  const cancelled = await prisma.$executeRawUnsafe(
    `UPDATE file_transfer_logs 
     SET status = 'CANCELLED', respondedAt = NOW(), respondedById = ?, respondedByName = ?
     WHERE id = ? AND status = 'PENDING'`,
    session.userId,
    session.user.name,
    transferId
  );
  if (Number(cancelled) !== 1) throw new AppError("INVALID_STATE", "This transfer has already been responded to.", 409);

  await prisma.activityLog.create({
    data: {
      userId: session.userId,
      module: "Files",
      recordId: transfer.fileId || transfer.candidateId,
      action: "TRANSFER_CANCELLED",
      summary: `Transfer cancelled by ${session.user.name}`,
    },
  });

  return {
    success: true,
    transferId,
    fileId: transfer.fileId ? String(transfer.fileId) : null,
    candidateId: String(transfer.candidateId),
    message: `Transfer cancelled successfully.`,
  };
}

/**
 * Retrieve the full transfer history for a file and/or candidate.
 * Shows every single transfer that ever happened.
 */
export async function getTransferHistory(
  fileId?: string | null,
  candidateId?: string | null,
  session?: Session
): Promise<TransferRecord[]> {
  await ensureTransferTable();

  // When a session is supplied, only expose history for records inside the caller's office scope.
  if (session) {
    const scope = officeScope(session);
    if (fileId) {
      const scoped = await prisma.processingFile.findFirst({ where: { id: fileId, ...scope }, select: { candidateId: true } });
      if (!scoped) throw new AppError("NOT_FOUND", "Candidate file not found in your office.", 404);
      if (candidateId && candidateId !== scoped.candidateId) candidateId = scoped.candidateId;
    } else if (candidateId) {
      const scoped = await prisma.candidate.findFirst({ where: { id: candidateId, ...scope }, select: { id: true } });
      if (!scoped) throw new AppError("NOT_FOUND", "Candidate not found in your office.", 404);
    }
  }

  // If only one is provided, look up the other so we get the complete unified history
  if (fileId && !candidateId) {
    const file = await prisma.processingFile.findFirst({
      where: { id: fileId, ...(session ? officeScope(session) : {}) },
      select: { candidateId: true },
    });
    if (file?.candidateId) candidateId = file.candidateId;
  } else if (!fileId && candidateId) {
    const file = await prisma.processingFile.findFirst({
      where: { candidateId, ...(session ? officeScope(session) : {}) },
      select: { id: true },
    });
    if (file?.id) fileId = file.id;
  }

  if (!fileId && !candidateId) return [];

  const rows: any[] = await prisma.$queryRawUnsafe(
    `SELECT * FROM file_transfer_logs 
     WHERE (fileId = ? AND fileId IS NOT NULL AND fileId != '') 
        OR (candidateId = ? AND candidateId IS NOT NULL AND candidateId != '')
     ORDER BY createdAt DESC`,
    fileId || "___NONE___",
    candidateId || "___NONE___"
  );

  return rows.map(formatTransferRow);
}

/**
 * Get all active pending transfers as a lookup map by fileId and candidateId.
 */
export async function getActivePendingTransfersMap(): Promise<{
  byFileId: Map<string, TransferRecord>;
  byCandidateId: Map<string, TransferRecord>;
}> {
  await ensureTransferTable();

  const rows: any[] = await prisma.$queryRawUnsafe(
    `SELECT * FROM file_transfer_logs WHERE status = 'PENDING' ORDER BY createdAt DESC`
  );

  const byFileId = new Map<string, TransferRecord>();
  const byCandidateId = new Map<string, TransferRecord>();

  for (const row of rows) {
    const formatted = formatTransferRow(row);
    if (formatted.fileId && !byFileId.has(formatted.fileId)) {
      byFileId.set(formatted.fileId, formatted);
    }
    if (formatted.candidateId && !byCandidateId.has(formatted.candidateId)) {
      byCandidateId.set(formatted.candidateId, formatted);
    }
  }

  return { byFileId, byCandidateId };
}

/**
 * Get all transfer counts and records for a specific officer.
 */
export async function getOfficerTransferTelemetry(officerId: string) {
  await ensureTransferTable();

  const incomingRows: any[] = await prisma.$queryRawUnsafe(
    `SELECT * FROM file_transfer_logs 
     WHERE recipientId = ? AND status = 'PENDING' 
     ORDER BY createdAt DESC`,
    officerId
  );

  const outgoingPendingRows: any[] = await prisma.$queryRawUnsafe(
    `SELECT * FROM file_transfer_logs 
     WHERE senderId = ? AND status = 'PENDING' 
     ORDER BY createdAt DESC`,
    officerId
  );

  const outgoingAllRows: any[] = await prisma.$queryRawUnsafe(
    `SELECT * FROM file_transfer_logs 
     WHERE senderId = ? 
     ORDER BY createdAt DESC LIMIT 50`,
    officerId
  );

  const recentHistoryRows: any[] = await prisma.$queryRawUnsafe(
    `SELECT * FROM file_transfer_logs 
     WHERE senderId = ? OR recipientId = ?
     ORDER BY createdAt DESC LIMIT 50`,
    officerId,
    officerId
  );

  return {
    incoming: incomingRows.map(formatTransferRow),
    outgoing: outgoingPendingRows.map(formatTransferRow),
    outgoingAll: outgoingAllRows.map(formatTransferRow),
    recentHistory: recentHistoryRows.map(formatTransferRow),
    incomingCount: incomingRows.length,
    outgoingCount: outgoingPendingRows.length,
  };
}

function formatTransferRow(row: any): TransferRecord {
  return {
    id: String(row.id),
    fileId: row.fileId ? String(row.fileId) : null,
    fileNo: row.fileNo ? String(row.fileNo) : null,
    candidateId: String(row.candidateId),
    candidateNo: row.candidateNo ? String(row.candidateNo) : null,
    candidateName: row.candidateName ? String(row.candidateName) : null,
    senderId: String(row.senderId),
    senderName: String(row.senderName),
    recipientId: row.recipientId ? String(row.recipientId) : null,
    recipientName: row.recipientName ? String(row.recipientName) : null,
    isPool: Boolean(row.isPool),
    status: row.status as TransferStatus,
    reason: row.reason ? String(row.reason) : null,
    responseNote: row.responseNote ? String(row.responseNote) : null,
    createdAt: row.createdAt instanceof Date ? row.createdAt.toISOString() : String(row.createdAt),
    respondedAt: row.respondedAt ? (row.respondedAt instanceof Date ? row.respondedAt.toISOString() : String(row.respondedAt)) : null,
    respondedById: row.respondedById ? String(row.respondedById) : null,
    respondedByName: row.respondedByName ? String(row.respondedByName) : null,
  };
}
