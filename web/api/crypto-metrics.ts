import type { VercelRequest, VercelResponse } from "@vercel/node";
import { fetchOverviewFees, fetchProtocols } from "./_lib/defillama";
import { buildPayload } from "./_lib/compute";

const CACHE_TTL_MS = 6 * 60 * 60 * 1000;
let cache: { at: number; payload: any } | null = null;

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const force = req.query?.refresh === "1" || req.query?.refresh === 1;

  if (!force && cache && Date.now() - cache.at < CACHE_TTL_MS) {
    res.setHeader("Cache-Control", "public, s-maxage=21600, stale-while-revalidate=86400");
    res.status(200).json(cache.payload);
    return;
  }

  try {
    const [feesRaw, revenueRaw, holdersRaw, protocolsRaw] = await Promise.all([
      fetchOverviewFees({ dataType: "dailyFees", excludeTotalDataChartBreakdown: true }),
      fetchOverviewFees({ dataType: "dailyRevenue", excludeTotalDataChartBreakdown: true }),
      fetchOverviewFees({ dataType: "dailyHoldersRevenue", excludeTotalDataChart: true, excludeTotalDataChartBreakdown: true }),
      fetchProtocols(),
    ]);

    const payload = buildPayload({
      feesRaw,
      revenueRaw,
      holdersRaw,
      protocolsRaw,
      topN: 300,
    });

    cache = { at: Date.now(), payload };

    res.setHeader("Cache-Control", "public, s-maxage=21600, stale-while-revalidate=86400");
    res.status(200).json(payload);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    res.status(500).json({ error: message });
  }
}
