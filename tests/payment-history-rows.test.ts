import test from "node:test";
import assert from "node:assert/strict";
import { paymentHistoryRows } from "../src/lib/payment-history-rows.ts";
import type { StageDocument } from "../src/lib/workflow-history.ts";

const document = (id: string, documentNo: string, overrides: Partial<StageDocument> = {}): StageDocument => ({
  id, documentNo, type: "payment_voucher", fileName: "Bank slip.pdf", url: "/voucher.pdf",
  createdAt: "2026-11-29T08:00:00Z", trashedAt: null, ...overrides,
});

test("shows a deposit and its voucher once, in the same payment row", () => {
  const payment = { id: "p1", paymentNo: "PAY-ABC", createdAt: "2026-11-29T08:00:00Z" };
  const voucher = document("d1", "DOC-ABC");
  assert.deepEqual(paymentHistoryRows([payment], [voucher]), [{ kind: "payment", payment, vouchers: [voucher] }]);
});

test("keeps standalone and legacy vouchers visible without inventing transactions", () => {
  const voucher = document("d1", "DOC-LEGACY");
  const rows = paymentHistoryRows([], [voucher]);
  assert.deepEqual(rows, [{ kind: "voucher", voucher }]);
});

test("does not match on filename or include trashed and unrelated documents", () => {
  const payment = { id: "p1", paymentNo: "PAY-ABC", createdAt: "2026-11-29T08:00:00Z" };
  const other = document("other", "DOC-OTHER");
  const rows = paymentHistoryRows([payment], [other,
    document("trashed", "DOC-ABC", { trashedAt: "2026-11-29T09:00:00Z" }),
    document("passport", "DOC-ABC", { type: "Passport" }),
  ]);
  assert.deepEqual(rows, [{ kind: "payment", payment, vouchers: [] }, { kind: "voucher", voucher: other }]);
});
