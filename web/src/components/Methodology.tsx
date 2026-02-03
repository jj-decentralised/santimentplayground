export default function Methodology({ notes }: { notes: string[] }) {
  return (
    <div className="card cardPad">
      <div style={{ display: "grid", gap: 10 }}>
        <div>
          <div style={{ fontWeight: 900 }}>What “revenue flow” means</div>
          <div className="muted small" style={{ marginTop: 6 }}>
            We treat user fees as the top-of-funnel. A portion is captured as protocol revenue (treasury / tokenholder flows),
            and the remainder is grouped as “supply-side + others” (LP rewards, validators, external pass-throughs, etc.).
          </div>
        </div>
        <div>
          <div style={{ fontWeight: 900 }}>Valuation scatter</div>
          <div className="muted small" style={{ marginTop: 6 }}>
            Market cap uses DefiLlama’s protocol market cap field when present. Multiples are simple ratios: P/R and P/F using
            rolling 1y totals (category premiums use denominator‑weighted averages + medians).
          </div>
        </div>
        <div>
          <div style={{ fontWeight: 900 }}>Token grouping</div>
          <div className="muted small" style={{ marginTop: 6 }}>
            Tokens aggregate multiple products (spot, perps, aggregators) using overrides first, then DefiLlama gecko_id, symbols, and
            normalized protocol names.
          </div>
        </div>
        <div>
          <div style={{ fontWeight: 900 }}>Value signal</div>
          <div className="muted small" style={{ marginTop: 6 }}>
            Heuristic score that rewards low P/R and high momentum + take‑rate. Used for ranking screens only; not investment advice.
          </div>
        </div>
        <div>
          <div style={{ fontWeight: 900 }}>Notes</div>
          <ul className="muted small" style={{ marginTop: 6 }}>
            {(notes ?? []).map((n, i) => (
              <li key={i}>{n}</li>
            ))}
          </ul>
        </div>
        <div className="muted small">
          Not investment advice. Data is best-effort from public APIs; categories are heuristic.
        </div>
      </div>
    </div>
  );
}
