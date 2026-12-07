/** Search displayed values, including calendar dates, without mutating workflow order. */
export function dossierSearchText(value: unknown): string {
  if (value == null) return "";
  if (typeof value === "object") return Object.values(value).map(dossierSearchText).join(" ");
  const text = typeof value === "number" ? `${value} ${value.toLocaleString("en-US")}` : `${value} ${String(value).replace(/_/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2")}`;
  return text.replace(/(\d{4})-(\d{2})-(\d{2})/g, "$& $3/$2/$1").toLowerCase();
}
export function paginateDossierRows<T>(rows: T[], query: string, page: number, pageSize: number, searchText: (row: T) => string = dossierSearchText) {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const filtered = terms.length ? rows.filter(row => { const text = searchText(row).toLowerCase(); return terms.every(term => text.includes(term)); }) : rows;
  const size = Math.max(1, Math.floor(pageSize) || 10);
  const pages = Math.max(1, Math.ceil(filtered.length / size));
  const current = Math.max(1, Math.min(Math.floor(page) || 1, pages));
  const offset = (current - 1) * size;
  return { rows: filtered.slice(offset, offset + size), total: filtered.length, pages, page: current, start: filtered.length ? offset + 1 : 0, end: Math.min(offset + size, filtered.length) };
}
