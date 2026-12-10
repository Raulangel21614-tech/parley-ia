"""Pruebas del motor estadístico con datos sintéticos de verdad conocida (sin red)."""
from datetime import datetime, timedelta, timezone

import numpy as np
import pytest

from parley.engine import parlay, player_model, team_model
from parley.engine.common import rng, strike_prob
from parley.engine.valuation import Evaluation, evaluate, team_indicator
from parley.engine.validation import evaluate_cases

NOW = datetime(2026, 12, 7, tzinfo=timezone.utc)
TH = {"green_min_ev": 0.03, "yellow_min_ev": 0.01, "min_depth_contracts": 50, "max_spread": 0.06,
      "require_validated_model_for_green": True}


def synth_games(kind="normal", n_days=150, seed=1):
    """Liga sintética: el equipo T0 es claramente el mejor y T7 el peor."""
    r = np.random.default_rng(seed)
    teams = [f"T{i}" for i in range(8)]
    strength = np.linspace(6, -6, 8) if kind == "normal" else np.linspace(0.35, -0.35, 8)
    games = []
    for d in range(n_days):
        order = r.permutation(8)
        for k in range(0, 8, 2):
            h, a = order[k], order[k + 1]
            if kind == "normal":
                hs = 110 + 2 + strength[h] - strength[a] / 2 + r.normal(0, 11)
                as_ = 110 + strength[a] - strength[h] / 2 + r.normal(0, 11)
            else:
                hs = r.poisson(np.exp(np.log(1.4) + 0.1 + strength[h] - strength[a]))
                as_ = r.poisson(np.exp(np.log(1.4) + strength[a] - strength[h]))
            games.append({"id": f"g{d}_{k}", "start_time": (NOW - timedelta(days=n_days - d)).isoformat(), "status": "final",
                          "home_team_id": teams[h], "away_team_id": teams[a], "home_score": round(hs), "away_score": round(as_)})
    return games


def test_team_model_normal_recovers_order():
    m = team_model.fit("nba", synth_games("normal"), NOW)
    net = {t: m.off[i] + m.deff[i] for i, t in enumerate(m.teams)}
    assert net["T0"] > net["T3"] > net["T7"]
    assert m.home > 0
    hs, as_ = m.simulate("T0", "T7", 20000, rng())
    assert np.mean(hs > as_) > 0.75
    assert not np.any(hs == as_)  # la prórroga resuelve todos los empates


def test_no_future_leakage():
    games = synth_games("normal")
    cut = NOW - timedelta(days=60)
    m = team_model.fit("nba", games, cut)
    assert m.n_games == sum(1 for g in games if datetime.fromisoformat(g["start_time"]) < cut - timedelta(hours=2))


def test_team_model_poisson_and_btts():
    m = team_model.fit("epl", synth_games("poisson", 200), NOW)
    hs, as_ = m.simulate("T0", "T7", 20000, rng())
    assert np.mean(hs > as_) > np.mean(hs < as_)
    assert 0 < np.mean(hs == as_) < 0.4  # en fútbol el empate existe
    mk = {"market_type": "btts"}
    assert 0 < team_indicator(mk, "T0", hs, as_).mean() < 1


def test_team_indicator_spread_and_total():
    hs, as_ = np.array([100., 90, 80]), np.array([90., 95, 80])
    spread = {"market_type": "spread", "matched_team_id": "H", "strike_type": "greater", "floor_strike": 5.5}
    assert list(team_indicator(spread, "H", hs, as_)) == [True, False, False]
    total = {"market_type": "total", "strike_type": "greater", "floor_strike": 180.5}
    assert list(team_indicator(total, "H", hs, as_)) == [True, True, False]
    assert strike_prob(np.array([1, 2, 3, 4]), "between", 2, 3) == 0.5


def market(**kw):
    base = {"ticker": "T-1", "event_ticker": "E-1", "market_type": "total", "title": "x", "yes_bid": 0.48, "yes_ask": 0.50,
            "no_bid": 0.50, "no_ask": 0.52, "yes_ask_size": 500, "no_ask_size": 500, "fee_multiplier": 1,
            "matched_event_id": "ev1", "event_title": "A vs B"}
    base.update(kw)
    return base


