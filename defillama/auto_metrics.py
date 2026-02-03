from __future__ import annotations

import json
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple


KEYWORDS = {
    "fees": ["fee", "fees"],
    "revenue": ["revenue"],
    "holders_revenue": ["holders", "holder"],
    "earnings": ["earnings", "profit"],
    "tvl": ["tvl", "total value locked"],
}


def _score_path(path: str, text: str) -> int:
    score = 0
    if "{" in path:
        score += 3
    if "protocol" in path:
        score += 2
    if "chain" in path:
        score += 1
    if len(path) > 20:
        score += 1
    return score


def _pick_path(paths: Dict[str, Any], keywords: List[str]) -> Optional[str]:
    candidates: List[Tuple[int, str]] = []
    for path, methods in paths.items():
        if not isinstance(methods, dict):
            continue
        info = methods.get("get") or methods.get("GET")
        if not info:
            continue
        text = " ".join(
            [
                str(path),
                str(info.get("summary", "")),
                str(info.get("description", "")),
                str(info.get("operationId", "")),
                " ".join(info.get("tags", []) or []),
            ]
        ).lower()
        if any(k in text for k in keywords):
            score = _score_path(path, text)
            candidates.append((score, path))
    if not candidates:
        return None
    candidates.sort(reverse=True)
    return candidates[0][1]


def _find_param_name(path: str, params: List[Dict[str, Any]], key_hint: str) -> Optional[str]:
    # Try to infer from path template
    if "{" in path and "}" in path:
        inside = path.split("{")[1].split("}")[0]
        return inside
    for param in params:
        name = param.get("name")
        if not name:
            continue
        if key_hint in name.lower():
            return name
    return None


def _infer_entity_type(param_name: Optional[str]) -> Optional[str]:
    if not param_name:
        return None
    pname = param_name.lower()
    if "chain" in pname:
        return "chain"
    if "protocol" in pname or "slug" in pname:
        return "protocol"
    return "protocol"


def auto_generate_metrics(spec: Dict[str, Any], output_path: Path) -> Dict[str, Any]:
    paths = spec.get("paths", {})

    protocols_path = _pick_path(paths, ["/protocols", "protocols"])
    chains_path = _pick_path(paths, ["/chains", "chains"])

    metrics = []
    for name, keywords in KEYWORDS.items():
        path = _pick_path(paths, keywords)
        if not path:
            continue
        methods = paths.get(path, {})
        info = methods.get("get") or methods.get("GET") or {}
        params = info.get("parameters", []) or []
        param_name = _find_param_name(path, params, "protocol" if "protocol" in path else "chain")
        entity_type = _infer_entity_type(param_name)
        mode = "per_entity" if param_name else "aggregate"
        metrics.append(
            {
                "name": name,
                "path": path,
                "params": {},
                "mode": mode,
                "series_path": [],
                "series_format": "auto",
                "timestamp_unit": "auto",
                "timestamp_field": None,
                "value_field": None,
                "entity_type": entity_type if mode == "per_entity" else None,
                "entity_placeholder": param_name,
                "entity_list_path": None,
                "entity_id_field": None,
            }
        )

    payload = {
        "endpoints": {
            "protocols_path": protocols_path,
            "chains_path": chains_path,
        },
        "metrics": metrics,
    }
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(json.dumps(payload, indent=2))
    return payload
