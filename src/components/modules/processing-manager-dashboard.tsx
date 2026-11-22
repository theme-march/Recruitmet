"use client";

import React, { useState, useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Phone,
  Search,
  Check,
  X,
  Layers,
  Activity,
  Shield,
  FileText,
  Award,
  Plane,
  AlertTriangle,
  Clock,
  ArrowRight,
  UserCheck,
  CheckCircle2,
  FileCheck,
  Sparkles,
  ExternalLink,
  Users,
  Wallet,
  ArrowRightLeft,
  ChevronRight,
  Building2,
  Filter,
  BellRing,
} from "lucide-react";
import type { DashboardData } from "@/components/modules/dashboard";
import { toast } from "sonner";

export type StaffOfficerItem = {
  id: string;
  name: string;
  roleName: string;
};

export type ProcessingCountryCard = {
  countryName: string;
  countryCode: string;
  countryFlag: string;
  totalCandidates: number;
  totalPackage: number;
  totalPaid: number;
  totalDue: number;
  agents: Array<{
    name: string;
    code?: string;
    candidateCount: number;
    paid: number;
    due: number;
  }>;
  stages: {
    passport: number;
    medical: number;
    mofa: number;
    visa: number;
    manpower: number;
    flight: number;
  };
};

export type ProcessingCandidateItem = {
  id: string; // processing file ID
  fileNo: string;
  candidateId: string;
  candidateNo: string;
  fullName: string;
  phone: string;
  photo?: string | null;
  passportNo: string;
  passportExpiry?: string | null;
  passportStatus?: string | null;
  country: string;
  profession: string;
  company: string;
  agentName?: string | null;
  agentCode?: string | null;
  agentPhone?: string | null;
  currentStage: string;
  status: string;
  paid: number;
  packageCost: number;
  dueAmount: number;
  advanceAmount: number;
  updatedAt: string;
  openedAt?: string;
  assignedOfficerName?: string | null;
  assignedOfficerId?: string | null;
  medicalResult?: string | null;
  medicalCenter?: string | null;
  mofaNumber?: string | null;
  mofaStatus?: string | null;
  visaNumber?: string | null;
  visaStatus?: string | null;
  manpowerStatus?: string | null;
  policeStatus?: string | null;
  takamulStatus?: string | null;
  isPendingIncoming?: boolean;
  isPendingOutgoing?: boolean;
  transferId?: string | null;
  transferSenderName?: string | null;
  transferRecipientName?: string | null;
  transferReason?: string | null;
  deskCategory: "my" | "incoming" | "outgoing" | "pool";
};

export type ProcessingPortfolioData = {
  myCandidates: ProcessingCandidateItem[];
  incomingTransfers: ProcessingCandidateItem[];
  outgoingTransfers: ProcessingCandidateItem[];
  poolCandidates: ProcessingCandidateItem[];
  countryCards?: ProcessingCountryCard[];
  staffOfficers?: StaffOfficerItem[];
  metrics: {
    totalMyCandidates: number;
    passportCount: number;
    medicalCount: number;
    mofaCount: number;
    policeCount: number;
    visaCount: number;
    manpowerCount: number;
    flightCount: number;
    completedCount: number;
    incomingTransfersCount: number;
    outgoingTransfersCount: number;
    poolCount: number;
  };
  countryBreakdown: {
    saudi: { total: number; medical: number; visa: number; flight: number };
    dubai: { total: number; medical: number; visa: number; flight: number };
    other: { total: number; medical: number; visa: number; flight: number };
  };
};

function getCountryFlag(country: string) {
  const c = country.toLowerCase();
  if (c.includes("saudi") || c.includes("ksa")) return "🇸🇦";
  if (c.includes("dubai") || c.includes("uae") || c.includes("emirates")) return "🇦🇪";
  if (c.includes("oman")) return "🇴🇲";
  if (c.includes("qatar")) return "🇶🇦";
  if (c.includes("kuwait")) return "🇰🇼";
  if (c.includes("malaysia")) return "🇲🇾";
  if (c.includes("singapore")) return "🇸🇬";
  if (c.includes("romania")) return "🇷🇴";
  if (c.includes("italy")) return "🇮🇹";
  return "🌍";
}

function getCountryModuleUrl(country: string): string {
  const c = country.toLowerCase().trim();
  if (c.includes("saudi") || c.includes("ksa")) return "/module/ksa/candidates-list";
  if (c.includes("dubai") || c.includes("uae") || c.includes("emirates")) return "/module/dubai/candidates-list";
  if (c === "other" || c === "other country") return "/module/other-country/candidates-list";
  return `/module/${c.replace(/[^a-z0-9]+/g, "-")}/candidates-list`;
}

function getStageBadge(stage: string) {
  const s = (stage || "").toLowerCase();
  if (s.includes("passport")) {
    return { label: "Passport Entry", icon: "📘", bg: "#eff6ff", color: "#1d4ed8", border: "#bfdbfe" };
  }
  if (s.includes("medical")) {
    return { label: "Medical & GAMCA", icon: "🏥", bg: "#ecfdf5", color: "#047857", border: "#a7f3d0" };
  }
  if (s.includes("police")) {
    return { label: "Police Clearance", icon: "🛡️", bg: "#f0fdf4", color: "#15803d", border: "#bbf7d0" };
  }
  if (s.includes("payment")) {
    return { label: "Payment Stage", icon: "💵", bg: "#fefce8", color: "#a16207", border: "#fde047" };
  }
  if (s.includes("takamul")) {
    return { label: "Takamul Skill Test", icon: "🏅", bg: "#fdf4ff", color: "#a21caf", border: "#f5d0fe" };
  }
  if (s.includes("mofa") || s.includes("bio")) {
    return { label: "MOFA & Biometrics", icon: "🌐", bg: "#faf5ff", color: "#7e22ce", border: "#e9d5ff" };
  }
  if (s.includes("visa") || s.includes("offer")) {
    return { label: "Visa Stamping", icon: "📜", bg: "#f5f3ff", color: "#6d28d9", border: "#ddd6fe" };
  }
  if (s.includes("manpower") || s.includes("bmet")) {
    return { label: "BMET / Manpower", icon: "💼", bg: "#fff7ed", color: "#c2410c", border: "#fed7aa" };
  }
  if (s.includes("flight") || s.includes("ticket") || s.includes("departure")) {
    return { label: "Flight / Departure", icon: "✈️", bg: "#f0fdfa", color: "#0f766e", border: "#99f6e4" };
  }
  return { label: stage || "In Processing", icon: "●", bg: "#f8fafc", color: "#475569", border: "#e2e8f0" };
}

