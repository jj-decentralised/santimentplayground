import { describe, expect, it } from "vitest";
import { classify } from "../api/_lib/classify";

describe("classify", () => {
  it("classifies base layers", () => {
    expect(classify("ethereum")).toBe("L1/L2");
    expect(classify("solana")).toBe("L1/L2");
  });

  it("classifies stablecoin rails", () => {
    expect(classify("tether")).toBe("Stablecoin/RWA");
    expect(classify("ethena-usde")).toBe("Stablecoin/RWA");
  });

  it("classifies DEXes and derivatives", () => {
    expect(classify("uniswap-v3")).toBe("DEX");
    expect(classify("hyperliquid")).toBe("Derivatives");
  });
});

