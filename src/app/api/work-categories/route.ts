import { withApiAccess } from "@/lib/api-access";
export const GET = withApiAccess("work-categories", GETHandler);
import { AppError, errorResponse } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";

function countryFilter(country: string) {
  if (/saudi|ksa/i.test(country)) return { OR: [{ country: { contains: "Saudi" } }, { country: { contains: "KSA" } }] };
  if (/dubai|uae|emirates/i.test(country)) {
    return { OR: [{ country: { contains: "Dubai" } }, { country: { contains: "UAE" } }, { country: { contains: "Emirates" } }] };
  }
  return { country: { contains: country } };
}

// Work categories are the "Work Position" values entered in Work & Demand, grouped per country.
async function GETHandler(request: Request) {
  try {
    const session = await getSession();
    if (!session) throw new AppError("UNAUTHORIZED", "Sign in is required.", 401);
    const country = new URL(request.url).searchParams.get("country")?.trim() ?? "";
    const rows = await prisma.demand.findMany({
      where: {
        status: { notIn: ["Closed", "Cancelled", "Completed", "Expired"] },
        ...(country ? countryFilter(country) : {}),
      },
      select: { profession: true },
      orderBy: { profession: "asc" },
    });
    const seen = new Map<string, string>();
    for (const r of rows) {
      const name = r.profession.trim();
      if (name && !seen.has(name.toLowerCase())) seen.set(name.toLowerCase(), name);
    }
    return Response.json({ data: [...seen.values()] }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return errorResponse(error);
  }
}
