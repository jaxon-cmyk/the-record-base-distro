import os
import uuid
import logging
import mimetypes
import secrets
from datetime import datetime, timezone, timedelta
from pathlib import Path
from typing import Optional, List, Literal, Annotated

import bcrypt
import jwt
import requests
import asyncio
import resend
from email.message import EmailMessage
from fastapi import APIRouter, HTTPException, Depends, Request, Response, UploadFile, File, Form, Query, Header, WebSocket, WebSocketDisconnect
from fastapi.responses import Response as FastResponse
from pydantic import BaseModel, Field, EmailStr, ConfigDict


class NamespacedMongoDb:
    def __init__(self, base_db, prefix: str):
        self._base_db = base_db
        self._prefix = prefix

    def __getattr__(self, name: str):
        return self._base_db[f"{self._prefix}{name}"]


base_db = None
db = None
b2b_periodic_sync_task = None

B2B_ACCESS_COOKIE = "b2b_access_token"
B2B_REFRESH_COOKIE = "b2b_refresh_token"


def attach_db(mongo_db):
    global base_db, db
    base_db = mongo_db
    db = NamespacedMongoDb(mongo_db, "b2b_")

JWT_SECRET = os.environ["JWT_SECRET"]
JWT_ALGORITHM = "HS256"
APP_NAME = os.environ.get("APP_NAME", "recordbase-b2b")
UPLOADS_ROOT = Path(os.environ.get("UPLOADS_DIR", "uploads")).resolve()
B2B_UPLOAD_ROOT = UPLOADS_ROOT / "b2b"
TRB_API_BASE = os.environ.get("TRB_API_BASE", "")
TRB_API_KEY = os.environ.get("TRB_API_KEY", "")
B2B_ENABLE_PERIODIC_TRB_SYNC = os.environ.get("B2B_ENABLE_PERIODIC_TRB_SYNC", "").lower() in {"1", "true", "yes", "on"}
B2B_FRONTEND_URL = os.environ.get("B2B_FRONTEND_URL", "https://b2b.therecordbase.com").rstrip("/")
B2B_DEMO_SEED_ENABLED = os.environ.get("B2B_DEMO_SEED_ENABLED", "").lower() in {"1", "true", "yes", "on"}

ROLES = {"super_admin", "admin", "tenant_super_admin", "tenant_admin", "artist"}
ACTIVE_STATUS = "active"
MANAGED_STATUSES = {"active", "inactive", "suspended", "cancelled", "deleted"}

resend.api_key = os.environ.get("RESEND_API_KEY")
B2B_SENDER_EMAIL = os.environ.get("SENDER_EMAIL", "noreply@therecordbase.com")

RELEASE_STATES = {
    "draft", "submitted", "in_review", "label_approved",
    "pending_platform_review", "rejected", "delivering", "live", "takedown",
}

# ───── App ─────
api = APIRouter(prefix="/api/b2b")
b2b_router = api
logging.basicConfig(level=logging.INFO, format="%(asctime)s - %(name)s - %(levelname)s - %(message)s")
log = logging.getLogger("recordbase")


# ───── Helpers ─────
def hash_password(pw: str) -> str:
    return bcrypt.hashpw(pw.encode(), bcrypt.gensalt()).decode()


def verify_password(pw: str, hashed: str) -> bool:
    try:
        return bcrypt.checkpw(pw.encode(), hashed.encode())
    except Exception:
        return False


def create_access_token(user_id: str, role: str, tenant_id: Optional[str]) -> str:
    payload = {
        "sub": user_id, "role": role, "tenant_id": tenant_id,
        "type": "access", "exp": datetime.now(timezone.utc) + timedelta(hours=12),
    }
    return jwt.encode(payload, JWT_SECRET, algorithm=JWT_ALGORITHM)


def create_refresh_token(user_id: str) -> str:
    payload = {"sub": user_id, "type": "refresh", "exp": datetime.now(timezone.utc) + timedelta(days=7)}
    return jwt.encode(payload, JWT_SECRET, algorithm=JWT_ALGORITHM)


def set_auth_cookies(response: Response, access: str, refresh: str):
    response.set_cookie(B2B_ACCESS_COOKIE, access, httponly=True, secure=True, samesite="none", max_age=43200, path="/")
    response.set_cookie(B2B_REFRESH_COOKIE, refresh, httponly=True, secure=True, samesite="none", max_age=604800, path="/")


def delete_auth_cookies(response: Response):
    response.delete_cookie(B2B_ACCESS_COOKIE, path="/", secure=True, samesite="none")
    response.delete_cookie(B2B_REFRESH_COOKIE, path="/", secure=True, samesite="none")


def clear_user(u: dict) -> dict:
    u = dict(u)
    u.pop("password_hash", None)
    u.pop("_id", None)
    return u


def normalize_chat_user(u: dict, source: str) -> dict:
    user = dict(u or {})
    if user.get("id") is None and user.get("_id") is not None:
        user["id"] = str(user["_id"])
    if user.get("id") is not None:
        user["id"] = str(user["id"])
    if user.get("tenant_id") is not None:
        user["tenant_id"] = str(user["tenant_id"])
    user["source"] = source
    user.pop("password_hash", None)
    user.pop("_id", None)
    return user


def is_active_status(status: Optional[str]) -> bool:
    return status in (None, "", ACTIVE_STATUS)


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def parse_iso_datetime(value: Optional[str]) -> Optional[datetime]:
    if not value:
        return None
    try:
        parsed = datetime.fromisoformat(value)
    except ValueError:
        return None
    if parsed.tzinfo is None:
        return parsed.replace(tzinfo=timezone.utc)
    return parsed.astimezone(timezone.utc)


def wrap_b2b_invite_html(title: str, body: str, button_label: str, button_url: str) -> str:
    return f"""
    <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;background:#0a0a0a;padding:32px;">
        <div style="max-width:640px;margin:0 auto;background:#111111;border:1px solid #222222;border-radius:16px;padding:32px;">
            <p style="margin:0 0 10px 0;font-size:12px;letter-spacing:.2em;text-transform:uppercase;color:#6b7280;">The Record Base</p>
            <h1 style="color:#ffffff;margin:0 0 16px 0;font-size:28px;line-height:1.2;">{title}</h1>
            <p style="color:#d1d5db;font-size:15px;line-height:1.7;margin:0 0 24px 0;">{body}</p>
            <p style="text-align:center;margin:0;">
                <a href="{button_url}" style="display:inline-block;background:#0070f3;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:8px;font-weight:600;">
                    {button_label}
                </a>
            </p>
        </div>
    </div>
    """


async def send_b2b_resend_email(*, to_email: str, subject: str, html: str) -> Optional[dict]:
    recipient = (to_email or '').strip().lower()
    if not recipient:
        return None
    if not resend.api_key:
        log.warning('Resend not configured; skipping invite email to %s', recipient)
        return None
    try:
        result = await asyncio.to_thread(
            resend.Emails.send,
            {
                'from': B2B_SENDER_EMAIL,
                'to': [recipient],
                'subject': subject,
                'html': html,
            },
        )
        log.info('B2B invite email sent to %s via Resend: %s', recipient, result)
        return result
    except Exception as exc:
        log.error('Failed to send B2B invite email to %s: %s', recipient, exc)
        return None


async def get_current_user(request: Request) -> dict:

    token = request.cookies.get(B2B_ACCESS_COOKIE)
    if not token:
        auth = request.headers.get("Authorization", "")
        if auth.startswith("Bearer "):
            token = auth[7:]
    if not token:
        raise HTTPException(401, "Not authenticated")
    try:
        payload = jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALGORITHM])
        if payload.get("type") != "access":
            raise HTTPException(401, "Invalid token type")
        user = await db.users.find_one({"id": payload["sub"]})
        if not user:
            raise HTTPException(401, "User not found")
        if not is_active_status(user.get("status")):
            raise HTTPException(403, "Account disabled")
        if user.get("tenant_id"):
            tenant = await db.tenants.find_one({"id": user["tenant_id"]}, {"_id": 0, "status": 1})
            if tenant and not is_active_status(tenant.get("status")):
                raise HTTPException(403, "Tenant inactive")
        return clear_user(user)
    except jwt.ExpiredSignatureError:
        raise HTTPException(401, "Token expired")
    except jwt.InvalidTokenError:
        raise HTTPException(401, "Invalid token")


async def get_optional_current_user(request: Request) -> Optional[dict]:
    try:
        return await get_current_user(request)
    except HTTPException as exc:
        if exc.status_code == 401:
            return None
        raise


def require_roles(*roles):
    async def dep(user=Depends(get_current_user)):
        if user["role"] not in roles:
            raise HTTPException(403, "Forbidden")
        return user
    return dep


# ───── Object Storage ─────
storage_key: Optional[str] = None


def _resolve_storage_path(path: str) -> Path:
    raw_path = str(path or "").strip()
    if not raw_path:
        raise HTTPException(400, "Storage path is required")
    resolved = Path(raw_path).resolve()
    root = UPLOADS_ROOT.resolve()
    if resolved != root and root not in resolved.parents:
        raise HTTPException(400, "Invalid storage path")
    return resolved


def init_storage():
    global storage_key
    if storage_key:
        return storage_key
    B2B_UPLOAD_ROOT.mkdir(parents=True, exist_ok=True)
    storage_key = str(B2B_UPLOAD_ROOT)
    log.info("Local B2B storage initialized at %s", B2B_UPLOAD_ROOT)
    return storage_key


def put_object(path: str, data: bytes, content_type: str) -> dict:
    init_storage()
    target = _resolve_storage_path(path)
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_bytes(data)
    return {"path": path, "size": len(data), "content_type": content_type}


def get_object(path: str):
    init_storage()
    source = _resolve_storage_path(path)
    if not source.exists() or not source.is_file():
        raise HTTPException(404, "Object not found")
    media_type, _ = mimetypes.guess_type(source.name)
    return source.read_bytes(), media_type or "application/octet-stream"


# ───── Models ─────
class UserOut(BaseModel):
    model_config = ConfigDict(extra="ignore")
    id: str
    email: str
    name: str
    role: str
    tenant_id: Optional[str] = None
    created_at: str


class LoginReq(BaseModel):
    email: EmailStr
    password: str


class RegisterReq(BaseModel):
    email: EmailStr
    password: str
    name: str
    invite_token: Optional[str] = None  # artist invite under a tenant


class TenantBranding(BaseModel):
    accent_color: str = "#3B82F6"
    logo_url: Optional[str] = None
    primary_domain: Optional[str] = None


class TenantCreateReq(BaseModel):
    name: str
    slug: str
    plan: str = "label_pro"
    owner_email: EmailStr
    owner_name: str
    owner_password: Optional[str] = None  # if provided, create immediately
    branding: Optional[TenantBranding] = None


class TenantUpdateReq(BaseModel):
    name: Optional[str] = None
    plan: Optional[str] = None
    status: Optional[str] = None
    branding: Optional[TenantBranding] = None


class StatusUpdateReq(BaseModel):
    status: Literal["active", "inactive", "suspended", "cancelled", "deleted"]


class OnboardingInviteCreateReq(BaseModel):
    label_name: str
    contact_email: EmailStr
    plan: str = "label_pro"
    notes: Optional[str] = None


class OnboardingAcceptReq(BaseModel):
    tenant_name: str
    tenant_slug: str
    owner_email: EmailStr
    owner_name: str
    owner_password: str
    accent_color: Optional[str] = "#3B82F6"
    logo_url: Optional[str] = None
    primary_domain: Optional[str] = None


class ArtistInviteReq(BaseModel):
    artist_email: EmailStr
    artist_name: str
    stage_name: Optional[str] = None


class ReleaseCreateReq(BaseModel):
    title: str
    primary_artist: str
    release_type: Literal["single", "ep", "album"] = "single"
    genre: str = "Pop"
    release_date: Optional[str] = None
    upc: Optional[str] = None
    explicit: bool = False
    language: str = "en"
    territories: List[str] = Field(default_factory=lambda: ["worldwide"])
    dsps: List[str] = Field(default_factory=lambda: ["spotify", "apple_music", "youtube_music", "amazon_music", "deezer", "tidal"])
    cover_art_file_id: Optional[str] = None
    cover_art_size: Optional[int] = None
    tracks: List[dict] = Field(default_factory=list)
    notes: Optional[str] = None
    rights_certified: bool = False
    ai_disclosure_certified: bool = False
    contains_ai: bool = False
    ai_notes: Optional[str] = None


class ReleaseActionReq(BaseModel):
    note: Optional[str] = None


# ───── Auth Endpoints ─────
@api.post("/auth/login")
async def login(body: LoginReq, response: Response):
    email = body.email.lower().strip()
    user = await db.users.find_one({"email": email})
    if not user or not verify_password(body.password, user["password_hash"]):
        raise HTTPException(401, "Invalid email or password")
    if not is_active_status(user.get("status")):
        raise HTTPException(403, "Account disabled")
    access = create_access_token(user["id"], user["role"], user.get("tenant_id"))
    refresh = create_refresh_token(user["id"])
    set_auth_cookies(response, access, refresh)
    return {"user": clear_user(user), "access_token": access}


