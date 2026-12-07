import { clientSafeMessage } from "@/lib/safe-error";
import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { withApiAccess } from "@/lib/api-access";
import { isSuperAdmin } from "@/lib/authorization";
import { getEmbassyCandidates } from "@/features/embassy-submission/service";

async function GETHandler(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const country = searchParams.get("country") || undefined;
    const q = searchParams.get("q") || undefined;
    const readiness = (searchParams.get("readiness") as any) || "all";

    const isAdmin = isSuperAdmin(session);
    const requestedOfficerId = searchParams.get("officerId") || undefined;
    // Desk scope: Processing officers strictly see only their desk; Super Admin can view all or filter
    const officerId = isAdmin ? requestedOfficerId : session.userId;

    const candidates = await getEmbassyCandidates({ country, q, readiness, officerId });
    return NextResponse.json({ ok: true, candidates, isDeskScoped: !isAdmin });
  } catch (error: any) {
    console.error("Failed to fetch embassy candidates:", error);
    return NextResponse.json(
      { ok: false, error: clientSafeMessage(error, "Failed to fetch embassy candidates") },
      { status: 500 }
    );
  }
}

export const GET = withApiAccess("embassy-submission", GETHandler);
