"""Recolector ESPN (JSON público, no oficial ni documentado: puede cambiar sin aviso).

Kalshi indica ESPN como fuente de liquidación de muchos mercados deportivos (p. ej. KXNBAPTS),
por lo que es la referencia más coherente para estadísticas de jugadores.
Endpoints verificados (dic-2026):
  /apis/site/v2/sports/{path}/scoreboard?dates=YYYYMMDD
  /apis/site/v2/sports/{path}/summary?event={id}   (boxscore por jugador con `keys` estables)
  /apis/site/v2/sports/{path}/injuries
"""
from __future__ import annotations

import logging
import re
from datetime import date, datetime, timezone

from .http import get_json
from .leagues import LEAGUES

log = logging.getLogger(__name__)
BASE = "https://site.api.espn.com/apis/site/v2/sports"


def _f(v) -> float | None:
    if v is None:
        return None
    s = str(v).strip()
    if s in ("", "--", "-"):
        return None
    if re.fullmatch(r"\d+:\d{2}", s):  # "18:34" -> minutos
        m, sec = s.split(":")
        return round(int(m) + int(sec) / 60, 2)
    try:
        return float(s.replace("+", ""))
    except ValueError:
        return None


def parse_stat_block(keys: list[str], values: list[str], cat: str, out: dict) -> None:
    """Convierte las columnas de ESPN en un dict numérico. Claves compuestas 'a-b' o 'a/b' con valores '14-24'."""
    for k, v in zip(keys or [], values or []):
        parts_k = re.split(r"[-/]", k) if ("-" in k or "/" in k) else [k]
        parts_v = re.split(r"[-/]", str(v)) if len(parts_k) > 1 else [v]
        for kk, vv in zip(parts_k, parts_v):
            name = kk if kk not in out else f"{cat}_{kk}"
            out[name] = _f(vv)


def derive(league: str, s: dict) -> dict:
    """Añade las claves estándar que usan los mercados de Kalshi (stat_key en config.yaml)."""
    g = lambda *ks: sum((s.get(k) or 0) for k in ks)
    if league in ("nba", "wnba"):
        s.update({"pts": s.get("points"), "reb": s.get("rebounds"), "ast": s.get("assists"),
                  "3pm": s.get("threePointFieldGoalsMade"), "min": s.get("minutes")})
    elif league == "nfl":
        s.update({"pass_yds": s.get("passingYards"), "rec_yds": s.get("receivingYards"), "rec": s.get("receptions"),
                  "rush_yds": s.get("rushingYards"),
                  "td": g("rushingTouchdowns", "receivingTouchdowns", "kickReturnTouchdowns", "puntReturnTouchdowns")})
    elif league == "nhl":
        s.update({"goals": s.get("goals"), "assists": s.get("assists"), "pts": g("goals", "assists"),
                  "shots": s.get("shotsTotal"), "min": s.get("timeOnIce")})
    return s


def _status(comp: dict) -> tuple[str, str]:
    t = (comp.get("status") or {}).get("type") or {}
    name, state = t.get("name", ""), t.get("state", "")
    if "POSTPONED" in name:
        st = "postponed"
    elif "CANCELED" in name or "CANCELLED" in name:
        st = "canceled"
    elif state == "post":
        st = "final"
    elif state == "in":
        st = "in_progress"
    else:
        st = "scheduled"
    return st, t.get("detail") or t.get("shortDetail") or ""


def scoreboard(league: str, day: date) -> tuple[list[dict], list[dict]]:
    """Eventos y equipos de un día. Devuelve (sport_events, teams)."""
    L = LEAGUES[league]
    if L["sport"] == "mma":
        return mma_scoreboard(league, day.strftime("%Y%m%d"))
    data = get_json(f"{BASE}/{L['path']}/scoreboard", {"dates": day.strftime("%Y%m%d"), "limit": 500})
    events, teams = [], {}
    for ev in data.get("events", []):
        comp = (ev.get("competitions") or [{}])[0]
        home = away = None
        for c in comp.get("competitors", []):
            t = c.get("team") or {}
            tid = f"espn:{league}:{t.get('id')}"
            teams[tid] = {"id": tid, "league": league, "abbr": t.get("abbreviation"), "location": t.get("location"),
                          "name": t.get("name"), "display_name": t.get("displayName"),
                          "logo_url": t.get("logo"), "updated_at": datetime.now(timezone.utc).isoformat()}
            entry = (tid, _int(c.get("score")))
            if c.get("homeAway") == "home":
                home = entry
            else:
                away = entry
        st, detail = _status(comp)
        season = ev.get("season") or {}
        events.append({
            "id": f"espn:{league}:{ev['id']}", "source": "espn", "league": league, "sport": L["sport"],
            "season": season.get("year"), "season_type": str(season.get("type") or ""),
            "start_time": ev.get("date"), "status": st, "status_detail": detail,
            "home_team_id": home[0] if home else None, "away_team_id": away[0] if away else None,
            "home_score": home[1] if home and st != "scheduled" else None,
            "away_score": away[1] if away and st != "scheduled" else None,
            "venue": ((comp.get("venue") or {}).get("fullName")), "neutral_site": comp.get("neutralSite"),
            "extra": {"period": (comp.get("status") or {}).get("period"),
                      "clock": (comp.get("status") or {}).get("displayClock")},
            "updated_at": datetime.now(timezone.utc).isoformat(),
        })
    return events, list(teams.values())


