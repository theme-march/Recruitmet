import test from "node:test";
import assert from "node:assert/strict";
import { parseWorkflowText, type WorkflowOCRField } from "../src/lib/ocr/workflow-fields.ts";

const fields: WorkflowOCRField[] = [
  { name: "centerName", label: "Medical Center", type: "text" },
  { name: "testCountry", label: "Test Country / Location", type: "text" },
  { name: "centerCode", label: "Center Code (Optional)", type: "text" },
  { name: "reportNumber", label: "Report / Registration No.", type: "text" },
  ...["testDate", "reportDate", "expiryDate"].map(name => ({ name, label: name, type: "date" as const })),
  { name: "result", label: "Fitness Result", type: "select", options: ["FIT", "UNFIT", "IN_PROGRESS"] },
];

test("foreign-worker reports keep registration, exam, approval and validity dates distinct", () => {
  const result = parseWorkflowText(`RUSSIA
Medical Report For Foreign Worker
Medical Approval Date : 14/01/2026 Valid Until: 14/04/2026
Reg: No   : CLINIC00181   Exam Date   : 14-01-2026
Exam Date : Male
Passport No : TEST1234   Nationality : Bangladeshi
Type Of Exam   Result   Type Of Exam   Result
Helminthes   Serology   He/She Medically:
R/M/E   VDRL   Non-Reactive   FIT
Example Diagnostic & Medical Centre.`, fields);
  assert.deepEqual(result, {
    reportNumber: "CLINIC00181", reportDate: "2026-01-14", testDate: "2026-01-14", expiryDate: "2026-04-14",
    centerName: "Example Diagnostic & Medical Centre", result: "FIT",
  });
});

test("Wafid multi-column reports read multiline centre names without confusing centre codes with dates", () => {
  const result = parseWorkflowText(`MEDICAL CENTER INFORMATION
Medical test at Medical center
Bangladesh EXAMPLE DIAGNOSTIC &
MEDICAL SERVICES
Medical center code Medical examination date
05/06/04 29/08/2026
Date of examination in GCC
state
-
Status
FIT`, fields);
  assert.equal(result.testCountry, "Bangladesh");
  assert.equal(result.centerName, "EXAMPLE DIAGNOSTIC & MEDICAL SERVICES");
  assert.equal(result.centerCode, "05/06/04");
  assert.equal(result.testDate, "2026-08-29");
  assert.equal(result.result, "FIT");
  assert.equal(result.expiryDate, undefined);
  assert.equal(result.reportNumber, undefined);
});

test("other centres use the same ordinary labelled fields", () => {
  const result = parseWorkflowText(`Medical Centre: City Health Clinic
Report No: REP-443
Test Date: 03 DEC 2026
Report Date: 04 DEC 2026
Valid Till: 03 MAR 2027
Fitness Status: UNFIT`, fields);
  assert.equal(result.centerName, "City Health Clinic");
  assert.equal(result.reportNumber, "REP-443");
  assert.equal(result.testDate, "2026-12-03");
  assert.equal(result.reportDate, "2026-12-04");
  assert.equal(result.expiryDate, "2027-03-03");
  assert.equal(result.result, "UNFIT");
});

test("lab results never imply medical fitness, and conflicting verdicts stay blank", () => {
  const labs = `Medical Center: City Clinic
Type Of Exam Result
HIV Test Negative
HBsAg Negative
VDRL Non-Reactive`;
  assert.equal(parseWorkflowText(labs, fields).result, undefined);
  assert.equal(parseWorkflowText(labs + "\nMedical Result: FIT\nMedical Status: UNFIT", fields).result, undefined);
  assert.equal(parseWorkflowText(labs + "\nMedical Result: UNFIT", fields).result, "UNFIT");
});

test("absent centre, test country and validity are never invented from nationality or destination", () => {
  const result = parseWorkflowText("RUSSIA\nNationality: Bangladeshi\nReg: No: ABC123\nMedically: FIT", fields);
  assert.equal(result.centerName, undefined);
  assert.equal(result.testCountry, undefined);
  assert.equal(result.expiryDate, undefined);
  assert.equal(result.result, "FIT");
});

test("medical nationality comes from the report rather than the test country or destination", () => {
  const medicalFields = [...fields.filter(field => field.name !== "testCountry"), { name: "nationality", label: "Nationality", type: "text" as const }];
  const result = parseWorkflowText("RUSSIA\nMedical test at: Bangladesh\nPassport No : A12345678   Nationality : Bangladeshi\nMedically: FIT", medicalFields);
  assert.equal(result.nationality, "Bangladeshi");
  assert.equal(result.testCountry, undefined);
  const missing = parseWorkflowText("RUSSIA\nMedical test at: Bangladesh\nMedically: FIT", medicalFields);
  assert.equal(missing.nationality, undefined);
});

test("medical nationality is read from Wafid's side-by-side personal information", () => {
  const medicalFields = [...fields, { name: "nationality", label: "Nationality", type: "text" as const }];
  const result = parseWorkflowText(`PERSONAL INFORMATION
First name Passport No Nationality
TEST AB1234567 Bangladeshi
National ID
123456789
MEDICAL CENTER INFORMATION
Medical test at Medical center
Qatar City Medical Services
Status
FIT`, medicalFields);
  assert.equal(result.nationality, "Bangladeshi");
  assert.equal(result.testCountry, "Qatar");
});
