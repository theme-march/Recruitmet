import { withApiAccess } from "@/lib/api-access";
import { getSession } from "@/lib/session";
import { AppError, errorResponse } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { z } from "zod";
import { DEFAULT_SETTINGS } from "@/lib/queries/settings";
import { loadGeneralSettings } from "@/lib/settings-server";

const settingsSchema = z.object({
  action: z.enum(["update", "reset"]).optional().default("update"),
  softwareName: z.string().trim().max(100).optional().default(DEFAULT_SETTINGS.softwareName),
  softwareSubtitle: z.string().trim().max(150).optional().default(DEFAULT_SETTINGS.softwareSubtitle),
  companyName: z.string().trim().max(150).optional().default(DEFAULT_SETTINGS.companyName),
  rlNumber: z.string().trim().max(100).optional().default(DEFAULT_SETTINGS.rlNumber),
  companyEmail: z.string().trim().email().or(z.string().trim().max(100)).optional().default(DEFAULT_SETTINGS.companyEmail),
  companyPhone: z.string().trim().max(50).optional().default(DEFAULT_SETTINGS.companyPhone),
  companyAddress: z.string().trim().max(500).optional().default(DEFAULT_SETTINGS.companyAddress),
  logoUrl: z.string().max(2_000_000).optional().default("").refine(
    (v) => v === "" || /^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(v) || /^https?:\/\/\S+$/i.test(v),
    "Logo must be a PNG/JPEG/WebP/GIF image or an http(s) URL."
  ), // data:image base64 or http(s) only
  primaryColor: z.string().trim().max(30).optional().default(DEFAULT_SETTINGS.primaryColor),
  softwareVersion: z.string().trim().max(30).optional().default(DEFAULT_SETTINGS.softwareVersion),
  autoBackupEnabled: z.boolean().optional().default(DEFAULT_SETTINGS.autoBackupEnabled),
  backupFrequency: z.enum(["12hours", "daily", "weekly"]).optional().default(DEFAULT_SETTINGS.backupFrequency),
  backupTime: z.string().trim().max(10).optional().default(DEFAULT_SETTINGS.backupTime),
  backupRetention: z.number().int().min(1).max(365).optional().default(DEFAULT_SETTINGS.backupRetention),
  lastBackupAt: z.string().nullable().optional().default(null),
});

async function GETHandler() {
  try {
    const session = await getSession();
    if (!session) throw new AppError("UNAUTHORIZED", "Sign in is required.", 401);

    const data = await loadGeneralSettings();
    return Response.json({ data });
  } catch (error) {
    return errorResponse(error);
  }
}

async function POSTHandler(request: Request) {
  try {
    const session = await getSession();
    if (!session) throw new AppError("UNAUTHORIZED", "Sign in is required.", 401);

    const json = await request.json();
    const parsed = settingsSchema.safeParse(json);
    if (!parsed.success) {
      throw new AppError("VALIDATION_ERROR", parsed.error.issues[0]?.message || "Invalid settings data.", 422);
    }

    const { action, ...fields } = parsed.data;

    // Reset action: restore all settings to system defaults
    if (action === "reset") {
      await prisma.systemSetting.deleteMany({
        where: {
          group: "GENERAL",
          key: {
            in: [
              "SOFTWARE_NAME",
              "SOFTWARE_SUBTITLE",
              "COMPANY_NAME",
              "RL_NUMBER",
              "COMPANY_EMAIL",
              "COMPANY_PHONE",
              "COMPANY_ADDRESS",
              "LOGO_URL",
              "PRIMARY_COLOR",
              "SOFTWARE_VERSION",
              "AUTO_BACKUP_ENABLED",
              "BACKUP_FREQUENCY",
              "BACKUP_TIME",
              "BACKUP_RETENTION",
            ],
          },
        },
      });

      return Response.json({
        ok: true,
        message: "Settings reset to defaults successfully.",
        data: DEFAULT_SETTINGS,
      });
    }

    // Save individual settings
    const entries: Array<[string, string]> = [
      ["SOFTWARE_NAME", fields.softwareName],
      ["SOFTWARE_SUBTITLE", fields.softwareSubtitle],
      ["COMPANY_NAME", fields.companyName],
      ["RL_NUMBER", fields.rlNumber],
      ["COMPANY_EMAIL", fields.companyEmail],
      ["COMPANY_PHONE", fields.companyPhone],
      ["COMPANY_ADDRESS", fields.companyAddress],
      ["LOGO_URL", fields.logoUrl],
      ["PRIMARY_COLOR", fields.primaryColor],
      ["SOFTWARE_VERSION", fields.softwareVersion],
      ["AUTO_BACKUP_ENABLED", String(fields.autoBackupEnabled)],
      ["BACKUP_FREQUENCY", fields.backupFrequency],
      ["BACKUP_TIME", fields.backupTime],
      ["BACKUP_RETENTION", String(fields.backupRetention)],
    ];

    await prisma.$transaction(
      entries.map(([key, val]) =>
        prisma.systemSetting.upsert({
          where: { group_key: { group: "GENERAL", key } },
          create: {
            group: "GENERAL",
            key,
            value: val,
            sensitive: false,
            updatedBy: session.userId,
          },
          update: {
            value: val,
            updatedBy: session.userId,
          },
        })
      )
    );

    const updated = await loadGeneralSettings();
    return Response.json({
      ok: true,
      message: "Settings updated successfully.",
      data: updated,
    });
  } catch (error) {
    return errorResponse(error);
  }
}

export const GET = withApiAccess("settings", GETHandler);
export const POST = withApiAccess("settings", POSTHandler);
