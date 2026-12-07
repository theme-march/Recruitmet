import test from "node:test";
import assert from "node:assert/strict";
import { ledgerTotals, paymentAmounts, receiptBalances, moneyCents, moneyInWords, formatMoney, canTransitionRefund } from "../src/lib/payment-calculations.ts";
import { buildPaymentReceipts } from "../src/lib/payment-receipts.ts";
const payment = (amount: number, status = "PAID", refunds: { amount: number; status: string }[] = []) => ({ amount, status, refunds });
test("screenshot: three deposits total 250,000 with 100,000 due on 350,000 package", () => {
  const totals = ledgerTotals([payment(50000), payment(50000), payment(150000)], 350000);
  assert.equal(totals.netPaid, 250000); assert.equal(totals.due, 100000); assert.equal(totals.percentPaid, 71);
});
test("requested and approved refunds reserve funds but do not reduce collected money", () => {
  const row = payment(1000, "PAID", [{ amount: 200, status: "Requested" }, { amount: 300, status: "APPROVED" }]);
  assert.deepEqual(paymentAmounts(row), { gross: 1000, refunded: 0, net: 1000, reserved: 500, refundable: 500 });
  assert.equal(ledgerTotals([row], 1500).due, 500);
});
test("completed and legacy refunded statuses change net paid, due and advance consistently", () => {
  const totals = ledgerTotals([payment(1000, "PAID", [{ amount: 150, status: "Completed" }, { amount: 50, status: "Refunded" }, { amount: 100, status: "Rejected" }])], 1000, 100);
  assert.equal(totals.netPaid, 800); assert.equal(totals.refunded, 200); assert.equal(totals.due, 100); assert.equal(totals.paymentStatus, "PARTIAL");
  assert.equal(ledgerTotals([payment(1000, "REFUNDED")], 1000).due, 1000);
  assert.equal(ledgerTotals([payment(1000)], 500).advance, 500);
});
test("failed, reversed, due and pending transactions never become collected money or receipts", () => {
  const rows = [payment(100), ...["PENDING", "FAILED", "REVERSED", "DUE", "OVERDUE"].map(status => payment(100, status))];
  assert.equal(ledgerTotals(rows).netPaid, 100); assert.equal(receiptBalances(rows).length, 1);
});
test("paisa precision survives sums, partial refunds, full discounts and amount formatting", () => {
  const totals = ledgerTotals([payment(0.1), payment(0.2), payment(10.25, "PARTIAL", [{ amount: 0.15, status: "Completed" }])], 11.3, 0.9);
  assert.equal(totals.netPaid, 10.4); assert.equal(totals.due, 0); assert.equal(totals.advance, 0);
  assert.equal(formatMoney(1234.5), "1,234.50"); assert.match(moneyInWords(12.5), /Twelve Bangladeshi Taka and Fifty Paisa Only/);
  assert.equal(ledgerTotals([payment(10)], 100, 100).packageCost, 0);
  assert.equal(ledgerTotals([payment(10)], 100, 100).advance, 10);
});
test("foreign currencies cannot be silently added to the BDT ledger", () => {
  assert.equal(ledgerTotals([{ ...payment(500), currency: "USD" }, payment(100)]).netPaid, 100);
});
test("refund transitions cannot skip approval, revive rejection or pay twice", () => {
  assert.equal(canTransitionRefund("Requested", "Approved"), true);
  assert.equal(canTransitionRefund("Approved", "Completed"), true);
  for (const [from, to] of [["Requested", "Completed"], ["Rejected", "Approved"], ["Completed", "Completed"], ["Completed", "Cancelled"]]) assert.equal(canTransitionRefund(from, to), false);
});
test("master receipt item sum equals ledger net and individual receipts accumulate chronologically", () => {
  const rows = [
    { ...payment(50.25, "PAID", [{ amount: 10.1, status: "Completed" }]), id: "second", type: "Second deposit", createdAt: "2026-12-02" },
    { ...payment(20.5), id: "first", type: "First deposit", createdAt: "2026-12-01" },
    { ...payment(200, "FAILED"), id: "failed", type: "Failed deposit", createdAt: "2026-12-03" },
  ];
  const receipts = buildPaymentReceipts(rows, { candidateName: "Test", fileNo: "FILE-TEST", country: "Russia", totalPackage: 100 });
  assert.equal(receipts.length, 3);
  const master = receipts[0];
  assert.equal(master.totalPaid, 60.65); assert.equal(master.refundedAmount, 10.1);
  assert.equal(master.items!.reduce((sum, item) => sum + moneyCents(item.amount), 0), moneyCents(master.totalPaid));
  assert.equal(receipts[1].sourcePaymentId, "first"); assert.equal(receipts[1].previouslyPaid, 0); assert.equal(receipts[1].totalPaid, 20.5);
  assert.equal(receipts[2].previouslyPaid, 20.5); assert.equal(receipts[2].totalPaid, 60.65);
});
test("fully refunded legacy deposits remain auditable and cannot be refunded again", () => {
  const row = { ...payment(100, "REFUNDED"), id: "legacy", type: "Deposit", createdAt: "2026-12-01" };
  assert.equal(paymentAmounts(row).refundable, 0);
  const [master] = buildPaymentReceipts([row], { candidateName: "Test", fileNo: "TEST", country: "Russia" });
  assert.equal(master.totalPaid, 0); assert.equal(master.items!.reduce((sum, item) => sum + item.amount, 0), 0);
});

test("equal-value deposits keep distinct receipt identities", () => {
  const rows = ["one", "two"].map(id => ({ ...payment(50000), id, type: "Deposit", createdAt: "2026-12-01" }));
  const receipts = buildPaymentReceipts(rows, { candidateName: "Test", fileNo: "TEST", country: "Russia" });
  assert.equal(receipts.filter(r => r.sourcePaymentId === "one").length, 1);
  assert.equal(receipts.filter(r => r.sourcePaymentId === "two").length, 1);
  assert.equal(receipts[2].previouslyPaid, 50000); assert.equal(receipts[2].totalPaid, 100000);
});
