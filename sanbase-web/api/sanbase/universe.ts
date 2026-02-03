import type { VercelRequest, VercelResponse } from "@vercel/node";
import { requireAuth } from "../_lib/auth";
import { json } from "../_lib/http";
import { fetchUniverse } from "../_lib/sanbase";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const auth = requireAuth(req);
  if (!auth.ok) {
    json(res, 401, { ok: false, error: "unauthorized" });
    return;
  }

  const rankMetric = typeof req.query?.rankMetric === "string" ? req.query.rankMetric : "marketcap_usd";
  const topNRaw = typeof req.query?.topN === "string" ? Number(req.query.topN) : typeof req.query?.topN === "number" ? req.query.topN : 100;
  const topN = Number.isFinite(topNRaw) ? Math.max(1, Math.min(500, Math.floor(topNRaw))) : 100;

  try {
    const projects = await fetchUniverse({ rankMetric, topN });
    res.setHeader("Cache-Control", "public, s-maxage=21600, stale-while-revalidate=86400");
    json(res, 200, { asOf: new Date().toISOString(), rankMetric, topN, projects });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    json(res, 502, { ok: false, error: msg });
  }
}

