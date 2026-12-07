import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { AppError } from "@/lib/errors";
import type { HandoverType, HandoverMode, HandoverStatus, HandoverItemStatus } from "@prisma/client";

export type CreateHandoverItemInput = {
  candidateId: string;
  passportNumber: string;
  candidateName?: string;
  fileId?: string;
  expectedReturn?: string | Date | null;
  takenReason?: string | null;
  returnDate?: string | Date | null;
  isTransfer?: boolean;
};

export type CreateHandoverInput = {
  handoverType: HandoverType;
  handoverMode: HandoverMode;
  takerName: string;
  takerPhone: string;
  takerDesignation?: string | null;
  takerNid?: string | null;
  takenAt: string | Date;
  expectedReturn?: string | Date | null;
  takenReason?: string | null;
  returnDate?: string | Date | null;
  remarks?: string | null;
  allowTransfer?: boolean;
  items: CreateHandoverItemInput[];
};

export type ListHandoversParams = {
  search?: string;
  passportNo?: string;
  status?: string;
  page?: number;
  pageSize?: number;
};

/**
 * Generates sequential Handover Number like PH-008/26 (collision-free)
 */
export async function generateHandoverNo(tx?: any): Promise<string> {
  const db = tx || prisma;
  const currentYear = new Date().getFullYear();
  const yearSuffix = String(currentYear).slice(-2); // e.g. "26"

  const existing = await db.passportHandover.findMany({
    where: {
      handoverNo: {
        endsWith: `/${yearSuffix}`,
      },
    },
    select: { handoverNo: true },
  });

  let maxSeq = 0;
  for (const item of existing) {
    const match = item.handoverNo.match(/^PH-(\d+)\/\d+$/);
    if (match) {
      const num = parseInt(match[1], 10);
      if (!isNaN(num) && num > maxSeq) {
        maxSeq = num;
      }
    }
  }

  const nextSeq = maxSeq + 1;
  const seqStr = String(nextSeq).padStart(3, "0"); // e.g. "001", "008"
  return `PH-${seqStr}/${yearSuffix}`;
}

function candidateDeskWhere(officerId?: string) {
  if (!officerId) return null;
  return {
    OR: [
      { assignedToId: officerId },
      { files: { some: { assignedToId: officerId } } },
    ],
  };
}

function handoverDeskWhere(officerId?: string) {
  if (!officerId) return null;
  return {
    items: {
      some: {
        candidate: {
          OR: [
            { assignedToId: officerId },
            { files: { some: { assignedToId: officerId } } },
          ],
        },
      },
    },
  };
}

/**
 * Searches candidates by passport, name, or phone, reporting availability
 */
