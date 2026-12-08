"""Vincula cada contrato de Kalshi con el partido, equipo y jugador reales de nuestras fuentes.

Si la vinculación no es inequívoca, se deja sin vincular (y el motor no podrá recomendar ese contrato).
"""
from __future__ import annotations

import re
import unicodedata
from datetime import datetime, timedelta, timezone
from difflib import SequenceMatcher
from zoneinfo import ZoneInfo

from .kalshi import event_date_from_ticker
from .leagues import ESPN_TO_KALSHI_ABBR, KALSHI_NAME_ALIASES

ET = ZoneInfo("America/New_York")


def norm(s: str | None) -> str:
    s = unicodedata.normalize("NFKD", s or "").encode("ascii", "ignore").decode()
    s = re.sub(r"[^a-z0-9 ]", " ", s.lower())
    s = re.sub(r"\b(jr|sr|ii|iii|iv|fc|cf|sc|afc)\b", " ", s)
    return re.sub(r"\s+", " ", s).strip()


def kalshi_abbr(league: str, espn_abbr: str | None) -> str:
    a = (espn_abbr or "").upper()
    return ESPN_TO_KALSHI_ABBR.get(league, {}).get(a, a)


def event_codes(event_ticker: str) -> str:
    """KXNBAGAME-26DEC07MIAIND -> 'MIAIND'."""
    m = re.search(r"-\d{2}[A-Z]{3}\d{2}([A-Z0-9]+)$", event_ticker or "")
    return m.group(1) if m else ""


def title_sides(event_title: str | None) -> tuple[str, str] | None:
    """'Miami vs Indiana: Points' -> ('miami', 'indiana')."""
    t = (event_title or "").split(":")[0]
    parts = re.split(r"\s+(?:vs\.?|at|@|v)\s+", t, flags=re.I)
    return (norm(parts[0]), norm(parts[1])) if len(parts) == 2 else None


def team_score(side: str, team: dict) -> float:
    """Similitud entre un nombre de Kalshi ('los angeles c') y un equipo de nuestras fuentes."""
    cands = [team.get("location"), team.get("display_name"), team.get("name"), team.get("abbr"),
             f"{team.get('location') or ''} {(team.get('name') or '')[:1]}"]
    side = KALSHI_NAME_ALIASES.get(side, side)
    best = 0.0
    side_tokens = side.split()
    for c in cands:
        c = norm(c)
        if not c:
            continue
        if side == c:
            return 1.0
        best = max(best, SequenceMatcher(None, side, c).ratio())
        ctoks = c.split()
        # Nombre corto contenido en el largo: 'dortmund' ⊂ 'borussia dortmund', 'shakhtar' ⊂ 'shakhtar donetsk'
        if len(side) >= 4 and all(t in ctoks for t in side_tokens):
            best = max(best, 0.9)
        # Prefijo de una palabra: 'inter' -> 'internazionale'
        elif len(side) >= 5 and len(side_tokens) == 1 and any(t.startswith(side) for t in ctoks):
            best = max(best, 0.85)
    return best


# ---------------------------------------------------------------- MMA
# Kalshi y ESPN escriben distinto los nombres largos: "Roque Conceicao Moreira Junior" (Kalshi) frente a
# "Roque Conceição" (ESPN). Se comparan por palabras en común, sin acentos.
_FILLER = {"junior", "jr", "neto", "filho", "da", "de", "do", "dos", "das", "e"}
MMA_LEAGUES = {"ufc"}


def _name_tokens(s: str | None) -> list[str]:
    return [t for t in norm(s).split() if t not in _FILLER]


def fighter_score(a: str | None, b: str | None) -> float:
    ta, tb = _name_tokens(a), _name_tokens(b)
    if not ta or not tb:
        return 0.0
    if ta == tb:
        return 1.0
    shared = len(set(ta) & set(tb))
    ratio = SequenceMatcher(None, " ".join(ta), " ".join(tb)).ratio()
    if shared >= 2:
        return max(ratio, 0.95)
    if shared == 1 and min(len(ta), len(tb)) == 1:  # "Pereira" frente a "Alex Pereira"
        return max(ratio, 0.85)
    if shared == 1 and ta[-1] == tb[-1]:            # mismo apellido, nombre escrito distinto
        return max(ratio, 0.8)
    return ratio


def fight_sides(event_title: str | None) -> tuple[str, str] | None:
    """'335: Nilson Rojas vs Roque Conceicao Moreira Junior' -> ('Nilson Rojas', 'Roque Conceicao Moreira Junior')."""
    t = re.sub(r"^[^:]{0,40}:\s*", "", (event_title or "").strip())
    parts = re.split(r"\s+(?:vs\.?|v)\s+", t, flags=re.I)
    return (parts[0].strip(), parts[1].strip()) if len(parts) == 2 else None


