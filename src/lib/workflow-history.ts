export const RECORD_STAGE = "__STAGE_RECORD__";
export const REVISION_STAGE = "__STAGE_RECORD_REVISION__";
export const MANAGED_STAGE = "__STAGE_RECORD_MANAGED__";
export type StageRecord = {
  id: string; stageKey: string; stageName: string; saveAction: string;
  data: Record<string, unknown>; documentIds: string[];
  isCurrent: boolean; trashedAt: string | null; trashedDocumentIds?: string[];
  createdAt: string; updatedAt: string; revision: number; actorName: string;
};
export type StageRevision = { recordId: string; action: string; at: string; actorName: string; snapshot?: StageRecord };
export type StageDocument = { documentNo?: string; issueDate?: string; expiryDate?: string; id: string; type: string; fileName: string; url: string; createdAt: string; trashedAt: string | null; versions?: { version: number; mimeType?: string; fileName?: string; url: string; createdAt: string }[] };
export type WorkflowHistory = { records: StageRecord[]; revisions: StageRevision[]; managedStages: string[]; documents: StageDocument[] };

export const saveStageKeys: Record<string, string> = {
  "update-passport": "PASSPORT", "update-medical": "MEDICAL", "update-fit-card": "FIT_CARD", "update-police": "PCC",
  "update-takamul": "TAKAMUL", "update-mofa": "MOFA", "update-visa": "VISA_STAMPING",
  "update-evisa": "VISA_STAMPING", "update-approval": "LABOR_APPROVAL", "update-labor-approval": "LABOR_APPROVAL",
  "update-manpower": "MANPOWER", "book-flight": "FLIGHT", "update-flight": "FLIGHT",
};
export const stageLabels: Record<string, string> = {
  PAYMENT: "Payment", PASSPORT: "Passport Entry", MEDICAL: "Medical", FIT_CARD: "Fit Card", PCC: "Police Clearance", TAKAMUL: "Takamul",
  MOFA: "Mofa", LABOR_APPROVAL: "Approval Application", VISA_STAMPING: "E-Visa Stamping", MANPOWER: "Manpower", FLIGHT: "Flight",
};
export function stageKeyFor(action: string, data: Record<string, unknown>): string | undefined {
  return action === "update-custom-stage" ? String(data.stageCode || "").trim() || undefined : saveStageKeys[action];
}
export function isStageRecord(value: unknown): value is StageRecord {
  const r = value as StageRecord | null;
  return !!r && typeof r.id === "string" && typeof r.stageKey === "string" && !!r.data && Array.isArray(r.documentIds);
}
export function recordStatus(record: StageRecord): string {
  const d = record.data;
  return String(d.reportStatus || d.result || d.approvalStatus || d.visaStatus || d.verificationStatus || d.status || (record.stageKey === "FLIGHT" ? "Confirmed" : "Pending"));
}
export function recordCompleted(record: StageRecord | undefined): boolean {
  if (!record || record.trashedAt) return false;
  const status = recordStatus(record).toLowerCase().replace(/_/g, " ");
  if (/unfit|not fit|incomplete|unverified|not verified|failed|reject|hold|pending|progress|repeat|process|cancel|expired|waiting|submitted/.test(status) || /^(no|none|n a|na)$/.test(status.trim())) return false;
  const expiry = record.data.expiryDate;
  // Documents stay valid through the end of the expiry day in Dhaka time (UTC+6).
  if (typeof expiry === "string" && expiry && /^\d{4}-\d{2}-\d{2}/.test(expiry) && new Date(`${expiry.slice(0, 10)}T23:59:59+06:00`).getTime() < Date.now()) return false;
  return /\b(fit|pass|approv|verif|complet|done|stamp|issued|confirm|book|present|available|travel)/.test(status);
}
export function canReplaceCurrent(records: StageRecord[], target: StageRecord, replacementId?: string): StageRecord | undefined {
  if (!replacementId) return;
  const replacement = records.find(r => r.id === replacementId && r.id !== target.id && r.stageKey === target.stageKey && !r.trashedAt);
  if (!replacement) throw new Error("Choose an active replacement record from the same stage.");
  return replacement;
}
export function recordDocuments(record: StageRecord, documents: StageDocument[]): StageDocument[] {
  return documents.filter(d => record.documentIds.includes(d.id));
}
export function documentTrashedAt(history: { action: string; createdAt: Date | string }[]): string | null {
  const latest = history.filter(h => h.action === "TRASH" || h.action === "RESTORE").sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())[0];
  return latest?.action === "TRASH" ? new Date(latest.createdAt).toISOString() : null;
}
