const clean = (value: string) => value.trim().replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "").toUpperCase();

const LABELS: Record<string, string> = {
  passport: "", passport_back: "BACK", medical: "MEDICAL", fit_card: "FIT-CARD", police: "POLICE-PCC", pcc: "POLICE-PCC",
  takamul: "TAKAMUL", mofa: "MOFA", approval: "LABOR-APPROVAL", offer_letter: "OFFER-LETTER", visa: "VISA", evisa: "E-VISA",
  manpower: "BMET", flight: "FLIGHT-TICKET", payment: "PAYMENT-VOUCHER",
};

/**
 * Every uploaded scan is stored as SURNAME_PASSPORTNO_DOCUMENT.ext (passport pages: SURNAME_PASSPORTNO[_BACK].ext), so files
 * are recognisable without opening them. Falls back to the original name when the candidate's name or passport is unknown.
 */
export function renameUpload(file: File, category: string, candidateName?: string | null, passportNo?: string | null): File {
  const name = clean(candidateName || "");
  const passport = clean(passportNo || "");
  if (!name || !passport) return file;
  const ext = /\.[A-Za-z0-9]{2,5}$/.exec(file.name)?.[0].toLowerCase() ?? "";
  const label = LABELS[category] ?? clean(category);
  const stem = [name, passport, label].filter(Boolean).join("_");
  return new File([file], `${stem}${ext}`, { type: file.type, lastModified: file.lastModified });
}
