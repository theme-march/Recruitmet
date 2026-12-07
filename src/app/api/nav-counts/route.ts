import { withApiAccess } from "@/lib/api-access";
export const GET = withApiAccess("nav-counts", GETHandler);
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { officeScope, processingFileDeskScope } from "@/lib/authorization";
import { visibleCandidateWhere } from "@/lib/candidate-scope";
import { activeHoldWhere, RETURN_TYPE_VARIANTS } from "@/features/exceptions/constants";
import { toAppRole } from "@/lib/roles";
import { NextResponse } from "next/server";

async function GETHandler() {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ data: {} });
    }

    const scope = officeScope(session);

    const roleName = session.user.role?.name || "";
    const appRole = toAppRole(roleName);
    const isSuperAdmin = appRole === "SUPER_ADMIN";
    const isProcessingOfficer = appRole === "PROCESSING_OFFICER";
    const candidateScope = isProcessingOfficer
      ? {
          ...scope,
          OR: [
            { assignedToId: session.userId },
            { files: { some: { assignedToId: session.userId } } },
          ],
        }
      : appRole === "CALL_CENTER"
        ? { ...scope, createdById: session.userId }
        : scope;

    // Same file scope as the Expiry Tracker list, so the sidebar badge never counts documents the user cannot see there.
    const expiryFileScope = isSuperAdmin ? {} : isProcessingOfficer ? { ...scope, assignedToId: session.userId } : scope;

    // Processing Officers only get Work Category List rows that have candidates, so the badge counts the same thing.
    const officerCategoryCount = isProcessingOfficer
      ? (await prisma.candidate.groupBy({ by: ["preferredCountry", "profession"], where: visibleCandidateWhere(session), _count: { _all: true } }).catch(() => []))
          .filter((g) => (g.preferredCountry ?? "").trim() && (g.profession ?? "").trim()).length
      : null;

    const agentsCountPromise = isProcessingOfficer
      ? (async () => {
          const [officerFiles, officerCandidates, activeAgents] = await Promise.all([
            prisma.processingFile.findMany({
              where: {
                OR: [
                  { assignedToId: session.userId },
                  { candidate: { assignedToId: session.userId } },
                ],
              },
              select: { agent: true, candidate: { select: { source: true } } },
            }),
            prisma.candidate.findMany({
              where: {
                OR: [
                  { assignedToId: session.userId },
                  { files: { some: { assignedToId: session.userId } } },
                ],
              },
              select: { source: true },
            }),
            prisma.agent.findMany({
              where: { status: "Active" },
              select: { id: true, name: true, code: true },
            }),
          ]);

          const matchingAgentIds = new Set<string>();
          for (const agent of activeAgents) {
            const aName = (agent.name || "").toLowerCase().trim();
            const aCode = (agent.code || "").toLowerCase().trim();
            const inFiles = officerFiles.some((f) => {
              const fAgent = (f.agent || "").toLowerCase().trim();
              const cSrc = (f.candidate?.source || "").toLowerCase().trim();
              return (fAgent && (fAgent === aName || fAgent === aCode)) || (cSrc && (cSrc === aName || cSrc === aCode));
            });
            const inCandidates = officerCandidates.some((c) => {
              const cSrc = (c.source || "").toLowerCase().trim();
              return cSrc && (cSrc === aName || cSrc === aCode);
            });
            if (inFiles || inCandidates) {
              matchingAgentIds.add(agent.id);
            }
          }
          return matchingAgentIds.size;
        })()
      : prisma.agent.count({ where: { status: "Active" } });

    // Live counts for all country pipelines and office operations (COUNT queries only, same scoping as the lists).
    const deskScope = processingFileDeskScope(session);
    const ksaWhere = { AND: [deskScope, { country: { contains: "Saudi" } }] };
    const dubaiWhere = { AND: [deskScope, { country: { in: ["Dubai", "UAE", "United Arab Emirates"] } }] };
    const otherWhere = { AND: [deskScope, { country: { notIn: ["Saudi", "Saudi Arabia", "Dubai", "UAE", "United Arab Emirates"] } }] };
    const count = (base: { AND: unknown[] }, extra: Record<string, unknown> = {}) =>
      prisma.processingFile.count({ where: { AND: [...base.AND, extra] } as never });
    const activeHold = { holds: { some: activeHoldWhere } };
    const returnHold = { holds: { some: { type: { in: RETURN_TYPE_VARIANTS } } } };
    const hasVisa = { visas: { some: {} } };
    const hasPassport = { passport: { isNot: null } };
    const hasMedical = { medical: { some: {} } };
    const workCallWhere = isSuperAdmin ? {} : { OR: [{ assignedToId: session.userId }, { assignedToId: null }] };

    const [ksa, dubai, other, workCalls, interviews, demands, agentsCount, countriesCount, totalCandidatesCount, expiredDocsCount] = await Promise.all([
      Promise.all([
        count(ksaWhere),
        count(ksaWhere, hasPassport),
        count(ksaWhere, hasMedical),
        count(ksaWhere, { mofa: { some: {} } }),
        count(ksaWhere, { takamul: { some: {} } }),
        count(ksaWhere, { biometrics: { some: {} } }),
        count(ksaWhere, { police: { some: {} } }),
        count(ksaWhere, { payments: { some: { type: { contains: "first" } } } }),
        count(ksaWhere, { currentStage: "Pre Confirm File" }),
        count(ksaWhere, hasVisa),
        count(ksaWhere, activeHold),
        count(ksaWhere, { payments: { some: { type: { contains: "second" } } } }),
        count(ksaWhere, { manpower: { some: {} } }),
        count(ksaWhere, { currentStage: "Ready To Flight" }),
        count(ksaWhere, { flights: { some: {} } }),
        count(ksaWhere, returnHold),
      ]),
      Promise.all([
        count(dubaiWhere),
        count(dubaiWhere, hasPassport),
        count(dubaiWhere, hasMedical),
        count(dubaiWhere, hasVisa),
        count(dubaiWhere, activeHold),
        count(dubaiWhere, returnHold),
      ]),
      Promise.all([
        count(otherWhere),
        count(otherWhere, hasPassport),
        count(otherWhere, hasMedical),
        count(otherWhere, hasVisa),
        count(otherWhere, activeHold),
        count(otherWhere, returnHold),
      ]),
      prisma.workCall.count({ where: workCallWhere }),
      prisma.interviewSchedule.count(),
      prisma.demand.count(),
      agentsCountPromise,
      prisma.country.count({ where: { active: true } }),
      prisma.candidate.count({ where: candidateScope }),
      Promise.all([
        prisma.passportProcess.count({ where: { expiryDate: { lt: new Date() }, file: expiryFileScope } }).catch(() => 0),
        prisma.medicalProcess.count({ where: { expiryDate: { lt: new Date() }, file: expiryFileScope } }).catch(() => 0),
        prisma.visaProcess.count({ where: { expiryDate: { lt: new Date() }, file: expiryFileScope } }).catch(() => 0),
      ]).then(([p, m, v]) => p + m + v).catch(() => 0),
    ]);
    void workCalls;

    const computeKsa = () => ({
      "Candidates List": ksa[0],
      "Passport List": ksa[0],
      "Passport Entry": ksa[1],
      "Medical": ksa[2],
      "Mofa": ksa[3],
      "Takamul": ksa[4],
      "KSA Bio Finger": ksa[5],
      "Police Clarence": ksa[6],
      "First Payment": ksa[7],
      "Pre Confirm File": ksa[8],
      "E-Visa Stumping": ksa[9],
      "E-Visa Hold": ksa[10],
      "Pending Second Payment": ksa[11],
      "Manpower": ksa[12],
      "Ready For Flight": ksa[13],
      "Flight": ksa[14],
      "Return File": ksa[15],
    });

    const computeDubai = () => ({
      "Candidates List": dubai[0],
      "Passport List": dubai[0],
      "Passport Entry": dubai[1],
      "Medical": dubai[2],
      "First Payment": 0,
      "Approval Application": 0,
      "E-Visa Stumping": dubai[3],
      "E-Visa Hold": dubai[4],
      "Second Payment": 0,
      "Visa Done": dubai[3],
      "Manpower": 0,
      "Ready to Flight": 0,
      "Flight": 0,
      "Hold File": dubai[4],
      "Return File": dubai[5],
    });

    const computeOther = () => ({
      "Candidates List": other[0],
      "Passport List": other[0],
      "Passport Entry": other[1],
      "Medical": other[2],
      "First Payment": 0,
      "Approval Application": 0,
      "Confirm File": 0,
      "E-Visa Stumping": other[3],
      "E-Visa Hold": other[4],
      "Second Payment": 0,
      "Visa Done": other[3],
      "Manpower": 0,
      "Ready to Flight": 0,
      "Flight": 0,
      "Hold File": other[4],
      "Return File": other[5],
    });

    return NextResponse.json(
      {
        data: {
          "call-center": {
            "Candidate List": totalCandidatesCount,
            "Registration & interviews": interviews,
            "Works & Categories": demands,
            "Work Category List": officerCategoryCount ?? demands,
          },
          "ksa": computeKsa(),
          "dubai": computeDubai(),
          "other-country": computeOther(),
          "office-vendor": {
            "Works & Categories": demands,
          },
          "agents": {
            "Agent List": agentsCount,
          },
          "document": {
            "Dubai Document": totalCandidatesCount,
            "Documents Collect": totalCandidatesCount,
          },
          "expiry-tracker": {
            "Expiry Tracker": expiredDocsCount,
          },
          "passport-handover": {
            "Passport Handover": 0,
          },
          "country-setup": {
            "Destination Countries": countriesCount,
          },
        },
      },
      {
        headers: {
          "Cache-Control": "private, max-age=15, stale-while-revalidate=45",
        },
      }
    );
  } catch (error) {
    console.error("Error loading nav counts:", error);
    return NextResponse.json({ data: {} }, { status: 500 });
  }
}

