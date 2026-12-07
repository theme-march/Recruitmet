import {
  CreditCard,
  FileCheck,
  FileText,
  Globe,
  GraduationCap,
  Plane,
  ShieldCheck,
  Building2,
  Sparkles,
  Calendar,
  MapPin,
  UserCheck,
  Receipt,
  Paperclip,
  FileSignature,
  IdCard,
} from "lucide-react";

export type MasterStageCode =
  | "PASSPORT"
  | "MEDICAL"
  | "FIT_CARD"
  | "PCC"
  | "TAKAMUL"
  | "MOFA"
  | "LABOR_APPROVAL"
  | "VISA_STAMPING"
  | "PAYMENT"
  | "MANPOWER"
  | "FLIGHT";

export interface MasterStageDefinition {
  code: MasterStageCode;
  id: string; // Used in candidate file processing (e.g. "Passport Entry", "Medical", etc.)
  label: string;
  subtitle: string;
  description: string;
  iconName: string;
  required?: boolean; // Cannot be disabled (e.g. Passport & Flight)
  defaultActiveIn: string[]; // e.g. ["SAUDI", "DUBAI", "EUROPE", "GENERAL"]
}

export const MASTER_STAGES: MasterStageDefinition[] = [
  {
    code: "PASSPORT",
    id: "Passport Entry",
    label: "Passport",
    subtitle: "Entry & Expiry",
    description: "Passport number, issue/expiry dates, bio page scan & validity verification.",
    iconName: "FileText",
    required: true,
    defaultActiveIn: ["SAUDI", "DUBAI", "EUROPE", "GENERAL"],
  },
  {
    code: "MEDICAL",
    id: "Medical",
    label: "Medical",
    subtitle: "Fit Result & Bio",
    description: "GAMCA / General health check, chest X-Ray, blood test & fitness test verification.",
    iconName: "ShieldCheck",
    defaultActiveIn: ["SAUDI", "DUBAI", "EUROPE", "GENERAL"],
  },
  {
    code: "FIT_CARD",
    id: "Fit Card",
    label: "Fit Card",
    subtitle: "Medical Fit Card",
    description: "Medical fit card issuance, GAMCA slip update, physical card delivery & fitness verification.",
    iconName: "IdCard",
    defaultActiveIn: ["SAUDI", "DUBAI", "EUROPE", "GENERAL"],
  },
  {
    code: "PCC",
    id: "Police Clearance",
    label: "Police PCC",
    subtitle: "Clearance Cert",
    description: "Police verification certificate (180 days validity) & criminal check clearance.",
    iconName: "ShieldCheck",
    defaultActiveIn: ["SAUDI", "EUROPE", "GENERAL"],
  },
  {
    code: "PAYMENT",
    id: "Payment",
    label: "Payment",
    subtitle: "Deposits & Fee",
    description: "First & second payment deposits, money receipts & candidate financial ledger.",
    iconName: "CreditCard",
    defaultActiveIn: ["SAUDI", "DUBAI", "EUROPE", "GENERAL"],
  },
  {
    code: "TAKAMUL",
    id: "Takamul",
    label: "Takamul",
    subtitle: "SVP Skill Test",
    description: "Skill verification program (SVP) test certification for technical professions in KSA.",
    iconName: "GraduationCap",
    defaultActiveIn: ["SAUDI"],
  },
  {
    code: "MOFA",
    id: "Mofa",
    label: "Visa / MOFA",
    subtitle: "Embassy Stamp",
    description: "MOFA number allocation, Enjaz authorization & Saudi Embassy electronic stamping.",
    iconName: "Globe",
    defaultActiveIn: ["SAUDI"],
  },
  {
    code: "LABOR_APPROVAL",
    id: "Approval Application",
    label: "Labor Approval",
    subtitle: "Offer & MOHRE",
    description: "MOHRE electronic work permit offer, quota verification & labor pre-approval letter.",
    iconName: "FileCheck",
    defaultActiveIn: ["DUBAI", "EUROPE"],
  },
  {
    code: "VISA_STAMPING",
    id: "E-Visa Stamping",
    label: "Visa Stamping",
    subtitle: "Entry & E-Visa",
    description: "Electronic entry visa issuance, VFS embassy submission & permit copy receipt.",
    iconName: "Globe",
    defaultActiveIn: ["DUBAI", "EUROPE", "GENERAL"],
  },
  {
    code: "MANPOWER",
    id: "Manpower",
    label: "Manpower",
    subtitle: "BMET Smart Card",
    description: "Bureau of Manpower, Employment and Training (BMET) government clearance smart card.",
    iconName: "FileCheck",
    defaultActiveIn: ["SAUDI", "DUBAI", "EUROPE", "GENERAL"],
  },
  {
    code: "FLIGHT",
    id: "Flight",
    label: "Flight",
    subtitle: "Ticket & Depart",
    description: "Flight itinerary booking, PNR ticket issuance, airport briefing & candidate departure.",
    iconName: "Plane",
    required: true,
    defaultActiveIn: ["SAUDI", "DUBAI", "EUROPE", "GENERAL"],
  },
];