export async function searchAvailablePassports(q: string, officerId?: string) {
  const trimmed = q.trim();
  if (!trimmed || trimmed.length < 2) return [];

  const cleanPhone = trimmed.replace(/[^0-9]/g, "");
  const textConditions: any[] = [
    { passportNo: { contains: trimmed } },
    { fullName: { contains: trimmed } },
    { candidateNo: { contains: trimmed } },
    { phone: { contains: trimmed } },
    { phones: { some: { phone: { contains: trimmed } } } },
    { files: { some: { fileNo: { contains: trimmed } } } },
  ];

  if (cleanPhone.length >= 3 && cleanPhone !== trimmed) {
    textConditions.push({ phone: { contains: cleanPhone } });
    textConditions.push({ phones: { some: { phone: { contains: cleanPhone } } } });
  }

  const textFilter = { OR: textConditions };

  const deskFilter = candidateDeskWhere(officerId);
  const whereClause = deskFilter
    ? { AND: [textFilter, deskFilter] }
    : textFilter;

  const candidates = await prisma.candidate.findMany({
    where: whereClause,
    take: 15,
    select: {
      id: true,
      candidateNo: true,
      fullName: true,
      phone: true,
      passportNo: true,
      preferredCountry: true,
      files: {
        take: 1,
        select: { id: true, fileNo: true, country: true },
      },
      passportHandovers: {
        where: { status: "PENDING" },
        take: 1,
        include: {
          handover: {
            select: { id: true, handoverNo: true, takerName: true, takerPhone: true, takenAt: true, takenReason: true },
          },
        },
      },
    },
  });

  return candidates.map((cand) => {
    const activeHandover = cand.passportHandovers[0];
    return {
      candidateId: cand.id,
      candidateNo: cand.candidateNo,
      fullName: cand.fullName,
      phone: cand.phone,
      passportNumber: cand.passportNo || "N/A",
      country: cand.preferredCountry || cand.files[0]?.country || "General",
      fileId: cand.files[0]?.id || null,
      fileNo: cand.files[0]?.fileNo || null,
      isHandedOut: Boolean(activeHandover),
      activeHandover: activeHandover
        ? {
            handoverId: activeHandover.handoverId,
            itemId: activeHandover.id,
            handoverNo: activeHandover.handover.handoverNo,
            takerName: activeHandover.handover.takerName,
            takerPhone: activeHandover.handover.takerPhone,
            takenAt: activeHandover.handover.takenAt,
            takenReason: activeHandover.takenReason || activeHandover.handover.takenReason || "In Transit",
          }
        : null,
    };
  });
}

/**
 * List all passport handovers with filters & pagination
 */
