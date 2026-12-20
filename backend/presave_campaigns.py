"""Artist-owned pre-save campaigns and consented Spotify library saves.

Provider metadata is a suggestion until the artist confirms it. No fan tokens
are returned by any artist/public API. The worker only saves after release day.
"""
import asyncio
import base64
import hashlib
import html
import os
import re
import secrets
import uuid
from datetime import date, datetime, timedelta, timezone
from urllib.parse import urlencode, urlparse, parse_qs

import requests
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import RedirectResponse
from pydantic import BaseModel, EmailStr, Field
from pymongo import ReturnDocument
from pymongo.errors import DuplicateKeyError

router = APIRouter(prefix='/api')
S = None
_task = None
_stop = asyncio.Event()
METADATA_URL = 'https://eu-api-v2.acrcloud.com/api/external-metadata/tracks'
ACR_METADATA_PLATFORMS = ('spotify', 'applemusic', 'youtube', 'deezer', 'tidal', 'gaana', 'awa', 'kkbox', 'soundcloud')
PLATFORMS = {
    'spotify': ('open.spotify.com',),
    'apple_music': ('music.apple.com',),
    'youtube_music': ('music.youtube.com',),
    'youtube': ('youtube.com', 'www.youtube.com', 'youtu.be'),
    'deezer': ('deezer.com', 'www.deezer.com'),
    'tidal': ('tidal.com', 'www.tidal.com', 'listen.tidal.com'),
    'gaana': ('gaana.com', 'www.gaana.com'),
    'awa': ('awa.fm', 's.awa.fm', 'app.awa.fm'),
    'kkbox': ('kkbox.com', 'www.kkbox.com', 'music.kkbox.com', 'play.kkbox.com'),
    'soundcloud': ('soundcloud.com', 'www.soundcloud.com', 'm.soundcloud.com', 'on.soundcloud.com'),
}
METADATA_PLATFORM_KEYS = {'applemusic': 'apple_music', 'youtubemusic': 'youtube_music', 'youtube_music': 'youtube_music', 'sound_cloud': 'soundcloud'}


def platform_for_url(url):
    try:
        parsed = urlparse(str(url or ''))
        if parsed.scheme != 'https' or parsed.username or parsed.password or parsed.port not in (None, 443):
            return None
        return next((key for key, hosts in PLATFORMS.items() if parsed.hostname in hosts), None)
    except ValueError:
        return None



def configure(server):
    global S
    S = server


def utcnow():
    return datetime.now(timezone.utc)


def spotify_target(url):
    parsed = urlparse(str(url or ''))
    if parsed.scheme != 'https' or parsed.hostname != 'open.spotify.com' or parsed.username or parsed.password or parsed.port not in (None, 443):
        return None
    match = re.fullmatch(r'/(?:intl-[a-z]{2}/)?(album|track)/([A-Za-z0-9]{22})/?', parsed.path)
    return {'kind': match[1], 'id': match[2], 'uri': f'spotify:{match[1]}:{match[2]}'} if match else None


def store_links(value):
    output = {}
    for platform, url in (value or {}).items():
        if platform not in PLATFORMS or not url:
            continue
        parsed = urlparse(url.strip())
        if parsed.scheme != 'https' or parsed.hostname not in PLATFORMS[platform] or parsed.username or parsed.password or parsed.port not in (None, 443):
            raise HTTPException(422, f'{platform.replace("_", " ").title()} needs a secure platform URL')
        if platform == 'spotify' and not spotify_target(url.strip()):
            raise HTTPException(422, 'Use a Spotify track or album URL')
        output[platform] = url.strip()
    return output


def encode_token(value):
    key = hashlib.sha256(('trb-presave-v1:' + S.JWT_SECRET).encode()).digest()
    nonce = os.urandom(12)
    return base64.urlsafe_b64encode(nonce + AESGCM(key).encrypt(nonce, value.encode(), b'presave')).decode()


def decode_token(value):
    key = hashlib.sha256(('trb-presave-v1:' + S.JWT_SECRET).encode()).digest()
    raw = base64.urlsafe_b64decode(value.encode())
    return AESGCM(key).decrypt(raw[:12], raw[12:], b'presave').decode()


class CampaignInput(BaseModel):
    title: str = Field(min_length=1, max_length=120)
    artist_name: str = Field(min_length=1, max_length=120)
    release_date: date
    slug: str = Field(min_length=1, max_length=80)
    release_id: str | None = Field(default=None, max_length=120)
    upc: str = Field(default='', max_length=14)
    isrc: str = Field(default='', max_length=20)  # Existing campaigns retain their recording identity.
    artwork_url: str = Field(default='', max_length=2000)
    description: str = Field(default='', max_length=600)
    platform_links: dict[str, str] = Field(default_factory=dict)
    active: bool = False
    rights_confirmed: bool = False


class LookupInput(BaseModel):
    source_url: str = Field(default='', max_length=2000)
    upc: str = Field(default='', max_length=14)
    isrc: str = Field(default='', max_length=20)
    title: str = Field(default='', max_length=120)
    artist_name: str = Field(default='', max_length=120)


class FanInput(BaseModel):
    email: EmailStr
    platforms: list[str] = Field(default_factory=list, max_length=10)


class SpotifyFanInput(FanInput):
    consent: bool = False


async def owner(request):
    user = await S.get_current_user(request)
    S.require_not_manual_review(user, 'manage pre-save campaigns')
    S.require_bio_links_access(user)
    return user


async def owned(campaign_id, user):
    campaign = await S.db.presave_campaigns.find_one({'id': campaign_id, 'owner_key': str(user['_id'])}, {'_id': 0})
    if not campaign:
        raise HTTPException(404, 'Campaign not found')
    return campaign


# Spotify pre-save (fans' library saves and Spotify store lookups) is paused on
# therecordbase.com and DistroGrid until TRB's Spotify app access is restored.
# Store links come from ACRCloud meanwhile. Turn Spotify back on with
# SPOTIFY_PRESAVE_ENABLED=true.
def spotify_presave_enabled():
    return any(os.environ.get(name, '').strip().lower() in {'1', 'true', 'yes', 'on'}
               for name in ('SPOTIFY_PRESAVE_ENABLED', 'DISTROGRID_SPOTIFY_PRESAVE'))


def distrogrid_spotify_enabled():
    return spotify_presave_enabled()


def spotify_paused(campaign=None):
    return not spotify_presave_enabled()


def campaign_page_url(campaign):
    # DistroGrid label campaigns live on the label's own branded portal.
    return campaign.get('public_page_url') or f'{S.FRONTEND_URL}/pre-save/c/{campaign["slug"]}'


def campaign_sign_off(campaign):
    return html.escape(str(campaign.get('brand_name') or 'The Record Base'))


async def public_campaign(slug):
    campaign = await S.db.presave_campaigns.find_one({'slug': slug, 'active': True}, {'_id': 0})
    if not campaign:
        raise HTTPException(404, 'Campaign not found')
    if campaign.get('distrogrid_tenant_id'):
        # Label campaigns are paid for by the label's DistroGrid plan, not a TRB artist plan.
        tenant = await S.db.distrogrid_tenants.find_one({'id': campaign['distrogrid_tenant_id']}, {'_id': 0, 'status': 1})
        if not tenant or tenant.get('status') != 'active':
            raise HTTPException(404, 'Campaign not found')
        return campaign
    user = await S.load_bio_link_owner(campaign)
    if not user:
        raise HTTPException(404, 'Campaign not found')
    subscription = await S.get_active_paid_subscription_best_effort(user)
    user['active_paid_plan'] = subscription.get('plan') if subscription else None
    user['has_paid_subscription'] = bool(subscription)
    if not S.has_bio_links_access(user):
        raise HTTPException(404, 'Campaign not found')
    return campaign


