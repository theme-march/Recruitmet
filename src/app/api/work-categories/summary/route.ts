import { withApiAccess } from "@/lib/api-access";
export const GET = withApiAccess("work-categories/summary", GETHandler);
import { visibleCandidateWhere } from "@/lib/candidate-scope";
import { AppError, errorResponse } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { toAppRole } from "@/lib/roles";

// One row per country + work category with how many candidates chose it (categories with no candidates yet are included).
async function GETHandler() {
  try {
    const session = await getSession();
    if (!session) throw new AppError("UNAUTHORIZED", "Sign in is required.", 401);

    const [demands, grouped] = await Promise.all([
      prisma.demand.findMany({
        where: { status: { notIn: ["Closed", "Cancelled", "Expired"] } },
        select: { country: true, profession: true, status: true, requirements: true, company: { select: { name: true } } },
      }),
      prisma.candidate.groupBy({
        by: ["preferredCountry", "profession"],
        where: visibleCandidateWhere(session),
        _count: { _all: true },
      }),
    ]);

    type Row = { country: string; category: string; candidates: number; companies: string[]; status: string; workLocation: string; workHour: string };
    const rows = new Map<string, Row>();
    const key = (c: string, p: string) => `${c.trim().toLowerCase()}||${p.trim().toLowerCase()}`;
    for (const d of demands) {
      const country = d.country.trim();
      const category = d.profession.trim();
      if (!country || !category) continue;
      const req = (d.requirements && typeof d.requirements === "object" && !Array.isArray(d.requirements) ? d.requirements : {}) as Record<string, unknown>;
      const k = key(country, category);
      const row = rows.get(k) ?? { country, category, candidates: 0, companies: [], status: d.status, workLocation: "", workHour: "" };
      if (d.company?.name && !row.companies.includes(d.company.name)) row.companies.push(d.company.name);
      if (d.status === "Active") row.status = "Active";
      row.workLocation = row.workLocation || String(req.workLocation ?? "");
      row.workHour = row.workHour || String(req.workHour ?? "");
      rows.set(k, row);
    }
    for (const g of grouped) {
      const country = (g.preferredCountry ?? "").trim();
      const category = (g.profession ?? "").trim();
      if (!country || !category) continue;
      const k = key(country, category);
      const row = rows.get(k) ?? { country, category, candidates: 0, companies: [], status: "No demand", workLocation: "", workHour: "" };
      row.candidates += g._count._all;
      rows.set(k, row);
    }

    // A Processing Officer only sees categories that actually have candidates on their desk.
    const onlyWithCandidates = toAppRole(session.user.role?.name || "") === "PROCESSING_OFFICER";
    const data = [...rows.values()].filter((row) => !onlyWithCandidates || row.candidates > 0).sort((a, b) => a.country.localeCompare(b.country) || a.category.localeCompare(b.category));
    return Response.json({ data });
  } catch (error) {
    return errorResponse(error);
  }
}