def test_light_rules():
    # Valor alto pero modelo no validado -> como mucho AMARILLO
    e = evaluate(market(), 0.60, 20000, TH, validated=False, cal=None, issues=[], pending=[])
    assert e.side == "yes" and e.light == "yellow" and e.ev == pytest.approx(0.60 - 0.50 - 0.02, abs=0.005)
    # Validado y sin problemas -> VERDE
    e = evaluate(market(), 0.60, 20000, TH, validated=True, cal={"a": 0, "b": 1, "c": 0}, issues=[], pending=[])
    assert e.light == "green"
    # Sin valor -> ROJO
    e = evaluate(market(), 0.505, 20000, TH, validated=True, cal=None, issues=[], pending=[])
    assert e.light == "red"
    # Baja confirmada del jugador -> ROJO aunque haya valor
    e = evaluate(market(), 0.70, 20000, TH, validated=True, cal=None, issues=["BAJA: X figura como Out"], pending=[])
    assert e.light == "red"
    # Elige el lado NO cuando el valor está ahí
    e = evaluate(market(), 0.30, 20000, TH, validated=False, cal=None, issues=[], pending=[])
    assert e.side == "no"
    # Sin liquidez suficiente -> no VERDE
    e = evaluate(market(yes_ask_size=20), 0.60, 20000, TH, validated=True, cal=None, issues=[], pending=[])
    assert e.light != "green"


def test_unvalidated_large_gap_is_red():
    th = {**TH, "max_unvalidated_gap": 0.12}
    # mercado en 49¢ (mid), modelo sin validar dice 87% -> discrepancia de 38 puntos: probable error del modelo
    e = evaluate(market(), 0.87, 20000, th, validated=False, cal=None, issues=[], pending=[])
    assert e.light == "red" and any("posible error del modelo" in r for r in e.reasons)
    # discrepancia moderada (8 puntos) -> sigue en AMARILLO
    e = evaluate(market(), 0.57, 20000, th, validated=False, cal=None, issues=[], pending=[])
    assert e.light == "yellow"
    # con modelo validado el límite no se aplica
    e = evaluate(market(), 0.87, 20000, th, validated=True, cal=None, issues=[], pending=[])
    assert e.light == "green"


def _ev(ticker, event, ask, p, sim_key=None, ind=None):
    m = market(ticker=ticker, event_ticker=f"K-{event}", matched_event_id=event, yes_ask=ask, title=ticker)
    return Evaluation(market=m, side="yes", p_model_raw=p, p_final=p, p_low=p - 0.05, p_high=p + 0.05, ask=ask, bid=ask - 0.02,
                      depth=500, fee=0.02, ev=p - ask - 0.02, light="green", sim_key=sim_key, indicator=ind)


RULES = {"target_decimal": 2.0, "min_decimal": 1.7, "max_decimal": 2.6}


def test_parlay_independent_events():
    best, _ = parlay.select([_ev("A", "e1", 0.70, 0.78), _ev("B", "e2", 0.70, 0.77)], RULES)
    assert best and best.method == "independent_different_events"
    assert best.joint == pytest.approx(0.78 * 0.77)
    assert best.decimal == pytest.approx(1 / 0.49)


def test_parlay_never_repeats_game():
    # dos patas del mismo partido (aunque sean mercados distintos): nunca se combinan
    r = np.random.default_rng(0)
    x = r.random(20000)
    a = _ev("A", "e1", 0.70, 0.78, "e1", x < 0.78)
    b = _ev("B", "e1", 0.70, 0.77, "e1", x < 0.77)
    best, alts = parlay.select([a, b], RULES)
    assert best is None
    assert any("mismo partido" in x["reason_rejected"] for x in alts)


