import type {
  DayWeatherDetails,
  DayWeatherMetricField,
} from "@/domain/weatherSummary";

const KEY_PREFIX = "home.sections.forecast.weatherDetails";

export interface WeatherDetailsMetricDefinition {
  field: DayWeatherMetricField;
  unitKey?:
    | "celsius"
    | "percent"
    | "percentChance"
    | "kilometersPerHour"
    | "millimeters";
  decimals?: number;
  /** Multiplies the stored value before formatting, e.g. 3.6 for m/s to km/h. */
  factor?: number;
  /** Local HH:MM field appended as "value @ time" when both are available. */
  timeField?: DayWeatherMetricField;
}

const METERS_PER_SECOND_TO_KILOMETERS_PER_HOUR = 3.6;

export const WEATHER_DETAILS_METRICS: readonly WeatherDetailsMetricDefinition[] =
  [
    { field: "maxTempC", unitKey: "celsius", decimals: 1 },
    { field: "minTempC", unitKey: "celsius", decimals: 1 },
    { field: "humidityAtMaxPct", unitKey: "percent", decimals: 0 },
    { field: "humidityAtMinPct", unitKey: "percent", decimals: 0 },
    { field: "cloudCoverAtMaxPct", unitKey: "percent", decimals: 0 },
    { field: "cloudCoverAtMinPct", unitKey: "percent", decimals: 0 },
    {
      field: "windAtMaxMs",
      unitKey: "kilometersPerHour",
      decimals: 0,
      factor: METERS_PER_SECOND_TO_KILOMETERS_PER_HOUR,
    },
    {
      field: "windAtMinMs",
      unitKey: "kilometersPerHour",
      decimals: 0,
      factor: METERS_PER_SECOND_TO_KILOMETERS_PER_HOUR,
    },
    { field: "uvIndexMax", decimals: 1, timeField: "uvIndexMaxTimeLocal" },
    { field: "cumulativeRainfallMm", unitKey: "millimeters", decimals: 1 },
    { field: "precipProbMaxPct", unitKey: "percentChance", decimals: 0 },
    { field: "sunriseLocal" },
    { field: "sunsetLocal" },
  ] as const;

const METRIC_BY_FIELD = new Map(
  WEATHER_DETAILS_METRICS.map((metric) => [metric.field, metric]),
);

export function getWeatherMetricDefinition(
  field: DayWeatherMetricField,
): WeatherDetailsMetricDefinition {
  const metric = METRIC_BY_FIELD.get(field);

  if (!metric) {
    throw new Error(`Unknown weather metric field: ${field}`);
  }

  return metric;
}

/**
 * The conditions table has one column per temperature extreme. Each column
 * shows the weather at the hour of that extreme, which need not be the hour of
 * the highest risk, so the headings name the temperature and its hour
 * ("Min temp" over "at 6 am"), not the risk.
 */
export type WeatherConditionsColumnId = "atMinTemp" | "atMaxTemp";

export interface WeatherConditionsColumnDefinition {
  id: WeatherConditionsColumnId;
  labelKey: `${typeof KEY_PREFIX}.conditions.columns.${WeatherConditionsColumnId}`;
  timeField: DayWeatherMetricField;
}

export type WeatherConditionsRowId =
  | "temperature"
  | "humidity"
  | "cloudCover"
  | "wind";

export interface WeatherConditionsRowDefinition {
  id: WeatherConditionsRowId;
  labelKey: `${typeof KEY_PREFIX}.conditions.rows.${WeatherConditionsRowId}`;
  fields: Readonly<Record<WeatherConditionsColumnId, DayWeatherMetricField>>;
  /** Beaufort word shown under each value; only wind has one. */
  categoryFields?: Readonly<
    Record<WeatherConditionsColumnId, "windCategoryAtMin" | "windCategoryAtMax">
  >;
}

export const WEATHER_CONDITIONS_COLUMNS: readonly WeatherConditionsColumnDefinition[] =
  [
    {
      id: "atMinTemp",
      labelKey: `${KEY_PREFIX}.conditions.columns.atMinTemp`,
      timeField: "minTempTimeLocal",
    },
    {
      id: "atMaxTemp",
      labelKey: `${KEY_PREFIX}.conditions.columns.atMaxTemp`,
      timeField: "maxTempTimeLocal",
    },
  ];

