"use client";

import { useQuery } from "@tanstack/react-query";
import {
  CalendarClock,
  CheckCircle2,
  Clock,
  FileText,
  Phone,
  Printer,
  RefreshCw,
} from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { DashboardIcon } from "@/components/layout/dashboard-icon";

export type ExpiryItem = {
  id: string;
  candidateId: string;
  fileId: string;
  fullName: string;
  candidateNo: string;
  fileNo: string;
  phone: string;
  country: string;
  agent: string;
  docType: "Passport" | "GAMCA Medical" | "Stamped Visa" | "Police Clearance (PCC)";
  docRef: string;
  expiryDate: string;
  daysLeft: number;
  urgency: "EXPIRED" | "CRITICAL" | "WARNING" | "SAFE";
  actionRequired: string;
};

type ExpiryResponse = {
  data: ExpiryItem[];
  counts: {
    expired: number;
    critical: number;
    warning: number;
    safe: number;
    total: number;
  };
};

function formatDate(iso: string): string {
  try {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return iso;
    return d.toLocaleDateString("en-GB", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    });
  } catch {
    return iso;
  }
}

export function ExpiryTrackerPage() {
  const [searchQuery, setSearchQuery] = useState("");
  const [expiryStatusFilter, setExpiryStatusFilter] = useState("ALL");
  const [expiryDocTypeFilter, setExpiryDocTypeFilter] = useState("ALL");

  const { data, isLoading, isError, refetch, isRefetching } = useQuery<ExpiryResponse>({
    queryKey: ["admin-expiry-tracker"],
    queryFn: async () => {
      const res = await fetch("/api/expiry-tracker", { cache: "no-store" });
      if (!res.ok) throw new Error("Failed to load expiry data");
      return res.json();
    },
  });

  const allItems = data?.data || [];
  const counts = data?.counts || { expired: 0, critical: 0, warning: 0, safe: 0, total: 0 };

  const filteredExpiryItems = useMemo(() => {
    return allItems.filter((item) => {
      if (expiryDocTypeFilter !== "ALL" && item.docType !== expiryDocTypeFilter) {
        return false;
      }
      if (expiryStatusFilter !== "ALL") {
        if (expiryStatusFilter === "EXPIRED" && item.urgency !== "EXPIRED") {
          return false;
        }
        if (expiryStatusFilter === "CRITICAL" && item.urgency !== "CRITICAL") {
          return false;
        }
        if (expiryStatusFilter === "WARNING" && item.urgency !== "WARNING") {
          return false;
        }
        if (expiryStatusFilter === "SAFE" && item.urgency !== "SAFE") {
          return false;
        }
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const match = [
          item.fullName,
          item.fileNo,
          item.phone,
          item.docRef,
          item.country,
          item.agent,
        ].some((v) => v.toLowerCase().includes(q));
        if (!match) return false;
      }
      return true;
    });
  }, [allItems, expiryDocTypeFilter, expiryStatusFilter, searchQuery]);

  const timestamp = new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date());

  return (
    <div className="recruitment-dashboard agent-portal-dashboard agent-portal-design" style={{ padding: "0" }}>
      {/* Executive Hero Header */}
      <div className="dashboard-exec-hero">
        <div className="dashboard-welcome">
          <div className="dashboard-live-status">
            <DashboardIcon name="LiveIndicator" />
            <span>DEADLINE &amp; VALIDITY MONITOR</span>
            <small>· Central Operations (SUPER-ADMIN)</small>
          </div>
          <h1>Document Expiry &amp; Validity Tracker</h1>
          <p>{timestamp} · Monitor passport, medical GAMCA, and visa expiration dates to prevent costly delays</p>
        </div>
        <div className="dashboard-exec-ctas">
          <button type="button" className="dashboard-action" onClick={() => window.print()}>
            <Printer size={14} /> Print Expiry Report
          </button>
          <button
            type="button"
            className="dashboard-action primary"
            onClick={() => refetch()}
            disabled={isRefetching}
          >
            <RefreshCw size={14} className={isRefetching ? "animate-spin" : ""} />{" "}
            {isRefetching ? "Refreshing…" : "Refresh"}
          </button>
        </div>
      </div>

      {/* 4 Expiry Urgency Health Cards */}
      <section className="dashboard-kpi-grid" aria-label="Expiry urgency metrics">
        <div
          className="dashboard-kpi-card"
          onClick={() => setExpiryStatusFilter(expiryStatusFilter === "EXPIRED" ? "ALL" : "EXPIRED")}
          role="button"
          tabIndex={0}
          style={{
            cursor: "pointer",
            border: expiryStatusFilter === "EXPIRED" ? "2px solid #dc2626" : undefined,
            background: expiryStatusFilter === "EXPIRED" ? "#fef2f2" : undefined,
          }}
        >
          <div className="dashboard-metric-heading">
            <span>EXPIRED (&lt; 0 DAYS)</span>
            <Clock size={16} color="#dc2626" />
          </div>
          <b style={{ color: "#dc2626" }}>{counts.expired}</b>
          <p>Immediate renewal / re-issue required</p>
        </div>

        <div
          className="dashboard-kpi-card"
          onClick={() => setExpiryStatusFilter(expiryStatusFilter === "CRITICAL" ? "ALL" : "CRITICAL")}
          role="button"
          tabIndex={0}
          style={{
            cursor: "pointer",
            border: expiryStatusFilter === "CRITICAL" ? "2px solid #d97706" : undefined,
            background: expiryStatusFilter === "CRITICAL" ? "#fffbeb" : undefined,
          }}
        >
          <div className="dashboard-metric-heading">
            <span>CRITICAL (&lt; 15 DAYS)</span>
            <Clock size={16} color="#d97706" />
          </div>
          <b style={{ color: "#d97706" }}>{counts.critical}</b>
          <p>Expedite visa stamping immediately</p>
        </div>

        <div
          className="dashboard-kpi-card"
          onClick={() => setExpiryStatusFilter(expiryStatusFilter === "WARNING" ? "ALL" : "WARNING")}
          role="button"
          tabIndex={0}
          style={{
            cursor: "pointer",
            border: expiryStatusFilter === "WARNING" ? "2px solid #ca8a04" : undefined,
            background: expiryStatusFilter === "WARNING" ? "#fefce8" : undefined,
          }}
        >
          <div className="dashboard-metric-heading">
            <span>WARNING (16 - 60 DAYS)</span>
            <Clock size={16} color="#eab308" />
          </div>
          <b style={{ color: "#ca8a04" }}>{counts.warning}</b>
          <p>Approaching expiration threshold</p>
        </div>

        <div
          className="dashboard-kpi-card"
          onClick={() => setExpiryStatusFilter(expiryStatusFilter === "SAFE" ? "ALL" : "SAFE")}
          role="button"
          tabIndex={0}
          style={{
            cursor: "pointer",
            border: expiryStatusFilter === "SAFE" ? "2px solid #16a34a" : undefined,
            background: expiryStatusFilter === "SAFE" ? "#f0fdf4" : undefined,
          }}
        >
          <div className="dashboard-metric-heading">
            <span>SAFE &amp; VALID (&gt; 60 DAYS)</span>
            <CheckCircle2 size={16} color="#16a34a" />
          </div>
          <b style={{ color: "#16a34a" }}>{counts.safe}</b>
          <p>Valid for embassy &amp; flight deployment</p>
        </div>
      </section>

      {/* Expiry Table Section */}
      <section className="dashboard-activity-section" aria-label="Monitored expiration table">
        <div className="dashboard-activity-toolbar">
          <div className="dashboard-active-view-header">
            <div className="dashboard-view-title">
              <CalendarClock size={18} color="#d97706" />
              <span>Document Expiry Tracker</span>
              <span className="dashboard-count-badge warning">
                {filteredExpiryItems.length}
              </span>
            </div>
          </div>

          <div className="dashboard-module-tools">
            <label className="dashboard-search-field">
              <DashboardIcon name="Search" />
              <input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search expiring docs, name..."
              />
            </label>

            <select
              aria-label="Filter by expiration urgency"
              value={expiryStatusFilter}
              onChange={(e) => setExpiryStatusFilter(e.target.value)}
              className="portal-select-filter"
            >
              <option value="ALL">All Deadlines ({allItems.length})</option>
              <option value="EXPIRED">Expired ({counts.expired})</option>
              <option value="CRITICAL">Critical &lt; 15d ({counts.critical})</option>
              <option value="WARNING">Warning (16-60d) ({counts.warning})</option>
              <option value="SAFE">Safe / Valid ({counts.safe})</option>
            </select>

            <select
              aria-label="Filter by document type"
              value={expiryDocTypeFilter}
              onChange={(e) => setExpiryDocTypeFilter(e.target.value)}
              className="portal-select-filter"
            >
              <option value="ALL">All Documents</option>
              <option value="Passport">Passport</option>
              <option value="GAMCA Medical">GAMCA Medical</option>
              <option value="Police Clearance (PCC)">Police PCC</option>
              <option value="Stamped Visa">Stamped Visa</option>
            </select>
          </div>
        </div>

        <div id="dashboard-activity-panel" role="tabpanel">
          <div className="desktop-dashboard-table dashboard-leads-table">
            <table>
              <thead>
                <tr>
                  <th style={{ width: "48px", minWidth: "48px", textAlign: "center" }}>SL</th>
                  <th style={{ minWidth: "240px" }}>CANDIDATE &amp; CONTACT</th>
                  <th style={{ minWidth: "180px" }}>DOCUMENT TYPE &amp; REF</th>
                  <th style={{ minWidth: "150px" }}>EXPIRATION DATE</th>
                  <th style={{ minWidth: "150px" }}>VALIDITY STATUS</th>
                  <th style={{ minWidth: "220px" }}>ACTION REQUIRED</th>
                  <th style={{ minWidth: "140px", width: "140px", textAlign: "right" }}>ACTIONS</th>
                </tr>
              </thead>
              <tbody>
                {isLoading ? (
                  <tr>
                    <td colSpan={7} style={{ padding: "40px", textAlign: "center", color: "#64748b" }}>
                      Loading monitored document expiration items…
                    </td>
                  </tr>
                ) : isError ? (
                  <tr>
                    <td colSpan={7} style={{ padding: "40px", textAlign: "center", color: "#dc2626" }}>
                      Failed to load expiration tracker data.{" "}
                      <button
                        type="button"
                        onClick={() => refetch()}
                        style={{
                          marginLeft: "8px",
                          padding: "4px 10px",
                          fontSize: "12px",
                          borderRadius: "6px",
                          border: "1px solid #dc2626",
                          background: "#fff",
                          cursor: "pointer",
                          color: "#dc2626",
                        }}
                      >
                        Retry
                      </button>
                    </td>
                  </tr>
                ) : filteredExpiryItems.length === 0 ? (
                  <tr>
                    <td colSpan={7} style={{ padding: "60px 20px", textAlign: "center", color: "#64748b" }}>
                      <div style={{ display: "grid", placeItems: "center", gap: "8px" }}>
                        <CheckCircle2 size={32} color="#16a34a" />
                        <b style={{ fontSize: "14px", color: "#0f172a" }}>All document deadlines healthy!</b>
                        <span style={{ fontSize: "12px" }}>No passports, GAMCA medical, or visas approaching expiration.</span>
                      </div>
                    </td>
                  </tr>
                ) : (
                  filteredExpiryItems.map((item, idx) => (
                    <tr key={item.id}>
                      <td style={{ color: "#64748b", fontWeight: 700, textAlign: "center", width: "48px", minWidth: "48px" }}>
                        {idx + 1}
                      </td>

                      {/* Candidate & Contact */}
                      <td style={{ minWidth: "240px" }}>
                        <div className="dashboard-candidate-identity">
                          <Link href={`/file/${item.fileId}`} className="dashboard-candidate-avatar">
                            {item.fullName.slice(0, 2).toUpperCase()}
                          </Link>
                          <div>
                            <Link href={`/file/${item.fileId}`} style={{ textDecoration: "none", color: "inherit" }}>
                              <b>{item.fullName}</b>
                            </Link>
                            <small>
                              <span>{item.fileNo}</span> • <Phone size={10} style={{ display: "inline", verticalAlign: "middle" }} /> {item.phone}
                            </small>
                          </div>
                        </div>
                      </td>

                      {/* Document Type & Ref */}
                      <td style={{ minWidth: "180px" }}>
                        <div style={{ fontWeight: 600, color: "#0f172a" }}>{item.docType}</div>
                        <span style={{ fontSize: "11px", fontFamily: "monospace", color: "#64748b" }}>{item.docRef}</span>
                      </td>

                      {/* Expiration Date */}
                      <td style={{ minWidth: "150px" }}>
                        <b style={{ color: "#0f172a" }}>{formatDate(item.expiryDate)}</b>
                      </td>

                      {/* Validity Status */}
                      <td style={{ minWidth: "150px" }}>
                        <span
                          className={`badge ${
                            item.urgency === "CRITICAL" || item.urgency === "EXPIRED"
                              ? "overdue"
                              : item.urgency === "WARNING"
                              ? "attention"
                              : "on-track"
                          }`}
                        >
                          {item.daysLeft < 0
                            ? `Expired ${Math.abs(item.daysLeft)}d ago`
                            : `${item.daysLeft} days remaining`}
                        </span>
                      </td>

                      {/* Action Required */}
                      <td style={{ minWidth: "220px" }}>
                        <span style={{ fontSize: "12px", color: "#475569" }}>
                          {item.actionRequired}
                        </span>
                      </td>

                      {/* Actions */}
                      <td style={{ minWidth: "140px", textAlign: "right" }}>
                        <Link href={`/file/${item.fileId}`} className="dashboard-profile-link primary">
                          <FileText size={12} style={{ marginRight: "4px" }} /> Dossier →
                        </Link>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
            <div className="dashboard-table-summary">
              Showing {filteredExpiryItems.length} of {allItems.length} monitored document expiration items
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
