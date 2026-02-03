import type { VercelRequest, VercelResponse } from "@vercel/node";
import { requireAuth } from "../_lib/auth";
import { json, readJsonBody } from "../_lib/http";
import { fetchTimeseries, type TimeseriesRequest } from "../_lib/sanbase";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const auth = requireAuth(req);
  if (!auth.ok) {
    json(res, 401, { ok: false, error: "unauthorized" });
    return;
  }

  if (req.method !== "POST") {
    json(res, 405, { ok: false, error: "method_not_allowed" }, { Allow: "POST" });
    return;
  }

  const body = await readJsonBody<Partial<TimeseriesRequest>>(req);
  const metric = typeof body.metric === "string" ? body.metric.trim() : "";
  const slugs = Array.isArray(body.slugs) ? body.slugs.filter((s) => typeof s === "string") : [];
  const from = typeof body.from === "string" ? body.from : "";
  const to = typeof body.to === "string" ? body.to : "";
  const interval = typeof body.interval === "string" ? body.interval : "1d";
  const aggregation = typeof body.aggregation === "string" ? body.aggregation : undefined;

  if (!metric || slugs.length === 0 || !from || !to) {
    json(res, 400, { ok: false, error: "missing_required_fields" });
    return;
  }

  try {
    const request: TimeseriesRequest = { metric, slugs, from, to, interval, aggregation };
    const series = await fetchTimeseries(request);
    res.setHeader("Cache-Control", "public, s-maxage=3600, stale-while-revalidate=86400");
    json(res, 200, { asOf: new Date().toISOString(), request, series });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    json(res, 502, { ok: false, error: msg });
  }
}

