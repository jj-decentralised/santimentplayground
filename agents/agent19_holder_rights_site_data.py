#!/usr/bin/env python3
from __future__ import annotations

import json
import os
import shutil
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Dict, List, Optional, Tuple

import pandas as pd
import requests

from defillama.coingecko import fetch_market_chart_range
from defillama.config import load_config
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


def _apply_env(env: Dict[str, str]) -> None:
    for key, val in env.items():
        os.environ.setdefault(key, val)


def _date_window() -> Tuple[date, date]:
    end = datetime.now(timezone.utc).date()
    start = end - timedelta(days=DATE_WINDOW_DAYS - 1)
    return start, end


def _utc_date_from_ms(ms: int) -> date:
    return datetime.fromtimestamp(ms / 1000.0, tz=timezone.utc).date()


def _build_category_breakdown(df: pd.DataFrame) -> List[Dict[str, object]]:
    if df.empty or "category" not in df.columns:
        return []
    agg = (
        df.groupby("category", dropna=True)[["revenue_365d", "fees_365d", "volume_365d"]]
        .sum()
        .reset_index()
    )
    agg = agg.sort_values("revenue_365d", ascending=False)
    rows = []
    for _, row in agg.iterrows():
        rows.append(
            {
                "category": row["category"],
                "revenue_365d": float(row.get("revenue_365d") or 0.0),
                "fees_365d": float(row.get("fees_365d") or 0.0),
                "volume_365d": float(row.get("volume_365d") or 0.0),
            }
        )
    return rows


def _load_analysis(path: Path) -> Dict[str, object]:
    if not path.exists():
        return {}
    return json.loads(path.read_text())


def _save_json(path: Path, payload: object) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(payload, indent=2))


