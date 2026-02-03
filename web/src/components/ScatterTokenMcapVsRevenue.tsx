import { useMemo } from "react";
import EChart from "./EChart";
import type { TokenRow } from "../lib/types";
import { categoryColor } from "../lib/categories";
import { formatNumber, formatUsd } from "../lib/format";

type Props = {
  tokens: TokenRow[];
  activeCategories: Set<string>;
};

function positive(n: unknown): n is number {
  return typeof n === "number" && Number.isFinite(n) && n > 0;
}

export default function ScatterTokenMcapVsRevenue({ tokens, activeCategories }: Props) {
  const filtered = useMemo(
    () =>
      tokens
        .filter((t) => activeCategories.has(t.category))
        .filter((t) => positive(t.revenue_1y) && positive(t.marketCap)),
    [tokens, activeCategories],
  );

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
    const byCategory = new Map<string, TokenRow[]>();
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
    }));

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

    return { series: [...lineSeries, ...scatterSeries], legendItems };
  }, [filtered, xMin, xMax]);

  const option = useMemo(() => {
    return {
      animation: false,
      grid: { left: 70, right: 18, top: 18, bottom: 48 },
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
        axisLabel: { formatter: (v: number) => formatUsd(v) },
        name: "Revenue (1y)",
        nameLocation: "middle",
        nameGap: 34,
      },
      yAxis: {
        type: "log",
        min: yMin,
        max: yMax,
        axisLabel: { formatter: (v: number) => formatUsd(v) },
        name: "Market Cap",
        nameLocation: "middle",
        nameGap: 50,
      },
      tooltip: {
        trigger: "item",
        formatter: (p: any) => {
          if (!Array.isArray(p.value) || p.value.length < 3) return "";
          const sp = p.value[2] as TokenRow;
          return [
            `<div style="font-weight:900">${sp.tokenName}</div>`,
            `<div style="color:#5B6475">${sp.category}</div>`,
            `<div style="margin-top:6px">Revenue (1y): <b>${formatUsd(sp.revenue_1y)}</b></div>`,
            `<div>Market Cap: <b>${formatUsd(sp.marketCap ?? 0)}</b></div>`,
            `<div>P/R: <b>${sp.pr ? formatNumber(sp.pr) : "—"}</b></div>`,
          ].join("");
        },
      },
      series,
    };
  }, [series, legendItems, xMin, xMax, yMin, yMax]);

  return (
    <div className="card cardPad" style={{ height: 360 }}>
      <div className="kpiLabel" style={{ marginBottom: 10 }}>
        Token Market Cap vs Revenue (1y)
      </div>
      <EChart option={option} height={310} />
    </div>
  );
}
