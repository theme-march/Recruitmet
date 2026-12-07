import { withApiAccess } from "@/lib/api-access";
export const GET = withApiAccess("work-calls", GETHandler);
export const POST = withApiAccess("work-calls", POSTHandler);
export const PATCH = withApiAccess("work-calls", PATCHHandler);
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { can, officeScope } from "@/lib/authorization";
import { AppError, errorResponse } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { toAppRole } from "@/lib/roles";
import { Prisma } from "@prisma/client";
import { uniqueSuffix, withUniqueRetry } from "@/lib/id-generator";

const STAGE_ORDER = ["Passport Entry", "Medical", "Police Clearance", "Payment", "Takamul", "Mofa", "Biometrics", "Visa", "Manpower", "Flight"];
const TERMINAL_FILE_STATUSES = ["RETURNED", "COMPLETED", "CANCELLED", "EXPIRED"];

const optionalText = z.string().trim().max(500).optional().default("");
const schema = z.object({
  interviewOption: z.string().trim().max(100).optional().default(""),
  interviewScheduleId: optionalText,
  interviewDate: optionalText,
  workCategory: optionalText,
  workSubCategory: optionalText,
  company: optionalText,
  interviewStatus: optionalText,
  fileStatus: optionalText,
  fullName: z.string().trim().min(2).max(150),
  phone: z.string().trim().min(7).max(25),
  additionalPhones: z.array(z.string().trim().max(25)).default([]),
  dob: optionalText,
  age: optionalText,
  passportStatus: optionalText,
  passportNo: optionalText,
  expertIn: optionalText,
  givenName: optionalText,
  surname: optionalText,
  issueDate: optionalText,
  expiryDate: optionalText,
  gender: optionalText,
  passportNationality: optionalText,
  placeOfBirth: optionalText,
  fatherName: optionalText,
  motherName: optionalText,
  nid: optionalText,
  passportAddress: optionalText,
  address: optionalText,
  country: z.string().trim().min(2).max(100),
  district: optionalText,
  maritalStatus: optionalText,
  education: optionalText,
  passingYear: optionalText,
  email: z.union([z.literal(""), z.email()]).optional().default(""),
  proposedRate: optionalText,
  priority: z.coerce.number().int().min(1).max(5).optional().default(3),
  officeVisit: optionalText.default("Scheduled"),
  callSource: optionalText.default("Direct"),
  agent: optionalText,
  agentId: optionalText,
  assignedToId: optionalText,
  callPurpose: optionalText.default("Overseas Employment"),
  behaviorTag: optionalText.default("Highly Interested"),
  callStatus: optionalText.default("New"),
  followUpDate: optionalText,
  followUp1: optionalText,
  followUp2: optionalText,
  followUp3: optionalText,
  workerComments: z.array(z.string().trim().max(2000)).default([]),
  executiveComments: z.array(z.string().trim().max(2000)).default([]),
  adminComments: z.array(z.string().trim().max(2000)).default([]),
});

const validDate = (value: string) => value && !Number.isNaN(new Date(value).getTime()) ? new Date(value) : null;
const jsonObject = (value: unknown) => value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};

