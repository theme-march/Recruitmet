import test from "node:test";
import assert from "node:assert/strict";
import { invoiceSettingsSchema } from "../src/lib/invoice-settings-schema.ts";
import { DEFAULT_INVOICE_SETTINGS } from "../src/lib/invoice-settings.ts";

test("default template and each supported layout validate", () => {
  for (const layout of ["classic", "branded", "minimal"]) {
    assert.equal(invoiceSettingsSchema.safeParse({ ...DEFAULT_INVOICE_SETTINGS, layout }).success, true);
  }
});
test("invoice design rejects unsafe logo content and malformed styling", () => {
  for (const logoUrl of ["javascript:alert(1)", "data:image/svg+xml;base64,PHN2Zz4=", "https://example.com/logo.svg"]) {
    assert.equal(invoiceSettingsSchema.safeParse({ ...DEFAULT_INVOICE_SETTINGS, logoUrl }).success, false);
  }
  for (const accentColor of ["red", "#000;display:none", "#abcd"]) {
    assert.equal(invoiceSettingsSchema.safeParse({ ...DEFAULT_INVOICE_SETTINGS, accentColor }).success, false);
  }
});
test("custom template preserves terms and optional details with strict field limits", () => {
  const parsed = invoiceSettingsSchema.parse({ ...DEFAULT_INVOICE_SETTINGS, title: "  Deposit Invoice  ", terms: "Payment due in 7 days.\nKeep your receipt.", showSignatures: false });
  assert.equal(parsed.title, "Deposit Invoice");
  assert.equal(parsed.showSignatures, false);
  assert.equal(parsed.companyName, "");
  assert.match(parsed.terms, /\nKeep your receipt/);
  assert.equal(invoiceSettingsSchema.safeParse({ ...parsed, title: " " }).success, false);
  assert.equal(invoiceSettingsSchema.safeParse({ ...parsed, terms: "x".repeat(1501) }).success, false);
  assert.equal(invoiceSettingsSchema.safeParse({ ...parsed, showLogo: "false" }).success, false);
});
