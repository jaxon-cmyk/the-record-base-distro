import asyncio
import io
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest
from fastapi.testclient import TestClient

from backend.tests.test_api_contract import server


def run(coro):
    return asyncio.run(coro)


def test_test_key_creates_only_sandbox_release(monkeypatch):
    inserted = []

    async def insert_one(doc):
        inserted.append(dict(doc))

    monkeypatch.setattr(server, "db", SimpleNamespace(
        developer_sandbox_releases=SimpleNamespace(insert_one=insert_one),
    ))
    monkeypatch.setattr(server, "set_developer_api_user", AsyncMock(return_value=({"_id": "owner-1"}, {"mode": "test"})))
    live_create = AsyncMock(side_effect=AssertionError("live release path was called"))
    monkeypatch.setattr(server, "create_release", live_create)
    payload = server.ReleaseCreate(title="Sandbox", genre="Pop", language="en", release_date="2026-11-01")

    result = run(server.developer_v1_create_release(payload, SimpleNamespace()))

    assert result["id"].startswith("sandbox_")
    assert result["owner_user_id"] == "owner-1"
    assert result["sandbox"] is True
    assert result["delivered"] is False
    assert inserted[0]["status"] == "draft"
    live_create.assert_not_awaited()


def test_developer_release_rejects_ignored_fields_and_bad_codes():
    async def check(body, model=server.ReleaseCreate):
        request = SimpleNamespace(json=AsyncMock(return_value=body))
        await server.validate_developer_release_request(request, model)

    base = {"title": "River Lights", "genre": "Afrobeats", "language": "English", "release_date": "2026-12-04"}
    for extra, expected in (
        ({"label_name": "Ignored"}, "label_name"),
        ({"copyright_year": 2024}, "copyright_year"),
        ({"preorder_date": "2026-11-20"}, "preorder_date"),
        ({"generate_codes": True}, "generate_codes"),
        ({"ai_usage": "none"}, "ai_usage"),
        ({"upc": "012-345-678-905"}, "upc"),
        ({"tracks": [{"title": "River Lights", "primary_artists": ["Example Artist"], "isrc": "NG-ABC-24-00001"}]}, "isrc"),
        ({"tracks": [{"title": "River Lights", "preview_start_time": "00:30"}]}, "preview_start_time"),
        ({"featured_artists": ["Guest Artist"]}, "tracks[].featured_artists"),
    ):
        with pytest.raises(server.HTTPException) as error:
            run(check({**base, **extra}))
        assert error.value.status_code == 422
        assert expected in str(error.value.detail)

    run(check({**base, "upc": "012345678905", "tracks": [{
        "title": "River Lights", "primary_artists": ["Example Artist"], "isrc": "NGABC2400001", "language": "Yoruba",
        "featured_artists": ["Guest Artist"],
        "credits": [{"name": "Writer", "role": "Composer"}],
    }]}))


def test_developer_track_metadata_reaches_delivery_payload():
    data = server.ReleaseCreate(
        title="River Lights", genre="Afrobeats", language="English", release_date="2026-12-04",
        primary_artists=["Example Artist"], tracks=[{
            "title": "River Lights", "primary_artists": ["Example Artist"], "isrc": "NGABC2400001", "language": "Yoruba",
            "featured_artists": ["Guest Artist"],
            "credits": [
                {"name": "Composer A", "role": "Composer"},
                {"name": "Lyricist B", "role": "Lyricist"},
                {"name": "Producer C", "role": "Producer"},
            ],
        }],
    )
    tracks = server.normalize_release_tracks(
        data, genre=data.genre, language=data.language,
        primary_artists=[{"name": "Example Artist", "isNewArtist": False}],
    )
    release = {
        "title": data.title, "genre": data.genre, "language": data.language,
        "primary_artists": ["Example Artist"],
        "primary_artists_full": [{"name": "Example Artist", "isNewArtist": False}],
        "tracks": tracks,
    }
    payload = server.build_toolost_track_payload(release, tracks[0], "audio-file-key", 1)
    assert payload["isrc"] == "NGABC2400001"
    assert payload["language"] == "yo"
    assert {artist["name"]: artist["role"] for artist in payload["artists"]} == {
        "Example Artist": ["primary"], "Guest Artist": ["featuring"],
    }
    assert {writer["name"]: writer["role"] for writer in payload["writers"]} == {
        "Composer A": ["composer"], "Lyricist B": ["lyricist"],
    }
    assert payload["credits"] == [{"name": "Producer C", "role": ["producer"]}]


