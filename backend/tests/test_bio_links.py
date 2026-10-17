import asyncio
import importlib
import os
from types import SimpleNamespace

import pytest


os.environ.setdefault("MONGO_URL", "mongodb://localhost:27017")
os.environ.setdefault("DB_NAME", "test_db")
os.environ.setdefault("JWT_SECRET", "test-secret")

server = importlib.import_module("backend.server")


class FakeBioLinksCollection:
    def __init__(self, profile):
        self.profile = profile
        self.last_query = None

    async def find_one(self, query, projection=None):
        self.last_query = query
        if query == {"slug": self.profile["slug"]}:
            return dict(self.profile)
        return None


class FakeUsersCollection:
    def __init__(self, owner):
        self.owner = owner
        self.last_query = None

    async def find_one(self, query, projection=None):
        self.last_query = query
        candidates = query.get("_id", {}).get("$in", [])
        if self.owner["_id"] in candidates:
            return dict(self.owner)
        return None


def paid_owner(owner_id):
    return {
        "_id": owner_id,
        "email": "artist@example.com",
        "role": "label_owner",
        "plan": "label",
        "active_paid_plan": "label",
        "has_paid_subscription": True,
    }


def active_profile(**overrides):
    profile = {
        "id": "bio-1",
        "owner_key": "owner-1",
        "owner_user_id": "owner-1",
        "slug": "new-artist",
        "artist_name": "New Artist",
        "active": True,
        "links": [{"id": "link-1", "type": "custom", "title": "Website", "url": "https://example.com", "active": True}],
        "social_links": {},
    }
    profile.update(overrides)
    return profile


def run_public_lookup(monkeypatch, profile, owner):
    bio_links = FakeBioLinksCollection(profile)
    users = FakeUsersCollection(owner)
    monkeypatch.setattr(server, "db", SimpleNamespace(bio_links=bio_links, users=users))
    monkeypatch.setattr(server, "get_active_paid_subscription_best_effort", lambda _owner: asyncio.sleep(0, {"plan": owner.get("active_paid_plan")}))

    result = asyncio.run(server.get_public_bio_link(profile["slug"]))

    assert result["slug"] == profile["slug"]
    assert result["public_url"].endswith(f"/@{profile['slug']}")
    assert len(result["links"]) == 1
    assert result["links"][0]["id"] == "link-1"
    assert result["links"][0]["url"] == "https://example.com"
    assert result["links"][0]["position"] == 0
    return users.last_query


def test_public_bio_link_created_with_owner_user_id_resolves_owner(monkeypatch):
    owner_id = server.ObjectId()
    profile = active_profile(owner_key=str(owner_id), owner_user_id=str(owner_id))
    owner = paid_owner(owner_id)

    query = run_public_lookup(monkeypatch, profile, owner)

    assert owner_id in query["_id"]["$in"]
    assert str(owner_id) in query["_id"]["$in"]


def test_public_bio_link_legacy_owner_key_only_profile_still_works(monkeypatch):
    owner_id = server.ObjectId()
    profile = active_profile(owner_key=str(owner_id), owner_user_id=None)
    owner = paid_owner(owner_id)

    query = run_public_lookup(monkeypatch, profile, owner)

    assert owner_id in query["_id"]["$in"]
    assert str(owner_id) in query["_id"]["$in"]


class MemoryCollection:
    def __init__(self, doc=None):
        self.doc = doc

    async def find_one(self, query, projection=None):
        if self.doc and all(self.doc.get(key) == value for key, value in query.items()):
            return dict(self.doc)
        return None

    async def update_one(self, query, update, upsert=False):
        self.doc = dict(update['$set'])


def setup_editor(monkeypatch):
    owner = paid_owner('owner-1')
    bio = MemoryCollection(active_profile())
    release = {'id': 'release-1', 'title': 'Automatic', 'user_id': 'owner-1', 'promo_slug': 'automatic'}
    monkeypatch.setattr(server, 'db', SimpleNamespace(bio_links=bio, releases=MemoryCollection(release), artist_sites=MemoryCollection(), artist_profiles=MemoryCollection()))
    monkeypatch.setattr(server, 'get_current_user', lambda _request: asyncio.sleep(0, owner))
    monkeypatch.setattr(server, 'can_access_release', lambda user, item: item.get('user_id') == user['_id'])
    return bio


