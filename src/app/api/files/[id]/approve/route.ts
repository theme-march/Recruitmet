import { withApiAccess } from "@/lib/api-access";
export const POST = withApiAccess("files", POSTHandler);
import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { approveFile } from "@/features/files/service";
import { AppError, errorResponse } from "@/lib/errors";

async function POSTHandler(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSession();
    if (!session) {
      throw new AppError("UNAUTHORIZED", "Sign in is required.", 401);
    }

    const { id } = await params;
    let targetAssignedToId: string | undefined = undefined;
    try {
      const body = await request.json();
      if (body && typeof body.assignedToId === "string") {
        targetAssignedToId = body.assignedToId;
      }
    } catch {
      // Body is optional
    }

    const updated = await approveFile(id, session, targetAssignedToId);

    return NextResponse.json({
      success: true,
      data: { id: updated.id, fileNo: updated.fileNo, status: updated.status, assignedToId: updated.assignedToId },
      message: `Candidate file ${updated.fileNo} has been approved and moved to active processing!`,
    });
  } catch (error) {
    return errorResponse(error);
  }
}
