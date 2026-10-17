"""Standalone copy of TRB's bio-link editor API; data stays in ffm collections."""
import hashlib
import re
import uuid
from datetime import datetime, timedelta, timezone
from typing import Optional, List, Dict
from urllib.parse import urlparse
from types import SimpleNamespace
from fastapi import APIRouter, HTTPException, Request, UploadFile, File
from pydantic import BaseModel, EmailStr, Field
from . import ffm_site as F
api_router=APIRouter(prefix='/api/ffm')
BIO_LINK_DESIGN_DEFAULTS={'hide_branding':False,'theme':'midnight','font':'modern','button_style':'rounded','background_image_url':None,'signup_enabled':True,'signup_title':'Stay in the loop','signup_description':'New music and updates, straight from me.'}
class BioLinkBlockInput(BaseModel):
    id: Optional[str] = None
    type: str = Field(default="custom", pattern="^(custom|release|heading)$")
    title: Optional[str] = Field(default=None, max_length=120)
    url: Optional[str] = Field(default=None, max_length=2000)
    release_id: Optional[str] = Field(default=None, max_length=120)
    active: bool = True
    featured: bool = False
    subtitle: Optional[str] = Field(default=None, max_length=160)
    artwork_url: Optional[str] = Field(default=None, max_length=2000)
    cta_label: Optional[str] = Field(default=None, max_length=40)
    destination: str = Field(default="smartlink", pattern="^(smartlink|presave)$")

class BioLinksProfileUpdate(BaseModel):
    hide_branding: Optional[bool] = None
    slug: Optional[str] = Field(default=None, max_length=80)
    artist_name: Optional[str] = Field(default=None, max_length=120)
    bio: Optional[str] = Field(default=None, max_length=600)
    image_url: Optional[str] = Field(default=None, max_length=2000)
    accent_color: Optional[str] = Field(default=None, pattern=r"^#[0-9A-Fa-f]{6}$")
    social_links: Optional[Dict[str, str]] = None
    links: Optional[List[BioLinkBlockInput]] = Field(default=None, max_length=50)
    active: Optional[bool] = None
    theme: Optional[str] = Field(default=None, pattern="^(midnight|paper|aurora|sunset)$")
    font: Optional[str] = Field(default=None, pattern="^(modern|editorial|bold)$")
    button_style: Optional[str] = Field(default=None, pattern="^(rounded|pill|square)$")
    background_image_url: Optional[str] = Field(default=None, max_length=2000)
    signup_enabled: Optional[bool] = None
    signup_title: Optional[str] = Field(default=None, max_length=80)
    signup_description: Optional[str] = Field(default=None, max_length=200)

class BioLinkSignupRequest(BaseModel):
    email: EmailStr

class BioLinkTrackRequest(BaseModel):
    link_id: Optional[str] = Field(default=None, max_length=120)
    referrer: Optional[str] = Field(default=None, max_length=253)

def normalize_bio_link_slug(value: Optional[str], artist_name: str = "") -> str:
    slug = slugify_text(value or artist_name or "")
    return slug or f"artist-{uuid.uuid4().hex[:8]}"

def normalize_bio_social_links(value: Optional[dict]) -> dict:
    allowed = {"website", "spotify", "apple_music", "instagram", "tiktok", "youtube", "soundcloud"}
    normalized = {}
    for key, raw_url in (value or {}).items():
        key_name = str(key or "").strip().lower()
        url = str(raw_url or "").strip()
        if key_name not in allowed or not url:
            continue
        if not is_supported_external_url(url):
            raise HTTPException(status_code=400, detail=f"{key_name.replace('_', ' ').title()} must be a valid HTTPS link")
        if not url.startswith("https://"):
            raise HTTPException(status_code=400, detail="Bio Link URLs must use HTTPS")
        normalized[key_name] = url
    return normalized

def validate_bio_image_url(value: Optional[str]) -> Optional[str]:
    url = str(value or "").strip()
    if url and not (url.startswith("/uploads/bio-links/") or (is_supported_external_url(url) and url.startswith("https://"))):
        raise HTTPException(status_code=400, detail="Bio Link images must use a secure image URL")
    return url or None

