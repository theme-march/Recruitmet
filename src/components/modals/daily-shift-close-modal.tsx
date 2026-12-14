"use client";

import { CheckCircle2, DollarSign, FileText, Printer, ShieldCheck, X } from "lucide-react";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useBrand } from "@/components/layout/brand-provider";

export type ShiftCloseReceiptItem = {
  id: string;
  receiptNo: string;
  paymentNo: string;
  candidateName: string;
  candidateNo: string;
  passportNo: string;
  country: string;
  type: string;
  method: string;
  category?: "cash" | "bank" | "mfs";
  amount: number;
  time: string;
  date: string;
  issuedBy: string;
};

export type ShiftCloseData = {
  cashierName: string;
  cashierRole?: string;
  officeName: string;
  dateString: string;
  timeString: string;
  cashInDrawer: number;
  bankTransfers: number;
  mfsTransfers: number;
  grandTotal: number;
  receiptsCount: number;
  receipts: ShiftCloseReceiptItem[];
};

export function DailyShiftCloseModal({
  data,
  isOpen,
  onClose,
}: {
  data: ShiftCloseData | null;
  isOpen: boolean;
  onClose: () => void;
}) {
  const brand = useBrand();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    if (isOpen) {
      window.addEventListener("keydown", handleKeyDown);
      document.body.style.overflow = "hidden";
    }
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = "unset";
    };
  }, [isOpen, onClose]);

  if (!mounted || !isOpen || !data) return null;

  const handlePrint = () => {
    window.print();
  };

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Daily Cashier Shift Close Slip"
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 99999,
        background: "rgba(15, 23, 42, 0.75)",
        backdropFilter: "blur(6px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "20px",
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <style>{`
        @media print {
          body * {
            visibility: hidden !important;
          }
          #printable-shift-close, #printable-shift-close * {
            visibility: visible !important;
          }
          #printable-shift-close {
            position: absolute !important;
            left: 0 !important;
            top: 0 !important;
            width: 100% !important;
            margin: 0 !important;
            padding: 24px !important;
            background: #ffffff !important;
            box-shadow: none !important;
            border: none !important;
          }
          .no-print {
            display: none !important;
          }
        }
      `}</style>

      <div
        style={{
          background: "#ffffff",
          borderRadius: "16px",
          width: "100%",
          maxWidth: "850px",
          maxHeight: "92vh",
          display: "flex",
          flexDirection: "column",
          boxShadow: "0 25px 50px -12px rgba(0, 0, 0, 0.35)",
          overflow: "hidden",
        }}
      >
        {/* Top Control Bar (Hidden on print) */}
        <div
          className="no-print"
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            padding: "16px 24px",
            background: "#0f172a",
            color: "#ffffff",
            borderBottom: "1px solid rgba(255, 255, 255, 0.1)",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <span
              style={{
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                width: "32px",
                height: "32px",
                borderRadius: "8px",
                background: "rgba(34, 197, 94, 0.2)",
                color: "#4ade80",
              }}
            >
              <ShieldCheck size={18} />
            </span>
            <div>
              <b style={{ fontSize: "15px", display: "block" }}>Daily Shift Close &amp; Cash Handover Slip</b>
              <small style={{ color: "#94a3b8", fontSize: "12px" }}>
                {data.cashierName} · {data.dateString}
              </small>
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <button
              type="button"
              onClick={handlePrint}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "8px",
                padding: "8px 16px",
                borderRadius: "8px",
                background: "#16a34a",
                color: "#ffffff",
                border: "none",
                fontWeight: 700,
                fontSize: "13px",
                cursor: "pointer",
                boxShadow: "0 2px 4px rgba(0,0,0,0.1)",
              }}
            >
              <Printer size={15} /> Print Shift Close Slip
            </button>
            <button
              type="button"
              onClick={onClose}
              style={{
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                width: "36px",
                height: "36px",
                borderRadius: "8px",
                background: "rgba(255, 255, 255, 0.1)",
                color: "#ffffff",
                border: "none",
                cursor: "pointer",
              }}
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Scrollable Printable Paper */}
        <div
          style={{
            overflowY: "auto",
            flex: 1,
            padding: "24px 32px",
            background: "#f8fafc",
          }}
        >
          <div
            id="printable-shift-close"
            style={{
              background: "#ffffff",
              padding: "32px 36px",
              borderRadius: "12px",
              border: "1px solid #e2e8f0",
              boxShadow: "0 2px 8px rgba(0,0,0,0.04)",
              fontFamily: "system-ui, -apple-system, sans-serif",
              color: "#0f172a",
            }}
          >
            {/* Header / Letterhead */}
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "flex-start",
                borderBottom: "2px solid #0f172a",
                paddingBottom: "18px",
                marginBottom: "20px",
              }}
            >
              <div>
                <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "4px" }}>
                  <div
                    style={{
                      width: "28px",
                      height: "28px",
                      borderRadius: "6px",
                      background: "#0284c7",
                      color: "white",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      fontWeight: 900,
                      fontSize: "16px",
                    }}
                  >
                    {brand.companyName.charAt(0)}
                  </div>
                  <h1 style={{ margin: 0, fontSize: "22px", fontWeight: 800, letterSpacing: "-0.5px", color: "#0f172a" }}>
                    {brand.companyName}
                  </h1>
                </div>
                <p style={{ margin: 0, fontSize: "12px", color: "#64748b" }}>
                  {["Govt. Approved Overseas Recruiting Agency", brand.rlNumber].filter(Boolean).join(" · ")}
                </p>
                <p style={{ margin: "2px 0 0", fontSize: "11.5px", color: "#64748b" }}>
                  {[brand.companyAddress, brand.companyPhone && `Phone: ${brand.companyPhone}`, "Accounts & Treasury Dept."].filter(Boolean).join(" · ")}
                </p>
              </div>

              <div style={{ textAlign: "right" }}>
                <span
                  style={{
                    display: "inline-block",
                    padding: "4px 10px",
                    borderRadius: "6px",
                    background: "#eff6ff",
                    color: "#1e40af",
                    fontWeight: 800,
                    fontSize: "12px",
                    border: "1px solid #bfdbfe",
                    marginBottom: "6px",
                  }}
                >
                  DAILY SHIFT CLOSING REPORT
                </span>
                <div style={{ fontSize: "12px", color: "#475569" }}>
                  <b>Date:</b> {data.dateString}
                </div>
                <div style={{ fontSize: "12px", color: "#475569" }}>
                  <b>Closing Time:</b> {data.timeString}
                </div>
              </div>
            </div>

            {/* Cashier & Desk Info */}
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(3, 1fr)",
                gap: "12px",
                background: "#f8fafc",
                padding: "12px 16px",
                borderRadius: "8px",
                border: "1px solid #e2e8f0",
                marginBottom: "20px",
                fontSize: "12.5px",
              }}
            >
              <div>
                <span style={{ color: "#64748b", display: "block", fontSize: "11px", fontWeight: 700, textTransform: "uppercase" }}>
                  Cashier Name
                </span>
                <b style={{ color: "#0f172a" }}>{data.cashierName}</b>
              </div>
              <div>
                <span style={{ color: "#64748b", display: "block", fontSize: "11px", fontWeight: 700, textTransform: "uppercase" }}>
                  Role / Counter
                </span>
                <b style={{ color: "#0f172a" }}>{data.cashierRole ?? "Accounts & Cashier"} · Front Counter</b>
              </div>
              <div>
                <span style={{ color: "#64748b", display: "block", fontSize: "11px", fontWeight: 700, textTransform: "uppercase" }}>
                  Branch / Location
                </span>
                <b style={{ color: "#0f172a" }}>{data.officeName}</b>
              </div>
            </div>

            {/* Reconciliation Summary Cards */}
            <div style={{ marginBottom: "24px" }}>
              <h3 style={{ margin: "0 0 10px", fontSize: "14px", fontWeight: 800, color: "#0f172a", textTransform: "uppercase", letterSpacing: "0.5px" }}>
                💵 Cash &amp; Payment Collections Reconciliation
              </h3>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(4, 1fr)",
                  gap: "12px",
                }}
              >
                {/* Cash in Drawer */}
                <div
                  style={{
                    background: "#f0fdf4",
                    border: "1.5px solid #86efac",
                    borderRadius: "8px",
                    padding: "12px 14px",
                  }}
                >
                  <span style={{ fontSize: "11px", fontWeight: 800, color: "#166534", display: "block", textTransform: "uppercase" }}>
                    Physical Cash in Drawer
                  </span>
                  <b style={{ fontSize: "18px", color: "#15803d", display: "block", margin: "4px 0" }}>
                    ৳ {data.cashInDrawer.toLocaleString()}
                  </b>
                  <small style={{ fontSize: "10.5px", color: "#166534", display: "block" }}>
                    To handover to Supervisor
                  </small>
                </div>

                {/* Bank Transfers */}
                <div
                  style={{
                    background: "#eff6ff",
                    border: "1.5px solid #93c5fd",
                    borderRadius: "8px",
                    padding: "12px 14px",
                  }}
                >
                  <span style={{ fontSize: "11px", fontWeight: 800, color: "#1e40af", display: "block", textTransform: "uppercase" }}>
                    Bank Transfer / Cheque
                  </span>
                  <b style={{ fontSize: "18px", color: "#1d4ed8", display: "block", margin: "4px 0" }}>
                    ৳ {data.bankTransfers.toLocaleString()}
                  </b>
                  <small style={{ fontSize: "10.5px", color: "#1e40af", display: "block" }}>
                    Verified deposit slips
                  </small>
                </div>

                {/* MFS */}
                <div
                  style={{
                    background: "#fdf4ff",
                    border: "1.5px solid #f0abfc",
                    borderRadius: "8px",
                    padding: "12px 14px",
                  }}
                >
                  <span style={{ fontSize: "11px", fontWeight: 800, color: "#86198f", display: "block", textTransform: "uppercase" }}>
                    bKash / Nagad / MFS
                  </span>
                  <b style={{ fontSize: "18px", color: "#a21caf", display: "block", margin: "4px 0" }}>
                    ৳ {data.mfsTransfers.toLocaleString()}
                  </b>
                  <small style={{ fontSize: "10.5px", color: "#86198f", display: "block" }}>
                    Mobile wallet statements
                  </small>
                </div>

                {/* Grand Total */}
                <div
                  style={{
                    background: "#0f172a",
                    border: "1.5px solid #0f172a",
                    borderRadius: "8px",
                    padding: "12px 14px",
                    color: "#ffffff",
                  }}
                >
                  <span style={{ fontSize: "11px", fontWeight: 800, color: "#94a3b8", display: "block", textTransform: "uppercase" }}>
                    Grand Total Collections
                  </span>
                  <b style={{ fontSize: "19px", color: "#4ade80", display: "block", margin: "4px 0" }}>
                    ৳ {data.grandTotal.toLocaleString()}
                  </b>
                  <small style={{ fontSize: "10.5px", color: "#cbd5e1", display: "block" }}>
                    {data.receiptsCount} Total Receipts Issued
                  </small>
                </div>
              </div>
            </div>

            {/* Itemized Table of Today's Transactions */}
            <div style={{ marginBottom: "26px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px" }}>
                <h3 style={{ margin: 0, fontSize: "13.5px", fontWeight: 800, color: "#0f172a", textTransform: "uppercase" }}>
                  📋 Itemized Audit of Today&apos;s Receipts ({data.receipts.length})
                </h3>
                <small style={{ color: "#64748b", fontSize: "11px" }}>Audited from Counter Transactions</small>
              </div>

              <table
                style={{
                  width: "100%",
                  borderCollapse: "collapse",
                  fontSize: "12px",
                  border: "1px solid #e2e8f0",
                }}
              >
                <thead>
                  <tr style={{ background: "#f1f5f9", borderBottom: "1.5px solid #cbd5e1", textAlign: "left", color: "#334155" }}>
                    <th style={{ padding: "8px 10px", width: "35px" }}>#</th>
                    <th style={{ padding: "8px 10px" }}>Receipt No</th>
                    <th style={{ padding: "8px 10px" }}>Candidate &amp; Passport</th>
                    <th style={{ padding: "8px 10px" }}>Country &amp; Type</th>
                    <th style={{ padding: "8px 10px" }}>Method</th>
                    <th style={{ padding: "8px 10px", textAlign: "right" }}>Amount (BDT)</th>
                  </tr>
                </thead>
                <tbody>
                  {data.receipts.map((r, idx) => (
                    <tr key={r.id || idx} style={{ borderBottom: "1px solid #e2e8f0" }}>
                      <td style={{ padding: "8px 10px", color: "#64748b", fontWeight: 600 }}>{idx + 1}</td>
                      <td style={{ padding: "8px 10px", fontWeight: 700, color: "#0284c7" }}>{r.receiptNo}</td>
                      <td style={{ padding: "8px 10px" }}>
                        <b style={{ display: "block", color: "#0f172a" }}>{r.candidateName}</b>
                        <small style={{ color: "#64748b" }}>📘 {r.passportNo} · {r.candidateNo}</small>
                      </td>
                      <td style={{ padding: "8px 10px" }}>
                        <b style={{ display: "block", color: "#334155" }}>{r.country}</b>
                        <small style={{ color: "#6366f1" }}>{r.type}</small>
                      </td>
                      <td style={{ padding: "8px 10px" }}>
                        <span
                          style={{
                            padding: "2px 6px",
                            borderRadius: "4px",
                            fontSize: "10.5px",
                            fontWeight: 700,
                            background:
                              r.category === "cash"
                                ? "#f0fdf4"
                                : r.category === "bank"
                                ? "#eff6ff"
                                : "#fdf4ff",
                            color:
                              r.category === "cash"
                                ? "#166534"
                                : r.category === "bank"
                                ? "#1e40af"
                                : "#86198f",
                          }}
                        >
                          {r.method}
                        </span>
                      </td>
                      <td style={{ padding: "8px 10px", textAlign: "right", fontWeight: 800, color: "#15803d" }}>
                        ৳ {r.amount.toLocaleString()}
                      </td>
                    </tr>
                  ))}
                  {data.receipts.length === 0 && (
                    <tr>
                      <td colSpan={6} style={{ padding: "18px", textAlign: "center", color: "#64748b" }}>
                        No receipts have been issued during today&apos;s shift yet.
                      </td>
                    </tr>
                  )}
                </tbody>
                <tfoot>
                  <tr style={{ background: "#f8fafc", borderTop: "2px solid #cbd5e1" }}>
                    <td colSpan={5} style={{ padding: "10px", fontWeight: 800, textAlign: "right", textTransform: "uppercase" }}>
                      Reconciled Shift Total:
                    </td>
                    <td style={{ padding: "10px", fontWeight: 900, textAlign: "right", color: "#15803d", fontSize: "14px" }}>
                      ৳ {data.grandTotal.toLocaleString()} BDT
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>

            {/* Handover & Audit Declaration */}
            <div
              style={{
                background: "#f8fafc",
                border: "1px solid #cbd5e1",
                borderRadius: "8px",
                padding: "12px 16px",
                marginBottom: "36px",
                fontSize: "11.5px",
                lineHeight: "1.5",
                color: "#334155",
              }}
            >
              <b>Handover &amp; Verification Declaration:</b> I hereby solemnly certify that the transactions enumerated
              above represent the full and accurate collections processed during my duty shift today. The physical cash
              drawer amount of <b>৳ {data.cashInDrawer.toLocaleString()} BDT</b> has been counted and is hereby transferred
              in full to the Authorized Receiver.
            </div>

            {/* Dual Signatures */}
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "1fr 1fr",
                gap: "60px",
                paddingTop: "20px",
              }}
            >
              {/* Cashier Signature */}
              <div style={{ textAlign: "center" }}>
                <div style={{ borderBottom: "1.5px dashed #0f172a", height: "40px", marginBottom: "8px" }} />
                <b style={{ fontSize: "13px", display: "block", color: "#0f172a" }}>{data.cashierName}</b>
                <span style={{ fontSize: "11.5px", color: "#64748b" }}>
                  Cashier / Accounts Officer (Handed Over)
                </span>
                <small style={{ display: "block", fontSize: "10px", color: "#94a3b8", marginTop: "2px" }}>
                  Sign &amp; Stamp
                </small>
              </div>

              {/* Authorized Receiver Signature */}
              <div style={{ textAlign: "center" }}>
                <div style={{ borderBottom: "1.5px dashed #0f172a", height: "40px", marginBottom: "8px" }} />
                <b style={{ fontSize: "13px", display: "block", color: "#0f172a" }}>Head of Accounts / Super Administrator</b>
                <span style={{ fontSize: "11.5px", color: "#64748b" }}>
                  Authorized Receiver (Audited &amp; Received)
                </span>
                <small style={{ display: "block", fontSize: "10px", color: "#94a3b8", marginTop: "2px" }}>
                  Sign &amp; Stamp
                </small>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
