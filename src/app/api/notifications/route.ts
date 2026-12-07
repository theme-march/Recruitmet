import { withApiAccess } from "@/lib/api-access";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { can } from "@/lib/authorization";
import { AppError, errorResponse } from "@/lib/errors";
import { parsePagination, pageResult } from "@/lib/pagination";
import { visibleNotificationsWhere } from "@/features/notifications/visibility";
import { sendNotification } from "@/features/notifications/service";

const schema = z.object({
  recipient: z.string().min(3),
  title: z.string().min(3).max(200),
  message: z.string().min(3).max(5000),
  type: z.string().min(2),
  priority: z.enum(["Low", "Normal", "High", "Critical"]).default("Normal"),
  channel: z.enum(["In-app", "Email", "SMS", "WhatsApp"]).default("In-app"),
  scheduledAt: z.coerce.date().optional(),
  actionUrl: z.string().max(500).optional(),
});

async function GETHandler(request: Request) {
  try {
    const session = await getSession();
    if (!session) {
      throw new AppError("UNAUTHORIZED", "Sign in is required.", 401);
    }

    const p = parsePagination(request.url);
    const unreadOnly = new URL(request.url).searchParams.get("unread") === "1";
    const visible = visibleNotificationsWhere(session);
    const where = {
      AND: [
        visible,
        ...(unreadOnly ? [{ readAt: null }] : []),
        ...(p.q ? [{ OR: [{ title: { contains: p.q } }, { message: { contains: p.q } }] }] : []),
      ],
    };

    const [data, total, unreadCount] = await Promise.all([
      prisma.notification.findMany({
        where,
        skip: p.skip,
        take: p.take,
        orderBy: { createdAt: "desc" },
      }),
      prisma.notification.count({ where }),
      prisma.notification.count({ where: { AND: [visible, { readAt: null }] } }),
    ]);

    return Response.json({ ...pageResult(data, total, p.page, p.pageSize), unreadCount });
  } catch (error) {
    return errorResponse(error);
  }
}

async function POSTHandler(request: Request) {
  try {
    const session = await getSession();
    if (!session) {
      throw new AppError("UNAUTHORIZED", "Sign in is required.", 401);
    }
    if (!(await can(session, "notifications", "Add"))) {
      throw new AppError("FORBIDDEN", "Add permission is required.", 403);
    }

    const input = schema.parse(await request.json());
    const row = await prisma.notification.create({
      data: {
        ...input,
        status: input.scheduledAt ? "Scheduled" : "Draft",
      },
    });

    const result =
      input.scheduledAt && input.scheduledAt > new Date()
        ? row
        : await sendNotification(row.id, session);

    return Response.json(
      { data: { id: result.id, status: result.status } },
      { status: 201 }
    );
  } catch (error) {
    return errorResponse(error);
  }
}

export const GET = withApiAccess("notifications", GETHandler);
export const POST = withApiAccess("notifications", POSTHandler);