/**
 * Extra one-click stage presets (named after the usual document folders of a candidate file).
 * Passport, Medicals and Flight already exist as master stages above. These presets only prefill
 * the "Add Recruitment Stage" form; the saved stage is a normal custom stage.
 */
export interface PresetField {
  label: string;
  type: "text" | "number" | "textarea" | "date" | "file" | "select";
  placeholder?: string;
  required?: boolean;
  options?: string; // comma-separated, for "select"
  ocrAliases?: string[]; // printed labels on the source document (OCR auto-fill)
  ocrNth?: number; // nth date of a "from - to" value
  ocrExtractor?: string; // fixed-layout reader, e.g. "ruInvitation.entryFrom"
}

export interface StagePreset {
  key: string;
  label: string;
  subtitle: string;
  description: string;
  iconName: string;
  /** Ready-made "Custom Processing Form Fields", modelled on the real documents of each folder. */
  fields: PresetField[];
}

const YES_NO = "Yes, No";
const ENTRIES = "Single, Double, Multiple";

const ru = (key: string) => ({ ocrExtractor: `ruInvitation.${key}` });

export const STAGE_PRESETS: StagePreset[] = [
  {
    key: "INVITATION_LETTER", label: "Invitation Letter", subtitle: "Sponsor Invitation",
    description: "Electronic invitation from the sponsor / migration authority received, verified and filed for the visa application. Upload the invitation and press OCR Auto-fill.",
    iconName: "FileSignature",
    fields: [
      { label: "Invitation number", type: "text", placeholder: "e.g. 4025002I6002310", required: true, ...ru("number") },
      { label: "Invited by (company)", type: "text", placeholder: "Host company name", required: true, ...ru("invitedBy") },
      { label: "Company address", type: "textarea", placeholder: "Full host company address", ...ru("address") },
      { label: "Entry from", type: "date", required: true, ...ru("entryFrom") },
      { label: "Stay until", type: "date", required: true, ...ru("stayUntil") },
      { label: "Duration of stay (days)", type: "number", placeholder: "e.g. 90", ...ru("days") },
      { label: "Issuing authority", type: "text", placeholder: "e.g. Migration Department, Kaluga Region", ...ru("authority") },
      { label: "Place of visa issuance", type: "text", placeholder: "e.g. Dhaka", ...ru("place") },
      { label: "Invitation letter copy", type: "file" },
    ],
  },
  {
    key: "ONLINE_VISA_FORM", label: "Online Visa Application Form", subtitle: "Visa Form",
    description: "Online visa application form filled, submitted to the embassy and the confirmation copy saved. Upload the form and press OCR Auto-fill.",
    iconName: "FileText",
    fields: [
      { label: "Application No (website)", type: "text", placeholder: "e.g. 46182256", required: true, ocrAliases: ["Application No (web-site)"] },
      { label: "Application date", type: "date", required: true, ocrAliases: ["The date of processing"] },
      { label: "Purpose of visit", type: "select", options: "Work, Business, Tourist, Study, Private", required: true },
      { label: "Category and type of visa", type: "text", placeholder: "e.g. Common for job" },
      { label: "Number of entries", type: "select", options: ENTRIES },
      { label: "Date of arrival", type: "date", required: true, ocrAliases: ["Date of arrival and departure"], ocrNth: 0 },
      { label: "Date of departure", type: "date", required: true, ocrAliases: ["Date of arrival and departure"], ocrNth: 1 },
      { label: "Host company name", type: "text", required: true, ocrAliases: ["Company name"] },
      { label: "Host company TIN", type: "text", ocrAliases: ["TIN"] },
      { label: "Invitation No", type: "text" },
      { label: "Host company address", type: "textarea", ocrAliases: ["Address"] },
      { label: "Route of journey (destination points)", type: "text", placeholder: "e.g. Kaluga", ocrAliases: ["Route of journey (destination"] },
      { label: "Application form copy", type: "file" },
    ],
  },
  {
    key: "BIOMETRIC", label: "Biometric", subtitle: "Fingerprint / Biometric",
    description: "Fingerprint biometric appointment completed. Choose Yes or No and upload the biometric slip or receipt.",
    iconName: "UserCheck",
    fields: [
      { label: "Biometric done", type: "select", options: YES_NO, required: true },
      { label: "Biometric slip / receipt", type: "file" },
    ],
  },
  {
    key: "PHOTO", label: "Photo", subtitle: "Passport Photo",
    description: "Passport-size photo taken to embassy specification (background, size, face position) and verified.",
    iconName: "UserCheck",
    fields: [
      { label: "Photo file", type: "file", required: true },
      { label: "Photo size", type: "text", placeholder: "e.g. 35 x 45 mm" },
      { label: "Background colour", type: "select", options: "White, Light grey, Light blue, Other" },
      { label: "Photo taken on", type: "date" },
      { label: "Remarks", type: "textarea", placeholder: "Anything the embassy should know about this photo" },
    ],
  },
  {
    key: "QUESTIONNAIRE", label: "Questionnaire", subtitle: "Applicant Questionnaire",
    description: "Applicant questionnaire completed, signed and checked for consistency with passport details. Upload the scan and press OCR Auto-fill.",
    iconName: "FileCheck",
    fields: [
      { label: "Marital status", type: "select", options: "Single (never married), Married, Divorced, Separated, Widowed", required: true },
      { label: "Spouse's full name", type: "text", placeholder: "N/A if not married", ocrAliases: ["Spouse's full name", "Spouse’s full name"] },
      { label: "Father's full name", type: "text", required: true, ocrAliases: ["Your father's full name", "Your father’s full name"] },
      { label: "Mother's full name", type: "text", required: true, ocrAliases: ["Your mother's full name", "Your mother’s full name"] },
      { label: "Permanent address, phone, e-mail", type: "textarea", required: true, ocrAliases: ["Your permanent address, phone and fax number, E-mail", "Your permanent address"], ocrExtractor: "multiline" },
      { label: "Place of work / study and present position", type: "text", ocrAliases: ["Place of work or study, present position"] },
      { label: "Host organization to visit", type: "text", required: true, ocrAliases: ["Name of host organization you intend to visit"], ocrExtractor: "multiline" },
      { label: "Itinerary (places of visit)", type: "text", placeholder: "e.g. Kaluga", ocrAliases: ["Itinerary (places of visit)"] },
      { label: "Signed questionnaire copy", type: "file" },
    ],
  },
  {
    key: "WORK_PERMIT", label: "Work Permit", subtitle: "Permit Approval",
    description: "Work permit / electronic entry invitation approved by the authority and the permit copy received. Upload the permit and press OCR Auto-fill.",
    iconName: "IdCard",
    fields: [
      { label: "Permit / invitation number", type: "text", placeholder: "e.g. 4025002I6002310", required: true, ...ru("number") },
      { label: "Category and type of visa", type: "text", placeholder: "e.g. Ordinary work [OR]", ...ru("visaType") },
      { label: "Number of entries", type: "select", options: ENTRIES, ...ru("entries") },
      { label: "Purpose of entry", type: "text", placeholder: "e.g. Labour activity", ...ru("purpose") },
      { label: "Entry from", type: "date", required: true, ...ru("entryFrom") },
      { label: "Stay until", type: "date", required: true, ...ru("stayUntil") },
      { label: "Duration of stay (days)", type: "number", placeholder: "e.g. 90", ...ru("days") },
      { label: "Place of visa issuance", type: "text", placeholder: "e.g. Dhaka", ...ru("place") },
      { label: "Employer / inviting party", type: "text", required: true, ...ru("invitedBy") },
      { label: "Work permit copy", type: "file", required: true },
    ],
  },
];

