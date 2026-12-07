import { useState } from "react";
import { Search } from "lucide-react";
import type { StageDocument, StageRecord } from "@/lib/workflow-history";

export type HistoryField = { id: string; label: string; type: string };
type Column = { label: string; keys: string[]; date?: boolean; dateTime?: boolean; documentKey?: "issueDate" | "expiryDate" | "documentNo" };
const field = (label: string, ...keys: string[]): Column => ({ label, keys });
const day = (label: string, ...keys: string[]): Column => ({ label, keys, date: true });
const time = (label: string, ...keys: string[]): Column => ({ label, keys, dateTime: true });
const issued: Column = { ...day("Issue Date", "issueDate"), documentKey: "issueDate" };
const expires: Column = { ...day("Expiry Date", "expiryDate"), documentKey: "expiryDate" };
/** Stages whose table mirrors its form exactly: no automatic expiry / validity columns. */
const formOnlyStages = new Set(["PCC", "MOFA"]);
const stageColumns: Record<string, Column[]> = {
  PASSPORT: [field("Passport No.", "passportNumber"), issued, expires],
  MEDICAL: [field("Center", "centerName", "medicalCenter"), field("Report No.", "reportNumber"), field("Result", "result"), day("Test Date", "testDate"), expires],
  PCC: [field("Reference No.", "applicationNumber"), field("Police Station", "policeStation"), field("Police District", "policeDistrict"), issued, field("Result", "result")],
  TAKAMUL: [field("Certificate No.", "certificateNumber"), day("Exam Date", "examDate"), expires, field("Result", "reportStatus")],
  MOFA: [field("Application No.", "mofaNumber"), day("Application Date", "issueDate", "submitDate"), field("Saudi Mission", "embassy"), field("Visa Type", "visaType"), field("Occupation", "occupation"), field("Status", "status")],
  VISA_STAMPING: [field("Visa No.", "visaNumber"), issued, expires],
  LABOR_APPROVAL: [field("Application No.", "applicationNo"), field("Approval Status", "approvalStatus")],
  MANPOWER: [field("BMET Reference", "reference"), day("Approval Date", "approvedAt"), field("Status", "status")],
  FLIGHT: [field("Flight No.", "flightNumber"), field("PNR", "pnr"), field("From", "departureAirport"), field("To", "destination"), time("Departure Date & Time", "departureDate"), time("Arrival Date & Time", "arrivalDate")],
  PAYMENT: [{ label: "Voucher Document No.", keys: [], documentKey: "documentNo" }],
};

function displayDate(value: string, upload = false) {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "—";
  // Form dates are calendar dates. Upload timestamps use the viewer's local date.
  if (!upload && /^\d{4}-\d{2}-\d{2}/.test(value)) return value.slice(0, 10).split("-").reverse().join("/");
  return parsed.toLocaleDateString("en-GB");
}

const flightKeys: Record<string, string> = { flightNumber: "flight", departureAirport: "from", destination: "to", departureDate: "departure", arrivalDate: "arrival" };
function flightRows(record?: StageRecord): Record<string, string>[] {
  const data = { ...record?.data, ...(record?.data.formData as Record<string, unknown> || {}) };
  try {
    const segments = typeof data.flightSegments === "string" ? JSON.parse(data.flightSegments) : data.flightSegments;
    if (Array.isArray(segments) && segments.length) return segments.filter(segment => segment && typeof segment === "object");
  } catch { /* Earlier flight records only have connection text. */ }
  if (typeof data.connections === "string") {
    const rows = data.connections.split("\n").filter(line => line.includes(" | ") && line.includes("→")).map(line => {
      const [flight, route, departure, arrival] = line.split(" | ");
      const [from, to] = route.split("→").map(value => value.trim());
      return { flight, from, to, departure, arrival };
    });
    if (rows.length) return rows;
  }
  return [];
}
function displayFlightTime(value: string) {
  if (!value) return "—";
  // Ticket times are local to the airport. Preserve the printed clock time.
  const clock = value.match(/T(\d{2}:\d{2})/)?.[1];
  const date = displayDate(value);
  return date === "—" ? date : `${date}${clock ? ` · ${clock}` : ""}`;
}
function flightColumnValues(column: Column, record?: StageRecord) {
  const key = flightKeys[column.keys[0]];
  if (!key) return [];
  return flightRows(record).map(segment => {
    const raw = typeof segment[key] === "string" ? segment[key] : "";
    return column.dateTime ? displayFlightTime(raw) : raw || "—";
  });
}

