"""Pruebas unitarias de las funciones puras (sin red ni base de datos).
Los ejemplos reproducen estructuras reales observadas en las APIs en dic-2026."""
import pytest

from parley import espn, kalshi, matching, mlb, settle


# ---------------- Kalshi
def test_fee_matches_formula():
    # 13 contratos a 0.71: ceil(0.07*13*0.71*0.29*100) = ceil(18.74) = 19 centavos
    assert kalshi.fee_total(13, 0.71) == 0.19
    assert kalshi.fee_total(100, 0.50) == 1.75
    assert kalshi.fee_total(0, 0.5) == 0
    assert kalshi.fee_total(10, 1.0) == 0
    assert kalshi.fee_total(100, 0.5, multiplier=0.5) == 0.88  # ceil(87.5)


def test_event_date_from_ticker():
    d = kalshi.event_date_from_ticker("KXNBAGAME-26DEC07MIAIND")
    assert (d.year, d.month, d.day) == (2026, 12, 7)
    assert kalshi.event_date_from_ticker("SIN-FECHA") is None


@pytest.mark.parametrize("title,sub,mt,expected", [
    ("Tyrese Haliburton: 10+ points", "Tyrese Haliburton: 10+", "player_points", "Tyrese Haliburton"),
    ("Indiana wins by over 27.5 points", None, "spread", "Indiana"),
    ("San Antonio wins", "San Antonio", "moneyline", "San Antonio"),
    ("Full Game: Over 208.5 points scored", "Over 208.5 points", "total", None),
])
def test_subject_from_title(title, sub, mt, expected):
    assert kalshi.subject_from_title(title, sub, mt) == expected


REAL_MARKET = {
    "ticker": "KXNBAPTS-26DEC07MIAIND-INDTHALIBURTON0-15", "event_ticker": "KXNBAPTS-26DEC07MIAIND",
    "title": "Tyrese Haliburton: 15+ points", "yes_sub_title": "Tyrese Haliburton: 15+",
    "floor_strike": 14.5, "strike_type": "greater", "status": "active",
    "yes_bid_dollars": "0.4000", "yes_ask_dollars": "0.4200", "no_bid_dollars": "0.5800", "no_ask_dollars": "0.6000",
    "yes_ask_size_fp": "120.00", "yes_bid_size_fp": "35.00", "volume_fp": "1500.00",
    "occurrence_datetime": "2026-12-08T03:00:00Z", "close_time": "2026-12-10T00:00:00Z",
}


def test_normalize_market():
    r = kalshi.normalize_market(REAL_MARKET, {"title": "Miami vs Indiana: Points"}, "KXNBAPTS",
                                {"league": "nba", "market_type": "player_points", "stat_key": "pts"}, 1.0)
    assert r["subject_name"] == "Tyrese Haliburton"
    assert r["floor_strike"] == 14.5 and r["yes_ask"] == 0.42 and r["no_ask"] == 0.60
    assert r["no_ask_size"] == 35.0  # comprar NO consume el bid de SÍ
    assert r["sport"] == "basketball"


def test_no_offer_is_not_a_price():
    m = dict(REAL_MARKET, yes_ask_dollars="1.0000")
    r = kalshi.normalize_market(m, {}, "KXNBAPTS", {"league": "nba", "market_type": "player_points"}, 1.0)
    assert r["yes_ask"] is None


def test_execution_quote_walks_book():
    book = {"yes": [(0.40, 50)], "no": [(0.58, 30), (0.57, 100)]}  # ask SÍ = 0.42 (30), 0.43 (100)
    q = kalshi.execution_quote(book, "yes", 80)
    assert q["filled"] == 80 and q["complete"]
    assert q["best_ask"] == 0.42
    assert q["avg_price"] == pytest.approx((30 * 0.42 + 50 * 0.43) / 80, abs=1e-4)
    q2 = kalshi.execution_quote(book, "yes", 500)
    assert q2["filled"] == 130 and not q2["complete"]
    assert kalshi.execution_quote({"yes": [], "no": []}, "yes", 10)["filled"] == 0


# ---------------- vinculación
TEAMS = {
    "espn:nba:14": {"id": "espn:nba:14", "abbr": "MIA", "location": "Miami", "name": "Heat", "display_name": "Miami Heat"},
    "espn:nba:11": {"id": "espn:nba:11", "abbr": "IND", "location": "Indiana", "name": "Pacers", "display_name": "Indiana Pacers"},
    "espn:nba:12": {"id": "espn:nba:12", "abbr": "LAC", "location": "LA", "name": "Clippers", "display_name": "LA Clippers"},
    "espn:nba:24": {"id": "espn:nba:24", "abbr": "SA", "location": "San Antonio", "name": "Spurs", "display_name": "San Antonio Spurs"},
}
EVENTS = [
    {"id": "espn:nba:1", "start_time": "2026-12-08T00:00Z", "home_team_id": "espn:nba:11", "away_team_id": "espn:nba:14"},
    {"id": "espn:nba:2", "start_time": "2026-12-14T01:00Z", "home_team_id": "espn:nba:24", "away_team_id": "espn:nba:12"},
]


