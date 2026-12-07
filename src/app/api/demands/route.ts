import { withApiAccess } from "@/lib/api-access";
export const GET = withApiAccess("demands", GETHandler);
export const POST = withApiAccess("demands", POSTHandler);
import { can, officeScope } from "@/lib/authorization";
import { randomUUID } from "node:crypto";
import { AppError, errorResponse } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { toAppRole } from "@/lib/roles";
import { privateStorage } from "@/server/storage";
import { syncDemandToCountryPackage } from "@/lib/country-package-sync";
import { MAX_DEMAND_DOCUMENTS, storeDemandDocuments, removeStoredDocument } from "@/server/demand-documents";

// Must match the statuses the demand PATCH accepts.
const KNOWN_STATUSES = ["Draft", "Approved", "Active", "Completed", "Expired", "On Hold"];

const text = (form: FormData, key: string) => String(form.get(key) ?? "").trim();
const numeric = (form: FormData, key: string, fallback = 0) => {
  const value = Number(text(form, key) || fallback);
  if (!Number.isFinite(value) || value < 0)
    throw new AppError("NUMBER_INVALID", `${key} must be a valid positive number.`, 422);
  return value;
};

const suffix = () => randomUUID().replace(/-/g, "").slice(0, 8).toUpperCase();
const isUniqueViolation = (error: unknown) => (error as { code?: string } | null)?.code === "P2002";
async function withUniqueRetry<T>(fn: (suffixValue: string) => Promise<T>, attempts = 5): Promise<T> {
  for (let i = 0; ; i++) {
    try {
      return await fn(suffix());
    } catch (error) {
      if (!isUniqueViolation(error) || i >= attempts - 1) throw error;
    }
  }
}

const imageTypes = new Set(["image/jpeg", "image/png", "image/webp"]);
async function storeImage(form: FormData, key: string, userId: string) {
  const file = form.get(key);
  if (!(file instanceof File) || !file.size) return null;
  if (!imageTypes.has(file.type))
    throw new AppError("FILE_TYPE_INVALID", "Only JPEG, PNG and WebP images are allowed.", 422);
  if (file.size > 5 * 1024 * 1024)
    throw new AppError("FILE_SIZE_INVALID", "Each image must be 5 MB or smaller.", 422);
  const stored = await privateStorage().put({
    bytes: new Uint8Array(await file.arrayBuffer()),
    originalName: file.name,
    mimeType: file.type,
  });
  try {
    return await prisma.storedObject.create({
      data: {
        ...stored,
        originalName: file.name,
        mimeType: file.type,
        scanStatus: "Pending",
        createdBy: userId,
      },
    });
  } catch (error) {
    await privateStorage().remove(stored.objectKey).catch(() => {});
    throw error;
  }
}

