"use client";

import { useState, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { AgentsDesignIcon } from "@/components/layout/agents-design-icon";
import { CountryDesignIcon } from "@/components/layout/country-design-icon";
import { Download, X, Shuffle, Eye } from "lucide-react";
import Link from "next/link";
import { toast } from "sonner";
import styles from "./staff-performance.module.css";

type ProcessingOfficer = {
  id: string;
  name: string;
  email: string;
  phone?: string;
  status: string;
  role: string;
  office: string;
  lastLoginAt: string | null;
  totalAssigned: number;
  activeFiles: number;
  completedFiles: number;
  delayedFiles: number;
  stageCounts: Record<string, number>;
  files: {
    id: string;
    fileNo: string;
    candidateId: string;
    candidateName: string;
    candidatePhone: string;
    passportNo: string;
    country: string;
    currentStage: string;
    status: string;
    openedAt: string;
    updatedAt: string;
    daysInStage: number;
    isDelayed: boolean;
  }[];
};

type AccountsStaff = {
  id: string;
  name: string;
  email: string;
  phone?: string;
  status: string;
  role: string;
  office: string;
  lastLoginAt: string | null;
  assignedCandidatesCount: number;
  totalCollectedRange: number;
  todayCollected: number;
  cashAmount: number;
  bankAmount: number;
  receiptsCount: number;
  recentPayments: {
    id: string;
    paymentNo: string;
    invoiceNo?: string;
    candidateName: string;
    amount: number;
    currency: string;
    method: string;
    status: string;
    collectedAt: string;
  }[];
  priceAuditLogs: {
    id: string;
    action: string;
    recordId: string;
    createdAt: string;
    oldValue: any;
    newValue: any;
  }[];
};

type FrontDeskStaff = {
  id: string;
  name: string;
  email: string;
  phone?: string;
  status: string;
  role: string;
  office: string;
  lastLoginAt: string | null;
  totalCallsMade: number;
  totalTalkTimeSec: number;
  candidatesCreated: number;
  assignedLeadsCount: number;
  convertedLeadsCount: number;
  overdueFollowUps: number;
  recentCalls: {
    id: string;
    leadName: string;
    phone: string;
    durationSec: number;
    outcome: string;
    note?: string;
    createdAt: string;
  }[];
};

type PerformanceData = {
  summary: {
    totalActiveCandidates: number;
    totalProcessingFiles: number;
    totalDelayedFiles: number;
    todayActionsCount: number;
    rangeActionsCount?: number;
    todayCollectedAmount: number;
    rangeCollectedAmount?: number;
  };
  processingOfficers: ProcessingOfficer[];
  accountsStaff: AccountsStaff[];
  frontDeskStaff: FrontDeskStaff[];
  allStaffUsers: { id: string; name: string; role: string; appRole: string }[];
  liveActivityFeed: {
    id: string;
    userName: string;
    userRole: string;
    module: string;
    action: string;
    summary: string;
    createdAt: string;
  }[];
  offices: { id: string; name: string; code: string; city: string | null }[];
};

export function StaffPerformancePanel() {
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<"processing" | "accounts" | "frontdesk" | "feed">("processing");
  const [dateRange, setDateRange] = useState<"today" | "7d" | "30d" | "all">("today");
  const [searchQuery, setSearchQuery] = useState("");
  const [pageSize, setPageSize] = useState<number>(10);
  const [page, setPage] = useState<number>(1);

  // Reset page when tab or dateRange changes
  useEffect(() => {
    setPage(1);
  }, [activeTab, dateRange]);

  // Inspecting specific officer files modal
  const [selectedOfficer, setSelectedOfficer] = useState<ProcessingOfficer | null>(null);
  const [officerModalSearch, setOfficerModalSearch] = useState("");

  // Inspecting specific accountant receipts modal
  const [selectedAccountant, setSelectedAccountant] = useState<AccountsStaff | null>(null);
  const [accountantModalSearch, setAccountantModalSearch] = useState("");
  const [accountantModalMethodFilter, setAccountantModalMethodFilter] = useState<"ALL" | "CASH" | "BANK">("ALL");

  // Reassignment Modal state
  const [reassignModal, setReassignModal] = useState<{
    fileId?: string;
    fileNo?: string;
    candidateName?: string;
    currentOfficerId?: string;
  } | null>(null);
  const [targetOfficerId, setTargetOfficerId] = useState("");

  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: ["staff-performance", dateRange, searchQuery],
    queryFn: async (): Promise<PerformanceData> => {
      const sp = new URLSearchParams();
      sp.set("dateRange", dateRange);
      if (searchQuery.trim()) sp.set("q", searchQuery.trim());

      const res = await fetch(`/api/admin/staff-performance?${sp.toString()}`);
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.message || err.error || "Failed to load staff performance data");
      }
      const json = await res.json();
      return json.data;
    },
    staleTime: 15_000,
  });

  const reassignMutation = useMutation({
    mutationFn: async ({ fileId, newUserId }: { fileId: string; newUserId: string }) => {
      const res = await fetch("/api/admin/staff-performance", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          actionType: "REASSIGN_FILE",
          recordId: fileId,
          newUserId,
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.message || err.error || "Failed to reassign file");
      }
      return res.json();
    },
    onSuccess: (resData) => {
      toast.success(resData.message || "File reassigned successfully");
      setReassignModal(null);
      setSelectedOfficer(null);
      queryClient.invalidateQueries({ queryKey: ["staff-performance"] });
    },
    onError: (err: Error) => {
      toast.error(err.message);
    },
  });

  const timeRangeLabel =
    dateRange === "today"
      ? "Today"
      : dateRange === "7d"
      ? "7 Days"
      : dateRange === "30d"
      ? "30 Days"
      : "All Time";

  // Export Table to CSV
  function handleExportCsv() {
    if (!data) return;
    let csv = "";
    if (activeTab === "processing") {
      csv = "SL,Staff Name,Role,Office,Active Files,Delayed Files,Completed Flights\n";
      data.processingOfficers.forEach((o, i) => {
        csv += `${i + 1},"${o.name}","${o.role}","${o.office}",${o.activeFiles},${o.delayedFiles},${o.completedFiles}\n`;
      });
    } else if (activeTab === "accounts") {
      csv = `SL,Staff Name,Role,Office,Collection (${timeRangeLabel}),Cash (${timeRangeLabel}),Bank (${timeRangeLabel}),Receipts Count\n`;
      data.accountsStaff.forEach((a, i) => {
        csv += `${i + 1},"${a.name}","${a.role}","${a.office}",${a.totalCollectedRange},${a.cashAmount},${a.bankAmount},${a.receiptsCount}\n`;
      });
    } else if (activeTab === "frontdesk") {
      csv = `SL,Staff Name,Role,Office,Total Calls (${timeRangeLabel}),Talk Time Sec (${timeRangeLabel}),Candidates Created (${timeRangeLabel}),Overdue Followups\n`;
      data.frontDeskStaff.forEach((f, i) => {
        csv += `${i + 1},"${f.name}","${f.role}","${f.office}",${f.totalCallsMade},${f.totalTalkTimeSec},${f.candidatesCreated},${f.overdueFollowUps}\n`;
      });
    } else {
      csv = "SL,Time,User,Role,Module,Action,Summary\n";
      data.liveActivityFeed.forEach((act, i) => {
        csv += `${i + 1},"${act.createdAt}","${act.userName}","${act.userRole}","${act.module}","${act.action}","${act.summary}"\n`;
      });
    }

    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", `staff_performance_${activeTab}_${Date.now()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast.success("Performance report downloaded as CSV.");
  }

  function formatDuration(sec: number) {
    if (!sec || sec < 60) return `${sec || 0}s`;
    const mins = Math.floor(sec / 60);
    const remSec = sec % 60;
    if (mins < 60) return `${mins}m ${remSec}s`;
    const hrs = Math.floor(mins / 60);
    return `${hrs}h ${mins % 60}m`;
  }

  function getInitials(name: string) {
    return (
      name
        .split(" ")
        .map((n) => n[0])
        .slice(0, 2)
        .join("")
        .toUpperCase() || "ST"
    );
  }

  const summary = data?.summary || {
    totalActiveCandidates: 0,
    totalProcessingFiles: 0,
    totalDelayedFiles: 0,
    todayActionsCount: 0,
    todayCollectedAmount: 0,
  };

  const tones = ["blue", "purple", "orange", "green"] as const;

  const currentTotal =
    activeTab === "processing"
      ? data?.processingOfficers.length || 0
      : activeTab === "accounts"
      ? data?.accountsStaff.length || 0
      : activeTab === "frontdesk"
      ? data?.frontDeskStaff.length || 0
      : data?.liveActivityFeed.length || 0;

  const totalPages = Math.max(1, Math.ceil(currentTotal / pageSize));
  const currentPage = Math.min(page, totalPages);

  const startIndex = (currentPage - 1) * pageSize;
  const endIndex = startIndex + pageSize;

  const pagedProcessingOfficers = (data?.processingOfficers || []).slice(startIndex, endIndex);
  const pagedAccountsStaff = (data?.accountsStaff || []).slice(startIndex, endIndex);
  const pagedFrontDeskStaff = (data?.frontDeskStaff || []).slice(startIndex, endIndex);
  const pagedLiveActivityFeed = (data?.liveActivityFeed || []).slice(startIndex, endIndex);

  // Filtered lists inside inspection modals
  const filteredPayments = (selectedAccountant?.recentPayments || []).filter((p) => {
    if (accountantModalMethodFilter === "CASH" && !p.method?.toLowerCase().includes("cash")) return false;
    if (accountantModalMethodFilter === "BANK" && p.method?.toLowerCase().includes("cash")) return false;
    if (!accountantModalSearch.trim()) return true;
    const q = accountantModalSearch.trim().toLowerCase();
    return (
      (p.paymentNo || "").toLowerCase().includes(q) ||
      (p.candidateName || "").toLowerCase().includes(q) ||
      (p.method || "").toLowerCase().includes(q) ||
      (p.status || "").toLowerCase().includes(q) ||
      p.amount.toString().includes(q)
    );
  });

  const filteredOfficerFiles = (selectedOfficer?.files || []).filter((f) => {
    if (!officerModalSearch.trim()) return true;
    const q = officerModalSearch.trim().toLowerCase();
    return (
      (f.fileNo || "").toLowerCase().includes(q) ||
      (f.candidateName || "").toLowerCase().includes(q) ||
      (f.candidatePhone || "").toLowerCase().includes(q) ||
      (f.passportNo || "").toLowerCase().includes(q) ||
      (f.country || "").toLowerCase().includes(q) ||
      (f.currentStage || "").toLowerCase().includes(q)
    );
  });

  const departmentTitle =
    activeTab === "processing"
      ? "Processing Officers"
      : activeTab === "accounts"
      ? "Accounts & Cashier"
      : activeTab === "frontdesk"
      ? "Office Operations"
      : "Live Operational Activity Stream";

  return (
    <div className="agents-page country-design-page channel-partners-design">
      {/* 1. Breadcrumb (Exact match Agents page) */}
      <div className="country-design-breadcrumb">
        Dashboard / Administration / Staff Performance &amp; Operations
      </div>

      {/* 2. Heading (Exact match Agents page) */}
      <div className="country-design-heading">
        <div>
          <h1>🤝 Staff Performance &amp; Candidate Operations</h1>
          <p>Real-time candidate assignment, stage tracking, cash collections, and workload oversight across your agency team.</p>
        </div>
        <div className="country-design-actions">
          <Link
            href="/permissions"
            data-action-ui="neutral"
            data-action-size="normal"
            style={{ textDecoration: "none" }}
          >
            Staff Directory &amp; Access
          </Link>
          <button
            data-action-ui="neutral"
            data-action-size="normal"
            type="button"
            onClick={() => refetch()}
            title="Refresh metrics"
          >
            <CountryDesignIcon name="Refresh" className={isFetching ? "animate-spin" : ""} /> Refresh
          </button>
          <button
            data-action-ui="primary"
            data-action-size="normal"
            className="channel-create-action"
            type="button"
            onClick={handleExportCsv}
          >
            <Download size={14} style={{ marginRight: "4px" }} /> Export Report
          </button>
        </div>
      </div>

      {/* 3. Metrics Strip (Exact match Agents page: 4 metric cards) */}
      <div className="country-design-metrics channel-partner-metrics">
        <div className="country-design-metric">
          <div>
            <span>ACTIVE PIPELINE</span>
            <AgentsDesignIcon name="Candidates" />
          </div>
          <b>{summary.totalActiveCandidates}</b>
          <p>{summary.totalProcessingFiles} candidate files in process</p>
        </div>

        <div className="country-design-metric">
          <div>
            <span>
              {dateRange === "today" ? "TODAY'S TEAM ACTIVITY" : `TEAM ACTIVITY (${timeRangeLabel.toUpperCase()})`}
            </span>
            <AgentsDesignIcon name="Registered" />
          </div>
          <b>
            {(
              dateRange === "today"
                ? summary.todayActionsCount
                : summary.rangeActionsCount ?? summary.todayActionsCount
            ).toLocaleString()}
          </b>
          <p>
            {dateRange === "today"
              ? "Live audit updates across all modules"
              : `Live audit updates in ${timeRangeLabel.toLowerCase()}`}
          </p>
        </div>

        <div className="country-design-metric">
          <div>
            <span>
              {dateRange === "today" ? "TODAY'S COLLECTION" : `COLLECTION (${timeRangeLabel.toUpperCase()})`}
            </span>
            <AgentsDesignIcon name="Partners" />
          </div>
          <b>
            ৳{" "}
            {(
              dateRange === "today"
                ? summary.todayCollectedAmount
                : summary.rangeCollectedAmount ?? summary.todayCollectedAmount
            ).toLocaleString()}
          </b>
          <p>
            {dateRange === "today"
              ? "Cash and online payment entries today"
              : `Cash and online entries in ${timeRangeLabel.toLowerCase()}`}
          </p>
        </div>

        <div className="country-design-metric">
          <div>
            <span>DELAY ALERTS (&gt;7 DAYS)</span>
            <AgentsDesignIcon name="Pipeline" />
          </div>
          <b style={{ color: summary.totalDelayedFiles > 0 ? "#ff3b30" : undefined }}>
            {summary.totalDelayedFiles}
          </b>
          <p>Files stuck in current stage without update</p>
        </div>
      </div>

      {/* 4. Results Panel & Toolbar (Exact match Agents page) */}
      <div className="agents-results-panel country-design-workspace channel-partner-workspace">
        <div className="country-design-filters channel-partner-toolbar">
          <div className="channel-partner-filter-fields" style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap", flex: 1 }}>
            {/* Search Input Form */}
            <form
              className="channel-partner-search-form"
              onSubmit={(event) => {
                event.preventDefault();
                setPage(1);
                refetch();
              }}
            >
              <label className="country-design-search channel-partner-search" style={{ width: "340px" }}>
                <CountryDesignIcon name="Search" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setPage(1);
                  }}
                  aria-label="Search staff"
                  placeholder="Search staff name, email, phone, candidate..."
                  style={{ outline: "none", boxShadow: "none", border: 0 }}
                />
                {searchQuery && (
                  <button
                    data-action-ui="ghost"
                    data-action-size="icon"
                    type="button"
                    aria-label="Clear staff search"
                    onClick={() => {
                      setSearchQuery("");
                      setPage(1);
                    }}
                  >
                    <X size={14} />
                  </button>
                )}
              </label>
              <button data-action-ui="primary" data-action-size="normal" className="channel-partner-search-submit" type="submit">
                Search
              </button>
            </form>

            {/* Department / Role Select Dropdown (User Requested) */}
            <label className="country-design-page-size" style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
              <span style={{ fontSize: "12px", fontWeight: 600, color: "#64748b" }}>Role:</span>
              <span className="country-design-select">
                <select
                  aria-label="Select department"
                  value={activeTab}
                  onChange={(e) => {
                    setActiveTab(e.target.value as any);
                    setPage(1);
                  }}
                >
                  <option value="processing">Processing Officers ({data?.processingOfficers.length || 0})</option>
                  <option value="accounts">Accounts &amp; Cashier ({data?.accountsStaff.length || 0})</option>
                  <option value="frontdesk">Office Operations ({data?.frontDeskStaff.length || 0})</option>
                  <option value="feed">Live Stream (Real-Time)</option>
                </select>
                <CountryDesignIcon name="ChevronDown" />
              </span>
            </label>

            {/* Time Range Select Dropdown (User Requested: Today, 7 Days, 30 Days, All Time) */}
            <label className="country-design-page-size" style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
              <span style={{ fontSize: "12px", fontWeight: 600, color: "#64748b" }}>Time:</span>
              <span className="country-design-select">
                <select
                  aria-label="Select time range"
                  value={dateRange}
                  onChange={(e) => {
                    setDateRange(e.target.value as any);
                    setPage(1);
                  }}
                >
                  <option value="today">Today</option>
                  <option value="7d">7 Days</option>
                  <option value="30d">30 Days</option>
                  <option value="all">All Time</option>
                </select>
                <CountryDesignIcon name="ChevronDown" />
              </span>
            </label>
          </div>

          {/* Per Page Select Dropdown (Exact match Agents page) */}
          <label className="country-design-page-size" style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
            <span style={{ fontSize: "12px", fontWeight: 600, color: "#64748b" }}>Per Page:</span>
            <span className="country-design-select">
              <select
                aria-label="Records per page"
                value={pageSize}
                onChange={(event) => {
                  setPageSize(Number(event.target.value));
                  setPage(1);
                }}
              >
                <option value="5">5</option>
                <option value="10">10</option>
                <option value="20">20</option>
                <option value="50">50</option>
              </select>
              <CountryDesignIcon name="ChevronDown" />
            </span>
          </label>
        </div>

        {/* 5. Subtitle Count (Exact match Agents page) */}
        <div className="country-design-count">
          Showing {currentTotal > 0 ? startIndex + 1 : 0}–{Math.min(endIndex, currentTotal)} of {currentTotal} Total {departmentTitle}
        </div>

        {/* 6. Desktop Table with smooth Horizontal Scroll (scroll-x) */}
        <div className={`desktop-agents-table country-design-table channel-partner-table ${styles.tableScrollWrap}`}>
          {/* TAB 1: PROCESSING OFFICERS */}
          {activeTab === "processing" && (
            <table style={{ minWidth: "1360px", width: "100%", tableLayout: "fixed" }}>
              <colgroup>
                <col style={{ width: 50 }} />
                <col style={{ width: 120 }} />
                <col style={{ width: 260 }} />
                <col style={{ width: 210 }} />
                <col style={{ width: 170 }} />
                <col style={{ width: 180 }} />
                <col style={{ width: 130 }} />
                <col style={{ width: 240 }} />
              </colgroup>
              <thead>
                <tr>
                  {["SL", "STAFF CODE", "STAFF MEMBER & ROLE", "CONTACT & PHONE", "DISTRICT / OFFICE", "ASSIGNED DOSSIERS", "STATUS", "ACTIONS"].map((heading) => (
                    <th key={heading} scope="col">{heading}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {isLoading ? (
                  <tr>
                    <td colSpan={8} className="channel-partner-empty">Loading staff data...</td>
                  </tr>
                ) : data?.processingOfficers.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="channel-partner-empty">No processing officers found matching your search.</td>
                  </tr>
                ) : (
                  pagedProcessingOfficers.map((officer, index) => {
                    const serial = startIndex + index + 1;
                    const tone = tones[index % 4];
                    const hasFiles = officer.activeFiles > 0;
                    const code = `OFFICER-${100 + serial}`;

                    return (
                      <tr key={officer.id} className={`channel-partner-row tone-${tone}`}>
                        <td className="channel-partner-serial">{serial}</td>
                        <td>
                          <span className="channel-partner-code">{code}</span>
                        </td>
                        <td>
                          <div className="channel-partner-identity">
                            <div className="channel-partner-avatar">
                              {getInitials(officer.name)}
                            </div>
                            <div>
                              <span style={{ fontWeight: 600, color: "#1d1d1f", fontSize: "13px" }}>
                                {officer.name}
                              </span>
                              <small>Role: {officer.role}</small>
                            </div>
                          </div>
                        </td>
                        <td>
                          <div className="channel-partner-contact">
                            <a href={`tel:${officer.phone || ""}`}>{officer.phone || "No phone"}</a>
                            {officer.email && <small>{officer.email}</small>}
                          </div>
                        </td>
                        <td>
                          <span className="channel-partner-district">
                            <AgentsDesignIcon name={tone === "orange" ? "OrangeDot" : tone === "green" ? "GreenDot" : tone === "purple" ? "BlueDot" : "GrayDot"} />
                            {officer.office}
                          </span>
                        </td>
                        <td>
                          <button
                            type="button"
                            onClick={() => setSelectedOfficer(officer)}
                            className={`channel-partner-referrals ${hasFiles ? "has-candidates" : ""}`}
                            style={{ border: 0, cursor: "pointer" }}
                            title="Click to view candidate files"
                          >
                            {officer.activeFiles} Active Files
                          </button>
                        </td>
                        <td>
                          {officer.delayedFiles > 0 ? (
                            <span className={styles.statusBadgeDelayed}>
                              ⚠️ {officer.delayedFiles} Delayed
                            </span>
                          ) : (
                            <span className={styles.statusBadgeActive}>
                              ✓ Up to date
                            </span>
                          )}
                        </td>
                        <td>
                          <div className={styles.actionRow}>
                            <button
                              type="button"
                              onClick={() => setSelectedOfficer(officer)}
                              className={styles.actionBtnPrimary}
                              title="Inspect candidate files"
                            >
                              <Eye size={12} />
                              <span>Inspect Files ({officer.files.length})</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                if (officer.files.length > 0) {
                                  setReassignModal({
                                    fileId: officer.files[0]?.id,
                                    fileNo: officer.files[0]?.fileNo,
                                    candidateName: officer.files[0]?.candidateName,
                                    currentOfficerId: officer.id,
                                  });
                                } else {
                                  toast.info("This officer currently has no files to reassign.");
                                }
                              }}
                              className={styles.actionBtnSuccess}
                              title="Reassign file to another officer"
                            >
                              <Shuffle size={12} />
                              <span>Reassign</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          )}

          {/* TAB 2: ACCOUNTS & CASHIER */}
          {activeTab === "accounts" && (
            <table style={{ minWidth: "1360px", width: "100%", tableLayout: "fixed" }}>
              <colgroup>
                <col style={{ width: 50 }} />
                <col style={{ width: 120 }} />
                <col style={{ width: 260 }} />
                <col style={{ width: 190 }} />
                <col style={{ width: 150 }} />
                <col style={{ width: 230 }} />
                <col style={{ width: 120 }} />
                <col style={{ width: 240 }} />
              </colgroup>
              <thead>
                <tr>
                  {["SL", "STAFF CODE", "CASHIER & ROLE", "CONTACT & PHONE", "DISTRICT / OFFICE", "COLLECTION & SPLIT", "STATUS", "ACTIONS"].map((heading) => (
                    <th key={heading} scope="col">{heading}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {isLoading ? (
                  <tr>
                    <td colSpan={8} className="channel-partner-empty">Loading accounts team...</td>
                  </tr>
                ) : data?.accountsStaff.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="channel-partner-empty">No accounts staff found matching your search.</td>
                  </tr>
                ) : (
                  pagedAccountsStaff.map((acc, index) => {
                    const serial = startIndex + index + 1;
                    const tone = tones[index % 4];
                    const code = `ACC-${200 + serial}`;

                    return (
                      <tr key={acc.id} className={`channel-partner-row tone-${tone}`}>
                        <td className="channel-partner-serial">{serial}</td>
                        <td>
                          <span className="channel-partner-code">{code}</span>
                        </td>
                        <td>
                          <div className="channel-partner-identity">
                            <div className="channel-partner-avatar">
                              {getInitials(acc.name)}
                            </div>
                            <div>
                              <span style={{ fontWeight: 600, color: "#1d1d1f", fontSize: "13px" }}>
                                {acc.name}
                              </span>
                              <small>Role: {acc.role}</small>
                            </div>
                          </div>
                        </td>
                        <td>
                          <div className="channel-partner-contact">
                            <a href={`tel:${acc.phone || ""}`}>{acc.phone || "No phone"}</a>
                            {acc.email && <small>{acc.email}</small>}
                          </div>
                        </td>
                        <td>
                          <span className="channel-partner-district">
                            <AgentsDesignIcon name={tone === "orange" ? "OrangeDot" : tone === "green" ? "GreenDot" : tone === "purple" ? "BlueDot" : "GrayDot"} />
                            {acc.office}
                          </span>
                        </td>
                        <td>
                          <div className={styles.collectionWrap}>
                            <div className={styles.collectionTopRow}>
                              <span className={styles.amountPill}>
                                ৳ {acc.totalCollectedRange.toLocaleString()}
                              </span>
                              <span className={styles.timeTag}>
                                {timeRangeLabel}
                              </span>
                            </div>
                            <small className={styles.splitMeta}>
                              Cash: ৳{acc.cashAmount.toLocaleString()} · Bank: ৳{acc.bankAmount.toLocaleString()}
                            </small>
                          </div>
                        </td>
                        <td>
                          <span className={styles.statusBadgeActive}>
                            {acc.receiptsCount} MRs
                          </span>
                        </td>
                        <td>
                          <div className={styles.actionRow}>
                            <button
                              type="button"
                              onClick={() => setSelectedAccountant(acc)}
                              className={styles.actionBtnPrimary}
                              title="Audit receipts"
                            >
                              <Eye size={12} />
                              <span>Audit Receipts ({acc.recentPayments.length})</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          )}

          {/* TAB 3: FRONT DESK & CALL CENTER */}
          {activeTab === "frontdesk" && (
            <table style={{ minWidth: "1360px", width: "100%", tableLayout: "fixed" }}>
              <colgroup>
                <col style={{ width: 50 }} />
                <col style={{ width: 120 }} />
                <col style={{ width: 260 }} />
                <col style={{ width: 210 }} />
                <col style={{ width: 170 }} />
                <col style={{ width: 190 }} />
                <col style={{ width: 140 }} />
                <col style={{ width: 220 }} />
              </colgroup>
              <thead>
                <tr>
                  {["SL", "STAFF CODE", "OFFICER & ROLE", "CONTACT & PHONE", "DISTRICT / OFFICE", "CALL ACTIVITY", "FOLLOW-UP STATUS", "CANDIDATES CREATED"].map((heading) => (
                    <th key={heading} scope="col">{heading}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {isLoading ? (
                  <tr>
                    <td colSpan={8} className="channel-partner-empty">Loading front desk staff...</td>
                  </tr>
                ) : data?.frontDeskStaff.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="channel-partner-empty">No front desk staff found matching your search.</td>
                  </tr>
                ) : (
                  pagedFrontDeskStaff.map((fd, index) => {
                    const serial = startIndex + index + 1;
                    const tone = tones[index % 4];
                    const code = `FD-${300 + serial}`;

                    return (
                      <tr key={fd.id} className={`channel-partner-row tone-${tone}`}>
                        <td className="channel-partner-serial">{serial}</td>
                        <td>
                          <span className="channel-partner-code">{code}</span>
                        </td>
                        <td>
                          <div className="channel-partner-identity">
                            <div className="channel-partner-avatar">
                              {getInitials(fd.name)}
                            </div>
                            <div>
                              <span style={{ fontWeight: 600, color: "#1d1d1f", fontSize: "13px" }}>
                                {fd.name}
                              </span>
                              <small>Role: {fd.role}</small>
                            </div>
                          </div>
                        </td>
                        <td>
                          <div className="channel-partner-contact">
                            <a href={`tel:${fd.phone || ""}`}>{fd.phone || "No phone"}</a>
                            {fd.email && <small>{fd.email}</small>}
                          </div>
                        </td>
                        <td>
                          <span className="channel-partner-district">
                            <AgentsDesignIcon name={tone === "orange" ? "OrangeDot" : tone === "green" ? "GreenDot" : tone === "purple" ? "BlueDot" : "GrayDot"} />
                            {fd.office}
                          </span>
                        </td>
                        <td>
                          <div style={{ display: "flex", flexDirection: "column", gap: "2px" }}>
                            <span className="channel-partner-referrals has-candidates" style={{ textAlign: "center" }}>
                              {fd.totalCallsMade} Calls Made
                            </span>
                            <small style={{ fontSize: "11px", color: "#6b6b73" }}>
                              Talk Time: {formatDuration(fd.totalTalkTimeSec)}
                            </small>
                          </div>
                        </td>
                        <td>
                          {fd.overdueFollowUps > 0 ? (
                            <span className={styles.statusBadgeDelayed}>
                              ⚠️ {fd.overdueFollowUps} Overdue
                            </span>
                          ) : (
                            <span className={styles.statusBadgeActive}>
                              ✓ All Clear
                            </span>
                          )}
                        </td>
                        <td>
                          <span className="channel-partner-referrals has-candidates">
                            {fd.candidatesCreated} Candidates Created
                          </span>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          )}

          {/* TAB 4: LIVE OPERATIONS STREAM */}
          {activeTab === "feed" && (
            <table style={{ minWidth: "1360px", width: "100%", tableLayout: "fixed" }}>
              <colgroup>
                <col style={{ width: 50 }} />
                <col style={{ width: 140 }} />
                <col style={{ width: 220 }} />
                <col style={{ width: 160 }} />
                <col style={{ width: 160 }} />
                <col style={{ width: 630 }} />
              </colgroup>
              <thead>
                <tr>
                  {["SL", "TIME", "STAFF MEMBER", "ROLE", "MODULE", "EVENT ACTION & SUMMARY"].map((heading) => (
                    <th key={heading} scope="col">{heading}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {isLoading ? (
                  <tr>
                    <td colSpan={6} className="channel-partner-empty">Loading operational events...</td>
                  </tr>
                ) : data?.liveActivityFeed.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="channel-partner-empty">No activity events recorded.</td>
                  </tr>
                ) : (
                  pagedLiveActivityFeed.map((act, index) => {
                    const serial = startIndex + index + 1;
                    const tone = tones[index % 4];

                    return (
                      <tr key={act.id} className={`channel-partner-row tone-${tone}`}>
                        <td className="channel-partner-serial">{serial}</td>
                        <td style={{ fontSize: "12px", color: "#6b6b73", whiteSpace: "nowrap" }}>
                          {new Date(act.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}
                        </td>
                        <td>
                          <div className="channel-partner-identity">
                            <div className="channel-partner-avatar">
                              {getInitials(act.userName)}
                            </div>
                            <span style={{ fontWeight: 600, color: "#1d1d1f", fontSize: "13px" }}>
                              {act.userName}
                            </span>
                          </div>
                        </td>
                        <td>
                          <span className="channel-partner-district">{act.userRole}</span>
                        </td>
                        <td>
                          <span className="channel-partner-code">{act.module}</span>
                        </td>
                        <td>
                          <div style={{ display: "flex", flexDirection: "column", gap: "2px" }}>
                            <span style={{ fontWeight: 600, fontSize: "12px", color: "#1d1d1f" }}>
                              {act.action}
                            </span>
                            <small style={{ color: "#475569" }}>{act.summary}</small>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          )}
        </div>

        {/* 7. Pagination Footer (Exact match Agents page) */}
        <div className="country-design-pagination">
          <div style={{ color: "#6b6b73", fontSize: "12px" }}>
            Showing {currentTotal > 0 ? startIndex + 1 : 0}–{Math.min(endIndex, currentTotal)} of {currentTotal} Total Records
          </div>
          <div>
            <button
              data-action-ui="neutral"
              data-action-size="normal"
              type="button"
              disabled={currentPage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              ← Previous
            </button>
            <span className="country-design-page-indicator">
              Page {currentPage} of {totalPages}
            </span>
            <button
              data-action-ui="neutral"
              data-action-size="normal"
              type="button"
              disabled={currentPage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            >
              Next →
            </button>
          </div>
        </div>
      </div>

      {/* MODAL 1: INSPECT ASSIGNED CANDIDATES FOR OFFICER */}
      {selectedOfficer && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0, 0, 0, 0.45)",
            backdropFilter: "blur(6px)",
            zIndex: 1000,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "20px",
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget) setSelectedOfficer(null);
          }}
        >
          <div
            style={{
              background: "#ffffff",
              borderRadius: "14px",
              width: "1050px",
              maxWidth: "96vw",
              maxHeight: "90vh",
              display: "flex",
              flexDirection: "column",
              boxShadow: "0 20px 40px rgba(0, 0, 0, 0.18)",
              overflow: "hidden",
            }}
          >
            {/* Header */}
            <div
              style={{
                padding: "16px 20px",
                borderBottom: "1px solid #e5e5ea",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                background: "#fafafe",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
                <div
                  className="channel-partner-avatar"
                  style={{ width: "38px", height: "38px", fontSize: "14px" }}
                >
                  {getInitials(selectedOfficer.name)}
                </div>
                <div>
                  <h3 style={{ margin: 0, fontSize: "16px", fontWeight: 700, color: "#1d1d1f" }}>
                    {selectedOfficer.name}'s Assigned Candidates
                  </h3>
                  <small style={{ color: "#6b6b73" }}>
                    {selectedOfficer.role} · {selectedOfficer.office} · {selectedOfficer.email}
                  </small>
                </div>
              </div>
              <button
                type="button"
                data-action-ui="ghost"
                data-action-size="icon"
                onClick={() => setSelectedOfficer(null)}
              >
                <X size={16} />
              </button>
            </div>

            {/* Body */}
            <div style={{ padding: "16px 20px", overflowY: "auto", flex: 1, display: "flex", flexDirection: "column", gap: "12px" }}>
              {/* Search Toolbar */}
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "10px", flexWrap: "wrap" }}>
                <label className={styles.modalSearchBox}>
                  <CountryDesignIcon name="Search" />
                  <input
                    type="text"
                    value={officerModalSearch}
                    onChange={(e) => setOfficerModalSearch(e.target.value)}
                    placeholder="Search candidate, file no, passport, stage..."
                    className={styles.modalSearchInput}
                  />
                  {officerModalSearch && (
                    <button
                      type="button"
                      data-action-ui="ghost"
                      data-action-size="icon"
                      onClick={() => setOfficerModalSearch("")}
                    >
                      <X size={14} />
                    </button>
                  )}
                </label>

                <div style={{ fontSize: "12px", color: "#64748b" }}>
                  Showing <strong>{filteredOfficerFiles.length}</strong> of {selectedOfficer.files.length} candidate files
                </div>
              </div>

              {filteredOfficerFiles.length === 0 ? (
                <div className="channel-partner-empty" style={{ padding: "40px 16px" }}>
                  {officerModalSearch ? `No candidate files matching "${officerModalSearch}".` : "No candidate files currently assigned."}
                </div>
              ) : (
                <div className={styles.modalTableCard}>
                  <table style={{ minWidth: "1000px", width: "100%", tableLayout: "fixed" }}>
                    <colgroup>
                      <col style={{ width: 130 }} />
                      <col style={{ width: 200 }} />
                      <col style={{ width: 140 }} />
                      <col style={{ width: 130 }} />
                      <col style={{ width: 120 }} />
                      <col style={{ width: 150 }} />
                      <col style={{ width: 130 }} />
                      <col style={{ width: 110 }} />
                    </colgroup>
                    <thead>
                      <tr>
                        <th>FILE NO</th>
                        <th>CANDIDATE NAME</th>
                        <th>PHONE</th>
                        <th>PASSPORT</th>
                        <th>COUNTRY</th>
                        <th>STAGE</th>
                        <th>DAYS IN STAGE</th>
                        <th>REASSIGN</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredOfficerFiles.map((f) => (
                        <tr key={f.id} className="channel-partner-row">
                          <td>
                            <span className={styles.codeBadge} title={f.fileNo}>
                              #{f.fileNo}
                            </span>
                          </td>
                          <td style={{ fontWeight: 600, color: "#1d1d1f", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }} title={f.candidateName}>
                            {f.candidateName}
                          </td>
                          <td style={{ fontSize: "12px", whiteSpace: "nowrap" }}>{f.candidatePhone || "—"}</td>
                          <td style={{ fontSize: "12px", whiteSpace: "nowrap", fontFamily: "ui-monospace, monospace" }}>{f.passportNo || "—"}</td>
                          <td>
                            <span className="channel-partner-district" style={{ whiteSpace: "nowrap" }}>{f.country}</span>
                          </td>
                          <td>
                            <span className="channel-partner-referrals has-candidates" style={{ whiteSpace: "nowrap" }}>{f.currentStage}</span>
                          </td>
                          <td>
                            {f.daysInStage >= 7 ? (
                              <span className={styles.statusBadgeDelayed}>⚠️ {f.daysInStage} days</span>
                            ) : (
                              <span className={styles.statusBadgeActive}>{f.daysInStage} days</span>
                            )}
                          </td>
                          <td>
                            <button
                              type="button"
                              className={styles.actionBtnSuccess}
                              onClick={() => {
                                setReassignModal({
                                  fileId: f.id,
                                  fileNo: f.fileNo,
                                  candidateName: f.candidateName,
                                  currentOfficerId: selectedOfficer.id,
                                });
                              }}
                            >
                              <Shuffle size={12} />
                              <span>Reassign</span>
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Footer */}
            <div
              style={{
                padding: "12px 20px",
                borderTop: "1px solid #e5e5ea",
                background: "#fafafe",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
              }}
            >
              <small style={{ color: "#6b6b73", fontSize: "12px" }}>
                Total: {selectedOfficer.activeFiles} Active Files · {selectedOfficer.delayedFiles} Delayed
              </small>
              <button
                type="button"
                data-action-ui="neutral"
                data-action-size="normal"
                onClick={() => setSelectedOfficer(null)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 2: AUDIT RECEIPTS FOR ACCOUNTANT */}
      {selectedAccountant && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0, 0, 0, 0.45)",
            backdropFilter: "blur(6px)",
            zIndex: 1000,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "20px",
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget) setSelectedAccountant(null);
          }}
        >
          <div
            style={{
              background: "#ffffff",
              borderRadius: "14px",
              width: "1020px",
              maxWidth: "96vw",
              maxHeight: "90vh",
              display: "flex",
              flexDirection: "column",
              boxShadow: "0 20px 40px rgba(0, 0, 0, 0.18)",
              overflow: "hidden",
            }}
          >
            {/* Header */}
            <div
              style={{
                padding: "16px 20px",
                borderBottom: "1px solid #e5e5ea",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                background: "#fafafe",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
                <div
                  className="channel-partner-avatar"
                  style={{ width: "38px", height: "38px", fontSize: "14px" }}
                >
                  {getInitials(selectedAccountant.name)}
                </div>
                <div>
                  <h3 style={{ margin: 0, fontSize: "16px", fontWeight: 700, color: "#1d1d1f" }}>
                    {selectedAccountant.name}'s Collection Audit
                  </h3>
                  <small style={{ color: "#6b6b73" }}>
                    {selectedAccountant.role} · {selectedAccountant.office}
                  </small>
                </div>
              </div>
              <button
                type="button"
                data-action-ui="ghost"
                data-action-size="icon"
                onClick={() => setSelectedAccountant(null)}
              >
                <X size={16} />
              </button>
            </div>

            {/* Body */}
            <div style={{ padding: "16px 20px", overflowY: "auto", flex: 1, display: "flex", flexDirection: "column", gap: "12px" }}>
              {/* Summary Strip */}
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  flexWrap: "wrap",
                  gap: "10px",
                  padding: "10px 14px",
                  background: "#f8fafc",
                  border: "1px solid #e2e8f0",
                  borderRadius: "8px",
                }}
              >
                <div>
                  <span style={{ fontSize: "13px", fontWeight: 700, color: "#0f172a" }}>
                    Recent Receipts Issued ({timeRangeLabel})
                  </span>
                  <div style={{ fontSize: "11px", color: "#64748b", marginTop: "1px" }}>
                    Showing {filteredPayments.length} of {selectedAccountant.recentPayments.length} receipts
                  </div>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
                  <span style={{ fontSize: "12px", color: "#334155" }}>
                    Total ({timeRangeLabel}): <strong style={{ color: "#168253", fontSize: "13px" }}>৳ {selectedAccountant.totalCollectedRange.toLocaleString()}</strong>
                  </span>
                  <span style={{ fontSize: "11px", color: "#475569", background: "#ffffff", padding: "3px 8px", borderRadius: "6px", border: "1px solid #e2e8f0" }}>
                    Cash: <strong>৳{selectedAccountant.cashAmount.toLocaleString()}</strong> · Bank: <strong>৳{selectedAccountant.bankAmount.toLocaleString()}</strong>
                  </span>
                </div>
              </div>

              {/* Search & Filter Bar */}
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "10px", flexWrap: "wrap" }}>
                <label className={styles.modalSearchBox}>
                  <CountryDesignIcon name="Search" />
                  <input
                    type="text"
                    value={accountantModalSearch}
                    onChange={(e) => setAccountantModalSearch(e.target.value)}
                    placeholder="Search receipt no, candidate, method..."
                    className={styles.modalSearchInput}
                  />
                  {accountantModalSearch && (
                    <button
                      type="button"
                      data-action-ui="ghost"
                      data-action-size="icon"
                      onClick={() => setAccountantModalSearch("")}
                    >
                      <X size={14} />
                    </button>
                  )}
                </label>

                <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                  {(["ALL", "CASH", "BANK"] as const).map((filter) => (
                    <button
                      key={filter}
                      type="button"
                      onClick={() => setAccountantModalMethodFilter(filter)}
                      className={`${styles.modalFilterBtn} ${accountantModalMethodFilter === filter ? styles.modalFilterBtnActive : ""}`}
                    >
                      {filter === "ALL" ? `All (${selectedAccountant.recentPayments.length})` : filter}
                    </button>
                  ))}
                </div>
              </div>

              {/* Receipts Table */}
              {filteredPayments.length === 0 ? (
                <div className="channel-partner-empty" style={{ padding: "40px 16px" }}>
                  {accountantModalSearch ? `No receipts matching "${accountantModalSearch}".` : "No money receipts logged in this period."}
                </div>
              ) : (
                <div className={styles.modalTableCard}>
                  <table style={{ minWidth: "980px", width: "100%", tableLayout: "fixed" }}>
                    <colgroup>
                      <col style={{ width: 220 }} />
                      <col style={{ width: 200 }} />
                      <col style={{ width: 120 }} />
                      <col style={{ width: 170 }} />
                      <col style={{ width: 100 }} />
                      <col style={{ width: 170 }} />
                    </colgroup>
                    <thead>
                      <tr>
                        <th>RECEIPT NO</th>
                        <th>CANDIDATE</th>
                        <th>AMOUNT</th>
                        <th>METHOD</th>
                        <th>STATUS</th>
                        <th>COLLECTED AT</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredPayments.map((p) => (
                        <tr key={p.id} className="channel-partner-row">
                          <td>
                            <span className={styles.codeBadge} title={p.paymentNo}>
                              #{p.paymentNo}
                            </span>
                          </td>
                          <td style={{ fontWeight: 600, color: "#1d1d1f", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }} title={p.candidateName}>
                            {p.candidateName}
                          </td>
                          <td style={{ fontWeight: 700, color: "#168253", whiteSpace: "nowrap" }}>
                            ৳ {p.amount.toLocaleString()}
                          </td>
                          <td>
                            <span
                              className="channel-partner-district"
                              style={{
                                background: "#f8fafc",
                                border: "1px solid #e2e8f0",
                                padding: "2px 8px",
                                borderRadius: "6px",
                                fontSize: "11px",
                                color: "#334155",
                                whiteSpace: "nowrap",
                              }}
                            >
                              {p.method || "Cash at Office"}
                            </span>
                          </td>
                          <td>
                            <span className={styles.statusBadgeActive} style={{ padding: "2px 8px", fontSize: "10px" }}>
                              {p.status}
                            </span>
                          </td>
                          <td style={{ fontSize: "11px", color: "#6b6b73", whiteSpace: "nowrap" }}>
                            {p.collectedAt ? new Date(p.collectedAt).toLocaleString([], { dateStyle: "short", timeStyle: "medium" }) : "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Footer */}
            <div
              style={{
                padding: "12px 20px",
                borderTop: "1px solid #e5e5ea",
                background: "#fafafe",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
              }}
            >
              <small style={{ color: "#6b6b73", fontSize: "12px" }}>
                Showing {filteredPayments.length} of {selectedAccountant.recentPayments.length} receipts
              </small>
              <button
                type="button"
                data-action-ui="neutral"
                data-action-size="normal"
                onClick={() => setSelectedAccountant(null)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 3: REASSIGN FILE MODAL */}
      {reassignModal && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0, 0, 0, 0.45)",
            backdropFilter: "blur(6px)",
            zIndex: 1000,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "20px",
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget) setReassignModal(null);
          }}
        >
          <div
            style={{
              background: "#ffffff",
              borderRadius: "14px",
              width: "520px",
              maxWidth: "95vw",
              display: "flex",
              flexDirection: "column",
              boxShadow: "0 20px 40px rgba(0, 0, 0, 0.18)",
              overflow: "hidden",
            }}
          >
            <div
              style={{
                padding: "16px 20px",
                borderBottom: "1px solid #e5e5ea",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                background: "#fafafe",
              }}
            >
              <h3 style={{ margin: 0, fontSize: "16px", fontWeight: 700, color: "#1d1d1f" }}>
                Reassign Candidate File
              </h3>
              <button
                type="button"
                data-action-ui="ghost"
                data-action-size="icon"
                onClick={() => setReassignModal(null)}
              >
                <X size={16} />
              </button>
            </div>

            <div style={{ padding: "20px", display: "flex", flexDirection: "column", gap: "14px" }}>
              <p style={{ margin: 0, fontSize: "13px", color: "#475569", lineHeight: "19px" }}>
                Transfer File <b>#{reassignModal.fileNo}</b> for candidate{" "}
                <b>{reassignModal.candidateName}</b> to another Processing Officer:
              </p>

              <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                <label style={{ fontSize: "12px", fontWeight: 600, color: "#1d1d1f" }}>
                  Select Target Officer:
                </label>
                <span className="country-design-select" style={{ width: "100%", height: "38px" }}>
                  <select
                    style={{ width: "100%", height: "100%" }}
                    value={targetOfficerId}
                    onChange={(e) => setTargetOfficerId(e.target.value)}
                  >
                    <option value="">-- Choose Processing Officer --</option>
                    {data?.allStaffUsers
                      .filter(
                        (u) =>
                          (u.appRole === "PROCESSING_OFFICER" || u.appRole === "SUPER_ADMIN") &&
                          u.id !== reassignModal.currentOfficerId
                      )
                      .map((officer) => (
                        <option key={officer.id} value={officer.id}>
                          {officer.name} ({officer.role})
                        </option>
                      ))}
                  </select>
                  <CountryDesignIcon name="ChevronDown" />
                </span>
              </div>
            </div>

            <div
              style={{
                padding: "14px 20px",
                borderTop: "1px solid #e5e5ea",
                background: "#fafafe",
                display: "flex",
                alignItems: "center",
                justifyContent: "flex-end",
                gap: "10px",
              }}
            >
              <button
                type="button"
                data-action-ui="neutral"
                data-action-size="normal"
                onClick={() => setReassignModal(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                data-action-ui="primary"
                data-action-size="normal"
                className="channel-create-action"
                disabled={!targetOfficerId || reassignMutation.isPending}
                onClick={() => {
                  if (reassignModal.fileId && targetOfficerId) {
                    reassignMutation.mutate({
                      fileId: reassignModal.fileId,
                      newUserId: targetOfficerId,
                    });
                  }
                }}
              >
                {reassignMutation.isPending ? "Reassigning…" : "Confirm Reassignment"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
