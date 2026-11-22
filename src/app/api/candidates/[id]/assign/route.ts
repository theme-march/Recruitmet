import { withApiAccess } from "@/lib/api-access";
export const POST = withApiAccess("candidates", POSTHandler);
import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { AppError, errorResponse } from "@/lib/errors";
import { assignCandidate } from "@/features/candidates/service";

async function POSTHandler(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSession();
    if (!session) throw new AppError("UNAUTHORIZED", "Sign in is required.", 401);

    const { id } = await context.params;
    const body = await request.json();

    const candidate = await assignCandidate(
      {
        candidateId: id,
        assignedToId: body.assignedToId,
        assignedAccountantId: body.assignedAccountantId,
        reason: body.reason,
      },
      session
    );

    return NextResponse.json({ ok: true, data: candidate });
  } catch (error) {
    return errorResponse(error);
  }
}