export const WEATHER_CONDITIONS_ROWS: readonly WeatherConditionsRowDefinition[] =
  [
    {
      id: "temperature",
      labelKey: `${KEY_PREFIX}.conditions.rows.temperature`,
      fields: { atMinTemp: "minTempC", atMaxTemp: "maxTempC" },
    },
    {
      id: "humidity",
      labelKey: `${KEY_PREFIX}.conditions.rows.humidity`,
      fields: { atMinTemp: "humidityAtMinPct", atMaxTemp: "humidityAtMaxPct" },
    },
    {
      id: "cloudCover",
      labelKey: `${KEY_PREFIX}.conditions.rows.cloudCover`,
      fields: {
        atMinTemp: "cloudCoverAtMinPct",
        atMaxTemp: "cloudCoverAtMaxPct",
      },
    },
    {
      id: "wind",
      labelKey: `${KEY_PREFIX}.conditions.rows.wind`,
      fields: { atMinTemp: "windAtMinMs", atMaxTemp: "windAtMaxMs" },
      categoryFields: {
        atMinTemp: "windCategoryAtMin",
        atMaxTemp: "windCategoryAtMax",
      },
    },
  ];

export type WeatherDetailsItemId = "uv" | "rain" | "sunrise" | "sunset";

export interface WeatherDetailsItemDefinition {
  id: WeatherDetailsItemId;
  labelKey: `${typeof KEY_PREFIX}.items.${WeatherDetailsItemId}`;
  field: DayWeatherMetricField;
  /** Second metric shown on a line of its own as "label: value". */
  detail?: {
    field: DayWeatherMetricField;
    labelKey: `${typeof KEY_PREFIX}.items.${string}`;
  };
}

/** Items shown beside the conditions table, each on its own. */
export const WEATHER_DETAILS_SUMMARY_ITEMS: readonly WeatherDetailsItemDefinition[] =
  [
    { id: "uv", labelKey: `${KEY_PREFIX}.items.uv`, field: "uvIndexMax" },
    {
      id: "rain",
      labelKey: `${KEY_PREFIX}.items.rain`,
      field: "precipProbMaxPct",
      detail: {
        field: "cumulativeRainfallMm",
        labelKey: `${KEY_PREFIX}.items.rainTotal`,
      },
    },
  ];

/** Sunrise and sunset, always shown side by side. */
export const WEATHER_DETAILS_DAYLIGHT_ITEMS: readonly WeatherDetailsItemDefinition[] =
  [
    {
      id: "sunrise",
      labelKey: `${KEY_PREFIX}.items.sunrise`,
      field: "sunriseLocal",
    },
    {
      id: "sunset",
      labelKey: `${KEY_PREFIX}.items.sunset`,
      field: "sunsetLocal",
    },
  ];

export function getWeatherMetricValue(
  details: DayWeatherDetails,
  field: DayWeatherMetricField,
): string | number | null | undefined {
  return details[field];
}

export function isWeatherMetricAvailable(
  details: DayWeatherDetails,
  field: DayWeatherMetricField,
): boolean {
  const value = getWeatherMetricValue(details, field);

  if (value === null || value === undefined) {
    return false;
  }

  if (typeof value === "string") {
    return value.trim().length > 0;
  }

  return Number.isFinite(value);
}

/** Rows with a value in at least one column; the table hides the others. */
export function listAvailableWeatherConditionsRows(
  details: DayWeatherDetails,
  rows: readonly WeatherConditionsRowDefinition[] = WEATHER_CONDITIONS_ROWS,
): WeatherConditionsRowDefinition[] {
  return rows.filter((row) =>
    Object.values(row.fields).some((field) =>
      isWeatherMetricAvailable(details, field),
    ),
  );
}

/** True when the day has at least one table row or item to show. */
export function hasAnyWeatherDetail(details: DayWeatherDetails): boolean {
  return (
    listAvailableWeatherConditionsRows(details).length > 0 ||
    listAvailableWeatherItems(details, [
      ...WEATHER_DETAILS_SUMMARY_ITEMS,
      ...WEATHER_DETAILS_DAYLIGHT_ITEMS,
    ]).length > 0
  );
}

/** Items whose main value or detail value is available. */
export function listAvailableWeatherItems(
  details: DayWeatherDetails,
  items: readonly WeatherDetailsItemDefinition[],
): WeatherDetailsItemDefinition[] {
  return items.filter(
    (item) =>
      isWeatherMetricAvailable(details, item.field) ||
      (item.detail !== undefined &&
        isWeatherMetricAvailable(details, item.detail.field)),
  );
}
