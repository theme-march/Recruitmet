import { withApiAccess } from "@/lib/api-access";
import { getSession } from "@/lib/session";
import { AppError, errorResponse } from "@/lib/errors";
import { zipStream } from "@/lib/zip-stream";
import { buildCandidateArchive } from "@/features/candidates/file-archive";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const GET = withApiAccess("all-candidates/files", GETHandler);

async function GETHandler(request: Request) {
  try {
    const session = await getSession();
    if (!session) throw new AppError("UNAUTHORIZED", "Sign in is required.", 401);

    const params = new URL(request.url).searchParams;
    const value = (key: string) => (params.get(key) ?? "").trim();
    const { filename, entries } = await buildCandidateArchive(
      session,
      { q: value("q"), country: value("country"), stage: value("stage"), status: value("status"), desk: value("desk"), paymentStatus: value("paymentStatus") },
      value("candidateId") || undefined,
    );

    return new Response(zipStream(entries), {
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": `attachment; filename="candidates.zip"; filename*=UTF-8''${encodeURIComponent(filename)}`,
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
