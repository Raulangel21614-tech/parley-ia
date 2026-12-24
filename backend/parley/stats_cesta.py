"""Vigila las cestas del parlay de Stats IA (la otra app) y avisa al teléfono aunque esté cerrada.

Vive aquí porque esta base de datos y las claves de avisos ya son de este repositorio: así no se copian a otro.
Lee los análisis públicos de Stats IA (rama data) y compara cada jugada con lo último que se avisó. No calcula probabilidades.
"""
from __future__ import annotations

import json
import logging
import os
import time
from datetime import date, datetime, timedelta, timezone

from . import db
from .http import SourceError, session
from .push import vapid_subject
from .settings import env

log = logging.getLogger(__name__)
REPO = "Raulangel21614-tech/stats-ia"
FILES = ("today", "players", "live", "history", "doubts")
STALE_MIN = 20   # con el análisis más viejo que esto no se afirma nada de antes del partido
FINAL_MIN = 30   # revisión final: minutos antes de empezar
END = {"won", "lost", "void"}
TEXT = {"out!": "baja confirmada en el parte de ESPN", "out": "ya no aparece en el análisis: puede ser baja", "pending": "disponibilidad sin confirmar",
        "down": "su probabilidad ha bajado", "ok": "todo bien, sin cambios importantes"}


def _when(iso: str) -> datetime:
    return datetime.fromisoformat(iso.replace("Z", "+00:00"))


def fetch(cache: dict) -> dict:
    """Por número de versión y no por nombre: la dirección normal de GitHub puede servir copias de hace 5 minutos."""
    headers = {"Authorization": f"Bearer {os.environ['GITHUB_TOKEN']}"} if os.environ.get("GITHUB_TOKEN") else {}
    r = session().get(f"https://api.github.com/repos/{REPO}/commits/data", headers=headers, timeout=20)
    if r.status_code >= 400:
        raise SourceError(f"api.github.com: HTTP {r.status_code}")
    sha = r.json()["sha"]
    if cache.get("sha") != sha:
        new = {"sha": sha}
        for f in FILES:
            r = session().get(f"https://raw.githubusercontent.com/{REPO}/{sha}/{f}.json", timeout=30)
            if r.status_code == 404 and f == "doubts":  # solo acelera el aviso de baja: sin él todo sigue igual
                new[f] = {}
                continue
            if r.status_code >= 400:
                raise SourceError(f"{f}.json: HTTP {r.status_code}")
            new[f] = r.json()
        cache.clear()
        cache.update(new)
    return cache


