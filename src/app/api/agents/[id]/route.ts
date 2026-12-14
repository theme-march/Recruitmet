import { ledgerTotals, roundMoney } from "@/lib/payment-calculations";
import { recordDeposit, resolvePaymentFile } from "@/features/payments/service";
import { placeException, releaseFileHold } from "@/features/exceptions/service";
import { withApiAccess, agentReferralWhere } from "@/lib/api-access";
export const GET = withApiAccess("agents/[id]", GETHandler);
export const POST = withApiAccess("agents/[id]", PATCHHandler);
export const PATCH = withApiAccess("agents/[id]", PATCHHandler);
export const DELETE = withApiAccess("agents/[id]", DELETEHandler);
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { loadCollectorResolver } from "@/lib/collectors-server";
import { agentLoginDomain } from "@/lib/agent-login-domain";
import { can, requireSuperAdmin } from "@/lib/authorization";
import { isAgentAssignedToOfficer } from "@/server/data/agents";
import { AppError, errorResponse } from "@/lib/errors";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import bcrypt from "bcryptjs";
import { privateStorage } from "@/server/storage";
import { assertPortalEmailAvailable } from "@/lib/agent-portal-account";
import { toAppRole } from "@/lib/roles";
import { generateStrongPassword, uniqueSuffix, withUniqueRetry } from "@/lib/id-generator";

const updateAgentSchema = z.object({
  action: z.string().optional(),
  name: z.string().min(2).optional(),
  contactPerson: z.string().nullable().optional(),
  phone: z.string().min(6).optional(),
  email: z.string().email().nullable().optional().or(z.literal("")),
  address: z.string().nullable().optional(),
  country: z.string().nullable().optional(),
  status: z.enum(["Active", "Inactive", "Blocked"]).optional(),
  agreementKey: z.string().nullable().optional(),
  enablePortalLogin: z.boolean().optional(),
  portalEmail: z.string().email().nullable().optional().or(z.literal("")),
  portalPassword: z.string().min(10, "Portal password must be at least 10 characters").optional().or(z.literal("")),
  candidateId: z.string().optional(),
  fileId: z.string().optional(),
  title: z.string().optional(),
  description: z.string().optional(),
  price: z.union([z.number(), z.string()]).optional(),
  noteId: z.string().optional(),
  docId: z.string().optional(),
  docName: z.string().optional(),
  docType: z.string().optional(),
  docSize: z.string().optional(),
  fileData: z.string().optional(),
  payoutAmount: z.number().optional(),
  payoutNote: z.string().optional(),
  payoutMethod: z.string().optional(),
  // Interview Action Fields
  interviewId: z.string().optional(),
  interviewStatus: z.string().optional(),
  result: z.string().optional(),
  rating: z.union([z.number(), z.string()]).optional(),
  notes: z.string().optional(),
  // Candidate Payment Action Fields
  amount: z.union([z.number(), z.string()]).optional(),
  paymentType: z.string().optional(),
  paymentMethod: z.string().optional(),
  method: z.string().optional(),
  reference: z.string().optional(),
  collectedAt: z.string().optional(),
  paymentNote: z.string().optional(),
  documentUrl: z.string().optional(),
  fileName: z.string().optional(),
  // Hold / Exception Action Fields
  reason: z.string().optional(),
  note: z.string().optional(),
  expectedRelease: z.string().optional(),
  // Candidate Submission Fields
  fullName: z.string().optional(),
  passportNumber: z.string().optional(),
  passportNo: z.string().optional(),
  profession: z.string().optional(),
  gender: z.string().optional(),
  targetCountry: z.string().optional(),
});

