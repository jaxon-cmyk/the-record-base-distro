import importlib
import os


os.environ.setdefault("MONGO_URL", "mongodb://localhost:27017")
os.environ.setdefault("DB_NAME", "test_db")
os.environ.setdefault("JWT_SECRET", "test-secret")

server = importlib.import_module("backend.server")


def test_music_note_badge_check_recognizes_public_artist_channel(monkeypatch):
    class DummyResponse:
        url = "https://www.youtube.com/@artistname"
        text = """
            <html>
              <head>
                <meta property="og:title" content="Artist Name" />
                <meta property="og:image" content="https://img.example.com/thumb.jpg" />
                <title>Artist Name - YouTube</title>
              </head>
              <body>channel</body>
            </html>
        """

        def raise_for_status(self):
            return None

    monkeypatch.setattr(server.requests, "get", lambda *args, **kwargs: DummyResponse())

    result = server.evaluate_music_note_badge_eligibility("youtube.com/@artistname")

    assert result["eligible"] is True
    assert result["detected_type"] == "channel"
    assert result["channel"]["title"] == "Artist Name"
    assert result["channel"]["thumbnail_url"] == "https://img.example.com/thumb.jpg"
    assert {check["key"]: check["status"] for check in result["checks"]}["topic_channel"] == "pass"


def test_music_note_badge_check_rejects_video_links():
    result = server.evaluate_music_note_badge_eligibility("https://www.youtube.com/watch?v=abc123")

    assert result["eligible"] is False
    assert result["detected_type"] == "video"
    assert result["channel"] is None
    assert any(check["key"] == "channel_link" and check["status"] == "fail" for check in result["checks"])


def test_music_note_badge_check_rejects_topic_channels(monkeypatch):
    class DummyResponse:
        url = "https://www.youtube.com/channel/UC123"
        text = """
            <html>
              <head>
                <meta property="og:title" content="Artist Name - Topic" />
                <meta property="og:image" content="https://img.example.com/topic.jpg" />
                <title>Artist Name - Topic - YouTube</title>
              </head>
              <body>topic</body>
            </html>
        """

        def raise_for_status(self):
            return None

    monkeypatch.setattr(server.requests, "get", lambda *args, **kwargs: DummyResponse())

    result = server.evaluate_music_note_badge_eligibility("https://www.youtube.com/channel/UC123")

    assert result["eligible"] is False
    assert any(check["key"] == "topic_channel" and check["status"] == "fail" for check in result["checks"])
