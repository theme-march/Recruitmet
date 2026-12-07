import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { resolve } from "node:path";

// Exercise the production service with isolated persistence and authorization.
// No candidate records or real payments are changed by these regression tests.
const dependencies: Record<string, string> = {
  "server-only": "",
  "@/lib/prisma": "export let prisma; export function setPrisma(value) { prisma = value; }",
  "@/lib/authorization": `
    export let allowed = true;
    export function setAllowed(value) { allowed = value; }
    export function officeScope() { return {}; }
    export function requireSuperAdmin(session) {
      if (session.user.role.name !== 'Super Administrator') throw Object.assign(new Error('Super admin required'), { code: 'FORBIDDEN' });
    }
    export async function requirePermission() {
      if (!allowed) throw Object.assign(new Error('Payment permission required'), { code: 'FORBIDDEN' });
    }`,
  "@prisma/client": `export const Prisma = {
    TransactionIsolationLevel: { ReadCommitted: 'ReadCommitted' },
    PrismaClientKnownRequestError: class extends Error {}
  };`,
};
const bundle = await build({
  stdin: {
    contents: `
      export { recordDeposit, requestRefund, reviewRefund } from ${JSON.stringify(resolve("src/features/payments/service.ts"))};
      export { setPrisma } from '@/lib/prisma';
      export { setAllowed } from '@/lib/authorization';`,
    resolveDir: process.cwd(),
  },
  bundle: true,
  platform: "node",
  format: "esm",
  write: false,
  plugins: [{
    name: "payment-test-dependencies",
    setup(builder) {
      builder.onResolve({ filter: /^(server-only|@\/lib\/(prisma|authorization)|@prisma\/client)$/ }, args => ({ path: args.path, namespace: "payment-test" }));
      builder.onLoad({ filter: /.*/, namespace: "payment-test" }, args => ({ contents: dependencies[args.path], loader: "js" }));
    },
  }],
});
const { recordDeposit, requestRefund, reviewRefund, setPrisma, setAllowed } = await import("data:text/javascript;base64," + Buffer.from(bundle.outputFiles[0].text).toString("base64"));
const session = { userId: "collector", user: { name: "Accounts Officer", role: { name: "Accounts" } } };
const input = { fileId: "test-file", amount: 5000, type: "First Payment Deposit", method: "Cash at Office", reference: "REC-TEST" };

function fixture(status: string, resolvedStatus = status) {
  const file = { id: "test-file", candidateId: "test-candidate", status, currentStage: "Flight" };
  const payments = new Map<string, any>();
  const updates: any[] = [];
  const activity: any[] = [];
  const audit: any[] = [];
  let locks = 0;
  const tx = {
    $queryRaw: async () => { locks++; },
    processingFile: {
      findUniqueOrThrow: async () => ({ ...file }),
      update: async ({ data }: any) => { updates.push(data); Object.assign(file, data); return file; },
    },
    payment: {
      findUnique: async ({ where }: any) => payments.get(where.idempotencyKey) || null,
      findMany: async ({ where }: any) => [...payments.values()].filter(p => !where?.fileId || p.fileId === where.fileId).map(p => ({ type: p.type, status: p.status })),
      create: async ({ data }: any) => {
        const payment = { id: "payment-" + payments.size, ...data };
        payments.set(data.idempotencyKey, payment);
        return payment;
      },
    },
    document: { create: async ({ data }: any) => data },
    activityLog: { create: async ({ data }: any) => { activity.push(data); return data; } },
    auditLog: { create: async ({ data }: any) => { audit.push(data); return data; } },
  };
  setPrisma({
    processingFile: { findFirst: async () => ({ ...file, status: resolvedStatus }) },
    payment: tx.payment,
    $transaction: async (callback: (tx: unknown) => unknown) => callback(tx),
  });
  setAllowed(true);
  return { file, payments, updates, activity, audit, get locks() { return locks; } };
}

test("completed flight files accept deposits, create receipts and retain completion", async () => {
  const state = fixture("COMPLETED");
  const payment = await recordDeposit(input, "completed-deposit-1", session);
  assert.equal(payment.amount, 5000);
  assert.equal(payment.status, "PAID");
  assert.equal(payment.candidateId, "test-candidate");
  assert.ok(payment.receipts.create.receiptNo.startsWith("RCT-"));
  assert.equal(payment.items.create[0].amount, 5000);
  assert.equal(state.activity[0].action, "PAYMENT_COLLECTED");
  assert.equal(state.audit[0].newValue.amount, 5000);
  assert.equal(state.file.status, "COMPLETED");
  assert.equal(state.file.currentStage, "Flight");

  // Legacy callers must not reopen a completed file through nextStage.
  await recordDeposit({ ...input, type: "Second Payment Deposit", nextStage: "Payment" }, "completed-deposit-2", session);
  assert.equal(state.payments.size, 2);
  assert.equal(state.file.status, "COMPLETED");
  assert.equal(state.file.currentStage, "Flight");
  assert.ok(state.updates.every(update => !("status" in update) && !("currentStage" in update)));
});

