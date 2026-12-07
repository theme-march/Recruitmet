import type { StageDocument } from "./workflow-history.ts";
import { workflowDocumentCategories } from "./workflow-document-category.ts";

export function paymentHistoryRows<T extends { id: string; paymentNo?: string; createdAt: string }>(payments: T[], documents: StageDocument[]) {
  const vouchers = documents.filter(d => !d.trashedAt && (workflowDocumentCategories(d.type).includes("payment") || d.type.startsWith("custom_PAYMENT_")));
  const linked = new Set<string>();
  const rows: ({ kind: "payment"; payment: T; vouchers: StageDocument[] } | { kind: "voucher"; voucher: StageDocument })[] = payments.map(payment => {
    // The deposit service issues PAY-<id> and DOC-<id> from the same identifier.
    const documentNo = payment.paymentNo?.startsWith("PAY-") ? `DOC-${payment.paymentNo.slice(4)}` : undefined;
    const matches = documentNo ? vouchers.filter(d => d.documentNo === documentNo) : [];
    matches.forEach(d => linked.add(d.id));
    return { kind: "payment", payment, vouchers: matches };
  });
  for (const voucher of vouchers) if (!linked.has(voucher.id)) rows.push({ kind: "voucher", voucher });
  return rows.sort((a, b) => new Date(b.kind === "payment" ? b.payment.createdAt : b.voucher.createdAt).getTime() - new Date(a.kind === "payment" ? a.payment.createdAt : a.voucher.createdAt).getTime());
}
