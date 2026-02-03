from __future__ import annotations

from datetime import date
from pathlib import Path
from typing import Any, Dict, Iterable, List, Optional, Tuple

import pandas as pd

from defillama.defillama_api import DefiLlamaClient
from defillama.metrics import MetricConfig, extract_series, walk_path


def infer_entity_id(item: Dict[str, Any]) -> Optional[str]:
    for key in ("slug", "id", "name", "symbol"):
        value = item.get(key)
        if value:
            return str(value)
    return None


def fetch_entities(client: DefiLlamaClient, path: Optional[str]) -> List[Dict[str, Any]]:
    if not path:
        return []
    payload = client.get(path)
    if isinstance(payload, list):
        return payload
    if isinstance(payload, dict):
        # If the payload is keyed, return the first list encountered.
        for value in payload.values():
            if isinstance(value, list):
                return value
    return []


def fetch_metric_timeseries(
    client: DefiLlamaClient,
    cfg: MetricConfig,
    entity_ids: Optional[List[str]] = None,
    date_from: Optional[date] = None,
    date_to: Optional[date] = None,
) -> pd.DataFrame:
    rows: List[Tuple[str, str, float]] = []

    if cfg.mode == "per_entity":
        if not cfg.entity_placeholder:
            raise ValueError(f"Metric {cfg.name} missing entity_placeholder")
        if not entity_ids:
            return pd.DataFrame(columns=["date", "entity_id", "metric", "value"])
        for entity_id in entity_ids:
            path = cfg.path.replace("{" + cfg.entity_placeholder + "}", entity_id)
            payload = client.get(path, params=cfg.params)
            series = extract_series(payload, cfg)
            for dt, value in series:
                d = dt.date()
                if date_from and d < date_from:
                    continue
                if date_to and d > date_to:
                    continue
                rows.append((d.isoformat(), entity_id, cfg.name, value))
    elif cfg.mode == "multi_entity":
        payload = client.get(cfg.path, params=cfg.params)
        if not cfg.entity_list_path or not cfg.entity_id_field:
            raise ValueError(f"Metric {cfg.name} missing entity_list_path/entity_id_field")
        entities = walk_path(payload, cfg.entity_list_path) or []
        for entity in entities:
            if not isinstance(entity, dict):
                continue
            entity_id = entity.get(cfg.entity_id_field)
            if not entity_id:
                continue
            series = extract_series(entity, cfg)
            for dt, value in series:
                d = dt.date()
                if date_from and d < date_from:
                    continue
                if date_to and d > date_to:
                    continue
                rows.append((d.isoformat(), str(entity_id), cfg.name, value))
    elif cfg.mode == "aggregate":
        payload = client.get(cfg.path, params=cfg.params)
        series = extract_series(payload, cfg)
        for dt, value in series:
            d = dt.date()
            if date_from and d < date_from:
                continue
            if date_to and d > date_to:
                continue
            rows.append((d.isoformat(), "aggregate", cfg.name, value))
    else:
        raise ValueError(f"Unknown metric mode: {cfg.mode}")

    return pd.DataFrame(rows, columns=["date", "entity_id", "metric", "value"])


def save_metric_csv(path: Path, df: pd.DataFrame) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    df.to_csv(path, index=False)