export function ProcessingManagerDashboard({
  data,
  portfolio,
}: {
  data: DashboardData;
  portfolio: ProcessingPortfolioData;
}) {
  const router = useRouter();
  const [deskTab, setDeskTab] = useState<"my" | "incoming" | "outgoing" | "pool">(
    portfolio.incomingTransfers.length > 0 ? "incoming" : "my"
  );
  const [stageFilter, setStageFilter] = useState<string>("all");
  const [countryFilter, setCountryFilter] = useState<string>("all");
  const [agentFilter, setAgentFilter] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [sortBy, setSortBy] = useState<"newest" | "name" | "oldest">("newest");
  const [actionLoading, setActionLoading] = useState<Record<string, boolean>>({});

  // Quick Transfer Modal State
  const [transferringCandidate, setTransferringCandidate] = useState<ProcessingCandidateItem | null>(null);
  const [targetOfficerId, setTargetOfficerId] = useState("");
  const [transferReason, setTransferReason] = useState("");
  const [submittingTransfer, setSubmittingTransfer] = useState(false);

  const now = new Date();
  const timeGreeting =
    now.getHours() < 12 ? "Good Morning" : now.getHours() < 17 ? "Good Afternoon" : "Good Evening";
  const todayFormatted = now.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });

  const formatTk = (amount: number) => `৳ ${(amount || 0).toLocaleString()}`;
  const phoneHref = (phone: string) => `tel:${(phone || "").replace(/[^+\d]/g, "")}`;

  // Accept incoming transfer
  const handleAcceptTransfer = async (transferId: string, candidateName: string) => {
    setActionLoading((prev) => ({ ...prev, [transferId]: true }));
    try {
      const res = await fetch(`/api/transfers/${transferId}/accept`, {
        method: "POST",
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.message || "Failed to accept candidate transfer.");
      toast.success(`✓ Accepted ${candidateName}! The file is now on your desk.`);
      router.refresh();
    } catch (err: any) {
      toast.error(err.message || "Error accepting transfer.");
    } finally {
      setActionLoading((prev) => ({ ...prev, [transferId]: false }));
    }
  };

  // Reject incoming transfer
  const handleRejectTransfer = async (transferId: string, candidateName: string) => {
    const reason = prompt(`Enter reason for returning ${candidateName}'s file to the sender:`) || "Returned by officer";
    setActionLoading((prev) => ({ ...prev, [transferId]: true }));
    try {
      const res = await fetch(`/api/transfers/${transferId}/reject`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.message || "Failed to reject transfer.");
      toast.info(`Transfer for ${candidateName} was returned.`);
      router.refresh();
    } catch (err: any) {
      toast.error(err.message || "Error rejecting transfer.");
    } finally {
      setActionLoading((prev) => ({ ...prev, [transferId]: false }));
    }
  };

  // Claim pool file
  const handleClaimFile = async (fileId: string, candidateName: string) => {
    setActionLoading((prev) => ({ ...prev, [fileId]: true }));
    try {
      const res = await fetch(`/api/files/${fileId}/claim`, {
        method: "POST",
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.message || "Failed to claim file.");
      toast.success(`✓ Claimed ${candidateName}! Candidate is now assigned to your desk.`);
      router.refresh();
    } catch (err: any) {
      toast.error(err.message || "Error claiming file.");
    } finally {
      setActionLoading((prev) => ({ ...prev, [fileId]: false }));
    }
  };

  // Quick Transfer Submit
  const handleTransferSubmit = async () => {
    if (!transferringCandidate || !targetOfficerId) {
      toast.error("Please select a target officer or unassigned pool.");
      return;
    }
    setSubmittingTransfer(true);
    try {
      const res = await fetch(`/api/files/${transferringCandidate.id}/transfer`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetOfficerId,
          reason: transferReason || "Workload rebalance by processing officer",
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.message || "Failed to initiate transfer.");
      toast.success(json.message || "Candidate file transferred successfully!");
      setTransferringCandidate(null);
      setTargetOfficerId("");
      setTransferReason("");
      router.refresh();
    } catch (err: any) {
      toast.error(err.message || "Failed to transfer candidate.");
    } finally {
      setSubmittingTransfer(false);
    }
  };

  // Choose list based on deskTab
  const currentList = useMemo(() => {
    switch (deskTab) {
      case "incoming":
        return portfolio.incomingTransfers;
      case "outgoing":
        return portfolio.outgoingTransfers;
      case "pool":
        return portfolio.poolCandidates;
      case "my":
      default:
        return portfolio.myCandidates;
    }
  }, [deskTab, portfolio]);

  // Unique lists for filter dropdowns
  const availableCountries = useMemo(() => {
    const list = [...new Set(currentList.map((c) => c.country).filter(Boolean))];
    return list.sort();
  }, [currentList]);

  const availableAgents = useMemo(() => {
    const list = [...new Set(currentList.map((c) => c.agentName || "Direct Office").filter(Boolean))];
    return list.sort();
  }, [currentList]);

  // Filtered & Sorted candidates
  const filteredCandidates = useMemo(() => {
    let list = [...currentList];

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      list = list.filter((c) =>
        [
          c.fullName,
          c.candidateNo,
          c.fileNo,
          c.phone,
          c.passportNo,
          c.profession,
          c.company,
          c.country,
          c.agentName,
          c.agentCode,
          c.currentStage,
        ].some((v) => (v || "").toLowerCase().includes(q))
      );
    }

    if (countryFilter !== "all") {
      list = list.filter((c) => c.country.toLowerCase() === countryFilter.toLowerCase());
    }

    if (stageFilter !== "all") {
      list = list.filter((c) => (c.currentStage || "").toLowerCase().includes(stageFilter.toLowerCase()));
    }

    if (agentFilter !== "all") {
      list = list.filter((c) => (c.agentName || "Direct Office").toLowerCase() === agentFilter.toLowerCase());
    }

    list.sort((a, b) => {
      if (sortBy === "name") return a.fullName.localeCompare(b.fullName);
      if (sortBy === "oldest") return new Date(a.updatedAt).getTime() - new Date(b.updatedAt).getTime();
      return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
    });

    return list;
  }, [currentList, searchQuery, countryFilter, stageFilter, agentFilter, sortBy]);

  const myTotalPaid = portfolio.myCandidates.reduce((sum, c) => sum + c.paid, 0);
  const myTotalPackage = portfolio.myCandidates.reduce((sum, c) => sum + c.packageCost, 0);
  const myTotalDue = Math.max(0, myTotalPackage - myTotalPaid);

  return (
    <div className="recruitment-dashboard">
      {/* 1. EXECUTIVE HERO HEADER (Matching Admin Dashboard Light Theme) */}
      <div className="dashboard-exec-hero">
        <div className="dashboard-welcome">
          <div className="dashboard-live-status">
            <span
              style={{
                display: "inline-block",
                width: "8px",
                height: "8px",
                borderRadius: "50%",
                background: "#10b981",
              }}
            />
            <span>{(data.userRole || "STAFF OPERATIONS").toUpperCase()} DESK</span>
            <small>· {data.officeName}</small>
          </div>
          <h1>{timeGreeting}, {data.userName}!</h1>
          <p>
            {todayFormatted} · Active Desk Candidate Processing, Overseas Visa Pipeline &amp; Operations
          </p>
        </div>
        <div className="dashboard-exec-ctas">
          <Link
            data-action-ui="secondary"
            data-action-size="normal"
            href="/payments"
            className="dashboard-action"
            title="Open Payment Collection Desk"
          >
            <Wallet size={15} /> Collections
          </Link>
          <Link
            data-action-ui="secondary"
            data-action-size="normal"
            href="/module/document/dubai-document"
            className="dashboard-action"
            title="Track Candidate Documents"
          >
            <FileCheck size={15} /> Documents
          </Link>
          <Link
            data-action-ui="secondary"
            data-action-size="normal"
            href="/agents"
            className="dashboard-action"
            title="View Working Agent Partners"
          >
            <Users size={15} /> Agents &amp; Channels
          </Link>
          <button
            type="button"
            data-action-ui="primary"
            data-action-size="normal"
            className="dashboard-action primary"
            onClick={() => {
              if (portfolio.incomingTransfers.length > 0) {
                setDeskTab("incoming");
                toast.info("Showing incoming candidate transfers.");
              } else if (portfolio.myCandidates.length > 0) {
                setTransferringCandidate(portfolio.myCandidates[0]);
              } else {
                toast.info("No candidates on desk to transfer.");
              }
            }}
            title="Review incoming or transfer candidate"
          >
            <ArrowRightLeft size={15} /> Transfer Desk
          </button>
        </div>
      </div>

      {/* 2. INCOMING TRANSFER ALERT BANNER (Theme-adjusted clean card style) */}
      {portfolio.incomingTransfers.length > 0 && (
        <div
          style={{
            background: "#ffffff",
            border: "1px solid #fed7aa",
            borderLeft: "4px solid #f59e0b",
            borderRadius: "14px",
            padding: "16px 20px",
            marginBottom: "20px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: "14px",
            boxShadow: "0 1px 3px rgba(0, 0, 0, 0.04)",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "14px" }}>
            <div
              style={{
                width: "40px",
                height: "40px",
                borderRadius: "10px",
                background: "#fff7ed",
                border: "1px solid #ffedd5",
                color: "#d97706",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
              }}
            >
              <BellRing size={20} />
            </div>
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap", marginBottom: "2px" }}>
                <h3 style={{ margin: 0, fontSize: "14.5px", fontWeight: 700, color: "#0f172a" }}>
                  {portfolio.incomingTransfers.length} Incoming Candidate Transfer{portfolio.incomingTransfers.length > 1 ? "s" : ""} to Review &amp; Accept
                </h3>
                <span
                  style={{
                    background: "#fef3c7",
                    color: "#92400e",
                    border: "1px solid #fde68a",
                    fontSize: "11px",
                    fontWeight: 700,
                    padding: "1px 8px",
                    borderRadius: "999px",
                  }}
                >
                  Action Required
                </span>
              </div>
              <p style={{ margin: 0, fontSize: "12.5px", color: "#64748b" }}>
                Colleagues transferred these candidate files to your desk. Accept them to begin medical, visa, and deployment operations.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setDeskTab("incoming");
              setStageFilter("all");
            }}
            style={{
              padding: "8px 16px",
              background: "#007aff",
              color: "#ffffff",
              border: "none",
              borderRadius: "8px",
              fontWeight: 700,
              fontSize: "12.5px",
              cursor: "pointer",
              boxShadow: "0 2px 4px rgba(0, 122, 255, 0.2)",
              display: "inline-flex",
              alignItems: "center",
              gap: "6px",
              transition: "all 0.15s ease",
            }}
          >
            <span>Review Incoming Transfers</span>
            <ArrowRight size={14} />
          </button>
        </div>
      )}

      {/* 3. TOP 4 METRIC CARDS (Exact Admin Dashboard 4-Card Style) */}
      <section className="dashboard-kpi-grid" aria-label="Processing Desk Overview">
        {/* Card 1: Total Candidates */}
        <div
          className="dashboard-kpi-card"
          onClick={() => {
            setDeskTab("my");
            setStageFilter("all");
            setCountryFilter("all");
          }}
          style={{ cursor: "pointer" }}
        >
          <div className="dashboard-metric-heading">
            <span>Total Candidates</span>
            <Users size={18} color="#007aff" />
          </div>
          <b>{portfolio.myCandidates.length}</b>
          <p>↗ {portfolio.myCandidates.length} Active Files on My Desk</p>
        </div>

        {/* Card 2: Cash Collections */}
        <Link href="/payments" className="dashboard-kpi-card collections">
          <div className="dashboard-metric-heading">
            <span>Cash Collections</span>
            <Wallet size={18} color="#007aff" />
          </div>
          <b>{formatTk(myTotalPaid)}</b>
          <div className="dashboard-collection-breakdown">
            <span className="due">Due: {formatTk(myTotalDue)}</span>
          </div>
        </Link>

        {/* Card 3: In Medical & MOFA */}
        <div
          className="dashboard-kpi-card"
          onClick={() => {
            setDeskTab("my");
            setStageFilter("medical");
          }}
          style={{ cursor: "pointer" }}
        >
          <div className="dashboard-metric-heading">
            <span>Visas In-Flight</span>
            <FileCheck size={18} color="#007aff" />
          </div>
          <b>{portfolio.metrics.medicalCount + portfolio.metrics.mofaCount}</b>
          <p>
            {portfolio.metrics.medicalCount > 0 ? `🏥 ${portfolio.metrics.medicalCount} Medical` : ""}
            {portfolio.metrics.medicalCount > 0 && portfolio.metrics.mofaCount > 0 ? " + " : ""}
            {portfolio.metrics.mofaCount > 0 ? `📜 ${portfolio.metrics.mofaCount} MOFA Stamped` : "Fitness & Verification"}
          </p>
        </div>

        {/* Card 4: Departure Ready */}
        <div
          className="dashboard-kpi-card"
          onClick={() => {
            setDeskTab("my");
            setStageFilter("flight");
          }}
          style={{ cursor: "pointer" }}
        >
          <div className="dashboard-metric-heading">
            <span>Departure Ready</span>
            <Plane size={18} color="#007aff" />
          </div>
          <b>{portfolio.metrics.flightCount + portfolio.metrics.manpowerCount}</b>
          <p>✈ {portfolio.metrics.flightCount} Flown/Ready · {portfolio.metrics.manpowerCount} BMET Done</p>
        </div>
      </section>

      {/* 4. MAIN CANDIDATE WORKSPACE & TABLE (Admin Theme Matching Image 2) */}
      <section className="dashboard-activity-section dashboard-candidate-workspace" aria-label="Processing Candidates Workspace">
        {/* TAB STRIP + TOOLS */}
        <div className="dashboard-activity-toolbar">
          <div className="dashboard-module-tabs" role="tablist" aria-label="Candidate Desks">
            <button
              type="button"
              role="tab"
              aria-selected={deskTab === "my"}
              className={deskTab === "my" ? "selected" : ""}
              onClick={() => {
                setDeskTab("my");
                setStageFilter("all");
              }}
            >
              <Users size={14} /> My Desk Candidates ({portfolio.myCandidates.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={deskTab === "incoming"}
              className={deskTab === "incoming" ? "selected" : ""}
              onClick={() => {
                setDeskTab("incoming");
                setStageFilter("all");
              }}
            >
              <BellRing size={14} /> Incoming Transfers ({portfolio.incomingTransfers.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={deskTab === "outgoing"}
              className={deskTab === "outgoing" ? "selected" : ""}
              onClick={() => {
                setDeskTab("outgoing");
                setStageFilter("all");
              }}
            >
              <Clock size={14} /> Transferred Out ({portfolio.outgoingTransfers.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={deskTab === "pool"}
              className={deskTab === "pool" ? "selected" : ""}
              onClick={() => {
                setDeskTab("pool");
                setStageFilter("all");
              }}
            >
              <Sparkles size={14} /> Unassigned Pool ({portfolio.poolCandidates.length})
            </button>
          </div>

          <div className="dashboard-module-tools">
            {/* Search Input */}
            <label className="dashboard-search-field">
              <Search size={14} />
              <input
                type="search"
                aria-label="Search candidates"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search candidates, passport, trade, agent..."
              />
            </label>

            {/* Country Filter */}
            {availableCountries.length > 1 && (
              <select
                aria-label="Filter country"
                value={countryFilter}
                onChange={(e) => setCountryFilter(e.target.value)}
                style={{
                  height: "36px",
                  borderRadius: "8px",
                  border: "1px solid #cbd5e1",
                  padding: "0 10px",
                  fontSize: "12.5px",
                  color: "#0f172a",
                  background: "#fff",
                  cursor: "pointer",
                }}
              >
                <option value="all">All Countries</option>
                {availableCountries.map((c) => (
                  <option key={c} value={c}>{getCountryFlag(c)} {c}</option>
                ))}
              </select>
            )}

            {/* Stage Filter */}
            <select
              aria-label="Filter recruitment stage"
              value={stageFilter}
              onChange={(e) => setStageFilter(e.target.value)}
              style={{
                height: "36px",
                borderRadius: "8px",
                border: "1px solid #cbd5e1",
                padding: "0 10px",
                fontSize: "12.5px",
                color: "#0f172a",
                background: "#fff",
                cursor: "pointer",
              }}
            >
              <option value="all">All Stages</option>
              <option value="passport">Passport Entry</option>
              <option value="medical">Medical &amp; GAMCA</option>
              <option value="mofa">MOFA &amp; Takamul</option>
              <option value="visa">Visa Stamping</option>
              <option value="manpower">BMET / Manpower</option>
              <option value="flight">Flight / Departure</option>
            </select>

            {/* Agent Filter */}
            {availableAgents.length > 1 && (
              <select
                aria-label="Filter channel partner"
                value={agentFilter}
                onChange={(e) => setAgentFilter(e.target.value)}
                style={{
                  height: "36px",
                  borderRadius: "8px",
                  border: "1px solid #cbd5e1",
                  padding: "0 10px",
                  fontSize: "12.5px",
                  color: "#0f172a",
                  background: "#fff",
                  cursor: "pointer",
                }}
              >
                <option value="all">All Agents / Channels</option>
                {availableAgents.map((ag) => (
                  <option key={ag} value={ag}>{ag}</option>
                ))}
              </select>
            )}

            {/* Reset Filters */}
            {(searchQuery || countryFilter !== "all" || stageFilter !== "all" || agentFilter !== "all") && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery("");
                  setCountryFilter("all");
                  setStageFilter("all");
                  setAgentFilter("all");
                }}
                style={{
                  height: "36px",
                  padding: "0 12px",
                  borderRadius: "8px",
                  border: "1px solid #cbd5e1",
                  background: "#f1f5f9",
                  color: "#475569",
                  fontSize: "12px",
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                Clear
              </button>
            )}
          </div>
        </div>

        {/* ACTIVE FILTER BANNER */}
        {(countryFilter !== "all" || agentFilter !== "all") && (
          <div
            style={{
              padding: "10px 20px",
              background: "#eff6ff",
              borderBottom: "1px solid #bfdbfe",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              fontSize: "12.5px",
              color: "#1d4ed8",
            }}
          >
            <span>
              Showing candidates filtered by:{" "}
              {countryFilter !== "all" && <b>Country: {countryFilter} </b>}
              {agentFilter !== "all" && <b>Channel: {agentFilter}</b>}
            </span>
            <button
              type="button"
              onClick={() => {
                setCountryFilter("all");
                setAgentFilter("all");
              }}
              style={{
                background: "transparent",
                border: "none",
                color: "#1d4ed8",
                fontWeight: 700,
                cursor: "pointer",
                fontSize: "12px",
              }}
            >
              ✕ Reset Filter
            </button>
          </div>
        )}

        {/* CANDIDATES TABLE */}
        <div
          className="desktop-dashboard-table country-design-table dashboard-files-table"
          style={{
            overflowX: "auto",
            WebkitOverflowScrolling: "touch",
          }}
        >
          <table
            style={{
              width: "100%",
              minWidth: "1480px",
              borderCollapse: "collapse",
              tableLayout: "fixed",
              textAlign: "left",
              fontSize: "13px",
            }}
          >
            <colgroup>
              <col style={{ width: "125px" }} />
              <col style={{ width: "230px" }} />
              <col style={{ width: "135px" }} />
              <col style={{ width: "165px" }} />
              <col style={{ width: "220px" }} />
              <col style={{ width: "185px" }} />
              <col style={{ width: "165px" }} />
              <col style={{ width: "220px" }} />
            </colgroup>
            <thead>
              <tr style={{ background: "#f2f2f7", borderTop: "1px solid #e5e5ea", borderBottom: "1px solid #e5e5ea", color: "#64748b", fontSize: "11px", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.5px" }}>
                <th style={{ padding: "12px 14px", width: "125px", whiteSpace: "nowrap" }}>
                  FILE / ID
                </th>
                <th style={{ padding: "12px 14px", width: "230px", whiteSpace: "nowrap" }}>
                  CANDIDATE DETAILS
                </th>
                <th style={{ padding: "12px 14px", width: "135px", whiteSpace: "nowrap" }}>
                  PASSPORT &amp; EXPR
                </th>
                <th style={{ padding: "12px 14px", width: "165px", whiteSpace: "nowrap" }}>
                  DESTINATION &amp; TRADE
                </th>
                <th style={{ padding: "12px 16px", width: "220px", whiteSpace: "nowrap" }}>
                  AGENT / CHANNEL
                </th>
                <th style={{ padding: "12px 16px", width: "185px", whiteSpace: "nowrap" }}>
                  CURRENT STAGE
                </th>
                <th style={{ padding: "12px 14px", width: "165px", whiteSpace: "nowrap" }}>
                  FINANCIAL LEDGER
                </th>
                <th style={{ padding: "12px 16px", width: "220px", textAlign: "right", whiteSpace: "nowrap" }}>
                  ACTIONS
                </th>
              </tr>
            </thead>
            <tbody>
              {filteredCandidates.length === 0 ? (
                <tr>
                  <td colSpan={8} className="country-design-empty" style={{ padding: "48px 16px", textAlign: "center", color: "#64748b" }}>
                    <div style={{ fontSize: "28px", marginBottom: "8px" }}>📂</div>
                    <p style={{ margin: "0 0 4px", fontWeight: 600, color: "#0f172a" }}>No candidates found</p>
                    <p style={{ margin: 0, fontSize: "12.5px" }}>
                      {searchQuery || countryFilter !== "all" || stageFilter !== "all"
                        ? "Try clearing the active search or filters."
                        : deskTab === "incoming"
                        ? "No incoming candidate transfers to review."
                        : deskTab === "pool"
                        ? "The unassigned pool is currently clear."
                        : "No candidates currently assigned to your desk."}
                    </p>
                  </td>
                </tr>
              ) : (
                filteredCandidates.map((c) => {
                  const stage = getStageBadge(c.currentStage);
                  const isSaudi = /saudi|ksa/i.test(c.country);
                  const flag = getCountryFlag(c.country);
                  const initials = (c.fullName || "CN")
                    .split(" ")
                    .filter(Boolean)
                    .map((p) => p[0])
                    .slice(0, 2)
                    .join("")
                    .toUpperCase();

                  return (
                    <tr
                      key={c.id}
                      style={{
                        borderBottom: "1px solid var(--line)",
                        transition: "background 0.15s ease",
                      }}
                      onMouseEnter={(e) => (e.currentTarget.style.background = "#fcfaff")}
                      onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
                    >
                      {/* 1. FILE / ID */}
                      <td style={{ padding: "12px 14px", whiteSpace: "nowrap" }}>
                        <Link
                          href={`/file/${c.id}`}
                          prefetch={true}
                          className="country-design-candidate-id dashboard-processing-file-id"
                          style={{
                            fontWeight: 800,
                            color: "#007aff",
                            textDecoration: "none",
                            fontSize: "12.5px",
                            display: "block",
                          }}
                        >
                          {c.fileNo}
                        </Link>
                        <small style={{ color: "var(--muted)", fontSize: "11px", fontWeight: 600 }}>{c.candidateNo}</small>
                      </td>

                      {/* 2. CANDIDATE DETAILS with avatar badge */}
                      <td style={{ padding: "12px 14px", width: "230px" }}>
                        <div style={{ display: "flex", alignItems: "center", gap: "10px", minWidth: 0 }}>
                          <span
                            style={{
                              width: "32px",
                              height: "32px",
                              borderRadius: "50%",
                              background: "#eff6ff",
                              color: "#007aff",
                              fontWeight: 700,
                              fontSize: "11.5px",
                              display: "inline-flex",
                              alignItems: "center",
                              justifyContent: "center",
                              flexShrink: 0,
                              border: "1px solid #dbeafe",
                            }}
                          >
                            {initials}
                          </span>
                          <div style={{ minWidth: 0, overflow: "hidden" }}>
                            <b style={{ color: "var(--ink)", fontSize: "13px", display: "block", lineHeight: "1.3", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }} title={c.fullName}>
                              {c.fullName}
                            </b>
                            {c.phone && (
                              <a
                                href={phoneHref(c.phone)}
                                style={{
                                  fontSize: "11px",
                                  color: "var(--muted)",
                                  textDecoration: "none",
                                  display: "inline-flex",
                                  alignItems: "center",
                                  gap: "3px",
                                  marginTop: "2px",
                                }}
                              >
                                <Phone size={10} /> {c.phone}
                              </a>
                            )}
                          </div>
                        </div>
                      </td>

                      {/* 3. PASSPORT */}
                      <td style={{ padding: "12px 14px", width: "135px", whiteSpace: "nowrap" }}>
                        <b style={{ color: "var(--ink)", fontSize: "12.5px", display: "block" }}>
                          {c.passportNo || "—"}
                        </b>
                        <small style={{ color: "var(--muted)", fontSize: "11px" }}>
                          {c.passportExpiry ? `Exp: ${c.passportExpiry}` : c.passportStatus || "In Office"}
                        </small>
                      </td>

                      {/* 4. DESTINATION & TRADE */}
                      <td style={{ padding: "12px 14px", width: "165px", whiteSpace: "nowrap" }}>
                        <span style={{ fontSize: "12.5px", fontWeight: 700, color: "var(--ink)", display: "flex", alignItems: "center", gap: "5px" }}>
                          <span>{flag}</span> {c.country}
                        </span>
                        <small style={{ fontSize: "11px", color: "var(--muted)", display: "block", marginTop: "2px" }}>
                          {c.profession || "General Trade"}
                        </small>
                      </td>

                      {/* 5. AGENT / CHANNEL */}
                      <td style={{ padding: "12px 16px", width: "220px", maxWidth: "220px", overflow: "hidden" }}>
                        <div style={{ display: "flex", flexDirection: "column", gap: "3px", maxWidth: "200px" }}>
                          <span
                            style={{
                              fontWeight: 600,
                              color: "#334155",
                              fontSize: "12.5px",
                              whiteSpace: "nowrap",
                              overflow: "hidden",
                              textOverflow: "ellipsis",
                              display: "block",
                              lineHeight: "1.3",
                            }}
                            title={c.agentName || "Direct Office"}
                          >
                            🤝 {c.agentName || "Direct Office"}
                          </span>
                          {c.agentCode && (
                            <span
                              style={{
                                display: "inline-block",
                                alignSelf: "flex-start",
                                padding: "1px 6px",
                                borderRadius: "4px",
                                background: "#f1f5f9",
                                color: "#64748b",
                                fontSize: "10.5px",
                                fontWeight: 700,
                              }}
                            >
                              {c.agentCode}
                            </span>
                          )}
                        </div>
                      </td>

                      {/* 6. CURRENT STAGE */}
                      <td style={{ padding: "12px 16px", width: "185px", minWidth: "175px", whiteSpace: "nowrap" }}>
                        <span
                          className="country-design-stage dashboard-processing-stage"
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: "6px",
                            padding: "5px 11px",
                            borderRadius: "7px",
                            background: stage.bg,
                            color: stage.color,
                            border: `1px solid ${stage.border}`,
                            fontSize: "11.5px",
                            fontWeight: 700,
                            whiteSpace: "nowrap",
                            boxShadow: "0 1px 2px rgba(0,0,0,0.03)",
                          }}
                        >
                          <span style={{ fontSize: "13px" }}>{stage.icon}</span> <span>{stage.label}</span>
                        </span>
                      </td>

                      {/* 7. FINANCIAL LEDGER */}
                      <td style={{ padding: "12px 14px", whiteSpace: "nowrap" }}>
                        <div className="country-design-cell financial dashboard-processing-ledger">
                          <b style={{ fontSize: "12.5px", color: "#059669", display: "block" }}>
                            {formatTk(c.paid)}
                          </b>
                          {c.dueAmount > 0 ? (
                            <small className="country-design-due" style={{ fontSize: "11px", color: "#dc2626", fontWeight: 700 }}>
                              Due: {formatTk(c.dueAmount)}
                            </small>
                          ) : (
                            <small className="dashboard-processing-advance" style={{ fontSize: "11px", color: "#7c3aed", fontWeight: 700 }}>
                              + {formatTk(c.advanceAmount)} Adv
                            </small>
                          )}
                        </div>
                      </td>

                      {/* 8. ACTIONS */}
                      <td style={{ padding: "12px 16px", textAlign: "right", whiteSpace: "nowrap" }}>
                        {deskTab === "incoming" ? (
                          <div style={{ display: "inline-flex", gap: "8px", justifyContent: "flex-end", alignItems: "center", whiteSpace: "nowrap" }}>
                            <button
                              type="button"
                              disabled={actionLoading[c.transferId || c.id]}
                              onClick={() => handleAcceptTransfer(c.transferId || c.id, c.fullName)}
                              style={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: "5px",
                                padding: "6px 14px",
                                borderRadius: "7px",
                                background: "#16a34a",
                                color: "#ffffff",
                                border: "none",
                                fontSize: "12px",
                                fontWeight: 700,
                                cursor: "pointer",
                                boxShadow: "0 1px 3px rgba(22, 163, 74, 0.25)",
                                whiteSpace: "nowrap",
                                flexShrink: 0,
                                transition: "all 0.15s ease",
                              }}
                            >
                              <Check size={14} /> <span>Accept</span>
                            </button>
                            <button
                              type="button"
                              disabled={actionLoading[c.transferId || c.id]}
                              onClick={() => handleRejectTransfer(c.transferId || c.id, c.fullName)}
                              style={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: "5px",
                                padding: "6px 12px",
                                borderRadius: "7px",
                                background: "#ffffff",
                                color: "#dc2626",
                                border: "1px solid #fca5a5",
                                fontSize: "12px",
                                fontWeight: 600,
                                cursor: "pointer",
                                whiteSpace: "nowrap",
                                flexShrink: 0,
                                transition: "all 0.15s ease",
                              }}
                            >
                              <X size={14} /> <span>Return</span>
                            </button>
                          </div>
                        ) : deskTab === "pool" ? (
                          <button
                            type="button"
                            disabled={actionLoading[c.id]}
                            onClick={() => handleClaimFile(c.id, c.fullName)}
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              gap: "5px",
                              padding: "6px 14px",
                              borderRadius: "7px",
                              background: "#007aff",
                              color: "#fff",
                              border: "none",
                              fontSize: "12px",
                              fontWeight: 700,
                              cursor: "pointer",
                              boxShadow: "0 1px 3px rgba(0, 122, 255, 0.25)",
                              whiteSpace: "nowrap",
                              flexShrink: 0,
                            }}
                          >
                            <Sparkles size={13} /> <span>Claim File</span>
                          </button>
                        ) : (
                          <div style={{ display: "inline-flex", gap: "6px", alignItems: "center", justifyContent: "flex-end", whiteSpace: "nowrap" }}>
                            <Link
                              href={`/file/${c.id}`}
                              prefetch={true}
                              data-action-ui="secondary"
                              data-action-size="compact"
                              className="country-design-dossier"
                              style={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: "5px",
                                padding: "6px 14px",
                                borderRadius: "7px",
                                background: "#007aff",
                                color: "#ffffff",
                                textDecoration: "none",
                                fontSize: "12px",
                                fontWeight: 700,
                                boxShadow: "0 1px 3px rgba(0, 122, 255, 0.25)",
                                whiteSpace: "nowrap",
                                flexShrink: 0,
                              }}
                            >
                              <span>Open Dossier</span> <ArrowRight size={13} />
                            </Link>

                            <Link
                              href={`/payments?fileId=${c.id}`}
                              style={{
                                width: "32px",
                                height: "32px",
                                borderRadius: "7px",
                                background: "#f8fafc",
                                border: "1px solid #cbd5e1",
                                color: "#334155",
                                textDecoration: "none",
                                display: "inline-flex",
                                alignItems: "center",
                                justifyContent: "center",
                                flexShrink: 0,
                              }}
                              title="Record Candidate Payment"
                            >
                              <Wallet size={13} />
                            </Link>

                            <button
                              type="button"
                              onClick={() => setTransferringCandidate(c)}
                              style={{
                                width: "32px",
                                height: "32px",
                                borderRadius: "7px",
                                background: "#f8fafc",
                                border: "1px solid #cbd5e1",
                                color: "#334155",
                                display: "inline-flex",
                                alignItems: "center",
                                justifyContent: "center",
                                cursor: "pointer",
                                flexShrink: 0,
                              }}
                              title="Transfer Candidate to another officer or pool"
                            >
                              <ArrowRightLeft size={13} />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* TABLE FOOTER */}
        <div
          className="dashboard-table-summary"
          style={{
            padding: "12px 20px",
            borderTop: "1px solid var(--line)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            fontSize: "12px",
            color: "var(--muted)",
            background: "#fafafb",
          }}
        >
          <span>
            Showing <b>{filteredCandidates.length}</b> of <b>{currentList.length}</b> candidates in this view
          </span>
          <span style={{ fontSize: "11.5px" }}>
            Processing Officer: <b style={{ color: "var(--ink)" }}>{data.userName}</b>
          </span>
        </div>
      </section>

      {/* 5. COUNTRY CARDS SECTION: Countries this Processing Officer Works With (Positioned below candidates table) */}
      {portfolio.countryCards && portfolio.countryCards.length > 0 && (
        <section style={{ marginTop: "24px", marginBottom: "24px" }} aria-label="Destination Countries Summary">
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "12px" }}>
            <div>
              <h2 style={{ fontSize: "16px", fontWeight: 700, margin: 0, color: "#0f172a" }}>
                🌍 Active Destination Countries ({portfolio.countryCards.length})
              </h2>
              <p style={{ fontSize: "12.5px", color: "#64748b", margin: "2px 0 0" }}>
                Candidate count, working agent partners, and financial tracking for your assigned countries
              </p>
            </div>
            {countryFilter !== "all" && (
              <button
                type="button"
                onClick={() => setCountryFilter("all")}
                style={{
                  fontSize: "12px",
                  fontWeight: 600,
                  color: "#007aff",
                  background: "transparent",
                  border: "none",
                  cursor: "pointer",
                }}
              >
                ✕ Show All Countries
              </button>
            )}
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fill, minmax(360px, 1fr))",
              gap: "16px",
            }}
          >
            {portfolio.countryCards.map((c) => {
              const isSelected = countryFilter.toLowerCase() === c.countryName.toLowerCase();
              return (
                <div
                  key={c.countryName}
                  style={{
                    background: "#ffffff",
                    borderRadius: "16px",
                    border: isSelected ? "2px solid #2563eb" : "1px solid #e2e8f0",
                    padding: "20px",
                    boxShadow: isSelected ? "0 4px 16px rgba(37, 99, 235, 0.12)" : "0 1px 3px rgba(0,0,0,0.04)",
                    transition: "all 0.15s ease",
                    display: "flex",
                    flexDirection: "column",
                    height: "100%",
                  }}
                >
                  {/* Card Header */}
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "14px" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                      <span style={{ fontSize: "24px" }}>{c.countryFlag}</span>
                      <div>
                        <h3 style={{ margin: 0, fontSize: "15px", fontWeight: 700, color: "#0f172a" }}>
                          {c.countryName}
                        </h3>
                        <span style={{ fontSize: "12px", color: "#64748b" }}>
                          Code: {c.countryCode} · {c.agents.length} Channel Partner{c.agents.length > 1 ? "s" : ""}
                        </span>
                      </div>
                    </div>
                    <span
                      style={{
                        padding: "4px 10px",
                        borderRadius: "999px",
                        background: "#eff6ff",
                        color: "#2563eb",
                        fontWeight: 700,
                        fontSize: "12px",
                        border: "1px solid #dbeafe",
                      }}
                    >
                      {c.totalCandidates} {c.totalCandidates === 1 ? "File" : "Files"}
                    </span>
                  </div>

                  {/* Financial Calculation Box */}
                  <div
                    style={{
                      background: "#f8fafc",
                      border: "1px solid #e2e8f0",
                      borderRadius: "12px",
                      padding: "12px 14px",
                      marginBottom: "14px",
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: "12px", color: "#64748b", marginBottom: "8px" }}>
                      <span>Contract Package Value:</span>
                      <b style={{ color: "#0f172a", fontSize: "12.5px" }}>{formatTk(c.totalPackage)} BDT</b>
                    </div>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderTop: "1px solid #f1f5f9", paddingTop: "8px" }}>
                      <div>
                        <span style={{ fontSize: "11px", color: "#64748b", display: "block" }}>Paid / Collected</span>
                        <b style={{ color: "#059669", fontSize: "14px" }}>{formatTk(c.totalPaid)}</b>
                      </div>
                      <div style={{ textAlign: "right" }}>
                        <span style={{ fontSize: "11px", color: "#64748b", display: "block" }}>Remaining Due</span>
                        <b style={{ color: "#e11d48", fontSize: "14px" }}>{formatTk(c.totalDue)}</b>
                      </div>
                    </div>
                  </div>

                  {/* Working Agents for this Country - flex: 1 keeps card content balanced while pushing bottom flush */}
                  <div style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "flex-start", marginBottom: "16px" }}>
                    <div style={{ fontSize: "11px", fontWeight: 700, color: "#64748b", textTransform: "uppercase", letterSpacing: "0.5px", marginBottom: "8px" }}>
                      🤝 Working Agents &amp; Channels
                    </div>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: "6px", alignContent: "flex-start" }}>
                      {c.agents.length > 0 ? (
                        c.agents.map((ag) => (
                          <span
                            key={ag.name}
                            style={{
                              padding: "4px 9px",
                              borderRadius: "6px",
                              background: "#f8fafc",
                              border: "1px solid #e2e8f0",
                              fontSize: "11.5px",
                              color: "#334155",
                              display: "inline-flex",
                              alignItems: "center",
                              gap: "4px",
                            }}
                          >
                            <span style={{ fontWeight: 600, color: "#0f172a" }}>{ag.name}</span>
                            {ag.code ? <span style={{ color: "#64748b", fontSize: "10.5px" }}>({ag.code})</span> : null}
                            <span style={{ color: "#2563eb", fontWeight: 700, marginLeft: "2px" }}>
                              · {ag.candidateCount} {ag.candidateCount === 1 ? "file" : "files"}
                            </span>
                          </span>
                        ))
                      ) : (
                        <span style={{ fontSize: "11.5px", color: "#94a3b8", fontStyle: "italic" }}>
                          No specific agents registered yet
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Stage Milestones */}
                  <div style={{ display: "flex", gap: "6px", flexWrap: "wrap", marginBottom: "16px", paddingTop: "12px", borderTop: "1px dashed #e2e8f0" }}>
                    <span style={{ padding: "4px 8px", borderRadius: "6px", background: "#ecfdf5", color: "#047857", fontSize: "11px", fontWeight: 600 }}>
                      🏥 {c.stages.medical} Medical
                    </span>
                    <span style={{ padding: "4px 8px", borderRadius: "6px", background: "#f5f3ff", color: "#6d28d9", fontSize: "11px", fontWeight: 600 }}>
                      📜 {c.stages.visa + c.stages.mofa} Visa/MOFA
                    </span>
                    <span style={{ padding: "4px 8px", borderRadius: "6px", background: "#fff7ed", color: "#c2410c", fontSize: "11px", fontWeight: 600 }}>
                      💼 {c.stages.manpower} Manpower
                    </span>
                    <span style={{ padding: "4px 8px", borderRadius: "6px", background: "#f0fdfa", color: "#0f766e", fontSize: "11px", fontWeight: 600 }}>
                      ✈️ {c.stages.flight} Ready
                    </span>
                  </div>

                  {/* Country Candidates Link Button - Pinned to bottom with marginTop: auto */}
                  <Link
                    href={getCountryModuleUrl(c.countryName)}
                    style={{
                      width: "100%",
                      padding: "11px 16px",
                      borderRadius: "10px",
                      border: "none",
                      background: "linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%)",
                      color: "#ffffff",
                      fontSize: "13px",
                      fontWeight: 600,
                      textDecoration: "none",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: "8px",
                      boxShadow: "0 2px 6px rgba(37, 99, 235, 0.25)",
                      transition: "all 0.15s ease",
                      marginTop: "auto",
                      cursor: "pointer",
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.background = "linear-gradient(135deg, #1d4ed8 0%, #1e40af 100%)";
                      e.currentTarget.style.boxShadow = "0 4px 12px rgba(37, 99, 235, 0.35)";
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.background = "linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%)";
                      e.currentTarget.style.boxShadow = "0 2px 6px rgba(37, 99, 235, 0.25)";
                    }}
                  >
                    <span>{c.countryName} Candidates</span>
                    <ArrowRight size={15} />
                  </Link>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* 6. INTERACTIVE QUICK TRANSFER MODAL */}
      {transferringCandidate && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(15, 23, 42, 0.45)",
            backdropFilter: "blur(4px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 9999,
            padding: "16px",
          }}
        >
          <div
            style={{
              background: "#ffffff",
              borderRadius: "16px",
              maxWidth: "480px",
              width: "100%",
              padding: "24px",
              boxShadow: "0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 10px 10px -5px rgba(0, 0, 0, 0.04)",
              border: "1px solid #e2e8f0",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "16px" }}>
              <h3 style={{ margin: 0, fontSize: "16px", fontWeight: 700, color: "#0f172a" }}>
                🔄 Transfer Candidate File
              </h3>
              <button
                type="button"
                onClick={() => setTransferringCandidate(null)}
                style={{ background: "transparent", border: "none", cursor: "pointer", fontSize: "18px", color: "#64748b" }}
              >
                ✕
              </button>
            </div>

            <div style={{ padding: "12px 14px", background: "#f8fafc", borderRadius: "8px", border: "1px solid #e2e8f0", marginBottom: "16px" }}>
              <b style={{ color: "#0f172a", fontSize: "14px", display: "block" }}>{transferringCandidate.fullName}</b>
              <span style={{ fontSize: "12px", color: "#64748b" }}>
                File: {transferringCandidate.fileNo} · {transferringCandidate.country} · Stage: {transferringCandidate.currentStage}
              </span>
            </div>

            <div style={{ marginBottom: "16px" }}>
              <label style={{ display: "block", fontSize: "12.5px", fontWeight: 700, color: "#334155", marginBottom: "6px" }}>
                Select Target Processing Officer *
              </label>
              <select
                aria-label="Target officer"
                value={targetOfficerId}
                onChange={(e) => setTargetOfficerId(e.target.value)}
                style={{
                  width: "100%",
                  height: "38px",
                  borderRadius: "8px",
                  border: "1px solid #cbd5e1",
                  padding: "0 10px",
                  fontSize: "13px",
                  color: "#0f172a",
                  background: "#fff",
                }}
              >
                <option value="">-- Choose Processing Officer --</option>
                {portfolio.staffOfficers &&
                  portfolio.staffOfficers.map((officer) => (
                    <option key={officer.id} value={officer.id}>
                      {officer.name} ({officer.roleName})
                    </option>
                  ))}
                <option value="pool">⚡ Release to Unassigned Pool (Any Officer can claim)</option>
              </select>
            </div>

            <div style={{ marginBottom: "20px" }}>
              <label style={{ display: "block", fontSize: "12.5px", fontWeight: 700, color: "#334155", marginBottom: "6px" }}>
                Transfer Reason / Note (Optional)
              </label>
              <textarea
                rows={3}
                value={transferReason}
                onChange={(e) => setTransferReason(e.target.value)}
                placeholder="e.g., Workload rebalancing, destination specialized officer, etc."
                style={{
                  width: "100%",
                  borderRadius: "8px",
                  border: "1px solid #cbd5e1",
                  padding: "8px 10px",
                  fontSize: "13px",
                  color: "#0f172a",
                  boxSizing: "border-box",
                }}
              />
            </div>

            <div style={{ display: "flex", justifyContent: "flex-end", gap: "10px" }}>
              <button
                type="button"
                onClick={() => setTransferringCandidate(null)}
                style={{
                  padding: "8px 14px",
                  borderRadius: "8px",
                  border: "1px solid #cbd5e1",
                  background: "#f1f5f9",
                  color: "#475569",
                  fontSize: "12.5px",
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={submittingTransfer || !targetOfficerId}
                onClick={handleTransferSubmit}
                style={{
                  padding: "8px 16px",
                  borderRadius: "8px",
                  border: "none",
                  background: "#007aff",
                  color: "#ffffff",
                  fontSize: "12.5px",
                  fontWeight: 700,
                  cursor: "pointer",
                  opacity: submittingTransfer || !targetOfficerId ? 0.6 : 1,
                }}
              >
                {submittingTransfer ? "Transferring..." : "Confirm Transfer →"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
