import test from "node:test";
import assert from "node:assert/strict";
import { reorderStages } from "../src/lib/reorder-stages.ts";

const stages = [
  { code: "PASSPORT", required: true, active: true, fields: ["number"] },
  { code: "MEDICAL", required: false, active: false, fields: ["result"] },
  { code: "PHOTO", required: false, active: true, fields: ["photo"] },
  { code: "FLIGHT", required: true, active: true, fields: ["ticket"] },
];

test("moves a card forward and backward to the dropped position", () => {
  assert.deepEqual(reorderStages(stages, "PASSPORT", "PHOTO").map(s => s.code), ["MEDICAL", "PHOTO", "PASSPORT", "FLIGHT"]);
  assert.deepEqual(reorderStages(stages, "FLIGHT", "PASSPORT").map(s => s.code), ["FLIGHT", "PASSPORT", "MEDICAL", "PHOTO"]);
});
test("preserves fields, enabled state, required stages, and the original array", () => {
  const next = reorderStages(stages, "MEDICAL", "FLIGHT");
  assert.equal(next[3], stages[1]);
  assert.equal(next[3].active, false);
  assert.deepEqual(next[3].fields, ["result"]);
  assert.equal(stages[1].code, "MEDICAL");
  assert.equal(next.length, stages.length);
});
test("ignores same-card and invalid drops", () => {
  assert.equal(reorderStages(stages, "PHOTO", "PHOTO"), stages);
  assert.equal(reorderStages(stages, "missing", "PHOTO"), stages);
  assert.equal(reorderStages(stages, "PHOTO", "missing"), stages);
});
