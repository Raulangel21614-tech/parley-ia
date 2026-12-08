"""Validación sin filtración de información futura, CONTRA EL PRECIO REAL DE KALSHI.

Para cada contrato ya liquidado:
  1. Precio de Kalshi (bid/ask) de la vela horaria que cierra al menos 2 h antes del partido.
  2. Probabilidad del modelo ajustado SOLO con partidos anteriores a ese momento.
  3. Resultado oficial de Kalshi.
Métricas: Brier y log-loss del modelo y del mercado sobre los mismos casos, calibración, y una calibración
apilada (logit p = a + b·logit(modelo) + c·logit(mercado)) evaluada con validación cruzada temporal.

Un tipo de contrato queda VALIDADO solo si, fuera de muestra, la calibración apilada mejora el log-loss del
propio mercado y el modelo aporta información significativa (z de b >= 2). Si no, sus selecciones no pueden ser VERDES.
Esto es lo que permite afirmar (o no) que el sistema "aprende": cada semana se recalcula y se guarda en model_metrics.
"""
from __future__ import annotations

import logging
import random
from collections import defaultdict
from datetime import datetime, timedelta, timezone

import numpy as np

from .. import kalshi, matching
from ..http import get_json
from ..settings import config
from . import player_model as pm
from . import team_model as tm
from .analyze import seed_of
from .common import brier, calibration_bins, log_loss, logit, parse_ts, rng, sigmoid
from .valuation import team_indicator

log = logging.getLogger(__name__)
LEAD_HOURS = 2.0
MIN_N_VALIDATE = 120


# ---------------------------------------------------------------- Kalshi histórico
def settled_markets(series: str, since: datetime, max_n: int = 3000) -> list[dict]:
    out, cursor = [], None
    while len(out) < max_n:
        params = {"series_ticker": series, "status": "settled", "limit": 1000, "min_close_ts": int(since.timestamp())}
        if cursor:
            params["cursor"] = cursor
        data = get_json(f"{kalshi.base()}/markets", params)
        out += data.get("markets", [])
        cursor = data.get("cursor")
        if not cursor or not data.get("markets"):
            break
    return [m for m in out if (m.get("result") or "") in ("yes", "no")]


def price_before(series: str, ticker: str, cutoff: datetime) -> tuple[float, float] | None:
    """(bid, ask) de SÍ en la última vela horaria cerrada antes de `cutoff`."""
    end = int(cutoff.timestamp())
    data = get_json(f"{kalshi.base()}/series/{series}/markets/{ticker}/candlesticks",
                    {"start_ts": end - 36 * 3600, "end_ts": end, "period_interval": 60})
    best = None
    for c in data.get("candlesticks", []):
        if c.get("end_period_ts", 0) > end:
            continue
        bid = kalshi.num(((c.get("yes_bid") or {}).get("close_dollars")))
        ask = kalshi.num(((c.get("yes_ask") or {}).get("close_dollars")))
        if bid is not None and ask is not None and 0 < bid < ask < 1:
            best = (bid, ask)
    return best


_event_titles: dict[str, str] = {}


def event_title(event_ticker: str) -> str:
    if event_ticker not in _event_titles:
        try:
            _event_titles[event_ticker] = (get_json(f"{kalshi.base()}/events/{event_ticker}").get("event") or {}).get("title", "")
        except Exception:
            _event_titles[event_ticker] = ""
    return _event_titles[event_ticker]


