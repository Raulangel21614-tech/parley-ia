"""Integración backend ↔ base de datos contra la imitación local de Supabase (sin red externa).

Comprueba que lo que escribe el backend cabe en el esquema real (columnas, NOT NULL, CHECK, precisión),
el modelo de seguridad (clave anon solo lectura) y los flujos: liquidación, vigilancia de precios,
"no hay parley", publicación del parley, oportunidades en vivo y notificaciones.
"""
import re
from datetime import datetime, timedelta, timezone
from pathlib import Path

import numpy as np
import pytest
import requests

from parley import db, kalshi, settle, status
from parley.engine import runner
from parley.engine.valuation import Evaluation

from fake_supabase import ANON_KEY, SERVICE_KEY, FakeDB, parse_schema, start

ROOT = Path(__file__).resolve().parents[2]


@pytest.fixture()
def fake(monkeypatch):
    srv, store, url = start(0, FakeDB())
    monkeypatch.setenv("SUPABASE_URL", url)
    monkeypatch.setenv("SUPABASE_SERVICE_KEY", SERVICE_KEY)
    yield store, url
    srv.shutdown()


def anon(url, method, path, **kw):
    h = {"apikey": ANON_KEY, "Authorization": f"Bearer {ANON_KEY}", "Content-Type": "application/json"}
    return requests.request(method, f"{url}/rest/v1/{path}", headers=h, timeout=10, **kw)


# ------------------------------------------------------------------ esquema y seguridad
def test_schema_parsed():
    s = parse_schema()
    assert len(s) == 17
    assert s["predictions"]["cols"]["current_status"]["check"] == ["active", "price_moved", "invalidated", "closed"]
    assert s["player_game_stats"]["pk"] == ["event_id", "player_id"]
    assert s["candidates"]["cols"]["id"]["identity"]


def test_anon_is_read_only(fake):
    store, url = fake
    db.insert("parlays", [{"target_date": "2026-12-07", "status": "draft"}, {"target_date": "2026-12-07", "status": "no_parlay"}])
    r = anon(url, "GET", "parlays?select=*")
    assert r.status_code == 200 and [p["status"] for p in r.json()] == ["no_parlay"]       # el borrador no es público
    assert anon(url, "POST", "parlays", json={"target_date": "2026-12-07", "status": "published"}).status_code == 401
    assert anon(url, "PATCH", "settings?key=eq.parlay_rules", json={"value": {}}).status_code == 401
    assert anon(url, "DELETE", "predictions?id=eq.x").status_code == 401
    assert anon(url, "GET", "push_subscriptions?select=*").status_code == 401
    assert anon(url, "POST", "rpc/prune_old_data", json={}).status_code == 401
    # suscripción push solo por la función controlada y solo https
    assert anon(url, "POST", "rpc/push_subscribe", json={"p_endpoint": "http://x", "p_p256dh": "a", "p_auth": "b"}).status_code == 400
    assert anon(url, "POST", "rpc/push_subscribe", json={"p_endpoint": "https://push.example/1", "p_p256dh": "a", "p_auth": "b"}).status_code == 204
    assert len(store.data["push_subscriptions"]) == 1
    bad = requests.get(f"{url}/rest/v1/settings", headers={"apikey": "otra"}, timeout=10)
    assert bad.status_code == 401


def test_frontend_queries_match_schema(fake):
    """Cada columna y filtro que pide web/js/api.js existe en el esquema (con la clave anon)."""
    _, url = fake
    js = (ROOT / "web" / "js" / "api.js").read_text(encoding="utf-8")
    cols = re.search(r'PRED_LIST_COLS =\s*"([^"]+)"', js).group(1)
    since = "2026-12-01T00:00:00.000Z"
    for path in ["sources_status?select=*&order=source",
                 "parlays?select=*&order=created_at.desc&limit=1",
                 f"predictions?select={cols},explanation,sources,rules_text,light_reasons&parlay_id=eq.00000000-0000-0000-0000-000000000000&order=leg_index",
                 f"predictions?select={cols}&kind=eq.live&created_at=gte.{since}&order=created_at.desc&limit=50",
                 "candidates?select=run_id,run_at&order=run_at.desc&limit=1",
                 f"candidates?select=*&run_at=eq.{since}&order=ev_per_contract.desc.nullslast&limit=500",
                 f"predictions?select={cols}&kind=in.(parlay_leg,live)&result=not.is.null&order=settled_at.desc&limit=1000",
                 "parlays?select=id,created_at,target_date,status,combined_decimal,joint_prob&order=created_at.desc&limit=400",
                 "model_metrics?select=*&order=evaluated_at.desc&limit=200",
                 "settings?select=key,value",
                 "prediction_updates?select=*&prediction_id=eq.00000000-0000-0000-0000-000000000000&order=created_at"]:
        r = anon(url, "GET", path)
        assert r.status_code == 200, (path, r.text)


