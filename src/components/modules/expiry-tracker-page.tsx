"use client";

import { useQuery } from "@tanstack/react-query";
import {
  CheckCircle2,
  ChevronDown,
  Clock,
  FileText,
  Phone,
  Printer,
  RefreshCw,
  Search,
  X,
} from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";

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
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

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

  const totalPages = Math.max(1, Math.ceil(filteredExpiryItems.length / pageSize));
  const paginatedItems = useMemo(() => {
    const start = (page - 1) * pageSize;
    return filteredExpiryItems.slice(start, start + pageSize);
  }, [filteredExpiryItems, page, pageSize]);

  const timestamp = new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date());

  return (
    <div className="agents-page country-design-page channel-partners-design expiry-tracker-page">
      {/* 1. Breadcrumb matching Agents & Channel Partners */}
      <div className="country-design-breadcrumb">Dashboard / Document / Expiry Tracker</div>

      {/* 2. Page Heading matching Agents & Channel Partners */}
      <div className="country-design-heading">
        <div>
          <h1>📅 Document Expiry &amp; Validity Tracker</h1>
          <p>{timestamp} · Monitor passport, medical GAMCA, and visa expiration dates to prevent costly delays.</p>
        </div>
        <div className="country-design-actions">
          <button data-action-ui="neutral" data-action-size="normal" type="button" onClick={() => window.print()} title="Print Expiry Report">
            <Printer size={13} /> Print Expiry Report
          </button>
          <button
            data-action-ui="primary"
            data-action-size="normal"
            type="button"
            onClick={() => refetch()}
            disabled={isRefetching}
            title="Refresh expiry data"
          >
            <RefreshCw size={13} className={isRefetching ? "animate-spin" : ""} />{" "}
            {isRefetching ? "Refreshing…" : "Refresh"}
          </button>
        </div>
      </div>

      {/* 3. 4 Expiry Urgency Health Cards matching Agents & Channel Partners */}
      <div className="country-design-metrics channel-partner-metrics" style={{ gridTemplateColumns: "repeat(4, minmax(0, 1fr))" }}>
        <div
          className="country-design-metric"
          onClick={() => { setExpiryStatusFilter(expiryStatusFilter === "EXPIRED" ? "ALL" : "EXPIRED"); setPage(1); }}
          style={{ cursor: "pointer", border: expiryStatusFilter === "EXPIRED" ? "2px solid #ef4444" : undefined }}
          title="Click to filter Expired Documents"
        >
          <div>
            <span>Expired (&lt; 0 Days)</span>
            <Clock size={16} color="#ef4444" />
          </div>
          <b style={{ color: counts.expired > 0 ? "#dc2626" : undefined }}>{counts.expired}</b>
          <p>Immediate renewal / re-issue required</p>
        </div>

        <div
          className="country-design-metric"
          onClick={() => { setExpiryStatusFilter(expiryStatusFilter === "CRITICAL" ? "ALL" : "CRITICAL"); setPage(1); }}
          style={{ cursor: "pointer", border: expiryStatusFilter === "CRITICAL" ? "2px solid #f59e0b" : undefined }}
          title="Click to filter Critical Documents"
        >
          <div>
            <span>Critical (&lt; 15 Days)</span>
            <Clock size={16} color="#f59e0b" />
          </div>
          <b style={{ color: counts.critical > 0 ? "#d97706" : undefined }}>{counts.critical}</b>
          <p>Expedite visa stamping immediately</p>
        </div>

        <div
          className="country-design-metric"
          onClick={() => { setExpiryStatusFilter(expiryStatusFilter === "WARNING" ? "ALL" : "WARNING"); setPage(1); }}
          style={{ cursor: "pointer", border: expiryStatusFilter === "WARNING" ? "2px solid #eab308" : undefined }}
          title="Click to filter Approaching Expiration"
        >
          <div>
            <span>Warning (16 - 60 Days)</span>
            <Clock size={16} color="#eab308" />
          </div>
          <b style={{ color: counts.warning > 0 ? "#ca8a04" : undefined }}>{counts.warning}</b>
          <p>Approaching expiration threshold</p>
        </div>

        <div
          className="country-design-metric"
          onClick={() => { setExpiryStatusFilter(expiryStatusFilter === "SAFE" ? "ALL" : "SAFE"); setPage(1); }}
          style={{ cursor: "pointer", border: expiryStatusFilter === "SAFE" ? "2px solid #16a34a" : undefined }}
          title="Click to filter Safe & Valid"
        >
          <div>
            <span>Safe &amp; Valid (&gt; 60 Days)</span>
            <CheckCircle2 size={16} color="#16a34a" />
          </div>
          <b style={{ color: counts.safe > 0 ? "#16a34a" : undefined }}>{counts.safe}</b>
          <p>Valid for embassy &amp; flight deployment</p>
        </div>
      </div>

      {/* 4. Results Workspace matching Agents & Channel Partners */}
      <div className="agents-results-panel country-design-workspace channel-partner-workspace">
        <div className="country-design-filters channel-partner-toolbar">
          <div className="channel-partner-filter-fields" style={{ display: "flex", flexWrap: "wrap", gap: "8px", alignItems: "center" }}>
            <label className="country-design-search channel-partner-search" style={{ width: "340px" }}>
              <Search size={13} />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => { setSearchQuery(e.target.value); setPage(1); }}
                aria-label="Search monitored documents"
                placeholder="Search candidate name, phone, passport, file..."
              />
              {searchQuery && (
                <button
                  data-action-ui="ghost"
                  data-action-size="icon"
                  type="button"
                  aria-label="Clear search"
                  onClick={() => { setSearchQuery(""); setPage(1); }}
                >
                  <X size={14} />
                </button>
              )}
            </label>

            <label className="country-design-select">
              <select
                aria-label="Filter by deadline urgency"
                value={expiryStatusFilter}
                onChange={(e) => { setExpiryStatusFilter(e.target.value); setPage(1); }}
              >
                <option value="ALL">All Deadlines ({allItems.length})</option>
                <option value="EXPIRED">Expired ({counts.expired})</option>
                <option value="CRITICAL">Critical &lt; 15d ({counts.critical})</option>
                <option value="WARNING">Warning (16–60d) ({counts.warning})</option>
                <option value="SAFE">Safe / Valid ({counts.safe})</option>
              </select>
              <ChevronDown size={12} aria-hidden="true" />
            </label>

            <label className="country-design-select">
              <select
                aria-label="Filter by document type"
                value={expiryDocTypeFilter}
                onChange={(e) => { setExpiryDocTypeFilter(e.target.value); setPage(1); }}
              >
                <option value="ALL">All Documents</option>
                <option value="Passport">Passport</option>
                <option value="GAMCA Medical">GAMCA Medical</option>
                <option value="Police Clearance (PCC)">Police Clearance (PCC)</option>
                <option value="Stamped Visa">Stamped Visa</option>
              </select>
              <ChevronDown size={12} aria-hidden="true" />
            </label>
          </div>

          <label className="country-design-page-size">
            Per Page:
            <span className="country-design-select">
              <select
                aria-label="Items per page"
                value={pageSize}
                onChange={(e) => { setPageSize(Number(e.target.value)); setPage(1); }}
              >
                <option value="10">10</option>
                <option value="20">20</option>
                <option value="50">50</option>
              </select>
              <ChevronDown size={12} aria-hidden="true" />
            </span>
          </label>
        </div>

        {/* Count Header */}
        <div className="country-design-count">
          <span>Showing {filteredExpiryItems.length ? (page - 1) * pageSize + 1 : 0}–{Math.min(page * pageSize, filteredExpiryItems.length)} of {filteredExpiryItems.length} Monitored Documents</span>
          <div className="expiry-result-summary" aria-label="Document deadline summary">
            <span className="expiry-summary-expired">{counts.expired} Expired</span>
            <span className="expiry-summary-critical">{counts.critical} Critical</span>
            <span className="expiry-summary-warning">{counts.warning} Approaching</span>
            <span className="expiry-summary-valid">{counts.safe} Valid</span>
          </div>
        </div>

        {/* Expiry Table matching Agents & Channel Partners */}
        <div className="desktop-agents-table country-design-table channel-partner-table" style={{ width: "100%", overflowX: "auto" }}>
          <table style={{ width: "100%", minWidth: "1280px", borderCollapse: "collapse" }}>
            <thead>
              <tr>
                <th style={{ width: "50px", textAlign: "center" }}>SL</th>
                <th style={{ minWidth: "260px" }}>Candidate &amp; Contact</th>
                <th style={{ minWidth: "180px" }}>Document Type &amp; Ref</th>
                <th style={{ width: "150px" }}>Expiration Date</th>
                <th style={{ width: "160px" }}>Validity Status</th>
                <th style={{ minWidth: "240px" }}>Action Required</th>
                <th style={{ width: "120px", textAlign: "right" }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                <tr>
                  <td colSpan={7} className="channel-partner-empty">
                    Loading monitored document expiration items…
                  </td>
                </tr>
              ) : isError ? (
                <tr>
                  <td colSpan={7} className="channel-partner-empty" style={{ color: "#dc2626" }}>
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
                  <td colSpan={7} className="channel-partner-empty">
                    <div style={{ display: "grid", placeItems: "center", gap: "8px" }}>
                      <CheckCircle2 size={32} color="#16a34a" />
                      <b style={{ fontSize: "14px", color: "#1d1d1f" }}>All document deadlines healthy!</b>
                      <span style={{ fontSize: "12px" }}>No passports, GAMCA medical, or visas approaching expiration.</span>
                    </div>
                  </td>
                </tr>
              ) : (
                paginatedItems.map((item, idx) => {
                  const tone = ["blue", "purple", "orange", "green"][idx % 4];
                  return (
                    <tr key={item.id} className={`channel-partner-row tone-${tone}`}>
                      <td className="channel-partner-serial" style={{ textAlign: "center" }}>
                        {(page - 1) * pageSize + idx + 1}
                      </td>

                      {/* Candidate & Contact */}
                      <td>
                        <div className="channel-partner-identity">
                          <div className="channel-partner-avatar">
                            {item.fullName.slice(0, 2).toUpperCase()}
                          </div>
                          <div>
                            <Link href={`/file/${item.fileId}`}>{item.fullName}</Link>
                            <small>
                              <span>{item.fileNo}</span> • <Phone size={10} style={{ display: "inline", verticalAlign: "middle" }} /> {item.phone}
                            </small>
                          </div>
                        </div>
                      </td>

                      {/* Document Type & Ref */}
                      <td>
                        <div style={{ fontWeight: 600, color: "#1d1d1f", fontSize: "12px" }}>{item.docType}</div>
                        <small style={{ color: "#6b6b73", fontSize: "11px" }}>{item.docRef}</small>
                      </td>

                      {/* Expiration Date */}
                      <td>
                        <span style={{ fontWeight: 600, color: "#1d1d1f", fontSize: "12px" }}>
                          {formatDate(item.expiryDate)}
                        </span>
                      </td>

                      {/* Validity Status */}
                      <td>
                        <span
                          className="channel-partner-status"
                          style={
                            item.urgency === "EXPIRED"
                              ? { background: "#fff0f0", color: "#ff3b30" }
                              : item.urgency === "CRITICAL"
                              ? { background: "#fffbeb", color: "#d97706" }
                              : item.urgency === "WARNING"
                              ? { background: "#fefce8", color: "#ca8a04" }
                              : { background: "#e5f8eb", color: "#34c759" }
                          }
                        >
                          {item.daysLeft < 0
                            ? `Expired ${Math.abs(item.daysLeft)}d ago`
                            : `${item.daysLeft} days remaining`}
                        </span>
                      </td>

                      {/* Action Required */}
                      <td>
                        <span style={{ fontSize: "12px", color: "#6b6b73", lineHeight: 1.4 }}>
                          {item.actionRequired}
                        </span>
                      </td>

                      {/* Actions */}
                      <td style={{ textAlign: "right" }}>
                        <div className="channel-partner-row-actions" style={{ justifyContent: "flex-end" }}>
                          <Link
                            data-action-ui="secondary"
                            data-action-size="compact"
                            href={`/file/${item.fileId}`}
                            className="channel-partner-profile"
                          >
                            <FileText size={12} style={{ marginRight: "4px" }} /> Dossier →
                          </Link>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination footer matching Agents & Channel Partners */}
        <div className="country-design-pagination">
          <span>
            Showing {filteredExpiryItems.length ? (page - 1) * pageSize + 1 : 0}–{Math.min(page * pageSize, filteredExpiryItems.length)} of {filteredExpiryItems.length} Total Monitored Documents
          </span>
          <div>
            <button
              data-action-ui="neutral"
              data-action-size="normal"
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              ← Previous
            </button>
            <span className="country-design-page-indicator">
              Page {page} of {totalPages}
            </span>
            <button
              data-action-ui="neutral"
              data-action-size="normal"
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            >
              Next →
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