def main() -> None:
    root = Path(__file__).resolve().parents[1]
    cfg = load_config(root)
    env = _load_env(root / ".env")
    _apply_env(env)

    data_dir = root / "data" / "holder_rights"
    output_dir = root / "output" / "holder_rights" / "site_data"
    output_dir.mkdir(parents=True, exist_ok=True)

    metrics_path = data_dir / "metrics_365d.csv"
    rights_path = data_dir / "rights_catalog.csv"
    burn_path = data_dir / "burn_events.csv"
    analysis_path = root / "output" / "holder_rights" / "analysis.json"

    if not metrics_path.exists() or not rights_path.exists():
        raise SystemExit("Missing metrics_365d.csv or rights_catalog.csv. Run agent18 first.")

    metrics = pd.read_csv(metrics_path)
    rights = pd.read_csv(rights_path)
    burn_events = pd.read_csv(burn_path) if burn_path.exists() else pd.DataFrame()
    analysis = _load_analysis(analysis_path)

    metrics = metrics.merge(
        rights[["slug", "rights_category", "rights_explanation", "has_holder_rights", "has_buyback_burn"]],
        on="slug",
        how="left",
    )

    start_date, end_date = _date_window()

    summary = {
        "generatedAt": datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC"),
        "window": {"days": DATE_WINDOW_DAYS, "start": start_date.isoformat(), "end": end_date.isoformat()},
        "protocolCount": int(metrics["slug"].nunique()),
        "rightsCount": int(metrics["has_holder_rights"].fillna(False).sum()),
        "buybackCount": int(metrics["has_buyback_burn"].fillna(False).sum()),
        "categoryBreakdown": _build_category_breakdown(metrics),
        "topRevenueProtocols": (
            metrics.sort_values("revenue_365d", ascending=False)
            .head(10)[["slug", "name", "revenue_365d", "rights_category"]]
            .assign(revenue_365d=lambda df: pd.to_numeric(df["revenue_365d"], errors="coerce").fillna(0.0))
            .to_dict(orient="records")
        ),
        "topHolderRevenueProtocols": (
            metrics.sort_values("holders_revenue_365d", ascending=False)
            .head(10)[["slug", "name", "holders_revenue_365d", "rights_category"]]
            .assign(
                holders_revenue_365d=lambda df: pd.to_numeric(
                    df["holders_revenue_365d"], errors="coerce"
                ).fillna(0.0)
            )
            .to_dict(orient="records")
        ),
    }

    _save_json(output_dir / "summary.json", summary)
    _save_json(output_dir / "correlations.json", analysis.get("metrics", []))

    base_columns = [
        "slug",
        "name",
        "symbol",
        "category",
        "mcap",
        "tvl_avg_365d",
        "fees_365d",
        "revenue_365d",
        "holders_revenue_365d",
        "volume_365d",
        "rights_category",
        "rights_explanation",
        "has_holder_rights",
        "has_buyback_burn",
        "gecko_id",
    ]
    z_columns = [
        col
        for col in [
            "mcap_z",
            "tvl_avg_365d_z",
            "fees_365d_z",
            "revenue_365d_z",
            "holders_revenue_365d_z",
            "volume_365d_z",
        ]
        if col in metrics.columns
    ]
    protocol_view = metrics[base_columns + z_columns].copy()
    for col in [
        "mcap",
        "tvl_avg_365d",
        "fees_365d",
        "revenue_365d",
        "holders_revenue_365d",
        "volume_365d",
    ] + z_columns:
        if col in protocol_view.columns:
            protocol_view[col] = pd.to_numeric(protocol_view[col], errors="coerce").fillna(0.0)
    protocol_records = protocol_view.to_dict(orient="records")
    _save_json(output_dir / "protocols.json", {"protocols": protocol_records})

    burn_events_dir = output_dir / "burn_events"
    burn_events_dir.mkdir(parents=True, exist_ok=True)
    if not burn_events.empty:
        burn_events["date"] = burn_events["date"].astype(str)
        for slug, group in burn_events.groupby("slug"):
            events = (
                group[["date", "burned", "label"]]
                .sort_values("date")
                .to_dict(orient="records")
            )
            _save_json(burn_events_dir / f"{slug}.json", {"slug": slug, "events": events})

    # Price series for tokens with burn events.
    if not burn_events.empty and "gecko_id" in metrics.columns:
        price_dir = output_dir / "price_series"
        price_dir.mkdir(parents=True, exist_ok=True)
        start_ts = int(datetime.combine(start_date, datetime.min.time(), tzinfo=timezone.utc).timestamp())
        end_ts = int(
            datetime.combine(end_date + timedelta(days=1), datetime.min.time(), tzinfo=timezone.utc).timestamp()
        )
        limiter = RateLimiter(cfg.coingecko.per_minute)
        session = requests.Session()
        burn_slugs = burn_events["slug"].dropna().unique().tolist()
        burn_metrics = metrics[metrics["slug"].isin(burn_slugs)]
        for _, row in burn_metrics.iterrows():
            gecko_id = row.get("gecko_id")
            if not gecko_id or not isinstance(gecko_id, str):
                continue
            out_path = price_dir / f"{gecko_id}.json"
            if out_path.exists():
                continue
            payload = fetch_market_chart_range(
                session,
                limiter,
                cfg.cache_dir / "coingecko",
                gecko_id,
                "usd",
                start_ts,
                end_ts,
            )
            prices = payload.get("prices") or []
            daily: Dict[date, float] = {}
            for ts, value in prices:
                day = _utc_date_from_ms(int(ts))
                daily[day] = float(value)
            series = [
                {"date": day.isoformat(), "price": price}
                for day, price in sorted(daily.items())
            ]
            _save_json(out_path, {"gecko_id": gecko_id, "prices": series})

    # Optional publish to web app public/data directory.
    publish_root = root / "worktrees" / "holder-rights-web" / "public" / "data"
    if publish_root.parent.exists():
        if publish_root.exists():
            shutil.rmtree(publish_root)
        shutil.copytree(output_dir, publish_root)
        print(f"Published site data to {publish_root}")

    print(f"Site data written to {output_dir}")


if __name__ == "__main__":
    main()
