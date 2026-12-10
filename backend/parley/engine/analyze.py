"""Análisis de todos los contratos vinculados: modelo -> probabilidad -> valoración -> explicación.

Funciones puras: reciben los datos ya cargados (de Supabase en producción o en memoria en el backtest).
"""
from __future__ import annotations

import hashlib
import logging
from collections import defaultdict
from datetime import datetime

import numpy as np

from . import player_model as pm
from . import team_model as tm
from .common import parse_ts, rng
from .valuation import TEAM_TYPES, Evaluation, evaluate, injury_flags, team_indicator

log = logging.getLogger(__name__)
N_SIMS = 20000
TEAM_MODEL_VERSION = "1.1"   # 1.1: Dixon-Coles en fútbol
PLAYER_MODEL_VERSION = "1.0"
LIVE_MODEL_VERSION = "1.0-live"


def seed_of(key: str) -> int:
    return int(hashlib.sha1(key.encode()).hexdigest()[:8], 16)


def remaining_fraction(league: str, ev: dict) -> float | None:
    """Fracción de partido restante a partir del periodo y el reloj de ESPN."""
    extra = ev.get("extra") or {}
    period, clock = extra.get("period"), extra.get("clock")
    if not period:
        return None
    p = tm.params_for(league)
    total = p["periods"] * p["period_len"]
    try:
        if league in tm.SOCCER:
            minute = float(str(clock).split("'")[0].split("+")[0])
            return max(0.0, (90 - minute) / 90)
        mm, _, ss = str(clock).partition(":")
        left_in_period = float(mm) + (float(ss) / 60 if ss else 0)
        if league == "mlb":
            return None
        if period > p["periods"]:
            return 0.02
        played = (period - 1) * p["period_len"] + (p["period_len"] - left_in_period)
        return max(0.0, min(1.0, 1 - played / total))
    except (ValueError, TypeError):
        return None


def team_form(games: list[dict], team_id: str, as_of: datetime, m: dict) -> tuple[dict, dict]:
    """Historial real del equipo frente al tipo de contrato (últimos 5/10/15, local/visitante, vs rival)."""
    past = sorted([g for g in games if g.get("status") == "final" and parse_ts(g["start_time"]) < as_of
                   and team_id in (g["home_team_id"], g["away_team_id"]) and g.get("home_score") is not None],
                  key=lambda g: g["start_time"])
    mt, line = m["market_type"], m.get("floor_strike")

    def value(g):
        own = g["home_score"] if g["home_team_id"] == team_id else g["away_score"]
        opp = g["away_score"] if g["home_team_id"] == team_id else g["home_score"]
        if mt == "total":
            return own + opp
        return own - opp

    def hit(v):
        if mt == "moneyline":
            return v > 0
        return line is not None and v > line

    vals = [value(g) for g in past]

    def block(k):
        sub = vals[-k:]
        return {"avg": round(float(np.mean(sub)), 1) if sub else None, "hits": int(sum(hit(v) for v in sub)), "n": len(sub)}

    label = {"total": "Puntos totales del partido", "moneyline": "Margen final (victoria si > 0)", "spread": "Margen final"}.get(mt, "Margen")
    form = {"stat_label": label, "line": line if mt != "moneyline" else 0,
            "last5": {**block(5), "values": [float(v) for v in vals[-5:]]}, "last10": block(10), "last15": block(15)}
    splits = {}
    for key, home in (("home", True), ("away", False)):
        sub = [value(g) for g in past if (g["home_team_id"] == team_id) is home]
        if sub:
            splits[key] = {"avg": round(float(np.mean(sub)), 1), "hits": int(sum(hit(v) for v in sub)), "n": len(sub)}
    return form, splits


