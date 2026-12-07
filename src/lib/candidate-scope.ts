import { officeScope } from "@/lib/authorization";
import { toAppRole } from "@/lib/roles";
import type { AwaitedSession } from "@/lib/types";

/**
 * Candidates the signed-in user may see:
 * - Office Operations: only the ones they registered.
 * - Processing Officer: only the ones on their own desk (assigned to them, or whose file is assigned to them).
 * - Everyone else: their office scope.
 */
export function visibleCandidateWhere(session: NonNullable<AwaitedSession>) {
  const role = toAppRole(session.user?.role?.name || "");
  if (role === "CALL_CENTER") return { createdById: session.userId };
  if (role === "PROCESSING_OFFICER") {
    return {
      AND: [
        officeScope(session),
        { OR: [{ assignedToId: session.userId }, { files: { some: { assignedToId: session.userId } } }] },
      ],
    };
  }
  return officeScope(session);
}