@api.post("/auth/logout")
async def logout(response: Response, _user=Depends(get_current_user)):
    delete_auth_cookies(response)
    return {"ok": True}


@api.get("/auth/me")
async def me(user=Depends(get_optional_current_user)):
    if not user:
        return {"user": None, "tenant": None}
    tenant = None
    if user.get("tenant_id"):
        t = await db.tenants.find_one({"id": user["tenant_id"]}, {"_id": 0})
        tenant = t
    return {"user": user, "tenant": tenant}


@api.post("/auth/refresh")
async def refresh(request: Request, response: Response):
    token = request.cookies.get(B2B_REFRESH_COOKIE)
    if not token:
        raise HTTPException(401, "No refresh token")
    try:
        payload = jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALGORITHM])
        if payload.get("type") != "refresh":
            raise HTTPException(401, "Invalid token type")
        user = await db.users.find_one({"id": payload["sub"]})
        if not user:
            raise HTTPException(401, "User not found")
        access = create_access_token(user["id"], user["role"], user.get("tenant_id"))
        new_refresh = create_refresh_token(user["id"])
        set_auth_cookies(response, access, new_refresh)
        return {"ok": True}
    except jwt.PyJWTError:
        raise HTTPException(401, "Invalid token")


@api.post("/auth/ws-token")
async def ws_token(user=Depends(get_current_user)):
    """Mint a short-lived JWT for WebSocket query-param auth.
    The browser can't read the HttpOnly cookie to pass to WebSocket() — so we mint
    a 10-minute token specifically scoped to the same user identity."""
    payload = {
        "sub": user["id"],
        "role": user["role"],
        "tenant_id": user.get("tenant_id"),
        "type": "ws",
        "exp": datetime.now(timezone.utc) + timedelta(minutes=10),
    }
    token = jwt.encode(payload, JWT_SECRET, algorithm=JWT_ALGORITHM)
    return {"token": token}


@api.post("/auth/register")
async def register(body: RegisterReq, response: Response):
    """Artist self-signup via tenant artist-invite token."""
    if not body.invite_token:
        raise HTTPException(400, "Artist invite token required")
    invite = await db.artist_invites.find_one({"token": body.invite_token, "consumed": False})
    if not invite:
        raise HTTPException(404, "Invalid or used invite")
    email = body.email.lower().strip()
    if await db.users.find_one({"email": email}):
        raise HTTPException(409, "Email already registered")
    uid = str(uuid.uuid4())
    user = {
        "id": uid, "email": email, "name": body.name,
        "password_hash": hash_password(body.password),
        "role": "artist", "tenant_id": invite["tenant_id"],
        "status": "active", "created_at": now_iso(),
    }
    await db.users.insert_one(user)
    # link to artist record
    artist_id = str(uuid.uuid4())
    await db.artists.insert_one({
        "id": artist_id, "tenant_id": invite["tenant_id"],
        "user_id": uid, "name": invite.get("stage_name") or body.name,
        "legal_name": body.name, "email": email,
        "created_at": now_iso(),
    })
    await db.artist_invites.update_one({"token": body.invite_token}, {"$set": {"consumed": True, "consumed_at": now_iso(), "user_id": uid}})
    access = create_access_token(uid, "artist", invite["tenant_id"])
    refresh = create_refresh_token(uid)
    set_auth_cookies(response, access, refresh)
    return {"user": clear_user(user)}


# ───── Plans (public) ─────
@api.get("/plans")
async def list_plans():
    return {
        "plans": [
            {
                "id": "starter",
                "name": "Starter",
                "price": 50, "currency": "USD", "interval": "month",
                "tagline": "For small labels getting started.",
                "max_artists": None,
                "max_releases_per_year": 100,
                "max_admins": 1,
                "features": [
                    "Unlimited artists", "100 releases / year", "1 admin seat",
                    "Standard DSP delivery (220+ stores)",
                    "Royalty splits", "Basic analytics",
                ],
            },
            {
                "id": "standard",
                "name": "Standard",
                "price": 100, "currency": "USD", "interval": "month",
                "tagline": "For growing labels with active rosters.",
                "max_artists": None,
                "max_releases_per_year": 1000,
                "max_admins": 5,
                "features": [
                    "Unlimited artists", "1,000 releases / year", "5 admin seats",
                    "Priority DSP delivery", "Advanced analytics",
                    "Custom subdomain", "Tenant branding",
                ],
            },
            {
                "id": "pro",
                "name": "Pro",
                "price": 200, "currency": "USD", "interval": "month",
                "popular": True,
                "tagline": "Unlimited everything for serious labels.",
                "max_artists": None,
                "max_releases_per_year": None,
                "max_admins": None,
                "features": [
                    "Unlimited artists", "Unlimited releases", "Unlimited admin seats",
                    "Priority delivery + takedowns", "Full white-label branding",
                    "REST API + webhooks", "Advanced royalty splits",
                ],
            },
            {
                "id": "enterprise",
                "name": "Enterprise",
                "price": None, "currency": "USD", "interval": "month",
                "tagline": "Bespoke infrastructure for distributors & majors.",
                "max_artists": None,
                "max_releases_per_year": None,
                "max_admins": None,
                "features": [
                    "Everything in Pro",
                    "Dedicated account manager",
                    "24/7 SLA & priority support",
                    "Custom DDEX ingestion",
                    "White-glove onboarding",
                    "Custom contracts & invoicing",
                ],
            },
        ]
    }


# ───── Sales Leads (public contact form → super admin) ─────
class ContactSalesReq(BaseModel):
    name: str
    email: EmailStr
    company: str
    plan: Optional[str] = None
    monthly_releases: Optional[str] = None
    roster_size: Optional[str] = None
    message: Optional[str] = None


@api.post("/contact/sales")
async def contact_sales(body: ContactSalesReq):
    lead = {
        "id": str(uuid.uuid4()),
        "name": body.name, "email": body.email.lower(), "company": body.company,
        "plan": body.plan, "monthly_releases": body.monthly_releases,
        "roster_size": body.roster_size, "message": body.message,
        "status": "new", "created_at": now_iso(),
    }
    await db.contact_leads.insert_one(lead)
    log.info(f"New sales lead: {body.company} ({body.email}) — plan {body.plan}")
    return {"ok": True}


@api.get("/admin/leads")
async def list_leads(_=Depends(require_roles("super_admin", "admin"))):
    docs = await db.contact_leads.find({}, {"_id": 0}).sort("created_at", -1).to_list(500)
    return {"leads": docs}


class LeadStatusReq(BaseModel):
    status: Literal["new", "contacted", "won", "lost"]


@api.patch("/admin/leads/{lid}")
async def update_lead(lid: str, body: LeadStatusReq, _=Depends(require_roles("super_admin", "admin"))):
    await db.contact_leads.update_one({"id": lid}, {"$set": {"status": body.status, "updated_at": now_iso()}})
    return {"ok": True}


# ───── Super Admin: Staff (admin role) ─────
class StaffCreateReq(BaseModel):
    email: EmailStr
    name: str
    password: str
    role: Literal["admin", "super_admin"] = "admin"


@api.get("/admin/staff")
async def list_staff(_=Depends(require_roles("super_admin", "admin"))):
    users = await db.users.find(
        {"role": {"$in": ["super_admin", "admin"]}},
        {"_id": 0, "password_hash": 0},
    ).to_list(500)
    return {"staff": users}


@api.post("/admin/staff")
async def create_staff(body: StaffCreateReq, _=Depends(require_roles("super_admin"))):
    if await db.users.find_one({"email": body.email.lower()}):
        raise HTTPException(409, "Email already in use")
    uid = str(uuid.uuid4())
    user = {
        "id": uid, "email": body.email.lower(), "name": body.name,
        "role": body.role, "tenant_id": None,
        "password_hash": hash_password(body.password),
        "status": "active", "created_at": now_iso(),
    }
    await db.users.insert_one(user)
    # auto-add to staff chat channel
    staff_ch = await db.chat_channels.find_one({"slug": "staff"})
    if staff_ch:
        await _join_channel(staff_ch["id"], uid, "admin" if body.role == "admin" else "owner")
    return {"user": clear_user(user)}


@api.patch("/admin/staff/{uid}/status")
async def update_staff_status(uid: str, body: StatusUpdateReq, _=Depends(require_roles("super_admin"))):
    u = await db.users.find_one({"id": uid})
    if not u or u["role"] not in ("admin", "super_admin"):
        raise HTTPException(404)
    if u["role"] == "super_admin" and body.status == "deleted":
        active_super_admins = await db.users.count_documents({"role": "super_admin", "status": {"$in": ["active", None]}})
        if active_super_admins <= 1:
            raise HTTPException(400, "Cannot delete the last super admin")
    await db.users.update_one({"id": uid}, {"$set": {"status": body.status}})
    return {"ok": True}


@api.delete("/admin/staff/{uid}")
async def delete_staff(uid: str, _=Depends(require_roles("super_admin"))):
    u = await db.users.find_one({"id": uid})
    if not u or u["role"] not in ("admin", "super_admin"):
        raise HTTPException(404)
    if u["role"] == "super_admin":
        count = await db.users.count_documents({"role": "super_admin", "status": {"$in": ["active", None]}})
        if count <= 1:
            raise HTTPException(400, "Cannot delete the last super admin")
    await db.users.update_one({"id": uid}, {"$set": {"status": "deleted"}})
    return {"ok": True}


# ───── Chat: Slack-style channels for everyone in the platform ─────
class ChatMessageCreateReq(BaseModel):
    body: str
    reply_to: Optional[str] = None


CHAT_ROLE_COLORS = {
    "super_admin": "#EF4444",       # red
    "admin": "#F97316",             # orange
    "tenant_super_admin": "#F59E0B",  # gold
    "tenant_admin": "#3B82F6",      # blue
    "artist": "#10B981",            # green
}
CHAT_ROLE_LABELS = {
    "super_admin": "TRB Owner",
    "admin": "TRB Admin",
    "tenant_super_admin": "Label Owner",
    "tenant_admin": "Label Admin",
    "artist": "Artist",
}
DEFAULT_ANNOUNCEMENT_PLATFORM_ROLES = ["super_admin", "admin"]
SUPPORT_CHANNEL_SLUG = "trb-admin-support-form"


def _normalize_role_list(values) -> list[str]:
    if not values:
        return []
    normalized = []
    for value in values:
        if value is None:
            continue
        value = str(value).strip()
        if value:
            normalized.append(value)
    return normalized


async def _join_channel(channel_id: str, user_id: str, role: str = "member"):
    existing = await db.chat_members.find_one({"channel_id": channel_id, "user_id": user_id})
    if existing:
        return
    await db.chat_members.insert_one({
        "id": str(uuid.uuid4()),
        "channel_id": channel_id, "user_id": user_id,
        "role": role, "joined_at": now_iso(),
    })


async def _ensure_chat_seed():
    """Make sure global community + staff channels exist + everyone is auto-joined."""
    for slug, name, description, ch_type, color, allowed_roles, allowed_chat_role_ids in [
        ("community", "# community", "The Record Base community — every user is welcome here.", "community", "#10B981", [], []),
        ("releases-help", "# releases-help", "Questions about release submissions & approvals.", "community", "#3B82F6", [], []),
        ("announcements", "# announcements", "Platform updates from The Record Base team.", "announcement", "#F59E0B", DEFAULT_ANNOUNCEMENT_PLATFORM_ROLES, []),
        ("staff", "# trb-staff", "Internal channel for The Record Base staff only.", "staff", "#EF4444", [], []),
        (SUPPORT_CHANNEL_SLUG, "# TRB Admin Support Form", "Locked inbox for B2B support form submissions.", "staff", "#A855F7", [], []),
    ]:
        existing = await db.chat_channels.find_one({"slug": slug})
        if not existing:
            await db.chat_channels.insert_one({
                "id": str(uuid.uuid4()), "slug": slug, "name": name,
                "description": description, "type": ch_type, "color": color,
                "tenant_id": None, "created_at": now_iso(),
                "allowed_roles": allowed_roles,
                "allowed_chat_role_ids": allowed_chat_role_ids,
            })
        elif slug == "announcements":
            update_doc = {}
            if existing.get("type") != "announcement":
                update_doc["type"] = "announcement"
            if existing.get("allowed_roles") is None:
                update_doc["allowed_roles"] = allowed_roles
            if existing.get("allowed_chat_role_ids") is None:
                update_doc["allowed_chat_role_ids"] = allowed_chat_role_ids
            if update_doc:
                await db.chat_channels.update_one({"slug": slug}, {"$set": update_doc})
    # auto-join all users
    channels = await db.chat_channels.find({}, {"_id": 0}).to_list(100)
    users = await db.users.find({}, {"_id": 0, "id": 1, "role": 1, "tenant_id": 1}).to_list(5000)
    for ch in channels:
        for u in users:
            # staff channel restricted
            if ch["type"] == "staff" and u["role"] not in ("super_admin", "admin"):
                continue
            await _join_channel(ch["id"], u["id"], "owner" if u["role"] == "super_admin" else
                                                  "admin" if u["role"] in ("admin", "tenant_super_admin") else
                                                  "member")


