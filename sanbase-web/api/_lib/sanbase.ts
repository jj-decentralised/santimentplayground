import { TtlCache } from "./cache";

export const GRAPHQL_URL = "https://api.santiment.net/graphql";

export type GraphqlError = {
  message?: string;
  [k: string]: unknown;
};

export type GraphqlResponse<T> = {
  data?: T;
  errors?: GraphqlError[];
};

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

function parseRetryAfterMs(headers: Headers): number | null {
  const retryAfter = headers.get("retry-after");
  if (retryAfter) {
    const n = Number(retryAfter);
    if (Number.isFinite(n)) return Math.max(0, Math.round(n * 1000));
    const dt = Date.parse(retryAfter);
    if (Number.isFinite(dt)) return Math.max(0, dt - Date.now());
  }

  const reset = headers.get("x-ratelimit-reset");
  if (!reset) return null;
  const n = Number(reset);
  if (!Number.isFinite(n)) return null;
  const now = Date.now();
  if (n > 1e12) return Math.max(0, n - now); // epoch ms
  if (n > 1e9) return Math.max(0, n * 1000 - now); // epoch seconds
  return Math.max(0, n * 1000); // seconds from now
}

export async function graphqlRequest<T>(query: string): Promise<T> {
  const apiKey = (process.env.SANTIMENT_API_KEY ?? "").trim();
  if (!apiKey) throw new Error("Missing SANTIMENT_API_KEY");

  const headers: Record<string, string> = {
    accept: "application/json",
    "content-type": "application/graphql",
    authorization: `Apikey ${apiKey}`,
  };

  let lastErr: unknown = null;
  for (let attempt = 0; attempt <= 2; attempt++) {
    const res = await fetch(GRAPHQL_URL, { method: "POST", headers, body: query });
    if (res.status === 429 && attempt < 2) {
      const waitMs = parseRetryAfterMs(res.headers) ?? (attempt + 1) * 1000;
      await sleep(Math.min(60_000, waitMs));
      continue;
    }
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      lastErr = new Error(`Sanbase error (${res.status}): ${text || res.statusText}`);
      break;
    }
    const payload = (await res.json()) as GraphqlResponse<T>;
    if (payload.errors && payload.errors.length > 0) {
      lastErr = new Error(payload.errors.map((e) => e?.message ?? "GraphQL error").join("; "));
      break;
    }
    if (!payload.data) {
      lastErr = new Error("Sanbase error: empty data");
      break;
    }
    return payload.data;
  }

  throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
}

export type SanbaseProject = { slug: string; name: string; ticker: string | null };

export async function fetchUniverse(params: { rankMetric: string; topN: number }): Promise<SanbaseProject[]> {
  const topN = Math.max(1, Math.min(500, Math.floor(params.topN)));
  const rankMetric = params.rankMetric;
  const query = `
  {
    allProjects(
      selector: {
        orderBy: {
          metric: ${JSON.stringify(rankMetric)}
          from: "utc_now-1d"
          to: "utc_now"
          aggregation: LAST
          direction: DESC
        }
        pagination: { page: 1, pageSize: ${topN} }
      }
    ) {
      slug
      name
      ticker
    }
  }
  `;

  const data = await graphqlRequest<{ allProjects: Array<{ slug: string; name: string; ticker?: string | null }> }>(query);
  return (data.allProjects ?? []).map((p) => ({ slug: p.slug, name: p.name, ticker: p.ticker ?? null }));
}

export async function fetchAvailableMetrics(): Promise<string[]> {
  const data = await graphqlRequest<{ getAvailableMetrics: string[] }>("{ getAvailableMetrics }");
  return Array.isArray(data.getAvailableMetrics) ? data.getAvailableMetrics : [];
}

export type MetricMeta = {
  docsLink?: string | null;
  minInterval?: string | null;
  defaultAggregation?: string | null;
  availableAggregations?: string[] | null;
  availableSince?: string | null;
  lastDatetimeComputedAt?: string | null;
};

export async function fetchMetricMeta(metric: string): Promise<MetricMeta> {
  const query = `
  {
    getMetric(metric: ${JSON.stringify(metric)}) {
      docsLink
      minInterval
      defaultAggregation
      availableAggregations
      availableSince
      lastDatetimeComputedAt
    }
  }
  `;
  const data = await graphqlRequest<{ getMetric: MetricMeta }>(query);
  return data.getMetric ?? {};
}

const timeseriesCache = new TtlCache<any>(60 * 60 * 1000);

function isComplexityError(message: string): boolean {
  const m = message.toLowerCase();
  return m.includes("too complex") || m.includes("complexity");
}