def test_parlay_never_repeats_team_or_player():
    a, b = _ev("A", "e1", 0.70, 0.78), _ev("B", "e2", 0.70, 0.78)
    a.market["matched_team_id"] = b.market["matched_team_id"] = "T1"
    best, alts = parlay.select([a, b], RULES)
    assert best is None and any("mismo equipo" in x["reason_rejected"] for x in alts)
    a.market["matched_team_id"], b.market["matched_team_id"] = "T1", "T2"
    a.market["matched_player_id"] = b.market["matched_player_id"] = "P1"
    best, alts = parlay.select([a, b], RULES)
    assert best is None and any("mismo jugador" in x["reason_rejected"] for x in alts)
    b.market["matched_player_id"] = "P2"
    assert parlay.select([a, b], RULES)[0] is not None


def test_parlay_requires_two_greens():
    a = _ev("A", "e1", 0.70, 0.78)
    b = _ev("B", "e2", 0.70, 0.78)
    b.light = "yellow"
    assert parlay.select([a, b], RULES)[0] is None


def test_minimum_daily_parlay_allows_yellow_never_red():
    a = _ev("A", "e1", 0.70, 0.78)
    b = _ev("B", "e2", 0.70, 0.78)
    b.light = "yellow"
    best, _ = parlay.select([a, b], RULES, lights=("green", "yellow"))
    assert best is not None and best.joint_ev > 0
    b.light = "red"
    assert parlay.select([a, b], RULES, lights=("green", "yellow", "red"))[0] is None


def test_minimum_daily_parlay_needs_positive_value():
    a = _ev("A", "e1", 0.70, 0.78)
    b = _ev("B", "e2", 0.70, 0.70)   # ev = 0.70 - 0.70 - 0.02 < 0
    b.light = "yellow"
    assert parlay.select([a, b], RULES, lights=("green", "yellow"))[0] is None


def test_player_model_projection():
    rows = []
    r = np.random.default_rng(3)
    for i in range(30):
        mins = r.normal(34, 1.5)
        rows.append({"player_id": "p1", "event_id": f"e{i}", "team_id": "T", "opponent_id": "O", "league": "nba",
                     "game_time": (NOW - timedelta(days=60 - 2 * i)).isoformat(), "minutes": mins, "did_not_play": False,
                     "is_home": i % 2 == 0, "stats": {"pts": float(r.poisson(0.75 * mins))}})
    proj = player_model.project("nba", "p1", "pts", rows, {}, "O", NOW, rng(), 20000, 30.0, line=24.5)
    assert 23 < proj.mean < 28
    assert 0.3 < proj.prob_over(24.5) < 0.7
    assert proj.summary["last10"]["n"] == 10 and proj.minutes_cv < 0.1
    assert not proj.issues


def test_validation_detects_information():
    r = np.random.default_rng(5)
    truth = r.uniform(0.2, 0.8, 600)
    y = (r.random(600) < truth).astype(int)
    market_noisy = np.clip(truth + r.normal(0, 0.12, 600), 0.03, 0.97)
    informative = [{"t": f"2026-10-{1 + i // 30:02d}T{i % 24:02d}", "p_model": float(np.clip(truth[i] + r.normal(0, 0.03), 0.02, 0.98)),
                    "mid": float(market_noisy[i]), "bid": float(market_noisy[i] - 0.01), "ask": float(market_noisy[i] + 0.01),
                    "y": int(y[i]), "fee_mult": 1.0} for i in range(600)]
    res = evaluate_cases(informative, 0.03)
    assert res["validated"] and res["stack"]["b"] > 0
    useless = [dict(c, p_model=float(r.uniform(0.2, 0.8))) for c in informative]
    res2 = evaluate_cases(useless, 0.03)
    assert not res2["validated"]


def test_kalshi_event_url_points_to_exact_event():
    from parley.engine.runner import kalshi_event_url
    u = kalshi_event_url("KXNHLGAME", "KXNHLGAME-26DEC07NJNYR", "New Jersey vs New York R")
    assert u == "https://kalshi.com/markets/kxnhlgame/new-jersey-vs-new-york-r/kxnhlgame-26dec07njnyr"
    assert kalshi_event_url("KXA", "KXA-1", None).endswith("/kxa/evento/kxa-1")


