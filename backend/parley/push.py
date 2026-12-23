"""Envío de notificaciones Web Push (estándar VAPID, sin proveedor intermedio)."""
from __future__ import annotations

from urllib.parse import urlsplit


def vapid_subject(raw: str | None) -> str:
    """'sub' de VAPID: un mailto: o una URL https SIN ruta (py_vapid rechaza https://host/ruta)."""
    if raw and raw.lower().startswith("https://"):
        return "https://" + urlsplit(raw).netloc
    return raw or "mailto:admin@example.invalid"
