import { buildChallanProfile } from "./challan";
import { prisma } from "@/lib/prisma";

export type EmbassyCandidateItem = {
  fileId: string;
  fileNo: string;
  candidateId: string;
  fullName: string;
  candidateNo: string;
  phone: string;
  photoUrl?: string;
  country: string;
  profession: string;
  currentStage: string;
  passportNumber: string;
  passportExpiry?: string;
  isPassportValid: boolean;
  isPassportExpired: boolean;
  passportStatus: "Valid" | "Expired" | "Missing";
  medicalStatus: string;
  isMedicalFit: boolean;
  isMedicalExpired: boolean;
  fitCardNumber?: string;
  mofaNumber?: string;
  isMofaDone: boolean;
  mofaRequired: boolean;
  mofaStatus: "Allocated" | "Missing";
  policeStatus?: string;
  takamulStatus?: string;
  isReadyForEmbassy: boolean;
  missingRequirements: string[];
  docStatus: "READY" | "MISSING_DOCS" | "EXPIRED" | "AT_EMBASSY" | "STAMPED" | "RETURNED";
  submissionStatus: "READY" | "AT_EMBASSY" | "STAMPED" | "RETURNED" | "NOT_READY";
  isReSubmission?: boolean;
  wasPreviouslyRejected?: boolean;
  embassyRejectionCount: number;
  embassySubmissionCount: number;
  embassyHistory: Array<{
    id: string;
    batchNo: string;
    centerName: string;
    submissionDate?: string;
    status: string;
    returnDate?: string;
    stampedDate?: string;
    remarks?: string;
  }>;
  currentBatchNo?: string;
  currentBatchId?: string;
  submittedAt?: string;
  assignedOfficerName?: string;
  assignedToId?: string;
};

export function embassyCandidateDeskWhere(officerId?: string) {
  if (!officerId) return null;
  return {
    OR: [
      { assignedToId: officerId },
      { candidate: { assignedToId: officerId } },
    ],
  };
}

export function embassyBatchDeskWhere(officerId?: string) {
  if (!officerId) return null;
  return {
    OR: [
      { createdById: officerId },
      {
        items: {
          some: {
            file: {
              OR: [
                { assignedToId: officerId },
                { candidate: { assignedToId: officerId } },
              ],
            },
          },
        },
      },
    ],
  };
}

