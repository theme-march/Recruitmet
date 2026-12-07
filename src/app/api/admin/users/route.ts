import { withApiAccess } from "@/lib/api-access";
export const GET = withApiAccess("admin/users", GETHandler);
export const POST = withApiAccess("admin/users", POSTHandler);
export const PATCH = withApiAccess("admin/users", PATCHHandler);
export const DELETE = withApiAccess("admin/users", DELETEHandler);
import { hash } from "bcryptjs";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { AppError, errorResponse } from "@/lib/errors";
import { pageResult, parsePagination } from "@/lib/pagination";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { agentRoleNames, toAppRole } from "@/lib/roles";
import { requireSuperAdmin } from "@/lib/authorization";

const createSchema = z.object({
  name: z.string().trim().min(2).max(150), email: z.string().trim().email().max(254).toLowerCase(),
  username: z.string().trim().min(3).max(80), employeeId: z.string().max(50).optional(),
  phone: z.string().max(30).optional(), roleId: z.string().min(1),
  officeId: z.string().min(1).optional(), password: z.string().min(12).max(128),
}).strict();
const updateSchema = z.object({
  userId: z.string().min(1), status: z.enum(["ACTIVE", "INACTIVE", "HOLD", "LOCKED", "ON_LEAVE"]).optional(),
  roleId: z.string().min(1).optional(), officeId: z.string().nullable().optional(),
  password: z.string().min(12).max(128).optional(),
  email: z.string().trim().email().max(254).toLowerCase().optional(),
  username: z.string().trim().min(3).max(80).optional(),
}).strict();

