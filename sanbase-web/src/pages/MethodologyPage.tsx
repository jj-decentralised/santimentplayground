export default function MethodologyPage() {
  return (
    <div className="section">
      <div className="sectionTitleRow">
        <h2 className="sectionTitle">Methodology & References</h2>
      </div>

      <div className="card cardPad">
        <div style={{ display: "grid", gap: 14 }}>
          <div>
            <div style={{ fontFamily: "var(--font-sans)", fontWeight: 900 }}>What this app does</div>
            <div className="muted small" style={{ marginTop: 8 }}>
              This dashboard pulls historical metrics from Santiment Sanbase (SanAPI) and computes transforms (pct change, z-scores), rolling
              correlations, lead/lag cross-correlations, and simple regressions in-browser. Some econometric outputs are precomputed from the repo
              pipeline and shipped as reference tables.
            </div>
          </div>

          <div>
            <div style={{ fontFamily: "var(--font-sans)", fontWeight: 900 }}>Data provenance</div>
            <div className="muted small" style={{ marginTop: 8 }}>
              Each analysis run records the raw metric, interval, aggregation, and time range. “Provenance” also shows metric metadata (docsLink,
              availability windows) when returned by Sanbase.
            </div>
          </div>

          <div>
            <div style={{ fontFamily: "var(--font-sans)", fontWeight: 900 }}>Key references</div>
            <ul className="muted small" style={{ marginTop: 8 }}>
              <li>Granger causality: Granger (1969), “Investigating causal relations by econometric models and cross-spectral methods.”</li>
              <li>Cointegration: Engle & Granger (1987), “Co-integration and error correction: representation, estimation, and testing.”</li>
              <li>VAR: Sims (1980), “Macroeconomics and reality.”</li>
              <li>PCA: Hotelling (1933), “Analysis of a complex of statistical variables into principal components.”</li>
              <li>ARCH/GARCH (future work): Engle (1982), Bollerslev (1986).</li>
              <li>HAC standard errors: Newey & West (1987), “A simple, positive semi-definite, heteroskedasticity and autocorrelation consistent
                covariance matrix.”</li>
              <li>Event studies framing: Fama, Fisher, Jensen, Roll (1969).</li>
            </ul>
          </div>

          <div className="muted small">
            Not investment advice. Data is best-effort from public/paid APIs; missing data and metric definition changes can affect results.
          </div>
        </div>
      </div>
    </div>
  );
}