export async function getEmbassyCandidates(params: {
  country?: string;
  q?: string;
  readiness?: "all" | "ready" | "pending" | "missing" | "expired" | "at_embassy" | "stamped" | "returned" | "rejected";
  officerId?: string;
}): Promise<EmbassyCandidateItem[]> {
  const { country, q, readiness, officerId } = params;

  const andClauses: any[] = [];

  if (readiness === "returned" || readiness === "rejected") {
    andClauses.push({
      OR: [
        { status: "REJECTED" },
        { currentStage: { contains: "Reject" } },
        { currentStage: { contains: "Return" } },
        { embassyBatchItems: { some: { status: { in: ["RETURNED", "REJECTED"] } } } },
      ],
    });
  } else {
    // Every candidate file is eligible; no document requirements apply.
  }

  if (country && country !== "All") {
    if (country.toLowerCase().includes("saudi")) {
      andClauses.push({ country: { in: ["Saudi Arabia", "KSA", "Saudi"] } });
    } else if (country.toLowerCase().includes("dubai")) {
      andClauses.push({ country: { in: ["Dubai", "UAE", "United Arab Emirates"] } });
    } else {
      andClauses.push({ country: { contains: country } });
    }
  }

  const deskFilter = embassyCandidateDeskWhere(officerId);
  if (deskFilter) {
    andClauses.push(deskFilter);
  }

  if (q && q.trim()) {
    const term = q.trim();
    andClauses.push({
      OR: [
        { fileNo: { contains: term } },
        { candidate: { fullName: { contains: term } } },
        { candidate: { phone: { contains: term } } },
        { candidate: { passportNo: { contains: term } } },
        { passport: { passportNumber: { contains: term } } },
        { mofa: { some: { mofaNumber: { contains: term } } } },
      ],
    });
  }

  const where = andClauses.length > 0 ? { AND: andClauses } : {};

  const files = await prisma.processingFile.findMany({
    where,
    include: {
      candidate: {
        include: {
          assignedTo: { select: { id: true, name: true } },
        },
      },
      assignedTo: { select: { id: true, name: true } },
      passport: true,
      medical: { orderBy: { createdAt: "desc" }, take: 1 },
      mofa: { orderBy: { createdAt: "desc" }, take: 1 },
      takamul: { orderBy: { createdAt: "desc" }, take: 1 },
      police: { orderBy: { createdAt: "desc" }, take: 1 },
      visas: { orderBy: { createdAt: "desc" }, take: 1 },
      embassyBatchItems: {
        include: { batch: true },
        orderBy: { createdAt: "desc" },
      },
    },
    orderBy: { updatedAt: "desc" },
    take: 500,
  });

  const candidates: EmbassyCandidateItem[] = files.map((f: any) => {
    const passportNo = f.passport?.passportNumber || f.candidate?.passportNo || "";
    const hasPassport = Boolean(passportNo && passportNo.length >= 6);
    const passportExpiryDate = f.passport?.expiryDate ? new Date(f.passport.expiryDate) : null;
    const now = new Date();
    const isPassportExpired = Boolean(passportExpiryDate && passportExpiryDate < now);
    const isPassportValid = hasPassport && !isPassportExpired;
    const passportStatus: "Valid" | "Expired" | "Missing" = isPassportExpired
      ? "Expired"
      : hasPassport
      ? "Valid"
      : "Missing";

    const latestMed = f.medical?.[0];
    const medResult = latestMed?.result || "";
    const hasMedical = Boolean(latestMed);
    const medExpiryDate = latestMed?.expiryDate ? new Date(latestMed.expiryDate) : null;
    const isMedicalExpired = Boolean(medExpiryDate && medExpiryDate < now);
    const isMedicalFit = /fit/i.test(medResult) && !/unfit/i.test(medResult) && !isMedicalExpired;
    const isMedicalUnfit = /unfit/i.test(medResult);

    const medMeta = (latestMed?.metadata as Record<string, any>) || {};
    const fitCardNumber = medMeta.fitCardNumber || medMeta.fitCardStatus;

    const latestMofa = f.mofa?.[0];
    const mofaNo = latestMofa?.mofaNumber;
    const isMofaDone = Boolean(mofaNo && mofaNo.trim());
    const mofaStatus: "Allocated" | "Missing" = isMofaDone ? "Allocated" : "Missing";

    const latestPolice = f.police?.[0];
    const policeStatus = latestPolice?.result || latestPolice?.status;

    const latestTakamul = f.takamul?.[0];
    const takamulStatus = latestTakamul?.reportStatus || latestTakamul?.status;

    const missing: string[] = [];
    if (!hasPassport) missing.push("Missing Passport");
    else if (isPassportExpired) missing.push("Passport Expired");

    if (!hasMedical) missing.push("Missing Medical");
    else if (isMedicalExpired) missing.push("Medical Expired");
    else if (isMedicalUnfit) missing.push("Medical UNFIT");
    else if (!isMedicalFit) missing.push("Medical Pending");

    // MOFA is a Saudi-only requirement; other destinations clear on passport + medical.
    const mofaRequired = /saudi|ksa/i.test(f.country || "");
    if (mofaRequired && !isMofaDone) missing.push("Missing MOFA");

    const isReady = true; // No document requirements: every candidate can be bundled.

    const batchItems = (f.embassyBatchItems as any[]) || [];
    const latestBatchItem = batchItems[0];
    const rejectionItems = batchItems.filter((it: any) => it.status === "RETURNED" || it.status === "REJECTED");
    const embassyRejectionCount = rejectionItems.length;
    const embassySubmissionCount = batchItems.length;
    const wasPreviouslyRejected = Boolean(
      embassyRejectionCount > 0 ||
      (f.currentStage && f.currentStage.toLowerCase().includes("reject")) ||
      f.status === "REJECTED"
    );

    const embassyHistory = batchItems.map((it: any) => ({
      id: it.id,
      batchNo: it.batch?.batchNo || "N/A",
      centerName: it.batch?.centerName || "Embassy",
      submissionDate: it.batch?.submissionDate ? it.batch.submissionDate.toISOString().slice(0, 10) : undefined,
      status: it.status,
      returnDate: it.returnDate ? it.returnDate.toISOString().slice(0, 10) : undefined,
      stampedDate: it.stampedDate ? it.stampedDate.toISOString().slice(0, 10) : undefined,
      remarks: it.remarks || it.batch?.remarks || undefined,
    }));

    let submissionStatus: EmbassyCandidateItem["submissionStatus"] = "NOT_READY";
    let docStatus: EmbassyCandidateItem["docStatus"] = "MISSING_DOCS";
    let isReSubmission = false;

    if (latestBatchItem && latestBatchItem.batch?.status === "AT_EMBASSY" && latestBatchItem.status === "SUBMITTED") {
      submissionStatus = "AT_EMBASSY";
      docStatus = "AT_EMBASSY";
    } else if (latestBatchItem && (latestBatchItem.status === "STAMPED" || latestBatchItem.batch?.status === "STAMPED")) {
      submissionStatus = "STAMPED";
      docStatus = "STAMPED";
    } else if (isReady) {
      // All requirements met (Valid Passport, Fit Medical, Allocated MOFA)
      submissionStatus = "READY";
      docStatus = "READY";
      if (wasPreviouslyRejected) {
        isReSubmission = true;
      }
    } else if (isPassportExpired || isMedicalExpired) {
      submissionStatus = wasPreviouslyRejected ? "RETURNED" : "NOT_READY";
      docStatus = "EXPIRED";
    } else if (wasPreviouslyRejected) {
      submissionStatus = "RETURNED";
      docStatus = missing.length > 0 ? "MISSING_DOCS" : "RETURNED";
    } else {
      submissionStatus = "NOT_READY";
      docStatus = "MISSING_DOCS";
    }

    return {
      fileId: f.id,
      fileNo: f.fileNo,
      candidateId: f.candidate.id,
      fullName: f.candidate.fullName,
      candidateNo: f.candidate.candidateNo,
      phone: f.candidate.phone,
      photoUrl: f.candidate.photoUrl || undefined,
      country: f.country,
      profession: f.profession || f.candidate.profession || "General Labor",
      currentStage: f.currentStage,
      passportNumber: passportNo,
      passportExpiry: f.passport?.expiryDate ? f.passport.expiryDate.toISOString().slice(0, 10) : undefined,
      isPassportValid,
      isPassportExpired,
      passportStatus,
      medicalStatus: medResult || (hasMedical ? "Pending" : "Missing"),
      isMedicalFit,
      isMedicalExpired,
      fitCardNumber: fitCardNumber ? String(fitCardNumber) : undefined,
      mofaNumber: mofaNo || undefined,
      isMofaDone,
      mofaRequired,
      mofaStatus,
      policeStatus: policeStatus || undefined,
      takamulStatus: takamulStatus || undefined,
      isReadyForEmbassy: isReady,
      missingRequirements: missing,
      docStatus,
      submissionStatus,
      isReSubmission,
      wasPreviouslyRejected,
      embassyRejectionCount,
      embassySubmissionCount,
      embassyHistory,
      currentBatchNo: latestBatchItem?.batch?.batchNo,
      currentBatchId: latestBatchItem?.batchId,
      submittedAt: latestBatchItem?.batch?.submissionDate
        ? latestBatchItem.batch.submissionDate.toISOString().slice(0, 10)
        : undefined,
      assignedOfficerName: f.assignedTo?.name || f.candidate?.assignedTo?.name || "Unassigned",
      assignedToId: f.assignedToId || f.candidate?.assignedToId || undefined,
    };
  });

  if (readiness === "ready") {
    return candidates.filter((c) => c.submissionStatus === "READY");
  }
  if (readiness === "at_embassy") {
    return candidates.filter((c) => c.submissionStatus === "AT_EMBASSY");
  }
  if (readiness === "stamped") {
    return candidates.filter((c) => c.submissionStatus === "STAMPED");
  }
  if (readiness === "returned" || readiness === "rejected") {
    return candidates.filter((c) => c.wasPreviouslyRejected || c.submissionStatus === "RETURNED" || c.docStatus === "RETURNED");
  }
  if (readiness === "missing" || readiness === "pending") {
    return candidates.filter((c) => c.docStatus === "MISSING_DOCS" && c.submissionStatus !== "STAMPED" && c.submissionStatus !== "AT_EMBASSY");
  }
  if (readiness === "expired") {
    return candidates.filter((c) => c.docStatus === "EXPIRED" && c.submissionStatus !== "STAMPED" && c.submissionStatus !== "AT_EMBASSY");
  }

  // By default (readiness === "all"), exclude candidates already STAMPED or currently AT_EMBASSY
  // because candidates whose visa is already stamped have completed embassy processing
  // and must not be re-bundled into a new embassy submission batch.
  return candidates.filter(
    (c) => c.submissionStatus !== "STAMPED" && c.submissionStatus !== "AT_EMBASSY"
  );
}

