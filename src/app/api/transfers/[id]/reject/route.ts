import { withApiAccess } from "@/lib/api-access";
export const POST = withApiAccess("transfers", POSTHandler);
import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/session";
import { AppError, errorResponse } from "@/lib/errors";
import { rejectTransfer } from "@/features/transfers/service";

async function POSTHandler(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSession();
    if (!session) throw new AppError("UNAUTHORIZED", "Sign in is required.", 401);

    const { id } = await params;
    const body = await request.json().catch(() => ({}));
    const reason = String(body.reason || "").trim();

    const result = await rejectTransfer(id, reason, session);

    revalidatePath("/candidates");
    revalidatePath("/dashboard");
    if (result.fileId) {
      revalidatePath(`/file/${result.fileId}`);
    }

    return NextResponse.json(result);
  } catch (error) {
    return errorResponse(error);
  }
}