async function GETHandler(_: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await getSession();
    if (!session) throw new AppError("UNAUTHORIZED", "Sign in is required.", 401);

    const { id } = await params;

    let agent = await prisma.agent.findUnique({
      where: { id },
    });

    if (!agent) {
      agent = await prisma.agent.findFirst({
        where: { code: id },
      });
    }

    if (!agent) {
      const decoded = decodeURIComponent(id).trim();
      agent = await prisma.agent.findFirst({ where: { code: decoded } });
      if (!agent) {
        // Names are not unique: only resolve by name when it identifies exactly one agent.
        const byName = await prisma.agent.findMany({ where: { name: decoded }, take: 2 });
        if (byName.length === 1) agent = byName[0];
      }
    }

    if (!agent) {
      throw new AppError("NOT_FOUND", "Agent partner not found.", 404);
    }

    const roleName = session.user.role?.name || "";
    const appRole = toAppRole(roleName);
    const isSuperAdmin = appRole === "SUPER_ADMIN";
    const isAccountant = appRole === "ACCOUNTS";
    const isProcessingOfficer = appRole === "PROCESSING_OFFICER";

    if (isProcessingOfficer) {
      const isAllowed = await isAgentAssignedToOfficer(session.userId, agent.id);
      if (!isAllowed) {
        const canRead = await can(session, "agents", "read");
        if (!canRead) {
          throw new AppError("FORBIDDEN", "Access Denied: You are not assigned to candidates under this agent.", 403);
        }
      }
    }

    // 1. Fetch files referred by this agent (scoped to officer if Processing Officer)
    const files = await prisma.processingFile.findMany({
      where: {
        ...(isProcessingOfficer
          ? {
              OR: [
                { assignedToId: session.userId },
                { candidate: { assignedToId: session.userId } },
              ],
            }
          : {}),
        AND: [await agentReferralWhere(agent)],
      },
      include: {
        candidate: {
          select: {
            id: true,
            candidateNo: true,
            fullName: true,
            phone: true,
            passportNo: true,
            nationalId: true,
            preferredCountry: true,
            profession: true,
            district: true,
            status: true,
            createdAt: true,
            interviews: {
              include: {
                schedule: true,
              },
              orderBy: { scheduledAt: "desc" },
            },
          },
        },
        passport: { select: { passportNumber: true, expiryDate: true, verificationStatus: true } },
        medical: { select: { result: true, testDate: true, expiryDate: true }, take: 1, orderBy: { createdAt: "desc" } },
        police: { select: { applicationNumber: true, expiryDate: true, status: true }, take: 1, orderBy: { createdAt: "desc" } },
        visas: { select: { visaNumber: true, status: true, expiryDate: true }, take: 1, orderBy: { createdAt: "desc" } },
        manpower: { select: { reference: true, status: true }, take: 1, orderBy: { createdAt: "desc" } },
        flights: { select: { ticketNo: true, flight: { select: { flightNo: true, departureAt: true } } }, take: 1 },
        holds: { where: { type: "Hold", status: "On Hold" }, take: 1, orderBy: { createdAt: "desc" } },
        workflowEvents: { where: { stage: "AGENT_NOTE" }, orderBy: { createdAt: "desc" } },
        payments: {
          select: {
            id: true,
            paymentNo: true,
            currency: true,
            refunds: true,
            amount: true,
            type: true,
            method: true,
            reference: true,
            status: true,
            collector: true,
            collectedAt: true,
            createdAt: true,
          },
          orderBy: { createdAt: "desc" },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    // 2. Fetch all interviews associated with candidates of this agent
    const agentInterviews = await prisma.interview.findMany({
      where: {
        ...(isProcessingOfficer
          ? {
              candidate: {
                OR: [
                  { assignedToId: session.userId },
                  { files: { some: { assignedToId: session.userId } } },
                ],
              },
            }
          : {}),
        AND: [
          {
            OR: [
              { candidate: { source: agent.name } },
              { candidate: { source: agent.code } },
              { candidate: { files: { some: { OR: [{ agent: agent.name }, { agent: agent.code }] } } } },
            ],
          },
        ],
      },
      include: {
        schedule: true,
      },
      orderBy: { scheduledAt: "desc" },
    });

    // 3. Also fetch available candidates (for the "Link Candidate" modal search)
    // Only candidates who are NOT already with this agent, and NOT actively running under another agent
    const availableCandidates = await prisma.candidate.findMany({
      take: 50,
      where: {
        ...(isProcessingOfficer
          ? {
              OR: [
                { assignedToId: session.userId },
                { files: { some: { assignedToId: session.userId } } },
              ],
            }
          : {}),
        NOT: [
          // 1. Exclude candidates already linked to this agent
          { source: agent.name },
          { source: agent.code },
          { files: { some: { OR: [{ agent: agent.name }, { agent: agent.code }] } } },
          // 2. Exclude candidates with an ACTIVE processing file under another agent
          {
            files: {
              some: {
                status: "ACTIVE",
                agent: { not: null },
                NOT: [
                  { agent: "Direct" },
                  { agent: "Direct Office" },
                  { agent: "Direct Walk-in" },
                  { agent: "" },
                  { agent: agent.name },
                  { agent: agent.code },
                ],
              },
            },
          },
          // 3. Exclude candidates whose source is another registered agent
          {
            AND: [
              { source: { not: null } },
              {
                NOT: [
                  { source: "Direct" },
                  { source: "Direct Office" },
                  { source: "Direct Walk-in" },
                  { source: "Website" },
                  { source: "Website Referral" },
                  { source: "Walk-in" },
                  { source: "" },
                  { source: agent.name },
                  { source: agent.code },
                ],
              },
            ],
          },
        ],
      },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        candidateNo: true,
        fullName: true,
        phone: true,
        passportNo: true,
        preferredCountry: true,
        profession: true,
        files: {
          select: {
            id: true,
            fileNo: true,
            country: true,
            currentStage: true,
            agent: true,
          },
          take: 1,
        },
      },
    });

    // 3.5 Fetch any candidates referred by this agent who do not have a processing file yet
    const linkedCandidateIds = new Set(files.map((f) => f.candidateId));
    const extraCandidates = await prisma.candidate.findMany({
      where: {
        ...(isProcessingOfficer
          ? {
              OR: [
                { assignedToId: session.userId },
                { files: { some: { assignedToId: session.userId } } },
              ],
            }
          : {}),
        AND: [
          {
            OR: [
              { source: agent.name },
              { source: agent.code },
            ],
          },
          { id: { notIn: Array.from(linkedCandidateIds) } },
        ],
      },
      include: {
        interviews: {
          include: { schedule: true },
          orderBy: { scheduledAt: "desc" },
        },
      },
    });

    // 4. Calculate Country-wise breakdown & candidate ledger
    const countryPackages = await prisma.countryPackage.findMany({
      include: { country: true },
    }).catch(() => []);
    const countryPriceMap: Record<string, number> = {};
    for (const cp of countryPackages) {
      const cName = cp.country?.name?.toLowerCase();
      if (cName && !countryPriceMap[cName] && cp.price) {
        countryPriceMap[cName] = Number(cp.price);
      }
    }

    const countryMap: Record<
      string,
      {
        country: string;
        candidateCount: number;
        totalPackage: number;
        totalCollected: number;
        totalDue: number;
        totalAdvance: number;
        inProcess: number;
        completed: number;
        onHold: number;
        returned: number;
      }
    > = {};

    let grandTotalCollected = 0;
    let grandTotalPackage = 0;
    let grandTotalDue = 0;
    let grandTotalAdvance = 0;

    const normalizeCountry = (c: string) => /saudi/i.test(c) ? "Saudi Arabia" : /dubai|uae|emirates/i.test(c) ? "Dubai" : c || "Other Country";
    const getPackageCostForCountry = (c: string) => {
      const lower = (c || "").toLowerCase();
      if (countryPriceMap[lower]) return countryPriceMap[lower];
      return 0; // no package defined for this country in Country Setup
    };

    const resolveCollector = await loadCollectorResolver();

    const candidateLedger = files.map((f) => {
      const isHold = f.status === "HOLD";
      const isReturned = f.status === "RETURNED" || f.status === "CANCELLED" || f.status === "REJECTED";
      const isCompleted =
        !isHold &&
        !isReturned &&
        (f.status === "COMPLETED" ||
        f.currentStage === "Flight" ||
        f.flights.length > 0);

      const normCountry = normalizeCountry(f.country || f.candidate.preferredCountry || "Other");
      const defaultCountryPrice = getPackageCostForCountry(normCountry);
      const grossPackage = f.contractPackage !== null && f.contractPackage !== undefined
        ? Number(f.contractPackage)
        : defaultCountryPrice;
      const discount = Number(f.discount || 0);
      const netPackage = Math.max(0, grossPackage - discount);
      const candidatePaid = ledgerTotals(f.payments).netPaid;

      // Financial calculations:
      // If returned/cancelled, contract is terminated and due is 0. Package equals settled paid amount (or 0).
      const candidatePackage = isReturned ? candidatePaid : netPackage;
      const dueAmount = isReturned ? 0 : Math.max(0, candidatePackage - candidatePaid);
      const advanceAmount = Math.max(0, candidatePaid - candidatePackage);

      grandTotalCollected += candidatePaid;
      grandTotalPackage += candidatePackage;
      grandTotalDue += dueAmount;
      grandTotalAdvance += advanceAmount;

      if (!countryMap[normCountry]) {
        countryMap[normCountry] = {
          country: normCountry,
          candidateCount: 0,
          totalPackage: 0,
          totalCollected: 0,
          totalDue: 0,
          totalAdvance: 0,
          inProcess: 0,
          completed: 0,
          onHold: 0,
          returned: 0,
        };
      }

      countryMap[normCountry].candidateCount += 1;
      countryMap[normCountry].totalPackage += candidatePackage;
      countryMap[normCountry].totalCollected += candidatePaid;
      countryMap[normCountry].totalDue += dueAmount;
      countryMap[normCountry].totalAdvance += advanceAmount;

      if (isCompleted) {
        countryMap[normCountry].completed += 1;
      } else if (isHold) {
        countryMap[normCountry].onHold = (countryMap[normCountry].onHold || 0) + 1;
      } else if (isReturned) {
        countryMap[normCountry].returned = (countryMap[normCountry].returned || 0) + 1;
      } else {
        countryMap[normCountry].inProcess += 1;
      }

      const completionStatus = isHold ? "Hold" : isReturned ? "Returned" : isCompleted ? "Completed" : "Incomplete";
      const completionNote = isHold
        ? "⏸️ Placed on Hold"
        : isReturned
        ? "↩️ File Returned / Cancelled"
        : isCompleted
        ? (f.flights.length > 0 ? "✈️ Flight Scheduled / Done" : "✅ Visa Stamped & Approved")
        : `⏳ Stage: ${f.currentStage || "Passport Entry"}`;

      const latestInterview = f.candidate.interviews?.[0];
      const interviewStatus = latestInterview
        ? latestInterview.result === "Scheduled"
          ? "Waiting For Interview"
          : latestInterview.result
        : "Not Scheduled";

      // Evaluate Missing & Completed Documents
      const missingDocs: Array<{
        id: string;
        name: string;
        category: "PASSPORT" | "MEDICAL" | "POLICE" | "NID" | "VISA" | "MANPOWER" | "FLIGHT";
        stage: string;
        severity: "CRITICAL" | "HIGH" | "MEDIUM";
        reason: string;
        actionRequired: string;
      }> = [];

      const completedDocs: Array<{
        name: string;
        category: string;
        value: string;
        status: string;
      }> = [];

      // 1. Passport
      const passportNum = f.passport?.passportNumber || f.candidate.passportNo;
      if (!passportNum || passportNum === "N/A" || passportNum === "—") {
        missingDocs.push({
          id: "passport",
          name: "Original Passport Copy / Scan",
          category: "PASSPORT",
          stage: "Passport Entry",
          severity: "CRITICAL",
          reason: "Passport number or scan copy not entered in file.",
          actionRequired: "Collect original 10-year MRP/E-Passport copy from candidate.",
        });
      } else {
        completedDocs.push({
          name: "Passport",
          category: "PASSPORT",
          value: passportNum,
          status: f.passport?.verificationStatus || "Verified",
        });
      }

      // 2. GAMCA Medical Slip
      const med = f.medical[0];
      const hasMedical = Boolean(med?.result && med.result !== "Pending" && med.result !== "UNFIT");
      if (!hasMedical && f.currentStage !== "Passport Entry" && f.currentStage !== "Passport") {
        missingDocs.push({
          id: "medical",
          name: "GCC GAMCA Medical Fitness Certificate",
          category: "MEDICAL",
          stage: "Medical",
          severity: "CRITICAL",
          reason: med?.result === "Pending" ? "Medical test result still pending." : "GAMCA medical checkup slip/fit result missing.",
          actionRequired: "Ensure candidate completes GAMCA medical at authorized GCC center.",
        });
      } else if (hasMedical) {
        completedDocs.push({
          name: "GAMCA Medical",
          category: "MEDICAL",
          value: `Fit Result (${med?.result || "FIT"})`,
          status: "FIT",
        });
      }

      // 3. Police Clearance (PCC) (Not required for Dubai / UAE employment)
      const isDubaiCountry = /dubai|uae|emirates/i.test(normCountry);
      const pcc = f.police[0];
      const hasPolice = Boolean(pcc?.applicationNumber || pcc?.status === "Clear" || pcc?.status === "Verified");
      const pccNeededStages = ["Police Clearance", "PCC", "Mofa", "Visa Stamping", "Manpower", "Flight"];
      if (!isDubaiCountry && !hasPolice && pccNeededStages.includes(f.currentStage)) {
        missingDocs.push({
          id: "police",
          name: "Police Clearance Certificate (PCC)",
          category: "POLICE",
          stage: "Police Clearance",
          severity: "HIGH",
          reason: "Police verification certificate / MOFA attested PCC missing.",
          actionRequired: "Submit candidate online police verification slip / SP office clearance.",
        });
      } else if (hasPolice) {
        completedDocs.push({
          name: "Police PCC",
          category: "POLICE",
          value: pcc?.applicationNumber || "PCC Verified",
          status: "Clear",
        });
      }

      // 4. National ID Card (NID)
      const nid = f.candidate.nationalId;
      if (!nid) {
        missingDocs.push({
          id: "nid",
          name: "National ID (NID / Smart Card)",
          category: "NID",
          stage: "Registration",
          severity: "MEDIUM",
          reason: "NID / Smart card number not provided during registration.",
          actionRequired: "Collect copy of 10 or 17 digit Bangladesh National ID card.",
        });
      } else {
        completedDocs.push({
          name: "National ID",
          category: "NID",
          value: nid,
          status: "Registered",
        });
      }

      // 5. Visa Stamped Copy
      const visa = f.visas[0];
      const hasVisa = Boolean(visa?.visaNumber && visa.visaNumber !== "Pending");
      const visaNeededStages = ["Mofa", "Visa Stamping", "E-Visa Stamping", "Manpower", "Flight"];
      if (!hasVisa && visaNeededStages.includes(f.currentStage)) {
        missingDocs.push({
          id: "visa",
          name: "Electronic Visa / Stamped Visa Copy",
          category: "VISA",
          stage: "Visa Stamping",
          severity: "HIGH",
          reason: "Embassy Visa Stamping / Dubai E-Visa permit copy not attached.",
          actionRequired: "Upload embassy stamped visa copy or labor entry permit.",
        });
      } else if (hasVisa) {
        completedDocs.push({
          name: "Visa Document",
          category: "VISA",
          value: visa?.visaNumber || "Stamped",
          status: "Stamped",
        });
      }

      // 6. BMET Smart Card
      const manpower = f.manpower?.[0];
      const hasManpower = Boolean(manpower?.reference || manpower?.status === "Issued" || manpower?.status === "Approved");
      if (!hasManpower && (f.currentStage === "Manpower" || f.currentStage === "Flight")) {
        missingDocs.push({
          id: "manpower",
          name: "BMET Manpower Emigration Smart Card",
          category: "MANPOWER",
          stage: "Manpower",
          severity: "HIGH",
          reason: "Bureau of Manpower, Employment and Training smart clearance card missing.",
          actionRequired: "Complete BMET fingerprint briefing and issue smart card.",
        });
      } else if (hasManpower) {
        completedDocs.push({
          name: "BMET Smart Card",
          category: "MANPOWER",
          value: manpower?.reference || "Issued",
          status: "Issued",
        });
      }

      // 7. Flight Ticket
      const flight = f.flights[0];
      const hasFlight = Boolean(flight?.ticketNo || flight?.flight?.flightNo);
      if (!hasFlight && f.currentStage === "Flight") {
        missingDocs.push({
          id: "flight",
          name: "Confirmed Air Flight E-Ticket",
          category: "FLIGHT",
          stage: "Flight",
          severity: "HIGH",
          reason: "Airlines confirmed booking ticket not attached.",
          actionRequired: "Book airline ticket and attach itinerary.",
        });
      } else if (hasFlight) {
        completedDocs.push({
          name: "Flight Ticket",
          category: "FLIGHT",
          value: flight?.ticketNo || flight?.flight?.flightNo || "Confirmed",
          status: "Booked",
        });
      }

      return {
        fileId: f.id,
        fileNo: f.fileNo,
        candidateId: f.candidate.id,
        candidateNo: f.candidate.candidateNo,
        fullName: f.candidate.fullName,
        phone: f.candidate.phone,
        passportNumber: passportNum || "N/A",
        country: normCountry,
        profession: f.profession || f.candidate.profession || "General Worker",
        currentStage: f.currentStage || "Passport",
        status: f.status,
        isCompleted,
        completionStatus,
        completionNote,
        holdReason: f.holds?.[0]?.reason || null,
        holdNote: f.holds?.[0]?.note || null,
        missingDocs,
        missingDocsCount: missingDocs.length,
        completedDocs,
        hasMissingDocs: missingDocs.length > 0,
        documentStatus: missingDocs.length === 0 ? "Complete" : "Incomplete",
        interviewStatus,
        interviewRating: latestInterview?.rating || null,
        interviewDate: latestInterview?.scheduledAt?.toISOString() || null,
        interviewTitle: latestInterview?.schedule?.title || latestInterview?.title || null,
        interviewCompany: latestInterview?.schedule?.company || latestInterview?.company || null,
        passportVerification: f.passport?.verificationStatus || "Pending",
        passportExpiryDate: f.passport?.expiryDate ? f.passport.expiryDate.toISOString() : null,
        medicalResult: f.medical[0]?.result || "Pending",
        medicalExpiryDate: f.medical[0]?.expiryDate ? f.medical[0].expiryDate.toISOString() : null,
        medicalTestDate: f.medical[0]?.testDate ? f.medical[0].testDate.toISOString() : null,
        policeExpiryDate: f.police?.[0]?.expiryDate ? f.police[0].expiryDate.toISOString() : null,
        visaNumber: f.visas[0]?.visaNumber || "Pending",
        visaStatus: f.visas[0]?.status || "Pending",
        visaExpiryDate: f.visas[0]?.expiryDate ? f.visas[0].expiryDate.toISOString() : null,
        flightDate: f.flights[0]?.flight?.departureAt?.toISOString() || null,
        packageCost: candidatePackage,
        totalPackage: candidatePackage,
        grossPackage,
        contractPackage: grossPackage,
        discount,
        totalPaid: candidatePaid,
        dueAmount,
        advanceAmount,
        notes: f.workflowEvents.map((w) => {
          const d = (w.data as Record<string, unknown>) || {};
          return {
            id: w.id,
            title: String(d.title || "Note"),
            description: String(d.description || ""),
            price: Number(d.price) || 0,
            fileName: d.fileName ? String(d.fileName) : null,
            fileSize: d.fileSize ? String(d.fileSize) : null,
            fileData: d.fileData ? String(d.fileData) : null,
            createdBy: w.completedBy || "Admin",
            createdAt: w.createdAt.toISOString(),
          };
        }),
        payments: f.payments.map((p) => ({
          currency: p.currency,
          refunds: p.refunds.map(r => ({ ...r, amount: Number(r.amount) })),
          id: p.id,
          paymentNo: p.paymentNo,
          status: p.status,
          amount: Number(p.amount),
          type: p.type,
          method: p.method || "Cash",
          reference: p.reference || "N/A",
          collector: p.collector || null,
          collectorInfo: resolveCollector(p.collector),
          collectedAt: p.collectedAt ? p.collectedAt.toISOString() : p.createdAt.toISOString(),
          createdAt: p.createdAt.toISOString(),
        })),
        paymentHistory: f.payments.map((p) => ({
          id: p.id,
          paymentNo: p.paymentNo,
          status: p.status,
          amount: Number(p.amount),
          type: p.type,
          method: p.method || "Cash",
          reference: p.reference || "N/A",
          collector: p.collector || null,
          collectorInfo: resolveCollector(p.collector),
          collectedAt: p.collectedAt ? p.collectedAt.toISOString() : p.createdAt.toISOString(),
          createdAt: p.createdAt.toISOString(),
        })),
        createdAt: f.createdAt.toISOString(),
      };
    });

    const extraLedger = extraCandidates.map((c) => {
      const normCountry = normalizeCountry(c.preferredCountry || "Other");
      const candidatePackage = getPackageCostForCountry(normCountry);

      if (!countryMap[normCountry]) {
        countryMap[normCountry] = {
          country: normCountry,
          candidateCount: 0,
          totalPackage: 0,
          totalCollected: 0,
          totalDue: 0,
          totalAdvance: 0,
          inProcess: 0,
          completed: 0,
          onHold: 0,
          returned: 0,
        };
      }
      countryMap[normCountry].candidateCount += 1;
      countryMap[normCountry].totalPackage += candidatePackage;
      countryMap[normCountry].totalDue += candidatePackage;
      countryMap[normCountry].inProcess += 1;
      grandTotalPackage += candidatePackage;
      grandTotalDue += candidatePackage;

      const latestInterview = c.interviews?.[0];
      const interviewStatus = latestInterview
        ? latestInterview.result === "Scheduled"
          ? "Waiting For Interview"
          : latestInterview.result
        : "Not Scheduled";

      return {
        fileId: `cand-${c.id}`,
        fileNo: c.candidateNo,
        candidateId: c.id,
        candidateNo: c.candidateNo,
        fullName: c.fullName,
        phone: c.phone,
        passportNumber: c.passportNo || "N/A",
        country: normCountry,
        profession: c.profession || "General Worker",
        currentStage: "Registration",
        status: c.status,
        isCompleted: false,
        completionStatus: "Incomplete",
        completionNote: "⏳ Registered · File creation pending",
        missingDocs: [],
        missingDocsCount: 0,
        completedDocs: [],
        hasMissingDocs: false,
        documentStatus: "Incomplete",
        interviewStatus,
        interviewRating: latestInterview?.rating || null,
        interviewDate: latestInterview?.scheduledAt?.toISOString() || null,
        interviewTitle: latestInterview?.schedule?.title || latestInterview?.title || null,
        interviewCompany: latestInterview?.schedule?.company || latestInterview?.company || null,
        passportVerification: "Pending",
        passportExpiryDate: null,
        medicalResult: "Pending",
        medicalExpiryDate: null,
        medicalTestDate: null,
        policeExpiryDate: null,
        visaNumber: "Pending",
        visaStatus: "Pending",
        visaExpiryDate: null,
        flightDate: null,
        packageCost: candidatePackage,
        totalPackage: candidatePackage,
        contractPackage: candidatePackage,
        discount: 0,
        totalPaid: 0,
        dueAmount: candidatePackage,
        advanceAmount: 0,
        notes: [],
        payments: [],
        paymentHistory: [],
        createdAt: c.createdAt.toISOString(),
      };
    });

    const fullCandidateLedger = [...candidateLedger, ...extraLedger];
    const countryBreakdown = Object.values(countryMap);

    const totalCandidates = fullCandidateLedger.length;
    const completedCount = fullCandidateLedger.filter((c) => c.isCompleted).length;
    const onHoldCount = fullCandidateLedger.filter((c) => c.status === "HOLD").length;
    const returnedCount = fullCandidateLedger.filter((c) => c.status === "RETURNED" || c.status === "CANCELLED" || c.status === "REJECTED").length;
    const incompleteCount = fullCandidateLedger.filter((c) => !c.isCompleted && c.status !== "HOLD" && c.status !== "RETURNED" && c.status !== "CANCELLED" && c.status !== "REJECTED").length;
    const completionPercentage = totalCandidates > 0 ? Math.round((completedCount / totalCandidates) * 100) : 0;
    const activeDossiers = files.filter((f) => f.status === "ACTIVE").length;
    const completedFlights = files.filter((f) => f.status === "COMPLETED" || f.currentStage === "Flight").length;
    const visaStamped = files.filter((f) => f.visas.length > 0).length;

    // Missing documents metric calculation
    const totalCandidatesWithMissingDocs = fullCandidateLedger.filter((c) => c.hasMissingDocs).length;
    const totalCompleteDocsCandidates = totalCandidates - totalCandidatesWithMissingDocs;
    const totalMissingDocsCount = fullCandidateLedger.reduce((sum, c) => sum + c.missingDocsCount, 0);
    const missingPassports = fullCandidateLedger.filter((c) => (c.missingDocs || []).some((d: any) => d.category === "PASSPORT")).length;
    const missingMedicals = fullCandidateLedger.filter((c) => (c.missingDocs || []).some((d: any) => d.category === "MEDICAL")).length;
    const missingPolices = fullCandidateLedger.filter((c) => (c.missingDocs || []).some((d: any) => d.category === "POLICE")).length;
    const missingNids = fullCandidateLedger.filter((c) => (c.missingDocs || []).some((d: any) => d.category === "NID")).length;
    const missingVisas = fullCandidateLedger.filter((c) => (c.missingDocs || []).some((d: any) => d.category === "VISA")).length;

    // 5. Structure Interviews list
    const interviewList = files.map((f) => {
      const inv = f.candidate.interviews?.[0];
      const normResult = inv
        ? inv.result === "Scheduled"
          ? "Waiting For Interview"
          : inv.result
        : "Waiting For Interview";

      return {
        id: inv?.id || `inv-direct-${f.candidate.id}`,
        candidateId: f.candidate.id,
        candidateNo: f.candidate.candidateNo,
        fullName: f.candidate.fullName,
        phone: f.candidate.phone,
        passportNo: f.passport?.passportNumber || f.candidate.passportNo || "N/A",
        country: f.country || f.candidate.preferredCountry || "Saudi Arabia",
        scheduleId: inv?.scheduleId || null,
        scheduleTitle: inv?.schedule?.title || inv?.title || "Direct File Registration",
        company: inv?.schedule?.company || inv?.company || f.company || "General",
        profession: inv?.schedule?.profession || inv?.profession || f.profession || f.candidate.profession || "General Worker",
        scheduledAt: inv?.scheduledAt ? inv.scheduledAt.toISOString() : f.createdAt.toISOString(),
        venue: inv?.schedule?.venue || inv?.venue || "Office Interview Center",
        interviewer: inv?.schedule?.interviewer || inv?.interviewer || "Selection Officer",
        rating: inv?.rating ?? null,
        result: normResult,
        notes: inv?.notes || "",
        fileId: f.id,
        fileNo: f.fileNo,
        fileCurrentStage: f.currentStage || "Passport Entry",
        fileStatus: f.status,
      };
    });

    // 6. Calculate Interview Metrics
    const totalInterviewRegistrations = interviewList.length;
    const totalSelected = interviewList.filter((i) => /selected|passed|attended/i.test(i.result)).length;
    const totalWaiting = interviewList.filter((i) => /waiting|scheduled/i.test(i.result)).length;
    const totalRejected = interviewList.filter((i) => /reject/i.test(i.result)).length;
    const totalAbsent = interviewList.filter((i) => /absent|rescheduled/i.test(i.result)).length;
    const selectionRate = totalInterviewRegistrations > 0 ? Math.round((totalSelected / totalInterviewRegistrations) * 100) : 0;
    const inProcessFromInterview = interviewList.filter((i) => i.fileId && i.fileStatus !== "COMPLETED").length;

    // Parse agent notes / documents
    const rule = (agent.commissionRule as Record<string, unknown>) || {};

    const agentNotes = (rule.agentNotes as Array<{ id: string; title: string; content: string; tag?: string; author?: string; createdAt: string }>) || [
      {
        id: "NOTE-DEFAULT-1",
        title: "Agreed Deployment Terms & SLA",
        content: `Agency agreement active with ${agent.name}. Account settlement on candidate visa stamping & flight departure.`,
        tag: "Agreement",
        author: "Management",
        createdAt: agent.createdAt.toISOString(),
      },
    ];

    const documents = (rule.documents as Array<{ id: string; name: string; type: string; size: string; fileData?: string; uploadedBy?: string; createdAt: string }>) || [
      {
        id: "DOC-DEFAULT-1",
        name: `${agent.name.replace(/[^a-zA-Z0-9]/g, "_")}_Agency_Agreement.pdf`,
        type: "Agency Agreement Deed",
        size: "1.4 MB",
        uploadedBy: "Admin",
        createdAt: agent.createdAt.toISOString(),
      },
      {
        id: "DOC-DEFAULT-2",
        name: "Trade_License_Scan.pdf",
        type: "Trade License",
        size: "820 KB",
        uploadedBy: "Admin",
        createdAt: agent.createdAt.toISOString(),
      },
    ];

    const portalUser = await prisma.user.findFirst({
      where: {
        OR: [
          { agentId: agent.id },
          ...(agent.email ? [{ email: agent.email.toLowerCase().trim() }] : []),
        ],
      },
      select: {
        id: true,
        email: true,
        username: true,
        status: true,
        lastLoginAt: true,
      },
    }).catch(() => null);

    return NextResponse.json({
      data: {
        id: agent.id,
        code: agent.code,
        name: agent.name,
        contactPerson: agent.contactPerson || "N/A",
        phone: agent.phone || "N/A",
        email: agent.email || "N/A",
        address: agent.address || "Bangladesh",
        country: agent.country || "Dhaka",
        district: agent.country || "Dhaka",
        status: agent.status,
        agreementKey: agent.agreementKey || `AGR-${agent.code}`,
        profileImageUrl: agent.profileImageObjectId
          ? `/api/agents/${agent.id}/profile-image?v=${agent.updatedAt.getTime()}`
          : null,
        hasPortalAccess: !!portalUser && portalUser.status === "ACTIVE",
        portalLoginEmail: portalUser?.email || agent.email || null,
        portalLastLoginAt: portalUser?.lastLoginAt ? new Date(portalUser.lastLoginAt).toISOString() : null,
        totalCandidateCount: totalCandidates,
        completedCandidateCount: completedCount,
        incompleteCandidateCount: incompleteCount,
        grandTotalCollected: grandTotalCollected,
        grandTotalPackage: grandTotalPackage,
        grandTotalDue: grandTotalDue,
        grandTotalAdvance: grandTotalAdvance,
        agentNotes,
        documents,
        createdAt: agent.createdAt.toISOString(),
        updatedAt: agent.updatedAt.toISOString(),
        metrics: {
          totalCandidates,
          completedCount,
          incompleteCount,
          onHoldCount,
          returnedCount,
          completionPercentage,
          activeDossiers,
          completedFlights,
          visaStamped,
          totalPackage: grandTotalPackage,
          totalCollectedFromCandidates: grandTotalCollected,
          totalDue: grandTotalDue,
          totalAdvance: grandTotalAdvance,
          totalCandidatesWithMissingDocs,
          totalCompleteDocsCandidates,
          totalMissingDocsCount,
          missingPassports,
          missingMedicals,
          missingPolices,
          missingNids,
          missingVisas,
        },
        interviewMetrics: {
          totalRegistered: totalInterviewRegistrations,
          totalSelected,
          totalWaiting,
          totalRejected,
          totalAbsent,
          selectionRate,
          inProcessCount: inProcessFromInterview,
        },
        interviews: interviewList,
        countryBreakdown,
        candidates: fullCandidateLedger,
        availableCandidates: availableCandidates.map((c) => ({
          id: c.id,
          candidateNo: c.candidateNo,
          fullName: c.fullName,
          phone: c.phone,
          passportNo: c.passportNo || "N/A",
          country: c.preferredCountry || "Saudi Arabia",
          profession: c.profession || "General",
          fileId: c.files[0]?.id || null,
          fileNo: c.files[0]?.fileNo || null,
          currentAgent: c.files[0]?.agent || null,
        })),
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}

async function PATCHHandler(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await getSession();
    if (!session) throw new AppError("UNAUTHORIZED", "Sign in is required.", 401);

    const { id } = await params;
    const body = await request.json();
    const input = updateAgentSchema.parse(body);

    let agent = await prisma.agent.findUnique({ where: { id } });
    if (!agent) {
      agent = await prisma.agent.findFirst({ where: { code: id } });
    }
    if (!agent) throw new AppError("NOT_FOUND", "Agent not found.", 404);

    const roleName = session.user.role?.name || "";
    const appRole = toAppRole(roleName);
    const isSuperAdmin = appRole === "SUPER_ADMIN";
    const isAccountant = appRole === "ACCOUNTS";
    const isProcessingOfficer = appRole === "PROCESSING_OFFICER";

    if (isProcessingOfficer) {
      const isAllowed = await isAgentAssignedToOfficer(session.userId, agent.id);
      if (!isAllowed) {
        const canEdit = await can(session, "agents", "edit");
        if (!canEdit) {
          throw new AppError("FORBIDDEN", "Access Denied: You cannot modify agents outside your assignment.", 403);
        }
      }
      if (input.fileId) {
        const f = await prisma.processingFile.findUnique({ where: { id: input.fileId }, select: { assignedToId: true } });
        if (f && f.assignedToId !== session.userId) {
          throw new AppError("FORBIDDEN", "Access Denied: You cannot modify candidate files assigned to another officer.", 403);
        }
      }
      if (input.enablePortalLogin || input.portalPassword || input.portalEmail) {
        throw new AppError("FORBIDDEN", "Only Super Administrators can configure portal credentials.", 403);
      }
    }

    const currentRule = (agent.commissionRule as Record<string, unknown>) || {};

    // 00. Agent Candidate Submission Action
    if (input.action === "submit-candidate") {
      const fullName = (input.fullName || "").trim();
      const phone = (input.phone || "").trim();
      const passportNo = (input.passportNumber || input.passportNo || "").trim();
      const profession = (input.profession || "General Worker").trim();
      const targetCountry = (input.targetCountry || input.country || "Saudi Arabia").trim();

      if (!fullName) throw new AppError("VALIDATION", "Candidate full name is required.", 422);
      if (!phone) throw new AppError("VALIDATION", "Candidate phone number is required.", 422);

      const identifiers: any[] = [{ phone }];
      if (passportNo) identifiers.push({ passportNo });

      const duplicate = await prisma.candidate.findFirst({
        where: { OR: identifiers },
      });
      if (duplicate) {
        throw new AppError("DUPLICATE_CANDIDATE", `A candidate with this phone or passport already exists (${duplicate.candidateNo} - ${duplicate.fullName}).`, 409);
      }

      const normCountry = targetCountry.includes("Saudi") ? "Saudi Arabia" : targetCountry.includes("Dubai") ? "Dubai" : targetCountry;

      const created = await withUniqueRetry(() => prisma.$transaction(async (tx) => {
        const suffix = uniqueSuffix(10);
        const candidate = await tx.candidate.create({
          data: {
            candidateNo: `CAN-${suffix}`,
            registrationNo: `REG-${suffix}`,
            fullName,
            phone,
            passportNo: passportNo || null,
            preferredCountry: normCountry,
            profession,
            source: agent.name,
            status: "PENDING",
            officeId: null,
          },
        });

        const fileNo = `FILE-${uniqueSuffix(10)}`;
        const pf = await tx.processingFile.create({
          data: {
            fileNo,
            candidateId: candidate.id,
            country: normCountry,
            currentStage: "Agent Submission",
            status: "PENDING",
            profession,
            agent: agent.name,
            assignedToId: null, // Pending staff approval
            officeId: null,
          },
        });

        if (passportNo) {
          await tx.passportProcess.create({
            data: {
              fileId: pf.id,
              passportNumber: passportNo,
              passportType: "Ordinary",
              issueDate: new Date("2023-01-01"),
              expiryDate: new Date("2033-01-01"),
              nationality: "BANGLADESHI",
              verificationStatus: "Pending",
            },
          });
        }

        await tx.activityLog.create({
          data: {
            userId: session.userId,
            module: "Agent",
            recordId: candidate.id,
            action: "AGENT_SUBMIT_CANDIDATE",
            summary: `Agent ${agent.name} submitted candidate ${fullName} (${normCountry}) - Pending Approval`,
          },
        });

        return { candidate, processingFile: pf };
      }));

      return Response.json({
        ok: true,
        data: created,
        message: `Candidate ${fullName} submitted successfully! Your submission has been routed to agency operations for approval.`,
      });
    }

    // 0. Update Candidate Interview Result & Notes
    if (input.action === "update-interview" && (input.interviewId || input.candidateId)) {
      const parsedRating = input.rating !== undefined && input.rating !== "" ? Number(input.rating) : undefined;
      const statusToSet = input.interviewStatus || input.result || "Waiting For Interview";

      let updatedInv;
      if (input.interviewId && !input.interviewId.startsWith("inv-direct-")) {
        updatedInv = await prisma.interview.update({
          where: { id: input.interviewId },
          data: {
            result: statusToSet,
            rating: parsedRating,
            notes: input.notes !== undefined ? input.notes : undefined,
          },
        });
      } else if (input.candidateId) {
        const existingInv = await prisma.interview.findFirst({
          where: { candidateId: input.candidateId },
        });

        if (existingInv) {
          updatedInv = await prisma.interview.update({
            where: { id: existingInv.id },
            data: {
              result: statusToSet,
              rating: parsedRating,
              notes: input.notes !== undefined ? input.notes : undefined,
            },
          });
        } else {
          updatedInv = await prisma.interview.create({
            data: {
              candidateId: input.candidateId,
              title: "Direct Agency Screening",
              company: "General",
              profession: "General Worker",
              scheduledAt: new Date(),
              result: statusToSet,
              rating: parsedRating,
              notes: input.notes !== undefined ? input.notes : undefined,
            },
          });
        }
      }

      // Sync back with WorkCall lead if exists
      if (updatedInv?.candidateId) {
        const lead = await prisma.workCall.findFirst({ where: { candidateId: updatedInv.candidateId } });
        if (lead) {
          const notesObj = lead.notes && typeof lead.notes === "object" && !Array.isArray(lead.notes) ? (lead.notes as Record<string, unknown>) : {};
          const interviewObj = notesObj.interview && typeof notesObj.interview === "object" && !Array.isArray(notesObj.interview) ? (notesObj.interview as Record<string, unknown>) : {};
          const workObj = notesObj.work && typeof notesObj.work === "object" && !Array.isArray(notesObj.work) ? (notesObj.work as Record<string, unknown>) : {};

          interviewObj.status = statusToSet;
          if (statusToSet === "Selected" || statusToSet === "Passed") {
            workObj.fileStatus = "Confirm";

            // If processing file not created yet, create it
            const existingFile = await prisma.processingFile.findFirst({
              where: { candidateId: updatedInv.candidateId },
            });

            if (!existingFile) {
              const isDubai = /sobha|dubai|uae/i.test(updatedInv.title || updatedInv.company || "");
              const country = isDubai ? "Dubai" : "Saudi Arabia";
              const fileNo = `FILE-${uniqueSuffix(10)}`;

              const newFile = await prisma.processingFile.create({
                data: {
                  fileNo,
                  candidateId: updatedInv.candidateId,
                  country,
                  currentStage: "Passport Entry",
                  status: "ACTIVE",
                  profession: updatedInv.profession || lead?.workCategory || "General Worker",
                  company: updatedInv.company || "Saudi Binladen Group",
                  agent: agent.name,
                  assignedToId: session.userId,
                  officeId: session.user.officeId || null,
                },
              });

              workObj.processingFileId = newFile.id;
              workObj.fileNo = newFile.fileNo;
            }
          }

          await prisma.workCall.update({
            where: { id: lead.id },
            data: {
              notes: { ...notesObj, interview: interviewObj, work: workObj } as unknown as Prisma.InputJsonObject,
            },
          });
        }
      }

      return NextResponse.json({
        ok: true,
        message: `Interview status updated to "${statusToSet}" successfully!`,
        data: updatedInv,
      });
    }

    // 0.6. Record Candidate Payment Directly from Agent Profile
    if (input.action === "record-candidate-payment") {
      const file = await resolvePaymentFile(session, input.fileId, input.candidateId);
      const belongs = await prisma.processingFile.findFirst({ where: {
        id: file.id, OR: [{ agent: agent.name }, { agent: agent.code },
          { candidate: { source: agent.name } }, { candidate: { source: agent.code } }],
      }, select: { id: true } });
      if (!belongs) throw new AppError("NOT_FOUND", "Candidate file is not linked to this agent.", 404);
      const idempotencyKey = request.headers.get("idempotency-key") || request.headers.get("x-idempotency-key") || "";
      const payment = await recordDeposit({
        fileId: file.id, candidateId: file.candidateId, amount: input.amount,
        type: input.paymentType?.trim() || input.title?.trim() || "Candidate Payment Deposit",
        method: input.paymentMethod || input.method || "Cash at Office", reference: input.reference || undefined,
        collectedAt: input.collectedAt || undefined, note: input.paymentNote || input.description || undefined,
        voucher: input.documentUrl || input.fileData || undefined, fileName: input.fileName || undefined,
      }, idempotencyKey, session);
      return NextResponse.json({ ok: true, message: "Payment recorded successfully.", data: payment });
    }

    // 0.7. Place Candidate On Hold Directly from Agent Profile
    if (input.action === "hold-candidate" && (input.fileId || input.candidateId)) {
      let fileId = input.fileId;
      if (!fileId && input.candidateId) {
        const f = await prisma.processingFile.findFirst({
          where: { candidateId: input.candidateId },
          orderBy: { createdAt: "desc" },
        });
        if (f) fileId = f.id;
      }
      if (!fileId) throw new AppError("NOT_FOUND", "Candidate file not found.", 404);

      const holdRecord = await placeException(
        {
          fileId,
          type: "Hold",
          reason: input.reason || "Agent Request / Candidate on Hold",
          note: input.note || "Placed on hold from Agent profile",
          expectedRelease: input.expectedRelease ? new Date(input.expectedRelease) : undefined,
        },
        session
      );

      return NextResponse.json({
        ok: true,
        message: "Candidate file has been placed on hold.",
        data: holdRecord,
      });
    }

    // 0.8. Release Candidate From Hold Directly from Agent Profile
    if (input.action === "release-candidate-hold" && (input.fileId || input.candidateId)) {
      let fileId = input.fileId;
      if (!fileId && input.candidateId) {
        const f = await prisma.processingFile.findFirst({
          where: { candidateId: input.candidateId },
          orderBy: { createdAt: "desc" },
        });
        if (f) fileId = f.id;
      }
      if (!fileId) throw new AppError("NOT_FOUND", "Candidate file not found.", 404);

      const releasedFile = await releaseFileHold(
        fileId,
        input.reason || input.note || "Released from hold via agent profile",
        session
      );

      return NextResponse.json({
        ok: true,
        message: "Candidate hold has been released successfully.",
        data: releasedFile,
      });
    }

    // 1. Link / Assign a Candidate File to this Agent
    if (input.action === "link-candidate" && (input.fileId || input.candidateId)) {
      let candId = input.candidateId;
      const thisAgentName = (agent.name || "").toLowerCase().trim();
      const thisAgentCode = (agent.code || "").toLowerCase().trim();

      if (input.fileId) {
        const fileRec = await prisma.processingFile.findUnique({
          where: { id: input.fileId },
          select: { id: true, fileNo: true, candidateId: true, agent: true, status: true, country: true },
        });
        if (!fileRec) throw new AppError("NOT_FOUND", "Processing file not found.", 404);

        const curAgent = (fileRec.agent || "").toLowerCase().trim();
        const isCurDirect = /^(direct|direct office|direct walk-in|walk-in|website|website referral|)$/i.test(curAgent);

        // If file already has an active agent that is NOT this agent, block!
        if (curAgent && curAgent !== thisAgentName && curAgent !== thisAgentCode && !isCurDirect && fileRec.status === "ACTIVE") {
          throw new AppError(
            "CONFLICT",
            `Candidate file (${fileRec.fileNo} - ${fileRec.country}) is actively in progress under Agent "${fileRec.agent}". A candidate cannot be linked to multiple agents simultaneously!`,
            409
          );
        }

        await prisma.processingFile.update({
          where: { id: input.fileId },
          data: { agent: agent.name },
        });
        if (!candId) candId = fileRec.candidateId;
      }

      if (candId) {
        // Also verify the candidate does not have an ACTIVE file running under another agent
        const anotherActiveFile = await prisma.processingFile.findFirst({
          where: {
            candidateId: candId,
            status: "ACTIVE",
            agent: { not: null },
            NOT: [
              { agent: agent.name },
              { agent: agent.code },
              { agent: "Direct" },
              { agent: "Direct Office" },
              { agent: "Direct Walk-in" },
              { agent: "" },
            ],
          },
          select: { fileNo: true, country: true, agent: true },
        });

        if (anotherActiveFile) {
          throw new AppError(
            "CONFLICT",
            `Candidate has an active file (${anotherActiveFile.fileNo} - ${anotherActiveFile.country}) in progress under Agent "${anotherActiveFile.agent}". Multiple active agents for one candidate are strictly prohibited!`,
            409
          );
        }

        await prisma.candidate.update({
          where: { id: candId },
          data: { source: agent.name },
        }).catch(() => {});
      }

      return NextResponse.json({
        ok: true,
        message: `Candidate file successfully assigned to Agent "${agent.name}"!`,
      });
    }

    // 2. Unlink a Candidate File from this Agent
    if (input.action === "unlink-candidate" && input.fileId) {
      const fileRec = await prisma.processingFile.findUnique({
        where: { id: input.fileId },
        select: { candidateId: true },
      });
      await prisma.processingFile.update({
        where: { id: input.fileId },
        data: { agent: "Direct" },
      });
      if (fileRec?.candidateId) {
        const cand = await prisma.candidate.findUnique({
          where: { id: fileRec.candidateId },
          select: { source: true },
        });
        const normSrc = (cand?.source || "").toLowerCase().trim();
        if (normSrc === agent.name.toLowerCase().trim() || normSrc === agent.code.toLowerCase().trim()) {
          await prisma.candidate.update({
            where: { id: fileRec.candidateId },
            data: { source: "Direct" },
          }).catch(() => {});
        }
      }
      return NextResponse.json({
        ok: true,
        message: `Candidate unlinked from Agent "${agent.name}".`,
      });
    }

    // 3. Create Candidate Note / Price Remarks
    if (input.action === "create-note" && input.fileId) {
      if (!input.title) throw new AppError("VALIDATION_ERROR", "Note title is required", 400);

      const parsedPrice = typeof input.price === "string" ? parseFloat(input.price.replace(/[^0-9.]/g, "")) : Number(input.price) || 0;

      await prisma.workflowEvent.create({
        data: {
          fileId: input.fileId,
          stage: "AGENT_NOTE",
          status: input.title.trim(),
          completedBy: session.user.name,
          data: {
            title: input.title.trim(),
            description: input.description?.trim() || "",
            price: parsedPrice,
            fileName: input.docName || null,
            fileSize: input.docSize || null,
            fileData: input.fileData || null,
            agentName: agent.name,
            createdAt: new Date().toISOString(),
          },
        },
      });

      return NextResponse.json({
        ok: true,
        message: `Note "${input.title}" added successfully for this candidate!`,
      });
    }

    // 4. Delete Candidate Note
    if (input.action === "delete-note" && input.noteId) {
      await prisma.workflowEvent.delete({
        where: { id: input.noteId },
      }).catch(() => {});

      return NextResponse.json({
        ok: true,
        message: "Note removed successfully.",
      });
    }

    // 5. Add Direct Agent Profile Note
    if (input.action === "add-agent-note") {
      if (!input.title && !input.description) throw new AppError("VALIDATION_ERROR", "Note title or description is required", 400);
      const defaultNotes = [
        {
          id: "NOTE-DEFAULT-1",
          title: "Agreed Deployment Terms & SLA",
          content: `Agency agreement active with ${agent.name}. Account settlement on candidate visa stamping & flight departure.`,
          tag: "Agreement",
          author: "Management",
          createdBy: "Management",
          createdAt: agent.createdAt.toISOString(),
        },
      ];
      const existingNotes = (currentRule.agentNotes as Array<Record<string, unknown>>) || defaultNotes;
      const newNote = {
        id: `NOTE-${Date.now()}`,
        title: input.title?.trim() || "Administrative Note",
        content: input.description?.trim() || "",
        tag: input.docType || "General",
        author: session.user.name,
        createdBy: session.user.name,
        createdAt: new Date().toISOString(),
      };

      await prisma.agent.update({
        where: { id: agent.id },
        data: {
          commissionRule: JSON.parse(JSON.stringify({
            ...currentRule,
            agentNotes: [newNote, ...existingNotes],
          })),
        },
      });

      return NextResponse.json({
        ok: true,
        message: "Agent profile note added successfully!",
      });
    }

    // 6. Delete Direct Agent Profile Note
    if (input.action === "delete-agent-note" && input.noteId) {
      const defaultNotes = [
        {
          id: "NOTE-DEFAULT-1",
          title: "Agreed Deployment Terms & SLA",
          content: `Agency agreement active with ${agent.name}. Account settlement on candidate visa stamping & flight departure.`,
          tag: "Agreement",
          author: "Management",
          createdBy: "Management",
          createdAt: agent.createdAt.toISOString(),
        },
      ];
      const existingNotes = (currentRule.agentNotes as Array<{ id: string }>) || defaultNotes;
      const filtered = existingNotes.filter((n) => n.id !== input.noteId);

      await prisma.agent.update({
        where: { id: agent.id },
        data: {
          commissionRule: JSON.parse(JSON.stringify({
            ...currentRule,
            agentNotes: filtered,
          })),
        },
      });

      return NextResponse.json({
        ok: true,
        message: "Agent profile note deleted.",
      });
    }

    // 7. Upload Agent Document / File
    if (input.action === "upload-agent-document") {
      if (!input.docName) throw new AppError("VALIDATION_ERROR", "Document file name is required", 400);
      const defaultDocs = [
        {
          id: "DOC-DEFAULT-1",
          name: `${agent.name.replace(/[^a-zA-Z0-9]/g, "_")}_Agency_Agreement.pdf`,
          type: "Agency Agreement Deed",
          size: "1.4 MB",
          uploadedBy: "Admin",
          createdAt: agent.createdAt.toISOString(),
        },
        {
          id: "DOC-DEFAULT-2",
          name: "Trade_License_Scan.pdf",
          type: "Trade License",
          size: "820 KB",
          uploadedBy: "Admin",
          createdAt: agent.createdAt.toISOString(),
        },
      ];
      const existingDocs = (currentRule.documents as Array<Record<string, unknown>>) || defaultDocs;
      const newDoc = {
        id: `DOC-${Date.now()}`,
        name: input.docName.trim(),
        type: input.docType || "Trade License",
        size: input.docSize || "1.2 MB",
        fileData: input.fileData || null,
        uploadedBy: session.user.name,
        createdAt: new Date().toISOString(),
      };

      await prisma.agent.update({
        where: { id: agent.id },
        data: {
          commissionRule: JSON.parse(JSON.stringify({
            ...currentRule,
            documents: [newDoc, ...existingDocs],
          })),
        },
      });

      return NextResponse.json({
        ok: true,
        message: `Document "${input.docName}" uploaded successfully for agent!`,
      });
    }

    // 8. Delete Agent Document
    if (input.action === "delete-agent-document" && input.docId) {
      const defaultDocs = [
        {
          id: "DOC-DEFAULT-1",
          name: `${agent.name.replace(/[^a-zA-Z0-9]/g, "_")}_Agency_Agreement.pdf`,
          type: "Agency Agreement Deed",
          size: "1.4 MB",
          uploadedBy: "Admin",
          createdAt: agent.createdAt.toISOString(),
        },
        {
          id: "DOC-DEFAULT-2",
          name: "Trade_License_Scan.pdf",
          type: "Trade License",
          size: "820 KB",
          uploadedBy: "Admin",
          createdAt: agent.createdAt.toISOString(),
        },
      ];
      const existingDocs = (currentRule.documents as Array<{ id: string }>) || defaultDocs;
      const filtered = existingDocs.filter((d) => d.id !== input.docId);

      await prisma.agent.update({
        where: { id: agent.id },
        data: {
          commissionRule: JSON.parse(JSON.stringify({
            ...currentRule,
            documents: filtered,
          })),
        },
      });

      return NextResponse.json({
        ok: true,
        message: "Document removed successfully.",
      });
    }

    // 9. Regular Agent Details Update
    if (input.enablePortalLogin !== undefined || input.portalPassword || input.portalEmail) {
      await assertPortalEmailAvailable(input.portalEmail || input.email || agent.email || `${agent.code.toLowerCase()}@${await agentLoginDomain()}`, agent.id);
      if (agent.email) await assertPortalEmailAvailable(agent.email, agent.id);
    }
    const updateData: Record<string, unknown> = {};
    if (input.name) updateData.name = input.name.trim();
    if (input.contactPerson !== undefined) updateData.contactPerson = input.contactPerson ? input.contactPerson.trim() : null;
    if (input.phone) updateData.phone = input.phone.trim();
    if (input.email !== undefined) updateData.email = input.email ? input.email.trim() : null;
    if (input.address !== undefined) updateData.address = input.address ? input.address.trim() : null;
    if (input.country !== undefined) updateData.country = input.country ? input.country.trim() : null;
    if (input.status) updateData.status = input.status;
    if (input.agreementKey !== undefined) updateData.agreementKey = input.agreementKey;

    const updated = await prisma.agent.update({
      where: { id: agent.id },
      data: updateData,
    });

    // Blocking / deactivating an agent must also cut off the linked portal logins.
    if (input.status === "Inactive" || input.status === "Blocked") {
      await prisma.user.updateMany({ where: { agentId: agent.id }, data: { status: "INACTIVE" } });
    }

    // Update or create portal user login credentials if provided
    let generatedPortalPassword: string | null = null;
    if (input.enablePortalLogin !== undefined || input.portalPassword || input.portalEmail) {
      const loginEmail = (input.portalEmail || input.email || agent.email || `${agent.code.toLowerCase()}@${await agentLoginDomain()}`).trim().toLowerCase();

      let agentRole = await prisma.role.findFirst({
        where: { OR: [{ name: "Agent Partner" }, { name: "Agent Portal" }, { name: "Agent" }] },
      });
      if (!agentRole) {
        agentRole = await prisma.role.create({
          data: {
            name: "Agent Partner",
            description: "Read-only access for agent partners to view their candidates and file processing status.",
          },
        });
      }

      const existingUser = await prisma.user.findFirst({
        where: {
          OR: [
            { email: loginEmail },
            ...(agent.email ? [{ email: agent.email.toLowerCase().trim() }] : []),
          ],
        },
      });

      if (input.enablePortalLogin === false) {
        if (existingUser) {
          await prisma.user.update({
            where: { id: existingUser.id },
            data: { status: "INACTIVE" },
          }).catch(() => {});
        }
      } else {
        const userUpdateData: Record<string, unknown> = {
          name: input.name?.trim() || agent.name,
          email: loginEmail,
          status: (input.status === "Inactive" || input.status === "Blocked") ? "INACTIVE" : "ACTIVE",
          roleId: agentRole.id,
          agentId: agent.id,
        };

        if (input.portalPassword?.trim()) {
          userUpdateData.passwordHash = await bcrypt.hash(input.portalPassword.trim(), 10);
        }

        if (existingUser) {
          await prisma.user.update({
            where: { id: existingUser.id },
            data: userUpdateData,
          });
        } else {
          const rawPwd = input.portalPassword?.trim() || generateStrongPassword();
          if (!input.portalPassword?.trim()) generatedPortalPassword = rawPwd;
          userUpdateData.passwordHash = await bcrypt.hash(rawPwd, 10);
          userUpdateData.username = `${agent.code.toLowerCase().replace(/[^a-z0-9]/g, "")}_agent`;
          await prisma.user.create({
            data: userUpdateData as any,
          });
        }
      }
    }

    await prisma.auditLog.create({
      data: {
        userId: session.userId,
        role: session.user.role.name,
        module: "Agents",
        recordId: updated.id,
        action: "UPDATE_AGENT",
        newValue: JSON.parse(JSON.stringify(updateData)),
        correlationId: crypto.randomUUID(),
      },
    }).catch(() => {});

    return NextResponse.json({
      ok: true,
      message: `Agent "${updated.name}" details updated successfully.`,
      data: updated,
      generatedPortalPassword,
    });
  } catch (error) {
    console.error("PATCH /api/agents/[id] error:", error);
    return errorResponse(error);
  }
}

async function DELETEHandler(_: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await getSession();
    if (!session) throw new AppError("UNAUTHORIZED", "Sign in is required.", 401);
    requireSuperAdmin(session);

    const { id } = await params;
    let existing = await prisma.agent.findUnique({ where: { id }, include: { profileImage: true } });
    if (!existing) {
      existing = await prisma.agent.findFirst({ where: { code: id }, include: { profileImage: true } });
    }
    if (!existing) throw new AppError("NOT_FOUND", "Agent not found.", 404);

    // The agent's portal login(s) go with the agent: no orphan account may keep a username or email.
    const portalUsers = await prisma.user.findMany({ where: { agentId: existing.id }, select: { id: true } });
    let portalLoginsRemoved = 0;
    let portalLoginsDeactivated = 0;
    for (const { id: userId } of portalUsers) {
      const verifications = await prisma.documentVerification.count({ where: { verifierId: userId } });
      if (verifications > 0) {
        // A verifier name cannot be erased from verification records: lock the login instead.
        await prisma.$transaction([
          prisma.session.deleteMany({ where: { userId } }),
          prisma.user.update({ where: { id: userId }, data: { status: "INACTIVE", agentId: null } }),
        ]);
        portalLoginsDeactivated++;
        continue;
      }
      await prisma.$transaction([
        prisma.session.deleteMany({ where: { userId } }),
        prisma.passwordResetToken.deleteMany({ where: { userId } }),
        prisma.loginHistory.updateMany({ where: { userId }, data: { userId: null } }),
        prisma.activityLog.updateMany({ where: { userId }, data: { userId: null } }),
        prisma.auditLog.updateMany({ where: { userId }, data: { userId: null } }),
        prisma.user.delete({ where: { id: userId } }),
      ]);
      portalLoginsRemoved++;
    }

    await prisma.agent.delete({ where: { id: existing.id } });

    if (existing.profileImage) {
      await privateStorage().remove(existing.profileImage.objectKey).catch(() => {});
      await prisma.storedObject.delete({ where: { id: existing.profileImage.id } }).catch(() => {});
    }

    return NextResponse.json({
      ok: true,
      message: `Agent "${existing.name}" removed successfully.${portalLoginsRemoved ? " Portal login deleted." : ""}${portalLoginsDeactivated ? " Portal login deactivated (it verified documents)." : ""}`,
    });
  } catch (error) {
    return errorResponse(error);
  }
}
