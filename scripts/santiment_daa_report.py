#!/usr/bin/env python3
import json
import os
from datetime import datetime, timezone
from pathlib import Path
from typing import Dict, Iterable, List, Tuple

import requests
import xlsxwriter

GRAPHQL_URL = "https://api.santiment.net/graphql"


def load_env(path: Path) -> Dict[str, str]:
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


def graphql_request(api_key: str, query: str) -> dict:
    headers = {
        "Content-Type": "application/graphql",
        "Authorization": f"Apikey {api_key}",
    }
    resp = requests.post(GRAPHQL_URL, data=query.encode("utf-8"), headers=headers, timeout=60)
    resp.raise_for_status()
    payload = resp.json()
    if "errors" in payload and payload["errors"]:
        raise RuntimeError(payload["errors"])
    return payload["data"]


def chunked(items: List[str], size: int) -> Iterable[List[str]]:
    for i in range(0, len(items), size):
        yield items[i : i + size]


def parse_dt(value: str) -> datetime:
    # Example format: 2023-10-17T00:00:00Z
    if value.endswith("Z"):
        value = value.replace("Z", "+00:00")
    return datetime.fromisoformat(value).astimezone(timezone.utc)


def normalize_timeseries_payload(payload):
    if isinstance(payload, str):
        payload = json.loads(payload)
    if isinstance(payload, dict):
        items = payload.items()
    elif isinstance(payload, list):
        if payload and isinstance(payload[0], dict) and "datetime" in payload[0] and "data" in payload[0]:
            # Shape: [{datetime: "...", data: [{slug: "...", value: ...}, ...]}, ...]
            temp: Dict[str, List[dict]] = {}
            for entry in payload:
                dt = entry.get("datetime")
                for point in entry.get("data", []) or []:
                    slug = point.get("slug")
                    value = point.get("value")
                    if not slug or dt is None or value is None:
                        continue
                    temp.setdefault(slug, []).append({"datetime": dt, "value": value})
            items = temp.items()
        elif payload and isinstance(payload[0], dict) and "slug" in payload[0]:
            items = [(p.get("slug"), p.get("data") or p.get("timeseries") or p.get("dataPoints") or []) for p in payload]
        elif payload and isinstance(payload[0], list) and len(payload[0]) == 2:
            items = payload
        else:
            raise RuntimeError("Unrecognized timeseries JSON shape")
    else:
        raise RuntimeError("Unrecognized timeseries JSON type")

    for slug, series in items:
        if not slug:
            continue
        yield slug, series or []


def build_color_palette(n: int) -> List[str]:
    # Evenly spaced hues in HSL, fixed saturation/lightness for readability.
    colors: List[str] = []
    for i in range(n):
        hue = (i * 360.0 / max(n, 1)) % 360.0
        # Convert HSL to RGB
        s = 0.65
        l = 0.45
        c = (1 - abs(2 * l - 1)) * s
        x = c * (1 - abs((hue / 60.0) % 2 - 1))
        m = l - c / 2
        if 0 <= hue < 60:
            r, g, b = c, x, 0
        elif 60 <= hue < 120:
            r, g, b = x, c, 0
        elif 120 <= hue < 180:
            r, g, b = 0, c, x
        elif 180 <= hue < 240:
            r, g, b = 0, x, c
        elif 240 <= hue < 300:
            r, g, b = x, 0, c
        else:
            r, g, b = c, 0, x
        r = int((r + m) * 255)
        g = int((g + m) * 255)
        b = int((b + m) * 255)
        colors.append(f"#{r:02X}{g:02X}{b:02X}")
    return colors


