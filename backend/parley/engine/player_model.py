"""Modelo de estadísticas individuales.

Para cada jugador y estadística:
  1. Tasa reciente ponderada (decaimiento por partidos) con *shrinkage* bayesiano hacia su tasa de temporada
     y, si tiene pocos partidos, hacia la media de la liga.
  2. Volumen esperado: minutos (NBA) con su variabilidad real; en NFL/MLB, por partido.
  3. Ajuste por rival: lo que concede el rival en esa estadística frente a la media de la liga (regresado al 50%).
  4. Distribución: binomial negativa para conteos (dispersión estimada en la liga), gamma con masa en cero para yardas.
  5. Monte Carlo (20.000 simulaciones) -> probabilidad de superar cada línea.

Solo usa partidos ANTERIORES a `as_of`. Devuelve también el resumen estadístico que se muestra en la app.
"""
from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime

import numpy as np

from .common import parse_ts

COUNT_STATS = {"pts", "reb", "ast", "3pm", "rec", "so", "h", "goals", "assists", "shots"}
YARD_STATS = {"pass_yds", "rec_yds", "rush_yds"}
TD_STATS = {"td"}
PER_MINUTE_LEAGUES = {"nba", "wnba"}
STAT_LABEL = {"pts": "Puntos", "reb": "Rebotes", "ast": "Asistencias", "3pm": "Triples", "rec": "Recepciones",
              "pass_yds": "Yardas de pase", "rec_yds": "Yardas por recepción", "rush_yds": "Yardas por tierra",
              "td": "Touchdowns", "so": "Ponches", "h": "Hits"}

MIN_GAMES = {"nba": 8, "nfl": 4, "mlb": 8}
# NFL: volumen de uso que genera cada estadística (intentos de pase, objetivos, acarreos; columnas de ESPN)
USAGE_KEY = {"pass_yds": "passingAttempts", "rec": "receivingTargets", "rec_yds": "receivingTargets", "rush_yds": "rushingAttempts"}
ROLE_RECENT = 3            # partidos que definen el rol actual
ROLE_RATIO = (0.67, 1.5)   # fuera de este rango (uso reciente / uso anterior) se considera cambio de rol
MAX_MINUTES_CV = 0.30      # minutos demasiado inestables -> no recomendable
SHRINK_GAMES = 8           # peso del prior (en partidos equivalentes)
DECAY_GAMES = 12           # vida media en partidos


@dataclass
class PlayerProjection:
    player_id: str
    stat: str
    mean: float
    samples: np.ndarray
    games: int
    minutes_mean: float | None
    minutes_cv: float | None
    opp_factor: float
    summary: dict
    issues: list[str]

    def prob_over(self, line: float, strike_type: str = "greater") -> float:
        if strike_type in ("greater_or_equal",):
            return float(np.mean(self.samples >= line))
        return float(np.mean(self.samples > line))


def _vals(rows, stat):
    return np.array([float((r["stats"] or {}).get(stat) or 0.0) for r in rows])


def league_dispersion(all_rows: list[dict], stat: str, per_min: bool) -> float:
    """k de la binomial negativa estimado con los residuos de jugadores de la liga (momentos)."""
    by_player: dict[str, list[float]] = {}
    for r in all_rows:
        v = (r["stats"] or {}).get(stat)
        if v is None or r.get("did_not_play"):
            continue
        if per_min and not (r.get("minutes") or 0) >= 15:
            continue
        by_player.setdefault(r["player_id"], []).append(float(v))
    num = den = 0.0
    for vals in by_player.values():
        if len(vals) < 5:
            continue
        a = np.array(vals)
        m, var = a.mean(), a.var(ddof=1)
        if m > 0.3:
            num += m * m
            den += max(var - m, 0)
    return float(np.clip(num / den, 1.5, 300)) if den > 0 else 50.0


