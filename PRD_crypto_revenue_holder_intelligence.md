# Product Requirements Document (PRD)

## Document Control
- Product: Crypto Revenue, Valuation, and Holder Intelligence Terminal
- Version: 1.0
- Date: 2026-02-07
- Author: Product/Research
- Audience: Claude Code implementation team
- Quality target: Institutional financial-reporting parity (WSJ-like rigor and presentation)

## 1. Product Goal
Build a web platform that explains, with audit-grade transparency:
1. Where crypto venture revenue comes from.
2. How revenue quality compares to token valuation.
3. What token holders are doing on-chain.

## 2. Core Research Questions
1. What are the primary revenue avenues by venture, sector, and business model?
2. How do tokenized ventures compare with non-tokenized ventures on growth, margins, and concentration?
3. Are token-holder rights economically meaningful and realized in practice?
4. What holder behaviors correlate with valuation and revenue regime changes?

## 3. Scope
### 3.1 In Scope
1. Revenue ingestion and normalization from DeFiLlama Pro.
2. Token market data from CoinGecko Pro.
3. Holder distribution and behavior from Codex.io, Santiment, and Allium.
4. Multi-product venture aggregation with one or many token mappings.
5. Tokenized vs non-tokenized comparative analytics.
6. Institutional frontend with methodology and restatement transparency.
7. Downloadable data tables and chart-level source attribution.

### 3.2 Out of Scope (Phase 1)
1. Trading execution.
2. Portfolio order management.
3. Full-chain raw indexer build from scratch.
4. Forecasting models beyond descriptive and scenario analytics.

## 4. Users and Use Cases
1. Research analysts: quarterly and monthly crypto financial analysis.
2. Institutional investors: valuation sanity checks against revenue quality.
3. Founders/strategy teams: peer benchmarking by business model and holder profile.
4. Journalists/editors: evidence-linked charts and tables.

## 5. Success Metrics
1. Data freshness SLA: market and holder metrics <= 15 minutes lag; revenue <= 24 hours lag.
2. Coverage target: >= 200 ventures in first release.
3. Mapping confidence: >= 90% of top-100 revenue ventures with explicit venture-product-token mapping.
4. Analytical completeness: each venture page shows revenue, valuation, holder behavior, and rights profile.
5. Reliability: >= 99.5% successful daily pipeline runs.

## 6. Functional Requirements
### 6.1 Revenue Intelligence
1. Display total fees, protocol revenue, and token-holder revenue by venture and period.
2. Break down revenue by category, chain, and business model.
3. Show trend windows: 7D, 30D, 90D, 1Y, inception-to-date.

### 6.2 Tokenization Lens
1. Classify ventures as tokenized, non-tokenized, or hybrid.
2. Compare growth, margins, concentration, and volatility across classes.
3. Provide filterable ranked tables and downloadable exports.

### 6.3 Multi-Product Aggregation
1. Support venture with multiple products and a single token.
2. Support venture with multiple products and multiple tokens.
3. Aggregate product-line revenue to venture-level totals with no double counting.
4. Expose mapping provenance and confidence score.

### 6.4 Holder Intelligence
1. Show holder count trends, concentration, and cohort shifts.
2. Show exchange vs non-exchange holder dynamics.
3. Show whale/large-wallet participation and transfer behavior.
4. Show net wallet behavior segments (accumulation, distribution, dormant).

### 6.5 Rights Registry
1. Capture declared holder rights.
2. Classify rights type: fee share, buyback/burn, governance, utility, emissions-linked, other.
3. Track realization status: declared, implemented, observed, disputed.
4. Link evidence sources and confidence score.

### 6.6 Reporting and Trust
1. Every chart/table includes source badge and as-of timestamp.
2. Provide methodology pages with precise metric definitions.
3. Maintain public restatement log for revised historical metrics.

