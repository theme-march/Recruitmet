import { withApiAccess } from "@/lib/api-access";
export const GET = withApiAccess("reports", GETHandler);
import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { getStaffWorkload } from "@/features/files/service";
import { toAppRole } from "@/lib/roles";
import { errorResponse, AppError } from "@/lib/errors";

async function GETHandler() {
  try {
    const session = await getSession();
    if (!session) {
      throw new AppError("UNAUTHORIZED", "Sign in is required.", 401);
    }

    // Staff workload is internal telemetry: never expose it to agent-portal users.
    if (toAppRole(session.user.role.name) === "AGENT") {
      throw new AppError("FORBIDDEN", "You do not have access to staff workload.", 403);
    }

    const data = await getStaffWorkload(session);
    return NextResponse.json({ success: true, data });
  } catch (error) {
    return errorResponse(error);
  }
}
