"""Ejecución del motor en cada ciclo (producción): carga datos, analiza, publica parley y oportunidades en vivo."""
from __future__ import annotations

import logging
import uuid
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

from .. import db, kalshi
from ..settings import config
from ..status import report
from . import parlay as parlay_sel
from .analyze import analyze
from .valuation import Evaluation

log = logging.getLogger(__name__)
ET = ZoneInfo("America/New_York")
SPORT_NAME = {"basketball": "Baloncesto", "football": "Fútbol americano", "baseball": "Béisbol", "hockey": "Hockey",
              "soccer": "Fútbol", "mma": "MMA"}
LEAGUE_LABEL = {"nba": "NBA", "nfl": "NFL", "mlb": "MLB", "nhl": "NHL", "epl": "Premier League", "laliga": "LaLiga",
                "seriea": "Serie A", "bundesliga": "Bundesliga", "ligue1": "Ligue 1", "ucl": "Champions League",
                "mls": "MLS", "ligamx": "Liga MX", "ufc": "UFC"}
PROFILES_KEY = "ufc_fighter_profiles"  # settings: {id_atleta_espn: {dob, reach, height, stance}}


def load_profiles() -> dict:
    rows = db.select("settings", {"key": f"eq.{PROFILES_KEY}"})
    return (rows[0]["value"] if rows else None) or {}


def history_since(league: str, now: datetime, days: int = 420) -> str:
    """Las ligas con historial largo (UFC: un peleador pelea 2-3 veces al año) cargan desde su fecha propia."""
    from ..leagues import LEAGUES
    since = (LEAGUES.get(league) or {}).get("history_since")
    return f"{since}T00:00:00+00:00" if since else (now - timedelta(days=days)).isoformat()


def _now() -> datetime:
    return datetime.now(timezone.utc)


def kalshi_event_url(series: str, event: str, name: str | None = None) -> str:
    """Página exacta del evento en Kalshi: /markets/{serie}/{texto}/{evento} (solo con la serie, Kalshi
    redirige a un partido cualquiera). El texto intermedio es libre; se usa el nombre del evento."""
    import re
    import unicodedata
    s = unicodedata.normalize("NFD", name or "").encode("ascii", "ignore").decode().lower()
    s = re.sub(r"[^a-z0-9]+", "-", s).strip("-")[:80] or "evento"
    return f"https://kalshi.com/markets/{series.lower()}/{s}/{event.lower()}"


def _in(values) -> str:
    return "(" + ",".join(f'"{v}"' for v in values) + ")"


# ---------------------------------------------------------------- carga
def load_bundle(now: datetime) -> dict:
    fresh = (now - timedelta(minutes=40)).isoformat()
    markets = db.select("kalshi_markets", {"matched_event_id": "not.is.null", "updated_at": f"gte.{fresh}",
                                           "status": "in.(active,open)"})
    if not markets:
        return {"markets": [], "events": {}, "teams": {}, "games": {}, "players": {}, "player_rows": [], "injuries": []}
    ev_ids = sorted({m["matched_event_id"] for m in markets})
    events = {}
    for i in range(0, len(ev_ids), 150):
        for e in db.select("sport_events", {"id": f"in.{_in(ev_ids[i:i+150])}"}):
            events[e["id"]] = e
    leagues = sorted({m["league"] for m in markets})
    games = {lg: db.select("sport_events", {"league": f"eq.{lg}", "status": "eq.final", "start_time": f"gte.{history_since(lg, now)}",
                                            "select": "id,start_time,home_team_id,away_team_id,home_score,away_score,status,neutral_site"})
             for lg in leagues}
    teams = {t["id"]: t for t in db.select("teams", {"league": f"in.{_in(leagues)}"})}
    pids = sorted({m["matched_player_id"] for m in markets if m.get("matched_player_id")})
    player_rows, players = [], {}
    if pids:
        psince = (now - timedelta(days=400)).isoformat()
        for i in range(0, len(pids), 100):
            player_rows += db.select("player_game_stats", {"player_id": f"in.{_in(pids[i:i+100])}", "game_time": f"gte.{psince}"})
        prop_leagues = sorted({m["league"] for m in markets if m.get("matched_player_id")})
        lsince = (now - timedelta(days=90)).isoformat()
        seen = {(r["event_id"], r["player_id"]) for r in player_rows}
        for r in db.select("player_game_stats", {"league": f"in.{_in(prop_leagues)}", "game_time": f"gte.{lsince}"}):
            if (r["event_id"], r["player_id"]) not in seen:
                player_rows.append(r)
        for i in range(0, len(pids), 150):
            for p in db.select("players", {"id": f"in.{_in(pids[i:i+150])}"}):
                players[p["id"]] = p
    injuries = db.select("injuries_current", {"league": f"in.{_in(leagues)}"})
    profiles = load_profiles() if "ufc" in leagues else {}
    return {"markets": markets, "events": events, "teams": teams, "games": games, "players": players,
            "player_rows": player_rows, "injuries": injuries, "profiles": profiles}