async def _ensure_support_channel() -> dict:
    channel = await db.chat_channels.find_one({"slug": SUPPORT_CHANNEL_SLUG}, {"_id": 0})
    if channel:
        return channel
    channel = {
        "id": str(uuid.uuid4()),
        "slug": SUPPORT_CHANNEL_SLUG,
        "name": "# TRB Admin Support Form",
        "description": "Locked inbox for B2B support form submissions.",
        "type": "staff",
        "color": "#A855F7",
        "tenant_id": None,
        "created_at": now_iso(),
        "allowed_roles": [],
        "allowed_chat_role_ids": [],
    }
    await db.chat_channels.insert_one(channel)
    admins = await db.users.find({"role": {"$in": ["super_admin", "admin"]}}, {"_id": 0, "id": 1, "role": 1}).to_list(500)
    for admin in admins:
        await _join_channel(channel["id"], admin["id"], "owner" if admin.get("role") == "super_admin" else "admin")
    return channel


def _user_can_access_channel(user: dict, channel: dict) -> bool:
    if channel["type"] == "staff":
        return user["role"] in ("super_admin", "admin")
    if channel["type"] == "tenant":
        return user["role"] in ("super_admin", "admin") or channel.get("tenant_id") == user.get("tenant_id")
    return True


def _user_can_post_in_channel(user: dict, channel: dict) -> bool:
    if channel["type"] == "announcement":
        allowed_platform_roles = set(_normalize_role_list(channel.get("allowed_roles")))
        allowed_chat_role_ids = set(_normalize_role_list(channel.get("allowed_chat_role_ids")))
        if not allowed_platform_roles and not allowed_chat_role_ids:
            allowed_platform_roles = set(DEFAULT_ANNOUNCEMENT_PLATFORM_ROLES)
        if user.get("role") in allowed_platform_roles:
            return True
        chat_role_id = user.get("chat_role_id")
        return chat_role_id is not None and str(chat_role_id) in allowed_chat_role_ids
    return _user_can_access_channel(user, channel)


@api.get("/chat/channels")
async def list_channels(user=Depends(get_current_user)):
    all_chs = await db.chat_channels.find({}, {"_id": 0}).sort("created_at", 1).to_list(200)
    visible = [c for c in all_chs if _user_can_access_channel(user, c)]
    # tenant channel auto-create
    if user.get("tenant_id"):
        own = next((c for c in visible if c["type"] == "tenant" and c.get("tenant_id") == user["tenant_id"]), None)
        if not own:
            tenant = await db.tenants.find_one({"id": user["tenant_id"]}, {"_id": 0})
            if tenant:
                ch = {
                    "id": str(uuid.uuid4()),
                    "slug": f"tenant-{tenant['slug']}",
                    "name": f"# {tenant['slug']}-private",
                    "description": f"Private channel for {tenant['name']} staff & artists.",
                    "type": "tenant", "color": tenant.get("branding", {}).get("accent_color", "#3B82F6"),
                    "tenant_id": user["tenant_id"], "created_at": now_iso(),
                }
                await db.chat_channels.insert_one(ch)
                visible.append(ch)
    return {"channels": visible}


@api.get("/chat/channels/{cid}/messages")
async def list_messages(cid: str, limit: int = 100, user=Depends(get_current_user)):
    ch = await db.chat_channels.find_one({"id": cid}, {"_id": 0})
    if not ch:
        raise HTTPException(404)
    if not _user_can_access_channel(user, ch):
        raise HTTPException(403)
    msgs = await db.chat_messages.find({"channel_id": cid}, {"_id": 0}).sort("created_at", 1).to_list(limit)
    # enrich with author info (including custom chat role)
    uids = list({m["user_id"] for m in msgs})
    authors = {u["id"]: u async for u in db.users.find({"id": {"$in": uids}}, {"_id": 0, "id": 1, "name": 1, "role": 1, "chat_role_id": 1})}
    # fetch custom roles
    role_ids = list({u.get("chat_role_id") for u in authors.values() if u.get("chat_role_id")})
    custom_roles = {r["id"]: r async for r in db.chat_roles.find({"id": {"$in": role_ids}}, {"_id": 0})}
    for m in msgs:
        a = authors.get(m["user_id"])
        if a:
            cr = custom_roles.get(a.get("chat_role_id")) if a.get("chat_role_id") else None
            m["author"] = {
                "name": a["name"], "role": a["role"],
                "color": (cr or {}).get("color") or CHAT_ROLE_COLORS.get(a["role"], "#A1A1AA"),
                "role_label": (cr or {}).get("name") or CHAT_ROLE_LABELS.get(a["role"], a["role"]),
            }
    return {"messages": msgs, "channel": ch}


@api.post("/chat/channels/{cid}/messages")
async def post_message(cid: str, body: ChatMessageCreateReq, user=Depends(get_current_user)):
    ch = await db.chat_channels.find_one({"id": cid}, {"_id": 0})
    if not ch:
        raise HTTPException(404)
    if not _user_can_post_in_channel(user, ch):
        raise HTTPException(403)
    text = (body.body or "").strip()
    if not text:
        raise HTTPException(400, "Message cannot be empty")
    if len(text) > 4000:
        raise HTTPException(400, "Message too long")

    # Detect @mentions
    mention_ids = await _parse_mentions(text)

    msg = {
        "id": str(uuid.uuid4()),
        "channel_id": cid, "user_id": user["id"],
        "body": text, "reply_to": body.reply_to,
        "mentions": mention_ids,
        "created_at": now_iso(),
    }
    await db.chat_messages.insert_one(msg)

    # Custom chat role overrides default role color/label
    custom_role = None
    if user.get("chat_role_id"):
        custom_role = await db.chat_roles.find_one({"id": user["chat_role_id"]}, {"_id": 0})
    author = {
        "name": user["name"], "role": user["role"],
        "color": (custom_role or {}).get("color") or CHAT_ROLE_COLORS.get(user["role"], "#A1A1AA"),
        "role_label": (custom_role or {}).get("name") or CHAT_ROLE_LABELS.get(user["role"], user["role"]),
    }
    msg["author"] = author
    msg.pop("_id", None)

    # Create mention notifications
    for uid in mention_ids:
        if uid == user["id"]:
            continue
        await db.chat_notifications.insert_one({
            "id": str(uuid.uuid4()), "user_id": uid,
            "type": "mention", "channel_id": cid, "message_id": msg["id"],
            "from_user_id": user["id"], "from_name": user["name"],
            "preview": text[:160], "read": False, "created_at": now_iso(),
        })

    # Broadcast realtime
    await ws_manager.broadcast(cid, {"type": "message_created", "message": msg})

    return {"message": msg}


class ChatSupportReq(BaseModel):
    subject: str = Field(..., min_length=3, max_length=120)
    category: Optional[str] = Field(default="General", max_length=80)
    message: str = Field(..., min_length=5, max_length=4000)


@api.post("/chat/support")
async def submit_chat_support(body: ChatSupportReq, user=Depends(get_current_user)):
    channel = await _ensure_support_channel()
    subject = body.subject.strip()
    category = (body.category or "General").strip() or "General"
    message_text = body.message.strip()
    tenant_label = user.get("tenant_name") or user.get("tenant_slug") or user.get("tenant_id") or "-"
    formatted = (
        "**New B2B Support Form**\n"
        f"Subject: {subject}\n"
        f"Category: {category}\n"
        f"From: {user.get('name') or 'Unnamed'} <{user.get('email') or '-'}>\n"
        f"Role: {CHAT_ROLE_LABELS.get(user.get('role'), user.get('role') or '-')}\n"
        f"Tenant: {tenant_label}\n\n"
        f"{message_text}"
    )
    msg = {
        "id": str(uuid.uuid4()),
        "channel_id": channel["id"],
        "user_id": user["id"],
        "body": formatted,
        "reply_to": None,
        "mentions": [],
        "created_at": now_iso(),
        "kind": "support_form",
        "support_form": {"subject": subject, "category": category},
    }
    await db.chat_messages.insert_one(msg)
    author_color = CHAT_ROLE_COLORS.get(user.get("role"), "#A1A1AA")
    msg["author"] = {
        "name": user.get("name") or "Unnamed",
        "role": user.get("role") or "",
        "color": author_color,
        "role_label": CHAT_ROLE_LABELS.get(user.get("role"), user.get("role") or "User"),
    }
    admins = await db.users.find({"role": {"$in": ["super_admin", "admin"]}}, {"_id": 0, "id": 1}).to_list(500)
    for admin in admins:
        if admin.get("id") == user.get("id"):
            continue
        await db.chat_notifications.insert_one({
            "id": str(uuid.uuid4()),
            "user_id": admin["id"],
            "type": "support_form",
            "channel_id": channel["id"],
            "message_id": msg["id"],
            "from_user_id": user["id"],
            "from_name": user.get("name") or "Unnamed",
            "preview": f"{subject}: {message_text[:120]}",
            "read": False,
            "created_at": now_iso(),
        })
    await ws_manager.broadcast(channel["id"], {"type": "message_created", "message": msg})
    return {"ok": True, "channel_id": channel["id"], "message_id": msg["id"]}


@api.delete("/chat/messages/{mid}")
async def delete_message(mid: str, user=Depends(get_current_user)):
    m = await db.chat_messages.find_one({"id": mid})
    if not m:
        raise HTTPException(404)
    # author or staff can delete
    if m["user_id"] != user["id"] and user["role"] not in ("super_admin", "admin"):
        raise HTTPException(403)
    await db.chat_messages.delete_one({"id": mid})
    await ws_manager.broadcast(m["channel_id"], {"type": "message_deleted", "id": mid})
    return {"ok": True}


# ─── Chat: Channels CRUD (super_admin/admin) ───
class ChannelCreateReq(BaseModel):
    name: str
    description: Optional[str] = ""
    color: str = "#3B82F6"
    type: Literal["community", "staff", "announcement"] = "community"
    allowed_roles: Optional[List[str]] = None
    allowed_chat_role_ids: Optional[List[str]] = None


@api.post("/chat/channels")
async def create_channel(body: ChannelCreateReq, _=Depends(require_roles("super_admin", "admin"))):
    slug = body.name.lower().strip().lstrip("#").replace(" ", "-").replace("_", "-")
    if not slug:
        raise HTTPException(400, "Invalid channel name")
    if await db.chat_channels.find_one({"slug": slug}):
        raise HTTPException(409, "Channel slug already exists")
    allowed_roles = _normalize_role_list(body.allowed_roles)
    allowed_chat_role_ids = _normalize_role_list(body.allowed_chat_role_ids)
    if body.type == "announcement" and not allowed_roles and not allowed_chat_role_ids:
        allowed_roles = list(DEFAULT_ANNOUNCEMENT_PLATFORM_ROLES)
    ch = {
        "id": str(uuid.uuid4()), "slug": slug,
        "name": f"# {slug}", "description": body.description or "",
        "type": body.type, "color": body.color,
        "tenant_id": None, "created_at": now_iso(),
        "allowed_roles": allowed_roles,
        "allowed_chat_role_ids": allowed_chat_role_ids,
    }
    await db.chat_channels.insert_one(ch)
    return {"channel": {k: v for k, v in ch.items() if k != "_id"}}


