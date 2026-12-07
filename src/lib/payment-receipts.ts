import type { ReceiptData, ReceiptItem } from "../components/modals/money-receipt-modal.tsx";
import { ledgerTotals, receiptBalances, paymentAmounts, isSettledRefund } from "./payment-calculations.ts";
import type { LedgerPayment } from "./payment-calculations.ts";
export type ReceiptPayment = LedgerPayment & { id: string; type: string; paymentNo?: string; receipts?: { receiptNo: string; issuedAt?: string | Date }[]; reference?: string | null; method?: string | null; collector?: string | null; note?: string | null; notes?: string };
type ReceiptBase = Omit<ReceiptData, "receiptNo" | "date" | "paymentType" | "paymentMethod" | "amount">;
const date = (value?: string | Date | null) => new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Dhaka" }).format(value ? new Date(value) : new Date());
export function buildPaymentReceipts(payments: ReceiptPayment[], base: ReceiptBase): ReceiptData[] {
  const balances = receiptBalances(payments);
  const individual: ReceiptData[] = balances.map(({ payment, refunded, previouslyPaid, totalPaid }) => ({
    ...base, sourcePaymentId: payment.id,
    receiptNo: payment.receipts?.[0]?.receiptNo || payment.paymentNo || payment.reference || payment.id, date: date(payment.collectedAt || payment.createdAt),
    paymentType: payment.type, paymentMethod: payment.method || "Cash at Office", referenceNo: payment.reference || payment.paymentNo,
    amount: Number(payment.amount), refundedAmount: refunded, previouslyPaid, totalPaid,
    collectorName: payment.collector || base.collectorName, officerName: payment.collector || base.officerName, notes: payment.note || payment.notes,
  }));
  const items: ReceiptItem[] = [];
  for (const { payment } of balances) {
    items.push({ date: date(payment.collectedAt || payment.createdAt), type: payment.type, method: payment.method || "Cash at Office", reference: payment.reference || payment.paymentNo, amount: Number(payment.amount), collector: payment.collector || undefined });
    const settled = payment.refunds?.filter(isSettledRefund) || [];
    if (settled.length) {
      // Cap historical over-refunds at the actual collected amount, matching the ledger.
      let remaining = paymentAmounts(payment).refunded;
      for (const refund of settled) {
        const amount = Math.min(Number(refund.amount), remaining);
        if (amount <= 0) continue;
        items.push({ date: date(refund.completedAt || refund.requestedAt || payment.createdAt), type: `Refund · ${payment.type}`, method: refund.method || "Not recorded", reference: refund.transactionRef || refund.id, amount: -amount });
        remaining = Math.round((remaining - amount) * 100) / 100;
      }
      if (remaining > 0) items.push({ date: date(payment.createdAt), type: `Refund · ${payment.type}`, amount: -remaining });
    } else if (paymentAmounts(payment).refunded > 0) {
      items.push({ date: date(payment.createdAt), type: `Refund · ${payment.type}`, amount: -paymentAmounts(payment).refunded });
    }
  }
  const totals = ledgerTotals(payments);
  const master: ReceiptData = { ...base, isMasterReceipt: true, receiptNo: `MR-${base.fileNo}`, date: date(), paymentType: "Master Statement (All Payments)", paymentMethod: "Office Accounts", amount: totals.netPaid, totalPaid: totals.netPaid, grossPaid: totals.grossPaid, refundedAmount: totals.refunded, items: items.map((item, index) => ({ ...item, sl: index + 1 })) };
  return [master, ...individual];
}
