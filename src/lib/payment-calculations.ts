// Use integer paisa so deposits, refunds, ledgers and receipts agree exactly.
type Money = number | string | { toString(): string };
export type RefundAmount = { amount: Money; status: string; method?: string | null; id?: string; transactionRef?: string | null; completedAt?: string | Date | null; requestedAt?: string | Date };
export type LedgerPayment = { id?: string; amount: Money; status?: string; currency?: string; refunds?: RefundAmount[]; createdAt?: string | Date; collectedAt?: string | Date | null };
export const moneyCents = (value: Money | null | undefined): number => {
  const amount = Number(value ?? 0);
  return Number.isFinite(amount) ? Math.round(amount * 100) : 0;
};
export const roundMoney = (value: Money): number => moneyCents(value) / 100;
export const formatMoney = (value: number): string => value.toLocaleString("en-BD", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const normalizedStatus = (value?: string) => (value || "").trim().toUpperCase();
export const isSettledRefund = (refund: RefundAmount) => ["COMPLETED", "REFUNDED"].includes(normalizedStatus(refund.status));
export const isReservedRefund = (refund: RefundAmount) => ["REQUESTED", "APPROVED", "COMPLETED", "REFUNDED"].includes(normalizedStatus(refund.status));
export const isCollectedPayment = (payment: LedgerPayment) => ["PAID", "PARTIAL", "REFUNDED"].includes(normalizedStatus(payment.status));
export function paymentAmounts(payment: LedgerPayment) {
  const gross = isCollectedPayment(payment) ? Math.max(0, moneyCents(payment.amount)) : 0;
  const refunds = payment.refunds || [];
  const settled = refunds.filter(isSettledRefund).reduce((sum, refund) => sum + Math.max(0, moneyCents(refund.amount)), 0);
  // Legacy REFUNDED payments may predate detailed refund records.
  const refunded = Math.min(gross, normalizedStatus(payment.status) === "REFUNDED" ? gross : settled);
  const reserved = Math.min(gross, Math.max(refunded, refunds.filter(isReservedRefund).reduce((sum, refund) => sum + Math.max(0, moneyCents(refund.amount)), 0)));
  return { gross: gross / 100, refunded: refunded / 100, net: (gross - refunded) / 100, refundable: (gross - reserved) / 100, reserved: reserved / 100 };
}
export function ledgerTotals(payments: LedgerPayment[], grossPackage: Money = 0, discount: Money = 0) {
  const bdt = payments.filter(payment => !payment.currency || payment.currency === "BDT");
  let gross = 0, refunded = 0, net = 0;
  for (const payment of bdt) {
    const amounts = paymentAmounts(payment);
    gross += moneyCents(amounts.gross); refunded += moneyCents(amounts.refunded); net += moneyCents(amounts.net);
  }
  const packageCents = Math.max(0, moneyCents(grossPackage) - Math.max(0, moneyCents(discount)));
  return { grossPaid: gross / 100, refunded: refunded / 100, netPaid: net / 100, packageCost: packageCents / 100, due: Math.max(0, packageCents - net) / 100, advance: Math.max(0, net - packageCents) / 100,
    percentPaid: packageCents ? Math.min(100, Math.round(net / packageCents * 100)) : 0,
    paymentStatus: packageCents > 0 && net > packageCents ? "ADVANCE" : packageCents > 0 && net >= packageCents ? "PAID" : net > 0 ? "PARTIAL" : "PENDING" };
}
export function receiptBalances<T extends LedgerPayment>(payments: T[]) {
  const sorted = payments.filter(p => isCollectedPayment(p) && (!p.currency || p.currency === "BDT")).slice().sort((a, b) =>
    new Date(a.collectedAt || a.createdAt || 0).getTime() - new Date(b.collectedAt || b.createdAt || 0).getTime() || String(a.id || "").localeCompare(String(b.id || "")));
  const timeOf = (payment: LedgerPayment) => new Date(payment.collectedAt || payment.createdAt || 0).getTime();
  // Net paid by `payment` as known at `cutoff`: refunds completed after a later receipt was issued do not reduce its previouslyPaid.
  const netAsOf = (payment: LedgerPayment, cutoff: number) => {
    const amounts = paymentAmounts(payment);
    const detailed = (payment.refunds || []).filter(isSettledRefund);
    if (!detailed.length) return moneyCents(amounts.net);
    const grossCents = moneyCents(amounts.gross);
    const settled = detailed.reduce((sum, refund) => {
      const at = new Date(refund.completedAt || refund.requestedAt || 0).getTime();
      return !at || at <= cutoff ? sum + Math.max(0, moneyCents(refund.amount)) : sum;
    }, 0);
    return grossCents - Math.min(grossCents, settled);
  };
  return sorted.map((payment, index) => {
    const amounts = paymentAmounts(payment);
    const previouslyPaid = sorted.slice(0, index).reduce((sum, earlier) => sum + netAsOf(earlier, timeOf(payment)), 0) / 100;
    return { payment, ...amounts, previouslyPaid, totalPaid: (Math.round(previouslyPaid * 100) + moneyCents(amounts.net)) / 100 };
  });
}
export const refundTransitions: Record<string, string[]> = { REQUESTED: ["APPROVED", "REJECTED", "CANCELLED"], APPROVED: ["COMPLETED", "REJECTED", "CANCELLED"] };
export function canTransitionRefund(from: string, to: string) { return refundTransitions[normalizedStatus(from)]?.includes(normalizedStatus(to)) ?? false; }
export function moneyInWords(value: number): string {
  const ones = ["Zero", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
  const tens = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
  const words = (n: number): string => {
    if (n < 20) return ones[n];
    if (n < 100) return tens[Math.floor(n / 10)] + (n % 10 ? ` ${ones[n % 10]}` : "");
    for (const [size, name] of [[10000000, "Crore"], [100000, "Lakh"], [1000, "Thousand"], [100, "Hundred"]] as const) {
      if (n >= size) return `${words(Math.floor(n / size))} ${name}${n % size ? ` ${words(n % size)}` : ""}`;
    }
    return "Zero";
  };
  const cents = Math.abs(moneyCents(value));
  return `${value < 0 ? "Minus " : ""}${words(Math.floor(cents / 100))} Bangladeshi Taka${cents % 100 ? ` and ${words(cents % 100)} Paisa` : ""} Only`;
}
