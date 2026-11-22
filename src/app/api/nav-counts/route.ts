import { withApiAccess } from "@/lib/api-access";
export const GET = withApiAccess("nav-counts", GETHandler);
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { officeScope } from "@/lib/authorization";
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
    const fileScope = isProcessingOfficer ? { ...scope, assignedToId: session.userId } : scope;
    const candidateScope = isProcessingOfficer
      ? {
          ...scope,
          OR: [
            { assignedToId: session.userId },
            { files: { some: { assignedToId: session.userId } } },
          ],
        }
      : scope;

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

    // Live counts for all country pipelines and office operations
    const [ksaFiles, dubaiFiles, otherFiles, workCalls, interviews, demands, agentsCount, countriesCount, totalCandidatesCount, expiredDocsCount] = await Promise.all([
      prisma.processingFile.findMany({
        where: { ...fileScope, country: { contains: "Saudi" } },
        select: {
          id: true,
          currentStage: true,
          passport: { select: { id: true } },
          medical: { select: { id: true } },
          mofa: { select: { id: true } },
          takamul: { select: { id: true } },
          biometrics: { select: { id: true } },
          police: { select: { id: true } },
          payments: { select: { id: true, type: true } },
          visas: { select: { id: true } },
          manpower: { select: { id: true } },
          flights: { select: { flightId: true } },
          holds: { select: { id: true, type: true } },
        },
      }),
      prisma.processingFile.findMany({
        where: { ...fileScope, country: { in: ["Dubai", "UAE", "United Arab Emirates"] } },
        select: {
          id: true,
          currentStage: true,
          passport: { select: { id: true } },
          medical: { select: { id: true } },
          visas: { select: { id: true } },
          holds: { select: { id: true, type: true } },
        },
      }),
      prisma.processingFile.findMany({
        where: { ...fileScope, country: { notIn: ["Saudi", "Saudi Arabia", "Dubai", "UAE", "United Arab Emirates"] } },
        select: {
          id: true,
          currentStage: true,
          passport: { select: { id: true } },
          medical: { select: { id: true } },
          visas: { select: { id: true } },
          holds: { select: { id: true, type: true } },
        },
      }),
      prisma.workCall.count(),
      prisma.interviewSchedule.count(),
      prisma.demand.count(),
      agentsCountPromise,
      prisma.country.count({ where: { active: true } }),
      prisma.candidate.count({ where: candidateScope }),
      Promise.all([
        prisma.passportProcess.count({ where: { expiryDate: { lt: new Date() } } }).catch(() => 0),
        prisma.medicalProcess.count({ where: { expiryDate: { lt: new Date() } } }).catch(() => 0),
        prisma.visaProcess.count({ where: { expiryDate: { lt: new Date() } } }).catch(() => 0),
      ]).then(([p, m, v]) => p + m + v).catch(() => 0),
    ]);

    type FileRecord = (typeof ksaFiles)[number];

    const computeKsa = () => ({
      "Candidates List": ksaFiles.length,
      "Passport List": ksaFiles.length,
      "Passport Entry": ksaFiles.filter((f: FileRecord) => !!f.passport).length,
      "Medical": ksaFiles.filter((f: FileRecord) => f.medical.length > 0).length,
      "Mofa": ksaFiles.filter((f: FileRecord) => f.mofa.length > 0).length,
      "Takamul": ksaFiles.filter((f: FileRecord) => f.takamul.length > 0).length,
      "KSA Bio Finger": ksaFiles.filter((f: FileRecord) => f.biometrics.length > 0).length,
      "Police Clarence": ksaFiles.filter((f: FileRecord) => f.police.length > 0).length,
      "First Payment": ksaFiles.filter((f: FileRecord) => f.payments.some((p: { type: string }) => /first/i.test(p.type))).length,
      "Pre Confirm File": ksaFiles.filter((f: FileRecord) => f.currentStage === "Pre Confirm File").length,
      "E-Visa Stumping": ksaFiles.filter((f: FileRecord) => f.visas.length > 0).length,
      "E-Visa Hold": ksaFiles.filter((f: FileRecord) => f.holds.some((h: { type: string }) => /hold/i.test(h.type))).length,
      "Pending Second Payment": ksaFiles.filter((f: FileRecord) => f.payments.some((p: { type: string }) => /second/i.test(p.type))).length,
      "Manpower": ksaFiles.filter((f: FileRecord) => f.manpower.length > 0).length,
      "Ready For Flight": ksaFiles.filter((f: FileRecord) => f.currentStage === "Ready To Flight").length,
      "Flight": ksaFiles.filter((f: FileRecord) => f.flights.length > 0).length,
      "Return File": ksaFiles.filter((f: FileRecord) => f.holds.some((h: { type: string }) => /return/i.test(h.type))).length,
    });

    const computeDubai = () => ({
      "Candidates List": dubaiFiles.length,
      "Passport List": dubaiFiles.length,
      "Passport Entry": dubaiFiles.filter((f: any) => !!f.passport).length,
      "Medical": dubaiFiles.filter((f: any) => f.medical.length > 0).length,
      "First Payment": 0,
      "Approval Application": 0,
      "E-Visa Stumping": dubaiFiles.filter((f: any) => f.visas.length > 0).length,
      "E-Visa Hold": dubaiFiles.filter((f: any) => f.holds.some((h: any) => /hold/i.test(h.type))).length,
      "Second Payment": 0,
      "Visa Done": dubaiFiles.filter((f: any) => f.visas.length > 0).length,
      "Manpower": 0,
      "Ready to Flight": 0,
      "Flight": 0,
      "Hold File": dubaiFiles.filter((f: any) => f.holds.some((h: any) => /hold/i.test(h.type))).length,
      "Return File": dubaiFiles.filter((f: any) => f.holds.some((h: any) => /return/i.test(h.type))).length,
    });

    const computeOther = () => ({
      "Candidates List": otherFiles.length,
      "Passport List": otherFiles.length,
      "Passport Entry": otherFiles.filter((f: any) => !!f.passport).length,
      "Medical": otherFiles.filter((f: any) => f.medical.length > 0).length,
      "First Payment": 0,
      "Approval Application": 0,
      "Confirm File": 0,
      "E-Visa Stumping": otherFiles.filter((f: any) => f.visas.length > 0).length,
      "E-Visa Hold": otherFiles.filter((f: any) => f.holds.some((h: any) => /hold/i.test(h.type))).length,
      "Second Payment": 0,
      "Visa Done": otherFiles.filter((f: any) => f.visas.length > 0).length,
      "Manpower": 0,
      "Ready to Flight": 0,
      "Flight": 0,
      "Hold File": otherFiles.filter((f: any) => f.holds.some((h: any) => /hold/i.test(h.type))).length,
      "Return File": otherFiles.filter((f: any) => f.holds.some((h: any) => /return/i.test(h.type))).length,
    });


    return NextResponse.json(
      {
        data: {
          "call-center": {
            "Candidate List": totalCandidatesCount,
            "Registration & interviews": interviews,
            "Works & Demands": demands,
          },
          "ksa": computeKsa(),
          "dubai": computeDubai(),
          "other-country": computeOther(),
          "office-vendor": {
            "Works & Demands": demands,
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

