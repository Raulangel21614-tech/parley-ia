"""Imitación local de Supabase (PostgREST) SOLO para pruebas.

Lee las tablas de supabase/schema.sql y supabase/002_data.sql y aplica sus reglas:
columnas existentes, NOT NULL, CHECK (... in (...)), precisión numeric(p,s), enteros, booleanos,
fechas, claves primarias, valores por defecto y el modelo de seguridad (anon = solo lectura,
sin push_subscriptions y sin borradores; service_role = todo). También imita las funciones RPC.

No es Postgres: no prueba el SQL en sí (RLS real, triggers, tipos exactos). Sirve para comprobar
que backend y frontend hablan con la base de datos tal como está definida.

Uso:  python tests/fake_supabase.py --port 54321 [--state datos.json]
Claves:  service = "sb_secret_localtest", anon = "sb_publishable_localtest"
"""
from __future__ import annotations

import argparse
import json
import re
import threading
import time
import uuid
from datetime import date, datetime, timedelta, timezone
from decimal import ROUND_HALF_UP, Decimal
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qsl, unquote, urlsplit

SERVICE_KEY = "sb_secret_localtest"
ANON_KEY = "sb_publishable_localtest"
ROOT = Path(__file__).resolve().parents[2]
SQL_FILES = [ROOT / "supabase" / "schema.sql", ROOT / "supabase" / "002_data.sql"]
ANON_HIDDEN = {"push_subscriptions"}
MAX_ROWS = 1000


class PgError(Exception):
    def __init__(self, status: int, code: str, message: str):
        super().__init__(message)
        self.status, self.code, self.message = status, code, message


# ------------------------------------------------------------------ esquema
def _split_top(s: str) -> list[str]:
    out, depth, cur = [], 0, []
    for ch in s:
        if ch == "(":
            depth += 1
        elif ch == ")":
            depth -= 1
        if ch == "," and depth == 0:
            out.append("".join(cur))
            cur = []
        else:
            cur.append(ch)
    out.append("".join(cur))
    return [x.strip() for x in out if x.strip()]


def parse_schema(files=SQL_FILES) -> dict:
    tables = {}
    for f in files:
        sql = "\n".join(line.split("--")[0] for line in f.read_text(encoding="utf-8").splitlines())
        for m in re.finditer(r"create table if not exists (\w+)\s*\((.*?)\);", sql, re.S | re.I):
            name, body = m.group(1), m.group(2)
            cols, pk = {}, []
            for part in _split_top(" ".join(body.split())):
                pkm = re.match(r"primary key\s*\((.*)\)", part, re.I)
                if pkm:
                    pk = [c.strip() for c in pkm.group(1).split(",")]
                    continue
                cm = re.match(r"(\w+)\s+(\w+(?:\(\d+(?:,\d+)?\))?)(.*)$", part)
                if not cm:
                    raise ValueError(f"No entiendo la columna: {part}")
                cname, ctype, rest = cm.group(1), cm.group(2).lower(), cm.group(3)
                low = rest.lower()
                col = {"type": ctype, "not_null": "not null" in low or "primary key" in low,
                       "identity": "generated always as identity" in low, "default": None, "check": None}
                dm = re.search(r"default\s+('[^']*'|\S+)", rest, re.I)
                if dm:
                    col["default"] = dm.group(1)
                ck = re.search(r"check\s*\(\s*\w+\s+in\s*\(([^)]*)\)\s*\)", rest, re.I)
                if ck:
                    col["check"] = [v.strip().strip("'") for v in ck.group(1).split(",")]
                if "primary key" in low:
                    pk = [cname]
                cols[cname] = col
            tables[name] = {"cols": cols, "pk": pk}
    return tables


# ------------------------------------------------------------------ tipos
def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _parse_ts(v) -> datetime:
    s = str(v).strip().replace(" ", "T").replace("Z", "+00:00")
    d = datetime.fromisoformat(s)
    return d if d.tzinfo else d.replace(tzinfo=timezone.utc)


