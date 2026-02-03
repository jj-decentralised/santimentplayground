from __future__ import annotations

import csv
import json
from datetime import datetime, timedelta
from collections import defaultdict
from typing import Dict, List, Tuple

DATA_FEES = "data/pf_multiple/defillama_daily.csv"
DATA_MAPPING = "data/pf_multiple/defillama_mapping.csv"
DATA_COINGECKO = "data/pf_multiple/coingecko_top200.csv"
DATA_SANTIMENT_MCAP = "data/pf_multiple/santiment_marketcap_usd.csv"
DATA_SANTIMENT_MAP = "data/pf_multiple/santiment_mapping.csv"

OUTPUT = "tmp/crypto_metrics_v2.json"

WINDOWS = [30, 90, 180, 365]

# ------------------------------
# Helpers
# ------------------------------

def quantile(sorted_vals: List[float], q: float) -> float:
    if not sorted_vals:
        return 0.0
    if q <= 0:
        return float(sorted_vals[0])
    if q >= 1:
        return float(sorted_vals[-1])
    n = len(sorted_vals)
    pos = (n - 1) * q
    lo = int(pos)
    hi = min(lo + 1, n - 1)
    frac = pos - lo
    return sorted_vals[lo] * (1 - frac) + sorted_vals[hi] * frac


def gini(values: List[float]) -> float:
    vals = [v for v in values if v > 0]
    if not vals:
        return 0.0
    vals.sort()
    n = len(vals)
    total = sum(vals)
    cum = 0.0
    for i, v in enumerate(vals, start=1):
        cum += i * v
    return (2 * cum) / (n * total) - (n + 1) / n


def hhi(values: List[float]) -> float:
    total = sum(values)
    if total <= 0:
        return 0.0
    return sum((v / total) ** 2 for v in values)


# ------------------------------
# Category mapping
# ------------------------------

BASE_LAYERS = {
    "bitcoin", "ethereum", "solana", "tron", "binancecoin", "bsc", "avalanche",
    "arbitrum", "optimism", "base", "polygon", "fantom", "cosmoshub", "near",
    "aptos", "sui", "sei", "linea", "zksync", "scroll", "mantle", "immutable",
}

STABLE_KEYWORDS = [
    "usd", "usdt", "usdc", "dai", "tether", "circle", "usde", "fdusd", "pyusd",
    "usdn", "usdk", "usdj", "usda", "usdb", "usdy", "usyc", "buidl", "ondo",
    "ethena", "tether-gold", "gold",
]

DEX_KEYWORDS = [
    "swap", "dex", "amm", "uniswap", "curve", "sushiswap", "pancakeswap",
    "aerodrome", "orca", "jupiter-aggregator", "raydium", "trader-joe",
]

DERIV_KEYWORDS = [
    "perp", "deriv", "dydx", "gmx", "hyperliquid", "aevo", "synthetix",
]

LEND_KEYWORDS = [
    "lend", "lending", "aave", "compound", "morpho", "maple", "spark",
    "venus", "justlend", "benqi",
]

STAKING_KEYWORDS = [
    "staked", "staking", "lido", "rocket", "steth", "reth", "cbeth",
    "frxeth", "lst",
]

INFRA_KEYWORDS = [
    "chainlink", "oracle", "bridge", "messaging", "ccip", "layerzero",
]

NFT_GAMING_KEYWORDS = [
    "nft", "opensea", "blur", "magiceden", "axi", "immutable", "game",
]


def classify(entity_id: str) -> str:
    e = entity_id.lower()
    if e in BASE_LAYERS:
        return "L1/L2"
    if any(k in e for k in STABLE_KEYWORDS):
        return "Stablecoin/RWA"
    if any(k in e for k in DEX_KEYWORDS):
        return "DEX"
    if any(k in e for k in DERIV_KEYWORDS):
        return "Derivatives"
    if any(k in e for k in LEND_KEYWORDS):
        return "Lending"
    if any(k in e for k in STAKING_KEYWORDS):
        return "Staking/LST"
    if any(k in e for k in INFRA_KEYWORDS):
        return "Infra"
    if any(k in e for k in NFT_GAMING_KEYWORDS):
        return "NFT/Gaming"
    return "Other"


# ------------------------------
# Load data
# ------------------------------

rows = []
with open(DATA_FEES, newline="") as f:
    reader = csv.DictReader(f)
    for r in reader:
        rows.append({
            "entity_id": r["entity_id"],
            "metric": r["metric"],
            "date": datetime.strptime(r["date"], "%Y-%m-%d").date(),
            "value": float(r["value"]),
        })

