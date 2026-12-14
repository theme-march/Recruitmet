"use client";

import { createContext, useContext } from "react";
import { useQuery } from "@tanstack/react-query";
import { DEFAULT_SETTINGS, settingsQueryOptions, type GeneralSettings } from "@/lib/queries/settings";

const BrandContext = createContext<GeneralSettings>(DEFAULT_SETTINGS);

export function BrandProvider({ brand, children }: { brand: GeneralSettings; children: React.ReactNode }) {
  return <BrandContext.Provider value={brand}>{children}</BrandContext.Provider>;
}

/** The server-rendered branding. Use on pages a signed-out visitor sees. */
export function usePublicBrand() {
  return useContext(BrandContext);
}

/** Live General Settings for staff; the server-rendered branding until loaded, and for agent accounts. */
export function useBrand() {
  const initial = useContext(BrandContext);
  return useQuery(settingsQueryOptions).data ?? initial;
}
