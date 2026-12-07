import { AppRole, toAppRole } from "./roles";
import { canonicalModule, canonicalAction } from "./permission-policy";

/**
 * Standard Operational Staff Role Profiles.
 * Explains clear boundaries, capabilities, and business responsibilities.
 */
export interface RoleProfile {
  id: AppRole;
  title: string;
  badge: string;
  badgeColor: string;
  description: string;
  operationalScope: string;
  allowedHighlights: string[];
  restrictedHighlights: string[];
}

export const ROLE_DEFINITIONS: Record<AppRole, RoleProfile> = {
  SUPER_ADMIN: {
    id: "SUPER_ADMIN",
    title: "Super Administrator",
    badge: "Root Authority",
    badgeColor: "#10b981",
    description: "Complete unconstrained access across all system modules, finances, user roles, security policies, and agency operations.",
    operationalScope: "Entire agency operations, executive controls, financial approvals, discount approvals, contract pricing, and staff administration.",
    allowedHighlights: [
      "Unrestricted access across all modules, tables, and settings",
      "Create, edit, approve, and delete any candidate file or partner",
      "Direct package pricing modifications & discount application",
      "Staff role assignment, user provisioning, and system security controls",
      "Financial ledger overview, bank payouts, and audit log inspection",
    ],
    restrictedHighlights: [],
  },
  PROCESSING_OFFICER: {
    id: "PROCESSING_OFFICER",
    title: "Processing Officer",
    badge: "Visa Pipeline Operations",
    badgeColor: "#007aff",
    description: "Oversees overseas candidate files, visa pipelines (Medical, MOFA, Biometrics, Visa Stamping, BMET, Flight), passport handovers, and document verifications.",
    operationalScope: "Assigned candidate desk files, milestone progress tracking, document management, and agent partner coordination.",
    allowedHighlights: [
      "Manage all 10 recruitment & visa workflow stages (Medical, MOFA, Takamul, Biometric, Visa, BMET, Flight)",
      "Process candidate files across all destinations (KSA, Dubai, Oman, Qatar, etc.)",
      "Upload and verify candidate documents in Document Vault",
      "Dispatch and track physical passports in Passport Handover",
      "View partner agents directory and link/assign candidates to agents",
      "Record candidate cash/bank collection deposits and view dues",
      "Request candidate discounts from Super Administrator",
    ],
    restrictedHighlights: [
      "CANNOT create new agent partners (reserved strictly for Super Administrator)",
      "CANNOT delete existing agent partners",
      "CANNOT directly edit contract package rates or apply discounts without approval",
      "CANNOT access system administration or alter staff role permissions",
      "CANNOT delete candidate files from the database",
    ],
  },
  ACCOUNTS: {
    id: "ACCOUNTS",
    title: "Accounts & Cashier",
    badge: "Financial & Ledger",
    badgeColor: "#f59e0b",
    description: "Handles candidate payment collections, money receipts, deposit logging, invoice tracking, refund processing, and financial reporting.",
    operationalScope: "Agency financial ledger, candidate dues & advance tracking, bank reconciliations, and collection vouchers.",
    allowedHighlights: [
      "Full access to Payment Collection desk and financial ledgers",
      "Collect candidate deposits and issue official money receipts",
      "Process verified refunds and ledger reversals",
      "View candidate financial balances and contract dues",
      "Generate and export executive financial reports",
      "View partner agent referral records for commission calculation",
    ],
    restrictedHighlights: [
      "CANNOT process visa pipeline stages (Medical, MOFA, Visa Stamping, etc.)",
      "CANNOT create or delete partner agents",
      "CANNOT alter candidate passport or recruitment dossier data",
      "CANNOT access system administration or staff role controls",
    ],
  },
  CALL_CENTER: {
    id: "CALL_CENTER",
    title: "Office Operations",
    badge: "Candidate Intake & Leads",
    badgeColor: "#8b5cf6",
    description: "Primary point of contact for candidate intake, inquiries, lead qualification, phone call tracking, and interview drive registrations.",
    operationalScope: "Candidate registration, follow-ups, interview schedules, and initial lead conversion.",
    allowedHighlights: [
      "Register new candidates into the agency master database",
      "Log inbound/outbound phone calls, inquiries, and follow-ups",
      "Manage interview schedules, assessment drives, and candidate call lists",
      "Select partner agent referral when registering new candidates",
      "View candidate directories to answer telephone inquiries",
    ],
    restrictedHighlights: [
      "CANNOT process overseas visa stages (Medical, MOFA, Visa Stamping, etc.)",
      "CANNOT collect money, issue receipts, or view financial ledgers",
      "CANNOT create or delete partner agents",
      "CANNOT dispatch or receive passports in Passport Handover",
      "CANNOT alter staff permissions or system configuration",
    ],
  },
  AGENT: {
    id: "AGENT",
    title: "Agent Partner (Portal)",
    badge: "External Partner",
    badgeColor: "#64748b",
    description: "Self-service external portal for registered channel partners and brokers to monitor the live visa status of their referred candidates.",
    operationalScope: "Own agent profile, commission ledger, and real-time status of candidate files linked to this agent.",
    allowedHighlights: [
      "View live visa workflow progress of referred candidates",
      "View personal commission and payment ledger statements",
      "Download candidate status summaries",
    ],
    restrictedHighlights: [
      "CANNOT view candidates referred by other agents or direct agency candidates",
      "CANNOT access agency internal operational desks or employee tools",
      "CANNOT alter candidate records or processing stages",
    ],
  },
  CUSTOM: {
    id: "CUSTOM",
    title: "Custom Staff Role",
    badge: "Custom Access",
    badgeColor: "#6b7280",
    description: "Default fallback role for non-standard staff accounts.",
    operationalScope: "Limited dashboard and view access.",
    allowedHighlights: ["View dashboard"],
    restrictedHighlights: ["All administrative and operational actions restricted"],
  },
};

