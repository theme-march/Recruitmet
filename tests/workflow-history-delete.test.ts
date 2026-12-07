import test from "node:test";
import assert from "node:assert/strict";
import { historyDeleteTarget } from "../src/lib/workflow-history-delete.ts";
import type { StageDocument, StageRecord } from "../src/lib/workflow-history.ts";

const record: StageRecord = {
  id: "photo-record", stageKey: "PHOTO", stageName: "Passport Size Photo", saveAction: "update-custom-stage",
  data: { verificationStatus: "Completed / Verified" }, documentIds: ["photo"], isCurrent: true,
  trashedAt: null, createdAt: "2026-11-29", updatedAt: "2026-11-29", revision: 1, actorName: "Admin",
};
const doc: StageDocument = { id: "photo", type: "custom_PHOTO_scan", fileName: "photo.jpg", url: "/photo.jpg", createdAt: "2026-11-29", trashedAt: null };

test("one Delete on a linked photo row targets the record and its exclusive files", () => {
  assert.deepEqual(historyDeleteTarget({ record, doc, latest: true }, [record]), { record });
});
test("record-only row remaining after an old file deletion can be removed once", () => {
  assert.deepEqual(historyDeleteTarget({ record, latest: true }, [record]), { record });
});
test("standalone or shared documents remain document-only deletions", () => {
  assert.deepEqual(historyDeleteTarget({ doc, latest: true }, [record]), { document: doc });
});
test("an archived revision must not delete a newer live record", () => {
  assert.deepEqual(historyDeleteTarget({ record, doc, latest: true }, [{ ...record, revision: 2 }]), { document: doc });
  assert.deepEqual(historyDeleteTarget({ record, doc, latest: false }, [record]), { document: doc });
  assert.equal(historyDeleteTarget({ record, latest: true }, [{ ...record, trashedAt: "2026-11-29" }]), undefined);
});
