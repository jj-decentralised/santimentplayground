export type WindowKey = "24h" | "7d" | "30d" | "1y" | "allTime";

export type SankeyGraph = {
  nodes: Array<{ id: string }>;
  links: Array<{ source: string; target: string; value: number }>;
};

export type WindowTotals = {
  fees: number;
  revenue: number;
  holdersRevenue: number;
  supplySidePlusOther: number;
  treasury: number;
  takeRate: number;
  holdersShare: number;
  protocolCount: number;
};

export type CategoryRow = {
  category: string;
  fees: number;
  revenue: number;
  holdersRevenue: number;
  supplySidePlusOther: number;
  treasury: number;
  takeRate: number;
  holdersShare: number;
  shareRevenue: number;
  shareFees: number;
};

export type ProtocolRow = {
  slug: string;
  name: string;
  defillamaCategory?: string | null;
  category: string;
  chains?: string[];
  revenue_1y: number;
  fees_1y: number;
  holdersRevenue_1y: number;
  takeRate_1y: number;
  marketCap?: number | null;
  pr?: number | null;
  pf?: number | null;
};

export type TokenRow = {
  tokenKey: string;
  tokenName: string;
  symbol?: string | null;
  geckoId?: string | null;
  category: string;
  categories: string[];
  protocols: Array<{ slug: string; name: string }>;
  revenue_1y: number;
  fees_1y: number;
  holdersRevenue_1y: number;
  treasury_1y: number;
  supplySidePlusOther_1y: number;
  takeRate_1y: number;
  marketCap?: number | null;
  pr?: number | null;
  pf?: number | null;
  revenue_30d: number;
  revenue_30d_annualized: number;
  growth_annualized: number;
  undervalueScore?: number | null;
};

export type ScatterPoint = {
  slug: string;
  name: string;
  category: string;
  revenue_1y: number;
  fees_1y: number;
  takeRate_1y: number;
  holdersRevenue_1y: number;
  holdersShare_1y: number;
  supplyShare_1y: number;
  marketCap?: number | null;
  pr?: number | null;
  pf?: number | null;
};

export type CategoryTotals = {
  category: string;
  fees: number;
  revenue: number;
  holdersRevenue: number;
  supplySidePlusOther: number;
  treasury: number;
};

export type CategoryPremiums = {
  category: string;
  prWeighted: number;
  prMedian: number;
  pfWeighted: number;
  pfMedian: number;
};

export type FlowMixRow = {
  category: string;
  capturePct: number;
  holdersPct: number;
  treasuryPct: number;
  supplyPct: number;
};

export type DistributionRow = {
  category: string;
  stats: [number, number, number, number, number];
};

export type Insights = {
  categoryTotals: CategoryTotals[];
  categoryPremiums: CategoryPremiums[];
  flowMix: FlowMixRow[];
  topLeaders: {
    revenue: { category: string; value: number } | null;
    holdersRevenue: { category: string; value: number } | null;
    supplySidePlusOther: { category: string; value: number } | null;
    prWeighted: { category: string; value: number } | null;
    prMedian: { category: string; value: number } | null;
    pfWeighted: { category: string; value: number } | null;
    pfMedian: { category: string; value: number } | null;
  };
  distributions: {
    pr: DistributionRow[];
    pf: DistributionRow[];
  };
  undervaluedTokens: Array<{
    tokenKey: string;
    tokenName: string;
    symbol: string | null;
    category: string;
    pr: number | null;
    pf: number | null;
    revenue_1y: number;
    growth_annualized: number;
    takeRate_1y: number;
    score: number | null;
  }>;
};

export type CryptoMetricsPayload = {
  asOf: string;
  windows: Record<WindowKey, { totals: WindowTotals; byCategory: CategoryRow[] }>;
  flow: Record<WindowKey, { global: SankeyGraph; byCategory: SankeyGraph }>;
  protocols: ProtocolRow[];
  tokens: TokenRow[];
  scatter: { points: ScatterPoint[]; coverage: Record<string, number> };
  trend: Array<{ month: string; fees: number; revenue: number }>;
  notes: string[];
  insights: Insights;
};

export type PipelineAvailability = { status: "ok" | "missing" | "error"; reason?: string };

export type PipelineSeriesPoint = { date: string; value: number };

export type PipelineTotals = Record<WindowKey, number>;

export type PipelineResult = {
  id: string;
  label: string;
  units: string;
  series: PipelineSeriesPoint[];
  breakdown?: Record<string, PipelineSeriesPoint[]>;
  totals?: PipelineTotals;
  notes?: string[];
  availability: PipelineAvailability;
};

export type ProtocolProfile = {
  asOf: string;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  gecko_id: string | null;
  url: string | null;
  twitter: string | null;
  methodologyURL: string | null;
  methodology: string | null;
  availableDataTypes: string[];
  totals: Record<string, Record<WindowKey, number | null>>;
  marketCap: number | null;
  marketCapSource: string | null;
  series: {
    fees: PipelineSeriesPoint[];
    revenue: PipelineSeriesPoint[];
    holdersRevenue: PipelineSeriesPoint[];
    supplySidePlusOther: PipelineSeriesPoint[];
    treasury: PipelineSeriesPoint[];
    captureRatio: PipelineSeriesPoint[];
    holdersShare: PipelineSeriesPoint[];
    byType: Record<string, PipelineSeriesPoint[]>;
  };
  pipelines: PipelineResult[];
  breakdown: {
    fees: Record<string, PipelineSeriesPoint[]>;
    revenue: Record<string, PipelineSeriesPoint[]>;
  };
  notes: string[];
};
