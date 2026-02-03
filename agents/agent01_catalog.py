#!/usr/bin/env python3
from pathlib import Path
from datetime import datetime

from lib.santiment_client import get_api_key, graphql_request
from lib.io_utils import write_json


def main():
    root = Path(__file__).resolve().parents[1]
    api_key = get_api_key(root)
    output = {
        "generated_at": datetime.utcnow().isoformat() + "Z",
        "availableMetrics": None,
        "availableMetricsForSelector": None,
        "errors": [],
    }

    try:
        data = graphql_request(api_key, "{ getAvailableMetrics }")
        output["availableMetrics"] = data.get("getAvailableMetrics")
    except Exception as exc:
        output["errors"].append({"query": "getAvailableMetrics", "error": str(exc)})

    try:
        data = graphql_request(api_key, "{ getAvailableMetricsForSelector }")
        output["availableMetricsForSelector"] = data.get("getAvailableMetricsForSelector")
    except Exception as exc:
        output["errors"].append({"query": "getAvailableMetricsForSelector", "error": str(exc)})

    write_json(root / "data" / "catalog_metrics.json", output)


if __name__ == "__main__":
    main()
