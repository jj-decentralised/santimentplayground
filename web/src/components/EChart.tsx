import ReactECharts from "echarts-for-react";
import { applyChartTheme } from "../lib/chartTheme";

export type EChartProps = {
  option: Record<string, unknown>;
  height?: number | string;
};

export default function EChart({ option, height = 360 }: EChartProps) {
  const themed = applyChartTheme(option);
  return (
    <ReactECharts
      option={themed}
      style={{ height, width: "100%" }}
      notMerge={true}
      lazyUpdate={true}
      opts={{ renderer: "canvas" }}
    />
  );
}
