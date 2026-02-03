import { classify, type Category } from "./classify";
import { CATEGORY_OVERRIDES, TOKEN_OVERRIDES } from "./overrides";

export type WindowKey = "24h" | "7d" | "30d" | "1y" | "allTime";

export type SankeyGraph = {
  nodes: Array<{ id: string }>;
  links: Array<{ source: string; target: string; value: number }>;
};

export type CategoryRow = {
  category: string;
  fees: number;
  revenue: number;
  holdersRevenue: number;
  supplySidePlusOther: number;
  treasury: number;
  takeRate: number;
  holdersShare: number;
  shareRevenue: number;
  shareFees: number;
};

export type ProtocolRow = {
  slug: string;
  name: string;
  defillamaCategory?: string | null;
  category: string;
  chains?: string[];
  revenue_1y: number;
  fees_1y: number;
  holdersRevenue_1y: number;
  takeRate_1y: number;
  marketCap?: number | null;
  pr?: number | null;
  pf?: number | null;
};

export type TokenRow = {
  tokenKey: string;
  tokenName: string;
  symbol?: string | null;
  geckoId?: string | null;
  category: string;
  categories: string[];
  protocols: Array<{ slug: string; name: string }>;
  revenue_1y: number;
  fees_1y: number;
  holdersRevenue_1y: number;
  treasury_1y: number;
  supplySidePlusOther_1y: number;
  takeRate_1y: number;
  marketCap?: number | null;
  pr?: number | null;
  pf?: number | null;
  revenue_30d: number;
  revenue_30d_annualized: number;
  growth_annualized: number;
  undervalueScore?: number | null;
};

export type ScatterPoint = {
  slug: string;
  name: string;
  category: string;
  revenue_1y: number;
  fees_1y: number;
  takeRate_1y: number;
  holdersRevenue_1y: number;
  holdersShare_1y: number;
  supplyShare_1y: number;
  marketCap?: number | null;
  pr?: number | null;
  pf?: number | null;
};

export type CategoryTotals = {
  category: string;
  fees: number;
  revenue: number;
  holdersRevenue: number;
  supplySidePlusOther: number;
  treasury: number;
};

export type CategoryPremiums = {
  category: string;
  prWeighted: number;
  prMedian: number;
  pfWeighted: number;
  pfMedian: number;
};

export type FlowMixRow = {
  category: string;
  capturePct: number;
  holdersPct: number;
  treasuryPct: number;
  supplyPct: number;
};

export type DistributionRow = {
  category: string;
  stats: [number, number, number, number, number];
};

export type Insights = {
  categoryTotals: CategoryTotals[];
  categoryPremiums: CategoryPremiums[];
  flowMix: FlowMixRow[];
  topLeaders: {
    revenue: { category: string; value: number } | null;
    holdersRevenue: { category: string; value: number } | null;
    supplySidePlusOther: { category: string; value: number } | null;
    prWeighted: { category: string; value: number } | null;
    prMedian: { category: string; value: number } | null;
    pfWeighted: { category: string; value: number } | null;
    pfMedian: { category: string; value: number } | null;
  };
  distributions: {
    pr: DistributionRow[];
    pf: DistributionRow[];
  };
  undervaluedTokens: Array<{
    tokenKey: string;
    tokenName: string;
    symbol: string | null;
    category: string;
    pr: number | null;
    pf: number | null;
    revenue_1y: number;
    growth_annualized: number;
    takeRate_1y: number;
    score: number | null;
  }>;
};

export type CryptoMetricsPayload = {
  asOf: string;
  windows: Record<WindowKey, { totals: any; byCategory: CategoryRow[] }>;
  flow: Record<WindowKey, { global: SankeyGraph; byCategory: SankeyGraph }>;
  protocols: ProtocolRow[];
  tokens: TokenRow[];
  scatter: { points: ScatterPoint[]; coverage: Record<string, number> };
  trend: Array<{ month: string; fees: number; revenue: number }>;
  notes: string[];
  insights: Insights;
};

type RawProtocolMeta = {
  slug?: string;
  name?: string;
  category?: string;
  chains?: string[];
  gecko_id?: string | null;
  symbol?: string | null;
  mcap?: number | null;
};