def test_match_event_by_codes():
    m = {"event_ticker": "KXNBAGAME-26DEC07MIAIND", "event_title": "Miami vs Indiana", "league": "nba"}
    ev, note = matching.match_event(m, EVENTS, TEAMS)
    assert ev == "espn:nba:1"


def test_match_event_with_alias():
    # Kalshi usa SAS; ESPN usa SA
    m = {"event_ticker": "KXNBAGAME-26DEC13LACSAS", "event_title": "Los Angeles C vs San Antonio", "league": "nba"}
    ev, _ = matching.match_event(m, EVENTS, TEAMS)
    assert ev == "espn:nba:2"


def test_match_event_none():
    m = {"event_ticker": "KXNBAGAME-26DEC20BOSNYK", "event_title": "Boston vs New York", "league": "nba"}
    assert matching.match_event(m, EVENTS, TEAMS)[0] is None


def test_match_team_and_player():
    m = {"ticker": "KXNBASPREAD-26DEC07MIAIND-IND28", "subject_name": "Indiana", "league": "nba"}
    assert matching.match_team(m, EVENTS[0], TEAMS) == "espn:nba:11"
    players = {"espn:nba:11": [{"id": "p1", "name": "Tyrese Haliburton"}, {"id": "p2", "name": "Pascal Siakam"}]}
    pid, _ = matching.match_player({"subject_name": "Tyrese Haliburton"}, EVENTS[0], players)
    assert pid == "p1"
    pid, _ = matching.match_player({"subject_name": "Nadie Conocido"}, EVENTS[0], players)
    assert pid is None


def test_soccer_short_names():
    # Casos reales que fallaban (dic-2026): nombres cortos de Kalshi vs nombres completos de ESPN
    teams = {
        "a": {"id": "a", "abbr": "DOR", "location": "Borussia Dortmund", "name": "Borussia Dortmund", "display_name": "Borussia Dortmund"},
        "b": {"id": "b", "abbr": "INT", "location": "Internazionale", "name": "Internazionale", "display_name": "Internazionale"},
        "c": {"id": "c", "abbr": "RAY", "location": "Rayo Vallecano", "name": "Rayo Vallecano", "display_name": "Rayo Vallecano"},
        "d": {"id": "d", "abbr": "ATH", "location": "Athletic Club", "name": "Athletic Club", "display_name": "Athletic Club"},
    }
    events = [{"id": "e1", "start_time": "2026-12-09T20:00Z", "home_team_id": "a", "away_team_id": "b"},
              {"id": "e2", "start_time": "2026-12-09T19:00Z", "home_team_id": "c", "away_team_id": "d"}]
    m1 = {"event_ticker": "KXUCLGAME-26DEC09BVBINT", "event_title": "Dortmund vs Inter", "league": "ucl"}
    m2 = {"event_ticker": "KXLALIGAGAME-26DEC09VALBIL", "event_title": "Vallecano vs Bilbao", "league": "laliga"}
    assert matching.match_event(m1, events, teams)[0] == "e1"
    assert matching.match_event(m2, events, teams)[0] == "e2"


def test_norm():
    assert matching.norm("Luka Dončić") == "luka doncic"
    assert matching.norm("Kenneth Walker III") == "kenneth walker"


# ---------------- ESPN
def test_parse_nba_stat_line():
    keys = ["minutes", "points", "fieldGoalsMade-fieldGoalsAttempted", "threePointFieldGoalsMade-threePointFieldGoalsAttempted",
            "freeThrowsMade-freeThrowsAttempted", "rebounds", "assists", "turnovers", "steals", "blocks",
            "offensiveRebounds", "defensiveRebounds", "fouls", "plusMinus"]
    vals = ["36", "32", "14-24", "3-6", "1-1", "2", "0", "3", "0", "0", "1", "1", "3", "-6"]
    s = {}
    espn.parse_stat_block(keys, vals, "stats", s)
    espn.derive("nba", s)
    assert (s["pts"], s["reb"], s["ast"], s["3pm"], s["min"]) == (32, 2, 0, 3, 36)
    assert s["fieldGoalsAttempted"] == 24 and s["plusMinus"] == -6


def test_parse_nfl_td_and_time():
    s = {}
    espn.parse_stat_block(["rushingAttempts", "rushingYards", "rushingTouchdowns"], ["20", "60", "1"], "rushing", s)
    espn.parse_stat_block(["receptions", "receivingYards", "receivingTouchdowns"], ["2", "15", "1"], "receiving", s)
    espn.derive("nfl", s)
    assert s["td"] == 2 and s["rush_yds"] == 60 and s["rec"] == 2
    assert espn._f("18:30") == 18.5 and espn._f("--") is None


# ---------------- MLB / liquidación
def test_innings_to_outs():
    assert mlb._ip_to_outs("4.2") == 14
    assert mlb._ip_to_outs("6.0") == 18


def test_settlement():
    assert settle.outcome("yes", "yes") == "won"
    assert settle.outcome("no", "yes") == "lost"
    assert settle.outcome("yes", "") is None
    assert settle.outcome("yes", "void") == "void"
    assert settle.profit("won", 0.71, 0.02) == 0.27
    assert settle.profit("lost", 0.71, 0.02) == -0.73