export async function listPassportHandovers(
  params: ListHandoversParams = {},
  officerId?: string
) {
  const page = Math.max(1, Number(params.page) || 1);
  const pageSize = Math.max(1, Math.min(100, Number(params.pageSize) || 10));
  const skip = (page - 1) * pageSize;

  const andClauses: any[] = [];

  const deskScope = handoverDeskWhere(officerId);
  if (deskScope) {
    andClauses.push(deskScope);
  }

  // Status Filter
  if (params.status && params.status !== "ALL" && params.status !== "All Status") {
    andClauses.push({ status: params.status });
  }

  // Search by Handover No, Taker details, Candidate Name, Phone, or Passport No
  if (params.search && params.search.trim()) {
    const term = params.search.trim();
    andClauses.push({
      OR: [
        { handoverNo: { contains: term } },
        { takerName: { contains: term } },
        { takerPhone: { contains: term } },
        { takerDesignation: { contains: term } },
        {
          items: {
            some: {
              OR: [
                { candidateName: { contains: term } },
                { passportNumber: { contains: term } },
                { candidate: { fullName: { contains: term } } },
                { candidate: { phone: { contains: term } } },
              ],
            },
          },
        },
      ],
    });
  }

  // Passport Number Search
  if (params.passportNo && params.passportNo.trim()) {
    const pTerm = params.passportNo.trim();
    andClauses.push({
      items: {
        some: {
          OR: [
            { passportNumber: { contains: pTerm } },
            { candidateName: { contains: pTerm } },
          ],
        },
      },
    });
  }

  const whereClause: any = andClauses.length > 0 ? { AND: andClauses } : {};
  const metricsWhereClause: any = deskScope || {};

  const [total, records, allCounts] = await Promise.all([
    prisma.passportHandover.count({ where: whereClause }),
    prisma.passportHandover.findMany({
      where: whereClause,
      skip,
      take: pageSize,
      orderBy: { createdAt: "desc" },
      include: {
        items: {
          include: {
            candidate: {
              select: { id: true, candidateNo: true, fullName: true, phone: true, passportNo: true },
            },
          },
        },
      },
    }),
    prisma.passportHandover.groupBy({
      by: ["status"],
      _count: { id: true },
      where: metricsWhereClause,
    }),
  ]);

  const metrics = {
    total: 0,
    handedOver: 0,
    partiallyCollected: 0,
    collected: 0,
    permanent: 0,
  };

  for (const group of allCounts) {
    metrics.total += group._count.id;
    if (group.status === "HANDED_OVER") metrics.handedOver = group._count.id;
    if (group.status === "PARTIALLY_COLLECTED") metrics.partiallyCollected = group._count.id;
    if (group.status === "COLLECTED") metrics.collected = group._count.id;
    if (group.status === "PERMANENT") metrics.permanent = group._count.id;
  }

  // Format list items with counts as shown in screenshot
  const data = records.map((record) => {
    const collectedCount = record.items.filter((i) => i.status === "COLLECTED").length;
    const rejectedCount = record.items.filter((i) => i.status === "REJECTED_OR_LOST").length;
    const pendingCount = record.items.filter((i) => i.status === "PENDING").length;
    const permanentCount = record.items.filter((i) => i.status === "PERMANENT").length;

    // Type display label
    let typeLabel = "Single";
    if (record.handoverType === "GROUP") {
      typeLabel = record.handoverMode === "PERMANENT" ? "Permanent Group" : "Group";
    } else {
      typeLabel = record.handoverMode === "PERMANENT" ? "Permanent Single" : "Single";
    }

    // Passports summary text: e.g. "0 collected · 0 rejected · 3 pending" or "1 permanent"
    let passportsSummary = "";
    if (record.handoverMode === "PERMANENT") {
      passportsSummary = `${permanentCount} permanent`;
    } else {
      passportsSummary = `${collectedCount} collected · ${rejectedCount} rejected · ${pendingCount} pending`;
    }

    return {
      id: record.id,
      handoverNo: record.handoverNo,
      handoverType: record.handoverType,
      handoverMode: record.handoverMode,
      typeLabel,
      takerName: record.takerName,
      takerPhone: record.takerPhone,
      takerDesignation: record.takerDesignation,
      takenAt: record.takenAt,
      expectedReturn: record.expectedReturn,
      takenReason: record.takenReason,
      returnDate: record.returnDate,
      status: record.status,
      remarks: record.remarks,
      passportsSummary,
      counts: {
        total: record.items.length,
        collected: collectedCount,
        rejected: rejectedCount,
        pending: pendingCount,
        permanent: permanentCount,
      },
      items: record.items.map((it) => ({
        id: it.id,
        candidateId: it.candidateId,
        candidateNo: it.candidate?.candidateNo || "",
        candidateName: it.candidateName || it.candidate?.fullName || "Unknown",
        passportNumber: it.passportNumber,
        expectedReturn: it.expectedReturn || record.expectedReturn,
        takenReason: it.takenReason || record.takenReason,
        returnDate: it.returnDate || record.returnDate,
        status: it.status,
        returnedAt: it.returnedAt,
        returnRemarks: it.returnRemarks,
      })),
      createdAt: record.createdAt,
    };
  });

  return {
    data,
    meta: {
      total,
      page,
      pageSize,
      totalPages: Math.ceil(total / pageSize) || 1,
    },
    metrics,
  };
}

/**
 * Create a new Passport Handover
 */