def test_status_report_and_type_checks(fake):
    store, _ = fake
    status.report("kalshi", "Kalshi", True, message="ok")
    status.report("kalshi", "Kalshi", False, error="caído")
    [row] = store.data["sources_status"]
    assert row["ok"] is False and row["last_error"] == "caído" and row["last_success"]  # conserva el último éxito
    with pytest.raises(db.DbError, match="overflow"):
        db.insert("parlays", [{"target_date": "2026-12-07", "status": "published", "joint_prob": 12.5}])
    with pytest.raises(db.DbError, match="check constraint"):
        db.insert("parlays", [{"target_date": "2026-12-07", "status": "ganador"}])
    with pytest.raises(db.DbError, match="column"):
        db.insert("parlays", [{"target_date": "2026-12-07", "status": "no_parlay", "inventada": 1}])


# ------------------------------------------------------------------ liquidación
def _pred(**kw):
    base = {"kind": "parlay_leg", "sport": "basketball", "competition": "NBA", "event_name": "A @ B",
            "subject_type": "team", "subject_name": "A", "market_ticker": "KXNBAGAME-26DEC07AB-A", "market_title": "A gana",
            "market_type": "moneyline", "side": "yes", "price_ask": 0.55, "fee_per_contract": 0.02, "model_prob": 0.62,
            "light": "green", "model_name": "team", "model_version": "1.0", "summary": "x"}
    base.update(kw)
    return base


def test_settlement_uses_kalshi_result_and_published_price(fake, monkeypatch):
    store, _ = fake
    db.insert("predictions", [_pred(), _pred(market_ticker="KX-2", side="no"), _pred(market_ticker="KX-3")])
    results = {"KXNBAGAME-26DEC07AB-A": "yes", "KX-2": "yes", "KX-3": ""}
    monkeypatch.setattr(kalshi, "market", lambda t: {"ticker": t, "result": results[t], "status": "finalized"})
    assert settle.settle_predictions() == 2
    by = {p["market_ticker"]: p for p in store.data["predictions"]}
    assert by["KXNBAGAME-26DEC07AB-A"]["result"] == "won" and by["KXNBAGAME-26DEC07AB-A"]["profit_per_contract"] == pytest.approx(0.43)
    assert by["KX-2"]["result"] == "lost" and by["KX-2"]["profit_per_contract"] == pytest.approx(-0.57)
    assert by["KX-3"]["result"] is None and by["KX-3"]["current_status"] == "active"
    assert by["KX-2"]["price_ask"] == 0.55                     # el precio original no se toca
    assert len(store.data["prediction_updates"]) == 2
    assert settle.settle_predictions() == 0                    # idempotente


def test_price_monitor_marks_moved(fake):
    store, _ = fake
    db.insert("predictions", [_pred(), _pred(market_ticker="KX-OK")])
    common = {"event_ticker": "E", "series_ticker": "S", "sport": "basketball", "league": "nba", "market_type": "moneyline",
              "title": "t", "no_ask": 0.5, "fee_multiplier": 1}
    db.upsert("kalshi_markets", [{**common, "ticker": "KXNBAGAME-26DEC07AB-A", "yes_ask": 0.62},
                                 {**common, "ticker": "KX-OK", "yes_ask": 0.555}], on_conflict="ticker")
    assert settle.monitor_prices() == 1
    by = {p["market_ticker"]: p["current_status"] for p in store.data["predictions"]}
    assert by == {"KXNBAGAME-26DEC07AB-A": "price_moved", "KX-OK": "active"}


# ------------------------------------------------------------------ motor → base de datos
NOW = datetime(2026, 12, 7, 20, 0, tzinfo=timezone.utc)   # 15:00 ET


