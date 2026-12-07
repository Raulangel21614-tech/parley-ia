"""Cliente HTTP con reintentos, límite de ritmo por host y User-Agent genérico."""
from __future__ import annotations

import logging
import threading
import time
from urllib.parse import urlparse

import requests
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry

log = logging.getLogger(__name__)

_session: requests.Session | None = None
_last_call: dict[str, float] = {}
_lock = threading.Lock()
# Intervalo mínimo entre llamadas por host (segundos)
_min_interval: dict[str, float] = {
    "api.elections.kalshi.com": 1 / 8,
    "site.api.espn.com": 0.25,
    "site.web.api.espn.com": 0.25,
    "statsapi.mlb.com": 0.2,
}


class SourceError(Exception):
    """Error de una fuente externa (se refleja en sources_status)."""


def session() -> requests.Session:
    global _session
    if _session is None:
        s = requests.Session()
        retry = Retry(total=4, backoff_factor=1.5, status_forcelist=(429, 500, 502, 503, 504),
                      allowed_methods=("GET", "POST", "PATCH", "DELETE"), respect_retry_after_header=True)
        s.mount("https://", HTTPAdapter(max_retries=retry, pool_maxsize=16))
        s.headers.update({"User-Agent": "parley-ia-analyzer/1.0 (open-source sports research)",
                          "Accept": "application/json"})
        _session = s
    return _session


def _throttle(url: str) -> None:
    host = urlparse(url).netloc
    gap = _min_interval.get(host, 0.1)
    with _lock:
        wait = _last_call.get(host, 0) + gap - time.monotonic()
        if wait > 0:
            time.sleep(wait)
        _last_call[host] = time.monotonic()


def get_json(url: str, params: dict | None = None, timeout: int = 25) -> dict | list:
    _throttle(url)
    try:
        r = session().get(url, params=params, timeout=timeout)
    except requests.RequestException as e:
        raise SourceError(f"{urlparse(url).netloc}: {e.__class__.__name__}") from e
    if r.status_code >= 400:
        raise SourceError(f"{urlparse(url).netloc}: HTTP {r.status_code}")
    try:
        return r.json()
    except ValueError as e:
        raise SourceError(f"{urlparse(url).netloc}: respuesta no es JSON") from e


def get_text(url: str, timeout: int = 60) -> str:
    _throttle(url)
    try:
        r = session().get(url, timeout=timeout, headers={"Accept": "*/*"})
    except requests.RequestException as e:
        raise SourceError(f"{urlparse(url).netloc}: {e.__class__.__name__}") from e
    if r.status_code >= 400:
        raise SourceError(f"{urlparse(url).netloc}: HTTP {r.status_code}")
    return r.text
