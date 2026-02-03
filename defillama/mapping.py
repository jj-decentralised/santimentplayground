from __future__ import annotations

import re
from pathlib import Path
from typing import Dict, List, Optional, Tuple

import pandas as pd


def _norm(value: str) -> str:
    return re.sub(r"[^a-z0-9]", "", value.lower())


def _load_overrides(path: Path) -> Dict[str, Tuple[str, str]]:
    if not path.exists():
        return {}
    overrides: Dict[str, Tuple[str, str]] = {}
    df = pd.read_csv(path)
    for _, row in df.iterrows():
        coin_id = str(row.get("coin_id", "")).strip()
        dtype = str(row.get("defillama_type", "")).strip()
        did = str(row.get("defillama_id", "")).strip()
        if coin_id and dtype and did:
            overrides[coin_id] = (dtype, did)
    return overrides


def build_mapping(
    coins: pd.DataFrame,
    protocols: List[dict],
    chains: List[dict],
    overrides_path: Path,
) -> pd.DataFrame:
    overrides = _load_overrides(overrides_path)

    proto_by_symbol: Dict[str, dict] = {}
    proto_by_name: Dict[str, dict] = {}
    for p in protocols:
        symbol = p.get("symbol") or p.get("tokenSymbol") or p.get("symbolName")
        name = p.get("name")
        if symbol:
            proto_by_symbol.setdefault(_norm(symbol), p)
        if name:
            proto_by_name.setdefault(_norm(name), p)

    chain_by_name: Dict[str, dict] = {}
    chain_by_symbol: Dict[str, dict] = {}
    for c in chains:
        name = c.get("name") or c.get("chain")
        symbol = c.get("tokenSymbol") or c.get("symbol")
        if name:
            chain_by_name.setdefault(_norm(name), c)
        if symbol:
            chain_by_symbol.setdefault(_norm(symbol), c)

    rows = []
    for _, coin in coins.iterrows():
        coin_id = str(coin.get("id") or coin.get("coin_id") or "").strip()
        name = str(coin.get("name", "")).strip()
        symbol = str(coin.get("symbol", "")).strip()
        if not coin_id:
            continue

        if coin_id in overrides:
            dtype, did = overrides[coin_id]
            rows.append([coin_id, symbol, name, dtype, did, "override"])
            continue

        norm_symbol = _norm(symbol)
        norm_name = _norm(name)

        if norm_symbol and norm_name and norm_symbol in proto_by_symbol and norm_name in proto_by_name:
            proto = proto_by_symbol[norm_symbol]
            if _norm(str(proto.get("name", ""))) == norm_name:
                rows.append([coin_id, symbol, name, "protocol", proto.get("slug") or proto.get("id") or proto.get("name"), "symbol+name"])
                continue

        if norm_name and norm_name in proto_by_name:
            proto = proto_by_name[norm_name]
            rows.append([coin_id, symbol, name, "protocol", proto.get("slug") or proto.get("id") or proto.get("name"), "name"])
            continue

        if norm_name and norm_name in chain_by_name:
            chain = chain_by_name[norm_name]
            rows.append([coin_id, symbol, name, "chain", chain.get("name") or chain.get("chain"), "chain_name"])
            continue

        if norm_symbol and norm_symbol in proto_by_symbol:
            proto = proto_by_symbol[norm_symbol]
            rows.append([coin_id, symbol, name, "protocol", proto.get("slug") or proto.get("id") or proto.get("name"), "symbol"])
            continue

        if norm_symbol and norm_symbol in chain_by_symbol:
            chain = chain_by_symbol[norm_symbol]
            rows.append([coin_id, symbol, name, "chain", chain.get("name") or chain.get("chain"), "chain_symbol"])
            continue

        rows.append([coin_id, symbol, name, "", "", "unmatched"])

    df = pd.DataFrame(
        rows,
        columns=[
            "coin_id",
            "coin_symbol",
            "coin_name",
            "defillama_type",
            "defillama_id",
            "match_method",
        ],
    )
    return df
