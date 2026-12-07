import { extractFlightItinerary } from "./flight-itinerary.ts";
import { extractMedicalReport } from "./medical-report.ts";
import { normalizeDate, isValidISODate } from "./viz.ts";
import { extractRussianInvitation, type RuInvitationKey } from "./russian-invitation.ts";

export type WorkflowOCRField = {
  name: string;
  label: string;
  type: "text" | "number" | "date" | "datetime-local" | "select";
  options?: string[];
  /** Extra printed labels this field may carry on a document (custom stage fields). */
  aliases?: string[];
  /** When one printed value holds several dates ("03/03/2026 - 09/05/2026"), which one belongs to this field (0-based). */
  nth?: number;
  /** Fixed-layout reader key, e.g. "ruInvitation.entryFrom" (Russian electronic invitation). */
  extractor?: string;
};

const aliases: Record<string, string[]> = {
  centerName: ["Medical Center", "Medical Centre", "Examination Center", "Center Name"],
  result: ["Medical Result", "Fitness Status", "Fitness", "Result", "PCC Result", "Status"],
  policeStation: ["Police Station", "P/S", "PS"],
  nationality: ["Nationality", "Citizenship"],
  testCountry: ["Medical Test At", "Medical Tested At"],
  centerCode: ["Medical Center Code", "Medical Centre Code", "Center Code"],
  fitCardNumber: ["Fit Card Number", "Fit Card No", "Certificate Number", "Card Number", "Card No"],
  fitCardStatus: ["Fit Card Status", "Fit Status", "Fitness Status", "Medical Status", "Result"],
  fitCardOffice: ["Fit Card Office", "Office", "Branch Office", "Branch"],
  reportNumber: ["Report Number", "Report No", "Registration Number", "Registration No", "Reg No", "Reg: No", "Certificate No"],
  reportDate: ["Report Date", "Medical Approval Date", "Approval Date", "Date of Report", "Certificate Date"],
  testDate: ["Exam Date", "Medical Examination Date", "Medical Test Date", "Examination Date", "Date of Examination", "Test Date"],
  applicationNumber: ["Application Number", "Application No", "Reference No", "Ref No", "Ref. No", "PCC Number"],
  applicationNo: ["Application No", "Application Number", "MOHRE Application No"],
  applicationDate: ["Application Date", "Date of Application"],
  issueDate: ["Issue Date", "Date of Issue", "Issued On", "Dated"],
  expiryDate: ["Expiry Date", "Date of Expiry", "Valid Until", "Valid Till"],
  registrationNumber: ["Registration Number", "Registration No"],
  certificateNumber: ["Certificate Number", "Certificate No"],
  centerDistrict: ["Center District", "Test Center", "Test Centre"],
  reportStatus: ["Test Result", "Result", "Report Status"],
  examDate: ["Exam Date", "Test Date", "Passing Date", "Date of Passing", "Date of Test", "Examination Date"],
  passingDate: ["Passing Date", "Date of Passing", "Exam Date", "Test Date"],
  takamulProfession: ["Occupation", "Skill Profession", "Takamul Profession", "Trade", "Profession"],
  occupation: ["Occupation", "Skill Profession", "Takamul Profession", "Trade", "Profession"],
  mofaNumber: ["MOFA Number", "MOFA No", "MOFA"],
  visaNumber: ["Visa Number", "Visa No", "Entry Permit Number", "Permit No"],
  uidNumber: ["UID Number", "UID No", "Unified Identification Number"],
  sponsorName: ["Sponsor Name", "Sponsor", "Establishment Name"],
  company: ["Company Name", "Employer Name", "Sponsor Name"],
  companyName: ["Company Name", "Employer Name", "Sponsor Name"],
  profession: ["Profession", "Occupation", "Trade"],
  reference: ["Reference No", "Reference Number", "Receipt No", "Transaction ID", "BMET Number", "Smart Card No"],
  airline: ["Airline", "Carrier"],
  flightNumber: ["Flight Number", "Flight No", "Flight"],
  departureDate: ["Departure Date and Time", "Departure Date", "Departure"],
  pnr: ["Airline PNR", "PNR", "Booking Reference", "Reservation Code", "Booking Code", "Record Locator"],
  ticketNumber: ["E-Ticket Number", "Ticket Number", "Ticket No", "E-Ticket No"],
  departureAirport: ["Departure Airport", "Origin", "From"],
  destination: ["Arrival Airport", "Destination", "To"],
  arrivalDate: ["Arrival Date and Time", "Arrival Date", "Arrival"],
  baggage: ["Baggage Allowance", "Baggage", "Checked Baggage"],
  amount: ["Deposit Amount", "Amount Paid", "Total Paid", "Amount"],
  method: ["Payment Method", "Payment Mode"],
  type: ["Payment Title", "Payment Purpose", "Purpose"],
  status: ["Status", "Application Status", "Clearing Status", "MOFA Status", "BMET Status"],
  visaStatus: ["Visa Status", "E-Visa Status", "Entry Permit Status", "Status"],
  approvalStatus: ["Labor Approval Status", "Approval Status", "MOHRE Status", "Status"],
  offerLetterStatus: ["Offer Letter Status", "Offer Letter", "Contract Status"],
  passportStatus: ["Passport Status", "Status"],
  verificationStatus: ["Passport Verification Status", "Verification Status", "Status"],
};

