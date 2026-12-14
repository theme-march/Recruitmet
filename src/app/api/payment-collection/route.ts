import { ledgerTotals, roundMoney } from "@/lib/payment-calculations";
import { withApiAccess } from "@/lib/api-access";
export const GET = withApiAccess("payment-collection", GETHandler);
export const POST = withApiAccess("payment-collection", POSTHandler);
import { can, officeScope } from "@/lib/authorization";
import { AppError, errorResponse } from "@/lib/errors";
import { recordDeposit, resolvePaymentFile } from "@/features/payments/service";
import { countryPackagePrice } from "@/lib/country-package-price";
import { loadCollectorResolver } from "@/lib/collectors-server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { toAppRole } from "@/lib/roles";

async function GETHandler(request: Request) {
  try {
    const session = await getSession();
    if (!session) throw new AppError("UNAUTHORIZED", "Sign in is required.", 401);
    if (!(await can(session, "payment-collection", "Read")))
      throw new AppError("FORBIDDEN", "Payment collection view permission is required.", 403);

    const url = new URL(request.url);
    const q = (url.searchParams.get("q") ?? "").toLowerCase();
    const status = url.searchParams.get("status") ?? "";
    const country = url.searchParams.get("country") ?? "";
    const agent = url.searchParams.get("agent") ?? "";
    const stage = url.searchParams.get("stage") ?? "";
    const accountant = url.searchParams.get("accountant") ?? "";
    const desk = url.searchParams.get("desk") ?? ""; // 'my' | 'all' | 'unassigned'
    const page = Math.max(1, Number(url.searchParams.get("page")) || 1);
    const pageSize = Math.min(100, Math.max(10, Number(url.searchParams.get("pageSize")) || 20));

    const appRole = toAppRole(session.user.role.name);
    const isSuper = appRole === "SUPER_ADMIN";
    const isAccountsOfficer = appRole === "ACCOUNTS";
    const isProcessingOfficer = appRole === "PROCESSING_OFFICER";

    // Scope + every filter that can be expressed in SQL is applied by the database.
    const and: any[] = [officeScope(session)];
    if (isProcessingOfficer) and.push({ assignedToId: session.userId });
    // Accounts officers browse all files at the counter desk unless they pick a desk or accountant filter.
    if (accountant) and.push({ candidate: { assignedAccountantId: accountant } });
    else if (desk === "my") and.push({ candidate: { assignedAccountantId: session.userId } });
    else if (desk === "unassigned") and.push({ candidate: { assignedAccountantId: null } });

    const search = q.trim();
    if (search) {
      const like = { contains: search };
      and.push({ OR: [
        { fileNo: like }, { country: like }, { agent: like }, { company: like }, { profession: like },
        { companyRecord: { name: like } },
        { candidate: { OR: [{ fullName: like }, { phone: like }, { passportNo: like }, { candidateNo: like }, { registrationNo: like }, { nationalId: like }, { profession: like }] } },
        { passport: { passportNumber: like } },
      ] });
    }
    const targetCountry = country.trim().toLowerCase();
    if (targetCountry && targetCountry !== "all" && targetCountry !== "all countries") {
      if (targetCountry.includes("other")) {
        and.push({ AND: ["saudi", "dubai", "uae", "emirates"].map(word => ({ NOT: { country: { contains: word } } })) });
      } else {
        const fuzzy: any[] = [{ country: { equals: country.trim() } }];
        if (targetCountry.includes("saudi")) fuzzy.push({ country: { contains: "saudi" } });
        if (targetCountry.includes("dubai")) fuzzy.push({ country: { contains: "dubai" } });
        and.push({ OR: fuzzy });
      }
    }
    if (agent) {
      if (agent === "DIRECT" || /direct/i.test(agent)) and.push({ OR: [{ agent: null }, { agent: "" }, { agent: "N/A" }, { agent: { contains: "direct" } }] });
      else and.push({ agent: { equals: agent } });
    }
    if (stage) and.push({ currentStage: { equals: stage } });
    const whereFile: any = { AND: and };

    // Pass 1: narrow rows for every matching file so status filter, summary and paging are exact (no silent truncation).
    const LIGHT_CAP = 20000;
    const [dbCountries, dbAccountants] = await Promise.all([
      prisma.country.findMany({
        where: { active: true },
        orderBy: { name: "asc" },
        include: { packages: { where: { active: true }, orderBy: [{ isDefault: "desc" }, { price: "asc" }] } },
      }),
      prisma.user.findMany({
        where: {
          ...officeScope(session),
          status: "ACTIVE",
          agentId: null,
          OR: [
            { role: { name: { contains: "Account" } } },
            { role: { name: { contains: "Cashier" } } },
          ],
        },
        select: { id: true, name: true, role: { select: { id: true, name: true } } },
        orderBy: { name: "asc" },
      }),
    ]);
    const scopeOnly: any = { AND: [officeScope(session), ...(isProcessingOfficer ? [{ assignedToId: session.userId }] : [])] };
    const [lightFiles, agentFacet, stageFacet, countryFacet] = await Promise.all([
      prisma.processingFile.findMany({
        where: whereFile,
        orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
        take: LIGHT_CAP + 1,
        select: {
          id: true, country: true, profession: true, contractPackage: true, discount: true,
          candidate: { select: { profession: true } },
          payments: { select: { amount: true, status: true, currency: true, refunds: { select: { amount: true, status: true } } } },
        },
      }),
      prisma.processingFile.findMany({ where: scopeOnly, distinct: ["agent"], select: { agent: true } }),
      prisma.processingFile.findMany({ where: scopeOnly, distinct: ["currentStage"], select: { currentStage: true } }),
      prisma.processingFile.findMany({ where: scopeOnly, distinct: ["country"], select: { country: true } }),
    ]);
    const truncated = lightFiles.length > LIGHT_CAP;
    if (truncated) lightFiles.length = LIGHT_CAP;

    const summaryRows = lightFiles.map((file) => {
      const rawCountry = (file.country || "").trim();
      const rawGross = file.contractPackage !== null && file.contractPackage !== undefined
        ? Number(file.contractPackage)
        : countryPackagePrice(dbCountries, rawCountry, file.profession || file.candidate?.profession);
      const amounts = ledgerTotals(file.payments, rawGross, Number(file.discount || 0));
      return { id: file.id, amounts };
    }).filter(row => !status || row.amounts.paymentStatus === status);

    const cents = (n: number) => Math.round(n * 100);
    const sum = (pick: (row: (typeof summaryRows)[number]) => number) => summaryRows.reduce((total, row) => total + cents(pick(row)), 0) / 100;
    const totalCollected = sum(r => r.amounts.grossPaid);
    const totalRefunded = sum(r => r.amounts.refunded);
    const totalNet = sum(r => r.amounts.netPaid);
    const totalDue = sum(r => r.amounts.due);
    const totalAdvance = sum(r => r.amounts.advance);
    const totalPackageValue = sum(r => r.amounts.packageCost);
    const paidCount = summaryRows.filter(r => r.amounts.netPaid > 0).length;
    const pendingCount = summaryRows.length - paidCount;

    // Pass 2: heavy rows for the requested page only.
    const offset = (page - 1) * pageSize;
    const pageIds = summaryRows.slice(offset, offset + pageSize).map(row => row.id);
    const heavy = pageIds.length ? await prisma.processingFile.findMany({
      where: { id: { in: pageIds } },
      include: {
        candidate: { include: { assignedAccountant: { select: { id: true, name: true } } } },
        passport: true,
        visas: true,
        manpower: true,
        companyRecord: true,
        assignedTo: { select: { id: true, name: true } },
        office: { select: { name: true } },
        payments: { orderBy: { createdAt: "desc" }, include: { refunds: true, receipts: { select: { receiptNo: true, issuedAt: true }, orderBy: { issuedAt: "asc" } } } },
        workflowEvents: {
          where: { stage: "DISCOUNT_REQUEST", status: "PENDING" },
          take: 1,
          select: { id: true, stage: true, status: true, completedBy: true, data: true, createdAt: true },
        },
      },
    }) : [];
    const byId = new Map(heavy.map(file => [file.id, file]));
    const files = pageIds.map(id => byId.get(id)).filter((file): file is NonNullable<typeof file> => !!file);
    const totalDiscount = (() => {
      const byLight = new Map(lightFiles.map(file => [file.id, Number(file.discount || 0)]));
      return summaryRows.reduce((total, row) => total + cents(byLight.get(row.id) || 0), 0) / 100;
    })();

    // Country options = active destinations from Country Setup only (no static / "Other" entry).
    const activeCountryNames = dbCountries
      .map((c) => c.name)
      .filter((name, idx, arr) => arr.indexOf(name) === idx);

    const resolveCollector = await loadCollectorResolver();

    const rows = files.map((file) => {
      const amounts = ledgerTotals(file.payments);
      const paid = amounts.grossPaid;
      const refunded = amounts.refunded;
      const latest = file.payments[0];

      // Match against database active countries
      const rawCountry = (file.country || "").trim();
      const matchedDb = dbCountries.find(
        (c) =>
          c.name.toLowerCase() === rawCountry.toLowerCase() ||
          (/saudi/i.test(rawCountry) && /saudi/i.test(c.name)) ||
          (/dubai|uae/i.test(rawCountry) && /dubai/i.test(c.name))
      );
      const normalizedCountry = matchedDb ? matchedDb.name : rawCountry || "Other";

      const rawGross = (file as any).contractPackage !== null && (file as any).contractPackage !== undefined
        ? Number((file as any).contractPackage)
        : countryPackagePrice(dbCountries, rawCountry, file.profession || file.candidate?.profession); // same default the candidate list and file ledger use
      const rawDisc = Number((file as any).discount || 0);
      const balance = ledgerTotals(file.payments, rawGross, rawDisc);
      const packageCost = balance.packageCost;
      const dueAmount = balance.due;
      const advanceAmount = balance.advance;
      const calculatedPaymentStatus = balance.paymentStatus;

      const companyName = file.company || file.companyRecord?.name || file.manpower?.[0]?.company || "Almarai";
      const professionName = file.profession || file.visas?.[0]?.profession || file.candidate?.profession || file.manpower?.[0]?.profession || "General Worker";

      const pendingDiscountEvent = file.workflowEvents?.[0];
      const pendingDiscountRequest = pendingDiscountEvent ? {
        id: pendingDiscountEvent.id,
        requestedDiscount: Number((pendingDiscountEvent.data as any)?.requestedDiscount || 0),
        reason: String((pendingDiscountEvent.data as any)?.reason || ""),
        requestedByName: pendingDiscountEvent.completedBy || "Processing Officer",
        createdAt: pendingDiscountEvent.createdAt.toISOString(),
      } : null;

      return {
        id: file.id,
        fileNo: file.fileNo,
        candidateId: file.candidateId,
        candidateNo: file.candidate.candidateNo,
        registrationNo: file.candidate.registrationNo ?? null,
        nationalId: file.candidate.nationalId ?? null,
        name: file.candidate.fullName,
        phone: file.candidate.phone,
        passport: file.passport?.passportNumber ?? file.candidate.passportNo ?? "Not entered",
        country: normalizedCountry,
        rawCountry,
        officer: file.assignedTo?.name ?? "Unassigned",
        officerId: file.assignedToId ?? null,
        assignedAccountantId: file.candidate.assignedAccountantId ?? null,
        assignedAccountantName: file.candidate.assignedAccountant?.name ?? "Unassigned",
        isAssignedToMe: file.candidate.assignedAccountantId === session.userId,
        canCollect: isSuper || isAccountsOfficer || isProcessingOfficer || (file.candidate.assignedAccountantId ? file.candidate.assignedAccountantId === session.userId : true),
        agent: file.agent && file.agent !== "N/A" ? file.agent : "Direct Walk-in",
        office: file.office?.name ?? "Head Office",
        company: companyName,
        profession: professionName,
        currentStage: file.currentStage,
        paymentStatus: calculatedPaymentStatus,
        paid,
        refunded,
        netPaid: amounts.netPaid,
        totalPackage: packageCost,
        grossPackage: rawGross,
        discount: rawDisc,
        packageTitle: file.packageTitle || null,
        dueAmount,
        advanceAmount,
        pendingDiscountRequest,
        dueDate: latest?.dueDate?.toISOString() ?? null,
        lastPaymentAt: latest?.collectedAt?.toISOString() ?? null,
        paymentCount: file.payments.length,
        payments: file.payments.map((p) => ({
          id: p.id,
          paymentNo: p.paymentNo,
          amount: Number(p.amount),
          currency: p.currency,
          refunds: p.refunds.map(r => ({ ...r, amount: Number(r.amount) })),
          receipts: p.receipts.map(r => ({ receiptNo: r.receiptNo, issuedAt: r.issuedAt.toISOString() })),
          type: p.type,
          method: p.method || "Cash at Office",
          reference: p.reference || "N/A",
          collector: p.collector || null,
          collectorInfo: resolveCollector(p.collector || file.assignedTo?.name),
          status: p.status || "PAID",
          dueDate: p.dueDate?.toISOString() ?? null,
          collectedAt: p.collectedAt?.toISOString() ?? p.createdAt.toISOString(),
          createdAt: p.createdAt.toISOString(),
        })),
      };
    });

    return Response.json({
      data: rows,
      summary: {
        totalCandidates: summaryRows.length,
        totalCollected,
        totalRefunded,
        totalNet,
        totalDue,
        totalAdvance,
        totalPackageValue,
        totalDiscount,
        paidCount,
        pendingCount,
      },
      filters: {
        statuses: ["ADVANCE", "PARTIAL", "PAID", "PENDING"],
        countries: isProcessingOfficer
          ? [...new Set(countryFacet.map((f) => (f.country || "").trim()).filter(Boolean))].sort()
          : activeCountryNames,
        accountants: dbAccountants,
        agents: [...new Set(agentFacet.map((f) => (f.agent && f.agent !== "N/A" ? f.agent : "Direct Walk-in")))].sort(),
        stages: [...new Set(stageFacet.map((f) => f.currentStage).filter(Boolean))].sort(),
      },
      meta: {
        page,
        pageSize,
        total: summaryRows.length,
        totalPages: Math.max(1, Math.ceil(summaryRows.length / pageSize)),
        truncated,
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}

async function POSTHandler(request: Request) {
  try {
    const session = await getSession();
    if (!session) throw new AppError("UNAUTHORIZED", "Sign in is required.", 401);
    if (!(await can(session, "payment-collection", "Create")))
      throw new AppError("FORBIDDEN", "Payment collection write permission is required.", 403);

    const body = await request.json();
    const file = await resolvePaymentFile(session, body.fileId, body.candidateId);
    const idempotencyKey = request.headers.get("idempotency-key") || request.headers.get("x-idempotency-key") || "";
    const payment = await recordDeposit({
      fileId: file.id, candidateId: file.candidateId, amount: body.amount,
      type: body.type?.trim() || "Candidate Payment Deposit",
      method: body.method || "Cash at Office", reference: body.reference || undefined,
      collectedAt: body.collectedAt || undefined, note: body.notes || body.note || undefined,
      voucher: body.fileData || undefined, fileName: body.fileName || undefined,
      // Unsupported currencies are rejected (422) by the deposit schema instead of being dropped from ledgers.
      currency: body.currency || undefined, dueDate: body.dueDate || undefined,
      nextStage: body.nextStage || undefined, items: body.items || undefined,
    }, idempotencyKey, session);
    return Response.json({ success: true, message: "Payment recorded successfully.", data: payment });
  } catch (error) {
    return errorResponse(error);
  }
}