async def serialize_bio_link_profile(profile: dict, *, public: bool = False) -> dict:
    serialized = dict(profile)
    serialized.pop("_id", None)
    serialized.pop("owner_key", None)
    serialized.pop("owner_user_id", None)
    serialized["slug"] = normalize_bio_link_slug(serialized.get("slug"), serialized.get("artist_name") or "")
    serialized["public_url"] = f"{FRONTEND_URL}/@{serialized['slug']}"
    serialized["active"] = bool(serialized.get("active", False))
    serialized["social_links"] = serialized.get("social_links") or {}
    for key, default in BIO_LINK_DESIGN_DEFAULTS.items():
        if serialized.get(key) is None:
            serialized[key] = default
    resolved_links = []
    for position, raw_link in enumerate(serialized.get("links") or []):
        link = dict(raw_link)
        link["id"] = str(link.get("id") or uuid.uuid4())
        link["active"] = bool(link.get("active", True))
        link["position"] = position
        if link.get("type") == "release":
            release = await db.releases.find_one({"id": link.get("release_id")}, {"_id": 0})
            if not release:
                continue
            link.update({
                "title_override": bool(link.get("title")),
                "title": link.get("title") or release.get("title") or "Untitled release",
                "url": build_release_urls(release)["pre_save_url" if link.get("destination") == "presave" else "smart_link_url"],
                "artwork_url": get_release_public_artwork_url(release),
                "release_date": release.get("release_date"),
            })
        resolved_links.append(link)
    serialized["links"] = [link for link in resolved_links if not public or link.get("active")]
    if public:
        for key in ("created_at", "updated_at"):
            serialized.pop(key, None)
    return serialized

async def load_bio_link_profile_for_user(user: dict) -> dict:
    owner_key = str(user.get("_id") or "")
    profile = await db.bio_links.find_one({"owner_key": owner_key}, {"_id": 0})
    if profile:
        return await serialize_bio_link_profile(profile)
    artist_name = (user.get("artist_name") or user.get("name") or "Artist").strip()
    return await serialize_bio_link_profile({
        "id": str(uuid.uuid4()), "owner_key": owner_key, "slug": normalize_bio_link_slug(None, artist_name),
        "artist_name": artist_name, "bio": "", "image_url": None, "accent_color": "#16a34a",
        "social_links": {}, "links": [], "active": False,
    })

@api_router.get("/bio-links/me")
async def get_my_bio_links(request: Request):
    user = await get_current_user(request)
    require_bio_links_access(user)
    return await load_bio_link_profile_for_user(user)

