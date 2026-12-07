import type { StageDocument, StageRecord } from "./workflow-history.ts";

export type HistoryDeleteTarget = { document: StageDocument; record?: undefined } | { record: StageRecord; document?: undefined };

/** A combined file/record row is one record, so Delete must not just remove its attachment. */
export function historyDeleteTarget(row: { doc?: StageDocument; record?: StageRecord; latest: boolean }, records: StageRecord[]): HistoryDeleteTarget | undefined {
  const live = row.latest && row.record && records.find(record => record.id === row.record!.id && record.revision === row.record!.revision && !record.trashedAt);
  if (live) return { record: live };
  if (row.doc) return { document: row.doc };
  return undefined;
}
