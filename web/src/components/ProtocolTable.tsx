import clsx from "clsx";
import { useMemo, useState } from "react";
import { formatNumber, formatPct, formatUsd } from "../lib/format";
import type { ProtocolRow } from "../lib/types";

type SortKey = "revenue_1y" | "fees_1y" | "marketCap" | "pr" | "takeRate_1y";

type Props = {
  protocols: ProtocolRow[];
  activeCategories: Set<string>;
  onSelectProtocol?: (slug: string) => void;
};

export default function ProtocolTable({ protocols, activeCategories, onSelectProtocol }: Props) {
  const [query, setQuery] = useState("");
  const [sortKey, setSortKey] = useState<SortKey>("revenue_1y");
  const [sortDir, setSortDir] = useState<"desc" | "asc">("desc");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return protocols
      .filter((p) => activeCategories.has(p.category))
      .filter((p) => (q ? p.name.toLowerCase().includes(q) || p.slug.toLowerCase().includes(q) : true));
  }, [protocols, query, activeCategories]);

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
        <input className="input" placeholder="Search protocol…" value={query} onChange={(e) => setQuery(e.target.value)} />
        <div className="row">
          <div className="chipRow">
            {(
              [
                ["revenue_1y", "Revenue"],
                ["marketCap", "Market Cap"],
                ["pr", "P/R"],
                ["takeRate_1y", "Take-rate"],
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
        Showing {sorted.length.toLocaleString()} protocols
      </div>

      <div style={{ overflowX: "auto" }}>
        <table className="table">
          <thead>
            <tr>
              <th>Protocol</th>
              <th>Category</th>
              <th className="num">Revenue (1y)</th>
              <th className="num">Fees (1y)</th>
              <th className="num">Take-rate</th>
              <th className="num">Mkt Cap</th>
              <th className="num">P/R</th>
              <th className="num">P/F</th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((p) => (
              <tr
                key={p.slug}
                onClick={() => onSelectProtocol?.(p.slug)}
                style={{ cursor: onSelectProtocol ? "pointer" : "default" }}
                title="Open protocol profile"
              >
                <td>
                  <div style={{ fontWeight: 900 }}>{p.name}</div>
                  <div className="muted small">{p.slug}</div>
                </td>
                <td>
                  <div style={{ fontWeight: 800 }}>{p.category}</div>
                  {p.defillamaCategory ? <div className="muted small">{p.defillamaCategory}</div> : null}
                </td>
                <td className="num">{formatUsd(p.revenue_1y)}</td>
                <td className="num">{formatUsd(p.fees_1y)}</td>
                <td className="num">{formatPct(p.takeRate_1y)}</td>
                <td className="num">{p.marketCap ? formatUsd(p.marketCap) : "—"}</td>
                <td className="num">{p.pr ? formatNumber(p.pr) : "—"}</td>
                <td className="num">{p.pf ? formatNumber(p.pf) : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
