import { matchesCountry } from "./country-package-sync.ts";
import { selectPackageForCategory } from "./package-selection.ts";

type CountryWithPackages = {
  name: string;
  code: string;
  packages?: Array<{ name?: string; price: unknown; isDefault?: boolean; active?: boolean }>;
};

/** Country first, then work category; otherwise use the country's default or first active package. */
export function countryPackagePrice(countries: CountryWithPackages[], countryName: string, workCategory?: string | null): number {
  const country = countries.find(c => matchesCountry(c.name, c.code, countryName || ""));
  const chosen = selectPackageForCategory(country?.packages ?? [], workCategory);
  const price = Number(chosen?.price ?? 0);
  return Number.isFinite(price) ? price : 0;
}
