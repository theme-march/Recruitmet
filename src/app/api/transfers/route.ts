import { withApiAccess } from "@/lib/api-access";
export const GET = withApiAccess("transfers", GETHandler);
export const POST = withApiAccess("transfers", POSTHandler);
import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { AppError, errorResponse } from "@/lib/errors";
import {
  initiateTransfer,
  getOfficerTransferTelemetry,
  getTransferHistory,
} from "@/features/transfers/service";

async function GETHandler(request: Request) {
  try {
    const session = await getSession();
    if (!session) throw new AppError("UNAUTHORIZED", "Sign in is required.", 401);

    const { searchParams } = new URL(request.url);
    const fileId = searchParams.get("fileId");
    const candidateId = searchParams.get("candidateId");

    if (fileId || candidateId) {
      const history = await getTransferHistory(fileId, candidateId, session);
      return NextResponse.json({ success: true, data: history });
    }

    const telemetry = await getOfficerTransferTelemetry(session.userId);
    return NextResponse.json({ success: true, data: telemetry });
  } catch (error) {
    return errorResponse(error);
  }
}

async function POSTHandler(request: Request) {
  try {
    const session = await getSession();
    if (!session) throw new AppError("UNAUTHORIZED", "Sign in is required.", 401);

    const body = await request.json();
    const { fileId, candidateId, targetOfficerId, reason = "" } = body;

    if (!targetOfficerId) {
      throw new AppError("VALIDATION_ERROR", "Target officer destination is required.", 422);
    }

    if (!fileId && !candidateId) {
      throw new AppError("VALIDATION_ERROR", "File ID or Candidate ID is required.", 422);
    }

    const result = await initiateTransfer({
      fileId,
      candidateId,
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
