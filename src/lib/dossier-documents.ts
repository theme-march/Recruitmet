import type { StageDocument } from "./workflow-history.ts";

export type DossierDocument = { key: string; id?: string; name: string; category: string; url: string; uploadedAt?: string; version?: number; latest: boolean };
type FileDocument = { id: string; type: string; title?: string; fileName?: string; url?: string; fileUrl?: string; downloadUrl?: string; createdAt: string };
/** The history is authoritative for Trash and versions; fallback scans must not revive deleted files. */
export function collectDossierDocuments(history: StageDocument[], files: FileDocument[] = [], attached: Record<string, { url: string; fileName: string; documentId?: string }> = {}): DossierDocument[] {
  const rows: DossierDocument[] = [];
  const knownIds = new Set(history.map(doc => doc.id));
  const blocked = new Set(history.filter(doc => doc.trashedAt).flatMap(doc => [doc.url, ...(doc.versions || []).map(version => version.url)]));
  const seen = new Set<string>();
  const add = (row: DossierDocument) => { if (row.url && !blocked.has(row.url) && !seen.has(row.url)) { seen.add(row.url); rows.push(row); } };
  for (const doc of history) {
    if (doc.trashedAt) continue;
    const versions = doc.versions?.length ? [...doc.versions].sort((a, b) => b.version - a.version) : undefined;
    if (versions) versions.forEach((version, index) => add({ key: `${doc.id}:${version.version}`, id: doc.id, name: version.fileName || doc.fileName, category: doc.type, url: version.url, uploadedAt: version.createdAt, version: version.version, latest: index === 0 }));
    else add({ key: doc.id, id: doc.id, name: doc.fileName, category: doc.type, url: doc.url, uploadedAt: doc.createdAt, latest: true });
  }
  for (const doc of files) if (!knownIds.has(doc.id)) add({ key: doc.id, id: doc.id, name: doc.fileName || doc.title || doc.type, category: doc.type, url: doc.downloadUrl || doc.fileUrl || doc.url || "", uploadedAt: doc.createdAt, latest: true });
  for (const [category, doc] of Object.entries(attached)) if (!doc.documentId || !knownIds.has(doc.documentId)) add({ key: `attached:${category}`, id: doc.documentId, name: doc.fileName, category, url: doc.url, latest: true });
  return rows.sort((a, b) => (b.uploadedAt || "").localeCompare(a.uploadedAt || ""));
}
export function dossierDownloadUrl(url: string) {
  if (!url.startsWith("/") || url.startsWith("//")) return url;
  const parsed = new URL(url, "https://local.invalid");
  parsed.searchParams.delete("inline");
  return `${parsed.pathname}${parsed.search}${parsed.hash}`;
}
