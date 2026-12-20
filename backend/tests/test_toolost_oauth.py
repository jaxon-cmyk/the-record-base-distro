from unittest.mock import Mock

import pytest
import requests
from fastapi import HTTPException

from backend import toolost_oauth


TOKEN_URL = "https://toolost.com/oauth/token"
FORM = {"grant_type": "refresh_token", "client_id": "client", "client_secret": "private-secret", "refresh_token": "private-refresh"}


def provider(monkeypatch, status, payload=None, headers=None, text=""):
    response = requests.Response()
    response.status_code = status
    response.headers.update(headers or {})
    response._content = text.encode()
    response.json = Mock(return_value=payload)
    post = Mock(return_value=response)
    monkeypatch.setattr(toolost_oauth.requests, "post", post)
    return post


def test_refresh_uses_documented_form_and_does_not_follow_redirects(monkeypatch):
    payload = {"access_token": "new-token", "refresh_token": "rotated-refresh", "expires_in": 1296000}
    post = provider(monkeypatch, 200, payload)
    assert toolost_oauth.request_token(TOKEN_URL, FORM, "production") == payload
    post.assert_called_once_with(TOKEN_URL, data=FORM, headers={"Accept": "application/json"}, timeout=30, allow_redirects=False)


@pytest.mark.parametrize("status,headers", [
    (403, {"Content-Type": "text/html; charset=UTF-8", "cf-ray": "a5d8e3181d28d436-LAX"}),
    (503, {"Content-Type": "text/html", "cf-ray": "a5d8e3181d28d436-LAX"}),
    (403, {"cf-mitigated": "challenge", "cf-ray": "a5d8e3181d28d436-LAX"}),
])
def test_cloudflare_is_reported_as_upstream_block_not_bad_credentials(monkeypatch, status, headers, caplog):
    provider(monkeypatch, status, headers=headers, text="<title>Attention Required! | Cloudflare</title>private-secret")
    with pytest.raises(HTTPException) as caught:
        toolost_oauth.request_token(TOKEN_URL, FORM, "production")
    assert caught.value.status_code == 502
    assert "Cloudflare" in caught.value.detail
    assert "a5d8e3181d28d436-LAX" in caught.value.detail
    assert "does not validate" in caught.value.detail
    assert "private-secret" not in caught.value.detail + caplog.text


@pytest.mark.parametrize("error", ["invalid_client", "invalid_grant", "invalid_scope", "invalid_request"])
def test_oauth_error_codes_have_safe_actionable_guidance(monkeypatch, error):
    provider(monkeypatch, 400, {"error": error, "error_description": "private-secret private-refresh"})
    with pytest.raises(HTTPException) as caught:
        toolost_oauth.request_token(TOKEN_URL, FORM, "production")
    assert caught.value.status_code == 400
    assert error in caught.value.detail
    assert "private" not in caught.value.detail
    assert "Cloudflare" not in caught.value.detail


@pytest.mark.parametrize("payload", [None, [], "not-an-object", {}, {"access_token": 123}])
def test_invalid_success_response_fails_without_saving_a_token(monkeypatch, payload):
    provider(monkeypatch, 200, payload)
    with pytest.raises(HTTPException) as caught:
        toolost_oauth.request_token(TOKEN_URL, FORM, "sandbox")
    assert caught.value.status_code == 502


def test_html_redirect_and_unknown_errors_do_not_echo_provider_data(monkeypatch):
    provider(monkeypatch, 302, {"error": ["private-secret"]}, {"Location": "https://other.example/?secret=private-secret"})
    with pytest.raises(HTTPException) as caught:
        toolost_oauth.request_token(TOKEN_URL, FORM, "production")
    assert caught.value.status_code == 502
    assert "private-secret" not in caught.value.detail


def test_network_failure_does_not_echo_request_secrets(monkeypatch):
    monkeypatch.setattr(toolost_oauth.requests, "post", Mock(side_effect=requests.ConnectionError("private-secret")))
    with pytest.raises(HTTPException) as caught:
        toolost_oauth.request_token(TOKEN_URL, FORM, "production")
    assert caught.value.status_code == 502
    assert "private-secret" not in caught.value.detail


def test_non_json_response_does_not_echo_html(monkeypatch):
    post = provider(monkeypatch, 200, text="<html>private-secret</html>")
    post.return_value.json.side_effect = ValueError("private-secret")
    with pytest.raises(HTTPException) as caught:
        toolost_oauth.request_token(TOKEN_URL, FORM, "production")
    assert caught.value.status_code == 502
    assert "private-secret" not in caught.value.detail


def test_untrusted_ray_id_is_not_exposed(monkeypatch, caplog):
    provider(monkeypatch, 403, headers={"cf-mitigated": "challenge", "cf-ray": "private-secret"})
    with pytest.raises(HTTPException) as caught:
        toolost_oauth.request_token(TOKEN_URL, FORM, "production")
    assert "private-secret" not in caught.value.detail + caplog.text


def test_cloudflare_proxy_on_json_oauth_error_is_not_a_firewall_block(monkeypatch):
    provider(monkeypatch, 403, {"error": "access_denied"}, {"Server": "cloudflare", "Content-Type": "application/json"})
    with pytest.raises(HTTPException) as caught:
        toolost_oauth.request_token(TOKEN_URL, FORM, "production")
    assert caught.value.status_code == 403
    assert "access_denied" in caught.value.detail
