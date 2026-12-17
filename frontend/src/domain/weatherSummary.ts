/** Beaufort wind words the backend sends, from weakest to strongest. */
export const WIND_CATEGORIES = [
  "calm",
  "light",
  "moderate",
  "fresh",
  "strong",
] as const;

export type WindCategory = (typeof WIND_CATEGORIES)[number];

export function isWindCategory(value: unknown): value is WindCategory {
  return (
    typeof value === "string" &&
    (WIND_CATEGORIES as readonly string[]).includes(value)
  );
}

export interface DayWeatherDetails {
  maxTempC?: number | null;
  minTempC?: number | null;
  humidityAtMaxPct?: number | null;
  humidityAtMinPct?: number | null;
  maxTempTimeLocal?: string | null;
  minTempTimeLocal?: string | null;
  uvIndexMax?: number | null;
  uvIndexMaxTimeLocal?: string | null;
  cumulativeRainfallMm?: number | null;
  precipProbMaxPct?: number | null;
  sunriseLocal?: string | null;
  sunsetLocal?: string | null;
  cloudCoverAtMaxPct?: number | null;
  cloudCoverAtMinPct?: number | null;
  /** Wind at the risk model's 1.1 m height, at the hour of the max temperature. */
  windAtMaxMs?: number | null;
  /** Wind at the risk model's 1.1 m height, at the hour of the min temperature. */
  windAtMinMs?: number | null;
  windCategoryAtMax?: WindCategory | null;
  windCategoryAtMin?: WindCategory | null;
}

export type DayWeatherMetricField = keyof DayWeatherDetails;
