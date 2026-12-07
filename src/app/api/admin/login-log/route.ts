import { withApiAccess } from "@/lib/api-access";
export const GET = withApiAccess("admin/login-log", GETHandler);
import type { Prisma } from "@prisma/client";
import { errorResponse } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { requireSuperAdmin } from "@/lib/authorization";

const RESULTS = ["Success", "Failed", "Rate-Limited"] as const;

function parseDate(value: string | null, endOfDay = false) {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
  const date = new Date(`${value}T${endOfDay ? "23:59:59.999" : "00:00:00.000"}`);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

// Super Administrator only: login activity exposes IP addresses and account identities.
async function GETHandler(request: Request) {
  try {
    requireSuperAdmin(await getSession());
    const url = new URL(request.url);
    const page = Math.max(1, Number(url.searchParams.get("page")) || 1);
    const pageSize = Math.min(100, Math.max(10, Number(url.searchParams.get("pageSize")) || 20));
    const q = (url.searchParams.get("q") ?? "").trim().slice(0, 120);
    const result = url.searchParams.get("result") ?? "";
    const from = parseDate(url.searchParams.get("from"));
    const to = parseDate(url.searchParams.get("to"), true);

    const where: Prisma.LoginHistoryWhereInput = {
      ...(RESULTS.includes(result as (typeof RESULTS)[number]) ? { result } : {}),
      ...(from || to ? { createdAt: { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } } : {}),
      ...(q
        ? {
            OR: [
              { identity: { contains: q } },
              { ip: { contains: q } },
              { user: { is: { name: { contains: q } } } },
            ],
          }
        : {}),
    };

    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);

    const [rows, total, successToday, failedToday, onlineSessions, distinctToday] = await Promise.all([
      prisma.loginHistory.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: { user: { select: { name: true, email: true, role: { select: { name: true } } } } },
      }),
      prisma.loginHistory.count({ where }),
      prisma.loginHistory.count({ where: { result: "Success", createdAt: { gte: startOfToday } } }),
      prisma.loginHistory.count({ where: { result: { not: "Success" }, createdAt: { gte: startOfToday } } }),
      prisma.session.count({ where: { expiresAt: { gt: new Date() } } }),
      prisma.loginHistory.findMany({
        where: { result: "Success", createdAt: { gte: startOfToday }, userId: { not: null } },
        distinct: ["userId"],
        select: { userId: true },
      }),
    ]);

    return Response.json({
      data: rows.map((row) => ({
        id: row.id,
        createdAt: row.createdAt.toISOString(),
        identity: row.identity,
        result: row.result,
        reason: row.reason,
        ip: row.ip,
        device: row.device,
        userAgent: row.userAgent,
        userName: row.user?.name ?? null,
        userRole: row.user?.role?.name ?? null,
      })),
      summary: {
        successToday,
        failedToday,
        activeSessions: onlineSessions,
        uniqueUsersToday: distinctToday.length,
      },
      meta: { page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
