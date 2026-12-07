"use client";
import { CountryDesignIcon } from "@/components/layout/country-design-icon";
import { meQueryOptions } from "@/lib/queries/me";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ChevronDown,
  Edit3,
  ExternalLink,
  Eye,
  FileCheck,
  FileText,
  Search,
  Upload,
  Users,
  X,
  Trash2,
} from "lucide-react";
import Image from "next/image";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { RemoteScanViewer } from "@/components/modals/scan-viewer-dialog";
import { ALL_WORLD_COUNTRIES, resolveCountryFlagEmoji } from "@/lib/country-data";
import { confirmAction } from "@/components/ui/confirm-dialog";

type Office = { id: string; code: string; name: string; country: string | null };
type Company = { id: string; code: string; name: string; country: string; officeId: string | null };
type DemandDoc = { id: string; name: string; mimeType: string; size: number };
type Requirements = {
  officeId?: string;
  workHour?: string;
  workLocation?: string;
  saleVisaQuantity?: number;
  note?: string;
  fileOneId?: string | null;
  fileTwoId?: string | null;
  documents?: DemandDoc[];
};
type Row = {
  id: string;
  demandNo: string;
  title: string;
  country: string;
  profession: string;
  quantity: number;
  salary: number;
  currency: string | null;
  visaQuantity: number | null;
  saleVisaQuantity?: number;
  remainingQuantity?: number;
  visaRate: number;
  deadline: string | null;
  status: string;
  company: Company & { office: Office | null };
  requirements: Requirements;
};
type Payload = {
  data: Row[];
  filters: { offices: Office[]; companies: Company[]; countries?: string[] };
  meta: { page: number; pageSize: number; total: number; totalPages: number };
};

const inputStyle: React.CSSProperties = {
  width: "100%",
  height: "40px",
  padding: "0 12px",
  borderRadius: "8px",
  border: "1px solid #cbd5e1",
  background: "#ffffff",
  fontSize: "13px",
  color: "#1e293b",
  fontWeight: 500,
  outline: "none",
  boxSizing: "border-box",
  transition: "border-color 0.15s ease, box-shadow 0.15s ease",
};

const selectStyle: React.CSSProperties = {
  width: "100%",
  height: "40px",
  padding: "0 10px",
  borderRadius: "8px",
  border: "1px solid #cbd5e1",
  background: "#ffffff",
  fontSize: "13px",
  color: "#1e293b",
  fontWeight: 500,
  outline: "none",
  boxSizing: "border-box",
  cursor: "pointer",
  transition: "border-color 0.15s ease, box-shadow 0.15s ease",
};

const textareaStyle: React.CSSProperties = {
  width: "100%",
  padding: "10px 12px",
  borderRadius: "8px",
  border: "1px solid #cbd5e1",
  background: "#ffffff",
  fontSize: "13px",
  color: "#1e293b",
  fontWeight: 500,
  outline: "none",
  boxSizing: "border-box",
  resize: "vertical",
  transition: "border-color 0.15s ease, box-shadow 0.15s ease",
};

