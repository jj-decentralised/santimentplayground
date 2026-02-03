import type {
  MetricMetaResponse,
  MetricsResponse,
  PrecomputedIndex,
  TimeseriesRequest,
  TimeseriesResponse,
  UniverseResponse,
} from "./types";

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly bodyText: string,
  ) {
    super(message);
  }
}

async function apiFetch(path: string, init?: RequestInit): Promise<Response> {
  const res = await fetch(path, {
    ...init,
    headers: {
      accept: "application/json",
      ...(init?.headers ?? {}),
    },
  });
  return res;
}

export async function apiFetchJson<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await apiFetch(path, init);
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new ApiError(`API error (${res.status})`, res.status, text || res.statusText);
  }
  return (await res.json()) as T;
}

export async function login(password: string): Promise<void> {
  await apiFetchJson<{ ok: true }>("/api/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ password }),
  });
}

export async function logout(): Promise<void> {
  await apiFetchJson<{ ok: true }>("/api/auth/logout", { method: "POST" });
}

export async function fetchPrecomputedIndex(): Promise<PrecomputedIndex> {
  return await apiFetchJson<PrecomputedIndex>("/api/precomputed/index");
}

export async function fetchUniverse(params?: { rankMetric?: string; topN?: number }): Promise<UniverseResponse> {
  const url = new URL("/api/sanbase/universe", window.location.origin);
  if (params?.rankMetric) url.searchParams.set("rankMetric", params.rankMetric);
  if (params?.topN) url.searchParams.set("topN", String(params.topN));
  return await apiFetchJson<UniverseResponse>(url.pathname + url.search);
}

export async function fetchMetrics(refresh = false): Promise<MetricsResponse> {
  const url = new URL("/api/sanbase/metrics", window.location.origin);
  if (refresh) url.searchParams.set("refresh", "1");
  return await apiFetchJson<MetricsResponse>(url.pathname + url.search);
}

export async function fetchMetricMeta(metric: string): Promise<MetricMetaResponse> {
  const url = new URL("/api/sanbase/metric-meta", window.location.origin);
  url.searchParams.set("metric", metric);
  return await apiFetchJson<MetricMetaResponse>(url.pathname + url.search);
}

export async function fetchTimeseries(req: TimeseriesRequest): Promise<TimeseriesResponse> {
  return await apiFetchJson<TimeseriesResponse>("/api/sanbase/timeseries", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(req),
  });
}

