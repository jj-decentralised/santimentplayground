#!/usr/bin/env python3
from __future__ import annotations

import os
import sys
import threading
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Dict, Iterable, List, Optional, Tuple
import re

import pandas as pd

from defillama.auto_series import auto_extract_series
from defillama.config import load_config
from defillama.defillama_api import DefiLlamaClient
from defillama.http import RateLimiter


DATE_WINDOW_DAYS = 365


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


def _date_window() -> Tuple[date, date]:
    end = datetime.now(timezone.utc).date()
    start = end - timedelta(days=DATE_WINDOW_DAYS - 1)
    return start, end


def _normalize_date(ts: Any) -> Optional[date]:
    if isinstance(ts, (int, float)):
        if ts > 1e12:
            return datetime.fromtimestamp(ts / 1000.0, tz=timezone.utc).date()
        if ts > 1e9:
            return datetime.fromtimestamp(ts, tz=timezone.utc).date()
        return None
    if isinstance(ts, str):
        try:
            if ts.endswith("Z"):
                ts = ts.replace("Z", "+00:00")
            return datetime.fromisoformat(ts).astimezone(timezone.utc).date()
        except ValueError:
            return None
    return None


def _series_from_pairs(series: Iterable[Any]) -> List[Tuple[date, float]]:
    rows: List[Tuple[date, float]] = []
    for entry in series:
        if not isinstance(entry, (list, tuple)) or len(entry) < 2:
            continue
        d = _normalize_date(entry[0])
        if d is None:
            continue
        val = entry[1]
        if not isinstance(val, (int, float)):
            continue
        rows.append((d, float(val)))
    return rows


def _filter_window(rows: Iterable[Tuple[date, float]], start: date, end: date) -> Dict[date, float]:
    out: Dict[date, float] = {}
    for d, val in rows:
        if d < start or d > end:
            continue
        out[d] = val
    return out


def _extract_total_data_chart(payload: Dict[str, Any]) -> Optional[List[Tuple[date, float]]]:
    series = payload.get("totalDataChart")
    if isinstance(series, list):
        rows = _series_from_pairs(series)
        if rows:
            return rows
    return None


def _extract_fees_series(payload: Dict[str, Any]) -> List[Tuple[date, float]]:
    chart = _extract_total_data_chart(payload)
    if chart is not None:
        return chart
    for key in ("dailyFees", "dailyRevenue", "dailyHoldersRevenue"):
        series = payload.get(key)
        if isinstance(series, list):
            rows = _series_from_pairs(series)
            if rows:
                return rows
    # Fallback: auto-detect any series in the payload.
    return [(dt.date(), value) for dt, value in auto_extract_series(payload)]


def _extract_tvl_series(payload: Dict[str, Any]) -> List[Tuple[date, float]]:
    series = payload.get("tvl")
    rows: List[Tuple[date, float]] = []
    if isinstance(series, list):
        for entry in series:
            if not isinstance(entry, dict):
                continue
            d = _normalize_date(entry.get("date"))
            if d is None:
                continue
            val = entry.get("totalLiquidityUSD") or entry.get("tvl") or entry.get("value")
            if isinstance(val, (int, float)):
                rows.append((d, float(val)))
        if rows:
            return rows
    # Fallback to auto-detect.
    return [(dt.date(), value) for dt, value in auto_extract_series(payload)]


def _extract_volume_series(payload: Dict[str, Any], volume_key: str = "dailyVolume") -> List[Tuple[date, float]]:
    series = payload.get(volume_key)
    if isinstance(series, list):
        rows: List[Tuple[date, float]] = []
        for entry in series:
            if not isinstance(entry, dict):
                continue
            d = _normalize_date(entry.get("date"))
            if d is None:
                continue
            val = entry.get("volume")
            if isinstance(val, (int, float)):
                rows.append((d, float(val)))
        if rows:
            return rows
    return [(dt.date(), value) for dt, value in auto_extract_series(payload)]


