"""Diagnóstico del despliegue REAL: Supabase, seguridad, claves y configuración del frontend.

  python -m parley.cli doctor

Usa los mismos secretos que el ciclo (SUPABASE_URL, SUPABASE_SERVICE_KEY y, si existe, VAPID_PRIVATE_KEY)
y lee web/config.js para comprobar la clave pública. Solo crea filas de diagnóstico temporales
(un parley en estado 'draft' y una suscripción desactivada con dominio .invalid) y las borra al terminar.
Nunca imprime el valor de ninguna clave.
"""
from __future__ import annotations

import base64
import json
import re
import uuid
from pathlib import Path

from . import db
from .http import session
from .settings import env

ROOT = Path(__file__).resolve().parents[2]
SQL_FILES = [ROOT / "supabase" / "schema.sql", ROOT / "supabase" / "002_data.sql"]


class Report:
    def __init__(self):
        self.lines, self.failed = [], 0

    def ok(self, msg):
        self.lines.append(f"  OK     {msg}")

    def fail(self, msg, fix):
        self.failed += 1
        self.lines.append(f"  FALLO  {msg}\n         → {fix}")

    def warn(self, msg):
        self.lines.append(f"  AVISO  {msg}")


def expected_tables() -> dict[str, list[str]]:
    """Tablas y columnas tal como las define el SQL del repositorio."""
    out = {}
    for f in SQL_FILES:
        sql = "\n".join(line.split("--")[0] for line in f.read_text(encoding="utf-8").splitlines())
        for m in re.finditer(r"create table if not exists (\w+)\s*\((.*?)\);", sql, re.S | re.I):
            cols = []
            depth, cur = 0, ""
            for ch in " ".join(m.group(2).split()) + ",":
                depth += ch == "("
                depth -= ch == ")"
                if ch == "," and depth == 0:
                    part = cur.strip()
                    if part and not part.lower().startswith("primary key"):
                        cols.append(part.split()[0])
                    cur = ""
                else:
                    cur += ch
            out[m.group(1)] = cols
    return out


def frontend_config() -> dict:
    js = (ROOT / "web" / "config.js").read_text(encoding="utf-8")
    get = lambda k: (re.search(rf'{k}\s*:\s*"([^"]*)"', js) or [None, ""])[1]
    return {"url": get("SUPABASE_URL"), "anon": get("SUPABASE_ANON_KEY"), "vapid_public": get("VAPID_PUBLIC_KEY")}


def key_role(key: str) -> str:
    """'anon' | 'service_role' | 'publishable' | 'secret' | 'desconocido' (sin mostrar la clave)."""
    if key.startswith("sb_publishable_"):
        return "publishable"
    if key.startswith("sb_secret_"):
        return "secret"
    try:
        payload = key.split(".")[1]
        payload += "=" * (-len(payload) % 4)
        return json.loads(base64.urlsafe_b64decode(payload)).get("role", "desconocido")
    except Exception:
        return "desconocido"


def describe_bad_key(key: str, vapid_private: str | None = None) -> str:
    """Pista sobre qué se pegó por error, sin revelar la clave."""
    if not key:
        return "está vacía"
    if "•" in key or "*" in key:
        return "contiene puntos ocultos: se copió la clave enmascarada, no la real (pulsa el ojo o 'copiar' en Supabase)"
    if vapid_private and key == vapid_private:
        return "es la clave privada VAPID, no la de Supabase"
    if key.startswith("sb_publishable_"):
        return "es la clave pública (publishable), no la secreta"
    if key.startswith("http"):
        return "es una dirección web, no una clave"
    return f"no empieza por 'sb_secret_' ni 'eyJ' (tiene {len(key)} caracteres; la secreta tiene unos 40-45 y empieza por sb_secret_)"


def auth_headers(key: str) -> dict:
    h = {"apikey": key, "Content-Type": "application/json"}
    if key.startswith("eyJ"):  # claves JWT clásicas; las nuevas sb_* van solo en 'apikey'
        h["Authorization"] = f"Bearer {key}"
    return h


