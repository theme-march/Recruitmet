import "server-only";

import { prisma } from "@/lib/prisma";
import { can, officeScope, isSuperAdmin } from "@/lib/authorization";
import { AppError } from "@/lib/errors";
import type { AwaitedSession } from "@/lib/types";

type Session = NonNullable<AwaitedSession>;

export async function verifyDocument(
  documentId: string,
  status: "VERIFIED" | "REJECTED",
  reason: string | undefined,
  session: Session
) {
  if (!(await can(session, "documents", "Verify"))) {
    throw new AppError("FORBIDDEN", "Verify permission is required.", 403);
  }

  const document = await prisma.document.findUnique({
    where: { id: documentId },
    include: { file: { select: { officeId: true } }, versions: { select: { uploadedBy: true } } },
  });
  if (!document) {
    throw new AppError("NOT_FOUND", "Document not found.", 404);
  }
  const scope = officeScope(session);
  if ("officeId" in scope && document.file?.officeId !== scope.officeId) {
    throw new AppError("NOT_FOUND", "Document not found.", 404);
  }
  if (!isSuperAdmin(session) && document.versions.some((v) => v.uploadedBy === session.userId)) {
    throw new AppError("FORBIDDEN", "You cannot verify a document you uploaded.", 403);
  }
  if (["VERIFIED", "REJECTED"].includes(document.status) && document.status !== status && !reason?.trim()) {
    throw new AppError("REASON_REQUIRED", "A reason is required to change a verification decision.", 422);
  }

  return prisma.$transaction(async (tx) => {
    const updated = await tx.document.update({
      where: { id: documentId },
      data: { status, verifiedBy: session.user.name },
    });

    await tx.documentVerification.create({
      data: {
        documentId,
        verifierId: session.userId,
        status,
        reason,
      },
    });

    await tx.documentHistory.create({
      data: {
        documentId,
        action: status,
        actorId: session.userId,
        metadata: { reason },
      },
    });

    await tx.auditLog.create({
      data: {
        userId: session.userId,
        role: session.user.role.name,
        module: "Documents",
        recordId: documentId,
        action: status,
        oldValue: { status: document.status },
        newValue: { status },
        reason,
        correlationId: crypto.randomUUID(),
      },
    });

    return updated;
  });
}
