# Crypto Revenue Flow + Valuation Dashboard

Single-page React dashboard (Vite) + Vercel serverless API.

## Local dev

Install deps:

```bash
cd web
npm install
```

Frontend only:

```bash
npm run dev
```

Full stack locally (recommended): use Vercel CLI to run functions + static site.

```bash
cd web
vercel dev
```

## Environment variables

Set these in your shell or in Vercel project settings:

- `DEFILLAMA_API_KEY` (recommended; uses pro API key-in-path)
- `COINGECKO_API_KEY` (recommended; enables better market cap joins)
- `COINGECKO_API_TIER=pro` (optional)

## Deploy (claimable preview)

```bash
bash /Users/joel-research/.codex/skills/vercel-deploy/scripts/deploy.sh web
```

The deploy script prints a Preview URL and a Claim URL.

