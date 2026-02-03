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

const BASE_LAYERS = new Set([
  "bitcoin",
  "ethereum",
  "solana",
  "tron",
  "binancecoin",
  "bsc",
  "avalanche",
  "arbitrum",
  "optimism",
  "base",
  "polygon",
  "fantom",
  "cosmoshub",
  "near",
  "aptos",
  "sui",
  "sei",
  "linea",
  "zksync",
  "scroll",
  "mantle",
  "immutable",
]);

const STABLE_KEYWORDS = [
  "usd",
  "usdt",
  "usdc",
  "dai",
  "tether",
  "circle",
  "usde",
  "fdusd",
  "pyusd",
  "usdn",
  "usdk",
  "usdj",
  "usda",
  "usdb",
  "usdy",
  "usyc",
  "buidl",
  "ondo",
  "ethena",
  "tether-gold",
  "gold",
];

const DEX_KEYWORDS = [
  "swap",
  "dex",
  "amm",
  "uniswap",
  "curve",
  "sushiswap",
  "pancakeswap",
  "aerodrome",
  "orca",
  "jupiter-aggregator",
  "raydium",
  "trader-joe",
];

const DERIV_KEYWORDS = ["perp", "deriv", "dydx", "gmx", "hyperliquid", "aevo", "synthetix"];

const LEND_KEYWORDS = ["lend", "lending", "aave", "compound", "morpho", "maple", "spark", "venus", "justlend", "benqi"];

const STAKING_KEYWORDS = ["staked", "staking", "lido", "rocket", "steth", "reth", "cbeth", "frxeth", "lst"];

const INFRA_KEYWORDS = ["chainlink", "oracle", "bridge", "messaging", "ccip", "layerzero"];

const NFT_GAMING_KEYWORDS = ["nft", "opensea", "blur", "magiceden", "axi", "immutable", "game"];

function includesAny(haystack: string, needles: string[]): boolean {
  return needles.some((n) => haystack.includes(n));
}

export function classify(slug: string): Category {
  const s = (slug ?? "").toLowerCase();
  if (!s) return "Other";
  if (BASE_LAYERS.has(s)) return "L1/L2";
  if (includesAny(s, STABLE_KEYWORDS)) return "Stablecoin/RWA";
  if (includesAny(s, DEX_KEYWORDS)) return "DEX";
  if (includesAny(s, DERIV_KEYWORDS)) return "Derivatives";
  if (includesAny(s, LEND_KEYWORDS)) return "Lending";
  if (includesAny(s, STAKING_KEYWORDS)) return "Staking/LST";
  if (includesAny(s, INFRA_KEYWORDS)) return "Infra";
  if (includesAny(s, NFT_GAMING_KEYWORDS)) return "NFT/Gaming";
  return "Other";
}

