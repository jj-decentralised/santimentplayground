from __future__ import annotations

import os
from datetime import datetime
from pathlib import Path
from typing import List, Optional

import pandas as pd

# Ensure matplotlib has a writable cache directory.
MPL_CACHE = Path(os.getenv("MPLCONFIGDIR", str(Path.cwd() / "data" / "cache" / "matplotlib")))
MPL_CACHE.mkdir(parents=True, exist_ok=True)
os.environ["MPLCONFIGDIR"] = str(MPL_CACHE)

import matplotlib.pyplot as plt
from matplotlib.backends.backend_pdf import PdfPages


PAGE_SIZE = (11, 8.5)
MUTED_COLORS = [
    "#4E79A7",
    "#59A14F",
    "#9C755F",
    "#76B7B2",
    "#F28E2B",
    "#E15759",
    "#B07AA1",
    "#FF9DA7",
    "#EDC948",
    "#BAB0AC",
]


def configure_style() -> None:
    plt.rcParams.update(
        {
            "font.family": "EB Garamond",
            "font.size": 11,
            "axes.prop_cycle": plt.cycler(color=MUTED_COLORS),
            "axes.grid": True,
            "grid.alpha": 0.2,
            "axes.titleweight": "bold",
            "figure.facecolor": "white",
            "axes.facecolor": "white",
        }
    )


def _format_date(dt: pd.Timestamp) -> str:
    return dt.strftime("%Y-%m-%d")


def add_title_page(pdf: PdfPages, title: str, subtitle: str, lines: List[str]) -> None:
    fig, ax = plt.subplots(figsize=PAGE_SIZE)
    ax.axis("off")
    ax.text(0.5, 0.8, title, ha="center", va="center", fontsize=26, weight="bold")
    ax.text(0.5, 0.72, subtitle, ha="center", va="center", fontsize=14)
    y = 0.6
    for line in lines:
        ax.text(0.5, y, line, ha="center", va="center", fontsize=12)
        y -= 0.05
    pdf.savefig(fig, bbox_inches="tight")
    plt.close(fig)


def add_text_page(pdf: PdfPages, title: str, paragraphs: List[str]) -> None:
    fig, ax = plt.subplots(figsize=PAGE_SIZE)
    ax.axis("off")
    ax.text(0.02, 0.95, title, ha="left", va="top", fontsize=18, weight="bold")
    y = 0.88
    for para in paragraphs:
        ax.text(0.02, y, para, ha="left", va="top", fontsize=11, wrap=True)
        y -= 0.08
    pdf.savefig(fig, bbox_inches="tight")
    plt.close(fig)


def add_line_chart(pdf: PdfPages, title: str, df: pd.DataFrame, columns: List[str], y_label: str) -> None:
    fig, ax = plt.subplots(figsize=PAGE_SIZE)
    for col in columns:
        if col in df.columns:
            ax.plot(df["date"], df[col], label=col)
    ax.set_title(title)
    ax.set_xlabel("Date")
    ax.set_ylabel(y_label)
    ax.legend()
    ax.grid(True, alpha=0.2)
    fig.autofmt_xdate()
    pdf.savefig(fig, bbox_inches="tight")
    plt.close(fig)


def add_table_page(pdf: PdfPages, title: str, df: pd.DataFrame) -> None:
    fig, ax = plt.subplots(figsize=PAGE_SIZE)
    ax.axis("off")
    ax.set_title(title, fontsize=16, loc="left")
    table = ax.table(
        cellText=df.values,
        colLabels=df.columns,
        loc="center",
        cellLoc="left",
    )
    table.auto_set_font_size(False)
    table.set_fontsize(9)
    table.scale(1, 1.2)
    pdf.savefig(fig, bbox_inches="tight")
    plt.close(fig)


def add_histogram(pdf: PdfPages, title: str, series: pd.Series, x_label: str) -> None:
    fig, ax = plt.subplots(figsize=PAGE_SIZE)
    ax.hist(series.dropna(), bins=30, alpha=0.8)
    ax.set_title(title)
    ax.set_xlabel(x_label)
    ax.set_ylabel("Count")
    ax.grid(True, alpha=0.2)
    pdf.savefig(fig, bbox_inches="tight")
    plt.close(fig)