def main():
    root = Path(__file__).resolve().parents[1]
    env = load_env(root / ".env")
    api_key = os.getenv("SANTIMENT_API_KEY") or env.get("SANTIMENT_API_KEY")
    if not api_key:
        raise SystemExit("Missing SANTIMENT_API_KEY in environment or .env")

    # Top 100 by market cap (latest day) - adjust if you want a different ranking metric.
    top_query = """
    {
      allProjects(
        selector: {
          orderBy: {
            metric: "marketcap_usd"
            from: "utc_now-1d"
            to: "utc_now"
            aggregation: LAST
            direction: DESC
          }
          pagination: { page: 1, pageSize: 100 }
        }
      ) {
        slug
        name
        ticker
      }
    }
    """
    top_data = graphql_request(api_key, top_query)
    projects = top_data.get("allProjects") or []
    slugs = [p["slug"] for p in projects if p.get("slug")]

    if not slugs:
        raise SystemExit("No projects returned. Check API permissions or query.")

    slug_meta = {p["slug"]: p for p in projects}

    # Pull daily active addresses for last ~100 days.
    from_range = "utc_now-100d"
    to_range = "utc_now"

    series_map: Dict[str, Dict[datetime, float]] = {s: {} for s in slugs}

    for batch in chunked(slugs, 25):
        batch_list = ",".join([f'"{s}"' for s in batch])
        metric_query = f"""
        {{
          getMetric(metric: "daily_active_addresses") {{
            timeseriesDataPerSlugJson(
              from: "{from_range}"
              to: "{to_range}"
              interval: "1d"
              selector: {{ slugs: [{batch_list}] }}
            )
          }}
        }}
        """
        metric_data = graphql_request(api_key, metric_query)
        payload = metric_data.get("getMetric", {}).get("timeseriesDataPerSlugJson")
        if payload is None:
            raise RuntimeError("timeseriesDataPerSlugJson returned empty payload")

        for slug, series in normalize_timeseries_payload(payload):
            for point in series:
                if not isinstance(point, dict):
                    continue
                dt_raw = point.get("datetime")
                value = point.get("value")
                if dt_raw is None:
                    continue
                dt = parse_dt(dt_raw).date()
                if value is None:
                    continue
                series_map.setdefault(slug, {})[dt] = float(value)

    # Build date index (last 100 dates with data)
    all_dates = sorted({dt for series in series_map.values() for dt in series.keys()})
    if len(all_dates) > 100:
        all_dates = all_dates[-100:]

    # Build table
    headers = ["date"] + slugs
    rows: List[List[object]] = []
    for dt in all_dates:
        row = [dt]
        for slug in slugs:
            row.append(series_map.get(slug, {}).get(dt))
        rows.append(row)

    output_dir = root / "output"
    output_dir.mkdir(exist_ok=True)
    output_path = output_dir / "santiment_daa_top100.xlsx"

    # Excel output
    workbook = xlsxwriter.Workbook(str(output_path))
    fmt_header = workbook.add_format({
        "bold": True,
        "bg_color": "#1F2937",
        "font_color": "#FFFFFF",
        "align": "center",
        "valign": "vcenter",
        "border": 0,
    })
    fmt_date = workbook.add_format({"num_format": "yyyy-mm-dd", "align": "center"})

    data_ws = workbook.add_worksheet("Data")
    data_ws.freeze_panes(1, 1)
    data_ws.write_row(0, 0, headers, fmt_header)
    data_ws.set_row(0, 22)
    data_ws.set_column(0, 0, 12)
    data_ws.set_column(1, len(headers) - 1, 14)

    for r, row in enumerate(rows, start=1):
        data_ws.write_datetime(r, 0, datetime.combine(row[0], datetime.min.time()), fmt_date)
        data_ws.write_row(r, 1, row[1:])

    # Conditional formatting for color coding
    if rows:
        data_ws.conditional_format(1, 1, len(rows), len(headers) - 1, {
            "type": "3_color_scale",
            "min_color": "#0EA5E9",
            "mid_color": "#FEF3C7",
            "max_color": "#EF4444",
        })

    # Assets sheet
    assets_ws = workbook.add_worksheet("Assets")
    assets_ws.write_row(0, 0, ["slug", "name", "ticker"], fmt_header)
    assets_ws.set_column(0, 0, 24)
    assets_ws.set_column(1, 1, 36)
    assets_ws.set_column(2, 2, 10)
    for i, slug in enumerate(slugs, start=1):
        meta = slug_meta.get(slug, {})
        assets_ws.write_row(i, 0, [slug, meta.get("name"), meta.get("ticker")])

    # Legend sheet with color assignments
    colors = build_color_palette(len(slugs))
    legend_ws = workbook.add_worksheet("Legend")
    legend_ws.write_row(0, 0, ["asset", "color"], fmt_header)
    legend_ws.set_column(0, 0, 24)
    legend_ws.set_column(1, 1, 16)
    for i, slug in enumerate(slugs, start=1):
        color = colors[i - 1]
        legend_ws.write(i, 0, slug)
        legend_ws.write(i, 1, color, workbook.add_format({"bg_color": color}))

    # Scatter chart
    chart = workbook.add_chart({"type": "scatter", "subtype": "straight"})
    chart.set_title({"name": "Daily Active Addresses – Top 100 Protocols (Last 100 Days)"})
    chart.set_x_axis({"name": "Date", "num_format": "yyyy-mm-dd", "major_gridlines": {"visible": False}})
    chart.set_y_axis({"name": "Daily Active Addresses", "major_gridlines": {"visible": True}})
    chart.set_legend({"none": True})

    # Add series per asset
    for idx, slug in enumerate(slugs, start=1):
        color = colors[idx - 1]
        chart.add_series({
            "name": ["Data", 0, idx],
            "categories": ["Data", 1, 0, len(rows), 0],
            "values": ["Data", 1, idx, len(rows), idx],
            "marker": {
                "type": "circle",
                "size": 4,
                "fill": {"color": color},
                "border": {"color": color},
            },
            "line": {"none": True},
        })

    chart_ws = workbook.add_worksheet("Scatter")
    chart_ws.insert_chart("B2", chart, {"x_scale": 2.2, "y_scale": 1.8})

    workbook.close()
    print(f"Wrote: {output_path}")


if __name__ == "__main__":
    main()
