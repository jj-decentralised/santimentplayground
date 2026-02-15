import type { VercelRequest, VercelResponse } from "@vercel/node";
import { fetchMarketChartRangePrices, fetchSimplePricesByIds } from "./_lib/coingecko";
import { compactToUtcDaily, computePriceMemory, roundToBucket } from "./_lib/priceMemory";

const CACHE_TTL_MS = 10 * 60 * 1000;
const cache = new Map<string, { at: number; payload: any }>();
const DAY_MS = 24 * 60 * 60 * 1000;

function clampBucket(raw: unknown) {
  const n = typeof raw === "string" ? Number(raw) : typeof raw === "number" ? raw : NaN;
  if (!Number.isFinite(n) || n <= 0) return 100;
  if (n < 0.01) return 0.01;
  if (n > 1_000_000) return 1_000_000;
  return n;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const id = String(req.query?.id ?? "bitcoin").trim().toLowerCase();
  const vs = String(req.query?.vs ?? "usd").trim().toLowerCase();
  const bucket = clampBucket(req.query?.bucket);

  if (!/^[a-z0-9-]{2,80}$/.test(id)) {
    res.status(400).json({ error: "Invalid coin id." });
    return;
  }
  if (vs !== "usd") {
    res.status(400).json({ error: 'Only vs="usd" is supported right now.' });
    return;
  }

  const cacheKey = `${id}|${vs}|${bucket}`;
  const cached = cache.get(cacheKey);
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) {
    res.setHeader("Cache-Control", "public, s-maxage=600, stale-while-revalidate=3600");
    res.status(200).json(cached.payload);
    return;
  }

  try {
    const pricesMap = await fetchSimplePricesByIds([id], vs);
    const current = pricesMap[id];
    if (!current) {
      res.status(404).json({ error: "Coin not found (or price unavailable)." });
      return;
    }

    const nowMs = current.lastUpdatedAtMs ?? Date.now();
    const targetBucket = roundToBucket(current.price, bucket);

    const recentFromMs = nowMs - 420 * DAY_MS;
    const recentRaw = await fetchMarketChartRangePrices(id, vs, recentFromMs, nowMs);
    const recentDaily = compactToUtcDaily(recentRaw);

    let computed = computePriceMemory({
      points: recentDaily,
      currentPriceUsd: current.price,
      bucketUsd: bucket,
      nowMs,
    });

    if (computed.status !== "ok") {
      const chunkDays = 420;
      const maxChunks = 40; // ~46 years
      let searchToMs = recentFromMs;
      let foundAtMs: number | null = null;

      for (let chunk = 0; chunk < maxChunks; chunk++) {
        const searchFromMs = searchToMs - chunkDays * DAY_MS;
        const raw = await fetchMarketChartRangePrices(id, vs, searchFromMs, searchToMs);
        const daily = compactToUtcDaily(raw);
        for (let i = daily.length - 1; i >= 0; i--) {
          const price = daily[i]?.[1];
          if (typeof price !== "number") continue;
          if (roundToBucket(price, bucket) === targetBucket) {
            foundAtMs = daily[i]![0];
            break;
          }
        }
        if (foundAtMs != null) break;
        if (daily.length === 0) break;
        searchToMs = searchFromMs;
      }

      if (foundAtMs != null) {
        const sinceRaw = await fetchMarketChartRangePrices(id, vs, foundAtMs - 2 * DAY_MS, nowMs);
        const sinceDaily = compactToUtcDaily(sinceRaw);
        computed = computePriceMemory({
          points: sinceDaily,
          currentPriceUsd: current.price,
          bucketUsd: bucket,
          nowMs,
        });
      }
    }

    const chartPoints = recentDaily.slice(Math.max(0, recentDaily.length - 365));
    const payload = {
      coinId: id,
      vsCurrency: vs,
      asOfMs: nowMs,
      currentPrice: current.price,
      bucket,
      computed,
      chart: chartPoints,
      sampling: "daily_utc_last" as const,
    };

    cache.set(cacheKey, { at: Date.now(), payload });

    res.setHeader("Cache-Control", "public, s-maxage=600, stale-while-revalidate=3600");
    res.status(200).json(payload);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    res.status(500).json({ error: message });
  }
}
