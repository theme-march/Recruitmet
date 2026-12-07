import { buildDocumentChecklist, checklistSummary, parseRequirementMetadata, defaultDocumentRequirements } from "@/lib/document-requirements";
import { getDefaultStagesForCountry } from "@/lib/country-pipeline";
import { withApiAccess } from "@/lib/api-access";
export const GET = withApiAccess("dubai-documents", GETHandler);
export const POST = withApiAccess("dubai-documents", POSTHandler);
import { documentTrashedAt } from "@/lib/workflow-history";
import { uploadDocument } from "@/features/documents/service";
import { can, officeScope } from "@/lib/authorization";
import { AppError, errorResponse } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { toAppRole } from "@/lib/roles";
import { z } from "zod";

const categories = [
  "Passport",
  "Medical",
  "Police Clearance",
  "Skill Certificate",
  "Driving Licence",
  "Visa Copy",
  "BMET Smart Card",
  "Flight Ticket",
] as const;

async function GETHandler(request: Request) {
  try {
    const session = await getSession();
    if (!session) throw new AppError("UNAUTHORIZED", "Sign in is required.", 401);
    if (!(await can(session, "documents", "View")))
      throw new AppError("FORBIDDEN", "Document view permission is required.", 403);

    const url = new URL(request.url);
    const q = (url.searchParams.get("q") ?? "").toLowerCase();
    const wanted = url.searchParams.get("status") ?? "";
    const country = url.searchParams.get("country") ?? "";
    const agent = url.searchParams.get("agent") ?? "";
    const stage = url.searchParams.get("stage") ?? "";
    const selectedCategory = url.searchParams.get("category") ?? "";
    const health = (url.searchParams.get("health") ?? "").toUpperCase();
    const page = Math.max(1, Number(url.searchParams.get("page")) || 1);
    const pageSize = Math.min(100, Math.max(10, Number(url.searchParams.get("pageSize")) || 20));

    const roleName = session.user.role?.name || "";
    const appRole = toAppRole(roleName);
    const isSuperAdmin = appRole === "SUPER_ADMIN";
    const isProcessingOfficer = appRole === "PROCESSING_OFFICER";
    const whereScope = isSuperAdmin
      ? {}
      : isProcessingOfficer
        ? { ...officeScope(session), assignedToId: session.userId }
        : officeScope(session);

    const [files, dbCountries] = await Promise.all([
      prisma.processingFile.findMany({
        where: whereScope,
        orderBy: { updatedAt: "desc" },
        take: 5000,
        include: {
          candidate: {
            include: {
              educations: true,
              experiences: true,
              documents: { orderBy: { updatedAt: "desc" }, include: { history: { where: { action: { in: ["TRASH", "RESTORE"] } }, orderBy: { createdAt: "desc" }, take: 1 }, versions: { orderBy: { version: "desc" }, take: 1, select: { id: true } } } },
            },
          },
          workflowEvents: { orderBy: { createdAt: "desc" } },
          passport: true,
          police: { orderBy: { createdAt: "desc" } },
          medical: { orderBy: { createdAt: "desc" } },
          mofa: true,
          takamul: { orderBy: { createdAt: "desc" } },
          biometrics: true,
          manpower: true,
          flights: true,
          visas: { orderBy: { createdAt: "desc" } },
          companyRecord: true,
          assignedTo: { select: { name: true } },
          office: { select: { name: true } },
          documents: {
            orderBy: { updatedAt: "desc" },
            include: {
              history: {
                where: { action: { in: ["TRASH", "RESTORE"] } },
                orderBy: { createdAt: "desc" },
                take: 1,
                select: { action: true, createdAt: true },
              },
              versions: {
                orderBy: { version: "desc" },
                take: 1,
                select: { id: true },
              },
            },
          },
        },
      }),
      prisma.country.findMany({
        where: { active: true },
        include: { workflow: { orderBy: { sortOrder: "asc" } } },
        orderBy: { name: "asc" },
      }),
    ]);

    // Country filter options = active destinations from Country Setup only (no static / "Other" entry).
    const activeCountryNames = dbCountries
      .map((c) => c.name)
      .filter((name, idx, arr) => arr.indexOf(name) === idx);

    const rows = files.map((file) => {
      const profession = (file.profession ?? file.candidate.profession ?? "").toLowerCase();
      // Documents moved to Trash in the candidate pipeline must not count as collected.
      const docs = file.documents.filter((d) => !documentTrashedAt(d.history));
      const rawCountry = (file.country || "").trim();
      const isDubaiCountry = /dubai|uae|emirates/i.test(rawCountry);
      const isSaudiCountry = /saudi|ksa/i.test(rawCountry);
      const isDriver = /driver|driving|heavy|light|operator|chauffeur/i.test(profession);
      const isUnskilled = /cleaner|labor|helper|domestic|packing/i.test(profession);

      // A category is DONE only when a real uploaded/verified document exists for it
      // (process records alone — medical/police/visa/etc. — no longer count without a file).
      const uploaded = (pattern: RegExp) =>
        docs.some((d) => pattern.test(d.type) && ["UPLOADED", "VERIFIED"].includes(d.status));

      // 1. Passport
      const hasPassport = Boolean(file.passport?.passportNumber || file.candidate?.passportNo);
      const passportStatus = hasPassport ? "DONE" : "PENDING";

      // 2. Medical
      const hasMedical = uploaded(/medical/i);
      const medicalStatus = hasMedical ? "DONE" : "PENDING";

      // 3. Police Clearance
      const hasPolice = uploaded(/police|pc document|pcc/i);
      const pcStatus = isDubaiCountry ? "NO NEED" : hasPolice ? "DONE" : "PENDING";

      // 4. Skill Certificate (Takamul SVP for Saudi / Trade Cert for Skilled)
      const hasCert = uploaded(/certificate|cert|diploma|skill|takamul/i);
      const certStatus = isSaudiCountry ? (hasCert ? "DONE" : "PENDING") : isUnskilled ? "NO NEED" : hasCert ? "DONE" : "PENDING";

      // 5. Driving Licence
      const hasLicence = uploaded(/licen[cs]e/i);
      const licenceStatus = isDriver ? (hasLicence ? "DONE" : "PENDING") : "NO NEED";

      // 6. Visa Copy
      const hasVisa = uploaded(/visa|evisa/i);
      const visaStatus = hasVisa ? "DONE" : "PENDING";

      // 7. BMET Smart Card
      const hasManpower = uploaded(/manpower|smartcard/i);
      const manpowerStatus = hasManpower ? "DONE" : "PENDING";

      // 8. Flight Ticket
      const hasFlight = uploaded(/flight|ticket/i);
      const flightStatus = hasFlight ? "DONE" : "PENDING";

      const statuses: Record<(typeof categories)[number], "PENDING" | "DONE" | "NO NEED"> = {
        Passport: passportStatus,
        Medical: medicalStatus,
        "Police Clearance": pcStatus,
        "Skill Certificate": certStatus,
        "Driving Licence": licenceStatus,
        "Visa Copy": visaStatus,
        "BMET Smart Card": manpowerStatus,
        "Flight Ticket": flightStatus,
      };

      const findAttachment = (pattern: RegExp) =>
        docs.find((item) => pattern.test(item.type) && !["REPLACED", "REJECTED"].includes(item.status));
      const attachmentUrl = (pattern: RegExp) => {
        const document = findAttachment(pattern);
        const versionId = document?.versions[0]?.id;
        return document?.url ||
          (versionId ? `/api/documents/versions/${versionId}/download?inline=1` : undefined);
      };
      const docAttachments: Record<string, string | undefined> = {
        Passport: attachmentUrl(/passport|pp/i),
        Medical: attachmentUrl(/medical/i),
        "Police Clearance": attachmentUrl(/police|pc document|pcc/i),
        "Skill Certificate": attachmentUrl(/certificate|cert|diploma|skill|takamul/i),
        "Driving Licence": attachmentUrl(/licen[cs]e/i),
        "Visa Copy": attachmentUrl(/visa|evisa/i),
        "BMET Smart Card": attachmentUrl(/manpower|smartcard/i),
        "Flight Ticket": attachmentUrl(/flight|ticket/i),
      };

      const attachmentName = (pattern: RegExp) => findAttachment(pattern)?.fileName ?? undefined;
      const docFileNames: Record<string, string | undefined> = {
        Passport: attachmentName(/passport|pp/i),
        Medical: attachmentName(/medical/i),
        "Police Clearance": attachmentName(/police|pc document|pcc/i),
        "Skill Certificate": attachmentName(/certificate|cert|diploma|skill|takamul/i),
        "Driving Licence": attachmentName(/licen[cs]e/i),
        "Visa Copy": attachmentName(/visa|evisa/i),
        "BMET Smart Card": attachmentName(/manpower|smartcard/i),
        "Flight Ticket": attachmentName(/flight|ticket/i),
      };

      const matchedDb = dbCountries.find(
        (c) =>
          c.name.toLowerCase() === rawCountry.toLowerCase() ||
          (/saudi/i.test(rawCountry) && /saudi/i.test(c.name)) ||
          (/dubai|uae/i.test(rawCountry) && /dubai/i.test(c.name))
      );
      const normalizedCountry = matchedDb ? matchedDb.name : rawCountry || "Other";

      const companyName = file.company || file.companyRecord?.name || file.manpower?.[0]?.company || "";
      const professionName = file.profession || file.visas?.[0]?.profession || file.candidate?.profession || file.manpower?.[0]?.profession || "";

      const passportExpiry = file.passport?.expiryDate ? file.passport.expiryDate.toISOString() : null;
      const medicalDocExpiry = docs.find(
        (d) => /medical/i.test(d.type) && ["UPLOADED", "VERIFIED"].includes(d.status) && d.expiryDate,
      )?.expiryDate;
      const medicalExpirySource = file.medical?.[0]?.expiryDate ?? medicalDocExpiry ?? null;
      const medicalExpiry = medicalExpirySource ? medicalExpirySource.toISOString() : null;
      const policeDate = file.police?.[0]?.issueDate ? file.police[0].issueDate.toISOString() : null;
      const visaNumber = file.visas?.[0]?.visaNumber || null;
      const visaExpiry = file.visas?.[0]?.expiryDate ? file.visas[0].expiryDate.toISOString() : null;
      const manpowerRef = file.manpower?.[0]?.reference || null;

      const docMeta: Record<string, { number?: string; expiry?: string; date?: string; detail?: string }> = {
        Passport: {
          number: file.passport?.passportNumber || file.candidate?.passportNo || undefined,
          expiry: passportExpiry || undefined,
        },
        Medical: {
          detail: file.medical?.[0]?.result || undefined,
          expiry: medicalExpiry || undefined,
        },
        "Police Clearance": {
          detail: file.police?.[0]?.status || undefined,
          date: policeDate || undefined,
        },
        "Visa Copy": {
          number: visaNumber || undefined,
          expiry: visaExpiry || undefined,
        },
        "BMET Smart Card": {
          number: manpowerRef || undefined,
          detail: file.manpower?.[0]?.status || undefined,
        },
      };

      const now = new Date();
      let expiredDocsCount = 0;
      let expiringSoonDocsCount = 0;
      let missingDocsCount = 0;
      let validDocsCount = 0;

      const docValidity: Record<
        (typeof categories)[number],
        {
          validity: "EXPIRED" | "EXPIRING_SOON" | "VALID" | "MISSING" | "NOT_REQUIRED";
          urgency?: "EXPIRED" | "CRITICAL" | "WARNING" | "SAFE";
          label: string;
          subText: string;
          daysRemaining?: number;
          expiryDate?: string;
        }
      > = {} as any;

      for (const cat of categories) {
        const st = statuses[cat];
        const meta = docMeta[cat];

        if (st === "NO NEED") {
          docValidity[cat] = {
            validity: "NOT_REQUIRED",
            label: "NO NEED",
            subText: "Not required",
          };
          continue;
        }

        if (st === "PENDING") {
          missingDocsCount++;
          docValidity[cat] = {
            validity: "MISSING",
            label: "PENDING",
            subText: "Not submitted",
          };
          continue;
        }

        // It is DONE - determine expiry
        let expDate: Date | null = null;
        if (meta?.expiry) {
          const d = new Date(meta.expiry);
          if (!isNaN(d.getTime())) expDate = d;
        } else if (cat === "Police Clearance" && meta?.date) {
          const d = new Date(meta.date);
          if (!isNaN(d.getTime())) {
            expDate = new Date(d.getTime() + 180 * 24 * 60 * 60 * 1000);
          }
        }

        if (!expDate) {
          validDocsCount++;
          docValidity[cat] = {
            validity: "VALID",
            label: "DONE",
            subText: meta?.number ? `#${meta.number}` : meta?.detail || "Valid",
          };
          continue;
        }

        const diffMs = expDate.getTime() - now.getTime();
        const diffDays = Math.ceil(diffMs / (1000 * 60 * 60 * 24));
        const formattedDate = expDate.toISOString().split("T")[0];

        const urgency =
          diffDays < 0
            ? "EXPIRED"
            : diffDays <= 15
            ? "CRITICAL"
            : diffDays <= 60
            ? "WARNING"
            : "SAFE";

        if (diffDays < 0) {
          expiredDocsCount++;
          docValidity[cat] = {
            validity: "EXPIRED",
            urgency,
            label: "EXPIRED",
            subText: `Expired (${formattedDate})`,
            daysRemaining: diffDays,
            expiryDate: formattedDate,
          };
        } else if (diffDays <= 30) {
          expiringSoonDocsCount++;
          docValidity[cat] = {
            validity: "EXPIRING_SOON",
            urgency,
            label: "EXPIRING",
            subText: `Exp in ${diffDays}d (${formattedDate})`,
            daysRemaining: diffDays,
            expiryDate: formattedDate,
          };
        } else {
          validDocsCount++;
          docValidity[cat] = {
            validity: "VALID",
            urgency,
            label: "VALID",
            subText: `Exp: ${formattedDate}`,
            daysRemaining: diffDays,
            expiryDate: formattedDate,
          };
        }
      }

      const isFullyReady = missingDocsCount === 0 && expiredDocsCount === 0;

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
        agent: file.agent && file.agent !== "N/A" ? file.agent : "Direct Walk-in",
        officer: file.assignedTo?.name ?? "Office Operations",
        office: file.office?.name ?? "Dhaka Head Office",
        company: companyName,
        profession: professionName,
        currentStage: file.currentStage || "Passport Entry",
        fileStatus: file.status || "ACTIVE",
        medicalResult: file.medical?.[0]?.result || null,
        visaStatus: file.visas?.[0]?.status || null,
        manpowerStatus: file.manpower?.[0]?.status || null,
        statuses,
        docAttachments,
        docFileNames,
        docMeta,
        docValidity,
        expiredDocsCount,
        expiringSoonDocsCount,
        missingDocsCount,
        validDocsCount,
        isFullyReady,
      };
    });

    if (url.searchParams.get("view") === "workflow") {
      const collected = rows.map((row, index) => {
        const file = files[index];
        const destination = dbCountries.find(item => item.name.toLowerCase() === file.country.toLowerCase() || item.code.toLowerCase() === file.country.toLowerCase());
        const stages = destination?.workflow.length ? destination.workflow : getDefaultStagesForCountry(file.country, destination?.workflowType).map((item, order) => ({ code: item.code, name: item.label, active: true, sortOrder: order, description: item.description, isCustom: false }));
        const checklist = buildDocumentChecklist({ stages, currentStage: file.currentStage, profession: file.profession || file.candidate.profession || "", documents: [...new Map([...file.documents, ...file.candidate.documents].map(document => [document.id, document])).values()], events: file.workflowEvents, legacyExpiry: { PASSPORT: file.passport?.expiryDate, MEDICAL: file.medical[0]?.expiryDate, PCC: file.police[0]?.expiryDate, TAKAMUL: file.takamul[0]?.expiryDate, VISA_STAMPING: file.visas[0]?.expiryDate } });
        return { id: row.id, fileNo: row.fileNo, candidateId: row.candidateId, candidateNo: row.candidateNo, name: row.name, phone: row.phone, passport: row.passport, country: destination?.name || file.country, agent: row.agent, profession: row.profession, currentStage: row.currentStage, checklist, summary: checklistSummary(checklist), configured: !!destination?.workflow.length };
      });
      const scoped = collected.filter(row => (!country || row.country.toLowerCase() === country.toLowerCase()) && (!agent || row.agent === agent) && (!stage || row.currentStage === stage) && (!q || [row.name, row.phone, row.passport, row.fileNo, row.candidateNo, row.agent].join(" ").toLowerCase().includes(q)));
      const filtered = scoped.filter(row => (!wanted || row.checklist.some(item => item.state === wanted)) && (!health || (health === "MISSING" ? row.summary.missing > 0 : health === "PENDING" ? row.summary.pending > 0 : health === "EXPIRY" ? row.summary.expired + row.summary.expiring > 0 : health === "READY" ? row.summary.ready : true)));
      const selectedCountry = dbCountries.find(item => item.name.toLowerCase() === country.toLowerCase());
      const configuredColumns = selectedCountry?.workflow.filter(stage => stage.active).flatMap(stage => (parseRequirementMetadata(stage.description).documents ?? defaultDocumentRequirements(stage.code, stage.name, stage.isCustom)).map(requirement => ({ key: `${stage.code}:${requirement.id}`, label: requirement.label, stage: stage.name }))) || [];
      const columns = Array.from(new Map(scoped.flatMap(row => row.checklist.map(item => [item.key, { key: item.key, label: item.label, stage: item.stageName }] as const))).values());
      const totals = scoped.reduce((sum, row) => ({ missing: sum.missing + row.summary.missing, pending: sum.pending + row.summary.pending, expiry: sum.expiry + row.summary.expired + row.summary.expiring, ready: sum.ready + Number(row.summary.ready) }), { missing: 0, pending: 0, expiry: 0, ready: 0 });
      const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
      const safePage = Math.min(page, totalPages);
      return Response.json({ data: filtered.slice((safePage - 1) * pageSize, safePage * pageSize), totals, columns: country ? (configuredColumns.length ? configuredColumns : columns) : [], filters: { countries: activeCountryNames, agents: [...new Set(collected.map(row => row.agent))], stages: [...new Set(collected.map(row => row.currentStage))] }, meta: { page: safePage, pageSize, total: filtered.length, totalPages } });
    }

    const filtered = rows.filter((row) => {
      const matchesQ =
        !q ||
        [
          row.name,
          row.phone,
          row.passport,
          row.fileNo,
          row.candidateNo,
          row.agent,
          row.country,
          row.rawCountry,
          row.company,
          row.profession,
        ].some((v) => v.toLowerCase().includes(q));
      const matchesStatus = !wanted || Object.values(row.statuses).includes(wanted as never);
      const matchesCategory =
        !selectedCategory ||
        (selectedCategory in row.statuses &&
          (wanted ? row.statuses[selectedCategory as (typeof categories)[number]] === wanted : true));
      const targetCountry = country.trim().toLowerCase();
      const rCountry = (row.country || "").toLowerCase();
      const rRawCountry = (row.rawCountry || "").toLowerCase();
      const matchesCountry =
        !country ||
        targetCountry === "all" ||
        targetCountry === "all countries" ||
        rCountry === targetCountry ||
        rRawCountry === targetCountry ||
        (Boolean(rCountry) && targetCountry.includes(rCountry)) ||
        (Boolean(targetCountry) && rCountry.includes(targetCountry)) ||
        (Boolean(rRawCountry) && targetCountry.includes(rRawCountry)) ||
        (targetCountry.includes("saudi") && (rCountry.includes("saudi") || rCountry.includes("ksa"))) ||
        (targetCountry.includes("dubai") && (rCountry.includes("dubai") || rCountry.includes("uae") || rCountry.includes("emirates") || rRawCountry.includes("dubai"))) ||
        (targetCountry.includes("other") && !/saudi|dubai|uae|emirates|ksa/i.test(rCountry));
      const matchesAgent =
        !agent ||
        (agent === "DIRECT"
          ? /direct/i.test(row.agent)
          : row.agent.toLowerCase() === agent.toLowerCase());
      const matchesStage = !stage || row.currentStage.toLowerCase() === stage.toLowerCase();
      const matchesHealth =
        !health ||
        (health === "EXPIRED" && row.expiredDocsCount > 0) ||
        (health === "EXPIRING_SOON" && row.expiringSoonDocsCount > 0) ||
        (health === "MISSING" && row.missingDocsCount > 0) ||
        (health === "VALID" && row.isFullyReady);

      return matchesQ && matchesStatus && matchesCategory && matchesCountry && matchesAgent && matchesStage && matchesHealth;
    });

    const summary = Object.fromEntries(
      categories.map((name) => [
        name,
        {
          PENDING: filtered.filter((r) => r.statuses[name] === "PENDING").length,
          DONE: filtered.filter((r) => r.statuses[name] === "DONE").length,
          "NO NEED": filtered.filter((r) => r.statuses[name] === "NO NEED").length,
        },
      ])
    );

    let totalCriticalDocs = 0;
    let totalWarningDocs = 0;
    let totalSafeDocs = 0;

    for (const r of filtered) {
      for (const cat of categories) {
        const val = r.docValidity?.[cat];
        if (!val || val.validity === "NOT_REQUIRED" || val.validity === "MISSING") continue;
        if (typeof val.daysRemaining === "number") {
          if (val.daysRemaining < 0) {
            // Already counted in expired
          } else if (val.daysRemaining <= 15) {
            totalCriticalDocs++;
          } else if (val.daysRemaining <= 60) {
            totalWarningDocs++;
          } else {
            totalSafeDocs++;
          }
        }
      }
    }

    const healthSummary = {
      totalExpiredDocs: filtered.reduce((acc, r) => acc + r.expiredDocsCount, 0),
      totalExpiringSoonDocs: filtered.reduce((acc, r) => acc + r.expiringSoonDocsCount, 0),
      totalCriticalDocs,
      totalWarningDocs,
      totalSafeDocs,
      totalMissingDocs: filtered.reduce((acc, r) => acc + r.missingDocsCount, 0),
      totalValidDocs: filtered.reduce((acc, r) => acc + r.validDocsCount, 0),
      candidatesWithExpired: filtered.filter((r) => r.expiredDocsCount > 0).length,
      candidatesWithExpiringSoon: filtered.filter((r) => r.expiringSoonDocsCount > 0).length,
      candidatesWithMissing: filtered.filter((r) => r.missingDocsCount > 0).length,
      candidatesComplete: filtered.filter((r) => r.isFullyReady).length,
    };

    const offset = (page - 1) * pageSize;
    return Response.json({
      data: filtered.slice(offset, offset + pageSize),
      summary,
      healthSummary,
      categories,
      filters: {
        countries: activeCountryNames,
        agents: [...new Set(rows.map((r) => r.agent).filter(Boolean))].sort(),
        stages: [...new Set(rows.map((r) => r.currentStage).filter(Boolean))].sort(),
      },
      meta: {
        page,
        pageSize,
        total: filtered.length,
        totalFiles: filtered.length,
        totalPages: Math.max(1, Math.ceil(filtered.length / pageSize)),
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}

const uploadSchema = z
  .object({
    fileId: z.string().min(1).optional(),
    candidateId: z.string().min(1).optional(),
    category: z.string().trim().min(1).max(150).default("General Document"),
    fileData: z.string().min(1),
    fileName: z.string().trim().min(1).max(255),
  })
  .refine((input) => input.fileId || input.candidateId, {
    message: "A file or candidate identifier is required.",
  });

function decodeDataUrl(value: string, fileName: string) {
  if (value.length > 14 * 1024 * 1024) {
    throw new AppError("FILE_SIZE_INVALID", "File size must not exceed 10 MB.", 422);
  }
  const match = /^data:([^;,]+);base64,([A-Za-z0-9+/=\r\n]+)$/.exec(value);
  if (!match) {
    throw new AppError("FILE_CONTENT_INVALID", "The uploaded file content is invalid.", 422);
  }
  const mimeType = match[1] === "image/jpg" ? "image/jpeg" : match[1].toLowerCase();
  const bytes = Buffer.from(match[2].replaceAll(/\s/g, ""), "base64");
  if (!bytes.length) {
    throw new AppError("FILE_CONTENT_INVALID", "The uploaded file is empty.", 422);
  }
  // Verify the real content type via magic bytes; never trust the client-declared MIME.
  const startsWith = (...sig: number[]) => sig.every((b, i) => bytes[i] === b);
  const detected = startsWith(0x25, 0x50, 0x44, 0x46) ? "application/pdf"
    : startsWith(0xff, 0xd8, 0xff) ? "image/jpeg"
    : startsWith(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a) ? "image/png"
    : bytes.length > 12 && startsWith(0x52, 0x49, 0x46, 0x46) && bytes.subarray(8, 12).toString("ascii") === "WEBP" ? "image/webp"
    : null;
  if (!detected || detected !== mimeType) {
    throw new AppError("FILE_TYPE_INVALID", "Only PDF, JPEG, PNG or WebP files are accepted, and the content must match the file type.", 422);
  }
  return new File([new Uint8Array(bytes)], fileName, { type: detected });
}

async function POSTHandler(request: Request) {
  try {
    const session = await getSession();
    if (!session) throw new AppError("UNAUTHORIZED", "Sign in is required.", 401);
    const roleName = session.user.role?.name || "";
    const appRole = toAppRole(roleName);
    const isSuperAdmin = appRole === "SUPER_ADMIN";
    const isProcessingOfficer = appRole === "PROCESSING_OFFICER";

    // Reject oversize bodies before buffering/parsing them (base64 of 10 MB is ~13.4 MB).
    const declaredLength = Number(request.headers.get("content-length"));
    if (!Number.isFinite(declaredLength) || declaredLength <= 0 || declaredLength > 15 * 1024 * 1024) {
      throw new AppError("FILE_SIZE_INVALID", "File size must not exceed 10 MB.", declaredLength > 0 ? 413 : 411);
    }
    const input = uploadSchema.parse(await request.json());
    const processingFile = await prisma.processingFile.findFirst({
      where: {
        ...(input.fileId ? { id: input.fileId } : { candidateId: input.candidateId }),
        ...officeScope(session),
        ...(isProcessingOfficer ? { assignedToId: session.userId } : {}),
      },
      orderBy: { createdAt: "desc" },
      select: { id: true },
    });
    if (!processingFile) {
      throw new AppError("NOT_FOUND", "Processing file not found in your data scope.", 404);
    }

    const { stored: _stored, document: _inner, ...document } = await uploadDocument(
      {
        fileId: processingFile.id,
        type: input.category,
        file: decodeDataUrl(input.fileData, input.fileName),
      },
      session,
    );
    return Response.json(
      {
        success: true,
        message: `${input.category} uploaded successfully. Verification is pending.`,
        data: document,
      },
      { status: 201 },
    );
  } catch (error) {
    return errorResponse(error);
  }
}
