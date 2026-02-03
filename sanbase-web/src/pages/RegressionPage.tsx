import { useEffect, useMemo, useRef, useState } from "react";
import clsx from "clsx";
import ReactECharts from "echarts-for-react";
import MetricSelect from "../components/MetricSelect";
import type { MetricMeta, SanbaseProject, TimeseriesRequest } from "../lib/types";
import { fetchTimeseries } from "../lib/api";
import { downloadCsv } from "../lib/download";
import { formatDateTime, formatNumber, formatPercent } from "../lib/format";
import { transformSeries, type Transform, type Smoothing } from "../lib/series";
import { workerCall } from "../lib/analysisWorkerClient";
import type { RegressionSummary } from "../lib/stats";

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

export default function RegressionPage(props: Props) {
  const [slug, setSlug] = useState(props.selectedSlugs[0] ?? "");
  const [predictor, setPredictor] = useState("daily_active_addresses");
  const [k, setK] = useState(7);
  const [lag, setLag] = useState(1);
  const [hac, setHac] = useState(true);

  const [status, setStatus] = useState<"idle" | "loading" | "error" | "ready">("idle");
  const [error, setError] = useState("");
  const [asOf, setAsOf] = useState<string | null>(null);
  const [summary, setSummary] = useState<RegressionSummary | null>(null);
  const [points, setPoints] = useState<Array<{ t: number; x: number; y: number }> | null>(null);

  const chartRef = useRef<any>(null);
  const nameBySlug = useMemo(() => new Map(props.projects.map((p) => [p.slug, p.name] as const)), [props.projects]);

  useEffect(() => {
    if (props.selectedSlugs.length === 0) return;
    if (!props.selectedSlugs.includes(slug)) setSlug(props.selectedSlugs[0] ?? "");
  }, [props.selectedSlugs, slug]);

  const compute = async () => {
    setError("");
    setStatus("loading");
    setSummary(null);
    setPoints(null);
    try {
      if (!slug) throw new Error("Pick an asset.");
      if (props.interval !== "1d") throw new Error("Regression lab currently expects 1d interval.");
      const horizon = Math.max(1, Math.floor(k));
      const lagDays = Math.max(1, Math.floor(lag));

      const reqPrice: TimeseriesRequest = {
        metric: "daily_closing_price_usd",
        slugs: [slug],
        from: props.from,
        to: props.to,
        interval: "1d",
        aggregation: props.aggregation,
      };
      const reqPred: TimeseriesRequest = {
        metric: predictor,
        slugs: [slug],
        from: props.from,
        to: props.to,
        interval: "1d",
        aggregation: props.aggregation,
      };

      const [resPrice, resPred] = await Promise.all([fetchTimeseries(reqPrice), fetchTimeseries(reqPred)]);
      setAsOf([resPrice.asOf, resPred.asOf].sort().slice(-1)[0]);

      const pricePts = transformSeries(resPrice.series[slug] ?? [], "level" as Transform, "none" as Smoothing);
      const predPts = transformSeries(resPred.series[slug] ?? [], "level" as Transform, "none" as Smoothing);

      pricePts.sort((a, b) => a[0] - b[0]);
      const predMap = new Map(predPts.map(([t, v]) => [t, v] as const));

      const outPoints: Array<{ t: number; x: number; y: number }> = [];
      for (let i = lagDays; i < pricePts.length - horizon; i++) {
        const t = pricePts[i][0];
        const p0 = pricePts[i][1];
        const p1 = pricePts[i + horizon][1];
        const x = predMap.get(pricePts[i - lagDays][0]);
        if (!Number.isFinite(p0) || !Number.isFinite(p1) || !Number.isFinite(x) || p0 === 0) continue;
        const y = p1 / p0 - 1;
        outPoints.push({ t, x, y });
      }

      if (outPoints.length < 40) throw new Error("Not enough observations after alignment. Try a longer range.");

      const xArr = outPoints.map((p) => p.x);
      const yArr = outPoints.map((p) => p.y);
      const reg = await workerCall<RegressionSummary>("regression", { x: xArr, y: yArr, hacLag: hac ? horizon : null });
      setSummary(reg);
      setPoints(outPoints);
      setStatus("ready");

      const meta = await props.getMetricMeta(predictor);
      props.onProvenance({ metric: predictor, meta, request: reqPred, responseAsOf: resPred.asOf });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setError(msg);
      setStatus("error");
    }
  };

  const option = useMemo(() => {
    if (!points || !summary) return null;
    const scatter = points.map((p) => [p.x, p.y]);
    const xs = points.map((p) => p.x).filter((v) => Number.isFinite(v));
    const xMin = Math.min(...xs);
    const xMax = Math.max(...xs);
    const line = [
      [xMin, summary.intercept + summary.slope * xMin],
      [xMax, summary.intercept + summary.slope * xMax],
    ];
    return {
      animation: false,
      grid: { left: 54, right: 20, top: 36, bottom: 44 },
      tooltip: { trigger: "item", formatter: (p: any) => `x: ${formatNumber(p.data[0], 3)}<br/>y: ${formatPercent(p.data[1], 2)}` },
      xAxis: { type: "value", name: predictor },
      yAxis: { type: "value", name: `Future return (${k}d)` },
      dataZoom: [{ type: "inside" }, { type: "slider" }],
      series: [
        { name: "Points", type: "scatter", data: scatter, symbolSize: 6 },
        { name: "OLS", type: "line", data: line, showSymbol: false, lineStyle: { width: 2 } },
      ],
    };
  }, [points, summary, predictor, k]);

  const exportCsv = () => {
    if (!points) return;
    const rows: Array<Array<string | number>> = [["timestamp_ms", "x", "y"], ...points.map((p) => [p.t, p.x, p.y])];
    downloadCsv(`regression_${slug}_${predictor}.csv`, rows);
  };

  const exportPng = () => {
    const inst = chartRef.current?.getEchartsInstance?.();
    const url = inst?.getDataURL?.({ type: "png", pixelRatio: 2, backgroundColor: "#ffffff" });
    if (typeof url !== "string") return;
    const a = document.createElement("a");
    a.href = url;
    a.download = `regression_${slug}_${predictor}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  return (
    <div className="section">
      <div className="sectionTitleRow">
        <h2 className="sectionTitle">Regression Lab</h2>
        <div className="controls">
          <button className={clsx("button", "buttonPrimary")} onClick={compute} disabled={status === "loading"}>
            {status === "loading" ? "Running…" : "Run"}
          </button>
        </div>
      </div>

      <div className="grid2">
        <div className="card cardPad">
          <div style={{ display: "grid", gap: 14 }}>
            <div>
              <div style={{ fontFamily: "var(--font-sans)", fontWeight: 900 }}>Asset</div>
              <select className="input" value={slug} onChange={(e) => setSlug(e.target.value)} style={{ minWidth: 320, marginTop: 8 }}>
                {props.selectedSlugs.map((s) => (
                  <option key={s} value={s}>
                    {nameBySlug.get(s) ?? s}
                  </option>
                ))}
              </select>
              <div className="muted small" style={{ marginTop: 6 }}>
                Uses `daily_closing_price_usd` for future returns.
              </div>
            </div>

            <div>
              <MetricSelect metrics={props.metrics} value={predictor} onChange={setPredictor} listId="metric-predictor" />
            </div>

            <div style={{ display: "grid", gap: 10 }}>
              <div style={{ fontFamily: "var(--font-sans)", fontWeight: 900 }}>Model</div>
              <div className="row">
                <label className="muted small" style={{ fontFamily: "var(--font-sans)", fontWeight: 800 }}>
                  Horizon (k)
                </label>
                <input className="input" type="number" value={k} onChange={(e) => setK(Number(e.target.value))} style={{ minWidth: 110 }} />
                <label className="muted small" style={{ fontFamily: "var(--font-sans)", fontWeight: 800 }}>
                  Lag
                </label>
                <input className="input" type="number" value={lag} onChange={(e) => setLag(Number(e.target.value))} style={{ minWidth: 110 }} />
              </div>
              <label className="row" style={{ fontFamily: "var(--font-sans)", fontWeight: 800, gap: 10 }}>
                <input type="checkbox" checked={hac} onChange={(e) => setHac(e.target.checked)} />
                Newey–West HAC (bandwidth = k)
              </label>
            </div>
          </div>
        </div>

        <div className="card cardPad">
          <div className="row" style={{ justifyContent: "space-between", marginBottom: 10 }}>
            <div>
              <div className="kpiLabel">Scatter + fit</div>
              <div className="muted small">{asOf ? `As of ${formatDateTime(asOf)}` : "—"}</div>
            </div>
            <div className="row">
              <button className="button" onClick={exportCsv} disabled={!points}>
                Download CSV
              </button>
              <button className="button" onClick={exportPng} disabled={!points}>
                Export PNG
              </button>
            </div>
          </div>

          {status === "error" && (
            <div className="muted small" style={{ marginTop: 8 }}>
              {error}
            </div>
          )}

          {option ? <ReactECharts ref={chartRef} option={option} style={{ height: 380, width: "100%" }} /> : <div className="muted small">—</div>}

          {summary ? (
            <div className="card" style={{ marginTop: 12 }}>
              <table className="table">
                <thead>
                  <tr>
                    <th>Stat</th>
                    <th className="num">Value</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>n</td>
                    <td className="num">{summary.n}</td>
                  </tr>
                  <tr>
                    <td>slope</td>
                    <td className="num">{formatNumber(summary.slope, 6)}</td>
                  </tr>
                  <tr>
                    <td>R²</td>
                    <td className="num">{formatNumber(summary.r2, 4)}</td>
                  </tr>
                  <tr>
                    <td>t (OLS)</td>
                    <td className="num">{formatNumber(summary.tStat, 3)}</td>
                  </tr>
                  <tr>
                    <td>p (OLS)</td>
                    <td className="num">{formatNumber(summary.pValue, 6)}</td>
                  </tr>
                  {summary.hac ? (
                    <>
                      <tr>
                        <td>t (HAC)</td>
                        <td className="num">{formatNumber(summary.hac.tStat, 3)}</td>
                      </tr>
                      <tr>
                        <td>p (HAC)</td>
                        <td className="num">{formatNumber(summary.hac.pValue, 6)}</td>
                      </tr>
                    </>
                  ) : null}
                </tbody>
              </table>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