function parseUtcNowExpr(expr: string, now: Date): Date | null {
  const m = expr.match(/^utc_now(?:(?<sign>[+-])(?<amount>\d+)(?<unit>[smhdwy]))?$/);
  if (!m) return null;
  if (!m.groups?.sign) return new Date(now.getTime());
  const sign = m.groups.sign === "-" ? -1 : 1;
  const amount = Number(m.groups.amount);
  const unit = m.groups.unit;
  if (!Number.isFinite(amount) || amount < 0) return null;

  const d = new Date(now.getTime());
  if (unit === "s") d.setUTCSeconds(d.getUTCSeconds() + sign * amount);
  else if (unit === "m") d.setUTCMinutes(d.getUTCMinutes() + sign * amount);
  else if (unit === "h") d.setUTCHours(d.getUTCHours() + sign * amount);
  else if (unit === "d") d.setUTCDate(d.getUTCDate() + sign * amount);
  else if (unit === "w") d.setUTCDate(d.getUTCDate() + sign * amount * 7);
  else if (unit === "y") d.setUTCFullYear(d.getUTCFullYear() + sign * amount);
  else return null;
  return d;
}

export function parseSanbaseTimeArg(value: string, now = new Date()): Date | null {
  const trimmed = (value ?? "").trim();
  if (!trimmed) return null;
  const utcNow = parseUtcNowExpr(trimmed, now);
  if (utcNow) return utcNow;
  const ms = Date.parse(trimmed);
  if (Number.isFinite(ms)) return new Date(ms);
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return new Date(`${trimmed}T00:00:00Z`);
  return null;
}

function toIsoUtc(d: Date): string {
  return d.toISOString();
}

function normalizeTimeseriesPayload(payload: any): Record<string, Array<{ datetime: unknown; value: unknown }>> {
  const raw = typeof payload === "string" ? JSON.parse(payload) : payload;
  const out: Record<string, Array<{ datetime: unknown; value: unknown }>> = {};

  if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    for (const [slug, series] of Object.entries(raw)) {
      if (!slug) continue;
      if (Array.isArray(series)) out[slug] = series as any[];
    }
    return out;
  }

  if (Array.isArray(raw)) {
    if (raw.length > 0 && typeof raw[0] === "object" && raw[0] && "datetime" in raw[0] && "data" in raw[0]) {
      for (const entry of raw as any[]) {
        const dt = entry?.datetime;
        const points = Array.isArray(entry?.data) ? entry.data : [];
        for (const p of points) {
          const slug = p?.slug;
          const value = p?.value;
          if (!slug || dt == null || value == null) continue;
          out[slug] ??= [];
          out[slug].push({ datetime: dt, value });
        }
      }
      return out;
    }

    if (raw.length > 0 && typeof raw[0] === "object" && raw[0] && "slug" in raw[0]) {
      for (const entry of raw as any[]) {
        const slug = entry?.slug;
        if (!slug) continue;
        const series = entry?.data ?? entry?.timeseries ?? entry?.dataPoints ?? [];
        if (Array.isArray(series)) out[slug] = series as any[];
      }
      return out;
    }
  }

  throw new Error("Unrecognized timeseries payload shape");
}

function normalizeDatetime(dt: unknown): string | null {
  if (typeof dt === "number" && Number.isFinite(dt)) {
    const ms = dt > 1e12 ? dt : dt * 1000;
    const d = new Date(ms);
    if (!Number.isFinite(d.getTime())) return null;
    return d.toISOString();
  }
  if (typeof dt === "string") {
    const ms = Date.parse(dt);
    if (!Number.isFinite(ms)) return null;
    return new Date(ms).toISOString();
  }
  return null;
}

function asNumber(v: unknown): number | null {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && v.trim() && Number.isFinite(Number(v))) return Number(v);
  return null;
}

function stableKey(parts: unknown[]): string {
  return parts.map((p) => JSON.stringify(p)).join("|");
}

export type TimeseriesRequest = {
  metric: string;
  slugs: string[];
  from: string;
  to: string;
  interval: string;
  aggregation?: string;
};

function sanitizeEnum(value: string | undefined, allowed: string[], fallback: string): string {
  const v = (value ?? "").trim().toUpperCase();
  return allowed.includes(v) ? v : fallback;
}