def test_live_dedupes_no_on_a_and_yes_on_b():
    from types import SimpleNamespace as NS
    from parley.engine.runner import dedupe_outcomes
    bundle = {"events": {"E": {"home_team_id": "NYR", "away_team_id": "NJ"}}}
    mk = lambda tk, team: {"ticker": tk, "event_ticker": "EV", "market_type": "moneyline", "league": "nhl",
                           "matched_team_id": team, "matched_event_id": "E"}
    no_nyr = NS(market=mk("EV-NYR", "NYR"), side="no", ev=0.06)
    yes_nj = NS(market=mk("EV-NJ", "NJ"), side="yes", ev=0.07)
    yes_nyr = NS(market=mk("EV-NYR", "NYR"), side="yes", ev=0.02)
    out = dedupe_outcomes([no_nyr, yes_nj, yes_nyr], bundle)
    assert yes_nj in out and no_nyr not in out and yes_nyr in out and len(out) == 2
    # en fútbol (hay empate) NO gana A no equivale a SÍ gana B: se mantienen ambas
    soc = lambda tk, team: {**mk(tk, team), "league": "epl"}
    out2 = dedupe_outcomes([NS(market=soc("EV-NYR", "NYR"), side="no", ev=0.06),
                            NS(market=soc("EV-NJ", "NJ"), side="yes", ev=0.07)], bundle)
    assert len(out2) == 2


def test_visuals_real_logos_only():
    from types import SimpleNamespace as NS
    from parley.engine.runner import visuals
    bundle = {"events": {"E": {"home_team_id": "H", "away_team_id": "A"}},
              "teams": {"H": {"logo_url": "https://a.espncdn.com/h.png"}, "A": {"logo_url": None}},
              "players": {"P": {"team_id": "H"}}}
    e = NS(market={"matched_event_id": "E", "matched_player_id": "P"})
    assert visuals(e, bundle, "game") == {"logos": {"away": None, "home": "https://a.espncdn.com/h.png"}}
    assert visuals(e, bundle, "player") == {"team_logo": "https://a.espncdn.com/h.png"}
    assert visuals(e, bundle, "team") == {}
    bundle["teams"]["H"]["logo_url"] = None
    assert visuals(e, bundle, "game") == {}          # sin escudos reales no se añade nada


def _qb(attempts_by_game, seed=5):
    r = np.random.default_rng(seed)
    out = []
    for i, att in enumerate(attempts_by_game):
        yds = float(sum(r.random() < 0.65 and r.gamma(2, 5.5) or 0 for _ in range(att)))   # ~7 yardas por intento (65 % completos × 11)
        out.append({"player_id": "qb", "event_id": f"q{i}", "team_id": "T", "opponent_id": "O", "league": "nfl",
                    "game_time": (NOW - timedelta(days=7 * (len(attempts_by_game) - i))).isoformat(), "minutes": None,
                    "did_not_play": False, "is_home": i % 2 == 0, "stats": {"pass_yds": yds, "passingAttempts": float(att)}})
    return out


def test_player_model_role_change_backup_becomes_starter():
    """Suplente (4 intentos por partido) que lleva 3 partidos de titular (34): la proyección sigue al rol actual."""
    rows = _qb([4, 3, 0, 5, 2, 4, 6, 3, 34, 33, 36])
    proj = player_model.project("nfl", "qb", "pass_yds", rows, {}, "O", NOW, rng(), 20000, line=150.5)
    assert any(i.startswith("Cambio de rol") for i in proj.issues)
    assert 180 < proj.mean < 300            # sin el ajuste la media mezclada sería ~100
    assert proj.prob_over(150.5) > 0.6


def test_player_model_stable_role_has_no_role_flag():
    rows = _qb([32, 35, 30, 34, 31, 36, 33, 35])
    proj = player_model.project("nfl", "qb", "pass_yds", rows, {}, "O", NOW, rng(), 20000, line=200.5)
    assert not any(i.startswith("Cambio de rol") for i in proj.issues)