def coerce(table: str, col: str, spec: dict, v):
    """Convierte/valida un valor como lo haría Postgres al insertar desde JSON."""
    if v is None:
        if spec["not_null"]:
            raise PgError(400, "23502", f'null value in column "{col}" of relation "{table}" violates not-null constraint')
        return None
    t = spec["type"]
    try:
        if t in ("integer", "smallint", "bigint"):
            if isinstance(v, bool) or (isinstance(v, float) and not v.is_integer()):
                raise ValueError
            iv = int(v) if not isinstance(v, str) else int(v.strip())
            lim = {"smallint": 2**15, "integer": 2**31, "bigint": 2**63}[t]
            if not -lim <= iv < lim:
                raise PgError(400, "22003", f'value "{v}" is out of range for type {t}')
            v = iv
        elif t.startswith("numeric"):
            if isinstance(v, bool):
                raise ValueError
            d = Decimal(str(v))
            m = re.match(r"numeric\((\d+),(\d+)\)", t)
            if m:
                p, s = int(m.group(1)), int(m.group(2))
                d = d.quantize(Decimal(1).scaleb(-s), rounding=ROUND_HALF_UP)
                if abs(d) >= Decimal(10) ** (p - s):
                    raise PgError(400, "22003", f"numeric field overflow en {table}.{col} ({v} no cabe en {t})")
            v = float(d)
        elif t == "boolean":
            if not isinstance(v, bool):
                if str(v).lower() in ("true", "t"):
                    v = True
                elif str(v).lower() in ("false", "f"):
                    v = False
                else:
                    raise ValueError
        elif t == "timestamptz":
            v = _parse_ts(v).astimezone(timezone.utc).isoformat()
        elif t == "date":
            v = date.fromisoformat(str(v)[:10]).isoformat()
        elif t == "uuid":
            v = str(uuid.UUID(str(v)))
        elif t == "text":
            if isinstance(v, (dict, list)):
                raise ValueError
            v = v if isinstance(v, str) else (json.dumps(v) if isinstance(v, bool) else str(v))
        elif t == "jsonb":
            json.dumps(v)
    except PgError:
        raise
    except (ValueError, TypeError, ArithmeticError):
        raise PgError(400, "22P02", f'invalid input syntax for type {t}: "{v}" ({table}.{col})')
    if spec["check"] is not None and v not in spec["check"]:
        raise PgError(400, "23514", f'new row for relation "{table}" violates check constraint on "{col}" (valor {v!r})')
    return v


def _cmp_value(spec: dict | None, raw: str):
    if spec is None:
        return raw
    t = spec["type"]
    if raw.startswith('"') and raw.endswith('"'):
        raw = raw[1:-1]
    try:
        if t in ("integer", "smallint", "bigint"):
            return int(raw)
        if t.startswith("numeric"):
            return float(raw)
        if t == "boolean":
            return raw.lower() in ("true", "t")
        if t == "timestamptz":
            return _parse_ts(raw)
    except ValueError:
        raise PgError(400, "22P02", f'invalid input syntax for type {t}: "{raw}"')
    return raw


def _row_value(spec: dict | None, v):
    if v is None or spec is None:
        return v
    if spec["type"] == "timestamptz":
        return _parse_ts(v)
    return v