def test_developer_transfer_codes_compilation_and_copyright_reach_delivery(monkeypatch):
    monkeypatch.setattr(server, "build_export_artwork_url", lambda _release: "https://cdn.example.test/cover.jpg")
    release = {
        "title": "River Lights", "genre": "Afrobeats", "secondary_genre": "Pop",
        "language": "English", "release_date": "2026-12-04", "original_release_date": "2024-06-14",
        "release_format": "Compilation", "upc": "012345678905",
        "p_line": "℗ 2024 Original Master Owner", "c_line": "© 2025 Publishing Owner",
        "primary_artists": ["Example Artist"],
        "tracks": [{"title": "River Lights", "isrc": "NGABC2400001"}],
    }
    payload = server.build_toolost_metadata_payload(release)
    assert payload["type"] == "Compilation"
    assert payload["secondaryGenre"] == server.normalize_toolost_genre("Pop")
    assert payload["originalReleaseDate"] == "2024-06-14"
    assert payload["upc"] == "012345678905"
    assert payload["pYear"] == 2024
    assert payload["cYear"] == 2025


def test_developer_release_http_rejects_ignored_fields_and_normalizes_sandbox(monkeypatch):
    inserted = []
    monkeypatch.setattr(server, "db", SimpleNamespace(
        developer_sandbox_releases=SimpleNamespace(insert_one=AsyncMock(side_effect=lambda doc: inserted.append(dict(doc)))),
    ))
    monkeypatch.setattr(server, "set_developer_api_user", AsyncMock(return_value=({"_id": "owner-1"}, {"mode": "test"})))
    client = TestClient(server.app)
    base = {"title": "River Lights", "genre": "Afrobeats", "language": "English", "release_date": "2026-12-04"}
    bad = client.post("/api/v1/releases", json={**base, "copyright_year": 2024})
    assert bad.status_code == 422
    assert "copyright_year" in bad.json()["detail"]

    accepted = client.post("/api/v1/releases", json={**base, "primary_artists": ["Example Artist"], "tracks": [{
        "title": "River Lights", "primary_artists": ["Example Artist"], "isrc": "NGABC2400001", "language": "Yoruba",
        "featured_artists": ["Guest Artist"],
        "credits": [{"name": "Writer", "role": "Composer"}],
    }]})
    assert accepted.status_code == 200, accepted.text
    track = accepted.json()["tracks"][0]
    assert accepted.json()["primary_artists"] == ["Example Artist"]
    assert track["primary_artists"] == ["Example Artist"]
    assert track["featured_artists"] == ["Guest Artist"]
    assert track["language"] == "Yoruba"
    assert track["credits"] == [{"name": "Writer", "role": "Composer"}]
    assert len(inserted) == 1


def test_sandbox_submission_checks_transfer_credits_and_every_track_asset(monkeypatch):
    release = {
        "id": "sandbox_one", "status": "draft", "title": "River Lights", "genre": "Afrobeats",
        "language": "English", "release_date": "2026-12-04", "rights_certified": True,
        "primary_artists": ["Example Artist"], "is_transfer": True,
        "original_release_date": "2024-06-14", "original_upc": "012345678905",
        "original_isrc": "NGABC2400001", "upc": "012345678905",
        "tracks": [
            {"title": "River Lights", "primary_artists": ["Example Artist"], "isrc": "NGABC2400001", "language": "Yoruba", "credits": [{"name": "Writer", "role": "Composer"}]},
            {"title": "Second Song", "primary_artists": ["Example Artist"], "isrc": "NGABC2400002", "language": "Igbo", "credits": [{"name": "Writer", "role": "Lyricist"}]},
        ],
        "assets": {"artwork": {"id": "cover"}, "audio_1": {"id": "track-one"}},
    }
    monkeypatch.setattr(server, "set_developer_api_user", AsyncMock(return_value=({"_id": "owner-1"}, {"mode": "test"})))
    monkeypatch.setattr(server, "developer_sandbox_release", AsyncMock(side_effect=lambda _user, _id: release))
    update = AsyncMock()
    monkeypatch.setattr(server, "db", SimpleNamespace(developer_sandbox_releases=SimpleNamespace(update_one=update)))
    with pytest.raises(server.HTTPException) as missing_audio:
        run(server.developer_v1_submit_release("sandbox_one", SimpleNamespace(), server.BackgroundTasks()))
    assert missing_audio.value.status_code == 400
    assert "every track" in str(missing_audio.value.detail)
    update.assert_not_awaited()

    release["assets"]["audio_2"] = {"id": "track-two"}
    result = run(server.developer_v1_submit_release("sandbox_one", SimpleNamespace(), server.BackgroundTasks()))
    assert result["id"] == "sandbox_one"
    update.assert_awaited_once()


