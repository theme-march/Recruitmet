"use client";
import { useState, type ReactNode } from "react";
import { Search, X } from "lucide-react";
import { paginateDossierRows } from "@/lib/dossier-pagination";

export function DossierTablePager<T>({ rows, label, children, searchText }: {
  rows: T[]; label: string; children: (rows: T[]) => ReactNode; searchText?: (row: T) => string;
}) {
  const [query, setQuery] = useState("");
  const [size, setSize] = useState(10);
  const [page, setPage] = useState(1);
  const result = paginateDossierRows(rows, query, page, size, searchText);
  return <div className="cd-paged-table">
    <div className="cd-table-toolbar">
      <label className="cd-search"><Search size={15} aria-hidden="true" /><input aria-label={`Search ${label}`} placeholder={`Search ${label.toLowerCase()}…`} value={query} onChange={event => { setQuery(event.target.value); setPage(1); }} />{query && <button type="button" className="cd-search-clear" aria-label={`Clear ${label} search`} onClick={() => { setQuery(""); setPage(1); }}><X size={14} /></button>}</label>
      <label className="cd-per-page">Per page<select aria-label={`${label} per page`} value={size} onChange={event => { setSize(Number(event.target.value)); setPage(1); }}>{[5, 10, 20, 50].map(value => <option key={value} value={value}>{value}</option>)}</select></label>
    </div>
    {children(result.rows)}
    <div className="cd-pagination"><span role="status">Showing {result.start}–{result.end} of {result.total}</span><div><button type="button" data-action-ui="secondary" data-action-size="compact" disabled={result.page <= 1} onClick={() => setPage(result.page - 1)} aria-label={`Previous ${label} page`}>← Previous</button><span>Page {result.page} of {result.pages}</span><button type="button" data-action-ui="secondary" data-action-size="compact" disabled={result.page >= result.pages} onClick={() => setPage(result.page + 1)} aria-label={`Next ${label} page`}>Next →</button></div></div>
  </div>;
}
