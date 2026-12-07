"""Selección del parley de dos patas con detector de correlación.

Reglas:
* Solo patas VERDES.
* Mismo partido y misma simulación (mercados de equipo del mismo partido): probabilidad conjunta exacta
  a partir de las muestras simuladas conjuntamente -> la correlación queda incorporada.
* Mismo partido pero modelos distintos (jugador + equipo, dos jugadores): la dependencia no se puede estimar
  de forma fiable con los datos disponibles -> la combinación se DESCARTA.
* Partidos distintos: se asume independencia (eventos separados, sin jugadores compartidos) y se indica.
* Cuota combinada ilustrativa = 1/(ask1·ask2) dentro del rango configurado; se prefiere la cercana a 2.00.
"""
from __future__ import annotations

from dataclasses import dataclass
from itertools import combinations

import numpy as np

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
    if a.market["event_ticker"] == b.market["event_ticker"] and a.market["market_type"] == b.market["market_type"] == "moneyline":
        return None, "resultados excluyentes del mismo partido"
    decimal = 1 / (a.ask * b.ask)
    if not (rules["min_decimal"] <= decimal <= rules["max_decimal"]):
        return None, f"cuota combinada {decimal:.2f} fuera del rango {rules['min_decimal']}–{rules['max_decimal']}"
    same_event = _event_of(a) == _event_of(b)
    if same_event:
        if a.sim_key and a.sim_key == b.sim_key and a.indicator is not None and b.indicator is not None:
            ia, ib = a.indicator, b.indicator
            raw_joint = float(np.mean(ia & ib))
            pa, pb = float(ia.mean()), float(ib.mean())
            # Mantener la calibración marginal validada: escalar por el cociente final/bruto de cada pata
            scale = (a.p_final / max(pa, 1e-6)) * (b.p_final / max(pb, 1e-6))
            joint = min(raw_joint * scale, min(a.p_final, b.p_final))
            denom = np.sqrt(pa * (1 - pa) * pb * (1 - pb))
            corr = float((raw_joint - pa * pb) / denom) if denom > 0 else 0.0
            method = "joint_simulation"
            note = f"mismo partido: probabilidad conjunta simulada (correlación {corr:+.2f})"
        else:
            return None, "mismo partido con modelos distintos: correlación no estimable de forma fiable"
    else:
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


def select(evals: list[Evaluation], rules: dict, max_alternatives: int = 6) -> tuple[ParlayChoice | None, list[dict]]:
    greens = sorted([e for e in evals if e.light == "green" and e.ask], key=lambda e: -(e.ev or 0))[:60]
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
    for e in sorted([e for e in evals if e.light != "green" and e.ev is not None], key=lambda e: -e.ev)[:max_alternatives]:
        alternatives.append({"label": f"{e.market.get('subject_name') or e.market['event_title']} · {e.market['title']}",
                             "ticker": e.market["ticker"], "reason_rejected": "; ".join(e.reasons) or "sin valor suficiente"})
    for r in rejected[:max_alternatives]:
        alternatives.append({"label": f"{r['a'].market['title']} + {r['b'].market['title']}",
                             "ticker": f"{r['a'].market['ticker']} + {r['b'].market['ticker']}", "reason_rejected": r["why"]})
    return best, alternatives