# ------------------------------------------------------------------ base de datos
class FakeDB:
    def __init__(self, schema: dict | None = None):
        self.schema = schema or parse_schema()
        self.data: dict[str, list[dict]] = {t: [] for t in self.schema}
        self.seq: dict[str, int] = {t: 0 for t in self.schema}
        self.lock = threading.RLock()
        self.dirty = False
        self.seed_defaults()

    def seed_defaults(self):
        for key, value in [("light_thresholds", {"green_min_ev": 0.03, "yellow_min_ev": 0.01, "min_depth_contracts": 50,
                                                 "max_spread": 0.06, "require_validated_model_for_green": True}),
                           ("parlay_rules", {"target_decimal": 2.0, "min_decimal": 1.7, "max_decimal": 2.6, "publish_hours_before": 2})]:
            if not any(r["key"] == key for r in self.data["settings"]):
                self.data["settings"].append({"key": key, "value": value, "updated_at": _now_iso()})

    # -- persistencia
    def dump(self) -> dict:
        with self.lock:
            return {"data": self.data, "seq": self.seq}

    def load(self, state: dict):
        with self.lock:
            for t, rows in state.get("data", {}).items():
                if t in self.data:
                    self.data[t] = rows
            self.seq.update(state.get("seq", {}))

    # -- utilidades
    def table(self, name: str) -> dict:
        if name not in self.schema:
            raise PgError(404, "42P01", f'relation "public.{name}" does not exist')
        return self.schema[name]

    def _default(self, table: str, col: str, spec: dict):
        if spec["identity"]:
            self.seq[table] += 1
            return self.seq[table]
        d = spec["default"]
        if d is None:
            return None
        dl = d.lower()
        if dl == "gen_random_uuid()":
            return str(uuid.uuid4())
        if dl == "now()":
            return _now_iso()
        if dl in ("true", "false"):
            return dl == "true"
        if d.startswith("'"):
            return d.strip("'")
        return coerce(table, col, spec, d)

    def _full_row(self, table: str, given: dict) -> dict:
        t = self.table(table)
        for k in given:
            if k not in t["cols"]:
                raise PgError(400, "PGRST204", f"Could not find the '{k}' column of '{table}' in the schema cache")
        row = {}
        for c, spec in t["cols"].items():
            if c in given:
                if spec["identity"]:
                    raise PgError(400, "428C9", f'cannot insert a non-DEFAULT value into column "{c}"')
                row[c] = coerce(table, c, spec, given[c])
            else:
                row[c] = coerce(table, c, spec, self._default(table, c, spec))
        return row

    def _pk(self, table: str, row: dict, cols: list[str] | None = None):
        return tuple(row.get(c) for c in (cols or self.table(table)["pk"]))

    # -- filtros
    def _filters(self, table: str, params: list[tuple[str, str]]):
        cols = self.table(table)["cols"]
        conds, logic = [], []
        for k, v in params:
            if k in ("select", "order", "limit", "offset", "on_conflict", "columns"):
                continue
            if k in ("and", "or"):
                if not (v.startswith("(") and v.endswith(")")):
                    raise PgError(400, "PGRST100", f"{k}={v}: falta paréntesis")
                items = []
                for item in re.findall(r'(?:[^,"]|"[^"]*")+', v[1:-1]):
                    col, _, expr = item.strip().partition(".")
                    if col not in cols:
                        raise PgError(400, "42703", f"column {table}.{col} does not exist")
                    items.append((col, expr))
                logic.append((k, items))
                continue
            if k not in cols:
                raise PgError(400, "42703", f"column {table}.{k} does not exist")
            conds.append((k, v))

        def ok(row):
            if not all(self._match(cols[k], row.get(k), v) for k, v in conds):
                return False
            for kind, items in logic:
                res = [self._match(cols[c], row.get(c), e) for c, e in items]
                if not (all(res) if kind == "and" else any(res)):
                    return False
            return True
        return ok

    def _match(self, spec, val, expr: str) -> bool:
        neg = False
        if expr.startswith("not."):
            neg, expr = True, expr[4:]
        op, _, raw = expr.partition(".")
        rv = _row_value(spec, val)
        if op == "is":
            r = {"null": rv is None, "true": rv is True, "false": rv is False}.get(raw.lower())
            if r is None:
                raise PgError(400, "PGRST100", f"is.{raw} no válido")
        elif op == "in":
            if not (raw.startswith("(") and raw.endswith(")")):
                raise PgError(400, "PGRST100", f"in.{raw}: falta paréntesis")
            items = [_cmp_value(spec, x.strip()) for x in re.findall(r'"[^"]*"|[^,]+', raw[1:-1])]
            r = rv is not None and rv in items
        elif op in ("eq", "neq", "gt", "gte", "lt", "lte"):
            cv = _cmp_value(spec, raw)
            if rv is None:
                r = False
            else:
                r = {"eq": rv == cv, "neq": rv != cv, "gt": rv > cv, "gte": rv >= cv, "lt": rv < cv, "lte": rv <= cv}[op]
        elif op in ("like", "ilike"):
            pat = "^" + re.escape(raw).replace(r"\*", ".*").replace("%", ".*") + "$"
            r = rv is not None and re.match(pat, str(rv), re.I if op == "ilike" else 0) is not None
        else:
            raise PgError(400, "PGRST100", f"operador no soportado: {op}")
        return (not r) if neg else r

    # -- operaciones
    def select(self, table: str, params: list[tuple[str, str]], role: str) -> list[dict]:
        t = self.table(table)
        if role == "anon" and table in ANON_HIDDEN:
            raise PgError(401, "42501", f"permission denied for table {table}")
        p = dict(params)
        sel = [c.strip() for c in p.get("select", "*").split(",") if c.strip()]
        # Como PostgREST: «alias:columna->clave» (JSON) o «alias:columna->>clave» (texto).
        spec_sel = []
        for c in sel:
            alias, _, expr = c.rpartition(":") if ":" in c else ("", "", c)
            m = re.fullmatch(r"(\w+)(?:->>?(\w+))?", expr)
            if c != "*" and (not m or m.group(1) not in t["cols"]):
                raise PgError(400, "42703", f"column {table}.{expr} does not exist")
            if c != "*":
                key = m.group(2)
                if key and t["cols"][m.group(1)]["type"] not in ("jsonb", "json"):
                    raise PgError(400, "42883", f"operator does not exist: {t['cols'][m.group(1)]['type']} -> unknown")
                spec_sel.append((alias or (key or m.group(1)), m.group(1), key))
        ok = self._filters(table, params)
        with self.lock:
            rows = [r for r in self.data[table] if ok(r)]
        if role == "anon" and table == "parlays":
            rows = [r for r in rows if r["status"] != "draft"]
        if "order" in p:
            for term in reversed(p["order"].split(",")):
                bits = term.strip().split(".")
                col, desc = bits[0], "desc" in bits[1:]
                if col not in t["cols"]:
                    raise PgError(400, "42703", f"column {table}.{col} does not exist")
                nulls_first = "nullsfirst" in bits or (desc and "nullslast" not in bits)
                spec = t["cols"][col]
                present = [r for r in rows if r.get(col) is not None]
                absent = [r for r in rows if r.get(col) is None]
                present.sort(key=lambda r: _row_value(spec, r[col]), reverse=desc)
                rows = absent + present if nulls_first else present + absent
        off = int(p.get("offset", 0))
        rows = rows[off:]
        if "limit" in p:
            rows = rows[:int(p["limit"])]
        rows = rows[:MAX_ROWS]  # Supabase devuelve como máximo 1000 filas por petición
        if sel != ["*"]:
            def pick(r, col, key):
                v = r.get(col)
                if key is None:
                    return v
                if isinstance(v, str):
                    try:
                        v = json.loads(v)
                    except ValueError:
                        return None
                return v.get(key) if isinstance(v, dict) else None
            rows = [{a: pick(r, col, key) for a, col, key in spec_sel} for r in rows]
        return json.loads(json.dumps(rows))

    def insert(self, table: str, payload, params: list[tuple[str, str]], prefer: str, role: str) -> list[dict]:
        if role != "service":
            raise PgError(401, "42501", f'new row violates row-level security policy for table "{table}"')
        rows = payload if isinstance(payload, list) else [payload]
        if not rows:
            return []
        keys = set(rows[0])
        if any(set(r) != keys for r in rows):
            raise PgError(400, "PGRST102", "All object keys must match")
        merge = "resolution=merge-duplicates" in prefer
        ignore = "resolution=ignore-duplicates" in prefer
        p = dict(params)
        conflict = [c.strip() for c in p["on_conflict"].split(",")] if "on_conflict" in p else self.table(table)["pk"]
        out = []
        with self.lock:
            index = {self._pk(table, r, conflict): i for i, r in enumerate(self.data[table])} if conflict else {}
            for given in rows:
                full = self._full_row(table, given)
                key = self._pk(table, full, conflict) if conflict else None
                if conflict and key in index:
                    if merge:
                        cur = self.data[table][index[key]]
                        for k in given:
                            cur[k] = full[k]
                        out.append(cur)
                    elif not ignore:
                        raise PgError(409, "23505", f"duplicate key value violates unique constraint ({table} {key})")
                    continue
                self.data[table].append(full)
                if conflict:
                    index[key] = len(self.data[table]) - 1
                out.append(full)
            self.dirty = True
        return json.loads(json.dumps(out)) if "return=representation" in prefer else []

    def update(self, table: str, values: dict, params: list[tuple[str, str]], role: str) -> int:
        if role != "service":
            raise PgError(401, "42501", f"permission denied for table {table}")
        t = self.table(table)
        clean = {}
        for k, v in values.items():
            if k not in t["cols"]:
                raise PgError(400, "PGRST204", f"Could not find the '{k}' column of '{table}' in the schema cache")
            clean[k] = coerce(table, k, t["cols"][k], v)
        ok = self._filters(table, params)
        n = 0
        with self.lock:
            for r in self.data[table]:
                if ok(r):
                    r.update(clean)
                    n += 1
            self.dirty = True
        return n

    def delete(self, table: str, params: list[tuple[str, str]], role: str) -> int:
        if role != "service":
            raise PgError(401, "42501", f"permission denied for table {table}")
        ok = self._filters(table, params)
        with self.lock:
            before = len(self.data[table])
            self.data[table] = [r for r in self.data[table] if not ok(r)]
            self.dirty = True
            return before - len(self.data[table])

    def rpc(self, fn: str, args: dict, role: str):
        if fn == "push_subscribe":
            ep = args.get("p_endpoint") or ""
            if not ep.startswith("https://") or len(ep) > 1000:
                raise PgError(400, "P0001", "endpoint inválido")
            with self.lock:
                subs = self.data["push_subscriptions"]
                cur = next((s for s in subs if s["endpoint"] == ep), None)
                if cur:
                    cur.update({"p256dh": args["p_p256dh"], "auth": args["p_auth"], "enabled": True})
                else:
                    if len(subs) >= 50:
                        raise PgError(400, "P0001", "límite de suscripciones alcanzado")
                    subs.append(self._full_row("push_subscriptions", {"endpoint": ep, "p256dh": args["p_p256dh"],
                                                                      "auth": args["p_auth"], "enabled": True}))
                self.dirty = True
            return None
        if fn == "push_unsubscribe":
            with self.lock:
                for s in self.data["push_subscriptions"]:
                    if s["endpoint"] == args.get("p_endpoint"):
                        s["enabled"] = False
                self.dirty = True
            return None
        if fn == "prune_old_data":
            if role != "service":
                raise PgError(401, "42501", "permission denied for function prune_old_data")
            now = datetime.now(timezone.utc)
            with self.lock:
                self.data["kalshi_price_history"] = [r for r in self.data["kalshi_price_history"] if _parse_ts(r["ts"]) >= now - timedelta(days=7)]
                used = {p["market_ticker"] for p in self.data["predictions"]}
                self.data["kalshi_markets"] = [m for m in self.data["kalshi_markets"]
                                               if not (m.get("status") in ("settled", "finalized", "closed")
                                                       and _parse_ts(m["updated_at"]) < now - timedelta(days=60) and m["ticker"] not in used)]
                self.data["candidates"] = [c for c in self.data["candidates"] if _parse_ts(c["run_at"]) >= now - timedelta(days=30)]
                self.dirty = True
            return None
        raise PgError(404, "PGRST202", f"Could not find the function public.{fn}")