export function WorksDemandsPage() {
  const client = useQueryClient();
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [open, setOpen] = useState(false);
  const [editRow, setEditRow] = useState<Row | null>(null);
  const [previewFileId, setPreviewFileId] = useState<string | null>(null);

  const profileQuery = useQuery({
    ...meQueryOptions(),
    select: (body) => body.data,
  });

  const isSuperAdmin = profileQuery.data?.roleKey === "SUPER_ADMIN";
  const canManage = isSuperAdmin || Boolean(profileQuery.data?.permissions?.canManageDemands);

  const result = useQuery({
    queryKey: ["works-demands", search, page, pageSize],
    queryFn: async () => {
      const params = new URLSearchParams({ q: search, page: String(page), pageSize: String(pageSize) });
      const response = await fetch(`/api/demands?${params}`, { cache: "no-store" });
      if (!response.ok) throw new Error("Could not load works and demands");
      return response.json() as Promise<Payload>;
    },
  });

  const rows = result.data?.data ?? [],
    meta = result.data?.meta ?? { page, pageSize, total: 0, totalPages: 1 };

  const activeCount = useMemo(() => rows.filter((r) => r.status === "Active").length, [rows]);
  const completedCount = useMemo(() => rows.filter((r) => r.status === "Completed").length, [rows]);

  const money = (value: number, currency: string | null = "BDT") => {
    if (!value) return "0.00";
    return `${Number(value).toLocaleString("en-US")} ${currency || "BDT"}`;
  };

  async function deleteRow(row: Row) {
    if (!(await confirmAction({ title: "Delete?", message: `Delete "${row.profession}" (${row.demandNo}) for ${row.company.name}? This cannot be undone.`, confirmLabel: "Yes, delete", cancelLabel: "No", tone: "danger" }))) return;
    try {
      const res = await fetch(`/api/demands/${row.id}`, { method: "DELETE" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.message ?? "Could not delete work category");
      toast.success("Work & Category deleted.");
      await Promise.all([
              client.invalidateQueries({ queryKey: ["works-demands"] }),
              client.invalidateQueries({ queryKey: ["work-categories"] }),
              client.invalidateQueries({ queryKey: ["work-category-summary"] }),
            ]);
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : "Could not delete work category");
    }
  }

  const getStatusBadge = (status: string) => {
    const done = status === "Completed";
    return (
      <span className={`country-design-status works-design-status ${done ? "full" : "active"}`}>
        {status || "Active"}
      </span>
    );
  };

  const getCountryBadge = (country: string) => {
    const isKsa = country.toLowerCase().includes("saudi");
    const isDubai = country.toLowerCase().includes("dubai") || country.toLowerCase().includes("uae");
    return (
      <span className={`country-design-stage works-design-country ${isKsa ? "saudi" : isDubai ? "dubai" : "other"}`}>
        {isKsa ? "🇸🇦" : isDubai ? "🇦🇪" : "🌐"} {country}
      </span>
    );
  };

  return (
    <div className="country-design-page works-design-page">
      <div className="country-design-breadcrumb">Dashboard / Works &amp; Categories</div>
      <div className="country-design-heading">
        <div>
          <h1>Works &amp; Categories</h1>
          <p>Work categories per country with company and work details.</p>
        </div>
        {canManage && (
          <div className="country-design-actions">
            <button data-action-ui="primary" data-action-size="normal" className="works-design-create" type="button" onClick={() => setOpen(true)}>
              + Create Work &amp; Category
            </button>
          </div>
        )}
      </div>

      <div className="country-design-metrics works-design-metrics">
        <div className="country-design-metric">
          <div><span>Total Work Categories</span><CountryDesignIcon name="Folder" /></div>
          <b>{meta.total}</b><p>Registered work categories</p>
        </div>
        <div className="country-design-metric">
          <div><span>Active</span><CountryDesignIcon name="Visa" /></div>
          <b>{activeCount}</b><p>Active work categories</p>
        </div>
        <div className="country-design-metric">
          <div><span>Completed</span><Users size={16} color="#34c759" /></div>
          <b>{completedCount}</b><p>Completed work categories</p>
        </div>
      </div>

      <section className="demands-results-panel country-design-workspace works-design-workspace">
        <div className="country-design-filters works-design-filters">
          <form className="works-design-search-form" onSubmit={(event) => {
            event.preventDefault(); setSearch(query.trim()); setPage(1);
          }}>
            <label className="country-design-search works-design-search">
              <CountryDesignIcon name="Search" />
              <input value={query} onChange={(event) => setQuery(event.target.value)} aria-label="Search works and categories" placeholder="Search by demand no, company, work category, country, or location..." />
              {query && (
                <button data-action-ui="ghost" data-action-size="icon" type="button" aria-label="Clear demand search" onClick={() => { setQuery(""); setSearch(""); setPage(1); }}><X size={14} /></button>
              )}
            </label>
            <button data-action-ui="primary" data-action-size="normal" className="works-design-search-submit" type="submit">Search</button>
          </form>
          <label className="country-design-page-size">
            Per Page:
            <span className="country-design-select">
              <select aria-label="Demands per page" value={pageSize} onChange={(event) => { setPageSize(Number(event.target.value)); setPage(1); }}>
                <option value="10">10</option><option value="20">20</option><option value="50">50</option>
              </select>
              <CountryDesignIcon name="ChevronDown" />
            </span>
          </label>
        </div>
        {result.isFetching && <div className="works-design-loading" role="status" aria-label="Loading works and demands"><div /></div>}
        {result.isError && <div className="works-design-error" role="alert">Works and demands could not be loaded. Please refresh the page.</div>}
        <div className="country-design-count">
          Showing {meta.total ? (page - 1) * pageSize + 1 : 0}–{Math.min(page * pageSize, meta.total)} of {meta.total} Total Works &amp; Categories
        </div>

        <div className="desktop-demands-table country-design-table works-design-table">
          <table>
            <colgroup>{[44, 75, 134, 116, 138, 160, 90, 120].map((width, index) => <col key={index} style={{ width }} />)}</colgroup>
            <thead>
              <tr>{["SL", "Actions", "Demand", "Country", "Company", "Work Category", "Files", "Status"].map((heading) => <th key={heading} scope="col">{heading}</th>)}</tr>
            </thead>
            <tbody>
              {rows.map((row, index) => {
                return (
                  <tr key={row.id}>
                    <td className="country-design-serial">{(page - 1) * pageSize + index + 1}</td>
                    <td>{isSuperAdmin ? <div style={{ display: "flex", gap: "6px", alignItems: "center" }}><button data-action-ui="secondary" data-action-size="compact" type="button" className="country-design-dossier works-design-edit" onClick={() => setEditRow(row)}>Edit →</button><button data-action-ui="secondary" data-action-size="compact" type="button" aria-label={`Delete ${row.demandNo}`} title="Delete" className="country-design-dossier works-design-edit" onClick={() => void deleteRow(row)} style={{ color: "#dc2626" }}><Trash2 size={13} /></button></div> : <span className="works-design-read-only">Read-Only</span>}</td>
                    <td><div className="country-design-cell works-design-demand"><span className="country-design-candidate-id">{row.demandNo}</span>{row.title && <small>{row.title}</small>}</div></td>
                    <td>{getCountryBadge(row.country)}</td>
                    <td><div className="country-design-cell client"><b>{row.company.name}</b>{row.company.office && <small>{row.company.office.name}</small>}</div></td>
                    <td><div className="country-design-cell"><b>{row.profession}</b>{row.requirements?.workLocation && <small>📍 {row.requirements.workLocation}</small>}{row.requirements?.workHour && <small>⏱️ {row.requirements.workHour}</small>}</div></td>
                    <td><div className="works-design-files">
                      {(() => {
                        const docs = allDocs(row.requirements);
                        return docs.length ? docs.map((d) => <FilePill key={d.id} label={d.name} onPreview={() => setPreviewFileId(d.id)} />) : <span className="works-design-read-only">-</span>;
                      })()}
                    </div></td>
                    <td>{getStatusBadge(row.status)}</td>
                  </tr>
                );
              })}
              {!rows.length && !result.isFetching && <tr><td colSpan={8} className="country-design-empty">No works and categories available.</td></tr>}
            </tbody>
          </table>
        </div>

        {/* Mobile Demands Feed (Stitch Screen 7f7d18060a604f1db01d912aa10ab430) */}
        <div className="mobile-demands-stream">
          {rows.map((row) => {
            return (
              <article key={row.id} className="demand-mobile-card">
                {/* Header: Demand No & Status */}
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: "1px solid #f1f5f9", paddingBottom: "10px" }}>
                  <span style={{ fontFamily: "monospace", fontSize: "11px", fontWeight: 800, background: "#f0edff", color: "#4f46e5", padding: "3px 8px", borderRadius: "6px", border: "1px solid #e0e7ff" }}>
                    {row.demandNo}
                  </span>
                  {getStatusBadge(row.status)}
                </div>

                {/* Body: Title & Meta */}
                <div>
                  <h3 style={{ fontSize: "14px", fontWeight: 800, color: "var(--ink)", margin: "0 0 4px", lineHeight: "1.3" }}>
                    {row.title || `${row.company.name} ${row.profession}`}
                  </h3>
                  <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap", fontSize: "11px", color: "var(--muted)" }}>
                    {getCountryBadge(row.country)}
                    <span>•</span>
                    <span style={{ fontWeight: 600, color: "var(--ink)" }}>{row.company.name}</span>
                    {row.company.office && <span>({row.company.office.name})</span>}
                  </div>
                </div>

                {/* Position & Financial Specs 2x2 Grid */}
                <div className="demand-mobile-specs">
                  <div>
                    <span style={{ fontSize: "10px", textTransform: "uppercase", fontWeight: 700, color: "var(--muted)", display: "block" }}>Position</span>
                    <span style={{ fontSize: "12px", fontWeight: 700, color: "var(--ink)", display: "flex", alignItems: "center", gap: "4px", marginTop: "2px" }}>
                      {row.profession}
                      {row.requirements?.workLocation && (
                        <span style={{ fontSize: "10px", color: "#e11d48", fontWeight: 500 }}>📍 {row.requirements.workLocation}</span>
                      )}
                    </span>
                  </div>
                </div>

                {/* Actions */}
                <div className="demand-mobile-actions">
                  {isSuperAdmin ? (
                    <div className="demand-mobile-edit-actions">
                      <button data-action-ui="secondary" data-action-size="normal"
                        type="button"
                        onClick={() => setEditRow(row)}
                        style={{ background: "#f0edff", color: "#4f46e5", border: "1px solid #dcd5fb", cursor: "pointer" }}
                      >
                        <Edit3 size={13} /> Edit Category
                      </button>
                      <button data-action-ui="secondary" data-action-size="normal"
                        type="button"
                        onClick={() => void deleteRow(row)}
                        style={{ background: "#fef2f2", color: "#dc2626", border: "1px solid #fecaca", cursor: "pointer" }}
                      >
                        <Trash2 size={13} /> Delete
                      </button>
                    </div>
                  ) : (
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", fontSize: "12px", color: "var(--muted)", fontWeight: 600 }}>
                      Read-Only
                    </div>
                  )}

                  {allDocs(row.requirements).length ? (
                    <button data-action-ui="secondary" data-action-size="normal"
                      type="button"
                      onClick={() => setPreviewFileId(allDocs(row.requirements)[0]?.id ?? null)}
                      style={{ background: "#ffffff", color: "var(--ink)", border: "1px solid var(--line)", cursor: "pointer" }}
                    >
                      <FileCheck size={13} /> Attached Files
                    </button>
                  ) : (
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", fontSize: "11px", color: "var(--muted)" }}>
                      No Documents
                    </div>
                  )}
                </div>
              </article>
            );
          })}

          {!rows.length && !result.isFetching && (
            <div style={{ background: "#ffffff", border: "1px solid var(--line)", borderRadius: "16px", padding: "30px 16px", textAlign: "center", color: "var(--muted)", fontSize: "13px" }}>
              No works and categories available.
            </div>
          )}
        </div>

        <div className="country-design-pagination">
          <span>{meta.total} Total Works &amp; Categories</span>
          <div>
            <button data-action-ui="neutral" data-action-size="normal" type="button" disabled={page <= 1} onClick={() => setPage(page - 1)}>← Previous</button>
            <span className="country-design-page-indicator">Page {page} of {Math.max(1, meta.totalPages)}</span>
            <button data-action-ui="neutral" data-action-size="normal" type="button" disabled={page >= meta.totalPages} onClick={() => setPage(page + 1)}>Next →</button>
          </div>
        </div>
      </section>

      {/* CREATE DEMAND DIALOG */}
      {open && (
        <CreateDemandDialog
          offices={result.data?.filters.offices ?? []}
          companies={result.data?.filters.companies ?? []}
          countries={result.data?.filters.countries ?? []}
          isSuperAdmin={isSuperAdmin}
          onClose={() => setOpen(false)}
          onSaved={async () => {
            setOpen(false);
            toast.success("Work & Category created successfully!");
            await Promise.all([
              client.invalidateQueries({ queryKey: ["works-demands"] }),
              client.invalidateQueries({ queryKey: ["work-categories"] }),
              client.invalidateQueries({ queryKey: ["work-category-summary"] }),
            ]);
          }}
        />
      )}

      {/* EDIT DEMAND DIALOG */}
      {editRow && (
        <EditDemandDialog
          row={editRow}
          countries={result.data?.filters.countries ?? []}
          onClose={() => setEditRow(null)}
          onDocsChanged={() => { void client.invalidateQueries({ queryKey: ["works-demands"] }); }}
          onPreview={(id) => setPreviewFileId(id)}
          onSaved={async () => {
            setEditRow(null);
            toast.success("Work & Category updated successfully!");
            await Promise.all([
              client.invalidateQueries({ queryKey: ["works-demands"] }),
              client.invalidateQueries({ queryKey: ["work-categories"] }),
              client.invalidateQueries({ queryKey: ["work-category-summary"] }),
            ]);
          }}
        />
      )}

      {/* FILE PREVIEW MODAL */}
      {previewFileId && (() => {
        const doc = rows.flatMap((row) => allDocs(row.requirements)).find((d) => d.id === previewFileId);
        return (
          <RemoteScanViewer
            url={`/api/demands/files/${previewFileId}`}
            title="Scanned Document Copy"
            name={doc?.name}
            mimeType={doc?.mimeType || undefined}
            onClose={() => setPreviewFileId(null)}
          />
        );
      })()}
    </div>
  );
}

