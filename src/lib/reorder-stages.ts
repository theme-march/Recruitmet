/** Move a stage to the target position while preserving all stage configuration. */
export function reorderStages<T extends { code: string }>(stages: T[], sourceCode: string, targetCode: string): T[] {
  const source = stages.findIndex(stage => stage.code === sourceCode);
  const target = stages.findIndex(stage => stage.code === targetCode);
  if (source < 0 || target < 0 || source === target) return stages;
  const next = [...stages];
  const [stage] = next.splice(source, 1);
  next.splice(target, 0, stage);
  return next;
}
