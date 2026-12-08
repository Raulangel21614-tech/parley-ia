"""Envío de notificaciones Web Push (estándar VAPID, sin proveedor intermedio)."""
from __future__ import annotations

import json
import logging
from urllib.parse import urlsplit

from . import db
from .settings import env

log = logging.getLogger(__name__)


def vapid_subject(raw: str | None) -> str:
    """'sub' de VAPID: un mailto: o una URL https SIN ruta (py_vapid rechaza https://host/ruta)."""
    if raw and raw.lower().startswith("https://"):
        return "https://" + urlsplit(raw).netloc
    return raw or "mailto:admin@example.invalid"


def send_all(title: str, body: str, url: str = "./#/parlay", tag: str = "parlay") -> dict:
    from pywebpush import WebPushException, webpush  # import diferido: solo se necesita al enviar

    private_key = env("VAPID_PRIVATE_KEY")
    subject = vapid_subject(env("VAPID_SUBJECT", required=False))
    subs = db.select("push_subscriptions", {"enabled": "eq.true"})
    payload = json.dumps({"title": title, "body": body, "url": url, "tag": tag})
    sent = failed = 0
    for s in subs:
        try:
            webpush(subscription_info={"endpoint": s["endpoint"], "keys": {"p256dh": s["p256dh"], "auth": s["auth"]}},
                    data=payload, vapid_private_key=private_key, vapid_claims={"sub": subject}, ttl=6 * 3600)
            sent += 1
        except WebPushException as e:
            failed += 1
            code = getattr(e.response, "status_code", None)
            # 404/410: la suscripción ya no existe (app desinstalada o permiso retirado)
            db.update("push_subscriptions", {"endpoint": f"eq.{s['endpoint']}"},
                      {"enabled": code not in (404, 410), "last_error": f"HTTP {code}: {str(e)[:200]}"})
    log.info("Push: %d enviadas, %d fallidas", sent, failed)
    return {"sent": sent, "failed": failed, "subscriptions": len(subs)}