export async function createPassportHandover(
  input: CreateHandoverInput,
  createdById?: string,
  officerId?: string
) {
  if (!input.takerName || !input.takerPhone) {
    throw new Error("Taker Name and Taker Phone are required.");
  }
  if (!input.items || input.items.length === 0) {
    throw new Error("At least one candidate passport must be selected.");
  }

  // Strict desk scope validation for processing officers
  if (officerId) {
    const candidateIds = Array.from(
      new Set(input.items.map((i) => i.candidateId).filter(Boolean))
    );

    if (candidateIds.length !== input.items.length) {
      throw new AppError(
        "FORBIDDEN",
        "Access Denied: Every passport must be linked to a candidate assigned to your desk.",
        403
      );
    }

    const allowedCount = await prisma.candidate.count({
      where: {
        id: { in: candidateIds },
        OR: [
          { assignedToId: officerId },
          { files: { some: { assignedToId: officerId } } },
        ],
      },
    });

    if (allowedCount !== candidateIds.length) {
      throw new AppError(
        "FORBIDDEN",
        "Access Denied: You can only create passport handover for candidates assigned to your desk.",
        403
      );
    }
  }

  // Never trust the client-supplied passport number: derive it from the candidate record.
  const dbCandidates = await prisma.candidate.findMany({
    where: { id: { in: input.items.map((i) => i.candidateId).filter(Boolean) } },
    select: { id: true, passportNo: true },
  });
  const candidatePassport = new Map(dbCandidates.map((c) => [c.id, c.passportNo]));
  input = {
    ...input,
    items: input.items.map((item) => {
      if (!candidatePassport.has(item.candidateId)) {
        throw new AppError("NOT_FOUND", "Candidate not found.", 404);
      }
      const onRecord = candidatePassport.get(item.candidateId)?.trim();
      return { ...item, passportNumber: onRecord || item.passportNumber };
    }),
  };

  const passportNumbers = input.items.map((i) => (i.passportNumber ?? "").trim()).filter(Boolean);
  if (passportNumbers.length !== input.items.length) {
    throw new AppError("VALIDATION_ERROR", "Every item needs a passport number.", 422);
  }

  // Execute in an atomic transaction to ensure safe concurrency and avoid double-dispatch
  for (let attempt = 0; ; attempt++) {
    try {
      return await createHandoverTx(input, passportNumbers, createdById, officerId);
    } catch (e) {
      if (attempt < 4 && (e as { code?: string })?.code === "P2002") continue;
      throw e;
    }
  }
}

