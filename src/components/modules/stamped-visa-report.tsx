"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Download, FileText, Printer, X } from "lucide-react";
import { htmlElementToPdfBlob } from "@/lib/html-to-pdf";
import { PdfViewer } from "@/components/ui/pdf-viewer";
import { useBrand } from "@/components/layout/brand-provider";

export type StampedReportItem = {
  id: string;
  candidateName: string;
  passportNumber: string;
  profession?: string;
  status: string;
  visaNumber?: string;
  stampedDate?: string;
  returnDate?: string;
  remarks?: string;
  mofaNumber?: string;
  challan?: { refs: Array<{ label: string; value: string }>; docs: string[] };
};

export type StampedReportBatch = {
  id: string;
  batchNo: string;
  centerName: string;
  country: string;
  submissionDate: string;
  items: StampedReportItem[];
};

type Mode = "candidate" | "group";
type StatusFilter = "ALL" | "STAMPED" | "REJECTED";

const isRejected = (item: StampedReportItem) => item.status === "RETURNED" || item.status === "REJECTED";
const isReported = (item: StampedReportItem) => item.status === "STAMPED" || isRejected(item);
const statusOf = (item: StampedReportItem) => (item.status === "STAMPED" ? "Stamped" : "Rejected");
const dateOf = (item: StampedReportItem) => (item.status === "STAMPED" ? item.stampedDate : item.returnDate);

