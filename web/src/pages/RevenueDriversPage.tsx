import clsx from "clsx";
import { useMemo, useState } from "react";
import EChart from "../components/EChart";
import PageHeader from "../components/PageHeader";
import ProtocolProfileDrawer from "../components/ProtocolProfileDrawer";
import ScatterRevenueVsHoldersShare from "../components/ScatterRevenueVsHoldersShare";
import ScatterRevenueVsTakeRate from "../components/ScatterRevenueVsTakeRate";
import TopNav from "../components/TopNav";
import { CATEGORY_ORDER, categoryColor } from "../lib/categories";
import { formatNumber, formatPct, formatUsd } from "../lib/format";
import { boxStats } from "../lib/stats";
import { useCryptoMetrics } from "../lib/useCryptoMetrics";
import type { ScatterPoint } from "../lib/types";

type LeaderRow = { label: string; value: number; slug?: string; sublabel?: string };

function buildLeaders(
  rows: ScatterPoint[],
  pick: (row: ScatterPoint) => number,
  limit = 8,
  filter?: (row: ScatterPoint) => boolean,
): LeaderRow[] {
  return rows
    .filter((r) => (filter ? filter(r) : true))
    .map((r) => ({ label: r.name, value: pick(r), slug: r.slug, sublabel: r.category }))
    .filter((r) => Number.isFinite(r.value) && r.value > 0)
    .sort((a, b) => b.value - a.value)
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

export default function RevenueDriversPage() {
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

  const filteredPoints = useMemo(() => {
    if (api.status !== "ready") return [] as ScatterPoint[];
    return api.data.scatter.points.filter((p) => activeCategories.has(p.category));
  }, [api.status, api.status === "ready" ? api.data : null, activeCategories]);

  const leaders = useMemo(() => {
    const revenueFloor = 5_000_000;
    const withRevenue = filteredPoints.filter((p) => p.revenue_1y >= revenueFloor);
    return {
      topTakeRate: buildLeaders(withRevenue, (p) => p.takeRate_1y),
      topHoldersShare: buildLeaders(withRevenue, (p) => p.holdersShare_1y),
      topSupplyShare: buildLeaders(withRevenue, (p) => p.supplyShare_1y),
      topRevenue: buildLeaders(withRevenue, (p) => p.revenue_1y, 8),
    };
  }, [filteredPoints]);

  const flowMixOption = useMemo(() => {
    if (api.status !== "ready") return null;
    const rows = api.data.insights.flowMix.filter((r) => activeCategories.has(r.category));
    return {
      grid: { left: 90, right: 20, top: 18, bottom: 40 },
      xAxis: {
        type: "value",
        min: 0,
        max: 1,
        axisLabel: { formatter: (v: number) => formatPct(v) },
      },
      yAxis: { type: "category", data: rows.map((r) => r.category), axisLabel: { fontWeight: 700 } },
      tooltip: {
        trigger: "axis",
        axisPointer: { type: "shadow" },
        formatter: (params: any) => {
          const name = params?.[0]?.name ?? "";
          const lines = (params ?? []).map((p: any) => `${p.marker} ${p.seriesName}: <b>${formatPct(p.value)}</b>`);
          return `<div style="font-weight:900">${name}</div><div style="margin-top:6px">${lines.join("<br/>")}</div>`;
        },
      },
      legend: { bottom: 0 },
      series: [
        {
          type: "bar",
          name: "Tokenholders",
          stack: "mix",
          data: rows.map((r) => r.holdersPct),
          itemStyle: { color: "#6D28D9" },
        },
        {
          type: "bar",
          name: "Treasury",
          stack: "mix",
          data: rows.map((r) => r.treasuryPct),
          itemStyle: { color: "#C2410C" },
        },
        {
          type: "bar",
          name: "Supply-side + Others",
          stack: "mix",
          data: rows.map((r) => r.supplyPct),
          itemStyle: { color: "#334155" },
        },
      ],
    };
  }, [api.status, api.status === "ready" ? api.data : null, activeCategories]);

  const takeRateBox = useMemo(() => {
    const byCategory = new Map<string, number[]>();
    for (const p of filteredPoints) {
      if (!Number.isFinite(p.takeRate_1y)) continue;
      const arr = byCategory.get(p.category) ?? [];
      arr.push(p.takeRate_1y);
      byCategory.set(p.category, arr);
    }
    const categories = [...byCategory.keys()];
    return {
      grid: { left: 70, right: 18, top: 18, bottom: 40 },
      xAxis: { type: "category", data: categories },
      yAxis: { type: "value", min: 0, max: 1, name: "Take-rate" },
      tooltip: { trigger: "item" },
      series: [
        {
          type: "boxplot",
          data: categories.map((c) => boxStats(byCategory.get(c) ?? [])),
          itemStyle: { color: "rgba(29, 78, 216, 0.18)", borderColor: "#1D4ED8" },
        },
      ],
    };
  }, [filteredPoints]);

  const holdersBox = useMemo(() => {
    const byCategory = new Map<string, number[]>();
    for (const p of filteredPoints) {
      if (!Number.isFinite(p.holdersShare_1y)) continue;
      const arr = byCategory.get(p.category) ?? [];
      arr.push(p.holdersShare_1y);
      byCategory.set(p.category, arr);
    }
    const categories = [...byCategory.keys()];
    return {
      grid: { left: 70, right: 18, top: 18, bottom: 40 },
      xAxis: { type: "category", data: categories },
      yAxis: { type: "value", min: 0, max: 1, name: "Tokenholder Share" },
      tooltip: { trigger: "item" },
      series: [
        {
          type: "boxplot",
          data: categories.map((c) => boxStats(byCategory.get(c) ?? [])),
          itemStyle: { color: "rgba(109, 40, 217, 0.18)", borderColor: "#6D28D9" },
        },
      ],
    };
  }, [filteredPoints]);

  const leaderInsights = useMemo(() => {
    if (api.status !== "ready") return [];
    const top = api.data.insights.topLeaders;
    return [
      top.revenue ? `Highest revenue category: ${top.revenue.category} (${formatUsd(top.revenue.value)})` : null,
      top.holdersRevenue ? `Most tokenholder revenue: ${top.holdersRevenue.category}` : null,
      top.supplySidePlusOther ? `Largest supply‑side flow: ${top.supplySidePlusOther.category}` : null,
    ].filter((x): x is string => Boolean(x));
  }, [api.status, api.status === "ready" ? api.data : null]);

  return (
    <div className="container">
      <TopNav />
      <PageHeader
        title="Revenue Drivers"
        subtitle="Standalone driver analysis: capture efficiency, tokenholder share, and category flow mix."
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
              <h2 className="sectionTitle">Drivers Scatter</h2>
              <p className="muted small" style={{ margin: 0 }}>
                Capture efficiency and tokenholder share vs scale.
              </p>
            </div>
            <div className="grid2">
              <ScatterRevenueVsTakeRate points={api.data.scatter.points} activeCategories={activeCategories} />
              <ScatterRevenueVsHoldersShare points={api.data.scatter.points} activeCategories={activeCategories} />
            </div>
          </div>

          <div className="section">
            <div className="sectionTitleRow">
              <h2 className="sectionTitle">Flow Mix</h2>
              <p className="muted small" style={{ margin: 0 }}>
                Share of fees routed to tokenholders, treasury, and supply‑side.
              </p>
            </div>
            <div className="grid2">
              <div className="card cardPad" style={{ height: 360 }}>
                <div className="kpiLabel" style={{ marginBottom: 10 }}>
                  Flow Mix by Category
                </div>
                {flowMixOption ? <EChart option={flowMixOption as any} height={310} /> : <div className="muted">No data.</div>}
              </div>
              <div className="card cardPad" style={{ height: 360 }}>
                <div className="kpiLabel" style={{ marginBottom: 10 }}>
                  Key Takeaways
                </div>
                <div className="insightGrid">
                  {categories.map((c) => (
                    <div key={c} className="insightRow">
                      <span className="insightDot" style={{ background: categoryColor(c) }} />
                      <div style={{ fontWeight: 800 }}>{c}</div>
                    </div>
                  ))}
                </div>
                <ul className="muted small" style={{ margin: "12px 0 0", paddingLeft: 18 }}>
                  {leaderInsights.map((t, i) => (
                    <li key={i}>{t}</li>
                  ))}
                </ul>
              </div>
            </div>
          </div>

          <div className="section">
            <div className="sectionTitleRow">
              <h2 className="sectionTitle">Distribution Diagnostics</h2>
              <p className="muted small" style={{ margin: 0 }}>
                Capture + tokenholder share distributions by category.
              </p>
            </div>
            <div className="grid2">
              <div className="card cardPad" style={{ height: 360 }}>
                <div className="kpiLabel" style={{ marginBottom: 10 }}>
                  Take-rate Distribution
                </div>
                <EChart option={takeRateBox as any} height={310} />
              </div>
              <div className="card cardPad" style={{ height: 360 }}>
                <div className="kpiLabel" style={{ marginBottom: 10 }}>
                  Tokenholder Share Distribution
                </div>
                <EChart option={holdersBox as any} height={310} />
              </div>
            </div>
          </div>

          <div className="section">
            <div className="sectionTitleRow">
              <h2 className="sectionTitle">Driver Leaderboards</h2>
              <p className="muted small" style={{ margin: 0 }}>
                Protocols with the highest capture, tokenholder share, and supply‑side flows (rev ≥ $5M).
              </p>
            </div>
            <div className="grid2">
              <LeaderboardCard
                title="Highest Take-rate"
                rows={leaders.topTakeRate}
                valueFormat={formatPct}
                onSelect={setSelectedProtocol}
              />
              <LeaderboardCard
                title="Highest Tokenholder Share"
                rows={leaders.topHoldersShare}
                valueFormat={formatPct}
                onSelect={setSelectedProtocol}
              />
              <LeaderboardCard
                title="Largest Supply-side Share"
                rows={leaders.topSupplyShare}
                valueFormat={formatPct}
                onSelect={setSelectedProtocol}
              />
              <LeaderboardCard
                title="Top Revenue (1y)"
                rows={leaders.topRevenue}
                valueFormat={formatUsd}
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
