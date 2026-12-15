"""Orquestación de la recolección: Kalshi, calendarios, boxscores, lesiones y vinculación."""
from __future__ import annotations

import logging
import time
from collections import defaultdict
from datetime import date, datetime, timedelta, timezone

from . import db, espn, kalshi, matching, mlb
from .leagues import LEAGUES
from .settings import config
from .status import tracked

log = logging.getLogger(__name__)


def _now() -> datetime:
    return datetime.now(timezone.utc)


# ---------------------------------------------------------------- Kalshi
def collect_kalshi() -> list[dict]:
    rows: list[dict] = []
    with tracked("kalshi", "Kalshi (mercados y precios)") as info:
        rows, coverage = kalshi.collect_markets()
        db.upsert("kalshi_markets", rows, on_conflict="ticker")
        db.upsert("kalshi_series_coverage", coverage, on_conflict="series_ticker")
        # Historial de precios: una foto por hora (cada 15 min agotaría los 500 MB del plan gratuito)
        if _now().minute < 15:
            ts = _now().replace(minute=0, second=0, microsecond=0).isoformat()
            db.upsert("kalshi_price_history", [
                {"ticker": r["ticker"], "ts": ts, "yes_bid": r["yes_bid"], "yes_ask": r["yes_ask"],
                 "yes_ask_size": r["yes_ask_size"], "no_ask_size": r["no_ask_size"]} for r in rows], on_conflict="ticker,ts")
        supported = sum(1 for c in coverage if c["supported"])
        info["message"] = f"{len(rows)} mercados abiertos en {supported} series soportadas (de {len(coverage)} series deportivas)"
    return rows


# ---------------------------------------------------------------- calendarios y resultados
def collect_schedules(days_back: int = 1, days_fwd: int = 2) -> None:
    today = _now().date()
    days = [today + timedelta(days=d) for d in range(-days_back, days_fwd + 1)]
    for league, L in LEAGUES.items():
        src = "mlb_statsapi" if L["source"] == "mlb" else f"espn_{league}"
        label = "MLB Stats API" if L["source"] == "mlb" else f"ESPN · {L['label']}"
        with tracked(src, label) as info:
            n = 0
            for d in days:
                events, teams = (mlb.scoreboard(d) if L["source"] == "mlb" else espn.scoreboard(league, d))
                db.upsert("teams", teams, on_conflict="id")
                db.upsert("sport_events", events, on_conflict="id")
                n += len(events)
            info["message"] = f"{n} partidos entre {days[0]} y {days[-1]}" if n else "sin partidos en estas fechas (fuera de temporada o descanso)"


def load_boxscores(limit: int = 80, time_budget_s: int = 600) -> int:
    """Descarga boxscores de partidos terminados que aún no los tienen."""
    pending = db.select("sport_events", {"status": "eq.final", "boxscore_loaded": "eq.false", "order": "start_time.desc"}, limit=limit)
    t0, done = time.monotonic(), 0
    for ev in pending:
        if time.monotonic() - t0 > time_budget_s:
            break
        try:
            if ev["source"] == "mlb":
                ps, ts, pl = mlb.boxscore(ev)
            else:
                ps, ts, pl = espn.boxscore(ev["league"], ev)
            db.upsert("players", pl, on_conflict="id")
            db.upsert("player_game_stats", ps, on_conflict="event_id,player_id")
            db.upsert("team_game_stats", ts, on_conflict="event_id,team_id")
            db.update("sport_events", {"id": f"eq.{ev['id']}"}, {"boxscore_loaded": True})
            done += 1
        except Exception as e:
            log.warning("Boxscore %s falló: %s", ev["id"], e)
    return done


def collect_injuries() -> None:
    for league, L in LEAGUES.items():
        if not L["injuries"]:
            continue
        with tracked(f"injuries_{league}", f"Lesiones · {L['label']} (ESPN)") as info:
            rows = espn.injuries(league)
            # Foto actual: se reemplaza la de la liga completa
            db.delete("injuries_current", {"league": f"eq.{league}"})
            db.upsert("injuries_current", rows, on_conflict="league,player_name")
            info["message"] = f"{len(rows)} jugadores en el informe"


