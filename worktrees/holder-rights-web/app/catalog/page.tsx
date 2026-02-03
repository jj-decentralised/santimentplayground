import ProtocolCatalog from "@/components/ProtocolCatalog";
import { loadProtocols } from "@/lib/data";

export default async function CatalogPage() {
  const protocols = await loadProtocols();
  return (
    <main className="page">
      <ProtocolCatalog protocols={protocols} />
    </main>
  );
}
