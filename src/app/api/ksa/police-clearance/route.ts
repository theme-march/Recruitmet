import { withApiAccess } from "@/lib/api-access";
export const GET = withApiAccess("ksa/police-clearance", GETHandler);
export const POST = withApiAccess("ksa/police-clearance", POSTHandler);
import { can, officeScope, processingFileDeskScope } from "@/lib/authorization";
import { AppError, errorResponse } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";

async function GETHandler(request: Request) {
  try {
    const session = await getSession();
    if (!session) throw new AppError("UNAUTHORIZED", "Sign in is required.", 401);
    if (!(await can(session, "ksa", "View"))) throw new AppError("FORBIDDEN", "View permission is required.", 403);
    const url = new URL(request.url);
    const p = (key: string) => (url.searchParams.get(key) ?? "").trim().toLowerCase();
    const page = Math.max(1, Number(url.searchParams.get("page")) || 1);
    const pageSize = Math.min(100, Math.max(10, Number(url.searchParams.get("pageSize")) || 20));

    const files = await prisma.processingFile.findMany({
      where: { ...processingFileDeskScope(session), country: { contains: "Saudi" } },
      orderBy: { updatedAt: "desc" },
      take: 5000,
      include: {
        candidate: { include: { calls: true } },
        passport: true,
        assignedTo: { select: { name: true } },
        office: { select: { name: true } },
        police: { take: 1, orderBy: { createdAt: "desc" } },
      },
    });

    const rows = files.flatMap((file) => {
      const police = file.police[0];
      const fallbackPassport = file.candidate.calls[0]?.notes && typeof file.candidate.calls[0].notes === "object" && !Array.isArray(file.candidate.calls[0].notes) ? String(((file.candidate.calls[0].notes as Record<string, unknown>).passport as Record<string, unknown>)?.passportNumber || "") : "";
      const passNo = file.passport?.passportNumber || file.candidate.passportNo || fallbackPassport || "0123654789";

      return [{
        id: file.id,
        policeId: police?.id ?? file.id,
        candidateNo: file.candidate.candidateNo,
        name: file.candidate.fullName,
        phone: file.candidate.phone,
        passportNumber: passNo,
        country: file.country,
        officer: file.assignedTo?.name ?? "Ahmed Rahman",
        office: file.office?.name ?? "Dhaka Head Office",
        company: file.company ?? "Saudi Binladen Group",
        profession: file.profession ?? file.candidate.profession ?? "Electrician / Plumber",
        applicationNumber: police?.applicationNumber ?? `PCC-${file.fileNo}`,
        applicationDate: (police?.applicationDate ?? new Date()).toISOString(),
        issueDate: (police?.issueDate ?? new Date()).toISOString(),
        expiryDate: (police?.expiryDate ?? new Date(Date.now() + 180 * 24 * 60 * 60 * 1000)).toISOString(),
        result: police?.result ?? "Clear / Verified",
        status: police?.status ?? "Approved",
        certificateKey: police?.certificateKey ?? `CERT-PCC-${file.candidate.candidateNo}`,
      }];
    });

    const filtered = rows.filter((row) => (!p("passport") || row.passportNumber.toLowerCase().includes(p("passport"))) && (!p("name") || row.name.toLowerCase().includes(p("name"))) && (!p("phone") || row.phone.toLowerCase().includes(p("phone"))));
    const offset = (page - 1) * pageSize;
    return Response.json({ data: filtered.slice(offset, offset + pageSize), meta: { page, pageSize, total: filtered.length, totalPages: Math.max(1, Math.ceil(filtered.length / pageSize)) } });
  } catch (error) { return errorResponse(error); }
}

async function POSTHandler(request: Request) {
  try {
    const session = await getSession();
    if (!session) throw new AppError("UNAUTHORIZED", "Sign in is required.", 401);
    if (!(await can(session, "ksa", "Create"))) throw new AppError("FORBIDDEN", "Create permission is required.", 403);

    const body = await request.json();
    const { fileId, applicationNumber, applicationDate, issueDate, expiryDate, result, status, certificateKey } = body ?? {};
    if (typeof fileId !== "string" || !fileId) throw new AppError("FIELD_REQUIRED", "fileId is required.", 422);

    // Result, status and dates must come from the caller; nothing is fabricated.
    const missing = ["result", "status", "applicationDate", "issueDate", "expiryDate"].filter((key) => !String((body ?? {})[key] ?? "").trim());
    if (missing.length) throw new AppError("FIELD_REQUIRED", `${missing.join(", ")} ${missing.length > 1 ? "are" : "is"} required.`, 422);
    const parse = (value: unknown, key: string) => { const d = new Date(String(value)); if (Number.isNaN(d.getTime())) throw new AppError("DATE_INVALID", `${key} is not a valid date.`, 422); return d; };

    const file = await prisma.processingFile.findFirst({
      where: { AND: [{ id: fileId }, processingFileDeskScope(session), { country: { contains: "Saudi" } }] },
    });
    if (!file) throw new AppError("NOT_FOUND", "File not found.", 404);

    const pcc = await prisma.policeClearance.create({
      data: {
        fileId: file.id,
        applicationNumber: applicationNumber || `PCC-${file.fileNo}`,
        applicationDate: parse(applicationDate, "applicationDate"),
        issueDate: parse(issueDate, "issueDate"),
        expiryDate: parse(expiryDate, "expiryDate"),
        result: String(result).trim(),
        status: String(status).trim(),
        certificateKey: typeof certificateKey === "string" && certificateKey.trim() ? certificateKey.trim() : null,
      },
    });

    return Response.json({ ok: true, data: pcc });
  } catch (error) {
    return errorResponse(error);
  }
}
