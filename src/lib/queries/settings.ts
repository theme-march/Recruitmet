export type GeneralSettings = {
  softwareName: string;
  softwareSubtitle: string;
  companyName: string;
  rlNumber: string;
  companyEmail: string;
  companyPhone: string;
  companyAddress: string;
  logoUrl: string;
  primaryColor: string;
  softwareVersion: string;
  // Database Backup Settings
  autoBackupEnabled: boolean;
  backupFrequency: "12hours" | "daily" | "weekly";
  backupTime: string;
  backupRetention: number;
  lastBackupAt: string | null;
};

export const DEFAULT_SETTINGS: GeneralSettings = {
  softwareName: "IRMS",
  softwareSubtitle: "International Recruitment Management System",
  companyName: "IRMS",
  rlNumber: "",
  companyEmail: "",
  companyPhone: "",
  companyAddress: "",
  logoUrl: "",
  primaryColor: "#007aff",
  softwareVersion: "2.4.0",
  autoBackupEnabled: true,
  backupFrequency: "daily",
  backupTime: "02:00",
  backupRetention: 14,
  lastBackupAt: null,
};

export interface BackupItem {
  filename: string;
  sizeBytes: number;
  sizeFormatted: string;
  createdAt: string;
  type: "manual" | "auto";
  format: "sql" | "json";
}

export interface DatabaseStats {
  totalTables: number;
  totalRows: number;
  databaseName: string;
  engine: string;
  backupsCount: number;
  totalBackupSizeBytes: number;
  totalBackupSizeFormatted: string;
  lastBackupAt: string | null;
}

export const settingsQueryKey = ["general-settings"] as const;

export const settingsQueryOptions = {
  queryKey: settingsQueryKey,
  queryFn: async (): Promise<GeneralSettings> => {
    const res = await fetch("/api/settings");
    if (!res.ok) throw new Error("Settings are not available for this account.");
    const json = await res.json();
    return { ...DEFAULT_SETTINGS, ...(json.data || {}) };
  },
  staleTime: 1000 * 60 * 5,
  retry: false,
};
