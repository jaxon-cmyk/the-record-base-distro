"""DistroGrid tenant, developer API, and administration surface.

The module deliberately stores DistroGrid ownership on the canonical TRB
``releases`` collection.  It must never grow a second release catalog.
"""

from __future__ import annotations

import hashlib
import json
import os
import re
import secrets
import uuid
import asyncio
from html import escape
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Awaitable, Callable, Literal, Optional

import bcrypt
import jwt
import requests
from fastapi import APIRouter, BackgroundTasks, Depends, File, Header, HTTPException, Query, Request, Response, UploadFile
from pydantic import BaseModel, EmailStr, Field


router = APIRouter(prefix="/api/distrogrid", tags=["DistroGrid"])
# Nginx maps the public DistroGrid host's /api/v1 path here. Keeping the
# internal prefix distinct prevents dg_* credentials from granting access to
# the smaller account-level TRB API Portal mounted at /api/v1.
public_api = APIRouter(prefix="/api/distrogrid/v1", tags=["DistroGrid API v1"])
db = None
_moderation_runner: Optional[Callable[[str], Awaitable[None]]] = None
_admin_resolver: Optional[Callable[[Request, str], Awaitable[dict]]] = None
_asset_uploader: Optional[Callable[..., Awaitable[dict]]] = None
_branding_logo_uploader: Optional[Callable[..., Awaitable[dict]]] = None
_branding_favicon_uploader: Optional[Callable[..., Awaitable[dict]]] = None
_email_sender: Optional[Callable[..., Awaitable[Optional[dict]]]] = None
_credential_encryptor: Optional[Callable[[str], str]] = None
_credential_decryptor: Optional[Callable[[str], str]] = None

ACCESS_COOKIE = "distrogrid_access_token"
REFRESH_COOKIE = "distrogrid_refresh_token"
JWT_ALGORITHM = "HS256"

PORTAL_PLANS = {
    "starter": {"name": "Starter", "monthly": 79, "annual": 790, "artists": 50, "submissions": 250, "staff": 3, "portals": 1, "features": ["branded_portal", "custom_domain", "artist_self_service", "artist_invites", "team_roles", "release_metadata", "label_review", "automatic_quality_review", "delivery_tracking", "statements", "branded_email", "standard_support"], "highlights": ["Custom portal domain and SSL", "Branded artist sign-in", "3 staff seats", "Label review and release status", "Branded transactional email", "Standard support"]},
    "pro": {"name": "Pro", "monthly": 199, "annual": 1990, "artists": 250, "submissions": 2000, "staff": 10, "portals": 1, "features": ["branded_portal", "custom_domain", "artist_self_service", "artist_invites", "team_roles", "release_metadata", "label_review", "automatic_quality_review", "delivery_tracking", "statements", "branded_email", "bulk_metadata", "catalog_migration", "content_id", "advanced_analytics", "data_exports", "priority_support"], "highlights": ["Everything in Starter", "10 staff seats", "Catalog migration center", "Content ID requests", "Bulk metadata operations", "Exports and priority support"]},
    "scale": {"name": "Scale", "monthly": 399, "annual": 3990, "artists": 1000, "submissions": 10000, "staff": None, "portals": None, "features": ["branded_portal", "custom_domain", "artist_self_service", "artist_invites", "team_roles", "release_metadata", "label_review", "automatic_quality_review", "delivery_tracking", "statements", "branded_email", "bulk_metadata", "catalog_migration", "content_id", "advanced_analytics", "data_exports", "sub_labels", "multiple_portals", "scheduled_exports", "advanced_reporting", "priority_support"], "highlights": ["Everything in Pro", "Unlimited staff seats", "Sub-label hierarchy", "Multiple branded portals", "Scheduled data exports", "Advanced operational reporting"]},
    "enterprise": {"name": "Enterprise", "monthly": None, "annual": None, "artists": None, "submissions": None, "staff": None, "portals": None, "features": ["branded_portal", "custom_domain", "artist_self_service", "artist_invites", "team_roles", "release_metadata", "label_review", "automatic_quality_review", "delivery_tracking", "statements", "branded_email", "bulk_metadata", "catalog_migration", "content_id", "advanced_analytics", "data_exports", "sub_labels", "multiple_portals", "scheduled_exports", "advanced_reporting", "sso_scim", "custom_sla", "service_accounts", "warehouse_exports", "dedicated_onboarding"], "highlights": ["Everything in Scale", "SSO and SCIM", "Custom SLA and data retention", "Dedicated onboarding", "Warehouse export options", "Service accounts"]},
}

API_PLANS = {
    "launch": {"name": "Launch API", "monthly": 149, "annual": 1490, "requests": 25000, "submissions": 500, "labels": 2, "keys": 3, "webhooks": 5, "rpm": 60, "retention_days": 7, "features": ["test_live_environments", "release_api", "asset_api", "metadata_api", "submission_api", "delivery_reads", "catalog_reads", "royalty_reads", "signed_webhooks", "request_logs"], "highlights": ["Test and live environments", "Release, metadata, and asset APIs", "3 live API keys", "5 signed webhook endpoints", "7-day request and webhook logs", "60 requests per minute"]},
    "growth": {"name": "Growth API", "monthly": 399, "annual": 3990, "requests": 250000, "submissions": 5000, "labels": 10, "keys": 10, "webhooks": 15, "rpm": 300, "retention_days": 30, "features": ["test_live_environments", "release_api", "asset_api", "metadata_api", "submission_api", "delivery_reads", "catalog_reads", "royalty_reads", "signed_webhooks", "request_logs", "batch_operations", "migration_api", "priority_support"], "highlights": ["Everything in Launch", "Batch release operations", "Catalog migration endpoints", "10 live keys and 15 webhooks", "30-day request logs", "300 requests per minute"]},
    "scale": {"name": "Scale API", "monthly": 899, "annual": 8990, "requests": 1000000, "submissions": 25000, "labels": 25, "keys": 25, "webhooks": 50, "rpm": 1000, "retention_days": 90, "features": ["test_live_environments", "release_api", "asset_api", "metadata_api", "submission_api", "delivery_reads", "catalog_reads", "royalty_reads", "signed_webhooks", "request_logs", "batch_operations", "migration_api", "service_accounts", "advanced_exports", "bulk_status", "technical_contact", "priority_support"], "highlights": ["Everything in Growth", "Service accounts", "Bulk delivery-status operations", "Advanced catalog exports", "90-day request logs", "Named technical contact"]},
    "enterprise": {"name": "Enterprise API", "monthly": None, "annual": None, "requests": None, "submissions": None, "labels": None, "keys": None, "webhooks": None, "rpm": None, "retention_days": None, "features": ["test_live_environments", "release_api", "asset_api", "metadata_api", "submission_api", "delivery_reads", "catalog_reads", "royalty_reads", "signed_webhooks", "request_logs", "batch_operations", "migration_api", "service_accounts", "advanced_exports", "bulk_status", "technical_contact", "ddex_ingestion", "warehouse_exports", "sso_scim", "dedicated_infrastructure", "custom_retention", "custom_sla"], "highlights": ["Everything in Scale API", "Custom throughput and capacity", "DDEX ingestion", "Warehouse exports", "SSO and SCIM", "Custom SLA and retention"]},
}

API_SCOPES = {
    "releases:read", "releases:write", "assets:write", "submissions:write",
    "delivery:read", "royalties:read", "webhooks:manage",
}
TENANT_PERMISSIONS = {
    "releases:view", "releases:create", "releases:approve", "artists:manage",
    "team:manage", "branding:manage", "emails:send", "api:manage", "billing:view", "royalties:view", "content_id:request",
}
ROLE_PERMISSIONS = {
    "owner": TENANT_PERMISSIONS - {"releases:create"},
    "admin": TENANT_PERMISSIONS - {"releases:create"},
    "staff": {"releases:view", "releases:approve", "artists:manage"},
    "reviewer": {"releases:view", "releases:approve"},
    "finance": {"releases:view", "billing:view", "royalties:view"},
    "support": {"releases:view"},
    "artist": {"releases:view", "releases:create", "artists:manage", "royalties:view", "content_id:request"},
    "label_client": {"releases:view", "releases:create", "artists:manage", "royalties:view", "content_id:request"},
}
STAFF_ROLES = {"owner", "admin", "staff", "reviewer", "finance", "support"}
ARTIST_ROLES = {"artist", "label_client"}
ARTIST_WRITE_ROLES = ARTIST_ROLES | {"owner", "admin", "staff"}
RELEASE_WRITE_ROLES = ARTIST_ROLES
MATERIAL_FIELDS = {"title", "primary_artists", "label_name", "release_date", "tracks", "territories", "selected_delivery_stores", "copyright"}
LOCKED_RELEASE_STATES = {"approved", "delivering", "delivered", "live", "submitted_to_provider", "rejected"}
DOMAIN_CNAME_TARGET = os.getenv("DISTROGRID_DOMAIN_CNAME_TARGET", "wl.therecordbase.com").strip().lower().rstrip(".")
DOMAIN_QUEUE_DIR = Path(os.getenv("DISTROGRID_DOMAIN_QUEUE_DIR", "/var/lib/therecordbase/distrogrid-domain-queue"))
MANAGED_PORTAL_DOMAIN_SUFFIX = ".therecordbase.com"


def configure(mongo_db, *, moderation_runner=None, admin_resolver=None, asset_uploader=None, branding_logo_uploader=None, branding_favicon_uploader=None, email_sender=None, credential_encryptor=None, credential_decryptor=None) -> None:
    global db, _moderation_runner, _admin_resolver, _asset_uploader, _branding_logo_uploader, _branding_favicon_uploader, _email_sender, _credential_encryptor, _credential_decryptor
    db = mongo_db
    _moderation_runner = moderation_runner
    _admin_resolver = admin_resolver
    _asset_uploader = asset_uploader
    _branding_logo_uploader = branding_logo_uploader
    _branding_favicon_uploader = branding_favicon_uploader
    _email_sender = email_sender
    _credential_encryptor = credential_encryptor
    _credential_decryptor = credential_decryptor


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def normalize_hostname(value: Optional[str]) -> str:
    host = str(value or "").strip().lower().split(",", 1)[0]
    if "://" in host:
        host = host.split("://", 1)[1]
    return host.split("/", 1)[0].split(":", 1)[0].strip(".")


def normalize_portal_slug(value: Optional[str]) -> str:
    slug = str(value or "").strip().lower()
    slug = re.sub(r"[^a-z0-9]+", "-", slug).strip("-")
    return slug[:48].strip("-")


def is_managed_portal_hostname(tenant: dict, hostname: str) -> bool:
    """Allow only the tenant's own first-party portal hostname.

    This keeps reserved TRB services (admin, API, marketing, etc.) out of the
    tenant-domain flow while allowing a provisioned name such as
    ``trbmusicgroup.therecordbase.com`` to use the regular CNAME and HTTPS
    automation.
    """
    slug = normalize_portal_slug(tenant.get("portal_slug"))
    host = normalize_hostname(hostname)
    return bool(slug) and host == f"{slug}{MANAGED_PORTAL_DOMAIN_SUFFIX}"


def tenant_has_hostname(tenant: dict, hostname: str) -> bool:
    host = normalize_hostname(hostname)
    if not host:
        return False
    if host == normalize_hostname(tenant.get("primary_domain")):
        return True
    return any(
        host == normalize_hostname(entry.get("hostname")) and entry.get("status") == "verified"
        for entry in (tenant.get("domains") or []) if isinstance(entry, dict)
    )


def tenant_portal_base_url(tenant: dict) -> str:
    """Return the public base URL for a tenant without exposing platform chrome."""
    primary_domain = normalize_hostname(tenant.get("primary_domain"))
    if primary_domain and tenant_has_hostname(tenant, primary_domain):
        return f"https://{primary_domain}"
    slug = normalize_portal_slug(tenant.get("portal_slug"))
    return f"https://distrogrid.therecordbase.com/{slug}" if slug else "https://distrogrid.therecordbase.com"


def tenant_portal_url(tenant: dict, path: str) -> str:
    return f"{tenant_portal_base_url(tenant).rstrip('/')}/{path.lstrip('/')}"


def domain_connection_instructions(hostname: str) -> dict:
    """Return the exact, registrar-neutral DNS directions for a portal hostname."""
    host = normalize_hostname(hostname)
    return {
        "hostname": host,
        "record_type": "CNAME",
        # DNS hosts are shown in full so labels such as
        # ``artists.portal.example.com`` cannot be shortened incorrectly.
        "record_name": host,
        "record_value": DOMAIN_CNAME_TARGET,
        "record_target": DOMAIN_CNAME_TARGET,
        "requirements": [
            "Create this record at the DNS provider for your domain.",
            "Use a subdomain such as portal.yourlabel.com; apex domains are not supported by this CNAME workflow.",
            "If your provider supports proxying, set this record to DNS-only while DistroGrid verifies it and issues HTTPS.",
        ],
        "automation": "DistroGrid checks DNS automatically, then creates and renews a Let's Encrypt TLS certificate after the CNAME resolves.",
    }


def enqueue_domain_provisioning(tenant_id: str, hostname: str) -> None:
    """Atomically hand an allowlisted tenant hostname to the root-only provisioner."""
    host = normalize_hostname(hostname)
    if not tenant_id or not host:
        raise ValueError("Tenant and hostname are required for domain provisioning")
    DOMAIN_QUEUE_DIR.mkdir(parents=True, exist_ok=True)
    request_id = hashlib.sha256(f"{tenant_id}:{host}".encode()).hexdigest()[:32]
    destination = DOMAIN_QUEUE_DIR / f"{request_id}.json"
    temporary = DOMAIN_QUEUE_DIR / f".{request_id}.{secrets.token_hex(8)}.tmp"
    temporary.write_text(json.dumps({
        "version": 1,
        "request_id": request_id,
        "tenant_id": tenant_id,
        "hostname": host,
        "cname_target": DOMAIN_CNAME_TARGET,
        "requested_at": now_iso(),
    }, separators=(",", ":")), encoding="utf-8")
    os.replace(temporary, destination)


def json_safe(document: Optional[dict]) -> Optional[dict]:
    if document is None:
        return None
    result = dict(document)
    result.pop("_id", None)
    result.pop("password_hash", None)
    result.pop("key_hash", None)
    result.pop("secret_hash", None)
    result.pop("token_hash", None)
    if isinstance(result.get("email_identity"), dict):
        result["email_identity"] = {key: value for key, value in result["email_identity"].items() if key != "api_key_ciphertext"}
    return result


def tenant_entitlements(tenant: Optional[dict]) -> dict:
    """Return the exact plan-backed capabilities available to a tenant."""
    tenant = tenant or {}
    portal_plan_key = tenant.get("portal_plan")
    api_plan_key = tenant.get("api_plan")
    portal = PORTAL_PLANS.get(portal_plan_key, {}) if portal_plan_key else {}
    api = API_PLANS.get(api_plan_key, {}) if api_plan_key else {}
    artist_limit = tenant.get("artist_limit")
    if artist_limit is None:
        artist_limit = portal.get("artists")
    return {
        "portal_plan": portal_plan_key,
        "api_plan": api_plan_key,
        "portal_features": sorted(portal.get("features") or []),
        "api_features": sorted(api.get("features") or []),
        "limits": {
            "artists": artist_limit,
            "portal_submissions_per_year": portal.get("submissions"),
            "staff": portal.get("staff"),
            "portals": portal.get("portals"),
            "api_requests_per_month": api.get("requests"),
            "api_submissions_per_year": api.get("submissions"),
            "label_nodes": api.get("labels"),
            "api_keys": api.get("keys"),
            "webhook_endpoints": api.get("webhooks"),
            "requests_per_minute": api.get("rpm"),
            "log_retention_days": api.get("retention_days"),
        },
    }


def hash_password(value: str) -> str:
    return bcrypt.hashpw(value.encode(), bcrypt.gensalt()).decode()


def verify_password(value: str, hashed: str) -> bool:
    try:
        return bcrypt.checkpw(value.encode(), hashed.encode())
    except Exception:
        return False


def _token(user: dict, token_type: str, lifetime: timedelta) -> str:
    payload = {
        "sub": user["id"], "tenant_id": user.get("tenant_id"), "role": user.get("role"),
        "aud": "distrogrid", "type": token_type,
        "iat": datetime.now(timezone.utc), "exp": datetime.now(timezone.utc) + lifetime,
    }
    return jwt.encode(payload, os.environ["JWT_SECRET"], algorithm=JWT_ALGORITHM)


def set_auth_cookies(response: Response, user: dict) -> None:
    common = {"httponly": True, "secure": True, "samesite": "none", "path": "/"}
    response.set_cookie(ACCESS_COOKIE, _token(user, "access", timedelta(hours=1)), max_age=3600, **common)
    response.set_cookie(REFRESH_COOKIE, _token(user, "refresh", timedelta(days=30)), max_age=2592000, **common)


async def current_user(request: Request) -> dict:
    token = request.cookies.get(ACCESS_COOKIE)
    authorization = request.headers.get("authorization", "")
    if not token and authorization.startswith("Bearer "):
        token = authorization[7:]
    try:
        payload = jwt.decode(token or "", os.environ["JWT_SECRET"], algorithms=[JWT_ALGORITHM], audience="distrogrid")
    except jwt.ExpiredSignatureError as exc:
        raise HTTPException(401, "DistroGrid session expired") from exc
    except jwt.InvalidTokenError as exc:
        raise HTTPException(401, "DistroGrid authentication required") from exc
    if payload.get("type") != "access":
        raise HTTPException(401, "Invalid token type")
    user = await db.distrogrid_users.find_one({"id": payload.get("sub"), "status": "active"})
    if not user:
        raise HTTPException(401, "DistroGrid user not found")
    tenant = await db.distrogrid_tenants.find_one({"id": user.get("tenant_id")})
    if not tenant or tenant.get("status") not in {"active", "sandbox"}:
        raise HTTPException(403, "DistroGrid tenant is not active")
    return json_safe(user)


def require_tenant_roles(*roles: str):
    async def dependency(user=Depends(current_user)):
        if user.get("role") not in roles:
            raise HTTPException(403, "Tenant permission required")
        return user
    return dependency