def _extract_burn_events(payload: Dict[str, Any]) -> List[Tuple[date, float, str]]:
    rows: List[Tuple[date, float, str]] = []
    body = payload.get("body") if isinstance(payload, dict) else None
    if body is None and isinstance(payload, dict):
        body = payload
    documented = body.get("documentedData") if isinstance(body, dict) else None
    if documented is None and isinstance(body, dict):
        documented = body
    data = documented.get("data") if isinstance(documented, dict) else None
    if not isinstance(data, list):
        return rows
    for bucket in data:
        if not isinstance(bucket, dict):
            continue
        label = str(bucket.get("label") or bucket.get("name") or "")
        events = bucket.get("data")
        if not isinstance(events, list):
            continue
        for event in events:
            if not isinstance(event, dict):
                continue
            burned = event.get("burned")
            if not isinstance(burned, (int, float)) or burned <= 0:
                continue
            d = _normalize_date(event.get("timestamp"))
            if d is None:
                continue
            rows.append((d, float(burned), label))
    return rows


def _volume_type_for_category(category: Optional[str]) -> Optional[str]:
    if not category:
        return None
    value = category.lower()
    if "derivative" in value or "perp" in value:
        return "derivatives"
    if "dex" in value:
        return "dexs"
    if "option" in value:
        return "options"
    return None


def _load_protocols(path: Path) -> pd.DataFrame:
    if not path.exists():
        raise SystemExit(f"Missing protocols list at {path}")
    df = pd.read_csv(path)
    if "slug" not in df.columns:
        raise SystemExit("protocols.csv missing slug column")
    return df


def _safe_slug(slug: str) -> str:
    return re.sub(r"[^a-zA-Z0-9._-]", "_", slug)


def _combine_partials(partials_dir: Path, output_path: Path, columns: List[str]) -> None:
    frames: List[pd.DataFrame] = []
    for path in sorted(partials_dir.glob("*.csv")):
        try:
            df = pd.read_csv(path)
        except Exception:
            continue
        if not df.empty:
            frames.append(df)
    if frames:
        combined = pd.concat(frames, ignore_index=True)
    else:
        combined = pd.DataFrame(columns=columns)
    combined.to_csv(output_path, index=False)


def main() -> None:
    root = Path(__file__).resolve().parents[1]
    cfg = load_config(root)
    api_key = _get_api_key(root)

    protocols_path = root / "data" / "holder_rights" / "protocols.csv"
    protocols = _load_protocols(protocols_path)

    start_date, end_date = _date_window()
    print(f"Metrics window: {start_date} -> {end_date}")

    output_dir = root / "data" / "holder_rights"
    partial_metrics_dir = output_dir / "partials" / "metrics"
    partial_burn_dir = output_dir / "partials" / "burn_events"
    partial_metrics_dir.mkdir(parents=True, exist_ok=True)
    partial_burn_dir.mkdir(parents=True, exist_ok=True)

    cache_dir = cfg.cache_dir / "defillama"
    limiter = RateLimiter(cfg.defillama.per_minute)

    thread_local = threading.local()

    def _client() -> DefiLlamaClient:
        if not hasattr(thread_local, "client"):
            thread_local.client = DefiLlamaClient(
                api_key,
                base_url="https://pro-api.llama.fi",
                use_key_in_path=True,
                rate_limiter=limiter,
                cache_dir=cache_dir,
            )
        return thread_local.client

    force = "--force" in sys.argv
    max_workers = int(os.getenv("HOLDER_RIGHTS_WORKERS", cfg.defillama.concurrency))
    max_workers = max(2, min(max_workers, 24))

    tasks = []
    with ThreadPoolExecutor(max_workers=max_workers) as executor:
        for _, row in protocols.iterrows():
            slug = str(row.get("slug") or "").strip()
            if not slug:
                continue
            safe_slug = _safe_slug(slug)
            metrics_path = partial_metrics_dir / f"{safe_slug}.csv"
            burn_path = partial_burn_dir / f"{safe_slug}.csv"
            skip_metrics = False
            if not force and metrics_path.exists():
                if burn_path.exists():
                    continue
                skip_metrics = True
            tasks.append(
                executor.submit(
                    _process_protocol,
                    _client,
                    slug,
                    row.get("category"),
                    start_date,
                    end_date,
                    metrics_path,
                    burn_path,
                    skip_metrics,
                )
            )

        for future in as_completed(tasks):
            slug, error = future.result()
            if error:
                print(f"[{slug}] {error}")

    _combine_partials(
        partial_metrics_dir,
        output_dir / "metrics_daily.csv",
        ["date", "slug", "fees", "revenue", "holders_revenue", "tvl", "volume"],
    )
    _combine_partials(
        partial_burn_dir,
        output_dir / "burn_events.csv",
        ["slug", "date", "burned", "label"],
    )
    print(f"Wrote metrics to {output_dir / 'metrics_daily.csv'}")
    print(f"Wrote burn events to {output_dir / 'burn_events.csv'}")


