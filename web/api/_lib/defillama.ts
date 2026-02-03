type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };

const RESPONSE_TTL_MS = 6 * 60 * 60 * 1000;
const responseCache = new Map<string, { at: number; data: JsonValue }>();

function proBaseUrl(): string | null {
  const key = (process.env.DEFILLAMA_API_KEY ?? "").trim();
  if (!key) return null;
  return `https://pro-api.llama.fi/${key}`;
}

function publicBaseUrl(): string {
  return "https://api.llama.fi";
}

function withQuery(url: string, params?: Record<string, string | number | boolean | undefined>): string {
  if (!params) return url;
  const u = new URL(url);
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined) continue;
    u.searchParams.set(k, String(v));
  }
  return u.toString();
}

async function fetchJson(url: string, timeoutMs = 30_000): Promise<JsonValue> {
  const cached = responseCache.get(url);
  if (cached && Date.now() - cached.at < RESPONSE_TTL_MS) return cached.data;
  let lastErr: unknown = null;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const controller = new AbortController();
    const id = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, { signal: controller.signal, headers: { accept: "application/json" } });
      if (!res.ok) {
        const text = await res.text().catch(() => "");
        throw new Error(`DefiLlama error (${res.status}): ${text || res.statusText}`);
      }
      const data = (await res.json()) as JsonValue;
      responseCache.set(url, { at: Date.now(), data });
      return data;
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      const name = (err as any)?.name ? String((err as any).name) : "";
      const statusMatch = msg.match(/DefiLlama error \((\d+)\)/);
      const statusCode = statusMatch ? Number(statusMatch[1]) : null;
      const retryable =
        msg.includes("fetch failed") ||
        msg.includes("ENOTFOUND") ||
        msg.includes("ECONNRESET") ||
        msg.includes("EAI_AGAIN") ||
        msg.includes("timeout") ||
        name === "AbortError" ||
        msg.toLowerCase().includes("aborted") ||
        statusCode === 429 ||
        (typeof statusCode === "number" && statusCode >= 500);
      if (!retryable || attempt === 2) throw err;
      await new Promise((r) => setTimeout(r, 250 * (attempt + 1)));
    } finally {
      clearTimeout(id);
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
}

async function fetchWithBase(path: string, params?: Record<string, string | number | boolean | undefined>): Promise<JsonValue> {
  const queryUrl = (base: string, prefixApi: boolean) =>
    withQuery(`${base}${prefixApi ? "/api" : ""}${path}`, params);

  const proBase = proBaseUrl();
  if (proBase) {
    try {
      return await fetchJson(queryUrl(proBase, true));
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes("404") || msg.includes("ENOTFOUND") || msg.includes("fetch failed")) {
        return await fetchJson(queryUrl(publicBaseUrl(), false));
      }
      throw err;
    }
  }
  return await fetchJson(queryUrl(publicBaseUrl(), false));
}

export async function fetchOverviewFees(params: {
  dataType: "dailyFees" | "dailyRevenue" | "dailyHoldersRevenue";
  excludeTotalDataChart?: boolean;
  excludeTotalDataChartBreakdown?: boolean;
}): Promise<any> {
  const query = {
    dataType: params.dataType,
    excludeTotalDataChart: params.excludeTotalDataChart ? "true" : undefined,
    excludeTotalDataChartBreakdown: params.excludeTotalDataChartBreakdown ? "true" : undefined,
  };

  const proBase = proBaseUrl();
  if (proBase) {
    try {
      return await fetchJson(withQuery(`${proBase}/api/overview/fees`, query));
    } catch (err) {
      // Fallback to public endpoints if pro is unavailable/misconfigured.
      const msg = err instanceof Error ? err.message : String(err);
      // If it's an auth/404 issue, the public endpoint may still exist.
      if (msg.includes("404") || msg.includes("ENOTFOUND") || msg.includes("fetch failed")) {
        return await fetchJson(withQuery(`${publicBaseUrl()}/overview/fees`, query));
      }
      throw err;
    }
  }

  return await fetchJson(withQuery(`${publicBaseUrl()}/overview/fees`, query));
}

export async function fetchProtocols(): Promise<any> {
  const proBase = proBaseUrl();
  if (proBase) {
    try {
      return await fetchJson(`${proBase}/api/protocols`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes("404") || msg.includes("ENOTFOUND") || msg.includes("fetch failed")) {
        return await fetchJson(`${publicBaseUrl()}/protocols`);
      }
      throw err;
    }
  }
  return await fetchJson(`${publicBaseUrl()}/protocols`);
}

export async function fetchSummaryFees(params: {
  protocol: string;
  dataType: string;
}): Promise<any> {
  const protocol = encodeURIComponent(params.protocol);
  const query = { dataType: params.dataType };

  const proBase = proBaseUrl();
  if (proBase) {
    try {
      return await fetchJson(withQuery(`${proBase}/api/summary/fees/${protocol}`, query));
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes("404") || msg.includes("ENOTFOUND") || msg.includes("fetch failed")) {
        return await fetchJson(withQuery(`${publicBaseUrl()}/summary/fees/${protocol}`, query));
      }
      throw err;
    }
  }

  return await fetchJson(withQuery(`${publicBaseUrl()}/summary/fees/${protocol}`, query));
}

export async function fetchSummaryGeneric(
  path: string,
  params?: Record<string, string | number | boolean | undefined>,
): Promise<any> {
  return await fetchWithBase(path, params);
}

export async function fetchProtocol(slug: string): Promise<any> {
  const protocol = encodeURIComponent(slug);
  return await fetchWithBase(`/protocol/${protocol}`);
}
