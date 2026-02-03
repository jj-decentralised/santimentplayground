#!/usr/bin/env python3
from pathlib import Path
from datetime import datetime

from lib.santiment_client import get_api_key, get_timeseries_per_slug
from lib.io_utils import read_config, write_csv


def read_assets(path: Path):
    slugs = []
    for line in path.read_text().splitlines()[1:]:
        if not line.strip():
            continue
        slug = line.split(",", 1)[0].strip()
        if slug:
            slugs.append(slug)
    return slugs


def main():
    root = Path(__file__).resolve().parents[1]
    cfg = read_config(root / "config.json")
    api_key = get_api_key(root)
    slugs = read_assets(root / "data" / "assets.csv")

    date_from = "utc_now-30d"
    date_to = "utc_now"

    rows = []
    for group, metrics in cfg["metrics"].items():
        for metric in metrics:
            try:
                series_map = get_timeseries_per_slug(api_key, metric, slugs, date_from, date_to, cfg["interval"])
                covered = sum(1 for s, series in series_map.items() if series)
                rows.append([metric, group, covered, len(slugs), covered / max(len(slugs), 1), ""])
            except Exception as exc:
                rows.append([metric, group, 0, len(slugs), 0.0, f"ERROR: {exc}"])

    headers = ["metric", "group", "assets_with_data", "assets_total", "coverage_ratio", "notes"]
    write_csv(root / "data" / "coverage.csv", headers, rows)


if __name__ == "__main__":
    main()