async function GETHandler(request: Request) {
  try {
    const session = await getSession();
    if (!session) throw new AppError("UNAUTHORIZED", "Sign in is required.", 401);
    if (!(await can(session, "call-center", "View"))) throw new AppError("FORBIDDEN", "View permission is required.", 403);
    const url = new URL(request.url);
    const roleName = session.user?.role?.name || "";
    const isSuper = roleName === "Super Administrator" || roleName === "SUPER_ADMIN" || toAppRole(roleName) === "SUPER_ADMIN";
    const q = (url.searchParams.get("q") ?? "").trim();
    const country = url.searchParams.get("country") || undefined;
    const callStatus = url.searchParams.get("callStatus") || undefined;
    const priority = Number(url.searchParams.get("priority")) || undefined;
    const phone = (url.searchParams.get("phone") ?? "").trim();
    const interviewSchedule = url.searchParams.get("interviewSchedule") || undefined;
    const fileStatus = url.searchParams.get("fileStatus") || undefined;
    const interviewStatus = url.searchParams.get("interviewStatus") || undefined;
    const selectedSummary = url.searchParams.get("summary") || undefined;
    const page = Math.max(1, Number(url.searchParams.get("page")) || 1);
    const pageSize = Math.min(500, Math.max(10, Number(url.searchParams.get("pageSize")) || 25));
    const countryWhere =
      country && country !== "All"
        ? country === "Other Country" || country === "Other"
          ? {
              NOT: [
                { country: { contains: "Saudi" } },
                { country: { contains: "KSA" } },
                { country: { contains: "Dubai" } },
                { country: { contains: "UAE" } },
              ],
            }
          : { country: { contains: country } }
        : {};

    const rows = await prisma.workCall.findMany({
      where: {
        ...countryWhere,
        ...(callStatus ? { status: callStatus } : {}),
        ...(priority ? { priority } : {}),
        ...(phone ? { phone: { contains: phone } } : {}),
        // Separate OR groups must be ANDed, otherwise the ownership OR overwrites the search OR.
        AND: [
          ...(q ? [{ OR: [{ leadNo: { contains: q } }, { fullName: { contains: q } }, { phone: { contains: q } }, { country: { contains: q } }] }] : []),
          ...(!isSuper ? [{ OR: [{ assignedToId: session.userId }, { assignedToId: null }] }] : []),
        ],
      },
      include: {
        assignedTo: true,
        candidate: {
          include: {
            files: {
              select: { id: true, fileNo: true, currentStage: true, country: true },
            },
          },
        },
      },
      orderBy: { createdAt: "desc" },
      take: 2000,
    });

    const enriched = rows.map((row) => {
      const notes = jsonObject(row.notes);
      const interview = jsonObject(notes.interview);
      const work = jsonObject(notes.work);
      const identity = jsonObject(notes.identity);
      const personal = jsonObject(notes.personal);
      const control = jsonObject(notes.control);
      const policy = jsonObject(notes.policy);
      const activeFile = row.candidate?.files?.[0];

      return {
        id: row.id,
        leadNo: row.leadNo,
        fileId: activeFile?.id ?? String(work.processingFileId ?? ""),
        fileNo: activeFile?.fileNo ?? String(work.fileNo ?? ""),
        fullName: row.fullName,
        phone: row.phone,

        additionalPhones: (row.alternatePhones as string[]) ?? [],
        country: row.country ?? "—",
        dataType: "NEW LEAD",
        executive: row.assignedTo?.name ?? "Unassigned",
        priority: row.priority,
        callStatus: row.status,
        fileStatus: String(work.fileStatus ?? "New"),
        callPurpose: row.purpose,
        callSource: row.source,
        proposedRate: String(work.proposedRate ?? ""),
        behaviorTag: String(control.behaviorTag ?? "Interested"),
        officeVisit: String(control.officeVisit ?? "Not Required"),
        dob: String(identity.dob ?? ""),
        age: String(identity.age ?? ""),
        passportStatus: String(identity.passportStatus ?? "Not Available"),
        passportNo: String(identity.passportNo ?? ""),
        expertIn: String(identity.expertIn ?? ""),
        district: String(personal.district ?? "—"),
        maritalStatus: String(personal.maritalStatus ?? "—"),
        education: String(personal.education ?? "—"),
        passingYear: String(personal.passingYear ?? ""),
        email: String(personal.email ?? ""),
        interviewOption: String(interview.option ?? ""),
        interviewStatus: String(interview.status ?? "Not Scheduled"),
        interviewScheduleId: String(interview.scheduleId ?? ""),
        interviewSchedule: String(interview.scheduleTitle ?? "—"),
        interviewDate: String(interview.date ?? ""),
        workCategory: String(work.category ?? row.workCategory ?? "—"),
        workSubCategory: String(work.subCategory ?? "—"),
        company: String(work.company ?? row.company ?? "—"),
        workerComments: (policy.workerComments as string[]) ?? [],
        executiveComments: (policy.executiveComments as string[]) ?? [],
        adminComments: (policy.adminComments as string[]) ?? [],
        followUpAt: row.followUpAt?.toISOString() ?? null,
        createdAt: row.createdAt.toISOString(),
      };
    });

    const summaryMatch = (row: (typeof enriched)[number], summary: string) => summary === "All" || row.fileStatus === summary || row.interviewStatus === summary || row.callStatus === summary || (summary === "Pre Confirm" && row.fileStatus === "Pre-Confirmed") || (summary === "Call Back & PP" && /call.?back|passport/i.test(`${row.callStatus} ${row.fileStatus}`));
    const summaryLabels = ["All", "Pre Confirm", "Confirm", "Call Back & PP", "Received PP", "Registration Done", "Interview Present", "Interview Absent", "Rescheduled", "Interview Cancelled", "Converted", "Not Interested"];
    const summary = Object.fromEntries(summaryLabels.map((label) => [label, enriched.filter((row) => summaryMatch(row, label)).length]));
    const filtered = enriched.filter((row) => (!interviewSchedule || row.interviewScheduleId === interviewSchedule) && (!fileStatus || row.fileStatus === fileStatus) && (!interviewStatus || row.interviewStatus === interviewStatus) && (!selectedSummary || summaryMatch(row, selectedSummary)));
    const start = (page - 1) * pageSize;
    return Response.json({ data: filtered.slice(start, start + pageSize), summary, meta: { page, pageSize, total: filtered.length, totalPages: Math.max(1, Math.ceil(filtered.length / pageSize)) } });
  } catch (error) { return errorResponse(error); }
}