def load_calibrations() -> dict:
    """Última evaluación por liga:tipo. Solo cuenta como validado lo que pasó la validación contra el mercado."""
    out = {}
    for r in db.select("model_metrics", {"method": "eq.walk_forward_vs_market", "order": "evaluated_at.desc"}, limit=500):
        key = f"{r['sport']}:{r['market_type']}"
        if key in out:
            continue
        cal = (r.get("calibration") or {}).get("stack") or {}
        out[key] = {**cal, "validated": bool(r["validated"]), "n": r["n"]}
    return out


# ---------------------------------------------------------------- escritura
def _candidate_rows(run_id: str, evals: list[Evaluation], events: dict) -> list[dict]:
    rows = []
    for e in evals:
        m = e.market
        ev = events.get(m["matched_event_id"], {})
        rows.append({"run_id": run_id, "sport": m["sport"], "competition": LEAGUE_LABEL.get(m["league"], m["league"]),
                     "event_name": m.get("event_title"), "event_start": ev.get("start_time"),
                     "subject_name": m.get("subject_name"), "market_ticker": m["ticker"], "market_title": m["title"],
                     "market_type": m["market_type"], "line": m.get("floor_strike"), "side": e.side, "price_ask": e.ask,
                     "depth_at_ask": e.depth, "model_prob": round(e.p_final, 5), "ev_per_contract": None if e.ev is None else round(e.ev, 4),
                     "light": e.light, "reject_reason": "; ".join(e.reasons) if e.light != "green" else None,
                     "model_validated": e.validated})
    return rows


def _subject(e: Evaluation, bundle: dict) -> tuple[str, str, str | None, str | None, str | None]:
    """(tipo, nombre, equipo, rival, imagen)"""
    m, ev, teams = e.market, bundle["events"][e.market["matched_event_id"]], bundle["teams"]
    home, away = ev["home_team_id"], ev["away_team_id"]
    tname = lambda t: (teams.get(t) or {}).get("display_name") or t
    if m.get("matched_player_id"):
        p = bundle["players"].get(m["matched_player_id"], {})
        team = p.get("team_id")
        opp = away if team == home else home
        return "player", p.get("name") or m.get("subject_name"), tname(team), tname(opp), p.get("headshot_url")
    if m.get("matched_team_id"):
        t = m["matched_team_id"]
        opp = away if t == home else home
        return "team", tname(t), None, tname(opp), (teams.get(t) or {}).get("logo_url")
    return "game", f"{tname(away)} @ {tname(home)}", None, None, None


def visuals(e: Evaluation, bundle: dict, stype: str) -> dict:
    """Escudos reales (ESPN/MLB) para mostrar junto a la selección: los dos equipos en mercados del
    partido; el escudo del equipo del jugador como respaldo si no hay foto. Nunca se inventan URLs."""
    m, teams = e.market, bundle["teams"]
    ev = bundle["events"].get(m["matched_event_id"]) or {}
    logo = lambda t: (teams.get(t) or {}).get("logo_url")
    out = {}
    if stype == "game" and (logo(ev.get("away_team_id")) or logo(ev.get("home_team_id"))):
        out["logos"] = {"away": logo(ev.get("away_team_id")), "home": logo(ev.get("home_team_id"))}
    if stype == "player":
        team = (bundle["players"].get(m.get("matched_player_id")) or {}).get("team_id")
        if logo(team):
            out["team_logo"] = logo(team)
    return out


