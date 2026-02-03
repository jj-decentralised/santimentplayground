import { describe, expect, it } from "vitest";
import { crossCorrelationByLag, grangerCausality, pcaTopK, pearsonCorr, simpleRegression, spearmanCorr } from "../src/lib/stats";

function lcg(seed = 123) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

describe("stats", () => {
  it("pearsonCorr ~ 1 for identical series", () => {
    expect(pearsonCorr([1, 2, 3, 4], [1, 2, 3, 4])).toBeCloseTo(1, 12);
  });

  it("spearmanCorr ~ -1 for reverse ranks", () => {
    expect(spearmanCorr([1, 2, 3, 4, 5], [50, 40, 30, 20, 10])).toBeCloseTo(-1, 12);
  });

  it("crossCorrelationByLag peaks at expected lag", () => {
    const x = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
    const y = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]; // y[t-1] == x[t]
    const ccf = crossCorrelationByLag(x, y, 3, "pearson");
    const best = [...ccf].sort((a, b) => (Math.abs(b.corr) ?? 0) - (Math.abs(a.corr) ?? 0))[0];
    expect(best.lag).toBe(-1);
    expect(best.corr).toBeCloseTo(1, 12);
  });

  it("simpleRegression recovers slope on noisy linear data", () => {
    const x = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
    const y = x.map((v, i) => 2 * v + (i % 2 === 0 ? 0.05 : -0.05));
    const res = simpleRegression(x, y, 3);
    expect(res.slope).toBeCloseTo(2, 2);
    expect(res.r2).toBeGreaterThan(0.99);
    expect(res.pValue).toBeLessThan(1e-6);
    expect(res.hac?.pValue ?? 1).toBeLessThan(1e-6);
  });

  it("grangerCausality detects x->y when y is lagged x", () => {
    const rnd = lcg(42);
    const n = 250;
    const x = Array.from({ length: n }, () => rnd() * 2 - 1);
    const y = new Array(n).fill(0);
    for (let t = 1; t < n; t++) y[t] = x[t - 1] + (rnd() * 2 - 1) * 0.02;
    const res = grangerCausality(y, x, 3);
    expect(res.length).toBeGreaterThan(0);
    const minP = Math.min(...res.map((r) => r.pValue).filter((v) => Number.isFinite(v)));
    expect(minP).toBeLessThan(0.05);
  });

  it("pcaTopK finds a dominant component for identical features", () => {
    const X = Array.from({ length: 80 }, (_, i) => {
      const v = i + 1;
      return [v, v];
    });
    const pca = pcaTopK(X, 2);
    expect(pca.explainedVarianceRatio[0]).toBeGreaterThan(0.99);
    const v = pca.components[0];
    expect(Math.abs(Math.abs(v[0]) - Math.abs(v[1]))).toBeLessThan(0.05);
  });
});

