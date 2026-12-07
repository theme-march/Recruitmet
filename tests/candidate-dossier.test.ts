import test from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { tsImport } from "tsx/esm/api";
const { CandidateCompleteDossier, CandidateCallHistory, ProcessingRecordsTable } = await tsImport("../src/components/modules/candidate-complete-dossier.tsx", import.meta.url);

test("candidate overview avoids duplicate header summaries while keeping sections and downloads", () => {
  const html = renderToStaticMarkup(createElement(CandidateCompleteDossier, {
    file: { id: "file", fileNo: "FILE-1", country: "Russia", currentStage: "Medical", status: "ACTIVE", candidate: { id: "candidate", candidateNo: "CAN-1", fullName: "Example Candidate", phone: "01000000000" }, documents: [{ id: "doc", type: "medical", fileName: "report.pdf", url: "/api/documents/versions/v1/download?inline=1", createdAt: "2026-12-03" }] },
    stages: [{ id: "Medical", code: "MEDICAL", label: "Medical" }], packageCost: 350000, paid: 50000, due: 300000,
    onEdit: () => {}, onOpenStage: () => {}, onViewDocument: () => {}, onReceipt: () => {}, canEdit: true,
  }));
  assert.match(html, /Contact details/);
  assert.doesNotMatch(html, /cd-hero|cd-summary|Processing overview|Destination &amp; work|Candidate at a glance/);
  assert.match(html, /Personal profile/);
  assert.match(html, /Processing records/);
  assert.match(html, /href="\/api\/documents\/versions\/v1\/download" download="report.pdf"/);
  assert.doesNotMatch(html, /all 16 system tables|GPA 4.0|Electrical Maintenance/);
});

test("calls show compact lead information, flattened notes and separate follow-up and call tables", () => {
  const html = renderToStaticMarkup(createElement(CandidateCallHistory, { calls: [{
    id: "lead-id", leadNo: "LEAD-100", fullName: "Example Candidate", phone: "01000000000", country: "Russia", workCategory: "Plumber", source: "Agent Partner", purpose: "Overseas employment", status: "New", priority: 3, createdAt: "2026-12-03T06:52:00Z", assignedTo: { id: "officer-id", name: "Officer Name", phone: "01900000000" },
    notes: JSON.stringify({ policy: { workerComments: { value: "Original checked" } }, identity: { passportNo: "A123" }, empty: [] }),
    followUps: [{ id: "followup", dueAt: "2026-12-04T10:30", purpose: "Check medical", status: "Pending", note: "Bring report" }],
    callRecords: [{ id: "call", startedAt: "2026-12-03T12:00", durationSec: 125, outcome: "Answered", note: "Confirmed visit" }],
  }] }));
  assert.match(html, /LEAD-100/);
  assert.match(html, /href="tel:01000000000"/);
  assert.match(html, /Lead details &amp; notes/);
  assert.match(html, /policy \/ worker Comments/);
  assert.match(html, /Original checked/);
  assert.doesNotMatch(html, /<dt>value<\/dt>|<dt>empty<\/dt>|officer-id|lead-id/);
  assert.match(html, /Check medical.*Bring report/);
  assert.match(html, /Answered.*Confirmed visit/);
  assert.match(html, /2m 5s/);
});

test("calls without activity show clear compact empty states", () => {
  const html = renderToStaticMarkup(createElement(CandidateCallHistory, { calls: [{ id: "lead", leadNo: "LEAD-1", fullName: "Candidate", phone: "01000000000", status: "New", priority: 3, createdAt: "2026-12-03", followUps: [], callRecords: [], notes: { policy: {} } }] }));
  assert.match(html, /No follow-ups scheduled/);
  assert.match(html, /No calls recorded/);
  assert.doesNotMatch(html, /Lead details &amp; notes/);
});

test("processing renders a workflow-ordered table with records, timestamps and downloadable documents", () => {
  const html = renderToStaticMarkup(createElement(ProcessingRecordsTable, {
    groups: [
      { stage: { id: "Passport", code: "PASSPORT", label: "Passport", hasUpload: true, verified: false, documentIds: ["doc"] }, step: 1, done: true, records: [{ id: "record", isCurrent: true, updatedAt: "2026-12-03T12:52", actorName: "Officer" }], current: { updatedAt: "2026-12-03T12:52", actorName: "Officer", data: { status: "Pending" } } },
      { stage: { id: "Photo", code: "CUSTOM_PHOTO", label: "Passport Size Photo" }, step: 2, done: false, records: [] },
    ], docs: [{ id: "doc", key: "doc", name: "passport.png", category: "passport", url: "/api/documents/versions/v1/download?inline=1", latest: true }], onOpenStage: () => {}, onViewDocument: () => {},
  }));
  assert.match(html, /<table class="cd-table cd-processing-table">/);
  for (const label of ["Step", "Stage", "Status", "Records", "Last updated", "Documents", "Actions"]) assert.ok(html.includes(`<th scope="col">${label}</th>`));
  assert.match(html, /Passport.*Passport Size Photo/);
  assert.match(html, /03\/12\/2026 · 12:52/);
  assert.match(html, /download="passport.png"/);
  assert.match(html, /Not started/);
  assert.match(html, /No files/);
  assert.doesNotMatch(html, /cd-workflow-group/);
});