/**
 * The Canonical Role-Based Access Control (RBAC) Matrix.
 * Single source of truth for all operational authorization in the application.
 */
export const ROLE_PERMISSIONS_MATRIX: Record<AppRole, Record<string, string[]>> = {
  SUPER_ADMIN: {
    "*": ["*"],
  },
  PROCESSING_OFFICER: {
    dashboard: ["read"],
    "call-center": ["read", "edit", "assign"],
    files: ["read", "create", "edit", "assign", "export"],
    document: ["read", "create", "edit", "verify"],
    documents: ["read", "create", "edit", "verify"],
    "passport-handover": ["read", "create", "edit"],
    "embassy-submission": ["read", "create", "edit"],
    flights: ["read", "create", "edit"],
    exceptions: ["read", "hold", "return", "reprocess"],
    "payment-collection": ["read", "create"], // can record payment deposit
    payments: ["read", "create"],
    agents: ["read", "edit", "assign"], // STRICTLY NO "create", NO "delete"
    ksa: ["read", "create", "edit", "assign", "verify"],
    dubai: ["read", "create", "edit", "assign", "verify"],
    "other-country": ["read", "create", "edit", "assign", "verify"],
    tutorials: ["read"],
  },
  ACCOUNTS: {
    dashboard: ["read"],
    "call-center": ["read"],
    files: ["read"],
    "payment-collection": ["read", "create", "edit", "export", "refund"],
    payments: ["read", "create", "edit", "export", "refund"],
    reports: ["read", "export"],
  },
  CALL_CENTER: {
    dashboard: ["read"],
    "call-center": ["read", "create", "edit", "export"],
    registration: ["read", "create", "edit", "export", "assign"],
    interviews: ["read", "create", "edit", "export", "assign"],
    files: ["read"],
    agents: ["read"],
    tutorials: ["read"],
  },
  AGENT: {
    agents: ["read"],
    files: ["read"],
  },
  CUSTOM: {
    dashboard: ["read"],
    tutorials: ["read"],
  },
};

const SYSTEM_MODULE_IDS = [
  "dashboard",
  "call-center",
  "registration",
  "office-vendor",
  "agents",
  "payment-collection",
  "document",
  "passport-handover",
  "embassy-submission",
  "country-setup",
  "tutorials",
  "files",
  "flights",
  "exceptions",
  "notifications",
  "master-data",
  "reports",
  "admin",
  "permissions",
  "settings",
  "general-settings",
  // Reserved non-country ids: never treated as destination dossiers (audit logs, internal buckets).
  "common",
  "audit",
  "audit-log",
  "audit-logs",
  "logs",
  "security",
  "backup",
  "backups",
];

/**
 * Checks whether a given role has permission to execute an action on a module.
 */
