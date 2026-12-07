"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Globe, KeyRound, LogIn, Search, ShieldAlert, Users } from "lucide-react";
import { roleLabel } from "@/lib/roles";
import styles from "./login-log.module.css";

type LogRow = {
  id: string;
  createdAt: string;
  identity: string;
  result: string;
  reason: string | null;
  ip: string | null;
  device: string | null;
  userAgent: string | null;
  userName: string | null;
  userRole: string | null;
};
type LogResponse = {
  data: LogRow[];
  summary: { successToday: number; failedToday: number; activeSessions: number; uniqueUsersToday: number };
  meta: { page: number; pageSize: number; total: number; totalPages: number };
};

function describeAgent(ua: string | null, device: string | null) {
  if (!ua) return { browser: "Unknown browser", os: device || "Unknown device" };
  const browser = /edg\//i.test(ua) ? "Edge" : /opr\/|opera/i.test(ua) ? "Opera" : /chrome|crios/i.test(ua) ? "Chrome" : /firefox|fxios/i.test(ua) ? "Firefox" : /safari/i.test(ua) ? "Safari" : "Browser";
  const os = /windows/i.test(ua) ? "Windows" : /iphone|ipad|ios/i.test(ua) ? "iOS" : /android/i.test(ua) ? "Android" : /mac os|macintosh/i.test(ua) ? "macOS" : /linux/i.test(ua) ? "Linux" : device || "Unknown OS";
  return { browser, os };
}

const dateTime = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: true });

