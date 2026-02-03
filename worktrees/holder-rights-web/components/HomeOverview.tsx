"use client";

import { useMemo, useState } from "react";
import BarChart from "@/components/charts/BarChart";
import DonutChart from "@/components/charts/DonutChart";
import { CorrelationRow, ProtocolRow, Summary } from "@/lib/types";

const usd = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0
});

const usdCompact = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 1,
  notation: "compact"
});

const percent = new Intl.NumberFormat("en-US", {
  style: "percent",
  maximumFractionDigits: 2
});

const median = (values: number[]) => {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
};

export default function HomeOverview({
  summary,
  correlations,
  protocols
}: {
  summary: Summary | null;
  correlations: CorrelationRow[] | null;
  protocols: ProtocolRow[];
}) {
  const categories = summary?.categoryBreakdown ?? [];
  const categoryNames = ["All", ...categories.map((item) => item.category)];
  const [activeCategory, setActiveCategory] = useState(categoryNames[0] ?? "All");

  const filteredProtocols = useMemo(() => {
    if (activeCategory === "All") return protocols;
    return protocols.filter((protocol) => protocol.category === activeCategory);
  }, [protocols, activeCategory]);

  const insights = useMemo(() => {
    const revenue = filteredProtocols.reduce((sum, item) => sum + (item.revenue_365d ?? 0), 0);
    const holderRevenue = filteredProtocols.reduce(
      (sum, item) => sum + (item.holders_revenue_365d ?? 0),
      0
    );
    const tvlAvg = filteredProtocols.reduce((sum, item) => sum + (item.tvl_avg_365d ?? 0), 0);
    const mcapMedian = median(filteredProtocols.map((item) => item.mcap ?? 0));
    return {
      count: filteredProtocols.length,
      revenue,
      holderRevenue,
      tvlAvg: filteredProtocols.length ? tvlAvg / filteredProtocols.length : 0,
      mcapMedian
    };
  }, [filteredProtocols]);

  const corrHighlights = useMemo(() => {
    const rows = correlations ?? [];
    return [...rows]
      .filter((row) => typeof row.point_biserial === "number")
      .sort((a, b) => Math.abs((b.point_biserial ?? 0)) - Math.abs((a.point_biserial ?? 0)))
      .slice(0, 4);
  }, [correlations]);

  const barData = categories.slice(0, 8).map((item) => ({
    label: item.category,
    value: item.revenue_365d
  }));

  const donutData = categories.slice(0, 8).map((item) => ({
    label: item.category,
    value: item.revenue_365d
  }));

  return (
    <div className="dashboard-shell">
      <div className="top-nav">
        <div className="brand">Holder Rights</div>
        <div className="nav-links">
          <a href="/">Overview</a>
          <a href="/catalog">Catalog</a>
          <a href="/correlations">Correlations</a>
          <a href="/methodology">Methodology</a>
        </div>
      </div>

      <section className="hero">
        <div>
          <div className="hero__kicker">Protocol-Universe Whitepaper</div>
          <h1>Revenue rights, valuation premiums, and buyback signals across DeFi.</h1>
          <p>
            This report normalizes DefiLlama protocol data over the last {summary?.window?.days ?? 365} days,
            comparing holder rights against TVL (DBL), volume, market cap, and fee generation.
          </p>
        </div>
        <div className="hero__meta">
          <div>
            Protocol Universe
            <strong>{summary?.protocolCount ?? protocols.length}</strong>
          </div>
          <div>
            Rights Protocols
            <strong>{summary?.rightsCount ?? 0}</strong>
          </div>
          <div>
            Buyback/Burn
            <strong>{summary?.buybackCount ?? 0}</strong>
          </div>
          <div>
            Snapshot
            <strong>{summary?.generatedAt ?? "N/A"}</strong>
          </div>
        </div>
      </section>

      <section className="metric-grid">
        <div className="metric-card">
          <div className="metric-card__label">Universe Revenue (365d)</div>
          <div className="metric-card__value">
            {usdCompact.format(categories.reduce((sum, item) => sum + item.revenue_365d, 0))}
          </div>
        </div>
        <div className="metric-card">
          <div className="metric-card__label">Universe Fees (365d)</div>
          <div className="metric-card__value">
            {usdCompact.format(categories.reduce((sum, item) => sum + item.fees_365d, 0))}
          </div>
        </div>
        <div className="metric-card">
          <div className="metric-card__label">Universe Volume (365d)</div>
          <div className="metric-card__value">
            {usdCompact.format(categories.reduce((sum, item) => sum + item.volume_365d, 0))}
          </div>
        </div>
        <div className="metric-card">
          <div className="metric-card__label">Top Rights Signal</div>
          <div className="metric-card__value">
            {corrHighlights[0]?.label ?? "N/A"}
          </div>
        </div>
      </section>

      <section>
        <div className="section-header">
          <h2>Category Breakdown</h2>
          <span>365d revenue share</span>
        </div>
        <div className="pill-row" style={{ marginTop: 12 }}>
          {categoryNames.map((name) => (
            <button
              key={name}
              className={`pill ${activeCategory === name ? "active" : ""}`}
              onClick={() => setActiveCategory(name)}
            >
              {name}
            </button>
          ))}
        </div>
        <div className="split-grid" style={{ marginTop: 18 }}>
          <BarChart title="Revenue by Category" data={barData} />
          <DonutChart title="Share of Total" data={donutData} />
        </div>
      </section>

      <section className="split-grid">
        <div className="section-card">
          <h3>Category Insights</h3>
          <div className="category-insights">
            <div className="category-insights__item">
              <div className="category-insights__label">{activeCategory}</div>
              <div className="category-insights__meta">
                Protocols: {insights.count} - Revenue: {usdCompact.format(insights.revenue)} - Holder Revenue:{" "}
                {usdCompact.format(insights.holderRevenue)}
              </div>
            </div>
            <div className="category-insights__item">
              <div className="category-insights__label">Average TVL (DBL)</div>
              <div className="category-insights__meta">{usdCompact.format(insights.tvlAvg)}</div>
            </div>
            <div className="category-insights__item">
              <div className="category-insights__label">Median Market Cap</div>
              <div className="category-insights__meta">{usdCompact.format(insights.mcapMedian)}</div>
            </div>
          </div>
        </div>
        <div className="section-card">
          <h3>Correlation Highlights</h3>
          <div className="category-insights">
            {corrHighlights.map((row) => (
              <div key={row.metric} className="category-insights__item">
                <div className="category-insights__label">{row.label}</div>
                <div className="category-insights__meta">
                  Point-biserial: {row.point_biserial !== undefined ? percent.format(row.point_biserial) : "N/A"}
                  {row.spearman !== undefined ? ` - Spearman: ${percent.format(row.spearman ?? 0)}` : ""}
                </div>
              </div>
            ))}
          </div>
          <div className="callout" style={{ marginTop: 12 }}>
            Correlations are calculated on log-scaled standardized metrics to reduce skew.
          </div>
        </div>
      </section>

      <section>
        <div className="section-header">
          <h2>Top Protocols</h2>
          <span>Revenue leaders and holder revenue leaders</span>
        </div>
        <div className="protocol-grid" style={{ marginTop: 16 }}>
          {(summary?.topRevenueProtocols ?? []).slice(0, 4).map((item) => (
            <div key={item.slug} className="protocol-card">
              <div className="protocol-card__title">{item.name}</div>
              <div className="protocol-card__sub">{item.rights_category ?? "N/A"}</div>
              <div className="protocol-card__metrics">
                <div>
                  <span>Revenue (365d)</span>
                  <strong>{usdCompact.format(item.revenue_365d ?? 0)}</strong>
                </div>
              </div>
            </div>
          ))}
          {(summary?.topHolderRevenueProtocols ?? []).slice(0, 4).map((item) => (
            <div key={`holder-${item.slug}`} className="protocol-card">
              <div className="protocol-card__title">{item.name}</div>
              <div className="protocol-card__sub">{item.rights_category ?? "N/A"}</div>
              <div className="protocol-card__metrics">
                <div>
                  <span>Holder Revenue (365d)</span>
                  <strong>{usdCompact.format(item.holders_revenue_365d ?? 0)}</strong>
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
