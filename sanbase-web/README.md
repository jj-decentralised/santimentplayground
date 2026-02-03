# Sanbase Econ Lab

Password-protected Sanbase (Santiment) “econ lab” dashboard: interactive historical time-series analysis (Explorer, correlations, lead/lag, regressions) plus precomputed econometric reference outputs.

## Local dev

```bash
cd sanbase-web
npm install
npm run dev
```

For full-stack local dev (Vercel functions + SPA), use Vercel CLI:

```bash
cd sanbase-web
vercel dev
```

## Environment variables (Vercel / server-side)

- `SANTIMENT_API_KEY`
- `SANBASE_DASH_PASSWORD`
- `SANBASE_AUTH_SIGNING_SECRET`