def pick_state(p: dict, day: str, d: dict, prev: dict, now: datetime) -> dict:
    """Estado de una jugada: {"key", "note", "now"}. key None = no se puede saber ahora mismo (no se avisa de nada)."""
    line, stat = p["line"], p["stat"]

    def score(v, over):
        key = "won" if v >= line else "lost" if over else "live"
        return {"key": key, "note": f"{ {'won': 'cumplida', 'lost': 'fallada', 'live': 'en juego'}[key]}: {v:g} de {line:g}"}

    h = next((i for i in d["history"]["items"] if i["key"] == f"{day}|{p['player_id']}|{stat}"), None)
    if h and h["status"] == "void" or h and "real" in h and h["real"] is None and h["status"] == "replaced":
        return {"key": "void", "note": "anulada: no jugó"}
    real = h and (h["actual"] if h["status"] in ("won", "lost") else h.get("real"))
    if real is not None:
        return score(real, True)
    c = next((x for x in d["players"]["players"] if x["player_id"] == p["player_id"]), None) if d["today"]["day"] == day else None
    start = _when((c or p)["start_time"])
    if start <= now:
        night = d["live"].get("prev") or {}  # partidos de anoche, pasada la medianoche
        box = night["box"] if night.get("day") == day else d["live"].get("box", {}) if d["today"]["day"] == day else {}
        b = box.get(p["player_id"]) if now - start < timedelta(hours=5) else None
        v = (b or {}).get("v", {}).get(stat)
        return {"key": "live", "note": "en juego"} if v is None else score(v, b["state"] == "post")
    if d["today"]["day"] != day or now - _when(d["today"]["updated_at"]) > timedelta(minutes=STALE_MIN):
        return {"key": None, "note": "sin análisis reciente para confirmarla", "start": start}
    if not c:
        # el parte lo da como baja firme (sin "se decide a última hora"): no hace falta esperar a otro análisis
        if p["player_id"] in (d.get("doubts") or {}).get("out", []):
            return {"key": "out", "note": TEXT["out!"], "start": start}
        # si falta toda su liga es un fallo de la fuente; y una sola ausencia puede ser un análisis incompleto: se confirma con otro
        if not any(x["league"] == p["league"] for x in d["players"]["players"]):
            return {"key": None, "note": "sin análisis reciente para confirmarla", "start": start}
        if prev.get("miss") in (None, d["today"]["updated_at"]) and prev.get("key") != "out":
            return {"key": None, "note": "no aparece en el último análisis", "start": start, "miss": prev.get("miss") or d["today"]["updated_at"]}
        return {"key": "out", "note": TEXT["out"], "start": start}
    if c["availability"] == "out":
        return {"key": "out", "note": TEXT["out"], "start": start}
    s = c["stats"].get(stat) or {}
    pr = s.get("p") if s.get("line") == line else (s.get("lines") or {}).get(f"{line:g}")
    keys, notes = [], []
    if c["availability"] != "available":
        keys.append("pending"); notes.append(TEXT["pending"])
    if c.get("waiting"):
        keys.append("waiting"); notes.append("pendiente por lesión, falta confirmar a " + ", ".join(c["waiting"]))
    # una vez avisada la bajada se mantiene hasta recuperarse del todo: así no avisa una y otra vez en el límite
    if pr is not None and pr <= p["p"] - (0.01 if "down" in (prev.get("key") or "") else 0.03):
        keys.append("down"); notes.append(f"{TEXT['down']}: {p['p']:.0%} → {pr:.0%}")
    return {"key": "+".join(keys) or "ok", "note": "; ".join(notes) or TEXT["ok"], "now": pr, "start": start}


def review(row: dict, d: dict, now: datetime) -> tuple[str, list[str], dict]:
    """(título, líneas del aviso, nuevo `seen`) de una cesta. Sin líneas no hay nada que avisar."""
    day, old, seen, news, final = str(row["day"]), row.get("seen") or {}, {}, [], []
    for p in row["picks"]:
        k = f"{p['player_id']}|{p['stat']}|{p['line']:g}"
        prev = old.get(k) or {}
        s = pick_state(p, day, d, prev, now) if prev.get("key") not in END else {"key": prev["key"], "note": ""}
        cur = {"key": s["key"] or prev.get("key"), **({"miss": s["miss"]} if s.get("miss") else {}), **({"final": True} if prev.get("final") else {})}
        # otros 5 puntos menos que en el último aviso de bajada: se avisa otra vez aunque el estado sea el mismo
        dropped = "down" in (s["key"] or "")
        worse = dropped and s["key"] == prev.get("key") and "told" in prev and s["now"] <= prev["told"] - 0.05 + 1e-9
        if dropped:
            cur["told"] = s["now"] if worse or s["key"] != prev.get("key") or "told" not in prev else prev["told"]
        first = not prev.get("key")  # recién elegida: lo que ya se veía en la tarjeta no es novedad
        if s["key"] and s["key"] != "live" and (s["key"] != prev.get("key") or worse) and not (first and s["key"] not in END | {"out"}):
            news.append(f"{p['name']}: {s['note']}")
        if s.get("start") and s["start"] - now <= timedelta(minutes=FINAL_MIN) and not prev.get("final"):
            cur["final"] = True
            final.append(f"{p['name']} {p['line']:g}+: {s['note']}" + (f" ({s['now']:.0%})" if s.get("now") is not None else ""))
        seen[k] = cur
    ends = [s["key"] for s in seen.values()]
    if news and all(e in END for e in ends):
        news.append(f"Parlay terminado: {ends.count('won')} de {len(ends)} cumplidas")
    # la revisión final ya cuenta el estado de esas jugadas: no se repite el mismo cambio en dos líneas
    news = [n for n in news if not any(f.startswith(n.split(":")[0] + " ") for f in final)]
    return ("Revisión final de tu parlay" if final else "Novedad en tu parlay"), final + news, seen


