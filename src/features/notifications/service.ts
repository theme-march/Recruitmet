import "server-only";

import { prisma } from "@/lib/prisma";
import { can } from "@/lib/authorization";
import { AppError } from "@/lib/errors";
import type { AwaitedSession } from "@/lib/types";
import { channelFor } from "./channels";
import { canSeeNotification, visibleNotificationsWhere } from "./visibility";

type Session = NonNullable<AwaitedSession>;

export async function sendNotification(id: string, session: Session) {
  if (!(await can(session, "notifications", "Add"))) {
    throw new AppError("FORBIDDEN", "Notification send permission is required.", 403);
  }

  const row = await prisma.notification.findUnique({ where: { id } });
  if (!row) {
    throw new AppError("NOT_FOUND", "Notification not found.", 404);
  }

  if (["Delivered", "Read"].includes(row.status)) {
    return row;
  }

  const result = await channelFor(row.channel).send({
    recipient: row.recipient,
    title: row.title,
    message: row.message,
  });

  const updated = await prisma.notification.update({
    where: { id },
    data: {
      status: result.delivered ? "Delivered" : "Failed",
      sentAt: new Date(),
      retryCount: result.delivered ? row.retryCount : row.retryCount + 1,
      lastError: result.error ?? null,
    },
  });

  await prisma.auditLog.create({
    data: {
      userId: session.userId,
      role: session.user.role.name,
      module: "Notifications",
      recordId: id,
      action: result.delivered ? "SEND" : "SEND_FAILED",
      newValue: { channel: row.channel, result },
      correlationId: crypto.randomUUID(),
    },
  });

  return updated;
}

export async function markRead(id: string, session: Session) {
  const row = await prisma.notification.findUnique({ where: { id } });
  if (!row || !canSeeNotification(session, row)) {
    throw new AppError("NOT_FOUND", "Notification not found.", 404);
  }
  if (row.readAt) return row;

  return prisma.notification.update({
    where: { id },
    data: { status: "Read", readAt: new Date() },
  });
}

export async function markAllRead(session: Session) {
  const result = await prisma.notification.updateMany({
    where: { AND: [visibleNotificationsWhere(session), { readAt: null }] },
    data: { status: "Read", readAt: new Date() },
  });
  return result.count;
}