def generate_pdf(
    output_path: Path,
    data_dir: Path,
    date_from: str,
    date_to: str,
    generation_timestamp: Optional[str] = None,
    generation_duration_seconds: Optional[float] = None,
) -> None:
    output_path.parent.mkdir(parents=True, exist_ok=True)
    configure_style()

    daily_top = pd.read_csv(data_dir / "top100_daily.csv")
    market_caps = pd.read_csv(data_dir / "market_caps_daily.csv")
    universe_path = data_dir / "coingecko_universe.csv"
    universe_df = pd.read_csv(universe_path) if universe_path.exists() else pd.DataFrame()
    mapping = pd.read_csv(data_dir / "defillama_mapping.csv") if (data_dir / "defillama_mapping.csv").exists() else pd.DataFrame()
    daily_flow_path = data_dir / "revenue_flow_daily.csv"
    flow_path = data_dir / "revenue_flow.csv"

    daily_flow = pd.read_csv(daily_flow_path) if daily_flow_path.exists() else pd.DataFrame()
    flow = pd.read_csv(flow_path) if flow_path.exists() else pd.DataFrame()

    if not daily_flow.empty:
        daily_flow["date"] = pd.to_datetime(daily_flow["date"], utc=True)
    if not daily_top.empty:
        daily_top["date"] = pd.to_datetime(daily_top["date"], utc=True)

    total_universe = daily_top["coin_id"].nunique() if not daily_top.empty else 0
    superset_size = len(universe_df) if not universe_df.empty else 0
    unmatched = mapping[mapping["match_method"] == "unmatched"]["coin_id"].nunique() if not mapping.empty else 0

    created_at = generation_timestamp or datetime.utcnow().strftime("%Y-%m-%d %H:%M UTC")
    duration_line = None
    if generation_duration_seconds is not None:
        minutes = generation_duration_seconds / 60.0
        duration_line = f"Report runtime: {minutes:.1f} minutes"

    with PdfPages(output_path) as pdf:
        title_lines = [
            f"Generated: {created_at}",
            duration_line,
            "Primary: DefiLlama API | Secondary: CoinGecko",
            f"Universe size (unique tokens): {total_universe}",
        ]
        title_lines = [line for line in title_lines if line]
        add_title_page(
            pdf,
            "Crypto Revenue Flow Docket",
            f"Rolling Daily Top 100 Tokens | {date_from} to {date_to}",
            title_lines,
        )

        coverage_lines = [
            f"Total unique tokens in rolling Top 100: {total_universe}",
            f"Superset size used for rolling ranking: {superset_size}",
            f"Unmatched tokens (no DefiLlama protocol/chain mapping): {unmatched}",
            "Stablecoins excluded by CoinGecko category or manual override list.",
            "Metrics are limited to DefiLlama coverage; unmapped tokens are excluded from revenue flow analytics.",
        ]
        add_text_page(pdf, "Coverage & Methodology", coverage_lines)

        if not daily_flow.empty:
            add_line_chart(
                pdf,
                "Aggregate Fees / Revenue / Holder Revenue / Earnings",
                daily_flow,
                [c for c in ["fees", "revenue", "holders_revenue", "earnings"] if c in daily_flow.columns],
                "USD",
            )
            add_line_chart(
                pdf,
                "Aggregate Capture Ratios",
                daily_flow,
                [c for c in ["capture_ratio", "holders_share", "net_retention"] if c in daily_flow.columns],
                "Ratio",
            )

        if not flow.empty:
            if "capture_ratio" in flow.columns:
                add_histogram(pdf, "Capture Ratio Distribution", flow["capture_ratio"], "Revenue / Fees")
            if "holders_share" in flow.columns:
                add_histogram(pdf, "Holders Revenue Share Distribution", flow["holders_share"], "Holders Revenue / Revenue")

        for metric in ("fees", "revenue", "holders_revenue", "earnings"):
            path = data_dir / f"top_{metric}.csv"
            if path.exists():
                df = pd.read_csv(path)
                add_table_page(pdf, f"Top Tokens by {metric.title().replace('_', ' ')} (30D Avg)", df)

        if not daily_top.empty:
            turnover = []
            dates = sorted(daily_top["date"].unique())
            prev_set = None
            for d in dates:
                current = set(daily_top[daily_top["date"] == d]["coin_id"])
                if prev_set is None:
                    turnover.append((d, 0))
                else:
                    turnover.append((d, len(current - prev_set)))
                prev_set = current
            turnover_df = pd.DataFrame(turnover, columns=["date", "new_entries"])
            add_line_chart(pdf, "Daily Top-100 Turnover (New Entrants)", turnover_df, ["new_entries"], "Count")

        if not market_caps.empty:
            market_caps["date"] = pd.to_datetime(market_caps["date"], utc=True)
            agg_cap = market_caps.groupby("date")["market_cap"].sum().reset_index()
            add_line_chart(pdf, "Aggregate Market Cap (Universe)", agg_cap, ["market_cap"], "USD")
