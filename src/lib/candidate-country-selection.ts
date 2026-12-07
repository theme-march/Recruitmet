export type CandidateCountry = { id: string; name: string; code: string; active: boolean };

/** Keep the form's country, displayed option and dependent requests in agreement. */
export function resolveCandidateCountry(countries: readonly CandidateCountry[], requested: string): string {
  const active = countries.filter(country => country.active);
  return active.find(country => country.name === requested)?.name ?? active[0]?.name ?? "";
}
