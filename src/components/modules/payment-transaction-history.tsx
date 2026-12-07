"use client";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useAccess } from "@/hooks/use-access";
import { paymentAmounts, normalizedStatus, formatMoney } from "@/lib/payment-calculations";
import type { StageDocument } from "@/lib/workflow-history";
import { paymentHistoryRows } from "@/lib/payment-history-rows";
import { RemoteScanViewer } from "../modals/scan-viewer-dialog";
import { Search } from "lucide-react";
import { toast } from "sonner";
import "./workflow-record-history.css";
import { PAYMENT_METHODS } from "@/lib/payment-methods";
import { confirmAction } from "@/components/ui/confirm-dialog";

export type HistoryPayment = {
  id: string;
  type: string;
  amount: number;
  status: string;
  currency?: string;
  method?: string;
  reference?: string;
  paymentNo?: string;
  createdAt: string;
  refunds?: { id: string; amount: number; status: string; reason: string; requestedAt: string; transactionRef?: string; requestedBy?: string; completedAt?: string | null }[];
};

export function PaymentTransactionHistory({
  payments,
  documents = [],
  canRefund,
  onRefresh,
  onReceipt,
}: {
  payments: HistoryPayment[];
  documents?: StageDocument[];
  canRefund: boolean;
  onRefresh: () => Promise<unknown>;
  onReceipt: (payment: HistoryPayment) => void;
}) {
  const client = useQueryClient();
  async function refreshBalances() { await onRefresh(); await client.invalidateQueries({ queryKey: ["payment-collection"] }); await client.invalidateQueries({ queryKey: ["country-candidates"] }); }
  const { isSuperAdmin, userId } = useAccess();
  const [refundReference, setRefundReference] = useState("");
  const [payment, setPayment] = useState<HistoryPayment | null>(null);
  const [voucher, setVoucher] = useState<StageDocument | null>(null);
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  async function review(paymentId: string, refundId: string, status: string) {
    if (busy) return;
    if (status === "Completed" && !(await confirmAction({ title: "Please confirm", message: "Mark this refund completed only after the money has actually been returned. Continue?", confirmLabel: "Yes, continue", cancelLabel: "No", tone: "success" }))) return;
    setBusy(true);
    try {
      const response = await fetch(`/api/payments/${paymentId}/refunds`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ refundId, status }) });
      const json = await response.json();
      if (!response.ok) throw new Error(json.error?.message || "Could not update refund.");
      await refreshBalances(); toast.success(`Refund ${status.toLowerCase()}.`);
    } catch (error) { toast.error(error instanceof Error ? error.message : "Refund update failed."); }
    finally { setBusy(false); }
  }
  const query = search.trim().toLowerCase();
  const rows = paymentHistoryRows(payments, documents);
  const filteredRows = rows.filter(row => {
    if (!query) return true;
    if (row.kind === "voucher") return [row.voucher.fileName, row.voucher.documentNo, row.voucher.type, row.voucher.createdAt].some(value => value?.toLowerCase().includes(query));
    const p = row.payment;
    return [p.type, p.method, p.reference, p.paymentNo, String(p.amount), p.status,
      new Date(p.createdAt).toLocaleDateString("en-GB"), ...row.vouchers.map(d => d.fileName)]
      .some(value => value?.toLowerCase().includes(query));
  });
  const totalPages = Math.max(1, Math.ceil(filteredRows.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const paginatedRows = filteredRows.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  return (
    <section className="workflow-record-history" aria-label="Payment transaction history">
      <div className="history-heading">
        <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
          <h3>Payment History</h3>
          <span style={{ fontSize: "11px", fontWeight: 700, padding: "2px 8px", borderRadius: "10px", background: "#f2f2f7", color: "#6b6b73" }}>
            {payments.length} {payments.length === 1 ? "Payment" : "Payments"}
          </span>
        </div>
      </div>
      <div className="history-table-toolbar">
        <div className="history-search-box">
          <Search size={14} className="history-search-icon" />
          <input
            type="text"
            placeholder="Search payment records..."
            value={search}
            onChange={e => { setSearch(e.target.value); setPage(1); }}
            aria-label="Search payment records"
          />
          {search && (
            <button type="button" className="history-search-clear" onClick={() => setSearch("")} aria-label="Clear search">
              ✕
            </button>
          )}
        </div>
        <label className="history-per-page">
          <span>Per Page:</span>
          <select value={pageSize} onChange={e => { setPageSize(Number(e.target.value)); setPage(1); }} aria-label="Payments per page">
            <option value={5}>5</option>
            <option value={10}>10</option>
            <option value={20}>20</option>
          </select>
        </label>
      </div>
      <div className="history-table-scroll" role="region" aria-label="Payment history table" tabIndex={0}>
        <table className="history-file-table">
          <caption className="sr-only">Payment transactions</caption>
          <thead>
            <tr>
              <th scope="col">Deposit / Transaction</th>
              <th scope="col">Date</th>
              <th scope="col">Method</th>
              <th scope="col">Reference</th>
              <th scope="col">Amount</th>
              <th scope="col">Status</th>
              <th scope="col">Actions</th>
            </tr>
          </thead>
          <tbody>
            {!filteredRows.length ? (
              <tr>
                <td colSpan={7} className="history-table-empty">
                  {search ? `No payments found matching "${search}".` : "No payments recorded yet."}
                </td>
              </tr>
            ) : (
              paginatedRows.map(row => {
                if (row.kind === "voucher") {
                  const d = row.voucher;
                  return <tr key={`voucher:${d.id}`}>
                    <th scope="row">{d.fileName || "Payment voucher"}<small>Voucher attachment</small></th>
                    <td>{new Date(d.createdAt).toLocaleDateString("en-GB")}</td>
                    <td>—</td><td>{d.documentNo || "—"}</td><td>—</td><td>Attached</td>
                    <td><div className="history-actions"><button type="button" onClick={() => setVoucher(d)}>View Voucher</button></div></td>
                  </tr>;
                }
                const p = row.payment;
                return (
                <tr key={p.id}>
                  <th scope="row">
                    {p.type}
                    {p.refunds?.map(refund => <div key={refund.id} style={{ marginTop: 8, whiteSpace: "normal", maxWidth: 300 }}>
                      <small>Refund ৳{formatMoney(Number(refund.amount))} · {refund.status}</small>
                      <small>{refund.reason} · {refund.transactionRef}</small>
                      <div className="history-actions">
                        {canRefund && isSuperAdmin && normalizedStatus(refund.status) === "REQUESTED" && <button type="button" disabled={busy} onClick={() => review(p.id, refund.id, "Approved")}>Approve</button>}
                        {canRefund && isSuperAdmin && ["REQUESTED", "APPROVED"].includes(normalizedStatus(refund.status)) && <button type="button" disabled={busy} onClick={() => review(p.id, refund.id, "Rejected")}>Reject</button>}
                        {canRefund && isSuperAdmin && normalizedStatus(refund.status) === "APPROVED" && <button type="button" disabled={busy} onClick={() => review(p.id, refund.id, "Completed")}>Mark refund paid</button>}
                        {canRefund && normalizedStatus(refund.status) === "REQUESTED" && (isSuperAdmin || refund.requestedBy === userId) && <button type="button" disabled={busy} onClick={() => review(p.id, refund.id, "Cancelled")}>Cancel request</button>}
                      </div>
                    </div>)}
                  </th>
                  <td>{new Date(p.createdAt).toLocaleDateString("en-GB")}</td>
                  <td>{p.method || "—"}</td>
                  <td>{p.reference || p.paymentNo || "—"}</td>
                  <td><strong>{p.currency || "BDT"} {formatMoney(Number(p.amount))}</strong></td>
                  <td>
                    <span className={`channel-partner-status ${p.status === "PAID" ? "active" : "inactive"}`}>
                      {p.status}
                    </span>
                  </td>
                  <td>
                    <div className="history-actions">
                      <button type="button" onClick={() => onReceipt(p)}>Receipt</button>
                      {row.vouchers.map(d => <button key={d.id} type="button" onClick={() => setVoucher(d)}>View Voucher</button>)}
                      {canRefund && ["PAID", "PARTIAL"].includes(p.status) && paymentAmounts(p).refundable > 0 && (
                        <button type="button" className="history-danger" disabled={busy} onClick={() => { setRefundReference(`REF-${crypto.randomUUID()}`); setPayment(p); }}>Request Refund</button>
                      )}
                    </div>
                  </td>
                </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
      <div className="history-table-footer">
        <span>
          Showing {filteredRows.length ? (currentPage - 1) * pageSize + 1 : 0}–{Math.min(currentPage * pageSize, filteredRows.length)} of {filteredRows.length} Total Payment {filteredRows.length === 1 ? "Record" : "Records"}
        </span>
        <div className="history-pagination-controls">
          <button
            type="button"
            disabled={currentPage <= 1}
            onClick={() => setPage(p => Math.max(1, p - 1))}
            aria-label="Previous page"
          >
            ← Previous
          </button>
          <span className="history-page-indicator">
            Page {currentPage} of {totalPages}
          </span>
          <button
            type="button"
            disabled={currentPage >= totalPages}
            onClick={() => setPage(p => Math.min(totalPages, p + 1))}
            aria-label="Next page"
          >
            Next →
          </button>
        </div>
      </div>
      {voucher && <RemoteScanViewer url={voucher.url} title="Payment Voucher" name={voucher.fileName} mimeType={voucher.versions?.at(-1)?.mimeType} onClose={() => setVoucher(null)} />}
      {payment && (
        <div className="history-modal-backdrop">
          <form
            className="history-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="refund-history-title"
            onSubmit={async e => {
              e.preventDefault();
              if (busy) return;
              const form = new FormData(e.currentTarget);
              setBusy(true);
              try {
                const response = await fetch(`/api/payments/${payment.id}/refunds`, {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    amount: Number(form.get("amount")),
                    reason: form.get("reason"),
                    method: form.get("method"),
                    transactionRef: form.get("transactionRef"),
                  }),
                });
                const json = await response.json();
                if (!response.ok) throw new Error(json.error?.message || "Refund request failed.");
                await refreshBalances();
                setPayment(null);
                toast.success("Refund requested. The original payment remains in History.");
              } catch (error) {
                toast.error(error instanceof Error ? error.message : "Refund request failed.");
              } finally {
                setBusy(false);
              }
            }}
          >
            <h3 id="refund-history-title">Request Refund</h3>
            <p>Available to refund: ৳{formatMoney(paymentAmounts(payment).refundable)}. Pending requests reserve this amount; only completed refunds change the balance.</p>
            <label>
              Refund amount (BDT)
              <input name="amount" type="number" min="0.01" step="0.01" max={paymentAmounts(payment).refundable} required />
            </label>
            <label>
              Reason
              <input name="reason" minLength={3} maxLength={500} required />
            </label>
            <label>
              Method
              <select name="method" defaultValue={payment.method || "Cash at Office"} required>
                {[...new Set([...PAYMENT_METHODS, ...(payment.method ? [payment.method] : [])])].map(method => <option key={method}>{method}</option>)}
              </select>
            </label>
            <label>
              Refund reference
              <input name="transactionRef" defaultValue={refundReference} minLength={3} maxLength={100} required />
            </label>
            <div className="history-actions">
              <button type="button" disabled={busy} onClick={() => setPayment(null)}>Cancel</button>
              <button type="submit" disabled={busy}>{busy ? "Submitting..." : "Request Refund"}</button>
            </div>
          </form>
        </div>
      )}
    </section>
  );
}
