import { withApiAccess } from "@/lib/api-access";
import { getSession } from "@/lib/session";
import { AppError, errorResponse } from "@/lib/errors";
import { markAllRead } from "@/features/notifications/service";

async function POSTHandler() {
  try {
    const session = await getSession();
    if (!session) throw new AppError("UNAUTHORIZED", "Sign in is required.", 401);
    const updated = await markAllRead(session);
    return Response.json({ data: { updated } });
  } catch (error) {
    return errorResponse(error);
  }
}

export const POST = withApiAccess("notifications/read-all", POSTHandler);
