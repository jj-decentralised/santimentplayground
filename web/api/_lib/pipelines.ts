import { fetchSummaryGeneric, fetchProtocol } from "./defillama";
import { parseBreakdownSeries, parseChainTvls, parseSeries, totalsFromSeries, type SeriesPoint } from "./series";

export type PipelineAvailability = { status: "ok" | "missing" | "error"; reason?: string };

export type PipelineResult = {
  id: string;
  label: string;
  units: string;
  series: SeriesPoint[];
  breakdown?: Record<string, SeriesPoint[]>;
  totals?: Record<"24h" | "7d" | "30d" | "1y" | "allTime", number>;
  notes?: string[];
  availability: PipelineAvailability;
};

type SummaryPayload = {
  totalDataChart?: any;
  totalDataChartBreakdown?: any;
  total24h?: number | string;
  total7d?: number | string;
  total30d?: number | string;
  total1y?: number | string;
  totalAllTime?: number | string;
};

function toNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() && Number.isFinite(Number(value))) return Number(value);
  return null;
}

function totalsFromPayload(payload: SummaryPayload, fallback: Record<"24h" | "7d" | "30d" | "1y" | "allTime", number>) {
  const total24h = toNumber(payload.total24h);
  const total7d = toNumber(payload.total7d);
  const total30d = toNumber(payload.total30d);
  const total1y = toNumber(payload.total1y);
  const totalAllTime = toNumber(payload.totalAllTime);
  return {
    "24h": total24h ?? fallback["24h"],
    "7d": total7d ?? fallback["7d"],
    "30d": total30d ?? fallback["30d"],
    "1y": total1y ?? fallback["1y"],
    allTime: totalAllTime ?? fallback["allTime"],
  };
}

function buildPipelineFromSummary(
  payload: SummaryPayload | null,
  params: { id: string; label: string; units: string; minDateKey?: string; breakdownTopK?: number; note?: string },
): PipelineResult {
  if (!payload) {
    return {
      id: params.id,
      label: params.label,
      units: params.units,
      series: [],
      availability: { status: "missing", reason: "No payload returned." },
    };
  }
  const series = parseSeries(payload.totalDataChart, params.minDateKey);
  const breakdown = parseBreakdownSeries(payload.totalDataChartBreakdown, params.minDateKey, params.breakdownTopK ?? 7);
  const totals = totalsFromPayload(payload, totalsFromSeries(series));
  const notes = params.note ? [params.note] : undefined;
  if (series.length === 0) {
    return {
      id: params.id,
      label: params.label,
      units: params.units,
      series,
      breakdown,
      totals,
      notes,
      availability: { status: "missing", reason: "No time series returned." },
    };
  }
  return {
    id: params.id,
    label: params.label,
    units: params.units,
    series,
    breakdown: Object.keys(breakdown).length ? breakdown : undefined,
    totals,
    notes,
    availability: { status: "ok" },
  };
}

async function safeFetchSummary(path: string, params?: Record<string, any>) {
  try {
    const payload = await fetchSummaryGeneric(path, params);
    return { payload, error: null as string | null };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { payload: null, error: msg };
  }
}

async function safeFetchProtocol(slug: string) {
  try {
    const payload = await fetchProtocol(slug);
    return { payload, error: null as string | null };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { payload: null, error: msg };
  }
}

