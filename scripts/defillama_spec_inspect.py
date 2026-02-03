#!/usr/bin/env python3
from __future__ import annotations

import csv
import json
from pathlib import Path


def main() -> None:
    root = Path(__file__).resolve().parents[1]
    spec_path = root / "data" / "defillama_openapi.json"
    if not spec_path.exists():
        raise SystemExit("Missing data/defillama_openapi.json")
    spec = json.loads(spec_path.read_text())
    paths = spec.get("paths", {})
    rows = []
    for path, methods in paths.items():
        if not isinstance(methods, dict):
            continue
        for method, info in methods.items():
            if method.lower() not in {"get", "post"}:
                continue
            summary = info.get("summary") or info.get("description") or ""
            tags = ",".join(info.get("tags", []) or [])
            operation_id = info.get("operationId") or ""
            rows.append([method.upper(), path, operation_id, tags, summary])
    output_path = root / "data" / "defillama_spec_paths.csv"
    output_path.parent.mkdir(parents=True, exist_ok=True)
    with output_path.open("w", newline="") as f:
        writer = csv.writer(f)
        writer.writerow(["method", "path", "operation_id", "tags", "summary"])
        writer.writerows(sorted(rows))
    print(f"Wrote {output_path}")


if __name__ == "__main__":
    main()
