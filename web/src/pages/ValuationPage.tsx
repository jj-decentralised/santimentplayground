import clsx from "clsx";
import { useMemo, useState } from "react";
import EChart from "../components/EChart";
import PageHeader from "../components/PageHeader";
import ProtocolProfileDrawer from "../components/ProtocolProfileDrawer";
import ScatterMcapVsRevenue from "../components/ScatterMcapVsRevenue";
import ScatterTakeRateVsPR from "../components/ScatterTakeRateVsPR";
import TopNav from "../components/TopNav";
import { CATEGORY_ORDER } from "../lib/categories";
import { formatNumber, formatUsd } from "../lib/format";
import { useCryptoMetrics } from "../lib/useCryptoMetrics";
import type { ProtocolRow } from "../lib/types";

type LeaderRow = { label: string; value: number; slug?: string; sublabel?: string };

function buildLeaders(
  rows: ProtocolRow[],
  pick: (row: ProtocolRow) => number,
  limit = 8,
  filter?: (row: ProtocolRow) => boolean,
): LeaderRow[] {
  return rows
    .filter((r) => (filter ? filter(r) : true))
    .map((r) => ({ label: r.name, value: pick(r), slug: r.slug, sublabel: r.category }))
    .filter((r) => Number.isFinite(r.value) && r.value > 0)
    .sort((a, b) => b.value - a.value)
    .slice(0, limit);
}

function buildLowest(
  rows: ProtocolRow[],
  pick: (row: ProtocolRow) => number,
  limit = 8,
  filter?: (row: ProtocolRow) => boolean,
): LeaderRow[] {
  return rows
    .filter((r) => (filter ? filter(r) : true))
    .map((r) => ({ label: r.name, value: pick(r), slug: r.slug, sublabel: r.category }))
    .filter((r) => Number.isFinite(r.value) && r.value > 0)
    .sort((a, b) => a.value - b.value)
    .slice(0, limit);
}

function LeaderboardCard({
  title,
  rows,
  valueFormat,
  onSelect,
}: {
  title: string;
  rows: LeaderRow[];
  valueFormat: (v: number) => string;
  onSelect?: (slug: string) => void;
}) {
  return (
    <div className="card cardPad">
      <div className="kpiLabel" style={{ marginBottom: 10 }}>
        {title}
      </div>
      <div className="leaderList">
        {rows.map((r) => (
          <div
            key={`${r.label}-${r.value}`}
            className={clsx("leaderRow", r.slug && "leaderRowClickable")}
            onClick={() => (r.slug ? onSelect?.(r.slug) : null)}
          >
            <div>
              <div style={{ fontWeight: 800 }}>{r.label}</div>
              {r.sublabel ? <div className="muted small">{r.sublabel}</div> : null}
            </div>
            <div style={{ fontWeight: 900 }}>{valueFormat(r.value)}</div>
          </div>
        ))}
        {!rows.length ? <div className="muted small">No data yet.</div> : null}
      </div>
    </div>
  );
}