def _push(row: dict, title: str, lines: list[str]) -> bool:
    """True si salió. Si el teléfono ya no existe (404/410) se borra su cesta."""
    from pywebpush import WebPushException, webpush
    try:
        webpush(subscription_info={"endpoint": row["endpoint"], "keys": {"p256dh": row["p256dh"], "auth": row["auth"]}},
                data=json.dumps({"title": title, "body": "\n".join(lines)}), vapid_private_key=env("VAPID_PRIVATE_KEY"),
                vapid_claims={"sub": vapid_subject(env("VAPID_SUBJECT", required=False))}, ttl=6 * 3600, timeout=20)
        return True
    except WebPushException as e:
        code = getattr(e.response, "status_code", None)
        log.warning("Aviso de la cesta no enviado: HTTP %s", code)
        if code in (404, 410):
            db.delete("stats_baskets", {"endpoint": f"eq.{row['endpoint']}"})
        return False
    except (ValueError, OSError) as e:  # claves dañadas o sin conexión: las demás cestas siguen vigiladas
        log.warning("Aviso de la cesta no enviado: %s", type(e).__name__)
        return False


def check(cache: dict, now: datetime | None = None) -> dict:
    now = now or datetime.now(timezone.utc)
    rows = db.select("stats_baskets", {"day": f"gte.{date.fromordinal(now.date().toordinal() - 2)}"})
    sent = failed = 0
    left = False  # queda alguna jugada sin terminar
    if not rows:
        return {"baskets": 0, "sent": 0, "failed": 0, "open": False}
    d = fetch(cache)
    for row in rows:
        try:
            title, lines, seen = review(row, d, now)
        except (KeyError, TypeError, ValueError, AttributeError) as e:  # una cesta mal formada no deja sin vigilar a las demás
            log.warning("Cesta ilegible: %s", type(e).__name__)
            left = True
            failed += 1
            continue
        left |= any(s["key"] not in END for s in seen.values())
        if lines and not _push(row, title, lines):
            failed += 1
            continue  # sin guardar: se reintenta en la siguiente vuelta
        sent += bool(lines)
        if seen != (row.get("seen") or {}):
            db.update("stats_baskets", {"endpoint": f"eq.{row['endpoint']}", "day": f"eq.{row['day']}"}, {"seen": seen})
    return {"baskets": len(rows), "sent": sent, "failed": failed, "open": left or bool(failed)}


def watch(minutes: float, every: float = 45, idle: float = 300) -> None:
    """Sin jugadas pendientes consulta cada `idle` segundos: ahorra el 85 % del tráfico; una cesta nueva tarda hasta 5 min en vigilarse."""
    db.delete("stats_baskets", {"day": f"lt.{date.fromordinal(date.today().toordinal() - 3)}"})  # no se guardan más de lo necesario
    end, cache, errors = time.monotonic() + minutes * 60, {}, 0
    while time.monotonic() < end:
        wait = every
        try:
            r = check(cache)
            wait = every if r["open"] else idle
            errors = 0
            if r["sent"] or r["failed"]:
                log.info("Cestas: %s", r)
        except Exception as e:  # base de datos o GitHub sin respuesta: se reintenta
            errors += 1
            log.warning("Vigilancia de cestas: %s", e)
            if errors >= 20:
                raise
        time.sleep(wait)