def _process_protocol(
    client_factory,
    slug: str,
    category: Optional[str],
    start_date: date,
    end_date: date,
    metrics_path: Path,
    burn_path: Path,
    skip_metrics: bool,
) -> Tuple[str, Optional[str]]:
    try:
        client = client_factory()
        metrics_by_date: Dict[date, Dict[str, float]] = {}

        def _merge(metric_name: str, data: Dict[date, float]) -> None:
            for d, val in data.items():
                metrics_by_date.setdefault(d, {})[metric_name] = val

        if not skip_metrics:
            # Fees / Revenue / Holder Revenue
            fees_payload = client.get(f"/api/summary/fees/{slug}", params={"dataType": "dailyFees"})
            revenue_payload = client.get(f"/api/summary/fees/{slug}", params={"dataType": "dailyRevenue"})
            holders_payload = client.get(
                f"/api/summary/fees/{slug}", params={"dataType": "dailyHoldersRevenue"}
            )

            _merge("fees", _filter_window(_extract_fees_series(fees_payload), start_date, end_date))
            _merge(
                "revenue", _filter_window(_extract_fees_series(revenue_payload), start_date, end_date)
            )
            _merge(
                "holders_revenue",
                _filter_window(_extract_fees_series(holders_payload), start_date, end_date),
            )

            # TVL
            tvl_payload = client.get(f"/api/protocol/{slug}")
            _merge("tvl", _filter_window(_extract_tvl_series(tvl_payload), start_date, end_date))

            # Volume
            volume_type = _volume_type_for_category(str(category) if category is not None else None)
            if volume_type == "derivatives":
                vol_payload = client.get(f"/api/summary/derivatives/{slug}")
                volume_series = _extract_volume_series(vol_payload, "dailyVolume")
            elif volume_type == "dexs":
                vol_payload = client.get(f"/api/summary/dexs/{slug}", params={"dataType": "dailyVolume"})
                volume_series = _extract_volume_series(vol_payload, "dailyVolume")
            elif volume_type == "options":
                vol_payload = client.get(f"/api/summary/options/{slug}")
                series = _extract_volume_series(vol_payload, "dailyNotionalVolume")
                if not series:
                    series = _extract_volume_series(vol_payload, "dailyPremiumVolume")
                volume_series = series
            else:
                volume_series = []
            if volume_series:
                _merge("volume", _filter_window(volume_series, start_date, end_date))

        # Burn events
        burn_events: List[Tuple[date, float, str]] = []
        try:
            emission_payload = client.get(f"/api/emission/{slug}")
            burn_events = _extract_burn_events(emission_payload)
        except Exception:
            burn_events = []

        if burn_events:
            burn_df = pd.DataFrame(burn_events, columns=["date", "burned", "label"])
            burn_df["slug"] = slug
            burn_df["date"] = burn_df["date"].astype(str)
            burn_df.to_csv(burn_path, index=False)
        elif burn_path.exists():
            burn_path.unlink(missing_ok=True)

        if metrics_by_date:
            rows = []
            for d in sorted(metrics_by_date.keys()):
                entry = metrics_by_date[d]
                rows.append(
                    {
                        "date": d.isoformat(),
                        "slug": slug,
                        "fees": entry.get("fees"),
                        "revenue": entry.get("revenue"),
                        "holders_revenue": entry.get("holders_revenue"),
                        "tvl": entry.get("tvl"),
                        "volume": entry.get("volume"),
                    }
                )
            df = pd.DataFrame(rows)
        elif not skip_metrics:
            df = pd.DataFrame(
                columns=["date", "slug", "fees", "revenue", "holders_revenue", "tvl", "volume"]
            )
        else:
            df = None

        if df is not None:
            df.to_csv(metrics_path, index=False)
        return slug, None
    except Exception as exc:
        return slug, str(exc)


if __name__ == "__main__":
    main()
