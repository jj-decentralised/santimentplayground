import { useMemo, useRef, useState } from "react";
import clsx from "clsx";
import ReactECharts from "echarts-for-react";
import type { MetricMeta, SanbaseProject, TimeseriesRequest, TimeseriesResponse } from "../lib/types";
import { fetchTimeseries } from "../lib/api";
import { downloadCsv } from "../lib/download";
import { formatDateTime, formatNumber } from "../lib/format";
import { inferDefaultTransform, transformSeries, type Smoothing, type Transform } from "../lib/series";
import { workerCall } from "../lib/analysisWorkerClient";

type Props = {
  projects: SanbaseProject[];
  selectedSlugs: string[];
  metric: string;
  from: string;
  to: string;
  interval: string;
  aggregation: string;
  transform: Transform;
  smoothing: Smoothing;
  getMetricMeta: (metric: string) => Promise<MetricMeta | null>;
  onProvenance: (p: { metric: string; meta: MetricMeta | null; request: TimeseriesRequest; responseAsOf: string }) => void;
  onSuggestTransform: (t: Transform) => void;
};

type SeriesKind = "returns" | "metric";

function alignByIntersection(pointsByKey: Record<string, Array<[number, number]>>) {
  const keys = Object.keys(pointsByKey);
  const maps = keys.map((k) => new Map(pointsByKey[k].map(([t, v]) => [t, v] as const)));
  let intersection: Set<number> | null = null;
  for (const m of maps) {
    const s = new Set(m.keys());
    intersection = intersection ? new Set([...intersection].filter((t) => s.has(t))) : s;
  }
  const timestamps = [...(intersection ?? [])].sort((a, b) => a - b);
  const matrix = keys.map(() => new Array(timestamps.length).fill(NaN));
  for (let i = 0; i < keys.length; i++) {
    for (let j = 0; j < timestamps.length; j++) {
      matrix[i][j] = maps[i].get(timestamps[j]) ?? NaN;
    }
  }
  return { keys, timestamps, matrix };
}

