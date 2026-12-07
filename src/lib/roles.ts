export const APP_ROLES = {
  SUPER_ADMIN: "Super Administrator",
  PROCESSING_OFFICER: "Processing Officer",
  ACCOUNTS: "Accounts & Cashier",
  CALL_CENTER: "Office Operations",
  AGENT: "Agent Partner",
} as const;

export type AppRole = keyof typeof APP_ROLES | "CUSTOM";

// Existing accounts keep their role identity and grants during the display rename.
export const officeRoleNames = [
  APP_ROLES.CALL_CENTER,
  "Office Operations",
  "Call Center",
  "Call Center Officer",
  "Front Desk",
  "Front Desk & Call Center",
] as const;
export const agentRoleNames = ["AGENT", APP_ROLES.AGENT, "Agent Portal", "Agent"] as const;

export const allModuleIds = [
  "dashboard",
  "call-center",
  "passport-handover",
  "embassy-submission",
  "expiry-tracker",
  "ksa",
  "dubai",
  "other-country",
  "office-vendor",
  "agents",
  "payment-collection",
  "document",
  "tutorials",
  "country-setup",
  "registration",
  "accounts",
  "documents",
  "flights",
  "partners",
  "exceptions",
  "notifications",
  "master-data",
  "common",
] as const;

export const operationalModuleIds = allModuleIds;

const superAdminAliases = ["super_admin", "super administrator"];
const agentAliases = ["agent", "agent partner", "agent portal"];
const accountsAliases = ["accounts", "accounts & cashier", "accountant", "cashier", "accounts and cashier"];
const callCenterAliases = [
  "call_center",
  "call center",
  "call center officer",
  "office operations",
  "front desk",
  "front desk officer",
  "front desk & call center",
  "front desk and call center",
  "data entry / front desk",
];
const processingOfficerAliases = [
  "processing_officer",
  "processing officer",
  "processing manager",
  "visa officer",
  "visa processing officer",
  "processing manager 2",
];

export function toAppRole(roleName?: string): AppRole {
  if (!roleName) return "CUSTOM";
  const name = roleName.trim();
  const lower = name.toLowerCase();
  if (name === "SUPER_ADMIN" || name === APP_ROLES.SUPER_ADMIN || superAdminAliases.includes(lower)) return "SUPER_ADMIN";
  if (agentRoleNames.some((n) => n === name) || agentAliases.includes(lower)) return "AGENT";
  if (name === "ACCOUNTS" || accountsAliases.includes(lower)) return "ACCOUNTS";
  if (name === "CALL_CENTER" || officeRoleNames.some((n) => n === name) || callCenterAliases.includes(lower)) return "CALL_CENTER";
  if (name === "PROCESSING_OFFICER" || processingOfficerAliases.includes(lower)) return "PROCESSING_OFFICER";
  return "CUSTOM";
}

export function roleLabel(role?: AppRole | string) {
  if (!role) return "Staff Role";
  if (role === "SUPER_ADMIN" || role === "Super Administrator") return "Super Administrator";
  if (role === "AGENT" || role === "Agent Partner" || role === "Agent") return "Agent Partner (Portal)";
  if (role === "PROCESSING_OFFICER" || role === "Processing Officer") return "Processing Officer";
  if (role === "ACCOUNTS" || role === "Accounts & Cashier") return "Accounts & Cashier";
  if (role === "CALL_CENTER" || role === "Call Center" || role === "Call Center Officer" || role === "Office Operations" || role === "Front Desk & Call Center" || role === "Front Desk") return "Office Operations";
  return role;
}

export function roleHome(roleOrName?: AppRole | string) {
  const r = typeof roleOrName === "string" ? toAppRole(roleOrName) : roleOrName;
  if (r === "AGENT") return "/portal/agent";
  return "/dashboard";
}

export function moduleIdsForRole(roleOrName?: AppRole | string): readonly string[] {
  return toAppRole(roleOrName) === "SUPER_ADMIN" ? allModuleIds : [];
}

export function isRole(roleName: string, ...allowed: AppRole[]) {
  const role = toAppRole(roleName);
  return allowed.includes(role);
}