def public_data(campaign):
    upcoming = campaign['release_date'] > utcnow().date().isoformat()
    waiting = not bool(store_links(campaign.get('platform_links')))
    return {key: campaign.get(key) for key in ('id', 'slug', 'title', 'artist_name', 'description', 'artwork_url', 'release_date', 'platform_links')} | {
        'public_url': campaign_page_url(campaign),
        'pre_save_eligible': upcoming or waiting,
        'email_signup_available': True,
        'spotify_presave_available': upcoming and S.spotify_is_configured() and spotify_presave_enabled(),
        'store_link_count': len(store_links(campaign.get('platform_links'))),
    }


async def artist_data(campaign):
    data = public_data(campaign)
    data['automatic_store_scan_complete'] = not campaign_needs_store_discovery(campaign, campaign.get('platform_links') or {})
    data.update({key: campaign.get(key) for key in ('active', 'release_id', 'upc', 'isrc', 'rights_confirmed', 'lookup_status', 'last_lookup_at', 'created_at')})
    signups = S.db.presave_campaign_signups
    data['signups'] = await signups.count_documents({'campaign_id': campaign['id']})
    data['spotify_connected'] = await signups.count_documents({'campaign_id': campaign['id'], 'refresh_token_encrypted': {'$exists': True}})
    data['spotify_saved'] = await signups.count_documents({'campaign_id': campaign['id'], 'spotify_saved_at': {'$exists': True}})
    return data


@router.get('/pre-save-campaigns')
async def list_campaigns(request: Request):
    user = await owner(request)
    rows = await S.db.presave_campaigns.find({'owner_key': str(user['_id'])}, {'_id': 0}).sort('created_at', -1).to_list(500)
    return {'items': [await artist_data(row) for row in rows], 'metadata_configured': bool(os.environ.get('ACRCLOUD_METADATA_TOKEN')), 'spotify_configured': S.spotify_is_configured() and spotify_presave_enabled()}


async def save_campaign(data, user, existing=None):
    values = data.model_dump(mode='json')
    for field in ('title', 'artist_name'):
        values[field] = values[field].strip()
        if not values[field]:
            raise HTTPException(422, 'Campaign title and artist name are required')
    if not data.rights_confirmed:
        raise HTTPException(422, 'Confirm that you represent this release')
    if not data.slug.strip():
        raise HTTPException(422, 'Enter a campaign address')
    slug = S.normalize_bio_link_slug(data.slug)
    if slug in S.RESERVED_PUBLIC_SLUGS:
        raise HTTPException(422, 'That campaign address is reserved')
    conflict = await S.db.presave_campaigns.find_one({'slug': slug}, {'_id': 0})
    if conflict and conflict['id'] != (existing or {}).get('id'):
        raise HTTPException(409, 'That campaign address is already in use')
    values['platform_links'] = store_links(data.platform_links)
    values['upc'] = normalize_upc(data.upc)
    if existing and not data.isrc:
        values['isrc'] = existing.get('isrc', '')
    else:
        values['isrc'] = re.sub(r'[^A-Za-z0-9]', '', data.isrc).upper()
    if values['isrc'] and not re.fullmatch(r'[A-Z]{2}[A-Z0-9]{3}\d{7}', values['isrc']):
        raise HTTPException(422, 'Enter a valid ISRC')
    if data.artwork_url:
        S.validate_bio_image_url(data.artwork_url)
    if data.release_id:
        release = await S.db.releases.find_one({'id': data.release_id}, {'_id': 0})
        if not release or not S.can_access_release(user, release):
            raise HTTPException(404, 'Choose one of your own TRB releases')
    if existing and await S.db.presave_campaign_signups.count_documents({'campaign_id': existing['id'], 'refresh_token_encrypted': {'$exists': True}}):
        if any((values.get(key) or '') != (existing.get(key) or '') for key in ('title', 'artist_name', 'release_id', 'upc', 'isrc', 'slug')):
            raise HTTPException(409, 'Music identity and address are locked after fans connect Spotify. Create a new campaign for different music.')
    now = utcnow().isoformat()
    record = {**(existing or {}), **values, 'slug': slug, 'id': (existing or {}).get('id') or str(uuid.uuid4()), 'owner_key': str(user['_id']), 'owner_user_id': str(user['_id']), 'created_at': (existing or {}).get('created_at') or now, 'updated_at': now}
    try:
        await S.db.presave_campaigns.update_one({'id': record['id']}, {'$set': record}, upsert=True)
    except DuplicateKeyError:
        raise HTTPException(409, 'That campaign address is already in use')
    if existing and existing.get('release_id') != record.get('release_id'):
        await unlink_release_campaign(existing)
    await sync_release_campaign_link(record)
    return await artist_data(record)


@router.post('/pre-save-campaigns')
async def create_campaign(data: CampaignInput, request: Request):
    user = await owner(request)
    if await S.db.presave_campaigns.count_documents({'owner_key': str(user['_id'])}) >= 500:
        raise HTTPException(400, 'Campaign limit reached')
    return await save_campaign(data, user)


@router.get('/pre-save-campaigns/link-availability')
async def campaign_link_availability(slug: str = '', campaign_id: str = '', request: Request = None):
    await owner(request)
    normalized = S.normalize_bio_link_slug(slug)
    if not normalized:
        return {'slug': '', 'available': False, 'reason': 'Enter a campaign address.'}
    if normalized in S.RESERVED_PUBLIC_SLUGS:
        return {'slug': normalized, 'available': False, 'reason': 'That campaign address is reserved.'}
    conflict = await S.db.presave_campaigns.find_one(
        {'slug': normalized, 'id': {'$ne': campaign_id or ''}}, {'_id': 0}
    )
    return {
        'slug': normalized,
        'available': not bool(conflict),
        'reason': 'That campaign address is already in use.' if conflict else 'This campaign link is available.',
    }


@router.put('/pre-save-campaigns/{campaign_id}')
async def update_campaign(campaign_id: str, data: CampaignInput, request: Request):
    user = await owner(request)
    return await save_campaign(data, user, await owned(campaign_id, user))


def normalize_upc(value):
    value = str(value or '').strip().replace(' ', '').replace('-', '')
    if value and not re.fullmatch(r'\d{12,14}', value):
        raise HTTPException(422, 'Enter a 12, 13, or 14 digit UPC / EAN')
    return value


def same_upc(left, right):
    return bool(left and right) and str(left).lstrip('0') == str(right).lstrip('0')


