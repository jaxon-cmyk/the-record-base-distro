"""Contract checks against the user's Too Lost format-version-4 example."""

import asyncio
import copy
import csv
import io
from pathlib import Path
from unittest.mock import AsyncMock

import pytest

from backend.tests.test_local_storage_export import FakeDB, make_request, server


def parse(response):
    return list(csv.reader(io.StringIO(response.body.decode("utf-8"))))


@pytest.fixture
def owner(monkeypatch):
    monkeypatch.setattr(server, "get_current_user", AsyncMock(return_value={"_id": "admin", "role": "owner"}))


def release(release_id, **fields):
    return {
        "id": release_id, "title": release_id, "status": "approved", "is_exported": False,
        "user_email": "artist@example.test", "primary_artists": ["Artist"],
        "release_date": "2026-12-15", **fields,
    }


def test_only_visible_queue_releases_are_exported_and_nothing_is_stamped(monkeypatch, owner):
    queued = release("queued", tracks=[{"title": "First"}, {"title": "Second"}])
    edited = release("queued-edit", is_exported=True, provider_edit_status="review_pending")
    excluded = [
        release("draft", status="draft"), release("rejected", status="rejected"),
        release("delivered", status="delivered", is_exported=True),
        release("already-exported", is_exported=True), release("ddex", ddex_test_release=True),
        release("sandbox", toolost_sandbox_test=True), release("test-copy", sandbox_test_release=True),
        release("video", distribution_mode="video"), release("completed", provider_edit_status="completed"),
    ]
    db = FakeDB([queued, edited, *excluded])
    before = copy.deepcopy(db.releases.docs)
    monkeypatch.setattr(server, "db", db)
    rows = parse(asyncio.run(server.export_toolost_test_csv(make_request())))
    assert rows[3][1] == "2"
    assert rows[4][1] == "3"
    assert [row[4] for row in rows[7:]] == ["queued", "queued", "queued-edit"]
    assert db.releases.docs == before


def test_exact_example_headers_and_width_with_quoted_multiline_data(monkeypatch, owner):
    title = 'A song, "with quotes"\nand a new line'
    monkeypatch.setattr(server, "db", FakeDB([release("one", title=title)]))
    rows = parse(asyncio.run(server.export_toolost_test_csv(make_request())))
    with (Path(__file__).parent / "fixtures/toolost_bulk_import_headers.csv").open(newline="") as f:
        example = list(csv.reader(f))
    assert rows[0] == example[0]
    assert rows[2] == example[2]
    assert rows[5:7] == example[5:7]
    assert all(len(row) == 37 for row in rows)
    assert rows[7][4] == title
    assert rows[7][27] == title
    assert rows[7][8] == "primary:Artist"
    assert rows[7][29] == "primary:Artist"


def test_empty_queue_has_valid_template_and_zero_counts(monkeypatch, owner):
    monkeypatch.setattr(server, "db", FakeDB([release("draft", status="draft")]))
    rows = parse(asyncio.run(server.export_toolost_test_csv(make_request())))
    assert len(rows) == 7
    assert rows[3][1] == rows[4][1] == "0"
    assert all(len(row) == 37 for row in rows)


def test_track_data_keeps_distinct_codes_and_clean_explicit_override():
    source = release("album", isrc="QZABC2600001", is_explicit=True,
        featured_artists=["Guest"], songwriter_names=["Writer"],
        tracks=[{"title": "Explicit", "isrc": "QZABC2600001", "is_explicit": True},
                {"title": "Clean", "is_explicit": False, "featured_artists": []}])
    rows = server._toolost_export_rows_for_release(source)
    assert rows[0][25] == "QZABC2600001"
    assert rows[1][25] == "auto"  # Request a new code, never copy another track's ISRC.
    assert rows[0][33] == "YES"
    assert rows[1][33] == "NO"
    assert "featuring:Guest" in rows[0][29]
    assert "featuring:Guest" not in rows[1][29]
    assert "composer:Writer" in rows[1][29]


def test_hydrated_audio_uses_public_uploads_instead_of_authenticated_api(monkeypatch, tmp_path):
    audio = tmp_path / "audio" / "track.flac"
    audio.parent.mkdir()
    audio.write_bytes(b"audio-fixture")
    monkeypatch.setattr(server, "PUBLIC_API_BASE_URL", "https://therecordbase.com")
    track = {"track_number": 1, "audio_path": str(audio), "audio_url": "/api/releases/one/tracks/1/audio"}
    assert server._toolost_track_audio_url(track, release("one", tracks=[track])) == "https://therecordbase.com/uploads/audio/track.flac"
    assert server._toolost_track_audio_url({"audio_url": "/api/releases/missing/tracks/2/audio"}, release("missing")) == ""
    assert server._toolost_track_audio_url({"audio_external_url": "https://cdn.example.test/track.flac"}, release("remote")) == "https://cdn.example.test/track.flac"


