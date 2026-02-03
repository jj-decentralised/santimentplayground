import { useEffect, useMemo, useRef, useState } from "react";
import clsx from "clsx";
import ReactECharts from "echarts-for-react";
import MetricSelect from "../components/MetricSelect";
import type { MetricMeta, SanbaseProject, TimeseriesRequest } from "../lib/types";
import { fetchTimeseries } from "../lib/api";
import { downloadCsv } from "../lib/download";
import { formatDateTime, formatNumber } from "../lib/format";
import { transformSeries, type Transform, type Smoothing } from "../lib/series";
import { workerCall } from "../lib/analysisWorkerClient";

type Props = {
  projects: SanbaseProject[];
  metrics: string[];
  selectedSlugs: string[];
  from: string;
  to: string;
  interval: string;
  aggregation: string;
  getMetricMeta: (metric: string) => Promise<MetricMeta | null>;
  onProvenance: (p: { metric: string; meta: MetricMeta | null; request: TimeseriesRequest; responseAsOf: string }) => void;
};

function alignTwo(a: Array<[number, number]>, b: Array<[number, number]>) {
  const ma = new Map(a.map(([t, v]) => [t, v] as const));
  const mb = new Map(b.map(([t, v]) => [t, v] as const));
  const ts = [...ma.keys()].filter((t) => mb.has(t)).sort((x, y) => x - y);
  const xa = ts.map((t) => ma.get(t) ?? NaN);
  const yb = ts.map((t) => mb.get(t) ?? NaN);
  return { ts, xa, yb };
}

