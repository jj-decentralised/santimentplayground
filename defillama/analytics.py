from __future__ import annotations

from typing import Dict, List, Tuple

import pandas as pd


def load_metrics_csvs(data_dir: str, metric_names: List[str]) -> pd.DataFrame:
    frames = []
    for name in metric_names:
        path = f"{data_dir}/{name}.csv"
        try:
            df = pd.read_csv(path)
        except FileNotFoundError:
            continue
        frames.append(df)
    if not frames:
        return pd.DataFrame(columns=["date", "entity_id", "metric", "value"])
    return pd.concat(frames, ignore_index=True)


def compute_revenue_flow(metrics: pd.DataFrame) -> pd.DataFrame:
    if metrics.empty:
        return metrics
    metrics["date"] = pd.to_datetime(metrics["date"], utc=True)
    pivot = metrics.pivot_table(
        index=["date", "entity_id"],
        columns="metric",
        values="value",
        aggfunc="last",
    )
    pivot = pivot.reset_index()
    if "fees" in pivot.columns and "revenue" in pivot.columns:
        pivot["capture_ratio"] = pivot["revenue"] / pivot["fees"]
    if "holders_revenue" in pivot.columns and "revenue" in pivot.columns:
        pivot["holders_share"] = pivot["holders_revenue"] / pivot["revenue"]
    if "earnings" in pivot.columns and "revenue" in pivot.columns:
        pivot["net_retention"] = pivot["earnings"] / pivot["revenue"]
    return pivot


def aggregate_daily(flow: pd.DataFrame) -> pd.DataFrame:
    if flow.empty:
        return flow
    value_cols = [col for col in ["fees", "revenue", "holders_revenue", "earnings"] if col in flow.columns]
    agg = flow.groupby("date")[value_cols].sum().reset_index()
    if "fees" in agg.columns and "revenue" in agg.columns:
        agg["capture_ratio"] = agg["revenue"] / agg["fees"]
    if "holders_revenue" in agg.columns and "revenue" in agg.columns:
        agg["holders_share"] = agg["holders_revenue"] / agg["revenue"]
    if "earnings" in agg.columns and "revenue" in agg.columns:
        agg["net_retention"] = agg["earnings"] / agg["revenue"]
    return agg


def top_entities(flow: pd.DataFrame, metric: str, n: int = 20) -> pd.DataFrame:
    if flow.empty or metric not in flow.columns:
        return pd.DataFrame(columns=["entity_id", metric])
    df = flow[["entity_id", metric]].groupby("entity_id").mean().reset_index()
    return df.sort_values(metric, ascending=False).head(n)
