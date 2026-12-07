import { ledgerTotals, roundMoney } from "@/lib/payment-calculations";
import "server-only";
import { prisma } from "@/lib/prisma";
import { countryPackagePrice } from "@/lib/country-package-price";

export type AgentQueryOptions = {
  q?: string;
  status?: string;
  page?: number;
  pageSize?: number;
  officerId?: string;
  all?: boolean;
  /** Include each agent's referred candidates (candidate no. and name); used by the Excel export. */
  withCandidates?: boolean;
};

export async function isAgentAssignedToOfficer(officerId: string, agentIdOrCodeOrName: string): Promise<boolean> {
  const decoded = decodeURIComponent(agentIdOrCodeOrName).trim();
  const agent = await prisma.agent.findFirst({
    where: {
      OR: [
        { id: decoded },
        { code: decoded },
        { name: decoded },
      ],
    },
    select: { id: true, code: true, name: true },
  });
  if (!agent) return false;

  const match = await prisma.processingFile.findFirst({
    where: {
      OR: [
        { assignedToId: officerId },
        { candidate: { assignedToId: officerId } },
      ],
      AND: [
        {
          OR: [
            { agent: agent.name },
            { agent: agent.code },
            { candidate: { source: agent.name } },
            { candidate: { source: agent.code } },
          ],
        },
      ],
    },
    select: { id: true },
  });

  if (match) return true;

  const candMatch = await prisma.candidate.findFirst({
    where: {
      assignedToId: officerId,
      OR: [
        { source: agent.name },
        { source: agent.code },
      ],
    },
    select: { id: true },
  });

  return Boolean(candMatch);
}

