import { ledgerTotals, roundMoney } from "@/lib/payment-calculations";
import "server-only";
import { countryPackagePrice } from "@/lib/country-package-price";
import { prisma } from "@/lib/prisma";
import type { getSession } from "@/lib/session";
import { getActivePendingTransfersMap } from "@/features/transfers/service";

type SessionData = NonNullable<Awaited<ReturnType<typeof getSession>>>;
import { officeScope, isSuperAdmin } from "@/lib/authorization";
import { toAppRole } from "@/lib/roles";

function objectValue(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

export type CandidateQueryOptions = {
  q?: string;
  country?: string;
  stage?: string;
  status?: string;
  interviewStatus?: string;
  paymentStatus?: string;
  desk?: string;
  page?: number;
  pageSize?: number;
  /** Return every matching candidate (capped) instead of one page; used by the Excel export. */
  all?: boolean;
};

/**
 * Office Operations see only candidates they added. Everyone else gets their office scope plus their own.
 * Super Admin's scope is an empty filter: it must stay `{}` (an `OR` containing `{}` matches nothing in Prisma).
 */
function candidateListWhere(session: NonNullable<Awaited<ReturnType<typeof import("@/lib/session").getSession>>>) {
  if (toAppRole(session.user?.role?.name || "") === "CALL_CENTER") return { createdById: session.userId };
  const scope = officeScope(session);
  return Object.keys(scope).length === 0 ? {} : { OR: [scope, { createdById: session.userId }] };
}

/** "In Office" unless the latest handover of the passport is still out. No passport number and no handover: blank. */
async function withPassportDelivery<T extends { id: string; passportNo: string }>(rows: T[]) {
  const items = await prisma.passportHandoverItem.findMany({
    where: { candidateId: { in: rows.map((row) => row.id) }, handover: { status: { not: "CANCELLED" } } },
    orderBy: { createdAt: "desc" },
    select: { candidateId: true, status: true, handover: { select: { takerName: true, takenAt: true } } },
  });
  const latest = new Map<string, (typeof items)[number]>();
  for (const item of items) if (!latest.has(item.candidateId)) latest.set(item.candidateId, item);

  return rows.map((row) => {
    const item = latest.get(row.id);
    const taken = item?.status === "PENDING" || item?.status === "PERMANENT";
    const status =
      item?.status === "PENDING" ? "Taken (not returned)"
      : item?.status === "PERMANENT" ? "Taken permanently"
      : item?.status === "REJECTED_OR_LOST" ? "Rejected / Lost"
      : item || row.passportNo !== "—" ? "In Office"
      : "";
    return {
      ...row,
      passportDelivery: {
        status,
        takenBy: taken ? item.handover.takerName : "",
        takenOn: taken ? item.handover.takenAt.toISOString().slice(0, 10) : "",
      },
    };
  });
}

export async function getCandidatesData(session: SessionData, options: CandidateQueryOptions = {}) {
  const q = (options.q ?? "").trim().toLowerCase();
  const country = (options.country ?? "").trim();
  const stage = (options.stage ?? "").trim();
  const status = (options.status ?? "").trim();
  const interviewStatus = (options.interviewStatus ?? "").trim();
  const page = Math.max(1, Number(options.page) || 1);
  const pageSize = Math.min(100, Math.max(5, Number(options.pageSize) || 20));

  const [dbCountries, allCandidates, registeredAgents, staffOfficers, pendingTransfers] = await Promise.all([
    prisma.country.findMany({
      where: { active: true },
      orderBy: { name: "asc" },
      include: { packages: { where: { active: true }, orderBy: [{ isDefault: "desc" }, { price: "asc" }] } },
    }),
    prisma.candidate.findMany({
      // Office Operations see only their own candidates; everyone else gets office scope plus their own.
      where: candidateListWhere(session),
      orderBy: { createdAt: "desc" },
      include: {
        phones: true,
        educations: true,
        experiences: true,
        createdBy: { select: { name: true } },
        office: { select: { id: true, name: true } },
        assignedTo: { select: { id: true, name: true } },
        files: {
          orderBy: { createdAt: "desc" },
          include: {
            assignedTo: { select: { id: true, name: true } },
            companyRecord: { select: { id: true, name: true } },
            assignments: {
              orderBy: { assignedAt: "desc" },
              take: 2,
            },
            payments: { select: { amount: true, currency: true, status: true, type: true, refunds: { select: { amount: true, status: true } } } },
            passport: { select: { passportNumber: true, verificationStatus: true, issueDate: true, expiryDate: true, issuingAuthority: true } },
            medical: { select: { result: true, center: true, testDate: true, expiryDate: true }, take: 1 },
            mofa: { select: { mofaNumber: true, status: true, submitDate: true, doneDate: true }, take: 1 },
            takamul: { select: { registrationNumber: true, certificateNumber: true, status: true, reportStatus: true }, take: 1 },
            biometrics: { select: { status: true, appointmentDate: true }, take: 1 },
            police: { select: { applicationNumber: true, result: true, status: true, issueDate: true, expiryDate: true }, take: 1 },
            visas: { select: { visaNumber: true, status: true, issueDate: true, expiryDate: true }, take: 1 },
            manpower: { select: { reference: true, status: true, company: true, profession: true, approvedAt: true }, take: 1 },
            flights: { select: { ticketNo: true, flown: true, baggage: true }, take: 1 },
            embassyBatchItems: {
              include: { batch: { select: { batchNo: true, centerName: true, submissionDate: true } } },
              orderBy: { createdAt: "desc" },
            },
            workflowEvents: {
              where: { stage: "DISCOUNT_REQUEST", status: "PENDING" },
              take: 1,
              select: { id: true, stage: true, status: true, completedBy: true, data: true, createdAt: true },
            },
          },
        },
        calls: {
          orderBy: { createdAt: "desc" },
          take: 1,
          include: {
            assignedTo: { select: { id: true, name: true } },
          },
        },
        interviews: {
          orderBy: { scheduledAt: "desc" },
          take: 1,
          include: {
            schedule: { select: { id: true, title: true, company: true, profession: true } },
          },
        },
      },
    }),
    prisma.agent.findMany({
      select: { id: true, code: true, name: true, phone: true },
    }),
    prisma.user.findMany({
      where: {
        status: "ACTIVE",
        agentId: null,
        role: {
          name: { contains: "Processing" },
        },
        ...(session.user.officeId ? { officeId: session.user.officeId } : {}),
      },
      select: { id: true, name: true, email: true },
      orderBy: { name: "asc" },
    }),
    getActivePendingTransfersMap().catch(() => ({
      byFileId: new Map(),
      byCandidateId: new Map(),
    })),
  ]);

  const agentInfoById = new Map<string, { code: string; name: string; phone: string | null }>();
  for (const ag of registeredAgents) agentInfoById.set(ag.id, { code: ag.code, name: ag.name, phone: ag.phone ?? null });
  const agentLookup = new Map<string, string>();
  for (const ag of registeredAgents) {
    if (ag.id) agentLookup.set(ag.id.toLowerCase().trim(), ag.id);
    if (ag.code) agentLookup.set(ag.code.toLowerCase().trim(), ag.id);
    if (ag.name) agentLookup.set(ag.name.toLowerCase().trim(), ag.id);
  }

  // Country tabs come ONLY from the active destinations added in Country Setup (no static / "Other" entry).
  const activeCountryNames = dbCountries
    .map((c) => c.name)
    .filter((name, idx, arr) => arr.indexOf(name) === idx);

  const enriched = allCandidates.map((c) => {
    const activeFile = c.files[0];
    const latestCall = c.calls[0];
    const latestInterview = c.interviews[0];
    const callNotes = objectValue(latestCall?.notes);
    const interviewOptions = objectValue(callNotes.interview);
    const workOptions = objectValue(callNotes.work);

    const assigneeId = activeFile ? (activeFile.assignedTo?.id || null) : (c.assignedToId || null);
    const assigneeName = activeFile ? (activeFile.assignedTo?.name || null) : (c.assignedTo?.name || null);
    const isAssignedToMe = Boolean(assigneeId && assigneeId === session.userId);
    const isUnassigned = !assigneeId;
    const isLockedByOther = Boolean(assigneeId && assigneeId !== session.userId);

    const latestAssignment = activeFile?.assignments?.[0];
    const isTransferred = Boolean(
      latestAssignment &&
      (latestAssignment.reason?.toLowerCase().includes("transfer") ||
       latestAssignment.reason?.toLowerCase().includes("pool") ||
       latestAssignment.reason?.toLowerCase().includes("release") ||
       (activeFile?.assignments && activeFile.assignments.length > 1))
    );
    const transferNote = isTransferred ? latestAssignment?.reason || "Transferred" : null;

    const pendingTransfer = (activeFile && pendingTransfers.byFileId.get(activeFile.id)) ||
      pendingTransfers.byCandidateId.get(c.id) ||
      null;

    const isPendingIncomingTransfer = Boolean(
      pendingTransfer &&
      pendingTransfer.status === "PENDING" &&
      pendingTransfer.recipientId === session.userId
    );

    const isPendingOutgoingTransfer = Boolean(
      pendingTransfer &&
      pendingTransfer.status === "PENDING" &&
      pendingTransfer.senderId === session.userId
    );

    const totalPaid = ledgerTotals(activeFile?.payments || []).netPaid;

    const rawCountry = (activeFile?.country || c.preferredCountry || "").trim();
    const matchedDb = dbCountries.find(
      (dc) =>
        dc.name.toLowerCase() === rawCountry.toLowerCase() ||
        (/saudi/i.test(rawCountry) && /saudi/i.test(dc.name)) ||
        (/dubai|uae/i.test(rawCountry) && /dubai/i.test(dc.name))
    );
    const displayCountry = matchedDb ? matchedDb.name : rawCountry || "Other";

    const rawGross = (activeFile as any)?.contractPackage !== null && (activeFile as any)?.contractPackage !== undefined
      ? Number((activeFile as any).contractPackage)
      : countryPackagePrice(dbCountries, rawCountry, activeFile?.profession || c.profession);
    const discount = Number((activeFile as any)?.discount || 0);
    const packageCost = Math.max(0, rawGross - discount);
    const dueAmount = Math.max(0, packageCost - totalPaid);
    const packageTitle = (activeFile as any)?.packageTitle || null;
    const additionalPhones = c.phones.filter((p) => !p.isPrimary).map((p) => p.phone);
    const medicalResult = activeFile?.medical?.[0]?.result || null;
    const visaResult = activeFile?.visas?.[0]?.status || null;
    const manpowerResult = activeFile?.manpower?.[0]?.status || null;

    const isNonAgencySource = (val?: string | null) =>
      Boolean(
        val &&
          /^(direct|direct office|direct walk-in|walk-in|website|website referral|online|facebook|facebook campaign|direct intake)$/i.test(
            val.trim()
          )
      );

    const isDirectCandidate =
      isNonAgencySource(activeFile?.agent) ||
      isNonAgencySource(c.source) ||
      (!activeFile?.agent && (!c.source || isNonAgencySource(c.source)));

    const matchedAgentId = (!isDirectCandidate && activeFile?.agent)
      ? (agentLookup.get(activeFile.agent.trim().toLowerCase()) || null)
      : (!isDirectCandidate && c.source)
        ? (agentLookup.get(c.source.trim().toLowerCase()) || null)
        : null;

    const agent: string = (matchedAgentId ? (activeFile?.agent || c.source) : "Direct Office") || "Direct Office";

    const pendingDiscountEvent = activeFile?.workflowEvents?.[0];
    const pendingDiscountRequest = pendingDiscountEvent ? {
      id: pendingDiscountEvent.id,
      requestedDiscount: Number((pendingDiscountEvent.data as any)?.requestedDiscount || 0),
      reason: String((pendingDiscountEvent.data as any)?.reason || ""),
      requestedByName: pendingDiscountEvent.completedBy || "Processing Officer",
      createdAt: pendingDiscountEvent.createdAt.toISOString(),
    } : null;

    return {
      id: c.id,
      candidateNo: c.candidateNo,
      registrationNo: c.registrationNo || "—",
      fullName: c.fullName,
      phone: c.phone,
      additionalPhones,
      photo: c.photo || null,
      profileImageUrl: c.photo ? (/^https?:\/\//.test(c.photo) ? c.photo : `/api/candidates/${c.id}/photo?v=${c.updatedAt.getTime()}`) : null,
      email: c.email || "—",
      district: c.district || "—",
      address: c.address || "—",
      dob: c.dob ? c.dob.toISOString().split("T")[0] : "—",
      gender: c.gender || "—",
      maritalStatus: c.maritalStatus || "—",
      education: c.education || "—",
      experience: c.experience || "—",
      profession: activeFile?.profession || c.profession || "General Trade",
      preferredCountry: displayCountry,
      rawCountry,
      passportNo: c.passportNo || "—",
      nationalId: c.nationalId || "—",
      source: c.source || (latestCall?.source ? latestCall.source : "Direct"),
      agent,
      agentId: matchedAgentId,
      agentCode: matchedAgentId ? agentInfoById.get(matchedAgentId)?.code ?? "" : "",
      agentPhone: matchedAgentId ? agentInfoById.get(matchedAgentId)?.phone ?? "" : "",
      registeredBy: c.createdBy?.name ?? "",
      officeName: c.office?.name ?? "",
      educationDetails: c.educations
        .map((e) => [e.level, e.subject, e.institution, e.passingYear, e.result].filter(Boolean).join(" · "))
        .join(" | "),
      experienceDetails: c.experiences
        .map((e) => [e.role, e.employer, e.country, e.years ? `${Number(e.years)} yrs` : ""].filter(Boolean).join(" · "))
        .join(" | "),
      status: c.status,
      createdAt: c.createdAt.toISOString(),
      totalPaid,
      packageCost,
      discount,
      packageTitle,
      dueAmount,
      pendingDiscountRequest,
      assignedToId: assigneeId,
      officerName: assigneeName || "Unassigned",
      isAssignedToMe,
      isUnassigned,
      isLockedByOther,
      isTransferred,
      transferNote,
      pendingTransfer: pendingTransfer
        ? {
            id: pendingTransfer.id,
            senderId: pendingTransfer.senderId,
            senderName: pendingTransfer.senderName,
            recipientId: pendingTransfer.recipientId,
            recipientName: pendingTransfer.recipientName,
            reason: pendingTransfer.reason,
            createdAt: pendingTransfer.createdAt,
            status: pendingTransfer.status,
          }
        : null,
      isPendingIncomingTransfer,
      isPendingOutgoingTransfer,
      activeFile: activeFile
        ? {
            id: activeFile.id,
            fileNo: activeFile.fileNo,
            currentStage: activeFile.currentStage,
            status: activeFile.status,
            company: activeFile.company || activeFile.companyRecord?.name || "Almarai",
            officer: activeFile.assignedTo?.name || "Unassigned",
            agent: activeFile.agent || null,
            embassyRejectionCount: activeFile.embassyBatchItems?.filter(
              (it: any) => it.status === "RETURNED" || it.status === "REJECTED"
            ).length || 0,
            embassyHistory: activeFile.embassyBatchItems?.map((it: any) => ({
              id: it.id,
              batchNo: it.batch?.batchNo || "N/A",
              centerName: it.batch?.centerName || "Embassy",
              submissionDate: it.batch?.submissionDate ? it.batch.submissionDate.toISOString().slice(0, 10) : undefined,
              status: it.status,
              remarks: it.remarks || undefined,
            })) || [],
            medicalResult,
            visaResult,
            manpowerResult,
            stageDetails: {
              "Passport Entry": {
                status: activeFile.passport?.verificationStatus || (activeFile.passport ? "Verified" : "Pending"),
                number: activeFile.passport?.passportNumber || c.passportNo || "—",
                issueDate: activeFile.passport?.issueDate ? activeFile.passport.issueDate.toISOString().split("T")[0] : "—",
                expiryDate: activeFile.passport?.expiryDate ? activeFile.passport.expiryDate.toISOString().split("T")[0] : "—",
                authority: activeFile.passport?.issuingAuthority || "DIP/DHAKA",
              },
              "Medical": {
                status: activeFile.medical?.[0]?.result ? "Completed" : "Pending",
                result: activeFile.medical?.[0]?.result || "Pending / In Progress",
                center: activeFile.medical?.[0]?.center || "Ibn Sina GCC Medical Center, Dhaka",
                testDate: activeFile.medical?.[0]?.testDate ? activeFile.medical[0].testDate.toISOString().split("T")[0] : "—",
                expiryDate: activeFile.medical?.[0]?.expiryDate ? activeFile.medical[0].expiryDate.toISOString().split("T")[0] : "—",
              },
              "MOFA": {
                status: activeFile.mofa?.[0]?.status || "Pending",
                mofaNumber: activeFile.mofa?.[0]?.mofaNumber || "—",
                submitDate: activeFile.mofa?.[0]?.submitDate ? activeFile.mofa[0].submitDate.toISOString().split("T")[0] : "—",
                doneDate: activeFile.mofa?.[0]?.doneDate ? activeFile.mofa[0].doneDate.toISOString().split("T")[0] : "—",
              },
              "Takamul": {
                status: activeFile.takamul?.[0]?.status || "Pending",
                reportStatus: activeFile.takamul?.[0]?.reportStatus || "Pending",
                certNo: activeFile.takamul?.[0]?.certificateNumber || "—",
                regNo: activeFile.takamul?.[0]?.registrationNumber || "—",
                profession: activeFile.profession || c.profession || "Electrician",
              },
              "Bio Finger": {
                status: activeFile.biometrics?.[0]?.status || "Pending",
                date: activeFile.biometrics?.[0]?.appointmentDate ? activeFile.biometrics[0].appointmentDate.toISOString().split("T")[0] : "Scheduled",
                center: "VFS Global / GCC Bio Center",
              },
              "Police Clearance": {
                status: activeFile.police?.[0]?.status || "Pending",
                result: activeFile.police?.[0]?.result || "Clear / Verified",
                appNo: activeFile.police?.[0]?.applicationNumber || "—",
                issueDate: activeFile.police?.[0]?.issueDate ? activeFile.police[0].issueDate.toISOString().split("T")[0] : "—",
                expiryDate: activeFile.police?.[0]?.expiryDate ? activeFile.police[0].expiryDate.toISOString().split("T")[0] : "—",
              },
              "First Payment": {
                status: totalPaid > 0 ? "Deposited" : "Pending",
                totalPaid: `৳ ${totalPaid.toLocaleString("en-IN")}`,
                dueAmount: `৳ ${dueAmount.toLocaleString("en-IN")}`,
                packageTitle: packageTitle || "General Work Visa",
              },
              "Visa Stamping": {
                status: activeFile.visas?.[0]?.status || "Visa Done",
                visaNumber: activeFile.visas?.[0]?.visaNumber || "—",
                issueDate: activeFile.visas?.[0]?.issueDate ? activeFile.visas[0].issueDate.toISOString().split("T")[0] : "—",
                expiryDate: activeFile.visas?.[0]?.expiryDate ? activeFile.visas[0].expiryDate.toISOString().split("T")[0] : "—",
              },
              "Second Payment": {
                status: dueAmount === 0 ? "Fully Paid" : "Pending / Due",
                totalPaid: `৳ ${totalPaid.toLocaleString("en-IN")}`,
                dueAmount: `৳ ${dueAmount.toLocaleString("en-IN")}`,
              },
              "Manpower": {
                status: activeFile.manpower?.[0]?.status || "Approved",
                smartCardNo: activeFile.manpower?.[0]?.reference || "—",
                company: activeFile.manpower?.[0]?.company || activeFile.company || "Almarai",
                approvedAt: activeFile.manpower?.[0]?.approvedAt ? activeFile.manpower[0].approvedAt.toISOString().split("T")[0] : "—",
              },
              "Ready For Flight": {
                status: activeFile.flights?.[0]?.ticketNo ? "Flight Ready" : "Pending",
                ticketNo: activeFile.flights?.[0]?.ticketNo || "—",
                baggage: activeFile.flights?.[0]?.baggage || "30 kg Check-in + 7 kg Cabin",
              },
              "Flight": {
                status: activeFile.flights?.[0]?.flown ? "Flown / Departed" : (activeFile.flights?.[0]?.ticketNo ? "Confirmed" : "Pending"),
                ticketNo: activeFile.flights?.[0]?.ticketNo || "—",
              },
            },
          }
        : null,
      latestCall: latestCall
        ? {
            id: latestCall.id,
            leadNo: latestCall.leadNo,
            status: latestCall.status,
            officer: latestCall.assignedTo?.name || "Unassigned",
            followUpAt: latestCall.followUpAt?.toISOString() || null,
          }
        : null,
      latestInterview: latestInterview
        ? {
            id: latestInterview.id,
            status: latestInterview.result || "Scheduled",
            scheduledAt: latestInterview.scheduledAt.toISOString(),
            title: latestInterview.schedule?.title || latestInterview.title || "Walk-in Interview",
            company: latestInterview.schedule?.company || latestInterview.company || "—",
            scheduleId: latestInterview.schedule?.id || latestInterview.scheduleId || null,
          }
        : null,
      interviewOptions: {
        interviewScheduleId: String(
          interviewOptions.scheduleId ?? latestInterview?.scheduleId ?? "",
        ),
        interviewSchedule: String(
          interviewOptions.scheduleTitle ?? latestInterview?.schedule?.title ?? "",
        ),
        interviewDate: String(
          interviewOptions.date ?? latestInterview?.scheduledAt?.toISOString() ?? "",
        ),
        workCategory: String(workOptions.category ?? latestCall?.workCategory ?? ""),
        workSubCategory: String(workOptions.subCategory ?? latestInterview?.profession ?? ""),
        company: String(
          workOptions.company ??
            latestCall?.company ??
            latestInterview?.schedule?.company ??
            latestInterview?.company ??
            "",
        ),
        interviewStatus: String(
          interviewOptions.status ?? latestInterview?.result ?? "",
        ),
        fileStatus: String(workOptions.fileStatus ?? ""),
      },
    };
  });

  const appRole = toAppRole(session.user?.role?.name || "");
  const isSuper = isSuperAdmin(session);
  const isProcessingOfficer = appRole === "PROCESSING_OFFICER";

  // For Processing Officers, strictly isolate candidate visibility to their own account desk,
  // their incoming/outgoing transfers, and unassigned candidates in the pool. Never leak other officers' candidates.
  const visibleCandidates = isProcessingOfficer
    ? enriched.filter((r) => r.isAssignedToMe || r.isUnassigned || r.isPendingIncomingTransfer || r.isPendingOutgoingTransfer)
    : enriched;

  const defaultDesk = isProcessingOfficer ? "my" : "all";
  const effectiveDesk = options.desk || defaultDesk;

  const filtered = visibleCandidates.filter((row) => {
    if (isProcessingOfficer && row.isLockedByOther) return false;

    if (effectiveDesk && effectiveDesk !== "all") {
      if (effectiveDesk === "incoming" && !row.isPendingIncomingTransfer) return false;
      if (effectiveDesk === "outgoing" && !row.isPendingOutgoingTransfer) return false;
      if (effectiveDesk === "my" && !row.isAssignedToMe) return false;
      if ((effectiveDesk === "unassigned" || effectiveDesk === "pool") && !row.isUnassigned && !(row.isTransferred && row.isAssignedToMe)) return false;
      if (effectiveDesk === "other" && !row.isLockedByOther) return false;
    }

    if (q) {
      const match = [
        row.fullName,
        row.phone,
        row.candidateNo,
        row.passportNo,
        row.district,
        row.profession,
        row.preferredCountry,
        row.agent,
        row.source,
        row.activeFile?.fileNo || "",
        row.latestCall?.leadNo || "",
        ...row.additionalPhones,
      ].some((v) => Boolean(v && v.toLowerCase().includes(q)));
      if (!match) return false;
    }

    if (country && country !== "All" && country !== "All Countries") {
      const target = country.trim().toLowerCase();
      const rowC = row.preferredCountry.toLowerCase();
      const rowRaw = row.rawCountry.toLowerCase();

      const match =
        rowC === target ||
        rowRaw === target ||
        (target.includes("saudi") && (rowC.includes("saudi") || rowRaw.includes("saudi"))) ||
        (target.includes("dubai") && (rowC.includes("dubai") || rowRaw.includes("dubai"))) ||
        (target.includes("other") && !/saudi|dubai|uae|emirates/i.test(rowC));

      if (!match) return false;
    }

    if (stage && stage !== "all" && stage !== "All Recruitment Stages" && stage !== "All Pipeline Stages") {
      if (stage === "No File") {
        if (row.activeFile) return false;
      } else {
        const normFilter = stage.toLowerCase().replace(/[^a-z0-9]/g, "");
        const normCurrent = (row.activeFile?.currentStage || "").toLowerCase().replace(/[^a-z0-9]/g, "");
        // A candidate without a file has an empty stage: "x".includes("") is true and would match every filter.
        if (!normCurrent || (!normCurrent.includes(normFilter) && !normFilter.includes(normCurrent))) {
          return false;
        }
      }
    }

    if (status && status.toLowerCase() !== "all") {
      const normStatus = status.trim().toUpperCase();
      const candStatus = (row.status || "").toUpperCase();
      const fileStatus = (row.activeFile?.status || "").toUpperCase();
      const fileStage = (row.activeFile?.currentStage || "").toLowerCase();

      let matchesStatus = false;
      if (normStatus === "ACTIVE") {
        matchesStatus =
          candStatus === "ACTIVE" ||
          candStatus === "VERIFIED" ||
          fileStatus === "ACTIVE" ||
          fileStatus === "PROCESSING";
      } else if (normStatus === "PENDING") {
        matchesStatus =
          candStatus === "PENDING" ||
          candStatus === "NEW" ||
          fileStatus === "PENDING" ||
          !row.activeFile;
      } else if (normStatus === "COMPLETED") {
        matchesStatus =
          candStatus === "COMPLETED" ||
          candStatus === "ARCHIVED" ||
          fileStatus === "COMPLETED" ||
          fileStatus === "DONE" ||
          fileStage.includes("flight");
      } else if (normStatus === "HOLD") {
        matchesStatus =
          candStatus === "HOLD" ||
          candStatus === "ON_HOLD" ||
          fileStatus === "HOLD" ||
          fileStage.includes("hold");
      } else if (normStatus === "RETURNED") {
        matchesStatus =
          candStatus === "RETURNED" ||
          candStatus === "REJECTED" ||
          fileStatus === "RETURNED" ||
          fileStatus === "CANCELLED" ||
          fileStage.includes("return");
      } else {
        matchesStatus = fileStatus === normStatus || candStatus === normStatus;
      }

      if (!matchesStatus) return false;
    }

    if (interviewStatus && interviewStatus !== "all") {
      if (row.latestInterview?.status !== interviewStatus) return false;
    }

    if (options.paymentStatus && options.paymentStatus !== "all") {
      const ps = options.paymentStatus.toLowerCase();
      if (ps === "due" && (row.dueAmount || 0) <= 0) return false;
      if (ps === "paid" && ((row.dueAmount || 0) > 0 || (row.totalPaid || 0) <= 0)) return false;
      if (ps === "none" && (row.totalPaid || 0) > 0) return false;
    }

    return true;
  });

  const countryScopeCandidates = country && country !== "All" && country !== "All Countries"
    ? visibleCandidates.filter((row) => {
        const target = country.trim().toLowerCase();
        const rowC = row.preferredCountry.toLowerCase();
        const rowRaw = row.rawCountry.toLowerCase();
        return (
          rowC === target ||
          rowRaw === target ||
          (target.includes("saudi") && (rowC.includes("saudi") || rowRaw.includes("saudi"))) ||
          (target.includes("dubai") && (rowC.includes("dubai") || rowRaw.includes("dubai"))) ||
          (target.includes("other") && !/saudi|dubai|uae|emirates/i.test(rowC))
        );
      })
    : visibleCandidates;

  const totalCandidates = countryScopeCandidates.length;
  const inProcessingFiles = countryScopeCandidates.filter((r) => Boolean(r.activeFile)).length;
  const withInterviews = countryScopeCandidates.filter((r) => Boolean(r.latestInterview)).length;
  const withoutFiles = countryScopeCandidates.filter((r) => !r.activeFile).length;

  const offset = (page - 1) * pageSize;

  const getCountrySpecificStages = (cName: string) => {
    const norm = (cName || "").trim().toLowerCase();
    if (!cName || norm === "all" || norm === "all countries") {
      return [
        "Passport Entry", "Medical", "MOFA", "Takamul", "Bio Finger", "Police Clearance",
        "First Payment", "Approval Application", "Visa Stamping", "Visa Hold", "Second Payment",
        "Manpower", "Ready For Flight", "Flight", "Hold File", "No File",
      ];
    }
    if (norm.includes("saudi") || norm.includes("ksa")) {
      return [
        "Passport Entry", "Medical", "MOFA", "Takamul", "Bio Finger", "Police Clearance",
        "First Payment", "Visa Stamping", "Visa Hold", "Second Payment", "Manpower",
        "Ready For Flight", "Flight", "Hold File", "No File",
      ];
    }
    if (norm.includes("dubai") || norm.includes("uae") || norm.includes("emirates")) {
      return [
        "Passport Entry", "Medical", "Police Clearance", "First Payment", "Approval Application",
        "Visa Stamping", "Visa Hold", "Second Payment", "Manpower", "Ready For Flight", "Flight",
        "Hold File", "No File",
      ];
    }
    return [
      "Passport Entry", "Medical", "Police Clearance", "First Payment", "Visa Stamping",
      "Visa Hold", "Second Payment", "Manpower", "Ready For Flight", "Flight", "Hold File", "No File",
    ];
  };

  const rows = options.all ? filtered.slice(0, 5000) : filtered.slice(offset, offset + pageSize);

  return {
    // The export also says who has each passport, from the Passport Handover records.
    data: options.all ? await withPassportDelivery(rows) : rows,
    summary: {
      totalCandidates,
      inProcessingFiles,
      withInterviews,
      withoutFiles,
      totalPackageValue: countryScopeCandidates.reduce((sum, r) => sum + (r.packageCost || 0), 0),
      totalCollected: countryScopeCandidates.reduce((sum, r) => sum + (r.totalPaid || 0), 0),
      totalDue: countryScopeCandidates.reduce((sum, r) => sum + (r.dueAmount || 0), 0),
      myDeskCount: visibleCandidates.filter((r) => r.isAssignedToMe).length,
      incomingTransfersCount: visibleCandidates.filter((r) => r.isPendingIncomingTransfer).length,
      outgoingPendingTransfersCount: visibleCandidates.filter((r) => r.isPendingOutgoingTransfer).length,
      poolCount: visibleCandidates.filter((r) => r.isUnassigned || (r.isTransferred && r.isAssignedToMe)).length,
      allCount: visibleCandidates.length,
    },
    filters: {
      countries: activeCountryNames,
      stages: getCountrySpecificStages(country),
      officers: staffOfficers.map((u) => ({ id: u.id, name: u.name, email: u.email })),
    },
    meta: {
      page,
      pageSize,
      total: filtered.length,
      totalPages: Math.max(1, Math.ceil(filtered.length / pageSize)),
    },
  };
}
