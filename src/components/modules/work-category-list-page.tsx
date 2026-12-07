"use client";
import "./work-category-list.css";
import { useQuery } from "@tanstack/react-query";
import { Briefcase, Building2, ChevronDown, ChevronUp, Download, Globe2, Search, UsersRound } from "lucide-react";
import Link from "next/link";
import { Fragment, useMemo, useState } from "react";
import { resolveCountryFlagEmoji } from "@/lib/country-data";
import { useAccess } from "@/hooks/use-access";

type Summary = {
  country: string;
  category: string;
  candidates: number;
  companies: string[];
  status: string;
  workLocation: string;
  workHour: string;
};
type Candidate = {
  id: string;
  candidateNo: string;
  fullName: string;
  phone: string;
  passportNo: string | null;
  status: string;
  source: string | null;
  createdAt: string;
  createdBy: string;
};

const flagOf = (country: string) => resolveCountryFlagEmoji(undefined, country) || "🌐";
const dateLabel = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });

export function WorkCategoryListPage() {
  const { allows } = useAccess();
  const canManageCategories = allows("office-vendor", "read");
  const [country, setCountry] = useState("");
  const [search, setSearch] = useState("");
  const [applied, setApplied] = useState("");
  const [fill, setFill] = useState<"" | "with" | "empty">("");
  const [pageSize, setPageSize] = useState(10);
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<string | null>(null);

  const summary = useQuery({
    queryKey: ["work-category-summary"],
    queryFn: async () => {
      const res = await fetch("/api/work-categories/summary", { cache: "no-store" });
      if (!res.ok) throw new Error("Could not load work categories");
      return (await res.json()).data as Summary[];
    },
  });

  const rows = useMemo(() => summary.data ?? [], [summary.data]);
  const countries = useMemo(() => Array.from(new Set(rows.map((r) => r.country))).sort(), [rows]);
  const countByCountry = useMemo(() => {
    const m = new Map<string, number>();
    rows.forEach((r) => m.set(r.country, (m.get(r.country) ?? 0) + r.candidates));
    return m;
  }, [rows]);

  const filtered = useMemo(
    () =>
      rows.filter(
        (r) =>
          (!country || r.country === country) &&
          (!applied || r.category.toLowerCase().includes(applied.toLowerCase()) || r.companies.some((c) => c.toLowerCase().includes(applied.toLowerCase()))) &&
          (fill === "" || (fill === "with" ? r.candidates > 0 : r.candidates === 0)),
      ),
    [rows, country, applied, fill],
  );

  const scopeRows = country ? rows.filter((r) => r.country === country) : rows;
  const totalCandidates = scopeRows.reduce((n, r) => n + r.candidates, 0);
  const emptyCount = scopeRows.filter((r) => r.candidates === 0).length;
  const top = [...scopeRows].sort((a, b) => b.candidates - a.candidates)[0];

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const start = (safePage - 1) * pageSize;
  const pageRows = filtered.slice(start, start + pageSize);

  function downloadCsv() {
    const header = ["Country", "Work Category", "Companies", "Work Location", "Work Hours", "Status", "Candidates"];
    const lines = filtered.map((r) => [r.country, r.category, r.companies.join(" | "), r.workLocation, r.workHour, r.status, String(r.candidates)]);
    const csv = [header, ...lines].map((l) => l.map((v) => `"${v.replace(/"/g, '""')}"`).join(",")).join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "work-categories.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  const metrics = [
    { label: "Work Categories", value: scopeRows.length, description: country ? `In ${country}` : "Across all countries", Icon: Briefcase, tone: "blue" },
    { label: "Total Candidates", value: totalCandidates, description: "Registered in these categories", Icon: UsersRound, tone: "green" },
    { label: "Top Category", value: top && top.candidates > 0 ? top.category : "—", description: top && top.candidates > 0 ? `${top.candidates} candidates · ${top.country}` : "No candidates yet", Icon: Globe2, tone: "purple" },
    { label: "Without Candidates", value: emptyCount, description: "Categories waiting for candidates", Icon: Building2, tone: "orange" },
  ];

  return (
    <div className="country-design-page directory-design-page work-category-list-page" aria-busy={summary.isFetching}>
      <nav className="country-design-breadcrumb" aria-label="Breadcrumb">
        <Link href="/dashboard">Dashboard</Link> / Work Category List
      </nav>
      <header className="country-design-heading">
        <div>
          <h1>Work Category List</h1>
          <p>Candidates grouped by the work category they applied for, per destination country.</p>
        </div>
        <div className="country-design-actions directory-design-actions">
          <button data-action-ui="neutral" data-action-size="normal" type="button" onClick={downloadCsv}>
            <Download size={14} /> Export CSV
          </button>
          {/* Only people who can open Works & Categories get the shortcut; everyone else would land on "Access not granted". */}
          {canManageCategories && (
            <Link
              data-action-ui="primary"
              data-action-size="normal"
              href="/module/call-center/works-and-categories"
              style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
            >
              Manage Categories
            </Link>
          )}
        </div>
      </header>

      <section className="country-design-metrics directory-design-metrics" aria-label="Work category summary">
        {metrics.map(({ label, value, description, Icon, tone }) => (
          <article key={label} className="country-design-metric">
            <div>
              <span>{label}</span>
              <Icon size={16} className={`directory-icon-${tone}`} />
            </div>
            <b style={typeof value === "string" ? { fontSize: 22, lineHeight: "34px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } : undefined}>{value}</b>
            <p>{description}</p>
          </article>
        ))}
      </section>

      <section className="country-design-workspace directory-design-workspace" aria-label="Work categories">
        <div
          className="country-design-tabs directory-design-country-tabs"
          style={{ display: "flex", alignItems: "center", padding: "14px 20px", borderBottom: "1px solid #e5e5ea", minHeight: 60, gap: 16, flexWrap: "wrap" }}
        >
          <div role="group" aria-label="Filter by country" style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            {[{ id: "", label: "All Countries", flag: "🌍", count: rows.reduce((n, r) => n + r.candidates, 0) }, ...countries.map((c) => ({ id: c, label: c, flag: flagOf(c), count: countByCountry.get(c) ?? 0 }))].map((c) => (
              <button
                key={c.id || "all"}
                type="button"
                aria-pressed={country === c.id}
                className={country === c.id ? "selected" : ""}
                onClick={() => {
                  setCountry(c.id);
                  setPage(1);
                  setOpen(null);
                }}
              >
                {c.flag} {c.label} · {c.count} {c.count === 1 ? "candidate" : "candidates"}
              </button>
            ))}
          </div>
        </div>

        <form
          className="country-design-filters directory-design-filters"
          onSubmit={(e) => {
            e.preventDefault();
            setApplied(search.trim());
            setPage(1);
          }}
        >
          <div className="country-design-filter-fields">
            <label className="country-design-search directory-design-search">
              <Search size={14} aria-hidden="true" />
              <input aria-label="Search work category" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Work category or company..." />
            </label>
            <div className="country-design-select">
              <select
                aria-label="Candidates filter"
                value={fill}
                onChange={(e) => {
                  setFill(e.target.value as "" | "with" | "empty");
                  setPage(1);
                }}
              >
                <option value="">All Categories</option>
                <option value="with">With Candidates</option>
                <option value="empty">Without Candidates</option>
              </select>
              <span className="directory-select-arrow" aria-hidden="true">⌄</span>
            </div>
            <button data-action-ui="primary" data-action-size="normal" type="submit" className="directory-design-filter-button">Apply</button>
            <button
              data-action-ui="neutral"
              data-action-size="normal"
              type="button"
              className="directory-design-filter-button"
              onClick={() => {
                setSearch("");
                setApplied("");
                setFill("");
                setCountry("");
                setPage(1);
              }}
            >
              Clear
            </button>
          </div>
          <label className="country-design-page-size">
            Per Page:
            <span className="country-design-select">
              <select
                aria-label="Categories per page"
                value={pageSize}
                onChange={(e) => {
                  setPageSize(Number(e.target.value));
                  setPage(1);
                }}
              >
                {[10, 20, 50].map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
              <span className="directory-select-arrow" aria-hidden="true">⌄</span>
            </span>
          </label>
        </form>

        <div className="country-design-count">
          Showing {filtered.length ? start + 1 : 0}–{Math.min(start + pageSize, filtered.length)} of {filtered.length} Total Work Categories
        </div>

        <div className="country-design-table directory-design-table" style={{ overflowX: "auto", width: "100%" }}>
          <table style={{ minWidth: 980, width: "100%" }}>
            <thead>
              <tr>
                {["SL", "Work Category", "Country", "Company", "Location & Hours", "Candidates", "Status", "Actions"].map((h) => <th key={h}>{h}</th>)}
              </tr>
            </thead>
            <tbody style={{ opacity: summary.isFetching ? 0.75 : 1 }}>
              {pageRows.map((r, i) => {
                const id = `${r.country}||${r.category}`;
                const isOpen = open === id;
                const share = totalCandidates ? Math.round((r.candidates / totalCandidates) * 100) : 0;
                return (
                  <Fragment key={id}>
                    <tr>
                      <td className="country-design-serial">{start + i + 1}</td>
                      <td>
                        <div className="country-design-cell"><b style={{ color: "#1d1d1f" }}>{r.category}</b></div>
                      </td>
                      <td>
                        <span className="country-design-stage">{flagOf(r.country)} {r.country}</span>
                      </td>
                      <td>
                        <div className="country-design-cell client">
                          <b>{r.companies[0] ?? "—"}</b>
                          {r.companies.length > 1 && <small>+{r.companies.length - 1} more</small>}
                        </div>
                      </td>
                      <td>
                        <div className="country-design-cell">
                          <b>{r.workLocation ? `📍 ${r.workLocation}` : "—"}</b>
                          {r.workHour && <small>⏱️ {r.workHour}</small>}
                        </div>
                      </td>
                      <td>
                        <div className="country-design-cell">
                          <b style={{ color: "#1d1d1f" }}>{r.candidates} {r.candidates === 1 ? "candidate" : "candidates"}</b>
                          <small>{share}% of total</small>
                        </div>
                      </td>
                      <td>
                        <span className={`country-design-status works-design-status ${r.status === "Active" ? "active" : "full"}`}>{r.status}</span>
                      </td>
                      <td>
                        <button
                          type="button"
                          data-action-ui="secondary"
                          data-action-size="compact"
                          className="country-design-dossier works-design-edit"
                          disabled={r.candidates === 0}
                          onClick={() => setOpen(isOpen ? null : id)}
                        >
                          {isOpen ? <>Hide <ChevronUp size={12} /></> : <>View Candidates <ChevronDown size={12} /></>}
                        </button>
                      </td>
                    </tr>
                    {isOpen && (
                      <tr>
                        <td colSpan={8} style={{ padding: 0, background: "#fafafc" }}>
                          <CandidatePanel row={r} />
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
              {!pageRows.length && (
                <tr>
                  <td colSpan={8} className="country-design-empty">
                    {summary.isLoading ? "Loading work categories..." : "No work categories found. Add one in Works & Categories."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="work-category-mobile-list" aria-label="Work category list">
          {summary.isError && <p role="alert">Could not load work categories. Please try again.</p>}
          {pageRows.map((r) => {
            const id = `${r.country}||${r.category}`;
            const isOpen = open === id;
            return <article className="work-category-mobile-card" key={id}>
              <header><h2>{r.category}</h2><span className={`country-design-status works-design-status ${r.status === "Active" ? "active" : "full"}`}>{r.status}</span></header>
              <p>{flagOf(r.country)} {r.country}</p>
              <dl>
                <div><dt>Company</dt><dd>{r.companies.join(", ") || "—"}</dd></div>
                <div><dt>Location</dt><dd>{r.workLocation || "—"}</dd></div>
                <div><dt>Work hours</dt><dd>{r.workHour || "—"}</dd></div>
                <div><dt>Candidates</dt><dd>{r.candidates}</dd></div>
              </dl>
              <button type="button" data-action-ui="secondary" data-action-size="normal"
                aria-expanded={isOpen} disabled={r.candidates === 0}
                onClick={() => setOpen(isOpen ? null : id)}>
                {isOpen ? <>Hide Candidates <ChevronUp size={14} /></> : <>View Candidates <ChevronDown size={14} /></>}
              </button>
              {isOpen && <CandidatePanel row={r} />}
            </article>;
          })}
          {!pageRows.length && !summary.isError && <p role="status">{summary.isLoading ? "Loading work categories..." : "No work categories found. Add one in Works & Categories."}</p>}
        </div>

        <div className="country-design-pagination">
          <span>{filtered.length} Total Work Categories</span>
          <div>
            <button data-action-ui="neutral" data-action-size="normal" type="button" disabled={safePage <= 1} onClick={() => setPage(safePage - 1)}>← Previous</button>
            <span className="country-design-page-indicator">Page {safePage} of {totalPages}</span>
            <button data-action-ui="neutral" data-action-size="normal" type="button" disabled={safePage >= totalPages} onClick={() => setPage(safePage + 1)}>Next →</button>
          </div>
        </div>
      </section>
    </div>
  );
}

function CandidatePanel({ row }: { row: Summary }) {
  const list = useQuery({
    queryKey: ["work-category-candidates", row.country, row.category],
    queryFn: async () => {
      const res = await fetch(`/api/work-categories/candidates?country=${encodeURIComponent(row.country)}&category=${encodeURIComponent(row.category)}`, { cache: "no-store" });
      if (!res.ok) throw new Error("Could not load candidates");
      return (await res.json()).data as Candidate[];
    },
  });
  return (
    <div className="work-category-candidate-panel" style={{ padding: "12px 20px 16px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10, gap: 8, flexWrap: "wrap" }}>
        <b style={{ fontSize: 13, color: "#1d1d1f" }}>
          {flagOf(row.country)} {row.category} · {row.country}
        </b>
        <Link href={`/candidates?country=${encodeURIComponent(row.country)}`} style={{ fontSize: 12, fontWeight: 700, color: "#4f46e5" }}>
          Open full candidate list for {row.country} →
        </Link>
      </div>
      {list.isLoading && <p style={{ fontSize: 13, color: "#6b6b73", margin: 0 }}>Loading candidates...</p>}
      {list.isError && <p style={{ fontSize: 13, color: "#b91c1c", margin: 0 }}>Could not load candidates.</p>}
      {list.data && <div className="work-category-mobile-candidates">
        {list.data.map((c) => <article key={c.id}>
          <header><b>{c.fullName}</b><span>{c.status}</span></header>
          <small>{c.candidateNo}</small>
          <dl>
            <div><dt>Phone</dt><dd>{c.phone}</dd></div>
            <div><dt>Passport</dt><dd>{c.passportNo || "—"}</dd></div>
            <div><dt>Agent / Source</dt><dd>{c.source || "Direct"}</dd></div>
            <div><dt>Added by</dt><dd>{c.createdBy}</dd></div>
            <div><dt>Created</dt><dd>{dateLabel(c.createdAt)}</dd></div>
          </dl>
        </article>)}
        {!list.data.length && <p>No candidates in this category.</p>}
      </div>}
      {list.data && (
        <div className="country-design-table directory-design-table" style={{ overflowX: "auto" }}>
          <table style={{ minWidth: 860, width: "100%" }}>
            <thead>
              <tr>{["SL", "Candidate", "Contact", "Passport", "Agent / Source", "Added By", "Created", "Status"].map((h) => <th key={h}>{h}</th>)}</tr>
            </thead>
            <tbody>
              {list.data.map((c, i) => (
                <tr key={c.id}>
                  <td className="country-design-serial">{i + 1}</td>
                  <td>
                    <div className="country-design-cell">
                      <b style={{ color: "#1d1d1f" }}>{c.fullName}</b>
                      <small>{c.candidateNo}</small>
                    </div>
                  </td>
                  <td>{c.phone}</td>
                  <td>{c.passportNo || "—"}</td>
                  <td>{c.source || "Direct"}</td>
                  <td>{c.createdBy}</td>
                  <td>{dateLabel(c.createdAt)}</td>
                  <td><span className="country-design-status works-design-status active">{c.status}</span></td>
                </tr>
              ))}
              {!list.data.length && (
                <tr><td colSpan={8} className="country-design-empty">No candidates in this category.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
