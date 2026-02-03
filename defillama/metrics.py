from __future__ import annotations

import json
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, Iterable, List, Optional, Tuple

from defillama.auto_series import auto_extract_series

@dataclass
class MetricConfig:
    name: str
    path: str
    params: Dict[str, Any]
    mode: str
    series_path: List[str]
    series_format: str
    timestamp_unit: str
    timestamp_field: Optional[str]
    value_field: Optional[str]
    entity_type: Optional[str]
    entity_placeholder: Optional[str]
    entity_list_path: Optional[List[str]]
    entity_id_field: Optional[str]


@dataclass
class EndpointConfig:
    protocols_path: Optional[str]
    chains_path: Optional[str]


@dataclass
class AuthConfig:
    base_url: Optional[str]
    key_in_path: bool


def load_metrics(path: Path) -> Tuple[EndpointConfig, List[MetricConfig], AuthConfig]:
    if not path.exists():
        raise FileNotFoundError(
            f"Missing metrics config at {path}. "
            "Create data/defillama_metrics.json based on the OpenAPI spec."
        )
    raw = json.loads(path.read_text())
    auth_raw = raw.get("auth", {})
    endpoints = raw.get("endpoints", {})
    metric_list = raw.get("metrics", [])
    configs: List[MetricConfig] = []
    for entry in metric_list:
        configs.append(
            MetricConfig(
                name=entry["name"],
                path=entry["path"],
                params=entry.get("params", {}),
                mode=entry.get("mode", "per_entity"),
                series_path=entry.get("series_path", []),
                series_format=entry.get("series_format", "pairs"),
                timestamp_unit=entry.get("timestamp_unit", "seconds"),
                timestamp_field=entry.get("timestamp_field"),
                value_field=entry.get("value_field"),
                entity_type=entry.get("entity_type"),
                entity_placeholder=entry.get("entity_placeholder"),
                entity_list_path=entry.get("entity_list_path"),
                entity_id_field=entry.get("entity_id_field"),
            )
        )
    return (
        EndpointConfig(
            protocols_path=endpoints.get("protocols_path"),
            chains_path=endpoints.get("chains_path"),
        ),
        configs,
        AuthConfig(
            base_url=auth_raw.get("base_url"),
            key_in_path=bool(auth_raw.get("key_in_path", False)),
        ),
    )


def walk_path(payload: Any, path: List[str]) -> Any:
    current = payload
    for key in path:
        if isinstance(current, dict):
            current = current.get(key)
        else:
            return None
    return current


def normalize_timestamp(value: Any, unit: str) -> datetime:
    if isinstance(value, (int, float)):
        if unit == "milliseconds":
            return datetime.fromtimestamp(float(value) / 1000.0, tz=timezone.utc)
        return datetime.fromtimestamp(float(value), tz=timezone.utc)
    if isinstance(value, str):
        # Assume ISO 8601 date or datetime
        if value.endswith("Z"):
            value = value.replace("Z", "+00:00")
        return datetime.fromisoformat(value).astimezone(timezone.utc)
    raise ValueError(f"Unsupported timestamp value: {value}")


def extract_series(payload: Any, cfg: MetricConfig) -> Iterable[Tuple[datetime, float]]:
    if cfg.series_format == "auto" or not cfg.series_path:
        return auto_extract_series(payload)

    series = walk_path(payload, cfg.series_path)
    if series is None:
        return []
    items: List[Tuple[datetime, float]] = []
    if cfg.series_format == "pairs":
        for entry in series or []:
            if not isinstance(entry, (list, tuple)) or len(entry) < 2:
                continue
            ts, val = entry[0], entry[1]
            if val is None:
                continue
            dt = normalize_timestamp(ts, cfg.timestamp_unit)
            items.append((dt, float(val)))
    elif cfg.series_format == "objects":
        if not cfg.timestamp_field or not cfg.value_field:
            raise ValueError(f"Missing timestamp_field/value_field for {cfg.name}")
        for entry in series or []:
            if not isinstance(entry, dict):
                continue
            ts = entry.get(cfg.timestamp_field)
            val = entry.get(cfg.value_field)
            if ts is None or val is None:
                continue
            dt = normalize_timestamp(ts, cfg.timestamp_unit)
            items.append((dt, float(val)))
    else:
        raise ValueError(f"Unknown series_format: {cfg.series_format}")
    return items
