import { clientSafeMessage } from "@/lib/safe-error";
import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { withApiAccess } from "@/lib/api-access";
import { isSuperAdmin } from "@/lib/authorization";
import {
  updateEmbassyBatch,
  deleteEmbassyBatch,
} from "@/features/embassy-submission/service";

async function PUTHandler(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    const body = await request.json();
    const officerId = isSuperAdmin(session) ? undefined : session.userId;
    const batch = await updateEmbassyBatch(
      id,
      body,
      {
        id: session.userId,
        name: session.user?.name,
      },
      officerId
    );

    return NextResponse.json({
      ok: true,
      message: `Embassy submission batch #${batch.batchNo} updated successfully!`,
      batch,
    });
  } catch (error: any) {
    console.error("Failed to update embassy batch:", error);
    return NextResponse.json(
      { ok: false, error: clientSafeMessage(error, "Failed to update embassy batch") },
      { status: 400 }
    );
  }
}

async function DELETEHandler(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    const officerId = isSuperAdmin(session) ? undefined : session.userId;
    await deleteEmbassyBatch(id, officerId);

    return NextResponse.json({
      ok: true,
      message: "Embassy submission batch deleted successfully.",
    });
  } catch (error: any) {
    console.error("Failed to delete embassy batch:", error);
    return NextResponse.json(
      { ok: false, error: clientSafeMessage(error, "Failed to delete embassy batch") },
      { status: 400 }
    );
  }
}

export const PUT = withApiAccess("embassy-submission", PUTHandler);
export const DELETE = withApiAccess("embassy-submission", DELETEHandler);