def vapid_public_from_private(private_b64url: str) -> str:
    from cryptography.hazmat.primitives.asymmetric import ec
    from cryptography.hazmat.primitives.serialization import Encoding, PublicFormat
    raw = base64.urlsafe_b64decode(private_b64url + "=" * (-len(private_b64url) % 4))
    priv = ec.derive_private_key(int.from_bytes(raw, "big"), ec.SECP256R1())
    pub = priv.public_key().public_bytes(Encoding.X962, PublicFormat.UncompressedPoint)
    return base64.urlsafe_b64encode(pub).rstrip(b"=").decode()


def run() -> Report:
    r = Report()
    url = env("SUPABASE_URL").rstrip("/")
    service = env("SUPABASE_SERVICE_KEY")
    rest = f"{url}/rest/v1"
    fe = frontend_config()

    # ---- claves y web/config.js
    if key_role(service) in ("service_role", "secret"):
        r.ok("SUPABASE_SERVICE_KEY es una clave de servidor (service_role / secret)")
    else:
        r.fail(f"SUPABASE_SERVICE_KEY no es la clave secreta: {describe_bad_key(service, env('VAPID_PRIVATE_KEY', required=False))}",
               "En Supabase > Project Settings > API Keys > Secret keys pulsa 'copiar' y pégala en el secreto "
               "SUPABASE_SERVICE_KEY de GitHub (Update secret).")
    if not fe["url"] or not fe["anon"]:
        r.fail("web/config.js no tiene SUPABASE_URL o SUPABASE_ANON_KEY", "Rellénalos (paso 5 de docs/SETUP.md) y vuelve a publicar.")
    else:
        if fe["url"].rstrip("/") != url:
            r.fail("La URL de web/config.js no coincide con el secreto SUPABASE_URL", "Usa la misma Project URL en ambos sitios.")
        else:
            r.ok("web/config.js apunta al mismo proyecto de Supabase que el backend")
        role = key_role(fe["anon"])
        if role in ("service_role", "secret") or fe["anon"] == service:
            r.fail("¡web/config.js contiene una clave SECRETA de servidor!",
                   "URGENTE: sustitúyela por la clave anon/publishable, publica, y en Supabase rota (regenera) la clave secreta.")
        elif role in ("anon", "publishable"):
            r.ok(f"web/config.js usa una clave pública ({role})")
        else:
            r.warn("No se pudo identificar el tipo de la clave de web/config.js")

    # ---- tablas y columnas (con la clave de servidor)
    tables = expected_tables()
    missing = []
    for t, cols in tables.items():
        res = session().get(f"{rest}/{t}", params={"select": ",".join(cols), "limit": 1}, headers=auth_headers(service), timeout=30)
        if res.status_code != 200:
            missing.append(f"{t} (HTTP {res.status_code}: {res.text[:120]})")
    if missing and all("HTTP 401" in m for m in missing):
        r.fail("Supabase rechaza SUPABASE_SERVICE_KEY (HTTP 401: clave no válida); no se pudieron revisar las tablas",
               "Corrige el secreto SUPABASE_SERVICE_KEY y vuelve a ejecutar este diagnóstico. No hace falta repetir el SQL.")
    elif missing:
        r.fail("Tablas o columnas que faltan o difieren: " + "; ".join(missing),
               "Ejecuta de nuevo supabase/schema.sql y supabase/002_data.sql en el SQL Editor (son seguros de repetir).")
    else:
        r.ok(f"Las {len(tables)} tablas existen con todas sus columnas")
    settings = {s["key"] for s in db.select("settings", {"select": "key"})} if not missing else set()
    if not missing and not {"light_thresholds", "parlay_rules"} <= settings:
        r.fail("Faltan los ajustes por defecto", "Ejecuta de nuevo supabase/schema.sql.")

    # ---- seguridad con la clave pública
    if fe["anon"] and not missing and key_role(fe["anon"]) not in ("service_role", "secret"):
        anon = auth_headers(fe["anon"])
        tag = f"diagnostico-{uuid.uuid4()}"
        draft = sub = None
        try:
            [draft] = db.insert("parlays", [{"target_date": "2000-01-01", "status": "draft", "message": tag}], returning=True)
            ep = f"https://{tag}.invalid/push"
            db.insert("push_subscriptions", [{"endpoint": ep, "p256dh": "x", "auth": "x", "enabled": False}])
            sub = ep
            g = session().get(f"{rest}/parlays", params={"id": f"eq.{draft['id']}", "select": "id"}, headers=anon, timeout=30)
            if g.status_code == 200 and g.json() == []:
                r.ok("Los parleys en borrador no son visibles con la clave pública")
            else:
                r.fail("La clave pública puede ver borradores", "Ejecuta de nuevo supabase/schema.sql (políticas RLS).")
            g = session().get(f"{rest}/push_subscriptions", params={"select": "endpoint"}, headers=anon, timeout=30)
            if g.status_code >= 400 or g.json() == []:
                r.ok("Las suscripciones push no son legibles con la clave pública")
            else:
                r.fail("¡La clave pública puede leer las suscripciones push!", "Ejecuta de nuevo supabase/schema.sql (RLS de push_subscriptions).")
            p = session().post(f"{rest}/parlays", headers={**anon, "Prefer": "return=minimal"}, timeout=30,
                               data=json.dumps({"target_date": "2000-01-01", "status": "published", "message": tag}))
            leaked = [x for x in db.select("parlays", {"message": f"eq.{tag}", "status": "eq.published"})]
            if p.status_code >= 400 and not leaked:
                r.ok("La clave pública no puede insertar")
            else:
                r.fail("¡La clave pública puede escribir en la base de datos!", "Ejecuta de nuevo supabase/schema.sql (RLS activado en todas las tablas).")
                for x in leaked:
                    db.delete("parlays", {"id": f"eq.{x['id']}"})
            session().patch(f"{rest}/parlays", params={"id": f"eq.{draft['id']}"}, headers=anon, timeout=30,
                            data=json.dumps({"message": "modificado"}))
            after = db.select("parlays", {"id": f"eq.{draft['id']}", "select": "message"})
            if after and after[0]["message"] == tag:
                r.ok("La clave pública no puede modificar")
            else:
                r.fail("¡La clave pública puede modificar filas!", "Ejecuta de nuevo supabase/schema.sql.")
            pr = session().post(f"{rest}/rpc/prune_old_data", headers=anon, data="{}", timeout=30)
            if pr.status_code >= 400:
                r.ok("La clave pública no puede ejecutar la limpieza de datos")
            else:
                r.fail("La clave pública puede ejecutar prune_old_data()", "Ejecuta de nuevo supabase/002_data.sql (revoke).")
            ps = session().post(f"{rest}/rpc/push_subscribe", headers=anon, timeout=30,
                                data=json.dumps({"p_endpoint": "http://no-https.invalid", "p_p256dh": "x", "p_auth": "x"}))
            if ps.status_code >= 400:
                r.ok("push_subscribe valida el endpoint (solo https)")
            else:
                r.fail("push_subscribe acepta endpoints no https", "Ejecuta de nuevo supabase/schema.sql.")
                db.delete("push_subscriptions", {"endpoint": "eq.http://no-https.invalid"})
        except Exception as e:
            r.fail(f"No se pudo completar la prueba de seguridad: {e}", "Revisa que la URL y las claves sean del mismo proyecto.")
        finally:
            if draft:
                db.delete("parlays", {"id": f"eq.{draft['id']}"})
            if sub:
                db.delete("push_subscriptions", {"endpoint": f"eq.{sub}"})

    # ---- notificaciones
    priv = env("VAPID_PRIVATE_KEY", required=False)
    if not priv:
        r.warn("VAPID_PRIVATE_KEY no está configurada: no se enviarán notificaciones")
    elif not fe["vapid_public"]:
        r.fail("Falta VAPID_PUBLIC_KEY en web/config.js", "Pega la clave pública generada con tools/vapid.html.")
    else:
        try:
            if vapid_public_from_private(priv) == fe["vapid_public"]:
                r.ok("Las claves VAPID (privada en GitHub, pública en config.js) forman pareja")
            else:
                r.fail("Las claves VAPID no forman pareja", "Genera un par nuevo con tools/vapid.html y pon cada una en su sitio.")
        except Exception:
            r.fail("VAPID_PRIVATE_KEY no tiene un formato válido", "Copia la clave privada tal cual la muestra tools/vapid.html.")
        subs = db.select("push_subscriptions", {"enabled": "eq.true", "select": "endpoint"}) if not missing else []
        r.ok(f"{len(subs)} dispositivo(s) suscritos a notificaciones") if subs else r.warn(
            "Ningún dispositivo suscrito todavía: activa las notificaciones en la app instalada en tu iPhone")
    return r
