import { withApiAccess } from "@/lib/api-access";
export const GET = withApiAccess("admin/staff-performance", GETHandler);
export const PATCH = withApiAccess("admin/staff-performance", PATCHHandler);

import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { requireSuperAdmin } from "@/lib/authorization";
import { toAppRole } from "@/lib/roles";
import { AppError, errorResponse } from "@/lib/errors";

async function GETHandler(request: Request) {
  try {
    const session = await getSession();
    requireSuperAdmin(session);

    const url = new URL(request.url);
    const dateRange = url.searchParams.get("dateRange") || "today";
    const officeId = url.searchParams.get("officeId");
    const q = url.searchParams.get("q")?.trim().toLowerCase() || "";

    const now = new Date();
    let startDate: Date;

    if (dateRange === "today") {
      startDate = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0);
    } else if (dateRange === "7d") {
      startDate = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    } else if (dateRange === "30d") {
      startDate = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    } else {
      startDate = new Date(0); // All time
    }

    const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0);

    // 1. Fetch all offices for the filter dropdown
    const offices = await prisma.office.findMany({
      where: { status: "ACTIVE" },
      select: { id: true, name: true, code: true, city: true },
      orderBy: { name: "asc" },
    });

    // 2. Fetch all staff users (exclude portal agents)
    const userWhere: any = {
      role: {
        name: {
          notIn: ["AGENT", "Agent Partner", "Agent Portal", "Agent"],
        },
      },
    };

    if (officeId && officeId !== "all") {
      userWhere.officeId = officeId;
    }

    const allStaffUsers = await prisma.user.findMany({
      where: userWhere,
      include: {
        role: true,
        office: true,
        assignedFiles: {
          include: {
            candidate: {
              select: {
                id: true,
                fullName: true,
                phone: true,
                passportNo: true,
                preferredCountry: true,
                candidateNo: true,
              },
            },
          },
          orderBy: { updatedAt: "desc" },
        },
        assignedCandidates: {
          select: {
            id: true,
            fullName: true,
            phone: true,
            passportNo: true,
            status: true,
            preferredCountry: true,
          },
        },
        assignedAccountantCandidates: {
          select: {
            id: true,
            fullName: true,
            phone: true,
            passportNo: true,
            status: true,
          },
        },
        callRecords: {
          where: {
            createdAt: { gte: startDate },
          },
          include: {
            lead: {
              select: {
                fullName: true,
                phone: true,
                country: true,
                status: true,
              },
            },
          },
          orderBy: { createdAt: "desc" },
          take: 15,
        },
      },
      orderBy: { name: "asc" },
    });

    // 3. Classify users by canonical role
    const processingOfficersList: any[] = [];
    const accountsStaffList: any[] = [];
    const frontDeskStaffList: any[] = [];

    // Filter staff if search query `q` provided
    const matchesQuery = (u: any) => {
      if (!q) return true;
      return (
        u.name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        (u.username && u.username.toLowerCase().includes(q))
      );
    };

    // Calculate details for each role
    for (const u of allStaffUsers) {
      if (!matchesQuery(u)) continue;
      const appRole = toAppRole(u.role.name);

      if (appRole === "PROCESSING_OFFICER" || appRole === "SUPER_ADMIN") {
        // Group files by stage
        const stageCounts: Record<string, number> = {};
        let delayedFilesCount = 0;
        let activeFilesCount = 0;
        let completedFilesCount = 0;

        const filesData = u.assignedFiles.map((f) => {
          const stage = f.currentStage || "Unassigned";
          stageCounts[stage] = (stageCounts[stage] || 0) + 1;

          const isActive = ["PENDING", "ACTIVE", "VERIFIED", "APPROVED"].includes(f.status);
          const isCompleted = f.status === "APPROVED" && (stage.toLowerCase().includes("flight") || stage.toLowerCase().includes("completed"));

          if (isActive) activeFilesCount++;
          if (isCompleted) completedFilesCount++;

          const isDelayed = isActive && new Date(f.updatedAt) < sevenDaysAgo;
          if (isDelayed) delayedFilesCount++;

          const daysInStage = Math.floor(
            (now.getTime() - new Date(f.updatedAt).getTime()) / (1000 * 60 * 60 * 24)
          );

          return {
            id: f.id,
            fileNo: f.fileNo,
            candidateId: f.candidateId,
            candidateName: f.candidate?.fullName || "—",
            candidatePhone: f.candidate?.phone || "—",
            passportNo: f.candidate?.passportNo || "—",
            country: f.country || f.candidate?.preferredCountry || "—",
            currentStage: f.currentStage,
            status: f.status,
            openedAt: f.openedAt,
            updatedAt: f.updatedAt,
            daysInStage,
            isDelayed,
          };
        });

        processingOfficersList.push({
          id: u.id,
          name: u.name,
          email: u.email,
          phone: u.phone,
          status: u.status,
          role: u.role.name,
          office: u.office?.name || "Dhaka Head Office",
          lastLoginAt: u.lastLoginAt,
          totalAssigned: u.assignedFiles.length,
          activeFiles: activeFilesCount,
          completedFiles: completedFilesCount,
          delayedFiles: delayedFilesCount,
          stageCounts,
          files: filesData,
        });
      }

      if (appRole === "ACCOUNTS" || appRole === "SUPER_ADMIN") {
        // Fetch all payments in date range for accurate total sums and split
        const allPaymentsInRange = await prisma.payment.findMany({
          where: {
            OR: [
              { collector: u.name },
              { collector: u.id },
              { candidate: { assignedAccountantId: u.id } },
            ],
            collectedAt: { gte: startDate },
          },
          select: {
            amount: true,
            method: true,
          },
        });

        // Detailed recent payments for modal inspection
        const payments = await prisma.payment.findMany({
          where: {
            OR: [
              { collector: u.name },
              { collector: u.id },
              { candidate: { assignedAccountantId: u.id } },
            ],
            collectedAt: { gte: startDate },
          },
          include: {
            candidate: {
              select: {
                fullName: true,
                phone: true,
                passportNo: true,
              },
            },
          },
          orderBy: { collectedAt: "desc" },
          take: 25,
        });

        // Today's payments specifically
        const todayPayments = await prisma.payment.findMany({
          where: {
            OR: [
              { collector: u.name },
              { collector: u.id },
              { candidate: { assignedAccountantId: u.id } },
            ],
            collectedAt: { gte: todayMidnight },
          },
          select: { amount: true },
        });

        let totalCollectedRange = 0;
        let cashAmount = 0;
        let bankAmount = 0;

        for (const p of allPaymentsInRange) {
          const amt = Number(p.amount) || 0;
          totalCollectedRange += amt;
          const method = (p.method || "").toLowerCase();
          if (method.includes("cash")) {
            cashAmount += amt;
          } else {
            bankAmount += amt;
          }
        }

        let todayCollected = 0;
        for (const p of todayPayments) {
          todayCollected += Number(p.amount) || 0;
        }

        // Recent price adjustment audit logs
        const priceAuditLogs = await prisma.auditLog.findMany({
          where: {
            userId: u.id,
            action: {
              in: ["UPDATE_PRICING", "APPLY_DISCOUNT", "CREATE_PAYMENT", "UPDATE_PAYMENT"],
            },
          },
          orderBy: { createdAt: "desc" },
          take: 5,
        });

        accountsStaffList.push({
          id: u.id,
          name: u.name,
          email: u.email,
          phone: u.phone,
          status: u.status,
          role: u.role.name,
          office: u.office?.name || "Dhaka Head Office",
          lastLoginAt: u.lastLoginAt,
          assignedCandidatesCount: u.assignedAccountantCandidates.length,
          totalCollectedRange,
          todayCollected,
          cashAmount,
          bankAmount,
          receiptsCount: allPaymentsInRange.length,
          recentPayments: payments.map((p) => ({
            id: p.id,
            paymentNo: p.paymentNo,
            invoiceNo: p.invoiceNo,
            candidateName: p.candidate?.fullName || "—",
            amount: Number(p.amount),
            currency: p.currency,
            method: p.method || "Cash",
            status: p.status,
            collectedAt: p.collectedAt,
          })),
          priceAuditLogs: priceAuditLogs.map((a) => ({
            id: a.id,
            action: a.action,
            recordId: a.recordId,
            createdAt: a.createdAt,
            oldValue: a.oldValue,
            newValue: a.newValue,
          })),
        });
      }

      if (appRole === "CALL_CENTER" || appRole === "SUPER_ADMIN") {
        // Calls count in date range
        const totalCallsCount = await prisma.callRecord.count({
          where: {
            officerId: u.id,
            createdAt: { gte: startDate },
          },
        });

        // Duration aggregate
        const callRecords = await prisma.callRecord.findMany({
          where: {
            officerId: u.id,
            createdAt: { gte: startDate },
          },
          select: { durationSec: true },
        });

        const totalTalkTimeSec = callRecords.reduce((acc, c) => acc + (c.durationSec || 0), 0);

        // Candidates created by this user
        const candidatesCreated = await prisma.candidate.count({
          where: {
            createdById: u.id,
            createdAt: { gte: startDate },
          },
        });

        // Leads assigned in WorkCall
        const assignedLeadsCount = await prisma.workCall.count({
          where: {
            assignedToId: u.id,
          },
        });

        // Converted leads (where candidateId is not null)
        const convertedLeadsCount = await prisma.workCall.count({
          where: {
            assignedToId: u.id,
            candidateId: { not: null },
          },
        });

        // Overdue follow-ups
        const overdueFollowUps = await prisma.workCall.count({
          where: {
            assignedToId: u.id,
            followUpAt: { lt: now },
            status: { notIn: ["Closed", "Completed", "Cancelled"] },
          },
        });

        frontDeskStaffList.push({
          id: u.id,
          name: u.name,
          email: u.email,
          phone: u.phone,
          status: u.status,
          role: u.role.name,
          office: u.office?.name || "Dhaka Head Office",
          lastLoginAt: u.lastLoginAt,
          totalCallsMade: totalCallsCount,
          totalTalkTimeSec,
          candidatesCreated,
          assignedLeadsCount,
          convertedLeadsCount,
          overdueFollowUps,
          recentCalls: u.callRecords.map((cr) => ({
            id: cr.id,
            leadName: cr.lead?.fullName || "—",
            phone: cr.lead?.phone || "—",
            durationSec: cr.durationSec || 0,
            outcome: cr.outcome,
            note: cr.note,
            createdAt: cr.createdAt,
          })),
        });
      }
    }

    // 4. Global KPI Summary
    const totalActiveCandidates = await prisma.candidate.count({
      where: { status: { in: ["PENDING", "ACTIVE", "VERIFIED", "APPROVED"] } },
    });

    const totalProcessingFiles = await prisma.processingFile.count({
      where: { status: { in: ["PENDING", "ACTIVE", "VERIFIED", "APPROVED"] } },
    });

    const totalDelayedFiles = await prisma.processingFile.count({
      where: {
        status: { in: ["PENDING", "ACTIVE", "VERIFIED", "APPROVED"] },
        updatedAt: { lt: sevenDaysAgo },
      },
    });

    const todayActionsCount = await prisma.activityLog.count({
      where: { createdAt: { gte: todayMidnight } },
    });

    // Today's total cash collected across the agency
    const todayCollectedAggr = await prisma.payment.aggregate({
      _sum: { amount: true },
      where: {
        status: "PAID",
        collectedAt: { gte: todayMidnight },
      },
    });

    // Total cash collected across the agency within selected date range
    const rangeCollectedAggr = await prisma.payment.aggregate({
      _sum: { amount: true },
      where: {
        status: "PAID",
        collectedAt: { gte: startDate },
      },
    });

    const rangeActionsCount = await prisma.activityLog.count({
      where: { createdAt: { gte: startDate } },
    });

    // Recent Live Activity Stream (latest 15 events)
    const liveActivityFeed = await prisma.activityLog.findMany({
      take: 15,
      orderBy: { createdAt: "desc" },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            role: { select: { name: true } },
          },
        },
      },
    });

    return Response.json({
      ok: true,
      data: {
        summary: {
          totalActiveCandidates,
          totalProcessingFiles,
          totalDelayedFiles,
          todayActionsCount,
          rangeActionsCount,
          todayCollectedAmount: Number(todayCollectedAggr._sum.amount || 0),
          rangeCollectedAmount: Number(rangeCollectedAggr._sum.amount || 0),
        },
        processingOfficers: processingOfficersList,
        accountsStaff: accountsStaffList,
        frontDeskStaff: frontDeskStaffList,
        allStaffUsers: allStaffUsers.map((u) => ({
          id: u.id,
          name: u.name,
          role: u.role.name,
          appRole: toAppRole(u.role.name),
        })),
        liveActivityFeed: liveActivityFeed.map((a) => ({
          id: a.id,
          userName: a.user?.name || "System",
          userRole: a.user?.role?.name || "System",
          module: a.module,
          action: a.action,
          summary: a.summary,
          createdAt: a.createdAt,
        })),
        offices,
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}

async function PATCHHandler(request: Request) {
  try {
    const session = await getSession();
    requireSuperAdmin(session);

    const body = await request.json();
    const { actionType, recordId, newUserId } = body;

    if (!recordId || !newUserId) {
      throw new AppError("INVALID_INPUT", "Record ID and Target Staff ID are required.", 400);
    }

    const targetUser = await prisma.user.findUnique({
      where: { id: newUserId },
      include: { role: true },
    });
    if (!targetUser) throw new AppError("NOT_FOUND", "Target staff member not found.", 404);

    if (actionType === "REASSIGN_FILE") {
      const file = await prisma.processingFile.findUnique({
        where: { id: recordId },
        include: { candidate: true, assignedTo: true },
      });
      if (!file) throw new AppError("NOT_FOUND", "File not found.", 404);

      const oldOfficerName = file.assignedTo?.name || "Unassigned";

      await prisma.$transaction([
        prisma.processingFile.update({
          where: { id: recordId },
          data: { assignedToId: newUserId },
        }),
        prisma.candidate.update({
          where: { id: file.candidateId },
          data: { assignedToId: newUserId },
        }),
        prisma.activityLog.create({
          data: {
            userId: session.userId,
            module: "Staff Performance",
            recordId,
            action: "FILE_REASSIGNED",
            summary: `Reassigned File #${file.fileNo} (${file.candidate.fullName}) from ${oldOfficerName} to ${targetUser.name}`,
          },
        }),
        prisma.auditLog.create({
          data: {
            userId: session.userId,
            role: session.user.role.name,
            module: "Staff Performance",
            recordId,
            action: "REASSIGN_PROCESSING_OFFICER",
            oldValue: { assignedToId: file.assignedToId, officerName: oldOfficerName },
            newValue: { assignedToId: newUserId, officerName: targetUser.name },
            correlationId: crypto.randomUUID(),
          },
        }),
      ]);

      return Response.json({
        ok: true,
        message: `File #${file.fileNo} successfully reassigned to ${targetUser.name}.`,
      });
    }

    if (actionType === "REASSIGN_CANDIDATE_ACCOUNTANT") {
      const candidate = await prisma.candidate.findUnique({
        where: { id: recordId },
        include: { assignedAccountant: true },
      });
      if (!candidate) throw new AppError("NOT_FOUND", "Candidate not found.", 404);

      const oldAccountantName = candidate.assignedAccountant?.name || "Unassigned";

      await prisma.$transaction([
        prisma.candidate.update({
          where: { id: recordId },
          data: { assignedAccountantId: newUserId },
        }),
        prisma.activityLog.create({
          data: {
            userId: session.userId,
            module: "Staff Performance",
            recordId,
            action: "ACCOUNTANT_REASSIGNED",
            summary: `Reassigned candidate ${candidate.fullName} accounts billing from ${oldAccountantName} to ${targetUser.name}`,
          },
        }),
        prisma.auditLog.create({
          data: {
            userId: session.userId,
            role: session.user.role.name,
            module: "Staff Performance",
            recordId,
            action: "REASSIGN_CANDIDATE_ACCOUNTANT",
            oldValue: { assignedAccountantId: candidate.assignedAccountantId, accountantName: oldAccountantName },
            newValue: { assignedAccountantId: newUserId, accountantName: targetUser.name },
            correlationId: crypto.randomUUID(),
          },
        }),
      ]);

      return Response.json({
        ok: true,
        message: `Candidate accounts responsibility reassigned to ${targetUser.name}.`,
      });
    }

    throw new AppError("INVALID_ACTION", "Unsupported reassign action type.", 400);
  } catch (error) {
    return errorResponse(error);
  }
}
