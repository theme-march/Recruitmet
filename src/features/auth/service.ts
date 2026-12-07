import "server-only";

import { createHash, randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { AppError } from "@/lib/errors";

const hash = (value: string) => createHash("sha256").update(value).digest("hex");

export async function loginRisk(identity: string, ip?: string) {
  const since = new Date(Date.now() - 15 * 60 * 1000);

  const identityPromise = prisma.loginHistory.count({
    where: { identity, createdAt: { gte: since }, result: "Failed" },
  });

  // Lock key is identity+ip so an attacker's IP cannot lock the real user out from other IPs.
  const identityIpPromise = ip
    ? prisma.loginHistory.count({
        where: { identity, ip, createdAt: { gte: since }, result: "Failed" },
      })
    : Promise.resolve(0);

  const ipPromise = ip
    ? prisma.loginHistory.count({
        where: { ip, createdAt: { gte: since }, result: "Failed" },
      })
    : Promise.resolve(0);

  const [identityFailures, ipFailures, identityIpFailures] = await Promise.all([identityPromise, ipPromise, identityIpPromise]);

  // Captcha required after 3 failures for this account OR 5 failures from this IP
  const captchaRequired = identityFailures >= 3 || ipFailures >= 5;

  // Lockout after 10 failures for this identity OR 20 failures from this IP
  // (identity-wide failures only force a captcha, never a lock, to avoid lockout-DoS)
  const locked = (ip ? identityIpFailures : identityFailures) >= 10 || ipFailures >= 20;

  return {
    failures: Math.max(identityFailures, ipFailures),
    identityFailures,
    ipFailures,
    captchaRequired,
    locked,
  };
}

export async function recordLogin(data: {
  userId?: string;
  identity: string;
  result: string;
  reason?: string;
  ip?: string;
  device?: string;
  userAgent?: string;
}) {
  await prisma.loginHistory.create({ data });
}

const RESET_RESEND_WINDOW_MS = 5 * 60 * 1000;
const RESET_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const RESET_LIMIT_PER_IDENTITY = 3;
const RESET_LIMIT_PER_IP = 10;
const resetAttempts = new Map<string, number[]>();

/** In-memory sliding-window limiter (per instance). Returns true when the request is allowed. */
function allowResetAttempt(key: string, limit: number) {
  const now = Date.now();
  const recent = (resetAttempts.get(key) ?? []).filter((t) => now - t < RESET_LIMIT_WINDOW_MS);
  if (recent.length >= limit) {
    resetAttempts.set(key, recent);
    return false;
  }
  recent.push(now);
  resetAttempts.set(key, recent);
  if (resetAttempts.size > 10_000) {
    for (const [k, v] of resetAttempts) if (v.every((t) => now - t >= RESET_LIMIT_WINDOW_MS)) resetAttempts.delete(k);
  }
  return true;
}

export async function createPasswordReset(identity: string, ip?: string) {
  const identityKey = `id:${identity.trim().toLowerCase()}`;
  // Always consume both budgets (no short-circuit) so the response never reveals whether the account exists.
  const identityAllowed = allowResetAttempt(identityKey, RESET_LIMIT_PER_IDENTITY);
  const ipAllowed = ip ? allowResetAttempt(`ip:${ip}`, RESET_LIMIT_PER_IP) : true;
  if (!identityAllowed || !ipAllowed) {
    throw new AppError("TOO_MANY_ATTEMPTS", "Too many recovery requests. Please try again later.", 429);
  }

  const user = await prisma.user.findFirst({
    where: {
      OR: [{ email: identity }, { username: identity }],
    },
  });

  if (!user) return null;

  // A token issued moments ago is still valid: do not rotate/delete it on every request (stops token churn).
  const recent = await prisma.passwordResetToken.findFirst({
    where: { userId: user.id, usedAt: null, createdAt: { gte: new Date(Date.now() - RESET_RESEND_WINDOW_MS) } },
    select: { id: true },
  });
  if (recent) return null;

  await prisma.passwordResetToken.deleteMany({
    where: { userId: user.id, usedAt: null },
  });

  const token = randomBytes(32).toString("hex");

  await prisma.passwordResetToken.create({
    data: {
      userId: user.id,
      tokenHash: hash(token),
      expiresAt: new Date(Date.now() + 30 * 60 * 1000),
    },
  });

  await prisma.notification.create({
    data: {
      recipient: user.id,
      title: "Password reset requested",
      message: "A password reset was requested. The recovery token expires in 30 minutes.",
      type: "Security",
      priority: "High",
      channel: "In-app",
      status: "Sent",
      sentAt: new Date(),
    },
  });

  return token;
}

export async function resetPassword(token: string, password: string) {
  const row = await prisma.passwordResetToken.findUnique({
    where: { tokenHash: hash(token) },
  });

  if (!row || row.usedAt || row.expiresAt < new Date()) {
    throw new AppError("RESET_TOKEN_INVALID", "The recovery token is invalid or expired.", 400);
  }

  await prisma.$transaction([
    prisma.user.update({
      where: { id: row.userId },
      data: { passwordHash: await bcrypt.hash(password, 12) },
    }),
    prisma.passwordResetToken.update({
      where: { id: row.id },
      data: { usedAt: new Date() },
    }),
    prisma.session.deleteMany({ where: { userId: row.userId } }),
    prisma.auditLog.create({
      data: {
        userId: row.userId,
        module: "Authentication",
        recordId: row.userId,
        action: "PASSWORD_RESET",
        correlationId: crypto.randomUUID(),
      },
    }),
  ]);
}
