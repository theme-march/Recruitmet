import "server-only";
import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { AppError } from "@/lib/errors";
import { requireFilePermission, officeScope } from "@/lib/authorization";
import type { AwaitedSession } from "@/lib/types";
import { privateStorage } from "@/server/storage";
import { validateStageRecord } from "./validate";
import { readWorkflowHistory } from "./read";
import { syncMedicalValidity } from "./medical-validity";
import { RECORD_STAGE, REVISION_STAGE, MANAGED_STAGE, stageKeyFor, stageLabels, recordCompleted, canReplaceCurrent, type StageRecord, type StageRevision } from "@/lib/workflow-history";

type DB = Prisma.TransactionClient;
type Session = NonNullable<AwaitedSession>;
type FileInfo = { id: string; country: string; currentStage: string; status: string; assignedToId: string | null };
export const historyActions = new Set(["trash-stage-record", "restore-stage-record", "purge-stage-record", "set-current-stage-record", "trash-stage-document", "restore-stage-document", "purge-stage-document"]);
const json = (value: unknown) => JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
function fail(message: string, code = "INVALID_RECORD", status = 422): never { throw new AppError(code, message, status); }

export async function mutateWorkflowHistory(input: {
  file: FileInfo; body: Record<string, any>; session: Session;
  apply: (db: DB, body: Record<string, unknown>) => Promise<Response>;
}) {
  const { file, body, session, apply } = input;
  const action = String(body.action);
  const deleting = /^(trash|purge)-/.test(action);
  await requireFilePermission(session, file, deleting ? "delete" : "edit");
  const garbage: { id: string; objectKey: string }[] = [];
  const result = await prisma.$transaction(async db => {
    await db.$queryRaw`SELECT id FROM ProcessingFile WHERE id = ${file.id} FOR UPDATE`;
    const locked = await db.processingFile.findFirst({ where: { id: file.id, ...officeScope(session) } });
    if (!locked) fail("Candidate file is outside your data scope.", "NOT_FOUND", 404);
    await requireFilePermission(session, locked, deleting ? "delete" : "edit");
    if (locked.assignedToId !== file.assignedToId) fail("File assignment changed. Reload and try again.", "CONFLICT", 409);
    const history = await readWorkflowHistory(db, file.id);
    const records = history.records;
    const now = new Date().toISOString();
    const audit = async (recordId: string, verb: string, snapshot?: StageRecord) => {
      const revision: StageRevision = { recordId, action: verb, at: now, actorName: session.user.name, ...(snapshot ? { snapshot } : {}) };
      await db.workflowEvent.create({ data: { fileId: file.id, stage: REVISION_STAGE, status: verb, completedBy: session.user.name, data: json(revision) } });
      await db.auditLog.create({ data: { userId: session.userId, role: session.user.role.name, module: "Workflow History", recordId, action: verb, newValue: { fileId: file.id }, correlationId: randomUUID() } });
    };
    const persist = async (record: StageRecord) => {
      await db.workflowEvent.upsert({ where: { id: record.id }, create: { id: record.id, fileId: file.id, stage: RECORD_STAGE, status: record.trashedAt ? "Trash" : record.isCurrent ? "Current" : "History", data: json(record), completedBy: session.user.name },
        update: { status: record.trashedAt ? "Trash" : record.isCurrent ? "Current" : "History", data: json(record), completedBy: session.user.name } });
    };
    const ensureStage = async (stageKey: string) => {
      if (history.managedStages.includes(stageKey)) return;
      for (const record of records.filter(r => r.stageKey === stageKey)) await persist(record);
      await db.workflowEvent.create({ data: { fileId: file.id, stage: MANAGED_STAGE, status: "Managed", data: { stageKey } } });
      history.managedStages.push(stageKey);
    };
    const docState = async (documentId: string, verb: "TRASH" | "RESTORE") => {
      const doc = history.documents.find(d => d.id === documentId);
      if (!doc) fail("Document not found in this candidate file.", "NOT_FOUND", 404);
      if ((verb === "TRASH") === Boolean(doc.trashedAt)) return;
      const latest = await db.documentHistory.findFirst({ where: { documentId, action: { in: ["TRASH", "RESTORE"] } }, orderBy: [{ createdAt: "desc" }, { id: "desc" }] });
      const at = new Date(Math.max(Date.now(), latest ? latest.createdAt.getTime() + 1 : 0));
      await db.documentHistory.create({ data: { documentId, action: verb, actorId: session.userId, createdAt: at, metadata: { at: at.toISOString() } } });
      doc.trashedAt = verb === "TRASH" ? at.toISOString() : null;
    };
    const purgeDocument = async (documentId: string) => {
      const doc = history.documents.find(d => d.id === documentId);
      if (!doc || !doc.trashedAt) fail("Move the document to Trash before permanently deleting it.");
      const versions = await db.documentVersion.findMany({ where: { documentId }, include: { storedObject: true } });
      await db.passportProcess.updateMany({ where: { fileId: file.id, documentId }, data: { documentId: null } });
      await db.document.delete({ where: { id: documentId } });
      for (const version of versions) {
        const used = await db.documentVersion.count({ where: { storedObjectId: version.storedObjectId } });
        const profile = await db.agent.count({ where: { profileImageObjectId: version.storedObjectId } });
        if (!used && !profile && !garbage.some(g => g.id === version.storedObjectId)) {
          garbage.push({ id: version.storedObjectId, objectKey: version.storedObject.objectKey });
          await db.storedObject.update({ where: { id: version.storedObjectId }, data: { scanStatus: "PendingDeletion" } });
        }
      }
      await audit(documentId, "DOCUMENT_PURGED");
    };
    const project = async (record: StageRecord) => {
      const response = await apply(db, { ...record.data, action: record.saveAction, _historyAttemptCount: records.filter(r => r.stageKey === record.stageKey).length + (records.some(r => r.id === record.id) ? 0 : 1), _projectionFlightId: record.data.__flightId, documentId: record.documentIds.find(id => history.documents.some(d => d.id === id && /passport/i.test(d.type))) });
      if (!response.ok) {
        const data = await response.json();
        fail(data.error?.message || data.message || "Could not save stage details.", data.error?.code || "SAVE_FAILED", response.status);
      }
      const sourceModels: Record<string, string[]> = { PASSPORT: ["passportProcess"], MEDICAL: ["medicalProcess"], PCC: ["policeClearance"], TAKAMUL: ["takamulProcess"], MOFA: ["mofaProcess"], VISA_STAMPING: ["visaProcess"], MANPOWER: ["manpowerProcess"], LABOR_APPROVAL: ["workflowEvent"] };
      const sources: { model: string; id: string }[] = [];
      for (const model of record.saveAction === "update-custom-stage" ? ["workflowEvent"] : sourceModels[record.stageKey] || []) {
        const delegate = db[model as keyof DB] as unknown as { findFirst: (args: any) => Promise<({ id: string } & Record<string, unknown>) | null> };
        const source = await delegate.findFirst({ where: { fileId: file.id, ...(model === "workflowEvent" ? { stage: { in: [record.stageKey, record.stageName] } } : {}) }, ...(model === "workflowEvent" ? { orderBy: { createdAt: "desc" } } : {}) });
        if (source) {
          sources.push({ model, id: source.id });
          for (const field of ["issueDate", "expiryDate", "testDate", "examDate", "presentDate", "applicationDate", "submitDate", "doneDate"]) {
            if (!record.data[field] && source[field] instanceof Date) record.data[field] = source[field].toISOString();
          }
        }
      }
      record.data.__sources = sources;
      if (record.stageKey === "FLIGHT" && !record.data.__flightId) {
        const passenger = await db.flightPassenger.findFirst({ where: { fileId: file.id }, orderBy: { flight: { createdAt: "desc" } } });
        if (passenger) record.data.__flightId = passenger.flightId;
      }
    };
    const pendingProjection = async (stageKey: string, stageName: string) => {
      if (stageKey === "MEDICAL") await db.medicalProcess.updateMany({ where: { fileId: file.id }, data: { result: "Pending", metadata: { fitCardStatus: "Pending" } } });
      if (stageKey === "PCC") await db.policeClearance.updateMany({ where: { fileId: file.id }, data: { status: "Pending", result: "Pending" } });
      if (stageKey === "TAKAMUL") await db.takamulProcess.updateMany({ where: { fileId: file.id }, data: { status: "Pending", reportStatus: "Pending" } });
      if (stageKey === "MOFA") await db.mofaProcess.updateMany({ where: { fileId: file.id }, data: { status: "Pending", doneDate: null } });
      if (stageKey === "VISA_STAMPING") await db.visaProcess.updateMany({ where: { fileId: file.id }, data: { status: "Pending" } });
      if (stageKey === "MANPOWER") await db.manpowerProcess.updateMany({ where: { fileId: file.id }, data: { status: "Pending" } });
      if (stageKey === "PASSPORT") await db.passportProcess.updateMany({ where: { fileId: file.id }, data: { verificationStatus: "Pending" } });
      await db.workflowEvent.updateMany({ where: { fileId: file.id, stage: { in: [stageKey, stageName] } }, data: { status: "Pending" } });
      await db.processingFile.update({ where: { id: file.id }, data: { currentStage: stageName, status: "ACTIVE" } });
    };

    const syncMedical = () => syncMedicalValidity(db, file.id);

    if (action.endsWith("-stage-document")) {
      const documentId = String(body.documentId || "");
      if (!history.documents.some(d => d.id === documentId)) fail("Document not found in this candidate file.", "NOT_FOUND", 404);
      // Freeze legacy associations before changing attachment visibility.
      for (const key of new Set(records.map(r => r.stageKey))) await ensureStage(key);
      if (action === "purge-stage-document") {
        await purgeDocument(documentId);
        // Erase URLs and document metadata copied into old revision payloads too.
        for (const r of records.filter(r => r.documentIds.includes(documentId))) { r.documentIds = r.documentIds.filter(id => id !== documentId); await persist(r); }
        const revisions = await db.workflowEvent.findMany({ where: { fileId: file.id, stage: REVISION_STAGE } });
        for (const event of revisions) {
          const rev = event.data as unknown as StageRevision;
          if (rev.snapshot?.documentIds.includes(documentId)) { rev.snapshot.documentIds = rev.snapshot.documentIds.filter(id => id !== documentId); await db.workflowEvent.update({ where: { id: event.id }, data: { data: json(rev) } }); }
        }
      } else await docState(documentId, action === "trash-stage-document" ? "TRASH" : "RESTORE");
      await audit(documentId, action === "trash-stage-document" ? "DOCUMENT_TRASHED" : action === "restore-stage-document" ? "DOCUMENT_RESTORED" : "DOCUMENT_PURGE_CONFIRMED");
      return { ok: true, message: action === "trash-stage-document" ? "File moved to Trash." : action === "restore-stage-document" ? "File restored successfully." : "File permanently deleted." };
    }

    if (historyActions.has(action)) {
      const target = records.find(r => r.id === body.recordId);
      if (!target) fail("Stage record not found in this candidate file.", "NOT_FOUND", 404);
      if (Number(body.recordVersion) !== target.revision) fail("This record changed. Reload before editing or deleting it.", "CONFLICT", 409);
      await ensureStage(target.stageKey);
      const before = structuredClone(target);
      if (action === "restore-stage-record") {
        if (!target.trashedAt) fail("This record is not in Trash.");
        target.trashedAt = null; target.isCurrent = false;
        for (const id of target.trashedDocumentIds || []) if (history.documents.some(d => d.id === id)) await docState(id, "RESTORE");
        target.trashedDocumentIds = [];
      } else if (action === "set-current-stage-record") {
        if (target.trashedAt) fail("Restore this record before making it current.");
        for (const r of records.filter(r => r.stageKey === target.stageKey && r.isCurrent && r.id !== target.id)) { r.isCurrent = false; r.revision++; r.updatedAt = now; await persist(r); }
        target.isCurrent = true;
        await project(target);
        await db.processingFile.update({ where: { id: file.id }, data: recordCompleted(target) ? { currentStage: locked.currentStage, status: locked.status } : { currentStage: target.stageName, status: "ACTIVE" } });
      } else {
        if (action === "purge-stage-record" && !target.trashedAt) fail("Move the record to Trash before permanently deleting it.");
        if (action === "trash-stage-record" && target.trashedAt) fail("This record is already in Trash.");
        if (target.isCurrent) {
          let replacement: StageRecord | undefined;
          try { replacement = canReplaceCurrent(records, target, body.replacementId); } catch (error) { fail((error as Error).message); }
          const alternatives = records.filter(r => r.stageKey === target.stageKey && r.id !== target.id && !r.trashedAt);
          if (alternatives.length && !replacement) fail("Select which record should become current before deleting this one.");
          target.isCurrent = false;
          if (replacement) { replacement.isCurrent = true; replacement.revision++; replacement.updatedAt = now; await project(replacement); await persist(replacement); await db.processingFile.update({ where: { id: file.id }, data: recordCompleted(replacement) ? { currentStage: locked.currentStage, status: locked.status } : { currentStage: target.stageName, status: "ACTIVE" } }); }
          else await pendingProjection(target.stageKey, target.stageName);
        }
        const exclusive = target.documentIds.filter(id =>
          !records.some(r => r.id !== target.id && r.documentIds.includes(id) && (action === "purge-stage-record" || !r.trashedAt)) &&
          !history.revisions.some(rev => rev.recordId !== target.id && rev.snapshot?.documentIds.includes(id))
        );
        if (action === "purge-stage-record") {
          for (const id of exclusive) if (history.documents.some(d => d.id === id)) { await docState(id, "TRASH"); await purgeDocument(id); }
          // Remove obsolete operational copies as well as the canonical record.
          const allowedModels = new Set(["passportProcess", "medicalProcess", "policeClearance", "takamulProcess", "mofaProcess", "visaProcess", "manpowerProcess", "biometricProcess", "workflowEvent"]);
          for (const source of (target.data.__sources || []) as { model: string; id: string }[]) {
            const usedByCurrent = records.some(r => r.id !== target.id && r.isCurrent && !r.trashedAt && ((r.data.__sources || []) as { model: string; id: string }[]).some(s => s.model === source.model && s.id === source.id));
            if (allowedModels.has(source.model) && !usedByCurrent) {
              const delegate = db[source.model as keyof DB] as unknown as { deleteMany: (args: any) => Promise<unknown> };
              await delegate.deleteMany({ where: { id: source.id, fileId: file.id } });
            }
          }
          if (target.stageKey === "FLIGHT" && target.data.__flightId && !records.some(r => r.id !== target.id && r.data.__flightId === target.data.__flightId)) {
            await db.flightPassenger.deleteMany({ where: { fileId: file.id, flightId: String(target.data.__flightId) } });
            await db.flight.deleteMany({ where: { id: String(target.data.__flightId), passengers: { none: {} } } });
          }
          if (target.stageKey === "PASSPORT" && !records.some(r => r.id !== target.id && r.stageKey === "PASSPORT" && r.isCurrent && !r.trashedAt)) {
            await db.candidate.updateMany({ where: { files: { some: { id: file.id } }, passportNo: String(target.data.passportNumber || "") }, data: { passportNo: null } });
          }
          const revisionRows = await db.workflowEvent.findMany({ where: { fileId: file.id, stage: REVISION_STAGE } });
          for (const event of revisionRows) if ((event.data as unknown as StageRevision).recordId === target.id) await db.workflowEvent.delete({ where: { id: event.id } });
          await db.workflowEvent.delete({ where: { id: target.id } });
          if (target.stageKey === "MOFA") await syncMedical();
          await audit(target.id, "RECORD_PURGED");
          return { ok: true, message: "Record permanently deleted. Shared documents used by other records were retained." };
        }
        target.trashedAt = now;
        target.trashedDocumentIds = exclusive.filter(id => history.documents.some(d => d.id === id && !d.trashedAt));
        for (const id of target.trashedDocumentIds) await docState(id, "TRASH");
      }
      target.revision++; target.updatedAt = now; target.actorName = session.user.name;
      await persist(target); await audit(target.id, action, before);
      if (target.stageKey === "MOFA") await syncMedical();
      return { ok: true, message: action === "restore-stage-record" ? "Record restored to History. You can make it current when ready." : action === "set-current-stage-record" ? "Record set as current." : "Record moved to Trash." };
    }

    const stageKey = stageKeyFor(action, body);
    if (!stageKey || stageKey.length > 100 || /payment/i.test(stageKey)) fail("Unsupported stage.");
    if (action === "update-custom-stage") {
      const configured = await db.countryWorkflowStage.findFirst({ where: { code: stageKey, country: { OR: [{ name: locked.country }, { code: locked.country }] } } });
      if (!configured) fail("This custom stage is not configured for this file.");
    }
    validateStageRecord(stageKey, body, action === "update-custom-stage");
    await ensureStage(stageKey);
    const requested = body.recordId ? records.find(r => r.id === body.recordId && r.stageKey === stageKey) : undefined;
    if (body.recordId && !requested) fail("Record not found in this stage.", "NOT_FOUND", 404);
    const previous = body.recordMode === "new" ? undefined : requested || records.find(r => r.stageKey === stageKey && r.isCurrent && !r.trashedAt);
    if (previous?.trashedAt) fail("Restore the record before editing it.");
    if (previous && Number(body.recordVersion) !== previous.revision) fail("This record changed. Reload before saving.", "CONFLICT", 409);
    const documentIds = Array.isArray(body.documentIds) ? [...new Set(body.documentIds.map(String))] : previous?.documentIds || [];
    if (documentIds.length > 100 || documentIds.some(id => !history.documents.some(d => d.id === id && !d.trashedAt))) fail("Choose active documents belonging to this candidate file.");
    const data = Object.fromEntries(Object.entries(body).filter(([key]) => !["action", "recordId", "recordMode", "recordVersion", "documentIds"].includes(key) && !key.startsWith("_") && !["documentUrl", "fileName"].includes(key)));
    if (JSON.stringify(data).length > 100_000) fail("Stage record is too large.");
    if (previous?.data.__flightId) data.__flightId = previous.data.__flightId;
    if (previous?.data.__sources) data.__sources = previous.data.__sources;
    const record: StageRecord = { id: previous?.id || randomUUID(), stageKey, stageName: String(stageLabels[stageKey] || body.stageName || stageKey), saveAction: action, data, documentIds,
      isCurrent: previous ? previous.isCurrent : true, trashedAt: null, createdAt: previous?.createdAt || now, updatedAt: now, revision: (previous?.revision || 0) + 1, actorName: session.user.name };
    if (previous) await audit(previous.id, "RECORD_EDITED", previous);
    else for (const old of records.filter(r => r.stageKey === stageKey && r.isCurrent)) { old.isCurrent = false; old.revision++; old.updatedAt = now; await persist(old); }
    // Historical corrections stay in History; only the current record updates operational fields.
    if (record.isCurrent) {
      await project(record);
      if (!recordCompleted(record)) await db.processingFile.update({ where: { id: file.id }, data: { currentStage: record.stageName, status: "ACTIVE" } });
      else if (previous && locked.currentStage !== record.stageName) await db.processingFile.update({ where: { id: file.id }, data: { currentStage: locked.currentStage, status: locked.status } });
      else {
        const country = await db.country.findFirst({ where: { OR: [{ name: locked.country }, { code: locked.country }] }, include: { workflow: { where: { active: true }, orderBy: { sortOrder: "asc" } } } });
        const workflow = country?.workflow || [];
        const index = workflow.findIndex(stage => stage.code === stageKey);
        const next = index >= 0 ? workflow[index + 1] : undefined;
        if (next) await db.processingFile.update({ where: { id: file.id }, data: { currentStage: stageLabels[next.code] || next.name, status: "ACTIVE" } });
      }
    }
    await persist(record);
    if (!previous) await audit(record.id, "RECORD_CREATED");
    return { ok: true, message: previous ? "Record updated. Previous details remain in revision history." : "New record saved. All previous records and documents were retained.", recordId: record.id };
  }, { maxWait: 10_000, timeout: 30_000, isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
  let cleanupPending = false;
  for (const object of garbage) {
    try { await privateStorage().remove(object.objectKey); await prisma.storedObject.deleteMany({ where: { id: object.id, versions: { none: {} }, agentProfiles: { none: {} } } }); }
    catch { cleanupPending = true; console.error("Workflow document cleanup pending", object.id); }
  }
  return Response.json(cleanupPending ? { ...result, cleanupPending: true, message: `${result.message} Stored file cleanup is still pending; contact an administrator to retry.` } : result);
}
