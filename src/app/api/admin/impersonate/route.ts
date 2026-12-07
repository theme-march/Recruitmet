import { withApiAccess } from "@/lib/api-access";
export const POST = withApiAccess("admin/impersonate", POSTHandler);
export const DELETE = withApiAccess("admin/impersonate", DELETEHandler);
import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import { getSession, hashToken, SESSION_COOKIE, signSession, verifySessionToken } from "@/lib/session";
import { requireSuperAdmin } from "@/lib/authorization";
import { AppError, errorResponse } from "@/lib/errors";
import { roleHome, toAppRole } from "@/lib/roles";
import { sessionExpiresAt } from "@/lib/auth-policy";

export const IMPERSONATOR_COOKIE = "orbit_impersonator";
// Impersonation is deliberately short-lived: the temporary session and the stored admin token both expire after an hour.
const IMPERSONATION_TTL_MS = 60 * 60 * 1000;

async function POSTHandler(request: Request) {
  try {
    const session = await getSession();
    requireSuperAdmin(session);

    const body = await request.json().catch(() => ({}));
    const userId = body?.userId;
    if (!userId || typeof userId !== "string") {
      throw new AppError("INVALID_REQUEST", "Staff user ID is required.", 400);
    }

    const targetUser = await prisma.user.findUnique({
      where: { id: userId },
      include: { role: true, office: true },
    });

    if (!targetUser) {
      throw new AppError("NOT_FOUND", "Staff account not found.", 404);
    }

    if (targetUser.status !== "ACTIVE") {
      throw new AppError(
        "ACCOUNT_NOT_ACTIVE",
        `Cannot access account because its status is ${targetUser.status}. Resume the account first.`,
        400
      );
    }

    if (targetUser.role.status !== "ACTIVE") {
      throw new AppError("ROLE_NOT_ACTIVE", "The assigned role is currently inactive.", 400);
    }

    const cookieStore = await cookies();
    const currentAdminToken = cookieStore.get(SESSION_COOKIE)?.value;
    if (!currentAdminToken) {
      throw new AppError("UNAUTHORIZED", "Active session not found.", 401);
    }

    const normalExpires = sessionExpiresAt();
    const expires = new Date(Math.min(normalExpires.getTime(), Date.now() + IMPERSONATION_TTL_MS));
    const targetToken = await signSession(
      {
        userId: targetUser.id,
        role: targetUser.role.name,
        officeId: targetUser.officeId ?? undefined,
      },
      expires
    );

    await prisma.session.create({
      data: {
        userId: targetUser.id,
        tokenHash: hashToken(targetToken),
        expiresAt: expires,
        device: `Super Admin Impersonation (by ${session!.userId})`.slice(0, 190),
      },
    });

    await prisma.auditLog.create({
      data: {
        userId: session.userId,
        role: session.user.role.name,
        module: "Administration",
        recordId: targetUser.id,
        action: "IMPERSONATE_USER",
        newValue: {
          targetUserId: targetUser.id,
          targetName: targetUser.name,
          targetRole: targetUser.role.name,
          impersonatorUserId: session!.userId,
          impersonatorSessionExpires: expires.toISOString(),
        },
        correlationId: crypto.randomUUID(),
      },
    });

    const redirectUrl = roleHome(toAppRole(targetUser.role.name));
    const response = NextResponse.json({
      ok: true,
      redirectUrl,
      staffName: targetUser.name,
    });

    // If not already impersonating, preserve admin's token
    const existingImpersonator = cookieStore.get(IMPERSONATOR_COOKIE)?.value;
    if (!existingImpersonator) {
      response.cookies.set(IMPERSONATOR_COOKIE, currentAdminToken, {
        httpOnly: true,
        sameSite: "strict",
        secure: process.env.NODE_ENV === "production",
        path: "/",
        expires,
      });
    }

    response.cookies.set(SESSION_COOKIE, targetToken, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      expires,
    });

    return response;
  } catch (error) {
    return errorResponse(error);
  }
}

async function DELETEHandler() {
  try {
    const cookieStore = await cookies();
    const impersonatorToken = cookieStore.get(IMPERSONATOR_COOKIE)?.value;
    if (!impersonatorToken) {
      throw new AppError("NOT_IMPERSONATING", "No active impersonation session.", 400);
    }

    const adminPayload = await verifySessionToken(impersonatorToken);
    if (!adminPayload) {
      throw new AppError("UNAUTHORIZED", "Invalid impersonator token. Please log in.", 401);
    }

    const adminSession = await prisma.session.findUnique({
      where: { tokenHash: hashToken(impersonatorToken) },
      include: { user: { include: { role: true } } },
    });

    if (
      !adminSession ||
      adminSession.user.status !== "ACTIVE" ||
      toAppRole(adminSession.user.role.name) !== "SUPER_ADMIN"
    ) {
      // Admin session is invalid, clear cookies and redirect to login
      const response = NextResponse.json({ ok: false, redirectUrl: "/login" }, { status: 401 });
      response.cookies.delete(SESSION_COOKIE);
      response.cookies.delete(IMPERSONATOR_COOKIE);
      return response;
    }

    // Clean up temporary impersonation session from database
    const currentStaffToken = cookieStore.get(SESSION_COOKIE)?.value;
    const staffSession = currentStaffToken
      ? await prisma.session.findUnique({ where: { tokenHash: hashToken(currentStaffToken) }, select: { userId: true } })
      : null;
    await prisma.auditLog.create({
      data: {
        userId: adminSession.userId,
        role: adminSession.user.role.name,
        module: "Administration",
        recordId: staffSession?.userId ?? adminSession.userId,
        action: "IMPERSONATE_USER_END",
        newValue: { targetUserId: staffSession?.userId ?? null, impersonatorUserId: adminSession.userId },
        correlationId: crypto.randomUUID(),
      },
    });
    if (currentStaffToken) {
      await prisma.session.deleteMany({
        where: { tokenHash: hashToken(currentStaffToken) },
      });
    }

    const response = NextResponse.json({
      ok: true,
      redirectUrl: "/permissions",
    });

    // Restore admin token as session cookie
    response.cookies.set(SESSION_COOKIE, impersonatorToken, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      expires: adminSession.expiresAt,
    });

    // Clear impersonator cookie
    response.cookies.delete(IMPERSONATOR_COOKIE);

    return response;
  } catch (error) {
    return errorResponse(error);
  }
}