def match_fight(market: dict, events: list[dict], teams: dict[str, dict]) -> tuple[str | None, str]:
    day = event_date_from_ticker(market["event_ticker"])
    sides = fight_sides(market.get("event_title"))
    if not day or not sides:
        return None, "sin fecha o sin nombres de los peleadores"
    cands = []
    for ev in events:
        local_day = datetime.fromisoformat(ev["start_time"].replace("Z", "+00:00")).astimezone(ET).date()
        if abs((local_day - day.date()).days) > 1:
            continue
        h = (teams.get(ev["home_team_id"]) or {}).get("display_name")
        a = (teams.get(ev["away_team_id"]) or {}).get("display_name")
        s = max(fighter_score(sides[0], h) + fighter_score(sides[1], a),
                fighter_score(sides[0], a) + fighter_score(sides[1], h)) / 2
        if s >= 0.8:
            cands.append((s, ev["id"]))
    if not cands:
        return None, "pelea no encontrada en ESPN"
    cands.sort(reverse=True)
    if len(cands) > 1 and cands[0][0] - cands[1][0] < 0.05:
        return None, "vinculación ambigua"
    return cands[0][1], f"peleadores ({cands[0][0]:.2f})"


def match_fighter(market: dict, event: dict, teams: dict[str, dict]) -> str | None:
    subj = market.get("subject_name")
    sc = sorted(((fighter_score(subj, (teams.get(t) or {}).get("display_name")), t)
                 for t in (event["home_team_id"], event["away_team_id"])), reverse=True)
    return sc[0][1] if sc[0][0] >= 0.8 and sc[0][0] - sc[1][0] >= 0.1 else None


def match_event(market: dict, events: list[dict], teams: dict[str, dict]) -> tuple[str | None, str]:
    """Devuelve (event_id, nota). `events`: partidos de la misma liga en fechas cercanas."""
    if market.get("league") in MMA_LEAGUES:
        return match_fight(market, events, teams)
    day = event_date_from_ticker(market["event_ticker"])
    if not day:
        return None, "sin fecha en el ticker"
    codes = event_codes(market["event_ticker"])
    sides = title_sides(market.get("event_title"))
    cands = []
    for ev in events:
        local_day = datetime.fromisoformat(ev["start_time"].replace("Z", "+00:00")).astimezone(ET).date()
        if abs((local_day - day.date()).days) > 1:
            continue
        h, a = teams.get(ev["home_team_id"]) or {}, teams.get(ev["away_team_id"]) or {}
        lg = market["league"]
        ha, aa = kalshi_abbr(lg, h.get("abbr")), kalshi_abbr(lg, a.get("abbr"))
        if codes and ha and aa and codes in (aa + ha, ha + aa):
            cands.append((2.0 + (local_day == day.date()), ev["id"], "códigos del ticker"))
            continue
        if sides:
            s1 = max(team_score(sides[0], h) + team_score(sides[1], a), team_score(sides[0], a) + team_score(sides[1], h)) / 2
            if s1 >= 0.8:
                cands.append((s1 + 0.01 * (local_day == day.date()), ev["id"], f"nombres ({s1:.2f})"))
    if not cands:
        return None, "partido no encontrado en las fuentes"
    cands.sort(reverse=True)
    if len(cands) > 1 and cands[0][0] - cands[1][0] < 0.05:
        return None, "vinculación ambigua"
    return cands[0][1], cands[0][2]


def match_team(market: dict, event: dict, teams: dict[str, dict]) -> str | None:
    """Para ganador/hándicap: qué equipo del partido es el sujeto del contrato."""
    if market.get("league") in MMA_LEAGUES:
        return match_fighter(market, event, teams)
    subj = norm(market.get("subject_name"))
    if not subj or subj in ("tie", "draw", "empate"):
        return None
    # El sufijo del ticker del mercado suele ser el código del equipo: ...-MIA, ...-IND28
    suffix = re.sub(r"\d+$", "", market["ticker"].rsplit("-", 1)[-1])
    best, best_id = 0.0, None
    for tid in (event["home_team_id"], event["away_team_id"]):
        t = teams.get(tid) or {}
        if suffix and kalshi_abbr(market["league"], t.get("abbr")) == suffix:
            return tid
        s = team_score(subj, t)
        if s > best:
            best, best_id = s, tid
    return best_id if best >= 0.8 else None


def match_player(market: dict, event: dict, players_by_team: dict[str, list[dict]]) -> tuple[str | None, str]:
    subj = norm(market.get("subject_name"))
    if not subj:
        return None, "sin nombre de jugador"
    pool = players_by_team.get(event["home_team_id"], []) + players_by_team.get(event["away_team_id"], [])
    exact = [p for p in pool if norm(p["name"]) == subj]
    if len(exact) == 1:
        return exact[0]["id"], "nombre exacto"
    if len(exact) > 1:
        return None, "varios jugadores con el mismo nombre"
    scored = sorted(((SequenceMatcher(None, subj, norm(p["name"])).ratio(), p["id"]) for p in pool), reverse=True)
    if scored and scored[0][0] >= 0.92 and (len(scored) == 1 or scored[0][0] - scored[1][0] > 0.05):
        return scored[0][1], f"nombre aproximado ({scored[0][0]:.2f})"
    return None, "jugador no encontrado en las plantillas recientes"