export function checkRolePermission(
  roleNameOrKey: string | AppRole,
  module: string,
  action: string
): boolean {
  const role = toAppRole(roleNameOrKey);
  if (role === "SUPER_ADMIN") return true;

  const canonMod = canonicalModule(module);
  const canonAct = canonicalAction(action).toLowerCase();

  const matrix = ROLE_PERMISSIONS_MATRIX[role] || ROLE_PERMISSIONS_MATRIX.CUSTOM;

  // 1. Direct match in role matrix
  const moduleActions = matrix[canonMod];
  if (moduleActions) {
    if (moduleActions.includes("*") || moduleActions.map((a) => a.toLowerCase()).includes(canonAct)) {
      return true;
    }
  }

  // 2. Check destination country dossiers (e.g. Oman, Qatar, Saudi Arabia, Dubai)
  const isDestination = !SYSTEM_MODULE_IDS.includes(canonMod);
  if (isDestination) {
    // Only plausible destination slugs qualify (country names); anything else fails closed.
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(canonMod) || canonMod.length > 40) return false;
    if (role === "PROCESSING_OFFICER") {
      return ["read", "create", "edit", "assign", "verify"].includes(canonAct);
    }
    // Accounts & Cashier and other non-processing roles cannot access destination country pipelines
    return false;
  }

  return false;
}

export interface RoleModuleCoverage {
  area: string;
  scope: string;
  accessLevel: "Full Access" | "Operational" | "View & Assign" | "View Only" | "Restricted";
  accessColor: string;
  operations: string;
}

