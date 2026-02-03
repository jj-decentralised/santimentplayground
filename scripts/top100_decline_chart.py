#!/usr/bin/env python3
import sys
from datetime import datetime
from pathlib import Path

import pandas as pd
import xlsxwriter

# Allow imports from repo root
ROOT = Path(__file__).resolve().parents[1]
sys.path.append(str(ROOT))

from lib.santiment_client import get_api_key, get_top_projects, get_timeseries_per_slug, parse_dt

BASELINE_DATE = "2025-01-01T00:00:00Z"
DATE_TO = "utc_now"
METRIC = "daily_closing_price_usd"
TOP_N = 100
RANK_METRIC = "marketcap_usd"


def main() -> None:
    api_key = get_api_key(ROOT)

    projects = get_top_projects(api_key, RANK_METRIC, TOP_N)
    slugs = [p["slug"] for p in projects if p.get("slug")]

    series_map = get_timeseries_per_slug(
        api_key,
        METRIC,
        slugs,
        BASELINE_DATE,
        DATE_TO,
        "1d",
        batch_size=25,
    )

    # Build price DataFrame
    all_dates = sorted(
        {
            parse_dt(point.get("datetime")).date()
            for series in series_map.values()
            for point in series
            if point.get("datetime") is not None
        }
    )

    if not all_dates:
        raise SystemExit("No price data returned. Check API key or metric access.")

    df = pd.DataFrame(index=pd.to_datetime(all_dates))
    for slug in slugs:
        points = series_map.get(slug, [])
        rows = {}
        for p in points:
            dt_raw = p.get("datetime")
            value = p.get("value")
            if dt_raw is None or value is None:
                continue
            dt = parse_dt(dt_raw).date()
            rows[dt] = float(value)
        if rows:
            s = pd.Series(rows)
            s.index = pd.to_datetime(s.index)
            df[slug] = s.sort_index()
        else:
            df[slug] = pd.NA

    # Baseline values per slug (first non-null value in series)
    baseline_values = {}
    baseline_dates = {}
    for slug in slugs:
        series = df[slug]
        first_valid = series.first_valid_index()
        if first_valid is None:
            baseline_values[slug] = pd.NA
            baseline_dates[slug] = pd.NA
        else:
            baseline_values[slug] = series.loc[first_valid]
            baseline_dates[slug] = first_valid.date().isoformat()

    baseline_series = pd.Series(baseline_values)
    pct_df = (df.divide(baseline_series, axis=1) - 1.0) * 100.0

    # Write Excel
    output_path = ROOT / "output" / "top100_decline_since_2025-01-01.xlsx"
    output_path.parent.mkdir(exist_ok=True)

    with pd.ExcelWriter(output_path, engine="xlsxwriter") as writer:
        pct_df_reset = pct_df.reset_index().rename(columns={"index": "date"})
        pct_df_reset.to_excel(writer, sheet_name="Declines", index=False)

        assets_df = pd.DataFrame(projects)[["slug", "name", "ticker"]]
        assets_df.to_excel(writer, sheet_name="Assets", index=False)

        baseline_df = pd.DataFrame({
            "slug": slugs,
            "baseline_date": [baseline_dates.get(s) for s in slugs],
            "baseline_price": [baseline_values.get(s) for s in slugs],
        })
        baseline_df.to_excel(writer, sheet_name="Baselines", index=False)

        workbook: xlsxwriter.Workbook = writer.book
        sheet = writer.sheets["Declines"]

        # Format date column
        date_fmt = workbook.add_format({"num_format": "yyyy-mm-dd"})
        sheet.set_column(0, 0, 12, date_fmt)
        sheet.set_column(1, len(slugs), 12)

        # Add chart
        chart = workbook.add_chart({"type": "line"})
        chart.set_title({"name": "Top 100 Tokens: % Change Since 2025-01-01"})
        chart.set_x_axis({"name": "Date"})
        chart.set_y_axis({"name": "% Change"})
        chart.set_legend({"none": True})

        for i, slug in enumerate(slugs, start=1):
            chart.add_series({
                "name": ["Declines", 0, i],
                "categories": ["Declines", 1, 0, len(pct_df_reset), 0],
                "values": ["Declines", 1, i, len(pct_df_reset), i],
                "line": {"width": 0.75},
            })

        chart_sheet = workbook.add_worksheet("Chart")
        chart_sheet.insert_chart("B2", chart, {"x_scale": 2.4, "y_scale": 1.6})

    print(f"Wrote: {output_path}")


if __name__ == "__main__":
    main()
