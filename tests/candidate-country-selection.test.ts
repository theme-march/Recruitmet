import test from "node:test";
import assert from "node:assert/strict";
import { resolveCandidateCountry } from "../src/lib/candidate-country-selection.ts";

const russia = { id: "ru", name: "Russia", code: "RU", active: true };
const qatar = { id: "qa", name: "Qatar", code: "QA", active: true };

test("Russia-only setup resolves the actual country instead of a stale Saudi default", () => {
  assert.equal(resolveCandidateCountry([russia], "Saudi Arabia"), "Russia");
  assert.equal(resolveCandidateCountry([russia], ""), "Russia");
});

test("preserves the user's country and falls back when it is deactivated or removed", () => {
  assert.equal(resolveCandidateCountry([russia, qatar], "Qatar"), "Qatar");
  assert.equal(resolveCandidateCountry([russia, { ...qatar, active: false }], "Qatar"), "Russia");
  assert.equal(resolveCandidateCountry([russia], "Qatar"), "Russia");
});

test("an empty or inactive setup does not invent a target country", () => {
  assert.equal(resolveCandidateCountry([], "Saudi Arabia"), "");
  assert.equal(resolveCandidateCountry([{ ...russia, active: false }], "Russia"), "");
});
