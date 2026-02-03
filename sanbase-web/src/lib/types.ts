export type SanbaseProject = { slug: string; name: string; ticker: string | null };

export type UniverseResponse = {
  asOf: string;
  rankMetric: string;
  topN: number;
  projects: SanbaseProject[];
};

export type MetricsResponse = {
  asOf: string;
  metrics: string[];
};

export type MetricMeta = {
  docsLink?: string | null;
  minInterval?: string | null;
  defaultAggregation?: string | null;
  availableAggregations?: string[] | null;
  availableSince?: string | null;
  lastDatetimeComputedAt?: string | null;
};

export type MetricMetaResponse = {
  asOf: string;
  metric: string;
  meta: MetricMeta;
};

export type TimeseriesRequest = {
  metric: string;
  slugs: string[];
  from: string;
  to: string;
  interval: string;
  aggregation?: string;
};

export type TimeseriesResponse = {
  asOf: string;
  request: TimeseriesRequest;
  series: Record<string, Array<[string, number]>>;
};

export type PrecomputedDatasetInfo = {
  path: string;
  source: string;
  rowCount?: number | null;
  columns?: string[];
  error?: string;
};

export type PrecomputedIndex = {
  generatedAt: string;
  datasets: Record<string, PrecomputedDatasetInfo>;
};

