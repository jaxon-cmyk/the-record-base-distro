import asyncio
import csv
import importlib
import pytest
import os
import re
from datetime import datetime, timedelta, timezone
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock, call
from cryptography.exceptions import InvalidTag
from pydantic import ValidationError

from fastapi import BackgroundTasks, Response
from fastapi.testclient import TestClient


os.environ.setdefault("MONGO_URL", "mongodb://localhost:27017")
os.environ.setdefault("DB_NAME", "test_db")
os.environ.setdefault("JWT_SECRET", "test-secret")

server = importlib.import_module("backend.server")


def test_alarm_demo_login_is_retired_without_database_access(monkeypatch):
    class FailOnAccess:
        def __getattr__(self, name):
            raise AssertionError(f"Retired demo login touched the database: {name}")

    monkeypatch.setattr(server, "db", FailOnAccess())

    with pytest.raises(server.HTTPException) as exc_info:
        asyncio.run(server.alarm_demo_login())

    assert exc_info.value.status_code == 404
    assert "/api/alarm/auth/demo" not in server.app.openapi().get("paths", {})


def test_alarm_password_setup_request_is_generic_and_stores_only_a_token_hash(monkeypatch):
    user_id = server.ObjectId()
    user = {"_id": user_id, "email": server.ALARM_SUPER_ADMIN_EMAIL, "password_setup_required": True}
    alarm_users = SimpleNamespace(find_one_and_update=AsyncMock(return_value=user))
    monkeypatch.setattr(server, "db", SimpleNamespace(alarm_users=alarm_users))
    monkeypatch.setattr(server, "ensure_alarm_super_admin_user", AsyncMock(return_value=user))
    sent = {}

    async def fake_send_alarm_email(to_email, subject, html):
        sent.update({"to": to_email, "subject": subject, "html": html})
        return {"sent": True}

    monkeypatch.setattr(server, "send_alarm_email", fake_send_alarm_email)

    result = asyncio.run(server.alarm_password_setup_check(
        server.AlarmPasswordSetupCheckRequest(email=server.ALARM_SUPER_ADMIN_EMAIL)
    ))

    assert result == {"message": server.ALARM_PASSWORD_SETUP_GENERIC_MESSAGE}
    assert sent["to"] == server.ALARM_SUPER_ADMIN_EMAIL
    token_match = re.search(r"monospace;\">([^<]+)</p>", sent["html"])
    assert token_match
    plain_token = token_match.group(1)
    update = alarm_users.find_one_and_update.await_args.args[1]
    assert update["$set"]["password_setup_token_hash"] == server.hash_alarm_password_setup_token(plain_token)
    assert update["$set"]["password_setup_token_hash"] != plain_token
    assert plain_token not in str(result)


def test_alarm_password_setup_request_does_not_disclose_wrong_email(monkeypatch):
    ensure_user = AsyncMock()
    monkeypatch.setattr(server, "ensure_alarm_super_admin_user", ensure_user)

    result = asyncio.run(server.alarm_password_setup_check(
        server.AlarmPasswordSetupCheckRequest(email="someone@example.com")
    ))

    assert result == {"message": server.ALARM_PASSWORD_SETUP_GENERIC_MESSAGE}
    ensure_user.assert_not_awaited()


def test_alarm_password_setup_rejects_invalid_token_without_minting_session(monkeypatch):
    alarm_users = SimpleNamespace(find_one_and_update=AsyncMock(return_value=None))
    monkeypatch.setattr(server, "db", SimpleNamespace(alarm_users=alarm_users))
    response = Response()

    with pytest.raises(server.HTTPException) as exc_info:
        asyncio.run(server.alarm_complete_password_setup(
            server.AlarmPasswordSetupRequest(
                email=server.ALARM_SUPER_ADMIN_EMAIL,
                setup_token="x" * 48,
                new_password="A-secure-new-password",
            ),
            response,
        ))

    assert exc_info.value.status_code == 404
    assert response.headers.getlist("set-cookie") == []
    query = alarm_users.find_one_and_update.await_args.args[0]
    assert query["password_setup_required"] is True
    assert query["password_setup_token_hash"] == server.hash_alarm_password_setup_token("x" * 48)
    assert query["password_setup_token_expires_at"].get("$gt") is not None


def test_alarm_password_setup_atomically_consumes_token_and_mints_session(monkeypatch):
    user_id = server.ObjectId()
    user = {
        "_id": user_id,
        "email": server.ALARM_SUPER_ADMIN_EMAIL,
        "name": "Alarm Owner",
        "role": "super_admin",
        "active": True,
        "panel_id": server.ObjectId(),
        "password_setup_required": False,
        "password_setup_completed_at": datetime.now(timezone.utc),
    }
    alarm_users = SimpleNamespace(find_one_and_update=AsyncMock(return_value=user))
    monkeypatch.setattr(server, "db", SimpleNamespace(alarm_users=alarm_users))
    monkeypatch.setattr(server, "ensure_alarm_panel_for_user", AsyncMock(return_value={"_id": user["panel_id"]}))
    monkeypatch.setattr(server, "create_alarm_event", AsyncMock(return_value={}))
    monkeypatch.setattr(server, "get_alarm_state_payload", AsyncMock(return_value={"user": {"email": user["email"]}}))
    response = Response()
    setup_token = "valid-token-" + "a" * 48

    result = asyncio.run(server.alarm_complete_password_setup(
        server.AlarmPasswordSetupRequest(
            email=server.ALARM_SUPER_ADMIN_EMAIL,
            setup_token=setup_token,
            new_password="A-secure-new-password",
        ),
        response,
    ))

    assert result["user"]["email"] == server.ALARM_SUPER_ADMIN_EMAIL
    assert any(header.startswith(f"{server.ALARM_ACCESS_COOKIE}=") for header in response.headers.getlist("set-cookie"))
    update = alarm_users.find_one_and_update.await_args.args[1]
    assert update["$set"]["password_setup_required"] is False
    assert update["$set"]["password_login_disabled"] is False
    assert "password_setup_token_hash" in update["$unset"]


def test_alarm_super_admin_login_fails_closed_for_legacy_uninitialized_record(monkeypatch):
    user = {
        "_id": server.ObjectId(),
        "email": server.ALARM_SUPER_ADMIN_EMAIL,
        "password_hash": server.hash_password("known-old-password"),
        "active": True,
        "role": "super_admin",
    }
    alarm_users = SimpleNamespace(find_one=AsyncMock(return_value=user))
    monkeypatch.setattr(server, "db", SimpleNamespace(alarm_users=alarm_users))
    response = Response()

    with pytest.raises(server.HTTPException) as exc_info:
        asyncio.run(server.alarm_login(
            server.AlarmLoginRequest(email=server.ALARM_SUPER_ADMIN_EMAIL, password="known-old-password"),
            response,
        ))

    assert exc_info.value.status_code == 401
    assert response.headers.getlist("set-cookie") == []


def test_set_auth_cookies_uses_none_for_secure_deployments(monkeypatch):
    monkeypatch.setattr(server, "COOKIE_SECURE", True)
    monkeypatch.setattr(server, "COOKIE_SAMESITE", "none")

    response = Response()
    server.set_auth_cookies(response, "access-token", "refresh-token")

    set_cookie_headers = response.headers.getlist("set-cookie")
    assert len(set_cookie_headers) == 2
    assert all("SameSite=none" in header for header in set_cookie_headers)
    assert all("Secure" in header for header in set_cookie_headers)


def test_set_auth_cookies_uses_lax_for_insecure_local_deployments(monkeypatch):
    monkeypatch.setattr(server, "COOKIE_SECURE", False)
    monkeypatch.setattr(server, "COOKIE_SAMESITE", "lax")

    response = Response()
    server.set_auth_cookies(response, "access-token", "refresh-token")

    set_cookie_headers = response.headers.getlist("set-cookie")
    assert len(set_cookie_headers) == 2
    assert all("SameSite=lax" in header for header in set_cookie_headers)
    assert all("Secure" not in header for header in set_cookie_headers)


def test_refresh_renews_persistent_access_and_refresh_cookies(monkeypatch):
    user_id = "507f1f77bcf86cd799439011"

    class FakeUsersCollection:
        async def find_one(self, query):
            assert query == {"_id": server.ObjectId(user_id)}
            return {
                "_id": server.ObjectId(user_id),
                "email": "artist@example.com",
                "refresh_token_jti": "session-1",
            }

    class FakeSessionsCollection:
        async def update_one(self, query, update):
            assert query == {"id": "session-1", "user_id": user_id, "revoked_at": None}
            assert "$set" in update
            return SimpleNamespace(matched_count=1)

    monkeypatch.setattr(
        server,
        "db",
        SimpleNamespace(users=FakeUsersCollection(), auth_sessions=FakeSessionsCollection()),
    )
    monkeypatch.setattr(
        server.jwt,
        "decode",
        lambda *_args, **_kwargs: {"type": "refresh", "sub": user_id, "jti": "session-1"},
    )
    monkeypatch.setattr(server, "create_access_token", lambda *_args, **_kwargs: "renewed-access")
    monkeypatch.setattr(server, "create_refresh_token", lambda *_args, **_kwargs: "renewed-refresh")

    response = Response()
    result = asyncio.run(
        server.refresh_token(
            SimpleNamespace(cookies={"refresh_token": "existing-refresh"}, client=None),
            response,
        )
    )

    set_cookie_headers = response.headers.getlist("set-cookie")
    assert result == {"message": "Token refreshed"}
    assert len(set_cookie_headers) == 2
    assert any("access_token=renewed-access" in header for header in set_cookie_headers)
    assert any("refresh_token=renewed-refresh" in header for header in set_cookie_headers)


def test_serialize_auth_user_exposes_upload_guide_preference(monkeypatch):
    monkeypatch.setattr(server, "get_active_paid_subscription_best_effort", AsyncMock(return_value=None))

    opted_out = asyncio.run(server.serialize_auth_user({"_id": "user-1", "upload_guide_do_not_ask_again": True}))
    defaulted = asyncio.run(server.serialize_auth_user({"_id": "user-2"}))

    assert opted_out["upload_guide_do_not_ask_again"] is True
    assert defaulted["upload_guide_do_not_ask_again"] is False


def test_auth_me_exposes_upload_guide_preference(monkeypatch):
    user = {
        "_id": "507f1f77bcf86cd799439011",
        "email": "artist@example.com",
        "name": "Artist",
        "role": "artist",
        "upload_guide_do_not_ask_again": True,
    }
    monkeypatch.setattr(server, "get_current_user", AsyncMock(return_value=user))
    monkeypatch.setattr(
        server,
        "get_account_manager_assignment_for_user",
        AsyncMock(return_value={"eligible": False, "source": None, "manager": None}),
    )

    result = asyncio.run(server.get_me(SimpleNamespace()))

    assert result["upload_guide_do_not_ask_again"] is True


def test_auth_me_exposes_apple_motion_artwork_access(monkeypatch):
    user = {
        "_id": "507f1f77bcf86cd799439011",
        "email": "artist@example.com",
        "name": "Artist",
        "role": "artist",
        "apple_motion_artwork_enabled": True,
    }
    monkeypatch.setattr(server, "get_current_user", AsyncMock(return_value=user))
    monkeypatch.setattr(
        server,
        "get_account_manager_assignment_for_user",
        AsyncMock(return_value={"eligible": False, "source": None, "manager": None}),
    )

    result = asyncio.run(server.get_me(SimpleNamespace()))

    assert result["apple_motion_artwork_enabled"] is True


def test_apple_motion_artwork_access_email_uses_selected_access_copy(monkeypatch):
    send_once = AsyncMock(return_value={"sent": True})
    monkeypatch.setattr(server, "send_lifecycle_email_once", send_once)

    result = asyncio.run(server.send_apple_motion_artwork_access_email(
        recipient={"_id": "user-1", "email": "artist@example.com", "name": "Artist"},
        granted_at="2026-07-25T12:00:00+00:00",
    ))

    assert result == {"sent": True}
    kwargs = send_once.await_args.kwargs
    assert kwargs["essential"] is True
    assert kwargs["recipient"]["email"] == "artist@example.com"
    assert "selected" in kwargs["subject"].lower()
    assert kwargs["action_url"].endswith("/upload")


def test_mastering_filter_changes_intensity_and_eq_without_unsafe_shell_text():
    neutral = server.build_mastering_audio_filter("low", "neutral")
    warmer = server.build_mastering_audio_filter("high", "warmer", 96000)

    assert "loudnorm=I=-14" in neutral
    assert "ratio=1.8" in neutral
    assert "ratio=4" in warmer
    assert "equalizer=f=180" in warmer
    assert "alimiter=limit=0.891251" in neutral
    assert "level=false" in neutral
    assert "latency=true" in neutral
    assert "aresample=48000" in neutral
    assert "dither_method=triangular_hp" in neutral
    assert "output_sample_bits=24" in neutral
    assert "aresample=96000" in warmer
    assert neutral.index("loudnorm=") < neutral.index("alimiter=")
    assert neutral.index("alimiter=") < neutral.index("aresample=")
    assert ";" not in warmer


def test_mastering_preserves_an_eligible_apple_source_profile():
    profile = server.build_mastering_source_profile({
        "format": {"duration": "181.5"},
        "streams": [{
            "codec_type": "audio",
            "codec_name": "pcm_s24le",
            "sample_rate": "96000",
            "channels": 2,
            "bits_per_raw_sample": "24",
        }],
    })

    assert profile["apple_source_profile_eligible"] is True
    assert profile["output_sample_rate_hz"] == 96000
    assert profile["bit_depth"] == 24


def test_mastering_does_not_claim_apple_eligibility_for_lossy_or_16_bit_sources():
    lossy = server.build_mastering_source_profile({
        "format": {"duration": "180"},
        "streams": [{
            "codec_type": "audio",
            "codec_name": "mp3",
            "sample_rate": "44100",
            "channels": 2,
            "sample_fmt": "fltp",
        }],
    })
    sixteen_bit = server.build_mastering_source_profile({
        "format": {"duration": "180"},
        "streams": [{
            "codec_type": "audio",
            "codec_name": "pcm_s16le",
            "sample_rate": "48000",
            "channels": 2,
            "bits_per_sample": "16",
        }],
    })

    assert lossy["apple_source_profile_eligible"] is False
    assert sixteen_bit["apple_source_profile_eligible"] is False


def test_adm_afclip_parser_detects_nonzero_clip_totals():
    assert server.afclip_output_reports_clipping("Total clipped samples: 0 0") is False
    assert server.afclip_output_reports_clipping("Total clipped samples: 0 3") is True
    assert server.afclip_output_reports_clipping("Total inter-sample clips: 2") is True


def test_adm_true_peak_parser_uses_the_final_ebur128_summary():
    output = """
      Peak:       -0.2 dBFS
      Summary:
      Peak:       -1.1 dBFS
    """

    assert server.parse_ebur128_true_peak_dbfs(output) == -1.1
    assert server.parse_ebur128_true_peak_dbfs("no summary") is None


def test_mastering_ffmpeg_is_single_threaded_and_noninteractive():
    prefix = server.mastering_ffmpeg_prefix("/usr/bin/ffmpeg")

    assert prefix[0] == "/usr/bin/ffmpeg"
    assert "-nostdin" in prefix
    assert prefix[prefix.index("-threads") + 1] == "1"
    assert prefix[prefix.index("-filter_threads") + 1] == "1"
    assert server.MASTERING_MAX_QUEUE_DEPTH <= 100
    assert server.MASTERING_PROCESS_TIMEOUT_SECONDS <= 3600
    assert server.MASTERING_MAX_CONCURRENT_JOBS == 1
    assert 256 <= server.MASTERING_MEMORY_LIMIT_MB <= 1024
    assert server.UPLOAD_STREAM_CHUNK_SIZE_BYTES <= 1024 * 1024


def test_mastering_unlimited_access_honors_status_and_expiration():
    future = (datetime.now(timezone.utc) + timedelta(days=30)).isoformat()
    past = (datetime.now(timezone.utc) - timedelta(days=1)).isoformat()

    assert server.user_has_mastering_unlimited({
        "mastering_unlimited_active": True,
        "mastering_unlimited_status": "active",
        "mastering_unlimited_current_period_end": future,
    }) is True
    assert server.user_has_mastering_unlimited({
        "mastering_unlimited_active": True,
        "mastering_unlimited_status": "active",
        "mastering_unlimited_current_period_end": past,
    }) is False
    assert server.user_has_mastering_unlimited({
        "mastering_unlimited_active": True,
        "mastering_unlimited_status": "past_due",
        "mastering_unlimited_current_period_end": future,
    }) is False
    assert server.user_has_mastering_unlimited({"ai_mastering_enabled": True}) is True


def test_ai_mastering_access_requires_the_admin_grant():
    assert server.user_has_ai_mastering_access({"ai_mastering_enabled": True}) is True
    assert server.user_has_ai_mastering_access({"ai_mastering_enabled": False}) is False
    assert server.user_has_ai_mastering_access({
        "verification_status": "verified",
        "verification_type": "blue",
    }) is False

    with pytest.raises(server.HTTPException) as exc_info:
        server.require_ai_mastering_access({"ai_mastering_enabled": False})

    assert exc_info.value.status_code == 403
    assert "not been enabled" in str(exc_info.value.detail)


def test_admin_granted_ai_mastering_email_says_access_was_added(monkeypatch):
    lifecycle_email = AsyncMock(return_value={"sent": True})
    monkeypatch.setattr(server, "send_lifecycle_email_once", lifecycle_email)

    asyncio.run(server.send_ai_mastering_access_email(
        recipient={"_id": "mastering-user", "email": "mastering@example.com"},
        granted_at="2026-07-27T12:00:00+00:00",
    ))

    email_kwargs = lifecycle_email.await_args.kwargs
    assert "Free AI Mastering was added" in email_kwargs["subject"]
    assert "download finished masters at no charge" in email_kwargs["message"]
    assert email_kwargs["action_label"] == "Open AI Mastering"
    assert email_kwargs["action_url"].endswith("/mastering")


def test_mastering_job_serializer_never_exposes_server_file_paths():
    payload = server.serialize_mastering_job({
        "id": "job-1",
        "status": "ready",
        "source_path": "/private/source.wav",
        "mastered_path": "/private/master.wav",
        "original_preview_path": "/private/original.mp3",
        "mastered_preview_path": "/private/mastered.mp3",
    })

    assert "source_path" not in payload
    assert "mastered_path" not in payload
    assert payload["mastered_preview_url"].endswith("version=mastered")
    assert payload["download_url"] is None


@pytest.mark.parametrize("preference", [True, False])
def test_update_profile_persists_upload_guide_preference(monkeypatch, preference):
    user = {
        "_id": "507f1f77bcf86cd799439011",
        "email": "artist@example.com",
        "name": "Artist",
        "role": "artist",
        "plan": "artist",
        "legal_name": "Existing Name",
        "upload_guide_do_not_ask_again": not preference,
    }

    class FakeUsersCollection:
        def __init__(self, doc):
            self.doc = dict(doc)
            self.last_update = None

        async def update_one(self, query, update):
            self.last_update = update
            self.doc.update(update.get("$set", {}))
            return SimpleNamespace(matched_count=1, modified_count=1)

        async def find_one(self, query):
            return dict(self.doc)

    fake_users = FakeUsersCollection(user)
    monkeypatch.setattr(server, "get_current_user", AsyncMock(return_value=user))
    monkeypatch.setattr(server.db, "users", fake_users, raising=False)

    result = asyncio.run(
        server.update_profile(
            server.UserProfileUpdate(upload_guide_do_not_ask_again=preference),
            SimpleNamespace(),
        )
    )

    assert fake_users.last_update["$set"] == {"upload_guide_do_not_ask_again": preference}
    assert result["upload_guide_do_not_ask_again"] is preference
    assert result["legal_name"] == "Existing Name"


def test_update_profile_keeps_existing_profile_fields_with_upload_guide_preference(monkeypatch):
    user = {
        "_id": "507f1f77bcf86cd799439011",
        "email": "artist@example.com",
        "name": "Artist",
        "role": "artist",
        "plan": "artist",
        "legal_name": "Existing Name",
    }

    class FakeUsersCollection:
        def __init__(self, doc):
            self.doc = dict(doc)
            self.last_update = None

        async def update_one(self, query, update):
            self.last_update = update
            self.doc.update(update.get("$set", {}))
            return SimpleNamespace(matched_count=1, modified_count=1)

        async def find_one(self, query):
            return dict(self.doc)

    fake_users = FakeUsersCollection(user)
    monkeypatch.setattr(server, "get_current_user", AsyncMock(return_value=user))
    monkeypatch.setattr(server.db, "users", fake_users, raising=False)

    result = asyncio.run(
        server.update_profile(
            server.UserProfileUpdate(
                legal_name="  Updated Legal Name  ",
                upload_guide_do_not_ask_again=False,
            ),
            SimpleNamespace(),
        )
    )

    assert fake_users.last_update["$set"] == {
        "legal_name": "Updated Legal Name",
        "upload_guide_do_not_ask_again": False,
    }
    assert result["legal_name"] == "Updated Legal Name"
    assert result["upload_guide_do_not_ask_again"] is False


def test_registered_routes_are_exposed_in_openapi():
    spec = server.app.openapi()
    paths = spec.get("paths", {})

    missing_paths = []
    missing_methods = []

    for route in server.app.routes:
        route_methods = getattr(route, "methods", None)
        if not route_methods:
            continue
        if getattr(route, "include_in_schema", True) is False:
            continue
        path = getattr(route, "path_format", None) or getattr(route, "path", None)
        if not path or path.startswith("/openapi.json") or path.startswith("/docs") or path.startswith("/redoc"):
            continue

        expected_methods = {method.upper() for method in route_methods if method not in {"HEAD", "OPTIONS"}}
        if not expected_methods:
            continue

        openapi_entry = paths.get(path)
        if not openapi_entry:
            missing_paths.append(path)
            continue

        available_methods = {method.upper() for method in openapi_entry.keys()}
        route_missing_methods = sorted(expected_methods - available_methods)
        if route_missing_methods:
            missing_methods.append((path, route_missing_methods))

    assert not missing_paths, f"Routes missing from OpenAPI: {missing_paths}"
    assert not missing_methods, f"Route methods missing from OpenAPI: {missing_methods}"


def test_pre_save_route_exposes_get_and_post():
    spec = server.app.openapi()
    pre_save = spec.get("paths", {}).get("/api/public/releases/{release_ref}/pre-save")
    assert pre_save is not None, "Pre-save route should exist in OpenAPI"
    assert {"GET", "POST"}.issubset({method.upper() for method in pre_save.keys()})


def test_special_access_templates_include_topic_channel_oac_rejection():
    template = server.get_special_access_response_template("youtube_oac_topic_channel_ineligible")

    assert template is not None
    assert template["request_types"] == ["youtube_oac"]
    assert template["statuses"] == ["rejected"]
    assert "Release - Topic" in template["message"]
    assert "artist-owned channel" in template["message"]
    assert "support.google.com/youtube/answer/7336634" in template["message"]
    assert len(template["message"]) <= 500


def test_special_access_response_is_saved_notified_and_html_escaped(monkeypatch):
    request_doc = {
        "id": "request-1",
        "type": "youtube_oac",
        "status": "pending",
        "user_id": "artist-1",
        "user_email": "artist@example.com",
        "release_title": "Test Release",
    }

    class FakeSpecialAccessCollection:
        def __init__(self, doc):
            self.doc = dict(doc)
            self.updates = []

        async def find_one(self, query, projection=None):
            return dict(self.doc) if query.get("id") == self.doc.get("id") else None

        async def update_one(self, query, update):
            self.updates.append(update)
            if query.get("id") != self.doc.get("id"):
                return SimpleNamespace(matched_count=0, modified_count=0)
            self.doc.update(update.get("$set", {}))
            for key, value in update.get("$push", {}).items():
                self.doc.setdefault(key, []).append(value)
            return SimpleNamespace(matched_count=1, modified_count=1)

    collection = FakeSpecialAccessCollection(request_doc)
    send_email = AsyncMock(return_value={"sent": True, "provider": "test"})
    create_notification = AsyncMock(return_value={"id": "notification-1"})
    monkeypatch.setattr(server, "get_current_user", AsyncMock(return_value={"_id": "admin-1", "role": "admin"}))
    monkeypatch.setattr(server, "require_admin_panel_access", lambda *_args: None)
    monkeypatch.setattr(server.db, "special_access_requests", collection, raising=False)
    monkeypatch.setattr(server, "send_notification_email", send_email)
    monkeypatch.setattr(server, "create_user_notification", create_notification)

    result = asyncio.run(
        server.update_special_access_request(
            "request-1",
            SimpleNamespace(),
            payload=server.AdminSpecialAccessUpdate(
                status="rejected",
                template_key="youtube_oac_topic_channel_ineligible",
                message="Use the artist channel <b>instead</b>.",
            ),
            status=None,
        )
    )

    assert result["email_sent"] is True
    assert result["notification_sent"] is True
    assert collection.doc["status"] == "rejected"
    assert collection.doc["response_template_key"] == "youtube_oac_topic_channel_ineligible"
    assert collection.doc["response_message"] == "Use the artist channel <b>instead</b>."
    assert collection.doc["response_history"][-1]["sent_by"] == "admin-1"
    email_html = send_email.await_args.kwargs["html"]
    assert "Use the artist channel &lt;b&gt;instead&lt;/b&gt;." in email_html
    assert "Use the artist channel <b>instead</b>." not in email_html
    assert create_notification.await_args.kwargs["link"] == "/tools"
    assert create_notification.await_args.kwargs["body"] == "Use the artist channel <b>instead</b>."


def test_special_access_rejects_template_for_wrong_request_type(monkeypatch):
    class FakeSpecialAccessCollection:
        async def find_one(self, query, projection=None):
            return {
                "id": "request-2",
                "type": "spotify_verification",
                "status": "pending",
                "user_email": "artist@example.com",
            }

    monkeypatch.setattr(server, "get_current_user", AsyncMock(return_value={"_id": "admin-1", "role": "admin"}))
    monkeypatch.setattr(server, "require_admin_panel_access", lambda *_args: None)
    monkeypatch.setattr(server.db, "special_access_requests", FakeSpecialAccessCollection(), raising=False)

    with pytest.raises(server.HTTPException) as exc_info:
        asyncio.run(
            server.update_special_access_request(
                "request-2",
                SimpleNamespace(),
                payload=server.AdminSpecialAccessUpdate(
                    status="rejected",
                    template_key="youtube_oac_topic_channel_ineligible",
                    message="Wrong template",
                ),
                status=None,
            )
        )

    assert exc_info.value.status_code == 400
    assert "request type" in exc_info.value.detail


def test_developer_v1_routes_are_exposed_in_openapi():
    spec = server.app.openapi()
    paths = spec.get("paths", {})
    expected = {
        "/api/v1/account": {"GET"},
        "/api/v1/releases": {"GET", "POST"},
        "/api/v1/releases/{release_id}": {"GET", "PATCH"},
        "/api/v1/releases/{release_id}/artwork": {"POST"},
        "/api/v1/releases/{release_id}/tracks/{track_number}/audio": {"POST"},
        "/api/v1/releases/{release_id}/submit": {"POST"},
        "/api/v1/analytics/streams": {"GET"},
        "/api/v1/analytics/releases/{release_id}": {"GET"},
        "/api/v1/bank/summary": {"GET"},
        "/api/v1/bank/transactions": {"GET"},
        "/api/v1/bank/payouts": {"GET"},
        "/api/v1/support/tickets": {"GET", "POST"},
        "/api/v1/support/tickets/{ticket_id}": {"GET"},
        "/api/v1/support/tickets/{ticket_id}/reply": {"POST"},
        "/api/v1/awards": {"GET"},
        "/api/v1/awards/{award_id}/display": {"PATCH"},
        "/api/v1/content-id": {"GET"},
        "/api/v1/content-id/applications": {"POST"},
        "/api/v1/content-id/disputes": {"POST"},
        "/api/v1/team": {"GET"},
        "/api/v1/artist-site": {"GET", "PUT"},
        "/api/v1/label-site": {"GET", "PUT"},
        "/api/v1/vevo/channel-signups/me": {"GET"},
        "/api/v1/vevo/artist-options": {"GET"},
        "/api/v1/vevo/channel-signups": {"POST"},
        "/api/v1/billing/summary": {"GET"},
        "/api/v1/tools/youtube-oac-request": {"POST"},
    }

    missing = []
    for path, methods in expected.items():
        available = {method.upper() for method in paths.get(path, {}).keys()}
        if not methods.issubset(available):
            missing.append((path, sorted(methods - available)))

    assert not missing, f"Developer v1 routes missing from OpenAPI: {missing}"


def test_social_and_verification_routes_are_exposed_in_openapi():
    spec = server.app.openapi()
    paths = spec.get("paths", {})
    expected = {
        "/api/social/feed": {"GET"},
        "/api/social/search": {"GET"},
        "/api/social/suggestions": {"GET"},
        "/api/social/bookmarks": {"GET"},
        "/api/social/users/{user_id}": {"GET"},
        "/api/social/report-reasons": {"GET"},
        "/api/social/me/profile": {"GET", "PATCH"},
        "/api/social/me/status": {"GET"},
        "/api/social/me/export": {"GET"},
        "/api/social/posts": {"POST"},
        "/api/social/posts/{post_id}": {"GET"},
        "/api/social/posts/{post_id}/comments": {"POST"},
        "/api/social/posts/{post_id}/like": {"POST", "DELETE"},
        "/api/social/posts/{post_id}/bookmark": {"POST", "DELETE"},
        "/api/social/posts/{post_id}/repost": {"POST", "DELETE"},
        "/api/social/posts/{post_id}/report": {"POST"},
        "/api/social/appeals": {"POST"},
        "/api/social/dmca-notices": {"POST"},
        "/api/social/artists/{artist_id}/follow": {"POST", "DELETE"},
        "/api/social/users/{user_id}/follow": {"POST", "DELETE"},
        "/api/verification/me": {"GET"},
        "/api/verification/apply": {"POST"},
        "/api/admin/social/moderation-queue": {"GET"},
        "/api/admin/social/auto-moderation/settings": {"GET", "PATCH"},
        "/api/admin/social/auto-moderation/events": {"GET"},
        "/api/admin/social/blocked-keywords": {"GET", "POST"},
        "/api/admin/social/blocked-keywords/{rule_id}": {"PATCH", "DELETE"},
        "/api/admin/social/posts": {"GET"},
        "/api/admin/social/posts/{post_id}/review": {"PATCH"},
        "/api/admin/social/comments/{comment_id}/review": {"PATCH"},
        "/api/admin/social/reports": {"GET"},
        "/api/admin/social/reports/{report_id}": {"PATCH"},
        "/api/admin/social/appeals": {"GET"},
        "/api/admin/social/appeals/{appeal_id}": {"PATCH"},
        "/api/admin/social/dmca-notices": {"GET"},
        "/api/admin/social/dmca-notices/{notice_id}": {"PATCH"},
        "/api/admin/social/users": {"GET"},
        "/api/admin/social/affiliations": {"GET"},
        "/api/admin/social/users/{user_id}/affiliations": {"PATCH"},
        "/api/admin/social/users/{user_id}/restriction": {"PATCH"},
        "/api/admin/verification/applications": {"GET"},
        "/api/admin/verification/applications/{application_id}": {"PATCH"},
        "/api/admin/users/{user_id}/verification-eligibility": {"PATCH"},
        "/api/admin/users/{user_id}/verification-status": {"PATCH"},
        "/api/admin/users/{user_id}/mfa/reset": {"POST"},
    }

    missing = []
    for path, methods in expected.items():
      available = {method.upper() for method in paths.get(path, {}).keys()}
      if not methods.issubset(available):
          missing.append((path, sorted(methods - available)))

    assert not missing, f"Social routes missing from OpenAPI: {missing}"


def test_social_post_and_verification_models_enforce_public_contracts():
    assert server.SocialPostCreate(body="x" * 280).body == "x" * 280
    assert server.SocialPostCreate(body="x" * 1000).body == "x" * 1000
    with pytest.raises(ValidationError):
        server.SocialPostCreate(body="x" * 1001)
    assert server.SocialCommentCreate(body="x" * 280).body == "x" * 280
    with pytest.raises(ValidationError):
        server.SocialCommentCreate(body="x" * 281)

    gold = server.VerificationApplicationCreate(
        evidence_summary="Official label registration and website.",
        verification_type="gold",
    )
    assert gold.verification_type == "gold"
    with pytest.raises(ValidationError):
        server.VerificationApplicationCreate(
            evidence_summary="Official staff account evidence.",
            verification_type="gray",
        )


def test_social_url_and_author_serializers_block_unsafe_public_values():
    with pytest.raises(server.HTTPException) as exc_info:
        server.normalize_social_url("javascript:alert(1)", label="Post link")
    assert exc_info.value.status_code == 422
    assert server.get_safe_social_url("javascript:alert(1)") is None
    assert server.get_safe_social_url("/uploads/social/avatar.png", allow_social_upload=True) == "/uploads/social/avatar.png"

    legacy_author = server.serialize_social_author(None, {
        "author_user_id": "user-1",
        "author_name": "private@example.com",
        "author_profile_image_url": "javascript:alert(1)",
    })
    assert legacy_author["name"] == "Record Base user"
    assert legacy_author["profile_image_url"] is None


def test_social_badge_type_only_serializes_for_current_verified_status():
    verified = server.serialize_social_author({
        "_id": "user-1",
        "social_display_name": "Example Label",
        "verification_status": "verified",
        "verification_type": "gold",
    })
    revoked = server.serialize_social_author({
        "_id": "user-1",
        "social_display_name": "Example Label",
        "verification_status": "revoked",
        "verification_type": "gold",
    })

    assert verified["verified"] is True
    assert verified["verification_type"] == "gold"
    assert revoked["verified"] is False
    assert revoked["verification_type"] is None


def test_social_auto_moderation_uses_normalized_literal_phrase_boundaries():
    rules = [
        {"id": "word-rule", "keyword": "ass", "category": "custom", "scope": "all", "enabled": True},
        {"id": "phrase-rule", "keyword": "send your password", "category": "credential_theft", "scope": "all", "enabled": True},
        {"id": "post-only", "keyword": "buy fake streams", "category": "streaming_fraud", "scope": "posts", "enabled": True},
    ]

    assert server.normalize_social_moderation_tokens("  SEND—your\nPASSWORD!  ") == ["send", "your", "password"]
    assert server.find_social_blocked_keyword_match("A classical release", rules, "post") is None
    assert server.find_social_blocked_keyword_match("Please SEND—your password!", rules, "comment")["id"] == "phrase-rule"
    assert server.find_social_blocked_keyword_match("Do not buy...fake streams", rules, "post")["id"] == "post-only"
    assert server.find_social_blocked_keyword_match("Do not buy fake streams", rules, "comment") is None
    assert server.find_social_blocked_keyword_match("That was ass!", rules, "comment")["id"] == "word-rule"


def test_social_auto_moderation_defaults_are_high_confidence_and_editable():
    defaults = {item["keyword"]: item for item in server.SOCIAL_DEFAULT_BLOCKED_KEYWORDS}

    assert {
        "send your password",
        "send your login code",
        "buy fake streams",
        "guaranteed playlist placement",
        "kill yourself",
        "i will kill you",
    }.issubset(defaults)
    assert all(len(server.normalize_social_moderation_tokens(keyword)) > 1 for keyword in defaults)
    assert all(item["scope"] == "all" for item in defaults.values())


def test_social_auto_moderation_default_seeding_is_idempotent_with_existing_custom_rules(monkeypatch):
    class SettingsCollection:
        def __init__(self):
            self.doc = None

        async def find_one(self, _query, _projection=None):
            return dict(self.doc) if self.doc else None

        async def update_one(self, _query, update, upsert=False):
            created = self.doc is None
            self.doc = dict(self.doc or {})
            if created:
                self.doc.update(update.get("$setOnInsert", {}))
            self.doc.update(update.get("$set", {}))
            return SimpleNamespace(upserted_id="settings" if created and upsert else None)

    class RulesCollection:
        def __init__(self):
            self.docs = [{"id": "custom-existing", "keyword": "custom phrase", "system_default": False}]
            self.update_calls = 0

        async def update_one(self, query, update, upsert=False):
            self.update_calls += 1
            if not any(item.get("id") == query.get("id") for item in self.docs):
                self.docs.append(dict(update.get("$setOnInsert", {})))
            return SimpleNamespace(upserted_id=query.get("id") if upsert else None)

    settings = SettingsCollection()
    rules = RulesCollection()
    monkeypatch.setattr(server, "db", SimpleNamespace(site_settings=settings, social_blocked_keywords=rules))

    asyncio.run(server.ensure_social_default_blocked_keywords())
    first_call_count = rules.update_calls
    asyncio.run(server.ensure_social_default_blocked_keywords())

    assert first_call_count == len(server.SOCIAL_DEFAULT_BLOCKED_KEYWORDS)
    assert rules.update_calls == first_call_count
    assert settings.doc["default_rules_seeded_at"]
    assert {item["id"] for item in rules.docs}.issuperset({item["id"] for item in server.SOCIAL_DEFAULT_BLOCKED_KEYWORDS})


def test_social_publish_moderation_fields_publish_clean_and_soft_remove_matches():
    now = "2026-07-23T12:00:00+00:00"
    clean = server.build_social_publish_moderation_fields({"matched": False, "enabled": True}, "post", now)
    blocked = server.build_social_publish_moderation_fields({
        "matched": True,
        "rule_id": "rule-1",
        "category": "threats",
        "scope": "all",
    }, "comment", now)

    assert clean["review_status"] == "approved"
    assert clean["visibility"] == "public"
    assert clean["moderation_status"] == "cleared"
    assert clean["approved_at"] == now
    assert clean["action_history"][0]["action"] == "post_auto_published"
    assert blocked["review_status"] == "rejected"
    assert blocked["visibility"] == "private"
    assert blocked["moderation_status"] == "actioned"
    assert blocked["auto_removed"] is True
    assert blocked["auto_moderation_rule_id"] == "rule-1"
    assert blocked["auto_moderation_category"] == "threats"
    assert blocked["action_history"][0]["action"] == "comment_auto_removed"


def test_social_safety_engine_normalizes_common_rule_evasion():
    assert server.normalize_social_evasion_tokens("s e n d   y0ur p@ssw0rd") == ["send", "your", "password"]
    assert server.social_tokens_contain_phrase(
        server.normalize_social_evasion_tokens("please b.u.y f4ke streams today"),
        server.normalize_social_evasion_tokens("buy fake streams"),
    ) is True


def test_social_author_serializes_organization_affiliation_badges():
    author = server.serialize_social_author({
        "_id": "507f1f77bcf86cd799439011",
        "name": "Artist",
        "verification_status": "verified",
        "verification_type": "blue",
        "social_affiliations": [{
            "organization_user_id": "507f1f77bcf86cd799439012",
            "name": "The Record Base",
            "handle": "therecordbase",
            "profile_image_url": "/uploads/social/trb.png",
            "verification_type": "gray",
            "relationship": "staff",
        }],
    })

    assert author["verified"] is True
    assert author["verification_type"] == "blue"
    assert author["affiliations"] == [{
        "organization_user_id": "507f1f77bcf86cd799439012",
        "id": "507f1f77bcf86cd799439012",
        "name": "The Record Base",
        "handle": "therecordbase",
        "profile_image_url": "/uploads/social/trb.png",
        "verification_type": "gray",
        "relationship": "staff",
        "assigned_at": None,
    }]


def test_owner_can_assign_verified_organization_affiliation(monkeypatch):
    target_id = "507f1f77bcf86cd799439011"
    organization_id = "507f1f77bcf86cd799439012"
    target = {
        "_id": target_id,
        "email": "artist@example.com",
        "name": "Artist",
        "verification_status": "verified",
        "verification_type": "blue",
        "social_affiliations": [],
    }
    organization = {
        "_id": organization_id,
        "name": "The Record Base",
        "social_handle": "therecordbase",
        "social_profile_image_url": "/uploads/social/trb.png",
        "verification_status": "verified",
        "verification_type": "gray",
    }

    class Users:
        def __init__(self):
            self.docs = {target_id: dict(target), organization_id: dict(organization)}

        async def find_one(self, query, *_args, **_kwargs):
            requested = str(query.get("_id"))
            return dict(self.docs[requested]) if requested in self.docs else None

        async def update_one(self, query, update):
            requested = str(query.get("_id"))
            self.docs[requested].update(update.get("$set", {}))
            return SimpleNamespace(matched_count=1, modified_count=1)

    users = Users()
    monkeypatch.setattr(server, "db", SimpleNamespace(users=users))
    monkeypatch.setattr(server, "get_current_user", AsyncMock(return_value={"_id": "owner-1", "role": "owner", "email": "owner@example.com"}))
    monkeypatch.setattr(server, "require_admin_panel_access", lambda *_args, **_kwargs: None)
    monkeypatch.setattr(server, "log_audit_event", AsyncMock(return_value=None))
    monkeypatch.setattr(server, "create_user_notification", AsyncMock(return_value=None))
    monkeypatch.setattr(server, "send_notification_email", AsyncMock(return_value=None))

    result = asyncio.run(server.update_admin_social_user_affiliation(
        target_id,
        server.SocialAffiliationUpdate(
            organization_user_id=organization_id,
            action="assign",
            relationship="staff",
            reason="CEO officially represents The Record Base.",
        ),
        SimpleNamespace(),
    ))

    assert result["affiliations"][0]["name"] == "The Record Base"
    assert result["affiliations"][0]["relationship"] == "staff"
    assert users.docs[target_id]["social_affiliations"][0]["organization_user_id"] == organization_id
    assert users.docs[target_id]["social_affiliations"][0]["assigned_by"] == "owner-1"


def test_social_publish_moderation_fields_hold_uncertain_content_for_review():
    fields = server.build_social_publish_moderation_fields({
        "matched": True,
        "action": "review",
        "risk_score": 54,
        "category": "harassment",
        "signals": ["elevated_posting_velocity"],
    }, "post", "2026-07-23T12:00:00+00:00")

    assert fields["review_status"] == "pending_review"
    assert fields["visibility"] == "private"
    assert fields["auto_removed"] is False
    assert fields["auto_held_for_review"] is True
    assert fields["auto_moderation"]["risk_score"] == 54


def test_social_safety_engine_only_urgent_locks_severe_categories(monkeypatch):
    class RuleCursor:
        def __init__(self, rules):
            self.rules = rules

        async def to_list(self, _limit):
            return list(self.rules)

    settings = {
        **server.default_social_auto_moderation_settings(),
        "enabled": True,
        "ai_enabled": True,
        "evasion_detection_enabled": True,
        "behavioral_risk_enabled": False,
        "auto_lock_enabled": True,
        "review_threshold": 40,
        "remove_threshold": 70,
        "urgent_threshold": 90,
        "auto_lock_hours": 24,
        "allowlist_phrases": [],
    }
    monkeypatch.setattr(server, "load_social_auto_moderation_settings", AsyncMock(return_value=settings))
    monkeypatch.setattr(server, "db", SimpleNamespace(social_blocked_keywords=SimpleNamespace(find=lambda *_args, **_kwargs: RuleCursor([]))))
    monkeypatch.setattr(server, "get_social_ai_moderation", AsyncMock(side_effect=[
        {"available": True, "scores": {"violence": 0.98}, "categories": {"violence": True}},
        {"available": True, "scores": {"harassment/threatening": 0.98}, "categories": {"harassment/threatening": True}},
    ]))

    violence = asyncio.run(server.evaluate_social_auto_moderation("A fictional violent scene", "post"))
    threat = asyncio.run(server.evaluate_social_auto_moderation("I am going to hurt you", "post"))

    assert violence["category"] == "violence"
    assert violence["action"] == "remove"
    assert threat["category"] == "threats"
    assert threat["action"] == "urgent_lock"


def test_social_ai_moderation_supports_gemini_backend_provider(monkeypatch):
    captured = {}

    class GeminiResponse:
        def raise_for_status(self):
            return None

        def json(self):
            scores = {category: 0 for category in server.SOCIAL_AI_SOURCE_CATEGORIES}
            scores["harassment/threatening"] = 0.86
            return {
                "candidates": [{
                    "content": {
                        "parts": [{"text": server.json.dumps({"flagged": True, "scores": scores})}],
                    },
                }],
            }

    def fake_post(url, *, headers, json, timeout):
        captured.update({"url": url, "headers": headers, "payload": json, "timeout": timeout})
        return GeminiResponse()

    monkeypatch.setenv("SOCIAL_AI_PROVIDER", "gemini")
    monkeypatch.setenv("GEMINI_API_KEY", "test-gemini-key")
    monkeypatch.setattr(server.requests, "post", fake_post)

    result = asyncio.run(server.get_social_ai_moderation(
        "This is a test moderation sample.",
        None,
        {"ai_enabled": True, "ai_provider": "gemini", "ai_model": "gemini-3.5-flash-lite"},
    ))

    assert result["available"] is True
    assert result["provider"] == "gemini"
    assert result["scores"]["harassment/threatening"] == 0.86
    assert result["categories"]["harassment/threatening"] is True
    assert captured["headers"]["x-goog-api-key"] == "test-gemini-key"
    assert "test-gemini-key" not in captured["url"]
    assert captured["url"].endswith("/models/gemini-3.5-flash-lite:generateContent")
    assert captured["payload"]["generationConfig"]["responseMimeType"] == "application/json"


def test_social_ai_moderation_reports_missing_gemini_key(monkeypatch):
    monkeypatch.setenv("SOCIAL_AI_PROVIDER", "gemini")
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)

    result = asyncio.run(server.get_social_ai_moderation(
        "Clean sample",
        None,
        {"ai_enabled": True, "ai_provider": "gemini", "ai_model": "gemini-3.5-flash-lite"},
    ))

    assert result["available"] is False
    assert result["provider"] == "gemini"
    assert result["error"] == "GEMINI_API_KEY is not configured"


def test_social_ai_moderation_falls_back_when_configured_gemini_model_is_retired(monkeypatch):
    requested_urls = []

    class RetiredModelResponse:
        status_code = 404

        def raise_for_status(self):
            raise server.requests.HTTPError("model retired", response=self)

    class CurrentModelResponse:
        status_code = 200

        def raise_for_status(self):
            return None

        def json(self):
            scores = {category: 0 for category in server.SOCIAL_AI_SOURCE_CATEGORIES}
            return {
                "candidates": [{
                    "content": {
                        "parts": [{"text": server.json.dumps({"flagged": False, "scores": scores})}],
                    },
                }],
            }

    def fake_post(url, **_kwargs):
        requested_urls.append(url)
        return RetiredModelResponse() if "gemini-2.5-flash-lite" in url else CurrentModelResponse()

    monkeypatch.setenv("GEMINI_API_KEY", "test-gemini-key")
    monkeypatch.setattr(server.requests, "post", fake_post)

    result = asyncio.run(server.get_social_ai_moderation(
        "Clean sample",
        None,
        {"ai_enabled": True, "ai_provider": "gemini", "ai_model": "gemini-2.5-flash-lite"},
    ))

    assert result["available"] is True
    assert result["model"] == "gemini-3.5-flash-lite"
    assert result["requested_model"] == "gemini-2.5-flash-lite"
    assert result["model_fallback_used"] is True
    assert len(requested_urls) == 2


def test_boardroom_day_window_uses_denver_calendar_day():
    window = server.get_boardroom_day_window(datetime(2026, 7, 24, 3, 30, tzinfo=timezone.utc))

    assert window["date"] == "2026-07-23"
    assert window["timezone"] == "America/Denver"
    assert window["start_at"] == "2026-07-23T06:00:00+00:00"
    assert window["end_at"] == "2026-07-24T06:00:00+00:00"


def test_boardroom_daily_breakdown_uses_gemini_structured_json(monkeypatch):
    class GeminiResponse:
        status_code = 200

        def raise_for_status(self):
            return None

        def json(self):
            return {
                "candidates": [{
                    "content": {
                        "parts": [{
                            "text": '{"headline":"Queue moving steadily","summary":"Two releases were approved today.","wins":["Two approvals completed"],"watchouts":["One release risk remains"],"priorities":["Review the release risk"]}'
                        }]
                    }
                }]
            }

    captured = {}

    def fake_post(url, **kwargs):
        captured["url"] = url
        captured["payload"] = kwargs["json"]
        return GeminiResponse()

    snapshot = {
        "date": "2026-07-24",
        "timezone": "America/Denver",
        "activity": {"releases_submitted": 3, "releases_approved": 2, "releases_rejected": 0},
        "backlog": {"release_queue": 4, "release_risks": 1, "open_support_tickets": 2},
        "recent_activity": [],
    }
    monkeypatch.setenv("GEMINI_API_KEY", "test-gemini-key")
    monkeypatch.setenv("GEMINI_BOARDROOM_MODEL", "gemini-3.5-flash-lite")
    monkeypatch.setattr(server.requests, "post", fake_post)

    result = asyncio.run(server.generate_boardroom_daily_ai_breakdown(snapshot))

    assert result["provider"] == "gemini"
    assert result["model"] == "gemini-3.5-flash-lite"
    assert result["headline"] == "Queue moving steadily"
    assert result["priorities"] == ["Review the release risk"]
    assert captured["url"].endswith("/models/gemini-3.5-flash-lite:generateContent")
    assert captured["payload"]["generationConfig"]["responseMimeType"] == "application/json"


def test_boardroom_daily_breakdown_has_explainable_fallback_without_ai(monkeypatch):
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    snapshot = {
        "activity": {"releases_submitted": 2, "releases_approved": 1, "releases_rejected": 0, "new_users": 1},
        "backlog": {"release_queue": 5, "release_risks": 2, "open_support_tickets": 3, "pending_withdrawals": 1},
    }

    result = asyncio.run(server.generate_boardroom_daily_ai_breakdown(snapshot))

    assert result["provider"] == "fallback"
    assert "2 release submission(s)" in result["headline"]
    assert any("release risk" in item for item in result["watchouts"])
    assert result["priorities"]


def test_social_post_creation_is_publish_first_and_returns_safe_removal_state(monkeypatch):
    class InsertCollection:
        def __init__(self):
            self.docs = []

        async def insert_one(self, doc):
            self.docs.append(dict(doc))
            return SimpleNamespace(inserted_id=doc["id"])

    posts = InsertCollection()
    user = {
        "_id": "507f1f77bcf86cd799439011",
        "email": "artist@example.com",
        "name": "Artist",
        "role": "artist",
    }
    decisions = [
        {"matched": False, "enabled": True},
        {"matched": True, "enabled": True, "rule_id": "rule-threat", "keyword": "i will kill you", "category": "threats", "scope": "all"},
    ]
    monkeypatch.setattr(server, "db", SimpleNamespace(social_posts=posts))
    monkeypatch.setattr(server, "get_current_user", AsyncMock(return_value=user))
    monkeypatch.setattr(server, "get_owned_artist_for_social", AsyncMock(return_value=None))
    monkeypatch.setattr(server, "get_release_for_social_attachment", AsyncMock(return_value=None))
    monkeypatch.setattr(server, "evaluate_social_auto_moderation", AsyncMock(side_effect=decisions))
    monkeypatch.setattr(server, "record_social_auto_moderation_event", AsyncMock(return_value=None))
    monkeypatch.setattr(server, "log_activity_event", AsyncMock(return_value=None))
    monkeypatch.setattr(server, "serialize_social_post", AsyncMock(side_effect=lambda post, *_args, **_kwargs: dict(post)))

    published = asyncio.run(server.create_social_post(server.SocialPostCreate(body="New music is out"), SimpleNamespace()))
    removed = asyncio.run(server.create_social_post(server.SocialPostCreate(body="I will kill you"), SimpleNamespace()))

    assert published["published"] is True
    assert published["auto_removed"] is False
    assert posts.docs[0]["review_status"] == "approved"
    assert posts.docs[0]["visibility"] == "public"
    assert posts.docs[0]["approved_at"]
    assert removed["published"] is False
    assert removed["auto_removed"] is True
    assert removed["moderation_reason"] == "Automatically removed by the threats content rule."
    assert posts.docs[1]["review_status"] == "rejected"
    assert posts.docs[1]["visibility"] == "private"
    assert "i will kill you" not in removed["moderation_reason"].lower()


def test_social_comment_creation_publishes_and_counts_only_clean_replies(monkeypatch):
    class CommentCollection:
        def __init__(self):
            self.docs = []

        async def insert_one(self, doc):
            self.docs.append(dict(doc))
            return SimpleNamespace(inserted_id=doc["id"])

    class PostCollection:
        def __init__(self):
            self.increments = 0

        async def update_one(self, _query, update):
            self.increments += int(update.get("$inc", {}).get("comment_count", 0))
            return SimpleNamespace(modified_count=1)

    comments = CommentCollection()
    posts = PostCollection()
    user = {"_id": "507f1f77bcf86cd799439011", "name": "Fan", "role": "artist"}
    monkeypatch.setattr(server, "db", SimpleNamespace(social_comments=comments, social_posts=posts))
    monkeypatch.setattr(server, "get_current_user", AsyncMock(return_value=user))
    monkeypatch.setattr(server, "load_available_social_post", AsyncMock(return_value={"id": "post-1", "comments_locked": False}))
    monkeypatch.setattr(server, "evaluate_social_auto_moderation", AsyncMock(side_effect=[
        {"matched": False, "enabled": True},
        {"matched": True, "enabled": True, "rule_id": "rule-1", "keyword": "kill yourself", "category": "harassment", "scope": "all"},
    ]))
    monkeypatch.setattr(server, "record_social_auto_moderation_event", AsyncMock(return_value=None))

    clean = asyncio.run(server.create_social_comment("post-1", server.SocialCommentCreate(body="Great release"), SimpleNamespace()))
    blocked = asyncio.run(server.create_social_comment("post-1", server.SocialCommentCreate(body="Kill yourself"), SimpleNamespace()))

    assert clean["published"] is True
    assert comments.docs[0]["approved_at"]
    assert blocked["auto_removed"] is True
    assert comments.docs[1]["review_status"] == "rejected"
    assert posts.increments == 1


def test_approved_social_post_appeal_restores_content_and_audit_history(monkeypatch):
    admin = {"_id": "admin-1", "email": "moderator@example.com", "role": "owner"}
    appeal = {"id": "appeal-1", "target_type": "post", "target_id": "post-1", "status": "pending"}
    target = {
        "id": "post-1",
        "review_status": "rejected",
        "visibility": "private",
        "moderation_status": "actioned",
        "auto_removed": True,
    }
    appeals = SimpleNamespace(
        find_one=AsyncMock(return_value=appeal),
        update_one=AsyncMock(return_value=SimpleNamespace(matched_count=1)),
    )
    posts = SimpleNamespace(
        find_one=AsyncMock(return_value=target),
        find_one_and_update=AsyncMock(return_value=target),
        update_one=AsyncMock(),
    )
    monkeypatch.setattr(server, "db", SimpleNamespace(social_appeals=appeals, social_posts=posts, social_comments=SimpleNamespace()))
    monkeypatch.setattr(server, "get_current_user", AsyncMock(return_value=admin))
    monkeypatch.setattr(server, "require_admin_panel_access", Mock(return_value=None))
    monkeypatch.setattr(server, "log_audit_event", AsyncMock(return_value=None))

    result = asyncio.run(server.update_admin_social_appeal(
        "appeal-1",
        server.SocialAppealReviewUpdate(status="approved", note="The rule match was contextual."),
        SimpleNamespace(),
    ))

    assert result["restored"] is True
    assert result["restoration_status"] == "restored"
    target_update = posts.find_one_and_update.await_args.args[1]
    assert target_update["$set"]["review_status"] == "approved"
    assert target_update["$set"]["visibility"] == "public"
    assert target_update["$set"]["moderation_status"] == "cleared"
    assert target_update["$set"]["approved_at"]
    assert target_update["$set"]["auto_removed"] is False
    assert target_update["$push"]["action_history"]["action"] == "post_appeal_restored"
    appeal_update = appeals.update_one.await_args.args[1]
    assert appeal_update["$set"]["status"] == "approved"
    assert appeal_update["$set"]["restored"] is True


@pytest.mark.parametrize(("existing_status", "expected_parent_updates"), [("rejected", 1), ("approved", 0)])
def test_approved_social_comment_appeal_restores_and_counts_only_a_transition(monkeypatch, existing_status, expected_parent_updates):
    admin = {"_id": "admin-1", "email": "moderator@example.com", "role": "owner"}
    appeal = {"id": "appeal-comment", "target_type": "comment", "target_id": "comment-1", "status": "pending"}
    target = {
        "id": "comment-1",
        "post_id": "post-1",
        "review_status": existing_status,
        "visibility": "private" if existing_status != "approved" else "public",
        "moderation_status": "actioned" if existing_status != "approved" else "cleared",
    }
    appeals = SimpleNamespace(
        find_one=AsyncMock(return_value=appeal),
        update_one=AsyncMock(return_value=SimpleNamespace(matched_count=1)),
    )
    comments = SimpleNamespace(
        find_one=AsyncMock(return_value=target),
        find_one_and_update=AsyncMock(return_value=target),
    )
    posts = SimpleNamespace(update_one=AsyncMock(return_value=SimpleNamespace(matched_count=1)))
    monkeypatch.setattr(server, "db", SimpleNamespace(social_appeals=appeals, social_posts=posts, social_comments=comments))
    monkeypatch.setattr(server, "get_current_user", AsyncMock(return_value=admin))
    monkeypatch.setattr(server, "require_admin_panel_access", Mock(return_value=None))
    monkeypatch.setattr(server, "log_audit_event", AsyncMock(return_value=None))

    result = asyncio.run(server.update_admin_social_appeal(
        "appeal-comment",
        server.SocialAppealReviewUpdate(status="approved", note="Reply restored after review."),
        SimpleNamespace(),
    ))

    assert result["restored"] is True
    comment_update = comments.find_one_and_update.await_args.args[1]
    assert comment_update["$set"]["review_status"] == "approved"
    assert comment_update["$set"]["visibility"] == "public"
    assert comment_update["$set"]["moderation_status"] == "cleared"
    assert comment_update["$push"]["action_history"]["action"] == "comment_appeal_restored"
    assert posts.update_one.await_count == expected_parent_updates
    if expected_parent_updates:
        assert posts.update_one.await_args.args[1] == {"$inc": {"comment_count": 1}}


def test_rejected_social_appeal_does_not_restore_target(monkeypatch):
    admin = {"_id": "admin-1", "email": "moderator@example.com", "role": "owner"}
    appeal = {"id": "appeal-reject", "target_type": "post", "target_id": "post-1", "status": "pending"}
    appeals = SimpleNamespace(
        find_one=AsyncMock(return_value=appeal),
        update_one=AsyncMock(return_value=SimpleNamespace(matched_count=1)),
    )
    posts = SimpleNamespace(find_one=AsyncMock(), find_one_and_update=AsyncMock(), update_one=AsyncMock())
    monkeypatch.setattr(server, "db", SimpleNamespace(social_appeals=appeals, social_posts=posts, social_comments=SimpleNamespace()))
    monkeypatch.setattr(server, "get_current_user", AsyncMock(return_value=admin))
    monkeypatch.setattr(server, "require_admin_panel_access", Mock(return_value=None))
    monkeypatch.setattr(server, "log_audit_event", AsyncMock(return_value=None))

    result = asyncio.run(server.update_admin_social_appeal(
        "appeal-reject",
        server.SocialAppealReviewUpdate(status="rejected", note="Original decision upheld."),
        SimpleNamespace(),
    ))

    assert result["restored"] is False
    assert result["restoration_status"] is None
    posts.find_one.assert_not_awaited()
    posts.find_one_and_update.assert_not_awaited()
    posts.update_one.assert_not_awaited()
    assert appeals.update_one.await_args.args[1]["$set"]["status"] == "rejected"


def test_approved_social_appeal_records_missing_target_without_restoring(monkeypatch):
    admin = {"_id": "admin-1", "email": "moderator@example.com", "role": "owner"}
    appeal = {"id": "appeal-missing", "target_type": "post", "target_id": "missing-post", "status": "pending"}
    appeals = SimpleNamespace(
        find_one=AsyncMock(return_value=appeal),
        update_one=AsyncMock(return_value=SimpleNamespace(matched_count=1)),
    )
    posts = SimpleNamespace(find_one=AsyncMock(return_value=None), find_one_and_update=AsyncMock())
    monkeypatch.setattr(server, "db", SimpleNamespace(social_appeals=appeals, social_posts=posts, social_comments=SimpleNamespace()))
    monkeypatch.setattr(server, "get_current_user", AsyncMock(return_value=admin))
    monkeypatch.setattr(server, "require_admin_panel_access", Mock(return_value=None))
    monkeypatch.setattr(server, "log_audit_event", AsyncMock(return_value=None))

    result = asyncio.run(server.update_admin_social_appeal(
        "appeal-missing",
        server.SocialAppealReviewUpdate(status="approved", note="Approve after review."),
        SimpleNamespace(),
    ))

    assert result == {
        "message": "Appeal approved, but the referenced content no longer exists",
        "restored": False,
        "restoration_status": "target_missing",
    }
    posts.find_one_and_update.assert_not_awaited()
    appeal_update = appeals.update_one.await_args.args[1]
    assert appeal_update["$set"]["status"] == "approved"
    assert appeal_update["$set"]["restoration_status"] == "target_missing"
    assert appeal_update["$push"]["action_history"]["metadata"]["restoration_status"] == "target_missing"


def test_developer_api_scopes_cover_documented_v1_surface():
    expected_scopes = {
        "account:read",
        "releases:read",
        "releases:write",
        "uploads:write",
        "releases:submit",
        "analytics:read",
        "bank:read",
        "support:read",
        "support:write",
        "awards:read",
        "awards:write",
        "content_id:read",
        "content_id:write",
        "sites:read",
        "sites:write",
        "team:read",
        "vevo:read",
        "vevo:write",
        "billing:read",
    }

    assert expected_scopes.issubset(server.DEVELOPER_API_ALLOWED_SCOPES)


def test_content_id_applications_scope_active_references_to_current_account(monkeypatch):
    def matches_query(doc, query):
        if not query:
            return True
        for key, expected in query.items():
            if key == "$and":
                if not all(matches_query(doc, clause) for clause in expected):
                    return False
                continue
            if key == "$or":
                if not any(matches_query(doc, clause) for clause in expected):
                    return False
                continue
            value = doc.get(key)
            if isinstance(expected, dict):
                if "$ne" in expected and value == expected["$ne"]:
                    return False
                if "$in" in expected and value not in expected["$in"]:
                    return False
                if "$nin" in expected and value in expected["$nin"]:
                    return False
                continue
            if value != expected:
                return False
        return True

    class FakeCursor:
        def __init__(self, docs):
            self.docs = list(docs)

        def sort(self, *_args, **_kwargs):
            return self

        async def to_list(self, _limit):
            return list(self.docs)

    class FakeCollection:
        def __init__(self, docs):
            self.docs = list(docs)
            self.queries = []

        def find(self, query, *_args, **_kwargs):
            self.queries.append(query)
            return FakeCursor([doc for doc in self.docs if matches_query(doc, query)])

    releases = FakeCollection([
        {"id": "owned-release", "user_id": "user-1"},
        {"id": "other-release", "user_id": "user-2"},
    ])
    content_cases = FakeCollection([
        {
            "id": "owned-case",
            "type": "application",
            "status": "CONTENT_ID_ACCEPTED",
            "created_by_user_id": "user-1",
            "release_id": "owned-release",
            "content_id_track_title": "Owned Song",
            "content_id_track_title_normalized": "owned song",
            "content_id_track_isrc": "OWNED123",
            "sourceaudio_claim_ids": ["owned-claim"],
        },
        {
            "id": "other-case",
            "type": "application",
            "status": "CONTENT_ID_ACCEPTED",
            "created_by_user_id": "user-2",
            "release_id": "other-release",
            "content_id_track_title": "Other Song",
            "content_id_track_title_normalized": "other song",
            "content_id_track_isrc": "OTHER999",
            "sourceaudio_claim_ids": ["other-claim"],
        },
    ])

    async def fake_current_user(_request):
        return {"_id": "user-1", "email": "artist@example.com", "role": "artist"}

    monkeypatch.setattr(server, "db", SimpleNamespace(releases=releases, youtube_content_id_cases=content_cases))
    monkeypatch.setattr(server, "get_current_user", fake_current_user)
    monkeypatch.setattr(server, "require_non_viewer", lambda *_args, **_kwargs: None)

    result = asyncio.run(server.get_my_content_id_applications(SimpleNamespace()))

    assert [item["id"] for item in result["items"]] == ["owned-case"]
    assert result["active_isrcs"] == ["OWNED123"]
    assert result["active_track_titles"] == ["owned song"]
    assert "OTHER999" not in result["active_isrcs"]
    assert "other song" not in result["active_track_titles"]


def test_content_id_album_preflight_rejects_duplicate_isrcs(monkeypatch):
    class EmptyCases:
        async def find_one(self, _query, _projection=None):
            return None

    async def no_library_duplicate(*_args, **_kwargs):
        return None

    monkeypatch.setattr(server, "db", SimpleNamespace(youtube_content_id_cases=EmptyCases()))
    monkeypatch.setattr(server, "_find_existing_content_id_library_case", no_library_duplicate)
    release = {
        "id": "duplicate-isrc-album",
        "title": "Duplicate Album",
        "tracks": [
            {"track_number": 1, "title": "First", "isrc": "TRB000000001"},
            {"track_number": 2, "title": "Second", "isrc": "TRB000000001"},
        ],
    }

    with pytest.raises(server.HTTPException) as exc_info:
        asyncio.run(server.validate_content_id_album_tracks(release))

    assert exc_info.value.status_code == 409
    assert "same ISRC" in exc_info.value.detail


def test_content_id_album_preflight_rejects_duplicate_audio(monkeypatch, tmp_path):
    class EmptyCases:
        async def find_one(self, _query, _projection=None):
            return None

    async def no_library_duplicate(*_args, **_kwargs):
        return None

    audio_one = tmp_path / "one.wav"
    audio_two = tmp_path / "two.wav"
    audio_one.write_bytes(b"same-content-id-audio")
    audio_two.write_bytes(b"same-content-id-audio")
    paths = {1: str(audio_one), 2: str(audio_two)}
    monkeypatch.setattr(server, "db", SimpleNamespace(youtube_content_id_cases=EmptyCases()))
    monkeypatch.setattr(server, "_find_existing_content_id_library_case", no_library_duplicate)
    monkeypatch.setattr(server, "_sourceaudio_track_audio_path", lambda _release, track: paths[int(track["track_number"])])
    monkeypatch.setattr(server, "_content_id_existing_release_audio", lambda _release, track_number: (f"/audio/{track_number}", f"{track_number}.wav"))
    release = {
        "id": "duplicate-audio-album",
        "title": "Duplicate Audio Album",
        "tracks": [
            {"track_number": 1, "title": "First", "isrc": "TRB000000001"},
            {"track_number": 2, "title": "Second", "isrc": "TRB000000002"},
        ],
    }

    with pytest.raises(server.HTTPException) as exc_info:
        asyncio.run(server.validate_content_id_album_tracks(release))

    assert exc_info.value.status_code == 409
    assert "same audio" in exc_info.value.detail


def test_content_id_rescan_fields_clear_old_matches_and_queue_a_fresh_scan():
    fields = server.build_content_id_rescan_fields(actor_id="user-1")

    assert fields["content_id_acrcloud_status"] == "queued"
    assert fields["content_id_acrcloud_matches"] == []
    assert fields["content_id_acrcloud_warnings"] == []
    assert fields["content_id_acrcloud_confidence"] == 0.0
    assert fields["content_id_acrcloud_scanned_at"] is None
    assert fields["content_id_acrcloud_rescan_requested_by"] == "user-1"
    assert fields["content_id_acrcloud_rescan_requested_at"]


def test_content_id_bulk_rescan_ids_are_deduplicated_and_limited():
    assert server.normalize_content_id_bulk_rescan_case_ids([" case-1 ", "case-2", "case-1", ""]) == ["case-1", "case-2"]

    with pytest.raises(server.HTTPException) as exc_info:
        server.normalize_content_id_bulk_rescan_case_ids([f"case-{index}" for index in range(51)])

    assert exc_info.value.status_code == 400
    assert "50 songs" in exc_info.value.detail


def test_content_id_bulk_reject_ids_are_deduplicated_and_limited():
    assert server.normalize_content_id_bulk_reject_case_ids([" case-1 ", "case-2", "case-1", ""]) == ["case-1", "case-2"]

    with pytest.raises(server.HTTPException) as exc_info:
        server.normalize_content_id_bulk_reject_case_ids([f"case-{index}" for index in range(51)])

    assert exc_info.value.status_code == 400
    assert "50 applications" in exc_info.value.detail


def test_admin_takedown_panel_includes_unexported_requested_releases(monkeypatch):
    class FakeCursor:
        def __init__(self, docs):
            self.docs = list(docs)

        def sort(self, *_args, **_kwargs):
            return self

        async def to_list(self, _limit):
            return list(self.docs)

    class FakeReleaseCollection:
        def __init__(self):
            self.query = None

        def find(self, query):
            self.query = query
            return FakeCursor([{"id": "api-release", "status": "takedown_requested", "exported_at": None}])

    fake_releases = FakeReleaseCollection()

    async def fake_current_user(_request):
        return {"_id": "admin-1", "role": "admin"}

    monkeypatch.setattr(server, "db", SimpleNamespace(releases=fake_releases))
    monkeypatch.setattr(server, "get_current_user", fake_current_user)
    monkeypatch.setattr(server, "require_admin_panel_access", lambda *_args, **_kwargs: None)

    result = asyncio.run(server.get_admin_takedowns(SimpleNamespace()))

    assert result[0]["id"] == "api-release"
    assert fake_releases.query == {"status": "takedown_requested"}


def test_chat_members_list_excludes_base_platform_users_and_uses_b2b_accounts(monkeypatch):
    class FakeCursor:
        def __init__(self, docs):
            self.docs = list(docs)

        def sort(self, *_args, **_kwargs):
            return self

        async def to_list(self, _limit):
            return list(self.docs)

    class FakeCollection:
        def __init__(self, docs):
            self.docs = [dict(doc) for doc in docs]
            self.updated = []

        def find(self, query, *_args, **_kwargs):
            if not query:
                return FakeCursor(self.docs)
            matches = []
            for doc in self.docs:
                ok = True
                for key, value in query.items():
                    if isinstance(value, dict) and "$in" in value:
                        if doc.get(key) not in value["$in"]:
                            ok = False
                            break
                    elif doc.get(key) != value:
                        ok = False
                        break
                if ok:
                    matches.append(doc)
            return FakeCursor(matches)

        async def update_one(self, query, update):
            for doc in self.docs:
                if all(doc.get(key) == value for key, value in query.items()):
                    self.updated.append((query, update))
                    if "$set" in update:
                        doc.update(update["$set"])
                    if "$unset" in update:
                        for field in update["$unset"]:
                            doc.pop(field, None)
                    return SimpleNamespace(matched_count=1)
            self.updated.append((query, update))
            return SimpleNamespace(matched_count=0)

    fake_b2b_users = FakeCollection([
        {"_id": "b2b-1", "email": "owner@label.com", "name": "B2B Owner", "role": "tenant_super_admin", "tenant_id": "tenant-1"},
    ])
    fake_base_users = FakeCollection([
        {"_id": "base-1", "email": "owner@example.com", "name": "Base Owner", "role": "admin"},
    ])
    fake_tenants = FakeCollection([
        {"id": "tenant-1", "name": "Label One", "slug": "label-one"},
    ])
    fake_db = SimpleNamespace(users=fake_b2b_users, tenants=fake_tenants, chat_roles=FakeCollection([]))
    fake_base_db = SimpleNamespace(users=fake_base_users)

    monkeypatch.setattr(server.b2b_api, "db", fake_db)
    monkeypatch.setattr(server.b2b_api, "base_db", fake_base_db)

    result = asyncio.run(server.b2b_api.list_chat_users())

    assert [user["id"] for user in result["users"]] == ["b2b-1"]
    assert result["users"][0]["tenant_name"] == "Label One"
    assert result["users"][0]["source"] == "b2b"
    assert "_id" not in result["users"][0]

    asyncio.run(server.b2b_api.assign_chat_role("b2b-1", server.b2b_api.AssignRoleReq(chat_role_id=None)))
    assert fake_b2b_users.docs[0].get("chat_role_id") is None
    assert fake_b2b_users.updated[0][0] == {"id": "b2b-1"}
    assert fake_base_users.updated == []


def test_announcement_channel_allows_only_selected_posting_roles(monkeypatch):
    class FakeCursor:
        def __init__(self, docs):
            self.docs = list(docs)

        def sort(self, *_args, **_kwargs):
            return self

        async def to_list(self, _limit):
            return list(self.docs)

    class FakeCollection:
        def __init__(self, docs=None):
            self.docs = [dict(doc) for doc in (docs or [])]
            self.inserted = []

        def find(self, query, *_args, **_kwargs):
            return FakeCursor(self.docs)

        async def find_one(self, query, *_args, **_kwargs):
            for doc in self.docs:
                if all(doc.get(key) == value for key, value in query.items()):
                    return dict(doc)
            return None

        async def insert_one(self, doc):
            self.inserted.append(dict(doc))

    fake_channel = {
        "id": "announcement-1",
        "slug": "announcements",
        "name": "# announcements",
        "description": "Platform updates",
        "type": "announcement",
        "color": "#F59E0B",
        "allowed_roles": ["tenant_admin"],
        "allowed_chat_role_ids": [],
    }
    async def fake_find_one(*_args, **_kwargs):
        return fake_channel

    fake_db = SimpleNamespace(
        chat_channels=SimpleNamespace(find_one=fake_find_one, find=lambda *_args, **_kwargs: FakeCursor([fake_channel])),
        chat_messages=FakeCollection(),
        chat_notifications=FakeCollection(),
        chat_roles=FakeCollection(),
        users=SimpleNamespace(find_one=lambda *_args, **_kwargs: None),
    )

    class FakeWsManager:
        async def broadcast(self, *_args, **_kwargs):
            return None

    monkeypatch.setattr(server.b2b_api, "db", fake_db)
    monkeypatch.setattr(server.b2b_api, "ws_manager", FakeWsManager())

    with pytest.raises(server.HTTPException) as exc:
        asyncio.run(server.b2b_api.post_message("announcement-1", server.b2b_api.ChatMessageCreateReq(body="Nope"), user={"id": "user-1", "name": "Artist", "role": "artist"}))
    assert exc.value.status_code == 403

    result = asyncio.run(server.b2b_api.post_message("announcement-1", server.b2b_api.ChatMessageCreateReq(body="Allowed"), user={"id": "user-2", "name": "Label Admin", "role": "tenant_admin"}))
    assert result["message"]["body"] == "Allowed"



def test_b2b_file_urls_and_fetch_use_b2b_namespace(monkeypatch):
    captured = {}

    class FakeCollection:
        def find_one(self, query):
            captured["query"] = query
            return {
                "id": "file-1",
                "storage_path": "uploads/b2b/tenant-1/audio/file-1.mp3",
                "original_filename": "song.mp3",
                "content_type": "audio/mpeg",
                "is_deleted": False,
            }

    class FakeDb:
        b2b_files = FakeCollection()

    class FakeClient:
        def __init__(self, url):
            captured["mongo_url"] = url

        def __getitem__(self, name):
            captured["db_name"] = name
            return FakeDb()

        def close(self):
            captured["closed"] = True

    monkeypatch.setenv("MONGO_URL", "mongodb://test")
    monkeypatch.setenv("DB_NAME", "test_db")
    monkeypatch.setattr(server.b2b_api, "get_object", lambda path: (b"audio", "audio/mpeg"))
    monkeypatch.setattr("pymongo.MongoClient", FakeClient)

    assert server.b2b_api._public_file_url("file-1").startswith("/api/b2b/files/file-1?sig=")
    data, filename, content_type = server.b2b_api._fetch_local_file("file-1")

    assert captured["db_name"] == "test_db"
    assert captured["query"] == {"id": "file-1", "is_deleted": False}
    assert captured["closed"] is True
    assert data == b"audio"
    assert filename == "song.mp3"
    assert content_type == "audio/mpeg"


def test_b2b_artist_invite_uses_b2b_frontend_url(monkeypatch):
    captured_doc = {}
    captured_email = {}

    class FakeArtistInvites:
        async def insert_one(self, doc):
            captured_doc.update(doc)
            return SimpleNamespace(inserted_id=doc["id"])

    async def fake_send_b2b_resend_email(**kwargs):
        captured_email.update(kwargs)
        return {"id": "email-1"}

    monkeypatch.setattr(server.b2b_api, "B2B_FRONTEND_URL", "https://b2b.therecordbase.com")
    monkeypatch.setattr(server.b2b_api, "db", SimpleNamespace(artist_invites=FakeArtistInvites()))
    monkeypatch.setattr(server.b2b_api, "send_b2b_resend_email", fake_send_b2b_resend_email)

    result = asyncio.run(server.b2b_api.create_artist_invite(
        server.b2b_api.ArtistInviteReq(
            artist_email="artist@example.com",
            artist_name="Example Artist",
            stage_name="Example",
        ),
        user={"id": "owner-1", "tenant_id": "tenant-1", "role": "tenant_super_admin"},
    ))

    assert captured_doc["token"]
    assert result["invite_link"] == f"https://b2b.therecordbase.com/invite/{captured_doc['token']}"
    assert result["invite_link"] in captured_email["html"]


def test_delete_takedown_release_hides_it_from_catalog(monkeypatch):
    class FakeReleaseCollection:
        def __init__(self):
            self.update = None

        async def find_one(self, query, *_args, **_kwargs):
            if query == {"id": "release-1"}:
                return {
                    "id": "release-1",
                    "user_id": "user-1",
                    "status": "takedown_requested",
                    "takedown_date": "2026-05-21T00:00:00+00:00",
                }
            return None

        async def update_one(self, query, update):
            self.update = (query, update)

    fake_releases = FakeReleaseCollection()

    async def fake_current_user(_request):
        return {"_id": "user-1", "role": "artist"}

    monkeypatch.setattr(server, "db", SimpleNamespace(releases=fake_releases))
    monkeypatch.setattr(server, "get_current_user", fake_current_user)
    monkeypatch.setattr(server, "require_non_viewer", lambda *_args, **_kwargs: None)
    monkeypatch.setattr(server, "can_access_release", lambda *_args, **_kwargs: True)

    result = asyncio.run(server.delete_release("release-1", SimpleNamespace()))

    assert result["message"] == "Release deleted from website"
    assert {"id": "release-1"} in fake_releases.update[0]["$and"]
    assert fake_releases.update[1]["$set"]["catalog_hidden"] is True
    assert fake_releases.update[1]["$set"]["hidden_from_catalog"] is True


def test_admin_resubmit_release_preserves_existing_artwork_and_audio(monkeypatch):
    original_release = {
        "id": "release-1",
        "user_id": "user-1",
        "title": "Rejected Song",
        "status": "rejected",
        "rights_certified": True,
        "artwork_path": "uploads/artwork/release-1.jpg",
        "tracks": [{"track_number": 1, "title": "Rejected Song", "audio_path": "uploads/audio/release-1.wav"}],
        "rejection_reason": "Needs fixes",
        "rejected_at": "2026-05-21T00:00:00+00:00",
    }

    class FakeReleaseCollection:
        def __init__(self):
            self.update = None

        async def find_one(self, query, *_args, **_kwargs):
            if query == {"id": "release-1"}:
                return dict(original_release)
            return None

        async def update_one(self, query, update):
            self.update = (query, update)

    fake_releases = FakeReleaseCollection()

    async def fake_current_user(_request):
        return {"_id": "admin-1", "email": "admin@example.com", "role": "admin"}

    monkeypatch.setattr(server, "db", SimpleNamespace(releases=fake_releases))
    monkeypatch.setattr(server, "get_current_user", fake_current_user)
    monkeypatch.setattr(server, "require_admin_panel_access", lambda *_args, **_kwargs: None)
    monkeypatch.setattr(server, "get_missing_release_audio_track_numbers", lambda _release: [])

    result = asyncio.run(server.admin_resubmit_release("release-1", SimpleNamespace(), BackgroundTasks()))

    assert result["status"] == "pending"
    assert {"id": "release-1"} in fake_releases.update[0]["$and"]
    update_fields = fake_releases.update[1]["$set"]
    assert update_fields["status"] == "pending"
    assert update_fields["rejection_reason"] is None
    assert "artwork_path" not in update_fields
    assert "audio_path" not in update_fields
    assert "tracks" not in update_fields
    assert original_release["artwork_path"] == "uploads/artwork/release-1.jpg"
    assert original_release["tracks"][0]["audio_path"] == "uploads/audio/release-1.wav"


def test_user_submit_rejected_release_clears_needs_fixes_state(monkeypatch):
    original_release = {
        "id": "release-1",
        "user_id": "user-1",
        "title": "Rejected Song",
        "status": "rejected",
        "rights_certified": True,
        "artwork_path": "uploads/artwork/release-1.jpg",
        "tracks": [{"track_number": 1, "title": "Rejected Song", "audio_path": "uploads/audio/release-1.wav", "lyrics": "First verse line", "credits": [{"name": "Artist One", "role": "vocalist"}, {"name": "Producer One", "role": "producer"}]}],
        "rejection_reason": "ACRCloud audio match found.",
        "rejected_at": "2026-05-21T00:00:00+00:00",
        "rejected_by": "trb_audio_rights_scan",
        "moderation_status": "FLAGGED",
        "moderation_reason": "ACRCloud audio match found.",
        "moderation_checked_at": "2026-05-21T00:00:00+00:00",
        "moderation_details": {"scan_decision": {"scan_status": "source_mismatch"}},
    }

    class FakeReleaseCollection:
        def __init__(self):
            self.update = None

        async def find_one(self, query, *_args, **_kwargs):
            if query == {"id": "release-1"}:
                return dict(original_release)
            return None

        async def update_one(self, query, update):
            self.update = (query, update)

    fake_releases = FakeReleaseCollection()

    async def fake_current_user(_request):
        return {"_id": "user-1", "email": "artist@example.com", "role": "artist"}

    async def fake_log_activity_event(**_kwargs):
        return None

    monkeypatch.setattr(server, "db", SimpleNamespace(releases=fake_releases))
    monkeypatch.setattr(server, "get_current_user", fake_current_user)
    monkeypatch.setattr(server, "require_non_viewer", lambda *_args, **_kwargs: None)
    monkeypatch.setattr(server, "can_access_release", lambda *_args, **_kwargs: True)
    monkeypatch.setattr(server, "log_activity_event", fake_log_activity_event)
    monkeypatch.setattr(server, "get_missing_release_audio_track_numbers", lambda _release: [])

    result = asyncio.run(server.submit_release("release-1", SimpleNamespace(), BackgroundTasks()))

    assert result["message"] == "Release submitted for review"
    assert {"id": "release-1"} in fake_releases.update[0]["$and"]
    update_fields = fake_releases.update[1]["$set"]
    assert update_fields["status"] == "pending"
    assert update_fields["edit_pending_review"] is False
    assert update_fields["rejection_reason"] is None
    assert update_fields["rejected_at"] is None
    assert update_fields["rejected_by"] is None
    assert update_fields["moderation_status"] == "PROCESSING"
    assert update_fields["moderation_reason"] is None
    assert update_fields["moderation_checked_at"] is None
    assert update_fields["moderation_details"] is None


def test_user_submit_requires_explicit_rights_certification(monkeypatch):
    release = {
        "id": "release-without-rights",
        "user_id": "user-1",
        "title": "Uncertified Song",
        "status": "draft",
        "rights_certified": False,
        "artwork_path": "uploads/artwork/release-without-rights.jpg",
        "tracks": [{"track_number": 1, "title": "Uncertified Song", "audio_path": "uploads/audio/release-without-rights.wav"}],
    }

    class FakeReleaseCollection:
        async def find_one(self, query, *_args, **_kwargs):
            return dict(release) if query == {"id": release["id"]} else None

    async def fake_current_user(_request):
        return {"_id": "user-1", "email": "artist@example.com", "role": "artist"}

    monkeypatch.setattr(server, "db", SimpleNamespace(releases=FakeReleaseCollection()))
    monkeypatch.setattr(server, "get_current_user", fake_current_user)
    monkeypatch.setattr(server, "require_non_viewer", lambda *_args, **_kwargs: None)
    monkeypatch.setattr(server, "can_access_release", lambda *_args, **_kwargs: True)

    with pytest.raises(server.HTTPException) as exc_info:
        asyncio.run(server.submit_release(release["id"], SimpleNamespace(), BackgroundTasks()))

    assert exc_info.value.status_code == 400
    assert "certify" in exc_info.value.detail.lower()


def test_user_submit_blocks_when_audio_file_is_not_persisted(monkeypatch, tmp_path):
    release = {
        "id": "release-missing-audio",
        "user_id": "user-1",
        "title": "Missing Master",
        "status": "draft",
        "rights_certified": True,
        "artwork_path": "uploads/artwork/release-missing-audio.jpg",
        "tracks": [{
            "track_number": 1,
            "title": "Missing Master",
            "audio_path": str(tmp_path / "not-uploaded.wav"),
        }],
    }

    class FakeReleaseCollection:
        async def find_one(self, query, *_args, **_kwargs):
            return dict(release) if query == {"id": release["id"]} else None

    async def fake_current_user(_request):
        return {"_id": "user-1", "email": "artist@example.com", "role": "artist"}

    monkeypatch.setattr(server, "db", SimpleNamespace(releases=FakeReleaseCollection()))
    monkeypatch.setattr(server, "get_current_user", fake_current_user)
    monkeypatch.setattr(server, "require_non_viewer", lambda *_args, **_kwargs: None)
    monkeypatch.setattr(server, "require_not_manual_review", lambda *_args, **_kwargs: None)
    monkeypatch.setattr(server, "can_access_release", lambda *_args, **_kwargs: True)

    with pytest.raises(server.HTTPException) as exc_info:
        asyncio.run(server.submit_release(release["id"], SimpleNamespace(), BackgroundTasks()))

    assert exc_info.value.status_code == 400
    assert "could not be confirmed" in exc_info.value.detail.lower()
    assert "track(s) 1" in exc_info.value.detail.lower()


def test_user_submit_cover_song_requires_paid_license_and_marks_needs_fixes(monkeypatch):
    release = {
        "id": "cover-release",
        "user_id": "user-1",
        "title": "Covered Song",
        "status": "draft",
        "rights_certified": True,
        "is_cover_song": True,
        "cover_song_license_requested": True,
        "cover_song_license_payment_status": "pending",
        "artwork_path": "uploads/artwork/cover-release.jpg",
        "tracks": [{"track_number": 1, "title": "Covered Song", "audio_path": "uploads/audio/cover-release.wav", "lyrics": "First verse line", "credits": [{"name": "Artist One", "role": "vocalist"}, {"name": "Producer One", "role": "producer"}]}],
    }

    class FakeReleaseCollection:
        def __init__(self):
            self.doc = dict(release)

        async def find_one(self, query, *_args, **_kwargs):
            return dict(self.doc) if query.get("id") == release["id"] else None

        async def update_one(self, _query, update):
            self.doc.update(update.get("$set", {}))
            return SimpleNamespace(matched_count=1, modified_count=1)

    releases = FakeReleaseCollection()

    async def fake_current_user(_request):
        return {"_id": "user-1", "email": "artist@example.com", "role": "artist"}

    async def async_noop(*_args, **_kwargs):
        return None

    monkeypatch.setattr(server, "db", SimpleNamespace(releases=releases))
    monkeypatch.setattr(server, "get_current_user", fake_current_user)
    monkeypatch.setattr(server, "require_non_viewer", lambda *_args, **_kwargs: None)
    monkeypatch.setattr(server, "require_not_manual_review", lambda *_args, **_kwargs: None)
    monkeypatch.setattr(server, "can_access_release", lambda *_args, **_kwargs: True)
    monkeypatch.setattr(server, "log_activity_event", async_noop)
    monkeypatch.setattr(server, "get_missing_release_audio_track_numbers", lambda _release: [])

    with pytest.raises(server.HTTPException) as exc_info:
        asyncio.run(server.submit_release(release["id"], SimpleNamespace(), BackgroundTasks()))

    assert exc_info.value.status_code == 402
    assert "checkout" in exc_info.value.detail.lower()
    assert releases.doc["status"] == "rejected"
    assert releases.doc["cover_song_license_checkout_required"] is True
    assert releases.doc["cover_song_license_resume_after_payment"] is True
    assert releases.doc["rejection_reason"] == server.COVER_SONG_LICENSE_PAYMENT_REQUIRED_MESSAGE


def test_paid_cover_song_checkout_resumes_validated_release_into_admin_queue(monkeypatch):
    release = {
        "id": "cover-release",
        "user_id": "user-1",
        "title": "Covered Song",
        "status": "rejected",
        "rights_certified": True,
        "is_cover_song": True,
        "cover_song_license_payment_status": "pending",
        "cover_song_license_resume_after_payment": True,
        "owner_approval_required": False,
        "rejection_reason": server.COVER_SONG_LICENSE_PAYMENT_REQUIRED_MESSAGE,
    }

    class FakeReleaseCollection:
        def __init__(self):
            self.doc = dict(release)

        async def find_one(self, query, *_args, **_kwargs):
            return dict(self.doc) if query.get("id") == release["id"] else None

        async def update_one(self, _query, update):
            self.doc.update(update.get("$set", {}))
            return SimpleNamespace(matched_count=1, modified_count=1)

    releases = FakeReleaseCollection()

    async def async_noop(*_args, **_kwargs):
        return None

    monkeypatch.setattr(server, "db", SimpleNamespace(releases=releases))
    monkeypatch.setattr(server, "log_activity_event", async_noop)
    background_tasks = BackgroundTasks()

    result = asyncio.run(server.apply_release_addons_checkout(
        {
            "release_id": release["id"],
            "user_id": "user-1",
            "user_email": "artist@example.com",
            "selected_addons": ["priority_release", "cover_song_license"],
            "priority_release_selected": True,
            "priority_release_amount_cents": server.PRIORITY_RELEASE_CONFIG["amount_cents"],
            "cover_song_license_selected": True,
            "cover_song_license_amount_cents": server.COVER_SONG_LICENSE_CONFIG["amount_cents"],
            "cover_song_license_product_id": server.COVER_SONG_LICENSE_CONFIG["product_id"],
            "cover_song_license_price_id": server.COVER_SONG_LICENSE_CONFIG["price_id"],
        },
        amount_total=server.PRIORITY_RELEASE_CONFIG["amount_cents"] + server.COVER_SONG_LICENSE_CONFIG["amount_cents"],
        currency="usd",
        session_id="cs_cover_paid",
        background_tasks=background_tasks,
    ))

    assert result == {
        "cover_song_license_paid": True,
        "release_resumed": True,
        "release_submission_status": "pending",
    }
    assert releases.doc["status"] == "pending"
    assert releases.doc["admin_priority"] == "urgent"
    assert releases.doc["priority_release_payment_status"] == "paid"
    assert releases.doc["priority_release_amount_total"] == server.PRIORITY_RELEASE_CONFIG["amount_cents"]
    assert releases.doc["cover_song_license_payment_status"] == "paid"
    assert releases.doc["cover_song_license_amount_total"] == server.COVER_SONG_LICENSE_CONFIG["amount_cents"]
    assert releases.doc["cover_song_license_product_id"] == "prod_UuQjoMigG5oBuv"
    assert releases.doc["cover_song_license_price_id"] == "price_1Tubs1FsKFZProJ1PVEoDQZF"
    assert releases.doc["cover_song_license_filing_status"] == "filing_required"
    assert releases.doc["rejection_reason"] is None
    assert len(background_tasks.tasks) == 1


def test_submitted_release_cannot_be_saved_back_as_a_draft(monkeypatch):
    release = {
        "id": "submitted-release",
        "user_id": "user-1",
        "title": "Submitted Song",
        "status": "approved",
        "rights_certified": True,
    }

    class FakeReleaseCollection:
        async def find_one(self, query, *_args, **_kwargs):
            return dict(release) if query == {"id": release["id"]} else None

    async def fake_current_user(_request):
        return {"_id": "user-1", "email": "artist@example.com", "role": "artist"}

    monkeypatch.setattr(server, "db", SimpleNamespace(releases=FakeReleaseCollection()))
    monkeypatch.setattr(server, "get_current_user", fake_current_user)
    monkeypatch.setattr(server, "require_non_viewer", lambda *_args, **_kwargs: None)
    monkeypatch.setattr(server, "require_not_manual_review", lambda *_args, **_kwargs: None)
    monkeypatch.setattr(server, "can_access_release", lambda *_args, **_kwargs: True)

    with pytest.raises(server.HTTPException) as exc_info:
        asyncio.run(server.update_release(
            release["id"],
            server.ReleaseUpdate(title="Edited Song", save_as_draft=True),
            SimpleNamespace(),
            BackgroundTasks(),
        ))

    assert exc_info.value.status_code == 409
    assert "submit these changes for review" in exc_info.value.detail.lower()


def test_rejected_release_can_stage_edits_before_replacement_audio_upload(monkeypatch):
    release = {
        "id": "rejected-release",
        "user_id": "user-1",
        "title": "Rejected Song",
        "status": "rejected",
        "rights_certified": True,
        "rejection_reason": "Replace the audio master.",
    }

    class FakeReleaseCollection:
        def __init__(self):
            self.doc = dict(release)

        async def find_one(self, query, *_args, **_kwargs):
            return dict(self.doc) if query.get("id") == release["id"] else None

        async def update_one(self, _query, update):
            self.doc.update(update.get("$set", {}))
            return SimpleNamespace(matched_count=1, modified_count=1)

    releases = FakeReleaseCollection()

    async def fake_current_user(_request):
        return {"_id": "user-1", "email": "artist@example.com", "role": "artist", "plan": "artist"}

    async def async_noop(*_args, **_kwargs):
        return None

    monkeypatch.setattr(server, "db", SimpleNamespace(releases=releases))
    monkeypatch.setattr(server, "get_current_user", fake_current_user)
    monkeypatch.setattr(server, "require_non_viewer", lambda *_args, **_kwargs: None)
    monkeypatch.setattr(server, "require_not_manual_review", lambda *_args, **_kwargs: None)
    monkeypatch.setattr(server, "can_access_release", lambda *_args, **_kwargs: True)
    monkeypatch.setattr(server, "sync_release_split_records", async_noop)
    monkeypatch.setattr(server, "log_activity_event", async_noop)

    result = asyncio.run(server.update_release(
        release["id"],
        server.ReleaseUpdate(
            submitter_review_notes="Replacement audio selected.",
            defer_review_submission=True,
        ),
        SimpleNamespace(client=SimpleNamespace(host="127.0.0.1")),
        BackgroundTasks(),
    ))

    assert result["message"] == "Release updated"
    assert releases.doc["status"] == "rejected"
    assert releases.doc["rejection_reason"] == "Replace the audio master."
    assert releases.doc["submitter_review_notes"] == "Replacement audio selected."


def test_release_audio_confirmation_requires_every_persisted_track_file(tmp_path):
    first_audio = tmp_path / "track-1.wav"
    first_audio.write_bytes(b"RIFF")
    release = {
        "id": "album-release",
        "tracks": [
            {"track_number": 1, "audio_path": str(first_audio)},
            {"track_number": 2, "audio_path": str(tmp_path / "missing-track-2.wav")},
        ],
    }

    assert server.get_missing_release_audio_track_numbers(release) == [2]


def test_audio_asset_resolvers_handle_malformed_legacy_track_numbers():
    malformed_track = {
        "track_number": "not-a-number",
        "audio_path": "/missing/audio.wav",
        "atmos_audio_path": "/missing/atmos.wav",
        "instrumental_alternate_path": "/missing/instrumental.wav",
        "apple_digital_master_path": "/missing/apple-master.wav",
    }

    assert server.resolve_track_audio_path("legacy-release", malformed_track) is None
    assert server.resolve_track_atmos_path("legacy-release", malformed_track) is None
    assert server.resolve_track_instrumental_alternate_path("legacy-release", malformed_track) is None
    assert server.resolve_track_apple_digital_master_path("legacy-release", malformed_track) is None
    assert server.get_missing_release_audio_track_numbers({
        "id": "legacy-release",
        "tracks": [malformed_track],
    }) == [1]


def test_atmos_chunk_parser_reads_bw64_adm_chunks_after_audio_data(tmp_path):
    atmos_path = tmp_path / "renderer-export.wav"
    data_payload = b"\x00" * 32
    ds64_payload = (
        (0).to_bytes(8, "little")
        + len(data_payload).to_bytes(8, "little")
        + (0).to_bytes(8, "little")
        + (0).to_bytes(4, "little")
    )
    with atmos_path.open("wb") as handle:
        handle.write(b"BW64" + (0xFFFFFFFF).to_bytes(4, "little") + b"WAVE")
        handle.write(b"ds64" + len(ds64_payload).to_bytes(4, "little") + ds64_payload)
        handle.write(b"fmt " + (4).to_bytes(4, "little") + b"fmt!")
        handle.write(b"data" + (0xFFFFFFFF).to_bytes(4, "little") + data_payload)
        handle.write(b"axml" + (4).to_bytes(4, "little") + b"<adm")
        handle.write(b"chna" + (4).to_bytes(4, "little") + b"meta")

    assert {"BW64", "WAVE", "ds64", "fmt", "data", "axml", "chna"}.issubset(
        server.inspect_wav_chunk_ids(str(atmos_path))
    )


def test_atmos_preflight_accepts_renderer_bw64_metadata_chunks(monkeypatch, tmp_path):
    atmos_path = tmp_path / "renderer-export.wav"
    data_payload = b"\x00" * 8
    ds64_payload = (
        (0).to_bytes(8, "little")
        + len(data_payload).to_bytes(8, "little")
        + (0).to_bytes(8, "little")
        + (0).to_bytes(4, "little")
    )
    with atmos_path.open("wb") as handle:
        handle.write(b"RF64" + (0xFFFFFFFF).to_bytes(4, "little") + b"WAVE")
        handle.write(b"ds64" + len(ds64_payload).to_bytes(4, "little") + ds64_payload)
        handle.write(b"data" + (0xFFFFFFFF).to_bytes(4, "little") + data_payload)
        handle.write(b"axml" + (4).to_bytes(4, "little") + b"<adm")
        handle.write(b"chna" + (4).to_bytes(4, "little") + b"meta")

    probe_payload = {
        "streams": [{
            "codec_type": "audio",
            "sample_rate": "48000",
            "codec_name": "pcm_s24le",
            "bits_per_sample": 24,
            "channels": 10,
            "duration": "180.0",
        }],
        "format": {"duration": "180.0"},
    }
    monkeypatch.setattr(
        server,
        "run_ffprobe_json",
        AsyncMock(return_value={"passed": True, "payload": probe_payload}),
    )

    result = asyncio.run(server.run_dolby_atmos_preflight_check(
        str(atmos_path),
        str(tmp_path / "stereo.wav"),
    ))

    assert result["passed"] is True
    assert {"RF64", "WAVE", "ds64", "axml", "chna"}.issubset(result["wav_chunks_detected"])


def test_atmos_preflight_allows_stereo_duration_difference_as_warning(monkeypatch, tmp_path):
    atmos_path = tmp_path / "duration-difference.wav"
    atmos_path.write_bytes(b"RIFF\x00\x00\x00\x00WAVE")

    def probe_payload(duration, channels):
        return {"passed": True, "payload": {
            "streams": [{
                "codec_type": "audio",
                "sample_rate": "48000",
                "codec_name": "pcm_s24le",
                "bits_per_sample": 24,
                "channels": channels,
                "duration": str(duration),
            }],
            "format": {"duration": str(duration)},
        }}

    monkeypatch.setattr(
        server,
        "run_ffprobe_json",
        AsyncMock(side_effect=[probe_payload(180.0, 10), probe_payload(181.25, 2)]),
    )
    monkeypatch.setattr(
        server,
        "inspect_wav_chunk_ids",
        lambda *_args, **_kwargs: {"RIFF", "WAVE", "fmt", "data", "axml", "chna"},
    )

    result = asyncio.run(server.run_dolby_atmos_preflight_check(
        str(atmos_path),
        str(tmp_path / "stereo.wav"),
    ))

    assert result["passed"] is True
    assert result["stereo_duration_difference_seconds"] == pytest.approx(1.25)
    assert any("delivery remains allowed" in warning for warning in result["warnings"])


def test_apple_motion_artwork_preflight_accepts_square_prores(monkeypatch, tmp_path):
    motion_path = tmp_path / "motion.mov"
    motion_path.write_bytes(b"test")
    monkeypatch.setattr(
        server,
        "run_ffprobe_json",
        AsyncMock(return_value={"passed": True, "payload": {
            "streams": [{
                "codec_type": "video",
                "codec_name": "prores",
                "codec_tag_string": "apcn",
                "profile": "Standard",
                "width": 3840,
                "height": 3840,
                "avg_frame_rate": "24000/1001",
                "duration": "20.0",
                "color_space": "bt709",
                "color_primaries": "bt709",
                "color_transfer": "bt709",
            }],
            "format": {"duration": "20.0"},
        }}),
    )

    result = asyncio.run(server.run_apple_motion_artwork_preflight_check(str(motion_path), "1x1"))

    assert result["passed"] is True
    assert result["frame_rate"] == pytest.approx(23.976, abs=0.001)
    assert result["expected_resolution"] == "3840x3840"


def test_apple_motion_artwork_preflight_rejects_audio_and_short_duration(monkeypatch, tmp_path):
    motion_path = tmp_path / "motion.mov"
    motion_path.write_bytes(b"test")
    monkeypatch.setattr(
        server,
        "run_ffprobe_json",
        AsyncMock(return_value={"passed": True, "payload": {
            "streams": [
                {
                    "codec_type": "video",
                    "codec_name": "prores",
                    "codec_tag_string": "ap4h",
                    "width": 2048,
                    "height": 2732,
                    "avg_frame_rate": "30/1",
                    "duration": "10.0",
                    "color_space": "bt709",
                },
                {"codec_type": "audio", "codec_name": "pcm_s16le"},
            ],
            "format": {"duration": "10.0"},
        }}),
    )

    result = asyncio.run(server.run_apple_motion_artwork_preflight_check(str(motion_path), "3x4"))

    assert result["passed"] is False
    assert any("15 and 35" in finding for finding in result["findings"])
    assert any("audio track" in finding for finding in result["findings"])


def test_preserve_legacy_release_audio_fallback_uses_release_id():
    merged = server.preserve_existing_track_audio_metadata(
        [{"track_number": 1, "title": "Legacy Song", "audio_path": None}],
        [],
        release_audio_path="/secure/audio/legacy.wav",
        release_id="legacy-release",
    )

    assert merged[0]["audio_path"] == "/secure/audio/legacy.wav"
    assert merged[0]["audio_url"] == server.build_track_audio_url("legacy-release", 1)
    assert merged[0]["audio_uploaded"] is True


def test_draft_update_records_explicit_rights_certification(monkeypatch):
    release = {
        "id": "draft-release",
        "user_id": "user-1",
        "title": "Draft Song",
        "status": "draft",
        "rights_certified": False,
    }

    class FakeReleaseCollection:
        def __init__(self):
            self.doc = dict(release)

        async def find_one(self, query, *_args, **_kwargs):
            return dict(self.doc) if query.get("id") == release["id"] else None

        async def update_one(self, _query, update):
            self.doc.update(update.get("$set", {}))
            return SimpleNamespace(matched_count=1, modified_count=1)

    releases = FakeReleaseCollection()

    async def fake_current_user(_request):
        return {"_id": "user-1", "email": "artist@example.com", "role": "artist", "plan": "artist"}

    async def async_noop(*_args, **_kwargs):
        return None

    monkeypatch.setattr(server, "db", SimpleNamespace(releases=releases))
    monkeypatch.setattr(server, "get_current_user", fake_current_user)
    monkeypatch.setattr(server, "require_non_viewer", lambda *_args, **_kwargs: None)
    monkeypatch.setattr(server, "require_not_manual_review", lambda *_args, **_kwargs: None)
    monkeypatch.setattr(server, "can_access_release", lambda *_args, **_kwargs: True)
    monkeypatch.setattr(server, "sync_release_split_records", async_noop)
    monkeypatch.setattr(server, "log_activity_event", async_noop)

    result = asyncio.run(server.update_release(
        release["id"],
        server.ReleaseUpdate(rights_certified=True, save_as_draft=True),
        SimpleNamespace(client=SimpleNamespace(host="127.0.0.1")),
        BackgroundTasks(),
    ))

    assert result["message"] == "Release updated"
    assert releases.doc["rights_certified"] is True
    assert releases.doc["rights_certified_at"]
    assert releases.doc["rights_certified_ip"] == "127.0.0.1"


def test_cover_song_edit_stays_needs_fixes_until_license_payment(monkeypatch):
    release = {
        "id": "approved-cover-release",
        "user_id": "user-1",
        "title": "Covered Song",
        "status": "approved",
        "rights_certified": True,
        "is_cover_song": True,
        "cover_song_license_payment_status": "pending",
    }

    class FakeReleaseCollection:
        def __init__(self):
            self.doc = dict(release)

        async def find_one(self, query, *_args, **_kwargs):
            return dict(self.doc) if query.get("id") == release["id"] else None

        async def update_one(self, _query, update):
            self.doc.update(update.get("$set", {}))
            return SimpleNamespace(matched_count=1, modified_count=1)

    releases = FakeReleaseCollection()

    async def fake_current_user(_request):
        return {"_id": "user-1", "email": "artist@example.com", "role": "artist", "plan": "artist"}

    async def async_noop(*_args, **_kwargs):
        return None

    monkeypatch.setattr(server, "db", SimpleNamespace(releases=releases))
    monkeypatch.setattr(server, "get_current_user", fake_current_user)
    monkeypatch.setattr(server, "require_non_viewer", lambda *_args, **_kwargs: None)
    monkeypatch.setattr(server, "require_not_manual_review", lambda *_args, **_kwargs: None)
    monkeypatch.setattr(server, "can_access_release", lambda *_args, **_kwargs: True)
    monkeypatch.setattr(server, "sync_release_split_records", async_noop)
    monkeypatch.setattr(server, "log_activity_event", async_noop)
    background_tasks = BackgroundTasks()

    result = asyncio.run(server.update_release(
        release["id"],
        server.ReleaseUpdate(submitter_review_notes="Updated cover metadata", rights_certified=True),
        SimpleNamespace(client=SimpleNamespace(host="127.0.0.1")),
        background_tasks,
    ))

    assert result["payment_required"] is True
    assert result["payment_type"] == "cover_song_license"
    assert releases.doc["status"] == "rejected"
    assert releases.doc["submitter_review_notes"] == "Updated cover metadata"
    assert releases.doc["cover_song_license_resume_after_payment"] is True
    assert len(background_tasks.tasks) == 0


def test_imported_catalog_update_does_not_require_submission_certification(monkeypatch):
    release = {
        "id": "imported-release",
        "user_id": "user-1",
        "title": "Imported Song",
        "status": "approved",
        "imported_from_catalog": True,
        "rights_certified": False,
    }

    class FakeReleaseCollection:
        def __init__(self):
            self.doc = dict(release)

        async def find_one(self, query, *_args, **_kwargs):
            return dict(self.doc) if query.get("id") == release["id"] else None

        async def update_one(self, _query, update):
            self.doc.update(update.get("$set", {}))
            return SimpleNamespace(matched_count=1, modified_count=1)

    releases = FakeReleaseCollection()

    async def fake_current_user(_request):
        return {"_id": "user-1", "email": "artist@example.com", "role": "artist", "plan": "artist"}

    async def async_noop(*_args, **_kwargs):
        return None

    monkeypatch.setattr(server, "db", SimpleNamespace(releases=releases))
    monkeypatch.setattr(server, "get_current_user", fake_current_user)
    monkeypatch.setattr(server, "require_non_viewer", lambda *_args, **_kwargs: None)
    monkeypatch.setattr(server, "require_not_manual_review", lambda *_args, **_kwargs: None)
    monkeypatch.setattr(server, "can_access_release", lambda *_args, **_kwargs: True)
    monkeypatch.setattr(server, "sync_release_split_records", async_noop)
    monkeypatch.setattr(server, "log_activity_event", async_noop)

    result = asyncio.run(server.update_release(
        release["id"],
        server.ReleaseUpdate(submitter_review_notes="Catalog cleanup", rights_certified=False),
        SimpleNamespace(client=SimpleNamespace(host="127.0.0.1")),
        BackgroundTasks(),
    ))

    assert result["message"] == "Release updated"
    assert releases.doc["status"] == "approved"
    assert releases.doc["submitter_review_notes"] == "Catalog cleanup"
    assert releases.doc["rights_certified"] is False


def test_label_team_non_owner_uploads_require_owner_qc():
    assert server.requires_label_owner_qc({"_id": "manager-1", "role": "label_manager", "team_id": "team-1"}) is True
    assert server.requires_label_owner_qc({"_id": "artist-1", "role": "artist", "team_id": "team-1"}) is True
    assert server.requires_label_owner_qc({"_id": "owner-1", "role": "label_owner", "team_id": "team-1"}) is False
    assert server.requires_label_owner_qc({"_id": "viewer-1", "role": "viewer", "team_id": "team-1"}) is False
    assert server.requires_label_owner_qc({"_id": "admin-1", "role": "admin", "team_id": "team-1"}) is False


def test_release_catalog_visibility_filter_excludes_hidden_releases():
    query = server.add_release_catalog_visibility_filter({"user_id": "user-1"})

    assert query == {
        "$and": [
            {"user_id": "user-1"},
            {
                "catalog_hidden": {"$ne": True},
                "hidden_from_catalog": {"$ne": True},
            },
        ]
    }


def test_cmg_related_release_query_uses_anchor_label_owner_and_visibility():
    query = server.build_cmg_related_release_query(
        {
            "id": "release-1",
            "user_id": "user-1",
            "team_id": "team-1",
            "label_name": "Holy House Records",
            "primary_artists": ["CMG Artist"],
        },
        label={"id": "label-1", "name": "Holy House Records"},
        artist={"id": "artist-1", "name": "CMG Artist"},
    )

    assert query["$and"][0]["$or"][0]["$or"] == [{"user_id": "user-1"}, {"team_id": "team-1"}]
    assert query["$and"][1] == {
        "catalog_hidden": {"$ne": True},
        "hidden_from_catalog": {"$ne": True},
    }
    match_clause = query["$and"][0]["$or"][1]["$or"]
    assert {"id": "release-1"} in match_clause
    assert any(item.get("label_name", {}).get("$regex") == "holy\\ house\\ records" for item in match_clause)
    assert any(item.get("primary_artists", {}).get("$regex") == "cmg\\ artist" for item in match_clause)


def test_cmg_access_allows_internal_owner_roles(monkeypatch):
    class FakeTeamMembers:
        async def find_one(self, *_args, **_kwargs):
            return None

    monkeypatch.setattr(server, "db", SimpleNamespace(cmg_team_members=FakeTeamMembers()))

    access = asyncio.run(server.get_cmg_access_for_user({
        "_id": "admin-1",
        "email": "owner@example.com",
        "name": "TRB Owner",
        "role": "owner",
    }))

    assert access["role"] == "cmg_owner"
    assert access["email"] == "owner@example.com"


def test_enterprise_access_portals_alias_and_team_access_payload_are_exposed():
    spec = server.app.openapi()
    paths = spec.get("paths", {})

    assert "PATCH" in {method.upper() for method in paths.get("/api/admin/enterprise-access/{user_id}", {}).keys()}
    assert "PATCH" in {method.upper() for method in paths.get("/api/admin/enterprise-access-portals/{user_id}", {}).keys()}
    assert "GET" in {method.upper() for method in paths.get("/api/public/label-sites/by-host/{hostname}", {}).keys()}

    payload = server.EnterpriseAccessProfileUpdate(
        team_access_enabled=True,
        custom_portal_domain="portal.mennengarecords.com",
        website_url="https://mennengarecords.com",
        white_label_signups_enabled=False,
        staff=[server.LabelSiteStaffEntry(name="QC Lead", title="A&R")],
        artists=[server.LabelSiteArtistEntry(name="Mennenga Artist", public_slug="mennenga-artist")],
    )
    assert payload.model_dump()["team_access_enabled"] is True
    assert payload.model_dump()["custom_portal_domain"] == "portal.mennengarecords.com"
    assert payload.model_dump()["website_url"] == "https://mennengarecords.com"
    assert payload.model_dump()["white_label_signups_enabled"] is False
    assert payload.model_dump()["staff"][0]["name"] == "QC Lead"
    assert payload.model_dump()["artists"][0]["public_slug"] == "mennenga-artist"


def test_white_label_target_host_cannot_be_saved_as_client_portal():
    with pytest.raises(server.HTTPException) as exc:
        server.normalize_custom_portal_domain("wl.therecordbase.com")

    assert exc.value.status_code == 400


def test_white_label_signup_host_detection_allows_custom_domains_only():
    assert server.is_potential_white_label_signup_host("portal.mennengarecords.com") is True
    assert server.is_potential_white_label_signup_host("artists.mennengarecords.com") is True
    assert server.is_potential_white_label_signup_host("therecordbase.com") is False
    assert server.is_potential_white_label_signup_host("admin.therecordbase.com") is False
    assert server.is_potential_white_label_signup_host("wl.therecordbase.com") is False
    assert server.is_potential_white_label_signup_host("localhost") is False


def test_jaxon_email_has_global_enterprise_portal_access():
    user = {
        "_id": "jaxon-1",
        "email": "Jaxon@TheRecordBase.com",
        "role": "artist",
        "plan": "artist",
        "enterprise_portal_enabled": False,
        "enterprise_access_enabled": False,
        "enterprise_partner": False,
    }

    assert server.is_portal_super_admin(user) is True
    assert server.has_enterprise_portal_access(user) is True
    assert server.user_has_explicit_enterprise_access(user) is True


def test_white_label_artist_portal_user_stays_artist_scoped():
    user = {
        "_id": "artist-user-1",
        "email": "artist@mennengarecords.com",
        "role": "artist",
        "team_id": "label-owner-1",
        "team_access_enabled": True,
        "enterprise_portal_enabled": True,
        "enterprise_access_enabled": True,
        "white_label_signup": True,
        "white_label_owner_key": "label-owner-1",
        "white_label_portal_domain": "portal.mennengarecords.com",
    }

    assert server.is_white_label_artist_portal_user(user) is True
    assert server.has_enterprise_portal_access(user) is False
    assert server.user_has_explicit_enterprise_access(user) is False
    assert server.has_api_portal_access(user) is False
    assert server.has_team_access(user) is False
    assert server.has_artist_roster_access(user) is False
    assert server.has_branding_access(user) is False
    assert server.has_free_artist_site_access(user) is False
    assert server.get_artist_profile_scope_query(user) == {"owner_user_id": "artist-user-1"}
    assert server.get_release_scope_query(user) == {"user_id": "artist-user-1"}


def test_paid_label_plan_includes_api_portal_access():
    assert server.has_api_portal_access({
        "role": "artist",
        "plan": "label",
        "has_paid_subscription": True,
        "active_paid_plan": "label",
    }) is True
    assert server.has_api_portal_access({
        "role": "artist",
        "plan": "label",
        "has_paid_subscription": False,
        "active_paid_plan": None,
    }) is False
    assert server.has_api_portal_access({
        "role": "label_manager",
        "plan": "artist",
        "team_id": "label-team-1",
    }) is True


def test_label_team_artist_can_access_team_release_scope():
    user = {
        "_id": "artist-user-1",
        "email": "artist@label.com",
        "role": "artist",
        "team_id": "team-1",
    }
    release = {
        "id": "release-1",
        "user_id": "other-user",
        "team_id": "team-1",
    }

    assert server.get_release_scope_query(user) == {
        "$or": [{"user_id": "artist-user-1"}, {"team_id": "team-1"}]
    }
    assert server.get_mobile_release_scope_query(user) == {
        "$or": [{"user_id": "artist-user-1"}, {"team_id": "team-1"}]
    }
    assert server.can_access_release(user, release) is True


def test_team_enterprise_grant_detects_enterprise_owner(monkeypatch):
    class FakeCursor:
        async def to_list(self, _limit):
            return []

    class FakeUsers:
        async def find_one(self, query, *_args, **_kwargs):
            if query == {"_id": "team-1"}:
                return {"_id": "team-1", "enterprise_access_enabled": True}
            return None

        def find(self, *_args, **_kwargs):
            return FakeCursor()

    monkeypatch.setattr(server, "db", SimpleNamespace(users=FakeUsers()))

    assert asyncio.run(server.team_grants_enterprise_portal_access("team-1")) is True


def test_label_owner_can_remove_member_without_deleting_account(monkeypatch):
    owner_id = server.ObjectId()
    member_id = server.ObjectId()
    owner = {
        "_id": str(owner_id),
        "email": "owner@label.test",
        "name": "Label Owner",
        "role": "label_owner",
    }
    member = {
        "_id": member_id,
        "email": "artist@label.test",
        "name": "Label Artist",
        "role": "artist",
        "team_id": str(owner_id),
        "enterprise_access_enabled": True,
    }

    class Users:
        def __init__(self):
            self.update = None

        async def find_one(self, query, *_args, **_kwargs):
            return dict(member) if query.get("_id") == member_id else None

        async def update_one(self, query, update):
            self.update = (query, update)
            return SimpleNamespace(matched_count=1, modified_count=1)

    users = Users()
    monkeypatch.setattr(server, "db", SimpleNamespace(users=users))
    monkeypatch.setattr(server, "get_current_user", AsyncMock(return_value=owner))
    monkeypatch.setattr(server, "log_activity_event", AsyncMock(return_value=None))
    monkeypatch.setattr(server, "create_user_notification", AsyncMock(return_value=None))

    result = asyncio.run(server.remove_team_member(str(member_id), SimpleNamespace()))

    assert result == {
        "message": "Team member removed",
        "member_id": str(member_id),
        "account_deleted": False,
    }
    assert users.update[1]["$set"]["role"] == "artist"
    assert users.update[1]["$set"]["former_team_id"] == str(owner_id)
    assert "team_id" in users.update[1]["$unset"]
    assert "enterprise_access_enabled" in users.update[1]["$unset"]


def test_label_manager_cannot_remove_team_member(monkeypatch):
    manager = {
        "_id": str(server.ObjectId()),
        "email": "manager@label.test",
        "role": "label_manager",
        "team_id": str(server.ObjectId()),
    }
    monkeypatch.setattr(server, "get_current_user", AsyncMock(return_value=manager))

    with pytest.raises(server.HTTPException) as exc:
        asyncio.run(server.remove_team_member(str(server.ObjectId()), SimpleNamespace()))

    assert exc.value.status_code == 403
    assert exc.value.detail == "Only the team owner can remove members"


def test_public_upload_route_serves_sourceaudio_audio_files(tmp_path, monkeypatch):
    audio_dir = tmp_path / "audio"
    audio_dir.mkdir()
    audio_file = audio_dir / "sourceaudio-track.mp3"
    audio_file.write_bytes(b"ID3")
    monkeypatch.setitem(server.PUBLIC_UPLOAD_DIRECTORIES, "audio", audio_dir)

    response = asyncio.run(server.serve_public_upload("audio", audio_file.name))

    assert Path(response.path) == audio_file
    assert response.media_type == "audio/mpeg"


@pytest.mark.parametrize("prefix", ["", "ffm/"])
def test_public_upload_route_serves_bio_and_ffm_artwork(tmp_path, monkeypatch, prefix):
    image_dir = tmp_path / "bio-links"
    image = image_dir / prefix / "cover.png"
    image.parent.mkdir(parents=True)
    image.write_bytes(b"\x89PNG\r\n\x1a\n")
    monkeypatch.setitem(server.PUBLIC_UPLOAD_DIRECTORIES, "bio-links", image_dir)

    response = asyncio.run(server.serve_public_upload("bio-links", prefix + image.name))

    assert Path(response.path) == image
    assert response.media_type == "image/png"
    assert response.headers["x-content-type-options"] == "nosniff"


@pytest.mark.parametrize("filename", ["../cover.png", "ffm/../cover.png", "ffm/nested/cover.png", "other/cover.png", "ffm/.hidden.png", "ffm//cover.png"])
def test_public_upload_route_rejects_other_nested_paths(tmp_path, monkeypatch, filename):
    image_dir = tmp_path / "bio-links"
    (image_dir / "ffm").mkdir(parents=True)
    (image_dir / "cover.png").write_bytes(b"image")
    (image_dir / "ffm" / "cover.png").write_bytes(b"image")
    monkeypatch.setitem(server.PUBLIC_UPLOAD_DIRECTORIES, "bio-links", image_dir)

    with pytest.raises(server.HTTPException) as exc:
        asyncio.run(server.serve_public_upload("bio-links", filename))

    assert exc.value.status_code == 404


def test_sanitize_export_code_treats_placeholders_as_missing():
    assert server.sanitize_export_code("Not Assigned") == ""
    assert server.sanitize_export_code("  QZTB-3266-8768  ") == "QZTB32668768"
    assert server.sanitize_display_code("Not Assigned") == "Not Assigned"


def test_ddex_readiness_returns_ready_for_complete_release():
    release = {
        "id": "release-ready",
        "title": "Ready Song",
        "primary_artists": ["TRB Artist"],
        "genre": "Christian",
        "language": "EN",
        "release_date": "2026-05-18",
        "label_name": "The Record Base",
        "p_line": "2026 The Record Base",
        "c_line": "2026 The Record Base",
        "explicit": False,
        "upc": "123456789012",
        "moderation_status": "CLEARED",
        "artwork_url": "https://cdn.example.com/artwork.jpg",
        "tracks": [
            {
                "track_number": 1,
                "title": "Ready Song",
                "isrc": "QZTB32668768",
                "audio_url": "https://cdn.example.com/audio.wav",
            }
        ],
    }

    readiness = server.build_ddex_readiness(release)

    assert readiness["status"] == "ready"
    assert readiness["package_eligible"] is True
    assert readiness["missing_metadata"] == []
    assert readiness["missing_assets"] == []
    assert readiness["missing_codes"] == []


def test_ddex_readiness_prioritizes_missing_assets_and_codes():
    release = {
        "id": "release-missing",
        "title": "Missing Song",
        "primary_artists": ["TRB Artist"],
        "genre": "Christian",
        "language": "EN",
        "release_date": "2026-05-18",
        "label_name": "The Record Base",
        "p_line": "2026 The Record Base",
        "c_line": "2026 The Record Base",
        "explicit": False,
        "moderation_status": "CLEARED",
        "tracks": [{"track_number": 1, "title": "Missing Song"}],
    }

    readiness = server.build_ddex_readiness(release)

    assert readiness["status"] == "missing_assets"
    assert "Artwork" in readiness["missing_assets"]
    assert "Track 1 audio" in readiness["missing_assets"]
    assert "UPC" in readiness["missing_codes"]
    assert "Track 1 ISRC" in readiness["missing_codes"]


def test_ddex_xml_generation_does_not_mutate_release_status():
    release = {
        "id": "release-xml",
        "title": "XML Song",
        "status": "approved",
        "primary_artists": ["TRB Artist"],
        "genre": "Christian",
        "language": "EN",
        "release_date": "2026-05-18",
        "label_name": "The Record Base",
        "p_line": "2026 The Record Base",
        "c_line": "2026 The Record Base",
        "explicit": False,
        "upc": "123456789012",
        "moderation_status": "CLEARED",
        "artwork_url": "https://cdn.example.com/artwork.jpg",
        "tracks": [
            {
                "track_number": 1,
                "title": "XML Song",
                "isrc": "QZTB32668768",
                "audio_url": "https://cdn.example.com/audio.wav",
            }
        ],
    }

    xml = server.build_ddex_xml(release)

    assert release["status"] == "approved"
    assert "NewReleaseMessage" in xml
    assert "XML Song" in xml


def test_dummy_store_delivery_doc_keeps_release_export_state_untouched():
    release = {
        "id": "release-dummy",
        "title": "Dummy Store Song",
        "status": "approved",
        "is_exported": False,
        "primary_artists": ["TRB Artist"],
        "genre": "Christian",
        "language": "EN",
        "release_date": "2026-05-18",
        "label_name": "The Record Base",
        "p_line": "2026 The Record Base",
        "c_line": "2026 The Record Base",
        "explicit": False,
        "upc": "123456789012",
        "moderation_status": "CLEARED",
        "artwork_url": "https://cdn.example.com/artwork.jpg",
        "tracks": [
            {
                "track_number": 1,
                "title": "Dummy Store Song",
                "isrc": "QZTB32668768",
                "audio_url": "https://cdn.example.com/audio.wav",
            }
        ],
    }
    readiness = server.build_ddex_readiness(release)
    preview = server.build_ddex_preview_payload(release, readiness)
    preview["xml"] = server.build_ddex_xml(release, preview)
    preview["manifest"] = server.build_ddex_manifest(release, preview)

    delivery = server.build_dummy_store_delivery_doc(release, {"_id": "admin-1", "name": "Admin"}, preview)

    assert delivery["status"] == "received"
    assert delivery["release_id"] == "release-dummy"
    assert delivery["xml_snapshot"]
    assert delivery["manifest_snapshot"]["files"][0]["path"] == "release.xml"
    assert release["status"] == "approved"
    assert release["is_exported"] is False


def test_song_metadata_import_keeps_not_assigned_rows_from_overwriting_isrc(monkeypatch):
    class FakeCursor:
        def __init__(self, items):
            self.items = list(items)

        def sort(self, *_args, **_kwargs):
            return self

        async def to_list(self, _limit):
            return list(self.items)

    class FakeReleasesCollection:
        def __init__(self, docs):
            self.docs = [dict(doc) for doc in docs]

        def find(self, query, projection=None):
            return FakeCursor(self.docs)

        async def update_one(self, query, update):
            for doc in self.docs:
                if all(str(doc.get(key)) == str(value) for key, value in query.items()):
                    doc.update(update.get("$set", {}))
                    return SimpleNamespace(matched_count=1, modified_count=1)
            return SimpleNamespace(matched_count=0, modified_count=0)

    csv_content = "\n".join([
        "Release ID,Catalog Number,UPC,Primary Artist,Release Title,Release Date,Track Listing,Track ID,Track Title,ISRC",
        "release-1,CAT-1,,Daniel Mennenga,Hard Times (Faith),2026-04-10,1,1977403778,Hard Times (Faith),QZTB32668768",
        "release-1,CAT-1,,Daniel Mennenga,Hard Times (Faith),2026-04-10,2,1977403779,No Good In The Head,Not Assigned",
    ])

    fake_db = SimpleNamespace(
        releases=FakeReleasesCollection([
            {
                "id": "release-1",
                "catalog_number": "CAT-1",
                "title": "Hard Times (Faith)",
                "release_date": "2026-04-10",
                "primary_artists": ["Daniel Mennenga"],
                "tracks": [
                    {"id": "1977403778", "title": "Hard Times (Faith)", "isrc": None},
                    {"id": "1977403779", "title": "No Good In The Head", "isrc": None},
                ],
            }
        ]),
    )

    class FakeUploadFile:
        filename = "catalog-overview.csv"

        async def read(self):
            return csv_content.encode("utf-8")

    user = {"_id": "admin-1", "role": "admin", "plan": "label", "has_paid_subscription": True, "active_paid_plan": "label"}

    monkeypatch.setattr(server, "db", fake_db)

    result = asyncio.run(server._process_song_metadata_import(FakeUploadFile(), user, apply_updates=True))

    updated_release = fake_db.releases.docs[0]
    assert result["releases_updated"] == 1
    assert updated_release["isrc"] == "QZTB32668768"
    assert updated_release["tracks"][0]["isrc"] == "QZTB32668768"
    assert updated_release["tracks"][1]["isrc"] is None


def test_catalog_takedown_sync_persists_and_full_catalog_sync_preserves_status(monkeypatch):
    class FakeCursor:
        def __init__(self, items):
            self.items = list(items)

        async def to_list(self, _limit):
            return list(self.items)

    class FakeReleasesCollection:
        def __init__(self, docs):
            self.docs = [dict(doc) for doc in docs]

        def find(self, query, projection=None):
            return FakeCursor(self.docs)

        async def update_one(self, query, update):
            for doc in self.docs:
                if all(str(doc.get(key)) == str(value) for key, value in query.items()):
                    doc.update(update.get("$set", {}))
                    return SimpleNamespace(matched_count=1, modified_count=1)
            return SimpleNamespace(matched_count=0, modified_count=0)

    csv_content = "\n".join([
        "User Email,Release ID,Catalog Number,UPC,Primary Artist,Release Title,Release Date,Track Listing,Track ID,Track Title,ISRC",
        "artist@example.com,1054561,TOOLOST3001054561,672896052632,B&J,not to mention,2026-04-17,1,1977412420,not to mention,QT4K32621351",
        "artist@example.com,1054562,TOOLOST3001054562,111111111111,B&J,Same Upload New UPC,2026-04-18,1,1977412421,Same Upload New UPC,QT4K32621352",
    ])
    fake_db = SimpleNamespace(
        releases=FakeReleasesCollection([
            {
                "id": "trb-release-1",
                "catalog_source_release_id": "1054561",
                "catalog_number": "TOOLOST3001054561",
                "upc": "672896052632",
                "title": "not to mention",
                "release_date": "2026-04-17",
                "primary_artists": ["B&J"],
                "tracks": [{"title": "not to mention", "isrc": "QT4K32621351"}],
                "status": "distributed",
                "is_exported": True,
            },
            {
                "id": "trb-release-2",
                "catalog_source_release_id": "1054562",
                "catalog_number": "TOOLOST3001054562",
                "upc": "222222222222",
                "title": "Same Upload New UPC",
                "release_date": "2026-04-18",
                "primary_artists": ["B&J"],
                "tracks": [{"title": "Same Upload New UPC", "isrc": "QT4K32621352"}],
                "status": "distributed",
                "is_exported": True,
            }
        ]),
    )
    removed = []

    async def fake_delete_internal(release_id):
        removed.append(("internal", release_id))

    async def fake_delete_chromaprint(release_id):
        removed.append(("chromaprint", release_id))

    async def fake_log_activity(**_kwargs):
        return None

    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "_delete_internal_approved_catalog_entries", fake_delete_internal)
    monkeypatch.setattr(server, "_delete_chromaprint_catalog_entries", fake_delete_chromaprint)
    monkeypatch.setattr(server, "log_activity_event", fake_log_activity)

    actor = {"_id": "admin-1", "email": "admin@example.com", "role": "admin"}
    takedown_result = asyncio.run(server.sync_live_catalog_takedowns(csv_content, actor))

    stored = fake_db.releases.docs[0]
    assert takedown_result["taken_down_count"] == 1
    assert takedown_result["upc_mismatch_count"] == 1
    assert stored["status"] == "takedown_completed"
    assert stored["catalog_takedown_locked"] is True
    assert stored["catalog_takedown_synced_at"]
    assert removed == [("internal", "trb-release-1"), ("chromaprint", "trb-release-1")]
    assert fake_db.releases.docs[1]["status"] == "distributed"
    assert "catalog_takedown_locked" not in fake_db.releases.docs[1]

    full_sync_result = asyncio.run(server.sync_live_catalog_distribution_statuses(csv_content, actor))

    assert full_sync_result["protected_takedown_count"] == 1
    assert fake_db.releases.docs[0]["status"] == "takedown_completed"
    assert fake_db.releases.docs[0]["catalog_takedown_locked"] is True


def test_serialize_release_hydrates_dynamic_delivery_store_labels():
    dynamic_store = next(item for item in server.DELIVERY_STORE_CATALOG if item["id"].startswith("provider_"))

    serialized = server.serialize_release({
        "id": "release-with-dynamic-store",
        "title": "Dynamic Store Release",
        "selected_delivery_stores": [dynamic_store["id"]],
        "delivery_store_mode": "manual",
    })

    assert serialized["delivery_store_labels"] == {dynamic_store["id"]: dynamic_store["label"]}


def test_additional_delivery_requires_an_individual_rights_confirmation():
    with pytest.raises(server.HTTPException) as exc_info:
        server.normalize_additional_delivery_services(
            ["youtube_content_id", "soundexchange"],
            {"youtube_content_id": True, "soundexchange": False},
            require_confirmations=True,
        )

    assert exc_info.value.status_code == 400
    assert "SoundExchange" in exc_info.value.detail


def test_retired_roblox_additional_delivery_is_ignored_for_legacy_export_queue_releases():
    selected, confirmations = server.normalize_additional_delivery_services(
        ["roblox", "youtube_content_id"],
        {"roblox": True, "youtube_content_id": True},
        require_confirmations=True,
    )

    assert selected == ["youtube_content_id"]
    assert confirmations == {"youtube_content_id": True}

    serialized = server.serialize_release({
        "id": "legacy-roblox-release",
        "additional_delivery_services": ["roblox", "youtube_content_id"],
        "additional_delivery_rights_confirmations": {"roblox": True, "youtube_content_id": True},
    })
    assert serialized["additional_delivery_services"] == ["youtube_content_id"]
    assert serialized["additional_delivery_rights_confirmations"] == {"youtube_content_id": True}


def test_additional_content_id_creates_sourceaudio_queue_applications(monkeypatch):
    class FakeContentIdCases:
        def __init__(self):
            self.docs = []

        async def find_one(self, _query, _projection=None):
            return None

        async def insert_one(self, doc):
            self.docs.append(dict(doc))
            return SimpleNamespace(inserted_id=doc["id"])

    cases = FakeContentIdCases()
    monkeypatch.setattr(server, "db", SimpleNamespace(youtube_content_id_cases=cases))
    background_tasks = server.BackgroundTasks()
    release = {
        "id": "release-additional-content-id",
        "title": "Rights Owned",
        "label_name": "Owned Label",
        "primary_artists": ["Owned Artist"],
        "additional_delivery_services": ["youtube_content_id"],
        "tracks": [
            {"track_number": 1, "title": "Track One", "isrc": "OWNED000001"},
            {"track_number": 2, "title": "Track Two", "isrc": "OWNED000002"},
        ],
    }
    user = {"_id": "user-1", "email": "owner@example.com", "name": "Rights Owner"}

    created = asyncio.run(server.ensure_release_additional_content_id_applications(release, user, background_tasks))

    assert created == 2
    assert len(cases.docs) == 2
    assert all(item["processing_target"] == "sourceaudio" for item in cases.docs)
    assert all(item["rights_attestation"] is True for item in cases.docs)
    assert all(item["content_id_terms_accepted"] is True for item in cases.docs)
    assert all(item["application_origin"] == "release_additional_delivery" for item in cases.docs)


def test_standalone_content_id_case_uses_embedded_sourceaudio_release(monkeypatch):
    class MissingReleases:
        async def find_one(self, _query, _projection=None):
            return None

    snapshot = {
        "id": "content-id-case-1",
        "title": "Standalone Single",
        "primary_artists": ["Standalone Artist"],
        "tracks": [{"track_number": 1, "title": "Standalone Song", "isrc": "USABC2600001"}],
    }
    monkeypatch.setattr(server, "db", SimpleNamespace(releases=MissingReleases()))

    resolved = asyncio.run(server._content_id_release_for_case({
        "release_id": None,
        "content_id_release_snapshot": snapshot,
    }))

    assert resolved == snapshot
    assert resolved is not snapshot


def test_standalone_content_id_serialization_exposes_artwork_metadata(monkeypatch):
    monkeypatch.setattr(server, "build_public_upload_url", lambda path: f"https://uploads.example/{Path(path).name}" if path else "")

    serialized = server.serialize_youtube_resolution_case({
        "id": "case-1",
        "type": "application",
        "content_id_artwork_path": "/uploads/artwork/case-1.png",
        "content_id_artwork_original_filename": "cover.png",
        "content_id_artwork_uploaded_at": "2026-07-27T12:00:00+00:00",
    })

    assert serialized["content_id_artwork_url"] == "https://uploads.example/case-1.png"
    assert serialized["content_id_artwork_original_filename"] == "cover.png"


def test_catalog_isrc_import_matches_by_release_id_and_track_id(monkeypatch):
    class FakeCursor:
        def __init__(self, items):
            self.items = list(items)

        def sort(self, *_args, **_kwargs):
            return self

        async def to_list(self, _limit):
            return list(self.items)

    class FakeReleasesCollection:
        def __init__(self, docs):
            self.docs = [dict(doc) for doc in docs]

        def find(self, query, projection=None):
            return FakeCursor(self.docs)

        async def update_one(self, query, update):
            for doc in self.docs:
                if all(str(doc.get(key)) == str(value) for key, value in query.items()):
                    doc.update(update.get("$set", {}))
                    return SimpleNamespace(matched_count=1, modified_count=1)
            return SimpleNamespace(matched_count=0, modified_count=0)

    csv_content = "\n".join([
        "User Email,Release ID,Catalog Number,UPC,Primary Artist,Release Title,Release Date,Track Listing,Track ID,Track Title,Track Version,ISRC,Release Link",
        "jaxon@therecordbase.com,release-1,CAT-1,672896051864,Daniel Mennenga,Hard Times (Faith),2026-04-10,1,1977403778,Hard Times (Faith),,QZTB32668768,https://too.fm/96pamze",
        "jaxon@therecordbase.com,release-1,CAT-1,672896051864,Daniel Mennenga,Hard Times (Faith),2026-04-10,2,1977403779,No Good In The Head,,Not Assigned,https://too.fm/96pamze",
    ])

    fake_db = SimpleNamespace(
        releases=FakeReleasesCollection([
            {
                "id": "release-1",
                "catalog_number": "CAT-1",
                "title": "Hard Times (Faith)",
                "release_date": "2026-04-10",
                "upc": None,
                "isrc": None,
                "primary_artists": ["Daniel Mennenga"],
                "tracks": [
                    {"id": "1977403778", "title": "Hard Times (Faith)", "isrc": None},
                    {"id": "1977403779", "title": "No Good In The Head", "isrc": None},
                ],
            }
        ]),
    )

    class FakeUploadFile:
        filename = "catalog-overview.csv"

        async def read(self):
            return csv_content.encode("utf-8")

    user = {"_id": "admin-1", "role": "owner", "plan": "enterprise", "has_paid_subscription": True, "active_paid_plan": "enterprise"}

    monkeypatch.setattr(server, "db", fake_db)

    result = asyncio.run(server._process_catalog_isrc_import(FakeUploadFile(), user, apply_updates=True, release_scope_query={}))

    updated_release = fake_db.releases.docs[0]
    assert result["releases_updated"] == 1
    assert result["rows_matched"] == 2
    assert updated_release["upc"] == "672896051864"
    assert updated_release["isrc"] == "QZTB32668768"
    assert updated_release["tracks"][0]["isrc"] == "QZTB32668768"
    assert updated_release["tracks"][1]["isrc"] is None


def test_catalog_isrc_import_matches_album_rows_by_track_title_when_listing_is_absolute(monkeypatch):
    class FakeCursor:
        def __init__(self, items):
            self.items = list(items)

        def sort(self, *_args, **_kwargs):
            return self

        async def to_list(self, _limit):
            return list(self.items)

    class FakeReleasesCollection:
        def __init__(self, docs):
            self.docs = [dict(doc) for doc in docs]

        def find(self, query, projection=None):
            return FakeCursor(self.docs)

        async def update_one(self, query, update):
            for doc in self.docs:
                if all(str(doc.get(key)) == str(value) for key, value in query.items()):
                    doc.update(update.get("$set", {}))
                    return SimpleNamespace(matched_count=1, modified_count=1)
            return SimpleNamespace(matched_count=0, modified_count=0)

    csv_content = "\n".join([
        "User Email,Release ID,Catalog Number,UPC,Primary Artist,Release Title,Release Date,Track Listing,Track ID,Track Title,Track Version,ISRC,Release Link",
        "jaxon@therecordbase.com,release-come-alive,TOOLOST3001074436,0672896188768,Daniel Mennenga,Come Alive,2026-07-03,61,1977483725,Hard Times (Faith),,QZTB32668768,https://too.fm/comealive",
        "jaxon@therecordbase.com,release-come-alive,TOOLOST3001074436,0672896188768,Daniel Mennenga,Come Alive,2026-07-03,62,1977483726,No Good In The Head,,QT4K32675980,https://too.fm/comealive",
        "jaxon@therecordbase.com,release-come-alive,TOOLOST3001074436,0672896188768,Daniel Mennenga,Come Alive,2026-07-03,63,1977483727,Sold Out,,QT4K32675981,https://too.fm/comealive",
    ])

    fake_db = SimpleNamespace(
        releases=FakeReleasesCollection([
            {
                "id": "release-come-alive",
                "catalog_number": "TOOLOST3001074436",
                "title": "Come Alive",
                "release_date": "2026-07-03",
                "upc": None,
                "isrc": None,
                "primary_artists": ["Daniel Mennenga"],
                "tracks": [
                    {"title": "Hard Times (Faith)", "isrc": None},
                    {"title": "No Good In The Head", "isrc": None},
                    {"title": "Sold Out", "isrc": None},
                ],
            }
        ]),
    )

    class FakeUploadFile:
        filename = "catalog-overview.csv"

        async def read(self):
            return csv_content.encode("utf-8")

    user = {"_id": "admin-1", "role": "owner", "plan": "enterprise", "has_paid_subscription": True, "active_paid_plan": "enterprise"}

    monkeypatch.setattr(server, "db", fake_db)

    result = asyncio.run(server._process_catalog_isrc_import(FakeUploadFile(), user, apply_updates=True, release_scope_query={}))

    updated_release = fake_db.releases.docs[0]
    assert result["releases_updated"] == 1
    assert result["rows_matched"] == 3
    assert result["track_updates"] == 3
    assert updated_release["upc"] == "0672896188768"
    assert updated_release["isrc"] == "QZTB32668768"
    assert updated_release["tracks"][0]["isrc"] == "QZTB32668768"
    assert updated_release["tracks"][1]["isrc"] == "QT4K32675980"
    assert updated_release["tracks"][2]["isrc"] == "QT4K32675981"


def test_live_catalog_scan_separates_existing_and_missing_releases(monkeypatch):
    class FakeCursor:
        def __init__(self, items):
            self.items = list(items)

        def sort(self, *_args, **_kwargs):
            return self

        async def to_list(self, _limit):
            return list(self.items)

    class FakeCollection:
        def __init__(self, docs):
            self.docs = [dict(doc) for doc in docs]

        def find(self, query=None, projection=None):
            query = query or {}
            if query.get("email", {}).get("$in"):
                emails = {str(item).lower() for item in query["email"]["$in"]}
                return FakeCursor([doc for doc in self.docs if str(doc.get("email") or "").lower() in emails])
            return FakeCursor(self.docs)

    csv_content = "\n".join([
        "User Email,Release ID,Catalog Number,UPC,Primary Artist,C-Line,C-Year,Release Format,Label Name,ISRC,P-Line,P-Year,Release Title,Release Date,Original Release Date,Track Listing,Track ID,Track P-Line,Track P-Year,Track Title,Track Version,Track Share,Licensing Type,Language,ISWC,Explicit Lyrics,Track Preview Link,Artwork File,Release Link",
        "artist1@example.com,live-100,CAT-100,111111111111,Artist One,Label One,2026,Single,Label One,QZAAA1111111,Label One,2026,Existing Song,2026-04-10,,1,track-100,Label One,2026,Existing Song,,100,Copyright,en,,NO,https://toolost.com/track/100,https://toolost.com/art/100.jpg,https://too.fm/existing-song",
        "artist2@example.com,live-200,CAT-200,222222222222,Artist Two,Label Two,2026,Single,Label Two,QZBBB2222222,Label Two,2026,Missing Song,2026-04-11,,1,track-200,Label Two,2026,Missing Song,,100,Copyright,en,,YES,https://toolost.com/track/200,https://toolost.com/art/200.jpg,https://too.fm/missing-song",
    ])

    fake_db = SimpleNamespace(
        releases=FakeCollection([
            {
                "id": "release-existing",
                "catalog_source_release_id": "live-100",
                "catalog_number": "CAT-100",
                "title": "Existing Song",
                "release_date": "2026-04-10",
                "status": "distributed",
                "label_name": "Label One",
                "upc": "111111111111",
                "primary_artists": ["Artist One"],
                "primary_artists_full": [{"name": "Artist One"}],
                "tracks": [{"title": "Existing Song", "isrc": "QZAAA1111111"}],
                "imported_from_catalog": True,
            }
        ]),
        users=FakeCollection([
            {
                "_id": "user-artist-2",
                "email": "artist2@example.com",
                "name": "Artist Two User",
                "artist_name": "Artist Two",
                "label_name": None,
                "role": "artist",
                "team_id": None,
            }
        ]),
    )

    monkeypatch.setattr(server, "db", fake_db)

    result = asyncio.run(server.build_live_catalog_scan_result(csv_content))

    assert result["matched_count"] == 1
    assert result["missing_count"] == 1
    assert result["ambiguous_count"] == 0
    assert result["matched"][0]["existing_release"]["id"] == "release-existing"
    assert result["missing"][0]["release_title"] == "Missing Song"
    assert result["missing"][0]["suggested_user"]["email"] == "artist2@example.com"
    assert result["missing"][0]["target_user_email"] == "artist2@example.com"


def test_live_catalog_import_creates_read_only_distributed_release_for_target_user(monkeypatch):
    class FakeCursor:
        def __init__(self, items):
            self.items = list(items)

        def sort(self, *_args, **_kwargs):
            return self

        async def to_list(self, _limit):
            return list(self.items)

    class FakeReleasesCollection:
        def __init__(self, docs):
            self.docs = [dict(doc) for doc in docs]

        def find(self, query=None, projection=None):
            return FakeCursor(self.docs)

        async def insert_one(self, doc):
            self.docs.append(dict(doc))
            return SimpleNamespace(inserted_id=doc.get("id"))

        async def find_one(self, query, projection=None):
            for doc in self.docs:
                if all(str(doc.get(key)) == str(value) for key, value in query.items()):
                    return dict(doc)
            return None

    class FakeUsersCollection:
        def __init__(self, docs):
            self.docs = [dict(doc) for doc in docs]

        def find(self, query=None, projection=None):
            query = query or {}
            if query.get("email", {}).get("$in"):
                emails = {str(item).lower() for item in query["email"]["$in"]}
                return FakeCursor([doc for doc in self.docs if str(doc.get("email") or "").lower() in emails])
            return FakeCursor(self.docs)

        async def find_one(self, query, projection=None):
            if "email" in query:
                for doc in self.docs:
                    if str(doc.get("email") or "").lower() == str(query["email"]).lower():
                        return dict(doc)
            if "_id" in query:
                for doc in self.docs:
                    if str(doc.get("_id")) == str(query["_id"]):
                        return dict(doc)
            return None

    fake_db = SimpleNamespace(
        releases=FakeReleasesCollection([]),
        users=FakeUsersCollection([
            {
                "_id": "artist-user-1",
                "email": "artist2@example.com",
                "name": "Artist Two User",
                "artist_name": "Artist Two",
                "label_name": None,
                "role": "artist",
                "team_id": None,
            }
        ]),
    )

    async def fake_get_current_user(_request):
        return {"_id": "admin-1", "email": "admin@therecordbase.com", "role": "admin", "plan": "enterprise"}

    async def fake_build_release_slug(_title, _artists, release_id=None):
        return f"imported-{release_id}"

    async def fake_log_activity_event(**_kwargs):
        return None

    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "get_current_user", fake_get_current_user)
    monkeypatch.setattr(server, "require_admin_panel_access", lambda *_args, **_kwargs: None)
    monkeypatch.setattr(server, "build_release_slug", fake_build_release_slug)
    monkeypatch.setattr(server, "log_activity_event", fake_log_activity_event)

    payload = server.AdminCatalogImportRequest(
        releases=[
            {
                "source_release_id": "live-200",
                "user_email": "artist2@example.com",
                "catalog_number": "CAT-200",
                "upc": "222222222222",
                "primary_artist": "Artist Two",
                "release_title": "Missing Song",
                "release_date": "2026-04-11",
                "original_release_date": "2026-04-11",
                "release_format": "Single",
                "label_name": "Label Two",
                "language": "en",
                "explicit": True,
                "c_line": "© 2026 Label Two",
                "p_line": "℗ 2026 Label Two",
                "artwork_url": "https://toolost.com/art/200.jpg",
                "release_link": "https://too.fm/missing-song",
                "target_user_email": "artist2@example.com",
                "tracks": [
                    {
                        "source_track_id": "track-200",
                        "track_number": 1,
                        "title": "Missing Song",
                        "isrc": "QZBBB2222222",
                        "preview_url": "https://toolost.com/track/200",
                    }
                ],
            }
        ]
    )

    result = asyncio.run(server.import_live_catalog_releases(payload, request=SimpleNamespace()))

    assert result["imported_count"] == 1
    assert result["skipped_count"] == 0
    assert len(fake_db.releases.docs) == 1
    imported_release = fake_db.releases.docs[0]
    assert imported_release["title"] == "Missing Song"
    assert imported_release["user_id"] == "artist-user-1"
    assert imported_release["status"] == "distributed"
    assert imported_release["imported_from_catalog"] is True
    assert imported_release["import_source"] == "too_lost_catalog"
    assert imported_release["release_link"] == "https://too.fm/missing-song"
    assert imported_release["external_pre_save_url"] == "https://too.fm/missing-song"
    assert imported_release["presave_links_updated_by"] == "live_catalog_csv"
    assert imported_release["artwork_external_url"] == "https://toolost.com/art/200.jpg"
    assert imported_release["tracks"][0]["audio_external_url"] == "https://toolost.com/track/200"
    assert imported_release["promo_slug"].startswith("imported-")


def test_live_catalog_link_uses_release_link_for_missing_presave_without_overwriting_existing_link():
    payload = {
        "release_link": "https://too.fm/catalog-presave",
        "tracks": [],
    }

    missing_presave_updates = server.build_live_catalog_link_update_fields(
        {"id": "release-1", "tracks": []},
        payload,
    )
    existing_presave_updates = server.build_live_catalog_link_update_fields(
        {
            "id": "release-2",
            "tracks": [],
            "external_pre_save_url": "https://therecordbase.ffm.to/existing-presave",
        },
        payload,
    )

    assert missing_presave_updates["release_link"] == "https://too.fm/catalog-presave"
    assert missing_presave_updates["external_pre_save_url"] == "https://too.fm/catalog-presave"
    assert missing_presave_updates["presave_links_updated_by"] == "live_catalog_csv"
    assert existing_presave_updates["release_link"] == "https://too.fm/catalog-presave"
    assert "external_pre_save_url" not in existing_presave_updates


def test_live_catalog_scan_renumbers_absolute_track_listing_per_release(monkeypatch):
    csv_content = "\n".join([
        "User Email,Release ID,Catalog Number,UPC,Primary Artist,Release Title,Release Date,Track Listing,Track ID,Track Title,Track Version,ISRC,Release Link",
        "jaxon@therecordbase.com,album-1,CAT-ALBUM,999999999999,Daniel Mennenga,Beginning-End,2026-04-13,11,track-11,Beginning To The End,,ISRC001,https://too.fm/album-1",
        "jaxon@therecordbase.com,album-1,CAT-ALBUM,999999999999,Daniel Mennenga,Beginning-End,2026-04-13,12,track-12,Love Like HIM,,ISRC002,https://too.fm/album-1",
        "jaxon@therecordbase.com,album-1,CAT-ALBUM,999999999999,Daniel Mennenga,Beginning-End,2026-04-13,13,track-13,Name of Jesus,,ISRC003,https://too.fm/album-1",
    ])

    fake_db = SimpleNamespace(
        releases=FakeCollection([]),
        users=FakeCollection([
            {
                "_id": "artist-user-1",
                "email": "jaxon@therecordbase.com",
                "name": "Jaxon West",
                "artist_name": "Daniel Mennenga",
                "label_name": None,
                "role": "artist",
                "team_id": None,
            }
        ]),
    )

    monkeypatch.setattr(server, "db", fake_db)

    result = asyncio.run(server.build_live_catalog_scan_result(csv_content))

    assert result["missing_count"] == 1
    missing_release = result["missing"][0]
    assert [track["track_number"] for track in missing_release["tracks"]] == [1, 2, 3]
    assert [track["title"] for track in missing_release["tracks"]] == [
        "Beginning To The End",
        "Love Like HIM",
        "Name of Jesus",
    ]


def test_live_catalog_import_sends_notification_email(monkeypatch):
    class FakeCursor:
        def __init__(self, items):
            self.items = list(items)

        def sort(self, *_args, **_kwargs):
            return self

        async def to_list(self, _limit):
            return list(self.items)

    class FakeReleasesCollection:
        def __init__(self, docs):
            self.docs = [dict(doc) for doc in docs]

        def find(self, query=None, projection=None):
            return FakeCursor(self.docs)

        async def insert_one(self, doc):
            self.docs.append(dict(doc))
            return SimpleNamespace(inserted_id=doc.get("id"))

    class FakeUsersCollection:
        def __init__(self, docs):
            self.docs = [dict(doc) for doc in docs]

        def find(self, query=None, projection=None):
            return FakeCursor(self.docs)

        async def find_one(self, query, projection=None):
            if "email" in query:
                for doc in self.docs:
                    if str(doc.get("email") or "").lower() == str(query["email"]).lower():
                        return dict(doc)
            if "_id" in query:
                for doc in self.docs:
                    if str(doc.get("_id")) == str(query["_id"]):
                        return dict(doc)
            return None

    fake_db = SimpleNamespace(
        releases=FakeReleasesCollection([]),
        users=FakeUsersCollection([
            {
                "_id": "artist-user-1",
                "email": "artist2@example.com",
                "name": "Artist Two User",
                "artist_name": "Artist Two",
                "label_name": None,
                "role": "artist",
                "team_id": None,
            }
        ]),
    )

    sent = []

    async def fake_get_current_user(_request):
        return {"_id": "admin-1", "email": "admin@therecordbase.com", "role": "admin", "plan": "enterprise"}

    async def fake_build_release_slug(_title, _artists, release_id=None):
        return f"imported-{release_id}"

    async def fake_log_activity_event(**_kwargs):
        return None

    async def fake_send_catalog_imported_email(**kwargs):
        sent.append(kwargs)
        return {"sent": True}

    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "get_current_user", fake_get_current_user)
    monkeypatch.setattr(server, "require_admin_panel_access", lambda *_args, **_kwargs: None)
    monkeypatch.setattr(server, "build_release_slug", fake_build_release_slug)
    monkeypatch.setattr(server, "log_activity_event", fake_log_activity_event)
    monkeypatch.setattr(server, "send_catalog_imported_email", fake_send_catalog_imported_email)

    payload = server.AdminCatalogImportRequest(
        releases=[
            {
                "source_release_id": "live-300",
                "user_email": "artist2@example.com",
                "catalog_number": "CAT-300",
                "upc": "333333333333",
                "primary_artist": "Artist Two",
                "release_title": "Imported Song",
                "release_date": "2026-04-11",
                "release_format": "Single",
                "label_name": "Label Two",
                "language": "en",
                "target_user_email": "artist2@example.com",
                "tracks": [
                    {
                        "source_track_id": "track-300",
                        "track_number": 7,
                        "title": "Imported Song",
                        "isrc": "QZCCC3333333",
                        "preview_url": "https://toolost.com/track/300",
                    }
                ],
            }
        ]
    )

    result = asyncio.run(server.import_live_catalog_releases(payload, request=SimpleNamespace()))

    assert result["imported_count"] == 1
    assert len(sent) == 1
    assert sent[0]["to_email"] == "artist2@example.com"
    assert sent[0]["release"]["title"] == "Imported Song"
    assert fake_db.releases.docs[0]["release_format"] == "Single"


def test_serialize_release_infers_release_format_for_older_imported_album():
    release = {
        "id": "release-album-1",
        "title": "Beginning-End",
        "genre": "Unknown",
        "tracks": [
            {"id": "t1", "title": "Track 1"},
            {"id": "t2", "title": "Track 2"},
            {"id": "t3", "title": "Track 3"},
            {"id": "t4", "title": "Track 4"},
            {"id": "t5", "title": "Track 5"},
            {"id": "t6", "title": "Track 6"},
            {"id": "t7", "title": "Track 7"},
        ],
        "imported_from_catalog": True,
    }

    serialized = server.serialize_release(release)

    assert serialized["release_format"] == "Album"


def test_serialize_release_prefers_genre_when_it_contains_release_format():
    release = {
        "id": "release-ep-1",
        "title": "Come Alive",
        "genre": "EP",
        "tracks": [
            {"id": "t1", "title": "Track 1"},
            {"id": "t2", "title": "Track 2"},
            {"id": "t3", "title": "Track 3"},
        ],
    }

    serialized = server.serialize_release(release)

    assert serialized["release_format"] == "EP"


def test_live_catalog_scan_does_not_treat_album_with_same_song_isrc_as_existing_single(monkeypatch):
    csv_content = "\n".join([
        "User Email,Release ID,Catalog Number,UPC,Primary Artist,Release Title,Release Date,Release Format,Track Listing,Track ID,Track Title,ISRC",
        "artist@example.com,single-100,CAT-SINGLE-100,111111111111,Daniel Mennenga,Hard Times (Faith),2026-04-10,Single,1,track-1,Hard Times (Faith),QZTB32668768",
    ])

    fake_db = SimpleNamespace(
        releases=FakeCollection([
            {
                "id": "album-200",
                "title": "Come Alive",
                "release_date": "2026-04-10",
                "release_format": "Album",
                "primary_artists": ["Daniel Mennenga"],
                "tracks": [
                    {"id": "track-a", "track_number": 1, "title": "Hard Times (Faith)", "isrc": "QZTB32668768"},
                    {"id": "track-b", "track_number": 2, "title": "Another Day", "isrc": "QT4K32675983"},
                ],
            }
        ]),
        users=FakeCollection([
            {
                "_id": "artist-user-1",
                "email": "artist@example.com",
                "name": "Artist User",
                "artist_name": "Daniel Mennenga",
                "label_name": None,
                "role": "artist",
                "team_id": None,
            }
        ]),
    )

    monkeypatch.setattr(server, "db", fake_db)

    result = asyncio.run(server.build_live_catalog_scan_result(csv_content))

    assert result["matched_count"] == 0
    assert result["missing_count"] == 1
    assert result["missing"][0]["release_title"] == "Hard Times (Faith)"


def test_live_catalog_scan_still_matches_single_when_existing_single_has_same_isrc(monkeypatch):
    csv_content = "\n".join([
        "User Email,Release ID,Catalog Number,UPC,Primary Artist,Release Title,Release Date,Release Format,Track Listing,Track ID,Track Title,ISRC",
        "artist@example.com,single-100,CAT-SINGLE-100,111111111111,Daniel Mennenga,Hard Times (Faith),2026-04-10,Single,1,track-1,Hard Times (Faith),QZTB32668768",
    ])

    fake_db = SimpleNamespace(
        releases=FakeCollection([
            {
                "id": "single-200",
                "title": "Hard Times (Faith)",
                "release_date": "2026-04-10",
                "release_format": "Single",
                "primary_artists": ["Daniel Mennenga"],
                "tracks": [
                    {"id": "track-a", "track_number": 1, "title": "Hard Times (Faith)", "isrc": "QZTB32668768"},
                ],
            }
        ]),
        users=FakeCollection([
            {
                "_id": "artist-user-1",
                "email": "artist@example.com",
                "name": "Artist User",
                "artist_name": "Daniel Mennenga",
                "label_name": None,
                "role": "artist",
                "team_id": None,
            }
        ]),
    )

    monkeypatch.setattr(server, "db", fake_db)

    result = asyncio.run(server.build_live_catalog_scan_result(csv_content))

    assert result["matched_count"] == 1
    assert result["missing_count"] == 0
    assert result["matched"][0]["match_reason"] in {"title_artist_date", "track_isrc"}


def test_get_account_manager_assignment_for_user_prefers_direct_assignment(monkeypatch):
    class FakeCursor:
        def __init__(self, items):
            self.items = list(items)

        async def to_list(self, _limit):
            return list(self.items)

    class FakeCollection:
        def __init__(self, docs):
            self.docs = [dict(doc) for doc in docs]

        async def find_one(self, query, projection=None):
            for doc in self.docs:
                if all(doc.get(key) == value for key, value in query.items()):
                    return dict(doc)
            return None

        def find(self, query=None, projection=None):
            query = query or {}
            results = []
            for doc in self.docs:
                include = True
                for key, value in query.items():
                    doc_value = doc.get(key)
                    if isinstance(value, dict):
                        if "$exists" in value:
                            exists = key in doc and doc_value is not None
                            if exists != bool(value["$exists"]):
                                include = False
                                break
                        if "$nin" in value and doc_value in value["$nin"]:
                            include = False
                            break
                    elif doc_value != value:
                        include = False
                        break
                if include:
                    results.append(dict(doc))
            return FakeCursor(results)

    fake_db = SimpleNamespace(
        account_managers=FakeCollection([
            {"id": "mgr-1", "name": "Taylor Support", "active": True},
        ]),
        users=FakeCollection([]),
    )
    monkeypatch.setattr(server, "db", fake_db)

    assignment = asyncio.run(server.get_account_manager_assignment_for_user({
        "_id": "user-1",
        "plan": "label",
        "account_manager_id": "mgr-1",
    }))

    assert assignment["eligible"] is True
    assert assignment["source"] == "direct"
    assert assignment["manager"]["id"] == "mgr-1"


def test_get_account_manager_assignment_for_user_inherits_from_label_team(monkeypatch):
    class FakeCursor:
        def __init__(self, items):
            self.items = list(items)

        async def to_list(self, _limit):
            return list(self.items)

    class FakeCollection:
        def __init__(self, docs):
            self.docs = [dict(doc) for doc in docs]

        async def find_one(self, query, projection=None):
            for doc in self.docs:
                if all(doc.get(key) == value for key, value in query.items()):
                    return dict(doc)
            return None

        def find(self, query=None, projection=None):
            query = query or {}
            results = []
            for doc in self.docs:
                include = True
                for key, value in query.items():
                    doc_value = doc.get(key)
                    if isinstance(value, dict):
                        if "$exists" in value:
                            exists = key in doc and doc_value is not None
                            if exists != bool(value["$exists"]):
                                include = False
                                break
                        if "$nin" in value and doc_value in value["$nin"]:
                            include = False
                            break
                    elif doc_value != value:
                        include = False
                        break
                if include:
                    results.append(dict(doc))
            return FakeCursor(results)

    fake_db = SimpleNamespace(
        account_managers=FakeCollection([
            {"id": "mgr-1", "name": "Taylor Support", "active": True},
        ]),
        users=FakeCollection([
            {"_id": "owner-1", "team_id": "team-1", "role": "label_owner", "account_manager_id": "mgr-1"},
            {"_id": "member-1", "team_id": "team-1", "role": "artist"},
        ]),
    )
    monkeypatch.setattr(server, "db", fake_db)

    assignment = asyncio.run(server.get_account_manager_assignment_for_user({
        "_id": "member-1",
        "team_id": "team-1",
        "role": "artist",
        "plan": "artist",
    }))

    assert assignment["eligible"] is True
    assert assignment["source"] == "team"
    assert assignment["manager"]["id"] == "mgr-1"


def test_preserve_existing_track_audio_metadata_keeps_audio_links_on_release_edits():
    normalized_tracks = [
        {
            "id": "new-track-1",
            "track_number": 1,
            "title": "Updated Song One",
            "audio_path": None,
            "audio_url": None,
            "audio_uploaded": False,
            "isrc": "ISRC001",
        },
        {
            "id": "new-track-2",
            "track_number": 2,
            "title": "Updated Song Two",
            "audio_path": None,
            "audio_url": None,
            "audio_uploaded": False,
            "isrc": "ISRC002",
        },
    ]
    existing_tracks = [
        {
            "id": "track-1",
            "track_number": 1,
            "title": "Song One",
            "audio_path": "/secure/audio/release-1-track-1.mp3",
            "audio_url": "/uploads/audio/release-1-track-1.mp3",
            "audio_uploaded": True,
            "audio_original_filename": "song-one.mp3",
            "audio_size_bytes": 12345,
            "audio_uploaded_at": "2026-05-01T12:00:00+00:00",
        },
        {
            "id": "track-2",
            "track_number": 2,
            "title": "Song Two",
            "audio_path": "/secure/audio/release-1-track-2.mp3",
            "audio_url": "/uploads/audio/release-1-track-2.mp3",
            "audio_uploaded": True,
        },
    ]

    merged_tracks = server.preserve_existing_track_audio_metadata(
        normalized_tracks,
        existing_tracks,
        release_audio_path="/secure/audio/release-1-track-1.mp3",
    )

    assert merged_tracks[0]["id"] == "track-1"
    assert merged_tracks[0]["audio_path"] == "/secure/audio/release-1-track-1.mp3"
    assert merged_tracks[0]["audio_url"] == "/uploads/audio/release-1-track-1.mp3"
    assert merged_tracks[0]["audio_uploaded"] is True
    assert merged_tracks[0]["audio_original_filename"] == "song-one.mp3"
    assert merged_tracks[1]["id"] == "track-2"
    assert merged_tracks[1]["audio_path"] == "/secure/audio/release-1-track-2.mp3"
    assert merged_tracks[1]["audio_uploaded"] is True


def test_build_export_audio_url_uses_release_id_and_track_audio_when_release_audio_is_missing(monkeypatch):
    monkeypatch.setattr(server, "PUBLIC_API_BASE_URL", "https://api.therecordbase.com")
    monkeypatch.setattr(server, "get_audio_file_candidates", lambda release_id: [])
    monkeypatch.setattr(server.Path, "exists", lambda self: str(self) == "/secure/audio/release-1-track-1.mp3")

    release = {
        "_id": "mongo-object-id",
        "id": "release-1",
        "audio_path": None,
        "tracks": [
            {
                "track_number": 1,
                "audio_path": "/secure/audio/release-1-track-1.mp3",
            }
        ],
    }

    assert server.resolve_release_audio_path(release) == "/secure/audio/release-1-track-1.mp3"
    assert server.build_export_audio_url(release) == "https://api.therecordbase.com/uploads/audio/release-1-track-1.mp3"


def test_get_track_audio_file_path_preserves_first_track_extension():
    path = server.get_track_audio_file_path("release-1", 1, "mp3")
    assert path.name == "release-1_audio.mp3"


def test_preserve_existing_track_audio_metadata_matches_album_tracks_by_track_id_when_reordered():
    normalized_tracks = [
        {
            "id": "track-b",
            "track_number": 1,
            "title": "Second Song",
            "audio_path": None,
            "audio_url": None,
            "audio_uploaded": False,
        },
        {
            "id": "track-a",
            "track_number": 2,
            "title": "First Song",
            "audio_path": None,
            "audio_url": None,
            "audio_uploaded": False,
        },
    ]
    existing_tracks = [
        {
            "id": "track-a",
            "track_number": 1,
            "title": "First Song",
            "audio_path": "/secure/audio/release-ep_audio.mp3",
            "audio_url": "/uploads/audio/release-ep_audio.mp3",
            "audio_uploaded": True,
        },
        {
            "id": "track-b",
            "track_number": 2,
            "title": "Second Song",
            "audio_path": "/secure/audio/release-ep_track_2.mp3",
            "audio_url": "/uploads/audio/release-ep_track_2.mp3",
            "audio_uploaded": True,
        },
    ]

    merged_tracks = server.preserve_existing_track_audio_metadata(normalized_tracks, existing_tracks)

    assert merged_tracks[0]["audio_path"] == "/secure/audio/release-ep_track_2.mp3"
    assert merged_tracks[1]["audio_path"] == "/secure/audio/release-ep_audio.mp3"


def test_spotify_pre_save_callback_sends_link_email_once(monkeypatch):
    class FakeSignupsCollection:
        def __init__(self):
            self.docs = {}

        async def find_one(self, query, projection=None):
            for doc in self.docs.values():
                if doc.get("release_id") == query.get("release_id") and doc.get("email") == query.get("email"):
                    return dict(doc)
            return None

        async def insert_one(self, doc):
            self.docs[doc["id"]] = dict(doc)
            return SimpleNamespace(inserted_id=doc["id"])

        async def update_one(self, query, update, upsert=False):
            matched = None
            for doc_id, doc in self.docs.items():
                if doc.get("release_id") == query.get("release_id") and doc.get("email") == query.get("email"):
                    matched = doc_id
                    break
            if matched is None:
                if not upsert:
                    return SimpleNamespace(matched_count=0, modified_count=0)
                new_doc = {
                    "id": query.get("id") or "signup-new",
                    "release_id": query.get("release_id"),
                    "email": query.get("email"),
                }
                new_doc.update(update.get("$set", {}))
                self.docs[new_doc["id"]] = new_doc
                return SimpleNamespace(matched_count=1, modified_count=1)
            self.docs[matched].update(update.get("$set", {}))
            return SimpleNamespace(matched_count=1, modified_count=1)

    class FakeSessionsCollection:
        def __init__(self, docs):
            self.docs = {doc["state"]: dict(doc) for doc in docs}

        async def find_one(self, query, projection=None):
            doc = self.docs.get(query.get("state"))
            return dict(doc) if doc else None

        async def insert_one(self, doc):
            self.docs[doc["state"]] = dict(doc)
            return SimpleNamespace(inserted_id=doc["id"])

        async def delete_one(self, query):
            existed = self.docs.pop(query.get("state"), None)
            return SimpleNamespace(deleted_count=1 if existed else 0)

    class FakeReleasesCollection:
        def __init__(self, docs):
            self.docs = {doc["id"]: dict(doc) for doc in docs}

        async def find_one(self, query, projection=None):
            if "$or" in query:
                for clause in query["$or"]:
                    if clause.get("id") and clause["id"] in self.docs:
                        return dict(self.docs[clause["id"]])
                    if clause.get("promo_slug"):
                        for doc in self.docs.values():
                            if doc.get("promo_slug") == clause["promo_slug"]:
                                return dict(doc)
                return None
            if query.get("id") in self.docs:
                return dict(self.docs[query["id"]])
            for doc in self.docs.values():
                if doc.get("promo_slug") == query.get("promo_slug"):
                    return dict(doc)
            return None

    release = {
        "id": "release-spotify-presave",
        "promo_slug": "release-spotify-presave-slug",
        "status": "approved",
        "title": "Spotify Presave Release",
        "primary_artists": ["Test Artist"],
        "release_date": "2026-12-31",
    }
    signup = {
        "id": "signup-1",
        "release_id": release["id"],
        "email": "fan@example.com",
        "created_at": "2026-04-20T10:00:00+00:00",
        "status": "new",
        "tags": [],
        "notes": None,
    }
    fake_signups = FakeSignupsCollection()
    fake_signups.docs[signup["id"]] = dict(signup)
    fake_db = SimpleNamespace(
        releases=FakeReleasesCollection([release]),
        pre_save_signups=fake_signups,
        spotify_pre_save_sessions=FakeSessionsCollection([
            {"id": "session-1", "state": "state-1", "release_id": release["id"], "release_ref": release["promo_slug"], "email": signup["email"]},
            {"id": "session-2", "state": "state-2", "release_id": release["id"], "release_ref": release["promo_slug"], "email": signup["email"]},
        ]),
    )
    sent_messages = []

    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "spotify_is_configured", lambda: True)
    monkeypatch.setattr(server, "is_release_live_by_date", lambda _value: False)

    async def fake_exchange(_code):
        return {"access_token": "access-token", "refresh_token": "refresh-token", "expires_in": 3600}

    async def fake_profile(_url, _access_token):
        return {"id": "spotify-user-1"}

    async def fake_send_email(to_email, subject, html):
        sent_messages.append({"to_email": to_email, "subject": subject, "html": html})

    monkeypatch.setattr(server, "spotify_exchange_code_for_tokens", fake_exchange)
    monkeypatch.setattr(server, "spotify_get_json", fake_profile)
    monkeypatch.setattr(server, "send_notification_email", fake_send_email)

    first_result = asyncio.run(server.spotify_pre_save_callback(code="code-1", state="state-1"))
    second_result = asyncio.run(server.spotify_pre_save_callback(code="code-2", state="state-2"))

    assert first_result.status_code == 302
    assert second_result.status_code == 302
    assert len(sent_messages) == 1
    assert sent_messages[0]["to_email"] == signup["email"]
    assert "Spotify pre-save is ready" in sent_messages[0]["html"]
    assert "/pre-save/release-spotify-presave-slug" in sent_messages[0]["html"]
    stored_signup = fake_signups.docs[signup["id"]]
    assert stored_signup["spotify_connected_at"]
    assert stored_signup["spotify_refresh_token"] == "refresh-token"
    assert stored_signup["spotify_user_id"] == "spotify-user-1"
    assert stored_signup["spotify_presave_link_sent_at"]
    assert stored_signup["spotify_presave_link_url"].endswith("/pre-save/release-spotify-presave-slug")


def test_admin_presave_link_save_notifies_release_owner_once(monkeypatch):
    class UpdateableCollection(FakeCollection):
        async def update_one(self, query, update):
            for doc in self.docs:
                if self._matches(query, doc):
                    doc.update(update.get("$set", {}))
                    return SimpleNamespace(matched_count=1, modified_count=1)
            return SimpleNamespace(matched_count=0, modified_count=0)

        async def count_documents(self, query):
            return sum(1 for doc in self.docs if self._matches(query, doc))

    release = {
        "id": "release-owner-presave",
        "promo_slug": "owner-presave-ready",
        "status": "approved",
        "title": "Owner Presave Release",
        "primary_artists": ["Test Artist"],
        "release_date": "2026-12-31",
        "user_id": "owner-1",
    }
    owner = {"_id": "owner-1", "email": "owner@example.com", "name": "Owner One"}
    fake_db = SimpleNamespace(
        releases=UpdateableCollection([release]),
        users=UpdateableCollection([owner]),
        pre_save_signups=UpdateableCollection([]),
    )
    sent_messages = []

    async def fake_current_user(_request):
        return {"_id": "admin-1", "role": "admin", "email": "admin@example.com", "name": "Admin"}

    async def fake_send_email(to_email, subject, html):
        sent_messages.append({"to_email": to_email, "subject": subject, "html": html})

    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "get_current_user", fake_current_user)
    monkeypatch.setattr(server, "require_admin_panel_access", lambda *_args, **_kwargs: None)
    monkeypatch.setattr(server, "send_notification_email", fake_send_email)

    presave_url = "https://therecordbase.ffm.to/demonshavenoholdonme"
    payload = server.AdminPreSaveLinkUpdate(external_pre_save_url=presave_url)
    first_result = asyncio.run(server.update_admin_presave_links("release-owner-presave", payload, SimpleNamespace()))
    second_result = asyncio.run(server.update_admin_presave_links("release-owner-presave", payload, SimpleNamespace()))

    assert first_result["external_pre_save_url"] == presave_url
    assert first_result["pre_save_url"] == presave_url
    assert second_result["external_pre_save_url"] == presave_url
    assert len(sent_messages) == 1
    assert sent_messages[0]["to_email"] == "owner@example.com"
    assert "Your pre-save link is available now" in sent_messages[0]["html"]
    assert presave_url in sent_messages[0]["html"]
    updated_release = fake_db.releases.docs[0]
    assert updated_release["owner_presave_link_email_status"] == "sent"
    assert updated_release["external_pre_save_url"] == presave_url
    assert updated_release["owner_presave_link_email_url"] == presave_url


def test_admin_ai_summary_route_exposes_get_and_post():
    spec = server.app.openapi()
    ai_summary = spec.get("paths", {}).get("/api/admin/releases/{release_id}/ai-summary")
    assert ai_summary is not None, "Admin AI summary route should exist in OpenAPI"
    assert {"GET", "POST"}.issubset({method.upper() for method in ai_summary.keys()})


def test_admin_release_edit_routes_are_exposed_in_openapi():
    spec = server.app.openapi()
    release_edit = spec.get("paths", {}).get("/api/admin/releases/{release_id}")
    assert release_edit is not None, "Admin release edit route should exist in OpenAPI"
    assert {"GET", "PATCH"}.issubset({method.upper() for method in release_edit.keys()})


def test_admin_release_library_handles_mixed_owner_id_types(monkeypatch):
    owner_id = "0123456789abcdef01234567"
    second_owner_id = "abcdef0123456789abcdef01"

    class FakeCursor:
      def __init__(self, items):
          self.items = items

      def sort(self, *_args, **_kwargs):
          return self

      async def to_list(self, _limit):
          return list(self.items)

    class FakeReleasesCollection:
      def __init__(self, docs):
          self.docs = [dict(doc) for doc in docs]

      def find(self, query, projection=None):
          return FakeCursor(self.docs)

    class FakeUsersCollection:
      def __init__(self, docs):
          self.docs = {str(doc["_id"]): dict(doc) for doc in docs}

      async def find_one(self, query, projection=None):
          return dict(self.docs.get(str(query.get("_id")))) if str(query.get("_id")) in self.docs else None

    releases = [
        {
            "id": "release-1",
            "user_id": owner_id,
            "title": "String Owner Release",
            "primary_artists": ["Artist One"],
            "label_name": "Label One",
            "created_at": "2026-04-20T10:00:00+00:00",
        },
        {
            "id": "release-2",
            "user_id": server.ObjectId(second_owner_id),
            "title": "ObjectId Owner Release",
            "primary_artists": ["Artist Two"],
            "label_name": "Label Two",
            "created_at": "2026-04-21T10:00:00+00:00",
        },
    ]
    fake_db = SimpleNamespace(
        releases=FakeReleasesCollection(releases),
        users=FakeUsersCollection([
            {"_id": server.ObjectId(owner_id), "email": "owner1@example.com", "name": "Owner One", "label_name": "Label One", "artist_name": "Artist One", "role": "owner", "plan": "artist"},
            {"_id": server.ObjectId(second_owner_id), "email": "owner2@example.com", "name": "Owner Two", "label_name": "Label Two", "artist_name": "Artist Two", "role": "owner", "plan": "label"},
        ]),
    )

    async def fake_user(_request):
        return {"_id": "admin-user", "role": "owner", "plan": "artist", "team_id": None}

    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "get_current_user", fake_user)

    sections = asyncio.run(server.get_admin_release_library(SimpleNamespace()))

    assert sections
    flattened = [release for section in sections for group in section["groups"] for release in group["releases"]]
    assert {release["id"] for release in flattened} == {"release-1", "release-2"}
    assert all(release.get("owner") for release in flattened)


def test_admin_release_library_serializes_nested_object_ids(monkeypatch):
    class FakeCursor:
        def __init__(self, items):
            self.items = items

        def sort(self, *_args, **_kwargs):
            return self

        async def to_list(self, _limit):
            return list(self.items)

    class FakeReleasesCollection:
        def __init__(self, docs):
            self.docs = [dict(doc) for doc in docs]

        def find(self, query, projection=None):
            return FakeCursor(self.docs)

    release_id = "release-json-safe"
    nested_object_id = server.ObjectId()
    owner_team_id = server.ObjectId()

    class FakeUsersCollection:
        async def find_one(self, query, projection=None):
            return {
                "_id": "user-1",
                "email": "owner@example.com",
                "name": "Owner",
                "role": "artist",
                "team_id": owner_team_id,
            }

    fake_db = SimpleNamespace(
        releases=FakeReleasesCollection([
            {
                "id": release_id,
                "user_id": "user-1",
                "title": "JSON Safe Release",
                "primary_artists": ["Artist One"],
                "label_name": "Label One",
                "created_at": "2026-04-20T10:00:00+00:00",
                "tracks": [
                    {
                        "id": "track-1",
                        "title": "Track One",
                        "source_id": nested_object_id,
                        "credits": [{"name": "Writer", "person_id": nested_object_id}],
                    }
                ],
                "metadata": {"owner_ref": nested_object_id},
            }
        ]),
        users=FakeUsersCollection(),
    )

    async def fake_user(_request):
        return {"_id": "admin-user", "role": "owner", "plan": "artist", "team_id": None}

    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "get_current_user", fake_user)

    sections = asyncio.run(server.get_admin_release_library(SimpleNamespace()))

    flattened = [release for section in sections for group in section["groups"] for release in group["releases"]]
    assert len(flattened) == 1
    release = flattened[0]
    assert release["tracks"][0]["source_id"] == str(nested_object_id)
    assert release["tracks"][0]["credits"][0]["person_id"] == str(nested_object_id)
    assert release["metadata"]["owner_ref"] == str(nested_object_id)
    assert release["owner"]["team_id"] == str(owner_team_id)


def test_active_paid_subscription_best_effort_times_out_quickly(monkeypatch):
    async def slow_subscription(_user):
        await asyncio.sleep(0.05)
        return {"plan": "label"}

    monkeypatch.setattr(server, "get_active_paid_subscription", slow_subscription)

    result = asyncio.run(server.get_active_paid_subscription_best_effort({"_id": "user-1"}, timeout_seconds=0.01))

    assert result is None

def test_enterprise_qc_access_is_separate_from_label_team_access():
    assert server.has_enterprise_portal_access({"role": "label_owner"}) is False
    assert server.has_enterprise_portal_access({"role": "label_manager"}) is False
    assert server.has_enterprise_portal_access({"role": "label_owner", "team_id": "team-1"}) is False
    assert server.has_enterprise_portal_access({"role": "label_manager", "team_id": "team-1"}) is False
    assert server.has_enterprise_portal_access({"role": "artist", "team_id": "team-1"}) is False
    assert server.has_enterprise_portal_access({"role": "viewer", "team_id": "team-1"}) is False
    assert server.has_enterprise_portal_access({"role": "label_owner", "enterprise_access_enabled": True}) is True
    assert server.has_team_access({"role": "label_owner"}) is True
    assert server.has_team_access({"role": "label_manager"}) is True
    assert server.has_branding_access({"role": "artist", "team_id": "team-1", "plan": "artist"}) is True
    assert server.has_free_artist_site_access({"role": "artist", "team_id": "team-1", "plan": "artist"}) is True
    assert server.has_enterprise_portal_access({"plan": "enterprise"}) is True
    assert server.has_enterprise_portal_access({"plan": "enterprise", "active_paid_plan": "manager"}) is True
    assert server.has_artist_site_access({"plan": "artist"}) is True
    assert server.get_user_entitlement_plan({"role": "artist", "team_id": "team-1", "plan": "artist"}) == "label"
    assert server.get_plan_compliance_rules(server.get_user_entitlement_plan({"role": "artist", "team_id": "team-1", "plan": "artist"}))["royalty_split"] == 100
    assert server.normalize_ticket_priority("normal", "general", {"role": "artist", "team_id": "team-1", "plan": "artist"}) == "high"


def test_can_access_release_handles_object_id_owner_records():
    owner_id = server.ObjectId("0123456789abcdef01234567")
    user = {"_id": str(owner_id), "role": "artist"}
    release = {"user_id": owner_id, "team_id": None}

    assert server.can_access_release(user, release) is True


def test_enterprise_releases_default_to_priority_queue():
    assert server.get_release_queue_priority_for_user({"plan": "trb_core"}) == "normal"
    assert server.get_release_queue_priority_for_user({"plan": "trb_grow"}) == "high"
    assert server.get_release_queue_priority_for_user({"plan": "trb_select"}) == "high"
    assert server.get_release_queue_priority_for_user({"plan": "musician_pro"}) == "high"
    assert server.get_release_queue_priority_for_user({"plan": "api_portal"}) == "high"
    assert server.get_release_queue_priority_for_user({"plan": "enterprise"}) == "high"
    assert server.get_release_queue_priority_for_user({"plan": "label"}) == "high"
    assert server.get_release_queue_priority_for_user({"role": "label_owner", "team_id": "team-1"}) == "high"
    assert server.get_release_queue_priority_for_user({"plan": "musician"}) == "normal"


def test_partner_plan_uses_all_store_distribution():
    plan_rules = server.get_plan_compliance_rules("partner")

    assert plan_rules["distribution_target"] == "all_stores"
    assert server.normalize_delivery_store_selection(plan_rules, "all_stores", []) == {
        "delivery_store_mode": "all_stores",
        "selected_delivery_stores": [],
        "limited_distribution_stores": [],
    }
    assert server.normalize_delivery_store_selection(plan_rules, "limited", server.LIMITED_DISTRIBUTION_STORES) == {
        "delivery_store_mode": "all_stores",
        "selected_delivery_stores": [],
        "limited_distribution_stores": [],
    }


def test_free_artist_plan_is_locked_to_social_first_distribution():
    plan_rules = server.get_plan_compliance_rules("artist")

    assert server.LIMITED_DISTRIBUTION_STORES == ["tiktok", "instagram", "facebook", "youtube"]
    assert server.normalize_delivery_store_selection(plan_rules, "all_stores", ["spotify", "apple_music"]) == {
        "delivery_store_mode": "limited",
        "selected_delivery_stores": ["tiktok", "instagram", "facebook", "youtube"],
        "limited_distribution_stores": ["tiktok", "instagram", "facebook", "youtube"],
    }


def test_delivery_store_catalog_matches_provider_list():
    expected_labels = [
        line.strip()
        for line in server.DELIVERY_STORE_CATALOG_PATH.read_text(encoding="utf-8").splitlines()
        if line.strip() and line.strip().casefold() not in server.DELIVERY_STORE_ADDITIONAL_SERVICE_NAMES
    ]

    assert [item["label"] for item in server.DELIVERY_STORE_CATALOG] == expected_labels
    assert len(server.DELIVERY_STORE_CATALOG) == 459
    assert {
        "Claro Musica",
        "Claro Música",
        "Friday Music (Omusic)",
        "iTunes Ringtone",
    }.isdisjoint(item["label"] for item in server.DELIVERY_STORE_CATALOG)
    assert sum(1 for item in server.DELIVERY_STORE_CATALOG if item["popular"]) == 25
    assert server.DELIVERY_STORE_CATALOG[0]["id"] == "spotify"
    assert server.DELIVERY_STORE_CATALOG[2]["id"] == "youtube"
    assert "youtube_ugc" in server.SUPPORTED_DELIVERY_STORE_IDS
    assert any(item["label"] == "Zvooq" for item in server.DELIVERY_STORE_CATALOG)


def test_giveaway_status_counts_paid_claims_and_pending_checkout_separately():
    status = server.build_giveaway_status([
        {"id": "txn-1", "session_id": "sess-1", "plan": "musician", "payment_status": "paid"},
        {"id": "txn-2", "session_id": "sess-2", "plan": "musician", "payment_status": "pending"},
        {"id": "txn-3", "session_id": "sess-3", "plan": "musician_pro", "subscription_status": "active"},
        {"id": "txn-4", "session_id": "sess-4", "plan": "label", "status": "open"},
        {"id": "txn-5", "session_id": "sess-5", "plan": "api_portal", "payment_status": "paid"},
    ])

    assert status["code"] == "GIVEAWAY"
    assert status["total"] == 7
    assert status["claimed"] == 2
    assert status["remaining"] == 5
    assert status["pending"] == 2
    assert status["plans"]["musician"] == {"limit": 5, "claimed": 1, "remaining": 4, "pending": 1}
    assert status["plans"]["musician_pro"] == {"limit": 1, "claimed": 1, "remaining": 0, "pending": 0}
    assert status["plans"]["label"] == {"limit": 1, "claimed": 0, "remaining": 1, "pending": 1}

def test_build_cors_allow_origins_includes_portal_defaults(monkeypatch):
    monkeypatch.setattr(server, "FRONTEND_URL", "https://therecordbase.com")
    monkeypatch.setenv("CORS_ORIGINS", "")

    origins = server.build_cors_allow_origins()

    assert "https://therecordbase.com" in origins
    assert "https://www.therecordbase.com" in origins
    assert "https://portal.therecordbase.com" in origins
    assert "https://admin.therecordbase.com" in origins
    assert "" not in origins


def test_build_cors_allow_origins_normalizes_and_deduplicates(monkeypatch):
    monkeypatch.setattr(server, "FRONTEND_URL", "https://portal.therecordbase.com/")
    monkeypatch.setenv(
        "CORS_ORIGINS",
        " https://portal.therecordbase.com/ , https://admin.therecordbase.com/ , https://custom.therecordbase.com , , https://custom.therecordbase.com ",
    )

    origins = server.build_cors_allow_origins()

    assert origins.count("https://portal.therecordbase.com") == 1
    assert origins.count("https://admin.therecordbase.com") == 1
    assert origins.count("https://custom.therecordbase.com") == 1
    assert all(origin == origin.rstrip("/") for origin in origins)
    assert "" not in origins


def test_custom_portal_origins_require_an_exact_active_label_site(monkeypatch):
    class FakeLabelSitesCollection:
        def __init__(self):
            self.calls = []

        async def find_one(self, query, projection):
            self.calls.append((query, projection))
            if query == {"custom_portal_domain": "artists.mennengarecords.com", "active": {"$ne": False}}:
                return {"_id": "site-1"}
            return None

    label_sites = FakeLabelSitesCollection()
    monkeypatch.setattr(server, "db", SimpleNamespace(label_sites=label_sites))
    monkeypatch.setenv("CORS_ORIGINS", "")

    assert asyncio.run(server.is_allowed_request_origin("https://artists.mennengarecords.com")) is True
    assert asyncio.run(server.is_allowed_request_origin("https://artists.mennengarecords.com/")) is True
    assert asyncio.run(server.is_allowed_request_origin("https://portal.unconfigured-label.com")) is False
    assert asyncio.run(server.is_allowed_request_origin("https://inactive.mennengarecords.com")) is False
    assert asyncio.run(server.is_allowed_request_origin("http://artists.mennengarecords.com")) is False
    assert asyncio.run(server.is_allowed_request_origin("https://artists.mennengarecords.com:444")) is False

    assert [query["custom_portal_domain"] for query, _ in label_sites.calls] == [
        "artists.mennengarecords.com",
        "artists.mennengarecords.com",
        "portal.unconfigured-label.com",
        "inactive.mennengarecords.com",
    ]
    assert all(query["active"] == {"$ne": False} for query, _ in label_sites.calls)
    assert all(projection == {"_id": 1} for _, projection in label_sites.calls)


def test_configured_cors_origin_does_not_require_a_label_site_lookup(monkeypatch):
    find_one = AsyncMock()
    monkeypatch.setattr(server, "db", SimpleNamespace(label_sites=SimpleNamespace(find_one=find_one)))
    monkeypatch.setenv("CORS_ORIGINS", "https://configured.example")

    assert asyncio.run(server.is_allowed_request_origin("https://configured.example")) is True
    find_one.assert_not_awaited()


def test_label_site_cors_middleware_reflects_only_authorized_origins():
    authorized_origin = "https://artists.mennengarecords.com"

    async def exercise(origin):
        async def app(scope, receive, send):
            raise AssertionError("CORS preflight should not reach the application")

        async def authorize(candidate):
            return candidate == authorized_origin

        middleware = server.LabelSiteCORSMiddleware(
            app,
            allow_origins=["https://therecordbase.com"],
            allow_credentials=True,
            allow_methods=["*"],
            allow_headers=["*"],
            origin_authorizer=authorize,
        )
        messages = []

        async def receive():
            return {"type": "http.request", "body": b"", "more_body": False}

        async def send(message):
            messages.append(message)

        await middleware(
            {
                "type": "http",
                "method": "OPTIONS",
                "path": "/api/auth/me",
                "headers": [
                    (b"origin", origin.encode("ascii")),
                    (b"access-control-request-method", b"GET"),
                ],
            },
            receive,
            send,
        )
        response_start = next(message for message in messages if message["type"] == "http.response.start")
        headers = {
            key.decode("latin-1"): value.decode("latin-1")
            for key, value in response_start["headers"]
        }
        return response_start["status"], headers

    allowed_status, allowed_headers = asyncio.run(exercise(authorized_origin))
    denied_status, denied_headers = asyncio.run(exercise("https://unknown.example"))

    assert allowed_status == 200
    assert allowed_headers["access-control-allow-origin"] == authorized_origin
    assert allowed_headers["access-control-allow-credentials"] == "true"
    assert denied_status == 400
    assert "access-control-allow-origin" not in denied_headers


def test_startup_does_not_wait_on_chromaprint_backfill(monkeypatch):
    class FakeCollection:
        async def create_index(self, *args, **kwargs):
            return None

        async def update_many(self, *args, **kwargs):
            return SimpleNamespace(modified_count=0)

    fake_db = SimpleNamespace(
        users=FakeCollection(),
        login_attempts=FakeCollection(),
        releases=FakeCollection(),
        help_articles=FakeCollection(),
        news_posts=FakeCollection(),
        site_settings=FakeCollection(),
        career_applications=FakeCollection(),
    )
    calls = {"reconcile": 0, "tasks": []}

    async def fake_seed_admin():
        return None

    async def fake_seed_help_articles():
        return None

    async def fake_reconcile_approved_catalogs():
        calls["reconcile"] += 1
        raise AssertionError("startup should not await Chromaprint reconciliation")

    def fake_create_task(coro):
        calls["tasks"].append(coro.cr_code.co_name)
        coro.close()
        return SimpleNamespace(done=lambda: True, cancel=lambda: None)

    async def fake_noop():
        return None

    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "ensure_upload_dirs", lambda: None)
    monkeypatch.setattr(server, "seed_admin", fake_seed_admin)
    monkeypatch.setattr(server, "seed_help_articles", fake_seed_help_articles)
    monkeypatch.setattr(server, "seed_company_policies", fake_noop)
    monkeypatch.setattr(server, "_reconcile_approved_catalogs", fake_reconcile_approved_catalogs)
    monkeypatch.setattr(server.b2b_api, "startup_b2b", fake_noop)
    monkeypatch.setattr(server, "schedule_pending_admin_queue_acrcloud_backfill", fake_noop)
    monkeypatch.setattr(server, "ensure_social_default_blocked_keywords", fake_noop)
    monkeypatch.setattr(server, "acquire_background_worker_lock", lambda: True)
    monkeypatch.setattr(server, "CHROMAPRINT_ENABLE_AUTO_RECONCILIATION", True)
    monkeypatch.setattr(server, "_catalog_reconciliation_task", None)
    monkeypatch.setattr(server, "_acrcloud_queue_task", None)
    monkeypatch.setattr(server, "_admin_queue_rescan_task", None)
    monkeypatch.setattr(server, "_billing_trial_reminder_task", None)
    monkeypatch.setattr(server, "_first_release_award_scan_task", None)
    monkeypatch.setattr(server.asyncio, "create_task", fake_create_task)

    asyncio.run(server.startup())

    assert calls["reconcile"] == 0
    assert "_catalog_reconciliation_loop" in calls["tasks"]


def test_public_status_overview_sanitizes_and_summarizes_services():
    announcement = server.serialize_announcement_banner(None)
    overview = server.build_public_status_overview(
        maintenance_mode=False,
        version="dev",
        help_articles_count=4,
        announcement=announcement,
    )

    assert overview["headline"] == "All monitored systems are operational"
    assert "Support Center" in overview["working"]
    assert any(
        component["key"] == "secure-storage" and component["status"] == "not_monitored"
        for component in overview["components"]
    )
    assert "compliance" in " ".join(overview["watchouts"]).lower() or overview["watchouts"]
    assert overview["tone"] == "success"


def test_public_site_status_route_includes_overview_data(monkeypatch):
    class FakeHelpArticles:
        async def count_documents(self, query):
            assert query == {"published": True}
            return 2

    class FakeSiteSettings:
        async def find_one(self, query, projection):
            assert projection == {"_id": 0}
            if query == {"key": "public_status_components"}:
                return None
            assert query == {"key": "global_announcement"}
            return {
                "enabled": True,
                "title": "Scheduled maintenance",
                "message": "A short maintenance window is in progress.",
            }

    async def fake_live_status_components(**_kwargs):
        return [{
            "key": "api-database",
            "label": "API & Database",
            "status": "operational",
            "description": "Live check passed.",
            "latency_ms": 12,
            "checked_at": "2026-07-24T12:00:00+00:00",
        }]

    monkeypatch.setattr(server, "db", SimpleNamespace(help_articles=FakeHelpArticles(), site_settings=FakeSiteSettings()))
    monkeypatch.setattr(server, "get_live_status_components", fake_live_status_components)

    result = asyncio.run(server.get_public_site_status())

    assert isinstance(result["maintenance_mode"], bool)
    assert result["help_articles_count"] == 2
    assert result["announcement"]["enabled"] is True
    assert "overview" in result
    assert result["overview"]["components"]


def test_status_component_config_adds_adm_and_overrides_live_metadata():
    live = [{
        "key": "api-database",
        "label": "API & Database",
        "status": "operational",
        "description": "Live check passed.",
        "latency_ms": 12,
        "checked_at": "2026-07-24T12:00:00+00:00",
    }]
    configured = [{
        "key": "api-database",
        "label": "Core API",
        "status": "degraded",
        "description": "Admin override.",
    }]

    merged = server.merge_status_component_configs(live, configured + server.DEFAULT_STATUS_COMPONENTS)

    assert merged[0]["label"] == "Core API"
    assert merged[0]["status"] == "degraded"
    assert merged[0]["manual_override"] is True
    assert any(component["key"] == "apple-digital-masters" for component in merged)


def test_status_component_config_normalizes_unknown_status():
    normalized = server.normalize_status_component_config({
        "key": "  My New Service! ",
        "label": " My New Service ",
        "status": "unknown",
        "description": " Details ",
    })

    assert normalized == {
        "key": "my-new-service",
        "label": "My New Service",
        "status": "not_monitored",
        "description": "Details",
    }


def test_totp_generation_matches_standard_six_digit_vector():
    secret = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ"
    moment = datetime.fromtimestamp(59, tz=timezone.utc)

    assert server.get_totp_code(secret, moment) == "287082"
    assert server.verify_totp_code(secret, "287082", moment) is True
    assert server.verify_totp_code(secret, "000000", moment) is False


def test_mfa_recovery_code_can_only_be_consumed_once(monkeypatch):
    recovery_code = "ABCD-EF12"
    stored_hash = server.hash_password(recovery_code)
    user = {
        "_id": "507f1f77bcf86cd799439011",
        "mfa_recovery_code_hashes": [stored_hash],
    }
    users = SimpleNamespace(
        update_one=AsyncMock(side_effect=[
            SimpleNamespace(modified_count=1),
            SimpleNamespace(modified_count=0),
        ]),
    )
    monkeypatch.setattr(server, "db", SimpleNamespace(users=users))

    assert asyncio.run(server.verify_user_mfa_code(user, recovery_code)) is True
    assert asyncio.run(server.verify_user_mfa_code(user, recovery_code)) is False
    assert users.update_one.await_args_list[0].args[0] == {
        "_id": server.ObjectId(user["_id"]),
        "mfa_recovery_code_hashes": stored_hash,
    }


def test_public_status_overview_marks_outage_as_warning():
    overview = server.build_public_status_overview(
        maintenance_mode=False,
        version="dev",
        help_articles_count=0,
        announcement=server.serialize_announcement_banner(None),
        components=[{
            "key": "secure-storage",
            "label": "Secure Storage",
            "status": "outage",
            "description": "Probe failed.",
        }],
    )

    assert overview["tone"] == "warning"
    assert overview["headline"] == "Some services need attention"


def test_email_status_recognizes_send_only_resend_key(monkeypatch):
    class RestrictedKeyResponse:
        status_code = 401
        ok = False

        @staticmethod
        def json():
            return {"name": "restricted_api_key", "message": "This API key is restricted"}

    monkeypatch.setenv("RESEND_API_KEY", "re_send_only_test")
    monkeypatch.setattr(server.requests, "get", lambda *args, **kwargs: RestrictedKeyResponse())

    result = asyncio.run(server._probe_email_status())

    assert result["status"] == "operational"
    assert "send-only" in result["description"]


def test_status_monitor_defaults_to_hourly_or_slower():
    assert server.STATUS_PROBE_CACHE_SECONDS >= 3600
    assert server.STATUS_MONITOR_INTERVAL_SECONDS >= 3600


def test_run_audio_qc_check_handles_peak_count_order(monkeypatch):
    monkeypatch.setattr(server, "resolve_media_binary", lambda *args, **kwargs: "/usr/bin/ffmpeg")

    async def fake_run_ffprobe_json(audio_path):
        return {
            "passed": True,
            "payload": {
                "streams": [
                    {
                        "codec_type": "audio",
                        "duration": "180.0",
                        "sample_rate": "44100",
                        "channels": 2,
                        "bit_rate": "320000",
                    }
                ],
                "format": {"duration": "180.0", "bit_rate": "320000"},
            },
        }

    async def fake_run_media_command(*args, **kwargs):
        if "-af" in args and "astats=metadata=1:reset=0" in args:
            return {
                "returncode": 0,
                "stderr": (
                    "Overall\n"
                    "RMS level dB: -10.0\n"
                    "Peak level dB: -0.2\n"
                    "Peak count: 3\n"
                ),
            }

        if "-af" in args and "volumedetect" in args:
            return {
                "returncode": 0,
                "stderr": "mean_volume: -12.0 dB\nmax_volume: -0.1 dB\n",
            }

        return {"returncode": 0, "stderr": ""}

    monkeypatch.setattr(server, "run_ffprobe_json", fake_run_ffprobe_json)
    monkeypatch.setattr(server, "run_media_command", fake_run_media_command)

    result = asyncio.run(
        server.run_audio_qc_check(
            {"id": "release-1"},
            {"audio_path": "/tmp/audio.wav", "track_number": 1, "title": "Track 1"},
        )
    )

    assert result["passed"] is True
    assert result["metrics"]["peak_count"] == 3


def test_run_audio_qc_check_allows_short_outro_silence(monkeypatch):
    monkeypatch.setattr(server, "resolve_media_binary", lambda *args, **kwargs: "/usr/bin/ffmpeg")

    async def fake_run_ffprobe_json(audio_path):
        return {
            "passed": True,
            "payload": {
                "streams": [
                    {
                        "codec_type": "audio",
                        "duration": "180.0",
                        "sample_rate": "44100",
                        "channels": 2,
                        "bit_rate": "320000",
                    }
                ],
                "format": {"duration": "180.0", "bit_rate": "320000"},
            },
        }

    async def fake_run_media_command(*args, **kwargs):
        if "-af" in args and "silencedetect=noise=-45dB:d=1.5" in args:
            return {
                "returncode": 0,
                "stderr": (
                    "silence_start: 177.1\n"
                    "silence_end: 180.0 | silence_duration: 2.9\n"
                ),
            }

        if "-af" in args and "astats=metadata=1:reset=0" in args:
            return {
                "returncode": 0,
                "stderr": "Overall\nRMS level dB: -10.0\nPeak level dB: -3.0\nPeak count: 0\n",
            }

        if "-af" in args and "volumedetect" in args:
            return {
                "returncode": 0,
                "stderr": "mean_volume: -12.0 dB\nmax_volume: -3.0 dB\n",
            }

        if "-sseof" in args:
            return {
                "returncode": 0,
                "stderr": "mean_volume: -12.0 dB\nmax_volume: -3.0 dB\n",
            }

        return {"returncode": 0, "stderr": ""}

    monkeypatch.setattr(server, "run_ffprobe_json", fake_run_ffprobe_json)
    monkeypatch.setattr(server, "run_media_command", fake_run_media_command)

    result = asyncio.run(
        server.run_audio_qc_check(
            {"id": "release-1"},
            {"audio_path": "/tmp/audio.wav", "track_number": 1, "title": "Track 1"},
        )
    )

    assert result["passed"] is True
    assert all("outro silence" not in item.lower() for item in result["findings"])


def test_run_chromaprint_check_marks_missing_fpcalc_unavailable(monkeypatch):
    async def fake_preflight(_audio_path):
        return {"passed": True, "available": True, "reason": "Audio preflight passed."}

    monkeypatch.setattr(server, "run_audio_preflight_check", fake_preflight)
    monkeypatch.setattr(server, "resolve_media_binary", lambda *args, **kwargs: None)
    result = asyncio.run(server.run_chromaprint_check("/tmp/audio.wav"))

    assert result["passed"] is None
    assert result["available"] is False
    assert "fpcalc" in result["reason"].lower()
    assert "install" in result["support_action"].lower()


class FakeCursor:
    def __init__(self, items):
        self.items = list(items)
        self._index = 0

    def sort(self, field, direction):
        reverse = direction == -1
        self.items = sorted(self.items, key=lambda item: item.get(field) or "", reverse=reverse)
        return self

    def __aiter__(self):
        self._index = 0
        return self

    async def __anext__(self):
        if self._index >= len(self.items):
            raise StopAsyncIteration
        item = self.items[self._index]
        self._index += 1
        return item

    async def to_list(self, _limit):
        return list(self.items)


class FakeCollection:
    def __init__(self, docs):
        self.docs = [dict(doc) for doc in docs]

    def _matches(self, query, doc):
        for key, value in query.items():
            if key == "$and":
                if not all(self._matches(clause, doc) for clause in value):
                    return False
                continue
            if key == "$or":
                if not any(self._matches(clause, doc) for clause in value):
                    return False
                continue

            doc_value = doc.get(key)
            if isinstance(value, dict):
                if "$exists" in value:
                    if bool(value["$exists"]) != (key in doc):
                        return False
                    continue
                if "$in" in value:
                    if not any(str(doc_value) == str(candidate) for candidate in value["$in"]):
                        return False
                    continue
                if "$ne" in value:
                    if str(doc_value) == str(value["$ne"]):
                        return False
                    continue
                if "$lt" in value:
                    if doc_value is None or not (str(doc_value) < str(value["$lt"])):
                        return False
                    continue

            if str(doc_value) != str(value):
                return False
        return True

    def find(self, query, projection=None):
        return FakeCursor(doc for doc in self.docs if self._matches(query, doc))

    def _project(self, doc, projection=None):
        if not projection:
            return dict(doc)
        if all(not enabled for enabled in projection.values()):
            return {key: value for key, value in doc.items() if projection.get(key, 1)}
        return {key: value for key, value in doc.items() if projection.get(key)}

    async def find_one(self, query, projection=None):
        for doc in self.docs:
            if self._matches(query, doc):
                return self._project(doc, projection)
        return None


def test_bank_summary_scopes_label_manager_to_team_earnings(monkeypatch):
    manager = {"_id": "manager-1", "role": "label_manager", "team_id": "team-1", "wallet_balance": 0, "bank_balance": 0, "compliance_status": "VERIFIED"}
    owner = {"_id": "team-1", "role": "label_owner", "name": "Owner", "email": "owner@example.com", "label_name": "Label One", "wallet_balance": 125, "bank_balance": 125}
    artist = {"_id": "artist-1", "role": "artist", "team_id": "team-1", "name": "Artist One", "email": "artist@example.com", "wallet_balance": 75, "bank_balance": 75, "artist_name": "Artist One"}

    transactions = [
        {"id": "tx-owner", "user_id": "team-1", "release_id": "release-1", "amount": 125.0, "source": "Royalty", "type": "Credit", "status": "completed", "description": "Owner credit", "created_at": "2026-04-20T10:00:00+00:00"},
        {"id": "tx-artist", "user_id": "artist-1", "release_id": "release-1", "amount": 75.0, "source": "Royalty", "type": "Credit", "status": "completed", "description": "Artist credit", "created_at": "2026-04-21T10:00:00+00:00"},
    ]

    releases = [{"id": "release-1", "title": "Team Release", "primary_artists": ["Artist One"]}]

    fake_db = SimpleNamespace(
        users=FakeCollection([manager, owner, artist]),
        transactions=FakeCollection([]),
        transaction_history=FakeCollection(transactions),
        withdrawals=FakeCollection([
            {"id": "wd-1", "user_id": "artist-1", "amount": 15.0, "status": "pending", "created_at": "2026-04-22T10:00:00+00:00"},
        ]),
        royalty_splits=FakeCollection([
            {"id": "split-1", "owner_id": "team-1", "release_id": "release-1", "share_percent": 50},
        ]),
        releases=FakeCollection(releases),
    )

    async def fake_current_user(_request):
        return dict(manager)

    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "get_current_user", fake_current_user)

    response = asyncio.run(server.get_bank_summary(SimpleNamespace()))

    assert response["scope_type"] == "label_team"
    assert response["bank_balance"] == 200.0
    assert response["wallet_balance"] == 200.0
    assert response["minimum_payout_amount"] == 7.0
    assert response["pending_withdrawals"] == 15.0
    assert response["net_income"] == 200.0
    assert [item["total_earnings"] for item in response["release_breakdown"]] == [200.0]
    assert response["release_breakdown"][0]["release_title"] == "Team Release • Artist One"


@pytest.mark.parametrize("amount", [-10, 0, 6.99, float("inf"), float("nan")])
def test_payout_amount_rejects_values_below_seven_dollars(amount):
    with pytest.raises(server.HTTPException) as exc_info:
        server.normalize_payout_amount(amount)

    assert exc_info.value.status_code == 400
    assert exc_info.value.detail == "The minimum payout amount is $7.00"


@pytest.mark.parametrize("amount, expected", [(7, 7.0), (7.001, 7.0), (12.345, 12.35)])
def test_payout_amount_accepts_and_rounds_values_at_or_above_seven_dollars(amount, expected):
    assert server.normalize_payout_amount(amount) == expected


def test_bank_monthly_statement_csv_includes_all_team_earnings_and_transaction_sources(monkeypatch):
    manager = {"_id": "manager-1", "role": "label_manager", "team_id": "team-1", "wallet_balance": 0, "bank_balance": 0, "compliance_status": "VERIFIED"}
    owner = {"_id": "team-1", "role": "label_owner", "name": "Owner", "email": "owner@example.com", "label_name": "Label One", "wallet_balance": 125, "bank_balance": 125}
    artist = {"_id": "artist-1", "role": "artist", "team_id": "team-1", "name": "Artist One", "email": "artist@example.com", "wallet_balance": 75, "bank_balance": 75, "artist_name": "Artist One"}

    fake_db = SimpleNamespace(
        transactions=FakeCollection([
            {"id": "tx-owner", "user_id": "team-1", "amount": 125.0, "type": "Credit", "status": "completed", "created_at": "2026-04-20T10:00:00+00:00"},
        ]),
        transaction_history=FakeCollection([
            {"id": "tx-artist", "user_id": "artist-1", "amount": 75.0, "type": "Credit", "status": "completed", "created_at": "2026-04-21T10:00:00+00:00"},
            {"id": "tx-old", "user_id": "artist-1", "amount": 999.0, "type": "Credit", "status": "completed", "created_at": "2026-03-21T10:00:00+00:00"},
        ]),
        withdrawals=FakeCollection([
            {"id": "wd-1", "user_id": "artist-1", "amount": 15.0, "status": "pending", "created_at": "2026-04-22T10:00:00+00:00"},
        ]),
        users=FakeCollection([manager, owner, artist]),
    )

    async def fake_current_user(_request):
        return dict(manager)

    async def fake_label_scope_users(_user):
        return [dict(owner), dict(artist)]

    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "get_current_user", fake_current_user)
    monkeypatch.setattr(server, "get_label_bank_scope_users", fake_label_scope_users)

    response = asyncio.run(server.download_bank_monthly_statement_csv(SimpleNamespace(), period="2026-04"))
    rows = list(csv.DictReader(response.body.decode("utf-8").splitlines()))

    assert response.headers["content-disposition"] == 'attachment; filename="bank-statement-2026-04.csv"'
    assert len(rows) == 2
    assert {row["user_name"] for row in rows} == {"Owner", "Artist One"}
    assert next(row for row in rows if row["user_name"] == "Owner")["credits"] == "125.00"
    artist_row = next(row for row in rows if row["user_name"] == "Artist One")
    assert artist_row["credits"] == "75.00"
    assert artist_row["pending_withdrawals"] == "15.00"
    assert artist_row["transaction_count"] == "1"


def test_artist_team_seat_only_receives_personal_bank_data(monkeypatch):
    artist = {
        "_id": "artist-seat-1",
        "role": "artist",
        "team_id": "team-1",
        "name": "Artist Seat",
        "email": "artist@example.com",
        "wallet_balance": 25,
        "bank_balance": 25,
    }
    owner = {
        "_id": "team-1",
        "role": "label_owner",
        "name": "Label Owner",
        "email": "owner@example.com",
        "wallet_balance": 125,
        "bank_balance": 125,
    }
    transactions = [
        {"id": "tx-artist", "user_id": "artist-seat-1", "release_id": "release-artist", "amount": 25.0, "type": "Credit", "status": "completed", "created_at": "2026-04-21T10:00:00+00:00"},
        {"id": "tx-owner", "user_id": "team-1", "release_id": "release-owner", "amount": 125.0, "type": "Credit", "status": "completed", "created_at": "2026-04-20T10:00:00+00:00"},
    ]
    fake_db = SimpleNamespace(
        users=FakeCollection([artist, owner]),
        transactions=FakeCollection([]),
        transaction_history=FakeCollection(transactions),
        withdrawals=FakeCollection([
            {"id": "wd-artist", "user_id": "artist-seat-1", "amount": 5.0, "status": "pending", "payment_details": "artist-handle", "created_at": "2026-04-22T10:00:00+00:00"},
            {"id": "wd-owner", "user_id": "team-1", "amount": 50.0, "status": "pending", "payment_details": "owner-private-account", "created_at": "2026-04-22T11:00:00+00:00"},
        ]),
        royalty_splits=FakeCollection([]),
        releases=FakeCollection([
            {"id": "release-artist", "title": "Artist Release", "primary_artists": ["Artist Seat"]},
            {"id": "release-owner", "title": "Owner Release", "primary_artists": ["Label Owner"]},
        ]),
    )

    async def fake_current_user(_request):
        return dict(artist)

    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "get_current_user", fake_current_user)

    summary = asyncio.run(server.get_bank_summary(SimpleNamespace()))
    statement = asyncio.run(server.download_bank_monthly_statement_csv(SimpleNamespace(), period="2026-04"))
    statement_rows = list(csv.DictReader(statement.body.decode("utf-8").splitlines()))

    assert summary["scope_type"] == "personal"
    assert {item["id"] for item in summary["transaction_history"]} == {"tx-artist"}
    assert {item["id"] for item in summary["withdrawals"]} == {"wd-artist"}
    assert "owner-private-account" not in str(summary)
    assert [row["user_name"] for row in statement_rows] == ["Artist Seat"]
    assert statement_rows[0]["credits"] == "25.00"


def test_merge_collaborator_splits_preserves_accepted_status_until_share_changes():
    existing = [{
        "email": "collab@example.com",
        "share_percent": 25,
        "status": "accepted",
        "accepted_at": "2026-04-01T00:00:00+00:00",
        "responded_at": "2026-04-01T00:00:00+00:00",
    }]

    unchanged = server.merge_collaborator_splits(
        [{"email": "collab@example.com", "share_percent": 25}],
        existing,
        invited_by_user_id="owner-1",
    )
    assert unchanged[0]["status"] == "accepted"
    assert unchanged[0]["accepted_at"] == "2026-04-01T00:00:00+00:00"

    changed = server.merge_collaborator_splits(
        [{"email": "collab@example.com", "share_percent": 30}],
        existing,
        invited_by_user_id="owner-1",
    )
    assert changed[0]["status"] == "pending"
    assert changed[0]["accepted_at"] is None
    assert changed[0]["responded_at"] is None


def test_royalty_import_only_pays_accepted_collaborator_splits(monkeypatch):
    class UpdateableCollection(FakeCollection):
        async def update_one(self, query, update):
            for doc in self.docs:
                if self._matches(query, doc):
                    if "$set" in update:
                        doc.update(update["$set"])
                    if "$inc" in update:
                        for key, value in update["$inc"].items():
                            doc[key] = float(doc.get(key, 0) or 0) + float(value)
                    return SimpleNamespace(matched_count=1, modified_count=1)
            return SimpleNamespace(matched_count=0, modified_count=0)

    class FakeUploadFile:
        filename = "royalties.csv"

        async def read(self):
            return "\n".join([
                "period,description,isrc,upc,net amount",
                "2026-04,Spotify Royalties,USABC2400001,123456789012,100.00",
            ]).encode("utf-8")

    release = {
        "id": "release-1",
        "user_id": "owner-1",
        "title": "Split Song",
        "primary_artists": ["Artist One"],
        "release_date": "2026-04-10",
        "upc": "123456789012",
        "isrc": "USABC2400001",
        "tracks": [{"title": "Split Song", "isrc": "USABC2400001"}],
        "streams": 0,
        "revenue": 0.0,
        "collaborator_splits": [
            {"email": "accepted@example.com", "share_percent": 25, "status": "accepted"},
            {"email": "pending@example.com", "share_percent": 25, "status": "pending"},
        ],
    }
    owner = {"_id": "owner-1", "email": "owner@example.com", "plan": "musician", "wallet_balance": 0.0, "bank_balance": 0.0}
    accepted_user = {"_id": "accepted-1", "email": "accepted@example.com", "wallet_balance": 0.0, "bank_balance": 0.0}
    pending_user = {"_id": "pending-1", "email": "pending@example.com", "wallet_balance": 0.0, "bank_balance": 0.0}

    fake_db = SimpleNamespace(
        releases=UpdateableCollection([release]),
        users=UpdateableCollection([owner, accepted_user, pending_user]),
    )
    recorded_transactions = []

    async def fake_create_transaction_entry(**kwargs):
        recorded_transactions.append(kwargs)
        return kwargs

    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "create_transaction_entry", fake_create_transaction_entry)

    asyncio.run(server.process_royalty_report_file(FakeUploadFile()))

    owner_doc = next(doc for doc in fake_db.users.docs if doc["_id"] == "owner-1")
    accepted_doc = next(doc for doc in fake_db.users.docs if doc["_id"] == "accepted-1")
    pending_doc = next(doc for doc in fake_db.users.docs if doc["_id"] == "pending-1")

    assert owner_doc["wallet_balance"] == 75.0
    assert accepted_doc["wallet_balance"] == 25.0
    assert pending_doc["wallet_balance"] == 0.0
    assert {str(entry.get("user_id")) for entry in recorded_transactions} == {"owner-1", "accepted-1"}
    assert {entry.get("extra", {}).get("split_role") for entry in recorded_transactions} == {"owner", "collaborator"}
    assert len(recorded_transactions) == 2


def test_grant_trial_offer_marks_user_and_sends_email(monkeypatch):
    class UpdateableCollection(FakeCollection):
        async def update_one(self, query, update):
            for doc in self.docs:
                if all(str(doc.get(key)) == str(value) for key, value in query.items()):
                    doc.update(update.get("$set", {}))
                    return SimpleNamespace(matched_count=1, modified_count=1)
            return SimpleNamespace(matched_count=0, modified_count=0)

    user = {"_id": "user-1", "name": "Trial User", "email": "trial@example.com", "plan": "artist"}
    fake_db = SimpleNamespace(
        users=UpdateableCollection([user]),
        payment_transactions=FakeCollection([]),
    )
    captured = {}

    async def fake_send_notification_email(to_email, subject, html):
        captured["to_email"] = to_email
        captured["subject"] = subject
        captured["html"] = html
        return {"sent": True}

    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "send_notification_email", fake_send_notification_email)
    monkeypatch.setattr(server, "FRONTEND_URL", "https://therecordbase.com")

    result = asyncio.run(server.grant_trial_offer_for_user(user, {"_id": "admin-1"}, plan="label", days=7))

    stored = fake_db.users.docs[0]
    assert result["trial_offer_status"] == "preselected"
    assert stored["trial_offer_status"] == "preselected"
    assert stored["trial_offer_plan"] == "label"
    assert stored["trial_offer_expires_at"]
    assert captured["to_email"] == "trial@example.com"
    assert "free Label trial" in captured["subject"]
    assert "Billing Center" in captured["html"]


def test_trial_activation_email_sends_once_for_transaction(monkeypatch):
    class UpdateableCollection(FakeCollection):
        def _matches(self, query, doc):
            for key, value in query.items():
                if key == "$or":
                    if not any(self._matches(clause, doc) for clause in value):
                        return False
                    continue
                doc_value = doc.get(key)
                if isinstance(value, dict):
                    if "$exists" in value:
                        exists = key in doc
                        if bool(value["$exists"]) != exists:
                            return False
                    if "$in" in value:
                        if not any(str(doc_value) == str(candidate) for candidate in value["$in"]):
                            return False
                    continue
                if str(doc_value) != str(value):
                    return False
            return True

        async def find_one_and_update(self, query, update, return_document=None):
            for doc in self.docs:
                if self._matches(query, doc):
                    doc.update(update.get("$set", {}))
                    return dict(doc)
            return None

        async def update_one(self, query, update):
            for doc in self.docs:
                if self._matches(query, doc):
                    doc.update(update.get("$set", {}))
                    return SimpleNamespace(matched_count=1, modified_count=1)
            return SimpleNamespace(matched_count=0, modified_count=0)

    transaction = {
        "id": "txn-trial-1",
        "user_id": "user-1",
        "user_email": "trial@example.com",
        "plan": "label",
        "trial_offer_plan": "label",
        "trial_offer_applied": True,
        "subscription_id": "sub_trial_1",
    }
    user = {
        "_id": "user-1",
        "name": "Trial User",
        "email": "trial@example.com",
        "subscription_current_period_end": "2026-05-10T00:00:00+00:00",
    }
    fake_db = SimpleNamespace(
        payment_transactions=UpdateableCollection([transaction]),
        users=UpdateableCollection([user]),
    )
    captured = []

    async def fake_send_notification_email(to_email, subject, html):
        captured.append({"to_email": to_email, "subject": subject, "html": html})
        return {"sent": True}

    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "send_notification_email", fake_send_notification_email)
    monkeypatch.setattr(server, "FRONTEND_URL", "https://therecordbase.com")

    first = asyncio.run(server.send_trial_activation_email_for_transaction(transaction))
    second = asyncio.run(server.send_trial_activation_email_for_transaction(transaction))

    assert first == {"sent": True}
    assert second is None
    assert len(captured) == 1
    assert "free label trial is active" in captured[0]["subject"].lower()
    assert "open billing center" in captured[0]["html"].lower()
    assert fake_db.payment_transactions.docs[0]["trial_activation_email_status"] == "sent"


def test_trial_reminder_email_sends_once_for_due_subscription(monkeypatch):
    class UpdateableCollection(FakeCollection):
        def _matches(self, query, doc):
            for key, value in query.items():
                if key == "$or":
                    if not any(self._matches(clause, doc) for clause in value):
                        return False
                    continue
                doc_value = doc.get(key)
                if isinstance(value, dict):
                    if "$exists" in value:
                        exists = key in doc
                        if bool(value["$exists"]) != exists:
                            return False
                    if "$in" in value:
                        if not any(str(doc_value) == str(candidate) for candidate in value["$in"]):
                            return False
                    continue
                if str(doc_value) != str(value):
                    return False
            return True

        async def find_one_and_update(self, query, update, return_document=None):
            for doc in self.docs:
                if self._matches(query, doc):
                    doc.update(update.get("$set", {}))
                    return dict(doc)
            return None

        async def update_one(self, query, update):
            for doc in self.docs:
                if self._matches(query, doc):
                    doc.update(update.get("$set", {}))
                    return SimpleNamespace(matched_count=1, modified_count=1)
            return SimpleNamespace(matched_count=0, modified_count=0)

    user = {
        "_id": "user-1",
        "name": "Trial User",
        "email": "trial@example.com",
        "plan": "label",
        "active_paid_plan": "label",
        "subscription_status": "trialing",
        "subscription_current_period_end": "2026-05-02T00:00:00+00:00",
    }
    fake_db = SimpleNamespace(users=UpdateableCollection([user]), payment_transactions=FakeCollection([]))
    captured = []

    async def fake_send_notification_email(to_email, subject, html):
        captured.append({"to_email": to_email, "subject": subject, "html": html})
        return {"sent": True}

    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "send_notification_email", fake_send_notification_email)
    monkeypatch.setattr(server, "FRONTEND_URL", "https://therecordbase.com")

    first = asyncio.run(server.send_trial_reminder_email_for_user(user, days_left=2))
    second = asyncio.run(server.send_trial_reminder_email_for_user(user, days_left=2))

    assert first == {"sent": True}
    assert second is None
    assert len(captured) == 1
    assert "ends in 2 days" in captured[0]["subject"].lower()
    assert "review billing" in captured[0]["html"].lower()
    assert fake_db.users.docs[0]["trial_reminder_email_status"] == "sent"


def test_create_checkout_applies_trial_offer_to_subscription_session(monkeypatch):
    class InsertCollection:
        def __init__(self):
            self.docs = []

        async def insert_one(self, doc):
            self.docs.append(dict(doc))
            return SimpleNamespace(inserted_id=doc.get("id"))

    class FakeSession:
        def __init__(self, url="https://stripe.test/session", session_id="cs_trial"):
            self.url = url
            self.id = session_id

    captured = {}

    async def fake_current_user(_request):
        return {
            "_id": "user-1",
            "email": "trial@example.com",
            "plan": "artist",
            "trial_offer_status": "preselected",
            "trial_offer_plan": "label",
            "trial_offer_expires_at": (datetime.now(timezone.utc) + timedelta(days=7)).isoformat(),
        }

    async def fake_get_active_paid_subscription(_user):
        return None

    def fake_get_paid_plan_config(plan):
        return {"price_id": "price_label_trial", "display_name": "Label"}

    def fake_create_checkout_session(**kwargs):
        captured.update(kwargs)
        return FakeSession()

    monkeypatch.setattr(server, "get_current_user", fake_current_user)
    monkeypatch.setattr(server, "get_active_paid_subscription", fake_get_active_paid_subscription)
    monkeypatch.setattr(server, "get_paid_plan_config", fake_get_paid_plan_config)
    monkeypatch.setattr(server, "STRIPE_API_KEY", "test-key")
    monkeypatch.setattr(server.stripe.checkout.Session, "create", fake_create_checkout_session)
    monkeypatch.setattr(server, "db", SimpleNamespace(payment_transactions=InsertCollection(), affiliate_pages=SimpleNamespace(find_one=lambda *args, **kwargs: None)))

    class FakeRequest:
        async def json(self):
            return {"origin_url": "https://therecordbase.com", "plan": "label"}

    result = asyncio.run(server.create_checkout(FakeRequest()))

    assert result["session_id"] == "cs_trial"
    assert captured["subscription_data"]["trial_period_days"] == 7
    assert captured["metadata"]["trial_offer_applied"] == "true"
    assert captured["metadata"]["trial_offer_plan"] == "label"
    assert server.db.payment_transactions.docs[0]["trial_offer_applied"] is True


def test_paid_plan_checkout_status_activates_account_when_webhook_is_delayed(monkeypatch):
    class Collection:
        def __init__(self, docs):
            self.docs = [dict(doc) for doc in docs]

        async def find_one(self, query, *args, **kwargs):
            for doc in self.docs:
                if all(doc.get(key) == value for key, value in query.items()):
                    return dict(doc)
            return None

        async def update_one(self, query, update):
            for doc in self.docs:
                if all(doc.get(key) == value for key, value in query.items()):
                    doc.update(update.get("$set", {}))
                    return SimpleNamespace(matched_count=1, modified_count=1)
            return SimpleNamespace(matched_count=0, modified_count=0)

    class FakeSession:
        status = "complete"
        payment_status = "paid"
        amount_total = 1099
        currency = "usd"
        payment_intent = SimpleNamespace(id="pi_paid_plan")
        setup_intent = None
        subscription = SimpleNamespace(id="sub_paid_plan")

        def to_dict_recursive(self):
            return {
                "id": "cs_paid_plan",
                "status": self.status,
                "payment_status": self.payment_status,
                "mode": "subscription",
                "payment_intent": "pi_paid_plan",
                "subscription": "sub_paid_plan",
                "metadata": {},
            }

    async def fake_current_user(_request):
        return {"_id": "user-1"}

    def fake_retrieve(session_id, **_kwargs):
        assert session_id == "cs_paid_plan"
        return FakeSession()

    transactions = Collection([{
        "id": "txn-paid-plan",
        "session_id": "cs_paid_plan",
        "user_id": "user-1",
        "plan": "musician",
        "purpose": "plan_subscription",
        "payment_status": "pending",
        "subscription_status": "pending",
    }])
    users = Collection([{
        "_id": "user-1",
        "plan": "artist",
        "active_paid_plan": None,
        "has_paid_subscription": False,
    }])

    monkeypatch.setattr(server, "get_current_user", fake_current_user)
    monkeypatch.setattr(server, "STRIPE_API_KEY", "test-key")
    monkeypatch.setattr(server.stripe.checkout.Session, "retrieve", fake_retrieve)
    monkeypatch.setattr(server, "db", SimpleNamespace(payment_transactions=transactions, users=users))

    result = asyncio.run(server.check_payment_status("cs_paid_plan", SimpleNamespace()))

    assert result["payment_status"] == "paid"
    assert result["transaction_payment_status"] == "paid"
    assert result["billing_status"] == "active"
    assert transactions.docs[0]["subscription_id"] == "sub_paid_plan"
    assert users.docs[0]["plan"] == "musician"
    assert users.docs[0]["active_paid_plan"] == "musician"
    assert users.docs[0]["has_paid_subscription"] is True


def test_create_signup_card_check_checkout_uses_setup_mode(monkeypatch):
    class InsertCollection:
        def __init__(self):
            self.docs = []

        async def insert_one(self, doc):
            self.docs.append(dict(doc))
            return SimpleNamespace(inserted_id=doc.get("id"))

    class UsersCollection:
        def __init__(self):
            self.updated = []

        async def update_one(self, query, update):
            self.updated.append((query, update))
            return SimpleNamespace(matched_count=1, modified_count=1)

    class FakeSession:
        id = "cs_signup_check"
        url = "https://stripe.test/signup-check"

    captured = {}

    async def fake_current_user(_request):
        return {"_id": "user-1", "email": "new@example.com"}

    async def fake_ensure_stripe_customer(_user):
        return "cus_signup_check"

    def fake_create_checkout_session(**kwargs):
        captured.update(kwargs)
        return FakeSession()

    monkeypatch.setattr(server, "get_current_user", fake_current_user)
    monkeypatch.setattr(server, "ensure_stripe_customer_for_user", fake_ensure_stripe_customer)
    monkeypatch.setattr(server, "STRIPE_API_KEY", "test-key")
    monkeypatch.setattr(server.stripe.checkout.Session, "create", fake_create_checkout_session)
    monkeypatch.setattr(server, "db", SimpleNamespace(payment_transactions=InsertCollection(), users=UsersCollection()))

    class FakeRequest:
        async def json(self):
            return {"origin_url": "https://therecordbase.com", "next_path": "/onboarding/plan?ref=jaxon"}

    result = asyncio.run(server.create_signup_card_check_checkout(FakeRequest()))

    assert result["session_id"] == "cs_signup_check"
    assert captured["mode"] == "setup"
    assert captured["currency"] == "usd"
    assert captured["customer"] == "cus_signup_check"
    assert "line_items" not in captured
    assert captured["metadata"]["purpose"] == "signup_card_check"
    assert captured["setup_intent_data"]["metadata"]["purpose"] == "signup_card_check"
    assert "flow=signup_card_check" in captured["success_url"]
    assert server.db.payment_transactions.docs[0]["purpose"] == "signup_card_check"
    assert server.db.payment_transactions.docs[0]["amount"] == 0
    assert server.db.payment_transactions.docs[0]["signup_card_check_status"] == "pending"
    assert server.db.users.updated[0][1]["$set"]["signup_card_check_status"] == "pending"


def test_signup_card_check_verification_is_idempotent(monkeypatch):
    class PaymentTransactionsCollection:
        def __init__(self):
            self.updated = []
            self.lock_count = 0

        async def update_one(self, query, update):
            self.updated.append((query, update))
            return SimpleNamespace(matched_count=1, modified_count=1)

        async def find_one_and_update(self, query, update, return_document=None):
            self.lock_count += 1
            if self.lock_count > 1:
                return None
            self.updated.append((query, update))
            return {"id": "txn-card-check"}

    class UsersCollection:
        def __init__(self):
            self.updated = []

        async def update_one(self, query, update):
            self.updated.append((query, update))
            return SimpleNamespace(matched_count=1, modified_count=1)

    monkeypatch.setattr(server, "db", SimpleNamespace(payment_transactions=PaymentTransactionsCollection(), users=UsersCollection()))

    txn = {
        "id": "txn-card-check",
        "session_id": "cs_signup_check",
        "user_id": "user-1",
        "purpose": "signup_card_check",
        "setup_intent": "seti_signup_check",
        "payment_method": "pm_signup_check",
    }

    first = asyncio.run(server.apply_signup_card_check_checkout(txn, session_id="cs_signup_check", setup_intent_id="seti_signup_check", payment_method_id="pm_signup_check"))
    second = asyncio.run(server.apply_signup_card_check_checkout(txn, session_id="cs_signup_check", setup_intent_id="seti_signup_check", payment_method_id="pm_signup_check"))

    assert first["signup_card_check_status"] == "verified"
    assert second["id"] == "txn-card-check"
    assert server.db.users.updated[0][1]["$set"]["signup_card_check_status"] == "verified"
    assert server.db.users.updated[0][1]["$set"]["signup_card_check_payment_method_id"] == "pm_signup_check"
    assert any(update[1]["$set"].get("signup_card_check_status") == "verified" for update in server.db.payment_transactions.updated)


def test_create_checkout_supports_enterprise_plan(monkeypatch):
    class InsertCollection:
        def __init__(self):
            self.docs = []

        async def insert_one(self, doc):
            self.docs.append(dict(doc))
            return SimpleNamespace(inserted_id=doc.get("id"))

    class FakeSession:
        def __init__(self, url="https://stripe.test/session", session_id="cs_enterprise"):
            self.url = url
            self.id = session_id

    captured = {}

    async def fake_current_user(_request):
        return {
            "_id": "user-1",
            "email": "enterprise@example.com",
            "plan": "artist",
            "trial_offer_status": None,
            "trial_offer_plan": None,
            "trial_offer_expires_at": None,
        }

    async def fake_get_active_paid_subscription(_user):
        return None

    def fake_get_paid_plan_config(plan):
        assert plan == "enterprise"
        return {"price_id": "price_enterprise", "display_name": "Enterprise"}

    async def fake_get_approved_enterprise_application_for_user(user, application_id=None):
        assert user["email"] == "enterprise@example.com"
        assert application_id == "app-enterprise-1"
        return {
            "id": "app-enterprise-1",
            "plan_type": "enterprise",
            "status": "approved",
            "user_id": "user-1",
            "user_email": "enterprise@example.com",
            "seat_count": 12,
        }

    def fake_create_checkout_session(**kwargs):
        captured.update(kwargs)
        return FakeSession()

    monkeypatch.setattr(server, "get_current_user", fake_current_user)
    monkeypatch.setattr(server, "get_active_paid_subscription", fake_get_active_paid_subscription)
    monkeypatch.setattr(server, "get_paid_plan_config", fake_get_paid_plan_config)
    monkeypatch.setattr(server, "get_approved_enterprise_application_for_user", fake_get_approved_enterprise_application_for_user)
    monkeypatch.setattr(server, "STRIPE_API_KEY", "test-key")
    monkeypatch.setattr(server.stripe.checkout.Session, "create", fake_create_checkout_session)
    monkeypatch.setattr(server, "db", SimpleNamespace(payment_transactions=InsertCollection(), affiliate_pages=SimpleNamespace(find_one=lambda *args, **kwargs: None)))

    class FakeRequest:
        async def json(self):
            return {"origin_url": "https://therecordbase.com", "plan": "enterprise", "application_id": "app-enterprise-1"}

    result = asyncio.run(server.create_checkout(FakeRequest()))

    assert result["session_id"] == "cs_enterprise"
    assert captured["line_items"][0]["price"] == "price_enterprise"
    assert captured["metadata"]["plan"] == "enterprise"
    assert captured["metadata"]["price_id"] == "price_enterprise"
    assert captured["metadata"]["enterprise_application_id"] == "app-enterprise-1"
    assert captured["metadata"]["enterprise_seat_count"] == "12"
    assert captured["metadata"]["enterprise_extra_seats"] == "2"
    assert len(captured["line_items"]) == 2
    assert captured["line_items"][1]["quantity"] == 2
    assert captured["line_items"][1]["price_data"]["unit_amount"] == 200
    assert "subscription_data" not in captured
    assert captured["allow_promotion_codes"] is True
    assert server.db.payment_transactions.docs[0]["plan"] == "enterprise"


def test_create_checkout_rejects_legacy_growth_plan(monkeypatch):
    class InsertCollection:
        def __init__(self):
            self.docs = []

        async def insert_one(self, doc):
            self.docs.append(dict(doc))
            return SimpleNamespace(inserted_id=doc.get("id"))

    class FakeSession:
        def __init__(self, url="https://stripe.test/session", session_id="cs_growth"):
            self.url = url
            self.id = session_id

    captured = {}

    async def fake_current_user(_request):
        return {
            "_id": "user-1",
            "email": "growth@example.com",
            "plan": "artist",
            "trial_offer_status": None,
            "trial_offer_plan": None,
            "trial_offer_expires_at": None,
        }

    async def fake_get_active_paid_subscription(_user):
        return None

    def fake_get_paid_plan_config(plan):
        assert plan == "growth"
        return {"price_id": "price_growth", "display_name": "Growth"}

    def fake_create_checkout_session(**kwargs):
        captured.update(kwargs)
        return FakeSession()

    monkeypatch.setattr(server, "get_current_user", fake_current_user)
    monkeypatch.setattr(server, "get_active_paid_subscription", fake_get_active_paid_subscription)
    monkeypatch.setattr(server, "get_paid_plan_config", fake_get_paid_plan_config)
    monkeypatch.setattr(server, "STRIPE_API_KEY", "test-key")
    monkeypatch.setattr(server.stripe.checkout.Session, "create", fake_create_checkout_session)
    monkeypatch.setattr(server, "db", SimpleNamespace(payment_transactions=InsertCollection(), affiliate_pages=SimpleNamespace(find_one=lambda *args, **kwargs: None)))

    class FakeRequest:
        async def json(self):
            return {"origin_url": "https://therecordbase.com", "plan": "growth"}

    with pytest.raises(server.HTTPException) as exc_info:
        asyncio.run(server.create_checkout(FakeRequest()))

    assert exc_info.value.status_code == 400
    assert exc_info.value.detail == "This plan is no longer available for new checkout"
    assert captured == {}
    assert server.db.payment_transactions.docs == []


def test_create_artist_site_checkout_uses_one_time_payment(monkeypatch):
    class InsertCollection:
        def __init__(self):
            self.docs = []

        async def insert_one(self, doc):
            self.docs.append(dict(doc))
            return SimpleNamespace(inserted_id=doc.get("id"))

    class UpdateCollection:
        def __init__(self):
            self.docs = []

        async def find_one(self, query, projection=None):
            return None

        async def update_one(self, query, update, upsert=False):
            self.docs.append((query, update, upsert))
            return SimpleNamespace(matched_count=1, modified_count=1)

    class FakeSession:
        def __init__(self, url="https://stripe.test/session", session_id="cs_artist_site"):
            self.url = url
            self.id = session_id

    captured = {}

    async def fake_current_user(_request):
        return {
            "_id": "user-artist-1",
            "email": "artist@example.com",
            "plan": "artist",
            "role": "artist",
            "artist_name": "Artist Name",
        }

    async def fake_load_artist_site_for_user(user):
        assert user["email"] == "artist@example.com"
        return {
            "id": "site-artist-1",
            "slug": "artistname",
            "artist_name": "Artist Name",
            "payment_status": "unpaid",
        }

    def fake_create_checkout_session(**kwargs):
        captured.update(kwargs)
        return FakeSession()

    monkeypatch.setattr(server, "get_current_user", fake_current_user)
    monkeypatch.setattr(server, "load_artist_site_for_user", fake_load_artist_site_for_user)
    monkeypatch.setattr(server, "STRIPE_API_KEY", "test-key")
    monkeypatch.setattr(server.stripe.checkout.Session, "create", fake_create_checkout_session)
    monkeypatch.setattr(server, "db", SimpleNamespace(payment_transactions=InsertCollection(), artist_sites=UpdateCollection()))

    class FakeRequest:
        async def json(self):
            return {"origin_url": "https://therecordbase.com", "site_slug": "artistname"}

    result = asyncio.run(server.create_artist_site_checkout(FakeRequest()))

    assert result["session_id"] == "cs_artist_site"
    assert captured["mode"] == "payment"
    assert captured["line_items"][0]["price_data"]["unit_amount"] == 100
    assert captured["metadata"]["purpose"] == "artist_site_purchase"
    assert captured["metadata"]["artist_site_slug"] == "artistname"
    assert server.db.payment_transactions.docs[0]["purpose"] == "artist_site_purchase"


def test_artist_site_editor_requires_payment(monkeypatch):
    async def fake_current_user(_request):
        return {
            "_id": "user-artist-1",
            "email": "artist@example.com",
            "plan": "artist",
            "role": "artist",
            "artist_name": "Artist Name",
        }

    async def fake_load_artist_site_for_user(user):
        assert user["email"] == "artist@example.com"
        return {
            "id": "site-artist-1",
            "slug": "artistname",
            "artist_name": "Artist Name",
            "payment_status": "unpaid",
        }

    monkeypatch.setattr(server, "get_current_user", fake_current_user)
    monkeypatch.setattr(server, "load_artist_site_for_user", fake_load_artist_site_for_user)

    class FakeRequest:
        pass

    with pytest.raises(server.HTTPException) as exc:
        asyncio.run(server.get_my_artist_site(FakeRequest()))

    assert exc.value.status_code == 402


def test_create_priority_release_checkout_uses_one_time_payment(monkeypatch):
    class InsertCollection:
        def __init__(self):
            self.docs = []

        async def insert_one(self, doc):
            self.docs.append(dict(doc))
            return SimpleNamespace(inserted_id=doc.get("id"))

    class UpdateCollection:
        def __init__(self):
            self.docs = []

        async def find_one(self, query, projection=None):
            return {
                "id": "release-priority-1",
                "title": "Priority Release",
                "distribution_mode": "video",
                "primary_artists": ["Artist One"],
                "admin_priority": "normal",
                "priority_release_payment_status": "unpaid",
                "user_id": "user-1",
            }

        async def update_one(self, query, update, upsert=False):
            self.docs.append((query, update, upsert))
            return SimpleNamespace(matched_count=1, modified_count=1)

    class FakeSession:
        def __init__(self, url="https://stripe.test/session", session_id="cs_priority"):
            self.url = url
            self.id = session_id

    captured = {}

    async def fake_current_user(_request):
        return {
            "_id": "user-1",
            "email": "artist@example.com",
            "plan": "artist",
            "role": "artist",
            "artist_name": "Artist Name",
        }

    def fake_create_checkout_session(**kwargs):
        captured.update(kwargs)
        return FakeSession()

    monkeypatch.setattr(server, "get_current_user", fake_current_user)
    monkeypatch.setattr(server, "STRIPE_API_KEY", "test-key")
    monkeypatch.setattr(server.stripe.checkout.Session, "create", fake_create_checkout_session)
    monkeypatch.setattr(server, "db", SimpleNamespace(payment_transactions=InsertCollection(), releases=UpdateCollection()))

    class FakeRequest:
        async def json(self):
            return {"origin_url": "https://therecordbase.com", "release_id": "release-priority-1"}

    result = asyncio.run(server.create_priority_release_checkout(FakeRequest()))

    assert result["session_id"] == "cs_priority"
    assert result["distribution_mode"] == "video"
    assert captured["mode"] == "payment"
    assert captured["line_items"][0]["price_data"]["unit_amount"] == 100
    assert captured["metadata"]["purpose"] == "priority_release"
    assert captured["metadata"]["release_id"] == "release-priority-1"
    assert server.db.payment_transactions.docs[0]["purpose"] == "priority_release"
    assert server.db.releases.docs[0][1]["$set"]["priority_release_payment_status"] == "pending"


def test_create_release_addons_checkout_uses_hardwired_cover_price(monkeypatch):
    class InsertCollection:
        def __init__(self):
            self.docs = []

        async def insert_one(self, doc):
            self.docs.append(dict(doc))
            return SimpleNamespace(inserted_id=doc.get("id"))

    class ReleasesCollection:
        def __init__(self):
            self.updates = []

        async def find_one(self, query, projection=None):
            return {
                "id": "cover-checkout-release",
                "user_id": "user-1",
                "title": "Hardwired Cover",
                "distribution_mode": "music",
                "primary_artists": ["Cover Artist"],
                "is_cover_song": True,
                "cover_song_license_payment_status": "unpaid",
            }

        async def update_one(self, query, update, upsert=False):
            self.updates.append((query, update, upsert))
            return SimpleNamespace(matched_count=1, modified_count=1)

    class FakeSession:
        id = "cs_cover_hardwired"
        url = "https://stripe.test/cover-hardwired"

    captured = {}

    async def fake_current_user(_request):
        return {"_id": "user-1", "email": "artist@example.com", "role": "artist", "plan": "artist"}

    def fake_create_checkout_session(**kwargs):
        captured.update(kwargs)
        return FakeSession()

    payments = InsertCollection()
    releases = ReleasesCollection()
    monkeypatch.setattr(server, "get_current_user", fake_current_user)
    monkeypatch.setattr(server, "can_access_release", lambda *_args, **_kwargs: True)
    monkeypatch.setattr(server, "STRIPE_API_KEY", "test-key")
    monkeypatch.setattr(server.stripe.checkout.Session, "create", fake_create_checkout_session)
    monkeypatch.setattr(server, "db", SimpleNamespace(payment_transactions=payments, releases=releases))

    class FakeRequest:
        async def json(self):
            return {
                "origin_url": "https://therecordbase.com",
                "release_id": "cover-checkout-release",
                "cover_song_license": True,
            }

    result = asyncio.run(server.create_release_addons_checkout(FakeRequest()))

    assert result["session_id"] == "cs_cover_hardwired"
    assert captured["line_items"] == [{
        "price": "price_1Tubs1FsKFZProJ1PVEoDQZF",
        "quantity": 1,
    }]
    assert captured["metadata"]["cover_song_license_product_id"] == "prod_UuQjoMigG5oBuv"
    assert captured["metadata"]["cover_song_license_price_id"] == "price_1Tubs1FsKFZProJ1PVEoDQZF"
    assert payments.docs[0]["amount"] == 18.99
    assert payments.docs[0]["cover_song_license_amount_cents"] == 1899
    assert payments.docs[0]["cover_song_license_product_id"] == "prod_UuQjoMigG5oBuv"
    assert payments.docs[0]["cover_song_license_price_id"] == "price_1Tubs1FsKFZProJ1PVEoDQZF"
    release_update = releases.updates[0][1]["$set"]
    assert release_update["cover_song_license_product_id"] == "prod_UuQjoMigG5oBuv"
    assert release_update["cover_song_license_price_id"] == "price_1Tubs1FsKFZProJ1PVEoDQZF"


def test_priority_release_alert_email_uses_admin_inbox(monkeypatch):
    class PaymentTransactionsCollection:
        def __init__(self):
            self.updated = []

        async def find_one_and_update(self, query, update, return_document=None):
            assert query["purpose"] == {"$in": ["priority_release", "release_addons"]}
            return {
                "id": "tx-priority-1",
                "release_id": "release-priority-1",
                "user_email": "artist@example.com",
                "amount_total": 1999,
                "currency": "usd",
                "purpose": "release_addons",
                "selected_addons": ["priority_release", "cover_song_license"],
                "priority_release_selected": True,
                "priority_release_amount_cents": 100,
                "cover_song_license_selected": True,
                "cover_song_license_amount_cents": 1899,
                "session_id": "cs_priority",
            }

        async def update_one(self, query, update):
            self.updated.append((query, update))
            return SimpleNamespace(matched_count=1, modified_count=1)

    class ReleasesCollection:
        async def find_one(self, query, projection=None):
            return {
                "id": "release-priority-1",
                "title": "Priority Release",
                "distribution_mode": "music",
                "primary_artists": ["Artist One"],
            }

    sent = {}

    async def fake_send_notification_email(to_email, subject, html):
        sent["to_email"] = to_email
        sent["subject"] = subject
        sent["html"] = html
        return {"sent": True}

    monkeypatch.setattr(server, "send_notification_email", fake_send_notification_email)
    monkeypatch.setattr(server, "db", SimpleNamespace(payment_transactions=PaymentTransactionsCollection(), releases=ReleasesCollection()))

    result = asyncio.run(server.send_priority_release_alert_email_for_transaction({
        "id": "tx-priority-1",
        "release_id": "release-priority-1",
        "user_email": "artist@example.com",
    }))

    assert result == {"sent": True}
    assert sent["to_email"] == "jaxon@therecordbase.com"
    assert "Priority release paid" in sent["subject"]
    assert "Priority Release" in sent["html"]
    assert "$1.00 USD" in sent["html"]


def test_enterprise_approval_sends_checkout_email(monkeypatch):
    class AppCollection:
        def __init__(self):
            self.updated = []
            self.docs = [{"id": "app-enterprise-1", "plan_type": "enterprise", "intake_type": "application", "status": "pending", "user_id": "user-1", "user_email": "enterprise@example.com"}]

        async def find_one(self, query):
            for doc in self.docs:
                if all(doc.get(k) == v for k, v in query.items() if k != "_id"):
                    return doc
            return None

        async def update_one(self, query, update):
            self.updated.append((query, update))
            for doc in self.docs:
                if doc["id"] == query["id"]:
                    doc.update(update.get("$set", {}))
                    return SimpleNamespace(matched_count=1, modified_count=1)
            return SimpleNamespace(matched_count=0, modified_count=0)

    class UserCollection:
        def __init__(self):
            self.updated = []

        async def update_one(self, query, update):
            self.updated.append((query, update))
            return SimpleNamespace(matched_count=1, modified_count=1)

    sent = {}

    async def fake_get_current_user(_request):
        return {"_id": "admin-1", "role": "admin"}

    async def fake_send_notification_email(*, to_email, subject, html):
        sent["to_email"] = to_email
        sent["subject"] = subject
        sent["html"] = html
        return {"ok": True}

    monkeypatch.setattr(server, "get_current_user", fake_get_current_user)
    monkeypatch.setattr(server, "send_notification_email", fake_send_notification_email)
    monkeypatch.setattr(server, "FRONTEND_URL", "https://therecordbase.com")
    monkeypatch.setattr(server, "db", SimpleNamespace(partner_applications=AppCollection(), users=UserCollection()))

    result = asyncio.run(server.approve_partner("app-enterprise-1", None))

    assert result["email_sent"] is True
    assert sent["subject"] == "Enterprise application approved - The Record Base"
    assert "Proceed to Stripe" in sent["html"]
    assert server.db.partner_applications.docs[0]["status"] == "approved_pending_payment"


def test_enterprise_demo_approval_sends_scheduling_email(monkeypatch):
    class AppCollection:
        def __init__(self):
            self.updated = []
            self.docs = [{
                "id": "app-enterprise-demo-1",
                "plan_type": "enterprise",
                "intake_type": "demo",
                "status": "pending",
                "user_email": "demo@example.com",
                "user_name": "Mennenga Records",
                "contact_name": "Jake Mennenga",
            }]

        async def find_one(self, query):
            for doc in self.docs:
                if all(doc.get(k) == v for k, v in query.items() if k != "_id"):
                    return doc
            return None

        async def update_one(self, query, update):
            self.updated.append((query, update))
            for doc in self.docs:
                if doc["id"] == query["id"]:
                    doc.update(update.get("$set", {}))
                    return SimpleNamespace(matched_count=1, modified_count=1)
            return SimpleNamespace(matched_count=0, modified_count=0)

    class UserCollection:
        async def update_one(self, query, update):
            return SimpleNamespace(matched_count=1, modified_count=1)

    sent = {}

    async def fake_get_current_user(_request):
        return {"_id": "admin-1", "role": "admin"}

    async def fake_send_notification_email(*, to_email, subject, html):
        sent["to_email"] = to_email
        sent["subject"] = subject
        sent["html"] = html
        return {"ok": True}

    monkeypatch.setattr(server, "get_current_user", fake_get_current_user)
    monkeypatch.setattr(server, "send_notification_email", fake_send_notification_email)
    monkeypatch.setattr(server, "db", SimpleNamespace(partner_applications=AppCollection(), users=UserCollection()))

    result = asyncio.run(server.approve_partner("app-enterprise-demo-1", None))

    assert result["email_sent"] is True
    assert sent["subject"] == "Enterprise demo request received - The Record Base"
    assert "Proceed to Stripe" not in sent["html"]
    assert "schedule" in sent["html"].lower()
    assert server.db.partner_applications.docs[0]["status"] == "approved"


def test_active_trialing_subscription_grants_access(monkeypatch):
    user = {
        "_id": "user-1",
        "plan": "artist",
        "active_paid_plan": "manager",
        "subscription_status": "trialing",
        "subscription_current_period_end": (datetime.now(timezone.utc) + timedelta(days=7)).isoformat(),
        "subscription_id": "sub_trialing",
        "subscription_session_id": "cs_trialing",
    }

    result = asyncio.run(server.get_active_paid_subscription(user))

    assert result is not None
    assert result["plan"] == "manager"
    assert result["subscription_status"] == "trialing"


def test_canceling_subscription_keeps_perks_until_period_end(monkeypatch):
    future_end = datetime.now(timezone.utc) + timedelta(days=7)
    user = {
        "_id": "user-1", "plan": "label", "active_paid_plan": "label",
        "has_paid_subscription": True, "subscription_status": "canceling",
        "subscription_cancel_at_period_end": True,
        "subscription_current_period_end": future_end.isoformat(),
        "subscription_id": "sub_canceling", "subscription_session_id": "cs_canceling",
    }

    active = asyncio.run(server.get_active_paid_subscription(user))
    monkeypatch.setattr(server, "get_active_paid_subscription_best_effort", AsyncMock(return_value=active))
    auth_user = asyncio.run(server.serialize_auth_user(user))

    assert active["plan"] == "label"
    assert server.get_user_artist_roster_plan(user) == "label"
    assert auth_user["subscription_cancel_at_period_end"] is True
    assert auth_user["subscription_current_period_end"] == future_end.isoformat()

    user["subscription_current_period_end"] = (datetime.now(timezone.utc) - timedelta(days=1)).isoformat()
    assert asyncio.run(server.get_active_paid_subscription(user)) is None


def test_stripe_subscription_period_end_uses_cancel_at_or_item_date():
    end = datetime.now(timezone.utc) + timedelta(days=30)
    timestamp = int(end.timestamp())
    assert server.get_stripe_subscription_period_end({"cancel_at": timestamp}) == datetime.fromtimestamp(timestamp, timezone.utc)
    assert server.get_stripe_subscription_period_end({"items": {"data": [{"current_period_end": timestamp}]}}) == datetime.fromtimestamp(timestamp, timezone.utc)


def test_scheduled_cancellation_without_stripe_date_preserves_stored_end(monkeypatch):
    user_update = AsyncMock()
    txn_update = AsyncMock()
    monkeypatch.setattr(server, "db", SimpleNamespace(
        users=SimpleNamespace(update_one=user_update),
        payment_transactions=SimpleNamespace(update_one=txn_update),
    ))

    asyncio.run(server.update_billing_state_from_stripe_status(
        user_id="user-1", txn={"subscription_id": "sub_1"},
        event_type="customer.subscription.updated", stripe_status="active",
        cancel_at_period_end=True, current_period_end=None,
    ))

    assert user_update.await_args.args[1]["$set"]["subscription_status"] == "canceling"
    assert "subscription_current_period_end" not in user_update.await_args.args[1]["$set"]
    assert "subscription_current_period_end" not in txn_update.await_args.args[1]["$set"]


def test_support_ticket_timeline_tracks_create_and_reply(monkeypatch):
    class UpdateableCollection(FakeCollection):
        async def insert_one(self, doc):
            self.docs.append(dict(doc))
            return SimpleNamespace(inserted_id=doc.get("id"))

        async def update_one(self, query, update):
            for doc in self.docs:
                if self._matches(query, doc):
                    doc.update(update.get("$set", {}))
                    return SimpleNamespace(matched_count=1, modified_count=1)
            return SimpleNamespace(matched_count=0, modified_count=0)

    user = {"_id": "user-1", "role": "artist", "email": "support@example.com", "name": "Support User"}
    fake_db = SimpleNamespace(
        tickets=UpdateableCollection([]),
        ticket_messages=UpdateableCollection([]),
    )

    async def fake_current_user(_request):
        return dict(user)

    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "get_current_user", fake_current_user)
    monkeypatch.setattr(server, "get_next_ticket_number", AsyncMock(return_value=100))

    create_payload = server.TicketCreate(subject="Need help", message="I need a hand", category="general")
    created = asyncio.run(server.create_ticket(create_payload, SimpleNamespace()))

    assert created["id"]
    stored_ticket = fake_db.tickets.docs[0]
    assert stored_ticket["status"] == "waiting_on_staff"
    assert stored_ticket["status_history"][0]["type"] == "created"

    reply_payload = server.TicketReplyCreate(message="Any update?")
    replied = asyncio.run(server.reply_to_ticket(created["id"], reply_payload, SimpleNamespace()))

    assert replied["status_history"][-1]["type"] == "reply"
    assert replied["status_history"][-1]["status"] == "waiting_on_staff"
    assert replied["message_count"] == 2


def test_gpt_support_escalation_creates_ticket_and_emails_jaxon(monkeypatch):
    class InsertableCollection(FakeCollection):
        async def insert_one(self, doc):
            self.docs.append(dict(doc))
            return SimpleNamespace(inserted_id=doc.get("id"))

    fake_db = SimpleNamespace(
        tickets=InsertableCollection([]),
        ticket_messages=InsertableCollection([]),
    )
    sent = []

    async def fake_next_ticket_number():
        return 412

    async def fake_send_email(to_email, subject, html, reply_to_email=None):
        sent.append({"to_email": to_email, "subject": subject, "html": html, "reply_to_email": reply_to_email})
        return {"sent": True}

    monkeypatch.setenv("TRB_GPT_ACTION_API_KEY", "test-gpt-key")
    monkeypatch.delenv("TRB_GPT_ESCALATION_EMAIL", raising=False)
    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "get_next_ticket_number", fake_next_ticket_number)
    monkeypatch.setattr(server, "send_notification_email", fake_send_email)

    payload = server.GptSupportEscalationCreate(
        name="Escalating Artist",
        email="artist@example.com",
        category="store_rejection",
        subject="Release rejected on launch day",
        summary="The destination rejected my approved release.",
        release_title="Launch Day",
        upc="123456789012",
        store_name="Example Store",
        urgency="release_blocking",
        consent_to_email=True,
    )
    result = asyncio.run(server.create_gpt_support_escalation(payload, x_trb_gpt_key="test-gpt-key"))

    assert result["ticket_label"] == "#412"
    assert result["email_sent"] is True
    assert result["staff_email_sent"] is True
    assert result["customer_email_sent"] is True
    assert result["ticket_lookup_token"]
    assert len(sent) == 2
    staff_message, customer_message = sent
    assert staff_message["to_email"] == "jaxon@jaxonwestmusic.com"
    assert staff_message["reply_to_email"] == "artist@example.com"
    assert 'href="mailto:artist@example.com"' in staff_message["html"]
    assert "artist@example.com" in staff_message["html"]
    assert customer_message["to_email"] == "artist@example.com"
    assert customer_message["reply_to_email"] == "jaxon@jaxonwestmusic.com"
    assert "#412" in customer_message["subject"]
    assert "Your support request was received" in customer_message["html"]
    assert result["ticket_lookup_token"] in customer_message["html"]
    assert result["ticket_lookup_token"] not in staff_message["html"]
    assert "Keep this token private" in customer_message["html"]
    assert fake_db.tickets.docs[0]["source"] == "trb_desk_ai"
    assert fake_db.tickets.docs[0]["user_id"] is None
    assert fake_db.tickets.docs[0]["user_email"] == "artist@example.com"
    assert fake_db.tickets.docs[0]["customer_confirmed_escalation"] is True
    assert fake_db.tickets.docs[0]["gpt_lookup_token_hash"] != result["ticket_lookup_token"]
    assert fake_db.ticket_messages.docs[0]["ticket_id"] == fake_db.tickets.docs[0]["id"]


def test_gpt_support_escalation_http_route_accepts_guest_without_trb_session(monkeypatch):
    class InsertableCollection(FakeCollection):
        async def insert_one(self, doc):
            self.docs.append(dict(doc))
            return SimpleNamespace(inserted_id=doc.get("id"))

    fake_db = SimpleNamespace(
        tickets=InsertableCollection([]),
        ticket_messages=InsertableCollection([]),
    )

    async def fake_next_ticket_number():
        return 413

    async def fake_send_email(_to_email, _subject, _html, reply_to_email=None):
        return {"sent": True, "reply_to_email": reply_to_email}

    monkeypatch.setenv("TRB_GPT_ACTION_API_KEY", "test-gpt-key")
    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "get_next_ticket_number", fake_next_ticket_number)
    monkeypatch.setattr(server, "send_notification_email", fake_send_email)

    client = TestClient(server.app)
    request_json = {
        "name": "Guest Artist",
        "email": "guest@example.com",
        "category": "youtube_oac",
        "subject": "Official Artist Channel request",
        "summary": "Please review my official and topic channels.",
        "release_title": "Involved",
        "external_link": "https://youtube.com/@guestartist",
        "urgency": "normal",
        "consent_to_email": True,
    }

    missing_key = client.post("/api/gpt/support-escalations", json=request_json)
    assert missing_key.status_code == 401
    assert missing_key.json()["detail"] == "Invalid TRB GPT action key"

    missing_consent_json = {**request_json, "consent_to_email": False}
    missing_consent = client.post(
        "/api/gpt/support-escalations",
        headers={"X-TRB-GPT-Key": "test-gpt-key"},
        json=missing_consent_json,
    )
    assert missing_consent.status_code == 400
    assert missing_consent.json()["detail"] == "Customer confirmation is required before escalation"

    response = client.post(
        "/api/gpt/support-escalations",
        headers={"X-TRB-GPT-Key": "test-gpt-key"},
        json=request_json,
    )

    assert response.status_code == 200, response.text
    assert response.json()["ticket_label"] == "#413"
    assert response.json()["staff_email_sent"] is True
    assert response.json()["customer_email_sent"] is True
    assert fake_db.tickets.docs[0]["user_id"] is None
    assert fake_db.tickets.docs[0]["user_email"] == "guest@example.com"


def test_gpt_support_escalation_fetches_customer_visible_updates(monkeypatch):
    lookup_token = "private-ticket-token"
    ticket = {
        "id": "ticket-412",
        "ticket_number": 412,
        "subject": "Release rejected on launch day",
        "category": "store_rejection",
        "status": "waiting_on_artist",
        "customer_status": "waiting_on_you",
        "source": "trb_desk_ai",
        "created_at": "2026-07-09T12:00:00+00:00",
        "updated_at": "2026-07-09T13:00:00+00:00",
        "gpt_lookup_token_hash": server.hashlib.sha256(lookup_token.encode("utf-8")).hexdigest(),
        "internal_status": "trust_review",
        "assigned_to": "staff-1",
    }
    messages = [
        {
            "id": "message-1",
            "ticket_id": "ticket-412",
            "message": "Please send the rejection notice.",
            "created_at": "2026-07-09T13:00:00+00:00",
            "is_admin_reply": True,
        }
    ]
    fake_db = SimpleNamespace(
        tickets=FakeCollection([ticket]),
        ticket_messages=FakeCollection(messages),
    )
    monkeypatch.setenv("TRB_GPT_ACTION_API_KEY", "test-gpt-key")
    monkeypatch.setattr(server, "db", fake_db)

    result = asyncio.run(server.get_gpt_support_escalation_update(
        "412",
        server.GptSupportEscalationLookup(ticket_lookup_token=lookup_token),
        x_trb_gpt_key="test-gpt-key",
    ))

    assert result["ticket_label"] == "#412"
    assert result["status"] == "waiting_on_you"
    assert result["messages"] == [{
        "sender": "trb_support",
        "message": "Please send the rejection notice.",
        "created_at": "2026-07-09T13:00:00+00:00",
    }]
    assert "internal_status" not in result
    assert "assigned_to" not in result

    with pytest.raises(server.HTTPException) as invalid_token:
        asyncio.run(server.get_gpt_support_escalation_update(
            "412",
            server.GptSupportEscalationLookup(ticket_lookup_token="wrong-token-long-enough"),
            x_trb_gpt_key="test-gpt-key",
        ))
    assert invalid_token.value.status_code == 404


def test_account_support_token_rotates_and_revokes(monkeypatch):
    class MutableCollection(FakeCollection):
        async def insert_one(self, doc):
            self.docs.append(dict(doc))
            return SimpleNamespace(inserted_id=doc.get("id"))

        async def update_many(self, query, update):
            modified = 0
            for doc in self.docs:
                if self._matches(query, doc):
                    doc.update(update.get("$set", {}))
                    modified += 1
            return SimpleNamespace(modified_count=modified)

    user = {
        "_id": "507f1f77bcf86cd799439011",
        "email": "artist@example.com",
        "role": "artist",
        "name": "Support Artist",
    }
    tokens = MutableCollection([])
    fake_db = SimpleNamespace(support_access_tokens=tokens)

    async def fake_current_user(_request):
        return dict(user)

    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "get_current_user", fake_current_user)

    first = asyncio.run(server.create_account_support_token(SimpleNamespace()))
    second = asyncio.run(server.create_account_support_token(SimpleNamespace()))

    assert first["support_token"].startswith("trb_support_")
    assert second["support_token"].startswith("trb_support_")
    assert first["support_token"] != second["support_token"]
    assert tokens.docs[0]["revoked_reason"] == "regenerated"
    assert tokens.docs[0]["token_hash"] != first["support_token"]
    assert tokens.docs[1]["revoked_at"] is None

    revoked = asyncio.run(server.revoke_account_support_token(SimpleNamespace()))
    assert revoked["revoked"] == 1
    assert tokens.docs[1]["revoked_reason"] == "account_session_ended"


def test_gpt_account_support_lookup_returns_owned_release_blockers(monkeypatch):
    class MutableCollection(FakeCollection):
        async def update_one(self, query, update):
            for doc in self.docs:
                if self._matches(query, doc):
                    doc.update(update.get("$set", {}))
                    return SimpleNamespace(modified_count=1)
            return SimpleNamespace(modified_count=0)

    user_id = "507f1f77bcf86cd799439011"
    support_token = "trb_support_test_token_1234567890"
    token_doc = {
        "id": "support-session-1",
        "user_id": user_id,
        "token_hash": server.hash_trb_support_token(support_token),
        "expires_at": "2099-07-09T12:00:00+00:00",
        "revoked_at": None,
    }
    user = {
        "_id": server.ObjectId(user_id),
        "email": "artist@example.com",
        "name": "Support Artist",
        "artist_name": "Support Artist",
        "role": "artist",
        "plan": "musician",
        "verification_status": "verified",
        "onboarding_complete": True,
    }
    release = {
        "id": "release-1",
        "user_id": user_id,
        "title": "Blocked Release",
        "primary_artists": ["Support Artist"],
        "release_date": "2026-08-01",
        "status": "draft",
        "moderation_status": "PENDING",
        "rights_certified": False,
        "artwork_path": None,
        "tracks": [{"track_number": 1, "title": "Track One", "audio_path": None}],
        "credits": [],
        "created_at": "2026-07-09T12:00:00+00:00",
        "updated_at": "2026-07-09T12:00:00+00:00",
    }
    ticket = {
        "id": "ticket-account-1",
        "ticket_number": 116,
        "user_id": user_id,
        "user_email": "artist@example.com",
        "subject": "Release needs help",
        "category": "release_review",
        "status": "waiting_on_artist",
        "created_at": "2026-07-09T12:00:00+00:00",
        "updated_at": "2026-07-09T13:00:00+00:00",
    }
    fake_db = SimpleNamespace(
        support_access_tokens=MutableCollection([token_doc]),
        users=FakeCollection([user]),
        releases=FakeCollection([release]),
        tickets=FakeCollection([ticket]),
    )
    monkeypatch.setenv("TRB_GPT_ACTION_API_KEY", "test-gpt-key")
    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "add_release_catalog_visibility_filter", lambda query: query)
    monkeypatch.setattr(server, "get_active_ban_status", lambda _user: {"active": False})

    result = asyncio.run(server.lookup_gpt_account_support_context(
        server.GptAccountSupportLookup(support_token=support_token),
        x_trb_gpt_key="test-gpt-key",
    ))

    assert result["authenticated"] is True
    assert result["account"]["email"] == "artist@example.com"
    assert result["release_count"] == 1
    blocker_keys = {item["key"] for item in result["releases"][0]["blockers"]}
    assert {"artwork", "audio", "rights", "credits"}.issubset(blocker_keys)
    assert "bank_balance" not in result["account"]
    assert "admin_internal_notes" not in result["releases"][0]
    assert result["active_ticket_count"] == 1
    assert result["active_tickets"] == [{
        "ticket_id": "ticket-account-1",
        "ticket_number": 116,
        "ticket_label": "#116",
        "subject": "Release needs help",
        "category": "release_review",
        "status": "waiting_on_you",
        "needs_customer_reply": True,
        "created_at": "2026-07-09T12:00:00+00:00",
        "updated_at": "2026-07-09T13:00:00+00:00",
    }]

    invalid_token = asyncio.run(server.lookup_gpt_account_support_context(
        server.GptAccountSupportLookup(support_token="trb_support_wrong_token_123456"),
        x_trb_gpt_key="test-gpt-key",
    ))
    assert invalid_token == {
        "authenticated": False,
        "error": "support_token_invalid",
        "message": "Support token is invalid, expired, or revoked.",
        "releases": [],
        "release_count": 0,
        "blocked_release_count": 0,
        "active_tickets": [],
        "active_ticket_count": 0,
    }


def test_gpt_release_support_context_does_not_flag_live_release_readiness_gaps():
    context = server.build_gpt_release_support_context({
        "id": "release-live-1",
        "user_id": "507f1f77bcf86cd799439011",
        "title": "Already Live",
        "primary_artists": ["Support Artist"],
        "status": "live",
        "moderation_status": "PENDING",
        "rights_certified": False,
        "artwork_path": None,
        "tracks": [{"track_number": 1, "title": "Track One", "audio_path": None}],
        "credits": [],
    })

    assert context["status"] == "live"
    assert context["blocked"] is False
    assert context["blockers"] == []
    assert context["suggestions"] == []


def test_gpt_release_support_context_ignores_stale_flags_after_distribution():
    context = server.build_gpt_release_support_context({
        "id": "release-distributed-1",
        "title": "All For Christ",
        "primary_artists": ["Young Fry"],
        "status": "distributed",
        "moderation_status": "FLAGGED",
        "moderation_reason": "Track 1 matched a previously submitted recording.",
        "verification_status": "requested",
        "rights_certified": True,
        "tracks": [{"track_number": 1, "title": "Jesus Is King", "audio_path": "audio.wav"}],
        "credits": [{"name": "Young Fry", "role": "Primary Artist"}],
    })

    assert context["status"] == "distributed"
    assert context["blocked"] is False
    assert context["blockers"] == []
    assert "moderation_status" not in context
    assert "verification_status" not in context
    assert "readiness_score" not in context
    assert context["ready_for_submission"] is True


def test_gpt_support_escalation_requires_key_and_customer_consent(monkeypatch):
    monkeypatch.setenv("TRB_GPT_ACTION_API_KEY", "test-gpt-key")
    payload = server.GptSupportEscalationCreate(
        name="Escalating Artist",
        email="artist@example.com",
        category="general",
        subject="Need a person",
        summary="Please escalate this issue.",
        consent_to_email=False,
    )

    with pytest.raises(server.HTTPException) as missing_key:
        asyncio.run(server.create_gpt_support_escalation(payload, x_trb_gpt_key=None))
    assert missing_key.value.status_code == 401

    with pytest.raises(server.HTTPException) as missing_consent:
        asyncio.run(server.create_gpt_support_escalation(payload, x_trb_gpt_key="test-gpt-key"))
    assert missing_consent.value.status_code == 400


def test_enterprise_catalog_includes_uncapped_results_and_real_artist_groups(monkeypatch):
    class IterableCollection(FakeCollection):
        def find(self, query=None, projection=None):
            docs = [doc for doc in self.docs if self._matches(query or {}, doc)]
            if projection:
                docs = [self._project(doc, projection) for doc in docs]

            class Cursor:
                def __init__(self, rows):
                    self.rows = list(rows)

                def sort(self, field, direction):
                    reverse = direction == -1
                    self.rows.sort(key=lambda item: item.get(field) or "", reverse=reverse)
                    return self

                def __aiter__(self):
                    self._index = 0
                    return self

                async def __anext__(self):
                    if self._index >= len(self.rows):
                        raise StopAsyncIteration
                    value = self.rows[self._index]
                    self._index += 1
                    return value

            return Cursor(docs)

    user = {"_id": "enterprise-1", "role": "artist", "enterprise_access_enabled": True}
    releases = []
    for index in range(5002):
        releases.append({
            "id": f"rel-{index}",
            "user_id": "enterprise-1",
            "title": f"Release {index}",
            "created_at": f"2026-04-{(index % 28) + 1:02d}T00:00:00+00:00",
            "primary_artists": ["Boone McCord"] if index < 5001 else [],
            "assigned_artist_name": None if index < 5001 else "Late Night Choir",
            "label_name": "Label Bucket That Should Not Group",
            "tracks": [{"title": "Track"}],
        })

    fake_db = SimpleNamespace(releases=IterableCollection(releases))

    async def fake_current_user(_request):
        return dict(user)

    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "get_current_user", fake_current_user)

    result = asyncio.run(server.get_enterprise_catalog(SimpleNamespace()))

    assert result["total_releases"] == 5002
    assert len(result["items"]) == 5002
    artist_names = {group["artist_name"] for group in result["artist_groups"]}
    assert "Boone McCord" in artist_names
    assert "Late Night Choir" in artist_names
    assert "Label Bucket That Should Not Group" not in artist_names


def test_mark_release_distributed_sends_release_to_pending_distribution(monkeypatch):
    class UpdateableCollection(FakeCollection):
        async def find_one(self, query, projection=None):
            for doc in self.docs:
                if self._matches(query, doc):
                    return self._project(doc, projection) if projection else dict(doc)
            return None

        async def update_one(self, query, update):
            for doc in self.docs:
                if self._matches(query, doc):
                    doc.update(update.get("$set", {}))
                    return SimpleNamespace(matched_count=1, modified_count=1)
            return SimpleNamespace(matched_count=0, modified_count=0)

    fake_db = SimpleNamespace(
        releases=UpdateableCollection([
            {
                "id": "release-1",
                "title": "Export Test",
                "status": "approved",
                "moderation_status": "CLEARED",
                "is_exported": False,
                "user_id": "not-an-object-id",
            }
        ]),
        users=UpdateableCollection([]),
    )

    async def fake_current_user(_request):
        return {"_id": "admin-1", "role": "admin", "email": "admin@example.com", "name": "Admin"}

    async def fake_log_activity_event(**_kwargs):
        return None

    async def fake_log_audit_event(**_kwargs):
        return None

    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "get_current_user", fake_current_user)
    monkeypatch.setattr(server, "log_activity_event", fake_log_activity_event)
    monkeypatch.setattr(server, "log_audit_event", fake_log_audit_event)

    result = asyncio.run(
        server.mark_release_distributed(
            "release-1",
            server.MarkDistributedRequest(upc="123456789012", isrc="USABC2400001"),
            SimpleNamespace(),
        )
    )

    assert result["message"] == "Release marked Sent without API"
    assert result["warnings"] == []
    updated_release = fake_db.releases.docs[0]
    assert updated_release["status"] == "pending_distribution"
    assert updated_release["is_exported"] is True
    assert updated_release["distributed_at"] is None
    assert updated_release["distribution_method"] == "manual_without_api"
    assert updated_release["sent_without_api"] is True
    assert updated_release["sent_without_api_by"] == "admin-1"
    assert updated_release["upc"] == "123456789012"
    assert updated_release["isrc"] == "USABC2400001"


def test_mark_release_distributed_preserves_existing_codes_when_form_is_blank(monkeypatch):
    class UpdateableCollection(FakeCollection):
        async def find_one(self, query, projection=None):
            for doc in self.docs:
                if self._matches(query, doc):
                    return self._project(doc, projection) if projection else dict(doc)
            return None

        async def update_one(self, query, update):
            for doc in self.docs:
                if self._matches(query, doc):
                    doc.update(update.get("$set", {}))
                    return SimpleNamespace(matched_count=1, modified_count=1)
            return SimpleNamespace(matched_count=0, modified_count=0)

    fake_db = SimpleNamespace(
        releases=UpdateableCollection([
            {
                "id": "release-keep-codes",
                "title": "Keep Codes Test",
                "status": "approved",
                "moderation_status": "CLEARED",
                "is_exported": False,
                "upc": "123456789012",
                "isrc": "USABC2400001",
                "user_id": "not-an-object-id",
            }
        ]),
        users=UpdateableCollection([]),
    )

    async def fake_current_user(_request):
        return {"_id": "admin-1", "role": "admin", "email": "admin@example.com", "name": "Admin"}

    async def fake_log_activity_event(**_kwargs):
        return None

    async def fake_log_audit_event(**_kwargs):
        return None

    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "get_current_user", fake_current_user)
    monkeypatch.setattr(server, "log_activity_event", fake_log_activity_event)
    monkeypatch.setattr(server, "log_audit_event", fake_log_audit_event)

    result = asyncio.run(
        server.mark_release_distributed(
            "release-keep-codes",
            server.MarkDistributedRequest(),
            SimpleNamespace(),
        )
    )

    assert result["message"] == "Release marked Sent without API"
    updated_release = fake_db.releases.docs[0]
    assert updated_release["status"] == "pending_distribution"
    assert updated_release["upc"] == "123456789012"
    assert updated_release["isrc"] == "USABC2400001"


def test_mark_release_distributed_allows_force_override(monkeypatch):
    class UpdateableCollection(FakeCollection):
        async def find_one(self, query, projection=None):
            for doc in self.docs:
                if self._matches(query, doc):
                    return self._project(doc, projection) if projection else dict(doc)
            return None

        async def update_one(self, query, update):
            for doc in self.docs:
                if self._matches(query, doc):
                    doc.update(update.get("$set", {}))
                    return SimpleNamespace(matched_count=1, modified_count=1)
            return SimpleNamespace(matched_count=0, modified_count=0)

    fake_db = SimpleNamespace(
        releases=UpdateableCollection([
            {
                "id": "release-override-1",
                "title": "Override Test",
                "status": "approved",
                "moderation_status": "PROCESSING",
                "is_exported": False,
                "user_id": "not-an-object-id",
            }
        ]),
        users=UpdateableCollection([]),
    )

    async def fake_current_user(_request):
        return {"_id": "admin-1", "role": "admin", "email": "admin@example.com", "name": "Admin"}

    async def fake_log_activity_event(**_kwargs):
        return None

    async def fake_log_audit_event(**_kwargs):
        return None

    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "get_current_user", fake_current_user)
    monkeypatch.setattr(server, "log_activity_event", fake_log_activity_event)
    monkeypatch.setattr(server, "log_audit_event", fake_log_audit_event)

    result = asyncio.run(
        server.mark_release_distributed(
            "release-override-1",
            server.MarkDistributedRequest(force=True),
            SimpleNamespace(),
        )
    )

    assert result["override_used"] is True
    updated_release = fake_db.releases.docs[0]
    assert updated_release["status"] == "pending_distribution"
    assert updated_release["distribution_override"] is True
    assert updated_release["distribution_override_by"] == "admin-1"
    assert updated_release["sent_without_api"] is True
    assert updated_release["distribution_method"] == "manual_without_api"


def test_dismiss_trial_offer_records_dismissal_without_hiding_it(monkeypatch):
    class UpdateableCollection(FakeCollection):
        async def update_one(self, query, update):
            for doc in self.docs:
                if all(str(doc.get(key)) == str(value) for key, value in query.items()):
                    doc.update(update.get("$set", {}))
                    return SimpleNamespace(matched_count=1, modified_count=1)
            return SimpleNamespace(matched_count=0, modified_count=0)

    user = {
        "_id": "user-1",
        "trial_offer_status": "preselected",
        "trial_offer_plan": "label",
        "trial_offer_expires_at": (datetime.now(timezone.utc) + timedelta(days=7)).isoformat(),
    }
    fake_db = SimpleNamespace(users=UpdateableCollection([user]))

    async def fake_current_user(_request):
        return dict(user)

    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "get_current_user", fake_current_user)

    today = datetime.now(timezone.utc).date().isoformat()
    response = asyncio.run(server.dismiss_trial_offer(SimpleNamespace()))

    assert response["message"] == "Trial offer dismissed for today"
    assert fake_db.users.docs[0]["trial_offer_dismissed_for_date"] == today
    assert fake_db.users.docs[0]["trial_offer_dismissed_at"]
    assert server.get_trial_offer_state(fake_db.users.docs[0])["visible"] is True


def test_cancel_my_subscription_schedules_period_end_cancellation(monkeypatch):
    class UpdateableCollection(FakeCollection):
        async def update_one(self, query, update):
            for doc in self.docs:
                matches = all(str(doc.get(key)) == str(value) for key, value in query.items())
                if not matches:
                    continue
                doc.update(update.get("$set", {}))
                return SimpleNamespace(matched_count=1, modified_count=1)
            return SimpleNamespace(matched_count=0, modified_count=0)

    future_period_end = datetime.now(timezone.utc) + timedelta(days=30)
    user = {"_id": "user-1", "role": "artist", "plan": "manager", "active_paid_plan": "manager", "has_paid_subscription": True, "subscription_status": "active", "subscription_current_period_end": future_period_end.isoformat()}
    transaction = {"id": "txn-1", "user_id": "user-1", "plan": "manager", "payment_status": "paid", "subscription_id": "sub_123", "created_at": "2026-04-20T10:00:00+00:00"}

    fake_db = SimpleNamespace(
        users=UpdateableCollection([user]),
        payment_transactions=UpdateableCollection([transaction]),
    )

    class FakeSubscription:
        status = "active"
        current_period_end = int(future_period_end.timestamp())
        canceled_at = None

    async def fake_current_user(_request):
        return dict(user)

    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "get_current_user", fake_current_user)
    monkeypatch.setattr(server, "STRIPE_API_KEY", "test-key")
    monkeypatch.setattr(server.stripe.Subscription, "modify", lambda *args, **kwargs: FakeSubscription())

    response = asyncio.run(server.cancel_my_subscription(server.CancelMySubscriptionRequest(reason="No longer needed"), SimpleNamespace()))

    assert response["message"] == "Subscription set to cancel at period end"
    assert response["previous_plan"] == "manager"
    assert fake_db.users.docs[0]["subscription_status"] == "canceling"
    assert fake_db.users.docs[0]["subscription_cancel_at_period_end"] is True
    assert fake_db.payment_transactions.docs[0]["subscription_status"] == "canceling"


def test_cancel_my_subscription_uses_billing_owner_for_team_accounts(monkeypatch):
    class UpdateableCollection(FakeCollection):
        async def find_one(self, query, projection=None):
            for doc in self.docs:
                if all(str(doc.get(key)) == str(value) for key, value in query.items()):
                    return dict(doc)
            return None

        async def update_one(self, query, update):
            for doc in self.docs:
                matches = all(str(doc.get(key)) == str(value) for key, value in query.items())
                if not matches:
                    continue
                doc.update(update.get("$set", {}))
                return SimpleNamespace(matched_count=1, modified_count=1)
            return SimpleNamespace(matched_count=0, modified_count=0)

    future_period_end = datetime.now(timezone.utc) + timedelta(days=30)
    seat_user = {
        "_id": "seat-1",
        "role": "label_manager",
        "plan": "artist",
        "team_id": "owner-1",
        "team_access_enabled": True,
    }
    owner_user = {
        "_id": "owner-1",
        "role": "label_owner",
        "plan": "label",
        "active_paid_plan": "label",
        "has_paid_subscription": True,
        "subscription_status": "active",
        "subscription_current_period_end": future_period_end.isoformat(),
    }
    transaction = {
        "id": "txn-owner-1",
        "user_id": "owner-1",
        "plan": "label",
        "payment_status": "paid",
        "subscription_id": "sub_owner_123",
        "created_at": "2026-04-20T10:00:00+00:00",
    }

    fake_db = SimpleNamespace(
        users=UpdateableCollection([seat_user, owner_user]),
        payment_transactions=UpdateableCollection([transaction]),
    )

    class FakeSubscription:
        status = "active"
        current_period_end = int(future_period_end.timestamp())
        canceled_at = None

    async def fake_current_user(_request):
        return dict(seat_user)

    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "get_current_user", fake_current_user)
    monkeypatch.setattr(server, "STRIPE_API_KEY", "test-key")
    monkeypatch.setattr(server.stripe.Subscription, "modify", lambda *args, **kwargs: FakeSubscription())

    response = asyncio.run(server.cancel_my_subscription(server.CancelMySubscriptionRequest(reason="No longer needed"), SimpleNamespace()))

    assert response["message"] == "Subscription set to cancel at period end"
    assert fake_db.users.docs[1]["subscription_status"] == "canceling"
    assert fake_db.users.docs[1]["subscription_cancel_at_period_end"] is True
    assert fake_db.payment_transactions.docs[0]["subscription_status"] == "canceling"


@pytest.mark.parametrize("operation", ["cancel", "change"])
def test_artist_team_seat_cannot_manage_billing_owner_subscription(monkeypatch, operation):
    artist_seat = {
        "_id": "artist-seat-1",
        "role": "artist",
        "plan": "artist",
        "team_id": "owner-1",
        "team_access_enabled": True,
    }

    async def fake_current_user(_request):
        return dict(artist_seat)

    billing_lookup = AsyncMock(side_effect=AssertionError("unauthorized seats must not load the billing owner"))
    monkeypatch.setattr(server, "get_current_user", fake_current_user)
    monkeypatch.setattr(server, "get_billing_target_user", billing_lookup)

    with pytest.raises(server.HTTPException) as exc_info:
        if operation == "cancel":
            asyncio.run(
                server.cancel_my_subscription(
                    server.CancelMySubscriptionRequest(reason="Unauthorized cancellation"),
                    SimpleNamespace(),
                )
            )
        else:
            asyncio.run(
                server.change_my_subscription(
                    server.ChangeMySubscriptionPlanRequest(plan="label"),
                    SimpleNamespace(),
                )
            )

    assert exc_info.value.status_code == 403
    assert "billing owner or a label manager" in exc_info.value.detail
    billing_lookup.assert_not_awaited()


def test_cancel_my_subscription_falls_back_to_paid_transaction_subscription_id(monkeypatch):
    class UpdateableCollection(FakeCollection):
        async def update_one(self, query, update):
            for doc in self.docs:
                matches = all(str(doc.get(key)) == str(value) for key, value in query.items())
                if not matches:
                    continue
                doc.update(update.get("$set", {}))
                return SimpleNamespace(matched_count=1, modified_count=1)
            return SimpleNamespace(matched_count=0, modified_count=0)

    future_period_end = datetime.now(timezone.utc) + timedelta(days=30)
    user = {
        "_id": "user-1",
        "role": "artist",
        "plan": "growth",
        "active_paid_plan": "growth",
        "has_paid_subscription": True,
        "subscription_status": "active",
        "subscription_current_period_end": future_period_end.isoformat(),
        "subscription_id": None,
        "subscription_session_id": None,
    }
    transaction = {
        "id": "txn-1",
        "user_id": "user-1",
        "plan": "growth",
        "payment_status": "paid",
        "subscription_id": "sub_from_txn",
        "session_id": "cs_from_txn",
        "created_at": "2026-04-20T10:00:00+00:00",
    }

    fake_db = SimpleNamespace(
        users=UpdateableCollection([user]),
        payment_transactions=UpdateableCollection([transaction]),
    )

    class FakeSubscription:
        status = "active"
        current_period_end = int(future_period_end.timestamp())
        canceled_at = None

    captured = {}

    async def fake_current_user(_request):
        return dict(user)

    def fake_modify(subscription_id, **kwargs):
        captured["subscription_id"] = subscription_id
        captured["cancel_at_period_end"] = kwargs.get("cancel_at_period_end")
        return FakeSubscription()

    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "get_current_user", fake_current_user)
    monkeypatch.setattr(server, "STRIPE_API_KEY", "test-key")
    monkeypatch.setattr(server.stripe.Subscription, "modify", fake_modify)

    response = asyncio.run(server.cancel_my_subscription(server.CancelMySubscriptionRequest(reason="Need a downgrade"), SimpleNamespace()))

    assert response["message"] == "Subscription set to cancel at period end"
    assert captured["subscription_id"] == "sub_from_txn"
    assert captured["cancel_at_period_end"] is True
    assert fake_db.users.docs[0]["subscription_status"] == "canceling"
    assert fake_db.payment_transactions.docs[0]["subscription_status"] == "canceling"


def test_cancel_my_subscription_resolves_subscription_from_session_only_dict_payload(monkeypatch):
    class UpdateableCollection(FakeCollection):
        async def update_one(self, query, update):
            for doc in self.docs:
                matches = all(str(doc.get(key)) == str(value) for key, value in query.items())
                if not matches:
                    continue
                doc.update(update.get("$set", {}))
                return SimpleNamespace(matched_count=1, modified_count=1)
            return SimpleNamespace(matched_count=0, modified_count=0)

    future_period_end = datetime.now(timezone.utc) + timedelta(days=30)
    user = {
        "_id": "user-1",
        "role": "artist",
        "plan": "growth",
        "active_paid_plan": "growth",
        "has_paid_subscription": True,
        "subscription_status": "active",
        "subscription_current_period_end": future_period_end.isoformat(),
        "subscription_id": None,
        "subscription_session_id": "cs_only_123",
    }
    transaction = {
        "id": "txn-1",
        "user_id": "user-1",
        "plan": "growth",
        "payment_status": "paid",
        "subscription_id": None,
        "session_id": "cs_only_123",
        "created_at": "2026-04-20T10:00:00+00:00",
    }

    fake_db = SimpleNamespace(
        users=UpdateableCollection([user]),
        payment_transactions=UpdateableCollection([transaction]),
    )

    captured = {}

    async def fake_current_user(_request):
        return dict(user)

    def fake_session_retrieve(session_id, expand=None):
        assert session_id == "cs_only_123"
        return {"id": session_id, "subscription": {"id": "sub_from_session"}}

    def fake_modify(subscription_id, **kwargs):
        captured["subscription_id"] = subscription_id
        captured["cancel_at_period_end"] = kwargs.get("cancel_at_period_end")
        return {
            "id": subscription_id,
            "status": "active",
            "current_period_end": int(future_period_end.timestamp()),
            "canceled_at": None,
        }

    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "get_current_user", fake_current_user)
    monkeypatch.setattr(server, "STRIPE_API_KEY", "test-key")
    monkeypatch.setattr(server.stripe.checkout.Session, "retrieve", fake_session_retrieve)
    monkeypatch.setattr(server.stripe.Subscription, "modify", fake_modify)

    response = asyncio.run(server.cancel_my_subscription(server.CancelMySubscriptionRequest(reason="Need to stop for now"), SimpleNamespace()))

    assert response["message"] == "Subscription set to cancel at period end"
    assert captured["subscription_id"] == "sub_from_session"
    assert captured["cancel_at_period_end"] is True
    assert fake_db.users.docs[0]["subscription_status"] == "canceling"


def test_get_active_paid_subscription_matches_object_id_transaction_user_ids(monkeypatch):
    owner_id = server.ObjectId("0123456789abcdef01234567")
    future_period_end = datetime.now(timezone.utc) + timedelta(days=30)
    user = {
        "_id": owner_id,
        "role": "artist",
        "plan": "growth",
        "active_paid_plan": "growth",
        "has_paid_subscription": True,
        "subscription_status": "active",
        "subscription_current_period_end": future_period_end.isoformat(),
        "subscription_id": None,
        "subscription_session_id": None,
    }
    transaction = {
        "id": "txn-1",
        "user_id": owner_id,
        "plan": "growth",
        "payment_status": "paid",
        "subscription_id": "sub_objid_user",
        "session_id": "cs_objid_user",
        "created_at": "2026-04-20T10:00:00+00:00",
    }

    fake_db = SimpleNamespace(
        payment_transactions=FakeCollection([transaction]),
    )

    monkeypatch.setattr(server, "db", fake_db)

    result = asyncio.run(server.get_active_paid_subscription(user))

    assert result is not None
    assert result["plan"] == "growth"
    assert result["subscription_id"] == "sub_objid_user"
    assert result["session_id"] == "cs_objid_user"


def test_resolve_billing_subscription_reference_uses_checkout_session_id_fallback(monkeypatch):
    user = {
        "_id": "user-1",
        "role": "artist",
        "plan": "growth",
        "active_paid_plan": "growth",
        "has_paid_subscription": True,
        "subscription_status": "active",
    }
    transaction = {
        "id": "txn-1",
        "user_id": "user-1",
        "plan": "growth",
        "payment_status": "paid",
        "subscription_id": None,
        "session_id": None,
        "checkout_session_id": "cs_checkout_only",
        "created_at": "2026-04-20T10:00:00+00:00",
    }

    fake_db = SimpleNamespace(
        payment_transactions=FakeCollection([transaction]),
    )

    async def fake_session_lookup(session_id):
        assert session_id == "cs_checkout_only"
        return "sub_checkout_only"

    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "get_checkout_session_subscription_id", fake_session_lookup)

    subscription_id, resolved_session_id, resolved_txn = asyncio.run(
        server.resolve_billing_subscription_reference(user, {"plan": "growth"})
    )

    assert subscription_id == "sub_checkout_only"
    assert resolved_session_id == "cs_checkout_only"
    assert resolved_txn["id"] == "txn-1"


def test_resolve_billing_subscription_reference_scopes_exact_transaction_to_user(monkeypatch):
    user = {
        "_id": "user-1",
        "role": "artist",
        "plan": "label",
        "active_paid_plan": "label",
        "subscription_id": "sub_shared_fixture",
        "subscription_session_id": "cs_user_1",
    }
    other_transaction = {
        "id": "txn-other",
        "user_id": "user-2",
        "plan": "label",
        "payment_status": "paid",
        "subscription_id": "sub_shared_fixture",
        "session_id": "cs_other",
    }
    user_transaction = {
        "id": "txn-user-1",
        "user_id": "user-1",
        "plan": "label",
        "payment_status": "paid",
        "subscription_id": "sub_shared_fixture",
        "session_id": "cs_user_1",
    }
    monkeypatch.setattr(
        server,
        "db",
        SimpleNamespace(payment_transactions=FakeCollection([other_transaction, user_transaction])),
    )

    subscription_id, resolved_session_id, resolved_txn = asyncio.run(
        server.resolve_billing_subscription_reference(
            user,
            {
                "plan": "label",
                "subscription_id": "sub_shared_fixture",
                "session_id": "cs_user_1",
            },
        )
    )

    assert subscription_id == "sub_shared_fixture"
    assert resolved_session_id == "cs_user_1"
    assert resolved_txn["id"] == "txn-user-1"


def test_change_my_subscription_updates_existing_stripe_subscription(monkeypatch):
    class UpdateableCollection:
        def __init__(self, docs):
            self.docs = [dict(doc) for doc in docs]

        async def find_one(self, query, projection=None):
            for doc in self.docs:
                matches = all(str(doc.get(key)) == str(value) for key, value in query.items())
                if matches:
                    return dict(doc)
            return None

        async def update_one(self, query, update):
            for doc in self.docs:
                matches = all(str(doc.get(key)) == str(value) for key, value in query.items())
                if not matches:
                    continue
                doc.update(update.get("$set", {}))
                return SimpleNamespace(matched_count=1, modified_count=1)
            return SimpleNamespace(matched_count=0, modified_count=0)

    user = {
        "_id": "user-1",
        "role": "artist",
        "plan": "growth",
        "active_paid_plan": "growth",
        "has_paid_subscription": True,
        "subscription_status": "active",
        "subscription_current_period_end": "2026-05-01T00:00:00+00:00",
    }
    transaction = {
        "id": "txn-1",
        "user_id": "user-1",
        "plan": "growth",
        "payment_status": "paid",
        "subscription_status": "active",
        "subscription_id": "sub_123",
        "session_id": "sess_123",
        "created_at": "2026-04-20T10:00:00+00:00",
    }

    fake_db = SimpleNamespace(
        users=UpdateableCollection([user]),
        payment_transactions=UpdateableCollection([transaction]),
    )
    captured = {}

    async def fake_current_user(_request):
        return dict(user)

    async def fake_active_subscription(_user):
        return {
            "plan": "growth",
            "subscription_id": "sub_123",
            "session_id": "sess_123",
            "payment_status": "paid",
            "subscription_status": "active",
        }

    def fake_retrieve(subscription_id, expand=None):
        assert subscription_id == "sub_123"
        return SimpleNamespace(
            status="active",
            cancel_at_period_end=False,
            current_period_end=int(datetime(2026, 5, 1, tzinfo=timezone.utc).timestamp()),
            canceled_at=None,
            items=SimpleNamespace(data=[SimpleNamespace(id="si_123", price=SimpleNamespace(id="price_old"))]),
        )

    def fake_modify(subscription_id, **kwargs):
        captured["subscription_id"] = subscription_id
        captured["kwargs"] = kwargs
        return SimpleNamespace(
            status="active",
            cancel_at_period_end=False,
            current_period_end=int(datetime(2026, 5, 1, tzinfo=timezone.utc).timestamp()),
            canceled_at=None,
        )

    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "get_current_user", fake_current_user)
    monkeypatch.setattr(server, "get_active_paid_subscription", fake_active_subscription)
    monkeypatch.setattr(server, "STRIPE_API_KEY", "test-key")
    monkeypatch.setattr(server.stripe.Subscription, "retrieve", fake_retrieve)
    monkeypatch.setattr(server.stripe.Subscription, "modify", fake_modify)

    response = asyncio.run(server.change_my_subscription(server.ChangeMySubscriptionPlanRequest(plan="label"), SimpleNamespace()))

    assert response["message"] == "Subscription plan updated"
    assert response["previous_plan"] == "growth"
    assert response["plan"] == "label"
    assert captured["subscription_id"] == "sub_123"
    assert captured["kwargs"]["items"][0]["price"] == server.get_paid_plan_config("label")["price_id"]
    assert fake_db.users.docs[0]["plan"] == "label"
    assert fake_db.users.docs[0]["active_paid_plan"] == "label"
    assert fake_db.payment_transactions.docs[0]["plan"] == "label"
    assert fake_db.payment_transactions.docs[0]["subscription_status"] == "active"


def test_change_my_subscription_handles_dict_style_stripe_subscription_items(monkeypatch):
    class UpdateableCollection:
        def __init__(self, docs):
            self.docs = [dict(doc) for doc in docs]

        async def find_one(self, query, projection=None):
            for doc in self.docs:
                matches = all(str(doc.get(key)) == str(value) for key, value in query.items())
                if matches:
                    return dict(doc)
            return None

        async def update_one(self, query, update):
            for doc in self.docs:
                matches = all(str(doc.get(key)) == str(value) for key, value in query.items())
                if not matches:
                    continue
                doc.update(update.get("$set", {}))
                return SimpleNamespace(matched_count=1, modified_count=1)
            return SimpleNamespace(matched_count=0, modified_count=0)

    user = {
        "_id": "user-1",
        "role": "artist",
        "plan": "growth",
        "active_paid_plan": "growth",
        "has_paid_subscription": True,
        "subscription_status": "active",
        "subscription_current_period_end": "2026-05-01T00:00:00+00:00",
    }
    transaction = {
        "id": "txn-1",
        "user_id": "user-1",
        "plan": "growth",
        "payment_status": "paid",
        "subscription_status": "active",
        "subscription_id": "sub_123",
        "session_id": "sess_123",
        "created_at": "2026-04-20T10:00:00+00:00",
    }

    fake_db = SimpleNamespace(
        users=UpdateableCollection([user]),
        payment_transactions=UpdateableCollection([transaction]),
    )
    captured = {}

    async def fake_current_user(_request):
        return dict(user)

    async def fake_active_subscription(_user):
        return {
            "plan": "growth",
            "subscription_id": "sub_123",
            "session_id": "sess_123",
            "payment_status": "paid",
            "subscription_status": "active",
        }

    def fake_retrieve(subscription_id, expand=None):
        assert subscription_id == "sub_123"
        return {
            "id": "sub_123",
            "status": "active",
            "cancel_at_period_end": False,
            "current_period_end": int(datetime(2026, 5, 1, tzinfo=timezone.utc).timestamp()),
            "items": {
                "data": [
                    {"id": "si_123", "price": {"id": "price_old", "recurring": {"interval": "year"}}},
                ],
            },
        }

    def fake_modify(subscription_id, **kwargs):
        captured["subscription_id"] = subscription_id
        captured["kwargs"] = kwargs
        return {
            "id": subscription_id,
            "status": "active",
            "cancel_at_period_end": False,
            "current_period_end": int(datetime(2026, 5, 1, tzinfo=timezone.utc).timestamp()),
            "canceled_at": None,
        }

    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "get_current_user", fake_current_user)
    monkeypatch.setattr(server, "get_active_paid_subscription", fake_active_subscription)
    monkeypatch.setattr(server, "STRIPE_API_KEY", "test-key")
    monkeypatch.setattr(server.stripe.Subscription, "retrieve", fake_retrieve)
    monkeypatch.setattr(server.stripe.Subscription, "modify", fake_modify)

    response = asyncio.run(server.change_my_subscription(server.ChangeMySubscriptionPlanRequest(plan="label"), SimpleNamespace()))

    assert response["message"] == "Subscription plan updated"
    assert captured["subscription_id"] == "sub_123"
    assert captured["kwargs"]["items"][0]["id"] == "si_123"
    assert captured["kwargs"]["items"][0]["price"] == server.get_paid_plan_config("label")["price_id"]


@pytest.mark.parametrize(
    ("current_plan", "target_plan"),
    [
        ("enterprise", "label"),
        ("label", "enterprise"),
    ],
)
def test_change_my_subscription_rejects_enterprise_transitions(monkeypatch, current_plan, target_plan):
    user = {
        "_id": "owner-1",
        "role": "label_owner",
        "plan": current_plan,
        "active_paid_plan": current_plan,
        "has_paid_subscription": True,
        "subscription_status": "active",
    }

    async def fake_current_user(_request):
        return dict(user)

    active_subscription = AsyncMock(return_value={
        "plan": current_plan,
        "subscription_id": "sub_enterprise_guard",
        "session_id": "cs_enterprise_guard",
        "payment_status": "paid",
        "subscription_status": "active",
    })
    subscription_resolver = AsyncMock(side_effect=AssertionError("Enterprise transitions must not reach Stripe"))
    monkeypatch.setattr(server, "get_current_user", fake_current_user)
    monkeypatch.setattr(server, "get_active_paid_subscription", active_subscription)
    monkeypatch.setattr(server, "resolve_billing_subscription_reference", subscription_resolver)

    with pytest.raises(server.HTTPException) as exc_info:
        asyncio.run(
            server.change_my_subscription(
                server.ChangeMySubscriptionPlanRequest(plan=target_plan),
                SimpleNamespace(),
            )
        )

    assert exc_info.value.status_code == 403
    assert exc_info.value.detail == "Enterprise subscription changes must be handled by The Record Base billing team"
    subscription_resolver.assert_not_awaited()


def test_dashboard_stats_treat_distributed_releases_as_live_and_count_stream_history(monkeypatch):
    class FakeStatsCollection:
        def __init__(self, docs):
            self.docs = [dict(doc) for doc in docs]

        def _matches(self, query, doc):
            for key, value in query.items():
                doc_value = doc.get(key)
                if isinstance(value, dict) and "$in" in value:
                    if not any(str(doc_value) == str(candidate) for candidate in value["$in"]):
                        return False
                    continue
                if str(doc_value) != str(value):
                    return False
            return True

        async def count_documents(self, query):
            return sum(1 for doc in self.docs if self._matches(query, doc))

        def aggregate(self, pipeline):
            match_stage = next((stage.get("$match") for stage in pipeline if "$match" in stage), {})
            matched_docs = [doc for doc in self.docs if self._matches(match_stage, doc)]
            total_streams = sum(int(doc.get("streams", 0) or 0) for doc in matched_docs)
            total_revenue = sum(float(doc.get("revenue", 0) or 0) for doc in matched_docs)
            return FakeCursor([{"total_streams": total_streams, "total_revenue": total_revenue}])

    class FakeHistoryCollection:
        def __init__(self, docs):
            self.docs = [dict(doc) for doc in docs]

        def find(self, *args, **kwargs):
            return FakeCursor(self.docs)

    class FakeCountCollection:
        async def count_documents(self, *_args, **_kwargs):
            return 0

    fake_db = SimpleNamespace(
        releases=FakeStatsCollection([
            {"id": "release-1", "status": "distributed", "streams": 0, "revenue": 0},
            {"id": "release-2", "status": "approved", "streams": 0, "revenue": 0},
            {"id": "release-3", "status": "pending", "streams": 0, "revenue": 0},
            {"id": "release-4", "status": "owner_review", "streams": 0, "revenue": 0},
        ]),
        transaction_history=FakeHistoryCollection([
            {"created_at": "2026-04-20T10:00:00+00:00", "amount": 12.5, "stream_count": 250, "source_platform": "spotify", "type": "actual"},
            {"created_at": "2026-04-21T10:00:00+00:00", "amount": 7.5, "stream_count": 150, "source_platform": "apple music", "type": "estimate", "estimated_amount": 7.5},
        ]),
        artist_profiles=FakeCountCollection(),
    )

    async def fake_current_user(_request):
        return {"_id": "user-1", "role": "label_owner", "team_id": "team-1", "wallet_balance": 0}

    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "get_current_user", fake_current_user)
    monkeypatch.setattr(server, "get_release_scope_query", lambda _user: {})
    monkeypatch.setattr(server, "add_release_catalog_visibility_filter", lambda query: query)
    monkeypatch.setattr(server, "get_label_bank_scope_users", AsyncMock(return_value=[{"_id": "user-1"}]))

    response = asyncio.run(server.get_dashboard_stats(SimpleNamespace(), owned_only=True))

    assert response["approved_releases"] == 2
    assert response["pending_releases"] == 2
    assert response["total_streams"] == 400
    assert response["total_earnings"] == 20.0
    assert response["estimated_streams"] == 400


def test_store_chromaprint_catalog_entries_adds_album_summary_for_multitrack_releases(monkeypatch, tmp_path):
    track_one = tmp_path / "track-1.wav"
    track_two = tmp_path / "track-2.wav"
    track_one.write_bytes(b"track-one")
    track_two.write_bytes(b"track-two")

    release = {
        "id": "release-1",
        "title": "Album One",
        "approved_at": "2026-04-22T10:00:00+00:00",
        "primary_artists": ["Artist One"],
        "tracks": [
            {"track_number": 1, "title": "Song One", "audio_path": str(track_one), "isrc": "ISRC001"},
            {"track_number": 2, "title": "Song Two", "audio_path": str(track_two), "isrc": "ISRC002"},
        ],
    }

    class FakeCatalog:
        def __init__(self):
            self.docs = []

        async def delete_many(self, query):
            self.docs = [doc for doc in self.docs if doc.get("release_id") != query.get("release_id")]
            return SimpleNamespace(deleted_count=0)

        async def insert_many(self, docs):
            self.docs.extend(docs)
            return SimpleNamespace(inserted_ids=[doc["id"] for doc in docs])

    fake_db = SimpleNamespace(chromaprint_catalog=FakeCatalog())
    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "resolve_media_binary", lambda *args, **kwargs: "/usr/bin/fpcalc")
    async def fake_run_fpcalc_json_async(audio_path, *_args, **_kwargs):
        return {
            "fingerprint": f"fp-{Path(audio_path).stem}",
            "duration": 12.0,
            "raw_fingerprint": [1, 2, 3],
            "raw": {"fingerprint": f"fp-{Path(audio_path).stem}", "duration": 12.0},
        }

    monkeypatch.setattr(server, "_run_fpcalc_json_async", fake_run_fpcalc_json_async)

    result = asyncio.run(server._store_chromaprint_catalog_entries(release))

    assert result["available"] is True
    assert result["stored"] == 3
    assert len(fake_db.chromaprint_catalog.docs) == 3
    album_entry = next(doc for doc in fake_db.chromaprint_catalog.docs if doc.get("entry_type") == "album")
    track_entries = [doc for doc in fake_db.chromaprint_catalog.docs if doc.get("entry_type") == "track"]
    assert album_entry["track_title"] == "Album One"
    assert album_entry["track_count"] == 2
    assert len(track_entries) == 2
    assert {entry["track_title"] for entry in track_entries} == {"Song One", "Song Two"}


def test_run_chromaprint_check_passes_when_no_match(monkeypatch):
    async def fake_preflight(_audio_path):
        return {"passed": True, "available": True, "reason": "Audio preflight passed."}

    class FakeCatalog:
        async def find_one(self, *args, **kwargs):
            return None

    class FakePath:
        def __init__(self, _value):
            pass

        def exists(self):
            return True

    monkeypatch.setattr(server, "run_audio_preflight_check", fake_preflight)
    monkeypatch.setattr(server, "resolve_media_binary", lambda *args, **kwargs: "/usr/bin/fpcalc")
    monkeypatch.setattr(server, "_run_fpcalc_json", lambda *args, **kwargs: {
        "fingerprint": "abc123",
        "duration": 12.0,
        "raw": {"fingerprint": "abc123", "duration": 12.0},
    })
    monkeypatch.setattr(server, "Path", FakePath)
    monkeypatch.setattr(server.db, "chromaprint_catalog", FakeCatalog(), raising=False)

    result = asyncio.run(server.run_chromaprint_check("/tmp/audio.wav"))

    assert result["passed"] is True
    assert result["reason"] == "No Chromaprint catalog match detected."


def test_run_chromaprint_check_flags_catalog_match(monkeypatch):
    async def fake_preflight(_audio_path):
        return {"passed": True, "available": True, "reason": "Audio preflight passed."}

    class FakeCatalog:
        async def find_one(self, *args, **kwargs):
            return {
                "release_id": "release-1",
                "track_id": "track-1",
                "track_title": "Blank Space",
                "artist_text": "Taylor Swift",
                "release_title": "1989",
                "status": "approved",
            }

    class FakePath:
        def __init__(self, _value):
            pass

        def exists(self):
            return True

    monkeypatch.setattr(server, "run_audio_preflight_check", fake_preflight)
    monkeypatch.setattr(server, "resolve_media_binary", lambda *args, **kwargs: "/usr/bin/fpcalc")
    monkeypatch.setattr(server, "_run_fpcalc_json", lambda *args, **kwargs: {
        "fingerprint": "abc123",
        "duration": 12.0,
        "raw": {"fingerprint": "abc123", "duration": 12.0},
    })
    monkeypatch.setattr(server, "Path", FakePath)
    monkeypatch.setattr(server.db, "chromaprint_catalog", FakeCatalog(), raising=False)

    result = asyncio.run(server.run_chromaprint_check("/tmp/audio.wav"))

    assert result["passed"] is False
    assert "Chromaprint match found" in result["reason"]


def test_run_chromaprint_check_flags_partial_catalog_match_with_timeline(monkeypatch):
    async def fake_preflight(_audio_path):
        return {"passed": True, "available": True, "reason": "Audio preflight passed."}

    class FakeCursor:
        def __init__(self, items):
            self.items = items
            self._index = 0

        def __aiter__(self):
            self._index = 0
            return self

        async def __anext__(self):
            if self._index >= len(self.items):
                raise StopAsyncIteration
            item = self.items[self._index]
            self._index += 1
            return item

        async def to_list(self, limit):
            return self.items[:limit]

    class FakeCatalog:
        async def find_one(self, *args, **kwargs):
            return None

        def find(self, *args, **kwargs):
            return FakeCursor([
                {
                    "release_id": "release-1",
                    "track_id": "track-1",
                    "track_title": "Blank Space",
                    "artist_text": "Taylor Swift",
                    "release_title": "1989",
                    "status": "approved",
                    "audio_path": "/secure/audio/release-1-track-1.mp3",
                    "raw_fingerprint": [0, 0, 1, 2, 3, 4, 5, 6, 7, 8],
                    "duration": 100.0,
                }
            ])

    monkeypatch.setattr(server, "run_audio_preflight_check", fake_preflight)
    monkeypatch.setattr(server, "resolve_media_binary", lambda *args, **kwargs: "/usr/bin/fpcalc")
    monkeypatch.setattr(server, "_run_fpcalc_json", lambda *args, **kwargs: {
        "fingerprint": "abc123",
        "duration": 6.0,
        "raw_fingerprint": [1, 2, 3, 4, 5, 6],
        "raw": {"fingerprint": "abc123", "duration": 6.0},
    })
    monkeypatch.setattr(server, "build_public_upload_url", lambda value: f"https://cdn.example.test{value}")
    monkeypatch.setattr(server.db, "chromaprint_catalog", FakeCatalog(), raising=False)

    result = asyncio.run(server.run_chromaprint_check("/tmp/audio.wav"))

    assert result["passed"] is False
    assert result["raw"]["match"]["match_type"] == "partial"
    assert result["raw"]["match"]["match_start_seconds"] == 20.0
    assert result["raw"]["match"]["match_timeline"] == "0:20 - 1:20"
    assert result["raw"]["match"]["audio_url"] == "https://cdn.example.test/secure/audio/release-1-track-1.mp3"
    assert "partial match" in result["reason"].lower()


def test_run_chromaprint_check_rebuilds_missing_raw_fingerprint_for_short_instrumental_snippet(monkeypatch):
    async def fake_preflight(_audio_path):
        return {"passed": True, "available": True, "reason": "Audio preflight passed."}

    class FakeCursor:
        def __init__(self, items):
            self.items = items
            self._index = 0

        def __aiter__(self):
            self._index = 0
            return self

        async def __anext__(self):
            if self._index >= len(self.items):
                raise StopAsyncIteration
            item = self.items[self._index]
            self._index += 1
            return item

        async def to_list(self, limit):
            return self.items[:limit]

    class FakeCatalog:
        async def find_one(self, *args, **kwargs):
            return None

        def find(self, *args, **kwargs):
            return FakeCursor([
                {
                    "release_id": "release-1",
                    "track_id": "track-1",
                    "track_title": "Instrumental Beat",
                    "artist_text": "Artist A",
                    "release_title": "Beat Pack",
                    "status": "approved",
                    "audio_path": "/catalog/track.wav",
                    "duration": 60.0,
                }
            ])

    def fake_fpcalc(audio_path, *_args, **_kwargs):
        if audio_path == "/tmp/audio.wav":
            return {
                "fingerprint": "query-fp",
                "duration": 3.0,
                "raw_fingerprint": [101, 202, 303],
                "raw": {"fingerprint": "query-fp", "duration": 3.0},
            }
        return {
            "fingerprint": "catalog-fp",
            "duration": 60.0,
            "raw_fingerprint": [50, 101, 202, 303, 60],
            "raw": {"fingerprint": "catalog-fp", "duration": 60.0},
        }

    monkeypatch.setattr(server, "run_audio_preflight_check", fake_preflight)
    monkeypatch.setattr(server, "resolve_media_binary", lambda *args, **kwargs: "/usr/bin/fpcalc")
    monkeypatch.setattr(server, "_run_fpcalc_json", fake_fpcalc)
    monkeypatch.setattr(server, "build_public_upload_url", lambda value: f"https://cdn.example.test{value}")
    monkeypatch.setattr(server.db, "chromaprint_catalog", FakeCatalog(), raising=False)

    result = asyncio.run(server.run_chromaprint_check("/tmp/audio.wav"))

    assert result["passed"] is False
    assert result["raw"]["match"]["match_type"] == "partial"
    assert result["raw"]["match"]["match_timeline"] == "0:12 - 0:48"
    assert result["raw"]["match"]["audio_url"] == "https://cdn.example.test/catalog/track.wav"


def test_run_chromaprint_check_fails_audio_preflight(monkeypatch):
    async def fake_preflight(_audio_path):
        return {"passed": False, "available": True, "reason": "Uploaded file is not a valid audio stream."}

    monkeypatch.setattr(server, "run_audio_preflight_check", fake_preflight)

    result = asyncio.run(server.run_chromaprint_check("/tmp/audio.wav"))

    assert result["passed"] is False
    assert result["available"] is True
    assert "valid audio stream" in result["reason"].lower()


def test_run_metadata_match_check_flags_spotify_isrc_match(monkeypatch):
    monkeypatch.setattr(server, "WEB_EVIDENCE_ENABLED", False)
    monkeypatch.setattr(server, "spotify_is_configured", lambda: True)
    monkeypatch.setattr(server, "apple_music_is_configured", lambda: False)

    async def fake_spotify_find_track_by_isrc(isrc):
        assert isrc == "USUG12345678"
        return {
            "id": "spotify-track-1",
            "url": "https://open.spotify.com/track/spotify-track-1",
            "name": "Blank Space",
            "artist_text": "Taylor Swift",
            "album_name": "1989",
            "isrc": isrc,
        }

    monkeypatch.setattr(server, "spotify_find_track_by_isrc", fake_spotify_find_track_by_isrc)

    result = asyncio.run(
        server.run_metadata_match_check(
            {
                "title": "Blank Space",
                "upc": "123456789012",
                "primary_artists": ["Taylor Swift"],
                "primary_artists_full": [{"name": "Taylor Swift"}],
            },
            {
                "track_number": 1,
                "title": "Blank Space",
                "isrc": "USUG12345678",
                "primary_artists": [{"name": "Taylor Swift"}],
                "featured_artists_full": [],
            },
        )
    )

    assert result["passed"] is False
    assert result["provider"] == "spotify"
    assert result["match_type"] == "isrc"
    assert "Spotify metadata match found" in result["reason"]


def test_run_metadata_match_check_matches_internal_approved_catalog(monkeypatch):
    monkeypatch.setattr(server, "WEB_EVIDENCE_ENABLED", False)
    monkeypatch.setattr(server, "spotify_is_configured", lambda: False)
    monkeypatch.setattr(server, "apple_music_is_configured", lambda: False)

    class FakeCatalog:
        async def find_one(self, query, projection=None):
            if query.get("track_isrc") == "USXX00000001":
                return {
                    "id": "internal-1",
                    "release_id": "release-1",
                    "track_id": "track-1",
                    "track_number": 1,
                    "track_title": "Independent Song",
                    "artist_text": "Independent Artist",
                    "release_title": "Independent Release",
                    "track_isrc": "USXX00000001",
                    "release_upc": "123456789012",
                    "normalized_track_title": "independent song",
                    "normalized_artist_text": "independent artist",
                    "normalized_release_title": "independent release",
                    "status": "approved",
                }
            return None

        async def find(self, *args, **kwargs):
            class _Cursor:
                async def to_list(self, limit):
                    return []

            return _Cursor()

    monkeypatch.setattr(server.db, "approved_release_catalog", FakeCatalog(), raising=False)

    result = asyncio.run(
        server.run_metadata_match_check(
            {
                "title": "Independent Song",
                "upc": "123456789012",
                "primary_artists": ["Independent Artist"],
                "primary_artists_full": [{"name": "Independent Artist"}],
            },
            {
                "track_number": 1,
                "title": "Independent Song",
                "isrc": "USXX00000001",
                "primary_artists": [{"name": "Independent Artist"}],
                "featured_artists_full": [],
            },
        )
    )

    assert result["passed"] is False
    assert result["provider"] == "internal approved catalog"
    assert result["match_type"] == "approved_catalog"
    assert "Internal approved catalog metadata match found" in result["reason"]


def test_run_metadata_match_check_passes_when_no_match(monkeypatch):
    monkeypatch.setattr(server, "WEB_EVIDENCE_ENABLED", False)
    monkeypatch.setattr(server, "spotify_is_configured", lambda: True)
    monkeypatch.setattr(server, "apple_music_is_configured", lambda: True)

    class FakeCatalog:
        async def find_one(self, *args, **kwargs):
            return None

        def find(self, *args, **kwargs):
            class _Cursor:
                async def to_list(self, limit):
                    return []

            return _Cursor()

    async def fake_spotify_find_track_by_isrc(isrc):
        return None

    async def fake_spotify_find_album_by_upc(upc):
        return None

    async def fake_spotify_search_track_by_title_artist(title, artist_text):
        return None

    async def fake_apple_find_song_by_isrc(isrc):
        return None

    async def fake_apple_find_album_by_upc(upc):
        return None

    async def fake_apple_search_song_by_title_artist(title, artist_text):
        return None

    monkeypatch.setattr(server, "spotify_find_track_by_isrc", fake_spotify_find_track_by_isrc)
    monkeypatch.setattr(server, "spotify_find_album_by_upc", fake_spotify_find_album_by_upc)
    monkeypatch.setattr(server, "spotify_search_track_by_title_artist", fake_spotify_search_track_by_title_artist)
    monkeypatch.setattr(server, "apple_music_find_song_by_isrc", fake_apple_find_song_by_isrc)
    monkeypatch.setattr(server, "apple_music_find_album_by_upc", fake_apple_find_album_by_upc)
    monkeypatch.setattr(server, "apple_music_search_song_by_title_artist", fake_apple_search_song_by_title_artist)
    monkeypatch.setattr(server.db, "approved_release_catalog", FakeCatalog(), raising=False)

    result = asyncio.run(
        server.run_metadata_match_check(
            {
                "title": "Independent Song",
                "upc": "123456789012",
                "primary_artists": ["Independent Artist"],
                "primary_artists_full": [{"name": "Independent Artist"}],
            },
            {
                "track_number": 1,
                "title": "Independent Song",
                "isrc": "USXX00000001",
                "primary_artists": [{"name": "Independent Artist"}],
                "featured_artists_full": [],
            },
        )
    )

    assert result["passed"] is True
    assert result["scan_status"] == "auto_cleared"
    assert result["reason"].startswith("Verified against")
    assert result["warnings"] == []


def test_run_metadata_match_check_treats_title_search_as_informational(monkeypatch):
    monkeypatch.setattr(server, "WEB_EVIDENCE_ENABLED", False)
    monkeypatch.setattr(server, "spotify_is_configured", lambda: True)
    monkeypatch.setattr(server, "apple_music_is_configured", lambda: False)

    class FakeCatalog:
        async def find_one(self, *args, **kwargs):
            return None

        def find(self, *args, **kwargs):
            class _Cursor:
                async def to_list(self, limit):
                    return []

            return _Cursor()

    async def fake_none(*args, **kwargs):
        return None

    async def fake_spotify_search_track_by_title_artist(title, artist_text):
        return {
            "name": title,
            "artist_text": artist_text,
            "album_name": "Different Release",
            "url": "https://open.spotify.com/track/title-only",
        }

    monkeypatch.setattr(server.db, "approved_release_catalog", FakeCatalog(), raising=False)
    monkeypatch.setattr(server, "spotify_find_track_by_isrc", fake_none)
    monkeypatch.setattr(server, "spotify_find_album_by_upc", fake_none)
    monkeypatch.setattr(server, "spotify_search_track_by_title_artist", fake_spotify_search_track_by_title_artist)
    monkeypatch.setattr(server, "apple_music_find_song_by_isrc", fake_none)
    monkeypatch.setattr(server, "apple_music_find_album_by_upc", fake_none)
    monkeypatch.setattr(server, "apple_music_search_song_by_title_artist", fake_none)

    result = asyncio.run(
        server.run_metadata_match_check(
            {
                "title": "Common Song Title",
                "primary_artists": ["Independent Artist"],
                "primary_artists_full": [{"name": "Independent Artist"}],
            },
            {
                "track_number": 1,
                "title": "Common Song Title",
                "primary_artists": [{"name": "Independent Artist"}],
                "featured_artists_full": [],
            },
        )
    )

    spotify_evidence = next(item for item in result["raw"]["sources_checked"] if item.get("provider") == "spotify" and item.get("status") == "possible_match")
    assert result["passed"] is True
    assert result["scan_status"] in {"auto_cleared", "needs_review"}
    assert spotify_evidence["match_type"] == "title_artist_similarity"
    assert 0.1 <= spotify_evidence["confidence"] <= 1.0


def test_run_metadata_match_check_auto_clears_with_multiple_sources(monkeypatch):
    monkeypatch.setattr(server, "WEB_EVIDENCE_ENABLED", False)
    monkeypatch.setattr(server, "spotify_is_configured", lambda: True)
    monkeypatch.setattr(server, "apple_music_is_configured", lambda: True)

    class FakeCatalog:
        async def find_one(self, *args, **kwargs):
            return None

        def find(self, *args, **kwargs):
            class _Cursor:
                async def to_list(self, limit):
                    return []

            return _Cursor()

    async def fake_none(*args, **kwargs):
        return None

    monkeypatch.setattr(server.db, "approved_release_catalog", FakeCatalog(), raising=False)
    monkeypatch.setattr(server, "spotify_find_track_by_isrc", fake_none)
    monkeypatch.setattr(server, "spotify_find_album_by_upc", fake_none)
    monkeypatch.setattr(server, "spotify_search_track_by_title_artist", fake_none)
    monkeypatch.setattr(server, "apple_music_find_song_by_isrc", fake_none)
    monkeypatch.setattr(server, "apple_music_find_album_by_upc", fake_none)
    monkeypatch.setattr(server, "apple_music_search_song_by_title_artist", fake_none)

    result = asyncio.run(
        server.run_metadata_match_check(
            {
                "title": "Independent Song",
                "upc": "123456789012",
                "primary_artists": ["Independent Artist"],
                "primary_artists_full": [{"name": "Independent Artist"}],
            },
            {
                "track_number": 1,
                "title": "Independent Song",
                "isrc": "USXX00000001",
                "primary_artists": [{"name": "Independent Artist"}],
                "featured_artists_full": [],
            },
        )
    )

    assert result["passed"] is True
    assert result["scan_status"] == "auto_cleared"
    assert result["confidence"] >= server.MODERATION_AUTO_CLEAR_CONFIDENCE_THRESHOLD
    assert len(result["sources_checked"]) >= server.MODERATION_AUTO_CLEAR_MIN_SOURCES


def test_automated_release_preflight_returns_actionable_reasons(monkeypatch):
    release = {
        "id": "release-preflight-fail",
        "title": "Needs Artwork",
        "distribution_mode": "music",
        "moderation_status": "CLEARED",
        "tracks": [{"title": "Track 1"}],
    }
    monkeypatch.setattr(server, "extract_artist_names", lambda _release: [])
    monkeypatch.setattr(server, "build_export_artwork_url", lambda _release: "")
    monkeypatch.setattr(server, "get_release_audio_targets", lambda _release: [])

    result = asyncio.run(server.run_automated_release_preflight(release))

    assert result["passed"] is False
    assert "At least one release artist is required." in result["reasons"]
    assert "Artwork is missing." in result["reasons"]
    assert "Audio files are missing or not ready for delivery." in result["reasons"]


def test_automated_delivery_failure_stays_in_export_queue_with_reason(monkeypatch):
    release = {
        "id": "release-automated-failure",
        "title": "API Failure",
        "status": "approved",
        "distribution_mode": "music",
        "moderation_status": "CLEARED",
        "tracks": [{"title": "Track 1"}],
    }

    class Releases:
        def __init__(self):
            self.doc = dict(release)

        async def find_one(self, query, *_args, **_kwargs):
            return dict(self.doc) if query.get("id") == release["id"] else None

        async def update_one(self, _query, update):
            self.doc.update(update.get("$set", {}))
            return SimpleNamespace(matched_count=1, modified_count=1)

    releases = Releases()
    monkeypatch.setattr(server, "db", SimpleNamespace(releases=releases))
    monkeypatch.setattr(server, "AUTOMATED_RELEASE_DELIVERY_ENABLED", True)
    monkeypatch.setattr(server, "AUTOMATED_RELEASE_DELIVERY_MAX_ATTEMPTS", 3)
    monkeypatch.setattr(server, "extract_artist_names", lambda _release: ["Artist"])
    monkeypatch.setattr(server, "build_export_artwork_url", lambda _release: "https://cdn.example/artwork.jpg")
    monkeypatch.setattr(server, "get_release_audio_targets", lambda _release: [{"track_number": 1}])
    monkeypatch.setattr(server, "validate_toolost_supplemental_assets", lambda *_args, **_kwargs: None)
    monkeypatch.setattr(server, "cover_song_license_requires_payment", lambda _release: False)
    monkeypatch.setattr(server, "export_admin_toolost_release", AsyncMock(side_effect=server.HTTPException(503, "Provider unavailable")))

    asyncio.run(server.run_automated_release_delivery_pipeline(release["id"]))

    assert releases.doc["automated_delivery_status"] == "export_failed"
    assert "Provider unavailable" in releases.doc["automated_delivery_error"]
    assert releases.doc["status"] == "approved"
    assert releases.doc.get("is_exported") is not True


def test_automated_delivery_prepares_then_submits(monkeypatch):
    release = {
        "id": "release-automated-success",
        "title": "API Success",
        "status": "approved",
        "distribution_mode": "music",
        "moderation_status": "CLEARED",
        "tracks": [{"title": "Track 1"}],
    }

    class Releases:
        def __init__(self):
            self.doc = dict(release)

        async def find_one(self, query, *_args, **_kwargs):
            return dict(self.doc) if query.get("id") == release["id"] else None

        async def update_one(self, _query, update):
            self.doc.update(update.get("$set", {}))
            return SimpleNamespace(matched_count=1, modified_count=1)

    releases = Releases()
    export = AsyncMock(return_value={"provider_submitted": True})
    monkeypatch.setattr(server, "db", SimpleNamespace(releases=releases))
    monkeypatch.setattr(server, "AUTOMATED_RELEASE_DELIVERY_ENABLED", True)
    monkeypatch.setattr(server, "extract_artist_names", lambda _release: ["Artist"])
    monkeypatch.setattr(server, "build_export_artwork_url", lambda _release: "https://cdn.example/artwork.jpg")
    monkeypatch.setattr(server, "get_release_audio_targets", lambda _release: [{"track_number": 1}])
    monkeypatch.setattr(server, "validate_toolost_supplemental_assets", lambda *_args, **_kwargs: None)
    monkeypatch.setattr(server, "cover_song_license_requires_payment", lambda _release: False)
    monkeypatch.setattr(server, "export_admin_toolost_release", export)

    asyncio.run(server.run_automated_release_delivery_pipeline(release["id"]))

    assert export.await_count == 2
    assert export.await_args_list[0].args[1].submit_to_provider is False
    assert export.await_args_list[1].args[1].submit_to_provider is True
    assert releases.doc["automated_delivery_status"] == "submitted"


def test_music_queue_ai_summary_uses_gemini(monkeypatch):
    captured = {}

    class GeminiResponse:
        status_code = 200

        def raise_for_status(self):
            return None

        def json(self):
            return {
                "candidates": [{
                    "content": {"parts": [{"text": "Ready Release is prepared for queue review.\n- Rights certified"}]},
                }],
            }

    def fake_post(url, **kwargs):
        captured["url"] = url
        captured.update(kwargs)
        return GeminiResponse()

    monkeypatch.setenv("ADMIN_QUEUE_AI_PROVIDER", "gemini")
    monkeypatch.setenv("GEMINI_API_KEY", "test-gemini-key")
    monkeypatch.setenv("GEMINI_ADMIN_QUEUE_MODEL", "gemini-3.5-flash-lite")
    monkeypatch.setattr(server.requests, "post", fake_post)

    result = asyncio.run(server.generate_admin_queue_ai_summary({
        "id": "release-gemini-summary",
        "title": "Ready Release",
        "status": "pending",
        "distribution_mode": "music",
        "primary_artists": ["Test Artist"],
        "rights_certified": True,
        "tracks": [{"title": "Ready Track"}],
    }))

    assert result["admin_ai_summary_provider"] == "gemini"
    assert result["admin_ai_summary_model"] == "gemini-3.5-flash-lite"
    assert "Ready Release" in result["admin_ai_summary"]
    assert captured["headers"]["x-goog-api-key"] == "test-gemini-key"
    assert captured["url"].endswith("/models/gemini-3.5-flash-lite:generateContent")


def test_musicbrainz_find_recording_by_isrc_uses_public_web_search(monkeypatch):
    monkeypatch.setattr(server, "WEB_EVIDENCE_ENABLED", True)

    class FakeResponse:
        status_code = 200

        def raise_for_status(self):
            return None

        def json(self):
            return {
                "recordings": [
                    {
                        "id": "musicbrainz-recording-1",
                        "title": "Blank Space",
                        "artist-credit": [
                            {
                                "name": "Taylor Swift",
                                "artist": {"name": "Taylor Swift"},
                            }
                        ],
                        "releases": [
                            {
                                "id": "musicbrainz-release-1",
                                "title": "1989",
                                "artist-credit": [
                                    {
                                        "name": "Taylor Swift",
                                        "artist": {"name": "Taylor Swift"},
                                    }
                                ],
                            }
                        ],
                    }
                ]
            }

    def fake_get(url, headers=None, timeout=None):
        assert "musicbrainz.org/ws/2/recording" in url
        assert headers["User-Agent"] == server.WEB_EVIDENCE_USER_AGENT
        assert timeout == server.WEB_EVIDENCE_TIMEOUT_SECONDS
        return FakeResponse()

    monkeypatch.setattr(server.requests, "get", fake_get)

    result = asyncio.run(server.musicbrainz_find_recording_by_isrc("USUG12345678"))

    assert result["id"] == "musicbrainz-recording-1"
    assert result["url"] == "https://musicbrainz.org/recording/musicbrainz-recording-1"
    assert result["name"] == "Blank Space"
    assert result["artist_text"] == "Taylor Swift"
    assert result["release_title"] == "1989"


def test_wikipedia_search_page_by_title_artist_returns_exact_page(monkeypatch):
    monkeypatch.setattr(server, "WEB_EVIDENCE_ENABLED", True)

    class FakeResponse:
        status_code = 200

        def raise_for_status(self):
            return None

        def json(self):
            return ["Blank Space", ["Blank Space"], [""], ["https://en.wikipedia.org/wiki/Blank_Space"]]

    def fake_get(url, headers=None, timeout=None):
        assert "wikipedia.org/w/api.php" in url
        return FakeResponse()

    monkeypatch.setattr(server.requests, "get", fake_get)

    result = asyncio.run(server.wikipedia_search_page_by_title_artist("Blank Space", "Taylor Swift"))

    assert result["name"] == "Blank Space"
    assert result["url"] == "https://en.wikipedia.org/wiki/Blank_Space"


def test_run_metadata_match_check_uses_web_evidence(monkeypatch):
    monkeypatch.setattr(server, "WEB_EVIDENCE_ENABLED", True)
    monkeypatch.setattr(server, "spotify_is_configured", lambda: False)
    monkeypatch.setattr(server, "apple_music_is_configured", lambda: False)

    class FakeCatalog:
        async def find_one(self, *args, **kwargs):
            return None

        def find(self, *args, **kwargs):
            class _Cursor:
                async def to_list(self, limit):
                    return []

            return _Cursor()

    async def fake_musicbrainz_find_recording_by_isrc(isrc):
        assert isrc == "USUG12345678"
        return {
            "id": "musicbrainz-recording-1",
            "url": "https://musicbrainz.org/recording/musicbrainz-recording-1",
            "name": "Blank Space",
            "artist_text": "Taylor Swift",
            "release_title": "1989",
        }

    async def fake_wikipedia_search_page_by_title_artist(*args, **kwargs):
        return None

    monkeypatch.setattr(server.db, "approved_release_catalog", FakeCatalog(), raising=False)
    monkeypatch.setattr(server, "musicbrainz_find_recording_by_isrc", fake_musicbrainz_find_recording_by_isrc)
    monkeypatch.setattr(server, "wikipedia_search_page_by_title_artist", fake_wikipedia_search_page_by_title_artist)

    result = asyncio.run(
        server.run_metadata_match_check(
            {
                "title": "Blank Space",
                "upc": "123456789012",
                "primary_artists": ["Taylor Swift"],
                "primary_artists_full": [{"name": "Taylor Swift"}],
            },
            {
                "track_number": 1,
                "title": "Blank Space",
                "isrc": "USUG12345678",
                "primary_artists": [{"name": "Taylor Swift"}],
                "featured_artists_full": [],
            },
        )
    )

    assert result["passed"] is False
    assert result["provider"] == "musicbrainz"
    assert result["match_type"] == "isrc"
    assert "MusicBrainz metadata match found" in result["reason"]


def test_admin_rescan_moderation_route_triggers_pipeline(monkeypatch):
    class FakeReleases:
        def __init__(self):
            self.release = {
                "id": "release-1",
                "title": "Blank Space",
                "tracks": [],
            }

        async def find_one(self, query, projection=None):
            if query.get("id") == "release-1":
                return self.release
            return None

    fake_releases = FakeReleases()
    called = {"pipeline": 0}

    async def fake_get_current_user(request):
        return {"_id": "user-1", "role": "admin"}

    def fake_require_admin_panel_access(user, section):
        return None

    async def fake_run_release_moderation_pipeline(release_id):
        called["pipeline"] += 1
        assert release_id == "release-1"

    monkeypatch.setattr(server, "get_current_user", fake_get_current_user)
    monkeypatch.setattr(server, "require_admin_panel_access", fake_require_admin_panel_access)
    monkeypatch.setattr(server, "run_release_moderation_pipeline", fake_run_release_moderation_pipeline)
    monkeypatch.setattr(server.db, "releases", fake_releases, raising=False)

    result = asyncio.run(server.rescan_release_moderation("release-1", SimpleNamespace()))

    assert called["pipeline"] == 1
    assert result["id"] == "release-1"


def test_build_release_moderation_insight_prefers_metadata_match(monkeypatch):
    release = {
        "distribution_mode": "music",
        "moderation_details": {
            "tracks": [
                {
                    "track_number": 1,
                    "title": "Blank Space",
                    "metadata_match": {
                        "passed": False,
                        "provider": "spotify",
                        "match_type": "isrc",
                        "reason": "Spotify metadata match found: \"Blank Space\" by Taylor Swift.",
                        "raw": {
                            "provider": "spotify",
                            "match": {
                                "title": "Blank Space",
                                "artist_text": "Taylor Swift",
                                "release_title": "1989",
                                "link": "https://open.spotify.com/track/spotify-track-1",
                                "score": 1.0,
                                "match_type": "isrc",
                            },
                        },
                    },
                    "audio_qc": {"passed": True},
                    "acoustid": {"passed": True},
                }
            ]
        },
    }

    insight = server.build_release_moderation_insight(release)

    assert insight["source"] == "metadata_match"
    assert insight["status"] == "matched"
    assert insight["provider"] == "spotify"
    assert insight["title"] == "Blank Space"


def test_build_release_moderation_insight_exposes_chromaprint_timeline_and_audio(monkeypatch):
    monkeypatch.setattr(server, "build_public_upload_url", lambda value: f"https://cdn.example.test{value}")

    release = {
        "distribution_mode": "music",
        "moderation_details": {
            "tracks": [
                {
                    "track_number": 1,
                    "title": "Snippet",
                    "acoustid": {
                        "passed": False,
                        "reason": "Chromaprint partial match found: \"Blank Space\" by Taylor Swift around 0:20 - 1:20.",
                        "score": 0.6,
                        "raw": {
                            "query": {"fingerprint": "abc123", "duration": 6.0},
                            "match": {
                                "track_title": "Blank Space",
                                "artist_text": "Taylor Swift",
                                "release_title": "1989",
                                "audio_path": "/secure/audio/release-1-track-1.mp3",
                                "match_type": "partial",
                                "match_hashes": 6,
                                "match_start_seconds": 20.0,
                                "match_end_seconds": 80.0,
                                "match_timeline": "0:20 - 1:20",
                                "score": 0.6,
                            },
                        },
                    },
                    "audio_qc": {"passed": True},
                }
            ]
        },
    }

    insight = server.build_release_moderation_insight(release)

    assert insight["source"] == "chromaprint"
    assert insight["status"] == "matched"
    assert insight["match_type"] == "partial"
    assert insight["match_timeline"] == "0:20 - 1:20"
    assert insight["matched_audio_url"] == "https://cdn.example.test/secure/audio/release-1-track-1.mp3"


def test_build_release_audio_scan_decision_requires_review_for_low_coverage():
    decision = server.build_release_audio_scan_decision(
        [
            {
                "audio_source_scan": {
                    "scan_status": "needs_review",
                    "confidence": 0.78,
                    "sources_checked": ["internal approved catalog"],
                    "reason": "Audio verification needs review. Confidence is 0.78.",
                }
            }
        ]
    )

    assert decision["scan_status"] == "needs_review"
    assert decision["confidence"] == 0.78
    assert "review" in decision["reason"].lower()


def test_build_release_audio_scan_decision_reports_reuse_evidence():
    decision = server.build_release_audio_scan_decision(
        [
            {
                "track_number": 1,
                "title": "Sampled Interlude",
                "audio_source_scan": {
                    "scan_status": "source_mismatch",
                    "provider": "chromaprint",
                    "match_type": "partial",
                    "evidence_type": "sample_or_reuse",
                    "confidence": 0.84,
                    "reason": "Chromaprint partial match found: \"Reference Track\" by Reference Artist around 0:20 - 1:20.",
                    "sources_checked": ["chromaprint", "internal approved catalog"],
                    "warnings": [],
                },
            }
        ]
    )

    assert decision["scan_status"] == "source_mismatch"
    assert decision["evidence"][0]["evidence_type"] == "sample_or_reuse"
    assert decision["risk_signals"][0]["provider"] == "chromaprint"
    assert decision["risk_signals"][0]["reason"].startswith("Chromaprint partial match")


def test_acrcloud_match_stays_pending_for_staff_rights_review(monkeypatch):
    release = {
        "id": "release-acrcloud-review",
        "title": "Matched Release",
        "status": "pending",
        "distribution_mode": "music",
        "tracks": [{"track_number": 1, "title": "Matched Track", "audio_path": "/tmp/matched.wav"}],
    }
    statuses = []

    class Releases:
        async def find_one(self, query, *_args, **_kwargs):
            return dict(release) if query.get("id") == release["id"] else None

    async def fake_set_state(_release_id, status, reason, details=None):
        statuses.append((status, reason, details))
        return True

    async def fake_scan(*_args, **_kwargs):
        return {
            "passed": False,
            "provider": "acrcloud",
            "scan_status": "source_mismatch",
            "confidence": 0.94,
            "reason": "ACRCloud match found.",
            "raw": {"match": {"title": "Reference Track", "artist": "Reference Artist"}},
        }

    monkeypatch.setattr(server, "db", SimpleNamespace(releases=Releases()))
    monkeypatch.setattr(server, "get_release_audio_targets", lambda _release: [{"track_number": 1, "title": "Matched Track", "audio_path": "/tmp/matched.wav"}])
    monkeypatch.setattr(server, "compute_audio_file_sha1", lambda _path: "hash-1")
    monkeypatch.setattr(server, "run_levenshtein_check", AsyncMock(return_value={"passed": True}))
    monkeypatch.setattr(server, "run_audio_source_scan", fake_scan)
    monkeypatch.setattr(server, "set_release_moderation_state", fake_set_state)

    asyncio.run(server.run_release_moderation_pipeline(release["id"]))

    assert [status for status, _reason, _details in statuses] == ["PROCESSING", "PENDING"]
    assert "staff rights review" in statuses[-1][1]
    assert statuses[-1][2]["acrcloud_match_detected"] is True


def test_build_release_moderation_insight_exposes_pipeline_evidence():
    release = {
        "distribution_mode": "music",
        "moderation_details": {
            "scan_decision": {
                "scan_status": "source_mismatch",
                "reason": "Chromaprint partial match found.",
                "confidence": 0.84,
                "sources_checked": ["chromaprint", "internal approved catalog"],
                "evidence": [
                    {
                        "track_number": 1,
                        "track_title": "Sampled Interlude",
                        "scan_status": "source_mismatch",
                        "provider": "chromaprint",
                        "match_type": "partial",
                        "evidence_type": "sample_or_reuse",
                        "confidence": 0.84,
                        "reason": "Chromaprint partial match found.",
                        "sources_checked": ["chromaprint", "internal approved catalog"],
                        "warnings": [],
                    }
                ],
            },
            "tracks": [
                {
                    "track_number": 1,
                    "title": "Sampled Interlude",
                    "acoustid": {
                        "passed": False,
                        "reason": "Chromaprint partial match found.",
                        "evidence_type": "sample_or_reuse",
                        "raw": {
                            "query": {"fingerprint": "abc123", "duration": 6.0},
                            "match": {
                                "track_title": "Reference Track",
                                "artist_text": "Reference Artist",
                                "release_title": "Reference Release",
                                "audio_path": "/secure/audio/reference-track.mp3",
                                "match_type": "partial",
                                "match_timeline": "0:20 - 1:20",
                                "score": 0.84,
                            },
                        },
                    },
                    "audio_qc": {"passed": True},
                }
            ],
        },
    }

    insight = server.build_release_moderation_insight(release)

    assert insight["source"] == "pipeline"
    assert insight["status"] == "source_mismatch"
    assert insight["evidence"][0]["evidence_type"] == "sample_or_reuse"
    assert insight["evidence_label"] == "Theft / reuse evidence trail"


def test_build_release_moderation_insight_does_not_hide_cross_track_flag_behind_auto_clear():
    release = {
        "distribution_mode": "music",
        "moderation_status": "FLAGGED",
        "moderation_details": {
            "scan_decision": {
                "scan_status": "auto_cleared",
                "reason": "Catalog source checks passed.",
                "confidence": 0.97,
                "sources_checked": ["internal approved catalog", "spotify"],
            },
            "cross_track_findings": ["Tracks 1 and 2 appear to contain duplicate audio."],
            "tracks": [],
        },
    }

    insight = server.build_release_moderation_insight(release)

    assert insight["source"] == "similarity"
    assert insight["status"] == "flagged"
    assert insight["findings"] == ["Tracks 1 and 2 appear to contain duplicate audio."]


def test_approve_release_allows_force_override(monkeypatch):
    class FakeReleases:
        def __init__(self):
            self.docs = {
                "release-1": {
                    "id": "release-1",
                    "title": "Test Release",
                    "moderation_status": "FLAGGED",
                    "moderation_reason": "Needs manual review.",
                    "user_id": "user-1",
                }
            }
            self.updated = []

        async def find_one(self, query, projection=None):
            return self.docs.get(query.get("id"))

        async def update_one(self, query, update):
            self.updated.append((query, update))

    fake_releases = FakeReleases()
    monkeypatch.setattr(server, "db", SimpleNamespace(releases=fake_releases))

    async def fake_get_current_user(request):
        return {"_id": "admin-1", "role": "owner"}

    monkeypatch.setattr(server, "get_current_user", fake_get_current_user)
    monkeypatch.setattr(server, "require_admin_panel_access", lambda user, area: None)

    async def fake_store_internal_approved_catalog_entries(release):
        return {"available": True}

    monkeypatch.setattr(server, "_store_internal_approved_catalog_entries", fake_store_internal_approved_catalog_entries)

    async def fake_background(_release):
        return None

    monkeypatch.setattr(server, "_store_chromaprint_catalog_entries_background", fake_background)

    async def fake_get_release_owner(release):
        return None

    monkeypatch.setattr(server, "get_release_owner", fake_get_release_owner)

    async def fake_ensure_release_in_store(release, source="release_status", actor=None):
        assert release["status"] == "approved"
        assert source == "release_approved"
        return None

    monkeypatch.setattr(server, "ensure_release_in_store", fake_ensure_release_in_store)

    result = asyncio.run(server.approve_release(
        "release-1",
        SimpleNamespace(
            checklist=sorted(server.RELEASE_APPROVAL_CHECKLIST_KEYS),
            internal_notes="",
        ),
        force=True,
    ))

    assert result["message"] == "Release approved"
    assert fake_releases.updated
    assert fake_releases.updated[0][1]["$set"]["status"] == "approved"
    assert fake_releases.updated[0][1]["$set"]["approval_override"] is True
    assert fake_releases.updated[0][1]["$push"]["moderation_history"]["approval_override"] is True


def test_ticket_ai_assist_prefers_gemini_when_configured(monkeypatch):
    class FakeResponse:
        def raise_for_status(self):
            return None

        def json(self):
            return {
                "candidates": [{
                    "content": {
                        "parts": [{"text": '{"summary":"Billing question needs a reply.","suggested_category":"billing","suggested_department":"billing","suggested_priority":"normal","suggested_status":"waiting_on_staff","confidence":"high","signal_notes":["Customer asked about a charge."],"missing_information":[],"recommended_actions":["Check the payment transaction."],"draft_replies":[{"label":"Request details","body":"Please share the checkout receipt ID so we can review this."}]}' }]
                    }
                }]
            }

    captured = {}

    def fake_post(url, **kwargs):
        captured["url"] = url
        captured.update(kwargs)
        return FakeResponse()

    monkeypatch.setenv("GEMINI_API_KEY", "test-gemini-key")
    monkeypatch.setenv("GEMINI_SUPPORT_AI_MODEL", "gemini-test-model")
    monkeypatch.delenv("ADMIN_SUPPORT_AI_PROVIDER", raising=False)
    monkeypatch.delenv("ADMIN_QUEUE_AI_PROVIDER", raising=False)
    monkeypatch.setattr(server.requests, "post", fake_post)

    result = asyncio.run(server.generate_ticket_ai_assist({
        "id": "ticket-1",
        "subject": "Payment question",
        "category": "billing",
        "status": "waiting_on_staff",
    }, []))

    assert result["provider"] == "gemini"
    assert result["model"] == "gemini-test-model"
    assert result["draft_replies"][0]["body"].startswith("Please share")
    assert captured["url"].endswith("/gemini-test-model:generateContent")
    assert captured["json"]["generationConfig"]["responseMimeType"] == "application/json"


def test_customer_ticket_ai_assist_returns_editable_gemini_suggestion(monkeypatch):
    class FakeResponse:
        def raise_for_status(self):
            return None

        def json(self):
            return {
                "candidates": [{
                    "content": {
                        "parts": [{"text": '{"suggested_subject":"Store delivery status question","suggested_message":"My release is not showing at the selected store. Please review the delivery status.","missing_information":["Store name","Release UPC"]}' }]
                    }
                }]
            }

    def fake_post(*_args, **_kwargs):
        return FakeResponse()

    monkeypatch.setenv("GEMINI_API_KEY", "test-gemini-key")
    monkeypatch.setenv("GEMINI_SUPPORT_AI_MODEL", "gemini-test-model")
    monkeypatch.setattr(server.requests, "post", fake_post)

    result = asyncio.run(server.generate_customer_ticket_ai_assist(
        {"_id": "user-1", "role": "artist"},
        server.SupportTicketAiAssistRequest(
            category="store_rejection",
            subject="store issue",
            message="my song is not on spotify",
        ),
    ))

    assert result["provider"] == "gemini"
    assert result["suggested_subject"] == "Store delivery status question"
    assert result["missing_information"] == ["Store name", "Release UPC"]


def test_build_export_artwork_url_uses_exact_stored_artwork_path(monkeypatch, tmp_path):
    artwork_dir = tmp_path / "uploads" / "artwork"
    artwork_dir.mkdir(parents=True)
    artwork_file = artwork_dir / "custom-cover.png"
    artwork_file.write_bytes(b"\x89PNG")

    monkeypatch.setattr(server, "PUBLIC_API_BASE_URL", "https://api.therecordbase.com")

    release = {
        "id": "release-1",
        "artwork_path": str(artwork_file),
    }

    assert server.build_export_artwork_url(release) == "https://api.therecordbase.com/uploads/artwork/custom-cover.png"


def test_build_export_artwork_url_uses_newest_candidate_when_path_missing(monkeypatch, tmp_path):
    artwork_dir = tmp_path / "uploads" / "artwork"
    artwork_dir.mkdir(parents=True)
    older_file = artwork_dir / "release-1_artwork.jpg"
    newer_file = artwork_dir / "release-1_artwork.png"
    older_file.write_bytes(b"old")
    newer_file.write_bytes(b"new")

    monkeypatch.setattr(server, "PUBLIC_API_BASE_URL", "https://api.therecordbase.com")
    monkeypatch.setattr(server, "ARTWORK_UPLOAD_DIR", artwork_dir)
    os.utime(older_file, (100, 100))
    os.utime(newer_file, (200, 200))

    assert server.build_export_artwork_url({"id": "release-1"}) == "https://api.therecordbase.com/uploads/artwork/release-1_artwork.png"


def test_marketing_broadcast_skips_ineligible_and_duplicate_emails(monkeypatch):
    captured = []

    class FakeCursor:
        def __init__(self, docs):
            self.docs = docs

        async def to_list(self, limit):
            return self.docs[:limit]

    class FakeUsersCollection:
        def __init__(self, docs):
            self.docs = docs

        def find(self, *args, **kwargs):
            return FakeCursor(self.docs)

    async def fake_send_notification_email(to_email, subject, html):
        captured.append((to_email, subject, html))
        return {"sent": True}

    fake_users = FakeUsersCollection([
        {"email": "Fan@One.com", "banned_at": None},
        {"email": "fan@one.com", "banned_at": None},
        {"email": "blocked@example.com", "banned_at": "2026-04-12T00:00:00+00:00"},
        {"email": "", "banned_at": None},
        {"email": "opted-out@one.com"},
        {"email": "OPTED-OUT@one.com", "privacy_marketing_emails": False},
        {"email": "unsubscribed@one.com", "marketing_unsubscribed_at": "2026-04-12T00:00:00+00:00"},
        {"email": "suppressed@one.com"},
        {"email": "demo@one.com", "is_demo_account": True},
    ])

    monkeypatch.setattr(server.db, "users", fake_users, raising=False)
    monkeypatch.setattr(server.db, "marketing_email_suppressions", FakeUsersCollection([
        {"email": "Suppressed@One.com"},
    ]), raising=False)
    monkeypatch.setattr(server, "send_notification_email", fake_send_notification_email)

    result = asyncio.run(server.send_marketing_broadcast(subject="Launch Day", body="Hello fans!\n\nThanks for being here."))

    assert result["recipient_count"] == 1
    assert result["sent_count"] == 1
    assert captured[0][0] == "fan@one.com"
    assert captured[0][1] == "Launch Day"
    assert "Thanks for being here." in captured[0][2]
    assert "/privacy-center" in captured[0][2]
    assert "Selah" not in captured[0][2]


def test_payment_receipt_sends_once_per_transaction(monkeypatch):
    captured = []

    class FakePaymentTransactionsCollection:
        def __init__(self, doc):
            self.doc = dict(doc)

        async def find_one_and_update(self, query, update, return_document=None):
            receipt_status = self.doc.get("receipt_email_status")
            if receipt_status not in {None, "failed"}:
                return None
            self.doc.update(update.get("$set", {}))
            return dict(self.doc)

        async def update_one(self, query, update):
            self.doc.update(update.get("$set", {}))

    class FakeUsersCollection:
        async def find_one(self, query, projection=None):
            return {"name": "Receipt Test User", "email": "recipient@example.com"}

    async def fake_send_notification_email(to_email, subject, html):
        captured.append((to_email, subject, html))
        return {"sent": True}

    fake_transaction = {
        "id": "txn_123",
        "user_id": "user_123",
        "user_email": "recipient@example.com",
        "amount_total": 1000,
        "currency": "usd",
        "purpose": "plan_subscription",
        "plan": "label",
        "payment_status": "paid",
        "created_at": "2026-04-22T00:00:00+00:00",
    }

    monkeypatch.setattr(server.db, "payment_transactions", FakePaymentTransactionsCollection(fake_transaction), raising=False)
    monkeypatch.setattr(server.db, "users", FakeUsersCollection(), raising=False)
    monkeypatch.setattr(server, "send_notification_email", fake_send_notification_email)

    asyncio.run(server.send_payment_receipt_email_for_transaction(fake_transaction))
    asyncio.run(server.send_payment_receipt_email_for_transaction(fake_transaction))

    assert len(captured) == 1
    assert captured[0][0] == "recipient@example.com"
    assert "Your receipt for Label Plan Subscription" in captured[0][1]
    assert "Receipt Test User" in captured[0][2]


def test_payment_receipt_uses_artist_plus_plan_name(monkeypatch):
    captured = []

    class FakePaymentTransactionsCollection:
        def __init__(self, doc):
            self.doc = dict(doc)

        async def find_one_and_update(self, query, update, return_document=None):
            receipt_status = self.doc.get("receipt_email_status")
            if receipt_status not in {None, "failed"}:
                return None
            self.doc.update(update.get("$set", {}))
            return dict(self.doc)

        async def update_one(self, query, update):
            self.doc.update(update.get("$set", {}))

    class FakeUsersCollection:
        async def find_one(self, query, projection=None):
            return {"name": "Artist Plus User", "email": "artistplus@example.com"}

    async def fake_send_notification_email(to_email, subject, html):
        captured.append((to_email, subject, html))
        return {"sent": True}

    fake_transaction = {
        "id": "txn_artist_plus",
        "user_id": "user_artist_plus",
        "user_email": "artistplus@example.com",
        "amount_total": 500,
        "currency": "usd",
        "purpose": "plan_subscription",
        "plan": "manager",
        "payment_status": "paid",
        "created_at": "2026-04-22T00:00:00+00:00",
    }

    monkeypatch.setattr(server.db, "payment_transactions", FakePaymentTransactionsCollection(fake_transaction), raising=False)
    monkeypatch.setattr(server.db, "users", FakeUsersCollection(), raising=False)
    monkeypatch.setattr(server, "send_notification_email", fake_send_notification_email)

    asyncio.run(server.send_payment_receipt_email_for_transaction(fake_transaction))

    assert len(captured) == 1
    assert captured[0][0] == "artistplus@example.com"
    assert "Your receipt for Artist+ Plan Subscription" in captured[0][1]
    assert "Artist+ Plan Subscription" in captured[0][2]


def test_build_fallback_receipt_line_items_uses_config_display_names():
    priority_display_name = server.PRIORITY_RELEASE_CONFIG["display_name"]
    cover_display_name = server.COVER_SONG_LICENSE_CONFIG["display_name"]

    items = server.build_fallback_receipt_line_items(
        {
            "purpose": "release_addons",
            "currency": "usd",
            "release_title": "Neon Nights",
            "selected_addons": ["priority_release", "cover_song_license"],
        }
    )

    descriptions = [item["description"] for item in items]
    amounts = {item["description"]: item["amount_total"] for item in items}

    assert f'{priority_display_name} for "Neon Nights"' in descriptions
    assert f'{cover_display_name} for "Neon Nights"' in descriptions
    assert amounts[f'{cover_display_name} for "Neon Nights"'] == 1899


def test_historical_cover_checkout_keeps_actual_legacy_amount():
    historical_transaction = {
        "purpose": "release_addons",
        "selected_addons": ["priority_release", "cover_song_license"],
        "priority_release_selected": True,
        "cover_song_license_selected": True,
        "amount_total": 1600,
    }

    assert server.get_priority_release_transaction_amount_cents(historical_transaction) == 100
    assert server.get_cover_song_license_transaction_amount_cents(historical_transaction) == 1500

    receipt_items = server.build_fallback_receipt_line_items(historical_transaction)
    assert [item["amount_total"] for item in receipt_items] == [100, 1500]


def test_cover_song_license_alert_sends_once_and_requests_filing(monkeypatch):
    captured = []

    class FakePaymentTransactionsCollection:
        def __init__(self, doc):
            self.doc = dict(doc)

        async def find_one_and_update(self, _query, update, return_document=None):
            if self.doc.get("cover_song_license_email_status") not in {None, "failed"}:
                return None
            original = dict(self.doc)
            self.doc.update(update.get("$set", {}))
            return original

        async def update_one(self, _query, update):
            self.doc.update(update.get("$set", {}))

    class FakeReleaseCollection:
        def __init__(self, doc):
            self.doc = dict(doc)

        async def find_one(self, query, *_args, **_kwargs):
            return dict(self.doc) if query.get("id") == self.doc["id"] else None

        async def update_one(self, _query, update):
            self.doc.update(update.get("$set", {}))

    async def fake_send_notification_email(to_email, subject, html):
        captured.append((to_email, subject, html))
        return {"sent": True}

    transaction = {
        "id": "txn-cover-alert",
        "release_id": "release-cover-alert",
        "release_title": "Cover Alert Song",
        "user_email": "artist@example.com",
        "amount_total": 1899,
    }
    payments = FakePaymentTransactionsCollection(transaction)
    releases = FakeReleaseCollection({
        "id": "release-cover-alert",
        "title": "Cover Alert Song",
        "primary_artists": ["Cover Artist"],
        "cover_song_license_paid_at": "2026-07-18T12:00:00+00:00",
    })

    monkeypatch.setattr(server, "db", SimpleNamespace(payment_transactions=payments, releases=releases))
    monkeypatch.setattr(server, "send_notification_email", fake_send_notification_email)

    asyncio.run(server.send_cover_song_license_alert_email_for_transaction(transaction))
    asyncio.run(server.send_cover_song_license_alert_email_for_transaction(transaction))

    assert len(captured) == 1
    assert captured[0][0] == server.COVER_SONG_LICENSE_CONFIG["alert_email"]
    assert "Start cover song licensing" in captured[0][1]
    assert "Start filing the mechanical license" in captured[0][2]
    assert "$18.99 USD" in captured[0][2]
    assert payments.doc["cover_song_license_email_status"] == "sent"
    assert releases.doc["cover_song_license_admin_notified_at"]


def test_send_trial_offer_email_uses_artist_plus_plan_name(monkeypatch):
    captured = {}

    async def fake_send_notification_email(to_email, subject, html):
        captured["to_email"] = to_email
        captured["subject"] = subject
        captured["html"] = html
        return {"sent": True}

    monkeypatch.setattr(server, "send_notification_email", fake_send_notification_email)

    result = asyncio.run(
        server.send_trial_offer_email(
            to_email="artistplus@example.com",
            user_name="Artist Plus User",
            plan="manager",
            billing_url="https://therecordbase.com/billing",
            expires_at="2026-05-12T00:00:00+00:00",
        )
    )

    assert result == {"sent": True}
    assert captured["to_email"] == "artistplus@example.com"
    assert "Artist+" in captured["subject"]
    assert "Manager" not in captured["subject"]
    assert "Artist+" in captured["html"]


def test_safe_career_application_email_swallows_mail_errors(monkeypatch):
    async def boom(*args, **kwargs):
        raise RuntimeError("mail down")

    monkeypatch.setattr(server, "send_career_application_status_email", boom)

    result = asyncio.run(
        server.send_career_application_status_email_safe(
            to_email="test@example.com",
            application={"id": "app-1"},
            status="submitted",
        )
    )

    assert result is None


def test_generate_career_listing_draft_falls_back_when_ai_disabled(monkeypatch):
    monkeypatch.delenv("OPENAI_API_KEY", raising=False)
    monkeypatch.delenv("ADMIN_CAREERS_AI_MODEL", raising=False)
    monkeypatch.delenv("ADMIN_QUEUE_AI_MODEL", raising=False)

    result = asyncio.run(
        server.generate_career_listing_draft(
            {
                "title": "Artist Relations Manager",
                "department": "Operations",
                "location": "Remote",
                "employment_type": "full-time",
                "summary": "",
                "description": "",
                "responsibilities_text": "Own releases\nCoordinate ops",
                "requirements_text": "Communication\nOrganization",
                "salary_range": "$60k-$80k",
            }
        )
    )

    draft = result["career_listing_draft"]
    assert result["career_listing_ai_provider"] == "fallback"
    assert draft["title"] == "Artist Relations Manager"
    assert draft["responsibilities"] == ["Own releases", "Coordinate ops"]
    assert draft["requirements"] == ["Communication", "Organization"]


def test_build_career_listing_ai_source_includes_prompt():
    source = server.build_career_listing_ai_source(
        {
            "title": "Artist Relations Manager",
            "department": "Operations",
            "location": "Remote",
            "employment_type": "full-time",
            "summary": "Short summary",
            "description": "Longer description",
            "responsibilities_text": "Own releases\nCoordinate ops",
            "requirements_text": "Communication\nOrganization",
            "salary_range": "$60k-$80k",
            "prompt": "Make this more strategic and senior.",
        }
    )

    assert source["prompt"] == "Make this more strategic and senior."
    assert source["responsibilities"] == ["Own releases", "Coordinate ops"]


def test_build_career_listing_ai_fallback_uses_prompt_when_fields_are_blank():
    draft = server.build_career_listing_ai_fallback(
        {
            "title": "",
            "department": "",
            "location": "",
            "employment_type": "",
            "summary": "",
            "description": "",
            "responsibilities": [],
            "requirements": [],
            "salary_range": None,
            "prompt": "Create a remote artist relations role focused on release coordination and clear communication.",
        }
    )

    assert draft["title"] == "Artist Relations Manager"
    assert draft["department"] == "Artist Relations"
    assert "artist relations" in draft["summary"].lower() or "release" in draft["summary"].lower()
    assert "artist relations" in draft["description"].lower() or "release" in draft["description"].lower()


def test_normalize_career_listing_prompt_and_role_hint():
    normalized = server.normalize_career_listing_prompt(
        "Write me a prompt to generate a listing for our New CCO (Chief Compliance Officer)"
    )
    role_hint = server.extract_career_role_hint(
        "Write me a prompt to generate a listing for our New CCO (Chief Compliance Officer)"
    )

    assert "prompt" not in normalized.lower()
    assert "listing" in normalized.lower()
    assert role_hint["title"] == "Chief Compliance Officer"
    assert role_hint["department"] == "Compliance"


def test_build_career_listing_ai_fallback_uses_role_specific_templates():
    draft = server.build_career_listing_ai_fallback(
        {
            "title": "",
            "department": "",
            "location": "",
            "employment_type": "",
            "summary": "",
            "description": "",
            "responsibilities": [],
            "requirements": [],
            "salary_range": None,
            "prompt": "Create a listing for our new CCO (Chief Compliance Officer).",
        }
    )

    assert draft["title"] == "Chief Compliance Officer"
    assert draft["department"] == "Compliance"
    assert any("copyright" in item.lower() or "compliance" in item.lower() for item in draft["responsibilities"])


def test_ensure_career_listing_description_expands_short_copy():
    source = {
        "title": "",
        "department": "",
        "prompt": "Create a Chief Compliance Officer role. This person will be going through songs, approving them, and making sure all the songs look good.",
        "summary": "",
        "description": "",
    }
    draft = {
        "title": "Chief Compliance Officer",
        "department": "Compliance",
        "summary": "Short summary",
        "description": "Too short.",
    }

    description = server.ensure_career_listing_description(source, draft)

    assert len(description.split()) >= 45
    assert "songs" in description.lower()
    assert "approv" in description.lower() or "review" in description.lower()


def test_create_plan_inquiry_allows_anonymous_submission(monkeypatch):
    class FakePartnerApplications:
        def __init__(self):
            self.inserted_docs = []
            self.queries = []

        async def find_one(self, query):
            self.queries.append(query)
            return None

        async def insert_one(self, doc):
            self.inserted_docs.append(doc)

    fake_partner_applications = FakePartnerApplications()
    monkeypatch.setattr(server.db, "partner_applications", fake_partner_applications)

    inquiry = server.PlanInquiryCreate(
        plan_type="enterprise",
        company_name="The Record Base",
        website="https://example.com",
        team_size=5,
        roster_size=20,
        monthly_listeners=100000,
        instagram="@recordbase",
        spotify="spotify:artist:123",
        youtube="https://youtube.com/@recordbase",
        description="Need a tailored workflow.",
    )

    result = asyncio.run(server.create_plan_inquiry(None, inquiry))

    assert result["plan_type"] == "enterprise"
    assert result["user_id"] is None
    assert result["user_name"] == "Anonymous"
    assert fake_partner_applications.inserted_docs[0]["plan_type"] == "enterprise"


def test_create_enterprise_plan_inquiry_persists_application_fields(monkeypatch):
    class FakePartnerApplications:
        def __init__(self):
            self.inserted_docs = []

        async def find_one(self, query):
            return None

        async def insert_one(self, doc):
            self.inserted_docs.append(doc)

    fake_partner_applications = FakePartnerApplications()
    monkeypatch.setattr(server.db, "partner_applications", fake_partner_applications)

    user = {
        "_id": server.ObjectId("507f1f77bcf86cd799439011"),
        "email": "enterprise@example.com",
        "name": "Enterprise Lead",
    }
    inquiry = server.PlanInquiryCreate(
        plan_type="enterprise",
        company_name="The Record Base",
        website="https://example.com",
        primary_genre="Hip-Hop",
        top_artist_link="https://spotify.com/artist/abc",
        catalog_size=42,
        team_size=5,
        roster_size=20,
        seat_count=12,
        seat_contacts=[
            {"role": "Primary Admin", "name": "Jane One", "email": "jane1@example.com"},
            {"role": "Second Admin", "name": "Jane Two", "email": "jane2@example.com"},
            {"role": "Seat 3", "name": "Jane Three", "email": "jane3@example.com"},
        ],
        terms_accepted=True,
        description="Need white-label onboarding and migration help.",
    )

    result = asyncio.run(server.create_plan_inquiry(user, inquiry))

    assert result["plan_type"] == "enterprise"
    assert result["user_id"] == str(user["_id"])
    assert fake_partner_applications.inserted_docs[0]["primary_genre"] == "Hip-Hop"
    assert fake_partner_applications.inserted_docs[0]["top_artist_link"] == "https://spotify.com/artist/abc"
    assert fake_partner_applications.inserted_docs[0]["catalog_size"] == 42
    assert fake_partner_applications.inserted_docs[0]["seat_count"] == 12
    assert fake_partner_applications.inserted_docs[0]["seat_contacts"][0]["email"] == "jane1@example.com"
    assert fake_partner_applications.inserted_docs[0]["terms_accepted"] is True


def test_create_enterprise_demo_inquiry_uses_contact_identity(monkeypatch):
    class FakePartnerApplications:
        def __init__(self):
            self.inserted_docs = []

        async def find_one(self, query):
            return None

        async def insert_one(self, doc):
            self.inserted_docs.append(doc)

    fake_partner_applications = FakePartnerApplications()
    monkeypatch.setattr(server.db, "partner_applications", fake_partner_applications)

    inquiry = server.PlanInquiryCreate(
        plan_type="enterprise",
        intake_type="demo",
        company_name="Mennenga Records",
        contact_name="Jake Mennenga",
        contact_email="jake@example.com",
        contact_phone="801-477-0159",
        contact_role="Founder",
        description="Need to book a demo for migration.",
    )

    result = asyncio.run(server.create_plan_inquiry(None, inquiry))

    assert result["plan_type"] == "enterprise"
    assert result["user_email"] == "jake@example.com"
    assert result["user_name"] == "Jake Mennenga"
    assert fake_partner_applications.inserted_docs[0]["intake_type"] == "demo"
    assert fake_partner_applications.inserted_docs[0]["contact_phone"] == "801-477-0159"


def test_serialize_partner_application_converts_object_ids():
    application = {
        "_id": server.ObjectId("507f1f77bcf86cd799439012"),
        "user_id": server.ObjectId("507f1f77bcf86cd799439013"),
        "status": "pending",
    }

    serialized = server.serialize_partner_application(application)

    assert serialized["_id"] == "507f1f77bcf86cd799439012"
    assert serialized["user_id"] == "507f1f77bcf86cd799439013"
    assert serialized["status"] == "pending"


def test_serialize_label_site_builds_public_url_and_orders_entries():
    site = {
        "slug": "holyhouserecords",
        "label_name": "Holy House Records",
        "active": True,
        "white_label_signups_enabled": False,
        "owner_user_id": server.ObjectId("507f1f77bcf86cd799439014"),
        "owner_team_id": server.ObjectId("507f1f77bcf86cd799439015"),
        "staff": [
            {"name": "Jordan", "title": "A&R", "order_index": 2},
            {"name": "Alex", "title": "CEO", "order_index": 1},
        ],
        "artists": [
            {"name": "Night Bloom", "headline": "Dream-pop duo", "order_index": 2},
            {"name": "Skyline", "headline": "Pop artist", "order_index": 1},
        ],
    }

    serialized = server.serialize_label_site(site)

    assert serialized["public_url"].endswith("/holyhouserecords")
    assert serialized["owner_user_id"] == "507f1f77bcf86cd799439014"
    assert serialized["owner_team_id"] == "507f1f77bcf86cd799439015"
    assert serialized["white_label_signups_enabled"] is False
    assert [item["name"] for item in serialized["staff"]] == ["Alex", "Jordan"]
    assert [item["name"] for item in serialized["artists"]] == ["Skyline", "Night Bloom"]


def test_serialize_artist_site_builds_public_url_and_normalizes_status():
    site = {
        "slug": "artistname",
        "artist_name": "Artist Name",
        "payment_status": "PAID",
        "active": 1,
        "owner_user_id": server.ObjectId("507f1f77bcf86cd799439016"),
    }

    serialized = server.serialize_artist_site(site)

    assert serialized["public_url"].endswith("/artistname")
    assert serialized["payment_status"] == "paid"
    assert serialized["active"] is True
    assert serialized["owner_user_id"] == "507f1f77bcf86cd799439016"


def test_sourceaudio_claims_request_falls_back_when_configured_endpoint_is_empty(monkeypatch):
    calls = []

    async def fake_sourceaudio_request(endpoint, payload):
        calls.append((endpoint, payload))
        if endpoint == "/api/contentid/claim":
            return {"claim": [], "res": {"count": 0}}
        if endpoint == "/api/contentid/claims":
            return {
                "claim": {
                    "claim_id": "claim-1",
                    "video_id": "video-1",
                    "channel_id": "channel-1",
                    "track_id": 7640946,
                    "released": 0,
                },
                "res": {"count": 1},
            }
        raise AssertionError(f"Unexpected endpoint {endpoint}")

    monkeypatch.setattr(server, "SOURCEAUDIO_CLAIMS_ENDPOINT", "/api/contentid/claim")
    monkeypatch.setattr(server, "sourceaudio_request", fake_sourceaudio_request)

    result = asyncio.run(server.sourceaudio_claims_request({"track_id": 7640946}))

    assert [endpoint for endpoint, _payload in calls] == ["/api/contentid/claim", "/api/contentid/claims"]
    assert calls[0][1] == {"track_id": 7640946}
    assert result["claim"] == result["claims"]
    assert result["claim"][0]["claim_id"] == "claim-1"


def test_sourceaudio_claim_helpers_keep_claim_ids_separate_from_import_ids():
    assert server._sourceaudio_upload_id_from_response({"upload_id": 51223}) == "51223"
    assert server._sourceaudio_claim_ids_from_value("claim-1, claim-2; claim-1") == ["claim-1", "claim-2"]

    serialized = server.serialize_youtube_resolution_case({
        "id": "case-1",
        "type": "application",
        "status": "SOURCEAUDIO_SUBMITTED",
        "sourceaudio_track_id": "51223",
        "sourceaudio_import_job_id": "job-1",
        "sourceaudio_claim_ids": ["real-claim-1"],
        "sourceaudio_claims": [{"claim_id": "real-claim-1", "video_id": "video-1"}],
    })

    assert serialized["sourceaudio_track_id"] == "51223"
    assert serialized["sourceaudio_import_job_id"] == "job-1"
    assert serialized["sourceaudio_claim_ids"] == ["real-claim-1"]
    assert serialized["sourceaudio_claims"][0]["claim_id"] == "real-claim-1"


def test_release_update_is_split_only_allows_unchanged_full_payload():
    existing_release = {
        "title": "Night Run",
        "genre": "Hip-Hop/Rap",
        "language": "English",
        "release_date": "2026-06-01",
        "collaborator_splits": [],
        "owner_split_percent": 100,
        "tracks": [{"title": "Night Run", "track_number": 1, "audio_path": "uploads/audio.wav"}],
    }
    update_dict = {
        "title": "Night Run",
        "genre": "Hip-Hop/Rap",
        "language": "English",
        "release_date": "2026-06-01",
        "collaborator_splits": [{"email": "producer@example.com", "share_percent": 10}],
        "owner_split_percent": 90,
        "tracks": [{"title": "Night Run", "track_number": 1, "audio_path": "uploads/audio.wav"}],
        "updated_at": "2026-05-17T19:30:00+00:00",
    }

    assert server.release_update_is_split_only(update_dict, existing_release) is True


def test_release_update_is_split_only_rejects_metadata_changes():
    existing_release = {
        "title": "Night Run",
        "genre": "Hip-Hop/Rap",
        "collaborator_splits": [],
        "owner_split_percent": 100,
    }
    update_dict = {
        "title": "Night Run Deluxe",
        "genre": "Hip-Hop/Rap",
        "collaborator_splits": [{"email": "producer@example.com", "share_percent": 10}],
        "owner_split_percent": 90,
        "updated_at": "2026-05-17T19:30:00+00:00",
    }

    assert server.release_update_is_split_only(update_dict, existing_release) is False


def test_trb_public_base_url_normalizes_api_path_and_dead_api_subdomain():
    assert server._normalize_trb_public_base_url("https://therecordbase.com/api") == "https://therecordbase.com"
    assert server._normalize_trb_public_base_url("https://api.therecordbase.com") == "https://therecordbase.com"
    assert server._normalize_trb_public_base_url("https://admin.therecordbase.com") == "https://therecordbase.com"


def test_toolost_production_routes_are_exposed_in_openapi():
    paths = server.app.openapi().get("paths", {})
    expected = {
        "/api/admin/toolost/status": {"GET"},
        "/api/admin/toolost/authorize-url": {"GET"},
        "/api/admin/toolost/refresh": {"POST"},
        "/api/admin/toolost/test-me": {"POST"},
        "/api/admin/toolost/releases/{release_id}/export": {"POST"},
    }
    missing = []
    for path, methods in expected.items():
        available = {method.upper() for method in paths.get(path, {}).keys()}
        if not methods.issubset(available):
            missing.append((path, sorted(methods - available)))
    assert not missing, f"Too Lost production routes missing from OpenAPI: {missing}"


def test_toolost_metadata_payload_matches_production_contract(monkeypatch):
    monkeypatch.setattr(server, "build_export_artwork_url", lambda _release: "https://cdn.example.com/artwork.jpg")
    payload = server.build_toolost_metadata_payload({
        "title": "Midnight Echoes",
        "genre": "Alternative/Gothic",
        "secondary_genre": "Alternative/Grunge",
        "language": "English",
        "release_date": "2026-04-04",
        "release_time": "05:55",
        "label_name": "Too Lost Records",
        "p_line": "℗ 2026 Too Lost Records",
        "c_line": "© 2026 Too Lost Records",
        "upc": "123456789012",
        "primary_artists": ["Nova Waves"],
        "featured_artists": ["Guest Artist"],
        "tracks": [{"title": "Midnight Echoes"}],
    })

    assert payload["type"] == "Single"
    assert payload["primaryGenre"] == "Alternative/Gothic"
    assert payload["language"] == "en"
    assert payload["releaseDate"] == "2026-04-04"
    assert "originalReleaseDate" not in payload
    assert payload["cYear"] == 2026
    assert payload["cLine"] == "2026 Too Lost Records"
    assert payload["pYear"] == 2026
    assert payload["pLine"] == "2026 Too Lost Records"
    assert payload["upc"] == "123456789012"
    assert payload["coverUrl"] == "https://cdn.example.com/artwork.jpg"
    assert payload["participants"] == [
        {"name": "Nova Waves", "role": ["primary"]},
    ]


def test_toolost_metadata_preserves_separate_copyright_years_for_transfer(monkeypatch):
    monkeypatch.setattr(server, "build_export_artwork_url", lambda _release: None)
    payload = server.build_toolost_metadata_payload({
        "title": "River Lights",
        "genre": "Afrobeats",
        "language": "English",
        "release_date": "2026-12-04",
        "original_release_date": "2024-06-14",
        "p_line": "℗ 2024 Original Master Owner",
        "c_line": "© 2025 Publishing Owner",
        "tracks": [{"title": "River Lights"}],
    })
    assert payload["pYear"] == 2024
    assert payload["cYear"] == 2025
    assert payload["pLine"] == "2024 Original Master Owner"
    assert payload["cLine"] == "2025 Publishing Owner"


def test_toolost_metadata_only_includes_an_original_release_date_when_provided(monkeypatch):
    monkeypatch.setattr(server, "build_export_artwork_url", lambda _release: "https://cdn.example.com/artwork.jpg")

    payload = server.build_toolost_metadata_payload({
        "title": "Midnight Echoes",
        "genre": "Alternative/Gothic",
        "language": "English",
        "release_date": "2026-04-04",
        "original_release_date": "2025-04-04",
        "label_name": "Too Lost Records",
        "primary_artists": ["Nova Waves"],
        "tracks": [{"title": "Midnight Echoes"}],
    })

    assert payload["releaseDate"] == "2026-04-04"
    assert payload["originalReleaseDate"] == "2025-04-04"


@pytest.mark.parametrize("placeholder", ["HOLYHOUSERECORDS", "TRB-123", "12345", ""])
def test_toolost_metadata_omits_non_provider_upc_and_keeps_all_other_fields(monkeypatch, placeholder):
    monkeypatch.setattr(server, "build_export_artwork_url", lambda _release: "https://therecordbase.com/uploads/artwork.jpg")

    payload = server.build_toolost_metadata_payload({
        "title": "Slow Down",
        "genre": "Hip-Hop/Rap",
        "secondary_genre": "Spiritual/Christian",
        "language": "English",
        "release_date": "2026-07-20",
        "label_name": "CMG",
        "c_line": "2026 Holy House Records",
        "p_line": "2026 Holy House Records",
        "upc": placeholder,
        "primary_artists": ["JorWaykin"],
        "tracks": [{"title": "Slow Down"}],
    })

    assert "upc" not in payload
    assert payload["releaseDate"] == "2026-07-20"
    assert payload["primaryGenre"] == "Hip-Hop/Rap"
    assert payload["secondaryGenre"] == "Spiritual/Christian"
    assert payload["language"] == "en"
    assert payload["cLine"] == "2026 Holy House Records"
    assert payload["pLine"] == "2026 Holy House Records"
    assert payload["coverUrl"] == "https://therecordbase.com/uploads/artwork.jpg"


@pytest.mark.parametrize("value", ["HOLYHOUSERECORDS", "123ABC789012", "123-456-789-012"])
def test_upc_write_validation_rejects_letters_and_separators(value):
    with pytest.raises(server.HTTPException) as exc_info:
        server.validate_upc_input(value)

    assert exc_info.value.status_code == 422
    assert exc_info.value.detail == "UPC can contain numbers only"


@pytest.mark.parametrize("value", ["12345678", "123456789012", "1234567890123", "12345678901234"])
def test_upc_write_validation_accepts_supported_numeric_lengths(value):
    assert server.validate_upc_input(value) == value


def test_upc_write_validation_allows_blank_for_provider_assignment():
    assert server.validate_upc_input("") == ""
    assert server.validate_upc_input(None) == ""


def test_toolost_metadata_payload_preserves_release_format_timezone_license_and_instrumental(monkeypatch):
    monkeypatch.setattr(server, "build_export_artwork_url", lambda _release: "https://cdn.example.com/compilation.jpg")
    payload = server.build_toolost_metadata_payload({
        "title": "Instrumental Collection",
        "release_format": "Compilation",
        "genre": "Classical",
        "language": "English",
        "is_instrumental": True,
        "release_date": "2026-10-10",
        "release_time": "09:45",
        "release_timezone": "America/Denver",
        "license_type": "Creative Commons",
        "license_info": "CC BY 4.0",
        "primary_artists": ["Score Artist"],
        "tracks": [{"title": "Movement One"}],
    })

    assert payload["type"] == "Compilation"
    assert payload["language"] == "zxx"
    assert payload["releaseTime"] == "09:45"
    assert payload["timeZone"] == "America/Denver"
    assert payload["licenseType"] == "Creative Commons"
    assert payload["licenseInfo"] == "CC BY 4.0"


def test_toolost_track_payload_uses_uploaded_file_key_and_writers():
    payload = server.build_toolost_track_payload(
        {
            "title": "Midnight Echoes",
            "language": "English",
            "primary_artists": ["Nova Waves"],
            "songwriter_names": ["John Doe"],
        },
        {"title": "Track One", "isrc": "USABC1234567", "track_number": 1},
        "external/tracks/v1/releases/73518/audio/file.flac",
        1,
    )

    assert payload["audioFileKey"] == "external/tracks/v1/releases/73518/audio/file.flac"
    assert payload["isrc"] == "USABC1234567"
    assert payload["artists"] == [{"name": "Nova Waves", "role": ["primary"]}]
    assert payload["writers"] == [{
        "name": "John Doe",
        "role": ["composer"],
    }]


def test_toolost_track_payload_includes_provider_ai_assistance_details():
    payload = server.build_toolost_track_payload(
        {
            "id": "release-ai-1",
            "language": "English",
            "primary_artists": ["AI Artist"],
            "songwriter_names": ["Writer One"],
            "ai_usage": "ai_assisted",
            "ai_tool": "Suno",
            "ai_plan": "Paid commercial plan",
            "ai_generated_vocals": True,
            "lyrics_origin": "human_ai_assisted",
        },
        {"title": "Assisted Track", "ai_usage": "ai_assisted", "audio_path": "uploads/audio/assisted.flac"},
        "tracks/assisted.flac",
        1,
    )

    assert payload["aiAssisted"] is True
    assert "aiAssistanceDetails" in payload
    assert "Tool: Suno" in payload["aiAssistanceDetails"]
    assert "Plan or license: Paid commercial plan" in payload["aiAssistanceDetails"]
    assert payload["aiAssistedFileUrl"].endswith("/uploads/audio/assisted.flac")


def test_toolost_one_track_release_title_matches_track_title_for_provider():
    release = {
        "title": "LOVE BOT FUNK",
        "tracks": [{"title": "LOVE BOT FUNK (Editors Version)"}],
    }

    assert server.build_toolost_release_title(release) == "LOVE BOT FUNK (Editors Version)"
    assert server.build_toolost_metadata_payload(release)["title"] == "LOVE BOT FUNK (Editors Version)"


def test_suno_free_plan_is_marked_for_automatic_rejection():
    normalized = server.normalize_release_ai_disclosure({
        "ai_usage": "ai_generated",
        "ai_tool": "Suno",
        "ai_plan": "suno_free_basic",
        "ai_generated_vocals": True,
        "lyrics_origin": "ai",
    }, 0)

    assert normalized["ai_policy_auto_reject"] is True
    release = {"tracks": [{"track_number": 1, **normalized}]}
    assert server.has_suno_free_ai_plan(release) is True
    assert "non-commercial" in server.suno_free_plan_rejection_details(release)["reason"]


def test_toolost_track_payload_attaches_documented_dolby_file_key():
    payload = server.build_toolost_track_payload(
        {
            "language": "English",
            "primary_artists": ["Atmos Artist"],
            "songwriter_names": ["Atmos Writer"],
        },
        {"title": "Spatial Track"},
        "external/tracks/v1/releases/73518/audio/stereo.flac",
        1,
        dolby_file_key="external/tracks/v1/releases/73518/dolby/spatial.flac",
    )

    assert payload["audioFileKey"].endswith("/audio/stereo.flac")
    assert payload["dolbyFileKey"].endswith("/dolby/spatial.flac")


def test_prepare_toolost_dolby_flac_preserves_channels_and_48khz(monkeypatch, tmp_path):
    source_path = tmp_path / "source-atmos.wav"
    source_path.write_bytes(b"fake-adm-bwf")
    command_args = []

    async def run_command(*args):
        command_args.extend(args)
        Path(args[-1]).write_bytes(b"fake-dolby-flac")
        return {"returncode": 0, "stdout": "", "stderr": ""}

    monkeypatch.setattr(server, "resolve_track_atmos_path", lambda *_args: str(source_path))
    monkeypatch.setattr(server, "resolve_media_binary", lambda *_args: "/usr/bin/ffmpeg")
    monkeypatch.setattr(server, "run_media_command", run_command)

    output_path = asyncio.run(server.prepare_toolost_dolby_flac(
        {"id": f"dolby-preparation-{tmp_path.name}"},
        {"atmos_qc_status": "passed"},
        1,
    ))

    assert output_path.suffix == ".flac"
    assert output_path.read_bytes() == b"fake-dolby-flac"
    assert command_args[command_args.index("-ar") + 1] == "48000"
    assert "-ac" not in command_args


def test_toolost_writer_payload_keeps_middle_names_with_first_name():
    payload = server.build_toolost_track_payload(
        {
            "language": "English",
            "primary_artists": ["Legal Name Artist"],
            "songwriter_names": ["Jacob Charles McGown"],
        },
        {"title": "Full Legal Name"},
        "tracks/legal-name.flac",
        1,
    )

    assert payload["writers"] == [{
        "name": "Jacob Charles McGown",
        "role": ["composer"],
    }]


def test_toolost_writer_payload_uses_a_as_mononym_last_name_fallback():
    payload = server.build_toolost_track_payload(
        {
            "language": "English",
            "primary_artists": ["Mononym Artist"],
            "songwriter_names": ["S-I-L-V-E-R"],
        },
        {"title": "Mononym Writer"},
        "tracks/mononym.flac",
        1,
    )

    assert payload["writers"] == [{
        "name": "S-I-L-V-E-R A",
        "role": ["composer"],
    }]


def test_toolost_track_payload_supports_version_zxx_tiktok_explicit_false_and_clean():
    payload = server.build_toolost_track_payload(
        {
            "language": "English",
            "explicit": True,
            "primary_artists": ["Instrumental Artist"],
            "songwriter_names": ["Writer One"],
        },
        {
            "title": "Clean Instrumental",
            "version": "Radio Edit",
            "isrc": "USABC1234567",
            "is_instrumental": True,
            "is_explicit": False,
            "clean_version": True,
            "tiktok_start_time": "01:05",
        },
        "tracks/clean-instrumental.flac",
        1,
    )

    assert payload["version"] == "Radio Edit"
    assert payload["language"] == "zxx"
    assert payload["tiktokStartTime"] == "01:05"
    assert payload["isrc"] == "USABC1234567"
    assert payload["lyrics"] == {"explicit": False, "cleanVersion": True}


def test_release_metadata_and_track_normalization_round_trip_new_upload_fields():
    release = server.ReleaseCreate(
        title="Metadata Round Trip",
        release_format="Compilation",
        release_timezone="America/Denver",
        preorder_date="2026-10-01",
        release_version="Deluxe",
        license_type="Creative Commons",
        license_info="CC BY 4.0",
        territories=["US", "CA"],
        is_instrumental=True,
        genre="Classical",
        language="English",
        release_date="2026-10-10",
        primary_artists=[{"name": "Round Trip Artist"}],
        submitter_review_notes="Please verify the alternate masters.",
        tracks=[{
            "title": "Round Trip Track",
            "version": "Extended Mix",
            "isrc": "USABC1234567",
            "iswc": "T1234567890",
            "tiktok_start_time": "1:05",
            "is_instrumental": True,
            "is_explicit": False,
            "clean_version": True,
            "lyrics": "Stored locally but not sent as an unsupported provider key.",
            "apple_digital_master_email": "engineer@example.com",
        }],
    )
    tracks = server.normalize_release_tracks(
        release,
        genre=release.genre,
        language=release.language,
        primary_artists=release.primary_artists,
    )

    assert release.release_format == "Compilation"
    assert release.release_timezone == "America/Denver"
    assert release.territories == ["US", "CA"]
    assert release.submitter_review_notes == "Please verify the alternate masters."
    assert tracks[0]["version"] == "Extended Mix"
    assert tracks[0]["isrc"] == "USABC1234567"
    assert tracks[0]["iswc"] == "T1234567890"
    assert tracks[0]["tiktok_start_time"] == "01:05"
    assert tracks[0]["language"] == "Instrumental"
    assert tracks[0]["is_instrumental"] is True
    assert tracks[0]["is_explicit"] is False
    assert tracks[0]["clean_version"] is True
    assert tracks[0]["lyrics"].startswith("Stored locally")
    assert tracks[0]["apple_digital_master_email"] == "engineer@example.com"
    assert tracks[0]["instrumental_alternate_path"] is None
    assert tracks[0]["apple_digital_master_path"] is None


def test_catalog_migration_creates_an_editable_transfer_draft_without_catalog_lookup(monkeypatch):
    user = {"_id": "artist-1", "role": "artist", "email": "artist@example.com"}
    find_one = AsyncMock(return_value=None)
    create_release = AsyncMock(return_value={"id": "migration-1", "message": "Release created"})
    monkeypatch.setattr(server, "db", SimpleNamespace(releases=SimpleNamespace(find_one=find_one)))
    monkeypatch.setattr(server, "get_current_user", AsyncMock(return_value=user))
    monkeypatch.setattr(server, "require_signup_age_verified", lambda *_args, **_kwargs: None)
    monkeypatch.setattr(server, "require_not_manual_review", lambda *_args, **_kwargs: None)
    monkeypatch.setattr(server, "create_release_for_user", create_release)

    payload = server.CatalogMigrationCreate(
        current_distributor="Current Distributor",
        release_title="Existing Album",
        primary_artist="Migration Artist",
        release_format="Album",
        genre="Rock",
        language="English",
        target_release_date="2026-10-01",
        original_release_date="2024-05-10",
        upc="123456789012",
        source_release_url="https://example.com/existing-release",
        tracks=[
            server.CatalogMigrationTrackCreate(title="Track One", isrc="US-ABC-12-34567"),
            server.CatalogMigrationTrackCreate(title="Track Two", isrc="USABC1234568", is_explicit=True),
        ],
    )

    result = asyncio.run(server.create_catalog_migration(payload, SimpleNamespace()))

    assert result == {
        "id": "migration-1",
        "message": "Catalog migration draft created",
        "catalog_migration": True,
    }
    create_release.assert_awaited_once()
    release_data = create_release.await_args.args[0]
    assert release_data.save_as_draft is True
    assert release_data.is_transfer is True
    assert release_data.import_source == "catalog_migration"
    assert release_data.original_upc == "123456789012"
    assert release_data.original_isrc == "USABC1234567"
    assert release_data.spotify_uri is None
    assert release_data.apple_uri is None
    assert [track["isrc"] for track in release_data.tracks] == ["USABC1234567", "USABC1234568"]
    assert all(track["primary_artists"][0]["name"] == "Migration Artist" for track in release_data.tracks)
    extra_fields = create_release.await_args.kwargs["extra_fields"]
    assert extra_fields["is_catalog_migration"] is True
    assert extra_fields["catalog_migration_status"] == "draft_needs_assets"
    assert extra_fields["catalog_migration_source_url"] == "https://example.com/existing-release"


def test_catalog_migration_rejects_an_existing_migration_for_the_same_upc(monkeypatch):
    user = {"_id": "artist-1", "role": "artist", "email": "artist@example.com"}
    monkeypatch.setattr(
        server,
        "db",
        SimpleNamespace(releases=SimpleNamespace(find_one=AsyncMock(return_value={"id": "existing", "title": "Already Moving"}))),
    )
    monkeypatch.setattr(server, "get_current_user", AsyncMock(return_value=user))
    monkeypatch.setattr(server, "require_signup_age_verified", lambda *_args, **_kwargs: None)
    monkeypatch.setattr(server, "require_not_manual_review", lambda *_args, **_kwargs: None)

    payload = server.CatalogMigrationCreate(
        current_distributor="Current Distributor",
        release_title="Existing Single",
        primary_artist="Migration Artist",
        release_format="Single",
        genre="Pop",
        language="English",
        target_release_date="2026-10-01",
        original_release_date="2024-05-10",
        upc="123456789012",
        tracks=[server.CatalogMigrationTrackCreate(title="Track One", isrc="USABC1234567")],
    )

    with pytest.raises(server.HTTPException) as exc_info:
        asyncio.run(server.create_catalog_migration(payload, SimpleNamespace()))

    assert exc_info.value.status_code == 409
    assert "already exists" in exc_info.value.detail


def test_toolost_release_type_boundaries_match_api_contract():
    for track_count, expected_type in (
        (0, "Single"),
        (3, "Single"),
        (4, "EP"),
        (6, "EP"),
        (7, "Album"),
    ):
        assert server.infer_toolost_release_type({"tracks": [{} for _ in range(track_count)]}) == expected_type

    assert server.infer_toolost_release_type({"release_format": "Compilation", "tracks": [{}]}) == "Compilation"


def test_release_upload_asset_routes_are_exposed_in_openapi():
    paths = server.app.openapi().get("paths", {})
    expected = {
        "/api/releases/{release_id}/submission-attachment",
        "/api/releases/{release_id}/tracks/{track_number}/instrumental-alternate",
        "/api/releases/{release_id}/tracks/{track_number}/apple-digital-master",
    }
    for path in expected:
        assert {method.lower() for method in paths.get(path, {})} >= {"get", "post", "delete"}


def test_toolost_language_normalization_uses_supported_codes():
    assert server._toolost_language_code("English") == "en"
    assert server._toolost_language_code("ES") == "es"
    assert server._toolost_language_code("Instrumental") == "zxx"
    assert server._toolost_language_code("Other") == "und"
    assert server._toolost_language_code("not-a-supported-language") == ""


def test_toolost_track_payload_preserves_primary_and_featured_artist_roles():
    payload = server.build_toolost_track_payload(
        {
            "primary_artists_full": [{"name": "Primary Artist"}],
            "featured_artists_full": [{"name": "Featured Artist"}],
            "songwriter_names": ["Primary Writer"],
            "language": "English",
        },
        {"title": "Role Test", "featured_artists_full": [{"name": "Featured Artist"}]},
        "tracks/role-test.flac",
        1,
    )

    assert payload["artists"] == [
        {"name": "Primary Artist", "role": ["primary"]},
        {"name": "Featured Artist", "role": ["featuring"]},
    ]


def test_toolost_track_payload_sends_canonical_spotify_and_apple_artist_connections():
    payload = server.build_toolost_track_payload(
        {
            "primary_artists": ["Linked Artist"],
            "primary_artists_full": [{
                "name": "Linked Artist",
                "spotifyUri": "spotify:artist:2CIMQHirSU0MQqyYHq0eOx",
                "appleId": "https://music.apple.com/us/artist/linked-artist/id1452946818",
            }],
            "songwriter_names": ["Legal Writer"],
            "language": "English",
        },
        {
            "title": "Connected Profiles",
            # Legacy tracks may retain only the artist name. The matching
            # release profile is the authoritative source for its saved IDs.
            "primary_artists": ["Linked Artist"],
            "featured_artists_full": [{
                "name": "Featured Artist",
                "spotifyUri": "https://open.spotify.com/artist/0TnOYISbd1XYRBk9myaseg?si=test",
                "appleId": "id1065981054",
            }],
        },
        "tracks/connected-profiles.flac",
        1,
    )

    assert payload["artists"] == [
        {
            "name": "Linked Artist",
            "role": ["primary"],
            "connect": {
                "apple": {"url": "https://music.apple.com/us/artist/1452946818"},
                "spotify": {"url": "https://open.spotify.com/artist/2CIMQHirSU0MQqyYHq0eOx"},
            },
        },
        {
            "name": "Featured Artist",
            "role": ["featuring"],
            "connect": {
                "apple": {"url": "https://music.apple.com/us/artist/1065981054"},
                "spotify": {"url": "https://open.spotify.com/artist/0TnOYISbd1XYRBk9myaseg"},
            },
        },
    ]


def test_toolost_track_payload_uses_legacy_release_artist_ids_without_leaking_them_to_other_artists():
    payload = server.build_toolost_track_payload(
        {
            "primary_artists": ["Release Artist", "Second Artist"],
            "spotify_uri": "spotify:artist:2CIMQHirSU0MQqyYHq0eOx",
            "apple_uri": "1452946818",
            "songwriter_names": ["Legal Writer"],
            "language": "English",
        },
        {
            "title": "Legacy Connections",
            "primary_artists": ["Release Artist", "Second Artist"],
        },
        "tracks/legacy-connections.flac",
        1,
    )

    assert payload["artists"] == [
        {
            "name": "Release Artist",
            "role": ["primary"],
            "connect": {
                "apple": {"url": "https://music.apple.com/us/artist/1452946818"},
                "spotify": {"url": "https://open.spotify.com/artist/2CIMQHirSU0MQqyYHq0eOx"},
            },
        },
        {"name": "Second Artist", "role": ["primary"]},
    ]


def test_toolost_artist_connections_omit_new_artists_and_invalid_apple_ids():
    assert server._toolost_artist_connect({
        "name": "New Artist",
        "isNewArtist": True,
        "spotifyUri": "spotify:artist:2CIMQHirSU0MQqyYHq0eOx",
        "appleId": "1452946818",
    }) is None
    assert server._toolost_artist_connect({
        "name": "Invalid Apple",
        "appleId": "not-an-apple-artist-id",
    }) is None


def test_toolost_export_reuses_owner_saved_artist_links_from_roster_and_release_history(monkeypatch):
    source_release = {
        "id": "source-release",
        "user_id": "artist-owner-1",
        "primary_artists": ["Saved Artist"],
        "tracks": [{
            "title": "Connected Track",
            "primary_artists": ["Saved Artist"],
            "featured_artists": ["Prior Guest"],
            "songwriter_names": ["Legal Writer"],
        }],
        "songwriter_names": ["Legal Writer"],
        "language": "English",
    }
    artist_profiles = FakeCollection([{
        "owner_user_id": "artist-owner-1",
        "key": server.normalize_artist_library_key("Saved Artist"),
        "name": "Saved Artist",
        "spotify_uri": "spotify:artist:2CIMQHirSU0MQqyYHq0eOx",
        "apple_id": "1452946818",
        "is_new_artist": False,
        "updated_at": "2026-07-21T12:00:00+00:00",
    }, {
        # The owner scope is part of the safety boundary. An exact name match
        # from another customer must never be reused.
        "owner_user_id": "different-owner",
        "key": server.normalize_artist_library_key("Prior Guest"),
        "name": "Prior Guest",
        "spotify_uri": "spotify:artist:wrong-owner",
        "apple_id": "999999999",
        "updated_at": "2026-07-22T12:00:00+00:00",
    }])
    releases = FakeCollection([{
        "id": "prior-release",
        "user_id": "artist-owner-1",
        "updated_at": "2026-07-20T12:00:00+00:00",
        "tracks": [{
            "featured_artists_full": [{
                "name": "Prior Guest",
                "spotifyUri": "https://open.spotify.com/artist/0TnOYISbd1XYRBk9myaseg",
                "appleId": "id1065981054",
            }],
        }],
    }])
    monkeypatch.setattr(
        server,
        "db",
        SimpleNamespace(artist_profiles=artist_profiles, releases=releases),
    )

    enriched = asyncio.run(server.enrich_toolost_release_with_saved_artist_preferences(source_release))
    payload = server.build_toolost_track_payload(
        enriched,
        enriched["tracks"][0],
        "tracks/connected.flac",
        1,
    )

    assert enriched["primary_artists_full"] == [{
        "name": "Saved Artist",
        "spotifyUri": "spotify:artist:2CIMQHirSU0MQqyYHq0eOx",
        "appleId": "1452946818",
        "isNewArtist": False,
    }]
    assert payload["artists"] == [{
        "name": "Saved Artist",
        "role": ["primary"],
        "connect": {
            "apple": {"url": "https://music.apple.com/us/artist/1452946818"},
            "spotify": {"url": "https://open.spotify.com/artist/2CIMQHirSU0MQqyYHq0eOx"},
        },
    }, {
        "name": "Prior Guest",
        "role": ["featuring"],
        "connect": {
            "apple": {"url": "https://music.apple.com/us/artist/1065981054"},
            "spotify": {"url": "https://open.spotify.com/artist/0TnOYISbd1XYRBk9myaseg"},
        },
    }]


def test_toolost_saved_artist_preferences_preserve_explicit_identity_and_new_artist_choice():
    release = {
        "primary_artists": ["Existing Choice", "Brand New"],
        "primary_artists_full": [{
            "name": "Existing Choice",
            "spotifyUri": "spotify:artist:existingchoice123",
            "appleId": "123456789",
            "isNewArtist": False,
        }, {
            "name": "Brand New",
            "isNewArtist": True,
        }],
    }
    preferences = {
        server.normalize_artist_library_key("Existing Choice"): {
            "name": "Existing Choice",
            "spotify_uri": "spotify:artist:savedchoice456",
            "apple_id": "987654321",
        },
        server.normalize_artist_library_key("Brand New"): {
            "name": "Brand New",
            "spotify_uri": "spotify:artist:oldprofile789",
            "apple_id": "456789123",
        },
    }

    enriched = server.apply_toolost_saved_artist_preferences(release, preferences)

    assert enriched["primary_artists_full"][0]["spotifyUri"] == "spotify:artist:existingchoice123"
    assert enriched["primary_artists_full"][0]["appleId"] == "123456789"
    assert server._toolost_artist_connect(enriched["primary_artists_full"][1]) is None
    assert "spotifyUri" not in enriched["primary_artists_full"][1]
    assert "appleId" not in enriched["primary_artists_full"][1]


def test_parse_toolost_provider_artist_preferences_supports_documented_response_shapes():
    single = server.parse_toolost_provider_artist_preferences({
        "body": {
            "data": {
                "artist": {
                    "artistName": "Provider Artist",
                    "platforms": {
                        "spotify": "https://open.spotify.com/artist/2CIMQHirSU0MQqyYHq0eOx",
                        "appleMusic": "https://music.apple.com/us/artist/provider-artist/1452946818",
                    },
                },
            },
        },
    })
    roster = server.parse_toolost_provider_artist_preferences({
        "body": {
            "data": [{
                "artist_name": "Saved Provider Artist",
                "default_roles": [{
                    "spotify_link": "https://open.spotify.com/artist/0TnOYISbd1XYRBk9myaseg",
                }],
            }],
        },
    })
    label_roster = server.parse_toolost_provider_artist_preferences({
        "body": {
            "data": {
                "label": {"id": 7, "name": "The Record Base"},
                "artists": [{
                    "id": 42,
                    "artistName": "Label Preference Artist",
                    "stores": {
                        "spotify": {"url": "https://open.spotify.com/artist/4uLU6hMCjMI75M1A2tKUQC"},
                        "appleMusic": {"url": "https://music.apple.com/us/artist/label-artist/159260351"},
                    },
                }],
            },
        },
    })

    assert single[server.normalize_artist_library_key("Provider Artist")] == {
        "name": "Provider Artist",
        "spotifyUri": "spotify:artist:2CIMQHirSU0MQqyYHq0eOx",
        "appleId": "1452946818",
    }
    assert roster[server.normalize_artist_library_key("Saved Provider Artist")] == {
        "name": "Saved Provider Artist",
        "spotifyUri": "spotify:artist:0TnOYISbd1XYRBk9myaseg",
    }
    assert label_roster[server.normalize_artist_library_key("Label Preference Artist")] == {
        "name": "Label Preference Artist",
        "spotifyUri": "spotify:artist:4uLU6hMCjMI75M1A2tKUQC",
        "appleId": "159260351",
        "toolostArtistId": 42,
    }


def test_toolost_provider_artist_preference_lookup_is_exact_match_and_quota_reserved(monkeypatch):
    release = {
        "primary_artists": ["Exact Provider Artist"],
        "primary_artists_full": [{"name": "Exact Provider Artist", "isNewArtist": False}],
        "tracks": [{
            "title": "Provider Preference Test",
            "primary_artists": ["Exact Provider Artist"],
        }],
    }
    monkeypatch.setattr(server, "get_toolost_usage_status", AsyncMock(return_value={
        "local_remaining": 100,
        "remote_remaining": 1000,
        "remote_in_flight": 0,
    }))
    responses = {
        "/preferences/artist": {
            "body": {
                "data": {
                    "artist": {
                        "artistName": "Different Artist",
                        "platforms": {
                            "spotify": "https://open.spotify.com/artist/wrongartist123",
                        },
                    },
                },
            },
        },
        "/preferences/artists": {
            "body": {
                "data": [{
                    "artist_name": "Exact Provider Artist",
                    "default_roles": [{
                        "spotify_link": "https://open.spotify.com/artist/2CIMQHirSU0MQqyYHq0eOx",
                    }],
                }],
            },
        },
        "/preferences/label?perPage=100&page=1": {
            "body": {
                "data": {
                    "label": {"id": 1, "name": "The Record Base"},
                    "artists": [{
                        "id": 9,
                        "artistName": "Exact Provider Artist",
                        "stores": {
                            "appleMusic": "https://music.apple.com/us/artist/exact-provider-artist/1452946818",
                        },
                    }],
                },
            },
        },
    }
    request_api = AsyncMock(side_effect=lambda _method, path: responses[path])
    monkeypatch.setattr(server, "request_toolost_api", request_api)

    enriched = asyncio.run(server.enrich_toolost_release_with_provider_artist_preferences(release))

    assert enriched["primary_artists_full"][0]["spotifyUri"] == "spotify:artist:2CIMQHirSU0MQqyYHq0eOx"
    assert enriched["primary_artists_full"][0]["appleId"] == "1452946818"
    assert enriched["primary_artists_full"][0]["toolostArtistId"] == 9
    assert server.build_toolost_participants(enriched) == [{
        "name": "Exact Provider Artist",
        "role": ["primary"],
        "artistId": 9,
    }]
    assert request_api.await_args_list == [
        call("GET", "/preferences/artist"),
        call("GET", "/preferences/artists"),
        call("GET", "/preferences/label?perPage=100&page=1"),
    ]


def test_toolost_label_preference_lookup_uses_exact_roster_artist_detail(monkeypatch):
    release = {
        "primary_artists": ["Roster Artist"],
        "primary_artists_full": [{"name": "Roster Artist", "isNewArtist": False}],
        "tracks": [{"title": "Roster Preference Test", "primary_artists": ["Roster Artist"]}],
    }
    monkeypatch.setattr(server, "get_toolost_usage_status", AsyncMock(return_value={
        "local_remaining": 100,
        "remote_remaining": 1000,
        "remote_in_flight": 0,
    }))

    async def request_api(_method, path):
        if path == "/preferences/artist":
            return {"body": {"data": {"artist": {"artistName": "Someone Else"}}}}
        if path == "/preferences/artists":
            return {"body": {"data": []}}
        if path == "/preferences/label?perPage=100&page=1":
            return {"body": {"data": {"artists": [
                {"id": 12, "artistName": "Roster Artist", "stores": {}},
                {"id": 13, "artistName": "Roster Artist Extra", "stores": {
                    "spotify": "https://open.spotify.com/artist/wrongartist123",
                }},
            ]}}}
        if path == "/preferences/label/artist/12":
            return {"body": {"data": {
                "id": 12,
                "artistName": "Roster Artist",
                "stores": {
                    "spotify": {"url": "https://open.spotify.com/artist/2CIMQHirSU0MQqyYHq0eOx"},
                    "appleMusic": {"link": "https://music.apple.com/us/artist/roster-artist/1452946818"},
                },
            }}}
        raise AssertionError(path)

    request_mock = AsyncMock(side_effect=request_api)
    monkeypatch.setattr(server, "request_toolost_api", request_mock)

    preferences = asyncio.run(server.load_toolost_provider_artist_preferences(release))

    assert preferences[server.normalize_artist_library_key("Roster Artist")] == {
        "name": "Roster Artist",
        "spotifyUri": "spotify:artist:2CIMQHirSU0MQqyYHq0eOx",
        "appleId": "1452946818",
        "toolostArtistId": 12,
    }
    assert call("GET", "/preferences/label/artist/13") not in request_mock.await_args_list


def test_toolost_provider_artist_preference_lookup_skips_calls_when_export_reserve_is_tight(monkeypatch):
    release = {
        "primary_artists": ["Quota Safe Artist"],
        "tracks": [{"title": "Quota Safe", "primary_artists": ["Quota Safe Artist"]}],
    }
    monkeypatch.setattr(server, "get_toolost_usage_status", AsyncMock(return_value={
        "local_remaining": 1,
        "remote_remaining": 1,
        "remote_in_flight": 0,
    }))
    request_api = AsyncMock()
    monkeypatch.setattr(server, "request_toolost_api", request_api)

    preferences = asyncio.run(server.load_toolost_provider_artist_preferences(release))

    assert preferences == {}
    request_api.assert_not_awaited()


def test_toolost_provider_artist_preference_lookup_stops_after_missing_scope(monkeypatch):
    release = {
        "primary_artists": ["Scoped Artist"],
        "tracks": [{"title": "Scoped", "primary_artists": ["Scoped Artist"]}],
    }
    monkeypatch.setattr(server, "get_toolost_usage_status", AsyncMock(return_value={
        "local_remaining": 100,
        "remote_remaining": 1000,
        "remote_in_flight": 0,
    }))
    request_api = AsyncMock(side_effect=server.HTTPException(status_code=403, detail="Missing read:preferences"))
    monkeypatch.setattr(server, "request_toolost_api", request_api)

    preferences = asyncio.run(server.load_toolost_provider_artist_preferences(release))

    assert preferences == {}
    request_api.assert_awaited_once_with("GET", "/preferences/artist")


def test_toolost_release_and_track_payloads_do_not_promote_featured_artists_to_primary():
    release = {
        "primary_artists": ["Primary Artist"],
        "primary_artists_full": [
            {"name": "Primary Artist"},
            {"name": "Featured Artist"},
        ],
        "featured_artists": ["Featured Artist"],
        "language": "English",
        "songwriter_names": ["Legal Writer"],
    }

    assert server.build_toolost_participants(release) == [
        {"name": "Primary Artist", "role": ["primary"]},
    ]

    payload = server.build_toolost_track_payload(
        release,
        {
            "title": "Role Safety",
            "primary_artists": ["Primary Artist", "Featured Artist"],
            "featured_artists": ["Featured Artist"],
        },
        "tracks/role-safety.flac",
        1,
    )
    assert payload["artists"] == [
        {"name": "Primary Artist", "role": ["primary"]},
        {"name": "Featured Artist", "role": ["featuring"]},
    ]


def test_toolost_track_payload_separates_writer_roles_from_other_credits():
    payload = server.build_toolost_track_payload(
        {
            "primary_artists": ["Credit Artist"],
            "songwriter_names": ["Writer One"],
            "credits": [
                {"name": "Writer One", "role": "songwriter"},
                {"name": "Lyricist One", "roles": ["lyricist"]},
                {"name": "Producer One", "role": "producer"},
            ],
            "language": "English",
        },
        {"title": "Credit Test"},
        "tracks/credit-test.flac",
        1,
    )

    assert payload["writers"] == [
        {"name": "Writer One", "role": ["composer"]},
        {"name": "Lyricist One", "role": ["lyricist"]},
    ]
    assert payload["credits"] == [{"name": "Producer One", "role": ["producer"]}]


def test_toolost_track_payload_assigns_composer_to_first_existing_writer_when_missing():
    payload = server.build_toolost_track_payload(
        {
            "language": "English",
            "primary_artists": ["Primary Artist"],
        },
        {
            "title": "Composer Safety",
            "credits": [
                {"name": "First Lyricist", "role": "lyricist"},
                {"name": "Second Lyricist", "role": "author"},
            ],
        },
        "tracks/composer-safety.flac",
        1,
    )

    assert payload["writers"] == [
        {"name": "First Lyricist", "role": ["composer", "lyricist"]},
        {"name": "Second Lyricist", "role": ["lyricist"]},
    ]


def test_toolost_track_payload_can_force_composer_instrumentalist_for_provider_recovery():
    payload = server.build_toolost_track_payload(
        {
            "language": "English",
            "primary_artists": ["Primary Artist"],
            "songwriter_names": ["Existing Songwriter", "Second Songwriter"],
        },
        {"title": "Provider Role Recovery"},
        "tracks/provider-role-recovery.flac",
        1,
        force_composer_instrumentalist=True,
    )

    assert payload["writers"] == [
        {"name": "Existing Songwriter", "role": ["composer", "instrumentalist"]},
        {"name": "Second Songwriter", "role": ["composer"]},
    ]


def test_toolost_track_payload_preserves_explicit_empty_track_metadata():
    payload = server.build_toolost_track_payload(
        {
            "primary_artists": ["Release Artist"],
            "featured_artists": ["Release Feature"],
            "remixers": ["Release Remixer"],
            "songwriter_names": ["Release Writer"],
            "producers": ["Release Producer"],
            "credits": [{"name": "Release Mixer", "role": "mixer"}],
            "language": "English",
        },
        {
            "title": "Explicit Empty Track",
            "primary_artists": [],
            "featured_artists": [],
            "remixers": [],
            "songwriter_names": [],
            "producers": [],
            "credits": [],
        },
        "tracks/explicit-empty.flac",
        1,
    )

    assert "artists" not in payload
    assert "writers" not in payload
    assert "credits" not in payload


def test_toolost_track_payload_does_not_inherit_release_guest_artists():
    payload = server.build_toolost_track_payload(
        {
            "primary_artists": ["Shared Artist"],
            "featured_artists": ["Featured Artist"],
            "remixers": ["Shared Artist"],
            "songwriter_names": ["Writer One"],
            "producers": ["Credit Person"],
            "credits": [
                {"name": "writer one", "role": "lyricist"},
                {"name": "Credit Person", "role": "mixer"},
                {"name": "credit person", "role": "producer"},
            ],
            "language": "English",
        },
        {"title": "Legacy Track Without Per-track Metadata"},
        "tracks/legacy.flac",
        1,
    )

    assert payload["artists"] == [
        {"name": "Shared Artist", "role": ["primary"]},
    ]
    assert payload["writers"] == [
        {"name": "Writer One", "role": ["composer", "lyricist"]},
    ]
    assert payload["credits"] == [
        {"name": "Credit Person", "role": ["producer", "mixer"]},
    ]


def test_toolost_payload_preview_uses_delivery_builders_without_audio_keys():
    preview = server.build_toolost_payload_preview({
        "title": "Preview Release",
        "genre": "Pop",
        "language": "English",
        "release_date": "2026-05-01",
        "primary_artists": ["Preview Artist"],
        "remixers": ["Preview Remixer"],
        "tracks": [{
            "title": "Preview Track",
            "primary_artists": ["Preview Artist"],
            "remixers": ["Preview Remixer"],
            "songwriter_names": ["Preview Writer"],
            "credits": [{"name": "Preview Producer", "role": "Producer"}],
        }],
    })

    assert preview["metadata"]["participants"] == [
        {"name": "Preview Artist", "role": ["primary"]},
    ]
    assert preview["tracks"][0]["artists"] == [
        {"name": "Preview Artist", "role": ["primary"]},
        {"name": "Preview Remixer", "role": ["remixer"]},
    ]
    assert preview["tracks"][0]["writers"] == [
        {"name": "Preview Writer", "role": ["composer"]},
    ]
    assert preview["tracks"][0]["credits"] == [
        {"name": "Preview Producer", "role": ["producer"]},
    ]
    assert "audioFileKey" not in preview["tracks"][0]


def test_admin_export_queue_embeds_local_toolost_payload_preview(monkeypatch):
    release = {
        "id": "preview-queue-release",
        "title": "Queue Preview",
        "genre": "Pop",
        "language": "English",
        "release_date": "2026-05-01",
        "primary_artists": ["Queue Artist"],
        "status": "approved",
        "tracks": [{
            "track_number": 1,
            "title": "Queue Track",
            "primary_artists": ["Queue Artist"],
            "songwriter_names": ["Queue Writer"],
            "credits": [{"name": "Queue Producer", "role": "Producer"}],
        }],
    }

    class QueueCursor:
        def sort(self, *_args, **_kwargs):
            return self

        async def to_list(self, _limit):
            return [release]

    class QueueReleases:
        def find(self, *_args, **_kwargs):
            return QueueCursor()

    monkeypatch.setattr(server, "db", SimpleNamespace(releases=QueueReleases()))
    monkeypatch.setattr(server, "get_current_user", AsyncMock(return_value={"_id": "admin-1", "role": "owner"}))
    monkeypatch.setattr(server, "require_admin_panel_access", lambda *_args, **_kwargs: None)

    response = asyncio.run(server.admin_export_pending_releases(SimpleNamespace()))

    preview = response[0]["toolost_payload_preview"]
    assert preview["tracks"][0]["writers"] == [{
        "name": "Queue Writer",
        "role": ["composer"],
    }]
    assert preview["tracks"][0]["credits"] == [{"name": "Queue Producer", "role": ["producer"]}]


def test_admin_export_queue_hides_stale_sandbox_draft_ready_marker(monkeypatch):
    release = {
        "id": "stale-sandbox-draft",
        "title": "Edited Since Draft",
        "genre": "Pop",
        "language": "English",
        "release_date": "2026-05-01",
        "primary_artists": ["Queue Artist"],
        "status": "approved",
        "tracks": [{"track_number": 1, "title": "Queue Track"}],
        "toolost_sandbox_draft_ready": True,
        "toolost_sandbox_draft_fingerprint": "fingerprint-before-edit",
        "toolost_sandbox_release_id": "provider-release-1",
    }

    class QueueCursor:
        def sort(self, *_args, **_kwargs):
            return self

        async def to_list(self, _limit):
            return [release]

    class QueueReleases:
        def find(self, *_args, **_kwargs):
            return QueueCursor()

    monkeypatch.setattr(server, "db", SimpleNamespace(releases=QueueReleases()))
    monkeypatch.setattr(server, "get_current_user", AsyncMock(return_value={"_id": "admin-1", "role": "owner"}))
    monkeypatch.setattr(server, "require_admin_panel_access", lambda *_args, **_kwargs: None)

    response = asyncio.run(server.admin_export_pending_releases(SimpleNamespace()))

    assert response[0]["toolost_sandbox_draft_ready"] is False


def test_normalize_release_tracks_keeps_artist_groups_track_specific():
    release_data = server.ReleaseCreate(
        title="Normalization Test",
        genre="Pop",
        language="English",
        release_date="2026-05-01",
        primary_artists=[{"name": "Release Artist"}],
        featured_artists=[{"name": "Release Feature"}],
        producers=["Release Producer"],
        remixers=["Release Remixer"],
        credits=[{"name": "Release Writer", "role": "Composer"}],
        songwriter_names=["Legacy Writer"],
        tracks=[
            {"title": "Missing Groups"},
            {
                "title": "Explicit Empty Groups",
                "primary_artists": [],
                "featured_artists": [],
                "producers": [],
                "remixers": [],
                "credits": [],
                "songwriter_names": [],
            },
        ],
    )

    tracks = server.normalize_release_tracks(
        release_data,
        genre=release_data.genre,
        language=release_data.language,
        primary_artists=[{"name": "Release Artist"}],
    )

    assert tracks[0]["primary_artists"] == []
    assert tracks[0]["featured_artists"] == []
    assert tracks[0]["producers"] == ["Release Producer"]
    assert tracks[0]["remixers"] == []
    assert tracks[0]["credits"] == [{"name": "Release Writer", "role": "Composer"}]
    assert tracks[0]["songwriter_names"] == ["Legacy Writer"]
    assert tracks[1]["primary_artists"] == []
    assert tracks[1]["featured_artists"] == []
    assert tracks[1]["producers"] == []
    assert tracks[1]["remixers"] == []
    assert tracks[1]["credits"] == []
    assert tracks[1]["songwriter_names"] == []


def test_normalize_credit_entries_uses_singular_role_when_roles_list_is_empty():
    assert server.normalize_credit_entries([
        {"name": "Credit Person", "roles": [], "role": "Producer", "ipi": "123456789"},
    ]) == [
        {"name": "Credit Person", "role": "Producer", "ipi": "123456789"},
    ]


def test_release_update_accepts_explicit_release_level_credit_groups():
    payload = server.ReleaseUpdate(
        producers=["Release Producer"],
        remixers=["Release Remixer"],
        credits=[{"name": "Release Writer", "role": "Composer"}],
        songwriter_names=["Legacy Writer"],
        tracks=[{"title": "Track", "producers": [], "remixers": []}],
    ).model_dump()

    assert payload["producers"] == ["Release Producer"]
    assert payload["remixers"] == ["Release Remixer"]
    assert payload["credits"] == [{"name": "Release Writer", "role": "Composer"}]
    assert payload["songwriter_names"] == ["Legacy Writer"]


def test_toolost_preflight_requires_writer_on_each_explicit_track(tmp_path, monkeypatch):
    first_audio = tmp_path / "first.flac"
    second_audio = tmp_path / "second.flac"
    first_audio.write_bytes(b"fLaC")
    second_audio.write_bytes(b"fLaC")
    monkeypatch.setattr(server, "build_export_artwork_url", lambda _release: "https://cdn.example.com/artwork.jpg")

    release = {
        "id": "writer-preflight-release",
        "title": "Writer Preflight",
        "genre": "Pop",
        "language": "English",
        "release_date": "2026-05-01",
        "primary_artists": ["Primary Artist"],
        "songwriter_names": ["Release Writer"],
        "rights_certified": True,
        "tracks": [
            {
                "track_number": 1,
                "title": "Complete Track",
                "primary_artists": ["Primary Artist"],
                "songwriter_names": ["Track One Writer"],
                "credits": [],
                "audio_path": str(first_audio),
            },
            {
                "track_number": 2,
                "title": "Missing Writer Track",
                "primary_artists": ["Primary Artist"],
                "songwriter_names": [],
                "credits": [],
                "audio_path": str(second_audio),
            },
        ],
    }

    with pytest.raises(server.HTTPException) as exc_info:
        server.validate_toolost_release_preflight(release)

    assert "track 2 needs at least one writer credit" in str(exc_info.value.detail)


def test_release_readiness_requires_a_writer_on_every_track():
    release = {
        "tracks": [
            {"songwriter_names": ["Writer One"], "credits": []},
            {"songwriter_names": [], "credits": [{"name": "Producer Two", "role": "producer"}]},
        ],
    }

    readiness = server.compute_release_readiness(release)
    writer_check = next(check for check in readiness["checks"] if check["key"] == "credits")

    assert writer_check == {
        "key": "credits",
        "label": "Every track has a writer credit",
        "pass": False,
    }


def test_toolost_ai_assisted_normalization_keeps_false_values_false():
    for value in (None, False, 0, "", "none", "false", "no", "human"):
        assert server.is_toolost_ai_assisted(value) is False

    payload = server.build_toolost_track_payload(
        {
            "primary_artists": ["Human Artist"],
            "songwriter_names": ["Human Writer"],
            "language": "English",
            "ai_usage": "false",
        },
        {"title": "Human Track"},
        "tracks/human.flac",
        1,
    )
    assert payload["aiAssisted"] is False


def test_toolost_delivery_payload_omits_empty_additional_delivery():
    payload = server.build_toolost_delivery_payload(
        {
            "delivery_store_mode": "all_stores",
            "additional_delivery_services": [],
            "additional_delivery_rights_confirmations": {},
        },
        {"platforms": ["Spotify", "Apple Music"]},
    )

    assert payload == {"delivery": {"platforms": ["Spotify", "Apple Music"]}}
    assert "additional" not in payload["delivery"]


def test_toolost_delivery_payload_ignores_legacy_roblox_request():
    payload = server.build_toolost_delivery_payload(
        {
            "delivery_store_mode": "all_stores",
            "additional_delivery_services": ["roblox"],
            "additional_delivery_rights_confirmations": {"roblox": True},
        },
        {"platforms": ["Spotify", "Apple Music"]},
    )

    assert payload == {"delivery": {"platforms": ["Spotify", "Apple Music"]}}


def test_toolost_delivery_payload_keeps_content_id_in_house():
    payload = server.build_toolost_delivery_payload(
        {
            "delivery_store_mode": "all_stores",
            "additional_delivery_services": ["youtube_content_id", "soundexchange"],
            "additional_delivery_rights_confirmations": {
                "youtube_content_id": True,
                "soundexchange": True,
            },
        },
        {"platforms": ["Spotify", "YouTube Music", "YouTube UGC", "YouTube Content ID"]},
    )

    assert payload == {
        "delivery": {
            "platforms": ["Spotify", "YouTube Music", "YouTube UGC"],
            "additional": {"soundExchange": True},
        },
    }
    assert "youtube" not in payload["delivery"]["additional"]


def test_toolost_delivery_payload_ignores_stale_content_id_store_selection():
    payload = server.build_toolost_delivery_payload(
        {
            "delivery_store_mode": "manual",
            "selected_delivery_stores": ["spotify", "youtube_content_id"],
            "delivery_store_labels": {
                "spotify": "Spotify",
                "youtube_content_id": "YouTube Content ID",
            },
            "additional_delivery_services": [],
            "additional_delivery_rights_confirmations": {},
        },
        {"platforms": ["Spotify", "YouTube Content ID"]},
    )

    assert payload == {"delivery": {"platforms": ["Spotify"]}}


@pytest.mark.parametrize(
    ("release", "lookup", "expected_platforms"),
    [
        (
            {
                "delivery_store_mode": "all_stores",
                "additional_delivery_services": ["lyricfind"],
                "additional_delivery_rights_confirmations": {"lyricfind": True},
            },
            {"platforms": ["Spotify", "LyricFind", "Apple Music"]},
            ["Spotify", "Apple Music"],
        ),
        (
            {
                "delivery_store_mode": "manual",
                "selected_delivery_stores": ["spotify", "lyricfind"],
                "delivery_store_labels": {"spotify": "Spotify", "lyricfind": "LyricFind"},
                "additional_delivery_services": ["lyricfind"],
                "additional_delivery_rights_confirmations": {"lyricfind": True},
            },
            {"platforms": ["Spotify", "LyricFind"]},
            ["Spotify"],
        ),
    ],
)
def test_toolost_delivery_payload_disables_lyricfind_for_api_exports(release, lookup, expected_platforms):
    payload = server.build_toolost_delivery_payload(release, lookup)

    assert payload == {"delivery": {"platforms": expected_platforms}}
    assert "additional" not in payload["delivery"]


def test_toolost_delivery_payload_rejects_unsupported_destinations():
    with pytest.raises(server.HTTPException) as exc_info:
        server.build_toolost_delivery_payload(
            {
                "delivery_store_mode": "manual",
                "selected_delivery_stores": ["mystery_dsp"],
                "delivery_store_labels": {"mystery_dsp": "Mystery DSP"},
                "additional_delivery_services": [],
                "additional_delivery_rights_confirmations": {},
            },
            {"platforms": ["Spotify", "Apple Music"]},
        )

    assert exc_info.value.status_code == 400
    assert "Mystery DSP" in str(exc_info.value.detail)


def test_toolost_delivery_payload_skips_trb_managed_destinations():
    release = {
        "delivery_store_mode": "manual",
        "selected_delivery_stores": ["spotify", "soundcloud", "genius", "beatport"],
        "delivery_store_labels": {
            "spotify": "Spotify",
            "soundcloud": "Soundcloud",
            "genius": "Genius",
            "beatport": "Beatport",
        },
        "additional_delivery_services": [],
        "additional_delivery_rights_confirmations": {},
    }

    assert server.build_toolost_delivery_payload(
        release,
        {"platforms": ["Spotify", "Apple Music"]},
    ) == {"delivery": {"platforms": ["Spotify"]}}


def test_toolost_source_fingerprint_changes_only_for_delivery_relevant_data():
    release = {
        "id": "release-fingerprint",
        "title": "Original Title",
        "genre": "Pop",
        "language": "English",
        "release_date": "2026-08-01",
        "primary_artists": ["Fingerprint Artist"],
        "tracks": [
            {
                "track_number": 1,
                "title": "Original Track",
                "audio_path": "uploads/original.wav",
                "songwriter_names": ["Fingerprint Writer"],
            }
        ],
    }
    original = server.build_toolost_source_fingerprint(release)

    assert server.build_toolost_source_fingerprint({**release, "updated_at": "later"}) == original
    assert server.build_toolost_source_fingerprint({**release, "title": "Changed Title"}) != original
    assert server.build_toolost_source_fingerprint({**release, "release_timezone": "America/Denver"}) != original
    assert server.build_toolost_source_fingerprint({**release, "license_type": "Creative Commons"}) != original
    assert server.build_toolost_source_fingerprint({
        **release,
        "tracks": [{**release["tracks"][0], "audio_path": "uploads/replaced.wav"}],
    }) != original
    assert server.build_toolost_source_fingerprint({**release, "producers": ["Release Producer"]}) != original
    assert server.build_toolost_source_fingerprint({**release, "remixers": ["Release Remixer"]}) != original
    assert server.build_toolost_source_fingerprint({
        **release,
        "tracks": [{**release["tracks"][0], "producers": ["Track Producer"]}],
    }) != original
    assert server.build_toolost_source_fingerprint({
        **release,
        "tracks": [{**release["tracks"][0], "remixers": ["Track Remixer"]}],
    }) != original
    assert server.build_toolost_source_fingerprint({
        **release,
        "tracks": [{**release["tracks"][0], "remixers_full": [{"name": "Track Remixer"}]}],
    }) != original
    assert server.build_toolost_source_fingerprint({
        **release,
        "tracks": [{**release["tracks"][0], "version": "Radio Edit"}],
    }) != original
    assert server.build_toolost_source_fingerprint({
        **release,
        "tracks": [{**release["tracks"][0], "is_explicit": False, "clean_version": True}],
    }) != original
    assert server.build_toolost_source_fingerprint({
        **release,
        "tracks": [{
            **release["tracks"][0],
            "dolby_atmos_enabled": True,
            "atmos_audio_path": "uploads/spatial.wav",
            "atmos_qc_status": "passed",
        }],
    }) != original
    # Lyrics are delivered to the provider, so changing them must change the fingerprint.
    assert server.build_toolost_source_fingerprint({
        **release,
        "tracks": [{**release["tracks"][0], "lyrics": "Delivered lyrics"}],
    }) != original
    assert server.build_toolost_source_fingerprint({
        **release,
        "preorder_date": "2026-07-20",
        "release_version": "Deluxe",
        "territories": ["US", "CA"],
        "submitter_review_notes": "Internal queue note",
        "submission_attachment_path": "uploads/internal-note.pdf",
    }) == original
    assert server.build_toolost_source_fingerprint({
        **release,
        "tracks": [{
            **release["tracks"][0],
            "iswc": "T1234567890",
            "instrumental_alternate_path": "uploads/instrumental.wav",
            "apple_digital_master_enabled": True,
            "apple_digital_master_email": "engineer@example.com",
            "apple_digital_master_path": "uploads/apple-master.wav",
        }],
    }) == original


def test_toolost_supplemental_assets_are_rejected_before_any_remote_call(monkeypatch):
    queued_release = {
        "id": "supplemental-fast-fail",
        "status": "approved",
        "distribution_mode": "music",
        "is_exported": False,
        "tracks": [{"track_number": 1, "instrumental_alternate_path": "uploads/instrumental.wav"}],
    }
    releases = SimpleNamespace(find_one=AsyncMock(return_value=queued_release))
    remote_request = AsyncMock()
    token_request = AsyncMock()
    monkeypatch.setattr(server, "db", SimpleNamespace(releases=releases))
    monkeypatch.setattr(server, "get_current_user", AsyncMock(return_value={"_id": "admin-1"}))
    monkeypatch.setattr(server, "require_admin_panel_access", lambda *_args: None)
    monkeypatch.setattr(server, "request_toolost_api", remote_request)
    monkeypatch.setattr(server, "get_toolost_access_token", token_request)

    with pytest.raises(server.HTTPException) as exc_info:
        asyncio.run(server.export_admin_toolost_release(
            queued_release["id"],
            server.ToolostProductionExportRequest(),
            SimpleNamespace(),
        ))

    assert exc_info.value.status_code == 409
    assert "manual provider completion" in str(exc_info.value.detail)
    assert "remains in the TRB export queue" in str(exc_info.value.detail)
    remote_request.assert_not_awaited()
    token_request.assert_not_awaited()
    assert server.is_release_waiting_in_admin_export_queue(queued_release) is True


def test_toolost_queue_export_allows_dolby_but_keeps_other_supplemental_assets_manual():
    server.validate_toolost_supplemental_assets(
        {"tracks": [{"track_number": 1, "atmos_audio_path": "uploads/atmos.wav"}]},
        allow_dolby=True,
    )

    with pytest.raises(server.HTTPException) as exc_info:
        server.validate_toolost_supplemental_assets(
            {
                "tracks": [{
                    "track_number": 1,
                    "atmos_audio_path": "uploads/atmos.wav",
                    "apple_digital_master_path": "uploads/apple.wav",
                }],
            },
            allow_dolby=True,
        )

    assert "Apple Digital Master" in str(exc_info.value.detail)


def test_toolost_motion_artwork_stays_queued_for_manual_provider_upload():
    with pytest.raises(server.HTTPException) as exc_info:
        server.validate_toolost_supplemental_assets(
            {
                "apple_motion_artwork_enabled": True,
                "apple_motion_artwork": {
                    "1x1": {"path": "uploads/motion-square.mov", "qc_status": "passed"},
                    "3x4": {"path": "uploads/motion-tall.mov", "qc_status": "passed"},
                },
                "tracks": [],
            },
            allow_dolby=True,
        )

    assert exc_info.value.status_code == 409
    detail = str(exc_info.value.detail)
    assert "Apple Motion Artwork" in detail
    assert "1:1 and 3:4" in detail
    assert "manual provider completion" in detail
    assert "remains in the TRB export queue" in detail


def test_toolost_admin_export_allows_pending_moderation_to_reach_preflight(monkeypatch):
    queued_release = {
        "id": "pending-moderation-override",
        "status": "approved",
        "distribution_mode": "music",
        "is_exported": False,
        "moderation_status": "PENDING",
        "edit_pending_review": True,
        "tracks": [{"track_number": 1}],
    }
    releases = SimpleNamespace(
        find_one=AsyncMock(return_value=queued_release),
        find_one_and_update=AsyncMock(return_value=queued_release),
        update_one=AsyncMock(return_value=SimpleNamespace(matched_count=1)),
    )
    preflight = Mock(side_effect=server.HTTPException(status_code=418, detail="preflight reached"))
    monkeypatch.setattr(server, "db", SimpleNamespace(releases=releases))
    monkeypatch.setattr(server, "get_current_user", AsyncMock(return_value={"_id": "admin-1"}))
    monkeypatch.setattr(server, "require_admin_panel_access", lambda *_args: None)
    monkeypatch.setattr(server, "validate_toolost_release_preflight", preflight)
    monkeypatch.setattr(server, "create_toolost_export_log", AsyncMock())

    with pytest.raises(server.HTTPException) as exc_info:
        asyncio.run(server.export_admin_toolost_release(
            queued_release["id"],
            server.ToolostProductionExportRequest(),
            SimpleNamespace(),
        ))

    assert exc_info.value.status_code == 418
    assert exc_info.value.detail == "preflight reached"
    preflight.assert_called_once()


def test_admin_export_inline_metadata_edit_preserves_artist_profiles_and_queue_fields():
    release = {
        "status": "approved",
        "moderation_status": "CLEARED",
        "primary_artists_full": [{"name": "Existing Artist", "spotifyUri": "spotify:artist:123"}],
        "tracks": [{"track_number": 1, "title": "Track One", "primary_artists": ["Existing Artist"]}],
    }

    update = server.build_admin_export_inline_metadata_update(
        release,
        "primary_artists",
        "Existing Artist, New Artist",
    )

    assert update["primary_artists"] == ["Existing Artist", "New Artist"]
    assert update["primary_artists_full"][0]["spotifyUri"] == "spotify:artist:123"
    assert update["primary_artists_full"][1] == {"name": "New Artist", "isNewArtist": False}
    assert update["tracks"][0]["primary_artists"] == ["Existing Artist", "New Artist"]
    assert update["tracks"][0]["primary_artists_full"][0]["spotifyUri"] == "spotify:artist:123"
    assert "status" not in update
    assert "moderation_status" not in update


def test_admin_export_inline_metadata_edit_validates_fields_and_dates():
    with pytest.raises(server.HTTPException) as field_error:
        server.build_admin_export_inline_metadata_update({}, "status", "distributed")
    assert field_error.value.status_code == 400

    with pytest.raises(server.HTTPException) as date_error:
        server.build_admin_export_inline_metadata_update({}, "release_date", "07/20/2026")
    assert date_error.value.status_code == 422
    assert "YYYY-MM-DD" in str(date_error.value.detail)


def test_admin_export_inline_metadata_edit_updates_values_preferred_by_toolost_tracks():
    release = {
        "title": "Old Title",
        "language": "English",
        "is_explicit": False,
        "isrc": "OLDISRC12345",
        "tracks": [{
            "track_number": 1,
            "title": "Old Title",
            "language": "English",
            "is_explicit": False,
            "isrc": "OLDISRC12345",
        }],
    }

    title_update = server.build_admin_export_inline_metadata_update(release, "title", "New Title")
    language_update = server.build_admin_export_inline_metadata_update(release, "language", "Spanish")
    explicit_update = server.build_admin_export_inline_metadata_update(release, "is_explicit", True)
    isrc_update = server.build_admin_export_inline_metadata_update(release, "isrc", "NEWISRC12345")

    assert title_update["tracks"][0]["title"] == "New Title"
    assert language_update["tracks"][0]["language"] == "Spanish"
    assert explicit_update["tracks"][0]["is_explicit"] is True
    assert isrc_update["tracks"][0]["isrc"] == "NEWISRC12345"


def test_admin_export_inline_metadata_endpoint_persists_provider_ready_value(monkeypatch):
    release = {
        "id": "inline-save-release",
        "title": "Provider Ready",
        "status": "approved",
        "distribution_mode": "music",
        "is_exported": False,
        "language": "English",
        "tracks": [{"track_number": 1, "title": "Provider Ready", "language": "English"}],
    }
    updated_release = {
        **release,
        "language": "Spanish",
        "tracks": [{"track_number": 1, "title": "Provider Ready", "language": "Spanish"}],
    }
    update_one = AsyncMock(return_value=SimpleNamespace(matched_count=1))
    releases = SimpleNamespace(
        find_one=AsyncMock(side_effect=[release, updated_release]),
        update_one=update_one,
    )
    monkeypatch.setattr(server, "db", SimpleNamespace(releases=releases))
    monkeypatch.setattr(server, "get_current_user", AsyncMock(return_value={"_id": "admin-1"}))
    monkeypatch.setattr(server, "require_admin_panel_access", lambda *_args: None)
    monkeypatch.setattr(server, "log_activity_event", AsyncMock())

    response = asyncio.run(server.update_admin_export_metadata(
        release["id"],
        server.AdminExportMetadataUpdateRequest(field="language", value="Spanish"),
        SimpleNamespace(),
    ))

    saved_fields = update_one.await_args.args[1]["$set"]
    assert saved_fields["language"] == "Spanish"
    assert saved_fields["tracks"][0]["language"] == "Spanish"
    assert response["release"]["language"] == "Spanish"
    assert response["release"]["status"] == "approved"


def test_signup_age_verification_defaults_to_not_required():
    assert server.build_default_signup_kyc_fields() == {
        "signup_kyc_required": False,
        "signup_kyc_provider": None,
        "signup_kyc_status": "not_required",
    }


def test_signup_age_verification_gate_requires_explicit_admin_force():
    legacy_automatic = {"signup_kyc_required": True, "signup_kyc_status": "pending"}
    forced_pending = {
        **legacy_automatic,
        "age_verification_forced_at": "2026-07-20T12:00:00+00:00",
    }
    forced_expired = {**forced_pending, "signup_kyc_status": "expired"}

    assert server.user_signup_kyc_required(legacy_automatic) is False
    assert server.user_signup_kyc_required(forced_pending) is True
    assert server.user_signup_kyc_required(forced_expired) is False
    server.require_signup_age_verified(legacy_automatic)
    server.require_signup_age_verified(forced_expired)
    with pytest.raises(server.HTTPException) as exc_info:
        server.require_signup_age_verified(forced_pending)
    assert exc_info.value.status_code == 403


def test_signup_age_verification_does_not_start_without_admin_force(monkeypatch):
    create_session = AsyncMock()
    monkeypatch.setattr(server, "DIDIT_SIGNUP_KYC_ACTIVE", True)
    monkeypatch.setattr(server, "create_didit_signup_session", create_session)

    result = asyncio.run(server.start_or_reuse_signup_kyc_session({
        "id": "user-1",
        "signup_kyc_required": True,
        "signup_kyc_status": "pending",
    }))

    assert result == {"required": False, "status": "pending", "url": None}
    create_session.assert_not_awaited()


def test_expired_age_verification_is_non_blocking_and_not_a_denial_email():
    user = {
        "signup_kyc_required": True,
        "signup_kyc_status": "expired",
        "signup_kyc_provider": "didit",
        "age_verification_forced_at": "2026-07-20T12:00:00+00:00",
    }

    payload = server.serialize_signup_kyc_payload(user)
    assert payload["required"] is False
    assert payload["status"] == "expired"
    assert server.get_age_verification_email_status("expired") is None


def test_toolost_export_rechecks_claimed_snapshot_before_remote_calls(monkeypatch):
    initial_release = {
        "id": "supplemental-claim-race",
        "status": "approved",
        "distribution_mode": "music",
        "is_exported": False,
        "tracks": [{"track_number": 1}],
    }
    claimed_release = {
        **initial_release,
        "toolost_queue_export_lock_id": "claimed-lock",
        "tracks": [{"track_number": 1, "apple_digital_master_path": "uploads/apple-master.wav"}],
    }
    releases = SimpleNamespace(
        find_one=AsyncMock(return_value=initial_release),
        find_one_and_update=AsyncMock(return_value=claimed_release),
        update_one=AsyncMock(return_value=SimpleNamespace(matched_count=1)),
    )
    remote_request = AsyncMock()
    token_request = AsyncMock()
    monkeypatch.setattr(server, "db", SimpleNamespace(releases=releases))
    monkeypatch.setattr(server, "get_current_user", AsyncMock(return_value={"_id": "admin-1"}))
    monkeypatch.setattr(server, "require_admin_panel_access", lambda *_args: None)
    monkeypatch.setattr(server, "request_toolost_api", remote_request)
    monkeypatch.setattr(server, "get_toolost_access_token", token_request)
    monkeypatch.setattr(server, "create_toolost_export_log", AsyncMock())

    with pytest.raises(server.HTTPException) as exc_info:
        asyncio.run(server.export_admin_toolost_release(
            initial_release["id"],
            server.ToolostProductionExportRequest(),
            SimpleNamespace(),
        ))

    assert exc_info.value.status_code == 409
    releases.find_one_and_update.assert_awaited_once()
    remote_request.assert_not_awaited()
    token_request.assert_not_awaited()


def test_legacy_sandbox_export_blocks_supplemental_assets_before_token(monkeypatch):
    initial_release = {
        "id": "sandbox-supplemental",
        "toolost_sandbox_test": True,
        "tracks": [{"track_number": 1}],
    }
    claimed_release = {
        **initial_release,
        "tracks": [{"track_number": 1, "atmos_audio_path": "uploads/atmos.wav"}],
    }
    guarded_request = AsyncMock()
    monkeypatch.setattr(
        server,
        "db",
        SimpleNamespace(releases=SimpleNamespace(find_one=AsyncMock(return_value=initial_release))),
    )
    monkeypatch.setattr(server, "get_current_user", AsyncMock(return_value={"_id": "admin-1"}))
    monkeypatch.setattr(server, "require_admin_panel_access", lambda *_args: None)
    claim_mutation = AsyncMock(return_value=("sandbox-export-lock", claimed_release))
    release_mutation = AsyncMock()
    monkeypatch.setattr(server, "claim_toolost_source_file_mutation", claim_mutation)
    monkeypatch.setattr(server, "release_toolost_source_file_mutation", release_mutation)
    monkeypatch.setattr(server, "reclaim_release_audio_links", AsyncMock(return_value=claimed_release))
    monkeypatch.setattr(server, "request_toolost_sandbox_api", guarded_request)

    with pytest.raises(server.HTTPException) as exc_info:
        asyncio.run(server.export_admin_toolost_sandbox_release(initial_release["id"], SimpleNamespace()))

    assert exc_info.value.status_code == 409
    claim_mutation.assert_awaited_once_with(initial_release["id"])
    release_mutation.assert_awaited_once_with(initial_release["id"], "sandbox-export-lock")
    guarded_request.assert_not_awaited()


def test_approved_asset_mutation_atomically_returns_release_to_review(monkeypatch):
    approved_release = {
        "id": "approved-asset-edit",
        "title": "Approved Asset Edit",
        "status": "approved",
        "moderation_status": "CLEARED",
        "edit_pending_review": False,
        "is_exported": False,
        "owner_approval_required": False,
        "tracks": [{"track_number": 1, "title": "Track One"}],
    }
    update_one = AsyncMock(return_value=SimpleNamespace(matched_count=1))
    monkeypatch.setattr(
        server,
        "db",
        SimpleNamespace(
            releases=SimpleNamespace(
                find_one=AsyncMock(return_value=approved_release),
                update_one=update_one,
            ),
        ),
    )
    monkeypatch.setattr(server, "get_current_user", AsyncMock(return_value={"_id": "user-1"}))
    monkeypatch.setattr(server, "require_non_viewer", lambda *_args: None)
    monkeypatch.setattr(server, "require_not_manual_review", lambda *_args: None)
    monkeypatch.setattr(server, "can_access_release", lambda *_args: True)
    monkeypatch.setattr(
        server,
        "claim_toolost_source_file_mutation",
        AsyncMock(return_value=("asset-lock", approved_release)),
    )
    monkeypatch.setattr(server, "release_toolost_source_file_mutation", AsyncMock())
    monkeypatch.setattr(server, "get_release_submission_attachment_file_candidates", lambda *_args: [])
    finalize_review = AsyncMock()
    monkeypatch.setattr(server, "finalize_release_asset_mutation_review", finalize_review)

    asyncio.run(server.delete_release_submission_attachment(approved_release["id"], SimpleNamespace()))

    set_fields = update_one.await_args.args[1]["$set"]
    assert set_fields["status"] == "pending"
    assert set_fields["edit_pending_review"] is True
    assert set_fields["moderation_status"] == "PROCESSING"
    assert set_fields["is_exported"] is False
    assert set_fields["exported_at"] is None
    assert set_fields["edit_baseline_snapshot"]["submission_attachment"] == "Not set"
    mutated_release = {**approved_release, **set_fields}
    assert server.is_release_waiting_in_admin_export_queue(mutated_release) is False
    finalize_review.assert_awaited_once()


@pytest.mark.parametrize("status", ["owner_review", "pending", "processing", "approved", "dummy_store_accepted"])
def test_submitted_primary_assets_are_immutable(status):
    with pytest.raises(server.HTTPException) as exc_info:
        server.require_release_primary_assets_mutable({"id": "submitted-assets", "status": status})

    assert exc_info.value.status_code == 409
    assert "locked after submission" in str(exc_info.value.detail)
    assert "Needs Fixes" in str(exc_info.value.detail)


def test_submitted_primary_asset_routes_reject_before_claim_or_file_read(monkeypatch):
    submitted_release = {
        "id": "submitted-primary-assets",
        "status": "pending",
        "tracks": [{"track_number": 1, "title": "Track One", "audio_path": "/existing/track.wav"}],
        "artwork_path": "/existing/cover.jpg",
    }
    claim_mutation = AsyncMock()
    artwork_file = SimpleNamespace(filename="replacement.jpg", read=AsyncMock())
    audio_file = SimpleNamespace(filename="replacement.wav", read=AsyncMock())
    monkeypatch.setattr(
        server,
        "db",
        SimpleNamespace(releases=SimpleNamespace(find_one=AsyncMock(return_value=submitted_release))),
    )
    monkeypatch.setattr(server, "get_current_user", AsyncMock(return_value={"_id": "user-1"}))
    monkeypatch.setattr(server, "require_non_viewer", lambda *_args: None)
    monkeypatch.setattr(server, "require_not_manual_review", lambda *_args: None)
    monkeypatch.setattr(server, "can_access_release", lambda *_args: True)
    monkeypatch.setattr(server, "claim_toolost_source_file_mutation", claim_mutation)

    with pytest.raises(server.HTTPException) as artwork_error:
        asyncio.run(server.upload_artwork(submitted_release["id"], SimpleNamespace(), artwork_file))
    with pytest.raises(server.HTTPException) as audio_error:
        asyncio.run(server.upload_track_audio(
            submitted_release["id"],
            1,
            SimpleNamespace(),
            SimpleNamespace(add_task=lambda *_args, **_kwargs: None),
            audio_file,
        ))

    assert artwork_error.value.status_code == 409
    assert audio_error.value.status_code == 409
    claim_mutation.assert_not_awaited()
    artwork_file.read.assert_not_awaited()
    audio_file.read.assert_not_awaited()


@pytest.mark.parametrize(
    "status",
    ["draft", "rejected", "store_rejected", "needs_fixes", "Needs Fixes", "needs-fixes", "changes_requested"],
)
def test_draft_or_needs_fixes_primary_assets_remain_mutable(status):
    assert server.require_release_primary_assets_mutable({"id": "editable-assets", "status": status}) is None


@pytest.mark.parametrize("isrc", [None, "US-TRB-26-00001"])
def test_stereo_audio_mutability_does_not_depend_on_isrc(isrc):
    release = {
        "id": "audio-with-existing-isrc",
        "status": "draft",
        "isrc": isrc,
        "tracks": [{"track_number": 1, "isrc": isrc}],
    }

    assert server.require_release_primary_assets_mutable(release) is None


def test_needs_fixes_primary_asset_routes_allow_replacement(monkeypatch, tmp_path):
    rejected_release = {
        "id": "needs-fixes-core-assets",
        "title": "Needs Fixes Core Assets",
        "status": "rejected",
        "moderation_status": "FLAGGED",
        "edit_pending_review": False,
        "is_exported": False,
        "owner_approval_required": False,
        "tracks": [{"track_number": 1, "title": "Track One"}],
    }
    update_one = AsyncMock(return_value=SimpleNamespace(matched_count=1))
    monkeypatch.setattr(
        server,
        "db",
        SimpleNamespace(
            releases=SimpleNamespace(
                find_one=AsyncMock(return_value=rejected_release),
                update_one=update_one,
            ),
        ),
    )
    monkeypatch.setattr(server, "get_current_user", AsyncMock(return_value={"_id": "user-1"}))
    monkeypatch.setattr(server, "require_non_viewer", lambda *_args: None)
    monkeypatch.setattr(server, "require_not_manual_review", lambda *_args: None)
    monkeypatch.setattr(server, "can_access_release", lambda *_args: True)
    monkeypatch.setattr(
        server,
        "claim_toolost_source_file_mutation",
        AsyncMock(return_value=("core-asset-lock", rejected_release)),
    )
    monkeypatch.setattr(server, "release_toolost_source_file_mutation", AsyncMock())
    finalize_review = AsyncMock()
    monkeypatch.setattr(server, "finalize_release_asset_mutation_review", finalize_review)
    monkeypatch.setattr(server, "ARTWORK_UPLOAD_DIR", tmp_path)
    monkeypatch.setattr(server, "AUDIO_UPLOAD_DIR", tmp_path)
    monkeypatch.setattr(server, "get_artwork_file_candidates", lambda *_args: [])
    monkeypatch.setattr(server, "get_track_audio_file_candidates", lambda *_args: [])
    monkeypatch.setattr(server, "validate_upload_content_signature", lambda *_args, **_kwargs: None)

    def validate_file(_file, **kwargs):
        return {
            "Artwork": "jpg",
            "Audio file": "wav",
        }[kwargs["label"]]

    monkeypatch.setattr(server, "validate_upload_file", validate_file)
    artwork_file = SimpleNamespace(filename="cover.jpg", read=AsyncMock(return_value=b"artwork"))
    background_tasks = SimpleNamespace(add_task=lambda *_args, **_kwargs: None)

    asyncio.run(server.upload_artwork(rejected_release["id"], SimpleNamespace(), artwork_file))

    async def write_fake_audio(_file, path, **_kwargs):
        path.write_bytes(b"audio")
        return 128

    monkeypatch.setattr(server, "stream_upload_file_to_path", write_fake_audio)
    queue_rescan = AsyncMock()
    monkeypatch.setattr(server, "queue_single_admin_release_rescan", queue_rescan)
    monkeypatch.setattr(server, "create_audio_processing_task", AsyncMock(return_value="audio-task"))
    audio_file = SimpleNamespace(filename="track.wav")
    asyncio.run(server.upload_track_audio(
        rejected_release["id"],
        1,
        SimpleNamespace(),
        background_tasks,
        audio_file,
    ))

    assert update_one.await_count == 2
    for update_call in update_one.await_args_list:
        set_fields = update_call.args[1]["$set"]
        assert "status" not in set_fields
        assert "edit_pending_review" not in set_fields
        assert "is_exported" not in set_fields
        assert "exported_at" not in set_fields
    audio_set_fields = update_one.await_args_list[-1].args[1]["$set"]
    assert audio_set_fields["tracks.0.audio_path"].endswith(".wav")
    assert audio_set_fields["tracks.0.audio_uploaded"] is True
    assert audio_set_fields["tracks.0.audio_original_filename"] == "track.wav"
    assert audio_set_fields["moderation_status"] == "PROCESSING"
    assert audio_set_fields["moderation_reason"] is None
    assert audio_set_fields["moderation_details"] is None
    queue_rescan.assert_awaited_once_with(
        rejected_release["id"],
        requested_by="user-1",
        reason="audio_reupload",
    )
    assert finalize_review.await_count == 2


def test_delivered_asset_mutations_are_rejected_without_rewinding_status():
    with pytest.raises(server.HTTPException) as exc_info:
        server.build_release_asset_mutation_review_fields(
            {
                "id": "already-delivered",
                "status": "pending_distribution",
                "is_exported": True,
            },
            datetime.now(timezone.utc).isoformat(),
        )

    assert exc_info.value.status_code == 409
    assert "already been sent" in str(exc_info.value.detail)


@pytest.mark.parametrize(
    "status",
    ["draft", "rejected", "store_rejected", "needs_fixes", "Needs Fixes", "needs-fixes", "changes_requested"],
)
def test_editable_release_status_overrides_stale_provider_asset_markers(status):
    fields = server.build_release_asset_mutation_review_fields(
        {
            "id": "editable-provider-checkpoint",
            "status": status,
            "is_exported": True,
            "exported_at": "2026-07-20T18:00:00+00:00",
            "distributed_at": "2026-07-20T18:05:00+00:00",
            "sent_without_api": True,
            "toolost_production_export_status": "submitted",
            "toolost_production_completed_stages": ["submitted"],
        },
        datetime.now(timezone.utc).isoformat(),
    )

    assert fields == {}


def test_marking_release_draft_clears_current_delivery_flags(monkeypatch):
    class StatusReleaseCollection(FakeCollection):
        async def update_one(self, query, update):
            for doc in self.docs:
                if not self._matches(query, doc):
                    continue
                doc.update(update.get("$set") or {})
                return SimpleNamespace(matched_count=1)
            return SimpleNamespace(matched_count=0)

    releases = StatusReleaseCollection([{
        "id": "reopen-as-draft",
        "title": "Reopen as Draft",
        "status": "pending_distribution",
        "is_exported": True,
        "exported_at": "2026-07-20T18:00:00+00:00",
        "distributed_at": "2026-07-20T18:05:00+00:00",
        "live_at": "2026-07-20T18:10:00+00:00",
        "distribution_method": "manual_without_api",
        "sent_without_api": True,
        "sent_without_api_at": "2026-07-20T18:00:00+00:00",
        "sent_without_api_by": "admin-1",
        "distribution_override": True,
        "distribution_override_at": "2026-07-20T18:00:00+00:00",
        "distribution_override_by": "admin-1",
        "toolost_production_export_status": "submitted",
        "toolost_production_completed_stages": ["submitted"],
    }])
    monkeypatch.setattr(server, "db", SimpleNamespace(releases=releases))
    monkeypatch.setattr(server, "get_current_user", AsyncMock(return_value={"_id": "admin-1", "role": "admin"}))
    monkeypatch.setattr(server, "require_admin_panel_access", lambda *_args: None)
    monkeypatch.setattr(server, "_delete_internal_approved_catalog_entries", AsyncMock())
    monkeypatch.setattr(server, "_delete_chromaprint_catalog_entries", AsyncMock())
    monkeypatch.setattr(server, "log_activity_event", AsyncMock())

    result = asyncio.run(server.update_admin_release_status(
        "reopen-as-draft",
        server.AdminReleaseStatusUpdateRequest(status="draft"),
        SimpleNamespace(),
    ))

    updated = releases.docs[0]
    assert result["release"]["status"] == "draft"
    assert updated["is_exported"] is False
    assert updated["exported_at"] is None
    assert updated["distributed_at"] is None
    assert updated["live_at"] is None
    assert updated["distribution_method"] is None
    assert updated["sent_without_api"] is False
    assert updated["sent_without_api_at"] is None
    assert updated["sent_without_api_by"] is None
    assert updated["distribution_override"] is False


def test_toolost_safety_constants_preserve_headroom():
    assert server.TOOLOST_REQUESTS_PER_MINUTE == 60
    assert server.TOOLOST_REMOTE_CALL_RESERVE >= 500


def test_toolost_call_estimate_includes_each_missing_dolby_upload():
    release = {
        "tracks": [
            {"atmos_audio_path": "uploads/one.wav"},
            {"atmos_audio_path": "uploads/two.wav"},
        ],
        "toolost_production_audio_file_keys": {"1": "stereo-1", "2": "stereo-2"},
        "toolost_production_dolby_file_keys": {"1": "dolby-1"},
        "toolost_production_platform_lookup": {"platforms": ["Spotify"]},
        "toolost_production_genre_lookup": ["Rock"],
        "toolost_production_release_id": "73518",
        "toolost_production_completed_stages": ["metadata", "delivery", "tracks", "submitted"],
    }

    # Remote-draft verification reserves two calls; only track two needs a
    # Dolby upload URL. Every other stage is already checkpointed.
    assert server.estimate_toolost_export_calls(release) == 3


def test_toolost_quota_header_parser_is_conservative():
    headers = {"X-Api-Quota-Remaining": "4999"}
    assert server._toolost_int_header(headers, "X-Api-Quota-Remaining") == 4999
    assert server._toolost_int_header({"x-api-quota-remaining": "4998"}, "X-Api-Quota-Remaining") == 4998
    assert server._toolost_int_header({}, "X-Api-Quota-Remaining") is None
    assert server.TOOLOST_MONTHLY_CALL_BUDGET <= 4500
    assert server.TOOLOST_REQUESTS_PER_MINUTE <= 60


def test_toolost_quota_headers_never_restore_remaining_headroom(monkeypatch):
    calls = []

    class RecordingSettings:
        async def update_one(self, query, update, **kwargs):
            calls.append((query, update, kwargs))
            return SimpleNamespace(matched_count=1, modified_count=1)

    monkeypatch.setattr(server, "db", SimpleNamespace(site_settings=RecordingSettings()))
    asyncio.run(server.record_toolost_quota_headers({
        "X-Api-Plan": "free",
        "X-Api-Quota-Limit": "5000",
        "X-Api-Quota-Used": "102",
        "X-Api-Quota-Remaining": "4898",
    }))

    assert calls[0][1]["$max"] == {"remote_used": 102}
    assert "remote_remaining" not in calls[0][1]["$set"]
    assert calls[1][0]["$or"] == [
        {"remote_remaining": None},
        {"remote_remaining": {"$exists": False}},
    ]
    assert calls[2][0]["remote_remaining"] == {"$gt": 4898}
    assert calls[2][1] == {"$set": {"remote_remaining": 4898}}


def test_toolost_submit_idempotency_key_is_stable_and_bounded():
    first = server.build_toolost_submit_idempotency_key("73518", "fingerprint-1")
    assert first == server.build_toolost_submit_idempotency_key("73518", "fingerprint-1")
    assert first != server.build_toolost_submit_idempotency_key("73518", "fingerprint-2")
    assert len(server.build_toolost_submit_idempotency_key("release" * 100, "fingerprint")) <= 128


def test_toolost_delivery_only_accepts_releases_waiting_in_export_queue():
    queued = {
        "id": "release-1",
        "status": "approved",
        "distribution_mode": "music",
        "is_exported": False,
    }
    assert server.is_release_waiting_in_admin_export_queue(queued) is True
    assert server.is_release_waiting_in_admin_export_queue({**queued, "status": "draft"}) is False
    assert server.is_release_waiting_in_admin_export_queue({**queued, "status": "pending_distribution"}) is False
    assert server.is_release_waiting_in_admin_export_queue({**queued, "is_exported": True}) is False
    assert server.is_release_waiting_in_admin_export_queue({**queued, "distribution_mode": "video"}) is False
    assert server.is_release_waiting_in_admin_export_queue({**queued, "status": "sandbox_test", "toolost_sandbox_test": True}) is False
    assert server.is_release_waiting_in_admin_export_queue({**queued, "sandbox_test_release": True}) is False


def test_toolost_export_queue_query_excludes_all_test_release_markers():
    query = server.admin_export_pending_query()
    assert query["ddex_test_release"] == {"$ne": True}
    assert query["toolost_sandbox_test"] == {"$ne": True}
    assert query["sandbox_test_release"] == {"$ne": True}
    assert {"is_exported": {"$ne": True}} in query["$or"]
    assert query["provider_edit_status"] == {"$ne": "completed"}


def test_toolost_environment_has_separate_oauth_and_usage_records():
    assert f"_{server.TOOLOST_ENVIRONMENT}_" in server.TOOLOST_TOKEN_SETTINGS_KEY
    assert f"_{server.TOOLOST_ENVIRONMENT}_" in server.TOOLOST_OAUTH_STATE_SETTINGS_KEY
    assert f"_{server.TOOLOST_ENVIRONMENT}_" in server.TOOLOST_USAGE_SETTINGS_KEY


def test_toolost_scope_parser_removes_literal_environment_quotes_and_duplicates():
    assert server.parse_toolost_scopes(
        '"read:catalog read:analytics,write:releases read:catalog"',
        "read:profile",
    ) == ["read:catalog", "read:analytics", "write:releases"]


def test_load_toolost_token_ignores_unreadable_encrypted_record(monkeypatch):
    class SiteSettings:
        async def find_one(self, query, projection):
            return {"encrypted_value": "trb-toolost-v1:not-decryptable"}

    monkeypatch.setattr(server, "db", SimpleNamespace(site_settings=SiteSettings()))
    monkeypatch.setattr(server, "decrypt_toolost_payload", lambda value: (_ for _ in ()).throw(InvalidTag()))

    assert asyncio.run(server.load_toolost_token(include_secret=False)) is None


def test_toolost_invalid_encrypted_token_requires_reconnect_instead_of_500(monkeypatch):
    settings = SimpleNamespace(find_one=AsyncMock(return_value={"encrypted_value": "trb-toolost-v1:not-valid"}))
    monkeypatch.setattr(server, "db", SimpleNamespace(site_settings=settings))

    assert asyncio.run(server.load_toolost_token()) is None


def test_toolost_provider_error_array_keeps_provider_status(monkeypatch):
    monkeypatch.setattr(server, "get_toolost_access_token", AsyncMock(return_value="token"))
    monkeypatch.setattr(server, "reserve_toolost_api_call", AsyncMock())
    monkeypatch.setattr(server, "release_toolost_api_call_reservation", AsyncMock())
    monkeypatch.setattr(server, "record_toolost_quota_headers", AsyncMock(return_value={}))
    monkeypatch.setattr(
        server,
        "_request_toolost_api",
        lambda *_args: (422, [{"message": "Primary artist is required"}], {}),
    )

    with pytest.raises(server.HTTPException) as exc_info:
        asyncio.run(server.request_toolost_api("POST", "/releases", {}))

    assert exc_info.value.status_code == 422
    assert exc_info.value.detail["message"] == "Primary artist is required"


def test_toolost_redirect_is_not_treated_as_success(monkeypatch):
    monkeypatch.setattr(server, "get_toolost_access_token", AsyncMock(return_value="token"))
    monkeypatch.setattr(server, "reserve_toolost_api_call", AsyncMock())
    monkeypatch.setattr(server, "release_toolost_api_call_reservation", AsyncMock())
    monkeypatch.setattr(server, "record_toolost_quota_headers", AsyncMock(return_value={}))
    monkeypatch.setattr(server, "_request_toolost_api", lambda *_args: (302, {"message": "Redirected"}, {"content-type": "text/html"}))

    with pytest.raises(server.HTTPException) as exc_info:
        asyncio.run(server.request_toolost_api("POST", "/releases", {}))

    assert exc_info.value.status_code == 302


@pytest.mark.parametrize(
    "request_function",
    [server._request_toolost_api, server._request_toolost_sandbox_api],
)
@pytest.mark.parametrize(
    "payload",
    [
        {"delivery": {"platforms": ["Spotify"], "additional": {"youtube": True}}},
        {"delivery": {"platforms": ["Spotify", "YouTube Content ID"]}},
    ],
)
def test_toolost_http_boundary_blocks_content_id(monkeypatch, request_function, payload):
    remote_request = Mock()
    monkeypatch.setattr(server.requests, "request", remote_request)

    with pytest.raises(server.HTTPException) as exc_info:
        request_function("PATCH", "/releases/1255999/delivery", "token", payload)

    assert exc_info.value.status_code == 500
    assert "in-house TRB review workflow" in str(exc_info.value.detail)
    remote_request.assert_not_called()


def test_toolost_submit_youtube_rights_confirmation_is_not_content_id_opt_in():
    assert server.toolost_payload_enables_content_id(
        "/releases/1255999/submit",
        {"confirmYoutubeRights": True},
    ) is False
    assert server.toolost_payload_enables_content_id(
        "/releases/1255999",
        {"delivery": {"platforms": ["YouTube Music"], "additional": {"youtube": True}}},
    ) is True


@pytest.mark.parametrize(
    ("request_function", "base_url"),
    [
        (server._request_toolost_api, server.TOOLOST_API_BASE_URL),
        (server._request_toolost_sandbox_api, server.TOOLOST_SANDBOX_API_BASE_URL),
    ],
)
def test_toolost_http_client_requires_json_and_never_follows_redirects(monkeypatch, request_function, base_url):
    captured = {}

    class JsonResponse:
        status_code = 422
        headers = {"Content-Type": "application/json"}
        text = '{"message":"validation failed"}'

        @staticmethod
        def json():
            return {"message": "validation failed"}

    def fake_request(method, url, **kwargs):
        captured.update({"method": method, "url": url, **kwargs})
        return JsonResponse()

    monkeypatch.setattr(server.requests, "request", fake_request)

    status_code, body, _headers = request_function("PATCH", "/releases/1255999/metadata", "token", {"title": "Slow Down"})

    assert status_code == 422
    assert body == {"message": "validation failed"}
    assert captured["url"] == f"{base_url}/releases/1255999/metadata"
    assert captured["headers"]["Accept"] == "application/json"
    assert captured["headers"]["Content-Type"] == "application/json"
    assert captured["allow_redirects"] is False


def test_toolost_success_html_is_not_checkpointed(monkeypatch):
    monkeypatch.setattr(server, "get_toolost_access_token", AsyncMock(return_value="token"))
    monkeypatch.setattr(server, "reserve_toolost_api_call", AsyncMock())
    monkeypatch.setattr(server, "release_toolost_api_call_reservation", AsyncMock())
    monkeypatch.setattr(server, "record_toolost_quota_headers", AsyncMock(return_value={}))
    monkeypatch.setattr(
        server,
        "_request_toolost_api",
        lambda *_args: (200, {"message": "<html>maintenance</html>"}, {}),
    )

    with pytest.raises(server.HTTPException) as exc_info:
        asyncio.run(server.request_toolost_api("POST", "/releases", {}))

    assert exc_info.value.status_code == 502
    assert "instead of JSON" in exc_info.value.detail["message"]


def test_guarded_toolost_sandbox_request_reserves_tracks_and_releases(monkeypatch):
    reserve = AsyncMock(return_value={"local_calls": 1})
    release = AsyncMock()
    record_headers = AsyncMock(return_value={"remote_remaining": 4999})
    monkeypatch.setattr(server, "get_toolost_sandbox_access_token", AsyncMock(return_value="sandbox-token"))
    monkeypatch.setattr(server, "reserve_toolost_api_call", reserve)
    monkeypatch.setattr(server, "release_toolost_api_call_reservation", release)
    monkeypatch.setattr(server, "record_toolost_quota_headers", record_headers)
    monkeypatch.setattr(
        server,
        "_request_toolost_sandbox_api",
        lambda *_args: (
            200,
            {"data": {"id": "sandbox-me"}},
            {"Content-Type": "application/json", "X-Api-Quota-Remaining": "4999"},
        ),
    )

    response = asyncio.run(server.request_toolost_sandbox_api("GET", "/me"))

    assert response["status_code"] == 200
    assert response["body"]["data"]["id"] == "sandbox-me"
    reserve.assert_awaited_once_with(usage_settings_key=server.TOOLOST_SANDBOX_USAGE_SETTINGS_KEY)
    record_headers.assert_awaited_once()
    assert record_headers.await_args.kwargs == {
        "usage_settings_key": server.TOOLOST_SANDBOX_USAGE_SETTINGS_KEY,
    }
    release.assert_awaited_once_with(usage_settings_key=server.TOOLOST_SANDBOX_USAGE_SETTINGS_KEY)
    assert server.TOOLOST_SANDBOX_USAGE_SETTINGS_KEY != server.TOOLOST_USAGE_SETTINGS_KEY


def test_guarded_toolost_sandbox_request_releases_reservation_on_failure(monkeypatch):
    reserve = AsyncMock(return_value={"local_calls": 1})
    release = AsyncMock()
    ambiguous = AsyncMock()
    monkeypatch.setattr(server, "get_toolost_sandbox_access_token", AsyncMock(return_value="sandbox-token"))
    monkeypatch.setattr(server, "reserve_toolost_api_call", reserve)
    monkeypatch.setattr(server, "release_toolost_api_call_reservation", release)
    monkeypatch.setattr(server, "record_toolost_ambiguous_remote_call", ambiguous)
    monkeypatch.setattr(
        server,
        "_request_toolost_sandbox_api",
        lambda *_args: (_ for _ in ()).throw(RuntimeError("sandbox disconnected")),
    )

    with pytest.raises(RuntimeError, match="sandbox disconnected"):
        asyncio.run(server.request_toolost_sandbox_api("POST", "/releases", {"title": "Test"}))

    reserve.assert_awaited_once_with(usage_settings_key=server.TOOLOST_SANDBOX_USAGE_SETTINGS_KEY)
    ambiguous.assert_awaited_once_with(usage_settings_key=server.TOOLOST_SANDBOX_USAGE_SETTINGS_KEY)
    release.assert_awaited_once_with(usage_settings_key=server.TOOLOST_SANDBOX_USAGE_SETTINGS_KEY)


def test_guarded_toolost_sandbox_request_rejects_maintenance_html(monkeypatch):
    reserve = AsyncMock(return_value={"local_calls": 1})
    release = AsyncMock()
    monkeypatch.setattr(server, "get_toolost_sandbox_access_token", AsyncMock(return_value="sandbox-token"))
    monkeypatch.setattr(server, "reserve_toolost_api_call", reserve)
    monkeypatch.setattr(server, "release_toolost_api_call_reservation", release)
    monkeypatch.setattr(server, "record_toolost_quota_headers", AsyncMock(return_value={}))
    monkeypatch.setattr(
        server,
        "_request_toolost_sandbox_api",
        lambda *_args: (
            200,
            {"message": "<!doctype html><html><body>TRB maintenance</body></html>"},
            {"Content-Type": "text/html; charset=utf-8"},
        ),
    )

    with pytest.raises(server.HTTPException) as exc_info:
        asyncio.run(server.request_toolost_sandbox_api("POST", "/releases", {"title": "Test"}))

    assert exc_info.value.status_code == 502
    assert "instead of JSON" in exc_info.value.detail["message"]
    release.assert_awaited_once_with(usage_settings_key=server.TOOLOST_SANDBOX_USAGE_SETTINGS_KEY)


def test_legacy_sandbox_me_uses_guarded_request(monkeypatch):
    guarded_request = AsyncMock(return_value={"body": {"id": "sandbox-me"}})
    monkeypatch.setattr(server, "get_current_user", AsyncMock(return_value={"_id": "admin-1"}))
    monkeypatch.setattr(server, "require_admin_panel_access", lambda *_args: None)
    monkeypatch.setattr(server, "request_toolost_sandbox_api", guarded_request)

    response = asyncio.run(server.test_admin_toolost_sandbox_me(SimpleNamespace()))

    guarded_request.assert_awaited_once_with("GET", "/me")
    assert response["data"] == {"id": "sandbox-me"}


def test_toolost_quota_telemetry_failure_keeps_successful_provider_response(monkeypatch):
    monkeypatch.setattr(server, "get_toolost_access_token", AsyncMock(return_value="token"))
    monkeypatch.setattr(server, "reserve_toolost_api_call", AsyncMock())
    monkeypatch.setattr(server, "release_toolost_api_call_reservation", AsyncMock())
    monkeypatch.setattr(server, "record_toolost_quota_headers", AsyncMock(side_effect=RuntimeError("mongo unavailable")))
    monkeypatch.setattr(
        server,
        "_request_toolost_api",
        lambda *_args: (201, {"data": {"id": "draft-1"}}, {"content-type": "application/json"}),
    )

    response = asyncio.run(server.request_toolost_api("POST", "/releases", {}))

    assert response["status_code"] == 201
    assert response["body"]["data"]["id"] == "draft-1"
    assert response["quota"] == {"tracking_error": True}


def test_toolost_submit_checkpoint_recovery_is_retryable_and_unlocked():
    fields = server.build_toolost_submit_checkpoint_recovery_fields()

    assert fields["toolost_production_export_status"] == "retry_pending"
    assert fields["toolost_production_export_stage"] == "submit_checkpoint"
    assert fields["toolost_production_export_locked_at"] is None
    assert "safely reconcile" in fields["toolost_production_export_error"]


class SourceMutationLeaseCollection(FakeCollection):
    async def find_one_and_update(self, query, update, projection=None, return_document=None):
        for doc in self.docs:
            if self._matches(query, doc):
                doc.update(update.get("$set") or {})
                return self._project(doc, projection)
        return None

    async def update_one(self, query, update):
        for doc in self.docs:
            if not self._matches(query, doc):
                continue
            doc.update(update.get("$set") or {})
            for key in (update.get("$unset") or {}):
                doc.pop(key, None)
            return SimpleNamespace(matched_count=1)
        return SimpleNamespace(matched_count=0)


def test_abandoned_source_mutation_lock_is_reclaimed_for_audio_upload(monkeypatch):
    stale_at = (
        datetime.now(timezone.utc)
        - timedelta(seconds=server.TOOLOST_SOURCE_MUTATION_LOCK_STALE_SECONDS + 5)
    ).isoformat()
    releases = SourceMutationLeaseCollection([{
        "id": "stale-audio-upload",
        "status": "draft",
        "toolost_source_mutation_lock_id": "abandoned-lock",
        "toolost_source_mutation_locked_at": stale_at,
    }])
    start_heartbeat = Mock()
    monkeypatch.setattr(server, "db", SimpleNamespace(releases=releases))
    monkeypatch.setattr(server, "start_toolost_source_mutation_heartbeat", start_heartbeat)

    lock_id, claimed_release = asyncio.run(
        server.claim_toolost_source_file_mutation("stale-audio-upload")
    )

    assert lock_id != "abandoned-lock"
    assert claimed_release["toolost_source_mutation_lock_id"] == lock_id
    assert claimed_release["toolost_source_mutation_heartbeat_at"]
    start_heartbeat.assert_called_once_with("stale-audio-upload", lock_id)


def test_active_source_mutation_heartbeat_still_blocks_competing_audio_upload(monkeypatch):
    old_started_at = (
        datetime.now(timezone.utc)
        - timedelta(seconds=server.TOOLOST_SOURCE_MUTATION_LOCK_STALE_SECONDS + 30)
    ).isoformat()
    fresh_heartbeat_at = datetime.now(timezone.utc).isoformat()
    releases = SourceMutationLeaseCollection([{
        "_id": "mongo-active-audio-upload",
        "id": "active-audio-upload",
        "status": "draft",
        "toolost_source_mutation_lock_id": "active-lock",
        "toolost_source_mutation_locked_at": old_started_at,
        "toolost_source_mutation_heartbeat_at": fresh_heartbeat_at,
    }])
    monkeypatch.setattr(server, "db", SimpleNamespace(releases=releases))
    monkeypatch.setattr(server, "start_toolost_source_mutation_heartbeat", Mock())

    with pytest.raises(server.HTTPException) as exc_info:
        asyncio.run(server.claim_toolost_source_file_mutation("active-audio-upload"))

    assert exc_info.value.status_code == 409
    assert releases.docs[0]["toolost_source_mutation_lock_id"] == "active-lock"


def test_source_mutation_heartbeat_renews_owned_lease(monkeypatch):
    releases = SourceMutationLeaseCollection([{
        "id": "heartbeat-audio-upload",
        "toolost_source_mutation_lock_id": "heartbeat-lock",
    }])
    monkeypatch.setattr(server, "db", SimpleNamespace(releases=releases))

    renewed = asyncio.run(
        server.heartbeat_toolost_source_file_mutation(
            "heartbeat-audio-upload",
            "heartbeat-lock",
        )
    )

    assert renewed is True
    assert releases.docs[0]["toolost_source_mutation_heartbeat_at"]


def test_source_mutation_release_stops_heartbeat_and_clears_lease(monkeypatch):
    releases = SourceMutationLeaseCollection([{
        "id": "finished-audio-upload",
        "toolost_source_mutation_lock_id": "finished-lock",
        "toolost_source_mutation_locked_at": datetime.now(timezone.utc).isoformat(),
        "toolost_source_mutation_heartbeat_at": datetime.now(timezone.utc).isoformat(),
    }])
    monkeypatch.setattr(server, "db", SimpleNamespace(releases=releases))

    async def release_with_running_heartbeat():
        heartbeat_task = asyncio.create_task(asyncio.sleep(60))
        server._toolost_source_mutation_heartbeat_tasks["finished-lock"] = heartbeat_task
        await server.release_toolost_source_file_mutation(
            "finished-audio-upload",
            "finished-lock",
        )
        return heartbeat_task

    heartbeat_task = asyncio.run(release_with_running_heartbeat())

    assert heartbeat_task.done()
    assert "finished-lock" not in server._toolost_source_mutation_heartbeat_tasks
    assert "toolost_source_mutation_lock_id" not in releases.docs[0]
    assert "toolost_source_mutation_locked_at" not in releases.docs[0]
    assert "toolost_source_mutation_heartbeat_at" not in releases.docs[0]


def test_missing_toolost_remote_draft_reset_preserves_only_lookup_checkpoints():
    fields = server.build_toolost_missing_remote_draft_reset_fields([
        "platform_lookup",
        "genre_lookup",
        "draft_created",
        "metadata",
        "delivery",
        "audio_uploaded_1",
        "tracks",
    ])

    assert fields["toolost_production_release_id"] is None
    assert fields["toolost_production_completed_stages"] == ["genre_lookup", "platform_lookup"]
    assert fields["toolost_production_audio_file_keys"] == {}
    assert fields["toolost_production_export_stage"] == "remote_draft_missing"
    assert fields["toolost_production_export_error"] is None
    assert fields["toolost_production_remote_draft_recreated_at"]


def test_toolost_payload_mapping_refresh_replays_participants_delivery_and_credits():
    fields = server.build_toolost_payload_mapping_refresh_fields([
        "platform_lookup",
        "genre_lookup",
        "draft_created",
        "metadata",
        "delivery",
        "audio_uploaded_1",
        "audio_uploaded_12",
        "tracks",
        "draft_ready",
    ])

    assert fields["toolost_production_completed_stages"] == [
        "audio_uploaded_1",
        "audio_uploaded_12",
        "draft_created",
        "genre_lookup",
        "platform_lookup",
    ]
    assert fields["toolost_production_payload_mapping_version"] == server.TOOLOST_PAYLOAD_MAPPING_VERSION
    assert fields["toolost_production_export_stage"] == "payload_mapping_refresh"
    assert fields["toolost_production_export_error"] is None
    assert fields["toolost_production_payload_mapping_refreshed_at"]


def test_toolost_reprepare_draft_replays_reviewed_stages_but_keeps_uploaded_audio():
    fields = server.build_toolost_reprepare_draft_fields([
        "platform_lookup",
        "genre_lookup",
        "draft_created",
        "metadata",
        "delivery",
        "audio_uploaded_1",
        "dolby_uploaded_1",
        "tracks",
        "draft_ready",
    ], actor_id="admin-1")

    assert fields["toolost_production_completed_stages"] == [
        "audio_uploaded_1",
        "dolby_uploaded_1",
        "draft_created",
        "genre_lookup",
        "platform_lookup",
    ]
    assert fields["toolost_production_export_status"] == "retry_pending"
    assert fields["toolost_production_export_stage"] == "manual_reprepare"
    assert fields["toolost_production_draft_ready_at"] is None
    assert fields["toolost_production_reprepare_requested_by"] == "admin-1"
    assert fields["toolost_production_reprepare_requested_at"]


def test_toolost_export_request_defaults_to_unpublished_draft_and_excludes_submit_call():
    request = server.ToolostProductionExportRequest()
    release = {
        "tracks": [{"track_number": 1}],
        "toolost_production_completed_stages": [],
    }

    assert request.submit_to_provider is False
    assert request.reprepare_draft is False
    assert server.estimate_toolost_export_calls(release, include_submit=True) == (
        server.estimate_toolost_export_calls(release, include_submit=False) + 1
    )


def test_toolost_writer_role_draft_reset_preserves_only_lookup_checkpoints():
    fields = server.build_toolost_writer_role_draft_reset_fields([
        "platform_lookup",
        "genre_lookup",
        "draft_created",
        "metadata",
        "delivery",
        "audio_uploaded_1",
        "tracks",
    ])

    assert fields["toolost_production_release_id"] is None
    assert fields["toolost_production_completed_stages"] == ["genre_lookup", "platform_lookup"]
    assert fields["toolost_production_audio_file_keys"] == {}
    assert fields["toolost_production_export_stage"] == "writer_role_draft_rebuild"
    assert fields["toolost_production_export_error"] is None
    assert fields["toolost_production_writer_role_draft_rebuilt_at"]


def test_toolost_expired_upload_key_error_detection_handles_nested_provider_response():
    error = server.HTTPException(
        status_code=422,
        detail={
            "message": "Too Lost rejected the track payload",
            "response": {
                "body": {
                    "errors": ["Upload key has expired. Request a new upload URL."],
                },
            },
        },
    )

    assert server.toolost_error_indicates_expired_upload_key(error) is True
    assert server.toolost_error_indicates_expired_upload_key(
        server.HTTPException(status_code=422, detail="Writer full name is required"),
    ) is False


def test_toolost_missing_composer_error_detection_handles_nested_provider_response():
    error = server.HTTPException(
        status_code=422,
        detail={
            "message": "Fix your track(s) metadata information",
            "response": {
                "body": {
                    "errors": [
                        'Track "Hard Times (Faith)" must have a writer with the Composer/Instrumentalist role.',
                    ],
                },
            },
        },
    )

    assert server.toolost_error_indicates_missing_composer(error) is True
    assert server.toolost_error_indicates_missing_composer(
        server.HTTPException(status_code=422, detail="Writer full name is required"),
    ) is False


def test_expired_toolost_upload_key_reset_keeps_non_audio_checkpoints():
    fields = server.build_toolost_expired_upload_key_reset_fields([
        "platform_lookup",
        "genre_lookup",
        "draft_created",
        "metadata",
        "delivery",
        "audio_uploaded_1",
        "audio_uploaded_12",
        "tracks",
    ])

    assert fields["toolost_production_completed_stages"] == [
        "delivery",
        "draft_created",
        "genre_lookup",
        "metadata",
        "platform_lookup",
    ]
    assert fields["toolost_production_audio_file_keys"] == {}
    assert fields["toolost_production_export_stage"] == "audio_upload_key_refresh"
    assert fields["toolost_production_export_error"] is None
    assert fields["toolost_production_upload_keys_refreshed_at"]


@pytest.mark.parametrize("submit_requested", [False, True])
def test_toolost_export_prepares_draft_without_calling_submit(monkeypatch, submit_requested):
    source_fingerprint = "draft-only-source-fingerprint"
    release = {
        "id": "draft-only-release",
        "status": "approved",
        "distribution_mode": "music",
        "is_exported": False,
        "exported_at": None,
        "title": "Unpublished Draft",
        "label_name": "The Record Base",
        "genre": "Rock",
        "language": "English",
        "release_date": "2026-08-07",
        "primary_artists": ["Draft Artist"],
        "primary_artists_full": [{"name": "Draft Artist", "isNewArtist": False}],
        "rights_certified": True,
        "delivery_store_mode": "all_stores",
        "tracks": [{
            "track_number": 1,
            "title": "Draft Track",
            "audio_path": "uploads/draft.wav",
            "primary_artists": ["Draft Artist"],
            "songwriter_names": ["Legal Writer"],
        }],
        "toolost_production_source_fingerprint": source_fingerprint,
        "toolost_production_release_id": "toolost-draft-1",
        "toolost_production_platform_lookup": {"platforms": ["Spotify"]},
        "toolost_production_genre_lookup": ["Rock"],
        "toolost_production_completed_stages": [
            "platform_lookup",
            "genre_lookup",
            "draft_created",
            "metadata",
            "delivery",
            "audio_uploaded_1",
            "tracks",
        ],
        "toolost_production_audio_file_keys": {"1": "current-file-key"},
        "toolost_production_export_status": "failed",
        "toolost_production_payload_mapping_version": server.TOOLOST_PAYLOAD_MAPPING_VERSION,
    }

    class ExportCollection:
        def __init__(self, document):
            self.doc = dict(document)

        def apply_update(self, update):
            self.doc.update(update.get("$set") or {})
            for key in (update.get("$unset") or {}):
                self.doc.pop(key, None)

        async def find_one(self, _query, _projection=None):
            return dict(self.doc)

        async def find_one_and_update(self, _query, update, projection=None, return_document=None):
            self.apply_update(update)
            return dict(self.doc)

        async def update_one(self, _query, update):
            self.apply_update(update)
            return SimpleNamespace(matched_count=1, modified_count=1)

    releases = ExportCollection(release)
    remote_calls = []

    async def request_toolost(method, path, payload=None):
        remote_calls.append((method, path, payload))
        if method == "GET" and path == "/releases/toolost-draft-1":
            return {"body": {"data": {"id": "toolost-draft-1", "status": "draft"}}}
        raise AssertionError(f"Unexpected Too Lost request: {method} {path}")

    ensure_store = AsyncMock()
    monkeypatch.setattr(server, "TOOLOST_ENVIRONMENT", "production")
    monkeypatch.setattr(server, "db", SimpleNamespace(releases=releases))
    monkeypatch.setattr(server, "get_current_user", AsyncMock(return_value={"_id": "admin-1"}))
    monkeypatch.setattr(server, "require_admin_panel_access", lambda *_args: None)
    monkeypatch.setattr(server, "validate_toolost_release_preflight", lambda *_args: None)
    monkeypatch.setattr(server, "build_toolost_source_fingerprint", lambda *_args: source_fingerprint)
    monkeypatch.setattr(server, "enrich_toolost_release_with_saved_artist_preferences", AsyncMock(side_effect=lambda value: value))
    monkeypatch.setattr(server, "enrich_toolost_release_with_provider_artist_preferences", AsyncMock(side_effect=lambda value: value))
    monkeypatch.setattr(server, "_ensure_toolost_export_capacity", AsyncMock())
    monkeypatch.setattr(server, "request_toolost_api", request_toolost)
    monkeypatch.setattr(server, "create_toolost_export_log", AsyncMock())
    monkeypatch.setattr(server, "ensure_release_in_store", ensure_store)
    monkeypatch.setattr(server, "log_activity_event", AsyncMock())
    monkeypatch.setattr(server, "get_toolost_usage_status_best_effort", AsyncMock(return_value={}))

    response = asyncio.run(server.export_admin_toolost_release(
        release["id"],
        server.ToolostProductionExportRequest(submit_to_provider=submit_requested),
        SimpleNamespace(),
    ))

    assert response["message"] == "delivery API draft prepared with metadata and audio; it has not been published"
    assert response["draft_ready"] is True
    assert response["provider_submitted"] is False
    assert remote_calls == [("GET", "/releases/toolost-draft-1", None)]
    assert releases.doc["toolost_production_export_status"] == "draft_ready"
    assert "draft_ready" in releases.doc["toolost_production_completed_stages"]
    assert releases.doc["is_exported"] is False
    assert releases.doc["exported_at"] is None
    ensure_store.assert_not_awaited()


@pytest.mark.parametrize("prepare_fails", [False, True])
def test_toolost_export_uploads_and_checkpoints_dolby_master(monkeypatch, tmp_path, prepare_fails):
    source_fingerprint = "dolby-source-fingerprint"
    release = {
        "id": "dolby-export-release",
        "status": "approved",
        "distribution_mode": "music",
        "is_exported": False,
        "title": "Spatial Release",
        "label_name": "The Record Base",
        "genre": "Rock",
        "language": "English",
        "release_date": "2026-08-07",
        "primary_artists": ["Spatial Artist"],
        "rights_certified": True,
        "delivery_store_mode": "all_stores",
        "tracks": [{
            "track_number": 1,
            "title": "Spatial Track",
            "audio_path": "uploads/stereo.wav",
            "atmos_audio_path": "uploads/spatial.wav",
            "atmos_qc_status": "passed",
            "dolby_atmos_enabled": True,
            "primary_artists": ["Spatial Artist"],
            "songwriter_names": ["Spatial Writer"],
        }],
        "toolost_production_source_fingerprint": source_fingerprint,
        "toolost_production_release_id": "73518",
        "toolost_production_platform_lookup": {"platforms": ["Spotify"]},
        "toolost_production_genre_lookup": ["Rock"],
        "toolost_production_completed_stages": [
            "platform_lookup", "genre_lookup", "draft_created", "metadata", "delivery", "audio_uploaded_1",
        ],
        "toolost_production_audio_file_keys": {"1": "stereo-file-key"},
        "toolost_production_dolby_file_keys": {},
        "toolost_production_export_status": "failed",
        "toolost_production_payload_mapping_version": server.TOOLOST_PAYLOAD_MAPPING_VERSION,
    }

    class ExportCollection:
        def __init__(self, document):
            self.doc = dict(document)

        def apply_update(self, update):
            self.doc.update(update.get("$set") or {})
            for key in (update.get("$unset") or {}):
                self.doc.pop(key, None)

        async def find_one(self, _query, _projection=None):
            return dict(self.doc)

        async def find_one_and_update(self, _query, update, **_kwargs):
            self.apply_update(update)
            return dict(self.doc)

        async def update_one(self, _query, update):
            self.apply_update(update)
            return SimpleNamespace(matched_count=1, modified_count=1)

    releases = ExportCollection(release)
    remote_calls = []
    manually_attached_in_toolost = False

    async def request_toolost(method, path, payload=None):
        remote_calls.append((method, path, payload))
        if method == "GET" and path == "/releases/73518":
            remote_track = {"id": 98341}
            if manually_attached_in_toolost:
                remote_track["dolbyFileKey"] = "external/tracks/v1/releases/73518/dolby/manual-spatial.flac"
            return {"body": {"data": {"id": 73518, "status": "draft", "tracks": [remote_track]}}}
        if method == "POST" and path.endswith("/tracks/upload-url"):
            assert payload == {
                "kind": "dolby",
                "fileName": "Spatial-Track-dolby.flac",
                "contentType": "audio/flac",
            }
            return {"body": {"data": {
                "uploadUrl": "https://uploads.example.test/dolby",
                "fileKey": "external/tracks/v1/releases/73518/dolby/spatial.flac",
                "method": "PUT",
            }}}
        if method == "PUT" and path == "/releases/73518/tracks":
            return {"body": {"data": {"tracks": payload["tracks"]}}}
        if method == "POST" and path == "/releases/73518/submit":
            return {"body": {"data": {"status": "submitted"}}}
        raise AssertionError(f"Unexpected Too Lost request: {method} {path}")

    dolby_flac = tmp_path / "spatial.flac"
    dolby_flac.write_bytes(b"fake-dolby-flac")
    upload_file = Mock()
    monkeypatch.setattr(server, "TOOLOST_ENVIRONMENT", "production")
    monkeypatch.setattr(server, "db", SimpleNamespace(releases=releases))
    monkeypatch.setattr(server, "get_current_user", AsyncMock(return_value={"_id": "admin-1"}))
    monkeypatch.setattr(server, "require_admin_panel_access", lambda *_args: None)
    monkeypatch.setattr(server, "validate_toolost_release_preflight", lambda *_args: None)
    monkeypatch.setattr(server, "build_toolost_source_fingerprint", lambda *_args: source_fingerprint)
    monkeypatch.setattr(server, "enrich_toolost_release_with_saved_artist_preferences", AsyncMock(side_effect=lambda value: value))
    monkeypatch.setattr(server, "enrich_toolost_release_with_provider_artist_preferences", AsyncMock(side_effect=lambda value: value))
    monkeypatch.setattr(server, "_ensure_toolost_export_capacity", AsyncMock())
    monkeypatch.setattr(server, "request_toolost_api", request_toolost)
    dolby_prepare = AsyncMock(
        return_value=dolby_flac,
        side_effect=(
            server.HTTPException(status_code=500, detail="FFmpeg cannot encode this ADM channel layout")
            if prepare_fails
            else None
        ),
    )
    monkeypatch.setattr(server, "prepare_toolost_dolby_flac", dolby_prepare)
    monkeypatch.setattr(server, "put_toolost_presigned_file", upload_file)
    monkeypatch.setattr(server, "create_toolost_export_log", AsyncMock())
    monkeypatch.setattr(server, "ensure_release_in_store", AsyncMock())
    monkeypatch.setattr(server, "log_audit_event", AsyncMock())
    monkeypatch.setattr(server, "get_release_owner", AsyncMock(return_value=None))
    monkeypatch.setattr(server, "log_activity_event", AsyncMock())
    monkeypatch.setattr(server, "get_toolost_usage_status_best_effort", AsyncMock(return_value={}))

    response = asyncio.run(server.export_admin_toolost_release(
        release["id"],
        server.ToolostProductionExportRequest(),
        SimpleNamespace(),
    ))

    track_request = next(payload for method, path, payload in remote_calls if method == "PUT" and path.endswith("/tracks"))
    assert response["draft_ready"] is True
    assert track_request["tracks"][0]["audioFileKey"] == "stereo-file-key"
    if prepare_fails:
        assert "dolbyFileKey" not in track_request["tracks"][0]
        assert response["manual_completion_required"] is True
        assert len(response["manual_completion_checklist"]) == 4
        assert releases.doc["toolost_production_dolby_manual_completion"]["1"]["track_number"] == 1
        upload_file.assert_not_called()
        manually_attached_in_toolost = True
        publish_response = asyncio.run(server.export_admin_toolost_release(
            release["id"],
            server.ToolostProductionExportRequest(submit_to_provider=True),
            SimpleNamespace(),
        ))
        assert publish_response["provider_submitted"] is True
        assert publish_response["manual_completion_required"] is False
        assert releases.doc["toolost_production_dolby_file_keys"]["1"].endswith("/dolby/manual-spatial.flac")
        assert releases.doc["toolost_production_manual_completion_checklist"] == []
    else:
        assert track_request["tracks"][0]["dolbyFileKey"].endswith("/dolby/spatial.flac")
        assert response["manual_completion_required"] is False
        assert releases.doc["toolost_production_dolby_file_keys"] == {
            "1": "external/tracks/v1/releases/73518/dolby/spatial.flac",
        }
        upload_file.assert_called_once_with(
            "https://uploads.example.test/dolby",
            dolby_flac,
            {},
            "PUT",
        )


@pytest.mark.parametrize(
    "recovery_scenario",
    ["tracks", "submit", "payload_mapping", "manual_reprepare", "composer_metadata", "composer_rebuild"],
)
def test_toolost_export_recovers_expired_audio_keys_and_stale_payload_mapping(monkeypatch, tmp_path, recovery_scenario):
    source_fingerprint = "stable-source-fingerprint"
    release = {
        "id": "expired-upload-key-release",
        "status": "approved",
        "distribution_mode": "music",
        "is_exported": False,
        "title": "Fresh Upload Key",
        "label_name": "TRB Select",
        "genre": "Rock",
        "language": "English",
        "release_date": "2026-08-07",
        "primary_artists": ["Example Artist"],
        "primary_artists_full": [
            {"name": "Example Artist"},
            {"name": "Featured Guest"},
        ],
        "featured_artists": ["Featured Guest"],
        "rights_certified": True,
        "delivery_store_mode": "all_stores",
        "additional_delivery_services": ["lyricfind"],
        "additional_delivery_rights_confirmations": {"lyricfind": True},
        "tracks": [{
            "track_number": 1,
            "title": "Example Track",
            "audio_path": "uploads/example.wav",
            "primary_artists": ["Example Artist", "Featured Guest"],
            "featured_artists": ["Featured Guest"],
            "songwriter_names": ["Example Writer"],
            "credits": [
                {"name": "Example Writer", "role": "composer"},
                {"name": "Legal Lyricist", "role": "author"},
                {"name": "Example Producer", "role": "producer"},
            ],
        }],
        "toolost_production_source_fingerprint": source_fingerprint,
        "toolost_production_release_id": "toolost-release-1",
        "toolost_production_platform_lookup": {
            "platforms": (
                ["Spotify", "YouTube Music"]
                if recovery_scenario == "payload_mapping"
                else ["Spotify"]
            ),
        },
        "toolost_production_genre_lookup": ["Rock"],
        "toolost_production_completed_stages": [
            "platform_lookup",
            "genre_lookup",
            "draft_created",
            "metadata",
            "delivery",
            "audio_uploaded_1",
            "draft_ready",
        ] + (["tracks"] if recovery_scenario in {"submit", "payload_mapping", "manual_reprepare", "composer_metadata", "composer_rebuild"} else []),
        "toolost_production_audio_file_keys": {"1": "expired-file-key"},
        "toolost_production_export_status": "draft_ready",
    }
    if recovery_scenario != "payload_mapping":
        release["toolost_production_payload_mapping_version"] = server.TOOLOST_PAYLOAD_MAPPING_VERSION
    else:
        # Simulate a draft prepared by the prior mapping, when this TRB-only
        # add-on was also sent to Too Lost. The refreshed delivery must omit it
        # and must require a separate publish request.
        release["toolost_production_payload_mapping_version"] = 10
        release["additional_delivery_services"] = ["youtube_content_id"]
        release["additional_delivery_rights_confirmations"] = {"youtube_content_id": True}

    class ExportCollection:
        def __init__(self, document):
            self.doc = dict(document)

        def apply_update(self, update):
            self.doc.update(update.get("$set") or {})
            for key in (update.get("$unset") or {}):
                self.doc.pop(key, None)

        async def find_one(self, _query, _projection=None):
            return dict(self.doc)

        async def find_one_and_update(self, _query, update, projection=None, return_document=None):
            self.apply_update(update)
            return dict(self.doc)

        async def update_one(self, _query, update):
            self.apply_update(update)
            return SimpleNamespace(matched_count=1, modified_count=1)

    releases = ExportCollection(release)
    remote_calls = []
    submit_calls = 0
    track_calls = 0

    async def request_toolost(method, path, payload=None):
        nonlocal submit_calls, track_calls
        remote_calls.append((method, path, payload))
        if method == "GET" and path in {"/releases/toolost-release-1", "/releases/toolost-release-2"}:
            return {"body": {"data": {"id": path.rsplit("/", 1)[-1]}}}
        if method == "POST" and path == "/releases":
            return {"body": {"data": {"id": "toolost-release-2"}}}
        if method == "POST" and path.endswith("/tracks/upload-url"):
            return {
                "body": {
                    "data": {
                        "uploadUrl": "https://uploads.example.test/fresh",
                        "fileKey": "fresh-file-key",
                        "method": "PUT",
                    },
                },
            }
        if method == "PATCH" and path.endswith("/metadata"):
            return {"body": {"data": payload}}
        if method == "PATCH" and path.endswith("/delivery"):
            return {"body": {"data": payload}}
        if method == "PUT" and path.endswith("/tracks"):
            track_calls += 1
            if recovery_scenario == "tracks" and track_calls == 1:
                raise server.HTTPException(
                    status_code=422,
                    detail={"message": "Upload key has expired. Request a new upload URL."},
                )
            return {"body": {"data": {"tracks": payload["tracks"]}}}
        if method == "POST" and path.endswith("/submit"):
            submit_calls += 1
            if recovery_scenario == "submit" and submit_calls == 1:
                raise server.HTTPException(
                    status_code=422,
                    detail={"message": "Upload key has expired. Request a new upload URL."},
                )
            if recovery_scenario == "composer_metadata" and submit_calls == 1:
                raise server.HTTPException(
                    status_code=422,
                    detail={
                        "message": "Fix your track(s) metadata information",
                        "errors": [
                            'Track "Hard Times (Faith)" must have a writer with the Composer/Instrumentalist role.',
                        ],
                    },
                )
            if recovery_scenario == "composer_rebuild" and submit_calls <= 2:
                raise server.HTTPException(
                    status_code=422,
                    detail={
                        "message": "Fix your track(s) metadata information",
                        "errors": [
                            'Track "Hard Times (Faith)" must have a writer with the Composer/Instrumentalist role.',
                        ],
                    },
                )
            return {"body": {"data": {"status": "submitted"}}}
        if method == "DELETE" and path == "/releases/toolost-release-1":
            return {"body": {"message": "deleted"}}
        raise AssertionError(f"Unexpected Too Lost request: {method} {path}")

    flac_path = tmp_path / "example.flac"
    flac_path.write_bytes(b"fake-flac")
    quota_check = AsyncMock()
    upload_file = Mock()
    monkeypatch.setattr(server, "TOOLOST_ENVIRONMENT", "production")
    monkeypatch.setattr(server, "db", SimpleNamespace(releases=releases))
    monkeypatch.setattr(server, "get_current_user", AsyncMock(return_value={"_id": "admin-1"}))
    monkeypatch.setattr(server, "require_admin_panel_access", lambda *_args: None)
    monkeypatch.setattr(server, "validate_toolost_release_preflight", lambda *_args: None)
    monkeypatch.setattr(server, "build_toolost_source_fingerprint", lambda *_args: source_fingerprint)
    monkeypatch.setattr(server, "_ensure_toolost_export_capacity", quota_check)
    monkeypatch.setattr(server, "request_toolost_api", request_toolost)
    monkeypatch.setattr(server, "prepare_toolost_flac", AsyncMock(return_value=flac_path))
    monkeypatch.setattr(server, "put_toolost_presigned_file", upload_file)
    monkeypatch.setattr(server, "create_toolost_export_log", AsyncMock())
    monkeypatch.setattr(server, "ensure_release_in_store", AsyncMock())
    monkeypatch.setattr(server, "log_audit_event", AsyncMock())
    monkeypatch.setattr(server, "get_release_owner", AsyncMock(return_value=None))
    monkeypatch.setattr(server, "log_activity_event", AsyncMock())
    monkeypatch.setattr(server, "get_toolost_usage_status_best_effort", AsyncMock(return_value={}))

    response = asyncio.run(server.export_admin_toolost_release(
        release["id"],
        server.ToolostProductionExportRequest(
            submit_to_provider=recovery_scenario != "manual_reprepare",
            reprepare_draft=recovery_scenario == "manual_reprepare",
        ),
        SimpleNamespace(),
    ))
    if recovery_scenario in {"payload_mapping", "composer_rebuild"}:
        assert response["draft_ready"] is True
        assert response["provider_submitted"] is False
        response = asyncio.run(server.export_admin_toolost_release(
            release["id"],
            server.ToolostProductionExportRequest(submit_to_provider=True),
            SimpleNamespace(),
        ))

    track_requests = [payload for method, path, payload in remote_calls if method == "PUT" and path.endswith("/tracks")]
    upload_url_requests = [call for call in remote_calls if call[0] == "POST" and call[1].endswith("/tracks/upload-url")]
    if recovery_scenario == "manual_reprepare":
        assert response["message"] == "delivery API draft reprepared with current metadata, delivery, and tracks; it has not been published"
        assert response["draft_ready"] is True
        assert response["provider_submitted"] is False
        assert submit_calls == 0
        assert track_calls == 1
        assert upload_url_requests == []
        assert any(method == "PATCH" and path.endswith("/metadata") for method, path, _payload in remote_calls)
        assert any(method == "PATCH" and path.endswith("/delivery") for method, path, _payload in remote_calls)
        assert releases.doc["toolost_production_audio_file_keys"] == {"1": "expired-file-key"}
        assert releases.doc["toolost_production_reprepare_requested_by"] == "admin-1"
        assert releases.doc["toolost_production_reprepare_requested_at"]
        assert releases.doc["toolost_production_reprepared_at"]
        assert "draft_ready" in releases.doc["toolost_production_completed_stages"]
        assert quota_check.await_count == 1
        upload_file.assert_not_called()
        return
    assert response["message"] == "Release submitted to delivery API and moved to pending distribution"
    expected_submit_calls = 3 if recovery_scenario == "composer_rebuild" else 2 if recovery_scenario in {"submit", "composer_metadata"} else 1
    assert submit_calls == expected_submit_calls
    expected_track_calls = 2 if recovery_scenario in {"tracks", "composer_rebuild"} else 1
    assert track_calls == expected_track_calls
    preserves_audio = recovery_scenario in {"payload_mapping", "composer_metadata"}
    assert len(upload_url_requests) == (0 if preserves_audio else 1)
    expected_file_key = "expired-file-key" if preserves_audio else "fresh-file-key"
    assert track_requests[-1]["tracks"][0]["audioFileKey"] == expected_file_key
    assert releases.doc["toolost_production_audio_file_keys"] == {"1": expected_file_key}
    assert "submitted" in releases.doc["toolost_production_completed_stages"]
    assert quota_check.await_count == (
        3 if recovery_scenario == "composer_rebuild"
        else 2 if recovery_scenario == "payload_mapping"
        else 1 if preserves_audio
        else 2
    )
    if recovery_scenario in {"payload_mapping", "composer_metadata"}:
        metadata_requests = [payload for method, path, payload in remote_calls if method == "PATCH" and path.endswith("/metadata")]
        delivery_requests = [payload for method, path, payload in remote_calls if method == "PATCH" and path.endswith("/delivery")]
        if recovery_scenario == "payload_mapping":
            assert metadata_requests[0]["participants"] == [{"name": "Example Artist", "role": ["primary"]}]
            assert delivery_requests[0] == {"delivery": {"platforms": ["Spotify", "YouTube Music"]}}
            submit_requests = [
                payload
                for method, path, payload in remote_calls
                if method == "POST" and path.endswith("/submit")
            ]
            assert submit_requests[-1]["confirmYoutubeRights"] is True
        assert track_requests[-1]["tracks"][0]["artists"] == [
            {"name": "Example Artist", "role": ["primary"]},
            {"name": "Featured Guest", "role": ["featuring"]},
        ]
        expected_example_writer_roles = (
            ["composer", "instrumentalist"]
            if recovery_scenario == "composer_metadata"
            else ["composer"]
        )
        assert track_requests[-1]["tracks"][0]["writers"] == [
            {"name": "Example Writer", "role": expected_example_writer_roles},
            {"name": "Legal Lyricist", "role": ["lyricist"]},
        ]
        assert track_requests[-1]["tracks"][0]["credits"] == [
            {"name": "Example Producer", "role": ["producer"]},
        ]
        assert releases.doc["toolost_production_payload_mapping_version"] == server.TOOLOST_PAYLOAD_MAPPING_VERSION
        if recovery_scenario == "composer_metadata":
            assert releases.doc["toolost_production_writer_roles_refreshed_at"]
            assert releases.doc["toolost_production_writer_role_fallback"] == "composer_instrumentalist"
        upload_file.assert_not_called()
    elif recovery_scenario == "composer_rebuild":
        assert releases.doc["toolost_production_release_id"] == "toolost-release-2"
        assert releases.doc["toolost_production_replaced_writer_role_draft_id"] == "toolost-release-1"
        assert releases.doc["toolost_production_writer_role_draft_rebuilt_at"]
        assert releases.doc["toolost_production_writer_role_fallback"] == "composer_instrumentalist"
        assert track_requests[-1]["tracks"][0]["writers"] == [
            {"name": "Example Writer", "role": ["composer", "instrumentalist"]},
            {"name": "Legal Lyricist", "role": ["lyricist"]},
        ]
        upload_file.assert_called_once_with(
            "https://uploads.example.test/fresh",
            flac_path,
            {},
            "PUT",
        )
        assert ("DELETE", "/releases/toolost-release-1", None) in remote_calls
    else:
        assert releases.doc["toolost_production_upload_keys_refreshed_at"]
        upload_file.assert_called_once_with(
            "https://uploads.example.test/fresh",
            flac_path,
            {},
            "PUT",
        )


def test_resolve_media_binary_rejects_missing_configured_path(tmp_path):
    assert server.resolve_media_binary("ffmpeg", str(tmp_path / "missing-ffmpeg")) is None


def test_run_media_command_reports_spawn_failure():
    result = asyncio.run(server.run_media_command("/definitely/missing/trb-media-tool"))

    assert result["returncode"] == 127
    assert "Could not start media tool" in result["stderr"]


def test_catalog_migration_submission_requires_full_metadata_and_credits():
    release = {
        "is_catalog_migration": True,
        "title": "Existing Release",
        "genre": "Pop",
        "language": "English",
        "release_date": "2026-09-01",
        "release_format": "Single",
        "release_timezone": "America/Denver",
        "license_type": "Copyright",
        "territories": "Worldwide",
        "catalog_migration_current_distributor": "Previous Distributor",
        "original_release_date": "2025-01-01",
        "original_upc": "123456789012",
        "original_isrc": "USABC1234567",
        "primary_artists_full": [{"name": "Example Artist", "isNewArtist": False}],
        "tracks": [{"title": "Example Track", "isrc": "USABC1234567", "language": "English", "credits": []}],
        "delivery_store_mode": "all_stores",
    }

    errors = server.get_catalog_migration_submission_errors(release)

    assert "artist mapping is incomplete for Example Artist" in errors
    assert "track 1 needs a songwriter credit with a Composer or Lyricist role" in errors

    release["primary_artists_full"][0]["spotifyUri"] = "spotify:artist:123"
    release["tracks"][0]["credits"] = [{"name": "Legal Writer", "roles": ["Composer"]}]

    assert server.get_catalog_migration_submission_errors(release) == []


def test_find_bank_adjustment_target_user_supports_string_ids(monkeypatch):
    target = {"_id": "artist-string-id", "role": "artist", "email": "artist@example.com"}

    class Users:
        def __init__(self):
            self.queries = []

        async def find_one(self, query):
            self.queries.append(query)
            return target if query == {"_id": "artist-string-id"} else None

    users = Users()
    monkeypatch.setattr(server, "db", SimpleNamespace(users=users))

    result = asyncio.run(server.find_bank_adjustment_target_user("artist-string-id"))

    assert result == target
    assert users.queries == [{"_id": "artist-string-id"}]


def test_find_bank_adjustment_target_user_prefers_object_id_lookup(monkeypatch):
    target_id = server.ObjectId()
    target = {"_id": target_id, "role": "artist", "email": "artist@example.com"}

    class Users:
        def __init__(self):
            self.queries = []

        async def find_one(self, query):
            self.queries.append(query)
            return target if query == {"_id": target_id} else None

    users = Users()
    monkeypatch.setattr(server, "db", SimpleNamespace(users=users))

    result = asyncio.run(server.find_bank_adjustment_target_user(str(target_id)))

    assert result == target
    assert users.queries == [{"_id": target_id}]
