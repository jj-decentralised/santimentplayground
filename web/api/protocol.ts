import type { VercelRequest, VercelResponse } from "@vercel/node";
import { fetchMarketCapsByIds } from "./_lib/coingecko";
import { fetchSummaryFees } from "./_lib/defillama";
import { buildProtocolPipelines } from "./_lib/pipelines";
import { parseBreakdownSeries, parseSeries, utcDateKey } from "./_lib/series";

type Point = { date: string; value: number };

const CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const cache = new Map<string, { at: number; payload: any }>();

function deriveSeries(fees: Point[], revenue: Point[], holders: Point[]): any {
  const byDate = new Map<string, { fees: number; revenue: number; holders: number }>();
  for (const p of fees) byDate.set(p.date, { fees: p.value, revenue: 0, holders: 0 });
  for (const p of revenue) byDate.set(p.date, { ...(byDate.get(p.date) ?? { fees: 0, revenue: 0, holders: 0 }), revenue: p.value });
  for (const p of holders) byDate.set(p.date, { ...(byDate.get(p.date) ?? { fees: 0, revenue: 0, holders: 0 }), holders: p.value });

  const dates = [...byDate.keys()].sort();
  const out = {
    fees: [] as Point[],
    revenue: [] as Point[],
    holdersRevenue: [] as Point[],
    supplySidePlusOther: [] as Point[],
    treasury: [] as Point[],
    captureRatio: [] as Point[],
    holdersShare: [] as Point[],
  };

  for (const d of dates) {
    const row = byDate.get(d)!;
    const supply = Math.max(row.fees - row.revenue, 0);
    const treasury = Math.max(row.revenue - row.holders, 0);
    const capture = row.fees > 0 ? row.revenue / row.fees : 0;
    const holdersShare = row.revenue > 0 ? row.holders / row.revenue : 0;
    out.fees.push({ date: d, value: row.fees });
    out.revenue.push({ date: d, value: row.revenue });
    out.holdersRevenue.push({ date: d, value: row.holders });
    out.supplySidePlusOther.push({ date: d, value: supply });
    out.treasury.push({ date: d, value: treasury });
    out.captureRatio.push({ date: d, value: capture });
    out.holdersShare.push({ date: d, value: holdersShare });
  }

  return out;
}

