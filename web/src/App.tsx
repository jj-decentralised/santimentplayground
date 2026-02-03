import clsx from "clsx";
import { useMemo, useState } from "react";
import CategoryBreakdown from "./components/CategoryBreakdown";
import CategoryInsights from "./components/CategoryInsights";
import Hero from "./components/Hero";
import Kpis from "./components/Kpis";
import Methodology from "./components/Methodology";
import ProtocolTable from "./components/ProtocolTable";
import ProtocolProfileDrawer from "./components/ProtocolProfileDrawer";
import SankeyByCategory from "./components/SankeyByCategory";
import SankeyGlobal from "./components/SankeyGlobal";
import ScatterMcapVsRevenue from "./components/ScatterMcapVsRevenue";
import ScatterRevenueVsHoldersShare from "./components/ScatterRevenueVsHoldersShare";
import ScatterRevenueVsTakeRate from "./components/ScatterRevenueVsTakeRate";
import ScatterTakeRateVsPR from "./components/ScatterTakeRateVsPR";
import ScatterTokenMcapVsRevenue from "./components/ScatterTokenMcapVsRevenue";
import ScatterTokenPRGrowth from "./components/ScatterTokenPRGrowth";
import TopNav from "./components/TopNav";
import TokenTable from "./components/TokenTable";
import Trend from "./components/Trend";
import { CATEGORY_ORDER } from "./lib/categories";
import { useCryptoMetrics } from "./lib/useCryptoMetrics";
import type { WindowKey } from "./lib/types";

const WINDOW_OPTIONS: Array<{ key: WindowKey; label: string }> = [
  { key: "24h", label: "24h" },
  { key: "7d", label: "7d" },
  { key: "30d", label: "30d" },
  { key: "1y", label: "1y" },
  { key: "allTime", label: "All" },
];

