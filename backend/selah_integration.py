"""TRB-owned Selah consent and draft-first announcements. Saving/previewing never sends mail."""
import asyncio
import hashlib
import hmac
import json
import logging
import os
import re
import uuid
from datetime import datetime, timedelta, timezone
from html import escape
from pathlib import Path
from typing import Literal
from urllib.parse import quote

import httpx
import jwt
from fastapi import APIRouter, BackgroundTasks, HTTPException, Request
from fastapi.responses import FileResponse
from pydantic import BaseModel, ConfigDict, Field
from pymongo import ReturnDocument

router = APIRouter(prefix="/api")
S = None
log = logging.getLogger(__name__)
ORIGIN = "https://therecordbase.com"
CONSENT_VERSION = "selah-free-listening-v1"
INVITE_ID = "selah-launch-opt-in-v1"
INVITE_SUBJECT = "Your music on Selah — opt in when you’re ready"
INVITE_BODY = """Hi there,

We’re introducing Selah, The Record Base’s Christian music listening platform — a place for listeners to discover independent artists, build playlists, read the Bible, and connect through prayer.

If you’d like your Christian music to be available on Selah for free listening, you can now opt in through your existing TRB account.

You choose the releases you want to share and confirm that you hold the rights and permission to make them available. Nothing from your TRB catalog will be added unless you opt in. Submitted music is reviewed before it goes live.

Your participation is optional and non-exclusive. You keep ownership of your music, and your existing distribution to other stores stays unchanged. This free-listening launch does not create a new royalty or payout promise. You can withdraw your Selah permission at any time.

Use the button below to review your releases and decide whether Selah is right for you. There’s no purchase required.

The Record Base team"""


def now():
    return datetime.now(timezone.utc).isoformat()


def configure(core):
    global S
    S = core
    @core.app.on_event("startup")
    async def initialize_campaigns():
        await S.db.marketing_campaigns.create_index("id", unique=True)
        await S.db.selah_enrollments.create_index("user_id", unique=True)
        await ensure_invitation()
        await S.db.marketing_campaign_deliveries.create_index([("campaign_id", 1), ("email", 1)], unique=True)
        # Only campaigns explicitly authorized by a staff send action may resume.
        async for campaign in S.db.marketing_campaigns.find({"status": "sending", "send_authorized_at": {"$exists": True}}, {"id": 1}):
            asyncio.create_task(deliver_campaign(campaign["id"]))


async def ensure_invitation():
    await S.db.marketing_campaigns.update_one({"id": INVITE_ID}, {"$setOnInsert": {
        "id": INVITE_ID, "subject": INVITE_SUBJECT, "body": INVITE_BODY,
        "purpose": "selah_invitation", "status": "draft", "revision": 1,
        "created_at": now(), "updated_at": now(), "held_for_approval": True,
        "cta_label": "Review my releases & opt in", "cta_url": ORIGIN + "/selah/#opt-in",
    }}, upsert=True)


async def staff(request):
    user = await S.get_current_user(request)
    S.require_admin_panel_access(user, "marketing")
    return user


def eligible_email(user):
    email = str(user.get("email") or "").strip().lower()
    if not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", email) or email.endswith((".invalid", "@example.com", "@example.org")):
        return None
    if user.get("banned_at") or user.get("is_demo_account") or user.get("privacy_marketing_emails") is False or user.get("marketing_unsubscribed_at"):
        return None
    return email


async def audience():
    suppressed = {x["email"] async for x in S.db.marketing_email_suppressions.find({}, {"email": 1})}
    recipients = set()
    async for user in S.db.users.find({}, {"email": 1, "banned_at": 1, "is_demo_account": 1, "privacy_marketing_emails": 1, "marketing_unsubscribed_at": 1}):
        email = eligible_email(user)
        if email and email not in suppressed:
            recipients.add(email)
    return sorted(recipients)


def audience_fingerprint(recipients):
    return hashlib.sha256("\n".join(recipients).encode()).hexdigest()


def preference_token(email):
    return jwt.encode({"email": email, "purpose": "trb_marketing_preferences", "exp": datetime.now(timezone.utc) + timedelta(days=365)}, S.get_jwt_secret(), algorithm="HS256")


