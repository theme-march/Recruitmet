"use client";
import { useQuery } from "@tanstack/react-query";
import { canonicalModule, canonicalAction } from "@/lib/permission-policy";
import { meQueryOptions } from "@/lib/queries/me";
import { toAppRole } from "@/lib/roles";

export function useAccess() {
  const query = useQuery(meQueryOptions());
  const roleName = query.data?.data?.role || "";
  const roleKey = query.data?.data?.roleKey || toAppRole(roleName);
  const isSuperAdmin = roleKey === "SUPER_ADMIN";
  const isAccountant = roleKey === "ACCOUNTS";
  const isProcessingManager = roleKey === "PROCESSING_OFFICER";
  const isFrontDesk = roleKey === "CALL_CENTER";

  return {
    userId: query.data?.data?.id,
    roleName,
    roleKey,
    isSuperAdmin,
    isAccountant,
    isProcessingManager,
    isFrontDesk,
    allows: (module: string, action: string) => {
      if (isSuperAdmin) return true;
      const canonMod = canonicalModule(module);
      const act = canonicalAction(action).toLowerCase();
      const perms = (query.data?.data?.granularPermissions?.[canonMod] ?? []).map((a: string) => a.toLowerCase());
      if (perms.includes("*") || perms.includes(act)) return true;
      return false;
    },
  };
}
