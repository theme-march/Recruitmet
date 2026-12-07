import { normalizeDate, isValidISODate } from "./viz.ts";

/** Common medical-report fields; never infer fitness from laboratory findings. */
export function extractMedicalReport(text: string): Record<string, string> {
  const lines = text.replace(/\r/g, "").split("\n").map(line => line.trim()).filter(Boolean);
  const flat = text.replace(/\s*([/.-])\s*(?=\d)/g, "$1").replace(/\s+/g, " ");
  const values: Record<string, string> = {};
  const dateToken = "(\\d{4}[-/]\\d{2}[-/]\\d{2}|\\d{1,2}[/.-]\\d{1,2}[/.-]\\d{4}|\\d{1,2} [A-Za-z]{3,9} \\d{4})";
  for (const [name, label] of [
    ["testDate", "Medical Examination Date|Medical Test Date|Examination Date|Exam Date|Test Date|Date of Examination"],
    ["reportDate", "Medical Approval Date|Approval Date|Report Date|Date of Report|Certificate Date"],
    ["expiryDate", "Valid Until|Valid Till|Valid Up To|Expiry Date|Expiration Date|Date of Expiry"],
  ]) {
    const raw = flat.match(new RegExp(`(?:${label})\\s*[:：=|]*\\s*${dateToken}`, "i"))?.[1];
    const date = raw && normalizeDate(raw);
    if (date && isValidISODate(date)) values[name] = date;
  }
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index];
    const label = line.match(/\b(?:Nationality|Citizenship)\b\s*[:：=|]?\s*(.*)$/i);
    if (!label) continue;
    let value = label[1].trim();
    if (!value) {
      const next = lines[index + 1] || "";
      // Wafid prints nationality in the last column beside a passport number.
      value = /passport\s*(?:no|number)/i.test(line)
        ? next.match(/[A-Z0-9]{4,}\s+([A-Za-z][A-Za-z .'-]*)$/i)?.[1] || ""
        : next;
    }
    value = value.split(/\s{2,}|\b(?:National ID|Passport|Date of Birth|Medical|Age|Gender)\b/i)[0].trim();
    if (/^[A-Za-z][A-Za-z .'-]{1,99}$/.test(value)) { values.nationality = value; break; }
  }
  const reference = flat.match(/(?:\bReg(?:istration)?\s*[:.]?\s*(?:No\.?|Number)|\bReport\s*(?:No\.?|Number)|\bCertificate\s*(?:No\.?|Number))\s*[:：=|©]*\s*([A-Z0-9][A-Z0-9/-]{2,})/i)?.[1];
  if (reference) values.reportNumber = reference;

  const outcomes: string[] = [];
  const outcome = "(UNFIT|NOT\\s+FIT|FIT|IN[_ -]?PROGRESS|PENDING|RECALL)";
  const normalize = (value: string) => /UNFIT|NOT\s+FIT/i.test(value) ? "UNFIT" : /^FIT$/i.test(value) ? "FIT" : "IN_PROGRESS";
  for (const line of lines) {
    const explicit = line.match(new RegExp(`^(?:(?:Medical\\s+)?Result|Fitness(?:\\s+Status)?|Medical Status|Status)\\s*[:：=|]*\\s*${outcome}\\s*[.!]?$`, "i"))?.[1]
      || line.match(new RegExp(`^${outcome}\\s*[.!]?$`, "i"))?.[1];
    if (explicit) outcomes.push(normalize(explicit));
  }
  // In multi-column tables, other cells can sit between the verdict label and
  // its rightmost value on the next row. Only accept a trailing outcome near it.
  for (let index = 0; index < lines.length; index++) {
    if (!/(?:Medically|He[l/|]She Medical(?:ly)?)\s*[:：]\s*$/i.test(lines[index])) continue;
    for (const line of lines.slice(index + 1, index + 5)) {
      const trailing = line.match(new RegExp(`(?:^|[\\s|])${outcome}\\s*[.!]?$`, "i"))?.[1];
      if (trailing) { outcomes.push(normalize(trailing)); break; }
    }
  }
  const verdict = flat.match(new RegExp(`(?:He\\s*[/|]\\s*She\\s+)?Medically\\s*[:：=|]*\\s*${outcome}\\b`, "i"))?.[1];
  if (verdict) outcomes.push(normalize(verdict));
  if (outcomes.length && new Set(outcomes).size === 1) values.result = outcomes[0];

  // Some centres print their name only in the logo/stamp, rather than a labelled field.
  for (const line of lines) {
    if (/medical (?:center|centre) (?:information|code)/i.test(line)) continue;
    const name = line.match(/^\W*([A-Za-z][A-Za-z0-9 &().'-]{2,100}(?:Diagnostic\s*(?:&|and)?\s*Medical\s+(?:Centre|Center)|Diagnostic\s+(?:Centre|Center)|Medical\s+(?:Centre|Center|Services)))\s*[.,]?$/i)?.[1];
    if (name && !/^(?:Medical Report|Notes About|Notes Abot|Type Of|Examinations)/i.test(name)) {
      values.centerName = name.trim();
      break;
    }
  }
  return values;
}