export default function App() {
  const api = useCryptoMetrics();
  const [windowKey, setWindowKey] = useState<WindowKey>("1y");
  const [metric, setMetric] = useState<"revenue" | "fees">("revenue");
  const [activeCategories, setActiveCategories] = useState<Set<string>>(new Set(CATEGORY_ORDER));
  const [selectedProtocol, setSelectedProtocol] = useState<string | null>(null);
  const [tableMode, setTableMode] = useState<"tokens" | "protocols">("tokens");

  const categories = useMemo(() => {
    if (api.status !== "ready") return CATEGORY_ORDER as unknown as string[];
    return api.data.windows[windowKey].byCategory.map((c) => c.category);
  }, [api.status, api.status === "ready" ? api.data : null, windowKey]);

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

  return (
    <div className="container">
      <TopNav />
      <Hero
        status={api.status}
        asOf={api.status === "ready" ? api.data.asOf : null}
        onRefresh={() => api.refresh(true)}
      />

      {api.status === "loading" && <p className="muted">Loading live data…</p>}
      {api.status === "error" && (
        <div className={clsx("card", "cardPad")}>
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
              <h2 className="sectionTitle">Core Metrics</h2>
              <div className="controls">
                <div className="chipRow" role="tablist" aria-label="Window selector">
                  {WINDOW_OPTIONS.map((w) => (
                    <button
                      key={w.key}
                      className={clsx("chip", windowKey === w.key && "chipActive")}
                      onClick={() => setWindowKey(w.key)}
                    >
                      {w.label}
                    </button>
                  ))}
                </div>
                <div className="chipRow" role="tablist" aria-label="Metric selector">
                  <button
                    className={clsx("chip", metric === "revenue" && "chipActive")}
                    onClick={() => setMetric("revenue")}
                  >
                    Revenue
                  </button>
                  <button className={clsx("chip", metric === "fees" && "chipActive")} onClick={() => setMetric("fees")}>
                    Fees
                  </button>
                </div>
              </div>
            </div>
            <Kpis windowKey={windowKey} data={api.data} />
          </div>

          <div className="section">
            <div className="sectionTitleRow">
              <h2 className="sectionTitle">Category Breakdown</h2>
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
            <CategoryBreakdown
              metric={metric}
              byCategory={api.data.windows[windowKey].byCategory}
              activeCategories={activeCategories}
            />
          </div>

          <CategoryInsights insights={api.data.insights} />

          <div className="section">
            <div className="sectionTitleRow">
              <h2 className="sectionTitle">Revenue Flow (Sankey)</h2>
              <p className="muted small" style={{ margin: 0 }}>
                User fees → captured revenue vs not captured; captured revenue → tokenholders vs treasury.
              </p>
            </div>
            <div className="grid2">
              <SankeyGlobal graph={api.data.flow[windowKey].global} />
              <SankeyByCategory graph={api.data.flow[windowKey].byCategory} activeCategories={activeCategories} />
            </div>
          </div>

          <div className="section">
            <div className="sectionTitleRow">
              <h2 className="sectionTitle">Valuation vs Revenue</h2>
              <p className="muted small" style={{ margin: 0 }}>
                Market cap (DefiLlama metadata when available) vs rolling 1y revenue (log–log) + multiples guides.
              </p>
            </div>
            <div className="grid2">
              <ScatterMcapVsRevenue points={api.data.scatter.points} activeCategories={activeCategories} />
              <ScatterTakeRateVsPR points={api.data.scatter.points} activeCategories={activeCategories} />
            </div>
          </div>

          <div className="section">
            <div className="sectionTitleRow">
              <h2 className="sectionTitle">Revenue Drivers</h2>
              <p className="muted small" style={{ margin: 0 }}>
                Capture efficiency and tokenholder share vs scale (protocol‑level, 1y).
              </p>
            </div>
            <div className="grid2">
              <ScatterRevenueVsTakeRate points={api.data.scatter.points} activeCategories={activeCategories} />
              <ScatterRevenueVsHoldersShare points={api.data.scatter.points} activeCategories={activeCategories} />
            </div>
          </div>

          <div className="section">
            <div className="sectionTitleRow">
              <h2 className="sectionTitle">Token Valuation Signals</h2>
              <p className="muted small" style={{ margin: 0 }}>
                Token‑level valuation vs revenue momentum (aggregated across products).
              </p>
            </div>
            <div className="grid2">
              <ScatterTokenMcapVsRevenue tokens={api.data.tokens} activeCategories={activeCategories} />
              <ScatterTokenPRGrowth tokens={api.data.tokens} activeCategories={activeCategories} />
            </div>
          </div>

          <div className="section">
            <div className="sectionTitleRow">
              <h2 className="sectionTitle">Top Tokens & Protocols (1y)</h2>
              <p className="muted small" style={{ margin: 0 }}>
                Sorted by annual revenue. Tokens aggregate related products (e.g., spot/perp/aggregator). Click a protocol row to open a profile.
              </p>
            </div>
            <div className="controls" style={{ marginBottom: 10 }}>
              <div className="chipRow">
                <button className={clsx("chip", tableMode === "tokens" && "chipActive")} onClick={() => setTableMode("tokens")}>
                  Tokens
                </button>
                <button className={clsx("chip", tableMode === "protocols" && "chipActive")} onClick={() => setTableMode("protocols")}>
                  Protocols
                </button>
              </div>
            </div>
            {tableMode === "tokens" ? (
              <TokenTable tokens={api.data.tokens} activeCategories={activeCategories} />
            ) : (
              <ProtocolTable
                protocols={api.data.protocols}
                activeCategories={activeCategories}
                onSelectProtocol={(slug) => setSelectedProtocol(slug)}
              />
            )}
          </div>

          <div className="section">
            <div className="sectionTitleRow">
              <h2 className="sectionTitle">Trend</h2>
              <p className="muted small" style={{ margin: 0 }}>
                Monthly totals (last 12 months), when available from DefiLlama overview charts.
              </p>
            </div>
            <Trend data={api.data.trend} />
          </div>

          <div className="section">
            <div className="sectionTitleRow">
              <h2 className="sectionTitle">Methodology</h2>
              <p className="muted small" style={{ margin: 0 }}>
                Public-source, informational only.
              </p>
            </div>
            <Methodology notes={api.data.notes} />
          </div>

          {selectedProtocol ? (
            <ProtocolProfileDrawer slug={selectedProtocol} onClose={() => setSelectedProtocol(null)} />
          ) : null}
        </>
      )}
    </div>
  );
}
