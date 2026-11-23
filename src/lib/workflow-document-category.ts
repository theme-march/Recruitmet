/** Shared by dossier hydration and uploads, including legacy vault category names. */
export function workflowDocumentCategories(type: string): string[] {
  if (type.startsWith("custom_")) return [type];
  const t = type.toLowerCase();
  if (/passport.*back/.test(t)) return ["passport_back"];
  if (/passport|\bpp\b/.test(t)) return ["passport"];
  if (/medical|gamca/.test(t)) return ["medical"];
  if (/police|pcc/.test(t)) return ["police", "pcc"];
  if (/manpower|bmet/.test(t)) return ["manpower"];
  if (/nid|national id|smart ?card/.test(t)) return ["nid"];
  if (/photo|picture|headshot/.test(t)) return ["photo"];
  if (/offer|labor|mohre|contract|approval/.test(t)) return ["approval", "offer_letter"];
  if (/mofa/.test(t)) return ["mofa"];
  if (/takamul|skill/.test(t)) return ["takamul"];
  if (/e-?visa|entry permit/.test(t)) return ["evisa", "visa"];
  if (/visa/.test(t)) return ["visa", "evisa"];
  if (/flight|ticket/.test(t)) return ["flight"];
  if (/payment|voucher|deposit/.test(t)) return ["payment"];
  return [];
}