def synth_dc_games(rho, n_days=260, seed=5):
    """Liga de fútbol sintética generada con Dixon-Coles (marcadores bajos dependientes)."""
    r = np.random.default_rng(seed)
    teams = [f"T{i}" for i in range(10)]
    strength = np.linspace(0.3, -0.3, 10)
    games = []
    for d in range(n_days):
        order = r.permutation(10)
        for k in range(0, 10, 2):
            h, a = order[k], order[k + 1]
            lam = np.exp(np.log(1.35) + 0.12 + strength[h] - strength[a])
            mu = np.exp(np.log(1.35) + strength[a] - strength[h])
            mat = team_model.dc_matrix(lam, mu, rho)
            i = r.choice(mat.size, p=mat.ravel())
            hs, as_ = divmod(i, mat.shape[1])
            games.append({"id": f"s{d}_{k}", "start_time": (NOW - timedelta(days=n_days - d)).isoformat(), "status": "final",
                          "home_team_id": teams[h], "away_team_id": teams[a], "home_score": int(hs), "away_score": int(as_)})
    return games


def test_dixon_coles_matrix_is_a_distribution():
    m = team_model.dc_matrix(1.4, 1.1, -0.12)
    assert abs(m.sum() - 1) < 1e-9 and (m >= 0).all()
    ind = team_model.dc_matrix(1.4, 1.1, 0.0)
    assert m[0, 0] > ind[0, 0] and m[1, 1] > ind[1, 1]   # rho negativo: más 0-0 y 1-1


def test_dixon_coles_recovers_rho_and_raises_draws():
    games = synth_dc_games(-0.15)
    m = team_model.fit("epl", games, NOW)
    assert -0.27 < m.rho < -0.05                     # recupera el signo y el orden de magnitud
    hs, as_ = m.simulate("T4", "T5", 40000, rng())
    lam, mu = m.expected("T4", "T5")
    p_draw_ind = float(np.trace(team_model.dc_matrix(lam, mu, 0.0)))
    assert np.mean(hs == as_) > p_draw_ind           # la dependencia aumenta el empate frente a Poisson independiente
    # sin dependencia en los datos, rho se queda cerca de 0
    m0 = team_model.fit("epl", synth_dc_games(0.0, seed=9), NOW)
    assert abs(m0.rho) < 0.1


def test_confidence_levels_are_rule_based():
    from parley.engine.valuation import confidence_level
    assert confidence_level(True, 0.5, [], [], 0.02, 0.12)[0] == "alta"
    assert confidence_level(False, 0.5, [], [], 0.05, 0.12)[0] == "media"          # sin validar pero coherente con el mercado
    assert confidence_level(False, 0.5, [], [], 0.30, 0.12)[0] == "baja"           # gran discrepancia sin validación
    assert confidence_level(True, 0.5, [], ["X en duda (questionable)"], 0.0, 0.12)[0] == "media"
    assert confidence_level(True, 0.5, ["Minutos inestables (variación 40% en los últimos 10)"], [], 0.0, 0.12)[0] == "baja"
    assert confidence_level(True, None, [], [], None, 0.12)[0] == "insuficiente"
    assert confidence_level(True, 0.5, ["BAJA: X figura como out"], [], 0.0, 0.12)[0] == "insuficiente"


def test_low_confidence_never_enters_the_parlay():
    def ev(t, ask, p, conf):
        m = {"ticker": t, "event_ticker": "E" + t, "matched_event_id": "ev" + t, "title": t, "event_title": t}
        e = Evaluation(market=m, side="yes", p_model_raw=p, p_final=p, p_low=p - .05, p_high=p + .05, ask=ask, bid=ask - .01,
                       depth=500, fee=0.01, ev=p - ask - 0.01, light="yellow")
        e.confidence = conf
        return e
    rules = {"min_decimal": 1.7, "max_decimal": 2.6, "target_decimal": 2.0}
    best, _ = parlay.select([ev("A", .7, .78, "baja"), ev("B", .7, .78, "media")], rules, lights=("green", "yellow"))
    assert best is None
    best, _ = parlay.select([ev("A", .7, .78, "media"), ev("B", .7, .78, "media")], rules, lights=("green", "yellow"))
    assert best is not None
