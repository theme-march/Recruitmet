import { clientSafeMessage } from "@/lib/safe-error";
import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { withApiAccess } from "@/lib/api-access";
import { isSuperAdmin } from "@/lib/authorization";
import { prisma } from "@/lib/prisma";
import {
  listEmbassyBatches,
  createEmbassyBatch,
} from "@/features/embassy-submission/service";

async function GETHandler(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const country = searchParams.get("country") || undefined;
    const status = searchParams.get("status") || undefined;
    const q = searchParams.get("q") || undefined;

    const isAdmin = isSuperAdmin(session);
    const requestedOfficerId = searchParams.get("officerId") || undefined;
    // Desk scope: Processing officers strictly see only their desk; Super Admin can view all or filter
    const officerId = isAdmin ? requestedOfficerId : session.userId;

    const data = await listEmbassyBatches({ country, status, q, officerId });

    // For Super Admin, provide list of officers for the dropdown filter
    let officers: { id: string; name: string }[] = [];
    if (isAdmin) {
      officers = await prisma.user.findMany({
        where: {
          status: "ACTIVE",
          OR: [
            { assignedFiles: { some: {} } },
            { role: { name: { contains: "Processing" } } },
          ],
        },
        select: { id: true, name: true },
        orderBy: { name: "asc" },
      });
    }

    return NextResponse.json({
      ok: true,
      isSuperAdmin: isAdmin,
      currentOfficerId: session.userId,
      officers,
      ...data,
    });
  } catch (error: any) {
    console.error("Failed to list embassy batches:", error);
    return NextResponse.json(
      { ok: false, error: clientSafeMessage(error, "Failed to list embassy batches") },
      { status: 500 }
    );
  }
}

async function POSTHandler(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const officerId = isSuperAdmin(session) ? undefined : session.userId;
    const batch = await createEmbassyBatch(
      body,
      {
        id: session.userId,
        name: session.user?.name,
      },
      officerId
    );

    return NextResponse.json({
      ok: true,
      message: `Embassy submission batch #${batch.batchNo} created successfully!`,
      batch,
    });
  } catch (error: any) {
    console.error("Failed to create embassy batch:", error);
    return NextResponse.json(
      { ok: false, error: clientSafeMessage(error, "Failed to create embassy batch") },
      { status: 400 }
    );
  }
}

export const GET = withApiAccess("embassy-submission", GETHandler);
export const POST = withApiAccess("embassy-submission", POSTHandler);