## 7. Non-Functional Requirements
1. Performance: page interactive time < 2.5s on broadband for key pages.
2. Availability: 99.9% frontend uptime monthly.
3. Security: encrypted key storage, server-side API key usage only.
4. Observability: pipeline run dashboards, API error budgets, alerting.
5. Accessibility: WCAG AA contrast and keyboard navigability.
6. Mobile parity: core analytics and tables usable on mobile.

## 8. Data Provider Strategy (Pro Keys + Maximum History)
### 8.1 Provider Roles
1. DeFiLlama Pro: fees/revenue/holders-revenue and protocol metadata.
2. CoinGecko Pro: price, market cap, FDV, circulating supply, metadata.
3. Codex.io: holder lists, concentration, token bars, wallet behavior signals.
4. Santiment Pro: holder distribution cohorts, top-holder metrics, market/behavior metrics.
5. Allium: custom SQL-grade chain analytics and reconciliation pipelines.

### 8.2 Historical Backfill Objective
1. Backfill each metric to earliest provider-supported timestamp.
2. Persist immutable raw payloads and normalized historical facts.
3. Recompute derived metrics for full history after taxonomy or mapping changes.

### 8.3 Historical Backfill Implementation
1. For each endpoint, perform `earliest_available_date` discovery by:
   1. Probing API with coarse date windows.
   2. Binary-searching for earliest non-empty response.
   3. Storing endpoint-level backfill boundary.
2. Run chunked backfills with provider-specific chunk size:
   1. Daily series: chunk by 90-365 days per request based on rate limits.
   2. Intraday series: chunk by 1-30 days based on cardinality.
3. Use async worker pools with adaptive throttle tied to observed response headers and failures.
4. Persist progress checkpoints per provider+endpoint+entity to allow resumable backfills.
5. Mark historical completeness status by venture and metric.

### 8.4 Rate Limit and Cost Controls
1. Token-bucket limiter per provider key.
2. Priority queue:
   1. Tier 1: top ventures and active dashboards.
   2. Tier 2: long-tail and archive backfills.
3. Cache immutable historical windows and avoid re-pulling unchanged periods.
4. Incremental pulls only for trailing update windows where revisions are likely.

### 8.5 Restatements and Reconciliation
1. Daily compare latest pulls against stored facts for trailing N days.
2. If revised values detected:
   1. Write new fact version.
   2. Update “current view” materialized table.
   3. Append restatement log row with reason and source.
3. Cross-source reconciliation checks:
   1. Revenue plausibility vs category peers.
   2. Holder concentration from Codex vs Santiment consistency thresholds.

## 9. Canonical Data Model
### 9.1 Core Entities
1. `venture`
2. `product_line`
3. `token`
4. `venture_product_map`
5. `venture_token_map`
6. `revenue_fact_daily`
7. `market_fact_daily`
8. `holder_fact_daily`
9. `rights_registry`
10. `restatement_log`
11. `source_lineage`

