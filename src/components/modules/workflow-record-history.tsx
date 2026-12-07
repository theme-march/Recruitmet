"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Download, FileText, Plus, Printer, RotateCw, X, ZoomIn, ZoomOut } from "lucide-react";
import { readableRecordData } from "@/lib/record-detail-data";
import { printDocument } from "@/lib/print-document";
import { historyDeleteTarget, type HistoryDeleteTarget } from "@/lib/workflow-history-delete";
import { recordStatus, type StageRecord, type StageDocument, type WorkflowHistory } from "@/lib/workflow-history";
import { workflowDocumentCategories } from "@/lib/workflow-document-category";
import { WorkflowFileHistoryTable, type HistoryField, type HistoryRow } from "./workflow-file-history-table";
import { ScanImagePreview } from "../modals/scan-image-preview";
import { ScanViewerDialog } from "../modals/scan-viewer-dialog";
import "./workflow-record-history.css";

type Props = {
  history: WorkflowHistory; fields: HistoryField[]; stageKey: string; stageName: string; selectedId?: string; isNew: boolean;
  canEdit: boolean; canDelete: boolean; busy: boolean;
  onSelect: (record: StageRecord | null, isNew?: boolean) => void;
  onMutate: (payload: Record<string, unknown>) => Promise<void>;
  hideNewRecordButton?: boolean;
};
const date = (value: string) => new Date(value).toLocaleString("en-GB");
const FIELD_LABELS: Record<string, string> = { dob: "Date of Birth", nid: "National ID", fullName: "Full Name", fatherName: "Father’s Name", motherName: "Mother’s Name" };
const label = (key: string) => FIELD_LABELS[key] || key.replace(/^field_/, "").replace(/([a-z])([A-Z])/g, "$1 $2").replace(/_/g, " ");
const HIDDEN_KEYS = new Set([
  "id", "fileId", "metadata", "action", "createdAt", "updatedAt",
  "trashedAt", "stageKey", "saveAction", "documentIds", "isCurrent",
  "revision", "actorName", "documentId",
]);

function formatFieldValue(value: unknown): ReactNode {
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (typeof value === "object" && value !== null) return <RecordDetails data={value as Record<string, unknown>} />;
  if (typeof value === "string") {
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/.test(value)) {
      const d = new Date(value);
      if (!isNaN(d.getTime())) return d.toLocaleDateString("en-GB");
    }
    if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
      const [y, m, d] = value.split("-");
      return `${d}/${m}/${y}`;
    }
  }
  return String(value ?? "");
}

function RecordDetails({ data }: { data: Record<string, unknown> }) {
  return (
    <dl className="history-values">
      {Object.entries(readableRecordData(data))
        .filter(([key, value]) => !key.startsWith("_") && !HIDDEN_KEYS.has(key) && value !== null && value !== "")
        .map(([key, value]) => (
          <div key={key}>
            <dt>{label(key)}</dt>
            <dd>{formatFieldValue(value)}</dd>
          </div>
        ))}
    </dl>
  );
}
function StageDialog({ title, onClose, busy, children, preview }: {
  title: string; onClose: () => void; busy: boolean; children: ReactNode;
  preview?: { row: HistoryRow; pdf: boolean };
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  const row = preview?.row;
  const image = row?.url && !preview?.pdf;
  const closeButton = <button type="button" autoFocus className={preview ? "ctrl-btn close" : "history-modal-close"}
    aria-label="Close" disabled={busy} onClick={onClose}><X size={18} /></button>;
  return <dialog ref={ref} className={preview ? "stage-record-dialog stage-scan-dialog doc-viewer-modal" : "history-modal stage-record-dialog"}
    aria-labelledby="stage-dialog-title" onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}>
    {preview && row ? <>
      <header className="doc-viewer-header">
        <div className="stage-scan-title">
          <div className="doc-type-icon"><FileText size={20} /></div>
          <div><h3 id="stage-dialog-title">{title}</h3>{row.doc && <p>{row.name}</p>}</div>
        </div>
        <div className="doc-viewer-controls">
          {image && <span className="hover-zoom-badge">Hover to zoom</span>}
          <button type="button" className="ctrl-btn" title="Zoom in" aria-label="Zoom in" disabled={zoom >= 3}
            onClick={() => setZoom(value => Math.min(3, value + 0.25))}><ZoomIn size={16} /></button>
          <button type="button" className="ctrl-btn" title="Zoom out" aria-label="Zoom out" disabled={zoom <= 0.5}
            onClick={() => setZoom(value => Math.max(0.5, value - 0.25))}><ZoomOut size={16} /></button>
          <button type="button" className="stage-zoom-reset" title="Reset zoom" aria-label="Reset zoom"
            onClick={() => { setZoom(1); setRotation(0); }}>{Math.round(zoom * 100)}%</button>
          {image && <button type="button" className="ctrl-btn" title="Rotate 90°" aria-label="Rotate 90 degrees"
            onClick={() => setRotation(value => (value + 90) % 360)}><RotateCw size={16} /></button>}
          {row.url && <button type="button" className="ctrl-btn" title="Print" aria-label="Print"
            onClick={() => printDocument(row.url!, { title: row.name, rotation, pdf: preview.pdf })}><Printer size={16} /></button>}
          {row.url && <a className="ctrl-btn" title="Download" aria-label="Download" href={row.url.replace(/\?inline=1$/, "")} download={row.name}><Download size={16} /></a>}
          {closeButton}
        </div>
      </header>
      <div className="stage-scan-scroll" role="region" aria-label="Record preview" tabIndex={0}>
        <div className="stage-scan-sheet" style={{ width: `${100 * zoom}%` }}>
          <div className="stage-scan-content" style={{ zoom }}>
            {image && <ScanImagePreview url={row.url} title={row.name} rotation={rotation} />}
            {row.url && preview.pdf && <iframe className="doc-iframe" title={row.name} src={row.url}
              sandbox={row.mimeType === "application/pdf" && row.url.startsWith("/api/documents/versions/") ? undefined : ""} />}
            <div className="stage-scan-details">{children}</div>
          </div>
        </div>
      </div>
    </> : <>{closeButton}<h3 id="stage-dialog-title">{title}</h3>{children}</>}
  </dialog>;
}

