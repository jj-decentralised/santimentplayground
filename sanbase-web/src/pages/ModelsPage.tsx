import { useEffect, useMemo, useState } from "react";
import clsx from "clsx";
import ReactECharts from "echarts-for-react";
import DataTable from "../components/DataTable";
import MetricSelect from "../components/MetricSelect";
import type { MetricMeta, PrecomputedIndex, SanbaseProject, TimeseriesRequest } from "../lib/types";
import { fetchTimeseries } from "../lib/api";
import { downloadCsv } from "../lib/download";
import { formatDateTime, formatNumber } from "../lib/format";
import { transformSeries } from "../lib/series";
import { workerCall } from "../lib/analysisWorkerClient";
import type { GrangerResult, PcaResult } from "../lib/stats";

type PrecomputedTable = {
  generatedAt: string;
  source: string;
  headers: string[];
  rows: Array<Record<string, unknown>>;
};

type Props = {
  projects: SanbaseProject[];
  metrics: string[];
  selectedSlugs: string[];
  from: string;
  to: string;
  interval: string;
  aggregation: string;
  precomputed: PrecomputedIndex | null;
  getMetricMeta: (metric: string) => Promise<MetricMeta | null>;
  onProvenance: (p: { metric: string; meta: MetricMeta | null; request: TimeseriesRequest; responseAsOf: string }) => void;
};

async function fetchPrecomputedTable(pathname: string): Promise<PrecomputedTable> {
  const res = await fetch(pathname, { headers: { accept: "application/json" } });
  if (!res.ok) throw new Error(`Failed to fetch ${pathname}`);
  return (await res.json()) as PrecomputedTable;
}

function mean(vals: number[]): number {
  let s = 0;
  let n = 0;
  for (const v of vals) {
    if (!Number.isFinite(v)) continue;
    s += v;
    n++;
  }
  return n > 0 ? s / n : NaN;
}

