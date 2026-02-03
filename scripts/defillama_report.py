#!/usr/bin/env python3
from __future__ import annotations

import os
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

import pandas as pd

from defillama.config import load_config
from defillama.defillama_api import DefiLlamaClient
from defillama.http import RateLimiter
from defillama.ingest import fetch_entities, fetch_metric_timeseries, save_metric_csv
from defillama.mapping import build_mapping
from defillama.metrics import load_metrics
from defillama.auto_metrics import auto_generate_metrics
from defillama.llms_parser import generate_metrics_from_llms
from defillama.report import build_daily_top, build_universe
from defillama.analytics import aggregate_daily, compute_revenue_flow, load_metrics_csvs, top_entities
from defillama.report_pdf import generate_pdf
from defillama.volume_efficiency import build_volume_efficiency


def load_env(path: Path) -> dict:
    if not path.exists():
        return {}
    env = {}
    for raw in path.read_text().splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, val = line.split("=", 1)
        env[key.strip()] = val.strip().strip("\"").strip("'")
    return env


def fetch_derivatives_protocols(client: DefiLlamaClient) -> list[str]:
    try:
        payload = client.get("/api/overview/derivatives")
    except Exception as exc:
        print(f"Warning: unable to fetch derivatives overview ({exc}).")
        return []
    protocols = payload.get("protocols") if isinstance(payload, dict) else None
    slugs: list[str] = []
    if isinstance(protocols, dict):
        slugs = [str(key) for key in protocols.keys() if key]
    elif isinstance(protocols, list):
        for item in protocols:
            if not isinstance(item, dict):
                continue
            slug = item.get("slug") or item.get("id") or item.get("name")
            if slug:
                slugs.append(str(slug))
    return sorted(set(slugs))