class ChannelUpdateReq(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    color: Optional[str] = None
    type: Optional[Literal["community", "staff", "announcement"]] = None
    allowed_roles: Optional[List[str]] = None
    allowed_chat_role_ids: Optional[List[str]] = None


@api.patch("/chat/channels/{cid}")
async def update_channel(cid: str, body: ChannelUpdateReq, _=Depends(require_roles("super_admin", "admin"))):
    upd = body.model_dump(exclude_none=True)
    if "name" in upd:
        slug = upd["name"].lower().strip().lstrip("#").replace(" ", "-").replace("_", "-")
        upd["slug"] = slug
        upd["name"] = f"# {slug}"
    if "allowed_roles" in upd:
        upd["allowed_roles"] = _normalize_role_list(upd["allowed_roles"])
    if "allowed_chat_role_ids" in upd:
        upd["allowed_chat_role_ids"] = _normalize_role_list(upd["allowed_chat_role_ids"])
    if upd.get("type") == "announcement" and not upd.get("allowed_roles") and not upd.get("allowed_chat_role_ids"):
        upd["allowed_roles"] = list(DEFAULT_ANNOUNCEMENT_PLATFORM_ROLES)
    if upd:
        await db.chat_channels.update_one({"id": cid}, {"$set": upd})
    return {"ok": True}


@api.delete("/chat/channels/{cid}")
async def delete_channel(cid: str, _=Depends(require_roles("super_admin", "admin"))):
    ch = await db.chat_channels.find_one({"id": cid})
    if not ch:
        raise HTTPException(404)
    if ch.get("slug") in ("community", "staff", "announcements", "releases-help", SUPPORT_CHANNEL_SLUG):
        raise HTTPException(400, "Cannot delete default channel")
    await db.chat_channels.delete_one({"id": cid})
    await db.chat_messages.delete_many({"channel_id": cid})
    return {"ok": True}


# ─── Chat: Custom Roles ───
class ChatRoleReq(BaseModel):
    name: str
    color: str = "#A1A1AA"
    can_manage_messages: bool = False
    can_manage_channels: bool = False
    can_mention_everyone: bool = False
    sort_order: Optional[int] = None


@api.get("/chat/roles")
async def list_chat_roles(user=Depends(get_current_user)):
    roles = await db.chat_roles.find({}, {"_id": 0}).to_list(200)
    roles.sort(key=lambda role: (-int(role.get("sort_order") or 0), role.get("created_at") or ""))
    return {"roles": roles}

@api.get("/chat/users")
async def list_chat_users(_=Depends(require_roles("super_admin", "admin"))):
    b2b_users = await db.users.find(
        {},
        {"password_hash": 0},
    ).to_list(1000)

    users_by_id = {}
    users_by_email = {}
    for user in b2b_users:
        if not user:
            continue
        merged = normalize_chat_user(user, "b2b")
        uid = merged.get("id")
        email = (merged.get("email") or "").strip().lower() or None
        existing = users_by_id.get(uid) if uid else None
        if not existing and email:
            existing = users_by_email.get(email)
        if existing:
            existing.update({k: v for k, v in merged.items() if v not in (None, "")})
            continue
        if uid:
            users_by_id[uid] = merged
        if email:
            users_by_email[email] = merged

    users = list(users_by_id.values())
    tenant_ids = list({u.get("tenant_id") for u in users if u.get("tenant_id")})
    tenants = {}
    if tenant_ids:
        tenant_docs = await db.tenants.find({"id": {"$in": tenant_ids}}, {"_id": 0, "id": 1, "name": 1, "slug": 1}).to_list(100)
        tenants = {t["id"]: t for t in tenant_docs}
    for u in users:
        tenant = tenants.get(u.get("tenant_id"))
        if tenant:
            u["tenant_name"] = tenant.get("name")
            u["tenant_slug"] = tenant.get("slug")
    users.sort(key=lambda u: ((u.get("tenant_name") or "").lower(), (u.get("name") or "").lower(), (u.get("email") or "").lower()))
    return {"users": users}


@api.post("/chat/roles")
async def create_chat_role(body: ChatRoleReq, _=Depends(require_roles("super_admin", "admin"))):
    existing_roles = await db.chat_roles.find({}, {"_id": 0, "sort_order": 1}).to_list(200)
    highest_sort_order = max([int(role.get("sort_order") or 0) for role in existing_roles], default=0)
    role = {
        "id": str(uuid.uuid4()),
        "name": body.name, "color": body.color,
        "can_manage_messages": body.can_manage_messages,
        "can_manage_channels": body.can_manage_channels,
        "can_mention_everyone": body.can_mention_everyone,
        "sort_order": body.sort_order if body.sort_order is not None else highest_sort_order + 1,
        "created_at": now_iso(),
    }
    await db.chat_roles.insert_one(role)
    return {"role": {k: v for k, v in role.items() if k != "_id"}}


@api.patch("/chat/roles/{rid}")
async def update_chat_role(rid: str, body: ChatRoleReq, _=Depends(require_roles("super_admin", "admin"))):
    await db.chat_roles.update_one({"id": rid}, {"$set": body.model_dump(exclude_none=True)})
    return {"ok": True}


@api.delete("/chat/roles/{rid}")
async def delete_chat_role(rid: str, _=Depends(require_roles("super_admin", "admin"))):
    await db.chat_roles.delete_one({"id": rid})
    await db.users.update_many({"chat_role_id": rid}, {"$unset": {"chat_role_id": ""}})
    return {"ok": True}


class AssignRoleReq(BaseModel):
    chat_role_id: Optional[str] = None


@api.post("/chat/users/{uid}/role")
async def assign_chat_role(uid: str, body: AssignRoleReq, _=Depends(require_roles("super_admin", "admin"))):
    if body.chat_role_id is not None and not await db.chat_roles.find_one({"id": body.chat_role_id}):
        raise HTTPException(404, "Chat role not found")
    update = {"$unset": {"chat_role_id": ""}} if body.chat_role_id is None else {"$set": {"chat_role_id": body.chat_role_id}}
    result = await db.users.update_one({"id": uid}, update)
    if result.matched_count:
        return {"ok": True}
    result = await db.users.update_one({"_id": uid}, update)
    if result.matched_count:
        return {"ok": True}
    raise HTTPException(404, "User not found")


# ─── Chat: Mentions + Notifications ───
import re as _re
MENTION_RE = _re.compile(r"@([A-Za-z0-9_-]{2,32})")


async def _parse_mentions(text: str) -> List[str]:
    """Return list of user_ids mentioned via @handle (matches name or email prefix)."""
    handles = MENTION_RE.findall(text or "")
    if not handles:
        return []
    user_ids = []
    for h in set(handles):
        u = await db.users.find_one({"$or": [
            {"name": {"$regex": f"^{_re.escape(h)}", "$options": "i"}},
            {"email": {"$regex": f"^{_re.escape(h)}@", "$options": "i"}},
        ]}, {"_id": 0, "id": 1})
        if u:
            user_ids.append(u["id"])
    return user_ids


@api.get("/chat/notifications")
async def list_notifications(user=Depends(get_current_user)):
    notes = await db.chat_notifications.find(
        {"user_id": user["id"], "read": False}, {"_id": 0}
    ).sort("created_at", -1).to_list(50)
    return {"notifications": notes, "unread_count": len(notes)}


@api.post("/chat/notifications/read")
async def mark_notifications_read(user=Depends(get_current_user)):
    await db.chat_notifications.update_many(
        {"user_id": user["id"], "read": False},
        {"$set": {"read": True, "read_at": now_iso()}},
    )
    return {"ok": True}


@api.get("/chat/presence")
async def chat_presence(user=Depends(get_current_user)):
    visible_channels = await db.chat_channels.find({}, {"_id": 0, "id": 1, "type": 1, "tenant_id": 1, "allowed_roles": 1, "allowed_chat_role_ids": 1}).to_list(200)
    visible_channel_ids = {channel["id"] for channel in visible_channels if _user_can_access_channel(user, channel)}
    cutoff = datetime.now(timezone.utc) - timedelta(minutes=30)
    recent_messages = await db.chat_messages.find({}, {"_id": 0, "channel_id": 1, "user_id": 1, "created_at": 1}).to_list(2000)
    active_by_user = {}
    for message in recent_messages:
        if message.get("channel_id") not in visible_channel_ids:
            continue
        sent_at = parse_iso_datetime(message.get("created_at"))
        if not sent_at or sent_at < cutoff:
            continue
        current = active_by_user.get(message.get("user_id"))
        if not current or sent_at > current["last_seen_at"]:
            active_by_user[message["user_id"]] = {"last_seen_at": sent_at, "channel_id": message.get("channel_id")}

    users = await db.users.find({}, {"_id": 0, "id": 1, "name": 1, "email": 1, "role": 1, "chat_role_id": 1, "tenant_id": 1}).to_list(5000)
    chat_role_ids = list({u.get("chat_role_id") for u in users if u.get("chat_role_id")})
    custom_roles = {}
    if chat_role_ids:
        custom_roles = {r["id"]: r async for r in db.chat_roles.find({"id": {"$in": chat_role_ids}}, {"_id": 0})}
    tenant_ids = list({u.get("tenant_id") for u in users if u.get("tenant_id")})
    tenants = {}
    if tenant_ids:
        tenant_docs = await db.tenants.find({"id": {"$in": tenant_ids}}, {"_id": 0, "id": 1, "name": 1, "slug": 1}).to_list(1000)
        tenants = {tenant["id"]: tenant for tenant in tenant_docs}

    roster = []
    role_stats = {}
    for account in users:
        custom_role = custom_roles.get(account.get("chat_role_id")) if account.get("chat_role_id") else None
        platform_role = account.get("role") or ""
        role_key = custom_role["id"] if custom_role else f"platform:{platform_role}"
        role_label = custom_role["name"] if custom_role else CHAT_ROLE_LABELS.get(platform_role, platform_role)
        role_color = (custom_role or {}).get("color") or CHAT_ROLE_COLORS.get(platform_role, "#A1A1AA")
        role_sort = int((custom_role or {}).get("sort_order") or 0) if custom_role else 0
        tenant = tenants.get(account.get("tenant_id"))
        active_info = active_by_user.get(account.get("id"))
        role_stats[role_key] = {
            "key": role_key,
            "label": role_label,
            "color": role_color,
            "sort_order": role_sort,
            "count": role_stats.get(role_key, {}).get("count", 0) + 1,
        }
        roster.append({
            "id": account.get("id"),
            "name": account.get("name") or "Unnamed",
            "email": account.get("email") or "",
            "role": platform_role,
            "tenant_id": account.get("tenant_id"),
            "tenant_name": (tenant or {}).get("name"),
            "tenant_slug": (tenant or {}).get("slug"),
            "chat_role_id": account.get("chat_role_id"),
            "chat_role_name": custom_role["name"] if custom_role else None,
            "chat_role_color": role_color,
            "role_label": role_label,
            "online": bool(active_info),
            "last_seen_at": active_info["last_seen_at"].isoformat() if active_info else None,
            "sort_order": role_sort,
        })

    roster.sort(key=lambda item: (not item["online"], -int(item.get("sort_order") or 0), (item.get("name") or "").lower()))
    online_users = [item for item in roster if item["online"]]
    top_roles = sorted(role_stats.values(), key=lambda role: (-role["sort_order"], -role["count"], role["label"].lower()))
    return {"users": roster, "online_users": online_users, "top_roles": top_roles}


# ─── Chat: WebSocket realtime ───
class WSManager:
    def __init__(self):
        # channel_id -> set of websockets
        self.subs: dict = {}

    async def join(self, channel_id: str, ws: WebSocket):
        self.subs.setdefault(channel_id, set()).add(ws)

    def leave(self, channel_id: str, ws: WebSocket):
        if channel_id in self.subs:
            self.subs[channel_id].discard(ws)

    async def broadcast(self, channel_id: str, payload: dict):
        dead = []
        import json as _json
        msg = _json.dumps(payload, default=str)
        for ws in self.subs.get(channel_id, set()):
            try:
                await ws.send_text(msg)
            except Exception:
                dead.append(ws)
        for ws in dead:
            self.subs.get(channel_id, set()).discard(ws)


ws_manager = WSManager()


@api.websocket("/chat/ws")
async def chat_websocket(ws: WebSocket, token: str = Query(...)):
    """Authenticate via ?token=<jwt access token>. Client sends {action,channel_id} to subscribe."""
    try:
        payload = jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALGORITHM])
        user = await db.users.find_one({"id": payload["sub"]}, {"_id": 0})
        if not user:
            await ws.close(code=4401)
            return
    except Exception:
        await ws.close(code=4401)
        return
    await ws.accept()
    joined: set = set()
    try:
        while True:
            data = await ws.receive_json()
            action = data.get("action")
            if action == "subscribe":
                cid = data.get("channel_id")
                ch = await db.chat_channels.find_one({"id": cid}, {"_id": 0})
                if ch and _user_can_access_channel(user, ch):
                    await ws_manager.join(cid, ws)
                    joined.add(cid)
                    await ws.send_json({"type": "subscribed", "channel_id": cid})
            elif action == "unsubscribe":
                cid = data.get("channel_id")
                ws_manager.leave(cid, ws)
                joined.discard(cid)
            elif action == "ping":
                await ws.send_json({"type": "pong"})
    except WebSocketDisconnect:
        pass
    finally:
        for cid in joined:
            ws_manager.leave(cid, ws)


class StatusUpdateReq(BaseModel):
    status: Literal["active", "inactive", "suspended", "cancelled", "deleted"]


# ───── Super Admin: Tenants ─────
@api.get("/admin/tenants")
async def list_tenants(_=Depends(require_roles("super_admin", "admin"))):
    docs = await db.tenants.find({}, {"_id": 0}).to_list(1000)
    # add counts
    for t in docs:
        t["users_count"] = await db.users.count_documents({"tenant_id": t["id"]})
        t["releases_count"] = await db.releases.count_documents({"tenant_id": t["id"]})
    return {"tenants": docs}


@api.post("/admin/tenants")
async def create_tenant(body: TenantCreateReq, _=Depends(require_roles("super_admin"))):
    if await db.tenants.find_one({"slug": body.slug}):
        raise HTTPException(409, "Slug already exists")
    tid = str(uuid.uuid4())
    tenant = {
        "id": tid, "name": body.name, "slug": body.slug,
        "plan": body.plan, "status": "active",
        "branding": (body.branding or TenantBranding()).model_dump(),
        "created_at": now_iso(),
    }
    await db.tenants.insert_one(tenant)
    # create owner user
    owner_pw = body.owner_password or secrets.token_urlsafe(12)
    uid = str(uuid.uuid4())
    await db.users.insert_one({
        "id": uid, "email": body.owner_email.lower(),
        "name": body.owner_name, "role": "tenant_super_admin",
        "tenant_id": tid, "password_hash": hash_password(owner_pw),
        "status": "active", "created_at": now_iso(),
    })
    return {"tenant": {k: v for k, v in tenant.items() if k != "_id"}, "owner_password": owner_pw}


