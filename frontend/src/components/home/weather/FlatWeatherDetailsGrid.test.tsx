import { MantineProvider } from "@mantine/core";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { FlatWeatherDetailsGrid } from "@/components/home/weather/FlatWeatherDetailsGrid";
import type { DayWeatherDetails } from "@/domain/weatherSummary";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    // Shows interpolated values after the key so tests can find them.
    t: (key: string, options?: Record<string, string>) =>
      options ? [key, ...Object.values(options)].join("|") : key,
    i18n: { resolvedLanguage: "en" },
  }),
}));

const KEY = "home.sections.forecast.weatherDetails";

const DETAILS: DayWeatherDetails = {
  maxTempC: 29.6,
  minTempC: 16.9,
  humidityAtMaxPct: 22,
  humidityAtMinPct: 49,
  cloudCoverAtMaxPct: 40,
  cloudCoverAtMinPct: 15,
  windAtMaxMs: 3.4,
  windAtMinMs: 0.7,
  windCategoryAtMax: "moderate",
  windCategoryAtMin: "light",
  maxTempTimeLocal: "14:00",
  minTempTimeLocal: "08:00",
  uvIndexMax: 7.4,
  uvIndexMaxTimeLocal: "13:00",
  precipProbMaxPct: 55,
  cumulativeRainfallMm: 3.2,
  sunriseLocal: "06:30",
  sunsetLocal: "19:45",
};

function render(details: DayWeatherDetails | null, isMobile: boolean) {
  return renderToStaticMarkup(
    <MantineProvider>
      <FlatWeatherDetailsGrid details={details} isMobile={isMobile} />
    </MantineProvider>,
  );
}

describe("FlatWeatherDetailsGrid", () => {
  it.each([true, false])(
    "shows the conditions table with each column's hour (mobile: %s)",
    (isMobile) => {
      const markup = render(DETAILS, isMobile);

      expect(markup).toContain("<table");
      expect(markup).toContain(`${KEY}.conditions.columns.atMinTemp`);
      expect(markup).toContain(`${KEY}.conditions.columns.atMaxTemp`);
      expect(markup).toContain(`${KEY}.conditions.columnTime|8 am`);
      expect(markup).toContain(`${KEY}.conditions.columnTime|2 pm`);
      expect(markup.indexOf("celsius|16.9")).toBeGreaterThan(-1);
      expect(markup.indexOf("celsius|16.9")).toBeLessThan(
        markup.indexOf("celsius|29.6"),
      );
    },
  );

  it("shows wind in km/h with its Beaufort word", () => {
    const markup = render(DETAILS, false);

    expect(markup).toContain(`${KEY}.conditions.rows.wind`);
    // 3.4 m/s is 12.24 km/h.
    expect(markup).toContain(`${KEY}.units.kilometersPerHour|12<`);
    expect(markup).toContain(`${KEY}.windCategories.moderate`);
    expect(markup).toContain(`${KEY}.windCategories.light`);
  });

  it("puts rain chance and total in one item", () => {
    const markup = render(DETAILS, true);

    expect(markup).toContain(`${KEY}.items.rain`);
    expect(markup).toContain(`${KEY}.units.percentChance|55`);
    expect(markup).toContain(
      `${KEY}.labelValue|${KEY}.items.rainTotal|${KEY}.units.millimeters|3.2`,
    );
    expect(markup).toContain(`${KEY}.items.uv`);
    expect(markup).toContain("6:30 am");
    expect(markup).toContain("7:45 pm");
  });

  it("drops rows with no value and the table when no row is left", () => {
    const markup = render(
      { uvIndexMax: 7.4, sunriseLocal: "06:30", sunsetLocal: "19:45" },
      false,
    );

    expect(markup).not.toContain("<table");
    expect(markup).not.toContain(`${KEY}.conditions.rows.wind`);
    expect(markup).toContain(`${KEY}.items.uv`);
  });

  it("shows only the table, with no divider, when nothing else is available", () => {
    const markup = render(
      { maxTempC: 29.6, minTempC: 16.9, maxTempTimeLocal: "14:00" },
      false,
    );

    expect(markup).toContain("<table");
    expect(markup).not.toContain("mantine-Divider-root");
  });

  it("shows the full-calendar-day note only when requested", () => {
    const withoutNote = render(DETAILS, true);
    const withNote = renderToStaticMarkup(
      <MantineProvider>
        <FlatWeatherDetailsGrid
          details={DETAILS}
          isMobile
          showFullCalendarDayNote
        />
      </MantineProvider>,
    );

    expect(withoutNote).not.toContain(`${KEY}.fullCalendarDayNote`);
    expect(withNote).toContain(`${KEY}.fullCalendarDayNote`);
  });

  it.each([null, {}])(
    "renders an empty state when there is nothing to show (%j)",
    (details) => {
      const markup = render(details, true);

      expect(markup).toContain(`${KEY}.unavailableForDay`);
      expect(markup).not.toContain("<table");
    },
  );
});
