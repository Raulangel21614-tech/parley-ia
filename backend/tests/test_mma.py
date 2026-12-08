"""MMA (UFC): lectura de ESPN, vinculación con Kalshi, modelo de peleas y análisis completo (sin red)."""
from datetime import datetime, timedelta, timezone

import numpy as np

from parley import espn, matching
from parley.engine import fight_model
from parley.engine.analyze import analyze

NOW = datetime(2026, 12, 7, tzinfo=timezone.utc)
TH = {"green_min_ev": 0.03, "yellow_min_ev": 0.01, "min_depth_contracts": 50, "max_spread": 0.06,
      "require_validated_model_for_green": True, "max_unvalidated_gap": 0.12}

ESPN_SAMPLE = {"events": [{"id": "600", "name": "UFC 335", "date": "2026-12-12T22:00Z", "season": {"year": 2026}, "competitions": [
    {"id": "9001", "date": "2026-12-13T03:00Z", "type": {"abbreviation": "Flyweight"}, "format": {"regulation": {"periods": 3}},
     "status": {"type": {"state": "pre", "name": "STATUS_SCHEDULED", "detail": "Sat"}},
     "competitors": [
         {"id": "111", "order": 1, "winner": False, "athlete": {"displayName": "Roque Conceição"}, "records": [{"type": "total", "summary": "12-3-0"}]},
         {"id": "222", "order": 2, "winner": False, "athlete": {"displayName": "Nilson Rojas"}, "records": [{"type": "total", "summary": "9-1-0"}]}]},
    {"id": "9002", "date": "2026-12-13T02:00Z", "type": {"abbreviation": "Lightweight"},
     "status": {"period": 2, "displayClock": "3:10", "type": {"state": "post", "name": "STATUS_FINAL", "detail": "Final"}},
     "details": [{"type": {"text": "Unofficial Winner Kotko"}}],
     "competitors": [
         {"id": "333", "order": 1, "winner": False, "athlete": {"displayName": "King Green"}},
         {"id": "444", "order": 2, "winner": True, "athlete": {"displayName": "Jared Gordon"}}]},
]}]}


def test_espn_mma_one_event_per_fight(monkeypatch):
    monkeypatch.setattr(espn, "get_json", lambda url, params=None: ESPN_SAMPLE)
    events, fighters = espn.mma_scoreboard("ufc", "20261212")
    assert len(events) == 2 and len(fighters) == 4
    sched, final = events
    assert sched["id"] == "espn:ufc:9001" and sched["home_team_id"] == "espn:ufc:111" and sched["home_score"] is None
    assert sched["extra"]["records"]["espn:ufc:222"] == "9-1-0" and sched["boxscore_loaded"] is True
    assert (final["home_score"], final["away_score"]) == (0, 1) and final["extra"]["method"] == "KO/TKO"
    f = {x["id"]: x for x in fighters}
    assert f["espn:ufc:111"]["display_name"] == "Roque Conceição"
    assert f["espn:ufc:111"]["logo_url"].endswith("/mma/players/full/111.png")


def test_fighter_names_kalshi_vs_espn():
    assert matching.fight_sides("335: Nilson Rojas vs Roque Conceicao Moreira Junior") == ("Nilson Rojas", "Roque Conceicao Moreira Junior")
    assert matching.fighter_score("Roque Conceicao Moreira Junior", "Roque Conceição") >= 0.9
    assert matching.fighter_score("Pereira", "Alex Pereira") >= 0.8
    assert matching.fighter_score("Nilson Rojas", "Jared Gordon") < 0.6


def test_match_fight_and_fighter(monkeypatch):
    monkeypatch.setattr(espn, "get_json", lambda url, params=None: ESPN_SAMPLE)
    events, fighters = espn.mma_scoreboard("ufc", "20261212")
    teams = {t["id"]: t for t in fighters}
    mk = {"league": "ufc", "event_ticker": "KXUFCFIGHT-26DEC12ROJMOR", "ticker": "KXUFCFIGHT-26DEC12ROJMOR-MOR",
          "event_title": "335: Nilson Rojas vs Roque Conceicao Moreira Junior", "subject_name": "Roque Conceicao Moreira Junior",
          "market_type": "moneyline"}
    ev_id, note = matching.match_event(mk, events, teams)
    assert ev_id == "espn:ufc:9001", note
    ev = {e["id"]: e for e in events}[ev_id]
    assert matching.match_team(mk, ev, teams) == "espn:ufc:111"
    assert matching.match_team({**mk, "subject_name": "Nilson Rojas"}, ev, teams) == "espn:ufc:222"


