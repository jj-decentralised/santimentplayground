#!/usr/bin/env python3
from __future__ import annotations

import argparse
import os
import statistics
from dataclasses import dataclass
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Dict, Iterable, List, Optional, Tuple
from urllib.parse import quote

import openpyxl

from defillama.config import load_config
from defillama.defillama_api import DefiLlamaClient
from defillama.http import RateLimiter
from defillama.metrics import load_metrics
from defillama.auto_series import auto_extract_series
from lib.santiment_client import (
    get_api_key as get_santiment_key,
    get_timeseries_per_slug,
    parse_dt,
    graphql_request,
)

ROOT = Path(__file__).resolve().parents[1]
TEMPLATE_PATH = ROOT / "metadao_valuation.xlsx"
DEFAULT_OUTPUT = ROOT / "output" / "metadao_valuation.xlsx"
METRICS_PATH = ROOT / "data" / "defillama_metrics.json"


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


def build_defillama_client(api_key: str) -> DefiLlamaClient:
    _, _, auth_cfg = load_metrics(METRICS_PATH)
    cfg = load_config(ROOT)
    limiter = RateLimiter(cfg.defillama.per_minute)
    cache_dir = cfg.cache_dir / "defillama"
    base_url = auth_cfg.base_url or "https://pro-api.llama.fi"
    return DefiLlamaClient(
        api_key=api_key,
        base_url=base_url,
        use_key_in_path=auth_cfg.key_in_path,
        rate_limiter=limiter,
        cache_dir=cache_dir,
    )


def fetch_protocols(client: DefiLlamaClient) -> List[dict]:
    endpoint_cfg, _, _ = load_metrics(METRICS_PATH)
    path = endpoint_cfg.protocols_path or "/api/protocols"
    payload = client.get(path)
    if isinstance(payload, dict):
        for key in ("protocols", "data"):
            if isinstance(payload.get(key), list):
                return payload[key]
    if isinstance(payload, list):
        return payload
    return []


def fetch_protocol_detail(client: DefiLlamaClient, slug: str) -> Dict[str, object]:
    try:
        return client.get(f"/api/protocol/{quote(slug)}")
    except Exception:
        return {}


def fetch_fee_revenue_series(
    client: DefiLlamaClient, slug: str, data_type: str
) -> List[Tuple[date, float]]:
    try:
        payload = client.get(f"/api/summary/fees/{quote(slug)}", params={"dataType": data_type})
    except Exception:
        return []
    series = auto_extract_series(payload)
    rows: List[Tuple[date, float]] = []
    for dt, val in series:
        if val is None:
            continue
        rows.append((dt.date(), float(val)))
    return rows


def fetch_volume_series(client: DefiLlamaClient, slug: str) -> List[Tuple[date, float]]:
    candidates = [
        (f"/api/summary/dexs/{quote(slug)}", {"dataType": "dailyVolume"}),
        (f"/api/summary/dexs/{quote(slug)}", None),
        (f"/api/dexs/summary/{quote(slug)}", {"dataType": "dailyVolume"}),
        (f"/api/summary/volume/{quote(slug)}", None),
    ]
    for path, params in candidates:
        try:
            payload = client.get(path, params=params)
            series = auto_extract_series(payload)
        except Exception:
            continue
        rows: List[Tuple[date, float]] = []
        for dt, val in series:
            if val is None:
                continue
            rows.append((dt.date(), float(val)))
        if rows:
            return rows
    return []


def compute_window_sums(series: List[Tuple[date, float]], windows: Iterable[int]) -> Dict[int, float]:
    if not series:
        return {}
    by_date: Dict[date, float] = {}
    for dt, val in series:
        by_date[dt] = float(val)
    dates = sorted(by_date)
    latest = dates[-1]
    sums: Dict[int, float] = {}
    for window in windows:
        cutoff = latest - timedelta(days=window - 1)
        total = 0.0
        for d in dates:
            if d < cutoff:
                continue
            if d > latest:
                break
            total += by_date[d]
        sums[window] = total
    sums[0] = sum(by_date.values())
    return sums


def series_as_of(series: List[Tuple[date, float]]) -> Optional[date]:
    if not series:
        return None
    return max(dt for dt, _ in series)


