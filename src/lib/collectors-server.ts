import "server-only";
import { prisma } from "@/lib/prisma";
import type { CollectorInfo } from "@/lib/collector-info";

/** Resolves the collector recorded on a payment (user id, name, username or email) to the staff account. */
export async function loadCollectorResolver(): Promise<(raw?: string | null) => CollectorInfo | null> {
  const users = await prisma.user.findMany({
    where: { agentId: null },
    select: { id: true, name: true, username: true, email: true, role: { select: { name: true } }, office: { select: { name: true } } },
  });
  const byKey = new Map<string, CollectorInfo>();
  for (const user of users) {
    const info = { name: user.name, role: user.role.name, email: user.email, office: user.office?.name ?? "" };
    for (const key of [user.name, user.username, user.email, user.id]) byKey.set(key.trim().toLowerCase(), info);
  }
  return (raw) => (raw ? byKey.get(raw.trim().toLowerCase()) ?? null : null);
}
