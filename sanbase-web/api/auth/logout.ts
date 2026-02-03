import type { VercelRequest, VercelResponse } from "@vercel/node";
import { clearAuthCookie } from "../_lib/auth";
import { json } from "../_lib/http";

export default function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== "POST") {
    json(res, 405, { ok: false, error: "method_not_allowed" }, { Allow: "POST" });
    return;
  }
  clearAuthCookie(res);
  json(res, 200, { ok: true });
}