async function POSTHandler(request: Request) {
  try {
    const session = await getSession();
    if (!session) throw new AppError("UNAUTHORIZED", "Sign in is required.", 401);
    const roleName = session.user.role?.name || "";
    const appRole = toAppRole(roleName);
    const isSuper = appRole === "SUPER_ADMIN";
    const isManager = appRole === "PROCESSING_OFFICER";
    const isFrontDesk = appRole === "CALL_CENTER";

    const canCreate = isSuper || isManager || isFrontDesk || (await can(session, "call-center", "Add")) || (await can(session, "files", "create"));
    if (!canCreate) throw new AppError("FORBIDDEN", "Add permission is required.", 403);

    const input = schema.parse(await request.json());
    // A Processing Officer keeps their own candidate. Office Operations can hand the candidate to a Processing Officer
    // (or leave it in the shared pool); anyone else defaults to themselves.
    let targetAssignedToId: string | null = isManager ? session.userId : isFrontDesk ? null : session.userId;
    if (!isManager && input.assignedToId) {
      const officer = await prisma.user.findFirst({
        where: { id: input.assignedToId, ...officeScope(session), status: "ACTIVE", agentId: null },
        select: { id: true, role: { select: { name: true } } },
      });
      if (!officer || toAppRole(officer.role?.name || "") !== "PROCESSING_OFFICER") {
        throw new AppError("OFFICER_INVALID", "Select an active Processing Officer from your office.", 422);
      }
      targetAssignedToId = officer.id;
    }

    const schedule = input.interviewScheduleId ? await prisma.interviewSchedule.findUnique({ where: { id: input.interviewScheduleId } }) : null;
    if (input.interviewScheduleId && !schedule) throw new AppError("SCHEDULE_NOT_FOUND", "Selected interview schedule was not found.", 404);
    const primaryFollowUp = validDate(input.followUpDate) ?? validDate(input.followUp1);
    const record = await withUniqueRetry(() => prisma.$transaction(async (tx) => {
      let candidate = null;
      if (input.passportNo) {
        candidate = await tx.candidate.findFirst({ where: { passportNo: input.passportNo } });
      }
      if (!candidate && input.phone) {
        candidate = await tx.candidate.findFirst({
          where: {
            OR: [
              { phone: input.phone, fullName: input.fullName },
              { phone: input.phone },
            ],
          },
        });
      }
      // nationalId and email are UNIQUE on Candidate: a person already registered under another phone/passport
      // must be reused, otherwise the create below fails with a unique-constraint error.
      if (!candidate && input.nid) {
        candidate = await tx.candidate.findFirst({ where: { nationalId: input.nid } });
      }
      if (!candidate && input.email) {
        candidate = await tx.candidate.findFirst({ where: { email: input.email } });
      }
      const candDob = validDate(input.dob);
      if (!candidate) {
        candidate = await tx.candidate.create({
          data: {
            candidateNo: `CAN-${uniqueSuffix(10)}`,
            fullName: input.fullName,
            phone: input.phone,
            preferredCountry: input.country,
            profession: input.workCategory || input.expertIn || "Worker",
            district: input.district || null,
            email: input.email || null,
            dob: candDob,
            passportNo: input.passportNo || null,
            nationalId: input.nid || null,
            gender: input.gender || null,
            address: input.address || input.passportAddress || null,
            maritalStatus: input.maritalStatus || null,
            education: input.education || null,
            status: "ACTIVE",
            source: input.agent || input.callSource || "Direct",
            assignedToId: targetAssignedToId,
            createdById: session.userId,
            officeId: session.user.officeId || null,
          },
        });
      } else {
        await tx.candidate.update({
          where: { id: candidate.id },
          data: {
            fullName: input.fullName || candidate.fullName,
            passportNo: input.passportNo || candidate.passportNo || null,
            nationalId: input.nid || candidate.nationalId || null,
            gender: input.gender || candidate.gender || null,
            address: input.address || input.passportAddress || candidate.address || null,
            dob: candDob || candidate.dob || null,
            profession: input.workCategory || input.expertIn || candidate.profession || "Worker",
            district: input.district || candidate.district || null,
            maritalStatus: input.maritalStatus || candidate.maritalStatus || null,
            education: input.education || candidate.education || null,
            source: input.agent || input.callSource || candidate.source || "Direct",
            ...(isManager ? { assignedToId: session.userId } : {}),
          },
        });
      }

      // Reuse the candidate's open (non-terminal) file; only open a new one when none exists.
      const countryNormalized = input.country.includes("Saudi") ? "Saudi Arabia" : input.country.includes("Dubai") ? "Dubai" : input.country;
      const existingFile = await tx.processingFile.findFirst({
        where: { candidateId: candidate.id, status: { notIn: TERMINAL_FILE_STATUSES as any } },
        orderBy: { createdAt: "desc" },
      });
      const processingFile = existingFile ?? await tx.processingFile.create({
        data: {
          fileNo: `FILE-${uniqueSuffix(10)}`,
          candidateId: candidate.id,
          country: countryNormalized,
          currentStage: "Passport Entry",
          status: "ACTIVE",
          profession: input.workCategory || input.expertIn || "General Worker",
          company: input.company || schedule?.company || (countryNormalized === "Saudi Arabia" ? "Saudi Binladen Group" : "Dubai Workforce Co."),
          agent: input.agent || input.callSource || "Direct",
          assignedToId: targetAssignedToId,
          officeId: session.user.officeId || null,
        },
      });

      if (!existingFile && targetAssignedToId) {
        await tx.fileAssignment.create({
          data: {
            fileId: processingFile.id,
            officerId: targetAssignedToId,
            assignedBy: session.userId,
            reason: isManager ? "Initial candidate registration by processing manager" : "Assigned upon creation",
          },
        });
      }

      if (input.passportNo) {
        // The same bio-data shape the Passport Entry step saves in `remarks`, so that step opens already filled in
        // with what was typed or OCR-scanned here: nobody enters it twice.
        const passportMeta = JSON.stringify({
          givenName: input.givenName || "",
          surname: input.surname || "",
          fullName: input.fullName || (input.givenName && input.surname ? `${input.givenName} ${input.surname}`.trim() : ""),
          dob: input.dob || "",
          age: input.age || "",
          gender: input.gender || "",
          nid: input.nid || "",
          address: input.passportAddress || "",
          placeOfBirth: input.placeOfBirth || "",
          nationality: input.passportNationality || "BANGLADESHI",
          fatherName: input.fatherName || "",
          motherName: input.motherName || "",
          passportStatus: input.passportStatus || "Available",
        });
        const existingPp = await tx.passportProcess.findFirst({
          where: { passportNumber: input.passportNo },
        });
        if (!existingPp) {
          await tx.passportProcess.create({
            data: {
              fileId: processingFile.id,
              passportNumber: input.passportNo,
              passportType: "Ordinary",
              issueDate: validDate(input.issueDate) || new Date("2023-01-01"),
              expiryDate: validDate(input.expiryDate) || new Date("2033-01-01"),
              issuePlace: input.placeOfBirth || null,
              nationality: input.passportNationality || "BANGLADESHI",
              verificationStatus: input.passportStatus === "Expired" ? "Rejected" : "Verified",
              remarks: passportMeta,
            },
          }).catch(() => {});
        } else {
          await tx.passportProcess.update({
            where: { id: existingPp.id },
            data: {
              issueDate: validDate(input.issueDate) || existingPp.issueDate,
              expiryDate: validDate(input.expiryDate) || existingPp.expiryDate,
              issuePlace: input.placeOfBirth || existingPp.issuePlace,
              nationality: input.passportNationality || existingPp.nationality,
              verificationStatus: input.passportStatus === "Expired" ? "Rejected" : existingPp.verificationStatus,
              remarks: passportMeta,
            },
          }).catch(() => {});
        }
      }

      if (input.interviewOption === "With Interview" && schedule) {
        await tx.interview.create({
          data: {
            candidateId: candidate.id,
            scheduleId: schedule.id,
            title: schedule.title,
            company: schedule.company,
            profession: input.workSubCategory || input.workCategory || schedule.profession || "Driver",
            scheduledAt: validDate(input.interviewDate) ?? schedule.scheduledAt,
            result: input.interviewStatus || "Waiting For Interview",
          },
        });
      }

      const lead = await tx.workCall.create({ data: {
        leadNo: `LEAD-${uniqueSuffix(10)}`,
        candidateId: candidate.id,
        fullName: input.fullName,
        phone: input.phone,
        alternatePhones: input.additionalPhones.filter(Boolean),
        country: input.country,
        workCategory: input.workCategory || input.expertIn || null,
        company: input.company || schedule?.company || null,
        source: input.callSource || "Direct",
        purpose: input.callPurpose,
        priority: input.priority,
        status: input.callStatus,
        followUpAt: primaryFollowUp,
        assignedToId: session.userId,
        notes: {
          interview: { option: input.interviewOption, scheduleId: schedule?.id, scheduleTitle: schedule?.title, date: input.interviewDate, status: input.interviewStatus },
          work: { category: input.workCategory, subCategory: input.workSubCategory, company: input.company, fileStatus: input.fileStatus, proposedRate: input.proposedRate, processingFileId: processingFile?.id || null, fileNo: processingFile?.fileNo || null },
          identity: {
            dob: input.dob,
            age: input.age,
            passportStatus: input.passportStatus,
            passportNo: input.passportNo,
            expertIn: input.expertIn,
            givenName: input.givenName,
            surname: input.surname,
            issueDate: input.issueDate,
            expiryDate: input.expiryDate,
            gender: input.gender,
            nationality: input.passportNationality,
            placeOfBirth: input.placeOfBirth,
            fatherName: input.fatherName,
            motherName: input.motherName,
            nid: input.nid,
            address: input.passportAddress,
          },
          personal: { district: input.district, maritalStatus: input.maritalStatus, education: input.education, passingYear: input.passingYear, email: input.email },
          control: { officeVisit: input.officeVisit, behaviorTag: input.behaviorTag },
          policy: { workerComments: input.workerComments.filter(Boolean), executiveComments: input.executiveComments.filter(Boolean), adminComments: input.adminComments.filter(Boolean) },
        },
      } });
      const followUps = [input.followUpDate, input.followUp1, input.followUp2, input.followUp3].map(validDate).filter((item): item is Date => Boolean(item));
      if (followUps.length) await tx.followUp.createMany({ data: followUps.map((dueAt, index) => ({ leadId: lead.id, assignedToId: session.userId, dueAt, purpose: input.callPurpose, status: "Pending", note: `Follow-up ${index + 1}` })) });
      await tx.auditLog.create({ data: { userId: session.userId, role: session.user.role.name, module: "call-center", recordId: lead.id, action: "CREATE_WORK_CALL", newValue: input, correlationId: crypto.randomUUID() } });
      await tx.activityLog.create({ data: { userId: session.userId, module: "call-center", recordId: lead.id, action: "CREATE", summary: `Created work call ${lead.leadNo}` } });
      return { lead, fileId: processingFile?.id };
    }));
    // Tell the Processing Officer a candidate was handed to them (it also lands on their dashboard through the file assignment).
    if (targetAssignedToId && targetAssignedToId !== session.userId) {
      await prisma.notification.create({
        data: {
          recipient: targetAssignedToId,
          title: "New candidate assigned to you",
          message: `${session.user.name} registered ${input.fullName} and assigned the file to you.`,
          type: "CANDIDATE_ASSIGNED",
          priority: "Normal",
          channel: "In-app",
          actionUrl: record.fileId ? `/file/${record.fileId}` : "/candidates",
          status: "Unread",
        },
      }).catch(() => {});
    }
    // The candidate directory, dashboard and category lists are server-rendered: make them re-read the database.
    revalidatePath("/candidates");
    revalidatePath("/dashboard");

    return Response.json({ data: { id: record.lead.id, leadNo: record.lead.leadNo, candidateId: record.lead.candidateId, fileId: record.fileId } }, { status: 201 });
  } catch (error) { return errorResponse(error); }
}