async def lookup_release_by_upc(upc):
    upc = normalize_upc(upc)
    match = await S.spotify_find_album_by_upc(upc)
    target = spotify_target((match or {}).get('url'))
    if not target or target['kind'] != 'album':
        return None
    token = await S.spotify_get_app_access_token()
    if not token:
        return None
    album = await S.spotify_get_json(f"https://api.spotify.com/v1/albums/{target['id']}?market=US", token)
    barcode = (album.get('external_ids') or {}).get('upc') or (album.get('external_ids') or {}).get('ean')
    if not same_upc(barcode, upc):
        return None
    tracks = (album.get('tracks') or {}).get('items') or []
    source = next((item.get('external_urls', {}).get('spotify') for item in tracks if spotify_target(item.get('external_urls', {}).get('spotify'))), '')
    return {'title': album.get('name') or match.get('name') or '', 'artist_name': ', '.join(item.get('name', '') for item in album.get('artists') or []), 'upc': upc, 'isrc': '', 'artwork_url': next((item.get('url') for item in album.get('images') or [] if item.get('url')), ''), 'platform_links': {'spotify': match['url']}, 'metadata_source_url': source, 'source': 'spotify_upc'}


def _valid_isrc(value):
    isrc = re.sub(r'[^A-Za-z0-9]', '', str(value or '')).upper()
    return isrc if re.fullmatch(r'[A-Z]{2}[A-Z0-9]{3}\d{7}', isrc) else ''


async def catalog_isrcs_for_upc(upc, extra=()):
    # ACRCloud can't search by UPC, so use the ISRCs of the release in TRB's catalog.
    isrcs = [_valid_isrc(value) for value in extra]
    candidates = {upc, upc.lstrip('0'), upc.zfill(13), upc.zfill(14)} - {''}
    release = await S.db.releases.find_one({'upc': {'$in': list(candidates)}}, {'_id': 0, 'isrc': 1, 'tracks': 1})
    if release:
        isrcs.append(_valid_isrc(release.get('isrc')))
        isrcs.extend(_valid_isrc((track or {}).get('isrc')) for track in (release.get('tracks') or []) if isinstance(track, dict))
    return [isrc for isrc in dict.fromkeys(isrcs) if isrc][:3]


async def acr_upc_metadata(upc, isrcs=()):
    # Look tracks up by ISRC and keep only the album whose barcode matches this UPC.
    for isrc in await catalog_isrcs_for_upc(upc, isrcs):
        result = await lookup_metadata(LookupInput(isrc=isrc))
        for candidate in result.get('candidates') or []:
            if _valid_isrc(candidate.get('isrc')) not in ('', isrc) or not same_upc(candidate.get('upc'), upc):
                continue
            links = dict(candidate.get('album_links') or {})
            for name, url in (candidate.get('platform_links') or {}).items():
                links.setdefault(name, url)
            return {'status': 'matched', 'candidates': [{**candidate, 'upc': upc, 'platform_links': links, 'source': 'acrcloud_isrc_upc'}], 'warnings': [],
                    'message': 'Release found through ACRCloud. Review the store links before applying.'}
    return {'status': 'not_found', 'candidates': [], 'message': 'No verified store match for this UPC yet. Unreleased music may not be indexed; add known store links manually.'}


async def lookup_upc_metadata(data):
    if not spotify_presave_enabled():
        return await acr_upc_metadata(normalize_upc(data.upc), [data.isrc] if data.isrc else ())
    release = await lookup_release_by_upc(data.upc)
    if not release:
        return {'status': 'not_found', 'candidates': [], 'message': 'No verified release match for this UPC yet. Check the barcode or add known store links; unreleased music may not be indexed.'}
    source = release.pop('metadata_source_url')
    warnings = []
    if source:
        try:
            enriched = await lookup_metadata(LookupInput(source_url=source))
            warnings = enriched.get('warnings', [])
            # Album destinations are offered for artist review. ACRCloud's
            # cross-store recording match may include another release edition.
            for candidate in enriched['candidates']:
                for name, url in candidate.get('album_links', {}).items():
                    if name != 'spotify': release['platform_links'].setdefault(name, url)
            # Some services expose only recording URLs (for example SoundCloud).
            # A single source-recording match can still fulfil a fan's request.
            if len(enriched['candidates']) == 1:
                for name, url in enriched['candidates'][0].get('platform_links', {}).items():
                    if name != 'spotify': release['platform_links'].setdefault(name, url)
            if enriched.get('status') == 'not_configured': warnings.append('ACRCloud is unavailable; the verified Spotify release is ready.')
        except HTTPException:
            warnings.append('Other destinations could not be checked; the verified Spotify release is ready.')
    return {'status': 'partial' if warnings else 'matched', 'candidates': [release], 'warnings': warnings, 'message': 'UPC verified. Review other store links to confirm the same release edition before applying.'}


def metadata_candidates(payload):
    rows = payload.get('data') if isinstance(payload, dict) else []
    output = []
    for row in (rows or [])[:10]:
        if not isinstance(row, dict):
            continue
        links = {}
        album_links = {}
        for raw_name, entries in (row.get('external_metadata') or {}).items():
            raw_name = str(raw_name).lower()
            name = METADATA_PLATFORM_KEYS.get(raw_name, raw_name)
            if name not in PLATFORMS:
                continue
            for entry in entries if isinstance(entries, list) else [entries]:
                if not isinstance(entry, dict):
                    continue
                album = entry.get('album') or {}
                album_url = album.get('link') or album.get('url')
                album_id = str(album.get('id') or '')
                if not album_url and re.fullmatch(r'[A-Za-z0-9_-]+', album_id):
                    patterns = {'spotify': 'https://open.spotify.com/album/{}', 'apple_music': 'https://music.apple.com/album/{}', 'deezer': 'https://www.deezer.com/album/{}', 'tidal': 'https://listen.tidal.com/album/{}'}
                    if name in patterns: album_url = patterns[name].format(album_id)
                if album_url:
                    try:
                        destination = platform_for_url(album_url) if name in ('youtube', 'youtube_music') else name
                        for key, value in store_links({destination: album_url}).items(): album_links.setdefault(key, value)
                    except (HTTPException, ValueError): pass
                url = entry.get('link') or entry.get('url')
                if not url and name == 'spotify':
                    track_id = (entry.get('track') or {}).get('id')
                    url = f'https://open.spotify.com/track/{track_id}' if track_id else None
                if not url:
                    continue
                try:
                    # ACRCloud's YouTube metadata can contain both destinations.
                    destination = platform_for_url(url) if name in ('youtube', 'youtube_music') else name
                    validated = store_links({destination: url}) if destination else {}
                    for key, value in validated.items():
                        links.setdefault(key, value)
                except (HTTPException, ValueError):
                    continue
        if links:
            output.append({'title': row.get('name') or row.get('title') or '', 'artist_name': ', '.join(item.get('name', '') for item in row.get('artists') or [] if isinstance(item, dict)), 'isrc': row.get('isrc') or (row.get('external_ids') or {}).get('isrc') or '', 'artwork_url': (row.get('album') or {}).get('cover') or '', 'platform_links': links, 'album_links': album_links, 'upc': (row.get('album') or {}).get('upc') or '', 'source': 'acrcloud_metadata'})
    return output


