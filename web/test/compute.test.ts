import { describe, expect, it } from "vitest";
import { buildPayload } from "../api/_lib/compute";

function approxEqual(a: number, b: number, eps = 1e-9) {
  const scale = Math.max(1, Math.abs(a), Math.abs(b));
  return Math.abs(a - b) <= eps * scale;
}

describe("buildPayload", () => {
  it("builds flows and respects invariants", () => {
    const protocolsRaw = [
      { slug: "uniswap-v3", name: "Uniswap", category: "Dexs", chains: ["Ethereum"], gecko_id: "uniswap", mcap: 5_000_000_000 },
      { slug: "tether", name: "Tether", category: "Stablecoin", chains: ["Multi"], gecko_id: "tether", mcap: 100_000_000_000 },
    ];

    const feesRaw = {
      protocols: [
        { slug: "uniswap-v3", name: "Uniswap", total24h: 10, total7d: 70, total30d: 300, total1y: 3_600, totalAllTime: 9_000 },
        { slug: "tether", name: "Tether", total24h: 40, total7d: 280, total30d: 1_200, total1y: 14_400, totalAllTime: 20_000 },
      ],
      totalDataChart: [
        [1704067200, 50],
        [1706745600, 60],
      ],
    };

    const revenueRaw = {
      protocols: [
        { slug: "uniswap-v3", name: "Uniswap", total24h: 2, total7d: 14, total30d: 60, total1y: 720, totalAllTime: 1_800 },
        { slug: "tether", name: "Tether", total24h: 30, total7d: 210, total30d: 900, total1y: 10_800, totalAllTime: 15_000 },
      ],
      totalDataChart: [
        [1704067200, 32],
        [1706745600, 40],
      ],
    };

    const holdersRaw = {
      protocols: [
        { slug: "uniswap-v3", name: "Uniswap", total24h: 0.5, total7d: 3.5, total30d: 15, total1y: 180, totalAllTime: 400 },
        { slug: "tether", name: "Tether", total24h: 0, total7d: 0, total30d: 0, total1y: 0, totalAllTime: 0 },
      ],
    };

    const payload = buildPayload({ feesRaw, revenueRaw, holdersRaw, protocolsRaw, topN: 300 });

    expect(payload.protocols.length).toBeGreaterThan(0);
    expect(payload.flow["1y"].global.links.length).toBeGreaterThan(0);

    const t = payload.windows["1y"].totals;
    expect(approxEqual(t.fees, 3_600 + 14_400)).toBe(true);
    expect(approxEqual(t.revenue, 720 + 10_800)).toBe(true);
    expect(approxEqual(t.holdersRevenue, 180)).toBe(true);

    // Invariants
    expect(approxEqual(t.fees, t.revenue + t.supplySidePlusOther)).toBe(true);
    expect(approxEqual(t.revenue, t.holdersRevenue + t.treasury)).toBe(true);

    const insights = payload.insights;
    const dexPremium = insights.categoryPremiums.find((c) => c.category === "DEX");
    expect(dexPremium).toBeTruthy();
    if (dexPremium) {
      expect(approxEqual(dexPremium.prWeighted, 5_000_000_000 / 720)).toBe(true);
      expect(approxEqual(dexPremium.pfWeighted, 5_000_000_000 / 3_600)).toBe(true);
    }

    const dexMix = insights.flowMix.find((c) => c.category === "DEX");
    expect(dexMix).toBeTruthy();
    if (dexMix) {
      expect(approxEqual(dexMix.holdersPct + dexMix.treasuryPct + dexMix.supplyPct, 1)).toBe(true);
    }

    expect(payload.tokens.length).toBeGreaterThan(0);
    const token = payload.tokens[0];
    expect(token.revenue_1y).toBeGreaterThan(0);
    expect(Array.isArray(payload.insights.undervaluedTokens)).toBe(true);
  });
});