def _prediction_row(e: Evaluation, bundle: dict, kind: str, parlay_id=None, leg=None, quote=None) -> dict:
    m = e.market
    ev = bundle["events"][m["matched_event_id"]]
    stype, sname, steam, opp, img = _subject(e, bundle)
    explanation = {**(e.explanation or {}), **visuals(e, bundle, stype)}
    ask = quote["avg_price"] if quote and quote.get("avg_price") else e.ask
    fee = quote["fee"] / quote["filled"] if quote and quote.get("filled") else e.fee
    p = e.p_final
    srcs = [{"name": "Kalshi API (contrato y precio)", "url": kalshi_event_url(m["series_ticker"], m["event_ticker"], m.get("event_title")), "fetched_at": m.get("updated_at")},
            {"name": "MLB Stats API" if m["league"] == "mlb" else "ESPN (resultados, estadísticas, lesiones)",
             "url": "https://statsapi.mlb.com" if m["league"] == "mlb" else "https://www.espn.com", "fetched_at": ev.get("updated_at")}]
    return {
        "kind": kind, "parlay_id": parlay_id, "leg_index": leg, "sport": m["sport"],
        "competition": LEAGUE_LABEL.get(m["league"], m["league"]), "event_name": m.get("event_title") or "",
        "event_start": ev.get("start_time"), "subject_type": stype, "subject_name": sname or "—", "subject_team": steam,
        "opponent": opp, "image_url": img,
        "image_source": "ESPN/MLB" if img or explanation.get("logos") or explanation.get("team_logo") else None,
        "market_ticker": m["ticker"], "event_ticker": m["event_ticker"], "series_ticker": m["series_ticker"],
        "market_title": m["title"], "market_type": m["market_type"], "line": m.get("floor_strike"), "side": e.side,
        "rules_text": m.get("rules_primary"), "close_time": m.get("close_time"),
        "kalshi_url": kalshi_event_url(m["series_ticker"], m["event_ticker"], m.get("event_title")),
        "price_ask": round(ask, 4), "price_bid": e.bid, "depth_at_ask": e.depth, "fee_per_contract": round(fee, 4),
        "implied_prob": round(ask, 4), "model_prob": round(p, 5), "model_prob_low": round(e.p_low, 5),
        "model_prob_high": round(e.p_high, 5), "ev_per_contract": round(p - ask - fee, 4), "light": e.light,
        "light_reasons": {"passed": e.passed, "failed": e.reasons}, "model_name": e.model_name,
        "model_version": e.model_version, "model_validated": e.validated, "summary": e.summary,
        "explanation": explanation, "sources": srcs, "analyzed_at": _now().isoformat(),
    }


def _verify_executable(e: Evaluation, th: dict, contracts: int = 100, min_ev: float | None = None) -> tuple[bool, dict | None, str]:
    """Antes de publicar: el contrato sigue abierto y el libro real mantiene el valor."""
    try:
        mk = kalshi.market(e.market["ticker"])
        if mk.get("status") not in ("active", "open"):
            return False, None, f"contrato no disponible (estado {mk.get('status')})"
        book = kalshi.orderbook(e.market["ticker"])
    except Exception as ex:
        return False, None, f"no se pudo verificar el libro: {ex}"
    q = kalshi.execution_quote(book, e.side, contracts, float(e.market.get("fee_multiplier") or 1))
    if not q["filled"]:
        return False, q, "sin contratos disponibles"
    ev = e.p_final - q["avg_price"] - q["fee"] / q["filled"]
    need = th["green_min_ev"] if min_ev is None else min_ev
    if ev < need:
        return False, q, f"con el precio real del libro el valor baja a {ev*100:+.1f}¢"
    return True, q, "ok"


BLOCKERS = (("valor esperado", "valor esperado insuficiente tras comisiones"), ("difiere", "el modelo sin validar discrepa mucho del mercado"),
            ("no validado contra", "modelo aún no validado contra el mercado"), ("liquidez", "poca liquidez en Kalshi"),
            ("spread", "diferencia compra-venta amplia"), ("duda", "jugadores en duda"), ("BAJA", "jugador de baja"),
            ("Minutos inestables", "minutos del jugador inestables"), ("Rol reducido", "rol reducido del jugador"),
            ("Cambio de rol", "cambio de rol reciente"), ("sin oferta", "sin precio de compra"))