def analyze(bundle: dict, as_of: datetime, th: dict, calibrations: dict, mode: str = "pregame") -> list[Evaluation]:
    """bundle: markets, events{id:ev}, teams{id:t}, games{league:[...]}, players{id:p}, player_rows[...], injuries[...]"""
    as_of = parse_ts(as_of)
    out: list[Evaluation] = []
    models: dict[str, tm.TeamModel | None] = {}
    sims: dict[str, tuple] = {}
    opp_tables: dict[tuple, dict] = {}
    dispersions: dict[tuple, float] = {}
    projections: dict[tuple, pm.PlayerProjection | None] = {}
    rows_by_player = defaultdict(list)
    for r in bundle.get("player_rows", []):
        rows_by_player[r["player_id"]].append(r)
    rows_by_league = defaultdict(list)
    for r in bundle.get("player_rows", []):
        rows_by_league[r["league"]].append(r)
    # Jugadores clave por equipo (más minutos/participación reciente) para detectar ausencias relevantes
    key_players: dict[str, dict[str, str]] = defaultdict(dict)
    usage = defaultdict(lambda: defaultdict(float))
    for r in bundle.get("player_rows", []):
        if (as_of - parse_ts(r["game_time"])).days <= 30:
            usage[r["team_id"]][r["player_id"]] += float(r.get("minutes") or 1)
    for team, u in usage.items():
        for pid, _ in sorted(u.items(), key=lambda x: -x[1])[:4]:
            key_players[team][pid] = bundle.get("players", {}).get(pid, {}).get("name", pid)

    ladders = defaultdict(list)
    for m in bundle["markets"]:
        if m.get("matched_player_id") and m.get("stat_key"):
            ladders[(m["matched_player_id"], m["stat_key"])].append(m)

    for m in bundle["markets"]:
        ev_id = m.get("matched_event_id")
        ev = bundle["events"].get(ev_id) if ev_id else None
        if not ev:
            continue
        league = m["league"]
        start = parse_ts(ev["start_time"])
        live = ev.get("status") == "in_progress"
        if mode == "pregame" and (live or start <= as_of or ev.get("status") != "scheduled"):
            continue
        if mode == "live" and not live:
            continue
        cal_key = f"{league}:{m['market_type']}" + (":live" if mode == "live" else "")
        cal = calibrations.get(cal_key)
        validated = bool(cal and cal.get("validated"))
        home, away = ev["home_team_id"], ev["away_team_id"]
        try:
            if m["market_type"] in TEAM_TYPES:
                if league not in models:
                    models[league] = tm.fit(league, bundle["games"].get(league, []), as_of, profiles=bundle.get("profiles"))
                model = models[league]
                if not model or not model.has_data(home, away):
                    continue
                if model.kind == "fight":
                    if mode == "live" or m["market_type"] != "moneyline":
                        continue  # en vivo y otros mercados de MMA: sin modelo todavía
                    if ev_id not in sims:
                        p_home, feats = model.prob(home, away, start)
                        w = rng(seed_of(ev_id + mode)).random(N_SIMS) < p_home
                        sims[ev_id] = (w.astype(float), (~w).astype(float), p_home, feats)
                    hs, as_, p_home, feats = sims[ev_id]
                    ind = team_indicator(m, home, hs, as_)
                    if ind is None:
                        continue
                    e = evaluate(m, float(ind.mean()), N_SIMS, th, validated, cal, [], [], ind)
                    e.sim_key = ev_id
                    e.model_name = f"fight_{league}"
                    from .fight_model import VERSION as FIGHT_VERSION
                    e.model_version = FIGHT_VERSION
                    _explain_fight(e, m, ev, model, bundle, as_of, feats)
                    e.explanation["confidence"] = {"level": e.confidence, "reasons": e.confidence_reasons}
                    out.append(e)
                    continue
                remaining, current = 1.0, (0, 0)
                if mode == "live":
                    remaining = remaining_fraction(league, ev)
                    if remaining is None or remaining <= 0.03:
                        continue
                    current = (int(ev.get("home_score") or 0), int(ev.get("away_score") or 0))
                if ev_id not in sims:
                    sims[ev_id] = model.simulate(home, away, N_SIMS, rng(seed_of(ev_id + mode)), bool(ev.get("neutral_site")),
                                                 remaining, current)
                hs, as_ = sims[ev_id]
                ind = team_indicator(m, home, hs, as_)
                if ind is None:
                    continue
                key_ids = {**key_players.get(home, {}), **key_players.get(away, {})}
                issues, pending, shown = injury_flags(bundle.get("injuries", []), {home, away}, None, None, key_ids)
                e = evaluate(m, float(ind.mean()), N_SIMS, th, validated, cal, issues, pending, ind)
                e.sim_key = ev_id
                e.model_name = f"team_{model.kind}_{league}" + ("_live" if mode == "live" else "")
                e.model_version = LIVE_MODEL_VERSION if mode == "live" else TEAM_MODEL_VERSION
                _explain_team(e, m, ev, model, bundle, as_of, shown, remaining, current)
            elif m.get("matched_player_id") and m.get("stat_key") and mode == "pregame":
                pid, stat = m["matched_player_id"], m["stat_key"]
                team_id = (rows_by_player.get(pid) or [{}])[-1].get("team_id")
                opp_id = away if team_id == home else home if team_id == away else None
                tkey = (league, stat)
                if tkey not in opp_tables:
                    opp_tables[tkey] = pm.opponent_table(rows_by_league[league], stat, as_of)
                    dispersions[tkey] = pm.league_dispersion(rows_by_league[league], stat, league in pm.PER_MINUTE_LEAGUES)
                pkey = (pid, stat)
                if pkey not in projections:
                    projections[pkey] = pm.project(league, pid, stat, rows_by_player.get(pid, []), opp_tables[tkey], opp_id,
                                                   as_of, rng(seed_of(f"{pid}:{stat}")), N_SIMS, dispersions[tkey],
                                                   line=m.get("floor_strike"), is_home=(team_id == home))
                proj = projections[pkey]
                if proj is None or m.get("floor_strike") is None:
                    continue
                line = float(m["floor_strike"])
                yes = proj.samples >= line if m.get("strike_type") == "greater_or_equal" else proj.samples > line
                key_ids = {k: v for k, v in key_players.get(team_id, {}).items() if k != pid}
                issues, pending, shown = injury_flags(bundle.get("injuries", []), {team_id} if team_id else set(), pid,
                                                      m.get("subject_name"), key_ids)
                if any("en duda" in x for x in pending if "importante" in x):
                    pending.append("su rol puede cambiar si faltan compañeros importantes")
                e = evaluate(m, float(yes.mean()), N_SIMS, th, validated, cal, issues + proj.issues, pending, yes)
                e.sim_key = f"player:{pid}:{ev_id}"
                e.model_name = f"player_{stat}_{league}"
                e.model_version = PLAYER_MODEL_VERSION
                _explain_player(e, m, ev, proj, ladders[pkey], bundle, shown, th, validated, cal)
            else:
                continue
        except Exception as ex:  # un contrato problemático no debe parar el análisis
            log.warning("Análisis de %s falló: %s", m.get("ticker"), ex)
            continue
        e.explanation["confidence"] = {"level": e.confidence, "reasons": e.confidence_reasons}
        out.append(e)
    return out


