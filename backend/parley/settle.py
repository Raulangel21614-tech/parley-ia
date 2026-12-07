"""Liquidación honesta de predicciones y vigilancia de precios.

* El resultado oficial es el `result` que publica Kalshi para ese contrato exacto.
* La ganancia teórica usa SIEMPRE el precio registrado al publicar (nunca uno posterior).
* La predicción original no se modifica; los cambios se anotan en prediction_updates.
"""
from __future__ import annotations

import logging
from datetime import datetime, timezone

from . import db, kalshi
from .settings import config

log = logging.getLogger(__name__)


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def outcome(side: str, kalshi_result: str | None) -> str | None:
    """'won' | 'lost' | 'void' | None (aún sin resultado)."""
    r = (kalshi_result or "").lower()
    if r in ("yes", "no"):
        return "won" if r == side else "lost"
    if r in ("void", "cancelled", "canceled"):
        return "void"
    return None


def profit(result: str, price_ask: float, fee: float) -> float:
    if result == "won":
        return round(1 - price_ask - fee, 4)
    if result == "lost":
        return round(-(price_ask + fee), 4)
    return 0.0


def _result_value(p: dict) -> float | None:
    """Valor real de la estadística del jugador (solo informativo; manda Kalshi)."""
    m = db.select("kalshi_markets", {"ticker": f"eq.{p['market_ticker']}", "select": "matched_event_id,matched_player_id,stat_key"}, limit=1)
    if not m or not m[0].get("matched_player_id") or not m[0].get("stat_key"):
        return None
    s = db.select("player_game_stats", {"event_id": f"eq.{m[0]['matched_event_id']}", "player_id": f"eq.{m[0]['matched_player_id']}",
                                        "select": "stats"}, limit=1)
    return (s[0]["stats"] or {}).get(m[0]["stat_key"]) if s else None


def settle_predictions() -> int:
    open_preds = db.select("predictions", {"result": "is.null", "select": "id,market_ticker,side,price_ask,fee_per_contract,market_type,current_status"})
    n = 0
    for p in open_preds:
        try:
            mk = kalshi.market(p["market_ticker"])
        except Exception as e:
            log.warning("No se pudo consultar %s: %s", p["market_ticker"], e)
            continue
        res = outcome(p["side"], mk.get("result"))
        if not res:
            continue
        fee = float(p.get("fee_per_contract") or 0)
        values = {"result": res, "settled_at": _now(), "updated_at": _now(), "current_status": "closed",
                  "profit_per_contract": profit(res, float(p["price_ask"]), fee)}
        if p["market_type"].startswith(("player_", "pitcher_", "batter_")):
            values["result_value"] = _result_value(p)
        db.update("predictions", {"id": f"eq.{p['id']}"}, values)
        db.insert("prediction_updates", [{"prediction_id": p["id"], "field": "result", "old_value": None, "new_value": res,
                                          "reason": f"Liquidado por Kalshi (result={mk.get('result')})"}])
        n += 1
    return n


def monitor_prices() -> int:
    """Marca como 'price_moved' las predicciones activas cuyo valor desaparece con el precio actual."""
    th = config()["light_thresholds"]
    active = db.select("predictions", {"current_status": "eq.active", "result": "is.null",
                                       "select": "id,market_ticker,side,price_ask,model_prob,fee_per_contract,event_start"})
    if not active:
        return 0
    tickers = sorted({p["market_ticker"] for p in active})
    markets = {}
    for i in range(0, len(tickers), 100):  # URL acotada; valores entre comillas (PostgREST)
        quoted = ",".join(f'"{t}"' for t in tickers[i:i + 100])
        markets.update({m["ticker"]: m for m in db.select("kalshi_markets", {"ticker": f"in.({quoted})"})})
    changed = 0
    for p in active:
        m = markets.get(p["market_ticker"])
        if not m:
            continue
        ask = m["yes_ask"] if p["side"] == "yes" else m["no_ask"]
        if ask is None:
            continue
        fee = kalshi.fee_per_contract(float(ask), float(m.get("fee_multiplier") or 1))
        ev_now = float(p["model_prob"]) - float(ask) - fee
        if abs(float(ask) - float(p["price_ask"])) >= 0.01 and ev_now < th["yellow_min_ev"]:
            db.update("predictions", {"id": f"eq.{p['id']}"}, {"current_status": "price_moved", "updated_at": _now()})
            db.insert("prediction_updates", [{"prediction_id": p["id"], "field": "price_ask",
                                              "old_value": str(p["price_ask"]), "new_value": str(ask),
                                              "reason": f"El valor esperado bajó a {ev_now*100:+.1f}¢ con el precio actual"}])
            changed += 1
    return changed