def normalized_permissions(role: str, requested: Optional[list[str]] = None) -> list[str]:
    if requested is None:
        return sorted(ROLE_PERMISSIONS.get(role, set()))
    unknown = set(requested) - TENANT_PERMISSIONS
    if unknown:
        raise HTTPException(422, f"Unknown tenant permissions: {', '.join(sorted(unknown))}")
    permissions = set(requested)
    if role not in ARTIST_ROLES:
        permissions.discard("releases:create")
    return sorted(permissions)


def has_tenant_permission(user: dict, permission: str) -> bool:
    if permission == "releases:create" and user.get("role") not in ARTIST_ROLES:
        return False
    if user.get("role") == "owner":
        return True
    assigned = user.get("permissions")
    return permission in (set(assigned) if assigned is not None else ROLE_PERMISSIONS.get(user.get("role"), set()))


def require_tenant_permission(user: dict, permission: str) -> None:
    if not has_tenant_permission(user, permission):
        raise HTTPException(403, f"Tenant permission required: {permission}")


async def require_admin(request: Request, permission: str) -> dict:
    if not _admin_resolver:
        raise HTTPException(503, "DistroGrid administration is not configured")
    return await _admin_resolver(request, permission)


async def audit(*, action: str, actor: str, tenant_id: Optional[str] = None, target: Optional[str] = None, before=None, after=None, reason=None, request_id=None) -> None:
    await db.distrogrid_audit_events.insert_one({
        "id": str(uuid.uuid4()), "action": action, "actor": actor, "tenant_id": tenant_id,
        "target": target, "before": before, "after": after, "reason": reason,
        "request_id": request_id, "created_at": now_iso(),
    })


class ApplicationCreate(BaseModel):
    company_name: str = Field(min_length=2, max_length=160)
    contact_name: str = Field(min_length=2, max_length=120)
    email: EmailStr
    products: list[Literal["portal", "api"]] = Field(min_length=1)
    portal_plan: Optional[Literal["starter", "pro", "scale", "enterprise"]] = None
    api_plan: Optional[Literal["launch", "growth", "scale", "enterprise"]] = None
    billing_cycle: Literal["monthly", "annual"] = "annual"
    website: Optional[str] = Field(default=None, max_length=300)
    expected_artists: Optional[int] = Field(default=None, ge=0)
    expected_submissions: Optional[int] = Field(default=None, ge=0)
    notes: Optional[str] = Field(default=None, max_length=3000)


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    audience: Literal["staff", "artist"] = "artist"
    hostname: Optional[str] = Field(default=None, max_length=255)
    portal_slug: Optional[str] = Field(default=None, max_length=64)
    remember_me: bool = False


class TenantCreate(BaseModel):
    company_name: str = Field(min_length=2, max_length=160)
    owner_name: str = Field(min_length=2, max_length=120)
    owner_email: EmailStr
    password: Optional[str] = Field(default=None, min_length=12, max_length=128)
    onboarding_method: Literal["email", "manual"] = "email"
    portal_plan: Optional[str] = None
    api_plan: Optional[str] = None
    status: Literal["active"] = "active"
    brand_name: Optional[str] = Field(default=None, max_length=120)
    portal_slug: Optional[str] = Field(default=None, max_length=64)
    primary_color: str = Field(default="#6D5DFB", pattern=r"^#[0-9A-Fa-f]{6}$")
    accent_color: str = Field(default="#38E8C6", pattern=r"^#[0-9A-Fa-f]{6}$")
    support_email: Optional[EmailStr] = None
    artist_signup_enabled: bool = True
    label_review_required: bool = True
    artist_limit: Optional[int] = Field(default=None, ge=0, le=1_000_000)


class TenantDomainUpdate(BaseModel):
    hostname: str = Field(min_length=4, max_length=255)
    status: Literal["pending", "verified", "disabled"] = "pending"
    make_primary: bool = True


class PortalSlugUpdate(BaseModel):
    portal_slug: str = Field(min_length=2, max_length=48, pattern=r"^[a-z0-9]+(?:-[a-z0-9]+)*$")


class PortalDomainRequest(BaseModel):
    hostname: str = Field(min_length=4, max_length=255)


class DomainProvisioningResult(BaseModel):
    """Status posted by the local, root-owned domain provisioner only."""

    hostname: str = Field(min_length=4, max_length=255)
    state: Literal["dns_pending", "provisioning", "active", "error"]
    detail: Optional[str] = Field(default=None, max_length=1000)
    certificate_expires_at: Optional[str] = Field(default=None, max_length=80)


