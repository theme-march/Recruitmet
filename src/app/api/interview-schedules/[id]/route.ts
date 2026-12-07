import { withApiAccess } from "@/lib/api-access";
export const GET = withApiAccess("interview-schedules/[id]", GETHandler);
export const POST = withApiAccess("interview-schedules/[id]", POSTHandler);
export const PATCH = withApiAccess("interview-schedules/[id]", PATCHHandler);
export const DELETE = withApiAccess("interview-schedules/[id]", DELETEHandler);
import { can, officeScope, workCallScope } from "@/lib/authorization";
import { AppError, errorResponse } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { toAppRole } from "@/lib/roles";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { uniqueSuffix, withUniqueRetry } from "@/lib/id-generator";

const object = (value: unknown) => value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};

async function GETHandler(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await getSession();
    if (!session) throw new AppError("UNAUTHORIZED", "Sign in is required.", 401);
    if (!(await can(session, "interviews", "View"))) throw new AppError("FORBIDDEN", "View permission is required.", 403);
    const { id } = await params;
    const url = new URL(request.url);
    const q = (url.searchParams.get("q") ?? "").trim().toLowerCase();
    const fileStatus = url.searchParams.get("fileStatus") ?? "";
    const interviewStatus = url.searchParams.get("interviewStatus") ?? "";
    const agentFilter = (url.searchParams.get("agent") ?? "").trim();
    const page = Math.max(1, Number(url.searchParams.get("page")) || 1);
    const exporting = url.searchParams.get("export") === "1";
    const pageSize = exporting ? 5000 : Math.min(100, Math.max(10, Number(url.searchParams.get("pageSize")) || 20));
    const schedule = await prisma.interviewSchedule.findUnique({
      where: { id },
      include: {
        interviews: {
          orderBy: { createdAt: "asc" },
          where: { candidate: officeScope(session) },
          include: {
            candidate: {
              include: {
                files: { take: 1, orderBy: { updatedAt: "desc" } },
                calls: { take: 1, orderBy: { updatedAt: "desc" } },
              },
            },
          },
        },
      },
    });
    if (!schedule) throw new AppError("NOT_FOUND", "Interview schedule was not found.", 404);
    const people = schedule.interviews.map((interview) => {
      const call = interview.candidate.calls?.find((c) => {
        const n = object(c?.notes);
        const inv = object(n.interview);
        return inv.scheduleId === schedule.id || inv.scheduleTitle === schedule.title;
      }) || interview.candidate.calls?.[0];

      const notes = object(call?.notes);
      const work = object(notes.work);
      const latestFile = interview.candidate.files?.[0];
      const rowFileStatus = String(work.fileStatus ?? latestFile?.currentStage ?? (interview.candidate.registrationNo ? "Registration Done" : "Pre-Confirmed"));
      const displayName = call?.fullName || interview.candidate.fullName;
      const displayPhone = call?.phone || interview.candidate.phone;
      const rowAgent = latestFile?.agent || (work?.agent as string) || interview.candidate.source || "Direct";

      return {
        id: interview.id,
        candidateId: interview.candidateId,
        candidateNo: interview.candidate.candidateNo,
        name: displayName,
        phone: displayPhone,
        passportNo: interview.candidate.passportNo || "N/A",
        interviewDate: interview.scheduledAt.toISOString(),
        category: interview.profession ?? interview.candidate.profession ?? "Uncategorized",
        agent: rowAgent,
        fileStatus: rowFileStatus,
        interviewStatus: interview.result === "Scheduled" ? "Waiting For Interview" : interview.result,
        rating: interview.rating,
        processingFileId: latestFile?.id || null,
        fileNo: latestFile?.fileNo || null,
      };
    });

    const attendance = {
      registered: people.length,
      waiting: people.filter((row) => /waiting|scheduled/i.test(row.interviewStatus)).length,
      present: people.filter((row) => /selected|passed|attended/i.test(row.interviewStatus)).length,
      rejected: people.filter((row) => /reject/i.test(row.interviewStatus)).length,
      absent: people.filter((row) => /absent|rescheduled/i.test(row.interviewStatus)).length,
      other: people.filter((row) => !/waiting|scheduled|selected|passed|attended|reject|absent|rescheduled/i.test(row.interviewStatus)).length,
    };

    // Compute Agent Breakdown for this interview drive
    const agentMap: Record<string, { agent: string; total: number; selected: number; rejected: number; waiting: number; absent: number }> = {};
    for (const p of people) {
      const ag = p.agent && p.agent !== "Direct" ? p.agent : "Direct Office";
      if (!agentMap[ag]) {
        agentMap[ag] = { agent: ag, total: 0, selected: 0, rejected: 0, waiting: 0, absent: 0 };
      }
      agentMap[ag].total++;
      if (/selected|passed|attended/i.test(p.interviewStatus)) agentMap[ag].selected++;
      else if (/reject/i.test(p.interviewStatus)) agentMap[ag].rejected++;
      else if (/absent/i.test(p.interviewStatus)) agentMap[ag].absent++;
      else agentMap[ag].waiting++;
    }
    const agentBreakdown = Object.values(agentMap).sort((a, b) => b.total - a.total);

    const fileStatuses = ["Pre-Confirmed", "Confirm", "Received PP", "Call Back & Requested PP", "New Incoming Lead"];
    const fileStatusCounts = Object.fromEntries(fileStatuses.map((status) => [status, people.filter((row) => row.fileStatus === status).length]));

    const filtered = people.filter((row) => {
      const matchesQ = !q || `${row.name} ${row.phone} ${row.candidateNo} ${row.passportNo} ${row.agent}`.toLowerCase().includes(q);
      const matchesFileStatus = !fileStatus || row.fileStatus === fileStatus;
      const matchesInterviewStatus = !interviewStatus || (
        interviewStatus === "Selected" ? /selected|passed|attended/i.test(row.interviewStatus) :
        interviewStatus === "Rejected" ? /reject/i.test(row.interviewStatus) :
        interviewStatus === "Waiting" || interviewStatus === "Waiting For Interview" ? /waiting|scheduled/i.test(row.interviewStatus) :
        interviewStatus === "Absent" ? /absent|rescheduled/i.test(row.interviewStatus) :
        row.interviewStatus === interviewStatus
      );
      const matchesAgent = !agentFilter || (
        agentFilter === "Direct" ? (row.agent === "Direct" || !row.agent) :
        agentFilter === "HAS_AGENT" ? (row.agent && row.agent !== "Direct") :
        row.agent.toLowerCase().includes(agentFilter.toLowerCase())
      );
      return matchesQ && matchesFileStatus && matchesInterviewStatus && matchesAgent;
    });

    // Fetch matching Demand Letter from Works & Demands
    let matchingDemand = null;
    const searchTerms = [schedule.company, schedule.profession, schedule.title].filter(Boolean) as string[];
    if (searchTerms.length) {
      matchingDemand = await prisma.demand.findFirst({
        where: {
          OR: [
            ...(schedule.company ? [{ company: { name: { contains: schedule.company } } }, { title: { contains: schedule.company } }] : []),
            ...(schedule.profession ? [{ profession: { contains: schedule.profession } }] : []),
          ],
        },
        include: { company: { include: { office: true } } },
      });
    }

    const demandReq = (matchingDemand?.requirements ?? {}) as Record<string, unknown>;
    // Only real demand/schedule data is reported; nothing is invented when the demand is missing.
    const demandInfo = {
      id: matchingDemand?.id || null,
      demandNo: matchingDemand?.demandNo || null,
      title: matchingDemand?.title || schedule.title,
      country: matchingDemand?.country || null,
      company: matchingDemand?.company?.name || schedule.company || null,
      office: matchingDemand?.company?.office?.name || null,
      profession: matchingDemand?.profession || schedule.profession || null,
      totalVisaQty: matchingDemand?.visaQuantity || matchingDemand?.quantity || schedule.capacity || null,
      salary: matchingDemand?.salary != null ? Number(matchingDemand.salary) : null,
      currency: matchingDemand?.currency || null,
      visaRate: matchingDemand?.visaRate != null ? Number(matchingDemand.visaRate) : null,
      deadline: matchingDemand?.deadline ? matchingDemand.deadline.toISOString() : null,
      workHour: demandReq.workHour ? String(demandReq.workHour) : null,
      workLocation: demandReq.workLocation ? String(demandReq.workLocation) : schedule.venue || null,
      note: demandReq.note ? String(demandReq.note) : schedule.instructions || null,
      status: matchingDemand?.status || null,
    };

    // Agent partners are only listed to users who may view agents.
    const allRegisteredAgents = (await can(session, "agents", "View"))
      ? await prisma.agent.findMany({
          select: { id: true, name: true, code: true },
          orderBy: { name: "asc" },
        })
      : [];

    const start = exporting ? 0 : (page - 1) * pageSize;
    return Response.json({
      data: {
        schedule: {
          id: schedule.id,
          title: schedule.title,
          company: schedule.company,
          profession: schedule.profession,
          scheduledAt: schedule.scheduledAt.toISOString(),
          venue: schedule.venue,
          interviewer: schedule.interviewer,
          capacity: schedule.capacity || 50,
          instructions: schedule.instructions,
          status: schedule.status,
        },
        demand: demandInfo,
        attendance,
        agentBreakdown,
        allAgents: allRegisteredAgents,
        fileStatusCounts,
        people: filtered.slice(start, start + pageSize),
        meta: { page, pageSize, total: filtered.length, totalPages: Math.max(1, Math.ceil(filtered.length / pageSize)) },
      },
    });
  } catch (error) { return errorResponse(error); }
}

