import { useEffect, useMemo, useState } from "react";
import type { ProtocolProfile } from "./types";

type State =
  | { status: "idle"; data: null; error: null }
  | { status: "loading"; data: null; error: null }
  | { status: "error"; data: null; error: string }
  | { status: "ready"; data: ProtocolProfile; error: null };

const memoryCache = new Map<string, { at: number; data: ProtocolProfile }>();
const CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const storageKey = (slug: string, range: string) => `protocol_profile_${slug}_${range}_v1`;

export function useProtocolProfile(slug: string | null, range: "1y" | "2y" | "all" = "2y") {
  const [state, setState] = useState<State>({ status: "idle", data: null, error: null });

  useEffect(() => {
    if (!slug) {
      setState({ status: "idle", data: null, error: null });
      return;
    }

    const cacheKey = `${slug}|${range}`;
    const cached = memoryCache.get(cacheKey);
    if (cached && Date.now() - cached.at < CACHE_TTL_MS) {
      setState({ status: "ready", data: cached.data, error: null });
      return;
    }

    let cancelled = false;
    const url = new URL("/api/protocol", window.location.origin);
    url.searchParams.set("slug", slug);
    url.searchParams.set("range", range);

    const readLocal = () => {
      try {
        const raw = localStorage.getItem(storageKey(slug, range));
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        if (parsed?.data && typeof parsed?.at === "number" && Date.now() - parsed.at < CACHE_TTL_MS) {
          return parsed.data as ProtocolProfile;
        }
      } catch {
        return null;
      }
      return null;
    };

    const local = readLocal();
    const hadLocal = Boolean(local);
    if (local) {
      memoryCache.set(cacheKey, { at: Date.now(), data: local });
      setState({ status: "ready", data: local, error: null });
    } else {
      setState({ status: "loading", data: null, error: null });
    }

    fetch(url.toString(), { headers: { accept: "application/json" } })
      .then(async (res) => {
        if (!res.ok) throw new Error(`API error (${res.status}): ${await res.text().catch(() => res.statusText)}`);
        return (await res.json()) as ProtocolProfile;
      })
      .then((data) => {
        if (cancelled) return;
        memoryCache.set(cacheKey, { at: Date.now(), data });
        try {
          localStorage.setItem(storageKey(slug, range), JSON.stringify({ at: Date.now(), data }));
        } catch {
          // ignore storage failures
        }
        setState({ status: "ready", data, error: null });
      })
      .catch((err) => {
        if (cancelled) return;
        const msg = err instanceof Error ? err.message : String(err);
        if (hadLocal) return;
        setState({ status: "error", data: null, error: msg });
      });

    return () => {
      cancelled = true;
    };
  }, [slug, range]);

  return useMemo(() => state, [state]);
}