def _bundle_and_evals(light="green"):
    start = (NOW + timedelta(hours=1, minutes=50)).isoformat()
    events = {f"espn:nba:{i}": {"id": f"espn:nba:{i}", "start_time": start, "home_team_id": f"H{i}", "away_team_id": f"A{i}",
                                "updated_at": NOW.isoformat()} for i in (1, 2)}
    teams = {t: {"id": t, "display_name": f"Equipo {t}", "logo_url": f"https://a.espncdn.com/{t}.png"} for i in (1, 2) for t in (f"H{i}", f"A{i}")}
    evals = []
    for i in (1, 2):
        m = {"ticker": f"KXNBAGAME-26DEC07-H{i}", "event_ticker": f"KXNBAGAME-26DEC07-{i}", "series_ticker": "KXNBAGAME",
             "sport": "basketball", "league": "nba", "market_type": "moneyline", "title": f"¿Gana H{i}?", "event_title": f"A{i} at H{i}",
             "matched_event_id": f"espn:nba:{i}", "matched_team_id": f"H{i}", "floor_strike": None, "fee_multiplier": 1,
             "rules_primary": "Si H gana...", "close_time": start, "updated_at": NOW.isoformat()}
        evals.append(Evaluation(market=m, side="yes", p_model_raw=0.79, p_final=0.79, p_low=0.74, p_high=0.84, ask=0.70, bid=0.68,
                                depth=400, fee=0.0147, ev=0.075, light=light, passed=["valor"], reasons=[], validated=True,
                                model_name="team_nba", model_version="TEAM 1.0", sim_key=f"espn:nba:{i}",
                                indicator=np.ones(10, bool), explanation={"model": {"name": "x"}}, summary="Resumen real"))
    bundle = {"events": events, "teams": teams, "players": {}, "markets": [e.market for e in evals]}
    return bundle, evals


def test_no_parlay_row_is_single_and_updated(fake, monkeypatch):
    store, _ = fake
    bundle, evals = _bundle_and_evals(light="red")   # ni siquiera el criterio mínimo admite patas ROJAS
    msg = runner.run_parlay(evals, bundle, NOW)
    assert msg.startswith("sin parlay")
    runner.run_parlay(evals, bundle, NOW + timedelta(minutes=15))
    rows = store.data["parlays"]
    assert len(rows) == 1 and rows[0]["status"] == "no_parlay" and "0 VERDES y 0 AMARILLOS" in rows[0]["message"]


def test_minimum_parlay_published_with_yellow_legs(fake, monkeypatch):
    store, _ = fake
    bundle, evals = _bundle_and_evals(light="yellow")
    monkeypatch.setattr(kalshi, "market", lambda t: {"ticker": t, "status": "active"})
    monkeypatch.setattr(kalshi, "orderbook", lambda t: {})
    monkeypatch.setattr(kalshi, "execution_quote", lambda book, side, n, fm: {"filled": 100, "avg_price": 0.705, "fee": 1.47, "complete": True})
    sent = []
    import parley.push as push
    monkeypatch.setattr(push, "send_all", lambda title, body, **k: sent.append((title, body)) or {"sent": 1})
    msg = runner.run_parlay(evals, bundle, NOW)
    assert msg.startswith("PARLAY PUBLICADO"), msg
    [p] = store.data["parlays"]
    assert p["status"] == "published"
    reasoning = p["reasoning"] if isinstance(p["reasoning"], dict) else __import__("json").loads(p["reasoning"])
    assert reasoning["tier"] == "minimum"
    assert sent and "mínimo" in sent[0][0]


def test_parlay_published_with_verified_book(fake, monkeypatch):
    store, _ = fake
    bundle, evals = _bundle_and_evals()
    monkeypatch.setattr(kalshi, "market", lambda t: {"ticker": t, "status": "active"})
    monkeypatch.setattr(kalshi, "orderbook", lambda t: {})
    monkeypatch.setattr(kalshi, "execution_quote", lambda book, side, n, fm: {"filled": 100, "avg_price": 0.705, "fee": 1.47, "complete": True})
    sent = []
    import parley.push as push
    monkeypatch.setattr(push, "send_all", lambda title, body, **k: sent.append((title, body)) or {"sent": 1})
    msg = runner.run_parlay(evals, bundle, NOW)
    assert msg.startswith("PARLAY PUBLICADO"), msg
    [p] = store.data["parlays"]
    assert p["status"] == "published" and p["combined_decimal"] == pytest.approx(1 / 0.705 ** 2, abs=1e-3)
    assert p["joint_method"] == "independent_different_events"
    legs = sorted((x for x in store.data["predictions"] if x["parlay_id"] == p["id"]), key=lambda x: x["leg_index"])
    assert [x["leg_index"] for x in legs] == [0, 1]
    assert legs[0]["price_ask"] == 0.705 and legs[0]["subject_name"] == "Equipo H1" and legs[0]["opponent"] == "Equipo A1"
    assert sent and "Parlay de hoy" in sent[0][0]
    assert runner.run_parlay(evals, bundle, NOW + timedelta(minutes=15)) == "parlay de hoy ya publicado"


