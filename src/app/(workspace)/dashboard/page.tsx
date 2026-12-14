import type { Metadata } from "next";
import { countryPackagePrice } from "@/lib/country-package-price";
import { redirect } from "next/navigation";
import { Dashboard, type DashboardData, type ActiveCountryCard } from "@/components/modules/dashboard";
import type { ProcessingPortfolioData, ProcessingCandidateItem } from "@/components/modules/processing-manager-dashboard";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { loadGeneralSettings } from "@/lib/settings-server";
import { toAppRole } from "@/lib/roles";
import { getOfficerTransferTelemetry, getActivePendingTransfersMap } from "@/features/transfers/service";

export const metadata: Metadata = {
  title: "Dashboard & Live Operations",
  description: "Executive analytics, candidate pipeline counts, and deployment metrics",
};

const FLAG_MAP: Record<string, string> = {
  sa: "🇸🇦",
  ksa: "🇸🇦",
  ae: "🇦🇪",
  uae: "🇦🇪",
  om: "🇴🇲",
  qa: "🇶🇦",
  kw: "🇰🇼",
  bh: "🇧🇭",
  my: "🇲🇾",
  sg: "🇸🇬",
  ro: "🇷🇴",
  it: "🇮🇹",
  pl: "🇵🇱",
  jp: "🇯🇵",
  hr: "🇭🇷",
  ca: "🇨🇦",
  mv: "🇲🇻",
  bd: "🇧🇩",
  in: "🇮🇳",
};

function getCountryFlag(code: string, name: string): string {
  const cLower = (code || "").trim().toLowerCase();
  if (FLAG_MAP[cLower]) return FLAG_MAP[cLower];
  const nLower = (name || "").trim().toLowerCase();
  if (nLower.includes("saudi") || nLower.includes("ksa") || cLower === "sa" || cLower === "ksa") return "🇸🇦";
  if (nLower.includes("dubai") || nLower.includes("uae") || nLower.includes("emirates") || cLower === "ae") return "🇦🇪";
  if (nLower.includes("oman") || cLower === "om") return "🇴🇲";
  if (nLower.includes("qatar") || cLower === "qa") return "🇶🇦";
  if (nLower.includes("kuwait") || cLower === "kw") return "🇰🇼";
  if (nLower.includes("bahrain") || cLower === "bh") return "🇧🇭";
  if (nLower.includes("malaysia") || cLower === "my") return "🇲🇾";
  if (nLower.includes("singapore") || cLower === "sg") return "🇸🇬";
  if (nLower.includes("romania") || cLower === "ro") return "🇷🇴";
  if (nLower.includes("italy") || cLower === "it") return "🇮🇹";
  return "🌍";
}

function matchesCountry(countryName: string, countryCode: string, targetCountry: string): boolean {
  const cn = (countryName || "").trim().toLowerCase();
  const code = (countryCode || "").trim().toLowerCase();
  const tn = (targetCountry || "").trim().toLowerCase();
  if (!tn) return false;

  if (cn.includes("saudi") || code === "sa" || code === "ksa") {
    return tn.includes("saudi") || tn === "sa" || tn === "ksa";
  }
  if (cn.includes("dubai") || code === "ae" || code === "uae") {
    return tn.includes("dubai") || tn.includes("uae") || tn.includes("emirates") || tn === "ae";
  }
  if (cn === "other" || cn === "other country" || code === "other") {
    return tn === "other" || tn === "other country" || tn === "others";
  }
  if (cn.includes("oman") || code === "om") {
    return tn.includes("oman") || tn === "om";
  }
  if (cn.includes("malaysia") || code === "my") {
    return tn.includes("malaysia") || tn === "my";
  }
  if (cn.includes("singapore") || code === "sg") {
    return tn.includes("singapore") || tn === "sg";
  }
  if (cn.includes("qatar") || code === "qa") {
    return tn.includes("qatar") || tn === "qa";
  }
  if (cn.includes("kuwait") || code === "kw") {
    return tn.includes("kuwait") || tn === "kw";
  }
  if (cn.includes("bahrain") || code === "bh") {
    return tn.includes("bahrain") || tn === "bh";
  }
  if (cn.includes("romania") || code === "ro") {
    return tn.includes("romania") || tn === "ro";
  }
  return tn === cn || tn === code || tn.includes(cn) || cn.includes(tn);
}

