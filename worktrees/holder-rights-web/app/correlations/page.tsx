import CorrelationTable from "@/components/CorrelationTable";
import { loadCorrelations } from "@/lib/data";

export default async function CorrelationsPage() {
  const correlations = await loadCorrelations();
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
          <div className="hero__kicker">Correlation Matrix</div>
          <h1>Do holder rights correlate with valuation, volume, and fees?</h1>
          <p>Point-biserial and Spearman correlations are computed on log-scaled standardized metrics.</p>
        </div>
        <div className="hero__meta">
          <div>
            Metrics Tested
            <strong>{correlations?.length ?? 0}</strong>
          </div>
          <div>
            Window
            <strong>365 days</strong>
          </div>
        </div>
      </section>

      <CorrelationTable rows={correlations ?? []} />
    </main>
  );
}
