import { ledgerTotals, roundMoney } from "@/lib/payment-calculations";
import { readWorkflowHistory } from "@/features/workflow-history/read";
import { mutateWorkflowHistory, historyActions } from "@/features/workflow-history/mutate";
import { stageKeyFor } from "@/lib/workflow-history";
import { projectWorkflowHistory } from "@/features/workflow-history/project";
import { workflowDocumentCategories } from "@/lib/workflow-document-category";
import { recordDeposit } from "@/features/payments/service";
import { withApiAccess, agentReferralWhere } from "@/lib/api-access";
export const GET = withApiAccess("files/[id]", GETHandler);
export const PATCH = withApiAccess("files/[id]", PATCHHandler);
import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { countryPackagePrice } from "@/lib/country-package-price";
import { prisma } from "@/lib/prisma";
import { Prisma } from "@prisma/client";
import { getSession } from "@/lib/session";
import { z } from "zod";
import { AppError, errorResponse } from "@/lib/errors";
import { toAppRole } from "@/lib/roles";
import { requireFilePermission, isSuperAdmin, officeScope } from "@/lib/authorization";
import { getWorkflow, transitionFile } from "@/features/workflow/service";
import { HOLD_TYPE, HOLD_STATUS_ACTIVE, activeHoldWhere } from "@/features/exceptions/constants";
import { getActivePendingTransfersMap, getTransferHistory } from "@/features/transfers/service";

function parseSafeDate(d?: string | null): Date | undefined {
  if (!d || typeof d !== "string") return undefined;
  const trimmed = d.trim();
  if (!trimmed) return undefined;

  const direct = new Date(trimmed);
  if (!isNaN(direct.getTime())) return direct;

  const parts = trimmed.split(/[-/.]/);
  if (parts.length === 3) {
    const p1 = parseInt(parts[0], 10);
    const p2 = parseInt(parts[1], 10);
    const p3 = parseInt(parts[2], 10);
    if (p3 > 1900) {
      const d1 = new Date(p3, p1 - 1, p2);
      if (!isNaN(d1.getTime())) return d1;
    }
  }
  return undefined;
}

type FileDb = Prisma.TransactionClient | typeof prisma;
async function inTx<T>(db: FileDb, fn: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
  if ("$transaction" in db && typeof (db as typeof prisma).$transaction === "function") {
    return (db as typeof prisma).$transaction((tx) => fn(tx));
  }
  return fn(db as Prisma.TransactionClient);
}

const MAX_NOTE_FILE_BYTES = 2 * 1024 * 1024;
const STAGE_ORDER = ["Passport Entry", "Medical", "Police Clearance", "Payment", "Takamul", "Mofa", "Biometrics", "Visa", "E-Visa Stamping", "Manpower", "Flight"];
function isLaterStage(current: string | null | undefined, next: string) {
  const a = STAGE_ORDER.indexOf(current || "");
  const b = STAGE_ORDER.indexOf(next);
  return b >= 0 && (a < 0 || b > a);
}

function rethrowUnique(error: unknown, message: string): never {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
    throw new AppError("CONFLICT", message, 409);
  }
  throw error;
}

const OPEN_FILE_STATUSES = ["ACTIVE", "PENDING", "DRAFT"];
function assertFileOpen(file: { status: string }) {
  if (!OPEN_FILE_STATUSES.includes(String(file.status))) {
    throw new AppError("FILE_NOT_ACTIVE", `This file is ${String(file.status).toLowerCase()}; stage details cannot be changed until it is active again.`, 409);
  }
}
/** Validate a free-text status against an allowlist (case-insensitive); returns the canonical spelling. */
function allowedStatus(value: string | null | undefined, allowed: string[], label: string): string {
  const v = (value ?? "").trim();
  if (!v) throw new AppError("UNPROCESSABLE", `${label} is required.`, 422);
  const hit = allowed.find((a) => a.toLowerCase() === v.toLowerCase());
  if (!hit) throw new AppError("UNPROCESSABLE", `${label} must be one of: ${allowed.join(", ")}.`, 422);
  return hit;
}
const APPROVAL_STATUSES = ["Pending", "Submitted", "In Progress", "Approved", "Rejected"];
const VISA_STATUSES = ["Pending", "Submitted", "Approved", "Issued", "Stamped", "Done", "Rejected", "Expired", "Cancelled"];
const MOFA_STATUSES = ["Pending", "Submitted", "Approved", "Done", "Completed", "Valid", "Rejected", "Cancelled"];
const MANPOWER_STATUSES = ["Pending", "Submitted", "Approved", "Rejected"];
const FLIGHT_STATUSES = ["Scheduled", "Confirmed", "Delayed", "Departed", "Cancelled"];
const NOTE_FILE_MIME_ALLOWLIST = ["application/pdf", "image/jpeg", "image/png", "image/webp", "text/plain"];

/** Advance only forward and only for files that are still actively being processed. */
async function advanceFile(db: FileDb, file: { id: string; status: string; currentStage: string }, nextStage: string) {
  if (!["ACTIVE", "PENDING", "DRAFT"].includes(String(file.status))) return false;
  if (!isLaterStage(file.currentStage, nextStage)) {
    if (file.status !== "ACTIVE") await db.processingFile.update({ where: { id: file.id }, data: { status: "ACTIVE" } });
    return false;
  }
  await db.processingFile.update({ where: { id: file.id }, data: { currentStage: nextStage, status: "ACTIVE" } });
  return true;
}

