"""Recolector MLB Stats API (statsapi.mlb.com): pública y gratuita, mantenida por la MLB.

Endpoints verificados:
  /api/v1/schedule?sportId=1&date=YYYY-MM-DD&hydrate=probablePitcher,team
  /api/v1/game/{gamePk}/boxscore
"""
from __future__ import annotations

from datetime import date, datetime, timezone

from .http import get_json

BASE = "https://statsapi.mlb.com/api/v1"
HEADSHOT = "https://img.mlbstatic.com/mlb-photos/image/upload/w_213,q_auto:best/v1/people/{id}/headshot/67/current"
LOGO = "https://www.mlbstatic.com/team-logos/{id}.svg"


def _ip_to_outs(ip) -> int | None:
    """'4.2' entradas -> 14 outs."""
    try:
        whole, _, frac = str(ip).partition(".")
        return int(whole) * 3 + int(frac or 0)
    except ValueError:
        return None


def scoreboard(day: date) -> tuple[list[dict], list[dict]]:
    data = get_json(f"{BASE}/schedule", {"sportId": 1, "date": day.isoformat(), "hydrate": "probablePitcher,team"})
    now = datetime.now(timezone.utc).isoformat()
    events, teams = [], {}
    for d in data.get("dates", []):
        for g in d.get("games", []):
            if g.get("gameType") not in ("R", "F", "D", "L", "W"):  # temporada regular y playoffs
                continue
            side = {}
            for k in ("home", "away"):
                t = (g["teams"][k].get("team") or {})
                tid = f"mlb:{t.get('id')}"
                teams[tid] = {"id": tid, "league": "mlb", "abbr": t.get("abbreviation"), "location": t.get("locationName"),
                              "name": t.get("clubName") or t.get("teamName"), "display_name": t.get("name"),
                              "logo_url": LOGO.format(id=t.get("id")), "updated_at": now}
                pp = g["teams"][k].get("probablePitcher") or {}
                side[k] = (tid, g["teams"][k].get("score"), {"id": f"mlb:{pp['id']}", "name": pp.get("fullName")} if pp.get("id") else None)
            st = g.get("status", {})
            abstract, detailed = st.get("abstractGameState"), st.get("detailedState", "")
            status = ("postponed" if "Postponed" in detailed else "canceled" if "Cancel" in detailed else
                      "final" if abstract == "Final" else "in_progress" if abstract == "Live" else "scheduled")
            events.append({
                "id": f"mlb:{g['gamePk']}", "source": "mlb", "league": "mlb", "sport": "baseball",
                "season": int(g.get("season")) if g.get("season") else None, "season_type": g.get("gameType"),
                "start_time": g.get("gameDate"), "status": status, "status_detail": detailed,
                "home_team_id": side["home"][0], "away_team_id": side["away"][0],
                "home_score": side["home"][1] if status != "scheduled" else None,
                "away_score": side["away"][1] if status != "scheduled" else None,
                "venue": (g.get("venue") or {}).get("name"), "neutral_site": None,
                "extra": {"probable_pitchers": {"home": side["home"][2], "away": side["away"][2]}},
                "updated_at": now,
            })
    return events, list(teams.values())


def boxscore(event: dict) -> tuple[list[dict], list[dict], list[dict]]:
    pk = event["id"].split(":")[1]
    data = get_json(f"{BASE}/game/{pk}/boxscore")
    now = datetime.now(timezone.utc).isoformat()
    gt = event["start_time"]
    pstats, tstats, players = [], [], []
    for k in ("home", "away"):
        tb = data["teams"][k]
        tid = event["home_team_id"] if k == "home" else event["away_team_id"]
        oid = event["away_team_id"] if k == "home" else event["home_team_id"]
        starters_p = tb.get("pitchers", [])[:1]
        for key, p in (tb.get("players") or {}).items():
            person = p.get("person") or {}
            if not person.get("id"):
                continue
            pid = f"mlb:{person['id']}"
            bat = (p.get("stats") or {}).get("batting") or {}
            pit = (p.get("stats") or {}).get("pitching") or {}
            if not bat and not pit:
                continue
            stats = {}
            if bat:
                stats.update({"ab": bat.get("atBats"), "h": bat.get("hits"), "hr": bat.get("homeRuns"), "r": bat.get("runs"),
                              "rbi": bat.get("rbi"), "bb": bat.get("baseOnBalls"), "k_bat": bat.get("strikeOuts"),
                              "tb": bat.get("totalBases"), "pa": bat.get("plateAppearances"),
                              "batting_order": int(p["battingOrder"]) if str(p.get("battingOrder", "")).isdigit() else None})
            if pit:
                stats.update({"so": pit.get("strikeOuts"), "outs": _ip_to_outs(pit.get("inningsPitched")),
                              "pitches": pit.get("numberOfPitches"), "er": pit.get("earnedRuns"), "bf": pit.get("battersFaced"),
                              "h_allowed": pit.get("hits"), "bb_allowed": pit.get("baseOnBalls")})
            pstats.append({"event_id": event["id"], "player_id": pid, "team_id": tid, "league": "mlb", "game_time": gt,
                           "is_home": k == "home", "opponent_id": oid,
                           "starter": person["id"] in starters_p or str(p.get("battingOrder", "")).endswith("00"),
                           "did_not_play": False, "minutes": None, "stats": stats})
            players.append({"id": pid, "league": "mlb", "name": person.get("fullName") or "?", "team_id": tid,
                            "position": (p.get("position") or {}).get("abbreviation"),
                            "headshot_url": HEADSHOT.format(id=person["id"]), "updated_at": now})
        ts = (tb.get("teamStats") or {})
        tstats.append({"event_id": event["id"], "team_id": tid, "league": "mlb", "game_time": gt, "is_home": k == "home",
                       "opponent_id": oid,
                       "points_for": event.get("home_score") if k == "home" else event.get("away_score"),
                       "points_against": event.get("away_score") if k == "home" else event.get("home_score"),
                       "stats": {"batting": ts.get("batting"), "pitching": ts.get("pitching")}})
    return pstats, tstats, players
