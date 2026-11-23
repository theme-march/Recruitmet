"use client";
import { useState } from "react";
import { Search } from "lucide-react";
import { toast } from "sonner";
import "./workflow-record-history.css";

export type HistoryPayment = {
  id: string;
  type: string;
  amount: number;
  status: string;
  method?: string;
  reference?: string;
  paymentNo?: string;
  createdAt: string;
  refunds?: { id: string; amount: number; status: string; reason: string; requestedAt: string; transactionRef?: string }[];
};

export function PaymentTransactionHistory({
  payments,
  canRefund,
  onRefresh,
  onReceipt,
}: {
  payments: HistoryPayment[];
  canRefund: boolean;
  onRefresh: () => Promise<unknown>;
  onReceipt: (payment: HistoryPayment) => void;
}) {
  const [payment, setPayment] = useState<HistoryPayment | null>(null);
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const query = search.trim().toLowerCase();
  const filteredPayments = query
    ? payments.filter(p => {
        return (
          p.type.toLowerCase().includes(query) ||
          (p.method || "").toLowerCase().includes(query) ||
          (p.reference || "").toLowerCase().includes(query) ||
          (p.paymentNo || "").toLowerCase().includes(query) ||
          String(p.amount).includes(query) ||
          p.status.toLowerCase().includes(query) ||
          new Date(p.createdAt).toLocaleDateString("en-GB").includes(query)
        );
      })
    : payments;

  const totalPages = Math.max(1, Math.ceil(filteredPayments.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const paginatedPayments = filteredPayments.slice((currentPage - 1) * pageSize, currentPage * pageSize);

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
            {!filteredPayments.length ? (
              <tr>
                <td colSpan={7} className="history-table-empty">
                  {search ? `No payments found matching "${search}".` : "No payments recorded yet."}
                </td>
              </tr>
            ) : (
              paginatedPayments.map(p => (
                <tr key={p.id}>
                  <th scope="row">
                    {p.type}
                    {p.refunds && p.refunds.length > 0 && (
                      <small style={{ color: "#ff3b30", fontWeight: 600 }}>
                        {p.refunds.length} Refund{p.refunds.length > 1 ? "s" : ""} Requested
                      </small>
                    )}
                  </th>
                  <td>{new Date(p.createdAt).toLocaleDateString("en-GB")}</td>
                  <td>{p.method || "—"}</td>
                  <td>{p.reference || p.paymentNo || "—"}</td>
                  <td><strong>৳{Number(p.amount).toLocaleString()}</strong></td>
                  <td>
                    <span className={`channel-partner-status ${p.status === "PAID" ? "active" : "inactive"}`}>
                      {p.status}
                    </span>
                  </td>
                  <td>
                    <div className="history-actions">
                      <button type="button" onClick={() => onReceipt(p)}>Receipt</button>
                      {canRefund && p.status === "PAID" && (
                        <button type="button" className="history-danger" onClick={() => setPayment(p)}>Request Refund</button>
                      )}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      <div className="history-table-footer">
        <span>
          Showing {filteredPayments.length ? (currentPage - 1) * pageSize + 1 : 0}–{Math.min(currentPage * pageSize, filteredPayments.length)} of {filteredPayments.length} Total Payment {filteredPayments.length === 1 ? "Record" : "Records"}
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
      {payment && (
        <div className="history-modal-backdrop">
          <form
            className="history-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="refund-history-title"
            onSubmit={async e => {
              e.preventDefault();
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
                await onRefresh();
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
            <p>The original payment and all refund actions will remain visible.</p>
            <label>
              Refund amount (BDT)
              <input name="amount" type="number" min="0.01" step="0.01" max={payment.amount} required />
            </label>
            <label>
              Reason
              <input name="reason" minLength={3} maxLength={500} required />
            </label>
            <label>
              Method
              <input name="method" defaultValue={payment.method || "Bank Transfer"} minLength={2} maxLength={50} required />
            </label>
            <label>
              Refund reference
              <input name="transactionRef" defaultValue={`REF-${crypto.randomUUID()}`} minLength={3} maxLength={100} required />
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
