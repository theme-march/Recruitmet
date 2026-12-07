import { z } from "zod";
import { withApiAccess } from "@/lib/api-access";
import { getSession } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { requireFilePermission, assertCanModifyRecord, officeScope } from "@/lib/authorization";
import { AppError, errorResponse } from "@/lib/errors";
import { readWorkflowDocument } from "@/lib/ocr/workflow-engine";
import { parseWorkflowText } from "@/lib/ocr/workflow-fields";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

const schema = z.array(z.object({
  name: z.string().min(1).max(150).refine(name => !["__proto__", "constructor", "prototype"].includes(name)),
  label: z.string().min(1).max(200),
  type: z.enum(["text", "number", "date", "datetime-local", "select"]),
  options: z.array(z.string().max(200)).max(100).optional(),
  aliases: z.array(z.string().min(1).max(200)).max(12).optional(),
  nth: z.number().int().min(0).max(5).optional(),
  extractor: z.string().regex(/^(?:ruInvitation\.[A-Za-z]{1,30}|multiline)$/).optional(),
})).min(1).max(80);

export const POST = withApiAccess("ocr/workflow", POSTHandler);

async function POSTHandler(request: Request) {
  try {
    const session = await getSession();
    if (!session) throw new AppError("UNAUTHORIZED", "Sign in is required.", 401);
    const form = await request.formData();
    const fileId = String(form.get("fileId") || "");
    const record = await prisma.processingFile.findFirst({ where: { id: fileId, ...officeScope(session) }, select: { country: true, assignedToId: true } });
    if (!record) throw new AppError("NOT_FOUND", "Candidate file not found.", 404);
    await requireFilePermission(session, record, "edit");
    if (record.assignedToId) assertCanModifyRecord(session, record, "candidate file");
    const file = form.get("file");
    if (!(file instanceof File) || !file.size || file.size > 10 * 1024 * 1024) {
      throw new AppError("INVALID_FILE", "Upload a non-empty document up to 10MB.", 422);
    }
    if (!["image/jpeg", "image/png", "image/webp", "application/pdf"].includes(file.type)) {
      throw new AppError("INVALID_FILE", "OCR supports JPG, PNG, WebP, and PDF documents.", 422);
    }
    let fields;
    try { fields = schema.parse(JSON.parse(String(form.get("fields") || "[]"))); }
    catch { throw new AppError("INVALID_FIELDS", "Invalid OCR form fields.", 422); }
    const result = await readWorkflowDocument(Buffer.from(await file.arrayBuffer()), file.type, { supplementTextLayer: fields.some(field => field.name === "centerName") });
    return Response.json({ success: true, data: { values: parseWorkflowText(result.text, fields), pages: result.pages } }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    if (error instanceof AppError) return errorResponse(error);
    return Response.json({ success: false, error: "Document could not be scanned. Use a clear image or an unencrypted PDF of at most 5 pages, or enter details manually." }, { status: 422 });
  }
}