### 9.2 Example Table Definitions
```sql
create table venture (
  venture_id text primary key,
  name text not null,
  normalized_name text not null,
  business_model text not null,
  sector text not null,
  has_token boolean not null,
  tokenization_type text not null, -- tokenized | non_tokenized | hybrid
  status text not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table product_line (
  product_id text primary key,
  venture_id text not null references venture(venture_id),
  name text not null,
  category text not null, -- spot, perp, lend, staking, infra, etc.
  chain text,
  live_date date,
  end_date date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table token (
  token_id text primary key,
  symbol text not null,
  name text not null,
  chain text,
  contract_address text,
  coingecko_id text,
  codex_token_id text,
  is_primary boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table venture_token_map (
  venture_id text not null references venture(venture_id),
  token_id text not null references token(token_id),
  role text not null default 'primary', -- primary | secondary | legacy
  allocation_method text not null default 'venture_level',
  allocation_weight numeric,
  confidence_score numeric not null default 1.0,
  valid_from date not null,
  valid_to date,
  primary key (venture_id, token_id, valid_from)
);

create table revenue_fact_daily (
  date date not null,
  venture_id text not null references venture(venture_id),
  product_id text references product_line(product_id),
  chain text,
  fees_usd numeric,
  revenue_usd numeric,
  token_holder_revenue_usd numeric,
  source_provider text not null,
  source_metric text not null,
  source_as_of timestamptz not null,
  ingestion_run_id text not null,
  quality_flag text not null default 'ok',
  primary key (date, venture_id, product_id, source_provider, source_metric)
);

create table market_fact_daily (
  date date not null,
  token_id text not null references token(token_id),
  price_usd numeric,
  market_cap_usd numeric,
  fdv_usd numeric,
  circulating_supply numeric,
  source_provider text not null,
  source_as_of timestamptz not null,
  ingestion_run_id text not null,
  primary key (date, token_id, source_provider)
);

create table holder_fact_daily (
  date date not null,
  token_id text not null references token(token_id),
  holders_count numeric,
  top10_share numeric,
  top100_share numeric,
  exchange_holder_share numeric,
  whale_holder_share numeric,
  active_wallets numeric,
  source_provider text not null,
  source_as_of timestamptz not null,
  ingestion_run_id text not null,
  primary key (date, token_id, source_provider)
);
```

## 10. Metric Dictionary
1. `fees_usd`: gross fees generated by product or protocol.
2. `revenue_usd`: net protocol revenue after pass-through costs where applicable.
3. `token_holder_revenue_usd`: protocol value explicitly allocated to token holders.
4. `take_rate = revenue_usd / fees_usd`.
5. `mcap_to_revenue = market_cap_usd / annualized_revenue_usd`.
6. `fdv_to_revenue = fdv_usd / annualized_revenue_usd`.
7. `holder_yield = annualized_token_holder_revenue_usd / market_cap_usd`.
8. `holder_concentration_top10 = top10_share`.
9. `holder_growth_30d = (holders_t - holders_t-30d) / holders_t-30d`.
10. `rights_realization_score`: weighted score from declared rights vs observed on-chain implementation.

## 11. Mapping Rules (Critical)
1. Every revenue row maps first to `product_line`, then rolls to `venture`.
2. Tokens map at venture level by default.
3. Product-level token allocation only when explicit, with documented method.
4. If mapping uncertain, require `confidence_score < 1` and show warning badge.
5. No silent remapping: any mapping changes must create a dated new mapping row.
6. Historical remaps trigger full recomputation and restatement entries.

## 12. Frontend Specification
### 12.1 Design Direction
1. Financial newsroom aesthetic: restrained palette, serif headline option, data-forward typography.
2. Dense but readable tables with sticky headers and export controls.
3. Minimal decorative animation; emphasize credibility and legibility.

### 12.2 Pages
1. Home Dashboard
2. Revenue Atlas
3. Token vs Non-Token Compare
4. Venture Detail
5. Holder Intelligence Lab
6. Rights Registry
7. Methodology and Restatements

### 12.3 Standard UI Components
1. Time range selector with as-of badge.
2. Source badge list per visualization.
3. Confidence and coverage badges.
4. Export controls: CSV/JSON/PNG.
5. Drill-through from venture to product and token.

### 12.4 Venture Detail Layout
1. Header summary: venture, classification, latest revenue/valuation snapshot.
2. Revenue panel: product-line decomposition and historical trend.
3. Valuation panel: price, mcap, fdv, multiples.
4. Holder panel: concentration, cohort trend, exchange share.
5. Rights panel: declared rights, evidence links, realization status.
6. Footnotes panel: methodology and data caveats.

## 13. Backend and Data Architecture
### 13.1 Stack (recommended)
1. Ingestion workers: Python or Node jobs with queue orchestration.
2. Storage: Postgres for warehouse + object storage for raw payload snapshots.
3. API layer: typed REST or GraphQL for frontend aggregates.
4. Cache: Redis or materialized views for heavy ranking endpoints.

