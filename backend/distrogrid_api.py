"""DistroGrid tenant, developer API, and administration surface.

The module deliberately stores DistroGrid ownership on the canonical TRB
``releases`` collection.  It must never grow a second release catalog.
"""

from __future__ import annotations

import csv
import io
import hashlib
import hmac
import ipaddress
import json
import os
import re
import secrets
import socket
import time
import uuid
import asyncio
from decimal import ROUND_HALF_UP, Decimal
from html import escape
from base64 import urlsafe_b64decode, urlsafe_b64encode
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Annotated, Any, Awaitable, Callable, Literal, Optional
from urllib.parse import urlparse

import bcrypt
import jwt
import requests
import stripe
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from fastapi import APIRouter, BackgroundTasks, Depends, File, Header, HTTPException, Query, Request, Response, UploadFile, Form
from pydantic import AfterValidator, BaseModel, EmailStr, Field, ValidationError, model_validator
from pymongo import ReturnDocument
from pymongo.errors import DuplicateKeyError


router = APIRouter(prefix="/api/distrogrid", tags=["DistroGrid"])
# Nginx maps the public DistroGrid host's /api/v1 path here. Keeping the
# internal prefix distinct prevents dg_* credentials from granting access to
# the smaller account-level TRB API Portal mounted at /api/v1.
public_api = APIRouter(prefix="/api/distrogrid/v1", tags=["DistroGrid API v1"])
db = None
_moderation_runner: Optional[Callable[[str], Awaitable[None]]] = None
_admin_resolver: Optional[Callable[[Request, str], Awaitable[dict]]] = None
_asset_uploader: Optional[Callable[..., Awaitable[dict]]] = None
_uploader_support = None
_release_normalizer = None
_submission_validator = None
_branding_logo_uploader: Optional[Callable[..., Awaitable[dict]]] = None
_branding_favicon_uploader: Optional[Callable[..., Awaitable[dict]]] = None
_email_sender: Optional[Callable[..., Awaitable[Optional[dict]]]] = None
_credential_encryptor: Optional[Callable[[str], str]] = None
_credential_decryptor: Optional[Callable[[str], str]] = None

ACCESS_COOKIE = "distrogrid_access_token"
REFRESH_COOKIE = "distrogrid_refresh_token"
JWT_ALGORITHM = "HS256"

PORTAL_PLANS = {'starter': {'name': 'Starter',
             'monthly': 100,
             'annual': 1000,
             'artists': 50,
             'submissions': 2000,
             'staff': 3,
             'portals': 1,
             'features': ['branded_portal',
                          'custom_domain',
                          'artist_self_service',
                          'artist_invites',
                          'team_roles',
                          'release_metadata',
                          'label_review',
                          'automatic_quality_review',
                          'delivery_tracking',
                          'statements',
                          'branded_email',
                          'standard_support',
                          'content_id'],
             'highlights': ['Branded portal, custom domain and SSL',
                            '50 artists and 3 staff seats',
                            'Up to 2,000 releases a year',
                            'Artist signup and label approvals',
                            'Shared TRB release uploader',
                            'Delivery tracking and statements',
                            'Standard support']},
 'pro': {'name': 'Pro',
         'monthly': 199,
         'annual': 1990,
         'artists': 250,
         'submissions': 5000,
         'staff': 10,
         'portals': 1,
         'features': ['branded_portal',
                      'custom_domain',
                      'artist_self_service',
                      'artist_invites',
                      'team_roles',
                      'release_metadata',
                      'label_review',
                      'automatic_quality_review',
                      'delivery_tracking',
                      'statements',
                      'branded_email',
                      'standard_support',
                      'content_id',
                      'catalog_migration',
                      'priority_support',
                      'catalog_export'],
         'highlights': ['Everything in Starter',
                        'Catalog CSV exports',
                        'Link an existing TRB catalog',
                        'Up to 5,000 releases a year',
                        '250 artists and 10 staff seats',
                        'Priority support']},
 'scale': {'name': 'Scale',
           'monthly': 399,
           'annual': 3990,
           'artists': 1000,
           'submissions': 10000,
           'staff': None,
           'portals': 1,
           'features': ['branded_portal',
                        'custom_domain',
                        'artist_self_service',
                        'artist_invites',
                        'team_roles',
                        'release_metadata',
                        'label_review',
                        'automatic_quality_review',
                        'delivery_tracking',
                        'statements',
                        'branded_email',
                        'standard_support',
                        'content_id',
                        'catalog_migration',
                        'priority_support',
                        'catalog_export',
                        'audit_trail'],
           'highlights': ['Everything in Pro',
                          'Tenant activity audit dashboard',
                          'Unlimited staff seats',
                          '1,000 artists and 10,000 submissions/year',
                          'Priority support']},
 'enterprise': {'name': 'Enterprise',
                'monthly': None,
                'annual': None,
                'artists': None,
                'submissions': None,
                'staff': None,
                'portals': None,
                'features': ['branded_portal',
                             'custom_domain',
                             'artist_self_service',
                             'artist_invites',
                             'team_roles',
                             'release_metadata',
                             'label_review',
                             'automatic_quality_review',
                             'delivery_tracking',
                             'statements',
                             'branded_email',
                             'standard_support',
                             'content_id',
                             'catalog_migration',
                             'priority_support',
                             'catalog_export',
                             'audit_trail',
                             'custom_sla',
                             'dedicated_onboarding'],
                'highlights': ['Everything in Scale',
                               'Custom capacity and portal arrangements',
                               'Dedicated onboarding',
                               'Custom SLA scoped before activation']}}

API_PLANS = {'launch': {'name': 'Launch API',
            'monthly': 149,
            'annual': 1490,
            'requests': 25000,
            'submissions': 500,
            'labels': 2,
            'keys': 3,
            'webhooks': 5,
            'rpm': 60,
            'retention_days': None,
            'features': ['test_live_environments',
                         'release_api',
                         'asset_api',
                         'metadata_api',
                         'submission_api',
                         'delivery_reads',
                         'catalog_reads',
                         'royalty_reads',
                         'signed_webhooks'],
            'highlights': ['Core release, upload and delivery APIs',
                           'Test/live keys and signed webhooks',
                           'Catalog, royalty and aggregate analytics reads',
                           '3 API keys and 5 webhook endpoints',
                           '60 requests/minute']},
 'growth': {'name': 'Growth API',
            'monthly': 399,
            'annual': 3990,
            'requests': 250000,
            'submissions': 5000,
            'labels': 10,
            'keys': 10,
            'webhooks': 15,
            'rpm': 300,
            'retention_days': None,
            'features': ['test_live_environments',
                         'release_api',
                         'asset_api',
                         'metadata_api',
                         'submission_api',
                         'delivery_reads',
                         'catalog_reads',
                         'royalty_reads',
                         'signed_webhooks',
                         'priority_support',
                         'release_analytics',
                         'catalog_export'],
            'highlights': ['Everything in Launch',
                           'Per-release stream and revenue reporting',
                           'Catalog CSV export API',
                           '10 keys and 15 webhook endpoints',
                           '300 requests/minute',
                           'Priority support']},
 'scale': {'name': 'Scale API',
           'monthly': 899,
           'annual': 8990,
           'requests': 1000000,
           'submissions': 25000,
           'labels': 25,
           'keys': 25,
           'webhooks': 50,
           'rpm': 1000,
           'retention_days': None,
           'features': ['test_live_environments',
                        'release_api',
                        'asset_api',
                        'metadata_api',
                        'submission_api',
                        'delivery_reads',
                        'catalog_reads',
                        'royalty_reads',
                        'signed_webhooks',
                        'priority_support',
                        'release_analytics',
                        'catalog_export',
                        'technical_contact',
                        'usage_diagnostics'],
           'highlights': ['Everything in Growth',
                          'Monthly usage and capacity diagnostics API',
                          '25 keys and 50 webhook endpoints',
                          '1,000 requests/minute',
                          'Named technical contact']},
 'enterprise': {'name': 'Enterprise API',
                'monthly': None,
                'annual': None,
                'requests': None,
                'submissions': None,
                'labels': None,
                'keys': None,
                'webhooks': None,
                'rpm': None,
                'retention_days': None,
                'features': ['test_live_environments',
                             'release_api',
                             'asset_api',
                             'metadata_api',
                             'submission_api',
                             'delivery_reads',
                             'catalog_reads',
                             'royalty_reads',
                             'signed_webhooks',
                             'priority_support',
                             'release_analytics',
                             'catalog_export',
                             'technical_contact',
                             'usage_diagnostics',
                             'custom_sla',
                             'dedicated_onboarding'],
                'highlights': ['Everything in Scale',
                               'Custom throughput and capacity',
                               'Dedicated integration onboarding',
                               'Custom SLA scoped before activation']}}

