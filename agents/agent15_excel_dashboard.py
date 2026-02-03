#!/usr/bin/env python3
from pathlib import Path
import numpy as np
import pandas as pd
import xlsxwriter

from lib.io_utils import read_config


def safe_read_csv(path: Path) -> pd.DataFrame:
    if not path.exists():
        return pd.DataFrame()
    return pd.read_csv(path)


def main():
    root = Path(__file__).resolve().parents[1]
    cfg = read_config(root / "config.json")

    assets = safe_read_csv(root / "data" / "assets.csv")
    coverage = safe_read_csv(root / "data" / "coverage.csv")
    features = safe_read_csv(root / "data" / "features.csv")
    panel = safe_read_csv(root / "data" / "econ_panel_regression.csv")
    betas = safe_read_csv(root / "data" / "econ_betas.csv")
    granger = safe_read_csv(root / "data" / "econ_granger.csv")
    coint = safe_read_csv(root / "data" / "econ_cointegration.csv")
    var = safe_read_csv(root / "data" / "econ_var.csv")
    pca = safe_read_csv(root / "data" / "econ_pca.csv")

    output_path = root / cfg["output_excel"]
    output_path.parent.mkdir(exist_ok=True)

    with pd.ExcelWriter(output_path, engine="xlsxwriter") as writer:
        workbook: xlsxwriter.Workbook = writer.book

        # Basic formats
        header_fmt = workbook.add_format({
            "bold": True,
            "bg_color": "#111827",
            "font_color": "#FFFFFF",
            "align": "center",
            "valign": "vcenter",
        })

        # Write data sheets
        if not assets.empty:
            assets.to_excel(writer, sheet_name="Assets", index=False)
        if not coverage.empty:
            coverage.to_excel(writer, sheet_name="Coverage", index=False)
        if not panel.empty:
            panel.to_excel(writer, sheet_name="PanelReg", index=False)
        if not betas.empty:
            betas.to_excel(writer, sheet_name="Betas", index=False)
        if not granger.empty:
            granger.to_excel(writer, sheet_name="Granger", index=False)
        if not coint.empty:
            coint.to_excel(writer, sheet_name="Cointegration", index=False)
        if not var.empty:
            var.to_excel(writer, sheet_name="VAR", index=False)
        if not pca.empty:
            pca.to_excel(writer, sheet_name="PCA", index=False)
        if not features.empty:
            features.to_excel(writer, sheet_name="Features", index=False)

        # Dashboard sheet
        dashboard = workbook.add_worksheet("Dashboard")
        dashboard.write("A1", "Santiment Econometric Dashboard", header_fmt)
        dashboard.set_row(0, 28)
        dashboard.set_column("A:A", 34)

        # Coverage summary table
        if not coverage.empty:
            coverage_sheet = writer.sheets["Coverage"]
            dashboard.write("A3", "Metric Coverage", header_fmt)
            dashboard.write("A4", "See Coverage sheet for full details")

        # Build market-level series for chart
        market_series = None
        if not features.empty and "return" in features.columns and "daily_active_addresses" in features.columns:
            features["date"] = pd.to_datetime(features["date"])
            if "marketcap_usd" in features.columns:
                f = features.dropna(subset=["return", "marketcap_usd"]).copy()
                f["weight"] = f.groupby("date")["marketcap_usd"].transform(lambda x: x / x.sum())
                market_return = f.groupby("date").apply(lambda g: (g["weight"] * g["return"]).sum()).rename("market_return")
            else:
                market_return = features.groupby("date")["return"].mean().rename("market_return")
            market_daa = features.groupby("date")["daily_active_addresses"].mean().rename("market_daa")
            market_series = pd.concat([market_return, market_daa], axis=1).dropna().reset_index()
            market_series.to_excel(writer, sheet_name="MarketSeries", index=False)

        # Create charts
        if market_series is not None and not market_series.empty:
            ms_sheet = writer.sheets["MarketSeries"]
            chart = workbook.add_chart({"type": "line"})
            chart.set_title({"name": "Market Return vs Avg DAA"})
            chart.set_x_axis({"name": "Date"})
            chart.set_y_axis({"name": "Value"})

            chart.add_series({
                "name": "Market Return",
                "categories": ["MarketSeries", 1, 0, len(market_series), 0],
                "values": ["MarketSeries", 1, 1, len(market_series), 1],
            })
            chart.add_series({
                "name": "Avg DAA",
                "categories": ["MarketSeries", 1, 0, len(market_series), 0],
                "values": ["MarketSeries", 1, 2, len(market_series), 2],
                "y2_axis": True,
            })
            chart.set_y2_axis({"name": "Avg DAA"})
            dashboard.insert_chart("A6", chart, {"x_scale": 1.4, "y_scale": 1.2})

        # Betas chart (top 20 by absolute beta)
        if not betas.empty:
            betas_sorted = betas.dropna(subset=["beta_to_market"]).copy()
            betas_sorted["abs_beta"] = betas_sorted["beta_to_market"].abs()
            betas_sorted = betas_sorted.sort_values("abs_beta", ascending=False).head(20)
            betas_sorted.to_excel(writer, sheet_name="TopBetas", index=False)
            chart2 = workbook.add_chart({"type": "column"})
            chart2.set_title({"name": "Top 20 Absolute Betas"})
            chart2.add_series({
                "name": "Beta",
                "categories": ["TopBetas", 1, 0, len(betas_sorted), 0],
                "values": ["TopBetas", 1, 1, len(betas_sorted), 1],
            })
            dashboard.insert_chart("J6", chart2, {"x_scale": 1.1, "y_scale": 1.1})

        # PCA chart
        if not pca.empty:
            chart3 = workbook.add_chart({"type": "column"})
            chart3.set_title({"name": "PCA Explained Variance"})
            chart3.add_series({
                "name": "Explained Variance",
                "categories": ["PCA", 1, 0, len(pca), 0],
                "values": ["PCA", 1, 1, len(pca), 1],
            })
            dashboard.insert_chart("A22", chart3, {"x_scale": 1.2, "y_scale": 1.1})

        # Style headers for written sheets
        for sheet_name, worksheet in writer.sheets.items():
            worksheet.set_row(0, 20, header_fmt)
            worksheet.autofilter(0, 0, 0, 15)

    print(f"Wrote: {output_path}")


if __name__ == "__main__":
    main()