const day = (value?: string) => (value ? value.slice(0, 10) : "—");
const th: React.CSSProperties = { padding: "8px 6px", textAlign: "left", fontSize: "9.5px", fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.2px", background: "#f8fafc", color: "#64748b", borderTop: "1px solid #e2e8f0", borderBottom: "1px solid #e2e8f0", whiteSpace: "nowrap" };
const td: React.CSSProperties = { padding: "8px 6px", fontSize: "11px", color: "#0f172a", borderBottom: "1px solid #e2e8f0", verticalAlign: "top", background: "#ffffff" };
const nowrap: React.CSSProperties = { whiteSpace: "nowrap" };

/** One reference per line, label muted and value bold, so each number is easy to find. */
function refLines(item: StampedReportItem) {
  if (item.challan?.refs?.length) {
    return item.challan.refs.map((r) => (
      <div key={r.label} style={{ lineHeight: 1.45, marginBottom: 2 }}>
        <span style={{ color: "#64748b" }}>{r.label}</span>
        <div style={{ fontWeight: 700, color: "#0f172a" }}>{r.value}</div>
      </div>
    ));
  }
  return item.mofaNumber ? (
    <div style={{ lineHeight: 1.45 }}><span style={{ color: "#64748b" }}>MOFA</span><div style={{ fontWeight: 700 }}>{item.mofaNumber}</div></div>
  ) : "—";
}

function refText(item: StampedReportItem) {
  if (item.challan?.refs?.length) return item.challan.refs.map((r) => `${r.label}: ${r.value}`).join(" · ");
  return item.mofaNumber ? `MOFA: ${item.mofaNumber}` : "—";
}

/** Printable report of every stamped visa, either one row per candidate or grouped by submission batch. */
export function StampedVisaReport({ batches, onClose }: { batches: StampedReportBatch[]; onClose: () => void }) {
  const brand = useBrand();
  const [mode, setMode] = useState<Mode>("candidate");
  const [country, setCountry] = useState("All");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL");
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const pageRef = useRef<HTMLDivElement>(null);

  const frameRef = useRef<HTMLIFrameElement>(null);

  const countries = useMemo(() => Array.from(new Set(batches.map((b) => b.country).filter(Boolean))), [batches]);
  const groups = useMemo(
    () =>
      batches
        .filter((b) => country === "All" || b.country === country)
        .map((b) => ({
          ...b,
          stamped: b.items.filter((i) => isReported(i) && (statusFilter === "ALL" || (statusFilter === "STAMPED" ? i.status === "STAMPED" : isRejected(i)))),
          reportable: b.items.filter(isReported).length,
        }))
        .filter((b) => b.stamped.length > 0),
    [batches, country, statusFilter],
  );
  const rows = useMemo(
    () =>
      groups
        .flatMap((b) => b.stamped.map((item) => ({ item, batch: b })))
        .sort((a, b) => (dateOf(a.item) || "").localeCompare(dateOf(b.item) || "")),
    [groups],
  );

  useEffect(() => {
    let cancelled = false;
    let url: string | null = null;
    setPdfUrl(null);
    setFailed(false);
    const timer = window.setTimeout(async () => {
      try {
        if (!pageRef.current) throw new Error("not ready");
        const blob = await htmlElementToPdfBlob(pageRef.current, "Visas Stamped Report");
        if (cancelled) return;
        url = URL.createObjectURL(blob);
        setPdfUrl(url);
      } catch {
        if (!cancelled) setFailed(true);
      }
    }, 120);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      if (url) URL.revokeObjectURL(url);
    };
  }, [mode, country, statusFilter, batches]);

  const print = () => {
    const frame = frameRef.current?.contentWindow;
    if (frame) { frame.focus(); frame.print(); } else if (pdfUrl) window.open(pdfUrl, "_blank");
  };

  const stampedCount = rows.filter((r) => r.item.status === "STAMPED").length;
  const rejectedCount = rows.length - stampedCount;
  const statusCell = (item: StampedReportItem) => (
    <td style={{ ...td, fontWeight: 700, color: item.status === "STAMPED" ? "#166534" : "#b91c1c" }}>
      {statusOf(item)}
      {isRejected(item) && item.remarks ? <div style={{ fontWeight: 400, color: "#64748b", fontSize: 10 }}>{item.remarks}</div> : null}
    </td>
  );

  const generated = new Date().toISOString().slice(0, 10);
  const control: React.CSSProperties = {
    height: 36, borderRadius: 10, border: "1px solid #cbd5e1", background: "#f8fafc", padding: "0 12px",
    fontSize: 13, fontWeight: 600, color: "#0f172a", outline: "none",
  };
  const segment = (value: Mode, label: string) => (
    <button
      type="button"
      onClick={() => setMode(value)}
      style={{
        height: 30, padding: "0 14px", borderRadius: 8, border: "none", cursor: "pointer", fontSize: 12.5, fontWeight: 700,
        background: mode === value ? "#ffffff" : "transparent",
        color: mode === value ? "#2563eb" : "#64748b",
        boxShadow: mode === value ? "0 1px 3px rgba(15,23,42,0.12)" : "none",
        transition: "all 0.15s ease",
      }}
    >
      {label}
    </button>
  );
  const chip = (text: string, bg: string, color: string) => (
    <span style={{ fontSize: 11.5, fontWeight: 700, padding: "3px 10px", borderRadius: 999, background: bg, color }}>{text}</span>
  );

  const reportContent = (
    <>
            {/* Agency header */}
            <div style={{ textAlign: "center", borderBottom: "2px solid #0f172a", paddingBottom: 14, marginBottom: 16 }}>
              <h1 style={{ margin: "0 0 4px", fontSize: 21, fontWeight: 900, textTransform: "uppercase", letterSpacing: 1 }}>{brand.companyName}</h1>
              <div style={{ marginTop: 8, display: "inline-block", background: "#0f172a", color: "#fff", padding: "4px 16px", borderRadius: 4, fontSize: 13, fontWeight: 800, textTransform: "uppercase" }}>
                Visa Status Report — {mode === "candidate" ? "Candidate-wise" : "Group-wise (Batch)"}
              </div>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, marginBottom: 14 }}>
              <div><b>Country:</b> {country === "All" ? "All Countries" : country}</div>
              <div><b>Stamped:</b> {stampedCount} · <b>Rejected:</b> {rejectedCount} · <b>Batches:</b> {groups.length}</div>
              <div><b>Report Date:</b> {generated}</div>
            </div>

            {mode === "candidate" ? (
              <table style={{ width: "100%", borderCollapse: "collapse", tableLayout: "fixed" }}>
                <colgroup>
                  <col style={{ width: 26 }} /><col style={{ width: 100 }} /><col style={{ width: 80 }} /><col style={{ width: 62 }} />
                  <col style={{ width: 78 }} /><col /><col style={{ width: 62 }} /><col style={{ width: 58 }} /><col style={{ width: 66 }} />
                </colgroup>
                <thead>
                  <tr>
                    <th style={th}>SL</th><th style={th}>Candidate</th><th style={th}>Passport</th><th style={th}>Country</th>
                    <th style={th}>Batch No</th><th style={th}>References</th><th style={th}>Visa No</th><th style={th}>Status</th><th style={th}>Date</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map(({ item, batch }, i) => (
                    <tr key={item.id}>
                      <td style={{ ...td, fontWeight: 700 }}>{i + 1}</td>
                      <td style={{ ...td, fontWeight: 700 }}>{item.candidateName}<div style={{ fontWeight: 400, color: "#64748b" }}>{item.profession || ""}</div></td>
                      <td style={{ ...td, fontFamily: "monospace", fontWeight: 700, ...nowrap }}>{item.passportNumber}</td>
                      <td style={td}>{batch.country}</td>
                      <td style={{ ...td, fontFamily: "monospace", fontSize: 9, wordBreak: "break-all" }}>{batch.batchNo}</td>
                      <td style={{ ...td, fontSize: 10 }}>{refLines(item)}</td>
                      <td style={td}>{item.visaNumber || "—"}</td>
                      {statusCell(item)}
                      <td style={{ ...td, ...nowrap }}>{day(dateOf(item))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              groups.map((batch) => (
                <div key={batch.id} style={{ marginBottom: 18, pageBreakInside: "avoid" }}>
                  <div style={{ background: "#f1f5f9", border: "1px solid #cbd5e1", padding: "7px 10px", display: "flex", justifyContent: "space-between", fontSize: 12 }}>
                    <span><b>Batch {batch.batchNo}</b> · {batch.country} · {batch.centerName}</span>
                    <span>Submitted {day(batch.submissionDate)} · <b>{batch.stamped.filter((i) => i.status === "STAMPED").length}</b> stamped · <b>{batch.stamped.filter(isRejected).length}</b> rejected · {batch.items.length} total</span>
                  </div>
                  <table style={{ width: "100%", borderCollapse: "collapse", tableLayout: "fixed" }}>
                    <colgroup>
                      <col style={{ width: 26 }} /><col style={{ width: 130 }} /><col style={{ width: 80 }} />
                      <col /><col style={{ width: 62 }} /><col style={{ width: 58 }} /><col style={{ width: 66 }} />
                    </colgroup>
                    <thead>
                      <tr>
                        <th style={th}>SL</th><th style={th}>Candidate</th><th style={th}>Passport</th>
                        <th style={th}>References</th><th style={th}>Visa No</th><th style={th}>Status</th><th style={th}>Date</th>
                      </tr>
                    </thead>
                    <tbody>
                      {batch.stamped.map((item, i) => (
                        <tr key={item.id}>
                          <td style={{ ...td, fontWeight: 700 }}>{i + 1}</td>
                          <td style={{ ...td, fontWeight: 700 }}>{item.candidateName}</td>
                          <td style={{ ...td, fontFamily: "monospace", fontWeight: 700, ...nowrap }}>{item.passportNumber}</td>
                          <td style={{ ...td, fontSize: 10 }}>{refLines(item)}</td>
                          <td style={td}>{item.visaNumber || "—"}</td>
                          {statusCell(item)}
                          <td style={{ ...td, ...nowrap }}>{day(dateOf(item))}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ))
            )}
    </>
  );

  return (
    <div style={{ position: "fixed", inset: 0, background: "rgba(15,23,42,0.6)", backdropFilter: "blur(6px)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1100, padding: 20 }}>
      <div style={{ background: "#fff", borderRadius: 24, width: "100%", maxWidth: 960, maxHeight: "92vh", display: "flex", flexDirection: "column", overflow: "hidden", boxShadow: "0 30px 70px rgba(15,23,42,0.35)" }}>
        {/* Header */}
        <div style={{ padding: "18px 24px 14px", background: "#f8fafc", borderBottom: "1px solid #e2e8f0" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 12, minWidth: 0 }}>
              <div style={{ width: 42, height: 42, borderRadius: 12, background: "#eaf2ff", color: "#2563eb", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                <FileText size={21} />
              </div>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 18, fontWeight: 800, color: "#0f172a", lineHeight: 1.2 }}>Visa Status Report</div>
                <div style={{ display: "flex", gap: 6, marginTop: 5, flexWrap: "wrap" }}>
                  {chip(`${stampedCount} Stamped`, "#e5f8eb", "#166534")}
                  {chip(`${rejectedCount} Rejected`, rejectedCount ? "#fee2e2" : "#f1f5f9", rejectedCount ? "#b91c1c" : "#64748b")}
                  {chip(`${groups.length} Batch${groups.length === 1 ? "" : "es"}`, "#eef2ff", "#3730a3")}
                </div>
              </div>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 10, flexShrink: 0 }}>
              {pdfUrl && (
                <a href={pdfUrl} download={`Visa-Status-${mode}-report.pdf`} style={{ height: 38, padding: "0 16px", borderRadius: 10, background: "#eef2ff", border: "1px solid #c7d2fe", color: "#3730a3", fontSize: 13, fontWeight: 700, display: "inline-flex", alignItems: "center", gap: 6, textDecoration: "none" }}>
                  <Download size={15} /> Download PDF
                </a>
              )}
              <button
                type="button"
                onClick={print}
                disabled={!pdfUrl}
                style={{ height: 38, padding: "0 18px", borderRadius: 10, background: "#2563eb", color: "#fff", border: "none", fontSize: 13, fontWeight: 700, display: "inline-flex", alignItems: "center", gap: 7, cursor: pdfUrl ? "pointer" : "default", opacity: pdfUrl ? 1 : 0.55, boxShadow: "0 4px 12px rgba(37,99,235,0.28)" }}
              >
                <Printer size={15} /> Print Report
              </button>
              <button type="button" onClick={onClose} aria-label="Close" style={{ width: 36, height: 36, borderRadius: 999, border: "none", background: "#e8eaef", color: "#475569", cursor: "pointer", display: "inline-flex", alignItems: "center", justifyContent: "center" }}>
                <X size={17} />
              </button>
            </div>
          </div>

          {/* Filters */}
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 14, flexWrap: "wrap" }}>
            <div style={{ display: "inline-flex", gap: 2, padding: 3, borderRadius: 11, background: "#e8eaef" }}>
              {segment("candidate", "Candidate-wise")}
              {segment("group", "Group-wise (Batch)")}
            </div>
            <select aria-label="Country" value={country} onChange={(e) => setCountry(e.target.value)} style={control}>
              <option value="All">All Countries</option>
              {countries.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            <select aria-label="Visa status" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as StatusFilter)} style={control}>
              <option value="ALL">Stamped + Rejected</option>
              <option value="STAMPED">Stamped only</option>
              <option value="REJECTED">Rejected only</option>
            </select>
          </div>
        </div>

        {/* Themed viewer (pdf.js): identical in every browser */}
        <div style={{ flex: 1, minHeight: "66vh", display: "flex", flexDirection: "column", background: "#eef0f4" }}>
          {rows.length === 0 ? (
            <div style={{ color: "#475569", fontSize: 14, fontWeight: 600, textAlign: "center", paddingTop: 60 }}>No stamped or rejected visas to report yet.</div>
          ) : pdfUrl ? (
            <PdfViewer src={pdfUrl} style={{ flex: 1, minHeight: "66vh" }} />
          ) : failed ? (
            <div style={{ color: "#b91c1c", fontSize: 14, fontWeight: 600, textAlign: "center", paddingTop: 60 }}>Could not prepare the PDF. Close and try again.</div>
          ) : (
            <div style={{ color: "#475569", fontSize: 14, fontWeight: 600, textAlign: "center", paddingTop: 60 }}>Preparing PDF…</div>
          )}
        </div>
        {/* Hidden copy of the PDF, only so Print can open the browser's print dialog */}
        {pdfUrl && <iframe ref={frameRef} title="Visa Status Report PDF" src={pdfUrl} style={{ position: "fixed", width: 1, height: 1, left: -10, top: -10, border: 0, opacity: 0, pointerEvents: "none" }} />}

        {createPortal(
          <div
            ref={pageRef}
            style={{ position: "fixed", left: 0, top: 0, zIndex: -1, width: 794, padding: "40px 44px", background: "#fff", color: "#0f172a", fontFamily: "Arial, sans-serif", pointerEvents: "none" }}
          >
            {reportContent}
          </div>,
          document.body,
        )}
      </div>
    </div>
  );
}
