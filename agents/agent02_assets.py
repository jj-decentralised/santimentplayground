#!/usr/bin/env python3
from pathlib import Path

from lib.santiment_client import get_api_key, get_top_projects
from lib.io_utils import read_config, write_csv


def main():
    root = Path(__file__).resolve().parents[1]
    cfg = read_config(root / "config.json")
    api_key = get_api_key(root)
    projects = get_top_projects(api_key, cfg["rank_metric"], cfg["top_n"])

    rows = []
    for p in projects:
        rows.append([p.get("slug"), p.get("name"), p.get("ticker")])

    write_csv(root / "data" / "assets.csv", ["slug", "name", "ticker"], rows)


if __name__ == "__main__":
    main()
