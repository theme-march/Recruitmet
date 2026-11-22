import { withApiAccess } from "@/lib/api-access";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { can, officeScope, processingFileDeskScope } from "@/lib/authorization";
import { AppError, errorResponse } from "@/lib/errors";
import { parsePagination, pageResult } from "@/lib/pagination";
import { fileCreateSchema } from "@/features/files/schemas";
import { createFile } from "@/features/files/service";

async function GETHandler(request: Request) {
  try {
    const session = await getSession();
    if (!session) {
      throw new AppError("UNAUTHORIZED", "Sign in is required.", 401);
    }
    if (!(await can(session, "files", "View"))) {
      throw new AppError("FORBIDDEN", "View permission is required.", 403);
    }

    const p = parsePagination(request.url);
    const url = new URL(request.url);
    const country = url.searchParams.get("country");
    const status = url.searchParams.get("status");
    const stage = url.searchParams.get("stage");

    const where = {
      ...processingFileDeskScope(session),
      ...(country ? { country } : {}),
      ...(status ? { status: status as never } : {}),
      ...(stage ? { currentStage: stage } : {}),
      ...(p.q
        ? {
            OR: [
              { fileNo: { contains: p.q } },
              { candidate: { fullName: { contains: p.q } } },
              { candidate: { phone: { contains: p.q } } },
              { candidate: { passportNo: { contains: p.q } } },
            ],
          }
        : {}),
    };

    const [data, total] = await Promise.all([
      prisma.processingFile.findMany({
        where,
        skip: p.skip,
        take: p.take,
        orderBy: { updatedAt: "desc" },
        select: {
          id: true,
          fileNo: true,
          country: true,
          currentStage: true,
          status: true,
          profession: true,
          deadline: true,
          updatedAt: true,
          candidate: {
            select: {
              candidateNo: true,
              fullName: true,
              phone: true,
              passportNo: true,
            },
          },
          assignedTo: { select: { name: true } },
        },
      }),
      prisma.processingFile.count({ where }),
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

    const file = await createFile(fileCreateSchema.parse(await request.json()), session);
    return Response.json(
      { data: { id: file.id, fileNo: file.fileNo } },
      { status: 201 }
    );
  } catch (error) {
    return errorResponse(error);
  }
}

export const GET = withApiAccess("files", GETHandler);
export const POST = withApiAccess("files", POSTHandler);
