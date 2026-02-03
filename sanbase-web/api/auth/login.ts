import type { VercelRequest, VercelResponse } from "@vercel/node";
import { json, readJsonBody } from "../_lib/http";
import { setAuthCookie, signAuthToken, verifyPassword } from "../_lib/auth";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== "POST") {
    json(res, 405, { ok: false, error: "method_not_allowed" }, { Allow: "POST" });
    return;
  }

  const password = (process.env.SANBASE_DASH_PASSWORD ?? "").trim();
  const secret = (process.env.SANBASE_AUTH_SIGNING_SECRET ?? "").trim();
  if (!password || !secret) {
    json(res, 500, { ok: false, error: "server_misconfigured" });
    return;
  }

  const body = await readJsonBody<{ password?: string }>(req);
  const candidate = typeof body.password === "string" ? body.password : "";

  if (!candidate || !verifyPassword(candidate, password)) {
    json(res, 401, { ok: false, error: "invalid_password" });
    return;
  }

  const now = Date.now();
  const maxAgeSeconds = 60 * 60 * 24 * 7;
  const token = signAuthToken(secret, { v: 1, iat: now, exp: now + maxAgeSeconds * 1000 });
  setAuthCookie(res, token, maxAgeSeconds);
  json(res, 200, { ok: true });
}