async function DashboardDataLoader({ sessionPromise }: { sessionPromise: ReturnType<typeof getSession> }) {
  const session = await sessionPromise;
  if (!session) redirect("/login");
  const { can } = await import("@/lib/authorization");
  if (!await can(session, "dashboard", "read")) return <section style={{ padding: 32 }}><h1>Welcome, {session.user.name}</h1><p>Use the sidebar to open the work assigned to your role. Contact your Super Administrator if you need more access.</p></section>;

  // Office Operations only ever sees the candidates (and their calls/files/payments) they created themselves.
  const ownOnly = toAppRole(session.user.role?.name || "") === "CALL_CENTER";
  const ownCall = ownOnly ? { OR: [{ assignedToId: session.userId }, { candidate: { createdById: session.userId } }] } : {};
  const ownCandidate = ownOnly ? { createdById: session.userId } : {};

  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);

  const endOfToday = new Date();
  endOfToday.setHours(23, 59, 59, 999);

  const [
    totalLeads,
    dueToday,
    overdue,
    scheduledInterviewsCount,
    converted,
    recentCalls,
    processingFiles,
    payments,
    interviewSchedules,
    activeCountriesFromDb,
    staffUsers,
    allAgents,
  ] = await Promise.all([
    prisma.workCall.count({ where: ownCall }),
    prisma.workCall.count({
      where: {
        ...ownCall,
        followUpAt: { gte: startOfToday, lte: endOfToday },
        status: { notIn: ["Converted", "Closed", "Not Interested"] },
      },
    }),
    prisma.workCall.count({
      where: {
        ...ownCall,
        followUpAt: { lt: startOfToday },
        status: { notIn: ["Converted", "Closed", "Not Interested"] },
      },
    }),
    prisma.interviewSchedule.count({
      where: { scheduledAt: { gte: startOfToday } },
    }),
    prisma.workCall.count({
      where: { ...ownCall, status: "Converted" },
    }),
    prisma.workCall.findMany({
      where: ownCall,
      take: 8,
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        leadNo: true,
        fullName: true,
        phone: true,
        country: true,
        workCategory: true,
        priority: true,
        status: true,
        followUpAt: true,
        createdAt: true,
      },
    }),
    prisma.processingFile.findMany({
      where: ownOnly ? { candidate: ownCandidate } : {},
      orderBy: { updatedAt: "desc" },
      include: {
        candidate: {
          include: {
            assignedAccountant: {
              select: { id: true, name: true },
            },
          },
        },
        assignedTo: { select: { id: true, name: true } },
        companyRecord: true,
        passport: true,
        medical: { select: { result: true, center: true, testDate: true }, take: 1 },
        mofa: { select: { mofaNumber: true, status: true }, take: 1 },
        takamul: { select: { certificateNumber: true, status: true }, take: 1 },
        police: { select: { result: true, status: true }, take: 1 },
        manpower: true,
        visas: true,
        payments: true,
        assignments: {
          orderBy: { assignedAt: "desc" },
          take: 2,
        },
      },
    }),
    prisma.payment.findMany({
      where: ownOnly ? { candidate: ownCandidate } : {},
      orderBy: { createdAt: "desc" },
      include: {
        candidate: true,
        file: {
          include: {
            candidate: true,
            passport: true,
          },
        },
        receipts: true,
      },
    }),
    prisma.interviewSchedule.findMany({
      where: { scheduledAt: { gte: startOfToday } },
      take: 4,
      orderBy: { scheduledAt: "asc" },
      include: { interviews: true },
    }),
    prisma.country.findMany({
      where: { active: true },
      include: {
        workflow: {
          orderBy: { sortOrder: "asc" },
        },
        packages: { where: { active: true }, orderBy: [{ isDefault: "desc" }, { price: "asc" }] },
      },
      orderBy: { name: "asc" },
    }),
    prisma.user.findMany({
      where: { status: "ACTIVE", agentId: null },
      select: {
        id: true,
        name: true,
        email: true,
        role: { select: { id: true, name: true } },
      },
      orderBy: { name: "asc" },
    }),
    prisma.agent.findMany({
      select: {
        id: true,
        name: true,
        code: true,
        phone: true,
        email: true,
        status: true,
      },
      orderBy: { name: "asc" },
    }),
  ]);

  // Office Operations insights: 14-day lead intake, leads by work category / country, and who processes their candidates.
  const intakeFrom = new Date(startOfToday);
  intakeFrom.setDate(intakeFrom.getDate() - 13);
  const frontDeskInsights = ownOnly
    ? await Promise.all([
        prisma.workCall.groupBy({ by: ["workCategory"], where: ownCall, _count: { _all: true } }),
        prisma.workCall.groupBy({ by: ["country"], where: ownCall, _count: { _all: true } }),
        prisma.workCall.findMany({ where: { ...ownCall, createdAt: { gte: intakeFrom } }, select: { createdAt: true } }),
      ]).then(([byCategory, byCountry, recent]) => {
        const toCounts = (rows: Array<{ _count: { _all: number } } & Record<string, unknown>>, key: string, fallback: string) =>
          rows
            .map((row) => ({ name: String(row[key] ?? "").trim() || fallback, count: row._count._all }))
            .sort((x, y) => y.count - x.count || x.name.localeCompare(y.name));
        const days = Array.from({ length: 14 }, (_, index) => {
          const day = new Date(intakeFrom);
          day.setDate(intakeFrom.getDate() + index);
          return { key: day.toDateString(), label: day.toLocaleDateString("en-GB", { day: "2-digit", month: "short" }), count: 0 };
        });
        for (const lead of recent) {
          const slot = days.find((day) => day.key === lead.createdAt.toDateString());
          if (slot) slot.count++;
        }
        const officerMap = new Map<string, number>();
        for (const file of processingFiles) {
          const name = file.assignedTo?.name || "Not assigned yet";
          officerMap.set(name, (officerMap.get(name) ?? 0) + 1);
        }
        return {
          categoryCounts: toCounts(byCategory as never, "workCategory", "Uncategorized"),
          countryCounts: toCounts(byCountry as never, "country", "Not specified"),
          officerCounts: [...officerMap.entries()].map(([name, count]) => ({ name, count })).sort((x, y) => y.count - x.count || x.name.localeCompare(y.name)),
          dailyIntake: days.map(({ label, count }) => ({ label, count })),
        };
      })
    : undefined;

  const roleName = session.user.role?.name || "";
  const appRole = toAppRole(roleName);
  const isSuperAdmin = appRole === "SUPER_ADMIN";
  const isAccountant = appRole === "ACCOUNTS";
  const isFrontDesk = appRole === "CALL_CENTER";
  const isProcessingManager = appRole === "PROCESSING_OFFICER";

  // File price when no contract package was set: the country's package from Country Setup, else 0 (no built-in prices).
  const defaultPackagePrice = (country: string, workCategory?: string | null) => countryPackagePrice(activeCountriesFromDb, country, workCategory);

  const scopedProcessingFiles = isProcessingManager
    ? processingFiles.filter((f) => f.assignedToId === session.userId)
    : processingFiles;

  const [transferTelemetry, pendingTransfersMap] = await Promise.all([
    getOfficerTransferTelemetry(session.userId).catch(() => ({
      incoming: [],
      outgoing: [],
      outgoingAll: [],
      recentHistory: [],
      incomingCount: 0,
      outgoingCount: 0,
    })),
    getActivePendingTransfersMap().catch(() => ({
      byFileId: new Map(),
      byCandidateId: new Map(),
    })),
  ]);

  // Compute live financial summaries
  const totalCollected = payments
    .filter((p) => !p.status || ["PAID", "CONFIRMED", "COMPLETED", "PARTIAL"].includes(p.status))
    .reduce((sum, p) => sum + Number(p.amount), 0);

  let totalContractPackage = 0;
  let totalDue = 0;
  let totalAdvance = 0;

  // Compute stage breakdown counts
  const stageCounts = {
    workCall: totalLeads,
    passport: 0,
    medical: 0,
    police: 0,
    takamul: 0,
    mofa: 0,
    visa: 0,
    manpower: 0,
    flight: 0,
  };

  // Candidates per work category (profession), most common first.
  const workCategoryMap = new Map<string, number>();
  for (const file of scopedProcessingFiles) {
    const name = (file.profession || file.candidate?.profession || file.visas?.[0]?.profession || file.manpower?.[0]?.profession || "").trim() || "Uncategorized";
    workCategoryMap.set(name, (workCategoryMap.get(name) ?? 0) + 1);
  }
  const workCategoryCounts = [...workCategoryMap.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((x, y) => y.count - x.count || x.name.localeCompare(y.name));

  // Country counts
  const countryBreakdown = {
    saudi: { count: 0, inProcess: 0, completed: 0 },
    dubai: { count: 0, inProcess: 0, completed: 0 },
    other: { count: 0, inProcess: 0, completed: 0 },
  };

  let visasProcessing = 0;
  let manpowerCompleted = 0;
  let flightsReady = 0;

  const activeProcessingFiles = scopedProcessingFiles.map((file) => {
    const rawCountry = file.country || "";
    const isDubai = /dubai|uae|emirates/i.test(rawCountry);
    const isSaudi = /saudi|ksa/i.test(rawCountry);
    const normalizedCountry = isSaudi ? "Saudi Arabia" : isDubai ? "Dubai" : "Other Country";

    const rawGross = file.contractPackage !== null && file.contractPackage !== undefined
      ? Number(file.contractPackage)
      : defaultPackagePrice(rawCountry, file.profession || file.candidate?.profession);
    const packageCost = Math.max(0, rawGross - Number(file.discount || 0));
    const paid = file.payments
      .filter((p) => !p.status || ["PAID", "CONFIRMED", "COMPLETED", "PARTIAL"].includes(p.status))
      .reduce((sum, p) => sum + Number(p.amount), 0);

    const dueAmount = Math.max(0, packageCost - paid);
    const advanceAmount = Math.max(0, paid - packageCost);

    totalContractPackage += packageCost;
    totalDue += dueAmount;
    totalAdvance += advanceAmount;

    // Categorize country counts
    if (isSaudi) {
      countryBreakdown.saudi.count++;
      if (file.currentStage === "flight" || file.status === "COMPLETED") countryBreakdown.saudi.completed++;
      else countryBreakdown.saudi.inProcess++;
    } else if (isDubai) {
      countryBreakdown.dubai.count++;
      if (file.currentStage === "flight" || file.status === "COMPLETED") countryBreakdown.dubai.completed++;
      else countryBreakdown.dubai.inProcess++;
    } else {
      countryBreakdown.other.count++;
      if (file.currentStage === "flight" || file.status === "COMPLETED") countryBreakdown.other.completed++;
      else countryBreakdown.other.inProcess++;
    }

    // Stage counts
    const st = (file.currentStage || "").toLowerCase();
    if (st.includes("passport")) {
      stageCounts.passport++;
    } else if (st.includes("medical")) {
      stageCounts.medical++;
    } else if (st.includes("police")) {
      stageCounts.police++;
    } else if (st.includes("takamul")) {
      stageCounts.takamul++;
    } else if (st.includes("mofa")) {
      stageCounts.mofa++;
      visasProcessing++;
    } else if (st.includes("offer")) {
      stageCounts.visa++;
      visasProcessing++;
    } else if (st.includes("visa")) {
      stageCounts.visa++;
      visasProcessing++;
    } else if (st.includes("manpower") || st.includes("bmet")) {
      stageCounts.manpower++;
      manpowerCompleted++;
    } else if (st.includes("flight") || st.includes("ticket") || st.includes("departure")) {
      stageCounts.flight++;
      flightsReady++;
    } else {
      stageCounts.passport++;
    }

    const companyName = file.company || file.companyRecord?.name || file.manpower?.[0]?.company || "Direct Office";
    const professionName = file.profession || file.visas?.[0]?.profession || file.candidate?.profession || file.manpower?.[0]?.profession || "General Trade";

    const pendingTransfer = (file.id && pendingTransfersMap.byFileId.get(file.id)) ||
      (file.candidateId && pendingTransfersMap.byCandidateId.get(file.candidateId)) ||
      null;

    const isPendingOutgoing = Boolean(
      pendingTransfer && pendingTransfer.status === "PENDING" && pendingTransfer.senderId === session.userId
    );
    const isPendingIncoming = Boolean(
      pendingTransfer && pendingTransfer.status === "PENDING" && pendingTransfer.recipientId === session.userId
    );

    return {
      id: file.id,
      fileNo: file.fileNo,
      candidateName: file.candidate.fullName,
      candidateNo: file.candidate.candidateNo,
      phone: file.candidate.phone,
      passport: file.passport?.passportNumber ?? file.candidate.passportNo ?? "Not entered",
      country: normalizedCountry,
      profession: professionName,
      company: companyName,
      stage: file.currentStage,
      status: file.status,
      paid,
      packageCost,
      dueAmount,
      advanceAmount,
      updatedAt: file.updatedAt.toISOString(),
      isPendingOutgoing,
      isPendingIncoming,
      transferRecipientName: pendingTransfer?.recipientName || null,
      transferSenderName: pendingTransfer?.senderName || null,
      transferStatus: pendingTransfer?.status || null,
    };
  });

  const upcomingInterviews = interviewSchedules.map((item) => ({
    id: item.id,
    title: item.title,
    company: item.company || "Almarai Group",
    profession: item.profession || "General Trade",
    scheduledAt: item.scheduledAt.toISOString(),
    venue: item.venue || "Dhaka Head Office",
    candidateCount: item.interviews.length,
    status: item.status,
  }));

  // Construct urgent alerts
  const actionAlerts = [
    ...(transferTelemetry.incomingCount > 0
      ? [
          {
            id: "alert-incoming-transfers",
            type: "urgent" as const,
            title: `🔔 ${transferTelemetry.incomingCount} Incoming Candidate Transfer${transferTelemetry.incomingCount > 1 ? "s" : ""} to Accept`,
            subtitle: "Candidates transferred to you awaiting your review and acceptance before you can work on them",
            timeAgo: "Action Required",
            actionUrl: "/candidates?desk=incoming",
            urgency: "high" as const,
          },
        ]
      : []),
    ...(transferTelemetry.outgoingCount > 0
      ? [
          {
            id: "alert-outgoing-transfers",
            type: "warning" as const,
            title: `⏳ ${transferTelemetry.outgoingCount} Transferred File${transferTelemetry.outgoingCount > 1 ? "s" : ""} - Not Accepted Yet`,
            subtitle: "You transferred candidate file(s) awaiting recipient officer acceptance. They remain on your desk until accepted.",
            timeAgo: "Pending Acceptance",
            actionUrl: "/candidates?desk=outgoing",
            urgency: "medium" as const,
          },
        ]
      : []),
    ...(overdue > 0
      ? [
          {
            id: "alert-overdue-calls",
            type: "overdue_call" as const,
            title: `${overdue} Overdue Candidate Calls`,
            subtitle: "Follow-up phone calls requiring immediate officer action",
            timeAgo: "Needs Attention",
            actionUrl: "/module/call-center/work-call-list",
            urgency: "high" as const,
          },
        ]
      : []),
    ...(dueToday > 0
      ? [
          {
            id: "alert-due-today",
            type: "overdue_call" as const,
            title: `${dueToday} Scheduled Calls Today`,
            subtitle: "Candidate appointment reminders queued for today",
            timeAgo: "Today",
            actionUrl: "/module/call-center/work-call-list",
            urgency: "medium" as const,
          },
        ]
      : []),
    {
      id: "alert-documents-check",
      type: "medical_pending" as const,
      title: "Active Candidate Document Verification",
      subtitle: `${scopedProcessingFiles.length} candidate dossiers in verification stream`,
      timeAgo: "Active",
      actionUrl: "/module/document/dubai-document",
      urgency: "low" as const,
    },
  ];

  // Compute dynamic active country cards with candidate counts and agent counts
  const activeCountryCards: ActiveCountryCard[] = activeCountriesFromDb.map((country) => {
    const matchedFiles = scopedProcessingFiles.filter((f) => matchesCountry(country.name, country.code, f.country || ""));
    const uniqueAgents = new Set<string>();
    matchedFiles.forEach((f) => {
      if (f.agent && f.agent !== "Direct" && f.agent !== "Direct Office") {
        uniqueAgents.add(f.agent.trim());
      }
    });

    const inProcess = matchedFiles.filter((f) => f.currentStage !== "flight" && f.status !== "COMPLETED").length;
    const completed = matchedFiles.filter((f) => f.currentStage === "flight" || f.status === "COMPLETED").length;

    const lower = country.name.toLowerCase();
    const href = ownOnly
      ? `/candidates?country=${encodeURIComponent(country.name)}`
      : lower.includes("saudi")
      ? "/module/ksa/candidates-list"
      : lower.includes("dubai")
      ? "/module/dubai/candidates-list"
      : lower === "other" || lower === "other country"
      ? "/module/other-country/candidates-list"
      : `/module/${country.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}/candidates-list`;

    const flag = getCountryFlag(country.code, country.name);

    let subtitle = "";
    if (lower.includes("saudi")) {
      subtitle = "Medical · Takamul · MOFA · Manpower";
    } else if (lower.includes("dubai")) {
      subtitle = "Offer Letter · E-Visa · Departure";
    } else if (country.workflow && country.workflow.length > 0) {
      subtitle = country.workflow.slice(0, 3).map((w) => w.name).join(" · ");
    } else {
      subtitle = "Standard Visa & Recruitment Pipeline";
    }

    return {
      id: country.id,
      code: country.code,
      name: country.name,
      flag,
      currency: country.currency,
      href,
      filesCount: matchedFiles.length,
      inProcessCount: inProcess,
      completedCount: completed,
      agentsCount: uniqueAgents.size,
      subtitle,
    };
  });

  // Helper for Payment Method Categorization
  function categorizePaymentMethod(rawMethod?: string | null): "cash" | "bank" | "mfs" {
    const m = (rawMethod || "").toLowerCase();
    if (m.includes("bkash") || m.includes("nagad") || m.includes("rocket") || m.includes("mfs") || m.includes("mobile")) {
      return "mfs";
    }
    if (m.includes("cheque") || m.includes("bank transfer") || m.includes("deposit slip") || m.includes("wire") || m.includes("card")) {
      return "bank";
    }
    if (m.includes("bank") && !m.includes("cash")) {
      return "bank";
    }
    return "cash";
  }

  const isToday = (d?: Date | string | null) => {
    if (!d) return false;
    const date = new Date(d);
    return date >= startOfToday && date <= endOfToday;
  };

  const isCollectedByMe = (p: any) => {
    const myName = (session.user.name || "").toLowerCase().trim();
    const coll = (p.collector || "").toLowerCase().trim();
    if (coll && (coll.includes(myName) || myName.includes(coll))) return true;
    return p.receipts?.some((r: any) => {
      const iss = (r.issuedBy || "").toLowerCase().trim();
      return iss && (iss.includes(myName) || myName.includes(iss));
    });
  };

  const myPayments = payments.filter((p: any) => isCollectedByMe(p));
  const myTodayPayments = myPayments.filter((p: any) => isToday(p.collectedAt || p.createdAt));

  let cashToday = 0;
  let bankToday = 0;
  let mfsToday = 0;
  for (const p of myTodayPayments) {
    const amt = Number(p.amount) || 0;
    const cat = categorizePaymentMethod(p.method);
    if (cat === "cash") cashToday += amt;
    else if (cat === "bank") bankToday += amt;
    else if (cat === "mfs") mfsToday += amt;
  }
  const totalToday = cashToday + bankToday + mfsToday;

  const todayReceipts = myTodayPayments.map((p: any) => {
    const candidateName = p.file?.candidate?.fullName ?? p.candidate?.fullName ?? "Direct Candidate";
    const candidateNo = p.file?.candidate?.candidateNo ?? p.candidate?.candidateNo ?? "CAN-N/A";
    const passportNo = p.file?.passport?.passportNumber ?? p.file?.candidate?.passportNo ?? "—";
    const receiptNo = p.receipts?.[0]?.receiptNo ?? p.paymentNo;
    const rawCountry = p.file?.country ?? "Saudi Arabia";
    const d = new Date(p.collectedAt || p.createdAt);
    const time = new Intl.DateTimeFormat("en-US", { hour: "2-digit", minute: "2-digit", hour12: true }).format(d);
    const date = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric" }).format(d);

    return {
      id: p.id,
      receiptNo,
      paymentNo: p.paymentNo,
      candidateName,
      candidateNo,
      passportNo,
      country: rawCountry,
      type: p.type || "Candidate Deposit",
      method: p.method || "Cash at Office",
      category: categorizePaymentMethod(p.method),
      amount: Number(p.amount) || 0,
      time,
      date,
      issuedBy: p.receipts?.[0]?.issuedBy ?? p.collector ?? session.user.name,
    };
  });

  const dateString = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric" }).format(new Date());
  const timeString = new Intl.DateTimeFormat("en-US", { hour: "2-digit", minute: "2-digit", hour12: true }).format(new Date());

  const shiftCloseInfo = {
    cashierName: session.user.name,
    cashierRole: session.user.role?.name || "Accounts & Cashier",
    officeName: session.user.office?.name || "Dhaka Head Office",
    dateString,
    timeString,
    cashInDrawer: cashToday,
    bankTransfers: bankToday,
    mfsTransfers: mfsToday,
    grandTotal: totalToday,
    receiptsCount: todayReceipts.length,
    receipts: todayReceipts,
  };

  // Open Counter Candidate Files (available to any cashier without designated billing officer)
  const counterCandidateFiles = processingFiles.map((file) => {
    const rawCountry = file.country || "";
    const isDubai = /dubai|uae|emirates/i.test(rawCountry);
    const isSaudi = /saudi|ksa/i.test(rawCountry);
    const normalizedCountry = isSaudi ? "Saudi Arabia" : isDubai ? "Dubai" : "Other Country";
    const rawGross = (file as any).contractPackage !== null && (file as any).contractPackage !== undefined
      ? Number((file as any).contractPackage)
      : (defaultPackagePrice(rawCountry, file.profession || file.candidate?.profession));
    const rawDisc = Number((file as any).discount || 0);
    const packageCost = Math.max(0, rawGross - rawDisc);
    const paid = file.payments
      .filter((p) => !p.status || ["PAID", "CONFIRMED", "COMPLETED", "PARTIAL"].includes(p.status))
      .reduce((sum, p) => sum + Number(p.amount), 0);
    const dueAmount = Math.max(0, packageCost - paid);
    const latestPayment = file.payments[0];

    return {
      id: file.id,
      candidateId: file.candidateId,
      candidateNo: file.candidate.candidateNo,
      fullName: file.candidate.fullName,
      phone: file.candidate.phone,
      passport: file.passport?.passportNumber ?? file.candidate.passportNo ?? "—",
      country: normalizedCountry,
      currentStage: file.currentStage,
      packageCost,
      paid,
      dueAmount,
      paymentStatus: paid >= packageCost ? "PAID" : paid > 0 ? "PARTIAL" : "PENDING",
      lastPaymentAt: latestPayment?.collectedAt ? latestPayment.collectedAt.toISOString() : null,
    };
  });

  const accountantTotalPackage = counterCandidateFiles.reduce((sum, c) => sum + c.packageCost, 0);
  const accountantTotalCollected = myPayments.reduce((sum: number, p: any) => sum + Number(p.amount), 0);
  const accountantTotalDue = counterCandidateFiles.reduce((sum, c) => sum + c.dueAmount, 0);

  // Super Admin Breakdown: Managers & Accountants
  const managers = staffUsers
    .filter((u) => toAppRole(u.role?.name) === "PROCESSING_OFFICER")
    .map((m) => {
      const mFiles = processingFiles.filter((f) => f.assignedToId === m.id);
      let totalPackage = 0;
      let totalCollected = 0;

      mFiles.forEach((f) => {
        const isDubai = /dubai|uae|emirates/i.test(f.country || "");
        const rawGross = (f as any).contractPackage !== null && (f as any).contractPackage !== undefined
          ? Number((f as any).contractPackage)
          : (defaultPackagePrice(f.country || "", f.profession || f.candidate?.profession));
        const rawDisc = Number((f as any).discount || 0);
        const pkg = Math.max(0, rawGross - rawDisc);
        totalPackage += pkg;

        const paid = f.payments
          .filter((p) => !p.status || ["PAID", "CONFIRMED", "COMPLETED", "PARTIAL"].includes(p.status))
          .reduce((sum, p) => sum + Number(p.amount), 0);
        totalCollected += paid;
      });

      const totalDue = Math.max(0, totalPackage - totalCollected);
      const collectionRate = totalPackage > 0 ? Math.round((totalCollected / totalPackage) * 100) : 0;

      return {
        id: m.id,
        name: m.name,
        assignedFilesCount: mFiles.length,
        medicalCount: mFiles.filter((f) => (f.currentStage || "").toLowerCase().includes("medical")).length,
        visaCount: mFiles.filter((f) => (f.currentStage || "").toLowerCase().includes("visa") || (f.currentStage || "").toLowerCase().includes("mofa")).length,
        flightCount: mFiles.filter((f) => (f.currentStage || "").toLowerCase().includes("flight") || f.status === "COMPLETED").length,
        totalPackage,
        totalCollected,
        totalDue,
        collectionRate,
      };
    });

  const accountants = staffUsers
    .filter((u) => toAppRole(u.role?.name) === "ACCOUNTS")
    .map((a) => {
      const aName = (a.name || "").toLowerCase().trim();
      const aPayments = payments.filter((p: any) => {
        const coll = (p.collector || "").toLowerCase().trim();
        if (coll && (coll.includes(aName) || aName.includes(coll))) return true;
        return p.receipts?.some((r: any) => {
          const iss = (r.issuedBy || "").toLowerCase().trim();
          return iss && (iss.includes(aName) || aName.includes(iss));
        });
      });

      const aTodayPayments = aPayments.filter((p: any) => isToday(p.collectedAt || p.createdAt));
      let aTodayCash = 0;
      let aTodayBank = 0;
      let aTodayMfs = 0;
      for (const p of aTodayPayments) {
        const amt = Number(p.amount) || 0;
        const cat = categorizePaymentMethod(p.method);
        if (cat === "cash") aTodayCash += amt;
        else if (cat === "bank") aTodayBank += amt;
        else if (cat === "mfs") aTodayMfs += amt;
      }
      const aTodayTotal = aTodayCash + aTodayBank + aTodayMfs;

      const distinctFiles = new Set(aPayments.map((p: any) => p.fileId || p.candidateId).filter(Boolean));
      const filesHandledCount = distinctFiles.size;
      const totalCollected = aPayments.reduce((sum: number, p: any) => sum + Number(p.amount), 0);

      let totalPackage = 0;
      for (const fileId of distinctFiles) {
        const f = processingFiles.find((pf) => pf.id === fileId || pf.candidateId === fileId);
        if (f) {
          const isDubai = /dubai|uae|emirates/i.test(f.country || "");
          const rawGross = (f as any).contractPackage !== null && (f as any).contractPackage !== undefined
            ? Number((f as any).contractPackage)
            : (defaultPackagePrice(f.country || "", f.profession || f.candidate?.profession));
          const rawDisc = Number((f as any).discount || 0);
          totalPackage += Math.max(0, rawGross - rawDisc);
        }
      }
      if (totalPackage === 0 && totalCollected > 0) {
        totalPackage = Math.round(totalCollected / 0.8);
      }

      const totalDue = Math.max(0, totalPackage - totalCollected);
      const collectionRate = totalPackage > 0
        ? Math.min(100, Math.round((totalCollected / totalPackage) * 100))
        : (totalCollected > 0 ? 85 : 0);

      return {
        id: a.id,
        name: a.name,
        email: a.email,
        filesHandledCount,
        todayCollected: aTodayTotal,
        todayCash: aTodayCash,
        todayBank: aTodayBank,
        todayMfs: aTodayMfs,
        totalPackage,
        totalCollected,
        totalDue,
        collectionRate,
      };
    });

  // Super Admin: Recruiting Agents & Channel Partners Performance
  const matchedAgentFileIds = new Set<string>();

  const agentsBreakdown = allAgents.map((ag) => {
    const agNameLower = (ag.name || "").toLowerCase().trim();
    const agCodeLower = (ag.code || "").toLowerCase().trim();

    const matchedFiles = processingFiles.filter((f) => {
      const rawAgent = (f.agent || f.candidate?.source || "").toLowerCase().trim();
      if (!rawAgent) return false;
      return (
        rawAgent.includes(agNameLower) ||
        agNameLower.includes(rawAgent) ||
        rawAgent.includes(agCodeLower) ||
        agCodeLower.includes(rawAgent)
      );
    });

    matchedFiles.forEach((f) => matchedAgentFileIds.add(f.id));

    let totalPackage = 0;
    let totalCollected = 0;
    const countryCounts: Record<string, number> = {};

    matchedFiles.forEach((f) => {
      const cName = f.country || "Saudi Arabia";
      countryCounts[cName] = (countryCounts[cName] || 0) + 1;

      const isDubai = /dubai|uae|emirates/i.test(f.country || "");
      const rawGross = (f as any).contractPackage !== null && (f as any).contractPackage !== undefined
        ? Number((f as any).contractPackage)
        : (defaultPackagePrice(f.country || "", f.profession || f.candidate?.profession));
      const rawDisc = Number((f as any).discount || 0);
      const pkg = Math.max(0, rawGross - rawDisc);
      totalPackage += pkg;

      const paid = f.payments
        .filter((p) => !p.status || ["PAID", "CONFIRMED", "COMPLETED", "PARTIAL"].includes(p.status))
        .reduce((sum, p) => sum + Number(p.amount), 0);
      totalCollected += paid;
    });

    const totalDue = Math.max(0, totalPackage - totalCollected);
    const recoveryRate = totalPackage > 0 ? Math.round((totalCollected / totalPackage) * 100) : 0;
    const topCountry = Object.entries(countryCounts).sort((a, b) => b[1] - a[1])[0]?.[0] || null;

    return {
      id: ag.id,
      name: ag.name,
      code: ag.code,
      phone: ag.phone,
      email: ag.email,
      status: ag.status || "Active",
      filesCount: matchedFiles.length,
      totalPackage,
      totalCollected,
      totalDue,
      recoveryRate,
      topCountry,
    };
  });

  const directFiles = processingFiles.filter((f) => !matchedAgentFileIds.has(f.id));
  if (directFiles.length > 0) {
    let dPackage = 0;
    let dCollected = 0;
    directFiles.forEach((f) => {
      const isDubai = /dubai|uae|emirates/i.test(f.country || "");
      const rawGross = (f as any).contractPackage !== null && (f as any).contractPackage !== undefined
        ? Number((f as any).contractPackage)
        : (defaultPackagePrice(f.country || "", f.profession || f.candidate?.profession));
      const rawDisc = Number((f as any).discount || 0);
      const pkg = Math.max(0, rawGross - rawDisc);
      dPackage += pkg;

      const paid = f.payments
        .filter((p) => !p.status || ["PAID", "CONFIRMED", "COMPLETED", "PARTIAL"].includes(p.status))
        .reduce((sum, p) => sum + Number(p.amount), 0);
      dCollected += paid;
    });

    agentsBreakdown.push({
      id: "direct-office",
      name: "Direct Walk-in / Direct Office",
      code: "DIRECT",
      phone: (session.user as any).phone || "01711000001",
      email: (await loadGeneralSettings()).companyEmail,
      status: "Active",
      filesCount: directFiles.length,
      totalPackage: dPackage,
      totalCollected: dCollected,
      totalDue: Math.max(0, dPackage - dCollected),
      recoveryRate: dPackage > 0 ? Math.round((dCollected / dPackage) * 100) : 0,
      topCountry: "Various",
    });
  }

  agentsBreakdown.sort((a, b) => b.filesCount - a.filesCount);

  // Processing Portfolio specifically for Processing Manager / Officer
  const agentsLookup = new Map<string, { id: string; name: string; code: string; phone?: string | null }>();
  for (const ag of allAgents) {
    if (ag.id) agentsLookup.set(ag.id.toLowerCase().trim(), ag);
    if (ag.name) agentsLookup.set(ag.name.toLowerCase().trim(), ag);
    if (ag.code) agentsLookup.set(ag.code.toLowerCase().trim(), ag);
  }

  const allProcessingCandidates: ProcessingCandidateItem[] = processingFiles.map((file) => {
    const rawCountry = file.country || "";
    const isDubai = /dubai|uae|emirates/i.test(rawCountry);
    const isSaudi = /saudi|ksa/i.test(rawCountry);
    const normalizedCountry = isSaudi ? "Saudi Arabia" : isDubai ? "Dubai" : (rawCountry || "Other Country");

    const rawGross = (file as any).contractPackage !== null && (file as any).contractPackage !== undefined
      ? Number((file as any).contractPackage)
      : (defaultPackagePrice(rawCountry, file.profession || file.candidate?.profession));
    const rawDisc = Number((file as any).discount || 0);
    const packageCost = Math.max(0, rawGross - rawDisc);

    const paid = file.payments
      .filter((p) => !p.status || ["PAID", "CONFIRMED", "COMPLETED", "PARTIAL"].includes(p.status))
      .reduce((sum, p) => sum + Number(p.amount), 0);

    const dueAmount = Math.max(0, packageCost - paid);
    const advanceAmount = Math.max(0, paid - packageCost);

    const companyName = file.company || file.companyRecord?.name || file.manpower?.[0]?.company || "Direct Office";
    const professionName = file.profession || file.visas?.[0]?.profession || file.candidate?.profession || file.manpower?.[0]?.profession || "General Trade";

    const rawAgent = (file.agent || file.candidate?.source || "Direct Office").trim();
    const matchedAgent = agentsLookup.get(rawAgent.toLowerCase());
    const agentName = matchedAgent ? matchedAgent.name : (/direct/i.test(rawAgent) ? "Direct Office" : rawAgent);
    const agentCode = matchedAgent ? matchedAgent.code : (/direct/i.test(rawAgent) ? "Direct" : null);
    const agentPhone = matchedAgent?.phone || null;

    const pendingTransfer = (file.id && pendingTransfersMap.byFileId.get(file.id)) ||
      (file.candidateId && pendingTransfersMap.byCandidateId.get(file.candidateId)) ||
      null;

    const isPendingOutgoing = Boolean(
      pendingTransfer && pendingTransfer.status === "PENDING" && pendingTransfer.senderId === session.userId
    );
    const isPendingIncoming = Boolean(
      pendingTransfer && pendingTransfer.status === "PENDING" && pendingTransfer.recipientId === session.userId
    );

    const isMy = file.assignedToId === session.userId;

    let deskCategory: "my" | "incoming" | "outgoing" | "pool" = "pool";
    if (isPendingIncoming) deskCategory = "incoming";
    else if (isPendingOutgoing) deskCategory = "outgoing";
    else if (isMy) deskCategory = "my";

    const passportNumber = file.passport?.passportNumber || file.candidate.passportNo || "";
    const passportStatus = file.passport?.verificationStatus || (passportNumber ? "In Office" : "Missing");

    return {
      id: file.id,
      fileNo: file.fileNo,
      candidateId: file.candidateId,
      candidateNo: file.candidate.candidateNo,
      fullName: file.candidate.fullName,
      phone: file.candidate.phone,
      photo: (file.candidate as any).photo || null,
      passportNo: passportNumber,
      passportExpiry: file.passport?.expiryDate ? file.passport.expiryDate.toISOString().split("T")[0] : null,
      passportStatus,
      country: normalizedCountry,
      profession: professionName,
      company: companyName,
      agentName,
      agentCode,
      agentPhone,
      currentStage: file.currentStage,
      status: file.status,
      paid,
      packageCost,
      dueAmount,
      advanceAmount,
      updatedAt: file.updatedAt.toISOString(),
      openedAt: file.openedAt ? file.openedAt.toISOString() : undefined,
      assignedOfficerName: file.assignedTo?.name || null,
      assignedOfficerId: file.assignedToId,
      medicalResult: file.medical?.[0]?.result || null,
      medicalCenter: file.medical?.[0]?.center || null,
      mofaNumber: file.mofa?.[0]?.mofaNumber || null,
      mofaStatus: file.mofa?.[0]?.status || null,
      visaNumber: file.visas?.[0]?.visaNumber || null,
      visaStatus: file.visas?.[0]?.status || null,
      manpowerStatus: file.manpower?.[0]?.status || null,
      policeStatus: file.police?.[0]?.status || file.police?.[0]?.result || null,
      takamulStatus: file.takamul?.[0]?.status || null,
      isPendingIncoming,
      isPendingOutgoing,
      transferId: pendingTransfer?.id || null,
      transferSenderName: pendingTransfer?.senderName || null,
      transferRecipientName: pendingTransfer?.recipientName || null,
      transferReason: pendingTransfer?.reason || null,
      deskCategory,
    };
  });

  const myProcessingCandidates = allProcessingCandidates.filter((c) => c.assignedOfficerId === session.userId && !c.isPendingIncoming);
  const incomingProcessingCandidates = allProcessingCandidates.filter((c) => c.isPendingIncoming);
  const outgoingProcessingCandidates = allProcessingCandidates.filter((c) => c.isPendingOutgoing);
  const poolProcessingCandidates = allProcessingCandidates.filter((c) => !c.assignedOfficerId);

  const processingMetrics = {
    totalMyCandidates: myProcessingCandidates.length,
    passportCount: myProcessingCandidates.filter((c) => (c.currentStage || "").toLowerCase().includes("passport")).length,
    medicalCount: myProcessingCandidates.filter((c) => (c.currentStage || "").toLowerCase().includes("medical")).length,
    mofaCount: myProcessingCandidates.filter((c) => (c.currentStage || "").toLowerCase().includes("mofa") || (c.currentStage || "").toLowerCase().includes("takamul") || (c.currentStage || "").toLowerCase().includes("bio")).length,
    policeCount: myProcessingCandidates.filter((c) => (c.currentStage || "").toLowerCase().includes("police")).length,
    visaCount: myProcessingCandidates.filter((c) => (c.currentStage || "").toLowerCase().includes("visa") || (c.currentStage || "").toLowerCase().includes("offer")).length,
    manpowerCount: myProcessingCandidates.filter((c) => (c.currentStage || "").toLowerCase().includes("manpower") || (c.currentStage || "").toLowerCase().includes("bmet")).length,
    flightCount: myProcessingCandidates.filter((c) => (c.currentStage || "").toLowerCase().includes("flight") || (c.currentStage || "").toLowerCase().includes("ticket") || (c.currentStage || "").toLowerCase().includes("departure")).length,
    completedCount: myProcessingCandidates.filter((c) => c.status === "COMPLETED").length,
    incomingTransfersCount: incomingProcessingCandidates.length,
    outgoingTransfersCount: outgoingProcessingCandidates.length,
    poolCount: poolProcessingCandidates.length,
  };

  const saudiFiles = myProcessingCandidates.filter((c) => /saudi|ksa/i.test(c.country));
  const dubaiFiles = myProcessingCandidates.filter((c) => /dubai|uae|emirates/i.test(c.country));
  const otherFiles = myProcessingCandidates.filter((c) => !/saudi|ksa|dubai|uae|emirates/i.test(c.country));

  const processingCountryBreakdown = {
    saudi: {
      total: saudiFiles.length,
      medical: saudiFiles.filter((c) => (c.currentStage || "").toLowerCase().includes("medical")).length,
      visa: saudiFiles.filter((c) => (c.currentStage || "").toLowerCase().includes("visa") || (c.currentStage || "").toLowerCase().includes("mofa")).length,
      flight: saudiFiles.filter((c) => (c.currentStage || "").toLowerCase().includes("flight") || c.status === "COMPLETED").length,
    },
    dubai: {
      total: dubaiFiles.length,
      medical: dubaiFiles.filter((c) => (c.currentStage || "").toLowerCase().includes("medical")).length,
      visa: dubaiFiles.filter((c) => (c.currentStage || "").toLowerCase().includes("visa") || (c.currentStage || "").toLowerCase().includes("offer")).length,
      flight: dubaiFiles.filter((c) => (c.currentStage || "").toLowerCase().includes("flight") || c.status === "COMPLETED").length,
    },
    other: {
      total: otherFiles.length,
      medical: otherFiles.filter((c) => (c.currentStage || "").toLowerCase().includes("medical")).length,
      visa: otherFiles.filter((c) => (c.currentStage || "").toLowerCase().includes("visa")).length,
      flight: otherFiles.filter((c) => (c.currentStage || "").toLowerCase().includes("flight") || c.status === "COMPLETED").length,
    },
  };

  // Dynamically compute country cards for all countries the officer has candidates in
  const uniqueCountries = [...new Set(myProcessingCandidates.map((c) => c.country).filter(Boolean))];
  const processingCountryCards: any[] = uniqueCountries.map((cName) => {
    const cCandidates = myProcessingCandidates.filter((c) => c.country.toLowerCase() === cName.toLowerCase());
    const totalPackage = cCandidates.reduce((sum, c) => sum + c.packageCost, 0);
    const totalPaid = cCandidates.reduce((sum, c) => sum + c.paid, 0);
    const totalDue = Math.max(0, totalPackage - totalPaid);

    const agentMap = new Map<string, { name: string; code?: string; candidateCount: number; paid: number; due: number }>();
    cCandidates.forEach((c) => {
      const aName = c.agentName || "Direct Office";
      const existing = agentMap.get(aName) || {
        name: aName,
        code: c.agentCode || undefined,
        candidateCount: 0,
        paid: 0,
        due: 0,
      };
      existing.candidateCount += 1;
      existing.paid += c.paid;
      existing.due += c.dueAmount;
      agentMap.set(aName, existing);
    });

    const isSaudi = /saudi|ksa/i.test(cName);
    const isDubai = /dubai|uae|emirates/i.test(cName);
    const flag = isSaudi ? "🇸🇦" : isDubai ? "🇦🇪" : /oman/i.test(cName) ? "🇴🇲" : /qatar/i.test(cName) ? "🇶🇦" : "🌍";

    return {
      countryName: cName,
      countryCode: isSaudi ? "SA" : isDubai ? "AE" : cName.slice(0, 2).toUpperCase(),
      countryFlag: flag,
      totalCandidates: cCandidates.length,
      totalPackage,
      totalPaid,
      totalDue,
      agents: Array.from(agentMap.values()),
      stages: {
        passport: cCandidates.filter((c) => (c.currentStage || "").toLowerCase().includes("passport")).length,
        medical: cCandidates.filter((c) => (c.currentStage || "").toLowerCase().includes("medical")).length,
        mofa: cCandidates.filter((c) => (c.currentStage || "").toLowerCase().includes("mofa") || (c.currentStage || "").toLowerCase().includes("takamul") || (c.currentStage || "").toLowerCase().includes("bio")).length,
        visa: cCandidates.filter((c) => (c.currentStage || "").toLowerCase().includes("visa") || (c.currentStage || "").toLowerCase().includes("offer")).length,
        manpower: cCandidates.filter((c) => (c.currentStage || "").toLowerCase().includes("manpower") || (c.currentStage || "").toLowerCase().includes("bmet")).length,
        flight: cCandidates.filter((c) => (c.currentStage || "").toLowerCase().includes("flight") || c.status === "COMPLETED").length,
      },
    };
  });

  const staffOfficers = staffUsers
    .filter((u) => u.id !== session.userId && !(u.role?.name || "").toLowerCase().includes("account"))
    .map((u) => ({
      id: u.id,
      name: u.name,
      roleName: u.role?.name || "Processing Officer",
    }));

  const myTotalPaid = myProcessingCandidates.reduce((sum, c) => sum + c.paid, 0);
  const myTotalPackage = myProcessingCandidates.reduce((sum, c) => sum + c.packageCost, 0);
  const myTotalDue = Math.max(0, myTotalPackage - myTotalPaid);

  const processingPortfolio: any = {
    myCandidates: myProcessingCandidates,
    incomingTransfers: incomingProcessingCandidates,
    outgoingTransfers: outgoingProcessingCandidates,
    poolCandidates: poolProcessingCandidates,
    countryCards: processingCountryCards,
    staffOfficers,
    metrics: processingMetrics,
    countryBreakdown: processingCountryBreakdown,
  };

  const displayProcessingFiles = activeProcessingFiles;

  // Super Admin analytics: candidates per agent, and 14-day candidate / payment intake.
  const adminInsights = isSuperAdmin
    ? (() => {
        const agentMap = new Map<string, number>();
        for (const file of processingFiles) {
          const rawAgent = (file.agent || file.candidate?.source || "Direct Office").trim();
          const matched = agentsLookup.get(rawAgent.toLowerCase());
          const name = matched ? matched.name : /direct/i.test(rawAgent) ? "Direct Office" : rawAgent;
          agentMap.set(name, (agentMap.get(name) ?? 0) + 1);
        }
        const from = new Date(startOfToday);
        from.setDate(from.getDate() - 13);
        const days = Array.from({ length: 14 }, (_, index) => {
          const day = new Date(from);
          day.setDate(from.getDate() + index);
          return { key: day.toDateString(), label: day.toLocaleDateString("en-GB", { day: "2-digit", month: "short" }), candidates: 0, payments: 0, paymentCount: 0 };
        });
        for (const file of processingFiles) {
          const slot = days.find((day) => day.key === new Date(file.openedAt ?? file.createdAt).toDateString());
          if (slot) slot.candidates++;
        }
        for (const payment of payments) {
          if (payment.status && !["PAID", "CONFIRMED", "COMPLETED", "PARTIAL"].includes(payment.status)) continue;
          const slot = days.find((day) => day.key === new Date(payment.collectedAt ?? payment.createdAt).toDateString());
          if (slot) {
            slot.payments += Number(payment.amount);
            slot.paymentCount++;
          }
        }
        return {
          agentCandidateCounts: [...agentMap.entries()].map(([name, count]) => ({ name, count })).sort((x, y) => y.count - x.count || x.name.localeCompare(y.name)),
          dailyIntake: days.map(({ label, candidates, payments: amount, paymentCount }) => ({ label, candidates, payments: amount, paymentCount })),
        };
      })()
    : undefined;

  const data: DashboardData = {
    userName: session.user.name,
    officeName: session.user.office?.name ?? "Dhaka Head Office",
    userRole: roleName,
    isAccountant,
    isProcessingManager,
    isSuperAdmin,
    isFrontDesk,
    frontDeskInsights,
    adminInsights,
    metrics: {
      totalLeads: isProcessingManager ? myProcessingCandidates.length : totalLeads,
      totalFiles: isProcessingManager ? myProcessingCandidates.length : processingFiles.length,
      dueToday: isProcessingManager ? 0 : dueToday,
      overdue: isProcessingManager ? 0 : overdue,
      scheduledInterviews: isProcessingManager ? 0 : scheduledInterviewsCount,
      converted,
      totalCollected: isProcessingManager ? myTotalPaid : isAccountant ? accountantTotalCollected : totalCollected,
      totalDue: isProcessingManager ? myTotalDue : isAccountant ? accountantTotalDue : totalDue,
      totalAdvance,
      visasProcessing: isProcessingManager ? processingMetrics.visaCount : visasProcessing,
      manpowerCompleted: isProcessingManager ? processingMetrics.manpowerCount : manpowerCompleted,
      flightsReady: isProcessingManager ? processingMetrics.flightCount : flightsReady,
      unassignedPoolCount: poolProcessingCandidates.length,
      incomingTransfersCount: transferTelemetry.incomingCount,
      outgoingTransfersCount: transferTelemetry.outgoingCount,
      transferredToMeCount: incomingProcessingCandidates.length,
    },
    stageCounts,
    workCategoryCounts,
    countryBreakdown,
    activeCountries: activeCountryCards,
    recentCalls: isProcessingManager ? [] : recentCalls.map((c) => ({
      id: c.id,
      leadNo: c.leadNo,
      fullName: c.fullName,
      phone: c.phone,
      country: c.country ?? "—",
      workCategory: c.workCategory ?? "—",
      priority: c.priority,
      status: c.status,
      followUpAt: c.followUpAt ? c.followUpAt.toISOString() : null,
      createdAt: c.createdAt.toISOString(),
    })),
    activeProcessingFiles: isProcessingManager ? displayProcessingFiles : displayProcessingFiles.slice(0, 12),
    upcomingInterviews: isProcessingManager ? [] : upcomingInterviews,
    accountantPortfolio: {
      todaySummary: {
        cashToday,
        bankToday,
        mfsToday,
        totalToday,
        receiptsCountToday: todayReceipts.length,
        todayReceipts,
      },
      shiftCloseInfo,
      assignedCandidatesCount: counterCandidateFiles.length,
      counterCandidatesCount: counterCandidateFiles.length,
      totalPackageValue: accountantTotalPackage,
      totalCollected: accountantTotalCollected,
      totalDue: accountantTotalDue,
      candidates: counterCandidateFiles,
    },
    superAdminBreakdown: {
      managers,
      accountants,
      agents: agentsBreakdown,
    },
    processingPortfolio: isProcessingManager ? processingPortfolio : undefined,
  };

  return <Dashboard data={data} />;
}

export default async function Page() {
  return <DashboardDataLoader sessionPromise={getSession()} />;
}