const escapeRegex = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const canonical = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

export function normalizeWorkflowValue(value: string, field: WorkflowOCRField): string | undefined {
  value = value.trim().replace(/^[\s:：=|–—-]+/, "").trim();
  if (field.type === "text" || field.type === undefined) {
    // Scan noise: stray underscores/quotes before a value, and a lone ")" or "." after it ("MD ENAMUL HOQUE ) .").
    value = value.replace(/^[_"“”'‘’`~*)(]+\s*/, "").replace(/\s+[)\]|_.,;:\-–—]+$/, "").replace(/\s*[|_;:\-–—]+$/, "").trim();
    if (!value.includes("(")) value = value.replace(/\s*\)+$/, "");
    if (/itinerary/i.test(field.label)) value = value.replace(/^\(?\s*places?\s+of\s+visi[a-z]*\)?[\s_:.-]*/i, "");
    if (/^N\s*[/\\]?\s*V?\s*A$/i.test(value)) value = "N/A";
  }
  if (!value || value.length > (field.name === "flightSegments" ? 20000 : field.name === "connections" ? 5000 : 500)) return;
  if (field.name === "pnr" && !/^[A-Z0-9]{5,8}$/i.test(value)) return;
  if (field.name === "baggage" && !/\b(?:\d+\s*(?:kg|kgs|lb|lbs|pc|pcs|piece)|no baggage|not included|included)\b/i.test(value)) return;
  if (field.name === "airline" && /^(?:PNR|No\b|Number\b|Date of|Information)/i.test(value)) return;
  if (field.name === "flightNumber" && !/^[A-Z0-9]{2,3}[ -]?\d{1,4}[A-Z]?$/i.test(value)) return;
  if (field.name === "centerName" && /^(?:Information|Code)\b/i.test(value)) return;
  if (/^[-–—0.]+$/.test(value)) return; // "-" or "0" is a placeholder, not a value
  if (field.type === "date" || field.type === "datetime-local") {
    const datePart = value.match(/\d{4}[/-]\d{2}[/-]\d{2}|\d{1,2}[/. -](?:\d{1,2}|[A-Za-z]{3,9})[/. ,-]+\d{4}/)?.[0];
    if (!datePart) return;
    let date = normalizeDate(datePart.replace(/[A-Za-z]{4,9}/g, month => month.slice(0, 3)));
    if (!date || !isValidISODate(date)) {
      // Month-first dates ("1/31/2026") are only accepted when day-first is impossible.
      const mdy = datePart.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
      date = mdy ? normalizeDate(`${mdy[2]}/${mdy[1]}/${mdy[3]}`) : "";
      if (!date || !isValidISODate(date)) return;
    }
    if (field.type === "date") return date;
    const time = value.match(/(?:^|[T\s])([01]?\d|2[0-3]):([0-5]\d)\b\s*(AM|PM)?/i);
    if (!time) return; // Do not invent a departure time.
    let hour = Number(time[1]);
    if (time[3]) {
      if (hour < 1 || hour > 12) return;
      hour = hour % 12 + (time[3].toUpperCase() === "PM" ? 12 : 0);
    }
    return `${date}T${String(hour).padStart(2, "0")}:${time[2]}`;
  }
  if (field.type === "number") {
    const numeric = value.replace(/(?:BDT|TK|USD|SAR|AED|৳)/gi, "").replace(/,/g, "").trim();
    if (!/^\d+(?:\.\d{1,2})?$/.test(numeric)) return;
    return numeric;
  }
  if (field.type === "select") {
    // Exact normalized values only: UNFIT must never match FIT, or Unapproved Approved.
    return field.options?.find(option => canonical(option) === canonical(value));
  }
  return value;
}


const COUNTRIES = ["Bangladesh", "India", "Pakistan", "Nepal", "Sri Lanka", "Philippines", "Indonesia", "Saudi Arabia", "United Arab Emirates", "Qatar", "Kuwait", "Oman", "Bahrain", "Egypt", "Jordan"];
const DATE_TOKEN = /\b(?:\d{4}-\d{2}-\d{2}|\d{1,2}[/. -](?:\d{1,2}|[A-Za-z]{3,9})[/. -]\d{4})\b/g;

/** Values of a "labels row / values row" pair: split by wide gaps, then by tokens, then by field type (dates, leading country). */
function splitRowValues(line: string, fields: WorkflowOCRField[]): string[] | undefined {
  const n = fields.length;
  const wide = line.split(/\s{2,}|\t/).map(v => v.trim()).filter(Boolean);
  if (wide.length === n) return wide;
  const tokens = line.split(/\s+/).filter(Boolean);
  if (tokens.length === n) return tokens;
  const isDate = (f: WorkflowOCRField) => f.type === "date" || f.type === "datetime-local";
  const dates = line.match(DATE_TOKEN) || [];
  const dateFields = fields.filter(isDate);
  const textFields = fields.filter(f => !isDate(f));
  if (dateFields.length && dates.length === dateFields.length) {
    const rest = line.replace(DATE_TOKEN, " ").replace(/\s+/g, " ").trim();
    let di = 0;
    if (textFields.length === 0) return dateFields.map(() => dates[di++]);
    if (textFields.length === 1) return fields.map(f => isDate(f) ? dates[di++] : rest);
    const parts = rest.split(/\s+/).filter(Boolean);
    if (parts.length === textFields.length) { let ti = 0; return fields.map(f => isDate(f) ? dates[di++] : parts[ti++]); }
  }
  if (n === 2 && fields[0].name === "testCountry") {
    const country = COUNTRIES.find(c => new RegExp(`^${c}\\b`, "i").test(line));
    if (country) return [country, line.slice(country.length).trim()];
  }
  return undefined;
}

/** Read explicitly labelled values. Missing fields remain untouched. */
export function parseWorkflowText(text: string, fields: WorkflowOCRField[]): Record<string, string> {
  const result: Record<string, string> = {};
  const labelsFor = (field: WorkflowOCRField) => [...new Set([
    field.label.replace(/\s*\([^)]*\)/g, "").replace(/[*🔤🔢📅📋]/gu, "").trim(),
    ...(field.aliases || []),
    ...(aliases[field.name] || []),
    field.name.startsWith("field_") ? "" : field.name.replace(/([a-z])([A-Z])/g, "$1 $2"),
  ])].filter(Boolean).sort((a, b) => b.length - a.length);
  const allLabels = fields.flatMap(labelsFor);
  const columnBoundary = new RegExp(`\\s{2,}(?=(?:${allLabels.map(escapeRegex).join("|")})\\s*[:：=])`, "gi");
  let lines = text.replace(/\r/g, "").split("\n").flatMap(line => line.split(columnBoundary)).map(line => line.trim()).filter(Boolean);
  // Report layouts print several labels on one line with their values on the next ("Medical test at   Medical center" / "Bangladesh   AL-NAHIYAN ...").
  const owner = new Map<string, WorkflowOCRField>();
  for (const field of fields) for (const label of labelsFor(field)) if (!owner.has(canonical(label))) owner.set(canonical(label), field);
  const rowLabels = [...owner.keys()].map(k => k.split(" ").map(escapeRegex).join("\\s+")).sort((x, y) => y.length - x.length);
  if (rowLabels.length) {
    const rowRe = new RegExp(`(?<![A-Za-z])(?:${rowLabels.join("|")})(?![A-Za-z])`, "gi");
    for (let i = 0; i < lines.length - 1; i++) {
      const found = [...lines[i].matchAll(rowRe)];
      if (found.length < 2) continue;
      if (lines[i].replace(rowRe, "").replace(/[\s:：=|]+/g, "")) continue; // the line must hold nothing but labels
      const rowFields = found.map(m => owner.get(canonical(m[0]))!);
      if (new Set(rowFields).size !== rowFields.length) continue;
      const values = splitRowValues(lines[i + 1], rowFields);
      if (!values) continue;
      rowFields.forEach((field, index) => {
        const normalized = normalizeWorkflowValue(values[index], field);
        if (normalized !== undefined && result[field.name] === undefined) result[field.name] = normalized;
      });
      i++;
    }
  }
  // Portals print "Label value  Label value" side by side; break such lines apart at every long label so each pair stands alone.
  const splitLabels = [...new Set(allLabels.filter(l => canonical(l).length >= 8))].sort((x, y) => y.length - x.length);
  if (splitLabels.length) {
    const splitter = new RegExp(`\\s+(?=(?:${splitLabels.map(escapeRegex).join("|")})(?![A-Za-z])\\s*[^\\s:：=])`, "i");
    lines = lines.flatMap(line => line.split(splitter).map(part => part.trim()).filter(Boolean));
  }
  for (const field of fields) {
    if (result[field.name] !== undefined) continue;
    const consumed = new Set<number>(); // a longer label already claimed this line ("Sponsor Name 0"), so a shorter alias must not re-read it
    for (const label of labelsFor(field)) {
      const pattern = new RegExp(`^(?:\\d{1,2}[.)]\\s*)?(?:[^\\sA-Za-z0-9]{1,2}\\s*|[A-Za-z]{1,2}\\s+)?${escapeRegex(label).replace(/\s+/g, "\\s+")}\\.?(?:\\s*[:：=|]\\s*|\\s+|$)(.*)$`, "i");
      for (let i = 0; i < lines.length; i++) {
        if (consumed.has(i)) continue;
        const match = lines[i].match(pattern);
        if (!match) continue;
        consumed.add(i);
        let value = match[1].trim();
        if (!value && lines[i + 1] && !allLabels.some(l => canonical(lines[i + 1]).startsWith(canonical(l)))) value = lines[i + 1];
        // Stop before another labelled column on the same line.
        value = value.split(/\s{2,}|\t|\s+\|\s+/)[0];
        if (field.extractor === "multiline") {
          // Values that wrap onto the next line(s), up to the next numbered question or label.
          for (let k = i + 1; k <= i + 2 && k < lines.length; k++) {
            const next = lines[k];
            if (next.length < 6 || /^\W*\d{1,2}\s*[.,)]/.test(next) || allLabels.some(l => canonical(next).startsWith(canonical(l)))) break;
            value = `${value} ${next}`.trim();
          }
        }
        if (field.nth !== undefined && (field.type === "date" || field.type === "datetime-local")) {
          value = (value.match(DATE_TOKEN) || [])[field.nth] ?? "";
        }
        const normalized = normalizeWorkflowValue(value, field);
        if (normalized !== undefined) { result[field.name] = normalized; break; }
      }
      if (result[field.name] !== undefined) break;
    }
  }
  // Fixed-layout readers (fields opt in with extractor = "ruInvitation.<key>").
  if (fields.some(field => field.extractor?.startsWith("ruInvitation."))) {
    const invitation = extractRussianInvitation(text);
    for (const field of fields) {
      const key = field.extractor?.startsWith("ruInvitation.") ? field.extractor.slice("ruInvitation.".length) as RuInvitationKey : undefined;
      const raw = key ? invitation[key] : undefined;
      const value = raw !== undefined ? normalizeWorkflowValue(raw, field) : undefined;
      if (value !== undefined) result[field.name] = value;
    }
  }
  // Police clearance certificates state the station and district inside a sentence, not as labelled rows.
  const names = new Set(fields.map(f => f.name));
  const flat = text.replace(/\r/g, "").replace(/\s+/g, " ");
  if (names.has("applicationNumber") && result.applicationNumber === undefined) {
    const ref = flat.match(/\bRef\.?\s*No\.?\s*:?\s*([A-Z0-9][A-Z0-9/-]{3,})/i)?.[1];
    if (ref) result.applicationNumber = ref;
  }
  if (names.has("issueDate") && result.issueDate === undefined) {
    const dated = flat.match(/\bDated\s*:?\s*(\d{1,2}[ /.-][A-Za-z]{3,9}[ /.-]\d{2,4}|\d{1,2}[/.-]\d{1,2}[/.-]\d{4})/i)?.[1];
    const issueField = fields.find(f => f.name === "issueDate");
    const normalized = dated && issueField ? normalizeWorkflowValue(dated, issueField) : undefined;
    if (normalized) result.issueDate = normalized;
  }
  if (names.has("policeStation") && result.policeStation === undefined) {
    const station = flat.match(/P\/S\s*:?\s*([A-Za-z][A-Za-z .'-]{1,40}?)(?=\s*[,;]|\s+District\b)/i)?.[1] || flat.match(/\b([A-Z][a-z]+(?: [A-Z][a-z]+)?) Police Station\b/)?.[1];
    if (station) result.policeStation = station.trim();
  }
  if (names.has("policeDistrict") && result.policeDistrict === undefined) {
    const district = flat.match(/\bDistrict\s*:?\s*([A-Za-z][A-Za-z'-]{2,30})/i)?.[1];
    if (district) result.policeDistrict = district;
  }
  if (names.has("result") && result.result === undefined && /no adverse information/i.test(flat)) result.result = "Clear / Verified";
  if (fields.some(field => ["centerName", "centerCode", "testCountry", "reportNumber"].includes(field.name))) {
    const medical = extractMedicalReport(text);
    for (const field of fields) {
      if (field.name === "nationality") {
        delete result.nationality;
        if (medical.nationality) result.nationality = medical.nationality;
      } else if (field.name === "result") {
        delete result.result;
        const value = medical.result && normalizeWorkflowValue(medical.result, field);
        if (value) result.result = value;
      } else if (medical[field.name]) {
        const value = normalizeWorkflowValue(medical[field.name], field);
        if (value && (field.name !== "centerName" || !result.centerName)) result[field.name] = value;
      }
    }
    if (result.centerName) {
      const index = lines.findIndex(line => line.includes(result.centerName));
      const continuation = lines[index + 1];
      if (index >= 0 && /&$/.test(result.centerName) && /^(?:MEDICAL|DIAGNOSTIC|HEALTH)\b/i.test(continuation || "") && !/(?:code|date|information)/i.test(continuation)) result.centerName += " " + continuation.trim();
    }
  }
  if (fields.some(field => field.name === "flightNumber") && fields.some(field => field.name === "departureDate")) {
    const itinerary = extractFlightItinerary(text);
    for (const field of fields) {
      const raw = itinerary[field.name];
      const value = raw && normalizeWorkflowValue(raw, field);
      if (value) result[field.name] = value;
    }
  }
  return result;
}
