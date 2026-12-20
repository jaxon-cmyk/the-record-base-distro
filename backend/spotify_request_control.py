"""Shared Spotify Web API cooldown and public-catalogue response cache."""
import asyncio
import hashlib
import math
from datetime import datetime, timedelta, timezone

from fastapi import HTTPException
from pymongo import ReturnDocument


def now():
    return datetime.now(timezone.utc)


async def check_cooldown(db):
    state = await db.provider_api_state.find_one({'_id': 'spotify-cooldown'})
    until = (state or {}).get('until', '')
    if until and until > now().isoformat():
        seconds = max(1, math.ceil((datetime.fromisoformat(until) - now()).total_seconds()))
        raise HTTPException(429, 'Spotify is temporarily rate limited. Requests will resume automatically.', headers={'Retry-After': str(seconds)})


async def rate_limited(db, headers):
    try:
        seconds = max(1, int(headers.get('Retry-After', '300')))
    except (TypeError, ValueError):
        seconds = 300
    until = (now() + timedelta(seconds=seconds + 5)).isoformat()
    await db.provider_api_state.update_one({'_id': 'spotify-cooldown'}, {'$max': {'until': until}}, upsert=True)
    raise HTTPException(429, 'Spotify is temporarily rate limited. Requests will resume automatically.', headers={'Retry-After': str(seconds + 5)})


async def pace(db):
    await check_cooldown(db)
    stamp = int(now().timestamp() * 1000)
    # One slot per second across every API process, rather than one per worker.
    slot = await db.provider_api_state.find_one_and_update(
        {'_id': 'spotify-request-slot'},
        [{'$set': {'next_at': {'$add': [{'$max': [{'$ifNull': ['$next_at', stamp]}, stamp]}, 1000]}}}],
        upsert=True, return_document=ReturnDocument.AFTER,
    )
    delay = max(0, (slot['next_at'] - 1000 - stamp) / 1000)
    if delay:
        await asyncio.sleep(delay)
    await check_cooldown(db)


def cache_key(url):
    if not url.startswith(('https://api.spotify.com/v1/search?', 'https://api.spotify.com/v1/albums/', 'https://api.spotify.com/v1/tracks/')):
        return None
    return hashlib.sha256(url.encode()).hexdigest()


async def cached_catalogue(db, url):
    key = cache_key(url)
    if key:
        row = await db.spotify_catalogue_cache.find_one({'_id': key, 'expires_at': {'$gt': now().isoformat()}})
        return row.get('payload') if row else None


async def cache_catalogue(db, url, payload):
    key = cache_key(url)
    if key:
        empty_search = '/search?' in url and not any((payload.get(kind) or {}).get('items') for kind in ('albums', 'tracks', 'artists'))
        await db.spotify_catalogue_cache.update_one({'_id': key}, {'$set': {'payload': payload, 'expires_at': (now() + timedelta(hours=1 if empty_search else 6)).isoformat()}}, upsert=True)
