import asyncio
import importlib
import os


os.environ.setdefault("MONGO_URL", "mongodb://localhost:27017")
os.environ.setdefault("DB_NAME", "test_db")
os.environ.setdefault("JWT_SECRET", "test-secret")

server = importlib.import_module("backend.server")


def test_registered_routes_are_exposed_in_openapi():
    spec = server.app.openapi()
    paths = spec.get("paths", {})

    missing_paths = []
    missing_methods = []

    for route in server.app.routes:
        route_methods = getattr(route, "methods", None)
        if not route_methods:
            continue
        path = getattr(route, "path", None)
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


def test_admin_ai_summary_route_exposes_get_and_post():
    spec = server.app.openapi()
    ai_summary = spec.get("paths", {}).get("/api/admin/releases/{release_id}/ai-summary")
    assert ai_summary is not None, "Admin AI summary route should exist in OpenAPI"
    assert {"GET", "POST"}.issubset({method.upper() for method in ai_summary.keys()})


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


def test_run_youtube_probe_check_passes_artwork_path(monkeypatch):
    captured = {}

    class DummyProcess:
        returncode = 0

        async def communicate(self):
            return (
                b'{"result":"PASSED","reason":"No Content ID match detected after probe window."}',
                b"",
            )

    async def fake_create_subprocess_exec(*args, **kwargs):
        captured["args"] = args
        captured["env"] = kwargs.get("env")
        return DummyProcess()

    monkeypatch.setattr(server.asyncio, "create_subprocess_exec", fake_create_subprocess_exec)

    result = asyncio.run(server.run_youtube_probe_check("/tmp/audio.wav", "/tmp/artwork.jpg"))

    assert result["passed"] is True
    assert captured["args"][0] == "node"
    assert captured["args"][2] == "/tmp/audio.wav"
    assert captured["args"][3] == "/tmp/artwork.jpg"
    assert captured["args"][4] == "--json-only"


def test_run_youtube_probe_check_surfaces_probe_errors(monkeypatch):
    class DummyProcess:
        returncode = 1

        async def communicate(self):
            return (
                b"",
                b"os is not defined",
            )

    async def fake_create_subprocess_exec(*args, **kwargs):
        return DummyProcess()

    monkeypatch.setattr(server.asyncio, "create_subprocess_exec", fake_create_subprocess_exec)

    result = asyncio.run(server.run_youtube_probe_check("/tmp/audio.wav"))

    assert result["passed"] is False
    assert result["reason"] == "os is not defined"
    assert result["raw_error"] == "os is not defined"


def test_run_acoustid_check_marks_auth_errors_unavailable(monkeypatch):
    class DummyProcess:
        returncode = 1

        async def communicate(self):
            return (
                b"",
                b"AcoustID lookup failed with status 403: invalid api key",
            )

    async def fake_create_subprocess_exec(*args, **kwargs):
        return DummyProcess()

    monkeypatch.setattr(server.asyncio, "create_subprocess_exec", fake_create_subprocess_exec)

    result = asyncio.run(server.run_acoustid_check("/tmp/audio.wav"))

    assert result["passed"] is None
    assert result["available"] is False
    assert result["auth_error"] is True
    assert "Reconfigure" in result["reason"]


def test_run_youtube_probe_check_marks_auth_errors_unavailable(monkeypatch):
    class DummyProcess:
        returncode = 1

        async def communicate(self):
            return (
                b"",
                b"invalid_grant: Token has been expired or revoked",
            )

    async def fake_create_subprocess_exec(*args, **kwargs):
        return DummyProcess()

    monkeypatch.setattr(server.asyncio, "create_subprocess_exec", fake_create_subprocess_exec)

    result = asyncio.run(server.run_youtube_probe_check("/tmp/audio.wav"))

    assert result["passed"] is None
    assert result["available"] is False
    assert result["auth_error"] is True
    assert "Reauthorize" in result["reason"]


def test_marketing_broadcast_skips_banned_and_duplicate_emails(monkeypatch):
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
    ])

    monkeypatch.setattr(server.db, "users", fake_users, raising=False)
    monkeypatch.setattr(server, "send_notification_email", fake_send_notification_email)

    result = asyncio.run(server.send_marketing_broadcast(subject="Launch Day", body="Hello fans!\n\nThanks for being here."))

    assert result["recipient_count"] == 1
    assert result["sent_count"] == 1
    assert captured[0][0] == "fan@one.com"
    assert captured[0][1] == "Launch Day"
    assert "Thanks for being here." in captured[0][2]
    assert "blocked@example.com" not in {email for email, _, _ in captured}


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