async def lookup_metadata(data):
    if data.upc:
        return await lookup_upc_metadata(data)
    token = os.environ.get('ACRCLOUD_METADATA_TOKEN', '').strip()
    if not token:
        return {'status': 'not_configured', 'candidates': [], 'message': 'ACRCloud Metadata requires its console API access token. Existing audio-recognition keys are separate. You can still add store links manually.'}
    params = {}
    if data.source_url:
        platform = platform_for_url(data.source_url)
        if not platform:
            raise HTTPException(422, 'Use a supported store URL')
        store_links({platform: data.source_url})
        params['source_url'] = data.source_url
    elif data.isrc:
        isrc = re.sub(r'[^A-Za-z0-9]', '', data.isrc).upper()
        if not re.fullmatch(r'[A-Z]{2}[A-Z0-9]{3}\d{7}', isrc):
            raise HTTPException(422, 'Enter a valid ISRC')
        params['isrc'] = isrc
    elif data.title.strip() and data.artist_name.strip():
        params.update({'query': f'{data.artist_name.strip()} - {data.title.strip()}', 'format': 'text'})
    else:
        raise HTTPException(422, 'Add a store URL, ISRC, or title and artist')
    def fetch(platforms):
        try:
            response = requests.get(METADATA_URL, params={**params, 'platforms': ','.join(platforms)}, headers={'Authorization': f'Bearer {token}'}, timeout=25)
            if response.status_code != 200:
                raise HTTPException(502, 'ACRCloud metadata lookup is unavailable. Please retry or add links manually.')
            return response.json()
        except (requests.RequestException, ValueError):
            raise HTTPException(502, 'ACRCloud metadata lookup is unavailable. Please retry or add links manually.')
    # ACRCloud accepts at most five platform names per request.
    groups = [ACR_METADATA_PLATFORMS[index:index + 5] for index in range(0, len(ACR_METADATA_PLATFORMS), 5)]
    results = await asyncio.gather(*(asyncio.to_thread(fetch, group) for group in groups), return_exceptions=True)
    merged = {}
    warnings = []
    for group_index, result in enumerate(results):
        if isinstance(result, Exception):
            warnings.append('Some destinations could not be checked. Retry to complete the lookup.')
            continue
        for candidate_index, candidate in enumerate(metadata_candidates(result)):
            isrc = re.sub(r'[^A-Za-z0-9]', '', candidate['isrc']).upper()
            identity = ('isrc', isrc) if isrc else ('name', candidate['title'].strip().casefold(), candidate['artist_name'].strip().casefold())
            if not isrc and not all(identity[1:]):
                identity = ('unidentified', group_index, candidate_index)
            if identity not in merged:
                merged[identity] = candidate
            else:
                for name, url in candidate['platform_links'].items():
                    merged[identity]['platform_links'].setdefault(name, url)
                for name, url in candidate.get('album_links', {}).items():
                    merged[identity]['album_links'].setdefault(name, url)
                if not merged[identity]['artwork_url']:
                    merged[identity]['artwork_url'] = candidate['artwork_url']
    candidates = list(merged.values())[:10]
    if warnings and not candidates:
        raise HTTPException(502, 'ACRCloud metadata lookup is unavailable. Please retry or add links manually.')
    if data.source_url:
        source_platform = platform_for_url(data.source_url)
        if source_platform:
            # Keep the exact version/album the artist chose, rather than a
            # compilation or alternate edition returned for the same recording.
            for candidate in candidates:
                candidate['platform_links'][source_platform] = data.source_url
    return {'status': 'partial' if warnings else 'matched' if candidates else 'not_found', 'queried_platforms': list(ACR_METADATA_PLATFORMS), 'warnings': list(dict.fromkeys(warnings)), 'candidates': candidates, 'message': 'Review the recording and store links before applying a match.' if candidates else 'No store match yet. Unreleased music may not be indexed; add known links or try again after release.'}


@router.post('/pre-save-campaigns/lookup/metadata')
async def lookup_campaign_metadata(data: LookupInput, request: Request):
    await owner(request)
    return await lookup_metadata(data)


@router.get('/public/pre-save-campaigns/{slug}')
async def get_public_campaign(slug: str):
    return public_data(await public_campaign(slug))


@router.post('/public/pre-save-campaigns/{slug}/signups')
async def campaign_signup(slug: str, data: FanInput):
    campaign = await public_campaign(slug)
    platforms = list(dict.fromkeys(data.platforms))
    if any(platform not in PLATFORMS for platform in platforms):
        raise HTTPException(422, 'Choose a supported music service')
    changes = {'$setOnInsert': {'id': str(uuid.uuid4()), 'campaign_id': campaign['id'], 'email': str(data.email).lower(), 'created_at': utcnow().isoformat()}}
    if platforms:
        changes['$addToSet'] = {'notification_platforms': {'$each': platforms}}
    await S.db.presave_campaign_signups.update_one({'campaign_id': campaign['id'], 'email': str(data.email).lower()}, changes, upsert=True)
    if platforms:
        await S.db.presave_campaigns.update_one({'id': campaign['id']}, {'$addToSet': {'requested_notification_platforms': {'$each': platforms}}})
    return {'message': 'You’re signed up. We’ll email you a direct link when the song is ready on each service you chose.'}


@router.post('/public/pre-save-campaigns/{slug}/spotify')
async def campaign_spotify_start(slug: str, data: SpotifyFanInput):
    campaign = await public_campaign(slug)
    if spotify_paused(campaign):
        raise HTTPException(503, 'Spotify pre-save is not available for this release. Join the email list instead.')
    if not data.consent:
        raise HTTPException(422, 'Confirm permission to save this release to your Spotify library')
    if not S.spotify_is_configured():
        raise HTTPException(503, 'Spotify connection is temporarily unavailable')
    if campaign['release_date'] <= utcnow().date().isoformat():
        raise HTTPException(400, 'Pre-save is closed for this release')
    state = secrets.token_urlsafe(32)
    await S.db.spotify_pre_save_sessions.insert_one({'id': str(uuid.uuid4()), 'state': state, 'campaign_id': campaign['id'], 'campaign_slug': campaign['slug'], 'return_url': campaign_page_url(campaign), 'email': str(data.email).lower(), 'created_at': utcnow().isoformat(), 'expires_at': utcnow() + timedelta(minutes=15)})
    # Consent requires only library writes, not follows or playlists.
    query = {'response_type': 'code', 'client_id': S.SPOTIFY_CLIENT_ID, 'redirect_uri': S.SPOTIFY_REDIRECT_URI, 'scope': 'user-library-modify', 'state': state, 'show_dialog': 'true'}
    return {'auth_url': f'https://accounts.spotify.com/authorize?{urlencode(query)}'}


async def campaign_callback(state, code=None, error=None):
    session = await S.db.spotify_pre_save_sessions.find_one_and_delete({'state': state, 'campaign_id': {'$exists': True}})
    if not session:
        raise HTTPException(400, 'Spotify connection expired. Please try again.')
    path = session.get('return_url') or f'{S.FRONTEND_URL}/pre-save/c/{session["campaign_slug"]}'
    expiry = session.get('expires_at')
    if not expiry or expiry.replace(tzinfo=timezone.utc) <= utcnow():
        return RedirectResponse(path + '?spotify_error=expired', status_code=302)
    if error or not code:
        return RedirectResponse(path + '?spotify_error=cancelled', status_code=302)
    campaign = await S.db.presave_campaigns.find_one({'id': session['campaign_id'], 'active': True}, {'_id': 0})
    if not campaign:
        return RedirectResponse(path + '?spotify_error=unavailable', status_code=302)
    try:
        tokens = await S.spotify_exchange_code_for_tokens(code)
        if 'user-library-modify' not in str(tokens.get('scope') or '').split() or not tokens.get('refresh_token'):
            raise HTTPException(502, 'Spotify did not grant automatic save permission')
        await S.db.presave_campaign_signups.update_one({'campaign_id': campaign['id'], 'email': session['email']}, {'$setOnInsert': {'id': str(uuid.uuid4()), 'campaign_id': campaign['id'], 'email': session['email'], 'created_at': utcnow().isoformat()}, '$set': {'refresh_token_encrypted': encode_token(tokens['refresh_token']), 'spotify_connected_at': utcnow().isoformat(), 'consent_version': 1}, '$unset': {'spotify_reconnect_required': '', 'save_error': '', 'next_attempt_at': ''}}, upsert=True)
    except Exception:
        S.logger.warning('Campaign Spotify authorization failed for campaign %s', campaign['id'])
        return RedirectResponse(path + '?spotify_error=connection_failed', status_code=302)
    return RedirectResponse(path + '?spotify=connected', status_code=302)


