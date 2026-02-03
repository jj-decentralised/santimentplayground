import { useMemo } from "react";
import EChart from "./EChart";
import { formatUsd } from "../lib/format";

type Row = { month: string; fees: number; revenue: number };

export default function Trend({ data }: { data: Row[] }) {
  const option = useMemo(() => {
    if (!data || data.length === 0) return null;
    return {
      animation: false,
      grid: { left: 70, right: 18, top: 18, bottom: 40 },
      tooltip: {
        trigger: "axis",
        backgroundColor: "#fff",
        borderColor: "#E7E9F0",
        borderWidth: 1,
        extraCssText: "border-radius:14px;box-shadow:0 24px 80px rgba(9,12,20,0.18);",
        textStyle: { color: "#0B0F1A", fontFamily: "Inter" },
        formatter: (params: any) => {
          const row = params?.[0]?.axisValueLabel;
          const items = (params ?? []).map((p: any) => `${p.marker} ${p.seriesName}: <b>${formatUsd(p.data)}</b>`);
          return `<div style="font-weight:900">${row}</div><div style="margin-top:6px">${items.join("<br/>")}</div>`;
        },
      },
      legend: {
        top: 0,
        textStyle: { color: "#5B6475", fontFamily: "Inter", fontWeight: 700 },
      },
      xAxis: {
        type: "category",
        data: data.map((r) => r.month),
        axisTick: { show: false },
        axisLine: { lineStyle: { color: "#E7E9F0" } },
        axisLabel: { color: "#5B6475", fontFamily: "Inter", fontWeight: 700 },
      },
      yAxis: {
        type: "value",
        axisLine: { show: false },
        splitLine: { lineStyle: { color: "#EEF0F5" } },
        axisLabel: { color: "#5B6475", fontFamily: "Inter", fontWeight: 700, formatter: (v: number) => formatUsd(v) },
      },
      series: [
        {
          type: "line",
          name: "Revenue",
          data: data.map((r) => r.revenue),
          smooth: true,
          symbol: "none",
          lineStyle: { color: "#2F5BFF", width: 2 },
          areaStyle: { color: "rgba(47, 91, 255, 0.08)" },
        },
        {
          type: "line",
          name: "Fees",
          data: data.map((r) => r.fees),
          smooth: true,
          symbol: "none",
          lineStyle: { color: "rgba(17, 24, 39, 0.8)", width: 2 },
        },
      ],
    };
  }, [data]);

  if (!data || data.length === 0) {
    return (
      <div className="card cardPad">
        <p style={{ margin: 0, fontWeight: 800 }}>Trend unavailable</p>
        <p className="muted small" style={{ marginTop: 8 }}>
          DefiLlama overview chart data was not returned (or was excluded). The rest of the dashboard is still live.
        </p>
      </div>
    );
  }

  return (
    <div className="card cardPad" style={{ height: 320 }}>
      <EChart option={option as any} height={280} />
    </div>
  );
}
