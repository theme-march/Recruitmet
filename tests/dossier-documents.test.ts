import test from "node:test";
import assert from "node:assert/strict";
import { collectDossierDocuments, dossierDownloadUrl } from "../src/lib/dossier-documents.ts";
import type { StageDocument } from "../src/lib/workflow-history.ts";
const document: StageDocument = { id: "passport", type: "passport", fileName: "passport.pdf", url: "/latest?inline=1", createdAt: "2026-12-03", trashedAt: null };

test("all document categories and previous versions are available without duplicate fallbacks", () => {
  const rows = collectDossierDocuments([{ ...document, versions: [
    { version: 1, fileName: "old.pdf", url: "/old?inline=1", createdAt: "2026-11-01" },
    { version: 2, fileName: "new.pdf", url: "/latest?inline=1", createdAt: "2026-12-03" },
  ] }], [{ id: "passport", type: "passport", url: "/latest?inline=1", createdAt: "2026-12-03" }, { id: "custom", type: "custom_work_permit", fileName: "work.pdf", url: "/permit", createdAt: "2026-12-02" }], { passport: { documentId: "passport", url: "/latest?inline=1", fileName: "new.pdf" }, photo: { url: "/photo", fileName: "photo.jpg" } });
  assert.equal(rows.length, 4);
  assert.equal(rows.filter(row => row.latest).length, 3);
  assert.equal(rows.find(row => row.version === 1)?.latest, false);
  assert.equal(rows.find(row => row.version === 2)?.name, "new.pdf");
  assert.ok(rows.some(row => row.category === "custom_work_permit"));
});
test("Trash remains excluded even when a stale file or attachment points to it", () => {
  assert.deepEqual(collectDossierDocuments([{ ...document, trashedAt: "2026-12-03" }], [{ id: "passport", type: "passport", url: document.url, createdAt: "2026-12-03" }], { passport: { url: document.url, fileName: "passport.pdf" } }), []);
});
test("download links keep the version endpoint and other query parameters", () => {
  assert.equal(dossierDownloadUrl("/api/documents/versions/version/download?inline=1&token=abc"), "/api/documents/versions/version/download?token=abc");
  assert.equal(dossierDownloadUrl("/api/documents/versions/version/download?inline=1"), "/api/documents/versions/version/download");
  assert.equal(dossierDownloadUrl("https://example.com/doc.pdf"), "https://example.com/doc.pdf");
});