function parseRange(range: unknown): { minDateKey?: string; label: string } {
  const r = typeof range === "string" ? range : "";
  if (r === "all") return { label: "all" };
  const now = new Date();
  const years = r === "1y" ? 1 : 2;
  const start = new Date(Date.UTC(now.getUTCFullYear() - years, now.getUTCMonth(), now.getUTCDate()));
  const key = utcDateKey(start.getTime());
  return { minDateKey: key, label: `${years}y` };
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const slugRaw = req.query?.slug;
  const slug = typeof slugRaw === "string" ? slugRaw.trim() : Array.isArray(slugRaw) ? String(slugRaw[0] ?? "").trim() : "";
  if (!slug) {
    res.status(400).json({ error: "Missing ?slug=" });
    return;
  }

  const range = parseRange(req.query?.range);
  const force = req.query?.refresh === "1" || req.query?.refresh === 1;

  const cacheKey = `${slug}|${range.label}`;
  const cached = cache.get(cacheKey);
  if (!force && cached && Date.now() - cached.at < CACHE_TTL_MS) {
    res.setHeader("Cache-Control", "public, s-maxage=21600, stale-while-revalidate=86400");
    res.status(200).json(cached.payload);
    return;
  }

  try {
    const dataTypes = [
      "dailyFees",
      "dailyUserFees",
      "dailyRevenue",
      "dailyProtocolRevenue",
      "dailyHoldersRevenue",
      "dailySupplySideRevenue",
      "dailyBribesRevenue",
    ];

    const settled = await Promise.allSettled(
      dataTypes.map((dataType) => fetchSummaryFees({ protocol: slug, dataType })),
    );

    const byType: Record<string, any> = {};
    const skipped: string[] = [];
    const warnings: string[] = [];
    for (let i = 0; i < settled.length; i += 1) {
      const dataType = dataTypes[i];
      const r = settled[i];
      if (r.status === "fulfilled") {
        byType[dataType] = r.value;
        continue;
      }
      const msg = r.reason instanceof Error ? r.reason.message : String(r.reason);
      if (msg.includes("(400)") || msg.includes(" 400")) {
        skipped.push(dataType);
        continue;
      }
      warnings.push(`${dataType}: ${msg}`);
    }

    const fees = byType["dailyFees"];
    const revenue = byType["dailyRevenue"];
    const holders = byType["dailyHoldersRevenue"] ?? null;
    if (!fees || !revenue) {
      throw new Error("Missing required series (dailyFees and/or dailyRevenue) for this protocol.");
    }

    const minDateKey = range.minDateKey;
    const seriesByType: Record<string, Point[]> = {};
    for (const [k, v] of Object.entries(byType)) {
      seriesByType[k] = parseSeries(v?.totalDataChart, minDateKey);
    }
    const feesSeries = seriesByType["dailyFees"] ?? [];
    const revSeries = seriesByType["dailyRevenue"] ?? [];
    const holdersSeries = seriesByType["dailyHoldersRevenue"] ?? [];
    const derived = deriveSeries(feesSeries, revSeries, holdersSeries);

    const marketCap = (() => {
      const m = fees?.mcap ?? revenue?.mcap ?? holders?.mcap;
      return typeof m === "number" && Number.isFinite(m) ? m : null;
    })();

    const geckoId = typeof fees?.gecko_id === "string" ? fees.gecko_id : typeof revenue?.gecko_id === "string" ? revenue.gecko_id : null;
    let marketCapFromCg: number | null = null;
    if (process.env.COINGECKO_API_KEY && geckoId) {
      try {
        const caps = await fetchMarketCapsByIds([geckoId], "usd");
        marketCapFromCg = typeof caps[geckoId] === "number" ? caps[geckoId] : null;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        warnings.push(`coingecko: ${msg}`);
      }
    }

    const meta = fees ?? revenue ?? holders ?? Object.values(byType)[0];

    const totalsByType: Record<string, any> = {};
    for (const [k, v] of Object.entries(byType)) {
      totalsByType[k] = {
        "24h": v?.total24h ?? null,
        "7d": v?.total7d ?? null,
        "30d": v?.total30d ?? null,
        "1y": v?.total1y ?? null,
        allTime: v?.totalAllTime ?? null,
      };
    }

    const pipelines = await buildProtocolPipelines({ slug, minDateKey, byType });

    const payload = {
      asOf: new Date().toISOString(),
      slug,
      name: meta?.name ?? slug,
      category: meta?.category ?? null,
      chains: meta?.chains ?? [],
      gecko_id: geckoId,
      url: meta?.url ?? null,
      twitter: meta?.twitter ?? null,
      methodologyURL: meta?.methodologyURL ?? null,
      methodology: meta?.methodology ?? null,
      availableDataTypes: Object.keys(seriesByType).filter((k) => (seriesByType[k]?.length ?? 0) > 0),
      totals: totalsByType,
      marketCap: marketCapFromCg ?? marketCap,
      marketCapSource: marketCapFromCg ? "coingecko" : marketCap ? "defillama" : "none",
      series: {
        ...derived,
        byType: seriesByType,
      },
      pipelines,
      breakdown: {
        fees: parseBreakdownSeries(fees?.totalDataChartBreakdown, minDateKey),
        revenue: parseBreakdownSeries(revenue?.totalDataChartBreakdown, minDateKey),
      },
      notes: [
        "DefiLlama summary endpoint: /summary/fees/{protocol}?dataType=… (daily series).",
        "Derived series: supplySidePlusOther = max(fees - revenue, 0); treasury = max(revenue - holdersRevenue, 0).",
        skipped.length ? `Some dataTypes unavailable for this protocol: ${skipped.join(", ")}.` : null,
        warnings.length ? `Warnings: ${warnings.slice(0, 3).join(" | ")}.` : null,
      ],
    };

    payload.notes = (payload.notes as Array<string | null>).filter((x): x is string => Boolean(x));

    cache.set(cacheKey, { at: Date.now(), payload });
    res.setHeader("Cache-Control", "public, s-maxage=21600, stale-while-revalidate=86400");
    res.status(200).json(payload);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    res.status(500).json({ error: message });
  }
}
