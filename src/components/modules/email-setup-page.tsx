"use client";
import { useEffect, useState } from "react";
import { Save, Send, Trash2, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import "./invoice-setup-page.css";
import "./email-setup-page.css";
import { confirmAction } from "@/components/ui/confirm-dialog";

type Form = { status: "ACTIVE" | "INACTIVE"; host: string; port: number; secure: boolean; username: string; password: string; fromName: string; fromEmail: string; replyTo: string };
const defaults: Form = {
  status: "ACTIVE", host: "", port: 465, secure: true, username: "", password: "", fromName: "", fromEmail: "", replyTo: ""
};

async function api(url: string, init?: RequestInit) {
  const response = await fetch(url, { ...init, headers: { "Content-Type": "application/json" } });
  const json = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(json.error?.message || "Request failed.");
  return json;
}

export function EmailSetupPage({ userName }: { userName: string }) {
  const [form, setForm] = useState<Form>({ ...defaults, fromName: userName });
  const [saved, setSaved] = useState(false);
  const [hasPassword, setHasPassword] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [mail, setMail] = useState({ to: "", subject: "", text: "" });
  const set = <K extends keyof Form>(key: K, value: Form[K]) => setForm(current => ({ ...current, [key]: value }));

  useEffect(() => {
    api("/api/email/settings").then(json => {
      const account = json.data;
      if (account) { setSaved(true); setHasPassword(Boolean(account.hasPassword)); setForm({ ...defaults, ...account, password: "" }); }
    }).catch(error => toast.error(error.message)).finally(() => setLoading(false));
  }, []);

  async function save(event: React.FormEvent) {
    event.preventDefault(); if (busy) return; setBusy(true);
    try {
      const json = await api("/api/email/settings", { method: "POST", body: JSON.stringify(form) });
      setSaved(true); setHasPassword(Boolean(json.data?.hasPassword)); set("password", "");
      toast.success("Email setup saved. Only you can send from this account.");
    } catch (error) { toast.error(error instanceof Error ? error.message : "Save failed."); } finally { setBusy(false); }
  }
  async function remove() {
    if (busy || !(await confirmAction({ title: "Remove?", message: "Remove your email setup from this system?", confirmLabel: "Yes, remove", cancelLabel: "No", tone: "danger" }))) return; setBusy(true);
    try { await api("/api/email/settings", { method: "DELETE" }); setSaved(false); setHasPassword(false); setForm({ ...defaults, fromName: userName }); toast.success("Email setup removed."); }
    catch (error) { toast.error(error instanceof Error ? error.message : "Could not remove."); } finally { setBusy(false); }
  }
  async function sendMail(event: React.FormEvent) {
    event.preventDefault(); if (busy) return; setBusy(true);
    try {
      const to = mail.to.split(/[,\s;]+/).filter(Boolean);
      await api("/api/email/send", { method: "POST", body: JSON.stringify({ to, subject: mail.subject, text: mail.text }) });
      toast.success("Email sent from your account."); setMail({ to: "", subject: "", text: "" });
    } catch (error) { toast.error(error instanceof Error ? error.message : "Send failed."); } finally { setBusy(false); }
  }
  const field = (label: string, input: React.ReactNode, className = "") => <label className={className}>{label}{input}</label>;

  return <div className="country-design-page invoice-setup-page email-setup-page">
    <div className="country-design-breadcrumb">Dashboard / Email Setup</div>
    <header className="country-design-heading"><div><h1>Email Setup</h1><p>Connect your own mailbox. Emails you send go out from this account only — nobody else can use it.</p></div></header>
    {loading ? <p role="status">Loading…</p> : <div className="email-setup-layout"><form onSubmit={save} className="email-setup-stack">
      <section className="invoice-setup-card"><h2>Email account</h2><div className="invoice-fields">
        {field("Setup Status:", <select value={form.status} onChange={event => set("status", event.target.value as Form["status"])}><option value="ACTIVE">Active</option><option value="INACTIVE">Inactive</option></select>)}
        {field("SMTP Host:", <input required value={form.host} maxLength={190} placeholder="mail.yourdomain.com" onChange={event => set("host", event.target.value)} />)}
        {field("SMTP Port:", <select value={form.port} onChange={event => { const port = Number(event.target.value); setForm(current => ({ ...current, port, secure: port === 465 })); }}><option value={465}>465</option><option value={587}>587</option><option value={2525}>2525</option><option value={25}>25</option></select>)}
        {field("Secure:", <select value={form.secure ? "yes" : "no"} onChange={event => set("secure", event.target.value === "yes")}><option value="yes">Yes (SSL/TLS)</option><option value="no">No (STARTTLS)</option></select>)}
        {field("SMTP User:", <input required value={form.username} maxLength={190} autoComplete="off" placeholder="info@yourdomain.com" onChange={event => set("username", event.target.value)} />)}
        {field("SMTP Password:", <input type="password" value={form.password} maxLength={300} autoComplete="new-password" placeholder={hasPassword ? "Saved — leave blank to keep" : "Password / app password"} required={!hasPassword} onChange={event => set("password", event.target.value)} />)}
        {field("From Name:", <input required value={form.fromName} maxLength={100} onChange={event => set("fromName", event.target.value)} />)}
        {field("From Email:", <input required type="email" value={form.fromEmail} maxLength={190} placeholder="info@yourdomain.com" onChange={event => set("fromEmail", event.target.value)} />)}
        {field("Reply-To Email:", <input type="email" value={form.replyTo} maxLength={190} placeholder="Optional" onChange={event => set("replyTo", event.target.value)} />, "invoice-wide")}
      </div><p><ShieldCheck size={12} style={{ marginRight: 4, verticalAlign: -1 }} />Password is stored encrypted and never shown again.</p></section>

      <div className="invoice-save-bar">
        {saved ? <button type="button" data-action-ui="neutral" onClick={remove} disabled={busy}><Trash2 size={14} />Remove setup</button> : <span />}
        <button type="submit" data-action-ui="primary" disabled={busy}><Save size={14} />{busy ? "Saving…" : "Save email setup"}</button>
      </div>

    </form>
    <form onSubmit={sendMail} className="invoice-setup-card email-compose">
      <div className="invoice-preview-heading"><h2>Send an email</h2><span>{saved ? "From: " + form.fromEmail : "Set up first"}</span></div>
      <div className="invoice-fields" style={{ gridTemplateColumns: "1fr" }}>
        {field("To (comma separated)", <input required value={mail.to} disabled={!saved} placeholder="name@example.com" onChange={event => setMail(current => ({ ...current, to: event.target.value }))} />)}
        {field("Subject", <input required maxLength={200} value={mail.subject} disabled={!saved} onChange={event => setMail(current => ({ ...current, subject: event.target.value }))} />)}
        {field("Message", <textarea required rows={7} maxLength={20000} value={mail.text} disabled={!saved} onChange={event => setMail(current => ({ ...current, text: event.target.value }))} />)}
        <button type="submit" data-action-ui="primary" disabled={!saved || busy}><Send size={14} />Send email</button>
      </div>
      {!saved && <p>Save your email setup first to enable sending.</p>}
    </form></div>}
  </div>;
}
