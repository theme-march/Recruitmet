import { recordStatus, type WorkflowHistory } from "../../lib/workflow-history.ts";
import { workflowDocumentCategories } from "../../lib/workflow-document-category.ts";

/** Current-record projection for existing dossier consumers; history stays independent. */
export function projectWorkflowHistory<T extends Record<string, any>>(source: T, history: WorkflowHistory): T & { stageHistory: WorkflowHistory } {
  const result: Record<string, any> = { ...source, stageHistory: history };
  const current = (key: string) => history.records.find(r => r.stageKey === key && r.isCurrent && !r.trashedAt);
  const arrayKeys: Record<string, string> = { MEDICAL: "medical", PCC: "police", TAKAMUL: "takamul", MOFA: "mofa", VISA_STAMPING: "visas", MANPOWER: "manpower" };
  for (const [key, property] of Object.entries(arrayKeys)) {
    if (!history.managedStages.includes(key)) continue;
    const r = current(key);
    result[property] = r ? [{ ...r.data, id: r.id, createdAt: r.createdAt, result: r.data.result, status: recordStatus(r),
      ...(key === "MEDICAL" ? { centerName: r.data.centerName || r.data.medicalCenter, center: r.data.centerName || r.data.medicalCenter, metadata: r.data } : {}),
    }] : [];
  }
  if (history.managedStages.includes("PASSPORT")) {
    const r = current("PASSPORT");
    const docs = history.documents.filter(d => r?.documentIds.includes(d.id) && !d.trashedAt);
    result.passport = r ? { ...r.data, id: r.id, passportNumber: r.data.passportNumber, scanUrl: docs.find(d => !/back/i.test(d.type))?.url || "", backScanUrl: docs.find(d => /back/i.test(d.type))?.url || "" } : null;
  }
  if (history.managedStages.includes("FLIGHT")) {
    const r = current("FLIGHT");
    result.flights = r ? [{ ticketNo: r.data.ticketNumber || r.data.pnr, baggage: r.data.baggage, flight: { ...r.data, flightNo: r.data.flightNumber, departureAt: r.data.departureDate, arrivalAt: r.data.arrivalDate, status: recordStatus(r) } }] : [];
  }
  result.workflowEvents = (source.workflowEvents || []).filter((e: { stage: string }) => !e.stage.startsWith("__STAGE_RECORD"));
  const trash = new Set(history.documents.filter(d => d.trashedAt).map(d => d.id));
  result.documents = (source.documents || []).filter((d: { id: string }) => !trash.has(d.id));
  const attached = Object.fromEntries(Object.entries(source.attachedFiles || {}).filter(([, d]) => !trash.has((d as any).documentId)));
  for (const stage of history.managedStages) {
    const categories: Record<string, string[]> = { PASSPORT: ["passport", "passport_back"], MEDICAL: ["medical"], FIT_CARD: ["fit_card", "medical"], PCC: ["police", "pcc"], TAKAMUL: ["takamul"], MOFA: ["mofa"], VISA_STAMPING: ["visa", "evisa"], MANPOWER: ["manpower"], LABOR_APPROVAL: ["approval", "offer_letter"], FLIGHT: ["flight"] };
    for (const key of categories[stage] || Object.keys(attached).filter(k => k.startsWith(`custom_${stage}_`))) delete attached[key];
    for (const doc of history.documents.filter(d => current(stage)?.documentIds.includes(d.id) && !d.trashedAt)) {
      const cats = workflowDocumentCategories(doc.type);
      for (const cat of cats) if (!attached[cat]) attached[cat] = { url: doc.url, fileName: doc.fileName, documentId: doc.id, size: "Attached" };
    }
  }
  result.attachedFiles = attached;
  return result as T & { stageHistory: WorkflowHistory };
}
