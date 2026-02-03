import type { VercelRequest, VercelResponse } from "@vercel/node";
import { requireAuth } from "../_lib/auth";
import { json } from "../_lib/http";
import { readFile } from "fs/promises";
import * as path from "path";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const auth = requireAuth(req);
  if (!auth.ok) {
    json(res, 401, { ok: false, error: "unauthorized" });
    return;
  }

  try {
    const filePath = path.join(process.cwd(), "public", "precomputed", "index.json");
    const raw = await readFile(filePath, "utf8");
    res.setHeader("Cache-Control", "public, s-maxage=21600, stale-while-revalidate=86400");
    json(res, 200, JSON.parse(raw));
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    json(res, 404, { ok: false, error: "missing_precomputed_index", detail: msg });
  }
}
