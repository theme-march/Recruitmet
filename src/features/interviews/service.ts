import "server-only";

import { Prisma } from "@prisma/client";
import { can, officeScope } from "@/lib/authorization";
import { uniqueSuffix, withUniqueRetry } from "@/lib/id-generator";
import { AppError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import type { AwaitedSession } from "@/lib/types";

type Session = NonNullable<AwaitedSession>;

export async function createInterviewSchedule(
  input: {
    title: string;
    company?: string;
    profession?: string;
    scheduledAt: Date;
    venue?: string;
    meetingUrl?: string;
    interviewer?: string;
    capacity: number;
    instructions?: string;
    candidateIds: string[];
  },
  session: Session,
) {
  if (!(await can(session, "interviews", "Add"))) {
    throw new AppError("FORBIDDEN", "Interview scheduling permission is required.", 403);
  }
  const candidateIds = [...new Set(input.candidateIds.map((id) => id.trim()).filter(Boolean))];
  if (candidateIds.length > input.capacity) {
    throw new AppError("CAPACITY_EXCEEDED", "Selected candidates exceed schedule capacity.", 409);
  }
  const candidates = await prisma.candidate.findMany({
    where: { AND: [{ id: { in: candidateIds } }, officeScope(session)] },
    select: { id: true, candidateNo: true },
  });
  if (candidates.length !== candidateIds.length) {
    throw new AppError("CANDIDATE_NOT_FOUND", "One or more candidates were not found.", 404);
  }

  return prisma.$transaction(async (tx) => {
    const schedule = await tx.interviewSchedule.create({
      data: {
        title: input.title,
        company: input.company,
        profession: input.profession,
        scheduledAt: input.scheduledAt,
        venue: input.venue,
        meetingUrl: input.meetingUrl,
        interviewer: input.interviewer,
        capacity: input.capacity,
        instructions: input.instructions,
        interviews: {
          create: candidates.map((candidate) => ({
            candidateId: candidate.id,
            title: input.title,
            company: input.company,
            profession: input.profession,
            scheduledAt: input.scheduledAt,
            venue: input.venue ?? input.meetingUrl,
            interviewer: input.interviewer,
          })),
        },
      },
      include: { _count: { select: { interviews: true } } },
    });
    await tx.auditLog.create({
      data: {
        userId: session.userId,
        role: session.user.role.name,
        module: "Interviews",
        recordId: schedule.id,
        action: "SCHEDULE",
        newValue: { title: schedule.title, candidates: candidates.length },
        correlationId: crypto.randomUUID(),
      },
    });
    return schedule;
  });
}

const RESULT_LABELS = ["Scheduled", "Selected", "Passed", "Rejected", "Failed", "Absent", "Rescheduled", "Attended", "On Hold", "Waiting"];
/** Canonical casing for known interview results ("selected" -> "Selected"); unknown values are only trimmed. */
export function normalizeInterviewResult(value: string) {
  const trimmed = value.trim().replace(/\s+/g, " ");
  return RESULT_LABELS.find((label) => label.toLowerCase() === trimmed.toLowerCase()) ?? trimmed;
}
export const isSelectedResult = (value: string | null | undefined) => ["selected", "passed"].includes((value ?? "").trim().toLowerCase());

const asObject = (value: unknown) => (value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {});

/** Country for a new processing file, derived case-insensitively from the lead/candidate/interview data. */
export function resolveFileCountry(...hints: (string | null | undefined)[]) {
  const [leadCountry, preferred, ...titles] = hints;
  for (const raw of [leadCountry, preferred]) {
    const country = (raw ?? "").trim();
    if (!country) continue;
    if (/saudi|ksa/i.test(country)) return "Saudi Arabia";
    if (/dubai|uae|emirates/i.test(country)) return "Dubai";
    return country;
  }
  return /sobha|dubai|uae/i.test(titles.filter(Boolean).join(" ")) ? "Dubai" : "Saudi Arabia";
}

type Tx = Prisma.TransactionClient;
/**
 * Find-or-create the processing file for a candidate. The candidate row is locked first so two concurrent
 * requests cannot both create a file. Callers wrap the transaction in withUniqueRetry for fileNo collisions.
 */
export async function ensureProcessingFile(
  tx: Tx,
  input: { candidateId: string; country: string; profession?: string | null; company?: string | null; agent?: string | null },
  session: Session,
) {
  await tx.$queryRaw`SELECT id FROM Candidate WHERE id = ${input.candidateId} FOR UPDATE`;
  const existing = await tx.processingFile.findFirst({ where: { candidateId: input.candidateId }, orderBy: { createdAt: "desc" } });
  if (existing) return { file: existing, created: false as const };
  const file = await tx.processingFile.create({
    data: {
      fileNo: `FILE-${uniqueSuffix(12)}`,
      candidateId: input.candidateId,
      country: input.country,
      currentStage: "Passport Entry",
      status: "ACTIVE",
      profession: input.profession || null,
      company: input.company || null,
      agent: input.agent || null,
      assignedToId: session.userId,
      officeId: session.user.officeId || null,
    },
  });
  return { file, created: true as const };
}

export async function assessInterview(
  interviewId: string,
  input: {
    result: string;
    rating?: number;
    notes?: string;
    assessments: { criterion: string; score?: number; answer?: string; notes?: string }[];
  },
  session: Session,
) {
  if (!(await can(session, "interviews", "Update"))) {
    throw new AppError("FORBIDDEN", "Interview update permission is required.", 403);
  }
  const result = normalizeInterviewResult(input.result);
  if (!result) throw new AppError("RESULT_REQUIRED", "Interview result is required.", 422);
  // One row per criterion (case-insensitive); the last submitted value wins.
  const byCriterion = new Map<string, (typeof input.assessments)[number]>();
  for (const item of input.assessments) byCriterion.set(item.criterion.trim().toLowerCase(), { ...item, criterion: item.criterion.trim() });
  const assessments = [...byCriterion.values()];

  const scoped = await prisma.interview.findFirst({ where: { AND: [{ id: interviewId }, { candidate: officeScope(session) }] }, select: { id: true } });
  if (!scoped) throw new AppError("NOT_FOUND", "Interview not found.", 404);

  const outcome = await withUniqueRetry(() => prisma.$transaction(async (tx) => {
    const interview = await tx.interview.findUnique({ where: { id: interviewId }, include: { schedule: true, candidate: true } });
    if (!interview) throw new AppError("NOT_FOUND", "Interview not found.", 404);

    // Re-assessment replaces the previous criteria instead of appending duplicates.
    await tx.interviewAssessment.deleteMany({ where: { interviewId } });
    const updated = await tx.interview.update({
      where: { id: interviewId },
      data: {
        result,
        rating: input.rating,
        notes: input.notes,
        assessments: { create: assessments },
      },
      include: { assessments: true },
    });

    // Sync back to the WorkCall lead and, only for a SELECTED candidate, send them to file processing.
    let processingFile: { id: string; fileNo: string } | null = null;
    const lead = await tx.workCall.findFirst({ where: { candidateId: interview.candidateId } });
    const selected = isSelectedResult(result);
    if (selected) {
      const created = await ensureProcessingFile(tx, {
        candidateId: interview.candidateId,
        country: resolveFileCountry(lead?.country, interview.candidate?.preferredCountry, interview.title, interview.company, interview.schedule?.title),
        profession: interview.profession || interview.schedule?.profession || lead?.workCategory || interview.candidate?.profession,
        company: interview.company || interview.schedule?.company,
        agent: lead?.source || interview.candidate?.source || "Direct",
      }, session);
      processingFile = { id: created.file.id, fileNo: created.file.fileNo };
    }
    if (lead) {
      const notesObj = asObject(lead.notes);
      const interviewObj = asObject(notesObj.interview);
      const workObj = asObject(notesObj.work);
      interviewObj.status = result;
      if (selected) {
        workObj.fileStatus = "Confirm";
        if (processingFile) { workObj.processingFileId = processingFile.id; workObj.fileNo = processingFile.fileNo; }
      }
      await tx.workCall.update({
        where: { id: lead.id },
        data: { notes: { ...notesObj, interview: interviewObj, work: workObj } as unknown as Prisma.InputJsonObject },
      });
    }

    await tx.auditLog.create({
      data: {
        userId: session.userId,
        role: session.user.role.name,
        module: "Interviews",
        recordId: interviewId,
        action: "ASSESS",
        oldValue: { result: interview.result, rating: interview.rating },
        newValue: { result: updated.result, rating: updated.rating },
        correlationId: crypto.randomUUID(),
      },
    });
    return updated;
  }), 5, ["fileNo"]);
  return outcome;
}
