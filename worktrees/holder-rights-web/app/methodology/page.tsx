export default function MethodologyPage() {
  return (
    <main className="page">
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
          <div className="hero__kicker">Methodology</div>
          <h1>Standardized, protocol-universe analysis.</h1>
          <p>
            This study uses DefiLlama's protocol universe and aligns all metrics to a common daily timebase.
            Metrics are log-scaled and z-scored for comparability while raw USD values are preserved for
            reporting.
          </p>
        </div>
      </section>

      <section className="section-card">
        <h3>Key Definitions</h3>
        <ul className="token-events">
          <li>Universe: All protocols returned by DefiLlama's `/api/protocols` endpoint.</li>
          <li>DBL: TVL (DefiLlama), averaged over the 365-day window.</li>
          <li>Net revenue: Sum of `dailyRevenue` over 365 days.</li>
          <li>Holder rights: `dailyHoldersRevenue` &gt; 0 and/or burn events in emissions data.</li>
        </ul>
      </section>

      <section className="section-card">
        <h3>Standardization</h3>
        <ul className="token-events">
          <li>All daily series are forward-filled to a complete 365-day grid.</li>
          <li>Each metric is transformed via log(1 + x) then z-scored for correlations.</li>
          <li>Correlations are computed using point-biserial and Spearman statistics.</li>
        </ul>
      </section>

      <section className="section-card">
        <h3>Limitations</h3>
        <ul className="token-events">
          <li>Holder rights are inferred strictly from DefiLlama revenue and emission data.</li>
          <li>Not all protocols expose volume series; these are excluded from volume correlations.</li>
          <li>Market cap coverage depends on DefiLlama and CoinGecko metadata availability.</li>
        </ul>
      </section>

      <section className="section-card">
        <h3>Further Research Enhancements</h3>
        <ul className="token-events">
          <li>Incorporate governance and staking utility from protocol documentation.</li>
          <li>Run event studies around burn dates to estimate causal price effects.</li>
          <li>Control for protocol age, category, and chain exposure in regressions.</li>
          <li>Extend to multi-year windows and regime-specific comparisons.</li>
        </ul>
      </section>
    </main>
  );
}
