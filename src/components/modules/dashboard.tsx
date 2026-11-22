"use client";

import { Phone, Printer, ShieldCheck, CheckCircle2, Wallet, CreditCard, DollarSign, Building2, Smartphone, ArrowRight, ExternalLink } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { usePaymentRequest } from "@/hooks/use-payment-request";
import { moduleItemPath } from "@/lib/modules";
import { DashboardIcon } from "@/components/layout/dashboard-icon";
import { ProcessingManagerDashboard, type ProcessingPortfolioData } from "@/components/modules/processing-manager-dashboard";
import { DailyShiftCloseModal, type ShiftCloseData } from "@/components/modals/daily-shift-close-modal";
import { MoneyReceiptModal, type ReceiptData } from "@/components/modals/money-receipt-modal";

function ProcessingStageBadge({ stage }: { stage: string }) {
  const value = stage.toLowerCase();
  const badges = [
    ["passport", "📘", "#eff6ff", "#1d4ed8"],
    ["medical", "🏥", "#ecfdf5", "#047857"],
    ["police", "🛡️", "#f0fdf4", "#15803d"],
    ["payment", "💵", "#fefce8", "#a16207"],
    ["takamul", "🏅", "#fdf4ff", "#a21caf"],
    ["manpower", "📜", "#fff7ed", "#c2410c"],
    ["flight", "✈", "#e5f8eb", "#34c759"],
    ["visa", "🌐", "#f5f3ff", "#6d28d9"],
    ["mofa", "🌐", "#f5f3ff", "#6d28d9"],
  ];
  const badge = badges.find(([key]) => value.includes(key));
  const label = stage.replaceAll("_", " ").toLowerCase().replace(/\b\w/g, (letter) => letter.toUpperCase());
  return <span className="country-design-stage dashboard-processing-stage" style={{ background: badge?.[2] ?? "#f8fafc", color: badge?.[3] ?? "#475569" }}>{badge?.[1] ?? "●"} {label}</span>;
}

export type ActiveCountryCard = {
  id: string;
  code: string;
  name: string;
  flag: string;
  currency: string;
  href: string;
  filesCount: number;
  inProcessCount: number;
  completedCount: number;
  agentsCount: number;
  subtitle: string;
};

export type DashboardData = {
  userName: string;
  officeName: string;
  metrics: {
    totalLeads: number;
    totalFiles: number;
    dueToday: number;
    overdue: number;
    scheduledInterviews: number;
    converted: number;
    totalCollected: number;
    totalDue: number;
    totalAdvance: number;
    visasProcessing: number;
    manpowerCompleted: number;
    flightsReady: number;
    unassignedPoolCount?: number;
    transferredToMeCount?: number;
    incomingTransfersCount?: number;
    outgoingTransfersCount?: number;
  };
  stageCounts: {
    workCall: number;
    passport: number;
    medical: number;
    police: number;
    takamul: number;
    visa: number;
    manpower: number;
    flight: number;
  };
  countryBreakdown: {
    saudi: { count: number; inProcess: number; completed: number };
    dubai: { count: number; inProcess: number; completed: number };
    other: { count: number; inProcess: number; completed: number };
  };
  activeCountries?: ActiveCountryCard[];
  recentCalls: Array<{
    id: string;
    leadNo: string;
    fullName: string;
    phone: string;
    country: string;
    workCategory: string;
    priority: number;
    status: string;
    followUpAt: string | null;
    createdAt: string;
  }>;
  activeProcessingFiles: Array<{
    id: string;
    fileNo: string;
    candidateName: string;
    candidateNo: string;
    phone: string;
    passport: string;
    country: string;
    profession: string;
    company: string;
    stage: string;
    status: string;
    paid: number;
    packageCost: number;
    dueAmount: number;
    advanceAmount: number;
    updatedAt: string;
    isPendingOutgoing?: boolean;
    isPendingIncoming?: boolean;
    transferRecipientName?: string | null;
    transferSenderName?: string | null;
    transferStatus?: string | null;
  }>;
  upcomingInterviews: Array<{
    id: string;
    title: string;
    company: string;
    profession: string;
    scheduledAt: string;
    venue: string;
    candidateCount: number;
    status: string;
  }>;
  userRole?: string;
  isAccountant?: boolean;
  isProcessingManager?: boolean;
  isSuperAdmin?: boolean;
  accountantPortfolio?: {
    todaySummary?: {
      cashToday: number;
      bankToday: number;
      mfsToday: number;
      totalToday: number;
      receiptsCountToday: number;
      todayReceipts: Array<{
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
      }>;
    };
    shiftCloseInfo?: ShiftCloseData;
    assignedCandidatesCount: number;
    counterCandidatesCount?: number;
    totalPackageValue: number;
    totalCollected: number;
    totalDue: number;
    candidates: Array<{
      id: string;
      candidateId: string;
      candidateNo: string;
      fullName: string;
      phone: string;
      passport: string;
      country: string;
      currentStage: string;
      packageCost: number;
      paid: number;
      dueAmount: number;
      paymentStatus: string;
      lastPaymentAt: string | null;
    }>;
  };
  superAdminBreakdown?: {
    managers: Array<{
      id: string;
      name: string;
      assignedFilesCount: number;
      medicalCount: number;
      visaCount: number;
      flightCount: number;
      totalPackage?: number;
      totalCollected?: number;
      totalDue?: number;
      collectionRate?: number;
    }>;
    accountants: Array<{
      id: string;
      name: string;
      email?: string;
      filesHandledCount?: number;
      assignedCandidatesCount?: number;
      todayCollected?: number;
      todayCash?: number;
      todayBank?: number;
      todayMfs?: number;
      totalPackage: number;
      totalCollected: number;
      totalDue: number;
      collectionRate?: number;
    }>;
    agents?: Array<{
      id: string;
      name: string;
      code: string;
      phone?: string | null;
      email?: string | null;
      status?: string;
      filesCount: number;
      totalPackage: number;
      totalCollected: number;
      totalDue: number;
      recoveryRate: number;
      topCountry?: string | null;
    }>;
  };
  processingPortfolio?: ProcessingPortfolioData;
};

