import { withApiAccess } from "@/lib/api-access";
export const DELETE = withApiAccess("candidates/[id]", DELETEHandler);
import { revalidatePath } from "next/cache";
import { AppError, errorResponse } from "@/lib/errors";
import { getSession } from "@/lib/session";
import { deleteCandidatePermanently } from "@/features/candidates/service";

// Permanent delete: Super Administrator only (enforced again inside the service).
async function DELETEHandler(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await getSession();
    if (!session) throw new AppError("UNAUTHORIZED", "Sign in is required.", 401);
    const { id } = await params;
    const deleted = await deleteCandidatePermanently(id, session);
    revalidatePath("/candidates");
    revalidatePath("/dashboard");
    return Response.json({ ok: true, message: `Candidate ${deleted.fullName} (${deleted.candidateNo}) deleted.`, data: deleted });
  } catch (error) {
    return errorResponse(error);
  }
}
