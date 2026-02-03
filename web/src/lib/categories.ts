export const CATEGORY_ORDER = [
  "Stablecoin/RWA",
  "L1/L2",
  "DEX",
  "Derivatives",
  "Lending",
  "Staking/LST",
  "Infra",
  "NFT/Gaming",
  "Other",
] as const;

export type Category = (typeof CATEGORY_ORDER)[number];

export function categoryColor(category: string): string {
  const c = category;
  if (c === "Stablecoin/RWA") return "#1D4ED8";
  if (c === "L1/L2") return "#0F172A";
  if (c === "DEX") return "#0F766E";
  if (c === "Derivatives") return "#C2410C";
  if (c === "Lending") return "#15803D";
  if (c === "Staking/LST") return "#6D28D9";
  if (c === "Infra") return "#334155";
  if (c === "NFT/Gaming") return "#BE123C";
  return "#6B7280";
}
