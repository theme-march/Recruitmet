import { ledgerTotals } from "@/lib/payment-calculations";
import "server-only";

import { prisma } from "@/lib/prisma";
import { can, officeScope } from "@/lib/authorization";
import { AppError } from "@/lib/errors";
import type { AwaitedSession } from "@/lib/types";

type Session = NonNullable<AwaitedSession>;

export const reportTypes = [
  "main",
  "ksa-events",
  "saudi-daily",
  "call-center",
  "interview",
  "candidate",
  "passport",
  "medical",
  "mofa",
  "visa",
  "payment",
  "flight",
  "agent",
  "officer-performance",
  "office-performance",
  "country",
  "financial",
] as const;

interface ReportSummaryInput {
  type: string;
  country?: string;
  from?: Date;
  to?: Date;
}

export async function reportSummary(input: ReportSummaryInput, session: Session) {
  if (!(await can(session, "reports", "View"))) {
    throw new AppError("FORBIDDEN", "Report view permission is required.", 403);
  }

  if (!reportTypes.includes(input.type as never)) {
    throw new AppError("REPORT_INVALID", "Unknown report type.", 422);
  }

  const date = {
    ...(input.from ? { gte: input.from } : {}),
    ...(input.to ? { lte: input.to } : {}),
  };

  const scope = officeScope(session);

  const fileWhere = {
    ...scope,
    ...(input.country ? { country: input.country } : {}),
    ...(input.from || input.to ? { createdAt: date } : {}),
  };

  const candidateWhere = {
    ...scope,
    ...(input.country ? { preferredCountry: input.country } : {}),
    ...(input.from || input.to ? { createdAt: date } : {}),
  };

  const [
    candidates,
    files,
    payments,
    flights,
    calls,
    interviews,
    fileGroups,
    countryGroups,
  ] = await Promise.all([
    prisma.candidate.count({ where: candidateWhere }),
    prisma.processingFile.count({ where: fileWhere }),
    prisma.payment.findMany({
      where: {
        file: fileWhere,
        status: { in: ["PAID", "PARTIAL", "REFUNDED"] }, currency: "BDT",
        ...(input.from || input.to ? { createdAt: date } : {}),
      },
      select: { amount: true, status: true, refunds: { select: { amount: true, status: true } } },
    }),
    prisma.flight.count({
      where: input.from || input.to ? { departureAt: date } : {},
    }),
    prisma.workCall.count({
      where: {
        ...(input.from || input.to ? { createdAt: date } : {}),
        ...(session.user.role.name !== "System Administrator" && session.user.officeId
          ? { assignedTo: { officeId: session.user.officeId } }
          : {}),
      },
    }),
    prisma.interview.count({
      where: input.from || input.to ? { scheduledAt: date } : {},
    }),
    prisma.processingFile.groupBy({
      by: ["status"],
      where: fileWhere,
      _count: { _all: true },
    }),
    prisma.processingFile.groupBy({
      by: ["country"],
      where: fileWhere,
      _count: { _all: true },
    }),
  ]);

  return {
    type: input.type,
    generatedAt: new Date().toISOString(),
    filters: {
      country: input.country ?? "All",
      from: input.from?.toISOString() ?? null,
      to: input.to?.toISOString() ?? null,
    },
    totals: {
      candidates,
      files,
      paymentTransactions: payments.length,
      paymentAmount: ledgerTotals(payments).grossPaid,
      paymentRefunded: ledgerTotals(payments).refunded,
      paymentNet: ledgerTotals(payments).netPaid,
      flights,
      calls,
      interviews,
    },
    filesByStatus: Object.fromEntries(fileGroups.map((x) => [x.status, x._count._all])),
    filesByCountry: Object.fromEntries(countryGroups.map((x) => [x.country, x._count._all])),
  };
}
