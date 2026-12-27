import "server-only";

import * as XLSX from "xlsx";
import { can } from "@/lib/authorization";
import { candidateExportRows, CANDIDATE_EXPORT_WIDTHS } from "@/lib/candidate-export";
import { AppError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { toAppRole } from "@/lib/roles";
import type { AwaitedSession } from "@/lib/types";
import { documentTrashedAt } from "@/lib/workflow-history";
import type { ZipEntry } from "@/lib/zip-stream";
import { getCandidatesData, type CandidateQueryOptions } from "@/server/data/candidates";
import { privateStorage } from "@/server/storage";

type Session = NonNullable<AwaitedSession>;

const MAX_CANDIDATES = 500;
const MAX_BYTES = 1024 * 1024 * 1024;

/** Safe as a file or folder name on Windows and macOS; letters of any language are kept. */
const safeName = (value: string) =>
  value.replace(/[\u0000-\u001f<>:"/\\|?*]+/g, " ").replace(/\s+/g, " ").replace(/^[. ]+|[. ]+$/g, "").slice(0, 100) || "file";

function unique(used: Set<string>, name: string) {
  const dot = name.lastIndexOf(".");
  const [stem, ext] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ""];
  let next = name;
  for (let i = 2; used.has(next.toLowerCase()); i++) next = `${stem} (${i})${ext}`;
  used.add(next.toLowerCase());
  return next;
}

/** The same rule as opening one document: permission (or own registration for Office Operations) and office scope. */
async function documentsFor(session: Session, candidateIds: string[]) {
  const role = toAppRole(session.user.role.name);
  const canView = await can(session, "documents", "View");
  const documents = await prisma.document.findMany({
    where: { OR: [{ candidateId: { in: candidateIds } }, { file: { candidateId: { in: candidateIds } } }] },
    include: {
      file: { select: { candidateId: true, officeId: true, candidate: { select: { createdById: true } } } },
      versions: { orderBy: { version: "desc" }, take: 1, include: { storedObject: true } },
      history: { where: { action: { in: ["TRASH", "RESTORE"] } }, orderBy: { createdAt: "desc" }, take: 1 },
    },
    orderBy: { createdAt: "asc" },
  });
  return documents.filter((doc) => {
    if (!doc.versions.length || documentTrashedAt(doc.history)) return false;
    const own = role === "CALL_CENTER" && doc.file?.candidate?.createdById === session.userId;
    if (!canView && !own) return false;
    const office = doc.file?.officeId ?? null;
    return role === "SUPER_ADMIN" || office === null || office === session.user.officeId;
  });
}

export async function buildCandidateArchive(session: Session, filters: CandidateQueryOptions, candidateId?: string) {
  // The list applies who may see which candidate, plus the page's filters.
  const { data } = await getCandidatesData(session, candidateId ? { desk: "all", all: true } : { ...filters, all: true });
  const rows = candidateId ? data.filter((row) => row.id === candidateId) : data;
  if (!rows.length) throw new AppError("NOT_FOUND", candidateId ? "Candidate not found." : "There are no candidates to download.", 404);
  if (rows.length > MAX_CANDIDATES) {
    throw new AppError("TOO_MANY", `${rows.length} candidates match. Narrow the filter to ${MAX_CANDIDATES} or fewer.`, 422);
  }

  const ids = rows.map((row) => row.id);
  const [documents, photos] = await Promise.all([
    documentsFor(session, ids),
    prisma.candidate.findMany({ where: { id: { in: ids } }, select: { id: true, photo: true } }),
  ]);
  const size = documents.reduce((sum, doc) => sum + doc.versions[0]!.storedObject.sizeBytes, 0);
  if (size > MAX_BYTES) throw new AppError("TOO_LARGE", "These files are over 1 GB. Narrow the filter and try again.", 422);

  const photoById = new Map(photos.map((p) => [p.id, p.photo]));
  const missing: string[] = [];
  const storage = privateStorage();
  const folderOf = (row: (typeof rows)[number]) => `${safeName(row.fullName)} - ${safeName(row.candidateNo)}`;

  const read = (label: string, key: string) => async () => {
    try {
      return await storage.get(key);
    } catch {
      missing.push(label);
      return null;
    }
  };

  const entries: ZipEntry[] = [];
  if (!candidateId) {
    const sheet = XLSX.utils.json_to_sheet(candidateExportRows(rows));
    sheet["!cols"] = CANDIDATE_EXPORT_WIDTHS.map((wch) => ({ wch }));
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, sheet, "Candidates");
    const excel: Buffer = XLSX.write(book, { type: "buffer", bookType: "xlsx" });
    entries.push({ name: "candidate-list.xlsx", load: async () => excel });
  }

  for (const row of rows) {
    const folder = folderOf(row);
    const used = new Set<string>();
    entries.push({ name: `${folder}/` });
    const photo = photoById.get(row.id);
    if (photo && !/^https?:\/\//.test(photo)) {
      const ext = photo.match(/\.[a-z0-9]+$/i)?.[0] ?? ".jpg";
      const name = `${folder}/${unique(used, `photo${ext}`)}`;
      entries.push({ name, load: read(name, photo) });
    }
    for (const doc of documents.filter((d) => (d.candidateId ?? d.file?.candidateId) === row.id)) {
      const object = doc.versions[0]!.storedObject;
      const ext = object.originalName.match(/\.[a-z0-9]+$/i)?.[0] ?? "";
      const name = `${folder}/${unique(used, `${safeName(doc.type)} - ${safeName(object.originalName.slice(0, object.originalName.length - ext.length))}${ext}`)}`;
      if (object.scanStatus === "Infected") missing.push(`${name} (blocked by the security scan)`);
      else entries.push({ name, load: read(name, object.objectKey) });
    }
  }

  // Written last, when we know what could not be read.
  function* withReport(): Generator<ZipEntry> {
    yield* entries;
    if (missing.length) {
      yield { name: "missing-files.txt", load: async () => Buffer.from(`These files could not be included:\r\n${missing.join("\r\n")}\r\n`, "utf8") };
    }
  }

  await prisma.auditLog.create({
    data: {
      userId: session.userId,
      role: session.user.role.name,
      module: "Candidates",
      recordId: candidateId ?? "filtered-list",
      action: "DOWNLOAD_FILES",
      newValue: { candidates: rows.length, documents: documents.length, ...(candidateId ? {} : { filters: JSON.parse(JSON.stringify(filters)) }) },
      correlationId: crypto.randomUUID(),
    },
  });

  const today = new Date().toISOString().slice(0, 10);
  const filename = candidateId
    ? `${folderOf(rows[0]!)}.zip`
    : `Candidates_${safeName(filters.country || "All")}_${today}.zip`;
  return { filename, entries: withReport() };
}