def synth_fights(n=900, seed=3):
    """Peleadores F0..F29 con habilidad conocida; el más hábil gana más."""
    r = np.random.default_rng(seed)
    skill = np.linspace(1.5, -1.5, 30)
    games = []
    for k in range(n):
        a, b = r.choice(30, 2, replace=False)
        p = 1 / (1 + np.exp(-(skill[a] - skill[b])))
        y = int(r.random() < p)
        games.append({"id": f"f{k}", "start_time": (NOW - timedelta(days=n - k)).isoformat(), "status": "final",
                      "home_team_id": f"F{a}", "away_team_id": f"F{b}", "home_score": y, "away_score": 1 - y})
    return games


def test_fight_model_learns_and_no_leakage():
    games = synth_fights()
    m = fight_model.fit("ufc", games, NOW)
    assert m.rating["F0"] > m.rating["F15"] > m.rating["F29"]
    p, f = m.prob("F0", "F29", NOW)
    q, _ = m.prob("F29", "F0", NOW)
    assert p > 0.75 and q < 0.5 and m.has_data("F0", "F29")
    assert not m.has_data("F0", "nuevo")  # debutante: sin análisis
    cut = NOW - timedelta(days=300)
    assert fight_model.fit("ufc", games, cut).n_games == sum(1 for g in games if datetime.fromisoformat(g["start_time"]) < cut)


def test_fight_model_uses_age_and_reach():
    m = fight_model.fit("ufc", synth_fights(), NOW, profiles={
        "A": {"dob": "1999-01-01T00:00Z", "reach": 76}, "B": {"dob": "1988-01-01T00:00Z", "reach": 70}})
    m.fights["espn:ufc:A"] = m.fights["espn:ufc:B"] = 5
    m.results["espn:ufc:A"] = m.results["espn:ufc:B"] = [1, 0, 1]
    p, f = m.prob("espn:ufc:A", "espn:ufc:B", NOW)
    assert f["age"] < 0 and f["reach"] > 0
    assert p > 1 / (1 + np.exp(-fight_model.COEF["b0"]))  # más joven y más alcance -> por encima de la base


def test_analyze_fight_market_end_to_end():
    games = synth_fights()
    ev = {"id": "evF", "league": "ufc", "start_time": (NOW + timedelta(hours=20)).isoformat(), "status": "scheduled",
          "home_team_id": "F0", "away_team_id": "F29", "extra": {"weight_class": "Lightweight", "rounds": 3,
                                                                  "records": {"F0": "20-2-0", "F29": "8-6-0"}}}
    mk = {"ticker": "KXUFCFIGHT-X-F29", "event_ticker": "KXUFCFIGHT-X", "series_ticker": "KXUFCFIGHT", "league": "ufc",
          "sport": "mma", "market_type": "moneyline", "title": "F29 wins", "subject_name": "F29", "matched_event_id": "evF",
          "matched_team_id": "F29", "yes_bid": 0.40, "yes_ask": 0.42, "no_bid": 0.58, "no_ask": 0.60,
          "yes_ask_size": 500, "no_ask_size": 500, "fee_multiplier": 1}
    bundle = {"markets": [mk], "events": {"evF": ev}, "teams": {"F0": {"display_name": "Fuerte"}, "F29": {"display_name": "Débil"}},
              "games": {"ufc": games}, "players": {}, "player_rows": [], "injuries": [], "profiles": {}}
    [e] = analyze(bundle, NOW, TH, {})
    assert e.model_name == "fight_ufc" and e.side == "no"  # el modelo ve al débil por debajo del 42 %
    assert e.light != "green"  # sin validar contra Kalshi nunca es VERDE
    ctx = {c["label"]: c["value"] for c in e.explanation["team_context"]}
    assert "Rating Elo" in ctx and "20-2-0" in ctx["Récord profesional (ESPN)"]
    assert "Elo" in e.summary
    assert analyze(bundle, NOW, TH, {}, mode="live") == []  # sin modelo en vivo para MMA