def no_pick_report(pool: list[Evaluation], bundle: dict) -> dict:
    """Informe cuando no hay parley: qué se analizó, qué estuvo más cerca y qué lo impidió (solo datos del ciclo)."""
    from collections import Counter
    sports = Counter(e.market["league"] for e in pool)
    conf = Counter(e.confidence or "sin calcular" for e in pool)
    blockers = Counter()
    for e in pool:
        hit = {label for key, label in BLOCKERS for r in e.reasons if key in r}
        blockers.update(hit)
    near = sorted([e for e in pool if e.ev is not None and e.confidence != "insuficiente"], key=lambda e: -(e.ev or 0))[:5]
    return {
        "events_analyzed": len({e.market.get("matched_event_id") for e in pool}),
        "markets_evaluated": len(pool),
        "by_league": dict(sports), "by_confidence": dict(conf),
        "closest": [{"label": f"{e.market.get('subject_name') or e.market.get('event_title')} · {e.market['title']}",
                     "side": e.side, "prob": round(e.p_final, 3), "price": e.ask, "ev": round(e.ev, 4),
                     "light": e.light, "confidence": e.confidence, "blocked_by": e.reasons[:3]} for e in near],
        "blocking_factors": [{"factor": k, "markets": v} for k, v in blockers.most_common(6)],
        "missing_info": ["Alineaciones/titulares confirmados (la fuente gratuita no los publica antes del partido)",
                         "Validación fuera de muestra de los modelos que aún no la superan"],
        "next_evaluation": "El análisis se repite automáticamente cada ~15 minutos con datos y precios nuevos.",
    }


def _daily_row(target: str, message: str, n: int, report_: dict | None = None) -> None:
    rows = db.select("parlays", {"target_date": f"eq.{target}", "status": "eq.no_parlay"}, limit=1)
    vals = {"analyzed_at": _now().isoformat(), "updated_at": _now().isoformat(), "message": message, "candidates_count": n}
    if report_ is not None:
        vals["reasoning"] = {"no_pick_report": report_}
    if rows:
        db.update("parlays", {"id": f"eq.{rows[0]['id']}"}, vals)
    else:
        db.insert("parlays", [{"target_date": target, "status": "no_parlay", **vals}])


