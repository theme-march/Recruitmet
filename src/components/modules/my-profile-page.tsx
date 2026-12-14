"use client";

import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Camera, KeyRound, Save, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { meKey } from "@/lib/queries/me";
import "./invoice-setup-page.css";
import "./email-setup-page.css";

type Profile = {
  name: string;
  email: string;
  username: string;
  phone: string;
  employeeId: string | null;
  role: string;
  office: string | null;
  hasPhoto: boolean;
  photoVersion: string | null;
  lastLoginAt: string | null;
  createdAt: string;
};

const emptyPassword = { currentPassword: "", password: "", confirmPassword: "" };

async function api(url: string, init?: RequestInit) {
  const json = !(init?.body instanceof FormData);
  const response = await fetch(url, { cache: "no-store", ...init, headers: json ? { "Content-Type": "application/json" } : undefined });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const fields = body.error?.fields as Record<string, string[]> | undefined;
    throw new Error((fields && Object.values(fields).flat()[0]) || body.error?.message || "Request failed.");
  }
  return body;
}

const message = (error: unknown) => (error instanceof Error ? error.message : "Request failed.");

export function MyProfilePage() {
  const queryClient = useQueryClient();
  const fileInput = useRef<HTMLInputElement>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [form, setForm] = useState({ name: "", email: "", username: "", phone: "", currentPassword: "" });
  const [password, setPassword] = useState(emptyPassword);
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState("");

  async function load() {
    const { data } = await api("/api/auth/profile");
    setProfile(data);
    setForm({ name: data.name, email: data.email, username: data.username, phone: data.phone, currentPassword: "" });
  }

  useEffect(() => {
    load().catch((error) => setLoadError(message(error)));
  }, []);

  async function run(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    try {
      await action();
    } catch (error) {
      toast.error(message(error));
    } finally {
      setBusy(false);
    }
  }

  const refresh = async () => {
    await load();
    await queryClient.invalidateQueries({ queryKey: meKey });
  };

  const credentialsChanged = Boolean(profile) && (form.email.trim().toLowerCase() !== profile!.email.toLowerCase() || form.username.trim() !== profile!.username);

  function saveProfile(event: React.FormEvent) {
    event.preventDefault();
    run(async () => {
      await api("/api/auth/profile", { method: "PATCH", body: JSON.stringify(form) });
      await refresh();
      toast.success("Profile updated.");
    });
  }

  function savePassword(event: React.FormEvent) {
    event.preventDefault();
    if (password.password !== password.confirmPassword) {
      toast.error("Passwords do not match.");
      return;
    }
    run(async () => {
      await api("/api/auth/change-password", { method: "POST", body: JSON.stringify(password) });
      setPassword(emptyPassword);
      toast.success("Password changed. Other devices have been signed out.");
    });
  }

  function uploadPhoto(file?: File) {
    if (fileInput.current) fileInput.current.value = "";
    if (!file) return;
    run(async () => {
      const body = new FormData();
      body.set("file", file);
      await api("/api/auth/profile/photo", { method: "POST", body });
      await refresh();
      toast.success("Photo updated.");
    });
  }

  const removePhoto = () =>
    run(async () => {
      await api("/api/auth/profile/photo", { method: "DELETE" });
      await refresh();
      toast.success("Photo removed.");
    });

  const input = (label: string, value: string, onChange: (value: string) => void, props: React.InputHTMLAttributes<HTMLInputElement> = {}, className = "") => (
    <label className={className}>
      {label}
      <input {...props} value={value} onChange={(event) => onChange(event.target.value)} />
    </label>
  );
  const set = (key: keyof typeof form) => (value: string) => setForm((current) => ({ ...current, [key]: value }));
  const setPass = (key: keyof typeof password) => (value: string) => setPassword((current) => ({ ...current, [key]: value }));
  const initials = (profile?.name ?? "").split(" ").map((part) => part[0]).slice(0, 2).join("");

  return (
    <div className="country-design-page invoice-setup-page email-setup-page">
      <div className="country-design-breadcrumb">Dashboard / My Profile</div>
      <header className="country-design-heading">
        <div>
          <h1>My Profile</h1>
          <p>Update your own name, sign-in details, photo and password.</p>
        </div>
      </header>
      {!profile ? (
        <p role="status">{loadError || "Loading…"}</p>
      ) : (
        <div className="email-setup-layout">
          <div className="email-setup-stack">
            <form onSubmit={saveProfile} className="email-setup-stack">
              <section className="invoice-setup-card">
                <h2>Profile details</h2>
                <div className="invoice-fields">
                  {input("Full name", form.name, set("name"), { required: true, maxLength: 100, autoComplete: "name" })}
                  {input("Phone", form.phone, set("phone"), { maxLength: 30, type: "tel", autoComplete: "tel" })}
                  {input("Email", form.email, set("email"), { required: true, maxLength: 190, type: "email", autoComplete: "email" })}
                  {input("Username", form.username, set("username"), { required: true, minLength: 3, maxLength: 80, autoComplete: "username" })}
                  {credentialsChanged &&
                    input("Current password (needed to change email or username)", form.currentPassword, set("currentPassword"), { required: true, type: "password", autoComplete: "current-password" }, "invoice-wide")}
                </div>
              </section>
              <div className="invoice-save-bar">
                <span />
                <button type="submit" data-action-ui="primary" disabled={busy}>
                  <Save size={14} />Save profile
                </button>
              </div>
            </form>

            <form onSubmit={savePassword} className="email-setup-stack">
              <section className="invoice-setup-card">
                <h2>Change password</h2>
                <div className="invoice-fields">
                  {input("Current password", password.currentPassword, setPass("currentPassword"), { required: true, type: "password", autoComplete: "current-password" }, "invoice-wide")}
                  {input("New password", password.password, setPass("password"), { required: true, minLength: 10, type: "password", autoComplete: "new-password" })}
                  {input("Confirm new password", password.confirmPassword, setPass("confirmPassword"), { required: true, minLength: 10, type: "password", autoComplete: "new-password" })}
                </div>
                <p>At least 10 characters with an uppercase letter, a lowercase letter, a number and a special character.</p>
              </section>
              <div className="invoice-save-bar">
                <span />
                <button type="submit" data-action-ui="primary" disabled={busy}>
                  <KeyRound size={14} />Change password
                </button>
              </div>
            </form>
          </div>

          <aside className="invoice-setup-card" style={{ display: "grid", gap: 14, justifyItems: "center", textAlign: "center" }}>
            <div style={{ width: 104, height: 104, borderRadius: "50%", overflow: "hidden", display: "grid", placeItems: "center", background: "#efeff4", fontSize: 30, fontWeight: 600 }}>
              {profile.hasPhoto ? (
                // Authenticated, same-origin image endpoint.
                // eslint-disable-next-line @next/next/no-img-element
                <img src={`/api/auth/profile/photo?v=${profile.photoVersion}`} alt="Your profile photo" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
              ) : (
                initials
              )}
            </div>
            <input ref={fileInput} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(event) => uploadPhoto(event.target.files?.[0])} />
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "center" }}>
              <button type="button" data-action-ui="secondary" disabled={busy} onClick={() => fileInput.current?.click()}>
                <Camera size={14} />{profile.hasPhoto ? "Change photo" : "Upload photo"}
              </button>
              {profile.hasPhoto && (
                <button type="button" data-action-ui="danger" disabled={busy} onClick={removePhoto}>
                  <Trash2 size={14} />Remove
                </button>
              )}
            </div>
            <p style={{ margin: 0 }}>JPEG, PNG or WebP, up to 3 MB</p>
            <div style={{ display: "grid", gap: 8, width: "100%", textAlign: "left", fontSize: 12 }}>
              {[
                ["Role", profile.role],
                ["Office", profile.office],
                ["Employee ID", profile.employeeId],
                ["Last login", profile.lastLoginAt && new Date(profile.lastLoginAt).toLocaleString()],
                ["Joined", new Date(profile.createdAt).toLocaleDateString()],
              ].map(([label, value]) => (
                <div key={label} style={{ display: "flex", justifyContent: "space-between", gap: 10, borderTop: "1px solid #e5e5ea", paddingTop: 8 }}>
                  <span style={{ color: "#8e8e93" }}>{label}</span>
                  <b>{value || "—"}</b>
                </div>
              ))}
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
