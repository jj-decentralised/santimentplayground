import type { VercelRequest, VercelResponse } from "@vercel/node";
import * as crypto from "crypto";

const COOKIE_NAME = "sanbase_auth";

type AuthTokenPayload = {
  v: 1;
  iat: number; // epoch ms
  exp: number; // epoch ms
};

function base64urlEncode(buf: Buffer): string {
  return buf
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function base64urlDecode(str: string): Buffer {
  const s = str.replace(/-/g, "+").replace(/_/g, "/");
  const pad = s.length % 4 === 0 ? "" : "=".repeat(4 - (s.length % 4));
  return Buffer.from(s + pad, "base64");
}

function timingSafeEqual(a: string, b: string): boolean {
  const aBuf = Buffer.from(a);
  const bBuf = Buffer.from(b);
  if (aBuf.length !== bBuf.length) return false;
  return crypto.timingSafeEqual(aBuf, bBuf);
}

function hmacSha256Base64url(secret: string, data: string): string {
  const h = crypto.createHmac("sha256", secret);
  h.update(data, "utf8");
  return base64urlEncode(h.digest());
}

export function signAuthToken(secret: string, payload: AuthTokenPayload): string {
  const json = JSON.stringify(payload);
  const body = base64urlEncode(Buffer.from(json, "utf8"));
  const sig = hmacSha256Base64url(secret, body);
  return `${body}.${sig}`;
}

export function verifyAuthToken(secret: string, token: string): AuthTokenPayload | null {
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;
  const expected = hmacSha256Base64url(secret, body);
  if (!timingSafeEqual(expected, sig)) return null;

  try {
    const payload = JSON.parse(base64urlDecode(body).toString("utf8")) as AuthTokenPayload;
    if (!payload || payload.v !== 1) return null;
    if (!Number.isFinite(payload.exp) || Date.now() > payload.exp) return null;
    return payload;
  } catch {
    return null;
  }
}

function parseCookieHeader(header: string | undefined): Record<string, string> {
  if (!header) return {};
  const out: Record<string, string> = {};
  for (const part of header.split(";")) {
    const [kRaw, ...vParts] = part.trim().split("=");
    if (!kRaw) continue;
    out[kRaw] = vParts.join("=");
  }
  return out;
}

export function getAuthCookie(req: VercelRequest): string | null {
  const cookies = parseCookieHeader(req.headers.cookie);
  const v = cookies[COOKIE_NAME];
  return typeof v === "string" && v.length > 0 ? v : null;
}

export function requireAuth(req: VercelRequest): { ok: true } | { ok: false; reason: string } {
  const secret = (process.env.SANBASE_AUTH_SIGNING_SECRET ?? "").trim();
  if (!secret) return { ok: false, reason: "server_misconfigured" };
  const token = getAuthCookie(req);
  if (!token) return { ok: false, reason: "missing_cookie" };
  const payload = verifyAuthToken(secret, token);
  if (!payload) return { ok: false, reason: "invalid_or_expired" };
  return { ok: true };
}

export function setAuthCookie(res: VercelResponse, token: string, maxAgeSeconds: number) {
  const parts = [
    `${COOKIE_NAME}=${token}`,
    `Max-Age=${maxAgeSeconds}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
  ];
  if (process.env.NODE_ENV === "production") parts.push("Secure");
  res.setHeader("Set-Cookie", parts.join("; "));
}

export function clearAuthCookie(res: VercelResponse) {
  const parts = [`${COOKIE_NAME}=`, "Max-Age=0", "Path=/", "HttpOnly", "SameSite=Lax"];
  if (process.env.NODE_ENV === "production") parts.push("Secure");
  res.setHeader("Set-Cookie", parts.join("; "));
}

export function verifyPassword(candidate: string, expected: string): boolean {
  // Avoid trivial timing leaks for wrong-length inputs.
  const a = Buffer.from(candidate, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}