async function createHandoverTx(
  input: CreateHandoverInput,
  passportNumbers: string[],
  createdById?: string,
  officerId?: string
) {
  return await prisma.$transaction(async (tx) => {
    // Safety check inside the transaction: only PENDING items, scoped to the same desk as the caller.
    const activeItems = await tx.passportHandoverItem.findMany({
      where: {
        passportNumber: { in: passportNumbers },
        status: "PENDING",
        ...(officerId ? { candidate: candidateDeskWhere(officerId)! } : {}),
      },
      include: {
        handover: {
          select: { id: true, handoverNo: true, takerName: true, status: true, handoverMode: true },
        },
      },
    });

    if (activeItems.length > 0 && !input.allowTransfer) {
      const first = activeItems[0];
      throw new AppError(
        "CONFLICT",
        `Passport "${first.passportNumber}" is already handed out under ${first.handover.handoverNo} to "${first.handover.takerName}". Please collect it or enable Chain Transfer to re-assign custody.`,
        409
      );
    }

    const handoverNo = await generateHandoverNo(tx);

    const transferNotes: string[] = [];
    if (activeItems.length > 0 && input.allowTransfer) {
      for (const oldItem of activeItems) {
        // 1. Mark previous handover item as COLLECTED with transfer audit remark
        await tx.passportHandoverItem.update({
          where: { id: oldItem.id },
          data: {
            status: "COLLECTED",
            returnedAt: new Date(),
            returnedById: createdById || null,
            returnRemarks: `Direct chain transfer to ${input.takerName.trim()} (${input.takerPhone.trim()}) under ${handoverNo} for ${input.takenReason || "next assignment"}.`,
          },
        });

        transferNotes.push(
          `Passport ${oldItem.passportNumber} transferred from ${oldItem.handover.handoverNo} (${oldItem.handover.takerName})`
        );

        // 2. Re-evaluate and update old parent handover's overall status
        const remainingPending = await tx.passportHandoverItem.count({
          where: {
            handoverId: oldItem.handoverId,
            status: "PENDING",
          },
        });
        const collectedItems = await tx.passportHandoverItem.count({
          where: {
            handoverId: oldItem.handoverId,
            status: "COLLECTED",
          },
        });

        let updatedOldStatus: HandoverStatus = oldItem.handover.status;
        if (oldItem.handover.handoverMode === "PERMANENT") {
          updatedOldStatus = "PERMANENT";
        } else if (remainingPending === 0 && collectedItems > 0) {
          updatedOldStatus = "COLLECTED";
        } else if (collectedItems > 0 && remainingPending > 0) {
          updatedOldStatus = "PARTIALLY_COLLECTED";
        }

        await tx.passportHandover.update({
          where: { id: oldItem.handoverId },
          data: {
            status: updatedOldStatus,
            returnDate: remainingPending === 0 ? new Date() : undefined,
          },
        });
      }
    }

    // Overall status
    const initialStatus: HandoverStatus =
      input.handoverMode === "PERMANENT" ? "PERMANENT" : "HANDED_OVER";

    const initialItemStatus: HandoverItemStatus =
      input.handoverMode === "PERMANENT" ? "PERMANENT" : "PENDING";

    const finalRemarks = [
      input.remarks?.trim() || null,
      transferNotes.length > 0 ? `[Chain Transfer: ${transferNotes.join("; ")}]` : null,
    ]
      .filter(Boolean)
      .join(" | ");

    const handover = await tx.passportHandover.create({
      data: {
        handoverNo,
        handoverType: input.handoverType,
        handoverMode: input.handoverMode,
        takerName: input.takerName.trim(),
        takerPhone: input.takerPhone.trim(),
        takerDesignation: input.takerDesignation?.trim() || null,
        takerNid: input.takerNid?.trim() || null,
        takenAt: input.takenAt ? new Date(input.takenAt) : new Date(),
        expectedReturn: input.expectedReturn ? new Date(input.expectedReturn) : null,
        takenReason: input.takenReason?.trim() || null,
        returnDate: input.returnDate ? new Date(input.returnDate) : null,
        status: initialStatus,
        remarks: finalRemarks || null,
        createdById: createdById || null,
        items: {
          create: input.items.map((item) => ({
            candidateId: item.candidateId,
            fileId: item.fileId || null,
            passportNumber: item.passportNumber.trim(),
            candidateName: item.candidateName?.trim() || null,
            expectedReturn: item.expectedReturn ? new Date(item.expectedReturn) : null,
            takenReason: item.takenReason?.trim() || null,
            returnDate: item.returnDate ? new Date(item.returnDate) : null,
            status: initialItemStatus,
          })),
        },
      },
      include: {
        items: true,
      },
    });

    return handover;
  });
}

/**
 * Collect / Return items from a handover
 */
