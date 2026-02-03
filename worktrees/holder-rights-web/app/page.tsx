import HomeOverview from "@/components/HomeOverview";
import { loadCorrelations, loadProtocols, loadSummary } from "@/lib/data";

export default async function Page() {
  const summary = await loadSummary();
  const correlations = await loadCorrelations();
  const protocols = await loadProtocols();
  return (
    <main className="page">
      <HomeOverview summary={summary} correlations={correlations} protocols={protocols} />
    </main>
  );
}
