"""Punto de entrada de las tareas programadas.

  python -m parley.cli cycle       # cada ~5 min (GitHub Actions, se encadena solo)
  python -m parley.cli backfill    # carga histórica incremental (diaria, con límite de tiempo)
  python -m parley.cli push-test   # envía una notificación de prueba
  python -m parley.cli check       # comprueba las fuentes sin tocar la base de datos
  python -m parley.cli stats-cesta # vigila las cestas del parlay de Stats IA durante --budget segundos
  python -m parley.cli doctor      # comprueba el despliegue real: Supabase, seguridad y claves
"""
from __future__ import annotations

import argparse
import logging
import sys
import time
from datetime import datetime, timedelta, timezone

from . import collect, db, espn, kalshi, mlb, settle, stats_cesta
from .leagues import LEAGUES
from .settings import config
from .status import report, tracked

log = logging.getLogger("parley")


def run_engine() -> None:
    """Motor estadístico (ETAPA 4). Mientras no exista, se informa en la app y NO se publican selecciones."""
    try:
        from . import engine  # noqa: F401
    except ModuleNotFoundError:
        report("engine", "Motor estadístico", False, error="Pendiente (ETAPA 4): todavía no se generan selecciones.")
        return
    with tracked("engine", "Motor estadístico") as info:
        info["message"] = engine.run()


def cycle() -> None:
    t0 = time.monotonic()
    collect.sync_settings()
    markets = collect.collect_kalshi()
    collect.collect_schedules(days_back=1, days_fwd=2)
    collect.collect_fighter_profiles(budget_s=60)
    with tracked("boxscores", "Resultados y estadísticas por partido") as info:
        info["message"] = f"{collect.load_boxscores(limit=60, time_budget_s=300)} boxscores nuevos"
    now = datetime.now(timezone.utc)
    if now.minute < 15 or not markets:  # lesiones: una vez por hora es suficiente
        collect.collect_injuries()
    with tracked("linking", "Vinculación contratos ↔ partidos") as info:
        r = collect.link_markets(markets)
        info["message"] = f"{r['linked']} de {r['total']} contratos vinculados a un partido"
    with tracked("settlement", "Liquidación de resultados") as info:
        moved = settle.monitor_prices()
        settled = settle.settle_predictions()
        info["message"] = f"{settled} liquidadas, {moved} con cambio de precio"
    run_engine()
    if now.minute < 15:  # limpieza cada hora: antes solo a las 8:00 y a veces no tocaba ese día
        collect.maintenance()
    log.info("Ciclo completado en %.0f s", time.monotonic() - t0)


def backfill(budget_s: int = 1500) -> None:
    """Recorre días hacia atrás por liga y descarga calendarios + boxscores, guardando el progreso."""
    t0 = time.monotonic()
    cfg = config()
    rows = db.select("settings", {"key": "eq.backfill_state"})
    state = rows[0]["value"] if rows else {}
    oldest = (datetime.now(timezone.utc) - timedelta(days=cfg["backfill_days"])).date()
    # Primero las ligas por año (UFC): son pocas llamadas y no deben quedarse sin tiempo
    for league, L in sorted(LEAGUES.items(), key=lambda kv: not kv[1].get("by_year")):
        if L.get("by_year"):  # UFC: un año completo por llamada, desde history_since hasta hoy
            done_years = set(state.get(f"{league}_years") or [])
            this_year = datetime.now(timezone.utc).year
            for year in range(this_year, int(L["history_since"][:4]) - 1, -1):
                if (year in done_years and year < this_year) or time.monotonic() - t0 > budget_s * 0.5:
                    continue
                try:
                    events, teams = espn.mma_scoreboard(league, str(year))
                    db.upsert("teams", teams, on_conflict="id")
                    db.upsert("sport_events", events, on_conflict="id")
                    done_years.add(year)
                except Exception as e:
                    log.warning("backfill %s %s: %s", league, year, e)
            state[f"{league}_years"] = sorted(done_years)
            db.upsert("settings", [{"key": "backfill_state", "value": state}], on_conflict="key")
            collect.collect_fighter_profiles(budget_s=max(60, budget_s * 0.25))
            continue
        cursor = datetime.fromisoformat(state.get(league)).date() if state.get(league) else datetime.now(timezone.utc).date() - timedelta(days=2)
        while cursor > oldest and time.monotonic() - t0 < budget_s * 0.5:
            try:
                events, teams = mlb.scoreboard(cursor) if L["source"] == "mlb" else espn.scoreboard(league, cursor)
                db.upsert("teams", teams, on_conflict="id")
                db.upsert("sport_events", events, on_conflict="id")
            except Exception as e:
                log.warning("backfill %s %s: %s", league, cursor, e)
                break
            cursor -= timedelta(days=1)
            state[league] = cursor.isoformat()
        db.upsert("settings", [{"key": "backfill_state", "value": state}], on_conflict="key")
    remaining = max(60, int(budget_s - (time.monotonic() - t0)))
    n = collect.load_boxscores(limit=2000, time_budget_s=remaining)
    report("backfill", "Carga histórica", True,
           message=f"{n} boxscores descargados; progreso: " + ", ".join(f"{k}→{v}" for k, v in sorted(state.items())))


