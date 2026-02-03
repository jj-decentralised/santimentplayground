from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Iterable, List, Optional, Tuple


VALUE_KEYS = ["value", "total", "fees", "revenue", "holdersRevenue", "holders_revenue", "earnings"]
TIME_KEYS = ["date", "timestamp", "time", "t"]


def _parse_timestamp(value: Any) -> Optional[datetime]:
    if isinstance(value, (int, float)):
        if value > 1e12:
            return datetime.fromtimestamp(float(value) / 1000.0, tz=timezone.utc)
        if value > 1e9:
            return datetime.fromtimestamp(float(value), tz=timezone.utc)
        return None
    if isinstance(value, str):
        try:
            if value.endswith("Z"):
                value = value.replace("Z", "+00:00")
            return datetime.fromisoformat(value).astimezone(timezone.utc)
        except Exception:
            return None
    return None


def _is_numeric(value: Any) -> bool:
    return isinstance(value, (int, float))


def _extract_from_pairs(series: list) -> List[Tuple[datetime, float]]:
    rows: List[Tuple[datetime, float]] = []
    for entry in series:
        if not isinstance(entry, (list, tuple)) or len(entry) < 2:
            return []
        ts = _parse_timestamp(entry[0])
        val = entry[1]
        if ts is None or not _is_numeric(val):
            return []
        rows.append((ts, float(val)))
    return rows


def _extract_from_dict_list(series: list) -> List[Tuple[datetime, float]]:
    rows: List[Tuple[datetime, float]] = []
    for entry in series:
        if not isinstance(entry, dict):
            return []
        ts = None
        for key in TIME_KEYS:
            if key in entry:
                ts = _parse_timestamp(entry[key])
                break
        if ts is None:
            return []
        val = None
        for key in VALUE_KEYS:
            if key in entry and _is_numeric(entry[key]):
                val = entry[key]
                break
        if val is None:
            return []
        rows.append((ts, float(val)))
    return rows


def _extract_from_dict_map(series: dict) -> List[Tuple[datetime, float]]:
    rows: List[Tuple[datetime, float]] = []
    for key, value in series.items():
        ts = _parse_timestamp(key)
        if ts is None:
            return []
        if not _is_numeric(value):
            return []
        rows.append((ts, float(value)))
    return rows


def _find_series_candidates(payload: Any, depth: int = 0) -> List[List[Tuple[datetime, float]]]:
    if depth > 6:
        return []
    candidates: List[List[Tuple[datetime, float]]] = []

    if isinstance(payload, list):
        if payload:
            series = _extract_from_pairs(payload)
            if series:
                candidates.append(series)
            series = _extract_from_dict_list(payload)
            if series:
                candidates.append(series)
        for item in payload:
            candidates.extend(_find_series_candidates(item, depth + 1))

    elif isinstance(payload, dict):
        series = _extract_from_dict_map(payload)
        if series:
            candidates.append(series)
        for value in payload.values():
            candidates.extend(_find_series_candidates(value, depth + 1))

    return candidates


def auto_extract_series(payload: Any) -> List[Tuple[datetime, float]]:
    candidates = _find_series_candidates(payload)
    if not candidates:
        return []
    candidates.sort(key=len, reverse=True)
    return candidates[0]