export default function ValuationPage() {
  const api = useCryptoMetrics();
  const [activeCategories, setActiveCategories] = useState<Set<string>>(new Set(CATEGORY_ORDER));
  const [selectedProtocol, setSelectedProtocol] = useState<string | null>(null);

  const categories = useMemo(() => {
    if (api.status !== "ready") return CATEGORY_ORDER as unknown as string[];
    return api.data.windows["1y"].byCategory.map((c) => c.category);
  }, [api.status, api.status === "ready" ? api.data : null]);

  const toggleCategory = (category: string) => {
    setActiveCategories((prev) => {
      const next = new Set(prev);
      if (next.has(category)) next.delete(category);
      else next.add(category);
      if (next.size === 0) return new Set([category]);
      return next;
    });
  };

  const selectAllCategories = () => setActiveCategories(new Set(categories));

  const filteredProtocols = useMemo(() => {
    if (api.status !== "ready") return [] as ProtocolRow[];
    return api.data.protocols.filter((p) => activeCategories.has(p.category));
  }, [api.status, api.status === "ready" ? api.data : null, activeCategories]);

  const leaders = useMemo(() => {
    const revenueFloor = 5_000_000;
    const withMcap = filteredProtocols.filter((p) => (p.marketCap ?? 0) > 0 && p.revenue_1y > 0);
    return {
      topRevenue: buildLeaders(filteredProtocols, (r) => r.revenue_1y),
      topMcap: buildLeaders(filteredProtocols, (r) => r.marketCap ?? 0),
      highPR: buildLeaders(withMcap, (r) => r.pr ?? 0),
      lowPR: buildLowest(withMcap, (r) => r.pr ?? 0, 8, (r) => r.revenue_1y >= revenueFloor),
    };
  }, [filteredProtocols]);

  const premiumOption = useMemo(() => {
    if (api.status !== "ready") return null;
    const rows = api.data.insights.categoryPremiums.filter((c) => activeCategories.has(c.category));
    const categories = rows.map((r) => r.category);
    return {
      grid: { left: 70, right: 18, top: 18, bottom: 50 },
      legend: { bottom: 6, type: "scroll" },
      xAxis: { type: "category", data: categories },
      yAxis: { type: "value", name: "Multiple" },
      tooltip: {
        trigger: "axis",
        formatter: (params: any) =>
          `<div style="font-weight:900">${params?.[0]?.name ?? ""}</div>${(params ?? [])
            .map((p: any) => `${p.marker} ${p.seriesName}: <b>${formatNumber(p.value)}</b>`)
            .join("<br/>")}`,
      },
      series: [
        {
          type: "bar",
          name: "P/R (weighted)",
          data: rows.map((r) => r.prWeighted),
          itemStyle: { color: "rgba(29, 78, 216, 0.55)" },
        },
        {
          type: "bar",
          name: "P/F (weighted)",
          data: rows.map((r) => r.pfWeighted),
          itemStyle: { color: "rgba(15, 118, 110, 0.55)" },
        },
      ],
    };
  }, [api.status, api.status === "ready" ? api.data : null, activeCategories]);

  const prBox = useMemo(() => {
    if (api.status !== "ready") return null;
    const rows = api.data.insights.distributions.pr.filter((r) => activeCategories.has(r.category));
    return {
      grid: { left: 70, right: 18, top: 18, bottom: 40 },
      xAxis: { type: "category", data: rows.map((r) => r.category) },
      yAxis: { type: "value", name: "P/R" },
      tooltip: {
        trigger: "item",
        formatter: (p: any) => {
          const [min, q1, med, q3, max] = p.data ?? [];
          return [
            `<div style="font-weight:900">${p.name}</div>`,
            `<div>Min: <b>${formatNumber(min)}</b></div>`,
            `<div>Q1: <b>${formatNumber(q1)}</b></div>`,
            `<div>Median: <b>${formatNumber(med)}</b></div>`,
            `<div>Q3: <b>${formatNumber(q3)}</b></div>`,
            `<div>Max: <b>${formatNumber(max)}</b></div>`,
          ].join("");
        },
      },
      series: [
        {
          type: "boxplot",
          data: rows.map((r) => r.stats),
          itemStyle: { color: "rgba(29, 78, 216, 0.18)", borderColor: "#1D4ED8" },
        },
      ],
    };
  }, [api.status, api.status === "ready" ? api.data : null, activeCategories]);

  const pfBox = useMemo(() => {
    if (api.status !== "ready") return null;
    const rows = api.data.insights.distributions.pf.filter((r) => activeCategories.has(r.category));
    return {
      grid: { left: 70, right: 18, top: 18, bottom: 40 },
      xAxis: { type: "category", data: rows.map((r) => r.category) },
      yAxis: { type: "value", name: "P/F" },
      tooltip: {
        trigger: "item",
        formatter: (p: any) => {
          const [min, q1, med, q3, max] = p.data ?? [];
          return [
            `<div style="font-weight:900">${p.name}</div>`,
            `<div>Min: <b>${formatNumber(min)}</b></div>`,
            `<div>Q1: <b>${formatNumber(q1)}</b></div>`,
            `<div>Median: <b>${formatNumber(med)}</b></div>`,
            `<div>Q3: <b>${formatNumber(q3)}</b></div>`,
            `<div>Max: <b>${formatNumber(max)}</b></div>`,
          ].join("");
        },
      },
      series: [
        {
          type: "boxplot",
          data: rows.map((r) => r.stats),
          itemStyle: { color: "rgba(15, 118, 110, 0.18)", borderColor: "#0F766E" },
        },
      ],
    };
  }, [api.status, api.status === "ready" ? api.data : null, activeCategories]);

  const coverage = api.status === "ready" ? api.data.scatter.coverage : null;

  return (
    <div className="container">
      <TopNav />
      <PageHeader
        title="Valuation vs Revenue"
        subtitle="Standalone valuation page with deeper signal: premiums, distributions, and outlier leaderboards."
        status={api.status}
        asOf={api.status === "ready" ? api.data.asOf : null}
        onRefresh={() => api.refresh(true)}
      />

      {api.status === "loading" && <p className="muted">Loading live data…</p>}
      {api.status === "error" && (
        <div className="card cardPad">
          <p style={{ margin: 0, fontWeight: 900 }}>Failed to load.</p>
          <p className="muted small" style={{ marginTop: 8 }}>
            {api.error}
          </p>
          <button className={clsx("button", "buttonPrimary")} onClick={() => api.refresh(true)}>
            Retry
          </button>
        </div>
      )}

      {api.status === "ready" && (
        <>
          <div className="section">
            <div className="sectionTitleRow">
              <h2 className="sectionTitle">Category Filters</h2>
              <div className="controls">
                <button className="button" onClick={selectAllCategories}>
                  Select all
                </button>
                <div className="chipRow">
                  {categories.map((c) => (
                    <button
                      key={c}
                      className={clsx("chip", activeCategories.has(c) && "chipActive")}
                      onClick={() => toggleCategory(c)}
                      title="Filter charts"
                    >
                      {c}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          <div className="section">
            <div className="sectionTitleRow">
              <h2 className="sectionTitle">Valuation Scatter</h2>
              <p className="muted small" style={{ margin: 0 }}>
                Market cap vs rolling 1y revenue + take‑rate vs P/R.
              </p>
            </div>
            <div className="grid2">
              <ScatterMcapVsRevenue points={api.data.scatter.points} activeCategories={activeCategories} />
              <ScatterTakeRateVsPR points={api.data.scatter.points} activeCategories={activeCategories} />
            </div>
          </div>

          <div className="section">
            <div className="sectionTitleRow">
              <h2 className="sectionTitle">Valuation Coverage</h2>
              <p className="muted small" style={{ margin: 0 }}>
                Market‑cap coverage from DefiLlama metadata (best‑effort).
              </p>
            </div>
            <div className="grid2">
              <div className="card cardPad">
                <div className="kpiLabel">Protocols with market cap</div>
                <div className="kpiValue">{coverage?.points_with_market_cap?.toLocaleString?.() ?? "—"}</div>
                <div className="kpiSub">Total plotted: {coverage?.points_total?.toLocaleString?.() ?? "—"}</div>
              </div>
              <div className="card cardPad">
                <div className="kpiLabel">Protocols with P/R</div>
                <div className="kpiValue">{coverage?.points_with_pr?.toLocaleString?.() ?? "—"}</div>
                <div className="kpiSub">Protocols with P/F: {coverage?.points_with_pf?.toLocaleString?.() ?? "—"}</div>
              </div>
            </div>
          </div>

          <div className="section">
            <div className="sectionTitleRow">
              <h2 className="sectionTitle">Premiums & Distributions</h2>
              <p className="muted small" style={{ margin: 0 }}>
                Category‑level valuation premiums (weighted) plus full distribution ranges.
              </p>
            </div>
            <div className="grid2">
              <div className="card cardPad" style={{ height: 360 }}>
                <div className="kpiLabel" style={{ marginBottom: 10 }}>
                  Premiums by Category
                </div>
                {premiumOption ? <EChart option={premiumOption as any} height={310} /> : <div className="muted">No data.</div>}
              </div>
              <div className="card cardPad" style={{ height: 360 }}>
                <div className="kpiLabel" style={{ marginBottom: 10 }}>
                  P/R Distribution by Category
                </div>
                {prBox ? <EChart option={prBox as any} height={310} /> : <div className="muted">No data.</div>}
              </div>
              <div className="card cardPad" style={{ height: 360 }}>
                <div className="kpiLabel" style={{ marginBottom: 10 }}>
                  P/F Distribution by Category
                </div>
                {pfBox ? <EChart option={pfBox as any} height={310} /> : <div className="muted">No data.</div>}
              </div>
            </div>
          </div>

          <div className="section">
            <div className="sectionTitleRow">
              <h2 className="sectionTitle">Valuation Leaderboards</h2>
              <p className="muted small" style={{ margin: 0 }}>
                Click a protocol to open its deep‑dive profile.
              </p>
            </div>
            <div className="grid2">
              <LeaderboardCard
                title="Top Revenue (1y)"
                rows={leaders.topRevenue}
                valueFormat={formatUsd}
                onSelect={setSelectedProtocol}
              />
              <LeaderboardCard
                title="Top Market Cap"
                rows={leaders.topMcap}
                valueFormat={formatUsd}
                onSelect={setSelectedProtocol}
              />
              <LeaderboardCard
                title="Highest P/R"
                rows={leaders.highPR}
                valueFormat={formatNumber}
                onSelect={setSelectedProtocol}
              />
              <LeaderboardCard
                title="Lowest P/R (rev ≥ $5M)"
                rows={leaders.lowPR}
                valueFormat={formatNumber}
                onSelect={setSelectedProtocol}
              />
            </div>
          </div>
        </>
      )}

      {selectedProtocol ? <ProtocolProfileDrawer slug={selectedProtocol} onClose={() => setSelectedProtocol(null)} /> : null}
    </div>
  );
}