export async function getAgentsData(options: AgentQueryOptions = {}) {
  const q = (options.q || "").trim().toLowerCase();
  const status = options.status || "All";
  const page = Math.max(1, Number(options.page) || 1);
  const pageSize = Math.max(1, Number(options.pageSize) || 50);

  let allAgents = await prisma.agent.findMany({
    orderBy: { createdAt: "desc" },
  });

  let agentUsers: any[] = [];
  try {
    agentUsers = await prisma.user.findMany({
      select: {
        id: true,
        email: true,
        username: true,
        status: true,
        lastLoginAt: true,
      },
    });
  } catch {
    agentUsers = [];
  }

  const userByEmail = new Map<string, any>();
  agentUsers.forEach((u) => {
    if (u.email) userByEmail.set(u.email.toLowerCase().trim(), u);
  });

  let agents = allAgents;

  const fileFilter = options.officerId
    ? {
        OR: [
          { assignedToId: options.officerId },
          { candidate: { assignedToId: options.officerId } },
        ],
      }
    : undefined;
  const candidateFilter = options.officerId
    ? {
        OR: [
          { assignedToId: options.officerId },
          { files: { some: { assignedToId: options.officerId } } },
        ],
      }
    : undefined;

  const dbCountries = options.withCandidates
    ? await prisma.country.findMany({ where: { active: true }, include: { packages: { where: { active: true }, orderBy: [{ isDefault: "desc" }, { price: "asc" }] } } })
    : [];

  const [files, candidates] = await Promise.all([
    prisma.processingFile.findMany({
      where: fileFilter,
      select: {
        id: true,
        fileNo: true,
        agent: true,
        country: true,
        currentStage: true,
        status: true,
        candidateId: true,
        assignedToId: true,
        ...(options.withCandidates
          ? {
              profession: true,
              contractPackage: true,
              discount: true,
              createdAt: true,
              payments: { select: { amount: true, currency: true, status: true, refunds: { select: { amount: true, status: true } } } },
            }
          : {}),
        candidate: {
          select: {
            id: true,
            candidateNo: true,
            fullName: true,
            phone: true,
            source: true,
            profession: true,
          },
        },
      },
    }),
    prisma.candidate.findMany({
      where: candidateFilter,
      select: {
        id: true,
        candidateNo: true,
        fullName: true,
        phone: true,
        source: true,
      },
    }),
  ]);

  const enrichedAgents = agents.map((agent) => {
    const agentName = (agent.name || "").toLowerCase().trim();
    const agentCode = (agent.code || "").toLowerCase().trim();

    // 1. Gather all unique candidate IDs referred by this agent
    const candidateIdsForAgent = new Set<string>();

    for (const c of candidates) {
      const src = (c.source || "").toLowerCase().trim();
      if (src && (src === agentName || src === agentCode)) {
        candidateIdsForAgent.add(c.id);
      }
    }

    for (const f of files) {
      const fAgent = (f.agent || "").toLowerCase().trim();
      const candSource = (f.candidate?.source || "").toLowerCase().trim();
      if (
        (fAgent && (fAgent === agentName || fAgent === agentCode)) ||
        (candSource && (candSource === agentName || candSource === agentCode))
      ) {
        if (f.candidate?.id) candidateIdsForAgent.add(f.candidate.id);
        if (f.candidateId) candidateIdsForAgent.add(f.candidateId);
      }
    }

    // 2. Gather all processing files associated with this agent or their candidates
    const agentFiles = files.filter((f) => {
      const fAgent = (f.agent || "").toLowerCase().trim();
      const candSource = (f.candidate?.source || "").toLowerCase().trim();
      return (
        (fAgent && (fAgent === agentName || fAgent === agentCode)) ||
        (candSource && (candSource === agentName || candSource === agentCode)) ||
        (f.candidateId && candidateIdsForAgent.has(f.candidateId))
      );
    });

    const referredCandidates = options.withCandidates
      ? (() => {
          const byId = new Map<string, { candidateNo: string; fullName: string }>();
          for (const c of candidates) {
            if (candidateIdsForAgent.has(c.id)) byId.set(c.id, { candidateNo: c.candidateNo, fullName: c.fullName });
          }
          for (const f of agentFiles) {
            if (f.candidate?.id && !byId.has(f.candidate.id)) {
              byId.set(f.candidate.id, { candidateNo: f.candidate.candidateNo, fullName: f.candidate.fullName });
            }
          }
          return [...byId.values()].sort((a, b) => a.candidateNo.localeCompare(b.candidateNo));
        })()
      : undefined;

    const exportStats = options.withCandidates
      ? (() => {
          let packageValue = 0;
          let collected = 0;
          const countries = new Set<string>();
          const professions = new Set<string>();
          let lastReferral: Date | null = null;
          for (const f of agentFiles as any[]) {
            const gross =
              f.contractPackage !== null && f.contractPackage !== undefined
                ? Number(f.contractPackage)
                : countryPackagePrice(dbCountries as never, f.country || "", f.profession || f.candidate?.profession);
            packageValue += Math.max(0, gross - Number(f.discount || 0));
            collected += ledgerTotals(f.payments ?? []).netPaid;
            if (f.country) countries.add(f.country);
            if (f.profession) professions.add(f.profession);
            if (f.createdAt && (!lastReferral || f.createdAt > lastReferral)) lastReferral = f.createdAt;
          }
          return {
            packageValue,
            collected,
            due: Math.max(0, packageValue - collected),
            countries: [...countries].join(", "),
            professions: [...professions].join(", "),
            lastReferralOn: lastReferral ? (lastReferral as Date).toISOString().slice(0, 10) : "",
          };
        })()
      : undefined;

    const totalCandidates = Math.max(candidateIdsForAgent.size, agentFiles.length);
    const activeDossiers = agentFiles.filter((f) => f.status === "ACTIVE" || (f.status as string) === "PROCESSING").length;
    const completedDossiers = agentFiles.filter((f) => f.status === "COMPLETED" || (f.currentStage || "").toLowerCase().includes("flight")).length;

    const portalUser = agent.email ? userByEmail.get(agent.email.toLowerCase().trim()) : null;

    return {
      id: agent.id,
      code: agent.code,
      name: agent.name,
      contactPerson: agent.contactPerson || "—",
      phone: agent.phone || "—",
      email: agent.email || "—",
      district: agent.country || agent.address || "Dhaka",
      address: agent.address || "—",
      status: agent.status,
      agreementKey: agent.agreementKey || "—",
      profileImageUrl: agent.profileImageObjectId
        ? `/api/agents/${agent.id}/profile-image?v=${agent.updatedAt.getTime()}`
        : null,
      totalCandidates,
      referredCandidates,
      exportStats,
      countryName: agent.country || "",
      commissionRule: options.withCandidates && agent.commissionRule ? JSON.stringify(agent.commissionRule) : "",
      activeDossiers,
      completedDossiers,
      hasPortalAccess: Boolean(portalUser),
      portalUsername: portalUser?.username || null,
      portalUserStatus: portalUser?.status || null,
      portalLastLoginAt: portalUser?.lastLoginAt ? portalUser.lastLoginAt.toISOString() : null,
      createdAt: agent.createdAt.toISOString(),
      updatedAt: agent.updatedAt.toISOString(),
    };
  });

  const scopedAgents = (options.officerId && !options.all)
    ? enrichedAgents.filter((a) => a.totalCandidates > 0)
    : enrichedAgents;

  let filtered = scopedAgents.filter((agent) => {
    if (status !== "All" && agent.status.toLowerCase() !== status.toLowerCase()) {
      return false;
    }
    if (q) {
      return (
        agent.name.toLowerCase().includes(q) ||
        agent.code.toLowerCase().includes(q) ||
        (agent.phone || "").toLowerCase().includes(q) ||
        agent.email.toLowerCase().includes(q) ||
        agent.contactPerson.toLowerCase().includes(q) ||
        agent.district.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const stats = {
    totalAgents: scopedAgents.length,
    activeAgents: scopedAgents.filter((a) => a.status === "Active").length,
    totalReferredCandidates: scopedAgents.reduce((sum, a) => sum + a.totalCandidates, 0),
    activeDossiers: scopedAgents.reduce((sum, a) => sum + a.activeDossiers, 0),
  };

  const offset = (page - 1) * pageSize;
  const paginated = filtered.slice(offset, offset + pageSize);

  return {
    data: paginated,
    stats,
    meta: {
      page,
      pageSize,
      total: filtered.length,
      totalPages: Math.max(1, Math.ceil(filtered.length / pageSize)),
    },
  };
}
