/**
 * Reader for the Russian electronic entry invitation (MVD "Электронное приглашение на въезд").
 * Its text layer interleaves Russian and English labels with their values, so generic
 * "Label: value" matching cannot read it; the fixed layout is read with explicit patterns instead.
 */

const VISA_TYPES: Record<string, string> = {
  "ОБЫКНОВЕННАЯ РАБОЧАЯ": "Ordinary work [OR]",
  "ОБЫКНОВЕННАЯ ДЕЛОВАЯ": "Ordinary business [OD]",
  "ОБЫКНОВЕННАЯ ТУРИСТИЧЕСКАЯ": "Ordinary tourist [OT]",
  "ОБЫКНОВЕННАЯ УЧЕБНАЯ": "Ordinary study [OU]",
};
const ENTRIES: Record<string, string> = { "ОДНОКРАТНАЯ": "Single", "ДВУКРАТНАЯ": "Double", "МНОГОКРАТНАЯ": "Multiple" };
const PURPOSES: Record<string, string> = { "ТРУДОВАЯ ДЕЯТЕЛЬНОСТЬ": "Labour activity", "ДЕЛОВАЯ": "Business", "ТУРИЗМ": "Tourism", "УЧЕБА": "Study" };

const DATE = "(\\d{2}\\.\\d{2}\\.\\d{4})";

export const RU_INVITATION_KEYS = ["number", "authority", "invitedBy", "address", "entryFrom", "stayUntil", "days", "visaType", "entries", "purpose", "place"] as const;
export type RuInvitationKey = (typeof RU_INVITATION_KEYS)[number];

export function looksLikeRussianInvitation(text: string): boolean {
  return /Electronic invitation to enter the Russian Federation/i.test(text) || /Электронное приглашение на въезд/.test(text);
}

export function extractRussianInvitation(text: string): Partial<Record<RuInvitationKey, string>> {
  const out: Partial<Record<RuInvitationKey, string>> = {};
  if (!looksLikeRussianInvitation(text)) return out;
  const lines = text.replace(/\r/g, "").split("\n").map(l => l.trim()).filter(Boolean);
  const flat = lines.join("\n");

  const number = flat.match(/Номер приглашения\s+([0-9A-Z]{10,})/)?.[1];
  if (number) out.number = number;

  const dates = flat.match(new RegExp(`Entry from\\s+${DATE}\\s+Stay until\\s+${DATE}(?:\\s+(\\d{1,3}))?`));
  if (dates) {
    out.entryFrom = dates[1];
    out.stayUntil = dates[2];
    if (dates[3]) out.days = dates[3];
  }

  for (const [ru, en] of Object.entries(VISA_TYPES)) if (flat.includes(ru)) { out.visaType = en; break; }
  for (const [ru, en] of Object.entries(ENTRIES)) if (flat.includes(ru)) { out.entries = en; break; }
  const purposeLine = flat.match(/Purpose of entry\s+(.+)/)?.[1] ?? flat.match(/Цель поездки\s+(.+)/)?.[1] ?? "";
  for (const [ru, en] of Object.entries(PURPOSES)) if (purposeLine.includes(ru) || flat.includes(`Цель поездки\n${ru}`)) { out.purpose = en; break; }

  const authorityIndex = lines.findIndex(l => /Invitation issuing authority/.test(l));
  if (authorityIndex >= 0) {
    const parts = [lines[authorityIndex].split(/Invitation issuing authority/)[1] ?? ""];
    for (let i = authorityIndex + 1; i < lines.length && !/^Дата и место рождения/.test(lines[i]) && parts.length < 6; i++) parts.push(lines[i]);
    const authority = parts.join(" ").replace(/\s+/g, " ").trim();
    if (authority) out.authority = authority;
  }
  const place = flat.match(/Place of visa issuance\s+(\S+)/)?.[1];
  if (place) out.place = place === "ДАККА" ? "Dhaka" : place;

  const company = flat.match(/Приглашающая сторона\s+(.+)/)?.[1]?.trim();
  if (company) out.invitedBy = company;
  const addressIndex = lines.findIndex(l => /^Invited by\b/.test(l));
  if (addressIndex >= 0) {
    const address = [lines[addressIndex].replace(/^Invited by\s*/, ""), lines[addressIndex + 1] ?? ""]
      .map(l => l.trim()).filter(Boolean).join(" ").replace(/\bNULL\s+/g, "").trim();
    if (address) out.address = address;
  }
  return out;
}
