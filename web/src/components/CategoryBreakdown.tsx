import { useMemo } from "react";
import EChart from "./EChart";
import { categoryColor } from "../lib/categories";
import type { CategoryRow } from "../lib/types";
import { formatPct, formatUsd } from "../lib/format";

type Props = {
  metric: "revenue" | "fees";
  byCategory: CategoryRow[];
  activeCategories: Set<string>;
};

export default function CategoryBreakdown({ metric, byCategory, activeCategories }: Props) {
  const filtered = useMemo(() => byCategory.filter((r) => activeCategories.has(r.category)), [byCategory, activeCategories]);

  const total = useMemo(() => filtered.reduce((acc, r) => acc + (metric === "revenue" ? r.revenue : r.fees), 0), [filtered, metric]);

  const barOption = useMemo(() => {
    const values = filtered.map((r) => (metric === "revenue" ? r.revenue : r.fees));
    const categories = filtered.map((r) => r.category);
    return {
      backgroundColor: "transparent",
      grid: { left: 70, right: 20, top: 18, bottom: 40 },
      xAxis: {
        type: "category",
        data: categories,
        axisTick: { show: false },
        axisLine: { lineStyle: { color: "#E7E9F0" } },
        axisLabel: { color: "#5B6475", fontFamily: "Inter", fontWeight: 700, rotate: -12 },
      },
      yAxis: {
        type: "value",
        axisLine: { show: false },
        splitLine: { lineStyle: { color: "#EEF0F5" } },
        axisLabel: { color: "#5B6475", fontFamily: "Inter", fontWeight: 700, formatter: (v: number) => formatUsd(v) },
      },
      tooltip: {
        trigger: "axis",
        axisPointer: { type: "shadow" },
        backgroundColor: "#fff",
        borderColor: "#E7E9F0",
        borderWidth: 1,
        extraCssText: "border-radius:14px;box-shadow:0 24px 80px rgba(9,12,20,0.18);",
        textStyle: { color: "#0B0F1A", fontFamily: "Inter" },
        formatter: (params: any) => {
          const p = params?.[0];
          if (!p) return "";
          return `<div style="font-weight:800">${p.name}</div><div>${metric === "revenue" ? "Revenue" : "Fees"}: <b>${formatUsd(
            p.value,
          )}</b></div>`;
        },
      },
      series: [
        {
          type: "bar",
          data: values.map((v, i) => ({
            value: v,
            itemStyle: { color: categoryColor(categories[i]) },
            emphasis: { itemStyle: { opacity: 0.9 } },
          })),
          barWidth: 28,
          borderRadius: [10, 10, 0, 0],
        },
      ],
    };
  }, [filtered, metric]);

  const donutOption = useMemo(() => {
    return {
      backgroundColor: "transparent",
      tooltip: {
        trigger: "item",
        backgroundColor: "#fff",
        borderColor: "#E7E9F0",
        borderWidth: 1,
        extraCssText: "border-radius:14px;box-shadow:0 24px 80px rgba(9,12,20,0.18);",
        textStyle: { color: "#0B0F1A", fontFamily: "Inter" },
        formatter: (p: any) => {
          const value = Number(p.value) || 0;
          const share = total > 0 ? value / total : 0;
          return `<div style="font-weight:800">${p.name}</div><div>${formatUsd(value)} · <b>${formatPct(share)}</b></div>`;
        },
      },
      legend: {
        show: true,
        bottom: 0,
        textStyle: { color: "#5B6475", fontFamily: "Inter", fontWeight: 700 },
      },
      series: [
        {
          type: "pie",
          radius: ["56%", "78%"],
          avoidLabelOverlap: true,
          itemStyle: { borderColor: "#fff", borderWidth: 2 },
          label: { show: false },
          data: filtered.map((r) => ({
            name: r.category,
            value: metric === "revenue" ? r.revenue : r.fees,
            itemStyle: { color: categoryColor(r.category) },
          })),
        },
      ],
    };
  }, [filtered, metric, total]);

  return (
    <div className="grid2">
      <div className="card cardPad" style={{ height: 360 }}>
        <div className="kpiLabel" style={{ marginBottom: 10 }}>
          {metric === "revenue" ? "Revenue" : "Fees"} by Category
        </div>
        <EChart option={barOption} height={310} />
      </div>
      <div className="card cardPad" style={{ height: 360 }}>
        <div className="kpiLabel" style={{ marginBottom: 10 }}>
          Share of Total
        </div>
        <EChart option={donutOption} height={310} />
      </div>
    </div>
  );
}
