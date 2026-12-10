"""Avisos por Telegram (API oficial de bots, gratuita). Inactivo hasta que existan los secretos
TELEGRAM_BOT_TOKEN y TELEGRAM_CHAT_ID en GitHub; nunca se guarda el token en el código."""
from __future__ import annotations

import logging
import os

import requests

log = logging.getLogger(__name__)


def configured() -> bool:
    return bool(os.environ.get("TELEGRAM_BOT_TOKEN") and os.environ.get("TELEGRAM_CHAT_ID"))


def send(text: str) -> bool:
    """Envía un mensaje de texto. Devuelve False (sin lanzar error) si no está configurado o falla."""
    if not configured():
        return False
    token, chat = os.environ["TELEGRAM_BOT_TOKEN"], os.environ["TELEGRAM_CHAT_ID"]
    try:
        r = requests.post(f"https://api.telegram.org/bot{token}/sendMessage",
                          json={"chat_id": chat, "text": text[:4000], "disable_web_page_preview": True}, timeout=20)
        if r.status_code != 200:
            log.warning("Telegram respondió %s", r.status_code)   # no se registra el cuerpo: podría incluir datos del bot
            return False
        return True
    except requests.RequestException as ex:
        log.warning("Telegram no disponible: %s", type(ex).__name__)
        return False


def parlay_text(a, b, decimal: float, tier: str, joint: float) -> str:
    """Mensaje del parley publicado, solo con datos del análisis (nunca 'seguro' ni 'garantizado')."""
    def leg(e):
        conf = e.confidence or "—"
        return (f"• {e.market.get('event_title') or ''}\n  {e.market['title']} · {'SÍ' if e.side == 'yes' else 'NO'}\n"
                f"  Modelo {e.p_final*100:.0f}% · precio {e.ask*100:.0f}¢ · confianza {conf}")
    head = "Parlay de hoy" if tier == "green" else "Parlay mínimo de hoy (más incertidumbre)"
    return (f"{head}\n\n{leg(a)}\n{leg(b)}\n\nCuota ilustrativa {decimal:.2f} · probabilidad conjunta estimada {joint*100:.0f}%\n"
            "Estimación estadística, no una garantía. Ninguna orden se ejecuta automáticamente.")
