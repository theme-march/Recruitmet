import {
  AlertOctagon,
  BellRing,
  BookMarked,
  Building2,
  Calendar,
  Database,
  FolderGit2,
  Globe,
  GraduationCap,
  Handshake,
  Headphones,
  Landmark,
  LayoutDashboard,
  Luggage,
  Plane,
  Receipt,
  SearchCheck,
  UserRoundCheck,
  Users,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

export type ModuleItem = { id: string; label: string };
export type AppModule = { id: string; label: string; icon: LucideIcon; flag?: string; isCountry?: boolean; items: ModuleItem[]; hidden?: boolean };

const list = (s: string) => s.split("|").map((label, i) => ({ id: `${i + 1}`, label }));

export const modules: AppModule[] = [
  { id: "dashboard", label: "Dashboard", icon: LayoutDashboard, items: list("Dashboard") },
  { id: "call-center", label: "Candidates", icon: Users, items: list("Create Candidate|Candidate List|Works & Categories|Work Category List|Registration & interviews") },
  { id: "ksa", label: "Saudi Arabia", icon: Globe, flag: "🇸🇦", isCountry: true, items: list("Candidates List") },
  { id: "dubai", label: "Dubai", icon: Building2, flag: "🇦🇪", isCountry: true, items: list("Candidates List") },
  { id: "other-country", label: "Other Country", icon: Plane, flag: "🌐", isCountry: true, items: list("Candidates List") },
  { id: "agents", label: "Agents", icon: Users, items: list("Agent List") },
  { id: "payment-collection", label: "Payment Collection", icon: Receipt, items: list("Payment Collect") },
  { id: "document", label: "Document", icon: FolderGit2, items: list("Dubai Document") },
  { id: "expiry-tracker", label: "Expiry Tracker", icon: Calendar, items: list("Expiry Tracker") },
  { id: "passport-handover", label: "Passport Handover", icon: BookMarked, items: list("Passport Handover") },
  { id: "embassy-submission", label: "Embassy Submission", icon: Landmark, items: list("Embassy Batches & Challan") },
  { id: "country-setup", label: "Country Setup", icon: Globe, items: list("Destination Countries") },
  { id: "tutorials", label: "Tutorials", icon: GraduationCap, items: list("Tutorial Categories|Tutorials") },

  // Secondary aliases for backwards-compatibility
  { id: "office-vendor", label: "Works & Categories", icon: Handshake, items: list("Works & Categories"), hidden: true },
  { id: "registration", label: "Registration & Interview", icon: UserRoundCheck, items: list("Registration|Registered People|Interview|Interview Schedule|Upcoming Interview|Interview History|People|Profession Category"), hidden: true },
  { id: "accounts", label: "Accounts & Finance", icon: Receipt, items: list("First Payment|Second Payment|Refund & Reversal|Expense & Balance|Payment Invoices"), hidden: true },
  { id: "documents", label: "Document Management", icon: FolderGit2, items: list("Pending Documents|Completed Documents|Document Verification|Document History|Collect Documents"), hidden: true },
  { id: "flights", label: "Flight & Travel", icon: Luggage, items: list("Flight Schedule|Flight Done|Flight Cancelled|Airline Management"), hidden: true },
  { id: "partners", label: "Partners & Demands", icon: Handshake, items: list("Company Management|Works & Categories|Demand Allocations"), hidden: true },
  { id: "exceptions", label: "Exception Handling", icon: AlertOctagon, items: list("Hold Management|Return File Management|Re-process Approvals"), hidden: true },
  { id: "notifications", label: "Notification Center", icon: BellRing, items: list("Notifications|Internal Notifications|Follow-up Reminder|Interview Reminder"), hidden: true },
  { id: "master-data", label: "Master Data", icon: Database, items: list("Country List|Profession List|Stage Config|Medical Centers|Banks & Payment Channels"), hidden: true },
  { id: "common", label: "Common Services", icon: SearchCheck, items: list("Global Search|Advanced Filters|Pagination|CSV Export|CSV Import"), hidden: true },
];


export const getModule = (id: string) => {
  const found = modules.find((m) => m.id === id);
  if (found) return found;
  const label = id.split("-").map((s) => s.charAt(0).toUpperCase() + s.slice(1)).join(" ");
  return {
    id,
    label,
    icon: Globe,
    items: [{ id: "1", label: "Candidates List" }],
  };
};

export const moduleItemSlug = (label: string) => label.toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
export const getModuleItemBySlug = (moduleId: string, slug: string) => {
  const mod = getModule(moduleId);
  if (!mod) return undefined;
  // Legacy link: the page was renamed from "Works & Demands".
  const normalizedSlug = slug === "works-and-demands" ? "works-and-categories" : slug;
  const found = mod.items.find((item) => moduleItemSlug(item.label) === normalizedSlug);
  if (found) return found;
  if (moduleId === "document" && (slug === "dubai-document" || slug === "documents")) {
    return mod.items[0];
  }
  return mod.items[0] || { id: "1", label: "Candidates List" };
};
export const moduleItemPath = (moduleId: string, label: string) => {
  if (moduleId === "portal-agent" || moduleId === "portal/agent") return "/portal/agent";
  return `/module/${moduleId}/${moduleItemSlug(label)}`;
};


