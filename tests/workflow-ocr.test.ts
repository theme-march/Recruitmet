import test from "node:test";
import assert from "node:assert/strict";
import { parseWorkflowText, normalizeWorkflowValue, type WorkflowOCRField } from "../src/lib/ocr/workflow-fields.ts";
import { workflowDocumentCategories } from "../src/lib/workflow-document-category.ts";

const field = (name: string, type: WorkflowOCRField["type"] = "text", options?: string[]): WorkflowOCRField => ({ name, label: name, type, options });

test("medical extracts labelled center, date, and UNFIT without confusing FIT", () => {
  assert.deepEqual(parseWorkflowText("Medical Center: Dhaka GCC Centre\nMedical Result: UNFIT\nExamination Date: 22 NOV 2026", [
    field("centerName"), field("result", "select", ["FIT", "UNFIT", "IN_PROGRESS"]), field("testDate", "date"),
  ]), { centerName: "Dhaka GCC Centre", result: "UNFIT", testDate: "2026-11-22" });
});

test("PCC dates and references, including values on the following line", () => {
  assert.deepEqual(parseWorkflowText("Application No:\nPCC-90210\nDate of Issue: 20/11/2026\nValid Until: 20/05/2027", [
    field("applicationNumber"), field("issueDate", "date"), field("expiryDate", "date"),
  ]), { applicationNumber: "PCC-90210", issueDate: "2026-11-20", expiryDate: "2027-05-20" });
});

test("Takamul, MOFA, visa and BMET retain their own reference numbers", () => {
  for (const [name, text, expected] of [
    ["certificateNumber", "Certificate No: SVP-88223", "SVP-88223"],
    ["registrationNumber", "Registration No: R-7722", "R-7722"],
    ["takamulProfession", "Occupation: Electrician", "Electrician"],
    ["examDate", "Passing Date: 2026-11-20", "2026-11-20"],
    ["expiryDate", "Valid Until: 2029-11-20", "2029-11-20"],
    ["mofaNumber", "MOFA No: 123987", "123987"],
    ["visaNumber", "Visa No: 201/2026/553", "201/2026/553"],
    ["uidNumber", "UID No: 882288221", "882288221"],
    ["reference", "Smart Card No: BMET-1234", "BMET-1234"],
  ]) assert.deepEqual(parseWorkflowText(text, [field(name, name.includes("Date") ? "date" : "text")]), { [name]: expected });
});

test("payment parses amount and transaction reference without approving payment", () => {
  assert.deepEqual(parseWorkflowText("Amount Paid: BDT 50,000.00\nTransaction ID: TX-8811", [
    field("amount", "number"), field("reference"), field("method", "select", ["Cash at Office", "Bank Transfer / Deposit"]),
  ]), { amount: "50000.00", reference: "TX-8811" });
});

test("flight keeps explicit local time and never invents a missing time", () => {
  assert.deepEqual(parseWorkflowText("Flight No: SV-803\nPNR: ABC123\nDeparture: 25 NOV 2026 18:45", [
    field("flightNumber"), field("pnr"), field("departureDate", "datetime-local"),
  ]), { flightNumber: "SV-803", pnr: "ABC123", departureDate: "2026-11-25T18:45" });
  assert.equal(normalizeWorkflowValue("25 NOV 2026", field("departureDate", "datetime-local")), undefined);
  assert.equal(normalizeWorkflowValue("25 November 2026 06:45 PM", field("departureDate", "datetime-local")), "2026-11-25T18:45");
  assert.equal(normalizeWorkflowValue("2026/11/25 12:00 AM", field("departureDate", "datetime-local")), "2026-11-25T00:00");
});

test("custom stage fields use configured labels instead of internal identifiers", () => {
  assert.deepEqual(parseWorkflowText("Appointment Number: BIO-123\nAppointment Date: 24 NOV 2026", [
    { name: "field_abc", label: "Appointment Number", type: "text" },
    { name: "field_def", label: "Appointment Date", type: "date" },
  ]), { field_abc: "BIO-123", field_def: "2026-11-24" });
});

test("missing, invalid and unsupported values stay absent", () => {
  assert.deepEqual(parseWorkflowText("Issue Date: 31/02/2026\nMedical Result: NOT FIT\nAmount: unknown", [
    field("issueDate", "date"), field("expiryDate", "date"), field("result", "select", ["FIT", "UNFIT"]), field("amount", "number"),
  ]), {});
  assert.deepEqual(parseWorkflowText("Issue Date:\nExpiry Date: 22/11/2026", [field("issueDate", "date"), field("expiryDate", "date")]), { expiryDate: "2026-11-22" });
});

test("multi-column labelled dates remain separate", () => {
  assert.deepEqual(parseWorkflowText("Issue Date: 22/11/2026    Expiry Date: 22/11/2027", [field("issueDate", "date"), field("expiryDate", "date")]), {
    issueDate: "2026-11-22", expiryDate: "2027-11-22",
  });
});

test("document hydration preserves workflow categories and legacy vault aliases", () => {
  assert.deepEqual(workflowDocumentCategories("Police Clearance"), ["police", "pcc"]);
  assert.deepEqual(workflowDocumentCategories("Labor Approval"), ["approval", "offer_letter"]);
  assert.deepEqual(workflowDocumentCategories("BMET Smart Card"), ["manpower"]);
  assert.deepEqual(workflowDocumentCategories("E-Visa"), ["evisa", "visa"]);
  assert.deepEqual(workflowDocumentCategories("Payment Voucher"), ["payment"]);
  assert.deepEqual(workflowDocumentCategories("custom_BIOMETRIC_scan"), ["custom_BIOMETRIC_scan"]);
});
