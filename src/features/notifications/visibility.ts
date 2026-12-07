import "server-only";

import type { Prisma } from "@prisma/client";
import { toAppRole } from "@/lib/roles";
import type { AwaitedSession } from "@/lib/types";

type Session = NonNullable<AwaitedSession>;

/**
 * Notifications a user can see in their bell:
 *  - addressed to them personally (recipient = user id),
 *  - addressed to their role (e.g. "SUPER_ADMIN" for discount requests),
 *  - and already due (scheduled reminders stay hidden until their time).
 */
export function visibleNotificationsWhere(session: Session): Prisma.NotificationWhereInput {
  const roleKey = toAppRole(session.user.role?.name);
  const recipients = [session.userId, roleKey];
  return {
    recipient: { in: recipients },
    OR: [{ scheduledAt: null }, { scheduledAt: { lte: new Date() } }],
  };
}

export function canSeeNotification(
  session: Session,
  row: { recipient: string; scheduledAt: Date | null },
) {
  const roleKey = toAppRole(session.user.role?.name);
  const mine = row.recipient === session.userId || row.recipient === roleKey;
  return mine && (!row.scheduledAt || row.scheduledAt <= new Date());
}
