import clsx from "clsx";
import { useMemo, useState } from "react";
import type { PipelineResult } from "../lib/types";
import { formatNumber, formatUsd } from "../lib/format";
import EChart from "./EChart";

type Props = {
  pipelines: PipelineResult[];
};

function formatValue(value: number, units: string) {
  if (units.includes("usd")) return formatUsd(value);
  return formatNumber(value);
}

export default function PipelineTabs({ pipelines }: Props) {
  const defaultId = pipelines.find((p) => p.availability.status === "ok")?.id ?? pipelines[0]?.id ?? "";
  const [activeId, setActiveId] = useState(defaultId);
  const active = pipelines.find((p) => p.id === activeId) ?? pipelines[0];

  const seriesOption = useMemo(() => {
    if (!active || active.series.length === 0) return null;
    const dates = active.series.map((p) => p.date);
    return {
      grid: { left: 70, right: 18, top: 18, bottom: 40 },
      xAxis: { type: "category", data: dates },
      yAxis: {
        type: "value",
        axisLabel: { formatter: (v: number) => formatValue(v, active.units) },
      },
      tooltip: {
        trigger: "axis",
        formatter: (params: any) => {
          const date = params?.[0]?.axisValueLabel;
          const value = params?.[0]?.data ?? 0;
          return `<div style="font-weight:900">${date}</div><div style="margin-top:6px"><b>${formatValue(value, active.units)}</b></div>`;
        },
      },
      series: [
        {
          type: "line",
          name: active.label,
          data: active.series.map((p) => p.value),
          smooth: true,
          symbol: "none",
          lineStyle: { color: "#1D4ED8", width: 2 },
          areaStyle: { color: "rgba(29, 78, 216, 0.12)" },
        },
      ],
    };
  }, [active]);

  const breakdownOption = useMemo(() => {
    if (!active || !active.breakdown || Object.keys(active.breakdown).length === 0) return null;
    const keys = Object.keys(active.breakdown);
    const dates = active.breakdown[keys[0]]?.map((p) => p.date) ?? [];
    return {
      grid: { left: 70, right: 18, top: 18, bottom: 50 },
      legend: { top: 0, type: "scroll" },
      xAxis: { type: "category", data: dates },
      yAxis: {
        type: "value",
        axisLabel: { formatter: (v: number) => formatValue(v, active.units) },
      },
      tooltip: {
        trigger: "axis",
        formatter: (params: any) => {
          const date = params?.[0]?.axisValueLabel;
          const items = (params ?? []).slice(0, 10).map((p: any) => `${p.marker} ${p.seriesName}: <b>${formatValue(p.data, active.units)}</b>`);
          return `<div style="font-weight:900">${date}</div><div style="margin-top:6px">${items.join("<br/>")}</div>`;
        },
      },
      series: keys.map((k) => ({
        type: "line",
        name: k,
        data: active.breakdown?.[k]?.map((p) => p.value) ?? [],
        stack: "breakdown",
        areaStyle: { opacity: 0.18 },
        symbol: "none",
        lineStyle: { width: 1.5, opacity: 0.8 },
      })),
    };
  }, [active]);

  if (!pipelines.length) return null;

  return (
    <div className="card cardPad">
      <div className="sectionTitleRow" style={{ marginBottom: 8 }}>
        <h3 className="sectionTitle" style={{ fontSize: 18 }}>
          Protocol Pipelines
        </h3>
      </div>
      <div className="chipRow" style={{ marginBottom: 12 }}>
        {pipelines.map((p) => (
          <button key={p.id} className={clsx("chip", activeId === p.id && "chipActive")} onClick={() => setActiveId(p.id)}>
            {p.label}
          </button>
        ))}
      </div>

      {active?.availability.status !== "ok" ? (
        <div className="muted small">Unavailable: {active?.availability.reason ?? "No data returned."}</div>
      ) : (
        <>
          {active?.totals ? (
            <div className="miniKpis">
              {(["24h", "7d", "30d", "1y", "allTime"] as const).map((k) => (
                <div key={k} className="miniKpi">
                  <div className="kpiLabel">{k}</div>
                  <div className="kpiValue" style={{ fontSize: 20 }}>
                    {formatValue(active.totals?.[k] ?? 0, active.units)}
                  </div>
                </div>
              ))}
            </div>
          ) : null}

          <div className="grid2" style={{ marginTop: 12 }}>
            <div className="card cardPad" style={{ height: 320 }}>
              <div className="kpiLabel" style={{ marginBottom: 10 }}>
                {active.label} History
              </div>
              {seriesOption ? <EChart option={seriesOption} height={260} /> : <div className="muted small">No series.</div>}
            </div>
            <div className="card cardPad" style={{ height: 320 }}>
              <div className="kpiLabel" style={{ marginBottom: 10 }}>
                Breakdown (best‑effort)
              </div>
              {breakdownOption ? <EChart option={breakdownOption} height={260} /> : <div className="muted small">No breakdown.</div>}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
