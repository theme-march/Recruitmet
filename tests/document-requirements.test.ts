import test from "node:test";
import assert from "node:assert/strict";
import { buildDocumentChecklist, checklistSummary, parseRequirementMetadata, type CollectionStage, type DocumentRequirement } from "../src/lib/document-requirements.ts";
const stage = (code: string, name: string, sortOrder: number): CollectionStage => ({ code, name, sortOrder, active: true });
const base = { currentStage: "Passport Entry", profession: "Plumber", documents: [], events: [], now: new Date("2026-12-03T10:00:00Z") };
const doc = (type: string, status = "UPLOADED", expiryDate?: string) => ({ id: type, type, status, fileName: `${type}.pdf`, expiryDate, history: [], versions: [{ id: `${type}-v1` }] });
const requirement = (patch: Partial<DocumentRequirement> = {}): DocumentRequirement => ({ id: "primary", label: "Medical report", type: "medical", required: true, trackExpiry: true, dueStageCode: "MEDICAL", workCategories: [], ...patch });

test("each country gets only its configured active stages and requirements in workflow order", () => {
  const items = buildDocumentChecklist({ ...base, stages: [stage("FLIGHT", "Flight", 3), { ...stage("PCC", "Police", 2), active: false }, stage("PASSPORT", "Passport", 1)] });
  assert.deepEqual(items.map(item => item.label), ["Passport", "Flight ticket"]);
  assert.equal(items[0].state, "MISSING");
  assert.equal(items[1].state, "NOT_DUE");
});
test("multiple paperwork requirements can be configured in one stage with work-category applicability", () => {
  const documents = [requirement(), requirement({ id: "licence", label: "Driving licence", type: "licence", workCategories: ["Driver"] })];
  const items = buildDocumentChecklist({ ...base, currentStage: "Medical", stages: [{ ...stage("MEDICAL", "Medical", 1), description: JSON.stringify({ documents }) }] });
  assert.deepEqual(items.map(item => item.state), ["MISSING", "NOT_APPLICABLE"]);
  assert.equal(checklistSummary(items).required, 1);
});
test("upload and workflow completion never become document verification", () => {
  const items = buildDocumentChecklist({ ...base, currentStage: "Medical", stages: [stage("MEDICAL", "Medical", 1)], documents: [doc("medical")], events: [{ stage: "__STAGE_RECORD__", data: { id: "record", stageKey: "MEDICAL", data: { result: "FIT" }, documentIds: ["medical"], isCurrent: true, trashedAt: null } }] });
  assert.equal(items[0].state, "UPLOADED");
  assert.equal(checklistSummary(items).ready, false);
  assert.equal(checklistSummary(items).pending, 1);
});
test("expired, expiring and verified status use actual expiry and verification independently", () => {
  const stages = [stage("PASSPORT", "Passport", 1), stage("MEDICAL", "Medical", 2), stage("FLIGHT", "Flight", 3)];
  const items = buildDocumentChecklist({ ...base, currentStage: "Flight", stages, documents: [doc("passport", "VERIFIED", "2030-01-01"), doc("medical", "VERIFIED", "2026-11-01"), doc("flight", "VERIFIED")] });
  assert.deepEqual(items.map(item => item.state), ["VERIFIED", "EXPIRED", "VERIFIED"]);
  assert.equal(checklistSummary(items).expired, 1);
  const pending = buildDocumentChecklist({ ...base, stages: [stage("MEDICAL", "Medical", 1)], documents: [doc("medical", "UPLOADED", "2026-12-20")] });
  assert.equal(pending[0].state, "EXPIRING_SOON");
  assert.equal(checklistSummary(pending).pending, 1);
  assert.equal(checklistSummary(pending).verified, 0);
});
test("Trash, invalid dates, optional receipts and explicit empty requirements are handled", () => {
  const items = buildDocumentChecklist({ ...base, stages: [stage("PASSPORT", "Passport", 1), stage("PAYMENT", "Payment", 2)], documents: [{ ...doc("passport"), history: [{ action: "TRASH", createdAt: "2026-12-03" }] }] });
  assert.deepEqual(items.map(item => item.state), ["MISSING", "OPTIONAL"]);
  assert.deepEqual(buildDocumentChecklist({ ...base, stages: [{ ...stage("CUSTOM", "Questionnaire", 1), description: '{"documents":[]}' }] }), []);
  assert.doesNotThrow(() => buildDocumentChecklist({ ...base, stages: [stage("PASSPORT", "Passport", 1)], documents: [doc("passport", "UPLOADED", "invalid")] }));
});
test("custom stage documents match their own type; default upload endpoints preserve document versions", () => {
  const items = buildDocumentChecklist({ ...base, currentStage: "Work permit", stages: [{ ...stage("CUSTOM_PERMIT", "Work permit", 1), isCustom: true }], documents: [doc("custom_CUSTOM_PERMIT_scan", "VERIFIED")] });
  assert.equal(items[0].state, "VERIFIED");
  assert.match(items[0].documents[0].url, /versions\/custom_CUSTOM_PERMIT_scan-v1\/download\?inline=1/);
  assert.equal(checklistSummary(items).ready, true);
});
test("configured due-stage controls when paperwork becomes missing", () => {
  const stages = [stage("PASSPORT", "Passport", 1), { ...stage("MEDICAL", "Medical", 2), description: JSON.stringify({ documents: [requirement({ dueStageCode: "FLIGHT" })] }) }, stage("FLIGHT", "Flight", 3)];
  assert.equal(buildDocumentChecklist({ ...base, stages, currentStage: "Medical" })[1].state, "NOT_DUE");
  assert.equal(buildDocumentChecklist({ ...base, stages, currentStage: "Flight" })[1].state, "MISSING");
});
test("requirement metadata preserves explicit settings and older plain descriptions remain compatible", () => {
  const documents = [requirement({ required: false, workCategories: ["Driver"], trackExpiry: false })];
  assert.deepEqual(parseRequirementMetadata(JSON.stringify({ text: "Medical check", fields: [], documents })).documents, documents);
  assert.deepEqual(parseRequirementMetadata("Plain description"), {});
});
