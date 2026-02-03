from pathlib import Path
from typing import Dict, Iterable, List, Tuple

from lib.santiment_client import get_timeseries_per_slug, parse_dt
from lib.io_utils import write_csv


def read_assets(path: Path) -> List[str]:
    slugs = []
    for line in path.read_text().splitlines()[1:]:
        if not line.strip():
            continue
        slug = line.split(",", 1)[0].strip()
        if slug:
            slugs.append(slug)
    return slugs


def pull_metrics_to_csv(
    api_key: str,
    slugs: List[str],
    metrics: List[str],
    date_from: str,
    date_to: str,
    interval: str,
    output_path: Path,
) -> None:
    rows = []
    for metric in metrics:
        series_map = get_timeseries_per_slug(api_key, metric, slugs, date_from, date_to, interval)
        for slug, series in series_map.items():
            for point in series:
                dt_raw = point.get("datetime")
                value = point.get("value")
                if dt_raw is None or value is None:
                    continue
                dt = parse_dt(dt_raw).date().isoformat()
                rows.append([dt, slug, metric, float(value)])

    write_csv(output_path, ["date", "slug", "metric", "value"], rows)
