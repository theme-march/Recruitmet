import { withApiAccess } from "@/lib/api-access";
import { getSession } from "@/lib/session";
import { AppError, errorResponse } from "@/lib/errors";
import { refundSchema } from "@/features/payments/schemas";
import { z } from "zod";
import { requestRefund, reviewRefund } from "@/features/payments/service";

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
    const validated = refundSchema.parse(body);
    const row = await requestRefund(id, validated, session);

    return Response.json(
      { data: { id: row.id, status: row.status } },
      { status: 201 }
    );
  } catch (error) {
    return errorResponse(error);
  }
}

export const POST = withApiAccess("payments/[id]/refunds", POSTHandler);

export const PATCH = withApiAccess("payments/[id]/refunds", async (request: Request, { params }: { params: Promise<{ id: string }> }) => {
  try {
    const session = await getSession();
    if (!session) throw new AppError("UNAUTHORIZED", "Sign in is required.", 401);
    const { id } = await params;
    const input = z.object({ refundId: z.string().min(1), status: z.enum(["Approved", "Rejected", "Completed", "Cancelled"]) }).parse(await request.json());
    return Response.json({ data: await reviewRefund(id, input.refundId, input.status, session) });
  } catch (error) { return errorResponse(error); }
});
