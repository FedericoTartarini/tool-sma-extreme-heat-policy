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

// Register only what the risk charts (src/lib/riskCharts.ts) and the risk
// gauge (src/lib/riskGauge.ts) use, so the bundle leaves out the rest of
// ECharts. A new series type or option component must be added here, or
// ECharts skips it with a console error; echartsSetup.test.ts catches that.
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

export { echarts };
