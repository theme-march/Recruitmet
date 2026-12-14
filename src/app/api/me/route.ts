import { withApiAccess } from "@/lib/api-access";
export const GET = withApiAccess("me", GETHandler);
import { cookies } from "next/headers";
import { AppError, errorResponse } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { visibleNotificationsWhere } from "@/features/notifications/visibility";
import { getSession } from "@/lib/session";
import { roleHome, roleLabel, toAppRole } from "@/lib/roles";
import { getRoleCatalog } from "@/lib/role-administration";
import { can, roleGrants } from "@/lib/authorization";
import { hasPermission } from "@/lib/permission-policy";
import { checkRolePermission } from "@/lib/rbac";

async function GETHandler() {
  try {
    const session = await getSession();
    if (!session) throw new AppError("UNAUTHORIZED", "Sign in is required.", 401);
    const unreadNotifications = await prisma.notification.count({ where: { AND: [visibleNotificationsWhere(session), { readAt: null }] } });
    const roleKey = toAppRole(session.user.role.name);
    const isSuperAdmin = roleKey === "SUPER_ADMIN";
    const isImpersonating = Boolean((await cookies()).get("orbit_impersonator")?.value);

    const canCreateDemands = isSuperAdmin || (await can(session, "office-vendor", "Create"));
    const canEditDemands = isSuperAdmin || (await can(session, "office-vendor", "Edit"));
    const canDeleteDemands = isSuperAdmin || (await can(session, "office-vendor", "Delete"));
    const canManageDemands = canCreateDemands || canEditDemands;

    const canCreateInterviews = isSuperAdmin || (await can(session, "registration", "Create"));
    const canEditInterviews = isSuperAdmin || (await can(session, "registration", "Edit"));
    const canDeleteInterviews = isSuperAdmin || (await can(session, "registration", "Delete"));
    const canManageInterviews = canCreateInterviews || canEditInterviews;

    const catalog = await getRoleCatalog();
    const grants = await roleGrants(session.user.roleId);
    const roleName = session.user.role?.name || "";
    const appRole = toAppRole(roleName);

    const canModule = (mId: string, action: string) => {
      if (isSuperAdmin) return true;
      if (checkRolePermission(appRole, mId, action)) return true;
      if (grants.length > 0 && hasPermission(grants, mId, action)) return true;
      return false;
    };

    const allowedModules = catalog.filter(m => canModule(m.id, "read")).map(m => m.id);
    const granularPermissions = Object.fromEntries(catalog.map(m => [m.id, m.actions.filter(a => canModule(m.id, a))]));

    return Response.json(
      {
        data: {
          id: session.userId,
          name: session.user.name,
          email: session.user.email,
          photo: session.user.photo,
          role: roleKey === "CUSTOM" ? session.user.role.name : roleLabel(roleKey),
          roleKey,
          isImpersonating,
          home: roleHome(roleKey),
          office: session.user.office?.name ?? null,
          agentId: session.user.agentId ?? null,
          unreadNotifications,
          allowedModules,
          granularPermissions,
          permissions: {
            canManageDemands,
            canCreateDemands,
            canEditDemands,
            canDeleteDemands,
            canManageInterviews,
            canCreateInterviews,
            canEditInterviews,
            canDeleteInterviews,
          },
        },
      },
      {
        headers: {
          "Cache-Control": "private, no-store",
        },
      }
    );
  } catch (error) {
    return errorResponse(error);
  }
}
