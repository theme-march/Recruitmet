"use client";

import { formatMoney, roundMoney, moneyInWords } from "@/lib/payment-calculations";
import { CheckCircle2, FileText, Mail, Printer, Send, ShieldCheck, X } from "lucide-react";
import { toast } from "sonner";
import { useEffect, useState, useRef } from "react";
import { createPortal } from "react-dom";
import { useQuery } from "@tanstack/react-query";
import { htmlElementToPdfBlob } from "@/lib/html-to-pdf";
import { DEFAULT_INVOICE_SETTINGS, invoiceSettingsQueryOptions, type InvoiceSettings } from "@/lib/invoice-settings";
import { settingsQueryOptions } from "@/lib/queries/settings";
import { useBrand } from "@/components/layout/brand-provider";

export type ReceiptItem = {
  sl?: number;
  date: string;
  type: string;
  method?: string;
  reference?: string;
  amount: number;
  notes?: string;
  collector?: string;
  receivingAccount?: string;
};

export type ReceiptData = {
  sourcePaymentId?: string;
  refundedAmount?: number;
  grossPaid?: number;
  receiptNo: string;
  date: string;
  candidateName: string;
  candidateNo?: string;
  fileNo: string;
  passportNo?: string;
  phone?: string;
  country: string;
  profession?: string;
  agent?: string;
  company?: string;
  currentStage?: string;
  paymentType: string;
  paymentMethod: string;
  referenceNo?: string;
  amount: number;
  totalPackage?: number;
  grossPackage?: number;
  discount?: number;
  previouslyPaid?: number;
  totalPaid?: number;
  officerName?: string;
  collectorName?: string;
  collectorRole?: string;
  collectorEmail?: string;
  collectorBranch?: string;
  receivingAccount?: string;
  notes?: string;
  isMasterReceipt?: boolean;
  items?: ReceiptItem[];
  dob?: string;
};

export function cleanPaymentType(rawType?: string): string {
  if (!rawType || !rawType.trim()) return "Candidate Deposit";
  const trimmed = rawType.trim();
  const upper = trimmed.toUpperCase();

  // Expand internal technical short codes ONLY:
  if (upper === "MAD") return "Final Settlement & BMET Clearance Deposit";
  if (upper === "DEP") return "Candidate Deposit";

  // If user entered all lowercase (e.g. "visa apply fee"), capitalize first letter of each word: "Visa Apply Fee"
  if (trimmed === trimmed.toLowerCase()) {
    return trimmed.replace(/\b[a-z]/g, (char) => char.toUpperCase());
  }

  // Preserve the exact payment title/purpose entered by user
  return trimmed;
}

const numberToWords = moneyInWords;