@api.patch("/admin/tenants/{tid}")
async def update_tenant(tid: str, body: TenantUpdateReq, _=Depends(require_roles("super_admin", "admin"))):
    upd = {k: v for k, v in body.model_dump(exclude_none=True).items()}
    if "branding" in upd and upd["branding"] is None:
        del upd["branding"]
    if upd:
        await db.tenants.update_one({"id": tid}, {"$set": upd})
    t = await db.tenants.find_one({"id": tid}, {"_id": 0})
    return {"tenant": t}


async def _purge_tenant_assets(tid: str):
    tenant_users = await db.users.find({"tenant_id": tid}, {"_id": 0, "id": 1, "email": 1, "role": 1, "tenant_id": 1}).to_list(5000)
    user_ids = [u["id"] for u in tenant_users if u.get("id")]

    # Remove tenant-scoped records from the B2B namespace.
    await db.artist_invites.delete_many({"tenant_id": tid})
    await db.artists.delete_many({"tenant_id": tid})
    await db.releases.delete_many({"tenant_id": tid})
    await db.royalties.delete_many({"tenant_id": tid})
    await db.analytics_snapshots.delete_many({"tenant_id": tid})
    await db.chat_messages.delete_many({"tenant_id": tid})
    await db.chat_members.delete_many({"user_id": {"$in": user_ids}})
    await db.files.delete_many({"tenant_id": tid})
    await db.release_files.delete_many({"tenant_id": tid})

    tenant_channels = await db.chat_channels.find({"tenant_id": tid}, {"_id": 0, "id": 1}).to_list(1000)
    channel_ids = [c["id"] for c in tenant_channels if c.get("id")]
    if channel_ids:
        await db.chat_messages.delete_many({"channel_id": {"$in": channel_ids}})
        await db.chat_members.delete_many({"channel_id": {"$in": channel_ids}})
        await db.chat_channels.delete_many({"id": {"$in": channel_ids}})

    # Remove users in both namespaces. Base DB may also contain tenant-scoped records.
    if user_ids:
        await db.users.delete_many({"tenant_id": tid})
        await base_db.users.delete_many({"tenant_id": tid})
        await base_db.artist_profiles.delete_many({"user_id": {"$in": user_ids}})
        await base_db.artist_profiles.delete_many({"tenant_id": tid})
        await base_db.releases.delete_many({"tenant_id": tid})
        await base_db.royalties.delete_many({"tenant_id": tid})
        await base_db.analytics_snapshots.delete_many({"tenant_id": tid})
        await base_db.chat_members.delete_many({"user_id": {"$in": user_ids}})
        await base_db.chat_messages.delete_many({"tenant_id": tid})
        await base_db.chat_channels.delete_many({"tenant_id": tid})


@api.patch("/admin/tenants/{tid}/status")
async def update_tenant_status(tid: str, body: StatusUpdateReq, _=Depends(require_roles("super_admin", "admin"))):
    if body.status == "deleted":
        await _purge_tenant_assets(tid)
    await db.tenants.update_one({"id": tid}, {"$set": {"status": body.status}})
    return {"ok": True}


@api.delete("/admin/tenants/{tid}")
async def delete_tenant(tid: str, _=Depends(require_roles("super_admin"))):
    await _purge_tenant_assets(tid)
    await db.tenants.update_one({"id": tid}, {"$set": {"status": "deleted"}})
    return {"ok": True}


@api.get("/admin/stats")
async def admin_stats(_=Depends(require_roles("super_admin", "admin"))):
    tenants = await db.tenants.count_documents({})
    active_tenants = await db.tenants.count_documents({"status": "active"})
    users = await db.users.count_documents({})
    artists = await db.users.count_documents({"role": "artist"})
    releases = await db.releases.count_documents({})
    live = await db.releases.count_documents({"status": "live"})
    pending = await db.releases.count_documents({"status": {"$in": ["submitted", "in_review", "label_approved", "pending_platform_review"]}})
    # revenue mock: sum of royalty net_payable
    royalties = await db.royalties.aggregate([{"$group": {"_id": None, "total": {"$sum": "$net_payable"}}}]).to_list(1)
    total_revenue = royalties[0]["total"] if royalties else 0
    # MRR rough estimate based on plan price
    plan_prices = {"starter": 50, "standard": 100, "pro": 200, "enterprise": 500}
    active = await db.tenants.find({"status": "active"}, {"plan": 1, "_id": 0}).to_list(1000)
    mrr = sum(plan_prices.get(t.get("plan", ""), 0) for t in active)
    return {
        "tenants": tenants, "active_tenants": active_tenants,
        "users": users, "artists": artists,
        "releases": releases, "live_releases": live, "pending_releases": pending,
        "total_revenue": total_revenue,
        "mrr": mrr,
    }


# ───── Super Admin: Onboarding ─────
@api.get("/admin/onboarding")
async def list_invites(_=Depends(require_roles("super_admin", "admin"))):
    invs = await db.onboarding_invites.find({}, {"_id": 0}).sort("created_at", -1).to_list(500)
    return {"invites": invs}


@api.post("/admin/onboarding")
async def create_invite(body: OnboardingInviteCreateReq, _=Depends(require_roles("super_admin", "admin"))):
    token = secrets.token_urlsafe(24)
    inv = {
        "id": str(uuid.uuid4()), "token": token,
        "label_name": body.label_name, "contact_email": body.contact_email,
        "plan": body.plan, "notes": body.notes,
        "status": "pending", "created_at": now_iso(),
    }
    invite_link = f"{B2B_FRONTEND_URL}/onboarding/{token}"
    email_result = await send_b2b_resend_email(
        to_email=body.contact_email,
        subject=f"You're invited to join The Record Base as {body.label_name}",
        html=wrap_b2b_invite_html(
            title=f"You're invited to join The Record Base",
            body=f"{body.label_name} has been invited to set up a new label account on The Record Base. Use the link below to finish onboarding.",
            button_label="Accept Invite",
            button_url=invite_link,
        ),
    )
    inv["email_sent"] = bool(email_result)
    inv["email_sent_at"] = now_iso() if email_result else None
    inv["email_provider"] = "resend" if email_result else None
    await db.onboarding_invites.insert_one(inv)
    return {"invite": {k: v for k, v in inv.items() if k != "_id"}, "invite_link": invite_link, "email_sent": bool(email_result)}


@api.delete("/admin/onboarding/{token}")
async def cancel_invite(token: str, _=Depends(require_roles("super_admin", "admin"))):
    await db.onboarding_invites.update_one({"token": token}, {"$set": {"status": "cancelled"}})
    return {"ok": True}


# Public onboarding endpoints
@api.get("/onboarding/{token}")
async def get_invite(token: str):
    inv = await db.onboarding_invites.find_one({"token": token, "status": "pending"}, {"_id": 0})
    if not inv:
        raise HTTPException(404, "Invite not found or already used")
    return {"invite": inv}


@api.post("/onboarding/{token}/accept")
async def accept_invite(token: str, body: OnboardingAcceptReq, response: Response):
    inv = await db.onboarding_invites.find_one({"token": token, "status": "pending"})
    if not inv:
        raise HTTPException(404, "Invite not found or already used")
    if await db.tenants.find_one({"slug": body.tenant_slug}):
        raise HTTPException(409, "Slug already exists")
    if await db.users.find_one({"email": body.owner_email.lower()}):
        raise HTTPException(409, "Email already in use")
    tid = str(uuid.uuid4())
    tenant = {
        "id": tid, "name": body.tenant_name, "slug": body.tenant_slug,
        "plan": inv.get("plan", "label_pro"), "status": "active",
        "branding": {"accent_color": body.accent_color or "#3B82F6",
                     "logo_url": body.logo_url, "primary_domain": body.primary_domain},
        "created_at": now_iso(),
    }
    await db.tenants.insert_one(tenant)
    uid = str(uuid.uuid4())
    user = {
        "id": uid, "email": body.owner_email.lower(),
        "name": body.owner_name, "role": "tenant_super_admin",
        "tenant_id": tid, "password_hash": hash_password(body.owner_password),
        "status": "active", "created_at": now_iso(),
    }
    await db.users.insert_one(user)
    await db.onboarding_invites.update_one(
        {"token": token},
        {"$set": {"status": "accepted", "accepted_at": now_iso(), "tenant_id": tid, "owner_user_id": uid}},
    )
    access = create_access_token(uid, "tenant_super_admin", tid)
    rtok = create_refresh_token(uid)
    set_auth_cookies(response, access, rtok)
    return {"user": clear_user(user), "tenant": {k: v for k, v in tenant.items() if k != "_id"}}


# ───── Tenant: Members & Artists ─────
@api.get("/tenant/me")
async def tenant_me(user=Depends(require_roles("tenant_super_admin", "tenant_admin", "artist"))):
    t = await db.tenants.find_one({"id": user["tenant_id"]}, {"_id": 0})
    return {"tenant": t}


@api.patch("/tenant/branding")
async def update_branding(body: TenantBranding, user=Depends(require_roles("tenant_super_admin"))):
    await db.tenants.update_one({"id": user["tenant_id"]}, {"$set": {"branding": body.model_dump()}})
    t = await db.tenants.find_one({"id": user["tenant_id"]}, {"_id": 0})
    return {"tenant": t}


@api.get("/tenant/users")
async def list_tenant_users(user=Depends(require_roles("tenant_super_admin", "tenant_admin"))):
    users = await db.users.find({"tenant_id": user["tenant_id"]}, {"_id": 0, "password_hash": 0}).to_list(1000)
    return {"users": users}


class TenantUserCreateReq(BaseModel):
    email: EmailStr
    name: str
    password: str
    role: Literal["tenant_admin", "tenant_super_admin"] = "tenant_admin"


@api.post("/tenant/users")
async def create_tenant_user(body: TenantUserCreateReq, user=Depends(require_roles("tenant_super_admin"))):
    if await db.users.find_one({"email": body.email.lower()}):
        raise HTTPException(409, "Email already in use")
    uid = str(uuid.uuid4())
    new_user = {
        "id": uid, "email": body.email.lower(), "name": body.name,
        "role": body.role, "tenant_id": user["tenant_id"],
        "password_hash": hash_password(body.password),
        "status": "active", "created_at": now_iso(),
    }
    await db.users.insert_one(new_user)
    return {"user": clear_user(new_user)}

@api.patch("/tenant/users/{uid}/status")
async def update_tenant_user_status(uid: str, body: StatusUpdateReq, user=Depends(require_roles("tenant_super_admin"))):
    u = await db.users.find_one({"id": uid}, {"_id": 0})
    if not u or u.get("tenant_id") != user["tenant_id"]:
        raise HTTPException(404)
    if u["id"] == user["id"]:
        raise HTTPException(400, "You cannot change your own status")
    if u["role"] == "tenant_super_admin" and body.status == "deleted":
        active_owners = await db.users.count_documents({"tenant_id": user["tenant_id"], "role": "tenant_super_admin", "status": {"$in": ["active", None]}})
        if active_owners <= 1:
            raise HTTPException(400, "Cannot delete the last tenant owner")
    await db.users.update_one({"id": uid}, {"$set": {"status": body.status}})
    return {"ok": True}


@api.delete("/tenant/users/{uid}")
async def delete_tenant_user(uid: str, user=Depends(require_roles("tenant_super_admin"))):
    u = await db.users.find_one({"id": uid}, {"_id": 0})
    if not u or u.get("tenant_id") != user["tenant_id"]:
        raise HTTPException(404)
    if u["id"] == user["id"]:
        raise HTTPException(400, "You cannot delete your own account")
    if u["role"] == "tenant_super_admin":
        active_owners = await db.users.count_documents({"tenant_id": user["tenant_id"], "role": "tenant_super_admin", "status": {"$in": ["active", None]}})
        if active_owners <= 1:
            raise HTTPException(400, "Cannot delete the last tenant owner")
    await db.users.update_one({"id": uid}, {"$set": {"status": "deleted"}})
    return {"ok": True}


@api.get("/tenant/artists")
async def list_artists(user=Depends(require_roles("tenant_super_admin", "tenant_admin"))):
    arts = await db.artists.find({"tenant_id": user["tenant_id"]}, {"_id": 0}).to_list(1000)
    return {"artists": arts}