def test_design_blocks_order_and_presave_round_trip(monkeypatch):
    bio = setup_editor(monkeypatch)
    payload = server.BioLinksProfileUpdate(
        theme='paper', font='editorial', button_style='pill', signup_enabled=False,
        background_image_url='https://example.com/background.jpg',
        links=[
            {'id': 'heading', 'type': 'heading', 'title': 'New music'},
            {'id': 'release', 'type': 'release', 'release_id': 'release-1', 'featured': True, 'destination': 'presave', 'subtitle': 'Coming soon', 'cta_label': 'Save it'},
            {'id': 'hidden', 'type': 'custom', 'title': 'Hidden', 'url': 'https://example.com', 'active': False},
        ],
    )
    result = asyncio.run(server.save_my_bio_links(payload, None))
    assert result['theme'] == 'paper'
    assert result['signup_enabled'] is False
    assert result['links'][1]['title'] == 'Automatic'
    assert result['links'][1]['title_override'] is False
    assert result['links'][1]['url'].endswith('/pre-save/automatic')
    assert result['links'][1]['featured'] is True
    assert result['links'][1]['subtitle'] == 'Coming soon'
    assert bio.doc['links'][1]['title'] is None
    public = asyncio.run(server.serialize_bio_link_profile(bio.doc, public=True))
    assert [item['id'] for item in public['links']] == ['heading', 'release']
    assert 'owner_key' not in public
    # Older clients changing only the bio must preserve the new design.
    asyncio.run(server.save_my_bio_links(server.BioLinksProfileUpdate(bio='Updated'), None))
    assert bio.doc['theme'] == 'paper'
    assert bio.doc['signup_enabled'] is False


def test_legacy_profile_gets_design_defaults():
    result = asyncio.run(server.serialize_bio_link_profile(active_profile()))
    assert result['theme'] == 'midnight'
    assert result['signup_enabled'] is True
    assert result['links'][0]['url'] == 'https://example.com'


@pytest.mark.parametrize('payload, message', [
    ({'background_image_url': 'javascript:alert(1)'}, 'secure image'),
    ({'links': [{'type': 'heading', 'title': ''}]}, 'headings need'),
    ({'links': [{'type': 'release', 'release_id': 'someone-elses-release'}]}, 'one of your'),
    ({'links': [{'id': 'same', 'type': 'heading', 'title': 'One'}, {'id': 'same', 'type': 'heading', 'title': 'Two'}]}, 'unique ID'),
    ({'links': [{'type': 'custom', 'title': 'Site', 'url': 'https://example.com', 'artwork_url': 'http://example.com/image.jpg'}]}, 'secure image'),
])
def test_invalid_editor_values_rejected_without_writing(monkeypatch, payload, message):
    bio = setup_editor(monkeypatch)
    original = dict(bio.doc)
    with pytest.raises(server.HTTPException) as error:
        asyncio.run(server.save_my_bio_links(server.BioLinksProfileUpdate(**payload), None))
    assert error.value.status_code == 400
    assert message in error.value.detail
    assert bio.doc == original


def test_disabled_signup_rejected(monkeypatch):
    monkeypatch.setattr(server, 'get_public_bio_link', lambda _slug: asyncio.sleep(0, {'id': 'bio-1', 'signup_enabled': False}))
    with pytest.raises(server.HTTPException) as error:
        asyncio.run(server.signup_to_bio_link('artist', server.BioLinkSignupRequest(email='fan@example.com'), None))
    assert error.value.status_code == 400


def test_heading_cannot_receive_click_event(monkeypatch):
    monkeypatch.setattr(server, 'get_public_bio_link', lambda _slug: asyncio.sleep(0, {'id': 'bio-1', 'links': [{'id': 'heading', 'type': 'heading'}]}))
    with pytest.raises(server.HTTPException) as error:
        asyncio.run(server.track_public_bio_link_event('artist', server.BioLinkTrackRequest(link_id='heading'), None))
    assert error.value.status_code == 404


@pytest.mark.parametrize('referrer, expected', [('instagram.com', 'instagram.com'), ('', 'Direct'), ('https://example.com/private?token=secret', 'Direct')])
def test_tracking_uses_incoming_domain_and_excludes_paths(monkeypatch, referrer, expected):
    events = []
    class Events:
        async def insert_one(self, item):
            events.append(item)
    monkeypatch.setattr(server, 'db', SimpleNamespace(bio_link_events=Events()))
    monkeypatch.setattr(server, 'get_public_bio_link', lambda _slug: asyncio.sleep(0, {'id': 'bio-1', 'links': []}))
    request = SimpleNamespace(client=SimpleNamespace(host='127.0.0.1'), headers={'referer': 'https://therecordbase.com/@artist', 'user-agent': 'test'})
    asyncio.run(server.track_public_bio_link_event('artist', server.BioLinkTrackRequest(referrer=referrer), request))
    assert events[0]['referrer'] == expected


def test_null_image_clears_photo_and_null_design_preserves_defaults(monkeypatch):
    bio = setup_editor(monkeypatch)
    bio.doc['image_url'] = 'https://example.com/photo.jpg'
    result = asyncio.run(server.save_my_bio_links(server.BioLinksProfileUpdate(image_url=None, theme=None), None))
    assert result['image_url'] is None
    assert result['theme'] == 'midnight'