export interface PipelineTemplate {
  id: string;
  name: string;
  badge: string;
  flag: string;
  description: string;
  stageCodes: MasterStageCode[];
}

export const PIPELINE_TEMPLATES: Record<string, PipelineTemplate> = {
  SAUDI: {
    id: "SAUDI",
    name: "Saudi Arabia (KSA Visa & MOFA)",
    badge: "8-Stage KSA",
    flag: "🇸🇦",
    description: "Full Saudi recruitment pipeline including Takamul SVP Skill Test & MOFA Embassy Stamping.",
    stageCodes: ["PASSPORT", "MEDICAL", "PCC", "PAYMENT", "TAKAMUL", "MOFA", "MANPOWER", "FLIGHT"],
  },
  DUBAI: {
    id: "DUBAI",
    name: "Dubai / UAE (Labor & Immigration)",
    badge: "7-Stage Dubai",
    flag: "🇦🇪",
    description: "UAE immigration flow with MOHRE Labor Approval & Electronic Entry Visa.",
    stageCodes: ["PASSPORT", "MEDICAL", "PAYMENT", "LABOR_APPROVAL", "VISA_STAMPING", "MANPOWER", "FLIGHT"],
  },
  EUROPE: {
    id: "EUROPE",
    name: "European Work Permit Pipeline",
    badge: "8-Stage Europe",
    flag: "🇪🇺",
    description: "European work permit letter (AJOFM/IGI), PCC & Embassy VFS processing for Romania, Italy, Poland.",
    stageCodes: ["PASSPORT", "MEDICAL", "PCC", "LABOR_APPROVAL", "PAYMENT", "VISA_STAMPING", "MANPOWER", "FLIGHT"],
  },
  GENERAL: {
    id: "GENERAL",
    name: "General Overseas Pipeline",
    badge: "4-Stage General",
    flag: "🌐",
    description: "Passport, Medical, Payment and Flight. After creating a country you can add, edit or remove stages for that country only.",
    stageCodes: ["PASSPORT", "MEDICAL", "PAYMENT", "FLIGHT"],
  },
};