@api.post("/tenant/artist-invites")
async def create_artist_invite(body: ArtistInviteReq, user=Depends(require_roles("tenant_super_admin", "tenant_admin"))):
    token = secrets.token_urlsafe(24)
    inv = {
        "id": str(uuid.uuid4()), "token": token,
        "tenant_id": user["tenant_id"], "artist_email": body.artist_email.lower(),
        "artist_name": body.artist_name, "stage_name": body.stage_name,
        "consumed": False, "created_at": now_iso(),
    }
    invite_link = f"{B2B_FRONTEND_URL}/invite/{token}"
    email_result = await send_b2b_resend_email(
        to_email=body.artist_email,
        subject=f"You're invited to release music with {body.artist_name or 'your label'}",
        html=wrap_b2b_invite_html(
            title="You've been invited to release music",
            body=f"{body.artist_name or 'A release team'} invited you to join The Record Base artist workflow. Open the invite to create or connect your account.",
            button_label="Accept Invite",
            button_url=invite_link,
        ),
    )
    inv["email_sent"] = bool(email_result)
    inv["email_sent_at"] = now_iso() if email_result else None
    inv["email_provider"] = "resend" if email_result else None
    await db.artist_invites.insert_one(inv)
    return {"invite": {k: v for k, v in inv.items() if k != "_id"}, "invite_link": invite_link, "email_sent": bool(email_result)}


@api.get("/tenant/artist-invites")
async def list_artist_invites(user=Depends(require_roles("tenant_super_admin", "tenant_admin"))):
    invs = await db.artist_invites.find({"tenant_id": user["tenant_id"]}, {"_id": 0}).sort("created_at", -1).to_list(500)
    return {"invites": invs}


@api.get("/tenant/stats")
async def tenant_stats(user=Depends(require_roles("tenant_super_admin", "tenant_admin"))):
    tid = user["tenant_id"]
    artists = await db.artists.count_documents({"tenant_id": tid})
    releases = await db.releases.count_documents({"tenant_id": tid})
    live = await db.releases.count_documents({"tenant_id": tid, "status": "live"})
    pending = await db.releases.count_documents({"tenant_id": tid, "status": {"$in": ["submitted", "in_review", "label_approved", "pending_platform_review"]}})
    royalties = await db.royalties.aggregate([
        {"$match": {"tenant_id": tid}},
        {"$group": {"_id": None, "gross": {"$sum": "$gross"}, "net": {"$sum": "$net_payable"}}}
    ]).to_list(1)
    streams = await db.analytics_snapshots.aggregate([
        {"$match": {"tenant_id": tid}},
        {"$group": {"_id": None, "total": {"$sum": "$streams"}}}
    ]).to_list(1)
    return {
        "artists": artists, "releases": releases, "live": live, "pending": pending,
        "gross_revenue": royalties[0]["gross"] if royalties else 0,
        "net_revenue": royalties[0]["net"] if royalties else 0,
        "total_streams": streams[0]["total"] if streams else 0,
    }


@api.get("/tenant/public/{slug}")
async def tenant_public(slug: str):
    """Public branding lookup for tenant signup page."""
    t = await db.tenants.find_one({"slug": slug}, {"_id": 0, "name": 1, "slug": 1, "branding": 1})
    if not t:
        raise HTTPException(404)
    return {"tenant": t}


# ───── Releases ─────
def _release_scope_query(user: dict):
    """Build query scoped by role."""
    if user["role"] in ("super_admin", "admin"):
        return {}
    if user["role"] == "artist":
        return {"tenant_id": user["tenant_id"], "artist_user_id": user["id"]}
    return {"tenant_id": user["tenant_id"]}


@api.get("/releases")
async def list_releases(status: Optional[str] = None, user=Depends(get_current_user)):
    q = _release_scope_query(user)
    if status:
        q["status"] = status
    docs = await db.releases.find(q, {"_id": 0}).sort("created_at", -1).to_list(500)
    # Enrich with tenant + submitter info (for admin & tenant views)
    if user["role"] in ("super_admin", "tenant_super_admin", "tenant_admin"):
        tenant_ids = list({d["tenant_id"] for d in docs if d.get("tenant_id")})
        user_ids = list({d["artist_user_id"] for d in docs if d.get("artist_user_id")} |
                        {d["created_by"] for d in docs if d.get("created_by")})
        tenants = {t["id"]: t async for t in db.tenants.find({"id": {"$in": tenant_ids}}, {"_id": 0, "id": 1, "name": 1, "slug": 1})}
        users = {u["id"]: u async for u in db.users.find({"id": {"$in": user_ids}}, {"_id": 0, "id": 1, "name": 1, "email": 1, "role": 1})}
        for d in docs:
            t = tenants.get(d.get("tenant_id"))
            d["tenant"] = {"name": t["name"], "slug": t["slug"]} if t else None
            sub = users.get(d.get("artist_user_id") or d.get("created_by"))
            d["submitter"] = {"name": sub["name"], "email": sub["email"], "role": sub["role"]} if sub else None
    return {"releases": docs}


@api.get("/releases/{rid}")
async def get_release(rid: str, user=Depends(get_current_user)):
    r = await db.releases.find_one({"id": rid}, {"_id": 0})
    if not r:
        raise HTTPException(404)
    # scope check
    if user["role"] != "super_admin" and r["tenant_id"] != user.get("tenant_id"):
        raise HTTPException(403)
    if user["role"] == "artist" and r.get("artist_user_id") != user["id"]:
        raise HTTPException(403)
    return {"release": r}


@api.post("/releases")
async def create_release(body: ReleaseCreateReq, user=Depends(require_roles("artist", "tenant_admin", "tenant_super_admin"))):
    rid = str(uuid.uuid4())
    rel = {
        "id": rid, "tenant_id": user["tenant_id"],
        "artist_user_id": user["id"] if user["role"] == "artist" else None,
        "title": body.title, "primary_artist": body.primary_artist,
        "release_type": body.release_type, "genre": body.genre,
        "release_date": body.release_date, "upc": body.upc,
        "explicit": body.explicit, "language": body.language,
        "territories": body.territories, "dsps": body.dsps,
        "cover_art_file_id": body.cover_art_file_id,
        "cover_art_size": body.cover_art_size,
        "tracks": body.tracks, "notes": body.notes,
        "rights_certified": body.rights_certified,
        "ai_disclosure_certified": body.ai_disclosure_certified,
        "contains_ai": body.contains_ai,
        "ai_notes": body.ai_notes,
        "status": "draft",
        "history": [{"at": now_iso(), "by": user["id"], "by_name": user["name"], "action": "created"}],
        "created_at": now_iso(), "updated_at": now_iso(),
        "created_by": user["id"],
    }
    await db.releases.insert_one(rel)
    return {"release": {k: v for k, v in rel.items() if k != "_id"}}


@api.patch("/releases/{rid}")
async def update_release(rid: str, body: ReleaseCreateReq, user=Depends(get_current_user)):
    r = await db.releases.find_one({"id": rid})
    if not r:
        raise HTTPException(404)
    if user["role"] == "artist" and (r.get("artist_user_id") != user["id"] or r["status"] not in ("draft", "rejected")):
        raise HTTPException(403, "Cannot edit this release")
    if user["role"] != "super_admin" and r["tenant_id"] != user.get("tenant_id"):
        raise HTTPException(403)
    upd = body.model_dump()
    upd["updated_at"] = now_iso()
    await db.releases.update_one({"id": rid}, {"$set": upd, "$push": {"history": {"at": now_iso(), "by": user["id"], "by_name": user["name"], "action": "edited"}}})
    new_r = await db.releases.find_one({"id": rid}, {"_id": 0})
    return {"release": new_r}


def _file_signature(file_id: str) -> str:
    """Stateless HMAC token allowing external services (e.g. TRB) to fetch a file by URL."""
    import hmac, hashlib
    return hmac.new(JWT_SECRET.encode(), file_id.encode(), hashlib.sha256).hexdigest()[:32]


def _public_file_url(file_id: Optional[str]) -> Optional[str]:
    """Build a publicly fetchable URL TRB can pull from."""
    if not file_id:
        return None
    base = os.environ.get("PUBLIC_BASE_URL") or ""
    sig = _file_signature(file_id)
    return f"{base}/api/b2b/files/{file_id}?sig={sig}" if base else f"/api/b2b/files/{file_id}?sig={sig}"


async def _build_trb_create_payload(release: dict) -> dict:
    """Map an internal release doc to TRB v1 create payload."""
    rd = release.get("release_date") or datetime.now(timezone.utc).strftime("%Y-%m-%d")
    return {
        "title": release["title"],
        "primary_artists": [release["primary_artist"]],
        "release_type": release.get("release_type", "single"),
        "release_date": rd,
        "genre": release.get("genre") or "Pop",
        "language": (release.get("language") or "en").upper(),
        "explicit": release.get("explicit", False),
        "upc": release.get("upc"),
        "tracks": [
            {
                "title": t.get("title"),
                "primary_artists": [release["primary_artist"]],
                "track_number": i + 1,
                "explicit": bool(t.get("explicit") or release.get("explicit", False)),
                "isrc": t.get("isrc"),
            }
            for i, t in enumerate(release.get("tracks") or [])
        ],
    }


def _fetch_local_file(file_id: str):
    """Return (bytes, filename, content_type) for one of our local upload records."""
    # NOTE: synchronous Mongo would block — use sync motor pattern via separate client
    from pymongo import MongoClient
    sync_client = MongoClient(os.environ["MONGO_URL"])
    rec = sync_client[os.environ["DB_NAME"]].b2b_files.find_one({"id": file_id, "is_deleted": False})
    sync_client.close()
    if not rec:
        return None
    data, ct = get_object(rec["storage_path"])
    return data, rec.get("original_filename") or f"{file_id}.bin", rec.get("content_type") or ct


async def _call_trb_submit(release: dict, tenant: Optional[dict]) -> dict:
    """Submit a release to TheRecordBase v1 API. Multi-step flow:
       1. POST /v1/releases — create draft
       2. POST /v1/releases/{id}/artwork — upload cover
       3. POST /v1/releases/{id}/tracks/{n}/audio — upload audio per track
       4. POST /v1/releases/{id}/submit — submit for review
    """
    if not TRB_API_KEY or not TRB_API_BASE:
        return {"status": "mocked", "reason": "TRB credentials not configured"}

    base = f"{TRB_API_BASE.rstrip('/')}/v1"
    auth_headers = {"Authorization": f"Bearer {TRB_API_KEY}"}
    steps = []
    trb_id: Optional[str] = None

    try:
        # Step 1: Create draft release
        create_payload = await _build_trb_create_payload(release)
        r = requests.post(f"{base}/releases", headers={**auth_headers, "Content-Type": "application/json"},
                          json=create_payload, timeout=30)
        steps.append({"step": "create", "code": r.status_code, "body": _safe_body(r)})
        if r.status_code >= 300:
            return {"status": "error", "step": "create", "code": r.status_code, "body": _safe_body(r), "steps": steps}
        trb_id = (r.json() or {}).get("id")

        # Step 2: Upload cover art (if available)
        if release.get("cover_art_file_id") and trb_id:
            f = _fetch_local_file(release["cover_art_file_id"])
            if f:
                data, filename, ct = f
                a = requests.post(f"{base}/releases/{trb_id}/artwork",
                                  headers=auth_headers, files={"file": (filename, data, ct)}, timeout=120)
                steps.append({"step": "artwork", "code": a.status_code, "body": _safe_body(a)})

        # Step 3: Upload each track's audio
        for i, t in enumerate(release.get("tracks") or []):
            if not t.get("audio_file_id"):
                continue
            f = _fetch_local_file(t["audio_file_id"])
            if not f:
                continue
            data, filename, ct = f
            tn = i + 1
            au = requests.post(f"{base}/releases/{trb_id}/tracks/{tn}/audio",
                               headers=auth_headers, files={"file": (filename, data, ct)}, timeout=180)
            steps.append({"step": f"audio_track_{tn}", "code": au.status_code, "body": _safe_body(au)})

        # Step 4: Submit for TRB review
        s = requests.post(f"{base}/releases/{trb_id}/submit", headers=auth_headers, timeout=30)
        steps.append({"step": "submit", "code": s.status_code, "body": _safe_body(s)})

        ok = all(200 <= st.get("code", 500) < 300 for st in steps)
        return {
            "status": "sent" if ok else "partial",
            "trb_release_id": trb_id,
            "steps": steps,
        }
    except Exception as e:
        log.error(f"TRB submit failed for {release['id']}: {e}")
        return {"status": "error", "error": str(e), "trb_release_id": trb_id, "steps": steps}


async def _call_trb_patch(trb_id: str, patch: dict) -> dict:
    if not TRB_API_KEY or not TRB_API_BASE:
        return {"status": "mocked"}
    base = f"{TRB_API_BASE.rstrip('/')}/v1"
    try:
        r = requests.patch(f"{base}/releases/{trb_id}",
                           headers={"Authorization": f"Bearer {TRB_API_KEY}", "Content-Type": "application/json"},
                           json=patch, timeout=30)
        return {"status": "sent" if r.status_code < 300 else "error", "code": r.status_code, "body": _safe_body(r)}
    except Exception as e:
        return {"status": "error", "error": str(e)}