if not rows:
    raise SystemExit("No data in defillama_daily.csv")

min_date = min(r["date"] for r in rows)
max_date = max(r["date"] for r in rows)

# Load mapping defillama_id -> coingecko_id
mapping = {}
with open(DATA_MAPPING, newline="") as f:
    reader = csv.DictReader(f)
    for r in reader:
        mapping[r["defillama_id"]] = r["coin_id"]

# Load market cap snapshot (coingecko top200)
market_cap = {}
name_map = {}
with open(DATA_COINGECKO, newline="") as f:
    reader = csv.DictReader(f)
    for r in reader:
        market_cap[r["id"]] = float(r["market_cap"])
        name_map[r["id"]] = r["name"]

# Load santiment market cap series (slug -> date -> value)
# Also load santiment mapping coin_id -> slug
santiment_slug = {}
with open(DATA_SANTIMENT_MAP, newline="") as f:
    reader = csv.DictReader(f)
    for r in reader:
        if r["santiment_slug"]:
            santiment_slug[r["coin_id"]] = r["santiment_slug"]

mcap_series = defaultdict(dict)
with open(DATA_SANTIMENT_MCAP, newline="") as f:
    reader = csv.DictReader(f)
    for r in reader:
        mcap_series[r["slug"]][r["date"]] = float(r["value"])

# ------------------------------
# Compute window metrics
# ------------------------------

window_metrics = {}

for days in WINDOWS:
    start = max_date - timedelta(days=days - 1)
    fees = defaultdict(float)
    revenue = defaultdict(float)
    for r in rows:
        if r["date"] >= start:
            if r["metric"] == "fees":
                fees[r["entity_id"]] += r["value"]
            elif r["metric"] == "revenue":
                revenue[r["entity_id"]] += r["value"]

    fees_total = sum(fees.values())
    revenue_total = sum(revenue.values())

    fees_sorted = sorted(fees.items(), key=lambda x: x[1], reverse=True)
    rev_sorted = sorted(revenue.items(), key=lambda x: x[1], reverse=True)

    # concentration
    def top_share(sorted_items, n):
        total = sum(v for _, v in sorted_items)
        if total <= 0:
            return 0.0
        return sum(v for _, v in sorted_items[:n]) / total

    fees_values = [v for _, v in fees_sorted]
    rev_values = [v for _, v in rev_sorted]

    # category totals
    cat_fees = defaultdict(float)
    cat_rev = defaultdict(float)
    for ent, val in fees.items():
        cat_fees[classify(ent)] += val
    for ent, val in revenue.items():
        cat_rev[classify(ent)] += val

    window_metrics[f"{days}d"] = {
        "days": days,
        "start": str(start),
        "end": str(max_date),
        "totals": {
            "fees": fees_total,
            "revenue": revenue_total,
        },
        "concentration": {
            "fees": {
                "top5_share": top_share(fees_sorted, 5),
                "top10_share": top_share(fees_sorted, 10),
                "hhi": hhi(fees_values),
                "gini": gini(fees_values),
            },
            "revenue": {
                "top5_share": top_share(rev_sorted, 5),
                "top10_share": top_share(rev_sorted, 10),
                "hhi": hhi(rev_values),
                "gini": gini(rev_values),
            },
        },
        "category_totals": {
            "fees": dict(cat_fees),
            "revenue": dict(cat_rev),
        },
        "top_fees": fees_sorted[:25],
        "top_revenue": rev_sorted[:25],
    }

# ------------------------------
# Multiples and distributions
# ------------------------------

# Precompute per-entity fees/revenue for each window
per_window_entity = {}
for days in WINDOWS:
    start = max_date - timedelta(days=days - 1)
    fees = defaultdict(float)
    revenue = defaultdict(float)
    for r in rows:
        if r["date"] >= start:
            if r["metric"] == "fees":
                fees[r["entity_id"]] += r["value"]
            elif r["metric"] == "revenue":
                revenue[r["entity_id"]] += r["value"]
    per_window_entity[days] = {"fees": fees, "revenue": revenue}

# Build multiples for windows
multiples = {}
min_annualized = 1_000_000  # filter out tiny denominators