# ---------------------------------------------------------------- MMA (UFC)
# Verificado (dic-2026): /mma/ufc/scoreboard?dates=YYYYMMDD o ?dates=YYYY (año completo). Cada evento es una
# velada con varias "competitions" (peleas); cada competidor es un atleta con `order` (1 = esquina listada
# primero), `winner` y su récord. El perfil (fecha de nacimiento, alcance, altura) está en
# sports.core.api.espn.com/v2/sports/mma/athletes/{id}.
CORE = "https://sports.core.api.espn.com/v2/sports"
HEADSHOT = "https://a.espncdn.com/i/headshots/mma/players/full/{id}.png"  # patrón de ESPN; si falta, la app muestra iniciales
_METHOD = {"kotko": "KO/TKO", "ko": "KO/TKO", "tko": "KO/TKO", "submission": "Sumisión", "decision": "Decisión"}


def _method(comp: dict) -> str | None:
    for d in comp.get("details") or []:
        txt = ((d.get("type") or {}).get("text") or "")
        if "winner" in txt.lower():
            last = txt.split()[-1].lower()
            return _METHOD.get(last, txt.replace("Unofficial Winner", "").strip() or None)
    return None


def mma_scoreboard(league: str, dates: str) -> tuple[list[dict], list[dict]]:
    """Una fila de sport_events por PELEA y una de teams por PELEADOR. Marcador: ganador 1, perdedor 0
    (empate o sin resultado: sin marcador, no cuenta para el modelo)."""
    L = LEAGUES[league]
    data = get_json(f"{BASE}/{L['path']}/scoreboard", {"dates": dates, "limit": 1000})
    now = datetime.now(timezone.utc).isoformat()
    events, fighters = [], {}
    for ev in data.get("events", []):
        for comp in ev.get("competitions") or []:
            cs = sorted(comp.get("competitors") or [], key=lambda c: c.get("order") or 9)
            if len(cs) != 2 or not all(c.get("id") for c in cs):
                continue
            ids = []
            for c in cs:
                a = c.get("athlete") or {}
                fid = f"espn:{league}:{c['id']}"
                ids.append(fid)
                name = a.get("displayName") or a.get("fullName") or "?"
                fighters[fid] = {"id": fid, "league": league, "abbr": None, "location": None,
                                 "name": name.split()[-1], "display_name": name,
                                 "logo_url": HEADSHOT.format(id=c["id"]), "updated_at": now}
            st, detail = _status(comp)
            wins = [bool(c.get("winner")) for c in cs]
            decided = st == "final" and wins.count(True) == 1
            status = comp.get("status") or {}
            events.append({
                "id": f"espn:{league}:{comp['id']}", "source": "espn", "league": league, "sport": L["sport"],
                "season": (ev.get("season") or {}).get("year"), "season_type": "",
                "start_time": comp.get("date") or comp.get("startDate") or ev.get("date"),
                "status": st, "status_detail": detail,
                "home_team_id": ids[0], "away_team_id": ids[1],
                "home_score": (1 if wins[0] else 0) if decided else None,
                "away_score": (1 if wins[1] else 0) if decided else None,
                "venue": (comp.get("venue") or {}).get("fullName"), "neutral_site": True,
                "extra": {"card": ev.get("name"), "weight_class": (comp.get("type") or {}).get("abbreviation"),
                          "rounds": ((comp.get("format") or {}).get("regulation") or {}).get("periods"),
                          "method": _method(comp) if decided else None,
                          "end_round": status.get("period") if decided else None,
                          "end_clock": status.get("displayClock") if decided else None,
                          "records": {fid: next((r.get("summary") for r in (c.get("records") or []) if r.get("type") == "total"), None)
                                      for fid, c in zip(ids, cs)}},
                "boxscore_loaded": True,  # no hay boxscore por jugador que descargar
                "updated_at": now,
            })
    return events, list(fighters.values())