# ------------------------------------------------------------------ HTTP
def make_handler(db: FakeDB):
    class H(BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.1"

        def log_message(self, *a):
            pass

        def _send(self, status: int, body=None):
            raw = b"" if body is None else json.dumps(body).encode()
            self.send_response(status)
            self.send_header("Access-Control-Allow-Origin", "*")
            self.send_header("Access-Control-Allow-Headers", "apikey, authorization, content-type, accept, prefer")
            self.send_header("Access-Control-Allow-Methods", "GET, POST, PATCH, DELETE, OPTIONS")
            if body is not None:
                self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(raw)))
            self.end_headers()
            self.wfile.write(raw)

        def _role(self) -> str:
            key = self.headers.get("apikey") or ""
            auth = (self.headers.get("Authorization") or "").removeprefix("Bearer ").strip()
            if auth and auth != key:
                raise PgError(401, "PGRST301", "Authorization no coincide con apikey")
            if key == SERVICE_KEY:
                return "service"
            if key == ANON_KEY:
                return "anon"
            raise PgError(401, "PGRST301", "Invalid API key")

        def _body(self):
            n = int(self.headers.get("Content-Length") or 0)
            if not n:
                return None
            try:
                return json.loads(self.rfile.read(n))
            except json.JSONDecodeError as e:
                raise PgError(400, "PGRST102", f"JSON inválido: {e}")

        def _route(self, method: str):
            u = urlsplit(self.path)
            params = parse_qsl(u.query, keep_blank_values=True)
            path = unquote(u.path)
            try:
                if path == "/__admin/stats":
                    return self._send(200, {t: len(r) for t, r in db.data.items()})
                if not path.startswith("/rest/v1/"):
                    raise PgError(404, "PGRST000", "ruta desconocida")
                role = self._role()
                name = path[len("/rest/v1/"):]
                prefer = self.headers.get("Prefer") or ""
                if name.startswith("rpc/"):
                    if method != "POST":
                        raise PgError(405, "PGRST000", "usa POST")
                    res = db.rpc(name[4:], self._body() or {}, role)
                    return self._send(200 if res is not None else 204, res)
                if method == "GET":
                    return self._send(200, db.select(name, params, role))
                if method == "POST":
                    out = db.insert(name, self._body(), params, prefer, role)
                    return self._send(201, out) if "return=representation" in prefer else self._send(201)
                if method == "PATCH":
                    db.update(name, self._body() or {}, params, role)
                    return self._send(204)
                if method == "DELETE":
                    db.delete(name, params, role)
                    return self._send(204)
                raise PgError(405, "PGRST000", "método no soportado")
            except PgError as e:
                self._send(e.status, {"code": e.code, "message": e.message, "details": None, "hint": None})

        def do_OPTIONS(self):
            self._send(204)

        def do_GET(self):
            self._route("GET")

        def do_POST(self):
            self._route("POST")

        def do_PATCH(self):
            self._route("PATCH")

        def do_DELETE(self):
            self._route("DELETE")
    return H


def start(port: int = 0, db: FakeDB | None = None):
    """Arranca en un hilo; devuelve (server, db, url)."""
    db = db or FakeDB()
    srv = ThreadingHTTPServer(("127.0.0.1", port), make_handler(db))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, db, f"http://127.0.0.1:{srv.server_address[1]}"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, default=54321)
    ap.add_argument("--state", help="fichero JSON donde se guarda y recupera el contenido")
    a = ap.parse_args()
    db = FakeDB()
    if a.state and Path(a.state).exists():
        db.load(json.loads(Path(a.state).read_text(encoding="utf-8")))
    srv, db, url = start(a.port, db)
    print(f"Supabase de prueba en {url}  (service={SERVICE_KEY}, anon={ANON_KEY})", flush=True)
    try:
        while True:
            time.sleep(5)
            if a.state and db.dirty:
                db.dirty = False
                Path(a.state).write_text(json.dumps(db.dump()), encoding="utf-8")
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