class TenantMemberCreate(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    email: EmailStr
    password: str = Field(min_length=12, max_length=128)
    role: Literal["admin", "staff", "reviewer", "finance", "support", "artist", "label_client"]
    permissions: Optional[list[str]] = None


class TenantInvitationCreate(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    email: EmailStr
    role: Literal["admin", "staff", "reviewer", "finance", "support", "artist", "label_client"] = "artist"
    permissions: Optional[list[str]] = None


class TenantMemberUpdate(BaseModel):
    role: Optional[Literal["admin", "staff", "reviewer", "finance", "support", "artist", "label_client"]] = None
    status: Optional[Literal["active", "suspended"]] = None
    permissions: Optional[list[str]] = None


class TenantInvitationAccept(BaseModel):
    token: str = Field(min_length=24, max_length=300)
    password: str = Field(min_length=12, max_length=128)


class ArtistIdentityCreate(BaseModel):
    name: str = Field(min_length=1, max_length=160)
    spotify_uri: Optional[str] = Field(default=None, max_length=300)
    apple_artist_id: Optional[str] = Field(default=None, max_length=120)


class ArtistIdentityUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=160)
    spotify_uri: Optional[str] = Field(default=None, max_length=300)
    apple_artist_id: Optional[str] = Field(default=None, max_length=120)
    status: Optional[Literal["active", "inactive"]] = None


class AdminTenantStatusUpdate(BaseModel):
    status: Literal["sandbox", "active", "suspended", "offboarding"]
    reason: str = Field(min_length=3, max_length=1000)


class AdminTenantKybUpdate(BaseModel):
    status: Literal["verified", "rejected", "pending"]
    reason: str = Field(min_length=3, max_length=1000)


class AdminTenantCapacityUpdate(BaseModel):
    """A tenant-specific roster cap; null returns to its plan's default cap."""

    artist_limit: Optional[int] = Field(default=None, ge=0, le=1_000_000)
    reason: str = Field(min_length=3, max_length=1000)


class AdminReleaseAction(BaseModel):
    action: Literal["rescan", "request_fixes", "approve", "retry_delivery"]
    reason: str = Field(min_length=3, max_length=1000)


class AdminReasonRequest(BaseModel):
    reason: str = Field(min_length=3, max_length=1000)


class BrandingUpdate(BaseModel):
    brand_name: Optional[str] = Field(default=None, max_length=120)
    logo_url: Optional[str] = Field(default=None, max_length=1000)
    primary_color: Optional[str] = Field(default=None, pattern=r"^#[0-9A-Fa-f]{6}$")
    accent_color: Optional[str] = Field(default=None, pattern=r"^#[0-9A-Fa-f]{6}$")
    typography: Optional[str] = Field(default=None, max_length=80)
    support_email: Optional[EmailStr] = None
    portal_copy: Optional[str] = Field(default=None, max_length=2000)


class TenantEmailIdentityUpdate(BaseModel):
    """A verified sender identity for tenant transactional messages.

    The raw Resend credential is accepted only for this request and is never
    returned by any tenant or portal response.
    """

    from_email: EmailStr
    reply_to_email: Optional[EmailStr] = None
    resend_api_key: str = Field(min_length=12, max_length=500)


class TenantPortalEmailSend(BaseModel):
    """An auditable, single-recipient operational email from a portal."""

    recipient_user_id: str = Field(min_length=1, max_length=100)
    subject: str = Field(min_length=1, max_length=180)
    body: str = Field(min_length=1, max_length=6000)
    idempotency_key: str = Field(min_length=12, max_length=160)


class ContentIdRequest(BaseModel):
    requested: bool
    rights_certified: bool = False
    notes: Optional[str] = Field(default=None, max_length=1000)


class PayoutRequest(BaseModel):
    amount_cents: int = Field(ge=1, le=100_000_000)


class ExistingTrbCatalogTransferRequest(BaseModel):
    confirmation: Literal["IMPORT"]
    release_ids: list[str] = Field(min_length=1, max_length=100)


class ReleaseCreate(BaseModel):
    # A portal draft is intentionally allowed to begin empty. The complete
    # delivery requirements are enforced by submit_to_label after the artist
    # has worked through the upload workspace.
    title: str = Field(default="", max_length=200)
    primary_artists: list[str] = Field(default_factory=list)
    label_name: str = Field(default="", max_length=160)
    release_date: Optional[str] = None
    tracks: list[dict[str, Any]] = Field(default_factory=list)
    territories: list[str] = Field(default_factory=lambda: ["worldwide"])
    selected_delivery_stores: list[str] = Field(default_factory=list)
    copyright: Optional[str] = Field(default=None, max_length=300)
    metadata: dict[str, Any] = Field(default_factory=dict)


class ReleaseUpdate(BaseModel):
    # Drafts may remain incomplete until submit_to_label applies the full
    # store-facing validation.  Keep this aligned with ReleaseCreate so an
    # artist can save an empty or partially completed draft more than once.
    title: Optional[str] = Field(default=None, max_length=200)
    primary_artists: Optional[list[str]] = None
    label_name: Optional[str] = Field(default=None, max_length=160)
    release_date: Optional[str] = None
    tracks: Optional[list[dict[str, Any]]] = None
    territories: Optional[list[str]] = None
    selected_delivery_stores: Optional[list[str]] = None
    copyright: Optional[str] = None
    metadata: Optional[dict[str, Any]] = None
    reason: Optional[str] = Field(default=None, max_length=1000)


class DecisionRequest(BaseModel):
    decision: Literal["approve", "request_changes", "reject"]
    reason: Optional[str] = Field(default=None, max_length=1000)


class AdminApplicationDecision(BaseModel):
    decision: Literal["approve", "reject", "request_information"]
    reason: str = Field(min_length=2, max_length=2000)


class ApiKeyCreate(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    environment: Literal["test", "live"] = "test"
    scopes: list[str] = Field(default_factory=lambda: ["releases:read"])


class WebhookCreate(BaseModel):
    url: str = Field(min_length=12, max_length=1000, pattern=r"^https://")
    events: list[str] = Field(min_length=1)
    name: str = Field(min_length=1, max_length=100)


@router.get("/plans")
async def plans():
    return {"portal": PORTAL_PLANS, "api": API_PLANS, "api_access_bundled_with_portal": False, "legacy_trb_api_portal_included": False}


@router.post("/applications", status_code=201)
async def create_application(payload: ApplicationCreate):
    if "portal" in payload.products and not payload.portal_plan:
        raise HTTPException(422, "Choose a white-label portal plan")
    if "api" in payload.products and not payload.api_plan:
        raise HTTPException(422, "Choose a DistroGrid API plan")
    application_data = payload.model_dump()
    if "portal" not in payload.products:
        application_data["portal_plan"] = None
    if "api" not in payload.products:
        application_data["api_plan"] = None
    application = {"id": str(uuid.uuid4()), **application_data, "email": str(payload.email).lower(), "status": "submitted", "created_at": now_iso(), "updated_at": now_iso()}
    await db.distrogrid_applications.insert_one(application)
    return json_safe(application)


@router.get("/public/portal-context/{hostname}")
async def public_portal_context(hostname: str):
    host = normalize_hostname(hostname)
    if not host:
        raise HTTPException(404, "DistroGrid portal not found")
    tenant = await db.distrogrid_tenants.find_one({
        "status": {"$in": ["active", "sandbox"]},
        "$or": [
            {"primary_domain": host},
            {"domains": {"$elemMatch": {"hostname": host, "status": "verified"}}},
        ],
    })
    if not tenant:
        raise HTTPException(404, "DistroGrid portal not found")
    branding = tenant.get("branding") or {}
    return {
        "tenant_id": tenant["id"], "company_name": tenant.get("company_name"),
        "portal_slug": tenant.get("portal_slug"),
        "hostname": host, "branding": branding,
        "artist_signup_enabled": tenant.get("artist_signup_enabled", True),
        "staff_login_path": "/admin", "artist_login_path": "/login",
        "support_email": branding.get("support_email"),
    }


@router.get("/public/portal-context/by-slug/{portal_slug}")
async def public_portal_context_by_slug(portal_slug: str):
    slug = normalize_portal_slug(portal_slug)
    tenant = await db.distrogrid_tenants.find_one({
        "portal_slug": slug,
        "status": {"$in": ["active", "sandbox"]},
        "portal_plan": {"$ne": None},
    })
    if not tenant:
        raise HTTPException(404, "DistroGrid portal not found")
    branding = tenant.get("branding") or {}
    return {
        "tenant_id": tenant["id"], "company_name": tenant.get("company_name"),
        "portal_slug": slug, "hostname": "distrogrid.therecordbase.com", "branding": branding,
        "artist_signup_enabled": tenant.get("artist_signup_enabled", True),
        "staff_login_path": "/admin", "artist_login_path": "/login",
        "support_email": branding.get("support_email"),
    }


@router.post("/auth/login")
async def login(payload: LoginRequest, response: Response):
    user = await db.distrogrid_users.find_one({"email": str(payload.email).lower()})
    if not user or not verify_password(payload.password, user.get("password_hash", "")) or user.get("status") != "active":
        raise HTTPException(401, "Invalid email or password")
    tenant = await db.distrogrid_tenants.find_one({"id": user.get("tenant_id")})
    if not tenant:
        raise HTTPException(403, "DistroGrid tenant not found")
    request_host = normalize_hostname(payload.hostname)
    if payload.portal_slug:
        route_tenant = await db.distrogrid_tenants.find_one({"portal_slug": normalize_portal_slug(payload.portal_slug), "status": {"$in": ["active", "sandbox"]}})
        if not route_tenant or route_tenant.get("id") != tenant.get("id"):
            raise HTTPException(403, "This account does not belong to this portal")
    if request_host and not request_host.endswith("therecordbase.com") and request_host not in {"localhost", "127.0.0.1"}:
        if not tenant_has_hostname(tenant, request_host):
            raise HTTPException(403, "This account does not belong to this portal")
    allowed_roles = STAFF_ROLES if payload.audience == "staff" else ARTIST_ROLES
    if user.get("role") not in allowed_roles:
        raise HTTPException(403, f"Use the {payload.audience} sign-in with an eligible account")
    set_auth_cookies(response, user)
    await audit(action="auth.login", actor=user["id"], tenant_id=user.get("tenant_id"))
    return {"user": json_safe(user)}


@router.post("/auth/refresh")
async def refresh(request: Request, response: Response):
    try:
        payload = jwt.decode(request.cookies.get(REFRESH_COOKIE, ""), os.environ["JWT_SECRET"], algorithms=[JWT_ALGORITHM], audience="distrogrid")
    except jwt.InvalidTokenError as exc:
        raise HTTPException(401, "Refresh session expired") from exc
    if payload.get("type") != "refresh":
        raise HTTPException(401, "Invalid token type")
    user = await db.distrogrid_users.find_one({"id": payload.get("sub"), "status": "active"})
    if not user:
        raise HTTPException(401, "DistroGrid user not found")
    set_auth_cookies(response, user)
    return {"user": json_safe(user)}


@router.post("/auth/logout")
async def logout(response: Response):
    response.delete_cookie(ACCESS_COOKIE, path="/")
    response.delete_cookie(REFRESH_COOKIE, path="/")
    return {"ok": True}


@router.get("/me")
async def me(user=Depends(current_user)):
    tenant = await db.distrogrid_tenants.find_one({"id": user["tenant_id"]})
    return {
        "user": {**user, "permissions": normalized_permissions(user.get("role"), user.get("permissions"))},
        "tenant": json_safe(tenant),
        "entitlements": tenant_entitlements(tenant),
    }


@router.get("/tenant")
async def get_tenant(user=Depends(current_user)):
    tenant = await db.distrogrid_tenants.find_one({"id": user["tenant_id"]})
    return {**(json_safe(tenant) or {}), "entitlements": tenant_entitlements(tenant)}


@router.patch("/tenant/branding")
async def update_branding(payload: BrandingUpdate, request: Request, user=Depends(require_tenant_roles("owner", "admin"))):
    changes = {key: value for key, value in payload.model_dump().items() if value is not None}
    before = await db.distrogrid_tenants.find_one({"id": user["tenant_id"]}, {"branding": 1})
    if not before:
        raise HTTPException(404, "DistroGrid tenant not found")
    branding = {**((before or {}).get("branding") or {}), **changes}
    await db.distrogrid_tenants.update_one({"id": user["tenant_id"]}, {"$set": {"branding": branding, "updated_at": now_iso()}})
    await audit(action="tenant.branding.updated", actor=user["id"], tenant_id=user["tenant_id"], before=(before or {}).get("branding"), after=changes, request_id=request.headers.get("x-request-id"))
    return {"branding": branding}


@router.post("/tenant/branding/logo")
async def upload_branding_logo(request: Request, file: UploadFile = File(...), user=Depends(require_tenant_roles("owner", "admin"))):
    """Store a tenant logo after canonical image validation; no remote logo URL is required."""
    if not _branding_logo_uploader:
        raise HTTPException(503, "DistroGrid logo uploads are not configured")
    tenant = await db.distrogrid_tenants.find_one({"id": user["tenant_id"]})
    if not tenant:
        raise HTTPException(404, "DistroGrid tenant not found")
    result = await _branding_logo_uploader(tenant, user, file=file)
    logo_url = str(result.get("url") or result.get("image_url") or "")
    if not logo_url:
        raise HTTPException(503, "DistroGrid logo upload did not return a usable URL")
    branding = {**(tenant.get("branding") or {}), "logo_url": logo_url}
    await db.distrogrid_tenants.update_one({"id": user["tenant_id"]}, {"$set": {"branding": branding, "updated_at": now_iso()}})
    await audit(action="tenant.branding.logo_uploaded", actor=user["id"], tenant_id=user["tenant_id"], after={"filename": result.get("filename")}, request_id=request.headers.get("x-request-id"))
    return {"url": logo_url, "filename": result.get("filename"), "size_bytes": result.get("size_bytes"), "branding": branding}


@router.post("/tenant/branding/favicon")
async def upload_branding_favicon(request: Request, file: UploadFile = File(...), user=Depends(require_tenant_roles("owner", "admin"))):
    """Store a safe raster favicon; SVG is intentionally excluded from portal chrome."""
    require_tenant_permission(user, "branding:manage")
    if not _branding_favicon_uploader:
        raise HTTPException(503, "DistroGrid favicon uploads are not configured")
    tenant = await db.distrogrid_tenants.find_one({"id": user["tenant_id"]})
    if not tenant:
        raise HTTPException(404, "DistroGrid tenant not found")
    result = await _branding_favicon_uploader(tenant, user, file=file)
    favicon_url = str(result.get("url") or result.get("image_url") or "")
    if not favicon_url:
        raise HTTPException(503, "DistroGrid favicon upload did not return a usable URL")
    branding = {**(tenant.get("branding") or {}), "favicon_url": favicon_url}
    await db.distrogrid_tenants.update_one({"id": user["tenant_id"]}, {"$set": {"branding": branding, "updated_at": now_iso()}})
    await audit(action="tenant.branding.favicon_uploaded", actor=user["id"], tenant_id=user["tenant_id"], after={"filename": result.get("filename")}, request_id=request.headers.get("x-request-id"))
    return {"url": favicon_url, "filename": result.get("filename"), "size_bytes": result.get("size_bytes"), "branding": branding}


@router.put("/tenant/email-identity")
async def update_tenant_email_identity(payload: TenantEmailIdentityUpdate, request: Request, user=Depends(require_tenant_roles("owner", "admin"))):
    """Save a tenant-owned Resend key encrypted at rest for transactional mail."""
    require_tenant_permission(user, "branding:manage")
    if not _credential_encryptor:
        raise HTTPException(503, "Secure tenant email storage is not configured")
    api_key = payload.resend_api_key.strip()
    if not api_key.startswith("re_"):
        raise HTTPException(422, "Enter a valid Resend API key")
    tenant = await db.distrogrid_tenants.find_one({"id": user["tenant_id"]})
    if not tenant:
        raise HTTPException(404, "DistroGrid tenant not found")
    identity = {
        "from_email": str(payload.from_email),
        "reply_to_email": str(payload.reply_to_email) if payload.reply_to_email else None,
        "api_key_ciphertext": _credential_encryptor(api_key),
        "api_key_suffix": api_key[-4:],
        "configured_at": now_iso(),
        "configured_by": user["id"],
    }
    await db.distrogrid_tenants.update_one({"id": user["tenant_id"]}, {"$set": {"email_identity": identity, "updated_at": now_iso()}})
    await audit(action="tenant.email_identity.configured", actor=user["id"], tenant_id=user["tenant_id"], after={"from_email": identity["from_email"], "api_key_suffix": identity["api_key_suffix"]}, request_id=request.headers.get("x-request-id"))
    return {"configured": True, "from_email": identity["from_email"], "reply_to_email": identity["reply_to_email"], "api_key_suffix": identity["api_key_suffix"], "configured_at": identity["configured_at"]}


@router.get("/tenant/email-identity")
async def get_tenant_email_identity(user=Depends(require_tenant_roles("owner", "admin"))):
    require_tenant_permission(user, "branding:manage")
    tenant = await db.distrogrid_tenants.find_one({"id": user["tenant_id"]}, {"email_identity": 1})
    identity = (tenant or {}).get("email_identity") or {}
    return {
        "configured": bool(identity.get("api_key_ciphertext")),
        "from_email": identity.get("from_email"),
        "reply_to_email": identity.get("reply_to_email"),
        "api_key_suffix": identity.get("api_key_suffix"),
        "configured_at": identity.get("configured_at"),
        "verification": identity.get("verification"),
    }


@router.post("/tenant/email-identity/verify")
async def verify_tenant_email_identity(request: Request, user=Depends(require_tenant_roles("owner", "admin"))):
    """Check the saved Resend key and sending-domain status without sending mail.

    This deliberately queries Resend's domain inventory instead of sending a
    probe message.  It keeps verification free of recipient consent, avoids
    accidental mail, and never returns the stored credential to the browser.
    """
    require_tenant_permission(user, "branding:manage")
    if not _credential_decryptor:
        raise HTTPException(503, "Secure tenant email storage is not configured")
    tenant = await db.distrogrid_tenants.find_one({"id": user["tenant_id"]})
    identity = (tenant or {}).get("email_identity") or {}
    ciphertext = identity.get("api_key_ciphertext")
    from_email = str(identity.get("from_email") or "").strip().lower()
    if not ciphertext or "@" not in from_email:
        raise HTTPException(409, "Save a From email and Resend API key before verifying")
    try:
        api_key = _credential_decryptor(ciphertext)
        response = await asyncio.to_thread(
            requests.get,
            "https://api.resend.com/domains",
            headers={"Authorization": f"Bearer {api_key}"},
            timeout=15,
        )
    except Exception as exc:
        raise HTTPException(503, "Could not reach Resend. Please try again.") from exc
    if response.status_code in {401, 403}:
        raise HTTPException(422, "Resend rejected this API key or it lacks domain-read access")
    if response.status_code >= 400:
        raise HTTPException(502, "Resend could not verify this sender right now")
    try:
        domains = (response.json() or {}).get("data") or []
    except ValueError as exc:
        raise HTTPException(502, "Resend returned an invalid verification response") from exc
    from_domain = from_email.rsplit("@", 1)[1]
    matching_domain = next((item for item in domains if str(item.get("name") or "").lower() == from_domain), None)
    status = str((matching_domain or {}).get("status") or "not_found").lower()
    capabilities = (matching_domain or {}).get("capabilities") or {}
    sending_enabled = capabilities.get("sending") in {None, "enabled"}
    verified = status == "verified" and sending_enabled
    verification = {
        "status": "verified" if verified else status,
        "from_domain": from_domain,
        "checked_at": now_iso(),
        "sending_enabled": sending_enabled if matching_domain else False,
    }
    await db.distrogrid_tenants.update_one(
        {"id": user["tenant_id"]},
        {"$set": {"email_identity.verification": verification, "updated_at": now_iso()}},
    )
    await audit(
        action="tenant.email_identity.verified",
        actor=user["id"],
        tenant_id=user["tenant_id"],
        after={"from_domain": from_domain, "status": verification["status"]},
        request_id=request.headers.get("x-request-id"),
    )
    return {
        "verified": verified,
        "verification": verification,
        "message": "Sender is verified and ready to send" if verified else "Resend does not show this sending domain as verified yet",
    }


@router.patch("/tenant/portal-slug")
async def update_portal_slug(payload: PortalSlugUpdate, request: Request, user=Depends(require_tenant_roles("owner", "admin"))):
    slug = normalize_portal_slug(payload.portal_slug)
    if len(slug) < 2 or slug in {"admin", "api", "www", "distrogrid", "signin", "signup", "login", "pricing", "developers"}:
        raise HTTPException(422, "Choose a valid portal URL name")
    tenant_id = user["tenant_id"]
    tenant = await db.distrogrid_tenants.find_one({"id": tenant_id})
    if not tenant or not tenant.get("portal_plan"):
        raise HTTPException(409, "A white-label portal plan is required to configure portal routing")
    conflict = await db.distrogrid_tenants.find_one({"portal_slug": slug, "id": {"$ne": tenant_id}})
    if conflict:
        raise HTTPException(409, "That portal URL name is already in use")
    before = await db.distrogrid_tenants.find_one({"id": tenant_id}, {"portal_slug": 1})
    await db.distrogrid_tenants.update_one({"id": tenant_id}, {"$set": {"portal_slug": slug, "updated_at": now_iso()}})
    await audit(action="tenant.portal_slug.updated", actor=user["id"], tenant_id=tenant_id, target=slug, before={"portal_slug": (before or {}).get("portal_slug")}, after={"portal_slug": slug}, request_id=request.headers.get("x-request-id"))
    return {"portal_slug": slug, "portal_url": f"https://distrogrid.therecordbase.com/{slug}"}


@router.post("/tenant/portal-domain")
async def request_portal_domain(payload: PortalDomainRequest, request: Request, user=Depends(require_tenant_roles("owner", "admin"))):
    host = normalize_hostname(payload.hostname)
    tenant_id = user["tenant_id"]
    tenant = await db.distrogrid_tenants.find_one({"id": tenant_id})
    if not tenant:
        raise HTTPException(404, "DistroGrid tenant not found")
    if not host or "." not in host:
        raise HTTPException(422, "Enter a complete portal hostname")
    if host.endswith(MANAGED_PORTAL_DOMAIN_SUFFIX) and not is_managed_portal_hostname(tenant, host):
        raise HTTPException(422, f"Use {tenant.get('portal_slug')}.therecordbase.com for this portal, or enter a domain you control")
    conflict = await db.distrogrid_tenants.find_one({"id": {"$ne": tenant_id}, "$or": [{"primary_domain": host}, {"domains.hostname": host}]})
    if conflict:
        raise HTTPException(409, "That domain is already assigned to another portal")
    if not tenant.get("portal_plan"):
        raise HTTPException(409, "A white-label portal plan is required to connect a custom domain")
    domains = [entry for entry in (tenant.get("domains") or []) if normalize_hostname(entry.get("hostname")) != host]
    instructions = domain_connection_instructions(host)
    domains.append({
        "hostname": host,
        "status": "pending",
        "dns_status": "pending",
        "certificate_status": "waiting_for_dns",
        "cname_target": DOMAIN_CNAME_TARGET,
        "instructions": instructions,
        "requested_by": user["id"],
        "updated_at": now_iso(),
    })
    await db.distrogrid_tenants.update_one({"id": tenant_id}, {"$set": {"domains": domains, "updated_at": now_iso()}})
    try:
        enqueue_domain_provisioning(tenant_id, host)
    except (OSError, ValueError) as exc:
        for entry in domains:
            if normalize_hostname(entry.get("hostname")) == host:
                entry.update({"certificate_status": "error", "last_error": "Automatic domain setup is temporarily unavailable.", "updated_at": now_iso()})
        await db.distrogrid_tenants.update_one({"id": tenant_id}, {"$set": {"domains": domains, "updated_at": now_iso()}})
        await audit(action="tenant.domain.request_failed", actor=user["id"], tenant_id=tenant_id, target=host, after={"status": "error"}, reason=str(exc)[:300], request_id=request.headers.get("x-request-id"))
        raise HTTPException(503, "Automatic domain setup is temporarily unavailable. Please try again shortly.")
    await audit(action="tenant.domain.requested", actor=user["id"], tenant_id=tenant_id, target=host, after={"status": "pending", "cname_target": DOMAIN_CNAME_TARGET}, request_id=request.headers.get("x-request-id"))
    return {
        "hostname": host,
        "status": "pending",
        "instructions": instructions,
        "message": "Add the CNAME record below. DistroGrid will verify DNS and issue HTTPS automatically.",
    }


@router.post("/tenant/portal-domain/check")
async def check_portal_domain(payload: PortalDomainRequest, request: Request, user=Depends(require_tenant_roles("owner", "admin"))):
    """Queue an immediate, safe recheck after the customer updates DNS."""
    host = normalize_hostname(payload.hostname)
    tenant_id = user["tenant_id"]
    tenant = await db.distrogrid_tenants.find_one({"id": tenant_id})
    if not tenant:
        raise HTTPException(404, "DistroGrid tenant not found")
    domains = list(tenant.get("domains") or [])
    matching = next((entry for entry in domains if normalize_hostname(entry.get("hostname")) == host), None)
    if not matching:
        raise HTTPException(404, "Request this custom domain before checking it")
    if matching.get("status") == "disabled":
        raise HTTPException(409, "This custom domain has been disabled")
    if matching.get("status") == "verified":
        return {"hostname": host, "status": "verified", "message": "This custom domain is already secure and connected.", "instructions": matching.get("instructions") or domain_connection_instructions(host)}
    try:
        enqueue_domain_provisioning(tenant_id, host)
    except (OSError, ValueError):
        raise HTTPException(503, "Automatic domain setup is temporarily unavailable. Please try again shortly.")
    matching.update({"dns_status": "checking", "certificate_status": "waiting_for_dns", "updated_at": now_iso()})
    await db.distrogrid_tenants.update_one({"id": tenant_id}, {"$set": {"domains": domains, "updated_at": now_iso()}})
    await audit(action="tenant.domain.check_requested", actor=user["id"], tenant_id=tenant_id, target=host, after={"status": "checking"}, request_id=request.headers.get("x-request-id"))
    return {"hostname": host, "status": "checking", "message": "DNS verification has been queued. We will issue HTTPS as soon as the CNAME resolves.", "instructions": matching.get("instructions") or domain_connection_instructions(host)}


@router.post("/internal/domains/{tenant_id}/provision-result")
async def record_domain_provisioning_result(
    tenant_id: str,
    payload: DomainProvisioningResult,
    request: Request,
    x_distrogrid_domain_token: Optional[str] = Header(default=None),
):
    """Accept a result from the local domain worker, never from a tenant session."""
    expected_token = os.getenv("DISTROGRID_DOMAIN_PROVISION_TOKEN", "")
    if not expected_token:
        raise HTTPException(503, "DistroGrid domain automation is not configured")
    if not x_distrogrid_domain_token or not secrets.compare_digest(x_distrogrid_domain_token, expected_token):
        raise HTTPException(403, "Invalid domain automation credential")
    host = normalize_hostname(payload.hostname)
    tenant = await db.distrogrid_tenants.find_one({"id": tenant_id})
    if not tenant:
        raise HTTPException(404, "DistroGrid tenant not found")
    domains = list(tenant.get("domains") or [])
    entry = next((item for item in domains if normalize_hostname(item.get("hostname")) == host), None)
    if not entry:
        raise HTTPException(404, "The requested hostname is not approved for this tenant")
    if entry.get("status") == "disabled":
        raise HTTPException(409, "The requested hostname has been disabled")

    timestamp = now_iso()
    detail = str(payload.detail or "").strip()[:1000] or None
    entry.update({"last_checked_at": timestamp, "updated_at": timestamp, "cname_target": DOMAIN_CNAME_TARGET})
    if payload.state == "active":
        entry.update({
            "status": "verified", "dns_status": "verified", "certificate_status": "active",
            "verified_at": timestamp, "certificate_issued_at": timestamp, "last_error": None,
        })
        if payload.certificate_expires_at:
            entry["certificate_expires_at"] = payload.certificate_expires_at
    elif payload.state == "provisioning":
        entry.update({"status": "pending", "dns_status": "verified", "certificate_status": "provisioning", "last_error": None})
    elif payload.state == "dns_pending":
        entry.update({"status": "pending", "dns_status": "pending", "certificate_status": "waiting_for_dns", "last_error": detail})
    else:
        entry.update({"status": "pending", "dns_status": "verified", "certificate_status": "retrying", "last_error": detail or "Certificate setup will be retried automatically."})

    update: dict[str, Any] = {"domains": domains, "updated_at": timestamp}
    if payload.state == "active":
        update["primary_domain"] = host
    await db.distrogrid_tenants.update_one({"id": tenant_id}, {"$set": update})
    await audit(
        action="tenant.domain.provisioning_result", actor="distrogrid-domain-automation", tenant_id=tenant_id,
        target=host, after={"state": payload.state, "certificate_status": entry.get("certificate_status")},
        reason=detail, request_id=request.headers.get("x-request-id"),
    )
    return {"hostname": host, "status": entry.get("status"), "state": payload.state, "certificate_status": entry.get("certificate_status")}


@router.get("/tenant/members")
async def tenant_members(user=Depends(require_tenant_roles("owner", "admin", "support"))):
    rows = await db.distrogrid_users.find({"tenant_id": user["tenant_id"]}, {"password_hash": 0}).sort("created_at", 1).to_list(1000)
    return {"data": [json_safe(row) for row in rows]}


async def enforce_staff_capacity(tenant_id: str, role: str, *, exclude_invitation_email: Optional[str] = None) -> None:
    if role not in STAFF_ROLES:
        return
    tenant = await db.distrogrid_tenants.find_one({"id": tenant_id})
    plan = PORTAL_PLANS.get((tenant or {}).get("portal_plan") or "starter", PORTAL_PLANS["starter"])
    capacity = plan.get("staff")
    if capacity is None:
        return
    active_staff = await db.distrogrid_users.count_documents({
        "tenant_id": tenant_id, "role": {"$in": list(STAFF_ROLES)}, "status": "active",
    })
    invitation_query = {
        "tenant_id": tenant_id, "role": {"$in": list(STAFF_ROLES)}, "status": "pending",
    }
    if exclude_invitation_email:
        invitation_query["email"] = {"$ne": exclude_invitation_email}
    pending_staff = await db.distrogrid_invitations.count_documents(invitation_query)
    if active_staff + pending_staff >= capacity:
        raise HTTPException(409, f"Staff account capacity reached for the {plan['name']} plan")


async def enforce_artist_capacity(tenant_id: str) -> None:
    tenant = await db.distrogrid_tenants.find_one({"id": tenant_id})
    plan = PORTAL_PLANS.get((tenant or {}).get("portal_plan") or "starter", PORTAL_PLANS["starter"])
    capacity = tenant.get("artist_limit") if tenant and tenant.get("artist_limit") is not None else plan.get("artists")
    if capacity is not None and await db.distrogrid_artists.count_documents({"tenant_id": tenant_id, "status": {"$ne": "inactive"}}) >= capacity:
        raise HTTPException(409, "Active artist capacity reached for this portal plan")


def tenant_transactional_email_ready(tenant: dict) -> bool:
    identity = tenant.get("email_identity") or {}
    verification = identity.get("verification") or {}
    return bool(
        identity.get("api_key_ciphertext")
        and identity.get("from_email")
        and verification.get("status") == "verified"
        and verification.get("sending_enabled")
    )


async def send_tenant_transactional_email(tenant: dict, *, to_email: str, subject: str, html: str, text: str, event_key: str) -> bool:
    """Use a tenant's verified Resend identity when configured.

    The invitation still exists if delivery fails, so the label can safely
    copy the one-time link without an unsafe retry creating a second account.
    """
    if not _email_sender or not tenant_transactional_email_ready(tenant):
        return False
    identity = tenant.get("email_identity") or {}
    ciphertext = identity.get("api_key_ciphertext")
    try:
        api_key = _credential_decryptor(ciphertext) if ciphertext and _credential_decryptor else None
        result = await _email_sender(
            to_email,
            subject,
            html,
            text=text,
            reply_to_email=identity.get("reply_to_email"),
            from_email=identity.get("from_email"),
            resend_api_key=api_key,
            include_standard_footer=False,
            headers={"Idempotency-Key": event_key},
        )
        return bool(result)
    except Exception:
        return False


def portal_transactional_email_html(tenant: dict, *, subject: str, paragraphs: list[str], action_label: str, action_url: str) -> str:
    """Render an accessible, tenant-branded lifecycle email with a safe link."""
    branding = tenant.get("branding") or {}
    brand = str(branding.get("brand_name") or tenant.get("company_name") or "Your label")
    support_email = str(branding.get("support_email") or "").strip()
    content = "".join(f'<p style="margin:0 0 16px">{escape(paragraph)}</p>' for paragraph in paragraphs if paragraph)
    support_line = f" Questions? Reply to this email or contact {support_email}." if support_email else " Questions? Reply to this email."
    return (
        "<!doctype html><html lang=\"en\" dir=\"ltr\"><head>"
        f"<title>{escape(subject)}</title></head><body style=\"margin:0;background:#f5f7fb;color:#1e2430;font-family:Arial,sans-serif\">"
        "<div lang=\"en\" dir=\"ltr\" style=\"max-width:620px;margin:24px auto;padding:32px;background:#fff;border:1px solid #e5e7eb;border-radius:16px\">"
        f"<p style=\"margin:0 0 20px;font-size:14px;font-weight:700;letter-spacing:.08em;color:#5546d8\">{escape(brand)}</p>"
        f"<h1 style=\"margin:0 0 20px;font-size:28px;line-height:1.25;color:#1e2430\">{escape(subject)}</h1>"
        f"<div style=\"font-size:16px;line-height:1.6;color:#344054\">{content}</div>"
        f"<p style=\"margin:24px 0\"><a href=\"{escape(action_url, quote=True)}\" style=\"display:inline-block;border-radius:10px;background:#5546d8;color:#ffffff;padding:13px 20px;font-size:16px;font-weight:700;text-decoration:none\">{escape(action_label)}</a></p>"
        f"<p style=\"margin:0;color:#667085;font-size:14px;line-height:1.6\">{escape(support_line)}</p>"
        "<p style=\"margin:28px 0 0;padding-top:18px;border-top:1px solid #eaecf0;color:#667085;font-size:12px\">This is an operational message from your distribution portal.</p>"
        "</div></body></html>"
    )


async def notify_release_lifecycle(tenant_id: str, release_id: str, event: str, event_at: str, *, reason: Optional[str] = None) -> None:
    """Notify only the users scoped to a release event; delivery never changes its state."""
    tenant = await db.distrogrid_tenants.find_one({"id": tenant_id}) or {}
    release = await db.releases.find_one({"id": release_id, "distrogrid_tenant_id": tenant_id})
    if not tenant or not release:
        return
    title = str(release.get("title") or "your release")
    brand = str((tenant.get("branding") or {}).get("brand_name") or tenant.get("company_name") or "your label")
    recipients: list[tuple[dict, str, list[str], str, str]] = []
    if event == "submitted":
        reviewers = await db.distrogrid_users.find({"tenant_id": tenant_id, "status": "active", "$or": [{"permissions": "releases:approve"}, {"role": {"$in": ["owner", "admin", "staff", "reviewer"]}}]}, {"password_hash": 0}).to_list(1000)
        recipients.extend((member, f"{title} is ready for review", [f"{title} was submitted and is ready for your label review.", "Review the release in your portal to approve it, request changes, or reject it."], "Review release", tenant_portal_url(tenant, f"/admin/workspace/releases/{release_id}")) for member in reviewers)
        submitter = await db.distrogrid_users.find_one({"id": release.get("distrogrid_submitter_id"), "tenant_id": tenant_id, "status": "active"}, {"password_hash": 0})
        if submitter:
            recipients.append((submitter, f"{title} was submitted to {brand}", [f"Your release {title} was submitted to {brand} for review.", "We’ll email you again when your label makes a decision."], "View your release", tenant_portal_url(tenant, f"/workspace/releases/{release_id}")))
    else:
        submitter = await db.distrogrid_users.find_one({"id": release.get("distrogrid_submitter_id"), "tenant_id": tenant_id, "status": "active"}, {"password_hash": 0})
        if not submitter:
            return
        if event == "approved":
            subject, paragraphs = f"{title} was approved", [f"{brand} approved your release {title} for quality review.", "We’ll keep you updated as it moves through the next steps."]
        elif event == "changes_requested":
            subject, paragraphs = f"Changes requested for {title}", [f"{brand} requested changes to your release {title}.", f"Reason: {reason.strip()}" if reason and reason.strip() else "Open your release to review the requested changes."]
        else:
            subject, paragraphs = f"{title} was not approved", [f"{brand} did not approve your release {title}.", f"Reason: {reason.strip()}" if reason and reason.strip() else "Contact your label if you have questions."]
        recipients.append((submitter, subject, paragraphs, "View your release", tenant_portal_url(tenant, f"/workspace/releases/{release_id}")))
    for recipient, subject, paragraphs, action_label, action_url in recipients:
        recipient_email = str(recipient.get("email") or "").strip().lower()
        if not recipient_email:
            continue
        delivered = await send_tenant_transactional_email(tenant, to_email=recipient_email, subject=subject, html=portal_transactional_email_html(tenant, subject=subject, paragraphs=paragraphs, action_label=action_label, action_url=action_url), text="\n\n".join([subject, *paragraphs, f"{action_label}: {action_url}"]), event_key=f"distrogrid-release-{release_id}-{event}-{event_at}-{recipient['id']}")
        await audit(action="release.lifecycle_email.sent" if delivered else "release.lifecycle_email.not_sent", actor="distrogrid-email", tenant_id=tenant_id, target=release_id, after={"event": event, "recipient_user_id": recipient["id"], "recipient_email": recipient_email, "sender_ready": tenant_transactional_email_ready(tenant)})


def portal_operational_email_html(tenant: dict, *, subject: str, body: str) -> str:
    """Render safe, branded plaintext content without exposing tenant HTML input."""
    branding = tenant.get("branding") or {}
    brand = str(branding.get("brand_name") or tenant.get("company_name") or "Your label")
    support_email = str(branding.get("support_email") or "").strip()
    safe_body = "<br/>".join(escape(line) or "&nbsp;" for line in body.strip().splitlines())
    support_line = f'<p style="margin:24px 0 0;color:#667085;font-size:14px">Questions? Reply to this email{f" or contact {escape(support_email)}" if support_email else ""}.</p>'
    return (
        "<!doctype html><html lang=\"en\" dir=\"ltr\"><head>"
        f"<title>{escape(subject)}</title></head><body style=\"margin:0;background:#f5f7fb;color:#1e2430;font-family:Arial,sans-serif\">"
        "<main lang=\"en\" dir=\"ltr\" style=\"max-width:620px;margin:24px auto;padding:32px;background:#fff;border:1px solid #e5e7eb;border-radius:16px\">"
        f"<p style=\"margin:0 0 20px;font-size:14px;font-weight:700;letter-spacing:.08em;color:#6d5dfb\">{escape(brand)}</p>"
        f"<h1 style=\"margin:0 0 20px;font-size:28px;line-height:1.25\">{escape(subject)}</h1>"
        f"<div style=\"font-size:16px;line-height:1.6;color:#344054\">{safe_body}</div>{support_line}"
        "<p style=\"margin:28px 0 0;padding-top:18px;border-top:1px solid #eaecf0;color:#98a2b3;font-size:12px\">This is an operational message from your distribution portal.</p>"
        "</main></body></html>"
    )


@router.post("/tenant/emails/send")
async def send_tenant_portal_email(payload: TenantPortalEmailSend, request: Request, user=Depends(require_tenant_roles("owner", "admin", "staff", "reviewer", "support", "finance"))):
    """Send one audited operational email to an active member of this tenant."""
    require_tenant_permission(user, "emails:send")
    recipient = await db.distrogrid_users.find_one({
        "id": payload.recipient_user_id,
        "tenant_id": user["tenant_id"],
        "status": "active",
    })
    if not recipient:
        raise HTTPException(404, "Choose an active portal user from this tenant")
    tenant = await db.distrogrid_tenants.find_one({"id": user["tenant_id"]}) or {}
    identity = tenant.get("email_identity") or {}
    verification = identity.get("verification") or {}
    if not identity.get("api_key_ciphertext"):
        raise HTTPException(409, "Connect a branded email identity before sending portal email")
    if verification.get("status") != "verified" or not verification.get("sending_enabled"):
        raise HTTPException(409, "Verify the branded sender before sending portal email")
    subject = payload.subject.strip()
    body = payload.body.strip()
    if not subject or not body:
        raise HTTPException(422, "Subject and message are required")
    existing = await db.distrogrid_portal_email_log.find_one({
        "tenant_id": user["tenant_id"], "idempotency_key": payload.idempotency_key,
    })
    if existing and existing.get("status") == "sent":
        return {"sent": True, "message": "This email was already sent.", "email_id": existing.get("id")}
    if existing:
        raise HTTPException(409, "A send with this idempotency key is already being processed. Refresh before trying again.")
    sent_today = await db.distrogrid_portal_email_log.count_documents({
        "tenant_id": user["tenant_id"], "created_at": {"$gte": (datetime.now(timezone.utc) - timedelta(days=1)).isoformat()}, "status": "sent",
    })
    if sent_today >= 100:
        raise HTTPException(429, "Daily portal email limit reached. Try again tomorrow.")
    email_id = str(uuid.uuid4())
    log = {
        "id": email_id, "tenant_id": user["tenant_id"], "recipient_user_id": recipient["id"],
        "recipient_email": str(recipient.get("email") or ""), "subject": subject,
        "body_character_count": len(body), "sender_user_id": user["id"],
        "idempotency_key": payload.idempotency_key, "status": "sending", "created_at": now_iso(),
    }
    await db.distrogrid_portal_email_log.insert_one(log)
    delivered = await send_tenant_transactional_email(
        tenant,
        to_email=log["recipient_email"],
        subject=subject,
        html=portal_operational_email_html(tenant, subject=subject, body=body),
        text=f"{subject}\n\n{body}",
        event_key=f"distrogrid-portal-email-{email_id}",
    )
    status = "sent" if delivered else "failed"
    await db.distrogrid_portal_email_log.update_one({"id": email_id}, {"$set": {"status": status, "sent_at": now_iso() if delivered else None}})
    await audit(
        action="tenant.portal_email.sent" if delivered else "tenant.portal_email.failed",
        actor=user["id"], tenant_id=user["tenant_id"], target=recipient["id"],
        after={"email_id": email_id, "recipient_email": log["recipient_email"], "subject": subject, "status": status},
        request_id=request.headers.get("x-request-id"),
    )
    if not delivered:
        raise HTTPException(502, "The portal email could not be sent. Check the verified sender and try again.")
    return {"sent": True, "message": "Email sent from your verified portal sender.", "email_id": email_id}


def require_role(user: dict, allowed_roles: set[str], message: str) -> None:
    if user.get("role") not in allowed_roles:
        raise HTTPException(403, message)


@router.post("/tenant/members", status_code=201)
async def create_tenant_member(payload: TenantMemberCreate, user=Depends(require_tenant_roles("owner", "admin"))):
    require_tenant_permission(user, "team:manage")
    email = str(payload.email).lower()
    if await db.distrogrid_users.find_one({"email": email}):
        raise HTTPException(409, "A DistroGrid user already uses this email")
    await enforce_staff_capacity(user["tenant_id"], payload.role)
    member = {
        "id": str(uuid.uuid4()), "tenant_id": user["tenant_id"], "name": payload.name,
        "email": email, "password_hash": hash_password(payload.password), "role": payload.role,
        "status": "active", "permissions": normalized_permissions(payload.role, payload.permissions),
        "created_at": now_iso(), "invited_by": user["id"],
    }
    await db.distrogrid_users.insert_one(member)
    await audit(action="tenant.member.created", actor=user["id"], tenant_id=user["tenant_id"], target=member["id"], after={"role": payload.role, "email": email})
    return json_safe(member)


@router.patch("/tenant/members/{member_id}")
async def update_tenant_member(member_id: str, payload: TenantMemberUpdate, request: Request, user=Depends(require_tenant_roles("owner", "admin"))):
    require_tenant_permission(user, "team:manage")
    member = await db.distrogrid_users.find_one({"id": member_id, "tenant_id": user["tenant_id"]})
    if not member:
        raise HTTPException(404, "Portal user not found")
    if member.get("role") == "owner":
        raise HTTPException(403, "The portal owner cannot be changed here")
    if member_id == user["id"] and (payload.status == "suspended" or payload.role is not None):
        raise HTTPException(409, "You cannot change your own role or suspend your own account")
    changes = {key: value for key, value in payload.model_dump().items() if value is not None}
    if not changes:
        raise HTTPException(422, "Choose a role or account status to update")
    effective_role = changes.get("role", member.get("role"))
    if "permissions" in changes:
        changes["permissions"] = normalized_permissions(effective_role, changes["permissions"])
    elif "role" in changes:
        changes["permissions"] = normalized_permissions(effective_role)
    becomes_active_staff = effective_role in STAFF_ROLES and changes.get("status", member.get("status")) == "active"
    currently_active_staff = member.get("role") in STAFF_ROLES and member.get("status") == "active"
    if becomes_active_staff and not currently_active_staff:
        await enforce_staff_capacity(user["tenant_id"], effective_role)
    changes["updated_at"] = now_iso()
    await db.distrogrid_users.update_one({"id": member_id, "tenant_id": user["tenant_id"]}, {"$set": changes})
    await audit(action="tenant.member.updated", actor=user["id"], tenant_id=user["tenant_id"], target=member_id, before={"role": member.get("role"), "status": member.get("status")}, after=changes, request_id=request.headers.get("x-request-id"))
    return json_safe(await db.distrogrid_users.find_one({"id": member_id, "tenant_id": user["tenant_id"]}))


@router.get("/tenant/invitations")
async def tenant_invitations(user=Depends(require_tenant_roles("owner", "admin"))):
    require_tenant_permission(user, "team:manage")
    rows = await db.distrogrid_invitations.find(
        {"tenant_id": user["tenant_id"]}, {"token_hash": 0},
    ).sort("created_at", -1).limit(200).to_list(200)
    return {"data": [json_safe(row) for row in rows]}


@router.post("/tenant/invitations", status_code=201)
async def create_tenant_invitation(payload: TenantInvitationCreate, request: Request, user=Depends(require_tenant_roles("owner", "admin"))):
    require_tenant_permission(user, "team:manage")
    email = str(payload.email).lower()
    if await db.distrogrid_users.find_one({"email": email}):
        raise HTTPException(409, "A DistroGrid user already uses this email")
    await enforce_staff_capacity(user["tenant_id"], payload.role, exclude_invitation_email=email)
    await db.distrogrid_invitations.update_many(
        {"tenant_id": user["tenant_id"], "email": email, "status": "pending"},
        {"$set": {"status": "superseded", "updated_at": now_iso()}},
    )
    raw_token = secrets.token_urlsafe(40)
    invitation = {
        "id": str(uuid.uuid4()), "tenant_id": user["tenant_id"], "name": payload.name,
        "email": email, "role": payload.role, "permissions": normalized_permissions(payload.role, payload.permissions),
        "token_hash": key_digest(raw_token), "status": "pending",
        "created_by": user["id"], "created_at": now_iso(),
        "expires_at": (datetime.now(timezone.utc) + timedelta(days=7)).isoformat(),
    }
    await db.distrogrid_invitations.insert_one(invitation)
    await audit(action="tenant.invitation.created", actor=user["id"], tenant_id=user["tenant_id"], target=invitation["id"], after={"email": email, "role": payload.role}, request_id=request.headers.get("x-request-id"))
    tenant = await db.distrogrid_tenants.find_one({"id": user["tenant_id"]}) or {}
    invite_url = tenant_portal_url(tenant, f"/signup?invite={raw_token}")
    brand = (tenant.get("branding") or {}).get("brand_name") or tenant.get("company_name") or "your label"
    delivered = await send_tenant_transactional_email(
        tenant,
        to_email=email,
        subject=f"You're invited to {brand}",
        html=portal_transactional_email_html(tenant, subject=f"You're invited to {brand}", paragraphs=["Create your portal account to access your releases, requests, and statements.", "This invitation expires in seven days."], action_label="Create your account", action_url=invite_url),
        text=f"You're invited to {brand}\n\nCreate your portal account to access your releases, requests, and statements.\n\nCreate your account: {invite_url}\n\nThis invitation expires in seven days.",
        event_key=f"distrogrid-invitation-{invitation['id']}",
    )
    await db.distrogrid_invitations.update_one({"id": invitation["id"]}, {"$set": {"email_sent_at": now_iso() if delivered else None, "email_delivery_failed": not delivered}})
    return {"invitation": json_safe(invitation), "token": raw_token, "invite_url": invite_url, "email_sent": delivered, "warning": "The invitation link is shown once."}


@router.post("/tenant/invitations/{invitation_id}/cancel")
async def cancel_tenant_invitation(invitation_id: str, request: Request, user=Depends(require_tenant_roles("owner", "admin"))):
    require_tenant_permission(user, "team:manage")
    invitation = await db.distrogrid_invitations.find_one({"id": invitation_id, "tenant_id": user["tenant_id"], "status": "pending"})
    if not invitation:
        raise HTTPException(404, "Pending invitation not found")
    await db.distrogrid_invitations.update_one({"id": invitation_id, "tenant_id": user["tenant_id"], "status": "pending"}, {"$set": {"status": "cancelled", "updated_at": now_iso()}})
    await audit(action="tenant.invitation.cancelled", actor=user["id"], tenant_id=user["tenant_id"], target=invitation_id, before={"status": "pending"}, after={"status": "cancelled"}, request_id=request.headers.get("x-request-id"))
    return {"ok": True}


@router.post("/public/invitations/accept", status_code=201)
async def accept_tenant_invitation(payload: TenantInvitationAccept):
    invitation = await db.distrogrid_invitations.find_one({"token_hash": key_digest(payload.token), "status": "pending"})
    if not invitation:
        raise HTTPException(404, "Invitation not found or already used")
    tenant = await db.distrogrid_tenants.find_one({"id": invitation["tenant_id"], "status": {"$in": ["active", "sandbox"]}})
    if not tenant:
        raise HTTPException(403, "This DistroGrid portal is not active")
    try:
        expires_at = datetime.fromisoformat(str(invitation.get("expires_at") or "").replace("Z", "+00:00"))
    except ValueError as exc:
        raise HTTPException(410, "Invitation expired") from exc
    if expires_at <= datetime.now(timezone.utc):
        await db.distrogrid_invitations.update_one({"id": invitation["id"], "status": "pending"}, {"$set": {"status": "expired", "updated_at": now_iso()}})
        raise HTTPException(410, "Invitation expired")
    if await db.distrogrid_users.find_one({"email": invitation["email"]}):
        raise HTTPException(409, "A DistroGrid user already uses this email")
    claimed = await db.distrogrid_invitations.update_one({"id": invitation["id"], "status": "pending"}, {"$set": {"status": "accepting", "updated_at": now_iso()}})
    if not claimed.modified_count:
        raise HTTPException(409, "Invitation is already being accepted")
    member = {
        "id": str(uuid.uuid4()), "tenant_id": invitation["tenant_id"], "name": invitation["name"],
        "email": invitation["email"], "password_hash": hash_password(payload.password), "role": invitation["role"],
        "permissions": normalized_permissions(invitation["role"], invitation.get("permissions")),
        "status": "active", "created_at": now_iso(), "invitation_id": invitation["id"],
    }
    try:
        await db.distrogrid_users.insert_one(member)
    except Exception:
        await db.distrogrid_invitations.update_one({"id": invitation["id"], "status": "accepting"}, {"$set": {"status": "pending", "updated_at": now_iso()}})
        raise
    await db.distrogrid_invitations.update_one({"id": invitation["id"]}, {"$set": {"status": "accepted", "accepted_at": now_iso(), "accepted_by": member["id"]}})
    await audit(action="tenant.invitation.accepted", actor=member["id"], tenant_id=member["tenant_id"], target=invitation["id"])
    return {"user": json_safe(member)}


def artist_identity_query(user: dict) -> dict:
    query = {"tenant_id": user["tenant_id"]}
    if user.get("role") in ARTIST_ROLES:
        query["owner_user_id"] = user["id"]
    return query


@router.get("/artists")
async def tenant_artists(user=Depends(current_user)):
    require_tenant_permission(user, "artists:manage")
    rows = await db.distrogrid_artists.find(artist_identity_query(user)).sort("name", 1).limit(2000).to_list(2000)
    return {"data": [json_safe(row) for row in rows]}


@router.post("/artists", status_code=201)
async def create_tenant_artist(payload: ArtistIdentityCreate, request: Request, user=Depends(current_user)):
    require_role(user, ARTIST_WRITE_ROLES, "Artist management permission required")
    require_tenant_permission(user, "artists:manage")
    await enforce_artist_capacity(user["tenant_id"])
    duplicate = await db.distrogrid_artists.find_one({
        "tenant_id": user["tenant_id"], "owner_user_id": user["id"], "normalized_name": payload.name.strip().lower(),
    })
    if duplicate:
        raise HTTPException(409, "You already manage this artist identity")
    artist = {
        "id": str(uuid.uuid4()), "tenant_id": user["tenant_id"], "owner_user_id": user["id"],
        "name": payload.name.strip(), "normalized_name": payload.name.strip().lower(),
        "spotify_uri": payload.spotify_uri, "apple_artist_id": payload.apple_artist_id,
        "verification_status": "pending", "status": "active", "created_at": now_iso(), "updated_at": now_iso(),
    }
    await db.distrogrid_artists.insert_one(artist)
    await audit(action="artist.created", actor=user["id"], tenant_id=user["tenant_id"], target=artist["id"], after={"name": artist["name"]}, request_id=request.headers.get("x-request-id"))
    return json_safe(artist)


@router.patch("/artists/{artist_id}")
async def update_tenant_artist(artist_id: str, payload: ArtistIdentityUpdate, request: Request, user=Depends(current_user)):
    require_role(user, ARTIST_WRITE_ROLES, "Artist management permission required")
    require_tenant_permission(user, "artists:manage")
    query = {"id": artist_id, **artist_identity_query(user)}
    artist = await db.distrogrid_artists.find_one(query)
    if not artist:
        raise HTTPException(404, "Artist identity not found")
    changes = {key: value for key, value in payload.model_dump().items() if value is not None}
    if not changes:
        raise HTTPException(422, "Choose artist information to update")
    if changes.get("status") == "active" and artist.get("status") == "inactive":
        await enforce_artist_capacity(user["tenant_id"])
    if "name" in changes:
        changes["name"] = changes["name"].strip()
        changes["normalized_name"] = changes["name"].lower()
        duplicate = await db.distrogrid_artists.find_one({
            "tenant_id": user["tenant_id"], "owner_user_id": artist["owner_user_id"],
            "normalized_name": changes["normalized_name"], "id": {"$ne": artist_id},
        })
        if duplicate:
            raise HTTPException(409, "This account already manages an artist with that name")
    changes["updated_at"] = now_iso()
    await db.distrogrid_artists.update_one(query, {"$set": changes})
    await audit(action="artist.updated", actor=user["id"], tenant_id=user["tenant_id"], target=artist_id, before={key: artist.get(key) for key in changes}, after=changes, request_id=request.headers.get("x-request-id"))
    return json_safe(await db.distrogrid_artists.find_one(query))


def release_projection(release: dict) -> dict:
    result = json_safe(release) or {}
    result["metadata_state"] = {
        field: {"valid": bool(result.get(field)), "last_editor": result.get("distrogrid_last_editor"), "updated_at": result.get("updated_at")}
        for field in sorted(MATERIAL_FIELDS)
    }
    return result


def distrogrid_canonical_fields(release: dict, *, actor: Optional[dict] = None) -> dict:
    """Mirror portal metadata into the canonical fields read by TRB staff tools.

    DistroGrid owns tenant access and label review, but it never owns a second
    release schema.  Keeping these values at the canonical locations is what
    makes a tenant-approved release appear with the same record, upload state,
    and quality-control details in the main TRB queue.
    """
    metadata = release.get("metadata") if isinstance(release.get("metadata"), dict) else {}
    territories = release.get("territories") or []
    if isinstance(territories, (list, tuple, set)):
        territory_text = ", ".join(str(value).strip() for value in territories if str(value).strip()) or "Worldwide"
    else:
        territory_text = str(territories or "Worldwide").strip() or "Worldwide"
    primary_artists = [str(value).strip() for value in (release.get("primary_artists") or []) if str(value).strip()]
    return {
        "distribution_mode": "music",
        "genre": metadata.get("genre") or release.get("genre") or None,
        "language": metadata.get("language") or release.get("language") or "English",
        "release_format": metadata.get("release_format") or release.get("release_format") or "Single",
        "release_version": metadata.get("version") or release.get("release_version") or None,
        "license_type": metadata.get("license_type") or release.get("license_type") or "Copyright",
        "upc": metadata.get("upc") or release.get("upc") or None,
        "territories_display": territory_text,
        "rights_certified": bool(metadata.get("rights_certified")),
        "rights_certified_at": release.get("rights_certified_at") or (now_iso() if metadata.get("rights_certified") else None),
        "primary_artists_full": [{"name": name, "isNewArtist": False} for name in primary_artists],
        "artist_name": primary_artists[0] if primary_artists else None,
        "contact_name": (actor or {}).get("name") or release.get("contact_name"),
        "user_email": (actor or {}).get("email") or release.get("user_email"),
        "owner_approval_required": False,
        "distrogrid_quality_control": True,
    }


async def list_tenant_releases(tenant_id: str, *, limit: int = 50, after: Optional[str] = None, owner_user_id: Optional[str] = None, queue_only: bool = False) -> list[dict]:
    query: dict[str, Any] = {"distrogrid_tenant_id": tenant_id}
    if owner_user_id:
        query["distrogrid_submitter_id"] = owner_user_id
    if queue_only:
        query["distrogrid_label_status"] = "submitted"
    if after:
        query["id"] = {"$gt": after}
    rows = await db.releases.find(query).sort("id", 1).limit(min(limit, 100)).to_list(min(limit, 100))
    return [release_projection(row) for row in rows]


async def create_canonical_release(tenant_id: str, actor_id: str, payload: ReleaseCreate, environment: str = "live") -> dict:
    timestamp = now_iso()
    actor = await db.distrogrid_users.find_one({"id": actor_id})
    payload_data = payload.model_dump()
    release = {
        "id": str(uuid.uuid4()), **payload_data,
        **distrogrid_canonical_fields(payload_data, actor=actor),
        "status": "draft", "moderation_status": "NOT_STARTED",
        "distrogrid_tenant_id": tenant_id, "distrogrid_environment": environment,
        "distrogrid_label_status": "draft", "distrogrid_submitter_id": actor_id,
        "distrogrid_last_editor": actor_id, "created_at": timestamp, "updated_at": timestamp,
        "metadata_history": [], "delivery_status": "not_submitted",
    }
    await db.releases.insert_one(release)
    await audit(action="release.created", actor=actor_id, tenant_id=tenant_id, target=release["id"], after={"title": release["title"]})
    return release_projection(release)


@router.get("/releases")
async def tenant_releases(limit: int = Query(50, ge=1, le=100), after: Optional[str] = None, user=Depends(current_user)):
    require_tenant_permission(user, "releases:view")
    owner_user_id = user["id"] if user.get("role") in ARTIST_ROLES else None
    # Artists stay restricted to their own releases. Tenant staff can browse the
    # complete tenant catalog; the release-queue UI filters submitted records.
    rows = await list_tenant_releases(user["tenant_id"], limit=limit, after=after, owner_user_id=owner_user_id, queue_only=False)
    return {"data": rows, "next_cursor": rows[-1]["id"] if len(rows) == limit else None}


def existing_trb_catalog_query(source_user: dict) -> dict:
    """Limit catalog linking to releases owned by the authenticated email match."""
    source_id = source_user.get("_id")
    candidates = [value for value in (source_id, str(source_id or "").strip()) if value not in (None, "")]
    return {"status": {"$ne": "deleted"}, "$or": [{"user_id": value} for value in candidates]}


async def existing_trb_catalog_for_portal_user(user: dict) -> tuple[Optional[dict], list[dict]]:
    email = str(user.get("email") or "").strip().lower()
    if not email:
        return None, []
    source_user = await db.users.find_one({"email": email})
    if not source_user:
        return None, []
    releases = await db.releases.find(
        existing_trb_catalog_query(source_user),
        {"_id": 0, "id": 1, "title": 1, "primary_artists": 1, "release_date": 1, "status": 1, "upc": 1, "distrogrid_tenant_id": 1},
    ).sort("created_at", -1).limit(1000).to_list(1000)
    return source_user, releases


@router.get("/catalog-transfer/preview")
async def preview_existing_trb_catalog(user=Depends(current_user)):
    require_role(user, ARTIST_ROLES, "Only an artist can link their existing TRB catalog")
    require_tenant_permission(user, "releases:create")
    source_user, releases = await existing_trb_catalog_for_portal_user(user)
    eligible = [release for release in releases if not release.get("distrogrid_tenant_id") or release.get("distrogrid_tenant_id") == user["tenant_id"]]
    return {
        "matched_account": bool(source_user),
        "available_count": len(eligible),
        "already_linked_count": sum(1 for release in eligible if release.get("distrogrid_tenant_id") == user["tenant_id"]),
        "unavailable_count": len(releases) - len(eligible),
        "releases": [{key: value for key, value in release.items() if key != "distrogrid_tenant_id"} for release in eligible[:100]],
    }


@router.post("/catalog-transfer/import")
async def import_existing_trb_catalog(payload: ExistingTrbCatalogTransferRequest, request: Request, user=Depends(current_user)):
    """Link selected, user-owned canonical records to this portal without copying them."""
    require_role(user, ARTIST_ROLES, "Only an artist can link their existing TRB catalog")
    require_tenant_permission(user, "releases:create")
    source_user, releases = await existing_trb_catalog_for_portal_user(user)
    if not source_user:
        raise HTTPException(404, "No existing TRB account was found for this portal email")
    requested = {value.strip() for value in payload.release_ids if value and value.strip()}
    eligible = {release.get("id"): release for release in releases if release.get("id") and not release.get("distrogrid_tenant_id")}
    selected = [eligible[release_id] for release_id in requested if release_id in eligible]
    if not selected:
        raise HTTPException(409, "Choose one or more releases that are available to link")
    if len(selected) != len(requested):
        raise HTTPException(409, "One or more selected releases are already linked to another portal")
    timestamp = now_iso()
    for release in selected:
        result = await db.releases.update_one(
            {"id": release["id"], "$or": [{"distrogrid_tenant_id": {"$exists": False}}, {"distrogrid_tenant_id": None}]},
            {"$set": {
                "distrogrid_tenant_id": user["tenant_id"],
                "distrogrid_submitter_id": user["id"],
                "distrogrid_label_status": "migrated",
                "distrogrid_migration": {"source": "existing_trb_account", "imported_by": user["id"], "imported_at": timestamp},
                "updated_at": timestamp,
            }},
        )
        if not result.matched_count:
            raise HTTPException(409, "A selected release changed while this import was being prepared. Refresh and try again.")
    await audit(
        action="catalog.existing_trb_linked",
        actor=user["id"], tenant_id=user["tenant_id"], target=str(source_user.get("_id") or ""),
        after={"linked_releases": len(selected)}, request_id=request.headers.get("x-request-id"),
    )
    return {"linked_releases": len(selected), "message": "Selected TRB releases are now linked to this portal."}


@router.post("/releases", status_code=201)
async def tenant_create_release(payload: ReleaseCreate, user=Depends(current_user)):
    require_role(user, RELEASE_WRITE_ROLES, "Release creation permission required")
    require_tenant_permission(user, "releases:create")
    return await create_canonical_release(user["tenant_id"], user["id"], payload)


async def scoped_release(release_id: str, tenant_id: str, user: Optional[dict] = None) -> dict:
    query = {"id": release_id, "distrogrid_tenant_id": tenant_id}
    if user and user.get("role") in ARTIST_ROLES:
        query["distrogrid_submitter_id"] = user["id"]
    release = await db.releases.find_one(query)
    if not release:
        raise HTTPException(404, "Release not found")
    return release


def release_assets_complete(release: dict) -> bool:
    tracks = release.get("tracks") or []
    return bool(
        release.get("artwork_path")
        and tracks
        and all(isinstance(track, dict) and (track.get("audio_path") or track.get("audio_url")) for track in tracks)
    )


def release_is_ready_for_label_review(release: dict) -> Optional[str]:
    """Return the first submission requirement missing from a portal draft."""
    metadata = release.get("metadata") if isinstance(release.get("metadata"), dict) else {}
    if not str(release.get("title") or "").strip():
        return "Release title is required"
    if not [artist for artist in (release.get("primary_artists") or []) if str(artist).strip()]:
        return "Choose a primary artist before submitting"
    if not str(release.get("label_name") or "").strip():
        return "Label name is required"
    if not release.get("release_date"):
        return "Release date is required"
    if not metadata.get("genre"):
        return "Choose a primary genre before submitting"
    if not metadata.get("license_type"):
        return "Choose a licensing type before submitting"
    if not (release.get("territories") or []):
        return "Choose at least one territory before submitting"
    tracks = release.get("tracks") or []
    if not tracks:
        return "Add at least one track before submitting"
    for position, track in enumerate(tracks, start=1):
        if not isinstance(track, dict) or not str(track.get("title") or "").strip():
            return f"Track {position} needs a title"
        writers = track.get("writers") or []
        if not any(
            isinstance(writer, dict)
            and str(writer.get("name") or "").strip()
            and {str(role) for role in (writer.get("roles") or [])}.intersection({"Composer", "Lyricist"})
            for writer in writers
        ):
            return f"Track {position} needs a writer with Composer or Lyricist selected"
    if not release_assets_complete(release):
        return "Artwork and audio for every track are required"
    if not metadata.get("rights_certified"):
        return "Confirm the rights declaration before submitting"
    return None


@router.get("/releases/{release_id}")
async def get_release(release_id: str, user=Depends(current_user)):
    require_tenant_permission(user, "releases:view")
    release = await scoped_release(release_id, user["tenant_id"], user)
    return release_projection(release)


@router.patch("/releases/{release_id}")
async def update_release(release_id: str, payload: ReleaseUpdate, request: Request, user=Depends(current_user)):
    require_role(user, RELEASE_WRITE_ROLES, "Release editing permission required")
    require_tenant_permission(user, "releases:create")
    release = await scoped_release(release_id, user["tenant_id"], user)
    changes = {key: value for key, value in payload.model_dump(exclude={"reason"}).items() if value is not None}
    if not changes:
        return release_projection(release)
    if release.get("status") in LOCKED_RELEASE_STATES or release.get("delivery_status") not in {None, "not_submitted"}:
        revision = {"id": str(uuid.uuid4()), "release_id": release_id, "tenant_id": user["tenant_id"], "changes": changes, "reason": payload.reason, "status": "pending", "created_by": user["id"], "created_at": now_iso()}
        await db.distrogrid_release_revisions.insert_one(revision)
        await audit(action="release.revision.requested", actor=user["id"], tenant_id=user["tenant_id"], target=release_id, after=changes, reason=payload.reason, request_id=request.headers.get("x-request-id"))
        return {"revision": json_safe(revision), "release": release_projection(release)}
    before = {key: release.get(key) for key in changes}
    merged_release = {**release, **changes}
    update: dict[str, Any] = {
        **changes,
        **distrogrid_canonical_fields(merged_release, actor=user),
        "updated_at": now_iso(), "distrogrid_last_editor": user["id"],
    }
    if MATERIAL_FIELDS.intersection(changes) and release.get("distrogrid_label_status") in {"submitted", "approved", "changes_requested"}:
        update.update({"distrogrid_label_status": "draft", "status": "draft", "moderation_status": "NOT_STARTED", "edit_pending_review": True})
    await db.releases.update_one({"id": release_id, "distrogrid_tenant_id": user["tenant_id"]}, {"$set": update, "$push": {"metadata_history": {"actor": user["id"], "changes": list(changes), "at": update["updated_at"]}}})
    await audit(action="release.metadata.updated", actor=user["id"], tenant_id=user["tenant_id"], target=release_id, before=before, after=changes, request_id=request.headers.get("x-request-id"))
    return release_projection({**release, **update})


@router.post("/releases/{release_id}/artwork")
async def upload_release_artwork(release_id: str, request: Request, file: UploadFile = File(...), user=Depends(current_user)):
    require_role(user, RELEASE_WRITE_ROLES, "Release editing permission required")
    require_tenant_permission(user, "releases:create")
    release = await scoped_release(release_id, user["tenant_id"], user)
    if release.get("status") in LOCKED_RELEASE_STATES:
        raise HTTPException(409, "Create a change request before replacing assets on this release")
    if not _asset_uploader:
        raise HTTPException(503, "DistroGrid asset uploads are not configured")
    result = await _asset_uploader("artwork", release, user, file=file)
    await audit(action="release.artwork.uploaded", actor=user["id"], tenant_id=user["tenant_id"], target=release_id, after={"filename": file.filename}, request_id=request.headers.get("x-request-id"))
    return result


@router.post("/releases/{release_id}/tracks/{track_number}/audio")
async def upload_release_track_audio(release_id: str, track_number: int, request: Request, file: UploadFile = File(...), user=Depends(current_user)):
    require_role(user, RELEASE_WRITE_ROLES, "Release editing permission required")
    require_tenant_permission(user, "releases:create")
    release = await scoped_release(release_id, user["tenant_id"], user)
    if release.get("status") in LOCKED_RELEASE_STATES:
        raise HTTPException(409, "Create a change request before replacing assets on this release")
    tracks = release.get("tracks") or []
    if track_number < 1 or track_number > len(tracks):
        raise HTTPException(404, "Track not found")
    if not _asset_uploader:
        raise HTTPException(503, "DistroGrid asset uploads are not configured")
    result = await _asset_uploader("audio", release, user, file=file, track_number=track_number)
    await audit(action="release.audio.uploaded", actor=user["id"], tenant_id=user["tenant_id"], target=release_id, after={"track_number": track_number, "filename": file.filename}, request_id=request.headers.get("x-request-id"))
    return result


@router.post("/releases/{release_id}/submit-to-label")
async def submit_to_label(release_id: str, background_tasks: BackgroundTasks, user=Depends(current_user)):
    require_role(user, RELEASE_WRITE_ROLES, "Release submission permission required")
    require_tenant_permission(user, "releases:create")
    release = await scoped_release(release_id, user["tenant_id"], user)
    if release.get("distrogrid_label_status") == "rejected":
        raise HTTPException(409, "This release was rejected and cannot be resubmitted")
    validation_error = release_is_ready_for_label_review(release)
    if validation_error:
        raise HTTPException(422, validation_error)
    timestamp = now_iso()
    await db.releases.update_one({"id": release_id, "distrogrid_tenant_id": user["tenant_id"]}, {"$set": {"distrogrid_label_status": "submitted", "status": "label_review", "updated_at": timestamp}})
    await audit(action="release.submitted_to_label", actor=user["id"], tenant_id=user["tenant_id"], target=release_id)
    background_tasks.add_task(notify_release_lifecycle, user["tenant_id"], release_id, "submitted", timestamp)
    return {"status": "label_review", "submitted_at": timestamp, "notification": "queued"}


@router.put("/releases/{release_id}/content-id")
async def request_release_content_id(release_id: str, payload: ContentIdRequest, request: Request, user=Depends(current_user)):
    """Record a tenant-scoped Content ID request for label review.

    This deliberately does not create a provider claim before the label has
    approved the release and rights evidence has passed review.
    """
    require_role(user, RELEASE_WRITE_ROLES, "Content ID requests are made by the release owner")
    require_tenant_permission(user, "content_id:request")
    release = await scoped_release(release_id, user["tenant_id"], user)
    if payload.requested and not payload.rights_certified:
        raise HTTPException(422, "Confirm you control the audio and visual rights before requesting Content ID")
    status = "requested" if payload.requested else "not_requested"
    content_id = {"status": status, "rights_certified": bool(payload.rights_certified), "notes": (payload.notes or "").strip() or None, "requested_by": user["id"], "requested_at": now_iso()}
    await db.releases.update_one({"id": release_id, "distrogrid_tenant_id": user["tenant_id"]}, {"$set": {"distrogrid_content_id": content_id, "updated_at": now_iso()}})
    await audit(action="release.content_id.request_updated", actor=user["id"], tenant_id=user["tenant_id"], target=release_id, after={"status": status}, request_id=request.headers.get("x-request-id"))
    return {"content_id": content_id}


async def _bank_entries_for_user(tenant_id: str, user_id: str) -> list[dict]:
    rows = await db.distrogrid_royalty_ledger.find({"tenant_id": tenant_id, "beneficiary_user_id": user_id}).sort("created_at", -1).limit(100).to_list(100)
    return [json_safe(row) for row in rows]


def _bank_summary(entries: list[dict]) -> dict:
    cleared = sum(int(item.get("amount_cents") or 0) for item in entries if item.get("status") == "cleared")
    pending = sum(int(item.get("amount_cents") or 0) for item in entries if item.get("status") in {"pending", "processing"})
    paid = sum(int(item.get("amount_cents") or 0) for item in entries if item.get("status") == "paid")
    return {"currency": "usd", "available_cents": max(0, cleared), "pending_cents": max(0, pending), "paid_cents": max(0, paid), "entries": entries}


@router.get("/bank/summary")
async def bank_summary(user=Depends(current_user)):
    require_tenant_permission(user, "royalties:view")
    return _bank_summary(await _bank_entries_for_user(user["tenant_id"], user["id"]))


@router.get("/bank/owner-summary")
async def owner_bank_summary(user=Depends(require_tenant_roles("owner", "admin", "finance"))):
    require_tenant_permission(user, "royalties:view")
    rows = await db.distrogrid_royalty_ledger.find({"tenant_id": user["tenant_id"]}).sort("created_at", -1).limit(1000).to_list(1000)
    grouped: dict[str, list[dict]] = {}
    for row in rows:
        grouped.setdefault(str(row.get("beneficiary_user_id") or "unknown"), []).append(json_safe(row))
    members = {member["id"]: member for member in await db.distrogrid_users.find({"tenant_id": user["tenant_id"]}, {"password_hash": 0}).to_list(1000)}
    beneficiaries = [{"user_id": user_id, "name": (members.get(user_id) or {}).get("name", "Unknown user"), **_bank_summary(entries)} for user_id, entries in grouped.items()]
    return {"currency": "usd", "beneficiaries": beneficiaries, "totals": _bank_summary([json_safe(row) for row in rows])}


@router.post("/bank/payout-requests", status_code=201)
async def create_bank_payout_request(payload: PayoutRequest, request: Request, user=Depends(current_user)):
    require_tenant_permission(user, "royalties:view")
    summary = _bank_summary(await _bank_entries_for_user(user["tenant_id"], user["id"]))
    if payload.amount_cents > summary["available_cents"]:
        raise HTTPException(422, "Payout request exceeds cleared earnings")
    payout = {"id": str(uuid.uuid4()), "tenant_id": user["tenant_id"], "beneficiary_user_id": user["id"], "amount_cents": payload.amount_cents, "currency": "usd", "status": "requested", "created_at": now_iso()}
    await db.distrogrid_payout_requests.insert_one(payout)
    await audit(action="bank.payout_requested", actor=user["id"], tenant_id=user["tenant_id"], target=payout["id"], after={"amount_cents": payload.amount_cents}, request_id=request.headers.get("x-request-id"))
    return {"payout": json_safe(payout)}


@router.post("/releases/{release_id}/label-decision")
async def label_decision(release_id: str, payload: DecisionRequest, background_tasks: BackgroundTasks, user=Depends(require_tenant_roles("owner", "admin", "staff", "reviewer"))):
    require_tenant_permission(user, "releases:approve")
    if payload.decision in {"request_changes", "reject"} and not (payload.reason or "").strip():
        raise HTTPException(422, "A reason is required for this decision")
    release = await scoped_release(release_id, user["tenant_id"])
    if release.get("distrogrid_label_status") != "submitted":
        raise HTTPException(409, "Release is not awaiting a label decision")
    timestamp = now_iso()
    if payload.decision == "request_changes":
        update = {"distrogrid_label_status": "changes_requested", "status": "draft", "distrogrid_label_reason": payload.reason, "updated_at": timestamp}
    elif payload.decision == "reject":
        update = {"distrogrid_label_status": "rejected", "status": "rejected", "distrogrid_label_reason": payload.reason, "distrogrid_label_rejected_at": timestamp, "distrogrid_label_rejected_by": user["id"], "updated_at": timestamp}
    else:
        update = {
            **distrogrid_canonical_fields(release),
            "distrogrid_label_status": "approved", "distrogrid_label_approved_at": timestamp,
            "distrogrid_label_approved_by": user["id"], "distrogrid_quality_queue_at": timestamp,
            "status": "pending", "moderation_status": "PENDING", "updated_at": timestamp,
        }
    await db.releases.update_one({"id": release_id, "distrogrid_tenant_id": user["tenant_id"]}, {"$set": update, "$push": {"distrogrid_label_decisions": {"decision": payload.decision, "reason": payload.reason, "actor": user["id"], "at": timestamp}}})
    await audit(action=f"release.label_{payload.decision}", actor=user["id"], tenant_id=user["tenant_id"], target=release_id, reason=payload.reason)
    lifecycle_event = "changes_requested" if payload.decision == "request_changes" else payload.decision
    background_tasks.add_task(notify_release_lifecycle, user["tenant_id"], release_id, lifecycle_event, timestamp, reason=payload.reason)
    # Portal approvals deliberately enter the same pending staff queue as a
    # first-party TRB submission.  Do not advance them through the automatic
    # runner here: staff must have a chance to inspect the complete canonical
    # record in /admin/queue before any quality-control action occurs.
    return {"status": update["status"], "moderation_status": update.get("moderation_status")}


def key_digest(raw: str) -> str:
    return hashlib.sha256(raw.encode()).hexdigest()


async def issue_api_key(tenant: dict, payload: ApiKeyCreate, actor: str) -> dict:
    if not tenant.get("api_plan"):
        raise HTTPException(409, "Choose an API plan before creating credentials")
    unknown = set(payload.scopes) - API_SCOPES
    if unknown:
        raise HTTPException(422, f"Unknown scopes: {', '.join(sorted(unknown))}")
    plan = API_PLANS.get(tenant.get("api_plan"), {})
    key_limit = plan.get("keys")
    if key_limit is not None:
        active_keys = await db.distrogrid_api_keys.count_documents({"tenant_id": tenant["id"], "status": "active"})
        if active_keys >= key_limit:
            raise HTTPException(409, f"API key capacity reached for the {plan.get('name', 'selected')} plan")
    if payload.environment == "live" and tenant.get("status") != "active":
        raise HTTPException(409, "Activate the tenant before issuing a live API key")
    prefix = "dg_live_" if payload.environment == "live" else "dg_test_"
    raw = prefix + secrets.token_urlsafe(32)
    record = {
        "id": str(uuid.uuid4()), "tenant_id": tenant["id"], "name": payload.name,
        "environment": payload.environment, "prefix": raw[:16], "key_hash": key_digest(raw),
        "scopes": sorted(set(payload.scopes)), "status": "active", "created_at": now_iso(),
        "created_by": actor,
    }
    await db.distrogrid_api_keys.insert_one(record)
    await audit(action="api_key.created", actor=actor, tenant_id=tenant["id"], target=record["id"], after={"environment": payload.environment, "scopes": record["scopes"]})
    return {"key": raw, "record": json_safe(record), "warning": "This key is shown once. Store it securely."}


@router.get("/tenant/api-keys")
async def tenant_api_keys(user=Depends(current_user)):
    require_tenant_permission(user, "api:manage")
    rows = await db.distrogrid_api_keys.find({"tenant_id": user["tenant_id"]}, {"key_hash": 0}).sort("created_at", -1).to_list(100)
    return {"data": [json_safe(row) for row in rows]}


@router.post("/tenant/api-keys", status_code=201)
async def tenant_create_api_key(payload: ApiKeyCreate, user=Depends(current_user)):
    require_tenant_permission(user, "api:manage")
    tenant = await db.distrogrid_tenants.find_one({"id": user["tenant_id"]})
    if not tenant:
        raise HTTPException(404, "DistroGrid tenant not found")
    return await issue_api_key(tenant, payload, user["id"])


@router.post("/tenant/api-keys/{key_id}/revoke")
async def tenant_revoke_api_key(key_id: str, payload: AdminReasonRequest, user=Depends(current_user)):
    require_tenant_permission(user, "api:manage")
    key = await db.distrogrid_api_keys.find_one({"id": key_id, "tenant_id": user["tenant_id"]})
    if not key:
        raise HTTPException(404, "DistroGrid API key not found")
    update = {"status": "revoked", "revoked_at": now_iso(), "revoke_reason": payload.reason}
    await db.distrogrid_api_keys.update_one({"id": key_id, "tenant_id": user["tenant_id"]}, {"$set": update})
    await audit(action="api_key.revoked", actor=user["id"], tenant_id=user["tenant_id"], target=key_id, before={"status": key.get("status")}, after=update, reason=payload.reason)
    return {"id": key_id, **update}


async def api_principal(request: Request, response: Response, authorization: Optional[str] = Header(default=None)) -> dict:
    raw = (authorization or "").removeprefix("Bearer ").strip()
    if not raw.startswith(("dg_test_", "dg_live_")):
        raise HTTPException(401, "A DistroGrid API key is required")
    key = await db.distrogrid_api_keys.find_one({"key_hash": key_digest(raw), "status": "active"})
    if not key:
        raise HTTPException(401, "Invalid DistroGrid API key")
    tenant = await db.distrogrid_tenants.find_one({"id": key["tenant_id"], "status": {"$in": ["active", "sandbox"]}})
    if not tenant:
        raise HTTPException(403, "Tenant is not active")
    plan = API_PLANS.get(tenant.get("api_plan") or "launch", API_PLANS["launch"])
    month = datetime.now(timezone.utc).strftime("%Y-%m")
    await db.distrogrid_api_usage.update_one(
        {"tenant_id": tenant["id"], "month": month}, {"$inc": {"requests": 1}, "$setOnInsert": {"created_at": now_iso()}}, upsert=True,
    )
    usage = await db.distrogrid_api_usage.find_one({"tenant_id": tenant["id"], "month": month}, {"requests": 1})
    used = int((usage or {}).get("requests", 1))
    limit = plan.get("requests")
    minute = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M")
    await db.distrogrid_api_rate_windows.update_one(
        {"key_id": key["id"], "minute": minute},
        {"$inc": {"requests": 1}, "$setOnInsert": {"expires_at": datetime.now(timezone.utc) + timedelta(minutes=2)}},
        upsert=True,
    )
    rate_window = await db.distrogrid_api_rate_windows.find_one({"key_id": key["id"], "minute": minute}, {"requests": 1})
    rpm = plan.get("rpm")
    response.headers["X-Request-Id"] = request.headers.get("x-request-id") or str(uuid.uuid4())
    response.headers["X-RateLimit-Limit"] = str(rpm or "custom")
    response.headers["X-RateLimit-Remaining"] = str(max(0, rpm - int((rate_window or {}).get("requests", 1))) if rpm else "custom")
    response.headers["X-DistroGrid-Monthly-Limit"] = str(limit or "custom")
    response.headers["X-DistroGrid-Monthly-Remaining"] = str(max(0, limit - used) if limit else "custom")
    if limit and used > limit:
        raise HTTPException(429, "Monthly API request allowance reached")
    if rpm and int((rate_window or {}).get("requests", 1)) > rpm:
        raise HTTPException(429, "Per-minute API rate limit reached", headers={"Retry-After": "60"})
    if limit:
        percent = used / limit
        if percent >= 1:
            response.headers["X-DistroGrid-Usage-Warning"] = "100"
        elif percent >= .9:
            response.headers["X-DistroGrid-Usage-Warning"] = "90"
        elif percent >= .7:
            response.headers["X-DistroGrid-Usage-Warning"] = "70"
    await db.distrogrid_api_keys.update_one({"id": key["id"]}, {"$set": {"last_used_at": now_iso()}})
    return {"tenant": tenant, "key": key, "environment": key["environment"], "scopes": set(key.get("scopes") or [])}


def require_scope(scope: str):
    async def dependency(principal=Depends(api_principal)):
        if scope not in principal["scopes"]:
            raise HTTPException(403, f"Missing scope: {scope}")
        return principal
    return dependency


@public_api.get("/releases")
async def api_releases(limit: int = Query(50, ge=1, le=100), after: Optional[str] = None, principal=Depends(require_scope("releases:read"))):
    rows = await list_tenant_releases(principal["tenant"]["id"], limit=limit, after=after)
    return {"data": rows, "next_cursor": rows[-1]["id"] if len(rows) == limit else None}


@public_api.post("/releases", status_code=201)
async def api_create_release(payload: ReleaseCreate, request: Request, principal=Depends(require_scope("releases:write")), idempotency_key: Optional[str] = Header(default=None, alias="Idempotency-Key")):
    if not idempotency_key:
        raise HTTPException(400, "Idempotency-Key is required")
    tenant_id = principal["tenant"]["id"]
    existing = await db.distrogrid_idempotency.find_one({"tenant_id": tenant_id, "key": idempotency_key, "operation": "release.create"})
    if existing:
        return existing["response"]
    result = await create_canonical_release(tenant_id, principal["key"]["id"], payload, principal["environment"])
    await db.distrogrid_idempotency.insert_one({"tenant_id": tenant_id, "key": idempotency_key, "operation": "release.create", "response": result, "created_at": now_iso()})
    return result


@public_api.get("/releases/{release_id}")
async def api_get_release(release_id: str, principal=Depends(require_scope("releases:read"))):
    return release_projection(await scoped_release(release_id, principal["tenant"]["id"]))


@public_api.get("/releases/{release_id}/assets")
async def api_release_assets(release_id: str, principal=Depends(require_scope("releases:read"))):
    """Return the asset manifest for a release the calling tenant owns.

    The API intentionally returns metadata and canonical asset references only.
    Binary artwork and audio continue to use the authenticated portal upload
    flow, which enforces the same validation and storage rules as TRB.
    """
    release = await scoped_release(release_id, principal["tenant"]["id"])
    tracks = release.get("tracks") or []
    return {
        "release_id": release_id,
        "artwork": {
            "path": release.get("artwork_path"),
            "url": release.get("artwork_url"),
            "filename": release.get("artwork_filename"),
        },
        "tracks": [
            {
                "number": index,
                "title": track.get("title"),
                "isrc": track.get("isrc"),
                "audio_path": track.get("audio_path"),
                "audio_url": track.get("audio_url"),
                "audio_filename": track.get("audio_filename"),
            }
            for index, track in enumerate(tracks, start=1)
            if isinstance(track, dict)
        ],
    }


@public_api.get("/artists")
async def api_artists(limit: int = Query(50, ge=1, le=100), after: Optional[str] = None, principal=Depends(require_scope("releases:read"))):
    query: dict[str, Any] = {"tenant_id": principal["tenant"]["id"]}
    if after:
        query["id"] = {"$gt": after}
    rows = await db.distrogrid_artists.find(query).sort("id", 1).limit(limit).to_list(limit)
    result = [json_safe(row) for row in rows]
    return {"data": result, "next_cursor": result[-1]["id"] if len(result) == limit else None}


@public_api.get("/catalog")
async def api_catalog(limit: int = Query(50, ge=1, le=100), after: Optional[str] = None, principal=Depends(require_scope("releases:read"))):
    """Read the tenant's canonical catalog with tracks, metadata, and state."""
    rows = await list_tenant_releases(principal["tenant"]["id"], limit=limit, after=after)
    return {"data": rows, "next_cursor": rows[-1]["id"] if len(rows) == limit else None}


@public_api.get("/labels")
async def api_labels(principal=Depends(require_scope("releases:read"))):
    """List label names observed in the caller's tenant-scoped catalog."""
    tenant_id = principal["tenant"]["id"]
    names = await db.releases.distinct("label_name", {"distrogrid_tenant_id": tenant_id, "label_name": {"$nin": [None, ""]}})
    tenant = principal["tenant"]
    default_name = (tenant.get("branding") or {}).get("brand_name") or tenant.get("company_name")
    if default_name and default_name not in names:
        names.append(default_name)
    return {"data": [{"name": name} for name in sorted(names, key=lambda value: value.lower())]}


@public_api.post("/releases/{release_id}/submit")
async def api_submit_release(
    release_id: str,
    background_tasks: BackgroundTasks,
    principal=Depends(require_scope("submissions:write")),
    idempotency_key: Optional[str] = Header(default=None, alias="Idempotency-Key"),
):
    if not idempotency_key:
        raise HTTPException(400, "Idempotency-Key is required")
    tenant_id = principal["tenant"]["id"]
    existing = await db.distrogrid_idempotency.find_one({"tenant_id": tenant_id, "key": idempotency_key, "operation": f"release.submit:{release_id}"})
    if existing:
        return existing["response"]
    release = await scoped_release(release_id, tenant_id)
    if not release.get("title") or not release.get("primary_artists") or not release.get("tracks"):
        raise HTTPException(422, "Release metadata is incomplete")
    if not release_assets_complete(release):
        raise HTTPException(422, "Artwork and audio for every track are required")
    if not (release.get("metadata") or {}).get("rights_certified"):
        raise HTTPException(422, "Confirm the rights declaration before submitting")
    is_test = principal["environment"] == "test"
    year = datetime.now(timezone.utc).strftime("%Y")
    plan = API_PLANS.get(principal["tenant"].get("api_plan") or "launch", API_PLANS["launch"])
    if not is_test:
        usage_key = {"tenant_id": tenant_id, "year": year}
        current = await db.distrogrid_submission_usage.find_one(usage_key, {"submissions": 1})
        if plan.get("submissions") and int((current or {}).get("submissions", 0)) >= plan["submissions"]:
            raise HTTPException(429, "Annual release submission allowance reached")
        await db.distrogrid_submission_usage.update_one(usage_key, {"$inc": {"submissions": 1}}, upsert=True)
    timestamp = now_iso()
    update = {
        "distrogrid_label_status": "approved", "distrogrid_label_approved_by": principal["key"]["id"],
        "distrogrid_label_approved_at": timestamp, "status": "sandbox_validating" if is_test else "pending",
        "moderation_status": "PENDING", "updated_at": timestamp,
    }
    await db.releases.update_one({"id": release_id, "distrogrid_tenant_id": tenant_id}, {"$set": update})
    result = {"id": release_id, "status": update["status"], "moderation_status": "PENDING", "environment": principal["environment"]}
    await db.distrogrid_idempotency.insert_one({"tenant_id": tenant_id, "key": idempotency_key, "operation": f"release.submit:{release_id}", "response": result, "created_at": timestamp})
    await audit(action="release.api_submitted", actor=principal["key"]["id"], tenant_id=tenant_id, target=release_id)
    # Live API submissions use the same staff-review handoff as portal
    # submissions.  This preserves one authoritative quality-control queue
    # instead of silently advancing a DistroGrid release past it.
    return result


@public_api.get("/delivery/{release_id}")
async def api_delivery_status(release_id: str, principal=Depends(require_scope("delivery:read"))):
    release = await scoped_release(release_id, principal["tenant"]["id"])
    return {
        "release_id": release_id, "status": release.get("delivery_status") or "not_submitted",
        "stores": release.get("store_delivery_statuses") or {}, "rejection_reason": release.get("delivery_rejection_reason"),
        "retry_state": release.get("delivery_retry_state"), "next_action": release.get("delivery_next_action"),
    }


@public_api.get("/statements")
async def api_statements(limit: int = Query(50, ge=1, le=100), principal=Depends(require_scope("royalties:read"))):
    rows = await db.distrogrid_statements.find({"tenant_id": principal["tenant"]["id"]}).sort("period", -1).limit(limit).to_list(limit)
    return {"data": [json_safe(row) for row in rows]}


@public_api.get("/webhooks")
async def api_webhooks(principal=Depends(require_scope("webhooks:manage"))):
    rows = await db.distrogrid_webhooks.find({"tenant_id": principal["tenant"]["id"]}, {"secret_hash": 0}).sort("created_at", -1).to_list(100)
    return {"data": [json_safe(row) for row in rows]}


@public_api.post("/webhooks", status_code=201)
async def api_create_webhook(payload: WebhookCreate, principal=Depends(require_scope("webhooks:manage"))):
    tenant_id = principal["tenant"]["id"]
    plan = API_PLANS.get(principal["tenant"].get("api_plan") or "launch", API_PLANS["launch"])
    if plan.get("webhooks") and await db.distrogrid_webhooks.count_documents({"tenant_id": tenant_id, "status": "active"}) >= plan["webhooks"]:
        raise HTTPException(409, "Webhook endpoint limit reached")
    secret = "dgwsec_" + secrets.token_urlsafe(32)
    record = {"id": str(uuid.uuid4()), "tenant_id": tenant_id, **payload.model_dump(), "secret_hash": key_digest(secret), "status": "active", "created_at": now_iso(), "last_delivery_at": None, "failure_count": 0}
    await db.distrogrid_webhooks.insert_one(record)
    await audit(action="webhook.created", actor=principal["key"]["id"], tenant_id=tenant_id, target=record["id"], after={"url": payload.url, "events": payload.events})
    return {"webhook": json_safe(record), "signing_secret": secret, "warning": "The signing secret is shown once."}


@router.get("/admin/overview")
async def admin_overview(request: Request):
    await require_admin(request, "distrogrid_overview")
    return {
        "active_tenants": await db.distrogrid_tenants.count_documents({"status": "active"}),
        "api_customers": await db.distrogrid_tenants.count_documents({"api_plan": {"$ne": None}, "status": {"$in": ["active", "sandbox"]}}),
        "applications_pending": await db.distrogrid_applications.count_documents({"status": {"$in": ["submitted", "information_requested"]}}),
        "releases": await db.releases.count_documents({"distrogrid_tenant_id": {"$exists": True}}),
        "moderation_pending": await db.releases.count_documents({"distrogrid_tenant_id": {"$exists": True}, "moderation_status": {"$in": ["PENDING", "PROCESSING", "REVIEW"]}}),
        "provider_failures": await db.releases.count_documents({"distrogrid_tenant_id": {"$exists": True}, "delivery_status": {"$in": ["failed", "rejected"]}}),
    }


@router.get("/admin/applications")
async def admin_applications(request: Request, status: Optional[str] = None):
    await require_admin(request, "distrogrid_applications")
    query = {"status": status} if status else {}
    return {"data": [json_safe(row) for row in await db.distrogrid_applications.find(query).sort("created_at", -1).limit(200).to_list(200)]}


@router.post("/admin/applications/{application_id}/decision")
async def admin_application_decision(application_id: str, payload: AdminApplicationDecision, request: Request):
    admin = await require_admin(request, "distrogrid_applications")
    application = await db.distrogrid_applications.find_one({"id": application_id})
    if not application:
        raise HTTPException(404, "Application not found")
    status = {"approve": "approved", "reject": "rejected", "request_information": "information_requested"}[payload.decision]
    await db.distrogrid_applications.update_one({"id": application_id}, {"$set": {"status": status, "decision_reason": payload.reason, "decided_by": str(admin.get("_id") or admin.get("id")), "updated_at": now_iso()}})
    await audit(action=f"application.{status}", actor=str(admin.get("_id") or admin.get("id")), target=application_id, reason=payload.reason)
    return {"status": status}


@router.get("/admin/tenants")
async def admin_tenants(request: Request):
    await require_admin(request, "distrogrid_tenants")
    tenants = await db.distrogrid_tenants.find({}).sort("created_at", -1).limit(500).to_list(500)
    return {"data": [json_safe(row) for row in tenants]}


@router.post("/admin/tenants", status_code=201)
async def admin_create_tenant(payload: TenantCreate, request: Request):
    admin = await require_admin(request, "distrogrid_tenants")
    if payload.portal_plan and payload.portal_plan not in PORTAL_PLANS:
        raise HTTPException(422, "Unknown portal plan")
    if payload.api_plan and payload.api_plan not in API_PLANS:
        raise HTTPException(422, "Unknown API plan")
    if await db.distrogrid_users.find_one({"email": str(payload.owner_email).lower()}):
        raise HTTPException(409, "A DistroGrid user already uses this email")
    if payload.onboarding_method == "manual" and not payload.password:
        raise HTTPException(422, "Create a password for manual owner setup")
    if payload.onboarding_method == "email" and payload.password:
        raise HTTPException(422, "Do not include a password when emailing owner setup")
    timestamp, tenant_id = now_iso(), str(uuid.uuid4())
    portal_slug = normalize_portal_slug(payload.portal_slug or payload.company_name)
    if payload.portal_plan and (len(portal_slug) < 2 or portal_slug in {"admin", "api", "www", "distrogrid", "signin", "signup", "login", "pricing", "developers"}):
        raise HTTPException(422, "Choose a valid portal URL name")
    if payload.portal_plan and await db.distrogrid_tenants.find_one({"portal_slug": portal_slug}):
        raise HTTPException(409, "That portal URL name is already in use")
    branding = {
        "brand_name": payload.brand_name or payload.company_name,
        "primary_color": payload.primary_color,
        "accent_color": payload.accent_color,
    }
    if payload.support_email:
        branding["support_email"] = str(payload.support_email).lower()
    tenant = {
        "id": tenant_id, "company_name": payload.company_name, "status": payload.status,
        "portal_slug": portal_slug if payload.portal_plan else None,
        "portal_plan": payload.portal_plan, "api_plan": payload.api_plan, "kyb_status": "pending",
        "artist_limit": payload.artist_limit,
        "feature_flags": {}, "branding": branding,
        "artist_signup_enabled": payload.artist_signup_enabled,
        "label_review_required": payload.label_review_required,
        "created_at": timestamp, "updated_at": timestamp,
    }
    owner_email = str(payload.owner_email).lower()
    owner = None
    invitation = None
    setup_token = None
    setup_email = {"requested": payload.onboarding_method == "email", "sent": False, "provider": None}
    await db.distrogrid_tenants.insert_one(tenant)
    try:
        if payload.onboarding_method == "manual":
            owner = {
                "id": str(uuid.uuid4()), "tenant_id": tenant_id, "name": payload.owner_name,
                "email": owner_email, "password_hash": hash_password(payload.password), "role": "owner",
                "permissions": normalized_permissions("owner"), "status": "active", "created_at": timestamp,
            }
            await db.distrogrid_users.insert_one(owner)
        else:
            setup_token = secrets.token_urlsafe(40)
            invitation = {
                "id": str(uuid.uuid4()), "tenant_id": tenant_id, "name": payload.owner_name,
                "email": owner_email, "role": "owner", "permissions": normalized_permissions("owner"),
                "token_hash": key_digest(setup_token), "status": "pending",
                "created_by": str(admin.get("_id") or admin.get("id")), "created_at": timestamp,
                "expires_at": (datetime.now(timezone.utc) + timedelta(days=14)).isoformat(),
            }
            await db.distrogrid_invitations.insert_one(invitation)
    except Exception:
        await db.distrogrid_tenants.delete_one({"id": tenant_id})
        raise
    portal_base_url = f"https://distrogrid.therecordbase.com/{portal_slug}" if payload.portal_plan else "https://distrogrid.therecordbase.com"
    setup_url = f"{portal_base_url}/signup?invite={setup_token}" if setup_token else None
    if setup_url and _email_sender:
        subject = f"Set up your {payload.company_name} DistroGrid account"
        safe_company = payload.company_name.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
        safe_owner = payload.owner_name.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
        html = f"""<!doctype html>
<html lang="en" dir="ltr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Set up your {safe_company} DistroGrid account</title></head>
<body style="margin:0;background:#f5f6f8;color:#171922;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif"><div lang="en" dir="ltr" style="max-width:600px;margin:0 auto;padding:32px 20px">
<div style="background:#ffffff;border:1px solid #e5e7eb;border-radius:18px;padding:32px"><p style="margin:0 0 16px;color:#6d5dfb;font-size:13px;font-weight:700;letter-spacing:.08em;text-transform:uppercase">DistroGrid</p>
<h1 style="margin:0 0 14px;font-size:26px;line-height:1.25">Set up your owner account</h1><p style="margin:0 0 14px;font-size:16px;line-height:1.6">Hi {safe_owner}, The Record Base created the live DistroGrid workspace for <strong>{safe_company}</strong>.</p>
<p style="margin:0 0 24px;font-size:16px;line-height:1.6">Create your password using the secure setup link below. The link expires in 14 days and can only be used once.</p>
<p style="margin:0 0 24px"><a href="{setup_url}" style="display:inline-block;min-height:44px;box-sizing:border-box;border-radius:10px;background:#6d5dfb;color:#ffffff;padding:13px 20px;font-size:16px;font-weight:700;text-decoration:none">Set up your DistroGrid account</a></p>
<p style="margin:0 0 8px;color:#5f6470;font-size:14px;line-height:1.6">After setup, staff sign in at <strong>{portal_base_url}/admin</strong> and artists sign in at <strong>{portal_base_url}/login</strong>.</p>
<p style="margin:18px 0 0;color:#737884;font-size:13px;line-height:1.6">If you were not expecting this invitation, you can ignore this email or reply for help.</p></div></div></body></html>"""
        text = (
            f"Hi {payload.owner_name},\n\n"
            f"The Record Base created the live DistroGrid workspace for {payload.company_name}. "
            "Create your password with this secure one-time link, which expires in 14 days:\n\n"
            f"{setup_url}\n\n"
            f"After setup, staff sign in at {portal_base_url}/admin and artists sign in at {portal_base_url}/login.\n\n"
            "If you were not expecting this invitation, ignore this email or reply for help."
        )
        try:
            delivery = await _email_sender(
                owner_email,
                subject,
                html,
                text=text,
                reply_to_email=str(payload.support_email or "support@therecordbase.com"),
                include_standard_footer=False,
                headers={"X-Entity-Ref-ID": f"distrogrid-owner-{invitation['id']}"},
            )
            if delivery:
                setup_email = {"requested": True, "sent": True, "provider": delivery.get("provider") if isinstance(delivery, dict) else "configured"}
        except Exception:
            setup_email = {"requested": True, "sent": False, "provider": None}
        await db.distrogrid_invitations.update_one(
            {"id": invitation["id"]},
            {"$set": {"email_sent": setup_email["sent"], "email_provider": setup_email["provider"], "email_attempted_at": now_iso()}},
        )
    await audit(action="tenant.created", actor=str(admin.get("_id") or admin.get("id")), tenant_id=tenant_id, target=tenant_id, after={"portal_plan": payload.portal_plan, "api_plan": payload.api_plan, "status": payload.status, "onboarding_method": payload.onboarding_method, "setup_email_sent": setup_email["sent"]})
    return {
        "tenant": json_safe(tenant), "owner": json_safe(owner), "invitation": json_safe(invitation), "portal_url": f"https://distrogrid.therecordbase.com/{portal_slug}" if payload.portal_plan else None,
        "setup_token": setup_token, "setup_url": setup_url, "setup_email": setup_email,
        "warning": "The owner setup link is shown once." if setup_token else None,
    }


@router.put("/admin/tenants/{tenant_id}/domain")
async def admin_set_tenant_domain(tenant_id: str, payload: TenantDomainUpdate, request: Request):
    admin = await require_admin(request, "distrogrid_domains")
    host = normalize_hostname(payload.hostname)
    if not host or "." not in host:
        raise HTTPException(422, "Enter a complete portal hostname")
    tenant = await db.distrogrid_tenants.find_one({"id": tenant_id})
    if not tenant:
        raise HTTPException(404, "DistroGrid tenant not found")
    if host.endswith(MANAGED_PORTAL_DOMAIN_SUFFIX) and not is_managed_portal_hostname(tenant, host):
        raise HTTPException(422, f"Use {tenant.get('portal_slug')}.therecordbase.com for this portal, or enter a domain the tenant controls")
    conflict = await db.distrogrid_tenants.find_one({"id": {"$ne": tenant_id}, "$or": [{"primary_domain": host}, {"domains.hostname": host}]})
    if conflict:
        raise HTTPException(409, "This domain belongs to another DistroGrid tenant")
    domains = [entry for entry in (tenant.get("domains") or []) if normalize_hostname(entry.get("hostname")) != host]
    instructions = domain_connection_instructions(host)
    entry = {"hostname": host, "status": payload.status, "updated_at": now_iso()}
    if payload.status == "pending":
        entry.update({
            "dns_status": "pending", "certificate_status": "waiting_for_dns",
            "cname_target": DOMAIN_CNAME_TARGET, "instructions": instructions,
        })
    domains.append(entry)
    update = {"domains": domains, "updated_at": now_iso()}
    if payload.make_primary and payload.status == "verified":
        update["primary_domain"] = host
    await db.distrogrid_tenants.update_one({"id": tenant_id}, {"$set": update})
    if payload.status == "pending":
        try:
            enqueue_domain_provisioning(tenant_id, host)
        except (OSError, ValueError) as exc:
            entry.update({"certificate_status": "error", "last_error": "Automatic domain setup is temporarily unavailable."})
            await db.distrogrid_tenants.update_one({"id": tenant_id}, {"$set": {"domains": domains, "updated_at": now_iso()}})
            await audit(action="tenant.domain.admin_request_failed", actor=str(admin.get("_id") or admin.get("id")), tenant_id=tenant_id, target=host, after={"status": "error"}, reason=str(exc)[:300])
            raise HTTPException(503, "Automatic domain setup is temporarily unavailable. Please try again shortly.")
    await audit(action="tenant.domain.updated", actor=str(admin.get("_id") or admin.get("id")), tenant_id=tenant_id, target=host, after={"status": payload.status, "primary": payload.make_primary, "cname_target": DOMAIN_CNAME_TARGET if payload.status == "pending" else None})
    return {"hostname": host, "status": payload.status, "primary": update.get("primary_domain") == host, "instructions": instructions if payload.status == "pending" else None}


@router.put("/admin/tenants/{tenant_id}/portal-slug")
async def admin_set_tenant_portal_slug(tenant_id: str, payload: PortalSlugUpdate, request: Request):
    admin = await require_admin(request, "distrogrid_domains")
    slug = normalize_portal_slug(payload.portal_slug)
    if len(slug) < 2 or slug in {"admin", "api", "www", "distrogrid", "signin", "signup", "login", "pricing", "developers"}:
        raise HTTPException(422, "Choose a valid portal URL name")
    tenant = await db.distrogrid_tenants.find_one({"id": tenant_id})
    if not tenant or not tenant.get("portal_plan"):
        raise HTTPException(404, "Portal-enabled DistroGrid tenant not found")
    conflict = await db.distrogrid_tenants.find_one({"portal_slug": slug, "id": {"$ne": tenant_id}})
    if conflict:
        raise HTTPException(409, "That portal URL name is already in use")
    await db.distrogrid_tenants.update_one({"id": tenant_id}, {"$set": {"portal_slug": slug, "updated_at": now_iso()}})
    await audit(action="tenant.portal_slug.admin_updated", actor=str(admin.get("_id") or admin.get("id")), tenant_id=tenant_id, target=slug, before={"portal_slug": tenant.get("portal_slug")}, after={"portal_slug": slug})
    return {"portal_slug": slug, "portal_url": f"https://distrogrid.therecordbase.com/{slug}"}


@router.post("/admin/tenants/{tenant_id}/keys", status_code=201)
async def admin_create_api_key(tenant_id: str, payload: ApiKeyCreate, request: Request):
    admin = await require_admin(request, "distrogrid_developer")
    tenant = await db.distrogrid_tenants.find_one({"id": tenant_id})
    if not tenant or not tenant.get("api_plan"):
        raise HTTPException(404, "API-enabled tenant not found")
    return await issue_api_key(tenant, payload, str(admin.get("_id") or admin.get("id")))


@router.patch("/admin/tenants/{tenant_id}/status")
async def admin_update_tenant_status(tenant_id: str, payload: AdminTenantStatusUpdate, request: Request):
    admin = await require_admin(request, "distrogrid_tenants")
    tenant = await db.distrogrid_tenants.find_one({"id": tenant_id})
    if not tenant:
        raise HTTPException(404, "DistroGrid tenant not found")
    if payload.status == "active" and tenant.get("kyb_status") != "verified":
        raise HTTPException(409, "Verify KYB before activating this tenant")
    update = {"status": payload.status, "status_reason": payload.reason, "updated_at": now_iso()}
    await db.distrogrid_tenants.update_one({"id": tenant_id}, {"$set": update})
    await audit(action=f"tenant.{payload.status}", actor=str(admin.get("_id") or admin.get("id")), tenant_id=tenant_id, target=tenant_id, before={"status": tenant.get("status")}, after=update, reason=payload.reason)
    return {"id": tenant_id, **update}


@router.patch("/admin/tenants/{tenant_id}/kyb")
async def admin_update_tenant_kyb(tenant_id: str, payload: AdminTenantKybUpdate, request: Request):
    admin = await require_admin(request, "distrogrid_tenants")
    tenant = await db.distrogrid_tenants.find_one({"id": tenant_id})
    if not tenant:
        raise HTTPException(404, "DistroGrid tenant not found")
    update = {"kyb_status": payload.status, "kyb_reason": payload.reason, "kyb_updated_at": now_iso(), "updated_at": now_iso()}
    await db.distrogrid_tenants.update_one({"id": tenant_id}, {"$set": update})
    await audit(action=f"tenant.kyb_{payload.status}", actor=str(admin.get("_id") or admin.get("id")), tenant_id=tenant_id, target=tenant_id, before={"kyb_status": tenant.get("kyb_status")}, after=update, reason=payload.reason)
    return {"id": tenant_id, **update}


@router.patch("/admin/tenants/{tenant_id}/capacity")
async def admin_update_tenant_capacity(tenant_id: str, payload: AdminTenantCapacityUpdate, request: Request):
    admin = await require_admin(request, "distrogrid_tenants")
    tenant = await db.distrogrid_tenants.find_one({"id": tenant_id})
    if not tenant:
        raise HTTPException(404, "DistroGrid tenant not found")
    update = {"artist_limit": payload.artist_limit, "updated_at": now_iso()}
    await db.distrogrid_tenants.update_one({"id": tenant_id}, {"$set": update})
    await audit(
        action="tenant.artist_limit.updated", actor=str(admin.get("_id") or admin.get("id")), tenant_id=tenant_id,
        target=tenant_id, before={"artist_limit": tenant.get("artist_limit")}, after=update,
        reason=payload.reason, request_id=request.headers.get("x-request-id"),
    )
    return {"id": tenant_id, **update, "entitlements": tenant_entitlements({**tenant, **update})}


@router.get("/admin/releases")
async def admin_releases(request: Request, status: Optional[str] = None, tenant_id: Optional[str] = None, limit: int = Query(100, ge=1, le=500)):
    await require_admin(request, "distrogrid_release_ops")
    query: dict[str, Any] = {"distrogrid_tenant_id": {"$exists": True}}
    if tenant_id:
        query["distrogrid_tenant_id"] = tenant_id
    if status:
        query["status"] = status
    rows = await db.releases.find(query).sort("updated_at", -1).limit(limit).to_list(limit)
    tenant_ids = list({row.get("distrogrid_tenant_id") for row in rows if row.get("distrogrid_tenant_id")})
    tenants = await db.distrogrid_tenants.find({"id": {"$in": tenant_ids}}, {"id": 1, "company_name": 1}).to_list(len(tenant_ids) or 1)
    tenant_names = {row["id"]: row.get("company_name") for row in tenants}
    return {"data": [{**release_projection(row), "tenant_name": tenant_names.get(row.get("distrogrid_tenant_id"), "Unknown tenant")} for row in rows]}


@router.post("/admin/releases/{release_id}/action")
async def admin_release_action(release_id: str, payload: AdminReleaseAction, request: Request, background_tasks: BackgroundTasks):
    admin = await require_admin(request, "distrogrid_release_ops")
    release = await db.releases.find_one({"id": release_id, "distrogrid_tenant_id": {"$exists": True}})
    if not release:
        raise HTTPException(404, "DistroGrid release not found")
    timestamp = now_iso()
    if payload.action == "rescan":
        update = {"moderation_status": "PENDING", "status": "pending", "updated_at": timestamp}
        if _moderation_runner and release.get("distrogrid_environment") != "test":
            background_tasks.add_task(_moderation_runner, release_id)
    elif payload.action == "request_fixes":
        update = {"moderation_status": "NEEDS_FIXES", "status": "needs_fixes", "distrogrid_admin_reason": payload.reason, "updated_at": timestamp}
    elif payload.action == "approve":
        if not release_assets_complete(release) or not (release.get("metadata") or {}).get("rights_certified"):
            raise HTTPException(422, "Artwork, track audio, and the rights declaration are required before approval")
        if release.get("rights_hold") or release.get("verification_required") or release.get("licensing_status") in {"missing", "rejected"}:
            raise HTTPException(409, "Resolve rights, verification, and licensing requirements before approval")
        update = {"moderation_status": "APPROVED", "status": "approved", "distrogrid_admin_reason": payload.reason, "updated_at": timestamp}
    else:
        if release.get("delivery_status") not in {"failed", "rejected", "blocked"}:
            raise HTTPException(409, "Only failed, rejected, or blocked deliveries can be retried")
        update = {"delivery_status": "retry_queued", "delivery_retry_state": "queued", "distrogrid_admin_reason": payload.reason, "updated_at": timestamp}
    await db.releases.update_one({"id": release_id, "distrogrid_tenant_id": release["distrogrid_tenant_id"]}, {"$set": update})
    actor = str(admin.get("_id") or admin.get("id"))
    await audit(action=f"release.admin_{payload.action}", actor=actor, tenant_id=release["distrogrid_tenant_id"], target=release_id, before={"status": release.get("status"), "moderation_status": release.get("moderation_status"), "delivery_status": release.get("delivery_status")}, after=update, reason=payload.reason)
    return {"id": release_id, **update}


@router.get("/admin/api-customers")
async def admin_api_customers(request: Request):
    await require_admin(request, "distrogrid_developer")
    tenants = await db.distrogrid_tenants.find({"api_plan": {"$ne": None}}).sort("created_at", -1).limit(500).to_list(500)
    month = datetime.now(timezone.utc).strftime("%Y-%m")
    result = []
    for tenant in tenants:
        usage = await db.distrogrid_api_usage.find_one({"tenant_id": tenant["id"], "month": month}) or {}
        keys = await db.distrogrid_api_keys.find({"tenant_id": tenant["id"]}, {"key_hash": 0}).sort("created_at", -1).to_list(100)
        webhooks = await db.distrogrid_webhooks.count_documents({"tenant_id": tenant["id"], "status": "active"})
        result.append({"tenant": json_safe(tenant), "usage": int(usage.get("requests", 0)), "keys": [json_safe(key) for key in keys], "active_webhooks": webhooks})
    return {"data": result, "month": month}


@router.post("/admin/api-keys/{key_id}/revoke")
async def admin_revoke_api_key(key_id: str, payload: AdminReasonRequest, request: Request):
    admin = await require_admin(request, "distrogrid_developer")
    key = await db.distrogrid_api_keys.find_one({"id": key_id})
    if not key:
        raise HTTPException(404, "DistroGrid API key not found")
    update = {"status": "revoked", "revoked_at": now_iso(), "revoke_reason": payload.reason}
    await db.distrogrid_api_keys.update_one({"id": key_id}, {"$set": update})
    await audit(action="api_key.revoked", actor=str(admin.get("_id") or admin.get("id")), tenant_id=key.get("tenant_id"), target=key_id, before={"status": key.get("status")}, after=update, reason=payload.reason)
    return {"id": key_id, **update}


@router.get("/admin/pricing")
async def admin_pricing(request: Request):
    await require_admin(request, "distrogrid_pricing")
    return {"portal": PORTAL_PLANS, "api": API_PLANS, "currency": "usd", "versioning": "Stripe prices are immutable; publish new price IDs and grandfather existing subscriptions."}


@router.get("/admin/domains")
async def admin_domains(request: Request):
    await require_admin(request, "distrogrid_domains")
    tenants = await db.distrogrid_tenants.find({"$or": [{"portal_slug": {"$ne": None}}, {"primary_domain": {"$ne": None}}, {"domains.0": {"$exists": True}}]}).sort("company_name", 1).limit(500).to_list(500)
    return {"data": [{"tenant_id": row["id"], "company_name": row.get("company_name"), "portal_slug": row.get("portal_slug"), "primary_domain": row.get("primary_domain"), "domains": row.get("domains") or [], "branding": row.get("branding") or {}} for row in tenants]}


@router.get("/admin/billing")
async def admin_billing(request: Request):
    await require_admin(request, "distrogrid_billing")
    tenants = await db.distrogrid_tenants.find({"$or": [{"portal_plan": {"$ne": None}}, {"api_plan": {"$ne": None}}]}).sort("updated_at", -1).limit(500).to_list(500)
    return {"data": [{"tenant_id": row["id"], "company_name": row.get("company_name"), "portal_plan": row.get("portal_plan"), "api_plan": row.get("api_plan"), "subscription_status": row.get("subscription_status") or "not_connected", "stripe_customer_id": row.get("stripe_customer_id"), "billing_email": row.get("billing_email"), "updated_at": row.get("updated_at")} for row in tenants]}


@router.get("/admin/royalties")
async def admin_royalties(request: Request, limit: int = Query(100, ge=1, le=500)):
    await require_admin(request, "distrogrid_royalties")
    statements = await db.distrogrid_statements.find({}).sort("period", -1).limit(limit).to_list(limit)
    payout_requests = await db.distrogrid_payout_requests.find({}).sort("created_at", -1).limit(limit).to_list(limit)
    return {"statements": [json_safe(row) for row in statements], "payout_requests": [json_safe(row) for row in payout_requests]}


@router.get("/admin/audit")
async def admin_audit_events(request: Request, tenant_id: Optional[str] = None, action: Optional[str] = None, limit: int = Query(100, ge=1, le=500)):
    await require_admin(request, "distrogrid_audit")
    query: dict[str, Any] = {}
    if tenant_id:
        query["tenant_id"] = tenant_id
    if action:
        query["action"] = {"$regex": action, "$options": "i"}
    rows = await db.distrogrid_audit_events.find(query).sort("created_at", -1).limit(limit).to_list(limit)
    return {"data": [json_safe(row) for row in rows]}


@router.get("/admin/system-health")
async def admin_system_health(request: Request):
    await require_admin(request, "distrogrid_overview")
    return {
        "moderation_pending": await db.releases.count_documents({"distrogrid_tenant_id": {"$exists": True}, "moderation_status": {"$in": ["PENDING", "PROCESSING", "REVIEW"]}}),
        "delivery_failures": await db.releases.count_documents({"distrogrid_tenant_id": {"$exists": True}, "delivery_status": {"$in": ["failed", "rejected"]}}),
        "webhook_failures": await db.distrogrid_webhooks.count_documents({"failure_count": {"$gt": 0}}),
        "pending_invitations": await db.distrogrid_invitations.count_documents({"status": "pending"}),
        "api_keys_active": await db.distrogrid_api_keys.count_documents({"status": "active"}),
        "updated_at": now_iso(),
    }


async def startup() -> None:
    if db is None:
        return
    legacy_artist_permissions = ["artists:manage", "releases:create", "releases:view"]
    current_artist_permissions = sorted(ROLE_PERMISSIONS["artist"])
    for role in ("artist", "label_client"):
        await db.distrogrid_users.update_many(
            {"role": role, "permissions": legacy_artist_permissions},
            {"$set": {"permissions": current_artist_permissions, "updated_at": now_iso()}},
        )
    await db.distrogrid_users.create_index("email", unique=True)
    await db.distrogrid_tenants.create_index("portal_slug", unique=True, partialFilterExpression={"portal_slug": {"$type": "string"}})
    legacy_portals = await db.distrogrid_tenants.find({"portal_plan": {"$ne": None}, "$or": [{"portal_slug": None}, {"portal_slug": {"$exists": False}}]}).to_list(5000)
    for tenant in legacy_portals:
        base_slug = normalize_portal_slug(tenant.get("company_name")) or "label"
        slug = base_slug
        existing = await db.distrogrid_tenants.find_one({"portal_slug": slug})
        if existing:
            suffix = str(tenant.get("id") or uuid.uuid4()).replace("-", "")[:6]
            slug = f"{base_slug[:41]}-{suffix}"
        await db.distrogrid_tenants.update_one({"id": tenant["id"]}, {"$set": {"portal_slug": slug, "updated_at": now_iso()}})
    await db.distrogrid_api_keys.create_index("key_hash", unique=True)
    await db.distrogrid_idempotency.create_index([("tenant_id", 1), ("key", 1), ("operation", 1)], unique=True)
    await db.distrogrid_audit_events.create_index([("tenant_id", 1), ("created_at", -1)])
    await db.distrogrid_artists.create_index([("tenant_id", 1), ("owner_user_id", 1), ("normalized_name", 1)], unique=True)
    await db.distrogrid_invitations.create_index("token_hash", unique=True)
    await db.distrogrid_api_rate_windows.create_index("expires_at", expireAfterSeconds=0)
    await db.releases.create_index([("distrogrid_tenant_id", 1), ("id", 1)])
