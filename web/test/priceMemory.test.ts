import { describe, expect, it } from "vitest";
import { computePriceMemory } from "../api/_lib/priceMemory";

describe("computePriceMemory", () => {
  it("returns insufficient_history for short series", () => {
    const out = computePriceMemory({ points: [], currentPriceUsd: 100, bucketUsd: 10, nowMs: 0 });
    expect(out.status).toBe("insufficient_history");
  });

  it("finds last same bucket and computes daysAbove/maxSince", () => {
    const day = 24 * 60 * 60 * 1000;
    const nowMs = 10 * day;

    // Bucket = $100; current = $80,012 -> $80,000 bucket.
    const points: Array<readonly [number, number]> = [
      [0 * day, 79_400],
      [1 * day, 80_020], // bucket 80,000 (match #1)
      [2 * day, 81_000], // above
      [3 * day, 83_250], // above (max)
      [4 * day, 79_900], // below bucket
      [5 * day, 80_060], // bucket 80,100 (no match)
      [6 * day, 80_010], // bucket 80,000 (last match)
      [7 * day, 80_400], // above
      [8 * day, 79_800], // below
      [9 * day, 80_000], // equal bucket (above? no)
      [10 * day, 80_012], // "now" (series can include current-ish point)
    ];

    const out = computePriceMemory({ points, currentPriceUsd: 80_012, bucketUsd: 100, nowMs });
    expect(out.status).toBe("ok");
    if (out.status !== "ok") return;

    expect(out.currentBucketUsd).toBe(80_000);
    expect(out.lastSameBucket.timestampMs).toBe(6 * day);
    expect(out.daysSince).toBe(4);

    // After day 6: day 7 above, day 9 equal (not above), others below/equal.
    expect(out.daysAbove).toBe(1);

    expect(out.maxSince.priceUsd).toBe(80_400);
    expect(out.maxSince.timestampMs).toBe(7 * day);
    expect(out.maxSince.gainPctFromBucket).toBeCloseTo((80_400 - 80_000) / 80_000, 10);
  });

  it("returns no_history_match when bucket never occurred", () => {
    const day = 24 * 60 * 60 * 1000;
    const points: Array<readonly [number, number]> = [
      [0 * day, 10],
      [1 * day, 11],
      [2 * day, 12],
    ];
    const out = computePriceMemory({ points, currentPriceUsd: 100, bucketUsd: 10, nowMs: 3 * day });
    expect(out.status).toBe("no_history_match");
  });

  it("treats multiple intraday samples as one day", () => {
    const day = 24 * 60 * 60 * 1000;
    const points: Array<readonly [number, number]> = [
      [0 * day + 1, 100],
      [0 * day + 2, 300],
      [1 * day + 1, 200],
      [1 * day + 2, 50],
      [2 * day + 1, 250],
    ];

    const out = computePriceMemory({ points, currentPriceUsd: 100, bucketUsd: 10, nowMs: 3 * day });
    expect(out.status).toBe("ok");
    if (out.status !== "ok") return;

    // last same bucket should be day 0 (latest sample that day)
    expect(out.lastSameBucket.timestampMs).toBe(0 * day + 2);
    // daysAbove should count days, not samples (day 1 and day 2 are above 100)
    expect(out.daysAbove).toBe(2);
  });
});
