import json
import os
from datetime import datetime, timezone
from pathlib import Path
from typing import Dict, Iterable, List, Tuple

import requests

GRAPHQL_URL = "https://api.santiment.net/graphql"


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


def get_api_key(root: Path) -> str:
    env = load_env(root / ".env")
    api_key = os.getenv("SANTIMENT_API_KEY") or env.get("SANTIMENT_API_KEY")
    if not api_key:
        raise RuntimeError("Missing SANTIMENT_API_KEY in environment or .env")
    return api_key


def graphql_request(api_key: str, query: str) -> dict:
    headers = {
        "Content-Type": "application/graphql",
        "Authorization": f"Apikey {api_key}",
    }
    resp = requests.post(GRAPHQL_URL, data=query.encode("utf-8"), headers=headers, timeout=120)
    resp.raise_for_status()
    payload = resp.json()
    if "errors" in payload and payload["errors"]:
        raise RuntimeError(payload["errors"])
    return payload["data"]


def chunked(items: List[str], size: int) -> Iterable[List[str]]:
    for i in range(0, len(items), size):
        yield items[i : i + size]


def parse_dt(value: str) -> datetime:
    if value.endswith("Z"):
        value = value.replace("Z", "+00:00")
    return datetime.fromisoformat(value).astimezone(timezone.utc)


def normalize_timeseries_payload(payload):
    if isinstance(payload, str):
        payload = json.loads(payload)
    if isinstance(payload, dict):
        items = payload.items()
    elif isinstance(payload, list):
        if payload and isinstance(payload[0], dict) and "datetime" in payload[0] and "data" in payload[0]:
            temp: Dict[str, List[dict]] = {}
            for entry in payload:
                dt = entry.get("datetime")
                for point in entry.get("data", []) or []:
                    slug = point.get("slug")
                    value = point.get("value")
                    if not slug or dt is None or value is None:
                        continue
                    temp.setdefault(slug, []).append({"datetime": dt, "value": value})
            items = temp.items()
        elif payload and isinstance(payload[0], dict) and "slug" in payload[0]:
            items = [(p.get("slug"), p.get("data") or p.get("timeseries") or p.get("dataPoints") or []) for p in payload]
        elif payload and isinstance(payload[0], list) and len(payload[0]) == 2:
            items = payload
        else:
            raise RuntimeError("Unrecognized timeseries JSON shape")
    else:
        raise RuntimeError("Unrecognized timeseries JSON type")

    for slug, series in items:
        if not slug:
            continue
        yield slug, series or []


def get_top_projects(api_key: str, rank_metric: str, top_n: int) -> List[dict]:
    query = f"""
    {{
      allProjects(
        selector: {{
          orderBy: {{
            metric: \"{rank_metric}\"
            from: \"utc_now-1d\"
            to: \"utc_now\"
            aggregation: LAST
            direction: DESC
          }}
          pagination: {{ page: 1, pageSize: {top_n} }}
        }}
      ) {{
        slug
        name
        ticker
      }}
    }}
    """
    data = graphql_request(api_key, query)
    return data.get("allProjects") or []


def get_timeseries_per_slug(
    api_key: str,
    metric: str,
    slugs: List[str],
    date_from: str,
    date_to: str,
    interval: str,
    batch_size: int = 25,
) -> Dict[str, List[dict]]:
    series_map: Dict[str, List[dict]] = {s: [] for s in slugs}
    try:
        for batch in chunked(slugs, batch_size):
            batch_list = ",".join([f'"{s}"' for s in batch])
            query = f"""
            {{
              getMetric(metric: \"{metric}\") {{
                timeseriesDataPerSlugJson(
                  from: \"{date_from}\"
                  to: \"{date_to}\"
                  interval: \"{interval}\"
                  selector: {{ slugs: [{batch_list}] }}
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
        return series_map
    except RuntimeError as exc:
        msg = str(exc)
        if "timeseriesDataPerSlugJson" not in msg and "timeseries_data_per_slug" not in msg:
            raise

    # Fallback: fetch per-slug using timeseriesData
    for slug in slugs:
        query = f"""
        {{
          getMetric(metric: \"{metric}\") {{
            timeseriesData(
              from: \"{date_from}\"
              to: \"{date_to}\"
              interval: \"{interval}\"
              selector: {{ slug: \"{slug}\" }}
            ) {{
              datetime
              value
            }}
          }}
        }}
        """
        data = graphql_request(api_key, query)
        series = data.get("getMetric", {}).get("timeseriesData") or []
        series_map.setdefault(slug, []).extend(series)
    return series_map
