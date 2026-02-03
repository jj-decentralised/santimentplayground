type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };

function coingeckoBaseUrl(): string {
  const override = (process.env.COINGECKO_API_BASE ?? "").trim();
  if (override) return override.replace(/\/$/, "");
  const tier = (process.env.COINGECKO_API_TIER ?? "").trim().toLowerCase();
  const hasKey = Boolean((process.env.COINGECKO_API_KEY ?? "").trim());
  if (tier === "pro" || hasKey) return "https://pro-api.coingecko.com/api/v3";
  return "https://api.coingecko.com/api/v3";
}

function coingeckoAuthHeaders(): Record<string, string> {
  const apiKey = (process.env.COINGECKO_API_KEY ?? "").trim();
  if (!apiKey) return {};
  const headerOverride = (process.env.COINGECKO_API_HEADER ?? "").trim();
  if (headerOverride) return { [headerOverride]: apiKey };
  const tier = (process.env.COINGECKO_API_TIER ?? "").trim().toLowerCase();
  if (tier === "demo") return { "x-cg-demo-api-key": apiKey };
  return { "x-cg-pro-api-key": apiKey };
}

function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

async function fetchJson(url: string, timeoutMs = 20_000): Promise<JsonValue> {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal, headers: { accept: "application/json", ...coingeckoAuthHeaders() } });
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new Error(`CoinGecko error (${res.status}): ${text || res.statusText}`);
    }
    return (await res.json()) as JsonValue;
  } finally {
    clearTimeout(id);
  }
}

export async function fetchMarketCapsByIds(coinIds: string[], vsCurrency = "usd"): Promise<Record<string, number>> {
  const ids = [...new Set(coinIds.filter(Boolean))];
  if (ids.length === 0) return {};
  const base = coingeckoBaseUrl();
  const out: Record<string, number> = {};
  for (const group of chunk(ids, 200)) {
    const url = new URL(`${base}/coins/markets`);
    url.searchParams.set("vs_currency", vsCurrency);
    url.searchParams.set("ids", group.join(","));
    url.searchParams.set("order", "market_cap_desc");
    url.searchParams.set("per_page", String(Math.min(250, group.length)));
    url.searchParams.set("page", "1");
    url.searchParams.set("sparkline", "false");

    const payload = await fetchJson(url.toString());
    if (!Array.isArray(payload)) continue;
    for (const item of payload as any[]) {
      const id = item?.id;
      const marketCap = item?.market_cap;
      if (typeof id === "string" && typeof marketCap === "number" && Number.isFinite(marketCap)) out[id] = marketCap;
    }
  }
  return out;
}

