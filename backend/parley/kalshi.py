"""Integración con la API pública de Kalshi (solo lectura de mercados; nunca se envían órdenes).

Verificado contra la API real (dic-2026):
  * /series?category=Sports  -> series con fee_type / fee_multiplier
  * /events?series_ticker=X&status=open&with_nested_markets=true -> eventos con sus mercados
  * Campos de precio en dólares: yes_bid_dollars, yes_ask_dollars, no_bid_dollars, no_ask_dollars,
    tamaños yes_bid_size_fp / yes_ask_size_fp, floor_strike + strike_type para líneas, result al liquidar.
  * /markets/{ticker}/orderbook -> {"orderbook_fp": {"yes_dollars": [[precio, cantidad]...], "no_dollars": [...]}}
    (solo ofertas de compra; el ask de SÍ = 1 - mejor bid de NO).
"""
from __future__ import annotations

import logging
import math
import re
from datetime import datetime, timedelta, timezone

from .http import get_json
from .settings import config

log = logging.getLogger(__name__)

MONTHS = {m: i for i, m in enumerate(["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"], 1)}


def base() -> str:
    return config()["kalshi"]["base_url"].rstrip("/")


def num(v) -> float | None:
    try:
        x = float(v)
        return x if math.isfinite(x) else None
    except (TypeError, ValueError):
        return None


# ---------------------------------------------------------------- comisiones
def fee_total(contracts: int, price: float, multiplier: float = 1.0) -> float:
    """Comisión taker de Kalshi en USD: ceil(coef * mult * C * P * (1-P)) centavos."""
    if contracts <= 0 or not (0 < price < 1):
        return 0.0
    coef = float(config()["kalshi"]["fee_coef"]) * float(multiplier or 1)
    cents = math.ceil(coef * contracts * price * (1 - price) * 100 - 1e-9)
    return cents / 100


def fee_per_contract(price: float, multiplier: float = 1.0, contracts: int = 100) -> float:
    """Comisión media por contrato para una orden de `contracts` contratos."""
    return fee_total(contracts, price, multiplier) / contracts if contracts else 0.0


# ---------------------------------------------------------------- parsing
_DATE_RE = re.compile(r"-(\d{2})([A-Z]{3})(\d{2})")


def event_date_from_ticker(event_ticker: str) -> datetime | None:
    """KXNBAGAME-26DEC07MIAIND -> 2026-12-07 (fecha del partido según Kalshi, sin hora)."""
    m = _DATE_RE.search(event_ticker or "")
    if not m or m.group(2) not in MONTHS:
        return None
    try:
        return datetime(2000 + int(m.group(1)), MONTHS[m.group(2)], int(m.group(3)), tzinfo=timezone.utc)
    except ValueError:
        return None


def subject_from_title(title: str, yes_sub_title: str | None, market_type: str) -> str | None:
    """Extrae el jugador o equipo del contrato.
    'Tyrese Haliburton: 10+ points' -> 'Tyrese Haliburton'
    'Indiana wins by over 27.5 points' -> 'Indiana'
    'Miami' (yes_sub_title de un moneyline) -> 'Miami'
    """
    t = (title or "").strip()
    if market_type.startswith(("player_", "pitcher_", "batter_")):
        return t.split(":")[0].strip() or None
    if market_type == "moneyline":
        s = (yes_sub_title or "").strip()
        if s:
            return s
        return re.sub(r"\s+wins?\b.*$", "", t, flags=re.I).strip() or None
    if market_type == "spread":
        m = re.match(r"^(.*?)\s+wins?\s+by", t, flags=re.I)
        return m.group(1).strip() if m else None
    return None  # totales / BTTS: el sujeto es el partido


def normalize_market(m: dict, ev: dict, series_ticker: str, scfg: dict, fee_multiplier: float) -> dict:
    yes_bid, yes_ask = num(m.get("yes_bid_dollars")), num(m.get("yes_ask_dollars"))
    no_bid, no_ask = num(m.get("no_bid_dollars")), num(m.get("no_ask_dollars"))
    # Sin oferta real, Kalshi devuelve ask=1.00 o 0: no es un precio ejecutable con valor
    if yes_ask is not None and yes_ask >= 1:
        yes_ask = None
    if no_ask is not None and no_ask >= 1:
        no_ask = None
    sport = SPORT_OF_LEAGUE.get(scfg["league"], "other")
    return {
        "ticker": m["ticker"],
        "event_ticker": m.get("event_ticker") or ev.get("event_ticker"),
        "series_ticker": series_ticker,
        "sport": sport,
        "league": scfg["league"],
        "market_type": scfg["market_type"],
        "stat_key": scfg.get("stat_key"),
        "title": m.get("title") or "",
        "yes_sub_title": m.get("yes_sub_title"),
        "event_title": ev.get("title"),
        "subject_name": subject_from_title(m.get("title"), m.get("yes_sub_title"), scfg["market_type"]),
        "strike_type": m.get("strike_type"),
        "floor_strike": num(m.get("floor_strike")),
        "cap_strike": num(m.get("cap_strike")),
        "occurrence_datetime": m.get("occurrence_datetime"),
        "close_time": m.get("close_time"),
        "status": m.get("status"),
        "result": m.get("result") or None,
        "yes_bid": yes_bid, "yes_ask": yes_ask, "no_bid": no_bid, "no_ask": no_ask,
        "yes_ask_size": num(m.get("yes_ask_size_fp")),
        "no_ask_size": num(m.get("yes_bid_size_fp")),   # comprar NO = vender contra el bid de SÍ
        "last_price": num(m.get("last_price_dollars")),
        "volume": num(m.get("volume_fp")),
        "volume_24h": num(m.get("volume_24h_fp")),
        "open_interest": num(m.get("open_interest_fp")),
        "fee_multiplier": fee_multiplier,
        "rules_primary": (m.get("rules_primary") or "")[:2000],
        "custom_strike": m.get("custom_strike"),
        "updated_at": datetime.now(timezone.utc).isoformat(),
    }