function allDocs(req?: Requirements): DemandDoc[] {
  if (!req) return [];
  const docs = [...(req.documents ?? [])];
  if (req.fileOneId) docs.push({ id: req.fileOneId, name: "File 1", mimeType: "", size: 0 });
  if (req.fileTwoId) docs.push({ id: req.fileTwoId, name: "File 2", mimeType: "", size: 0 });
  return docs;
}

function DocumentPicker({
  files,
  onAdd,
  onRemove,
  existing = [],
  onRemoveExisting,
  onPreview,
  busy,
}: {
  files: File[];
  onAdd: (files: File[]) => void;
  onRemove: (index: number) => void;
  existing?: DemandDoc[];
  onRemoveExisting?: (id: string) => void;
  onPreview?: (id: string) => void;
  busy?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const size = (n: number) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
  const chip: React.CSSProperties = { display: "flex", alignItems: "center", gap: "8px", padding: "8px 10px", border: "1px solid #e2e8f0", borderRadius: "8px", background: "#f8fafc", fontSize: "12px", fontWeight: 600, color: "#1e293b" };
  return (
    <div style={{ display: "grid", gap: "8px" }}>
      <input
        ref={inputRef}
        type="file"
        multiple
        accept=".pdf,.doc,.docx,.xls,.xlsx,.jpg,.jpeg,.png,.webp"
        style={{ display: "none" }}
        onChange={(e) => {
          const picked = Array.from(e.target.files ?? []);
          if (picked.length) onAdd(picked);
          e.target.value = "";
        }}
      />
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        disabled={busy}
        style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: "8px", padding: "14px", border: "1.5px dashed #cbd5e1", borderRadius: "10px", background: "#fff", color: "#475569", fontSize: "13px", fontWeight: 600, cursor: "pointer" }}
      >
        <FileText size={16} /> {busy ? "Uploading..." : "Click to attach documents (PDF, Word, Excel, images - max 10 MB each)"}
      </button>
      {existing.map((d) => (
        <div key={d.id} style={chip}>
          <FileText size={14} color="#7258e8" />
          <span style={{ flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{d.name}</span>
          {d.size > 0 && <span style={{ color: "#64748b", fontWeight: 500 }}>{size(d.size)}</span>}
          {onPreview && <button type="button" onClick={() => onPreview(d.id)} style={{ border: "none", background: "transparent", color: "#4f46e5", fontWeight: 700, cursor: "pointer", fontSize: "12px" }}>View</button>}
          {onRemoveExisting && <button type="button" aria-label={`Remove ${d.name}`} onClick={() => onRemoveExisting(d.id)} style={{ border: "none", background: "transparent", color: "#dc2626", cursor: "pointer", display: "flex" }}><X size={14} /></button>}
        </div>
      ))}
      {files.map((f, i) => (
        <div key={`${f.name}-${i}`} style={chip}>
          <FileText size={14} color="#64748b" />
          <span style={{ flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{f.name}</span>
          <span style={{ color: "#64748b", fontWeight: 500 }}>{size(f.size)}</span>
          <button type="button" aria-label={`Remove ${f.name}`} onClick={() => onRemove(i)} style={{ border: "none", background: "transparent", color: "#dc2626", cursor: "pointer", display: "flex" }}><X size={14} /></button>
        </div>
      ))}
    </div>
  );
}

function FilePill({ label, onPreview }: { label: string; onPreview: () => void }) {
  return (
    <button data-action-ui="secondary" data-action-size="normal"
      type="button"
      onClick={onPreview}
      className="country-design-dossier works-design-file-pill"
    >
      <Eye size={12} /> {label}
    </button>
  );
}

const defaultCountries = [
  "Saudi Arabia",
  "Dubai",
  "Other Country",
  "Qatar",
  "Kuwait",
  "Oman",
  "Malaysia",
  "Romania",
  "Italy",
  "Poland",
];

function SearchableCountryField({
  value,
  onChange,
  name,
  required = true,
  allowed,
}: {
  value: string;
  onChange: (val: string) => void;
  name?: string;
  listId?: string;
  required?: boolean;
  /** Only these (active) country names can be chosen. */
  allowed: string[];
}) {
  const options = useMemo(
    () =>
      allowed.map((n) => {
        const hit = ALL_WORLD_COUNTRIES.find((c) => c.name.toLowerCase() === n.toLowerCase());
        return hit ?? { name: n, code: "", flag: resolveCountryFlagEmoji(undefined, n) || "🌐" };
      }),
    [allowed],
  );
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState("");
  const containerRef = useRef<HTMLDivElement>(null);

  // Sync search input with external value
  useEffect(() => {
    if (!isOpen) {
      setSearch(value || "");
    }
  }, [value, isOpen]);

  // Click outside listener
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const flag = resolveCountryFlagEmoji(undefined, value) || "🌐";

  const filteredCountries = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q || q === (value || "").toLowerCase()) {
      return options;
    }
    return options.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.code.toLowerCase().includes(q)
    );
  }, [search, value, options]);

  const selectCountry = (countryName: string) => {
    onChange(countryName);
    setSearch(countryName);
    setIsOpen(false);
    (document.activeElement as HTMLElement | null)?.blur?.();
  };

  return (
    <div ref={containerRef} style={{ position: "relative", width: "100%" }}>
      {name && <input type="hidden" name={name} value={value} />}

      <div style={{ display: "flex", gap: "8px", alignItems: "center", width: "100%" }}>
        {/* Flag Icon Box */}
        <div
          onClick={(e) => {
            e.preventDefault();
            setIsOpen((prev) => !prev);
            if (!isOpen) setSearch(value || "");
          }}
          style={{
            width: "42px",
            height: "40px",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            borderRadius: "8px",
            border: "1px solid #cbd5e1",
            background: "#f8fafc",
            fontSize: "19px",
            flexShrink: 0,
            cursor: "pointer",
            userSelect: "none",
          }}
          title={`Flag: ${flag} (Click to open country list)`}
        >
          {flag}
        </div>

        {/* Search Input with dropdown arrow */}
        <div style={{ position: "relative", flex: 1, display: "flex", alignItems: "center" }}>
          <input
            type="text"
            required={required && !value}
            value={isOpen ? search : value}
            onFocus={(e) => {
              setIsOpen(true);
              setSearch(value || "");
              e.target.select();
            }}
            onChange={(e) => {
              setSearch(e.target.value);
              if (!isOpen) setIsOpen(true);
            }}
            placeholder="Select an active country"
            style={{
              ...inputStyle,
              paddingRight: "36px",
              fontWeight: 600,
            }}
            autoComplete="off"
          />
          <span
            role="button"
            aria-label="Toggle country list"
            tabIndex={-1}
            onMouseDown={(e) => e.preventDefault()}
            onClick={(e) => {
              e.preventDefault();
              setIsOpen((prev) => !prev);
              if (!isOpen) setSearch(value || "");
            }}
            style={{
              position: "absolute",
              right: "10px",
              top: "50%",
              transform: "translateY(-50%)",
              width: "20px",
              height: "20px",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              cursor: "pointer",
              color: "#64748b",
              lineHeight: 0,
            }}
          >
            <ChevronDown
              size={16}
              style={{
                transform: isOpen ? "rotate(180deg)" : "none",
                transition: "transform 0.15s ease",
              }}
            />
          </span>
        </div>
      </div>

      {/* Floating Dropdown List of all Countries */}
      {isOpen && (
        <div
          className="master-modal-panel"
          style={{
            position: "absolute",
            top: "calc(100% + 4px)",
            left: 0,
            right: 0,
            maxHeight: "250px",
            overflowY: "auto",
            background: "#ffffff",
            border: "1px solid #cbd5e1",
            borderRadius: "10px",
            boxShadow: "0 10px 25px -5px rgba(0, 0, 0, 0.15), 0 8px 10px -6px rgba(0, 0, 0, 0.1)",
            zIndex: 1100,
            padding: "4px",
          }}
        >
          {filteredCountries.length > 0 ? (
            filteredCountries.map((c) => {
              const isSelected = c.name.toLowerCase() === (value || "").toLowerCase();
              return (
                <div
                  key={c.code + "-" + c.name}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={(e) => {
                    // The field sits inside a <label>: stop the click from re-focusing the input (which reopens the list).
                    e.preventDefault();
                    e.stopPropagation();
                    selectCountry(c.name);
                  }}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "10px",
                    padding: "8px 12px",
                    borderRadius: "6px",
                    cursor: "pointer",
                    background: isSelected ? "#f3f0ff" : "transparent",
                    transition: "background 0.12s ease",
                  }}
                  onMouseEnter={(e) => {
                    if (!isSelected) e.currentTarget.style.background = "#f8fafc";
                  }}
                  onMouseLeave={(e) => {
                    if (!isSelected) e.currentTarget.style.background = "transparent";
                  }}
                >
                  <span style={{ fontSize: "18px", userSelect: "none" }}>{c.flag}</span>
                  <span
                    style={{
                      flex: 1,
                      fontSize: "13px",
                      fontWeight: isSelected ? 700 : 500,
                      color: isSelected ? "#7258e8" : "#1e293b",
                    }}
                  >
                    {c.name}
                  </span>
                  {c.code && (
                    <span style={{ fontSize: "11px", color: "#64748b", fontWeight: 700 }}>
                      ({c.code})
                    </span>
                  )}
                </div>
              );
            })
          ) : (
            <div style={{ padding: "12px", textAlign: "center", fontSize: "12px", color: "#64748b" }}>
              <p style={{ margin: 0 }}>No matching active country. Add it in Country Setup first.</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function CreateDemandDialog({
  offices,
  companies: _companies,
  countries: _propCountries,
  isSuperAdmin: _isSuperAdmin,
  onClose,
  onSaved,
}: {
  offices: Office[];
  companies: Company[];
  countries?: string[];
  isSuperAdmin: boolean;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [country, setCountry] = useState(
    () => (_propCountries ?? []).find((c) => /saudi/i.test(c)) ?? _propCountries?.[0] ?? "",
  );
  const [companyName, setCompanyName] = useState("");
  const [status, setStatus] = useState("Active");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [existingCategories, setExistingCategories] = useState<string[]>([]);
  const [docFiles, setDocFiles] = useState<File[]>([]);

  // Suggest work categories already defined for the selected country.
  useEffect(() => {
    let cancelled = false;
    void fetch(`/api/work-categories?country=${encodeURIComponent(country)}`)
      .then((res) => (res.ok ? res.json() : { data: [] }))
      .then((body) => { if (!cancelled) setExistingCategories(Array.isArray(body?.data) ? body.data : []); })
      .catch(() => { if (!cancelled) setExistingCategories([]); });
    return () => { cancelled = true; };
  }, [country]);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");

    // Validate Company
    if (!companyName.trim()) {
      setError("Please enter the Foreign Company Name.");
      return;
    }

    // Validate Country
    if (!country.trim()) {
      setError("Please select or type a Country.");
      return;
    }

    setSaving(true);
    try {
      const body = new FormData(event.currentTarget);

      const resolvedOfficeId = offices[0]?.id || "default";
      body.set("officeId", resolvedOfficeId);
      body.set("companyName", companyName.trim());
      body.set("country", country.trim());
      body.set("status", status);
      body.delete("documents");
      docFiles.forEach((f) => body.append("documents", f));

      const response = await fetch("/api/demands", { method: "POST", body });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message ?? "Could not create demand");
      await onSaved();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not create demand");
      setSaving(false);
    }
  }

  return (
    <div role="dialog" aria-modal="true" aria-label="Create Work & Category" className="master-modal-overlay"
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(15, 23, 42, 0.6)",
        backdropFilter: "blur(4px)",
        display: "grid",
        placeItems: "center",
        zIndex: 1000,
        padding: "20px",
      }}
      onClick={onClose}
    >
      <form className="master-modal-card master-modal-inline-card"
        noValidate
        onSubmit={submit}
        onClick={(e) => e.stopPropagation()}
        style={{
          background: "#fff",
          borderRadius: "16px",
          padding: "28px",
          maxWidth: "880px",
          width: "100%",
          maxHeight: "90vh",
          overflowY: "auto",
          boxShadow: "0 25px 50px -12px rgba(0, 0, 0, 0.25)",
        }}
      >
        {/* Modal Header */}
        <div className="master-modal-header" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "20px", paddingBottom: "14px", borderBottom: "1px solid var(--line)" }}>
          <div>
            <h2 style={{ fontSize: "19px", fontWeight: 800, color: "var(--ink)", margin: "0 0 3px" }}>
              Create Work &amp; Category
            </h2>
            <p style={{ fontSize: "12px", color: "var(--muted)", margin: 0 }}>
              Add a work category for a country with its company and work details.
            </p>
          </div>
          <button data-action-ui="neutral" data-action-size="icon" aria-label="Close dialog" className="master-modal-close"
            type="button"
            onClick={onClose}
            style={{ border: "none", background: "#f1f5f9", borderRadius: "8px", padding: "8px", cursor: "pointer", color: "var(--ink)" }}
          >
            <X size={18} />
          </button>
        </div>

        {error && (
          <div className="master-modal-panel" style={{ padding: "12px 16px", background: "#fef2f2", color: "#b91c1c", borderRadius: "10px", fontSize: "12px", marginBottom: "18px", border: "1px solid #fecaca", fontWeight: 600 }}>
            {error}
          </div>
        )}

        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "16px" }}>
          {/* Row 1: Company Field (Direct Input) */}
          <OrbitField label="Company" required>
            <input
              name="companyName"
              value={companyName}
              onChange={(e) => setCompanyName(e.target.value)}
              placeholder="e.g. Almarai, Nesma & Partners, Aramco"
              required
              style={inputStyle}
            />
          </OrbitField>

          {/* Row 1: Country Field */}
          <div>
            <OrbitField label="Country" required>
              <SearchableCountryField
                value={country}
                onChange={setCountry}
                name="country"
                allowed={_propCountries ?? []}
              />
            </OrbitField>
          </div>

          {/* Row 1: Status Field */}
          <div>
            <OrbitField label="Status">
              <select
                name="status"
                value={status}
                onChange={(e) => setStatus(e.target.value)}
                style={selectStyle}
              >
                <option value="Active">Active</option>
                <option value="Completed">Completed</option>
                <option value="On Hold">On Hold</option>
              </select>
            </OrbitField>
          </div>

          {/* Row 2: Work Position, Work Hours, Salary */}
          <OrbitField label="Work Category" required>
            <input name="profession" list="create-demand-categories" defaultValue="Electrician" placeholder="e.g. Fitting, Cleaning, Housekeeping Worker" style={inputStyle} />
            <datalist id="create-demand-categories">
              {existingCategories.map((c) => <option key={c} value={c} />)}
            </datalist>
          </OrbitField>

          <OrbitField label="Work Hours">
            <input name="workHour" placeholder="e.g. 8 Hours / 10 Hours" style={inputStyle} />
          </OrbitField>

          <OrbitField label="Work Location">
            <input name="workLocation" placeholder="e.g. Riyadh, Dubai, Dammam" style={inputStyle} />
          </OrbitField>

          <div style={{ gridColumn: "1 / -1" }}>
            <div style={{ fontSize: "12px", fontWeight: 700, color: "#334155", marginBottom: "6px" }}>Documents (optional)</div>
            <DocumentPicker
              files={docFiles}
              onAdd={(picked) => setDocFiles((prev) => [...prev, ...picked].slice(0, 10))}
              onRemove={(i) => setDocFiles((prev) => prev.filter((_, idx) => idx !== i))}
            />
          </div>

          {/* Row 5: Requirements / Note */}
          <div style={{ gridColumn: "1 / -1" }}>
            <OrbitField label="Requirements / Note">
              <textarea name="note" rows={3} placeholder="Additional work category details or notes..." style={textareaStyle} />
            </OrbitField>
          </div>
        </div>

        <div style={{ display: "flex", justifyContent: "flex-end", gap: "10px", marginTop: "24px", paddingTop: "16px", borderTop: "1px solid var(--line)" }}>
          <button data-action-ui="neutral" data-action-size="normal"
            type="button"
            onClick={onClose}
            style={{
              padding: "10px 20px",
              borderRadius: "10px",
              background: "#f1f5f9",
              border: "1px solid var(--line)",
              color: "var(--ink)",
              fontSize: "13px",
              fontWeight: 700,
              cursor: "pointer",
            }}
          >
            Cancel
          </button>
          <button data-action-ui="primary" data-action-size="normal" className="master-modal-primary"
            type="submit"
            disabled={saving}
            style={{
              padding: "10px 24px",
              borderRadius: "10px",
              background: "#7258e8",
              color: "#fff",
              fontSize: "13px",
              fontWeight: 700,
              border: "none",
              cursor: saving ? "not-allowed" : "pointer",
              boxShadow: "0 2px 8px rgba(114,88,232,0.3)",
            }}
          >
            {saving ? "Creating..." : "Save Work & Category"}
          </button>
        </div>
      </form>
    </div>
  );
}