async function GETHandler(_: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await getSession();
    if (!session) throw new AppError("UNAUTHORIZED", "Sign in is required.", 401);

    const { id } = await params;

    // Agent portal: strictly whitelisted, agent-scoped projection. Never the internal include below
    // (staff, notes, discounts, finance, payments, pricing, transfers, other agents).
    if (toAppRole(session.user.role.name) === "AGENT") {
      if (!session.user.agentId) throw new AppError("FORBIDDEN", "Agent portal access is limited to your own profile.", 403);
      const agent = await prisma.agent.findUnique({ where: { id: session.user.agentId }, select: { id: true, name: true, code: true, commissionRule: true } });
      if (!agent) throw new AppError("FORBIDDEN", "Agent portal access is limited to your own profile.", 403);
      const own = await prisma.processingFile.findFirst({
        where: { AND: [{ OR: [{ id }, { fileNo: id }] }, await agentReferralWhere(agent)] },
        select: {
          id: true, fileNo: true, country: true, currentStage: true, status: true, profession: true, updatedAt: true,
          candidate: { select: { id: true, candidateNo: true, fullName: true, profession: true, preferredCountry: true } },
          visas: { orderBy: { createdAt: "desc" }, take: 1, select: { status: true, visaType: true, issueDate: true, stampingDate: true, expiryDate: true } },
        },
      });
      if (!own) throw new AppError("NOT_FOUND", "Candidate processing file not found.", 404);
      return NextResponse.json({ data: { ...own, visaStatus: own.visas[0]?.status ?? null, agent: { code: agent.code, name: agent.name, commission: agent.commissionRule ?? null } } });
    }

    const fileInclude = {
      candidate: {
        include: {
          office: true,
          phones: true,
          educations: true,
          experiences: true,
          calls: {
            include: {
              followUps: true,
              callRecords: true,
              assignedTo: { select: { id: true, name: true, phone: true } },
            },
            orderBy: { createdAt: "desc" as const },
            take: 5,
          },
          interviews: {
            include: {
              assessments: true,
            },
            orderBy: { scheduledAt: "desc" as const },
            take: 5,
          },
        },
      },
      office: true,
      companyRecord: true,
      demandRecord: true,
      assignedTo: { select: { id: true, name: true, phone: true } },
      passport: true,
      medical: { orderBy: { createdAt: "desc" as const }, },
      mofa: { orderBy: { createdAt: "desc" as const }, take: 5 },
      takamul: { orderBy: { createdAt: "desc" as const }, take: 5 },
      biometrics: { orderBy: { createdAt: "desc" as const }, take: 5 },
      police: { orderBy: { createdAt: "desc" as const }, take: 5 },
      visas: { orderBy: { createdAt: "desc" as const }, take: 5 },
      manpower: { orderBy: { createdAt: "desc" as const }, take: 5 },
      payments: { orderBy: { createdAt: "desc" as const }, include: { refunds: true } },
      holds: { orderBy: { createdAt: "desc" as const } },
      flights: { include: { flight: true } },
      statusHistory: { orderBy: { createdAt: "desc" as const } },
      embassyBatchItems: {
        include: { batch: true },
        orderBy: { createdAt: "desc" as const },
      },
      documents: {
        orderBy: { createdAt: "desc" as const },
        include: {
          versions: {
            orderBy: { version: "desc" as const },
            take: 1,
            include: { storedObject: true },
          },
        },
      },
      workflowEvents: { orderBy: { createdAt: "desc" as const } },
    };

    const scope = officeScope(session);
    let file = await prisma.processingFile.findFirst({
      where: { id, ...scope },
      include: fileInclude,
    });

    if (!file) {
      file = await prisma.processingFile.findFirst({
        where: { fileNo: id, ...scope },
        include: fileInclude,
      });
    }

    // Resolve existing dossiers only. A read request must never convert a lead,
    // create a candidate or open a processing file as a side effect.
    if (!file) {
      file = await prisma.processingFile.findFirst({
        where: { candidate: { OR: [{ id }, { candidateNo: id }, { calls: { some: { OR: [{ id }, { leadNo: id }] } } }, { interviews: { some: { id } } }] }, ...scope },
        include: fileInclude,
        orderBy: { createdAt: "desc" },
      });
    }
    if (!file) throw new AppError("NOT_FOUND", "Candidate processing file not found.", 404);

    if (toAppRole(session.user.role.name) !== "AGENT") await requireFilePermission(session, file, "read");

    let workflowList: Array<{ code: string; name: string; order: number; terminal: boolean }> = [];
    try {
      const workflow = await getWorkflow(file.country || "Saudi Arabia");
      if (workflow?.workflow) {
        workflowList = workflow.workflow.map((x) => ({ code: x.code, name: x.name, order: x.sortOrder, terminal: x.terminal }));
      }
    } catch {
      workflowList = [
        { code: "PASSPORT", name: "Passport Entry", order: 1, terminal: false },
        { code: "MEDICAL", name: "Medical", order: 2, terminal: false },
        { code: "POLICE", name: "Police Clearance", order: 3, terminal: false },
        { code: "PAYMENT", name: "Payment", order: 4, terminal: false },
        { code: "TAKAMUL", name: "Takamul", order: 5, terminal: false },
        { code: "MOFA", name: "Mofa", order: 6, terminal: false },
        { code: "MANPOWER", name: "Manpower", order: 7, terminal: false },
        { code: "FLIGHT", name: "Flight", order: 8, terminal: true },
      ];
    }

    // Resolve agent and agent record safely
    let resolvedAgentName = file.agent || file.candidate?.source || "Direct";
    try {
      const workCallForAgent = await prisma.workCall.findFirst({ where: { candidateId: file.candidateId } });
      const workCallNotes = (workCallForAgent?.notes ?? {}) as Record<string, unknown>;
      const workObj = (workCallNotes.work ?? {}) as Record<string, unknown>;
      resolvedAgentName = file.agent || (workObj.agent as string) || file.candidate?.source || "Direct";
    } catch {}

    let agentRecord = null;
    try {
      if (resolvedAgentName && resolvedAgentName !== "Direct" && resolvedAgentName !== "Direct Office") {
        // Exact code match first; name only when it identifies exactly one agent (names are not unique).
        const agentSelect = { id: true, name: true, code: true, phone: true, district: true } as const;
        agentRecord = await prisma.agent.findUnique({ where: { code: resolvedAgentName }, select: agentSelect });
        if (!agentRecord) {
          const byName = await prisma.agent.findMany({ where: { name: resolvedAgentName }, select: agentSelect, take: 2 });
          if (byName.length === 1) agentRecord = byName[0];
        }
      }
    } catch {}

    const paymentsList = (file.payments || []).map((p) => ({ ...p, amount: Number(p.amount), refunds: p.refunds.map(r => ({ ...r, amount: Number(r.amount) })) }));
    const totalPaid = ledgerTotals(paymentsList).netPaid;
    const isDubai = /dubai|uae/i.test(file.country || "");

    // Prefer this country's work-category rate before its general default.
    const countriesWithPackages = await prisma.country.findMany({
      where: { active: true },
      include: { packages: { where: { active: true }, orderBy: [{ isDefault: "desc" }, { price: "asc" }] } },
    });
    const defaultCountryPrice = countryPackagePrice(countriesWithPackages, file.country, file.profession || file.candidate.profession);

    const grossPackage = file.contractPackage !== null && file.contractPackage !== undefined
      ? Number(file.contractPackage)
      : defaultCountryPrice;
    const discount = Number(file.discount || 0);
    const packageCost = ledgerTotals(paymentsList, grossPackage, discount).packageCost; // Net agreed package for candidate ledger
    const dueAmount = roundMoney(Math.max(0, packageCost - totalPaid));
    const advanceAmount = roundMoney(Math.max(0, totalPaid - packageCost));

    // Reference only: Works & Demands quota visa rate / package price (NOT used for candidate ledger)
    const demandQuotaRate = Number((file.demandRecord as any)?.visaRate || (file.demandRecord as any)?.packagePrice || 0);

    const resolvedPassportNumber = file.passport?.passportNumber || file.candidate?.passportNo || null;

    const candidateDocs = file.candidateId
      ? await prisma.document.findMany({
          where: { candidateId: file.candidateId, fileId: null },
          orderBy: { createdAt: "desc" },
          include: {
            versions: {
              orderBy: { version: "desc" },
              take: 1,
              include: { storedObject: true },
            },
          },
        })
      : [];

    const allDocumentsList = [...(file.documents || []), ...candidateDocs];

    const mappedDocuments = allDocumentsList.map((doc: any) => {
      const latestVersion = doc.versions?.[0];
      const sizeBytes = latestVersion?.storedObject?.sizeBytes || 0;
      const sizeFormatted = sizeBytes > 0 ? (sizeBytes / (1024 * 1024)).toFixed(2) + " MB" : "";
      const downloadUrl = latestVersion
        ? `/api/documents/versions/${latestVersion.id}/download?inline=1`
        : doc.url || "";
      return {
        id: doc.id,
        documentNo: doc.documentNo,
        type: doc.type,
        number: doc.number,
        fileName: doc.fileName || latestVersion?.storedObject?.originalName || `${doc.type} Document`,
        fileUrl: downloadUrl,
        url: downloadUrl,
        downloadUrl,
        sizeFormatted,
        sizeBytes,
        status: doc.status,
        createdAt: doc.createdAt?.toISOString?.() || doc.createdAt,
      };
    });

    const attachedFilesMap: Record<string, { url: string; fileName: string; size: string; documentId?: string }> = {};
    for (const doc of mappedDocuments) {
      for (const cat of workflowDocumentCategories(doc.type || "")) {
        if (!attachedFilesMap[cat] && doc.downloadUrl) {
          attachedFilesMap[cat] = {
            url: doc.downloadUrl,
            fileName: doc.fileName,
            size: doc.sizeFormatted || "Attached",
            documentId: doc.id,
          };
        }
      }
    }

    if (file.candidate?.photo && !attachedFilesMap["photo"]) {
      attachedFilesMap["photo"] = {
        url: file.candidate.photo,
        fileName: "Candidate_Photo.jpg",
        size: "Profile Photo",
      };
    }

    if (file.passport?.documentId) {
      const ppDoc = mappedDocuments.find((d: any) => d.id === file.passport?.documentId);
      if (ppDoc && ppDoc.downloadUrl) {
        attachedFilesMap["passport"] = {
          url: ppDoc.downloadUrl,
          fileName: ppDoc.fileName,
          size: ppDoc.sizeFormatted || "Attached",
          documentId: ppDoc.id,
        };
      }
    }

    // Extract passport metadata from remarks or WorkCall identity notes
    let passportMeta: Record<string, any> = {};
    if (file.passport?.remarks) {
      try {
        passportMeta = JSON.parse(file.passport.remarks);
      } catch {}
    }

    try {
      const workCall = await prisma.workCall.findFirst({
        where: { candidateId: file.candidateId },
        orderBy: { createdAt: "desc" },
      });
      if (workCall?.notes) {
        const notesObj = workCall.notes as Record<string, any>;
        if (notesObj.identity) {
          passportMeta = { ...notesObj.identity, ...passportMeta };
        }
      }
    } catch {}

    const candidateDob = file.candidate?.dob ? file.candidate.dob.toISOString().slice(0, 10) : "";
    const effectiveDob = passportMeta.dob || candidateDob || "";
    let calculatedAge = passportMeta.age || "";
    if (!calculatedAge && effectiveDob) {
      const diffMs = Date.now() - new Date(effectiveDob).getTime();
      const ageDate = new Date(diffMs);
      const calculatedYears = Math.abs(ageDate.getUTCFullYear() - 1970);
      if (!isNaN(calculatedYears) && calculatedYears > 0 && calculatedYears < 120) {
        calculatedAge = String(calculatedYears);
      }
    }

    const resolvedGivenName = passportMeta.givenName || "";
    const resolvedSurname = passportMeta.surname || "";
    const resolvedFatherName = passportMeta.fatherName || "";
    const resolvedMotherName = passportMeta.motherName || "";
    const resolvedPlaceOfBirth = file.passport?.issuePlace || passportMeta.placeOfBirth || "";
    const resolvedNationality = file.passport?.nationality || passportMeta.nationality || "BANGLADESHI";
    const resolvedPassportStatus = passportMeta.passportStatus || (file.passport ? "Available" : "Not Available");
    const resolvedNid = file.candidate?.nationalId || passportMeta.nid || "";
    const resolvedAddress = passportMeta.address || file.candidate?.address || "";

    const [pendingTransfers, transferHistory] = await Promise.all([
      getActivePendingTransfersMap().catch(() => ({ byFileId: new Map(), byCandidateId: new Map() })),
      getTransferHistory(file.id, file.candidateId).catch(() => []),
    ]);
    const activeTransfer = pendingTransfers.byFileId.get(file.id) ||
      (file.candidateId ? pendingTransfers.byCandidateId.get(file.candidateId) : null) ||
      null;

    const history = await readWorkflowHistory(prisma, file.id);
    return NextResponse.json({
      data: projectWorkflowHistory({
        ...file,
        agent: resolvedAgentName,
        agentRecord,
        packageCost,
        grossPackage,
        discount,
        packageTitle: file.packageTitle || null,
        demandQuotaRate,
        totalPaid,
        dueAmount,
        advanceAmount,
        activeTransfer,
        transferHistory,
        documents: mappedDocuments,
        attachedFiles: attachedFilesMap,
        passport: file.passport
          ? {
              ...file.passport,
              passportNo: file.passport.passportNumber,
              passportNumber: file.passport.passportNumber,
              issueDate: file.passport.issueDate ? file.passport.issueDate.toISOString() : null,
              expiryDate: file.passport.expiryDate ? file.passport.expiryDate.toISOString() : null,
              passportStatus: resolvedPassportStatus,
              givenName: resolvedGivenName,
              surname: resolvedSurname,
              fatherName: resolvedFatherName,
              motherName: resolvedMotherName,
              placeOfBirth: resolvedPlaceOfBirth,
              nationality: resolvedNationality,
              nid: resolvedNid,
              address: resolvedAddress,
              dob: effectiveDob,
              age: calculatedAge,
              gender: file.candidate?.gender || passportMeta.gender || "",
              scanUrl: attachedFilesMap["passport"]?.url || "",
              backScanUrl: attachedFilesMap["passport_back"]?.url || "",
            }
          : resolvedPassportNumber
          ? {
              passportNo: resolvedPassportNumber,
              passportNumber: resolvedPassportNumber,
              verificationStatus: "Verified",
              passportStatus: resolvedPassportStatus,
              issueDate: null,
              expiryDate: null,
              givenName: resolvedGivenName,
              surname: resolvedSurname,
              fatherName: resolvedFatherName,
              motherName: resolvedMotherName,
              placeOfBirth: resolvedPlaceOfBirth,
              nationality: resolvedNationality,
              nid: resolvedNid,
              address: resolvedAddress,
              dob: effectiveDob,
              age: calculatedAge,
              gender: file.candidate?.gender || passportMeta.gender || "",
              scanUrl: attachedFilesMap["passport"]?.url || "",
              backScanUrl: attachedFilesMap["passport_back"]?.url || "",
            }
          : null,
        candidate: file.candidate
          ? {
              ...file.candidate,
              passportNo: resolvedPassportNumber,
              passportNumber: resolvedPassportNumber,
            }
          : null,
        payments: paymentsList,
        holds: (file.holds || []).map((h) => ({ ...h, financialImpact: h.financialImpact ? Number(h.financialImpact) : null })),
        workflow: workflowList,
      }, history),
    });
  } catch (error) {
    console.error("Error in /api/files/[id]:", error);
    return errorResponse(error);
  }
}

