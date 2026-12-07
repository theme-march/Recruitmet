import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { withApiAccess } from "@/lib/api-access";
import { getSession } from "@/lib/session";
import { officeScope } from "@/lib/authorization";
import { AppError, errorResponse } from "@/lib/errors";

export const GET = withApiAccess("work-calls", GETHandler);

async function GETHandler(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const passportNo = (searchParams.get("passportNo") || "").trim();

    if (!passportNo || passportNo.length < 4) {
      return NextResponse.json({ exists: false });
    }

    const session = await getSession();
    if (!session) throw new AppError("UNAUTHORIZED", "Sign in is required.", 401);

    const cond = {
      OR: [
        { passportNo: { equals: passportNo } },
        { files: { some: { passport: { passportNumber: { equals: passportNo } } } } },
      ],
    };
    // Duplicates must be detected globally, but identity details are only shown inside the caller's office scope.
    const anyMatch = await prisma.candidate.findFirst({ where: cond, select: { id: true } });
    const visible = anyMatch
      ? await prisma.candidate.findFirst({
          where: { AND: [cond, officeScope(session)] },
          select: { fullName: true, candidateNo: true },
        })
      : null;

    return NextResponse.json({
      exists: Boolean(anyMatch),
      candidateName: visible?.fullName || null,
      candidateNo: visible?.candidateNo || null,
    });
  } catch (error) {
    return errorResponse(error);
  }
}
