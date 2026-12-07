export type InvoiceSettings = {
  title: string;
  companyName: string;
  companyAddress: string;
  companyEmail: string;
  companyPhone: string;
  logoUrl: string;
  accentColor: string;
  layout: "classic" | "branded" | "minimal";
  fontFamily: "sans" | "serif";
  terms: string;
  footerNote: string;
  depositorLabel: string;
  authorizedLabel: string;
  showLogo: boolean;
  showSignatures: boolean;
  registrationLine: string;
  showRegistration: boolean;
};
export const DEFAULT_INVOICE_SETTINGS: InvoiceSettings = {
  title: "Invoice / Money Receipt", companyName: "", companyAddress: "", companyEmail: "", companyPhone: "", logoUrl: "",
  accentColor: "#007aff", layout: "classic", fontFamily: "sans", terms: "",
  footerNote: "Please preserve this receipt for visa processing and BMET clearance.",
  depositorLabel: "Candidate / Depositor Signature", authorizedLabel: "Received & Authorized By", showLogo: true, showSignatures: true,
  registrationLine: "", showRegistration: true,
};
export const invoiceSettingsQueryKey = ["invoice-settings"] as const;
export const invoiceSettingsQueryOptions = {
  queryKey: invoiceSettingsQueryKey,
  queryFn: async (): Promise<InvoiceSettings> => {
    const response = await fetch("/api/settings/invoice");
    if (!response.ok) throw new Error("Could not load invoice setup.");
    const json = await response.json();
    return { ...DEFAULT_INVOICE_SETTINGS, ...json.data };
  },
  staleTime: 60_000,
};
