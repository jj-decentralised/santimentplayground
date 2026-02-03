export type Summary = {
  generatedAt?: string;
  protocolCount?: number;
  rightsCount?: number;
  buybackCount?: number;
  window?: { days?: number; start?: string; end?: string };
  categoryBreakdown?: Array<{
    category: string;
    revenue_365d: number;
    fees_365d: number;
    volume_365d: number;
  }>;
  topRevenueProtocols?: Array<{
    slug: string;
    name: string;
    revenue_365d: number;
    rights_category?: string;
  }>;
  topHolderRevenueProtocols?: Array<{
    slug: string;
    name: string;
    holders_revenue_365d: number;
    rights_category?: string;
  }>;
};

export type CorrelationRow = {
  metric: string;
  label: string;
  point_biserial?: number | null;
  spearman?: number | null;
  t_stat?: number | null;
  p_value?: number | null;
  cohens_d?: number | null;
  n_rights?: number;
  n_control?: number;
};

export type ProtocolRow = {
  slug: string;
  name: string;
  symbol?: string;
  category?: string;
  rights_category?: string;
  rights_explanation?: string;
  mcap?: number;
  tvl_avg_365d?: number;
  fees_365d?: number;
  revenue_365d?: number;
  holders_revenue_365d?: number;
  volume_365d?: number;
  has_holder_rights?: boolean;
  has_buyback_burn?: boolean;
  gecko_id?: string;
};

export type BurnEvent = {
  date: string;
  burned?: number;
  label?: string;
};

export type PricePoint = {
  date: string;
  price: number;
};

export type BurnPayload = { slug: string; events: BurnEvent[] };
export type PricePayload = { gecko_id: string; prices: PricePoint[] };
