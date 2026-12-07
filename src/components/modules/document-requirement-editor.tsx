"use client";
import { Plus, Trash2 } from "lucide-react";
import type { DocumentRequirement } from "@/lib/document-requirements";
export function DocumentRequirementEditor({ value, onChange, stages, stageCode }: { value: DocumentRequirement[]; onChange: (value: DocumentRequirement[]) => void; stages: { code: string; label: string }[]; stageCode: string }) {
  const update = (index: number, patch: Partial<DocumentRequirement>) => onChange(value.map((item, position) => position === index ? { ...item, ...patch } : item));
  return <section className="requirement-editor"><header><div><b>Document collection requirements</b><p>Choose the paperwork needed for this stage. No requirements means this stage needs no document.</p></div><button type="button" data-action-ui="secondary" data-action-size="compact" onClick={() => { const id = crypto.randomUUID(); onChange([...value, { id, label: "", type: `custom_${stageCode}_${id}`, required: true, dueStageCode: stageCode, workCategories: [], trackExpiry: false }]); }}><Plus size={14} />Add document</button></header>
    {value.map((item, index) => <div className="requirement-editor-row" key={item.id}>
      <label>Document name<input aria-label={`Document ${index + 1} name`} value={item.label} placeholder="e.g. Medical report" onChange={event => update(index, { label: event.target.value })} /></label>
      <label>Required by stage<select value={item.dueStageCode || stageCode} onChange={event => update(index, { dueStageCode: event.target.value })}>{!stages.some(stage => stage.code === stageCode) && <option value={stageCode}>This stage</option>}{stages.map(stage => <option key={stage.code} value={stage.code}>{stage.label}</option>)}</select></label>
      <label>Work categories (blank = all)<input defaultValue={item.workCategories.join(", ")} placeholder="e.g. Driver, Plumber" onBlur={event => update(index, { workCategories: event.target.value.split(",").map(v => v.trim()).filter(Boolean) })} /></label>
      <div className="requirement-editor-options"><label><input type="checkbox" checked={item.required} onChange={event => update(index, { required: event.target.checked })} />Required</label><label><input type="checkbox" checked={item.trackExpiry} onChange={event => update(index, { trackExpiry: event.target.checked })} />Track expiry</label><button type="button" data-action-ui="danger" data-action-size="icon" aria-label={`Remove document ${index + 1}`} onClick={() => onChange(value.filter((_, position) => position !== index))}><Trash2 size={14} /></button></div>
    </div>)}{!value.length && <p>No document requirements for this stage.</p>}
  </section>;
}