def core_store_links_ready(links):
    return bool(links.get('spotify') and links.get('apple_music') and (links.get('youtube') or links.get('youtube_music')))


def campaign_needs_store_discovery(campaign, links):
    # Four destinations finish automatic discovery immediately. After the
    # first seven days, three suffice. Explicit artist scans can still enrich.
    count = confirmed_store_link_count(links)
    if count >= 4:
        return False
    release_day = campaign_release_date(campaign)
    try:
        older_than_week = bool(release_day and date.fromisoformat(release_day) < utcnow().date() - timedelta(days=7))
    except ValueError:
        older_than_week = False
    return not (older_than_week and count >= 3)


def confirmed_store_link_count(links):
    count = 0
    for platform, url in (links or {}).items():
        try:
            count += len(store_links({platform: url}))
        except (HTTPException, ValueError):
            # Legacy release imports may contain artist URLs or invalid links.
            continue
    return count


def campaign_store_scan_eligible(campaign, links=None):
    release_date = campaign_release_date(campaign)
    return bool(
        campaign.get('active') and release_date
        and release_date <= utcnow().date().isoformat()
        and campaign_needs_store_discovery(campaign, store_links(campaign.get('platform_links')) if links is None else links)
    )


async def resolve_campaign_links(campaign, force=False):
    links = store_links(campaign.get('platform_links'))
    # TRB catalog links take priority only when the campaign has no saved link.
    if campaign.get('release_id'):
        release = await S.db.releases.find_one({'id': campaign['release_id']}, {'_id': 0})
        if release:
            known = S.build_platform_links(release)
            for name, url in known.items():
                try:
                    if name not in links:
                        links.update(store_links({name: url}))
                except (HTTPException, ValueError):
                    pass
    eligible = campaign_store_scan_eligible(campaign, links)
    last_refresh = campaign.get('last_metadata_refresh_at', '')
    refresh_hours = 1 if campaign.get('release_date', '') <= utcnow().date().isoformat() or not links.get('spotify') else 24
    due = last_refresh < (utcnow() - timedelta(hours=refresh_hours)).isoformat()
    source = links.get('spotify') or next(iter(links.values()), '')
    if (force or (eligible and due)) and (campaign.get('upc') or campaign.get('isrc') or source):
        try:
            if campaign.get('upc'):
                # UPC first verifies the release-level album, then uses
                # that release's track only to enrich other destination links.
                result = await lookup_upc_metadata(LookupInput(upc=campaign['upc'], isrc=campaign.get('isrc') or ''))
            else:
                result = await lookup_metadata(LookupInput(isrc=campaign.get('isrc') or '', source_url='' if campaign.get('isrc') else source))
            exact = (
                result['candidates'] if campaign.get('upc')
                else [candidate for candidate in result['candidates'] if candidate['isrc'].upper() == campaign['isrc'].upper()] if campaign.get('isrc')
                else result['candidates']
            )
            # Text search is never used for automatic matching. Ambiguous source
            # results remain for artist review; an exact recording can fill all DSPs.
            if len(exact) == 1:
                for name, url in exact[0]['platform_links'].items():
                    links.setdefault(name, url)
            await S.db.presave_campaigns.update_one({'id': campaign['id']}, {'$set': {'last_metadata_refresh_at': utcnow().isoformat(), 'metadata_sync_status': 'matched' if len(exact) == 1 else 'not_found'}})
        except HTTPException as exc:
            if exc.status_code == 429:
                raise
            # Store discovery must not block saving an already known Spotify release.
            await S.db.presave_campaigns.update_one({'id': campaign['id']}, {'$set': {'last_metadata_refresh_at': utcnow().isoformat(), 'metadata_sync_status': 'failed'}})
    if spotify_presave_enabled() and (force or eligible) and not links.get('spotify') and not campaign.get('upc') and campaign.get('isrc'):
        track = await S.spotify_find_track_by_isrc(campaign['isrc'])
        if track and str(track.get('isrc') or '').upper() == campaign['isrc'].upper() and spotify_target(track.get('url')):
            links['spotify'] = track['url']
    if links != campaign.get('platform_links'):
        await S.db.presave_campaigns.update_one({'id': campaign['id']}, {'$set': {'platform_links': links, 'last_lookup_at': utcnow().isoformat()}})
    return links


def campaign_metadata_refresh_due(campaign):
    links = store_links(campaign.get('platform_links'))
    refresh_hours = 1 if campaign.get('release_date', '') <= utcnow().date().isoformat() or not links.get('spotify') else 24
    return (
        campaign_store_scan_eligible(campaign, links)
        and campaign.get('last_metadata_refresh_at', '') < (utcnow() - timedelta(hours=refresh_hours)).isoformat()
        and bool(campaign.get('upc') or campaign.get('isrc') or next(iter(links.values()), ''))
    )


@router.post('/pre-save-campaigns/{campaign_id}/sync-stores')
async def artist_sync_stores(campaign_id: str, request: Request):
    user = await owner(request)
    campaign = await owned(campaign_id, user)
    # This is the explicit artist override, including campaigns already at four.
    await resolve_campaign_links(campaign, force=True)
    updated = await S.db.presave_campaigns.find_one({'id': campaign_id}, {'_id': 0})
    if updated.get('metadata_sync_status') == 'failed':
        raise HTTPException(503, 'Store lookup could not complete. Your existing links are saved; try again later.')
    return await artist_data(updated)


