import clsx from "clsx";
import { useMemo, useState } from "react";
import EChart from "../components/EChart";
import PageHeader from "../components/PageHeader";
import ScatterTokenMcapVsRevenue from "../components/ScatterTokenMcapVsRevenue";
import ScatterTokenPRGrowth from "../components/ScatterTokenPRGrowth";
import TokenTable from "../components/TokenTable";
import TopNav from "../components/TopNav";
import { CATEGORY_ORDER, categoryColor } from "../lib/categories";
import { formatNumber, formatUsd } from "../lib/format";
import { useCryptoMetrics } from "../lib/useCryptoMetrics";
import type { TokenRow } from "../lib/types";

type LeaderRow = { label: string; value: number; sublabel?: string };

function buildLeaders(
  rows: TokenRow[],
  pick: (row: TokenRow) => number,
  limit = 8,
  filter?: (row: TokenRow) => boolean,
): LeaderRow[] {
  return rows
    .filter((r) => (filter ? filter(r) : true))
    .map((r) => ({ label: r.tokenName, value: pick(r), sublabel: r.category }))
    .filter((r) => Number.isFinite(r.value) && r.value > 0)
    .sort((a, b) => b.value - a.value)
    .slice(0, limit);
}

function LeaderboardCard({ title, rows, valueFormat }: { title: string; rows: LeaderRow[]; valueFormat: (v: number) => string }) {
  return (
    <div className="card cardPad">
      <div className="kpiLabel" style={{ marginBottom: 10 }}>
        {title}
      </div>
      <div className="leaderList">
        {rows.map((r) => (
          <div key={`${r.label}-${r.value}`} className="leaderRow">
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

export default function TokenSignalsPage() {
  const api = useCryptoMetrics();
  const [activeCategories, setActiveCategories] = useState<Set<string>>(new Set(CATEGORY_ORDER));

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

  const filteredTokens = useMemo(() => {
    if (api.status !== "ready") return [] as TokenRow[];
    return api.data.tokens.filter((t) => activeCategories.has(t.category));
  }, [api.status, api.status === "ready" ? api.data : null, activeCategories]);

  const leaders = useMemo(() => {
    const revenueFloor = 5_000_000;
    const withRevenue = filteredTokens.filter((t) => t.revenue_1y >= revenueFloor);
    const lowestPR = withRevenue
      .filter((t) => (t.pr ?? 0) > 0)
      .sort((a, b) => (a.pr ?? 0) - (b.pr ?? 0))
      .slice(0, 8)
      .map((t) => ({ label: t.tokenName, value: t.pr ?? 0, sublabel: t.category }));
    return {
      topSignal: buildLeaders(withRevenue, (t) => t.undervalueScore ?? 0),
      lowPR: lowestPR,
      topMomentum: buildLeaders(withRevenue, (t) => t.growth_annualized),
      topRevenue: buildLeaders(withRevenue, (t) => t.revenue_1y),
    };
  }, [filteredTokens]);

  const signalOption = useMemo(() => {
    const byCategory = new Map<string, { sum: number; count: number }>();
    for (const t of filteredTokens) {
      if (!Number.isFinite(t.undervalueScore) || !t.undervalueScore) continue;
      const entry = byCategory.get(t.category) ?? { sum: 0, count: 0 };
      entry.sum += t.undervalueScore;
      entry.count += 1;
      byCategory.set(t.category, entry);
    }
    const categories = [...byCategory.keys()];
    const avg = categories.map((c) => {
      const e = byCategory.get(c)!;
      return e.count > 0 ? e.sum / e.count : 0;
    });
    const counts = categories.map((c) => byCategory.get(c)!.count);
    return {
      grid: { left: 70, right: 40, top: 18, bottom: 50 },
      legend: { bottom: 6 },
      xAxis: { type: "category", data: categories },
      yAxis: [
        { type: "value", name: "Avg Value Signal" },
        { type: "value", name: "Token Count" },
      ],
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
          name: "Avg Value Signal",
          data: avg,
          itemStyle: { color: "rgba(29, 78, 216, 0.55)" },
        },
        {
          type: "line",
          name: "Token Count",
          yAxisIndex: 1,
          data: counts,
          smooth: true,
          lineStyle: { color: "#1F2937" },
        },
      ],
    };
  }, [filteredTokens]);

  return (
    <div className="container">
      <TopNav />
      <PageHeader
        title="Token Valuation Signals"
        subtitle="Standalone token view with signal screens, category intensity, and token‑level momentum."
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
              <h2 className="sectionTitle">Token Scatter</h2>
              <p className="muted small" style={{ margin: 0 }}>
                Aggregated token‑level valuation vs revenue and momentum.
              </p>
            </div>
            <div className="grid2">
              <ScatterTokenMcapVsRevenue tokens={api.data.tokens} activeCategories={activeCategories} />
              <ScatterTokenPRGrowth tokens={api.data.tokens} activeCategories={activeCategories} />
            </div>
          </div>

          <div className="section">
            <div className="sectionTitleRow">
              <h2 className="sectionTitle">Signal by Category</h2>
              <p className="muted small" style={{ margin: 0 }}>
                Average value signal for tokens with positive signal; counts shown for depth.
              </p>
            </div>
            <div className="grid2">
              <div className="card cardPad" style={{ height: 360 }}>
                <div className="kpiLabel" style={{ marginBottom: 10 }}>
                  Value Signal Intensity
                </div>
                <EChart option={signalOption as any} height={310} />
              </div>
              <div className="card cardPad" style={{ height: 360 }}>
                <div className="kpiLabel" style={{ marginBottom: 10 }}>
                  Signal Snapshot
                </div>
                <div className="insightGrid">
                  {categories.map((c) => (
                    <div key={c} className="insightRow">
                      <span className="insightDot" style={{ background: categoryColor(c) }} />
                      <div style={{ fontWeight: 800 }}>{c}</div>
                    </div>
                  ))}
                </div>
                <div className="muted small" style={{ marginTop: 10 }}>
                  Use “Value Signal” sort in the table for full ranking.
                </div>
              </div>
            </div>
          </div>

          <div className="section">
            <div className="sectionTitleRow">
              <h2 className="sectionTitle">Token Leaderboards</h2>
              <p className="muted small" style={{ margin: 0 }}>
                Ranked screens for value, momentum, and scale (rev ≥ $5M).
              </p>
            </div>
            <div className="grid2">
              <LeaderboardCard title="Top Value Signal" rows={leaders.topSignal} valueFormat={formatNumber} />
              <LeaderboardCard title="Lowest P/R" rows={leaders.lowPR} valueFormat={formatNumber} />
              <LeaderboardCard title="Top Momentum" rows={leaders.topMomentum} valueFormat={formatNumber} />
              <LeaderboardCard title="Top Revenue (1y)" rows={leaders.topRevenue} valueFormat={formatUsd} />
            </div>
          </div>

          <div className="section">
            <div className="sectionTitleRow">
              <h2 className="sectionTitle">Token Table</h2>
              <p className="muted small" style={{ margin: 0 }}>
                Full token coverage with value signal and momentum sorts.
              </p>
            </div>
            <TokenTable tokens={api.data.tokens} activeCategories={activeCategories} />
          </div>
        </>
      )}
    </div>
  );
}
