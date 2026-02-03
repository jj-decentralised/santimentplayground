export type SeriesPoint = { date: string; value: number };

export function toMs(ts: unknown): number | null {
  const n = typeof ts === "number" ? ts : typeof ts === "string" ? Number(ts) : NaN;
  if (!Number.isFinite(n)) return null;
  return n > 1e12 ? n : n * 1000;
}

export function utcDateKey(ms: number): string {
  const d = new Date(ms);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
}

export function parseSeries(series: any, minDateKey?: string): SeriesPoint[] {
  if (!Array.isArray(series)) return [];
  const out: SeriesPoint[] = [];
  for (const entry of series) {
    if (!Array.isArray(entry) || entry.length < 2) continue;
    const ms = toMs(entry[0]);
    const value = typeof entry[1] === "number" ? entry[1] : typeof entry[1] === "string" ? Number(entry[1]) : NaN;
    if (ms === null || !Number.isFinite(value)) continue;
    const date = utcDateKey(ms);
    if (minDateKey && date < minDateKey) continue;
    out.push({ date, value });
  }
  return out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

export function sumNested(value: unknown): number {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (!value || typeof value !== "object") return 0;
  let total = 0;
  for (const v of Object.values(value as Record<string, unknown>)) total += sumNested(v);
  return total;
}

export function parseBreakdownSeries(breakdown: any, minDateKey?: string, topK = 7): Record<string, SeriesPoint[]> {
  if (!Array.isArray(breakdown)) return {};

  const byKey = new Map<string, Map<string, number>>();
  const totals = new Map<string, number>();

  for (const entry of breakdown) {
    if (!Array.isArray(entry) || entry.length < 2) continue;
    const ms = toMs(entry[0]);
    if (ms === null) continue;
    const date = utcDateKey(ms);
    if (minDateKey && date < minDateKey) continue;
    const obj = entry[1];
    if (!obj || typeof obj !== "object") continue;
    for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
      const val = sumNested(v);
      if (!Number.isFinite(val) || val <= 0) continue;
      const map = byKey.get(k) ?? new Map<string, number>();
      map.set(date, (map.get(date) ?? 0) + val);
      byKey.set(k, map);
      totals.set(k, (totals.get(k) ?? 0) + val);
    }
  }

  const keys = [...totals.entries()].sort((a, b) => b[1] - a[1]).map(([k]) => k);
  const keep = new Set(keys.slice(0, topK));

  const dates = new Set<string>();
  for (const m of byKey.values()) for (const d of m.keys()) dates.add(d);
  const sortedDates = [...dates].sort();

  const out: Record<string, SeriesPoint[]> = {};
  const other: Map<string, number> = new Map();

  for (const k of keys) {
    const m = byKey.get(k);
    if (!m) continue;
    if (!keep.has(k)) {
      for (const [d, v] of m.entries()) other.set(d, (other.get(d) ?? 0) + v);
      continue;
    }
    out[k] = sortedDates.map((d) => ({ date: d, value: m.get(d) ?? 0 }));
  }

  if (other.size > 0) out["Other"] = sortedDates.map((d) => ({ date: d, value: other.get(d) ?? 0 }));
  return out;
}

export function parseChainTvls(chainTvls: any, minDateKey?: string, topK = 7): Record<string, SeriesPoint[]> {
  if (!chainTvls || typeof chainTvls !== "object") return {};
  const totals = new Map<string, number>();
  const byKey: Record<string, SeriesPoint[]> = {};

  for (const [chain, payload] of Object.entries(chainTvls as Record<string, any>)) {
    const series = parseSeries(payload?.tvl ?? payload, minDateKey);
    if (series.length === 0) continue;
    byKey[chain] = series;
    totals.set(
      chain,
      series.reduce((acc, p) => acc + (Number.isFinite(p.value) ? p.value : 0), 0),
    );
  }

  const keep = new Set([...totals.entries()].sort((a, b) => b[1] - a[1]).slice(0, topK).map(([k]) => k));
  const dates = new Set<string>();
  for (const series of Object.values(byKey)) for (const p of series) dates.add(p.date);
  const sortedDates = [...dates].sort();

  const out: Record<string, SeriesPoint[]> = {};
  const other: Map<string, number> = new Map();
  for (const [chain, series] of Object.entries(byKey)) {
    const map = new Map(series.map((p) => [p.date, p.value]));
    if (!keep.has(chain)) {
      for (const d of sortedDates) other.set(d, (other.get(d) ?? 0) + (map.get(d) ?? 0));
      continue;
    }
    out[chain] = sortedDates.map((d) => ({ date: d, value: map.get(d) ?? 0 }));
  }
  if (other.size > 0) out["Other"] = sortedDates.map((d) => ({ date: d, value: other.get(d) ?? 0 }));
  return out;
}

export function totalsFromSeries(series: SeriesPoint[]): Record<"24h" | "7d" | "30d" | "1y" | "allTime", number> {
  const values = series.map((p) => p.value);
  const sum = (arr: number[]) => arr.reduce((a, b) => a + (Number.isFinite(b) ? b : 0), 0);
  const lastN = (n: number) => sum(values.slice(-n));
  return {
    "24h": values.length ? lastN(1) : 0,
    "7d": lastN(7),
    "30d": lastN(30),
    "1y": lastN(365),
    allTime: sum(values),
  };
}

