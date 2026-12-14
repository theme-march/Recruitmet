import bcrypt from "bcryptjs";
import { withApiAccess } from "@/lib/api-access";
import { prisma } from "@/lib/prisma";
import { AppError, errorResponse } from "@/lib/errors";
import { profileUpdateSchema } from "@/features/auth/schemas";
import { rejectImpersonation, requireOwnStaffAccount } from "@/features/profile/service";

export const GET = withApiAccess("auth/profile", GETHandler);
export const PATCH = withApiAccess("auth/profile", PATCHHandler);

const taken = () => new AppError("DUPLICATE_USER", "This email or username is already used by another account.", 409);

async function GETHandler() {
  try {
    const { user } = await requireOwnStaffAccount();
    return Response.json({
      data: {
        name: user.name,
        email: user.email,
        username: user.username,
        phone: user.phone ?? "",
        employeeId: user.employeeId,
        role: user.role.name,
        office: user.office?.name ?? null,
        hasPhoto: Boolean(user.photo),
        photoVersion: user.photo,
        lastLoginAt: user.lastLoginAt,
        createdAt: user.createdAt,
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}

async function PATCHHandler(request: Request) {
  try {
    const session = await requireOwnStaffAccount();
    await rejectImpersonation();
    const input = profileUpdateSchema.parse(await request.json());
    const user = session.user;

    const emailChanged = input.email !== user.email.toLowerCase();
    const usernameChanged = input.username !== user.username;
    const credentialsChanged = emailChanged || usernameChanged;

    // Changing how you sign in needs the current password, so an unattended screen cannot take over the account.
    if (credentialsChanged && !(await bcrypt.compare(input.currentPassword ?? "", user.passwordHash))) {
      throw new AppError("CURRENT_PASSWORD_INVALID", "Enter your current password to change email or username.", 400);
    }
    if (credentialsChanged) {
      const duplicate = await prisma.user.findFirst({
        where: {
          id: { not: user.id },
          OR: [{ email: input.email }, { username: input.username }, { email: input.username }, { username: input.email }],
        },
        select: { id: true },
      });
      if (duplicate) throw taken();
    }

    await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: user.id },
        data: {
          name: input.name,
          phone: input.phone || null,
          ...(emailChanged ? { email: input.email } : {}),
          ...(usernameChanged ? { username: input.username } : {}),
        },
      });
      if (credentialsChanged) {
        await tx.session.deleteMany({ where: { userId: user.id, id: { not: session.id } } });
        await tx.passwordResetToken.updateMany({ where: { userId: user.id, usedAt: null }, data: { usedAt: new Date() } });
      }
      await tx.auditLog.create({
        data: {
          userId: user.id,
          role: user.role.name,
          module: "Authentication",
          recordId: user.id,
          action: "PROFILE_UPDATE",
          oldValue: { name: user.name, email: user.email, username: user.username, phone: user.phone },
          newValue: { name: input.name, email: input.email, username: input.username, phone: input.phone || null },
          correlationId: crypto.randomUUID(),
        },
      });
    });

    return Response.json({ ok: true, message: "Profile updated." });
  } catch (error) {
    if (typeof error === "object" && error && "code" in error && error.code === "P2002") return errorResponse(taken());
    return errorResponse(error);
  }
}