def test_test_key_rejects_other_api_writes(monkeypatch):
    request = SimpleNamespace(url=SimpleNamespace(path="/api/v1/support/tickets"), state=SimpleNamespace())
    monkeypatch.setattr(server, "get_developer_api_key_from_request", AsyncMock(return_value={"mode": "test"}))
    monkeypatch.setattr(server, "resolve_developer_api_user", AsyncMock(return_value={"_id": "owner-1"}))

    with pytest.raises(server.HTTPException) as error:
        run(server.set_developer_api_user(request, ["support:write"]))

    assert error.value.status_code == 403


def test_test_key_upload_keeps_asset_out_of_live_uploads(monkeypatch, tmp_path):
    sandbox = SimpleNamespace(
        find_one=AsyncMock(return_value={"id": "sandbox_one", "owner_user_id": "owner-1", "status": "draft"}),
        update_one=AsyncMock(),
    )
    monkeypatch.setattr(server, "db", SimpleNamespace(developer_sandbox_releases=sandbox))
    monkeypatch.setattr(server, "SECURE_DOCS_ROOT", tmp_path)
    monkeypatch.setattr(server, "set_developer_api_user", AsyncMock(return_value=({"_id": "owner-1"}, {"mode": "test"})))
    live_upload = AsyncMock(side_effect=AssertionError("live upload path was called"))
    monkeypatch.setattr(server, "upload_artwork", live_upload)
    file = server.UploadFile(filename="cover.png", file=io.BytesIO(b"sandbox-artwork"))

    result = run(server.developer_v1_upload_artwork("sandbox_one", SimpleNamespace(), server.BackgroundTasks(), file))

    assert result["sandbox"] is True
    assert result["delivered"] is False
    assert list((tmp_path / "developer-sandbox" / "owner-1").iterdir())
    live_upload.assert_not_awaited()


def test_paypal_requires_user_enablement():
    with pytest.raises(server.HTTPException) as error:
        server.require_enabled_payout_method({}, "paypal")
    assert error.value.status_code == 403
    server.require_enabled_payout_method({"paypal_payout_enabled": True}, "paypal")


def test_monthly_allowance_is_reserved_by_account(monkeypatch):
    key = {"id": "key-1", "user_id": "owner-1", "scopes": ["releases:read"], "status": "active"}
    usage = SimpleNamespace(update_one=AsyncMock(return_value=SimpleNamespace(acknowledged=True)))
    monkeypatch.setattr(server, "db", SimpleNamespace(developer_api_monthly_usage=usage))
    monkeypatch.setattr(server, "get_developer_api_key_from_request", AsyncMock(return_value=key))
    monkeypatch.setattr(server, "resolve_developer_api_user", AsyncMock(return_value={"_id": "owner-1"}))
    monkeypatch.setattr(server, "get_user_entitlement_plan", lambda _user: "label")
    request = SimpleNamespace(url=SimpleNamespace(path="/api/v1/releases"), state=SimpleNamespace())

    assert run(server.set_developer_api_user(request, ["releases:read"]))[1] == key
    query, update = usage.update_one.await_args.args
    assert query["_id"].startswith("owner-1:")
    assert query["requests"] == {"$lt": 100000}
    assert update["$inc"] == {"requests": 1}

    usage.update_one.side_effect = server.DuplicateKeyError("quota reached")
    with pytest.raises(server.HTTPException) as error:
        run(server.set_developer_api_user(request, ["releases:read"]))
    assert error.value.status_code == 429


def test_webhook_secret_round_trip_and_private_url_rejected(monkeypatch):
    monkeypatch.setattr(server, "get_jwt_secret", lambda: "test-secret")
    encrypted = server.protect_developer_webhook_secret("trb_whsec_example")
    assert "trb_whsec_example" not in encrypted
    assert server.reveal_developer_webhook_secret(encrypted) == "trb_whsec_example"
    with pytest.raises(server.HTTPException):
        server.validate_developer_webhook_url("https://127.0.0.1/callback")


