import { readWorkflowHistory } from "@/features/workflow-history/read";
import { mutateWorkflowHistory, historyActions } from "@/features/workflow-history/mutate";
import { stageKeyFor } from "@/lib/workflow-history";
import { projectWorkflowHistory } from "@/features/workflow-history/project";
import { workflowDocumentCategories } from "@/lib/workflow-document-category";
import { recordDeposit } from "@/features/payments/service";
import { withApiAccess } from "@/lib/api-access";
export const GET = withApiAccess("files/[id]", GETHandler);
export const PATCH = withApiAccess("files/[id]", PATCHHandler);
import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { Prisma } from "@prisma/client";
import { getSession } from "@/lib/session";
import { z } from "zod";
import { AppError, errorResponse } from "@/lib/errors";
import { toAppRole } from "@/lib/roles";
import { requireFilePermission, isSuperAdmin } from "@/lib/authorization";
import { getWorkflow, transitionFile } from "@/features/workflow/service";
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

async function GETHandler(_: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await getSession();
    if (!session) throw new AppError("UNAUTHORIZED", "Sign in is required.", 401);

    const { id } = await params;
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

    let file = await prisma.processingFile.findUnique({
      where: { id },
      include: fileInclude,
    });

    if (!file) {
      file = await prisma.processingFile.findFirst({
        where: { fileNo: id },
        include: fileInclude,
      });
    }

    // Resolve existing dossiers only. A read request must never convert a lead,
    // create a candidate or open a processing file as a side effect.
    if (!file) {
      file = await prisma.processingFile.findFirst({
        where: { candidate: { OR: [{ id }, { candidateNo: id }, { calls: { some: { OR: [{ id }, { leadNo: id }] } } }, { interviews: { some: { id } } }] } },
        include: fileInclude,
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
        agentRecord = await prisma.agent.findFirst({
          where: {
            OR: [
              { name: { contains: resolvedAgentName } },
              { code: { contains: resolvedAgentName } },
            ],
          },
          select: { id: true, name: true, code: true, phone: true, district: true },
        });
      }
    } catch {}

    const paymentsList = (file.payments || []).map((p) => ({ ...p, amount: Number(p.amount), refunds: p.refunds.map(r => ({ ...r, amount: Number(r.amount) })) }));
    const totalPaid = paymentsList.reduce((sum, p) => sum + (["PAID", "PARTIAL"].includes(p.status) ? Math.max(0, p.amount - p.refunds.filter(r => ["Refunded", "Completed"].includes(r.status)).reduce((total, r) => total + r.amount, 0)) : 0), 0);
    const isDubai = /dubai|uae/i.test(file.country || "");

    // Default country package lookup if candidate package is not yet specified
    let defaultCountryPrice = isDubai ? 300000 : 350000;
    try {
      const dbCountry = await prisma.country.findFirst({
        where: {
          OR: [
            { name: { contains: file.country || "" } },
            { code: { contains: file.country || "" } },
          ],
        },
        include: {
          packages: {
            where: { active: true },
            orderBy: [{ isDefault: "desc" }, { price: "asc" }],
          },
        },
      });
      if (dbCountry?.packages?.[0]?.price) {
        defaultCountryPrice = Number(dbCountry.packages[0].price);
      }
    } catch {}

    const grossPackage = file.contractPackage !== null && file.contractPackage !== undefined
      ? Number(file.contractPackage)
      : defaultCountryPrice;
    const discount = Number(file.discount || 0);
    const packageCost = Math.max(0, grossPackage - discount); // Net agreed package for candidate ledger
    const dueAmount = Math.max(0, packageCost - totalPaid);
    const advanceAmount = Math.max(0, totalPaid - packageCost);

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

    // Dynamically resolve target processing file
    let file = await db.processingFile.findUnique({
      where: { id },
      include: { candidate: true },
    });

    if (!file) {
      file = await db.processingFile.findFirst({
        where: { fileNo: id },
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
        },
        include: { candidate: true },
      });
    }

    if (!file) {
      const workCall = await db.workCall.findFirst({
        where: { OR: [{ id }, { leadNo: id }] },
        include: { candidate: { include: { files: { take: 1 } } } },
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

      const updated = await db.processingFile.update({
        where: { id: file.id },
        data: {
          ...(parsed.contractPackage !== undefined ? { contractPackage: parsed.contractPackage } : {}),
          ...(parsed.discount !== undefined ? { discount: parsed.discount } : {}),
          ...(parsed.packageTitle !== undefined ? { packageTitle: parsed.packageTitle ? parsed.packageTitle.trim() : null } : {}),
        },
      });

      // Synchronize with candidate's lead record if available
      if (file.candidateId && parsed.contractPackage !== undefined) {
        await db.workCall.updateMany({
          where: { candidateId: file.candidateId },
          data: { proposedRate: String(parsed.contractPackage) },
        }).catch(() => {});
      }

      // If Super Admin updated the discount, auto-resolve any pending discount requests
      if (parsed.discount !== undefined) {
        await db.workflowEvent.updateMany({
          where: {
            fileId: file.id,
            stage: "DISCOUNT_REQUEST",
            status: "PENDING",
          },
          data: {
            status: "APPROVED",
            completedBy: session.user.name,
            completedAt: new Date(),
          },
        }).catch(() => {});
      }

      // Record WorkflowEvent for complete audit trail
      await db.workflowEvent.create({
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
      }).catch(() => {});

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

      const eventData = (requestEvent.data as any) || {};
      const discountToApply = parsed.approvedDiscount !== undefined 
        ? parsed.approvedDiscount 
        : Number(eventData.requestedDiscount || 0);

      if (parsed.decision === "APPROVE") {
        await db.processingFile.update({
          where: { id: file.id },
          data: {
            discount: discountToApply,
          },
        });

        await db.workflowEvent.update({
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
      const parsedIssue = parseSafeDate(issueDate) || new Date("2022-01-01");
      const parsedExpiry = parseSafeDate(expiryDate) || new Date("2032-01-01");
      const status = verificationStatus || "Verified";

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

      // 1. Update Candidate passportNo & bio data if provided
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

      await db.candidate.update({
        where: { id: file.candidateId },
        data: candidateUpdate,
      }).catch(() => {});

      if (resolvedName) {
        await db.workCall.updateMany({
          where: { candidateId: file.candidateId },
          data: { fullName: resolvedName },
        }).catch(() => {});
      }

      // 2. Link Document if provided or found
      let docId = documentId || undefined;
      if (!docId && !historyHandled) {
        const latestDoc = await db.document.findFirst({
          where: { fileId, type: { contains: "Passport" } },
          orderBy: { createdAt: "desc" },
          select: { id: true },
        });
        if (latestDoc) docId = latestDoc.id;
      }

      // 3. Check for conflicting passport on another file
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

      // Upsert Passport Process with full remarks metadata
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

      if (docId) {
        await db.document.update({
          where: { id: docId },
          data: { status: "VERIFIED", number: cleanPassport },
        }).catch(() => {});
      }

      // 4. Move File to Medical Stage
      await db.processingFile.update({
        where: { id: fileId },
        data: { currentStage: "Medical", status: "ACTIVE" },
      });

      revalidatePath(`/file/${id}`);
      revalidatePath("/candidates");
      revalidatePath("/dashboard");

      return NextResponse.json({ ok: true, message: "Passport details saved and candidate advanced to Medical stage!" });
    }

    // 3. Update Medical
    if (action === "update-medical") {
      const { result, medicalCenter, centerName, testDate, expiryDate, tenFingerDone, pictureCollected, medicalSlip, remarks } = z.object({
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

      const resolvedResult = result || "FIT";
      const normResult = /unfit|failed/i.test(resolvedResult) ? "Unfit" : /^(fit|passed)$/i.test(resolvedResult) ? "Fit" : resolvedResult;

      const parsedTestDate = parseSafeDate(testDate) || new Date();
      const existingMed = await db.medicalProcess.findFirst({ where: { fileId } });

      if (existingMed) {
        await db.medicalProcess.update({
          where: { id: existingMed.id },
          data: {
            center: centerName || medicalCenter || "Ibn Sina GCC Medical Center, Dhaka",
            result: normResult,
            testDate: parsedTestDate,
            expiryDate: parseSafeDate(expiryDate) || new Date(parsedTestDate.getTime() + 90 * 86400000),
            isReMedical: Number(body._historyAttemptCount || 1) > 1,
            metadata: {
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
            center: centerName || medicalCenter || "Ibn Sina GCC Medical Center, Dhaka",
            result: normResult,
            testDate: parsedTestDate,
            expiryDate: parseSafeDate(expiryDate) || new Date(parsedTestDate.getTime() + 90 * 86400000),
            isReMedical: Number(body._historyAttemptCount || 1) > 1,
            metadata: {
              tenFingerDone: Boolean(tenFingerDone),
              pictureCollected: Boolean(pictureCollected),
              medicalSlip: Boolean(medicalSlip),
              remarks: remarks || "",
              fitCardStatus: normResult,
            },
          },
        });
      }

      // Next stage
      const nextStage = /saudi/i.test(file.country)
        ? (normResult === "Fit" ? "Police Clearance" : "Hold File")
        : (normResult === "Fit" ? "Payment" : "Hold File");

      await db.processingFile.update({
        where: { id: fileId },
        data: { currentStage: nextStage, status: "ACTIVE" },
      });

      return NextResponse.json({ ok: true, message: `Medical examination recorded as ${normResult} and moved to ${nextStage}!` });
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
            center: centerName || "Ibn Sina GCC Medical Center, Dhaka",
            result: "Fit",
            testDate: new Date(),
            expiryDate: parseSafeDate(expiryDate) || new Date(Date.now() + 90 * 86400000),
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

      const safeAppNo = applicationNumber?.trim() || `PCC-${file.fileNo}`;
      const existingPcc = await db.policeClearance.findFirst({ where: { fileId } });

      const parsedAppDate = parseSafeDate(applicationDate) || new Date();
      const parsedIssueDate = parseSafeDate(issueDate) || new Date();
      const parsedExpiryDate = parseSafeDate(expiryDate) || new Date(Date.now() + 180 * 24 * 60 * 60 * 1000);

      if (existingPcc) {
        await db.policeClearance.update({
          where: { id: existingPcc.id },
          data: {
            applicationNumber: safeAppNo,
            applicationDate: parsedAppDate,
            issueDate: parsedIssueDate,
            expiryDate: parsedExpiryDate,
            result: result || "Clear / Verified",
            status: status || "Approved",
            certificateKey: certificateKey || `CERT-PCC-${file.candidate.candidateNo}`,
          },
        }).catch(async () => {
          await db.policeClearance.update({
            where: { id: existingPcc.id },
            data: {
              applicationDate: parsedAppDate,
              issueDate: parsedIssueDate,
              expiryDate: parsedExpiryDate,
              result: result || "Clear / Verified",
              status: status || "Approved",
            },
          });
        });
      } else {
        await db.policeClearance.create({
          data: {
            fileId,
            applicationNumber: safeAppNo,
            applicationDate: parsedAppDate,
            issueDate: parsedIssueDate,
            expiryDate: parsedExpiryDate,
            result: result || "Clear / Verified",
            status: status || "Approved",
            certificateKey: certificateKey || `CERT-PCC-${file.candidate.candidateNo}`,
          },
        }).catch(async () => {
          await db.policeClearance.create({
            data: {
              fileId,
              applicationNumber: `${safeAppNo}-${Date.now().toString().slice(-4)}`,
              applicationDate: parsedAppDate,
              issueDate: parsedIssueDate,
              expiryDate: parsedExpiryDate,
              result: result || "Clear / Verified",
              status: status || "Approved",
            },
          });
        });
      }

      await db.processingFile.update({
        where: { id: fileId },
        data: { currentStage: "Payment", status: "ACTIVE" },
      });

      return NextResponse.json({ ok: true, message: "Police Clearance certificate saved and moved to Payment stage!" });
    }

    // 4. Record Payment
    if (action === "record-payment") {
      const idempotencyKey = request.headers.get("idempotency-key") || request.headers.get("x-idempotency-key") || crypto.randomUUID();
      const payment = await recordDeposit({
        fileId, candidateId: file.candidateId, amount: body.amount,
        type: body.type?.trim() || "Payment Deposit", method: body.method || "Cash",
        reference: body.reference || undefined, voucher: body.documentUrl || undefined,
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

      const safeCertNo = certificateNumber?.trim() || `TAK-${Date.now().toString().slice(-7)}`;
      const safeRegNo = registrationNumber?.trim() || `REG-TAK-${Date.now().toString().slice(-6)}`;
      const parsedExamDate = parseSafeDate(examDate || passingDate) || new Date();
      const parsedExpiryDate = parseSafeDate(expiryDate || expireDate);
      const parsedPresentDate = parseSafeDate(presentDate) || parsedExamDate;
      const safeOccupation = occupation?.trim() || takamulProfession?.trim() || visaProfession?.trim() || file.profession || "Electrician";

      const existing = await db.takamulProcess.findFirst({ where: { fileId } });
      if (existing) {
        await db.takamulProcess.update({
          where: { id: existing.id },
          data: {
            certificateNumber: safeCertNo,
            examDate: parsedExamDate,
            presentDate: parsedPresentDate,
            expiryDate: parsedExpiryDate,
            registrationNumber: safeRegNo,
            centerDistrict: centerDistrict || "Dhaka",
            status: status || "Present",
            reportStatus: reportStatus || "Passed",
            doneBy: doneBy || "Office",
            visaProfession: safeOccupation,
            takamulProfession: safeOccupation,
            remarks: remarks || "",
          },
        }).catch(async () => {
          await db.takamulProcess.update({
            where: { id: existing.id },
            data: {
              reportStatus: reportStatus || "Passed",
              status: status || "Present",
            },
          });
        });
      } else {
        await db.takamulProcess.create({
          data: {
            fileId,
            registrationNumber: safeRegNo,
            certificateNumber: safeCertNo,
            examDate: parsedExamDate,
            presentDate: parsedPresentDate,
            expiryDate: parsedExpiryDate,
            centerDistrict: centerDistrict || "Dhaka",
            status: status || "Present",
            reportStatus: reportStatus || "Passed",
            doneBy: doneBy || "Office",
            visaProfession: safeOccupation,
            takamulProfession: safeOccupation,
            remarks: remarks || "",
          },
        }).catch(async () => {
          await db.takamulProcess.create({
            data: {
              fileId,
              registrationNumber: `${safeRegNo}-${Date.now().toString().slice(-3)}`,
              certificateNumber: `${safeCertNo}-${Date.now().toString().slice(-3)}`,
              centerDistrict: centerDistrict || "Dhaka",
              status: status || "Present",
              reportStatus: reportStatus || "Passed",
            },
          });
        });
      }

      await db.processingFile.update({
        where: { id: fileId },
        data: { currentStage: "Mofa", status: "ACTIVE" },
      });

      return NextResponse.json({ ok: true, message: "Takamul skill certificate saved and moved to Visa / MOFA stage!" });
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

      const safeAppNo = applicationNo?.trim() || `MB-${Date.now().toString().slice(-6)}`;
      const safeStatus = approvalStatus?.trim() || "Approved";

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
        offerLetterStatus: offerLetterStatus || "Signed & Verified",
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

      // 3. Move file stage to next stage: "E-Visa Stamping"
      await db.processingFile.update({
        where: { id: fileId },
        data: {
          currentStage: "E-Visa Stamping",
          status: "ACTIVE",
          ...(companyName ? { company: companyName.trim() } : {}),
        },
      });

      return NextResponse.json({
        ok: true,
        message: "MOHRE Labor Approval saved and moved to E-Visa Stamping stage!",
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

      const parsedIssue = parseSafeDate(issueDate) || new Date();
      const parsedExpiry = parseSafeDate(expiryDate) || new Date(Date.now() + 90 * 24 * 60 * 60 * 1000);
      const safeVisaNo = visaNumber?.trim() || `VISA-${Date.now().toString().slice(-6)}`;
      const safeMofaNo = mofaNumber?.trim() || `MOFA-${Date.now().toString().slice(-6)}`;
      const resolvedStatus = status || visaStatus || (action === "update-mofa" ? "Submitted" : "Stamped");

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

      }

      if (action !== "update-mofa") {
        const existingVisa = await db.visaProcess.findFirst({ where: { fileId } });
        if (existingVisa) {
          await db.visaProcess.update({
            where: { id: existingVisa.id },
            data: {
              visaNumber: safeVisaNo,
              status: resolvedStatus,
              issueDate: parsedIssue,
              expiryDate: parsedExpiry,
            },
          });
        } else {
          await db.visaProcess.create({
            data: {
              fileId,
              visaNumber: safeVisaNo,
              status: resolvedStatus,
              issueDate: parsedIssue,
              expiryDate: parsedExpiry,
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
              issueDate: parsedIssue.toISOString(),
              expiryDate: parsedExpiry.toISOString(),
            },
          },
        });

      }
      await db.processingFile.update({
        where: { id: fileId },
        data: { currentStage: "Manpower", status: "ACTIVE" },
      });

      return NextResponse.json({ ok: true, message: "Visa & Entry Permit updated and moved to Manpower Clearance stage!" });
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

      const resolvedStatus = status || "Approved";
      const existingMp = await db.manpowerProcess.findFirst({ where: { fileId } });
      if (existingMp) {
        await db.manpowerProcess.update({
          where: { id: existingMp.id },
          data: {
            reference: reference || existingMp.reference || `BMET-KSA-${file.fileNo.slice(-6)}`,
            status: resolvedStatus,
            company: company || file.company || "Saudi Binladen Group",
            profession: profession || file.profession || "Electrician / Plumber",
            approvedAt: new Date(),
          },
        });
      } else {
        await db.manpowerProcess.create({
          data: {
            fileId,
            reference: reference || `BMET-KSA-${file.fileNo.slice(-6)}`,
            company: company || file.company || "Saudi Binladen Group",
            profession: profession || file.profession || "Electrician / Plumber",
            status: resolvedStatus,
            submittedAt: new Date(),
            approvedAt: new Date(),
          },
        });
      }

      await db.processingFile.update({
        where: { id: fileId },
        data: { currentStage: "Flight", status: "ACTIVE" },
      });

      return NextResponse.json({ ok: true, message: "BMET Manpower clearance approved and moved to Flight stage!" });
    }

    // 7. Update Flight
    if (action === "update-flight" || action === "book-flight") {
      const { airline, flightNumber, departureDate, pnr } = z.object({
        airline: z.string().nullish(),
        flightNumber: z.string().nullish(),
        departureDate: z.string().nullish(),
        pnr: z.string().nullish(),
      }).parse(body);

      const parsedDep = parseSafeDate(departureDate) || new Date(Date.now() + 5 * 24 * 60 * 60 * 1000);

      const existingPassenger = body._projectionFlightId ? await db.flightPassenger.findUnique({
        where: { flightId_fileId: { flightId: String(body._projectionFlightId), fileId } },
      }) : null;
      const flightData = {
        flightNo: flightNumber || "SV-803", airline: airline || "Saudia Airlines",
        departureAt: parsedDep, departureAirport: "DAC", destination: file.country || "Destination",
        status: body.status || "Scheduled", pnr: pnr || null,
      };
      const flight = existingPassenger
        ? await db.flight.update({ where: { id: existingPassenger.flightId }, data: flightData })
        : await db.flight.create({ data: flightData });
      if (!existingPassenger) await db.flightPassenger.create({ data: { fileId, flightId: flight.id, ticketNo: `TKT-${crypto.randomUUID()}` } });

      await db.processingFile.update({
        where: { id: fileId },
        data: { currentStage: "Flight", status: "COMPLETED" },
      });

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
      await db.workflowEvent.delete({ where: { id: noteId } }).catch(() => {});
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