async def process_campaign(campaign, resolved_links=None):
    if not campaign.get('active') or campaign['release_date'] > utcnow().date().isoformat():
        return 0
    # Honor current owner entitlement and publication before touching fan accounts.
    try:
        await public_campaign(campaign['slug'])
    except HTTPException:
        return 0
    pending_query = {'campaign_id': campaign['id'], 'refresh_token_encrypted': {'$exists': True}, 'spotify_saved_at': {'$exists': False}, 'spotify_reconnect_required': {'$ne': True}, '$or': [{'next_attempt_at': {'$exists': False}}, {'next_attempt_at': {'$lte': utcnow().isoformat()}}]}
    if not campaign.get('platform_links', {}).get('spotify') and campaign.get('next_lookup_at', '') > utcnow().isoformat():
        return 0
    links = resolved_links if resolved_links is not None else await resolve_campaign_links(campaign)
    if not await S.db.presave_campaign_signups.count_documents(pending_query):
        return 0
    target = spotify_target(links.get('spotify'))
    if not target:
        await S.db.presave_campaigns.update_one({'id': campaign['id']}, {'$set': {'next_lookup_at': (utcnow() + timedelta(hours=1)).isoformat(), 'lookup_status': 'waiting_for_store_links'}})
        return 0
    await S.db.presave_campaigns.update_one({'id': campaign['id']}, {'$set': {'lookup_status': 'ready'}, '$unset': {'next_lookup_at': ''}})
    count = 0
    for signup in await S.db.presave_campaign_signups.find(pending_query, {'_id': 0}).to_list(100):
        try:
            # Claim one signup at a time; the claim expires after a crash.
            claim = await S.db.presave_campaign_signups.find_one_and_update({'id': signup['id'], 'spotify_saved_at': {'$exists': False}, '$or': [{'save_lock_until': {'$exists': False}}, {'save_lock_until': {'$lt': utcnow().isoformat()}}]}, {'$set': {'save_lock_until': (utcnow() + timedelta(minutes=5)).isoformat()}}, return_document=ReturnDocument.AFTER)
            if not claim:
                continue
            tokens = await S.spotify_refresh_access_token(decode_token(signup['refresh_token_encrypted']))
            if 'user-library-modify' not in str(tokens.get('scope') or 'user-library-modify').split() or not tokens.get('access_token'):
                raise ValueError('Missing library permission')
            await S.spotify_put('https://api.spotify.com/v1/me/library?' + urlencode({'uris': target['uri']}), tokens['access_token'])
            fields = {'spotify_saved_at': utcnow().isoformat(), 'spotify_uri': target['uri']}
            if tokens.get('refresh_token'):
                fields['refresh_token_encrypted'] = encode_token(tokens['refresh_token'])
            await S.db.presave_campaign_signups.update_one({'id': signup['id']}, {'$set': fields, '$unset': {'save_lock_until': '', 'save_error': '', 'next_attempt_at': ''}})
            count += 1
        except asyncio.CancelledError:
            raise
        except Exception as error:
            if isinstance(error, HTTPException) and error.status_code == 429:
                retry = max(60, int((error.headers or {}).get('Retry-After', '300')))
                await S.db.presave_campaign_signups.update_one({'id': signup['id']}, {'$set': {'next_attempt_at': (utcnow() + timedelta(seconds=retry)).isoformat()}, '$unset': {'save_lock_until': ''}})
                return count
            # Never persist provider bodies or tokens in user-facing diagnostics.
            reason = str(getattr(error, 'detail', '')).lower()
            reconnect = any(marker in reason for marker in ('invalid client', 'invalid_client', 'invalid_grant', 'refresh token revoked', 'refresh token expired'))
            fields = {'save_error': 'Spotify connection needs to be renewed.' if reconnect else 'Spotify save could not complete; scheduled to retry.', 'next_attempt_at': (utcnow() + timedelta(hours=1)).isoformat()}
            if reconnect:
                fields['spotify_reconnect_required'] = True
            await S.db.presave_campaign_signups.update_one({'id': signup['id']}, {'$set': fields, '$unset': {'save_lock_until': ''}})
    return count


def campaign_release_date(release):
    value = str(release.get('release_date') or '').strip()[:10]
    return value if re.fullmatch(r'\d{4}-\d{2}-\d{2}', value) else ''


async def auto_campaign_slug(release):
    base = S.normalize_bio_link_slug(
        release.get('promo_slug') or f"{' '.join(S.extract_artist_names(release)[:1])} {release.get('title') or 'release'}"
    )
    base = base or 'release'
    release_suffix = re.sub(r'[^a-z0-9]', '', str(release.get('id') or '').lower())[:8] or 'release'
    for index in range(100):
        slug = base if index == 0 else f'{base}-{release_suffix}' if index == 1 else f'{base}-{release_suffix}-{index}'
        if slug in S.RESERVED_PUBLIC_SLUGS:
            continue
        if not await S.db.presave_campaigns.find_one({'slug': slug}, {'_id': 1}):
            return slug
    raise RuntimeError('Unable to reserve an automatic campaign link')


async def send_auto_campaign_email(campaign, owner):
    email = str((owner or {}).get('email') or '').strip().lower()
    if not email or campaign.get('campaign_link_email_sent_at'):
        return False
    attempted_at = campaign.get('campaign_link_email_attempted_at', '')
    if attempted_at and attempted_at > (utcnow() - timedelta(hours=24)).isoformat():
        return False
    title = html.escape(str(campaign.get('title') or 'Your release'))
    url = f"{S.FRONTEND_URL}/pre-save/c/{campaign['slug']}"
    body = (
        f'<h2>Your pre-save link is ready</h2><p>We created a pre-save page for <strong>{title}</strong> and will keep checking store links automatically.</p>'
        f'<p><a href="{html.escape(url, quote=True)}">Open your pre-save link</a></p>'
        '<p>You can edit the campaign link and review every destination in your Pre-save campaigns dashboard.</p>'
    )
    await S.db.presave_campaigns.update_one({'id': campaign['id']}, {'$set': {'campaign_link_email_attempted_at': utcnow().isoformat()}})
    result = await S.send_notification_email(email, f"Your pre-save link is ready: {campaign.get('title') or 'release'}", body)
    if result:
        await S.db.presave_campaigns.update_one({'id': campaign['id']}, {'$set': {'campaign_link_email_sent_at': utcnow().isoformat()}})
        return True
    return False


async def unlink_release_campaign(campaign):
    if campaign.get('release_id'):
        await S.db.releases.update_one(
            {'id': campaign['release_id'], 'trb_presave_campaign_id': campaign['id']},
            {'$unset': {'trb_presave_campaign_id': '', 'trb_presave_campaign_slug': '', 'pre_save_url': ''}},
        )


async def sync_release_campaign_link(campaign):
    if not campaign.get('release_id'):
        return
    if not campaign.get('active'):
        await unlink_release_campaign(campaign)
        return
    await S.db.releases.update_one({'id': campaign['release_id']}, {'$set': {
        'trb_presave_campaign_id': campaign['id'],
        'trb_presave_campaign_slug': campaign['slug'],
        'pre_save_url': campaign_page_url(campaign),
    }})


async def generate_catalog_campaigns():
    releases = await S.db.releases.find(
        {'status': {'$in': ['approved', 'distributed']}, 'upc': {'$exists': True}, 'release_date': {'$exists': True}}, {'_id': 0}
    ).sort('updated_at', -1).to_list(500)
    created = []
    for release in releases:
        release_date = campaign_release_date(release)
        if not release_date or not str(release.get('title') or '').strip():
            continue
        try:
            upc = normalize_upc(release.get('upc'))
        except HTTPException:
            continue
        if not upc or not release.get('user_id'):
            continue
        existing = await S.db.presave_campaigns.find_one({'release_id': release['id']}, {'_id': 0})
        if existing:
            await sync_release_campaign_link(existing)
            continue
        owner = await S.db.users.find_one({'_id': S.resolve_user_record_id(release['user_id'])})
        if not owner:
            continue
        artist_name = ', '.join(S.extract_artist_names(release)) or str(owner.get('artist_name') or owner.get('name') or 'Artist')
        campaign = {
            'id': str(uuid.uuid4()), 'owner_key': str(owner['_id']), 'owner_user_id': str(owner['_id']),
            'release_id': release['id'], 'title': str(release['title']).strip(), 'artist_name': artist_name,
            'release_date': release_date, 'slug': await auto_campaign_slug(release), 'upc': upc,
            'isrc': '', 'artwork_url': S.get_release_public_artwork_url(release),
            'description': '', 'platform_links': store_links(S.build_platform_links(release)),
            'active': True, 'rights_confirmed': False, 'auto_generated': True,
            'created_at': utcnow().isoformat(), 'updated_at': utcnow().isoformat(),
        }
        try:
            await S.db.presave_campaigns.insert_one(campaign)
        except DuplicateKeyError:
            continue
        await sync_release_campaign_link(campaign)
        created.append((campaign, owner))
    for campaign, owner in created:
        try:
            await send_auto_campaign_email(campaign, owner)
        except Exception:
            S.logger.exception('Pre-save campaign email failed for release %s', campaign['release_id'])
    return len(created)