export default function LeadLagPage(props: Props) {
  const [method, setMethod] = useState<"pearson" | "spearman">("pearson");
  const [maxLag, setMaxLag] = useState(30);

  const [xSlug, setXSlug] = useState<string>(props.selectedSlugs[0] ?? "");
  const [ySlug, setYSlug] = useState<string>(props.selectedSlugs[1] ?? props.selectedSlugs[0] ?? "");

  const [xMetric, setXMetric] = useState<string>("daily_closing_price_usd");
  const [yMetric, setYMetric] = useState<string>("daily_active_addresses");

  const [xTransform, setXTransform] = useState<Transform>("pct_change");
  const [yTransform, setYTransform] = useState<Transform>("zscore");

  const [xSmoothing, setXSmoothing] = useState<Smoothing>("none");
  const [ySmoothing, setYSmoothing] = useState<Smoothing>("none");

  const [status, setStatus] = useState<"idle" | "loading" | "error" | "ready">("idle");
  const [error, setError] = useState("");
  const [asOf, setAsOf] = useState<string | null>(null);
  const [ccf, setCcf] = useState<Array<{ lag: number; corr: number }> | null>(null);

  const chartRef = useRef<any>(null);
  const nameBySlug = useMemo(() => new Map(props.projects.map((p) => [p.slug, p.name] as const)), [props.projects]);

  useEffect(() => {
    if (props.selectedSlugs.length === 0) return;
    if (!props.selectedSlugs.includes(xSlug)) setXSlug(props.selectedSlugs[0] ?? "");
    if (!props.selectedSlugs.includes(ySlug)) setYSlug(props.selectedSlugs[1] ?? props.selectedSlugs[0] ?? "");
  }, [props.selectedSlugs, xSlug, ySlug]);

  const load = async () => {
    setError("");
    setStatus("loading");
    setCcf(null);
    try {
      if (!xSlug || !ySlug || !xMetric || !yMetric) throw new Error("Pick X and Y series first.");

      const reqX: TimeseriesRequest = { metric: xMetric, slugs: [xSlug], from: props.from, to: props.to, interval: props.interval, aggregation: props.aggregation };
      const reqY: TimeseriesRequest = { metric: yMetric, slugs: [ySlug], from: props.from, to: props.to, interval: props.interval, aggregation: props.aggregation };

      const [resX, resY] = await Promise.all([fetchTimeseries(reqX), fetchTimeseries(reqY)]);
      setAsOf([resX.asOf, resY.asOf].sort().slice(-1)[0]);

      const seriesX = resX.series[xSlug] ?? [];
      const seriesY = resY.series[ySlug] ?? [];
      const ptsX = transformSeries(seriesX, xTransform, xSmoothing);
      const ptsY = transformSeries(seriesY, yTransform, ySmoothing);
      const aligned = alignTwo(ptsX, ptsY);
      if (aligned.ts.length < 20) throw new Error("Not enough aligned points for lead/lag analysis.");

      const result = await workerCall<Array<{ lag: number; corr: number }>>("cross_corr", {
        x: aligned.xa,
        y: aligned.yb,
        maxLag,
        method,
      });
      setCcf(result);
      setStatus("ready");

      // provenance: show both metrics with last response as-of (best effort)
      const metaX = await props.getMetricMeta(xMetric);
      props.onProvenance({ metric: xMetric, meta: metaX, request: reqX, responseAsOf: resX.asOf });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setError(msg);
      setStatus("error");
    }
  };

  const option = useMemo(() => {
    if (!ccf) return null;
    const data = ccf.map((p) => [p.lag, p.corr]);
    return {
      animation: false,
      grid: { left: 54, right: 20, top: 36, bottom: 44 },
      tooltip: { trigger: "axis", axisPointer: { type: "cross" } },
      xAxis: { type: "value", name: "Lag (days)", min: -maxLag, max: maxLag },
      yAxis: { type: "value", min: -1, max: 1, name: "Corr" },
      series: [{ name: "CCF", type: "bar", data }],
    };
  }, [ccf, maxLag]);

  const exportCsv = () => {
    if (!ccf) return;
    const rows: Array<Array<string | number>> = [["lag", "corr"], ...ccf.map((p) => [p.lag, p.corr])];
    downloadCsv(`leadlag_${xSlug}_${ySlug}.csv`, rows);
  };

  const exportPng = () => {
    const inst = chartRef.current?.getEchartsInstance?.();
    const url = inst?.getDataURL?.({ type: "png", pixelRatio: 2, backgroundColor: "#ffffff" });
    if (typeof url !== "string") return;
    const a = document.createElement("a");
    a.href = url;
    a.download = `leadlag_${xSlug}_${ySlug}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  return (
    <div className="section">
      <div className="sectionTitleRow">
        <h2 className="sectionTitle">Lead/Lag Lab</h2>
        <div className="controls">
          <div className="chipRow" role="tablist" aria-label="Method">
            <button className={clsx("chip", method === "pearson" && "chipActive")} onClick={() => setMethod("pearson")}>
              Pearson
            </button>
            <button className={clsx("chip", method === "spearman" && "chipActive")} onClick={() => setMethod("spearman")}>
              Spearman
            </button>
          </div>
          <div className="row">
            <label className="muted small" style={{ fontFamily: "var(--font-sans)", fontWeight: 800 }}>
              Lag
            </label>
            <input className="input" type="number" value={maxLag} onChange={(e) => setMaxLag(Number(e.target.value))} style={{ minWidth: 110 }} />
          </div>
          <button className={clsx("button", "buttonPrimary")} onClick={load} disabled={status === "loading"}>
            {status === "loading" ? "Computing…" : "Compute"}
          </button>
        </div>
      </div>

      <div className="grid2">
        <div className="card cardPad">
          <div className="kpiLabel">X series</div>
          <div className="row" style={{ marginTop: 10 }}>
            <select className="input" value={xSlug} onChange={(e) => setXSlug(e.target.value)} style={{ minWidth: 240 }}>
              {props.selectedSlugs.map((s) => (
                <option key={s} value={s}>
                  {nameBySlug.get(s) ?? s}
                </option>
              ))}
            </select>
          </div>
          <div style={{ marginTop: 12 }}>
            <MetricSelect metrics={props.metrics} value={xMetric} onChange={setXMetric} listId="metric-x" />
          </div>
          <div className="row" style={{ marginTop: 12 }}>
            <select className="input" value={xTransform} onChange={(e) => setXTransform(e.target.value as Transform)} style={{ minWidth: 170 }}>
              <option value="level">level</option>
              <option value="log">log(level)</option>
              <option value="diff">diff(level)</option>
              <option value="pct_change">pct_change(level)</option>
              <option value="zscore">zscore(level)</option>
            </select>
            <select className="input" value={xSmoothing} onChange={(e) => setXSmoothing(e.target.value as Smoothing)} style={{ minWidth: 150 }}>
              <option value="none">No smoothing</option>
              <option value="ma7">MA(7)</option>
              <option value="ma30">MA(30)</option>
            </select>
          </div>
        </div>

        <div className="card cardPad">
          <div className="kpiLabel">Y series</div>
          <div className="row" style={{ marginTop: 10 }}>
            <select className="input" value={ySlug} onChange={(e) => setYSlug(e.target.value)} style={{ minWidth: 240 }}>
              {props.selectedSlugs.map((s) => (
                <option key={s} value={s}>
                  {nameBySlug.get(s) ?? s}
                </option>
              ))}
            </select>
          </div>
          <div style={{ marginTop: 12 }}>
            <MetricSelect metrics={props.metrics} value={yMetric} onChange={setYMetric} listId="metric-y" />
          </div>
          <div className="row" style={{ marginTop: 12 }}>
            <select className="input" value={yTransform} onChange={(e) => setYTransform(e.target.value as Transform)} style={{ minWidth: 170 }}>
              <option value="level">level</option>
              <option value="log">log(level)</option>
              <option value="diff">diff(level)</option>
              <option value="pct_change">pct_change(level)</option>
              <option value="zscore">zscore(level)</option>
            </select>
            <select className="input" value={ySmoothing} onChange={(e) => setYSmoothing(e.target.value as Smoothing)} style={{ minWidth: 150 }}>
              <option value="none">No smoothing</option>
              <option value="ma7">MA(7)</option>
              <option value="ma30">MA(30)</option>
            </select>
          </div>
        </div>
      </div>

      <div className="section">
        <div className="card cardPad">
          <div className="row" style={{ justifyContent: "space-between", marginBottom: 10 }}>
            <div>
              <div className="kpiLabel">Cross-correlation function</div>
              <div className="muted small">
                {asOf ? `As of ${formatDateTime(asOf)}` : "Compute to fetch + calculate."}
              </div>
              <div className="muted small" style={{ marginTop: 6 }}>
                X={nameBySlug.get(xSlug) ?? xSlug} ({xMetric}) · Y={nameBySlug.get(ySlug) ?? ySlug} ({yMetric})
              </div>
            </div>
            <div className="row">
              <button className="button" onClick={exportCsv} disabled={!ccf}>
                Download CSV
              </button>
              <button className="button" onClick={exportPng} disabled={!ccf}>
                Export PNG
              </button>
            </div>
          </div>

          {status === "error" && (
            <div className="muted small" style={{ marginTop: 8 }}>
              {error}
            </div>
          )}

          {option ? <ReactECharts ref={chartRef} option={option} style={{ height: 360, width: "100%" }} /> : <div className="muted small">—</div>}

          {ccf ? (
            <div className="muted small" style={{ marginTop: 10 }}>
              Peak corr:{" "}
              {(() => {
                const best = [...ccf].filter((p) => Number.isFinite(p.corr)).sort((a, b) => Math.abs(b.corr) - Math.abs(a.corr))[0];
                if (!best) return "—";
                return `${formatNumber(best.corr, 3)} at lag ${best.lag}`;
              })()}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