export async function collectPassportItems(
  handoverId: string,
  collections: {
    itemId: string;
    status?: HandoverItemStatus;
    returnRemarks?: string;
    returnedAt?: string | Date;
  }[],
  returnedById?: string,
  officerId?: string
) {
  const handover = await prisma.passportHandover.findUnique({
    where: { id: handoverId },
    include: {
      items: {
        include: {
          candidate: {
            select: {
              id: true,
              assignedToId: true,
              createdById: true,
              files: { select: { assignedToId: true } },
            },
          },
        },
      },
    },
  });

  if (!handover) {
    throw new Error("Handover record not found.");
  }

  const isOwnItem = (it: (typeof handover.items)[number]) => {
    const c = it.candidate;
    return Boolean(c && (c.assignedToId === officerId || c.files.some((f) => f.assignedToId === officerId)));
  };
  if (officerId && !handover.items.some(isOwnItem)) {
    throw new AppError(
      "FORBIDDEN",
      "Access Denied: You cannot collect or update another officer's passport handover.",
      403
    );
  }

  const now = new Date();

  // Every item must belong to THIS handover and still be pending; status must be a known value.
  const ownItems = new Map(handover.items.map((it) => [it.id, it]));
  const allowedStatuses = ["COLLECTED", "REJECTED_OR_LOST"];
  for (const c of collections) {
    const item = ownItems.get(c.itemId);
    if (!item) throw new Error("Selected passport does not belong to this handover.");
    if (officerId && !isOwnItem(item)) {
      throw new AppError("FORBIDDEN", "Access Denied: You can only collect passports of your own assigned candidates.", 403);
    }
    if (item.status !== "PENDING") throw new Error("This passport has already been collected or closed.");
    if (c.status && !allowedStatuses.includes(c.status as string)) throw new Error(`Invalid collection status "${c.status}".`);
  }

  return await prisma.$transaction(async (tx) => {
    // Update specified items
    for (const c of collections) {
      await tx.passportHandoverItem.update({
        where: { id: c.itemId },
        data: {
          status: c.status || "COLLECTED",
          returnedAt: c.returnedAt ? new Date(c.returnedAt) : now,
          returnRemarks: c.returnRemarks || null,
          returnedById: returnedById || null,
        },
      });
    }

    // Refresh items to calculate new overall handover status
    const updatedItems = await tx.passportHandoverItem.findMany({
      where: { handoverId },
    });

    const total = updatedItems.length;
    const collected = updatedItems.filter((i) => i.status === "COLLECTED").length;
    const pending = updatedItems.filter((i) => i.status === "PENDING").length;

    let newOverallStatus: HandoverStatus = handover.status;
    if (handover.handoverMode === "PERMANENT") {
      newOverallStatus = "PERMANENT";
    } else if (pending === 0 && collected > 0) {
      newOverallStatus = "COLLECTED";
    } else if (collected > 0 && pending > 0) {
      newOverallStatus = "PARTIALLY_COLLECTED";
    } else if (pending === total) {
      newOverallStatus = "HANDED_OVER";
    }

    const updatedHandover = await tx.passportHandover.update({
      where: { id: handoverId },
      data: {
        status: newOverallStatus,
        returnDate: pending === 0 ? now : handover.returnDate,
      },
      include: { items: true },
    });

    return updatedHandover;
  });
}

/**
 * Delete a handover
 */
export async function deletePassportHandover(
  handoverId: string,
  officerId?: string,
  actor?: { userId?: string; role?: string }
) {
  const handover = await prisma.passportHandover.findUnique({
    where: { id: handoverId },
    include: {
      items: {
        include: {
          candidate: {
            select: {
              assignedToId: true,
              files: { select: { assignedToId: true } },
            },
          },
        },
      },
    },
  });

  if (!handover) {
    throw new AppError("NOT_FOUND", "Handover record not found.", 404);
  }

  if (officerId) {
    const isDeskOwner =
      handover.items.length > 0 &&
      handover.items.every((it) => {
        const c = it.candidate;
        if (!c) return false;
        return (
          c.assignedToId === officerId ||
          c.files.some((f) => f.assignedToId === officerId)
        );
      });

    if (!isDeskOwner) {
      throw new AppError(
        "FORBIDDEN",
        "Access Denied: You can only delete passport handovers for candidates assigned to your desk.",
        403
      );
    }
  }

  // officerId is undefined only for super admins.
  if (officerId && handover.items.some((it) => it.status === "PENDING")) {
    throw new AppError(
      "CONFLICT",
      "This handover still has passports out (pending). Collect them before deleting.",
      409
    );
  }

  return await prisma.$transaction(async (tx) => {
    const deleted = await tx.passportHandover.delete({ where: { id: handoverId } });
    await tx.auditLog.create({
      data: {
        userId: actor?.userId ?? null,
        role: actor?.role ?? null,
        module: "Passport Handover",
        recordId: handoverId,
        action: "DELETE",
        oldValue: {
          handoverNo: handover.handoverNo,
          status: handover.status,
          takerName: handover.takerName,
          items: handover.items.map((i) => ({ passportNumber: i.passportNumber, status: i.status })),
        },
        correlationId: randomUUID(),
      },
    });
    return deleted;
  });
}
