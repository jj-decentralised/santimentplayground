"use client";

import { useMemo, useState } from "react";
import { ProtocolRow } from "@/lib/types";

const usdCompact = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 1,
  notation: "compact"
});

export default function ProtocolCatalog({ protocols }: { protocols: ProtocolRow[] }) {
  const categories = useMemo(() => {
    const values = Array.from(new Set(protocols.map((item) => item.category).filter(Boolean))) as string[];
    values.sort();
    return ["All", ...values];
  }, [protocols]);

  const rightsCategories = useMemo(() => {
    const values = Array.from(
      new Set(protocols.map((item) => item.rights_category).filter(Boolean))
    ) as string[];
    values.sort();
    return ["All", ...values];
  }, [protocols]);

  const [category, setCategory] = useState("All");
  const [rights, setRights] = useState("All");
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    return protocols.filter((item) => {
      if (category !== "All" && item.category !== category) return false;
      if (rights !== "All" && item.rights_category !== rights) return false;
      if (query && !item.name?.toLowerCase().includes(query.toLowerCase())) return false;
      return true;
    });
  }, [protocols, category, rights, query]);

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
          <div className="hero__kicker">Rights Catalog</div>
          <h1>Filterable protocol universe with holder rights categories.</h1>
          <p>Use the controls below to slice by category, rights type, or name.</p>
        </div>
        <div className="hero__meta">
          <div>
            Visible Protocols
            <strong>{filtered.length}</strong>
          </div>
          <div>
            Total Universe
            <strong>{protocols.length}</strong>
          </div>
        </div>
      </section>

      <section className="section-card">
        <div className="pill-row">
          {categories.map((item) => (
            <button
              key={item}
              className={`pill ${category === item ? "active" : ""}`}
              onClick={() => setCategory(item)}
            >
              {item}
            </button>
          ))}
        </div>
        <div className="pill-row" style={{ marginTop: 12 }}>
          {rightsCategories.map((item) => (
            <button
              key={item}
              className={`pill ${rights === item ? "active" : ""}`}
              onClick={() => setRights(item)}
            >
              {item}
            </button>
          ))}
        </div>
        <div style={{ marginTop: 12 }}>
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search by protocol name"
            style={{
              width: "100%",
              padding: "10px 12px",
              borderRadius: 10,
              border: "1px solid var(--line)",
              fontSize: 14
            }}
          />
        </div>
      </section>

      <section className="protocol-grid">
        {filtered.map((item) => (
          <div key={item.slug} className="protocol-card">
            <div className="protocol-card__title">{item.name}</div>
            <div className="protocol-card__sub">{item.category}</div>
            <div style={{ marginTop: 8 }}>
              <span className="tag">{item.rights_category ?? "No Direct Cashflow"}</span>
            </div>
            <div className="protocol-card__metrics">
              <div>
                <span>Revenue (365d)</span>
                <strong>{usdCompact.format(item.revenue_365d ?? 0)}</strong>
              </div>
              <div>
                <span>Holder Revenue</span>
                <strong>{usdCompact.format(item.holders_revenue_365d ?? 0)}</strong>
              </div>
              <div>
                <span>TVL (DBL)</span>
                <strong>{usdCompact.format(item.tvl_avg_365d ?? 0)}</strong>
              </div>
              <div>
                <span>Market Cap</span>
                <strong>{usdCompact.format(item.mcap ?? 0)}</strong>
              </div>
            </div>
            <p className="cell-sub" style={{ marginTop: 10 }}>
              {item.rights_explanation ?? "No holder rights detected."}
            </p>
            <div style={{ marginTop: 10 }}>
              <a href={`/token/${item.slug}`} className="cell-sub">
                View token detail ->
              </a>
            </div>
          </div>
        ))}
      </section>
    </div>
  );
}
