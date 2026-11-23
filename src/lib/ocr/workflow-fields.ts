import { normalizeDate, isValidISODate } from "./viz.ts";

export type WorkflowOCRField = {
  name: string;
  label: string;
  type: "text" | "number" | "date" | "datetime-local" | "select";
  options?: string[];
};

const aliases: Record<string, string[]> = {
  centerName: ["Medical Center", "Medical Centre", "Examination Center", "Center Name"],
  result: ["Medical Result", "Fitness Status", "Fitness", "Result", "PCC Result"],
  fitCardNumber: ["Fit Card Number", "Fit Card No", "Certificate Number", "Card Number", "Card No"],
  fitCardStatus: ["Fit Card Status", "Fit Status", "Fitness Status", "Medical Status", "Result"],
  fitCardOffice: ["Fit Card Office", "Office", "Branch Office", "Branch"],
  testDate: ["Medical Test Date", "Examination Date", "Date of Examination", "Test Date"],
  applicationNumber: ["Application Number", "Application No", "Reference No", "PCC Number"],
  applicationNo: ["Application No", "Application Number", "MOHRE Application No"],
  applicationDate: ["Application Date", "Date of Application"],
  issueDate: ["Issue Date", "Date of Issue", "Issued On"],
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
  pnr: ["PNR", "Booking Reference", "Reservation Code", "Ticket Number", "Ticket No"],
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
  if (!value || value.length > 500) return;
  if (field.type === "date" || field.type === "datetime-local") {
    const datePart = value.match(/\d{4}[/-]\d{2}[/-]\d{2}|\d{1,2}[/. -](?:\d{1,2}|[A-Za-z]{3,9})[/. ,-]+\d{4}/)?.[0];
    if (!datePart) return;
    const date = normalizeDate(datePart.replace(/[A-Za-z]{4,9}/g, month => month.slice(0, 3)));
    if (!date || !isValidISODate(date)) return;
    if (field.type === "date") return date;
    const time = value.match(/\b([01]?\d|2[0-3]):([0-5]\d)\b\s*(AM|PM)?/i);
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

/** Read explicitly labelled values. Missing fields remain untouched. */
export function parseWorkflowText(text: string, fields: WorkflowOCRField[]): Record<string, string> {
  const result: Record<string, string> = {};
  const labelsFor = (field: WorkflowOCRField) => [...new Set([
    field.label.replace(/\s*\([^)]*\)/g, "").replace(/[*🔤🔢📅📋]/gu, "").trim(),
    ...(aliases[field.name] || []),
    field.name.startsWith("field_") ? "" : field.name.replace(/([a-z])([A-Z])/g, "$1 $2"),
  ])].filter(Boolean).sort((a, b) => b.length - a.length);
  const allLabels = fields.flatMap(labelsFor);
  const columnBoundary = new RegExp(`\\s{2,}(?=(?:${allLabels.map(escapeRegex).join("|")})\\s*[:：=])`, "gi");
  const lines = text.replace(/\r/g, "").split("\n").flatMap(line => line.split(columnBoundary)).map(line => line.trim()).filter(Boolean);
  for (const field of fields) {
    for (const label of labelsFor(field)) {
      const pattern = new RegExp(`^${escapeRegex(label).replace(/\s+/g, "\\s+")}(?:\\s*[:：=|]\\s*|\\s+|$)(.*)$`, "i");
      for (let i = 0; i < lines.length; i++) {
        const match = lines[i].match(pattern);
        if (!match) continue;
        let value = match[1].trim();
        if (!value && lines[i + 1] && !allLabels.some(l => canonical(lines[i + 1]).startsWith(canonical(l)))) value = lines[i + 1];
        // Stop before another labelled column on the same line.
        value = value.split(/\s{2,}|\t|\s+\|\s+/)[0];
        const normalized = normalizeWorkflowValue(value, field);
        if (normalized !== undefined) { result[field.name] = normalized; break; }
      }
      if (result[field.name] !== undefined) break;
    }
  }
  return result;
}
