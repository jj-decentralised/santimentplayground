#!/usr/bin/env python3
from __future__ import annotations

import math
import os
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Dict, List, Optional

import numpy as np
import pandas as pd

try:
    from scipy import stats
except Exception:  # pragma: no cover - fallback if scipy unavailable
    stats = None

import requests

from defillama.coingecko import _auth_headers as _cg_auth_headers
from defillama.coingecko import _base_url as _cg_base_url
from defillama.config import load_config
from defillama.http import RateLimiter, fetch_json


DATE_WINDOW_DAYS = 365


def _date_window() -> tuple[date, date]:
    end = datetime.now(timezone.utc).date()
    start = end - timedelta(days=DATE_WINDOW_DAYS - 1)
    return start, end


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


def _fill_missing_mcap(root: Path, df: pd.DataFrame) -> pd.DataFrame:
    if "mcap" not in df.columns or "gecko_id" not in df.columns:
        return df
    df = df.copy()
    df["mcap"] = pd.to_numeric(df["mcap"], errors="coerce")
    missing = df["mcap"].isna() | (df["mcap"] == 0)
    gecko_ids = df.loc[missing, "gecko_id"].dropna().unique().tolist()
    if not gecko_ids:
        return df

    cfg = load_config(root)
    limiter = RateLimiter(cfg.coingecko.per_minute)
    session = requests.Session()
    base_url = _cg_base_url()
    headers = _cg_auth_headers()

    def chunks(items: List[str], size: int) -> List[List[str]]:
        return [items[i : i + size] for i in range(0, len(items), size)]

    for batch in chunks(gecko_ids, 200):
        payload = fetch_json(
            session,
            f"{base_url}/coins/markets",
            params={
                "vs_currency": "usd",
                "ids": ",".join(batch),
                "per_page": 200,
                "page": 1,
                "sparkline": "false",
            },
            headers=headers,
            cache_dir=cfg.cache_dir / "coingecko",
            cache_ttl_seconds=3600,
            rate_limiter=limiter,
        )
        if not isinstance(payload, list):
            continue
        for item in payload:
            if not isinstance(item, dict):
                continue
            gecko_id = item.get("id")
            market_cap = item.get("market_cap")
            if not gecko_id or not isinstance(market_cap, (int, float)):
                continue
            df.loc[df["gecko_id"] == gecko_id, "mcap"] = float(market_cap)

    return df


def _pearson(xs: np.ndarray, ys: np.ndarray) -> Optional[float]:
    if xs.size < 2 or ys.size < 2:
        return None
    if xs.size != ys.size:
        return None
    x = xs.astype(float)
    y = ys.astype(float)
    x_mean = x.mean()
    y_mean = y.mean()
    num = ((x - x_mean) * (y - y_mean)).sum()
    den = math.sqrt(((x - x_mean) ** 2).sum() * ((y - y_mean) ** 2).sum())
    if den == 0:
        return None
    return float(num / den)


def _log_z(series: pd.Series) -> pd.Series:
    values = pd.to_numeric(series, errors="coerce").fillna(0.0)
    log_values = np.log1p(values)
    std = log_values.std(ddof=0)
    if std == 0:
        return pd.Series([0.0] * len(log_values), index=series.index)
    return (log_values - log_values.mean()) / std


def _cohens_d(a: np.ndarray, b: np.ndarray) -> Optional[float]:
    if a.size < 2 or b.size < 2:
        return None
    pooled = math.sqrt(((a.var(ddof=1) + b.var(ddof=1)) / 2))
    if pooled == 0:
        return None
    return float((a.mean() - b.mean()) / pooled)


