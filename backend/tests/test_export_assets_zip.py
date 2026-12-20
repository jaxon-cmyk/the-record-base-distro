"""Read real ZIP contents to verify current and legacy instrumental exports."""
import asyncio
import io
import os
from copy import deepcopy
from types import SimpleNamespace
from unittest.mock import AsyncMock
import zipfile

import pytest
from fastapi import HTTPException

os.environ.setdefault('MONGO_URL', 'mongodb://127.0.0.1:27017')
os.environ.setdefault('DB_NAME', 'export_assets_test')
os.environ.setdefault('JWT_SECRET', 'local-export-assets-verification-only')
from backend import server


@pytest.fixture
def export_setup(tmp_path, monkeypatch):
    variants = tmp_path / 'variants'
    variants.mkdir()
    monkeypatch.setattr(server, 'TRACK_VARIANT_UPLOAD_DIR', variants)
    monkeypatch.setattr(server, 'get_current_user', AsyncMock(return_value={'_id': 'staff', 'role': 'owner'}))
    def asset(name, content):
        path = tmp_path / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(content)
        return str(path)
    release = {'id': 'queued-release', 'status': 'approved', 'is_exported': False,
               'artwork_path': asset('cover.jpg', b'cover'),
               'agreement_document_path': asset('license.pdf', b'license'),
               'tracks': [{'track_number': 1, 'audio_path': asset('master.wav', b'master')}]}
    releases = SimpleNamespace(find_one=AsyncMock(side_effect=lambda query: deepcopy(release) if query == {'id': release['id']} else None))
    monkeypatch.setattr(server, 'db', SimpleNamespace(releases=releases))
    return release, asset


def download(release):
    response = asyncio.run(server.download_release_assets_zip(release['id'], None))
    assert response.media_type == 'application/zip'
    assert response.headers['content-disposition'] == 'attachment; filename="queued-release_assets.zip"'
    with zipfile.ZipFile(io.BytesIO(response.body)) as archive:
        assert archive.testzip() is None
        assert len(archive.namelist()) == len(set(archive.namelist()))
        return {name: archive.read(name) for name in archive.namelist()}


def test_instrumental_in_zip_preserves_original_assets(export_setup):
    release, asset = export_setup
    release['tracks'][0]['instrumental_alternate_path'] = asset('instrumental.wav', b'instrumental')
    assert download(release) == {'cover.jpg': b'cover', 'license.pdf': b'license', 'master.wav': b'master',
                                 'instrumentals/track_01_instrumental.wav': b'instrumental'}


@pytest.mark.parametrize('metadata', [{}, {'instrumental_alternate_path': '/missing/old/path.wav'},
                                     {'instrumental_alternate_uploaded': True}])
def test_existing_queue_recovers_files_without_migration(export_setup, metadata):
    release, asset = export_setup
    release['tracks'][0].update(metadata)
    release['tracks'][0].pop('track_number')
    asset('variants/queued-release_track_1_instrumental_alternate.flac', b'existing instrumental')
    before = deepcopy(release)
    assert download(release)['instrumentals/track_01_instrumental.flac'] == b'existing instrumental'
    assert release == before


def test_all_tracks_and_identical_original_names_are_exported(export_setup):
    release, asset = export_setup
    release['tracks'][0]['instrumental_alternate_path'] = asset('one/same.wav', b'one')
    release['tracks'].append({'track_number': 2, 'instrumental_alternate_path': asset('two/same.wav', b'two')})
    release['tracks'].append({'track_number': 3})
    files = download(release)
    assert files['instrumentals/track_01_instrumental.wav'] == b'one'
    assert files['instrumentals/track_02_instrumental.wav'] == b'two'
    assert len(files) == 5


def test_no_alternate_keeps_existing_download(export_setup):
    release, _ = export_setup
    release['tracks'][0]['is_instrumental'] = True  # Main master itself is instrumental.
    assert download(release) == {'cover.jpg': b'cover', 'license.pdf': b'license', 'master.wav': b'master'}


def test_missing_attached_instrumental_fails_explicitly(export_setup):
    release, _ = export_setup
    release['tracks'][0]['instrumental_alternate_uploaded'] = True
    with pytest.raises(HTTPException) as exc:
        download(release)
    assert exc.value.status_code == 409
    assert 'Track 1' in exc.value.detail


def test_export_permission_still_required(export_setup, monkeypatch):
    release, _ = export_setup
    monkeypatch.setattr(server, 'get_current_user', AsyncMock(return_value={'_id': 'artist', 'role': 'artist'}))
    with pytest.raises(HTTPException) as exc:
        download(release)
    assert exc.value.status_code == 403


def test_unknown_release_is_not_found(export_setup):
    with pytest.raises(HTTPException) as exc:
        asyncio.run(server.download_release_assets_zip('missing', None))
    assert exc.value.status_code == 404


def test_zip_includes_saved_lyrics_and_excludes_unreviewed_transcripts(export_setup):
    release, _ = export_setup
    release['tracks'][0]['lyrics'] = {'text': 'Line one\nLine two'}
    release['tracks'].extend([
        {'track_number': 2, 'lyrics_transcription': {'status': 'ready', 'text': 'Unreviewed draft'}},
        {'track_number': 3, 'is_instrumental': True, 'lyrics': 'Stale lyrics'},
    ])
    files = download(release)
    assert {name: value for name, value in files.items() if name.startswith('lyrics/')} == {
        'lyrics/track_01.txt': b'Line one\nLine two\n',
    }


def test_only_saved_lyrics_change_delivery_fingerprint(export_setup):
    release, _ = export_setup
    original = server.build_toolost_source_fingerprint(release)
    release['tracks'][0]['lyrics_transcription'] = {'status': 'ready', 'text': 'Draft words'}
    assert server.build_toolost_source_fingerprint(release) == original
    release['tracks'][0]['lyrics'] = 'Reviewed words'
    assert server.build_toolost_source_fingerprint(release) != original


@pytest.mark.parametrize(('track', 'error'), [
    ({'lyrics': '  ', 'credits': [{'name': 'Singer', 'role': 'Vocalist'}, {'name': 'Producer', 'role': 'Producer'}]}, 'lyrics'),
    ({'lyrics': 'Words', 'credits': [{'name': '  ', 'role': 'Vocalist'}, {'name': 'Producer', 'role': 'Producer'}]}, 'vocals credit'),
    ({'lyrics': 'Words', 'credits': [{'name': 'Singer', 'role': 'Vocalist'}]}, 'Producer credit'),
    ({'is_instrumental': True}, 'Producer credit'),
    ({'is_instrumental': True, 'producers': ['A Producer']}, None),
    ({'lyrics': {'content': 'Words'}, 'credits': [{'name': 'One Person', 'roles': ['Lead Vocals', 'Producer']}]}, None),
])
def test_new_music_track_requirements(track, error):
    release = {'tracks': [track]}
    if error:
        with pytest.raises(HTTPException) as exc:
            server.validate_new_music_track_requirements(release)
        assert exc.value.status_code == 400
        assert error in exc.value.detail
    else:
        server.validate_new_music_track_requirements(release)