SPORT_OF_LEAGUE = {
    "nba": "basketball", "wnba": "basketball", "ncaamb": "basketball",
    "nfl": "football", "ncaaf": "football",
    "mlb": "baseball", "nhl": "hockey",
    "epl": "soccer", "laliga": "soccer", "seriea": "soccer", "bundesliga": "soccer", "ligue1": "soccer",
    "ucl": "soccer", "mls": "soccer", "ligamx": "soccer",
}


# ---------------------------------------------------------------- API
def sports_series() -> list[dict]:
    data = get_json(f"{base()}/series", {"category": "Sports"})
    return data.get("series", [])


def open_events(series_ticker: str) -> list[dict]:
    events, cursor = [], None
    while True:
        params = {"series_ticker": series_ticker, "status": "open", "with_nested_markets": "true", "limit": 200}
        if cursor:
            params["cursor"] = cursor
        data = get_json(f"{base()}/events", params)
        events.extend(data.get("events", []))
        cursor = data.get("cursor")
        if not cursor or not data.get("events"):
            return events


def market(ticker: str) -> dict:
    return get_json(f"{base()}/markets/{ticker}").get("market", {})


def orderbook(ticker: str) -> dict:
    """Devuelve {'yes': [(precio, cantidad)...desc], 'no': [...]} (ofertas de compra)."""
    ob = get_json(f"{base()}/markets/{ticker}/orderbook").get("orderbook_fp") or {}
    def lv(key):
        rows = [(num(p), num(q)) for p, q in (ob.get(key) or [])]
        return sorted([(p, q) for p, q in rows if p is not None and q], key=lambda x: -x[0])
    return {"yes": lv("yes_dollars"), "no": lv("no_dollars")}


def asks_for(book: dict, side: str) -> list[tuple[float, float]]:
    """Niveles de venta (ask) para comprar `side`, del más barato al más caro.
    Comprar SÍ cruza con las ofertas de NO: ask_si = 1 - bid_no."""
    other = book["no"] if side == "yes" else book["yes"]
    return sorted([(round(1 - p, 4), q) for p, q in other], key=lambda x: x[0])


def execution_quote(book: dict, side: str, contracts: int, fee_multiplier: float = 1.0) -> dict:
    """Precio medio real para comprar `contracts` contratos recorriendo el libro (sin asumir el último precio)."""
    levels = asks_for(book, side)
    need, cost, filled = contracts, 0.0, 0
    for p, q in levels:
        take = int(min(need, math.floor(q)))
        cost += take * p
        filled += take
        need -= take
        if need <= 0:
            break
    if filled == 0:
        return {"filled": 0, "avg_price": None, "best_ask": levels[0][0] if levels else None, "fee": 0.0, "complete": False}
    avg = cost / filled
    return {"filled": filled, "avg_price": round(avg, 4), "best_ask": levels[0][0], "complete": filled >= contracts,
            "fee": fee_total(filled, avg, fee_multiplier), "depth_best": levels[0][1]}


def collect_markets(horizon_hours: int | None = None) -> tuple[list[dict], list[dict]]:
    """Recorre las series soportadas y devuelve (mercados normalizados, cobertura de series)."""
    cfg = config()
    supported: dict = cfg["series"]
    horizon = timedelta(hours=horizon_hours or cfg["kalshi"]["horizon_hours"])
    now = datetime.now(timezone.utc)
    all_series = sports_series()
    by_ticker = {s["ticker"]: s for s in all_series}
    coverage = [{"series_ticker": s["ticker"], "title": s.get("title"), "supported": s["ticker"] in supported,
                 "open_markets": None, "updated_at": now.isoformat()} for s in all_series]
    rows: list[dict] = []
    for st, scfg in supported.items():
        s = by_ticker.get(st)
        if not s:
            log.warning("Serie configurada %s no existe en Kalshi", st)
            continue
        mult = num(s.get("fee_multiplier")) or 1.0
        try:
            events = open_events(st)
        except Exception as e:
            log.error("Kalshi %s: %s", st, e)
            continue
        n = 0
        for ev in events:
            day = event_date_from_ticker(ev.get("event_ticker", ""))
            for m in ev.get("markets") or []:
                occ = m.get("occurrence_datetime")
                when = datetime.fromisoformat(occ.replace("Z", "+00:00")) if occ else day
                if when is None or when < now - timedelta(hours=6) or when > now + horizon:
                    continue
                if m.get("status") not in ("active", "open"):
                    continue
                rows.append(normalize_market(m, ev, st, scfg, mult))
                n += 1
        for c in coverage:
            if c["series_ticker"] == st:
                c["open_markets"] = n
    return rows, coverage