def run_parlay(evals: list[Evaluation], bundle: dict, now: datetime) -> str:
    cfg = config()
    rules, th = cfg["parlay_rules"], cfg["light_thresholds"]
    today_et = now.astimezone(ET).date()
    target = today_et.isoformat()
    if db.select("parlays", {"target_date": f"eq.{target}", "status": "eq.published"}, limit=1):
        return "parlay de hoy ya publicado"
    day_end = datetime.combine(today_et + timedelta(days=1), datetime.min.time(), ET).replace(hour=6)
    pool = [e for e in evals
            if now + timedelta(minutes=80) < datetime.fromisoformat(bundle["events"][e.market["matched_event_id"]]["start_time"].replace("Z", "+00:00")) < day_end]
    best, alternatives = parlay_sel.select(pool, rules)
    greens = sum(1 for e in pool if e.light == "green")
    tier = "green"
    if not best:
        # Parlay mínimo del día: del mismo análisis, patas VERDES o AMARILLAS con valor positivo (nunca ROJAS)
        best, alternatives = parlay_sel.select(pool, rules, lights=("green", "yellow"))
        tier = "minimum"
    if not best:
        yellows = sum(1 for e in pool if e.light == "yellow")
        if not pool:
            if db.select("parlays", {"target_date": f"eq.{target}", "status": "eq.no_parlay", "candidates_count": "gt.0"}, limit=1):
                return "sin partidos de hoy por empezar: se conserva el informe del día"
            _daily_row(target, "No quedan partidos de hoy por empezar con contratos en Kalshi. El análisis del día siguiente "
                               "empieza automáticamente.", 0)
            return "sin partidos por empezar"
        rep = no_pick_report(pool, bundle)
        top = rep["blocking_factors"][0]["factor"] if rep["blocking_factors"] else "falta de valor"
        _daily_row(target, f"{rep['events_analyzed']} partidos y {len(pool)} contratos de hoy analizados; {greens} VERDES y "
                           f"{yellows} AMARILLOS. No hay dos selecciones de confianza alta o media compatibles con valor "
                           f"conjunto positivo (motivo más frecuente: {top}). Abajo, las más cercanas y por qué no entraron. "
                           "No se publica nada que el análisis no respalde.", len(pool), rep)
        return f"sin parlay: {greens} verdes y {yellows} amarillos de {len(pool)}"
    starts = [datetime.fromisoformat(bundle["events"][x.market["matched_event_id"]]["start_time"].replace("Z", "+00:00")) for x in (best.a, best.b)]
    first = min(starts)
    hours_left = (first - now).total_seconds() / 3600
    if hours_left > rules["publish_hours_before"] + 0.3:
        _daily_row(target, f"Hay una combinación candidata. Se verificará y publicará unas {rules['publish_hours_before']} h antes "
                           f"del primer partido ({first.astimezone(ET):%H:%M} ET), con datos actualizados.", len(pool))
        return f"candidato en espera ({hours_left:.1f} h para el primer partido)"
    quotes = []
    for leg in (best.a, best.b):
        ok, q, why = _verify_executable(leg, th, min_ev=None if tier == "green" else th["yellow_min_ev"])
        if not ok:
            _daily_row(target, f"La mejor combinación no superó la verificación final: {why}. Se sigue analizando.", len(pool))
            return f"verificación fallida: {why}"
        quotes.append(q)
    decimal = 1 / (quotes[0]["avg_price"] * quotes[1]["avg_price"])
    reasoning = {
        "tier": tier,
        "why_combination": (f"Las dos patas cumplen todos los criterios VERDES y su combinación tiene un valor conjunto "
                            f"estimado de {best.joint_ev*100:+.1f}% con cuota ilustrativa {decimal:.2f} (objetivo {rules['target_decimal']})."
                            if tier == "green" else
                            f"Parlay mínimo del día: hoy no había dos selecciones VERDES compatibles, así que se eligió la mejor "
                            f"combinación del análisis con patas VERDES o AMARILLAS, cada una con valor esperado positivo tras "
                            f"comisiones (verificado con el libro real de Kalshi), y valor conjunto estimado de {best.joint_ev*100:+.1f}% "
                            f"con cuota ilustrativa {decimal:.2f}. Tiene más incertidumbre que un parlay VERDE."),
        "joint_explanation": best.note,
        "uncertainty": f"Probabilidad conjunta {best.joint*100:.0f}% (intervalo aprox. {best.joint_low*100:.0f}–{best.joint_high*100:.0f}%)",
        "alternatives": alternatives,
        "excluded_summary": {"evaluated": len(evals), "green": sum(e.light == "green" for e in evals),
                             "yellow": sum(e.light == "yellow" for e in evals), "red": sum(e.light == "red" for e in evals)},
    }
    [prow] = db.insert("parlays", [{
        "target_date": target, "status": "published", "combined_decimal": round(decimal, 4),
        "joint_prob": round(best.joint, 5), "joint_prob_low": round(best.joint_low, 5), "joint_prob_high": round(best.joint_high, 5),
        "joint_method": best.method, "correlation": None if best.correlation is None else round(best.correlation, 4),
        "correlation_note": best.note, "candidates_count": len(evals), "reasoning": reasoning,
    }], returning=True)
    db.insert("predictions", [_prediction_row(best.a, bundle, "parlay_leg", prow["id"], 0, quotes[0]),
                              _prediction_row(best.b, bundle, "parlay_leg", prow["id"], 1, quotes[1])])
    try:
        from ..push import send_all
        send_all("Parlay de hoy listo" if tier == "green" else "Parlay mínimo de hoy listo", f"{best.a.market['title']} + {best.b.market['title']} · cuota ilustrativa {decimal:.2f}")
    except Exception as ex:
        log.warning("Push no enviado: %s", ex)
    from .. import telegram
    telegram.send(telegram.parlay_text(best.a, best.b, decimal, tier, best.joint))
    return f"PARLAY PUBLICADO (cuota {decimal:.2f})"