export type ProtocolMeta = {
  slug: string;
  name: string;
  defillamaCategory?: string | null;
  chains?: string[];
  geckoId?: string | null;
  symbol?: string | null;
  mcap?: number | null;
};

type WindowValues = Record<WindowKey, number>;

function asNumber(value: any): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() && Number.isFinite(Number(value))) return Number(value);
  return null;
}

function slugifyName(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/['"]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function normalizeTokenName(name: string): string {
  return name
    .toLowerCase()
    .replace(/\b(v[0-9]+|version\s*\d+)\b/g, " ")
    .replace(/\b(perps?|perpetuals?|spot|aggregator|exchange|dex|amm|pool|vault|staking|lending)\b/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

function mapDefillamaCategory(raw?: string | null): Category | null {
  if (!raw) return null;
  const c = raw.toLowerCase();
  if (c.includes("stable") || c.includes("rwa") || c.includes("cdp")) return "Stablecoin/RWA";
  if (c.includes("layer 1") || c.includes("layer 2") || c.includes("l1") || c.includes("l2") || c.includes("rollup") || c.includes("chain")) {
    return "L1/L2";
  }
  if (c.includes("dex") || c.includes("swap") || c.includes("amm") || c.includes("aggregator")) return "DEX";
  if (c.includes("deriv") || c.includes("perp") || c.includes("options") || c.includes("futures")) return "Derivatives";
  if (c.includes("lend") || c.includes("borrow") || c.includes("credit") || c.includes("money market")) return "Lending";
  if (c.includes("staking") || c.includes("restaking") || c.includes("lst")) return "Staking/LST";
  if (c.includes("bridge") || c.includes("oracle") || c.includes("infra") || c.includes("interoperability")) return "Infra";
  if (c.includes("nft") || c.includes("gaming") || c.includes("game")) return "NFT/Gaming";
  return null;
}

function resolveCategory(meta: ProtocolMeta | undefined, slug: string): Category {
  const override = CATEGORY_OVERRIDES[slug];
  if (override) return override;
  const fromDefi = mapDefillamaCategory(meta?.defillamaCategory ?? null);
  if (fromDefi) return fromDefi;
  return classify(slug);
}

export function buildMetaBySlug(protocolsPayload: any): Map<string, ProtocolMeta> {
  const list: RawProtocolMeta[] = Array.isArray(protocolsPayload)
    ? protocolsPayload
    : Array.isArray(protocolsPayload?.protocols)
      ? protocolsPayload.protocols
      : Object.values(protocolsPayload ?? {}).find((v) => Array.isArray(v)) ?? [];

  const map = new Map<string, ProtocolMeta>();
  for (const raw of list) {
    const slug = typeof raw?.slug === "string" ? raw.slug : null;
    const name = typeof raw?.name === "string" ? raw.name : null;
    if (!slug || !name) continue;
    map.set(slug, {
      slug,
      name,
      defillamaCategory: typeof raw?.category === "string" ? raw.category : null,
      chains: Array.isArray(raw?.chains) ? (raw.chains as any[]).filter((c) => typeof c === "string") : undefined,
      geckoId: typeof raw?.gecko_id === "string" ? raw.gecko_id : null,
      symbol: typeof raw?.symbol === "string" ? raw.symbol : null,
      mcap: typeof raw?.mcap === "number" && Number.isFinite(raw.mcap) ? raw.mcap : null,
    });
  }
  return map;
}

function extractProtocolsArray(payload: any): any[] {
  if (Array.isArray(payload?.protocols)) return payload.protocols;
  if (Array.isArray(payload)) return payload;
  if (payload && typeof payload === "object") {
    for (const v of Object.values(payload)) {
      if (Array.isArray(v)) return v;
    }
  }
  return [];
}

function extractSlug(proto: any): string | null {
  if (typeof proto?.slug === "string") return proto.slug;
  if (typeof proto?.module === "string") return proto.module;
  if (typeof proto?.id === "string") return proto.id;
  if (typeof proto?.defillamaId === "string") return proto.defillamaId;
  if (typeof proto?.name === "string") return slugifyName(proto.name);
  return null;
}

function extractName(proto: any): string | null {
  if (typeof proto?.displayName === "string") return proto.displayName;
  if (typeof proto?.name === "string") return proto.name;
  return null;
}

const WINDOW_CANDIDATES: Record<WindowKey, string[]> = {
  "24h": ["total24h", "fees24h", "revenue24h", "holdersRevenue24h", "totalFees24h", "totalRevenue24h"],
  "7d": ["total7d", "fees7d", "revenue7d", "holdersRevenue7d", "totalFees7d", "totalRevenue7d"],
  "30d": ["total30d", "fees30d", "revenue30d", "holdersRevenue30d", "totalFees30d", "totalRevenue30d"],
  "1y": ["total1y", "total365d", "fees1y", "revenue1y", "holdersRevenue1y"],
  allTime: ["totalAllTime", "totalAlltime", "total", "allTime"],
};

export function parseMetricBySlug(payload: any): Map<string, { name: string; windows: WindowValues }> {
  const protos = extractProtocolsArray(payload);
  const out = new Map<string, { name: string; windows: WindowValues }>();
  for (const p of protos) {
    const slug = extractSlug(p);
    const name = extractName(p);
    if (!slug || !name) continue;
    const windows: WindowValues = { "24h": 0, "7d": 0, "30d": 0, "1y": 0, allTime: 0 };
    for (const w of Object.keys(WINDOW_CANDIDATES) as WindowKey[]) {
      const keys = WINDOW_CANDIDATES[w];
      let value: number | null = null;
      for (const k of keys) {
        value = asNumber((p as any)[k]);
        if (value !== null) break;
      }
      windows[w] = value ?? 0;
    }
    out.set(slug, { name, windows });
  }
  return out;
}

function sortByWindowDesc(metric: Map<string, { windows: WindowValues }>, window: WindowKey): string[] {
  const entries = [...metric.entries()];
  entries.sort((a, b) => (b[1].windows[window] ?? 0) - (a[1].windows[window] ?? 0));
  return entries.map(([slug]) => slug);
}

function buildMonthlyTrend(series: any, monthsBack = 12): Map<string, number> {
  const out = new Map<string, number>();
  if (!Array.isArray(series)) return out;
  for (const entry of series) {
    if (!Array.isArray(entry) || entry.length < 2) continue;
    const tsRaw = entry[0];
    const valRaw = entry[1];
    const ts = typeof tsRaw === "number" ? tsRaw : typeof tsRaw === "string" ? Number(tsRaw) : NaN;
    const value = typeof valRaw === "number" ? valRaw : typeof valRaw === "string" ? Number(valRaw) : NaN;
    if (!Number.isFinite(ts) || !Number.isFinite(value)) continue;
    const ms = ts > 1e12 ? ts : ts * 1000;
    const d = new Date(ms);
    const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
    out.set(key, (out.get(key) ?? 0) + value);
  }

  const keys = [...out.keys()].sort();
  const keep = new Set(keys.slice(Math.max(0, keys.length - monthsBack)));
  for (const k of keys) {
    if (!keep.has(k)) out.delete(k);
  }
  return out;
}

function mergeTrend(feesMonthly: Map<string, number>, revMonthly: Map<string, number>): Array<{ month: string; fees: number; revenue: number }> {
  const months = [...new Set([...feesMonthly.keys(), ...revMonthly.keys()])].sort();
  return months.map((m) => ({
    month: m,
    fees: feesMonthly.get(m) ?? 0,
    revenue: revMonthly.get(m) ?? 0,
  }));
}

function sankeyGlobal(totals: {
  fees: number;
  revenue: number;
  holdersRevenue: number;
  supplySidePlusOther: number;
  treasury: number;
}): SankeyGraph {
  const nodes = ["User Fees", "Protocol Revenue", "Supply-side + Others", "Tokenholders", "Treasury"].map((id) => ({ id }));
  const links = [
    { source: "User Fees", target: "Protocol Revenue", value: totals.revenue },
    { source: "User Fees", target: "Supply-side + Others", value: totals.supplySidePlusOther },
    { source: "Protocol Revenue", target: "Tokenholders", value: totals.holdersRevenue },
    { source: "Protocol Revenue", target: "Treasury", value: totals.treasury },
  ].filter((l) => Number.isFinite(l.value) && l.value > 0);
  return { nodes, links };
}

function sankeyByCategory(rows: Array<{ category: string; holdersRevenue: number; treasury: number; supplySidePlusOther: number }>): SankeyGraph {
  const sinks = ["Tokenholders", "Treasury", "Supply-side + Others"];
  const nodes = [...rows.map((r) => r.category), ...sinks].map((id) => ({ id }));
  const links: SankeyGraph["links"] = [];
  for (const r of rows) {
    if (r.holdersRevenue > 0) links.push({ source: r.category, target: "Tokenholders", value: r.holdersRevenue });
    if (r.treasury > 0) links.push({ source: r.category, target: "Treasury", value: r.treasury });
    if (r.supplySidePlusOther > 0) links.push({ source: r.category, target: "Supply-side + Others", value: r.supplySidePlusOther });
  }
  return { nodes, links };
}

function safeDiv(num: number, den: number): number {
  if (!Number.isFinite(num) || !Number.isFinite(den) || den <= 0) return 0;
  return num / den;
}

function median(values: number[]): number {
  if (!values.length) return 0;
  const arr = [...values].sort((a, b) => a - b);
  const mid = Math.floor(arr.length / 2);
  return arr.length % 2 === 0 ? (arr[mid - 1] + arr[mid]) / 2 : arr[mid];
}

function quantile(values: number[], q: number): number {
  if (!values.length) return 0;
  const arr = [...values].sort((a, b) => a - b);
  const pos = (arr.length - 1) * q;
  const base = Math.floor(pos);
  const rest = pos - base;
  if (arr[base + 1] !== undefined) return arr[base] + rest * (arr[base + 1] - arr[base]);
  return arr[base];
}

function weightedAverage(values: number[], weights: number[]): number {
  let num = 0;
  let den = 0;
  for (let i = 0; i < values.length; i += 1) {
    const v = values[i];
    const w = weights[i] ?? 0;
    if (!Number.isFinite(v) || !Number.isFinite(w) || w <= 0) continue;
    num += v * w;
    den += w;
  }
  return den > 0 ? num / den : 0;
}

export function buildPayload(params: {
  feesRaw: any;
  revenueRaw: any;
  holdersRaw: any;
  protocolsRaw: any;
  topN?: number;
}): CryptoMetricsPayload {
  const nowIso = new Date().toISOString();
  const metaBySlug = buildMetaBySlug(params.protocolsRaw);

  const feesBySlug = parseMetricBySlug(params.feesRaw);
  const revBySlug = parseMetricBySlug(params.revenueRaw);
  const holdersBySlug = parseMetricBySlug(params.holdersRaw);

  const universe = new Set<string>([...feesBySlug.keys(), ...revBySlug.keys(), ...holdersBySlug.keys()]);

  const notes: string[] = [];
  notes.push("DefiLlama: overview/fees (dailyFees, dailyRevenue, dailyHoldersRevenue) + protocols.");
  if (process.env.DEFILLAMA_API_KEY) notes.push("DefiLlama pro key-in-path configured (with public fallback).");
  notes.push("Market caps use DefiLlama protocol metadata (mcap) when available.");

  const windows: WindowKey[] = ["24h", "7d", "30d", "1y", "allTime"];
  const windowTotals: CryptoMetricsPayload["windows"] = {
    "24h": { totals: null, byCategory: [] },
    "7d": { totals: null, byCategory: [] },
    "30d": { totals: null, byCategory: [] },
    "1y": { totals: null, byCategory: [] },
    allTime: { totals: null, byCategory: [] },
  } as any;
  const flow: CryptoMetricsPayload["flow"] = {
    "24h": { global: { nodes: [], links: [] }, byCategory: { nodes: [], links: [] } },
    "7d": { global: { nodes: [], links: [] }, byCategory: { nodes: [], links: [] } },
    "30d": { global: { nodes: [], links: [] }, byCategory: { nodes: [], links: [] } },
    "1y": { global: { nodes: [], links: [] }, byCategory: { nodes: [], links: [] } },
    allTime: { global: { nodes: [], links: [] }, byCategory: { nodes: [], links: [] } },
  };

  // Precompute per-window, per-category sums and totals
  for (const w of windows) {
    let feesTotal = 0;
    let revTotal = 0;
    let holdersTotal = 0;
    let supplySidePlusOtherTotal = 0;
    let treasuryTotal = 0;
    let protocolCount = 0;

    const catAgg = new Map<Category, { fees: number; revenue: number; holdersRevenue: number; supplySidePlusOther: number; treasury: number }>();

    for (const slug of universe) {
      const fees = feesBySlug.get(slug)?.windows[w] ?? 0;
      const revenue = revBySlug.get(slug)?.windows[w] ?? 0;
      const holdersRevenue = holdersBySlug.get(slug)?.windows[w] ?? 0;
      if (fees <= 0 && revenue <= 0 && holdersRevenue <= 0) continue;

      protocolCount += 1;

      const supplySidePlusOther = Math.max(fees - revenue, 0);
      const treasury = Math.max(revenue - holdersRevenue, 0);

      feesTotal += fees;
      revTotal += revenue;
      holdersTotal += holdersRevenue;
      supplySidePlusOtherTotal += supplySidePlusOther;
      treasuryTotal += treasury;

      const category = resolveCategory(metaBySlug.get(slug), slug);
      const prev = catAgg.get(category) ?? { fees: 0, revenue: 0, holdersRevenue: 0, supplySidePlusOther: 0, treasury: 0 };
      prev.fees += fees;
      prev.revenue += revenue;
      prev.holdersRevenue += holdersRevenue;
      prev.supplySidePlusOther += supplySidePlusOther;
      prev.treasury += treasury;
      catAgg.set(category, prev);
    }

    const totals = {
      fees: feesTotal,
      revenue: revTotal,
      holdersRevenue: holdersTotal,
      supplySidePlusOther: supplySidePlusOtherTotal,
      treasury: treasuryTotal,
      takeRate: safeDiv(revTotal, feesTotal),
      holdersShare: safeDiv(holdersTotal, revTotal),
      protocolCount,
    };

    const byCategory: CategoryRow[] = [...catAgg.entries()]
      .map(([category, v]) => ({
        category,
        fees: v.fees,
        revenue: v.revenue,
        holdersRevenue: v.holdersRevenue,
        supplySidePlusOther: v.supplySidePlusOther,
        treasury: v.treasury,
        takeRate: safeDiv(v.revenue, v.fees),
        holdersShare: safeDiv(v.holdersRevenue, v.revenue),
        shareRevenue: safeDiv(v.revenue, revTotal),
        shareFees: safeDiv(v.fees, feesTotal),
      }))
      .sort((a, b) => b.revenue - a.revenue);

    windowTotals[w] = { totals, byCategory };
    flow[w] = {
      global: sankeyGlobal(totals),
      byCategory: sankeyByCategory(byCategory.map((c) => c)),
    };
  }

  // Monthly trend (best-effort)
  const feesSeries = params.feesRaw?.totalDataChart;
  const revenueSeries = params.revenueRaw?.totalDataChart;
  const feesMonthly = buildMonthlyTrend(feesSeries, 12);
  const revMonthly = buildMonthlyTrend(revenueSeries, 12);
  const trend = mergeTrend(feesMonthly, revMonthly);
  if (trend.length === 0) notes.push("Trend unavailable: no totalDataChart in DefiLlama overview responses.");

  // Protocol table + scatter points (top-N by annual revenue)
  const topN = params.topN ?? 300;
  const ranked = sortByWindowDesc(revBySlug as any, "1y");
  const topSlugs = ranked.slice(0, Math.max(50, topN));

  const points: ScatterPoint[] = [];
  const protocols: ProtocolRow[] = [];
  let withMarketCap = 0;
  let withPR = 0;
  let withPF = 0;

  for (const slug of topSlugs) {
    const meta = metaBySlug.get(slug);
    const name = meta?.name ?? revBySlug.get(slug)?.name ?? feesBySlug.get(slug)?.name ?? slug;
    const cat = resolveCategory(meta, slug);

    const revenue_1y = revBySlug.get(slug)?.windows["1y"] ?? 0;
    const fees_1y = feesBySlug.get(slug)?.windows["1y"] ?? 0;
    const holdersRevenue_1y = holdersBySlug.get(slug)?.windows["1y"] ?? 0;
    const takeRate_1y = safeDiv(revenue_1y, fees_1y);

    const marketCap = meta?.mcap ?? null;

    const pr = marketCap && marketCap > 0 && revenue_1y > 0 ? marketCap / revenue_1y : null;
    const pf = marketCap && marketCap > 0 && fees_1y > 0 ? marketCap / fees_1y : null;

    if (marketCap && marketCap > 0) withMarketCap += 1;
    if (pr && pr > 0) withPR += 1;
    if (pf && pf > 0) withPF += 1;

    const row: ProtocolRow = {
      slug,
      name,
      defillamaCategory: meta?.defillamaCategory ?? null,
      category: cat,
      chains: meta?.chains,
      revenue_1y,
      fees_1y,
      holdersRevenue_1y,
      takeRate_1y,
      marketCap,
      pr,
      pf,
    };
    protocols.push(row);
    points.push({
      slug,
      name,
      category: cat,
      revenue_1y,
      fees_1y,
      takeRate_1y,
      holdersRevenue_1y,
      holdersShare_1y: safeDiv(holdersRevenue_1y, revenue_1y),
      supplyShare_1y: safeDiv(Math.max(fees_1y - revenue_1y, 0), fees_1y),
      marketCap,
      pr,
      pf,
    });
  }

  protocols.sort((a, b) => b.revenue_1y - a.revenue_1y);

  const symbolCounts = new Map<string, number>();
  for (const row of protocols) {
    const meta = metaBySlug.get(row.slug);
    const symbol = meta?.symbol;
    if (symbol) symbolCounts.set(symbol, (symbolCounts.get(symbol) ?? 0) + 1);
  }

  const nameCounts = new Map<string, number>();
  for (const row of protocols) {
    const meta = metaBySlug.get(row.slug);
    const nameKey = normalizeTokenName(meta?.name ?? row.name);
    if (nameKey) nameCounts.set(nameKey, (nameCounts.get(nameKey) ?? 0) + 1);
  }

  const tokenMap = new Map<
    string,
    {
      tokenKey: string;
      tokenName: string;
      symbol?: string | null;
      geckoId?: string | null;
      protocols: Array<{ slug: string; name: string }>;
      categories: Map<string, number>;
      revenue_1y: number;
      fees_1y: number;
      holdersRevenue_1y: number;
      treasury_1y: number;
      supplySidePlusOther_1y: number;
      revenue_30d: number;
      marketCapCandidates: number[];
      primaryRevenue: number;
      fixedName?: string;
    }
  >();

  for (const row of protocols) {
    const meta = metaBySlug.get(row.slug);
    const override = TOKEN_OVERRIDES[row.slug];
    const symbol = override?.symbol ?? meta?.symbol ?? null;
    const symbolKey = symbol && (symbolCounts.get(symbol) ?? 0) > 1 ? `symbol:${symbol}` : null;
    const nameKey = normalizeTokenName(meta?.name ?? row.name);
    const nameGroupKey = nameKey && (nameCounts.get(nameKey) ?? 0) > 1 ? `name:${nameKey}` : null;
    const tokenKey = override?.tokenKey || meta?.geckoId || symbolKey || nameGroupKey || row.slug;
    const existing = tokenMap.get(tokenKey);
    const revenue30d = revBySlug.get(row.slug)?.windows["30d"] ?? 0;
    const rowCategory = override?.category ?? row.category;
    if (!existing) {
      const categories = new Map<string, number>();
      categories.set(rowCategory, row.revenue_1y);
      tokenMap.set(tokenKey, {
        tokenKey,
        tokenName: override?.tokenName ?? row.name,
        symbol: symbol ?? null,
        geckoId: meta?.geckoId ?? null,
        protocols: [{ slug: row.slug, name: row.name }],
        categories,
        revenue_1y: row.revenue_1y,
        fees_1y: row.fees_1y,
        holdersRevenue_1y: row.holdersRevenue_1y,
        treasury_1y: Math.max(row.revenue_1y - row.holdersRevenue_1y, 0),
        supplySidePlusOther_1y: Math.max(row.fees_1y - row.revenue_1y, 0),
        revenue_30d: revenue30d,
        marketCapCandidates: row.marketCap && row.marketCap > 0 ? [row.marketCap] : [],
        primaryRevenue: row.revenue_1y,
        fixedName: override?.tokenName ?? undefined,
      });
      continue;
    }
    existing.protocols.push({ slug: row.slug, name: row.name });
    existing.revenue_1y += row.revenue_1y;
    existing.fees_1y += row.fees_1y;
    existing.holdersRevenue_1y += row.holdersRevenue_1y;
    existing.treasury_1y += Math.max(row.revenue_1y - row.holdersRevenue_1y, 0);
    existing.supplySidePlusOther_1y += Math.max(row.fees_1y - row.revenue_1y, 0);
    existing.revenue_30d += revenue30d;
    existing.categories.set(rowCategory, (existing.categories.get(rowCategory) ?? 0) + row.revenue_1y);
    if (row.marketCap && row.marketCap > 0) existing.marketCapCandidates.push(row.marketCap);
    if (!existing.fixedName && row.revenue_1y > existing.primaryRevenue) {
      existing.tokenName = override?.tokenName ?? row.name;
      existing.primaryRevenue = row.revenue_1y;
    }
  }

  const tokens: TokenRow[] = [...tokenMap.values()].map((t) => {
    const categories = [...t.categories.entries()].sort((a, b) => b[1] - a[1]).map(([c]) => c);
    const category = categories[0] ?? "Other";
    const fallbackCap = t.marketCapCandidates.length ? Math.max(...t.marketCapCandidates) : null;
    const marketCap = fallbackCap;
    const takeRate = safeDiv(t.revenue_1y, t.fees_1y);
    const revenueAnnualized = t.revenue_30d * 12;
    const growth = t.revenue_1y > 0 ? revenueAnnualized / t.revenue_1y : 0;
    const pr = marketCap && marketCap > 0 && t.revenue_1y > 0 ? marketCap / t.revenue_1y : null;
    const pf = marketCap && marketCap > 0 && t.fees_1y > 0 ? marketCap / t.fees_1y : null;
    const signal =
      pr && pr > 0
        ? (1 / pr) * (0.35 + Math.min(Math.max(growth, 0), 4)) * (0.4 + Math.min(Math.max(takeRate, 0), 1))
        : null;
    return {
      tokenKey: t.tokenKey,
      tokenName: t.tokenName,
      symbol: t.symbol ?? null,
      geckoId: t.geckoId ?? null,
      category,
      categories,
      protocols: t.protocols,
      revenue_1y: t.revenue_1y,
      fees_1y: t.fees_1y,
      holdersRevenue_1y: t.holdersRevenue_1y,
      treasury_1y: t.treasury_1y,
      supplySidePlusOther_1y: t.supplySidePlusOther_1y,
      takeRate_1y: takeRate,
      marketCap,
      pr,
      pf,
      revenue_30d: t.revenue_30d,
      revenue_30d_annualized: revenueAnnualized,
      growth_annualized: growth,
      undervalueScore: signal,
    };
  });

  tokens.sort((a, b) => b.revenue_1y - a.revenue_1y);

  notes.push("Token view groups protocols by overrides, gecko_id when available, otherwise by symbol, normalized name, or slug.");
  notes.push(`Category premiums use protocol-level P/R and P/F from top ${topSlugs.length} revenue protocols with market cap data when available.`);

  const byCategory1y = windowTotals["1y"].byCategory;
  const categoryTotals: CategoryTotals[] = byCategory1y.map((c) => ({
    category: c.category,
    fees: c.fees,
    revenue: c.revenue,
    holdersRevenue: c.holdersRevenue,
    supplySidePlusOther: c.supplySidePlusOther,
    treasury: c.treasury,
  }));

  const flowMix: FlowMixRow[] = byCategory1y.map((c) => {
    const denom = c.fees;
    return {
      category: c.category,
      capturePct: safeDiv(c.revenue, denom),
      holdersPct: safeDiv(c.holdersRevenue, denom),
      treasuryPct: safeDiv(c.treasury, denom),
      supplyPct: safeDiv(c.supplySidePlusOther, denom),
    };
  });

  const premiumMap = new Map<
    string,
    { prValues: number[]; prWeights: number[]; pfValues: number[]; pfWeights: number[] }
  >();
  for (const row of protocols) {
    const entry = premiumMap.get(row.category) ?? { prValues: [], prWeights: [], pfValues: [], pfWeights: [] };
    if (row.pr && row.pr > 0 && row.revenue_1y > 0) {
      entry.prValues.push(row.pr);
      entry.prWeights.push(row.revenue_1y);
    }
    if (row.pf && row.pf > 0 && row.fees_1y > 0) {
      entry.pfValues.push(row.pf);
      entry.pfWeights.push(row.fees_1y);
    }
    premiumMap.set(row.category, entry);
  }

  const categoryPremiums: CategoryPremiums[] = byCategory1y.map((c) => {
    const entry = premiumMap.get(c.category) ?? { prValues: [], prWeights: [], pfValues: [], pfWeights: [] };
    return {
      category: c.category,
      prWeighted: weightedAverage(entry.prValues, entry.prWeights),
      prMedian: median(entry.prValues),
      pfWeighted: weightedAverage(entry.pfValues, entry.pfWeights),
      pfMedian: median(entry.pfValues),
    };
  });

  const distributions = {
    pr: byCategory1y.map((c) => {
      const values = premiumMap.get(c.category)?.prValues ?? [];
      if (!values.length) return { category: c.category, stats: [0, 0, 0, 0, 0] as [number, number, number, number, number] };
      const sorted = [...values].sort((a, b) => a - b);
      return {
        category: c.category,
        stats: [sorted[0], quantile(sorted, 0.25), quantile(sorted, 0.5), quantile(sorted, 0.75), sorted[sorted.length - 1]] as [
          number,
          number,
          number,
          number,
          number,
        ],
      };
    }),
    pf: byCategory1y.map((c) => {
      const values = premiumMap.get(c.category)?.pfValues ?? [];
      if (!values.length) return { category: c.category, stats: [0, 0, 0, 0, 0] as [number, number, number, number, number] };
      const sorted = [...values].sort((a, b) => a - b);
      return {
        category: c.category,
        stats: [sorted[0], quantile(sorted, 0.25), quantile(sorted, 0.5), quantile(sorted, 0.75), sorted[sorted.length - 1]] as [
          number,
          number,
          number,
          number,
          number,
        ],
      };
    }),
  };

  const topBy = <T extends { category: string }>(rows: T[], value: (row: T) => number) => {
    let best: { category: string; value: number } | null = null;
    for (const row of rows) {
      const v = value(row);
      if (!Number.isFinite(v) || v <= 0) continue;
      if (!best || v > best.value) best = { category: row.category, value: v };
    }
    return best;
  };

  const topLeaders = {
    revenue: topBy(categoryTotals, (r) => r.revenue),
    holdersRevenue: topBy(categoryTotals, (r) => r.holdersRevenue),
    supplySidePlusOther: topBy(categoryTotals, (r) => r.supplySidePlusOther),
    prWeighted: topBy(categoryPremiums, (r) => r.prWeighted),
    prMedian: topBy(categoryPremiums, (r) => r.prMedian),
    pfWeighted: topBy(categoryPremiums, (r) => r.pfWeighted),
    pfMedian: topBy(categoryPremiums, (r) => r.pfMedian),
  };

  const undervaluedTokens = tokens
    .filter((t) => (t.revenue_1y ?? 0) >= 5_000_000 && t.undervalueScore && t.undervalueScore > 0)
    .sort((a, b) => (b.undervalueScore ?? 0) - (a.undervalueScore ?? 0))
    .slice(0, 12)
    .map((t) => ({
      tokenKey: t.tokenKey,
      tokenName: t.tokenName,
      symbol: t.symbol ?? null,
      category: t.category,
      pr: t.pr ?? null,
      pf: t.pf ?? null,
      revenue_1y: t.revenue_1y,
      growth_annualized: t.growth_annualized,
      takeRate_1y: t.takeRate_1y,
      score: t.undervalueScore ?? null,
    }));

  const insights: Insights = {
    categoryTotals,
    categoryPremiums,
    flowMix,
    topLeaders,
    distributions,
    undervaluedTokens,
  };

  return {
    asOf: nowIso,
    windows: windowTotals,
    flow,
    protocols,
    tokens,
    scatter: {
      points,
      coverage: {
        points_total: points.length,
        points_with_market_cap: withMarketCap,
        points_with_pr: withPR,
        points_with_pf: withPF,
      },
    },
    trend,
    notes,
    insights,
  };
}
