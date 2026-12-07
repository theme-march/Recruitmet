import "server-only";
import type { Prisma } from "@prisma/client";
import { RECORD_STAGE, REVISION_STAGE, MANAGED_STAGE, stageLabels, isStageRecord, documentTrashedAt, type StageRecord, type StageRevision, type WorkflowHistory } from "@/lib/workflow-history";
import { workflowDocumentCategories } from "@/lib/workflow-document-category";

type DB = Prisma.TransactionClient;
const json = (value: unknown): Record<string, any> => JSON.parse(JSON.stringify(value || {}));
const iso = (value: unknown) => value ? new Date(String(value)).toISOString() : new Date().toISOString();
const categoryStage: Record<string, string> = { passport: "PASSPORT", passport_back: "PASSPORT", medical: "MEDICAL", fit_card: "FIT_CARD", police: "PCC", takamul: "TAKAMUL", mofa: "MOFA", visa: "VISA_STAMPING", evisa: "VISA_STAMPING", approval: "LABOR_APPROVAL", manpower: "MANPOWER", flight: "FLIGHT", payment: "PAYMENT" };
export async function readWorkflowHistory(db: DB, fileId: string): Promise<WorkflowHistory> {
  const [file, documents] = await Promise.all([
    db.processingFile.findUniqueOrThrow({ where: { id: fileId }, include: {
      passport: true, medical: { orderBy: { createdAt: "desc" } }, police: { orderBy: { createdAt: "desc" } }, takamul: { orderBy: { createdAt: "desc" } },
      mofa: { orderBy: { createdAt: "desc" } }, visas: { orderBy: { createdAt: "desc" } }, manpower: { orderBy: { createdAt: "desc" } },
      biometrics: { orderBy: { createdAt: "desc" } }, flights: { include: { flight: true } }, workflowEvents: { orderBy: [{ createdAt: "desc" }, { id: "desc" }] },
    } }),
    db.document.findMany({ where: { fileId }, orderBy: { createdAt: "desc" }, include: { history: { where: { action: { in: ["TRASH", "RESTORE"] } }, orderBy: { createdAt: "desc" }, take: 1 }, versions: { orderBy: { version: "desc" }, include: { storedObject: { select: { originalName: true, mimeType: true } } } } } }),
  ]);
  const managedStages = file.workflowEvents.filter(e => e.stage === MANAGED_STAGE).map(e => String(json(e.data).stageKey));
  const records = file.workflowEvents.filter(e => e.stage === RECORD_STAGE && isStageRecord(e.data)).map(e => e.data as unknown as StageRecord);
  const revisions = file.workflowEvents.filter(e => e.stage === REVISION_STAGE).map(e => e.data as unknown as StageRevision);
  const docs = documents.map(d => ({ id: d.id, type: d.type, fileName: d.fileName || d.type, documentNo: d.documentNo, issueDate: d.issueDate?.toISOString(), expiryDate: d.expiryDate?.toISOString(), createdAt: d.createdAt.toISOString(), trashedAt: documentTrashedAt(d.history),
    url: d.versions[0] ? `/api/documents/versions/${d.versions[0].id}/download?inline=1` : d.url || "",
    versions: d.versions.map(v => ({ version: v.version, fileName: v.storedObject.originalName, mimeType: v.storedObject.mimeType, createdAt: v.createdAt.toISOString(), url: `/api/documents/versions/${v.id}/download?inline=1` })),
  }));
  const add = (stageKey: string, stageName: string, action: string, source: any, data: Record<string, unknown>) => {
    if (managedStages.includes(stageKey)) return;
    const previous = records.some(r => r.stageKey === stageKey);
    const sourceModels: Record<string, string> = { PASSPORT: "passportProcess", MEDICAL: "medicalProcess", FIT_CARD: "workflowEvent", PCC: "policeClearance", TAKAMUL: "takamulProcess", MOFA: "mofaProcess", VISA_STAMPING: "visaProcess", MANPOWER: "manpowerProcess", LABOR_APPROVAL: "workflowEvent" };
    const payload = { ...data, ...(stageKey === "FLIGHT" ? { __flightId: source.id } : { __sources: [{ model: action === "update-custom-stage" ? (file.biometrics.some(b => b.id === source.id) ? "biometricProcess" : "workflowEvent") : sourceModels[stageKey], id: source.id }] }) };
    records.push({ id: `legacy:${stageKey}:${source.id}`, stageKey, stageName, saveAction: action, data: json(payload),
      documentIds: previous ? [] : docs.filter(d => workflowDocumentCategories(d.type).some(cat => categoryStage[cat] === stageKey) || (d.type.startsWith(`custom_${stageKey}_`))).map(d => d.id),
      isCurrent: !previous, trashedAt: null, createdAt: iso(source.createdAt), updatedAt: iso(source.updatedAt || source.createdAt), revision: 1, actorName: source.completedBy || "Existing record",
    });
  };
  if (file.passport) {
    const p = file.passport; let meta = {}; try { meta = JSON.parse(p.remarks || "{}"); } catch {}
    add("PASSPORT", "Passport Entry", "update-passport", p, { ...json(p), ...meta, passportNumber: p.passportNumber });
  }
  for (const m of file.medical) add("MEDICAL", "Medical", "update-medical", m, { ...json(m), ...json(m.metadata), centerName: m.center, result: /^unfit$/i.test(m.result) ? "UNFIT" : /^fit$/i.test(m.result) ? "FIT" : "IN_PROGRESS" });
  for (const p of file.police) add("PCC", "Police Clearance", "update-police", p, json(p));
  for (const t of file.takamul) add("TAKAMUL", "Takamul", "update-takamul", t, json(t));
  for (const m of file.mofa) add("MOFA", "Mofa", "update-mofa", m, { ...json(m), ...json(m.metadata), visaNumber: file.visas[0]?.visaNumber, issueDate: file.visas[0]?.issueDate?.toISOString(), expiryDate: file.visas[0]?.expiryDate?.toISOString() });
  for (const v of file.visas) add("VISA_STAMPING", "E-Visa Stamping", "update-evisa", v, { ...json(v), visaStatus: v.status });
  for (const m of file.manpower) add("MANPOWER", "Manpower", "update-manpower", m, json(m));
  for (const p of [...file.flights].sort((a, b) => b.flight.createdAt.getTime() - a.flight.createdAt.getTime())) add("FLIGHT", "Flight", "book-flight", p.flight, { airline: p.flight.airline, flightNumber: p.flight.flightNo, departureDate: p.flight.departureAt.toISOString(), arrivalDate: p.flight.arrivalAt?.toISOString(), departureAirport: p.flight.departureAirport, destination: p.flight.destination, ticketNumber: p.ticketNo, baggage: p.baggage, pnr: p.flight.pnr, status: p.flight.status === "Scheduled" ? "Confirmed" : p.flight.status });
  for (const e of file.workflowEvents.filter(e => ["LABOR_APPROVAL", "Approval Application", "Labor Approval"].includes(e.stage))) add("LABOR_APPROVAL", "Approval Application", "update-approval", e, { ...json(e.data), approvalStatus: e.status });
  const country = await db.country.findFirst({ where: { OR: [{ name: file.country }, { code: file.country }] }, include: { workflow: true } });
  const configured = country?.workflow || [];
  for (const stage of configured) {
    if (stageLabels[stage.code] && !stage.isCustom) continue;
    for (const b of file.biometrics) if (/bio/i.test(stage.code)) add(stage.code, stage.name, "update-custom-stage", b, { stageCode: stage.code, stageName: stage.name, verificationStatus: b.status, formData: json(b) });
    for (const e of file.workflowEvents.filter(e => e.stage === stage.code || e.stage === stage.name)) add(stage.code, stage.name, "update-custom-stage", e, { stageCode: stage.code, stageName: stage.name, verificationStatus: e.status, formData: json(e.data) });
  }
  return { records, revisions, managedStages, documents: docs };
}
