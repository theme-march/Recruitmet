import test from "node:test";
import assert from "node:assert/strict";
import { modules } from "../src/lib/modules.ts";
import { stageFields, stageFilterFields, stageTableHeadings } from "../src/lib/stage-ui.ts";
import { workflowCountryWhere, workflowModule } from "../src/lib/workflow-country.ts";
import { MASTER_STAGES, getStageIcon } from "../src/lib/country-pipeline.ts";

test("passport and medical use distinct PDF-aligned forms", () => {
  const passport = stageFields["Passport Management"].map((field) => field.name);
  const medical = stageFields.Medical.map((field) => field.name);
  assert.ok(passport.includes("passportNumber"));
  assert.ok(passport.includes("issuingAuthority"));
  assert.ok(!passport.includes("center"));
  assert.ok(medical.includes("center"));
  assert.ok(medical.includes("tenFingerDone"));
  assert.ok(medical.includes("fitCardStatus"));
  assert.ok(!medical.includes("passportType"));
});

test("PDF workflow stages have their own operational filters", () => {
  assert.ok(stageFilterFields.Medical.some((field) => field.name === "medicalCenter"));
  assert.ok(stageFilterFields.MOFA.some((field) => field.name === "mofaNumber"));
  assert.ok(stageFilterFields.Takamul.some((field) => field.name === "registrationNumber"));
  assert.ok(stageFilterFields.Flight.some((field) => field.name === "departureFrom"));
  assert.ok(stageFilterFields["Pending 2nd Payment"].some((field) => field.name === "dueFrom"));
});

test("later workflow queues expose queue-specific columns", () => {
  assert.equal(stageTableHeadings["Pre Confirm File"][1], "COMPANY");
  assert.equal(stageTableHeadings["Ready To Flight"][3], "BMET FINGER");
  assert.equal(stageTableHeadings["Return File"][1], "RETURN REASON");
});

test("passport and medical tables expose stage-specific columns", () => {
  assert.deepEqual(stageTableHeadings["Passport Management"].slice(1, 5), ["PHONE", "PASSPORT", "ISSUE DATE", "EXPIRY"]);
  assert.deepEqual(stageTableHeadings.Medical.slice(1, 5), ["MEDICAL CENTER", "PASSPORT", "MEDICAL DATE", "EXPIRY / DAYS LEFT"]);
});

test("Saudi workflow exposes Candidates List", () => {
  const ksa = modules.find((item) => item.id === "ksa");
  assert.equal(ksa?.items[0]?.label, "Candidates List");
});

test("Dubai workflow exposes Candidates List", () => {
  const dubai = modules.find((module) => module.id === "dubai");
  assert.deepEqual(dubai?.items.map((item) => item.label), ["Candidates List"]);
});

test("Other Country uses its configured queues and excludes Saudi and Dubai data", () => {
  const other = modules.find((module) => module.id === "other-country");
  assert.deepEqual(other?.items.map((item) => item.label), ["Candidates List"]);
  const request = new Request("http://localhost/api/workflow?country=Other%20Country");
  assert.equal(workflowModule(request), "other-country");
  assert.deepEqual(workflowCountryWhere(request), {
    in: ["Other", "Other Country"],
  });
});

test("Master Recruitment Stages includes Fit Card stage definition", () => {
  const fitCard = MASTER_STAGES.find((s) => s.code === "FIT_CARD");
  assert.ok(fitCard, "Fit Card stage must exist in MASTER_STAGES");
  assert.equal(fitCard.label, "Fit Card");
  assert.equal(fitCard.id, "Fit Card");
  assert.ok(getStageIcon("IdCard"));
});

test("Biometric stage file workspace includes Yes/No instant save options and optional OCR scan", async () => {
  const fs = await import("node:fs");
  const fileContent = fs.readFileSync("src/components/modules/file-processing-workspace.tsx", "utf-8");
  
  // Verify Physical Biometric Slip In Hand has been removed
  assert.ok(!fileContent.includes("Physical Biometric Slip In Hand"), "Physical Biometric Slip In Hand must be removed");
  
  // Verify Fingerprint Biometric Yes and No options exist
  assert.ok(fileContent.includes("🖐️ Fingerprint Biometric: Yes"));
  assert.ok(fileContent.includes("⏳ Fingerprint Biometric: No"));
  
  // Verify selection without auto save on option click, saving occurs via Save button
  assert.ok(fileContent.includes('setBiometricDone("yes")'));
  assert.ok(fileContent.includes('setBiometricDone("no")'));
  assert.ok(fileContent.includes("Save Biometric Details"));
  
  // Verify optional upload label
  assert.ok(fileContent.includes('label="Upload Biometric document for OCR (Optional)"'));
});

test("Stage card headers keep New Record and View Document buttons adjacent and right-aligned", async () => {
  const fs = await import("node:fs");
  const fileContent = fs.readFileSync("src/components/modules/file-processing-workspace.tsx", "utf-8");
  const cssContent = fs.readFileSync("src/app/pipeline-design.css", "utf-8");

  // Verify CSS enforces right alignment, nowrap and flex layout
  assert.ok(cssContent.includes(".stage-card-header-actions"));
  assert.ok(cssContent.includes("flex-wrap: nowrap"));
  assert.ok(cssContent.includes("justify-content: flex-end"));

  // Verify headers use stage-card-header-actions and nowrap flex
  assert.ok(fileContent.includes('className="stage-card-header-actions"'));
  assert.ok(fileContent.includes('flexWrap: "nowrap"'));
});

test("Takamul skill verification form contains Occupation, Passing Date, and Expire Date fields", async () => {
  const fs = await import("node:fs");
  const fileContent = fs.readFileSync("src/components/modules/file-processing-workspace.tsx", "utf-8");

  // Verify Occupation field
  assert.ok(fileContent.includes("Occupation / Skill Trade *"));
  assert.ok(fileContent.includes('name="takamulProfession"'));

  // Verify Passing Date field
  assert.ok(fileContent.includes("Passing Date / Test Date"));
  assert.ok(fileContent.includes('name="examDate"'));

  // Verify Expire Date field
  assert.ok(fileContent.includes("Expire Date (Certificate Validity)"));
  assert.ok(fileContent.includes('name="expiryDate"'));
});
