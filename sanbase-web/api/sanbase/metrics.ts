import type { VercelRequest, VercelResponse } from "@vercel/node";
import { requireAuth } from "../_lib/auth";
import { json } from "../_lib/http";
import { fetchAvailableMetrics } from "../_lib/sanbase";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const auth = requireAuth(req);
  if (!auth.ok) {
    json(res, 401, { ok: false, error: "unauthorized" });
    return;
  }

  const refresh = req.query?.refresh === "1" || req.query?.refresh === 1;
  try {
    const metrics = await fetchAvailableMetrics();
    res.setHeader("Cache-Control", refresh ? "no-store" : "public, s-maxage=86400, stale-while-revalidate=86400");
    json(res, 200, { asOf: new Date().toISOString(), metrics });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    json(res, 502, { ok: false, error: msg });
  }
}

