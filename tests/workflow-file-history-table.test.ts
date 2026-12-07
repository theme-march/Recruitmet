import test from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { tsImport } from "tsx/esm/api";
import type { StageDocument, StageRecord } from "../src/lib/workflow-history.ts";

const { WorkflowFileHistoryTable } = await tsImport("../src/components/modules/workflow-file-history-table.tsx", import.meta.url);
const document: StageDocument = {
  id: "doc", type: "medical", fileName: "current.pdf", url: "/current", createdAt: "2026-09-01", trashedAt: null,
};
const attempt: StageRecord = {
  id: "attempt", stageKey: "MEDICAL", stageName: "Medical", saveAction: "update-medical", data: { testDate: "2026-09-02", result: "FIT" },
  documentIds: ["doc"], isCurrent: true, revision: 1, createdAt: "2026-09-01", updatedAt: "2026-09-01", actorName: "Officer", trashedAt: null,
};
function render(props: Record<string, unknown>) {
  return renderToStaticMarkup(createElement(WorkflowFileHistoryTable, {
    documents: [], records: [], snapshots: [], fields: [], stageKey: "MEDICAL", stageName: "Medical", canDelete: true, busy: false,
    onView: () => {}, onDelete: () => {}, ...props,
  }));
}
test("file history renders each version with its original name, upload date and link", () => {
  const html = render({ documents: [{ ...document, expiryDate: "2027-02-01", versions: [
    { version: 2, fileName: "second.pdf", url: "/v2", createdAt: "2026-09-09T12:00:00Z" },
    { version: 1, fileName: "first.pdf", url: "/v1", createdAt: "2026-09-01T12:00:00Z" },
  ] }], records: [attempt] });
  assert.match(html, /second.pdf.*09\/09\/2026.*02\/09\/2026.*01\/02\/2027.*href="\/v2"/);
  assert.match(html, /first.pdf.*01\/09\/2026.*href="\/v1"/);
  assert.equal(html.match(/01\/02\/2027/g)?.length, 1);
});
test("Takamul displays record dates and a record action even without an uploaded file", () => {
  const html = render({ stageKey: "TAKAMUL", stageName: "Takamul", records: [
    { ...attempt, documentIds: [], data: { certificateNumber: "CERT-45", examDate: "2026-09-16", reportStatus: "PASSED" } },
  ] });
  assert.doesNotMatch(html, /Download/);
  assert.match(html, /Takamul records.*Certificate No\..*Exam Date.*Expiry Date.*Stage record.*CERT-45.*16\/09\/2026.*PASSED.*View.*Delete/);
});
test("custom columns resolve field IDs from the revision that references an old upload", () => {
  const html = render({ stageKey: "CUSTOM", fields: [{ id: "d1", label: "Interview Date", type: "date" }],
    documents: [document], snapshots: [{ ...attempt, data: { formData: { field_d1: "2026-07-05" } } }] });
  assert.match(html, /Interview Date.*current.pdf.*05\/07\/2026/);
});
test("an inferred legacy link never assigns the newest attempt dates to every file", () => {
  const html = render({ documents: [document], records: [
    { ...attempt, id: "legacy:1", data: { testDate: "2026-09-17" } }, { ...attempt, id: "legacy:2", documentIds: [] },
  ] });
  assert.doesNotMatch(html.match(/<tr[^>]*><th scope="row">current.pdf.*?<\/tr>/)?.[0] ?? "", /17\/09\/2026/);
  assert.match(html, /17\/09\/2026/);
});

test("records open with View and limit download and deletion to available actions", () => {
  const html = render({ documents: [document], records: [attempt], canDelete: false });
  assert.match(html, /<button type="button">View<\/button>/);
  assert.match(html, /href="\/current" download="current.pdf">Download/);
  assert.doesNotMatch(html, /Delete|target="_blank"|Record details/);
});

test("tables render Validity Status column with appropriate status badge", () => {
  const html = render({ stageKey: "MEDICAL", stageName: "Medical", records: [
    { ...attempt, data: { testDate: "2026-09-02", expiryDate: "2030-01-01", result: "FIT" } },
  ] });
  assert.match(html, /<th[^>]*>Validity Status<\/th>/);
  assert.match(html, /class="channel-partner-status active">Valid/);
});

test("biometric stage table renders biometric done and document columns with valid status", () => {
  const html = render({ stageKey: "BIOMETRIC", stageName: "Biometric", records: [
    { ...attempt, stageKey: "BIOMETRIC", stageName: "Biometric", data: { biometricDone: "Yes", hasDocument: "Yes", status: "Done" } },
  ] });
  assert.match(html, /Biometric Status.*Document Slip.*Remarks.*Validity Status/);
  assert.match(html, /class="channel-partner-status active">Done<\/span>/);
  assert.match(html, /class="channel-partner-status active">Has Document<\/span>/);
  assert.match(html, /class="channel-partner-status active">Valid/);
});

test("flight history shows every connection with airport-local departure and arrival times", () => {
  const html = render({ stageKey: "FLIGHT", stageName: "Flight", records: [{ ...attempt, data: {
    pnr: "ABC123", flightSegments: JSON.stringify([
      { flight: "GF 251", from: "Dhaka", to: "Bahrain", departure: "2026-03-03T09:40", arrival: "2026-03-03T13:15" },
      { flight: "GF 12", from: "Bahrain", to: "Moscow", departure: "2026-03-04T01:35", arrival: "2026-03-04T07:55" },
    ]),
  } }] });
  for (const value of ["GF 251", "GF 12", "Dhaka", "Bahrain", "Moscow", "03/03/2026 · 09:40", "03/03/2026 · 13:15", "04/03/2026 · 01:35", "04/03/2026 · 07:55"]) assert.ok(html.includes(value), value);
  assert.match(html, /Departure Date &amp; Time/);
});

test("flight history supports earlier connection text and single-flight records", () => {
  const html = render({ stageKey: "FLIGHT", stageName: "Flight", records: [{ ...attempt, data: {
    connections: "GF 251 | Dhaka → Bahrain | 2026-03-03T09:40 | 2026-03-03T13:15\nGF 12 | Bahrain → Moscow | 2026-03-04T01:35 | 2026-03-04T07:55",
  } }, { ...attempt, id: "single", data: { flightNumber: "XY 123", departureAirport: "Dubai", destination: "Dhaka", departureDate: "2026-03-08T15:30", arrivalDate: "2026-03-08T21:45" } }] });
  assert.match(html, /GF 12/);
  assert.match(html, /03\/03\/2026 · 13:15/);
  assert.match(html, /08\/03\/2026 · 15:30/);
  assert.match(html, /08\/03\/2026 · 21:45/);
});