# ---------------------------------------------------------------- explicaciones (solo datos reales)
def _side_txt(e: Evaluation) -> str:
    return "SÍ" if e.side == "yes" else "NO"


def _common_factors(e: Evaluation) -> tuple[list[str], list[str]]:
    fav = [f"Probabilidad del modelo {e.p_final*100:.0f}% frente a un precio de {e.ask*100:.0f}¢ (lado {_side_txt(e)})"] if e.ask else []
    against = list(e.reasons)
    return fav, against


def _explain_team(e, m, ev, model, bundle, as_of, injuries_shown, remaining, current):
    teams = bundle["teams"]
    home, away = ev["home_team_id"], ev["away_team_id"]
    hn = (teams.get(home) or {}).get("display_name") or home
    an = (teams.get(away) or {}).get("display_name") or away
    subj_team = m.get("matched_team_id") or home
    form, splits = team_form(bundle["games"].get(m["league"], []), subj_team, as_of, m)
    h2h = [g for g in bundle["games"].get(m["league"], []) if g.get("status") == "final" and parse_ts(g["start_time"]) < as_of
           and {g["home_team_id"], g["away_team_id"]} == {home, away}]
    if h2h:
        wins = sum(1 for g in h2h if (g["home_score"] > g["away_score"]) == (g["home_team_id"] == subj_team))
        splits["vs_opponent"] = {"avg": None, "hits": wins, "n": len(h2h)}
    eh, ea = model.expected(home, away, bool(ev.get("neutral_site")))
    rt = model.rating_table()
    unit = "puntos" if model.kind == "normal" else ("carreras" if m["league"] == "mlb" else "goles")
    ctx = [{"label": f"Marcador esperado ({unit})", "value": f"{hn} {eh:.1f} – {ea:.1f} {an}"},
           {"label": f"Rating ofensivo / defensivo {hn}", "value": f"{rt[home]['off']:+.2f} / {rt[home]['def']:+.2f}"},
           {"label": f"Rating ofensivo / defensivo {an}", "value": f"{rt[away]['off']:+.2f} / {rt[away]['def']:+.2f}"},
           {"label": "Ventaja de local estimada", "value": f"{model.home:+.2f}" + (" (campo neutral)" if ev.get("neutral_site") else "")},
           {"label": "Partidos usados en el ajuste", "value": str(model.n_games)}]
    if getattr(model, "rho", 0):
        ctx.append({"label": "Dependencia de marcadores bajos (Dixon-Coles ρ)", "value": f"{model.rho:+.3f}"})
    if remaining < 1:
        ctx.insert(0, {"label": "En vivo", "value": f"{current[0]}–{current[1]}, queda ~{remaining*100:.0f}% del partido"})
    fav, against = _common_factors(e)
    if form["last10"]["n"]:
        f10 = form["last10"]
        txt = f"Últimos {f10['n']} partidos de {(teams.get(subj_team) or {}).get('display_name', '')}: cumple {f10['hits']}/{f10['n']}"
        (fav if (f10["hits"] / f10["n"] >= 0.5) == (e.side == "yes") else against).append(txt)
    e.explanation = {
        "form": form, "splits": splits, "team_context": ctx, "injuries": injuries_shown,
        "lineup": {"status": "unknown", "note": "Alineaciones no confirmadas por la fuente gratuita; se usan los informes de lesiones."},
        "model": {"description": (f"Ratings ofensivos/defensivos con decaimiento temporal ({model.kind}); "
                                  f"{20000:,} simulaciones del partido completo".replace(",", ".")), "simulations": 20000},
        "factors_for": fav, "factors_against": against,
        "confirmed": [f"Contrato vigente en Kalshi: {m['ticker']}"] + [f"{i['player']}: {i['status']}" for i in injuries_shown if i["certainty"] == "confirmed"],
        "pending": [x for x in e.reasons if "duda" in x] or [],
        "uncertainty": f"Intervalo aproximado 90%: {e.p_low*100:.0f}–{e.p_high*100:.0f}%",
        "p_model_raw": round(e.p_model_raw, 4),
    }
    e.summary = (f"{_side_txt(e)} · el modelo estima {e.p_final*100:.0f}% y Kalshi vende a {e.ask*100:.0f}¢. "
                 f"Marcador esperado {hn} {eh:.1f}–{ea:.1f} {an}.") if e.ask else "Sin precio disponible."


