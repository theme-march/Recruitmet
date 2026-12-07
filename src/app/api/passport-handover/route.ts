import { clientSafeMessage } from "@/lib/safe-error";
import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { withApiAccess } from "@/lib/api-access";
import { isSuperAdmin } from "@/lib/authorization";
import {
  listPassportHandovers,
  createPassportHandover,
  type CreateHandoverInput,
} from "@/features/passport-handover/service";

async function GETHandler(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const search = searchParams.get("search") || undefined;
    const passportNo = searchParams.get("passportNo") || undefined;
    const status = searchParams.get("status") || undefined;
    const page = parseInt(searchParams.get("page") || "1", 10);
    const pageSize = parseInt(searchParams.get("pageSize") || "10", 10);

    const officerId = isSuperAdmin(session) ? undefined : session.userId;
    const result = await listPassportHandovers(
      {
        search,
        passportNo,
        status,
        page,
        pageSize,
      },
      officerId
    );

    return NextResponse.json(result);
  } catch (error: any) {
    console.error("Failed to list passport handovers:", error);
    return NextResponse.json(
      { error: clientSafeMessage(error, "Failed to list passport handovers") },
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

    const body = (await request.json()) as CreateHandoverInput;
    const officerId = isSuperAdmin(session) ? undefined : session.userId;
    const handover = await createPassportHandover(body, session.userId, officerId);

    return NextResponse.json({ success: true, data: handover }, { status: 201 });
  } catch (error: any) {
    console.error("Failed to create passport handover:", error);
    return NextResponse.json(
      { error: clientSafeMessage(error, "Failed to create passport handover") },
      { status: error?.status ?? 400 }
    );
  }
}

export const GET = withApiAccess("passport-handover", GETHandler);
export const POST = withApiAccess("passport-handover", POSTHandler);
