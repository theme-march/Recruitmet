import { workflowDocumentCategories } from "./workflow-document-category.ts";
import { documentTrashedAt, isStageRecord, RECORD_STAGE, type StageRecord } from "./workflow-history.ts";
export type DocumentRequirement = { id: string; label: string; type: string; required: boolean; dueStageCode: string; workCategories: string[]; trackExpiry: boolean };
export type CollectionStage = { code: string; name: string; active: boolean; sortOrder: number; description?: string | null; isCustom?: boolean };
export type CollectionState = "OPTIONAL" | "NOT_DUE" | "MISSING" | "UPLOADED" | "VERIFIED" | "EXPIRING_SOON" | "EXPIRED" | "REJECTED" | "NOT_APPLICABLE";
export const collectionStateLabels: Record<CollectionState, string> = { OPTIONAL: "Optional · not uploaded", NOT_DUE: "Not due yet", MISSING: "Missing", UPLOADED: "Pending verification", VERIFIED: "Verified", EXPIRING_SOON: "Expiring soon", EXPIRED: "Expired", REJECTED: "Rejected", NOT_APPLICABLE: "Not applicable" };
export type CollectionItem = DocumentRequirement & { key: string; stageCode: string; stageName: string; dueStageName: string; state: CollectionState; due: boolean; documents: { id: string; name: string; url: string; status: string }[]; expiry?: string };
export function parseRequirementMetadata(raw?: string | null): { documents?: DocumentRequirement[] } {
  try { let parsed = JSON.parse(raw || "{}"); for (let i = 0; i < 2 && typeof parsed === "string"; i++) parsed = JSON.parse(parsed);
    if (!Array.isArray(parsed?.documents)) return {};
    return { documents: parsed.documents.filter((doc: any) => doc && typeof doc.id === "string" && typeof doc.label === "string" && typeof doc.type === "string").map((doc: any) => ({ id: doc.id, label: doc.label, type: doc.type, required: doc.required !== false, dueStageCode: String(doc.dueStageCode || ""), workCategories: Array.isArray(doc.workCategories) ? doc.workCategories.filter((v: unknown) => typeof v === "string") : [], trackExpiry: !!doc.trackExpiry })) };
  } catch { return {}; }
}
export function defaultDocumentRequirements(code: string, name: string, custom = false): DocumentRequirement[] {
  const definitions: Record<string, [string, string, boolean, boolean]> = {
    PASSPORT: ["Passport", "passport", true, true], MEDICAL: ["Medical report", "medical", true, true], FIT_CARD: ["Fit certificate", "fit_card", true, true], PCC: ["Police clearance", "pcc", true, true], TAKAMUL: ["Skill certificate", "takamul", true, true], MOFA: ["MOFA document", "mofa", true, true], LABOR_APPROVAL: ["Labor approval", "approval", true, true], VISA_STAMPING: ["Visa copy", "visa", true, true], MANPOWER: ["BMET clearance", "manpower", true, true], FLIGHT: ["Flight ticket", "flight", true, false], PAYMENT: ["Payment receipt", "payment", false, false],
  };
  const spec = definitions[code] || (custom ? [name, `custom_${code}_scan`, true, false] as const : undefined);
  return spec ? [{ id: "primary", label: spec[0], type: spec[1], required: spec[2], trackExpiry: spec[3], dueStageCode: code, workCategories: [] }] : [];
}
const canon = (value: string) => value.trim().toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
type SourceDoc = { id: string; type: string; status: string; fileName?: string | null; url?: string | null; expiryDate?: Date | string | null; history: { action: string; createdAt: Date | string }[]; versions: { id: string }[] };
export function buildDocumentChecklist(input: { stages: CollectionStage[]; currentStage: string; profession: string; documents: SourceDoc[]; events: { stage: string; data: unknown }[]; legacyExpiry?: Record<string, unknown>; now?: Date }): CollectionItem[] {
  const stages = input.stages.filter(stage => stage.active).sort((a, b) => a.sortOrder - b.sortOrder);
  const aliases: Record<string, string> = { "passport entry": "PASSPORT", "medical": "MEDICAL", "fit card": "FIT_CARD", "police clearance": "PCC", "payment": "PAYMENT", "first payment": "PAYMENT", "second payment": "PAYMENT", "takamul": "TAKAMUL", "mofa": "MOFA", "approval application": "LABOR_APPROVAL", "e visa stamping": "VISA_STAMPING", "manpower": "MANPOWER", "flight": "FLIGHT" };
  const currentIndex = stages.findIndex(stage => stage.code === input.currentStage || stage.code === aliases[canon(input.currentStage)] || canon(stage.name) === canon(input.currentStage));
  const records = input.events.filter(event => event.stage === RECORD_STAGE && isStageRecord(event.data)).map(event => event.data as StageRecord).filter(record => !record.trashedAt && record.isCurrent);
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka", year: "numeric", month: "2-digit", day: "2-digit" }).format(input.now || new Date());
  return stages.flatMap((stage, index) => {
    const requirements = parseRequirementMetadata(stage.description).documents ?? defaultDocumentRequirements(stage.code, stage.name, stage.isCustom);
    return requirements.map(requirement => {
      const applicable = !requirement.workCategories.length || requirement.workCategories.some(category => canon(category) === canon(input.profession));
      const dueIndex = stages.findIndex(item => item.code === (requirement.dueStageCode || stage.code));
      // An unknown current stage cannot safely defer already-required paperwork.
      const due = currentIndex < 0 || currentIndex >= (dueIndex < 0 ? index : dueIndex);
      const record = records.find(record => record.stageKey === stage.code);
      const documents = input.documents.filter(doc => !documentTrashedAt(doc.history) && doc.status !== "REPLACED" && (
        canon(doc.type) === canon(requirement.type) || canon(doc.type) === canon(requirement.label) ||
        (!requirement.type.startsWith("custom_") && workflowDocumentCategories(doc.type).includes(requirement.type)) ||
        (requirements.length === 1 && !!record?.documentIds.includes(doc.id))
      ));
      const best = documents.find(document => document.url || document.versions.length > 0);
      const rawExpiry = requirement.trackExpiry ? best?.expiryDate || record?.data.expiryDate || input.legacyExpiry?.[stage.code] : undefined;
      const parsedExpiry = rawExpiry ? new Date(String(rawExpiry)) : undefined;
      const expiry = parsedExpiry && !Number.isNaN(parsedExpiry.getTime()) ? parsedExpiry.toISOString().slice(0, 10) : undefined;
      const days = expiry ? Math.round((Date.parse(expiry) - Date.parse(today)) / 86400000) : undefined;
      let state: CollectionState = !applicable ? "NOT_APPLICABLE" : !best ? (!requirement.required ? "OPTIONAL" : due ? "MISSING" : "NOT_DUE") : best.status === "REJECTED" ? "REJECTED" : best.status === "EXPIRED" || (days != null && days < 0) ? "EXPIRED" : days != null && days <= 30 ? "EXPIRING_SOON" : best.status === "VERIFIED" ? "VERIFIED" : "UPLOADED";
      return { ...requirement, key: `${stage.code}:${requirement.id}`, stageCode: stage.code, stageName: stage.name, dueStageName: stages[dueIndex]?.name || stage.name, due, state, expiry, documents: documents.map(doc => ({ id: doc.id, name: doc.fileName || requirement.label, url: doc.versions[0] ? `/api/documents/versions/${doc.versions[0].id}/download?inline=1` : doc.url || "", status: doc.status })) };
    });
  });
}
export function checklistSummary(items: CollectionItem[]) {
  const required = items.filter(item => item.required && item.state !== "NOT_APPLICABLE");
  const missing = required.filter(item => item.state === "MISSING").length;
  const pending = items.filter(item => item.state === "UPLOADED" || (item.state === "EXPIRING_SOON" && !item.documents.some(doc => doc.status === "VERIFIED"))).length;
  const expired = items.filter(item => item.state === "EXPIRED").length;
  const expiring = items.filter(item => item.state === "EXPIRING_SOON").length;
  const verified = required.filter(item => item.state === "VERIFIED" || (item.state === "EXPIRING_SOON" && item.documents.some(doc => doc.status === "VERIFIED"))).length;
  return { required: required.length, verified, missing, pending, expired, expiring, ready: required.length > 0 && verified === required.length };
}