export const ROLE_MODULE_COVERAGE: Record<AppRole, RoleModuleCoverage[]> = {
  SUPER_ADMIN: [
    { area: "Candidate Directory & Desks", scope: "All agency candidates across all branches", accessLevel: "Full Access", accessColor: "#10b981", operations: "Create, Edit, Transfer, Assign, Export, Delete" },
    { area: "10-Stage Visa Pipeline", scope: "Medical, MOFA, PCC, Biometrics, Visa Stamping, BMET, Flight", accessLevel: "Full Access", accessColor: "#10b981", operations: "Complete milestone execution & approvals" },
    { area: "Document Vault", scope: "Passport scans, police clearance, medical fitness, visas", accessLevel: "Full Access", accessColor: "#10b981", operations: "Upload, Replace, Verify, Delete, Download" },
    { area: "Passport Handover", scope: "Physical passport logistics, dispatch riders, agency returns", accessLevel: "Full Access", accessColor: "#10b981", operations: "Single/Bulk dispatch, collection confirmation, audit" },
    { area: "Agent & Channel Partners", scope: "Agency broker directory, agreements, commissions, portal logins", accessLevel: "Full Access", accessColor: "#10b981", operations: "Create, Edit, Delete, Commission setup, Portal provisioning" },
    { area: "Financial Ledger & Collections", scope: "Contract rates, discount overrides, cash/bank collections, refunds", accessLevel: "Full Access", accessColor: "#10b981", operations: "Contract rate editing, Discount approvals, Collections, Refunds" },
    { area: "Country Setup & Workflows", scope: "Destination requirements, trades, document checklists", accessLevel: "Full Access", accessColor: "#10b981", operations: "Create destinations, configure stages, package defaults" },
    { area: "System Administration & RBAC", scope: "Staff roles, permissions, security policies, audit logs", accessLevel: "Full Access", accessColor: "#10b981", operations: "Root configuration, role assignment, user suspension" },
  ],
  PROCESSING_OFFICER: [
    { area: "Candidate Directory & Desks", scope: "Candidates assigned to officer desk & unassigned pool", accessLevel: "Operational", accessColor: "#007aff", operations: "View dossier, update profile, transfer desk" },
    { area: "10-Stage Visa Pipeline", scope: "Medical, MOFA, PCC, Biometrics, Visa Stamping, BMET, Flight", accessLevel: "Full Access", accessColor: "#10b981", operations: "Complete milestone execution, input certificate data, advance stages" },
    { area: "Document Vault", scope: "Candidate dossiers and verification checks", accessLevel: "Operational", accessColor: "#007aff", operations: "Upload documents, verify authenticity, review files" },
    { area: "Passport Handover", scope: "Physical passport dispatch & return tracking", accessLevel: "Operational", accessColor: "#007aff", operations: "Log handovers, verify passport returns" },
    { area: "Destination Pipelines (KSA, Dubai, etc.)", scope: "Assigned country candidates", accessLevel: "Full Access", accessColor: "#10b981", operations: "Track and execute destination-specific requirements" },
    { area: "Agent & Channel Partners", scope: "Partner directory & referred candidates", accessLevel: "View & Assign", accessColor: "#f59e0b", operations: "View contact info, link candidates (NO Create / NO Delete)" },
    { area: "Payment Collection & Ledger", scope: "Candidate financial ledger & receipts", accessLevel: "Operational", accessColor: "#007aff", operations: "Record collection deposit, print receipts (NO Direct Discount)" },
    { area: "System Administration & RBAC", scope: "Staff roles, security policies, system settings", accessLevel: "Restricted", accessColor: "#ef4444", operations: "Access denied (Super Administrator only)" },
  ],
  ACCOUNTS: [
    { area: "Payment Collection Desk", scope: "Candidate payment ledger, invoices, deposits, dues", accessLevel: "Full Access", accessColor: "#10b981", operations: "Collect payments, print vouchers, log bank deposits, process refunds" },
    { area: "Executive Financial Reports", scope: "Cash flow, dues aging, branch revenue, agent payouts", accessLevel: "Full Access", accessColor: "#10b981", operations: "Generate, view, and export financial summaries" },
    { area: "Candidate Directory", scope: "All candidates in registry", accessLevel: "View Only", accessColor: "#64748b", operations: "Search candidates, verify ledger status and outstanding dues" },
    { area: "Agent & Channel Partners", scope: "Partner referral statements", accessLevel: "View Only", accessColor: "#64748b", operations: "Review agent accounts for commission reconciliation" },
    { area: "10-Stage Visa Pipeline", scope: "Recruitment milestones & visa workflows", accessLevel: "Restricted", accessColor: "#ef4444", operations: "View payment status only; pipeline stage editing restricted" },
    { area: "System Administration & RBAC", scope: "Staff roles and permissions", accessLevel: "Restricted", accessColor: "#ef4444", operations: "Access denied (Super Administrator only)" },
  ],
  CALL_CENTER: [
    { area: "Candidate Intake & Registration", scope: "New walk-ins, phone inquiries, portal submissions", accessLevel: "Full Access", accessColor: "#10b981", operations: "Register candidates, log basic details, upload initial passport" },
    { area: "Leads & Follow-ups", scope: "Inbound/outbound call logs, follow-up reminders", accessLevel: "Full Access", accessColor: "#10b981", operations: "Log phone inquiries, manage call queue, convert to candidates" },
    { area: "Interview Drives & Schedules", scope: "Employer interview sessions and assessment lists", accessLevel: "Operational", accessColor: "#007aff", operations: "Book candidates into interview drives, record attendance" },
    { area: "Agent & Channel Partners", scope: "Partner directory dropdown", accessLevel: "View Only", accessColor: "#64748b", operations: "Select referring agent when registering new candidates" },
    { area: "Visa Pipeline & Stage Processing", scope: "Overseas processing milestones", accessLevel: "Restricted", accessColor: "#ef4444", operations: "Handled by Processing Officers; access restricted" },
    { area: "Payment Collection & Ledger", scope: "Financial transactions & ledger", accessLevel: "Restricted", accessColor: "#ef4444", operations: "Handled by Accounts & Cashier; access restricted" },
  ],
  AGENT: [
    { area: "Referred Candidate Pipeline", scope: "Candidates linked to agent code", accessLevel: "View Only", accessColor: "#64748b", operations: "View real-time visa status, medical, MOFA, and flight updates" },
    { area: "Agent Commission Statement", scope: "Own commission and payments", accessLevel: "View Only", accessColor: "#64748b", operations: "View commission payouts and balances" },
    { area: "Agency Internal Desks", scope: "Internal employee workspaces", accessLevel: "Restricted", accessColor: "#ef4444", operations: "Access denied (Internal staff only)" },
  ],
  CUSTOM: [
    { area: "Standard Workspace", scope: "Basic dashboard", accessLevel: "View Only", accessColor: "#64748b", operations: "View general dashboard" },
  ],
};

/**
 * Returns the full granular permission dictionary for a role against a catalog.
 */
export function getRolePermissionsMap(
  roleNameOrKey: string | AppRole,
  catalog: { id: string; actions: readonly string[] }[] = []
): Record<string, string[]> {
  const role = toAppRole(roleNameOrKey);
  if (role === "SUPER_ADMIN") {
    return Object.fromEntries(catalog.map((m) => [m.id, [...m.actions]]));
  }

  const result: Record<string, string[]> = {};
  for (const m of catalog) {
    result[m.id] = m.actions.filter((a) => checkRolePermission(role, m.id, a));
  }
  return result;
}
