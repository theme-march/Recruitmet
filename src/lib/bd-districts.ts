/** The 64 districts of Bangladesh, with the common alternative spellings seen on passports. */
export const BD_DISTRICTS = [
  "Bagerhat", "Bandarban", "Barguna", "Barishal", "Bhola", "Bogura", "Brahmanbaria", "Chandpur", "Chapainawabganj", "Chattogram",
  "Chuadanga", "Cox's Bazar", "Cumilla", "Dhaka", "Dinajpur", "Faridpur", "Feni", "Gaibandha", "Gazipur", "Gopalganj",
  "Habiganj", "Jamalpur", "Jashore", "Jhalokati", "Jhenaidah", "Joypurhat", "Khagrachhari", "Khulna", "Kishoreganj", "Kurigram",
  "Kushtia", "Lakshmipur", "Lalmonirhat", "Madaripur", "Magura", "Manikganj", "Meherpur", "Moulvibazar", "Munshiganj", "Mymensingh",
  "Naogaon", "Narail", "Narayanganj", "Narsingdi", "Natore", "Netrokona", "Nilphamari", "Noakhali", "Pabna", "Panchagarh",
  "Patuakhali", "Pirojpur", "Rajbari", "Rajshahi", "Rangamati", "Rangpur", "Satkhira", "Shariatpur", "Sherpur", "Sirajganj",
  "Sunamganj", "Sylhet", "Tangail", "Thakurgaon",
] as const;

const ALIASES: Record<string, string> = {
  chittagong: "Chattogram", comilla: "Cumilla", barisal: "Barishal", bogra: "Bogura", jessore: "Jashore", jhalakathi: "Jhalokati",
  jhalakati: "Jhalokati", khagrachari: "Khagrachhari", khagrachhari: "Khagrachhari", laxmipur: "Lakshmipur", lakshmipur: "Lakshmipur",
  lakhsmipur: "Lakshmipur", maulvibazar: "Moulvibazar", moulvibazar: "Moulvibazar", nawabganj: "Chapainawabganj", "chapai nawabganj": "Chapainawabganj",
  netrakona: "Netrokona", nilphamary: "Nilphamari", "coxs bazar": "Cox's Bazar", "cox bazar": "Cox's Bazar", "coxsbazar": "Cox's Bazar",
  brahmanbaria: "Brahmanbaria", habiganj: "Habiganj", joypurhat: "Joypurhat", jaipurhat: "Joypurhat", lalmonirhat: "Lalmonirhat",
  patuakhali: "Patuakhali", narshingdi: "Narsingdi", narsingdi: "Narsingdi", munshiganj: "Munshiganj", sirajganj: "Sirajganj",
};

const norm = (s: string) => s.toLowerCase().replace(/[^a-z\s]/g, " ").replace(/\s+/g, " ").trim();

/** Finds the district named in free text (e.g. a passport address or place of birth). The last mention wins: addresses end with the district. */
export function matchDistrict(text: string): string {
  const hay = ` ${norm(text)} `;
  if (!hay.trim()) return "";
  let best = "";
  let bestAt = -1;
  const candidates: Array<[string, string]> = [
    ...BD_DISTRICTS.map((d) => [norm(d), d] as [string, string]),
    ...Object.entries(ALIASES).map(([k, v]) => [norm(k), v] as [string, string]),
  ];
  for (const [key, district] of candidates) {
    const at = hay.lastIndexOf(` ${key} `);
    if (at >= bestAt && at !== -1) {
      best = district;
      bestAt = at;
    }
  }
  return best;
}

const lev = (a: string, b: string): number => {
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
  }
  return dp[a.length][b.length];
};

/**
 * Maps a scanner-garbled word ("BARSHAL", "BARKHAL") to the district it most likely is. Long names tolerate 2 wrong letters,
 * medium names 1, short names none, so ordinary place names are not turned into districts by accident.
 * Returns the district in upper case, or "" when nothing is close enough.
 */
export function fuzzyDistrict(word: string): string {
  const w = word.toLowerCase().replace(/[^a-z]/g, "");
  if (w.length < 5) return "";
  const limit = w.length >= 7 ? 2 : 1;
  let best = "";
  let bestDistance = limit + 1;
  for (const d of BD_DISTRICTS) {
    const key = d.toLowerCase().replace(/[^a-z]/g, "");
    if (Math.abs(key.length - w.length) > limit) continue;
    const dist = lev(w, key);
    if (dist < bestDistance) {
      best = d.toUpperCase();
      bestDistance = dist;
    }
  }
  return best;
}
