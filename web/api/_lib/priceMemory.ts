export type PricePoint = readonly [timestampMs: number, price: number];

export type PriceMemoryResult =
  | {
      status: "ok";
      bucketUsd: number;
      currentPriceUsd: number;
      currentBucketUsd: number;
      lastSameBucket: { timestampMs: number; priceUsd: number };
      daysSince: number;
      daysAbove: number;
      maxSince: { timestampMs: number; priceUsd: number; gainPctFromBucket: number };
    }
  | {
      status: "no_history_match";
      bucketUsd: number;
      currentPriceUsd: number;
      currentBucketUsd: number;
      daysSince: null;
    }
  | {
      status: "insufficient_history";
      bucketUsd: number;
      currentPriceUsd: number;
      currentBucketUsd: number;
      daysSince: null;
    };

const DAY_MS = 24 * 60 * 60 * 1000;

export function roundToBucket(price: number, bucket: number) {
  if (!Number.isFinite(price)) return NaN;
  if (!Number.isFinite(bucket) || bucket <= 0) return price;
  return Math.round(price / bucket) * bucket;
}

export function compactToUtcDaily(points: PricePoint[]): PricePoint[] {
  if (!Array.isArray(points) || points.length === 0) return [];
  const byDay = new Map<number, PricePoint>();
  for (const row of points) {
    const ts = row?.[0];
    const price = row?.[1];
    if (typeof ts !== "number" || typeof price !== "number") continue;
    if (!Number.isFinite(ts) || !Number.isFinite(price)) continue;
    const day = Math.floor(ts / DAY_MS);
    const prev = byDay.get(day);
    if (!prev || ts >= prev[0]) byDay.set(day, [ts, price] as const);
  }
  return [...byDay.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([, v]) => v);
}

export function computePriceMemory({
  points,
  currentPriceUsd,
  bucketUsd,
  nowMs,
}: {
  points: PricePoint[];
  currentPriceUsd: number;
  bucketUsd: number;
  nowMs: number;
}): PriceMemoryResult {
  const currentBucketUsd = roundToBucket(currentPriceUsd, bucketUsd);

  const daily = compactToUtcDaily(points);
  if (daily.length < 2) {
    return { status: "insufficient_history", bucketUsd, currentPriceUsd, currentBucketUsd, daysSince: null };
  }

  const bucketOf = (p: number) => roundToBucket(p, bucketUsd);
  const targetBucket = bucketOf(currentPriceUsd);

  let lastIdx = -1;
  for (let i = daily.length - 2; i >= 0; i--) {
    const price = daily[i]?.[1];
    if (typeof price !== "number") continue;
    if (bucketOf(price) === targetBucket) {
      lastIdx = i;
      break;
    }
  }

  if (lastIdx === -1) {
    return { status: "no_history_match", bucketUsd, currentPriceUsd, currentBucketUsd, daysSince: null };
  }

  const last = daily[lastIdx]!;
  const lastSameBucket = { timestampMs: last[0], priceUsd: last[1] };
  const daysSince = Math.max(0, Math.floor((nowMs - lastSameBucket.timestampMs) / DAY_MS));

  let daysAbove = 0;
  let maxSincePrice = -Infinity;
  let maxSinceTs = lastSameBucket.timestampMs;

  for (let i = lastIdx + 1; i < daily.length; i++) {
    const [ts, price] = daily[i] ?? [];
    if (typeof ts !== "number" || typeof price !== "number") continue;
    if (price > currentBucketUsd) daysAbove += 1;
    if (price > maxSincePrice) {
      maxSincePrice = price;
      maxSinceTs = ts;
    }
  }

  const maxSince = {
    timestampMs: maxSinceTs,
    priceUsd: maxSincePrice,
    gainPctFromBucket: currentBucketUsd > 0 ? (maxSincePrice - currentBucketUsd) / currentBucketUsd : 0,
  };

  return {
    status: "ok",
    bucketUsd,
    currentPriceUsd,
    currentBucketUsd,
    lastSameBucket,
    daysSince,
    daysAbove,
    maxSince,
  };
}
