import { describe, expect, it } from "vitest";
import { signAuthToken, verifyAuthToken, verifyPassword } from "../api/_lib/auth";

describe("auth", () => {
  it("signAuthToken/verifyAuthToken roundtrip", () => {
    const secret = "test-secret";
    const now = Date.now();
    const token = signAuthToken(secret, { v: 1, iat: now, exp: now + 60_000 });
    const payload = verifyAuthToken(secret, token);
    expect(payload?.v).toBe(1);
    expect(payload?.iat).toBe(now);
  });

  it("verifyAuthToken rejects expired token", () => {
    const secret = "test-secret";
    const now = Date.now();
    const token = signAuthToken(secret, { v: 1, iat: now, exp: now - 1 });
    expect(verifyAuthToken(secret, token)).toBeNull();
  });

  it("verifyAuthToken rejects tampering", () => {
    const secret = "test-secret";
    const now = Date.now();
    const token = signAuthToken(secret, { v: 1, iat: now, exp: now + 60_000 });
    const tampered = token.replace(/\./, ".x");
    expect(verifyAuthToken(secret, tampered)).toBeNull();
  });

  it("verifyPassword", () => {
    expect(verifyPassword("abc", "abc")).toBe(true);
    expect(verifyPassword("abc", "abd")).toBe(false);
    expect(verifyPassword("abc", "abcd")).toBe(false);
  });
});