function EditDemandDialog({
  row,
  countries: _propCountries,
  onClose,
  onSaved,
  onDocsChanged,
  onPreview,
}: {
  row: Row;
  countries?: string[];
  onClose: () => void;
  onSaved: () => Promise<void>;
  onDocsChanged?: () => void;
  onPreview?: (id: string) => void;
}) {
  const [docs, setDocs] = useState<DemandDoc[]>(row.requirements?.documents ?? []);
  const [docBusy, setDocBusy] = useState(false);

  async function uploadDocs(picked: File[]) {
    setDocBusy(true);
    setError("");
    try {
      const body = new FormData();
      picked.forEach((f) => body.append("documents", f));
      const res = await fetch(`/api/demands/${row.id}/documents`, { method: "POST", body });
      const json = await res.json();
      if (!res.ok) throw new Error(json.message ?? "Could not upload documents");
      setDocs(json.data);
      onDocsChanged?.();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not upload documents");
    } finally {
      setDocBusy(false);
    }
  }

  async function removeDoc(fileId: string) {
    setError("");
    try {
      const res = await fetch(`/api/demands/${row.id}/documents?fileId=${encodeURIComponent(fileId)}`, { method: "DELETE" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.message ?? "Could not remove document");
      setDocs(json.data);
      onDocsChanged?.();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not remove document");
    }
  }

  const [country, setCountry] = useState(row.country || "Saudi Arabia");
  const [companyName, setCompanyName] = useState(row.company?.name || "");
  const [profession, setProfession] = useState(row.profession);
  const [workHour, setWorkHour] = useState(row.requirements?.workHour || "");
  const [workLocation, setWorkLocation] = useState(row.requirements?.workLocation || "");
  const [note, setNote] = useState(row.requirements?.note || "");
  const [status, setStatus] = useState(row.status || "Active");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!companyName.trim()) {
      setError("Please enter the Foreign Company Name.");
      return;
    }
    if (!country.trim()) {
      setError("Please select or type a Country.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const response = await fetch(`/api/demands/${row.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          companyName: companyName.trim(),
          country: country.trim(),
          profession,
          workHour,
          workLocation,
          note,
          status,
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message ?? "Could not update demand");
      await onSaved();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not update demand");
      setSaving(false);
    }
  }

  return (
    <div role="dialog" aria-modal="true" aria-label="Edit Work & Category:" className="master-modal-overlay"
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(15, 23, 42, 0.6)",
        backdropFilter: "blur(4px)",
        display: "grid",
        placeItems: "center",
        zIndex: 1000,
        padding: "20px",
      }}
      onClick={onClose}
    >
      <form className="master-modal-card master-modal-inline-card"
        onSubmit={submit}
        onClick={(e) => e.stopPropagation()}
        style={{
          background: "#fff",
          borderRadius: "16px",
          padding: "28px",
          maxWidth: "880px",
          width: "100%",
          maxHeight: "90vh",
          overflowY: "auto",
          boxShadow: "0 25px 50px -12px rgba(0, 0, 0, 0.25)",
        }}
      >
        {/* Modal Header */}
        <div className="master-modal-header" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "20px", paddingBottom: "14px", borderBottom: "1px solid var(--line)" }}>
          <div>
            <h2 style={{ fontSize: "19px", fontWeight: 800, color: "var(--ink)", margin: "0 0 3px" }}>
              Edit Work &amp; Category: <span className="master-modal-accent" style={{ color: "#7258e8" }}>{row.demandNo}</span>
            </h2>
            <p style={{ fontSize: "12px", color: "var(--muted)", margin: 0 }}>
              {companyName || "Corporate Employer"} — <b>{country}</b>
            </p>
          </div>
          <button data-action-ui="neutral" data-action-size="icon" aria-label="Close dialog" className="master-modal-close"
            type="button"
            onClick={onClose}
            style={{ border: "none", background: "#f1f5f9", borderRadius: "8px", padding: "8px", cursor: "pointer", color: "var(--ink)" }}
          >
            <X size={18} />
          </button>
        </div>

        {error && (
          <div className="master-modal-panel" style={{ padding: "12px 16px", background: "#fef2f2", color: "#b91c1c", borderRadius: "10px", fontSize: "12px", marginBottom: "18px", border: "1px solid #fecaca", fontWeight: 600 }}>
            {error}
          </div>
        )}

        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "16px" }}>
          {/* Row 1: Company, Country, Status */}
          <OrbitField label="Company" required>
            <input
              value={companyName}
              onChange={(e) => setCompanyName(e.target.value)}
              placeholder="e.g. Almarai, Nesma & Partners, Aramco"
              required
              style={inputStyle}
            />
          </OrbitField>

          <OrbitField label="Country" required>
            <SearchableCountryField
              value={country}
              onChange={setCountry}
              name="country"
              listId="edit-demand-country-presets"
              allowed={Array.from(new Set([...(_propCountries ?? []), ...(row.country ? [row.country] : [])]))}
            />
          </OrbitField>

          <OrbitField label="Status">
            <select value={status} onChange={(e) => setStatus(e.target.value)} style={selectStyle}>
              <option value="Active">Active</option>
              <option value="Completed">Completed</option>
              <option value="On Hold">On Hold</option>
            </select>
          </OrbitField>

          {/* Row 2: Work Position, Work Hours, Salary */}
          <OrbitField label="Work Category" required>
            <input value={profession} onChange={(e) => setProfession(e.target.value)} required style={inputStyle} />
          </OrbitField>

          <OrbitField label="Work Hours">
            <input value={workHour} onChange={(e) => setWorkHour(e.target.value)} placeholder="e.g. 8 Hours / 10 Hours" style={inputStyle} />
          </OrbitField>

          {/* Row 3: Work Location, Visa Quantity, Sale Visa Quantity */}
          <OrbitField label="Work Location">
            <input value={workLocation} onChange={(e) => setWorkLocation(e.target.value)} placeholder="e.g. Riyadh, Dubai, Dammam" style={inputStyle} />
          </OrbitField>

          <div style={{ gridColumn: "1 / -1" }}>
            <div style={{ fontSize: "12px", fontWeight: 700, color: "#334155", marginBottom: "6px" }}>Documents (optional)</div>
            <DocumentPicker
              files={[]}
              onAdd={uploadDocs}
              onRemove={() => {}}
              existing={docs}
              onRemoveExisting={removeDoc}
              onPreview={onPreview}
              busy={docBusy}
            />
          </div>

          {/* Row 5: Requirements / Note */}
          <div style={{ gridColumn: "1 / -1" }}>
            <OrbitField label="Requirements / Note">
              <textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Additional work category details or notes..." style={textareaStyle} />
            </OrbitField>
          </div>
        </div>

        <div style={{ display: "flex", justifyContent: "flex-end", gap: "10px", marginTop: "24px", paddingTop: "16px", borderTop: "1px solid var(--line)" }}>
          <button data-action-ui="neutral" data-action-size="normal"
            type="button"
            onClick={onClose}
            style={{
              padding: "10px 20px",
              borderRadius: "10px",
              background: "#f1f5f9",
              border: "1px solid var(--line)",
              color: "var(--ink)",
              fontSize: "13px",
              fontWeight: 700,
              cursor: "pointer",
            }}
          >
            Cancel
          </button>
          <button data-action-ui="primary" data-action-size="normal" className="master-modal-primary"
            type="submit"
            disabled={saving}
            style={{
              padding: "10px 24px",
              borderRadius: "10px",
              background: "#7258e8",
              color: "#fff",
              fontSize: "13px",
              fontWeight: 700,
              border: "none",
              cursor: saving ? "not-allowed" : "pointer",
              boxShadow: "0 2px 8px rgba(114,88,232,0.3)",
            }}
          >
            {saving ? "Updating..." : "Save Changes"}
          </button>
        </div>
      </form>
    </div>
  );
}

function OrbitField({
  label,
  required,
  actionText,
  onAction,
  children,
}: {
  label: string;
  required?: boolean;
  actionText?: string;
  onAction?: () => void;
  children: React.ReactNode;
}) {
  return (
    <label style={{ display: "flex", flexDirection: "column", gap: "6px", fontSize: "12px", fontWeight: 700, color: "#334155" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <span>
          {label} {required && <span style={{ color: "#ef4444" }}>*</span>}
        </span>
        {actionText && onAction && (
          <button data-action-ui="secondary" data-action-size="normal"
            type="button"
            onClick={onAction}
            style={{
              background: "none",
              border: "none",
              padding: 0,
              fontSize: "11px",
              fontWeight: 700,
              color: "#7258e8",
              cursor: "pointer",
              textDecoration: "underline",
            }}
          >
            {actionText}
          </button>
        )}
      </div>
      {children}
    </label>
  );
}
