// Organisation facts used across the app.

export const ORG = {
  name: "Satisfy Food Rescue",
  shortName: "Satisfy",
  base: "Rangiora, North Canterbury",
  website: "https://www.satisfyfoodrescue.org.nz",
  coverage: "Waimakariri, Hurunui and Christchurch City",
  coordinatorEmail: "volunteering@satisfyfoodrescue.org.nz",
};

/** The impact figures on the home page of Satisfy's website. The live ones
 *  are read from the website every hour (src/lib/impact.ts); these are the
 *  figures as of the last release, shown until the first read succeeds. */
export type ImpactFigures = {
  kgRescued: number;
  meals: number;
  co2Tonnes: number;
  /** The financial year the CO₂e figure is for, e.g. "2025/26". */
  co2Period: string;
};

export const IMPACT_FALLBACK: ImpactFigures = {
  kgRescued: 2_640_890,
  meals: 6_793_794,
  co2Tonnes: 1_128,
  co2Period: "2025/26",
};

/** The start of Satisfy's first year of food rescue: its first annual report
 *  covers April 2016 to March 2017. */
export const RESCUING_SINCE = "2016-04-01";

/** Whole years of food rescue on a day (YYYY-MM-DD), for "over 10 years". */
export function yearsRunning(today: string): number {
  const years = Number(today.slice(0, 4)) - Number(RESCUING_SINCE.slice(0, 4));
  return today.slice(5) < RESCUING_SINCE.slice(5) ? years - 1 : years;
}

export function formatCount(n: number): string {
  return new Intl.NumberFormat("en-NZ").format(n);
}

export function compactCount(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${Math.round(n / 1_000)}k`;
  return String(n);
}
