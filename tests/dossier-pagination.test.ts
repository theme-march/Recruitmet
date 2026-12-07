import test from "node:test";
import assert from "node:assert/strict";
import { dossierSearchText, paginateDossierRows } from "../src/lib/dossier-pagination.ts";
const rows = Array.from({ length: 23 }, (_, index) => ({ id: index + 1, name: `File ${index + 1}`, status: index % 2 ? "Pending" : "Completed" }));

test("pagination keeps table order, page sizes and partial final-page counts", () => {
  const first = paginateDossierRows(rows, "", 1, 10);
  assert.equal(first.rows.length, 10);
  assert.deepEqual([first.start, first.end, first.total, first.pages], [1, 10, 23, 3]);
  const last = paginateDossierRows(rows, "", 3, 10);
  assert.deepEqual(last.rows.map(row => row.id), [21, 22, 23]);
  assert.deepEqual([last.start, last.end], [21, 23]);
  assert.equal(paginateDossierRows(rows, "", 2, 5).rows[0].id, 6);
});
test("search filters before pagination and clamps pages after filtering or deletion", () => {
  const result = paginateDossierRows(rows, "pending", 9, 10);
  assert.equal(result.total, 11);
  assert.equal(result.page, 2);
  assert.deepEqual(result.rows.map(row => row.id), [22]);
  const empty = paginateDossierRows(rows, "no match", 4, 10);
  assert.deepEqual([empty.start, empty.end, empty.total, empty.pages, empty.page], [0, 0, 0, 1, 1]);
});
test("search supports nested details, formatted dates, document names and amounts", () => {
  const details = [{ stage: { label: "Medical" }, records: [{ date: "2026-12-03T10:30", amount: 350000 }], document: "medical_report.pdf" }];
  assert.equal(paginateDossierRows(details, "MEDICAL 03/12/2026 10:30", 1, 10).total, 1);
  assert.equal(paginateDossierRows(details, "350,000", 1, 10).total, 1);
  assert.match(dossierSearchText(details), /medical report/);
});
