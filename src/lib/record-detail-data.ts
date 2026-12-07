/** Older passport records used remarks to store structured OCR/profile fields. */
export function readableRecordData(data: Record<string, unknown>): Record<string, unknown> {
  if (typeof data.remarks !== "string") return data;
  let metadata: unknown;
  try { metadata = JSON.parse(data.remarks); } catch { return data; }
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) return data;
  const fields = metadata as Record<string, unknown>;
  const { remarks: storedRemarks, ...rest } = data;
  const merged: Record<string, unknown> = { ...fields, ...rest };
  // The comment inside the metadata is the actual human-entered remark.
  if (typeof fields.remarks === "string" && fields.remarks.trim() && fields.remarks !== storedRemarks) merged.remarks = fields.remarks;
  else delete merged.remarks;
  return merged;
}