export default function ModelsPage(props: Props) {
  const [activeKey, setActiveKey] = useState<string>("econ_panel_regression");
  const [table, setTable] = useState<PrecomputedTable | null>(null);
  const [tableError, setTableError] = useState<string>("");
  const [tableStatus, setTableStatus] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [showRoadmap, setShowRoadmap] = useState(false);

  // On-demand Granger
  const [gSlug, setGSlug] = useState<string>(props.selectedSlugs[0] ?? "");
  const [gMetric, setGMetric] = useState<string>("daily_active_addresses");
  const [gMaxLag, setGMaxLag] = useState(3);
  const [gStatus, setGStatus] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [gError, setGError] = useState("");
  const [gAsOf, setGAsOf] = useState<string | null>(null);
  const [gRes, setGRes] = useState<GrangerResult[] | null>(null);

  // On-demand PCA (market aggregates)
  const [pMetricsRaw, setPMetricsRaw] = useState("daily_active_addresses,social_volume_total,transaction_volume");
  const [pStatus, setPStatus] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [pError, setPError] = useState("");
  const [pAsOf, setPAsOf] = useState<string | null>(null);
  const [pRes, setPRes] = useState<{ timestamps: number[]; metricNames: string[]; pca: PcaResult } | null>(null);

  const nameBySlug = useMemo(() => new Map(props.projects.map((p) => [p.slug, p.name] as const)), [props.projects]);

  useEffect(() => {
    if (props.selectedSlugs.length === 0) return;
    if (!props.selectedSlugs.includes(gSlug)) setGSlug(props.selectedSlugs[0] ?? "");
  }, [props.selectedSlugs, gSlug]);

  const availableKeys = useMemo(() => {
    const keys = Object.keys(props.precomputed?.datasets ?? {});
    const preferred = [
      "econ_panel_regression",
      "econ_betas",
      "econ_granger",
      "econ_cointegration",
      "econ_var",
      "econ_pca",
      "assets",
      "catalog_metrics",
    ];
    const ordered = [...new Set([...preferred, ...keys])].filter((k) => keys.includes(k));
    return ordered;
  }, [props.precomputed]);

  const loadTable = async (key: string) => {
    setActiveKey(key);
    setTable(null);
    setTableError("");
    setTableStatus("loading");
    try {
      const info = props.precomputed?.datasets?.[key];
      if (!info?.path) throw new Error("Missing dataset path");
      if (!info.path.endsWith(".json")) throw new Error("Unexpected dataset path");
      const data = await fetchPrecomputedTable(info.path);
      setTable(data);
      setTableStatus("ready");
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setTableError(msg);
      setTableStatus("error");
    }
  };

  useEffect(() => {
    if (!props.precomputed) return;
    if (tableStatus !== "idle") return;
    void loadTable(activeKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.precomputed]);

  const pcaChart = useMemo(() => {
    if (!table || activeKey !== "econ_pca") return null;
    const rows = table.rows;
    const data = rows
      .map((r: any) => {
        const label = String(r.component ?? "");
        const v = Number(r.explained_variance_ratio ?? r.explainedVarianceRatio ?? NaN);
        return [label, v] as const;
      })
      .filter((p) => p[0] && Number.isFinite(p[1]));
    if (data.length === 0) return null;
    return {
      animation: false,
      grid: { left: 54, right: 20, top: 36, bottom: 44 },
      tooltip: { trigger: "axis" },
      xAxis: { type: "category" },
      yAxis: { type: "value" },
      series: [{ type: "bar", data }],
    };
  }, [table, activeKey]);

  const runGranger = async () => {
    setGError("");
    setGStatus("loading");
    setGRes(null);
    try {
      if (!gSlug) throw new Error("Pick an asset.");
      if (props.interval !== "1d") throw new Error("On-demand Granger currently expects 1d interval.");
      const maxLag = Math.max(1, Math.min(6, Math.floor(gMaxLag)));

      const reqPrice: TimeseriesRequest = { metric: "daily_closing_price_usd", slugs: [gSlug], from: props.from, to: props.to, interval: "1d", aggregation: props.aggregation };
      const reqMetric: TimeseriesRequest = { metric: gMetric, slugs: [gSlug], from: props.from, to: props.to, interval: "1d", aggregation: props.aggregation };
      const [resPrice, resMetric] = await Promise.all([fetchTimeseries(reqPrice), fetchTimeseries(reqMetric)]);
      setGAsOf([resPrice.asOf, resMetric.asOf].sort().slice(-1)[0]);

      const retPts = transformSeries(resPrice.series[gSlug] ?? [], "pct_change", "none");
      const xPts = transformSeries(resMetric.series[gSlug] ?? [], "zscore", "none");

      const retMap = new Map(retPts.map(([t, v]) => [t, v] as const));
      const xMap = new Map(xPts.map(([t, v]) => [t, v] as const));
      const ts = [...retMap.keys()].filter((t) => xMap.has(t)).sort((a, b) => a - b);
      const y = ts.map((t) => retMap.get(t) ?? NaN);
      const x = ts.map((t) => xMap.get(t) ?? NaN);
      if (ts.length < 80) throw new Error("Not enough aligned points for Granger (need ~80+). Try a longer range.");

      const out = await workerCall<GrangerResult[]>("granger", { x, y, maxLag });
      setGRes(out);
      setGStatus("ready");

      const meta = await props.getMetricMeta(gMetric);
      props.onProvenance({ metric: gMetric, meta, request: reqMetric, responseAsOf: resMetric.asOf });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setGError(msg);
      setGStatus("error");
    }
  };

  const runPca = async () => {
    setPError("");
    setPStatus("loading");
    setPRes(null);
    try {
      if (props.interval !== "1d") throw new Error("On-demand PCA currently expects 1d interval.");
      const metrics = pMetricsRaw
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 6);
      if (metrics.length < 2) throw new Error("Pick at least 2 metrics for PCA.");

      const slugs = props.selectedSlugs.slice(0, 10);
      if (slugs.length < 3) throw new Error("Select at least 3 assets (max 10 for PCA).");

      // Fetch each metric across selected slugs
      const results = await Promise.all(
        metrics.map(async (m) => {
          const req: TimeseriesRequest = { metric: m, slugs, from: props.from, to: props.to, interval: "1d", aggregation: props.aggregation };
          const res = await fetchTimeseries(req);
          return { metric: m, req, res };
        }),
      );
      setPAsOf(results.map((r) => r.res.asOf).sort().slice(-1)[0]);

      // Build market-level aggregate per metric: timestamp -> mean across assets
      const metricSeries: Array<{ metric: string; series: Map<number, number> }> = [];
      for (const r of results) {
        const map = new Map<number, number[]>();
        for (const slug of slugs) {
          const pts = transformSeries(r.res.series[slug] ?? [], "level", "none");
          for (const [t, v] of pts) {
            if (!Number.isFinite(v)) continue;
            const arr = map.get(t) ?? [];
            arr.push(v);
            map.set(t, arr);
          }
        }
        const agg = new Map<number, number>();
        for (const [t, arr] of map.entries()) {
          const mval = mean(arr);
          if (Number.isFinite(mval)) agg.set(t, mval);
        }
        metricSeries.push({ metric: r.metric, series: agg });
      }

      // Align by intersection across metrics
      let intersection: Set<number> | null = null;
      for (const m of metricSeries) {
        const s = new Set(m.series.keys());
        intersection = intersection ? new Set([...intersection].filter((t) => s.has(t))) : s;
      }
      const timestamps = [...(intersection ?? [])].sort((a, b) => a - b);
      if (timestamps.length < 60) throw new Error("Not enough aligned dates for PCA. Try a longer range or fewer metrics.");

      const matrix = timestamps.map((t) => metricSeries.map((m) => m.series.get(t) ?? NaN));
      const pca = await workerCall<PcaResult>("pca", { matrix, k: 2 });
      setPRes({ timestamps, metricNames: metrics, pca });
      setPStatus("ready");

      // provenance: last metric requested
      const last = results[results.length - 1];
      const meta = await props.getMetricMeta(last.metric);
      props.onProvenance({ metric: last.metric, meta, request: last.req, responseAsOf: last.res.asOf });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setPError(msg);
      setPStatus("error");
    }
  };

  const pcaUi = useMemo(() => {
    if (!pRes) return null;
    const ev = pRes.pca.explainedVarianceRatio.map((v, i) => [`PC${i + 1}`, v] as const);
    const loadings = pRes.pca.components; // k x p
    const heatmapData: Array<[number, number, number]> = [];
    for (let i = 0; i < pRes.metricNames.length; i++) {
      for (let j = 0; j < loadings.length; j++) {
        heatmapData.push([j, i, loadings[j][i]]);
      }
    }
    const scores = pRes.timestamps.map((t, idx) => ({ t, pc1: pRes.pca.scores[idx]?.[0], pc2: pRes.pca.scores[idx]?.[1] }));
    const evOption = {
      animation: false,
      grid: { left: 54, right: 20, top: 36, bottom: 44 },
      xAxis: { type: "category" },
      yAxis: { type: "value" },
      series: [{ type: "bar", data: ev }],
    };
    const loadOption = {
      animation: false,
      grid: { left: 110, right: 40, top: 40, bottom: 40 },
      tooltip: { position: "top" },
      xAxis: { type: "category", data: loadings.map((_, i) => `PC${i + 1}`) },
      yAxis: { type: "category", data: pRes.metricNames },
      visualMap: { min: -1, max: 1, calculable: true, orient: "horizontal", left: "center", bottom: 4 },
      series: [{ type: "heatmap", data: heatmapData }],
    };
    const scoreOption = {
      animation: false,
      grid: { left: 54, right: 20, top: 36, bottom: 44 },
      tooltip: { trigger: "axis", axisPointer: { type: "cross" } },
      legend: { top: 0 },
      xAxis: { type: "time" },
      yAxis: { type: "value", scale: true },
      dataZoom: [{ type: "inside" }, { type: "slider" }],
      series: [
        { name: "PC1", type: "line", showSymbol: false, data: scores.map((r) => [r.t, r.pc1]) },
        { name: "PC2", type: "line", showSymbol: false, data: scores.map((r) => [r.t, r.pc2]) },
      ],
    };
    return { evOption, loadOption, scoreOption };
  }, [pRes]);

  const exportPcaScores = () => {
    if (!pRes) return;
    const rows: Array<Array<string | number>> = [["timestamp_ms", "pc1", "pc2"]];
    for (let i = 0; i < pRes.timestamps.length; i++) {
      rows.push([pRes.timestamps[i], pRes.pca.scores[i]?.[0] ?? "", pRes.pca.scores[i]?.[1] ?? ""]);
    }
    downloadCsv("pca_scores.csv", rows);
  };

  const pcaSummary = useMemo(() => {
    if (!pRes) return null;
    return pRes.pca.explainedVarianceRatio.map((v, i) => `PC${i + 1}: ${(v * 100).toFixed(1)}%`).join(" · ");
  }, [pRes]);

  return (
    <div className="section">
      <div className="sectionTitleRow">
        <h2 className="sectionTitle">Models</h2>
        <div className="controls">
          <button className={clsx("button")} onClick={() => setShowRoadmap((v) => !v)}>
            {showRoadmap ? "Hide roadmap" : "Roadmap"}
          </button>
        </div>
      </div>

      {showRoadmap ? (
        <div className="card cardPad">
          <div style={{ fontFamily: "var(--font-sans)", fontWeight: 900 }}>Roadmap</div>
          <ul className="muted small" style={{ marginTop: 10 }}>
            <li>On-demand cointegration + full VAR are intentionally precomputed-only in v1.</li>
            <li>On-demand PCA/Granger are supported but guarded (range/size) to avoid Sanbase complexity limits.</li>
            <li>Next: benchmark lead/lag heatmaps, regime splits, and per-category universes.</li>
          </ul>
        </div>
      ) : null}

      <div className="grid2">
        <div className="card cardPad">
          <div style={{ fontFamily: "var(--font-sans)", fontWeight: 900 }}>Precomputed reference outputs</div>
          <div className="muted small" style={{ marginTop: 6 }}>
            Built from repo `data/econ_*.csv` and refreshed at build time.
          </div>
          <div className="chipRow" style={{ marginTop: 12 }}>
            {availableKeys.map((k) => (
              <button
                key={k}
                className={clsx("chip", activeKey === k && "chipActive")}
                onClick={() => void loadTable(k)}
                title={props.precomputed?.datasets?.[k]?.source ?? ""}
              >
                {k}
              </button>
            ))}
          </div>

          {tableStatus === "idle" ? (
            <div className="muted small" style={{ marginTop: 12 }}>
              Pick a dataset to load.
            </div>
          ) : null}
          {tableStatus === "loading" ? <div className="muted small" style={{ marginTop: 12 }}>Loading…</div> : null}
          {tableStatus === "error" ? (
            <div className="muted small" style={{ marginTop: 12 }}>
              {tableError}
            </div>
          ) : null}

          {table && tableStatus === "ready" ? (
            <div style={{ marginTop: 12, display: "grid", gap: 12 }}>
              {pcaChart ? (
                <div className="card cardPad">
                  <div className="kpiLabel">PCA explained variance (precomputed)</div>
                  <ReactECharts option={pcaChart} style={{ height: 260, width: "100%" }} />
                </div>
              ) : null}
              <DataTable title={`${activeKey} (${table.rows.length} rows)`} rows={table.rows} searchableKeys={["slug", "parameter", "cause", "target", "equation", "component"]} />
              <div className="muted small">
                Generated: {formatDateTime(table.generatedAt)} · Source: {table.source}
              </div>
            </div>
          ) : null}
        </div>

        <div style={{ display: "grid", gap: 12 }}>
          <div className="card cardPad">
            <div style={{ fontFamily: "var(--font-sans)", fontWeight: 900 }}>On-demand Granger (experimental)</div>
            <div className="muted small" style={{ marginTop: 6 }}>
              Tests whether lagged metric helps predict returns. Target is `pct_change(daily_closing_price_usd)`.
            </div>
            <div className="row" style={{ marginTop: 12 }}>
              <select className="input" value={gSlug} onChange={(e) => setGSlug(e.target.value)} style={{ minWidth: 240 }}>
                {props.selectedSlugs.map((s) => (
                  <option key={s} value={s}>
                    {nameBySlug.get(s) ?? s}
                  </option>
                ))}
              </select>
              <MetricSelect metrics={props.metrics} value={gMetric} onChange={setGMetric} listId="granger-metric" />
            </div>
            <div className="row" style={{ marginTop: 10 }}>
              <label className="muted small" style={{ fontFamily: "var(--font-sans)", fontWeight: 800 }}>
                maxlag
              </label>
              <input className="input" type="number" value={gMaxLag} onChange={(e) => setGMaxLag(Number(e.target.value))} style={{ minWidth: 110 }} />
              <button className={clsx("button", "buttonPrimary")} onClick={() => void runGranger()} disabled={gStatus === "loading"}>
                {gStatus === "loading" ? "Running…" : "Run"}
              </button>
            </div>
            {gStatus === "error" ? <div className="muted small" style={{ marginTop: 10 }}>{gError}</div> : null}
            {gRes ? (
              <div style={{ marginTop: 12 }}>
                <div className="muted small">As of {gAsOf ? formatDateTime(gAsOf) : "—"}</div>
                <div className="card" style={{ marginTop: 10 }}>
                  <table className="table">
                    <thead>
                      <tr>
                        <th>Lag</th>
                        <th className="num">F</th>
                        <th className="num">p</th>
                        <th className="num">n</th>
                      </tr>
                    </thead>
                    <tbody>
                      {gRes.map((r) => (
                        <tr key={r.lag}>
                          <td>{r.lag}</td>
                          <td className="num">{formatNumber(r.fStat, 4)}</td>
                          <td className="num">{formatNumber(r.pValue, 6)}</td>
                          <td className="num">{r.nObs}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="muted small" style={{ marginTop: 10 }}>
                  min p: {formatNumber(Math.min(...gRes.map((r) => r.pValue).filter((v) => Number.isFinite(v))), 6)}
                </div>
              </div>
            ) : null}
          </div>

          <div className="card cardPad">
            <div style={{ fontFamily: "var(--font-sans)", fontWeight: 900 }}>On-demand PCA (market aggregates)</div>
            <div className="muted small" style={{ marginTop: 6 }}>
              Aggregates each metric across selected assets (mean per day), then runs PCA on the resulting metric panel. Limited to 10 assets, 6 metrics.
            </div>
            <div className="row" style={{ marginTop: 12 }}>
              <input
                className="input"
                value={pMetricsRaw}
                onChange={(e) => setPMetricsRaw(e.target.value)}
                placeholder="metric1,metric2,metric3"
                style={{ minWidth: 420 }}
              />
              <button className={clsx("button", "buttonPrimary")} onClick={() => void runPca()} disabled={pStatus === "loading"}>
                {pStatus === "loading" ? "Running…" : "Run"}
              </button>
              <button className="button" onClick={exportPcaScores} disabled={!pRes}>
                Download scores
              </button>
            </div>
            {pStatus === "error" ? <div className="muted small" style={{ marginTop: 10 }}>{pError}</div> : null}
            {pRes && pcaUi ? (
              <div style={{ marginTop: 12, display: "grid", gap: 12 }}>
                <div className="muted small">As of {pAsOf ? formatDateTime(pAsOf) : "—"} · {pcaSummary}</div>
                <div className="grid2">
                  <div className="card cardPad">
                    <div className="kpiLabel">Explained variance</div>
                    <ReactECharts option={pcaUi.evOption} style={{ height: 220, width: "100%" }} />
                  </div>
                  <div className="card cardPad">
                    <div className="kpiLabel">Loadings</div>
                    <ReactECharts option={pcaUi.loadOption} style={{ height: 220, width: "100%" }} />
                  </div>
                </div>
                <div className="card cardPad">
                  <div className="kpiLabel">Factor time series</div>
                  <ReactECharts option={pcaUi.scoreOption} style={{ height: 260, width: "100%" }} />
                </div>
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
