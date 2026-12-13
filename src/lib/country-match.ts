export function matchesCountry(countryName: string, countryCode: string, targetStr: string): boolean {
  const cn = (countryName || "").trim().toLowerCase();
  const code = (countryCode || "").trim().toLowerCase();
  const tn = (targetStr || "").trim().toLowerCase();

  if (!tn || (!cn && !code)) return false;
  if (cn === tn || code === tn) return true;

  if (cn.includes("saudi") || code === "sa" || code === "ksa") {
    return tn.includes("saudi") || tn === "sa" || tn === "ksa";
  }
  if (cn.includes("dubai") || code === "ae" || code === "uae") {
    return tn.includes("dubai") || tn.includes("uae") || tn.includes("emirates") || tn === "ae";
  }
  // Word-boundary match: a plain substring test also matches "Romania".
  const isOman = (v: string) => /\boman\b/.test(v);
  if (isOman(cn) || code === "om") {
    return isOman(tn) || tn === "om";
  }
  if (cn.includes("qatar") || code === "qa") {
    return tn.includes("qatar") || tn === "qa";
  }
  if (cn.includes("malta") || code === "mt") {
    return tn.includes("malta") || tn === "mt";
  }

  // Whole-word containment only ("Saudi" vs "Saudi Arabia" style); never raw substrings like "man" in "Romania".
  const escape = (v: string) => v.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const [shorter, longer] = cn.length <= tn.length ? [cn, tn] : [tn, cn];
  return shorter.length >= 4 && new RegExp(`(^|[^a-z0-9])${escape(shorter)}($|[^a-z0-9])`).test(longer);
}