API_SCOPES = {
    "releases:read", "releases:write", "assets:write", "submissions:write",
    "delivery:read", "royalties:read", "analytics:read", "webhooks:manage",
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
TRACK_ASSET_FIELDS = {
    "audio_path", "audio_url", "audio_uploaded", "audio_original_filename", "audio_size_bytes", "audio_uploaded_at",
    "atmos_audio_path", "atmos_audio_url", "atmos_audio_uploaded", "atmos_original_filename", "atmos_size_bytes", "atmos_uploaded_at", "atmos_qc_status", "atmos_qc_details",
    "instrumental_alternate_path", "instrumental_alternate_url", "instrumental_alternate_uploaded", "instrumental_alternate_original_filename", "instrumental_alternate_size_bytes", "instrumental_alternate_uploaded_at",
    "apple_digital_master_path", "apple_digital_master_url", "apple_digital_master_uploaded", "apple_digital_master_original_filename", "apple_digital_master_size_bytes", "apple_digital_master_uploaded_at",
}
# Only these artist-supplied fields may be mirrored out of metadata. Payment,
# approval, environment and asset fields can only be changed by their handlers.
TRB_METADATA_FIELDS = {
    "genre", "secondary_genre", "language", "release_format", "release_version", "release_time", "release_timezone", "preorder_date",
    "license_type", "license_info", "is_instrumental", "is_transfer", "original_release_date", "original_upc", "original_isrc", "upc", "isrc",
    "p_line", "c_line", "collaborator_splits", "credits", "songwriter_names", "producers", "rights_certified", "is_new_artist",
    "spotify_uri", "apple_uri", "explicit", "is_explicit", "is_cover_song", "cover_song_license_requested", "priority_release_requested",
    "ai_usage", "ai_tools", "ai_plans", "ai_generated_vocals", "ai_generated_instrumental", "ai_track_count",
    "apple_motion_artwork_enabled", "delivery_store_mode", "additional_delivery_services", "additional_delivery_rights_confirmations",
    "submitter_review_notes", "internal_notes", "upload_mode", "assigned_artist_key", "assigned_artist_name", "primary_artists_full",
}

def accept_trb_uploader_payload(value):
    if not isinstance(value, dict):
        return value
    value = dict(value)
    metadata = dict(value.get("metadata") or {})
    for field in TRB_METADATA_FIELDS:
        if field in value:
            metadata[field] = value[field]
    artists = value.get("primary_artists")
    if artists is not None:
        metadata["primary_artists_full"] = [dict(artist) if isinstance(artist, dict) else {"name": str(artist)} for artist in artists]
        value["primary_artists"] = [str(artist.get("name") or "") if isinstance(artist, dict) else str(artist) for artist in artists]
    if isinstance(value.get("territories"), str):
        value["territories"] = [part.strip() for part in value["territories"].split(",") if part.strip()]
    if "sublabel_name" in value and value.get("sublabel_name"):
        value["label_name"] = value["sublabel_name"]
    value["metadata"] = metadata
    return value


def release_is_editable(release: dict) -> bool:
    return (release.get("status") == "draft"
            and release.get("distrogrid_label_status") in {"draft", "changes_requested"}
            and release.get("delivery_status") in {None, "not_submitted"})


def trusted_tracks(tracks: list[dict], existing: Optional[list[dict]] = None) -> list[dict]:
    """Only upload routes set audio asset fields; keep the stored values on metadata edits."""
    prior = existing or []
    cleaned = []
    for index, track in enumerate(tracks):
        if not isinstance(track, dict):
            raise HTTPException(422, f"Track {index + 1} must be an object")
        entry = {key: value for key, value in track.items() if key not in TRACK_ASSET_FIELDS}
        stored = next((item for item in prior if isinstance(item, dict) and track.get("id") and item.get("id") == track["id"]), None)
        if stored is None and not track.get("id") and index < len(prior) and isinstance(prior[index], dict):
            stored = prior[index]
        if stored:
            entry.update({key: stored[key] for key in TRACK_ASSET_FIELDS if key in stored})
        entry["id"] = str(entry.get("id") or uuid.uuid4())
        entry["track_number"] = index + 1
        cleaned.append(entry)
    return cleaned
DOMAIN_CNAME_TARGET = os.getenv("DISTROGRID_DOMAIN_CNAME_TARGET", "wl.therecordbase.com").strip().lower().rstrip(".")
DOMAIN_QUEUE_DIR = Path(os.getenv("DISTROGRID_DOMAIN_QUEUE_DIR", "/var/lib/therecordbase/distrogrid-domain-queue"))
MANAGED_PORTAL_DOMAIN_SUFFIX = ".therecordbase.com"


def configure(mongo_db, *, moderation_runner=None, admin_resolver=None, asset_uploader=None, branding_logo_uploader=None, branding_favicon_uploader=None, email_sender=None, credential_encryptor=None, credential_decryptor=None, uploader_support=None, release_normalizer=None, submission_validator=None) -> None:
    global _uploader_support, _release_normalizer, _submission_validator
    global db, _moderation_runner, _admin_resolver, _asset_uploader, _branding_logo_uploader, _branding_favicon_uploader, _email_sender, _credential_encryptor, _credential_decryptor
    db = mongo_db
    _uploader_support = uploader_support
    _release_normalizer = release_normalizer
    _submission_validator = submission_validator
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
    result.pop("secret_encrypted", None)
    result.pop("token_hash", None)
    result.pop("password_reset", None)
    result.pop("password_reset_window", None)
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
            "portal_submissions_per_year": portal_release_limit(tenant) if portal_plan_key else None,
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


def require_plan_feature(tenant: dict, product: str, feature: str) -> None:
    plans = PORTAL_PLANS if product == "portal" else API_PLANS
    if feature not in plans.get(tenant.get(f"{product}_plan"), {}).get("features", []):
        raise HTTPException(403, f"Your {product} plan does not include {feature.replace('_', ' ')}. Upgrade your plan to use this feature.")


async def require_portal_feature(user: dict, feature: str) -> dict:
    tenant = await db.distrogrid_tenants.find_one({"id": user["tenant_id"]}) or {}
    require_plan_feature(tenant, "portal", feature)
    return tenant


def csv_safe_row(values: list[Any]) -> list[Any]:
    """Prevent spreadsheet software from executing user-supplied formula cells."""
    return ["'" + str(v) if isinstance(v, str) and v.lstrip().startswith(("=", "+", "-", "@", "\t", "\r", "\n")) else ("" if v is None else v) for v in values]


def catalog_csv(rows: list[dict]) -> Response:
    output = io.StringIO(); writer = csv.writer(output)
    writer.writerow(["release_id", "title", "primary_artists", "upc", "release_date", "status", "delivery_status"])
    for row in rows:
        values = [row.get("id"), row.get("title"), "; ".join(row.get("primary_artists") or []), row.get("upc"), row.get("release_date"), row.get("status"), row.get("delivery_status")]
        writer.writerow(csv_safe_row(values))
    return Response(output.getvalue(), media_type="text/csv", headers={"Content-Disposition": 'attachment; filename="distrogrid-catalog.csv"'})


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
        "aud": "distrogrid", "type": token_type, "sv": user.get("session_version", 0),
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
    if payload.get("sv", 0) != user.get("session_version", 0):
        raise HTTPException(401, "Sign in again after your password change")
    tenant = await db.distrogrid_tenants.find_one({"id": user.get("tenant_id")})
    if not tenant or tenant.get("status") not in {"active", "sandbox"}:
        raise HTTPException(403, "DistroGrid tenant is not active")
    if tenant_payment_required(tenant) and not payment_exempt_path(request.url.path):
        raise HTTPException(402, "Payment is required to use this portal. Ask the account owner to complete billing.")
    return json_safe(user)


PAID_SUBSCRIPTION_STATUSES = {"active", "trialing"}
FAILED_PAYMENT_STATUSES = {"past_due", "unpaid", "incomplete"}


def tenant_payment_required(tenant: Optional[dict]) -> Optional[str]:
    """Why a self-serve tenant must pay before using the portal, or None.

    Enterprise (custom-priced) plans and accounts TRB bills directly are never
    blocked here. "first_payment" means no subscription yet; "payment_failed"
    means Stripe could not collect and the card needs updating.
    """
    if not tenant or tenant.get("billing_exempt"):
        return None
    if all(plan_price_cents(product, tenant.get(f"{product}_plan"), "monthly") is None for product in ("portal", "api")):
        return None
    status = tenant.get("subscription_status")
    if status in PAID_SUBSCRIPTION_STATUSES:
        return None
    if tenant.get("stripe_subscription_id") and status in FAILED_PAYMENT_STATUSES:
        return "payment_failed"
    return "first_payment"


def payment_exempt_path(path: str) -> bool:
    # Billing, session and sign-out stay available so an unpaid account can pay.
    tail = path.split("/api/distrogrid", 1)[-1]
    return tail in {"/me", "/auth/logout", "/tenant"} or tail.startswith("/tenant/billing")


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


def _password_fits_bcrypt(value: str) -> str:
    # bcrypt only reads the first 72 bytes; reject longer passwords instead of silently ignoring the rest.
    if len(value.encode("utf-8")) > 72:
        raise ValueError("Password must be at most 72 UTF-8 bytes")
    return value


NewPassword = Annotated[str, Field(min_length=12, max_length=72), AfterValidator(_password_fits_bcrypt)]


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


class PasswordRecoveryRequest(BaseModel):
    email: EmailStr
    hostname: Optional[str] = Field(default=None, max_length=255)
    portal_slug: Optional[str] = Field(default=None, max_length=64)


class PasswordResetRequest(BaseModel):
    token: str = Field(min_length=32, max_length=128)
    password: str = Field(min_length=12, max_length=72)
    hostname: Optional[str] = Field(default=None, max_length=255)
    portal_slug: Optional[str] = Field(default=None, max_length=64)

    @model_validator(mode="after")
    def validate_password_bytes(self):
        if len(self.password.encode("utf-8")) > 72:
            raise ValueError("Password must be at most 72 UTF-8 bytes")
        return self


class TenantCreate(BaseModel):
    company_name: str = Field(min_length=2, max_length=160)
    owner_name: str = Field(min_length=2, max_length=120)
    owner_email: EmailStr
    password: Optional[NewPassword] = None
    onboarding_method: Literal["email", "manual"] = "email"
    portal_plan: Optional[str] = None
    api_plan: Optional[str] = None
    status: Literal["active"] = "active"
    brand_name: Optional[str] = Field(default=None, max_length=120)
    portal_slug: Optional[str] = Field(default=None, max_length=64)
    primary_color: str = Field(default="#0070F3", pattern=r"^#[0-9A-Fa-f]{6}$")
    accent_color: str = Field(default="#10B981", pattern=r"^#[0-9A-Fa-f]{6}$")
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
    password: NewPassword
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
    password: NewPassword


class PublicArtistSignup(BaseModel):
    portal_slug: str = Field(min_length=2, max_length=48)
    hostname: Optional[str] = Field(default=None, max_length=255)
    name: str = Field(min_length=2, max_length=120)
    email: EmailStr
    password: NewPassword


class ArtistSignupSettings(BaseModel):
    enabled: bool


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
    release_limit: Optional[int] = Field(default=None, ge=0, le=10_000_000)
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
    payout_method: Optional[str] = Field(default=None, max_length=200)


class AdminPayoutDecision(BaseModel):
    decision: Literal["paid", "rejected"]
    reason: str = Field(min_length=3, max_length=1000)
    reference: Optional[str] = Field(default=None, max_length=200)


class ExistingTrbCatalogTransferRequest(BaseModel):
    confirmation: Literal["IMPORT"]
    release_ids: list[str] = Field(min_length=1, max_length=100)


class ReleaseCreate(BaseModel):
    @model_validator(mode="before")
    @classmethod
    def trb_payload(cls, value):
        return accept_trb_uploader_payload(value)

    # A portal draft is intentionally allowed to begin empty. The complete
    # delivery requirements are enforced by submit_to_label after the artist
    # has worked through the upload workspace.
    title: str = Field(default="", max_length=200)
    primary_artists: list[str | dict[str, Any]] = Field(default_factory=list)
    label_name: str = Field(default="", max_length=160)
    release_date: Optional[str] = None
    tracks: list[dict[str, Any]] = Field(default_factory=list)
    territories: list[str] = Field(default_factory=lambda: ["worldwide"])
    selected_delivery_stores: list[str] = Field(default_factory=list)
    copyright: Optional[str] = Field(default=None, max_length=300)
    metadata: dict[str, Any] = Field(default_factory=dict)


class ReleaseUpdate(BaseModel):
    @model_validator(mode="before")
    @classmethod
    def trb_payload(cls, value):
        return accept_trb_uploader_payload(value)

    # Drafts may remain incomplete until submit_to_label applies the full
    # store-facing validation.  Keep this aligned with ReleaseCreate so an
    # artist can save an empty or partially completed draft more than once.
    title: Optional[str] = Field(default=None, max_length=200)
    primary_artists: Optional[list[str | dict[str, Any]]] = None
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
    events: list[Literal["release.moderation.completed", "delivery.status.changed"]] = Field(min_length=1)
    name: str = Field(min_length=1, max_length=100)
    environment: Optional[Literal["test", "live"]] = None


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
    if not user or not verify_password(payload.password, user.get("password_hash", "")):
        raise HTTPException(401, "Invalid email or password")
    if user.get("status") == "pending_approval":
        raise HTTPException(403, "Your signup is waiting for label approval")
    if user.get("status") != "active":
        raise HTTPException(401, "Invalid email or password")
    tenant = await db.distrogrid_tenants.find_one({"id": user.get("tenant_id")})
    if not tenant or tenant.get("status") not in {"active", "sandbox"}:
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
    if payload.get("sv", 0) != user.get("session_version", 0):
        raise HTTPException(401, "Sign in again after your password change")
    tenant = await db.distrogrid_tenants.find_one({"id": user.get("tenant_id")})
    if not tenant or tenant.get("status") not in {"active", "sandbox"}:
        raise HTTPException(403, "DistroGrid tenant is not active")
    set_auth_cookies(response, user)
    return {"user": json_safe(user)}


def password_recovery_portal_matches(tenant: dict, payload) -> bool:
    if payload.portal_slug and normalize_portal_slug(payload.portal_slug) != tenant.get("portal_slug"):
        return False
    host = normalize_hostname(payload.hostname)
    platform_host = host == "therecordbase.com" or host.endswith(".therecordbase.com")
    return not host or platform_host or host in {"localhost", "127.0.0.1"} or tenant_has_hostname(tenant, host)


async def deliver_password_recovery(tenant: dict, user: dict, raw_token: str, event_key: str) -> None:
    brand = (tenant.get("branding") or {}).get("brand_name") or tenant.get("company_name") or "DistroGrid"
    subject = f"Reset your {brand} password"
    # The fragment is never transmitted in HTTP access logs or referrer URLs.
    link = tenant_portal_url(tenant, f"/reset-password#token={raw_token}")
    paragraphs = ["Use the link below to choose a new password. It expires in 30 minutes and can be used once.", "If you did not request this, you can ignore this email. Your password has not changed."]
    html = portal_transactional_email_html(tenant, subject=subject, paragraphs=paragraphs, action_label="Reset password", action_url=link)
    text = "\n\n".join([subject, *paragraphs, f"Reset password: {link}"])
    if tenant_transactional_email_ready(tenant):
        sent = await send_tenant_transactional_email(tenant, to_email=user["email"], subject=subject, html=html, text=text, event_key=event_key)
    else:
        try:
            sent = bool(_email_sender and await _email_sender(user["email"], subject, html, text=text,
                reply_to_email=(tenant.get("branding") or {}).get("support_email"), include_standard_footer=False,
                headers={"Idempotency-Key": event_key}))
        except Exception:
            sent = False
    await audit(action="auth.password_reset_requested", actor=user["id"], tenant_id=tenant["id"], after={"email_sent": sent})


@router.post("/auth/forgot-password")
async def forgot_password(payload: PasswordRecoveryRequest, background_tasks: BackgroundTasks):
    # Identical public response for unknown, disabled, wrong-portal, and rate-limited accounts.
    result = {"message": "If an active account matches that email, a password reset link will be sent. Check your inbox and spam folder."}
    user = await db.distrogrid_users.find_one({"email": str(payload.email).lower(), "status": "active"})
    if not user:
        return result
    tenant = await db.distrogrid_tenants.find_one({"id": user.get("tenant_id"), "status": {"$in": ["active", "sandbox"]}})
    if not tenant or not password_recovery_portal_matches(tenant, payload):
        return result
    now = datetime.now(timezone.utc)
    window = user.get("password_reset_window") or {}
    if window.get("requested_at", "") > (now - timedelta(seconds=60)).isoformat():
        return result
    same_hour = window.get("started_at", "") > (now - timedelta(hours=1)).isoformat()
    count = int(window.get("count") or 0) if same_hour else 0
    if count >= 3:
        return result
    raw_token = secrets.token_urlsafe(40)
    digest = hashlib.sha256(raw_token.encode()).hexdigest()
    # Compare the previously read window so concurrent requests cannot bypass the limit.
    query = {"id": user["id"], "status": "active", "password_reset_window.requested_at": window.get("requested_at"), "password_reset_window.count": window.get("count")}
    updated = await db.distrogrid_users.update_one(query, {"$set": {
        "password_reset": {"token_hash": digest, "expires_at": (now + timedelta(minutes=30)).isoformat()},
        "password_reset_window": {"started_at": window["started_at"] if same_hour else now.isoformat(), "requested_at": now.isoformat(), "count": count + 1},
    }})
    if updated.modified_count:
        background_tasks.add_task(deliver_password_recovery, tenant, user, raw_token, f"dg-reset-{digest}")
    return result


@router.post("/auth/reset-password")
async def reset_password(payload: PasswordResetRequest, response: Response):
    digest = hashlib.sha256(payload.token.encode()).hexdigest()
    query = {"password_reset.token_hash": digest, "password_reset.expires_at": {"$gt": now_iso()}, "status": "active"}
    user = await db.distrogrid_users.find_one(query)
    tenant = await db.distrogrid_tenants.find_one({"id": (user or {}).get("tenant_id"), "status": {"$in": ["active", "sandbox"]}}) if user else None
    if not user or not tenant or not password_recovery_portal_matches(tenant, payload):
        raise HTTPException(400, "This reset link is invalid or expired. Request a new link.")
    # Hash off the event loop, then atomically consume the token and revoke every old session.
    hashed = await asyncio.to_thread(hash_password, payload.password)
    query.update({"id": user["id"], "tenant_id": tenant["id"], "password_reset.expires_at": {"$gt": now_iso()}})
    updated = await db.distrogrid_users.update_one(query, {"$set": {"password_hash": hashed, "updated_at": now_iso()}, "$inc": {"session_version": 1}, "$unset": {"password_reset": ""}})
    if not updated.modified_count:
        raise HTTPException(400, "This reset link is invalid or expired. Request a new link.")
    response.delete_cookie(ACCESS_COOKIE, path="/", secure=True, httponly=True, samesite="none")
    response.delete_cookie(REFRESH_COOKIE, path="/", secure=True, httponly=True, samesite="none")
    await audit(action="auth.password_reset_completed", actor=user["id"], tenant_id=tenant["id"])
    return {"message": "Password updated. Sign in with your new password."}


@router.post("/auth/logout")
async def logout(response: Response):
    response.delete_cookie(ACCESS_COOKIE, path="/")
    response.delete_cookie(REFRESH_COOKIE, path="/")
    return {"ok": True}


@router.get("/me")
async def me(user=Depends(current_user)):
    tenant = await db.distrogrid_tenants.find_one({"id": user["tenant_id"]})
    entitlements = tenant_entitlements(tenant)
    entitlements["usage"] = {"portal_releases_this_year": await portal_releases_used(user["tenant_id"])}
    return {
        "user": {**user, "permissions": normalized_permissions(user.get("role"), user.get("permissions"))},
        "tenant": json_safe(tenant),
        "entitlements": entitlements,
        "payment_required": tenant_payment_required(tenant),
        "billing_prices": plan_prices_view(tenant) if tenant else None,
        "plan_options": portal_plan_options() if tenant and tenant.get("portal_plan") in SELF_SERVE_PORTAL_PLANS and not tenant.get("billing_exempt") else None,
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
    if len(slug) < 2 or slug in {"admin", "api", "www", "distrogrid", "signin", "signup", "login", "pricing", "developers", "docs", "forgot-password", "reset-password"}:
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


@router.patch("/tenant/artist-signup")
async def update_artist_signup(payload: ArtistSignupSettings, request: Request, user=Depends(require_tenant_roles("owner", "admin"))):
    require_tenant_permission(user, "team:manage")
    tenant = await db.distrogrid_tenants.find_one({"id": user["tenant_id"]})
    if not tenant or not tenant.get("portal_plan"):
        raise HTTPException(409, "A portal plan is required")
    await db.distrogrid_tenants.update_one({"id": user["tenant_id"]}, {"$set": {"artist_signup_enabled": payload.enabled, "updated_at": now_iso()}})
    await audit(action="tenant.artist_signup.updated", actor=user["id"], tenant_id=user["tenant_id"], before={"enabled": tenant.get("artist_signup_enabled", True)}, after={"enabled": payload.enabled}, request_id=request.headers.get("x-request-id"))
    return {"artist_signup_enabled": payload.enabled}


@router.post("/public/artist-signup", status_code=201)
async def public_artist_signup(payload: PublicArtistSignup):
    slug = normalize_portal_slug(payload.portal_slug)
    tenant = await db.distrogrid_tenants.find_one({"portal_slug": slug, "status": {"$in": ["active", "sandbox"]}, "portal_plan": {"$ne": None}})
    if not tenant or not tenant.get("artist_signup_enabled", True):
        raise HTTPException(403, "Artist signup is not available for this portal")
    host = normalize_hostname(payload.hostname)
    if host and host not in {"distrogrid.therecordbase.com", "localhost", "127.0.0.1"} and not tenant_has_hostname(tenant, host):
        raise HTTPException(403, "This signup does not belong to this portal")
    email = str(payload.email).strip().lower()
    if await db.distrogrid_users.find_one({"email": email}):
        raise HTTPException(409, "An account already uses this email")
    member = {"id": str(uuid.uuid4()), "tenant_id": tenant["id"], "name": payload.name.strip(), "email": email,
              "password_hash": hash_password(payload.password), "role": "artist", "permissions": normalized_permissions("artist"),
              "status": "pending_approval", "created_at": now_iso(), "signup_source": "public"}
    try:
        await db.distrogrid_users.insert_one(member)
    except DuplicateKeyError as exc:
        raise HTTPException(409, "An account already uses this email") from exc
    await audit(action="artist.signup.requested", actor=member["id"], tenant_id=tenant["id"], target=member["id"], after={"email": email})
    return {"status": "pending_approval", "message": "Account created. Your label will review it before you can sign in."}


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


def portal_release_year() -> str:
    return datetime.now(timezone.utc).strftime("%Y")


def portal_release_limit(tenant: Optional[dict]) -> Optional[int]:
    """Yearly releases a portal tenant may send to TRB; None means no cap."""
    tenant = tenant or {}
    if tenant.get("release_limit") is not None:
        return int(tenant["release_limit"])
    plan_key = tenant.get("portal_plan")
    if not plan_key:
        return None
    return PORTAL_PLANS.get(plan_key, PORTAL_PLANS["starter"]).get("submissions")


async def portal_releases_used(tenant_id: str, year: Optional[str] = None) -> int:
    row = await db.distrogrid_portal_release_usage.find_one({"tenant_id": tenant_id, "year": year or portal_release_year()}, {"releases": 1})
    return int((row or {}).get("releases") or 0)


def portal_release_cap_message(limit: int) -> str:
    return (f"Your portal plan includes {limit:,} releases a year and this year's allowance is used. "
            "Upgrade your plan or contact The Record Base to raise the limit.")


async def ensure_portal_release_available(tenant: dict) -> None:
    """Fail early (without reserving) when the yearly allowance is already used."""
    limit = portal_release_limit(tenant)
    if limit is not None and await portal_releases_used(tenant["id"]) >= limit:
        raise HTTPException(429, portal_release_cap_message(limit))


async def reserve_portal_release(tenant: dict) -> Optional[dict]:
    """Atomically count one release against the tenant's yearly allowance.

    Returns the usage key so a failed approval can refund it.  The unique
    (tenant_id, year) index keeps concurrent approvals from creating a second
    counter, and the conditional increment keeps them from exceeding the cap.
    """
    key = {"tenant_id": tenant["id"], "year": portal_release_year()}
    limit = portal_release_limit(tenant)
    try:
        await db.distrogrid_portal_release_usage.update_one(key, {"$setOnInsert": {"releases": 0, "created_at": now_iso()}}, upsert=True)
    except DuplicateKeyError:
        pass
    condition = dict(key) if limit is None else {**key, "releases": {"$lt": limit}}
    result = await db.distrogrid_portal_release_usage.update_one(condition, {"$inc": {"releases": 1}, "$set": {"updated_at": now_iso()}})
    if not result.matched_count:
        raise HTTPException(429, portal_release_cap_message(limit))
    return key


async def refund_portal_release(key: Optional[dict]) -> None:
    if key:
        await db.distrogrid_portal_release_usage.update_one({**key, "releases": {"$gt": 0}}, {"$inc": {"releases": -1}})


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
    # Callers pass either the decision ("approve"/"reject") or the event name.
    event = {"approve": "approved", "reject": "rejected", "request_changes": "changes_requested"}.get(event, event)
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


@router.get("/tenant/emails/compose")
async def get_tenant_email_compose(user=Depends(require_tenant_roles("owner", "admin", "staff", "reviewer", "support", "finance"))):
    """Return only the recipient choices and sender readiness needed by the composer."""
    require_tenant_permission(user, "emails:send")
    tenant = await db.distrogrid_tenants.find_one({"id": user["tenant_id"]}, {"email_identity": 1}) or {}
    identity = tenant.get("email_identity") or {}
    verification = identity.get("verification") or {}
    members = await db.distrogrid_users.find(
        {"tenant_id": user["tenant_id"], "status": "active"},
        {"_id": 0, "id": 1, "name": 1, "email": 1},
    ).sort("name", 1).to_list(1000)
    return {"ready": bool(identity.get("api_key_ciphertext") and verification.get("status") == "verified" and verification.get("sending_enabled")),
            "from_email": identity.get("from_email"), "recipients": json_safe(members)}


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
        **{field: metadata[field] for field in TRB_METADATA_FIELDS if field in metadata},
        "distribution_mode": "music",
        "genre": metadata.get("genre") or release.get("genre") or None,
        "language": metadata.get("language") or release.get("language") or "English",
        "release_format": metadata.get("release_format") or release.get("release_format") or "Single",
        "release_version": metadata.get("release_version") or metadata.get("version") or release.get("release_version") or None,
        "license_type": metadata.get("license_type") or release.get("license_type") or "Copyright",
        "upc": metadata.get("upc") if "upc" in metadata else release.get("upc"),
        "territories_display": territory_text,
        "rights_certified": bool(metadata.get("rights_certified")),
        "rights_certified_at": release.get("rights_certified_at") or (now_iso() if metadata.get("rights_certified") else None),
        "primary_artists_full": metadata.get("primary_artists_full") or release.get("primary_artists_full") or [{"name": name, "isNewArtist": False} for name in primary_artists],
        "artist_name": primary_artists[0] if primary_artists else None,
        "contact_name": (actor or {}).get("name") or release.get("contact_name"),
        "user_email": (actor or {}).get("email") or release.get("user_email"),
        "owner_approval_required": False,
        "distrogrid_quality_control": True,
    }


async def list_tenant_releases(tenant_id: str, *, limit: int = 50, after: Optional[str] = None, owner_user_id: Optional[str] = None, queue_only: bool = False, environment: Optional[str] = None) -> list[dict]:
    query: dict[str, Any] = {"distrogrid_tenant_id": tenant_id}
    if environment:
        query["distrogrid_environment"] = environment
    if owner_user_id:
        query["distrogrid_submitter_id"] = owner_user_id
    if queue_only:
        query["distrogrid_label_status"] = "submitted"
    if after:
        query["id"] = {"$gt": after}
    rows = await db.releases.find(query).sort("id", 1).limit(min(limit, 100)).to_list(min(limit, 100))
    return [release_projection(row) for row in rows]


def normalize_uploader_release(release: dict) -> dict:
    try:
        return _release_normalizer(release) if _release_normalizer else {}
    except ValidationError as exc:
        raise HTTPException(422, json.loads(exc.json(include_url=False))) from exc


async def create_canonical_release(tenant_id: str, actor_id: str, payload: ReleaseCreate, environment: str = "live", *, release_id: Optional[str] = None, api_fingerprint: Optional[str] = None) -> dict:
    timestamp = now_iso()
    actor = await db.distrogrid_users.find_one({"id": actor_id})
    if not actor:
        key = await db.distrogrid_api_keys.find_one({"id": actor_id, "tenant_id": tenant_id})
        if key:
            actor = await db.distrogrid_users.find_one({"id": key.get("created_by"), "tenant_id": tenant_id})
    payload_data = payload.model_dump()
    payload_data["tracks"] = trusted_tracks(payload_data["tracks"])
    if not payload_data.get("label_name"):
        tenant = await db.distrogrid_tenants.find_one({"id": tenant_id})
        payload_data["label_name"] = ((tenant or {}).get("branding") or {}).get("brand_name") or (tenant or {}).get("company_name") or ""
    if _release_normalizer:
        payload_data.update(normalize_uploader_release(payload_data))
    release_id = release_id or str(uuid.uuid4())
    release = {
        "id": release_id, "_id": release_id, **payload_data,
        **distrogrid_canonical_fields(payload_data, actor=actor),
        "user_id": actor_id, "status": "draft", "moderation_status": "NOT_STARTED",
        "distrogrid_tenant_id": tenant_id, "distrogrid_environment": environment,
        "toolost_sandbox_test": environment == "test", "sandbox_test_release": environment == "test",
        "distrogrid_label_status": "draft", "distrogrid_submitter_id": actor_id,
        "distrogrid_last_editor": actor_id, "created_at": timestamp, "updated_at": timestamp,
        "metadata_history": [], "delivery_status": "not_submitted", "distrogrid_api_fingerprint": api_fingerprint,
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
    await require_portal_feature(user, "catalog_migration")
    source_user, releases = await existing_trb_catalog_for_portal_user(user)
    eligible = [release for release in releases if not release.get("distrogrid_tenant_id") or release.get("distrogrid_tenant_id") == user["tenant_id"]]
    return {
        "matched_account": bool(source_user),
        "available_count": len(eligible),
        "already_linked_count": sum(1 for release in eligible if release.get("distrogrid_tenant_id") == user["tenant_id"]),
        "unavailable_count": len(releases) - len(eligible),
        "releases": [{**{key: value for key, value in release.items() if key != "distrogrid_tenant_id"}, "linked": release.get("distrogrid_tenant_id") == user["tenant_id"]} for release in eligible[:100]],
    }


@router.post("/catalog-transfer/import")
async def import_existing_trb_catalog(payload: ExistingTrbCatalogTransferRequest, request: Request, user=Depends(current_user)):
    """Link selected, user-owned canonical records to this portal without copying them."""
    require_role(user, ARTIST_ROLES, "Only an artist can link their existing TRB catalog")
    require_tenant_permission(user, "releases:create")
    await require_portal_feature(user, "catalog_migration")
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


async def scoped_api_release(release_id: str, principal: dict) -> dict:
    release = await db.releases.find_one({"id": release_id, "distrogrid_tenant_id": principal["tenant"]["id"],
                                          "distrogrid_environment": principal["environment"]})
    if not release:
        raise HTTPException(404, "Release not found in this API environment")
    return release


def release_assets_complete(release: dict) -> bool:
    tracks = release.get("tracks") or []
    return bool(
        release.get("artwork_path")
        and tracks
        and all(isinstance(track, dict) and track.get("audio_path") for track in tracks)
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
        writers = track.get("writers") or [{"name": credit.get("name"), "roles": [credit.get("role")]} for credit in (track.get("credits") or []) if isinstance(credit, dict)]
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
    if "tracks" in changes:
        changes["tracks"] = trusted_tracks(changes["tracks"], release.get("tracks"))
    if not release_is_editable(release):
        revision = {"id": str(uuid.uuid4()), "release_id": release_id, "tenant_id": user["tenant_id"], "changes": changes, "reason": payload.reason, "status": "pending", "created_by": user["id"], "created_at": now_iso()}
        await db.distrogrid_release_revisions.insert_one(revision)
        await audit(action="release.revision.requested", actor=user["id"], tenant_id=user["tenant_id"], target=release_id, after=changes, reason=payload.reason, request_id=request.headers.get("x-request-id"))
        return {"revision": json_safe(revision), "release": release_projection(release)}
    before = {key: release.get(key) for key in changes}
    if "metadata" in changes:
        changes["metadata"] = {**(release.get("metadata") or {}), **changes["metadata"]}
    merged_release = {**release, **changes}
    if _release_normalizer:
        changes.update(normalize_uploader_release(merged_release))
    update: dict[str, Any] = {
        **changes,
        **distrogrid_canonical_fields({**merged_release, **changes}, actor=user),
        "updated_at": now_iso(), "distrogrid_last_editor": user["id"],
    }
    if MATERIAL_FIELDS.intersection(changes) and release.get("distrogrid_label_status") in {"submitted", "approved", "changes_requested"}:
        update.update({"distrogrid_label_status": "draft", "status": "draft", "moderation_status": "NOT_STARTED", "edit_pending_review": True})
    result = await db.releases.update_one({"id": release_id, "distrogrid_tenant_id": user["tenant_id"],
                                           "status": "draft", "distrogrid_label_status": release["distrogrid_label_status"],
                                           "delivery_status": {"$in": [None, "not_submitted"]}, "toolost_source_mutation_lock_id": {"$in": [None, ""]}},
                                          {"$set": update, "$push": {"metadata_history": {"actor": user["id"], "changes": list(changes), "at": update["updated_at"]}}})
    if not result.matched_count:
        raise HTTPException(409, "Release changed during the update")
    await audit(action="release.metadata.updated", actor=user["id"], tenant_id=user["tenant_id"], target=release_id, before=before, after=changes, request_id=request.headers.get("x-request-id"))
    return release_projection({**release, **update})


@router.post("/releases/{release_id}/artwork")
async def upload_release_artwork(release_id: str, request: Request, file: UploadFile = File(...), user=Depends(current_user)):
    require_role(user, RELEASE_WRITE_ROLES, "Release editing permission required")
    require_tenant_permission(user, "releases:create")
    release = await scoped_release(release_id, user["tenant_id"], user)
    if not release_is_editable(release):
        raise HTTPException(409, "Assets can only be replaced while the release is an editable draft")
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
    if not release_is_editable(release):
        raise HTTPException(409, "Assets can only be replaced while the release is an editable draft")
    tracks = release.get("tracks") or []
    if track_number < 1 or track_number > len(tracks):
        raise HTTPException(404, "Track not found")
    if not _asset_uploader:
        raise HTTPException(503, "DistroGrid asset uploads are not configured")
    result = await _asset_uploader("audio", release, user, file=file, track_number=track_number)
    await audit(action="release.audio.uploaded", actor=user["id"], tenant_id=user["tenant_id"], target=release_id, after={"track_number": track_number, "filename": file.filename}, request_id=request.headers.get("x-request-id"))
    return result


async def uploader_support(operation: str, request: Request, user: dict, **kwargs):
    if not _uploader_support:
        raise HTTPException(503, "TRB uploader support is not configured")
    return await _uploader_support(operation, request, user, **kwargs)


@router.get("/uploader/delivery-stores")
async def uploader_delivery_stores(request: Request, user=Depends(current_user)):
    return await uploader_support("delivery-stores", request, user)


@router.get("/uploader/spotify-search")
async def uploader_spotify_search(request: Request, kind: Literal["artists", "albums"] = "artists", q: str = Query(min_length=2, max_length=200), user=Depends(current_user)):
    return await uploader_support("spotify-search", request, user, kind=kind, q=q)


@router.get("/uploader/track-status/{task_id}")
async def uploader_track_status(task_id: str, request: Request, user=Depends(current_user)):
    task = await db.track_processing_tasks.find_one({"task_id": task_id})
    if not task:
        raise HTTPException(404, "Track processing task not found")
    await scoped_release(task["release_id"], user["tenant_id"], user)
    return json_safe({key: task.get(key) for key in ("task_id", "release_id", "track_number", "status", "error", "updated_at")})


def register_shared_asset_routes(path: str, kind: str, *, delete=False, download=True):
    async def portal_upload(release_id: str, request: Request, background_tasks: BackgroundTasks, file: UploadFile = File(...), track_number: int = 0, aspect: str = "", email: Optional[str] = Form(None), user=Depends(current_user)):
        require_tenant_permission(user, "releases:create")
        release = await scoped_release(release_id, user["tenant_id"], user)
        if not release_is_editable(release):
            raise HTTPException(409, "Assets can only be changed on an editable draft")
        return await uploader_support("asset", request, user, release=release, kind=kind, file=file, track_number=track_number, aspect=aspect, email=email, background_tasks=background_tasks)
    async def api_upload(release_id: str, request: Request, background_tasks: BackgroundTasks, file: UploadFile = File(...), track_number: int = 0, aspect: str = "", email: Optional[str] = Form(None), principal=Depends(require_scope("assets:write"))):
        release = await scoped_api_release(release_id, principal)
        if not release_is_editable(release):
            raise HTTPException(409, "Assets can only be changed on an editable draft")
        user = {"id": principal["key"]["id"], "tenant_id": principal["tenant"]["id"]}
        return await uploader_support("asset", request, user, release=release, kind=kind, file=file, track_number=track_number, aspect=aspect, email=email, background_tasks=background_tasks)
    async def portal_read(release_id: str, request: Request, track_number: int = 0, aspect: str = "", user=Depends(current_user)):
        require_tenant_permission(user, "releases:view")
        release = await scoped_release(release_id, user["tenant_id"], user)
        return await uploader_support("download", request, user, release=release, kind=kind, track_number=track_number, aspect=aspect)
    async def api_read(release_id: str, request: Request, track_number: int = 0, aspect: str = "", principal=Depends(require_scope("releases:read"))):
        release = await scoped_api_release(release_id, principal)
        user = {"id": principal["key"]["id"], "tenant_id": principal["tenant"]["id"]}
        return await uploader_support("download", request, user, release=release, kind=kind, track_number=track_number, aspect=aspect)
    async def portal_delete(release_id: str, request: Request, track_number: int = 0, user=Depends(current_user)):
        require_tenant_permission(user, "releases:create")
        release = await scoped_release(release_id, user["tenant_id"], user)
        if not release_is_editable(release):
            raise HTTPException(409, "Assets can only be changed on an editable draft")
        return await uploader_support("delete", request, user, release=release, kind=kind, track_number=track_number)
    async def api_delete(release_id: str, request: Request, track_number: int = 0, principal=Depends(require_scope("assets:write"))):
        release = await scoped_api_release(release_id, principal)
        if not release_is_editable(release):
            raise HTTPException(409, "Assets can only be changed on an editable draft")
        return await uploader_support("delete", request, {"id": principal["key"]["id"], "tenant_id": principal["tenant"]["id"]}, release=release, kind=kind, track_number=track_number)
    if kind not in {"artwork", "audio"}:
        router.add_api_route(path, portal_upload, methods=["POST"], name=f"portal_upload_{kind}")
        public_api.add_api_route(path, api_upload, methods=["POST"], name=f"api_upload_{kind}")
    if download:
        router.add_api_route(path, portal_read, methods=["GET"], name=f"portal_read_{kind}")
        public_api.add_api_route(path, api_read, methods=["GET"], name=f"api_read_{kind}")
    if delete:
        router.add_api_route(path, portal_delete, methods=["DELETE"], name=f"portal_delete_{kind}")
        public_api.add_api_route(path, api_delete, methods=["DELETE"], name=f"api_delete_{kind}")


@router.post("/releases/{release_id}/addons-checkout")
async def uploader_addons_checkout(release_id: str, request: Request, user=Depends(current_user)):
    require_tenant_permission(user, "releases:create")
    release = await scoped_release(release_id, user["tenant_id"], user)
    if release.get("distrogrid_environment") != "live" or release.get("distrogrid_label_status") not in {"draft", "changes_requested", "submitted"}:
        raise HTTPException(409, "Add-ons are only available for live draft or label-review releases")
    return await uploader_support("addons-checkout", request, user, release=release)


@router.post("/releases/{release_id}/submit-to-label")
async def submit_to_label(release_id: str, background_tasks: BackgroundTasks, user=Depends(current_user)):
    require_role(user, RELEASE_WRITE_ROLES, "Release submission permission required")
    require_tenant_permission(user, "releases:create")
    release = await scoped_release(release_id, user["tenant_id"], user)
    if not release_is_editable(release):
        raise HTTPException(409, "Only an editable draft can be submitted to the label")
    if release.get("distrogrid_label_status") == "rejected":
        raise HTTPException(409, "This release was rejected and cannot be resubmitted")
    validation_error = release_is_ready_for_label_review(release)
    if validation_error:
        raise HTTPException(422, validation_error)
    if _submission_validator:
        _submission_validator(release)
    tenant = await db.distrogrid_tenants.find_one({"id": user["tenant_id"]})
    if tenant:
        await ensure_portal_release_available(tenant)
    timestamp = now_iso()
    result = await db.releases.update_one({"id": release_id, "distrogrid_tenant_id": user["tenant_id"],
                                           "status": "draft", "distrogrid_label_status": release["distrogrid_label_status"], "toolost_source_mutation_lock_id": {"$in": [None, ""]}},
                                          {"$set": {"distrogrid_label_status": "submitted", "status": "label_review", "updated_at": timestamp}})
    if not result.matched_count:
        raise HTTPException(409, "Release changed before submission")
    await audit(action="release.submitted_to_label", actor=user["id"], tenant_id=user["tenant_id"], target=release_id)
    background_tasks.add_task(notify_release_lifecycle, user["tenant_id"], release_id, "submitted", timestamp)
    return {"status": "label_review", "submitted_at": timestamp, "notification": "queued", "message": "Release submitted to your label for approval."}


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


# TRB keeps this share of royalties earned on DistroGrid releases; the rest is
# credited to the artist who submitted the release.  Labels pay TRB through
# their subscription, so this is the only royalty deduction.
DISTROGRID_ROYALTY_FEE_PERCENT = Decimal("7.5")


def _to_cents(amount: Any) -> int:
    return int((Decimal(str(amount or 0)) * 100).quantize(Decimal("1"), rounding=ROUND_HALF_UP))


def split_royalty_cents(gross_cents: int) -> tuple[int, int]:
    """Return (artist_net_cents, trb_fee_cents) for a gross royalty amount."""
    fee = int((Decimal(gross_cents) * DISTROGRID_ROYALTY_FEE_PERCENT / 100).quantize(Decimal("1"), rounding=ROUND_HALF_UP))
    return gross_cents - fee, fee


async def refresh_royalty_statement(tenant_id: str, period: str) -> None:
    """Rebuild one tenant statement from its ledger so re-imports stay exact."""
    rows = await db.distrogrid_royalty_ledger.find({"tenant_id": tenant_id, "period": period, "kind": "royalty"}).to_list(None)
    totals = {
        "gross_cents": sum(int(row.get("gross_cents") or 0) for row in rows),
        "fee_cents": sum(int(row.get("fee_cents") or 0) for row in rows),
        "net_cents": sum(int(row.get("amount_cents") or 0) for row in rows),
        "streams": sum(int(row.get("stream_count") or 0) for row in rows),
        "releases": len({row.get("release_id") for row in rows if row.get("release_id")}),
        "artists": len({row.get("beneficiary_user_id") for row in rows if row.get("beneficiary_user_id")}),
    }
    await db.distrogrid_statements.update_one(
        {"tenant_id": tenant_id, "period": period, "environment": "live"},
        {"$set": {**totals, "status": "ready", "currency": "usd", "fee_percent": float(DISTROGRID_ROYALTY_FEE_PERCENT), "updated_at": now_iso()},
         "$setOnInsert": {"id": str(uuid.uuid4()), "created_at": now_iso()}},
        upsert=True,
    )


async def credit_release_royalty(release: dict, *, gross_amount: Any, period: str, source: str, import_key: Optional[str] = None,
                                 stream_count: int = 0, platform: Optional[str] = None, isrc: Optional[str] = None,
                                 upc: Optional[str] = None, description: Optional[str] = None) -> Optional[dict]:
    """Credit a royalty on a DistroGrid release to the artist who submitted it.

    Returns None for non-DistroGrid or test releases so TRB's own import keeps
    handling them.  A stable ``import_key`` makes a re-uploaded report replace
    its earlier credit instead of paying twice.
    """
    tenant_id = release.get("distrogrid_tenant_id")
    if not tenant_id or release.get("distrogrid_environment") == "test":
        return None
    if not release.get("distrogrid_submitter_id"):
        release = await db.releases.find_one({"id": release.get("id")}, {"_id": 0}) or release
    beneficiary = release.get("distrogrid_submitter_id") or release.get("user_id")
    gross_cents = _to_cents(gross_amount)
    net_cents, fee_cents = split_royalty_cents(gross_cents)
    period = str(period or "Royalty import").strip()[:80]
    timestamp = now_iso()
    row = {
        "tenant_id": tenant_id, "beneficiary_user_id": beneficiary, "release_id": release.get("id"),
        "release_title": release.get("title"), "period": period, "source": source, "platform": platform,
        "isrc": isrc or None, "upc": upc or None, "stream_count": int(stream_count or 0), "kind": "royalty",
        "gross_cents": gross_cents, "fee_cents": fee_cents, "amount_cents": net_cents,
        "fee_percent": float(DISTROGRID_ROYALTY_FEE_PERCENT), "currency": "usd", "status": "cleared",
        "environment": "live", "description": description, "updated_at": timestamp,
    }
    if import_key:
        await db.distrogrid_royalty_ledger.update_one(
            {"tenant_id": tenant_id, "import_key": import_key},
            {"$set": row, "$setOnInsert": {"id": str(uuid.uuid4()), "created_at": timestamp}}, upsert=True,
        )
    else:
        await db.distrogrid_royalty_ledger.insert_one({**row, "id": str(uuid.uuid4()), "import_key": None, "created_at": timestamp})
    await refresh_royalty_statement(tenant_id, period)
    return {"tenant_id": tenant_id, "beneficiary_user_id": beneficiary, "gross_cents": gross_cents, "fee_cents": fee_cents, "amount_cents": net_cents}


def index_portal_catalog_by_upc(releases: list[dict], normalize_upc: Callable[[Any], str]) -> dict[str, list[dict]]:
    """Live DistroGrid releases from an already-loaded list, keyed by normalized UPC."""
    result: dict[str, list[dict]] = {}
    for row in releases:
        if not row.get("distrogrid_tenant_id") or row.get("distrogrid_environment") == "test":
            continue
        for raw in (row.get("upc"), row.get("toolost_provider_upc")):
            key = normalize_upc(raw)
            if key and row not in result.get(key, []):
                result.setdefault(key, []).append(row)
    return result


async def _bank_entries_for_user(tenant_id: str, user_id: str) -> list[dict]:
    rows = await db.distrogrid_royalty_ledger.find({"tenant_id": tenant_id, "beneficiary_user_id": user_id}).sort("created_at", -1).to_list(None)
    return [json_safe(row) for row in rows]


def _bank_summary(entries: list[dict]) -> dict:
    cleared = sum(int(item.get("amount_cents") or 0) for item in entries if item.get("status") == "cleared")
    pending = sum(int(item.get("amount_cents") or 0) for item in entries if item.get("status") in {"pending", "processing"})
    paid = sum(int(item.get("amount_cents") or 0) for item in entries if item.get("status") == "paid")
    return {"currency": "usd", "available_cents": max(0, cleared), "pending_cents": max(0, pending), "paid_cents": max(0, paid), "entries": entries}


async def reserved_payout_cents(tenant_id: str, user_id: str) -> int:
    # Paid requests remain reserved until the underlying ledger is reconciled.
    # This favors preventing a second payout over temporarily understating availability.
    requests = await db.distrogrid_payout_requests.find({
        "tenant_id": tenant_id, "beneficiary_user_id": user_id,
        "status": {"$nin": ["rejected", "cancelled", "failed"]},
    }, {"amount_cents": 1}).to_list(None)
    return sum(max(0, int(item.get("amount_cents") or 0)) for item in requests)


async def available_payout_cents(tenant_id: str, user_id: str) -> int:
    summary = _bank_summary(await _bank_entries_for_user(tenant_id, user_id))
    return max(0, summary["available_cents"] - await reserved_payout_cents(tenant_id, user_id))


@router.get("/bank/summary")
async def bank_summary(user=Depends(current_user)):
    require_tenant_permission(user, "royalties:view")
    summary = _bank_summary(await _bank_entries_for_user(user["tenant_id"], user["id"]))
    summary["reserved_cents"] = await reserved_payout_cents(user["tenant_id"], user["id"])
    summary["available_cents"] = max(0, summary["available_cents"] - summary["reserved_cents"])
    payouts = await db.distrogrid_payout_requests.find({"tenant_id": user["tenant_id"], "beneficiary_user_id": user["id"]}).sort("created_at", -1).to_list(50)
    summary["payout_requests"] = [json_safe(row) for row in payouts]
    summary["fee_percent"] = float(DISTROGRID_ROYALTY_FEE_PERCENT)
    return summary


@router.get("/statements")
async def tenant_statements(user=Depends(current_user)):
    """Royalty statements: artists see their own lines, finance sees the label."""
    require_tenant_permission(user, "royalties:view")
    query: dict[str, Any] = {"tenant_id": user["tenant_id"], "kind": "royalty"}
    if user.get("role") in ARTIST_ROLES:
        query["beneficiary_user_id"] = user["id"]
    rows = await db.distrogrid_royalty_ledger.find(query).sort("created_at", -1).to_list(5000)
    periods: dict[str, dict] = {}
    for row in rows:
        bucket = periods.setdefault(row.get("period") or "Royalty import", {"period": row.get("period") or "Royalty import", "gross_cents": 0, "fee_cents": 0, "net_cents": 0, "streams": 0, "lines": []})
        bucket["gross_cents"] += int(row.get("gross_cents") or 0)
        bucket["fee_cents"] += int(row.get("fee_cents") or 0)
        bucket["net_cents"] += int(row.get("amount_cents") or 0)
        bucket["streams"] += int(row.get("stream_count") or 0)
        if len(bucket["lines"]) < 500:
            bucket["lines"].append({key: row.get(key) for key in ("release_id", "release_title", "platform", "isrc", "upc", "stream_count", "gross_cents", "fee_cents", "amount_cents", "beneficiary_user_id", "created_at")})
    return {"fee_percent": float(DISTROGRID_ROYALTY_FEE_PERCENT), "currency": "usd", "data": list(periods.values())}


@router.get("/statements/{period}.csv")
async def tenant_statement_csv(period: str, user=Depends(current_user)):
    require_tenant_permission(user, "royalties:view")
    query: dict[str, Any] = {"tenant_id": user["tenant_id"], "kind": "royalty", "period": period}
    if user.get("role") in ARTIST_ROLES:
        query["beneficiary_user_id"] = user["id"]
    rows = await db.distrogrid_royalty_ledger.find(query).sort("created_at", 1).to_list(None)
    members = {member["id"]: member.get("name") for member in await db.distrogrid_users.find({"tenant_id": user["tenant_id"]}, {"id": 1, "name": 1}).to_list(5000)}
    output = io.StringIO(); writer = csv.writer(output)
    writer.writerow(["period", "artist", "release", "upc", "isrc", "platform", "streams", "gross_usd", "trb_fee_usd", "net_usd"])
    for row in rows:
        writer.writerow(csv_safe_row([row.get("period"), members.get(row.get("beneficiary_user_id"), ""), row.get("release_title") or "", row.get("upc") or "", row.get("isrc") or "", row.get("platform") or "",
                         int(row.get("stream_count") or 0), f"{int(row.get('gross_cents') or 0)/100:.2f}", f"{int(row.get('fee_cents') or 0)/100:.2f}", f"{int(row.get('amount_cents') or 0)/100:.2f}"]))
    safe = re.sub(r"[^A-Za-z0-9_-]+", "-", period).strip("-") or "statement"
    return Response(output.getvalue(), media_type="text/csv", headers={"Content-Disposition": f'attachment; filename="statement-{safe}.csv"'})


@router.get("/bank/owner-summary")
async def owner_bank_summary(user=Depends(require_tenant_roles("owner", "admin", "finance"))):
    require_tenant_permission(user, "royalties:view")
    rows = await db.distrogrid_royalty_ledger.find({"tenant_id": user["tenant_id"]}).sort("created_at", -1).to_list(None)
    grouped: dict[str, list[dict]] = {}
    for row in rows:
        grouped.setdefault(str(row.get("beneficiary_user_id") or "unknown"), []).append(json_safe(row))
    members = {member["id"]: member for member in await db.distrogrid_users.find({"tenant_id": user["tenant_id"]}, {"password_hash": 0}).to_list(1000)}
    beneficiaries = []
    for user_id, entries in grouped.items():
        summary = _bank_summary(entries)
        summary["reserved_cents"] = await reserved_payout_cents(user["tenant_id"], user_id)
        summary["available_cents"] = max(0, summary["available_cents"] - summary["reserved_cents"])
        beneficiaries.append({"user_id": user_id, "name": (members.get(user_id) or {}).get("name", "Unknown user"), **summary})
    totals = _bank_summary([json_safe(row) for row in rows])
    totals["reserved_cents"] = sum(item["reserved_cents"] for item in beneficiaries)
    totals["available_cents"] = sum(item["available_cents"] for item in beneficiaries)
    return {"currency": "usd", "beneficiaries": beneficiaries, "totals": totals}


@router.post("/bank/payout-requests", status_code=201)
async def create_bank_payout_request(payload: PayoutRequest, request: Request, user=Depends(current_user)):
    require_tenant_permission(user, "royalties:view")
    lock_id = f"{user['tenant_id']}:{user['id']}"
    lock_token = uuid.uuid4().hex
    now = datetime.now(timezone.utc)
    try:
        claimed = await db.distrogrid_payout_locks.find_one_and_update(
            {"_id": lock_id, "$or": [{"locked_until": {"$lt": now}}, {"lock_token": {"$exists": False}}]},
            {"$set": {"lock_token": lock_token, "locked_until": now + timedelta(minutes=2)}},
            upsert=True, return_document=ReturnDocument.AFTER,
        )
    except DuplicateKeyError as exc:
        raise HTTPException(409, "Another payout request is being processed; retry shortly") from exc
    if not claimed or claimed.get("lock_token") != lock_token:
        raise HTTPException(409, "Another payout request is being processed; retry shortly")
    try:
        if payload.amount_cents > await available_payout_cents(user["tenant_id"], user["id"]):
            raise HTTPException(422, "Payout request exceeds available cleared earnings")
        payout = {"id": str(uuid.uuid4()), "tenant_id": user["tenant_id"], "beneficiary_user_id": user["id"], "beneficiary_name": user.get("name"), "beneficiary_email": user.get("email"), "amount_cents": payload.amount_cents, "payout_method": (payload.payout_method or "").strip() or None, "currency": "usd", "status": "requested", "created_at": now_iso()}
        await db.distrogrid_payout_requests.insert_one(payout)
        await audit(action="bank.payout_requested", actor=user["id"], tenant_id=user["tenant_id"], target=payout["id"], after={"amount_cents": payload.amount_cents}, request_id=request.headers.get("x-request-id"))
        return {"payout": json_safe(payout)}
    finally:
        await db.distrogrid_payout_locks.update_one({"_id": lock_id, "lock_token": lock_token}, {"$unset": {"lock_token": "", "locked_until": ""}})


@router.post("/releases/{release_id}/label-decision")
async def label_decision(release_id: str, payload: DecisionRequest, background_tasks: BackgroundTasks, user=Depends(require_tenant_roles("owner", "admin", "staff", "reviewer"))):
    require_tenant_permission(user, "releases:approve")
    if payload.decision in {"request_changes", "reject"} and not (payload.reason or "").strip():
        raise HTTPException(422, "A reason is required for this decision")
    release = await scoped_release(release_id, user["tenant_id"])
    if release.get("distrogrid_label_status") != "submitted":
        raise HTTPException(409, "Release is not awaiting a label decision")
    timestamp = now_iso()
    reservation = None
    if payload.decision == "request_changes":
        update = {"distrogrid_label_status": "changes_requested", "status": "draft", "distrogrid_label_reason": payload.reason, "updated_at": timestamp}
    elif payload.decision == "reject":
        update = {"distrogrid_label_status": "rejected", "status": "rejected", "distrogrid_label_reason": payload.reason, "distrogrid_label_rejected_at": timestamp, "distrogrid_label_rejected_by": user["id"], "updated_at": timestamp}
    else:
        if _submission_validator:
            _submission_validator(release)
        if release.get("distrogrid_environment", "live") != "test":
            tenant = await db.distrogrid_tenants.find_one({"id": user["tenant_id"]})
            if tenant:
                reservation = await reserve_portal_release(tenant)
        update = {
            **distrogrid_canonical_fields(release),
            "distrogrid_label_status": "approved", "distrogrid_label_approved_at": timestamp,
            "distrogrid_label_approved_by": user["id"], "distrogrid_quality_queue_at": timestamp,
            "status": "pending", "moderation_status": "PENDING", "updated_at": timestamp,
        }
    result = await db.releases.update_one({"id": release_id, "distrogrid_tenant_id": user["tenant_id"],
                                           "status": "label_review", "distrogrid_label_status": "submitted"},
                                          {"$set": update, "$push": {"distrogrid_label_decisions": {"decision": payload.decision, "reason": payload.reason, "actor": user["id"], "at": timestamp}}})
    if not result.matched_count:
        await refund_portal_release(reservation)
        raise HTTPException(409, "Release has already been reviewed")
    await audit(action=f"release.label_{payload.decision}", actor=user["id"], tenant_id=user["tenant_id"], target=release_id, reason=payload.reason)
    lifecycle_event = {"approve": "approved", "reject": "rejected", "request_changes": "changes_requested"}[payload.decision]
    background_tasks.add_task(notify_release_lifecycle, user["tenant_id"], release_id, lifecycle_event, timestamp, reason=payload.reason)
    if payload.decision == "approve":
        background_tasks.add_task(ensure_release_presave, user["tenant_id"], release_id)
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
    if tenant.get("api_plan") not in API_PLANS:
        raise HTTPException(403, "DistroGrid API access is not active")
    if key.get("environment") == "live" and tenant.get("status") != "active":
        raise HTTPException(403, "Live API access is not active")
    if key.get("environment") == "live" and tenant_payment_required(tenant):
        raise HTTPException(402, "Payment is required before live API requests. Complete billing in your portal; test keys keep working.")
    plan = API_PLANS[tenant["api_plan"]]
    month = datetime.now(timezone.utc).strftime("%Y-%m")
    usage = await db.distrogrid_api_usage.find_one_and_update(
        {"tenant_id": tenant["id"], "month": month}, {"$inc": {"requests": 1}, "$setOnInsert": {"tenant_id": tenant["id"], "month": month, "created_at": now_iso()}},
        upsert=True, return_document=ReturnDocument.AFTER,
    )
    used = int((usage or {}).get("requests", 1))
    limit = plan.get("requests")
    minute = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M")
    rate_window = await db.distrogrid_api_rate_windows.find_one_and_update(
        {"key_id": key["id"], "minute": minute},
        {"$inc": {"requests": 1}, "$setOnInsert": {"key_id": key["id"], "minute": minute, "expires_at": datetime.now(timezone.utc) + timedelta(minutes=2)}},
        upsert=True, return_document=ReturnDocument.AFTER,
    )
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


def require_scope(scope: str, *, feature: Optional[str] = None):
    async def dependency(principal=Depends(api_principal)):
        if scope not in principal["scopes"]:
            raise HTTPException(403, f"Missing scope: {scope}")
        if feature:
            require_plan_feature(principal["tenant"], "api", feature)
        return principal
    dependency.distrogrid_feature = feature
    dependency.distrogrid_scope = scope
    return dependency


@public_api.get("/releases")
async def api_releases(limit: int = Query(50, ge=1, le=100), after: Optional[str] = None, principal=Depends(require_scope("releases:read"))):
    rows = await list_tenant_releases(principal["tenant"]["id"], limit=limit, after=after, environment=principal["environment"])
    return {"data": rows, "next_cursor": rows[-1]["id"] if len(rows) == limit else None}


async def claim_operation_lock(lock_id: str) -> str:
    token = secrets.token_hex(16)
    try:
        lock = await db.distrogrid_operation_locks.find_one_and_update(
            {"_id": lock_id, "$or": [{"expires_at": {"$lte": now_iso()}}, {"token": {"$exists": False}}]},
            {"$set": {"token": token, "expires_at": (datetime.now(timezone.utc) + timedelta(minutes=5)).isoformat()}},
            upsert=True, return_document=ReturnDocument.AFTER,
        )
    except DuplicateKeyError:
        raise HTTPException(409, "An operation is already processing; retry with the same Idempotency-Key", headers={"Retry-After": "2"})
    if not lock or lock.get("token") != token:
        raise HTTPException(409, "An operation is already processing", headers={"Retry-After": "2"})
    return token


async def release_operation_lock(lock_id: str, token: str) -> None:
    await db.distrogrid_operation_locks.delete_one({"_id": lock_id, "token": token})


@public_api.post("/releases", status_code=201)
async def api_create_release(payload: ReleaseCreate, request: Request, principal=Depends(require_scope("releases:write")), idempotency_key: Optional[str] = Header(default=None, alias="Idempotency-Key")):
    lock_id = f"api:{principal['tenant']['id']}:{principal['environment']}"
    token = await claim_operation_lock(lock_id)
    try:
        return await _api_create_release(payload, request, principal, idempotency_key)
    finally:
        await release_operation_lock(lock_id, token)


async def _api_create_release(payload, request, principal, idempotency_key):
    if not idempotency_key:
        raise HTTPException(400, "Idempotency-Key is required")
    tenant_id = principal["tenant"]["id"]
    fingerprint = hashlib.sha256(json.dumps(payload.model_dump(), sort_keys=True, default=str).encode()).hexdigest()
    existing = await db.distrogrid_idempotency.find_one({"tenant_id": tenant_id, "key": idempotency_key, "operation": f"{principal['environment']}:release.create"})
    if existing:
        if existing.get("fingerprint") and existing["fingerprint"] != fingerprint:
            raise HTTPException(409, "Idempotency-Key was already used for a different payload")
        return existing["response"]
    stable_id = str(uuid.uuid5(uuid.NAMESPACE_URL, json.dumps(["distrogrid", tenant_id, principal["environment"], "release.create", idempotency_key])))
    recovered = await db.releases.find_one({"id": stable_id, "distrogrid_tenant_id": tenant_id, "distrogrid_environment": principal["environment"]})
    if recovered:
        if recovered.get("distrogrid_api_fingerprint") != fingerprint:
            raise HTTPException(409, "Idempotency-Key was already used for a different payload")
        result = release_projection(recovered)
    else:
        result = await create_canonical_release(tenant_id, principal["key"]["id"], payload, principal["environment"], release_id=stable_id, api_fingerprint=fingerprint)
    await db.distrogrid_idempotency.insert_one({"tenant_id": tenant_id, "key": idempotency_key, "operation": f"{principal['environment']}:release.create", "fingerprint": fingerprint, "response": result, "created_at": now_iso()})
    return result


@public_api.get("/releases/{release_id}")
async def api_get_release(release_id: str, principal=Depends(require_scope("releases:read"))):
    return release_projection(await scoped_api_release(release_id, principal))



@public_api.patch("/releases/{release_id}")
async def api_update_release(release_id: str, payload: ReleaseUpdate, request: Request, principal=Depends(require_scope("releases:write"))):
    release = await scoped_api_release(release_id, principal)
    if release.get("status") != "draft":
        raise HTTPException(409, "Only draft releases can be changed through the API")
    changes = {key: value for key, value in payload.model_dump(exclude={"reason"}).items() if value is not None}
    if not changes:
        return release_projection(release)
    if "tracks" in changes:
        changes["tracks"] = trusted_tracks(changes["tracks"], release.get("tracks"))
    if "metadata" in changes:
        changes["metadata"] = {**(release.get("metadata") or {}), **changes["metadata"]}
    if _release_normalizer:
        changes.update(normalize_uploader_release({**release, **changes}))
    actor = {"id": principal["key"]["id"], "tenant_id": principal["tenant"]["id"]}
    updated_at = now_iso()
    update = {**changes, **distrogrid_canonical_fields({**release, **changes}, actor=actor),
              "distrogrid_last_editor": actor["id"], "updated_at": updated_at}
    result = await db.releases.update_one({"id": release_id, "distrogrid_tenant_id": actor["tenant_id"],
                                           "distrogrid_environment": principal["environment"], "status": "draft", "toolost_source_mutation_lock_id": {"$in": [None, ""]}},
                                          {"$set": update, "$push": {"metadata_history": {"actor": actor["id"], "changes": list(changes), "at": updated_at}}})
    if not result.matched_count:
        raise HTTPException(409, "Release changed during the update")
    await audit(action="release.api_metadata_updated", actor=actor["id"], tenant_id=actor["tenant_id"],
                target=release_id, after={"fields": list(changes)}, request_id=request.headers.get("x-request-id"))
    return release_projection({**release, **update})


@public_api.post("/releases/{release_id}/artwork")
async def api_upload_artwork(release_id: str, request: Request, file: UploadFile = File(...), principal=Depends(require_scope("assets:write"))):
    release = await scoped_api_release(release_id, principal)
    if release.get("status") != "draft":
        raise HTTPException(409, "Only draft releases can receive API uploads")
    if not _asset_uploader:
        raise HTTPException(503, "DistroGrid asset uploads are not configured")
    actor = {"id": principal["key"]["id"], "tenant_id": principal["tenant"]["id"]}
    result = await _asset_uploader("artwork", release, actor, file=file)
    await audit(action="release.api_artwork_uploaded", actor=actor["id"], tenant_id=actor["tenant_id"], target=release_id,
                after={"filename": file.filename}, request_id=request.headers.get("x-request-id"))
    return result


@public_api.post("/releases/{release_id}/tracks/{track_number}/audio")
async def api_upload_audio(release_id: str, track_number: int, request: Request, file: UploadFile = File(...), principal=Depends(require_scope("assets:write"))):
    release = await scoped_api_release(release_id, principal)
    if release.get("status") != "draft":
        raise HTTPException(409, "Only draft releases can receive API uploads")
    tracks = release.get("tracks") or []
    if track_number < 1 or track_number > len(tracks):
        raise HTTPException(404, "Track not found")
    if not _asset_uploader:
        raise HTTPException(503, "DistroGrid asset uploads are not configured")
    actor = {"id": principal["key"]["id"], "tenant_id": principal["tenant"]["id"]}
    result = await _asset_uploader("audio", release, actor, file=file, track_number=track_number)
    await audit(action="release.api_audio_uploaded", actor=actor["id"], tenant_id=actor["tenant_id"], target=release_id,
                after={"filename": file.filename, "track_number": track_number}, request_id=request.headers.get("x-request-id"))
    return result



@public_api.get("/releases/{release_id}/assets")
async def api_release_assets(release_id: str, principal=Depends(require_scope("releases:read"))):
    """Return the asset manifest for a release the calling tenant owns.

    The API intentionally returns metadata and canonical asset references only.
    Binary artwork and audio continue to use the authenticated portal upload
    flow, which enforces the same validation and storage rules as TRB.
    """
    release = await scoped_api_release(release_id, principal)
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
    rows = await list_tenant_releases(principal["tenant"]["id"], limit=limit, after=after, environment=principal["environment"])
    return {"data": rows, "next_cursor": rows[-1]["id"] if len(rows) == limit else None}


@public_api.get("/labels")
async def api_labels(principal=Depends(require_scope("releases:read"))):
    """List label names observed in the caller's tenant-scoped catalog."""
    tenant_id = principal["tenant"]["id"]
    names = await db.releases.distinct("label_name", {"distrogrid_tenant_id": tenant_id, "distrogrid_environment": principal["environment"], "label_name": {"$nin": [None, ""]}})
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
    lock_id = f"api:{principal['tenant']['id']}:{principal['environment']}"
    token = await claim_operation_lock(lock_id)
    try:
        return await _api_submit_release(release_id, background_tasks, principal, idempotency_key)
    finally:
        await release_operation_lock(lock_id, token)


async def _api_submit_release(release_id, background_tasks, principal, idempotency_key):
    if not idempotency_key:
        raise HTTPException(400, "Idempotency-Key is required")
    tenant_id = principal["tenant"]["id"]
    existing = await db.distrogrid_idempotency.find_one({"tenant_id": tenant_id, "key": idempotency_key, "operation": f"{principal['environment']}:release.submit:{release_id}"})
    if existing:
        return existing["response"]
    release = await scoped_api_release(release_id, principal)
    if release.get("status") != "draft":
        raise HTTPException(409, "Only draft releases can be submitted")
    validation_error = release_is_ready_for_label_review(release)
    if validation_error:
        raise HTTPException(422, validation_error)
    if _submission_validator:
        _submission_validator(release)
    is_test = principal["environment"] == "test"
    year = datetime.now(timezone.utc).strftime("%Y")
    plan = API_PLANS.get(principal["tenant"].get("api_plan") or "launch", API_PLANS["launch"])
    if not is_test:
        usage_key = {"tenant_id": tenant_id, "year": year}
        current = await db.distrogrid_submission_usage.find_one(usage_key, {"submissions": 1})
        if plan.get("submissions") and int((current or {}).get("submissions", 0)) >= plan["submissions"]:
            raise HTTPException(429, "Annual release submission allowance reached")
    timestamp = now_iso()
    update = {
        "distrogrid_label_status": "approved", "distrogrid_label_approved_by": principal["key"]["id"],
        "distrogrid_label_approved_at": timestamp, "status": "sandbox_validating" if is_test else "pending",
        "moderation_status": "PENDING", "updated_at": timestamp,
    }
    updated = await db.releases.update_one({"id": release_id, "distrogrid_tenant_id": tenant_id,
                                            "distrogrid_environment": principal["environment"], "status": "draft", "toolost_source_mutation_lock_id": {"$in": [None, ""]}},
                                           {"$set": update})
    if not updated.matched_count:
        raise HTTPException(409, "Release changed before submission")
    if not is_test:
        await db.distrogrid_submission_usage.update_one(usage_key, {"$inc": {"submissions": 1}}, upsert=True)
    result = {"id": release_id, "status": update["status"], "moderation_status": "PENDING", "environment": principal["environment"]}
    await db.distrogrid_idempotency.insert_one({"tenant_id": tenant_id, "key": idempotency_key, "operation": f"{principal['environment']}:release.submit:{release_id}", "response": result, "created_at": timestamp})
    await audit(action="release.api_submitted", actor=principal["key"]["id"], tenant_id=tenant_id, target=release_id)
    # Live API submissions use the same staff-review handoff as portal
    # submissions.  This preserves one authoritative quality-control queue
    # instead of silently advancing a DistroGrid release past it.
    return result


@public_api.get("/delivery/{release_id}")
async def api_delivery_status(release_id: str, principal=Depends(require_scope("delivery:read"))):
    release = await scoped_api_release(release_id, principal)
    return {**delivery_snapshot(release), "rejection_reason": release.get("delivery_rejection_reason"),
            "retry_state": release.get("delivery_retry_state"), "next_action": release.get("delivery_next_action")}



@public_api.get("/statements")
async def api_statements(limit: int = Query(50, ge=1, le=100), principal=Depends(require_scope("royalties:read"))):
    rows = await db.distrogrid_statements.find({"tenant_id": principal["tenant"]["id"], "$or": [{"environment": "live"}, {"environment": {"$exists": False}}]} if principal["environment"] == "live" else {"tenant_id": principal["tenant"]["id"], "environment": "test"}).sort("period", -1).limit(limit).to_list(limit)
    return {"data": [json_safe(row) for row in rows]}


@router.get("/tenant/catalog.csv")
async def tenant_catalog_export(user=Depends(current_user)):
    require_tenant_permission(user, "releases:view")
    await require_portal_feature(user, "catalog_export")
    query = {"distrogrid_tenant_id": user["tenant_id"], "distrogrid_environment": "live"}
    if user.get("role") in ARTIST_ROLES:
        query["distrogrid_submitter_id"] = user["id"]
    rows = await db.releases.find(query).sort("id", 1).to_list(None)
    return catalog_csv(rows)


@router.get("/tenant/reporting")
async def tenant_reporting(user=Depends(current_user)):
    """Streams and store revenue per release, updated when TRB imports reports."""
    require_tenant_permission(user, "releases:view")
    query: dict[str, Any] = {"distrogrid_tenant_id": user["tenant_id"], "distrogrid_environment": {"$ne": "test"}}
    if user.get("role") in ARTIST_ROLES:
        query["distrogrid_submitter_id"] = user["id"]
    rows = await db.releases.find(query, {"_id": 0, "id": 1, "title": 1, "primary_artists": 1, "upc": 1, "status": 1, "streams": 1, "revenue": 1, "release_date": 1}).to_list(5000)
    data = sorted(({"release_id": row["id"], "title": row.get("title"), "primary_artists": row.get("primary_artists") or [], "upc": row.get("upc"),
                    "status": row.get("status"), "release_date": row.get("release_date"), "streams": int(float(row.get("streams") or 0)),
                    "revenue": round(float(row.get("revenue") or 0), 2)} for row in rows), key=lambda item: (-item["streams"], item["title"] or ""))
    return {"total_streams": sum(item["streams"] for item in data), "total_revenue": round(sum(item["revenue"] for item in data), 2),
            "data": data, "reporting": "Updated when TRB imports store reports; a live release may take a few weeks to report."}


# ---------------------------------------------------------------------------
# Streaming analytics: TRB uploads store trend reports in the DistroGrid admin
# panel; rows are matched to portal releases and shown to the label and to the
# artist who submitted each release.
# ---------------------------------------------------------------------------
ANALYTICS_MAX_BYTES = 40 * 1024 * 1024
ANALYTICS_HEADERS = {
    "date": ("date", "day", "reporting date", "report date", "sale date", "stream date", "activity date", "transaction date",
             "period", "month", "reporting period", "sales month", "sales period", "statement period", "usage date"),
    "platform": ("store", "platform", "dsp", "service", "retailer", "partner", "channel", "store name", "service name", "shop"),
    "country": ("country", "territory", "country code", "region", "market", "country of sale", "sale country", "iso country"),
    "streams": ("streams", "quantity", "units", "plays", "stream count", "streams count", "total streams", "count", "volume",
                "qty", "number of streams", "stream quantity", "listens"),
    "isrc": ("isrc", "track isrc", "isrc code"),
    "upc": ("upc", "ean", "barcode", "product upc", "release upc", "upc/ean", "upc code", "album upc"),
    "track": ("track", "track title", "song", "song title", "track name", "title", "asset title"),
    "release": ("release", "release title", "album", "album title", "product", "product title", "release name"),
}
_MONTHS = {name: index for index, name in enumerate(("jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"), 1)}


def _header_key(value: str) -> str:
    return re.sub(r"[^a-z0-9/]+", " ", str(value or "").strip().lower()).strip()


def analytics_column_map(headers: list[str]) -> dict[str, str]:
    """Map our field names to the report's column names (first alias that matches wins)."""
    normalized = {_header_key(header): header for header in headers if header}
    found: dict[str, str] = {}
    for field, aliases in ANALYTICS_HEADERS.items():
        for alias in aliases:
            if alias in normalized and normalized[alias] not in found.values():
                found[field] = normalized[alias]
                break
    return found


def normalize_analytics_date(value: Any) -> Optional[str]:
    """Return YYYY-MM-DD; monthly values (2026-10, Oct 2026, 10/2026) become the first of the month."""
    text = str(value or "").strip()
    if not text:
        return None
    text = text.split("T")[0].split(" ")[0] if re.match(r"^\d{4}-\d{2}-\d{2}[T ]", text) else text
    for pattern in ("%Y-%m-%d", "%m/%d/%Y", "%d.%m.%Y", "%Y/%m/%d", "%Y%m%d", "%m/%d/%y"):
        try:
            return datetime.strptime(text, pattern).date().isoformat()
        except ValueError:
            pass
    match = re.match(r"^(\d{4})[-/](\d{1,2})$", text) or re.match(r"^(\d{1,2})[-/](\d{4})$", text)
    if match:
        a, b = match.groups()
        year, month = (int(a), int(b)) if len(a) == 4 else (int(b), int(a))
        return f"{year:04d}-{month:02d}-01" if 1 <= month <= 12 else None
    match = re.match(r"^([A-Za-z]{3})[A-Za-z]*[\s\-_,]+(\d{4})$", text)
    if match and match.group(1).lower() in _MONTHS:
        return f"{int(match.group(2)):04d}-{_MONTHS[match.group(1).lower()]:02d}-01"
    return None


def _analytics_int(value: Any) -> int:
    text = re.sub(r"[^0-9.\-]", "", str(value or ""))
    try:
        return max(0, int(round(float(text)))) if text not in ("", "-", ".") else 0
    except ValueError:
        return 0


def _analytics_code(value: Any) -> str:
    return re.sub(r"[^A-Z0-9]", "", str(value or "").upper())


def _analytics_upc(value: Any) -> str:
    digits = re.sub(r"\D", "", str(value or ""))
    return digits.lstrip("0") or ("0" if digits else "")


PLATFORM_ALIASES = {
    "spotify": "Spotify", "apple": "Apple Music", "itunes": "Apple Music", "amazon": "Amazon Music", "youtube": "YouTube",
    "tiktok": "TikTok", "deezer": "Deezer", "tidal": "Tidal", "pandora": "Pandora", "soundcloud": "SoundCloud",
    "facebook": "Meta", "instagram": "Meta", "meta": "Meta", "audiomack": "Audiomack", "napster": "Napster", "anghami": "Anghami",
    "boomplay": "Boomplay", "shazam": "Shazam", "iheart": "iHeartRadio", "netease": "NetEase", "tencent": "Tencent", "jiosaavn": "JioSaavn",
}


def normalize_platform(value: Any) -> str:
    text = str(value or "").strip()
    lowered = text.lower()
    for key, label in PLATFORM_ALIASES.items():
        if key in lowered:
            return label
    return text[:60] or "Other"


def normalize_country(value: Any) -> str:
    text = str(value or "").strip()
    return text.upper() if len(text) in (2, 3) else (text[:60] or "Unknown")


def read_analytics_report(content: bytes) -> tuple[list[dict], dict[str, str]]:
    """Parse a CSV/TSV/semicolon report; returns rows and the detected column map."""
    text = content.decode("utf-8-sig", errors="replace")
    sample = text[:20000]
    try:
        dialect = csv.Sniffer().sniff(sample, delimiters=",\t;|")
    except csv.Error:
        dialect = csv.excel
    reader = csv.DictReader(io.StringIO(text), dialect=dialect)
    columns = analytics_column_map(reader.fieldnames or [])
    missing = [field for field in ("streams",) if field not in columns]
    if missing or not ({"isrc", "upc"} & set(columns)):
        raise HTTPException(422, "The report needs a streams/quantity column and an ISRC or UPC column. "
                                 f"Columns found: {', '.join((reader.fieldnames or [])[:20]) or 'none'}")
    if "date" not in columns:
        raise HTTPException(422, "The report needs a date or reporting-period column so trends can be charted.")
    return list(reader), columns


async def analytics_release_index(tenant_id: Optional[str] = None) -> tuple[dict[str, dict], dict[str, tuple[dict, dict]]]:
    query: dict[str, Any] = {"distrogrid_tenant_id": {"$nin": [None, ""]}, "distrogrid_environment": {"$ne": "test"}}
    if tenant_id:
        query["distrogrid_tenant_id"] = tenant_id
    releases = await db.releases.find(query, {"_id": 0, "id": 1, "title": 1, "upc": 1, "isrc": 1, "tracks": 1, "primary_artists": 1,
                                              "distrogrid_tenant_id": 1, "distrogrid_submitter_id": 1}).to_list(20000)
    by_upc: dict[str, dict] = {}
    by_isrc: dict[str, tuple[dict, dict]] = {}
    for release in releases:
        upc = _analytics_upc(release.get("upc"))
        if upc:
            by_upc.setdefault(upc, release)
        for track in release.get("tracks") or []:
            if isinstance(track, dict) and _analytics_code(track.get("isrc")):
                by_isrc.setdefault(_analytics_code(track.get("isrc")), (release, track))
        if _analytics_code(release.get("isrc")):
            by_isrc.setdefault(_analytics_code(release.get("isrc")), (release, {"title": release.get("title"), "isrc": release.get("isrc")}))
    return by_upc, by_isrc


def match_analytics_rows(rows: list[dict], columns: dict[str, str], by_upc: dict, by_isrc: dict) -> dict[str, Any]:
    """Aggregate report rows per release/track/day/store/country; never writes."""
    buckets: dict[str, dict] = {}
    unmatched: dict[str, dict] = {}
    rows_read = rows_matched = rows_skipped = 0
    get = lambda row, field: row.get(columns[field]) if field in columns else None  # noqa: E731
    for row in rows:
        streams = _analytics_int(get(row, "streams"))
        day = normalize_analytics_date(get(row, "date"))
        rows_read += 1
        if not day or streams <= 0:
            rows_skipped += 1
            continue
        isrc = _analytics_code(get(row, "isrc"))
        upc = _analytics_upc(get(row, "upc"))
        release, track = None, None
        if isrc and isrc in by_isrc:
            release, track = by_isrc[isrc]
        elif upc and upc in by_upc:
            release = by_upc[upc]
        if not release:
            key = isrc or upc or "no identifier"
            entry = unmatched.setdefault(key, {"identifier": key, "kind": "ISRC" if isrc else "UPC" if upc else "none",
                                               "title": str(get(row, "track") or get(row, "release") or "")[:120], "streams": 0, "rows": 0})
            entry["streams"] += streams; entry["rows"] += 1
            continue
        rows_matched += 1
        platform = normalize_platform(get(row, "platform"))
        country = normalize_country(get(row, "country"))
        track_isrc = _analytics_code((track or {}).get("isrc")) if track else ""
        key = hashlib.sha1("|".join((release["id"], track_isrc, day, platform.lower(), country)).encode()).hexdigest()
        bucket = buckets.setdefault(key, {
            "_id": key, "tenant_id": release["distrogrid_tenant_id"], "release_id": release["id"], "release_title": release.get("title"),
            "submitter_id": release.get("distrogrid_submitter_id"), "isrc": track_isrc or None,
            "track_title": (track or {}).get("title") or (track or {}).get("track_title") or None,
            "date": day, "platform": platform, "country": country, "streams": 0,
        })
        bucket["streams"] += streams
    return {"buckets": list(buckets.values()), "unmatched": sorted(unmatched.values(), key=lambda item: -item["streams"]),
            "rows_read": rows_read, "rows_matched": rows_matched, "rows_skipped": rows_skipped}


def analytics_import_summary(result: dict, tenant_names: dict[str, str]) -> dict:
    tenants: dict[str, dict] = {}
    for bucket in result["buckets"]:
        entry = tenants.setdefault(bucket["tenant_id"], {"tenant_id": bucket["tenant_id"], "name": tenant_names.get(bucket["tenant_id"], "Unknown label"),
                                                         "streams": 0, "releases": set(), "artists": set()})
        entry["streams"] += bucket["streams"]; entry["releases"].add(bucket["release_id"])
        if bucket.get("submitter_id"):
            entry["artists"].add(bucket["submitter_id"])
    dates = sorted({bucket["date"] for bucket in result["buckets"]})
    return {
        "rows_read": result["rows_read"], "rows_matched": result["rows_matched"], "rows_skipped": result["rows_skipped"],
        "rows_unmatched": sum(item["rows"] for item in result["unmatched"]),
        "streams_matched": sum(bucket["streams"] for bucket in result["buckets"]),
        "streams_unmatched": sum(item["streams"] for item in result["unmatched"]),
        "date_from": dates[0] if dates else None, "date_to": dates[-1] if dates else None,
        "platforms": sorted({bucket["platform"] for bucket in result["buckets"]}),
        "tenants": sorted(({**entry, "releases": len(entry["releases"]), "artists": len(entry["artists"])} for entry in tenants.values()), key=lambda item: -item["streams"]),
        "unmatched_sample": result["unmatched"][:25],
    }


async def _write_analytics_buckets(buckets: list[dict], import_id: str, timestamp: str) -> None:
    collection = db.distrogrid_analytics
    operations = [(bucket["_id"], {k: v for k, v in bucket.items() if k != "_id"} | {"import_id": import_id, "updated_at": timestamp}) for bucket in buckets]
    if hasattr(collection, "bulk_write"):
        from pymongo import UpdateOne
        for start in range(0, len(operations), 1000):
            await collection.bulk_write([UpdateOne({"_id": key}, {"$set": doc}, upsert=True) for key, doc in operations[start:start + 1000]], ordered=False)
        return
    for key, doc in operations:
        await collection.update_one({"_id": key}, {"$set": doc}, upsert=True)


async def notify_analytics_update(import_id: str, summary: dict, recipients_by_tenant: dict[str, list[dict]]) -> None:
    """Email label staff and each artist with new numbers; failures never undo the import."""
    for tenant_entry in summary["tenants"]:
        tenant = await db.distrogrid_tenants.find_one({"id": tenant_entry["tenant_id"]})
        if not tenant:
            continue
        period = f"{summary['date_from']} to {summary['date_to']}" if summary.get("date_from") != summary.get("date_to") else summary.get("date_from")
        for recipient in recipients_by_tenant.get(tenant["id"], []):
            email = str(recipient.get("email") or "").strip().lower()
            if not email:
                continue
            artist = recipient.get("role") in ARTIST_ROLES
            streams = recipient.get("_streams", tenant_entry["streams"])
            subject = "Your streaming numbers are updated" if artist else "New streaming analytics are in"
            paragraphs = [f"New store data covering {period} was added to your portal: {streams:,} streams{' across your releases' if artist else ' across your catalog'}.",
                          "Open Analytics to see trends by day, store, country and release."]
            path = "/workspace/analytics" if artist else "/admin/workspace/analytics"
            delivered = await send_tenant_transactional_email(
                tenant, to_email=email, subject=subject,
                html=portal_transactional_email_html(tenant, subject=subject, paragraphs=paragraphs, action_label="View analytics", action_url=tenant_portal_url(tenant, path)),
                text="\n\n".join(paragraphs + [tenant_portal_url(tenant, path)]), event_key=f"analytics:{import_id}:{recipient['id']}",
            )
            await audit(action="analytics.email.sent" if delivered else "analytics.email.not_sent", actor="distrogrid-email", tenant_id=tenant["id"], target=import_id, after={"user_id": recipient["id"]})


@router.post("/admin/analytics/import")
async def admin_analytics_import(request: Request, background: BackgroundTasks, file: UploadFile = File(...), preview: bool = Form(True),
                                 notify: bool = Form(True), source: str = Form("", max_length=120), tenant_id: str = Form("", max_length=100)):
    """Preview (default) or import a streaming trend report for DistroGrid releases."""
    admin = await require_admin(request, "distrogrid_royalties")
    content = await file.read(ANALYTICS_MAX_BYTES + 1)
    if len(content) > ANALYTICS_MAX_BYTES:
        raise HTTPException(413, "Reports must be 40 MB or smaller; split larger exports by month.")
    rows, columns = read_analytics_report(content)
    by_upc, by_isrc = await analytics_release_index(tenant_id.strip() or None)
    result = match_analytics_rows(rows, columns, by_upc, by_isrc)
    tenant_ids = list({bucket["tenant_id"] for bucket in result["buckets"]})
    names = {row["id"]: row.get("company_name") for row in await db.distrogrid_tenants.find({"id": {"$in": tenant_ids}}, {"id": 1, "company_name": 1}).to_list(len(tenant_ids) or 1)}
    summary = analytics_import_summary(result, names)
    summary["columns"] = columns
    if preview:
        return {"preview": True, **summary}
    if not result["buckets"]:
        raise HTTPException(422, "No rows matched a DistroGrid release, so nothing was imported.")
    import_id = str(uuid.uuid4()); timestamp = now_iso(); actor = str(admin.get("_id") or admin.get("id"))
    await _write_analytics_buckets(result["buckets"], import_id, timestamp)
    record = {"id": import_id, "filename": (file.filename or "report.csv")[:200], "source": source.strip() or None, "created_at": timestamp,
              "created_by": actor, "status": "imported", "notified": bool(notify), **{k: v for k, v in summary.items() if k not in ("unmatched_sample", "columns")},
              "unmatched_sample": summary["unmatched_sample"][:10]}
    await db.distrogrid_analytics_imports.insert_one(record)
    # In-portal delivery: flag every affected label's staff and each artist with data so their portal shows "New".
    streams_by_artist: dict[str, int] = {}
    for bucket in result["buckets"]:
        if bucket.get("submitter_id"):
            streams_by_artist[bucket["submitter_id"]] = streams_by_artist.get(bucket["submitter_id"], 0) + bucket["streams"]
    recipients: dict[str, list[dict]] = {}
    for tid in tenant_ids:
        await db.distrogrid_tenants.update_one({"id": tid}, {"$set": {"analytics_updated_at": timestamp}})
        members = await db.distrogrid_users.find({"tenant_id": tid, "status": "active"}, {"password_hash": 0}).to_list(5000)
        for member in members:
            is_artist = member.get("role") in ARTIST_ROLES
            if is_artist and member["id"] not in streams_by_artist:
                continue
            if not is_artist and "releases:view" not in normalized_permissions(member.get("role"), member.get("permissions")):
                continue
            await db.distrogrid_users.update_one({"id": member["id"]}, {"$set": {"analytics_updated_at": timestamp}})
            if not is_artist and member.get("role") not in ("owner", "admin"):
                continue  # email owners/admins and artists; other staff see the in-portal badge
            recipients.setdefault(tid, []).append({**member, "_streams": streams_by_artist.get(member["id"])} if is_artist else member)
    if notify:
        background.add_task(notify_analytics_update, import_id, summary, recipients)
    await audit(action="analytics.imported", actor=actor, target=import_id, after={"streams": summary["streams_matched"], "tenants": len(tenant_ids), "file": record["filename"]},
                request_id=request.headers.get("x-request-id"))
    return {"preview": False, "id": import_id, **summary}


@router.get("/admin/analytics/imports")
async def admin_analytics_imports(request: Request, limit: int = Query(50, ge=1, le=200)):
    await require_admin(request, "distrogrid_royalties")
    rows = await db.distrogrid_analytics_imports.find({}).sort("created_at", -1).limit(limit).to_list(limit)
    return {"data": [json_safe(row) for row in rows]}


@router.post("/admin/analytics/imports/{import_id}/undo")
async def admin_analytics_undo(import_id: str, request: Request):
    """Remove the rows this import wrote (rows later replaced by a newer import stay)."""
    admin = await require_admin(request, "distrogrid_royalties")
    record = await db.distrogrid_analytics_imports.find_one({"id": import_id})
    if not record:
        raise HTTPException(404, "Import not found")
    if record.get("status") == "undone":
        raise HTTPException(409, "This import was already undone")
    result = await db.distrogrid_analytics.delete_many({"import_id": import_id})
    await db.distrogrid_analytics_imports.update_one({"id": import_id}, {"$set": {"status": "undone", "undone_at": now_iso()}})
    await audit(action="analytics.import_undone", actor=str(admin.get("_id") or admin.get("id")), target=import_id, after={"rows_removed": getattr(result, "deleted_count", None)},
                request_id=request.headers.get("x-request-id"))
    return {"id": import_id, "status": "undone", "rows_removed": getattr(result, "deleted_count", None)}


def _analytics_window(days: int, end: Optional[str]) -> tuple[str, str, str, str]:
    end_day = datetime.fromisoformat(end).date() if end else datetime.now(timezone.utc).date()
    start_day = end_day - timedelta(days=days - 1)
    prev_end = start_day - timedelta(days=1)
    prev_start = prev_end - timedelta(days=days - 1)
    return start_day.isoformat(), end_day.isoformat(), prev_start.isoformat(), prev_end.isoformat()


async def build_analytics_view(query: dict, days: int, release_id: Optional[str] = None) -> dict:
    """Totals, daily trend, store/country/release/track breakdowns and period-over-period change."""
    if release_id:
        query = {**query, "release_id": release_id}
    latest = await db.distrogrid_analytics.find(query, {"date": 1}).sort("date", -1).limit(1).to_list(1)
    if not latest:
        return {"has_data": False, "days": days, "total_streams": 0, "previous_streams": 0, "change_percent": None, "series": [], "platforms": [],
                "countries": [], "releases": [], "tracks": [], "date_from": None, "date_to": None, "latest_date": None}
    # Anchor the window on the most recent reported day; store data always lags.
    start, end, prev_start, prev_end = _analytics_window(days, latest[0]["date"])
    rows = await db.distrogrid_analytics.find({**query, "date": {"$gte": prev_start, "$lte": end}}, {"_id": 0}).to_list(500000)
    current = [row for row in rows if row["date"] >= start]
    previous_total = sum(int(row.get("streams") or 0) for row in rows if row["date"] < start)
    total = sum(int(row.get("streams") or 0) for row in current)

    def group(field: str, label_fields: tuple[str, ...] = ()) -> list[dict]:
        acc: dict[str, dict] = {}
        for row in current:
            key = row.get(field) or "Unknown"
            entry = acc.setdefault(key, {"key": key, "streams": 0, **{name: row.get(name) for name in label_fields}})
            entry["streams"] += int(row.get("streams") or 0)
        return sorted(acc.values(), key=lambda item: -item["streams"])

    by_day: dict[str, int] = {}
    for row in current:
        by_day[row["date"]] = by_day.get(row["date"], 0) + int(row.get("streams") or 0)
    series = []
    cursor = datetime.fromisoformat(start).date()
    while cursor.isoformat() <= end:
        series.append({"date": cursor.isoformat(), "streams": by_day.get(cursor.isoformat(), 0)}); cursor += timedelta(days=1)
    tracks = [item for item in group("isrc", ("track_title", "release_title", "release_id")) if item["key"] != "Unknown"]
    return {
        "has_data": True, "days": days, "date_from": start, "date_to": end, "latest_date": latest[0]["date"],
        "total_streams": total, "previous_streams": previous_total,
        "change_percent": round((total - previous_total) / previous_total * 100, 1) if previous_total else None,
        "series": series, "platforms": group("platform")[:20], "countries": group("country")[:50],
        "releases": [{"release_id": item["key"], "title": item.get("release_title"), "streams": item["streams"]} for item in group("release_id", ("release_title",))][:50],
        "tracks": [{"isrc": item["key"], "title": item.get("track_title"), "release_title": item.get("release_title"), "release_id": item.get("release_id"), "streams": item["streams"]} for item in tracks][:50],
    }


@router.get("/tenant/analytics")
async def tenant_analytics(days: int = Query(28, ge=7, le=730), release_id: Optional[str] = Query(None, max_length=100), user=Depends(current_user)):
    """Label staff see the whole catalog; artists see only releases they submitted."""
    require_tenant_permission(user, "releases:view")
    query: dict[str, Any] = {"tenant_id": user["tenant_id"]}
    if user.get("role") in ARTIST_ROLES:
        query["submitter_id"] = user["id"]
    view = await build_analytics_view(query, days, release_id)
    await db.distrogrid_users.update_one({"id": user["id"]}, {"$set": {"analytics_seen_at": now_iso()}})
    return {**view, "scope": "artist" if user.get("role") in ARTIST_ROLES else "label",
            "updated_at": user.get("analytics_updated_at"), "reporting": "Store data usually arrives 2–7 days after streams happen."}


@router.get("/admin/analytics/overview")
async def admin_analytics_overview(request: Request, days: int = Query(28, ge=7, le=730), tenant_id: Optional[str] = Query(None, max_length=100)):
    await require_admin(request, "distrogrid_royalties")
    view = await build_analytics_view({"tenant_id": tenant_id} if tenant_id else {}, days)
    if view["has_data"]:
        names = {row["id"]: row.get("company_name") for row in await db.distrogrid_tenants.find({}, {"id": 1, "company_name": 1}).to_list(5000)}
        start, end = view["date_from"], view["date_to"]
        by_tenant: dict[str, int] = {}
        for row in await db.distrogrid_analytics.find({**({"tenant_id": tenant_id} if tenant_id else {}), "date": {"$gte": start, "$lte": end}}, {"tenant_id": 1, "streams": 1}).to_list(500000):
            by_tenant[row["tenant_id"]] = by_tenant.get(row["tenant_id"], 0) + int(row.get("streams") or 0)
        view["tenants"] = sorted(({"tenant_id": key, "name": names.get(key, "Unknown label"), "streams": value} for key, value in by_tenant.items()), key=lambda item: -item["streams"])
    return view


# ---------------------------------------------------------------------------
# Bulk release upload: label staff create many releases from one spreadsheet,
# attach artwork and audio by file name, then send them to TRB review.
# ---------------------------------------------------------------------------
BULK_MAX_ROWS = 5000
BULK_MAX_RELEASES = 500
BULK_COLUMNS: dict[str, tuple[str, ...]] = {
    "release_key": ("release_key", "release_ref", "release_group", "release_code"),
    "release_title": ("release_title", "album_title", "album", "release_name", "release"),
    "release_artist": ("release_artist", "primary_artist", "primary_artists", "album_artist", "artist", "artists", "artist_name"),
    "release_date": ("release_date", "street_date", "date"),
    "genre": ("genre", "primary_genre"),
    "secondary_genre": ("secondary_genre", "subgenre"),
    "label_name": ("label_name", "label"),
    "upc": ("upc", "ean", "barcode"),
    "release_format": ("release_format", "release_type", "format", "type"),
    "language": ("language", "lyrics_language"),
    "p_line": ("p_line", "pline", "phonographic_copyright", "sound_recording_copyright"),
    "c_line": ("c_line", "cline", "copyright", "composition_copyright"),
    "artwork_file": ("artwork_file", "artwork", "cover_art", "cover_file", "cover", "artwork_filename"),
    "artist_email": ("artist_email", "artist_account_email", "account_email", "email"),
    "track_number": ("track_number", "track_no", "track", "track_num", "position"),
    "track_title": ("track_title", "song_title", "track_name", "song"),
    "featured_artists": ("featured_artists", "featuring", "feat", "featured_artist"),
    "isrc": ("isrc", "track_isrc"),
    "audio_file": ("audio_file", "audio_filename", "audio", "wav_file", "file_name", "filename", "file"),
    "explicit": ("explicit", "is_explicit", "parental_advisory"),
    "songwriters": ("songwriters", "songwriter", "writers", "writer"),
    "composers": ("composers", "composer"),
    "lyricists": ("lyricists", "lyricist"),
    "producers": ("producers", "producer"),
}
BULK_TEMPLATE_HEADERS = [
    "release_title", "release_artist", "release_date", "genre", "label_name", "upc", "release_format", "language",
    "p_line", "c_line", "artwork_file", "artist_email", "track_number", "track_title", "featured_artists", "isrc",
    "audio_file", "explicit", "songwriters", "composers", "lyricists", "producers",
]
BULK_TEMPLATE_ROWS = [
    ["Horizon", "June Park", "2027-03-06", "Pop", "", "", "EP", "English", "2027 Northline Music", "2027 Northline Music",
     "horizon-cover.jpg", "june@example.com", "1", "Horizon", "", "", "01-horizon.wav", "no", "June Park", "", "", "Leo Grant"],
    ["Horizon", "June Park", "2027-03-06", "Pop", "", "", "EP", "English", "2027 Northline Music", "2027 Northline Music",
     "horizon-cover.jpg", "june@example.com", "2", "Low Tide", "The Coastline", "", "02-low-tide.wav", "no", "June Park; Ava Ruiz", "", "", ""],
]


def _bulk_header(value: str) -> str:
    return re.sub(r"[^a-z0-9]+", "_", str(value or "").strip().lower()).strip("_")


def bulk_column_map(fieldnames: list[str]) -> dict[str, str]:
    normalized = {_bulk_header(name): name for name in fieldnames if name}
    columns: dict[str, str] = {}
    for field, aliases in BULK_COLUMNS.items():
        for alias in aliases:
            if alias in normalized and normalized[alias] not in columns.values():
                columns[field] = normalized[alias]
                break
    return columns


def _bulk_list(value: str) -> list[str]:
    # Several names in one cell are separated by semicolons (or |).
    return [part.strip() for part in re.split(r"[;|]", str(value or "")) if part.strip()]


def _bulk_date(value: str) -> Optional[str]:
    text = str(value or "").strip()
    for fmt in ("%Y-%m-%d", "%m/%d/%Y", "%m/%d/%y", "%Y/%m/%d", "%d.%m.%Y"):
        try:
            return datetime.strptime(text, fmt).strftime("%Y-%m-%d")
        except ValueError:
            continue
    return None


def _bulk_bool(value: str) -> bool:
    return str(value or "").strip().lower() in {"yes", "y", "true", "1", "explicit", "x"}


def _bulk_file_name(value: str) -> str:
    # Only the file's own name is compared; folders in the sheet are ignored.
    return re.split(r"[\\/]", str(value or "").strip())[-1]


def read_bulk_sheet(content: bytes) -> tuple[list[dict], dict[str, str]]:
    if not content:
        raise HTTPException(422, "The spreadsheet is empty")
    text = content.decode("utf-8-sig", errors="replace")
    try:
        dialect = csv.Sniffer().sniff(text[:20000], delimiters=",\t;")
    except csv.Error:
        dialect = csv.excel
    reader = csv.DictReader(io.StringIO(text), dialect=dialect)
    columns = bulk_column_map(reader.fieldnames or [])
    missing = [label for field, label in (("release_title", "release_title"), ("release_artist", "release_artist"), ("track_title", "track_title")) if field not in columns]
    if missing:
        raise HTTPException(422, "The spreadsheet needs these columns: " + ", ".join(missing)
                            + ". Download the template to see every column.")
    rows = []
    for index, row in enumerate(reader, start=2):
        values = {field: str(row.get(source) or "").strip() for field, source in columns.items()}
        if not any(values.values()):
            continue
        values["_line"] = index
        rows.append(values)
        if len(rows) > BULK_MAX_ROWS:
            raise HTTPException(422, f"Upload at most {BULK_MAX_ROWS:,} tracks per spreadsheet")
    if not rows:
        raise HTTPException(422, "The spreadsheet has no track rows")
    return rows, columns


async def build_bulk_plan(tenant_id: str, content: bytes) -> dict:
    rows, columns = read_bulk_sheet(content)
    groups: dict[str, list[dict]] = {}
    for row in rows:
        key = row.get("release_key") or "|".join([row.get("release_title", "").lower(), row.get("release_artist", "").lower(), row.get("release_date", "")])
        groups.setdefault(key, []).append(row)
    if len(groups) > BULK_MAX_RELEASES:
        raise HTTPException(422, f"Upload at most {BULK_MAX_RELEASES} releases per spreadsheet")
    artist_users = await db.distrogrid_users.find({"tenant_id": tenant_id, "role": {"$in": list(ARTIST_ROLES)}, "status": "active"}).to_list(5000)
    by_email = {str(user.get("email") or "").lower(): user for user in artist_users if user.get("email")}
    existing_upcs = set()
    sheet_upcs = [re.sub(r"\D", "", row.get("upc") or "") for row in rows if row.get("upc")]
    if sheet_upcs:
        for release in await db.releases.find({"distrogrid_tenant_id": tenant_id, "upc": {"$in": sheet_upcs}}, {"upc": 1}).to_list(5000):
            existing_upcs.add(release.get("upc"))
    upc_groups: dict[str, set[str]] = {}
    for key, group in groups.items():
        for row in group:
            digits = re.sub(r"\D", "", row.get("upc") or "")
            if digits:
                upc_groups.setdefault(digits, set()).add(key)
    releases = []
    for key, group in groups.items():
        first = group[0]
        pick = lambda field: next((row.get(field) for row in group if row.get(field)), "")  # noqa: E731
        errors: list[str] = []
        warnings: list[str] = []
        title = pick("release_title")
        artists = _bulk_list(pick("release_artist"))
        if not title:
            errors.append("Release title is missing")
        if not artists:
            errors.append("Release artist is missing")
        release_date = _bulk_date(pick("release_date"))
        if not pick("release_date"):
            errors.append("Release date is missing")
        elif not release_date:
            errors.append(f"Release date “{pick('release_date')}” isn’t a date (use YYYY-MM-DD)")
        genre = pick("genre")
        if not genre:
            errors.append("Genre is missing")
        upc = re.sub(r"\D", "", pick("upc"))
        if pick("upc") and len(upc) not in (12, 13):
            errors.append("UPC must be 12 or 13 digits")
        elif upc and upc in existing_upcs:
            errors.append(f"UPC {upc} is already in your catalog")
        elif upc and len(upc_groups.get(upc, ())) > 1:
            errors.append(f"UPC {upc} is used by more than one release in this spreadsheet")
        artwork_file = _bulk_file_name(pick("artwork_file"))
        if not artwork_file:
            errors.append("Artwork file name is missing")
        email = pick("artist_email").lower()
        account = by_email.get(email) if email else None
        if email and not account:
            warnings.append(f"No artist account uses {email}; the release will stay in the label catalog")
        def track_sort(row):
            try:
                return (0, int(re.sub(r"\D", "", row.get("track_number") or "") or 0), row["_line"])
            except ValueError:
                return (1, 0, row["_line"])
        tracks = []
        seen_audio: set[str] = set()
        for position, row in enumerate(sorted(group, key=track_sort), start=1):
            track_title = row.get("track_title")
            audio_file = _bulk_file_name(row.get("audio_file"))
            isrc = re.sub(r"[^A-Za-z0-9]", "", row.get("isrc") or "").upper()
            songwriters = _bulk_list(row.get("songwriters"))
            composers = _bulk_list(row.get("composers"))
            lyricists = _bulk_list(row.get("lyricists"))
            writers: dict[str, set[str]] = {}
            for name in songwriters:
                writers.setdefault(name, set()).update({"Composer", "Lyricist"})
            for name in composers:
                writers.setdefault(name, set()).add("Composer")
            for name in lyricists:
                writers.setdefault(name, set()).add("Lyricist")
            label = f"Track {position}"
            if not track_title:
                errors.append(f"{label} (row {row['_line']}) has no title")
            if not audio_file:
                errors.append(f"{label} (row {row['_line']}) has no audio file name")
            elif audio_file.lower() in seen_audio:
                errors.append(f"{label} uses {audio_file} twice in this release")
            seen_audio.add(audio_file.lower())
            if isrc and not re.fullmatch(r"[A-Z]{2}[A-Z0-9]{3}\d{7}", isrc):
                errors.append(f"{label} ISRC {row.get('isrc')} isn’t valid")
            if not writers:
                errors.append(f"{label} needs a songwriter, composer or lyricist")
            tracks.append({
                "number": position, "title": track_title, "audio_file": audio_file, "isrc": isrc,
                "explicit": _bulk_bool(row.get("explicit")), "featured_artists": _bulk_list(row.get("featured_artists")),
                "writers": [{"name": name, "roles": sorted(roles)} for name, roles in writers.items()],
                "producers": _bulk_list(row.get("producers")), "line": row["_line"],
            })
        releases.append({
            "key": key, "title": title, "artists": artists, "release_date": release_date or pick("release_date"),
            "genre": genre, "secondary_genre": pick("secondary_genre"), "label_name": pick("label_name"), "upc": upc,
            "release_format": pick("release_format") or ("Single" if len(tracks) <= 3 else "Album"),
            "language": pick("language") or "English", "p_line": pick("p_line"), "c_line": pick("c_line"),
            "artwork_file": artwork_file, "artist_email": email,
            "artist_account": {"id": account["id"], "name": account.get("name")} if account else None,
            "tracks": tracks, "errors": errors, "warnings": warnings, "first_line": first["_line"],
        })
    releases.sort(key=lambda item: item["first_line"])
    tenant = await db.distrogrid_tenants.find_one({"id": tenant_id}) or {}
    limit = portal_release_limit(tenant)
    used = await portal_releases_used(tenant_id)
    ready = [release for release in releases if not release["errors"]]
    return {
        "releases": releases, "release_count": len(releases), "track_count": sum(len(release["tracks"]) for release in releases),
        "ready_count": len(ready), "error_count": len(releases) - len(ready),
        "columns": sorted(columns), "yearly_limit": limit, "yearly_used": used,
        "yearly_remaining": None if limit is None else max(limit - used, 0),
    }


def require_label_staff(user: dict) -> None:
    if user.get("role") in ARTIST_ROLES:
        raise HTTPException(403, "Bulk upload is for label staff")
    require_tenant_permission(user, "releases:approve")


@router.get("/bulk-uploads/template.csv")
async def bulk_upload_template(user=Depends(current_user)):
    require_label_staff(user)
    out = io.StringIO()
    writer = csv.writer(out)
    writer.writerow(BULK_TEMPLATE_HEADERS)
    writer.writerows(BULK_TEMPLATE_ROWS)
    return Response(out.getvalue(), media_type="text/csv", headers={"Content-Disposition": 'attachment; filename="distrogrid-bulk-upload-template.csv"'})


@router.post("/bulk-uploads/preview")
async def bulk_upload_preview(file: UploadFile = File(...), user=Depends(current_user)):
    require_label_staff(user)
    return await build_bulk_plan(user["tenant_id"], await file.read(5 * 1024 * 1024 + 1))


async def _bulk_artist_profiles(tenant_id: str, names: list[str]) -> list[dict]:
    profiles = []
    for name in names:
        saved = await db.distrogrid_artists.find_one({"tenant_id": tenant_id, "normalized_name": name.strip().lower()})
        spotify, apple = (saved or {}).get("spotify_uri") or "", (saved or {}).get("apple_artist_id") or ""
        profiles.append({"name": name, "spotifyUri": spotify, "appleId": apple, "isNewArtist": not (spotify or apple)})
    return profiles


@router.post("/bulk-uploads", status_code=201)
async def bulk_upload_create(request: Request, file: UploadFile = File(...), rights_confirmed: bool = Form(False), user=Depends(current_user)):
    require_label_staff(user)
    if not rights_confirmed:
        raise HTTPException(422, "Confirm that your label controls the rights to these recordings")
    plan = await build_bulk_plan(user["tenant_id"], await file.read(5 * 1024 * 1024 + 1))
    ready = [release for release in plan["releases"] if not release["errors"]]
    if not ready:
        raise HTTPException(422, "No release in this spreadsheet is ready. Fix the listed problems and upload it again.")
    import_id = str(uuid.uuid4())
    timestamp = now_iso()
    created, failed = [], []
    for item in ready:
        owner_id = (item["artist_account"] or {}).get("id") or user["id"]
        tracks = [{
            "title": track["title"], "isrc": track["isrc"] or None, "explicit": track["explicit"],
            "writers": track["writers"], "credits": [{"name": writer["name"], "role": role} for writer in track["writers"] for role in writer["roles"]],
            "featured_artists": track["featured_artists"], "producers": track["producers"],
        } for track in item["tracks"]]
        payload = {
            "title": item["title"], "primary_artists": await _bulk_artist_profiles(user["tenant_id"], item["artists"]),
            "label_name": item["label_name"], "release_date": item["release_date"], "tracks": tracks,
            "genre": item["genre"], "secondary_genre": item["secondary_genre"] or None, "language": item["language"],
            "release_format": item["release_format"], "license_type": "Copyright", "rights_certified": True,
            "upc": item["upc"] or None, "p_line": item["p_line"] or None, "c_line": item["c_line"] or None,
            "explicit": any(track["explicit"] for track in item["tracks"]),
        }
        try:
            release = await create_canonical_release(user["tenant_id"], owner_id, ReleaseCreate.model_validate(payload))
        except HTTPException as exc:
            failed.append({"title": item["title"], "error": exc.detail if isinstance(exc.detail, str) else "The release details were not accepted"})
            continue
        except ValidationError:
            failed.append({"title": item["title"], "error": "The release details were not accepted"})
            continue
        files = {"artwork": item["artwork_file"], "tracks": [track["audio_file"] for track in item["tracks"]]}
        await db.releases.update_one({"id": release["id"], "distrogrid_tenant_id": user["tenant_id"]}, {"$set": {
            "distrogrid_bulk_import_id": import_id, "distrogrid_bulk_created_by": user["id"], "distrogrid_bulk_files": files,
        }})
        created.append({"release_id": release["id"], "title": item["title"], "artists": item["artists"], "artwork_file": item["artwork_file"],
                        "tracks": [{"number": track["number"], "title": track["title"], "audio_file": track["audio_file"]} for track in item["tracks"]],
                        "artist_account": item["artist_account"]})
    record = {
        "id": import_id, "_id": import_id, "tenant_id": user["tenant_id"], "created_by": user["id"], "created_by_name": user.get("name"),
        "file_name": (file.filename or "bulk-upload.csv")[:200], "created_at": timestamp, "release_ids": [row["release_id"] for row in created],
        "release_count": len(created), "track_count": sum(len(row["tracks"]) for row in created),
        "skipped": plan["error_count"], "failed": failed,
    }
    await db.distrogrid_bulk_imports.insert_one(record)
    await audit(action="release.bulk_upload.created", actor=user["id"], tenant_id=user["tenant_id"], target=import_id,
                after={"releases": len(created), "skipped": plan["error_count"], "failed": len(failed)}, request_id=request.headers.get("x-request-id"))
    return {"import_id": import_id, "created": created, "failed": failed, "skipped": plan["error_count"]}


def bulk_release_status(release: dict) -> dict:
    tracks = release.get("tracks") or []
    files = release.get("distrogrid_bulk_files") or {}
    missing = []
    if not release.get("artwork_path"):
        missing.append(files.get("artwork") or "artwork")
    for index, track in enumerate(tracks):
        if not (isinstance(track, dict) and track.get("audio_path")):
            names = files.get("tracks") or []
            missing.append(names[index] if index < len(names) else f"track {index + 1} audio")
    label_status = release.get("distrogrid_label_status")
    state = "sent" if label_status == "approved" else "ready" if not missing and release_is_editable(release) else "needs_files" if release_is_editable(release) else label_status or "draft"
    return {
        "release_id": release.get("id"), "title": release.get("title"), "artists": release.get("primary_artists") or [],
        "release_date": release.get("release_date"), "state": state, "missing_files": missing,
        "artwork_file": files.get("artwork"),
        "tracks": [{"number": index + 1, "title": (track or {}).get("title"), "audio_file": (files.get("tracks") or [None] * len(tracks))[index] if index < len(files.get("tracks") or []) else None,
                    "uploaded": bool((track or {}).get("audio_path"))} for index, track in enumerate(tracks)],
        "artwork_uploaded": bool(release.get("artwork_path")), "status": release.get("status"),
    }


@router.get("/bulk-uploads")
async def bulk_upload_history(user=Depends(current_user)):
    require_label_staff(user)
    imports = await db.distrogrid_bulk_imports.find({"tenant_id": user["tenant_id"]}, {"_id": 0}).sort("created_at", -1).limit(25).to_list(25)
    for row in imports:
        releases = await db.releases.find({"distrogrid_tenant_id": user["tenant_id"], "distrogrid_bulk_import_id": row["id"]}).to_list(BULK_MAX_RELEASES)
        states = [bulk_release_status(release)["state"] for release in releases]
        row["counts"] = {state: states.count(state) for state in set(states)}
    return {"data": imports}


@router.get("/bulk-uploads/{import_id}")
async def bulk_upload_detail(import_id: str, user=Depends(current_user)):
    require_label_staff(user)
    record = await db.distrogrid_bulk_imports.find_one({"id": import_id, "tenant_id": user["tenant_id"]}, {"_id": 0})
    if not record:
        raise HTTPException(404, "Bulk upload not found")
    releases = await db.releases.find({"distrogrid_tenant_id": user["tenant_id"], "distrogrid_bulk_import_id": import_id}).to_list(BULK_MAX_RELEASES)
    order = {release_id: index for index, release_id in enumerate(record.get("release_ids") or [])}
    releases.sort(key=lambda release: order.get(release.get("id"), 10**6))
    return {**record, "releases": [bulk_release_status(release) for release in releases]}


async def bulk_release_for_staff(release_id: str, user: dict) -> dict:
    release = await db.releases.find_one({"id": release_id, "distrogrid_tenant_id": user["tenant_id"], "distrogrid_bulk_import_id": {"$exists": True}})
    if not release:
        raise HTTPException(404, "Release not found in a bulk upload")
    if not release_is_editable(release):
        raise HTTPException(409, "This release was already sent and its files can’t be replaced here")
    if not _asset_uploader:
        raise HTTPException(503, "DistroGrid asset uploads are not configured")
    return release


@router.post("/bulk-uploads/releases/{release_id}/artwork")
async def bulk_upload_artwork(release_id: str, request: Request, file: UploadFile = File(...), user=Depends(current_user)):
    require_label_staff(user)
    release = await bulk_release_for_staff(release_id, user)
    result = await _asset_uploader("artwork", release, user, file=file)
    await audit(action="release.artwork.uploaded", actor=user["id"], tenant_id=user["tenant_id"], target=release_id, after={"filename": file.filename, "bulk": True}, request_id=request.headers.get("x-request-id"))
    return result


@router.post("/bulk-uploads/releases/{release_id}/tracks/{track_number}/audio")
async def bulk_upload_audio(release_id: str, track_number: int, request: Request, file: UploadFile = File(...), user=Depends(current_user)):
    require_label_staff(user)
    release = await bulk_release_for_staff(release_id, user)
    if track_number < 1 or track_number > len(release.get("tracks") or []):
        raise HTTPException(404, "Track not found")
    result = await _asset_uploader("audio", release, user, file=file, track_number=track_number)
    await audit(action="release.audio.uploaded", actor=user["id"], tenant_id=user["tenant_id"], target=release_id, after={"track_number": track_number, "filename": file.filename, "bulk": True}, request_id=request.headers.get("x-request-id"))
    return result


class BulkSendRequest(BaseModel):
    release_ids: list[str] = Field(min_length=1, max_length=BULK_MAX_RELEASES)


@router.post("/bulk-uploads/send")
async def bulk_upload_send(payload: BulkSendRequest, request: Request, background_tasks: BackgroundTasks, user=Depends(current_user)):
    """The label uploaded these itself, so sending them is the label approval."""
    require_label_staff(user)
    tenant = await db.distrogrid_tenants.find_one({"id": user["tenant_id"]})
    results = []
    for release_id in dict.fromkeys(payload.release_ids):
        release = await db.releases.find_one({"id": release_id, "distrogrid_tenant_id": user["tenant_id"], "distrogrid_bulk_import_id": {"$exists": True}})
        if not release:
            results.append({"release_id": release_id, "sent": False, "error": "Release not found in a bulk upload"})
            continue
        if not release_is_editable(release):
            results.append({"release_id": release_id, "title": release.get("title"), "sent": False, "error": "Already sent"})
            continue
        problem = release_is_ready_for_label_review(release)
        if problem:
            results.append({"release_id": release_id, "title": release.get("title"), "sent": False, "error": problem})
            continue
        reservation = None
        try:
            if _submission_validator:
                _submission_validator(release)
            if tenant and release.get("distrogrid_environment", "live") != "test":
                reservation = await reserve_portal_release(tenant)
        except HTTPException as exc:
            results.append({"release_id": release_id, "title": release.get("title"), "sent": False, "error": exc.detail if isinstance(exc.detail, str) else "Not accepted"})
            if exc.status_code == 429:
                break
            continue
        timestamp = now_iso()
        update = {
            **distrogrid_canonical_fields(release),
            "distrogrid_label_status": "approved", "distrogrid_label_approved_at": timestamp,
            "distrogrid_label_approved_by": user["id"], "distrogrid_quality_queue_at": timestamp,
            "status": "pending", "moderation_status": "PENDING", "updated_at": timestamp,
        }
        result = await db.releases.update_one(
            {"id": release_id, "distrogrid_tenant_id": user["tenant_id"], "status": "draft", "distrogrid_label_status": release.get("distrogrid_label_status")},
            {"$set": update, "$push": {"distrogrid_label_decisions": {"decision": "approve", "reason": "Bulk upload sent by the label", "actor": user["id"], "at": timestamp}}},
        )
        if not result.matched_count:
            await refund_portal_release(reservation)
            results.append({"release_id": release_id, "title": release.get("title"), "sent": False, "error": "The release changed; refresh and try again"})
            continue
        await audit(action="release.label_approve", actor=user["id"], tenant_id=user["tenant_id"], target=release_id, reason="Bulk upload", request_id=request.headers.get("x-request-id"))
        background_tasks.add_task(notify_release_lifecycle, user["tenant_id"], release_id, "approved", timestamp)
        background_tasks.add_task(ensure_release_presave, user["tenant_id"], release_id)
        results.append({"release_id": release_id, "title": release.get("title"), "sent": True})
    return {"sent": sum(1 for row in results if row["sent"]), "results": results}


# ---------------------------------------------------------------------------
# Pre-save pages. Each approved release gets a branded page on the label's
# portal. Fan sign-ups, Spotify library saves on release day, store-link
# discovery and "out now" emails run through TRB's pre-save worker.
# ---------------------------------------------------------------------------
PRESAVE_LINK_PLATFORMS = ("spotify", "apple_music", "youtube_music", "amazon_music", "deezer", "tidal", "soundcloud")


def _presave_module():
    # server.py imports and configures the pre-save module at start-up, either as
    # a package module or top-level, depending on how the app is launched.
    import sys
    for name in ("backend.presave_campaigns", "presave_campaigns"):
        module = sys.modules.get(name)
        if module is not None and getattr(module, "S", None) is not None:
            return module
    return None


def presave_page_url(tenant: dict, slug: str) -> str:
    return tenant_portal_url(tenant, f"p/{slug}")


def _presave_artwork(release: dict) -> str:
    module = _presave_module()
    if module:
        try:
            return module.S.get_release_public_artwork_url(release) or ""
        except Exception:
            pass
    return str(release.get("artwork_url") or "")


async def _presave_slug(release: dict) -> str:
    artist = (release.get("primary_artists") or ["release"])[0]
    base = re.sub(r"[^a-z0-9]+", "-", f"{artist} {release.get('title') or ''}".lower()).strip("-")[:56] or "release"
    for attempt in range(6):
        slug = base if attempt == 0 else f"{base}-{secrets.token_hex(2)}"
        if not await db.presave_campaigns.find_one({"slug": slug}, {"_id": 1}):
            return slug
    return f"{base}-{secrets.token_hex(4)}"


async def ensure_release_presave(tenant_id: str, release_id: str) -> Optional[dict]:
    """Create the release's pre-save page once; safe to call again."""
    existing = await db.presave_campaigns.find_one({"release_id": release_id, "distrogrid_tenant_id": tenant_id})
    if existing:
        return existing
    release = await db.releases.find_one({"id": release_id, "distrogrid_tenant_id": tenant_id})
    tenant = await db.distrogrid_tenants.find_one({"id": tenant_id})
    if not release or not tenant or release.get("distrogrid_environment") == "test":
        return None
    release_date = str(release.get("release_date") or "")[:10]
    if not _bulk_date(release_date):
        return None
    tracks = [track for track in (release.get("tracks") or []) if isinstance(track, dict)]
    branding = tenant.get("branding") or {}
    timestamp = now_iso()
    for _ in range(3):
        slug = await _presave_slug(release)
        campaign = {
            "id": str(uuid.uuid4()), "slug": slug, "owner_key": f"distrogrid:{tenant_id}",
            "owner_user_id": release.get("distrogrid_submitter_id"), "distrogrid_tenant_id": tenant_id,
            "release_id": release_id, "title": str(release.get("title") or "").strip(),
            "artist_name": ", ".join(str(name) for name in (release.get("primary_artists") or []) if str(name).strip()) or "Artist",
            "release_date": release_date, "upc": re.sub(r"\D", "", str(release.get("upc") or "")),
            "isrc": str((tracks[0] if len(tracks) == 1 else {}).get("isrc") or "").upper(),
            "artwork_url": _presave_artwork(release), "description": "", "platform_links": {},
            "active": True, "rights_confirmed": True, "public_page_url": presave_page_url(tenant, slug),
            "brand_name": branding.get("brand_name") or tenant.get("company_name") or "",
            "created_at": timestamp, "updated_at": timestamp,
        }
        try:
            await db.presave_campaigns.insert_one(campaign)
        except DuplicateKeyError:
            continue
        await db.releases.update_one({"id": release_id}, {"$set": {"pre_save_url": campaign["public_page_url"], "trb_presave_campaign_id": campaign["id"], "trb_presave_campaign_slug": slug}})
        return campaign
    return None


async def presave_stats(campaign: dict) -> dict:
    signups = db.presave_campaign_signups
    return {
        "fans": await signups.count_documents({"campaign_id": campaign["id"]}),
        "spotify_connected": await signups.count_documents({"campaign_id": campaign["id"], "refresh_token_encrypted": {"$exists": True}}),
        "spotify_saved": await signups.count_documents({"campaign_id": campaign["id"], "spotify_saved_at": {"$exists": True}}),
    }


async def presave_summary(campaign: dict, tenant: dict) -> dict:
    today = datetime.now(timezone.utc).date().isoformat()
    return {
        "id": campaign["id"], "slug": campaign["slug"], "release_id": campaign.get("release_id"), "title": campaign.get("title"),
        "artist_name": campaign.get("artist_name"), "release_date": campaign.get("release_date"), "artwork_url": campaign.get("artwork_url"),
        "description": campaign.get("description") or "", "active": bool(campaign.get("active")),
        "platform_links": campaign.get("platform_links") or {}, "url": presave_page_url(tenant, campaign["slug"]),
        "phase": "out_now" if campaign.get("release_date", "") <= today else "pre_save",
        **(await presave_stats(campaign)),
    }


@router.get("/tenant/presaves")
async def tenant_presaves(user=Depends(current_user)):
    require_tenant_permission(user, "releases:view")
    tenant = await db.distrogrid_tenants.find_one({"id": user["tenant_id"]}) or {}
    query: dict[str, Any] = {"distrogrid_tenant_id": user["tenant_id"]}
    if user.get("role") in ARTIST_ROLES:
        own = await db.releases.find({"distrogrid_tenant_id": user["tenant_id"], "distrogrid_submitter_id": user["id"]}, {"id": 1}).to_list(5000)
        query["release_id"] = {"$in": [row["id"] for row in own]}
    campaigns = await db.presave_campaigns.find(query, {"_id": 0}).sort("release_date", -1).to_list(500)
    data = [await presave_summary(campaign, tenant) for campaign in campaigns]
    linked = {row["release_id"] for row in data}
    eligible_query: dict[str, Any] = {"distrogrid_tenant_id": user["tenant_id"], "distrogrid_environment": {"$ne": "test"},
                                      "distrogrid_label_status": {"$in": ["approved", "migrated"]}}
    if user.get("role") in ARTIST_ROLES:
        eligible_query["distrogrid_submitter_id"] = user["id"]
    eligible = [
        {"release_id": release["id"], "title": release.get("title"), "artists": release.get("primary_artists") or [], "release_date": release.get("release_date")}
        for release in await db.releases.find(eligible_query, {"id": 1, "title": 1, "primary_artists": 1, "release_date": 1}).to_list(2000)
        if release.get("id") not in linked
    ]
    module = _presave_module()
    spotify_ready = bool(module and module.S.spotify_is_configured() and module.distrogrid_spotify_enabled())
    return {"data": data, "available_releases": eligible[:200], "spotify_ready": spotify_ready,
            "totals": {key: sum(row[key] for row in data) for key in ("fans", "spotify_connected", "spotify_saved")}}


class PresaveCreate(BaseModel):
    release_id: str = Field(min_length=1, max_length=120)


class PresaveUpdate(BaseModel):
    description: Optional[str] = Field(default=None, max_length=600)
    active: Optional[bool] = None
    platform_links: Optional[dict[str, str]] = None


@router.post("/tenant/presaves", status_code=201)
async def create_tenant_presave(payload: PresaveCreate, user=Depends(current_user)):
    require_tenant_permission(user, "releases:view")
    query = {"id": payload.release_id, "distrogrid_tenant_id": user["tenant_id"]}
    if user.get("role") in ARTIST_ROLES:
        query["distrogrid_submitter_id"] = user["id"]
    elif not has_tenant_permission(user, "releases:approve"):
        raise HTTPException(403, "Release approval permission required")
    release = await db.releases.find_one(query)
    if not release:
        raise HTTPException(404, "Release not found")
    if release.get("distrogrid_label_status") not in {"approved", "migrated"}:
        raise HTTPException(409, "A pre-save page is made once the label approves the release")
    campaign = await ensure_release_presave(user["tenant_id"], payload.release_id)
    if not campaign:
        raise HTTPException(422, "Add a release date before creating a pre-save page")
    tenant = await db.distrogrid_tenants.find_one({"id": user["tenant_id"]}) or {}
    return await presave_summary(campaign, tenant)


@router.patch("/tenant/presaves/{campaign_id}")
async def update_tenant_presave(campaign_id: str, payload: PresaveUpdate, request: Request, user=Depends(current_user)):
    require_label_staff(user)
    campaign = await db.presave_campaigns.find_one({"id": campaign_id, "distrogrid_tenant_id": user["tenant_id"]})
    if not campaign:
        raise HTTPException(404, "Pre-save page not found")
    changes: dict[str, Any] = {}
    if payload.description is not None:
        changes["description"] = payload.description.strip()
    if payload.active is not None:
        changes["active"] = payload.active
    if payload.platform_links is not None:
        module = _presave_module()
        links = {key: value.strip() for key, value in payload.platform_links.items() if key in PRESAVE_LINK_PLATFORMS and value and value.strip()}
        changes["platform_links"] = module.store_links(links) if module else links
    if changes:
        changes["updated_at"] = now_iso()
        await db.presave_campaigns.update_one({"id": campaign_id}, {"$set": changes})
        await audit(action="presave.updated", actor=user["id"], tenant_id=user["tenant_id"], target=campaign_id, after={key: value for key, value in changes.items() if key != "updated_at"}, request_id=request.headers.get("x-request-id"))
    tenant = await db.distrogrid_tenants.find_one({"id": user["tenant_id"]}) or {}
    return await presave_summary({**campaign, **changes}, tenant)


@router.get("/tenant/presaves/{campaign_id}/fans.csv")
async def tenant_presave_fans(campaign_id: str, user=Depends(current_user)):
    require_label_staff(user)
    campaign = await db.presave_campaigns.find_one({"id": campaign_id, "distrogrid_tenant_id": user["tenant_id"]})
    if not campaign:
        raise HTTPException(404, "Pre-save page not found")
    rows = await db.presave_campaign_signups.find({"campaign_id": campaign_id}, {"_id": 0}).sort("created_at", 1).to_list(None)
    out = io.StringIO()
    writer = csv.writer(out)
    writer.writerow(["email", "signed_up_at", "spotify_pre_save", "saved_on_spotify_at", "notify_on"])
    for row in rows:
        writer.writerow(csv_safe_row([row.get("email"), row.get("created_at"), "yes" if row.get("refresh_token_encrypted") else "no",
                         row.get("spotify_saved_at") or "", ", ".join(row.get("notification_platforms") or [])]))
    name = re.sub(r"[^a-z0-9-]+", "-", campaign.get("slug") or "fans")
    return Response(out.getvalue(), media_type="text/csv", headers={"Content-Disposition": f'attachment; filename="{name}-fans.csv"'})


async def public_presave_campaign(slug: str) -> tuple[dict, dict]:
    campaign = await db.presave_campaigns.find_one({"slug": slug.lower(), "active": True, "distrogrid_tenant_id": {"$exists": True}})
    tenant = await db.distrogrid_tenants.find_one({"id": (campaign or {}).get("distrogrid_tenant_id")}) if campaign else None
    if not campaign or not tenant or tenant.get("status") != "active":
        raise HTTPException(404, "This page isn’t available")
    return campaign, tenant


class PresaveFanSignup(BaseModel):
    email: EmailStr
    platforms: list[str] = Field(default_factory=list, max_length=10)


class PresaveSpotifyStart(BaseModel):
    email: EmailStr
    consent: bool = False


@router.get("/public/presave/{slug}")
async def public_presave(slug: str):
    campaign, tenant = await public_presave_campaign(slug)
    branding = tenant.get("branding") or {}
    today = datetime.now(timezone.utc).date().isoformat()
    upcoming = campaign.get("release_date", "") > today
    module = _presave_module()
    links = campaign.get("platform_links") or {}
    return {
        "slug": campaign["slug"], "title": campaign.get("title"), "artist_name": campaign.get("artist_name"),
        "release_date": campaign.get("release_date"), "artwork_url": campaign.get("artwork_url"),
        "description": campaign.get("description") or "", "platform_links": {key: links[key] for key in PRESAVE_LINK_PLATFORMS if links.get(key)},
        "phase": "pre_save" if upcoming else "out_now",
        "spotify_presave_available": bool(upcoming and module and module.S.spotify_is_configured() and not module.spotify_paused(campaign)),
        "brand": {"name": branding.get("brand_name") or tenant.get("company_name"), "logo_url": branding.get("logo_url"),
                  "primary_color": branding.get("primary_color"), "accent_color": branding.get("accent_color"),
                  "support_email": branding.get("support_email")},
        "url": presave_page_url(tenant, campaign["slug"]),
    }


@router.post("/public/presave/{slug}/signup")
async def public_presave_signup(slug: str, payload: PresaveFanSignup):
    campaign, _tenant = await public_presave_campaign(slug)
    platforms = [platform for platform in dict.fromkeys(payload.platforms) if platform in PRESAVE_LINK_PLATFORMS]
    email = str(payload.email).lower()
    update: dict[str, Any] = {"$setOnInsert": {"id": str(uuid.uuid4()), "campaign_id": campaign["id"], "email": email, "created_at": now_iso(), "source": "distrogrid"}}
    if platforms:
        update["$set"] = {"notification_platforms": platforms}
    await db.presave_campaign_signups.update_one({"campaign_id": campaign["id"], "email": email}, update, upsert=True)
    return {"message": "You’re on the list. We’ll email you the moment it’s out."}


@router.post("/public/presave/{slug}/spotify")
async def public_presave_spotify(slug: str, payload: PresaveSpotifyStart):
    campaign, _tenant = await public_presave_campaign(slug)
    module = _presave_module()
    if not module or module.spotify_paused(campaign):
        raise HTTPException(503, "Spotify pre-save is temporarily unavailable")
    return await module.campaign_spotify_start(campaign["slug"], module.SpotifyFanInput(email=payload.email, consent=payload.consent))


@router.get("/tenant/activity")
async def tenant_activity(limit: int = Query(100, ge=1, le=500), user=Depends(require_tenant_roles("owner", "admin"))):
    require_tenant_permission(user, "team:manage")
    await require_portal_feature(user, "audit_trail")
    rows = await db.distrogrid_audit_events.find({"tenant_id": user["tenant_id"]}).sort("created_at", -1).limit(limit).to_list(limit)
    # Summary only: omit internal before/after payloads, IPs and request metadata.
    return {"data": [{key: row.get(key) for key in ("id", "action", "actor", "target", "created_at")} for row in rows]}


@public_api.get("/catalog/export", response_class=Response, responses={200: {"description": "Tenant catalog CSV", "content": {"text/csv": {"schema": {"type": "string"}}}}})
async def api_catalog_export(principal=Depends(require_scope("releases:read", feature="catalog_export"))):
    rows = await db.releases.find({"distrogrid_tenant_id": principal["tenant"]["id"], "distrogrid_environment": principal["environment"]}).sort("id", 1).to_list(None)
    return catalog_csv(rows)


@public_api.get("/analytics/releases")
async def api_release_analytics(limit: int = Query(100, ge=1, le=500), after: Optional[str] = Query(None, max_length=100), principal=Depends(require_scope("analytics:read", feature="release_analytics"))):
    query = {"distrogrid_tenant_id": principal["tenant"]["id"], "distrogrid_environment": principal["environment"]}
    if after:
        query["id"] = {"$gt": after}
    rows = await db.releases.find(query).sort("id", 1).limit(limit + 1).to_list(limit + 1)
    page = rows[:limit]
    return {"data": [{"release_id": row["id"], "title": row.get("title"), "upc": row.get("upc"), "streams": int(float(row.get("streams") or 0)), "revenue": round(float(row.get("revenue") or 0), 2)} for row in page], "reporting": "Updated when usage reports are imported; delivery does not imply analytics are available.", "limit": limit, "next_cursor": page[-1]["id"] if len(rows) > limit else None}



@public_api.get("/usage")
async def api_usage_diagnostics(principal=Depends(require_scope("webhooks:manage", feature="usage_diagnostics"))):
    tenant = principal["tenant"]; plan = API_PLANS[tenant["api_plan"]]
    month = datetime.now(timezone.utc).strftime("%Y-%m")
    usage = await db.distrogrid_api_usage.find_one({"tenant_id": tenant["id"], "month": month}) or {}
    return {"month": month, "plan": tenant["api_plan"], "requests": int(usage.get("requests") or 0), "request_limit": plan["requests"], "requests_per_minute_per_key": plan["rpm"], "active_keys": await db.distrogrid_api_keys.count_documents({"tenant_id": tenant["id"], "status": "active"}), "key_limit": plan["keys"], "webhook_endpoints": await db.distrogrid_webhooks.count_documents({"tenant_id": tenant["id"], "status": "active"}), "webhook_limit": plan["webhooks"], "accounting": "Tenant monthly request usage and capacity include both test and live environments."}


@public_api.get("/analytics/streams")
async def api_stream_analytics(principal=Depends(require_scope("analytics:read"))):
    rows = await db.releases.find({"distrogrid_tenant_id": principal["tenant"]["id"], "distrogrid_environment": principal["environment"]}, {"streams": 1, "revenue": 1}).to_list(None)
    return {"total_streams": sum(int(float(row.get("streams") or 0)) for row in rows), "total_revenue": round(sum(float(row.get("revenue") or 0) for row in rows), 2), "reporting": "Updated when usage reports are imported; delivery does not imply analytics are available."}


@public_api.get("/bank/summary")
async def api_bank_summary(principal=Depends(require_scope("royalties:read"))):
    query = {"tenant_id": principal["tenant"]["id"], "environment": "test"} if principal["environment"] == "test" else {"tenant_id": principal["tenant"]["id"], "$or": [{"environment": "live"}, {"environment": {"$exists": False}}]}
    entries = await db.distrogrid_royalty_ledger.find(query).to_list(None)
    result = _bank_summary(entries)
    if principal["environment"] == "live":
        requests = await db.distrogrid_payout_requests.find({"tenant_id": principal["tenant"]["id"], "status": {"$nin": ["rejected", "cancelled", "failed"]}}).to_list(None)
        result["reserved_cents"] = sum(max(0, int(row.get("amount_cents") or 0)) for row in requests)
        result["available_cents"] = max(0, result["available_cents"] - result["reserved_cents"])
    return result


@public_api.get("/reference")
async def api_reference():
    return {"base_url": "https://distrogrid.therecordbase.com/api/v1", "documentation_url": "https://distrogrid.therecordbase.com/docs", "openapi": "/api/v1/openapi.json",
            "scopes": sorted(API_SCOPES), "metadata_fields": sorted(TRB_METADATA_FIELDS),
            "existing_codes": {"upc": "release.upc: digits only, 8/12/13/14 characters", "isrc": "tracks[].isrc"},
            "webhooks": {"events": ["release.moderation.completed", "delivery.status.changed"], "signature": "X-DistroGrid-Signature: sha256=HMAC_SHA256(secret, timestamp + '.' + raw_body)", "timestamp_header": "X-DistroGrid-Timestamp", "event_id_header": "X-DistroGrid-Event-Id", "maximum_attempts": 10, "retry_delays_seconds": [60, 120, 240, 480, 960, 1920, 3600, 3600, 3600], "test": "POST /webhooks/{id}/test", "deliveries": "GET /webhooks/{id}/deliveries", "retry": "POST /webhooks/{id}/deliveries/{event_id}/retry"}}


def validate_webhook_url(value: str) -> str:
    parsed = urlparse(value.strip())
    try:
        valid_port = parsed.port in (None, 443)
    except ValueError:
        valid_port = False
    if parsed.scheme != "https" or not parsed.hostname or parsed.username or parsed.password or not valid_port:
        raise HTTPException(400, "Webhook URL must be a public HTTPS address on port 443")
    try:
        addresses = socket.getaddrinfo(parsed.hostname, 443, type=socket.SOCK_STREAM)
        if not addresses or any(not ipaddress.ip_address(item[4][0]).is_global for item in addresses):
            raise ValueError("nonpublic address")
    except (OSError, ValueError):
        raise HTTPException(400, "Webhook host must resolve to public addresses")
    return parsed.geturl()


def webhook_cipher() -> AESGCM:
    secret = os.environ["JWT_SECRET"]
    return AESGCM(hashlib.sha256((secret + ":distrogrid-webhook").encode()).digest())


def protect_webhook_secret(secret: str) -> str:
    nonce = os.urandom(12)
    return urlsafe_b64encode(nonce + webhook_cipher().encrypt(nonce, secret.encode(), None)).decode()


def reveal_webhook_secret(value: str) -> str:
    encrypted = urlsafe_b64decode(value)
    return webhook_cipher().decrypt(encrypted[:12], encrypted[12:], None).decode()


async def create_webhook(tenant: dict, payload: WebhookCreate, actor: str) -> dict:
    if not tenant.get("api_plan"):
        raise HTTPException(403, "A DistroGrid API plan is required")
    plan = API_PLANS[tenant["api_plan"]]
    tenant_id = tenant["id"]
    if plan.get("webhooks") and await db.distrogrid_webhooks.count_documents({"tenant_id": tenant_id, "status": "active"}) >= plan["webhooks"]:
        raise HTTPException(409, "Webhook endpoint limit reached")
    url = validate_webhook_url(payload.url)
    secret = "dgwsec_" + secrets.token_urlsafe(32)
    environment = payload.environment or "test"
    record = {"id": str(uuid.uuid4()), "tenant_id": tenant_id, **payload.model_dump(), "environment": environment, "url": url,
              "events": sorted(set(payload.events)), "secret_encrypted": protect_webhook_secret(secret),
              "status": "active", "created_at": now_iso(), "last_delivery_at": None, "failure_count": 0}
    await db.distrogrid_webhooks.insert_one(record)
    await audit(action="webhook.created", actor=actor, tenant_id=tenant_id, target=record["id"], after={"url": url, "events": record["events"], "environment": environment})
    return {"webhook": json_safe(record), "signing_secret": secret, "warning": "The signing secret is shown once."}


async def disable_webhook(tenant_id: str, webhook_id: str, actor: str) -> dict:
    result = await db.distrogrid_webhooks.update_one(
        {"id": webhook_id, "tenant_id": tenant_id, "status": "active"},
        {"$set": {"status": "disabled", "disabled_at": now_iso()}},
    )
    if not result.matched_count:
        raise HTTPException(404, "Active webhook not found")
    await audit(action="webhook.disabled", actor=actor, tenant_id=tenant_id, target=webhook_id)
    return {"id": webhook_id, "status": "disabled"}


@router.get("/tenant/webhooks")
async def tenant_webhooks(user=Depends(current_user)):
    require_tenant_permission(user, "api:manage")
    rows = await db.distrogrid_webhooks.find({"tenant_id": user["tenant_id"]}).sort("created_at", -1).to_list(100)
    return {"data": [json_safe(row) for row in rows]}


@router.post("/tenant/webhooks", status_code=201)
async def tenant_create_webhook(payload: WebhookCreate, user=Depends(current_user)):
    require_tenant_permission(user, "api:manage")
    tenant = await db.distrogrid_tenants.find_one({"id": user["tenant_id"], "status": {"$in": ["active", "sandbox"]}})
    if not tenant:
        raise HTTPException(404, "Active tenant not found")
    return await create_webhook(tenant, payload, user["id"])


@router.delete("/tenant/webhooks/{webhook_id}")
async def tenant_disable_webhook(webhook_id: str, user=Depends(current_user)):
    require_tenant_permission(user, "api:manage")
    return await disable_webhook(user["tenant_id"], webhook_id, user["id"])


@public_api.get("/webhooks")
async def api_webhooks(principal=Depends(require_scope("webhooks:manage"))):
    rows = await db.distrogrid_webhooks.find({"tenant_id": principal["tenant"]["id"], "environment": principal["environment"]}).sort("created_at", -1).to_list(100)
    return {"data": [json_safe(row) for row in rows]}


@public_api.post("/webhooks", status_code=201)
async def api_create_webhook(payload: WebhookCreate, principal=Depends(require_scope("webhooks:manage"))):
    if payload.environment and payload.environment != principal["environment"]:
        raise HTTPException(403, "Webhook environment must match the API key")
    payload.environment = principal["environment"]
    return await create_webhook(principal["tenant"], payload, principal["key"]["id"])


@public_api.delete("/webhooks/{webhook_id}")
async def api_disable_webhook(webhook_id: str, principal=Depends(require_scope("webhooks:manage"))):
    hook = await db.distrogrid_webhooks.find_one({"id": webhook_id, "tenant_id": principal["tenant"]["id"], "environment": principal["environment"]})
    if not hook:
        raise HTTPException(404, "Webhook not found")
    return await disable_webhook(principal["tenant"]["id"], webhook_id, principal["key"]["id"])


class WebhookTestRequest(BaseModel):
    event: Literal["release.moderation.completed", "delivery.status.changed"] = "delivery.status.changed"
    release_id: Optional[str] = None


async def webhook_for_principal(webhook_id: str, tenant_id: str, environment: Optional[str] = None) -> dict:
    query = {"id": webhook_id, "tenant_id": tenant_id, "status": "active"}
    if environment:
        query["environment"] = environment
    hook = await db.distrogrid_webhooks.find_one(query)
    if not hook:
        raise HTTPException(404, "Active webhook not found in this environment")
    return hook


async def queue_webhook_test(hook: dict, payload: WebhookTestRequest, actor: str):
    if payload.event not in (hook.get("events") or []):
        raise HTTPException(422, "The endpoint is not subscribed to that event")
    release = None
    if payload.release_id:
        release = await db.releases.find_one({"id": payload.release_id, "distrogrid_tenant_id": hook["tenant_id"], "distrogrid_environment": hook["environment"]})
        if not release:
            raise HTTPException(404, "Release not found in this environment")
    data = webhook_event_snapshot(payload.event, release) if release else None
    if data is None:
        data = {"release_id": payload.release_id or "example_release", "status": "CLEARED" if payload.event == "release.moderation.completed" else "submitted", "release_status": "pending", "export_status": "submitted", "upc": None, "tracks": [{"track_number": 1, "isrc": None}], "stores": {}, "dsp_links": {}}
    event_id = str(uuid.uuid4())
    event = {"id": event_id, "type": payload.event, "created_at": now_iso(), "environment": hook["environment"], "test": True, "data": data}
    await db.distrogrid_webhook_outbox.insert_one({"_id": event_id, "id": event_id, "tenant_id": hook["tenant_id"], "webhook_id": hook["id"], "event": event, "attempts": 0, "next_attempt_at": now_iso(), "status": "pending"})
    await audit(action="webhook.test_queued", actor=actor, tenant_id=hook["tenant_id"], target=event_id)
    return {"event_id": event_id, "status": "pending", "event": event}


async def webhook_deliveries(hook: dict, limit: int) -> dict:
    rows = await db.distrogrid_webhook_outbox.find({"tenant_id": hook["tenant_id"], "webhook_id": hook["id"]}).sort("event.created_at", -1).limit(limit).to_list(limit)
    return {"data": [json_safe(row) for row in rows]}


async def retry_webhook_delivery(hook: dict, event_id: str, actor: str):
    result = await db.distrogrid_webhook_outbox.update_one(
        {"id": event_id, "tenant_id": hook["tenant_id"], "webhook_id": hook["id"], "status": "failed"},
        {"$set": {"status": "pending", "attempts": 0, "next_attempt_at": now_iso(), "retried_by": actor, "retried_at": now_iso()}},
    )
    if not result.matched_count:
        raise HTTPException(409, "Only a failed event from this endpoint can be retried")
    await audit(action="webhook.delivery_retried", actor=actor, tenant_id=hook["tenant_id"], target=event_id)
    return {"event_id": event_id, "status": "pending"}


@router.post("/tenant/webhooks/{webhook_id}/test", status_code=202)
async def tenant_test_webhook(webhook_id: str, payload: WebhookTestRequest, user=Depends(current_user)):
    require_tenant_permission(user, "api:manage")
    hook = await webhook_for_principal(webhook_id, user["tenant_id"])
    return await queue_webhook_test(hook, payload, user["id"])


@router.get("/tenant/webhooks/{webhook_id}/deliveries")
async def tenant_webhook_deliveries(webhook_id: str, limit: int = Query(50, ge=1, le=100), user=Depends(current_user)):
    require_tenant_permission(user, "api:manage")
    return await webhook_deliveries(await webhook_for_principal(webhook_id, user["tenant_id"]), limit)


@router.post("/tenant/webhooks/{webhook_id}/deliveries/{event_id}/retry", status_code=202)
async def tenant_retry_webhook(webhook_id: str, event_id: str, user=Depends(current_user)):
    require_tenant_permission(user, "api:manage")
    hook = await webhook_for_principal(webhook_id, user["tenant_id"])
    return await retry_webhook_delivery(hook, event_id, user["id"])


@public_api.post("/webhooks/{webhook_id}/test", status_code=202)
async def api_test_webhook(webhook_id: str, payload: WebhookTestRequest, principal=Depends(require_scope("webhooks:manage"))):
    hook = await webhook_for_principal(webhook_id, principal["tenant"]["id"], principal["environment"])
    return await queue_webhook_test(hook, payload, principal["key"]["id"])


@public_api.get("/webhooks/{webhook_id}/deliveries")
async def api_webhook_deliveries(webhook_id: str, limit: int = Query(50, ge=1, le=100), principal=Depends(require_scope("webhooks:manage"))):
    hook = await webhook_for_principal(webhook_id, principal["tenant"]["id"], principal["environment"])
    return await webhook_deliveries(hook, limit)


@public_api.post("/webhooks/{webhook_id}/deliveries/{event_id}/retry", status_code=202)
async def api_retry_webhook(webhook_id: str, event_id: str, principal=Depends(require_scope("webhooks:manage"))):
    hook = await webhook_for_principal(webhook_id, principal["tenant"]["id"], principal["environment"])
    return await retry_webhook_delivery(hook, event_id, principal["key"]["id"])


@public_api.get("/openapi.json")
async def developer_openapi(request: Request):
    from fastapi.openapi.utils import get_openapi
    schema = get_openapi(title="DistroGrid API", version="1.0.0", routes=public_api.routes)
    schema["paths"] = {path.replace("/api/distrogrid/v1", "/api/v1", 1): definition for path, definition in schema["paths"].items()}
    schema["servers"] = [{"url": "https://distrogrid.therecordbase.com"}]
    schema.setdefault("components", {}).setdefault("securitySchemes", {})["DistroGridKey"] = {"type": "http", "scheme": "bearer", "description": "dg_test_* or dg_live_* API key"}
    for route in public_api.routes:
        definition = schema["paths"].get(route.path.replace("/api/distrogrid/v1", "/api/v1", 1), {})
        scopes = sorted({scope for dependency in route.dependant.dependencies if (scope := getattr(dependency.call, "distrogrid_scope", None))})
        for method in route.methods:
            operation = definition.get(method.lower())
            if operation is None:
                continue
            operation["security"] = [{"DistroGridKey": []}] if scopes else []
            operation["x-required-scopes"] = scopes
            operation["x-required-features"] = sorted({feature for dependency in route.dependant.dependencies if (feature := getattr(dependency.call, "distrogrid_feature", None))})
            for parameter in operation.get("parameters", []):
                if (scopes and parameter.get("name", "").lower() == "authorization") or (parameter.get("name", "").lower() == "idempotency-key" and route.path.endswith(("/releases", "/submit"))):
                    parameter["required"] = True
    for name in ("ReleaseCreate", "ReleaseUpdate"):
        model = schema.get("components", {}).get("schemas", {}).get(name, {})
        metadata = model.get("properties", {}).get("metadata", {})
        metadata["description"] = "TRB uploader metadata. Supported fields: " + ", ".join(sorted(TRB_METADATA_FIELDS))
        metadata["x-supported-fields"] = sorted(TRB_METADATA_FIELDS)
    return schema


def delivery_snapshot(release: dict) -> dict:
    candidates = [release.get("delivery_status"), release.get("automated_delivery_status"), release.get("toolost_production_export_status")]
    status = next((str(value) for value in candidates if value and value != "not_submitted"), "not_submitted")
    if release.get("status") in {"distributed", "live"}:
        status = "live"
    elif release.get("status") in {"delivered", "delivering"}:
        status = release["status"]
    return {"release_id": release["id"], "status": status, "release_status": release.get("status"),
            "export_status": release.get("toolost_production_export_status") or "",
            "stores": release.get("store_delivery_statuses") or release.get("delivery_stores") or {},
            "upc": release.get("upc"), "tracks": [{"track_number": index + 1, "isrc": track.get("isrc")} for index, track in enumerate(release.get("tracks") or []) if isinstance(track, dict)],
            "dsp_links": release.get("dsp_links") or release.get("store_links") or {}}

def webhook_event_snapshot(event_type: str, release: dict) -> Optional[dict]:
    if event_type == "release.moderation.completed":
        status = str(release.get("moderation_status") or "").upper()
        if status not in {"CLEARED", "FLAGGED", "FAILED", "APPROVED", "REJECTED"}:
            return None
        return {"release_id": release["id"], "status": status,
                "reason": release.get("moderation_reason"), "release_status": release.get("status")}
    if event_type == "delivery.status.changed":
        snapshot = delivery_snapshot(release)
        return snapshot if snapshot["status"] != "not_submitted" else None
    return None


async def scan_webhook_events() -> None:
    """Queue changed states after endpoint creation; never send sandbox events to live hooks."""
    hooks = await db.distrogrid_webhooks.find({"status": "active", "secret_encrypted": {"$exists": True}}).to_list(1000)
    for hook in hooks:
        tenant = await db.distrogrid_tenants.find_one({"id": hook["tenant_id"], "status": {"$in": ["active", "sandbox"]}})
        if not tenant or (hook["environment"] == "live" and tenant.get("status") != "active"):
            continue
        releases = db.releases.find({"distrogrid_tenant_id": hook["tenant_id"],
                                     "distrogrid_environment": hook["environment"],
                                     "updated_at": {"$gt": hook["created_at"]}})
        async for release in releases:
            for event_type in hook.get("events") or []:
                snapshot = webhook_event_snapshot(event_type, release)
                if snapshot is None:
                    continue
                state_id = f"{hook['id']}:{release['id']}:{event_type}"
                state = await db.distrogrid_webhook_states.find_one({"_id": state_id})
                if state and state.get("snapshot") == snapshot:
                    continue
                event_id = hashlib.sha256(f"{state_id}:{json.dumps(snapshot, sort_keys=True, default=str)}:{release.get('updated_at')}".encode()).hexdigest()
                event = {"id": event_id, "type": event_type, "created_at": now_iso(),
                         "environment": hook["environment"], "data": snapshot}
                try:
                    await db.distrogrid_webhook_outbox.insert_one(
                        {"_id": event_id, "id": event_id, "tenant_id": hook["tenant_id"],
                         "webhook_id": hook["id"], "event": event, "attempts": 0,
                         "next_attempt_at": now_iso(), "status": "pending"})
                except DuplicateKeyError:
                    pass
                await db.distrogrid_webhook_states.update_one(
                    {"_id": state_id}, {"$set": {"snapshot": snapshot, "updated_at": now_iso()}}, upsert=True)


async def process_webhook_outbox() -> None:
    stale_before = (datetime.now(timezone.utc) - timedelta(minutes=2)).isoformat()
    await db.distrogrid_webhook_outbox.update_many(
        {"status": "processing", "processing_at": {"$lt": stale_before}},
        {"$set": {"status": "pending", "next_attempt_at": now_iso()}},
    )
    due = await db.distrogrid_webhook_outbox.find(
        {"status": "pending", "next_attempt_at": {"$lte": now_iso()}}
    ).sort("next_attempt_at", 1).to_list(30)
    for item in due:
        tenant = await db.distrogrid_tenants.find_one({"id": item["tenant_id"], "status": {"$in": ["active", "sandbox"]}})
        if not tenant or (item.get("event", {}).get("environment") == "live" and tenant.get("status") != "active"):
            continue
        claimed = await db.distrogrid_webhook_outbox.find_one_and_update(
            {"_id": item["_id"], "status": "pending"},
            {"$set": {"status": "processing", "processing_at": now_iso()}}, return_document=ReturnDocument.AFTER)
        if not claimed:
            continue
        hook = await db.distrogrid_webhooks.find_one({"id": item["webhook_id"], "status": "active"})
        if not hook:
            await db.distrogrid_webhook_outbox.update_one({"_id": item["_id"]}, {"$set": {"status": "disabled"}})
            continue
        try:
            url = validate_webhook_url(hook["url"])
            body = json.dumps(item["event"], separators=(",", ":"), sort_keys=True).encode()
            timestamp = str(int(time.time()))
            signed = timestamp.encode() + b"." + body
            signature = hmac.new(reveal_webhook_secret(hook["secret_encrypted"]).encode(), signed, hashlib.sha256).hexdigest()
            response = await asyncio.to_thread(
                requests.post, url, data=body, timeout=8, allow_redirects=False,
                headers={"Content-Type": "application/json", "X-DistroGrid-Event-Id": item["id"],
                         "X-DistroGrid-Timestamp": timestamp, "X-DistroGrid-Signature": f"sha256={signature}"},
            )
            if not 200 <= response.status_code < 300:
                raise ValueError(f"HTTP {response.status_code}")
            delivered_at = now_iso()
            await db.distrogrid_webhook_outbox.update_one({"_id": item["_id"]}, {"$set": {"status": "delivered", "delivered_at": delivered_at, "attempts": int(item.get("attempts") or 0) + 1}})
            await db.distrogrid_webhooks.update_one({"id": hook["id"]}, {"$set": {"last_delivery_at": delivered_at, "failure_count": 0}})
        except Exception as exc:
            attempts = int(item.get("attempts") or 0) + 1
            next_at = (datetime.now(timezone.utc) + timedelta(seconds=min(3600, 30 * (2 ** min(attempts, 7))))).isoformat()
            await db.distrogrid_webhook_outbox.update_one(
                {"_id": item["_id"]}, {"$set": {"status": "failed" if attempts >= 10 else "pending",
                                                "next_attempt_at": next_at, "last_error": str(exc)[:240]}, "$inc": {"attempts": 1}})
            await db.distrogrid_webhooks.update_one({"id": hook["id"]}, {"$inc": {"failure_count": 1}})


# ---------------------------------------------------------------------------
# Stripe subscription billing for DistroGrid labels.
#
# Prices are created in Stripe from PORTAL_PLANS / API_PLANS using stable
# lookup keys, so changing a plan price in code moves the lookup key to a new
# Stripe price on the next provision (existing subscribers keep their price
# until an admin changes their plan).  Subscription state is written by the
# signed webhook and refreshed on demand, so the admin panel never depends on a
# single delivered event.
# ---------------------------------------------------------------------------
DISTROGRID_PUBLIC_ORIGIN = os.environ.get("DISTROGRID_PUBLIC_ORIGIN", "https://distrogrid.therecordbase.com").rstrip("/")
STRIPE_WEBHOOK_EVENTS = [
    "checkout.session.completed", "customer.subscription.created", "customer.subscription.updated",
    "customer.subscription.deleted", "invoice.paid", "invoice.payment_failed",
]
LIVE_SUBSCRIPTION_STATUSES = {"active", "trialing", "past_due", "unpaid", "incomplete"}


class BillingCheckoutRequest(BaseModel):
    billing_cycle: Literal["monthly", "annual"] = "monthly"


class AdminBillingPlanChange(BaseModel):
    portal_plan: Optional[Literal["starter", "pro", "scale", "enterprise"]] = None
    api_plan: Optional[Literal["launch", "growth", "scale", "enterprise"]] = None
    billing_cycle: Literal["monthly", "annual"] = "monthly"
    reason: str = Field(min_length=3, max_length=1000)


class AdminBillingCancel(BaseModel):
    at_period_end: bool = True
    reason: str = Field(min_length=3, max_length=1000)


class AdminBillingUpdate(BaseModel):
    billing_email: Optional[EmailStr] = None
    billing_exempt: Optional[bool] = None
    reason: str = Field(min_length=3, max_length=1000)


def _stripe_key() -> str:
    key = stripe.api_key or os.environ.get("STRIPE_API_KEY") or ""
    if key and not stripe.api_key:
        stripe.api_key = key
    return key


def _stripe_mode() -> Optional[str]:
    key = _stripe_key()
    if not key:
        return None
    return "live" if "_live_" in key else "test"


async def _stripe(call, **params):
    if not _stripe_key():
        raise HTTPException(503, "Stripe is not configured on the server. Set STRIPE_API_KEY.")
    try:
        return await asyncio.to_thread(call, **params)
    except stripe.StripeError as exc:
        message = getattr(exc, "user_message", None) or str(exc) or "Stripe rejected the request"
        raise HTTPException(502, f"Stripe: {message}") from exc


def plan_price_cents(product: str, plan_key: Optional[str], cycle: str) -> Optional[int]:
    plans = PORTAL_PLANS if product == "portal" else API_PLANS
    plan = plans.get(plan_key or "") or {}
    amount = plan.get("annual" if cycle == "annual" else "monthly")
    return None if amount is None else int(round(float(amount) * 100))


def stripe_lookup_key(product: str, plan_key: str, cycle: str) -> str:
    return f"distrogrid_{product}_{plan_key}_{cycle}"


def monthly_value_cents(tenant: dict) -> int:
    """Monthly recurring revenue for one tenant at list price."""
    if tenant.get("billing_exempt") or tenant.get("subscription_status") not in {"active", "trialing", "past_due"}:
        return 0
    cycle = tenant.get("billing_cycle") or "monthly"
    total = 0
    for product, key in (("portal", tenant.get("portal_plan")), ("api", tenant.get("api_plan"))):
        cents = plan_price_cents(product, key, cycle)
        if cents:
            total += cents if cycle == "monthly" else round(cents / 12)
    return total


async def _stripe_settings() -> dict:
    return await db.distrogrid_settings.find_one({"_id": "stripe"}) or {}


async def ensure_stripe_price(product: str, plan_key: str, cycle: str) -> str:
    cents = plan_price_cents(product, plan_key, cycle)
    if cents is None:
        raise HTTPException(409, "Enterprise pricing is arranged directly with The Record Base")
    key = stripe_lookup_key(product, plan_key, cycle)
    found = await _stripe(stripe.Price.list, lookup_keys=[key], active=True, limit=1)
    existing = (found.get("data") or [None])[0]
    if existing and existing.get("unit_amount") == cents and existing.get("currency") == "usd":
        return existing["id"]
    plan = (PORTAL_PLANS if product == "portal" else API_PLANS)[plan_key]
    product_slot = f"{product}_{plan_key}"
    product_id = ((await _stripe_settings()).get("products") or {}).get(product_slot)
    for attempt in range(2):
        if not product_id:
            created = await _stripe(stripe.Product.create, name=f"DistroGrid {plan['name']}{' portal' if product == 'portal' else ''}",
                                    metadata={"distrogrid_product": product, "distrogrid_plan": plan_key})
            product_id = created["id"]
            await db.distrogrid_settings.update_one({"_id": "stripe"}, {"$set": {f"products.{product_slot}": product_id}}, upsert=True)
        try:
            price = await _stripe(stripe.Price.create, product=product_id, currency="usd", unit_amount=cents,
                                  recurring={"interval": "year" if cycle == "annual" else "month"},
                                  lookup_key=key, transfer_lookup_key=True,
                                  metadata={"distrogrid_product": product, "distrogrid_plan": plan_key, "billing_cycle": cycle})
            return price["id"]
        except HTTPException:
            if attempt:
                raise
            product_id = None  # The stored product was removed in Stripe; create a fresh one.
    raise HTTPException(502, "Stripe price could not be created")


async def ensure_stripe_customer(tenant: dict) -> str:
    if tenant.get("stripe_customer_id"):
        return tenant["stripe_customer_id"]
    owner = await db.distrogrid_users.find_one({"tenant_id": tenant["id"], "role": "owner", "status": "active"}) or {}
    email = tenant.get("billing_email") or owner.get("email")
    customer = await _stripe(stripe.Customer.create, name=tenant.get("company_name"), email=email,
                             metadata={"distrogrid_tenant_id": tenant["id"]})
    await db.distrogrid_tenants.update_one({"id": tenant["id"]}, {"$set": {"stripe_customer_id": customer["id"], "billing_email": email, "updated_at": now_iso()}})
    tenant["stripe_customer_id"] = customer["id"]
    return customer["id"]


async def subscription_line_items(tenant: dict, cycle: str) -> list[dict]:
    items = []
    for product, key in (("portal", tenant.get("portal_plan")), ("api", tenant.get("api_plan"))):
        if key and plan_price_cents(product, key, cycle) is not None:
            items.append({"price": await ensure_stripe_price(product, key, cycle), "quantity": 1})
    if not items:
        raise HTTPException(409, "This account has no self-serve plan to bill. Enterprise billing is arranged directly with The Record Base.")
    return items


def tenant_billing_url(tenant: dict) -> str:
    domain = tenant.get("primary_domain")
    verified = {item.get("hostname") for item in (tenant.get("domains") or []) if item.get("status") == "verified"}
    if domain and domain in verified:
        return f"https://{domain}/admin/workspace/billing"
    if tenant.get("portal_slug"):
        return f"{DISTROGRID_PUBLIC_ORIGIN}/{tenant['portal_slug']}/admin/workspace/billing"
    return f"{DISTROGRID_PUBLIC_ORIGIN}/admin/workspace/billing"


async def create_billing_checkout(tenant: dict, cycle: str) -> str:
    if tenant.get("stripe_subscription_id") and tenant.get("subscription_status") in LIVE_SUBSCRIPTION_STATUSES:
        raise HTTPException(409, "This account already has a subscription. Use Manage billing to change cards or invoices.")
    customer = await ensure_stripe_customer(tenant)
    items = await subscription_line_items(tenant, cycle)
    base = tenant_billing_url(tenant)
    metadata = {"distrogrid_tenant_id": tenant["id"], "billing_cycle": cycle}
    session = await _stripe(stripe.checkout.Session.create, mode="subscription", customer=customer, line_items=items,
                            success_url=f"{base}?billing=success", cancel_url=f"{base}?billing=cancelled",
                            client_reference_id=tenant["id"], metadata=metadata, subscription_data={"metadata": metadata},
                            allow_promotion_codes=True)
    await db.distrogrid_tenants.update_one({"id": tenant["id"]}, {"$set": {"billing_cycle": cycle, "updated_at": now_iso()}})
    return session["url"]


def _iso_from_unix(value: Any) -> Optional[str]:
    try:
        return datetime.fromtimestamp(int(value), tz=timezone.utc).isoformat() if value else None
    except (TypeError, ValueError):
        return None


async def sync_tenant_subscription(tenant: dict) -> dict:
    subscription = None
    if tenant.get("stripe_subscription_id"):
        try:
            subscription = await _stripe(stripe.Subscription.retrieve, id=tenant["stripe_subscription_id"])
        except HTTPException:
            subscription = None
    if not subscription and tenant.get("stripe_customer_id"):
        listing = await _stripe(stripe.Subscription.list, customer=tenant["stripe_customer_id"], status="all", limit=1)
        subscription = (listing.get("data") or [None])[0]
    update: dict[str, Any] = {"billing_synced_at": now_iso()}
    if subscription:
        items = ((subscription.get("items") or {}).get("data") or [{}])
        first = items[0] or {}
        interval = ((first.get("price") or {}).get("recurring") or {}).get("interval")
        update.update({
            "stripe_subscription_id": subscription["id"], "subscription_status": subscription.get("status"),
            "cancel_at_period_end": bool(subscription.get("cancel_at_period_end")),
            "current_period_end": _iso_from_unix(subscription.get("current_period_end") or first.get("current_period_end")),
            "billing_cycle": "annual" if interval == "year" else "monthly" if interval == "month" else tenant.get("billing_cycle"),
        })
    await db.distrogrid_tenants.update_one({"id": tenant["id"]}, {"$set": update})
    return {**tenant, **update}


async def tenant_invoices(tenant: dict, limit: int = 12) -> list[dict]:
    if not tenant.get("stripe_customer_id"):
        return []
    listing = await _stripe(stripe.Invoice.list, customer=tenant["stripe_customer_id"], limit=limit)
    return [{
        "id": row.get("id"), "number": row.get("number"), "status": row.get("status"), "currency": row.get("currency"),
        "amount_due": row.get("amount_due"), "amount_paid": row.get("amount_paid"), "created": _iso_from_unix(row.get("created")),
        "hosted_invoice_url": row.get("hosted_invoice_url"), "invoice_pdf": row.get("invoice_pdf"),
    } for row in (listing.get("data") or [])]


def billing_view(tenant: dict) -> dict:
    return {key: tenant.get(key) for key in (
        "portal_plan", "api_plan", "billing_cycle", "subscription_status", "current_period_end", "cancel_at_period_end",
        "billing_email", "billing_exempt", "stripe_customer_id", "stripe_subscription_id", "billing_synced_at",
    )} | {"monthly_value_cents": monthly_value_cents(tenant)}


def plan_prices_view(tenant: dict) -> dict:
    return {cycle: {
        "portal": plan_price_cents("portal", tenant.get("portal_plan"), cycle),
        "api": plan_price_cents("api", tenant.get("api_plan"), cycle),
    } for cycle in ("monthly", "annual")}


@router.get("/tenant/billing")
async def tenant_billing(user=Depends(current_user)):
    require_tenant_permission(user, "billing:view")
    tenant = await db.distrogrid_tenants.find_one({"id": user["tenant_id"]})
    if not tenant:
        raise HTTPException(404, "DistroGrid tenant not found")
    sync_error = None; invoices: list[dict] = []
    if _stripe_key() and tenant.get("stripe_customer_id"):
        try:
            tenant = await sync_tenant_subscription(tenant)
            invoices = await tenant_invoices(tenant)
        except HTTPException as exc:
            sync_error = exc.detail
    return {**billing_view(tenant), "prices": plan_prices_view(tenant), "invoices": invoices, "stripe_ready": bool(_stripe_key()),
            "can_manage": user.get("role") in {"owner", "admin"}, "sync_error": sync_error,
            "plan_options": portal_plan_options(), "usage": await tenant_plan_usage(tenant),
            "can_change_plan": tenant.get("portal_plan") in SELF_SERVE_PORTAL_PLANS and not tenant.get("billing_exempt")}


@router.post("/tenant/billing/checkout")
async def tenant_billing_checkout(payload: BillingCheckoutRequest, request: Request, user=Depends(require_tenant_roles("owner", "admin"))):
    tenant = await db.distrogrid_tenants.find_one({"id": user["tenant_id"]})
    if not tenant:
        raise HTTPException(404, "DistroGrid tenant not found")
    if tenant.get("billing_exempt"):
        raise HTTPException(409, "Billing for this account is handled directly by The Record Base")
    url = await create_billing_checkout(tenant, payload.billing_cycle)
    await audit(action="billing.checkout_started", actor=user["id"], tenant_id=tenant["id"], after={"billing_cycle": payload.billing_cycle}, request_id=request.headers.get("x-request-id"))
    return {"url": url}


@router.post("/tenant/billing/portal")
async def tenant_billing_portal(user=Depends(require_tenant_roles("owner", "admin"))):
    tenant = await db.distrogrid_tenants.find_one({"id": user["tenant_id"]})
    if not tenant or not tenant.get("stripe_customer_id"):
        raise HTTPException(409, "Start a subscription before managing billing")
    session = await _stripe(stripe.billing_portal.Session.create, customer=tenant["stripe_customer_id"], return_url=tenant_billing_url(tenant))
    return {"url": session["url"]}


SELF_SERVE_PORTAL_PLANS = ("starter", "pro", "scale")
PLAN_CHANGE_STATUSES = {"active", "trialing"}


class TenantPlanChange(BaseModel):
    portal_plan: Literal["starter", "pro", "scale"]
    billing_cycle: Literal["monthly", "annual"]


async def tenant_plan_usage(tenant: dict) -> dict:
    tenant_id = tenant["id"]
    return {
        "artists": await db.distrogrid_artists.count_documents({"tenant_id": tenant_id, "status": {"$ne": "inactive"}}),
        "staff": await db.distrogrid_users.count_documents({"tenant_id": tenant_id, "role": {"$in": list(STAFF_ROLES)}, "status": "active"}),
        "releases_this_year": await portal_releases_used(tenant_id),
    }


def portal_plan_options() -> list[dict]:
    return [{
        "key": key, "name": PORTAL_PLANS[key]["name"],
        "prices": {cycle: plan_price_cents("portal", key, cycle) for cycle in ("monthly", "annual")},
        "limits": {"artists": PORTAL_PLANS[key].get("artists"), "staff": PORTAL_PLANS[key].get("staff"), "releases_per_year": PORTAL_PLANS[key].get("submissions")},
    } for key in SELF_SERVE_PORTAL_PLANS]


def plan_downgrade_blockers(tenant: dict, plan_key: str, usage: dict) -> list[str]:
    """What must be removed before moving to a smaller plan."""
    plan = PORTAL_PLANS[plan_key]; name = plan["name"]; problems = []
    artists = tenant.get("artist_limit") if tenant.get("artist_limit") is not None else plan.get("artists")
    if artists is not None and usage["artists"] > artists:
        problems.append(f"{name} allows {artists:,} active artists and you have {usage['artists']:,}. Deactivate {usage['artists'] - artists:,} first.")
    if plan.get("staff") is not None and usage["staff"] > plan["staff"]:
        problems.append(f"{name} allows {plan['staff']:,} staff accounts and you have {usage['staff']:,}. Remove {usage['staff'] - plan['staff']:,} first.")
    releases = tenant.get("release_limit") if tenant.get("release_limit") is not None else plan.get("submissions")
    if releases is not None and usage["releases_this_year"] > releases:
        problems.append(f"{name} includes {releases:,} releases a year and you've already sent {usage['releases_this_year']:,} this year.")
    return problems


@router.post("/tenant/billing/plan")
async def tenant_billing_change_plan(payload: TenantPlanChange, request: Request, user=Depends(require_tenant_roles("owner", "admin"))):
    """Self-serve upgrade or downgrade between Starter, Pro and Scale.

    Upgrades are charged now (prorated) and only apply if the card pays;
    downgrades take effect now and the unused time is credited on the next invoice.
    """
    tenant = await db.distrogrid_tenants.find_one({"id": user["tenant_id"]})
    if not tenant:
        raise HTTPException(404, "DistroGrid tenant not found")
    if tenant.get("billing_exempt"):
        raise HTTPException(409, "Billing for this account is handled directly by The Record Base")
    current_plan = tenant.get("portal_plan")
    if current_plan not in SELF_SERVE_PORTAL_PLANS:
        raise HTTPException(409, "Enterprise plans are changed by The Record Base. Contact your TRB representative.")
    current_cycle = tenant.get("billing_cycle") or "monthly"
    if payload.portal_plan == current_plan and payload.billing_cycle == current_cycle:
        raise HTTPException(409, "You're already on this plan")
    live = bool(tenant.get("stripe_subscription_id")) and tenant.get("subscription_status") in LIVE_SUBSCRIPTION_STATUSES
    if live and tenant.get("subscription_status") not in PLAN_CHANGE_STATUSES:
        raise HTTPException(409, "Update your payment method before changing plans")
    usage = await tenant_plan_usage(tenant)
    blockers = plan_downgrade_blockers(tenant, payload.portal_plan, usage)
    if blockers:
        raise HTTPException(409, " ".join(blockers))
    changed = {**tenant, "portal_plan": payload.portal_plan}
    old_value = (plan_price_cents("portal", current_plan, current_cycle) or 0) * (12 if current_cycle == "monthly" else 1)
    new_value = (plan_price_cents("portal", payload.portal_plan, payload.billing_cycle) or 0) * (12 if payload.billing_cycle == "monthly" else 1)
    upgrade = new_value > old_value
    if live:
        items = await subscription_line_items(changed, payload.billing_cycle)
        subscription = await _stripe(stripe.Subscription.retrieve, id=tenant["stripe_subscription_id"])
        removed = [{"id": item["id"], "deleted": True} for item in ((subscription.get("items") or {}).get("data") or [])]
        # Stripe bills right away when the interval changes, so treat that like an upgrade:
        # charge now and leave the subscription untouched if the card is declined.
        charge_now = upgrade or payload.billing_cycle != current_cycle
        extra = {"proration_behavior": "always_invoice", "payment_behavior": "error_if_incomplete"} if charge_now else {"proration_behavior": "create_prorations"}
        await _stripe(stripe.Subscription.modify, id=tenant["stripe_subscription_id"], items=[*removed, *items], **extra)
    update = {"portal_plan": payload.portal_plan, "billing_cycle": payload.billing_cycle, "updated_at": now_iso()}
    await db.distrogrid_tenants.update_one({"id": tenant["id"]}, {"$set": update})
    tenant = {**tenant, **update}
    if live:
        tenant = await sync_tenant_subscription(tenant)
    await audit(action="billing.plan_changed", actor=user["id"], tenant_id=tenant["id"],
                before={"portal_plan": current_plan, "billing_cycle": current_cycle}, after=update, request_id=request.headers.get("x-request-id"))
    return {**billing_view(tenant), "prices": plan_prices_view(tenant), "entitlements": tenant_entitlements(tenant), "upgrade": upgrade}


class TenantBillingCancel(BaseModel):
    reason: Optional[str] = Field(default=None, max_length=1000)


@router.post("/tenant/billing/cancel")
async def tenant_billing_cancel(payload: TenantBillingCancel, request: Request, user=Depends(require_tenant_roles("owner", "admin"))):
    """Cancel at the end of the paid period; the portal stays open until then."""
    tenant = await db.distrogrid_tenants.find_one({"id": user["tenant_id"]})
    if not tenant or not tenant.get("stripe_subscription_id") or tenant.get("subscription_status") in {None, "canceled", "incomplete_expired"}:
        raise HTTPException(409, "There is no active subscription to cancel")
    if tenant.get("billing_exempt"):
        raise HTTPException(409, "Billing for this account is handled directly by The Record Base")
    extra = {"cancellation_details": {"comment": payload.reason[:500]}} if payload.reason else {}
    await _stripe(stripe.Subscription.modify, id=tenant["stripe_subscription_id"], cancel_at_period_end=True, **extra)
    tenant = await sync_tenant_subscription(tenant)
    await audit(action="billing.subscription_cancelled", actor=user["id"], tenant_id=tenant["id"], after={"at_period_end": True}, reason=payload.reason, request_id=request.headers.get("x-request-id"))
    return billing_view(tenant)


@router.post("/tenant/billing/resume")
async def tenant_billing_resume(request: Request, user=Depends(require_tenant_roles("owner", "admin"))):
    tenant = await db.distrogrid_tenants.find_one({"id": user["tenant_id"]})
    if not tenant or not tenant.get("stripe_subscription_id") or not tenant.get("cancel_at_period_end"):
        raise HTTPException(409, "This subscription is not scheduled to cancel")
    await _stripe(stripe.Subscription.modify, id=tenant["stripe_subscription_id"], cancel_at_period_end=False)
    tenant = await sync_tenant_subscription(tenant)
    await audit(action="billing.subscription_resumed", actor=user["id"], tenant_id=tenant["id"], request_id=request.headers.get("x-request-id"))
    return billing_view(tenant)


async def _stripe_webhook_secret() -> Optional[str]:
    configured = os.environ.get("DISTROGRID_STRIPE_WEBHOOK_SECRET")
    if configured:
        return configured
    ciphertext = ((await _stripe_settings()).get("webhook") or {}).get("secret_ciphertext")
    if ciphertext and _credential_decryptor:
        try:
            return _credential_decryptor(ciphertext)
        except Exception:
            return None
    return None


@router.post("/stripe/webhook")
async def distrogrid_stripe_webhook(request: Request):
    secret = await _stripe_webhook_secret()
    if not secret:
        raise HTTPException(503, "DistroGrid Stripe webhook is not configured")
    payload = await request.body()
    try:
        event = stripe.Webhook.construct_event(payload, request.headers.get("stripe-signature", ""), secret)
    except Exception as exc:
        raise HTTPException(400, "Invalid Stripe signature") from exc
    try:
        await db.distrogrid_stripe_events.insert_one({"_id": event["id"], "type": event["type"], "received_at": now_iso()})
    except DuplicateKeyError:
        return {"received": True, "duplicate": True}
    try:
        return await _apply_stripe_event(event)
    except Exception:
        # Let Stripe's retry reprocess the event instead of dropping it as a duplicate.
        await db.distrogrid_stripe_events.delete_one({"_id": event["id"]})
        raise


async def _apply_stripe_event(event) -> dict:
    obj = event["data"]["object"]
    metadata = obj.get("metadata") or {}
    tenant_id = metadata.get("distrogrid_tenant_id") or obj.get("client_reference_id")
    tenant = await db.distrogrid_tenants.find_one({"id": tenant_id}) if tenant_id else None
    if not tenant and obj.get("customer"):
        tenant = await db.distrogrid_tenants.find_one({"stripe_customer_id": obj.get("customer")})
    if not tenant:
        return {"received": True, "ignored": True}
    update: dict[str, Any] = {}
    if event["type"] == "checkout.session.completed":
        update.update({"stripe_customer_id": obj.get("customer") or tenant.get("stripe_customer_id"), "stripe_subscription_id": obj.get("subscription") or tenant.get("stripe_subscription_id")})
    elif event["type"].startswith("customer.subscription."):
        update["stripe_subscription_id"] = obj.get("id")
    elif event["type"].startswith("invoice."):
        update["last_invoice"] = {"id": obj.get("id"), "status": obj.get("status"), "amount_paid": obj.get("amount_paid"), "amount_due": obj.get("amount_due"),
                                  "hosted_invoice_url": obj.get("hosted_invoice_url"), "event": event["type"], "at": now_iso()}
    if update:
        await db.distrogrid_tenants.update_one({"id": tenant["id"]}, {"$set": update})
        tenant = {**tenant, **update}
    tenant = await sync_tenant_subscription(tenant)
    await audit(action=f"billing.{event['type']}", actor="stripe", tenant_id=tenant["id"], target=obj.get("id"), after={"subscription_status": tenant.get("subscription_status")})
    return {"received": True}


@router.get("/admin/billing/stripe")
async def admin_stripe_status(request: Request):
    await require_admin(request, "distrogrid_billing")
    settings = await _stripe_settings()
    webhook = settings.get("webhook") or {}
    status: dict[str, Any] = {
        "configured": bool(_stripe_key()), "mode": _stripe_mode(), "account": None, "error": None,
        "webhook": {"configured": bool(await _stripe_webhook_secret()), "url": f"{DISTROGRID_PUBLIC_ORIGIN}/api/distrogrid/stripe/webhook",
                    "endpoint_id": webhook.get("endpoint_id"), "created_at": webhook.get("created_at"), "events": STRIPE_WEBHOOK_EVENTS},
        "prices": [],
    }
    expected = [(product, key, cycle) for product, plans in (("portal", PORTAL_PLANS), ("api", API_PLANS)) for key in plans for cycle in ("monthly", "annual") if plan_price_cents(product, key, cycle) is not None]
    if not status["configured"]:
        status["prices"] = [{"product": p, "plan": k, "cycle": c, "amount_cents": plan_price_cents(p, k, c), "status": "not_checked"} for p, k, c in expected]
        return status
    try:
        account = await _stripe(stripe.Account.retrieve)
        status["account"] = {"id": account.get("id"), "name": (account.get("settings") or {}).get("dashboard", {}).get("display_name") or account.get("business_profile", {}).get("name") or account.get("email")}
        keys = [stripe_lookup_key(p, k, c) for p, k, c in expected]
        by_key = {}
        for start in range(0, len(keys), 10):  # Stripe accepts at most 10 lookup keys per request.
            found = await _stripe(stripe.Price.list, lookup_keys=keys[start:start + 10], active=True, limit=100)
            by_key.update({row.get("lookup_key"): row for row in (found.get("data") or [])})
        for p, k, c in expected:
            row = by_key.get(stripe_lookup_key(p, k, c)); cents = plan_price_cents(p, k, c)
            status["prices"].append({"product": p, "plan": k, "cycle": c, "amount_cents": cents, "price_id": (row or {}).get("id"),
                                     "status": "ready" if row and row.get("unit_amount") == cents else "outdated" if row else "missing"})
    except HTTPException as exc:
        status["error"] = exc.detail
    return status


@router.post("/admin/billing/stripe/provision")
async def admin_stripe_provision(request: Request):
    admin = await require_admin(request, "distrogrid_billing")
    created = {}
    for product, plans in (("portal", PORTAL_PLANS), ("api", API_PLANS)):
        for key in plans:
            for cycle in ("monthly", "annual"):
                if plan_price_cents(product, key, cycle) is not None:
                    created[stripe_lookup_key(product, key, cycle)] = await ensure_stripe_price(product, key, cycle)
    await audit(action="billing.stripe_prices_provisioned", actor=str(admin.get("_id") or admin.get("id")), after={"prices": len(created)})
    return {"prices": created}


@router.post("/admin/billing/stripe/webhook")
async def admin_stripe_webhook_setup(request: Request):
    admin = await require_admin(request, "distrogrid_billing")
    if not _credential_encryptor:
        raise HTTPException(503, "Secure credential storage is not configured on the server")
    previous = ((await _stripe_settings()).get("webhook") or {}).get("endpoint_id")
    if previous:
        try:
            await _stripe(stripe.WebhookEndpoint.delete, sid=previous)
        except HTTPException:
            pass
    endpoint = await _stripe(stripe.WebhookEndpoint.create, url=f"{DISTROGRID_PUBLIC_ORIGIN}/api/distrogrid/stripe/webhook",
                             enabled_events=STRIPE_WEBHOOK_EVENTS, description="DistroGrid label subscriptions")
    await db.distrogrid_settings.update_one({"_id": "stripe"}, {"$set": {"webhook": {
        "endpoint_id": endpoint["id"], "secret_ciphertext": _credential_encryptor(endpoint["secret"]), "created_at": now_iso(),
    }}}, upsert=True)
    await audit(action="billing.stripe_webhook_configured", actor=str(admin.get("_id") or admin.get("id")), target=endpoint["id"])
    return {"endpoint_id": endpoint["id"], "url": endpoint.get("url")}


async def _admin_billing_tenant(tenant_id: str) -> dict:
    tenant = await db.distrogrid_tenants.find_one({"id": tenant_id})
    if not tenant:
        raise HTTPException(404, "DistroGrid tenant not found")
    return tenant


@router.post("/admin/tenants/{tenant_id}/billing/checkout-link")
async def admin_billing_checkout_link(tenant_id: str, payload: BillingCheckoutRequest, request: Request):
    admin = await require_admin(request, "distrogrid_billing")
    tenant = await _admin_billing_tenant(tenant_id)
    url = await create_billing_checkout(tenant, payload.billing_cycle)
    await audit(action="billing.checkout_link_created", actor=str(admin.get("_id") or admin.get("id")), tenant_id=tenant_id, after={"billing_cycle": payload.billing_cycle})
    return {"url": url}


@router.post("/admin/tenants/{tenant_id}/billing/sync")
async def admin_billing_sync(tenant_id: str, request: Request):
    await require_admin(request, "distrogrid_billing")
    tenant = await sync_tenant_subscription(await _admin_billing_tenant(tenant_id))
    return {**billing_view(tenant), "invoices": await tenant_invoices(tenant)}


@router.post("/admin/tenants/{tenant_id}/billing/cancel")
async def admin_billing_cancel(tenant_id: str, payload: AdminBillingCancel, request: Request):
    admin = await require_admin(request, "distrogrid_billing")
    tenant = await _admin_billing_tenant(tenant_id)
    if not tenant.get("stripe_subscription_id"):
        raise HTTPException(409, "This label has no Stripe subscription")
    if payload.at_period_end:
        await _stripe(stripe.Subscription.modify, id=tenant["stripe_subscription_id"], cancel_at_period_end=True)
    else:
        await _stripe(stripe.Subscription.cancel, subscription_exposed_id=tenant["stripe_subscription_id"])
    tenant = await sync_tenant_subscription(tenant)
    await audit(action="billing.subscription_cancelled", actor=str(admin.get("_id") or admin.get("id")), tenant_id=tenant_id, after={"at_period_end": payload.at_period_end}, reason=payload.reason)
    return billing_view(tenant)


@router.post("/admin/tenants/{tenant_id}/billing/resume")
async def admin_billing_resume(tenant_id: str, request: Request):
    admin = await require_admin(request, "distrogrid_billing")
    tenant = await _admin_billing_tenant(tenant_id)
    if not tenant.get("stripe_subscription_id") or not tenant.get("cancel_at_period_end"):
        raise HTTPException(409, "This subscription is not scheduled to cancel")
    await _stripe(stripe.Subscription.modify, id=tenant["stripe_subscription_id"], cancel_at_period_end=False)
    tenant = await sync_tenant_subscription(tenant)
    await audit(action="billing.subscription_resumed", actor=str(admin.get("_id") or admin.get("id")), tenant_id=tenant_id)
    return billing_view(tenant)


@router.post("/admin/tenants/{tenant_id}/billing/plan")
async def admin_billing_change_plan(tenant_id: str, payload: AdminBillingPlanChange, request: Request):
    """Change a label's plans; a live subscription is moved with proration."""
    admin = await require_admin(request, "distrogrid_billing")
    tenant = await _admin_billing_tenant(tenant_id)
    if not payload.portal_plan and not payload.api_plan:
        raise HTTPException(422, "Choose a portal plan, an API plan, or both")
    previous = {"portal_plan": tenant.get("portal_plan"), "api_plan": tenant.get("api_plan"), "billing_cycle": tenant.get("billing_cycle")}
    changed = {**tenant, "portal_plan": payload.portal_plan, "api_plan": payload.api_plan}
    live = tenant.get("stripe_subscription_id") and tenant.get("subscription_status") in LIVE_SUBSCRIPTION_STATUSES
    if live:
        items = await subscription_line_items(changed, payload.billing_cycle)
        subscription = await _stripe(stripe.Subscription.retrieve, id=tenant["stripe_subscription_id"])
        removed = [{"id": item["id"], "deleted": True} for item in ((subscription.get("items") or {}).get("data") or [])]
        await _stripe(stripe.Subscription.modify, id=tenant["stripe_subscription_id"], items=[*removed, *items], proration_behavior="create_prorations")
    update = {"portal_plan": payload.portal_plan, "api_plan": payload.api_plan, "billing_cycle": payload.billing_cycle, "updated_at": now_iso()}
    await db.distrogrid_tenants.update_one({"id": tenant_id}, {"$set": update})
    tenant = {**tenant, **update}
    if live:
        tenant = await sync_tenant_subscription(tenant)
    await audit(action="billing.plan_changed", actor=str(admin.get("_id") or admin.get("id")), tenant_id=tenant_id,
                before=previous, after=update, reason=payload.reason)
    return {**billing_view(tenant), "entitlements": tenant_entitlements(tenant)}


@router.patch("/admin/tenants/{tenant_id}/billing")
async def admin_billing_update(tenant_id: str, payload: AdminBillingUpdate, request: Request):
    admin = await require_admin(request, "distrogrid_billing")
    tenant = await _admin_billing_tenant(tenant_id)
    update: dict[str, Any] = {"updated_at": now_iso()}
    if "billing_email" in payload.model_fields_set and payload.billing_email:
        update["billing_email"] = str(payload.billing_email)
        if tenant.get("stripe_customer_id"):
            await _stripe(stripe.Customer.modify, id=tenant["stripe_customer_id"], email=str(payload.billing_email))
    if "billing_exempt" in payload.model_fields_set and payload.billing_exempt is not None:
        update["billing_exempt"] = payload.billing_exempt
    await db.distrogrid_tenants.update_one({"id": tenant_id}, {"$set": update})
    await audit(action="billing.account_updated", actor=str(admin.get("_id") or admin.get("id")), tenant_id=tenant_id,
                before={key: tenant.get(key) for key in ("billing_email", "billing_exempt")}, after=update, reason=payload.reason)
    return billing_view({**tenant, **update})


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
    if payload.portal_plan and (len(portal_slug) < 2 or portal_slug in {"admin", "api", "www", "distrogrid", "signin", "signup", "login", "pricing", "developers", "docs", "forgot-password", "reset-password"}):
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
    elif payload.status != "verified" and normalize_hostname(tenant.get("primary_domain")) == host:
        # A disabled or unverified hostname must no longer route or sign in to the portal.
        update["primary_domain"] = None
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
    if len(slug) < 2 or slug in {"admin", "api", "www", "distrogrid", "signin", "signup", "login", "pricing", "developers", "docs", "forgot-password", "reset-password"}:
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
    provided = payload.model_fields_set or {"artist_limit"}
    update = {field: getattr(payload, field) for field in ("artist_limit", "release_limit") if field in provided}
    update["updated_at"] = now_iso()
    await db.distrogrid_tenants.update_one({"id": tenant_id}, {"$set": update})
    await audit(
        action="tenant.capacity.updated", actor=str(admin.get("_id") or admin.get("id")), tenant_id=tenant_id,
        target=tenant_id, before={"artist_limit": tenant.get("artist_limit"), "release_limit": tenant.get("release_limit")}, after=update,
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
    if payload.action != "retry_delivery" and release.get("distrogrid_label_status") != "approved":
        # The tenant's label decision always comes first; staff tooling must not
        # move an unapproved portal release into the TRB queue or approve it.
        raise HTTPException(409, "This release is still waiting for the label's approval")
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
    rows = [{"tenant_id": row["id"], "company_name": row.get("company_name"), "status": row.get("status"), **billing_view(row),
             "subscription_status": row.get("subscription_status") or ("comped" if row.get("billing_exempt") else "not_started"),
             "last_invoice": row.get("last_invoice"), "updated_at": row.get("updated_at")} for row in tenants]
    return {"data": rows, "mrr_cents": sum(row["monthly_value_cents"] for row in rows), "stripe_mode": _stripe_mode()}


@router.get("/admin/royalties")
async def admin_royalties(request: Request, limit: int = Query(100, ge=1, le=500)):
    await require_admin(request, "distrogrid_royalties")
    statements = await db.distrogrid_statements.find({}).sort("period", -1).limit(limit).to_list(limit)
    payout_requests = await db.distrogrid_payout_requests.find({}).sort("created_at", -1).limit(limit).to_list(limit)
    tenant_ids = list({row.get("tenant_id") for row in [*statements, *payout_requests] if row.get("tenant_id")})
    tenants = {row["id"]: row.get("company_name") for row in await db.distrogrid_tenants.find({"id": {"$in": tenant_ids}}, {"id": 1, "company_name": 1}).to_list(len(tenant_ids) or 1)}
    def named(row):
        return {**json_safe(row), "tenant_name": tenants.get(row.get("tenant_id"), "Unknown label")}
    return {"fee_percent": float(DISTROGRID_ROYALTY_FEE_PERCENT), "statements": [named(row) for row in statements], "payout_requests": [named(row) for row in payout_requests]}


@router.post("/admin/payout-requests/{payout_id}/decision")
async def admin_payout_decision(payout_id: str, payload: AdminPayoutDecision, request: Request):
    """Record that TRB paid an artist (or declined the request)."""
    admin = await require_admin(request, "distrogrid_royalties")
    payout = await db.distrogrid_payout_requests.find_one({"id": payout_id})
    if not payout:
        raise HTTPException(404, "Payout request not found")
    if payout.get("status") != "requested":
        raise HTTPException(409, "This payout request has already been decided")
    timestamp = now_iso(); actor = str(admin.get("_id") or admin.get("id"))
    update = {"status": payload.decision, "decided_at": timestamp, "decided_by": actor, "decision_reason": payload.reason, "payment_reference": payload.reference}
    result = await db.distrogrid_payout_requests.update_one({"id": payout_id, "status": "requested"}, {"$set": update})
    if not result.matched_count:
        raise HTTPException(409, "This payout request has already been decided")
    if payload.decision == "paid":
        await db.distrogrid_royalty_ledger.insert_one({
            "id": str(uuid.uuid4()), "tenant_id": payout["tenant_id"], "beneficiary_user_id": payout["beneficiary_user_id"],
            "kind": "payout", "amount_cents": int(payout["amount_cents"]), "status": "paid", "currency": "usd",
            "payout_request_id": payout_id, "payment_reference": payload.reference, "environment": "live",
            "created_at": timestamp, "updated_at": timestamp,
        })
    await audit(action=f"bank.payout_{payload.decision}", actor=actor, tenant_id=payout["tenant_id"], target=payout_id,
                after={"amount_cents": payout["amount_cents"], "reference": payload.reference}, reason=payload.reason, request_id=request.headers.get("x-request-id"))
    return {"id": payout_id, **update}


@router.get("/admin/audit")
async def admin_audit_events(request: Request, tenant_id: Optional[str] = None, action: Optional[str] = None, limit: int = Query(100, ge=1, le=500)):
    await require_admin(request, "distrogrid_audit")
    query: dict[str, Any] = {}
    if tenant_id:
        query["tenant_id"] = tenant_id
    if action:
        query["action"] = {"$regex": re.escape(action), "$options": "i"}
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
    await db.releases.update_many({"distrogrid_environment": "test"}, {"$set": {"toolost_sandbox_test": True, "sandbox_test_release": True}})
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
    await db.distrogrid_api_usage.create_index([("tenant_id", 1), ("month", 1)], unique=True)
    await db.distrogrid_portal_release_usage.create_index([("tenant_id", 1), ("year", 1)], unique=True)
    await db.distrogrid_royalty_ledger.create_index([("tenant_id", 1), ("import_key", 1)], unique=True, partialFilterExpression={"import_key": {"$type": "string"}})
    await db.distrogrid_royalty_ledger.create_index([("tenant_id", 1), ("beneficiary_user_id", 1), ("created_at", -1)])
    await db.distrogrid_statements.create_index([("tenant_id", 1), ("period", 1), ("environment", 1)], unique=True)
    await db.distrogrid_tenants.create_index("stripe_customer_id", sparse=True)
    await db.distrogrid_api_rate_windows.create_index([("key_id", 1), ("minute", 1)], unique=True)
    await db.distrogrid_api_keys.create_index("key_hash", unique=True)
    await db.distrogrid_webhooks.update_many({"status": "active", "secret_encrypted": {"$exists": False}}, {"$set": {"status": "needs_rotation", "updated_at": now_iso()}})
    await db.distrogrid_webhooks.create_index([("tenant_id", 1), ("status", 1)])
    await db.distrogrid_webhook_outbox.create_index([("status", 1), ("next_attempt_at", 1)])
    await db.distrogrid_idempotency.create_index([("tenant_id", 1), ("key", 1), ("operation", 1)], unique=True)
    await db.distrogrid_audit_events.create_index([("tenant_id", 1), ("created_at", -1)])
    await db.distrogrid_artists.create_index([("tenant_id", 1), ("owner_user_id", 1), ("normalized_name", 1)], unique=True)
    await db.distrogrid_invitations.create_index("token_hash", unique=True)
    await db.distrogrid_api_rate_windows.create_index("expires_at", expireAfterSeconds=0)
    await db.releases.create_index([("distrogrid_tenant_id", 1), ("id", 1)])
    await db.distrogrid_analytics.create_index([("tenant_id", 1), ("date", 1)])
    await db.distrogrid_analytics.create_index([("tenant_id", 1), ("submitter_id", 1), ("date", 1)])
    await db.distrogrid_analytics.create_index("import_id")
    await db.distrogrid_analytics_imports.create_index([("created_at", -1)])
    await db.distrogrid_bulk_imports.create_index([("tenant_id", 1), ("created_at", -1)])
    await db.releases.create_index([("distrogrid_tenant_id", 1), ("distrogrid_bulk_import_id", 1)], sparse=True)
    await db.presave_campaigns.create_index([("distrogrid_tenant_id", 1), ("release_date", -1)], sparse=True)


register_shared_asset_routes("/releases/{release_id}/artwork", "artwork")
register_shared_asset_routes("/releases/{release_id}/tracks/{track_number}/audio", "audio")
register_shared_asset_routes("/releases/{release_id}/tracks/{track_number}/atmos", "atmos")
register_shared_asset_routes("/releases/{release_id}/tracks/{track_number}/instrumental-alternate", "instrumental-alternate", delete=True)
register_shared_asset_routes("/releases/{release_id}/tracks/{track_number}/apple-digital-master", "apple-digital-master", delete=True)
register_shared_asset_routes("/releases/{release_id}/motion-artwork/{aspect}", "motion-artwork")
register_shared_asset_routes("/releases/{release_id}/agreement-document", "agreement-document")
register_shared_asset_routes("/releases/{release_id}/submission-attachment", "submission-attachment", delete=True)