def test_delivery_webhook_sends_signed_event(monkeypatch):
    event = {"id": "event-1", "type": "delivery.status", "data": {"release_id": "rel-1", "status": "distributed"}}
    item = {"_id": "event-1", "id": "event-1", "webhook_id": "hook-1", "event": event, "attempts": 0}
    cursor = SimpleNamespace(sort=lambda *_args: SimpleNamespace(to_list=AsyncMock(return_value=[item])))
    outbox = SimpleNamespace(find=lambda *_args: cursor, update_many=AsyncMock(),
                             find_one_and_update=AsyncMock(return_value=item), update_one=AsyncMock())
    hooks = SimpleNamespace(find_one=AsyncMock(return_value={"url": "https://receiver.example/trb", "secret_encrypted": "protected"}))
    monkeypatch.setattr(server, "db", SimpleNamespace(
        developer_delivery_webhook_outbox=outbox, developer_delivery_webhooks=hooks,
    ))
    monkeypatch.setattr(server, "validate_developer_webhook_url", lambda url: url)
    monkeypatch.setattr(server, "reveal_developer_webhook_secret", lambda _value: "secret")
    sent = {}

    def post(url, **kwargs):
        sent.update(url=url, **kwargs)
        return SimpleNamespace(status_code=204)

    monkeypatch.setattr(server.requests, "post", post)
    run(server.process_developer_delivery_webhooks())

    assert sent["url"] == "https://receiver.example/trb"
    assert sent["headers"]["X-TRB-Event-Id"] == "event-1"
    signed = sent["headers"]["X-TRB-Timestamp"].encode() + b"." + sent["data"]
    expected = server.hmac.new(b"secret", signed, server.hashlib.sha256).hexdigest()
    assert sent["headers"]["X-TRB-Signature"] == f"sha256={expected}"
    assert outbox.update_one.await_args.args[1]["$set"]["status"] == "delivered"
    assert outbox.find_one_and_update.await_args.args[0] == {"_id": "event-1", "status": "pending"}


def test_delivery_webhook_worker_runs_independently_of_status_monitor(monkeypatch):
    calls = []

    async def scan():
        calls.append("scan")
        server._developer_webhook_stop.set()

    async def deliver():
        calls.append("deliver")

    monkeypatch.setattr(server, "scan_developer_delivery_statuses", scan)
    monkeypatch.setattr(server, "process_developer_delivery_webhooks", deliver)
    server._developer_webhook_stop.clear()
    run(server._developer_webhook_loop())
    assert calls == ["scan", "deliver"]


def test_delivery_webhook_routes_are_registered():
    paths = server.app.openapi()["paths"]
    assert "post" in paths["/api/developer/delivery-webhooks"]
    assert "get" in paths["/api/developer/delivery-webhooks"]
    assert "delete" in paths["/api/developer/delivery-webhooks/{webhook_id}"]


def test_label_webhook_ownership_covers_team(monkeypatch):
    users = SimpleNamespace(find=lambda *_args: SimpleNamespace(to_list=AsyncMock(return_value=[
        {"_id": "owner-1", "email": "owner@example.com"},
        {"_id": "member-1", "email": "member@example.com"},
    ])))
    monkeypatch.setattr(server, "db", SimpleNamespace(users=users))
    monkeypatch.setattr(server, "get_user_entitlement_plan", lambda _user: "label")
    query = run(server.developer_webhook_ownership_query({"_id": "member-1", "team_id": "owner-1", "email": "member@example.com"}))
    assert {"account_owner_id": "owner-1"} in query["$or"]
    assert "owner-1" in query["$or"][1]["owner_user_id"]["$in"]
    assert "member-1" in query["$or"][1]["owner_user_id"]["$in"]