export async function fetchAdditionalPipelines(params: { slug: string; minDateKey?: string }): Promise<PipelineResult[]> {
  const { slug, minDateKey } = params;
  const pipelines: PipelineResult[] = [];

  const dex = await safeFetchSummary(`/summary/dexs/${encodeURIComponent(slug)}`);
  if (dex.payload) {
    pipelines.push(
      buildPipelineFromSummary(dex.payload as SummaryPayload, {
        id: "dex_volume",
        label: "DEX Volume",
        units: "usd_volume",
        minDateKey,
        note: "DefiLlama DEX volume summary.",
      }),
    );
  } else {
    pipelines.push({
      id: "dex_volume",
      label: "DEX Volume",
      units: "usd_volume",
      series: [],
      availability: { status: "missing", reason: dex.error ?? "Unavailable." },
    });
  }

  const optionsVariants: Array<{ id: string; params?: Record<string, any> }> = [
    { id: "default" },
    { id: "volume", params: { dataType: "volume" } },
    { id: "dailyVolume", params: { dataType: "dailyVolume" } },
  ];

  let optionsPayload: SummaryPayload | null = null;
  let optionsError: string | null = null;
  for (const variant of optionsVariants) {
    const attempt = await safeFetchSummary(`/summary/options/${encodeURIComponent(slug)}`, variant.params);
    if (attempt.payload?.totalDataChart) {
      optionsPayload = attempt.payload as SummaryPayload;
      optionsError = null;
      break;
    }
    optionsError = attempt.error ?? optionsError;
  }

  if (optionsPayload) {
    pipelines.push(
      buildPipelineFromSummary(optionsPayload, {
        id: "options_volume",
        label: "Options Volume",
        units: "usd_volume",
        minDateKey,
        note: "Options volume (best-effort).",
      }),
    );
  } else {
    pipelines.push({
      id: "options_volume",
      label: "Options Volume",
      units: "usd_volume",
      series: [],
      availability: { status: "missing", reason: optionsError ?? "Unavailable." },
    });
  }

  const derivVariants: Array<{ id: string; params?: Record<string, any> }> = [
    { id: "default" },
    { id: "volume", params: { dataType: "volume" } },
    { id: "dailyVolume", params: { dataType: "dailyVolume" } },
  ];

  let derivPayload: SummaryPayload | null = null;
  let derivError: string | null = null;
  for (const variant of derivVariants) {
    const attempt = await safeFetchSummary(`/summary/derivatives/${encodeURIComponent(slug)}`, variant.params);
    if (attempt.payload?.totalDataChart) {
      derivPayload = attempt.payload as SummaryPayload;
      derivError = null;
      break;
    }
    derivError = attempt.error ?? derivError;
  }

  if (derivPayload) {
    pipelines.push(
      buildPipelineFromSummary(derivPayload, {
        id: "derivatives_volume",
        label: "Derivatives Volume",
        units: "usd_volume",
        minDateKey,
        note: "Derivatives/perps volume (best-effort).",
      }),
    );
  } else {
    pipelines.push({
      id: "derivatives_volume",
      label: "Derivatives Volume",
      units: "usd_volume",
      series: [],
      availability: { status: "missing", reason: derivError ?? "Unavailable." },
    });
  }

  const tvl = await safeFetchProtocol(slug);
  if (tvl.payload) {
    const series = parseSeries((tvl.payload as any)?.tvl, minDateKey);
    const breakdown = parseChainTvls((tvl.payload as any)?.chainTvls, minDateKey, 7);
    const totals = totalsFromSeries(series);
    pipelines.push({
      id: "tvl",
      label: "TVL",
      units: "usd_tvl",
      series,
      breakdown: Object.keys(breakdown).length ? breakdown : undefined,
      totals,
      notes: ["DefiLlama protocol TVL history."],
      availability: series.length ? { status: "ok" } : { status: "missing", reason: "No TVL series returned." },
    });
  } else {
    pipelines.push({
      id: "tvl",
      label: "TVL",
      units: "usd_tvl",
      series: [],
      availability: { status: "missing", reason: tvl.error ?? "Unavailable." },
    });
  }

  return pipelines;
}

export function buildSummaryPipelines(params: {
  minDateKey?: string;
  byType: Record<string, SummaryPayload | undefined>;
}): PipelineResult[] {
  const { byType, minDateKey } = params;
  const out: PipelineResult[] = [];

  const add = (key: string, label: string, units: string, note?: string) => {
    const payload = byType[key] ?? null;
    out.push(buildPipelineFromSummary(payload, { id: key, label, units, minDateKey, note }));
  };

  add("dailyFees", "Fees", "usd", "User fees paid to protocols.");
  add("dailyRevenue", "Revenue", "usd", "Protocol captured revenue.");
  add("dailyHoldersRevenue", "Tokenholder Revenue", "usd", "Revenue distributed to tokenholders.");
  add("dailyUserFees", "User Fees", "usd", "Upstream user fees (if reported).");
  add("dailyProtocolRevenue", "Protocol Revenue", "usd", "Reported protocol revenue.");
  add("dailySupplySideRevenue", "Supply-side Revenue", "usd", "LP/validator revenue (if reported).");
  add("dailyBribesRevenue", "Bribes Revenue", "usd", "Bribes revenue (if reported).");

  return out;
}

export async function buildProtocolPipelines(params: {
  slug: string;
  minDateKey?: string;
  byType: Record<string, SummaryPayload | undefined>;
}): Promise<PipelineResult[]> {
  const base = buildSummaryPipelines({ byType: params.byType, minDateKey: params.minDateKey });
  const extra = await fetchAdditionalPipelines({ slug: params.slug, minDateKey: params.minDateKey });
  return [...base, ...extra];
}
