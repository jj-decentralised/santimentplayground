import clsx from "clsx";
import { useCallback, useEffect, useMemo, useState } from "react";
import AssetMultiSelect from "./components/AssetMultiSelect";
import ProvenanceDrawer, { type Provenance } from "./components/ProvenanceDrawer";
import CorrelationPage from "./pages/CorrelationPage";
import ExplorerPage from "./pages/ExplorerPage";
import LeadLagPage from "./pages/LeadLagPage";
import LoginPage from "./pages/LoginPage";
import MethodologyPage from "./pages/MethodologyPage";
import ModelsPage from "./pages/ModelsPage";
import RegressionPage from "./pages/RegressionPage";
import { ApiError, fetchMetricMeta, fetchMetrics, fetchPrecomputedIndex, fetchUniverse, logout } from "./lib/api";
import type { MetricMeta, PrecomputedIndex, SanbaseProject, TimeseriesRequest } from "./lib/types";
import { inferDefaultTransform, type Smoothing, type Transform } from "./lib/series";

type Tab = "explorer" | "correlation" | "leadlag" | "regression" | "models" | "methodology";

function sortProjects(projects: SanbaseProject[]): SanbaseProject[] {
  return [...projects].sort((a, b) => a.name.localeCompare(b.name));
}

export default function App() {
  const [auth, setAuth] = useState<"checking" | "unauthorized" | "ready">("checking");
  const [tab, setTab] = useState<Tab>("explorer");

  const [projects, setProjects] = useState<SanbaseProject[]>([]);
  const [metrics, setMetricsList] = useState<string[]>([]);
  const [precomputed, setPrecomputed] = useState<PrecomputedIndex | null>(null);
  const [bootstrapError, setBootstrapError] = useState<string>("");

  const [selectedSlugs, setSelectedSlugs] = useState<string[]>([]);
  const [metric, setMetric] = useState<string>("daily_closing_price_usd");
  const [from, setFrom] = useState<string>("utc_now-3y");
  const [to, setTo] = useState<string>("utc_now");
  const [interval, setInterval] = useState<string>("1d");
  const [aggregation, setAggregation] = useState<string>("LAST");
  const [transform, setTransform] = useState<Transform>(inferDefaultTransform(metric));
  const [smoothing, setSmoothing] = useState<Smoothing>("none");

  const [metaByMetric, setMetaByMetric] = useState<Record<string, MetricMeta>>({});

  const [provOpen, setProvOpen] = useState(false);
  const [provMetric, setProvMetric] = useState<string | null>(null);
  const [provMeta, setProvMeta] = useState<MetricMeta | null>(null);
  const [provRequest, setProvRequest] = useState<TimeseriesRequest | null>(null);
  const [provAsOf, setProvAsOf] = useState<string | null>(null);

  const onProvenance = useCallback((p: { metric: string; meta: MetricMeta | null; request: TimeseriesRequest; responseAsOf: string }) => {
    setProvMetric(p.metric);
    setProvMeta(p.meta);
    setProvRequest(p.request);
    setProvAsOf(p.responseAsOf);
  }, []);

  const getMetricMetaCached = useCallback(
    async (m: string) => {
      const cached = metaByMetric[m];
      if (cached) return cached;
      try {
        const res = await fetchMetricMeta(m);
        setMetaByMetric((prev) => ({ ...prev, [m]: res.meta }));
        return res.meta;
      } catch {
        return null;
      }
    },
    [metaByMetric],
  );

  const bootstrap = useCallback(async () => {
    setBootstrapError("");
    setAuth("checking");
    try {
      const [universe, metricsRes, pre] = await Promise.all([
        fetchUniverse({ rankMetric: "marketcap_usd", topN: 100 }),
        fetchMetrics(false),
        fetchPrecomputedIndex(),
      ]);

      setProjects(sortProjects(universe.projects ?? []));
      setMetricsList(metricsRes.metrics ?? []);
      setPrecomputed(pre ?? null);

      // Defaults
      const defaultSlugs = (universe.projects ?? []).slice(0, 8).map((p) => p.slug);
      setSelectedSlugs((prev) => (prev.length > 0 ? prev : defaultSlugs));
      setMetric((prev) => (prev ? prev : "daily_closing_price_usd"));
      setTransform((prev) => prev ?? inferDefaultTransform(metric));

      setAuth("ready");
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setAuth("unauthorized");
        return;
      }
      const msg = err instanceof Error ? err.message : String(err);
      setBootstrapError(msg);
      // Still allow login screen fallback if we can't confirm auth.
      setAuth("unauthorized");
    }
  }, [metric]);

  useEffect(() => {
    void bootstrap();
  }, [bootstrap]);

  const doLogout = async () => {
    try {
      await logout();
    } finally {
      setAuth("unauthorized");
    }
  };

  const prov: Provenance = useMemo(
    () => ({
      open: provOpen,
      onClose: () => setProvOpen(false),
      metric: provMetric,
      meta: provMeta,
      request: provRequest,
      responseAsOf: provAsOf,
    }),
    [provOpen, provMetric, provMeta, provRequest, provAsOf],
  );

  if (auth === "unauthorized") {
    return <LoginPage onLoggedIn={bootstrap} />;
  }

  if (auth === "checking") {
    return (
      <div className="container">
        <div className="hero">
          <h1 className="title">Sanbase Econ Lab</h1>
          <p className="subtitle">Loading…</p>
        </div>
        {bootstrapError ? (
          <div className="card cardPad">
            <div style={{ fontFamily: "var(--font-sans)", fontWeight: 900 }}>Startup error</div>
            <div className="muted small" style={{ marginTop: 8 }}>
              {bootstrapError}
            </div>
          </div>
        ) : (
          <div className="card cardPad">Initializing…</div>
        )}
      </div>
    );
  }

  return (
    <div className="container">
      <div className="hero">
        <div className="row" style={{ justifyContent: "space-between" }}>
          <div>
            <h1 className="title">Sanbase Econ Lab</h1>
            <p className="subtitle">Interactive historical analysis workbench (Sanbase / Santiment).</p>
          </div>
          <div className="row">
            <button className="button" onClick={() => setProvOpen(true)} title="View metric metadata + request details">
              Provenance
            </button>
            <button className={clsx("button")} onClick={doLogout}>
              Log out
            </button>
          </div>
        </div>

        <div className="row" style={{ marginTop: 14 }}>
          <div className="chipRow" role="tablist" aria-label="Pages">
            <button className={clsx("chip", tab === "explorer" && "chipActive")} onClick={() => setTab("explorer")}>
              Explorer
            </button>
            <button className={clsx("chip", tab === "correlation" && "chipActive")} onClick={() => setTab("correlation")}>
              Correlation
            </button>
            <button className={clsx("chip", tab === "leadlag" && "chipActive")} onClick={() => setTab("leadlag")}>
              Lead/Lag
            </button>
            <button className={clsx("chip", tab === "regression" && "chipActive")} onClick={() => setTab("regression")}>
              Regression
            </button>
            <button className={clsx("chip", tab === "models" && "chipActive")} onClick={() => setTab("models")}>
              Models
            </button>
            <button className={clsx("chip", tab === "methodology" && "chipActive")} onClick={() => setTab("methodology")}>
              Methodology
            </button>
          </div>
        </div>
      </div>

      {bootstrapError ? (
        <div className="card cardPad">
          <div style={{ fontFamily: "var(--font-sans)", fontWeight: 900 }}>Warning</div>
          <div className="muted small" style={{ marginTop: 8 }}>
            {bootstrapError}
          </div>
        </div>
      ) : null}

      {projects.length === 0 || metrics.length === 0 ? (
        <div className="card cardPad">
          <div style={{ fontFamily: "var(--font-sans)", fontWeight: 900 }}>Loading reference data…</div>
          <div className="muted small" style={{ marginTop: 8 }}>
            Universe and metric lists are fetched from Sanbase.
          </div>
        </div>
      ) : null}

      {tab !== "methodology" ? (
        <div className="section">
          <div className="sectionTitleRow">
            <h2 className="sectionTitle">Selection</h2>
            <div className="controls">
              <div className="row">
                <label className="muted small" style={{ fontFamily: "var(--font-sans)", fontWeight: 800 }}>
                  Range
                </label>
                <input className="input" value={from} onChange={(e) => setFrom(e.target.value)} style={{ minWidth: 170 }} />
                <input className="input" value={to} onChange={(e) => setTo(e.target.value)} style={{ minWidth: 170 }} />
              </div>
              <div className="row">
                <label className="muted small" style={{ fontFamily: "var(--font-sans)", fontWeight: 800 }}>
                  Interval
                </label>
                <select className="input" value={interval} onChange={(e) => setInterval(e.target.value)} style={{ minWidth: 120 }}>
                  <option value="1d">1d</option>
                  <option value="1h">1h</option>
                </select>
                <label className="muted small" style={{ fontFamily: "var(--font-sans)", fontWeight: 800 }}>
                  Agg
                </label>
                <select className="input" value={aggregation} onChange={(e) => setAggregation(e.target.value)} style={{ minWidth: 120 }}>
                  <option value="LAST">LAST</option>
                  <option value="AVG">AVG</option>
                  <option value="SUM">SUM</option>
                  <option value="MEDIAN">MEDIAN</option>
                  <option value="MIN">MIN</option>
                  <option value="MAX">MAX</option>
                </select>
              </div>
            </div>
          </div>

          <div className="grid2">
            <div className="card cardPad">
              <AssetMultiSelect projects={projects} selected={selectedSlugs} onChange={setSelectedSlugs} />
            </div>
            <div className="card cardPad">
              <div style={{ display: "grid", gap: 10 }}>
                <div style={{ fontFamily: "var(--font-sans)", fontWeight: 900 }}>Metric</div>
                <input
                  className="input"
                  list="metric-global"
                  value={metric}
                  onChange={(e) => {
                    const next = e.target.value;
                    setMetric(next);
                  }}
                  onBlur={() => setTransform(inferDefaultTransform(metric))}
                  placeholder="metric"
                />
                <datalist id="metric-global">
                  {metrics.slice(0, 400).map((m) => (
                    <option key={m} value={m} />
                  ))}
                </datalist>

                <div className="row">
                  <label className="muted small" style={{ fontFamily: "var(--font-sans)", fontWeight: 800 }}>
                    Transform
                  </label>
                  <select className="input" value={transform} onChange={(e) => setTransform(e.target.value as Transform)} style={{ minWidth: 170 }}>
                    <option value="level">level</option>
                    <option value="log">log(level)</option>
                    <option value="diff">diff(level)</option>
                    <option value="pct_change">pct_change(level)</option>
                    <option value="zscore">zscore(level)</option>
                  </select>
                  <label className="muted small" style={{ fontFamily: "var(--font-sans)", fontWeight: 800 }}>
                    Smooth
                  </label>
                  <select className="input" value={smoothing} onChange={(e) => setSmoothing(e.target.value as Smoothing)} style={{ minWidth: 150 }}>
                    <option value="none">None</option>
                    <option value="ma7">MA(7)</option>
                    <option value="ma30">MA(30)</option>
                  </select>
                </div>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {tab === "explorer" ? (
        <ExplorerPage
          projects={projects}
          selectedSlugs={selectedSlugs}
          metric={metric}
          from={from}
          setFrom={setFrom}
          to={to}
          setTo={setTo}
          interval={interval}
          aggregation={aggregation}
          transform={transform}
          smoothing={smoothing}
          getMetricMeta={getMetricMetaCached}
          onProvenance={onProvenance}
        />
      ) : null}

      {tab === "correlation" ? (
        <CorrelationPage
          projects={projects}
          selectedSlugs={selectedSlugs}
          metric={metric}
          from={from}
          to={to}
          interval={interval}
          aggregation={aggregation}
          transform={transform}
          smoothing={smoothing}
          getMetricMeta={getMetricMetaCached}
          onProvenance={onProvenance}
          onSuggestTransform={setTransform}
        />
      ) : null}

      {tab === "leadlag" ? (
        <LeadLagPage
          projects={projects}
          metrics={metrics}
          selectedSlugs={selectedSlugs}
          from={from}
          to={to}
          interval={interval}
          aggregation={aggregation}
          getMetricMeta={getMetricMetaCached}
          onProvenance={onProvenance}
        />
      ) : null}

      {tab === "regression" ? (
        <RegressionPage
          projects={projects}
          metrics={metrics}
          selectedSlugs={selectedSlugs}
          from={from}
          to={to}
          interval={interval}
          aggregation={aggregation}
          getMetricMeta={getMetricMetaCached}
          onProvenance={onProvenance}
        />
      ) : null}

      {tab === "models" ? (
        <ModelsPage
          projects={projects}
          metrics={metrics}
          selectedSlugs={selectedSlugs}
          from={from}
          to={to}
          interval={interval}
          aggregation={aggregation}
          precomputed={precomputed}
          getMetricMeta={getMetricMetaCached}
          onProvenance={onProvenance}
        />
      ) : null}

      {tab === "methodology" ? <MethodologyPage /> : null}

      <ProvenanceDrawer {...prov} />
    </div>
  );
}
