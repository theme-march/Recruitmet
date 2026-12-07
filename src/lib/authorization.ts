import "server-only";
import { cache } from "react";
import { prisma } from "@/lib/prisma";
import type { AwaitedSession } from "@/lib/types";
import { toAppRole } from "@/lib/roles";
import { hasPermission, countryModule } from "@/lib/permission-policy";
import { checkRolePermission } from "@/lib/rbac";
import { AppError } from "@/lib/errors";

export const roleGrants = cache(async (roleId: string) => (await prisma.rolePermission.findMany({ where: { roleId }, include: { permission: true } })).map(row => row.permission));
export const can = cache(async (session: AwaitedSession, module: string, action = "read", page = "*"): Promise<boolean> => {
  if (!session || session.user.status !== "ACTIVE" || session.user.role.status !== "ACTIVE") return false;
  
  const roleName = session.user.role?.name || "";
  const appRole = toAppRole(roleName);
  if (appRole === "SUPER_ADMIN") return true;

  // 1. Enforce Canonical Role-Based Access Control (RBAC)
  if (checkRolePermission(appRole, module, action)) {
    return true;
  }

  // 2. Fallback to any explicit database grants
  const grants = await roleGrants(session.user.roleId);
  if (grants.length > 0 && hasPermission(grants, module, action, page)) {
    return true;
  }

  return false;
});
export async function requirePermission(session: AwaitedSession, module: string, action = "read") {
  if (!session) throw new AppError("UNAUTHORIZED", "Sign in is required.", 401);
  if (!await can(session, module, action)) throw new AppError("FORBIDDEN", `You do not have ${action} access to ${module === "call-center" ? "Office Operations" : module}.`, 403);
}
export function requireSuperAdmin(session: AwaitedSession): asserts session is NonNullable<AwaitedSession> {
  if (!session) throw new AppError("UNAUTHORIZED", "Sign in is required.", 401);
  if (session.user.role.status !== "ACTIVE" || toAppRole(session.user.role.name) !== "SUPER_ADMIN") throw new AppError("FORBIDDEN", "Only Super Administrators can manage system access.", 403);
}
export async function requireFilePermission(session: AwaitedSession, file: { country: string }, action = "read") {
  if (!await can(session, "files", action)) await requirePermission(session, countryModule(file.country), action);
}
export function isSuperAdmin(session: AwaitedSession): boolean {
  if (!session || session.user.status !== "ACTIVE" || session.user.role.status !== "ACTIVE") return false;
  return toAppRole(session.user.role.name) === "SUPER_ADMIN";
}

export function assertCanModifyRecord(
  session: AwaitedSession,
  record: { assignedToId?: string | null; createdById?: string | null },
  entityName = "record"
) {
  if (!session) throw new AppError("UNAUTHORIZED", "Sign in is required.", 401);
  if (isSuperAdmin(session)) return true;

  const isOwner =
    (record.assignedToId && record.assignedToId === session.userId) ||
    (record.createdById && record.createdById === session.userId);

  if (!isOwner) {
    throw new AppError(
      "FORBIDDEN",
      `Access Denied: You cannot modify another officer's ${entityName}. Only the assigned officer or Super Administrator can make changes.`,
      403
    );
  }
  return true;
}

export function officeScope(session: AwaitedSession) {
  if (!session) return { id: { in: [] as string[] } };
  if (toAppRole(session.user.role.name) === "SUPER_ADMIN") return {};
  // Fail closed: a non-super-admin without an office only sees shared (office-less) records.
  if (!session.user.officeId) return { AND: [{ officeId: null }] };
  // AND survives caller-supplied OR search/country filters.
  return { AND: [{ OR: [{ officeId: session.user.officeId }, { officeId: null }] }] };
}

export function candidateDeskScope(session: AwaitedSession, desk?: "my" | "unassigned" | "pool" | "all" | string) {
  if (!session) return { id: { in: [] as string[] } };
  const baseOffice = officeScope(session);
  const appRole = toAppRole(session.user?.role?.name || "");

  if (appRole === "SUPER_ADMIN") {
    if (desk === "my") return { AND: [baseOffice, { assignedToId: session.userId }] };
    if (desk === "unassigned" || desk === "pool") return { AND: [baseOffice, { assignedToId: null }] };
    return baseOffice;
  }

  if (appRole === "PROCESSING_OFFICER") {
    if (desk === "unassigned" || desk === "pool") {
      return { AND: [baseOffice, { assignedToId: null }] };
    }
    return {
      AND: [
        baseOffice,
        {
          OR: [
            { assignedToId: session.userId },
            { createdById: session.userId },
          ],
        },
      ],
    };
  }

  // Regular officer / other roles
  if (desk === "unassigned" || desk === "pool") {
    return { AND: [baseOffice, { assignedToId: null }] };
  }
  if (desk === "my") {
    return {
      AND: [
        baseOffice,
        {
          OR: [
            { assignedToId: session.userId },
            { createdById: session.userId },
          ],
        },
      ],
    };
  }

  // Default for officer: own desk + unassigned candidates they can claim, never other officers' work
  return {
    AND: [
      baseOffice,
      {
        OR: [
          { assignedToId: session.userId },
          { createdById: session.userId },
          { assignedToId: null },
        ],
      },
    ],
  };
}

export function processingFileDeskScope(session: AwaitedSession, desk?: "my" | "unassigned" | "all" | string) {
  if (!session) return { id: { in: [] as string[] } };
  const baseOffice = officeScope(session);
  const appRole = toAppRole(session.user?.role?.name || "");

  if (appRole === "SUPER_ADMIN") {
    if (desk === "my") return { AND: [baseOffice, { assignedToId: session.userId }] };
    if (desk === "unassigned" || desk === "pool") return { AND: [baseOffice, { assignedToId: null }] };
    return baseOffice;
  }

  if (appRole === "PROCESSING_OFFICER") {
    if (desk === "unassigned" || desk === "pool") {
      return { AND: [baseOffice, { assignedToId: null }] };
    }
    // Processing Officers only see their own assigned files
    return { AND: [baseOffice, { assignedToId: session.userId }] };
  }

  if (desk === "my") {
    return { AND: [baseOffice, { assignedToId: session.userId }] };
  }
  if (desk === "unassigned" || desk === "pool") {
    return { AND: [baseOffice, { assignedToId: null }] };
  }
  return baseOffice;
}

/**
 * Candidate-level read/write scope: office scope for everyone, plus own-desk restriction for Processing Officers.
 */
export function candidateAccessScope(session: AwaitedSession) {
  if (!session) return { id: { in: [] as string[] } };
  if (toAppRole(session.user?.role?.name || "") === "PROCESSING_OFFICER") return candidateDeskScope(session);
  return officeScope(session);
}

/**
 * Lead (WorkCall) visibility. WorkCall has no officeId, so the office is inferred from the linked candidate:
 * own assigned leads, plus the unassigned pool limited to leads with no candidate or a candidate in the user's office scope.
 */
export function workCallScope(session: AwaitedSession) {
  if (!session) return { id: { in: [] as string[] } };
  if (toAppRole(session.user.role.name) === "SUPER_ADMIN") return {};
  return {
    OR: [
      { assignedToId: session.userId },
      { assignedToId: null, OR: [{ candidateId: null }, { candidate: officeScope(session) }] },
    ],
  };
}