test("returned, expired and archived files reject new deposits without writes", async () => {
  for (const status of ["RETURNED", "EXPIRED", "ARCHIVED"]) {
    const state = fixture(status);
    await assert.rejects(recordDeposit(input, "closed-deposit-key", session), { code: "TERMINAL_FILE", status: 409 });
    assert.equal(state.payments.size, 0, status);
    assert.equal(state.updates.length, 0, status);
    assert.equal(state.audit.length, 0, status);
  }
});

test("deposit eligibility uses the current file state after locking", async () => {
  const state = fixture("RETURNED", "ACTIVE");
  await assert.rejects(recordDeposit(input, "changed-deposit-key", session), { code: "TERMINAL_FILE" });
  assert.equal(state.locks, 1);
  assert.equal(state.payments.size, 0);
  const completed = fixture("COMPLETED", "ACTIVE");
  await recordDeposit(input, "flight-deposit-key", session);
  assert.equal(completed.payments.size, 1);
  assert.equal(completed.file.status, "COMPLETED");
});

test("retries return the existing deposit and conflicting requests cannot double charge", async () => {
  const state = fixture("COMPLETED");
  const first = await recordDeposit(input, "retry-deposit-key", session);
  const replay = await recordDeposit(input, "retry-deposit-key", session);
  assert.equal(replay.id, first.id);
  assert.equal(state.payments.size, 1);
  assert.equal(state.audit.length, 1);
  await assert.rejects(recordDeposit({ ...input, amount: 5001 }, "retry-deposit-key", session), { code: "IDEMPOTENCY_CONFLICT" });
  assert.equal(state.payments.size, 1);
});

test("payment authorization, amounts and request keys remain required", async () => {
  const state = fixture("COMPLETED");
  setAllowed(false);
  await assert.rejects(recordDeposit(input, "permission-test-key", session), { code: "FORBIDDEN" });
  setAllowed(true);
  await assert.rejects(recordDeposit({ ...input, amount: 0 }, "invalid-amount-key", session));
  await assert.rejects(recordDeposit(input, "", session), { code: "IDEMPOTENCY_REQUIRED" });
  assert.equal(state.locks, 0);
  assert.equal(state.payments.size, 0);
});


function refundFixture(visible = true) {
  const refunds: any[] = [];
  const audit: any[] = [];
  const payment: any = { id: "payment-test", amount: 1000, status: "PAID", refunds };
  const tx = {
    $queryRaw: async () => {},
    payment: { findFirst: async () => visible ? payment : null, findUniqueOrThrow: async () => payment },
    refund: {
      create: async ({ data }: any) => { const row = { id: `refund-${refunds.length}`, ...data }; refunds.push(row); return row; },
      findFirst: async ({ where }: any) => refunds.find(r => r.id === where.id && r.paymentId === where.paymentId) || null,
      update: async ({ where, data }: any) => { const row = refunds.find(r => r.id === where.id); const result = { ...row, ...data }; Object.assign(row, data); return result; },
    },
    auditLog: { create: async ({ data }: any) => { audit.push(data); return data; } },
  };
  // Simulate the database's per-payment row lock for competing requests.
  let queue = Promise.resolve();
  setPrisma({ $transaction: (callback: any) => { const result = queue.then(() => callback(tx)); queue = result.catch(() => {}); return result; } });
  setAllowed(true);
  return { payment, refunds, audit };
}
const refundInput = { amount: 400, reason: "Cancelled processing", method: "Cash at Office", transactionRef: "REF-TEST-1" };
const admin = { ...session, userId: "admin", user: { ...session.user, role: { name: "Super Administrator" } } };

