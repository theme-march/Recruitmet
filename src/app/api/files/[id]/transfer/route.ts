import { withApiAccess } from "@/lib/api-access";
export const POST = withApiAccess("files", POSTHandler);
import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { initiateTransfer } from "@/features/transfers/service";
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
    const body = await request.json();
    const { targetOfficerId, reason = "" } = body;

    if (!targetOfficerId) {
      throw new AppError("VALIDATION_ERROR", "Target officer destination is required.", 422);
    }

    const result = await initiateTransfer({
      fileId: id,
      targetOfficerId,
      reason,
      session,
    });

    return NextResponse.json({
      success: true,
      data: result,
      message: result.message,
    });
  } catch (error) {
    return errorResponse(error);
  }
}