async def _call_trb_list() -> List[dict]:
    """Fetch all releases from TRB."""
    if not TRB_API_KEY or not TRB_API_BASE:
        return []
    timeout = float(os.environ.get("TRB_API_LIST_TIMEOUT_SECONDS", "5"))
    try:
        r = requests.get(
            f"{TRB_API_BASE.rstrip('/')}/v1/releases",
            headers={"Authorization": f"Bearer {TRB_API_KEY}"},
            timeout=timeout,
        )
        if r.status_code >= 300:
            return []
        body = r.json() if r.text else {}
        return body.get("releases", []) if isinstance(body, dict) else []
    except Exception as e:
        log.error(f"TRB list failed: {e}")
        return []


# Cached health state (populated by background task)
trb_health_state: dict = {
    "account": {"ok": False, "code": None, "checked_at": None},
    "uploads": {"ok": False, "code": None, "checked_at": None, "note": "Not yet probed"},
    "last_full_check_at": None,
}


async def _probe_trb_health() -> dict:
    """Ping TRB to determine whether key auth and upload endpoints are healthy."""
    if not TRB_API_KEY or not TRB_API_BASE:
        return {
            "account": {"ok": False, "code": None, "note": "TRB key not configured"},
            "uploads": {"ok": False, "code": None, "note": "TRB key not configured"},
            "last_full_check_at": now_iso(),
        }
    base = f"{TRB_API_BASE.rstrip('/')}/v1"
    headers = {"Authorization": f"Bearer {TRB_API_KEY}"}
    out = {"last_full_check_at": now_iso()}
    # Account
    try:
        r = requests.get(f"{base}/account", headers=headers, timeout=10)
        out["account"] = {"ok": r.status_code == 200, "code": r.status_code, "checked_at": now_iso()}
    except Exception as e:
        out["account"] = {"ok": False, "code": None, "checked_at": now_iso(), "note": str(e)[:120]}

    # Upload health probe — find a TRB release, send 1-byte multipart to artwork endpoint.
    # 200/201/204/422 (e.g. payload too small) means the route is alive; 403 maintenance HTML means down.
    try:
        rels = await _call_trb_list()
        target_id = rels[0]["id"] if rels else None
        if not target_id:
            out["uploads"] = {"ok": False, "code": None, "checked_at": now_iso(), "note": "No releases available to probe"}
        else:
            r = requests.post(
                f"{base}/releases/{target_id}/artwork",
                headers=headers,
                files={"file": ("probe.txt", b"x", "text/plain")},
                timeout=15,
            )
            is_maintenance = r.status_code == 403 and "text/html" in (r.headers.get("content-type") or "")
            # 422 / 400 = route is alive and validating; 200/201/204 = success; 403+html = maintenance block
            ok = (200 <= r.status_code < 300) or r.status_code in (400, 422)
            out["uploads"] = {
                "ok": ok and not is_maintenance,
                "code": r.status_code,
                "checked_at": now_iso(),
                "note": "Maintenance page" if is_maintenance else ("Live" if ok else f"HTTP {r.status_code}"),
            }
    except Exception as e:
        out["uploads"] = {"ok": False, "code": None, "checked_at": now_iso(), "note": str(e)[:120]}
    return out


@api.get("/admin/trb-health")
async def admin_trb_health(_=Depends(require_roles("super_admin", "admin"))):
    return trb_health_state


def _safe_body(r):
    try:
        return r.json()
    except Exception:
        return (r.text or "")[:400]


@api.delete("/releases/{rid}")
async def delete_release(rid: str, user=Depends(get_current_user)):
    r = await db.releases.find_one({"id": rid})
    if not r:
        raise HTTPException(404)
    # Permissions: super_admin always, tenant_super_admin for own tenant,
    # artist for own draft/rejected releases.
    if user["role"] == "super_admin":
        pass
    elif user["role"] == "tenant_super_admin" and r["tenant_id"] == user.get("tenant_id"):
        pass
    elif user["role"] == "tenant_admin" and r["tenant_id"] == user.get("tenant_id") and r["status"] in ("draft", "submitted", "rejected"):
        pass
    elif user["role"] == "artist" and r.get("artist_user_id") == user["id"] and r["status"] in ("draft", "rejected"):
        pass
    else:
        raise HTTPException(403, "Cannot delete this release")
    await db.releases.delete_one({"id": rid})
    return {"ok": True}


def _can_transition(role: str, from_state: str, to_state: str) -> bool:
    table = {
        "artist": {("draft", "submitted"), ("rejected", "submitted")},
        "tenant_admin": {
            ("submitted", "in_review"),
            ("in_review", "label_approved"),
            ("in_review", "rejected"),
            ("submitted", "rejected"),
        },
        "tenant_super_admin": {
            ("submitted", "in_review"),
            ("in_review", "label_approved"),
            ("label_approved", "pending_platform_review"),
            ("in_review", "rejected"),
            ("label_approved", "rejected"),
        },
        # Super admin (The Record Base staff) does final platform QC before delivery
        "super_admin": {
            ("pending_platform_review", "delivering"),
            ("delivering", "live"),
            ("pending_platform_review", "rejected"),
            ("live", "takedown"),
            *{(a, b) for a in RELEASE_STATES for b in RELEASE_STATES if a != b},
        },
        # Admin (TRB staff helper) — same as super_admin
        "admin": {(a, b) for a in RELEASE_STATES for b in RELEASE_STATES if a != b},
    }
    return (from_state, to_state) in table.get(role, set())


@api.post("/releases/{rid}/transition")
async def transition_release(rid: str, to: str, body: ReleaseActionReq, user=Depends(get_current_user)):
    if to not in RELEASE_STATES:
        raise HTTPException(400, "Invalid state")
    r = await db.releases.find_one({"id": rid})
    if not r:
        raise HTTPException(404)
    if user["role"] != "super_admin" and r["tenant_id"] != user.get("tenant_id"):
        raise HTTPException(403)
    if user["role"] == "artist" and r.get("artist_user_id") != user["id"]:
        raise HTTPException(403)
    if not _can_transition(user["role"], r["status"], to):
        raise HTTPException(400, f"Cannot move from {r['status']} to {to} as {user['role']}")
    await db.releases.update_one({"id": rid}, {
        "$set": {"status": to, "updated_at": now_iso()},
        "$push": {"history": {"at": now_iso(), "by": user["id"], "by_name": user["name"], "action": f"→ {to}", "note": body.note}},
    })
    # Auto-call The Record Base API when transitioning to delivering
    if to == "delivering":
        full = await db.releases.find_one({"id": rid}, {"_id": 0})
        tenant = await db.tenants.find_one({"id": r["tenant_id"]}, {"_id": 0}) if r.get("tenant_id") else None
        trb_result = await _call_trb_submit(full, tenant)
        await db.releases.update_one({"id": rid}, {
            "$set": {
                "trb_sync_status": trb_result.get("status"),
                "trb_release_id": trb_result.get("trb_release_id"),
                "trb_last_response": trb_result,
                "trb_synced_at": now_iso(),
            },
            "$push": {"history": {
                "at": now_iso(), "by": "system", "by_name": "TRB API",
                "action": f"trb_sync: {trb_result.get('status')}",
                "note": str(trb_result.get("body") or trb_result.get("error") or "")[:200],
            }},
        })
    # Auto-create royalty + analytics seeds when going live
    if to == "live":
        await _seed_release_metrics(rid, r["tenant_id"])
    return {"ok": True}


async def _seed_release_metrics(rid: str, tid: str):
    """Generate plausible analytics and royalty snapshots for a newly live release."""
    import random
    streams = random.randint(5000, 250000)
    gross = round(streams * 0.0038, 2)
    fees = round(gross * 0.20, 2)
    net = round(gross - fees, 2)
    period = datetime.now(timezone.utc).strftime("%Y-%m")
    await db.royalties.insert_one({
        "id": str(uuid.uuid4()), "release_id": rid, "tenant_id": tid,
        "period": period, "currency": "USD",
        "gross": gross, "fees": fees, "net_payable": net,
        "status": "open", "created_at": now_iso(),
    })
    await db.analytics_snapshots.insert_one({
        "id": str(uuid.uuid4()), "release_id": rid, "tenant_id": tid,
        "window": "30d", "streams": streams,
        "listeners": int(streams * 0.78),
        "saves": int(streams * 0.11),
        "top_markets": ["US", "GB", "DE", "MX", "BR"],
        "top_dsp": "spotify",
        "by_dsp": {
            "spotify": int(streams * 0.62),
            "apple_music": int(streams * 0.18),
            "youtube_music": int(streams * 0.08),
            "amazon_music": int(streams * 0.06),
            "deezer": int(streams * 0.03),
            "tidal": int(streams * 0.03),
        },
        "created_at": now_iso(),
    })


# ───── Royalties & Analytics ─────
@api.get("/royalties")
async def list_royalties(user=Depends(get_current_user)):
    if user["role"] == "super_admin":
        q = {}
    elif user["role"] == "artist":
        # only royalties tied to releases they own
        rels = await db.releases.find({"artist_user_id": user["id"]}, {"id": 1, "_id": 0}).to_list(500)
        rid_list = [r["id"] for r in rels]
        q = {"release_id": {"$in": rid_list}}
    else:
        q = {"tenant_id": user["tenant_id"]}
    docs = await db.royalties.find(q, {"_id": 0}).sort("created_at", -1).to_list(500)
    return {"royalties": docs}


@api.get("/analytics")
async def get_analytics(user=Depends(get_current_user)):
    if user["role"] == "super_admin":
        q = {}
    elif user["role"] == "artist":
        rels = await db.releases.find({"artist_user_id": user["id"]}, {"id": 1, "_id": 0}).to_list(500)
        rid_list = [r["id"] for r in rels]
        q = {"release_id": {"$in": rid_list}}
    else:
        q = {"tenant_id": user["tenant_id"]}
    snaps = await db.analytics_snapshots.find(q, {"_id": 0}).to_list(500)
    total = sum(s["streams"] for s in snaps)
    by_dsp = {}
    for s in snaps:
        for k, v in (s.get("by_dsp") or {}).items():
            by_dsp[k] = by_dsp.get(k, 0) + v
    return {"snapshots": snaps, "total_streams": total, "by_dsp": by_dsp}


# ───── File Uploads ─────
@api.post("/upload")
async def upload(file: UploadFile = File(...), kind: str = Form("any"), user=Depends(get_current_user)):
    normalized_kind = (kind or "any").strip().lower().replace(" ", "_")
    max_bytes = 1 * 1024 * 1024 * 1024 if normalized_kind == "audio" else 25 * 1024 * 1024 if normalized_kind in {"cover_art", "artwork", "image"} else 100 * 1024 * 1024
    data = await file.read()
    if len(data) > max_bytes:
        max_mb = max_bytes // (1024 * 1024)
        raise HTTPException(413, f"File too large (max {max_mb}MB)")
    ext = file.filename.rsplit(".", 1)[-1].lower() if "." in file.filename else "bin"
    fid = str(uuid.uuid4())
    safe_kind = "audio" if normalized_kind == "audio" else "artwork" if normalized_kind in {"cover_art", "artwork", "image"} else "files"
    tenant_or_user = user.get("tenant_id") or user["id"]
    path = f"uploads/b2b/{tenant_or_user}/{safe_kind}/{fid}.{ext}"
    res = put_object(path, data, file.content_type or "application/octet-stream")
    rec = {
        "id": fid, "storage_path": res["path"],
        "original_filename": file.filename,
        "content_type": file.content_type, "size": res.get("size", len(data)),
        "kind": normalized_kind, "file_slot": safe_kind, "owner_id": user["id"], "tenant_id": user.get("tenant_id"),
        "is_deleted": False, "created_at": now_iso(),
    }
    await db.files.insert_one(rec)
    return {"file": {k: v for k, v in rec.items() if k != "_id"}}


@api.get("/files/{fid}")
async def download_file(fid: str, request: Request, auth: Optional[str] = Query(None), sig: Optional[str] = Query(None)):
    # HMAC signed link (used by external services like TRB)
    if sig and sig == _file_signature(fid):
        rec = await db.files.find_one({"id": fid, "is_deleted": False})
        if not rec:
            raise HTTPException(404)
        data, ct = get_object(rec["storage_path"])
        return FastResponse(content=data, media_type=rec.get("content_type") or ct)
    # accept token via query for <img> tags
    if auth and not request.cookies.get(B2B_ACCESS_COOKIE) and not request.headers.get("Authorization"):
        try:
            payload = jwt.decode(auth, JWT_SECRET, algorithms=[JWT_ALGORITHM])
            user = await db.users.find_one({"id": payload["sub"]})
            if not user:
                raise HTTPException(401)
        except jwt.PyJWTError:
            raise HTTPException(401)
    else:
        user = await get_current_user(request)
    rec = await db.files.find_one({"id": fid, "is_deleted": False})
    if not rec:
        raise HTTPException(404)
    # scope: owner, same tenant, or super_admin
    if user["role"] != "super_admin":
        if rec.get("tenant_id") and rec["tenant_id"] != user.get("tenant_id"):
            raise HTTPException(403)
    data, ct = get_object(rec["storage_path"])
    return FastResponse(content=data, media_type=rec.get("content_type") or ct)


