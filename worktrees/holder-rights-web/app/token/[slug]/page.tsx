import TokenDetail from "@/components/TokenDetail";
import { loadBurnEvents, loadPriceSeries, loadProtocols } from "@/lib/data";
import { notFound } from "next/navigation";

type PageProps = {
  params: { slug: string };
};

export default async function TokenPage({ params }: PageProps) {
  const protocols = await loadProtocols();
  const protocol = protocols.find((item) => item.slug === params.slug);
  if (!protocol) {
    return notFound();
  }

  const burnData = await loadBurnEvents(params.slug);
  const events = burnData?.events ?? [];
  const geckoId = protocol.gecko_id as string | undefined;
  const priceData = geckoId ? await loadPriceSeries(geckoId) : null;
  const priceSeries = priceData?.prices ?? [];

  return (
    <main className="page">
      <TokenDetail protocol={protocol} priceSeries={priceSeries} events={events} />
    </main>
  );
}
