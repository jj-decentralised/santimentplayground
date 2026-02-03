from __future__ import annotations

import hashlib
import json
import threading
import time
from collections import deque
from pathlib import Path
from typing import Any, Dict, Optional

import requests


class RateLimiter:
    def __init__(self, max_calls: int, period_seconds: int = 60) -> None:
        self.max_calls = max_calls
        self.period_seconds = period_seconds
        self._lock = threading.Lock()
        self._calls: deque[float] = deque()

    def acquire(self) -> None:
        while True:
            with self._lock:
                now = time.monotonic()
                while self._calls and now - self._calls[0] > self.period_seconds:
                    self._calls.popleft()
                if len(self._calls) < self.max_calls:
                    self._calls.append(now)
                    return
                sleep_for = self.period_seconds - (now - self._calls[0])
            time.sleep(max(sleep_for, 0.01))


def _hash_key(url: str, params: Optional[Dict[str, Any]]) -> str:
    raw = url
    if params:
        pairs = "&".join([f"{k}={params[k]}" for k in sorted(params)])
        raw = f"{url}?{pairs}"
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()


def fetch_json(
    session: requests.Session,
    url: str,
    params: Optional[Dict[str, Any]] = None,
    headers: Optional[Dict[str, str]] = None,
    cache_dir: Optional[Path] = None,
    cache_ttl_seconds: Optional[int] = None,
    rate_limiter: Optional[RateLimiter] = None,
    max_retries: int = 5,
) -> Dict[str, Any]:
    if rate_limiter:
        rate_limiter.acquire()

    cache_path: Optional[Path] = None
    if cache_dir:
        cache_dir.mkdir(parents=True, exist_ok=True)
        cache_key = _hash_key(url, params)
        cache_path = cache_dir / f"{cache_key}.json"
        if cache_path.exists() and cache_ttl_seconds is not None:
            age = time.time() - cache_path.stat().st_mtime
            if age < cache_ttl_seconds:
                return json.loads(cache_path.read_text())
        elif cache_path.exists() and cache_ttl_seconds is None:
            return json.loads(cache_path.read_text())

    attempt = 0
    while True:
        resp = session.get(url, params=params, headers=headers, timeout=60)
        if resp.status_code == 429 and attempt < max_retries:
            retry_after = resp.headers.get("Retry-After")
            if retry_after and retry_after.isdigit():
                sleep_for = float(retry_after)
            else:
                sleep_for = min(60.0, 2 ** attempt)
            time.sleep(max(sleep_for, 1.0))
            attempt += 1
            continue
        resp.raise_for_status()
        payload = resp.json()
        break

    if cache_path:
        cache_path.write_text(json.dumps(payload))
    return payload
