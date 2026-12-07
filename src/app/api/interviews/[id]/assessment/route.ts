import { withApiAccess } from "@/lib/api-access";
export const PATCH = withApiAccess("interviews/[id]/assessment", PATCHHandler);
import { z } from "zod";
import { assessInterview } from "@/features/interviews/service";
import { AppError, errorResponse } from "@/lib/errors";
import { getSession } from "@/lib/session";

const schema = z.object({
  result: z.string().min(1).max(100),
  rating: z.number().int().min(1).max(5).optional(),
  notes: z.string().max(2000).optional(),
  assessments: z
    .array(
      z.object({
        criterion: z.string().min(1).max(150),
        score: z.number().min(0).max(100).optional(),
        answer: z.string().max(1000).optional(),
        notes: z.string().max(1000).optional(),
      }),
    )
    .default([]),
});

async function PATCHHandler(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const session = await getSession();
    if (!session) throw new AppError("UNAUTHORIZED", "Sign in is required.", 401);
    const { id } = await params;
    const input = schema.parse(await request.json());
    const interview = await assessInterview(id, input, session);

    return Response.json({ ok: true, data: interview, message: "Interview status updated successfully!" });
  } catch (error) {
    return errorResponse(error);
  }
}