# ---------------------------------------------------------------- recogida de casos
def collect_team_cases(league: str, series_list: dict, games: list[dict], teams: dict, days: int,
                       max_cases: int = 400, n_sims: int = 4000, profiles: dict | None = None) -> list[dict]:
    """series_list: {series_ticker: cfg}. games: partidos (con marcadores) de la liga."""
    now = datetime.now(timezone.utc)
    since = now - timedelta(days=days)
    by_type: dict[tuple, list] = defaultdict(list)
    for st, scfg in series_list.items():
        try:
            raw = settled_markets(st, since)
        except Exception as e:
            log.warning("settled %s: %s", st, e)
            continue
        for m in raw:
            nm = kalshi.normalize_market(m, {"title": ""}, st, scfg, 1.0)
            nm["result"] = m["result"]
            ev_id, _ = matching.match_event(nm, games, teams)
            if not ev_id:
                nm["event_title"] = event_title(nm["event_ticker"])
                ev_id, _ = matching.match_event(nm, games, teams)
            if not ev_id:
                continue
            nm["matched_event_id"] = ev_id
            by_type[(ev_id, scfg["market_type"])].append(nm)
    ev_by_id = {g["id"]: g for g in games}
    cases = []
    models: dict = {}
    keys = sorted(by_type.keys(), key=lambda k: ev_by_id[k[0]]["start_time"])
    random.Random(7).shuffle(keys)
    keys = sorted(keys[: max_cases * 2], key=lambda k: ev_by_id[k[0]]["start_time"])
    for (ev_id, mt) in keys:
        if len(cases) >= max_cases:
            break
        g = ev_by_id[ev_id]
        start = parse_ts(g["start_time"])
        cutoff = start - timedelta(hours=LEAD_HOURS)
        day = cutoff.date()
        if day not in models:
            models[day] = tm.fit(league, games, datetime.combine(day, datetime.min.time(), timezone.utc), profiles=profiles)
        model = models[day]
        if not model or not model.has_data(g["home_team_id"], g["away_team_id"]):
            continue
        cands = by_type[(ev_id, mt)]
        kw = {"when": start} if model.kind == "fight" else {}
        hs, as_ = model.simulate(g["home_team_id"], g["away_team_id"], n_sims, rng(seed_of(ev_id)), bool(g.get("neutral_site")), **kw)
        scored = []
        for c in cands:
            if mt in ("moneyline", "spread"):
                c["matched_team_id"] = matching.match_team(c, g, teams)
            ind = team_indicator(c, g["home_team_id"], hs, as_)
            if ind is not None:
                scored.append((abs(float(ind.mean()) - 0.5), c, float(ind.mean())))
        # Un contrato por partido y tipo, cercano al 50% (evita contar varias veces el mismo partido).
        # La preselección usa el modelo (no el resultado), y la elección final el precio de ese momento.
        priced = []
        for _, c, pmod in sorted(scored, key=lambda x: x[0])[:3]:
            try:
                pb = price_before(c["series_ticker"], c["ticker"], cutoff)
            except Exception:
                pb = None
            if pb:
                priced.append((abs((pb[0] + pb[1]) / 2 - 0.5), c, pb, pmod))
        if not priced:
            continue
        _, c, (bid, ask), pmod = min(priced, key=lambda x: x[0])
        cases.append({"t": start.isoformat(), "ticker": c["ticker"], "p_model": float(np.clip(pmod, 0.005, 0.995)),
                      "bid": bid, "ask": ask, "mid": (bid + ask) / 2, "y": 1 if c["result"] == "yes" else 0,
                      "fee_mult": 1.0})
    return cases