# ───── TheRecordBase API passthrough ─────
@api.post("/admin/wipe-releases")
async def wipe_releases(_=Depends(require_roles("super_admin"))):
    """Hard-delete every release, royalty statement, and analytics snapshot.
    Use to reset the platform state — typically followed by /admin/sync-from-trb."""
    r1 = await db.releases.delete_many({})
    r2 = await db.royalties.delete_many({})
    r3 = await db.analytics_snapshots.delete_many({})
    return {"ok": True, "deleted": {"releases": r1.deleted_count, "royalties": r2.deleted_count, "analytics": r3.deleted_count}}


def _map_trb_status(s: Optional[str]) -> str:
    """Translate TRB platform status into our internal state machine."""
    s = (s or "").lower()
    mapping = {
        "draft": "draft",
        "submitted": "pending_platform_review",
        "in_review": "pending_platform_review",
        "approved": "delivering",
        "delivering": "delivering",
        "delivered": "live",
        "live": "live",
        "rejected": "rejected",
        "takedown": "takedown",
    }
    return mapping.get(s, "draft")


@api.post("/admin/sync-from-trb")
async def sync_from_trb(_=Depends(require_roles("super_admin", "admin"))):
    """Pull every release from TRB and upsert into local DB.
    Releases that don't already exist locally get attached to the demo tenant."""
    trb_releases = await _call_trb_list()
    if not trb_releases:
        return {"ok": True, "imported": 0, "updated": 0, "note": "TRB returned no releases or call failed"}

    demo_tenant = await db.tenants.find_one({"slug": "northsound"}, {"_id": 0, "id": 1})
    fallback_tid = demo_tenant["id"] if demo_tenant else None

    imported = 0
    updated = 0
    for trb_r in trb_releases:
        trb_id = trb_r.get("id")
        if not trb_id:
            continue
        existing = await db.releases.find_one({"trb_release_id": trb_id})
        primary_artists = trb_r.get("primary_artists") or []
        primary_artist = primary_artists[0] if primary_artists else (trb_r.get("primary_artist") or "Unknown Artist")
        tracks = [
            {
                "title": t.get("title"),
                "duration_sec": t.get("duration_sec"),
                "isrc": t.get("isrc") if t.get("isrc") not in ("Not Assigned", None) else None,
                "trb_track_id": t.get("id"),
            }
            for t in (trb_r.get("tracks") or [])
        ]
        mapped_status = _map_trb_status(trb_r.get("status") or trb_r.get("release_status"))
        common = {
            "title": trb_r.get("title"),
            "primary_artist": primary_artist,
            "release_type": "single" if len(tracks) <= 1 else ("ep" if len(tracks) <= 6 else "album"),
            "genre": trb_r.get("genre") or "Pop",
            "release_date": trb_r.get("release_date"),
            "upc": trb_r.get("upc") if trb_r.get("upc") not in ("Not Assigned", None) else None,
            "explicit": bool(trb_r.get("explicit") or trb_r.get("is_explicit")),
            "language": (trb_r.get("language") or "en").lower(),
            "territories": ["worldwide"],
            "dsps": [],
            "tracks": tracks,
            "trb_release_id": trb_id,
            "trb_sync_status": "sent",
            "trb_synced_at": now_iso(),
            "status": mapped_status,
            "updated_at": now_iso(),
        }
        if existing:
            await db.releases.update_one({"id": existing["id"]}, {"$set": common})
            updated += 1
        else:
            doc = {
                "id": str(uuid.uuid4()),
                "tenant_id": fallback_tid,
                "artist_user_id": None,
                "created_by": "trb_import",
                "history": [{"at": now_iso(), "by": "system", "by_name": "TRB Import", "action": "imported_from_trb"}],
                "created_at": now_iso(),
                **common,
            }
            await db.releases.insert_one(doc)
            imported += 1

    return {"ok": True, "imported": imported, "updated": updated, "total_trb": len(trb_releases)}


@api.post("/trb/sync/{rid}")
async def trb_sync(rid: str, user=Depends(require_roles("super_admin", "tenant_super_admin"))):
    """Manually (re)submit a release to TheRecordBase distribution API."""
    r = await db.releases.find_one({"id": rid}, {"_id": 0})
    if not r:
        raise HTTPException(404)
    tenant = await db.tenants.find_one({"id": r["tenant_id"]}, {"_id": 0}) if r.get("tenant_id") else None
    result = await _call_trb_submit(r, tenant)
    await db.releases.update_one({"id": rid}, {
        "$set": {
            "trb_sync_status": result.get("status"),
            "trb_release_id": result.get("trb_release_id"),
            "trb_last_response": result,
            "trb_synced_at": now_iso(),
        },
        "$push": {"history": {
            "at": now_iso(), "by": user["id"], "by_name": user["name"],
            "action": f"manual trb_sync: {result.get('status')}",
            "note": str(result.get("body") or result.get("error") or "")[:200],
        }},
    })
    return result


# ───── Seed ─────
async def seed():
    # indexes
    await db.users.create_index("email", unique=True)
    await db.users.create_index("tenant_id")
    await db.tenants.create_index("slug", unique=True)
    await db.releases.create_index("tenant_id")
    await db.releases.create_index("artist_user_id")
    await db.onboarding_invites.create_index("token", unique=True)
    await db.artist_invites.create_index("token", unique=True)
    await db.files.create_index("owner_id")

    admin_email = os.environ.get("B2B_SUPER_ADMIN_EMAIL", "owner@therecordbase.com")
    admin_name = os.environ.get("B2B_SUPER_ADMIN_NAME", "The Record Base Owner")
    admin_password = os.environ.get("B2B_SUPER_ADMIN_PASSWORD", "").strip()
    existing = await db.users.find_one({"email": admin_email})
    if not existing:
        if not admin_password:
            log.warning("Skipping B2B super_admin seed because B2B_SUPER_ADMIN_PASSWORD is not configured.")
        else:
            await db.users.insert_one({
                "id": str(uuid.uuid4()), "email": admin_email,
                "name": admin_name, "role": "super_admin",
                "tenant_id": None, "password_hash": hash_password(admin_password),
                "status": "active", "created_at": now_iso(),
            })
            log.info(f"Seeded super_admin: {admin_email}")
    else:
        update_doc = {}
        if admin_password and not verify_password(admin_password, existing["password_hash"]):
            update_doc["password_hash"] = hash_password(admin_password)
        if existing.get("name") != admin_name:
            update_doc["name"] = admin_name
        if update_doc:
            await db.users.update_one({"email": admin_email}, {"$set": update_doc})

    # Demo tenant + users stay opt-in so production does not create accounts
    # with fixed credentials during startup.
    if B2B_DEMO_SEED_ENABLED:
        demo_owner_password = os.environ.get("B2B_DEMO_OWNER_PASSWORD", "").strip()
        demo_admin_password = os.environ.get("B2B_DEMO_ADMIN_PASSWORD", "").strip()
        demo_artist_password = os.environ.get("B2B_DEMO_ARTIST_PASSWORD", "").strip()
        if not all([demo_owner_password, demo_admin_password, demo_artist_password]):
            log.warning("Skipping B2B demo seed because demo passwords are not fully configured.")
            return

        demo_tenant = await db.tenants.find_one({"slug": "northsound"})
        if not demo_tenant:
            tid = str(uuid.uuid4())
            demo_tenant = {
                "id": tid, "name": "NorthSound Records", "slug": "northsound",
                "plan": "pro", "status": "active",
                "branding": {"accent_color": "#F59E0B", "logo_url": None, "primary_domain": "northsound.demo"},
                "created_at": now_iso(),
            }
            await db.tenants.insert_one(demo_tenant)

            # Seed demo tenant + users (artist, A&R, owner) — but NO demo releases.
            # All releases come from the real TRB account via background sync.
            owner_id = str(uuid.uuid4())
            admin_id = str(uuid.uuid4())
            artist_id = str(uuid.uuid4())
            await db.users.insert_many([
                {"id": owner_id, "email": "owner@northsound.demo", "name": "Sarah Bassey",
                 "role": "tenant_super_admin", "tenant_id": tid,
                 "password_hash": hash_password(demo_owner_password), "status": "active", "created_at": now_iso()},
                {"id": admin_id, "email": "ar@northsound.demo", "name": "Marcus A&R",
                 "role": "tenant_admin", "tenant_id": tid,
                 "password_hash": hash_password(demo_admin_password), "status": "active", "created_at": now_iso()},
                {"id": artist_id, "email": "artist@northsound.demo", "name": "Ayra Nova",
                 "role": "artist", "tenant_id": tid,
                 "password_hash": hash_password(demo_artist_password), "status": "active", "created_at": now_iso()},
            ])
            await db.artists.insert_one({
                "id": str(uuid.uuid4()), "tenant_id": tid, "user_id": artist_id,
                "name": "Ayra Nova", "legal_name": "Ayra Nova",
                "email": "artist@northsound.demo", "created_at": now_iso(),
            })
            log.info("Seeded demo tenant + users (no demo releases — TRB is the source of truth)")



async def startup_b2b():
    if db is None:
        raise RuntimeError("B2B database is not attached")
    init_storage()
    try:
        await seed()
        await _ensure_chat_seed()
    except Exception as e:
        log.error(f"Seed error: {e}")
    if not B2B_ENABLE_PERIODIC_TRB_SYNC:
        log.info("Periodic TRB sync disabled; use /api/b2b/admin/sync-from-trb for manual sync.")
        return
    # Background TRB pull every 60s
    import asyncio
    global b2b_periodic_sync_task
    if b2b_periodic_sync_task is None or b2b_periodic_sync_task.done():
        b2b_periodic_sync_task = asyncio.create_task(_periodic_trb_sync())


async def _periodic_trb_sync():
    """Every 60s, probe TRB health + pull releases from TRB and upsert locally."""
    import asyncio
    global trb_health_state
    await asyncio.sleep(5)  # delay first run after startup
    while True:
        try:
            # Probe health (cheap, runs every 60s alongside the pull)
            trb_health_state = await _probe_trb_health()

            trb_releases = await _call_trb_list()
            if trb_releases:
                demo_tenant = await db.tenants.find_one({"slug": "northsound"}, {"_id": 0, "id": 1})
                fallback_tid = demo_tenant["id"] if demo_tenant else None
                imported = updated = 0
                for trb_r in trb_releases:
                    trb_id = trb_r.get("id")
                    if not trb_id:
                        continue
                    existing = await db.releases.find_one({"trb_release_id": trb_id})
                    primary_artists = trb_r.get("primary_artists") or []
                    pa = primary_artists[0] if primary_artists else "Unknown Artist"
                    tracks = [
                        {
                            "title": t.get("title"),
                            "duration_sec": t.get("duration_sec"),
                            "isrc": t.get("isrc") if t.get("isrc") not in ("Not Assigned", None) else None,
                            "trb_track_id": t.get("id"),
                        }
                        for t in (trb_r.get("tracks") or [])
                    ]
                    mapped_status = _map_trb_status(trb_r.get("status") or trb_r.get("release_status"))
                    common = {
                        "title": trb_r.get("title"),
                        "primary_artist": pa,
                        "release_type": "single" if len(tracks) <= 1 else ("ep" if len(tracks) <= 6 else "album"),
                        "genre": trb_r.get("genre") or "Pop",
                        "release_date": trb_r.get("release_date"),
                        "upc": trb_r.get("upc") if trb_r.get("upc") not in ("Not Assigned", None) else None,
                        "explicit": bool(trb_r.get("explicit") or trb_r.get("is_explicit")),
                        "language": (trb_r.get("language") or "en").lower(),
                        "tracks": tracks,
                        "trb_release_id": trb_id,
                        "trb_sync_status": "sent",
                        "trb_synced_at": now_iso(),
                        "status": mapped_status,
                        "updated_at": now_iso(),
                    }
                    if existing:
                        await db.releases.update_one({"id": existing["id"]}, {"$set": common})
                        updated += 1
                    else:
                        doc = {
                            "id": str(uuid.uuid4()),
                            "tenant_id": fallback_tid,
                            "artist_user_id": None,
                            "created_by": "trb_import",
                            "territories": ["worldwide"], "dsps": [],
                            "history": [{"at": now_iso(), "by": "system", "by_name": "TRB Auto-Sync", "action": "imported_from_trb"}],
                            "created_at": now_iso(),
                            **common,
                        }
                        await db.releases.insert_one(doc)
                        imported += 1
                if imported or updated:
                    log.info(f"[trb-sync] imported={imported} updated={updated}")
        except Exception as e:
            log.error(f"[trb-sync] error: {e}")
        await asyncio.sleep(60)


async def shutdown_b2b():
    global b2b_periodic_sync_task
    if b2b_periodic_sync_task and not b2b_periodic_sync_task.done():
        b2b_periodic_sync_task.cancel()
        try:
            await b2b_periodic_sync_task
        except asyncio.CancelledError:
            pass
    b2b_periodic_sync_task = None