def main() -> None:
    root = ROOT
    start_time = time.perf_counter()
    cfg = load_config(root)

    cfg.output_dir.mkdir(parents=True, exist_ok=True)
    cfg.cache_dir.mkdir(parents=True, exist_ok=True)
    cfg.data_dir.mkdir(parents=True, exist_ok=True)

    print(f"Date window: {cfg.date_from} -> {cfg.date_to}")
    print("Building CoinGecko universe...")
    universe_result = build_universe(cfg)
    universe = universe_result["universe"]

    print("Building daily top 100 snapshot...")
    daily_top = build_daily_top(cfg, universe)

    print(f"Daily top rows: {len(daily_top)}")
    print("CoinGecko stage complete.")

    env = load_env(root / ".env")
    api_key = os.getenv("DEFILLAMA_API_KEY") or env.get("DEFILLAMA_API_KEY")
    if not api_key:
        raise SystemExit("Missing DEFILLAMA_API_KEY in environment or .env")

    spec_path = root / "data" / "defillama_openapi.json"
    llms_path = root / "llm.txt"
    llms_data_path = root / "data" / "defillama_llms.txt"
    metrics_path = root / "data" / "defillama_metrics.json"

    limiter = RateLimiter(cfg.defillama.per_minute)
    if spec_path.exists():
        client = DefiLlamaClient(api_key, spec_path=spec_path, rate_limiter=limiter, cache_dir=cfg.cache_dir / "defillama")
        if not metrics_path.exists() or metrics_path.stat().st_size == 0:
            print("Auto-generating metrics config from OpenAPI spec...")
            auto_generate_metrics(client.spec, metrics_path)
    elif llms_path.exists() or llms_data_path.exists():
        source_path = llms_path if llms_path.exists() else llms_data_path
        print(f"Generating metrics config from {source_path}...")
        llms_payload = generate_metrics_from_llms(source_path, metrics_path)
        client = DefiLlamaClient(
            api_key,
            spec={},
            base_url=llms_payload.get("auth", {}).get("base_url"),
            use_key_in_path=bool(llms_payload.get("auth", {}).get("key_in_path", False)),
            rate_limiter=limiter,
            cache_dir=cfg.cache_dir / "defillama",
        )
    else:
        raise SystemExit("Missing data/defillama_openapi.json or llm.txt (or data/defillama_llms.txt)")

    endpoints, metrics, auth_cfg = load_metrics(metrics_path)
    if not metrics and spec_path.exists():
        print("Metrics config empty; auto-generating from OpenAPI spec...")
        auto_generate_metrics(client.spec, metrics_path)
        endpoints, metrics, auth_cfg = load_metrics(metrics_path)
    if auth_cfg.base_url or auth_cfg.key_in_path:
        client.base_url = (auth_cfg.base_url or client.base_url).rstrip("/")
        client.use_key_in_path = auth_cfg.key_in_path
    if not metrics:
        raise SystemExit("No metrics configured in data/defillama_metrics.json (auto-generation failed).")

    print("Fetching DefiLlama protocols/chains...")
    protocols = fetch_entities(client, endpoints.protocols_path)
    chains = fetch_entities(client, endpoints.chains_path)
    derivatives_protocols = fetch_derivatives_protocols(client)
    if not derivatives_protocols:
        print("Warning: no derivatives protocols resolved; falling back to full protocol list.")

    universe_df = Path(cfg.data_dir / "coingecko_universe.csv")
    if not universe_df.exists():
        raise SystemExit("Missing coingecko_universe.csv; run CoinGecko stage first.")
    coins = pd.read_csv(universe_df)

    mapping = build_mapping(coins, protocols, chains, cfg.data_dir / "mapping_overrides.csv")
    mapping_path = cfg.data_dir / "defillama_mapping.csv"
    mapping.to_csv(mapping_path, index=False)

    protocol_ids = mapping[mapping["defillama_type"] == "protocol"]["defillama_id"].dropna().unique().tolist()
    chain_ids = mapping[mapping["defillama_type"] == "chain"]["defillama_id"].dropna().unique().tolist()

    print(f"Fetching DefiLlama metrics ({len(metrics)} configured)...")
    for metric_cfg in metrics:
        if metric_cfg.entity_type == "protocol":
            if "/summary/derivatives" in metric_cfg.path:
                entity_ids = derivatives_protocols or protocol_ids
            else:
                entity_ids = protocol_ids
        elif metric_cfg.entity_type == "chain":
            entity_ids = chain_ids
        else:
            entity_ids = None
        df = fetch_metric_timeseries(
            client,
            metric_cfg,
            entity_ids=entity_ids,
            date_from=cfg.date_from,
            date_to=cfg.date_to,
        )
        output_path = cfg.data_dir / "metrics" / f"{metric_cfg.name}.csv"
        save_metric_csv(output_path, df)

    print("Building volume efficiency comparables...")
    build_volume_efficiency(
        data_dir=cfg.data_dir,
        metrics_dir=cfg.data_dir / "metrics",
        output_dir=cfg.data_dir / "derived",
        windows=[7, 30, 90],
    )

    print("DefiLlama stage complete.")

    metric_names = [m.name for m in metrics]
    metrics_df = load_metrics_csvs(str(cfg.data_dir / "metrics"), metric_names)
    flow = compute_revenue_flow(metrics_df)
    if not flow.empty:
        flow.to_csv(cfg.data_dir / "revenue_flow.csv", index=False)
        daily = aggregate_daily(flow)
        daily.to_csv(cfg.data_dir / "revenue_flow_daily.csv", index=False)
        for metric in ("fees", "revenue", "holders_revenue", "earnings"):
            if metric in flow.columns:
                top = top_entities(flow, metric, n=25)
                top.to_csv(cfg.data_dir / f"top_{metric}.csv", index=False)

    duration_seconds = time.perf_counter() - start_time
    generated_at = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
    report_name = f"defillama_docket_{cfg.date_from.isoformat()}_{cfg.date_to.isoformat()}.pdf"
    report_path = cfg.output_dir / report_name
    generate_pdf(
        report_path,
        cfg.data_dir,
        cfg.date_from.isoformat(),
        cfg.date_to.isoformat(),
        generation_timestamp=generated_at,
        generation_duration_seconds=duration_seconds,
    )
    print(f"Report written to {report_path}")



if __name__ == "__main__":
    main()
