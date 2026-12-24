import copy
from datetime import datetime, timedelta, timezone

import pytest

from parley import stats_cesta as sc

NOW = datetime(2026, 12, 23, 20, 0, tzinfo=timezone.utc)
START = "2026-12-24T00:00Z"


def pick(pid="nba:1", name="Ana Uno", line=20, p=0.78):
    return {"player_id": pid, "name": name, "league": "nba", "stat": "pra", "line": line, "p": p, "start_time": START}


def data(now=NOW, p=0.78, **card):
    c = {"player_id": "nba:1", "league": "nba", "availability": "available", "waiting": [], "start_time": START,
         "stats": {"pra": {"line": 15, "p": 0.9, "lines": {"20": p}}}, **card}
    other = {**c, "player_id": "nba:9"}
    return {"today": {"day": "2026-12-23", "updated_at": now.isoformat()}, "players": {"players": [c, other]},
            "live": {"box": {}}, "history": {"items": []}}


class World:
    """Vueltas seguidas del vigilante sobre la misma cesta, guardando lo ya avisado como hace la base de datos."""
    def __init__(self, *picks):
        self.row = {"endpoint": "https://web.push.apple.com/x", "p256dh": "a", "auth": "b", "day": "2026-12-23",
                    "picks": list(picks) or [pick()], "seen": {}}

    def turn(self, d, now=NOW):
        title, lines, seen = sc.review(self.row, d, now)
        self.row["seen"] = copy.deepcopy(seen)
        return lines


def test_sin_cambios_no_molesta():
    w = World()
    assert w.turn(data()) == [] and w.turn(data()) == []


def test_lesion_pendiente_avisa_una_vez_y_avisa_al_confirmarse():
    w = World(); w.turn(data())
    assert "falta confirmar a Luis" in w.turn(data(waiting=["Luis"]))[0]
    assert w.turn(data(waiting=["Luis"])) == []
    assert "todo bien" in w.turn(data())[0]


def test_lo_que_ya_se_veia_al_elegirla_no_es_novedad():
    assert World().turn(data(waiting=["Luis"])) == []


def test_bajada_no_repite_en_el_limite():
    w = World(); w.turn(data())
    assert "78% → 74%" in w.turn(data(p=0.74))[0]
    assert w.turn(data(p=0.76)) == []      # sigue por debajo: no se da por recuperada
    assert w.turn(data(p=0.74)) == []
    assert "todo bien" in w.turn(data(p=0.78))[0]


def test_baja_necesita_dos_analisis_distintos():
    w = World(); w.turn(data())
    gone = lambda m: (lambda d: (d["players"]["players"].pop(0), d)[1])(data(NOW + timedelta(minutes=m)))
    assert w.turn(gone(1)) == [] and w.turn(gone(1)) == []   # el mismo análisis leído dos veces no confirma
    assert "puede ser baja" in w.turn(gone(2))[0]
    assert w.turn(gone(3)) == []


def test_baja_confirmada_por_el_parte_avisa_al_momento():
    w = World(); w.turn(data())
    d = data(); d["players"]["players"].pop(0); d["doubts"] = {"out": ["nba:1"]}
    assert "baja confirmada" in w.turn(d)[0] and w.turn(d) == []


def test_si_sigue_cayendo_otros_cinco_puntos_repite():
    w = World(); w.turn(data())
    assert w.turn(data(p=0.74)) and w.turn(data(p=0.70)) == []
    assert "78% → 69%" in w.turn(data(p=0.69))[0]
    assert w.turn(data(p=0.66)) == [] and w.turn(data(p=0.64))


def test_sin_jugadas_pendientes_consulta_menos(monkeypatch):
    w = World(); w.row["seen"] = {"nba:1|pra|20": {"key": "won"}}
    waits, rows, clock = [], [[], [w.row], [World().row]], iter(range(0, 99))
    monkeypatch.setattr(sc.db, "delete", lambda *a: None)
    monkeypatch.setattr(sc.db, "update", lambda *a: None)
    monkeypatch.setattr(sc.db, "select", lambda *a, **k: rows[len(waits)])
    monkeypatch.setattr(sc, "fetch", lambda c: data(datetime.now(timezone.utc)))
    monkeypatch.setattr(sc.time, "monotonic", lambda: next(clock))
    monkeypatch.setattr(sc.time, "sleep", waits.append)
    sc.watch(3 / 60 + 0.001)
    assert waits == [300, 300, 45]


def test_fuente_caida_o_analisis_viejo_no_inventan_bajas():
    w = World(); w.turn(data())
    d = data(); d["players"]["players"] = []
    assert w.turn(d) == [] and w.turn(d) == []
    assert w.turn(data(NOW - timedelta(minutes=40), waiting=["Luis"])) == []


