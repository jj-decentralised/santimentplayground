from __future__ import annotations

import json
import re
from dataclasses import dataclass
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Dict, Optional


@dataclass
class RateLimit:
    per_minute: int
    concurrency: int


@dataclass
class Config:
    date_from: date
    date_to: date
    top_n: int
    universe_size: int
    base_currency: str
    exclude_stablecoins: bool
    coingecko: RateLimit
    defillama: RateLimit
    output_dir: Path
    cache_dir: Path
    data_dir: Path


DATE_RE = re.compile(r"^utc_(today|now)([+-]\d+d)?$")


def _parse_date_expr(expr: str) -> date:
    match = DATE_RE.match(expr.strip())
    if not match:
        raise ValueError(f"Unsupported date expression: {expr}")
    base = match.group(1)
    offset = match.group(2)
    if base == "now":
        base_dt = datetime.now(timezone.utc).date()
    else:
        base_dt = datetime.now(timezone.utc).date()
    if not offset:
        return base_dt
    sign = 1 if offset[0] == "+" else -1
    days = int(offset[1:-1])
    return base_dt + timedelta(days=sign * days)


def _load_json(path: Path) -> Dict[str, Any]:
    return json.loads(path.read_text())


def load_config(root: Path) -> Config:
    path = root / "defillama_config.json"
    if not path.exists():
        raise FileNotFoundError("Missing defillama_config.json")
    raw = _load_json(path)
    date_from_expr = raw.get("date_from", "utc_today-29d")
    date_to_expr = raw.get("date_to", "utc_today")
    date_from = _parse_date_expr(date_from_expr)
    date_to = _parse_date_expr(date_to_expr)
    if date_from > date_to:
        raise ValueError(f"date_from {date_from} is after date_to {date_to}")

    coingecko = raw.get("coingecko", {})
    defillama = raw.get("defillama", {})

    output_dir = Path(raw.get("output_dir", "output/defillama_reports"))
    cache_dir = Path(raw.get("cache_dir", "data/cache"))
    data_dir = Path(raw.get("data_dir", "data/defillama"))

    return Config(
        date_from=date_from,
        date_to=date_to,
        top_n=int(raw.get("top_n", 100)),
        universe_size=int(raw.get("universe_size", 500)),
        base_currency=str(raw.get("base_currency", "usd")),
        exclude_stablecoins=bool(raw.get("exclude_stablecoins", True)),
        coingecko=RateLimit(
            per_minute=int(coingecko.get("rate_limit_per_minute", 45)),
            concurrency=int(coingecko.get("concurrency", 5)),
        ),
        defillama=RateLimit(
            per_minute=int(defillama.get("rate_limit_per_minute", 900)),
            concurrency=int(defillama.get("concurrency", 10)),
        ),
        output_dir=output_dir,
        cache_dir=cache_dir,
        data_dir=data_dir,
    )