def pick_first(payload: Dict[str, object], keys: Iterable[str]) -> Optional[float]:
    for key in keys:
        val = payload.get(key)
        if val is None:
            continue
        try:
            return float(val)
        except (TypeError, ValueError):
            continue
    return None


def norm(value: str) -> str:
    return "".join([c for c in value.lower() if c.isalnum()])


def fetch_santiment_catalog(api_key: str) -> List[dict]:
    page = 1
    projects: List[dict] = []
    while True:
        query = f"""
        {{
          allProjects(
            selector: {{
              pagination: {{ page: {page}, pageSize: 200 }}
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
        if len(batch) < 200:
            break
        page += 1
    return projects


def build_santiment_index(projects: List[dict]) -> Dict[str, Dict[str, List[dict]]]:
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
    return {"slug": slug_map, "ticker": by_ticker, "name": by_name}


def match_santiment_slug(
    slug: str, ticker: str, name: str, index: Dict[str, Dict[str, List[dict]]]
) -> Tuple[Optional[str], str]:
    slug_map = index["slug"]
    if slug in slug_map:
        return slug, "slug"
    ticker_norm = norm(ticker)
    name_norm = norm(name)
    candidates = index["ticker"].get(ticker_norm, [])
    if len(candidates) == 1:
        return candidates[0].get("slug"), "ticker"
    if len(candidates) > 1 and name_norm:
        matched = [p for p in candidates if norm(p.get("name") or "") == name_norm]
        if len(matched) == 1:
            return matched[0].get("slug"), "ticker+name"
    name_candidates = index["name"].get(name_norm, [])
    if len(name_candidates) == 1:
        return name_candidates[0].get("slug"), "name"
    return None, "unmatched"


def fetch_santiment_marketcap(
    api_key: str, slug: str, date_from: str, date_to: str
) -> Tuple[Optional[float], Optional[date]]:
    series_map = get_timeseries_per_slug(
        api_key=api_key,
        metric="marketcap_usd",
        slugs=[slug],
        date_from=date_from,
        date_to=date_to,
        interval="1d",
    )
    series = series_map.get(slug) or []
    if not series:
        return None, None
    latest = None
    latest_val = None
    for point in series:
        dt_raw = point.get("datetime")
        value = point.get("value")
        if dt_raw is None or value is None:
            continue
        d = parse_dt(dt_raw).date()
        if latest is None or d > latest:
            latest = d
            latest_val = float(value)
    return latest_val, latest


@dataclass
class ProtocolMetrics:
    slug: str
    name: str
    category: str
    chains: List[str]
    ticker: str
    market_cap: Optional[float]
    market_cap_source: str
    fees_365d: Optional[float]
    revenue_365d: Optional[float]
    fees_summary: Dict[str, Optional[float]]
    revenue_summary: Dict[str, Optional[float]]
    volume_summary: Dict[str, Optional[float]]
    santiment_slug: Optional[str]
    santiment_match_method: str


def select_peers(protocols: List[dict], meta_slug: str, peer_count: int) -> List[dict]:
    meta = next((p for p in protocols if p.get("slug") == meta_slug), None)
    if not meta:
        raise RuntimeError(f"MetaDAO slug {meta_slug} not found in /api/protocols")
    meta_category = meta.get("category") or ""
    meta_chains = set(meta.get("chains") or [])

    def score(p: dict) -> float:
        tvl = p.get("tvl")
        mcap = p.get("mcap")
        try:
            if tvl is not None:
                return float(tvl)
            if mcap is not None:
                return float(mcap)
        except (TypeError, ValueError):
            pass
        return 0.0

    candidates: List[dict] = []
    for p in protocols:
        if p.get("slug") == meta_slug:
            continue
        if meta_category and p.get("category") != meta_category:
            continue
        chains = set(p.get("chains") or [])
        if meta_chains and chains and not meta_chains.intersection(chains):
            continue
        candidates.append(p)

    candidates = sorted(candidates, key=score, reverse=True)
    peers = candidates[:peer_count]
    pump = next((p for p in protocols if p.get("slug") == "pump"), None)
    if pump and all(p.get("slug") != "pump" for p in peers):
        peers = [pump] + peers
    return peers


def protocol_market_cap(
    santiment_key: Optional[str],
    santiment_index: Optional[Dict[str, Dict[str, List[dict]]]],
    protocol: dict,
    date_from: str,
    date_to: str,
) -> Tuple[Optional[float], str, Optional[str], str]:
    slug = protocol.get("slug") or ""
    ticker = protocol.get("symbol") or protocol.get("tokenSymbol") or ""
    name = protocol.get("name") or ""
    if santiment_key and santiment_index:
        sant_slug, match_method = match_santiment_slug(slug, str(ticker), str(name), santiment_index)
        if sant_slug:
            mcap, _ = fetch_santiment_marketcap(santiment_key, sant_slug, date_from, date_to)
            if mcap is not None:
                return mcap, "santiment", sant_slug, match_method
    else:
        sant_slug = None
        match_method = "skipped"
    mcap = None
    try:
        mcap = float(protocol.get("mcap")) if protocol.get("mcap") is not None else None
    except (TypeError, ValueError):
        mcap = None
    return mcap, "defillama", sant_slug, match_method


def load_inputs_sheet(ws) -> Dict[str, int]:
    metric_rows: Dict[str, int] = {}
    for row in ws.iter_rows(min_row=1, max_row=200):
        value = row[0].value
        if isinstance(value, str):
            metric_rows[value.strip()] = row[0].row
    return metric_rows


def set_metric(ws, metric_rows: Dict[str, int], metric: str, meta_value, pump_value) -> None:
    row = metric_rows.get(metric)
    if not row:
        return
    if meta_value is not None:
        ws.cell(row=row, column=2, value=meta_value)
    if pump_value is not None:
        ws.cell(row=row, column=3, value=pump_value)


def build_protocol_metrics(
    client: DefiLlamaClient,
    santiment_key: Optional[str],
    santiment_index: Optional[Dict[str, Dict[str, List[dict]]]],
    protocol: dict,
    window_days: int,
    date_from: str,
    date_to: str,
) -> ProtocolMetrics:
    slug = protocol.get("slug") or ""
    name = protocol.get("name") or slug
    category = protocol.get("category") or ""
    chains = protocol.get("chains") or []
    ticker = protocol.get("symbol") or protocol.get("tokenSymbol") or ""

    fees_series = fetch_fee_revenue_series(client, slug, "dailyFees")
    revenue_series = fetch_fee_revenue_series(client, slug, "dailyRevenue")
    volume_series = fetch_volume_series(client, slug)

    fees_sums = compute_window_sums(fees_series, [1, 7, 30, window_days])
    revenue_sums = compute_window_sums(revenue_series, [1, 7, 30, window_days])
    volume_sums = compute_window_sums(volume_series, [1, 7, 30, window_days])

    market_cap, market_cap_source, sant_slug, match_method = protocol_market_cap(
        santiment_key, santiment_index, protocol, date_from, date_to
    )

    return ProtocolMetrics(
        slug=slug,
        name=name,
        category=category,
        chains=chains,
        ticker=str(ticker),
        market_cap=market_cap,
        market_cap_source=market_cap_source,
        fees_365d=fees_sums.get(window_days),
        revenue_365d=revenue_sums.get(window_days),
        fees_summary={
            "1d": fees_sums.get(1),
            "7d": fees_sums.get(7),
            "30d": fees_sums.get(30),
            "annualized": (fees_sums.get(30) or 0.0) / 30.0 * 365.0 if fees_sums.get(30) else None,
            "cumulative": fees_sums.get(0),
        },
        revenue_summary={
            "1d": revenue_sums.get(1),
            "7d": revenue_sums.get(7),
            "30d": revenue_sums.get(30),
            "annualized": (revenue_sums.get(30) or 0.0) / 30.0 * 365.0
            if revenue_sums.get(30)
            else None,
            "cumulative": revenue_sums.get(0),
        },
        volume_summary={
            "1d": volume_sums.get(1),
            "7d": volume_sums.get(7),
            "30d": volume_sums.get(30),
            "cumulative": volume_sums.get(0),
        },
        santiment_slug=sant_slug,
        santiment_match_method=match_method,
    )


def median(values: List[float]) -> Optional[float]:
    cleaned = [v for v in values if v is not None and v > 0]
    if not cleaned:
        return None
    return float(statistics.median(cleaned))


def update_inputs_sheet(
    ws,
    metric_rows: Dict[str, int],
    meta: ProtocolMetrics,
    pump: Optional[ProtocolMetrics],
    meta_detail: Dict[str, object],
    as_of: Optional[date],
) -> None:
    if as_of:
        set_metric(ws, metric_rows, "As of (date)", as_of.isoformat(), as_of.isoformat())

    tvl = pick_first(meta_detail, ["tvl", "tvlUsd", "tvlUSD"])
    fdv = pick_first(meta_detail, ["fdv", "fdvUsd", "fdvUSD"])
    price = pick_first(meta_detail, ["price", "tokenPrice", "token_price"])
    ath = pick_first(meta_detail, ["ath", "allTimeHigh"])
    atl = pick_first(meta_detail, ["atl", "allTimeLow"])

    set_metric(ws, metric_rows, "TVL (USD)", tvl, None)
    set_metric(ws, metric_rows, "Market Cap (USD)", meta.market_cap, None)
    set_metric(ws, metric_rows, "FDV (USD)", fdv, None)
    set_metric(ws, metric_rows, "Token Price (USD)", price, None)
    set_metric(ws, metric_rows, "All Time High (USD)", ath, None)
    set_metric(ws, metric_rows, "All Time Low (USD)", atl, None)

    set_metric(ws, metric_rows, "DEX Volume 24h (USD)", meta.volume_summary.get("1d"), pump.volume_summary.get("1d") if pump else None)
    set_metric(ws, metric_rows, "DEX Volume 7d (USD)", meta.volume_summary.get("7d"), pump.volume_summary.get("7d") if pump else None)
    set_metric(ws, metric_rows, "DEX Volume 30d (USD)", meta.volume_summary.get("30d"), pump.volume_summary.get("30d") if pump else None)
    set_metric(
        ws,
        metric_rows,
        "Cumulative DEX Volume (USD)",
        meta.volume_summary.get("cumulative"),
        pump.volume_summary.get("cumulative") if pump else None,
    )

    set_metric(ws, metric_rows, "Fees 24h (USD)", meta.fees_summary.get("1d"), pump.fees_summary.get("1d") if pump else None)
    set_metric(ws, metric_rows, "Fees 7d (USD)", meta.fees_summary.get("7d"), pump.fees_summary.get("7d") if pump else None)
    set_metric(ws, metric_rows, "Fees 30d (USD)", meta.fees_summary.get("30d"), pump.fees_summary.get("30d") if pump else None)
    set_metric(ws, metric_rows, "Fees Annualized (USD)", meta.fees_summary.get("annualized"), pump.fees_summary.get("annualized") if pump else None)
    set_metric(ws, metric_rows, "Cumulative Fees (USD)", meta.fees_summary.get("cumulative"), pump.fees_summary.get("cumulative") if pump else None)

    set_metric(ws, metric_rows, "Revenue 24h (USD)", meta.revenue_summary.get("1d"), pump.revenue_summary.get("1d") if pump else None)
    set_metric(ws, metric_rows, "Revenue 7d (USD)", meta.revenue_summary.get("7d"), pump.revenue_summary.get("7d") if pump else None)
    set_metric(ws, metric_rows, "Revenue 30d (USD)", meta.revenue_summary.get("30d"), pump.revenue_summary.get("30d") if pump else None)
    set_metric(ws, metric_rows, "Revenue Annualized (USD)", meta.revenue_summary.get("annualized"), pump.revenue_summary.get("annualized") if pump else None)
    set_metric(ws, metric_rows, "Cumulative Revenue (USD)", meta.revenue_summary.get("cumulative"), pump.revenue_summary.get("cumulative") if pump else None)


def write_comps_sheet(wb, meta: ProtocolMetrics, peers: List[ProtocolMetrics]) -> Dict[str, int]:
    if "Comps_Multiples" in wb.sheetnames:
        del wb["Comps_Multiples"]
    ws = wb.create_sheet("Comps_Multiples")
    headers = [
        "Protocol",
        "Slug",
        "Category",
        "Chains",
        "Market Cap (USD)",
        "Market Cap Source",
        "Fees 365d (USD)",
        "Revenue 365d (USD)",
        "P/F",
        "P/R",
        "Santiment Slug",
        "Santiment Match",
    ]
    ws.append(headers)

    rows: List[ProtocolMetrics] = [meta] + peers
    pf_values: List[float] = []
    pr_values: List[float] = []
    meta_row = None

    for protocol in rows:
        fees = protocol.fees_365d
        rev = protocol.revenue_365d
        pf = protocol.market_cap / fees if protocol.market_cap and fees and fees > 0 else None
        pr = protocol.market_cap / rev if protocol.market_cap and rev and rev > 0 else None
        ws.append(
            [
                protocol.name,
                protocol.slug,
                protocol.category,
                ", ".join(protocol.chains or []),
                protocol.market_cap,
                protocol.market_cap_source,
                fees,
                rev,
                pf,
                pr,
                protocol.santiment_slug,
                protocol.santiment_match_method,
            ]
        )
        if protocol.slug == meta.slug:
            meta_row = ws.max_row
        else:
            if pf is not None and pf > 0:
                pf_values.append(pf)
            if pr is not None and pr > 0:
                pr_values.append(pr)

    ws.append([])
    median_pf = median(pf_values)
    median_pr = median(pr_values)

    summary_rows = {}
    ws.append(["Peer Median P/F", None, None, None, None, None, None, None, median_pf, None, None, None])
    summary_rows["median_pf_row"] = ws.max_row
    ws.append(["Peer Median P/R", None, None, None, None, None, None, None, None, median_pr, None, None])
    summary_rows["median_pr_row"] = ws.max_row

    if meta_row:
        fees_cell = f"G{meta_row}"
        rev_cell = f"H{meta_row}"
        pf_cell = f"I{summary_rows['median_pf_row']}"
        pr_cell = f"J{summary_rows['median_pr_row']}"

        ws.append(["Implied MetaDAO MCap (Fees)", None, None, None, None, None, None, None, None, None, None, None])
        fees_row = ws.max_row
        ws.cell(row=fees_row, column=5, value=f"={fees_cell}*{pf_cell}")
        summary_rows["implied_fees_row"] = fees_row

        ws.append(["Implied MetaDAO MCap (Revenue)", None, None, None, None, None, None, None, None, None, None, None])
        rev_row = ws.max_row
        ws.cell(row=rev_row, column=5, value=f"={rev_cell}*{pr_cell}")
        summary_rows["implied_rev_row"] = rev_row

        ws.append(["Implied MetaDAO MCap (Blended)", None, None, None, None, None, None, None, None, None, None, None])
        blend_row = ws.max_row
        ws.cell(
            row=blend_row,
            column=5,
            value=f"=AVERAGE(E{fees_row},E{rev_row})",
        )
        summary_rows["implied_blend_row"] = blend_row

    summary_rows["meta_row"] = meta_row or 0
    return summary_rows


def update_valuation_sheet(ws, comps_rows: Dict[str, int]) -> None:
    last_row = ws.max_row
    while last_row > 1 and ws.cell(row=last_row, column=1).value is None:
        last_row -= 1
    start_row = last_row + 2

    implied_fees_row = comps_rows.get("implied_fees_row")
    implied_rev_row = comps_rows.get("implied_rev_row")
    implied_blend_row = comps_rows.get("implied_blend_row")

    if not (implied_fees_row and implied_rev_row and implied_blend_row):
        return

    ws.cell(row=start_row, column=1, value="Implied Market Cap (Fees Multiple)")
    ws.cell(row=start_row, column=2, value=f"=Comps_Multiples!E{implied_fees_row}")
    ws.cell(row=start_row, column=3, value="Peer median P/F x MetaDAO fees (365d)")

    ws.cell(row=start_row + 1, column=1, value="Implied Market Cap (Revenue Multiple)")
    ws.cell(row=start_row + 1, column=2, value=f"=Comps_Multiples!E{implied_rev_row}")
    ws.cell(row=start_row + 1, column=3, value="Peer median P/R x MetaDAO revenue (365d)")

    ws.cell(row=start_row + 2, column=1, value="Implied Market Cap (Blended)")
    ws.cell(row=start_row + 2, column=2, value=f"=Comps_Multiples!E{implied_blend_row}")
    ws.cell(row=start_row + 2, column=3, value="Average of implied fee and revenue market caps")


def main() -> None:
    parser = argparse.ArgumentParser(description="Refresh MetaDAO valuation workbook using DefiLlama + Santiment.")
    parser.add_argument("--meta-slug", default="metadao", help="DefiLlama protocol slug for MetaDAO.")
    parser.add_argument("--peer-count", type=int, default=5, help="Number of peer protocols to include.")
    parser.add_argument("--window-days", type=int, default=365, help="Trailing window for multiples.")
    parser.add_argument("--output", default=str(DEFAULT_OUTPUT), help="Output workbook path.")
    parser.add_argument("--inplace", action="store_true", help="Overwrite the template workbook in place.")
    parser.add_argument("--dry-run", action="store_true", help="Fetch and compute only; do not write workbook.")
    parser.add_argument(
        "--skip-santiment",
        "--offline",
        action="store_true",
        help="Skip Santiment API calls and use DefiLlama market cap only.",
    )
    args = parser.parse_args()

    spec_path = ROOT / "data" / "defillama_openapi.json"
    if not spec_path.exists():
        print("Warning: data/defillama_openapi.json is missing; endpoints are assumed from defaults.")

    defillama_key = get_defillama_key()
    santiment_key = None if args.skip_santiment else get_santiment_key(ROOT)
    client = build_defillama_client(defillama_key)

    protocols = fetch_protocols(client)
    peers_raw = select_peers(protocols, args.meta_slug, args.peer_count)
    meta_protocol = next((p for p in protocols if p.get("slug") == args.meta_slug), None)
    if not meta_protocol:
        raise RuntimeError(f"MetaDAO protocol {args.meta_slug} not found.")

    today = datetime.now(timezone.utc).date()
    date_from = (today - timedelta(days=args.window_days + 30)).isoformat()
    date_to = today.isoformat()

    if santiment_key:
        santiment_catalog = fetch_santiment_catalog(santiment_key)
        santiment_index = build_santiment_index(santiment_catalog)
    else:
        santiment_index = None

    meta_metrics = build_protocol_metrics(
        client, santiment_key, santiment_index, meta_protocol, args.window_days, date_from, date_to
    )
    peer_metrics = [
        build_protocol_metrics(client, santiment_key, santiment_index, p, args.window_days, date_from, date_to)
        for p in peers_raw
    ]

    pump_metrics = next((p for p in peer_metrics if p.slug == "pump"), None)
    meta_detail = fetch_protocol_detail(client, meta_metrics.slug)

    fees_as_of = series_as_of(fetch_fee_revenue_series(client, meta_metrics.slug, "dailyFees"))
    revenue_as_of = series_as_of(fetch_fee_revenue_series(client, meta_metrics.slug, "dailyRevenue"))
    as_of = fees_as_of or revenue_as_of

    if args.dry_run:
        print("MetaDAO market cap:", meta_metrics.market_cap, meta_metrics.market_cap_source)
        print("Peer count:", len(peer_metrics))
        return

    wb_path = TEMPLATE_PATH if args.inplace else Path(args.output)
    if not args.inplace:
        wb_path.parent.mkdir(parents=True, exist_ok=True)
    wb = openpyxl.load_workbook(TEMPLATE_PATH)

    inputs = wb["Inputs_DefiLlama"]
    metric_rows = load_inputs_sheet(inputs)
    update_inputs_sheet(inputs, metric_rows, meta_metrics, pump_metrics, meta_detail, as_of)

    comps_rows = write_comps_sheet(wb, meta_metrics, peer_metrics)

    if "Valuation" in wb.sheetnames:
        update_valuation_sheet(wb["Valuation"], comps_rows)

    wb.save(wb_path)


if __name__ == "__main__":
    main()
