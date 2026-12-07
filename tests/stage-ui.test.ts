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

test("Document Expiry Tracker adopts Agents and Channel Partners typography and workspace design", async () => {
  const fs = await import("node:fs");
  const expiryContent = fs.readFileSync("src/components/modules/expiry-tracker-page.tsx", "utf-8");

  // Verify unified design system classes
  assert.ok(expiryContent.includes("agents-page country-design-page channel-partners-design"));
  assert.ok(expiryContent.includes("country-design-breadcrumb"));
  assert.ok(expiryContent.includes("country-design-heading"));
  assert.ok(expiryContent.includes("country-design-metrics channel-partner-metrics"));
  assert.ok(expiryContent.includes("channel-partner-toolbar"));
  assert.ok(expiryContent.includes("channel-partner-table"));
  assert.ok(expiryContent.includes("channel-partner-row"));
  assert.ok(expiryContent.includes("channel-partner-identity"));
  assert.ok(expiryContent.includes("country-design-pagination"));
});

test("Documents Collect uses dynamic Country select option instead of horizontal tabs", async () => {
  const fs = await import("node:fs");
  const docPageContent = fs.readFileSync("src/components/modules/document-collection-page.tsx", "utf-8");

  // Verify country tabs are replaced
  assert.ok(!docPageContent.includes("document-country-tabs"), "document-country-tabs should be removed");

  // Country select is populated from the workflow API filters
  assert.ok(docPageContent.includes('aria-label="Destination country"'));
  assert.ok(docPageContent.includes("/api/dubai-documents"));
  assert.ok(docPageContent.includes("data?.filters.countries.map"));
  assert.ok(docPageContent.includes("All countries"));
});

test("Embassy Submission module is integrated in navigation, permissions, and manifest generator", async () => {
  const fs = await import("node:fs");
  const modulesContent = fs.readFileSync("src/lib/modules.ts", "utf-8");
  const shellContent = fs.readFileSync("src/components/layout/app-shell.tsx", "utf-8");
  const uiContent = fs.readFileSync("src/components/modules/embassy-submission-page.tsx", "utf-8");
  const serviceContent = fs.readFileSync("src/features/embassy-submission/service.ts", "utf-8");

  // Verify module definition
  assert.ok(modulesContent.includes('id: "embassy-submission"'));
  assert.ok(modulesContent.includes('label: "Embassy Submission"'));

  // Verify app shell sidebar navigation
  assert.ok(shellContent.includes('"embassy-submission"'));
  assert.ok(shellContent.includes('"/embassy-submission"'));

  // Verify readiness checker and batch generator in service
  assert.ok(serviceContent.includes("getEmbassyCandidates"));
  assert.ok(serviceContent.includes("createEmbassyBatch"));
  assert.ok(serviceContent.includes("isReady"));

  // Verify UI supports batch selection, print manifest, and 10-candidate quick pick
  assert.ok(uiContent.includes("Select Next 10 Candidates"));
  assert.ok(uiContent.includes("Print Challan"));
  assert.ok(uiContent.includes("EMBASSY SUBMISSION MANIFEST / DELIVERY CHALLAN"));

  // Verify dynamic destination countries query from Country Setup / Destination Country Management
  assert.ok(uiContent.includes('fetch("/api/countries")'));
  assert.ok(uiContent.includes("destinationCountries.map"));

  // Verify full-width scroll-x container, clean action buttons, and pagination controls
  assert.ok(uiContent.includes('overflowX: "auto"'));
  assert.ok(uiContent.includes("country-design-pagination"));
  assert.ok(uiContent.includes("country-design-page-indicator"));
  assert.ok(uiContent.includes("← Previous"));
  assert.ok(uiContent.includes("Next →"));

  // Verify candidate document status computation (Ready, Missing, Expired)
  assert.ok(serviceContent.includes("isPassportExpired"));
  assert.ok(serviceContent.includes("isMedicalExpired"));
  assert.ok(serviceContent.includes("docStatus"));
  // No document requirements: every candidate is selectable, so the UI has no Missing Docs state.
  assert.ok(!uiContent.includes("● Missing Docs"));
  assert.ok(uiContent.includes("Ready to Bundle"));

  // Verify batch target country prioritization & sorting to top
  assert.ok(uiContent.includes("sortedCandidates"));
  assert.ok(uiContent.includes("activeBatchCountry"));
  assert.ok(uiContent.includes("Auto-locked from dossier"));
  assert.ok(!uiContent.includes("Missing MOFA"));

  // Verify manifest modal supports individual candidate outcomes (Stamp vs. Reject/Return)
  assert.ok(serviceContent.includes("stampedItemIds"));
  assert.ok(serviceContent.includes("returnedItemIds"));
  assert.ok(uiContent.includes("handleUpdateItemStatus"));
  assert.ok(uiContent.includes("Stamp"));
  assert.ok(uiContent.includes("Reject"));

  // Verify country-locked embassy batching and multi-country smart splitter
  assert.ok(uiContent.includes("activeBatchCountry"));
  assert.ok(uiContent.includes("uniqueSelectedCountries"));
  assert.ok(uiContent.includes("getCenterForCountry"));
  assert.ok(uiContent.includes("Batch Target"));
});