async def require_store_sync_admin(request):
    user = await S.get_current_user(request)
    S.require_admin_panel_access(user, 'presaves')
    return user


async def store_sync_progress():
    job = await S.db.presave_store_sync_jobs.find_one({'id': 'store-sync'}, {'_id': 0})
    if not job:
        return {'status': 'idle', 'total': 0, 'processed': 0, 'failed': 0, 'skipped': 0}
    query = {'store_sync_run_id': job['run_id']}
    queued = await S.db.presave_campaigns.count_documents({**query, 'store_sync_status': 'queued'})
    failed = await S.db.presave_campaigns.count_documents({**query, 'store_sync_status': 'failed'})
    skipped = await S.db.presave_campaigns.count_documents({**query, 'store_sync_status': 'skipped'})
    status = job['status']
    if status in ('queued', 'running') and queued == 0:
        status = 'completed'
        await S.db.presave_store_sync_jobs.update_one({'id': 'store-sync', 'run_id': job['run_id']}, {'$set': {'status': status, 'completed_at': utcnow().isoformat()}})
    return {'status': status, 'total': job.get('total', 0), 'processed': max(0, job.get('total', 0) - queued), 'failed': failed, 'skipped': skipped}


@router.get('/admin/presaves/store-sync')
async def get_store_sync(request: Request):
    await require_store_sync_admin(request)
    return await store_sync_progress()


@router.post('/admin/presaves/store-sync')
async def queue_store_sync(request: Request):
    user = await require_store_sync_admin(request)
    # One durable job across the API worker pool. Repeated clicks reuse it.
    await store_sync_progress()
    try:
        job = await S.db.presave_store_sync_jobs.find_one_and_update(
            {'id': 'store-sync', 'status': {'$nin': ['preparing', 'queued', 'running']}},
            {'$set': {'run_id': str(uuid.uuid4()), 'status': 'preparing', 'total': 0, 'requested_by': str(user['_id']), 'requested_at': utcnow().isoformat()}},
            upsert=True, return_document=ReturnDocument.AFTER,
        )
    except DuplicateKeyError:
        return await store_sync_progress()
    try:
        # Bulk sync follows the automatic policy. Only an individual artist
        # request can bypass release day or the four-destination threshold.
        rows = await S.db.presave_campaigns.find({'active': True}, {'_id': 0}).to_list(10000)
        ids = [row['id'] for row in rows if campaign_store_scan_eligible(row)]
        result = await S.db.presave_campaigns.update_many({'id': {'$in': ids}}, {'$set': {'store_sync_run_id': job['run_id'], 'store_sync_status': 'queued'}})
        await S.db.presave_store_sync_jobs.update_one({'id': 'store-sync', 'run_id': job['run_id']}, {'$set': {'status': 'queued', 'total': result.matched_count}})
    except Exception:
        await S.db.presave_store_sync_jobs.update_one({'id': 'store-sync', 'run_id': job['run_id']}, {'$set': {'status': 'failed'}})
        raise HTTPException(503, 'Store sync could not be queued. Try again.')
    return await store_sync_progress()


async def process_store_sync_batch():
    job = await S.db.presave_store_sync_jobs.find_one({'id': 'store-sync', 'status': {'$in': ['queued', 'running']}}, {'_id': 0})
    if not job:
        return 0
    await S.db.presave_store_sync_jobs.update_one({'id': 'store-sync', 'run_id': job['run_id']}, {'$set': {'status': 'running'}})
    rows = await S.db.presave_campaigns.find({'store_sync_run_id': job['run_id'], 'store_sync_status': 'queued'}, {'_id': 0}).to_list(5)
    for campaign in rows:
        status = 'completed'
        try:
            if not campaign_store_scan_eligible(campaign) or not (campaign.get('upc') or campaign.get('isrc') or campaign.get('platform_links')):
                status = 'skipped'
            else:
                await resolve_campaign_links(campaign, force=True)
                updated = await S.db.presave_campaigns.find_one({'id': campaign['id']}, {'metadata_sync_status': 1})
                if (updated or {}).get('metadata_sync_status') == 'failed':
                    status = 'failed'
        except asyncio.CancelledError:
            raise
        except HTTPException as exc:
            if exc.status_code == 429:
                return len(rows)
            status = 'failed'
        except Exception:
            status = 'failed'
            S.logger.exception('Requested store sync failed for campaign %s', campaign['id'])
        await S.db.presave_campaigns.update_one({'id': campaign['id'], 'store_sync_run_id': job['run_id']}, {'$set': {'store_sync_status': status, 'store_sync_completed_at': utcnow().isoformat()}})
    await store_sync_progress()
    return len(rows)


async def send_ready_campaign_notifications():
    ready = await S.db.presave_campaigns.find({'active': True, 'release_date': {'$lte': utcnow().date().isoformat()}}, {'_id': 0}).to_list(10000)
    await send_service_ready_notifications(ready)
    ready_ids = [row['id'] for row in ready if store_links(row.get('platform_links'))]
    query = {'campaign_id': {'$in': ready_ids}, 'notification_platforms': {'$exists': False}, 'release_ready_email_sent_at': {'$exists': False}, '$or': [{'release_ready_email_retry_at': {'$exists': False}}, {'release_ready_email_retry_at': {'$lte': utcnow().isoformat()}}]}
    rows = await S.db.presave_campaign_signups.find(query, {'_id': 0}).to_list(100)
    for signup in rows:
        campaign = await S.db.presave_campaigns.find_one({'id': signup['campaign_id'], 'active': True}, {'_id': 0})
        if not campaign or campaign['release_date'] > utcnow().date().isoformat() or not store_links(campaign.get('platform_links')):
            continue
        try:
            await public_campaign(campaign['slug'])
            # Reserve this attempt before sending; a restart cannot immediately
            # send the same notification again. Failed sends retry in an hour.
            await S.db.presave_campaign_signups.update_one({'id': signup['id']}, {'$set': {'release_ready_email_retry_at': (utcnow() + timedelta(hours=1)).isoformat()}})
            url = campaign_page_url(campaign)
            title = html.escape(str(campaign['title']))
            body = f'<h2>{title} is ready to hear</h2><p>You joined the release list. Your listening links are ready.</p><p><a href="{html.escape(url, quote=True)}">Listen to {title}</a></p><p>{campaign_sign_off(campaign)}</p>'
            result = await S.send_notification_email(signup['email'], f"Ready to listen: {campaign['title']}", body, text=f"{campaign['title']} is ready. Listen here: {url}")
            if result:
                await S.db.presave_campaign_signups.update_one({'id': signup['id']}, {'$set': {'release_ready_email_sent_at': utcnow().isoformat()}})
        except asyncio.CancelledError:
            raise
        except Exception:
            S.logger.exception('Release-ready notification failed for signup %s', signup['id'])