@pytest.mark.parametrize("emails", [
    {"user_email": "artist@example.test", "catalog_source_user_email": "catalog@example.test"},
    {"user_email": "artist@example.test"},
    {"user_email": "", "owner_email": "owner@example.test"},
    {"user_email": ""},
])
def test_csv_uses_delivery_account_email_on_every_track_without_writing_release(monkeypatch, owner, emails):
    source = release("needs-email", tracks=[{"title": "One"}, {"title": "Two"}], **emails)
    db = FakeDB([source])
    before = copy.deepcopy(db.releases.docs)
    monkeypatch.setattr(server, "db", db)
    rows = parse(asyncio.run(server.export_toolost_test_csv(make_request())))
    assert rows[6][6] == "#user_email"
    assert [row[6] for row in rows[7:]] == ["jaxon@therecordbase.com"] * 2
    assert db.releases.docs == before


def test_artist_cannot_download_admin_export(monkeypatch):
    monkeypatch.setattr(server, "get_current_user", AsyncMock(return_value={"_id": "artist", "role": "artist"}))
    with pytest.raises(server.HTTPException) as caught:
        asyncio.run(server.export_toolost_test_csv(make_request()))
    assert caught.value.status_code == 403


def test_bulk_import_required_values_and_stable_release_grouping():
    source = release("album-uuid", genre="Christian", territories="Worldwide", license_type="Copyright",
                     c_line="© 2026 My Label", p_line="℗ 2026 My Label",
                     tracks=[{"title": "One"}, {"title": "Two"}])
    rows = server._toolost_export_rows_for_release(source)
    assert rows[0][1] == "auto"
    assert rows[0][2] == rows[1][2]
    assert rows[0][2].isalnum() and rows[0][2].isupper() and len(rows[0][2]) <= 45
    assert rows[0][2] == server._toolost_export_rows_for_release(source)[0][2]
    assert rows[0][2] != server._toolost_export_rows_for_release(release("different-id"))[0][2]
    assert rows[0][9] == rows[0][30] == "Spiritual/Christian"
    assert rows[0][12] == rows[0][33] == "NO"
    assert rows[0][16] == "(c)"
    assert rows[0][19] == rows[0][21] == "My Label"
    assert rows[0][22] == "WD"
    assert rows[0][25] == rows[1][25] == "auto"


def test_saved_lyricists_supply_missing_composers_without_duplicate_artist_roles():
    source = release("credits", primary_artists=["Main", "Guest"], featured_artists=["Guest"],
                     credits=[{"name": "Writer One", "role": "Lyricist"},
                              {"name": "Writer Two", "roles": ["Lyricist", "Producer"]}])
    track = {"artists": ["Main", "Guest"], "featured_artists": ["Guest"]}
    parts = server._toolost_track_participants(source, track).split(";")
    assert parts[0] == "primary:Main"
    assert "primary:Guest" not in parts
    assert "featuring:Guest" in parts
    for name in ("Writer One", "Writer Two"):
        assert f"composer:{name}" in parts
        assert f"author:{name}" in parts
    assert "producer:Writer Two" in parts
    assert not any(part.startswith("lyricist:") for part in parts)


def test_existing_composer_keeps_separate_lyricist_role():
    source = release("credits", credits=[{"name": "Composer", "role": "Composer"},
                                         {"name": "Lyricist", "role": "Lyricist"}])
    parts = server._toolost_track_participants(source, {}).split(";")
    assert "composer:Composer" in parts and "author:Lyricist" in parts
    assert "composer:Lyricist" not in parts


def test_existing_identifiers_and_restricted_countries_are_preserved():
    row = server._toolost_export_rows_for_release(release(
        "codes", upc="123456789012", catalog_number="TRB-123", isrc="QZABC2600001",
        territories=["US", "CA"], license_type="Creative Commons", license_info="BY-SA",
    ))[0]
    assert row[1:3] == ["0123456789012", "TRB123"]
    assert row[16:18] == ["cc", "BY-SA"]
    assert row[22] == "US;CA"
    assert row[25] == "QZABC2600001"


def test_download_quotes_upc_with_leading_zero(monkeypatch, owner):
    monkeypatch.setattr(server, "db", FakeDB([release("leading-zero", upc="0123456789012")]))
    response = asyncio.run(server.export_toolost_test_csv(make_request()))
    assert response.body.decode().splitlines()[7].startswith('"","0123456789012",')
    assert parse(response)[7][1] == "0123456789012"
