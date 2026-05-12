import importlib
import os


os.environ.setdefault("MONGO_URL", "mongodb://localhost:27017")
os.environ.setdefault("DB_NAME", "test_db")
os.environ.setdefault("JWT_SECRET", "test-secret")

server = importlib.import_module("backend.server")


def test_rss_com_header_candidates_prefer_documented_x_api_key(monkeypatch):
    monkeypatch.setattr(server, "RSS_COM_API_KEY", "network-key-123")
    monkeypatch.setattr(server, "RSS_COM_AUTH_HEADER", "Authorization")
    monkeypatch.setattr(server, "RSS_COM_AUTH_SCHEME", "Bearer")

    candidates = server._rss_com_header_candidates()

    assert candidates[0] == {"X-Api-Key": "network-key-123"}
    assert {"Authorization": "Bearer network-key-123"} in candidates


def test_rss_com_header_candidates_strip_prefixes_from_misconfigured_keys(monkeypatch):
    monkeypatch.setattr(server, "RSS_COM_API_KEY", "Bearer network-key-123")
    monkeypatch.setattr(server, "RSS_COM_AUTH_HEADER", "Authorization")
    monkeypatch.setattr(server, "RSS_COM_AUTH_SCHEME", "Bearer")

    candidates = server._rss_com_header_candidates()

    assert {"X-Api-Key": "network-key-123"} in candidates
    assert {"Authorization": "Bearer network-key-123"} in candidates
    assert {"X-Api-Key": "Bearer network-key-123"} not in candidates


def test_rss_com_headers_strip_header_wrappers_from_api_key(monkeypatch):
    monkeypatch.setattr(server, "RSS_COM_API_KEY", "X-Api-Key: network-key-123")
    monkeypatch.setattr(server, "RSS_COM_AUTH_HEADER", "X-Api-Key")
    monkeypatch.setattr(server, "RSS_COM_AUTH_SCHEME", "")

    assert server._rss_com_headers() == {"X-Api-Key": "network-key-123"}
