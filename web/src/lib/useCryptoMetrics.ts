import { useCallback, useEffect, useMemo, useState } from "react";
import type { CryptoMetricsPayload } from "./types";

type State =
  | { status: "loading"; data: null; error: null }
  | { status: "error"; data: null; error: string }
  | { status: "ready"; data: CryptoMetricsPayload; error: null };

const LOCAL_CACHE_KEY = "crypto_metrics_cache_v1";
const CACHE_TTL_MS = 6 * 60 * 60 * 1000;

export function useCryptoMetrics() {
  const [state, setState] = useState<State>({ status: "loading", data: null, error: null });

  const refresh = useCallback(async (force = false, silent = false) => {
    try {
      if (!silent) setState({ status: "loading", data: null, error: null });
      const url = new URL("/api/crypto-metrics", window.location.origin);
      if (force) url.searchParams.set("refresh", "1");
      const res = await fetch(url.toString(), { headers: { accept: "application/json" } });
      if (!res.ok) {
        const text = await res.text().catch(() => "");
        throw new Error(`API error (${res.status}): ${text || res.statusText}`);
      }
      const json = (await res.json()) as CryptoMetricsPayload;
      try {
        localStorage.setItem(LOCAL_CACHE_KEY, JSON.stringify({ at: Date.now(), data: json }));
      } catch {
        // ignore storage failures
      }
      setState({ status: "ready", data: json, error: null });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (silent) {
        setState((prev) => (prev.status === "ready" ? prev : { status: "error", data: null, error: msg }));
      } else {
        setState({ status: "error", data: null, error: msg });
      }
    }
  }, []);

  useEffect(() => {
    let cached: CryptoMetricsPayload | null = null;
    try {
      const raw = localStorage.getItem(LOCAL_CACHE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (
          parsed?.data &&
          parsed?.data?.tokens &&
          typeof parsed?.at === "number" &&
          Date.now() - parsed.at < CACHE_TTL_MS
        ) {
          cached = parsed.data as CryptoMetricsPayload;
        }
      }
    } catch {
      cached = null;
    }
    if (cached) {
      setState({ status: "ready", data: cached, error: null });
      void refresh(false, true);
    } else {
      void refresh(false);
    }
  }, [refresh]);

  return useMemo(
    () => ({
      ...state,
      refresh,
    }),
    [state, refresh],
  );
}
