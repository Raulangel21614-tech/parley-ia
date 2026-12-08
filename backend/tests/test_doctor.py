"""El diagnóstico del despliegue detecta configuraciones correctas e incorrectas (contra la base local)."""
import base64

import pytest
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.serialization import Encoding, PublicFormat

import fake_supabase
from fake_supabase import ANON_KEY, SERVICE_KEY, FakeDB, start
from parley import doctor


def b64(b: bytes) -> str:
    return base64.urlsafe_b64encode(b).rstrip(b"=").decode()


def vapid_pair():
    k = ec.generate_private_key(ec.SECP256R1())
    d = k.private_numbers().private_value.to_bytes(32, "big")
    pub = k.public_key().public_bytes(Encoding.X962, PublicFormat.UncompressedPoint)
    return b64(d), b64(pub)


@pytest.fixture()
def env(monkeypatch):
    srv, store, url = start(0, FakeDB())
    monkeypatch.setenv("SUPABASE_URL", url)
    monkeypatch.setenv("SUPABASE_SERVICE_KEY", SERVICE_KEY)
    priv, pub = vapid_pair()
    monkeypatch.setenv("VAPID_PRIVATE_KEY", priv)
    cfg = {"url": url, "anon": ANON_KEY, "vapid_public": pub}
    monkeypatch.setattr(doctor, "frontend_config", lambda: cfg)
    yield store, cfg
    srv.shutdown()


def failures(r):
    return [line for line in r.lines if "FALLO" in line]


def test_correct_deployment_passes(env):
    store, _ = env
    r = doctor.run()
    assert r.failed == 0, "\n".join(r.lines)
    assert sum("OK" in line for line in r.lines) >= 10
    # no deja filas de diagnóstico
    assert not store.data["parlays"] and not store.data["push_subscriptions"]


def test_secret_key_in_frontend_is_detected(env):
    _, cfg = env
    cfg["anon"] = SERVICE_KEY
    r = doctor.run()
    assert any("clave SECRETA" in f for f in failures(r))


def test_vapid_mismatch_and_wrong_url(env):
    _, cfg = env
    cfg["vapid_public"] = vapid_pair()[1]
    cfg["url"] = "https://otro-proyecto.supabase.co"
    msgs = " ".join(failures(doctor.run()))
    assert "VAPID no forman pareja" in msgs and "no coincide" in msgs


def test_rls_breach_is_detected(env, monkeypatch):
    monkeypatch.setattr(fake_supabase, "ANON_HIDDEN", set())   # simula RLS mal aplicada en push_subscriptions
    msgs = " ".join(failures(doctor.run()))
    assert "suscripciones push" in msgs


def test_key_roles():
    assert doctor.key_role("sb_secret_abc") == "secret"
    assert doctor.key_role("sb_publishable_abc") == "publishable"
    jwt = "eyJhbGciOiJIUzI1NiJ9." + b64(b'{"role":"service_role"}') + ".sig"
    assert doctor.key_role(jwt) == "service_role"
    assert doctor.auth_headers(jwt)["Authorization"].startswith("Bearer ")
    assert "Authorization" not in doctor.auth_headers("sb_publishable_abc")


def test_describe_bad_key_hints_without_revealing():
    from parley.doctor import describe_bad_key
    assert "enmascarada" in describe_bad_key("sb_secret_abc••••••")
    assert "VAPID" in describe_bad_key("abcdefghijklmnopqrstuvwxyz0123456789ABCDEFG", "abcdefghijklmnopqrstuvwxyz0123456789ABCDEFG")
    assert "pública" in describe_bad_key("sb_publishable_xyz")
    hint = describe_bad_key("zzz-secret-value-123")
    assert "zzz" not in hint and "20 caracteres" in hint


def test_env_strips_pasted_whitespace(monkeypatch):
    from parley.settings import env
    monkeypatch.setenv("X_TEST_KEY", '  "sb_secret_abc"\n')
    assert env("X_TEST_KEY") == "sb_secret_abc"
    monkeypatch.setenv("X_TEST_KEY", "sb_secret_y04Ru\r\n restOfKey ")
    assert env("X_TEST_KEY") == "sb_secret_y04RurestOfKey"


def test_vapid_subject_accepted_by_py_vapid():
    from py_vapid import _check_sub
    from parley.push import vapid_subject
    s = vapid_subject("https://github.com/Raulangel21614-tech/parley-ia")
    assert s == "https://github.com" and _check_sub(s)
    assert vapid_subject(None).startswith("mailto:")
    assert vapid_subject("mailto:a@b.co") == "mailto:a@b.co"