NO_DRAW_LEAGUES = {"nba", "nfl", "nhl", "mlb", "ufc"}  # UFC: el empate existe pero es rarísimo (<1 %)


def outcome_key(e: Evaluation, bundle: dict) -> tuple:
    """Identifica el resultado real que se apuesta. En ligas sin empate, «NO gana A» = «SÍ gana B»:
    misma apuesta en dos contratos; se debe mostrar una sola vez."""
    m = e.market
    if m["market_type"] == "moneyline" and m["league"] in NO_DRAW_LEAGUES and m.get("matched_team_id"):
        ev = bundle["events"].get(m["matched_event_id"]) or {}
        home, away, t = ev.get("home_team_id"), ev.get("away_team_id"), m["matched_team_id"]
        if t in (home, away):
            return (m["event_ticker"], "gana", t if e.side == "yes" else (away if t == home else home))
    return (m["ticker"], e.side)


def dedupe_outcomes(evals: list[Evaluation], bundle: dict) -> list[Evaluation]:
    """Deja una sola selección por resultado (la de mayor valor esperado)."""
    best: dict[tuple, Evaluation] = {}
    for e in sorted(evals, key=lambda x: x.ev or 0, reverse=True):
        best.setdefault(outcome_key(e, bundle), e)
    return list(best.values())


def run_live(bundle: dict, th: dict, cals: dict, now: datetime) -> str:
    evals = analyze(bundle, now, th, cals, mode="live")
    keep = dedupe_outcomes([e for e in evals if e.light in ("green", "yellow") and e.ev is not None
                            and e.ev >= th["yellow_min_ev"]], bundle)
    recent = db.select("predictions", {"kind": "eq.live", "current_status": "eq.active", "result": "is.null",
                                       "select": "id,market_ticker,created_at"})
    active = {r["market_ticker"]: r for r in recent}
    keep_tickers = {e.market["ticker"] for e in keep}
    for t, r in active.items():  # oportunidades que ya no se confirman
        if t not in keep_tickers:
            db.update("predictions", {"id": f"eq.{r['id']}"}, {"current_status": "invalidated", "updated_at": now.isoformat()})
            db.insert("prediction_updates", [{"prediction_id": r["id"], "field": "current_status", "old_value": "active",
                                              "new_value": "invalidated", "reason": "La oportunidad en vivo dejó de cumplir los criterios"}])
    new = [_prediction_row(e, bundle, "live") for e in keep if e.market["ticker"] not in active]
    db.insert("predictions", new)
    # Lo que ve la app en «En vivo»: cuándo fue el último escaneo y qué se revisó (datos reales del ciclo)
    games = len({e.market.get("matched_event_id") for e in evals if e.market.get("matched_event_id")})
    report("live_scan", "Escáner de oportunidades en vivo", True,
           message=f"{len(evals)} contratos en juego analizados en {games} partidos · {len(keep)} con valor real")
    return f"{len(new)} nuevas en vivo, {len(keep)} vigentes"


def run_cycle() -> str:
    now = _now()
    cfg = config()
    th = cfg["light_thresholds"]
    bundle = load_bundle(now)
    if not bundle["markets"]:
        return "sin contratos vinculados con precio reciente"
    cals = load_calibrations()
    evals = analyze(bundle, now, th, cals, mode="pregame")
    run_id = str(uuid.uuid4())
    # Lista de Análisis: una foto cada ~30 min (cada 5 min llenaba los 500 MB del plan gratuito)
    last = db.select("candidates", {"select": "run_at", "order": "run_at.desc"}, limit=1)
    if not last or now - datetime.fromisoformat(last[0]["run_at"].replace("Z", "+00:00")) > timedelta(minutes=28):
        db.insert("candidates", _candidate_rows(run_id, evals, bundle["events"]))
    msg_p = run_parlay(evals, bundle, now)
    msg_l = run_live(bundle, th, cals, now)
    g = sum(e.light == "green" for e in evals)
    y = sum(e.light == "yellow" for e in evals)
    validated = sorted(k for k, v in cals.items() if v.get("validated"))
    return (f"{len(evals)} contratos analizados ({g} verdes, {y} amarillos) · {msg_p} · en vivo: {msg_l} · "
            f"modelos validados: {', '.join(validated) if validated else 'ninguno todavía'}")
