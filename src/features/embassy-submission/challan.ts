/**
 * Challan / manifest content that depends on the destination country and on the
 * records each candidate actually has, so a Russia file and a Saudi file print
 * different references and enclosed-document lists.
 */
export type ChallanRef = { label: string; value: string };
export type ChallanProfile = { refs: ChallanRef[]; docs: string[] };

type EventLike = { stage: string; status?: string | null; data?: unknown; createdAt?: Date | string };
type FileLike = {
  country?: string | null;
  passport?: { passportNumber?: string | null } | null;
  mofa?: Array<{ mofaNumber?: string | null }> | null;
  medical?: Array<unknown> | null;
  workflowEvents?: EventLike[] | null;
};

const isSaudi = (country?: string | null) => /saudi|ksa/i.test(country || "");
const asRecord = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
// Reference-like labels: "Invitation No", "Application No (website)", "Permit number" ...
const REF_LABEL = /\b(?:no|number)\b/i;
const NOT_REF = /entries|days|duration|stay/i;

export function buildChallanProfile(file: FileLike): ChallanProfile {
  const refs: ChallanRef[] = [];
  const docs: string[] = [];
  if (file.passport?.passportNumber) docs.push("Passport");
  if ((file.medical || []).length > 0) docs.push("Medical");

  if (isSaudi(file.country)) {
    const mofa = file.mofa?.[0]?.mofaNumber?.trim();
    if (mofa) { refs.push({ label: "MOFA", value: mofa }); docs.push("MOFA"); }
    return { refs, docs };
  }

  const events = [...(file.workflowEvents || [])].sort(
    (a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime(),
  );
  const names = new Map<string, string>(); // custom stage code -> display name
  for (const event of events) {
    if (!event.stage.startsWith("__STAGE_RECORD__")) continue;
    const data = asRecord(event.data);
    if (typeof data.stageKey === "string" && typeof data.stageName === "string") names.set(data.stageKey, data.stageName);
  }
  const seen = new Set<string>();
  for (const event of events) {
    if (!event.stage.startsWith("CUSTOM_") || seen.has(event.stage)) continue;
    seen.add(event.stage);
    if (/reject|pending|progress/i.test(event.status || "")) continue;
    const data = asRecord(event.data);
    const name = names.get(event.stage);
    if (name && !docs.includes(name)) docs.push(name);
    for (const [key, value] of Object.entries(data)) {
      if (key.startsWith("field_") || key === "verificationStatus" || typeof value !== "string" || !value.trim()) continue;
      if (!REF_LABEL.test(key) || NOT_REF.test(key)) continue;
      if (refs.some((ref) => ref.value === value.trim())) continue; // the same number often repeats across stages
      refs.push({ label: key.replace(/\s*\([^)]*\)/g, "").trim(), value: value.trim() });
    }
  }
  return { refs: refs.slice(0, 3), docs };
}
