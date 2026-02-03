from __future__ import annotations

import math
import os
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import date, datetime, timezone
from pathlib import Path
from typing import Dict, Iterable, List, Optional, Tuple

import pandas as pd
import requests

from defillama.http import RateLimiter, fetch_json

DEFAULT_BASE_URL = "https://api.coingecko.com/api/v3"
PRO_BASE_URL = "https://pro-api.coingecko.com/api/v3"


def _api_tier() -> str:
    return (os.getenv("COINGECKO_API_TIER") or "").strip().lower()


def _base_url() -> str:
    override = os.getenv("COINGECKO_API_BASE")
    if override:
        return override.rstrip("/")
    tier = _api_tier()
    if tier == "pro":
        return PRO_BASE_URL
    if tier == "demo":
        return DEFAULT_BASE_URL
    if os.getenv("COINGECKO_API_KEY"):
        return PRO_BASE_URL
    return DEFAULT_BASE_URL


def _auth_headers() -> Dict[str, str]:
    api_key = os.getenv("COINGECKO_API_KEY")
    if not api_key:
        return {}
    header_override = os.getenv("COINGECKO_API_HEADER")
    if header_override:
        return {header_override: api_key}
    tier = _api_tier()
    if tier == "demo":
        return {"x-cg-demo-api-key": api_key}
    return {"x-cg-pro-api-key": api_key}


def _utc_date_from_ms(ms: int) -> date:
    return datetime.fromtimestamp(ms / 1000.0, tz=timezone.utc).date()


def fetch_stablecoin_ids(
    session: requests.Session,
    rate_limiter: RateLimiter,
    cache_dir: Path,
    vs_currency: str,
) -> List[str]:
    stable_ids: List[str] = []
    page = 1
    while True:
        payload = fetch_json(
            session,
            f"{_base_url()}/coins/markets",
            params={
                "vs_currency": vs_currency,
                "category": "stablecoins",
                "order": "market_cap_desc",
                "per_page": 250,
                "page": page,
                "sparkline": "false",
            },
            headers=_auth_headers(),
            cache_dir=cache_dir,
            cache_ttl_seconds=3600,
            rate_limiter=rate_limiter,
        )
        if not payload:
            break
        stable_ids.extend([item["id"] for item in payload if item.get("id")])
        if len(payload) < 250:
            break
        page += 1
    if not stable_ids:
        raise RuntimeError(
            "Unable to resolve stablecoin ids via CoinGecko. "
            "Provide a list at data/stablecoins.csv (one CoinGecko id per line)."
        )
    return stable_ids


def _load_manual_stablecoins(path: Path) -> List[str]:
    if not path.exists():
        return []
    items = []
    for line in path.read_text().splitlines():
        value = line.strip()
        if not value or value.startswith("#"):
            continue
        items.append(value)
    return items


def fetch_universe(
    session: requests.Session,
    rate_limiter: RateLimiter,
    cache_dir: Path,
    vs_currency: str,
    universe_size: int,
    exclude_ids: List[str],
) -> List[Dict[str, object]]:
    per_page = 250
    pages = math.ceil(universe_size / per_page)
    coins: List[Dict[str, object]] = []
    for page in range(1, pages + 1):
        payload = fetch_json(
            session,
            f"{_base_url()}/coins/markets",
            params={
                "vs_currency": vs_currency,
                "order": "market_cap_desc",
                "per_page": per_page,
                "page": page,
                "sparkline": "false",
            },
            headers=_auth_headers(),
            cache_dir=cache_dir,
            cache_ttl_seconds=900,
            rate_limiter=rate_limiter,
        )
        if not payload:
            break
        coins.extend(payload)
    filtered = [c for c in coins if c.get("id") not in exclude_ids]
    return filtered[:universe_size]


def fetch_market_chart_range(
    session: requests.Session,
    rate_limiter: RateLimiter,
    cache_dir: Path,
    coin_id: str,
    vs_currency: str,
    start_ts: int,
    end_ts: int,
) -> Dict[str, object]:
    return fetch_json(
        session,
        f"{_base_url()}/coins/{coin_id}/market_chart/range",
        params={
            "vs_currency": vs_currency,
            "from": start_ts,
            "to": end_ts,
        },
        headers=_auth_headers(),
        cache_dir=cache_dir,
        cache_ttl_seconds=None,
        rate_limiter=rate_limiter,
    )


def build_daily_market_caps(
    session: requests.Session,
    rate_limiter: RateLimiter,
    cache_dir: Path,
    coin_ids: List[str],
    vs_currency: str,
    start_ts: int,
    end_ts: int,
    max_workers: int,
) -> pd.DataFrame:
    rows: List[Tuple[date, str, float]] = []

    def _fetch_one(cid: str) -> List[Tuple[date, str, float]]:
        payload = fetch_market_chart_range(
            session,
            rate_limiter,
            cache_dir,
            cid,
            vs_currency,
            start_ts,
            end_ts,
        )
        market_caps = payload.get("market_caps") or []
        daily: Dict[date, float] = {}
        for ts, value in market_caps:
            day = _utc_date_from_ms(int(ts))
            daily[day] = float(value)
        return [(day, cid, cap) for day, cap in daily.items()]

    with ThreadPoolExecutor(max_workers=max_workers) as executor:
        future_map = {executor.submit(_fetch_one, cid): cid for cid in coin_ids}
        for future in as_completed(future_map):
            rows.extend(future.result())

    df = pd.DataFrame(rows, columns=["date", "coin_id", "market_cap"])
    return df


def compute_daily_top_n(
    market_caps: pd.DataFrame,
    top_n: int,
) -> pd.DataFrame:
    if market_caps.empty:
        return market_caps
    market_caps = market_caps.copy()
    market_caps["rank"] = (
        market_caps.groupby("date")["market_cap"]
        .rank(method="first", ascending=False)
        .astype(int)
    )
    top = market_caps[market_caps["rank"] <= top_n].sort_values(["date", "rank"])
    return top