async function fetchTimeseriesOnce(req: TimeseriesRequest): Promise<Record<string, Array<[string, number]>>> {
  const aggregation = sanitizeEnum(req.aggregation, ["LAST", "AVG", "SUM", "MEDIAN", "MIN", "MAX"], "LAST");
  const slugsList = req.slugs.map((s) => JSON.stringify(s)).join(", ");

  const queryWithAgg = `
  {
    getMetric(metric: ${JSON.stringify(req.metric)}) {
      timeseriesDataPerSlugJson(
        from: ${JSON.stringify(req.from)}
        to: ${JSON.stringify(req.to)}
        interval: ${JSON.stringify(req.interval)}
        aggregation: ${aggregation}
        selector: { slugs: [${slugsList}] }
      )
    }
  }
  `;

  try {
    const data = await graphqlRequest<{ getMetric: { timeseriesDataPerSlugJson: any } }>(queryWithAgg);
    const payload = data.getMetric?.timeseriesDataPerSlugJson;
    const normalized = normalizeTimeseriesPayload(payload);
    const out: Record<string, Array<[string, number]>> = {};
    for (const [slug, series] of Object.entries(normalized)) {
      const map = new Map<string, number>();
      for (const point of series as any[]) {
        const dtRaw = Array.isArray(point) ? point[0] : point?.datetime;
        const valRaw = Array.isArray(point) ? point[1] : point?.value;
        const dtIso = normalizeDatetime(dtRaw);
        const value = asNumber(valRaw);
        if (!dtIso || value == null) continue;
        map.set(dtIso, value);
      }
      const rows = [...map.entries()].sort((a, b) => a[0].localeCompare(b[0]));
      out[slug] = rows.map(([dt, v]) => [dt, v]);
    }
    return out;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    // Fallback: some schemas may not support `aggregation:` on timeseriesDataPerSlugJson.
    if (msg.toLowerCase().includes("unknown argument") && msg.toLowerCase().includes("aggregation")) {
      const queryNoAgg = `
      {
        getMetric(metric: ${JSON.stringify(req.metric)}) {
          timeseriesDataPerSlugJson(
            from: ${JSON.stringify(req.from)}
            to: ${JSON.stringify(req.to)}
            interval: ${JSON.stringify(req.interval)}
            selector: { slugs: [${slugsList}] }
          )
        }
      }
      `;
      const data = await graphqlRequest<{ getMetric: { timeseriesDataPerSlugJson: any } }>(queryNoAgg);
      const payload = data.getMetric?.timeseriesDataPerSlugJson;
      const normalized = normalizeTimeseriesPayload(payload);
      const out: Record<string, Array<[string, number]>> = {};
      for (const [slug, series] of Object.entries(normalized)) {
        const map = new Map<string, number>();
        for (const point of series as any[]) {
          const dtRaw = Array.isArray(point) ? point[0] : point?.datetime;
          const valRaw = Array.isArray(point) ? point[1] : point?.value;
          const dtIso = normalizeDatetime(dtRaw);
          const value = asNumber(valRaw);
          if (!dtIso || value == null) continue;
          map.set(dtIso, value);
        }
        const rows = [...map.entries()].sort((a, b) => a[0].localeCompare(b[0]));
        out[slug] = rows.map(([dt, v]) => [dt, v]);
      }
      return out;
    }
    throw err;
  }
}

function mergeSeries(a: Record<string, Array<[string, number]>>, b: Record<string, Array<[string, number]>>) {
  const out: Record<string, Map<string, number>> = {};
  for (const [slug, rows] of Object.entries(a)) {
    out[slug] ??= new Map();
    for (const [dt, v] of rows) out[slug].set(dt, v);
  }
  for (const [slug, rows] of Object.entries(b)) {
    out[slug] ??= new Map();
    for (const [dt, v] of rows) out[slug].set(dt, v);
  }
  const final: Record<string, Array<[string, number]>> = {};
  for (const [slug, map] of Object.entries(out)) {
    final[slug] = [...map.entries()].sort((x, y) => x[0].localeCompare(y[0]));
  }
  return final;
}

async function fetchTimeseriesWithChunking(req: TimeseriesRequest): Promise<Record<string, Array<[string, number]>>> {
  const now = new Date();
  const fromDate = parseSanbaseTimeArg(req.from, now);
  const toDate = parseSanbaseTimeArg(req.to, now);
  if (!fromDate || !toDate) return await fetchTimeseriesOnce(req);
  const rangeDays = (toDate.getTime() - fromDate.getTime()) / (24 * 3600 * 1000);
  if (!Number.isFinite(rangeDays) || rangeDays <= 0) return await fetchTimeseriesOnce(req);
  if (rangeDays > 3650) throw new Error("Requested time range exceeds 3650 days (10 years).");

  const attempt = async (from: Date, to: Date, depth: number): Promise<Record<string, Array<[string, number]>>> => {
    const nextReq: TimeseriesRequest = { ...req, from: toIsoUtc(from), to: toIsoUtc(to) };
    try {
      return await fetchTimeseriesOnce(nextReq);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (!isComplexityError(msg) || depth >= 10) throw err;
      const spanMs = to.getTime() - from.getTime();
      if (spanMs <= 24 * 3600 * 1000 * 7) throw err; // don’t split below ~1 week
      const mid = new Date(from.getTime() + Math.floor(spanMs / 2));
      const left = await attempt(from, mid, depth + 1);
      const right = await attempt(mid, to, depth + 1);
      return mergeSeries(left, right);
    }
  };

  return await attempt(fromDate, toDate, 0);
}

export async function fetchTimeseries(req: TimeseriesRequest): Promise<Record<string, Array<[string, number]>>> {
  const slugs = [...new Set(req.slugs.filter((s) => typeof s === "string" && s.trim().length > 0))];
  if (slugs.length === 0) return {};
  if (slugs.length > 25) throw new Error("Too many slugs (max 25).");

  const cacheKey = stableKey([req.metric, slugs, req.from, req.to, req.interval, req.aggregation ?? ""]);
  const cached = timeseriesCache.get(cacheKey);
  if (cached) return cached;

  const series = await fetchTimeseriesWithChunking({ ...req, slugs });
  timeseriesCache.set(cacheKey, series);
  return series;
}