def validate(days: int = 75, budget_s: int = 1500) -> None:
    """Validación semanal contra precios históricos de Kalshi; guarda resultados en model_metrics."""
    from .engine import validation as V
    from .engine.analyze import PLAYER_MODEL_VERSION, TEAM_MODEL_VERSION
    t0 = time.monotonic()
    since = (datetime.now(timezone.utc) - timedelta(days=days + 420)).isoformat()
    done = []
    groups = V.series_by_league_type()
    cache_games, cache_players = {}, {}
    for (league, mt), series in sorted(groups.items()):
        if time.monotonic() - t0 > budget_s:
            break
        mma = LEAGUES.get(league, {}).get("sport") == "mma"
        if league not in cache_games:
            lsince = f"{LEAGUES[league]['history_since']}T00:00:00+00:00" if LEAGUES.get(league, {}).get("history_since") else since
            cache_games[league] = db.select("sport_events", {"league": f"eq.{league}", "status": "eq.final", "start_time": f"gte.{lsince}"})
        games = cache_games[league]
        if len(games) < 80:
            continue
        teams = {t["id"]: t for t in db.select("teams", {"league": f"eq.{league}"})}
        try:
            if mt.startswith(("player_", "pitcher_", "batter_")):
                if league not in cache_players:
                    rows = db.select("player_game_stats", {"league": f"eq.{league}", "game_time": f"gte.{since}"})
                    players = {p["id"]: p for p in db.select("players", {"league": f"eq.{league}", "select": "id,name"})}
                    cache_players[league] = (sorted(rows, key=lambda r: r["game_time"]), players)
                rows, players = cache_players[league]
                cases = []
                for st, scfg in series.items():
                    cases += V.collect_player_cases(league, st, scfg, games, teams, rows, players, days, max_cases=250)
                name, ver = f"player_{list(series.values())[0]['stat_key']}_{league}", PLAYER_MODEL_VERSION
            else:
                if mma:  # ~10 peleas por semana: hace falta un año de mercados liquidados para tener muestra
                    from .engine.fight_model import VERSION as FIGHT_VERSION
                    from .engine.runner import load_profiles
                    cases = V.collect_team_cases(league, series, games, teams, max(days, 365), max_cases=400,
                                                 profiles=load_profiles())
                    name, ver = f"fight_{league}", FIGHT_VERSION
                else:
                    cases = V.collect_team_cases(league, series, games, teams, days, max_cases=250)
                    name, ver = f"team_{league}", TEAM_MODEL_VERSION
        except Exception as e:
            log.warning("Validación %s %s falló: %s", league, mt, e)
            continue
        res = V.evaluate_cases(cases, config()["light_thresholds"]["green_min_ev"])
        if res.get("n", 0) >= 30:
            db.insert("model_metrics", [V.metrics_row(league, mt, name, ver, res)])
        done.append(f"{league}:{mt} n={res.get('n', 0)} {'VALIDADO' if res.get('validated') else 'no validado'}")
    report("validation", "Validación de modelos vs Kalshi", True, message=" · ".join(done) or "sin datos suficientes todavía")


