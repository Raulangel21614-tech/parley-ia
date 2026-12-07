"""Acceso a Supabase (PostgREST) con la service_role key. Solo se usa en el servidor."""
from __future__ import annotations

import json
import logging
from typing import Any, Iterable

from .http import session
from .settings import env

log = logging.getLogger(__name__)


class DbError(Exception):
    pass


def _base() -> str:
    return env("SUPABASE_URL").rstrip("/") + "/rest/v1"


def _headers(extra: dict | None = None) -> dict:
    key = env("SUPABASE_SERVICE_KEY")
    h = {"apikey": key, "Content-Type": "application/json"}
    if key.startswith("eyJ"):  # clave JWT clásica (service_role); las nuevas sb_secret_* van solo en 'apikey'
        h["Authorization"] = f"Bearer {key}"
    if extra:
        h.update(extra)
    return h


def _check(r, what: str):
    if r.status_code >= 400:
        raise DbError(f"{what}: HTTP {r.status_code} {r.text[:300]}")
    return r


def _clean(v: Any) -> Any:
    # NaN/inf no son JSON válido para Postgres
    if isinstance(v, float) and (v != v or v in (float("inf"), float("-inf"))):
        return None
    return v


def _rows(rows: Iterable[dict]) -> list[dict]:
    return [{k: _clean(v) for k, v in r.items()} for r in rows]


def select(table: str, params: dict | None = None, limit: int | None = None) -> list[dict]:
    """GET con filtros PostgREST, p.ej. {"league": "eq.nba", "order": "start_time.desc"}. Pagina automáticamente."""
    params = dict(params or {})
    out: list[dict] = []
    page = 1000
    offset = 0
    while True:
        n = page if limit is None else min(page, limit - len(out))
        if n <= 0:
            break
        r = _check(session().get(f"{_base()}/{table}", params={**params, "limit": n, "offset": offset},
                                 headers=_headers(), timeout=60), f"select {table}")
        batch = r.json()
        out.extend(batch)
        if len(batch) < n:
            break
        offset += n
    return out


def upsert(table: str, rows: list[dict], on_conflict: str | None = None, chunk: int = 500) -> int:
    if not rows:
        return 0
    params = {"on_conflict": on_conflict} if on_conflict else None
    total = 0
    for i in range(0, len(rows), chunk):
        part = _rows(rows[i:i + chunk])
        _check(session().post(f"{_base()}/{table}", params=params, data=json.dumps(part, default=str),
                              headers=_headers({"Prefer": "resolution=merge-duplicates,return=minimal"}), timeout=90),
               f"upsert {table}")
        total += len(part)
    return total


def insert(table: str, rows: list[dict], returning: bool = False) -> list[dict]:
    if not rows:
        return []
    r = _check(session().post(f"{_base()}/{table}", data=json.dumps(_rows(rows), default=str),
                              headers=_headers({"Prefer": "return=representation" if returning else "return=minimal"}),
                              timeout=60), f"insert {table}")
    return r.json() if returning else []


def update(table: str, filters: dict, values: dict) -> None:
    _check(session().patch(f"{_base()}/{table}", params=filters, data=json.dumps(_rows([values])[0], default=str),
                           headers=_headers({"Prefer": "return=minimal"}), timeout=60), f"update {table}")


def delete(table: str, filters: dict) -> None:
    if not filters:
        raise DbError("delete sin filtros no permitido")
    _check(session().delete(f"{_base()}/{table}", params=filters, headers=_headers(), timeout=60), f"delete {table}")


def rpc(fn: str, args: dict | None = None) -> Any:
    r = _check(session().post(f"{_base()}/rpc/{fn}", data=json.dumps(args or {}), headers=_headers(), timeout=60),
               f"rpc {fn}")
    return r.json() if r.text else None
