import { recordCompleted, type StageRecord } from "./workflow-history.ts";
export type DossierWorkflowStage = {
  code: string; id: string; label: string; completed?: boolean; verified?: boolean;
  hasUpload?: boolean; current?: boolean; documentIds?: string[];
  fields?: { id: string; label: string }[];
};
/** Preserve the active country's configured order, including stages with no attempts yet. */
export function dossierWorkflowGroups(stages: DossierWorkflowStage[], records: StageRecord[]) {
  return stages.map((stage, index) => {
    const attempts = records.filter(record => record.stageKey === stage.code && !record.trashedAt)
      .sort((a, b) => Number(b.isCurrent) - Number(a.isCurrent) || b.updatedAt.localeCompare(a.updatedAt));
    const current = attempts.find(record => record.isCurrent);
    return { stage, step: index + 1, records: attempts, current, done: stage.completed ?? recordCompleted(current) };
  });
}
export function dossierStageData(data: Record<string, unknown>, fields: DossierWorkflowStage["fields"] = []) {
  const values = { ...data, ...(data.formData && typeof data.formData === "object" ? data.formData : {}) };
  for (const field of fields) {
    const value = values[field.label] ?? values[`field_${field.id}`] ?? values[field.id];
    delete values[`field_${field.id}`];
    delete values[field.id];
    if (value != null) values[field.label] = value;
  }
  delete values.formData;
  return values;
}