def test_revision_final_una_sola_vez_y_sin_afirmar_con_datos_viejos():
    t = datetime(2026, 12, 23, 23, 35, tzinfo=timezone.utc)
    w = World(); w.turn(data())
    lines = w.turn(data(t, waiting=["Luis"]), t)
    assert len(lines) == 1 and "falta confirmar a Luis" in lines[0]
    assert w.turn(data(t, waiting=["Luis"]), t) == []
    w = World(); w.turn(data())
    assert "sin análisis reciente" in w.turn(data(t - timedelta(hours=1)), t)[0]


def test_resultados_y_resumen():
    t = datetime(2026, 12, 24, 1, 0, tzinfo=timezone.utc)
    w = World(pick(), pick("nba:2", "Eva Dos")); d = data(t)
    w.turn(data())
    d["live"]["box"] = {"nba:1": {"state": "in", "v": {"pra": 12}}}
    assert w.turn(d, t) == []
    d["live"]["box"]["nba:1"]["v"]["pra"] = 21
    assert w.turn(d, t) == ["Ana Uno: cumplida: 21 de 20"]
    d["history"]["items"] = [{"key": "2026-12-23|nba:2|pra", "status": "replaced", "real": 11}]
    assert w.turn(d, t) == ["Eva Dos: fallada: 11 de 20", "Parlay terminado: 1 de 2 cumplidas"]
    assert w.turn(d, t) == []


def test_pasada_la_medianoche_sigue_el_partido_de_anoche():
    t = datetime(2026, 12, 24, 5, 5, tzinfo=timezone.utc)
    w = World({**pick(), "start_time": "2026-12-24T03:30Z"}); d = data(t)
    d["today"]["day"] = "2026-12-24"
    d["live"] = {"box": {"nba:1": {"state": "in", "v": {"pra": 2}}}, "prev": {"day": "2026-12-23", "box": {"nba:1": {"state": "in", "v": {"pra": 22}}}}}
    assert w.turn(d, t) == ["Ana Uno: cumplida: 22 de 20", "Parlay terminado: 1 de 1 cumplidas"]


def test_anulada():
    w = World(); w.turn(data())
    d = data(); d["history"]["items"] = [{"key": "2026-12-23|nba:1|pra", "status": "void", "actual": None}]
    assert "anulada" in w.turn(d)[0]


@pytest.mark.parametrize("ok", [True, False])
def test_si_el_aviso_no_sale_se_reintenta(monkeypatch, ok):
    w = World(); w.turn(data())
    saved = []
    bad = {**w.row, "picks": [{"roto": 1}]}
    monkeypatch.setattr(sc.db, "select", lambda *a, **k: [bad, w.row])
    monkeypatch.setattr(sc.db, "update", lambda t, f, v: saved.append(v))
    monkeypatch.setattr(sc, "fetch", lambda c: data(waiting=["Luis"]))
    monkeypatch.setattr(sc, "_push", lambda *a: ok)
    r = sc.check({}, NOW)
    assert r == {"baskets": 2, "sent": int(ok), "failed": 2 - ok, "open": True} and len(saved) == ok


@pytest.mark.parametrize("p256dh, auth", [("x", "x"), ("A" * 87, "A" * 22)])
def test_unas_claves_danadas_no_paran_la_vigilancia(monkeypatch, p256dh, auth):
    monkeypatch.setenv("VAPID_PRIVATE_KEY", "A" * 42 + "E")
    assert sc._push({"endpoint": "https://127.0.0.1:9/x", "p256dh": p256dh, "auth": auth}, "a", ["b"]) is False


def test_fetch_whole_analysis_or_previous(monkeypatch):
    import json
    from types import SimpleNamespace as R
    monkeypatch.setenv("STATS_READ_KEY", "k")
    files = {f: json.dumps({"n": f}) for f in sc.FILES if f != "doubts"}
    ans = [R(status_code=200, json=lambda: {"version": "a", "files": files}), R(status_code=304), R(status_code=200, json=lambda: {"version": "b", "files": {"today": "{}"}}), R(status_code=401)]
    monkeypatch.setattr(sc, "session", lambda: R(get=lambda *a, **k: ans.pop(0)))
    cache = {}
    assert sc.fetch(cache)["today"] == {"n": "today"} and cache["sha"] == "a" and cache["doubts"] == {}
    assert sc.fetch(cache)["sha"] == "a"
    for _ in range(2):  # incompleto o sin permiso: se conserva entero el anterior
        with pytest.raises(sc.SourceError):
            sc.fetch(cache)
        assert cache["sha"] == "a" and cache["players"] == {"n": "players"}
