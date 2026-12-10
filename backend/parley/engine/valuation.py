"""Probabilidad -> valor esperado -> semáforo, para un contrato exacto de Kalshi.

EV por contrato = p(lado) - precio de compra (ask) - comisión estimada.
Nunca se usa el último precio negociado como precio de entrada.
"""
from __future__ import annotations

from dataclasses import dataclass, field

import numpy as np

from .. import kalshi
from .common import logit, sigmoid, strike_prob, wilson_interval

TEAM_TYPES = {"moneyline", "spread", "total", "btts"}
OUT_STATUSES = {"out", "injured reserve", "suspension", "suspended", "doubtful"}
UNCERTAIN_STATUSES = {"questionable", "day-to-day", "probable", "game time decision"}


@dataclass
class Evaluation:
    market: dict
    side: str
    p_model_raw: float          # probabilidad del modelo propio para el lado elegido
    p_final: float              # tras la calibración validada (si existe); si no, = raw
    p_low: float
    p_high: float
    ask: float | None
    bid: float | None
    depth: float | None
    fee: float
    ev: float | None
    light: str
    reasons: list[str] = field(default_factory=list)      # por qué no es VERDE / por qué es ROJO
    passed: list[str] = field(default_factory=list)       # criterios cumplidos
    validated: bool = False
    model_name: str = ""
    model_version: str = ""
    indicator: np.ndarray | None = None                   # muestras booleanas del lado elegido (para correlación)
    sim_key: str | None = None                            # misma clave = misma simulación (mismo partido)
    explanation: dict = field(default_factory=dict)
    summary: str = ""
    confidence: str | None = None                          # alta · media · baja · insuficiente (fiabilidad, no probabilidad)
    confidence_reasons: list[str] = field(default_factory=list)

    @property
    def reject_reason(self) -> str | None:
        return "; ".join(self.reasons) if self.light == "red" else None


def team_indicator(m: dict, home_id: str, hs: np.ndarray, as_: np.ndarray) -> np.ndarray | None:
    """Muestras booleanas de 'el contrato SÍ se cumple' a partir de marcadores simulados."""
    mt = m["market_type"]
    st, fl, cap = m.get("strike_type"), m.get("floor_strike"), m.get("cap_strike")
    if mt == "total":
        v = hs + as_
    elif mt == "btts":
        return (hs > 0) & (as_ > 0)
    else:
        subj = m.get("matched_team_id")
        if not subj:
            from ..matching import norm
            if mt == "moneyline" and norm(m.get("subject_name")) in ("tie", "draw"):
                return hs == as_
            return None
        margin = (hs - as_) if subj == home_id else (as_ - hs)
        if mt == "moneyline":
            return margin > 0
        v = margin
    if fl is None and cap is None:
        return None
    p_vals = v
    st = (st or "greater").lower()
    if st in ("greater", "above"):
        return p_vals > fl
    if st in ("greater_or_equal", "at_least"):
        return p_vals >= fl
    if st in ("less", "below"):
        return p_vals < cap
    if st == "less_or_equal":
        return p_vals <= cap
    if st == "between":
        return (p_vals >= fl) & (p_vals <= cap)
    return None


def calibrate(p_raw: float, p_market_mid: float | None, cal: dict | None) -> float:
    """Calibración apilada validada fuera de muestra: logit p = a + b·logit(modelo) + c·logit(mercado)."""
    if not cal:
        return p_raw
    x = cal.get("a", 0) + cal.get("b", 1) * logit(p_raw)
    if cal.get("c") and p_market_mid is not None:
        x = x + cal["c"] * logit(p_market_mid)
    elif cal.get("c"):
        return p_raw  # sin precio de mercado no se puede aplicar la calibración validada
    return float(sigmoid(x))


