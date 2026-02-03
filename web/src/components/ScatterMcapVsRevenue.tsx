import { useMemo } from "react";
import EChart from "./EChart";
import type { ScatterPoint } from "../lib/types";
import { categoryColor } from "../lib/categories";
import { formatNumber, formatPct, formatUsd } from "../lib/format";

type Props = {
  points: ScatterPoint[];
  activeCategories: Set<string>;
};

function positive(n: unknown): n is number {
  return typeof n === "number" && Number.isFinite(n) && n > 0;
}

export default function ScatterMcapVsRevenue({ points, activeCategories }: Props) {
  const filtered = useMemo(() => {
    return points
      .filter((p) => activeCategories.has(p.category))
      .filter((p) => positive(p.revenue_1y) && positive(p.marketCap));
  }, [points, activeCategories]);

  const { xMin, xMax, yMin, yMax } = useMemo(() => {
    let xMin = Infinity;
    let xMax = 0;
    let yMin = Infinity;
    let yMax = 0;
    for (const p of filtered) {
      xMin = Math.min(xMin, p.revenue_1y);
      xMax = Math.max(xMax, p.revenue_1y);
      yMin = Math.min(yMin, p.marketCap ?? Infinity);
      yMax = Math.max(yMax, p.marketCap ?? 0);
    }
    if (!Number.isFinite(xMin) || xMax <= 0) return { xMin: 1, xMax: 10, yMin: 1, yMax: 10 };
    return { xMin: xMin * 0.9, xMax: xMax * 1.1, yMin: yMin * 0.9, yMax: yMax * 1.1 };
  }, [filtered]);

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
      data: pts.map((p) => [p.revenue_1y, p.marketCap, p]),
      symbolSize: 8,
      itemStyle: { color: categoryColor(cat), opacity: 0.86, borderColor: "rgba(15, 23, 42, 0.18)", borderWidth: 1 },
      emphasis: { scale: true, itemStyle: { borderColor: "rgba(255, 255, 255, 0.95)", borderWidth: 2 } },
    }));

    const topRevenue = [...filtered].sort((a, b) => (b.revenue_1y ?? 0) - (a.revenue_1y ?? 0)).slice(0, 3);
    const topPR = [...filtered]
      .filter((p) => typeof p.pr === "number" && p.pr > 0)
      .sort((a, b) => (b.pr ?? 0) - (a.pr ?? 0))
      .slice(0, 3);
    const highlightMap = new Map<string, ScatterPoint>();
    for (const p of [...topRevenue, ...topPR]) highlightMap.set(p.slug, p);
    const highlights = [...highlightMap.values()];
    const highlightSeries = highlights.length
      ? [
          {
            type: "scatter",
            name: "Outliers",
            data: highlights.map((p) => ({ name: p.name, value: [p.revenue_1y, p.marketCap, p] })),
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

    const multiples = [1, 5, 10, 20];
    const lineSeries = multiples.map((m) => ({
      type: "line",
      name: `P/R ${m}x`,
      data: [
        [xMin, m * xMin],
        [xMax, m * xMax],
      ],
      lineStyle: { color: "rgba(17, 24, 39, 0.22)", width: 1, type: "dashed" },
      showSymbol: false,
      silent: true,
      tooltip: { show: false },
    }));

    return { series: [...lineSeries, ...scatterSeries, ...highlightSeries], legendItems };
  }, [filtered, xMin, xMax]);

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
        type: "log",
        min: xMin,
        max: xMax,
        axisLabel: { color: "#5B6475", fontFamily: "Inter", fontWeight: 700, formatter: (v: number) => formatUsd(v) },
        axisLine: { lineStyle: { color: "#E7E9F0" } },
        splitLine: { lineStyle: { color: "#EEF0F5" } },
        name: "Revenue (1y)",
        nameLocation: "middle",
        nameGap: 34,
        nameTextStyle: { color: "#5B6475", fontFamily: "Inter", fontWeight: 800 },
      },
      yAxis: {
        type: "log",
        min: yMin,
        max: yMax,
        axisLabel: { color: "#5B6475", fontFamily: "Inter", fontWeight: 700, formatter: (v: number) => formatUsd(v) },
        axisLine: { show: false },
        splitLine: { lineStyle: { color: "#EEF0F5" } },
        name: "Market Cap",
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
            `<div style="margin-top:6px">Revenue (1y): <b>${formatUsd(sp.revenue_1y)}</b></div>`,
            `<div>Market Cap: <b>${formatUsd(sp.marketCap ?? 0)}</b></div>`,
            `<div>P/R: <b>${sp.pr ? formatNumber(sp.pr) : "—"}</b></div>`,
            `<div>Take-rate: <b>${formatPct(sp.takeRate_1y)}</b></div>`,
          ].join("");
        },
      },
      series,
    };
  }, [series, legendItems, xMin, xMax, yMin, yMax]);

  return (
    <div className="card cardPad" style={{ height: 360 }}>
      <div className="kpiLabel" style={{ marginBottom: 10 }}>
        Market Cap vs Annual Revenue (1y)
      </div>
      <EChart option={option} height={310} />
    </div>
  );
}
