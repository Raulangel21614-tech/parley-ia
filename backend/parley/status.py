"""Registro del estado de cada fuente en `sources_status` (visible en la app)."""
from __future__ import annotations

import logging
import traceback
from contextlib import contextmanager
from datetime import datetime, timezone

from . import db

log = logging.getLogger(__name__)


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def report(source: str, label: str, ok: bool, message: str | None = None, error: str | None = None) -> None:
    row = {"source": source, "label": label, "ok": ok, "last_attempt": now_iso(), "message": message}
    if ok:
        row["last_success"] = now_iso()
        row["last_error"] = None
    else:
        row["last_error"] = (error or "error desconocido")[:500]
    try:
        db.upsert("sources_status", [row], on_conflict="source")
    except Exception as e:  # el estado nunca debe tumbar la ejecución
        log.error("No se pudo guardar el estado de %s: %s", source, e)


@contextmanager
def tracked(source: str, label: str):
    """Ejecuta un bloque y registra éxito o fallo. Devuelve un dict donde el bloque puede poner `message`."""
    info: dict = {"message": None, "failed": False}
    try:
        yield info
    except Exception as e:
        info["failed"] = True
        log.error("Fuente %s falló: %s\n%s", source, e, traceback.format_exc())
        report(source, label, False, error=str(e))
    else:
        report(source, label, True, message=info.get("message"))