def doctor() -> None:
    """Comprueba el despliegue real (Supabase, seguridad, claves). Sale con código 1 si algo falla."""
    from .doctor import run
    r = run()
    from . import telegram
    if telegram.configured():
        ok = telegram.send("Parlay IA · prueba: los avisos por Telegram funcionan.")
        r.lines.append(("OK " if ok else "FALLO ") + "Telegram: " + ("mensaje de prueba enviado" if ok else
                       "no se pudo enviar (revisa el token, el chat ID y que escribiste /start al bot)"))
        r.failed += 0 if ok else 1
    else:
        r.lines.append("-- Telegram: sin configurar (opcional)")
    print("Diagnóstico del despliegue\n" + "\n".join(r.lines))
    print(f"\n{'TODO CORRECTO' if not r.failed else f'{r.failed} problema(s) que corregir'}")
    report("doctor", "Diagnóstico del despliegue", r.failed == 0,
           message="todas las comprobaciones correctas" if not r.failed else None,
           error=f"{r.failed} comprobación(es) fallida(s); ver el registro de la acción 'Diagnóstico'" if r.failed else None)
    sys.exit(1 if r.failed else 0)


def push_test() -> None:
    from .push import send_all
    # Abre la DEMO (?fixture=1: datos ficticios con franja roja); no escribe nada falso en la base de datos.
    print(send_all("Parlay IA · prueba", "Toca para ver la demo de la caja de regalo (datos ficticios).",
                   url="./?fixture=1#/parlay", tag=f"test-{int(time.time())}"))  # etiqueta única: iOS no la oculta


def check() -> None:
    """Prueba de humo sin base de datos ni secretos: verifica que las fuentes responden y se interpretan."""
    ok = True
    try:
        rows, cov = kalshi.collect_markets(horizon_hours=72)
        print(f"Kalshi: {len(rows)} mercados soportados abiertos, {len(cov)} series deportivas")
        by = {}
        for r in rows:
            by[(r["league"], r["market_type"])] = by.get((r["league"], r["market_type"]), 0) + 1
        for k, v in sorted(by.items()):
            print(f"   {k[0]:<10} {k[1]:<20} {v}")
        if rows:
            r = next((x for x in rows if x["yes_ask"]), rows[0])
            book = kalshi.orderbook(r["ticker"])
            q = kalshi.execution_quote(book, "yes", 100, r["fee_multiplier"])
            print(f"   Libro {r['ticker']}: 100 contratos SÍ -> {q}")
    except Exception as e:
        ok = False
        print("Kalshi FALLÓ:", e)
    today = datetime.now(timezone.utc).date()
    for league, L in LEAGUES.items():
        try:
            ev, tm = mlb.scoreboard(today) if L["source"] == "mlb" else espn.scoreboard(league, today)
            print(f"{L['label']}: {len(ev)} partidos hoy, {len(tm)} equipos")
        except Exception as e:
            ok = False
            print(f"{L['label']} FALLÓ: {e}")
    try:
        inj = espn.injuries("nba")
        print(f"Lesiones NBA: {len(inj)} jugadores")
    except Exception as e:
        ok = False
        print("Lesiones NBA FALLÓ:", e)
    sys.exit(0 if ok else 1)


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    p = argparse.ArgumentParser(prog="parley")
    p.add_argument("task", choices=["cycle", "backfill", "validate", "push-test", "check", "doctor", "stats-cesta"])
    p.add_argument("--budget", type=int, default=1500, help="segundos máximos para backfill/validate")
    a = p.parse_args()
    {"cycle": cycle, "backfill": lambda: backfill(a.budget), "validate": lambda: validate(budget_s=a.budget),
     "push-test": push_test, "check": check, "doctor": doctor,
     "stats-cesta": lambda: stats_cesta.watch(a.budget / 60)}[a.task]()


if __name__ == "__main__":
    main()