async function GETHandler(request: Request) {
  try {
    const session = await getSession();
    if (!session) throw new AppError("UNAUTHORIZED", "Sign in is required.", 401);
    if (!(await can(session, "partners", "View")))
      throw new AppError("FORBIDDEN", "Works and demands view permission is required.", 403);

    const url = new URL(request.url),
      q = url.searchParams.get("q")?.trim() ?? "",
      page = Math.max(1, Number(url.searchParams.get("page") || 1)),
      pageSize = Math.min(50, Math.max(10, Number(url.searchParams.get("pageSize") || 10)));

    const where = {
      company: officeScope(session),
      ...(q
        ? {
            OR: [
              { demandNo: { contains: q } },
              { title: { contains: q } },
              { profession: { contains: q } },
              { country: { contains: q } },
              { company: { name: { contains: q } } },
            ],
          }
        : {}),
    };

    const [rows, total, offices, companies, registeredCountries] = await Promise.all([
      prisma.demand.findMany({
        where,
        include: {
          company: { include: { office: true } },
          _count: { select: { processingFiles: true } },
        },
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      prisma.demand.count({ where }),
      prisma.office.findMany({
        select: { id: true, code: true, name: true, country: true },
        orderBy: { name: "asc" },
      }),
      prisma.company.findMany({
        where: officeScope(session),
        select: { id: true, code: true, name: true, country: true, officeId: true },
        orderBy: { name: "asc" },
      }),
      prisma.country.findMany({
        where: { active: true },
        select: { name: true },
        orderBy: { name: "asc" },
      }),
    ]);

    // Country options = active destinations from Country Setup only (nothing hardcoded).
    const allDistinctCountries = Array.from(new Set(registeredCountries.map((rc) => rc.name).filter(Boolean))).sort();

    const mappedRows = rows.map((row) => {
      const requirements = (row.requirements ?? {}) as Record<string, unknown>;
      const requirementsOut = requirements;
      return {
        ...row,
        salary: Number(row.salary ?? 0),
        visaRate: Number(row.visaRate ?? 0),
        requirements: requirementsOut,
      };
    });

    return Response.json({
      data: mappedRows,
      filters: { offices, companies, countries: allDistinctCountries },
      meta: {
        page,
        pageSize,
        total,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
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
    if (!(await can(session, "office-vendor", "Add"))) {
      throw new AppError("FORBIDDEN", "Permission required to create Works & Demands. Please contact a Super Administrator.", 403);
    }

    const form = await request.formData();
    let companyId = text(form, "companyId");
    let officeId = text(form, "officeId");
    let country = text(form, "country");
    const customOfficeName = text(form, "customOfficeName");
    const customCountry = text(form, "customCountry");
    const customCompanyName = text(form, "customCompanyName");
    const companyName = text(form, "companyName");
    const profession = text(form, "profession");

    // Dynamic Country
    // An omitted quantity defaults to 1; an explicit 0 is stored as 0, never silently promoted.
    const visaQuantity = Math.trunc(numeric(form, "visaQuantity", 1));
    const saleVisaQuantity = Math.trunc(numeric(form, "saleVisaQuantity", 0));
    if (saleVisaQuantity > visaQuantity)
      throw new AppError("QUANTITY_INVALID", "Assigned quantity cannot exceed visa quantity.", 422);
    const formStatus = text(form, "status");
    if (formStatus && !KNOWN_STATUSES.includes(formStatus))
      throw new AppError("STATUS_INVALID", `status must be one of: ${KNOWN_STATUSES.join(", ")}.`, 422);
    const salaryValue = numeric(form, "salary");
    const visaRateValue = numeric(form, "visaRate");
    const deadlineText = text(form, "deadline");
    const deadlineValue = deadlineText ? new Date(deadlineText) : undefined;
    if (deadlineValue && Number.isNaN(deadlineValue.getTime()))
      throw new AppError("DEADLINE_INVALID", "Deadline must be a valid date.", 422);

    if (country === "new" && customCountry) {
      country = customCountry;
    } else if (!country && customCountry) {
      country = customCountry;
    }
    if (!country) country = "Saudi Arabia";
    const activeCountries = await prisma.country.findMany({ where: { active: true }, select: { name: true } });
    if (!activeCountries.some((c) => c.name.toLowerCase() === country.toLowerCase()))
      throw new AppError("COUNTRY_INACTIVE", "Select an active country from Country Setup.", 422);

    // Dynamic Office
    if ((officeId === "new" || !officeId) && customOfficeName) {
      const newOffice = await withUniqueRetry((sfx) =>
        prisma.office.create({
          data: {
            code: `OFF-${sfx}`,
            name: customOfficeName,
            country: country || "Bangladesh",
          },
        }),
      );
      officeId = newOffice.id;
    } else if (!officeId || officeId === "new") {
      const defaultOff = await prisma.office.findFirst({ where: { code: "DHK-HO" } }) || await prisma.office.findFirst();
      if (defaultOff) officeId = defaultOff.id;
    }

    // Dynamic Company
    let company: any = null;
    const targetCompanyName = (companyName || customCompanyName || "").trim();

    if (targetCompanyName) {
      const existingCompany = await prisma.company.findFirst({
        where: { AND: [{ name: targetCompanyName }, officeScope(session)] },
      });

      if (existingCompany) {
        company = existingCompany;
        companyId = existingCompany.id;
      } else {
        company = await withUniqueRetry((sfx) =>
          prisma.company.create({
            data: {
              code: `CMP-${sfx}`,
              name: targetCompanyName,
              country: country || "Saudi Arabia",
              officeId: officeId || null,
            },
          }),
        );
        companyId = company.id;
      }
    } else if (companyId && companyId !== "new") {
      company = await prisma.company.findFirst({ where: { AND: [{ id: companyId }, officeScope(session)] } });
      if (!company) throw new AppError("COMPANY_NOT_FOUND", "Company not found in your data scope.", 404);
    }

    if (!company) {
      company = await withUniqueRetry((sfx) =>
        prisma.company.create({
          data: {
            code: `CMP-${sfx}`,
            name: targetCompanyName || "Foreign Partner Co.",
            country: country || "Saudi Arabia",
            officeId: officeId || null,
          },
        }),
      );
      companyId = company.id;
    }

    const uploads = form.getAll("documents").filter((f): f is File => f instanceof File && f.size > 0);
    if (uploads.length > MAX_DEMAND_DOCUMENTS)
      throw new AppError("TOO_MANY_FILES", `At most ${MAX_DEMAND_DOCUMENTS} documents can be attached.`, 422);
    const storedIds: string[] = [];
    const cleanupUploads = async () => { await Promise.all(storedIds.map((id) => removeStoredDocument(id).catch(() => {}))); };
    let documents: Awaited<ReturnType<typeof storeDemandDocuments>> = [];
    let fileOne: Awaited<ReturnType<typeof storeImage>> = null;
    let fileTwo: Awaited<ReturnType<typeof storeImage>> = null;
    try {
      documents = await storeDemandDocuments(uploads, session.userId);
      storedIds.push(...documents.map((d) => d.id));
      fileOne = await storeImage(form, "fileOne", session.userId);
      if (fileOne) storedIds.push(fileOne.id);
      fileTwo = await storeImage(form, "fileTwo", session.userId);
      if (fileTwo) storedIds.push(fileTwo.id);
    } catch (error) {
      await cleanupUploads();
      throw error;
    }

    const initialStatus = formStatus || "Active";

    const data = {
      title: text(form, "title") || `${company.name} ${profession || "Work Demand"}`,
      country,
      profession: profession || "General",
      quantity: visaQuantity,
      salary: salaryValue || undefined,
      currency: text(form, "currency") || "BDT",
      visaQuantity,
      assignedQuantity: saleVisaQuantity,
      visaRate: visaRateValue || undefined,
      deadline: deadlineValue,
      requirements: {
        officeId,
        workHour: text(form, "workHour"),
        workLocation: text(form, "workLocation"),
        saleVisaQuantity,
        note: text(form, "note"),
        documents,
        fileOneId: fileOne?.id ?? null,
        fileTwoId: fileTwo?.id ?? null,
      },
    };

    let demand;
    try {
    demand = await withUniqueRetry((sfx) =>
      prisma.$transaction(async (tx) => {
        const created = await tx.demand.create({
          data: {
            ...data,
            companyId: company.id,
            demandNo: `DEM-${new Date().getFullYear()}-${sfx}`,
            status: initialStatus,
          },
        });

        await tx.auditLog.create({
          data: {
            userId: session.userId,
            role: session.user.role.name,
            module: "Works & Demands",
            recordId: created.id,
            action: "CREATE",
            newValue: { demandNo: created.demandNo, quantity: created.quantity },
            correlationId: crypto.randomUUID(),
          },
        });

        return created;
      }),
    );
    } catch (error) {
      await cleanupUploads();
      throw error;
    }

    // Auto-sync this demand to its specific destination country's Packages & Pricing
    await syncDemandToCountryPackage(demand.id);

    return Response.json({ data: demand }, { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}
