import clsx from "clsx";
import { useMemo, useState } from "react";
import type { TokenRow } from "../lib/types";
import { formatNumber, formatPct, formatUsd } from "../lib/format";

type SortKey = "revenue_1y" | "marketCap" | "pr" | "pf" | "takeRate_1y" | "growth_annualized" | "undervalueScore";

type Props = {
  tokens: TokenRow[];
  activeCategories: Set<string>;
};

export default function TokenTable({ tokens, activeCategories }: Props) {
  const [query, setQuery] = useState("");
  const [sortKey, setSortKey] = useState<SortKey>("revenue_1y");
  const [sortDir, setSortDir] = useState<"desc" | "asc">("desc");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return tokens
      .filter((t) => activeCategories.has(t.category))
      .filter((t) => (q ? t.tokenName.toLowerCase().includes(q) || (t.symbol ?? "").toLowerCase().includes(q) : true));
  }, [tokens, query, activeCategories]);

  const sorted = useMemo(() => {
    const dir = sortDir === "desc" ? -1 : 1;
    return [...filtered].sort((a, b) => {
      const av = (a as any)[sortKey] ?? 0;
      const bv = (b as any)[sortKey] ?? 0;
      return av > bv ? dir : av < bv ? -dir : 0;
    });
  }, [filtered, sortKey, sortDir]);

  return (
    <div className="card cardPad">
      <div className="row" style={{ justifyContent: "space-between", marginBottom: 12 }}>
        <input className="input" placeholder="Search token…" value={query} onChange={(e) => setQuery(e.target.value)} />
        <div className="row">
          <div className="chipRow">
            {(
              [
                ["revenue_1y", "Revenue"],
                ["marketCap", "Market Cap"],
                ["pr", "P/R"],
                ["pf", "P/F"],
                ["takeRate_1y", "Take-rate"],
                ["growth_annualized", "Momentum"],
                ["undervalueScore", "Value Signal"],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                className={clsx("chip", sortKey === k && "chipActive")}
                onClick={() => setSortKey(k)}
                title="Sort"
              >
                {label}
              </button>
            ))}
          </div>
          <button className="button" onClick={() => setSortDir((d) => (d === "desc" ? "asc" : "desc"))}>
            {sortDir === "desc" ? "↓" : "↑"}
          </button>
        </div>
      </div>

      <div className="muted small" style={{ marginBottom: 10 }}>
        Showing {sorted.length.toLocaleString()} tokens
      </div>

      <div style={{ overflowX: "auto" }}>
        <table className="table">
          <thead>
            <tr>
              <th>Token</th>
              <th>Products</th>
              <th>Category</th>
              <th className="num">Revenue (1y)</th>
              <th className="num">Fees (1y)</th>
              <th className="num">Take-rate</th>
              <th className="num">Mkt Cap</th>
              <th className="num">P/R</th>
              <th className="num">P/F</th>
              <th className="num">Momentum</th>
              <th className="num">Value Signal</th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((t) => (
              <tr key={t.tokenKey}>
                <td>
                  <div style={{ fontWeight: 900 }}>{t.tokenName}</div>
                  <div className="muted small">
                    {t.symbol ? t.symbol.toUpperCase() : t.tokenKey}
                  </div>
                </td>
                <td>
                  <div className="muted small">
                    {t.protocols.slice(0, 3).map((p) => p.name).join(", ")}
                    {t.protocols.length > 3 ? ` +${t.protocols.length - 3} more` : ""}
                  </div>
                </td>
                <td>
                  <div style={{ fontWeight: 800 }}>{t.category}</div>
                  {t.categories.length > 1 ? <div className="muted small">{t.categories.slice(1, 3).join(" · ")}</div> : null}
                </td>
                <td className="num">{formatUsd(t.revenue_1y)}</td>
                <td className="num">{formatUsd(t.fees_1y)}</td>
                <td className="num">{formatPct(t.takeRate_1y)}</td>
                <td className="num">{t.marketCap ? formatUsd(t.marketCap) : "—"}</td>
                <td className="num">{t.pr ? formatNumber(t.pr) : "—"}</td>
                <td className="num">{t.pf ? formatNumber(t.pf) : "—"}</td>
                <td className="num">
                  {Number.isFinite(t.growth_annualized) ? formatNumber(t.growth_annualized) : "—"}
                </td>
                <td className="num">
                  {Number.isFinite(t.undervalueScore) ? formatNumber(t.undervalueScore as number) : "—"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