const categories: Record<string, string[]> = {
  PASSPORT: ["passport", "passport_back"], MEDICAL: ["medical"], PCC: ["police", "pcc"], TAKAMUL: ["takamul"],
  MOFA: ["mofa"], VISA_STAMPING: ["visa", "evisa"], LABOR_APPROVAL: ["approval"], MANPOWER: ["manpower"],
  FLIGHT: ["flight"], PAYMENT: ["payment"],
};
type DeleteTarget = HistoryDeleteTarget;

export function WorkflowRecordHistory({ history, fields, stageKey, stageName, selectedId, isNew, canEdit, canDelete, busy, onSelect, onMutate, hideNewRecordButton }: Props) {
  const [view, setView] = useState<HistoryRow | null>(null);
  const [deleting, setDeleting] = useState<DeleteTarget | null>(null);
  const [replacementId, setReplacementId] = useState("");
  const [error, setError] = useState("");
  const mutationInFlight = useRef(false);
  const [mutating, setMutating] = useState(false);
  const records = history.records.filter(r => r.stageKey === stageKey && !r.trashedAt);
  const current = records.find(r => r.isCurrent);
  const recordIds = new Set(records.map(record => record.id));
  const snapshots = history.revisions.flatMap(r => r.snapshot?.stageKey === stageKey && recordIds.has(r.recordId) ? [r.snapshot] : []);
  const documentIds = new Set([...records, ...snapshots].flatMap(r => r.documentIds));
  const documents = history.documents.filter(d => !d.trashedAt && (documentIds.has(d.id) ||
    workflowDocumentCategories(d.type).some(c => categories[stageKey]?.includes(c)) || d.type.startsWith(`custom_${stageKey}_`)));

  const details = view?.record;
  // Archived snapshots are viewable. Editing and deleting require the live revision.
  const editable = details && records.find(r => r.id === details.id && r.revision === details.revision);
  const replacements = deleting?.record?.isCurrent ? records.filter(r => r.id !== deleting.record.id) : [];

  function close() {
    setView(null);
    setDeleting(null);
    setError("");
  }
  function confirmDelete(target: DeleteTarget) {
    setView(null);
    setReplacementId("");
    setError("");
    setDeleting(target);
  }
  async function mutate(payload: Record<string, unknown>) {
    if (mutationInFlight.current) return;
    mutationInFlight.current = true;
    setMutating(true);
    setError("");
    try {
      await onMutate(payload);
      close();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not update this record.");
    } finally { mutationInFlight.current = false; setMutating(false); }
  }
  const pdf = view?.mimeType ? view.mimeType === "application/pdf" : /\.pdf(?:$|[?#])/i.test(view?.name || "") || /\.pdf(?:$|[?#])/i.test(view?.url || "");

  return <section className="workflow-record-history" aria-label={`${stageName} records`}>
    <div className="history-heading">
      <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
        <h3>{stageName} Records</h3>
        <span style={{ fontSize: "11px", fontWeight: 700, padding: "2px 8px", borderRadius: "10px", background: "#f2f2f7", color: "#6b6b73" }}>
          {records.length} {records.length === 1 ? "Record" : "Records"}
        </span>
      </div>
      {!hideNewRecordButton && canEdit && stageKey !== "PAYMENT" && <button type="button" className="history-new" disabled={busy || mutating} onClick={() => onSelect(null, true)}><Plus size={16} /> New Record</button>}
    </div>
    {isNew && <p className="history-notice">Enter the new record in the form above.</p>}
    {!isNew && selectedId && (
      <p className="history-notice history-editing-notice">
        <span>Editing this record in the form above. Save to update it; the form clears afterwards.</span>
        <button type="button" disabled={busy || mutating} onClick={() => onSelect(null, false)}>Cancel edit</button>
      </p>
    )}
    <WorkflowFileHistoryTable stageName={stageName} stageKey={stageKey} fields={fields}
      documents={documents} records={records} snapshots={snapshots} canDelete={canDelete} busy={busy || mutating}
      canEdit={canEdit && stageKey !== "PAYMENT"} editingId={selectedId}
      onView={row => { setError(""); setView(row); }}
      onEdit={record => onSelect(record)}
      onEditDocument={() => { onSelect(null, true); window.setTimeout(() => document.querySelector(".stage-card")?.scrollIntoView({ behavior: "smooth", block: "start" }), 50); }}
      onDelete={row => { const target = historyDeleteTarget(row, records); if (target) confirmDelete(target); }} />

    {view && (() => {
      const content = <>
      {view.doc && <dl className="history-values">
        <div><dt>Document type</dt><dd>{view.doc.type}</dd></div>
        {view.at && <div><dt>Uploaded</dt><dd>{date(view.at)}</dd></div>}
        {view.version && <div><dt>Version</dt><dd>{view.version}</dd></div>}
        {view.latest && view.doc.issueDate && <div><dt>Issue date</dt><dd>{view.doc.issueDate.slice(0, 10)}</dd></div>}
        {view.latest && view.doc.expiryDate && <div><dt>Expiry date</dt><dd>{view.doc.expiryDate.slice(0, 10)}</dd></div>}
      </dl>}
      {details && <>
        <h4>{stageName} · {recordStatus(details)}</h4>
        <RecordDetails data={details.data} />
      </>}
      {error && <p role="alert" className="history-error">{error}</p>}
      {editable && <div className="history-actions">
        {canEdit && <button type="button" disabled={busy || mutating} onClick={() => { onSelect(editable); close(); }}>Edit record</button>}
        {canDelete && <button type="button" className="history-danger" disabled={busy || mutating} onClick={() => confirmDelete({ record: editable })}>Delete record</button>}
      </div>}
      </>;
      const title = view.url ? `Scanned ${stageName} Copy` : `${stageName} record`;
      return view.url
        ? <ScanViewerDialog key={view.key} title={title} subtitle={view.name} url={view.url} pdf={pdf} fileName={view.name} onClose={close}>{content}</ScanViewerDialog>
        : <StageDialog key={view.key} title={title} preview={{ row: view, pdf }} onClose={close} busy={busy || mutating}>{content}</StageDialog>;
    })()}

    {deleting && <StageDialog title={deleting.document ? "Delete file?" : "Delete record?"} onClose={close} busy={busy || mutating}>
      {deleting.document ? <p>Remove {deleting.document.fileName} and all its versions from every record that uses this file?</p> :
        <p>Remove the {stageName} record from {date(deleting.record.createdAt)} and the files used only by this record?</p>}
      {replacements.length > 0 && <label>Replacement current record
        <select value={replacementId} onChange={e => setReplacementId(e.target.value)}>
          <option value="">Choose a record</option>
          {replacements.map(r => <option key={r.id} value={r.id}>{date(r.createdAt)} · {recordStatus(r)}</option>)}
        </select>
      </label>}
      {deleting.record?.isCurrent && !replacements.length && <p>This step will need review.</p>}
      {error && <p role="alert" className="history-error">{error}</p>}
      <div className="history-actions">
        <button type="button" disabled={busy || mutating} onClick={close}>Cancel</button>
        <button type="button" className="history-danger" disabled={busy || mutating || (replacements.length > 0 && !replacementId)}
          onClick={() => void mutate(deleting.document ? { action: "trash-stage-document", documentId: deleting.document.id } :
            { action: "trash-stage-record", recordId: deleting.record.id, recordVersion: deleting.record.revision, replacementId })}>Delete</button>
      </div>
    </StageDialog>}
  </section>;
}