def collect_fighter_profiles(budget_s: float = 60, max_n: int = 400) -> int:
    """Edad (fecha de nacimiento) y alcance de los peleadores UFC, guardados en settings.
    Primero los de peleas próximas; con el tiempo sobrante, los del historial (para la validación)."""
    from .engine.runner import PROFILES_KEY, load_profiles
    if "ufc" not in LEAGUES:
        return 0
    with tracked("espn_ufc_profiles", "ESPN · perfiles de peleadores UFC") as info:
        prof = load_profiles()
        soon = db.select("sport_events", {"league": "eq.ufc", "status": "eq.scheduled",
                                          "start_time": f"gte.{(_now() - timedelta(hours=6)).isoformat()}",
                                          "select": "home_team_id,away_team_id"})
        upcoming = [t for e in soon for t in (e["home_team_id"], e["away_team_id"]) if t]
        rest = [t["id"] for t in db.select("teams", {"league": "eq.ufc", "select": "id"})]
        t0, added = time.monotonic(), 0
        for fid in dict.fromkeys(upcoming + rest):  # sin duplicados, conservando el orden
            aid = fid.rsplit(":", 1)[-1]
            if aid in prof:
                continue
            if added >= max_n or time.monotonic() - t0 > budget_s:
                break
            p = espn.fighter_profile(aid)
            if p is not None:
                prof[aid] = p
                added += 1
        if added:
            db.upsert("settings", [{"key": PROFILES_KEY, "value": prof, "updated_at": _now().isoformat()}], on_conflict="key")
        info["message"] = f"{len(prof)} perfiles guardados ({added} nuevos)"
    return added


# ---------------------------------------------------------------- vinculación
def link_markets(markets: list[dict]) -> dict:
    """Rellena matched_event_id / team / player en kalshi_markets."""
    if not markets:
        return {"linked": 0, "total": 0}
    leagues = {m["league"] for m in markets}
    lo = (_now() - timedelta(days=2)).isoformat()
    hi = (_now() + timedelta(days=4)).isoformat()
    events = db.select("sport_events", {"league": f"in.({','.join(leagues)})", "start_time": f"gte.{lo}",
                                        "and": f'(start_time.lte."{hi}")'})  # comillas: la fecha lleva ":" y "."
    teams = {t["id"]: t for t in db.select("teams", {"league": f"in.({','.join(leagues)})"})}
    ev_by_league = defaultdict(list)
    for e in events:
        ev_by_league[e["league"]].append(e)
    ev_by_id = {e["id"]: e for e in events}
    # Jugadores vistos en los últimos 60 días por equipo (plantilla reciente)
    need_players = {m["league"] for m in markets if m["market_type"].startswith(("player_", "pitcher_", "batter_"))}
    players_by_team = defaultdict(list)
    if need_players:
        since = (_now() - timedelta(days=60)).isoformat()
        recent = db.select("player_game_stats", {"league": f"in.({','.join(need_players)})", "game_time": f"gte.{since}",
                                                 "select": "player_id,team_id"})
        latest_team = {}
        for r in recent:
            latest_team[r["player_id"]] = r["team_id"]
        if latest_team:
            names = {p["id"]: p for p in db.select("players", {"league": f"in.({','.join(need_players)})", "select": "id,name"})}
            for pid, tid in latest_team.items():
                if pid in names:
                    players_by_team[tid].append(names[pid])
    updates, linked = [], 0
    for m in markets:
        ev_id, note = matching.match_event(m, ev_by_league.get(m["league"], []), teams)
        row = {"ticker": m["ticker"], "matched_event_id": ev_id, "matched_team_id": None, "matched_player_id": None, "match_note": note}
        if ev_id:
            ev = ev_by_id[ev_id]
            if m["market_type"] in ("moneyline", "spread"):
                row["matched_team_id"] = matching.match_team(m, ev, teams)
                if not row["matched_team_id"] and norm_tie(m):
                    row["match_note"] += " · empate"
            elif m["market_type"].startswith(("player_", "pitcher_", "batter_")):
                pid, pnote = matching.match_player(m, ev, players_by_team)
                row["matched_player_id"], row["match_note"] = pid, f"{note} · {pnote}"
            linked += 1
        updates.append(row)
    # upsert parcial: solo las columnas de vinculación (PostgREST requiere el resto existente -> merge)
    full = {m["ticker"]: m for m in markets}
    db.upsert("kalshi_markets", [{**full[u["ticker"]], **u} for u in updates], on_conflict="ticker")
    return {"linked": linked, "total": len(markets)}


def norm_tie(m: dict) -> bool:
    return matching.norm(m.get("subject_name")) in ("tie", "draw")


def maintenance() -> None:
    """Limpieza (cada hora) para respetar el límite de 500 MB del plan gratuito. Nunca toca pronósticos ni parlays."""
    for table, col, keep in (("candidates", "run_at", timedelta(days=2)), ("kalshi_price_history", "ts", timedelta(days=7))):
        try:
            db.delete(table, {col: f"lt.{(_now() - keep).isoformat()}"})
        except Exception as e:
            log.warning("limpieza de %s: %s", table, e)
    try:
        db.rpc("prune_old_data")
    except Exception as e:
        log.warning("prune_old_data: %s", e)


def sync_settings() -> None:
    cfg = config()
    db.upsert("settings", [{"key": "light_thresholds", "value": cfg["light_thresholds"], "updated_at": _now().isoformat()},
                           {"key": "parlay_rules", "value": cfg["parlay_rules"], "updated_at": _now().isoformat()}],
              on_conflict="key")
