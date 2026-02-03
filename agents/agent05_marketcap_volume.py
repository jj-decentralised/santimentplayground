#!/usr/bin/env python3
from pathlib import Path

from lib.santiment_client import get_api_key
from lib.io_utils import read_config
from lib.pull_utils import read_assets, pull_metrics_to_csv


def main():
    root = Path(__file__).resolve().parents[1]
    cfg = read_config(root / "config.json")
    api_key = get_api_key(root)
    slugs = read_assets(root / "data" / "assets.csv")
    metrics = cfg["metrics"]["marketcap_volume"]

    pull_metrics_to_csv(
        api_key,
        slugs,
        metrics,
        cfg["date_from"],
        cfg["date_to"],
        cfg["interval"],
        root / "data" / "marketcap_volume.csv",
    )


if __name__ == "__main__":
    main()