def collect_player_cases(league: str, series: str, scfg: dict, games: list[dict], teams: dict, player_rows: list[dict],
                         players: dict, days: int, max_cases: int = 300, n_sims: int = 4000) -> list[dict]:
    now = datetime.now(timezone.utc)
    raw = settled_markets(series, now - timedelta(days=days))
    stat = scfg["stat_key"]
    rows_by_player = defaultdict(list)
    for r in player_rows:
        rows_by_player[r["player_id"]].append(r)
    by_team = defaultdict(list)
    for pid, rs in rows_by_player.items():
        if pid in players:
            by_team[rs[-1]["team_id"]].append({"id": pid, "name": players[pid]["name"]})
    groups = defaultdict(list)
    for m in raw:
        nm = kalshi.normalize_market(m, {"title": ""}, series, scfg, 1.0)
        nm["result"] = m["result"]
        groups[(nm["event_ticker"], nm["subject_name"])].append(nm)
    keys = list(groups.keys())
    random.Random(11).shuffle(keys)
    ev_by_id = {g["id"]: g for g in games}
    cases, opp_cache, disp = [], {}, None
    for key in keys:
        if len(cases) >= max_cases:
            break
        ms = groups[key]
        ev_id, _ = matching.match_event(ms[0], games, teams)
        if not ev_id:
            continue
        g = ev_by_id[ev_id]
        pid, _ = matching.match_player(ms[0], g, by_team)
        if not pid:
            continue
        start = parse_ts(g["start_time"])
        cutoff = start - timedelta(hours=LEAD_HOURS)
        hist = [r for r in rows_by_player[pid] if parse_ts(r["game_time"]) < cutoff]
        team_id = hist[-1]["team_id"] if hist else None
        opp_id = g["away_team_id"] if team_id == g["home_team_id"] else g["home_team_id"]
        dkey = cutoff.date()
        if dkey not in opp_cache:
            prior = [r for r in player_rows if parse_ts(r["game_time"]) < cutoff]
            opp_cache[dkey] = pm.opponent_table(prior, stat, cutoff)
            if disp is None:
                disp = pm.league_dispersion(prior, stat, league in pm.PER_MINUTE_LEAGUES)
        proj = pm.project(league, pid, stat, hist, opp_cache[dkey], opp_id, cutoff, rng(seed_of(f"{pid}:{key[0]}")),
                          n_sims, disp)
        if proj is None:
            continue
        scored = sorted([(abs(proj.prob_over(float(c["floor_strike"]), c.get("strike_type") or "greater") - 0.5), c)
                         for c in ms if c.get("floor_strike") is not None], key=lambda x: x[0])[:3]
        priced = []
        for _, c in scored:
            try:
                pb = price_before(series, c["ticker"], cutoff)
            except Exception:
                pb = None
            if pb:
                priced.append((abs((pb[0] + pb[1]) / 2 - 0.5), c, pb))
        if not priced:
            continue
        _, c, (bid, ask) = min(priced, key=lambda x: x[0])
        p = proj.prob_over(float(c["floor_strike"]), c.get("strike_type") or "greater")
        cases.append({"t": start.isoformat(), "ticker": c["ticker"], "p_model": float(np.clip(p, 0.005, 0.995)),
                      "bid": bid, "ask": ask, "mid": (bid + ask) / 2, "y": 1 if c["result"] == "yes" else 0, "fee_mult": 1.0})
    return cases


# ---------------------------------------------------------------- métricas y calibración apilada
def _fit_logistic(X: np.ndarray, y: np.ndarray, l2: float = 1e-3) -> tuple[np.ndarray, np.ndarray]:
    beta = np.zeros(X.shape[1])
    for _ in range(100):
        p = sigmoid(X @ beta)
        grad = X.T @ (y - p) - l2 * beta
        H = X.T @ (X * (p * (1 - p))[:, None]) + l2 * np.eye(X.shape[1])
        step = np.linalg.solve(H, grad)
        beta += step
        if np.max(np.abs(step)) < 1e-8:
            break
    cov = np.linalg.inv(H)
    return beta, np.sqrt(np.diag(cov))


