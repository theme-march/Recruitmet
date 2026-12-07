import { withApiAccess } from "@/lib/api-access";
export const GET = withApiAccess("processing-officers", GETHandler);
import { officeScope } from "@/lib/authorization";
import { AppError, errorResponse } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { toAppRole } from "@/lib/roles";

// Active Processing Officers in the caller's office: who a new candidate can be handed to.
async function GETHandler() {
  try {
    const session = await getSession();
    if (!session) throw new AppError("UNAUTHORIZED", "Sign in is required.", 401);
    const users = await prisma.user.findMany({
      where: { ...officeScope(session), status: "ACTIVE", agentId: null },
      select: { id: true, name: true, role: { select: { name: true } } },
      orderBy: { name: "asc" },
    });
    const data = users
      .filter((u) => toAppRole(u.role?.name || "") === "PROCESSING_OFFICER")
      .map((u) => ({ id: u.id, name: u.name }));
    return Response.json({ data });
  } catch (error) {
    return errorResponse(error);
  }
}
