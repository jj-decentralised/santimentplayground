import { isFiniteNumber } from "./format";

export type Transform = "level" | "log" | "diff" | "pct_change" | "zscore";
export type Smoothing = "none" | "ma7" | "ma30";

export function inferDefaultTransform(metric: string): Transform {
  const m = (metric ?? "").toLowerCase();
  if (m.includes("price")) return "pct_change";
  return "zscore";
}

export function parseIsoMs(iso: string): number | null {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return null;
  return ms;
}

function mean(values: number[]): number {
  let s = 0;
  let n = 0;
  for (const v of values) {
    if (!Number.isFinite(v)) continue;
    s += v;
    n++;
  }
  return n > 0 ? s / n : NaN;
}

function std(values: number[], mu: number): number {
  let s = 0;
  let n = 0;
  for (const v of values) {
    if (!Number.isFinite(v)) continue;
    const d = v - mu;
    s += d * d;
    n++;
  }
  if (n < 2) return NaN;
  return Math.sqrt(s / (n - 1));
}

function movingAverage(values: number[], window: number): number[] {
  if (window <= 1) return [...values];
  const out: number[] = new Array(values.length).fill(NaN);
  let sum = 0;
  let count = 0;
  const q: number[] = [];
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    q.push(v);
    if (Number.isFinite(v)) {
      sum += v;
      count++;
    }
    if (q.length > window) {
      const old = q.shift()!;
      if (Number.isFinite(old)) {
        sum -= old;
        count--;
      }
    }
    if (q.length === window && count > 0) out[i] = sum / count;
  }
  return out;
}

export function transformSeries(
  series: Array<[string, number]>,
  transform: Transform,
  smoothing: Smoothing,
): Array<[number, number]> {
  const points: Array<{ t: number; v: number }> = [];
  for (const [iso, v] of series) {
    const t = parseIsoMs(iso);
    if (t == null || !isFiniteNumber(v)) continue;
    points.push({ t, v });
  }
  points.sort((a, b) => a.t - b.t);

  const t = points.map((p) => p.t);
  const v0 = points.map((p) => p.v);

  const v1: number[] = new Array(v0.length).fill(NaN);
  if (transform === "level") {
    for (let i = 0; i < v0.length; i++) v1[i] = v0[i];
  } else if (transform === "log") {
    for (let i = 0; i < v0.length; i++) v1[i] = v0[i] > 0 ? Math.log(v0[i]) : NaN;
  } else if (transform === "diff") {
    for (let i = 1; i < v0.length; i++) v1[i] = v0[i] - v0[i - 1];
  } else if (transform === "pct_change") {
    for (let i = 1; i < v0.length; i++) v1[i] = v0[i - 1] !== 0 ? v0[i] / v0[i - 1] - 1 : NaN;
  } else if (transform === "zscore") {
    const mu = mean(v0);
    const sd = std(v0, mu);
    for (let i = 0; i < v0.length; i++) v1[i] = sd > 0 ? (v0[i] - mu) / sd : NaN;
  }

  let v2 = v1;
  if (smoothing === "ma7") v2 = movingAverage(v2, 7);
  if (smoothing === "ma30") v2 = movingAverage(v2, 30);

  const out: Array<[number, number]> = [];
  for (let i = 0; i < t.length; i++) {
    const value = v2[i];
    if (!Number.isFinite(value)) continue;
    out.push([t[i], value]);
  }
  return out;
}

export function innerJoinSeries(
  seriesByKey: Record<string, Array<[string, number]>>,
): { keys: string[]; timestamps: number[]; matrix: number[][] } {
  const keys = Object.keys(seriesByKey);
  const maps = keys.map((k) => {
    const m = new Map<number, number>();
    for (const [iso, v] of seriesByKey[k] ?? []) {
      const t = parseIsoMs(iso);
      if (t == null || !isFiniteNumber(v)) continue;
      m.set(t, v);
    }
    return m;
  });

  if (keys.length === 0) return { keys: [], timestamps: [], matrix: [] };

  let intersection: Set<number> | null = null;
  for (const m of maps) {
    const s = new Set(m.keys());
    intersection = intersection ? new Set([...intersection].filter((t) => s.has(t))) : s;
  }

  const timestamps = [...(intersection ?? [])].sort((a, b) => a - b);
  const matrix: number[][] = keys.map(() => []);
  for (const t of timestamps) {
    for (let i = 0; i < keys.length; i++) {
      const v = maps[i].get(t);
      matrix[i].push(v ?? NaN);
    }
  }

  return { keys, timestamps, matrix };
}

