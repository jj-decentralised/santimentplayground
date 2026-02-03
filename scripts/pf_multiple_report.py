#!/usr/bin/env python3
from __future__ import annotations

import json
import math
import os
import sys
from dataclasses import dataclass
from datetime import date, datetime, time, timedelta, timezone
from pathlib import Path
from typing import Dict, Iterable, List, Optional, Tuple
from urllib.parse import quote

import pandas as pd
import requests

os.environ.setdefault("MPLCONFIGDIR", "/tmp/matplotlib")
import matplotlib.pyplot as plt  # noqa: E402

from reportlab.lib import colors  # noqa: E402
from reportlab.lib.pagesizes import LETTER  # noqa: E402
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet  # noqa: E402
from reportlab.lib.units import inch  # noqa: E402
from reportlab.platypus import (  # noqa: E402
    Image,
    PageBreak,
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from defillama.defillama_api import DefiLlamaClient  # noqa: E402
from defillama.http import RateLimiter  # noqa: E402
from defillama.auto_series import auto_extract_series  # noqa: E402
from defillama.coingecko import fetch_universe, fetch_stablecoin_ids  # noqa: E402
from lib.santiment_client import (  # noqa: E402
    get_api_key as get_santiment_key,
    graphql_request,
    normalize_timeseries_payload,
    parse_dt,
)


DATE_FROM = date(2025, 2, 1)
DATE_TO = date(2026, 1, 31)
TOP_N = 200
BASE_CURRENCY = "usd"
EXCLUDE_STABLECOINS = False

OUTPUT_DIR = ROOT / "output"
PDF_DIR = OUTPUT_DIR / "pdf"
TMP_PDF_DIR = ROOT / "tmp" / "pdfs"
DATA_DIR = ROOT / "data" / "pf_multiple"
CACHE_DIR = ROOT / "data" / "cache"


@dataclass
class CoverageStats:
    total_tokens: int
    with_santiment: int
    with_defillama_fees: int
    with_defillama_revenue: int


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


def get_defillama_key() -> str:
    env = load_env(ROOT / ".env")
    api_key = os.getenv("DEFILLAMA_API_KEY") or env.get("DEFILLAMA_API_KEY")
    if not api_key:
        raise RuntimeError("Missing DEFILLAMA_API_KEY in environment or .env")
    return api_key


def norm(value: str) -> str:
    return "".join([c for c in value.lower() if c.isalnum()])


def month_index(start: date, end: date) -> List[pd.Timestamp]:
    return list(pd.date_range(start=start, end=end, freq="MS"))


def fetch_top_coingecko() -> pd.DataFrame:
    session = requests.Session()
    limiter = RateLimiter(45)
    cache_dir = CACHE_DIR / "coingecko"

    stablecoin_ids: List[str] = []
    if EXCLUDE_STABLECOINS:
        try:
            stablecoin_ids = fetch_stablecoin_ids(
                session=session,
                rate_limiter=limiter,
                cache_dir=cache_dir,
                vs_currency=BASE_CURRENCY,
            )
        except Exception:
            stablecoin_ids = []

    universe = fetch_universe(
        session=session,
        rate_limiter=limiter,
        cache_dir=cache_dir,
        vs_currency=BASE_CURRENCY,
        universe_size=TOP_N,
        exclude_ids=stablecoin_ids,
    )
    df = pd.DataFrame(universe)
    if not df.empty:
        df = df[["id", "symbol", "name", "market_cap", "current_price"]]
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    df.to_csv(DATA_DIR / "coingecko_top200.csv", index=False)
    return df


def fetch_defillama_catalog(client: DefiLlamaClient) -> Tuple[List[dict], List[dict]]:
    protocols = client.get("/api/protocols")
    chains = client.get("/api/v2/chains")
    if isinstance(protocols, dict):
        protocols = protocols.get("protocols") or protocols.get("data") or []
    if isinstance(chains, dict):
        chains = chains.get("chains") or chains.get("data") or []
    return protocols or [], chains or []


def build_defillama_mapping(
    coins: pd.DataFrame, protocols: List[dict], chains: List[dict]
) -> pd.DataFrame:
    proto_by_gecko: Dict[str, dict] = {}
    proto_by_symbol: Dict[str, dict] = {}
    proto_by_name: Dict[str, dict] = {}
    for p in protocols:
        gecko = p.get("gecko_id")
        if gecko:
            proto_by_gecko[str(gecko).lower()] = p
        symbol = p.get("symbol") or p.get("tokenSymbol") or p.get("symbolName")
        name = p.get("name")
        if symbol:
            proto_by_symbol.setdefault(norm(str(symbol)), p)
        if name:
            proto_by_name.setdefault(norm(str(name)), p)

    chain_by_name: Dict[str, dict] = {}
    chain_by_symbol: Dict[str, dict] = {}
    for c in chains:
        name = c.get("name") or c.get("chain")
        symbol = c.get("tokenSymbol") or c.get("symbol")
        if name:
            chain_by_name.setdefault(norm(str(name)), c)
        if symbol:
            chain_by_symbol.setdefault(norm(str(symbol)), c)

    rows = []
    for _, coin in coins.iterrows():
        coin_id = str(coin.get("id") or "").strip()
        name = str(coin.get("name") or "").strip()
        symbol = str(coin.get("symbol") or "").strip()
        if not coin_id:
            continue

        did = ""
        dtype = ""
        method = "unmatched"

        if coin_id.lower() in proto_by_gecko:
            proto = proto_by_gecko[coin_id.lower()]
            did = proto.get("slug") or proto.get("id") or proto.get("name") or ""
            dtype = "protocol"
            method = "gecko_id"
        else:
            n_symbol = norm(symbol)
            n_name = norm(name)
            if n_symbol and n_name and n_symbol in proto_by_symbol and n_name in proto_by_name:
                proto = proto_by_symbol[n_symbol]
                if norm(str(proto.get("name", ""))) == n_name:
                    did = proto.get("slug") or proto.get("id") or proto.get("name") or ""
                    dtype = "protocol"
                    method = "symbol+name"
            if not did and n_name in proto_by_name:
                proto = proto_by_name[n_name]
                did = proto.get("slug") or proto.get("id") or proto.get("name") or ""
                dtype = "protocol"
                method = "name"
            if not did and n_name in chain_by_name:
                chain = chain_by_name[n_name]
                did = chain.get("name") or chain.get("chain") or ""
                dtype = "chain"
                method = "chain_name"
            if not did and n_symbol in proto_by_symbol:
                proto = proto_by_symbol[n_symbol]
                did = proto.get("slug") or proto.get("id") or proto.get("name") or ""
                dtype = "protocol"
                method = "symbol"
            if not did and n_symbol in chain_by_symbol:
                chain = chain_by_symbol[n_symbol]
                did = chain.get("name") or chain.get("chain") or ""
                dtype = "chain"
                method = "chain_symbol"

        rows.append(
            [coin_id, symbol, name, dtype, did, method]
        )

    df = pd.DataFrame(
        rows,
        columns=[
            "coin_id",
            "coin_symbol",
            "coin_name",
            "defillama_type",
            "defillama_id",
            "defillama_match_method",
        ],
    )
    df.to_csv(DATA_DIR / "defillama_mapping.csv", index=False)
    return df


def fetch_santiment_catalog(api_key: str, page_size: int = 200) -> List[dict]:
    page = 1
    projects: List[dict] = []
    while True:
        query = f"""
        {{
          allProjects(
            selector: {{
              pagination: {{ page: {page}, pageSize: {page_size} }}
            }}
          ) {{
            slug
            name
            ticker
          }}
        }}
        """
        data = graphql_request(api_key, query)
        batch = data.get("allProjects") or []
        if not batch:
            break
        projects.extend(batch)
        if len(batch) < page_size:
            break
        page += 1
    return projects


def build_santiment_mapping(coins: pd.DataFrame, projects: List[dict]) -> pd.DataFrame:
    slug_map = {p.get("slug"): p for p in projects if p.get("slug")}
    by_ticker: Dict[str, List[dict]] = {}
    by_name: Dict[str, List[dict]] = {}
    for p in projects:
        ticker = p.get("ticker") or ""
        name = p.get("name") or ""
        if ticker:
            by_ticker.setdefault(norm(ticker), []).append(p)
        if name:
            by_name.setdefault(norm(name), []).append(p)

    rows = []
    for _, coin in coins.iterrows():
        coin_id = str(coin.get("id") or "").strip()
        symbol = str(coin.get("symbol") or "").strip()
        name = str(coin.get("name") or "").strip()
        slug = ""
        method = "unmatched"

        if coin_id in slug_map:
            slug = coin_id
            method = "slug"
        else:
            candidates = by_ticker.get(norm(symbol), [])
            if len(candidates) == 1:
                slug = candidates[0].get("slug") or ""
                method = "ticker"
            elif len(candidates) > 1:
                name_norm = norm(name)
                matched = [p for p in candidates if norm(p.get("name") or "") == name_norm]
                if len(matched) == 1:
                    slug = matched[0].get("slug") or ""
                    method = "ticker+name"
            if not slug:
                name_candidates = by_name.get(norm(name), [])
                if len(name_candidates) == 1:
                    slug = name_candidates[0].get("slug") or ""
                    method = "name"

        rows.append([coin_id, symbol, name, slug, method])

    df = pd.DataFrame(
        rows,
        columns=["coin_id", "coin_symbol", "coin_name", "santiment_slug", "santiment_match_method"],
    )
    df.to_csv(DATA_DIR / "santiment_mapping.csv", index=False)
    return df


def fetch_defillama_series(
    client: DefiLlamaClient,
    entity_type: str,
    entity_id: str,
    metric: str,
) -> List[Tuple[date, float]]:
    if entity_type == "protocol":
        path = f"/api/summary/fees/{quote(entity_id)}"
    elif entity_type == "chain":
        path = f"/api/overview/fees/{quote(entity_id)}"
    else:
        return []
    data_type = "dailyFees" if metric == "fees" else "dailyRevenue"
    try:
        payload = client.get(path, params={"dataType": data_type})
    except Exception:
        return []
    series = auto_extract_series(payload)
    rows: List[Tuple[date, float]] = []
    for dt, val in series:
        d = dt.date()
        if d < DATE_FROM or d > DATE_TO:
            continue
        rows.append((d, float(val)))
    return rows


def fetch_defillama_metrics(
    client: DefiLlamaClient,
    entities: pd.DataFrame,
) -> pd.DataFrame:
    rows: List[Tuple[str, str, date, float]] = []
    items = entities[["defillama_type", "defillama_id"]].dropna()
    items = items[items["defillama_id"] != ""].drop_duplicates()

    def _run(entity_type: str, entity_id: str, metric: str) -> List[Tuple[str, str, date, float]]:
        series = fetch_defillama_series(client, entity_type, entity_id, metric)
        return [(entity_id, metric, d, val) for d, val in series]

    from concurrent.futures import ThreadPoolExecutor, as_completed

    futures = []
    with ThreadPoolExecutor(max_workers=8) as executor:
        for _, row in items.iterrows():
            entity_type = row["defillama_type"]
            entity_id = row["defillama_id"]
            for metric in ("fees", "revenue"):
                futures.append(executor.submit(_run, entity_type, entity_id, metric))
        for future in as_completed(futures):
            rows.extend(future.result())

    df = pd.DataFrame(rows, columns=["entity_id", "metric", "date", "value"])
    if not df.empty:
        df.to_csv(DATA_DIR / "defillama_daily.csv", index=False)
    return df


def fetch_santiment_metric(
    api_key: str,
    slugs: List[str],
    metric: str,
    date_from: str,
    date_to: str,
) -> pd.DataFrame:
    rows: List[Tuple[str, date, float]] = []
    series_map: Dict[str, List[dict]] = {}
    # Batch size 25 to keep payloads manageable.
    batch_size = 25
    for i in range(0, len(slugs), batch_size):
        batch = slugs[i : i + batch_size]
        slug_list = ",".join([f'"{s}"' for s in batch])
        query = f"""
        {{
          getMetric(metric: "{metric}") {{
            timeseriesDataPerSlugJson(
              from: "{date_from}"
              to: "{date_to}"
              interval: "1d"
              selector: {{ slugs: [{slug_list}] }}
            )
          }}
        }}
        """
        data = graphql_request(api_key, query)
        payload = data.get("getMetric", {}).get("timeseriesDataPerSlugJson")
        if payload is None:
            raise RuntimeError(f"Empty payload for metric {metric}")
        for slug, series in normalize_timeseries_payload(payload):
            series_map.setdefault(slug, []).extend(series)

    for slug, series in series_map.items():
        for point in series:
            if not isinstance(point, dict):
                continue
            dt_raw = point.get("datetime")
            value = point.get("value")
            if dt_raw is None or value is None:
                continue
            d = parse_dt(dt_raw).date()
            if d < DATE_FROM or d > DATE_TO:
                continue
            rows.append((slug, d, float(value)))

    df = pd.DataFrame(rows, columns=["slug", "date", "value"])
    df.to_csv(DATA_DIR / f"santiment_{metric}.csv", index=False)
    return df


def aggregate_monthly_defillama(df: pd.DataFrame) -> pd.DataFrame:
    if df.empty:
        return df
    df = df.copy()
    df["date"] = pd.to_datetime(df["date"], utc=True)
    df["month"] = df["date"].dt.to_period("M").dt.to_timestamp()
    monthly = df.groupby(["entity_id", "metric", "month"])["value"].sum().reset_index()
    return monthly


def aggregate_monthly_santiment(df: pd.DataFrame, metric_name: str) -> pd.DataFrame:
    if df.empty:
        return df
    df = df.copy()
    df["date"] = pd.to_datetime(df["date"], utc=True)
    df["month"] = df["date"].dt.to_period("M").dt.to_timestamp()
    monthly = df.groupby(["slug", "month"])["value"].mean().reset_index()
    monthly.rename(columns={"value": metric_name}, inplace=True)
    return monthly


def build_monthly_dataset(
    coins: pd.DataFrame,
    defillama_map: pd.DataFrame,
    santiment_map: pd.DataFrame,
    defillama_monthly: pd.DataFrame,
    price_monthly: pd.DataFrame,
    mcap_monthly: pd.DataFrame,
) -> pd.DataFrame:
    base = coins[["id", "symbol", "name"]].rename(
        columns={"id": "coin_id", "symbol": "coin_symbol", "name": "coin_name"}
    )
    months = pd.DataFrame({"month": month_index(DATE_FROM, DATE_TO)})
    base["__key"] = 1
    months["__key"] = 1
    base = base.merge(months, on="__key", how="left").drop(columns=["__key"])

    base = base.merge(defillama_map, on=["coin_id", "coin_symbol", "coin_name"], how="left")
    base = base.merge(santiment_map, on=["coin_id", "coin_symbol", "coin_name"], how="left")

    fees = defillama_monthly[defillama_monthly["metric"] == "fees"].rename(columns={"value": "fees"})
    revenue = defillama_monthly[defillama_monthly["metric"] == "revenue"].rename(
        columns={"value": "revenue"}
    )

    combined = base.merge(
        fees[["entity_id", "month", "fees"]],
        left_on=["defillama_id", "month"],
        right_on=["entity_id", "month"],
        how="left",
    ).drop(columns=["entity_id"], errors="ignore")

    combined = combined.merge(
        revenue[["entity_id", "month", "revenue"]],
        left_on=["defillama_id", "month"],
        right_on=["entity_id", "month"],
        how="left",
    ).drop(columns=["entity_id"], errors="ignore")

    combined = combined.merge(
        price_monthly,
        left_on=["santiment_slug", "month"],
        right_on=["slug", "month"],
        how="left",
    ).drop(columns=["slug"], errors="ignore")

    combined = combined.merge(
        mcap_monthly,
        left_on=["santiment_slug", "month"],
        right_on=["slug", "month"],
        how="left",
    ).drop(columns=["slug"], errors="ignore")

    combined["pf_multiple"] = combined.apply(
        lambda row: row["marketcap_usd"] / row["fees"]
        if pd.notna(row.get("marketcap_usd")) and pd.notna(row.get("fees")) and row.get("fees") > 0
        else float("nan"),
        axis=1,
    )
    return combined


def compute_correlations(monthly: pd.DataFrame) -> pd.DataFrame:
    rows = []
    for coin_id, group in monthly.groupby("coin_id"):
        subset = group.dropna(subset=["revenue", "price_usd"])
        n = len(subset)
        corr = float("nan")
        if n >= 3:
            corr = subset["revenue"].corr(subset["price_usd"])
        rows.append(
            [
                coin_id,
                group["coin_symbol"].iloc[0],
                group["coin_name"].iloc[0],
                group["santiment_slug"].iloc[0],
                group["defillama_id"].iloc[0],
                n,
                corr,
            ]
        )
    return pd.DataFrame(
        rows,
        columns=[
            "coin_id",
            "coin_symbol",
            "coin_name",
            "santiment_slug",
            "defillama_id",
            "months_used",
            "price_revenue_corr",
        ],
    )


def compute_coverage(monthly: pd.DataFrame) -> CoverageStats:
    total = monthly["coin_id"].nunique()
    with_santiment = monthly.dropna(subset=["price_usd"]).groupby("coin_id").size().shape[0]
    with_fees = monthly.dropna(subset=["fees"]).groupby("coin_id").size().shape[0]
    with_rev = monthly.dropna(subset=["revenue"]).groupby("coin_id").size().shape[0]
    return CoverageStats(
        total_tokens=total,
        with_santiment=with_santiment,
        with_defillama_fees=with_fees,
        with_defillama_revenue=with_rev,
    )


def write_excel(
    monthly: pd.DataFrame,
    correlations: pd.DataFrame,
    defillama_map: pd.DataFrame,
    santiment_map: pd.DataFrame,
    coverage: CoverageStats,
    output_path: Path,
) -> None:
    summary_rows = [
        ["Date range", f"{DATE_FROM.isoformat()} to {DATE_TO.isoformat()}"],
        ["Top N", TOP_N],
        ["Total tokens", coverage.total_tokens],
        ["With Santiment price", coverage.with_santiment],
        ["With DefiLlama fees", coverage.with_defillama_fees],
        ["With DefiLlama revenue", coverage.with_defillama_revenue],
    ]
    summary_df = pd.DataFrame(summary_rows, columns=["metric", "value"])

    with pd.ExcelWriter(output_path, engine="xlsxwriter") as writer:
        summary_df.to_excel(writer, sheet_name="summary", index=False)
        monthly.to_excel(writer, sheet_name="monthly_metrics", index=False)
        correlations.to_excel(writer, sheet_name="correlations", index=False)
        defillama_map.to_excel(writer, sheet_name="defillama_mapping", index=False)
        santiment_map.to_excel(writer, sheet_name="santiment_mapping", index=False)


def _save_chart(fig, path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    fig.savefig(path, dpi=150, bbox_inches="tight")
    plt.close(fig)


def build_charts(
    monthly: pd.DataFrame,
    correlations: pd.DataFrame,
) -> Dict[str, Path]:
    charts: Dict[str, Path] = {}
    TMP_PDF_DIR.mkdir(parents=True, exist_ok=True)

    # Aggregate fees/revenue over time
    agg = monthly.groupby("month")[["fees", "revenue"]].sum().reset_index()
    fig, ax = plt.subplots(figsize=(8, 4))
    ax.plot(agg["month"], agg["fees"], label="Fees", color="#2A6F97")
    ax.plot(agg["month"], agg["revenue"], label="Revenue", color="#D1495B")
    ax.set_title("Aggregate Fees and Revenue by Month")
    ax.set_ylabel("USD")
    ax.grid(True, alpha=0.3)
    ax.legend()
    fig.autofmt_xdate()
    path = TMP_PDF_DIR / "fees_revenue_over_time.png"
    _save_chart(fig, path)
    charts["fees_revenue"] = path

    # PF multiple distribution (avg per token)
    pf = (
        monthly.groupby("coin_id")["pf_multiple"]
        .mean()
        .replace([math.inf, -math.inf], float("nan"))
        .dropna()
    )
    fig, ax = plt.subplots(figsize=(8, 4))
    ax.hist(pf, bins=30, color="#6A994E", alpha=0.85)
    ax.set_title("Distribution of Average PF Multiple")
    ax.set_xlabel("PF Multiple (Market Cap / Monthly Fees)")
    ax.set_ylabel("Tokens")
    ax.grid(True, alpha=0.3)
    path = TMP_PDF_DIR / "pf_distribution.png"
    _save_chart(fig, path)
    charts["pf_distribution"] = path

    # Correlation distribution
    corr = correlations["price_revenue_corr"].dropna()
    fig, ax = plt.subplots(figsize=(8, 4))
    ax.hist(corr, bins=20, color="#1D3557", alpha=0.85)
    ax.set_title("Price vs Revenue Correlation (12 months)")
    ax.set_xlabel("Correlation")
    ax.set_ylabel("Tokens")
    ax.grid(True, alpha=0.3)
    path = TMP_PDF_DIR / "corr_distribution.png"
    _save_chart(fig, path)
    charts["corr_distribution"] = path

    return charts


def build_tables(
    monthly: pd.DataFrame,
    correlations: pd.DataFrame,
) -> Dict[str, pd.DataFrame]:
    tables: Dict[str, pd.DataFrame] = {}

    avg_pf = (
        monthly.groupby(["coin_id", "coin_symbol", "coin_name"])["pf_multiple"]
        .mean()
        .reset_index()
        .dropna()
        .sort_values("pf_multiple", ascending=False)
    )
    tables["top_pf"] = avg_pf.head(10)
    tables["bottom_pf"] = avg_pf.tail(10).sort_values("pf_multiple")

    corr_sorted = correlations.dropna(subset=["price_revenue_corr"]).sort_values(
        "price_revenue_corr", ascending=False
    )
    tables["top_corr"] = corr_sorted.head(10)
    tables["bottom_corr"] = corr_sorted.tail(10)

    return tables


def generate_pdf(
    monthly: pd.DataFrame,
    correlations: pd.DataFrame,
    coverage: CoverageStats,
    output_path: Path,
) -> None:
    charts = build_charts(monthly, correlations)
    tables = build_tables(monthly, correlations)

    styles = getSampleStyleSheet()
    title_style = styles["Title"]
    body_style = styles["BodyText"]
    body_style.spaceAfter = 10
    h2 = ParagraphStyle("Heading2", parent=styles["Heading2"], spaceAfter=8)
    small = ParagraphStyle("Small", parent=styles["BodyText"], fontSize=9, leading=12)

    doc = SimpleDocTemplate(
        str(output_path),
        pagesize=LETTER,
        leftMargin=0.75 * inch,
        rightMargin=0.75 * inch,
        topMargin=0.75 * inch,
        bottomMargin=0.75 * inch,
    )
    story: List[object] = []

    story.append(Paragraph("Top 200 Token PF Multiples and Revenue Correlations", title_style))
    story.append(Paragraph(f"Date range: {DATE_FROM.isoformat()} to {DATE_TO.isoformat()}", body_style))
    story.append(Paragraph("Sources: CoinGecko (market cap ranking), DefiLlama (fees and revenue), Santiment (price and market cap).", small))
    story.append(Spacer(1, 12))

    story.append(Paragraph("Executive Summary", h2))
    summary_points = [
        f"Total tokens analyzed: {coverage.total_tokens}.",
        f"Tokens with Santiment price coverage: {coverage.with_santiment}.",
        f"Tokens with DefiLlama fees coverage: {coverage.with_defillama_fees}.",
        f"Tokens with DefiLlama revenue coverage: {coverage.with_defillama_revenue}.",
        "PF multiple is computed as monthly average market cap divided by monthly fees.",
        "Correlation is Pearson correlation between monthly revenue and monthly average price.",
    ]
    for item in summary_points:
        story.append(Paragraph(f"- {item}", body_style))

    story.append(Spacer(1, 12))
    story.append(Paragraph("Coverage and Aggregate Trends", h2))
    if "fees_revenue" in charts:
        story.append(Image(str(charts["fees_revenue"]), width=6.5 * inch, height=3.2 * inch))
        story.append(Spacer(1, 10))

    story.append(Paragraph("PF Multiples", h2))
    if "pf_distribution" in charts:
        story.append(Image(str(charts["pf_distribution"]), width=6.5 * inch, height=3.2 * inch))

    for label in ("top_pf", "bottom_pf"):
        df = tables[label][["coin_symbol", "coin_name", "pf_multiple"]]
        data = [df.columns.tolist()] + df.round(2).values.tolist()
        table = Table(data, hAlign="LEFT")
        table.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#1D3557")),
                    ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                    ("GRID", (0, 0), (-1, -1), 0.25, colors.grey),
                    ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ]
            )
        )
        story.append(Spacer(1, 6))
        story.append(Paragraph("Highest PF Multiples" if label == "top_pf" else "Lowest PF Multiples", body_style))
        story.append(table)

    story.append(PageBreak())

    story.append(Paragraph("Price and Revenue Correlations", h2))
    if "corr_distribution" in charts:
        story.append(Image(str(charts["corr_distribution"]), width=6.5 * inch, height=3.2 * inch))

    for label in ("top_corr", "bottom_corr"):
        df = tables[label][["coin_symbol", "coin_name", "price_revenue_corr", "months_used"]]
        data = [df.columns.tolist()] + df.round(3).values.tolist()
        table = Table(data, hAlign="LEFT")
        table.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#457B9D")),
                    ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                    ("GRID", (0, 0), (-1, -1), 0.25, colors.grey),
                    ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ]
            )
        )
        story.append(Spacer(1, 6))
        story.append(Paragraph("Highest Correlations" if label == "top_corr" else "Lowest Correlations", body_style))
        story.append(table)

    story.append(PageBreak())
    story.append(Paragraph("Methodology", h2))
    methodology = [
        "Universe: Top 200 tokens by market cap from CoinGecko.",
        "Price and market cap: Santiment daily metrics aggregated to monthly averages.",
        "Fees and revenue: DefiLlama daily metrics aggregated to monthly totals.",
        "PF multiple: monthly average market cap divided by monthly fees.",
        "Correlation: Pearson correlation between monthly revenue and monthly average price per token.",
        "Missing data: tokens without required series are left blank and excluded from correlations.",
    ]
    for item in methodology:
        story.append(Paragraph(f"- {item}", body_style))

    doc.build(story)


