# Holder Rights Whitepaper Site

Editorial whitepaper site built with Next.js. It renders the protocol-universe holder rights analysis produced by the pipeline in the repo root.

## Setup

```bash
npm install
npm run dev
```

## Data Contract

The site reads JSON from `public/data`:

- `summary.json`
- `correlations.json`
- `protocols.json`
- `burn_events/{slug}.json`
- `price_series/{gecko_id}.json`

The pipeline script `scripts/holder_rights_pipeline.py` writes these files to
`output/holder_rights/site_data` and copies them into `public/data` automatically
when this app exists.