function cell(column: Column, record?: StageRecord, document?: StageDocument) {
  const form = record?.data.formData as Record<string, unknown> | undefined;

  if (column.keys.includes("hasDocument") || /document slip/i.test(column.label)) {
    const raw = form?.hasDocument ?? record?.data.hasDocument;
    if (document || (record?.documentIds && record.documentIds.length > 0) || raw === "Yes" || raw === true || raw === "has_document" || raw === "Has Document") {
      return "Has Document";
    }
    if (raw === "No" || raw === false || raw === "no_document" || raw === "No Document") {
      return "No Document";
    }
    return "No Document";
  }

  if (column.keys.includes("biometricDone") || /biometric status/i.test(column.label)) {
    const raw = form?.biometricDone ?? record?.data.biometricDone ?? form?.status ?? record?.data.status ?? form?.verificationStatus ?? record?.data.verificationStatus;
    if (typeof raw === "string") {
      if (/yes|done|completed|verified/i.test(raw)) return "Done";
      if (/no|pending|incomplete/i.test(raw)) return "Pending";
      return raw;
    }
  }

  const value = (document && column.documentKey && document[column.documentKey]) ||
    column.keys.flatMap(key => [form?.[key], record?.data[key]]).find(v => v !== "" && v != null);
  if (typeof value !== "string" && typeof value !== "number") return "—";
  return column.dateTime ? displayFlightTime(String(value)) : column.date ? displayDate(String(value)) : String(value);
}

export function getValidityStatus(row: HistoryRow): { label: string; tone: "active" | "inactive" | "warning" | "neutral" } {
  const form = row.record?.data.formData as Record<string, unknown> | undefined;
  const rawExpiry = (row.latest && row.doc?.expiryDate) ||
    row.doc?.expiryDate ||
    [form?.expiryDate, row.record?.data.expiryDate, row.record?.data.passportExpiryDate, row.record?.data.medicalReportExpiryDate].find(v => typeof v === "string" && v !== "" && v !== "—");

  if (typeof rawExpiry === "string") {
    let expiryDate: Date | null = null;
    if (/^\d{4}-\d{2}-\d{2}/.test(rawExpiry)) {
      expiryDate = new Date(rawExpiry.slice(0, 10));
    } else if (/^\d{2}\/\d{2}\/\d{4}/.test(rawExpiry)) {
      const [d, m, y] = rawExpiry.split("/");
      expiryDate = new Date(`${y}-${m}-${d}`);
    } else {
      const parsed = new Date(rawExpiry);
      if (!Number.isNaN(parsed.getTime())) expiryDate = parsed;
    }

    if (expiryDate && !Number.isNaN(expiryDate.getTime())) {
      const now = new Date();
      const nowMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
      const expMidnight = new Date(expiryDate.getFullYear(), expiryDate.getMonth(), expiryDate.getDate()).getTime();
      const diffDays = Math.round((expMidnight - nowMidnight) / (1000 * 60 * 60 * 24));

      if (diffDays < 0) {
        return { label: `Expired (${Math.abs(diffDays)}d ago)`, tone: "inactive" };
      }
      if (diffDays <= 30) {
        return { label: `Expiring (${diffDays}d)`, tone: "warning" };
      }
      if (diffDays <= 90) {
        return { label: `Valid (${diffDays}d)`, tone: "active" };
      }
      return { label: "Valid", tone: "active" };
    }
  }

  const rawStatus = [
    row.record?.data.result,
    row.record?.data.reportStatus,
    row.record?.data.status,
    row.record?.data.verificationStatus,
    row.record?.data.biometricDone,
    row.record?.data.approvalStatus,
    row.record?.data.visaStatus,
  ].find(v => typeof v === "string" && v !== "" && v !== "—");

  if (typeof rawStatus === "string") {
    const val = rawStatus.trim();
    if (/^(fit|passed|done|clear|verified|approved|active|completed|ready|visa done|yes)/i.test(val)) {
      return { label: "Valid", tone: "active" };
    }
    if (/^(unfit|failed|rejected|cancelled|inactive|hold|no)/i.test(val)) {
      return { label: "Invalid / Expired", tone: "inactive" };
    }
    if (/^(pending|processing|in_progress|under)/i.test(val)) {
      return { label: "In Process", tone: "warning" };
    }
  }

  return { label: "—", tone: "neutral" };
}

export type HistoryRow = {
  key: string;
  name: string;
  at?: string;
  sortAt: string;
  doc?: StageDocument;
  record?: StageRecord;
  url: string;
  latest: boolean;
  version?: number;
  mimeType?: string;
};

type Props = {
  stageKey: string; stageName: string; fields: HistoryField[]; documents: StageDocument[];
  records: StageRecord[]; snapshots: StageRecord[]; canDelete: boolean; busy: boolean;
  canEdit?: boolean; editingId?: string;
  onView: (row: HistoryRow) => void;
  onEdit?: (record: StageRecord) => void;
  /** A scan with no saved record yet: Edit opens the stage form so its details can be entered. */
  onEditDocument?: (doc: StageDocument) => void;
  onDelete: (row: HistoryRow) => void;
};

