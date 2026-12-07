import { z } from "zod";
import { AppError } from "@/lib/errors";
import { isValidISODate } from "@/lib/ocr/viz";
const text = z.string().max(5000).nullish();
const date = z.string().refine(v => !v || (isValidISODate(v.slice(0, 10)) && !Number.isNaN(new Date(v).getTime())), "Enter a valid date.").nullish();
const schemas: Record<string, z.ZodType> = {
  PASSPORT: z.object({ passportNumber: z.string().trim().min(1).max(100), issueDate: date, expiryDate: date, verificationStatus: z.string().min(1) }).passthrough(),
  MEDICAL: z.object({ centerName: text, medicalCenter: text, nationality: z.string().max(100).nullish(), testCountry: text, centerCode: text, reportNumber: z.string().max(200).nullish(), reportDate: date, result: z.enum(["FIT", "UNFIT", "IN_PROGRESS", "Fit", "Unfit", "Pending", "In Progress"]), testDate: date, expiryDate: date, tenFingerDone: z.boolean().nullish(), pictureCollected: z.boolean().nullish(), medicalSlip: z.boolean().nullish() }).passthrough(),
  PCC: z.object({ applicationNumber: z.string().trim().min(1).max(200), applicationDate: date, issueDate: date, expiryDate: date, result: text, status: text }).passthrough(),
  TAKAMUL: z.object({ certificateNumber: z.string().trim().min(1).max(200), registrationNumber: text, examDate: date, reportStatus: z.string().min(1) }).passthrough(),
  MOFA: z.object({ mofaNumber: z.string().trim().min(1).max(200), visaNumber: text, issueDate: date, expiryDate: date, status: text }).passthrough(),
  VISA_STAMPING: z.object({ visaNumber: z.string().trim().min(1).max(200), issueDate: date, expiryDate: date, visaStatus: text, status: text }).passthrough(),
  LABOR_APPROVAL: z.object({ applicationNo: z.string().trim().min(1).max(200), approvalStatus: z.string().min(1), offerLetterStatus: text }).passthrough(),
  MANPOWER: z.object({ reference: z.string().trim().min(1).max(200), status: z.string().min(1) }).passthrough(),
  FLIGHT: z.object({ airline: z.string().trim().min(1), flightNumber: z.string().trim().min(1), departureDate: z.string().min(1).refine(v => !Number.isNaN(new Date(v).getTime()), "Enter a valid departure date."), pnr: text, ticketNumber: text, departureAirport: text, destination: text, arrivalDate: date, baggage: text, connections: text, status: text }).passthrough(),
};
export function validateStageRecord(stageKey: string, data: Record<string, unknown>, custom = false) {
  if (custom) {
    z.object({ stageCode: z.string().min(1).max(100), stageName: z.string().max(200).nullish(), verificationStatus: z.string().min(1).max(200), formData: z.record(z.string().max(200), z.union([z.string().max(10000), z.number(), z.boolean(), z.null()])) }).parse(data);
  } else {
    const schema = schemas[stageKey];
    if (!schema) throw new AppError("INVALID_STAGE", "This stage does not support this form.", 422);
    schema.parse(data);
  }
}
