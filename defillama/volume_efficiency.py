from __future__ import annotations

from pathlib import Path
from typing import Iterable, Tuple

import pandas as pd

from defillama.analytics import load_metrics_csvs


BASE_METRICS = ["fees", "revenue", "derivatives_volume", "derivatives_open_interest"]


def _safe_div(numer: pd.Series, denom: pd.Series) -> pd.Series:
    return numer.div(denom.where(denom > 0))


def _ensure_columns(df: pd.DataFrame, columns: Iterable[str]) -> pd.DataFrame:
    for col in columns:
        if col not in df.columns:
            df[col] = pd.NA
    return df


def _compute_ratios(df: pd.DataFrame) -> pd.DataFrame:
    df = df.copy()
    df["fee_per_million_volume"] = _safe_div(df["fees"], df["volume"]) * 1_000_000
    df["revenue_per_million_volume"] = _safe_div(df["revenue"], df["volume"]) * 1_000_000
    df["take_rate"] = _safe_div(df["fees"], df["volume"])
    df["market_cap_per_volume"] = _safe_div(df["market_cap"], df["volume"])
    df["fdv_per_volume"] = _safe_div(df["fdv"], df["volume"])
    df["oi_per_volume"] = _safe_div(df["open_interest"], df["volume"])
    df["fee_per_open_interest"] = _safe_div(df["fees"], df["open_interest"])
    df["revenue_per_open_interest"] = _safe_div(df["revenue"], df["open_interest"])
    return df


def _load_mapping(data_dir: Path) -> pd.DataFrame:
    path = data_dir / "defillama_mapping.csv"
    if not path.exists():
        return pd.DataFrame(columns=["defillama_id", "coin_id", "coin_symbol", "coin_name"])
    df = pd.read_csv(path)
    keep_cols = [col for col in ["defillama_id", "coin_id", "coin_symbol", "coin_name"] if col in df.columns]
    return df[keep_cols].drop_duplicates()


def _load_market_caps(data_dir: Path) -> pd.DataFrame:
    path = data_dir / "market_caps_daily.csv"
    if not path.exists():
        return pd.DataFrame(columns=["date", "coin_id", "market_cap"])
    df = pd.read_csv(path)
    if "date" in df.columns:
        df["date"] = pd.to_datetime(df["date"], utc=True, errors="coerce")
    return df


def _load_fdv_snapshot(data_dir: Path) -> pd.DataFrame:
    path = data_dir / "coingecko_universe.csv"
    if not path.exists():
        return pd.DataFrame(columns=["coin_id", "fdv"])
    df = pd.read_csv(path)
    if "id" in df.columns:
        df = df.rename(columns={"id": "coin_id"})
    if "fully_diluted_valuation" in df.columns:
        df = df.rename(columns={"fully_diluted_valuation": "fdv"})
    keep_cols = [col for col in ["coin_id", "fdv"] if col in df.columns]
    return df[keep_cols].drop_duplicates()


def build_volume_efficiency(
    data_dir: Path,
    metrics_dir: Path,
    output_dir: Path,
    windows: Iterable[int] = (7, 30, 90),
) -> Tuple[pd.DataFrame, pd.DataFrame]:
    metrics_df = load_metrics_csvs(str(metrics_dir), BASE_METRICS)

    if metrics_df.empty:
        output_dir.mkdir(parents=True, exist_ok=True)
        empty_daily = pd.DataFrame()
        empty_windows = pd.DataFrame()
        empty_daily.to_csv(output_dir / "volume_efficiency_daily.csv", index=False)
        empty_windows.to_csv(output_dir / "volume_efficiency_windows.csv", index=False)
        return empty_daily, empty_windows

    metrics_df["date"] = pd.to_datetime(metrics_df["date"], utc=True, errors="coerce")
    metrics_df = metrics_df.dropna(subset=["date", "entity_id"])

    pivot = metrics_df.pivot_table(
        index=["date", "entity_id"],
        columns="metric",
        values="value",
        aggfunc="sum",
    ).reset_index()

    pivot = pivot.rename(
        columns={
            "derivatives_volume": "volume",
            "derivatives_open_interest": "open_interest",
        }
    )

    pivot = _ensure_columns(pivot, ["fees", "revenue", "volume", "open_interest"])

    mapping = _load_mapping(data_dir)
    mapping = mapping.rename(columns={"defillama_id": "entity_id"})

    daily = pivot.merge(mapping, on="entity_id", how="left")

    market_caps = _load_market_caps(data_dir)
    daily = daily.merge(market_caps, on=["date", "coin_id"], how="left")

    fdv_snapshot = _load_fdv_snapshot(data_dir)
    daily = daily.merge(fdv_snapshot, on="coin_id", how="left")

    daily = _ensure_columns(daily, ["market_cap", "fdv"])

    for col in ["fees", "revenue", "volume", "open_interest", "market_cap", "fdv"]:
        if col in daily.columns:
            daily[col] = pd.to_numeric(daily[col], errors="coerce")

    daily = _compute_ratios(daily)

    daily = daily.sort_values(["entity_id", "date"]).reset_index(drop=True)
    daily["date"] = daily["date"].dt.date

    output_dir.mkdir(parents=True, exist_ok=True)
    daily.to_csv(output_dir / "volume_efficiency_daily.csv", index=False)

    windows_df = _build_windowed(daily, windows)
    windows_df.to_csv(output_dir / "volume_efficiency_windows.csv", index=False)

    return daily, windows_df


def _build_windowed(daily: pd.DataFrame, windows: Iterable[int]) -> pd.DataFrame:
    if daily.empty:
        return pd.DataFrame()

    df = daily.copy()
    df["date"] = pd.to_datetime(df["date"], utc=True, errors="coerce")
    df = df.dropna(subset=["date", "entity_id"]).sort_values(["entity_id", "date"])

    frames = []
    for window in windows:
        window_frames = []
        for entity_id, group in df.groupby("entity_id", sort=False):
            group = group.reset_index(drop=True)
            roll_sum = group[["fees", "revenue", "volume"]].rolling(
                window=window, min_periods=window
            ).sum()
            roll_mean = group[["open_interest", "market_cap"]].rolling(
                window=window, min_periods=window
            ).mean()

            out = group[["date", "entity_id", "coin_id", "coin_symbol", "coin_name", "fdv"]].copy()
            out[["fees", "revenue", "volume"]] = roll_sum.values
            out[["open_interest", "market_cap"]] = roll_mean.values
            out["window_days"] = window
            out = _compute_ratios(out)
            out = out.dropna(subset=["volume"])
            window_frames.append(out)

        if window_frames:
            frames.append(pd.concat(window_frames, ignore_index=True))

    if not frames:
        return pd.DataFrame()

    result = pd.concat(frames, ignore_index=True)
    result["date"] = result["date"].dt.date
    return result
