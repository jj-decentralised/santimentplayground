#!/usr/bin/env python3
from pathlib import Path
from typing import List

import numpy as np
import pandas as pd

from lib.io_utils import read_config


def load_long_csv(path: Path) -> pd.DataFrame:
    if not path.exists():
        return pd.DataFrame(columns=["date", "slug", "metric", "value"])
    return pd.read_csv(path)


def main():
    root = Path(__file__).resolve().parents[1]
    cfg = read_config(root / "config.json")

    data_files = [
        root / "data" / "price.csv",
        root / "data" / "marketcap_volume.csv",
        root / "data" / "activity.csv",
        root / "data" / "network_growth.csv",
        root / "data" / "supply_holders.csv",
        root / "data" / "exchange_flows.csv",
        root / "data" / "whale.csv",
        root / "data" / "social.csv",
        root / "data" / "dev.csv",
    ]

    long_df = pd.concat([load_long_csv(p) for p in data_files], ignore_index=True)
    if long_df.empty:
        raise SystemExit("No data found. Run pull agents first.")

    long_df = long_df.dropna(subset=["date", "slug", "metric", "value"])
    long_df["date"] = pd.to_datetime(long_df["date"])

    wide = long_df.pivot_table(index=["date", "slug"], columns="metric", values="value", aggfunc="last")
    wide = wide.reset_index().sort_values(["slug", "date"])

    metric_cols = [c for c in wide.columns if c not in ["date", "slug"]]

    def add_features(group: pd.DataFrame) -> pd.DataFrame:
        group = group.sort_values("date").copy()

        if "daily_closing_price_usd" in group.columns and "price_usd" not in group.columns:
            group["price_usd"] = group["daily_closing_price_usd"]

        if "price_usd" in group.columns:
            safe_price = group["price_usd"].replace(0, np.nan)
            group["log_return"] = np.log(safe_price).diff()
            group["return"] = group["price_usd"].pct_change(fill_method=None)
            group["vol_30d"] = group["log_return"].rolling(30).std()
        else:
            group["log_return"] = np.nan
            group["return"] = np.nan
            group["vol_30d"] = np.nan

        if "exchange_inflow" in group.columns and "exchange_outflow" in group.columns:
            group["exchange_netflow"] = group["exchange_inflow"] - group["exchange_outflow"]

        corr_targets = ["daily_active_addresses", "social_volume_total", "transaction_volume"]
        for target in corr_targets:
            if target in group.columns and "log_return" in group.columns:
                group[f"corr30d_logret_{target}"] = group["log_return"].rolling(30).corr(group[target])

        # z-scores per metric within each slug
        for col in metric_cols:
            series = group[col]
            std = series.std()
            if std and not np.isnan(std):
                group[f"z_{col}"] = (series - series.mean()) / std
            else:
                group[f"z_{col}"] = np.nan

        # lagged features for key drivers
        lag_targets = [
            "daily_active_addresses",
            "social_volume_total",
            "transaction_volume",
            "network_growth",
            "exchange_netflow",
            "whale_transaction_count",
            "dev_activity",
        ]
        for target in lag_targets:
            if target in group.columns:
                group[f"lag1_{target}"] = group[target].shift(1)
                group[f"lag7_{target}"] = group[target].shift(7)

        return group

    features = wide.groupby("slug", group_keys=False).apply(add_features)

    output_path = root / "data" / "features.csv"
    features.to_csv(output_path, index=False)


if __name__ == "__main__":
    main()