export function MoneyReceiptModal({
  receipt,
  receipts,
  initialIndex,
  invoiceSettings: invoiceOverride,
  inline = false,
  onClose,
}: {
  receipt?: ReceiptData;
  receipts?: ReceiptData[];
  initialIndex?: number;
  invoiceSettings?: InvoiceSettings;
  /** Render only the A4 PDF viewer in place (no modal) — used by the invoice design preview. */
  inline?: boolean;
  onClose: () => void;
}) {
  const [mounted, setMounted] = useState(false);

  const receiptsList = receipts && receipts.length > 0 ? receipts : receipt ? [receipt] : [];
  const [currentIndex, setCurrentIndex] = useState(() => {
    if (initialIndex !== undefined && initialIndex >= 0 && initialIndex < receiptsList.length) {
      return initialIndex;
    }
    return 0;
  });

  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const modalOverlayRef = useRef<HTMLDivElement>(null);
  const modalContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setMounted(true);
    if (inline) return;
    document.body.classList.add("printing-money-receipt");

    const resetScrollForPrint = () => {
      if (scrollContainerRef.current) {
        scrollContainerRef.current.scrollTop = 0;
      }
      if (modalContainerRef.current) {
        modalContainerRef.current.scrollTop = 0;
      }
      if (modalOverlayRef.current) {
        modalOverlayRef.current.scrollTop = 0;
      }
      window.scrollTo(0, 0);
    };

    window.addEventListener("beforeprint", resetScrollForPrint);

    return () => {
      document.body.classList.remove("printing-money-receipt");
      window.removeEventListener("beforeprint", resetScrollForPrint);
    };
  }, [inline]);

  const pdfFrameRef = useRef<HTMLIFrameElement>(null);
  const sourceRef = useRef<HTMLDivElement>(null);
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [pdfError, setPdfError] = useState(false);
  const pdfWrapRef = useRef<HTMLDivElement>(null);
  // On phones the viewer is laid out at a tablet width (full toolbar, large page) and shrunk to fit the screen.
  const VIEWER_WIDTH = 700;
  const [frameScale, setFrameScale] = useState(1);
  useEffect(() => {
    const update = () => {
      const width = pdfWrapRef.current?.clientWidth || window.innerWidth;
      setFrameScale(width < VIEWER_WIDTH ? Math.max(0.3, width / VIEWER_WIDTH) : 1);
    };
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, [pdfUrl]);
  const [emailOpen, setEmailOpen] = useState(false);
  const [emailSending, setEmailSending] = useState(false);
  const [emailForm, setEmailForm] = useState({ to: "", subject: "", text: "" });

  const handlePrint = () => {
    const frame = pdfFrameRef.current?.contentWindow;
    if (frame) {
      frame.focus();
      frame.print();
    } else if (pdfUrl) {
      window.open(pdfUrl, "_blank", "noopener,noreferrer");
    }
  };

  const sendByEmail = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!pdfUrl || emailSending || !active) return;
    setEmailSending(true);
    try {
      const blob = await (await fetch(pdfUrl)).blob();
      const data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
        reader.onerror = () => reject(new Error("Could not read the PDF."));
        reader.readAsDataURL(blob);
      });
      const to = emailForm.to.split(/[,\s;]+/).filter(Boolean);
      const response = await fetch("/api/email/send", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ to, subject: emailForm.subject, text: emailForm.text, attachment: { filename: `${active.isMasterReceipt ? "Statement" : "Receipt"}-${active.receiptNo}.pdf`.replace(/[^\w .#()\-]/g, "_"), data } }),
      });
      const json = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(json.error?.message || "Could not send the email.");
      toast.success(`Invoice emailed to ${to.join(", ")}`);
      setEmailOpen(false);
    } catch (error) { toast.error(error instanceof Error ? error.message : "Could not send the email."); }
    finally { setEmailSending(false); }
  };
  const openEmail = () => {
    if (!active) return;
    setEmailForm({ to: "", subject: `${active.isMasterReceipt ? "Payment statement" : "Invoice"} ${active.receiptNo} - ${active.candidateName}`, text: `Hello,\n\nPlease find attached the ${active.isMasterReceipt ? "payment statement" : "invoice"} ${active.receiptNo} for ${active.candidateName} (File ${active.fileNo}).\n\nRegards` });
    setEmailOpen(open => !open);
  };

  const invoiceQuery = useQuery({ ...invoiceSettingsQueryOptions, enabled: !invoiceOverride });
  const invoice = invoiceOverride ?? invoiceQuery.data ?? DEFAULT_INVOICE_SETTINGS;
  const general = useBrand();
  const settingsPending = useQuery(settingsQueryOptions).isPending;
  const settings = {
    ...general,
    companyName: invoice.companyName || general.companyName,
    companyAddress: invoice.companyAddress || general.companyAddress,
    companyEmail: invoice.companyEmail || general.companyEmail,
    companyPhone: invoice.companyPhone || general.companyPhone,
    logoUrl: invoice.logoUrl || general.logoUrl,
    primaryColor: invoice.accentColor,
  };
  const registrationLine = invoice.registrationLine || (general.rlNumber ? `Govt. Approved ${general.rlNumber} · BMET Reg.` : "");
  const templateKey = JSON.stringify({ invoice, general });

  const active = receiptsList[currentIndex] || receipt;

  // The receipt is rendered as a real A4 PDF and shown in the browser's PDF viewer (same as scanned documents).
  const activeKey = active ? JSON.stringify(active) : "";
  useEffect(() => {
    if (!mounted || !activeKey || settingsPending || (!invoiceOverride && (invoiceQuery.isPending || invoiceQuery.isError))) return;
    let cancelled = false;
    let objectUrl: string | null = null;
    setPdfUrl(null);
    setPdfError(false);
    const timer = window.setTimeout(async () => {
      try {
        const node = sourceRef.current;
        if (!node) throw new Error("Receipt is not ready");
        const blob = await htmlElementToPdfBlob(node, `Money Receipt ${active?.receiptNo || ""}`);
        if (cancelled) return;
        objectUrl = URL.createObjectURL(blob);
        setPdfUrl(objectUrl);
      } catch {
        if (!cancelled) setPdfError(true);
      }
    }, 150);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [mounted, activeKey, templateKey, settingsPending, invoiceQuery.isPending, invoiceQuery.isError, invoiceOverride]);

  if (!active) return null;

  const totalPackage = active.totalPackage || 0;
  const hasDiscount = Boolean(active.discount && active.discount > 0);
  const grossPackage = active.grossPackage || (hasDiscount ? totalPackage + (active.discount || 0) : totalPackage);

  const isMaster = Boolean(active.isMasterReceipt);

  const refundedAmount = Math.max(0, active.refundedAmount ?? 0);
  const previouslyPaid = active.previouslyPaid ?? Math.max(0, roundMoney((active.totalPaid ?? active.amount) - active.amount + refundedAmount));
  const totalPaidAtThisReceipt = active.totalPaid ?? roundMoney(previouslyPaid + active.amount - refundedAmount);
  const balanceRemaining = roundMoney(Math.max(0, totalPackage - totalPaidAtThisReceipt));
  const advanceAmount = roundMoney(Math.max(0, totalPaidAtThisReceipt - totalPackage));

  const resolvedCollectorName = active.collectorName || active.officerName || "Not recorded";
  const resolvedCollectorRole = active.collectorRole || "Office representative";
  const resolvedCollectorEmail = active.collectorEmail || "";
  const resolvedBranch = active.collectorBranch || "Not recorded";
  const resolvedAccount = active.receivingAccount || (
    active.paymentMethod === "Bank Transfer / Deposit"
      ? `${settings.companyName || settings.softwareName} Corporate Bank Account`
      : active.paymentMethod === "bKash / Nagad / MFS"
      ? `${settings.companyName || settings.softwareName} Merchant MFS (bKash/Nagad)`
      : active.paymentMethod === "Bank Cheque"
      ? "Company Clearing Account (Cheque)"
      : `${resolvedBranch} · Cash Drawer`
  );

  const sourcePortal = !mounted || typeof document === "undefined" ? null :
        createPortal(
          <div
            ref={sourceRef}
            className="receipt-pdf-source"
            style={{ position: "fixed", left: 0, top: 0, zIndex: -1, width: "794px", padding: "28px 32px", background: "#ffffff", pointerEvents: "none" }}
          >
          {/* Printable Paper - Minimalist Design matching user invoice reference */}
          <div
            className="money-receipt-paper printable-area"
            id="printable-receipt"
            style={{
              padding: invoice.layout === "minimal" ? "12px 0" : "24px 28px",
              background: "#ffffff",
              color: "#0f172a",
              fontFamily: invoice.fontFamily === "serif" ? "Georgia, Times New Roman, serif" : "system-ui, -apple-system, sans-serif",
              borderTop: invoice.layout === "branded" ? `6px solid ${invoice.accentColor}` : undefined,
            }}
          >
            {/* Minimal header: document title + number/date on the left, company on the right */}
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "24px" }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: "20px", fontWeight: 700, color: invoice.accentColor, letterSpacing: "-0.3px" }}>{isMaster ? "Payment Statement" : invoice.title}</div>
                <div style={{ fontSize: "13px", fontWeight: 700, color: "#0f172a", marginTop: "10px" }}>{isMaster ? "Statement No" : "Receipt No"}: #{active.receiptNo}</div>
                <div style={{ fontSize: "12px", color: "#475569", marginTop: "2px" }}>Date: {active.date}</div>
              </div>
              <div style={{ textAlign: "right", display: "flex", flexDirection: "column", alignItems: "flex-end", maxWidth: "55%" }}>
                {invoice.showLogo && (
                  <img src={settings.logoUrl || "/logo.png"} alt={settings.softwareName || "Company logo"} style={{ objectFit: "contain", maxHeight: "40px", maxWidth: "140px", marginBottom: "6px" }} />
                )}
                <div style={{ fontSize: "13px", fontWeight: 700, color: "#0f172a" }}>{settings.companyName}</div>
                {invoice.showRegistration && registrationLine && <div style={{ fontSize: "11px", color: "#475569", marginTop: "2px" }}>{registrationLine}</div>}
                {settings.companyAddress && <div style={{ fontSize: "11px", color: "#64748b", marginTop: "2px" }}>{settings.companyAddress}</div>}
                {(settings.companyEmail || settings.companyPhone) && <div style={{ fontSize: "11px", color: "#64748b" }}>{[settings.companyEmail, settings.companyPhone].filter(Boolean).join(" · ")}</div>}
              </div>
            </div>

            {/* Subtle Divider Line */}
            <div
              style={{
                height: "1px",
                background: invoice.layout === "branded" ? invoice.accentColor : "#e2e8f0",
                margin: "22px 0 18px 0",
              }}
            />

            {/* Candidate details: compact label/value rows, empty fields are skipped */}
            <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: "5px 32px", marginBottom: "20px", fontSize: "12px" }}>
              {([
                ["Candidate", active.candidateName],
                ["Candidate ID", active.candidateNo],
                ["Passport No", active.passportNo],
                ["File No", active.fileNo],
                ["Country", active.country],
                ["Profession", active.profession],
                ["Date of Birth", active.dob],
                ["Agent", active.agent],
              ] as const).filter(([, value]) => value && value !== "—").map(([label, value]) => (
                <div key={label} style={{ display: "flex", gap: "8px", borderBottom: "1px solid #f1f5f9", padding: "4px 0" }}>
                  <span style={{ width: "92px", flexShrink: 0, color: "#64748b" }}>{label}</span>
                  <span style={{ fontWeight: 600, color: "#0f172a", overflowWrap: "anywhere" }}>{value}</span>
                </div>
              ))}
            </div>

            {/* Items table: description, received by, amount */}
            <table style={{ width: "100%", borderCollapse: "collapse", marginBottom: "12px" }}>
              <thead>
                <tr style={{ borderBottom: "1px solid #e2e8f0", textAlign: "left" }}>
                  <th style={{ padding: "8px 10px", fontSize: "11px", fontWeight: 600, color: "#64748b" }}>Description</th>
                  <th style={{ padding: "8px 10px", fontSize: "11px", fontWeight: 600, color: "#64748b" }}>{isMaster ? "Date / Received by" : "Received by"}</th>
                  <th style={{ padding: "8px 10px", textAlign: "right", fontSize: "11px", fontWeight: 600, color: "#64748b", width: "130px" }}>Amount (BDT)</th>
                </tr>
              </thead>
              <tbody>
                {(isMaster && active.items && active.items.length > 0
                  ? active.items.map((item) => ({
                      title: cleanPaymentType(item.type),
                      detail: [item.method || "Cash at Office", item.receivingAccount, item.reference].filter(Boolean).join(" · "),
                      notes: item.notes,
                      date: item.date,
                      by: item.collector || resolvedCollectorName,
                      amount: item.amount,
                    }))
                  : [{
                      title: cleanPaymentType(active.paymentType),
                      detail: [active.paymentMethod, resolvedAccount, active.referenceNo].filter(Boolean).join(" · "),
                      notes: active.notes,
                      date: "",
                      by: resolvedCollectorName,
                      amount: active.amount,
                    }]
                ).map((row, idx) => (
                  <tr key={idx} style={{ borderBottom: "1px solid #f1f5f9" }}>
                    <td style={{ padding: "10px", verticalAlign: "top" }}>
                      <div style={{ fontWeight: 600, color: "#0f172a", fontSize: "13px" }}>{row.title}</div>
                      <div style={{ fontSize: "11px", color: "#64748b", marginTop: "2px", overflowWrap: "anywhere" }}>{row.detail}</div>
                      {row.notes && <div style={{ fontSize: "11px", color: "#64748b", marginTop: "2px" }}>{row.notes}</div>}
                    </td>
                    <td style={{ padding: "10px", verticalAlign: "top" }}>
                      {row.date && <div style={{ fontSize: "11px", color: "#64748b" }}>{row.date}</div>}
                      <div style={{ fontSize: "12px", color: "#0f172a" }}>{row.by}</div>
                    </td>
                    <td style={{ padding: "10px", verticalAlign: "top", textAlign: "right", fontWeight: 700, color: "#0f172a", fontSize: "13px" }}>৳ {formatMoney(row.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            {/* Totals, right aligned */}
            <div
              style={{
                display: "flex",
                justifyContent: "flex-end",
                padding: "10px 4px 14px 4px",
                borderBottom: "1px solid #e2e8f0",
              }}
            >
              {/* Right Column: Financial Totals Table */}
              <div style={{ width: "320px", maxWidth: "100%" }}>
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    fontSize: "12px",
                    color: "#475569",
                    padding: "3px 0",
                  }}
                >
                  <span>Total Contract Package:</span>
                  <span style={{ fontWeight: 600, color: "#0f172a" }}>
                    ৳ {formatMoney(totalPackage)}
                  </span>
                </div>

                {!isMaster && (
                  <>
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        fontSize: "12px",
                        color: "#475569",
                        padding: "3px 0",
                      }}
                    >
                      <span>Previously Paid:</span>
                      <span style={{ fontWeight: 600, color: "#0f172a" }}>
                        ৳ {formatMoney(previouslyPaid)}
                      </span>
                    </div>

                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        fontSize: "12px",
                        color: "#475569",
                        padding: "3px 0",
                      }}
                    >
                      <span>This Voucher Deposit:</span>
                      <span style={{ fontWeight: 600, color: "#059669" }}>
                        ৳ {formatMoney(active.amount)}
                      </span>
                    </div>
                  </>
                )}

                {refundedAmount > 0 && <div style={{ display: "flex", justifyContent: "space-between", fontSize: "12px", color: "#dc2626", padding: "3px 0" }}><span>Completed refunds{isMaster ? " (included above)" : " deducted"}:</span><span>৳ {formatMoney(refundedAmount)}</span></div>}
                <div style={{ height: "1px", background: "#e2e8f0", margin: "6px 0" }} />

                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    fontSize: "14px",
                    padding: "4px 0",
                  }}
                >
                  <span style={{ fontWeight: 700, color: "#0f172a" }}>
                    {isMaster ? "Net Amount Received:" : "Net Paid Through This Receipt:"}
                  </span>
                  <span style={{ fontWeight: 700, color: "#0f172a" }}>
                    ৳ {formatMoney(totalPaidAtThisReceipt)}
                  </span>
                </div>

                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    fontSize: "12px",
                    padding: "3px 0",
                  }}
                >
                  <span style={{ color: "#475569" }}>Remaining Balance Due:</span>
                  {balanceRemaining > 0 ? (
                    <span style={{ fontWeight: 700, color: "#dc2626" }}>
                      ৳ {formatMoney(balanceRemaining)}
                    </span>
                  ) : advanceAmount > 0 ? (
                    <span style={{ fontWeight: 700, color: "#2563eb" }}>
                      +৳ {formatMoney(advanceAmount)} (Advance)
                    </span>
                  ) : (
                    <span style={{ fontWeight: 700, color: "#059669" }}>
                      ৳ 0.00 (Fully Settled)
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* In Words Section */}
            <div
              style={{
                padding: "12px 4px 6px 4px",
                fontSize: "11.5px",
                color: "#475569",
              }}
            >
              <span style={{ fontWeight: 700, color: "#0f172a", marginRight: "6px" }}>
                In Words:
              </span>
              <span>
                {numberToWords(isMaster ? totalPaidAtThisReceipt : active.amount)}
              </span>
            </div>

            {/* Note Section */}
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: "8px",
                marginTop: "14px",
                ...(invoice.footerNote ? {} : { display: "none" }),
                whiteSpace: "pre-wrap",
                overflowWrap: "anywhere",
                padding: "8px 12px",
                background: "#f8fafc",
                borderRadius: "6px",
                border: "1px solid #f1f5f9",
              }}
            >
              <FileText size={15} style={{ color: "#64748b", flexShrink: 0 }} />
              <div style={{ fontSize: "11px", color: "#64748b" }}>
                <b style={{ color: "#0f172a", marginRight: "4px" }}>Note:</b>
                {invoice.footerNote}
              </div>
            </div>

            {invoice.terms && <div style={{ marginTop: "18px", fontSize: "11px", lineHeight: 1.6, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}><b>Terms & conditions</b><br />{invoice.terms}</div>}
            {/* Official Signatures */}
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "flex-start",
                marginTop: "40px",
                ...(invoice.showSignatures ? {} : { display: "none" }),
                padding: "0 10px",
              }}
            >
              <div style={{ textAlign: "center", width: "260px" }}>
                <div style={{ width: "100%", borderTop: "1px solid #94a3b8", marginBottom: "6px" }} />
                <span style={{ fontSize: "11px", fontWeight: 700, color: "#334155", display: "block" }}>
                  {invoice.depositorLabel}
                </span>
                <small style={{ fontSize: "10px", color: "#64748b" }}>{active.candidateName}</small>
              </div>

              <div style={{ textAlign: "center", width: "260px" }}>
                <div style={{ width: "100%", borderTop: "1px solid #94a3b8", marginBottom: "6px" }} />
                <span style={{ fontSize: "11px", fontWeight: 700, color: "#334155", display: "block" }}>
                  {invoice.authorizedLabel}
                </span>
                <div style={{ fontSize: "12px", fontWeight: 800, color: "#0f172a", marginTop: "2px" }}>
                  {resolvedCollectorName}
                </div>
                <small style={{ fontSize: "10px", color: "#64748b" }}>
                  {resolvedCollectorRole}{resolvedCollectorEmail ? ` (${resolvedCollectorEmail})` : ""} · {resolvedBranch}{settings.rlNumber ? ` · ${settings.rlNumber}` : ""}
                </small>
              </div>
            </div>
          </div>
          </div>,
          document.body,
        );

  if (inline) {
    return (
      <div style={{ background: "#e2e8f0", borderRadius: "10px", overflow: "hidden", minHeight: "560px", display: "flex", alignItems: "center", justifyContent: "center" }}>
        {pdfUrl ? (
          <iframe title="Invoice design preview" src={`${pdfUrl}#view=FitH&toolbar=0`} style={{ width: "100%", height: "640px", border: 0, background: "#ffffff" }} />
        ) : pdfError ? (
          <div role="alert" style={{ color: "#b91c1c", fontSize: "13px", fontWeight: 600, padding: "16px" }}>Could not render the preview.</div>
        ) : (
          <div role="status" style={{ color: "#475569", fontSize: "13px", fontWeight: 600 }}>Preparing preview…</div>
        )}
        {sourcePortal}
      </div>
    );
  }

  const modalContent = (
    <div
      ref={modalOverlayRef}
      role="dialog"
      aria-modal="true"
      aria-label="Official Money Receipt"
      className="receipt-modal-overlay master-modal-overlay"
      onClick={onClose}
    >
      <style>{`
        @media print {
          @page {
            size: A4 portrait;
            margin: 8mm 10mm;
          }
          html, body {
            overflow: visible !important;
            height: auto !important;
            min-height: 0 !important;
            background: #ffffff !important;
          }
          .receipt-modal-overlay,
          .receipt-modal-container,
          .portal-scroll {
            position: static !important;
            display: block !important;
            overflow: visible !important;
            overflow-y: visible !important;
            overflow-x: visible !important;
            height: auto !important;
            min-height: 0 !important;
            max-height: none !important;
            padding: 0 !important;
            margin: 0 !important;
            background: transparent !important;
            box-shadow: none !important;
            border: none !important;
          }
          .money-receipt-paper {
            padding: 0 !important;
            margin: 0 auto !important;
            width: 100% !important;
            max-width: 100% !important;
            background: #ffffff !important;
            page-break-inside: avoid !important;
            break-inside: avoid !important;
          }
          .no-print {
            display: none !important;
          }
        }
      `}</style>
      <div
        ref={modalContainerRef}
        className="receipt-modal-container master-modal-card"
        onClick={(e) => e.stopPropagation()}
        style={{
          display: "flex",
          flexDirection: "column",
          maxHeight: "calc(100dvh - 32px)",
          maxWidth: "880px",
          width: "100%",
          overflow: "hidden",
          borderRadius: "16px",
          background: "#ffffff",
          boxShadow: "0 25px 60px rgba(0, 0, 0, 0.28)",
          position: "relative",
          padding: 0,
        }}
      >
        {/* Sticky Action Bar (Hidden when printing) */}
        <div
          className="receipt-modal-actions no-print"
          style={{
            position: "sticky",
            top: 0,
            zIndex: 40,
            background: "#ffffff",
            borderBottom: "1px solid #e2e8f0",
            padding: "12px 20px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "12px",
            flexWrap: "wrap",
            boxShadow: "0 2px 6px rgba(0, 0, 0, 0.04)",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "10px", minWidth: 0 }}>
            <div
              style={{
                width: "36px",
                height: "36px",
                borderRadius: "8px",
                background: "#ecfdf5",
                border: "1px solid #a7f3d0",
                display: "grid",
                placeItems: "center",
                color: "#059669",
                flexShrink: 0,
              }}
            >
              <ShieldCheck size={20} />
            </div>
            <div style={{ minWidth: 0 }}>
              <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                <span style={{ fontSize: "14px", fontWeight: 700, color: "#0f172a" }}>
                  {isMaster ? "Master Money Receipt / Statement" : "Official Money Receipt Voucher"}
                </span>
                <span
                  style={{
                    fontSize: "11px",
                    fontWeight: 700,
                    color: isMaster ? "#059669" : "#007aff",
                    background: isMaster ? "#ecfdf5" : "#eff6ff",
                    border: `1px solid ${isMaster ? "#a7f3d0" : "#bfdbfe"}`,
                    padding: "2px 8px",
                    borderRadius: "9999px",
                  }}
                >
                  {isMaster ? "MASTER STATEMENT" : active.receiptNo}
                </span>
              </div>
              <span style={{ fontSize: "11.5px", color: "#64748b" }}>
                {active.candidateName} · {active.fileNo} · {active.country}
              </span>
            </div>
          </div>

          {/* Multiple Voucher / Master Switcher Tabs */}
          {receiptsList.length > 1 && (
            <div
              className="portal-scroll"
              style={{
                display: "flex",
                gap: "4px",
                background: "#f1f5f9",
                padding: "3px",
                borderRadius: "8px",
                overflowX: "auto",
                maxWidth: "100%",
              }}
            >
              {receiptsList.map((r, idx) => {
                const isItemMaster = Boolean(r.isMasterReceipt);
                const label = isItemMaster
                  ? "Master Statement"
                  : `Voucher #${r.receiptNo ? r.receiptNo.slice(-6) : idx + 1} (৳${r.amount.toLocaleString()})`;

                return (
                  <button
                    key={r.receiptNo + idx}
                    type="button"
                    onClick={() => setCurrentIndex(idx)}
                    style={{
                      border: "none",
                      background: currentIndex === idx ? (isItemMaster ? "#059669" : "#007aff") : "transparent",
                      color: currentIndex === idx ? "#ffffff" : "#475569",
                      fontWeight: currentIndex === idx ? 700 : 500,
                      fontSize: "12px",
                      padding: "5px 12px",
                      borderRadius: "6px",
                      cursor: "pointer",
                      transition: "all 0.15s ease",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {isItemMaster ? "📑 " : ""}
                    {label}
                  </button>
                );
              })}
            </div>
          )}

          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            <button
              type="button"
              onClick={handlePrint}
              className="portal-print-btn portal-print-btn-blue"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "6px",
                padding: "7px 14px",
                borderRadius: "8px",
                fontSize: "12.5px",
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              <Printer size={14} /> Print
            </button>
            {pdfUrl && (
              <a
                href={pdfUrl}
                download={`${isMaster ? "Statement" : "Receipt"}-${active.receiptNo}.pdf`}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "6px",
                  padding: "7px 14px",
                  borderRadius: "8px",
                  fontSize: "12.5px",
                  fontWeight: 600,
                  textDecoration: "none",
                  background: "#eef2ff",
                  color: "#4338ca",
                  border: "1px solid #c7d2fe",
                }}
              >
                Download PDF
              </a>
            )}
            {!inline && (
              <button type="button" onClick={openEmail} disabled={!pdfUrl} className="portal-print-btn portal-print-btn-blue" style={{ display: "inline-flex", alignItems: "center", gap: "6px", padding: "7px 14px", borderRadius: "8px", fontSize: "12.5px", fontWeight: 600, cursor: pdfUrl ? "pointer" : "not-allowed" }}>
                <Mail size={14} /> Email
              </button>
            )}
            <button
              type="button"
              aria-label="Close dialog"
              onClick={onClose}
              style={{
                background: "#f1f5f9",
                border: "1px solid #e2e8f0",
                color: "#475569",
                cursor: "pointer",
                padding: "6px 8px",
                borderRadius: "8px",
                display: "grid",
                placeItems: "center",
              }}
            >
              <X size={17} />
            </button>
          </div>
        </div>

        {emailOpen && (
          <form onSubmit={sendByEmail} className="no-print" style={{ display: "grid", gap: "8px", padding: "12px 20px", background: "#f8fafc", borderBottom: "1px solid #e2e8f0" }}>
            <div style={{ fontSize: "12px", fontWeight: 700, color: "#0f172a" }}>Email this invoice (PDF attached) from your own email account</div>
            <input required type="text" value={emailForm.to} placeholder="recipient@example.com (comma separated for more)" onChange={e => setEmailForm(f => ({ ...f, to: e.target.value }))} style={{ padding: "8px 10px", border: "1px solid #e2e8f0", borderRadius: "8px", font: "inherit", fontSize: "13px" }} />
            <input required maxLength={200} value={emailForm.subject} placeholder="Subject" onChange={e => setEmailForm(f => ({ ...f, subject: e.target.value }))} style={{ padding: "8px 10px", border: "1px solid #e2e8f0", borderRadius: "8px", font: "inherit", fontSize: "13px" }} />
            <textarea required rows={4} maxLength={20000} value={emailForm.text} onChange={e => setEmailForm(f => ({ ...f, text: e.target.value }))} style={{ padding: "8px 10px", border: "1px solid #e2e8f0", borderRadius: "8px", font: "inherit", fontSize: "13px", resize: "vertical" }} />
            <div style={{ display: "flex", gap: "8px", justifyContent: "flex-end" }}>
              <button type="button" onClick={() => setEmailOpen(false)} className="portal-toolbar-btn" style={{ padding: "6px 14px", fontSize: "12px" }}>Cancel</button>
              <button type="submit" disabled={!pdfUrl || emailSending} className="portal-print-btn portal-print-btn-blue" style={{ display: "inline-flex", alignItems: "center", gap: "6px", padding: "6px 14px", borderRadius: "8px", fontSize: "12px", fontWeight: 600 }}><Send size={13} /> {emailSending ? "Sending…" : "Send email"}</button>
            </div>
          </form>
        )}

        {/* PDF view of the receipt */}
        <div
          ref={pdfWrapRef}
          className="no-print"
          style={{ flex: 1, minHeight: "62vh", background: "#e2e8f0", display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden", position: "relative" }}
        >
          {pdfUrl ? (
            <iframe
              ref={pdfFrameRef}
              title="Money receipt PDF"
              src={`${pdfUrl}#view=FitH&navpanes=0`}
              style={frameScale < 1
                ? { position: "absolute", left: 0, top: 0, width: `${VIEWER_WIDTH}px`, maxWidth: "none", height: `${100 / frameScale}%`, transform: `scale(${frameScale})`, transformOrigin: "top left", border: 0, background: "#ffffff" }
                : { width: "100%", height: "100%", minHeight: "62vh", border: 0, background: "#ffffff" }}
            />
          ) : !invoiceOverride && invoiceQuery.isError ? (
            <div role="alert" style={{ padding: "20px", color: "#b91c1c", fontSize: "13px" }}>Could not load the invoice design. <button type="button" data-action-ui="secondary" onClick={() => invoiceQuery.refetch()}>Retry</button></div>
          ) : pdfError ? (
            <div style={{ color: "#b91c1c", fontSize: "13px", fontWeight: 600 }}>Could not prepare the PDF. Close and open the receipt again.</div>
          ) : (
            <div style={{ color: "#475569", fontSize: "13px", fontWeight: 600 }}>Preparing PDF…</div>
          )}
        </div>

        {sourcePortal}

        {/* Sticky Bottom Footer (Hidden when printing) */}
        <div
          className="no-print"
          style={{
            position: "sticky",
            bottom: 0,
            zIndex: 40,
            background: "#f8fafc",
            borderTop: "1px solid #e2e8f0",
            padding: "10px 20px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: "10px",
            boxShadow: "0 -2px 6px rgba(0, 0, 0, 0.03)",
          }}
        >
          <span style={{ fontSize: "11px", color: "#64748b" }}>
            ✓ Verified Computer-Generated Money Receipt{settings.rlNumber ? ` · ${settings.rlNumber}` : ""} Central Vault
          </span>
          <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
            <button
              type="button"
              onClick={handlePrint}
              className="portal-print-btn portal-print-btn-blue"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "6px",
                padding: "6px 14px",
                borderRadius: "8px",
                fontSize: "12px",
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              <Printer size={13} /> {isMaster ? "Print Master Receipt" : "Print Voucher"}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="portal-toolbar-btn"
              style={{ padding: "6px 14px", fontSize: "12px" }}
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  if (!mounted || typeof document === "undefined") return null;
  return createPortal(modalContent, document.body);
}