def main() -> None:
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    PDF_DIR.mkdir(parents=True, exist_ok=True)
    DATA_DIR.mkdir(parents=True, exist_ok=True)

    santiment_key = get_santiment_key(ROOT)
    defillama_key = get_defillama_key()

    print("Fetching top 200 tokens from CoinGecko...")
    coins = fetch_top_coingecko()
    print(f"Universe size: {len(coins)}")

    print("Fetching DefiLlama catalog...")
    client = DefiLlamaClient(
        defillama_key,
        base_url="https://pro-api.llama.fi",
        use_key_in_path=True,
        rate_limiter=RateLimiter(600),
        cache_dir=CACHE_DIR / "defillama",
    )
    protocols, chains = fetch_defillama_catalog(client)
    defillama_map = build_defillama_mapping(coins, protocols, chains)

    print("Fetching Santiment catalog...")
    projects = fetch_santiment_catalog(santiment_key)
    santiment_map = build_santiment_mapping(coins, projects)

    print("Fetching DefiLlama fees and revenue series...")
    defillama_daily = fetch_defillama_metrics(client, defillama_map)
    defillama_monthly = aggregate_monthly_defillama(defillama_daily)

    print("Fetching Santiment price and market cap series...")
    slugs = santiment_map["santiment_slug"].dropna()
    slugs = [s for s in slugs if isinstance(s, str) and s.strip()]
    date_from = f"{DATE_FROM.isoformat()}T00:00:00Z"
    date_to = f"{DATE_TO.isoformat()}T23:59:59Z"

    price_daily = fetch_santiment_metric(
        santiment_key, slugs, "daily_closing_price_usd", date_from, date_to
    )
    mcap_daily = fetch_santiment_metric(santiment_key, slugs, "marketcap_usd", date_from, date_to)

    price_monthly = aggregate_monthly_santiment(price_daily, "price_usd")
    mcap_monthly = aggregate_monthly_santiment(mcap_daily, "marketcap_usd")

    monthly = build_monthly_dataset(
        coins,
        defillama_map,
        santiment_map,
        defillama_monthly,
        price_monthly,
        mcap_monthly,
    )
    monthly.to_csv(DATA_DIR / "monthly_metrics.csv", index=False)

    correlations = compute_correlations(monthly)
    correlations.to_csv(DATA_DIR / "correlations.csv", index=False)

    coverage = compute_coverage(monthly)
    excel_path = OUTPUT_DIR / "pf_multiple_report.xlsx"
    print(f"Writing Excel to {excel_path}...")
    write_excel(monthly, correlations, defillama_map, santiment_map, coverage, excel_path)

    pdf_path = PDF_DIR / "pf_multiple_report.pdf"
    print(f"Writing PDF to {pdf_path}...")
    generate_pdf(monthly, correlations, coverage, pdf_path)

    print("Done.")


if __name__ == "__main__":
    main()
