"use client";
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Eye, Save, RotateCcw, Upload } from "lucide-react";
import { toast } from "sonner";
import { DEFAULT_INVOICE_SETTINGS, invoiceSettingsQueryKey, invoiceSettingsQueryOptions, type InvoiceSettings } from "@/lib/invoice-settings";
import { MoneyReceiptModal, type ReceiptData } from "@/components/modals/money-receipt-modal";
import { DEFAULT_SETTINGS, settingsQueryOptions } from "@/lib/queries/settings";
import "./invoice-setup-page.css";

const sample: ReceiptData = { receiptNo: "PREVIEW-001", date: new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Dhaka" }).format(new Date()), candidateName: "Sample Candidate", candidateNo: "CAN-SAMPLE", fileNo: "FILE-SAMPLE", passportNo: "SAMPLE ONLY", country: "Russia", profession: "Skilled Worker", paymentType: "Second Payment (Visa Fee)", paymentMethod: "Cash at Office", amount: 150000, totalPackage: 350000, previouslyPaid: 50000, agent: "Sample Agent", collectorName: "Accounts Officer", collectorRole: "Office representative", collectorBranch: "Dhaka Head Office" };
export function InvoiceSetupPage() {
  const query = useQuery(invoiceSettingsQueryOptions);
  const general = useQuery(settingsQueryOptions);
  const company = general.data ?? DEFAULT_SETTINGS;
  const client = useQueryClient();
  const [draft, setDraft] = useState<InvoiceSettings | null>(null);
  const [saving, setSaving] = useState(false);
  const [preview, setPreview] = useState(false);
  useEffect(() => { if (query.data) setDraft(current => current ?? query.data); }, [query.data]);
  const update = <K extends keyof InvoiceSettings>(key: K, value: InvoiceSettings[K]) => setDraft(current => current ? { ...current, [key]: value } : current);
  async function save(event: React.FormEvent) {
    event.preventDefault(); if (!draft || saving) return;
    setSaving(true);
    try {
      const response = await fetch("/api/settings/invoice", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(draft) });
      const json = await response.json();
      if (!response.ok) throw new Error(json.error?.message || "Could not save invoice setup.");
      client.setQueryData(invoiceSettingsQueryKey, json.data); setDraft(json.data);
      toast.success("Invoice setup saved. Receipts will use this design.");
    } catch (error) { toast.error(error instanceof Error ? error.message : "Save failed."); }
    finally { setSaving(false); }
  }
  async function uploadLogo(file?: File) {
    if (!file) return;
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 700 * 1024) { toast.error("Choose a PNG, JPEG or WebP logo under 700 KB."); return; }
    try {
      const url = await new Promise<string>((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result)); reader.onerror = () => reject(new Error("Could not read logo.")); reader.readAsDataURL(file); });
      update("logoUrl", url);
    } catch { toast.error("Could not read logo."); }
  }
  const textField = (key: "title" | "companyName" | "companyEmail" | "companyPhone" | "depositorLabel" | "authorizedLabel", label: string, maxLength: number, placeholder?: string) => <label>{label}<input value={draft?.[key] ?? ""} maxLength={maxLength} type={key === "companyEmail" ? "email" : "text"} required={["title", "depositorLabel", "authorizedLabel"].includes(key)} placeholder={placeholder} onChange={event => update(key, event.target.value)} /></label>;
  return <div className="country-design-page invoice-setup-page">
    <div className="country-design-breadcrumb">Dashboard / Administration / Invoice Setup</div>
    <header className="country-design-heading"><div><h1>Invoice Setup & Design</h1><p>Customize the invoice and money receipt used across candidate payments.</p></div><span className="invoice-admin-badge">Super Admin</span></header>
    {query.isError ? <div className="invoice-setup-card" role="alert">Could not load invoice setup. <button data-action-ui="secondary" onClick={() => query.refetch()}>Retry</button></div> : !draft ? <p role="status">Loading invoice setup…</p> : <form onSubmit={save} className="invoice-setup-layout">
      <div className="invoice-editor">
        <section className="invoice-setup-card"><h2>Company & invoice details</h2><p>Leave company details blank to use General Settings.</p><div className="invoice-fields">
          {textField("title", "Document title", 100)}{textField("companyName", "Company name", 150, company.companyName)}
          {textField("companyEmail", "Email", 150, company.companyEmail)}{textField("companyPhone", "Phone", 50, company.companyPhone)}
          <label className="invoice-wide">Registration line<input maxLength={150} value={draft.registrationLine} placeholder="Govt. Approved RL-1284 · BMET Reg." onChange={event => update("registrationLine", event.target.value)} /></label>
          <label className="invoice-wide">Address<textarea maxLength={500} rows={3} value={draft.companyAddress} placeholder={company.companyAddress} onChange={event => update("companyAddress", event.target.value)} /></label>
          <div className="invoice-wide invoice-logo-controls"><label data-action-ui="secondary"><Upload size={14} />Upload logo<input type="file" accept="image/png,image/jpeg,image/webp" onChange={event => { void uploadLogo(event.target.files?.[0]); event.target.value = ""; }} /></label>{draft.logoUrl && <button type="button" data-action-ui="neutral" onClick={() => update("logoUrl", "")}>Use default logo</button>}<small>PNG, JPEG or WebP · up to 700 KB</small></div>
        </div></section>
        <section className="invoice-setup-card"><h2>Design</h2><div className="invoice-fields">
          <label>Layout<select value={draft.layout} onChange={event => update("layout", event.target.value as InvoiceSettings["layout"])}><option value="classic">Classic</option><option value="branded">Branded</option><option value="minimal">Minimal</option></select></label>
          <label>Font<select value={draft.fontFamily} onChange={event => update("fontFamily", event.target.value as InvoiceSettings["fontFamily"])}><option value="sans">Modern sans serif</option><option value="serif">Traditional serif</option></select></label>
          <label>Accent color<div className="invoice-color"><input type="color" value={draft.accentColor} onChange={event => update("accentColor", event.target.value)} /><span>{draft.accentColor}</span></div></label>
          <div className="invoice-checkboxes"><label><input type="checkbox" checked={draft.showLogo} onChange={event => update("showLogo", event.target.checked)} />Show logo</label><label><input type="checkbox" checked={draft.showRegistration} onChange={event => update("showRegistration", event.target.checked)} />Show registration line</label><label><input type="checkbox" checked={draft.showSignatures} onChange={event => update("showSignatures", event.target.checked)} />Show signatures</label></div>
        </div></section>
        <section className="invoice-setup-card"><h2>Terms, footer & signatures</h2><div className="invoice-fields">
          <label className="invoice-wide">Terms & conditions<textarea maxLength={1500} rows={4} value={draft.terms} onChange={event => update("terms", event.target.value)} placeholder="Add payment terms or instructions…" /></label>
          <label className="invoice-wide">Footer note<textarea maxLength={500} rows={2} value={draft.footerNote} onChange={event => update("footerNote", event.target.value)} /></label>
          {textField("depositorLabel", "Depositor signature label", 100)}{textField("authorizedLabel", "Office signature label", 100)}
        </div></section>
        <div className="invoice-save-bar"><button type="button" data-action-ui="neutral" onClick={() => setDraft({ ...DEFAULT_INVOICE_SETTINGS })} disabled={saving}><RotateCcw size={14} />Restore default design</button><button type="submit" data-action-ui="primary" disabled={saving}><Save size={14} />{saving ? "Saving…" : "Save invoice setup"}</button></div>
      </div>
      <aside className="invoice-setup-card invoice-preview"><div className="invoice-preview-heading"><h2>Design preview</h2><span>Sample data</span></div><MoneyReceiptModal inline receipt={sample} invoiceSettings={draft} onClose={() => undefined} /><p>This is the exact A4 invoice shown on candidate profiles and payment receipts.</p><button type="button" data-action-ui="secondary" onClick={() => setPreview(true)}><Eye size={14} />Preview / print sample</button></aside>
    </form>}
    {preview && draft && <MoneyReceiptModal receipt={sample} invoiceSettings={draft} onClose={() => setPreview(false)} />}
  </div>;
}
