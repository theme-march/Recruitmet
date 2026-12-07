/** Choose a category rate within an already country-scoped package list. */
export function selectPackageForCategory<T extends { name?: string; active?: boolean; isDefault?: boolean }>(packages: readonly T[], workCategory?: string | null): T | undefined {
  const active = packages.filter(pkg => pkg.active !== false);
  const normalize = (value: string) => value.trim().replace(/\s+/g, " ").toLowerCase();
  const category = normalize(workCategory || "");
  const matching = category ? active.filter(pkg => normalize(pkg.name || "") === category) : [];
  return matching.find(pkg => pkg.isDefault) ?? matching[0] ?? active.find(pkg => pkg.isDefault) ?? active[0];
}
