import { useMemo } from "react";
import EChart from "./EChart";
import type { ScatterPoint } from "../lib/types";
import { categoryColor } from "../lib/categories";
import { formatPct, formatUsd } from "../lib/format";

type Props = {
  points: ScatterPoint[];
  activeCategories: Set<string>;
};

export default function ScatterRevenueVsHoldersShare({ points, activeCategories }: Props) {
  const filtered = useMemo(() => {
    return points
      .filter((p) => activeCategories.has(p.category))
      .filter((p) => Number.isFinite(p.revenue_1y) && p.revenue_1y > 0)
      .filter((p) => Number.isFinite(p.holdersShare_1y));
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
      data: pts.map((p) => [p.revenue_1y, p.holdersShare_1y, p]),
      symbolSize: 8,
      itemStyle: { color: categoryColor(cat), opacity: 0.86, borderColor: "rgba(15, 23, 42, 0.18)", borderWidth: 1 },
      emphasis: { scale: true, itemStyle: { borderColor: "rgba(255, 255, 255, 0.95)", borderWidth: 2 } },
    }));

    const topShare = [...filtered].sort((a, b) => (b.holdersShare_1y ?? 0) - (a.holdersShare_1y ?? 0)).slice(0, 3);
    const topRevenue = [...filtered].sort((a, b) => b.revenue_1y - a.revenue_1y).slice(0, 3);
    const highlightMap = new Map<string, ScatterPoint>();
    for (const p of [...topShare, ...topRevenue]) highlightMap.set(p.slug, p);
    const highlights = [...highlightMap.values()];
    const highlightSeries = highlights.length
      ? [
          {
            type: "scatter",
            name: "Outliers",
            data: highlights.map((p) => ({ name: p.name, value: [p.revenue_1y, p.holdersShare_1y, p] })),
            symbolSize: 12,
            itemStyle: { color: "#0F172A", borderColor: "#ffffff", borderWidth: 2 },
            label: {
              show: true,
              formatter: (p: any) => p.name,
              color: "#0F172A",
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
            textStyle: { color: "#5B6475", fontWeight: 700, fontSize: 10 },
            itemWidth: 10,
            itemHeight: 10,
          }
        : { show: false },
      xAxis: {
        type: "log",
        axisLabel: { formatter: (v: number) => formatUsd(v) },
        axisLine: { lineStyle: { color: "#E7E9F0" } },
        splitLine: { lineStyle: { color: "#EEF0F5" } },
        name: "Revenue (1y, log)",
        nameLocation: "middle",
        nameGap: 34,
      },
      yAxis: {
        type: "value",
        min: 0,
        max: 1,
        axisLine: { show: false },
        splitLine: { lineStyle: { color: "#EEF0F5" } },
        axisLabel: { formatter: (v: number) => formatPct(v) },
        name: "Tokenholder Share",
        nameLocation: "middle",
        nameGap: 50,
      },
      tooltip: {
        trigger: "item",
        formatter: (p: any) => {
          if (!Array.isArray(p.value) || p.value.length < 3) return "";
          const sp = p.value[2] as ScatterPoint;
          return [
            `<div style="font-weight:900">${sp.name}</div>`,
            `<div style="color:#5B6475">${sp.category}</div>`,
            `<div style="margin-top:6px">Revenue (1y): <b>${formatUsd(sp.revenue_1y)}</b></div>`,
            `<div>Tokenholder share: <b>${formatPct(sp.holdersShare_1y)}</b></div>`,
          ].join("");
        },
      },
      series,
    };
  }, [series, legendItems]);

  return (
    <div className="card cardPad" style={{ height: 360 }}>
      <div className="kpiLabel" style={{ marginBottom: 10 }}>
        Revenue vs Tokenholder Share (1y)
      </div>
      <EChart option={option} height={310} />
    </div>
  );
}
