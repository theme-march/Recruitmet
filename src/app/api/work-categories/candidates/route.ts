import { withApiAccess } from "@/lib/api-access";
export const GET = withApiAccess("work-categories/candidates", GETHandler);
import { AppError, errorResponse } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { visibleCandidateWhere } from "@/lib/candidate-scope";

async function GETHandler(request: Request) {
  try {
    const session = await getSession();
    if (!session) throw new AppError("UNAUTHORIZED", "Sign in is required.", 401);
    const url = new URL(request.url);
    const country = url.searchParams.get("country")?.trim() ?? "";
    const category = url.searchParams.get("category")?.trim() ?? "";
    if (!country || !category) throw new AppError("QUERY_INVALID", "country and category are required.", 422);

    const rows = await prisma.candidate.findMany({
      where: {
        AND: [
          visibleCandidateWhere(session),
          { preferredCountry: { equals: country } },
          { profession: { equals: category } },
        ],
      },
      orderBy: { createdAt: "desc" },
      take: 200,
      select: {
        id: true,
        candidateNo: true,
        fullName: true,
        phone: true,
        passportNo: true,
        status: true,
        source: true,
        createdAt: true,
        createdBy: { select: { name: true } },
      },
    });
    return Response.json({
      data: rows.map((r) => ({ ...r, createdBy: r.createdBy?.name ?? "—", createdAt: r.createdAt.toISOString() })),
    });
  } catch (error) {
    return errorResponse(error);
  }
}