def preference_email(token):
    try:
        data = jwt.decode(token, S.get_jwt_secret(), algorithms=["HS256"])
        if data.get("purpose") != "trb_marketing_preferences" or not isinstance(data.get("email"), str):
            raise ValueError()
        return data["email"]
    except (jwt.InvalidTokenError, ValueError):
        raise HTTPException(400, "This email-preferences link is invalid or expired")


def render_campaign(campaign, email=None):
    text = campaign["body"]
    paragraphs = "".join('<p style="font-size:15px;line-height:1.8;color:#cbd1e0;margin:0 0 18px">' + escape(p).replace("\n", "<br>") + '</p>' for p in text.split("\n\n") if p.strip())
    cta = ''
    if campaign.get("cta_url"):
        cta = f'<p style="margin:28px 0"><a style="background:#557ff5;color:#fff;text-decoration:none;border-radius:24px;padding:14px 22px;font-weight:700;display:inline-block" href="{escape(campaign["cta_url"],quote=True)}">{escape(campaign.get("cta_label") or "Learn more")}</a></p>'
    prefs = ORIGIN + "/selah/#email-preferences/" + preference_token(email) if email else ORIGIN + "/selah/#account"
    html = f'''<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>{escape(campaign["subject"])}</title></head><body style="margin:0;background:#101114;font-family:Arial,sans-serif;padding:30px 16px"><div style="max-width:620px;margin:auto;background:#191c24;border:1px solid #303647;border-radius:16px;padding:34px"><p style="font-size:12px;letter-spacing:2px;color:#8ca9ff">THE RECORD BASE · SELAH</p><h1 style="font-size:27px;line-height:1.3;color:white;margin:18px 0 26px">{escape(campaign["subject"])}</h1>{paragraphs}{cta}<p style="border-top:1px solid #343c4c;padding-top:22px;font-size:11px;line-height:1.8;color:#8693ac">You are receiving this announcement because you have a TRB account. <a href="{escape(prefs,quote=True)}" style="color:#9db7ff">Manage announcement emails / unsubscribe</a>.</p></div></body></html>'''
    return html


