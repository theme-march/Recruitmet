import test from "node:test";
import assert from "node:assert/strict";
import { dossierWorkflowGroups, dossierStageData } from "../src/lib/dossier-workflow.ts";
import type { StageRecord } from "../src/lib/workflow-history.ts";
const record = (id: string, stageKey: string, extra: Partial<StageRecord> = {}): StageRecord => ({ id, stageKey, stageName: stageKey, saveAction: "update-custom-stage", data: { status: "Completed" }, documentIds: [], isCurrent: true, trashedAt: null, revision: 1, actorName: "Officer", createdAt: "2026-12-03", updatedAt: "2026-12-03", ...extra });

test("dossier follows configured country order and includes empty/custom workflow steps", () => {
  const groups = dossierWorkflowGroups([
    { code: "PASSPORT", id: "Passport Entry", label: "Passport" },
    { code: "CUSTOM_PHOTO", id: "Photo", label: "Passport Size Photo" },
    { code: "FLIGHT", id: "Flight", label: "Flight" },
  ], [record("flight", "FLIGHT"), record("passport", "PASSPORT"), record("old-country", "MOFA")]);
  assert.deepEqual(groups.map(group => group.stage.label), ["Passport", "Passport Size Photo", "Flight"]);
  assert.deepEqual(groups.map(group => group.step), [1, 2, 3]);
  assert.equal(groups[1].records.length, 0);
  assert.equal(groups[2].records[0].id, "flight");
  assert.ok(!groups.some(group => group.stage.code === "MOFA"));
});
test("dossier uses the progress card's completion result including uploaded documents", () => {
  const groups = dossierWorkflowGroups([
    { code: "PASSPORT", id: "Passport", label: "Passport", completed: true, verified: false, hasUpload: true },
    { code: "MEDICAL", id: "Medical", label: "Medical", completed: false },
  ], [record("pending", "PASSPORT", { data: { status: "Pending" } }), record("fit", "MEDICAL", { data: { result: "FIT" } })]);
  assert.equal(groups[0].done, true);
  assert.equal(groups[1].done, false);
});
test("reordered or renamed stages stay dynamic and current attempts precede old attempts", () => {
  const groups = dossierWorkflowGroups([{ code: "FLIGHT", id: "Flight", label: "Departure booking" }, { code: "PASSPORT", id: "Passport", label: "Identity check" }], [record("old", "FLIGHT", { isCurrent: false, updatedAt: "2026-12-04" }), record("trash", "FLIGHT", { trashedAt: "2026-12-03" }), record("current", "FLIGHT")]);
  assert.equal(groups[0].stage.label, "Departure booking");
  assert.deepEqual(groups[0].records.map(item => item.id), ["current", "old"]);
});
test("custom fields use country-configured labels and remove duplicate internal field names", () => {
  assert.deepEqual(dossierStageData({ status: "Completed", formData: { field_ref: "REF-123", extra: "Keep this note" } }, [{ id: "ref", label: "Work Permit Reference" }]), { status: "Completed", extra: "Keep this note", "Work Permit Reference": "REF-123" });
});