def _explain_fight(e, m, ev, model, bundle, as_of, feats):
    """Explicación de una pelea con datos reales: Elo, edad, alcance, racha, experiencia e inactividad."""
    from .fight_model import TEST_METRICS
    teams = bundle["teams"]
    home, away = ev["home_team_id"], ev["away_team_id"]
    name = lambda t: (teams.get(t) or {}).get("display_name") or t
    subj = m.get("matched_team_id") or home
    opp = away if subj == home else home
    i_s, i_o = (0, 1) if subj == home else (1, 0)
    extra = ev.get("extra") or {}
    records = extra.get("records") or {}
    form, splits = team_form(bundle["games"].get(m["league"], []), subj, as_of, m)
    form["stat_label"] = "Peleas UFC (+1 victoria, −1 derrota)"
    ages, reaches, lay = feats["_age"], feats["_reach"], feats["_layoff_days"]
    fmt_age = lambda v: f"{v:.0f} años" if v else "s/d"
    fmt_reach = lambda v: f'{v:.1f}"' if v else "s/d"
    ws, ls = model.record(subj)
    wo, lo = model.record(opp)
    ctx = [{"label": "Pelea", "value": f"{name(home)} vs {name(away)}" + (f" · {extra['weight_class']}" if extra.get("weight_class") else "")
            + (f" · {extra['rounds']} asaltos" if extra.get("rounds") else "")},
           {"label": "Récord profesional (ESPN)", "value": f"{name(subj)} {records.get(subj) or 's/d'} · {name(opp)} {records.get(opp) or 's/d'}"},
           {"label": "UFC desde 2016 (en nuestros datos)", "value": f"{name(subj)} {ws}-{ls} · {name(opp)} {wo}-{lo}"},
           {"label": "Rating Elo", "value": f"{name(subj)} {model.rating[subj]:.0f} · {name(opp)} {model.rating[opp]:.0f}"},
           {"label": "Edad el día de la pelea", "value": f"{name(subj)} {fmt_age(ages[i_s])} · {name(opp)} {fmt_age(ages[i_o])}"},
           {"label": "Alcance", "value": f"{name(subj)} {fmt_reach(reaches[i_s])} · {name(opp)} {fmt_reach(reaches[i_o])}"},
           {"label": "Días desde su última pelea", "value": f"{name(subj)} {lay[i_s]} · {name(opp)} {lay[i_o]}"},
           {"label": "Peleas usadas en el modelo", "value": str(model.n_games)}]
    fav, against = _common_factors(e)
    yes = e.side == "yes"
    sign = 1 if subj == home else -1  # los factores del modelo están en la orientación de la esquina 1

    def add(cond_for_subject, txt):
        (fav if cond_for_subject == yes else against).append(txt)

    if abs(model.rating[subj] - model.rating[opp]) >= 25:
        add(model.rating[subj] > model.rating[opp], f"Elo: {name(subj)} {model.rating[subj]:.0f} frente a {model.rating[opp]:.0f}")
    if ages[i_s] and ages[i_o] and abs(ages[i_s] - ages[i_o]) >= 3:
        add(ages[i_s] < ages[i_o], f"Edad: {name(subj)} {ages[i_s]:.0f} años, {name(opp)} {ages[i_o]:.0f} (en UFC el más joven gana más a menudo)")
    if reaches[i_s] and reaches[i_o] and abs(reaches[i_s] - reaches[i_o]) >= 2:
        add(reaches[i_s] > reaches[i_o], f'Alcance: {reaches[i_s]:.1f}" frente a {reaches[i_o]:.1f}"')
    if abs(feats["form3"]) >= 0.34:
        add(sign * feats["form3"] > 0, f"Racha (últimas 3 peleas UFC): {name(subj)} {sum(model.results[subj][-3:])}/3, "
                                       f"{name(opp)} {sum(model.results[opp][-3:])}/3")
    if abs(lay[i_s] - lay[i_o]) >= 270:
        add(lay[i_s] < lay[i_o], f"Inactividad: {name(subj)} {lay[i_s]} días sin pelear, {name(opp)} {lay[i_o]}")
    t = TEST_METRICS
    e.explanation = {
        "form": form, "splits": splits, "team_context": ctx, "injuries": [],
        "lineup": {"status": "unknown", "note": "La fuente gratuita no confirma cambios de última hora (lesión, peso): revisa la cartelera antes de operar."},
        "model": {"description": (f"Elo de todas las peleas UFC desde 2016 + edad, alcance, racha, experiencia e inactividad "
                                  f"(regresión logística). Prueba fuera de muestra {t['test']} con {t['n']:,} peleas".replace(",", ".")
                                  + f": acierto {t['accuracy']*100:.1f} %, log-loss {t['log_loss']:.3f} (moneda al aire "
                                  f"{t['log_loss_coin']:.3f}). Sigue sin validarse frente al precio de Kalshi hasta superar "
                                  f"la validación semanal."),
                  "simulations": N_SIMS},
        "factors_for": fav, "factors_against": against,
        "confirmed": [f"Contrato vigente en Kalshi: {m['ticker']}"],
        "pending": ["Pesaje y cambios de última hora no verificados por la fuente gratuita"],
        "uncertainty": f"Intervalo aproximado 90%: {e.p_low*100:.0f}–{e.p_high*100:.0f}%",
        "p_model_raw": round(e.p_model_raw, 4),
    }
    e.summary = (f"{_side_txt(e)} · el modelo estima {e.p_final*100:.0f}% y Kalshi vende a {e.ask*100:.0f}¢. "
                 f"Elo {model.rating[subj]:.0f} vs {model.rating[opp]:.0f}"
                 + (f", edad {ages[i_s]:.0f} vs {ages[i_o]:.0f}" if ages[i_s] and ages[i_o] else "") + ".") if e.ask else "Sin precio disponible."