export function Dashboard({ data }: { data: DashboardData }) {
  const router = useRouter();
  const paymentRequest = usePaymentRequest();

  const [searchFilter, setSearchFilter] = useState("");
  const [shiftCloseOpen, setShiftCloseOpen] = useState(false);
  const [activeReceipt, setActiveReceipt] = useState<ReceiptData | null>(null);

  // Accountant Counter States
  const [counterPage, setCounterPage] = useState(1);
  const [counterPageSize, setCounterPageSize] = useState(10);
  const [receiptSearch, setReceiptSearch] = useState("");
  const [receiptPage, setReceiptPage] = useState(1);
  const [receiptPageSize, setReceiptPageSize] = useState(5);
  const [pipelinePage, setPipelinePage] = useState(1);
  const [pipelinePageSize, setPipelinePageSize] = useState(5);
  const [agentSearch, setAgentSearch] = useState("");
  const [agentPage, setAgentPage] = useState(1);
  const [agentPageSize, setAgentPageSize] = useState(5);
  const [collectingCandidate, setCollectingCandidate] = useState<any | null>(null);
  const [directAmount, setDirectAmount] = useState<number>(50000);
  const [directType, setDirectType] = useState<string>("First Payment (Medical Deposit)");
  const [directMethod, setDirectMethod] = useState<string>("Cash at Office");
  const [directRef, setDirectRef] = useState<string>("");
  const [directNotes, setDirectNotes] = useState<string>("");
  const [isSubmittingDirect, setIsSubmittingDirect] = useState<boolean>(false);

  useEffect(() => {
    setCounterPage(1);
  }, [searchFilter, counterPageSize]);

  useEffect(() => {
    setReceiptPage(1);
  }, [receiptSearch, receiptPageSize]);

  useEffect(() => {
    setAgentPage(1);
  }, [agentSearch, agentPageSize]);

  const handleDirectCollectSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!collectingCandidate) return;
    setIsSubmittingDirect(true);
    try {
      const candidate = collectingCandidate;
      const generatedRef = directRef || `REC-${Math.floor(100000 + Math.random() * 900000)}`;
      const res = await paymentRequest("/api/payment-collection", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fileId: candidate.id,
          candidateId: candidate.candidateId,
          amount: Number(directAmount),
          type: directType,
          method: directMethod,
          reference: generatedRef,
          notes: directNotes,
        }),
      });
      const resJson = await res.json();
      if (!res.ok) throw new Error(resJson.error?.message || resJson.message || "Failed to record payment");

      toast.success(`Payment of ৳ ${Number(directAmount).toLocaleString()} collected successfully!`);

      // Auto-open printable money receipt
      setActiveReceipt({
        receiptNo: resJson.data?.receipts?.[0]?.receiptNo || generatedRef,
        date: new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }),
        candidateName: candidate.fullName,
        candidateNo: candidate.candidateNo,
        fileNo: candidate.candidateNo,
        passportNo: candidate.passport,
        phone: candidate.phone,
        country: candidate.country,
        profession: "General Trade",
        agent: "Direct Walk-in",
        company: "Direct Sponsor",
        currentStage: candidate.currentStage || "Active",
        paymentType: directType,
        paymentMethod: directMethod,
        referenceNo: generatedRef,
        amount: Number(directAmount),
        previouslyPaid: candidate.paid,
        totalPaid: candidate.paid + Number(directAmount),
        totalPackage: candidate.packageCost,
        officerName: data.userName,
        notes: directNotes,
      });

      setCollectingCandidate(null);
      router.refresh();
    } catch (err: any) {
      toast.error(err?.message || "Failed to record payment");
    } finally {
      setIsSubmittingDirect(false);
    }
  };

  const now = new Date();
  const greeting =
    now.getHours() < 12
      ? "Good Morning"
      : now.getHours() < 17
      ? "Good Afternoon"
      : "Good Evening";
  const timestamp = new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(now);

  const formatTk = (amount: number) => `৳ ${(amount || 0).toLocaleString()}`;
  const phoneHref = (phone: string) => `tel:${phone.replace(/[^+\d]/g, "")}`;
  const dateLabel = (val: string | null) =>
    val
      ? new Intl.DateTimeFormat("en-GB", {
          day: "2-digit",
          month: "short",
        }).format(new Date(val))
      : "—";

  const getCountryFlag = (country: string) => {
    if (/saudi/i.test(country)) return "🇸🇦";
    if (/dubai|uae/i.test(country)) return "🇦🇪";
    if (/oman/i.test(country)) return "🇴🇲";
    if (/qatar/i.test(country)) return "🇶🇦";
    if (/kuwait/i.test(country)) return "🇰🇼";
    if (/malaysia/i.test(country)) return "🇲🇾";
    return "🌐";
  };

  const getStatusClass = (status: string) => {
    const s = status.toLowerCase();
    if (s.includes("converted") || s.includes("confirmed") || s.includes("approved") || s.includes("completed"))
      return "badge on-track";
    if (s.includes("overdue") || s.includes("not interested") || s.includes("rejected") || s.includes("hold"))
      return "badge overdue";
    if (s.includes("interview") || s.includes("follow") || s.includes("pending"))
      return "badge attention";
    return "badge pending";
  };

  // Specialized View: Processing Manager Desk
  if (data.isProcessingManager && data.processingPortfolio) {
    return <ProcessingManagerDashboard data={data} portfolio={data.processingPortfolio} />;
  }

  // Specialized View: Accountant / Cashier Desk
  if (data.isAccountant) {
    const portfolio = data.accountantPortfolio;
    const todaySummary = portfolio?.todaySummary;
    const todayReceipts = todaySummary?.todayReceipts || [];
    const candidates = portfolio?.candidates || [];
    const filteredPortfolio = candidates.filter((c) => {
      if (!searchFilter) return true;
      const q = searchFilter.toLowerCase();
      return [c.fullName, c.candidateNo, c.phone, c.passport, c.country, c.currentStage].some((v) =>
        v.toLowerCase().includes(q)
      );
    });

    const totalCounterPages = Math.max(1, Math.ceil(filteredPortfolio.length / counterPageSize));
    const safeCounterPage = Math.min(counterPage, totalCounterPages);
    const startCounterIdx = (safeCounterPage - 1) * counterPageSize;
    const paginatedPortfolio = filteredPortfolio.slice(startCounterIdx, startCounterIdx + counterPageSize);

    const filteredReceipts = todayReceipts.filter((r) => {
      if (!receiptSearch) return true;
      const q = receiptSearch.toLowerCase();
      return [
        r.receiptNo,
        r.candidateName,
        r.candidateNo,
        r.passportNo,
        r.country,
        r.type,
        r.method,
        String(r.amount),
        r.time,
      ].some((v) => (v || "").toLowerCase().includes(q));
    });

    const totalReceiptPages = Math.max(1, Math.ceil(filteredReceipts.length / receiptPageSize));
    const safeReceiptPage = Math.min(receiptPage, totalReceiptPages);
    const startReceiptIdx = (safeReceiptPage - 1) * receiptPageSize;
    const paginatedReceipts = filteredReceipts.slice(startReceiptIdx, startReceiptIdx + receiptPageSize);

    const openReceiptModalFromItem = (item: typeof todayReceipts[0]) => {
      setActiveReceipt({
        receiptNo: item.receiptNo,
        date: item.date,
        candidateName: item.candidateName,
        candidateNo: item.candidateNo,
        fileNo: item.paymentNo,
        passportNo: item.passportNo,
        phone: "—",
        country: item.country,
        profession: "General Trade",
        agent: "Direct Walk-in",
        company: "Direct Sponsor",
        currentStage: "Active",
        paymentType: item.type,
        paymentMethod: item.method,
        referenceNo: item.receiptNo,
        amount: item.amount,
        totalPaid: item.amount,
        totalPackage: 350000,
        officerName: item.issuedBy || data.userName,
      });
    };

    return (
      <div className="recruitment-dashboard">
        {/* Superadmin Style Executive Hero */}
        <div className="dashboard-exec-hero">
          <div className="dashboard-welcome">
            <div className="dashboard-live-status">
              <DashboardIcon name="LiveIndicator" />
              <span>ACCOUNTS &amp; CASHIER DESK</span>
              <small>· {data.officeName}</small>
            </div>
            <h1>{greeting}, {data.userName}!</h1>
            <p>{timestamp} · Counter Cashier &amp; Daily Reconciliation Desk · Instant Receipts, Today&apos;s Collections &amp; Shift Close</p>
          </div>
          <div className="dashboard-exec-ctas">
            <button
              type="button"
              data-action-ui="secondary"
              data-action-size="normal"
              onClick={() => setShiftCloseOpen(true)}
              className="dashboard-action"
            >
              <Printer size={15} /> Daily Shift Close Slip
            </button>
            <Link data-action-ui="primary" data-action-size="normal" href="/payment-collection" className="dashboard-action primary">
              <DashboardIcon name="CreditCard" /> Collections Desk
            </Link>
          </div>
        </div>

        {/* Superadmin Style Executive KPI Grid */}
        <section className="dashboard-kpi-grid" aria-label="Collections overview">
          <div className="dashboard-kpi-card collections">
            <div className="dashboard-metric-heading">
              <span>Cash in Drawer</span>
              <DashboardIcon name="Wallet1" />
            </div>
            <b style={{ color: "#16a34a" }}>৳ {(todaySummary?.cashToday ?? 0).toLocaleString()}</b>
            <p>Physical drawer cash to handover</p>
          </div>

          <div className="dashboard-kpi-card collections">
            <div className="dashboard-metric-heading">
              <span>Bank Transfer &amp; Cheque</span>
              <Building2 size={18} color="#2563eb" />
            </div>
            <b style={{ color: "#2563eb" }}>৳ {(todaySummary?.bankToday ?? 0).toLocaleString()}</b>
            <p>Direct bank deposits &amp; slips</p>
          </div>

          <div className="dashboard-kpi-card collections">
            <div className="dashboard-metric-heading">
              <span>MFS / Mobile Wallets</span>
              <Smartphone size={18} color="#9333ea" />
            </div>
            <b style={{ color: "#9333ea" }}>৳ {(todaySummary?.mfsToday ?? 0).toLocaleString()}</b>
            <p>bKash, Nagad, Rocket wallets</p>
          </div>

          <div className="dashboard-kpi-card collections">
            <div className="dashboard-metric-heading">
              <span>Today&apos;s Total Collections</span>
              <DashboardIcon name="CreditCard" />
            </div>
            <b style={{ color: "#0f172a" }}>৳ {(todaySummary?.totalToday ?? 0).toLocaleString()}</b>
            <div className="dashboard-collection-breakdown">
              <span className="advance">{todaySummary?.receiptsCountToday ?? 0} Receipts Issued Today</span>
            </div>
          </div>
        </section>

        {/* Shift Handover Protocol Notice */}
        <div
          style={{
            background: "#ffffff",
            border: "1px solid #e5e5ea",
            borderRadius: "14px",
            padding: "14px 20px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "16px",
            flexWrap: "wrap",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <span style={{ color: "#16a34a", display: "flex", alignItems: "center" }}><CheckCircle2 size={18} /></span>
            <span style={{ fontSize: "13px", color: "#334155" }}>
              <b>Shift Handover Protocol:</b> Count physical drawer cash at shift end and hand over to Head Cashier or Super Administrator with the printed &quot;Daily Shift Close&quot; slip.
            </span>
          </div>
          <button
            type="button"
            data-action-ui="secondary"
            data-action-size="compact"
            onClick={() => setShiftCloseOpen(true)}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "6px",
              padding: "7px 16px",
              background: "#16a34a",
              color: "#ffffff",
              border: "none",
              borderRadius: "8px",
              fontSize: "12px",
              fontWeight: 700,
              cursor: "pointer",
            }}
          >
            <Printer size={14} /> Print Handover Slip
          </button>
        </div>

        {/* Section 2: Today's Receipts Issued Table with Search and Pagination */}
        <section
          style={{
            marginTop: "16px",
            background: "#ffffff",
            borderRadius: "16px",
            padding: "20px 24px",
            border: "1px solid #e5e5ea",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px", flexWrap: "wrap", gap: "12px" }}>
            <div>
              <h2 style={{ margin: "0 0 3px", fontSize: "16px", fontWeight: 700, display: "flex", alignItems: "center", gap: "8px", color: "#1d1d1f" }}>
                <span>🧾</span> Today&apos;s Issued Money Receipts ({filteredReceipts.length})
              </h2>
              <p style={{ margin: 0, fontSize: "12px", color: "#8e8e93" }}>
                Itemized receipts and money vouchers generated by you during today&apos;s shift.
              </p>
            </div>
            <label className="dashboard-search-field" style={{ minWidth: "260px" }}>
              <DashboardIcon name="Search" />
              <input
                type="search"
                aria-label="Search today's receipts"
                value={receiptSearch}
                onChange={(e) => setReceiptSearch(e.target.value)}
                placeholder="Search receipt no, candidate, passport..."
                style={{ fontSize: "12px" }}
              />
            </label>
          </div>

          {filteredReceipts.length === 0 ? (
            <div style={{ padding: "36px 20px", textAlign: "center", color: "var(--muted)" }}>
              <div style={{ fontSize: "32px", marginBottom: "8px" }}>🧾</div>
              <h3 style={{ margin: "0 0 4px", fontSize: "14px", fontWeight: 600 }}>No receipts found matching filter</h3>
              <p style={{ margin: 0, fontSize: "12px", color: "#8e8e93" }}>
                Try searching with a different keyword or collect payment from the candidate table below.
              </p>
            </div>
          ) : (
            <div className="desktop-dashboard-table" style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", fontSize: "12.5px", borderCollapse: "collapse" }}>
                <thead>
                  <tr style={{ background: "#f2f2f7", borderBottom: "1px solid #e5e5ea", textAlign: "left" }}>
                    <th style={{ height: "38px", padding: "0 14px", color: "#6b6b73", fontSize: "11px", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.5px" }}>Receipt No</th>
                    <th style={{ height: "38px", padding: "0 14px", color: "#6b6b73", fontSize: "11px", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.5px" }}>Candidate &amp; Passport</th>
                    <th style={{ height: "38px", padding: "0 14px", color: "#6b6b73", fontSize: "11px", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.5px" }}>Country &amp; Stage</th>
                    <th style={{ height: "38px", padding: "0 14px", color: "#6b6b73", fontSize: "11px", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.5px" }}>Payment Method</th>
                    <th style={{ height: "38px", padding: "0 14px", color: "#6b6b73", fontSize: "11px", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.5px", textAlign: "right" }}>Amount (BDT)</th>
                    <th style={{ height: "38px", padding: "0 14px", color: "#6b6b73", fontSize: "11px", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.5px", textAlign: "center" }}>Time</th>
                    <th style={{ height: "38px", padding: "0 14px", color: "#6b6b73", fontSize: "11px", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.5px", textAlign: "center", whiteSpace: "nowrap", minWidth: "140px" }}>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {paginatedReceipts.map((r, idx) => (
                    <tr key={r.id || idx} style={{ borderBottom: "1px solid #f1f5f9" }}>
                      <td style={{ padding: "10px 14px" }}>
                        <span
                          title={r.receiptNo}
                          style={{
                            fontWeight: 700,
                            color: "#007aff",
                            fontFamily: "monospace",
                            fontSize: "12px",
                            display: "inline-block",
                            maxWidth: "185px",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap",
                            verticalAlign: "middle",
                          }}
                        >
                          {r.receiptNo}
                        </span>
                      </td>
                      <td style={{ padding: "10px 14px" }}>
                        <b style={{ display: "block", color: "var(--ink)", fontSize: "13px", fontWeight: 600 }}>{r.candidateName}</b>
                        <small style={{ color: "#8e8e93", fontSize: "11px" }}>📘 {r.passportNo} · {r.candidateNo}</small>
                      </td>
                      <td style={{ padding: "10px 14px" }}>
                        <b style={{ fontSize: "12.5px", fontWeight: 600 }}>{getCountryFlag(r.country)} {r.country}</b>
                        <small style={{ display: "block", color: "#6366f1", fontSize: "11px" }}>● {r.type}</small>
                      </td>
                      <td style={{ padding: "10px 14px" }}>
                        <span
                          style={{
                            padding: "2px 8px",
                            borderRadius: "12px",
                            fontSize: "11px",
                            fontWeight: 600,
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
                            border: `1px solid ${
                              r.category === "cash"
                                ? "#bbf7d0"
                                : r.category === "bank"
                                ? "#bfdbfe"
                                : "#f5d0fe"
                            }`,
                          }}
                        >
                          {r.method}
                        </span>
                      </td>
                      <td style={{ padding: "10px 14px", textAlign: "right", fontWeight: 700, color: "#16a34a", fontSize: "13px" }}>
                        ৳ {r.amount.toLocaleString()}
                      </td>
                      <td style={{ padding: "10px 14px", textAlign: "center", color: "#8e8e93", fontSize: "12px" }}>
                        {r.time}
                      </td>
                      <td style={{ padding: "10px 14px", textAlign: "center", whiteSpace: "nowrap" }}>
                        <button
                          type="button"
                          onClick={() => openReceiptModalFromItem(r)}
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            justifyContent: "center",
                            gap: "6px",
                            height: "30px",
                            padding: "0 14px",
                            borderRadius: "15px",
                            background: "#eaf2ff",
                            color: "#007aff",
                            border: "1px solid #c7ddfe",
                            fontWeight: 600,
                            fontSize: "12px",
                            cursor: "pointer",
                            whiteSpace: "nowrap",
                            boxShadow: "0 1px 2px rgba(0, 122, 255, 0.08)",
                            transition: "all 0.15s ease",
                          }}
                        >
                          <Printer size={13} strokeWidth={2.2} />
                          <span>View Receipt</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              {/* Receipts Pagination Controls */}
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  padding: "12px 16px",
                  borderTop: "1px solid #e5e5ea",
                  flexWrap: "wrap",
                  gap: "12px",
                  background: "#f2f2f7",
                  borderRadius: "0 0 16px 16px",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
                  <span style={{ fontSize: "12px", color: "#6b6b73", fontWeight: 500 }}>
                    Showing <b>{filteredReceipts.length === 0 ? 0 : startReceiptIdx + 1}</b>–<b>{Math.min(startReceiptIdx + receiptPageSize, filteredReceipts.length)}</b> of <b>{filteredReceipts.length}</b> Receipts
                  </span>
                  <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                    <span style={{ fontSize: "12px", color: "#6b6b73" }}>Per Page:</span>
                    <select
                      value={receiptPageSize}
                      onChange={(e) => {
                        setReceiptPageSize(Number(e.target.value));
                        setReceiptPage(1);
                      }}
                      style={{
                        padding: "3px 8px",
                        height: "26px",
                        borderRadius: "6px",
                        border: "1px solid #cbd5e1",
                        background: "white",
                        fontSize: "12px",
                        fontWeight: 600,
                        cursor: "pointer",
                      }}
                    >
                      <option value={5}>5</option>
                      <option value={10}>10</option>
                      <option value={20}>20</option>
                      <option value={50}>50</option>
                    </select>
                  </div>
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                  <button
                    type="button"
                    disabled={safeReceiptPage <= 1}
                    onClick={() => setReceiptPage((p) => Math.max(1, p - 1))}
                    style={{
                      height: "28px",
                      padding: "0 10px",
                      borderRadius: "6px",
                      border: "1px solid #cbd5e1",
                      background: safeReceiptPage <= 1 ? "#f1f5f9" : "white",
                      color: safeReceiptPage <= 1 ? "#94a3b8" : "#1e293b",
                      cursor: safeReceiptPage <= 1 ? "not-allowed" : "pointer",
                      fontWeight: 600,
                      fontSize: "12px",
                    }}
                  >
                    ← Previous
                  </button>

                  <div style={{ display: "flex", alignItems: "center", gap: "4px" }}>
                    {Array.from({ length: totalReceiptPages }, (_, i) => i + 1).map((pNum) => (
                      <button
                        key={pNum}
                        type="button"
                        onClick={() => setReceiptPage(pNum)}
                        style={{
                          width: "28px",
                          height: "28px",
                          borderRadius: "6px",
                          border: pNum === safeReceiptPage ? "1px solid #007aff" : "1px solid #e2e8f0",
                          background: pNum === safeReceiptPage ? "#007aff" : "white",
                          color: pNum === safeReceiptPage ? "white" : "#475569",
                          fontWeight: 700,
                          fontSize: "12px",
                          cursor: "pointer",
                        }}
                      >
                        {pNum}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    disabled={safeReceiptPage >= totalReceiptPages}
                    onClick={() => setReceiptPage((p) => Math.min(totalReceiptPages, p + 1))}
                    style={{
                      height: "28px",
                      padding: "0 10px",
                      borderRadius: "6px",
                      border: "1px solid #cbd5e1",
                      background: safeReceiptPage >= totalReceiptPages ? "#f1f5f9" : "white",
                      color: safeReceiptPage >= totalReceiptPages ? "#94a3b8" : "#1e293b",
                      cursor: safeReceiptPage >= totalReceiptPages ? "not-allowed" : "pointer",
                      fontWeight: 600,
                      fontSize: "12px",
                    }}
                  >
                    Next →
                  </button>
                </div>
              </div>
            </div>
          )}
        </section>

        {/* Section 3: Open Counter Candidate Files */}
        <section
          style={{
            marginTop: "16px",
            background: "#ffffff",
            borderRadius: "16px",
            padding: "20px 24px",
            border: "1px solid #e5e5ea",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px", flexWrap: "wrap", gap: "12px" }}>
            <div>
              <h2 style={{ margin: "0 0 3px", fontSize: "16px", fontWeight: 700, display: "flex", alignItems: "center", gap: "8px", color: "#1d1d1f" }}>
                <span>👥</span> Counter Candidate Files &amp; Direct Collection ({filteredPortfolio.length})
              </h2>
              <p style={{ margin: 0, fontSize: "12px", color: "#8e8e93" }}>
                Open counter collection: Accept walk-in candidate payments directly. Your user name will be permanently stamped on the receipt voucher.
              </p>
            </div>
            <label className="dashboard-search-field" style={{ minWidth: "260px" }}>
              <DashboardIcon name="Search" />
              <input
                type="search"
                aria-label="Search counter candidate files"
                value={searchFilter}
                onChange={(e) => setSearchFilter(e.target.value)}
                placeholder="Search candidate name, ID, phone, passport..."
                style={{ fontSize: "12px" }}
              />
            </label>
          </div>

          {filteredPortfolio.length === 0 ? (
            <div style={{ padding: "36px 20px", textAlign: "center", color: "var(--muted)" }}>
              <div style={{ fontSize: "32px", marginBottom: "8px" }}>💳</div>
              <h3 style={{ margin: "0 0 4px", fontSize: "14px", fontWeight: 600 }}>No candidates found matching filter</h3>
              <p style={{ margin: 0, fontSize: "12px", color: "#8e8e93" }}>
                Try searching with a different candidate name, phone, or passport number.
              </p>
            </div>
          ) : (
            <div className="desktop-dashboard-table" style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", fontSize: "12.5px", borderCollapse: "collapse" }}>
                <thead>
                  <tr style={{ background: "#f2f2f7", borderBottom: "1px solid #e5e5ea", textAlign: "left" }}>
                    <th style={{ height: "38px", padding: "0 14px", color: "#6b6b73", fontSize: "11px", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.5px" }}>Candidate Details</th>
                    <th style={{ height: "38px", padding: "0 14px", color: "#6b6b73", fontSize: "11px", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.5px" }}>Passport &amp; Contact</th>
                    <th style={{ height: "38px", padding: "0 14px", color: "#6b6b73", fontSize: "11px", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.5px" }}>Country &amp; Stage</th>
                    <th style={{ height: "38px", padding: "0 14px", color: "#6b6b73", fontSize: "11px", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.5px", textAlign: "right" }}>Agreed Package</th>
                    <th style={{ height: "38px", padding: "0 14px", color: "#6b6b73", fontSize: "11px", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.5px", textAlign: "right" }}>Paid Amount</th>
                    <th style={{ height: "38px", padding: "0 14px", color: "#6b6b73", fontSize: "11px", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.5px", textAlign: "right" }}>Outstanding Due</th>
                    <th style={{ height: "38px", padding: "0 14px", color: "#6b6b73", fontSize: "11px", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.5px", textAlign: "center" }}>Payment Status</th>
                    <th style={{ height: "38px", padding: "0 14px", color: "#6b6b73", fontSize: "11px", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.5px", textAlign: "center", whiteSpace: "nowrap", minWidth: "155px" }}>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {paginatedPortfolio.map((cand) => (
                    <tr key={cand.id} style={{ borderBottom: "1px solid #f1f5f9" }}>
                      <td style={{ padding: "10px 14px" }}>
                        <div className="dashboard-candidate-identity">
                          <span className="dashboard-candidate-avatar">{cand.fullName.slice(0, 2).toUpperCase()}</span>
                          <div>
                            <b style={{ display: "block", color: "var(--ink)", fontSize: "13px", fontWeight: 600 }}>{cand.fullName}</b>
                            <small style={{ color: "#8e8e93", fontSize: "11px" }}>{cand.candidateNo}</small>
                          </div>
                        </div>
                      </td>
                      <td style={{ padding: "10px 14px" }}>
                        <div>
                          <b style={{ display: "block", fontSize: "12px", fontWeight: 600, color: "#1e293b" }}>📞 {cand.phone}</b>
                          <small style={{ display: "block", color: "#8e8e93", fontSize: "11px" }}>📘 {cand.passport}</small>
                        </div>
                      </td>
                      <td style={{ padding: "10px 14px" }}>
                        <div>
                          <b style={{ fontSize: "12.5px", fontWeight: 600 }}>{getCountryFlag(cand.country)} {cand.country}</b>
                          <small style={{ display: "block", color: "#6366f1", fontSize: "11px" }}>● {cand.currentStage}</small>
                        </div>
                      </td>
                      <td style={{ padding: "10px 14px", textAlign: "right" }}>
                        <b style={{ fontSize: "12.5px", fontWeight: 600 }}>{formatTk(cand.packageCost)}</b>
                      </td>
                      <td style={{ padding: "10px 14px", textAlign: "right" }}>
                        <b style={{ color: "#16a34a", fontSize: "12.5px", fontWeight: 700 }}>{formatTk(cand.paid)}</b>
                      </td>
                      <td style={{ padding: "10px 14px", textAlign: "right" }}>
                        <b style={{ color: cand.dueAmount > 0 ? "#dc2626" : "#64748b", fontSize: "12.5px", fontWeight: 700 }}>{formatTk(cand.dueAmount)}</b>
                      </td>
                      <td style={{ padding: "10px 14px", textAlign: "center" }}>
                        <span
                          className={`country-design-status ${cand.paymentStatus.toLowerCase()}`}
                          style={{
                            fontSize: "11px",
                            fontWeight: 600,
                            padding: "2px 8px",
                            borderRadius: "12px",
                          }}
                        >
                          {cand.paymentStatus}
                        </span>
                      </td>
                      <td style={{ padding: "10px 14px", textAlign: "center", whiteSpace: "nowrap" }}>
                        <button
                          type="button"
                          onClick={() => {
                            setCollectingCandidate(cand);
                            setDirectAmount(cand.dueAmount > 0 ? Math.min(cand.dueAmount, 50000) : 50000);
                            setDirectType(cand.paid > 0 ? "Second Payment (Visa Fee)" : "First Payment (Medical Deposit)");
                            setDirectMethod("Cash at Office");
                            setDirectRef(`REC-${Math.floor(100000 + Math.random() * 900000)}`);
                            setDirectNotes("");
                          }}
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            justifyContent: "center",
                            gap: "6px",
                            height: "30px",
                            padding: "0 14px",
                            background: "#007aff",
                            color: "#ffffff",
                            borderRadius: "15px",
                            border: "none",
                            fontWeight: 600,
                            fontSize: "12px",
                            cursor: "pointer",
                            whiteSpace: "nowrap",
                            boxShadow: "0 1px 3px rgba(0, 122, 255, 0.25)",
                            transition: "all 0.15s ease",
                          }}
                        >
                          <CreditCard size={13} strokeWidth={2.2} />
                          <span>Collect Payment</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              {/* Pagination Controls */}
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  padding: "12px 16px",
                  borderTop: "1px solid #e5e5ea",
                  flexWrap: "wrap",
                  gap: "12px",
                  background: "#f2f2f7",
                  borderRadius: "0 0 16px 16px",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
                  <span style={{ fontSize: "12px", color: "#6b6b73", fontWeight: 500 }}>
                    Showing <b>{filteredPortfolio.length === 0 ? 0 : startCounterIdx + 1}</b>–<b>{Math.min(startCounterIdx + counterPageSize, filteredPortfolio.length)}</b> of <b>{filteredPortfolio.length}</b> Candidates
                  </span>
                  <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                    <span style={{ fontSize: "12px", color: "#6b6b73" }}>Per Page:</span>
                    <select
                      value={counterPageSize}
                      onChange={(e) => {
                        setCounterPageSize(Number(e.target.value));
                        setCounterPage(1);
                      }}
                      style={{
                        padding: "3px 8px",
                        height: "26px",
                        borderRadius: "6px",
                        border: "1px solid #cbd5e1",
                        background: "white",
                        fontSize: "12px",
                        fontWeight: 600,
                        cursor: "pointer",
                      }}
                    >
                      <option value={5}>5</option>
                      <option value={10}>10</option>
                      <option value={20}>20</option>
                      <option value={50}>50</option>
                    </select>
                  </div>
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                  <button
                    type="button"
                    disabled={safeCounterPage <= 1}
                    onClick={() => setCounterPage((p) => Math.max(1, p - 1))}
                    style={{
                      height: "28px",
                      padding: "0 10px",
                      borderRadius: "6px",
                      border: "1px solid #cbd5e1",
                      background: safeCounterPage <= 1 ? "#f1f5f9" : "white",
                      color: safeCounterPage <= 1 ? "#94a3b8" : "#1e293b",
                      cursor: safeCounterPage <= 1 ? "not-allowed" : "pointer",
                      fontWeight: 600,
                      fontSize: "12px",
                    }}
                  >
                    ← Previous
                  </button>

                  <div style={{ display: "flex", alignItems: "center", gap: "4px" }}>
                    {Array.from({ length: totalCounterPages }, (_, i) => i + 1).map((pNum) => (
                      <button
                        key={pNum}
                        type="button"
                        onClick={() => setCounterPage(pNum)}
                        style={{
                          width: "28px",
                          height: "28px",
                          borderRadius: "6px",
                          border: pNum === safeCounterPage ? "1px solid #007aff" : "1px solid #e2e8f0",
                          background: pNum === safeCounterPage ? "#007aff" : "white",
                          color: pNum === safeCounterPage ? "white" : "#475569",
                          fontWeight: 700,
                          fontSize: "12px",
                          cursor: "pointer",
                        }}
                      >
                        {pNum}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    disabled={safeCounterPage >= totalCounterPages}
                    onClick={() => setCounterPage((p) => Math.min(totalCounterPages, p + 1))}
                    style={{
                      height: "28px",
                      padding: "0 10px",
                      borderRadius: "6px",
                      border: "1px solid #cbd5e1",
                      background: safeCounterPage >= totalCounterPages ? "#f1f5f9" : "white",
                      color: safeCounterPage >= totalCounterPages ? "#94a3b8" : "#1e293b",
                      cursor: safeCounterPage >= totalCounterPages ? "not-allowed" : "pointer",
                      fontWeight: 600,
                      fontSize: "12px",
                    }}
                  >
                    Next →
                  </button>
                </div>
              </div>
            </div>
          )}
        </section>

        {/* Direct Collect Payment Modal */}
        {collectingCandidate && (
          <div
            style={{
              position: "fixed",
              inset: 0,
              background: "rgba(15, 23, 42, 0.65)",
              backdropFilter: "blur(4px)",
              zIndex: 9999,
              display: "grid",
              placeItems: "center",
              padding: "20px",
              overflowY: "auto",
            }}
            onClick={() => !isSubmittingDirect && setCollectingCandidate(null)}
          >
            <div
              style={{
                background: "#ffffff",
                borderRadius: "16px",
                maxWidth: "580px",
                width: "100%",
                padding: "24px 28px",
                boxShadow: "0 20px 40px rgba(0,0,0,0.25)",
              }}
              onClick={(e) => e.stopPropagation()}
            >
              {/* Modal Header */}
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "18px", borderBottom: "1px solid #e2e8f0", paddingBottom: "14px" }}>
                <div>
                  <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                    <span style={{ fontSize: "20px" }}>💳</span>
                    <h3 style={{ margin: 0, fontSize: "18px", fontWeight: 700, color: "#0f172a" }}>
                      Counter Cashier Deposit &amp; Money Receipt
                    </h3>
                  </div>
                  <p style={{ margin: "4px 0 0", fontSize: "12px", color: "var(--muted)" }}>
                    Candidate: <b>{collectingCandidate.fullName}</b> ({collectingCandidate.candidateNo}) · Passport: <b>{collectingCandidate.passport}</b>
                  </p>
                </div>
                <button
                  type="button"
                  disabled={isSubmittingDirect}
                  onClick={() => setCollectingCandidate(null)}
                  style={{
                    background: "#f1f5f9",
                    border: "none",
                    borderRadius: "6px",
                    width: "28px",
                    height: "28px",
                    cursor: "pointer",
                    fontWeight: 700,
                    color: "#64748b",
                  }}
                >
                  ✕
                </button>
              </div>

              {/* Financial Snapshot Card */}
              <div
                style={{
                  background: "#f8fafc",
                  border: "1px solid #e2e8f0",
                  borderRadius: "10px",
                  padding: "12px 16px",
                  marginBottom: "18px",
                  display: "grid",
                  gridTemplateColumns: "repeat(3, 1fr)",
                  gap: "10px",
                  textAlign: "center",
                }}
              >
                <div>
                  <small style={{ color: "var(--muted)", display: "block", fontSize: "11px", fontWeight: 600 }}>Total Package</small>
                  <b style={{ fontSize: "14px", color: "#1e293b" }}>{formatTk(collectingCandidate.packageCost)}</b>
                </div>
                <div>
                  <small style={{ color: "var(--muted)", display: "block", fontSize: "11px", fontWeight: 600 }}>Already Paid</small>
                  <b style={{ fontSize: "14px", color: "#16a34a" }}>{formatTk(collectingCandidate.paid)}</b>
                </div>
                <div>
                  <small style={{ color: "var(--muted)", display: "block", fontSize: "11px", fontWeight: 600 }}>Outstanding Due</small>
                  <b style={{ fontSize: "14px", color: collectingCandidate.dueAmount > 0 ? "#dc2626" : "#64748b" }}>
                    {formatTk(collectingCandidate.dueAmount)}
                  </b>
                </div>
              </div>

              {/* Deposit Form */}
              <form onSubmit={handleDirectCollectSubmit} style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px" }}>
                  <div>
                    <label style={{ display: "block", fontSize: "12px", fontWeight: 700, marginBottom: "4px", color: "#334155" }}>
                      Collection Amount (BDT) *
                    </label>
                    <input
                      type="number"
                      min={1}
                      required
                      value={directAmount}
                      onChange={(e) => setDirectAmount(Number(e.target.value))}
                      style={{
                        width: "100%",
                        padding: "8px 12px",
                        borderRadius: "8px",
                        border: "1.5px solid #007aff",
                        fontSize: "15px",
                        fontWeight: 700,
                        color: "#0f172a",
                      }}
                    />
                  </div>

                  <div>
                    <label style={{ display: "block", fontSize: "12px", fontWeight: 700, marginBottom: "4px", color: "#334155" }}>
                      Payment Method *
                    </label>
                    <select
                      value={directMethod}
                      onChange={(e) => setDirectMethod(e.target.value)}
                      style={{
                        width: "100%",
                        padding: "8px 12px",
                        borderRadius: "8px",
                        border: "1px solid #cbd5e1",
                        fontSize: "13px",
                        fontWeight: 600,
                        background: "white",
                      }}
                    >
                      <option value="Cash at Office">💵 Cash at Office (Physical Drawer)</option>
                      <option value="Bank Transfer">🏦 Bank Transfer / Cheque</option>
                      <option value="bKash / Nagad / MFS">📱 bKash / Nagad (MFS)</option>
                    </select>
                  </div>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px" }}>
                  <div>
                    <label style={{ display: "block", fontSize: "12px", fontWeight: 700, marginBottom: "4px", color: "#334155" }}>
                      Payment Stage / Type *
                    </label>
                    <select
                      value={directType}
                      onChange={(e) => setDirectType(e.target.value)}
                      style={{
                        width: "100%",
                        padding: "8px 12px",
                        borderRadius: "8px",
                        border: "1px solid #cbd5e1",
                        fontSize: "13px",
                        background: "white",
                      }}
                    >
                      <option value="First Payment (Medical Deposit)">First Payment (Medical Deposit)</option>
                      <option value="Second Payment (Visa Fee)">Second Payment (Visa Fee)</option>
                      <option value="Third Payment (Manpower &amp; BMET)">Third Payment (Manpower &amp; BMET)</option>
                      <option value="Final Payment (Flight Clearance)">Final Payment (Flight Clearance)</option>
                      <option value="Walk-in Counter Deposit">Walk-in Counter Deposit</option>
                    </select>
                  </div>

                  <div>
                    <label style={{ display: "block", fontSize: "12px", fontWeight: 700, marginBottom: "4px", color: "#334155" }}>
                      Receipt / Ref Slip No
                    </label>
                    <input
                      type="text"
                      value={directRef}
                      onChange={(e) => setDirectRef(e.target.value)}
                      placeholder="e.g. REC-849201"
                      style={{
                        width: "100%",
                        padding: "8px 12px",
                        borderRadius: "8px",
                        border: "1px solid #cbd5e1",
                        fontSize: "13px",
                      }}
                    />
                  </div>
                </div>

                <div>
                  <label style={{ display: "block", fontSize: "12px", fontWeight: 700, marginBottom: "4px", color: "#334155" }}>
                    Remarks / Collection Note (Optional)
                  </label>
                  <input
                    type="text"
                    value={directNotes}
                    onChange={(e) => setDirectNotes(e.target.value)}
                    placeholder="e.g. Received full cash at counter counter-1"
                    style={{
                      width: "100%",
                      padding: "8px 12px",
                      borderRadius: "8px",
                      border: "1px solid #cbd5e1",
                      fontSize: "13px",
                    }}
                  />
                </div>

                <div style={{ display: "flex", justifyContent: "flex-end", gap: "10px", marginTop: "10px", borderTop: "1px solid #e2e8f0", paddingTop: "14px" }}>
                  <button
                    type="button"
                    disabled={isSubmittingDirect}
                    onClick={() => setCollectingCandidate(null)}
                    style={{
                      padding: "8px 16px",
                      borderRadius: "8px",
                      border: "1px solid #cbd5e1",
                      background: "white",
                      color: "#475569",
                      fontWeight: 600,
                      fontSize: "13px",
                      cursor: "pointer",
                    }}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmittingDirect}
                    style={{
                      padding: "8px 20px",
                      borderRadius: "8px",
                      border: "none",
                      background: "#007aff",
                      color: "white",
                      fontWeight: 700,
                      fontSize: "13px",
                      cursor: isSubmittingDirect ? "wait" : "pointer",
                      display: "flex",
                      alignItems: "center",
                      gap: "6px",
                    }}
                  >
                    {isSubmittingDirect ? "Saving Payment..." : "💳 Confirm & Issue Money Receipt"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Shift Close Slip Modal */}
        <DailyShiftCloseModal
          data={portfolio?.shiftCloseInfo ?? null}
          isOpen={shiftCloseOpen}
          onClose={() => setShiftCloseOpen(false)}
        />

        {/* Money Receipt Modal */}
        {activeReceipt && (
          <MoneyReceiptModal
            receipt={activeReceipt}
            onClose={() => setActiveReceipt(null)}
          />
        )}
      </div>
    );
  }

  return (
    <div className="recruitment-dashboard">
      <div className="dashboard-exec-hero">
        <div className="dashboard-welcome">
          <div className="dashboard-live-status">
            <DashboardIcon name="LiveIndicator" />
            <span>LIVE RECRUITMENT CONTROL</span>
            <small>· {data.officeName}</small>
          </div>
          <h1>{greeting}, {data.userName}!</h1>
          <p>{timestamp} · Real-time Candidate Pipeline, Overseas Visa Processing &amp; Financial Control</p>
        </div>
        <div className="dashboard-exec-ctas">
          <Link data-action-ui="secondary" data-action-size="normal" href={moduleItemPath("payment-collection", "Payment Collect")} className="dashboard-action">
            <DashboardIcon name="CreditCard" /> Collections
          </Link>
          <Link data-action-ui="secondary" data-action-size="normal" href={moduleItemPath("document", "Dubai Document")} className="dashboard-action">
            <DashboardIcon name="FileCheck" /> Documents
          </Link>
          <Link data-action-ui="primary" data-action-size="normal" href={moduleItemPath("call-center", "Create Candidate")} className="dashboard-action primary">
            <DashboardIcon name="Plus" /> New Candidate
          </Link>
        </div>
      </div>

      {data.isProcessingManager && (
        <div style={{
          background: "linear-gradient(135deg, #eff6ff 0%, #f0fdf4 100%)",
          border: "1px solid #bfdbfe",
          borderRadius: "14px",
          padding: "16px 20px",
          marginBottom: "20px",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "16px",
          flexWrap: "wrap",
        }}>
          <div style={{ display: "flex", alignItems: "center", gap: "14px" }}>
            <div style={{ width: "42px", height: "42px", borderRadius: "10px", background: "#2563eb", color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", fontSize: "20px", fontWeight: "bold" }}>
              📁
            </div>
            <div>
              <h3 style={{ margin: 0, fontSize: "15px", fontWeight: 700, color: "#1e3a8a" }}>
                Processing Officer Desk: {data.userName}
              </h3>
              <p style={{ margin: "2px 0 0", fontSize: "13px", color: "#3b82f6" }}>
                Active candidates on your desk: <b>{data.activeProcessingFiles.length}</b>
                {typeof data.metrics.unassignedPoolCount === "number" && (
                  <> • <b>{data.metrics.unassignedPoolCount} files</b> waiting in Unassigned &amp; Transferred Pool.</>
                )}
              </p>
            </div>
          </div>
          <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
            <Link
              href="/candidates?desk=my"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "6px",
                padding: "8px 14px",
                background: "#16a34a",
                color: "#fff",
                borderRadius: "8px",
                textDecoration: "none",
                fontWeight: 700,
                fontSize: "12px",
              }}
            >
              👤 My Desk Candidates ({data.activeProcessingFiles.length})
            </Link>
            {Boolean(data.metrics.incomingTransfersCount && data.metrics.incomingTransfersCount > 0) && (
              <Link
                href="/candidates?desk=incoming"
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "6px",
                  padding: "8px 14px",
                  background: "#f59e0b",
                  color: "#fff",
                  borderRadius: "8px",
                  textDecoration: "none",
                  fontWeight: 800,
                  fontSize: "12px",
                  boxShadow: "0 2px 8px rgba(245, 158, 11, 0.4)",
                }}
              >
                🔔 Accept Incoming Transfers ({data.metrics.incomingTransfersCount})
              </Link>
            )}
            {Boolean(data.metrics.outgoingTransfersCount && data.metrics.outgoingTransfersCount > 0) && (
              <Link
                href="/candidates?desk=outgoing"
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "6px",
                  padding: "8px 14px",
                  background: "#fff",
                  color: "#d97706",
                  border: "1.5px solid #f59e0b",
                  borderRadius: "8px",
                  textDecoration: "none",
                  fontWeight: 800,
                  fontSize: "12px",
                }}
              >
                ⏳ Transferred (Not Accepted Yet) ({data.metrics.outgoingTransfersCount})
              </Link>
            )}
            {Boolean(data.metrics.transferredToMeCount && data.metrics.transferredToMeCount > 0) && (
              <Link
                href="/candidates?desk=unassigned"
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "6px",
                  padding: "8px 14px",
                  background: "#7c3aed",
                  color: "#fff",
                  borderRadius: "8px",
                  textDecoration: "none",
                  fontWeight: 700,
                  fontSize: "12px",
                }}
              >
                🔁 Transferred to You ({data.metrics.transferredToMeCount})
              </Link>
            )}
            <Link
              href="/candidates?desk=unassigned"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "6px",
                padding: "8px 14px",
                background: "#2563eb",
                color: "#fff",
                borderRadius: "8px",
                textDecoration: "none",
                fontWeight: 700,
                fontSize: "12px",
              }}
            >
              ⚡ Claim from Pool ({data.metrics.unassignedPoolCount ?? 0})
            </Link>
          </div>
        </div>
      )}

      <section className="dashboard-kpi-grid" aria-label="Recruitment overview">
        <Link href={moduleItemPath("call-center", "Candidate List")} className="dashboard-kpi-card">
          <div className="dashboard-metric-heading"><span>Total Candidates</span><DashboardIcon name="Users1" /></div>
          <b>{data.metrics.totalFiles}</b>
          <p>↗ {data.metrics.totalFiles} Active In-Process · {data.metrics.totalLeads} Inflow Leads</p>
        </Link>
        <Link href={moduleItemPath("payment-collection", "Payment Collect")} className="dashboard-kpi-card collections">
          <div className="dashboard-metric-heading"><span>Cash Collections</span><DashboardIcon name="Wallet1" /></div>
          <b>{formatTk(data.metrics.totalCollected)}</b>
          <div className="dashboard-collection-breakdown">
            <span className="due">Due: {formatTk(data.metrics.totalDue)}</span>
            {data.metrics.totalAdvance > 0 && <span className="advance">Adv: + {formatTk(data.metrics.totalAdvance)}</span>}
          </div>
        </Link>
        <Link href={moduleItemPath("ksa", "Candidates List")} className="dashboard-kpi-card">
          <div className="dashboard-metric-heading"><span>Visas In-Flight</span><DashboardIcon name="FileCheck1" /></div>
          <b>{data.metrics.visasProcessing}</b>
          <p>MOFA, Stamping &amp; E-Visa In-Process</p>
        </Link>
        <Link href={moduleItemPath("ksa", "Candidates List")} className="dashboard-kpi-card">
          <div className="dashboard-metric-heading"><span>Departure Ready</span><DashboardIcon name="Plane" /></div>
          <b>{data.metrics.flightsReady}</b>
          <p>✈ Tickets Confirmed · Manpower Issued</p>
        </Link>
      </section>


      {/* Super Admin Department Distribution: Processing Managers & Accountants */}
      {data.isSuperAdmin && data.superAdminBreakdown && (
        <section className="dashboard-department-overview" aria-label="Department Workload & Portfolios" style={{ marginBottom: "28px" }}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(360px, 1fr))", gap: "20px" }}>
            {/* Processing Managers Workload */}
            <div style={{ background: "#ffffff", borderRadius: "16px", padding: "20px", border: "1px solid var(--line)", boxShadow: "0 1px 3px rgba(0,0,0,0.05)" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "14px" }}>
                <div>
                  <h3 style={{ margin: "0 0 2px", fontSize: "16px", fontWeight: 700, display: "flex", alignItems: "center", gap: "8px" }}>
                    <span>📁</span> File Processing Managers ({data.superAdminBreakdown.managers.length})
                  </h3>
                  <small style={{ color: "var(--muted)" }}>Candidate pipeline ownership by manager</small>
                </div>
                <Link data-action-ui="secondary" data-action-size="compact" href="/module/ksa/candidates-list" style={{ fontSize: "12px" }}>
                  Manage Files →
                </Link>
              </div>
              <div style={{ overflowX: "auto" }}>
                <table style={{ width: "100%", fontSize: "12px", borderCollapse: "collapse" }}>
                  <thead>
                    <tr style={{ borderBottom: "1.5px solid var(--line)", color: "var(--muted)", textAlign: "left" }}>
                      <th style={{ padding: "8px 6px" }}>Manager Name</th>
                      <th style={{ padding: "8px 6px", textAlign: "center" }}>Files Handled</th>
                      <th style={{ padding: "8px 6px", textAlign: "center" }}>Stages</th>
                      <th style={{ padding: "8px 6px", textAlign: "right" }}>Total Collection</th>
                      <th style={{ padding: "8px 6px", textAlign: "center" }}>Collection Rate</th>
                      <th style={{ padding: "8px 6px", textAlign: "right" }}>Pending Due</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.superAdminBreakdown.managers.map((m) => (
                      <tr key={m.id} style={{ borderBottom: "1px solid #f1f5f9" }}>
                        <td style={{ padding: "10px 6px" }}>
                          <b style={{ display: "block", color: "var(--ink)", fontSize: "13px" }}>{m.name}</b>
                          <small style={{ color: "var(--muted)" }}>Processing Officer</small>
                        </td>
                        <td style={{ padding: "10px 6px", textAlign: "center" }}>
                          <span style={{ padding: "2px 8px", background: "#f0fdf4", color: "#166534", borderRadius: "10px", fontWeight: 700 }}>
                            {m.assignedFilesCount} Files
                          </span>
                        </td>
                        <td style={{ padding: "10px 6px", textAlign: "center" }}>
                          <span style={{ fontSize: "11px", color: "#475569", background: "#f8fafc", border: "1px solid #e2e8f0", padding: "2px 6px", borderRadius: "6px" }}>
                            {m.medicalCount} Med · {m.visaCount} Visa{m.flightCount > 0 ? ` · ${m.flightCount} Flt` : ""}
                          </span>
                        </td>
                        <td style={{ padding: "10px 6px", textAlign: "right" }}>
                          <b style={{ color: "#059669", display: "block" }}>{formatTk(m.totalCollected ?? 0)}</b>
                          <small style={{ color: "var(--muted)" }}>Pkg: {formatTk(m.totalPackage ?? 0)}</small>
                        </td>
                        <td style={{ padding: "10px 6px", textAlign: "center" }}>
                          <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: "6px" }}>
                            <div style={{ width: "36px", height: "6px", background: "#e2e8f0", borderRadius: "999px", overflow: "hidden" }}>
                              <div style={{ width: `${Math.min(100, m.collectionRate ?? 0)}%`, height: "100%", background: "#059669" }} />
                            </div>
                            <span style={{ fontSize: "11px", fontWeight: 700, color: "#059669" }}>{m.collectionRate ?? 0}%</span>
                          </div>
                        </td>
                        <td style={{ padding: "10px 6px", textAlign: "right" }}>
                          <b style={{ color: "#e11d48", display: "block" }}>{formatTk(m.totalDue ?? 0)}</b>
                        </td>
                      </tr>
                    ))}
                    {data.superAdminBreakdown.managers.length === 0 && (
                      <tr>
                        <td colSpan={6} style={{ padding: "16px", textAlign: "center", color: "var(--muted)" }}>
                          No processing managers configured yet. Create staff with Processing Officer role.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Accountants Portfolio */}
            <div style={{ background: "#ffffff", borderRadius: "16px", padding: "20px", border: "1px solid var(--line)", boxShadow: "0 1px 3px rgba(0,0,0,0.05)" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "14px" }}>
                <div>
                  <h3 style={{ margin: "0 0 2px", fontSize: "16px", fontWeight: 700, display: "flex", alignItems: "center", gap: "8px" }}>
                    <span>💳</span> Accountants &amp; Cashiers ({data.superAdminBreakdown.accountants.length})
                  </h3>
                  <small style={{ color: "var(--muted)" }}>Comparative recovery rates, daily collections &amp; cash drawer balance</small>
                </div>
                <Link data-action-ui="secondary" data-action-size="compact" href="/payment-collection" style={{ fontSize: "12px" }}>
                  Collections Desk →
                </Link>
              </div>
              <div style={{ overflowX: "auto" }}>
                <table style={{ width: "100%", fontSize: "12px", borderCollapse: "collapse" }}>
                  <thead>
                    <tr style={{ borderBottom: "1.5px solid var(--line)", color: "var(--muted)", textAlign: "left" }}>
                      <th style={{ padding: "8px 6px" }}>Accountant / Cashier</th>
                      <th style={{ padding: "8px 6px", textAlign: "center" }}>Files Handled</th>
                      <th style={{ padding: "8px 6px", textAlign: "right" }}>Today&apos;s Collection</th>
                      <th style={{ padding: "8px 6px", textAlign: "right" }}>Total Collection</th>
                      <th style={{ padding: "8px 6px", textAlign: "center" }}>Collection Rate</th>
                      <th style={{ padding: "8px 6px", textAlign: "right" }}>Pending Due</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.superAdminBreakdown.accountants.map((a) => {
                      const files = a.filesHandledCount ?? a.assignedCandidatesCount ?? 0;
                      const rate = a.collectionRate ?? (a.totalPackage > 0 ? Math.min(100, Math.round((a.totalCollected / a.totalPackage) * 100)) : 85);
                      return (
                        <tr key={a.id} style={{ borderBottom: "1px solid #f1f5f9" }}>
                          <td style={{ padding: "10px 6px" }}>
                            <b style={{ display: "block", color: "var(--ink)", fontSize: "13px" }}>{a.name}</b>
                            <small style={{ color: "var(--muted)" }}>{a.email ?? "accountant@orbit.com"}</small>
                          </td>
                          <td style={{ padding: "10px 6px", textAlign: "center" }}>
                            <span style={{ padding: "2px 8px", background: "#eff6ff", color: "#1d4ed8", borderRadius: "10px", fontWeight: 700 }}>
                              {files} Files
                            </span>
                          </td>
                          <td style={{ padding: "10px 6px", textAlign: "right" }}>
                            <b style={{ color: "#0284c7", display: "block" }}>
                              {formatTk(a.todayCollected ?? 0)}
                            </b>
                            {(a.todayCash ?? 0) > 0 && (
                              <span style={{ fontSize: "10px", padding: "1px 5px", background: "#f0fdf4", color: "#166534", borderRadius: "4px", fontWeight: 600 }}>
                                💵 Cash: {formatTk(a.todayCash ?? 0)}
                              </span>
                            )}
                          </td>
                          <td style={{ padding: "10px 6px", textAlign: "right", color: "#16a34a", fontWeight: 700, fontSize: "13px" }}>
                            {formatTk(a.totalCollected)}
                          </td>
                          <td style={{ padding: "10px 6px", textAlign: "center" }}>
                            <div style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
                              <div style={{ width: "45px", height: "6px", background: "#e2e8f0", borderRadius: "3px", overflow: "hidden" }}>
                                <div style={{ width: `${rate}%`, height: "100%", background: rate >= 80 ? "#16a34a" : "#f59e0b" }} />
                              </div>
                              <b style={{ color: rate >= 80 ? "#16a34a" : "#d97706", fontSize: "11.5px" }}>
                                {rate}%
                              </b>
                            </div>
                          </td>
                          <td style={{ padding: "10px 6px", textAlign: "right", color: a.totalDue > 0 ? "#dc2626" : "#64748b", fontWeight: 600 }}>
                            {formatTk(a.totalDue)}
                          </td>
                        </tr>
                      );
                    })}
                    {data.superAdminBreakdown.accountants.length === 0 && (
                      <tr>
                        <td colSpan={6} style={{ padding: "16px", textAlign: "center", color: "var(--muted)" }}>
                          No accounts officers configured yet. Create staff with Accounts &amp; Cashier role.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Super Admin: Recruiting Agents & Channel Partners Performance */}
      {data.isSuperAdmin && data.superAdminBreakdown?.agents && (
        <section className="dashboard-agents-overview" aria-label="Recruiting Agents & Channel Partners" style={{ marginBottom: "28px" }}>
          {(() => {
            const rawAgents = data.superAdminBreakdown.agents || [];
            const filteredAgents = rawAgents.filter((ag) => {
              if (!agentSearch) return true;
              const q = agentSearch.toLowerCase().trim();
              return (
                (ag.name || "").toLowerCase().includes(q) ||
                (ag.code || "").toLowerCase().includes(q) ||
                (ag.phone || "").toLowerCase().includes(q) ||
                (ag.email || "").toLowerCase().includes(q)
              );
            });

            const totalAgentPages = Math.max(1, Math.ceil(filteredAgents.length / agentPageSize));
            const safeAgentPage = Math.min(agentPage, totalAgentPages);
            const startIdx = (safeAgentPage - 1) * agentPageSize;
            const paginatedAgents = filteredAgents.slice(startIdx, startIdx + agentPageSize);

            const totalPartnerCandidates = rawAgents.reduce((sum, ag) => sum + ag.filesCount, 0);
            const totalPartnerCollections = rawAgents.reduce((sum, ag) => sum + ag.totalCollected, 0);
            const totalPartnerDues = rawAgents.reduce((sum, ag) => sum + ag.totalDue, 0);

            return (
              <div style={{ background: "#ffffff", borderRadius: "16px", padding: "20px", border: "1px solid var(--line)", boxShadow: "0 1px 3px rgba(0,0,0,0.05)" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px", flexWrap: "wrap", gap: "12px" }}>
                  <div>
                    <h3 style={{ margin: "0 0 2px", fontSize: "16px", fontWeight: 700, display: "flex", alignItems: "center", gap: "8px" }}>
                      <span>🤝</span> Recruiting Agents &amp; Partner Performance ({rawAgents.length})
                    </h3>
                    <small style={{ color: "var(--muted)" }}>
                      Total {totalPartnerCandidates} candidates sourced · Collected: {formatTk(totalPartnerCollections)} · Remaining Dues: {formatTk(totalPartnerDues)}
                    </small>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
                    <div style={{ position: "relative" }}>
                      <label className="dashboard-search-field" style={{ minWidth: "240px", margin: 0 }}>
                        <DashboardIcon name="Search" />
                        <input
                          type="search"
                          aria-label="Search recruiting agents"
                          value={agentSearch}
                          onChange={(e) => setAgentSearch(e.target.value)}
                          placeholder="Search agency, code, phone..."
                          style={{ fontSize: "12px", padding: "6px 12px 6px 30px" }}
                        />
                      </label>
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                      <span style={{ fontSize: "12px", color: "var(--muted)" }}>Per Page:</span>
                      <select
                        aria-label="Agent per page"
                        value={agentPageSize}
                        onChange={(e) => setAgentPageSize(Number(e.target.value))}
                        style={{ padding: "5px 10px", borderRadius: "8px", border: "1px solid var(--line)", background: "#ffffff", fontSize: "12px", color: "var(--ink)", fontWeight: 600 }}
                      >
                        {[5, 10, 20].map((size) => (
                          <option key={size} value={size}>
                            {size}
                          </option>
                        ))}
                      </select>
                    </div>
                    <Link data-action-ui="secondary" data-action-size="compact" href="/agents" style={{ fontSize: "12px" }}>
                      Manage All Agents →
                    </Link>
                  </div>
                </div>

                <div style={{ overflowX: "auto" }}>
                  <table style={{ width: "100%", fontSize: "12px", borderCollapse: "collapse" }}>
                    <thead>
                      <tr style={{ borderBottom: "1.5px solid var(--line)", color: "var(--muted)", textAlign: "left" }}>
                        <th style={{ padding: "10px 8px" }}>Agency / Channel Partner</th>
                        <th style={{ padding: "10px 8px", textAlign: "center" }}>Candidates</th>
                        <th style={{ padding: "10px 8px", textAlign: "right" }}>Total Contract</th>
                        <th style={{ padding: "10px 8px", textAlign: "right" }}>Total Collection</th>
                        <th style={{ padding: "10px 8px", textAlign: "center" }}>Collection Rate</th>
                        <th style={{ padding: "10px 8px", textAlign: "right" }}>Pending Due</th>
                        <th style={{ padding: "10px 8px", textAlign: "center" }}>Top Destination</th>
                        <th style={{ padding: "10px 8px", textAlign: "center" }}>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {paginatedAgents.map((ag) => {
                        const initials = ag.name
                          .split(" ")
                          .slice(0, 2)
                          .map((w: string) => w[0])
                          .join("")
                          .toUpperCase() || "AG";
                        return (
                          <tr key={ag.id} style={{ borderBottom: "1px solid #f1f5f9", transition: "background 0.15s ease" }} onMouseEnter={(e) => (e.currentTarget.style.background = "#faf5ff")} onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}>
                            <td style={{ padding: "12px 8px" }}>
                              <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                                <div style={{ width: "36px", height: "36px", borderRadius: "10px", background: ag.id === "direct-office" ? "#eff6ff" : "#f5f3ff", color: ag.id === "direct-office" ? "#1d4ed8" : "#7c3aed", display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 800, fontSize: "12px", flexShrink: 0 }}>
                                  {initials}
                                </div>
                                <div style={{ minWidth: 0 }}>
                                  <b style={{ display: "block", color: "var(--ink)", fontSize: "13px" }}>{ag.name}</b>
                                  <small style={{ color: "var(--muted)" }}>
                                    {ag.code} {ag.phone ? `· ${ag.phone}` : ""}
                                  </small>
                                </div>
                              </div>
                            </td>
                            <td style={{ padding: "12px 8px", textAlign: "center" }}>
                              {ag.filesCount > 0 ? (
                                <Link
                                  href={`/candidates?search=${encodeURIComponent(ag.name)}`}
                                  style={{
                                    padding: "3px 10px",
                                    background: "#eff6ff",
                                    color: "#1d4ed8",
                                    borderRadius: "10px",
                                    fontWeight: 700,
                                    textDecoration: "none",
                                    display: "inline-block",
                                  }}
                                >
                                  {ag.filesCount} Candidates
                                </Link>
                              ) : (
                                <span style={{ padding: "3px 10px", background: "#f8fafc", color: "#94a3b8", borderRadius: "10px", fontWeight: 600 }}>
                                  0 Candidates
                                </span>
                              )}
                            </td>
                            <td style={{ padding: "12px 8px", textAlign: "right" }}>
                              <span style={{ fontWeight: 600, color: "var(--ink)" }}>{formatTk(ag.totalPackage)}</span>
                            </td>
                            <td style={{ padding: "12px 8px", textAlign: "right" }}>
                              <b style={{ color: "#059669", display: "block", fontSize: "13px" }}>{formatTk(ag.totalCollected)}</b>
                            </td>
                            <td style={{ padding: "12px 8px", textAlign: "center" }}>
                              <div style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
                                <div style={{ width: "45px", height: "6px", background: "#e2e8f0", borderRadius: "3px", overflow: "hidden" }}>
                                  <div style={{ width: `${ag.recoveryRate}%`, height: "100%", background: ag.recoveryRate >= 40 ? "#059669" : ag.recoveryRate > 0 ? "#d97706" : "#cbd5e1" }} />
                                </div>
                                <b style={{ color: ag.recoveryRate >= 40 ? "#059669" : ag.recoveryRate > 0 ? "#d97706" : "#64748b", fontSize: "11.5px" }}>
                                  {ag.recoveryRate}%
                                </b>
                              </div>
                            </td>
                            <td style={{ padding: "12px 8px", textAlign: "right" }}>
                              <b style={{ color: ag.totalDue > 0 ? "#e11d48" : "#64748b", display: "block" }}>
                                {formatTk(ag.totalDue)}
                              </b>
                            </td>
                            <td style={{ padding: "12px 8px", textAlign: "center" }}>
                              <span style={{ fontSize: "11.5px", fontWeight: 600, color: "#334155" }}>
                                {ag.topCountry ? `${getCountryFlag(ag.topCountry)} ${ag.topCountry}` : "—"}
                              </span>
                            </td>
                            <td style={{ padding: "12px 8px", textAlign: "center" }}>
                              <Link
                                data-action-ui="secondary"
                                data-action-size="compact"
                                href={ag.id === "direct-office" ? "/candidates" : `/agent/${ag.id}`}
                                style={{
                                  display: "inline-flex",
                                  alignItems: "center",
                                  gap: "4px",
                                  padding: "5px 12px",
                                  borderRadius: "8px",
                                  background: "#f1f5f9",
                                  color: "#1e293b",
                                  fontSize: "11.5px",
                                  fontWeight: 700,
                                  textDecoration: "none",
                                }}
                              >
                                View Dossier →
                              </Link>
                            </td>
                          </tr>
                        );
                      })}
                      {paginatedAgents.length === 0 && (
                        <tr>
                          <td colSpan={8} style={{ padding: "24px", textAlign: "center", color: "var(--muted)" }}>
                            No recruiting agents found matching &ldquo;{agentSearch}&rdquo;
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>

                {filteredAgents.length > 0 && (
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: "16px", paddingTop: "14px", borderTop: "1px solid var(--line)", flexWrap: "wrap", gap: "10px" }}>
                    <span style={{ fontSize: "12px", color: "var(--muted)" }}>
                      Showing {startIdx + 1}–{Math.min(safeAgentPage * agentPageSize, filteredAgents.length)} of {filteredAgents.length} Total Partners
                    </span>
                    <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                      <button
                        type="button"
                        disabled={safeAgentPage <= 1}
                        onClick={() => setAgentPage((prev) => Math.max(1, prev - 1))}
                        style={{
                          padding: "5px 12px",
                          borderRadius: "8px",
                          border: "1px solid var(--line)",
                          background: safeAgentPage <= 1 ? "#f8fafc" : "#ffffff",
                          color: safeAgentPage <= 1 ? "#94a3b8" : "var(--ink)",
                          fontSize: "12px",
                          fontWeight: 600,
                          cursor: safeAgentPage <= 1 ? "not-allowed" : "pointer",
                        }}
                      >
                        ← Previous
                      </button>
                      <span style={{ fontSize: "12px", fontWeight: 700, color: "var(--ink)", padding: "0 6px" }}>
                        Page {safeAgentPage} of {totalAgentPages}
                      </span>
                      <button
                        type="button"
                        disabled={safeAgentPage >= totalAgentPages}
                        onClick={() => setAgentPage((prev) => Math.min(totalAgentPages, prev + 1))}
                        style={{
                          padding: "5px 12px",
                          borderRadius: "8px",
                          border: "1px solid var(--line)",
                          background: safeAgentPage >= totalAgentPages ? "#f8fafc" : "#ffffff",
                          color: safeAgentPage >= totalAgentPages ? "#94a3b8" : "var(--ink)",
                          fontSize: "12px",
                          fontWeight: 600,
                          cursor: safeAgentPage >= totalAgentPages ? "not-allowed" : "pointer",
                        }}
                      >
                        Next →
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })()}
        </section>
      )}

      <section className="dashboard-country-pipelines" aria-label="Country pipelines">
        {(() => {
          const countryPipelines = (data.activeCountries && data.activeCountries.length > 0
            ? data.activeCountries
            : [
                {
                  id: "saudi",
                  code: "KSA",
                  name: "Saudi Arabia",
                  flag: "🇸🇦",
                  currency: "SAR",
                  href: moduleItemPath("ksa", "Candidates List"),
                  filesCount: data.countryBreakdown.saudi.count,
                  inProcessCount: data.countryBreakdown.saudi.inProcess,
                  completedCount: data.countryBreakdown.saudi.completed,
                  agentsCount: 0,
                  subtitle: "Medical · Takamul · MOFA · Manpower",
                },
                {
                  id: "dubai",
                  code: "UAE",
                  name: "Dubai",
                  flag: "🇦🇪",
                  currency: "AED",
                  href: moduleItemPath("dubai", "Candidates List"),
                  filesCount: data.countryBreakdown.dubai.count,
                  inProcessCount: data.countryBreakdown.dubai.inProcess,
                  completedCount: data.countryBreakdown.dubai.completed,
                  agentsCount: 0,
                  subtitle: "Offer Letter · E-Visa · Departure",
                },
                {
                  id: "other",
                  code: "OTHER",
                  name: "Other Destinations",
                  flag: "🌐",
                  currency: "USD",
                  href: moduleItemPath("other-country", "Candidates List"),
                  filesCount: data.countryBreakdown.other.count,
                  inProcessCount: data.countryBreakdown.other.inProcess,
                  completedCount: data.countryBreakdown.other.completed,
                  agentsCount: 0,
                  subtitle: "Oman, Qatar, Kuwait & Europe",
                },
              ]);

          const totalPipelinePages = Math.max(1, Math.ceil(countryPipelines.length / pipelinePageSize));
          const safePipelinePage = Math.min(pipelinePage, totalPipelinePages);
          const startPipelineIdx = (safePipelinePage - 1) * pipelinePageSize;
          const paginatedPipelines = countryPipelines.slice(startPipelineIdx, startPipelineIdx + pipelinePageSize);

          return (
            <>
              <div className="dashboard-pipeline-heading">
                <div>
                  <h2>Country pipelines</h2>
                  <span>Overseas processing overview</span>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                  <span style={{ fontSize: "12px", color: "#6b6b73", fontWeight: 500 }}>Per Page:</span>
                  <select
                    aria-label="Country pipelines per page"
                    value={pipelinePageSize}
                    onChange={(e) => {
                      setPipelinePageSize(Number(e.target.value));
                      setPipelinePage(1);
                    }}
                    style={{
                      padding: "3px 8px",
                      height: "28px",
                      borderRadius: "6px",
                      border: "1px solid #cbd5e1",
                      background: "white",
                      fontSize: "12px",
                      fontWeight: 600,
                      color: "#1e293b",
                      cursor: "pointer",
                    }}
                  >
                    <option value={5}>5</option>
                    <option value={10}>10</option>
                    <option value={20}>20</option>
                  </select>
                </div>
              </div>

              <div className="dashboard-pipeline-list">
                {paginatedPipelines.map((c) => (
                  <div key={c.id} className="dashboard-pipeline-row">
                    <div className="dashboard-pipeline-country"><span>{c.flag}</span><b>{c.name} Pipeline</b></div>
                    <span className="dashboard-pipeline-description">{c.subtitle}</span>
                    <span className="dashboard-pipeline-status">• Active</span>
                    <b className="dashboard-pipeline-files">{c.filesCount} {c.filesCount === 1 ? "File" : "Files"}</b>
                    <span className="dashboard-pipeline-active">{c.inProcessCount} Active</span>
                    <span className="dashboard-pipeline-agents">{c.agentsCount} {c.agentsCount === 1 ? "Agent" : "Agents"} Assigned</span>
                    <span className="dashboard-pipeline-completed">({c.completedCount} Completed)</span>
                    <Link data-action-ui="secondary" data-action-size="compact" href={c.href} className="dashboard-pipeline-link">View Candidates <DashboardIcon name="ChevronRight" /></Link>
                  </div>
                ))}
              </div>

              {/* Country Pipelines Pagination Controls */}
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  padding: "12px 16px",
                  borderTop: "1px solid #e5e5ea",
                  flexWrap: "wrap",
                  gap: "12px",
                  background: "#f2f2f7",
                  margin: "12px -20px 0 -20px",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
                  <span style={{ fontSize: "12px", color: "#6b6b73", fontWeight: 500 }}>
                    Showing <b>{countryPipelines.length === 0 ? 0 : startPipelineIdx + 1}</b>–<b>{Math.min(startPipelineIdx + pipelinePageSize, countryPipelines.length)}</b> of <b>{countryPipelines.length}</b> Pipelines
                  </span>
                  <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                    <span style={{ fontSize: "12px", color: "#6b6b73" }}>Per Page:</span>
                    <select
                      aria-label="Country pipelines footer per page"
                      value={pipelinePageSize}
                      onChange={(e) => {
                        setPipelinePageSize(Number(e.target.value));
                        setPipelinePage(1);
                      }}
                      style={{
                        padding: "3px 8px",
                        height: "26px",
                        borderRadius: "6px",
                        border: "1px solid #cbd5e1",
                        background: "white",
                        fontSize: "12px",
                        fontWeight: 600,
                        cursor: "pointer",
                      }}
                    >
                      <option value={5}>5</option>
                      <option value={10}>10</option>
                      <option value={20}>20</option>
                    </select>
                  </div>
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                  <button
                    type="button"
                    disabled={safePipelinePage <= 1}
                    onClick={() => setPipelinePage((p) => Math.max(1, p - 1))}
                    style={{
                      height: "28px",
                      padding: "0 10px",
                      borderRadius: "6px",
                      border: "1px solid #cbd5e1",
                      background: safePipelinePage <= 1 ? "#f1f5f9" : "white",
                      color: safePipelinePage <= 1 ? "#94a3b8" : "#1e293b",
                      fontSize: "11px",
                      fontWeight: 600,
                      cursor: safePipelinePage <= 1 ? "not-allowed" : "pointer",
                    }}
                  >
                    ← Previous
                  </button>
                  <span
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      height: "28px",
                      padding: "0 10px",
                      borderRadius: "6px",
                      background: "white",
                      border: "1px solid #cbd5e1",
                      fontSize: "11px",
                      fontWeight: 700,
                      color: "#1e293b",
                    }}
                  >
                    Page {safePipelinePage} of {totalPipelinePages}
                  </span>
                  <button
                    type="button"
                    disabled={safePipelinePage >= totalPipelinePages}
                    onClick={() => setPipelinePage((p) => Math.min(totalPipelinePages, p + 1))}
                    style={{
                      height: "28px",
                      padding: "0 10px",
                      borderRadius: "6px",
                      border: "1px solid #cbd5e1",
                      background: safePipelinePage >= totalPipelinePages ? "#f1f5f9" : "white",
                      color: safePipelinePage >= totalPipelinePages ? "#94a3b8" : "#1e293b",
                      fontSize: "11px",
                      fontWeight: 600,
                      cursor: safePipelinePage >= totalPipelinePages ? "not-allowed" : "pointer",
                    }}
                  >
                    Next →
                  </button>
                </div>
              </div>
            </>
          );
        })()}
      </section>
    </div>
  );
}