def evaluate_cases(cases: list[dict], green_min_ev: float) -> dict:
    cases = sorted(cases, key=lambda c: c["t"])
    n = len(cases)
    if n < 30:
        return {"n": n, "validated": False, "reason": "muy pocos casos"}
    pmod = np.array([c["p_model"] for c in cases])
    pmkt = np.array([c["mid"] for c in cases])
    y = np.array([c["y"] for c in cases], float)
    X = np.c_[np.ones(n), logit(pmod), logit(pmkt)]
    beta, se = _fit_logistic(X, y)
    # Validación cruzada temporal: 5 bloques, se predice cada bloque con los anteriores
    k = 5
    edges = np.linspace(0, n, k + 1).astype(int)
    oos_p, oos_idx = [], []
    for i in range(1, k):
        tr, te = slice(0, edges[i]), slice(edges[i], edges[i + 1])
        if edges[i] < 25:
            continue
        b, _ = _fit_logistic(X[tr], y[tr])
        oos_p.append(sigmoid(X[te] @ b))
        oos_idx.append(np.arange(edges[i], edges[i + 1]))
    oos_p = np.concatenate(oos_p) if oos_p else np.array([])
    oos_idx = np.concatenate(oos_idx) if oos_idx else np.array([], int)
    res = {"n": n, "brier_model": brier(pmod, y), "brier_market": brier(pmkt, y),
           "logloss_model": log_loss(pmod, y), "logloss_market": log_loss(pmkt, y),
           "stack": {"a": float(beta[0]), "b": float(beta[1]), "c": float(beta[2]),
                     "z_b": float(beta[1] / se[1]) if se[1] > 0 else 0.0},
           "calibration_bins": calibration_bins(pmod, y)}
    if len(oos_idx):
        yo, mo = y[oos_idx], pmkt[oos_idx]
        res["cv"] = {"n": int(len(oos_idx)), "logloss_stack": log_loss(oos_p, yo), "logloss_market": log_loss(mo, yo),
                     "brier_stack": brier(oos_p, yo), "brier_market": brier(mo, yo)}
        # Simulación de apuestas fuera de muestra con el precio de compra real de ese momento
        profit, bets = 0.0, 0
        for p, i in zip(oos_p, oos_idx):
            c = cases[i]
            for side, prob, price in (("yes", p, c["ask"]), ("no", 1 - p, 1 - c["bid"])):
                fee = kalshi.fee_per_contract(price, c["fee_mult"])
                if prob - price - fee >= green_min_ev:
                    win = (c["y"] == 1) == (side == "yes")
                    profit += (1 - price - fee) if win else -(price + fee)
                    bets += 1
        res["cv"]["sim_bets"] = bets
        res["cv"]["sim_profit_per_contract"] = round(profit, 3)
        res["cv"]["sim_roi_per_bet"] = round(profit / bets, 4) if bets else None
    cv = res.get("cv")
    res["validated"] = bool(cv and cv["n"] >= MIN_N_VALIDATE and cv["logloss_stack"] < cv["logloss_market"] - 0.002
                            and res["stack"]["z_b"] >= 2.0)
    if not res["validated"]:
        why = []
        if not cv or cv["n"] < MIN_N_VALIDATE:
            why.append(f"menos de {MIN_N_VALIDATE} casos fuera de muestra")
        elif cv["logloss_stack"] >= cv["logloss_market"] - 0.002:
            why.append("no mejora al precio de mercado fuera de muestra")
        if res["stack"]["z_b"] < 2.0:
            why.append("el modelo no aporta información significativa sobre el precio (z<2)")
        res["reason"] = "; ".join(why)
    return res


def metrics_row(league: str, market_type: str, model_name: str, version: str, res: dict) -> dict:
    return {"model_name": model_name, "model_version": version, "sport": league, "market_type": market_type,
            "n": res.get("n", 0), "brier": res.get("brier_model"), "brier_market": res.get("brier_market"),
            "log_loss": res.get("logloss_model"), "validated": bool(res.get("validated")),
            "method": "walk_forward_vs_market",
            "calibration": {"bins": res.get("calibration_bins"), "stack": res.get("stack"), "cv": res.get("cv"),
                            "reason": res.get("reason"), "lead_hours": LEAD_HOURS}}


def series_by_league_type() -> dict:
    out = defaultdict(dict)
    for st, scfg in config()["series"].items():
        out[(scfg["league"], scfg["market_type"])][st] = scfg
    return out
