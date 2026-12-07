import { withApiAccess } from "@/lib/api-access";
export const GET = withApiAccess("transfers", GETHandler);
import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { AppError, errorResponse } from "@/lib/errors";
import { getTransferHistory } from "@/features/transfers/service";

async function GETHandler(request: Request) {
  try {
    const session = await getSession();
    if (!session) throw new AppError("UNAUTHORIZED", "Sign in is required.", 401);

    const { searchParams } = new URL(request.url);
    const fileId = searchParams.get("fileId");
    const candidateId = searchParams.get("candidateId");

    const history = await getTransferHistory(fileId, candidateId, session);

    return NextResponse.json({
      success: true,
      data: history,
    });
  } catch (error) {
    return errorResponse(error);
  }
}