class CampaignInput(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    subject: str = Field(min_length=1, max_length=120)
    body: str = Field(min_length=1, max_length=10000)
    revision: int = Field(ge=1)


class CampaignSend(BaseModel):
    model_config = ConfigDict(extra="forbid")
    revision: int
    audience_fingerprint: str
    recipient_count: int = Field(ge=1)
    confirmation: str


@router.get("/admin/marketing/campaigns")
async def campaigns(request: Request):
    await staff(request)
    await ensure_invitation()
    recipients = await audience()
    items = await S.db.marketing_campaigns.find({}, {"_id": 0, "recipient_snapshot": 0}).sort("updated_at", -1).to_list(200)
    enrollments = await S.db.selah_enrollments.find({}, {"_id": 0, "user_id": 1, "artist_name": 1, "email": 1, "active": 1, "release_ids": 1, "updated_at": 1, "sync_status": 1, "sync_error": 1}).sort("updated_at", -1).to_list(1000)
    return {"items": items, "enrollments": enrollments, "recipient_count": len(recipients), "audience_fingerprint": audience_fingerprint(recipients), "delivery_configured": S.is_email_delivery_configured(), "drafts_send_automatically": False}


@router.post("/admin/marketing/campaigns")
async def create_campaign(payload: CampaignInput, request: Request):
    user = await staff(request)
    campaign = {"id": uuid.uuid4().hex, "subject": payload.subject, "body": payload.body, "purpose": "announcement", "status": "draft", "revision": 1, "held_for_approval": True, "created_by": str(user["_id"]), "created_at": now(), "updated_at": now()}
    await S.db.marketing_campaigns.insert_one(dict(campaign))
    return campaign


@router.patch("/admin/marketing/campaigns/{campaign_id}")
async def update_campaign(campaign_id: str, payload: CampaignInput, request: Request):
    await staff(request)
    result = await S.db.marketing_campaigns.find_one_and_update({"id": campaign_id, "revision": payload.revision, "status": "draft"}, {"$set": {"subject": payload.subject, "body": payload.body, "updated_at": now(), "held_for_approval": True}, "$inc": {"revision": 1}}, return_document=ReturnDocument.AFTER)
    if not result:
        raise HTTPException(409, "The draft changed or has already been sent. Reload it before editing.")
    result.pop("_id", None)
    return result


@router.get("/admin/marketing/campaigns/{campaign_id}/preview")
async def preview_campaign(campaign_id: str, request: Request):
    await staff(request)
    campaign = await S.db.marketing_campaigns.find_one({"id": campaign_id}, {"_id": 0})
    if not campaign:
        raise HTTPException(404, "Draft not found")
    recipients = await audience()
    return {"campaign": campaign, "html": render_campaign(campaign), "recipient_count": len(recipients), "audience_fingerprint": audience_fingerprint(recipients)}


@router.post("/admin/marketing/campaigns/{campaign_id}/send")
async def send_campaign(campaign_id: str, payload: CampaignSend, request: Request, background: BackgroundTasks):
    user = await staff(request)
    recipients = await audience()
    if payload.confirmation != f"SEND {len(recipients)}" or payload.recipient_count != len(recipients) or payload.audience_fingerprint != audience_fingerprint(recipients):
        raise HTTPException(409, "Review the current audience and type the exact send confirmation")
    if not recipients:
        raise HTTPException(400, "No eligible recipients")
    if not S.is_email_delivery_configured():
        raise HTTPException(503, "Email delivery is not configured")
    campaign = await S.db.marketing_campaigns.find_one_and_update({"id": campaign_id, "status": "draft", "revision": payload.revision}, {"$set": {"status": "sending", "held_for_approval": False, "send_authorized_at": now(), "authorized_by": str(user["_id"]), "recipient_count": len(recipients), "recipient_snapshot": recipients, "updated_at": now()}}, return_document=ReturnDocument.AFTER)
    if not campaign:
        raise HTTPException(409, "This campaign changed or has already been authorized. Reload its status.")
    for email in recipients:
        await S.db.marketing_campaign_deliveries.update_one({"campaign_id": campaign_id, "email": email}, {"$setOnInsert": {"status": "pending", "created_at": now()}}, upsert=True)
    background.add_task(deliver_campaign, campaign_id)
    return {"id": campaign_id, "status": "sending", "recipient_count": len(recipients)}


async def deliver_campaign(campaign_id):
    campaign = await S.db.marketing_campaigns.find_one({"id": campaign_id, "status": "sending", "send_authorized_at": {"$exists": True}})
    if not campaign:
        return
    for email in campaign.get("recipient_snapshot", []):
        await S.db.marketing_campaign_deliveries.update_one({"campaign_id": campaign_id, "email": email}, {"$setOnInsert": {"status": "pending", "created_at": now()}}, upsert=True)
    async for delivery in S.db.marketing_campaign_deliveries.find({"campaign_id": campaign_id, "status": "pending"}):
        email = delivery["email"]
        # Preferences may change between approval and the individual send.
        suppressed = await S.db.marketing_email_suppressions.find_one({"email": email})
        account = await S.db.users.find_one({"email": email})
        if not account:
            account = await S.db.users.find_one({"email": {"$regex": "^" + re.escape(email) + "$", "$options": "i"}})
        if suppressed or not account or not eligible_email(account):
            await S.db.marketing_campaign_deliveries.update_one({"_id": delivery["_id"]}, {"$set": {"status": "skipped", "updated_at": now()}})
            continue
        claimed = await S.db.marketing_campaign_deliveries.find_one_and_update({"_id": delivery["_id"], "status": "pending"}, {"$set": {"status": "sending", "updated_at": now()}})
        if not claimed:
            continue
        try:
            result = await S.send_notification_email(email, campaign["subject"], render_campaign(campaign, email), include_standard_footer=False, text=campaign["body"] + "\n\n" + campaign.get("cta_url", "") + "\n\nManage email preferences: " + ORIGIN + "/selah/#email-preferences/" + preference_token(email))
            status = "accepted" if result else "unconfirmed"
            provider_id = str((result or {}).get("id") or (result or {}).get("provider") or "")
        except Exception:
            log.exception("Campaign provider response was not confirmed")
            status, provider_id = "unconfirmed", ""
        await S.db.marketing_campaign_deliveries.update_one({"_id": delivery["_id"]}, {"$set": {"status": status, "provider_id": provider_id, "updated_at": now()}})
        await asyncio.sleep(0.6)
    counts = {}
    for status in ["accepted", "unconfirmed", "sending", "skipped", "pending"]:
        counts[status] = await S.db.marketing_campaign_deliveries.count_documents({"campaign_id": campaign_id, "status": status})
    await S.db.marketing_campaigns.update_one({"id": campaign_id, "status": "sending"}, {"$set": {"status": "complete" if not counts["pending"] else "sending", "delivery_counts": counts, "updated_at": now()}})


class PreferencesInput(BaseModel):
    token: str = Field(max_length=2000)
    unsubscribe: bool = True


@router.get("/selah/email-preferences")
async def email_preferences(token: str):
    email = preference_email(token)
    return {"unsubscribed": bool(await S.db.marketing_email_suppressions.find_one({"email": email}))}


@router.post("/selah/email-preferences")
async def save_email_preferences(payload: PreferencesInput):
    email = preference_email(payload.token)
    if payload.unsubscribe:
        await S.db.marketing_email_suppressions.update_one({"email": email}, {"$set": {"email": email, "updated_at": now(), "source": "signed_email_link"}}, upsert=True)
    else:
        await S.db.marketing_email_suppressions.delete_one({"email": email})
    return {"unsubscribed": payload.unsubscribe}


def owner_query(user_id):
    values = [str(user_id)]
    if S.ObjectId.is_valid(str(user_id)):
        values.append(S.ObjectId(str(user_id)))
    return {"user_id": {"$in": values}, "status": {"$in": ["approved", "live", "delivered", "distributed", "published"]}}


async def owned_releases(user_id):
    return await S.db.releases.find(owner_query(user_id), {"_id": 0, "id": 1, "title": 1, "status": 1, "release_type": 1, "genre": 1, "primary_artists": 1, "tracks": 1, "audio_path": 1, "artwork_path": 1}).to_list(None)


@router.get("/selah/enrollment")
async def enrollment(request: Request):
    user = await S.get_current_user(request)
    consent = await S.db.selah_enrollments.find_one({"user_id": str(user["_id"])}, {"_id": 0})
    releases = await owned_releases(user["_id"])
    return {"user": {"name": user.get("name"), "artist_name": user.get("artist_name")}, "consent": consent, "consent_version": CONSENT_VERSION, "releases": [{"id": r["id"], "title": r.get("title") or "Untitled", "status": r.get("status"), "track_count": len(r.get("tracks") or []) or 1} for r in releases]}


class EnrollmentInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    active: bool
    release_ids: list[str] = Field(default_factory=list, max_length=2000)
    rights_confirmed: bool = False
    christian_music_confirmed: bool = False
    consent_version: str


async def queue_sync(user_id):
    key = os.environ.get("SELAH_BRIDGE_KEY", "")
    if not key:
        return {"status": "pending", "error": "The catalog connection is not configured yet"}
    try:
        async with httpx.AsyncClient(timeout=15, trust_env=False) as client:
            result = await client.post("http://127.0.0.1:8020/selah/api/internal/trb-sync", headers={"Authorization": "Bearer " + key}, json={"user_id": str(user_id)})
            result.raise_for_status()
        return {"status": "queued", "error": None}
    except httpx.HTTPError:
        log.exception("Selah consent stored; catalog synchronization needs retry")
        return {"status": "pending", "error": "Your permission is saved. The catalog connection needs another try."}


@router.put("/selah/enrollment")
async def save_enrollment(payload: EnrollmentInput, request: Request):
    user = await S.get_current_user(request)
    user_id = str(user["_id"])
    if payload.consent_version != CONSENT_VERSION:
        raise HTTPException(409, "Reload the current permission details before confirming")
    selected = list(dict.fromkeys(payload.release_ids)) if payload.active else []
    if payload.active:
        if not selected or not payload.rights_confirmed or not payload.christian_music_confirmed:
            raise HTTPException(422, "Choose releases and confirm your rights and Selah’s Christian music focus")
        allowed = {r["id"] for r in await owned_releases(user_id)}
        if any(r not in allowed for r in selected):
            raise HTTPException(403, "Only eligible releases belonging to your TRB account can be selected")
    doc = {"user_id": user_id, "email": user.get("email"), "artist_name": user.get("artist_name") or user.get("name"), "active": payload.active, "release_ids": selected, "rights_confirmed": payload.rights_confirmed if payload.active else False, "christian_music_confirmed": payload.christian_music_confirmed if payload.active else False, "consent_version": CONSENT_VERSION, "updated_at": now(), "sync_status": "pending"}
    await S.db.selah_enrollments.update_one({"user_id": user_id}, {"$set": doc}, upsert=True)
    await S.db.selah_consent_events.insert_one({**doc, "id": uuid.uuid4().hex})
    sync = await queue_sync(user_id)
    await S.db.selah_enrollments.update_one({"user_id": user_id, "updated_at": doc["updated_at"], "sync_status": "pending"}, {"$set": {"sync_status": sync["status"], "sync_error": sync["error"]}})
    return {"saved": True, "active": payload.active, "sync": sync}


def bridge(request):
    key = os.environ.get("SELAH_BRIDGE_KEY", "")
    supplied = request.headers.get("authorization", "")
    if not key or not hmac.compare_digest(supplied, "Bearer " + key):
        raise HTTPException(401, "Catalog connection authorization required")


@router.get("/selah/bridge/export/{user_id}")
async def export_catalog(user_id: str, request: Request):
    bridge(request)
    consent = await S.db.selah_enrollments.find_one({"user_id": user_id}, {"_id": 0})
    if not consent or not consent.get("active"):
        return {"user_id": user_id, "active": False, "revision": (consent or {}).get("updated_at", ""), "releases": []}
    result = []
    for release in await owned_releases(user_id):
        if release["id"] not in consent["release_ids"]:
            continue
        source_tracks = release.get("tracks") or [{"title": release.get("title"), "track_number": 1}]
        primary = release.get("primary_artists") or []
        names = [x.get("name", "") if isinstance(x, dict) else str(x) for x in primary]
        result.append({"id": release["id"], "title": release.get("title") or "Untitled", "genre": release.get("genre") or "Christian", "type": release.get("release_type") or ("Album" if len(source_tracks) > 6 else "EP" if len(source_tracks) > 1 else "Single"), "artist_name": ", ".join(filter(None, names)) or consent["artist_name"], "tracks": [{"title": t.get("title") or release.get("title") or "Untitled", "number": i + 1} for i, t in enumerate(source_tracks)]})
    return {"user_id": user_id, "active": True, "revision": consent["updated_at"], "artist_name": consent["artist_name"], "email": consent["email"], "releases": result}


@router.get("/selah/bridge/active-releases")
async def active_source_releases(request: Request):
    bridge(request)
    allowed = []
    async for consent in S.db.selah_enrollments.find({"active": True}, {"user_id": 1, "release_ids": 1}):
        for release in await owned_releases(consent["user_id"]):
            if release["id"] in consent.get("release_ids", []):
                allowed.append({"user_id": consent["user_id"], "release_id": release["id"]})
    return {"items": allowed}


class SyncReport(BaseModel):
    user_id: str
    revision: str
    status: Literal["awaiting_review", "withdrawn", "needs_attention"]
    error: str | None = Field(default=None, max_length=500)


@router.post("/selah/bridge/report")
async def sync_report(payload: SyncReport, request: Request):
    bridge(request)
    await S.db.selah_enrollments.update_one({"user_id": payload.user_id, "updated_at": payload.revision}, {"$set": {"sync_status": payload.status, "sync_error": payload.error}})
    return {"ok": True}


@router.get("/selah/bridge/media/{user_id}/{release_id}/{kind}/{number}")
async def export_media(user_id: str, release_id: str, kind: Literal["artwork", "audio"], number: int, request: Request):
    bridge(request)
    consent = await S.db.selah_enrollments.find_one({"user_id": user_id, "active": True, "release_ids": release_id})
    if not consent:
        raise HTTPException(403, "This release is not opted in")
    release = await S.db.releases.find_one({**owner_query(user_id), "id": release_id})
    if not release:
        raise HTTPException(404, "Eligible release not found")
    path = None
    if kind == "artwork":
        candidates = [Path(release["artwork_path"])] if release.get("artwork_path") else []
        candidates += S.get_artwork_file_candidates(release_id)
        path = next((p for p in candidates if p.is_file()), None)
    else:
        source_tracks = release.get("tracks") or [{}]
        if not 1 <= number <= len(source_tracks):
            raise HTTPException(404, "Track not found")
        track = {**source_tracks[number - 1], "track_number": number}
        path = S.resolve_track_audio_path(release_id, track)
        if not path and number == 1:
            path = S.resolve_release_audio_path(release)
    if not path or not Path(path).is_file():
        raise HTTPException(409, "The original media file is unavailable. Contact TRB support.")
    return FileResponse(path)