SERVICE_LABELS = {'spotify': 'Spotify', 'apple_music': 'Apple Music', 'youtube_music': 'YouTube Music', 'youtube': 'YouTube', 'deezer': 'Deezer', 'tidal': 'TIDAL', 'gaana': 'Gaana', 'awa': 'AWA', 'kkbox': 'KKBOX', 'soundcloud': 'SoundCloud'}


async def send_service_ready_notifications(campaigns):
    sent_attempts = 0
    for platform in PLATFORMS:
        ready = {row['id']: row for row in campaigns if store_links(row.get('platform_links')).get(platform)}
        sent_key = f'service_ready_{platform}_sent_at'
        retry_key = f'service_ready_{platform}_retry_at'
        query = {'campaign_id': {'$in': list(ready)}, 'notification_platforms': platform, sent_key: {'$exists': False}, '$or': [{retry_key: {'$exists': False}}, {retry_key: {'$lte': utcnow().isoformat()}}]}
        rows = await S.db.presave_campaign_signups.find(query, {'_id': 0}).to_list(max(0, 100 - sent_attempts))
        for signup in rows:
            campaign = ready[signup['campaign_id']]
            try:
                await public_campaign(campaign['slug'])
                await S.db.presave_campaign_signups.update_one({'id': signup['id']}, {'$set': {retry_key: (utcnow() + timedelta(hours=1)).isoformat()}})
                url = store_links(campaign['platform_links'])[platform]
                label = SERVICE_LABELS[platform]
                title = html.escape(str(campaign['title']))
                body = f'<h2>{title} is ready on {label}</h2><p>You asked us to let you know when this release was available on {label}.</p><p><a href="{html.escape(url, quote=True)}">Listen on {label}</a></p><p>{campaign_sign_off(campaign)}</p>'
                result = await S.send_notification_email(signup['email'], f"Ready on {label}: {campaign['title']}", body, text=f"{campaign['title']} is ready on {label}: {url}")
                if result:
                    await S.db.presave_campaign_signups.update_one({'id': signup['id']}, {'$set': {sent_key: utcnow().isoformat()}})
            except asyncio.CancelledError:
                raise
            except Exception:
                S.logger.exception('Service-ready notification failed for signup %s', signup['id'])
            sent_attempts += 1
        if sent_attempts >= 100:
            break


async def sync_distrogrid_known_links():
    # Copy store links TRB already holds for the release into label pages (no network calls).
    campaigns = await S.db.presave_campaigns.find({'active': True, 'distrogrid_tenant_id': {'$exists': True}, 'release_id': {'$exists': True}}, {'_id': 0}).to_list(2000)
    for campaign in campaigns:
        release = await S.db.releases.find_one({'id': campaign['release_id']}, {'_id': 0})
        if not release:
            continue
        links = dict(campaign.get('platform_links') or {})
        for name, url in S.build_platform_links(release).items():
            if name in links:
                continue
            try:
                links.update(store_links({name: url}))
            except (HTTPException, ValueError):
                pass
        if links != (campaign.get('platform_links') or {}):
            await S.db.presave_campaigns.update_one({'id': campaign['id']}, {'$set': {'platform_links': links, 'last_lookup_at': utcnow().isoformat()}})


async def worker_once():
    await generate_catalog_campaigns()
    await sync_distrogrid_known_links()
    forced_refreshes = await process_store_sync_batch()
    await send_ready_campaign_notifications()
    spotify_configured = S.spotify_is_configured()
    pending_ids = await S.db.presave_campaign_signups.distinct('campaign_id', {'refresh_token_encrypted': {'$exists': True}, 'spotify_saved_at': {'$exists': False}, 'spotify_reconnect_required': {'$ne': True}})
    today = utcnow().date().isoformat()
    campaigns = await S.db.presave_campaigns.find({'active': True}, {'_id': 0}).sort('last_worker_check_at', 1).to_list(500)
    # ACRCloud is an external service.  Spread first-time catalog enrichment
    # across worker cycles instead of bursting an entire back catalogue at once.
    metadata_refreshes = forced_refreshes
    metadata_refresh_limit = 5
    for campaign in campaigns:
        release_date = campaign.get('release_date', '')
        should_refresh = campaign_metadata_refresh_due(campaign)
        should_process = spotify_configured and not spotify_paused(campaign) and release_date <= today and campaign['id'] in pending_ids
        if not should_refresh and not should_process:
            continue
        try:
            links = store_links(campaign.get('platform_links'))
            if should_refresh and metadata_refreshes < metadata_refresh_limit:
                links = await resolve_campaign_links(campaign)
                metadata_refreshes += 1
                await S.db.presave_campaigns.update_one({'id': campaign['id']}, {'$set': {'last_worker_check_at': utcnow().isoformat()}})
            if should_process:
                await process_campaign(campaign, links)
        except asyncio.CancelledError:
            raise
        except HTTPException as exc:
            if exc.status_code == 429:
                break
            S.logger.exception('Pre-save processing failed for campaign %s', campaign['id'])
        except Exception:
            S.logger.exception('Pre-save processing failed for campaign %s', campaign['id'])
    if not spotify_configured or not spotify_presave_enabled():
        return
    # Finish legacy TRB pre-saves as well; no saves before the public release day.
    ids = await S.db.pre_save_signups.distinct('release_id', {'spotify_refresh_token': {'$exists': True}, 'spotify_saved_at': {'$exists': False}, 'spotify_reconnect_required': {'$ne': True}})
    for release_id in ids[:500]:
        release = await S.db.releases.find_one({'id': release_id, 'status': {'$in': ['approved', 'distributed']}, 'release_date': {'$lte': utcnow().date().isoformat()}}, {'_id': 0})
        if release and release.get('release_date'):
            try:
                await S.attempt_spotify_presaves_for_release(release)
            except asyncio.CancelledError:
                raise
            except Exception:
                S.logger.exception('TRB pre-save processing failed for release %s', release_id)


async def _loop():
    try:
        await asyncio.wait_for(_stop.wait(), timeout=45)
    except asyncio.TimeoutError:
        pass
    while not _stop.is_set():
        try:
            await worker_once()
        except asyncio.CancelledError:
            raise
        except Exception:
            S.logger.exception('Pre-save worker iteration failed; will retry')
        try:
            await asyncio.wait_for(_stop.wait(), timeout=60)
        except asyncio.TimeoutError:
            pass


async def start():
    global _task
    await S.db.presave_campaigns.create_index('slug', unique=True)
    await S.db.presave_store_sync_jobs.create_index('id', unique=True)
    await S.db.presave_campaigns.create_index([('owner_key', 1), ('created_at', -1)])
    await S.db.presave_campaign_signups.create_index([('campaign_id', 1), ('email', 1)], unique=True)
    await S.db.spotify_pre_save_sessions.create_index('expires_at', expireAfterSeconds=0)
    if _task is None or _task.done():
        _stop.clear()
        _task = asyncio.create_task(_loop())


async def stop():
    global _task
    _stop.set()
    if _task:
        _task.cancel()
        try:
            await _task
        except asyncio.CancelledError:
            pass
        _task = None