export async function listEmbassyBatches(params?: {
  country?: string;
  status?: string;
  q?: string;
  officerId?: string;
}) {
  const andClauses: any[] = [];

  if (params?.country && params.country !== "All") {
    if (params.country.toLowerCase().includes("saudi")) {
      andClauses.push({ country: { in: ["Saudi Arabia", "KSA", "Saudi"] } });
    } else if (params.country.toLowerCase().includes("dubai")) {
      andClauses.push({ country: { in: ["Dubai", "UAE", "United Arab Emirates"] } });
    } else {
      andClauses.push({ country: { contains: params.country } });
    }
  }

  if (params?.status && params.status !== "ALL") {
    andClauses.push({ status: params.status });
  }

  if (params?.q && params.q.trim()) {
    const q = params.q.trim();
    andClauses.push({
      OR: [
        { batchNo: { contains: q } },
        { centerName: { contains: q } },
        { tokenNumber: { contains: q } },
        { submittedBy: { contains: q } },
        {
          items: {
            some: {
              OR: [
                { candidateName: { contains: q } },
                { passportNumber: { contains: q } },
                { mofaNumber: { contains: q } },
              ],
            },
          },
        },
      ],
    });
  }

  const officerId = params?.officerId;
  const deskClause = embassyBatchDeskWhere(officerId);
  if (deskClause) {
    andClauses.push(deskClause);
  }

  const where = andClauses.length > 0 ? { AND: andClauses } : {};

  const batches = await prisma.embassyBatch.findMany({
    where,
    include: {
      items: {
        include: {
          file: {
            include: {
              candidate: {
                include: {
                  assignedTo: { select: { id: true, name: true } },
                },
              },
              assignedTo: { select: { id: true, name: true } },
              passport: true,
              mofa: true,
              medical: { take: 1 },
              workflowEvents: {
                where: { OR: [{ stage: { startsWith: "CUSTOM_" } }, { stage: "__STAGE_RECORD__" }] },
                orderBy: { createdAt: "desc" },
                take: 60,
              },
            },
          },
        },
      },
    },
    orderBy: { submissionDate: "desc" },
    take: 50,
  });
  // Country- and candidate-specific challan content (references + enclosed documents).
  for (const batch of batches as any[]) {
    for (const item of batch.items as any[]) {
      item.challan = buildChallanProfile(item.file || {});
      if (item.file) delete item.file.workflowEvents;
    }
  }

  // Calculate desk-scoped metrics
  const batchDeskClause = deskClause || undefined;
  const itemDeskClause = officerId
    ? {
        file: {
          OR: [
            { assignedToId: officerId },
            { candidate: { assignedToId: officerId } },
          ],
        },
      }
    : undefined;

  const totalBatches = await prisma.embassyBatch.count({
    where: batchDeskClause,
  });

  const activeBatchesCount = await prisma.embassyBatch.count({
    where: {
      status: "AT_EMBASSY",
      items: {
        some: { status: "SUBMITTED" },
      },
      ...(batchDeskClause ? batchDeskClause : {}),
    },
  });

  const passportsAtEmbassy = await prisma.embassyBatchItem.count({
    where: {
      status: "SUBMITTED",
      batch: { status: "AT_EMBASSY" },
      ...(itemDeskClause ? itemDeskClause : {}),
    },
  });

  const totalStamped = await prisma.embassyBatchItem.count({
    where: {
      status: "STAMPED",
      ...(itemDeskClause ? itemDeskClause : {}),
    },
  });

  const totalReturned = await prisma.embassyBatchItem.count({
    where: {
      status: "RETURNED",
      ...(itemDeskClause ? itemDeskClause : {}),
    },
  });

  // Ready candidates count for this officer
  const readyCandidates = await getEmbassyCandidates({
    country: params?.country,
    readiness: "ready",
    officerId,
  });
  const readyCount = readyCandidates.length;

  return {
    batches,
    metrics: {
      readyCount,
      passportsAtEmbassy,
      activeBatchesCount,
      totalStamped,
      totalReturned,
      totalBatches,
    },
  };
}

