import { withApiAccess } from "@/lib/api-access";
export const GET = withApiAccess("dubai-documents", GETHandler);
export const POST = withApiAccess("dubai-documents", POSTHandler);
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
            },
          },
          passport: true,
          police: true,
          medical: true,
          mofa: true,
          takamul: true,
          biometrics: true,
          manpower: true,
          visas: true,
          companyRecord: true,
          assignedTo: { select: { name: true } },
          office: { select: { name: true } },
          documents: {
            orderBy: { updatedAt: "desc" },
            include: {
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
        orderBy: { name: "asc" },
      }),
    ]);

    const activeCountryNames = [
      ...dbCountries.map((c) => c.name),
      "Other",
    ].filter((name, idx, arr) => arr.indexOf(name) === idx);

    const rows = files.map((file) => {
      const profession = (file.profession ?? file.candidate.profession ?? "").toLowerCase();
      const docs = file.documents;
      const rawCountry = (file.country || "").trim();
      const isDubaiCountry = /dubai|uae|emirates/i.test(rawCountry);
      const isSaudiCountry = /saudi|ksa/i.test(rawCountry);
      const isDriver = /driver|driving|heavy|light|operator|chauffeur/i.test(profession);
      const isUnskilled = /cleaner|labor|helper|domestic|packing/i.test(profession);

      // 1. Passport
      const hasPassport = Boolean(file.passport?.passportNumber || file.candidate?.passportNo);
      const passportStatus = hasPassport ? "DONE" : "PENDING";

      // 2. Medical
      const hasMedical =
        file.medical.length > 0 ||
        docs.some((d) => /medical/i.test(d.type) && ["UPLOADED", "VERIFIED"].includes(d.status));
      const medicalStatus = hasMedical ? "DONE" : "PENDING";

      // 3. Police Clearance
      const hasPolice =
        file.police.length > 0 ||
        docs.some((d) => /police|pc document|pcc/i.test(d.type) && ["UPLOADED", "VERIFIED"].includes(d.status));
      const pcStatus = isDubaiCountry ? "NO NEED" : hasPolice ? "DONE" : "PENDING";

      // 4. Skill Certificate (Takamul SVP for Saudi / Trade Cert for Skilled)
      const hasCert =
        docs.some((d) => /certificate|cert|diploma|skill|takamul/i.test(d.type) && ["UPLOADED", "VERIFIED"].includes(d.status)) ||
        file.candidate.educations.length > 0 ||
        file.takamul.some((t) => t.status === "PASSED" || Boolean(t.certificateNumber));
      const certStatus = isSaudiCountry ? (hasCert ? "DONE" : "PENDING") : isUnskilled ? "NO NEED" : hasCert ? "DONE" : "PENDING";

      // 5. Driving Licence
      const hasLicence =
        docs.some((d) => /licen[cs]e/i.test(d.type) && ["UPLOADED", "VERIFIED"].includes(d.status)) ||
        file.candidate.experiences.some((e) => /driver|licen[cs]e/i.test(e.role));
      const licenceStatus = isDriver ? (hasLicence ? "DONE" : "PENDING") : "NO NEED";

      // 6. Visa Copy
      const hasVisa =
        file.visas.some((v) => Boolean(v.visaNumber) && v.status !== "Rejected") ||
        file.mofa.some((m) => m.status === "Approved") ||
        docs.some((d) => /visa|evisa/i.test(d.type) && ["UPLOADED", "VERIFIED"].includes(d.status));
      const visaStatus = hasVisa ? "DONE" : "PENDING";

      // 7. BMET Smart Card
      const hasManpower =
        file.manpower.some((m) => Boolean(m.reference) || ["APPROVED", "ISSUED", "SUBMITTED", "Approved", "Issued", "Submitted"].includes(m.status || "")) ||
        docs.some((d) => /manpower|smartcard/i.test(d.type) && ["UPLOADED", "VERIFIED"].includes(d.status));
      const manpowerStatus = hasManpower ? "DONE" : "PENDING";

      // 8. Flight Ticket
      const hasFlight =
        file.status === "COMPLETED" ||
        file.currentStage === "Flight" ||
        docs.some((d) => /flight|ticket/i.test(d.type) && ["UPLOADED", "VERIFIED"].includes(d.status));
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

      const attachmentUrl = (pattern: RegExp) => {
        const document = docs.find((item) => pattern.test(item.type));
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
      const medicalExpiry = file.medical?.[0]?.expiryDate ? file.medical[0].expiryDate.toISOString() : null;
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
        docMeta,
        docValidity,
        expiredDocsCount,
        expiringSoonDocsCount,
        missingDocsCount,
        validDocsCount,
        isFullyReady,
      };
    });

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
      const matchesCountry =
        !country ||
        targetCountry === "all" ||
        targetCountry === "all countries" ||
        row.country.toLowerCase() === targetCountry ||
        row.rawCountry.toLowerCase() === targetCountry ||
        (targetCountry.includes("saudi") && row.country.toLowerCase().includes("saudi")) ||
        (targetCountry.includes("dubai") && (row.country.toLowerCase().includes("dubai") || row.rawCountry.toLowerCase().includes("dubai"))) ||
        (targetCountry.includes("other") && !/saudi|dubai|uae|emirates/i.test(row.country));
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

    for (const r of rows) {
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
      totalExpiredDocs: rows.reduce((acc, r) => acc + r.expiredDocsCount, 0),
      totalExpiringSoonDocs: rows.reduce((acc, r) => acc + r.expiringSoonDocsCount, 0),
      totalCriticalDocs,
      totalWarningDocs,
      totalSafeDocs,
      totalMissingDocs: rows.reduce((acc, r) => acc + r.missingDocsCount, 0),
      totalValidDocs: rows.reduce((acc, r) => acc + r.validDocsCount, 0),
      candidatesWithExpired: rows.filter((r) => r.expiredDocsCount > 0).length,
      candidatesWithExpiringSoon: rows.filter((r) => r.expiringSoonDocsCount > 0).length,
      candidatesWithMissing: rows.filter((r) => r.missingDocsCount > 0).length,
      candidatesComplete: rows.filter((r) => r.isFullyReady).length,
    };

    const offset = (page - 1) * pageSize;
    return Response.json({
      data: filtered.slice(offset, offset + pageSize),
      summary,
      healthSummary,
      categories,
      filters: {
        countries: isProcessingOfficer
          ? [...new Set(rows.map((r) => r.country).filter(Boolean))].sort()
          : activeCountryNames,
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
  return new File([new Uint8Array(bytes)], fileName, { type: mimeType });
}

async function POSTHandler(request: Request) {
  try {
    const session = await getSession();
    if (!session) throw new AppError("UNAUTHORIZED", "Sign in is required.", 401);
    const roleName = session.user.role?.name || "";
    const appRole = toAppRole(roleName);
    const isSuperAdmin = appRole === "SUPER_ADMIN";
    const isProcessingOfficer = appRole === "PROCESSING_OFFICER";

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

    const document = await uploadDocument(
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