def opponent_table(all_rows: list[dict], stat: str, as_of: datetime, days: int = 60) -> dict[str, float]:
    """Cuánto concede cada rival en `stat` respecto a la media (1.0 = media), regresado al 50%.
    Solo partidos de los `days` días anteriores a as_of."""
    as_of = parse_ts(as_of)
    per_game: dict[tuple, float] = {}
    for r in all_rows:
        age = (as_of - parse_ts(r["game_time"])).total_seconds() / 86400
        if not (0 < age <= days):
            continue
        key = (r["event_id"], r.get("opponent_id"))
        per_game[key] = per_game.get(key, 0.0) + float((r["stats"] or {}).get(stat) or 0)
    if not per_game:
        return {}
    league = float(np.mean(list(per_game.values())))
    by_opp: dict[str, list[float]] = {}
    for (_, o), v in per_game.items():
        by_opp.setdefault(o, []).append(v)
    return {o: float(1 + 0.5 * (np.mean(v) / league - 1)) for o, v in by_opp.items() if len(v) >= 4 and league > 0}


def project(league: str, player_id: str, stat: str, history: list[dict], opp_table: dict[str, float],
            opp_id: str | None, as_of: datetime, rng: np.random.Generator, n: int = 20000,
            dispersion: float | None = None, line: float | None = None, is_home: bool | None = None) -> PlayerProjection | None:
    as_of = parse_ts(as_of)
    rows = sorted([r for r in history if r["player_id"] == player_id and parse_ts(r["game_time"]) < as_of
                   and not r.get("did_not_play")], key=lambda r: r["game_time"])
    per_min = league in PER_MINUTE_LEAGUES
    if per_min:
        rows = [r for r in rows if (r.get("minutes") or 0) > 0]
    issues: list[str] = []
    if len(rows) < MIN_GAMES.get(league, 6):
        return None
    vals = _vals(rows, stat)
    k = len(rows)
    wts = np.power(0.5, np.arange(k)[::-1] / DECAY_GAMES)
    mins = np.array([float(r.get("minutes") or 0) for r in rows]) if per_min else None
    season_cut = [i for i, r in enumerate(rows) if (as_of - parse_ts(r["game_time"])).days <= 200]
    if per_min:
        rate_recent = np.sum(wts * vals) / max(np.sum(wts * mins), 1e-6)
        sm = mins[season_cut] if season_cut else mins
        rate_prior = np.sum(vals[season_cut]) / max(np.sum(sm), 1e-6) if season_cut else rate_recent
        eff = np.sum(wts)
        rate = (eff * rate_recent + SHRINK_GAMES * rate_prior) / (eff + SHRINK_GAMES)
        last10 = mins[-10:]
        m_mean = float(np.average(last10, weights=np.power(0.5, np.arange(len(last10))[::-1] / 5)))
        m_sd = float(last10.std(ddof=1)) if len(last10) > 2 else m_mean * 0.25
        m_cv = m_sd / m_mean if m_mean else 1.0
        if m_cv > MAX_MINUTES_CV:
            issues.append(f"Minutos inestables (variación {m_cv:.0%} en los últimos 10)")
        if m_mean < 18:
            issues.append(f"Rol reducido ({m_mean:.1f} min de media)")
    else:
        mean_recent = np.sum(wts * vals) / np.sum(wts)
        mean_prior = vals[season_cut].mean() if season_cut else mean_recent
        eff = np.sum(wts)
        base = (eff * mean_recent + SHRINK_GAMES * mean_prior) / (eff + SHRINK_GAMES)
        m_mean = m_cv = None
    # Cambio de rol (NFL): si el uso reciente (intentos, objetivos, acarreos) cambió mucho respecto a antes,
    # la media histórica mezcla dos papeles distintos (p. ej. suplente que pasa a titular). Se proyecta
    # eficiencia por uso × uso del rol actual, y la masa en cero solo con partidos de ese rol.
    role_rows = None
    ukey = USAGE_KEY.get(stat) if league == "nfl" else None
    if ukey and not per_min and k >= ROLE_RECENT + 3:
        use = np.array([float((r["stats"] or {}).get(ukey) or 0.0) for r in rows])
        u_recent = float(use[-ROLE_RECENT:].mean())
        u_before = float(np.average(use[:-ROLE_RECENT], weights=wts[:-ROLE_RECENT]))
        if u_before > 0 and u_recent > 0 and not (ROLE_RATIO[0] <= u_recent / u_before <= ROLE_RATIO[1]):
            has = use > 0
            eff_recent = np.sum(wts[has] * vals[has]) / np.sum(wts[has] * use[has])
            eff_season = np.sum(vals[has]) / np.sum(use[has])
            eff = (np.sum(wts[has]) * eff_recent + SHRINK_GAMES * eff_season) / (np.sum(wts[has]) + SHRINK_GAMES)
            base = float(eff * u_recent)   # el rol anterior ya no describe al jugador: uso = el de los últimos partidos
            role_rows = use >= 0.5 * u_recent
            label = {"passingAttempts": "intentos de pase", "receivingTargets": "objetivos", "rushingAttempts": "acarreos"}[ukey]
            issues.append(f"Cambio de rol: {u_recent:.1f} {label} por partido en los últimos {ROLE_RECENT} frente a "
                          f"{u_before:.1f} antes; proyección ajustada al rol actual")
    opp = opp_table.get(opp_id, 1.0) if opp_id else 1.0
    if per_min:
        sim_min = np.clip(rng.normal(m_mean, max(m_sd, 1.0), size=n), 0, 48)
        mean_s = rate * sim_min * opp
        mean_value = float(rate * m_mean * opp)
    else:
        mean_s = np.full(n, base * opp)
        mean_value = float(base * opp)
    if stat in YARD_STATS:
        ref = vals[role_rows] if role_rows is not None and role_rows.sum() >= 3 else vals
        zero_share = float(np.mean(ref <= 0))
        pos = ref[ref > 0]
        cv = float(np.clip(pos.std(ddof=1) / pos.mean(), 0.25, 1.2)) if len(pos) > 3 and pos.mean() > 0 else 0.6
        shape = 1 / cv ** 2
        cond_mean = np.maximum(mean_s / max(1 - zero_share, 0.05), 0.1)
        samples = np.where(rng.random(n) < zero_share, 0.0, rng.gamma(shape, cond_mean / shape))
    elif stat in TD_STATS:
        samples = rng.poisson(np.maximum(mean_s, 0.0)).astype(float)
    else:
        kdisp = dispersion or 50.0
        lam = rng.gamma(kdisp, np.maximum(mean_s, 1e-6) / kdisp)
        samples = rng.poisson(lam).astype(float)

    # Resumen para la app (datos reales del historial)
    def block(last):
        sub = vals[-last:]
        out = {"avg": round(float(sub.mean()), 2), "n": int(len(sub))}
        if line is not None:
            out["hits"] = int(np.sum(sub > line))
        return out
    summary = {"stat_label": STAT_LABEL.get(stat, stat), "line": line,
               "last5": {**block(5), "values": [float(x) for x in vals[-5:]]},
               "last10": block(10), "last15": block(15),
               "season": {"avg": round(float(vals[season_cut].mean()), 2) if season_cut else None, "n": len(season_cut),
                          **({"hits": int(np.sum(vals[season_cut] > line))} if line is not None and season_cut else {})},
               "std_dev": round(float(vals[-15:].std(ddof=1)), 2) if k > 2 else None}
    if per_min:
        summary["minutes_avg_last10"] = round(m_mean, 1)
        summary["minutes_std_last10"] = round(m_sd, 1)
    splits = {}
    for key, flag in (("home", True), ("away", False)):
        sub = [v for v, r in zip(vals, rows) if r.get("is_home") is flag]
        if sub:
            splits[key] = {"avg": round(float(np.mean(sub)), 2), "n": len(sub),
                           **({"hits": int(np.sum(np.array(sub) > line))} if line is not None else {})}
    vs = [v for v, r in zip(vals, rows) if opp_id and r.get("opponent_id") == opp_id]
    if vs:
        splits["vs_opponent"] = {"avg": round(float(np.mean(vs)), 2), "n": len(vs),
                                 **({"hits": int(np.sum(np.array(vs) > line))} if line is not None else {})}
    summary["_splits"] = splits
    return PlayerProjection(player_id, stat, mean_value, samples, k, m_mean, m_cv, opp, summary, issues)
