from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Dict, Optional

import requests

from defillama.http import RateLimiter, fetch_json


@dataclass
class AuthHeader:
    name: str
    value: str


def load_openapi_spec(path: Path) -> Dict[str, Any]:
    if not path.exists():
        raise FileNotFoundError(
            f"Missing DefiLlama OpenAPI spec at {path}. "
            "Place the downloaded spec at data/defillama_openapi.json"
        )
    return json.loads(path.read_text())


def resolve_base_url(spec: Dict[str, Any]) -> str:
    servers = spec.get("servers") or []
    if servers:
        url = servers[0].get("url")
        if url:
            return url.rstrip("/")
    # Fallback to default API domain if not present in spec
    return "https://api.llama.fi"


def resolve_auth_header(spec: Dict[str, Any], api_key: str) -> AuthHeader:
    security_schemes = spec.get("components", {}).get("securitySchemes", {})
    for scheme in security_schemes.values():
        if scheme.get("type") == "apiKey" and scheme.get("in") == "header":
            header_name = scheme.get("name") or "x-api-key"
            return AuthHeader(header_name, api_key)
        if scheme.get("type") == "http" and scheme.get("scheme") == "bearer":
            return AuthHeader("Authorization", f"Bearer {api_key}")
    return AuthHeader("x-api-key", api_key)


class DefiLlamaClient:
    def __init__(
        self,
        api_key: str,
        spec_path: Optional[Path] = None,
        spec: Optional[Dict[str, Any]] = None,
        base_url: Optional[str] = None,
        use_key_in_path: bool = False,
        rate_limiter: Optional[RateLimiter] = None,
        cache_dir: Optional[Path] = None,
    ) -> None:
        if spec is not None:
            self.spec = spec
        elif spec_path is not None and spec_path.exists():
            self.spec = load_openapi_spec(spec_path)
        else:
            self.spec = {}
        self.base_url = (base_url or resolve_base_url(self.spec)).rstrip("/")
        self.use_key_in_path = use_key_in_path
        self.auth_header = None if use_key_in_path else resolve_auth_header(self.spec, api_key)
        self.api_key = api_key
        self.rate_limiter = rate_limiter
        self.cache_dir = cache_dir
        self.session = requests.Session()

    def get(self, path: str, params: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
        if self.use_key_in_path:
            url = f"{self.base_url}/{self.api_key}{path}"
            headers = None
        else:
            url = f"{self.base_url}{path}"
            headers = {self.auth_header.name: self.auth_header.value} if self.auth_header else None
        return fetch_json(
            self.session,
            url,
            params=params,
            headers=headers,
            cache_dir=self.cache_dir,
            cache_ttl_seconds=None,
            rate_limiter=self.rate_limiter,
        )

    def list_paths(self) -> Dict[str, Any]:
        return self.spec.get("paths", {})