async function POSTHandler(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await getSession();
    if (!session) throw new AppError("UNAUTHORIZED", "Sign in is required.", 401);
    if (!(await can(session, "interviews", "Add")) && !(await can(session, "registration", "Update"))) {
      throw new AppError("FORBIDDEN", "Permission required to add candidates to interview drives.", 403);
    }

    const { id } = await params;
    const preview = await prisma.interviewSchedule.findUnique({ where: { id } });
    if (!preview) throw new AppError("NOT_FOUND", "Interview schedule not found.", 404);
    if (["completed", "closed", "cancelled"].includes((preview.status || "").trim().toLowerCase())) {
      throw new AppError("SCHEDULE_CLOSED", "This interview drive is no longer open for new candidates.", 409);
    }

    const body = await request.json();
    const { candidateId, phone, name } = body;
    const cleanPhone = (phone ? String(phone) : "").trim();
    const phoneDigits = cleanPhone.replace(/\D/g, "");
    if (!candidateId && phoneDigits.length < 10) {
      throw new AppError("BAD_REQUEST", "A candidateId or a phone number with at least 10 digits is required.", 400);
    }
    const phoneVariants = Array.from(new Set([cleanPhone, phoneDigits, `+${phoneDigits}`, phoneDigits.slice(-11), `0${phoneDigits.slice(-10)}`, phoneDigits.slice(-10), `+88${phoneDigits.slice(-11)}`, `88${phoneDigits.slice(-11)}`].filter((v) => v.replace(/\D/g, "").length >= 10)));
    const officeId = session.user.officeId || null;

    const interview = await withUniqueRetry(() => prisma.$transaction(async (tx) => {
    // Serialize adds to this drive so the capacity check below cannot be raced past.
    await tx.$queryRaw`SELECT id FROM InterviewSchedule WHERE id = ${id} FOR UPDATE`;
    const schedule = await tx.interviewSchedule.findUnique({ where: { id } });
    if (!schedule) throw new AppError("NOT_FOUND", "Interview schedule not found.", 404);

    let candidateRecord = null;
    const createFromLead = async (lead: { id: string; fullName: string | null; phone: string; country: string | null }) => {
      const created = await tx.candidate.create({
        data: {
          candidateNo: `CAND-${uniqueSuffix(12)}`,
          fullName: lead.fullName || name || "Candidate",
          phone: lead.phone,
          preferredCountry: lead.country || "",
          status: "ACTIVE",
          officeId,
        },
      });
      await tx.workCall.update({ where: { id: lead.id }, data: { candidateId: created.id } });
      return created;
    };

    // 1. If candidateId provided, check if it's a Candidate ID or a WorkCall ID (both inside the caller's scope)
    if (candidateId) {
      candidateRecord = await tx.candidate.findFirst({ where: { AND: [{ id: String(candidateId) }, officeScope(session)] } });
      if (!candidateRecord) {
        const lead = await tx.workCall.findFirst({ where: { AND: [{ id: String(candidateId) }, workCallScope(session)] } });
        if (lead) {
          if (lead.candidateId) {
            candidateRecord = await tx.candidate.findFirst({ where: { AND: [{ id: lead.candidateId }, officeScope(session)] } });
          }
          if (!candidateRecord && !lead.candidateId) candidateRecord = await createFromLead(lead);
        }
      }
    }

    // 2. If not found yet, check by phone
    if (!candidateRecord && !candidateId && phoneDigits.length >= 10) {
      candidateRecord = await tx.candidate.findFirst({
        where: { AND: [{ phone: { in: phoneVariants } }, officeScope(session)] },
      });

      if (!candidateRecord) {
        const lead = await tx.workCall.findFirst({
          where: { AND: [{ phone: { in: phoneVariants } }, workCallScope(session)] },
        });
        if (lead) {
          if (lead.candidateId) {
            candidateRecord = await tx.candidate.findFirst({ where: { AND: [{ id: lead.candidateId }, officeScope(session)] } });
          }
          if (!candidateRecord && !lead.candidateId) candidateRecord = await createFromLead(lead);
        } else {
          candidateRecord = await tx.candidate.create({
            data: {
              candidateNo: `CAND-${uniqueSuffix(12)}`,
              fullName: name || `Candidate ${cleanPhone.slice(-4)}`,
              phone: cleanPhone,
              preferredCountry: "",
              status: "ACTIVE",
              officeId,
            },
          });
        }
      }
    }

    if (!candidateRecord) throw new AppError("BAD_REQUEST", "Could not identify or create candidate record.", 400);

    const existing = await tx.interview.findFirst({
      where: { candidateId: candidateRecord.id, scheduleId: schedule.id },
    });

    if (!existing && schedule.capacity > 0) {
      const registered = await tx.interview.count({ where: { scheduleId: schedule.id } });
      if (registered >= schedule.capacity) {
        throw new AppError("CAPACITY_FULL", `This interview drive is full (${schedule.capacity} candidates).`, 409);
      }
    }

    // Re-adding an already assessed candidate never resets their result back to "Scheduled".
    const alreadyAssessed = !!existing && (existing.result || "Scheduled").trim().toLowerCase() !== "scheduled";
    let interview;
    if (existing) {
      interview = alreadyAssessed
        ? existing
        : await tx.interview.update({ where: { id: existing.id }, data: { scheduledAt: schedule.scheduledAt } });
    } else {
      interview = await tx.interview.create({
        data: {
          candidateId: candidateRecord.id,
          scheduleId: schedule.id,
          title: schedule.title,
          company: schedule.company,
          profession: schedule.profession,
          scheduledAt: schedule.scheduledAt,
          result: "Scheduled",
        },
      });
    }

    // Update WorkCall notes. The ProcessingFile is intentionally NOT created here: it is created once,
    // when the interview is assessed as Selected (see interviews/[id]/assessment).
    if (!alreadyAssessed) {
      const lead = await tx.workCall.findFirst({ where: { candidateId: candidateRecord.id } });
      if (lead) {
        const notes = object(lead.notes);
        const interviewObj = object(notes.interview);
        interviewObj.scheduleId = schedule.id;
        interviewObj.scheduleTitle = schedule.title;
        interviewObj.option = "With Interview";
        interviewObj.status = "Scheduled";
        await tx.workCall.update({
          where: { id: lead.id },
          data: {
            notes: { ...notes, interview: interviewObj } as unknown as Prisma.InputJsonObject,
          },
        });
      }
    }
    return interview;
    }), 5, ["candidateNo"]);

    return Response.json({ ok: true, data: interview, message: "Candidate added to interview!" }, { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}


async function PATCHHandler(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await getSession();
    if (!session) throw new AppError("UNAUTHORIZED", "Sign in is required.", 401);
    if (!(await can(session, "registration", "Update"))) {
      throw new AppError("FORBIDDEN", "Permission required to edit interview drives. Please contact a Super Administrator.", 403);
    }

    const { id } = await params;
    const body = await request.json();
    const parsedBody = z.object({
      title: z.string().trim().min(1).max(200).optional(),
      company: z.string().trim().max(200).nullish(),
      profession: z.string().trim().max(200).nullish(),
      scheduledAt: z.union([z.string(), z.date()]).nullish().refine((v) => !v || !Number.isNaN(new Date(v as string).getTime()), { message: "scheduledAt must be a valid date." }),
      venue: z.string().max(300).nullish(),
      capacity: z.coerce.number().int().min(0).optional(),
      instructions: z.string().max(5000).nullish(),
      status: z.string().refine((v) => ["scheduled", "open", "active", "ongoing", "completed", "closed", "cancelled", "postponed"].includes(v.trim().toLowerCase()), { message: "Unknown interview drive status." }).optional(),
    }).parse(body);
    const { title, company, profession, scheduledAt, venue, capacity, instructions, status } = parsedBody;

    const updated = await prisma.interviewSchedule.update({
      where: { id },
      data: {
        title: title !== undefined ? title : undefined,
        company: company !== undefined ? company : undefined,
        profession: profession !== undefined ? profession : undefined,
        scheduledAt: scheduledAt ? new Date(scheduledAt) : undefined,
        venue: venue !== undefined ? venue : undefined,
        capacity: capacity !== undefined ? capacity : undefined,
        instructions: instructions !== undefined ? instructions : undefined,
        status: status !== undefined ? status : undefined,
      },
    });

    return Response.json({ ok: true, data: updated, message: "Interview drive updated successfully!" });
  } catch (error) {
    return errorResponse(error);
  }
}

async function DELETEHandler(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await getSession();
    if (!session) throw new AppError("UNAUTHORIZED", "Sign in is required.", 401);
    const isSuperAdmin = toAppRole(session.user.role?.name || "") === "SUPER_ADMIN";
    if (!isSuperAdmin && !(await can(session, "registration", "Delete"))) {
      throw new AppError("FORBIDDEN", "Permission required to delete interview drives. Please contact a Super Administrator.", 403);
    }

    const { id } = await params;
    const schedule = await prisma.interviewSchedule.findUnique({ where: { id }, select: { id: true, title: true } });
    if (!schedule) throw new AppError("NOT_FOUND", "Interview drive not found.", 404);
    // Interview assessments cascade with their interviews; candidates themselves are kept.
    const removedInterviews = await prisma.$transaction(async (tx) => {
      const { count } = await tx.interview.deleteMany({ where: { scheduleId: id } });
      await tx.interviewSchedule.delete({ where: { id } });
      await tx.auditLog.create({
        data: {
          userId: session.userId,
          role: session.user.role.name,
          module: "InterviewSchedule",
          recordId: id,
          action: "DELETE",
          oldValue: { title: schedule.title, interviews: count },
          correlationId: crypto.randomUUID(),
        },
      });
      return count;
    });

    return Response.json({ ok: true, message: `Interview drive deleted (${removedInterviews} registration(s) removed).` });
  } catch (error) {
    return errorResponse(error);
  }
}
