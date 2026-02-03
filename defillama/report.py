from __future__ import annotations

from datetime import datetime, time, timedelta, timezone
from pathlib import Path
from typing import Dict, List

import pandas as pd
import requests

from defillama.config import Config
from defillama.coingecko import (
    build_daily_market_caps,
    compute_daily_top_n,
    fetch_stablecoin_ids,
    fetch_universe,
)
from defillama.http import RateLimiter


def _write_csv(path: Path, df: pd.DataFrame) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    df.to_csv(path, index=False)


def _load_manual_stablecoins(path: Path) -> List[str]:
    if not path.exists():
        return []
    items: List[str] = []
    for line in path.read_text().splitlines():
        value = line.strip()
        if not value or value.startswith("#"):
            continue
        items.append(value)
    return items


def build_universe(cfg: Config) -> Dict[str, object]:
    session = requests.Session()
    limiter = RateLimiter(cfg.coingecko.per_minute)
    cache_dir = cfg.cache_dir / "coingecko"

    stablecoin_ids: List[str] = []
    if cfg.exclude_stablecoins:
        manual = _load_manual_stablecoins(cfg.data_dir / "stablecoins.csv")
        try:
            stablecoin_ids = fetch_stablecoin_ids(
                session,
                limiter,
                cache_dir,
                cfg.base_currency,
            )
        except RuntimeError:
            if manual:
                stablecoin_ids = manual
            else:
                raise

    universe = fetch_universe(
        session,
        limiter,
        cache_dir,
        cfg.base_currency,
        cfg.universe_size,
        stablecoin_ids,
    )

    universe_df = pd.DataFrame(universe)
    _write_csv(cfg.data_dir / "coingecko_universe.csv", universe_df)

    return {
        "stablecoin_ids": stablecoin_ids,
        "universe": universe,
    }


def build_daily_top(cfg: Config, universe: List[Dict[str, object]]) -> pd.DataFrame:
    session = requests.Session()
    limiter = RateLimiter(cfg.coingecko.per_minute)
    cache_dir = cfg.cache_dir / "coingecko"

    coin_ids = [c["id"] for c in universe if c.get("id")]

    start_dt = datetime.combine(cfg.date_from, time(0, 0), tzinfo=timezone.utc)
    end_dt = datetime.combine(cfg.date_to + timedelta(days=1), time(0, 0), tzinfo=timezone.utc)
    start_ts = int(start_dt.timestamp())
    end_ts = int(end_dt.timestamp())

    market_caps = build_daily_market_caps(
        session,
        limiter,
        cache_dir,
        coin_ids,
        cfg.base_currency,
        start_ts,
        end_ts,
        cfg.coingecko.concurrency,
    )
    if not market_caps.empty:
        market_caps = market_caps[
            (market_caps["date"] >= cfg.date_from) & (market_caps["date"] <= cfg.date_to)
        ]

    _write_csv(cfg.data_dir / "market_caps_daily.csv", market_caps)

    daily_top = compute_daily_top_n(market_caps, cfg.top_n)
    _write_csv(cfg.data_dir / "top100_daily.csv", daily_top)

    universe_ids = daily_top["coin_id"].drop_duplicates().tolist()
    universe_df = pd.DataFrame({"coin_id": universe_ids})
    _write_csv(cfg.data_dir / "top100_universe.csv", universe_df)

    return daily_top