for days in WINDOWS:
    fees = per_window_entity[days]["fees"]
    revenue = per_window_entity[days]["revenue"]
    by_protocol = []

    for entity, fee_val in fees.items():
        cg_id = mapping.get(entity)
        if not cg_id or cg_id not in market_cap:
            continue
        mc = market_cap[cg_id]
        ann_fees = fee_val * (365.0 / days)
        ann_rev = revenue.get(entity, 0.0) * (365.0 / days)
        if ann_fees <= 0 or ann_rev < 0:
            continue
        if ann_fees < min_annualized and ann_rev < min_annualized:
            continue
        by_protocol.append({
            "entity_id": entity,
            "name": name_map.get(cg_id, entity),
            "category": classify(entity),
            "market_cap": mc,
            "annual_fees": ann_fees,
            "annual_revenue": ann_rev,
            "pf": mc / ann_fees if ann_fees > 0 else 0.0,
            "pr": mc / ann_rev if ann_rev > 0 else 0.0,
        })

    # Distribution stats overall and by category
    pf_all = sorted([r["pf"] for r in by_protocol if r["pf"] > 0])
    pr_all = sorted([r["pr"] for r in by_protocol if r["pr"] > 0])

    def stats(vals: List[float]) -> Dict[str, float]:
        if not vals:
            return {"count": 0, "p10": 0.0, "p25": 0.0, "median": 0.0, "p75": 0.0, "p90": 0.0}
        return {
            "count": len(vals),
            "p10": quantile(vals, 0.10),
            "p25": quantile(vals, 0.25),
            "median": quantile(vals, 0.50),
            "p75": quantile(vals, 0.75),
            "p90": quantile(vals, 0.90),
        }

    by_category = defaultdict(lambda: {"pf": [], "pr": []})
    for r in by_protocol:
        if r["pf"] > 0:
            by_category[r["category"]]["pf"].append(r["pf"])
        if r["pr"] > 0:
            by_category[r["category"]]["pr"].append(r["pr"])

    cat_stats = {}
    for cat, vals in by_category.items():
        pf_vals = sorted(vals["pf"])
        pr_vals = sorted(vals["pr"])
        cat_stats[cat] = {
            "pf": stats(pf_vals),
            "pr": stats(pr_vals),
        }

    # Sort by fees for table
    by_protocol.sort(key=lambda x: x["annual_fees"], reverse=True)

    multiples[f"{days}d"] = {
        "by_protocol": by_protocol,
        "overall": {"pf": stats(pf_all), "pr": stats(pr_all)},
        "by_category": cat_stats,
    }

# ------------------------------
# Monthly series and market cap divergence
# ------------------------------

monthly = defaultdict(lambda: {"fees": 0.0, "revenue": 0.0})
for r in rows:
    ym = r["date"].strftime("%Y-%m")
    monthly[ym][r["metric"]] += r["value"]

months = sorted(monthly.keys())

# Build aggregate market cap series for protocols with fees data
# Map defillama entity -> coin_id -> santiment slug
protocol_slugs = set()
for ent in {r["entity_id"] for r in rows}:
    cg_id = mapping.get(ent)
    if not cg_id:
        continue
    slug = santiment_slug.get(cg_id)
    if slug:
        protocol_slugs.add(slug)

# Aggregate daily market cap for matched slugs
aggregate_mcap_daily = defaultdict(float)
for slug in protocol_slugs:
    series = mcap_series.get(slug, {})
    for date_str, val in series.items():
        aggregate_mcap_daily[date_str] += val

# Monthly average market cap
monthly_mcap = {}
for date_str, val in aggregate_mcap_daily.items():
    ym = date_str[:7]
    monthly_mcap.setdefault(ym, []).append(val)

monthly_series = []
for m in months:
    fees = monthly[m]["fees"]
    revenue = monthly[m]["revenue"]
    mcap_list = monthly_mcap.get(m, [])
    mcap_avg = sum(mcap_list) / len(mcap_list) if mcap_list else 0.0
    # Compute monthly P/F ratio using annualized fees from monthly total
    ann_fees = fees * 12.0
    pf_ratio = (mcap_avg / ann_fees) if ann_fees > 0 else 0.0
    monthly_series.append({
        "month": m,
        "fees": fees,
        "revenue": revenue,
        "market_cap": mcap_avg,
        "pf_ratio": pf_ratio,
    })

# Top 100 mapping for appendix
latest_window = window_metrics["30d"]
category_mapping = []
for ent, _ in latest_window["top_fees"]:
    category_mapping.append({"entity_id": ent, "category": classify(ent)})

out = {
    "date_range": {"min": str(min_date), "max": str(max_date)},
    "windows": window_metrics,
    "multiples": multiples,
    "monthly_series": monthly_series,
    "category_mapping_top": category_mapping,
    "notes": {
        "min_annualized_threshold": min_annualized,
        "market_cap_source": "CoinGecko top200 snapshot",
        "market_cap_series_source": "Santiment market cap series (matched slugs)",
    }
}

with open(OUTPUT, "w") as f:
    json.dump(out, f, indent=2)

print(OUTPUT)
