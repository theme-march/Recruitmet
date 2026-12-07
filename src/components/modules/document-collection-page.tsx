"use client";
import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { AlertTriangle, CheckCircle2, Clock, Download, Eye, FileText, FolderOpen, Search, UploadCloud, X } from "lucide-react";
import { toast } from "sonner";
import { collectionStateLabels, type CollectionItem, type CollectionState, type checklistSummary } from "@/lib/document-requirements";
import { dossierDownloadUrl } from "@/lib/dossier-documents";
import { DocumentViewerModal, type DocumentViewerData } from "@/components/modals/document-viewer-modal";
import { useAccess } from "@/hooks/use-access";
import "./document-collection-page.css";

type CandidateRow = { id: string; fileNo: string; candidateId: string; candidateNo: string; name: string; phone: string; passport: string; country: string; agent: string; profession: string; currentStage: string; checklist: CollectionItem[]; summary: ReturnType<typeof checklistSummary>; configured: boolean };
type CollectionData = { data: CandidateRow[]; columns: { key: string; label: string; stage: string }[]; totals: { missing: number; pending: number; expiry: number; ready: number }; filters: { countries: string[]; agents: string[]; stages: string[] }; meta: { page: number; pageSize: number; total: number; totalPages: number } };
function Status({ item }: { item?: CollectionItem }) { return <span className={`dc-status dc-status-${item?.state || "NOT_APPLICABLE"}`}>{item ? collectionStateLabels[item.state] : "Not applicable"}</span>; }
function SummaryCount({ count, tone, label }: { count: number; tone: string; label: string }) {
  return <span className={`dc-count ${count ? `dc-count-${tone}` : "dc-count-zero"}`} aria-label={`${count} ${label}`}>{count}</span>;
}
function ChecklistDrawer({ row, onClose, onView, onUpload, busy, canUpload }: { row: CandidateRow; onClose: () => void; onView: (row: CandidateRow, item: CollectionItem, url?: string, name?: string) => void; onUpload: (row: CandidateRow, item: CollectionItem, file: File) => void; busy: boolean; canUpload: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState("");
  const [state, setState] = useState("");
  useEffect(() => { const dialog = ref.current!; dialog.showModal(); return () => dialog.close(); }, []);
  const items = row.checklist.filter(item => (!state || item.state === state) && `${item.label} ${item.stageName} ${collectionStateLabels[item.state]}`.toLowerCase().includes(query.toLowerCase()));
  const renderFiles = (item: CollectionItem) => (<div className="dc-file-list">{item.documents.map(doc => <div key={doc.id}><span title={doc.name}>{doc.name}</span><div className="dc-actions"><button type="button" data-action-ui="secondary" data-action-size="compact" disabled={!doc.url} onClick={() => onView(row, item, doc.url, doc.name)}><Eye size={13} />View</button>{doc.url && <a data-action-ui="secondary" data-action-size="compact" href={dossierDownloadUrl(doc.url)} download={doc.name}><Download size={13} />Download</a>}</div></div>)}{canUpload && item.state !== "NOT_APPLICABLE" && <label data-action-ui="secondary" data-action-size="compact" className={`dc-upload ${busy ? "is-busy" : ""}`}><UploadCloud size={13} />{busy ? "Uploading…" : item.documents.length ? "Replace / upload" : "Upload"}<input type="file" accept="application/pdf,image/jpeg,image/png,image/webp" disabled={busy} onChange={event => { const file = event.target.files?.[0]; if (file) onUpload(row, item, file); event.target.value = ""; }} /></label>}</div>);
  return <dialog ref={ref} className="dc-drawer" aria-labelledby="dc-checklist-title" onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}>
    <header><div><span className="dc-eyebrow">{row.country} · Document checklist</span><h2 id="dc-checklist-title">{row.name}</h2><p>{row.candidateNo} · {row.fileNo} · {row.profession}</p></div><button type="button" data-action-ui="neutral" data-action-size="icon" aria-label="Close checklist" disabled={busy} onClick={onClose}><X size={18} /></button></header>
    <div className="dc-drawer-body"><div className="dc-drawer-summary"><b>{row.summary.verified}/{row.summary.required} required documents verified</b><span>{row.summary.missing} missing now · {row.summary.pending} awaiting verification</span></div>
      {!row.configured && <p className="dc-notice">Using the default country workflow. Configure document requirements in Country Setup.</p>}
      <div className="dc-filterbar"><label className="dc-search"><Search size={15} /><input aria-label="Search checklist" placeholder="Search document or stage…" value={query} onChange={event => setQuery(event.target.value)} /></label><select aria-label="Checklist status" value={state} onChange={event => setState(event.target.value)}><option value="">All statuses</option>{Object.entries(collectionStateLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></div>
      <div className="dc-scroll"><table className="dc-table"><thead><tr><th>Document / stage</th><th>Requirement</th><th>Status</th><th>Expiry</th><th>Files & actions</th></tr></thead><tbody>{items.map(item => <tr key={item.key}><th scope="row">{item.label}<small>{item.stageName}</small></th><td>{item.required ? "Required" : "Optional"}<small>By {item.dueStageName}</small><small>{item.workCategories.length ? item.workCategories.join(", ") : "All work categories"}</small></td><td><Status item={item} /></td><td>{item.expiry || "—"}</td><td>{renderFiles(item)}</td></tr>)}</tbody></table>{!items.length && <p className="dc-empty">No matching document requirements.</p>}</div>
      <div className="dc-mobile-checklist">
        {items.map(item => <article key={item.key}>
          <header><div><h3>{item.label}</h3><small>{item.stageName}</small></div><Status item={item} /></header>
          <p>{item.required ? "Required" : "Optional"} · By {item.dueStageName}</p>
          <p>{item.workCategories.length ? item.workCategories.join(", ") : "All work categories"}</p>
          {item.expiry && <p>Expiry: {item.expiry}</p>}
          {renderFiles(item)}
        </article>)}
        {!items.length && <p className="dc-empty">No matching document requirements.</p>}
      </div>
    </div><footer><Link data-action-ui="secondary" data-action-size="normal" href={`/file/${row.id}?view=dossier`}>Open 360° Dossier</Link><p>Document verification and workflow completion are tracked separately.</p></footer>
  </dialog>;
}
export function DocumentCollectionPage() {
  const { allows } = useAccess();
  const client = useQueryClient();
  const [search, setSearch] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  useEffect(() => { const timer = setTimeout(() => setAppliedSearch(search), 300); return () => clearTimeout(timer); }, [search]);
  const [country, setCountry] = useState("");
  const [agent, setAgent] = useState("");
  const [stage, setStage] = useState("");
  const [status, setStatus] = useState("");
  const [health, setHealth] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [selected, setSelected] = useState<CandidateRow | null>(null);
  const [activeDoc, setActiveDoc] = useState<DocumentViewerData | null>(null);
  const [busy, setBusy] = useState(false);
  const [exporting, setExporting] = useState(false);
  const params = (wantedPage = page, size = pageSize) => new URLSearchParams({ view: "workflow", q: appliedSearch, country, agent, stage, status, health, page: String(wantedPage), pageSize: String(size) });
  const result = useQuery<CollectionData>({ queryKey: ["document-collection", appliedSearch, country, agent, stage, status, health, page, pageSize], queryFn: async () => { const response = await fetch(`/api/dubai-documents?${params()}`, { cache: "no-store" }); const json = await response.json(); if (!response.ok) throw new Error(json.error?.message || "Could not load document checklists."); return json; } });
  const data = result.data;
  const rows = data?.data || [];
  const selectedRow = rows.find(row => row.id === selected?.id) || selected;
  const totals = data?.totals || { missing: 0, pending: 0, expiry: 0, ready: 0 };
  const canUpload = allows("documents", "Add") || allows("files", "Update") || allows("call-center", "Add") || allows("candidates", "Add");
  const filter = (setter: (value: string) => void, value: string) => { setter(value); setPage(1); };
  const viewDocument = (row: CandidateRow, item: CollectionItem, url?: string, name?: string) => setActiveDoc({ candidateName: row.name, candidateNo: row.candidateNo, passportNo: row.passport, country: row.country, profession: row.profession, fileNumber: row.fileNo, title: item.label, category: item.type, url, fileName: name, verifiedStatus: collectionStateLabels[item.state] });
  async function upload(row: CandidateRow, item: CollectionItem, file: File) {
    if (busy) return;
    if (file.size > 10 * 1024 * 1024) { toast.error("Maximum file size is 10 MB."); return; }
    setBusy(true);
    try {
      const fileData = await new Promise<string>((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result)); reader.onerror = () => reject(new Error("Could not read file.")); reader.readAsDataURL(file); });
      const response = await fetch("/api/dubai-documents", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ fileId: row.id, category: item.type, fileData, fileName: file.name }) });
      const json = await response.json(); if (!response.ok) throw new Error(json.error?.message || "Upload failed.");
      toast.success("Document uploaded. Verification is pending.");
      const refresh = await fetch(`/api/dubai-documents?${new URLSearchParams({ view: "workflow", q: row.fileNo, pageSize: "10" })}`);
      if (refresh.ok) { const updated: CollectionData = await refresh.json(); const latest = updated.data.find(item => item.id === row.id); if (latest) setSelected(latest); }
      await client.invalidateQueries({ queryKey: ["document-collection"] });
      await client.invalidateQueries({ queryKey: ["dubai-documents"] });
      await client.invalidateQueries({ predicate: query => query.queryKey.includes(row.id) });
    } catch (error) { toast.error(error instanceof Error ? error.message : "Upload failed."); } finally { setBusy(false); }
  }
  async function downloadExcel() {
    setExporting(true);
    try {
      const all: CandidateRow[] = []; let next = 1, pages = 1;
      do { const response = await fetch(`/api/dubai-documents?${params(next, 100)}`); if (!response.ok) throw new Error("Could not export records."); const json: CollectionData = await response.json(); all.push(...json.data); pages = json.meta.totalPages; next++; } while (next <= pages);
      const XLSX = await import("xlsx"); const book = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet(all.map(row => ({ Candidate: row.name, "Candidate ID": row.candidateNo, File: row.fileNo, Country: row.country, "Work category": row.profession, Stage: row.currentStage, "Required docs": row.summary.required, Verified: row.summary.verified, "Missing now": row.summary.missing, "Pending verification": row.summary.pending, Expired: row.summary.expired, "Expiring soon": row.summary.expiring, "Documents ready": row.summary.ready ? "Yes" : "No" }))), "Candidates");
      XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet(all.flatMap(row => row.checklist.map(item => ({ Candidate: row.name, File: row.fileNo, Country: row.country, Stage: item.stageName, Document: item.label, Required: item.required ? "Yes" : "No", "Due by stage": item.dueStageName, Status: collectionStateLabels[item.state], Expiry: item.expiry || "", Files: item.documents.map(doc => doc.name).join(", ") })))), "Document checklists");
      XLSX.writeFile(book, `document-checklists-${new Date().toISOString().slice(0,10)}.xlsx`);
    } catch (error) { toast.error(error instanceof Error ? error.message : "Export failed."); } finally { setExporting(false); }
  }
  return <div className="country-design-page document-collection-page"><div className="country-design-breadcrumb">Dashboard / Documents / Collection</div><header className="country-design-heading"><div><h1>Documents Collect</h1><p>{country ? `${country} · Document requirements follow this country's workflow setup.` : "Track each candidate’s document requirements across all destination countries."}</p></div><div className="dc-actions">{allows("countries", "Update") && <Link data-action-ui="secondary" data-action-size="normal" href="/module/country-setup">Country Setup</Link>}<button type="button" data-action-ui="secondary" data-action-size="normal" disabled={exporting} onClick={downloadExcel}><Download size={14} />{exporting ? "Exporting…" : "Download Excel"}</button></div></header>
    <div className="dc-metrics">{([{ key: "MISSING", label: "Missing now", count: totals.missing, icon: FileText }, { key: "PENDING", label: "Pending verification", count: totals.pending, icon: Clock }, { key: "EXPIRY", label: "Expired / expiring", count: totals.expiry, icon: AlertTriangle }, { key: "READY", label: "Documents ready", count: totals.ready, icon: CheckCircle2 }]).map(card => <button type="button" key={card.key} className={`dc-metric ${health === card.key ? "active" : ""}`} aria-pressed={health === card.key} onClick={() => filter(setHealth, health === card.key ? "" : card.key)}><card.icon size={18} /><span>{card.label}</span><b>{card.count}</b><small>{card.key === "READY" ? "Candidates with all required documents verified" : "Across the selected candidates"}</small></button>)}</div>
    <section className="dc-panel"><div className="dc-filterbar"><label className="dc-search"><Search size={16} /><input aria-label="Search candidates" placeholder="Search name, phone, passport or file…" value={search} onChange={event => filter(setSearch, event.target.value)} /></label><select aria-label="Destination country" value={country} onChange={event => { filter(setCountry, event.target.value); setStage(""); setSelected(null); }}><option value="">All countries · Summary</option>{data?.filters.countries.map(value => <option key={value}>{value}</option>)}</select><select aria-label="Agent" value={agent} onChange={event => filter(setAgent, event.target.value)}><option value="">All agents</option>{data?.filters.agents.map(value => <option key={value}>{value}</option>)}</select><select aria-label="Current stage" value={stage} onChange={event => filter(setStage, event.target.value)}><option value="">All current stages</option>{data?.filters.stages.map(value => <option key={value}>{value}</option>)}</select><select aria-label="Document status" value={status} onChange={event => filter(setStatus, event.target.value)}><option value="">All document statuses</option>{Object.entries(collectionStateLabels).map(([key,label]) => <option key={key} value={key}>{label}</option>)}</select><button type="button" data-action-ui="neutral" data-action-size="compact" onClick={() => { setSearch("");setCountry("");setAgent("");setStage("");setStatus("");setHealth("");setPage(1); }}>Clear</button><label className="dc-per-page">Per Page:<select aria-label="Candidates per page" value={pageSize} onChange={event => { setPageSize(Number(event.target.value));setPage(1); }}>{[10,20,50,100].map(size => <option key={size}>{size}</option>)}</select></label></div>
      <div className="country-design-count dc-result-count"><span>Showing {rows.length ? ((data?.meta.page || 1)-1)*pageSize+1 : 0}–{rows.length ? ((data?.meta.page || 1)-1)*pageSize+rows.length : 0} of {data?.meta.total || 0} Total Candidates</span><span className="dc-result-context">{country ? `${country} document checklist` : "All countries · Candidate summary"}{result.isFetching ? " · Updating…" : ""}</span></div>
      {result.isError ? <p className="dc-error" role="alert">{result.error.message}<button type="button" onClick={() => result.refetch()}>Retry</button></p> : <div className="dc-scroll"><table className={`dc-table dc-candidates-table ${country ? "dc-country-table" : "dc-summary-table"}`}><thead><tr><th scope="col">Candidate</th><th>Country / work</th><th>Current stage</th>{country ? data?.columns.map(column => <th key={column.key}>{column.label}<small>{column.stage}</small></th>) : <><th>Required docs</th><th>Missing now</th><th>Expired</th><th>Pending verification</th></>}<th>Actions</th></tr></thead><tbody>{rows.map(row => <tr key={row.id}><th scope="row"><div className="dc-candidate"><span className="dc-avatar" aria-hidden="true">{row.name.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join("") || "?"}</span><div><Link href={`/file/${row.id}`}>{row.name}</Link><small className="dc-candidate-ids">{row.candidateNo} · {row.fileNo}</small><small>{row.phone} · {row.agent}</small></div></div></th><td><span className="dc-country-name">{row.country}</span><small>{row.profession || "Not recorded"}</small></td><td><span className="dc-stage">{row.currentStage}</span></td>{country ? data?.columns.map(column => { const item = row.checklist.find(item => item.key === column.key); return <td key={column.key}><button type="button" className="dc-cell-button" onClick={() => setSelected(row)}><Status item={item} />{item?.expiry && <small>{item.expiry}</small>}</button></td>; }) : <><td><div className="dc-verification"><div><b>{row.summary.verified}<span>/{row.summary.required}</span></b><small>verified</small></div><progress aria-label={`Required documents verified for ${row.name}`} value={row.summary.verified} max={Math.max(1, row.summary.required)} /></div></td><td><SummaryCount count={row.summary.missing} tone="missing" label="missing documents" /></td><td><SummaryCount count={row.summary.expired} tone="expired" label="expired documents" /></td><td><SummaryCount count={row.summary.pending} tone="pending" label="documents pending verification" /></td></>}<td><button type="button" data-action-ui="secondary" data-action-size="compact" onClick={() => setSelected(row)}><FolderOpen size={14} />View checklist</button>{row.summary.ready && <small className="dc-ready">Documents ready</small>}</td></tr>)}</tbody></table>{!rows.length && <p className="dc-empty">{result.isLoading ? "Loading document checklists…" : "No candidates match these filters."}</p>}</div>}
      {!result.isError && <div className="dc-mobile-candidates" aria-label="Candidate document summaries">
        {rows.map(row => <article className="dc-mobile-candidate" key={row.id}>
          <header><div><Link href={`/file/${row.id}`}>{row.name}</Link><small>{row.candidateNo}</small><small>{row.fileNo}</small></div><span className="dc-stage">{row.currentStage}</span></header>
          <p>{row.country} · {row.profession || "Not recorded"}</p>
          <p>{row.phone} · {row.agent}</p>
          <div className="dc-mobile-progress"><b>{row.summary.verified}/{row.summary.required} required documents verified</b><progress aria-label={`Required documents verified for ${row.name}`} value={row.summary.verified} max={Math.max(1, row.summary.required)} /></div>
          <dl>
            <div><dt>Missing</dt><dd>{row.summary.missing}</dd></div>
            <div><dt>Expired</dt><dd>{row.summary.expired}</dd></div>
            <div><dt>Pending</dt><dd>{row.summary.pending}</dd></div>
          </dl>
          {row.summary.ready && <p className="dc-mobile-ready">Documents ready</p>}
          <button type="button" data-action-ui="secondary" data-action-size="normal" onClick={() => setSelected(row)}><FolderOpen size={14} />View checklist</button>
        </article>)}
        {!rows.length && <p className="dc-empty">{result.isLoading ? "Loading document checklists…" : "No candidates match these filters."}</p>}
      </div>}
      <footer className="country-design-pagination dc-pagination"><span>{data?.meta.total || 0} Total Candidates</span><div><button type="button" data-action-ui="neutral" data-action-size="normal" disabled={(data?.meta.page || 1) <= 1 || result.isFetching} onClick={() => setPage((data?.meta.page || 1)-1)}>← Previous</button><span className="country-design-page-indicator">Page {data?.meta.page || 1} of {data?.meta.totalPages || 1}</span><button type="button" data-action-ui="neutral" data-action-size="normal" disabled={(data?.meta.page || 1) >= (data?.meta.totalPages || 1) || result.isFetching} onClick={() => setPage((data?.meta.page || 1)+1)}>Next →</button></div></footer>
    </section>
    {selectedRow && <ChecklistDrawer row={selectedRow} onClose={() => setSelected(null)} onView={viewDocument} onUpload={upload} busy={busy} canUpload={canUpload} />}
    {activeDoc && <DocumentViewerModal doc={activeDoc} onClose={() => setActiveDoc(null)} />}
  </div>;
}
