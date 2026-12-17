import { afterEach, describe, expect, it, vi } from "vitest";
import { SVGRenderer } from "echarts/renderers";
import { echarts } from "@/lib/echartsSetup";
import { buildForecastOption } from "@/lib/riskCharts";
import { buildRiskGaugeOption } from "@/lib/riskGauge";

// The app draws on canvas; the test renders to an SVG string instead, which
// needs no browser. It is added here only, not in echartsSetup.ts.
echarts.use([SVGRenderer]);

const riskLevelLabels = {
  low: "Low",
  moderate: "Moderate",
  high: "High",
  extreme: "Extreme",
};

/**
 * Renders an option with only the registered ECharts parts and returns every
 * message ECharts printed, such as "Component tooltip is used but not
 * imported".
 */
function renderAndCollectEChartsMessages(
  option: Parameters<ReturnType<typeof echarts.init>["setOption"]>[0],
): string[] {
  const messages: string[] = [];
  const collect = (...args: unknown[]) => {
    const text = args.map(String).join(" ");
    if (text.includes("[ECharts]")) {
      messages.push(text);
    }
  };
  vi.spyOn(console, "error").mockImplementation(collect);
  vi.spyOn(console, "warn").mockImplementation(collect);
  vi.spyOn(console, "log").mockImplementation(collect);

  const chart = echarts.init(null, null, {
    renderer: "svg",
    ssr: true,
    width: 400,
    height: 300,
  });
  chart.setOption(option);
  chart.dispatchAction({ type: "showTip", seriesIndex: 0, dataIndex: 1 });
  chart.renderToSVGString();
  chart.dispose();

  return messages;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("echartsSetup registrations", () => {
  it("cover everything the forecast chart uses", () => {
    const option = buildForecastOption(
      [
        { time: "08:00", value: 0.5 },
        { time: "09:00", value: 2.5 },
        { time: "10:00", value: 3.4 },
      ],
      {
        xAxisName: "Time",
        yAxisRiskName: "Risk level",
        tooltipRiskLabel: "Risk",
        riskLevelLong: riskLevelLabels,
        locale: "en-AU",
      },
      "Today",
    );

    expect(renderAndCollectEChartsMessages(option)).toEqual([]);
  });

  it("cover everything the risk gauge uses", () => {
    const option = buildRiskGaugeOption(2.4, riskLevelLabels, false, 400);

    expect(renderAndCollectEChartsMessages(option)).toEqual([]);
  });
});