test("refund retries are idempotent; changed or over-reserved requests fail", async () => {
  const state = refundFixture();
  const first = await requestRefund("payment-test", refundInput, session);
  const repeated = await requestRefund("payment-test", refundInput, session);
  assert.equal(first.id, repeated.id); assert.equal(state.refunds.length, 1);
  await assert.rejects(requestRefund("payment-test", { ...refundInput, amount: 500 }, session), { code: "REFUND_CONFLICT" });
  await assert.rejects(requestRefund("payment-test", { ...refundInput, amount: 700, transactionRef: "REF-TOO-MUCH" }, session), { code: "REFUND_EXCEEDS_PAYMENT" });
  assert.equal(state.audit.length, 1);
});
test("competing refund requests cannot reserve more than the original deposit", async () => {
  const state = refundFixture();
  const results = await Promise.allSettled([requestRefund("payment-test", { ...refundInput, amount: 700 }, session), requestRefund("payment-test", { ...refundInput, amount: 700, transactionRef: "REF-TEST-2" }, session)]);
  assert.equal(results.filter(r => r.status === "fulfilled").length, 1); assert.equal(state.refunds.length, 1);
});
test("refund approval and completion require Super Admin; completion replays do not double-write", async () => {
  const state = refundFixture();
  const first = await requestRefund("payment-test", refundInput, session);
  await assert.rejects(reviewRefund("payment-test", first.id, "Approved", session), { code: "FORBIDDEN" });
  await assert.rejects(reviewRefund("payment-test", first.id, "Completed", admin), { code: "REFUND_STATE" });
  await reviewRefund("payment-test", first.id, "Approved", admin);
  assert.equal(state.refunds[0].approvedBy, "admin");
  await reviewRefund("payment-test", first.id, "Completed", admin);
  await reviewRefund("payment-test", first.id, "Completed", admin);
  assert.ok(state.refunds[0].completedAt); assert.equal(state.audit.length, 3);
  assert.equal(state.payment.status, "PAID"); // Original deposit remains intact for the audit trail.
  await assert.rejects(reviewRefund("payment-test", first.id, "Cancelled", admin), { code: "REFUND_STATE" });
});
test("rejection and cancellation release reserved money; completed refunds do not", async () => {
  const state = refundFixture();
  const first = await requestRefund("payment-test", { ...refundInput, amount: 1000 }, session);
  await reviewRefund("payment-test", first.id, "Rejected", admin);
  const second = await requestRefund("payment-test", { ...refundInput, amount: 1000, transactionRef: "REF-TEST-2" }, session);
  await reviewRefund("payment-test", second.id, "Cancelled", session);
  const third = await requestRefund("payment-test", { ...refundInput, amount: 1000, transactionRef: "REF-TEST-3" }, session);
  await reviewRefund("payment-test", third.id, "Approved", admin);
  await reviewRefund("payment-test", third.id, "Completed", admin);
  await assert.rejects(requestRefund("payment-test", { ...refundInput, amount: 1, transactionRef: "REF-TEST-4" }, session), { code: "REFUND_EXCEEDS_PAYMENT" });
  assert.equal(state.refunds.length, 3);
});
test("refund validation, payment status and requester ownership are enforced", async () => {
  const state = refundFixture();
  await assert.rejects(requestRefund("payment-test", { ...refundInput, amount: -1 }, session));
  await assert.rejects(requestRefund("payment-test", { ...refundInput, reason: "   " }, session));
  state.payment.status = "PENDING";
  await assert.rejects(requestRefund("payment-test", refundInput, session), { code: "PAYMENT_NOT_PAID" });
  state.payment.status = "PAID";
  const first = await requestRefund("payment-test", refundInput, session);
  await assert.rejects(reviewRefund("payment-test", first.id, "Cancelled", { ...session, userId: "someone-else" }), { code: "FORBIDDEN" });
  setAllowed(false);
  await assert.rejects(requestRefund("payment-test", { ...refundInput, transactionRef: "REF-TEST-2" }, session), { code: "FORBIDDEN" });
  setAllowed(true);
});

test("refund data scope denies invisible payments before any refund writes", async () => {
  const state = refundFixture(false);
  await assert.rejects(requestRefund("payment-test", refundInput, session), { code: "NOT_FOUND" });
  await assert.rejects(reviewRefund("payment-test", "refund-hidden", "Approved", admin), { code: "NOT_FOUND" });
  assert.equal(state.refunds.length, 0); assert.equal(state.audit.length, 0);
});

test("a deposit never lifts a HOLD, only advances forward to known stages, and titles are enforced", async () => {
  const held = fixture("HOLD");
  await recordDeposit({ ...input, nextStage: "Visa" }, "hold-deposit-key-1", session);
  assert.equal(held.file.status, "HOLD");
  assert.equal(held.file.currentStage, "Flight");

  const active = fixture("ACTIVE");
  active.file.currentStage = "Medical";
  await assert.rejects(recordDeposit({ ...input, nextStage: "Not A Stage" }, "bad-stage-key-123", session), { code: "INVALID_STAGE" });
  await recordDeposit({ ...input, type: "First Payment", nextStage: "Payment" }, "forward-stage-key-1", session);
  assert.equal(active.file.currentStage, "Payment");
  await recordDeposit({ ...input, type: "Second Payment", nextStage: "Medical" }, "backward-stage-key-1", session);
  assert.equal(active.file.currentStage, "Payment", "stage never moves backwards");

  await assert.rejects(recordDeposit({ ...input, type: "First Payment" }, "dup-title-key-12345", session), { code: "DUPLICATE_PAYMENT_TITLE" });
  await recordDeposit({ ...input, type: "Adjustment" }, "adjustment-key-0001", session);
  await recordDeposit({ ...input, type: "Adjustment" }, "adjustment-key-0002", session);
  const cancelled = fixture("CANCELLED");
  await assert.rejects(recordDeposit(input, "cancelled-file-key1", session), { code: "TERMINAL_FILE" });
  assert.equal(cancelled.payments.size, 0);
});

test("non-BDT deposits are rejected instead of being dropped from ledgers", async () => {
  const state = fixture("ACTIVE");
  await assert.rejects(recordDeposit({ ...input, currency: "USD" }, "usd-deposit-key-123", session));
  assert.equal(state.payments.size, 0);
});