const updateSchema = z.object({
  id: z.string().min(1),
  fileStatus: z.string().optional(),
  callStatus: z.string().optional(),
  priority: z.coerce.number().int().min(1).max(5).optional(),
  interviewScheduleId: z.string().optional(),
  interviewStatus: z.string().optional(),
  interviewDate: z.string().optional(),
  comment: z.string().optional(),
  commentType: z.enum(["worker", "executive", "admin"]).optional().default("executive"),
  followUpDate: z.string().optional(),
});

async function PATCHHandler(request: Request) {
  try {
    const session = await getSession();
    if (!session) throw new AppError("UNAUTHORIZED", "Sign in is required.", 401);

    const input = updateSchema.parse(await request.json());
    const lead = await prisma.workCall.findUnique({ where: { id: input.id } });
    if (!lead) throw new AppError("NOT_FOUND", "Work call lead not found.", 404);
    if (toAppRole(session.user.role?.name || "") !== "SUPER_ADMIN" && lead.assignedToId && lead.assignedToId !== session.userId) {
      throw new AppError("FORBIDDEN", "Access Denied: this lead is assigned to another executive.", 403);
    }

    const updated = await prisma.$transaction(async (tx) => {
    const notes = jsonObject(lead.notes);
    const work = jsonObject(notes.work);
    const interview = jsonObject(notes.interview);
    const policy = jsonObject(notes.policy);

    // Update File Status
    if (input.fileStatus) {
      work.fileStatus = input.fileStatus;
      if (input.fileStatus === "Pre-Confirmed" || input.fileStatus === "Confirm" || input.fileStatus === "Received PP") {
        if (lead.candidateId) {
          const targetStage = input.fileStatus === "Received PP" ? "Medical" : "Passport Entry";
          const targetIdx = STAGE_ORDER.indexOf(targetStage);
          const openFiles = await tx.processingFile.findMany({
            where: { candidateId: lead.candidateId, status: { notIn: TERMINAL_FILE_STATUSES as any } },
            select: { id: true, currentStage: true, status: true, assignedToId: true, officeId: true },
          });
          const isAdmin = toAppRole(session.user.role?.name || "") === "SUPER_ADMIN";
          for (const f of openFiles) {
            // Never move files owned by another officer or belonging to another office.
            if (!isAdmin) {
              if (f.assignedToId && f.assignedToId !== session.userId) continue;
              if (f.officeId && f.officeId !== (session.user.officeId ?? null)) continue;
            }
            const curIdx = STAGE_ORDER.indexOf(f.currentStage);
            // Never drag a file backwards, and never reactivate a held file.
            if (curIdx >= 0 && curIdx < targetIdx && ["ACTIVE", "PENDING", "DRAFT"].includes(String(f.status))) {
              await tx.processingFile.update({ where: { id: f.id }, data: { status: "ACTIVE", currentStage: targetStage } });
            }
          }
        }
      }
    }

    // Update Call Status
    let newStatus = lead.status;
    if (input.callStatus) {
      newStatus = input.callStatus;
    }

        // Update Interview Schedule
    if (input.interviewScheduleId !== undefined) {
      if (input.interviewScheduleId) {
        const schedule = await tx.interviewSchedule.findUnique({ where: { id: input.interviewScheduleId } });
        if (schedule) {
          interview.scheduleId = schedule.id;
          interview.scheduleTitle = schedule.title;
          interview.option = "With Interview";
          interview.status = input.interviewStatus || "Waiting For Interview";
          if (schedule.scheduledAt) {
            interview.date = schedule.scheduledAt.toISOString();
          }

          let candId = lead.candidateId;
          if (!candId) {
            const newCand = await tx.candidate.create({
              data: {
                candidateNo: `CAN-${uniqueSuffix(10)}`,
                fullName: lead.fullName,
                phone: lead.phone,
                preferredCountry: lead.country || "Saudi Arabia",
                status: "ACTIVE",
              },
            });
            candId = newCand.id;
            await tx.workCall.update({ where: { id: lead.id }, data: { candidateId: candId } });
          } else {
            await tx.candidate.update({
              where: { id: candId },
              data: { fullName: lead.fullName },
            });
          }

          const existingInv = await tx.interview.findFirst({
            where: { candidateId: candId, scheduleId: schedule.id },
          });

          if (existingInv) {
            await tx.interview.update({
              where: { id: existingInv.id },
              data: {
                title: schedule.title,
                company: schedule.company,
                profession: schedule.profession,
                scheduledAt: schedule.scheduledAt,
                result: input.interviewStatus || "Waiting For Interview",
              },
            });
          } else {
            await tx.interview.create({
              data: {
                candidateId: candId,
                scheduleId: schedule.id,
                title: schedule.title,
                company: schedule.company,
                profession: schedule.profession,
                scheduledAt: schedule.scheduledAt,
                result: input.interviewStatus || "Waiting For Interview",
              },
            });
          }
        }
      } else {
        interview.scheduleId = null;
        interview.scheduleTitle = "—";
        interview.status = "Not Scheduled";
      }
    }

    if (input.interviewStatus && interview.scheduleId) {
      interview.status = input.interviewStatus;
    }

    // Add comment
    if (input.comment?.trim()) {
      const typeKey = input.commentType === "admin" ? "adminComments" : input.commentType === "worker" ? "workerComments" : "executiveComments";
      const existing = (policy[typeKey] as string[]) || [];
      policy[typeKey] = [...existing, `${input.comment.trim()} (by ${session.user.name} on ${new Date().toLocaleDateString()})`];
    }

    // Follow up date
    let followUpAt = lead.followUpAt;
    if (input.followUpDate) {
      followUpAt = validDate(input.followUpDate);
      if (followUpAt) {
        await tx.followUp.create({
          data: {
            leadId: lead.id,
            assignedToId: session.userId,
            dueAt: followUpAt,
            purpose: lead.purpose || "Follow-up",
            status: "Pending",
            note: `Follow-up set by ${session.user.name}`,
          },
        });
      }
    }

    const updated = await tx.workCall.update({
      where: { id: input.id },
      data: {
        status: newStatus,
        priority: input.priority ?? lead.priority,
        followUpAt,
        notes: {
          ...notes,
          work,
          interview,
          policy,
        } as any,
      },
    });

    await tx.activityLog.create({
      data: {
        userId: session.userId,
        module: "call-center",
        recordId: lead.id,
        action: "UPDATE",
        summary: `Updated lead ${lead.leadNo}: File Status -> ${work.fileStatus}, Call Status -> ${newStatus}`,
      },
    });
    return updated;
    });

    return Response.json({ ok: true, data: updated, message: `Lead ${lead.leadNo} status updated!` });
  } catch (error) {
    return errorResponse(error);
  }
}
