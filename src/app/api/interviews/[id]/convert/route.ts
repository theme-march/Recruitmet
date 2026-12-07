import { withApiAccess } from "@/lib/api-access";
export const POST = withApiAccess("interviews/[id]/convert", POSTHandler);
import { AppError, errorResponse } from "@/lib/errors";
import { can, officeScope } from "@/lib/authorization";
import { ensureProcessingFile, resolveFileCountry } from "@/features/interviews/service";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { withUniqueRetry } from "@/lib/id-generator";

async function POSTHandler(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await getSession();
    if (!session) throw new AppError("UNAUTHORIZED", "Sign in is required.", 401);

    if (!(await can(session, "interviews", "Update"))) throw new AppError("FORBIDDEN", "Interview update permission is required.", 403);

    const { id } = await params;
    const body = await request.json().catch(() => ({}));
    const { candidateId, interviewId } = z.object({
      candidateId: z.string().min(1).optional(),
      interviewId: z.string().min(1).optional(),
    }).refine((v) => v.candidateId || v.interviewId, { message: "candidateId or interviewId is required." }).parse(body);

    const scope = { candidate: officeScope(session) };
    const interview = interviewId
      ? await prisma.interview.findFirst({ where: { AND: [{ id: interviewId }, scope] }, include: { schedule: true, candidate: true } })
      : await prisma.interview.findFirst({ where: { AND: [{ candidateId, scheduleId: id }, scope] }, include: { schedule: true, candidate: true } });

    if (!interview || interview.scheduleId !== id) throw new AppError("NOT_FOUND", "Interview record not found.", 404);

    // Find candidate's agent and country from lead or candidate
    const lead = await prisma.workCall.findFirst({ where: { candidateId: interview.candidateId } });
    const leadNotesObj = lead?.notes && typeof lead.notes === "object" && !Array.isArray(lead.notes) ? (lead.notes as Record<string, unknown>) : {};
    const leadWorkObj = leadNotesObj.work && typeof leadNotesObj.work === "object" && !Array.isArray(leadNotesObj.work) ? (leadNotesObj.work as Record<string, unknown>) : {};
    const resolvedAgent = (leadWorkObj.agent as string) || lead?.source || interview.candidate?.source || "Direct";

    const country = resolveFileCountry(lead?.country, interview.candidate?.preferredCountry, interview.title, interview.company, interview.schedule?.title);

    const result = await withUniqueRetry(() => prisma.$transaction(async (tx) => {
    // Locks the candidate and re-checks inside the transaction, so concurrent converts create one file only.
    const { file, created } = await ensureProcessingFile(tx, {
      candidateId: interview.candidateId,
      country,
      profession: interview.profession || interview.schedule?.profession || lead?.workCategory || interview.candidate?.profession,
      company: interview.company || interview.schedule?.company,
      agent: resolvedAgent,
    }, session);
    if (!created) return { existingFile: file, newFile: null };
    const newFile = file;

    if (lead) {
      const notesObj = lead.notes && typeof lead.notes === "object" && !Array.isArray(lead.notes) ? (lead.notes as Record<string, unknown>) : {};
      const workObj = notesObj.work && typeof notesObj.work === "object" && !Array.isArray(notesObj.work) ? (notesObj.work as Record<string, unknown>) : {};
      workObj.fileStatus = "Confirm";
      workObj.processingFileId = newFile.id;
      workObj.fileNo = newFile.fileNo;

      await tx.workCall.update({
        where: { id: lead.id },
        data: {
          notes: { ...notesObj, work: workObj } as unknown as Prisma.InputJsonObject,
        },
      });
    }
    return { existingFile: null, newFile };
    }), 5, ["fileNo"]);

    if (result.existingFile) {
      if (["RETURNED", "EXPIRED", "CANCELLED", "ARCHIVED"].includes(result.existingFile.status)) {
        throw new AppError("TERMINAL_FILE", `File ${result.existingFile.fileNo} is ${result.existingFile.status.toLowerCase()} and cannot be reused without re-process approval.`, 409);
      }
      return Response.json({
        ok: true,
        data: result.existingFile,
        message: `File ${result.existingFile.fileNo} already exists in File Processing.`,
      });
    }
    const newFile = result.newFile!;

    return Response.json({
      ok: true,
      data: newFile,
      message: `File ${newFile.fileNo} created and sent to 9-Stage Processing Pipeline!`,
    }, { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}