@api_router.put("/bio-links/me")
async def save_my_bio_links(payload: BioLinksProfileUpdate, request: Request):
    user = await get_current_user(request)
    require_not_manual_review(user, "edit Bio Links")
    require_bio_links_access(user)
    owner_key = str(user.get("_id") or "")
    existing = await db.bio_links.find_one({"owner_key": owner_key}, {"_id": 0})
    changes = payload.model_dump(exclude_unset=True)
    if changes.get("hide_branding") and F.plan_id(user) == "free":
        raise HTTPException(403, "A paid TRB Links plan is required to hide branding.")
    artist_name = str(changes.get("artist_name") or (existing or {}).get("artist_name") or user.get("artist_name") or user.get("name") or "Artist").strip()
    slug = normalize_bio_link_slug(changes.get("slug") or (existing or {}).get("slug"), artist_name)
    conflict = await db.bio_links.find_one({"slug": slug, "owner_key": {"$ne": owner_key}}, {"_id": 1})
    if conflict:
        raise HTTPException(status_code=409, detail="That Bio Link URL is already in use")
    await ensure_bio_link_slug_is_separate(slug)
    links = changes.get("links", (existing or {}).get("links", []))
    normalized_links = []
    seen_link_ids = set()
    for index, link_data in enumerate(links or []):
        link = link_data if isinstance(link_data, dict) else link_data.model_dump()
        kind = (link.get("type") or "custom").strip().lower()
        link_id = str(link.get("id") or uuid.uuid4())
        if link_id in seen_link_ids:
            raise HTTPException(status_code=400, detail="Each Bio Link block must have a unique ID")
        seen_link_ids.add(link_id)
        presentation = {
            "featured": bool(link.get("featured", False)),
            "subtitle": str(link.get("subtitle") or "").strip(),
            "cta_label": str(link.get("cta_label") or "").strip(),
            "destination": link.get("destination") or "smartlink",
        }
        if kind == "heading":
            title = str(link.get("title") or "").strip()
            if not title:
                raise HTTPException(status_code=400, detail="Section headings need a title")
            normalized_links.append({"id": link_id, "type": "heading", "title": title, "active": bool(link.get("active", True)), "position": index})
            continue
        if kind == "release":
            release_id = str(link.get("release_id") or "").strip()
            release = await db.releases.find_one({"id": release_id}, {"_id": 0})
            if not release or not can_access_release(user, release):
                raise HTTPException(status_code=400, detail="Choose one of your TRB releases")
            normalized_links.append({"id": link_id, "type": "release", "release_id": release_id, "title": str(link.get("title") or "").strip() or None, "active": bool(link.get("active", True)), "position": index, **presentation})
            continue
        title = str(link.get("title") or "").strip()
        url = str(link.get("url") or "").strip()
        if not title or not is_supported_external_url(url) or not url.startswith("https://"):
            raise HTTPException(status_code=400, detail="Custom Bio Links need a title and a valid HTTPS URL")
        normalized_links.append({"id": link_id, "type": "custom", "title": title, "url": url, "active": bool(link.get("active", True)), "position": index, "artwork_url": validate_bio_image_url(link.get("artwork_url")), **presentation})
    social_links = normalize_bio_social_links(changes.get("social_links", (existing or {}).get("social_links", {})))
    image_url = validate_bio_image_url(changes.get("image_url", (existing or {}).get("image_url")))
    design = {key: changes.get(key) if changes.get(key) is not None else (existing or {}).get(key, default) for key, default in BIO_LINK_DESIGN_DEFAULTS.items()}
    design["background_image_url"] = validate_bio_image_url(design.get("background_image_url"))
    now = datetime.now(timezone.utc).isoformat()
    profile = {
        **(existing or {}), "id": (existing or {}).get("id") or str(uuid.uuid4()), "owner_key": owner_key,
        "owner_user_id": owner_key, "slug": slug, "artist_name": artist_name,
        "bio": str(changes.get("bio", (existing or {}).get("bio", ""))).strip(),
        "image_url": image_url,
        "accent_color": changes.get("accent_color", (existing or {}).get("accent_color", "#16a34a")),
        "social_links": social_links, "links": normalized_links, **design,
        "active": bool(changes.get("active", (existing or {}).get("active", False))),
        "created_at": (existing or {}).get("created_at") or now, "updated_at": now,
    }
    if profile["active"]:
        F.require_publish(user)
    await db.bio_links.update_one({"owner_key": owner_key}, {"$set": profile}, upsert=True)
    return await serialize_bio_link_profile(profile)

@api_router.post("/bio-links/me/upload-image")
async def upload_bio_link_image(request: Request, file: UploadFile = File(...)):
    user = await get_current_user(request)
    require_not_manual_review(user, "upload Bio Link images")
    require_bio_links_access(user)
    return await upload_image_file(file, upload_dir=BIO_LINK_UPLOAD_DIR, url_prefix="/uploads/bio-links/ffm", label="Bio Link image")

@api_router.get("/bio-links/me/analytics")
async def get_my_bio_link_analytics(request: Request):
    user = await get_current_user(request)
    require_bio_links_access(user)
    profile = await load_bio_link_profile_for_user(user)
    query = {"bio_link_id": profile.get("id")}
    days=F.PLANS[F.plan_id(user)]["history_days"]
    if days > 0: query["created_at"]={"$gte":(F.now()-timedelta(days=days)).isoformat()}
    events = await db.bio_link_events.find(query, {"_id": 0}).to_list(10000)
    email_signups = await db.bio_link_signups.count_documents({"bio_link_id": profile.get("id")})
    clicks, visits, by_link, referrers = 0, 0, {}, {}
    seen_visits = set()
    for event in events:
        if event.get("event") == "click":
            clicks += 1
            link_id = event.get("link_id") or "unknown"
            by_link[link_id] = by_link.get(link_id, 0) + 1
        else:
            seen_visits.add(event.get("visitor_key") or event.get("id"))
        referrer = event.get("referrer") or "Direct"
        referrers[referrer] = referrers.get(referrer, 0) + 1
    visits = len(seen_visits)
    return {"visits": visits, "clicks": clicks, "email_signups": email_signups, "top_links": by_link, "referrers": referrers}

