import { withApiAccess } from "@/lib/api-access";
export const GET = withApiAccess("search", GETHandler);
import { getSession } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { isSuperAdmin, workCallScope } from "@/lib/authorization";
import { toAppRole } from "@/lib/roles";
import { visibleCandidateWhere } from "@/lib/candidate-scope";

async function GETHandler(request: Request) {
  const session = await getSession();
  if (!session) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const q = new URL(request.url).searchParams.get("q")?.trim();
  if (!q) return Response.json([]);

  // Candidates with a processing file first: searchable by name, phone, passport, candidate ID or file number.
  const candidates = await prisma.candidate.findMany({
    where: {
      AND: [
        visibleCandidateWhere(session),
        { files: { some: {} } },
        { OR: [
          { fullName: { contains: q } }, { phone: { contains: q } }, { passportNo: { contains: q } }, { candidateNo: { contains: q } },
          { files: { some: { OR: [{ fileNo: { contains: q } }, { passport: { passportNumber: { contains: q } } }] } } },
        ] },
      ],
    },
    select: {
      id: true, fullName: true, phone: true, passportNo: true,
      files: { orderBy: { createdAt: "desc" }, take: 1, select: { id: true, fileNo: true, country: true, currentStage: true, status: true, passport: { select: { passportNumber: true } } } },
    },
    take: 10,
  });
  const candidateResults = candidates.flatMap((c) => c.files[0] ? [{
    id: c.files[0].id, fileNo: c.files[0].fileNo, name: c.fullName, phone: c.phone,
    passport: c.passportNo || c.files[0].passport?.passportNumber || null,
    country: c.files[0].country || "—", stage: c.files[0].currentStage || c.files[0].status, status: c.files[0].status,
  }] : []);
  const candidateIds = new Set(candidates.map((c) => c.id));

  const leads = await prisma.workCall.findMany({
    where: {
      AND: [
        {
          OR: [
            { leadNo: { contains: q } },
            { fullName: { contains: q } },
            { phone: { contains: q } },
          ],
        },
        ...(isSuperAdmin(session) ? [] : [toAppRole(session.user.role?.name || "") === "CALL_CENTER" ? { OR: [{ assignedToId: session.userId }, { candidate: { createdById: session.userId } }] } : workCallScope(session)]),
      ],
    },
    take: 20,
  });

  return Response.json([
    ...candidateResults,
    ...leads.filter((x) => !x.candidateId || !candidateIds.has(x.candidateId)).map((x) => ({
      id: x.id,
      fileNo: x.leadNo,
      name: x.fullName,
      phone: x.phone,
      passport: null,
      country: x.country ?? "—",
      stage: x.status,
      status: x.status,
    })),
  ]);
}
