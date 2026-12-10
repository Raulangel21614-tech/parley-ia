from parley import telegram


def test_telegram_inactive_without_secrets(monkeypatch):
    monkeypatch.delenv("TELEGRAM_BOT_TOKEN", raising=False)
    monkeypatch.delenv("TELEGRAM_CHAT_ID", raising=False)
    assert telegram.send("hola") is False


def test_telegram_posts_when_configured(monkeypatch):
    monkeypatch.setenv("TELEGRAM_BOT_TOKEN", "t")
    monkeypatch.setenv("TELEGRAM_CHAT_ID", "c")
    sent = {}

    class R:
        status_code = 200

    monkeypatch.setattr(telegram.requests, "post", lambda url, json, timeout: sent.update(url=url, **json) or R())
    assert telegram.send("hola") is True
    assert sent["chat_id"] == "c" and sent["text"] == "hola" and sent["url"].endswith("/sendMessage")