const BATCH_STATUSES = ["AT_EMBASSY", "STAMPED", "RETURNED", "PARTIAL"] as const;

function isUniqueViolation(err: unknown) {
  return Boolean(err && typeof err === "object" && (err as { code?: string }).code === "P2002");
}

function generateBatchNo() {
  const todayStr = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  const randSuffix = Math.floor(1000 + Math.random() * 9000);
  return `EMB-${todayStr}-${randSuffix}`;
}

export async function createEmbassyBatch(input: {
  centerName: string;
  country?: string;
  submissionDate?: string;
  expectedReturn?: string;
  tokenNumber?: string;
  submittedBy?: string;
  contactPhone?: string;
  docsSummary?: string;
  remarks?: string;
  fileIds: string[];
}, sessionUser?: { id?: string; name?: string }, officerId?: string) {
  if (!Array.isArray(input?.fileIds) || input.fileIds.length === 0) {
    throw new Error("Please select at least 1 candidate to create an embassy submission batch.");
  }
  if (!input.fileIds.every((id) => typeof id === "string" && id.length > 0)) {
    throw new Error("Invalid candidate selection.");
  }
  const fileIds = Array.from(new Set(input.fileIds));

  const submissionDate = input.submissionDate ? new Date(input.submissionDate) : new Date();
  if (Number.isNaN(submissionDate.getTime())) {
    throw new Error("Invalid submission date.");
  }
  const expectedReturn = input.expectedReturn ? new Date(input.expectedReturn) : undefined;
  if (expectedReturn && Number.isNaN(expectedReturn.getTime())) {
    throw new Error("Invalid expected return date.");
  }

  // Strict desk scope validation for processing officers
  if (officerId) {
    const allowedCount = await prisma.processingFile.count({
      where: {
        id: { in: fileIds },
        OR: [
          { assignedToId: officerId },
          { candidate: { assignedToId: officerId } },
        ],
      },
    });

    if (allowedCount !== fileIds.length) {
      throw new Error(
        "Access Denied: You can only create embassy submission batches for candidates assigned to your desk."
      );
    }
  }

  const files = await prisma.processingFile.findMany({
    where: { id: { in: fileIds } },
    include: {
      candidate: true,
      passport: true,
      mofa: { orderBy: { createdAt: "desc" }, take: 1 },
      embassyBatchItems: {
        where: { status: "SUBMITTED", batch: { status: "AT_EMBASSY" } },
        include: { batch: { select: { batchNo: true } } },
      },
    },
  });

  if (files.length !== fileIds.length) {
    throw new Error("Some selected candidates could not be found. Please refresh and try again.");
  }

  const alreadyAtEmbassy = files.filter((f: any) => (f.embassyBatchItems || []).length > 0);
  if (alreadyAtEmbassy.length > 0) {
    const names = alreadyAtEmbassy
      .map((f: any) => `${f.candidate?.fullName || f.fileNo} (${f.embassyBatchItems[0].batch?.batchNo})`)
      .join(", ");
    throw new Error(`These candidates are already at the embassy in another batch: ${names}`);
  }

  const countries = Array.from(new Set(files.map((f: any) => f.country)));
  if (countries.length > 1) {
    throw new Error(
      `Cannot mix destination countries in one batch (${countries.join(", ")}). Create a separate batch per country.`
    );
  }

  const docsSummary =
    input.docsSummary ||
    `Original Passports (${files.length}), Medical Fit Cards (${files.length}), MOFA Slips (${files.length}), Photos (${files.length * 2})`;

  // Batch + file updates + audit trail succeed or fail together.
  // Batch numbers are random, so retry on the (rare) unique-key collision.
  let lastError: unknown;
  for (let attempt = 0; attempt < 5; attempt++) {
    const batchNo = generateBatchNo();
    try {
      return await prisma.$transaction(
        async (tx) => {
          const batch = await tx.embassyBatch.create({
            data: {
              batchNo,
              centerName: input.centerName || "Tasheer VFS Center, Dhaka",
              country: input.country || (countries[0] as string) || "Saudi Arabia",
              submissionDate,
              expectedReturn,
              tokenNumber: input.tokenNumber?.trim() || undefined,
              submittedBy: input.submittedBy?.trim() || sessionUser?.name || "Agency Messenger",
              contactPhone: input.contactPhone?.trim() || undefined,
              status: "AT_EMBASSY",
              candidateCount: files.length,
              docsSummary,
              remarks: input.remarks?.trim() || undefined,
              createdById: sessionUser?.id || undefined,
              items: {
                create: files.map((f: any) => ({
                  fileId: f.id,
                  candidateName: f.candidate.fullName,
                  passportNumber: f.passport?.passportNumber || f.candidate.passportNo || "N/A",
                  mofaNumber: f.mofa?.[0]?.mofaNumber || undefined,
                  profession: f.profession || f.candidate.profession || "General Labor",
                  status: "SUBMITTED",
                })),
              },
            },
            include: { items: true },
          });

          for (const f of files as any[]) {
            const isRejectRecovery =
              f.status === "REJECTED" ||
              Boolean(f.currentStage && f.currentStage.toLowerCase().includes("reject"));

            await tx.processingFile.update({
              where: { id: f.id },
              data: { status: "ACTIVE", currentStage: "Embassy Submission" },
            });

            if (f.candidateId) {
              await tx.candidate.update({
                where: { id: f.candidateId },
                data: { status: "ACTIVE" },
              });
            }

            await tx.fileStatusHistory.create({
              data: {
                fileId: f.id,
                previousStage: f.currentStage || "Embassy Submission",
                newStage: "Embassy Submission",
                previousStatus: f.status,
                newStatus: "ACTIVE",
                reason: isRejectRecovery
                  ? `Re-submitted to Embassy in batch ${batch.batchNo} after document update`
                  : `Submitted to Embassy in batch ${batch.batchNo}`,
                actorId: sessionUser?.id,
              },
            });

            await tx.workflowEvent.create({
              data: {
                fileId: f.id,
                stage: "MOFA_SUBMISSION",
                status: "Submitted to Embassy",
                completedBy: sessionUser?.name || "System",
                completedAt: new Date(),
                data: {
                  embassyBatchId: batch.id,
                  batchNo: batch.batchNo,
                  centerName: batch.centerName,
                  submissionDate: batch.submissionDate.toISOString().slice(0, 10),
                  tokenNumber: batch.tokenNumber || undefined,
                  isReSubmission: isRejectRecovery,
                },
              },
            });
          }

          return batch;
        },
        { timeout: 30000, maxWait: 10000 }
      );
    } catch (err) {
      if (isUniqueViolation(err)) {
        lastError = err;
        continue;
      }
      throw err;
    }
  }
  throw lastError instanceof Error
    ? lastError
    : new Error("Could not generate a unique batch number. Please try again.");
}

