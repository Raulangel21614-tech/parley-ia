"""Selección del parley de dos patas con detector de correlación.

Reglas:
* Primero solo patas VERDES. Si no hay combinación VERDE, el "parlay mínimo del día" (decisión del
  usuario: al menos un parlay al día siempre que salga del análisis) admite patas AMARILLAS con valor
  esperado positivo; nunca ROJAS, y el valor conjunto tiene que seguir siendo positivo.
* Nunca se repite partido, equipo ni jugador: las dos patas son de partidos distintos y de equipos
  distintos (decisión del usuario: nada de equipos ni jugadas duplicadas).
* Partidos distintos: se asume independencia (eventos separados, sin jugadores compartidos) y se indica.
* Cuota combinada ilustrativa = 1/(ask1·ask2) dentro del rango configurado; se prefiere la cercana a 2.00.
"""
from __future__ import annotations

from dataclasses import dataclass
from itertools import combinations

from .valuation import Evaluation


@dataclass
class ParlayChoice:
    a: Evaluation
    b: Evaluation
    joint: float
    joint_low: float
    joint_high: float
    method: str
    correlation: float | None
    note: str
    decimal: float
    joint_ev: float
    score: float


def _event_of(e: Evaluation) -> str:
    return e.market.get("matched_event_id") or ""


def pair(a: Evaluation, b: Evaluation, rules: dict) -> tuple[ParlayChoice | None, str]:
    if a.market["ticker"] == b.market["ticker"]:
        return None, "mismo contrato"
    if a.market["event_ticker"] == b.market["event_ticker"] or (_event_of(a) and _event_of(a) == _event_of(b)):
        return None, "mismo partido: no se repiten equipos ni jugadas"
    ta, tb = a.market.get("matched_team_id"), b.market.get("matched_team_id")
    if ta and ta == tb:
        return None, "mismo equipo en las dos selecciones"
    pa_, pb_ = a.market.get("matched_player_id"), b.market.get("matched_player_id")
    if pa_ and pa_ == pb_:
        return None, "mismo jugador en las dos selecciones"
    decimal = 1 / (a.ask * b.ask)
    if not (rules["min_decimal"] <= decimal <= rules["max_decimal"]):
        return None, f"cuota combinada {decimal:.2f} fuera del rango {rules['min_decimal']}–{rules['max_decimal']}"
    joint = a.p_final * b.p_final
    corr = None
    method = "independent_different_events"
    note = "partidos distintos sin jugadores compartidos: independencia razonable (no medida)"
    lo = a.p_low * b.p_low if method.startswith("independent") else max(0.0, joint - (a.p_final - a.p_low) - (b.p_final - b.p_low))
    hi = min(1.0, a.p_high * b.p_high) if method.startswith("independent") else min(1.0, joint + (a.p_high - a.p_final) + (b.p_high - b.p_final))
    joint_ev = joint * decimal - 1
    if joint_ev <= 0:
        return None, f"valor conjunto negativo ({joint_ev*100:+.1f}%)"
    score = joint_ev - 0.10 * abs(decimal - rules["target_decimal"]) + 0.02 * min(a.ev, b.ev) * 10
    return ParlayChoice(a, b, joint, lo, hi, method, corr, note, decimal, joint_ev, score), "ok"


def select(evals: list[Evaluation], rules: dict, max_alternatives: int = 6,
           lights: tuple[str, ...] = ("green",)) -> tuple[ParlayChoice | None, list[dict]]:
    # Solo confianza alta o media puede formar el parley; la baja se muestra como alternativa informativa
    greens = sorted([e for e in evals if e.light in lights and e.light != "red" and e.ask and (e.ev or 0) > 0
                     and e.confidence not in ("baja", "insuficiente")],
                    key=lambda e: -(e.ev or 0))[:60]
    best, rejected = None, []
    for a, b in combinations(greens, 2):
        c, why = pair(a, b, rules)
        if c is None:
            rejected.append({"a": a, "b": b, "why": why})
            continue
        if best is None or c.score > best.score:
            if best is not None:
                rejected.append({"a": best.a, "b": best.b, "why": f"puntuación inferior ({best.score:.3f} < {c.score:.3f})"})
            best = c
        else:
            rejected.append({"a": a, "b": b, "why": f"puntuación inferior ({c.score:.3f} < {best.score:.3f})"})
    alternatives = []
    # Alternativas individuales relevantes descartadas (las mejores no verdes)
    for e in sorted([e for e in evals if e.light not in lights and e.ev is not None], key=lambda e: -e.ev)[:max_alternatives]:
        alternatives.append({"label": f"{e.market.get('subject_name') or e.market['event_title']} · {e.market['title']}",
                             "ticker": e.market["ticker"], "reason_rejected": "; ".join(e.reasons) or "sin valor suficiente"})
    for r in rejected[:max_alternatives]:
        alternatives.append({"label": f"{r['a'].market['title']} + {r['b'].market['title']}",
                             "ticker": f"{r['a'].market['ticker']} + {r['b'].market['ticker']}", "reason_rejected": r["why"]})
    return best, alternatives
