import { Box } from "@mantine/core";
import type { EChartsOption, EChartsType } from "echarts";
import { GaugeChart, LineChart, ScatterChart } from "echarts/charts";
import {
  AxisPointerComponent,
  GraphicComponent,
  GridComponent,
  TitleComponent,
  TooltipComponent,
} from "echarts/components";
import * as echarts from "echarts/core";
import { LegacyGridContainLabel } from "echarts/features";
import { CanvasRenderer } from "echarts/renderers";
import { useCallback, useEffect, useRef } from "react";

// Register only what the risk charts (src/lib/riskCharts.ts) and the risk
// gauge (src/lib/riskGauge.ts) use, so the bundle leaves out the rest of
// ECharts. A new series type or option component must be added here, or
// ECharts skips it with a console error.
echarts.use([
  GaugeChart,
  LineChart,
  ScatterChart,
  AxisPointerComponent,
  GraphicComponent,
  GridComponent,
  TitleComponent,
  TooltipComponent,
  // The forecast chart's grid uses `containLabel`, which ECharts 6 ignores
  // unless this is registered, and the axis labels could then be clipped.
  LegacyGridContainLabel,
  CanvasRenderer,
]);

interface EChartProps {
  option: EChartsOption;
  height: number;
  bindChart?:
    | ((chart: EChartsType, container: HTMLDivElement) => void | (() => void))
    | undefined;
}

/**
 * Hosts and resizes an ECharts instance for the provided option payload.
 */
export function EChart({ option, height, bindChart }: EChartProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<EChartsType | null>(null);
  const optionRef = useRef(option);
  const bindChartRef = useRef(bindChart);
  const bindCleanupRef = useRef<(() => void) | null>(null);

  const cleanupBinding = useCallback(() => {
    bindCleanupRef.current?.();
    bindCleanupRef.current = null;
  }, []);

  const applyOption = useCallback(
    (chart: EChartsType, nextOption: EChartsOption) => {
      chart.setOption(nextOption, {
        notMerge: false,
        lazyUpdate: true,
      });
    },
    [],
  );

  const syncBinding = useCallback(
    (chart: EChartsType, container: HTMLDivElement) => {
      cleanupBinding();

      const nextBindChart = bindChartRef.current;

      if (!nextBindChart) {
        return;
      }

      bindCleanupRef.current = nextBindChart(chart, container) ?? null;
    },
    [cleanupBinding],
  );

  const ensureChart = useCallback(() => {
    const container = containerRef.current;

    if (!container) {
      return null;
    }

    if (chartRef.current && !chartRef.current.isDisposed()) {
      return chartRef.current;
    }

    if (container.clientWidth <= 0 || container.clientHeight <= 0) {
      return null;
    }

    const chart = echarts.init(container);
    chartRef.current = chart;
    applyOption(chart, optionRef.current);
    syncBinding(chart, container);

    return chart;
  }, [applyOption, syncBinding]);

  useEffect(() => {
    const container = containerRef.current;

    if (!container) {
      return;
    }

    let frameId = 0;
    const chart = ensureChart();

    if (chart && !chart.isDisposed()) {
      chart.resize();
    }

    const resizeObserver = new ResizeObserver(() => {
      cancelAnimationFrame(frameId);
      frameId = requestAnimationFrame(() => {
        if (container.clientWidth <= 0 || container.clientHeight <= 0) {
          return;
        }

        const chart = ensureChart();

        if (!chart || chart.isDisposed()) {
          return;
        }

        chart.resize();
      });
    });

    resizeObserver.observe(container);

    return () => {
      resizeObserver.disconnect();
      cancelAnimationFrame(frameId);
      cleanupBinding();
      if (chartRef.current && !chartRef.current.isDisposed()) {
        chartRef.current.dispose();
      }
      chartRef.current = null;
    };
  }, [cleanupBinding, ensureChart]);

  useEffect(() => {
    optionRef.current = option;

    const chart = ensureChart();

    if (chart && !chart.isDisposed()) {
      applyOption(chart, option);
    }
  }, [applyOption, ensureChart, option]);

  useEffect(() => {
    bindChartRef.current = bindChart;

    const chart = chartRef.current;
    const container = containerRef.current;

    if (!chart || chart.isDisposed() || !container) {
      return;
    }

    syncBinding(chart, container);
  }, [bindChart, syncBinding]);

  return <Box ref={containerRef} h={height} />;
}
