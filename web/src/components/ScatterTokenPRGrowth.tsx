import { useMemo } from "react";
import EChart from "./EChart";
import type { TokenRow } from "../lib/types";
import { categoryColor } from "../lib/categories";
import { formatNumber, formatPct, formatUsd } from "../lib/format";

type Props = {
  tokens: TokenRow[];
  activeCategories: Set<string>;
};

export default function ScatterTokenPRGrowth({ tokens, activeCategories }: Props) {
  const filtered = useMemo(() => {
    return tokens
      .filter((t) => activeCategories.has(t.category))
      .filter((t) => typeof t.pr === "number" && Number.isFinite(t.pr) && (t.pr ?? 0) > 0)
      .filter((t) => typeof t.growth_annualized === "number" && Number.isFinite(t.growth_annualized));
  }, [tokens, activeCategories]);

  const series = useMemo(() => {
    const byCategory = new Map<string, TokenRow[]>();
    for (const p of filtered) {
      const arr = byCategory.get(p.category) ?? [];
      arr.push(p);
      byCategory.set(p.category, arr);
    }
    return [...byCategory.entries()].map(([cat, pts]) => ({
      type: "scatter",
      name: cat,
      data: pts.map((p) => [p.growth_annualized, p.pr, p]),
      symbolSize: 8,
      itemStyle: { color: categoryColor(cat), opacity: 0.86, borderColor: "rgba(15, 23, 42, 0.18)", borderWidth: 1 },
    }));
  }, [filtered]);

  const option = useMemo(() => {
    return {
      animation: false,
      grid: { left: 70, right: 18, top: 18, bottom: 52 },
      legend: { bottom: 6, type: "scroll" },
      xAxis: {
        type: "value",
        min: 0,
        axisLabel: { formatter: (v: number) => formatNumber(v) },
        name: "Revenue Momentum (30d annualized / 1y)",
        nameLocation: "middle",
        nameGap: 34,
      },
      yAxis: {
        type: "log",
        axisLabel: { formatter: (v: number) => formatNumber(v) },
        name: "P/R",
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
            `<div style="margin-top:6px">Momentum: <b>${formatNumber(sp.growth_annualized)}</b></div>`,
            `<div>P/R: <b>${sp.pr ? formatNumber(sp.pr) : "—"}</b></div>`,
            `<div>Revenue (1y): <b>${formatUsd(sp.revenue_1y)}</b></div>`,
            `<div>Take-rate: <b>${formatPct(sp.takeRate_1y)}</b></div>`,
          ].join("");
        },
      },
      series,
    };
  }, [series]);

  return (
    <div className="card cardPad" style={{ height: 360 }}>
      <div className="kpiLabel" style={{ marginBottom: 10 }}>
        P/R vs Revenue Momentum (Token)
      </div>
      <EChart option={option} height={310} />
    </div>
  );
}

