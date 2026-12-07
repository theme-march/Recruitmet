import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { withApiAccess } from "@/lib/api-access";
import { passportOcrImages, PassportInputError } from "@/lib/ocr/passport-input";
import { processPassportOCR } from "@/lib/ocr/engine";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const POST = withApiAccess("work-calls", POSTHandler);

async function POSTHandler(request: NextRequest) {
  try {
    const formData = await request.formData();
    const file = formData.get("file");
    const secondaryFile = formData.get("secondaryFile");

    if (!file || !(file instanceof File)) {
      return NextResponse.json({ success: false, error: "No primary passport file uploaded" }, { status: 400 });
    }

    for (const upload of [file, secondaryFile]) {
      if (upload instanceof File && (upload.size === 0 || upload.size > 10 * 1024 * 1024)) {
        throw new PassportInputError("Passport file must be between 1 byte and 10 MB.");
      }
    }
    const primaryPages = await passportOcrImages(Buffer.from(await file.arrayBuffer()), file.type);
    const secondaryPages = secondaryFile instanceof File && secondaryFile.size > 0
      ? await passportOcrImages(Buffer.from(await secondaryFile.arrayBuffer()), secondaryFile.type)
      : [];
    const primaryBuffer = primaryPages[0];
    const secondaryBuffer = secondaryPages[0] ?? primaryPages[1];

    // Process OCR with dedicated MRZ crop and VIZ extraction
    const ocrResult = await processPassportOCR(primaryBuffer, secondaryBuffer);

    // Duplicate passport check against database
    let alreadyExists = false;
    let existingCandidateName = "";
    if (ocrResult.passportNo) {
      try {
        const existing = await prisma.candidate.findFirst({
          where: {
            OR: [
              { passportNo: { equals: ocrResult.passportNo } },
              { files: { some: { passport: { passportNumber: { equals: ocrResult.passportNo } } } } },
            ],
          },
          select: { fullName: true, candidateNo: true },
        });
        if (existing) {
          alreadyExists = true;
          existingCandidateName = existing.fullName;
        }
      } catch (dbErr) {
        // Log error code without PII
        console.error("Duplicate passport check query failed");
      }
    }

    ocrResult.alreadyExists = alreadyExists;
    ocrResult.existingCandidateName = existingCandidateName;

    return NextResponse.json({
      success: true,
      data: ocrResult,
    });
  } catch (error: any) {
    if (error instanceof PassportInputError) return NextResponse.json({ success: false, error: error.message }, { status: 422 });
    // Log safe error without PII
    console.error("Passport OCR processing error:", error?.message || "Unknown error");
    return NextResponse.json(
      { success: false, error: "Failed to scan passport" },
      { status: 500 }
    );
  }
}
