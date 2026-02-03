import { useMemo } from "react";
import EChart from "./EChart";
import type { ScatterPoint } from "../lib/types";
import { categoryColor } from "../lib/categories";
import { formatNumber, formatPct, formatUsd } from "../lib/format";

type Props = {
  points: ScatterPoint[];
  activeCategories: Set<string>;
};

export default function ScatterTakeRateVsPR({ points, activeCategories }: Props) {
  const filtered = useMemo(() => {
    return points
      .filter((p) => activeCategories.has(p.category))
      .filter((p) => typeof p.pr === "number" && Number.isFinite(p.pr) && (p.pr ?? 0) > 0)
      .filter((p) => typeof p.takeRate_1y === "number" && Number.isFinite(p.takeRate_1y));
  }, [points, activeCategories]);

  const { series, legendItems } = useMemo(() => {
    const byCategory = new Map<string, ScatterPoint[]>();
    for (const p of filtered) {
      const arr = byCategory.get(p.category) ?? [];
      arr.push(p);
      byCategory.set(p.category, arr);
    }
    const legendItems = [...byCategory.keys()];
    const scatterSeries = [...byCategory.entries()].map(([cat, pts]) => ({
      type: "scatter",
      name: cat,
      data: pts.map((p) => [p.takeRate_1y, p.pr, p]),
      symbolSize: 8,
      itemStyle: { color: categoryColor(cat), opacity: 0.86, borderColor: "rgba(15, 23, 42, 0.18)", borderWidth: 1 },
      emphasis: { scale: true, itemStyle: { borderColor: "rgba(255, 255, 255, 0.95)", borderWidth: 2 } },
    }));

    const topPR = [...filtered].sort((a, b) => (b.pr ?? 0) - (a.pr ?? 0)).slice(0, 3);
    const topTake = [...filtered].sort((a, b) => (b.takeRate_1y ?? 0) - (a.takeRate_1y ?? 0)).slice(0, 3);
    const highlightMap = new Map<string, ScatterPoint>();
    for (const p of [...topPR, ...topTake]) highlightMap.set(p.slug, p);
    const highlights = [...highlightMap.values()];
    const highlightSeries = highlights.length
      ? [
          {
            type: "scatter",
            name: "Outliers",
            data: highlights.map((p) => ({ name: p.name, value: [p.takeRate_1y, p.pr, p] })),
            symbolSize: 12,
            itemStyle: { color: "#0F172A", borderColor: "#ffffff", borderWidth: 2 },
            label: {
              show: true,
              formatter: (p: any) => p.name,
              color: "#0F172A",
              fontFamily: "Inter",
              fontWeight: 800,
              position: "top",
            },
          },
        ]
      : [];

    return { series: [...scatterSeries, ...highlightSeries], legendItems };
  }, [filtered]);

  const option = useMemo(() => {
    return {
      animation: false,
      grid: { left: 70, right: 18, top: 18, bottom: 52 },
      legend: legendItems.length
        ? {
            bottom: 6,
            data: legendItems,
            textStyle: { color: "#5B6475", fontFamily: "Inter", fontWeight: 700, fontSize: 10 },
            itemWidth: 10,
            itemHeight: 10,
          }
        : { show: false },
      xAxis: {
        type: "value",
        min: 0,
        max: "dataMax",
        axisLabel: { color: "#5B6475", fontFamily: "Inter", fontWeight: 700, formatter: (v: number) => formatPct(v) },
        axisLine: { lineStyle: { color: "#E7E9F0" } },
        splitLine: { lineStyle: { color: "#EEF0F5" } },
        name: "Take-rate (Revenue / Fees)",
        nameLocation: "middle",
        nameGap: 34,
        nameTextStyle: { color: "#5B6475", fontFamily: "Inter", fontWeight: 800 },
      },
      yAxis: {
        type: "log",
        axisLabel: { color: "#5B6475", fontFamily: "Inter", fontWeight: 700, formatter: (v: number) => formatNumber(v) },
        axisLine: { show: false },
        splitLine: { lineStyle: { color: "#EEF0F5" } },
        name: "P/R",
        nameLocation: "middle",
        nameGap: 50,
        nameTextStyle: { color: "#5B6475", fontFamily: "Inter", fontWeight: 800 },
      },
      tooltip: {
        trigger: "item",
        backgroundColor: "#fff",
        borderColor: "#E7E9F0",
        borderWidth: 1,
        extraCssText: "border-radius:14px;box-shadow:0 24px 80px rgba(9,12,20,0.18);",
        textStyle: { color: "#0B0F1A", fontFamily: "Inter" },
        formatter: (p: any) => {
          if (!Array.isArray(p.value) || p.value.length < 3) return "";
          const sp = p.value[2] as ScatterPoint;
          return [
            `<div style="font-weight:900">${sp.name}</div>`,
            `<div style="color:#5B6475">${sp.category}</div>`,
            `<div style="margin-top:6px">Take-rate: <b>${formatPct(sp.takeRate_1y)}</b></div>`,
            `<div>P/R: <b>${sp.pr ? formatNumber(sp.pr) : "—"}</b></div>`,
            `<div>Revenue (1y): <b>${formatUsd(sp.revenue_1y)}</b></div>`,
          ].join("");
        },
      },
      series,
    };
  }, [series, legendItems]);

  return (
    <div className="card cardPad" style={{ height: 360 }}>
      <div className="kpiLabel" style={{ marginBottom: 10 }}>
        Take-rate vs P/R (1y)
      </div>
      <EChart option={option} height={310} />
    </div>
  );
}
