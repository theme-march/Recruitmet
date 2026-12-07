import { z } from "zod";
export const invoiceSettingsSchema = z.object({
  title: z.string().trim().min(1).max(100),
  companyName: z.string().trim().max(150), companyAddress: z.string().trim().max(500),
  companyEmail: z.string().trim().email().or(z.literal("")), companyPhone: z.string().trim().max(50),
  logoUrl: z.string().max(1_000_000).refine(value => value === "" || /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(value), "Upload a PNG, JPEG or WebP logo under 700 KB."),
  accentColor: z.string().regex(/^#[0-9a-fA-F]{6}$/), layout: z.enum(["classic", "branded", "minimal"]), fontFamily: z.enum(["sans", "serif"]),
  terms: z.string().trim().max(1500), footerNote: z.string().trim().max(500),
  depositorLabel: z.string().trim().min(1).max(100), authorizedLabel: z.string().trim().min(1).max(100),
  showLogo: z.boolean(), showSignatures: z.boolean(),
  registrationLine: z.string().trim().max(150).default(""), showRegistration: z.boolean().default(true),
});