def _explain_player(e, m, ev, proj, ladder_markets, bundle, injuries_shown, th, validated, cal):
    s = dict(proj.summary)
    splits = s.pop("_splits", {})
    ladder = []
    for lm in sorted(ladder_markets, key=lambda x: x.get("floor_strike") or 0):
        if lm.get("floor_strike") is None or lm.get("yes_ask") is None:
            continue
        p = proj.prob_over(float(lm["floor_strike"]), lm.get("strike_type") or "greater")
        from .valuation import calibrate
        mid = (lm["yes_bid"] + lm["yes_ask"]) / 2 if lm.get("yes_bid") is not None else None
        pf = calibrate(p, mid, cal if validated else None)
        from .. import kalshi
        ladder.append({"line": lm["floor_strike"], "ticker": lm["ticker"], "ask": lm["yes_ask"], "model_prob": round(pf, 4),
                       "ev": round(pf - lm["yes_ask"] - kalshi.fee_per_contract(lm["yes_ask"], float(lm.get("fee_multiplier") or 1)), 4)})
    fav, against = _common_factors(e)
    line = s.get("line")
    l10 = s.get("last10", {})
    if line is not None and l10.get("n"):
        txt = f"Superó {line} en {l10.get('hits', 0)} de sus últimos {l10['n']} partidos (media {l10['avg']})"
        (fav if (l10.get("hits", 0) / l10["n"] >= 0.5) == (e.side == "yes") else against).append(txt)
    if proj.minutes_cv is not None and proj.minutes_cv <= 0.15:
        fav.append(f"Minutos estables: {proj.minutes_mean:.1f} de media (variación {proj.minutes_cv:.0%})")
    if abs(proj.opp_factor - 1) >= 0.04:
        good = (proj.opp_factor > 1) == (e.side == "yes")
        (fav if good else against).append(f"El rival concede un {abs(proj.opp_factor-1)*200:.0f}% {'más' if proj.opp_factor > 1 else 'menos'} que la media en esta estadística (ajuste regresado)")
    e.explanation = {
        "form": s, "splits": splits, "injuries": injuries_shown, "line_ladder": ladder,
        "team_context": [{"label": "Proyección del modelo", "value": f"{proj.mean:.1f}"},
                         {"label": "Factor rival aplicado", "value": f"{proj.opp_factor:.2f}"},
                         {"label": "Partidos del jugador en el historial", "value": str(proj.games)}],
        "lineup": {"status": "unknown", "note": "Titularidad no confirmada por la fuente gratuita."},
        "model": {"description": "Tasa reciente con shrinkage bayesiano, volumen esperado, ajuste por rival y "
                                 "binomial negativa / gamma; 20.000 simulaciones", "simulations": 20000},
        "factors_for": fav, "factors_against": against,
        "confirmed": [f"Contrato vigente en Kalshi: {m['ticker']}"],
        "pending": [x for x in e.reasons if "duda" in x],
        "uncertainty": f"Intervalo aproximado 90%: {e.p_low*100:.0f}–{e.p_high*100:.0f}%",
        "p_model_raw": round(e.p_model_raw, 4),
    }
    e.summary = (f"{_side_txt(e)} · proyección {proj.mean:.1f} frente a la línea {line}; el modelo estima {e.p_final*100:.0f}% "
                 f"y Kalshi vende a {e.ask*100:.0f}¢.") if e.ask else "Sin precio disponible."