async function PATCHHandler(request: Request, { params }: { params: Promise<{ id: string }> }, db: Prisma.TransactionClient = prisma, historyHandled = false): Promise<Response> {
  try {
    const session = await getSession();
    if (!session) throw new AppError("UNAUTHORIZED", "Sign in is required.", 401);

    const { id } = await params;
    const body = await request.json();
    const action = body.action || "stage-transition";

    // Dynamically resolve target processing file (office-scoped, newest first)
    const scope = officeScope(session);
    let file = await db.processingFile.findFirst({
      where: { id, ...scope },
      include: { candidate: true },
    });

    if (!file) {
      file = await db.processingFile.findFirst({
        where: { fileNo: id, ...scope },
        include: { candidate: true },
      });
    }

    if (!file) {
      file = await db.processingFile.findFirst({
        where: {
          OR: [
            { candidateId: id },
            { candidate: { candidateNo: id } },
          ],
          ...scope,
        },
        include: { candidate: true },
        orderBy: { createdAt: "desc" },
      });
    }

    if (!file) {
      const workCall = await db.workCall.findFirst({
        where: { OR: [{ id }, { leadNo: id }] },
        include: { candidate: { include: { files: { where: scope, orderBy: { createdAt: "desc" }, take: 1 } } } },
      });
      if (workCall?.candidate?.files?.[0]) {
        file = await db.processingFile.findUnique({
          where: { id: workCall.candidate.files[0].id },
          include: { candidate: true },
        });
      }
    }

    if (!file) {
      throw new AppError("NOT_FOUND", "Candidate processing file record not found.", 404);
    }

    const fileId = file.id;
    await requireFilePermission(session, file, action.startsWith("delete-") ? "delete" : action.startsWith("create-") ? "create" : "edit");

    // Guard: Transfer must be accepted before working on file
    const pendingTransfers = await getActivePendingTransfersMap().catch(() => ({ byFileId: new Map(), byCandidateId: new Map() }));
    const pending = pendingTransfers.byFileId.get(file.id) || (file.candidateId ? pendingTransfers.byCandidateId.get(file.candidateId) : null);
    if (pending && !isSuperAdmin(session)) {
      if (pending.recipientId === session.userId) {
        throw new AppError(
          "TRANSFER_NOT_ACCEPTED",
          `Transfer pending: You must accept this candidate transfer to your desk before you can perform changes.`,
          403
        );
      }
      if (pending.senderId !== session.userId && file.assignedToId !== session.userId) {
        throw new AppError(
          "FORBIDDEN",
          `This file is currently in transfer awaiting recipient acceptance.`,
          403
        );
      }
    }

    const roleName = session.user?.role?.name || "";
    const isSuper = isSuperAdmin(session);
    if (!isSuper && file.assignedToId && file.assignedToId !== session.userId) {
      throw new AppError("FORBIDDEN", "Access Denied: This candidate file is assigned to another Processing Officer.", 403);
    }

    if (!historyHandled && (stageKeyFor(action, body) || historyActions.has(action))) {
      return await mutateWorkflowHistory({
        file, body, session,
        apply: (tx, payload) => PATCHHandler(new Request(request.url, {
          method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
        }), { params: Promise.resolve({ id: fileId }) }, tx, true),
      });
    }

    // 1. Stage transition
    if (action === "stage-transition") {
      const { stage, reason } = z.object({
        stage: z.string().min(2),
        reason: z.string().nullish(),
      }).parse(body);

      const updated = await transitionFile({
        fileId,
        targetStage: stage,
        reason: reason || "Stage updated by officer",
        session,
      });
      revalidatePath(`/file/${id}`);
      revalidatePath("/candidates");
      revalidatePath("/dashboard");
      return NextResponse.json({ ok: true, data: updated });
    }

    // Update Candidate Financial Package & Discount (Super Admin Direct Authority Only)
    if (action === "update-package" || action === "update-financial-package") {
      if (!isSuperAdmin(session)) {
        throw new AppError("FORBIDDEN", "Only Super Administrator can directly edit contract package rates and discounts. Processing Officers can submit a discount request.", 403);
      }

      const packageSchema = z.object({
        contractPackage: z.number().min(0, "Contract package must be a non-negative number").optional(),
        discount: z.number().min(0, "Discount must be a non-negative number").optional(),
        packageTitle: z.string().nullish(),
      });
      const parsed = packageSchema.parse(body);

      const effectivePackage = parsed.contractPackage !== undefined ? parsed.contractPackage : Number(file.contractPackage ?? 0);
      const effectiveDiscount = parsed.discount !== undefined ? parsed.discount : Number(file.discount ?? 0);
      if (effectivePackage > 0 && effectiveDiscount > effectivePackage) {
        throw new AppError("UNPROCESSABLE", `Discount (${effectiveDiscount}) cannot exceed the contract package (${effectivePackage}).`, 422);
      }

      const updated = await inTx(db, async (tx) => {
        const row = await tx.processingFile.update({
          where: { id: file.id },
          data: {
            ...(parsed.contractPackage !== undefined ? { contractPackage: parsed.contractPackage } : {}),
            ...(parsed.discount !== undefined ? { discount: parsed.discount } : {}),
            ...(parsed.packageTitle !== undefined ? { packageTitle: parsed.packageTitle ? parsed.packageTitle.trim() : null } : {}),
          },
        });

        // Synchronize with candidate's lead record if available
        if (file.candidateId && parsed.contractPackage !== undefined) {
          await tx.workCall.updateMany({
            where: { candidateId: file.candidateId },
            data: { proposedRate: String(parsed.contractPackage) },
          });
        }

        // If Super Admin updated the discount, auto-resolve any pending discount requests
        if (parsed.discount !== undefined) {
          await tx.workflowEvent.updateMany({
            where: { fileId: file.id, stage: "DISCOUNT_REQUEST", status: "PENDING" },
            data: { status: "APPROVED", completedBy: session.user.name, completedAt: new Date() },
          });
        }

        // Record WorkflowEvent for complete audit trail
        await tx.workflowEvent.create({
          data: {
            fileId: file.id,
            stage: "FINANCIAL_PACKAGE",
            status: parsed.packageTitle || "Package Rate Updated",
            completedBy: session.user.name,
            data: {
              contractPackage: parsed.contractPackage,
              discount: parsed.discount,
              packageTitle: parsed.packageTitle,
              updatedAt: new Date().toISOString(),
            },
          },
        });
        return row;
      });

      revalidatePath(`/file/${id}`);
      revalidatePath("/candidates");
      revalidatePath("/dashboard");
      return NextResponse.json({
        ok: true,
        message: "Candidate package and discount updated successfully by Super Admin.",
        data: updated,
      });
    }

    // Request Candidate Discount (Processing Officer -> Super Admin)
    if (action === "request-discount") {
      const discountRequestSchema = z.object({
        requestedDiscount: z.number().min(1, "Requested discount must be at least 1 BDT"),
        reason: z.string().min(3, "Please provide a valid reason or note for the discount"),
      });
      const parsed = discountRequestSchema.parse(body);

      // Check if there is already an active pending request
      const existingPending = await db.workflowEvent.findFirst({
        where: {
          fileId: file.id,
          stage: "DISCOUNT_REQUEST",
          status: "PENDING",
        },
      });

      if (existingPending) {
        throw new AppError("CONFLICT", "A discount request is already pending Super Admin approval for this candidate.", 409);
      }

      const grossPackage = Number(file.contractPackage ?? 0);
      if (grossPackage > 0 && parsed.requestedDiscount > grossPackage) {
        throw new AppError("BAD_REQUEST", `Requested discount (৳${parsed.requestedDiscount.toLocaleString()} BDT) cannot exceed total contract package rate (৳${grossPackage.toLocaleString()} BDT).`, 400);
      }

      const event = await db.workflowEvent.create({
        data: {
          fileId: file.id,
          stage: "DISCOUNT_REQUEST",
          status: "PENDING",
          completedBy: session.user.name,
          data: {
            requestedDiscount: parsed.requestedDiscount,
            reason: parsed.reason.trim(),
            currentPackage: grossPackage,
            currentDiscount: Number(file.discount ?? 0),
            requestedById: session.user.id,
            requestedByName: session.user.name,
            requestedAt: new Date().toISOString(),
          },
        },
      });

      // Notify Super Admins via in-app notification
      try {
        await db.notification.create({
          data: {
            recipient: "SUPER_ADMIN",
            title: `Discount Request: ${file.candidate?.fullName || file.fileNo}`,
            message: `${session.user.name} requested ৳${parsed.requestedDiscount.toLocaleString()} BDT discount for candidate ${file.candidate?.fullName || file.fileNo}. Reason: ${parsed.reason.trim()}`,
            type: "FINANCE_DISCOUNT_REQUEST",
            priority: "High",
            channel: "In-app",
            actionUrl: `/file/${file.id}`,
            status: "Unread",
          },
        });
      } catch {}

      revalidatePath(`/file/${id}`);
      revalidatePath("/candidates");
      return NextResponse.json({
        ok: true,
        message: "Discount request submitted successfully. Awaiting Super Admin review.",
        data: event,
      });
    }

    // Review / Approve / Reject Discount Request (Super Admin Only)
    if (action === "review-discount-request") {
      if (!isSuperAdmin(session)) {
        throw new AppError("FORBIDDEN", "Only Super Administrator can approve or reject candidate discount requests.", 403);
      }

      const reviewSchema = z.object({
        requestId: z.string().min(1, "Request ID is required"),
        decision: z.enum(["APPROVE", "REJECT"]),
        approvedDiscount: z.number().min(0).optional(),
        note: z.string().nullish(),
      });
      const parsed = reviewSchema.parse(body);

      const requestEvent = await db.workflowEvent.findUnique({
        where: { id: parsed.requestId },
      });

      if (!requestEvent || requestEvent.fileId !== file.id || requestEvent.stage !== "DISCOUNT_REQUEST") {
        throw new AppError("NOT_FOUND", "Discount request record not found.", 404);
      }

      if (requestEvent.status !== "PENDING") {
        throw new AppError("CONFLICT", `This discount request has already been ${String(requestEvent.status).toLowerCase()}.`, 409);
      }

      const eventData = (requestEvent.data as any) || {};
      const discountToApply = parsed.approvedDiscount !== undefined 
        ? parsed.approvedDiscount 
        : Number(eventData.requestedDiscount || 0);
      const packageAmount = Number(file.contractPackage ?? 0);
      if (parsed.decision === "APPROVE" && packageAmount > 0 && discountToApply > packageAmount) {
        throw new AppError("UNPROCESSABLE", `Approved discount (${discountToApply}) cannot exceed the contract package (${packageAmount}).`, 422);
      }

      if (parsed.decision === "APPROVE") {
        await inTx(db, async (tx) => {
          const claimed = await tx.workflowEvent.updateMany({
            where: { id: requestEvent.id, status: "PENDING" },
            data: { status: "APPROVED" },
          });
          if (claimed.count !== 1) throw new AppError("CONFLICT", "This discount request has already been reviewed.", 409);
          await tx.processingFile.update({
            where: { id: file.id },
            data: { discount: discountToApply },
          });
          await tx.workflowEvent.update({
          where: { id: requestEvent.id },
          data: {
            status: "APPROVED",
            completedBy: session.user.name,
            completedAt: new Date(),
            data: {
              ...eventData,
              decision: "APPROVED",
              approvedDiscount: discountToApply,
              adminNote: parsed.note ? parsed.note.trim() : null,
              reviewedBy: session.user.name,
              reviewedById: session.user.id,
              reviewedAt: new Date().toISOString(),
            },
          },
          });
        });

        if (eventData.requestedById) {
          try {
            await db.notification.create({
              data: {
                recipient: eventData.requestedById,
                title: `Discount Approved: ${file.candidate?.fullName || file.fileNo}`,
                message: `Super Admin ${session.user.name} approved your discount request of ৳${discountToApply.toLocaleString()} BDT.`,
                type: "DISCOUNT_APPROVED",
                priority: "Normal",
                channel: "In-app",
                actionUrl: `/file/${file.id}`,
                status: "Unread",
              },
            });
          } catch {}
        }
      } else {
        // REJECT
        await db.workflowEvent.update({
          where: { id: requestEvent.id },
          data: {
            status: "REJECTED",
            completedBy: session.user.name,
            completedAt: new Date(),
            data: {
              ...eventData,
              decision: "REJECTED",
              adminNote: parsed.note ? parsed.note.trim() : null,
              reviewedBy: session.user.name,
              reviewedById: session.user.id,
              reviewedAt: new Date().toISOString(),
            },
          },
        });

        if (eventData.requestedById) {
          try {
            await db.notification.create({
              data: {
                recipient: eventData.requestedById,
                title: `Discount Declined: ${file.candidate?.fullName || file.fileNo}`,
                message: `Super Admin declined the discount request. Note: ${parsed.note || "No reason specified."}`,
                type: "DISCOUNT_REJECTED",
                priority: "Normal",
                channel: "In-app",
                actionUrl: `/file/${file.id}`,
                status: "Unread",
              },
            });
          } catch {}
        }
      }

      revalidatePath(`/file/${id}`);
      revalidatePath("/candidates");
      revalidatePath("/dashboard");
      return NextResponse.json({
        ok: true,
        message: parsed.decision === "APPROVE" ? "Discount request approved and applied successfully." : "Discount request declined.",
      });
    }

    // Cancel Pending Discount Request (Officer or Super Admin)
    if (action === "cancel-discount-request") {
      const cancelSchema = z.object({
        requestId: z.string().min(1, "Request ID is required"),
      });
      const parsed = cancelSchema.parse(body);

      const requestEvent = await db.workflowEvent.findUnique({
        where: { id: parsed.requestId },
      });

      if (!requestEvent || requestEvent.fileId !== file.id || requestEvent.stage !== "DISCOUNT_REQUEST") {
        throw new AppError("NOT_FOUND", "Discount request record not found.", 404);
      }
      if (requestEvent.status !== "PENDING") {
        throw new AppError("CONFLICT", "Only a pending discount request can be cancelled.", 409);
      }
      const cancelEventData = (requestEvent.data as any) || {};
      if (!isSuper && cancelEventData.requestedById !== session.user.id) {
        throw new AppError("FORBIDDEN", "Only the requesting officer or a Super Administrator can cancel this discount request.", 403);
      }

      await db.workflowEvent.update({
        where: { id: requestEvent.id },
        data: {
          status: "CANCELLED",
          completedBy: session.user.name,
          completedAt: new Date(),
        },
      });

      revalidatePath(`/file/${id}`);
      return NextResponse.json({ ok: true, message: "Discount request cancelled." });
    }

    // 0. Update Candidate Bio-Data & Master Registration Info
    if (action === "update-candidate-bio" || action === "update-bio") {
      const bioSchema = z.object({
        fullName: z.string().min(2, "Full name is required"),
        phone: z.string().min(5, "Phone number is required"),
        alternatePhone: z.string().nullish(),
        nationalId: z.string().nullish(),
        email: z.string().nullish(),
        dob: z.string().nullish(),
        gender: z.string().nullish(),
        maritalStatus: z.string().nullish(),
        district: z.string().nullish(),
        address: z.string().nullish(),
        profession: z.string().nullish(),
        country: z.string().nullish(),
        preferredCountry: z.string().nullish(),
        agent: z.string().nullish(),
        source: z.string().nullish(),
      });

      const bioData = bioSchema.parse(body);
      const parsedDob = bioData.dob ? parseSafeDate(bioData.dob) : undefined;
      const targetCountry = bioData.country || bioData.preferredCountry || file.country;
      const targetProfession = bioData.profession?.trim() || file.profession || "General Worker";
      const targetAgent = (bioData.agent || bioData.source || "").trim() || file.agent || "Direct";

      // 1. Update Candidate Master
      await db.candidate.update({
        where: { id: file.candidateId },
        data: {
          fullName: bioData.fullName.trim(),
          phone: bioData.phone.trim(),
          nationalId: bioData.nationalId?.trim() || null,
          email: bioData.email?.trim() || null,
          dob: parsedDob || file.candidate.dob,
          gender: bioData.gender || file.candidate.gender || "Male",
          maritalStatus: bioData.maritalStatus || file.candidate.maritalStatus || "Single",
          district: bioData.district?.trim() || file.candidate.district || "Dhaka",
          address: bioData.address?.trim() || file.candidate.address || null,
          profession: targetProfession,
          preferredCountry: targetCountry,
          source: targetAgent,
        },
      });

      // 2. Update File Level Details
      await db.processingFile.update({
        where: { id: file.id },
        data: {
          profession: targetProfession,
          country: targetCountry,
          agent: targetAgent,
        },
      });

      // 3. Update or create Alternate Phone
      if (bioData.alternatePhone?.trim()) {
        const alt = bioData.alternatePhone.trim();
        const existingAlt = await db.candidatePhone.findFirst({
          where: { candidateId: file.candidateId, isPrimary: false },
        });

        if (existingAlt) {
          await db.candidatePhone.update({
            where: { id: existingAlt.id },
            data: { phone: alt },
          }).catch(() => {});
        } else {
          await db.candidatePhone.create({
            data: {
              candidateId: file.candidateId,
              phone: alt,
              label: "Alternate",
              isPrimary: false,
            },
          }).catch(() => {});
        }
      }

      // 4. Also update WorkCall lead fullName / phone if exists
      await db.workCall.updateMany({
        where: { candidateId: file.candidateId },
        data: {
          fullName: bioData.fullName.trim(),
          phone: bioData.phone.trim(),
          country: targetCountry,
          workCategory: targetProfession,
        },
      }).catch(() => {});

      return NextResponse.json({
        ok: true,
        message: "Candidate registration details & bio-data updated successfully!",
      });
    }

    // 2. Update Passport
    if (action === "update-passport") {
      const {
        passportNumber,
        expiryDate,
        issueDate,
        verificationStatus,
        documentId,
        fullName,
        givenName,
        surname,
        dob,
        gender,
        age,
        nid,
        address,
        placeOfBirth,
        nationality,
        fatherName,
        motherName,
        passportStatus,
      } = z.object({
        passportNumber: z.string().min(1, "Passport Number is required"),
        expiryDate: z.string().nullish(),
        issueDate: z.string().nullish(),
        verificationStatus: z.string().nullish(),
        documentId: z.string().nullish(),
        fullName: z.string().nullish(),
        givenName: z.string().nullish(),
        surname: z.string().nullish(),
        dob: z.string().nullish(),
        gender: z.string().nullish(),
        age: z.string().nullish(),
        nid: z.string().nullish(),
        address: z.string().nullish(),
        placeOfBirth: z.string().nullish(),
        nationality: z.string().nullish(),
        fatherName: z.string().nullish(),
        motherName: z.string().nullish(),
        passportStatus: z.string().nullish(),
      }).parse(body);

      const cleanPassport = passportNumber.trim();
      const existingPassport = await db.passportProcess.findFirst({ where: { fileId } });
      const parsedIssue = parseSafeDate(issueDate) || existingPassport?.issueDate;
      const parsedExpiry = parseSafeDate(expiryDate) || existingPassport?.expiryDate;
      if (!parsedIssue || !parsedExpiry) {
        throw new AppError("UNPROCESSABLE", "Passport issue date and expiry date are required.", 422);
      }
      const status = verificationStatus?.trim() || existingPassport?.verificationStatus || "Pending";

      // Conflict checks BEFORE any write.
      const conflictingPassport = await db.passportProcess.findFirst({
        where: {
          passportNumber: cleanPassport,
          fileId: { not: fileId },
        },
        select: { fileId: true, file: { select: { fileNo: true } } },
      });
      if (conflictingPassport) {
        throw new AppError(
          "CONFLICT",
          `Passport number "${cleanPassport}" is already registered to file ${conflictingPassport.file?.fileNo || conflictingPassport.fileId}.`,
          409
        );
      }
      const conflictingCandidate = await db.candidate.findFirst({
        where: { passportNo: cleanPassport, id: { not: file.candidateId } },
        select: { candidateNo: true },
      });
      if (conflictingCandidate) {
        throw new AppError("CONFLICT", `Passport number "${cleanPassport}" is already registered to candidate ${conflictingCandidate.candidateNo}.`, 409);
      }

      // Linked document must belong to this file.
      let docId = documentId || undefined;
      if (docId) {
        const ownDoc = await db.document.findFirst({ where: { id: docId, fileId }, select: { id: true } });
        if (!ownDoc) throw new AppError("UNPROCESSABLE", "The selected document does not belong to this file.", 422);
      }
      if (!docId && !historyHandled) {
        const latestDoc = await db.document.findFirst({
          where: { fileId, type: { contains: "Passport" } },
          orderBy: { createdAt: "desc" },
          select: { id: true },
        });
        if (latestDoc) docId = latestDoc.id;
      }

      const metaPayload = {
        givenName: givenName || "",
        surname: surname || "",
        fullName: fullName || (givenName && surname ? `${givenName} ${surname}`.trim() : ""),
        dob: dob || "",
        age: age || "",
        gender: gender || "",
        nid: nid || "",
        address: address || "",
        placeOfBirth: placeOfBirth || "",
        nationality: nationality || "BANGLADESHI",
        fatherName: fatherName || "",
        motherName: motherName || "",
        passportStatus: passportStatus || "Available",
      };
      const remarksJson = JSON.stringify(metaPayload);

      const candidateUpdate: Prisma.CandidateUpdateInput = {
        passportNo: cleanPassport,
      };
      const resolvedName = fullName?.trim() || (givenName && surname ? `${givenName} ${surname}`.trim() : "");
      if (resolvedName) candidateUpdate.fullName = resolvedName;
      if (dob) {
        const pd = parseSafeDate(dob);
        if (pd) candidateUpdate.dob = pd;
      }
      if (gender && gender.trim()) candidateUpdate.gender = gender.trim();
      if (nid && nid.trim()) candidateUpdate.nationalId = nid.trim();
      if (address && address.trim()) candidateUpdate.address = address.trim();

      try {
        await db.candidate.update({
          where: { id: file.candidateId },
          data: candidateUpdate,
        });

        if (resolvedName) {
          await db.workCall.updateMany({
            where: { candidateId: file.candidateId },
            data: { fullName: resolvedName },
          });
        }

        await db.passportProcess.upsert({
          where: { fileId },
          create: {
            fileId,
            passportNumber: cleanPassport,
            passportType: "Ordinary",
            issueDate: parsedIssue,
            expiryDate: parsedExpiry,
            issuePlace: placeOfBirth || null,
            nationality: nationality || "BANGLADESHI",
            verificationStatus: status,
            remarks: remarksJson,
            documentId: docId || null,
          },
          update: {
            passportNumber: cleanPassport,
            expiryDate: parsedExpiry,
            issueDate: parsedIssue,
            issuePlace: placeOfBirth || undefined,
            nationality: nationality || undefined,
            verificationStatus: status,
            remarks: remarksJson,
            documentId: docId || (historyHandled ? null : undefined),
          },
        });
      } catch (error) {
        rethrowUnique(error, `Passport number "${cleanPassport}" is already registered to another record.`);
      }

      const isVerified = /^verified$|verified/i.test(status) && !/un-?verified|not verified/i.test(status);
      if (docId && isVerified) {
        await db.document.update({
          where: { id: docId },
          data: { status: "VERIFIED", number: cleanPassport },
        });
      } else if (docId) {
        await db.document.update({ where: { id: docId }, data: { number: cleanPassport } });
      }

      // Advance to Medical only when the passport is verified and the file is still being processed.
      const advanced = isVerified ? await advanceFile(db, file, "Medical") : false;

      revalidatePath(`/file/${id}`);
      revalidatePath("/candidates");
      revalidatePath("/dashboard");

      return NextResponse.json({ ok: true, message: advanced ? "Passport details saved and candidate advanced to Medical stage!" : "Passport details saved." });
    }

    // 3. Update Medical
    if (action === "update-medical") {
      const { result, medicalCenter, centerName, nationality, testCountry, centerCode, reportNumber, reportDate, testDate, expiryDate, tenFingerDone, pictureCollected, medicalSlip, remarks } = z.object({
        nationality: z.string().trim().max(100).nullish(),
        testCountry: z.string().nullish(),
        centerCode: z.string().nullish(),
        reportNumber: z.string().max(200).nullish(),
        reportDate: z.string().nullish(),
        result: z.string().nullish(),
        medicalCenter: z.string().nullish(),
        centerName: z.string().nullish(),
        testDate: z.string().nullish(),
        expiryDate: z.string().nullish(),
        tenFingerDone: z.boolean().nullish(),
        pictureCollected: z.boolean().nullish(),
        medicalSlip: z.boolean().nullish(),
        remarks: z.string().nullish(),
      }).parse(body);

      if (!result || !result.trim()) {
        throw new AppError("UNPROCESSABLE", "Medical result is required.", 422);
      }
      const resolvedResult = result.trim();
      const normResult = /unfit|failed/i.test(resolvedResult) ? "Unfit" : /^(fit|passed)$/i.test(resolvedResult) ? "Fit" : resolvedResult;

      const parsedTestDate = parseSafeDate(testDate) || null;
      // Medical validity: 60 days from the examination, 90 days once the MOFA is completed.
      const mofaRows = await db.mofaProcess.findMany({ where: { fileId }, select: { status: true, doneDate: true } });
      const medicalValidityDays = mofaRows.some((m) => m.doneDate || /approved|done|complete|valid/i.test(m.status || "")) ? 90 : 60;
      const existingMed = await db.medicalProcess.findFirst({ where: { fileId } });

      if (existingMed) {
        await db.medicalProcess.update({
          where: { id: existingMed.id },
          data: {
            center: centerName || medicalCenter || null,
            result: normResult,
            testDate: parsedTestDate,
            reportDate: parseSafeDate(reportDate) || null,
            expiryDate: parseSafeDate(expiryDate) || (parsedTestDate && /saudi|ksa/i.test(file.country) ? new Date(parsedTestDate.getTime() + medicalValidityDays * 86400000) : null),
            isReMedical: Number(body._historyAttemptCount || 1) > 1,
            metadata: {
              nationality: nationality || "",
              testCountry: testCountry || "",
              centerCode: centerCode || "",
              reportNumber: reportNumber || "",
              reportDate: reportDate || "",
              tenFingerDone: Boolean(tenFingerDone),
              pictureCollected: Boolean(pictureCollected),
              medicalSlip: Boolean(medicalSlip),
              remarks: remarks || "",
              fitCardStatus: normResult,
            },
          },
        });
      } else {
        await db.medicalProcess.create({
          data: {
            fileId,
            center: centerName || medicalCenter || null,
            result: normResult,
            testDate: parsedTestDate,
            reportDate: parseSafeDate(reportDate) || null,
            expiryDate: parseSafeDate(expiryDate) || (parsedTestDate && /saudi|ksa/i.test(file.country) ? new Date(parsedTestDate.getTime() + medicalValidityDays * 86400000) : null),
            isReMedical: Number(body._historyAttemptCount || 1) > 1,
            metadata: {
              nationality: nationality || "",
              testCountry: testCountry || "",
              centerCode: centerCode || "",
              reportNumber: reportNumber || "",
              reportDate: reportDate || "",
              tenFingerDone: Boolean(tenFingerDone),
              pictureCollected: Boolean(pictureCollected),
              medicalSlip: Boolean(medicalSlip),
              remarks: remarks || "",
              fitCardStatus: normResult,
            },
          },
        });
      }

      // Next stage: only Fit advances; Unfit places a proper hold; anything else just records the result.
      let message = `Medical examination recorded as ${normResult}.`;
      if (normResult === "Fit") {
        const nextStage = /saudi/i.test(file.country) ? "Police Clearance" : "Payment";
        const moved = await advanceFile(db, file, nextStage);
        if (moved) message = `Medical examination recorded as Fit and moved to ${nextStage}!`;
      } else if (normResult === "Unfit" && ["ACTIVE", "PENDING", "DRAFT"].includes(String(file.status))) {
        const openHold = await db.holdReturn.findFirst({ where: { fileId, ...activeHoldWhere }, select: { id: true } });
        if (!openHold) {
          await db.holdReturn.create({
            data: {
              fileId,
              type: HOLD_TYPE,
              previousStage: file.currentStage,
              reason: `Medical result Unfit${remarks ? `: ${remarks}` : ""}`,
              note: remarks || null,
              status: HOLD_STATUS_ACTIVE,
              owner: session.userId,
            },
          });
        }
        await db.processingFile.update({ where: { id: fileId }, data: { status: "HOLD" } });
        await db.fileStatusHistory.create({
          data: {
            fileId,
            previousStage: file.currentStage,
            newStage: file.currentStage,
            previousStatus: file.status,
            newStatus: "HOLD",
            reason: "Medical result Unfit",
            actorId: session.userId,
          },
        });
        message = "Medical examination recorded as Unfit and the file was placed on hold.";
      }

      return NextResponse.json({ ok: true, message });
    }

    // 3.2 Update Medical Fit Card
    if (action === "update-fit-card") {
      const { fitCardNumber, centerName, fitCardStatus, fitCardOffice, fitCardUpdate, expiryDate, remarks, officeStatus, hasPhysicalCard } = z.object({
        fitCardNumber: z.string().nullish(),
        centerName: z.string().nullish(),
        fitCardStatus: z.string().nullish(),
        fitCardOffice: z.string().nullish(),
        fitCardUpdate: z.string().nullish(),
        expiryDate: z.string().nullish(),
        remarks: z.string().nullish(),
        officeStatus: z.string().nullish(),
        hasPhysicalCard: z.boolean().nullish(),
      }).parse(body);

      const statusVal = fitCardStatus || "Received";
      const existingMed = await db.medicalProcess.findFirst({ where: { fileId } });
      const currentMeta = (existingMed?.metadata as any) || {};
      const updatedMeta = {
        ...currentMeta,
        fitCardNumber: fitCardNumber || currentMeta.fitCardNumber || "",
        centerName: centerName || currentMeta.centerName || existingMed?.center || "",
        fitCardStatus: statusVal,
        fitCardOffice: fitCardOffice || currentMeta.fitCardOffice || "",
        fitCardUpdate: fitCardUpdate || currentMeta.fitCardUpdate || new Date().toISOString(),
        expiryDate: expiryDate || currentMeta.expiryDate || "",
        fitCardRemarks: remarks || currentMeta.fitCardRemarks || "",
        officeStatus: officeStatus || currentMeta.officeStatus || "Done",
        hasPhysicalCard: Boolean(hasPhysicalCard),
      };

      if (existingMed) {
        await db.medicalProcess.update({
          where: { id: existingMed.id },
          data: {
            center: centerName || existingMed.center,
            ...(expiryDate ? { expiryDate: parseSafeDate(expiryDate) || existingMed.expiryDate } : {}),
            metadata: updatedMeta,
          },
        });
      } else {
        await db.medicalProcess.create({
          data: {
            fileId,
            // No medical exam recorded yet: store only what was entered; the result stays Pending until recorded.
            center: centerName?.trim() || null,
            result: "Pending",
            expiryDate: parseSafeDate(expiryDate) || null,
            metadata: updatedMeta,
          },
        });
      }

      await db.workflowEvent.create({
        data: {
          fileId,
          stage: "FIT_CARD",
          status: statusVal,
          completedBy: session.user.name,
          completedAt: new Date(),
          data: {
            fitCardNumber: fitCardNumber || "",
            centerName: centerName || "",
            fitCardStatus: statusVal,
            fitCardOffice: fitCardOffice || "",
            fitCardUpdate: fitCardUpdate || new Date().toISOString(),
            expiryDate: expiryDate || "",
            remarks: remarks || "",
            officeStatus: officeStatus || "Done",
            hasPhysicalCard: Boolean(hasPhysicalCard),
            verificationStatus: statusVal === "Pending" ? "Pending" : "Completed / Verified",
          },
        },
      });

      revalidatePath(`/file/${id}`);
      revalidatePath("/candidates");
      revalidatePath("/dashboard");

      return NextResponse.json({ ok: true, message: `Medical Fit Card updated to ${statusVal}!` });
    }

    // 3.5 Update Police Clearance
    if (action === "update-police") {
      const { applicationNumber, applicationDate, issueDate, expiryDate, result, status, certificateKey } = z.object({
        applicationNumber: z.string().nullish(),
        applicationDate: z.string().nullish(),
        issueDate: z.string().nullish(),
        expiryDate: z.string().nullish(),
        result: z.string().nullish(),
        status: z.string().nullish(),
        certificateKey: z.string().nullish(),
      }).parse(body);

      if (!result || !result.trim()) {
        throw new AppError("UNPROCESSABLE", "Police clearance result is required.", 422);
      }
      const policeResult = result.trim();
      const policeClear = /clear|verified|approved|pass/i.test(policeResult) && !/not|un|fail|reject|pending|adverse|adverse/i.test(policeResult);
      const policeStatus = status?.trim() || (policeClear ? "Approved" : "Pending");

      const safeAppNo = applicationNumber?.trim() || `PCC-${file.fileNo}`;
      const existingPcc = await db.policeClearance.findFirst({ where: { fileId } });

      const policeData = {
        applicationNumber: safeAppNo,
        applicationDate: parseSafeDate(applicationDate) || existingPcc?.applicationDate || new Date(),
        issueDate: parseSafeDate(issueDate) || existingPcc?.issueDate || null,
        // Police clearance is valid for 180 days from the date it was issued.
        expiryDate: parseSafeDate(expiryDate) || (parseSafeDate(issueDate) ? new Date(parseSafeDate(issueDate)!.getTime() + 180 * 86400000) : existingPcc?.expiryDate || null),
        result: policeResult,
        status: policeStatus,
        certificateKey: certificateKey || existingPcc?.certificateKey || null,
      };

      try {
        if (existingPcc) {
          await db.policeClearance.update({ where: { id: existingPcc.id }, data: policeData });
        } else {
          await db.policeClearance.create({ data: { fileId, ...policeData } });
        }
      } catch (error) {
        rethrowUnique(error, `Police clearance application number "${safeAppNo}" is already used by another file.`);
      }

      const policeAdvanced = policeClear ? await advanceFile(db, file, "Payment") : false;

      return NextResponse.json({ ok: true, message: policeAdvanced ? "Police Clearance certificate saved and moved to Payment stage!" : "Police Clearance details saved." });
    }

    // 4. Record Payment
    if (action === "record-payment") {
      const idempotencyKey = request.headers.get("idempotency-key") || request.headers.get("x-idempotency-key") || "";
      const payment = await recordDeposit({
        fileId, candidateId: file.candidateId, amount: body.amount,
        type: body.type?.trim() || "Payment Deposit", method: body.method || "Cash",
        reference: body.reference || undefined, voucher: typeof body.documentUrl === "string" && body.documentUrl.startsWith("data:") ? body.documentUrl : undefined,
        fileName: body.fileName || undefined,
      }, idempotencyKey, session);
      return NextResponse.json({ ok: true, message: "Payment recorded successfully. Update the processing stage separately when its requirements are complete.", data: payment });
    }

    // 4.5 Update Takamul Skill Test
    if (action === "update-takamul") {
      const {
        certificateNumber,
        registrationNumber,
        examDate,
        passingDate,
        presentDate,
        expiryDate,
        expireDate,
        centerDistrict,
        status,
        reportStatus,
        doneBy,
        visaProfession,
        takamulProfession,
        occupation,
        remarks,
      } = z.object({
        certificateNumber: z.string().nullish(),
        registrationNumber: z.string().nullish(),
        examDate: z.string().nullish(),
        passingDate: z.string().nullish(),
        presentDate: z.string().nullish(),
        expiryDate: z.string().nullish(),
        expireDate: z.string().nullish(),
        centerDistrict: z.string().nullish(),
        status: z.string().nullish(),
        reportStatus: z.string().nullish(),
        doneBy: z.string().nullish(),
        visaProfession: z.string().nullish(),
        takamulProfession: z.string().nullish(),
        occupation: z.string().nullish(),
        remarks: z.string().nullish(),
      }).parse(body);

      if (!reportStatus || !reportStatus.trim()) {
        throw new AppError("UNPROCESSABLE", "Takamul report status is required.", 422);
      }
      const takamulReport = reportStatus.trim();
      const takamulPassed = /^pass(ed)?$/i.test(takamulReport);
      const existing = await db.takamulProcess.findFirst({ where: { fileId } });

      const safeCertNo = certificateNumber?.trim() || existing?.certificateNumber || null;
      if (takamulPassed && !safeCertNo) {
        throw new AppError("UNPROCESSABLE", "Takamul certificate number is required for a passed test.", 422);
      }
      const safeRegNo = registrationNumber?.trim() || existing?.registrationNumber || null;
      const parsedExamDate = parseSafeDate(examDate || passingDate) || existing?.examDate || null;
      const parsedExpiryDate = parseSafeDate(expiryDate || expireDate) ?? existing?.expiryDate ?? null;
      const parsedPresentDate = parseSafeDate(presentDate) || parsedExamDate;
      const safeOccupation = occupation?.trim() || takamulProfession?.trim() || visaProfession?.trim() || file.profession || null;

      const takamulData = {
        certificateNumber: safeCertNo,
        examDate: parsedExamDate,
        presentDate: parsedPresentDate,
        expiryDate: parsedExpiryDate,
        registrationNumber: safeRegNo,
        centerDistrict: centerDistrict || "Dhaka",
        status: status || "Present",
        reportStatus: takamulReport,
        doneBy: doneBy || "Office",
        visaProfession: safeOccupation,
        takamulProfession: safeOccupation,
        remarks: remarks || "",
      };

      try {
        if (existing) {
          await db.takamulProcess.update({ where: { id: existing.id }, data: takamulData });
        } else {
          await db.takamulProcess.create({ data: { fileId, ...takamulData } });
        }
      } catch (error) {
        rethrowUnique(error, "Takamul registration or certificate number is already used by another file.");
      }

      const takamulAdvanced = takamulPassed ? await advanceFile(db, file, "Mofa") : false;

      return NextResponse.json({ ok: true, message: takamulAdvanced ? "Takamul skill certificate saved and moved to Visa / MOFA stage!" : "Takamul skill test details saved." });
    }

    // 4.5. Update Dubai / Europe MOHRE Labor Approval & Offer Letter
    if (action === "update-approval" || action === "update-labor-approval") {
      const { applicationNo, laborCardNo, offerLetterStatus, approvalStatus, companyName, remarks } = z.object({
        applicationNo: z.string().nullish(),
        laborCardNo: z.string().nullish(),
        offerLetterStatus: z.string().nullish(),
        approvalStatus: z.string().nullish(),
        companyName: z.string().nullish(),
        remarks: z.string().nullish(),
      }).parse(body);

      assertFileOpen(file);
      const safeAppNo = applicationNo?.trim();
      if (!safeAppNo) throw new AppError("UNPROCESSABLE", "Labor approval application number is required.", 422);
      const safeStatus = allowedStatus(approvalStatus, APPROVAL_STATUSES, "Approval status");

      // 1. Create or update WorkflowEvent for Labor Approval
      const existingEvent = await db.workflowEvent.findFirst({
        where: {
          fileId,
          stage: { in: ["LABOR_APPROVAL", "Approval Application", "Labor Approval"] },
        },
        orderBy: { createdAt: "desc" },
      });

      const eventData = {
        applicationNo: safeAppNo,
        laborCardNo: laborCardNo?.trim() || "",
        offerLetterStatus: offerLetterStatus?.trim() || "",
        approvalStatus: safeStatus,
        companyName: companyName || "",
        remarks: remarks || "",
      };

      if (existingEvent) {
        await db.workflowEvent.update({
          where: { id: existingEvent.id },
          data: {
            status: safeStatus,
            completedBy: session.user.name,
            completedAt: new Date(),
            data: eventData,
          },
        });
      } else {
        await db.workflowEvent.create({
          data: {
            fileId,
            stage: "Approval Application",
            status: safeStatus,
            completedBy: session.user.name,
            completedAt: new Date(),
            data: eventData,
          },
        });
      }

      if (companyName?.trim()) await db.processingFile.update({ where: { id: fileId }, data: { company: companyName.trim() } });
      // 3. Move forward to "E-Visa Stamping" only once the approval is actually granted.
      const approvalAdvanced = safeStatus === "Approved" ? await advanceFile(db, file, "E-Visa Stamping") : false;

      return NextResponse.json({
        ok: true,
        message: approvalAdvanced ? "MOHRE Labor Approval saved and moved to E-Visa Stamping stage!" : "MOHRE Labor Approval saved.",
      });
    }

    // 5. Update Visa / MOFA / E-Visa
    if (action === "update-visa" || action === "update-mofa" || action === "update-evisa") {
      const { visaNumber, mofaNumber, uidNumber, uidNo, visaStatus, status, issueDate, expiryDate, sponsorName } = z.object({
        visaNumber: z.string().nullish(),
        mofaNumber: z.string().nullish(),
        uidNumber: z.string().nullish(),
        uidNo: z.string().nullish(),
        visaStatus: z.string().nullish(),
        status: z.string().nullish(),
        issueDate: z.string().nullish(),
        expiryDate: z.string().nullish(),
        sponsorName: z.string().nullish(),
      }).parse(body);

      assertFileOpen(file);
      const isMofa = action === "update-mofa";
      const resolvedStatus = allowedStatus(status || visaStatus, isMofa ? MOFA_STATUSES : VISA_STATUSES, isMofa ? "MOFA status" : "Visa status");
      const safeVisaNo = visaNumber?.trim() || "";
      const safeMofaNo = mofaNumber?.trim() || "";
      if (isMofa && !safeMofaNo) throw new AppError("UNPROCESSABLE", "MOFA number is required.", 422);
      if (!isMofa && !safeVisaNo) throw new AppError("UNPROCESSABLE", "Visa number is required.", 422);
      const parsedIssue = parseSafeDate(issueDate) || null;
      const parsedExpiry = parseSafeDate(expiryDate) || null;
      if (!isMofa && (!parsedIssue || !parsedExpiry)) throw new AppError("UNPROCESSABLE", "Visa issue date and expiry date are required.", 422);
      if (isMofa && !parsedIssue && !parseSafeDate(body.submitDate)) throw new AppError("UNPROCESSABLE", "MOFA submission date is required.", 422);

      if (action === "update-mofa") {
        const existingMofa = await db.mofaProcess.findFirst({ where: { fileId } });
        if (existingMofa) {
          await db.mofaProcess.update({
            where: { id: existingMofa.id },
            data: { mofaNumber: safeMofaNo, status: resolvedStatus, doneDate: /approved|done/i.test(resolvedStatus) ? parseSafeDate(body.doneDate) || new Date() : null, submitDate: parseSafeDate(body.submitDate) || parsedIssue },
          });
        } else {
          await db.mofaProcess.create({
            data: { fileId, mofaNumber: safeMofaNo, status: resolvedStatus, doneDate: /approved|done/i.test(resolvedStatus) ? parseSafeDate(body.doneDate) || new Date() : null, submitDate: parseSafeDate(body.submitDate) || parsedIssue },
          });
        }

        // A completed MOFA extends the medical validity from 60 to 90 days after the examination.
        if (/approved|done|complete|valid/i.test(resolvedStatus)) {
          const med = await db.medicalProcess.findFirst({ where: { fileId }, orderBy: { createdAt: "desc" }, select: { id: true, testDate: true } });
          if (med?.testDate) await db.medicalProcess.update({ where: { id: med.id }, data: { expiryDate: new Date(med.testDate.getTime() + 90 * 86400000) } });
        }
      }

      if (!isMofa) {
        const issueAt = parsedIssue as Date, expiryAt = parsedExpiry as Date;
        const existingVisa = await db.visaProcess.findFirst({ where: { fileId } });
        if (existingVisa) {
          await db.visaProcess.update({
            where: { id: existingVisa.id },
            data: {
              visaNumber: safeVisaNo,
              status: resolvedStatus,
              issueDate: issueAt,
              expiryDate: expiryAt,
            },
          });
        } else {
          await db.visaProcess.create({
            data: {
              fileId,
              visaNumber: safeVisaNo,
              status: resolvedStatus,
              issueDate: issueAt,
              expiryDate: expiryAt,
            },
          });
        }

        // Record WorkflowEvent
        await db.workflowEvent.create({
          data: {
            fileId,
            stage: "E-Visa Stamping",
            status: resolvedStatus,
            completedBy: session.user.name,
            completedAt: new Date(),
            data: {
              visaNumber: safeVisaNo,
              uidNumber: uidNumber || uidNo || "",
              sponsorName: sponsorName || "",
              issueDate: issueAt.toISOString(),
              expiryDate: expiryAt.toISOString(),
            },
          },
        });

      }
      // Forward-only, and only when the step is actually complete: MOFA -> Biometrics, visa/e-visa -> Manpower.
      const stepDone = isMofa ? /^(approved|done|completed|valid)$/i.test(resolvedStatus) : /^(approved|issued|stamped|done)$/i.test(resolvedStatus);
      const nextStage = isMofa ? "Biometrics" : "Manpower";
      const visaAdvanced = stepDone ? await advanceFile(db, file, nextStage) : false;

      return NextResponse.json({ ok: true, message: visaAdvanced ? (isMofa ? "MOFA updated and moved to Biometrics stage!" : "Visa & Entry Permit updated and moved to Manpower Clearance stage!") : (isMofa ? "MOFA details saved." : "Visa & Entry Permit details saved.") });
    }

    // 6. Update BMET Manpower Clearance
    if (action === "update-manpower") {
      const { reference, status, company, profession, remarks, documentId } = z.object({
        reference: z.string().nullish(),
        status: z.string().nullish(),
        company: z.string().nullish(),
        profession: z.string().nullish(),
        remarks: z.string().nullish(),
        documentId: z.string().nullish(),
      }).parse(body);

      assertFileOpen(file);
      const resolvedStatus = allowedStatus(status, MANPOWER_STATUSES, "Manpower status");
      const mpApproved = resolvedStatus === "Approved";
      const existingMp = await db.manpowerProcess.findFirst({ where: { fileId } });
      const mpReference = reference?.trim() || existingMp?.reference || "";
      if (!mpReference) throw new AppError("UNPROCESSABLE", "Manpower (BMET) reference number is required.", 422);
      if (existingMp) {
        await db.manpowerProcess.update({
          where: { id: existingMp.id },
          data: {
            reference: mpReference,
            status: resolvedStatus,
            company: company || file.company || existingMp.company || null,
            profession: profession || file.profession || existingMp.profession || null,
            ...(mpApproved ? { approvedAt: new Date() } : {}),
          },
        });
      } else {
        await db.manpowerProcess.create({
          data: {
            fileId,
            reference: mpReference,
            company: company || file.company || null,
            profession: profession || file.profession || null,
            status: resolvedStatus,
            submittedAt: new Date(),
            approvedAt: mpApproved ? new Date() : null,
          },
        });
      }

      const mpAdvanced = mpApproved ? await advanceFile(db, file, "Flight") : false;

      return NextResponse.json({ ok: true, message: mpAdvanced ? "BMET Manpower clearance approved and moved to Flight stage!" : "BMET Manpower clearance details saved." });
    }

    // 7. Update Flight
    if (action === "update-flight" || action === "book-flight") {
      const { airline, flightNumber, departureDate, arrivalDate, departureAirport, destination, ticketNumber, baggage, pnr } = z.object({
        airline: z.string().nullish(),
        flightNumber: z.string().nullish(),
        departureDate: z.string().nullish(),
        pnr: z.string().nullish(),
        arrivalDate: z.string().nullish(),
        departureAirport: z.string().nullish(),
        destination: z.string().nullish(),
        ticketNumber: z.string().nullish(),
        baggage: z.string().nullish(),
      }).parse(body);

      assertFileOpen(file);
      const flightStatus = body.status ? allowedStatus(String(body.status), FLIGHT_STATUSES, "Flight status") : "Scheduled";
      const manpowerIdx = STAGE_ORDER.indexOf("Manpower");
      const curIdx = STAGE_ORDER.indexOf(file.currentStage || "");
      if (curIdx >= 0 && curIdx < manpowerIdx) throw new AppError("PREREQUISITE_INCOMPLETE", "Manpower clearance must be completed before the flight is booked.", 409);
      const parsedDep = parseSafeDate(departureDate);
      if (!parsedDep || !flightNumber?.trim() || !airline?.trim()) throw new AppError("INVALID_FLIGHT", "Enter the airline, flight number and departure date/time from the ticket.", 422);

      const existingPassenger = body._projectionFlightId ? await db.flightPassenger.findUnique({
        where: { flightId_fileId: { flightId: String(body._projectionFlightId), fileId } },
      }) : null;
      const flightData = {
        flightNo: flightNumber.trim(), airline: airline.trim(),
        departureAt: parsedDep, arrivalAt: parseSafeDate(arrivalDate) || null, departureAirport: departureAirport?.trim() || "", destination: destination?.trim() || file.country || "",
        status: flightStatus, pnr: pnr || null,
      };
      const flight = existingPassenger
        ? await db.flight.update({ where: { id: existingPassenger.flightId }, data: flightData })
        : await db.flight.create({ data: flightData });
      if (existingPassenger) await db.flightPassenger.update({ where: { flightId_fileId: { flightId: flight.id, fileId } }, data: { ticketNo: ticketNumber?.trim() || null, baggage: baggage?.trim() || null } });
      if (!existingPassenger) await db.flightPassenger.create({ data: { fileId, flightId: flight.id, ticketNo: ticketNumber?.trim() || null, baggage: baggage?.trim() || null } });

      if (flightStatus !== "Cancelled") {
        await db.processingFile.update({
          where: { id: fileId },
          data: { currentStage: "Flight", status: "COMPLETED" },
        });
      }

      return NextResponse.json({ ok: true, message: "Flight scheduled and candidate dossier completed!" });
    }

    // 13. Create Candidate Note / Price Remark
    if (action === "create-note") {
      const { title, description, price, docName, docSize, fileData } = z.object({
        title: z.string().min(1, "Note title is required"),
        description: z.string().nullish(),
        price: z.union([z.string(), z.number()]).nullish(),
        docName: z.string().nullish(),
        docSize: z.string().nullish(),
        fileData: z.string().nullish(),
      }).parse(body);

      if (fileData && fileData.length > MAX_NOTE_FILE_BYTES * 1.37) {
        throw new AppError("PAYLOAD_TOO_LARGE", "Attached file is too large (maximum 2 MB).", 413);
      }

      if (fileData) {
        const m = /^data:([a-z0-9.+\/-]+);base64,([A-Za-z0-9+\/=\s]*)$/i.exec(fileData);
        if (!m || !NOTE_FILE_MIME_ALLOWLIST.includes(m[1].toLowerCase())) {
          throw new AppError("UNSUPPORTED_MEDIA_TYPE", "Attached file must be a PDF, JPEG, PNG, WebP or plain-text file.", 415);
        }
        if (Math.floor(m[2].length * 0.75) > MAX_NOTE_FILE_BYTES) throw new AppError("PAYLOAD_TOO_LARGE", "Attached file is too large (maximum 2 MB).", 413);
      }

      const parsedPrice = typeof price === "string" ? parseFloat(price.replace(/[^0-9.]/g, "")) : Number(price) || 0;

      const event = await db.workflowEvent.create({
        data: {
          fileId,
          stage: "CANDIDATE_NOTE",
          status: title.trim(),
          completedBy: session.user.name,
          data: {
            title: title.trim(),
            description: description?.trim() || "",
            price: parsedPrice,
            fileName: docName || null,
            fileSize: docSize || null,
            fileData: fileData || null,
            authorRole: (session.user as any).role || "Officer Desk",
            createdAt: new Date().toISOString(),
          },
        },
      });

      return NextResponse.json({ ok: true, message: `Note "${title}" saved successfully!`, data: event });
    }

    // 14. Delete Candidate Note
    if (action === "delete-note") {
      const { noteId } = z.object({ noteId: z.string() }).parse(body);
      // Only notes that belong to THIS file may be removed (other event types hold financial/audit data).
      const removed = await db.workflowEvent.deleteMany({ where: { id: noteId, fileId, stage: "CANDIDATE_NOTE" } });
      if (removed.count === 0) return NextResponse.json({ ok: false, error: "Note not found on this file." }, { status: 404 });
      return NextResponse.json({ ok: true, message: "Note removed successfully." });
    }

    // 15. Update Custom Pipeline Stage
    if (action === "update-custom-stage") {
      const { stageCode, stageName, verificationStatus, formData } = z.object({
        stageCode: z.string().min(1),
        stageName: z.string().nullish(),
        verificationStatus: z.string().nullish(),
        formData: z.record(z.string(), z.any()).nullish(),
      }).parse(body);

      // System event types must never be rewritten through the custom-stage form.
      if (/^(CANDIDATE_NOTE|DISCOUNT_REQUEST|FINANCIAL_PACKAGE|FIT_CARD|MOFA_SUBMISSION|VISA_STAMPING)$/.test(stageCode)) {
        return NextResponse.json({ ok: false, error: "This stage cannot be edited as a custom stage." }, { status: 422 });
      }
      const statusVal = verificationStatus?.trim() || "Completed / Verified";
      const customData = (formData || {}) as any;

      const existingEvent = await db.workflowEvent.findFirst({
        where: {
          fileId,
          stage: stageCode,
        },
        orderBy: { createdAt: "desc" },
      });

      if (existingEvent) {
        await db.workflowEvent.update({
          where: { id: existingEvent.id },
          data: {
            status: statusVal,
            completedBy: session.user.name,
            completedAt: new Date(),
            data: customData,
          },
        });
      } else {
        await db.workflowEvent.create({
          data: {
            fileId,
            stage: stageCode,
            status: statusVal,
            completedBy: session.user.name,
            completedAt: new Date(),
            data: customData,
          },
        });
      }

      revalidatePath(`/file/${id}`);
      revalidatePath("/candidates");
      revalidatePath("/dashboard");

      return NextResponse.json({
        ok: true,
        message: `${stageName || "Custom stage"} details saved successfully!`,
      });
    }

    return NextResponse.json({ ok: false, error: "Unknown action" }, { status: 400 });
  } catch (error) {
    return errorResponse(error);
  }
}