def test_cleared_live_api_release_stays_pending_for_staff(monkeypatch):
    release = {"id": "release-1", "status": "pending", "distribution_mode": "music", "api_submission_mode": "live"}
    releases = SimpleNamespace(find_one=AsyncMock(return_value=release), update_one=AsyncMock(side_effect=AssertionError("staff approval was bypassed")))
    monkeypatch.setattr(server, "db", SimpleNamespace(releases=releases))
    monkeypatch.setattr(server, "get_release_audio_targets", lambda _release: [{"track_number": 1, "title": "Song", "audio_path": "/tmp/song.wav"}])
    monkeypatch.setattr(server, "has_prohibited_ai_material", lambda _release: False)
    monkeypatch.setattr(server, "run_levenshtein_check", AsyncMock(return_value={"passed": True}))
    monkeypatch.setattr(server, "compute_audio_file_sha1", lambda _path: "hash")
    monkeypatch.setattr(server, "run_audio_source_scan", AsyncMock(return_value={"passed": True}))
    monkeypatch.setattr(server, "run_free_ai_metadata_check", lambda *_args: {"passed": True})
    monkeypatch.setattr(server, "run_audio_qc_check", AsyncMock(return_value={"passed": True}))
    monkeypatch.setattr(server, "evaluate_cross_track_audio_risks", lambda _tracks: [])
    monkeypatch.setattr(server, "build_release_audio_scan_decision", lambda _tracks: {"scan_status": "auto_cleared", "reason": "All checks cleared", "confidence": 1.0})
    set_moderation = AsyncMock(return_value=True)
    monkeypatch.setattr(server, "set_release_moderation_state", set_moderation)

    run(server.run_release_moderation_pipeline(release["id"]))

    assert set_moderation.await_args_list[-1].args[1] == "CLEARED"
    assert release["status"] == "pending"
    releases.update_one.assert_not_awaited()


def test_complete_live_api_upload_auto_submits_to_staff_queue(monkeypatch):
    release = {"id": "release-1", "status": "draft", "distribution_mode": "music", "rights_certified": True,
               "title": "Song", "genre": "Pop", "language": "English", "release_date": "2026-11-01",
               "primary_artists": ["Artist"],
               "api_artwork_uploaded_at": "2026-10-03T00:00:00Z", "api_audio_uploaded_tracks": {"1": True},
               "tracks": [{"track_number": 1, "title": "Song", "primary_artists": ["Artist"], "credits": [{"name": "Writer", "role": "Composer"}]}]}
    collection = SimpleNamespace(find_one=AsyncMock(return_value=release), update_one=AsyncMock(return_value=SimpleNamespace(matched_count=1)))
    monkeypatch.setattr(server, "db", SimpleNamespace(releases=collection))
    submit = AsyncMock(return_value={"message": "Release submitted for review"})
    monkeypatch.setattr(server, "submit_release", submit)
    request = SimpleNamespace(state=SimpleNamespace(developer_api_key={"mode": "live", "scopes": ["releases:submit"]}))
    tasks = server.BackgroundTasks()

    result = run(server.maybe_auto_submit_live_api_release("release-1", request, tasks))

    assert result == {"state": "pending_staff_review"}
    submit.assert_awaited_once_with("release-1", request, tasks)
    assert collection.update_one.await_count == 2
    assert collection.update_one.await_args_list[0].args[0]["status"] == "draft"


def test_incomplete_live_api_upload_stays_draft(monkeypatch):
    release = {"id": "release-1", "status": "draft", "rights_certified": True, "tracks": [{"track_number": 1}]}
    collection = SimpleNamespace(find_one=AsyncMock(return_value=release), update_one=AsyncMock())
    monkeypatch.setattr(server, "db", SimpleNamespace(releases=collection))
    submit = AsyncMock()
    monkeypatch.setattr(server, "submit_release", submit)
    request = SimpleNamespace(state=SimpleNamespace(developer_api_key={"mode": "live", "scopes": ["releases:submit"]}))

    assert run(server.maybe_auto_submit_live_api_release("release-1", request, server.BackgroundTasks())) == {"state": "waiting_for_requirements"}
    submit.assert_not_awaited()
    collection.update_one.assert_not_awaited()


def test_live_api_upload_triggers_review_handoff(monkeypatch):
    key = {"mode": "live", "scopes": ["uploads:write", "releases:submit"]}
    monkeypatch.setattr(server, "set_developer_api_user", AsyncMock(return_value=({"_id": "owner-1"}, key)))
    monkeypatch.setattr(server, "upload_artwork", AsyncMock(return_value={"message": "Artwork uploaded"}))
    handoff = AsyncMock(return_value={"state": "pending_staff_review"})
    monkeypatch.setattr(server, "maybe_auto_submit_live_api_release", handoff)
    request = SimpleNamespace(state=SimpleNamespace())
    tasks = server.BackgroundTasks()
    file = server.UploadFile(filename="cover.png", file=io.BytesIO(b"art"))

    result = run(server.developer_v1_upload_artwork("release-1", request, tasks, file))

    assert result["auto_submission"] == {"state": "pending_staff_review"}
    handoff.assert_awaited_once_with("release-1", request, tasks)
