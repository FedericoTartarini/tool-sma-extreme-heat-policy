import { describe, expect, it } from "vitest";
import {
  listAvailableWeatherConditionsRows,
  listAvailableWeatherItems,
  WEATHER_CONDITIONS_COLUMNS,
  WEATHER_DETAILS_DAYLIGHT_ITEMS,
  WEATHER_DETAILS_SUMMARY_ITEMS,
} from "@/domain/weatherDetailsRegistry";
import type { DayWeatherDetails } from "@/domain/weatherSummary";

const BASE_DETAILS: DayWeatherDetails = {
  maxTempC: 29.6,
  minTempC: 16.9,
  humidityAtMaxPct: 22,
  humidityAtMinPct: 49,
  maxTempTimeLocal: "14:00",
  minTempTimeLocal: "08:00",
};

describe("WEATHER_CONDITIONS_COLUMNS", () => {
  it("describes the hours of the min and max temperature, in that order", () => {
    expect(
      WEATHER_CONDITIONS_COLUMNS.map((column) => [column.id, column.timeField]),
    ).toEqual([
      ["atMinTemp", "minTempTimeLocal"],
      ["atMaxTemp", "maxTempTimeLocal"],
    ]);
  });
});

describe("listAvailableWeatherConditionsRows", () => {
  it("hides rows with no value in either column", () => {
    expect(
      listAvailableWeatherConditionsRows(BASE_DETAILS).map((row) => row.id),
    ).toEqual(["temperature", "humidity"]);
  });

  it("keeps a row when only one column has a value", () => {
    expect(
      listAvailableWeatherConditionsRows({
        ...BASE_DETAILS,
        cloudCoverAtMaxPct: 40,
        windAtMinMs: 1.2,
        windAtMaxMs: Number.NaN,
      }).map((row) => row.id),
    ).toEqual(["temperature", "humidity", "cloudCover", "wind"]);
  });

  it("pairs the wind speed of each column with its Beaufort word", () => {
    const [wind] = listAvailableWeatherConditionsRows({ windAtMaxMs: 3 });

    expect(wind.fields).toEqual({
      atMinTemp: "windAtMinMs",
      atMaxTemp: "windAtMaxMs",
    });
    expect(wind.categoryFields).toEqual({
      atMinTemp: "windCategoryAtMin",
      atMaxTemp: "windCategoryAtMax",
    });
  });
});

describe("listAvailableWeatherItems", () => {
  it("hides items without a main or detail value", () => {
    expect(
      listAvailableWeatherItems(
        BASE_DETAILS,
        WEATHER_DETAILS_SUMMARY_ITEMS,
      ).map((item) => item.id),
    ).toEqual([]);
  });

  it("keeps rain when only the daily total is available", () => {
    expect(
      listAvailableWeatherItems(
        { ...BASE_DETAILS, uvIndexMax: 7.4, cumulativeRainfallMm: 0 },
        WEATHER_DETAILS_SUMMARY_ITEMS,
      ).map((item) => item.id),
    ).toEqual(["uv", "rain"]);
  });

  it("lists sunrise and sunset in order", () => {
    expect(
      listAvailableWeatherItems(
        { sunriseLocal: "07:13", sunsetLocal: "18:56" },
        WEATHER_DETAILS_DAYLIGHT_ITEMS,
      ).map((item) => item.id),
    ).toEqual(["sunrise", "sunset"]);
  });
});
