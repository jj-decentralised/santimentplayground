from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Dict, List, Optional, Tuple


ENDPOINT_RE = re.compile(r"\*\*(GET|POST)\s+([^\s*]+)\*\*")
BASE_URL_RE = re.compile(r"Base URL[^`]*`([^`]+)`")


def _extract_endpoints(text: str) -> List[str]:
    return [match.group(2) for match in ENDPOINT_RE.finditer(text)]


def _find_endpoint(endpoints: List[str], target: str) -> Optional[str]:
    if target in endpoints:
        return target
    for ep in endpoints:
        if ep.endswith(target):
            return ep
    return None


def generate_metrics_from_llms(llms_path: Path, output_path: Path) -> Dict[str, object]:
    text = llms_path.read_text()
    endpoints = _extract_endpoints(text)
    base_url_match = BASE_URL_RE.search(text)
    base_url = base_url_match.group(1).rstrip("/") if base_url_match else "https://pro-api.llama.fi"
    key_in_path = "API key is inserted between base URL and endpoint" in text

    protocols_path = _find_endpoint(endpoints, "/api/protocols")
    chains_path = _find_endpoint(endpoints, "/api/v2/chains")
    fees_path = _find_endpoint(endpoints, "/api/summary/fees/{protocol}")

    metrics = []
    if fees_path:
        metrics.extend(
            [
                {
                    "name": "fees",
                    "path": fees_path,
                    "params": {"dataType": "dailyFees"},
                    "mode": "per_entity",
                    "series_path": [],
                    "series_format": "auto",
                    "timestamp_unit": "auto",
                    "timestamp_field": None,
                    "value_field": None,
                    "entity_type": "protocol",
                    "entity_placeholder": "protocol",
                    "entity_list_path": None,
                    "entity_id_field": None,
                },
                {
                    "name": "revenue",
                    "path": fees_path,
                    "params": {"dataType": "dailyRevenue"},
                    "mode": "per_entity",
                    "series_path": [],
                    "series_format": "auto",
                    "timestamp_unit": "auto",
                    "timestamp_field": None,
                    "value_field": None,
                    "entity_type": "protocol",
                    "entity_placeholder": "protocol",
                    "entity_list_path": None,
                    "entity_id_field": None,
                },
                {
                    "name": "holders_revenue",
                    "path": fees_path,
                    "params": {"dataType": "dailyHoldersRevenue"},
                    "mode": "per_entity",
                    "series_path": [],
                    "series_format": "auto",
                    "timestamp_unit": "auto",
                    "timestamp_field": None,
                    "value_field": None,
                    "entity_type": "protocol",
                    "entity_placeholder": "protocol",
                    "entity_list_path": None,
                    "entity_id_field": None,
                },
            ]
        )

    payload = {
        "auth": {"base_url": base_url, "key_in_path": key_in_path},
        "endpoints": {"protocols_path": protocols_path, "chains_path": chains_path},
        "metrics": metrics,
    }
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(json.dumps(payload, indent=2))
    return payload