def fighter_profile(athlete_id: str) -> dict | None:
    """Fecha de nacimiento, alcance y altura (pulgadas) del peleador. None si ESPN no responde."""
    try:
        a = get_json(f"{CORE}/mma/athletes/{athlete_id}")
    except Exception as e:
        log.info("Perfil MMA %s no disponible: %s", athlete_id, e)
        return None
    return {"dob": a.get("dateOfBirth"), "reach": a.get("reach"), "height": a.get("height"),
            "stance": (a.get("stance") or {}).get("text")}


def _int(v):
    try:
        return int(float(v))
    except (TypeError, ValueError):
        return None


def boxscore(league: str, event: dict) -> tuple[list[dict], list[dict], list[dict]]:
    """(player_game_stats, team_game_stats, players) de un partido terminado."""
    L = LEAGUES[league]
    espn_id = event["id"].split(":")[-1]
    data = get_json(f"{BASE}/{L['path']}/summary", {"event": espn_id})
    box = data.get("boxscore") or {}
    gt = event["start_time"]
    home_id, away_id = event.get("home_team_id"), event.get("away_team_id")
    opp = {home_id: away_id, away_id: home_id}
    pstats: dict[str, dict] = {}
    players: dict[str, dict] = {}
    for team_block in box.get("players", []):
        tid = f"espn:{league}:{(team_block.get('team') or {}).get('id')}"
        for cat in team_block.get("statistics", []):
            cname = cat.get("name") or "stats"
            for a in cat.get("athletes", []):
                ath = a.get("athlete") or {}
                if not ath.get("id"):
                    continue
                pid = f"espn:{league}:{ath['id']}"
                row = pstats.setdefault(pid, {
                    "event_id": event["id"], "player_id": pid, "team_id": tid, "league": league, "game_time": gt,
                    "is_home": tid == home_id, "opponent_id": opp.get(tid), "starter": bool(a.get("starter")),
                    "did_not_play": bool(a.get("didNotPlay")), "minutes": None, "stats": {}})
                if a.get("stats"):
                    parse_stat_block(cat.get("keys") or [], a.get("stats"), cname, row["stats"])
                players[pid] = {"id": pid, "league": league, "name": ath.get("displayName") or ath.get("shortName") or "?",
                                "team_id": tid, "position": (ath.get("position") or {}).get("abbreviation"),
                                "headshot_url": (ath.get("headshot") or {}).get("href"),
                                "updated_at": datetime.now(timezone.utc).isoformat()}
    for row in pstats.values():
        derive(league, row["stats"])
        row["minutes"] = row["stats"].get("min") or row["stats"].get("minutes") or row["stats"].get("timeOnIce")
        if row["minutes"] in (None, 0) and not row["stats"]:
            row["did_not_play"] = True
    tstats = []
    for tb in box.get("teams", []):
        tid = f"espn:{league}:{(tb.get('team') or {}).get('id')}"
        st = {s.get("name"): _f(s.get("displayValue")) for s in tb.get("statistics", []) if s.get("name")}
        is_home = tid == home_id
        tstats.append({"event_id": event["id"], "team_id": tid, "league": league, "game_time": gt, "is_home": is_home,
                       "opponent_id": opp.get(tid),
                       "points_for": event.get("home_score") if is_home else event.get("away_score"),
                       "points_against": event.get("away_score") if is_home else event.get("home_score"),
                       "stats": st})
    return list(pstats.values()), tstats, list(players.values())


def injuries(league: str) -> list[dict]:
    L = LEAGUES[league]
    data = get_json(f"{BASE}/{L['path']}/injuries")
    now = datetime.now(timezone.utc).isoformat()
    out = {}
    for team in data.get("injuries", []):
        tid = f"espn:{league}:{team.get('id')}" if team.get("id") else None
        for inj in team.get("injuries", []):
            ath = inj.get("athlete") or {}
            name = ath.get("displayName")
            if not name:
                continue
            pid = None
            for link in ath.get("links", []) or []:
                m = re.search(r"/id/(\d+)", link.get("href", ""))
                if m:
                    pid = f"espn:{league}:{m.group(1)}"
                    break
            out[name] = {"league": league, "player_name": name, "player_id": pid, "team_id": tid,
                         "status": inj.get("status"), "detail": (inj.get("shortComment") or inj.get("longComment") or "")[:500],
                         "reported_at": inj.get("date"), "source": "ESPN injuries", "fetched_at": now}
    return list(out.values())
