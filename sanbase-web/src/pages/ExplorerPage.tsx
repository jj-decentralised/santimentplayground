import { useMemo, useRef, useState } from "react";
import clsx from "clsx";
import ReactECharts from "echarts-for-react";
import type { MetricMeta, SanbaseProject, TimeseriesRequest, TimeseriesResponse } from "../lib/types";
import { fetchTimeseries } from "../lib/api";
import { downloadCsv } from "../lib/download";
import { formatDateTime } from "../lib/format";
import { transformSeries, type Smoothing, type Transform } from "../lib/series";

type Props = {
  projects: SanbaseProject[];
  selectedSlugs: string[];
  metric: string;
  from: string;
  setFrom: (next: string) => void;
  to: string;
  setTo: (next: string) => void;
  interval: string;
  aggregation: string;
  transform: Transform;
  smoothing: Smoothing;
  getMetricMeta: (metric: string) => Promise<MetricMeta | null>;
  onProvenance: (p: { metric: string; meta: MetricMeta | null; request: TimeseriesRequest; responseAsOf: string }) => void;
};

function buildWideCsv(seriesBySlug: Record<string, Array<[string, number]>>) {
  const slugs = Object.keys(seriesBySlug).sort();
  const tsSet = new Set<string>();
  for (const rows of Object.values(seriesBySlug)) for (const [dt] of rows) tsSet.add(dt);
  const timestamps = [...tsSet].sort();
  const maps = Object.fromEntries(
    slugs.map((s) => [s, new Map(seriesBySlug[s].map(([dt, v]) => [dt, v] as const))]),
  ) as Record<string, Map<string, number>>;

  const out: Array<Array<string | number>> = [];
  out.push(["datetime", ...slugs]);
  for (const dt of timestamps) {
    const row: Array<string | number> = [dt];
    for (const slug of slugs) row.push(maps[slug].get(dt) ?? "");
    out.push(row);
  }
  return out;
}

export default function ExplorerPage(props: Props) {
  const [status, setStatus] = useState<"idle" | "loading" | "error" | "ready">("idle");
  const [error, setError] = useState<string>("");
  const [resp, setResp] = useState<TimeseriesResponse | null>(null);

  const chartRef = useRef<any>(null);

  const load = async () => {
    setError("");
    setStatus("loading");
    try {
      const request: TimeseriesRequest = {
        metric: props.metric,
        slugs: props.selectedSlugs,
        from: props.from,
        to: props.to,
        interval: props.interval,
        aggregation: props.aggregation,
      };
      const res = await fetchTimeseries(request);
      setResp(res);
      setStatus("ready");

      const meta = await props.getMetricMeta(props.metric);
      props.onProvenance({ metric: props.metric, meta, request, responseAsOf: res.asOf });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setError(msg);
      setStatus("error");
    }
  };

  const preset = (label: "6m" | "1y" | "3y" | "5y" | "10y") => {
    const map = { "6m": "utc_now-180d", "1y": "utc_now-365d", "3y": "utc_now-3y", "5y": "utc_now-5y", "10y": "utc_now-10y" };
    props.setFrom(map[label]);
    props.setTo("utc_now");
  };

  const chartSeries = useMemo(() => {
    if (!resp) return [];
    const nameBySlug = new Map(props.projects.map((p) => [p.slug, p.name] as const));
    const out = [];
    for (const slug of props.selectedSlugs) {
      const raw = resp.series[slug];
      if (!raw || raw.length === 0) continue;
      const data = transformSeries(raw, props.transform, props.smoothing);
      if (data.length === 0) continue;
      out.push({ name: nameBySlug.get(slug) ?? slug, type: "line", showSymbol: false, data });
    }
    return out;
  }, [resp, props.projects, props.selectedSlugs, props.transform, props.smoothing]);

  const chartOption = useMemo(() => {
    return {
      animation: false,
      grid: { left: 54, right: 20, top: 36, bottom: 44 },
      tooltip: { trigger: "axis", axisPointer: { type: "cross" } },
      legend: { type: "scroll", top: 0 },
      xAxis: { type: "time" },
      yAxis: { type: "value", scale: true },
      dataZoom: [{ type: "inside" }, { type: "slider" }],
      series: chartSeries,
    };
  }, [chartSeries]);

  const exportPng = () => {
    const inst = chartRef.current?.getEchartsInstance?.();
    const url = inst?.getDataURL?.({ type: "png", pixelRatio: 2, backgroundColor: "#ffffff" });
    if (typeof url !== "string") return;
    const a = document.createElement("a");
    a.href = url;
    a.download = `explorer_${props.metric}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const exportCsv = () => {
    if (!resp) return;
    const rows = buildWideCsv(resp.series);
    downloadCsv(`explorer_${props.metric}.csv`, rows);
  };

  return (
    <div className="section">
      <div className="sectionTitleRow">
        <h2 className="sectionTitle">Explorer</h2>
        <div className="controls">
          <div className="chipRow" role="tablist" aria-label="Date presets">
            {(["6m", "1y", "3y", "5y", "10y"] as const).map((p) => (
              <button key={p} className="chip" onClick={() => preset(p)}>
                {p}
              </button>
            ))}
          </div>
          <button className={clsx("button", "buttonPrimary")} onClick={load} disabled={status === "loading"}>
            {status === "loading" ? "Loading…" : "Load"}
          </button>
        </div>
      </div>

      <div className="card cardPad" style={{ minHeight: 560 }}>
          <div className="row" style={{ justifyContent: "space-between", marginBottom: 10 }}>
            <div>
              <div className="kpiLabel">Chart</div>
              <div style={{ fontFamily: "var(--font-sans)", fontWeight: 900 }}>{props.metric}</div>
              <div className="muted small" style={{ marginTop: 6 }}>
                {resp ? `As of ${formatDateTime(resp.asOf)}` : "—"}
              </div>
            </div>
            <div className="row">
              <button className="button" onClick={exportCsv} disabled={!resp}>
                Download CSV
              </button>
              <button className="button" onClick={exportPng} disabled={!resp}>
                Export PNG
              </button>
            </div>
          </div>

          {status === "error" && (
            <div className="card cardPad" style={{ marginTop: 12 }}>
              <div style={{ fontFamily: "var(--font-sans)", fontWeight: 900 }}>Failed to load</div>
              <div className="muted small" style={{ marginTop: 8 }}>
                {error}
              </div>
              <button className={clsx("button", "buttonPrimary")} onClick={load} style={{ marginTop: 12 }}>
                Retry
              </button>
            </div>
          )}

          {resp && chartSeries.length > 0 ? (
            <ReactECharts ref={chartRef} option={chartOption} style={{ height: 460, width: "100%" }} />
          ) : (
            <div className="muted small" style={{ marginTop: 14 }}>
              {resp ? "No series returned for the selected assets/range." : "Load a metric + assets to render a chart."}
            </div>
          )}

          {props.interval === "1h" && (
            <div className="muted small" style={{ marginTop: 10 }}>
              Note: hourly data can be expensive / rate-limited. If you hit errors, narrow the range or switch to 1d.
            </div>
          )}
      </div>
    </div>
  );
}