@api_router.get("/public/bio-links/{slug}")
async def get_public_bio_link(slug: str):
    profile = await db.bio_links.find_one({"slug": normalize_bio_link_slug(slug)}, {"_id": 0})
    if not profile or not profile.get("active"):
        raise HTTPException(status_code=404, detail="Bio Link not found")
    owner = await load_bio_link_owner(profile)
    if not owner:
        raise HTTPException(status_code=404, detail="Bio Link not found")
    subscription = await get_active_paid_subscription_best_effort(owner)
    owner["active_paid_plan"] = subscription.get("plan") if subscription else None
    owner["has_paid_subscription"] = bool(subscription)
    if not has_bio_links_access(owner):
        raise HTTPException(status_code=404, detail="Bio Link not found")
    profile["hide_branding"] = bool(profile.get("hide_branding") and F.plan_id(owner) != "free")
    return await serialize_bio_link_profile(profile, public=True)

@api_router.post("/public/bio-links/{slug}/events")
async def track_public_bio_link_event(slug: str, payload: BioLinkTrackRequest, request: Request):
    profile = await get_public_bio_link(slug)
    if payload.link_id and payload.link_id not in {str(link.get("id")) for link in profile.get("links", []) if link.get("type") != "heading"}:
        raise HTTPException(status_code=404, detail="Bio Link item not found")
    # The API request's Referer is the artist page itself. New clients send only
    # the incoming referring hostname, keeping paths and query strings private.
    referring_domain = payload.referrer
    if referring_domain is None:
        referring_domain = urlparse(request.headers.get("referer") or "").hostname
    referring_domain = str(referring_domain or "").lower().strip()
    if not re.fullmatch(r"[a-z0-9][a-z0-9.-]{0,252}", referring_domain):
        referring_domain = "Direct"
    visitor_seed = f"{request.client.host if request.client else ''}:{request.headers.get('user-agent', '')[:120]}:{datetime.now(timezone.utc).strftime('%Y-%m-%d')}"
    await db.bio_link_events.insert_one({"id": str(uuid.uuid4()), "bio_link_id": profile.get("id"), "event": "click" if payload.link_id else "visit", "link_id": payload.link_id, "visitor_key": hashlib.sha256(visitor_seed.encode()).hexdigest(), "referrer": referring_domain, "created_at": datetime.now(timezone.utc).isoformat()})
    return {"ok": True}

@api_router.post("/public/bio-links/{slug}/signups")
async def signup_to_bio_link(slug: str, payload: BioLinkSignupRequest, request: Request):
    profile = await get_public_bio_link(slug)
    if not profile.get('signup_enabled',True): raise HTTPException(400,'Email signup is disabled.')
    await F.throttle(request,'fan-signup',5,3600)
    await F.send_fan_confirmation(profile,str(payload.email).lower())
    return {'ok':True,'message':'Check your email to confirm your signup.'}

async def ensure_bio_link_slug_is_separate(slug):
    if slug in F.RESERVED: raise HTTPException(400,'That URL is reserved.')

async def load_bio_link_owner(profile):
    from .ffm_business import resolve_owner
    return await resolve_owner(profile.get('owner_key') or profile.get('owner_user_id'))

async def get_active_paid_subscription_best_effort(user): return {'plan':F.plan_id(user)}
def has_bio_links_access(user): return bool(user.get('status')=='active' and user.get('email_verified'))
def can_access_release(user,release): return release.get('owner_key')==str(user.get('_id'))
def build_release_urls(release): return {'pre_save_url':F.ORIGIN+'/p/'+release['slug'],'smart_link_url':F.ORIGIN+'/p/'+release['slug']}

def configure(server):
    global db,FRONTEND_URL,BIO_LINK_UPLOAD_DIR,get_current_user,slugify_text,is_supported_external_url,upload_image_file,get_release_public_artwork_url,require_bio_links_access,require_not_manual_review
    db=SimpleNamespace(bio_links=server.db.ffm_bio_links,bio_link_events=server.db.ffm_bio_link_events,bio_link_signups=server.db.ffm_bio_link_signups,releases=server.db.ffm_presave_campaigns)
    FRONTEND_URL=F.ORIGIN
    BIO_LINK_UPLOAD_DIR=server.BIO_LINK_UPLOAD_DIR/'ffm'
    BIO_LINK_UPLOAD_DIR.mkdir(parents=True,exist_ok=True)
    get_current_user=F.workspace_user
    slugify_text=server.slugify_text
    is_supported_external_url=server.is_supported_external_url
    upload_image_file=server.upload_image_file
    get_release_public_artwork_url=lambda release:release.get('artwork_url')
    require_bio_links_access=lambda user:None
    require_not_manual_review=lambda *args:None