export default function CorrelationPage(props: Props) {
  const [kind, setKind] = useState<SeriesKind>("returns");
  const [method, setMethod] = useState<"pearson" | "spearman">("pearson");
  const [window, setWindow] = useState(30);
  const [status, setStatus] = useState<"idle" | "loading" | "error" | "ready">("idle");
  const [error, setError] = useState("");
  const [matrix, setMatrix] = useState<number[][] | null>(null);
  const [keys, setKeys] = useState<string[]>([]);
  const [timestamps, setTimestamps] = useState<number[]>([]);
  const [values, setValues] = useState<number[][]>([]);
  const [pair, setPair] = useState<{ i: number; j: number } | null>(null);
  const [rolling, setRolling] = useState<number[] | null>(null);
  const [respAsOf, setRespAsOf] = useState<string | null>(null);

  const heatmapRef = useRef<any>(null);
  const rollingRef = useRef<any>(null);

  const load = async () => {
    setError("");
    setStatus("loading");
    setMatrix(null);
    setRolling(null);
    setPair(null);
    try {
      const metric = kind === "returns" ? "daily_closing_price_usd" : props.metric;
      const transform: Transform = kind === "returns" ? "pct_change" : props.transform;
      const smoothing: Smoothing = kind === "returns" ? "none" : props.smoothing;

      if (kind === "returns" && !props.metric.toLowerCase().includes("price")) {
        // Nudge user: returns imply price-based analysis
        props.onSuggestTransform(inferDefaultTransform(props.metric));
      }

      const request: TimeseriesRequest = {
        metric,
        slugs: props.selectedSlugs,
        from: props.from,
        to: props.to,
        interval: props.interval,
        aggregation: props.aggregation,
      };
      const res: TimeseriesResponse = await fetchTimeseries(request);
      setRespAsOf(res.asOf);

      const pointsBySlug: Record<string, Array<[number, number]>> = {};
      for (const slug of props.selectedSlugs) {
        const raw = res.series[slug];
        if (!raw) continue;
        pointsBySlug[slug] = transformSeries(raw, transform, smoothing);
      }

      const aligned = alignByIntersection(pointsBySlug);
      if (aligned.keys.length < 2 || aligned.timestamps.length < 5) throw new Error("Not enough aligned data to compute correlations.");

      setKeys(aligned.keys);
      setTimestamps(aligned.timestamps);
      setValues(aligned.matrix);

      const corr = await workerCall<number[][]>("corr_matrix", { series: aligned.matrix, method });
      setMatrix(corr);
      setStatus("ready");

      const meta = await props.getMetricMeta(metric);
      props.onProvenance({ metric, meta, request, responseAsOf: res.asOf });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setError(msg);
      setStatus("error");
    }
  };

  const nameBySlug = useMemo(() => new Map(props.projects.map((p) => [p.slug, p.name] as const)), [props.projects]);
  const labels = useMemo(() => keys.map((s) => nameBySlug.get(s) ?? s), [keys, nameBySlug]);

  const heatmapOption = useMemo(() => {
    if (!matrix) return null;
    const data: Array<[number, number, number]> = [];
    for (let i = 0; i < matrix.length; i++) for (let j = 0; j < matrix.length; j++) data.push([j, i, matrix[i][j]]);
    return {
      animation: false,
      grid: { left: 110, right: 40, top: 40, bottom: 90 },
      tooltip: {
        position: "top",
        formatter: (p: any) => {
          const x = labels[p.data[0]];
          const y = labels[p.data[1]];
          const v = p.data[2];
          return `${y} × ${x}<br/>corr: ${Number.isFinite(v) ? v.toFixed(3) : "—"}`;
        },
      },
      xAxis: {
        type: "category",
        data: labels,
        axisLabel: { interval: 0, rotate: 45 },
      },
      yAxis: {
        type: "category",
        data: labels,
      },
      visualMap: {
        min: -1,
        max: 1,
        calculable: true,
        orient: "horizontal",
        left: "center",
        bottom: 10,
      },
      series: [
        {
          name: "Correlation",
          type: "heatmap",
          data,
          emphasis: { itemStyle: { shadowBlur: 8, shadowColor: "rgba(0,0,0,0.18)" } },
        },
      ],
    };
  }, [matrix, labels]);

  const pickPair = async (i: number, j: number) => {
    if (!timestamps.length) return;
    const xi = values[i];
    const yj = values[j];
    const roll = await workerCall<number[]>("rolling_corr", { x: xi, y: yj, window, method });
    setPair({ i, j });
    setRolling(roll);
  };

  const rollingOption = useMemo(() => {
    if (!rolling || !pair) return null;
    const data = rolling
      .map((v, idx) => [timestamps[idx], v] as const)
      .filter((p) => Number.isFinite(p[1]));
    const title = `${labels[pair.i]} × ${labels[pair.j]}`;
    return {
      animation: false,
      grid: { left: 54, right: 20, top: 36, bottom: 44 },
      tooltip: { trigger: "axis", axisPointer: { type: "cross" } },
      xAxis: { type: "time" },
      yAxis: { type: "value", min: -1, max: 1 },
      dataZoom: [{ type: "inside" }, { type: "slider" }],
      series: [{ name: title, type: "line", showSymbol: false, data }],
    };
  }, [rolling, pair, timestamps, labels]);

  const topPairs = useMemo(() => {
    if (!matrix) return [];
    const out: Array<{ i: number; j: number; c: number }> = [];
    for (let i = 0; i < matrix.length; i++) {
      for (let j = i + 1; j < matrix.length; j++) {
        const c = matrix[i][j];
        if (!Number.isFinite(c)) continue;
        out.push({ i, j, c });
      }
    }
    out.sort((a, b) => b.c - a.c);
    return out;
  }, [matrix]);

  const exportHeatmapCsv = () => {
    if (!matrix) return;
    const rows: Array<Array<string | number>> = [];
    rows.push(["", ...labels]);
    for (let i = 0; i < labels.length; i++) {
      rows.push([labels[i], ...matrix[i].map((v) => (Number.isFinite(v) ? Number(v.toFixed(6)) : ""))]);
    }
    downloadCsv(`correlation_${kind}_${method}.csv`, rows);
  };

  const onHeatmapClick = (params: any) => {
    if (!matrix) return;
    const j = params?.data?.[0];
    const i = params?.data?.[1];
    if (typeof i !== "number" || typeof j !== "number") return;
    void pickPair(i, j);
  };

  return (
    <div className="section">
      <div className="sectionTitleRow">
        <h2 className="sectionTitle">Correlation Lab</h2>
        <div className="controls">
          <div className="chipRow" role="tablist" aria-label="Correlation method">
            <button className={clsx("chip", method === "pearson" && "chipActive")} onClick={() => setMethod("pearson")}>
              Pearson
            </button>
            <button className={clsx("chip", method === "spearman" && "chipActive")} onClick={() => setMethod("spearman")}>
              Spearman
            </button>
          </div>
          <div className="chipRow" role="tablist" aria-label="Series kind">
            <button className={clsx("chip", kind === "returns" && "chipActive")} onClick={() => setKind("returns")}>
              Returns
            </button>
            <button className={clsx("chip", kind === "metric" && "chipActive")} onClick={() => setKind("metric")}>
              Metric
            </button>
          </div>
          <div className="row">
            <label className="muted small" style={{ fontFamily: "var(--font-sans)", fontWeight: 800 }}>
              Window
            </label>
            <input
              className="input"
              type="number"
              value={window}
              onChange={(e) => setWindow(Number(e.target.value))}
              style={{ minWidth: 110 }}
              title="Rolling correlation window (days)"
            />
          </div>
          <button className={clsx("button", "buttonPrimary")} onClick={load} disabled={status === "loading"}>
            {status === "loading" ? "Computing…" : "Compute"}
          </button>
        </div>
      </div>

      {status === "error" && (
        <div className="card cardPad">
          <div style={{ fontFamily: "var(--font-sans)", fontWeight: 900 }}>Failed to compute</div>
          <div className="muted small" style={{ marginTop: 8 }}>
            {error}
          </div>
        </div>
      )}

      <div className="grid2">
        <div className="card cardPad">
          <div className="row" style={{ justifyContent: "space-between", marginBottom: 10 }}>
            <div>
              <div className="kpiLabel">Correlation heatmap</div>
              <div className="muted small">
                {respAsOf ? `As of ${formatDateTime(respAsOf)}` : "Click Compute to fetch + calculate."}
              </div>
            </div>
            <div className="row">
              <button className="button" onClick={exportHeatmapCsv} disabled={!matrix}>
                Download CSV
              </button>
            </div>
          </div>
          {heatmapOption ? (
            <ReactECharts
              ref={heatmapRef}
              option={heatmapOption}
              style={{ height: 520, width: "100%" }}
              onEvents={{ click: onHeatmapClick }}
            />
          ) : (
            <div className="muted small">No matrix yet.</div>
          )}
        </div>

        <div className="card cardPad">
          <div className="row" style={{ justifyContent: "space-between", marginBottom: 10 }}>
            <div>
              <div className="kpiLabel">Rolling correlation</div>
              <div className="muted small">{pair ? `${labels[pair.i]} × ${labels[pair.j]}` : "Click a heatmap cell."}</div>
            </div>
          </div>
          {rollingOption ? (
            <ReactECharts ref={rollingRef} option={rollingOption} style={{ height: 320, width: "100%" }} />
          ) : (
            <div className="muted small">—</div>
          )}

          <div style={{ marginTop: 18 }}>
            <div className="kpiLabel">Top / Bottom pairs</div>
            {matrix ? (
              <div className="card" style={{ maxHeight: 300, overflow: "auto", marginTop: 10 }}>
                <table className="table">
                  <thead>
                    <tr>
                      <th>Pair</th>
                      <th className="num">Corr</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {[...topPairs.slice(0, 12), ...topPairs.slice(-12)].map((p, idx) => (
                      <tr key={`${p.i}-${p.j}-${idx}`}>
                        <td>
                          <div style={{ fontWeight: 800 }}>{labels[p.i]}</div>
                          <div className="muted small">{labels[p.j]}</div>
                        </td>
                        <td className="num">{formatNumber(p.c, 3)}</td>
                        <td className="num">
                          <button className="button" onClick={() => void pickPair(p.i, p.j)}>
                            View
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="muted small" style={{ marginTop: 10 }}>
                —{/* no matrix */}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
