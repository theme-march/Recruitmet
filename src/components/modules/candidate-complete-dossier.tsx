"use client";

import { DossierTablePager } from "./dossier-table-pager";
import { Fragment, useMemo, useState, type ReactNode } from "react";
import { ArrowRight, Download, Eye, FileText, Phone, CalendarClock, LayoutDashboard, UserRound, ListChecks, CreditCard, FolderOpen, History, Briefcase, GraduationCap, ShieldCheck, MessageSquare } from "lucide-react";
import type { ProcessingFileData } from "./file-processing-workspace";
import { collectDossierDocuments, dossierDownloadUrl, type DossierDocument } from "@/lib/dossier-documents";
import { dossierSearchText } from "@/lib/dossier-pagination";
import { dossierWorkflowGroups, dossierStageData, type DossierWorkflowStage } from "@/lib/dossier-workflow";
import { readableRecordData } from "@/lib/record-detail-data";
import { recordCompleted, recordStatus, type WorkflowHistory } from "@/lib/workflow-history";

type Props = {
  file: ProcessingFileData; history?: WorkflowHistory; stages: DossierWorkflowStage[];
  packageCost: number; paid: number; due: number;
  onOpenStage: (id: string) => void;
  onViewDocument: (document: DossierDocument) => void;
  onReceipt: (payment?: NonNullable<ProcessingFileData["payments"]>[number]) => void;
};
const title = (key: string) => ({ dob: "Date of birth", nid: "National ID", pnr: "PNR", flightSegments: "Flight itinerary" }[key] || key.replace(/^field_/, "").replace(/([a-z])([A-Z])/g, "$1 $2").replace(/_/g, " "));
const money = (value: number) => `৳ ${value.toLocaleString("en-BD")}`;
function date(value?: string, clock = false) {
  if (!value) return "Not recorded";
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}:\d{2}))?/);
  if (match) return `${match[3]}/${match[2]}/${match[1]}${clock && match[4] ? ` · ${match[4]}` : ""}`;
  return value;
}
const hidden = /^(?:_.*|id|fileId|candidateId|documentId|documentIds|metadata|formData|action|fileData|fileUrl|scanUrl|backScanUrl|__.*)$/;
function Value({ value }: { value: unknown }): ReactNode {
  if (value == null || value === "") return "Not recorded";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (typeof value === "object") {
    if (Array.isArray(value)) return <div className="cd-detail-list">{value.map((entry, index) => <div key={index}><Details data={typeof entry === "object" && entry ? entry : { value: entry }} /></div>)}</div>;
    return <Details data={value as Record<string, unknown>} />;
  }
  if (typeof value === "string") {
    if (/^[\[{]/.test(value)) { try { return <Value value={JSON.parse(value)} />; } catch { /* Plain text note. */ } }
    return date(value, true);
  }
  return String(value);
}
function Details({ data }: { data: Record<string, unknown> }) {
  const values = readableRecordData({ ...data, ...(typeof data.formData === "object" && data.formData ? data.formData : {}) });
  return <dl className="cd-details">{Object.entries(values).filter(([key, value]) => !hidden.test(key) && (!/Ids?$/.test(key) || key === "nationalId") && value != null && value !== "").map(([key, value]) => <div key={key} className={typeof value === "object" || (typeof value === "string" && /^[\[{]/.test(value)) ? "cd-detail-group" : undefined}><dt>{title(key)}</dt><dd><Value value={value} /></dd></div>)}</dl>;
}
function Panel({ title: heading, subtitle, children, action }: { title: string; subtitle?: string; children: ReactNode; action?: ReactNode }) {
  const Icon = /document/i.test(heading) ? FolderOpen : /payment/i.test(heading) ? CreditCard : /processing/i.test(heading) ? ListChecks : /education|experience/i.test(heading) ? GraduationCap : /call/i.test(heading) ? Phone : /personal|contact/i.test(heading) ? UserRound : /assignment|application/i.test(heading) ? Briefcase : /hold|embassy/i.test(heading) ? ShieldCheck : /notes/i.test(heading) ? MessageSquare : History;
  return <section className="cd-panel"><header><div className="cd-panel-heading"><span className="cd-section-icon" aria-hidden="true"><Icon size={18} /></span><div><h3>{heading}</h3>{subtitle && <p>{subtitle}</p>}</div></div>{action && <div className="cd-panel-actions">{action}</div>}</header>{children}</section>;
}
function Empty({ children }: { children: ReactNode }) { return <div className="cd-empty"><FileText size={18} aria-hidden="true" /><p>{children}</p></div>; }

function hasContent(value: unknown): boolean {
  if (value == null || value === "") return false;
  if (typeof value === "object") return Object.values(value).some(hasContent);
  return true;
}
function noteFields(value: unknown, path = ""): { label: string; value: string }[] {
  if (!hasContent(value)) return [];
  if (typeof value === "string") {
    try { const parsed = JSON.parse(value); if (parsed && typeof parsed === "object") return noteFields(parsed, path); } catch { /* A plain text note. */ }
  }
  if (typeof value !== "object" || value === null) return [{ label: path || "Note", value: String(value) }];
  return Object.entries(value).flatMap(([key, entry]) => hidden.test(key) ? [] : noteFields(entry, key === "value" ? path : [path, title(key)].filter(Boolean).join(" / ")));
}
export function CandidateCallHistory({ calls }: { calls: ProcessingFileData["candidate"]["calls"] }) {
  return <div className="cd-call-history">{calls?.length ? calls.map(call => {
    const notes = noteFields(call.notes);
    return <article className="cd-call-card" key={call.id}>
      <header className="cd-call-header"><div className="cd-call-heading"><span className="cd-call-icon"><Phone size={17} aria-hidden="true" /></span><div><h4>{call.leadNo}</h4><p>{call.fullName} · {date(call.createdAt, true)}</p></div></div><div className="cd-actions"><span className="cd-badge muted">Priority {call.priority}</span><span className="cd-badge pending">{call.status.replace(/_/g, " ")}</span></div></header>
      <dl className="cd-call-summary">
        <div><dt>Phone</dt><dd>{call.phone ? <a href={`tel:${call.phone}`}>{call.phone}</a> : "Not recorded"}</dd></div>
        <div><dt>Purpose</dt><dd>{call.purpose || "Not recorded"}</dd></div>
        <div><dt>Assigned officer</dt><dd>{call.assignedTo?.name || "Unassigned"}{call.assignedTo?.phone && <small>{call.assignedTo.phone}</small>}</dd></div>
        <div><dt>Destination & work</dt><dd>{[call.country, call.workCategory].filter(Boolean).join(" · ") || "Not recorded"}</dd></div>
        <div><dt>Source</dt><dd>{call.source || "Not recorded"}</dd></div>
        <div><dt>Other phone numbers</dt><dd>{call.alternatePhones?.filter(Boolean).join(", ") || "None recorded"}</dd></div>
      </dl>
      {notes.length > 0 && <details className="cd-call-notes"><summary>Lead details &amp; notes <span>{notes.length} details</span></summary><dl className="cd-call-note-fields">{notes.map((note, index) => <div key={index}><dt>{note.label}</dt><dd>{date(note.value, true)}</dd></div>)}</dl></details>}
      <div className="cd-call-tables">
        <section><h5><CalendarClock size={15} aria-hidden="true" />Follow-ups <span>{call.followUps?.length || 0}</span></h5>
          {call.followUps?.length ? <DossierTablePager rows={call.followUps} label={`${call.leadNo} follow-ups`}>{pageRows => <div className="cd-table-scroll" role="region" aria-label={`${call.leadNo} follow-ups`} tabIndex={0}><table className="cd-table"><thead><tr><th>Due date &amp; time</th><th>Purpose / note</th><th>Status</th></tr></thead><tbody>{pageRows.map(item => <tr key={item.id}><td>{date(item.dueAt, true)}</td><td>{item.purpose}{item.note && <small className="cd-call-table-note">{item.note}</small>}</td><td><span className="cd-badge muted">{item.status}</span></td></tr>)}</tbody></table></div>}</DossierTablePager> : <p className="cd-call-empty">No follow-ups scheduled.</p>}
        </section>
        <section><h5><Phone size={15} aria-hidden="true" />Call history <span>{call.callRecords?.length || 0}</span></h5>
          {call.callRecords?.length ? <DossierTablePager rows={call.callRecords} label={`${call.leadNo} calls`}>{pageRows => <div className="cd-table-scroll" role="region" aria-label={`${call.leadNo} call history`} tabIndex={0}><table className="cd-table"><thead><tr><th>Date &amp; time</th><th>Outcome / note</th><th>Duration</th></tr></thead><tbody>{pageRows.map(item => <tr key={item.id}><td>{date(item.startedAt, true)}</td><td>{item.outcome}{item.note && <small className="cd-call-table-note">{item.note}</small>}</td><td>{item.durationSec == null ? "—" : `${Math.floor(item.durationSec / 60)}m ${item.durationSec % 60}s`}</td></tr>)}</tbody></table></div>}</DossierTablePager> : <p className="cd-call-empty">No calls recorded.</p>}
        </section>
      </div>
    </article>;
  }) : <Empty>No calls or follow-ups recorded.</Empty>}</div>;
}

function processingStageStatus({ stage, records, done }: ReturnType<typeof dossierWorkflowGroups>[number]) {
  return stage.hasUpload && !stage.verified ? "Document uploaded" : done ? "Completed" : stage.current ? "In progress" : records.length ? "Pending" : "Not started";
}

export function ProcessingRecordsTable({ groups, docs, onOpenStage, onViewDocument, paymentSummary, onPayments }: {
  groups: ReturnType<typeof dossierWorkflowGroups>; docs: DossierDocument[];
  onOpenStage: Props["onOpenStage"]; onViewDocument: Props["onViewDocument"];
  paymentSummary?: string; onPayments?: () => void;
}) {
  const [expanded, setExpanded] = useState<string[]>([]);
  return <DossierTablePager rows={groups} label="Processing records" searchText={group => dossierSearchText([group, processingStageStatus(group), docs.filter(doc => (group.stage.documentIds || group.records.flatMap(record => record.documentIds)).includes(doc.id || ""))])}>
    {pageGroups => <div className="cd-table-scroll" role="region" aria-label="Processing records by workflow stage" tabIndex={0}>
    <table className="cd-table cd-processing-table"><caption className="sr-only">Processing records in recruitment workflow order</caption>
      <thead><tr>{["Step", "Stage", "Status", "Records", "Last updated", "Documents", "Actions"].map(label => <th scope="col" key={label}>{label}</th>)}</tr></thead>
      <tbody>{pageGroups.map(({ stage, step, records: attempts, current, done }) => {
        const key = `${stage.code}:${step}`;
        const open = expanded.includes(key);
        const stageFiles = docs.filter(doc => doc.latest && (stage.documentIds || attempts.flatMap(record => record.documentIds)).includes(doc.id || ""));
        const status = processingStageStatus({ stage, records: attempts, done, step, current });
        const latest = current || attempts[0];
        return <Fragment key={key}>
          <tr className={stage.current ? "cd-processing-current" : undefined}>
            <td><span className={`cd-step ${done ? "done" : ""}`}>{step}</span></td>
            <th scope="row"><b>{stage.label}</b>{stage.current && <small className="cd-processing-meta">Current stage</small>}</th>
            <td><span className={`cd-badge ${done ? "" : stage.current || attempts.length ? "pending" : "muted"}`}>{status}</span>{current && <small className="cd-processing-meta">{recordStatus(current)}</small>}</td>
            <td>{attempts.length}</td>
            <td>{latest ? date(latest.updatedAt, true) : "—"}{latest && <small className="cd-processing-meta">{latest.actorName}</small>}</td>
            <td>{stageFiles.length ? <div className="cd-processing-docs">{stageFiles.map(doc => <div key={doc.key}><span title={doc.name}>{doc.name}</span><div className="cd-actions"><button type="button" data-action-ui="secondary" data-action-size="compact" aria-label={`View ${doc.name}`} onClick={() => onViewDocument(doc)}><Eye size={13} />View</button><a data-action-ui="secondary" data-action-size="compact" aria-label={`Download ${doc.name}`} href={dossierDownloadUrl(doc.url)} download={doc.name}><Download size={13} />Download</a></div></div>)}</div> : <span className="cd-processing-meta">No files</span>}</td>
            <td><div className="cd-processing-actions"><button type="button" data-action-ui="secondary" data-action-size="compact" disabled={!attempts.length && !(stage.code === "PAYMENT" && paymentSummary)} aria-expanded={open} aria-controls={`processing-details-${step}`} onClick={() => setExpanded(open ? expanded.filter(id => id !== key) : [...expanded, key])}>{open ? "Hide details" : "Details"}</button><button type="button" data-action-ui="secondary" data-action-size="compact" onClick={() => onOpenStage(stage.id)}>Open stage<ArrowRight size={13} /></button></div></td>
          </tr>
          {open && <tr id={`processing-details-${step}`} className="cd-processing-details"><td colSpan={7}>
            <div className="cd-records">{attempts.map(record => <details key={record.id} open={record.isCurrent}><summary><div><b>{record.isCurrent ? "Current record" : "Previous record"}</b><small>{date(record.updatedAt, true)} · {record.actorName}</small></div><span className={`cd-badge ${recordCompleted(record) ? "" : /unfit|failed|reject|cancel/i.test(recordStatus(record)) ? "negative" : "pending"}`}>{recordStatus(record)}</span></summary><Details data={dossierStageData(record.data, stage.fields)} /></details>)}</div>
            {stage.code === "PAYMENT" && paymentSummary && <div className="cd-workflow-payment"><p>{paymentSummary}</p><button type="button" data-action-ui="secondary" data-action-size="compact" onClick={onPayments}>View payments</button></div>}
          </td></tr>}
        </Fragment>;
      })}</tbody>
    </table>{!pageGroups.length && <Empty>No matching workflow stages.</Empty>}
  </div>}</DossierTablePager>;
}

export function CandidateCompleteDossier({ file, history, stages, packageCost, paid, due, onOpenStage, onViewDocument, onReceipt }: Props) {
  const [tab, setTab] = useState("overview");
  const [category, setCategory] = useState("");
  const [versions, setVersions] = useState(false);
  const [stageFilter, setStageFilter] = useState("");
  const records = (history?.records || []).filter(record => !record.trashedAt);
  const docs = useMemo(() => {
    const noteFiles = (file.workflowEvents || []).filter(event => event.stage === "CANDIDATE_NOTE" && typeof event.data?.fileData === "string" && /^(data:|\/api\/)/.test(event.data.fileData)).map(event => ({ id: `note:${event.id}`, type: "office_note_attachment", fileName: String(event.data?.fileName || event.data?.title || "Note attachment"), url: String(event.data?.fileData), createdAt: event.createdAt }));
    return collectDossierDocuments(history?.documents || [], [...(file.documents || []), ...noteFiles], file.attachedFiles);
  }, [history?.documents, file.documents, file.attachedFiles, file.workflowEvents]);
  const currentDocs = docs.filter(doc => doc.latest);
  const workflowGroups = dossierWorkflowGroups(stages, records);
  const otherRecords = records.filter(record => !stages.some(stage => stage.code === record.stageKey));
  const candidate = file.candidate;
  const office = typeof candidate.office === "string" ? candidate.office : candidate.office?.name || file.office?.name;
  const categories = [...new Set(docs.map(doc => doc.category))].sort();
  const shownDocs = docs.filter(doc => (versions || doc.latest) && (!category || doc.category === category));
  const passport = readableRecordData({ ...(file.passport || {}) });
  const profile = {
    "Full name": candidate.fullName, "Candidate number": candidate.candidateNo, "Registration number": candidate.registrationNo,
    "Passport number": candidate.passportNo || file.passport?.passportNumber, "National ID": candidate.nationalId || passport.nid,
    "Primary phone": candidate.phone, "Other phone numbers": candidate.phones?.filter(phone => phone.phone !== candidate.phone).map(phone => phone.phone).join(", "),
    Email: candidate.email, "Date of birth": candidate.dob || passport.dob, Gender: candidate.gender || passport.gender, "Marital status": candidate.maritalStatus,
    "Home district": candidate.district, Address: candidate.address || passport.address, Nationality: passport.nationality,
    "Given name": passport.givenName, Surname: passport.surname, "Place of birth": passport.placeOfBirth, "Father’s name": passport.fatherName, "Mother’s name": passport.motherName,
  };
  const assignment = { "File number": file.fileNo, Destination: file.country, "Work category": file.profession || candidate.profession,
    Company: file.company || file.companyRecord?.name, Demand: file.demand || file.demandRecord?.title, Agent: file.agentRecord?.name || file.agent || candidate.agentName,
    "Agent phone": file.agentRecord?.phone, Office: office, "Assigned officer": file.assignedTo?.name,
    "Current stage": file.currentStage, "File status": file.status, "Opened on": file.openedAt, Deadline: file.deadline };
  const documentTable = (rows: DossierDocument[]) => <DossierTablePager key={`${category}:${versions}`} rows={rows} label="Candidate documents">{pageRows => <div className="cd-table-scroll" role="region" aria-label="Candidate documents" tabIndex={0}><table className="cd-table"><thead><tr><th>File name</th><th>Document type</th><th>Uploaded</th><th>Version</th><th>Actions</th></tr></thead><tbody>{pageRows.map(doc => <tr key={doc.key}><td><div className="cd-file-name"><FileText size={17} aria-hidden="true" /><span>{doc.name}</span></div></td><td>{title(doc.category)}</td><td>{date(doc.uploadedAt)}</td><td><span className={`cd-badge ${doc.latest ? "" : "muted"}`}>{doc.version ? `v${doc.version} · ` : ""}{doc.latest ? "Latest" : "Previous"}</span></td><td><div className="cd-actions"><button type="button" data-action-ui="secondary" data-action-size="compact" onClick={() => onViewDocument(doc)}><Eye size={14} />View</button><a data-action-ui="secondary" data-action-size="compact" href={dossierDownloadUrl(doc.url)} download={doc.name}><Download size={14} />Download</a></div></td></tr>)}</tbody></table>{!pageRows.length && <Empty>No documents found.</Empty>}</div>}</DossierTablePager>;
  return <div className="candidate-dossier">
    <nav className="cd-tabs" aria-label="Candidate dossier sections">{([
      ["overview", "Overview", LayoutDashboard], ["profile", "Personal profile", UserRound], ["processing", "Processing records", ListChecks],
      ["payments", "Payments", CreditCard], ["documents", "Documents", FolderOpen], ["activity", "Background & activity", History],
    ] as const).map(([id, label, Icon]) => <button key={id} type="button" aria-current={tab === id ? "page" : undefined} onClick={() => setTab(id)}><Icon size={16} aria-hidden="true" /><span>{label}</span></button>)}</nav>
    {tab === "overview" && <>
      <div className="cd-overview-grid">
        <Panel title="Contact details"><Details data={{ Phone: candidate.phone, "Other phone numbers": candidate.phones?.filter(phone => phone.phone !== candidate.phone).map(phone => phone.phone).join(", "), Email: candidate.email || "Not recorded", Address: candidate.address || candidate.district || "Not recorded" }} /></Panel>
        <Panel title="Application details"><Details data={{ "Registration number": candidate.registrationNo !== candidate.candidateNo ? candidate.registrationNo : undefined, Demand: file.demand || file.demandRecord?.title || "Not recorded", Source: candidate.source || "Not recorded", "Opened on": file.openedAt || "Not recorded", Deadline: file.deadline || "Not recorded" }} /></Panel>
      </div>
      <Panel title="Recent documents" subtitle="Your latest uploaded files" action={<button type="button" data-action-ui="secondary" data-action-size="compact" onClick={() => setTab("documents")}>View all documents<ArrowRight size={14} /></button>}>{documentTable(currentDocs.slice(0, 5))}</Panel>
    </>}
    {tab === "profile" && <><Panel title="Personal information"><Details data={profile} /></Panel><Panel title="Recruitment assignment"><Details data={assignment} /></Panel></>}
    {tab === "processing" && <Panel title="Processing records" subtitle={`${file.country} · Stages follow the same order and progress as Recruitment Workflow Progress`} action={<select aria-label="Filter processing stage" value={stages.some(stage => stage.code === stageFilter) ? stageFilter : ""} onChange={event => setStageFilter(event.target.value)}><option value="">All workflow stages</option>{stages.map((stage, index) => <option key={`${stage.code}:${index}`} value={stage.code}>{index + 1}. {stage.label}</option>)}</select>}>
      <ProcessingRecordsTable key={stageFilter}
        groups={workflowGroups.filter(group => !stages.some(stage => stage.code === stageFilter) || group.stage.code === stageFilter)}
        docs={docs} onOpenStage={onOpenStage} onViewDocument={onViewDocument}
        paymentSummary={file.payments?.length ? `${file.payments.length} payment transactions · ${money(paid)} received · ${money(due)} remaining` : undefined}
        onPayments={() => setTab("payments")}
      />
      {!!otherRecords.length && <details className="cd-other-workflow"><summary>Records from previous workflow setups ({otherRecords.length})</summary><p>These saved records are outside the current country workflow.</p><div className="cd-records">{otherRecords.map(record => <details key={record.id}><summary><div><b>{record.stageName}</b><small>{date(record.updatedAt, true)}</small></div><span className="cd-badge muted">{recordStatus(record)}</span></summary><Details data={record.data} /></details>)}</div></details>}
    </Panel>}
    {tab === "documents" && <Panel title="All candidate documents" subtitle="Download individual files here. Previous versions are available below."><div className="cd-document-filters"><select aria-label="Filter document type" value={category} onChange={event => setCategory(event.target.value)}><option value="">All document types</option>{categories.map(type => <option key={type} value={type}>{title(type)}</option>)}</select><label className="cd-version-toggle"><input type="checkbox" checked={versions} onChange={event => setVersions(event.target.checked)} />Include previous versions</label></div>{documentTable(shownDocs)}</Panel>}
    {tab === "payments" && <Panel title="Payment history" subtitle={`Package ${money(packageCost)} · Received ${money(paid)} · Remaining ${money(due)}`} action={<button type="button" data-action-ui="secondary" data-action-size="compact" disabled={!file.payments?.length} onClick={() => onReceipt()}>Master receipt</button>}><DossierTablePager rows={file.payments || []} label="Payments">{pageRows => <div className="cd-table-scroll"><table className="cd-table"><thead><tr><th>Date</th><th>Payment</th><th>Amount</th><th>Method</th><th>Reference</th><th>Status</th><th>Receipt</th></tr></thead><tbody>{pageRows.map(payment => <tr key={payment.id}><td>{date(payment.collectedAt || payment.createdAt, true)}</td><td>{payment.type}</td><td>{payment.currency && payment.currency !== "BDT" ? `${payment.currency} ${payment.amount.toLocaleString()}` : money(payment.amount)}{payment.refunds?.map(refund => <small key={refund.id} className="cd-refund">Refund: {money(refund.amount)} · {refund.status}</small>)}</td><td>{payment.method || "—"}</td><td>{payment.referenceNo || payment.reference || "—"}</td><td>{payment.status}</td><td><button type="button" data-action-ui="secondary" data-action-size="compact" onClick={() => onReceipt(payment)}>Receipt</button></td></tr>)}</tbody></table>{!pageRows.length && <Empty>No payments found.</Empty>}</div>}</DossierTablePager></Panel>}
    {tab === "activity" && <>
      <Panel title="Education & work experience"><div className="cd-background"><div><h4>Education</h4>{candidate.educations?.length ? candidate.educations.map(item => <Details key={item.id} data={{ ...item }} />) : candidate.education ? <p>{candidate.education}</p> : <Empty>No education recorded.</Empty>}</div><div><h4>Work experience</h4>{candidate.experiences?.length ? candidate.experiences.map(item => <Details key={item.id} data={{ ...item }} />) : candidate.experience ? <p>{candidate.experience}</p> : <Empty>No work experience recorded.</Empty>}</div></div></Panel>
      <Panel title="Calls & follow-ups" subtitle="Lead contacts, scheduled follow-ups and call outcomes"><CandidateCallHistory calls={candidate.calls} /></Panel>
      {([{ heading: "Hold & return history", rows: file.holds }, { heading: "Status changes", rows: file.statusHistory }, { heading: "Transfer history", rows: file.transferHistory }, { heading: "Embassy submissions", rows: file.embassyBatchItems }, { heading: "Office notes", rows: file.workflowEvents?.filter(event => event.stage === "CANDIDATE_NOTE").map(event => ({ ...event.data, completedBy: event.completedBy, createdAt: event.createdAt })) }] as { heading: string; rows?: object[] }[]).map(group => <Panel key={group.heading} title={group.heading}>{group.rows?.length ? group.rows.map((row, index) => <div className="cd-activity-item" key={index}><Details data={row as Record<string, unknown>} /></div>) : <Empty>No records yet.</Empty>}</Panel>)}
    </>}
  </div>;
}