export async function updateEmbassyBatch(
  batchId: string,
  input: {
    tokenNumber?: string;
    status?: string;
    remarks?: string;
    stampedItemIds?: string[];
    returnedItemIds?: string[];
  },
  sessionUser?: { id?: string; name?: string },
  officerId?: string
) {
  if (input.status !== undefined && !(BATCH_STATUSES as readonly string[]).includes(input.status)) {
    throw new Error(`Invalid batch status "${input.status}".`);
  }
  const idList = (value: unknown) => {
    if (value === undefined) return [] as string[];
    if (!Array.isArray(value) || !value.every((v) => typeof v === "string")) {
      throw new Error("Invalid candidate selection.");
    }
    return Array.from(new Set(value as string[]));
  };
  let stampedIds = idList(input.stampedItemIds);
  let returnedIds = idList(input.returnedItemIds);
  if (stampedIds.some((id) => returnedIds.includes(id))) {
    throw new Error("A candidate cannot be stamped and returned at the same time.");
  }

  const batch = await prisma.embassyBatch.findUnique({
    where: { id: batchId },
    include: {
      items: {
        include: {
          file: {
            select: {
              id: true,
              candidateId: true,
              assignedToId: true,
              currentStage: true,
              status: true,
              candidate: { select: { id: true, assignedToId: true } },
            },
          },
        },
      },
    },
  });

  if (!batch) {
    throw new Error("Embassy batch not found.");
  }

  if (officerId) {
    const isOwner =
      batch.createdById === officerId ||
      batch.items.some(
        (it: any) =>
          it.file?.assignedToId === officerId ||
          it.file?.candidate?.assignedToId === officerId
      );
    if (!isOwner) {
      throw new Error(
        "Access Denied: You do not have permission to manage this embassy submission batch."
      );
    }
  }

  // Whole-batch STAMPED / RETURNED only applies to candidates still pending at the embassy,
  // so already-resolved candidates keep their individual outcome.
  const pendingItems = batch.items.filter((it: any) => it.status === "SUBMITTED");
  if (input.status === "STAMPED" && stampedIds.length === 0 && returnedIds.length === 0) {
    stampedIds = pendingItems.map((it: any) => it.id);
  } else if (input.status === "RETURNED" && stampedIds.length === 0 && returnedIds.length === 0) {
    returnedIds = pendingItems.map((it: any) => it.id);
  }

  // Item ids must belong to THIS batch and still be pending (blocks cross-batch tampering and double outcomes)
  const pendingIds = new Set(pendingItems.map((it: any) => it.id));
  if ([...stampedIds, ...returnedIds].some((id) => !pendingIds.has(id))) {
    throw new Error("Some selected candidates are not pending at the embassy in this batch.");
  }

  const hasItemAction = stampedIds.length > 0 || returnedIds.length > 0;
  const now = new Date();

  return prisma.$transaction(
    async (tx) => {
      const dataToUpdate: any = {};
      if (input.tokenNumber !== undefined) dataToUpdate.tokenNumber = input.tokenNumber.trim();
      // Batch remarks are only edited directly; with item actions `remarks` is the rejection reason.
      if (!hasItemAction && input.remarks !== undefined) dataToUpdate.remarks = input.remarks.trim();
      if (!hasItemAction && input.status !== undefined) dataToUpdate.status = input.status;

      const itemById = new Map(batch.items.map((it: any) => [it.id, it]));

      if (stampedIds.length > 0) {
        await tx.embassyBatchItem.updateMany({
          where: { id: { in: stampedIds }, batchId: batch.id, status: "SUBMITTED" },
          data: { status: "STAMPED", stampedDate: now },
        });

        for (const id of stampedIds) {
          const item: any = itemById.get(id);
          await tx.processingFile.update({
            where: { id: item.fileId },
            data: { currentStage: "Manpower", status: "ACTIVE" },
          });
          await tx.fileStatusHistory.create({
            data: {
              fileId: item.fileId,
              previousStage: item.file?.currentStage || "Embassy Submission",
              newStage: "Manpower",
              previousStatus: item.file?.status,
              newStatus: "ACTIVE",
              reason: `Visa stamped by Embassy (batch ${batch.batchNo})`,
              actorId: sessionUser?.id,
            },
          });
          await tx.workflowEvent.create({
            data: {
              fileId: item.fileId,
              stage: "VISA_STAMPING",
              status: "Visa Stamped & Passport Received",
              completedBy: sessionUser?.name || "System",
              completedAt: now,
              data: { batchNo: batch.batchNo, stampedAt: now.toISOString() },
            },
          });
        }
      }

      if (returnedIds.length > 0) {
        const reason = input.remarks?.trim() || "Returned / Rejected by Embassy";
        await tx.embassyBatchItem.updateMany({
          where: { id: { in: returnedIds }, batchId: batch.id, status: "SUBMITTED" },
          data: { status: "RETURNED", returnDate: now, remarks: reason },
        });

        for (const id of returnedIds) {
          const item: any = itemById.get(id);
          await tx.processingFile.update({
            where: { id: item.fileId },
            data: { currentStage: "Embassy Reject", status: "REJECTED" },
          });
          if (item.file?.candidateId) {
            await tx.candidate.update({
              where: { id: item.file.candidateId },
              data: { status: "REJECTED" },
            });
          }
          await tx.fileStatusHistory.create({
            data: {
              fileId: item.fileId,
              previousStage: item.file?.currentStage || "Embassy Submission",
              newStage: "Embassy Reject",
              previousStatus: item.file?.status,
              newStatus: "REJECTED",
              reason: `Returned by Embassy (batch ${batch.batchNo}): ${reason}`,
              actorId: sessionUser?.id,
            },
          });
          await tx.workflowEvent.create({
            data: {
              fileId: item.fileId,
              stage: "VISA_STAMPING",
              status: "Visa Rejected / Returned by Embassy",
              completedBy: sessionUser?.name || "System",
              completedAt: now,
              data: { batchNo: batch.batchNo, reason, returnedAt: now.toISOString() },
            },
          });
        }
      }

      // Recalculate parent batch status from the item outcomes
      if (hasItemAction) {
        const allItems = await tx.embassyBatchItem.findMany({ where: { batchId: batch.id } });
        const allResolved = allItems.every(
          (it) => it.status === "STAMPED" || it.status === "RETURNED" || it.status === "REJECTED"
        );
        if (allResolved && allItems.length > 0) {
          if (allItems.every((it) => it.status === "STAMPED")) dataToUpdate.status = "STAMPED";
          else if (allItems.every((it) => it.status === "RETURNED" || it.status === "REJECTED"))
            dataToUpdate.status = "RETURNED";
          else dataToUpdate.status = "PARTIAL"; // mixed outcome: e.g. 2 stamped, 1 returned
        }
      }

      return tx.embassyBatch.update({
        where: { id: batchId },
        data: dataToUpdate,
        include: { items: true },
      });
    },
    { timeout: 30000, maxWait: 10000 }
  );
}

export async function deleteEmbassyBatch(batchId: string, officerId?: string) {
  const batch = await prisma.embassyBatch.findUnique({
    where: { id: batchId },
    include: {
      items: {
        include: {
          file: {
            select: {
              id: true,
              currentStage: true,
              assignedToId: true,
              candidate: { select: { assignedToId: true } },
            },
          },
        },
      },
    },
  });

  if (!batch) {
    throw new Error("Embassy batch not found.");
  }

  if (officerId) {
    const isOwner =
      batch.createdById === officerId ||
      batch.items.some(
        (it: any) =>
          it.file?.assignedToId === officerId ||
          it.file?.candidate?.assignedToId === officerId
      );
    if (!isOwner) {
      throw new Error(
        "Access Denied: You do not have permission to delete this embassy submission batch."
      );
    }
  }

  return prisma.$transaction(async (tx) => {
    // Stamped candidates were advanced to Manpower by this batch: move them back to Mofa
    for (const item of batch.items) {
      if (item.status === "STAMPED" && item.file?.currentStage === "Manpower") {
        await tx.processingFile.update({
          where: { id: item.fileId },
          data: { currentStage: "Mofa" },
        });
      }
    }

    return tx.embassyBatch.delete({ where: { id: batchId } });
  });
}
