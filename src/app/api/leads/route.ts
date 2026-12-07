import { withApiAccess } from "@/lib/api-access";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { toAppRole } from "@/lib/roles";
import { can } from "@/lib/authorization";
import { AppError, errorResponse } from "@/lib/errors";
import { parsePagination, pageResult } from "@/lib/pagination";
import { leadCreateSchema } from "@/features/leads/schemas";
import { createLead } from "@/features/leads/service";

async function GETHandler(request: Request) {
  try {
    const session = await getSession();
    if (!session) {
      throw new AppError("UNAUTHORIZED", "Sign in is required.", 401);
    }
    if (!(await can(session, "call-center", "View"))) {
      throw new AppError("FORBIDDEN", "View permission is required.", 403);
    }

    const p = parsePagination(request.url);
    const roleName = session.user?.role?.name || "";
    const isSuper = roleName === "Super Administrator" || roleName === "SUPER_ADMIN" || toAppRole(roleName) === "SUPER_ADMIN";

    // Two separate OR groups must be combined with AND, otherwise the second OR overwrites the search filter.
    const and: any[] = [];
    if (p.q) {
      and.push({
        OR: [
          { leadNo: { contains: p.q } },
          { fullName: { contains: p.q } },
          { phone: { contains: p.q } },
        ],
      });
    }
    if (!isSuper) and.push({ OR: [{ assignedToId: session.userId }, { assignedToId: null }] });
    const where: any = and.length ? { AND: and } : {};

    const [data, total] = await Promise.all([
      prisma.workCall.findMany({
        where,
        skip: p.skip,
        take: p.take,
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          leadNo: true,
          fullName: true,
          phone: true,
          country: true,
          workCategory: true,
          priority: true,
          status: true,
          followUpAt: true,
          assignedTo: { select: { name: true } },
          createdAt: true,
        },
      }),
      prisma.workCall.count({ where }),
    ]);

    return Response.json(pageResult(data, total, p.page, p.pageSize));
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

    const lead = await createLead(leadCreateSchema.parse(await request.json()), session);
    return Response.json(
      { data: { id: lead.id, leadNo: lead.leadNo } },
      { status: 201 }
    );
  } catch (error) {
    return errorResponse(error);
  }
}

export const GET = withApiAccess("leads", GETHandler);
export const POST = withApiAccess("leads", POSTHandler);