def evaluate(m: dict, p_yes_raw: float, n_sims: int, th: dict, validated: bool, cal: dict | None,
             issues: list[str], pending: list[str], indicator_yes: np.ndarray | None = None) -> Evaluation:
    mult = float(m.get("fee_multiplier") or 1)
    mid = None
    if m.get("yes_bid") is not None and m.get("yes_ask") is not None:
        mid = (m["yes_bid"] + m["yes_ask"]) / 2
    p_yes = calibrate(p_yes_raw, mid, cal if validated else None)
    options = []
    for side in ("yes", "no"):
        ask = m.get("yes_ask") if side == "yes" else m.get("no_ask")
        bid = m.get("yes_bid") if side == "yes" else m.get("no_bid")
        depth = m.get("yes_ask_size") if side == "yes" else m.get("no_ask_size")
        p = p_yes if side == "yes" else 1 - p_yes
        raw = p_yes_raw if side == "yes" else 1 - p_yes_raw
        fee = kalshi.fee_per_contract(ask, mult) if ask else 0.0
        ev = (p - ask - fee) if ask else None
        options.append((ev if ev is not None else -9, side, p, raw, ask, bid, depth, fee))
    ev, side, p, raw, ask, bid, depth, fee = max(options)
    ev = None if ev == -9 else ev
    lo, hi = wilson_interval(p, min(n_sims, 400))  # incertidumbre de modelo, no solo de simulación
    reasons, passed = [], []
    red = False
    if ask is None:
        reasons.append("sin oferta de venta en Kalshi")
        red = True
    elif ev is None or ev < th["yellow_min_ev"]:
        reasons.append(f"valor esperado {0 if ev is None else ev*100:+.1f}¢ < {th['yellow_min_ev']*100:.0f}¢ mínimo")
        red = True
    else:
        (passed if ev >= th["green_min_ev"] else reasons).append(f"valor esperado {ev*100:+.1f}¢ (mínimo VERDE {th['green_min_ev']*100:.0f}¢)")
    if depth is not None and depth < th["min_depth_contracts"]:
        reasons.append(f"liquidez baja: {int(depth)} contratos al precio")
        if depth < th["min_depth_contracts"] / 5:
            red = True
    elif depth is not None:
        passed.append(f"liquidez: {int(depth)} contratos al precio")
    if ask is not None and bid is not None:
        spread = ask - bid
        if spread > th["max_spread"]:
            reasons.append(f"spread amplio ({spread*100:.0f}¢)")
            if spread > 2 * th["max_spread"]:
                red = True
        else:
            passed.append(f"spread {spread*100:.0f}¢")
    for i in issues:
        reasons.append(i)
        if i.startswith(("BAJA:", "Minutos inestables")):
            red = True
    for pnd in pending:
        reasons.append(pnd)
    gap_max = th.get("max_unvalidated_gap")
    if not validated and gap_max is not None and mid is not None and abs(p_yes - mid) > gap_max:
        # En el backtest real el precio de Kalshi es más preciso que el modelo: una discrepancia grande
        # de un modelo sin validar es mucho más probable que sea un error del modelo que una oportunidad.
        reasons.append(f"el modelo (no validado) difiere {abs(p_yes - mid)*100:.0f} puntos del mercado "
                       f"(máximo {gap_max*100:.0f}): se trata como posible error del modelo, no como valor")
        red = True
    if th.get("require_validated_model_for_green") and not validated:
        reasons.append("modelo no validado contra el mercado para este tipo de contrato")
    else:
        passed.append("modelo validado contra precios históricos de Kalshi")
    light = "red" if red else ("green" if not reasons else "yellow")
    ind = None
    if indicator_yes is not None:
        ind = indicator_yes if side == "yes" else ~indicator_yes
    conf, why = confidence_level(validated, ask, issues, pending, None if mid is None else abs(p_yes - mid), gap_max)
    return Evaluation(market=m, side=side, p_model_raw=raw, p_final=p, p_low=lo, p_high=hi, ask=ask, bid=bid,
                      depth=depth, fee=fee, ev=ev, light=light, reasons=reasons, passed=passed, validated=validated,
                      indicator=ind, confidence=conf, confidence_reasons=why)


CONFIDENCE_ORDER = {"alta": 3, "media": 2, "baja": 1, "insuficiente": 0}


def confidence_level(validated: bool, ask, issues: list[str], pending: list[str], gap: float | None,
                     gap_max: float | None) -> tuple[str, list[str]]:
    """Cuánto nos fiamos de la estimación (no lo probable que es el evento). Sin porcentajes inventados: se decide
    con hechos comprobables — validación fuera de muestra contra el mercado, datos esenciales disponibles,
    dudas pendientes (lesiones, minutos) y discrepancia con el precio cuando el modelo no está validado."""
    hard = [i for i in issues if i.startswith("BAJA:")]
    if ask is None or hard:
        return "insuficiente", hard or ["sin precio de compra en Kalshi"]
    soft = [i for i in issues if not i.startswith("BAJA:")]
    why = []
    if validated:
        why.append("modelo validado fuera de muestra contra precios reales de Kalshi")
    else:
        why.append("modelo aún sin validar contra el mercado para este tipo de contrato")
    why += soft + pending
    big_gap = (not validated and gap is not None and gap_max is not None and gap > gap_max)
    if big_gap:
        why.append(f"discrepancia de {gap*100:.0f} puntos con el mercado sin validación que la respalde")
    if validated and not soft and not pending:
        return "alta", why
    if not big_gap and len(soft) + len(pending) <= 1 and not any(x.startswith("Minutos inestables") for x in soft):
        return "media", why
    return "baja", why


def injury_flags(injuries: list[dict], team_ids: set[str], player_id: str | None, player_name: str | None,
                 key_players: dict[str, str]) -> tuple[list[str], list[str], list[dict]]:
    """(problemas, pendientes, lista para mostrar). key_players: id -> nombre de jugadores importantes del partido."""
    from ..matching import norm
    issues, pending, shown = [], [], []
    for inj in injuries:
        if inj.get("team_id") not in team_ids and inj.get("player_id") != player_id:
            continue
        st = (inj.get("status") or "").lower()
        certainty = "confirmed" if st in OUT_STATUSES else "unknown"
        shown.append({"player": inj["player_name"], "team": inj.get("team_id", "").split(":")[-1], "status": inj.get("status"),
                      "certainty": certainty, "source": inj.get("source"), "as_of": inj.get("reported_at")})
        is_subject = (player_id and inj.get("player_id") == player_id) or (player_name and norm(inj["player_name"]) == norm(player_name))
        if is_subject:
            if st in OUT_STATUSES:
                issues.append(f"BAJA: {inj['player_name']} figura como {inj.get('status')}")
            elif st in UNCERTAIN_STATUSES:
                pending.append(f"{inj['player_name']} en duda ({inj.get('status')})")
        elif inj.get("player_id") in key_players and st in UNCERTAIN_STATUSES:
            pending.append(f"jugador importante en duda: {inj['player_name']} ({inj.get('status')})")
    return issues, pending, shown