def test_parlay_not_published_if_book_lost_value(fake, monkeypatch):
    store, _ = fake
    bundle, evals = _bundle_and_evals()
    monkeypatch.setattr(kalshi, "market", lambda t: {"ticker": t, "status": "active"})
    monkeypatch.setattr(kalshi, "orderbook", lambda t: {})
    monkeypatch.setattr(kalshi, "execution_quote", lambda book, side, n, fm: {"filled": 100, "avg_price": 0.78, "fee": 1.2, "complete": True})
    msg = runner.run_parlay(evals, bundle, NOW)
    assert msg.startswith("verificación fallida")
    assert [p["status"] for p in store.data["parlays"]] == ["no_parlay"]
    assert not store.data["predictions"]


def test_parlay_waits_until_publish_window(fake):
    store, _ = fake
    bundle, evals = _bundle_and_evals()
    msg = runner.run_parlay(evals, bundle, NOW - timedelta(hours=3))
    assert msg.startswith("candidato en espera")
    assert store.data["parlays"][0]["status"] == "no_parlay"


def test_live_opportunities_insert_and_invalidate(fake, monkeypatch):
    store, _ = fake
    bundle, evals = _bundle_and_evals(light="yellow")
    monkeypatch.setattr(runner, "analyze", lambda *a, **k: evals)
    th = {"yellow_min_ev": 0.01}
    assert runner.run_live(bundle, th, {}, NOW).startswith("2 nuevas")
    assert runner.run_live(bundle, th, {}, NOW).startswith("0 nuevas")       # no duplica
    monkeypatch.setattr(runner, "analyze", lambda *a, **k: evals[:1])
    runner.run_live(bundle, th, {}, NOW)
    st = sorted(p["current_status"] for p in store.data["predictions"])
    assert st == ["active", "invalidated"]
    assert store.data["prediction_updates"][0]["new_value"] == "invalidated"


def test_candidates_rows_fit_schema(fake):
    store, _ = fake
    bundle, evals = _bundle_and_evals()
    db.insert("candidates", runner._candidate_rows("11111111-1111-1111-1111-111111111111", evals, bundle["events"]))
    assert len(store.data["candidates"]) == 2


# ------------------------------------------------------------------ notificaciones
def test_push_disables_gone_subscriptions(fake, monkeypatch):
    store, url = fake
    for i in (1, 2):
        anon(url, "POST", "rpc/push_subscribe", json={"p_endpoint": f"https://push.example/{i}", "p_p256dh": "k", "p_auth": "a"})
    import pywebpush

    class Resp:
        status_code = 410

    def fake_webpush(subscription_info, **kw):
        if subscription_info["endpoint"].endswith("/2"):
            raise pywebpush.WebPushException("gone", response=Resp())

    monkeypatch.setattr(pywebpush, "webpush", fake_webpush)
    monkeypatch.setenv("VAPID_PRIVATE_KEY", "clave-de-prueba")
    from parley.push import send_all
    assert send_all("t", "b") == {"sent": 1, "failed": 1, "subscriptions": 2}
    en = {s["endpoint"]: s["enabled"] for s in store.data["push_subscriptions"]}
    assert en == {"https://push.example/1": True, "https://push.example/2": False}
    assert send_all("t", "b")["subscriptions"] == 1


def test_no_parlay_writes_report_with_closest_and_blockers(fake):
    store, _ = fake
    bundle, evals = _bundle_and_evals(light="red")
    for e in evals:
        e.reasons = ["el modelo (no validado) difiere 30 puntos del mercado (máximo 12): se trata como posible error del modelo"]
        e.confidence = "baja"
    runner.run_parlay(evals, bundle, NOW)
    [row] = store.data["parlays"]
    rep = row["reasoning"]["no_pick_report"]
    assert rep["events_analyzed"] == 2 and rep["markets_evaluated"] == 2
    assert rep["by_confidence"] == {"baja": 2} and len(rep["closest"]) == 2
    assert rep["blocking_factors"][0]["factor"] == "el modelo sin validar discrepa mucho del mercado"
    assert "2 partidos y 2 contratos" in row["message"]


def test_maintenance_prunes_old_candidates_only(fake):
    from parley import collect
    store, _ = fake
    bundle, evals = _bundle_and_evals()
    db.insert("candidates", runner._candidate_rows("11111111-1111-1111-1111-111111111111", evals, bundle["events"]))
    old = (datetime.now(timezone.utc) - timedelta(days=5)).isoformat()
    for c in store.data["candidates"][:1]:
        c["run_at"] = old
    collect.maintenance()
    assert len(store.data["candidates"]) == 1 and store.data["candidates"][0]["run_at"] != old