async function assignableRole(roleId: string) {
  const role = await prisma.role.findUnique({ where: { id: roleId } });
  if (!role || role.status !== "ACTIVE") throw new AppError("INVALID_ROLE", "Choose an active role.", 422);
  if (toAppRole(role.name) === "SUPER_ADMIN") throw new AppError("SINGLE_SUPER_ADMIN", "The system has one protected Super Administrator. Choose an office or custom staff role.", 409);
  if (toAppRole(role.name) === "AGENT") throw new AppError("PORTAL_ROLE", "Manage agent portal accounts from their agent profile.", 422);
  return role;
}
async function validateOffice(id?: string | null) {
  if (id && !await prisma.office.findUnique({ where: { id } })) throw new AppError("INVALID_OFFICE", "Office not found.", 422);
}
async function GETHandler(request: Request) {
  try {
    requireSuperAdmin(await getSession());
    const url = new URL(request.url);
    const monitorId = url.searchParams.get("monitorId");

    if (monitorId) {
      const staffUser = await prisma.user.findUnique({
        where: { id: monitorId },
        include: {
          role: true,
          office: true,
          assignedFiles: {
            include: {
              candidate: { select: { fullName: true, passportNo: true, preferredCountry: true } },
            },
            orderBy: { createdAt: "desc" },
          },
          loginHistory: {
            take: 5,
            orderBy: { createdAt: "desc" },
          },
          activities: {
            take: 10,
            orderBy: { createdAt: "desc" },
          },
        },
      });

      if (!staffUser) throw new AppError("NOT_FOUND", "Staff member not found.", 404);

      const stageCounts: Record<string, number> = {};
      for (const f of staffUser.assignedFiles) {
        const stage = f.currentStage || "Unassigned";
        stageCounts[stage] = (stageCounts[stage] || 0) + 1;
      }

      return Response.json({
        ok: true,
        data: {
          id: staffUser.id,
          name: staffUser.name,
          username: staffUser.username,
          email: staffUser.email,
          phone: staffUser.phone,
          status: staffUser.status,
          role: staffUser.role.name,
          office: staffUser.office?.name || "Not assigned",
          lastLoginAt: staffUser.lastLoginAt,
          createdAt: staffUser.createdAt,
          totalFiles: staffUser.assignedFiles.length,
          activeFiles: staffUser.assignedFiles.filter((f) => f.status === "ACTIVE").length,
          completedFiles: staffUser.assignedFiles.filter((f) => f.status === "COMPLETED").length,
          stageCounts,
          files: staffUser.assignedFiles.slice(0, 50).map((f) => ({
            id: f.id,
            fileNo: f.fileNo,
            candidateName: f.candidate?.fullName || "—",
            passportNo: f.candidate?.passportNo || "—",
            country: f.country || f.candidate?.preferredCountry || "—",
            currentStage: f.currentStage,
            status: f.status,
            openedAt: f.openedAt,
          })),
          recentLogins: staffUser.loginHistory.map((l) => ({
            id: l.id,
            createdAt: l.createdAt,
            ip: l.ip,
            device: l.device,
            result: l.result,
          })),
          recentActivities: staffUser.activities.map((a) => ({
            id: a.id,
            createdAt: a.createdAt,
            action: a.action,
            details: a.summary || (a.metadata ? JSON.stringify(a.metadata) : ""),
          })),
        },
      }, { headers: { "Cache-Control": "no-store" } });
    }

    const p = parsePagination(request.url);
    // Apply the staff scope before search, pagination and counting. Agent portal
    // accounts are managed from their agent profile, including legacy aliases.
    const where: Prisma.UserWhereInput = {
      agentId: null,
      role: { name: { notIn: [...agentRoleNames] } },
      ...(p.q ? { OR: [{ name: { contains: p.q } }, { email: { contains: p.q } }, { username: { contains: p.q } }] } : {}),
    };
    const [data, total] = await Promise.all([
      prisma.user.findMany({ where, skip: p.skip, take: p.take, orderBy: { createdAt: "desc" }, select: {
        id: true, employeeId: true, name: true, email: true, username: true, phone: true, status: true,
        role: { select: { id: true, name: true } }, office: { select: { id: true, name: true } }, lastLoginAt: true, createdAt: true,
      } }), prisma.user.count({ where }),
    ]);
    return Response.json(pageResult(data, total, p.page, p.pageSize), { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return errorResponse(error); }
}
async function POSTHandler(request: Request) {
  try {
    const session = await getSession(); requireSuperAdmin(session);
    const input = createSchema.parse(await request.json());
    const role = await assignableRole(input.roleId);
    await validateOffice(input.officeId);
    const duplicate = await prisma.user.findFirst({ where: { OR: [{ email: input.email }, { username: input.username }, ...(input.employeeId ? [{ employeeId: input.employeeId }] : [])] } });
    if (duplicate) throw new AppError("DUPLICATE_USER", "Email, username or employee ID is already in use.", 409);
    const passwordHash = await hash(input.password, 12);
    const user = await prisma.$transaction(async tx => {
      const created = await tx.user.create({ data: { name: input.name, email: input.email, username: input.username, employeeId: input.employeeId || null, phone: input.phone || null, roleId: role.id, officeId: input.officeId || null, passwordHash }, select: { id: true, name: true } });
      await tx.auditLog.create({ data: { userId: session.userId, role: session.user.role.name, module: "Administration", recordId: created.id, action: "CREATE_STAFF", newValue: { name: input.name, roleId: role.id, officeId: input.officeId ?? null }, correlationId: crypto.randomUUID() } });
      return created;
    });
    return Response.json({ ok: true, data: user }, { status: 201 });
  } catch (error) { return errorResponse(error); }
}
async function PATCHHandler(request: Request) {
  try {
    const session = await getSession(); requireSuperAdmin(session);
    const input = updateSchema.parse(await request.json());
    const existing = await prisma.user.findUnique({ where: { id: input.userId }, include: { role: true } });
    if (!existing) throw new AppError("NOT_FOUND", "User not found.", 404);
    const emailChanged = input.email !== undefined && input.email !== existing.email;
    const usernameChanged = input.username !== undefined && input.username !== existing.username;
    const credentialsChanged = emailChanged || usernameChanged || Boolean(input.password);
    if (usernameChanged && await prisma.user.findFirst({ where: { username: input.username, id: { not: existing.id } } })) throw new AppError("DUPLICATE_USER", "This username is already used by another account.", 409);
    if (emailChanged && await prisma.user.findFirst({ where: { email: input.email, id: { not: existing.id } } })) throw new AppError("DUPLICATE_EMAIL", "This email is already used by another account.", 409);
    if (toAppRole(existing.role.name) === "AGENT" && input.roleId && input.roleId !== existing.roleId) throw new AppError("PORTAL_ROLE", "Portal accounts cannot be reassigned as staff.", 422);
    if (input.roleId) await assignableRole(input.roleId);
    await validateOffice(input.officeId);
    // Protect every existing Super Admin from accidental demotion/lockout.
    if (toAppRole(existing.role.name) === "SUPER_ADMIN" && ((input.roleId && input.roleId !== existing.roleId) || (input.status && input.status !== "ACTIVE"))) throw new AppError("PROTECTED_ACCOUNT", "Super Administrator accounts cannot be disabled or demoted here.", 409);
    const data: Prisma.UserUpdateInput = {
      ...(input.email ? { email: input.email } : {}),
      ...(usernameChanged ? { username: input.username } : {}),
      ...(input.status ? { status: input.status } : {}),
      ...(input.roleId ? { role: { connect: { id: input.roleId } } } : {}),
      ...(input.officeId !== undefined ? { office: input.officeId ? { connect: { id: input.officeId } } : { disconnect: true } } : {}),
      ...(input.password ? { passwordHash: await hash(input.password, 12) } : {}),
    };
    await prisma.$transaction(async tx => {
      await tx.user.update({ where: { id: existing.id }, data });
      // Credential and status changes invalidate all existing sessions. Role changes
      // take effect on the next request through the database-backed session/DAL.
      if (credentialsChanged || (input.status && input.status !== "ACTIVE")) await tx.session.deleteMany({ where: { userId: existing.id } });
      if (credentialsChanged) await tx.passwordResetToken.updateMany({ where: { userId: existing.id, usedAt: null }, data: { usedAt: new Date() } });
      await tx.auditLog.create({ data: { userId: session.userId, role: session.user.role.name, module: "Administration", recordId: existing.id, action: "UPDATE_USER_ACCESS", oldValue: { email: existing.email, roleId: existing.roleId, status: existing.status, officeId: existing.officeId }, newValue: { email: input.email ?? existing.email, roleId: input.roleId ?? existing.roleId, status: input.status ?? existing.status, officeId: input.officeId === undefined ? existing.officeId : input.officeId, passwordReset: Boolean(input.password) }, correlationId: crypto.randomUUID() } });
    });
    return Response.json({ ok: true, reauthRequired: credentialsChanged && existing.id === session.userId });
  } catch (error) {
    if (typeof error === "object" && error && "code" in error && error.code === "P2002") return errorResponse(new AppError("DUPLICATE_EMAIL", "This email is already used by another account.", 409));
    return errorResponse(error);
  }
}
async function DELETEHandler(request: Request) {
  try {
    const session = await getSession();
    requireSuperAdmin(session);
    const url = new URL(request.url);
    let userId = url.searchParams.get("userId");
    if (!userId) {
      const body = await request.json().catch(() => ({}));
      userId = (body as any)?.userId;
    }
    if (!userId) {
      throw new AppError("INVALID_REQUEST", "Staff user ID is required.", 400);
    }

    const existing = await prisma.user.findUnique({
      where: { id: userId },
      include: { role: true },
    });
    if (!existing) throw new AppError("NOT_FOUND", "User not found.", 404);

    if (toAppRole(existing.role.name) === "SUPER_ADMIN") {
      throw new AppError("PROTECTED_ACCOUNT", "Super Administrator accounts cannot be deleted.", 409);
    }
    if (existing.id === session.userId) {
      throw new AppError("PROTECTED_ACCOUNT", "You cannot delete your own account.", 409);
    }

    const verifications = await prisma.documentVerification.count({ where: { verifierId: userId } });
    if (verifications > 0) {
      throw new AppError(
        "STAFF_HAS_VERIFICATIONS",
        `${existing.name} verified ${verifications} document(s), so the account cannot be permanently deleted without falsifying that record. Use Deactivate instead.`,
        409,
      );
    }

    await prisma.$transaction(async (tx) => {
      // 1. Delete sessions and tokens
      await tx.session.deleteMany({ where: { userId } });
      await tx.passwordResetToken.deleteMany({ where: { userId } });

      // 3. Unassign from candidates
      await tx.$executeRawUnsafe(
        "UPDATE `candidate` SET `assignedAccountantId` = NULL WHERE `assignedAccountantId` = ?",
        userId
      );
      await tx.$executeRawUnsafe(
        "UPDATE `candidate` SET `assignedToId` = NULL WHERE `assignedToId` = ?",
        userId
      );
      await tx.$executeRawUnsafe(
        "UPDATE `candidate` SET `createdById` = NULL WHERE `createdById` = ?",
        userId
      );

      // 4. Unassign from processing files
      await tx.processingFile.updateMany({
        where: { assignedToId: userId },
        data: { assignedToId: null },
      });

      // 5. Unassign from work calls and follow-ups
      await tx.workCall.updateMany({
        where: { assignedToId: userId },
        data: { assignedToId: null },
      });
      await tx.followUp.updateMany({
        where: { assignedToId: userId },
        data: { assignedToId: null },
      });
      await tx.callRecord.updateMany({
        where: { officerId: userId },
        data: { officerId: null },
      });

      // 6. Keep the history rows but detach them from the deleted account.
      await tx.loginHistory.updateMany({ where: { userId }, data: { userId: null } });
      await tx.activityLog.updateMany({ where: { userId }, data: { userId: null } });
      await tx.auditLog.updateMany({ where: { userId }, data: { userId: null } });

      // 7. Permanently remove the account.
      await tx.user.delete({ where: { id: userId } });

      // 8. Record audit log for staff deletion
      await tx.auditLog.create({
        data: {
          userId: session.userId,
          role: session.user.role.name,
          module: "Administration",
          recordId: userId,
          action: "DELETE_STAFF",
          oldValue: {
            name: existing.name,
            email: existing.email,
            username: existing.username,
            role: existing.role.name,
            status: existing.status,
          },
          correlationId: crypto.randomUUID(),
        },
      });
    });

    return Response.json({
      ok: true,
      message: `Staff account "${existing.name}" has been permanently deleted.`,
    });
  } catch (error) {
    return errorResponse(error);
  }
}
