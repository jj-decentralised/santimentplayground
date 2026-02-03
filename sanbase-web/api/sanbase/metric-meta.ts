import type { VercelRequest, VercelResponse } from "@vercel/node";
import { requireAuth } from "../_lib/auth";
import { json } from "../_lib/http";
import { fetchMetricMeta } from "../_lib/sanbase";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const auth = requireAuth(req);
  if (!auth.ok) {
    json(res, 401, { ok: false, error: "unauthorized" });
    return;
  }

  const metric = typeof req.query?.metric === "string" ? req.query.metric : "";
  if (!metric) {
    json(res, 400, { ok: false, error: "missing_metric" });
    return;
  }

  try {
    const meta = await fetchMetricMeta(metric);
    res.setHeader("Cache-Control", "public, s-maxage=21600, stale-while-revalidate=86400");
    json(res, 200, { asOf: new Date().toISOString(), metric, meta });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    json(res, 502, { ok: false, error: msg });
  }
}

