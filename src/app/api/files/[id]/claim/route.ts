import { withApiAccess } from "@/lib/api-access";
export const POST = withApiAccess("files", POSTHandler);
import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { claimFile } from "@/features/files/service";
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
    const updated = await claimFile(id, session);

    return NextResponse.json({
      success: true,
      data: { id: updated.id, fileNo: updated.fileNo },
      message: `File ${updated.fileNo} has been assigned to your desk successfully.`,
    });
  } catch (error) {
    return errorResponse(error);
  }
}