### 13.2 Data Flow
1. Fetch raw provider responses and store immutable raw blobs.
2. Normalize to canonical entities and facts.
3. Run validation checks and lineage assignment.
4. Build aggregate marts and cached API views.
5. Serve frontend with precomputed slices for fast load.

### 13.3 Scheduler
1. Intraday jobs every 5-15 minutes for market and holder data.
2. Daily close jobs for revenue and reconciliation.
3. Weekly full consistency scan and completeness report.

## 14. API Contracts (Internal)
1. `GET /api/v1/dashboard/overview?range=30d`
2. `GET /api/v1/revenue/atlas?range=1y&sector=...&tokenized=...`
3. `GET /api/v1/ventures/{venture_id}/summary?range=1y`
4. `GET /api/v1/ventures/{venture_id}/products?range=1y`
5. `GET /api/v1/tokens/{token_id}/holders?range=1y`
6. `GET /api/v1/rights/{token_id}`
7. `GET /api/v1/methodology/metrics`
8. `GET /api/v1/restatements?since=...`

## 15. Data Quality Framework
1. Schema validation on every pull.
2. Null and spike detection for every metric series.
3. Cross-source consistency checks for holder concentration and supply metrics.
4. Automated quarantine for suspicious rows.
5. Human-review queue for unresolved anomalies.

## 16. Security and Compliance
1. API keys encrypted at rest and in transit.
2. No provider keys exposed to client/browser.
3. RBAC for internal admin and mapping override tools.
4. Audit logs for mapping changes and manual overrides.

## 17. Delivery Plan
### 17.1 Phase 0 (1-2 weeks)
1. Finalize taxonomy and metric definitions.
2. Build canonical schema and ingestion scaffolding.
3. Complete top-50 venture mapping draft.

### 17.2 Phase 1 MVP (4-6 weeks)
1. Implement full ingestion for core endpoints.
2. Backfill maximum history for top-200 ventures/tokens.
3. Ship Home, Revenue Atlas, Token vs Non-Token, Venture Detail.
4. Publish methodology and restatement pages.

### 17.3 Phase 2 (3-5 weeks)
1. Expand holder behavior analytics and cohort intelligence.
2. Add Rights Registry confidence workflow.
3. Add alerts and watchlists.

## 18. Acceptance Criteria (must pass before launch)
1. For top-100 ventures, all pages render with no missing critical metrics.
2. At least 95% of displayed values have source lineage and as-of timestamps.
3. Maximum-history backfill status visible per provider and metric.
4. Mapping edits create restatement entries and historical recomputation.
5. End-user can export any table and replicate values from documented formulas.
6. Page performance and accessibility targets are met.

## 19. Open Decisions
1. Exact venture universe definition for initial release.
2. Priority chains and sectors for deep coverage.
3. Rights scoring weights and governance policy.
4. Exact refresh frequencies by plan quota.

## 20. Claude Code Handoff Prompt
Use this directly in Claude Code:

```text
Implement the attached PRD exactly. Build a production-ready web application with:
1) canonical warehouse schema,
2) provider ingestion and maximum historical backfill jobs,
3) mapping system for venture/product/token aggregation,
4) API layer and frontend pages,
5) methodology and restatement transparency.

Key constraints:
- Assume Pro API keys for DeFiLlama, CoinGecko, Santiment, Codex.io, and Allium.
- Backfill each endpoint to earliest available provider-supported date.
- Use resumable chunked backfills with adaptive rate limiting and progress checkpoints.
- Expose completeness and confidence metadata in UI and API.
- Maintain strict source lineage for every chart/table cell.

Deliverables:
1) repo structure and setup docs,
2) database migrations,
3) ingestion workers and schedulers,
4) typed API endpoints,
5) production frontend pages with exports,
6) test suite (unit + integration + data quality),
7) runbook for operations and restatements.
```

