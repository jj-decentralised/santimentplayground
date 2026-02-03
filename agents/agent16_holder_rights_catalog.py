#!/usr/bin/env python3
from __future__ import annotations

import os
import sys
from pathlib import Path
from typing import Dict, List

import pandas as pd

from defillama.config import load_config
from defillama.defillama_api import DefiLlamaClient
from defillama.http import RateLimiter


def _load_env(path: Path) -> Dict[str, str]:
    if not path.exists():
        return {}
    env: Dict[str, str] = {}
    for raw in path.read_text().splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, val = line.split("=", 1)
        env[key.strip()] = val.strip().strip("\"").strip("'")
    return env


def _get_api_key(root: Path) -> str:
    env = _load_env(root / ".env")
    api_key = os.getenv("DEFILLAMA_API_KEY") or env.get("DEFILLAMA_API_KEY")
    if not api_key:
        raise SystemExit("Missing DEFILLAMA_API_KEY in environment or .env")
    return api_key


def _normalize_chains(value: object) -> str:
    if isinstance(value, list):
        return "|".join([str(item) for item in value if item])
    if isinstance(value, str):
        return value
    return ""


def _normalize_slug(item: Dict[str, object]) -> str:
    slug = item.get("slug") or item.get("id") or item.get("name")
    return str(slug) if slug else ""


def main() -> None:
    root = Path(__file__).resolve().parents[1]
    cfg = load_config(root)
    api_key = _get_api_key(root)

    cache_dir = cfg.cache_dir / "defillama"
    limiter = RateLimiter(cfg.defillama.per_minute)
    client = DefiLlamaClient(
        api_key,
        base_url="https://pro-api.llama.fi",
        use_key_in_path=True,
        rate_limiter=limiter,
        cache_dir=cache_dir,
    )

    print("Fetching DefiLlama protocol universe...")
    protocols = client.get("/api/protocols")
    if not isinstance(protocols, list):
        raise SystemExit("Unexpected protocols payload from DefiLlama.")

    rows: List[Dict[str, object]] = []
    for item in protocols:
        if not isinstance(item, dict):
            continue
        slug = _normalize_slug(item)
        if not slug:
            continue
        rows.append(
            {
                "defillama_id": item.get("id"),
                "slug": slug,
                "name": item.get("name"),
                "symbol": item.get("symbol") or item.get("tokenSymbol"),
                "category": item.get("category"),
                "chains": _normalize_chains(item.get("chains") or item.get("chain")),
                "tvl": item.get("tvl"),
                "mcap": item.get("mcap"),
                "gecko_id": item.get("gecko_id") or item.get("geckoId"),
                "url": item.get("url"),
            }
        )

    df = pd.DataFrame(rows)
    if df.empty:
        raise SystemExit("No protocols parsed from DefiLlama.")
    df = df.drop_duplicates(subset=["slug"]).reset_index(drop=True)

    output_dir = root / "data" / "holder_rights"
    output_dir.mkdir(parents=True, exist_ok=True)
    output_path = output_dir / "protocols.csv"
    df.to_csv(output_path, index=False)
    print(f"Saved {len(df)} protocols to {output_path}")


if __name__ == "__main__":
    main()