export function LoginLogPanel() {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [filters, setFilters] = useState({ q: "", result: "", from: "", to: "" });
  const [applied, setApplied] = useState(filters);

  const query = useQuery<LogResponse>({
    queryKey: ["admin-login-log", page, pageSize, applied],
    queryFn: async ({ signal }) => {
      const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
      Object.entries(applied).forEach(([key, value]) => value && params.set(key, value));
      const response = await fetch(`/api/admin/login-log?${params}`, { signal, cache: "no-store" });
      if (!response.ok) throw new Error("Could not load the login log.");
      return response.json();
    },
    refetchInterval: 30_000,
    placeholderData: (previous) => previous,
  });

  const rows = query.data?.data ?? [];
  const summary = query.data?.summary;
  const meta = query.data?.meta ?? { page, pageSize, total: 0, totalPages: 1 };
  const apply = () => { setApplied(filters); setPage(1); };
  const clear = () => { const blank = { q: "", result: "", from: "", to: "" }; setFilters(blank); setApplied(blank); setPage(1); };
  const dirty = Object.values(applied).some(Boolean);

  return (
    <section className={styles.root}>
      <nav className={styles.breadcrumb} aria-label="Breadcrumb">
        <span>Dashboard</span><ChevronRight size={13} /><span>Administration</span><ChevronRight size={13} /><b>Login Log</b>
      </nav>

      <header className={styles.header}>
        <h1>Login Log</h1>
        <p>See who signed in, when, from which device and IP, and every failed attempt. Visible to the Super Administrator only.</p>
      </header>

      <section className={styles.stats} aria-label="Today's login summary">
        <article>
          <div><span>Successful logins</span><i className={styles.green}><LogIn size={15} /></i></div>
          <b>{summary?.successToday ?? "–"}</b>
          <small>Signed in today</small>
        </article>
        <article>
          <div><span>Failed attempts</span><i className={styles.red}><ShieldAlert size={15} /></i></div>
          <b>{summary?.failedToday ?? "–"}</b>
          <small>Wrong password or blocked today</small>
        </article>
        <article>
          <div><span>Users signed in</span><i className={styles.blue}><Users size={15} /></i></div>
          <b>{summary?.uniqueUsersToday ?? "–"}</b>
          <small>Unique accounts today</small>
        </article>
        <article>
          <div><span>Active sessions</span><i className={styles.purple}><KeyRound size={15} /></i></div>
          <b>{summary?.activeSessions ?? "–"}</b>
          <small>Signed in right now</small>
        </article>
      </section>

      <section className={styles.card}>
        <form className={styles.filters} onSubmit={(event) => { event.preventDefault(); apply(); }}>
          <label className={styles.search}>
            <Search size={15} />
            <input aria-label="Search" placeholder="Search name, email, username or IP…" value={filters.q} onChange={(e) => setFilters({ ...filters, q: e.target.value })} />
          </label>
          <select aria-label="Result" value={filters.result} onChange={(e) => setFilters({ ...filters, result: e.target.value })}>
            <option value="">All results</option>
            <option value="Success">Successful</option>
            <option value="Failed">Failed</option>
            <option value="Rate-Limited">Rate-limited</option>
          </select>
          <label className={styles.date}><span>From</span><input type="date" value={filters.from} onChange={(e) => setFilters({ ...filters, from: e.target.value })} /></label>
          <label className={styles.date}><span>To</span><input type="date" value={filters.to} onChange={(e) => setFilters({ ...filters, to: e.target.value })} /></label>
          <button type="submit" className={styles.primary}>Apply</button>
          {(dirty || Object.values(filters).some(Boolean)) && <button type="button" className={styles.ghost} onClick={clear}>Clear</button>}
        </form>

        <div className={styles.summaryBar}>
          <span>Showing <b>{meta.total ? (page - 1) * pageSize + 1 : 0}</b>–<b>{Math.min(page * pageSize, meta.total)}</b> of <b>{meta.total}</b> records</span>
          <label>Per page
            <select value={pageSize} onChange={(e) => { setPageSize(Number(e.target.value)); setPage(1); }}>
              <option>10</option><option>20</option><option>50</option><option>100</option>
            </select>
          </label>
        </div>

        {query.isError && <div className={styles.error}>The login log could not be loaded. Try again.</div>}

        <div className={styles.tableWrap}>
          <table>
            <thead>
              <tr><th>Date &amp; time</th><th>User</th><th>Result</th><th>IP address</th><th>Device</th><th>Note</th></tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const agent = describeAgent(row.userAgent, row.device);
                const ok = row.result === "Success";
                return (
                  <tr key={row.id}>
                    <td className={styles.nowrap}>{dateTime.format(new Date(row.createdAt))}</td>
                    <td>
                      <div className={styles.user}>
                        <span className={styles.avatar}>{(row.userName || row.identity).slice(0, 2).toUpperCase()}</span>
                        <div>
                          <b>{row.userName ?? "Unknown account"}</b>
                          <small>{row.identity}{row.userRole ? ` · ${roleLabel(row.userRole)}` : ""}</small>
                        </div>
                      </div>
                    </td>
                    <td><span className={`${styles.pill} ${ok ? styles.ok : row.result === "Failed" ? styles.fail : styles.warn}`}>{ok ? "Successful" : row.result === "Failed" ? "Failed" : "Rate-limited"}</span></td>
                    <td className={styles.nowrap}><span className={styles.ip}><Globe size={12} />{row.ip ?? "Unknown"}</span></td>
                    <td><b className={styles.deviceName}>{agent.browser}</b><small className={styles.deviceSub}>{agent.os}</small></td>
                    <td className={styles.reason}>{row.reason ?? (ok ? "Signed in" : "—")}</td>
                  </tr>
                );
              })}
              {!rows.length && !query.isFetching && (
                <tr><td colSpan={6} className={styles.empty}>No login activity matches these filters.</td></tr>
              )}
            </tbody>
          </table>
        </div>

        <footer className={styles.pager}>
          <button type="button" disabled={page <= 1} onClick={() => setPage(page - 1)}><ChevronLeft size={15} /> Previous</button>
          <span>Page {page} of {meta.totalPages}</span>
          <button type="button" disabled={page >= meta.totalPages} onClick={() => setPage(page + 1)}>Next <ChevronRight size={15} /></button>
        </footer>
      </section>
    </section>
  );
}
