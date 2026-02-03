import { useMemo } from "react";
import type { Insights } from "../lib/types";
import { categoryColor } from "../lib/categories";
import { formatNumber, formatPct, formatUsd } from "../lib/format";
import EChart from "./EChart";

type Props = { insights: Insights };

const CARD_STYLE = { minWidth: 180 };

function leaderText(label: string, leader: { category: string; value: number } | null, format: (v: number) => string) {
  if (!leader) return `${label}: —`;
  return `${label}: ${leader.category} (${format(leader.value)})`;
}

export default function CategoryInsights({ insights }: Props) {
  const prBox = useMemo(() => {
    const categories = insights.distributions.pr.map((d) => d.category);
    const stats = insights.distributions.pr.map((d) => d.stats);
    return {
      grid: { left: 70, right: 18, top: 18, bottom: 40 },
      xAxis: { type: "category", data: categories },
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
          data: stats,
          itemStyle: { color: "rgba(29, 78, 216, 0.18)", borderColor: "#1D4ED8" },
        },
      ],
    };
  }, [insights]);

  const pfBox = useMemo(() => {
    const categories = insights.distributions.pf.map((d) => d.category);
    const stats = insights.distributions.pf.map((d) => d.stats);
    return {
      grid: { left: 70, right: 18, top: 18, bottom: 40 },
      xAxis: { type: "category", data: categories },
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
          data: stats,
          itemStyle: { color: "rgba(15, 118, 110, 0.18)", borderColor: "#0F766E" },
        },
      ],
    };
  }, [insights]);

  const flowMix = useMemo(() => {
    const categories = insights.flowMix.map((d) => d.category);
    const holders = insights.flowMix.map((d) => d.holdersPct);
    const treasury = insights.flowMix.map((d) => d.treasuryPct);
    const supply = insights.flowMix.map((d) => d.supplyPct);
    return {
      grid: { left: 90, right: 20, top: 18, bottom: 40 },
      xAxis: {
        type: "value",
        min: 0,
        max: 1,
        axisLabel: { formatter: (v: number) => formatPct(v) },
      },
      yAxis: { type: "category", data: categories, axisLabel: { fontWeight: 700 } },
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
          data: holders,
          itemStyle: { color: "#6D28D9" },
        },
        {
          type: "bar",
          name: "Treasury",
          stack: "mix",
          data: treasury,
          itemStyle: { color: "#C2410C" },
        },
        {
          type: "bar",
          name: "Supply-side + Others",
          stack: "mix",
          data: supply,
          itemStyle: { color: "#334155" },
        },
      ],
    };
  }, [insights]);

  const takeaways = useMemo(() => {
    const leaders = insights.topLeaders;
    return [
      leaderText("Most revenue", leaders.revenue, formatUsd),
      leaderText("Most tokenholder revenue", leaders.holdersRevenue, formatUsd),
      leaderText("Largest supply-side flow", leaders.supplySidePlusOther, formatUsd),
      leaderText("Highest P/R (weighted)", leaders.prWeighted, formatNumber),
      leaderText("Highest P/F (weighted)", leaders.pfWeighted, formatNumber),
    ];
  }, [insights]);

  return (
    <div className="section">
      <div className="sectionTitleRow">
        <h2 className="sectionTitle">Category Insights</h2>
        <p className="muted small" style={{ margin: 0 }}>
          Flow leaders + valuation premium leaders (1y, revenue-weighted + median).
        </p>
      </div>

      <div className="grid2">
        <div className="card cardPad">
          <div className="kpiLabel">Flow Leaders</div>
          <div className="insightGrid">
            {insights.categoryTotals.slice(0, 6).map((row) => (
              <div key={row.category} className="insightRow" style={CARD_STYLE}>
                <span className="insightDot" style={{ background: categoryColor(row.category) }} />
                <div>
                  <div style={{ fontWeight: 900 }}>{row.category}</div>
                  <div className="muted small">Revenue {formatUsd(row.revenue)}</div>
                </div>
              </div>
            ))}
          </div>
          <ul className="muted small" style={{ margin: "12px 0 0", paddingLeft: 18 }}>
            {takeaways.map((t, i) => (
              <li key={i}>{t}</li>
            ))}
          </ul>
        </div>
        <div className="card cardPad">
          <div className="kpiLabel">Valuation Premium (Weighted + Median)</div>
          <div className="insightGrid">
            {insights.categoryPremiums.map((row) => (
              <div key={row.category} className="insightRow">
                <span className="insightDot" style={{ background: categoryColor(row.category) }} />
                <div>
                  <div style={{ fontWeight: 900 }}>{row.category}</div>
                  <div className="muted small">
                    P/R {formatNumber(row.prWeighted)} · Median {formatNumber(row.prMedian)}
                  </div>
                  <div className="muted small">
                    P/F {formatNumber(row.pfWeighted)} · Median {formatNumber(row.pfMedian)}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="section" style={{ marginTop: 12 }}>
        <div className="card cardPad">
          <div className="kpiLabel">Undervalued Token Screen</div>
          <div className="muted small" style={{ marginTop: 6 }}>
            Composite value signal (low P/R + momentum + take‑rate) for tokens with ≥$5M annual revenue.
          </div>
          {insights.undervaluedTokens.length ? (
            <div className="insightGrid" style={{ marginTop: 12 }}>
              {insights.undervaluedTokens.map((t) => (
                <div key={t.tokenKey} className="insightRow">
                  <span className="insightDot" style={{ background: categoryColor(t.category) }} />
                  <div>
                    <div style={{ fontWeight: 900 }}>
                      {t.tokenName} {t.symbol ? `(${t.symbol.toUpperCase()})` : ""}
                    </div>
                    <div className="muted small">
                      Signal {Number.isFinite(t.score) ? formatNumber(t.score as number) : "—"} · P/R{" "}
                      {t.pr ? formatNumber(t.pr) : "—"} · P/F{" "}
                      {t.pf ? formatNumber(t.pf) : "—"} · Revenue {formatUsd(t.revenue_1y)}
                    </div>
                    <div className="muted small">
                      Momentum {formatNumber(t.growth_annualized)} · Take‑rate {formatPct(t.takeRate_1y)}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="muted small" style={{ marginTop: 10 }}>
              No tokens meet the revenue + valuation filter yet.
            </div>
          )}
        </div>
      </div>

      <div className="grid2" style={{ marginTop: 12 }}>
        <div className="card cardPad" style={{ height: 360 }}>
          <div className="kpiLabel" style={{ marginBottom: 10 }}>
            P/R Distribution by Category
          </div>
          <EChart option={prBox} height={310} />
        </div>
        <div className="card cardPad" style={{ height: 360 }}>
          <div className="kpiLabel" style={{ marginBottom: 10 }}>
            P/F Distribution by Category
          </div>
          <EChart option={pfBox} height={310} />
        </div>
      </div>

      <div className="section" style={{ marginTop: 14 }}>
        <div className="card cardPad" style={{ height: 380 }}>
          <div className="kpiLabel" style={{ marginBottom: 10 }}>
            Flow Mix by Category (100% of Fees)
          </div>
          <EChart option={flowMix} height={330} />
        </div>
      </div>
    </div>
  );
}
