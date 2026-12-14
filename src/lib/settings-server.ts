import "server-only";
import { cache } from "react";
import { prisma } from "@/lib/prisma";
import { DEFAULT_SETTINGS, type GeneralSettings } from "@/lib/queries/settings";

// General Settings as saved by the administrator, falling back to the defaults for anything not set.
export const loadGeneralSettings = cache(async (): Promise<GeneralSettings> => {
  const rows = await prisma.systemSetting.findMany({ where: { group: "GENERAL" } });
  const map = new Map<string, string>();
  for (const row of rows) {
    if (row.value !== null && row.value !== undefined) map.set(row.key, String(row.value));
  }
  const autoBackup = map.get("AUTO_BACKUP_ENABLED");
  return {
    softwareName: map.get("SOFTWARE_NAME") || DEFAULT_SETTINGS.softwareName,
    softwareSubtitle: map.get("SOFTWARE_SUBTITLE") || DEFAULT_SETTINGS.softwareSubtitle,
    companyName: map.get("COMPANY_NAME") || DEFAULT_SETTINGS.companyName,
    rlNumber: map.get("RL_NUMBER") || DEFAULT_SETTINGS.rlNumber,
    companyEmail: map.get("COMPANY_EMAIL") || DEFAULT_SETTINGS.companyEmail,
    companyPhone: map.get("COMPANY_PHONE") || DEFAULT_SETTINGS.companyPhone,
    companyAddress: map.get("COMPANY_ADDRESS") || DEFAULT_SETTINGS.companyAddress,
    logoUrl: map.get("LOGO_URL") || DEFAULT_SETTINGS.logoUrl,
    primaryColor: map.get("PRIMARY_COLOR") || DEFAULT_SETTINGS.primaryColor,
    softwareVersion: map.get("SOFTWARE_VERSION") || DEFAULT_SETTINGS.softwareVersion,
    autoBackupEnabled: autoBackup !== undefined ? autoBackup === "true" || autoBackup === "1" : DEFAULT_SETTINGS.autoBackupEnabled,
    backupFrequency: (map.get("BACKUP_FREQUENCY") as GeneralSettings["backupFrequency"]) || DEFAULT_SETTINGS.backupFrequency,
    backupTime: map.get("BACKUP_TIME") || DEFAULT_SETTINGS.backupTime,
    backupRetention: parseInt(map.get("BACKUP_RETENTION") ?? "", 10) || DEFAULT_SETTINGS.backupRetention,
    lastBackupAt: map.get("LAST_BACKUP_AT") || null,
  };
});

// Branding and company identity only, safe to render on any page (including the login page).
export async function loadBrandSettings(): Promise<GeneralSettings> {
  try {
    const { softwareName, softwareSubtitle, companyName, rlNumber, companyEmail, companyPhone, companyAddress, logoUrl, primaryColor, softwareVersion } = await loadGeneralSettings();
    return { ...DEFAULT_SETTINGS, softwareName, softwareSubtitle, companyName, rlNumber, companyEmail, companyPhone, companyAddress, logoUrl, primaryColor, softwareVersion };
  } catch {
    return DEFAULT_SETTINGS;
  }
}