export function getStageIcon(iconName: string) {
  switch (iconName) {
    case "FileText":
      return FileText;
    case "ShieldCheck":
      return ShieldCheck;
    case "CreditCard":
      return CreditCard;
    case "GraduationCap":
      return GraduationCap;
    case "Globe":
      return Globe;
    case "FileCheck":
      return FileCheck;
    case "Plane":
      return Plane;
    case "Building2":
      return Building2;
    case "Sparkles":
      return Sparkles;
    case "Calendar":
      return Calendar;
    case "MapPin":
      return MapPin;
    case "UserCheck":
      return UserCheck;
    case "Receipt":
      return Receipt;
    case "Paperclip":
      return Paperclip;
    case "FileSignature":
      return FileSignature;
    case "IdCard":
      return IdCard;
    default:
      return FileText;
  }
}

export function getDefaultStagesForCountry(_countryName: string, workflowType?: string) {
  // Every new destination starts from the single General pipeline (Passport, Medical, Payment, Flight).
  // Countries created earlier keep their stored stages; an explicit legacy workflowType is still honoured here.
  const templateKey = workflowType && PIPELINE_TEMPLATES[workflowType] ? workflowType : "GENERAL";

  const template = PIPELINE_TEMPLATES[templateKey] || PIPELINE_TEMPLATES.GENERAL;

  return template.stageCodes.map((code, idx) => {
    const def = MASTER_STAGES.find((s) => s.code === code)!;
    return {
      code: def.code,
      id: def.id,
      stepNo: idx + 1,
      label: def.label,
      subtitle: def.subtitle,
      description: def.description,
      iconName: def.iconName,
      icon: getStageIcon(def.iconName),
      active: true,
      required: Boolean(def.required),
    };
  });
}

export const FLAG_MAP: Record<string, string> = {
  sa: "🇸🇦",
  ksa: "🇸🇦",
  ae: "🇦🇪",
  uae: "🇦🇪",
  dxb: "🇦🇪",
  qa: "🇶🇦",
  kw: "🇰🇼",
  om: "🇴🇲",
  bh: "🇧🇭",
  my: "🇲🇾",
  sg: "🇸🇬",
  ro: "🇷🇴",
  it: "🇮🇹",
  pl: "🇵🇱",
  jp: "🇯🇵",
  hr: "🇭🇷",
  ca: "🇨🇦",
  mv: "🇲🇻",
  bd: "🇧🇩",
  in: "🇮🇳",
  other: "🌐",
};

import { resolveCountryFlagEmoji } from "./country-data.ts";

export function getCountryFlagEmoji(code?: string | null, name?: string | null, explicitFlag?: string | null): string {
  return resolveCountryFlagEmoji(code, name, explicitFlag);
}


/** Fill in OCR hints for saved custom fields that were created from a preset before the hints existed. */
export function withPresetOcrHints<T extends { label?: string; ocrAliases?: string[]; ocrNth?: number; ocrExtractor?: string }>(field: T): T {
  const label = String(field.label || "").trim().toLowerCase();
  for (const preset of STAGE_PRESETS) {
    const match = preset.fields.find((f) => f.label.toLowerCase() === label && (f.ocrAliases || f.ocrExtractor));
    if (match) {
      return {
        ...field,
        ...(!field.ocrAliases && match.ocrAliases ? { ocrAliases: match.ocrAliases } : {}),
        ...(field.ocrNth === undefined && match.ocrNth !== undefined ? { ocrNth: match.ocrNth } : {}),
        ...(!field.ocrExtractor && match.ocrExtractor ? { ocrExtractor: match.ocrExtractor } : {}),
      };
    }
  }
  return field;
}