export function WorkflowFileHistoryTable({ stageKey, stageName, fields, documents, records, snapshots, canDelete, busy, canEdit, editingId, onView, onEdit, onEditDocument, onDelete }: Props) {
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const custom = fields.filter(f => ["date", "select", "text", "number"].includes(f.type))
    .map(f => ({ label: f.label, keys: [`field_${f.id}`, f.id, f.label], date: f.type === "date" }));
  let configuredColumns = stageColumns[stageKey] ?? custom;
  if (!configuredColumns.length) {
    configuredColumns = /bio/i.test(stageKey)
      ? [
          field("Biometric Status", "biometricDone", "status", "verificationStatus"),
          field("Document Slip", "hasDocument", "documentStatus"),
          field("Remarks", "remarks", "notes"),
        ]
      : [field("Status", "verificationStatus")];
  }
  const columns = [...configuredColumns];
  const showValidity = !formOnlyStages.has(stageKey);
  if (showValidity && !columns.some(c => c.documentKey === "issueDate") && documents.some(d => d.issueDate)) columns.push(issued);
  if (showValidity && !columns.some(c => c.documentKey === "expiryDate") && documents.some(d => d.expiryDate)) columns.push(expires);

  const rows: HistoryRow[] = [];
  const legacyAttempts = records.filter(r => r.id.startsWith("legacy:"));
  const represented = new Set<string>();
  for (const doc of documents) {
    const owners = records.filter(r => r.documentIds.includes(doc.id));
    const previous = snapshots.find(r => r.documentIds.includes(doc.id));
    let record = owners.length === 1 ? owners[0] : undefined;
    if (!owners.length) record = previous;
    // Imported attempts can share a category without a per-attempt file link.
    if (record?.id.startsWith("legacy:") && record.revision === 1 &&
        (legacyAttempts.length > 1 || record.documentIds.length > 1) && record.data.documentId !== doc.id) {
      record = undefined;
    }
    if (record && owners.length === 1) represented.add(record.id);
    const versions = doc.versions?.length ? doc.versions : [{ fileName: doc.fileName, createdAt: doc.createdAt, url: doc.url, version: 1 }];
    versions.forEach((v, index) => {
      rows.push({ key: doc.id + ":" + v.version, name: v.fileName || doc.fileName, at: v.createdAt, sortAt: v.createdAt,
        doc, mimeType: v.mimeType, record: index === 0 ? record : undefined, url: v.url, latest: index === 0, version: versions.length > 1 ? v.version : undefined });
    });
  }
  for (const record of records) {
    if (!represented.has(record.id)) {
      const explicitName = (typeof record.data?.fileName === "string" && record.data.fileName) ||
        (typeof record.data?.documentName === "string" && record.data.documentName) || "";
      rows.push({
        key: record.id,
        name: explicitName || `${stageName} Stage record`,
        sortAt: record.createdAt,
        record,
        url: "",
        latest: true,
      });
    }
  }
  rows.sort((a, b) => b.sortAt.localeCompare(a.sortAt));

  const query = search.trim().toLowerCase();
  const filteredRows = query
    ? rows.filter(row => {
        if (row.name.toLowerCase().includes(query)) return true;
        if (row.at && displayDate(row.at, true).toLowerCase().includes(query)) return true;
        if (row.sortAt && displayDate(row.sortAt, true).toLowerCase().includes(query)) return true;
        const validity = getValidityStatus(row);
        if (validity.label.toLowerCase().includes(query)) return true;
        return columns.some(column => {
          const values = stageKey === "FLIGHT" ? flightColumnValues(column, row.record) : [];
          const val = values.length ? values.join(" ") : cell(column, row.record, row.latest ? row.doc : undefined);
          return typeof val === "string" && val.toLowerCase().includes(query);
        });
      })
    : rows;

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const paginatedRows = filteredRows.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  return (
    <div className="history-table-container">
      <div className="history-table-toolbar">
        <div className="history-search-box">
          <Search size={14} className="history-search-icon" />
          <input
            type="text"
            placeholder={`Search ${stageName.toLowerCase()}...`}
            value={search}
            onChange={e => { setSearch(e.target.value); setPage(1); }}
            aria-label={`Search ${stageName} records`}
          />
          {search && (
            <button type="button" className="history-search-clear" onClick={() => setSearch("")} aria-label="Clear search">
              ✕
            </button>
          )}
        </div>
        <label className="history-per-page">
          <span>Per Page:</span>
          <select value={pageSize} onChange={e => { setPageSize(Number(e.target.value)); setPage(1); }} aria-label="Records per page">
            <option value={5}>5</option>
            <option value={10}>10</option>
            <option value={20}>20</option>
          </select>
        </label>
      </div>
      <div className="history-table-scroll" role="region" aria-label={`${stageName} records table`} tabIndex={0}>
        <table className="history-file-table">
          <caption className="sr-only">{stageName} records</caption>
          <thead>
            <tr>
              {["File Name", "Upload Date", ...columns.map(c => c.label), ...(showValidity ? ["Validity Status"] : []), "Actions"].map((title, i) => (
                <th scope="col" key={i}>{title}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {paginatedRows.map(row => {
              const validity = getValidityStatus(row);
              // Only the live revision of a record can be edited (archived snapshots are read-only).
              const liveRecord = row.record && records.find(r => r.id === row.record!.id && r.revision === row.record!.revision);
              return (
              <tr key={row.key} className={liveRecord && liveRecord.id === editingId ? "history-row-editing" : undefined}>
                <th scope="row">
                  {row.name}
                  {row.version && <small>Version {row.version}</small>}
                  {!row.doc && <small>{displayDate(row.sortAt, true)}</small>}
                </th>
                <td>{row.at ? displayDate(row.at, true) : "—"}</td>
                {columns.map((column, i) => {
                  const value = cell(column, row.record, row.latest ? row.doc : undefined);
                  const flightValues = stageKey === "FLIGHT" ? flightColumnValues(column, row.record) : [];
                  const isStatus = /result|status|fit|clear|done|document|slip/i.test(column.label) || /result|status|reportStatus|biometric|hasDocument/i.test(column.keys.join(" "));
                  const isPositive = typeof value === "string" && /^(fit|passed|done|clear|verified|approved|active|completed|yes|has document)/i.test(value.trim());
                  const isNegative = typeof value === "string" && /^(unfit|failed|rejected|cancelled|inactive|no$|pending)/i.test(value.trim());

                  return (
                    <td key={i}>
                      {flightValues.length ? (
                        <div className="history-flight-segments">
                          {flightValues.map((text, index) => <div className="history-flight-segment" key={index}>
                            {column.keys[0] === "flightNumber" && <small>Flight {index + 1}</small>}
                            <span>{text}</span>
                          </div>)}
                        </div>
                      ) : isStatus && value !== "—" ? (
                        <span className={`channel-partner-status ${isPositive ? "active" : isNegative ? "inactive" : ""}`}>
                          {value}
                        </span>
                      ) : (
                        value
                      )}
                    </td>
                  );
                })}
                {showValidity && <td>
                  {validity.label !== "—" ? (
                    <span className={`channel-partner-status ${validity.tone}`}>
                      {validity.label}
                    </span>
                  ) : (
                    "—"
                  )}
                </td>}
                <td>
                  <div className="history-actions">
                    <button type="button" onClick={() => onView(row)}>View</button>
                    {canEdit && onEdit && liveRecord && <button type="button" className="history-edit" disabled={busy} onClick={() => onEdit(liveRecord)}>Edit</button>}
                    {canEdit && onEditDocument && !row.record && row.doc && <button type="button" className="history-edit" disabled={busy} onClick={() => onEditDocument(row.doc!)}>Edit</button>}
                    {row.url && <a href={row.url.replace(/\?inline=1$/, "")} download={row.name}>Download</a>}
                    {canDelete && <button type="button" className="history-danger" disabled={busy} onClick={() => onDelete(row)}>Delete</button>}
                  </div>
                </td>
              </tr>
            );})}
            {!filteredRows.length && (
              <tr>
                <td colSpan={columns.length + (showValidity ? 4 : 3)} className="history-table-empty">
                  {search ? `No records found matching "${search}".` : "No records or files for this step yet."}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <div className="history-table-footer">
        <span>
          Showing {filteredRows.length ? (currentPage - 1) * pageSize + 1 : 0}–{Math.min(currentPage * pageSize, filteredRows.length)} of {filteredRows.length} Total {stageName} {filteredRows.length === 1 ? "Record" : "Records"}
        </span>
        <div className="history-pagination-controls">
          <button
            type="button"
            disabled={currentPage <= 1}
            onClick={() => setPage(p => Math.max(1, p - 1))}
            aria-label="Previous page"
          >
            ← Previous
          </button>
          <span className="history-page-indicator">
            Page {currentPage} of {totalPages}
          </span>
          <button
            type="button"
            disabled={currentPage >= totalPages}
            onClick={() => setPage(p => Math.min(totalPages, p + 1))}
            aria-label="Next page"
          >
            Next →
          </button>
        </div>
      </div>
    </div>
  );
}