def main() -> None:
    root = Path(__file__).resolve().parents[1]
    data_dir = root / "data" / "holder_rights"

    metrics_path = data_dir / "metrics_daily.csv"
    protocols_path = data_dir / "protocols.csv"
    burn_path = data_dir / "burn_events.csv"

    if not metrics_path.exists():
        raise SystemExit("Missing metrics_daily.csv. Run agent17 first.")
    if not protocols_path.exists():
        raise SystemExit("Missing protocols.csv. Run agent16 first.")

    metrics_daily = pd.read_csv(metrics_path)
    protocols = pd.read_csv(protocols_path)
    burn_events = pd.read_csv(burn_path) if burn_path.exists() else pd.DataFrame()

    start_date, end_date = _date_window()
    date_index = pd.date_range(start_date, end_date, freq="D", tz="UTC")

    metrics_daily["date"] = pd.to_datetime(metrics_daily["date"], utc=True, errors="coerce")
    metrics_daily = metrics_daily.dropna(subset=["date", "slug"])

    rows: List[Dict[str, object]] = []
    metric_cols = ["fees", "revenue", "holders_revenue", "tvl", "volume"]

    for slug, group in metrics_daily.groupby("slug"):
        group = group.set_index("date").sort_index()
        group = group.reindex(date_index)
        # Forward fill to align missing days, then fill initial gaps with 0.
        # This follows the requirement for standardized daily alignment.
        group[metric_cols] = group[metric_cols].ffill().fillna(0.0)

        fees_365d = float(group["fees"].sum())
        revenue_365d = float(group["revenue"].sum())
        holders_revenue_365d = float(group["holders_revenue"].sum())
        volume_365d = float(group["volume"].sum())
        tvl_avg_365d = float(group["tvl"].mean())

        rows.append(
            {
                "slug": slug,
                "fees_365d": fees_365d,
                "revenue_365d": revenue_365d,
                "holders_revenue_365d": holders_revenue_365d,
                "volume_365d": volume_365d,
                "tvl_avg_365d": tvl_avg_365d,
            }
        )

    metrics_365d = pd.DataFrame(rows)
    if metrics_365d.empty:
        raise SystemExit("No 365d metrics computed; metrics_daily.csv may be empty.")

    # Join protocol metadata (market cap and gecko id).
    proto_cols = [
        col
        for col in ["slug", "name", "symbol", "category", "mcap", "gecko_id", "url", "chains"]
        if col in protocols.columns
    ]
    metrics_365d = metrics_365d.merge(protocols[proto_cols], on="slug", how="left")

    env = _load_env(root / ".env")
    _apply_env(env)
    metrics_365d = _fill_missing_mcap(root, metrics_365d)

    # Holder rights signals.
    metrics_365d["has_holder_rights"] = metrics_365d["holders_revenue_365d"] > 0
    burn_slugs = set()
    if not burn_events.empty and "slug" in burn_events.columns:
        burn_slugs = set(burn_events["slug"].dropna().unique().tolist())
    metrics_365d["has_buyback_burn"] = metrics_365d["slug"].isin(burn_slugs)

    def _rights_category(row: pd.Series) -> str:
        if row["has_holder_rights"] and row["has_buyback_burn"]:
            return "Revenue Share + Buyback/Burn"
        if row["has_holder_rights"]:
            return "Revenue Share"
        if row["has_buyback_burn"]:
            return "Buyback/Burn"
        return "No Direct Cashflow"

    metrics_365d["rights_category"] = metrics_365d.apply(_rights_category, axis=1)

    def _rights_explain(category: str) -> str:
        if category == "Revenue Share + Buyback/Burn":
            return "Holders receive direct protocol revenue and tokens have burned supply events."
        if category == "Revenue Share":
            return "Holders receive direct protocol revenue (dailyHoldersRevenue > 0)."
        if category == "Buyback/Burn":
            return "Token supply reductions observed via burn events."
        return "No DefiLlama-tracked holder revenue or burn events."

    metrics_365d["rights_explanation"] = metrics_365d["rights_category"].map(_rights_explain)

    # Standardized metrics: log(1+x) then z-score.
    for metric in ["fees_365d", "revenue_365d", "holders_revenue_365d", "volume_365d", "tvl_avg_365d", "mcap"]:
        if metric in metrics_365d.columns:
            metrics_365d[f"{metric}_z"] = _log_z(metrics_365d[metric])

    output_dir = data_dir
    metrics_365d.to_csv(output_dir / "metrics_365d.csv", index=False)

    rights_cols = [
        "slug",
        "name",
        "symbol",
        "category",
        "has_holder_rights",
        "has_buyback_burn",
        "rights_category",
        "rights_explanation",
        "gecko_id",
        "mcap",
    ]
    rights_catalog = metrics_365d[rights_cols].copy()
    rights_catalog.to_csv(output_dir / "rights_catalog.csv", index=False)

    # Correlation + effect size analysis.
    rights_flag = metrics_365d["has_holder_rights"].astype(int).to_numpy()
    analysis_rows: List[Dict[str, object]] = []

    metrics_for_tests = [
        ("tvl_avg_365d", "DBL (TVL)"),
        ("volume_365d", "Volume"),
        ("mcap", "Market Cap"),
        ("fees_365d", "Fees"),
        ("revenue_365d", "Revenue"),
    ]

    for metric_key, label in metrics_for_tests:
        if metric_key not in metrics_365d.columns:
            continue
        values = pd.to_numeric(metrics_365d[metric_key], errors="coerce").fillna(0.0).to_numpy()
        log_values = np.log1p(values)
        z_values = metrics_365d.get(f"{metric_key}_z", pd.Series(log_values)).to_numpy()

        point_biserial = _pearson(z_values, rights_flag)
        spearman = None
        if stats is not None:
            spearman = stats.spearmanr(z_values, rights_flag).correlation

        group_rights = log_values[rights_flag == 1]
        group_control = log_values[rights_flag == 0]
        t_stat = None
        p_value = None
        if stats is not None and group_rights.size >= 2 and group_control.size >= 2:
            t_res = stats.ttest_ind(group_rights, group_control, equal_var=False, nan_policy="omit")
            t_stat = float(t_res.statistic)
            p_value = float(t_res.pvalue)

        analysis_rows.append(
            {
                "metric": metric_key,
                "label": label,
                "point_biserial": point_biserial,
                "spearman": spearman,
                "t_stat": t_stat,
                "p_value": p_value,
                "cohens_d": _cohens_d(group_rights, group_control),
                "rights_mean_log": float(group_rights.mean()) if group_rights.size else None,
                "control_mean_log": float(group_control.mean()) if group_control.size else None,
                "n_rights": int(group_rights.size),
                "n_control": int(group_control.size),
            }
        )

    analysis = {
        "generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC"),
        "window_start": start_date.isoformat(),
        "window_end": end_date.isoformat(),
        "protocol_count": int(metrics_365d["slug"].nunique()),
        "rights_count": int(metrics_365d["has_holder_rights"].sum()),
        "metrics": analysis_rows,
    }

    output_dir = root / "output" / "holder_rights"
    output_dir.mkdir(parents=True, exist_ok=True)
    import json

    (output_dir / "analysis.json").write_text(json.dumps(analysis, indent=2))
    print(f"Wrote analysis to {output_dir / 'analysis.json'}")


if __name__ == "__main__":
    main()
