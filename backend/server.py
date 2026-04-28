from dotenv import load_dotenv
load_dotenv()

from fastapi import FastAPI, APIRouter, HTTPException, Request, UploadFile, File, Form, Query, Header, Response, Depends, BackgroundTasks
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse, StreamingResponse, JSONResponse
from starlette.middleware.cors import CORSMiddleware
from starlette.background import BackgroundTask
from motor.motor_asyncio import AsyncIOMotorClient
import os
import logging
from pathlib import Path
from pydantic import BaseModel, Field, ConfigDict, EmailStr
from typing import Any, List, Optional
from urllib.parse import quote_plus, unquote, urlparse, urlencode
from urllib.request import Request as UrlRequest, urlopen
from urllib.error import HTTPError, URLError
import uuid
from datetime import datetime, timezone, timedelta
from html import escape, unescape
import re
import bcrypt
import jwt
from bson import ObjectId
import secrets
import json
import csv
import io
import zipfile
import asyncio
import smtplib
import subprocess
import base64
import copy
import hashlib
import shutil
import traceback
import tempfile
import requests
import resend
import stripe
from functools import lru_cache
from email.message import EmailMessage
from pymongo import ReturnDocument
import google.auth
from google.oauth2.service_account import Credentials
from googleapiclient.discovery import build
from googleapiclient.errors import HttpError
from googleapiclient.http import MediaIoBaseDownload, MediaIoBaseUpload
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
try:
    from emergentintegrations.payments.stripe.checkout import StripeCheckout, CheckoutSessionRequest
except ImportError:
    StripeCheckout = None
    CheckoutSessionRequest = None

# Configure Resend
resend.api_key = os.environ.get("RESEND_API_KEY")
SENDER_EMAIL = os.environ.get("SENDER_EMAIL", "noreply@therecordbase.com")

# Configure Stripe  
STRIPE_API_KEY = os.environ.get("STRIPE_API_KEY")
stripe.api_key = STRIPE_API_KEY

# Configure logging
logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(name)s - %(levelname)s - %(message)s')
logger = logging.getLogger(__name__)

# MongoDB connection
mongo_url = os.environ['MONGO_URL']
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ['DB_NAME']]

# JWT Config
JWT_ALGORITHM = "HS256"
def get_jwt_secret() -> str:
    return os.environ["JWT_SECRET"]


def require_stripe_checkout() -> None:
    if not STRIPE_API_KEY or StripeCheckout is None or CheckoutSessionRequest is None:
        raise HTTPException(status_code=500, detail="Stripe not configured")


PAID_PLAN_CONFIG = {
    "manager": {
        "price_id": os.environ.get("STRIPE_MANAGER_PRICE_ID") or os.environ.get("STRIPE_PRICE_ID_MANAGER") or "price_1TK4Q7FsKFZProJ1xb8jo34Y",
        "display_name": "Artist+",
    },
    "growth": {
        "price_id": os.environ.get("STRIPE_GROWTH_PRICE_ID") or os.environ.get("STRIPE_PRICE_ID_GROWTH") or "price_1TQbBtFsKFZProJ1IQUNCIlR",
        "product_id": os.environ.get("STRIPE_GROWTH_PRODUCT_ID") or os.environ.get("STRIPE_PRODUCT_ID_GROWTH") or "prod_UPQ1h5qTi7FvZC",
        "display_name": "Growth",
    },
    "label": {
        "price_id": os.environ.get("STRIPE_LABEL_PRICE_ID") or os.environ.get("STRIPE_PRICE_ID_LABEL"),
        "display_name": "Label",
    },
    "enterprise": {
        "price_id": os.environ.get("STRIPE_ENTERPRISE_PRICE_ID") or os.environ.get("STRIPE_PRICE_ID_ENTERPRISE") or "price_1TQXxUFsKFZProJ19ncBN39y",
        "product_id": os.environ.get("STRIPE_ENTERPRISE_PRODUCT_ID") or os.environ.get("STRIPE_PRODUCT_ID_ENTERPRISE") or "prod_UPMgIqI148EDIm",
        "display_name": "Enterprise",
    },
}

VIDEO_DISTRIBUTION_CONFIG = {
    "price_id": os.environ.get("STRIPE_VIDEO_PRICE_ID") or os.environ.get("STRIPE_PRICE_ID_VIDEO") or "price_1TOoVTFsKFZProJ19zIqDvmH",
    "display_name": "Video Distribution",
}

VEVO_CHANNEL_CREATION_CONFIG = {
    "price_id": os.environ.get("STRIPE_VEVO_CHANNEL_PRICE_ID") or os.environ.get("STRIPE_PRICE_ID_VEVO_CHANNEL") or "price_1TOoYxFsKFZProJ1FhH4ktH8",
    "product_id": os.environ.get("STRIPE_VEVO_CHANNEL_PRODUCT_ID") or "prod_UNZimbCnQQ61hu",
    "display_name": "Vevo Channel Creation",
}

PRIORITY_RELEASE_CONFIG = {
    "amount_cents": max(100, int(os.environ.get("STRIPE_PRIORITY_RELEASE_AMOUNT_CENTS", "100") or 100)),
    "display_name": (os.environ.get("STRIPE_PRIORITY_RELEASE_DISPLAY_NAME") or "Priority Release").strip() or "Priority Release",
    "alert_email": (os.environ.get("PRIORITY_RELEASE_ALERT_EMAIL") or "jaxon@therecordbase.com").strip() or "jaxon@therecordbase.com",
}


def get_paid_plan_config(plan: str) -> dict:
    config = PAID_PLAN_CONFIG.get(plan)
    if not config:
        raise HTTPException(status_code=400, detail="Unsupported paid plan")
    if not config.get("price_id"):
        raise HTTPException(status_code=500, detail=f"Stripe price is not configured for the {plan} plan")
    return config


def get_video_distribution_config() -> dict:
    if not VIDEO_DISTRIBUTION_CONFIG.get("price_id"):
        raise HTTPException(status_code=500, detail="Stripe price is not configured for video distribution")
    return VIDEO_DISTRIBUTION_CONFIG


def get_vevo_channel_creation_config() -> dict:
    if not VEVO_CHANNEL_CREATION_CONFIG.get("price_id"):
        raise HTTPException(status_code=500, detail="Stripe price is not configured for Vevo channel creation")
    return VEVO_CHANNEL_CREATION_CONFIG


def get_priority_release_config() -> dict:
    return PRIORITY_RELEASE_CONFIG

UPLOADS_ROOT = Path(os.environ.get("UPLOADS_DIR", "uploads"))
AUDIO_UPLOAD_DIR = UPLOADS_ROOT / "audio"
ARTWORK_UPLOAD_DIR = UPLOADS_ROOT / "artwork"
VIDEO_UPLOAD_DIR = UPLOADS_ROOT / "video"
RESUME_UPLOAD_DIR = UPLOADS_ROOT / "resumes"
LABEL_SITE_UPLOAD_DIR = UPLOADS_ROOT / "label-sites"
ARTIST_SITE_UPLOAD_DIR = UPLOADS_ROOT / "artist-sites"
SITE_STAFF_UPLOAD_DIR = UPLOADS_ROOT / "site-staff"
AFFILIATE_UPLOAD_DIR = UPLOADS_ROOT / "affiliates"
CHROMAPRINT_IMPORT_DIR = UPLOADS_ROOT / "chromaprint-imports"
SECURE_DOCS_ROOT = Path(os.environ.get("SECURE_DOCS_DIR", "secure_docs"))
COMPLIANCE_UPLOAD_DIR = SECURE_DOCS_ROOT / "compliance"
COMPLIANCE_FILE_ENCRYPTION_MAGIC = b"TRBENC1"
COMPLIANCE_FILE_NONCE_SIZE = 12
GOOGLE_DRIVE_COMPLIANCE_ROOT_FOLDER_ID = (
    os.environ.get("GOOGLE_DRIVE_COMPLIANCE_FOLDER_ID")
    or "1X57fQ1yEvoycfpMMFcyKuQ-cWPpHQqFd"
).strip()
GOOGLE_SERVICE_ACCOUNT_JSON = os.environ.get("GOOGLE_SERVICE_ACCOUNT_JSON", "").strip()
GOOGLE_SERVICE_ACCOUNT_EMAIL = os.environ.get("GOOGLE_SERVICE_ACCOUNT_EMAIL", "").strip()
GOOGLE_DRIVE_SCOPES = ["https://www.googleapis.com/auth/drive"]
GOOGLE_DRIVE_FOLDER_MIME_TYPE = "application/vnd.google-apps.folder"
GOOGLE_DRIVE_INCOMING_FOLDER_NAME = "Incoming"
GOOGLE_DRIVE_VERIFIED_FOLDER_NAME = "Verified_Archives"
ROYALTY_REPORT_SAMPLE_PATH = Path(__file__).resolve().parent.parent / "test_reports" / "jaxon_fake_earnings_report.csv"
PUBLIC_API_BASE_URL = os.environ.get("PUBLIC_API_BASE_URL", "https://api.therecordbase.com").rstrip("/")
FRONTEND_URL = os.environ.get("FRONTEND_URL", "https://therecordbase.com").rstrip("/")
ADMIN_FRONTEND_URL = os.environ.get("ADMIN_FRONTEND_URL", "https://admin.therecordbase.com").rstrip("/")
COOKIE_SECURE = os.environ.get(
    "COOKIE_SECURE",
    "true" if FRONTEND_URL.startswith("https://") or ADMIN_FRONTEND_URL.startswith("https://") else "false",
).strip().lower() in {"1", "true", "yes", "on"}
FPCALC_BINARY_PATH = os.environ.get("FPCALC_BINARY_PATH", "").strip()
FFMPEG_BINARY_PATH = os.environ.get("FFMPEG_BINARY_PATH", "").strip()
CATALOG_RECONCILIATION_INTERVAL_SECONDS = max(120, int(os.environ.get("CATALOG_RECONCILIATION_INTERVAL_SECONDS", "120")))
CHROMAPRINT_RECONCILIATION_BATCH_SIZE = max(1, int(os.environ.get("CHROMAPRINT_RECONCILIATION_BATCH_SIZE", "25")))
CHROMAPRINT_ENABLE_AUTO_RECONCILIATION = os.environ.get("CHROMAPRINT_ENABLE_AUTO_RECONCILIATION", "true").strip().lower() in {"1", "true", "yes", "on"}
CHROMAPRINT_RECONCILIATION_STARTUP_DELAY_SECONDS = max(30, int(os.environ.get("CHROMAPRINT_RECONCILIATION_STARTUP_DELAY_SECONDS", "300")))
CHROMAPRINT_FPCALC_TIMEOUT_SECONDS = max(10, int(os.environ.get("CHROMAPRINT_FPCALC_TIMEOUT_SECONDS", "45")))
CHROMAPRINT_RECONCILIATION_RUN_TIMEOUT_SECONDS = max(30, int(os.environ.get("CHROMAPRINT_RECONCILIATION_RUN_TIMEOUT_SECONDS", "180")))
MODERATION_AUTO_CLEAR_CONFIDENCE_THRESHOLD = float(os.environ.get("MODERATION_AUTO_CLEAR_CONFIDENCE_THRESHOLD", "0.9") or 0.9)
MODERATION_AUTO_CLEAR_MIN_SOURCES = max(2, int(os.environ.get("MODERATION_AUTO_CLEAR_MIN_SOURCES", "2") or 2))
WEB_EVIDENCE_ENABLED = os.environ.get("WEB_EVIDENCE_ENABLED", "true").strip().lower() in {"1", "true", "yes", "on"}
WEB_EVIDENCE_TIMEOUT_SECONDS = max(5, int(os.environ.get("WEB_EVIDENCE_TIMEOUT_SECONDS", "15") or 15))
WEB_EVIDENCE_SEARCH_LIMIT = max(1, int(os.environ.get("WEB_EVIDENCE_SEARCH_LIMIT", "5") or 5))
WEB_EVIDENCE_USER_AGENT = os.environ.get(
    "WEB_EVIDENCE_USER_AGENT",
    "TheRecordBaseModeration/1.0 (+https://therecordbase.com)",
).strip()
FFPROBE_BINARY_PATH = os.environ.get("FFPROBE_BINARY_PATH", "").strip()
SPOTIFY_CLIENT_ID = os.environ.get("SPOTIFY_CLIENT_ID", "").strip()
SPOTIFY_CLIENT_SECRET = os.environ.get("SPOTIFY_CLIENT_SECRET", "").strip()
SPOTIFY_REDIRECT_URI = os.environ.get("SPOTIFY_REDIRECT_URI", f"{PUBLIC_API_BASE_URL}/api/public/spotify/callback").strip()
SPOTIFY_PRESAVE_SCOPES = "user-library-modify user-library-read user-read-private"
APPLE_MUSIC_DEVELOPER_TOKEN = os.environ.get("APPLE_MUSIC_DEVELOPER_TOKEN", "").strip()
APPLE_MUSIC_STOREFRONT = os.environ.get("APPLE_MUSIC_STOREFRONT", "us").strip().lower()
MAINTENANCE_MODE = os.environ.get("MAINTENANCE_MODE", "").strip().lower() in {"1", "true", "yes", "on"}
MAINTENANCE_MESSAGE = os.environ.get(
    "MAINTENANCE_MESSAGE",
    "We're updating our servers right now. Please check back soon.",
).strip()
SPOTIFY_ESTIMATED_STREAM_RATE = float(os.environ.get("SPOTIFY_ESTIMATED_STREAM_RATE", "0.004") or 0.004)
USAGE_ESTIMATED_STREAM_RATE = float(os.environ.get("USAGE_ESTIMATED_STREAM_RATE", str(SPOTIFY_ESTIMATED_STREAM_RATE)) or SPOTIFY_ESTIMATED_STREAM_RATE)
APP_VERSION = (
    os.environ.get("APP_VERSION")
    or os.environ.get("RENDER_GIT_COMMIT")
    or os.environ.get("VERCEL_GIT_COMMIT_SHA")
    or os.environ.get("HEROKU_SLUG_COMMIT")
    or "dev"
).strip()

DEFAULT_CORS_ORIGINS = (
    "https://therecordbase.com",
    "https://www.therecordbase.com",
    "https://portal.therecordbase.com",
    "https://support.therecordbase.com",
    "https://status.therecordbase.com",
    "https://admin.therecordbase.com",
    "http://localhost:3000",
    "http://127.0.0.1:3000",
)


def build_cors_allow_origins() -> list[str]:
    origins: list[str] = []
    for raw_origin in [
        *DEFAULT_CORS_ORIGINS,
        FRONTEND_URL,
        *os.environ.get("CORS_ORIGINS", "").split(","),
    ]:
        origin = (raw_origin or "").strip().rstrip("/")
        if origin and origin not in origins:
            origins.append(origin)
    return origins


def ensure_upload_dirs() -> None:
    AUDIO_UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
    ARTWORK_UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
    VIDEO_UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
    RESUME_UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
    LABEL_SITE_UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
    ARTIST_SITE_UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
    SITE_STAFF_UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
    AFFILIATE_UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
    CHROMAPRINT_IMPORT_DIR.mkdir(parents=True, exist_ok=True)
    SECURE_DOCS_ROOT.mkdir(parents=True, exist_ok=True)
    COMPLIANCE_UPLOAD_DIR.mkdir(parents=True, exist_ok=True)


def _load_google_drive_credentials():
    if GOOGLE_SERVICE_ACCOUNT_JSON:
        try:
            info = json.loads(GOOGLE_SERVICE_ACCOUNT_JSON)
        except json.JSONDecodeError:
            try:
                decoded = base64.b64decode(GOOGLE_SERVICE_ACCOUNT_JSON).decode("utf-8")
                info = json.loads(decoded)
            except Exception as inner_exc:
                raise HTTPException(status_code=500, detail="Google Drive service account credentials are invalid") from inner_exc

        if not isinstance(info, dict):
            raise HTTPException(status_code=500, detail="Google Drive service account credentials are invalid")

        service_account_email = (GOOGLE_SERVICE_ACCOUNT_EMAIL or info.get("client_email") or "").strip()
        if not service_account_email:
            raise HTTPException(status_code=500, detail="Google Drive service account email is missing")
        if GOOGLE_SERVICE_ACCOUNT_EMAIL and info.get("client_email") and GOOGLE_SERVICE_ACCOUNT_EMAIL != info.get("client_email"):
            raise HTTPException(status_code=500, detail="Google Drive service account email does not match the JSON credentials")
        info["client_email"] = service_account_email
        return Credentials.from_service_account_info(info, scopes=GOOGLE_DRIVE_SCOPES)

    credentials_path = os.environ.get("GOOGLE_APPLICATION_CREDENTIALS", "").strip()
    if credentials_path:
        path = Path(credentials_path)
        if not path.exists():
            raise HTTPException(status_code=500, detail="GOOGLE_APPLICATION_CREDENTIALS points to a missing file")
        return Credentials.from_service_account_file(str(path), scopes=GOOGLE_DRIVE_SCOPES)

    try:
        credentials, _ = google.auth.default(scopes=GOOGLE_DRIVE_SCOPES)
        return credentials
    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail="Google Drive credentials are not configured. Set GOOGLE_SERVICE_ACCOUNT_JSON or GOOGLE_APPLICATION_CREDENTIALS.",
        ) from exc


@lru_cache(maxsize=1)
def get_google_drive_service():
    credentials = _load_google_drive_credentials()
    return build("drive", "v3", credentials=credentials, cache_discovery=False)


def get_google_service_account_email() -> str:
    if GOOGLE_SERVICE_ACCOUNT_EMAIL:
        return GOOGLE_SERVICE_ACCOUNT_EMAIL
    try:
        if GOOGLE_SERVICE_ACCOUNT_JSON:
            info = json.loads(GOOGLE_SERVICE_ACCOUNT_JSON)
            return (info.get("client_email") or "").strip()
    except Exception:
        pass
    return ""


def _escape_drive_query_value(value: str) -> str:
    return value.replace("\\", "\\\\").replace("'", "\\'")


def _sanitize_drive_component(value: Optional[str], *, fallback: str = "Unknown") -> str:
    cleaned = re.sub(r"[^A-Za-z0-9._-]+", "_", (value or "").strip())
    cleaned = re.sub(r"_+", "_", cleaned).strip("._-")
    return (cleaned or fallback)[:120]


def build_compliance_drive_filename(user: dict, extension: str) -> str:
    user_id = _sanitize_drive_component(str(user.get("_id") or user.get("id") or "Unknown"), fallback="User")
    legal_name = _sanitize_drive_component(
        user.get("legal_name") or user.get("artist_name") or user.get("name") or "Unknown",
        fallback="Unknown",
    )
    timestamp = datetime.now(timezone.utc).strftime("%Y%m%d%H%M%S")
    return f"{user_id}_{legal_name}_TaxForm_{timestamp}{extension}"


def _ensure_drive_folder(parent_folder_id: str, folder_name: str) -> dict:
    drive = get_google_drive_service()
    query_name = _escape_drive_query_value(folder_name)
    try:
        response = drive.files().list(
            q=(
                f"mimeType='{GOOGLE_DRIVE_FOLDER_MIME_TYPE}' and trashed=false "
                f"and '{parent_folder_id}' in parents and name='{query_name}'"
            ),
            spaces="drive",
            fields="files(id, name, parents)",
            includeItemsFromAllDrives=True,
            supportsAllDrives=True,
            corpora="allDrives",
            pageSize=10,
        ).execute()
    except HttpError as exc:
        raise HTTPException(status_code=502, detail="Failed to access Google Drive") from exc

    folders = response.get("files") or []
    if folders:
        return folders[0]

    try:
        return drive.files().create(
            body={
                "name": folder_name,
                "mimeType": GOOGLE_DRIVE_FOLDER_MIME_TYPE,
                "parents": [parent_folder_id],
            },
            fields="id, name, parents",
            supportsAllDrives=True,
        ).execute()
    except HttpError as exc:
        raise HTTPException(status_code=502, detail="Failed to create Google Drive folder") from exc


@lru_cache(maxsize=8)
def get_compliance_drive_folder(folder_name: str) -> str:
    folder = _ensure_drive_folder(GOOGLE_DRIVE_COMPLIANCE_ROOT_FOLDER_ID, folder_name)
    folder_id = (folder.get("id") or "").strip()
    if not folder_id:
        raise HTTPException(status_code=502, detail="Google Drive folder is unavailable")
    return folder_id


def _download_drive_file_to_buffer(file_id: str) -> tuple[io.BytesIO, dict]:
    drive = get_google_drive_service()
    try:
        metadata = drive.files().get(
            fileId=file_id,
            fields="id, name, mimeType, parents, webViewLink, webContentLink",
            supportsAllDrives=True,
        ).execute()
    except HttpError as exc:
        if getattr(exc, "resp", None) is not None and getattr(exc.resp, "status", None) == 404:
            raise HTTPException(status_code=404, detail="Compliance document not found") from exc
        raise HTTPException(status_code=502, detail="Failed to access Google Drive") from exc

    buffer = io.BytesIO()
    try:
        request = drive.files().get_media(fileId=file_id, supportsAllDrives=True)
        downloader = MediaIoBaseDownload(buffer, request, chunksize=1024 * 1024)
        done = False
        while not done:
            _, done = downloader.next_chunk()
        buffer.seek(0)
        return buffer, metadata
    except HttpError as exc:
        buffer.close()
        if getattr(exc, "resp", None) is not None and getattr(exc.resp, "status", None) == 404:
            raise HTTPException(status_code=404, detail="Compliance document not found") from exc
        raise HTTPException(status_code=502, detail="Failed to download Google Drive file") from exc


def _buffer_chunk_iterator(buffer: io.BytesIO, chunk_size: int = 1024 * 1024):
    try:
        while True:
            chunk = buffer.read(chunk_size)
            if not chunk:
                break
            yield chunk
    finally:
        buffer.close()


def _upload_buffer_to_drive(*, file_obj, file_name: str, mime_type: str, parent_folder_id: str) -> dict:
    drive = get_google_drive_service()
    try:
        if hasattr(file_obj, "seek"):
            file_obj.seek(0)
        media = MediaIoBaseUpload(file_obj, mimetype=mime_type, resumable=False)
        created = drive.files().create(
            body={
                "name": file_name,
                "parents": [parent_folder_id],
            },
            media_body=media,
            fields="id, name, mimeType, parents, webViewLink, webContentLink",
            supportsAllDrives=True,
        ).execute()
        return created
    except HttpError as exc:
        raise HTTPException(status_code=502, detail="Failed to upload compliance document to Google Drive") from exc


def _move_drive_file_to_folder(file_id: str, *, source_folder_id: str, target_folder_id: str) -> dict:
    drive = get_google_drive_service()
    try:
        moved = drive.files().update(
            fileId=file_id,
            addParents=target_folder_id,
            removeParents=source_folder_id,
            fields="id, name, mimeType, parents, webViewLink, webContentLink",
            supportsAllDrives=True,
        ).execute()
        return moved
    except HttpError as exc:
        if getattr(exc, "resp", None) is not None and getattr(exc.resp, "status", None) == 404:
            raise HTTPException(status_code=404, detail="Compliance document not found") from exc
        raise HTTPException(status_code=502, detail="Failed to move compliance document in Google Drive") from exc


def _delete_drive_file(file_id: str) -> None:
    drive = get_google_drive_service()
    try:
        drive.files().delete(fileId=file_id, supportsAllDrives=True).execute()
    except HttpError as exc:
        if getattr(exc, "resp", None) is not None and getattr(exc.resp, "status", None) == 404:
            return
        raise HTTPException(status_code=502, detail="Failed to delete compliance document from Google Drive") from exc


OWNER_VAULT_ACCESS_COOKIE = "owner_vault_access"
OWNER_VAULT_FILE_ACCESS_COOKIE = "owner_vault_file_access"
OWNER_VAULT_SETTINGS_KEY = "owner_vault_password"
OWNER_VAULT_FILE_SETTINGS_KEY = "owner_vault_file_password"


def create_owner_vault_token(user_id: str) -> str:
    payload = {"sub": user_id, "type": "owner_vault"}
    return jwt.encode(payload, get_jwt_secret(), algorithm=JWT_ALGORITHM)


def create_owner_vault_file_token(user_id: str) -> str:
    payload = {"sub": user_id, "type": "owner_vault_file"}
    return jwt.encode(payload, get_jwt_secret(), algorithm=JWT_ALGORITHM)


async def get_owner_vault_password_hash() -> Optional[str]:
    record = await db.site_settings.find_one({"key": OWNER_VAULT_SETTINGS_KEY}, {"_id": 0})
    if not record:
        return None
    return (record.get("password_hash") or "").strip() or None


async def get_owner_vault_file_password_hash() -> Optional[str]:
    record = await db.site_settings.find_one({"key": OWNER_VAULT_FILE_SETTINGS_KEY}, {"_id": 0})
    if not record:
        return None
    return (record.get("password_hash") or "").strip() or None


async def require_owner_vault_access(request: Request) -> dict:
    user = await get_current_user(request)
    if user.get("role") != "owner":
        raise HTTPException(status_code=403, detail="Owner access required")

    access_token = request.cookies.get(OWNER_VAULT_ACCESS_COOKIE)
    if not access_token:
        raise HTTPException(status_code=403, detail="Owner vault password required")
    try:
        payload = jwt.decode(access_token, get_jwt_secret(), algorithms=[JWT_ALGORITHM], options={"verify_exp": False})
    except jwt.InvalidTokenError:
        raise HTTPException(status_code=403, detail="Owner vault password required")
    if payload.get("type") != "owner_vault" or not payload.get("sub"):
        raise HTTPException(status_code=403, detail="Owner vault password required")
    return user


async def require_owner_vault_file_access(request: Request) -> dict:
    user = await require_owner_vault_access(request)
    access_token = request.cookies.get(OWNER_VAULT_FILE_ACCESS_COOKIE)
    if not access_token:
        raise HTTPException(status_code=403, detail="Owner vault file password required")
    try:
        payload = jwt.decode(access_token, get_jwt_secret(), algorithms=[JWT_ALGORITHM], options={"verify_exp": False})
    except jwt.InvalidTokenError:
        raise HTTPException(status_code=403, detail="Owner vault file password required")
    if payload.get("type") != "owner_vault_file" or not payload.get("sub"):
        raise HTTPException(status_code=403, detail="Owner vault file password required")
    return user


def get_release_brand_name(user: dict) -> str:
    if has_branding_access(user) and user.get("label_name"):
        return user["label_name"]
    return "The Record Base"


ARTIST_ROSTER_STATUSES = {"needs_links", "ready", "active"}
FAN_CRM_STATUSES = {"new", "contacted", "superfan", "inactive"}
APPROVAL_REQUEST_STATUSES = {"pending", "approved", "changes_requested"}
APPROVAL_REQUEST_TYPES = {"general", "artwork", "metadata", "audio", "legal"}
ARTIST_SIGNUP_SOURCES = {"public_profile", "press_kit"}


def normalize_roster_status(value: Optional[str]) -> str:
    normalized = (value or "needs_links").strip().lower().replace(" ", "_")
    if normalized not in ARTIST_ROSTER_STATUSES:
        raise HTTPException(status_code=400, detail="Invalid artist roster status")
    return normalized


def normalize_roster_tags(tags: Optional[List[str]]) -> List[str]:
    cleaned = []
    seen = set()
    for raw_tag in tags or []:
        tag = (raw_tag or "").strip()
        if not tag:
            continue
        key = tag.lower()
        if key in seen:
            continue
        seen.add(key)
        cleaned.append(tag[:40])
    return cleaned[:8]


def normalize_fan_crm_status(value: Optional[str]) -> str:
    normalized = (value or "new").strip().lower().replace(" ", "_")
    if normalized not in FAN_CRM_STATUSES:
        raise HTTPException(status_code=400, detail="Invalid fan status")
    return normalized


def normalize_fan_tags(tags: Optional[List[str]]) -> List[str]:
    cleaned = []
    seen = set()
    for raw_tag in tags or []:
        tag = (raw_tag or "").strip()
        if not tag:
            continue
        key = tag.lower()
        if key in seen:
            continue
        seen.add(key)
        cleaned.append(tag[:32])
    return cleaned[:6]


def normalize_artist_signup_source(value: Optional[str]) -> str:
    normalized = (value or "public_profile").strip().lower().replace(" ", "_")
    if normalized not in ARTIST_SIGNUP_SOURCES:
        raise HTTPException(status_code=400, detail="Invalid signup source")
    return normalized


def normalize_approval_request_status(value: Optional[str]) -> str:
    normalized = (value or "pending").strip().lower().replace(" ", "_")
    if normalized not in APPROVAL_REQUEST_STATUSES:
        raise HTTPException(status_code=400, detail="Invalid approval status")
    return normalized


def normalize_approval_request_type(value: Optional[str]) -> str:
    normalized = (value or "general").strip().lower().replace(" ", "_")
    if normalized not in APPROVAL_REQUEST_TYPES:
        raise HTTPException(status_code=400, detail="Invalid approval request type")
    return normalized


def compute_artist_profile_readiness(profile: dict) -> dict:
    checks = [
        {"label": "Artist name", "pass": bool((profile.get("name") or "").strip())},
        {"label": "Spotify profile", "pass": bool((profile.get("spotify_uri") or "").strip()) or bool(profile.get("is_new_artist"))},
        {"label": "Apple profile", "pass": bool((profile.get("apple_id") or "").strip()) or bool(profile.get("is_new_artist"))},
        {"label": "Primary social", "pass": bool((profile.get("instagram") or "").strip() or (profile.get("tiktok") or "").strip() or (profile.get("youtube") or "").strip())},
        {"label": "Notes", "pass": bool((profile.get("notes") or "").strip())},
    ]
    completed = sum(1 for check in checks if check["pass"])
    score = round((completed / len(checks)) * 100)
    missing = [check["label"] for check in checks if not check["pass"]]
    return {
        "score": score,
        "checks": checks,
        "missing_items": missing,
        "is_ready": score >= 80,
    }


def extract_spotify_artist_id(value: Optional[str]) -> Optional[str]:
    trimmed = (value or "").strip()
    if not trimmed:
        return None
    if trimmed.startswith("spotify:artist:"):
        artist_id = trimmed.split(":")[-1].strip()
        return artist_id or None
    if trimmed.lower().startswith(("http://", "https://")):
        parsed = urlparse(trimmed)
        segments = [unquote(segment) for segment in parsed.path.split("/") if segment]
        if "artist" in segments:
            artist_index = segments.index("artist")
            if artist_index + 1 < len(segments):
                artist_id = segments[artist_index + 1].strip()
                return artist_id or None
        return None
    if ":" not in trimmed and "/" not in trimmed and " " not in trimmed:
        return trimmed
    return None


def normalize_spotify_artist_uri(value: Optional[str]) -> Optional[str]:
    trimmed = (value or "").strip()
    if not trimmed:
        return None
    artist_id = extract_spotify_artist_id(trimmed)
    if artist_id:
        return f"spotify:artist:{artist_id}"
    return trimmed


def extract_apple_artist_id(value: Optional[str]) -> Optional[str]:
    trimmed = (value or "").strip()
    if not trimmed:
        return None
    if trimmed.lower().startswith(("http://", "https://")):
        parsed = urlparse(trimmed)
        segments = [unquote(segment) for segment in parsed.path.split("/") if segment]
        if "artist" in segments:
            artist_index = segments.index("artist")
            for segment in segments[artist_index + 1:]:
                candidate = segment.strip()
                if candidate.lower().startswith("id") and candidate[2:].isdigit():
                    return candidate[2:]
                if candidate.isdigit():
                    return candidate
        return None
    if trimmed.lower().startswith("id") and trimmed[2:].isdigit():
        return trimmed[2:]
    return trimmed


def normalize_apple_artist_id(value: Optional[str]) -> Optional[str]:
    trimmed = (value or "").strip()
    if not trimmed:
        return None
    artist_id = extract_apple_artist_id(trimmed)
    return artist_id or None


def normalize_artist_profile_links(artist: dict) -> dict:
    normalized = dict(artist)
    if "spotifyUri" in normalized:
        normalized["spotifyUri"] = normalize_spotify_artist_uri(normalized.get("spotifyUri"))
    if "appleId" in normalized:
        normalized["appleId"] = normalize_apple_artist_id(normalized.get("appleId"))
    return normalized


def normalize_plan_type(plan_type: Optional[str]) -> str:
    normalized = (plan_type or "").strip().lower()
    if normalized not in {"partner", "manager", "enterprise"}:
        raise HTTPException(status_code=400, detail="Unsupported plan inquiry type")
    return normalized


def slugify_text(value: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", (value or "").strip().lower())
    return slug.strip("-") or "role"


def normalize_career_employment_type(value: Optional[str]) -> str:
    normalized = (value or "full-time").strip().lower().replace(" ", "-")
    allowed = {"full-time", "part-time", "contract", "internship", "freelance"}
    if normalized not in allowed:
        raise HTTPException(status_code=400, detail="Invalid employment type")
    return normalized


async def create_plan_inquiry(user: Optional[dict], inquiry: "PlanInquiryCreate") -> dict:
    plan_type = normalize_plan_type(inquiry.plan_type)
    user_id = user.get("_id") if user else None
    user_email = (user.get("email") or "").lower().strip() if user else None

    existing_query = None
    if user_id:
        existing_query = {"user_id": user_id, "plan_type": plan_type, "status": "pending"}
    elif user_email:
        existing_query = {"user_email": user_email, "plan_type": plan_type, "status": "pending"}

    if existing_query:
        existing = await db.partner_applications.find_one(existing_query)
        if existing:
            raise HTTPException(status_code=400, detail=f"You already have a pending {plan_type} inquiry")

    app_doc = {
        "id": str(uuid.uuid4()),
        "plan_type": plan_type,
        "user_id": user_id,
        "user_email": user_email,
        "user_name": (user.get("name") or user_email or "Anonymous") if user else "Anonymous",
        "company_name": inquiry.company_name,
        "website": inquiry.website,
        "primary_genre": inquiry.primary_genre,
        "top_artist_link": inquiry.top_artist_link,
        "team_size": inquiry.team_size,
        "roster_size": inquiry.roster_size,
        "seat_count": inquiry.seat_count,
        "seat_contacts": inquiry.seat_contacts,
        "catalog_size": inquiry.catalog_size,
        "instagram": inquiry.instagram,
        "spotify": inquiry.spotify,
        "youtube": inquiry.youtube,
        "admin_1_name": inquiry.admin_1_name,
        "admin_1_email": inquiry.admin_1_email,
        "admin_2_name": inquiry.admin_2_name,
        "admin_2_email": inquiry.admin_2_email,
        "admin_3_name": inquiry.admin_3_name,
        "admin_3_email": inquiry.admin_3_email,
        "terms_accepted": inquiry.terms_accepted,
        "monthly_listeners": inquiry.monthly_listeners,
        "description": inquiry.description,
        "status": "pending",
        "created_at": datetime.now(timezone.utc).isoformat()
    }
    await db.partner_applications.insert_one(app_doc)
    return serialize_partner_application(app_doc)


async def get_approved_enterprise_application_for_user(user: dict, application_id: Optional[str] = None) -> Optional[dict]:
    user_id = user.get("_id")
    user_email = (user.get("email") or "").lower().strip()
    query: dict = {"plan_type": "enterprise", "status": {"$in": ["approved", "approved_pending_payment"]}}
    if application_id:
        query["id"] = application_id
    else:
        if user_id:
            query["$or"] = [{"user_id": user_id}, {"user_email": user_email}] if user_email else [{"user_id": user_id}]
        elif user_email:
            query["user_email"] = user_email
    app = await db.partner_applications.find_one(query)
    if not app:
        return None
    if user_id and app.get("user_id") and app.get("user_id") != user_id:
        return None
    if user_email and (app.get("user_email") or "").lower().strip() != user_email:
        return None
    return app


def serialize_career_listing(listing: dict) -> dict:
    serialized = dict(listing)
    if "_id" in serialized:
        serialized["_id"] = str(serialized["_id"])
    return serialized


def serialize_career_application(application: dict) -> dict:
    serialized = dict(application)
    if "_id" in serialized:
        serialized["_id"] = str(serialized["_id"])
    if serialized.get("status") == "new":
        serialized["status"] = "submitted"
    elif not (serialized.get("status") or "").strip():
        serialized["status"] = "submitted"
    return serialized


def serialize_partner_application(application: dict) -> dict:
    serialized = dict(application)
    if "_id" in serialized:
        serialized["_id"] = str(serialized["_id"])
    if serialized.get("user_id") is not None:
        serialized["user_id"] = str(serialized["user_id"])
    if serialized.get("status") == "new":
        serialized["status"] = "submitted"
    elif not (serialized.get("status") or "").strip():
        serialized["status"] = "submitted"
    return serialized


def normalize_career_application_status(value: Optional[str]) -> str:
    status = (value or "submitted").strip().lower()
    return "submitted" if status == "new" else status


def remove_career_application_resume(application: dict) -> None:
    resume_path = application.get("resume_path")
    if resume_path:
        remove_file_if_exists(Path(resume_path))


def get_career_application_status_email_copy(status: str) -> tuple[str, str, str]:
    normalized = (status or "submitted").strip().lower()
    if normalized == "hired":
        return (
            "You're In",
            "Congratulations, we’d love to move forward with you.",
            "Your application has been marked as hired. Our team will follow up with the next steps soon.",
        )
    if normalized == "rejected":
        return (
            "Application Update",
            "Thank you for applying to The Record Base.",
            "After reviewing your application, we have decided not to move forward at this time.",
        )
    if normalized == "interview":
        return (
            "Interview Next Steps",
            "We’d like to keep the conversation going.",
            "Your application has moved to the interview stage. We’ll reach out with next steps soon.",
        )
    if normalized == "reviewed":
        return (
            "Application Reviewed",
            "Thanks for applying to The Record Base.",
            "We’ve reviewed your application and it is currently under consideration.",
        )
    if normalized == "submitted":
        return (
            "Application Received",
            "Thanks for applying to The Record Base.",
            "We received your application and uploaded resume successfully.",
        )
    return (
        "Application Update",
        "Your application status changed.",
        f"Your application status is now {normalized.replace('_', ' ')}.",
    )


async def send_career_application_status_email(*, to_email: str, application: dict, status: str, notes: Optional[str] = None) -> None:
    subject_tag, heading, body = get_career_application_status_email_copy(status)
    role_name = application.get("listing_title") or "the role you applied for"
    notes_html = ""
    if notes:
        notes_html = f"""
        <div style="background: #111111; border: 1px solid #222222; border-radius: 8px; padding: 20px; margin: 20px 0;">
            <p style="color: #6b7280; font-size: 13px; margin: 0 0 6px 0;">Notes</p>
            <p style="color: #ffffff; font-size: 14px; margin: 0; white-space: pre-wrap;">{notes.replace(chr(10), '<br/>')}</p>
        </div>
        """
    html = f"""
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; background: #0a0a0a; padding: 32px; border-radius: 12px;">
        <h2 style="color: #ffffff; margin: 0 0 10px 0; font-size: 20px;">{heading}</h2>
        <p style="color: #9ca3af; font-size: 14px; margin: 0 0 20px 0;">
            Update for <strong>{application.get("full_name", "there")}</strong> regarding <strong>{role_name}</strong>.
        </p>
        <div style="background: #111111; border: 1px solid #222222; border-radius: 8px; padding: 20px;">
            <p style="color: #ffffff; font-size: 14px; margin: 0;">{body}</p>
        </div>
        {notes_html}
        <p style="color: #9ca3af; text-align: center; font-size: 13px; margin: 24px 0 0 0;">
            The Record Base Careers
        </p>
    </div>
    """
    await send_notification_email(to_email, f"{role_name} - {subject_tag}", html)


def has_team_access(user: dict) -> bool:
    plan = get_user_plan(user)
    if user.get("team_id"):
        return True
    if user.get("role") in {"label_owner", "label_manager"}:
        return True
    if plan not in TEAM_ENABLED_PLANS:
        return False
    if plan == "label":
        return True
    if plan in SELF_SERVE_PAID_PLANS:
        return bool(user.get("has_paid_subscription") and user.get("active_paid_plan") == plan)
    return bool(user.get("team_access_enabled") or plan == "enterprise")


def has_enterprise_portal_access(user: dict) -> bool:
    if user.get("role") in INTERNAL_ROLES:
        return True
    plan = get_user_plan(user)
    if plan == "enterprise" or any(
        str(user.get(field) or "").strip().lower() == "enterprise"
        for field in ("plan", "active_paid_plan", "current_plan", "subscription_plan", "plan_type")
    ):
        return True
    return bool(user.get("enterprise_portal_enabled") or user.get("enterprise_access_enabled") or user.get("enterprise_partner"))


def has_artist_site_access(user: dict) -> bool:
    if user.get("role") in INTERNAL_ROLES:
        return True
    if user.get("role") in {"label_owner", "label_manager"} and user.get("team_id"):
        return True
    plan = get_user_plan(user)
    if plan in {"label", "enterprise"}:
        return True
    if user.get("enterprise_portal_enabled") or user.get("enterprise_access_enabled") or user.get("enterprise_partner"):
        return True
    return plan == "artist" or user.get("role") == "artist"


def has_free_artist_site_access(user: dict) -> bool:
    if user.get("role") in INTERNAL_ROLES:
        return True
    if user.get("role") in {"label_owner", "label_manager"} and user.get("team_id"):
        return True
    plan = get_user_plan(user)
    if plan in {"label", "enterprise"}:
        return True
    if any(
        str(user.get(field) or "").strip().lower() == "enterprise"
        for field in ("plan", "active_paid_plan", "current_plan", "subscription_plan", "plan_type")
    ):
        return True
    return bool(user.get("enterprise_portal_enabled") or user.get("enterprise_access_enabled") or user.get("enterprise_partner"))


def can_manage_team_members(user: dict) -> bool:
    if user.get("role") in INTERNAL_ROLES:
        return True
    if user.get("role") in {"label_owner", "label_manager"}:
        return True
    plan = get_user_plan(user)
    if plan == "label" or plan == "enterprise":
        return True
    if plan == "manager":
        return bool(user.get("has_paid_subscription") and user.get("active_paid_plan") == plan)
    return False


def can_manage_artist_earnings(user: dict) -> bool:
    if user.get("role") in INTERNAL_ROLES:
        return True
    if user.get("role") in {"label_owner", "label_manager"}:
        return True
    plan = get_user_plan(user)
    if plan not in {"manager", "label", "enterprise"}:
        return False
    if plan in SELF_SERVE_PAID_PLANS:
        return bool(user.get("has_paid_subscription") and user.get("active_paid_plan") == plan)
    return True


def require_non_viewer(user: dict, detail: str = "Viewer accounts are read-only") -> None:
    if user.get("role") == "viewer":
        raise HTTPException(status_code=403, detail=detail)


def has_video_distribution_access(user: dict) -> bool:
    return bool(user.get("role")) and user.get("role") != "viewer"


def get_active_ban_message(user: dict) -> Optional[str]:
    banned_at = user.get("banned_at")
    banned_until = user.get("banned_until")
    if not banned_at:
        return None
    if banned_until:
        try:
            banned_until_dt = datetime.fromisoformat(banned_until)
            if banned_until_dt <= datetime.now(timezone.utc):
                return None
            return f"Your account is banned until {banned_until_dt.strftime('%B %d, %Y at %I:%M %p UTC')}. {user.get('banned_reason') or 'Please contact support if you believe this is a mistake.'}"
        except Exception:
            return user.get("banned_reason") or "Your account is currently banned."
    return user.get("banned_reason") or "Your account is currently banned."


def has_artist_roster_access(user: dict) -> bool:
    if user.get("role") in INTERNAL_ROLES:
        return True
    if user.get("role") in {"label_owner", "label_manager"}:
        return True
    plan = get_user_plan(user)
    if plan not in {"manager", "label", "enterprise"}:
        return False
    if plan in SELF_SERVE_PAID_PLANS:
        return bool(user.get("has_paid_subscription") and user.get("active_paid_plan") == plan)
    return True


def get_effective_team_id(user: dict) -> Optional[str]:
    if user.get("team_id"):
        return user["team_id"]
    if user.get("role") == "label_owner":
        return str(user.get("_id") or "")
    return None


def get_artist_profile_scope_query(user: dict) -> dict:
    if user.get("role") in INTERNAL_ROLES:
        return {}

    effective_team_id = get_effective_team_id(user)
    clauses = []

    if user.get("_id"):
        clauses.append({"owner_user_id": user["_id"]})

    if effective_team_id:
        clauses.append({"team_id": effective_team_id})
        if ObjectId.is_valid(str(effective_team_id)):
            clauses.append({"owner_user_id": ObjectId(str(effective_team_id))})

    unique_clauses = []
    seen = set()
    for clause in clauses:
        key = tuple(sorted((field, str(value)) for field, value in clause.items()))
        if key in seen:
            continue
        seen.add(key)
        unique_clauses.append(clause)

    if not unique_clauses:
        return {"owner_user_id": user.get("_id")}
    if len(unique_clauses) == 1:
        return unique_clauses[0]
    return {"$or": unique_clauses}


def get_artist_profile_owner_id(user: dict):
    effective_team_id = get_effective_team_id(user)
    if effective_team_id and ObjectId.is_valid(str(effective_team_id)):
        return ObjectId(str(effective_team_id))
    return user.get("_id")


def get_release_scope_query(user: dict) -> dict:
    if user.get("role") in INTERNAL_ROLES:
        return {"user_id": user["_id"]}
    effective_team_id = get_effective_team_id(user)
    if effective_team_id:
        return {"$or": [{"user_id": user["_id"]}, {"team_id": effective_team_id}]}
    return {"user_id": user["_id"]}


def can_access_release(user: dict, release: dict) -> bool:
    if user.get("role") in INTERNAL_ROLES:
        return True
    if release.get("user_id") == user.get("_id"):
        return True
    effective_team_id = get_effective_team_id(user)
    return bool(effective_team_id and release.get("team_id") and effective_team_id == release.get("team_id"))


def can_access_video_distribution(user: dict, release: Optional[dict] = None) -> bool:
    if user.get("role") in INTERNAL_ROLES:
        return True
    if not release:
        return False
    if (release.get("video_distribution_payment_status") or "").strip().lower() == "paid":
        return True
    return bool(release.get("video_distribution_paid_at"))


def is_release_marked_video_paid(release: Optional[dict]) -> bool:
    if not release:
        return False
    if (release.get("video_distribution_payment_status") or "").strip().lower() == "paid":
        return True
    return bool(release.get("video_distribution_paid_at"))


async def has_paid_video_distribution_transaction(release_id: str) -> bool:
    release_id = (release_id or "").strip()
    if not release_id:
        return False
    txn = await db.payment_transactions.find_one(
        {
            "release_id": release_id,
            "purpose": "video_distribution",
            "payment_status": "paid",
        },
        {"_id": 0},
    )
    return bool(txn)


async def has_paid_vevo_channel_transaction(release_id: str) -> bool:
    release_id = (release_id or "").strip()
    if not release_id:
        return False
    txn = await db.payment_transactions.find_one(
        {
            "release_id": release_id,
            "purpose": "vevo_channel_creation",
            "payment_status": "paid",
        },
        {"_id": 0},
    )
    return bool(txn)


async def has_paid_priority_release_transaction(release_id: str) -> bool:
    release_id = (release_id or "").strip()
    if not release_id:
        return False
    txn = await db.payment_transactions.find_one(
        {
            "release_id": release_id,
            "purpose": "priority_release",
            "payment_status": "paid",
        },
        {"_id": 0},
    )
    return bool(txn)


async def get_latest_vevo_channel_signup(user_id):
    if not user_id:
        return None
    return await db.vevo_channel_signups.find_one(
        {"user_id": user_id},
        {"_id": 0},
        sort=[("created_at", -1)],
    )


async def has_approved_user_vevo_channel(user_id) -> bool:
    signup = await db.vevo_channel_signups.find_one(
        {
            "user_id": user_id,
            "payment_status": "paid",
            "review_status": "approved",
        },
        {"_id": 0},
        sort=[("updated_at", -1)],
    )
    return bool(signup)


async def is_vevo_channel_ready(release: dict) -> bool:
    action = (release.get("vevo_channel_action") or "").strip().lower()
    if not action:
        return True
    if action == "existing":
        if bool((release.get("vevo_channel_reference") or "").strip()):
            return True
        try:
            release_user = await db.users.find_one({"_id": release.get("user_id")}, {"vevo_channel_status": 1, "vevo_channel_review_status": 1})
        except Exception:
            release_user = None
        return (release_user or {}).get("vevo_channel_status") == "approved" or (release_user or {}).get("vevo_channel_review_status") == "approved"
    if action == "create":
        if (release.get("vevo_channel_review_status") or "").strip().lower() == "approved" and (release.get("vevo_channel_payment_status") or "").strip().lower() == "paid":
            return True
        try:
            release_user = await db.users.find_one({"_id": release.get("user_id")}, {"vevo_channel_status": 1, "vevo_channel_review_status": 1})
        except Exception:
            release_user = None
        return (release_user or {}).get("vevo_channel_status") == "approved" or (release_user or {}).get("vevo_channel_review_status") == "approved"
    return False


def normalize_vevo_channel_review_status(value: Optional[str]) -> Optional[str]:
    normalized = (value or "").strip().lower() or None
    if normalized in {None, "pending", "approved", "rejected"}:
        return normalized
    raise HTTPException(status_code=400, detail="Invalid VEVO channel review status")


def get_audio_file_path(release_id: str, extension: str = "wav") -> Path:
    return AUDIO_UPLOAD_DIR / f"{release_id}_audio.{extension}"


def get_track_audio_file_path(release_id: str, track_number: int, extension: str = "wav") -> Path:
    if track_number == 1:
        return get_audio_file_path(release_id, extension)
    return AUDIO_UPLOAD_DIR / f"{release_id}_track_{track_number}.{extension}"


def get_audio_file_candidates(release_id: str) -> List[Path]:
    return sorted(AUDIO_UPLOAD_DIR.glob(f"{release_id}_audio.*"))


def get_artwork_file_candidates(release_id: str) -> List[Path]:
    return sorted(ARTWORK_UPLOAD_DIR.glob(f"{release_id}_artwork.*"))


def get_video_file_path(release_id: str, extension: str = "mp4") -> Path:
    return VIDEO_UPLOAD_DIR / f"{release_id}_video.{extension}"


def get_video_file_candidates(release_id: str) -> List[Path]:
    return sorted(VIDEO_UPLOAD_DIR.glob(f"{release_id}_video.*"))


def get_video_preview_file_path(release_id: str) -> Path:
    return VIDEO_UPLOAD_DIR / f"{release_id}_video_preview_v2.mp4"


def get_video_scan_model() -> str:
    return (
        os.environ.get("VIDEO_MODERATION_AI_MODEL")
        or os.environ.get("ADMIN_VIDEO_AI_MODEL")
        or os.environ.get("ADMIN_QUEUE_AI_MODEL")
        or ""
    ).strip()


def get_video_scan_provider() -> str:
    provider = (
        os.environ.get("VIDEO_MODERATION_AI_PROVIDER")
        or os.environ.get("ADMIN_VIDEO_AI_PROVIDER")
        or ""
    ).strip().lower()
    if provider in {"openai", "ollama"}:
        return provider
    if (os.environ.get("OLLAMA_HOST") or os.environ.get("OLLAMA_API_BASE") or "").strip():
        return "ollama"
    return "openai"


def get_release_explicit_value(release_data: "ReleaseCreate") -> bool:
    if release_data.is_explicit is not None:
        return bool(release_data.is_explicit)
    return bool(release_data.explicit)


def slugify_text(value: Optional[str]) -> str:
    cleaned = "".join(char.lower() if char.isalnum() else "-" for char in (value or "").strip())
    while "--" in cleaned:
        cleaned = cleaned.replace("--", "-")
    return cleaned.strip("-")


async def ensure_unique_release_slug(base_slug: str, release_id: Optional[str] = None) -> str:
    normalized = slugify_text(base_slug) or f"release-{uuid.uuid4().hex[:6]}"
    slug = normalized
    suffix = 2
    while True:
        existing = await db.releases.find_one({"promo_slug": slug}, {"id": 1})
        if not existing or existing.get("id") == release_id:
            return slug
        slug = f"{normalized}-{suffix}"
        suffix += 1


async def build_release_slug(title: str, primary_artists: Optional[List[str]], release_id: Optional[str] = None) -> str:
    artist_part = slugify_text((primary_artists or ["artist"])[0] if primary_artists else "artist")
    title_part = slugify_text(title or "release")
    return await ensure_unique_release_slug(f"{artist_part}-{title_part}", release_id=release_id)


def build_release_urls(release: dict) -> dict:
    release_ref = release.get("promo_slug") or release.get("id")
    release_id = (release.get("id") or "").strip()
    is_video_release = (release.get("distribution_mode") or "music").strip().lower() == "video"
    return {
        "smart_link_url": f"{FRONTEND_URL}/s/{release_ref}",
        "pre_save_url": f"{FRONTEND_URL}/pre-save/{release_ref}",
        "video_preview_url": f"{PUBLIC_API_BASE_URL}/api/releases/{release_id}/video-preview" if is_video_release and release_id and release.get("video_path") else None,
    }


async def get_release_by_ref(release_ref: str) -> Optional[dict]:
    return await db.releases.find_one(
        {"$or": [{"id": release_ref}, {"promo_slug": release_ref}]},
        {"_id": 0},
    )


async def ensure_unique_news_slug(base_slug: str, post_id: Optional[str] = None) -> str:
    normalized = slugify_text(base_slug) or f"news-{uuid.uuid4().hex[:6]}"
    slug = normalized
    suffix = 2
    while True:
        existing = await db.news_posts.find_one({"slug": slug}, {"id": 1})
        if not existing or existing.get("id") == post_id:
            return slug
        slug = f"{normalized}-{suffix}"
        suffix += 1


def serialize_public_release(release: dict) -> dict:
    release_date = release.get("release_date")
    release_day_reached = is_release_live_by_date(release_date)
    is_live = release.get("status") == "distributed" and release_day_reached
    can_stream = is_live and bool(release.get("audio_path"))
    pre_save_eligible = release.get("status") in {"approved", "distributed"} and not release_day_reached

    return {
        "id": release["id"],
        "title": release.get("title", "Untitled Release"),
        "primary_artists": release.get("primary_artists", []),
        "artwork_url": build_public_upload_url(release.get("artwork_path")),
        "audio_url": f"{PUBLIC_API_BASE_URL}/api/public/releases/{release['id']}/stream" if can_stream else None,
        "can_stream": can_stream,
        "spotify_uri": release.get("spotify_uri"),
        "apple_uri": release.get("apple_uri"),
        "spotify_release_url": (release.get("spotify_release_url") or "").strip() or None,
        "apple_music_release_url": (release.get("apple_music_release_url") or "").strip() or None,
        "label_name": get_release_display_label(release),
        "release_date": release_date,
        "pre_save_eligible": pre_save_eligible,
        "is_live": is_live,
        "promo_slug": release.get("promo_slug"),
        **build_release_urls(release),
        "platform_links": build_platform_links(release) if is_live else {},
        "marketing_settings": normalize_marketing_settings(release.get("marketing_settings")),
    }


def build_platform_links(release: dict) -> dict:
    links = {
        "spotify": (release.get("spotify_release_url") or "").strip(),
        "apple_music": (release.get("apple_music_release_url") or "").strip(),
    }
    return {key: value for key, value in links.items() if value}


def normalize_marketing_settings(settings: Optional[dict]) -> dict:
    raw = dict(settings or {})
    theme_key = (raw.get("theme_key") or "midnight").strip() or "midnight"
    accent_color = (raw.get("accent_color") or "#0070f3").strip() or "#0070f3"
    headline = (raw.get("headline") or "").strip() or None
    fan_message = (raw.get("fan_message") or "").strip() or None
    enable_email_capture = raw.get("enable_email_capture")
    if enable_email_capture is None:
        enable_email_capture = True
    return {
        "theme_key": theme_key[:32],
        "accent_color": accent_color[:24],
        "headline": headline[:120] if headline else None,
        "fan_message": fan_message[:240] if fan_message else None,
        "enable_email_capture": bool(enable_email_capture),
    }


def serialize_help_article(article: dict) -> dict:
    serialized = dict(article)
    if "_id" in serialized:
        serialized["_id"] = str(serialized["_id"])
    return serialized


def serialize_news_post(post: dict) -> dict:
    serialized = dict(post)
    if "_id" in serialized:
        serialized["_id"] = str(serialized["_id"])
    return serialized


def get_default_announcement_banner() -> dict:
    return {
        "enabled": False,
        "title": "",
        "message": "",
        "cta_label": None,
        "cta_url": None,
        "tone": "info",
        "dismissible": True,
        "updated_at": None,
        "created_at": None,
    }


def serialize_announcement_banner(banner: Optional[dict]) -> dict:
    base = get_default_announcement_banner()
    if not banner:
        return base
    serialized = {**base, **banner}
    if "_id" in serialized:
        serialized["_id"] = str(serialized["_id"])
    return serialized


def build_public_status_components(*, maintenance_mode: bool, help_articles_count: int) -> list[dict]:
    if maintenance_mode:
        base_status = "degraded"
    else:
        base_status = "operational"

    return [
        {
            "key": "portal",
            "label": "Customer Portal",
            "status": base_status,
            "description": "Artist and label workspace for releases, uploads, and account tools.",
        },
        {
            "key": "support",
            "label": "Support Center",
            "status": "operational",
            "description": f"{help_articles_count} help article{'s' if help_articles_count != 1 else ''} published for guided self-service.",
        },
        {
            "key": "billing",
            "label": "Billing",
            "status": base_status,
            "description": "Subscriptions, checkout, and payment handling for paid plans.",
        },
        {
            "key": "public",
            "label": "Public Pages",
            "status": "operational",
            "description": "Marketing pages, artist pages, and legal content remain publicly reachable.",
        },
        {
            "key": "secure-storage",
            "label": "Secure Storage",
            "status": "operational",
            "description": "Compliance documents remain encrypted and access controlled.",
        },
    ]


def build_public_status_overview(*, maintenance_mode: bool, version: str, help_articles_count: int, announcement: dict) -> dict:
    components = build_public_status_components(
        maintenance_mode=maintenance_mode,
        help_articles_count=help_articles_count,
    )
    operational_components = [component for component in components if component["status"] == "operational"]
    degraded_components = [component for component in components if component["status"] != "operational"]

    if maintenance_mode:
        headline = "Maintenance mode is active"
        summary = "The platform is intentionally paused for maintenance. Public pages may still load, but account actions should be treated as limited until the maintenance banner clears."
        watchouts = [
            "Interactive account actions may be paused during maintenance.",
            "Please refresh the status page after the maintenance banner clears.",
        ]
    elif degraded_components:
        headline = "Some services need attention"
        summary = "Most of the platform is available, but a few surfaces are not fully green yet."
        watchouts = [
            f"{component['label']} is currently {component['status']}."
            for component in degraded_components
        ]
    else:
        headline = "Everything looks healthy"
        summary = "The portal, support center, billing, public pages, and secure storage are all operating normally."
        watchouts = [
            "No active service issues are known right now.",
        ]

    if announcement.get("enabled"):
        watchouts.append((announcement.get("title") or "Announcement").strip() or "Announcement")

    return {
        "headline": headline,
        "summary": summary,
        "working": [component["label"] for component in operational_components],
        "watchouts": watchouts[:4],
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "version": version,
        "tone": "warning" if maintenance_mode or degraded_components else "success",
        "components": components,
    }


LEGAL_PAGE_ORDER = ["privacy", "terms", "copyright", "dmca", "trust"]

LEGAL_PAGE_DEFAULTS = {
    "privacy": {
        "slug": "privacy",
        "key": "legal_page_privacy",
        "eyebrow": "Privacy Policy",
        "title": "How we handle your information",
        "subtitle": None,
        "last_updated": "Last updated: April 12, 2026",
        "intro": "This page is a draft privacy policy for The Record Base and should be reviewed by counsel before publication.",
        "badge_text": None,
        "callout_title": None,
        "callout_body": None,
        "callout_tone": "info",
        "sections": [
            {
                "title": "Information we collect",
                "body": "We may collect account information, contact details, usage data, and content you submit to the platform so we can operate the service and support your account.",
            },
            {
                "title": "How we use information",
                "body": "We use data to provide the service, process releases and support requests, send notifications, improve the product, and maintain security and compliance.",
            },
            {
                "title": "Sharing",
                "body": "We do not sell personal information. We may share data with trusted service providers or when required to operate the platform, fulfill requests, or comply with law.",
            },
            {
                "title": "Your choices",
                "body": "You can update account details in your profile and contact us if you need help with privacy-related requests or account data questions.",
            },
        ],
    },
    "terms": {
        "slug": "terms",
        "key": "legal_page_terms",
        "eyebrow": "Master Agreement",
        "title": "Master Digital Distribution and Terms of Service Agreement",
        "subtitle": None,
        "last_updated": "Version 3.0 - Effective April 13, 2026",
        "intro": "JW Systems LLC (\"The Record Base\") is the distributor and service provider for this platform.",
        "badge_text": None,
        "callout_title": "Important Notice",
        "callout_body": "PLEASE READ CAREFULLY. THIS AGREEMENT CONTAINS INDEMNIFICATION PROVISIONS AND LIMITATIONS OF LIABILITY.",
        "callout_tone": "critical",
        "sections": [
            {
                "title": "Eligibility and Representation",
                "body": "You must be at least 18 years of age to enter into this Agreement. If you are between 13 and 17, your parent or legal guardian must agree to these terms on your behalf and supervise your account. Use by persons under 13 is strictly prohibited.",
            },
            {
                "title": "The Service and Recordings",
                "body": "You grant us a non-exclusive, sub-licensable, worldwide license to reproduce, distribute, and publicly perform your recordings and underlying musical compositions. JW Systems LLC does not take copyright ownership. You retain 100% of your master and publishing rights. You must provide accurate metadata, and we may format it to meet DSP specifications.",
            },
            {
                "title": "Tiers and Compensation",
                "body": "Artist ($0): 90% royalties. Partner (Apply): 95% royalties. Artist+ ($5): 90% royalties + light convenience tools. Growth ($7): more analytics and release control. Label ($10): 100% royalties + custom branding. We pay 100% of what we receive from stores, minus your plan split and third-party processing fees. No payments are released until a valid IRS Form W-9 (US) or W-8BEN (International) is uploaded and verified.",
            },
            {
                "title": "Warranties and Indemnification",
                "body": "You warrant that you own 100% of the rights to the material. You cannot upload remixes, samples, or covers unless you have written permission or have opted into a mechanical licensing service. You agree to indemnify and hold harmless JW Systems LLC and its officers from any claims, damages, or legal costs arising from your content.",
            },
            {
                "title": "Anti-Fraud and Bot Policy",
                "body": "We monitor all streams. If we or a DSP detect artificial streaming, we reserve the right to freeze all royalties, charge an administrative fee of $100 per takedown notice, and terminate your account without refund or payment.",
            },
            {
                "title": "Term and Termination",
                "body": "This Agreement is effective until terminated by either party. You may delete your music at any time; however, metadata may remain in store caches for a period after removal. Upon termination for breach, we will notify all stores to remove your catalog immediately.",
            },
            {
                "title": "Limitation of Liability",
                "body": "JW Systems LLC is not liable for any indirect, incidental, or punitive damages. Our total liability to you is limited to the amount paid by you to us in the 12 months prior to the claim.",
            },
        ],
    },
    "copyright": {
        "slug": "copyright",
        "key": "legal_page_copyright",
        "eyebrow": "Copyright Policy",
        "title": "How we handle copyright concerns",
        "subtitle": None,
        "last_updated": "Last updated: April 12, 2026",
        "intro": "This copyright policy is a draft and should be reviewed by legal counsel before use.",
        "badge_text": None,
        "callout_title": None,
        "callout_body": None,
        "callout_tone": "info",
        "sections": [
            {
                "title": "Reporting infringement",
                "body": "If you believe content on the platform infringes your copyright, send us the relevant links, ownership details, and a clear description of the issue.",
            },
            {
                "title": "Review process",
                "body": "We review takedown requests and may contact the uploader for additional information before removing or restricting content.",
            },
            {
                "title": "False claims",
                "body": "Submitting inaccurate or fraudulent claims can lead to account action and may expose the claimant to legal consequences.",
            },
            {
                "title": "Repeat issues",
                "body": "Accounts involved in repeated infringement or abuse may be suspended or terminated to protect rights holders and the platform.",
            },
        ],
    },
    "dmca": {
        "slug": "dmca",
        "key": "legal_page_dmca",
        "eyebrow": "DMCA Policy",
        "title": "Digital Millennium Copyright Act (DMCA) Policy",
        "subtitle": None,
        "last_updated": None,
        "intro": "The Record Base (\"Company\") respects the intellectual property rights of others and expects its users to do the same. In accordance with the Digital Millennium Copyright Act of 1998, the text of which may be found on the U.S. Copyright Office website, we will respond expeditiously to claims of copyright infringement.",
        "badge_text": None,
        "callout_title": None,
        "callout_body": None,
        "callout_tone": "info",
        "sections": [
            {
                "title": "1. Designated Agent Information",
                "body": "Notifications of claimed infringement should be sent to our Designated Agent:\n\nName: Jaxon West\nCompany: JW Systems LLC\nRegistration Number: DMCA-1071467\nAddress: On file with our designated agent and not displayed yet.\nEmail: legal@therecordbase.com",
            },
            {
                "title": "2. Filing a Takedown Notice",
                "body": "To be effective, a notification of claimed infringement must be a written communication provided to the Designated Agent that includes substantially the following:\n\n1. A physical or electronic signature of a person authorized to act on behalf of the owner of an exclusive right that is allegedly infringed.\n2. Identification of the copyrighted work claimed to have been infringed.\n3. Identification of the material that is claimed to be infringing and information reasonably sufficient to permit the service provider to locate the material (for example, the specific URL).\n4. Information reasonably sufficient to permit us to contact you, such as an address, telephone number, and email address.\n5. A statement that you have a good faith belief that use of the material in the manner complained of is not authorized by the copyright owner, its agent, or the law.\n6. A statement that the information in the notification is accurate, and under penalty of perjury, that you are authorized to act on behalf of the owner.",
            },
            {
                "title": "3. Counter-Notification Procedures",
                "body": "If you believe that material you posted was removed by mistake or misidentification, you may file a counter-notification with our Designated Agent. It must include:\n\n1. Your physical or electronic signature.\n2. Identification of the material that has been removed and the location at which the material appeared before it was removed.\n3. A statement under penalty of perjury that you have a good faith belief that the material was removed or disabled as a result of mistake or misidentification.\n4. Your name, address, and telephone number, and a statement that you consent to the jurisdiction of the Federal District Court for the judicial district in which the address is located (or if you are outside the U.S., for any judicial district in which the service provider may be found).",
            },
            {
                "title": "4. Repeat Infringer Policy",
                "body": "In accordance with the DMCA and other applicable law, The Record Base has adopted a policy of terminating, in appropriate circumstances and at our sole discretion, users who are deemed to be repeat infringers. We may also, at our sole discretion, limit access to the Service and/or terminate the accounts of any users who infringe any intellectual property rights of others, whether or not there is any repeat infringement.",
            }
        ],
    },
    "trust": {
        "slug": "trust",
        "key": "legal_page_trust",
        "eyebrow": "Trust Dashboard",
        "title": "JW Systems LLC",
        "subtitle": None,
        "last_updated": None,
        "intro": "Built to keep release data visible, secure, and easy to verify.",
        "badge_text": "Trust Dashboard",
        "callout_title": None,
        "callout_body": None,
        "callout_tone": "info",
        "sections": [
            {
                "title": "Ownership",
                "body": "100% Artist Ownership Guarantee. Your masters stay yours.",
            },
            {
                "title": "Security",
                "body": "We use Oracle Cloud enterprise security and are a fully compliant Section 512 entity.",
            },
            {
                "title": "Why artists trust the platform",
                "body": "Built to keep release data visible, secure, and easy to verify.",
            },
        ],
    },
}


def legal_page_storage_key(slug: str) -> str:
    return LEGAL_PAGE_DEFAULTS[slug]["key"]


def get_default_legal_page(slug: str) -> dict:
    default = LEGAL_PAGE_DEFAULTS.get(slug)
    if not default:
        raise HTTPException(status_code=404, detail="Legal page not found")
    return copy.deepcopy(default)


def _normalize_legal_section(section: dict) -> Optional[dict]:
    raw = dict(section or {})
    title = (raw.get("title") or "").strip()
    body = (raw.get("body") or "").strip()
    if not title and not body:
        return None
    return {
        "title": title[:160],
        "body": body[:12000],
    }


def _normalize_legal_sections(sections) -> List[dict]:
    normalized = []
    for section in sections or []:
        item = _normalize_legal_section(section)
        if item:
            normalized.append(item)
    return normalized


def serialize_legal_page(page: Optional[dict], slug: str) -> dict:
    base = get_default_legal_page(slug)
    if not page:
        return base

    serialized = {**base, **page}
    if "_id" in serialized:
        serialized["_id"] = str(serialized["_id"])
    serialized["slug"] = slug
    serialized["key"] = legal_page_storage_key(slug)
    serialized["eyebrow"] = (serialized.get("eyebrow") or base["eyebrow"]).strip()
    serialized["title"] = (serialized.get("title") or base["title"]).strip()
    serialized["subtitle"] = (serialized.get("subtitle") or "").strip() or None
    serialized["last_updated"] = (serialized.get("last_updated") or "").strip() or None
    serialized["intro"] = (serialized.get("intro") or "").strip() or None
    serialized["badge_text"] = (serialized.get("badge_text") or "").strip() or None
    serialized["callout_title"] = (serialized.get("callout_title") or "").strip() or None
    serialized["callout_body"] = (serialized.get("callout_body") or "").strip() or None
    serialized["callout_tone"] = (serialized.get("callout_tone") or base.get("callout_tone") or "info").strip().lower()
    if serialized["callout_tone"] not in {"info", "success", "warning", "critical"}:
        serialized["callout_tone"] = base.get("callout_tone") or "info"
    serialized["sections"] = _normalize_legal_sections(serialized.get("sections")) or base["sections"]
    return serialized


def is_release_live_by_date(release_date: Optional[str]) -> bool:
    if not release_date:
        return True
    try:
        return datetime.fromisoformat(release_date).date() <= datetime.now(timezone.utc).date()
    except ValueError:
        return False


def spotify_is_configured() -> bool:
    return bool(SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET and SPOTIFY_REDIRECT_URI)


def build_spotify_auth_url(state: str) -> str:
    query = urlencode({
        "response_type": "code",
        "client_id": SPOTIFY_CLIENT_ID,
        "scope": SPOTIFY_PRESAVE_SCOPES,
        "redirect_uri": SPOTIFY_REDIRECT_URI,
        "state": state,
        "show_dialog": "true",
    })
    return f"https://accounts.spotify.com/authorize?{query}"


async def spotify_post_form(url: str, payload: dict, *, auth_basic: bool = False) -> dict:
    headers = {"Content-Type": "application/x-www-form-urlencoded"}
    if auth_basic:
        token = base64.b64encode(f"{SPOTIFY_CLIENT_ID}:{SPOTIFY_CLIENT_SECRET}".encode("utf-8")).decode("utf-8")
        headers["Authorization"] = f"Basic {token}"

    data = urlencode(payload).encode("utf-8")

    def _send():
        request = UrlRequest(url, data=data, headers=headers, method="POST")
        with urlopen(request, timeout=30) as response:
            return json.loads(response.read().decode("utf-8"))

    try:
        return await asyncio.to_thread(_send)
    except HTTPError as exc:
        body = exc.read().decode("utf-8", errors="ignore")
        logger.error(f"Spotify form POST failed ({url}): {exc.code} {body}")
        detail = "Spotify authorization failed"
        try:
          parsed = json.loads(body) if body else {}
          detail = parsed.get("error_description") or parsed.get("error") or detail
        except Exception:
            if body.strip():
                detail = body.strip()
        raise HTTPException(status_code=502, detail=detail)
    except URLError as exc:
        logger.error(f"Spotify form POST failed ({url}): {exc}")
        raise HTTPException(status_code=502, detail="Spotify authorization failed")


async def spotify_get_json(url: str, access_token: str) -> dict:
    def _send():
        request = UrlRequest(url, headers={"Authorization": f"Bearer {access_token}"}, method="GET")
        with urlopen(request, timeout=30) as response:
            return json.loads(response.read().decode("utf-8"))

    try:
        return await asyncio.to_thread(_send)
    except HTTPError as exc:
        body = exc.read().decode("utf-8", errors="ignore")
        logger.error(f"Spotify GET failed ({url}): {exc.code} {body}")
        raise HTTPException(status_code=502, detail="Spotify request failed")
    except URLError as exc:
        logger.error(f"Spotify GET failed ({url}): {exc}")
        raise HTTPException(status_code=502, detail="Spotify request failed")


async def spotify_put(url: str, access_token: str) -> None:
    def _send():
        request = UrlRequest(url, data=b"", headers={"Authorization": f"Bearer {access_token}"}, method="PUT")
        with urlopen(request, timeout=30) as _response:
            return None

    try:
        await asyncio.to_thread(_send)
    except HTTPError as exc:
        body = exc.read().decode("utf-8", errors="ignore")
        logger.error(f"Spotify PUT failed ({url}): {exc.code} {body}")
        raise HTTPException(status_code=502, detail="Spotify save failed")
    except URLError as exc:
        logger.error(f"Spotify PUT failed ({url}): {exc}")
        raise HTTPException(status_code=502, detail="Spotify save failed")


async def spotify_exchange_code_for_tokens(code: str) -> dict:
    return await spotify_post_form(
        "https://accounts.spotify.com/api/token",
        {
            "grant_type": "authorization_code",
            "code": code,
            "redirect_uri": SPOTIFY_REDIRECT_URI,
        },
        auth_basic=True,
    )


async def spotify_refresh_access_token(refresh_token: str) -> dict:
    return await spotify_post_form(
        "https://accounts.spotify.com/api/token",
        {
            "grant_type": "refresh_token",
            "refresh_token": refresh_token,
        },
        auth_basic=True,
    )


async def spotify_get_app_access_token() -> Optional[str]:
    if not spotify_is_configured():
        return None
    token_payload = await spotify_post_form(
        "https://accounts.spotify.com/api/token",
        {"grant_type": "client_credentials"},
        auth_basic=True,
    )
    return token_payload.get("access_token")


def apple_music_is_configured() -> bool:
    return bool(APPLE_MUSIC_DEVELOPER_TOKEN)


async def apple_music_get_json(url: str) -> dict:
    headers = {"Authorization": f"Bearer {APPLE_MUSIC_DEVELOPER_TOKEN}"}

    def _send():
        request = UrlRequest(url, headers=headers, method="GET")
        with urlopen(request, timeout=30) as response:
            return json.loads(response.read().decode("utf-8"))

    try:
        return await asyncio.to_thread(_send)
    except HTTPError as exc:
        body = exc.read().decode("utf-8", errors="ignore")
        logger.error(f"Apple Music GET failed ({url}): {exc.code} {body}")
        raise HTTPException(status_code=502, detail="Apple Music request failed")
    except URLError as exc:
        logger.error(f"Apple Music GET failed ({url}): {exc}")
        raise HTTPException(status_code=502, detail="Apple Music request failed")


async def _public_web_get_json(url: str, provider_name: str) -> dict:
    headers = {
        "User-Agent": WEB_EVIDENCE_USER_AGENT,
        "Accept": "application/json",
    }

    def _send():
        response = requests.get(
            url,
            headers=headers,
            timeout=WEB_EVIDENCE_TIMEOUT_SECONDS,
        )
        response.raise_for_status()
        return response.json()

    try:
        return await asyncio.to_thread(_send)
    except requests.HTTPError as exc:
        response = getattr(exc, "response", None)
        body = (response.text if response is not None else str(exc)) or ""
        logger.error(f"{provider_name} GET failed ({url}): {getattr(response, 'status_code', 'error')} {body}")
        raise HTTPException(status_code=502, detail=f"{provider_name} request failed")
    except requests.RequestException as exc:
        logger.error(f"{provider_name} GET failed ({url}): {exc}")
        raise HTTPException(status_code=502, detail=f"{provider_name} request failed")


def _musicbrainz_artist_text(item: dict) -> str:
    artist_credit = item.get("artist-credit") or item.get("artist_credit") or []
    artist_names = []
    for artist in artist_credit:
        if not isinstance(artist, dict):
            continue
        name = (artist.get("name") or artist.get("artist", {}).get("name") or "").strip()
        if name:
            artist_names.append(name)
    if artist_names:
        return ", ".join(artist_names)
    return (item.get("artist") or item.get("artist_name") or "").strip()


def _musicbrainz_release_title(item: dict) -> str:
    return (item.get("title") or item.get("release") or item.get("releasegroup") or "").strip()


async def musicbrainz_find_recording_by_isrc(isrc: Optional[str]) -> Optional[dict]:
    normalized_isrc = sanitize_export_code(isrc)
    if not WEB_EVIDENCE_ENABLED or not normalized_isrc:
        return None

    query = quote_plus(f"isrc:{normalized_isrc}")
    result = await _public_web_get_json(
        f"https://musicbrainz.org/ws/2/recording?query={query}&fmt=json&limit={WEB_EVIDENCE_SEARCH_LIMIT}",
        "MusicBrainz",
    )
    recordings = (result or {}).get("recordings") or []
    if not recordings:
        return None

    recording = recordings[0]
    artist_text = _musicbrainz_artist_text(recording)
    title = (recording.get("title") or "").strip()
    release_title = None
    release_list = recording.get("releases") or []
    if release_list and isinstance(release_list[0], dict):
        release_title = _musicbrainz_release_title(release_list[0]) or None

    return {
        "id": recording.get("id"),
        "url": f"https://musicbrainz.org/recording/{recording.get('id')}",
        "name": title,
        "artist_text": artist_text,
        "release_title": release_title,
        "isrc": normalized_isrc,
    }


async def musicbrainz_find_release_by_upc(upc: Optional[str]) -> Optional[dict]:
    normalized_upc = sanitize_export_code(upc)
    if not WEB_EVIDENCE_ENABLED or not normalized_upc:
        return None

    query = quote_plus(f"barcode:{normalized_upc}")
    result = await _public_web_get_json(
        f"https://musicbrainz.org/ws/2/release?query={query}&fmt=json&limit={WEB_EVIDENCE_SEARCH_LIMIT}",
        "MusicBrainz",
    )
    releases = (result or {}).get("releases") or []
    if not releases:
        return None

    release = releases[0]
    artist_text = _musicbrainz_artist_text(release)
    title = _musicbrainz_release_title(release)
    return {
        "id": release.get("id"),
        "url": f"https://musicbrainz.org/release/{release.get('id')}",
        "name": title,
        "artist_text": artist_text,
        "upc": normalized_upc,
    }


async def musicbrainz_search_recording_by_title_artist(title: Optional[str], artist_text: Optional[str]) -> Optional[dict]:
    normalized_title = (title or "").strip()
    normalized_artist = (artist_text or "").strip()
    if not WEB_EVIDENCE_ENABLED or not normalized_title:
        return None

    query_parts = [f'recording:"{normalized_title}"']
    if normalized_artist:
        query_parts.append(f'artist:"{normalized_artist}"')
    query = quote_plus(" AND ".join(query_parts))
    result = await _public_web_get_json(
        f"https://musicbrainz.org/ws/2/recording?query={query}&fmt=json&limit={WEB_EVIDENCE_SEARCH_LIMIT}",
        "MusicBrainz",
    )
    recordings = (result or {}).get("recordings") or []
    if not recordings:
        return None

    for recording in recordings:
        candidate_title = (recording.get("title") or "").strip()
        candidate_artist_text = _musicbrainz_artist_text(recording)
        if normalize_catalog_text(candidate_title) == normalize_catalog_text(normalized_title) and (
            catalog_artist_overlap(candidate_artist_text, split_catalog_artists(normalized_artist)) or not normalized_artist
        ):
            return {
                "id": recording.get("id"),
                "url": f"https://musicbrainz.org/recording/{recording.get('id')}",
                "name": candidate_title,
                "artist_text": candidate_artist_text,
                "release_title": _musicbrainz_release_title((recording.get("releases") or [{}])[0]) if recording.get("releases") else None,
            }
    return None


async def musicbrainz_search_release_by_title_artist(title: Optional[str], artist_text: Optional[str]) -> Optional[dict]:
    normalized_title = (title or "").strip()
    normalized_artist = (artist_text or "").strip()
    if not WEB_EVIDENCE_ENABLED or not normalized_title:
        return None

    query_parts = [f'release:"{normalized_title}"']
    if normalized_artist:
        query_parts.append(f'artist:"{normalized_artist}"')
    query = quote_plus(" AND ".join(query_parts))
    result = await _public_web_get_json(
        f"https://musicbrainz.org/ws/2/release?query={query}&fmt=json&limit={WEB_EVIDENCE_SEARCH_LIMIT}",
        "MusicBrainz",
    )
    releases = (result or {}).get("releases") or []
    if not releases:
        return None

    for release in releases:
        candidate_title = _musicbrainz_release_title(release)
        candidate_artist_text = _musicbrainz_artist_text(release)
        if normalize_catalog_text(candidate_title) == normalize_catalog_text(normalized_title) and (
            catalog_artist_overlap(candidate_artist_text, split_catalog_artists(normalized_artist)) or not normalized_artist
        ):
            return {
                "id": release.get("id"),
                "url": f"https://musicbrainz.org/release/{release.get('id')}",
                "name": candidate_title,
                "artist_text": candidate_artist_text,
            }
    return None


async def wikipedia_search_page_by_title_artist(title: Optional[str], artist_text: Optional[str]) -> Optional[dict]:
    normalized_title = (title or "").strip()
    normalized_artist = (artist_text or "").strip()
    if not WEB_EVIDENCE_ENABLED or not normalized_title:
        return None

    query = normalized_title
    if normalized_artist:
        query = f"{normalized_title} {normalized_artist}"
    params = {
        "action": "opensearch",
        "search": query,
        "namespace": "0",
        "limit": str(WEB_EVIDENCE_SEARCH_LIMIT),
        "format": "json",
    }
    search_url = f"https://en.wikipedia.org/w/api.php?{urlencode(params)}"
    result = await _public_web_get_json(search_url, "Wikipedia")
    titles = result[1] if isinstance(result, list) and len(result) > 1 else []
    urls = result[3] if isinstance(result, list) and len(result) > 3 else []
    if not titles or not urls:
        return None

    for index, candidate_title in enumerate(titles):
        candidate_url = urls[index] if index < len(urls) else None
        if normalize_catalog_text(candidate_title) == normalize_catalog_text(normalized_title):
            return {
                "id": candidate_url,
                "url": candidate_url,
                "name": candidate_title,
                "artist_text": normalized_artist or None,
            }
    return None


async def spotify_find_album_by_upc(upc: Optional[str]) -> Optional[dict]:
    normalized_upc = sanitize_export_code(upc)
    if not normalized_upc or not spotify_is_configured():
        return None
    access_token = await spotify_get_app_access_token()
    if not access_token:
        return None

    query = quote_plus(f"upc:{normalized_upc}")
    result = await spotify_get_json(
        f"https://api.spotify.com/v1/search?q={query}&type=album&limit=1",
        access_token,
    )
    items = ((result or {}).get("albums") or {}).get("items") or []
    if not items:
        return None
    album = items[0]
    artist_names = [artist.get("name", "").strip() for artist in (album.get("artists") or []) if artist.get("name", "").strip()]
    urls = album.get("external_urls") or {}
    return {
        "id": album.get("id"),
        "url": urls.get("spotify"),
        "name": album.get("name"),
        "artist_text": ", ".join(artist_names),
    }


async def spotify_find_track_by_isrc(isrc: Optional[str]) -> Optional[dict]:
    normalized_isrc = sanitize_export_code(isrc)
    if not normalized_isrc or not spotify_is_configured():
        return None
    access_token = await spotify_get_app_access_token()
    if not access_token:
        return None

    query = quote_plus(f"isrc:{normalized_isrc}")
    result = await spotify_get_json(
        f"https://api.spotify.com/v1/search?q={query}&type=track&limit=5",
        access_token,
    )
    items = ((result or {}).get("tracks") or {}).get("items") or []
    if not items:
        return None

    track = items[0]
    artist_names = [artist.get("name", "").strip() for artist in (track.get("artists") or []) if artist.get("name", "").strip()]
    urls = track.get("external_urls") or {}
    return {
        "id": track.get("id"),
        "url": urls.get("spotify"),
        "name": track.get("name"),
        "artist_text": ", ".join(artist_names),
        "album_name": (track.get("album") or {}).get("name"),
        "isrc": (track.get("external_ids") or {}).get("isrc"),
    }


async def spotify_search_track_by_title_artist(title: Optional[str], artist_text: Optional[str]) -> Optional[dict]:
    normalized_title = (title or "").strip()
    normalized_artist = (artist_text or "").strip()
    if not normalized_title or not spotify_is_configured():
        return None

    access_token = await spotify_get_app_access_token()
    if not access_token:
        return None

    search_terms = [f'track:"{normalized_title}"']
    if normalized_artist:
        search_terms.append(f'artist:"{normalized_artist}"')
    query = quote_plus(" ".join(search_terms))
    result = await spotify_get_json(
        f"https://api.spotify.com/v1/search?q={query}&type=track&limit=5",
        access_token,
    )
    items = ((result or {}).get("tracks") or {}).get("items") or []
    if not items:
        return None

    track = items[0]
    artist_names = [artist.get("name", "").strip() for artist in (track.get("artists") or []) if artist.get("name", "").strip()]
    urls = track.get("external_urls") or {}
    return {
        "id": track.get("id"),
        "url": urls.get("spotify"),
        "name": track.get("name"),
        "artist_text": ", ".join(artist_names),
        "album_name": (track.get("album") or {}).get("name"),
        "isrc": (track.get("external_ids") or {}).get("isrc"),
    }


async def apple_music_find_song_by_isrc(isrc: Optional[str]) -> Optional[dict]:
    normalized_isrc = sanitize_export_code(isrc)
    if not normalized_isrc or not apple_music_is_configured():
        return None

    query = quote_plus(normalized_isrc)
    result = await apple_music_get_json(
        f"https://api.music.apple.com/v1/catalog/{APPLE_MUSIC_STOREFRONT}/songs?filter[isrc]={query}&limit=25",
    )
    items = ((result or {}).get("data") or [])
    if not items:
        return None

    song = items[0]
    attributes = song.get("attributes") or {}
    return {
        "id": song.get("id"),
        "url": attributes.get("url"),
        "name": attributes.get("name"),
        "artist_text": attributes.get("artistName"),
        "album_name": attributes.get("albumName"),
        "isrc": attributes.get("isrc"),
    }


async def apple_music_find_album_by_upc(upc: Optional[str]) -> Optional[dict]:
    normalized_upc = sanitize_export_code(upc)
    if not normalized_upc or not apple_music_is_configured():
        return None

    query = quote_plus(normalized_upc)
    result = await apple_music_get_json(
        f"https://api.music.apple.com/v1/catalog/{APPLE_MUSIC_STOREFRONT}/albums?filter[upc]={query}&limit=25",
    )
    items = ((result or {}).get("data") or [])
    if not items:
        return None

    album = items[0]
    attributes = album.get("attributes") or {}
    return {
        "id": album.get("id"),
        "url": attributes.get("url"),
        "name": attributes.get("name"),
        "artist_text": attributes.get("artistName"),
        "upc": attributes.get("upc"),
    }


async def apple_music_search_song_by_title_artist(title: Optional[str], artist_text: Optional[str]) -> Optional[dict]:
    normalized_title = (title or "").strip()
    normalized_artist = (artist_text or "").strip()
    if not normalized_title or not apple_music_is_configured():
        return None

    term = normalized_title
    if normalized_artist:
        term = f"{normalized_title} {normalized_artist}"
    query = quote_plus(term)
    result = await apple_music_get_json(
        f"https://api.music.apple.com/v1/catalog/{APPLE_MUSIC_STOREFRONT}/search?term={query}&types=songs&limit=5",
    )
    items = (((result or {}).get("results") or {}).get("songs") or {}).get("data") or []
    if not items:
        return None

    song = items[0]
    attributes = song.get("attributes") or {}
    return {
        "id": song.get("id"),
        "url": attributes.get("url"),
        "name": attributes.get("name"),
        "artist_text": attributes.get("artistName"),
        "album_name": attributes.get("albumName"),
        "isrc": attributes.get("isrc"),
    }


async def apple_music_search_album_by_title_artist(title: Optional[str], artist_text: Optional[str]) -> Optional[dict]:
    normalized_title = (title or "").strip()
    normalized_artist = (artist_text or "").strip()
    if not normalized_title or not apple_music_is_configured():
        return None

    term = normalized_title
    if normalized_artist:
        term = f"{normalized_title} {normalized_artist}"
    query = quote_plus(term)
    result = await apple_music_get_json(
        f"https://api.music.apple.com/v1/catalog/{APPLE_MUSIC_STOREFRONT}/search?term={query}&types=albums&limit=5",
    )
    items = (((result or {}).get("results") or {}).get("albums") or {}).get("data") or []
    if not items:
        return None

    album = items[0]
    attributes = album.get("attributes") or {}
    return {
        "id": album.get("id"),
        "url": attributes.get("url"),
        "name": attributes.get("name"),
        "artist_text": attributes.get("artistName"),
        "upc": attributes.get("upc"),
    }


async def attempt_spotify_presaves_for_release(release: dict) -> dict:
    if not spotify_is_configured():
        return {"configured": False, "album_found": False, "saved_count": 0}

    album = await spotify_find_album_by_upc(release.get("upc"))
    if not album or not album.get("id"):
        return {"configured": True, "album_found": False, "saved_count": 0}

    if album.get("url") and not release.get("spotify_release_url"):
        await db.releases.update_one(
            {"id": release["id"]},
            {"$set": {"spotify_release_url": album["url"], "updated_at": datetime.now(timezone.utc).isoformat()}},
        )

    pre_save_signups = getattr(db, "pre_save_signups", None)
    if pre_save_signups is None:
        return {"configured": True, "album_found": True, "saved_count": 0}

    signups = await pre_save_signups.find(
        {
            "release_id": release["id"],
            "spotify_refresh_token": {"$exists": True, "$ne": None},
            "spotify_saved_at": {"$exists": False},
        },
        {"_id": 0}
    ).to_list(1000)

    saved_count = 0
    for signup in signups:
        refresh_token = signup.get("spotify_refresh_token")
        if not refresh_token:
            continue
        try:
            token_payload = await spotify_refresh_access_token(refresh_token)
            access_token = token_payload.get("access_token")
            if not access_token:
                continue
            await spotify_put(
                f"https://api.spotify.com/v1/me/albums?ids={quote_plus(album['id'])}",
                access_token,
            )
            await db.pre_save_signups.update_one(
                {"id": signup["id"]},
                {"$set": {
                    "spotify_saved_at": datetime.now(timezone.utc).isoformat(),
                    "spotify_album_id": album["id"],
                    "spotify_album_url": album.get("url"),
                }},
            )
            saved_count += 1
        except Exception as exc:
            logger.error(f"Failed Spotify pre-save for signup {signup.get('id')}: {exc}")
            await db.pre_save_signups.update_one(
                {"id": signup["id"]},
                {"$set": {"spotify_save_error": str(exc), "spotify_save_attempted_at": datetime.now(timezone.utc).isoformat()}},
            )

    return {"configured": True, "album_found": True, "saved_count": saved_count, "album_url": album.get("url")}


def build_public_upload_url(file_path: Optional[str]) -> str:
    if not file_path:
        return ""

    path_obj = Path(file_path)
    if path_obj.parent.name in {"audio", "artwork", "video", "resumes"}:
        normalized = f"{path_obj.parent.name}/{path_obj.name}"
    else:
        normalized = file_path.replace("\\", "/").lstrip("/")
        if normalized.startswith("uploads/"):
            normalized = normalized[len("uploads/"):]
    return f"{PUBLIC_API_BASE_URL}/uploads/{normalized}"


def _normalize_youtube_link(youtube_url: str):
    raw_url = (youtube_url or "").strip()
    if not raw_url:
        return None, "Paste a YouTube link to run the check."

    if not raw_url.startswith(("http://", "https://")):
        raw_url = f"https://{raw_url}"

    parsed = urlparse(raw_url)
    host = (parsed.netloc or "").lower().split(":")[0]
    if not host:
        return None, "Paste a valid YouTube link."

    youtube_hosts = {
        "youtube.com",
        "www.youtube.com",
        "m.youtube.com",
        "music.youtube.com",
        "youtu.be",
    }
    if host not in youtube_hosts and not host.endswith(".youtube.com"):
        return None, "This checker only works with YouTube links."

    cleaned = parsed._replace(scheme="https", query="", fragment="")
    return cleaned.geturl(), None


def _youtube_link_type(parsed_url):
    host = (parsed_url.netloc or "").lower().split(":")[0]
    path = parsed_url.path or ""

    if host == "youtu.be" or path.startswith(("/watch", "/shorts", "/embed", "/live")):
        return "video"
    if "/playlist" in path:
        return "playlist"
    if path.startswith(("/channel/", "/@", "/c/", "/user/")):
        return "channel"
    if host == "music.youtube.com" and path.startswith("/channel/"):
        return "channel"
    return "unknown"


def _youtube_channel_url(parsed_url):
    host = (parsed_url.netloc or "").lower().split(":")[0]
    path = parsed_url.path or ""
    segments = [segment for segment in path.split("/") if segment]
    prefix = "https://www.youtube.com"

    if path.startswith("/@") and segments:
        return f"{prefix}/{segments[0]}"
    if path.startswith("/channel/") and len(segments) >= 2:
        return f"{prefix}/channel/{segments[1]}"
    if path.startswith("/c/") and len(segments) >= 2:
        return f"{prefix}/c/{segments[1]}"
    if path.startswith("/user/") and len(segments) >= 2:
        return f"{prefix}/user/{segments[1]}"
    if host == "music.youtube.com" and path.startswith("/channel/") and len(segments) >= 2:
        return f"{prefix}/channel/{segments[1]}"
    return parsed_url._replace(scheme="https", netloc="www.youtube.com", query="", fragment="").geturl()


def _extract_meta_content(html_text: str, meta_name: str) -> Optional[str]:
    patterns = (
        rf'<meta[^>]+(?:property|name)=["\']{re.escape(meta_name)}["\'][^>]+content=["\']([^"\']+)["\']',
        rf'<meta[^>]+content=["\']([^"\']+)["\'][^>]+(?:property|name)=["\']{re.escape(meta_name)}["\']',
    )
    for pattern in patterns:
        match = re.search(pattern, html_text, re.IGNORECASE | re.DOTALL)
        if match:
            return unescape(match.group(1)).strip()
    return None


def _extract_html_title(html_text: str) -> Optional[str]:
    match = re.search(r"<title[^>]*>(.*?)</title>", html_text, re.IGNORECASE | re.DOTALL)
    if not match:
        return None
    title = unescape(match.group(1)).strip()
    title = re.sub(r"\s*-\s*YouTube\s*$", "", title, flags=re.IGNORECASE).strip()
    return title or None


def evaluate_music_note_badge_eligibility(youtube_url: str) -> dict:
    normalized_url, error = _normalize_youtube_link(youtube_url)
    if error:
        return {
            "input_url": (youtube_url or "").strip(),
            "normalized_url": None,
            "detected_type": "invalid",
            "eligible": False,
            "headline": "Needs a valid YouTube link",
            "summary": error,
            "checks": [
                {
                    "key": "youtube_link",
                    "label": "Valid YouTube link",
                    "status": "fail",
                    "reason": error,
                }
            ],
            "recommendations": [error],
            "channel": None,
        }

    parsed_url = urlparse(normalized_url)
    detected_type = _youtube_link_type(parsed_url)
    canonical_channel_url = _youtube_channel_url(parsed_url)
    channel_handle = None
    channel_id = None
    path_segments = [segment for segment in (parsed_url.path or "").split("/") if segment]
    if parsed_url.path.startswith("/@") and path_segments:
        channel_handle = path_segments[0]
    elif len(path_segments) >= 2 and path_segments[0] == "channel":
        channel_id = path_segments[1]
    elif len(path_segments) >= 2 and path_segments[0] in {"c", "user"}:
        channel_handle = path_segments[1]

    checks = [
        {
            "key": "youtube_link",
            "label": "Valid YouTube link",
            "status": "pass",
            "reason": "The link points to YouTube.",
        }
    ]
    recommendations = []
    channel_data = {
        "url": canonical_channel_url,
        "title": None,
        "handle": channel_handle,
        "channel_id": channel_id,
        "thumbnail_url": None,
    }

    if detected_type != "channel":
        reason = "Paste an official artist channel link. Video, shorts, and playlist URLs do not qualify."
        checks.extend([
            {
                "key": "channel_link",
                "label": "Official artist channel link",
                "status": "fail",
                "reason": reason,
            },
            {
                "key": "page_access",
                "label": "Public channel page",
                "status": "skipped",
                "reason": "We only review public channel pages for this check.",
            },
            {
                "key": "metadata",
                "label": "Channel metadata available",
                "status": "skipped",
                "reason": "Use a channel URL so we can read public metadata.",
            },
            {
                "key": "topic_channel",
                "label": "Not a Topic channel",
                "status": "skipped",
                "reason": "Topic channels are evaluated only after a channel link is supplied.",
            },
        ])
        recommendations.append("Use a channel URL like `https://www.youtube.com/@artistname` instead of a video link.")
        return {
            "input_url": normalized_url,
            "normalized_url": normalized_url,
            "detected_type": detected_type,
            "eligible": False,
            "headline": "Needs a channel link",
            "summary": reason,
            "checks": checks,
            "recommendations": recommendations,
            "channel": None,
        }

    page_html = ""
    final_url = canonical_channel_url
    try:
        response = requests.get(
            canonical_channel_url,
            timeout=8,
            headers={
                "User-Agent": "Mozilla/5.0 (compatible; TheRecordBaseBadgeCheck/1.0; +https://therecordbase.com)",
                "Accept-Language": "en-US,en;q=0.9",
            },
        )
        response.raise_for_status()
        page_html = response.text or ""
        final_url = response.url or canonical_channel_url
    except Exception as exc:
        reason = "We could not load the channel page. Make sure the channel is public and try again."
        checks.extend([
            {
                "key": "channel_link",
                "label": "Official artist channel link",
                "status": "pass",
                "reason": "The link looks like a channel URL.",
            },
            {
                "key": "page_access",
                "label": "Public channel page",
                "status": "fail",
                "reason": reason,
            },
            {
                "key": "metadata",
                "label": "Channel metadata available",
                "status": "fail",
                "reason": "We could not read public channel metadata from the page.",
            },
            {
                "key": "topic_channel",
                "label": "Not a Topic channel",
                "status": "skipped",
                "reason": "We could not inspect the page metadata.",
            },
        ])
        recommendations.append("Make the channel public and check the link again.")
        return {
            "input_url": normalized_url,
            "normalized_url": canonical_channel_url,
            "detected_type": detected_type,
            "eligible": False,
            "headline": "Channel page could not be checked",
            "summary": reason,
            "checks": checks,
            "recommendations": recommendations,
            "channel": channel_data,
            "error": str(exc),
        }

    channel_title = _extract_meta_content(page_html, "og:title") or _extract_html_title(page_html)
    channel_image = _extract_meta_content(page_html, "og:image")
    channel_title = (channel_title or "").strip() or None
    channel_data.update(
        {
            "title": channel_title,
            "thumbnail_url": channel_image,
            "url": final_url,
        }
    )

    title_lower = (channel_title or "").lower()
    topic_channel = "topic" in title_lower or "/topic" in final_url.lower()
    metadata_present = bool(channel_title)
    topic_channel_passed = not topic_channel

    checks.extend([
        {
            "key": "channel_link",
            "label": "Official artist channel link",
            "status": "pass",
            "reason": "The URL resolves to a channel page.",
        },
        {
            "key": "page_access",
            "label": "Public channel page",
            "status": "pass",
            "reason": "The channel page is public and reachable.",
        },
        {
            "key": "metadata",
            "label": "Channel metadata available",
            "status": "pass" if metadata_present else "fail",
            "reason": f"Channel title: {channel_title}" if metadata_present else "We could not read a public channel title.",
        },
        {
            "key": "topic_channel",
            "label": "Not a Topic channel",
            "status": "pass" if topic_channel_passed else "fail",
            "reason": "The channel does not look like an auto-generated Topic channel." if topic_channel_passed else "This looks like a Topic channel, which does not qualify for the badge.",
        },
    ])

    recommendations = []
    if not metadata_present:
        recommendations.append("Add or fix the public channel metadata so the channel title reads cleanly.")
    if topic_channel:
        recommendations.append("Use your official artist channel instead of a Topic channel.")
    if not recommendations:
        recommendations.append("This looks ready for Music Note badge review.")

    eligible = metadata_present and topic_channel_passed
    return {
        "input_url": normalized_url,
        "normalized_url": final_url,
        "detected_type": detected_type,
        "eligible": eligible,
        "headline": "Eligible for Music Note review" if eligible else "Needs a quick cleanup",
        "summary": (
            "Your channel looks ready for a badge review."
            if eligible
            else "One or more metadata checks need attention before this channel qualifies."
        ),
        "checks": checks,
        "recommendations": recommendations,
        "channel": channel_data,
    }


def build_export_audio_url(release: dict) -> str:
    release_key = str(release.get("_id") or "").strip()
    if not release_key:
        return ""
    audio_path = release.get("audio_path") or ""
    audio_extension = Path(audio_path).suffix.lstrip(".") or "wav"
    return f"{PUBLIC_API_BASE_URL}/uploads/audio/{release_key}_audio.{audio_extension}"


def build_export_artwork_url(release: dict) -> str:
    release_key = str(release.get("_id") or "").strip()
    if not release_key:
        return ""
    artwork_path = release.get("artwork_path") or ""
    artwork_extension = Path(artwork_path).suffix.lstrip(".") or "jpg"
    return f"{PUBLIC_API_BASE_URL}/uploads/artwork/{release_key}_artwork.{artwork_extension}"


def sanitize_export_code(value: Optional[str]) -> str:
    code = re.sub(r"[^A-Za-z0-9]", "", (value or "").strip()).upper()
    if not code:
        return ""
    if code.startswith("TRB"):
        return ""
    if code in {"NOTASSIGNED", "NOTSET", "NOTSETYET", "DISTRIBUTORGENERATED", "N/A", "NA", "NONE", "NULL"}:
        return ""
    return code


def sanitize_display_code(value: Optional[str]) -> Optional[str]:
    code = sanitize_export_code(value)
    return code or "Not Assigned"


def get_release_display_label(release: dict) -> str:
    return (
        (release.get("sublabel_name") or "").strip()
        or (release.get("label_name") or "").strip()
        or (release.get("parent_label_name") or "").strip()
        or "The Record Base"
    )


def get_csv_value(row: dict, *names: str) -> str:
    lowered = {str(key).strip().lower(): value for key, value in row.items()}
    for name in names:
        if name.lower() in lowered and lowered[name.lower()] is not None:
            return str(lowered[name.lower()]).strip()
    return ""


def normalize_import_text(value: Optional[str]) -> str:
    return re.sub(r"[^a-z0-9]+", " ", (value or "").strip().casefold()).strip()


def normalize_import_artist_text(value: Optional[str]) -> str:
    text = (value or "").strip()
    if not text:
        return ""
    text = re.sub(r"\s*(?:,|&|/|;|\+|\bx\b|\bfeat\.?\b|\bfeaturing\b|\bft\.?\b)\s*", " ", text, flags=re.IGNORECASE)
    return normalize_import_text(text)


def normalize_import_date(value: Optional[str]) -> str:
    trimmed = (value or "").strip()
    if not trimmed:
        return ""
    try:
        return datetime.fromisoformat(trimmed).date().isoformat()
    except ValueError:
        pass
    for pattern in ("%Y/%m/%d", "%m/%d/%Y", "%d/%m/%Y", "%Y-%m-%d"):
        try:
            return datetime.strptime(trimmed, pattern).date().isoformat()
        except ValueError:
            continue
    return normalize_import_text(trimmed)


def normalize_track_version_text(value: Optional[str]) -> str:
    normalized = normalize_import_text(value)
    if normalized in {"original", "main", "album", "master"}:
        return ""
    return normalized


def normalize_import_url(value: Optional[str]) -> str:
    text = (value or "").strip().casefold()
    if not text:
        return ""
    text = re.sub(r"^https?://", "", text)
    text = text.split("?", 1)[0].split("#", 1)[0]
    return text.rstrip("/")


def get_release_primary_artist_text(release: dict) -> str:
    names: List[str] = []
    for artist in release.get("primary_artists") or []:
        if isinstance(artist, dict):
            name = (artist.get("name") or "").strip()
        else:
            name = str(artist or "").strip()
        if name:
            names.append(name)
    if not names and release.get("assigned_artist_name"):
        names.append(str(release.get("assigned_artist_name")).strip())
    if not names and release.get("label_name"):
        names.append(str(release.get("label_name")).strip())
    return " / ".join(name for name in names if name)


def build_import_release_signature(release: dict) -> tuple[str, str, str]:
    return (
        normalize_import_text(release.get("title")),
        normalize_import_artist_text(get_release_primary_artist_text(release)),
        normalize_import_date(release.get("release_date")),
    )


def build_import_row_signature(row: dict) -> tuple[str, str, str]:
    return (
        normalize_import_text(get_csv_value(row, "release title")),
        normalize_import_artist_text(get_csv_value(row, "primary artist")),
        normalize_import_date(get_csv_value(row, "release date")),
    )


def build_track_signature(track: dict) -> tuple[str, str]:
    return (
        normalize_import_text(track.get("title")),
        normalize_track_version_text(track.get("version") or track.get("track_version")),
    )


def build_import_row_track_signature(row: dict) -> tuple[str, str]:
    return (
        normalize_import_text(get_csv_value(row, "track title")),
        normalize_track_version_text(get_csv_value(row, "track version")),
    )


def normalize_split_email(value: Optional[str]) -> str:
    return (value or "").strip().lower()


def get_user_available_funds(user: dict) -> float:
    return float(user.get("bank_balance", user.get("wallet_balance", 0.0)) or 0.0)


def get_nonnegative_available_funds(user: dict) -> float:
    return round(max(0.0, get_user_available_funds(user)), 2)


LABEL_BANK_ROLES = {"label_owner", "label_manager"}


def should_scope_bank_to_label_team(user: dict) -> bool:
    return bool(get_effective_team_id(user)) and user.get("role") not in INTERNAL_ROLES and user.get("role") != "viewer"


def collect_scope_user_identifiers(scope_users: List[dict]) -> list:
    identifiers = []
    seen = set()
    for scope_user in scope_users:
        user_id = scope_user.get("_id")
        if user_id is None:
            continue
        for identifier in (user_id, str(user_id)):
            key = str(identifier)
            if key in seen:
                continue
            seen.add(key)
            identifiers.append(identifier)
    return identifiers


async def get_label_bank_scope_users(user: dict) -> list[dict]:
    if not should_scope_bank_to_label_team(user):
        return [user]

    effective_team_id = get_effective_team_id(user)
    if not effective_team_id:
        return [user]

    projection = {
        "_id": 1,
        "name": 1,
        "email": 1,
        "role": 1,
        "artist_name": 1,
        "bank_balance": 1,
        "wallet_balance": 1,
    }
    scope_users = []
    seen_ids = set()

    def add_user(doc: Optional[dict]) -> None:
        if not doc or doc.get("_id") is None:
            return
        key = str(doc["_id"])
        if key in seen_ids:
            return
        seen_ids.add(key)
        scope_users.append(doc)

    add_user(user)

    owner = None
    if ObjectId.is_valid(str(effective_team_id)):
        owner = await db.users.find_one({"_id": ObjectId(str(effective_team_id))}, projection)
    if not owner:
        owner = await db.users.find_one({"_id": str(effective_team_id)}, projection)
    add_user(owner)

    team_members = await db.users.find(
        {"team_id": effective_team_id, "role": {"$in": ["artist", "label_manager", "label_owner"]}},
        projection,
    ).to_list(100)
    for member in team_members:
        add_user(member)

    return scope_users


def summarize_bank_transactions(transactions: List[dict]) -> dict:
    net_income = 0.0
    release_earnings = {}
    period_earnings = {}
    release_ids = set()

    for entry in transactions:
        amount = float(entry.get("amount", 0) or 0)
        entry_type = (entry.get("type") or "Credit").lower()
        if entry_type == "credit" and amount > 0:
            net_income = round(net_income + amount, 2)

            release_id = entry.get("release_id")
            period_label = (entry.get("period") or entry.get("source") or "Unassigned").strip()
            if release_id:
                release_ids.add(release_id)
                bucket = release_earnings.setdefault(release_id, {
                    "release_id": release_id,
                    "release_title": "Unassigned release",
                    "total_earnings": 0.0,
                    "entries": 0,
                    "latest_paid_at": entry.get("created_at"),
                })
                bucket["total_earnings"] = round(bucket["total_earnings"] + amount, 2)
                bucket["entries"] += 1
                if entry.get("created_at") and (not bucket.get("latest_paid_at") or entry["created_at"] > bucket["latest_paid_at"]):
                    bucket["latest_paid_at"] = entry["created_at"]

            period_bucket = period_earnings.setdefault(period_label, {
                "period": period_label,
                "total_earnings": 0.0,
                "entries": 0,
            })
            period_bucket["total_earnings"] = round(period_bucket["total_earnings"] + amount, 2)
            period_bucket["entries"] += 1

    return {
        "net_income": net_income,
        "release_earnings": release_earnings,
        "period_earnings": period_earnings,
        "release_ids": release_ids,
    }


def _normalize_bank_statement_period(value: Optional[str] = None) -> str:
    period = (value or "").strip()
    if not period:
        return datetime.now(timezone.utc).strftime("%Y-%m")
    if re.fullmatch(r"\d{4}-\d{2}", period):
        return period
    try:
        parsed = datetime.fromisoformat(period)
        return parsed.strftime("%Y-%m")
    except Exception:
        return datetime.now(timezone.utc).strftime("%Y-%m")


def _transaction_matches_statement_period(entry: dict, period_label: str) -> bool:
    entry_period = (entry.get("period") or "").strip()
    if entry_period:
        if entry_period == period_label:
            return True
        if entry_period.startswith(period_label):
            return True

    created_at = entry.get("created_at")
    if not created_at:
        return False
    try:
        return datetime.fromisoformat(created_at).strftime("%Y-%m") == period_label
    except Exception:
        return False


async def _load_bank_statement_transactions(scope_user_ids: list[str]) -> list[dict]:
    transaction_sources = []
    seen_keys: set[str] = set()
    for collection_name, limit in (("transactions", 500), ("transaction_history", 2000)):
        collection = getattr(db, collection_name, None)
        if collection is None or not hasattr(collection, "find"):
            continue
        try:
            source_rows = await collection.find({"user_id": {"$in": scope_user_ids}}, {"_id": 0}).sort("created_at", -1).to_list(limit)
        except Exception as exc:
            logger.warning("Failed to load %s bank statement transactions: %s", collection_name, exc)
            continue

        for entry in source_rows:
            entry_key = str(entry.get("id") or entry.get("_id") or hashlib.sha1(json.dumps(entry, sort_keys=True, default=str).encode("utf-8")).hexdigest())
            if entry_key in seen_keys:
                continue
            seen_keys.add(entry_key)
            transaction_sources.append(entry)

    transaction_sources.sort(key=lambda entry: entry.get("created_at") or "", reverse=True)
    return transaction_sources


async def build_monthly_bank_statement_rows(user: dict, period: Optional[str] = None) -> tuple[list[dict], str]:
    statement_period = _normalize_bank_statement_period(period)
    scope_users = [user]
    if should_scope_bank_to_label_team(user):
        scoped_users = await get_label_bank_scope_users(user)
        if scoped_users:
            scope_users = scoped_users

    scope_user_ids = collect_scope_user_identifiers(scope_users)
    transactions = await _load_bank_statement_transactions(scope_user_ids)

    filtered_transactions = [entry for entry in transactions if _transaction_matches_statement_period(entry, statement_period)]
    pending_withdrawals = await db.withdrawals.find({"user_id": {"$in": scope_user_ids}, "status": "pending"}, {"_id": 0}).to_list(500)
    pending_by_user = {}
    for withdrawal in pending_withdrawals:
        user_id = str(withdrawal.get("user_id"))
        pending_by_user[user_id] = round(pending_by_user.get(user_id, 0.0) + float(withdrawal.get("amount", 0) or 0), 2)

    rows = []
    for member in scope_users:
        member_id = str(member.get("_id"))
        member_transactions = [entry for entry in filtered_transactions if str(entry.get("user_id")) == member_id]
        credits = round(sum(float(entry.get("amount", 0) or 0) for entry in member_transactions if (entry.get("type") or "Credit").lower() == "credit" and float(entry.get("amount", 0) or 0) > 0), 2)
        debits = round(sum(abs(float(entry.get("amount", 0) or 0)) for entry in member_transactions if (entry.get("type") or "Credit").lower() != "credit" or float(entry.get("amount", 0) or 0) < 0), 2)
        estimated_income = round(sum(float(entry.get("estimated_amount", 0) or 0) for entry in member_transactions if (entry.get("type") or "").lower() == "estimate"), 2)
        stream_count = int(sum(int(float(entry.get("stream_count", 0) or 0) or 0) for entry in member_transactions))
        net_total = round(max(0.0, credits - debits), 2)
        rows.append({
            "period": statement_period,
            "user_name": member.get("artist_name") or member.get("name") or member.get("email") or "Unnamed artist",
            "email": member.get("email") or "",
            "role": member.get("role") or "",
            "credits": credits,
            "debits": debits,
            "net_total": net_total,
            "estimated_income": estimated_income,
            "stream_count": stream_count,
            "pending_withdrawals": pending_by_user.get(member_id, 0.0),
            "wallet_balance": round(float(member.get("wallet_balance", 0) or 0), 2),
            "bank_balance": round(float(member.get("bank_balance", 0) or 0), 2),
            "transaction_count": len(member_transactions),
        })

    return rows, statement_period


async def build_release_titles_map(release_ids: set[str]) -> dict:
    if not release_ids:
        return {}
    releases = await db.releases.find(
        {"id": {"$in": list(release_ids)}},
        {"_id": 0, "id": 1, "title": 1, "primary_artists": 1},
    ).to_list(len(release_ids))
    titles = {}
    for release in releases:
        artist_text = ", ".join(release.get("primary_artists") or [])
        titles[release["id"]] = f'{release.get("title", "Untitled Release")}{" • " + artist_text if artist_text else ""}'
    return titles


async def build_team_artist_bank_breakdown(user: dict) -> tuple[list[dict], dict]:
    if not should_scope_bank_to_label_team(user):
        return [], {"artist_count": 0, "total_available_balance": 0.0, "total_net_income": 0.0, "total_pending_withdrawals": 0.0}

    scope_users = await get_label_bank_scope_users(user)
    if not scope_users:
        return [], {"artist_count": 0, "total_available_balance": 0.0, "total_net_income": 0.0, "total_pending_withdrawals": 0.0}

    member_ids = collect_scope_user_identifiers(scope_users)
    transactions = await db.transaction_history.find(
        {"user_id": {"$in": member_ids}},
        {"_id": 0, "user_id": 1, "amount": 1, "estimated_amount": 1, "stream_count": 1, "source_platform": 1, "type": 1, "created_at": 1, "description": 1, "source": 1},
    ).sort("created_at", -1).to_list(2000)
    withdrawals = await db.withdrawals.find(
        {"user_id": {"$in": member_ids}},
        {"_id": 0, "user_id": 1, "amount": 1, "status": 1},
    ).to_list(500)

    transactions_by_user = {}
    for entry in transactions:
        transactions_by_user.setdefault(str(entry.get("user_id")), []).append(entry)

    pending_withdrawals_by_user = {}
    for withdrawal in withdrawals:
        if withdrawal.get("status") != "pending":
            continue
        user_id = str(withdrawal.get("user_id"))
        pending_withdrawals_by_user[user_id] = round(
            pending_withdrawals_by_user.get(user_id, 0.0) + float(withdrawal.get("amount", 0) or 0),
            2,
        )

    breakdown = []
    totals = {
        "artist_count": 0,
        "total_available_balance": 0.0,
        "total_net_income": 0.0,
        "total_pending_withdrawals": 0.0,
        "total_estimated_income": 0.0,
        "total_estimated_streams": 0,
    }

    combined_member_names = []
    total_credited = 0.0
    total_debited = 0.0
    latest_activity = None
    for member in scope_users:
        member_id = str(member["_id"])
        member_transactions = transactions_by_user.get(member_id, [])
        credited = round(sum(float(entry.get("amount", 0) or 0) for entry in member_transactions if (entry.get("type") or "Credit").lower() == "credit" and float(entry.get("amount", 0) or 0) > 0), 2)
        debited = round(sum(abs(float(entry.get("amount", 0) or 0)) for entry in member_transactions if (entry.get("type") or "Credit").lower() != "credit" or float(entry.get("amount", 0) or 0) < 0), 2)
        estimated_income = round(sum(float(entry.get("estimated_amount", 0) or 0) for entry in member_transactions if (entry.get("type") or "").lower() == "estimate"), 2)
        estimated_streams = int(sum(int(float(entry.get("stream_count", 0) or 0) or 0) for entry in member_transactions if (entry.get("type") or "").lower() == "estimate"))
        member_latest_activity = member_transactions[0].get("created_at") if member_transactions else None
        if member_latest_activity and (not latest_activity or member_latest_activity > latest_activity):
            latest_activity = member_latest_activity
        available_balance = get_nonnegative_available_funds(member)
        pending_amount = pending_withdrawals_by_user.get(member_id, 0.0)
        current_earnings = round(max(0.0, available_balance), 2)
        combined_member_names.append(member.get("artist_name") or member.get("name") or member.get("email") or "Unnamed artist")
        total_credited = round(total_credited + credited, 2)
        total_debited = round(total_debited + debited, 2)
        totals["artist_count"] += 1
        totals["total_available_balance"] = round(totals["total_available_balance"] + current_earnings, 2)
        totals["total_net_income"] = round(totals["total_net_income"] + current_earnings, 2)
        totals["total_pending_withdrawals"] = round(totals["total_pending_withdrawals"] + pending_amount, 2)
        totals["total_estimated_income"] = round(totals["total_estimated_income"] + estimated_income, 2)
        totals["total_estimated_streams"] += estimated_streams

    breakdown.append({
        "user_id": "label-combined",
        "name": user.get("label_name") or user.get("artist_name") or user.get("name") or "Label combined",
        "email": user.get("email"),
        "role": user.get("role") or "label_owner",
        "member_count": totals["artist_count"],
        "member_names": combined_member_names,
        "available_balance": totals["total_available_balance"],
        "total_credited": total_credited,
        "total_debited": total_debited,
        "estimated_income": totals["total_estimated_income"],
        "estimated_streams": totals["total_estimated_streams"],
        "net_income": totals["total_net_income"],
        "pending_withdrawals": totals["total_pending_withdrawals"],
        "last_activity": latest_activity,
    })

    breakdown.sort(key=lambda item: (-item["net_income"], item["name"].lower()))
    return breakdown, totals


async def create_transaction_entry(
    *,
    user_id,
    release_id: Optional[str],
    amount: float,
    source: str,
    entry_type: str,
    status: str = "completed",
    description: Optional[str] = None,
    created_at: Optional[str] = None,
    extra: Optional[dict] = None,
):
    created_at = created_at or datetime.now(timezone.utc).isoformat()
    transaction_doc = {
        "id": str(uuid.uuid4()),
        "user_id": user_id,
        "release_id": release_id,
        "amount": round(float(amount or 0), 2),
        "source": source,
        "type": entry_type,
        "status": status,
        "description": description or source,
        "created_at": created_at,
    }
    if extra:
        transaction_doc.update(extra)
    await db.transactions.insert_one(transaction_doc)
    await db.transaction_history.insert_one(transaction_doc)
    return transaction_doc


def parse_collaborator_splits(raw_splits: Optional[List[dict]]) -> List[dict]:
    parsed_splits = []
    for split in raw_splits or []:
        email = normalize_split_email(split.get("email") if isinstance(split, dict) else None)
        if not email:
            continue
        try:
            percent = round(float(split.get("share_percent", 0)), 4)
        except (TypeError, ValueError, AttributeError):
            raise HTTPException(status_code=400, detail=f"Invalid share percentage for {email}")
        if percent <= 0 or percent > 100:
            raise HTTPException(status_code=400, detail=f"Share percentage for {email} must be between 0 and 100")
        parsed_splits.append({
            "email": email,
            "share_percent": percent,
        })

    deduped = {}
    for split in parsed_splits:
        if split["email"] in deduped:
            raise HTTPException(status_code=400, detail=f"Duplicate collaborator split for {split['email']}")
        deduped[split["email"]] = split

    total_percent = round(sum(split["share_percent"] for split in deduped.values()), 4)
    if total_percent > 100:
        raise HTTPException(status_code=400, detail="Collaborator split percentages cannot exceed 100%")

    return list(deduped.values())


def normalize_credit_entries(raw_credits: Optional[List[dict]]) -> List[dict]:
    normalized = []
    for credit in raw_credits or []:
        if not isinstance(credit, dict):
            continue
        name = str(credit.get("name") or "").strip()
        if not name:
            continue
        roles = credit.get("roles")
        if isinstance(roles, list):
            for role in roles:
                role_name = str(role or "").strip()
                if role_name:
                    normalized.append({"name": name, "role": role_name})
            continue
        role_name = str(credit.get("role") or "").strip()
        if role_name:
            normalized.append({"name": name, "role": role_name})
    return normalized


def normalize_featured_artist_entries(raw_artists: Optional[List[dict | str]]) -> List[dict]:
    normalized = []
    for artist in raw_artists or []:
        if isinstance(artist, dict):
            normalized.append(normalize_artist_profile_links(artist))
        else:
            name = str(artist or "").strip()
            if name:
                normalized.append({"name": name})
    return [artist for artist in normalized if artist.get("name")]


def get_owner_split_percent(release: dict) -> float:
    collaborator_total = round(sum(float(split.get("share_percent", 0) or 0) for split in release.get("collaborator_splits", [])), 4)
    return max(0.0, round(100.0 - collaborator_total, 4))


async def sync_release_split_records(release: dict) -> None:
    royalty_splits = getattr(db, "royalty_splits", None)
    if royalty_splits is None:
        return

    await royalty_splits.delete_many({"release_id": release["id"]})

    split_docs = []
    owner_percent = get_owner_split_percent(release)
    split_docs.append({
        "id": str(uuid.uuid4()),
        "release_id": release["id"],
        "owner_id": release["user_id"],
        "recipient_email": None,
        "role": "owner",
        "share_percent": owner_percent,
        "created_at": datetime.now(timezone.utc).isoformat(),
    })

    for split in release.get("collaborator_splits", []):
        split_docs.append({
            "id": str(uuid.uuid4()),
            "release_id": release["id"],
            "owner_id": release["user_id"],
            "recipient_email": split.get("email"),
            "role": "collaborator",
            "share_percent": float(split.get("share_percent", 0) or 0),
            "created_at": datetime.now(timezone.utc).isoformat(),
        })

    if split_docs:
        await royalty_splits.insert_many(split_docs)


def normalize_release_tracks(release_data: "ReleaseCreate", *, genre: str, language: str, primary_artists: List[dict]) -> List[dict]:
    raw_tracks = release_data.tracks or []
    normalized_tracks = []

    for index, track in enumerate(raw_tracks):
        if not isinstance(track, dict):
            continue
        title = (track.get("title") or "").strip()
        if not title:
            raise HTTPException(status_code=400, detail=f"Track {index + 1} is missing a title")
        title = normalize_tier_title(title)
        normalized_tracks.append({
            "id": str(uuid.uuid4()),
            "track_number": index + 1,
            "title": title,
            "audio_path": None,
            "audio_url": None,
            "audio_uploaded": False,
            "isrc": sanitize_export_code((track.get("isrc") or "").strip()) or None,
            "credits": normalize_credit_entries(track.get("credits") or []),
            "songwriter_names": [name.strip() for name in (track.get("songwriter_names") or []) if str(name).strip()],
            "primary_artists": [artist.get("name", "") for artist in primary_artists if artist.get("name")],
            "featured_artists_full": normalize_featured_artist_entries(track.get("featured_artists") or []),
            "featured_artists": [
                artist.get("name", "").strip()
                for artist in normalize_featured_artist_entries(track.get("featured_artists") or [])
                if artist.get("name", "").strip()
            ],
            "genre": track.get("genre") or genre,
            "language": track.get("language") or language,
        })

    if not normalized_tracks:
        fallback_title = (release_data.title or "").strip()
        fallback_title = normalize_tier_title(fallback_title or "Track 1")
        normalized_tracks.append({
            "id": str(uuid.uuid4()),
            "track_number": 1,
            "title": fallback_title or "Track 1",
            "audio_path": None,
            "audio_url": None,
            "audio_uploaded": False,
            "isrc": sanitize_export_code((release_data.isrc or "").strip()) or None,
            "credits": normalize_credit_entries(release_data.credits or []),
            "songwriter_names": [name.strip() for name in (release_data.songwriter_names or []) if str(name).strip()],
            "primary_artists": [artist.get("name", "") for artist in primary_artists if artist.get("name")],
            "featured_artists_full": normalize_featured_artist_entries(release_data.featured_artists or []),
            "featured_artists": [
                artist.get("name", "").strip()
                for artist in normalize_featured_artist_entries(release_data.featured_artists or [])
                if artist.get("name", "").strip()
            ],
            "genre": genre,
            "language": language,
        })

    return normalized_tracks


async def send_takedown_requested_email(release: dict) -> None:
    admin_email = os.environ.get("ADMIN_NOTIFICATION_EMAIL") or SENDER_EMAIL
    release_title = release.get("title", "Untitled Release")
    artist_names = ", ".join(extract_artist_names(release)) or "Unknown Artist"
    subject = f"Takedown Requested: {release_title} by {artist_names}"
    html = f"""
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; background: #0a0a0a; padding: 32px; border-radius: 12px;">
        <h2 style="color: #ffffff; margin: 0 0 12px 0; font-size: 20px;">Takedown Requested</h2>
        <p style="color: #9ca3af; font-size: 14px; margin: 0 0 20px 0;">
            {release_title} by {artist_names} has a new takedown request. Please review it in the Admin Queue.
        </p>
        <div style="background: #111111; border: 1px solid #222222; border-radius: 8px; padding: 20px;">
            <p style="color: #6b7280; font-size: 13px; margin: 0 0 6px 0;">Release</p>
            <p style="color: #ffffff; font-size: 14px; margin: 0 0 12px 0;">{release_title}</p>
            <p style="color: #6b7280; font-size: 13px; margin: 0 0 6px 0;">Artist</p>
            <p style="color: #ffffff; font-size: 14px; margin: 0;">{artist_names}</p>
        </div>
    </div>
    """
    await send_notification_email(admin_email, subject, html)


async def send_release_share_link_email(to_email: str, release: dict) -> None:
    if not to_email:
        return

    release_title = release.get("title", "Your release")
    artist_names = ", ".join(extract_artist_names(release)) or "your artist profile"
    release_urls = build_release_urls(release)
    smart_link_url = release_urls.get("smart_link_url") or f"{FRONTEND_URL}/s/{release.get('promo_slug') or release.get('id')}"
    subject = f"Your Smart Link Is Ready: {release_title}"
    html = f"""
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; background: #0a0a0a; padding: 32px; border-radius: 12px;">
        <div style="text-align: center; margin-bottom: 24px;">
            <div style="display: inline-block; background: #0070f3; width: 40px; height: 40px; border-radius: 8px; line-height: 40px; color: white; font-weight: bold; font-size: 20px;">L</div>
        </div>
        <h2 style="color: #ffffff; text-align: center; margin: 0 0 8px 0; font-size: 20px;">
            Your Smart Link Is Ready
        </h2>
        <p style="color: #9ca3af; text-align: center; margin: 0 0 24px 0; font-size: 14px;">
            <strong>{release_title}</strong> by {artist_names} now has a shareable link.
        </p>
        <div style="background: #111111; border: 1px solid #222222; border-radius: 8px; padding: 20px; margin-bottom: 24px;">
            <p style="color: #6b7280; font-size: 13px; margin: 0 0 8px 0;">Share this link</p>
            <p style="margin: 0;">
                <a href="{smart_link_url}" style="color: #60a5fa; font-size: 14px; word-break: break-all;">{smart_link_url}</a>
            </p>
        </div>
        <p style="color: #ffffff; text-align: center; font-size: 14px; margin: 0 0 12px 0;">
            Time to share this link now and start sending people to your release page.
        </p>
        <p style="color: #9ca3af; text-align: center; font-size: 13px; margin: 0;">
            We&apos;ll keep this smart link updated as your release moves through the process.
        </p>
    </div>
    """
    await send_notification_email(to_email, subject, html)


async def send_spotify_presave_link_email(to_email: str, release: dict) -> None:
    if not to_email:
        return

    release_title = release.get("title", "Your release")
    artist_names = ", ".join(extract_artist_names(release)) or "your artist profile"
    release_urls = build_release_urls(release)
    pre_save_url = release_urls.get("pre_save_url") or f"{FRONTEND_URL}/pre-save/{release.get('promo_slug') or release.get('id')}"
    subject = f"Your Spotify pre-save link is ready: {release_title}"
    html = f"""
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; background: #0a0a0a; padding: 32px; border-radius: 12px;">
        <div style="text-align: center; margin-bottom: 24px;">
            <div style="display: inline-block; background: #10b981; width: 40px; height: 40px; border-radius: 8px; line-height: 40px; color: white; font-weight: bold; font-size: 20px;">♪</div>
        </div>
        <h2 style="color: #ffffff; text-align: center; margin: 0 0 8px 0; font-size: 20px;">
            Spotify pre-save is ready
        </h2>
        <p style="color: #9ca3af; text-align: center; margin: 0 0 24px 0; font-size: 14px;">
            <strong>{release_title}</strong> by {artist_names} is on the pre-save list.
        </p>
        <div style="background: #111111; border: 1px solid #222222; border-radius: 8px; padding: 20px; margin-bottom: 24px;">
            <p style="color: #6b7280; font-size: 13px; margin: 0 0 8px 0;">Open your pre-save page</p>
            <p style="margin: 0;">
                <a href="{pre_save_url}" style="color: #60a5fa; font-size: 14px; word-break: break-all;">{pre_save_url}</a>
            </p>
        </div>
        <p style="color: #ffffff; text-align: center; font-size: 14px; margin: 0 0 12px 0;">
            We connected your Spotify account and saved this link for you.
        </p>
        <p style="color: #9ca3af; text-align: center; font-size: 13px; margin: 0;">
            Use this page to come back and finish sharing the campaign with fans.
        </p>
    </div>
    """
    await send_notification_email(to_email, subject, html)


async def send_release_live_email(to_email: str, release: dict) -> None:
    if not to_email:
        return

    release_title = release.get("title", "Your release")
    artist_names = ", ".join(extract_artist_names(release)) or "your artist profile"
    release_urls = build_release_urls(release)
    smart_link_url = release_urls.get("smart_link_url") or f"{FRONTEND_URL}/s/{release.get('promo_slug') or release.get('id')}"
    subject = f"{release_title} Is Live Now"
    html = f"""
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; background: #0a0a0a; padding: 32px; border-radius: 12px;">
        <div style="text-align: center; margin-bottom: 24px;">
            <div style="display: inline-block; background: #10b981; width: 40px; height: 40px; border-radius: 8px; line-height: 40px; color: white; font-weight: bold; font-size: 20px;">♪</div>
        </div>
        <h2 style="color: #ffffff; text-align: center; margin: 0 0 8px 0; font-size: 20px;">
            It's Live Now
        </h2>
        <p style="color: #9ca3af; text-align: center; margin: 0 0 24px 0; font-size: 14px;">
            <strong>{release_title}</strong> by {artist_names} is now live.
        </p>
        <div style="background: #111111; border: 1px solid #222222; border-radius: 8px; padding: 20px; margin-bottom: 24px;">
            <p style="color: #6b7280; font-size: 13px; margin: 0 0 8px 0;">Open the release</p>
            <p style="margin: 0;">
                <a href="{smart_link_url}" style="color: #60a5fa; font-size: 14px; word-break: break-all;">{smart_link_url}</a>
            </p>
        </div>
        <p style="color: #ffffff; text-align: center; font-size: 14px; margin: 0;">
            Tap in now and start listening.
        </p>
    </div>
    """
    await send_notification_email(to_email, subject, html)


async def notify_pre_save_signups_release_live(release: dict) -> int:
    release_id = release.get("id")
    if not release_id:
        return 0

    pre_save_signups = getattr(db, "pre_save_signups", None)
    if pre_save_signups is None:
        return 0

    signups = await pre_save_signups.find(
        {"release_id": release_id, "notified_live_at": {"$exists": False}},
        {"_id": 0}
    ).to_list(1000)
    if not signups:
        return 0

    notified_at = datetime.now(timezone.utc).isoformat()
    sent_count = 0
    for signup in signups:
        email = (signup.get("email") or "").strip().lower()
        if not email:
            continue
        await send_release_live_email(email, release)
        await pre_save_signups.update_one(
            {"id": signup["id"]},
            {"$set": {"notified_live_at": notified_at}},
        )
        sent_count += 1

    return sent_count


async def send_payout_completed_email(*, to_email: str, user_name: Optional[str], amount: float, payment_method: str) -> None:
    if not to_email:
        return

    recipient_name = (user_name or "").strip() or "there"
    subject = "Your Payout Has Been Sent"
    html = f"""
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; background: #0a0a0a; padding: 32px; border-radius: 12px;">
        <div style="text-align: center; margin-bottom: 24px;">
            <div style="display: inline-block; background: #10b981; width: 40px; height: 40px; border-radius: 8px; line-height: 40px; color: white; font-weight: bold; font-size: 20px;">$</div>
        </div>
        <h2 style="color: #ffffff; text-align: center; margin: 0 0 8px 0; font-size: 20px;">
            Your Payout Has Been Sent
        </h2>
        <p style="color: #9ca3af; text-align: center; margin: 0 0 24px 0; font-size: 14px;">
            Hi {recipient_name}, your payout from The Record Base bank has been marked as paid.
        </p>
        <div style="background: #111111; border: 1px solid #222222; border-radius: 8px; padding: 20px; margin-bottom: 24px;">
            <p style="color: #6b7280; font-size: 13px; margin: 0 0 6px 0;">Amount</p>
            <p style="color: #ffffff; font-size: 16px; margin: 0 0 12px 0;">${amount:.2f}</p>
            <p style="color: #6b7280; font-size: 13px; margin: 0 0 6px 0;">Payout Method</p>
            <p style="color: #ffffff; font-size: 14px; margin: 0;">{payment_method}</p>
        </div>
        <p style="color: #ffffff; text-align: center; font-size: 14px; margin: 0 0 12px 0;">
            You can check your bank section anytime to review your payout history.
        </p>
        <p style="color: #9ca3af; text-align: center; font-size: 13px; margin: 0;">
            Thanks for using The Record Base.
        </p>
    </div>
    """
    await send_notification_email(to_email, subject, html)


def remove_file_if_exists(file_path: Path) -> None:
    if os.path.exists(file_path):
        os.remove(file_path)


def cleanup_release_files(release: dict) -> None:
    audio_path = release.get("audio_path")
    if audio_path:
        remove_file_if_exists(Path(audio_path))
    else:
        for candidate in get_audio_file_candidates(release["id"]):
            remove_file_if_exists(candidate)

    for track in release.get("tracks", []) or []:
        track_audio_path = track.get("audio_path")
        if track_audio_path:
            remove_file_if_exists(Path(track_audio_path))

    artwork_path = release.get("artwork_path")
    if artwork_path:
        remove_file_if_exists(Path(artwork_path))
    else:
        for candidate in get_artwork_file_candidates(release["id"]):
            remove_file_if_exists(candidate)

    video_path = release.get("video_path")
    if video_path:
        remove_file_if_exists(Path(video_path))
    else:
        for candidate in get_video_file_candidates(release["id"]):
            remove_file_if_exists(candidate)


async def get_release_owner(release: dict) -> Optional[dict]:
    users = getattr(db, "users", None)
    if users is None:
        return None
    try:
        return await users.find_one({"_id": ObjectId(release["user_id"])})
    except Exception:
        return await users.find_one({"email": release.get("user_email")})


def normalize_moderation_text(value: str) -> str:
    return "".join(ch.lower() for ch in value if ch.isalnum())


def levenshtein_distance(left: str, right: str) -> int:
    if left == right:
        return 0
    if not left:
        return len(right)
    if not right:
        return len(left)

    previous = list(range(len(right) + 1))
    for i, left_char in enumerate(left, start=1):
        current = [i]
        for j, right_char in enumerate(right, start=1):
            insertions = previous[j] + 1
            deletions = current[j - 1] + 1
            substitutions = previous[j - 1] + (left_char != right_char)
            current.append(min(insertions, deletions, substitutions))
        previous = current
    return previous[-1]


def extract_artist_names(release: dict) -> List[str]:
    if release.get("primary_artists_full"):
        return [artist.get("name", "") for artist in release["primary_artists_full"] if artist.get("name")]
    return [name for name in release.get("primary_artists", []) if name]


def _release_mentions_artist(release: dict, artist: dict) -> bool:
    artist_name = (artist.get("name") or "").strip()
    artist_key = normalize_artist_library_key(artist.get("key") or artist_name)
    if not artist_key:
        return False

    assigned_artist_key = normalize_artist_library_key(release.get("assigned_artist_key"))
    if assigned_artist_key and assigned_artist_key == artist_key:
        return True

    assigned_artist_name = normalize_artist_library_key(release.get("assigned_artist_name"))
    if assigned_artist_name and assigned_artist_name == artist_key:
        return True

    for field_name in ("primary_artists", "featured_artists"):
        for name in release.get(field_name) or []:
            if normalize_artist_library_key(name) == artist_key:
                return True

    for field_name in ("primary_artists_full", "featured_artists_full"):
        for credit in release.get(field_name) or []:
            if not isinstance(credit, dict):
                continue
            if normalize_artist_library_key(credit.get("name")) == artist_key:
                return True

    return False


def normalize_artist_library_key(name: str) -> str:
    return normalize_moderation_text(name or "")


def build_artist_profile_slug(name: Optional[str], key: Optional[str] = None) -> str:
    return slugify_text(name or key or "") or f"artist-{uuid.uuid4().hex[:6]}"


async def ensure_unique_artist_slug(base_slug: str, artist_id: Optional[str] = None) -> str:
    normalized = slugify_text(base_slug) or f"artist-{uuid.uuid4().hex[:6]}"
    slug = normalized
    suffix = 2
    while True:
        existing = await db.artist_profiles.find_one({"public_slug": slug}, {"id": 1})
        if not existing or existing.get("id") == artist_id:
            return slug
        slug = f"{normalized}-{suffix}"
        suffix += 1


def compute_release_readiness(release: dict) -> dict:
    tracks = release.get("tracks") or []
    credits = release.get("credits") or []
    collaborator_splits = release.get("collaborator_splits") or []
    has_primary_artist_links = any(
        bool((artist.get("spotifyUri") or "").strip()) or bool((artist.get("appleId") or "").strip()) or bool(artist.get("isNewArtist"))
        for artist in (release.get("primary_artists_full") or [])
        if isinstance(artist, dict)
    )
    checks = [
        {"key": "title", "label": "Release title", "pass": bool((release.get("title") or "").strip())},
        {"key": "artists", "label": "Primary artists", "pass": len(extract_artist_names(release)) > 0},
        {"key": "release_date", "label": "Release date", "pass": bool((release.get("release_date") or "").strip())},
        {"key": "tracks", "label": "Tracklist added", "pass": len(tracks) > 0},
        {"key": "artwork", "label": "Artwork uploaded", "pass": bool(release.get("artwork_path"))},
        {"key": "audio", "label": "Audio uploaded", "pass": bool(tracks) and all(track.get("audio_path") for track in tracks)},
        {"key": "rights", "label": "Rights certified", "pass": bool(release.get("rights_certified"))},
        {"key": "credits", "label": "Credits added", "pass": len(credits) > 0 or any((track.get("credits") or []) for track in tracks)},
        {"key": "artist_links", "label": "Artist profile links", "pass": has_primary_artist_links},
        {"key": "marketing", "label": "Marketing kit ready", "pass": bool((release.get("marketing_settings") or {}).get("headline") or (release.get("marketing_settings") or {}).get("fan_message"))},
    ]
    completed = sum(1 for check in checks if check["pass"])
    score = round((completed / len(checks)) * 100) if checks else 0
    blockers = [check["label"] for check in checks if not check["pass"]]
    suggestions = []
    if not any(check["key"] == "marketing" and check["pass"] for check in checks):
        suggestions.append("Add a headline or fan message so the release is campaign-ready.")
    if collaborator_splits and round(sum(float(split.get("share_percent", 0) or 0) for split in collaborator_splits), 4) >= 100.0:
        suggestions.append("Collaborator splits currently leave 0% for the owner payout.")
    if not has_primary_artist_links:
        suggestions.append("Link artist profiles to Spotify or Apple Music, or mark them as new artists.")
    if not suggestions and blockers:
        suggestions.append("Complete the missing checklist items to improve release readiness.")
    return {
        "score": score,
        "ready_for_submission": score >= 80 and len(blockers) <= 2,
        "checks": checks,
        "blockers": blockers,
        "suggestions": suggestions[:4],
    }


def build_release_campaign_kit(release: dict) -> dict:
    artists = ", ".join(extract_artist_names(release)) or "This artist"
    release_title = release.get("title") or "Untitled Release"
    urls = build_release_urls(release)
    headline = (release.get("marketing_settings") or {}).get("headline") or f"{release_title} by {artists}"
    fan_message = (release.get("marketing_settings") or {}).get("fan_message") or f"Stream {release_title} and share it with someone who needs it."
    return {
        "headline": headline,
        "fan_message": fan_message,
        "instagram_caption": f"{artists} just dropped {release_title}. Tap the smart link, run it up, and send it to your people. {urls['smart_link_url']}",
        "tiktok_hook": f"Use {release_title} by {artists} in your next post and tag your best moment.",
        "fan_email_subject": f"{artists} - {release_title}",
        "fan_email_body": f"{fan_message}\n\nOpen the release here: {urls['smart_link_url']}",
        "release_day_checklist": [
            "Post the smart link to all socials.",
            "Send your fan list a release-day email.",
            "Update your bio links with the smart link.",
            "Share assets with collaborators and managers.",
        ],
        "smart_link_url": urls["smart_link_url"],
        "pre_save_url": urls["pre_save_url"],
    }


def build_split_preview(release: dict) -> dict:
    collaborator_splits = release.get("collaborator_splits") or []
    owner_percent = get_owner_split_percent(release)
    owner_label = release.get("label_name") or release.get("artist_name") or "Owner"
    collaborators = [
        {
            "email": split.get("email"),
            "share_percent": float(split.get("share_percent", 0) or 0),
        }
        for split in collaborator_splits
    ]
    return {
        "owner": {
            "label": owner_label,
            "share_percent": owner_percent,
        },
        "collaborators": collaborators,
        "total_collaborator_percent": round(sum(item["share_percent"] for item in collaborators), 4),
        "is_balanced": round(owner_percent + sum(item["share_percent"] for item in collaborators), 4) <= 100.0,
    }


async def log_activity_event(
    *,
    action: str,
    message: str,
    actor: Optional[dict] = None,
    release: Optional[dict] = None,
    team_id: Optional[str] = None,
    metadata: Optional[dict] = None,
) -> None:
    activity_events = getattr(db, "activity_events", None)
    if activity_events is None:
        return

    event_doc = {
        "id": str(uuid.uuid4()),
        "action": action,
        "message": message[:280],
        "actor_id": str(actor.get("_id")) if actor and actor.get("_id") else None,
        "actor_name": (actor.get("name") if actor else None) or (actor.get("email") if actor else None) or "System",
        "actor_email": (actor.get("email") if actor else None),
        "release_id": release.get("id") if release else None,
        "release_title": release.get("title") if release else None,
        "team_id": team_id or (release.get("team_id") if release else None),
        "metadata": metadata or {},
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    await activity_events.insert_one(event_doc)


def serialize_activity_event(event: dict) -> dict:
    serialized = dict(event)
    if "_id" in serialized:
        serialized["_id"] = str(serialized["_id"])
    return serialized


def serialize_notification(notification: dict) -> dict:
    serialized = dict(notification)
    if "_id" in serialized:
        serialized.pop("_id", None)
    serialized["is_read"] = bool(serialized.get("is_read"))
    return serialized


async def create_user_notification(
    *,
    user_id: Optional[str] = None,
    user_email: Optional[str] = None,
    title: str,
    body: str,
    notification_type: str,
    link: Optional[str] = None,
    metadata: Optional[dict] = None,
) -> Optional[dict]:
    users = getattr(db, "users", None)
    notifications = getattr(db, "notifications", None)
    if notifications is None:
        return None

    resolved_user = None
    resolved_user_id = None
    resolved_email = (user_email or "").strip().lower() or None

    if users is not None:
        if user_id and ObjectId.is_valid(str(user_id)):
            resolved_user = await users.find_one({"_id": ObjectId(str(user_id))}, {"email": 1})
        elif resolved_email:
            resolved_user = await users.find_one({"email": resolved_email}, {"email": 1})

    if resolved_user:
        resolved_user_id = str(resolved_user.get("_id"))
        resolved_email = (resolved_user.get("email") or resolved_email or "").lower() or None
    elif user_id:
        resolved_user_id = str(user_id)

    if not resolved_user_id and not resolved_email:
        return None

    notification_doc = {
        "id": str(uuid.uuid4()),
        "user_id": resolved_user_id,
        "user_email": resolved_email,
        "type": notification_type,
        "title": title[:120],
        "body": body[:500],
        "link": link,
        "metadata": metadata or {},
        "is_read": False,
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    await notifications.insert_one(notification_doc)
    return notification_doc


def extract_comment_mentions(message: Optional[str]) -> List[str]:
    if not message:
        return []
    matches = re.findall(r"@?([A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})", message)
    mentions = []
    seen = set()
    for match in matches:
        email = match.strip().lower()
        if email and email not in seen:
            seen.add(email)
            mentions.append(email)
    return mentions


def serialize_release_comment(comment: dict) -> dict:
    serialized = dict(comment)
    if "_id" in serialized:
        serialized.pop("_id", None)
    serialized["mentions"] = extract_comment_mentions(serialized.get("message"))
    return serialized


def serialize_release_approval_request(approval: dict) -> dict:
    serialized = dict(approval)
    if "_id" in serialized:
        serialized.pop("_id", None)
    serialized["status"] = normalize_approval_request_status(serialized.get("status"))
    return serialized


def serialize_artist_profile(artist: dict) -> dict:
    serialized = dict(artist)
    serialized.pop("_id", None)
    serialized.pop("owner_user_id", None)
    return serialized


def _json_safe_value(value):
    if isinstance(value, dict):
        return {str(key): _json_safe_value(item) for key, item in value.items()}
    if isinstance(value, list):
        return [_json_safe_value(item) for item in value]
    if isinstance(value, tuple):
        return [_json_safe_value(item) for item in value]
    if isinstance(value, set):
        return [_json_safe_value(item) for item in value]
    if isinstance(value, ObjectId):
        return str(value)
    if isinstance(value, datetime):
        return value.isoformat()
    return value


async def get_release_team_members(release: dict) -> List[dict]:
    team_id = release.get("team_id")
    user_ids = {str(release.get("user_id") or "")}
    member_docs: List[dict] = []

    if team_id:
        team_clauses = [{"team_id": team_id}]
        if ObjectId.is_valid(team_id):
            team_clauses.append({"_id": ObjectId(team_id)})
        member_docs = await db.users.find(
            {"$or": team_clauses},
            {"password_hash": 0}
        ).to_list(100)
    elif release.get("user_id") and ObjectId.is_valid(str(release.get("user_id"))):
        owner = await db.users.find_one({"_id": ObjectId(release.get("user_id"))}, {"password_hash": 0})
        if owner:
            member_docs = [owner]

    normalized = []
    seen = set()
    for member in member_docs:
        member_id = str(member.get("_id"))
        if member_id in seen:
            continue
        seen.add(member_id)
        user_ids.add(member_id)
        normalized.append({
            "id": member_id,
            "name": member.get("name") or member.get("email"),
            "email": (member.get("email") or "").lower() or None,
            "role": member.get("role"),
        })

    if release.get("user_id") and str(release.get("user_id")) not in user_ids and ObjectId.is_valid(str(release.get("user_id"))):
        owner = await db.users.find_one({"_id": ObjectId(release.get("user_id"))}, {"password_hash": 0})
        if owner:
            normalized.append({
                "id": str(owner.get("_id")),
                "name": owner.get("name") or owner.get("email"),
                "email": (owner.get("email") or "").lower() or None,
                "role": owner.get("role"),
            })

    return normalized


def build_release_collaboration_summary(comments: List[dict], approvals: List[dict], members: List[dict]) -> dict:
    pending_approvals = [item for item in approvals if normalize_approval_request_status(item.get("status")) == "pending"]
    waiting_on = []
    for approval in pending_approvals:
        waiting_on.append({
            "approval_id": approval.get("id"),
            "assignee_email": approval.get("assignee_email"),
            "assignee_name": approval.get("assignee_name"),
            "request_type": approval.get("request_type"),
            "due_at": approval.get("due_at"),
            "note": approval.get("note"),
        })
    return {
        "comments": [serialize_release_comment(item) for item in comments],
        "approvals": [serialize_release_approval_request(item) for item in approvals],
        "members": members,
        "waiting_on": waiting_on,
        "open_approval_count": len(waiting_on),
        "recent_comment_count": len(comments),
    }


def validate_upload_file(file: UploadFile, *, allowed_extensions: set[str], max_bytes: int, label: str) -> str:
    filename = file.filename or ""
    extension = filename.split(".")[-1].lower() if "." in filename else ""
    if extension not in allowed_extensions:
        pretty_extensions = ", ".join(sorted(allowed_extensions))
        raise HTTPException(status_code=400, detail=f"{label} must be one of: {pretty_extensions}")

    size_header = file.headers.get("content-length") if file.headers else None
    if size_header:
        try:
            if int(size_header) > max_bytes:
                raise HTTPException(status_code=400, detail=f"{label} exceeds the maximum supported size")
        except ValueError:
            pass
    return extension


async def upload_image_file(file: UploadFile, *, upload_dir: Path, url_prefix: str, label: str = "Image") -> dict:
    extension = validate_upload_file(file, allowed_extensions={"jpg", "jpeg", "png", "webp"}, max_bytes=8 * 1024 * 1024, label=label)
    upload_dir.mkdir(parents=True, exist_ok=True)
    file_id = uuid.uuid4().hex
    filename = f"{file_id}.{extension}"
    path = upload_dir / filename
    try:
        contents = await file.read()
        path.write_bytes(contents)
    finally:
        await file.close()

    return {
        "message": "Image uploaded",
        "image_url": f"{url_prefix}/{filename}",
        "filename": filename,
    }


async def stream_upload_file_to_path(file: UploadFile, path: Path, *, max_bytes: int, chunk_size: int = 8 * 1024 * 1024) -> int:
    bytes_written = 0
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("wb") as handle:
        while True:
            chunk = await file.read(chunk_size)
            if not chunk:
                break
            bytes_written += len(chunk)
            if bytes_written > max_bytes:
                raise HTTPException(status_code=400, detail="Video file exceeds the 5GB upload limit")
            handle.write(chunk)
    return bytes_written


def normalize_site_staff_page(value: Optional[str]) -> str:
    normalized = (value or "").strip().lower()
    if normalized not in {"pricing", "careers"}:
        raise HTTPException(status_code=400, detail="Invalid page target")
    return normalized


def normalize_site_staff_pages(values: Optional[List[str]]) -> List[str]:
    pages = []
    for raw_value in values or []:
        page = (raw_value or "").strip().lower()
        if page in {"pricing", "careers"} and page not in pages:
            pages.append(page)
    if not pages:
        pages = ["pricing", "careers"]
    return pages


def normalize_site_staff_section(value: Optional[str]) -> str:
    normalized = (value or "department_head").strip().lower().replace(" ", "_")
    if normalized not in {"leadership", "executive", "department_head", "custom"}:
        return "custom"
    return normalized


def normalize_site_staff_slot_key(value: Optional[str], name: str, title: str) -> str:
    raw = (value or "").strip().lower()
    if raw:
        return slugify_text(raw)
    base = f"{title or name or 'staff'}-{uuid.uuid4().hex[:8]}"
    return slugify_text(base)


def serialize_site_staff_card(card: dict) -> dict:
    return {
        "id": str(card.get("_id")) if card.get("_id") else card.get("id") or card.get("slot_key"),
        "slot_key": card.get("slot_key"),
        "name": card.get("name"),
        "title": card.get("title"),
        "support_role": card.get("support_role"),
        "message": card.get("message"),
        "description": card.get("description"),
        "image_url": card.get("image_url"),
        "pages": card.get("pages") or ["pricing", "careers"],
        "section": card.get("section") or "custom",
        "order_index": card.get("order_index") or 0,
        "vacant": bool(card.get("vacant")),
        "abbreviation": card.get("abbreviation"),
        "active": bool(card.get("active", True)),
        "created_at": card.get("created_at"),
        "updated_at": card.get("updated_at"),
        "source": card.get("source") or "custom",
    }


def _site_staff_default_map() -> dict:
    return {card["slot_key"]: card for card in DEFAULT_SITE_STAFF_CARDS}


def build_site_staff_view(card: dict, default_card: Optional[dict] = None) -> dict:
    base = dict(default_card or {})
    base.update({k: v for k, v in card.items() if v is not None})
    base.setdefault("pages", (default_card or {}).get("pages") or ["pricing", "careers"])
    base.setdefault("section", (default_card or {}).get("section") or "custom")
    base.setdefault("order_index", (default_card or {}).get("order_index") or 0)
    base.setdefault("active", True)
    base.setdefault("vacant", False)
    base["source"] = "custom" if card.get("created_at") else "default"
    return serialize_site_staff_card(base)


async def load_site_staff_cards(include_inactive: bool = False) -> List[dict]:
    defaults = _site_staff_default_map()
    custom_cards = await db.site_staff_cards.find({}, {"_id": 0}).sort([("order_index", 1), ("updated_at", -1)]).to_list(500)
    merged: dict[str, dict] = {}

    for slot_key, default_card in defaults.items():
        merged[slot_key] = build_site_staff_view(default_card, default_card)

    for card in custom_cards:
        slot_key = normalize_site_staff_slot_key(card.get("slot_key"), card.get("name") or "", card.get("title") or "")
        card["slot_key"] = slot_key
        default_card = defaults.get(slot_key)
        merged[slot_key] = build_site_staff_view(card, default_card)

    cards = list(merged.values())
    if not include_inactive:
        cards = [card for card in cards if card.get("active", True)]
    cards.sort(key=lambda item: (item.get("section") or "custom", item.get("order_index") or 0, item.get("name") or ""))
    return cards


def resolve_site_staff_image_url(image_url: Optional[str]) -> Optional[str]:
    value = (image_url or "").strip()
    return value or None


def normalize_affiliate_slug(value: Optional[str], name: str = "") -> str:
    slug = slugify_text(str(value or name or ""))
    if not slug:
        slug = f"ref-{uuid.uuid4().hex[:8]}"
    return slug


def normalize_affiliate_code(value: Optional[str], slug: str) -> str:
    raw = re.sub(r"[^A-Z0-9]", "", str(value or "").upper())
    if not raw:
        raw = re.sub(r"[^A-Z0-9]", "", str(slug or "").upper())
    if not raw:
        raw = f"TRB{uuid.uuid4().hex[:6].upper()}"
    return raw[:40]


def resolve_affiliate_promo_code(page: Optional[dict]) -> str:
    if not page:
        return normalize_affiliate_code(None, "TRB")
    return normalize_affiliate_code(page.get("promo_code"), page.get("slug") or page.get("name") or "TRB")


def normalize_affiliate_discount_percent(value: Optional[int]) -> int:
    try:
        percent = int(value or 0)
    except (TypeError, ValueError):
        raise HTTPException(status_code=400, detail="Invalid discount percent")
    if percent < 1 or percent > 90:
        raise HTTPException(status_code=400, detail="Discount percent must be between 1 and 90")
    return percent


def resolve_affiliate_image_url(image_url: Optional[str]) -> Optional[str]:
    value = (image_url or "").strip()
    return value or None


def normalize_affiliate_plan(value: Optional[str]) -> str:
    normalized = (value or "artist").strip().lower()
    if normalized not in {"artist", "partner", "manager", "label", "enterprise"}:
        return "artist"
    return normalized


def serialize_affiliate_page(page: dict) -> dict:
    serialized = dict(page)
    if "_id" in serialized:
        serialized["_id"] = str(serialized["_id"])
    try:
        serialized["discount_percent"] = int(serialized.get("discount_percent") or 10)
    except (TypeError, ValueError):
        serialized["discount_percent"] = 10
    serialized["promo_code"] = resolve_affiliate_promo_code(serialized)
    serialized["button_label"] = serialized.get("button_label") or "Claim Offer"
    serialized["recommended_plan"] = normalize_affiliate_plan(serialized.get("recommended_plan"))
    serialized["recommended_plan_details"] = get_affiliate_plan_recommendation(serialized.get("recommended_plan"))
    serialized["active"] = bool(serialized.get("active", True))
    serialized["order_index"] = int(serialized.get("order_index") or 0)
    serialized["view_count"] = int(serialized.get("view_count") or 0)
    serialized["click_count"] = int(serialized.get("click_count") or 0)
    serialized["conversion_count"] = int(serialized.get("conversion_count") or 0)
    serialized["stripe_sync_status"] = serialized.get("stripe_sync_status") or ("active" if serialized.get("stripe_promotion_code_id") else "pending")
    serialized["public_url"] = f"{FRONTEND_URL}/{serialized.get('slug')}" if serialized.get("slug") else None
    serialized["checkout_url"] = f"{FRONTEND_URL}/pricing?ref={quote_plus(serialized.get('slug') or '')}" if serialized.get("slug") else None
    return serialized


def normalize_label_site_slug(value: Optional[str], label_name: str = "") -> str:
    slug = slugify_text(value or label_name or "")
    return slug or f"label-{uuid.uuid4().hex[:8]}"


def serialize_label_site(site: dict) -> dict:
    serialized = dict(site)
    if "_id" in serialized:
        serialized["_id"] = str(serialized["_id"])
    if serialized.get("owner_user_id") is not None:
        serialized["owner_user_id"] = str(serialized["owner_user_id"])
    if serialized.get("owner_team_id") is not None:
        serialized["owner_team_id"] = str(serialized["owner_team_id"])
    serialized["slug"] = normalize_label_site_slug(serialized.get("slug"), serialized.get("label_name") or "")
    serialized["active"] = bool(serialized.get("active", True))
    serialized["staff"] = sorted(
        [
            {
                "name": (entry.get("name") or "").strip(),
                "title": (entry.get("title") or "").strip(),
                "image_url": resolve_site_staff_image_url(entry.get("image_url")) or entry.get("image_url"),
                "description": (entry.get("description") or "").strip() or None,
                "order_index": int(entry.get("order_index") or 0),
            }
            for entry in (serialized.get("staff") or [])
            if (entry.get("name") or "").strip() or (entry.get("title") or "").strip()
        ],
        key=lambda entry: (entry.get("order_index") or 0, entry.get("name") or ""),
    )
    serialized["artists"] = sorted(
        [
            {
                "name": (entry.get("name") or "").strip(),
                "headline": (entry.get("headline") or "").strip() or None,
                "image_url": resolve_site_staff_image_url(entry.get("image_url")) or entry.get("image_url"),
                "public_slug": (entry.get("public_slug") or "").strip() or None,
                "order_index": int(entry.get("order_index") or 0),
            }
            for entry in (serialized.get("artists") or [])
            if (entry.get("name") or "").strip()
        ],
        key=lambda entry: (entry.get("order_index") or 0, entry.get("name") or ""),
    )
    serialized["public_url"] = f"{FRONTEND_URL}/{serialized['slug']}" if serialized.get("slug") else None
    return serialized


def normalize_artist_site_slug(value: Optional[str], artist_name: str = "") -> str:
    slug = slugify_text(value or artist_name or "")
    return slug or f"artist-{uuid.uuid4().hex[:8]}"


def serialize_artist_site(site: dict) -> dict:
    serialized = dict(site)
    if "_id" in serialized:
        serialized["_id"] = str(serialized["_id"])
    if serialized.get("owner_user_id") is not None:
        serialized["owner_user_id"] = str(serialized["owner_user_id"])
    if serialized.get("owner_team_id") is not None:
        serialized["owner_team_id"] = str(serialized["owner_team_id"])
    serialized["slug"] = normalize_artist_site_slug(serialized.get("slug"), serialized.get("artist_name") or "")
    serialized["active"] = bool(serialized.get("active", True))
    serialized["payment_status"] = (serialized.get("payment_status") or "unpaid").strip().lower()
    serialized["public_url"] = f"{FRONTEND_URL}/{serialized['slug']}" if serialized.get("slug") else None
    return serialized


async def load_affiliate_pages(include_inactive: bool = False) -> List[dict]:
    pages = await db.affiliate_pages.find({}, {"_id": 0}).sort([("order_index", 1), ("updated_at", -1)]).to_list(500)
    serialized = [serialize_affiliate_page(page) for page in pages]
    if not include_inactive:
        serialized = [page for page in serialized if page.get("active", True)]
    serialized.sort(key=lambda item: (item.get("order_index") or 0, item.get("name") or ""))
    return serialized


async def get_affiliate_page_by_slug(slug: str) -> Optional[dict]:
    normalized_slug = normalize_affiliate_slug(slug)
    page = await db.affiliate_pages.find_one({"slug": normalized_slug}, {"_id": 0})
    if not page:
        return None
    return serialize_affiliate_page(page)


async def sync_affiliate_stripe_codes(page: dict) -> dict:
    if not STRIPE_API_KEY:
        raise HTTPException(status_code=500, detail="Stripe not configured")

    slug = normalize_affiliate_slug(page.get("slug"), page.get("name") or "")
    discount_percent = normalize_affiliate_discount_percent(page.get("discount_percent"))
    promo_code = resolve_affiliate_promo_code(page)
    now = datetime.now(timezone.utc).isoformat()

    existing_code = str(page.get("promo_code") or "").strip().upper()
    try:
        existing_discount = int(page.get("discount_percent") or 0)
    except (TypeError, ValueError):
        existing_discount = 0
    existing_coupon_id = (page.get("stripe_coupon_id") or "").strip()
    existing_promo_id = (page.get("stripe_promotion_code_id") or "").strip()

    if existing_coupon_id and existing_promo_id and existing_code == promo_code and existing_discount == discount_percent:
        return {
            "stripe_coupon_id": existing_coupon_id,
            "stripe_promotion_code_id": existing_promo_id,
            "promo_code": promo_code,
            "stripe_coupon_percent_off": discount_percent,
            "stripe_sync_status": "active",
            "stripe_sync_error": None,
            "stripe_synced_at": now,
        }

    if existing_promo_id:
        try:
            await asyncio.to_thread(stripe.PromotionCode.modify, existing_promo_id, active=False)
        except Exception as exc:
            logger.warning("Failed to deactivate prior affiliate promotion code %s: %s", existing_promo_id, exc)

    coupon = await asyncio.to_thread(
        stripe.Coupon.create,
        percent_off=discount_percent,
        duration="once",
        name=f"{page.get('name') or slug} referral discount",
        metadata={
            "affiliate_slug": slug,
            "affiliate_name": page.get("name") or "",
        },
    )

    promo_candidates = []
    if promo_code:
        promo_candidates.append(promo_code)
        promo_candidates.append(f"{promo_code}10")
        promo_candidates.append(f"{promo_code}OFF")
    promo_candidates.append(normalize_affiliate_code(None, f"{slug}-10"))
    promo_candidates.append(normalize_affiliate_code(None, f"{slug}-off"))

    promotion_code = None
    last_error = None
    for candidate_code in dict.fromkeys(promo_candidates):
        try:
            promotion_code = await asyncio.to_thread(
                stripe.PromotionCode.create,
                promotion={
                    "type": "coupon",
                    "coupon": coupon.id,
                },
                code=candidate_code,
                active=True,
                metadata={
                    "affiliate_slug": slug,
                    "affiliate_name": page.get("name") or "",
                },
            )
            promo_code = candidate_code
            break
        except Exception as exc:
            last_error = exc
            logger.warning("Stripe promotion code creation failed for %s: %s", candidate_code, exc)

    if not promotion_code:
        try:
            await asyncio.to_thread(stripe.Coupon.modify, coupon.id, active=False)
        except Exception:
            pass
        raise HTTPException(status_code=502, detail=f"Stripe promotion code creation failed: {last_error}")

    return {
        "stripe_coupon_id": coupon.id,
        "stripe_promotion_code_id": promotion_code.id,
        "promo_code": promotion_code.code,
        "stripe_coupon_percent_off": discount_percent,
        "stripe_sync_status": "active",
        "stripe_sync_error": None,
        "stripe_synced_at": now,
    }


def get_affiliate_plan_recommendation(plan: Optional[str]) -> dict:
    normalized = normalize_affiliate_plan(plan)
    recommendations = {
        "artist": {
            "label": "Artist",
            "price": "$0",
            "best_for": "Independent creators starting out",
            "summary": "Free starter access with distribution, basic royalty tracking, and release tools.",
            "highlights": ["Unlimited releases", "150+ platform delivery", "90% royalties"],
        },
        "partner": {
            "label": "Partner",
            "price": "$0",
            "best_for": "Established artists who want priority handling",
            "summary": "Best when the listener base is already moving and release speed matters.",
            "highlights": ["95% royalties", "Priority store handling", "Priority support"],
        },
        "manager": {
            "label": "Artist+",
            "price": "$5/year",
            "best_for": "Artists who want a few extra conveniences",
            "summary": "A light annual upgrade for saved defaults, reusable templates, and quick workflow wins.",
            "highlights": ["Saved upload defaults", "Reusable templates", "Basic priority support"],
        },
        "label": {
            "label": "Label",
            "price": "$10/year",
            "best_for": "Labels and brand-led teams",
            "summary": "Best value for teams that want branding, splits, and label control.",
            "highlights": ["100% royalties", "Custom branding", "Split tools"],
        },
        "enterprise": {
            "label": "Enterprise",
            "price": "Custom",
            "best_for": "Agencies and bigger operations",
            "summary": "Tailored setup for larger catalogs, support needs, and custom workflows.",
            "highlights": ["Custom onboarding", "Dedicated support", "Tailored workflow"],
        },
    }
    return recommendations.get(normalized, recommendations["artist"])


async def resolve_stripe_promotion_code_id(code: Optional[str]) -> Optional[str]:
    normalized = re.sub(r"[^A-Z0-9]", "", (code or "").upper())
    if not normalized:
        return None

    def _lookup():
        try:
            result = stripe.PromotionCode.list(code=normalized, active=True, limit=1)
        except Exception:
            try:
                result = stripe.PromotionCode.list(active=True, limit=100)
            except Exception as exc:
                logger.warning("Stripe promotion code lookup failed for %s: %s", normalized, exc)
                return None
        for item in getattr(result, "data", []) or []:
            if re.sub(r"[^A-Z0-9]", "", (getattr(item, "code", "") or "").upper()) == normalized:
                return item.id
        return None

    try:
        return await asyncio.to_thread(_lookup)
    except Exception as exc:
        logger.warning("Stripe promotion code lookup errored for %s: %s", normalized, exc)
        return None


def normalize_catalog_text(value: Optional[str]) -> str:
    return re.sub(r"[^a-z0-9]+", " ", (value or "").strip().lower()).strip()


def split_catalog_artists(value: Optional[str]) -> List[str]:
    if not value:
        return []
    parts = re.split(r",|/|&|\bx\b|feat\.?|featuring", value, flags=re.IGNORECASE)
    return [part.strip() for part in parts if part and part.strip()]


def catalog_artist_overlap(candidate_text: Optional[str], reference_artists: List[str]) -> bool:
    candidate_names = {normalize_catalog_text(name) for name in split_catalog_artists(candidate_text) if normalize_catalog_text(name)}
    reference_names = {normalize_catalog_text(name) for name in reference_artists if normalize_catalog_text(name)}
    return bool(candidate_names & reference_names)


async def run_metadata_match_check(release: dict, track_target: dict) -> dict:
    scan = await run_audio_source_scan(release, track_target)
    if scan.get("passed") is False:
        return scan
    scan.setdefault("reason", "No platform metadata match detected.")
    scan.setdefault("providers_checked", ["internal approved catalog"])
    scan.setdefault("warnings", [])
    return scan


def _build_metadata_match_result(
    *,
    provider: str,
    match_type: str,
    title: str,
    artist_text: str,
    link: Optional[str] = None,
    release_title: Optional[str] = None,
    score: float = 1.0,
    raw_query: Optional[dict] = None,
    raw_match: Optional[dict] = None,
    evidence_type: str = "direct_reupload",
    evidence_label: Optional[str] = None,
) -> dict:
    return {
        "passed": False,
        "reason": f'{provider[:1].upper()}{provider[1:]} metadata match found: "{title}"{f" by {artist_text}" if artist_text else ""}.',
        "score": score,
        "provider": provider,
        "match_type": match_type,
        "evidence_type": evidence_type,
        "evidence_label": evidence_label or (
            "Likely direct reupload or duplicate release"
            if evidence_type == "direct_reupload"
            else "Likely sample, reuse, or catalog reference"
        ),
        "raw": {
            "provider": provider,
            "query": raw_query or {},
            "match": {
                "title": title,
                "artist_text": artist_text,
                "release_title": release_title,
                "link": link,
                "score": score,
                "match_type": match_type,
                **(raw_match or {}),
            },
        },
    }


def _build_audio_source_scan_context(release: dict, track_target: dict) -> dict:
    release_title = (release.get("title") or "").strip()
    release_artists = extract_artist_names(release)
    release_artist_text = ", ".join(release_artists)
    track_title = (track_target.get("title") or "").strip() or f'Track {track_target.get("track_number") or 1}'

    primary_artist_names = []
    for artist in track_target.get("primary_artists") or []:
        if isinstance(artist, dict):
            name = (artist.get("name") or "").strip()
        else:
            name = str(artist).strip()
        if name:
            primary_artist_names.append(name)

    featured_artist_names = []
    for artist in track_target.get("featured_artists_full") or []:
        if isinstance(artist, dict):
            name = (artist.get("name") or "").strip()
        else:
            name = str(artist).strip()
        if name:
            featured_artist_names.append(f"feat. {name}")

    track_artist_text = ", ".join([*primary_artist_names, *featured_artist_names]).strip() or release_artist_text
    return {
        "release_title": release_title,
        "release_artists": release_artists,
        "release_artist_text": release_artist_text,
        "track_title": track_title,
        "track_artist_text": track_artist_text,
        "track_isrc": sanitize_export_code(track_target.get("isrc")),
        "release_upc": sanitize_export_code(release.get("upc")),
    }


def _classify_audio_theft_evidence(scan: Optional[dict]) -> str:
    if not scan:
        return "inconclusive"
    if scan.get("scan_status") == "provider_unavailable" or scan.get("available") is False:
        return "provider_unavailable"
    if scan.get("scan_status") == "auto_cleared":
        return "verified_original"
    if scan.get("scan_status") == "source_mismatch":
        if (scan.get("match_type") or "").lower() == "partial":
            return "sample_or_reuse"
        return "direct_reupload"
    if scan.get("scan_status") == "needs_review":
        return "inconclusive"
    return "inconclusive"


def _summarize_audio_scan_evidence(track_results: List[dict]) -> list[dict]:
    evidence: list[dict] = []
    for track in track_results:
        scan = track.get("audio_source_scan") if isinstance(track, dict) else None
        if isinstance(scan, dict):
            evidence.append({
                "track_number": track.get("track_number"),
                "track_title": track.get("title"),
                "scan_status": scan.get("scan_status") or ("source_mismatch" if scan.get("passed") is False else "needs_review"),
                "provider": scan.get("provider"),
                "match_type": scan.get("match_type"),
                "evidence_type": scan.get("evidence_type") or _classify_audio_theft_evidence(scan),
                "confidence": scan.get("confidence"),
                "reason": scan.get("reason"),
                "sources_checked": scan.get("sources_checked") or [],
                "warnings": scan.get("warnings") or [],
            })

        if track.get("similarity_warning"):
            evidence.append({
                "track_number": track.get("track_number"),
                "track_title": track.get("title"),
                "scan_status": "source_mismatch",
                "provider": "cross-track similarity",
                "match_type": "duplicate_or_similarity",
                "evidence_type": "sample_or_reuse",
                "confidence": 0.8,
                "reason": track.get("similarity_warning"),
                "sources_checked": [],
                "warnings": [],
            })
    return evidence


def _score_audio_source_scan(source_results: List[dict], query: dict) -> float:
    matched_results = [result for result in source_results if result.get("status") == "matched"]
    if matched_results:
        return max(float(result.get("confidence") or 0.0) for result in matched_results)

    available_results = [result for result in source_results if result.get("available", True) and result.get("status") != "unavailable"]
    confidence = 0.55
    confidence += min(0.3, 0.12 * len(available_results))
    if query.get("track_isrc"):
        confidence += 0.06
    if query.get("release_upc"):
        confidence += 0.06
    if query.get("track_title"):
        confidence += 0.03
    if not any(result.get("warnings") for result in available_results):
        confidence += 0.03
    if any(result.get("available") is False or result.get("status") == "unavailable" for result in source_results):
        confidence -= 0.08
    return round(max(0.0, min(0.99, confidence)), 2)


def _finalize_audio_source_scan_result(
    *,
    source_results: List[dict],
    provider_names: List[str],
    provider_errors: List[str],
    query: dict,
) -> dict:
    match_result = next((result for result in source_results if result.get("status") == "matched"), None)
    confidence = _score_audio_source_scan(source_results, query)
    sources_checked = [result.get("provider") for result in source_results if result.get("available", True) and result.get("provider")]
    available_results = [result for result in source_results if result.get("available", True) and result.get("status") != "unavailable"]
    providers_checked = list(dict.fromkeys(provider_names))

    if match_result:
        raw_match = (match_result.get("raw") or {}).get("match") or {}
        return {
            **match_result,
            "scan_status": "source_mismatch",
            "confidence": float(match_result.get("confidence") or 1.0),
            "providers_checked": providers_checked,
            "sources_checked": sources_checked,
            "warnings": list(dict.fromkeys([*(match_result.get("warnings") or []), *provider_errors])),
            "raw": {
                "query": query,
                "sources_checked": source_results,
                "match": raw_match,
            },
        }

    if not available_results:
        return {
            "passed": True,
            "available": False,
            "scan_status": "provider_unavailable",
            "reason": "Audio source verification is unavailable right now.",
            "confidence": confidence,
            "evidence_type": "provider_unavailable",
            "providers_checked": providers_checked,
            "sources_checked": sources_checked,
            "warnings": provider_errors,
            "raw": {
                "query": query,
                "sources_checked": source_results,
            },
        }

    auto_clear = confidence >= MODERATION_AUTO_CLEAR_CONFIDENCE_THRESHOLD and len(sources_checked) >= MODERATION_AUTO_CLEAR_MIN_SOURCES
    return {
        "passed": True,
        "available": True,
        "scan_status": "auto_cleared" if auto_clear else "needs_review",
        "reason": (
            f"Verified against {len(sources_checked)} catalog source{'s' if len(sources_checked) != 1 else ''} with confidence {confidence:.2f}."
            if auto_clear
            else f"Audio verification needs review. Confidence is {confidence:.2f}, which is below the auto-clear threshold."
        ),
        "confidence": confidence,
        "evidence_type": "verified_original" if auto_clear else "inconclusive",
        "providers_checked": providers_checked,
        "sources_checked": sources_checked,
        "warnings": provider_errors,
        "raw": {
            "query": query,
            "sources_checked": source_results,
        },
    }


async def run_audio_source_scan(release: dict, track_target: dict) -> dict:
    context = _build_audio_source_scan_context(release, track_target)
    provider_errors: List[str] = []
    source_results: List[dict] = []
    provider_names = ["internal approved catalog"]

    async def _attempt(provider_name: str, coro):
        try:
            return await coro
        except HTTPException as exc:
            provider_errors.append(f"{provider_name}: {exc.detail}")
            source_results.append({
                "provider": provider_name,
                "status": "unavailable",
                "available": False,
                "reason": exc.detail,
                "warnings": [str(exc.detail)],
                "confidence": 0.0,
            })
            return None
        except Exception as exc:
            provider_errors.append(f"{provider_name}: {exc}")
            source_results.append({
                "provider": provider_name,
                "status": "unavailable",
                "available": False,
                "reason": str(exc),
                "warnings": [str(exc)],
                "confidence": 0.0,
            })
            return None

    query = {
        "title": context["track_title"],
        "artist_text": context["track_artist_text"],
        "isrc": context["track_isrc"],
        "upc": context["release_upc"],
    }

    internal_match = await _attempt("internal approved catalog", _find_internal_approved_catalog_match(release, track_target))
    if internal_match:
        candidate_title = internal_match.get("track_title") or context["track_title"]
        candidate_artist_text = internal_match.get("artist_text") or context["release_artist_text"]
        result = _build_metadata_match_result(
            provider="internal approved catalog",
            match_type="approved_catalog",
            title=candidate_title,
            artist_text=candidate_artist_text,
            link=None,
            release_title=internal_match.get("release_title") or context["release_title"],
            score=0.98,
            raw_query=query,
            raw_match=internal_match,
        )
        source_results.append({
            "provider": "internal approved catalog",
            "passed": False,
            "status": "matched",
            "available": True,
            "reason": result["reason"],
            "confidence": 0.98,
            "match_type": "approved_catalog",
            "evidence_type": result.get("evidence_type"),
            "raw": result["raw"],
        })
        return _finalize_audio_source_scan_result(
            source_results=source_results,
            provider_names=provider_names,
            provider_errors=provider_errors,
            query=query,
        )

    source_results.append({
        "provider": "internal approved catalog",
        "status": "passed",
        "available": True,
        "reason": "No internal approved catalog match detected.",
        "confidence": 0.6,
    })

    if WEB_EVIDENCE_ENABLED:
        if context["track_title"]:
            provider_names.append("wikipedia")
            wiki_page = await _attempt("wikipedia", wikipedia_search_page_by_title_artist(context["track_title"], context["track_artist_text"]))
            if wiki_page:
                source_results.append({
                    "provider": "wikipedia",
                    "status": "passed",
                    "available": True,
                    "reason": f'Wikipedia search found a likely reference page: "{wiki_page.get("name")}".',
                    "confidence": 0.62,
                    "evidence_type": "inconclusive",
                    "raw": {
                        "provider": "wikipedia",
                        "query": {
                            "title": context["track_title"],
                            "artist_text": context["track_artist_text"],
                        },
                        "match": wiki_page,
                    },
                    "link": wiki_page.get("url"),
                })
            else:
                source_results.append({
                    "provider": "wikipedia",
                    "status": "passed",
                    "available": True,
                    "reason": "No Wikipedia reference page detected.",
                    "confidence": 0.45,
                })

        if context["track_isrc"]:
            provider_names.append("musicbrainz")
            mb_recording = await _attempt("musicbrainz", musicbrainz_find_recording_by_isrc(context["track_isrc"]))
            if mb_recording:
                candidate_title = mb_recording.get("name") or context["track_title"]
                candidate_artist_text = mb_recording.get("artist_text") or ""
                if normalize_catalog_text(candidate_title) == normalize_catalog_text(context["track_title"]) and (
                    catalog_artist_overlap(candidate_artist_text, context["release_artists"]) or not context["release_artists"]
                ):
                    result = _build_metadata_match_result(
                        provider="musicbrainz",
                        match_type="isrc",
                        title=candidate_title,
                        artist_text=candidate_artist_text,
                        link=mb_recording.get("url"),
                        release_title=mb_recording.get("release_title"),
                        score=0.95,
                        raw_query={"isrc": context["track_isrc"]},
                        raw_match=mb_recording,
                    )
                    source_results.append({
                        "provider": "musicbrainz",
                        "passed": False,
                        "status": "matched",
                        "available": True,
                        "reason": result["reason"],
                        "confidence": 0.95,
                        "match_type": "isrc",
                        "evidence_type": result.get("evidence_type"),
                        "raw": result["raw"],
                        "link": mb_recording.get("url"),
                    })
                    return _finalize_audio_source_scan_result(
                        source_results=source_results,
                        provider_names=provider_names,
                        provider_errors=provider_errors,
                        query=query,
                    )
            source_results.append({
                "provider": "musicbrainz",
                "status": "passed",
                "available": True,
                "reason": "No MusicBrainz ISRC match detected.",
                "confidence": 0.72,
            })

        if context["release_upc"] and (track_target.get("track_number") in {1, None}):
            mb_release = await _attempt("musicbrainz", musicbrainz_find_release_by_upc(context["release_upc"]))
            if mb_release:
                candidate_title = mb_release.get("name") or context["release_title"] or context["track_title"]
                candidate_artist_text = mb_release.get("artist_text") or context["release_artist_text"]
                result = _build_metadata_match_result(
                    provider="musicbrainz",
                    match_type="upc",
                    title=candidate_title,
                    artist_text=candidate_artist_text,
                    link=mb_release.get("url"),
                    release_title=mb_release.get("name"),
                    score=0.94,
                    raw_query={"upc": context["release_upc"]},
                    raw_match=mb_release,
                )
                source_results.append({
                    "provider": "musicbrainz",
                    "passed": False,
                    "status": "matched",
                    "available": True,
                    "reason": result["reason"],
                    "confidence": 0.94,
                    "match_type": "upc",
                    "evidence_type": result.get("evidence_type"),
                    "raw": result["raw"],
                    "link": mb_release.get("url"),
                })
                return _finalize_audio_source_scan_result(
                    source_results=source_results,
                    provider_names=provider_names,
                    provider_errors=provider_errors,
                    query=query,
                )
            source_results.append({
                "provider": "musicbrainz",
                "status": "passed",
                "available": True,
                "reason": "No MusicBrainz UPC match detected.",
                "confidence": 0.72,
            })

        if context["track_title"]:
            mb_recording = await _attempt("musicbrainz", musicbrainz_search_recording_by_title_artist(context["track_title"], context["track_artist_text"]))
            if mb_recording:
                candidate_title = mb_recording.get("name") or context["track_title"]
                candidate_artist_text = mb_recording.get("artist_text") or ""
                result = _build_metadata_match_result(
                    provider="musicbrainz",
                    match_type="search",
                    title=candidate_title,
                    artist_text=candidate_artist_text,
                    link=mb_recording.get("url"),
                    release_title=mb_recording.get("release_title"),
                    score=0.88,
                    raw_query={"title": context["track_title"], "artist_text": context["track_artist_text"]},
                    raw_match=mb_recording,
                )
                source_results.append({
                    "provider": "musicbrainz",
                    "passed": False,
                    "status": "matched",
                    "available": True,
                    "reason": result["reason"],
                    "confidence": 0.88,
                    "match_type": "search",
                    "evidence_type": result.get("evidence_type"),
                    "raw": result["raw"],
                    "link": mb_recording.get("url"),
                })
                return _finalize_audio_source_scan_result(
                    source_results=source_results,
                    provider_names=provider_names,
                    provider_errors=provider_errors,
                    query=query,
                )
            source_results.append({
                "provider": "musicbrainz",
                "status": "passed",
                "available": True,
                "reason": "No MusicBrainz search match detected.",
                "confidence": 0.72,
            })

            mb_release = await _attempt("musicbrainz", musicbrainz_search_release_by_title_artist(context["release_title"], context["release_artist_text"]))
            if mb_release:
                candidate_title = mb_release.get("name") or context["release_title"] or context["track_title"]
                candidate_artist_text = mb_release.get("artist_text") or context["release_artist_text"]
                result = _build_metadata_match_result(
                    provider="musicbrainz",
                    match_type="search",
                    title=candidate_title,
                    artist_text=candidate_artist_text,
                    link=mb_release.get("url"),
                    release_title=mb_release.get("name"),
                    score=0.88,
                    raw_query={"title": context["release_title"], "artist_text": context["release_artist_text"]},
                    raw_match=mb_release,
                )
                source_results.append({
                    "provider": "musicbrainz",
                    "passed": False,
                    "status": "matched",
                    "available": True,
                    "reason": result["reason"],
                    "confidence": 0.88,
                    "match_type": "search",
                    "evidence_type": result.get("evidence_type"),
                    "raw": result["raw"],
                    "link": mb_release.get("url"),
                })
                return _finalize_audio_source_scan_result(
                    source_results=source_results,
                    provider_names=provider_names,
                    provider_errors=provider_errors,
                    query=query,
                )
            source_results.append({
                "provider": "musicbrainz",
                "status": "passed",
                "available": True,
                "reason": "No MusicBrainz release search match detected.",
                "confidence": 0.72,
            })

    if spotify_is_configured():
        provider_names.append("spotify")
    if apple_music_is_configured():
        provider_names.append("apple music")

    if context["track_isrc"] and spotify_is_configured():
        spotify_song = await _attempt("spotify", spotify_find_track_by_isrc(context["track_isrc"]))
        if spotify_song:
            candidate_title = spotify_song.get("name") or context["track_title"]
            candidate_artist_text = spotify_song.get("artist_text") or ""
            if normalize_catalog_text(candidate_title) == normalize_catalog_text(context["track_title"]) and (
                catalog_artist_overlap(candidate_artist_text, context["release_artists"]) or not context["release_artists"]
            ):
                result = _build_metadata_match_result(
                    provider="spotify",
                    match_type="isrc",
                    title=candidate_title,
                    artist_text=candidate_artist_text,
                    link=spotify_song.get("url"),
                    release_title=spotify_song.get("album_name"),
                    score=0.97,
                    raw_query={"isrc": context["track_isrc"]},
                    raw_match=spotify_song,
                )
                source_results.append({
                    "provider": "spotify",
                    "passed": False,
                    "status": "matched",
                    "available": True,
                    "reason": result["reason"],
                    "confidence": 0.97,
                    "match_type": "isrc",
                    "evidence_type": result.get("evidence_type"),
                    "raw": result["raw"],
                    "link": spotify_song.get("url"),
                })
                return _finalize_audio_source_scan_result(
                    source_results=source_results,
                    provider_names=provider_names,
                    provider_errors=provider_errors,
                    query=query,
                )
        source_results.append({
            "provider": "spotify",
            "status": "passed",
            "available": True,
            "reason": "No Spotify ISRC match detected.",
            "confidence": 0.7,
        })

    if context["track_isrc"] and apple_music_is_configured():
        apple_song = await _attempt("apple music", apple_music_find_song_by_isrc(context["track_isrc"]))
        if apple_song:
            candidate_title = apple_song.get("name") or context["track_title"]
            candidate_artist_text = apple_song.get("artist_text") or ""
            if normalize_catalog_text(candidate_title) == normalize_catalog_text(context["track_title"]) and (
                catalog_artist_overlap(candidate_artist_text, context["release_artists"]) or not context["release_artists"]
            ):
                result = _build_metadata_match_result(
                    provider="apple music",
                    match_type="isrc",
                    title=candidate_title,
                    artist_text=candidate_artist_text,
                    link=apple_song.get("url"),
                    release_title=apple_song.get("album_name"),
                    score=0.97,
                    raw_query={"isrc": context["track_isrc"]},
                    raw_match=apple_song,
                )
                source_results.append({
                    "provider": "apple music",
                    "passed": False,
                    "status": "matched",
                    "available": True,
                    "reason": result["reason"],
                    "confidence": 0.97,
                    "match_type": "isrc",
                    "evidence_type": result.get("evidence_type"),
                    "raw": result["raw"],
                    "link": apple_song.get("url"),
                })
                return _finalize_audio_source_scan_result(
                    source_results=source_results,
                    provider_names=provider_names,
                    provider_errors=provider_errors,
                    query=query,
                )
        source_results.append({
            "provider": "apple music",
            "status": "passed",
            "available": True,
            "reason": "No Apple Music ISRC match detected.",
            "confidence": 0.7,
        })

    if context["release_upc"] and (track_target.get("track_number") in {1, None}):
        spotify_album = await _attempt("spotify", spotify_find_album_by_upc(context["release_upc"]))
        if spotify_album:
            candidate_title = spotify_album.get("name") or context["release_title"] or context["track_title"]
            candidate_artist_text = spotify_album.get("artist_text") or context["release_artist_text"]
            result = _build_metadata_match_result(
                provider="spotify",
                match_type="upc",
                title=candidate_title,
                artist_text=candidate_artist_text,
                link=spotify_album.get("url"),
                release_title=spotify_album.get("name"),
                score=0.96,
                raw_query={"upc": context["release_upc"]},
                raw_match=spotify_album,
            )
            source_results.append({
                "provider": "spotify",
                "passed": False,
                "status": "matched",
                "available": True,
                "reason": result["reason"],
                "confidence": 0.96,
                "match_type": "upc",
                "evidence_type": result.get("evidence_type"),
                "raw": result["raw"],
                "link": spotify_album.get("url"),
            })
            return _finalize_audio_source_scan_result(
                source_results=source_results,
                provider_names=provider_names,
                provider_errors=provider_errors,
                query=query,
            )
        source_results.append({
            "provider": "spotify",
            "status": "passed",
            "available": True,
            "reason": "No Spotify UPC match detected.",
            "confidence": 0.7,
        })

        apple_album = await _attempt("apple music", apple_music_find_album_by_upc(context["release_upc"]))
        if apple_album:
            candidate_title = apple_album.get("name") or context["release_title"] or context["track_title"]
            candidate_artist_text = apple_album.get("artist_text") or context["release_artist_text"]
            result = _build_metadata_match_result(
                provider="apple music",
                match_type="upc",
                title=candidate_title,
                artist_text=candidate_artist_text,
                link=apple_album.get("url"),
                release_title=apple_album.get("name"),
                score=0.96,
                raw_query={"upc": context["release_upc"]},
                raw_match=apple_album,
            )
            source_results.append({
                "provider": "apple music",
                "passed": False,
                "status": "matched",
                "available": True,
                "reason": result["reason"],
                "confidence": 0.96,
                "match_type": "upc",
                "evidence_type": result.get("evidence_type"),
                "raw": result["raw"],
                "link": apple_album.get("url"),
            })
            return _finalize_audio_source_scan_result(
                source_results=source_results,
                provider_names=provider_names,
                provider_errors=provider_errors,
                query=query,
            )
        source_results.append({
            "provider": "apple music",
            "status": "passed",
            "available": True,
            "reason": "No Apple Music UPC match detected.",
            "confidence": 0.7,
        })

    if context["track_title"]:
        if spotify_is_configured():
            spotify_song = await _attempt("spotify", spotify_search_track_by_title_artist(context["track_title"], context["track_artist_text"]))
            if spotify_song:
                candidate_title = spotify_song.get("name") or context["track_title"]
                candidate_artist_text = spotify_song.get("artist_text") or ""
                if normalize_catalog_text(candidate_title) == normalize_catalog_text(context["track_title"]) and (
                    catalog_artist_overlap(candidate_artist_text, context["release_artists"]) or not context["release_artists"]
                ):
                    result = _build_metadata_match_result(
                        provider="spotify",
                        match_type="search",
                        title=candidate_title,
                        artist_text=candidate_artist_text,
                        link=spotify_song.get("url"),
                        release_title=spotify_song.get("album_name"),
                        score=0.9,
                        raw_query={"title": context["track_title"], "artist_text": context["track_artist_text"]},
                        raw_match=spotify_song,
                    )
                    source_results.append({
                        "provider": "spotify",
                        "passed": False,
                        "status": "matched",
                        "available": True,
                        "reason": result["reason"],
                        "confidence": 0.9,
                        "match_type": "search",
                        "evidence_type": result.get("evidence_type"),
                        "raw": result["raw"],
                        "link": spotify_song.get("url"),
                    })
                    return _finalize_audio_source_scan_result(
                        source_results=source_results,
                        provider_names=provider_names,
                        provider_errors=provider_errors,
                        query=query,
                    )
            source_results.append({
                "provider": "spotify",
                "status": "passed",
                "available": True,
                "reason": "No Spotify search match detected.",
                "confidence": 0.7,
            })

        if apple_music_is_configured():
            apple_song = await _attempt("apple music", apple_music_search_song_by_title_artist(context["track_title"], context["track_artist_text"]))
            if apple_song:
                candidate_title = apple_song.get("name") or context["track_title"]
                candidate_artist_text = apple_song.get("artist_text") or ""
                if normalize_catalog_text(candidate_title) == normalize_catalog_text(context["track_title"]) and (
                    catalog_artist_overlap(candidate_artist_text, context["release_artists"]) or not context["release_artists"]
                ):
                    result = _build_metadata_match_result(
                        provider="apple music",
                        match_type="search",
                        title=candidate_title,
                        artist_text=candidate_artist_text,
                        link=apple_song.get("url"),
                        release_title=apple_song.get("album_name"),
                        score=0.9,
                        raw_query={"title": context["track_title"], "artist_text": context["track_artist_text"]},
                        raw_match=apple_song,
                    )
                    source_results.append({
                        "provider": "apple music",
                        "passed": False,
                        "status": "matched",
                        "available": True,
                        "reason": result["reason"],
                        "confidence": 0.9,
                        "match_type": "search",
                        "evidence_type": result.get("evidence_type"),
                        "raw": result["raw"],
                        "link": apple_song.get("url"),
                    })
                    return _finalize_audio_source_scan_result(
                        source_results=source_results,
                        provider_names=provider_names,
                        provider_errors=provider_errors,
                        query=query,
                    )
            source_results.append({
                "provider": "apple music",
                "status": "passed",
                "available": True,
                "reason": "No Apple Music search match detected.",
                "confidence": 0.7,
            })

    return _finalize_audio_source_scan_result(
        source_results=source_results,
        provider_names=provider_names,
        provider_errors=provider_errors,
        query=query,
    )


def format_moderation_failure_reason(release: dict, reason: Optional[str], result: Optional[dict] = None) -> Optional[str]:
    release_title = release.get("title") or "This release"
    release_artists = ", ".join(extract_artist_names(release))
    base_reason = reason or "Moderation check failed."
    release_context = f'"{release_title}"'
    if release_artists:
        release_context = f'{release_context} by {release_artists}'

    match_details = extract_moderation_match_details(result)
    if match_details:
        matched_title = match_details["title"]
        matched_artists = match_details["artist_text"]
        link = f' {match_details["link"]}' if match_details.get("link") else ""
        artist_text = f" by {matched_artists}" if matched_artists else ""
        timeline = f" at {match_details['match_timeline']}" if match_details.get("match_timeline") else ""
        return f'{release_context} failed moderation: matched "{matched_title}"{artist_text}{timeline}.{link}'.strip()

    return f"{release_context} failed moderation: {base_reason}"


def extract_acoustid_match_details(result: Optional[dict] = None) -> Optional[dict]:
    match_details = extract_moderation_match_details(result)
    if not match_details:
        return None
    return {
        "title": match_details["title"],
        "artists": match_details["artists"],
        "artist_text": match_details["artist_text"],
        "recording_id": match_details["recording_id"],
        "link": match_details["link"],
        "release_title": match_details["release_title"],
        "score": match_details["score"],
        "match_type": match_details.get("match_type"),
        "match_start_seconds": match_details.get("match_start_seconds"),
        "match_end_seconds": match_details.get("match_end_seconds"),
        "match_timeline": match_details.get("match_timeline"),
        "matched_audio_url": match_details.get("matched_audio_url"),
    }


def extract_moderation_match_details(result: Optional[dict] = None) -> Optional[dict]:
    if not result:
        return None

    raw = result.get("raw") or {}
    match = raw.get("match") or {}
    if not match:
        return None

    matched_audio_url = match.get("audio_url") or build_public_upload_url(match.get("audio_path"))

    matched_title = match.get("track_title") or match.get("title") or match.get("name") or "Unknown track"
    artist_text = match.get("artist_text") or match.get("artistName") or ""
    recording_id = match.get("release_id") or match.get("track_id") or match.get("id")
    provider = (raw.get("provider") or result.get("provider") or "").strip().lower() or None

    return {
        "title": matched_title,
        "artists": split_catalog_artists(artist_text),
        "artist_text": artist_text,
        "recording_id": recording_id,
        "link": matched_audio_url or match.get("link") or match.get("url"),
        "release_title": match.get("release_title") or match.get("album_name"),
        "score": float(match.get("score", 1) or 1),
        "provider": provider,
        "match_type": match.get("match_type"),
        "evidence_type": match.get("evidence_type") or result.get("evidence_type"),
        "evidence_label": match.get("evidence_label") or result.get("evidence_label"),
        "match_hashes": match.get("match_hashes"),
        "match_start_seconds": match.get("match_start_seconds"),
        "match_end_seconds": match.get("match_end_seconds"),
        "match_timeline": match.get("match_timeline"),
        "matched_audio_url": matched_audio_url,
    }


def get_moderation_match_summary(result: Optional[dict] = None) -> Optional[str]:
    if not result:
        return None

    match_details = extract_moderation_match_details(result)
    if match_details:
        provider = f"{match_details['provider'].title()} " if match_details.get("provider") else ""
        timeline = f" at {match_details['match_timeline']}" if match_details.get("match_timeline") else ""
        if match_details["artist_text"]:
            return f'{provider}"{match_details["title"]}" by {match_details["artist_text"]}{timeline}'
        return f'{provider}"{match_details["title"]}"{timeline}'

    raw = result.get("raw") or {}
    raw_status = raw.get("rawStatus") or {}
    rejection_reason = raw_status.get("rejectionReason") or raw_status.get("failureReason")
    if rejection_reason:
        return f"YouTube rejection reason: {rejection_reason}"

    if result.get("raw_error"):
        return None

    return None


def _get_primary_moderation_track(details: dict) -> Optional[dict]:
    track_results = details.get("tracks") or []
    if not track_results:
        return None
    return next(
        (
            track for track in track_results
            if (track.get("metadata_match") and track["metadata_match"].get("passed") is False)
            or extract_moderation_match_details(track.get("metadata_match"))
            or (track.get("acoustid") and track["acoustid"].get("passed") is False)
            or extract_moderation_match_details(track.get("acoustid"))
            or not (track.get("audio_qc") or {}).get("passed", True)
            or not (track.get("free_ai") or {}).get("passed", True)
            or track.get("similarity_warning")
        ),
        None,
    )


def build_release_moderation_insight(release: dict) -> Optional[dict]:
    details = release.get("moderation_details") or {}
    if is_video_distribution_release(release):
        video_qc_result = details.get("video_qc") or {}
        video_text_ai_result = details.get("video_text_ai") or {}
        free_ai_result = details.get("free_ai") or {}

        if free_ai_result and free_ai_result.get("passed") is False:
            return {
                "source": "free_ai",
                "status": "flagged",
                "reason": free_ai_result.get("reason"),
                "findings": free_ai_result.get("findings") or [],
                "warnings": free_ai_result.get("warnings") or [],
            }

        if video_text_ai_result and video_text_ai_result.get("available") is False:
            return {
                "source": "video_text_ai",
                "status": "unavailable",
                "reason": video_text_ai_result.get("reason"),
                "error": video_text_ai_result.get("error"),
                "error_code": video_text_ai_result.get("error_code"),
                "findings": video_text_ai_result.get("findings") or [],
                "warnings": video_text_ai_result.get("warnings") or [],
                "provider": video_text_ai_result.get("provider"),
                "model": video_text_ai_result.get("model"),
                "visible_text_samples": video_text_ai_result.get("visible_text_samples") or [],
                "support_action": video_text_ai_result.get("support_action"),
            }

        if video_text_ai_result and video_text_ai_result.get("passed") is False:
            return {
                "source": "video_text_ai",
                "status": "flagged",
                "reason": video_text_ai_result.get("reason"),
                "findings": video_text_ai_result.get("findings") or [],
                "warnings": video_text_ai_result.get("warnings") or [],
                "provider": video_text_ai_result.get("provider"),
                "model": video_text_ai_result.get("model"),
                "visible_text_samples": video_text_ai_result.get("visible_text_samples") or [],
                "support_action": video_text_ai_result.get("support_action"),
            }

        if video_text_ai_result and video_text_ai_result.get("passed") is True:
            return {
                "source": "video_text_ai",
                "status": "passed",
                "reason": video_text_ai_result.get("reason"),
                "findings": video_text_ai_result.get("findings") or [],
                "warnings": video_text_ai_result.get("warnings") or [],
                "provider": video_text_ai_result.get("provider"),
                "model": video_text_ai_result.get("model"),
                "visible_text_samples": video_text_ai_result.get("visible_text_samples") or [],
                "support_action": video_text_ai_result.get("support_action"),
            }

        if video_qc_result and video_qc_result.get("passed") is False:
            return {
                "source": "video_qc",
                "status": "flagged",
                "reason": video_qc_result.get("reason"),
                "findings": video_qc_result.get("findings") or [],
            }

        if video_qc_result and video_qc_result.get("passed") is True:
            return {
                "source": "video_qc",
                "status": "passed",
                "reason": video_qc_result.get("reason"),
                "findings": video_qc_result.get("findings") or [],
            }

        if video_text_ai_result:
            return {
                "source": "video_text_ai",
                "status": "passed" if video_text_ai_result.get("passed") else "flagged",
                "reason": video_text_ai_result.get("reason"),
                "findings": video_text_ai_result.get("findings") or [],
                "warnings": video_text_ai_result.get("warnings") or [],
                "provider": video_text_ai_result.get("provider"),
                "model": video_text_ai_result.get("model"),
                "visible_text_samples": video_text_ai_result.get("visible_text_samples") or [],
                "available": video_text_ai_result.get("available", True),
                "support_action": video_text_ai_result.get("support_action"),
            }

        if free_ai_result:
            return {
                "source": "free_ai",
                "status": "passed" if free_ai_result.get("passed") else "flagged",
                "reason": free_ai_result.get("reason"),
                "findings": free_ai_result.get("findings") or [],
                "warnings": free_ai_result.get("warnings") or [],
            }

        return None

    highlighted_track = _get_primary_moderation_track(details)
    metadata_result = (
        (highlighted_track or {}).get("metadata_match")
        or details.get("metadata_match")
        or {}
    )
    chromaprint_result = (
        (highlighted_track or {}).get("chromaprint")
        or (highlighted_track or {}).get("acoustid")
        or details.get("chromaprint")
        or details.get("acoustid")
        or {}
    )
    metadata_match_details = extract_moderation_match_details(metadata_result)
    chromaprint_match_details = extract_moderation_match_details(chromaprint_result)

    if metadata_match_details:
        return {
            "source": "metadata_match",
            "status": "matched",
            "title": metadata_match_details["title"],
            "artists": metadata_match_details["artists"],
            "artist_text": metadata_match_details["artist_text"],
            "score": metadata_match_details["score"],
            "release_title": metadata_match_details.get("release_title"),
            "recording_id": metadata_match_details.get("recording_id"),
            "link": metadata_match_details.get("link"),
            "provider": metadata_match_details.get("provider"),
            "match_type": metadata_match_details.get("match_type"),
            "claimant": None,
            "claimant_note": "Spotify and Apple Music metadata are catalog signals, not a legal rights claimant.",
            "track_number": (highlighted_track or {}).get("track_number"),
            "track_title": (highlighted_track or {}).get("title"),
        }

    if chromaprint_result.get("auth_error") or chromaprint_result.get("available") is False:
        return {
            "source": "chromaprint",
            "status": "unavailable",
            "reason": chromaprint_result.get("reason") or "Chromaprint catalog access is unavailable.",
            "track_number": (highlighted_track or {}).get("track_number"),
            "track_title": (highlighted_track or {}).get("title"),
            "support_action": "Install fpcalc and make sure the approved Chromaprint catalog is reachable.",
        }

    if chromaprint_match_details:
        return {
            "source": "chromaprint",
            "status": "matched",
            "title": chromaprint_match_details["title"],
            "artists": chromaprint_match_details["artists"],
            "artist_text": chromaprint_match_details["artist_text"],
            "score": chromaprint_match_details["score"],
            "release_title": chromaprint_match_details.get("release_title"),
            "recording_id": chromaprint_match_details.get("recording_id"),
            "link": chromaprint_match_details.get("link"),
            "claimant": None,
            "claimant_note": "Chromaprint stores approved-release metadata, not a legal rights claimant.",
            "track_number": (highlighted_track or {}).get("track_number"),
            "track_title": (highlighted_track or {}).get("title"),
            "match_type": chromaprint_match_details.get("match_type"),
            "match_start_seconds": chromaprint_match_details.get("match_start_seconds"),
            "match_end_seconds": chromaprint_match_details.get("match_end_seconds"),
            "match_timeline": chromaprint_match_details.get("match_timeline"),
            "matched_audio_url": chromaprint_match_details.get("matched_audio_url"),
        }

    if metadata_result.get("available") is False:
        return {
            "source": "metadata_match",
            "status": "unavailable",
            "reason": metadata_result.get("reason") or "Platform metadata lookups are unavailable.",
            "track_number": (highlighted_track or {}).get("track_number"),
            "track_title": (highlighted_track or {}).get("title"),
            "support_action": metadata_result.get("support_action") or "Set Spotify and Apple Music metadata credentials to enable catalog matching.",
            "warnings": metadata_result.get("warnings") or [],
        }

    audio_qc_result = (highlighted_track or {}).get("audio_qc") or details.get("audio_qc") or {}
    if audio_qc_result and audio_qc_result.get("passed") is False:
        return {
            "source": "audio_qc",
            "status": "flagged",
            "reason": audio_qc_result.get("reason"),
            "findings": audio_qc_result.get("findings") or [],
            "warnings": audio_qc_result.get("warnings") or [],
            "track_number": (highlighted_track or {}).get("track_number"),
            "track_title": (highlighted_track or {}).get("title"),
        }

    free_ai_result = (highlighted_track or {}).get("free_ai") or details.get("free_ai") or {}
    if free_ai_result and free_ai_result.get("passed") is False:
        return {
            "source": "free_ai",
            "status": "flagged",
            "reason": free_ai_result.get("reason"),
            "findings": free_ai_result.get("findings") or [],
            "warnings": free_ai_result.get("warnings") or [],
            "track_number": (highlighted_track or {}).get("track_number"),
            "track_title": (highlighted_track or {}).get("title"),
        }

    cross_track_findings = details.get("cross_track_findings") or []
    if cross_track_findings:
        return {
            "source": "similarity",
            "status": "flagged",
            "reason": cross_track_findings[0],
            "findings": cross_track_findings,
        }

    scan_decision = details.get("scan_decision") or {}
    if scan_decision:
        return {
            "source": "pipeline",
            "status": scan_decision.get("scan_status") or "needs_review",
            "reason": scan_decision.get("reason"),
            "confidence": scan_decision.get("confidence"),
            "sources_checked": scan_decision.get("sources_checked") or [],
            "risk_signals": scan_decision.get("risk_signals") or [],
            "evidence": scan_decision.get("evidence") or [],
            "evidence_label": "Theft / reuse evidence trail",
        }

    raw_error = chromaprint_result.get("raw_error")
    if raw_error:
        return {
            "source": "chromaprint",
            "status": "probe_failed",
            "error": raw_error,
        }

    pipeline_error = details.get("error")
    if pipeline_error:
        return {
            "source": "pipeline",
            "status": "pipeline_failed",
            "error": pipeline_error,
        }

    return None


def should_hold_for_internal_manual_review(reason: Optional[str], details: Optional[dict] = None) -> bool:
    normalized_reason = (reason or "").strip().lower()
    if "uploaded video could not be retrieved for inspection after multiple retries" in normalized_reason:
        return True

    video_raw_error = ((details or {}).get("video_qc") or {}).get("raw_error")
    normalized_video_raw_error = (video_raw_error or "").strip().lower()
    if "could not be retrieved for inspection after multiple retries" in normalized_video_raw_error:
        return True

    return False


def is_video_distribution_release(release: Optional[dict]) -> bool:
    return (release or {}).get("distribution_mode", "music").strip().lower() == "video"


def get_release_audio_targets(release: dict) -> List[dict]:
    tracks = release.get("tracks") or []
    targets = []
    for index, track in enumerate(tracks, start=1):
        audio_path = track.get("audio_path")
        if not audio_path:
            continue
        targets.append({
            "track_number": index,
            "title": track.get("title") or f"Track {index}",
            "audio_path": audio_path,
            "isrc": track.get("isrc"),
            "primary_artists": track.get("primary_artists") or [],
            "featured_artists_full": track.get("featured_artists_full") or [],
            "featured_artists": track.get("featured_artists") or [],
        })

    if targets:
        return targets

    if release.get("audio_path"):
        return [{
            "track_number": 1,
            "title": release.get("title") or "Track 1",
            "audio_path": release.get("audio_path"),
            "isrc": release.get("isrc"),
            "primary_artists": release.get("primary_artists") or [],
            "featured_artists_full": release.get("featured_artists_full") or [],
            "featured_artists": release.get("featured_artists") or [],
        }]

    return []


async def run_video_qc_check(video_path: str) -> dict:
    ffprobe_path = resolve_media_binary("ffprobe", FFPROBE_BINARY_PATH)
    if not ffprobe_path:
        return {"passed": False, "reason": "ffprobe is not installed.", "checker": "video_qc"}

    result = await run_ffprobe_json(video_path)
    if not result.get("passed"):
        return {
            "passed": False,
            "reason": result.get("reason") or "ffprobe could not inspect the video file.",
            "raw_error": result.get("raw_error"),
            "checker": "video_qc",
        }

    payload = result.get("payload") or {}
    streams = payload.get("streams") or []
    video_stream = next((stream for stream in streams if stream.get("codec_type") == "video"), None)
    audio_stream = next((stream for stream in streams if stream.get("codec_type") == "audio"), None)
    findings = []

    if not video_stream:
        findings.append("No video stream was detected.")
    if not audio_stream:
        findings.append("No audio stream was detected.")

    if findings:
        return {
            "passed": False,
            "reason": findings[0],
            "findings": findings,
            "checker": "video_qc",
        }

    duration = payload.get("format", {}).get("duration")
    return {
        "passed": True,
        "reason": f"Video file is readable and contains audio/video streams{f' ({duration}s)' if duration else ''}.",
        "findings": [],
        "checker": "video_qc",
        "streams": {
            "video": {
                "codec_name": video_stream.get("codec_name"),
                "width": video_stream.get("width"),
                "height": video_stream.get("height"),
            },
            "audio": {
                "codec_name": audio_stream.get("codec_name"),
                "sample_rate": audio_stream.get("sample_rate"),
                "channels": audio_stream.get("channels"),
            },
        },
        "duration": duration,
    }


async def ensure_video_preview_file(release: dict) -> Optional[Path]:
    video_path = release.get("video_path")
    if not video_path:
        return None

    source_path = Path(video_path)
    if not source_path.exists() or not source_path.is_file():
        return None

    release_id = (release.get("id") or "").strip()
    if not release_id:
        return None

    preview_path = get_video_preview_file_path(release_id)
    if preview_path.exists() and preview_path.stat().st_size > 0:
        return preview_path

    ffmpeg_path = resolve_media_binary("ffmpeg", FFMPEG_BINARY_PATH)
    if not ffmpeg_path:
        return None

    preview_path.parent.mkdir(parents=True, exist_ok=True)
    temp_path = preview_path.with_name(f"{preview_path.name}.part")
    remove_file_if_exists(temp_path)

    result = await run_media_command(
        ffmpeg_path,
        "-y",
        "-i", str(source_path),
        "-map", "0:v:0",
        "-map", "0:a?",
        "-vf", "scale='min(1280,iw)':-2,format=yuv420p",
        "-c:v", "libx264",
        "-profile:v", "baseline",
        "-level", "3.0",
        "-preset", "veryfast",
        "-crf", "26",
        "-c:a", "aac",
        "-ar", "44100",
        "-ac", "2",
        "-b:a", "128k",
        "-movflags", "+faststart",
        str(temp_path),
    )
    if result["returncode"] != 0:
        fallback_result = await run_media_command(
            ffmpeg_path,
            "-y",
            "-i", str(source_path),
            "-map", "0:v:0",
            "-map", "0:a?",
            "-vf", "scale='min(960,iw)':-2,format=yuv420p",
            "-c:v", "mpeg4",
            "-q:v", "5",
            "-c:a", "aac",
            "-ar", "44100",
            "-ac", "2",
            "-b:a", "128k",
            "-movflags", "+faststart",
            str(temp_path),
        )
        if fallback_result["returncode"] != 0:
            remove_file_if_exists(temp_path)
            logger.warning("Video preview transcode failed for release %s: %s", release.get("id"), result["stderr"])
            logger.warning("Video preview fallback transcode failed for release %s: %s", release.get("id"), fallback_result["stderr"])
            return None

    os.replace(temp_path, preview_path)
    return preview_path


def _encode_image_data_url(path: Path) -> str:
    image_bytes = path.read_bytes()
    encoded = base64.b64encode(image_bytes).decode("ascii")
    return f"data:image/jpeg;base64,{encoded}"


def _encode_image_base64(path: Path) -> str:
    return base64.b64encode(path.read_bytes()).decode("ascii")


VIDEO_SCAN_OLLAMA_VISION_HINTS = (
    "vision",
    "llava",
    "bakllava",
    "moondream",
    "minicpm-v",
    "qwen-vl",
    "qwen2-vl",
    "qwen2.5-vl",
    "llama3.2-vision",
    "granite3.2-vision",
)


def build_video_text_ai_unavailable_result(
    reason: str,
    *,
    provider: Optional[str],
    model: Optional[str],
    frames_reviewed: int,
    frame_timestamps: List[float],
    error: Optional[str] = None,
    error_code: Optional[str] = None,
    warnings: Optional[List[str]] = None,
    support_action: Optional[str] = None,
) -> dict:
    return {
        "passed": None,
        "status": "unavailable",
        "reason": reason,
        "checker": "video_text_ai",
        "provider": provider,
        "model": model,
        "error": error,
        "error_code": error_code,
        "warnings": warnings or [],
        "support_action": support_action,
        "frames_reviewed": frames_reviewed,
        "frame_timestamps": frame_timestamps,
        "available": False,
    }


def ollama_model_name_looks_vision_capable(model: str) -> bool:
    normalized = (model or "").strip().lower()
    return any(hint in normalized for hint in VIDEO_SCAN_OLLAMA_VISION_HINTS)


def classify_ollama_error_message(message: Optional[str], model: Optional[str] = None) -> tuple[str, str, Optional[str]]:
    raw_message = (message or "").strip()
    normalized = raw_message.lower()
    quoted_model = f'"{model}"' if model else "the configured Ollama model"

    if any(marker in normalized for marker in ("not found", "pull", "manifest", "no such file")):
        return (
            f"Ollama model {quoted_model} was not found.",
            "ollama_model_not_found",
            "Use a vision-capable Ollama model such as llava or llama3.2-vision, then update VIDEO_MODERATION_AI_MODEL.",
        )
    if any(marker in normalized for marker in ("vision", "image", "multimodal", "does not support", "unsupported image")):
        return (
            f"Ollama model {quoted_model} is not vision-capable for video frame scanning.",
            "ollama_model_not_vision",
            "Switch VIDEO_MODERATION_AI_MODEL to a vision-capable Ollama model such as llava or llama3.2-vision.",
        )
    if any(marker in normalized for marker in ("connection refused", "failed to establish a new connection", "max retries exceeded", "name or service not known")):
        return (
            "Ollama is not reachable right now.",
            "ollama_unreachable",
            "Confirm the Ollama service is running and OLLAMA_HOST points to the correct server.",
        )
    if "json" in normalized and any(marker in normalized for marker in ("invalid", "decode", "parse")):
        return (
            "The AI provider returned invalid JSON for the video frame scan.",
            "invalid_json_response",
            "Use a model that can follow JSON-only vision prompts reliably, or switch providers.",
        )
    return (
        raw_message or "Video visual AI scan is unavailable because the provider returned an unexpected error.",
        "provider_error",
        None,
    )


async def inspect_ollama_model_for_video_scan(ollama_host: str, model: str) -> dict:
    try:
        response = await asyncio.to_thread(
            requests.post,
            f"{ollama_host}/api/show",
            json={"name": model},
            timeout=30,
        )
    except requests.exceptions.RequestException as exc:
        reason, error_code, support_action = classify_ollama_error_message(str(exc), model)
        return {
            "ok": False,
            "reason": reason,
            "error_code": error_code,
            "support_action": support_action,
            "error": str(exc)[:220],
            "warnings": [],
        }

    response_text = response.text or ""
    try:
        body = response.json() if response_text else {}
    except ValueError:
        return {
            "ok": False,
            "reason": "Ollama returned invalid JSON while checking the configured model.",
            "error_code": "invalid_json_response",
            "support_action": "Confirm the Ollama endpoint is healthy and returns valid JSON for /api/show.",
            "error": response_text[:220] or None,
            "warnings": [],
        }

    body_error = str((body or {}).get("error") or "").strip()
    if response.status_code >= 400 or body_error:
        reason, error_code, support_action = classify_ollama_error_message(body_error or response_text, model)
        return {
            "ok": False,
            "reason": reason,
            "error_code": error_code,
            "support_action": support_action,
            "error": (body_error or response_text)[:220] or None,
            "warnings": [],
        }

    metadata_blob = json.dumps(body, ensure_ascii=False).lower()
    vision_capable = ollama_model_name_looks_vision_capable(model) or any(
        marker in metadata_blob
        for marker in ("vision", "image", "multimodal", "projector", "clip", "llava", "moondream", "minicpm-v")
    )
    if not vision_capable:
        return {
            "ok": False,
            "reason": f'Ollama model "{model}" is not vision-capable for video frame scanning.',
            "error_code": "ollama_model_not_vision",
            "support_action": "Use a vision-capable Ollama model such as llava or llama3.2-vision for VIDEO_MODERATION_AI_MODEL.",
            "error": None,
            "warnings": [],
        }

    warnings = []
    if not any(marker in metadata_blob for marker in ("vision", "image", "multimodal", "projector", "clip")):
        warnings.append(
            f'Ollama model "{model}" may be vision-capable, but its metadata did not clearly advertise image support.'
        )

    return {
        "ok": True,
        "warnings": warnings,
    }


async def run_video_text_ai_scan(video_path: str) -> dict:
    ffmpeg_path = resolve_media_binary("ffmpeg", FFMPEG_BINARY_PATH)
    if not ffmpeg_path:
        return build_video_text_ai_unavailable_result(
            "ffmpeg is not installed.",
            provider="unavailable",
            model=None,
            frames_reviewed=0,
            frame_timestamps=[],
            error_code="ffmpeg_missing",
        )

    probe_result = await run_ffprobe_json(video_path)
    if not probe_result.get("passed"):
        return build_video_text_ai_unavailable_result(
            probe_result.get("reason") or "ffprobe could not inspect the video file.",
            provider="unavailable",
            model=None,
            frames_reviewed=0,
            frame_timestamps=[],
            error=probe_result.get("raw_error"),
            error_code="ffprobe_unavailable",
        )

    payload = probe_result.get("payload") or {}
    try:
        duration = float(payload.get("format", {}).get("duration") or 0) or 0.0
    except (TypeError, ValueError):
        duration = 0.0

    sample_points = []
    if duration > 0:
        sample_points = [max(1.0, duration * 0.15), max(1.0, duration * 0.5), max(1.0, duration * 0.85)]
    else:
        sample_points = [1.0, 5.0, 10.0]

    sample_points = sorted({
        round(min(max(point, 0.5), max(duration - 0.5, 0.5)), 2)
        for point in sample_points
    })

    with tempfile.TemporaryDirectory(prefix="trb-video-scan-") as temp_dir:
        temp_dir_path = Path(temp_dir)
        frame_paths: List[Path] = []
        for index, timestamp in enumerate(sample_points, start=1):
            frame_path = temp_dir_path / f"frame_{index:02d}.jpg"
            result = await run_media_command(
                ffmpeg_path,
                "-y",
                "-ss", str(timestamp),
                "-i", video_path,
                "-frames:v", "1",
                "-q:v", "2",
                str(frame_path),
            )
            if result["returncode"] == 0 and frame_path.exists() and frame_path.stat().st_size > 0:
                frame_paths.append(frame_path)

        if not frame_paths:
            return build_video_text_ai_unavailable_result(
                "Could not extract video frames for AI inspection.",
                provider="unavailable",
                model=None,
                frames_reviewed=0,
                frame_timestamps=sample_points,
                error_code="frame_extraction_failed",
            )

        model = get_video_scan_model()
        provider = get_video_scan_provider()
        enabled = os.environ.get("VIDEO_MODERATION_AI_ENABLED", os.environ.get("ADMIN_QUEUE_AI_ENABLED", "true")).lower() not in {"0", "false", "no"}

        if not enabled:
            return build_video_text_ai_unavailable_result(
                "Video visual AI scan is disabled.",
                provider="disabled",
                model=None,
                frames_reviewed=len(frame_paths),
                frame_timestamps=sample_points,
                error_code="scan_disabled",
            )

        if not model:
            return build_video_text_ai_unavailable_result(
                "Set VIDEO_MODERATION_AI_MODEL to enable video frame scanning.",
                provider="fallback",
                model=None,
                frames_reviewed=len(frame_paths),
                frame_timestamps=sample_points,
                error_code="model_not_configured",
                support_action="Configure VIDEO_MODERATION_AI_MODEL with a vision-capable model before relying on this scan.",
            )

        try:
            system_prompt = (
                "You review sampled frames from a music video for readable on-screen text and visual overlays.\n"
                "Rules:\n"
                "- Look for subtitles, captions, watermarks, logo bugs, title cards, screenshots, social media handles, URLs, phone numbers, and other embedded text.\n"
                "- Do not treat ordinary scene text as an automatic failure.\n"
                "- Flag only if the text/watermarks/logos/overlays are prominent, suggest reused source footage, or create a moderation concern.\n"
                "- Return JSON only with keys: passed, reason, findings, warnings, visible_text_samples, provider, model, frames_reviewed.\n"
                "- findings should be a short array of notable observations.\n"
                "- visible_text_samples should include short snippets of readable text if present.\n"
                "- If no readable text is visible, say so in the reason and leave visible_text_samples empty.\n"
            )
            prompt_payload = json.dumps(
                {
                    "video_path": video_path,
                    "frame_count": len(frame_paths),
                    "frame_timestamps": sample_points,
                    "task": "Inspect these frames for visible text, subtitles, watermarks, logos, and other on-screen overlays.",
                },
                ensure_ascii=False,
            )

            provider_warnings: List[str] = []
            support_action = None

            if provider == "ollama":
                ollama_host = (os.environ.get("OLLAMA_HOST") or os.environ.get("OLLAMA_API_BASE") or "http://localhost:11434").strip().rstrip("/")
                model_check = await inspect_ollama_model_for_video_scan(ollama_host, model)
                if not model_check.get("ok"):
                    return build_video_text_ai_unavailable_result(
                        model_check.get("reason") or "Video visual AI scan is unavailable because the Ollama model could not be used.",
                        provider=provider,
                        model=model,
                        frames_reviewed=len(frame_paths),
                        frame_timestamps=sample_points,
                        error=model_check.get("error"),
                        error_code=model_check.get("error_code"),
                        warnings=model_check.get("warnings") or [],
                        support_action=model_check.get("support_action"),
                    )
                provider_warnings = model_check.get("warnings") or []
                support_action = "Use a vision-capable Ollama model such as llava or llama3.2-vision for this scan."
                chat_payload = {
                    "model": model,
                    "stream": False,
                    "format": "json",
                    "options": {"temperature": 0.1},
                    "messages": [
                        {"role": "system", "content": system_prompt},
                        {
                            "role": "user",
                            "content": prompt_payload,
                            "images": [_encode_image_base64(frame_path) for frame_path in frame_paths],
                        },
                    ],
                }
                response = await asyncio.to_thread(
                    requests.post,
                    f"{ollama_host}/api/chat",
                    json=chat_payload,
                    timeout=180,
                )
                response_text = response.text or ""
                try:
                    body = response.json() if response_text else {}
                except ValueError:
                    return build_video_text_ai_unavailable_result(
                        "Ollama returned invalid JSON while processing the video frame scan.",
                        provider=provider,
                        model=model,
                        frames_reviewed=len(frame_paths),
                        frame_timestamps=sample_points,
                        error=response_text[:220] or None,
                        error_code="invalid_json_response",
                        warnings=provider_warnings,
                        support_action=support_action,
                    )
                body_error = str((body or {}).get("error") or "").strip()
                if response.status_code >= 400 or body_error:
                    reason, error_code, inferred_support_action = classify_ollama_error_message(body_error or response_text, model)
                    return build_video_text_ai_unavailable_result(
                        reason,
                        provider=provider,
                        model=model,
                        frames_reviewed=len(frame_paths),
                        frame_timestamps=sample_points,
                        error=(body_error or response_text)[:220] or None,
                        error_code=error_code,
                        warnings=provider_warnings,
                        support_action=inferred_support_action or support_action,
                    )
                text = ((body or {}).get("message") or {}).get("content") or ""
            else:
                api_key = (os.environ.get("OPENAI_API_KEY") or "").strip()
                if not api_key:
                    return build_video_text_ai_unavailable_result(
                        "Set OPENAI_API_KEY for OpenAI video scanning or switch VIDEO_MODERATION_AI_PROVIDER to ollama.",
                        provider="fallback",
                        model=None,
                        frames_reviewed=len(frame_paths),
                        frame_timestamps=sample_points,
                        error_code="openai_not_configured",
                    )

                from openai import OpenAI  # type: ignore

                client = OpenAI(api_key=api_key)
                user_parts = [
                    {
                        "type": "text",
                        "text": prompt_payload,
                    }
                ]
                for frame_path in frame_paths:
                    user_parts.append(
                        {
                            "type": "image_url",
                            "image_url": {
                                "url": _encode_image_data_url(frame_path),
                                "detail": "high",
                            },
                        }
                    )

                completion = client.chat.completions.create(
                    model=model,
                    messages=[
                        {"role": "system", "content": system_prompt},
                        {"role": "user", "content": user_parts},
                    ],
                    temperature=0.1,
                    max_tokens=450,
                )
                text = (completion.choices[0].message.content or "").strip()
            parsed = parse_json_object(text)
            if not parsed:
                reason = "The AI provider returned an invalid JSON response for the video frame scan."
                error_code = "invalid_json_response"
                if provider == "ollama":
                    reason, error_code, support_action = classify_ollama_error_message(text, model)
                return build_video_text_ai_unavailable_result(
                    reason,
                    provider=provider,
                    model=model,
                    frames_reviewed=len(frame_paths),
                    frame_timestamps=sample_points,
                    error=(text or "")[:220] or None,
                    error_code=error_code,
                    warnings=provider_warnings,
                    support_action=support_action,
                )

            findings = parsed.get("findings") or []
            warnings = parsed.get("warnings") or []
            visible_text_samples = parsed.get("visible_text_samples") or []
            passed = bool(parsed.get("passed", True))
            reason = (parsed.get("reason") or "").strip() or (
                "No readable on-screen text was detected in the sampled frames."
                if passed
                else "Readable on-screen text was detected."
            )

            return {
                "passed": passed,
                "reason": reason,
                "findings": findings if isinstance(findings, list) else [str(findings)],
                "visible_text_samples": visible_text_samples if isinstance(visible_text_samples, list) else [str(visible_text_samples)],
                "checker": "video_text_ai",
                "provider": provider,
                "model": model,
                "status": "passed" if passed else "flagged",
                "frames_reviewed": len(frame_paths),
                "frame_timestamps": sample_points,
                "warnings": (warnings if isinstance(warnings, list) else [str(warnings)]) + provider_warnings,
                "support_action": support_action,
            }
        except requests.exceptions.RequestException as exc:
            logger.exception("Video text AI scan failed for %s", video_path)
            reason = "Ollama is not reachable right now." if provider == "ollama" else "Video visual AI provider is not reachable right now."
            support_action = "Confirm the Ollama service is running and OLLAMA_HOST points to the correct server." if provider == "ollama" else None
            return build_video_text_ai_unavailable_result(
                reason,
                provider=provider,
                model=model or None,
                frames_reviewed=len(frame_paths),
                frame_timestamps=sample_points,
                error=str(exc)[:220],
                error_code="provider_unreachable",
                support_action=support_action,
            )
        except Exception as exc:
            logger.exception("Video text AI scan failed for %s", video_path)
            return build_video_text_ai_unavailable_result(
                "Video visual AI scan is unavailable because the provider returned an unexpected error.",
                provider=provider or "fallback_error",
                model=model or None,
                frames_reviewed=len(frame_paths),
                frame_timestamps=sample_points,
                error=str(exc)[:220],
                error_code="provider_error",
            )


def format_track_context(track_target: dict) -> str:
    track_number = track_target.get("track_number")
    title = track_target.get("title") or f"Track {track_number}"
    return f'Track {track_number}: "{title}"'


def contains_moderation_emoji(value: str) -> bool:
    return bool(re.search(r"[\U0001F300-\U0001FAFF]", value or ""))


def is_invalid_all_caps(value: str) -> bool:
    letters = "".join(re.findall(r"[A-Za-z]", value or ""))
    if len(letters) < 5:
        return False
    return letters == letters.upper() and letters != letters.lower()


def run_free_ai_metadata_check(release: dict, track_target: dict) -> dict:
    flagged_reasons = []
    warnings = []
    forbidden_phrases = ["exclusive", "free download", "type beat", "prod by", "produced by"]

    fields_to_check = [
        ("release title", release.get("title") or ""),
        ("track title", track_target.get("title") or ""),
    ]
    artist_names = [name or "" for name in extract_artist_names(release)]

    for label, raw_value in fields_to_check:
        value = (raw_value or "").strip()
        if not value:
            continue
        normalized = value.lower()

        if contains_moderation_emoji(value):
            flagged_reasons.append(f'{label.title()} contains emoji characters')
        if is_invalid_all_caps(value):
            flagged_reasons.append(f'{label.title()} appears to be in all caps')
        for phrase in forbidden_phrases:
            if phrase in normalized:
                flagged_reasons.append(f'{label.title()} contains "{phrase}"')

    for raw_value in artist_names:
        value = (raw_value or "").strip()
        if not value:
            continue
        normalized = value.lower()

        if contains_moderation_emoji(value):
            flagged_reasons.append('Artist Name contains emoji characters')
        for phrase in forbidden_phrases:
            if phrase in normalized:
                flagged_reasons.append(f'Artist Name contains "{phrase}"')

    if "remix" in ((track_target.get("title") or "").lower()) and not (release.get("remixers") or []):
        warnings.append('Track title includes "remix" but no remixer is listed')

    unique_reasons = list(dict.fromkeys(flagged_reasons))
    unique_warnings = list(dict.fromkeys(warnings))
    reason = unique_reasons[0] if unique_reasons else None

    return {
        "passed": len(unique_reasons) == 0,
        "reason": reason,
        "warnings": unique_warnings,
        "findings": unique_reasons,
        "checker": "free_metadata_ai",
    }


def resolve_media_binary(binary_name: str, env_path: str = "") -> Optional[str]:
    if env_path:
        return env_path
    discovered = shutil.which(binary_name)
    if discovered:
        return discovered

    common_paths = [
        f"/usr/bin/{binary_name}",
        f"/usr/local/bin/{binary_name}",
        str(Path(__file__).resolve().parent.parent / "tools" / "bin" / binary_name),
    ]
    for candidate in common_paths:
        if Path(candidate).exists():
            return candidate
    return None


async def run_media_command(*args: str) -> dict:
    process = await asyncio.create_subprocess_exec(
        *args,
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.PIPE,
    )
    stdout, stderr = await process.communicate()
    return {
        "returncode": process.returncode,
        "stdout": stdout.decode(errors="ignore"),
        "stderr": stderr.decode(errors="ignore"),
    }


async def run_ffprobe_json(audio_path: str) -> dict:
    ffprobe_path = resolve_media_binary("ffprobe", FFPROBE_BINARY_PATH)
    if not ffprobe_path:
        return {"passed": False, "reason": "ffprobe is not installed."}

    result = await run_media_command(
        ffprobe_path,
        "-v", "error",
        "-print_format", "json",
        "-show_format",
        "-show_streams",
        audio_path,
    )
    if result["returncode"] != 0:
        return {"passed": False, "reason": "ffprobe could not inspect the audio file.", "raw_error": result["stderr"]}

    try:
        return {"passed": True, "payload": json.loads(result["stdout"] or "{}")}
    except json.JSONDecodeError:
        return {"passed": False, "reason": "ffprobe returned invalid JSON.", "raw_error": result["stdout"]}


def parse_decibel_value(stderr: str, label: str) -> Optional[float]:
    match = re.search(rf"{re.escape(label)}:\s*(-?\d+(?:\.\d+)?)\s*dB", stderr)
    return float(match.group(1)) if match else None


def parse_silence_segments(stderr: str) -> List[dict]:
    starts = [float(value) for value in re.findall(r"silence_start:\s*([0-9.]+)", stderr)]
    ends = [
        (float(end), float(duration))
        for end, duration in re.findall(r"silence_end:\s*([0-9.]+)\s*\|\s*silence_duration:\s*([0-9.]+)", stderr)
    ]
    segments = []
    for index, start in enumerate(starts):
        if index >= len(ends):
            continue
        end, duration = ends[index]
        segments.append({"start": start, "end": end, "duration": duration})
    return segments


def parse_astats_rms(stderr: str) -> dict:
    channel_values = {}
    current_channel = None

    for raw_line in stderr.splitlines():
        line = raw_line.strip()
        channel_match = re.search(r"Channel:\s*(\d+)", line)
        if channel_match:
            current_channel = int(channel_match.group(1))
            continue
        rms_match = re.search(r"RMS level dB:\s*(-?\d+(?:\.\d+)?)", line)
        if rms_match and current_channel is not None and current_channel not in channel_values:
            channel_values[current_channel] = float(rms_match.group(1))

    overall_match = re.search(r"Overall[\s\S]*?RMS level dB:\s*(-?\d+(?:\.\d+)?)", stderr)
    peak_match = re.search(r"Overall[\s\S]*?Peak level dB:\s*(-?\d+(?:\.\d+)?)", stderr)
    return {
        "channels": channel_values,
        "overall_rms_db": float(overall_match.group(1)) if overall_match else None,
        "overall_peak_db": float(peak_match.group(1)) if peak_match else None,
    }


def parse_astats_peak_count(stderr: str) -> Optional[int]:
    match = re.search(r"Peak count:\s*(\d+)", stderr)
    return int(match.group(1)) if match else None


LONG_INTRO_SILENCE_THRESHOLD_SECONDS = 2.0
LONG_OUTRO_SILENCE_THRESHOLD_SECONDS = 5.0


def compute_audio_file_sha1(audio_path: str) -> str:
    hasher = hashlib.sha1()
    with open(audio_path, "rb") as handle:
        while True:
            chunk = handle.read(1024 * 1024)
            if not chunk:
                break
            hasher.update(chunk)
    return hasher.hexdigest()


def extract_best_acoustid_candidate(result: Optional[dict]) -> Optional[dict]:
    raw = (result or {}).get("raw") or {}
    match = raw.get("match") or {}
    if not match:
        return None
    return {
        "score": float(match.get("score", 1) or 1),
        "recording_id": match.get("release_id") or match.get("track_id") or match.get("id"),
        "title": match.get("title") or "Unknown track",
        "artist_text": match.get("artist_text") or "",
        "release_title": match.get("release_title"),
    }


def _normalize_chromaprint_hashes(value: Optional[object]) -> list[int]:
    if isinstance(value, (list, tuple)):
        hashes = []
        for item in value:
            try:
                hashes.append(int(item))
            except (TypeError, ValueError):
                continue
        return hashes

    if isinstance(value, str):
        text = value.strip()
        if not text:
            return []
        parts = [part.strip() for part in text.split(",") if part.strip()]
        if len(parts) <= 1 and not text.isdigit():
            return []
        hashes = []
        for part in parts:
            try:
                hashes.append(int(part))
            except (TypeError, ValueError):
                continue
        return hashes

    return []


def _format_seconds_timestamp(seconds: Optional[float]) -> Optional[str]:
    if seconds is None:
        return None

    total_seconds = max(0, int(round(seconds)))
    hours, remainder = divmod(total_seconds, 3600)
    minutes, remaining_seconds = divmod(remainder, 60)
    if hours:
        return f"{hours}:{minutes:02d}:{remaining_seconds:02d}"
    return f"{minutes}:{remaining_seconds:02d}"


def _chromaprint_hash_distance(left: int, right: int) -> int:
    value = (int(left) ^ int(right)) & 0xFFFFFFFF
    bit_count = getattr(value, "bit_count", None)
    if callable(bit_count):
        return bit_count()
    return bin(value).count("1")


def _longest_consecutive_run(sorted_indexes: list[int]) -> tuple[int, Optional[int], Optional[int]]:
    if not sorted_indexes:
        return 0, None, None

    best_length = 1
    best_start = sorted_indexes[0]
    best_end = sorted_indexes[0] + 1
    current_start = sorted_indexes[0]
    current_previous = sorted_indexes[0]

    for index in sorted_indexes[1:]:
        if index == current_previous + 1:
            current_previous = index
            continue

        current_length = current_previous - current_start + 1
        if current_length > best_length:
            best_length = current_length
            best_start = current_start
            best_end = current_previous + 1
        current_start = index
        current_previous = index

    current_length = current_previous - current_start + 1
    if current_length > best_length:
        best_length = current_length
        best_start = current_start
        best_end = current_previous + 1

    return best_length, best_start, best_end


def _find_best_chromaprint_alignment(query_hashes: list[int], candidate_hashes: list[int]) -> Optional[dict]:
    if not query_hashes or not candidate_hashes:
        return None

    minimum_match_hashes = 2 if len(query_hashes) <= 4 else max(3, (len(query_hashes) + 3) // 4)
    maximum_distance = 2 if len(query_hashes) <= 4 else 4
    best_alignment = None

    for offset in range(-(len(candidate_hashes) - 1), len(query_hashes)):
        supported_query_indexes = []
        total_distance = 0

        for query_index, query_hash in enumerate(query_hashes):
            candidate_index = query_index - offset
            if candidate_index < 0 or candidate_index >= len(candidate_hashes):
                continue

            distance = _chromaprint_hash_distance(query_hash, candidate_hashes[candidate_index])
            if distance > maximum_distance:
                continue

            supported_query_indexes.append(query_index)
            total_distance += distance

        support_count = len(supported_query_indexes)
        if support_count < minimum_match_hashes:
            continue

        run_length, run_start_query_index, run_end_query_index = _longest_consecutive_run(sorted(set(supported_query_indexes)))
        if run_length < minimum_match_hashes:
            run_length = support_count
            run_start_query_index = min(supported_query_indexes)
            run_end_query_index = max(supported_query_indexes) + 1

        if run_start_query_index is None or run_end_query_index is None:
            continue

        candidate_start_index = run_start_query_index - offset
        candidate_end_index = run_end_query_index - offset
        average_distance = total_distance / max(1, support_count)

        alignment = {
            "match_hashes": run_length,
            "support_hashes": support_count,
            "query_start_index": run_start_query_index,
            "candidate_start_index": candidate_start_index,
            "query_end_index": run_end_query_index,
            "candidate_end_index": candidate_end_index,
            "score": min(1.0, (support_count / max(1, len(query_hashes))) * max(0.5, 1.0 - (average_distance * 0.1))),
            "average_distance": average_distance,
            "match_type": "partial",
        }
        if best_alignment is None or (
            alignment["match_hashes"] > best_alignment["match_hashes"]
            or (
                alignment["match_hashes"] == best_alignment["match_hashes"]
                and alignment["support_hashes"] > best_alignment["support_hashes"]
            )
            or (
                alignment["match_hashes"] == best_alignment["match_hashes"]
                and alignment["support_hashes"] == best_alignment["support_hashes"]
                and alignment["average_distance"] < best_alignment["average_distance"]
            )
            or (
                alignment["match_hashes"] == best_alignment["match_hashes"]
                and alignment["support_hashes"] == best_alignment["support_hashes"]
                and alignment["average_distance"] == best_alignment["average_distance"]
                and alignment["candidate_start_index"] < best_alignment["candidate_start_index"]
            )
        ):
            best_alignment = alignment

    return best_alignment


def _build_chromaprint_match_result(fpcalc_result: dict, match: dict, *, match_type: str, alignment: Optional[dict] = None) -> dict:
    artist_text = match.get("artist_text") or ""
    title = match.get("track_title") or "Unknown track"
    audio_url = match.get("audio_url") or build_public_upload_url(match.get("audio_path"))
    match_start_seconds = None
    match_end_seconds = None
    match_timeline = None
    score = float(match.get("score", 1) or 1)

    if alignment and match.get("duration") and (match.get("raw_fingerprint") or match.get("audio_path")):
        candidate_hashes = _normalize_chromaprint_hashes(match.get("raw_fingerprint"))
        candidate_duration = float(match.get("duration") or 0)
        if candidate_hashes and candidate_duration > 0:
            total_hashes = len(candidate_hashes)
            match_start_seconds = round(candidate_duration * alignment["candidate_start_index"] / total_hashes, 2)
            match_end_seconds = round(candidate_duration * alignment["candidate_end_index"] / total_hashes, 2)
            match_timeline = f"{_format_seconds_timestamp(match_start_seconds)} - {_format_seconds_timestamp(match_end_seconds)}"
            score = round(min(1.0, alignment["score"]), 2)
    elif match_type == "exact" and match.get("duration"):
        candidate_duration = float(match.get("duration") or 0)
        if candidate_duration > 0:
            match_start_seconds = 0.0
            match_end_seconds = round(candidate_duration, 2)
            match_timeline = f"0:00 - {_format_seconds_timestamp(candidate_duration)}"

    reason = f'Chromaprint match found: "{title}"{f" by {artist_text}" if artist_text else ""}'
    if match_type == "partial" and match_timeline:
        reason = f'Chromaprint partial match found: "{title}"{f" by {artist_text}" if artist_text else ""} around {match_timeline}.'
    evidence_type = "sample_or_reuse" if match_type == "partial" else "direct_reupload"

    raw_match = {
        **match,
        "audio_url": audio_url,
        "match_type": match_type,
        "match_hashes": alignment["match_hashes"] if alignment else match.get("match_hashes"),
        "match_start_seconds": match_start_seconds,
        "match_end_seconds": match_end_seconds,
        "match_timeline": match_timeline,
    }

    return {
        "passed": False,
        "reason": reason,
        "score": score,
        "evidence_type": evidence_type,
        "evidence_label": "Possible sample or reuse" if evidence_type == "sample_or_reuse" else "Likely direct reupload or duplicate release",
        "raw": {
            "query": fpcalc_result["raw"],
            "match": raw_match,
        },
    }


def _run_fpcalc_json(audio_path: str, fpcalc_path: str) -> dict:
    try:
        process = subprocess.run(
            [fpcalc_path, "-json", audio_path],
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            timeout=CHROMAPRINT_FPCALC_TIMEOUT_SECONDS,
            check=False,
        )
    except subprocess.TimeoutExpired as exc:
        raise RuntimeError(f"fpcalc timed out after {CHROMAPRINT_FPCALC_TIMEOUT_SECONDS} seconds.") from exc
    if process.returncode != 0:
        raise RuntimeError(process.stderr.decode(errors="ignore").strip() or "fpcalc failed.")

    try:
        payload = json.loads(process.stdout.decode().strip() or "{}")
    except json.JSONDecodeError as exc:
        raise RuntimeError(process.stdout.decode(errors="ignore").strip() or "fpcalc returned invalid JSON.") from exc

    fingerprint = payload.get("fingerprint")
    duration = payload.get("duration")
    if not fingerprint or duration in {None, ""}:
        raise RuntimeError("fpcalc returned incomplete fingerprint data.")

    try:
        raw_process = subprocess.run(
            [fpcalc_path, "-json", "-raw", audio_path],
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            timeout=CHROMAPRINT_FPCALC_TIMEOUT_SECONDS,
            check=False,
        )
    except subprocess.TimeoutExpired:
        raw_process = None
    raw_fingerprint = []
    if raw_process is not None and raw_process.returncode == 0:
        try:
            raw_payload = json.loads(raw_process.stdout.decode().strip() or "{}")
        except json.JSONDecodeError:
            raw_payload = {}
        raw_fingerprint = _normalize_chromaprint_hashes(raw_payload.get("fingerprint"))
    if not raw_fingerprint:
        raw_fingerprint = _normalize_chromaprint_hashes(fingerprint)

    return {
        "fingerprint": fingerprint,
        "duration": float(duration),
        "raw_fingerprint": raw_fingerprint,
        "raw": payload,
    }


async def _run_fpcalc_json_async(audio_path: str, fpcalc_path: str) -> dict:
    return await asyncio.wait_for(
        asyncio.to_thread(_run_fpcalc_json, audio_path, fpcalc_path),
        timeout=CHROMAPRINT_FPCALC_TIMEOUT_SECONDS + 5,
    )


def _get_chromaprint_catalog_collection():
    return db.chromaprint_catalog


def _normalize_chromaprint_import_filename(value: Optional[str]) -> str:
    normalized = re.sub(r"[^A-Za-z0-9._-]+", "_", (value or "").strip())
    normalized = re.sub(r"_+", "_", normalized).strip("._-")
    return normalized or "audio"


def _normalize_chromaprint_import_row(row: dict) -> dict:
    title = (get_csv_value(row, "title", "track_title", "song_title", "name") or "").strip()
    artist_text = (get_csv_value(row, "artist", "artist_text", "artists") or "").strip()
    release_title = (get_csv_value(row, "release_title", "album_title", "release", "album") or "").strip()
    audio_filename = (get_csv_value(row, "audio_filename", "filename", "file", "audio_file") or "").strip()
    track_number_raw = (get_csv_value(row, "track_number", "track") or "").strip()
    try:
        track_number = int(track_number_raw) if track_number_raw else None
    except (TypeError, ValueError):
        track_number = None

    return {
        "title": title,
        "artist_text": artist_text,
        "release_title": release_title,
        "audio_filename": audio_filename,
        "track_number": track_number,
        "isrc": sanitize_export_code(get_csv_value(row, "isrc", "track_isrc")),
        "upc": sanitize_export_code(get_csv_value(row, "upc", "release_upc")),
        "source_id": (get_csv_value(row, "source_id", "external_id", "id") or "").strip() or None,
        "notes": (get_csv_value(row, "notes", "description", "memo") or "").strip() or None,
    }


def _get_internal_approved_catalog_collection():
    return db.approved_release_catalog


def _track_artist_text_for_release(track: dict, release: dict) -> str:
    primary_artist_names = []
    for artist in track.get("primary_artists") or release.get("primary_artists_full") or []:
        if isinstance(artist, dict):
            name = (artist.get("name") or "").strip()
        else:
            name = str(artist).strip()
        if name:
            primary_artist_names.append(name)

    featured_artist_names = []
    for artist in track.get("featured_artists_full") or release.get("featured_artists_full") or []:
        if isinstance(artist, dict):
            name = (artist.get("name") or "").strip()
        else:
            name = str(artist).strip()
        if name:
            featured_artist_names.append(f"feat. {name}")

    parts = [*primary_artist_names, *featured_artist_names]
    if parts:
        return ", ".join(parts)
    return ", ".join(extract_artist_names(release))


async def _store_internal_approved_catalog_entries(release: dict) -> dict:
    tracks = get_release_audio_targets(release)
    if not tracks:
        return {"stored": 0, "available": False, "reason": "No track metadata available."}

    records = []
    release_upc = sanitize_export_code(release.get("upc"))
    release_title = (release.get("title") or "Unknown release").strip()
    release_artists = ", ".join(extract_artist_names(release))
    for target in tracks:
        track_title = (target.get("title") or "").strip() or f'Track {target.get("track_number") or 1}'
        track_artist_text = _track_artist_text_for_release(target, release) or release_artists
        records.append({
            "id": str(uuid.uuid4()),
            "release_id": release["id"],
            "track_id": target.get("track_id"),
            "track_number": target.get("track_number"),
            "track_title": track_title,
            "artist_text": track_artist_text,
            "release_title": release_title,
            "track_isrc": sanitize_export_code(target.get("isrc")),
            "release_upc": release_upc,
            "normalized_track_title": normalize_catalog_text(track_title),
            "normalized_artist_text": normalize_catalog_text(track_artist_text),
            "normalized_release_title": normalize_catalog_text(release_title),
            "status": "approved",
            "approved_at": release.get("approved_at"),
            "created_at": datetime.now(timezone.utc).isoformat(),
            "updated_at": datetime.now(timezone.utc).isoformat(),
        })

    catalog = _get_internal_approved_catalog_collection()
    await catalog.delete_many({"release_id": release["id"]})
    await catalog.insert_many(records)
    return {"stored": len(records), "available": True}


async def _delete_internal_approved_catalog_entries(release_id: str) -> dict:
    catalog = _get_internal_approved_catalog_collection()
    result = await catalog.delete_many({"release_id": release_id})
    return {"deleted": result.deleted_count if hasattr(result, "deleted_count") else 0}


async def _process_chromaprint_import_package(csv_file: UploadFile, archive_file: UploadFile, *, persist_files: bool) -> dict:
    csv_bytes = await csv_file.read()
    archive_bytes = await archive_file.read()

    try:
        decoded = csv_bytes.decode("utf-8-sig")
    except UnicodeDecodeError:
        decoded = csv_bytes.decode("latin-1")

    reader = csv.DictReader(io.StringIO(decoded))
    if not reader.fieldnames:
        raise HTTPException(status_code=400, detail="CSV file is missing headers")

    row_count = 0
    stored = 0
    skipped = 0
    skipped_existing = 0
    skipped_missing_audio = 0
    skipped_invalid = 0
    skipped_duplicates = 0
    preview_items: list[dict] = []
    batch_id = str(uuid.uuid4())
    now = datetime.now(timezone.utc).isoformat()
    catalog = _get_chromaprint_catalog_collection()
    fpcalc_path = resolve_media_binary("fpcalc", FPCALC_BINARY_PATH)
    if not fpcalc_path:
        raise HTTPException(status_code=500, detail="Install Chromaprint/fpcalc before importing songs")

    try:
        archive = zipfile.ZipFile(io.BytesIO(archive_bytes))
    except zipfile.BadZipFile as exc:
        raise HTTPException(status_code=400, detail="Audio archive must be a valid ZIP file") from exc

    with archive:
        archive_members = {}
        for member_name in archive.namelist():
            if member_name.endswith("/"):
                continue
            archive_members[Path(member_name).name.lower()] = member_name

        temp_dir_obj = None
        if not persist_files:
            temp_dir_obj = tempfile.TemporaryDirectory(prefix="trb-chromaprint-import-")
            working_dir = Path(temp_dir_obj.name)
        else:
            working_dir = CHROMAPRINT_IMPORT_DIR / batch_id
            working_dir.mkdir(parents=True, exist_ok=True)

        try:
            seen_fingerprints = set()
            records = []
            for row_index, row in enumerate(reader, start=1):
                row_count += 1
                normalized = _normalize_chromaprint_import_row(row)
                title = normalized["title"]
                audio_filename = normalized["audio_filename"]
                artist_text = normalized["artist_text"]
                release_title = normalized["release_title"] or title

                if not title or not audio_filename:
                    skipped += 1
                    skipped_invalid += 1
                    preview_items.append({
                        "row": row_index,
                        "title": title or "Untitled",
                        "artist_text": artist_text or "Unknown artist",
                        "status": "skipped",
                        "reason": "Missing title or audio filename.",
                    })
                    continue

                archive_member = archive_members.get(audio_filename.lower())
                if not archive_member:
                    skipped += 1
                    skipped_missing_audio += 1
                    preview_items.append({
                        "row": row_index,
                        "title": title,
                        "artist_text": artist_text or "Unknown artist",
                        "status": "skipped",
                        "reason": f"Audio file not found in ZIP: {audio_filename}",
                    })
                    continue

                safe_filename = _normalize_chromaprint_import_filename(audio_filename)
                target_path = working_dir / safe_filename
                target_path.parent.mkdir(parents=True, exist_ok=True)
                with target_path.open("wb") as handle:
                    handle.write(archive.read(archive_member))

                try:
                    fpcalc_result = await _run_fpcalc_json_async(str(target_path), fpcalc_path)
                except Exception as exc:
                    skipped += 1
                    preview_items.append({
                        "row": row_index,
                        "title": title,
                        "artist_text": artist_text or "Unknown artist",
                        "status": "skipped",
                        "reason": f"Fingerprinting failed: {exc}",
                    })
                    continue

                fingerprint = fpcalc_result["fingerprint"]
                if fingerprint in seen_fingerprints:
                    skipped += 1
                    skipped_duplicates += 1
                    preview_items.append({
                        "row": row_index,
                        "title": title,
                        "artist_text": artist_text or "Unknown artist",
                        "status": "skipped",
                        "reason": "Duplicate fingerprint in this import.",
                    })
                    continue

                existing = await catalog.find_one({"fingerprint": fingerprint, "status": {"$in": ["approved", "distributed"]}}, {"_id": 0})
                if existing:
                    skipped += 1
                    skipped_existing += 1
                    preview_items.append({
                        "row": row_index,
                        "title": title,
                        "artist_text": artist_text or "Unknown artist",
                        "status": "skipped",
                        "reason": "Fingerprint already exists in the catalog.",
                    })
                    continue

                seen_fingerprints.add(fingerprint)
                stored += 1
                preview_items.append({
                    "row": row_index,
                    "title": title,
                    "artist_text": artist_text or "Unknown artist",
                    "status": "ready" if not persist_files else "imported",
                    "reason": "Ready to import." if not persist_files else "Imported successfully.",
                })

                if persist_files:
                    records.append({
                        "id": str(uuid.uuid4()),
                        "release_id": f"chromaprint-import-{batch_id}",
                        "track_id": normalized["source_id"] or str(row_index),
                        "track_number": normalized["track_number"] or row_index,
                        "track_title": title,
                        "artist_text": artist_text or "Unknown artist",
                        "release_title": release_title,
                        "track_isrc": normalized["isrc"],
                        "release_upc": normalized["upc"],
                        "normalized_track_title": normalize_catalog_text(title),
                        "normalized_artist_text": normalize_catalog_text(artist_text or "Unknown artist"),
                        "normalized_release_title": normalize_catalog_text(release_title),
                        "status": "approved",
                        "approved_at": now,
                        "created_at": now,
                        "updated_at": now,
                        "fingerprint": fingerprint,
                        "raw_fingerprint": fpcalc_result.get("raw_fingerprint") or [],
                        "duration": fpcalc_result["duration"],
                        "audio_path": str(target_path),
                        "source_type": "import",
                        "import_batch_id": batch_id,
                        "import_source_filename": audio_filename,
                        "import_row": row_index,
                        "notes": normalized["notes"],
                    })
            if persist_files and records:
                await catalog.insert_many(records)
        finally:
            if temp_dir_obj is not None:
                temp_dir_obj.cleanup()

    return {
        "message": "Chromaprint import completed" if persist_files else "Chromaprint import preview completed",
        "batch_id": batch_id,
        "processed": row_count,
        "rows": row_count,
        "stored": stored,
        "skipped": skipped,
        "skipped_existing": skipped_existing,
        "skipped_missing_audio": skipped_missing_audio,
        "skipped_invalid": skipped_invalid,
        "skipped_duplicates": skipped_duplicates,
        "items": preview_items[:50],
    }


async def _backfill_internal_approved_catalog_entries() -> dict:
    processed = 0
    stored = 0
    skipped = 0
    failures = []
    async for release in db.releases.find({"status": "approved"}):
        processed += 1
        try:
            result = await _store_internal_approved_catalog_entries(release)
            if result.get("available") is False:
                skipped += 1
                continue
            stored += int(result.get("stored") or 0)
        except Exception as exc:
            skipped += 1
            failures.append(f"{release.get('id')}: {exc}")
            logger.warning("Failed to backfill internal approved catalog for %s: %s", release.get("id"), exc)
    return {
        "processed": processed,
        "stored": stored,
        "skipped": skipped,
        "failures": failures,
    }


async def _backfill_chromaprint_catalog_entries(skip_existing: bool = False, *, batch_size: int = CHROMAPRINT_RECONCILIATION_BATCH_SIZE) -> dict:
    global _chromaprint_reconciliation_cursor
    processed = 0
    stored = 0
    skipped = 0
    failures = []
    catalog = _get_chromaprint_catalog_collection()
    query = {"status": {"$in": ["approved", "distributed"]}}
    if _chromaprint_reconciliation_cursor:
        query["updated_at"] = {"$lt": _chromaprint_reconciliation_cursor}
    releases = await db.releases.find(query).sort("updated_at", -1).limit(batch_size).to_list(batch_size)
    if not releases:
        _chromaprint_reconciliation_cursor = None
        return {
            "processed": 0,
            "stored": 0,
            "skipped": 0,
            "failures": [],
            "has_more": False,
            "batch_size": batch_size,
        }

    oldest_marker = None
    for release in releases:
        processed += 1
        release_marker = release.get("updated_at") or release.get("created_at") or ""
        if release_marker and (oldest_marker is None or release_marker < oldest_marker):
            oldest_marker = release_marker
        try:
            release_status = (release.get("status") or "").strip().lower()
            if release_status in {"rejected", "store_rejected"}:
                await catalog.delete_many({"release_id": release.get("id")})
                skipped += 1
                continue
            if release_status not in {"approved", "distributed"}:
                continue
            if skip_existing:
                existing = await catalog.find_one({"release_id": release.get("id")}, {"_id": 0})
                if existing:
                    skipped += 1
                    continue
            result = await _store_chromaprint_catalog_entries(release)
            if result.get("available") is False:
                skipped += 1
                continue
            stored += int(result.get("stored") or 0)
        except Exception as exc:
            skipped += 1
            failures.append(f"{release.get('id')}: {exc}")
            logger.warning("Failed to backfill Chromaprint catalog for %s: %s", release.get("id"), exc)
    _chromaprint_reconciliation_cursor = oldest_marker if len(releases) >= batch_size else None
    return {
        "processed": processed,
        "stored": stored,
        "skipped": skipped,
        "failures": failures,
        "has_more": len(releases) >= batch_size,
        "batch_size": batch_size,
    }


async def _backfill_all_chromaprint_catalog_entries(skip_existing: bool = False, *, batch_size: int = CHROMAPRINT_RECONCILIATION_BATCH_SIZE) -> dict:
    total_processed = 0
    total_stored = 0
    total_skipped = 0
    failures: list[str] = []
    batches = 0
    has_more = True

    while has_more:
        summary = await _backfill_chromaprint_catalog_entries(skip_existing=skip_existing, batch_size=batch_size)
        batches += 1
        total_processed += int(summary.get("processed") or 0)
        total_stored += int(summary.get("stored") or 0)
        total_skipped += int(summary.get("skipped") or 0)
        failures.extend(summary.get("failures") or [])
        has_more = bool(summary.get("has_more"))
        if not summary.get("processed") and not has_more:
            break

    return {
        "processed": total_processed,
        "stored": total_stored,
        "skipped": total_skipped,
        "failures": failures,
        "has_more": False,
        "batch_size": batch_size,
        "batches": batches,
    }


async def _list_chromaprint_catalog_entries(limit: int = 500) -> list[dict]:
    catalog = _get_chromaprint_catalog_collection()
    entries = await catalog.find({"status": {"$in": ["approved", "distributed"]}}, {"_id": 0, "raw_fingerprint": 0}).sort("created_at", -1).to_list(limit)
    return entries


async def _reconcile_approved_catalogs() -> dict:
    internal_catalog_backfill = await _backfill_internal_approved_catalog_entries()
    chromaprint_backfill = await _backfill_chromaprint_catalog_entries()
    return {
        "internal": internal_catalog_backfill,
        "chromaprint": chromaprint_backfill,
    }


async def _catalog_reconciliation_loop() -> None:
    try:
        try:
            await asyncio.wait_for(
                _catalog_reconciliation_stop.wait(),
                timeout=CHROMAPRINT_RECONCILIATION_STARTUP_DELAY_SECONDS,
            )
            return
        except asyncio.TimeoutError:
            pass

        while not _catalog_reconciliation_stop.is_set():
            try:
                summary = await asyncio.wait_for(
                    _reconcile_approved_catalogs(),
                    timeout=CHROMAPRINT_RECONCILIATION_RUN_TIMEOUT_SECONDS,
                )
                logger.info(
                    "Approved catalog reconciliation run complete: internal=%s approved releases, chromaprint=%s approved releases.",
                    summary["internal"]["processed"],
                    summary["chromaprint"]["processed"],
                )
                if summary["internal"]["failures"] or summary["chromaprint"]["failures"]:
                    logger.warning(
                        "Approved catalog reconciliation finished with %s internal failures and %s chromaprint failures.",
                        len(summary["internal"]["failures"]),
                        len(summary["chromaprint"]["failures"]),
                    )
            except asyncio.CancelledError:
                raise
            except asyncio.TimeoutError:
                logger.warning(
                    "Approved catalog reconciliation timed out after %s seconds; continuing in the background.",
                    CHROMAPRINT_RECONCILIATION_RUN_TIMEOUT_SECONDS,
                )
            except Exception as exc:
                logger.exception("Approved catalog reconciliation loop failed: %s", exc)

            try:
                await asyncio.wait_for(
                    _catalog_reconciliation_stop.wait(),
                    timeout=CATALOG_RECONCILIATION_INTERVAL_SECONDS,
                )
            except asyncio.TimeoutError:
                continue
    except asyncio.CancelledError:
        return


async def _billing_trial_reminder_loop() -> None:
    try:
        try:
            await asyncio.wait_for(
                _billing_trial_reminder_stop.wait(),
                timeout=300,
            )
            return
        except asyncio.TimeoutError:
            pass

        while not _billing_trial_reminder_stop.is_set():
            try:
                now = datetime.now(timezone.utc)
                users = await db.users.find(
                    {
                        "subscription_status": "trialing",
                        "subscription_current_period_end": {"$exists": True, "$ne": None},
                        "$or": [
                            {"trial_reminder_email_sent_at": {"$exists": False}},
                            {"trial_reminder_email_sent_at": None},
                            {"trial_reminder_email_status": {"$in": ["failed"]}},
                        ],
                    },
                    {"_id": 0},
                ).to_list(250)
                for user in users:
                    ends_at = parse_iso_datetime(user.get("subscription_current_period_end"))
                    if not ends_at:
                        continue
                    remaining = ends_at - now
                    if remaining <= timedelta(0) or remaining > timedelta(days=TRIAL_REMINDER_DAYS):
                        continue
                    if remaining < timedelta(days=TRIAL_REMINDER_DAYS - 1):
                        continue
                    days_left = max(1, int(-(-remaining.total_seconds() // 86400)))
                    await send_trial_reminder_email_for_user(user, days_left=days_left)
            except asyncio.CancelledError:
                raise
            except Exception as exc:
                logger.exception("Trial reminder sweep failed: %s", exc)

            try:
                await asyncio.wait_for(
                    _billing_trial_reminder_stop.wait(),
                    timeout=TRIAL_REMINDER_SCAN_INTERVAL_SECONDS,
                )
            except asyncio.TimeoutError:
                continue
    except asyncio.CancelledError:
        return


async def _find_internal_approved_catalog_match(release: dict, track_target: dict) -> Optional[dict]:
    catalog = _get_internal_approved_catalog_collection()
    track_title = (track_target.get("title") or "").strip()
    release_title = (release.get("title") or "").strip()
    release_artists = extract_artist_names(release)
    track_artist_text = _track_artist_text_for_release(track_target, release)
    track_isrc = sanitize_export_code(track_target.get("isrc"))
    release_upc = sanitize_export_code(release.get("upc"))

    if track_isrc:
        match = await catalog.find_one({"status": "approved", "track_isrc": track_isrc}, {"_id": 0})
        if match:
            return match

    if release_upc and (track_target.get("track_number") in {1, None}):
        match = await catalog.find_one({"status": "approved", "release_upc": release_upc, "track_number": track_target.get("track_number")}, {"_id": 0})
        if match:
            return match

    if track_title:
        candidates = await catalog.find(
            {
                "status": "approved",
                "normalized_track_title": normalize_catalog_text(track_title),
            },
            {"_id": 0},
        ).to_list(25)
        for candidate in candidates:
            candidate_artist_text = candidate.get("artist_text") or ""
            if normalize_catalog_text(candidate.get("track_title") or "") != normalize_catalog_text(track_title):
                continue
            if candidate_artist_text and release_artists and not catalog_artist_overlap(candidate_artist_text, release_artists):
                continue
            if candidate.get("normalized_release_title") and release_title and candidate.get("normalized_release_title") != normalize_catalog_text(release_title):
                continue
            return candidate

        if track_artist_text:
            candidates = await catalog.find(
                {
                    "status": "approved",
                    "normalized_track_title": normalize_catalog_text(track_title),
                    "normalized_artist_text": normalize_catalog_text(track_artist_text),
                },
                {"_id": 0},
            ).to_list(25)
            if candidates:
                return candidates[0]

    return None


async def _store_chromaprint_catalog_entries(release: dict) -> dict:
    audio_targets = get_release_audio_targets(release)
    if not audio_targets:
        return {"stored": 0, "available": False, "reason": "No audio targets available."}

    fpcalc_path = resolve_media_binary("fpcalc", FPCALC_BINARY_PATH)
    if not fpcalc_path:
        return {
            "stored": 0,
            "available": False,
            "reason": "fpcalc is not installed.",
            "support_action": "Install Chromaprint/fpcalc to store approved fingerprints.",
        }

    records = []
    release_title = release.get("title") or "Unknown release"
    release_artists = ", ".join(extract_artist_names(release))
    if len(audio_targets) > 1:
        records.append({
            "id": str(uuid.uuid4()),
            "release_id": release["id"],
            "track_id": release.get("id"),
            "track_number": None,
            "track_title": release_title,
            "artist_text": release_artists or "Unknown artist",
            "release_title": release_title,
            "track_count": len(audio_targets),
            "entry_type": "album",
            "normalized_track_title": normalize_catalog_text(release_title),
            "normalized_artist_text": normalize_catalog_text(release_artists or "Unknown artist"),
            "normalized_release_title": normalize_catalog_text(release_title),
            "status": "approved",
            "approved_at": release.get("approved_at"),
            "created_at": datetime.now(timezone.utc).isoformat(),
            "updated_at": datetime.now(timezone.utc).isoformat(),
        })

    for target in audio_targets:
        if not Path(target["audio_path"]).exists():
            continue
        try:
            fpcalc_result = await _run_fpcalc_json_async(target["audio_path"], fpcalc_path)
        except Exception as exc:
            logger.warning("Chromaprint fingerprinting failed for %s: %s", target["audio_path"], exc)
            continue

        records.append({
            "id": str(uuid.uuid4()),
            "release_id": release["id"],
            "track_id": target.get("track_id"),
            "track_number": target["track_number"],
            "track_title": target["title"],
            "artist_text": ", ".join(extract_artist_names(release)),
            "release_title": release_title,
            "fingerprint": fpcalc_result["fingerprint"],
            "raw_fingerprint": fpcalc_result.get("raw_fingerprint") or [],
            "duration": fpcalc_result["duration"],
            "audio_path": target["audio_path"],
            "entry_type": "track",
            "status": "approved",
            "approved_at": release.get("approved_at"),
            "created_at": datetime.now(timezone.utc).isoformat(),
            "updated_at": datetime.now(timezone.utc).isoformat(),
        })

    if not records:
        return {"stored": 0, "available": True, "reason": "No fingerprints were generated."}

    catalog = _get_chromaprint_catalog_collection()
    await catalog.delete_many({"release_id": release["id"]})
    await catalog.insert_many(records)
    return {"stored": len(records), "available": True}


async def _store_chromaprint_catalog_entries_background(release: dict) -> None:
    try:
        chromaprint_result = await _store_chromaprint_catalog_entries(release)
        if chromaprint_result.get("available") is False:
            logger.warning("Chromaprint catalog unavailable while processing %s: %s", release.get("id"), chromaprint_result.get("reason"))
    except Exception as exc:
        logger.exception("Chromaprint catalog indexing failed for %s: %s", release.get("id"), exc)


async def _delete_chromaprint_catalog_entries(release_id: str) -> dict:
    catalog = _get_chromaprint_catalog_collection()
    result = await catalog.delete_many({"release_id": release_id})
    return {"deleted": result.deleted_count if hasattr(result, "deleted_count") else 0}


async def _find_chromaprint_catalog_match(audio_path: str) -> dict:
    fpcalc_path = resolve_media_binary("fpcalc", FPCALC_BINARY_PATH)
    if not fpcalc_path:
        return {
            "passed": None,
            "available": False,
            "reason": "fpcalc is not installed.",
            "support_action": "Install Chromaprint/fpcalc before relying on fingerprint checks.",
        }

    try:
        fpcalc_result = await _run_fpcalc_json_async(audio_path, fpcalc_path)
    except Exception as exc:
        logger.warning("Chromaprint fingerprinting failed: %s", exc)
        return {"passed": None, "available": False, "reason": str(exc)}

    catalog = _get_chromaprint_catalog_collection()
    match = await catalog.find_one({"fingerprint": fpcalc_result["fingerprint"], "status": {"$in": ["approved", "distributed"]}}, {"_id": 0})
    if match:
        return _build_chromaprint_match_result(fpcalc_result, match, match_type="exact")

    query_hashes = _normalize_chromaprint_hashes(fpcalc_result.get("raw_fingerprint"))
    if not query_hashes:
        return {
            "passed": True,
            "reason": "No Chromaprint catalog match detected.",
            "raw": {"query": fpcalc_result["raw"]},
        }

    find_method = getattr(catalog, "find", None)
    if not callable(find_method):
        return {
            "passed": True,
            "reason": "No Chromaprint catalog match detected.",
            "raw": {"query": fpcalc_result["raw"]},
        }

    candidate_cursor = find_method(
        {"status": {"$in": ["approved", "distributed"]}},
        {"_id": 0, "raw_fingerprint": 1, "duration": 1, "audio_path": 1, "track_title": 1, "artist_text": 1, "release_title": 1, "fingerprint": 1},
    )

    async for candidate in candidate_cursor:
        candidate_hashes = _normalize_chromaprint_hashes(candidate.get("raw_fingerprint"))
        if not candidate_hashes and candidate.get("audio_path"):
            try:
                candidate_fpcalc = await _run_fpcalc_json_async(candidate["audio_path"], fpcalc_path)
                candidate_hashes = _normalize_chromaprint_hashes(candidate_fpcalc.get("raw_fingerprint"))
                if candidate_hashes:
                    candidate = {**candidate, "raw_fingerprint": candidate_hashes, "duration": candidate_fpcalc.get("duration") or candidate.get("duration")}
            except Exception as exc:
                logger.debug("Chromaprint catalog fingerprint rebuild failed for %s: %s", candidate.get("audio_path"), exc)
                candidate_hashes = []
        if not candidate_hashes:
            continue
        alignment = _find_best_chromaprint_alignment(query_hashes, candidate_hashes)
        if alignment:
            return _build_chromaprint_match_result(fpcalc_result, candidate, match_type="partial", alignment=alignment)

    return {
        "passed": True,
        "reason": "No Chromaprint catalog match detected.",
        "raw": {"query": fpcalc_result["raw"]},
    }
async def run_audio_qc_check(release: dict, track_target: dict) -> dict:
    findings = []
    warnings = []
    audio_path = track_target["audio_path"]

    ffmpeg_path = resolve_media_binary("ffmpeg", FFMPEG_BINARY_PATH)
    if not ffmpeg_path:
        return {"passed": False, "reason": "ffmpeg is not installed.", "findings": ["ffmpeg is not installed."], "warnings": []}

    probe_result = await run_ffprobe_json(audio_path)
    if not probe_result.get("passed"):
        return {
            "passed": False,
            "reason": probe_result.get("reason"),
            "findings": [probe_result.get("reason") or "ffprobe inspection failed."],
            "warnings": [],
            "raw_error": probe_result.get("raw_error"),
        }

    payload = probe_result["payload"]
    audio_stream = next((stream for stream in payload.get("streams", []) if stream.get("codec_type") == "audio"), {})
    duration = float((audio_stream.get("duration") or payload.get("format", {}).get("duration") or 0) or 0)
    sample_rate = int(float(audio_stream.get("sample_rate") or 0) or 0)
    channels = int(audio_stream.get("channels") or 0)
    bit_rate = int(float(audio_stream.get("bit_rate") or payload.get("format", {}).get("bit_rate") or 0) or 0)

    decode_result = await run_media_command(
        ffmpeg_path,
        "-v", "error",
        "-i", audio_path,
        "-f", "null",
        "-",
    )
    if decode_result["returncode"] != 0:
        findings.append("File integrity check failed during audio decode")

    silence_result = await run_media_command(
        ffmpeg_path,
        "-hide_banner",
        "-i", audio_path,
        "-af", "silencedetect=noise=-45dB:d=1.5",
        "-f", "null",
        "-",
    )
    silence_segments = parse_silence_segments(silence_result["stderr"])
    intro_silence = next((segment for segment in silence_segments if segment["start"] <= 0.15), None)
    outro_silence = next((segment for segment in silence_segments if duration and segment["end"] >= duration - 0.2), None)
    internal_silences = [
        segment for segment in silence_segments
        if segment is not intro_silence and segment is not outro_silence and segment["duration"] >= 1.5
    ]
    if intro_silence and intro_silence["duration"] >= LONG_INTRO_SILENCE_THRESHOLD_SECONDS:
        findings.append(f'Long intro silence detected ({intro_silence["duration"]:.1f}s)')
    if outro_silence and outro_silence["duration"] >= LONG_OUTRO_SILENCE_THRESHOLD_SECONDS:
        findings.append(f'Long outro silence detected ({outro_silence["duration"]:.1f}s)')
    if internal_silences:
        findings.append(f'Internal silence detected ({max(segment["duration"] for segment in internal_silences):.1f}s)')

    astats_result = await run_media_command(
        ffmpeg_path,
        "-hide_banner",
        "-i", audio_path,
        "-af", "astats=metadata=1:reset=0",
        "-f", "null",
        "-",
    )
    astats = parse_astats_rms(astats_result["stderr"])
    peak_count = parse_astats_peak_count(astats_result["stderr"])
    channel_rms = list(astats["channels"].values())
    if channels == 1:
        warnings.append("Mono audio detected")
    elif channels >= 2 and len(channel_rms) >= 2:
        imbalance = abs(channel_rms[0] - channel_rms[1])
        if imbalance >= 6:
            findings.append(f"Stereo channel imbalance detected ({imbalance:.1f} dB)")

    volume_result = await run_media_command(
        ffmpeg_path,
        "-hide_banner",
        "-i", audio_path,
        "-af", "volumedetect",
        "-f", "null",
        "-",
    )
    mean_volume = parse_decibel_value(volume_result["stderr"], "mean_volume")
    max_volume = parse_decibel_value(volume_result["stderr"], "max_volume")
    if mean_volume is not None and mean_volume <= -24:
        findings.append(f"Very low average volume detected ({mean_volume:.1f} dB)")
    if mean_volume is not None and max_volume is not None and (max_volume - mean_volume) < 5:
        warnings.append("Low dynamic range detected")

    tail_result = await run_media_command(
        ffmpeg_path,
        "-hide_banner",
        "-sseof", "-0.35",
        "-i", audio_path,
        "-af", "volumedetect",
        "-f", "null",
        "-",
    )
    tail_peak = parse_decibel_value(tail_result["stderr"], "max_volume")
    if not outro_silence and tail_peak is not None and tail_peak > -5:
        warnings.append("Abrupt cutoff risk at track ending")

    if sample_rate and sample_rate < 44100:
        findings.append(f"Low sample rate detected ({sample_rate} Hz)")
    if channels <= 0:
        findings.append("Audio channel information is missing")
    if duration and duration < 15:
        warnings.append("Very short track duration")
    if bit_rate and bit_rate < 96000:
        warnings.append(f"Low bitrate detected ({bit_rate} bps)")

    unique_findings = list(dict.fromkeys(findings))
    unique_warnings = list(dict.fromkeys(warnings))
    return {
        "passed": len(unique_findings) == 0,
        "reason": unique_findings[0] if unique_findings else None,
        "findings": unique_findings,
        "warnings": unique_warnings,
        "metrics": {
            "duration_seconds": duration,
            "sample_rate_hz": sample_rate,
            "channels": channels,
            "bit_rate": bit_rate,
            "mean_volume_db": mean_volume,
            "max_volume_db": max_volume,
            "peak_count": peak_count,
            "tail_peak_db": tail_peak,
        },
    }


def evaluate_cross_track_audio_risks(track_results: List[dict]) -> List[str]:
    findings = []
    seen_hashes = {}
    seen_recordings = {}

    for track in track_results:
        audio_hash = track.get("audio_hash")
        if audio_hash:
            prior = seen_hashes.get(audio_hash)
            if prior:
                findings.append(
                    f'Track {track["track_number"]} appears to duplicate Track {prior["track_number"]} exactly'
                )
            else:
                seen_hashes[audio_hash] = track

        candidate = extract_best_acoustid_candidate(track.get("acoustid"))
        if not candidate:
            continue

        score = candidate.get("score") or 0
        recording_id = candidate.get("recording_id")
        if score >= 0.65 and score < 0.8:
            artist_text = candidate.get("artist_text")
            track["similarity_warning"] = (
                f'Possible copyrighted similarity: "{candidate["title"]}"'
                f'{f" by {artist_text}" if artist_text else ""} (score {score:.2f})'
            )
            findings.append(track["similarity_warning"])

        if recording_id:
            prior = seen_recordings.get(recording_id)
            if prior and prior["track_number"] != track["track_number"]:
                findings.append(
                    f'Track {track["track_number"]} and Track {prior["track_number"]} fingerprint to the same external recording'
                )
            else:
                seen_recordings[recording_id] = track

    return list(dict.fromkeys(findings))


async def send_release_flagged_email(release: dict, reason: Optional[str], details: Optional[dict] = None) -> None:
    release_owner = await get_release_owner(release)
    if not release_owner or not release_owner.get("email"):
        return

    matched_summary = None
    if details:
        matched_summary = get_moderation_match_summary(
            details.get("metadata_match")
            or details.get("chromaprint")
            or details.get("acoustid")
        )

    release_title = release.get("title", "Your release")
    artist_names = ", ".join(extract_artist_names(release))
    release_context = f'"{release_title}"'
    if artist_names:
        release_context = f'{release_context} by {artist_names}'

    extra_copy = (
        f"<p style=\"color: #ffffff; font-size: 14px; margin: 0;\">Potential matched recording: {matched_summary}</p>"
        if matched_summary
        else "<p style=\"color: #ffffff; font-size: 14px; margin: 0;\">We flagged this release for review. More information will follow after our team finishes checking the match.</p>"
    )

    subject = f"Release Flagged For Review: {release_title}"
    html = f"""
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; background: #0a0a0a; padding: 32px; border-radius: 12px;">
        <div style="text-align: center; margin-bottom: 24px;">
            <div style="display: inline-block; background: #f59e0b; width: 40px; height: 40px; border-radius: 8px; line-height: 40px; color: white; font-weight: bold; font-size: 20px;">R</div>
        </div>
        <h2 style="color: #ffffff; text-align: center; margin: 0 0 8px 0; font-size: 20px;">
            Release Flagged For Review
        </h2>
        <p style="color: #9ca3af; text-align: center; margin: 0 0 24px 0; font-size: 14px;">
            {release_context} has been flagged by our moderation checks.
        </p>
        <div style="background: #111111; border: 1px solid #222222; border-radius: 8px; padding: 20px; margin-bottom: 16px;">
            <p style="color: #6b7280; font-size: 13px; margin: 0 0 8px 0;">Current review note</p>
            <p style="color: #ffffff; font-size: 14px; margin: 0 0 12px 0;">{reason or "This release is under review."}</p>
            {extra_copy}
        </div>
        <p style="color: #9ca3af; text-align: center; font-size: 13px;">
            No action is required from you yet. We will send more information as soon as the review is complete.
        </p>
    </div>
    """
    await send_notification_email(
        to_email=release_owner["email"],
        subject=subject,
        html=html
    )


async def run_levenshtein_check(release: dict) -> dict:
    candidate_names = [name for name in extract_artist_names(release) if normalize_moderation_text(name)]
    if not candidate_names:
        return {"passed": True, "reason": None}

    other_releases = await db.releases.find(
        {"id": {"$ne": release["id"]}},
        {"_id": 0, "id": 1, "user_id": 1, "team_id": 1, "primary_artists": 1, "primary_artists_full": 1}
    ).to_list(2000)

    for candidate_name in candidate_names:
        normalized_candidate = normalize_moderation_text(candidate_name)
        for other_release in other_releases:
            if other_release.get("user_id") == release.get("user_id"):
                continue
            if release.get("team_id") and other_release.get("team_id") == release.get("team_id"):
                continue

            for existing_name in extract_artist_names(other_release):
                normalized_existing = normalize_moderation_text(existing_name)
                if not normalized_existing:
                    continue
                distance = levenshtein_distance(normalized_candidate, normalized_existing)
                if normalized_candidate == normalized_existing:
                    continue
                if distance <= 1:
                    return {
                        "passed": False,
                        "reason": f'Potential name squatting detected: "{candidate_name}" is too similar to "{existing_name}".'
                    }

    return {"passed": True, "reason": None}


async def run_chromaprint_check(audio_path: str) -> dict:
    return await _find_chromaprint_catalog_match(audio_path)


async def run_acoustid_check(audio_path: str) -> dict:
    return await run_chromaprint_check(audio_path)


async def set_release_moderation_state(release_id: str, status: str, reason: Optional[str], details: Optional[dict] = None):
    internal_manual_review = status == "FLAGGED" and should_hold_for_internal_manual_review(reason, details)
    now = datetime.now(timezone.utc).isoformat()
    update_payload = {
        "moderation_status": status,
        "moderation_reason": "Queued for internal manual review." if internal_manual_review else reason,
        "moderation_checked_at": now,
        "updated_at": now,
    }
    if details is not None:
        update_payload["moderation_details"] = details
    if internal_manual_review:
        update_payload["verification_status"] = "internal_review"
        update_payload["verification_notes"] = reason
    update_query = {"$set": update_payload}
    history_entry = {
        "status": status,
        "reason": update_payload["moderation_reason"],
        "checked_at": now,
    }
    if details and isinstance(details, dict):
        scan_decision = details.get("scan_decision")
        if isinstance(scan_decision, dict):
            history_entry["scan_status"] = scan_decision.get("scan_status")
            history_entry["confidence"] = scan_decision.get("confidence")
            history_entry["sources_checked"] = scan_decision.get("sources_checked")
            history_entry["evidence_types"] = sorted({
                item.get("evidence_type")
                for item in (scan_decision.get("evidence") or [])
                if isinstance(item, dict) and item.get("evidence_type")
            })
    update_query["$push"] = {"moderation_history": history_entry}
    await db.releases.update_one({"id": release_id}, update_query)
    if status == "FLAGGED" and not internal_manual_review:
        release = await db.releases.find_one({"id": release_id})
        if release:
            await send_release_flagged_email(release, reason, details)


def build_release_audio_scan_decision(track_results: List[dict]) -> dict:
    audio_scans = [track.get("audio_source_scan") for track in track_results if isinstance(track.get("audio_source_scan"), dict)]
    evidence = _summarize_audio_scan_evidence(track_results)
    if not audio_scans:
        return {
            "scan_status": "needs_review",
            "reason": "Audio verification needs review.",
            "confidence": 0.0,
            "sources_checked": [],
            "risk_signals": [],
            "evidence": [],
        }

    reasons = [scan.get("reason") for scan in audio_scans if scan.get("reason")]
    provider_unavailable = any(scan.get("scan_status") == "provider_unavailable" or scan.get("available") is False for scan in audio_scans)
    confidence = round(min(float(scan.get("confidence") or 0.0) for scan in audio_scans), 2)
    sources_checked = sorted({
        source
        for scan in audio_scans
        for source in (scan.get("sources_checked") or [])
        if source
    })

    if any(scan.get("scan_status") == "source_mismatch" for scan in audio_scans):
        risk_signals = [
            item for item in evidence
            if item.get("scan_status") == "source_mismatch"
            or item.get("evidence_type") in {"direct_reupload", "sample_or_reuse"}
        ]
        return {
            "scan_status": "source_mismatch",
            "reason": reasons[0] if reasons else "A source match was detected.",
            "confidence": confidence,
            "sources_checked": sources_checked,
            "risk_signals": risk_signals,
            "evidence": evidence,
        }

    if confidence >= MODERATION_AUTO_CLEAR_CONFIDENCE_THRESHOLD and len(sources_checked) >= MODERATION_AUTO_CLEAR_MIN_SOURCES and not provider_unavailable:
        return {
            "scan_status": "auto_cleared",
            "reason": f"Auto-cleared after verifying against {len(sources_checked)} catalog source{'s' if len(sources_checked) != 1 else ''} with confidence {confidence:.2f}.",
            "confidence": confidence,
            "sources_checked": sources_checked,
            "risk_signals": [item for item in evidence if item.get("scan_status") != "auto_cleared" and item.get("evidence_type") != "verified_original"],
            "evidence": evidence,
        }

    if provider_unavailable:
        return {
            "scan_status": "provider_unavailable",
            "reason": "Audio verification needs manual review because one or more sources were unavailable.",
            "confidence": confidence,
            "sources_checked": sources_checked,
            "risk_signals": [item for item in evidence if item.get("scan_status") == "provider_unavailable"],
            "evidence": evidence,
        }

    return {
        "scan_status": "needs_review",
        "reason": reasons[0] if reasons else f"Audio verification needs review. Confidence is {confidence:.2f}.",
        "confidence": confidence,
        "sources_checked": sources_checked,
        "risk_signals": [item for item in evidence if item.get("evidence_type") not in {"verified_original"}],
        "evidence": evidence,
    }


async def run_release_moderation_pipeline(release_id: str):
    try:
        release = await db.releases.find_one({"id": release_id})
        if release and is_video_distribution_release(release):
            await run_video_distribution_moderation_pipeline(release_id)
            return
        audio_targets = get_release_audio_targets(release or {})
        if not release or not audio_targets:
            return

        await set_release_moderation_state(release_id, "PROCESSING", None)

        levenshtein_result = await run_levenshtein_check(release)
        if not levenshtein_result["passed"]:
            await set_release_moderation_state(
                release_id,
                "FLAGGED",
                levenshtein_result["reason"],
                {"levenshtein": levenshtein_result},
            )
            return

        track_results = []
        first_acoustid_result = None
        first_metadata_match_result = None
        first_free_ai_result = None
        first_audio_qc_result = None

        for target in audio_targets:
            free_ai_result = run_free_ai_metadata_check(release, target)
            first_free_ai_result = first_free_ai_result or free_ai_result
            # Hashing large audio files can take long enough to block the event loop,
            # so keep it off the main thread while moderation is running.
            audio_hash = await asyncio.to_thread(compute_audio_file_sha1, target["audio_path"])

            if not free_ai_result["passed"]:
                track_results.append({
                    "track_number": target["track_number"],
                    "title": target["title"],
                    "audio_hash": audio_hash,
                    "free_ai": free_ai_result,
                    "audio_qc": None,
                    "metadata_match": None,
                    "acoustid": None,
                    "chromaprint": None,
                })
                await set_release_moderation_state(
                    release_id,
                    "FLAGGED",
                    f'{format_track_context(target)} failed free AI check: {free_ai_result["reason"]}.',
                    {
                        "levenshtein": levenshtein_result,
                        "free_ai": first_free_ai_result,
                        "audio_qc": first_audio_qc_result,
                        "acoustid": first_acoustid_result,
                        "tracks": track_results,
                    },
                )
                return

            audio_qc_task = asyncio.create_task(run_audio_qc_check(release, target))
            metadata_match_task = asyncio.create_task(run_metadata_match_check(release, target))
            audio_qc_result, metadata_match_result = await asyncio.gather(
                audio_qc_task,
                metadata_match_task,
            )

            first_audio_qc_result = first_audio_qc_result or audio_qc_result
            first_metadata_match_result = first_metadata_match_result or metadata_match_result
            chromaprint_result = {"passed": True, "available": True, "reason": "Chromaprint deferred."}

            if metadata_match_result.get("passed") is False:
                track_results.append({
                    "track_number": target["track_number"],
                    "title": target["title"],
                    "audio_hash": audio_hash,
                    "free_ai": free_ai_result,
                    "audio_qc": audio_qc_result,
                    "metadata_match": metadata_match_result,
                    "audio_source_scan": metadata_match_result,
                    "acoustid": chromaprint_result,
                    "chromaprint": chromaprint_result,
                })
                await set_release_moderation_state(
                    release_id,
                    "FLAGGED",
                    f'{format_track_context(target)} failed moderation: {format_moderation_failure_reason(release, metadata_match_result["reason"], metadata_match_result)}',
                    {
                        "levenshtein": levenshtein_result,
                        "free_ai": first_free_ai_result,
                        "audio_qc": first_audio_qc_result,
                        "metadata_match": first_metadata_match_result,
                        "acoustid": first_acoustid_result,
                        "tracks": track_results,
                    },
                )
                return

            if not audio_qc_result["passed"]:
                track_results.append({
                    "track_number": target["track_number"],
                    "title": target["title"],
                    "audio_hash": audio_hash,
                    "free_ai": free_ai_result,
                    "audio_qc": audio_qc_result,
                    "metadata_match": metadata_match_result,
                    "audio_source_scan": metadata_match_result,
                    "acoustid": chromaprint_result,
                    "chromaprint": chromaprint_result,
                })
                await set_release_moderation_state(
                    release_id,
                    "FLAGGED",
                    f'{format_track_context(target)} failed audio QC: {audio_qc_result["reason"]}.',
                    {
                        "levenshtein": levenshtein_result,
                        "free_ai": first_free_ai_result,
                        "audio_qc": first_audio_qc_result,
                        "metadata_match": first_metadata_match_result,
                        "acoustid": first_acoustid_result,
                        "tracks": track_results,
                    },
                )
                return

            chromaprint_result = await run_chromaprint_check(target["audio_path"])
            first_acoustid_result = first_acoustid_result or chromaprint_result

            if chromaprint_result.get("passed") is False:
                track_results.append({
                    "track_number": target["track_number"],
                    "title": target["title"],
                    "audio_hash": audio_hash,
                    "free_ai": free_ai_result,
                    "audio_qc": audio_qc_result,
                    "metadata_match": metadata_match_result,
                    "audio_source_scan": metadata_match_result,
                    "acoustid": chromaprint_result,
                    "chromaprint": chromaprint_result,
                })
                await set_release_moderation_state(
                    release_id,
                    "FLAGGED",
                    f'{format_track_context(target)} failed moderation: {format_moderation_failure_reason(release, chromaprint_result["reason"], chromaprint_result)}',
                    {
                        "levenshtein": levenshtein_result,
                        "free_ai": first_free_ai_result,
                        "audio_qc": first_audio_qc_result,
                        "metadata_match": first_metadata_match_result,
                        "acoustid": first_acoustid_result,
                        "tracks": track_results,
                    },
                )
                return

            track_results.append({
                "track_number": target["track_number"],
                "title": target["title"],
                "audio_hash": audio_hash,
                "free_ai": free_ai_result,
                "audio_qc": audio_qc_result,
                "metadata_match": metadata_match_result,
                "audio_source_scan": metadata_match_result,
                "acoustid": chromaprint_result,
                "chromaprint": chromaprint_result,
            })

        cross_track_findings = evaluate_cross_track_audio_risks(track_results)
        audio_scan_decision = build_release_audio_scan_decision(track_results)
        if cross_track_findings:
            await set_release_moderation_state(
                release_id,
                "FLAGGED",
                cross_track_findings[0],
                {
                    "levenshtein": levenshtein_result,
                    "free_ai": first_free_ai_result,
                    "audio_qc": first_audio_qc_result,
                    "metadata_match": first_metadata_match_result,
                    "acoustid": first_acoustid_result,
                    "cross_track_findings": cross_track_findings,
                    "scan_decision": audio_scan_decision,
                    "tracks": track_results,
                },
            )
            return

        moderation_details = {
            "levenshtein": levenshtein_result,
            "free_ai": first_free_ai_result,
            "audio_qc": first_audio_qc_result,
            "metadata_match": first_metadata_match_result,
            "acoustid": first_acoustid_result,
            "cross_track_findings": [],
            "scan_decision": audio_scan_decision,
            "tracks": track_results,
        }

        if audio_scan_decision["scan_status"] in {"needs_review", "provider_unavailable"}:
            await set_release_moderation_state(
                release_id,
                "PENDING",
                audio_scan_decision["reason"],
                moderation_details,
            )
            return

        await set_release_moderation_state(
            release_id,
            "CLEARED",
            audio_scan_decision["reason"],
            moderation_details,
        )
    except Exception as e:
        logger.error(f"Moderation pipeline failed for {release_id}: {e}")
        await set_release_moderation_state(release_id, "FLAGGED", "Moderation pipeline error.", {"error": str(e)})


async def run_video_distribution_moderation_pipeline(release_id: str):
    try:
        release = await db.releases.find_one({"id": release_id})
        if not release or not is_video_distribution_release(release):
            return

        await set_release_moderation_state(release_id, "PROCESSING", None)

        video_path = release.get("video_path")
        if not video_path:
            await set_release_moderation_state(
                release_id,
                "FLAGGED",
                "A video file is required before review can continue.",
                {"error": "Missing video file."},
            )
            return

        free_ai_result = run_free_ai_metadata_check(release, {"track_number": 1, "title": release.get("title") or "Video"})
        video_text_ai_result = await run_video_text_ai_scan(video_path)
        video_qc_result = await run_video_qc_check(video_path)

        if not free_ai_result["passed"]:
            await set_release_moderation_state(
                release_id,
                "FLAGGED",
                f'Video metadata failed AI review: {free_ai_result["reason"]}.',
                {
                    "free_ai": free_ai_result,
                    "video_text_ai": video_text_ai_result,
                    "video_qc": video_qc_result,
                    "video_review": {"title": release.get("title"), "video_path": video_path},
                },
            )
            return

        if video_text_ai_result.get("available") is False:
            await set_release_moderation_state(
                release_id,
                "FLAGGED",
                f'Video visual AI scan is unavailable: {video_text_ai_result.get("reason") or "Provider misconfiguration or outage."}',
                {
                    "free_ai": free_ai_result,
                    "video_text_ai": video_text_ai_result,
                    "video_qc": video_qc_result,
                    "video_review": {"title": release.get("title"), "video_path": video_path},
                },
            )
            return

        if video_text_ai_result.get("passed") is False:
            await set_release_moderation_state(
                release_id,
                "FLAGGED",
                f'Video text scan flagged visible text: {video_text_ai_result["reason"]}.',
                {
                    "free_ai": free_ai_result,
                    "video_text_ai": video_text_ai_result,
                    "video_qc": video_qc_result,
                    "video_review": {"title": release.get("title"), "video_path": video_path},
                },
            )
            return

        if not video_qc_result["passed"]:
            await set_release_moderation_state(
                release_id,
                "FLAGGED",
                f'Video file failed inspection: {video_qc_result["reason"]}.',
                {
                    "free_ai": free_ai_result,
                    "video_text_ai": video_text_ai_result,
                    "video_qc": video_qc_result,
                    "video_review": {"title": release.get("title"), "video_path": video_path},
                },
            )
            return

        await set_release_moderation_state(
            release_id,
            "CLEARED",
            None,
            {
                "free_ai": free_ai_result,
                "video_text_ai": video_text_ai_result,
                "video_qc": video_qc_result,
                "video_review": {"title": release.get("title"), "video_path": video_path},
            },
        )
    except Exception as e:
        logger.error(f"Video moderation pipeline failed for {release_id}: {e}")
        await set_release_moderation_state(release_id, "FLAGGED", "Video moderation pipeline error.", {"error": str(e)})

# Email helper
def render_email_footer() -> str:
    support_email = os.environ.get("SUPPORT_EMAIL", "support@therecordbase.com").strip() or "support@therecordbase.com"
    return f"""
    <div style="max-width: 640px; margin: 20px auto 0 auto; padding: 0 32px 24px 32px; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;">
        <div style="border-top: 1px solid #222222; padding-top: 18px; color: #6b7280; font-size: 12px; line-height: 1.6;">
            <p style="margin: 0 0 8px 0;">Need help? Reply to this email or contact <a href="mailto:{support_email}" style="color: #9fc8ff; text-decoration: none;">{support_email}</a>.</p>
            <p style="margin: 0;">You can also sign in to The Record Base to review releases, billing, and notifications in one place.</p>
        </div>
    </div>
    """


def wrap_email_html(html: str) -> str:
    return f"{html}{render_email_footer()}"


async def send_notification_email(to_email: str, subject: str, html: str):
    smtp_host = os.environ.get("SMTP_HOST")
    smtp_port = int(os.environ.get("SMTP_PORT", "587"))
    smtp_username = os.environ.get("SMTP_USERNAME")
    smtp_password = os.environ.get("SMTP_PASSWORD")
    smtp_use_tls = os.environ.get("SMTP_USE_TLS", "true").lower() != "false"
    full_html = wrap_email_html(html)

    if smtp_host and smtp_username and smtp_password:
        message = EmailMessage()
        message["Subject"] = subject
        message["From"] = SENDER_EMAIL
        message["To"] = to_email
        message.set_content("HTML email available in supported clients.")
        message.add_alternative(full_html, subtype="html")

        def _send_smtp():
            with smtplib.SMTP(smtp_host, smtp_port, timeout=30) as smtp:
                if smtp_use_tls:
                    smtp.starttls()
                smtp.login(smtp_username, smtp_password)
                smtp.send_message(message)

        try:
            await asyncio.to_thread(_send_smtp)
            logger.info(f"Email sent to {to_email} via SMTP")
            return {"sent": True, "provider": "smtp"}
        except Exception as e:
            logger.error(f"SMTP email failed for {to_email}: {e}")

    if not resend.api_key:
        logger.warning("No SMTP configuration or Resend API key set, skipping email")
        return None

    try:
        params = {
            "from": SENDER_EMAIL,
            "to": [to_email],
            "subject": subject,
            "html": full_html
        }
        result = await asyncio.to_thread(resend.Emails.send, params)
        logger.info(f"Email sent to {to_email} via Resend: {result}")
        return result
    except Exception as e:
        logger.error(f"Failed to send email to {to_email}: {e}")
        return None


def get_payment_receipt_item_label(transaction: dict) -> str:
    purpose = (transaction.get("purpose") or "plan_subscription").strip().lower()
    plan = (transaction.get("plan") or "").strip().lower()
    if purpose == "video_distribution":
        return "Video Distribution"
    if purpose == "vevo_channel_creation":
        return "Vevo Channel Creation"
    if purpose == "vevo_channel_signup":
        return "Vevo Setup Fee"
    if purpose == "priority_release":
        return "Priority Release"
    if plan in {"label", "manager"}:
        return f"{plan.title()} Plan Subscription"
    return "Subscription Payment"


def render_priority_release_alert_html(*, release_title: str, artist_names: str, release_id: str, distribution_mode: str, user_email: str, amount_total: Optional[int], payment_session_id: str) -> str:
    safe_title = escape(release_title or "Untitled release")
    safe_artists = escape(artist_names or "Unknown artist")
    safe_release_id = escape(release_id or "N/A")
    safe_user_email = escape(user_email or "Unknown")
    safe_mode = escape((distribution_mode or "music").strip().lower())
    amount_label = "$1.00" if amount_total is None else f"${(amount_total / 100):,.2f}"
    safe_session_id = escape(payment_session_id or "N/A")
    queue_link = f"{ADMIN_FRONTEND_URL}/admin/queue{'?type=video' if safe_mode == 'video' else ''}"
    return f"""
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 640px; margin: 0 auto; background: #0a0a0a; padding: 32px; border-radius: 12px;">
        <div style="text-align: center; margin-bottom: 24px;">
            <div style="display: inline-block; background: #f59e0b; width: 44px; height: 44px; border-radius: 10px; line-height: 44px; color: #111827; font-weight: bold; font-size: 20px;">!</div>
        </div>
        <h2 style="color: #ffffff; text-align: center; margin: 0 0 8px 0; font-size: 22px;">Priority release paid</h2>
        <p style="color: #9ca3af; text-align: center; margin: 0 0 24px 0; font-size: 14px;">
            This release should be reviewed near the top of the queue.
        </p>
        <div style="background: #111111; border: 1px solid #222222; border-radius: 10px; padding: 20px; margin-bottom: 20px;">
            <table style="width: 100%; border-collapse: collapse;">
                <tr><td style="color: #6b7280; font-size: 13px; padding: 8px 0;">Release</td><td style="color: #ffffff; font-size: 13px; padding: 8px 0; text-align: right; font-weight: 600;">{safe_title}</td></tr>
                <tr><td style="color: #6b7280; font-size: 13px; padding: 8px 0;">Artist</td><td style="color: #ffffff; font-size: 13px; padding: 8px 0; text-align: right;">{safe_artists}</td></tr>
                <tr><td style="color: #6b7280; font-size: 13px; padding: 8px 0;">Mode</td><td style="color: #ffffff; font-size: 13px; padding: 8px 0; text-align: right;">{safe_mode}</td></tr>
                <tr><td style="color: #6b7280; font-size: 13px; padding: 8px 0;">User</td><td style="color: #ffffff; font-size: 13px; padding: 8px 0; text-align: right;">{safe_user_email}</td></tr>
                <tr><td style="color: #6b7280; font-size: 13px; padding: 8px 0;">Amount</td><td style="color: #ffffff; font-size: 13px; padding: 8px 0; text-align: right; font-weight: 600;">{escape(amount_label)} USD</td></tr>
                <tr><td style="color: #6b7280; font-size: 13px; padding: 8px 0;">Release ID</td><td style="color: #ffffff; font-size: 13px; padding: 8px 0; text-align: right; font-family: monospace;">{safe_release_id}</td></tr>
                <tr><td style="color: #6b7280; font-size: 13px; padding: 8px 0;">Session</td><td style="color: #ffffff; font-size: 13px; padding: 8px 0; text-align: right; font-family: monospace;">{safe_session_id}</td></tr>
            </table>
        </div>
        <div style="text-align: center; margin-bottom: 10px;">
            <a href="{queue_link}" style="display: inline-block; background: #0070f3; color: white; text-decoration: none; padding: 12px 28px; border-radius: 8px; font-weight: 600; font-size: 14px;">Open Queue</a>
        </div>
        <p style="color: #9ca3af; text-align: center; font-size: 13px; margin: 0;">
            Queue priority was updated automatically after payment.
        </p>
    </div>
    """


async def send_priority_release_alert_email_for_transaction(transaction: dict) -> Optional[dict]:
    txn_id = (transaction.get("id") or "").strip()
    if not txn_id:
        return None

    now = datetime.now(timezone.utc).isoformat()
    locked_transaction = await db.payment_transactions.find_one_and_update(
        {
            "id": txn_id,
            "purpose": "priority_release",
            "$or": [
                {"priority_release_email_status": {"$exists": False}},
                {"priority_release_email_status": None},
                {"priority_release_email_status": {"$in": ["failed"]}},
            ],
        },
        {"$set": {
            "priority_release_email_status": "processing",
            "priority_release_email_attempted_at": now,
            "updated_at": now,
        }},
        return_document=ReturnDocument.BEFORE,
    )
    if not locked_transaction:
        return None

    release_id = (locked_transaction.get("release_id") or transaction.get("release_id") or "").strip()
    if not release_id:
        await db.payment_transactions.update_one(
            {"id": txn_id},
            {"$set": {
                "priority_release_email_status": "failed",
                "priority_release_email_error": "Missing release id",
                "updated_at": now,
            }},
        )
        return None

    release = await db.releases.find_one({"id": release_id}, {"_id": 0}) or {}
    release_title = (release.get("title") or locked_transaction.get("release_title") or transaction.get("release_title") or "Untitled release").strip()
    artists = release.get("primary_artists") or locked_transaction.get("primary_artists") or transaction.get("primary_artists") or []
    if isinstance(artists, list):
        artist_names = ", ".join(
            [str(artist.get("name") if isinstance(artist, dict) else artist).strip() for artist in artists if str(artist.get("name") if isinstance(artist, dict) else artist).strip()]
        )
    else:
        artist_names = str(artists or "").strip()

    distribution_mode = (release.get("distribution_mode") or locked_transaction.get("distribution_mode") or transaction.get("distribution_mode") or "music").strip().lower()
    user_email = (locked_transaction.get("user_email") or transaction.get("user_email") or "").strip()
    amount_total = locked_transaction.get("amount_total")
    payment_session_id = (locked_transaction.get("session_id") or txn_id).strip()

    subject = f"Priority release paid - {release_title}"
    html = render_priority_release_alert_html(
        release_title=release_title,
        artist_names=artist_names,
        release_id=release_id,
        distribution_mode=distribution_mode,
        user_email=user_email,
        amount_total=amount_total if isinstance(amount_total, int) else None,
        payment_session_id=payment_session_id,
    )

    try:
        email_result = await send_notification_email(PRIORITY_RELEASE_CONFIG["alert_email"], subject, html)
    except Exception as exc:
        await db.payment_transactions.update_one(
            {"id": txn_id},
            {"$set": {
                "priority_release_email_status": "failed",
                "priority_release_email_error": str(exc),
                "updated_at": datetime.now(timezone.utc).isoformat(),
            }},
        )
        logger.exception("Failed to send priority release alert email for %s", txn_id)
        return None

    if not email_result:
        await db.payment_transactions.update_one(
            {"id": txn_id},
            {"$set": {
                "priority_release_email_status": "failed",
                "priority_release_email_error": "Email delivery not configured or failed",
                "updated_at": datetime.now(timezone.utc).isoformat(),
            }},
        )
        return None

    await db.payment_transactions.update_one(
        {"id": txn_id},
        {"$set": {
            "priority_release_email_status": "sent",
            "priority_release_email_sent_at": datetime.now(timezone.utc).isoformat(),
            "priority_release_email_error": None,
            "updated_at": datetime.now(timezone.utc).isoformat(),
        }},
    )
    return email_result


async def apply_priority_release_checkout(transaction: dict, *, amount_total: Optional[int], currency: Optional[str], session_id: str) -> None:
    release_id = (transaction.get("release_id") or "").strip()
    if not release_id:
        return

    now = datetime.now(timezone.utc).isoformat()
    release = await db.releases.find_one({"id": release_id}, {"_id": 0})
    if not release:
        return

    update_doc = {
        "admin_priority": "urgent",
        "priority_release_payment_status": "paid",
        "priority_release_paid_at": now,
        "priority_release_checkout_session_id": session_id,
        "priority_release_amount_total": amount_total,
        "priority_release_currency": currency,
        "updated_at": now,
    }
    if not (release.get("priority_release_requested_at") or "").strip():
        update_doc["priority_release_requested_at"] = now
    await db.releases.update_one({"id": release_id}, {"$set": update_doc})


def render_payment_receipt_html(*, recipient_name: str, item_label: str, amount_total: Optional[int], currency: str, paid_at: str, transaction_id: str, status_label: str) -> str:
    amount_label = "Paid" if amount_total is None else f"${(amount_total / 100):,.2f}"
    currency_label = (currency or "usd").upper()
    paid_on = paid_at
    safe_name = escape(recipient_name or "there")
    safe_item = escape(item_label)
    safe_transaction_id = escape(transaction_id or "N/A")
    safe_paid_on = escape(paid_on or "recently")
    safe_status = escape(status_label)
    return f"""
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 640px; margin: 0 auto; background: #0a0a0a; padding: 32px; border-radius: 12px;">
        <div style="text-align: center; margin-bottom: 24px;">
            <div style="display: inline-block; background: #0070f3; width: 44px; height: 44px; border-radius: 10px; line-height: 44px; color: white; font-weight: bold; font-size: 20px;">R</div>
        </div>
        <h2 style="color: #ffffff; text-align: center; margin: 0 0 8px 0; font-size: 22px;">Your receipt from The Record Base</h2>
        <p style="color: #9ca3af; text-align: center; margin: 0 0 24px 0; font-size: 14px;">
            Thanks, {safe_name}. We’ve received your payment and recorded it in your account.
        </p>
        <div style="background: #111111; border: 1px solid #222222; border-radius: 10px; padding: 20px; margin-bottom: 20px;">
            <table style="width: 100%; border-collapse: collapse;">
                <tr>
                    <td style="color: #6b7280; font-size: 13px; padding: 8px 0;">Item</td>
                    <td style="color: #ffffff; font-size: 13px; padding: 8px 0; text-align: right; font-weight: 600;">{safe_item}</td>
                </tr>
                <tr>
                    <td style="color: #6b7280; font-size: 13px; padding: 8px 0;">Amount</td>
                    <td style="color: #ffffff; font-size: 13px; padding: 8px 0; text-align: right; font-weight: 600;">{escape(amount_label)} {escape(currency_label)}</td>
                </tr>
                <tr>
                    <td style="color: #6b7280; font-size: 13px; padding: 8px 0;">Paid On</td>
                    <td style="color: #ffffff; font-size: 13px; padding: 8px 0; text-align: right;">{safe_paid_on}</td>
                </tr>
                <tr>
                    <td style="color: #6b7280; font-size: 13px; padding: 8px 0;">Status</td>
                    <td style="color: #10b981; font-size: 13px; padding: 8px 0; text-align: right; font-weight: 600;">{safe_status}</td>
                </tr>
                <tr>
                    <td style="color: #6b7280; font-size: 13px; padding: 8px 0;">Transaction ID</td>
                    <td style="color: #ffffff; font-size: 13px; padding: 8px 0; text-align: right; font-family: monospace;">{safe_transaction_id}</td>
                </tr>
            </table>
        </div>
        <p style="color: #9ca3af; text-align: center; font-size: 13px; margin: 0;">
            You can review your billing activity anytime inside Billing Center.
        </p>
    </div>
    """


async def send_payment_receipt_email_for_transaction(transaction: dict) -> Optional[dict]:
    txn_id = (transaction.get("id") or "").strip()
    if not txn_id:
        return None

    now = datetime.now(timezone.utc).isoformat()
    locked_transaction = await db.payment_transactions.find_one_and_update(
        {
            "id": txn_id,
            "$or": [
                {"receipt_email_status": {"$exists": False}},
                {"receipt_email_status": None},
                {"receipt_email_status": {"$in": ["failed"]}},
            ],
        },
        {"$set": {
            "receipt_email_status": "processing",
            "receipt_email_attempted_at": now,
            "updated_at": now,
        }},
        return_document=ReturnDocument.BEFORE,
    )
    if not locked_transaction:
        return None

    recipient_email = (locked_transaction.get("user_email") or transaction.get("user_email") or "").strip()
    recipient_name = None
    user_id = (locked_transaction.get("user_id") or transaction.get("user_id") or "").strip()
    if user_id:
        try:
            user_record = await db.users.find_one({"_id": resolve_user_record_id(user_id)}, {"_id": 0, "name": 1, "email": 1})
            if user_record:
                recipient_name = (user_record.get("name") or "").strip() or None
                recipient_email = recipient_email or (user_record.get("email") or "").strip()
        except Exception:
            pass

    if not recipient_email:
        await db.payment_transactions.update_one(
            {"id": txn_id},
            {"$set": {
                "receipt_email_status": "failed",
                "receipt_email_error": "Missing recipient email",
                "updated_at": now,
            }},
        )
        return None

    paid_at = (locked_transaction.get("updated_at") or locked_transaction.get("created_at") or now)
    item_label = get_payment_receipt_item_label(locked_transaction)
    amount_total = locked_transaction.get("amount_total")
    currency = (locked_transaction.get("currency") or "usd").strip().lower()
    status_label = "Paid"
    if (locked_transaction.get("payment_status") or "").strip().lower() == "paid":
        status_label = "Paid"

    subject = f"Your receipt for {item_label} - The Record Base"
    html = render_payment_receipt_html(
        recipient_name=recipient_name or recipient_email.split("@", 1)[0],
        item_label=item_label,
        amount_total=amount_total if isinstance(amount_total, int) else None,
        currency=currency,
        paid_at=paid_at,
        transaction_id=txn_id,
        status_label=status_label,
    )

    try:
        email_result = await send_notification_email(recipient_email, subject, html)
    except Exception as exc:
        await db.payment_transactions.update_one(
            {"id": txn_id},
            {"$set": {
                "receipt_email_status": "failed",
                "receipt_email_error": str(exc),
                "updated_at": datetime.now(timezone.utc).isoformat(),
            }},
        )
        logger.exception("Failed to send payment receipt email for %s", txn_id)
        return None

    if not email_result:
        await db.payment_transactions.update_one(
            {"id": txn_id},
            {"$set": {
                "receipt_email_status": "failed",
                "receipt_email_error": "Email delivery not configured or failed",
                "updated_at": datetime.now(timezone.utc).isoformat(),
            }},
        )
        return None

    await db.payment_transactions.update_one(
        {"id": txn_id},
        {"$set": {
            "receipt_email_status": "sent",
            "receipt_email_sent_at": datetime.now(timezone.utc).isoformat(),
            "receipt_email_error": None,
            "updated_at": datetime.now(timezone.utc).isoformat(),
        }},
    )
    return email_result


def render_marketing_broadcast_html(subject: str, body: str) -> str:
    subject_html = escape(subject)
    paragraphs = []
    for block in (body or "").split("\n\n"):
        cleaned = block.strip()
        if not cleaned:
            continue
        paragraphs.append(
            f'<p style="color:#d1d5db;font-size:15px;line-height:1.7;margin:0 0 16px 0;white-space:pre-wrap;">'
            f"{escape(cleaned).replace(chr(10), '<br/>')}"
            f"</p>"
        )

    body_html = "".join(paragraphs) or '<p style="color:#d1d5db;font-size:15px;line-height:1.7;margin:0;">No message body provided.</p>'
    return f"""
    <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;background:#0a0a0a;padding:32px;">
        <div style="max-width:640px;margin:0 auto;background:#111111;border:1px solid #222222;border-radius:16px;padding:32px;">
            <p style="margin:0 0 10px 0;font-size:12px;letter-spacing:.2em;text-transform:uppercase;color:#6b7280;">The Record Base</p>
            <h1 style="color:#ffffff;margin:0 0 20px 0;font-size:28px;line-height:1.2;">{subject_html}</h1>
            {body_html}
            <div style="margin-top:28px;padding-top:20px;border-top:1px solid #222222;">
                <p style="color:#6b7280;font-size:12px;line-height:1.6;margin:0;">
                    You are receiving this email because your account is registered with The Record Base.
                    If you need to update your preferences, contact the team directly.
                </p>
            </div>
        </div>
    </div>
    """


async def get_marketing_broadcast_recipients(recipient_scope: str = "all_users") -> List[str]:
    if recipient_scope != "all_users":
        raise HTTPException(status_code=400, detail="Invalid recipient scope")

    users = await db.users.find({}, {"email": 1, "banned_at": 1}).to_list(5000)
    recipients = []
    seen = set()
    for user in users:
        email = (user.get("email") or "").strip().lower()
        if not email or email in seen:
            continue
        if user.get("banned_at"):
            continue
        seen.add(email)
        recipients.append(email)
    return recipients


def is_email_delivery_configured() -> bool:
    smtp_host = os.environ.get("SMTP_HOST")
    smtp_username = os.environ.get("SMTP_USERNAME")
    smtp_password = os.environ.get("SMTP_PASSWORD")
    return bool((smtp_host and smtp_username and smtp_password) or resend.api_key)


async def send_marketing_broadcast(*, subject: str, body: str, recipient_scope: str = "all_users") -> dict:
    recipients = await get_marketing_broadcast_recipients(recipient_scope)
    if not recipients:
        raise HTTPException(status_code=400, detail="No eligible recipients found")

    html = render_marketing_broadcast_html(subject, body)
    send_results = await asyncio.gather(*(send_notification_email(email, subject, html) for email in recipients))
    sent_count = sum(1 for result in send_results if result)
    failed_recipients = [email for email, result in zip(recipients, send_results) if not result]

    return {
        "subject": subject,
        "recipient_scope": recipient_scope,
        "recipient_count": len(recipients),
        "sent_count": sent_count,
        "failed_count": len(failed_recipients),
        "failed_recipients": failed_recipients[:20],
    }


async def send_invite_email(email: str, label_name: str, invite_link: str):
    subject = f"You're invited to join {label_name} on The Record Base"
    html = (
        f"<p>You've been invited to join {label_name} on The Record Base.</p>"
        f"<p>Click here to join: <a href=\"{invite_link}\">{invite_link}</a></p>"
    )
    result = await send_notification_email(email, subject, html)
    provider = result.get("provider") if isinstance(result, dict) else ("resend" if result else "none")
    return {"sent": bool(result), "provider": provider}


async def send_team_invite_cao_email(*, invite_doc: dict, invited_by: dict) -> dict:
    cao_email = (os.environ.get("CAO_EMAIL") or "cao@therecordbase.com").strip().lower()
    if not cao_email:
        return {"sent": False, "provider": "none"}

    subject = f"CAO approval required: {invite_doc.get('email', 'new team invite')}"
    approval_url = f"{FRONTEND_URL}/team"
    html = f"""
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; background: #0a0a0a; padding: 32px; border-radius: 12px;">
        <h2 style="color: #ffffff; margin: 0 0 10px 0; font-size: 20px;">Team Invite Needs Approval</h2>
        <p style="color: #9ca3af; font-size: 14px; margin: 0 0 20px 0;">
            A new team member was added and is waiting on manual CAO approval before the account becomes active.
        </p>
        <div style="background: #111111; border: 1px solid #222222; border-radius: 8px; padding: 20px; margin-bottom: 20px;">
            <p style="color: #6b7280; font-size: 13px; margin: 0 0 6px 0;">Invitee</p>
            <p style="color: #ffffff; font-size: 14px; margin: 0 0 12px 0;">{invite_doc.get('name', 'New team member')} ({invite_doc.get('email', '')})</p>
            <p style="color: #6b7280; font-size: 13px; margin: 0 0 6px 0;">Role</p>
            <p style="color: #ffffff; font-size: 14px; margin: 0 0 12px 0;">{invite_doc.get('role', 'viewer').replace('_', ' ').title()}</p>
            <p style="color: #6b7280; font-size: 13px; margin: 0 0 6px 0;">Invited by</p>
            <p style="color: #ffffff; font-size: 14px; margin: 0;">{invited_by.get('name') or invited_by.get('email') or 'Team owner'}</p>
        </div>
        <p style="text-align: center; margin: 0;">
            <a href="{approval_url}" style="display: inline-block; background: #ffffff; color: #000000; text-decoration: none; padding: 12px 20px; border-radius: 8px; font-weight: 600;">
                Review Team Dashboard
            </a>
        </p>
    </div>
    """
    result = await send_notification_email(cao_email, subject, html)
    provider = result.get("provider") if isinstance(result, dict) else ("resend" if result else "none")
    return {"sent": bool(result), "provider": provider}


async def send_artist_profile_signup_email(*, to_email: str, artist_name: str, profile_url: str) -> None:
    subject = f"You're in for {artist_name}"
    html = f"""
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; background: #0a0a0a; padding: 32px; border-radius: 12px;">
        <h2 style="color: #ffffff; margin: 0 0 10px 0; font-size: 20px;">Thanks for joining the list</h2>
        <p style="color: #9ca3af; font-size: 14px; margin: 0 0 20px 0;">
            We'll keep you posted on new music, drops, and updates from <strong>{artist_name}</strong>.
        </p>
        <p style="text-align: center; margin: 0;">
            <a href="{profile_url}" style="display: inline-block; background: #0070f3; color: #ffffff; text-decoration: none; padding: 12px 20px; border-radius: 8px; font-weight: 600;">
                Back to Artist Page
            </a>
        </p>
    </div>
    """
    await send_notification_email(to_email, subject, html)


async def send_release_approval_requested_email(*, to_email: str, assignee_name: Optional[str], release: dict, note: Optional[str], request_type: str) -> None:
    command_center_url = f"{FRONTEND_URL}/music/{release.get('id')}/command-center"
    subject = f"Approval requested for {release.get('title', 'a release')}"
    html = f"""
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; background: #0a0a0a; padding: 32px; border-radius: 12px;">
        <h2 style="color: #ffffff; margin: 0 0 10px 0; font-size: 20px;">Approval Requested</h2>
        <p style="color: #9ca3af; font-size: 14px; margin: 0 0 20px 0;">
            {assignee_name or to_email} was requested to review <strong>{release.get("title", "Untitled Release")}</strong> for {request_type.replace("_", " ")}.
        </p>
        <div style="background: #111111; border: 1px solid #222222; border-radius: 8px; padding: 20px; margin-bottom: 20px;">
            <p style="color: #6b7280; font-size: 13px; margin: 0 0 6px 0;">Review note</p>
            <p style="color: #ffffff; font-size: 14px; margin: 0;">{(note or 'Please review this release and respond in the command center.').replace(chr(10), '<br/>')}</p>
        </div>
        <p style="text-align: center; margin: 0;">
            <a href="{command_center_url}" style="display: inline-block; background: #0070f3; color: #ffffff; text-decoration: none; padding: 12px 20px; border-radius: 8px; font-weight: 600;">
                Open Release Command Center
            </a>
        </p>
    </div>
    """
    await send_notification_email(to_email, subject, html)


async def send_release_approval_status_email(*, to_email: str, release: dict, status: str, message: Optional[str]) -> None:
    command_center_url = f"{FRONTEND_URL}/music/{release.get('id')}/command-center"
    human_status = status.replace("_", " ")
    subject = f"{release.get('title', 'Release')} update: {human_status}"
    html = f"""
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; background: #0a0a0a; padding: 32px; border-radius: 12px;">
        <h2 style="color: #ffffff; margin: 0 0 10px 0; font-size: 20px;">Approval Status Updated</h2>
        <p style="color: #9ca3af; font-size: 14px; margin: 0 0 20px 0;">
            <strong>{release.get("title", "Untitled Release")}</strong> was marked as <strong>{human_status}</strong>.
        </p>
        {f'<div style="background: #111111; border: 1px solid #222222; border-radius: 8px; padding: 20px; margin-bottom: 20px;"><p style="color: #6b7280; font-size: 13px; margin: 0 0 6px 0;">Reply</p><p style="color: #ffffff; font-size: 14px; margin: 0;">{message.replace(chr(10), "<br/>")}</p></div>' if message else ''}
        <p style="text-align: center; margin: 0;">
            <a href="{command_center_url}" style="display: inline-block; background: #0070f3; color: #ffffff; text-decoration: none; padding: 12px 20px; border-radius: 8px; font-weight: 600;">
                Review Collaboration Thread
            </a>
        </p>
    </div>
    """
    await send_notification_email(to_email, subject, html)


async def send_release_rejected_email(*, to_email: str, release: dict, reason: str) -> None:
    release_title = release.get("title", "Untitled Release")
    subject = f"Action Required: {release_title} needs updates"
    html = f"""
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; background: #0a0a0a; padding: 32px; border-radius: 12px;">
        <div style="text-align: center; margin-bottom: 24px;">
            <div style="display: inline-block; background: #0070f3; width: 40px; height: 40px; border-radius: 8px; line-height: 40px; color: white; font-weight: bold; font-size: 20px;">R</div>
        </div>
        <h2 style="color: #ffffff; text-align: center; margin: 0 0 8px 0; font-size: 20px;">
            Action Required On Your Submission
        </h2>
        <p style="color: #9ca3af; text-align: center; margin: 0 0 24px 0; font-size: 14px;">
            Your release <strong>{escape(release_title)}</strong> was rejected and needs updates before it can move forward.
        </p>
        <div style="background: #111111; border: 1px solid #222222; border-radius: 8px; padding: 20px; margin-bottom: 24px;">
            <p style="color: #6b7280; font-size: 13px; margin: 0 0 8px 0;">Rejection reason</p>
            <p style="color: #ffffff; font-size: 14px; margin: 0;">{escape(reason or 'No reason provided.').replace(chr(10), '<br/>')}</p>
        </div>
        <p style="color: #9ca3af; text-align: center; font-size: 13px;">
            Log in to The Record Base, make the requested changes, and resubmit when ready.
        </p>
    </div>
    """
    await send_notification_email(to_email, subject, html)


async def send_release_comment_mention_email(*, to_email: str, release: dict, actor_name: str, comment_message: str) -> None:
    command_center_url = f"{FRONTEND_URL}/music/{release.get('id')}/command-center"
    subject = f"{actor_name} mentioned you on {release.get('title', 'a release')}"
    html = f"""
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; background: #0a0a0a; padding: 32px; border-radius: 12px;">
        <h2 style="color: #ffffff; margin: 0 0 10px 0; font-size: 20px;">You were mentioned</h2>
        <p style="color: #9ca3af; font-size: 14px; margin: 0 0 20px 0;">
            {actor_name} mentioned you on <strong>{release.get("title", "Untitled Release")}</strong>.
        </p>
        <div style="background: #111111; border: 1px solid #222222; border-radius: 8px; padding: 20px; margin-bottom: 20px;">
            <p style="color: #ffffff; font-size: 14px; margin: 0;">{comment_message.replace(chr(10), '<br/>')}</p>
        </div>
        <p style="text-align: center; margin: 0;">
            <a href="{command_center_url}" style="display: inline-block; background: #0070f3; color: #ffffff; text-decoration: none; padding: 12px 20px; border-radius: 8px; font-weight: 600;">
                Reply in Command Center
            </a>
        </p>
    </div>
    """
    await send_notification_email(to_email, subject, html)


async def send_public_takedown_email(name: str, email: str, infringing_link: str, reason: str):
    admin_email = os.environ.get("ADMIN_NOTIFICATION_EMAIL") or SENDER_EMAIL
    subject = f"Public Takedown Request: {name}"
    html = f"""
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; background: #0a0a0a; padding: 32px; border-radius: 12px;">
        <h2 style="color: #ffffff; margin: 0 0 16px 0; font-size: 20px;">New Public Takedown Request</h2>
        <div style="background: #111111; border: 1px solid #222222; border-radius: 8px; padding: 20px;">
            <p style="color: #6b7280; font-size: 13px; margin: 0 0 6px 0;">Name</p>
            <p style="color: #ffffff; font-size: 14px; margin: 0 0 12px 0;">{name}</p>
            <p style="color: #6b7280; font-size: 13px; margin: 0 0 6px 0;">Email</p>
            <p style="color: #ffffff; font-size: 14px; margin: 0 0 12px 0;">{email}</p>
            <p style="color: #6b7280; font-size: 13px; margin: 0 0 6px 0;">Link to infringing content</p>
            <p style="color: #ffffff; font-size: 14px; margin: 0 0 12px 0;">{infringing_link}</p>
            <p style="color: #6b7280; font-size: 13px; margin: 0 0 6px 0;">Reason</p>
            <p style="color: #ffffff; font-size: 14px; margin: 0; white-space: pre-wrap;">{reason}</p>
        </div>
    </div>
    """
    return await send_notification_email(admin_email, subject, html)


async def send_admin_alert_email(subject: str, html: str):
    admin_email = os.environ.get("ADMIN_NOTIFICATION_EMAIL") or SENDER_EMAIL
    return await send_notification_email(admin_email, subject, html)


async def get_ticket_thread(ticket: dict) -> List[dict]:
    messages = await db.ticket_messages.find({"ticket_id": ticket["id"]}, {"_id": 0}).sort("created_at", 1).to_list(500)
    if messages:
        return messages

    fallback_message = (ticket.get("message") or "").strip()
    if not fallback_message:
        return []

    return [{
        "id": f"{ticket['id']}-initial",
        "ticket_id": ticket["id"],
        "sender_id": ticket.get("user_id"),
        "message": fallback_message,
        "created_at": ticket.get("created_at"),
        "is_admin_reply": False,
    }]


def _append_ticket_status_event(history: Optional[List[dict]], *, event_type: str, status: Optional[str], actor: Optional[dict], note: Optional[str] = None, created_at: Optional[str] = None) -> List[dict]:
    event = {
        "id": str(uuid.uuid4()),
        "type": event_type,
        "status": status,
        "note": (note or "").strip() or None,
        "actor_id": str(actor.get("_id") or "") if actor else None,
        "actor_role": actor.get("role") if actor else None,
        "actor_name": actor.get("name") if actor else None,
        "created_at": created_at or datetime.now(timezone.utc).isoformat(),
    }
    return [*(history or []), event]


def build_ticket_timeline(ticket: dict) -> List[dict]:
    history = list(ticket.get("status_history") or [])
    if not history:
        created_at = ticket.get("created_at") or datetime.now(timezone.utc).isoformat()
        history = [{
            "id": f"{ticket.get('id')}-created",
            "type": "created",
            "status": ticket.get("status") or "waiting_on_admin",
            "note": "Ticket opened",
            "actor_id": ticket.get("user_id"),
            "actor_role": "user",
            "actor_name": ticket.get("user_name"),
            "created_at": created_at,
        }]

    normalized = []
    for event in history:
        normalized.append({
            "id": event.get("id") or str(uuid.uuid4()),
            "type": event.get("type") or "status_change",
            "status": event.get("status") or ticket.get("status") or "open",
            "note": (event.get("note") or "").strip() or None,
            "actor_id": event.get("actor_id"),
            "actor_role": event.get("actor_role"),
            "actor_name": event.get("actor_name"),
            "created_at": event.get("created_at") or ticket.get("created_at"),
        })
    normalized.sort(key=lambda item: item.get("created_at") or "")
    return normalized


def serialize_ticket(ticket: dict, messages: Optional[List[dict]] = None) -> dict:
    serialized = dict(ticket)
    if "_id" in serialized:
        serialized.pop("_id", None)
    thread = messages or []
    serialized["messages"] = thread
    serialized["message_count"] = len(thread)
    serialized["status_history"] = build_ticket_timeline(ticket)
    if thread:
        serialized["last_message_at"] = thread[-1].get("created_at") or serialized.get("created_at")
        serialized["last_message"] = thread[-1].get("message")
    else:
        serialized["last_message_at"] = serialized.get("created_at")
        serialized["last_message"] = serialized.get("message")
    return serialized


async def send_ticket_reply_email(ticket: dict, recipient_email: str, is_admin_recipient: bool = False) -> None:
    ticket_link = f"{ADMIN_FRONTEND_URL}/admin/tickets" if is_admin_recipient else f"{FRONTEND_URL}/support"
    subject = f"New reply on your ticket #{ticket.get('id')}"
    html = f"""
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; background: #0a0a0a; padding: 32px; border-radius: 12px;">
        <h2 style="color: #ffffff; margin: 0 0 10px 0; font-size: 20px;">New Ticket Reply</h2>
        <p style="color: #9ca3af; font-size: 14px; margin: 0 0 20px 0;">
            There is a new reply on ticket <strong>#{ticket.get("id")}</strong>.
        </p>
        <div style="background: #111111; border: 1px solid #222222; border-radius: 8px; padding: 20px; margin-bottom: 20px;">
            <p style="color: #6b7280; font-size: 13px; margin: 0 0 6px 0;">Subject</p>
            <p style="color: #ffffff; font-size: 14px; margin: 0;">{ticket.get("subject", "Support Ticket")}</p>
        </div>
        <p style="text-align: center; margin: 0;">
            <a href="{ticket_link}" style="display: inline-block; background: #0070f3; color: #ffffff; text-decoration: none; padding: 12px 20px; border-radius: 8px; font-weight: 600;">
                View Ticket
            </a>
        </p>
    </div>
    """
    await send_notification_email(recipient_email, subject, html)

# Password helpers
def hash_password(password: str) -> str:
    salt = bcrypt.gensalt()
    hashed = bcrypt.hashpw(password.encode("utf-8"), salt)
    return hashed.decode("utf-8")

def verify_password(plain_password: str, hashed_password: str) -> bool:
    return bcrypt.checkpw(plain_password.encode("utf-8"), hashed_password.encode("utf-8"))

# JWT helpers
AUTH_COOKIE_MAX_AGE = 60 * 60 * 24 * 365

def create_access_token(user_id: str, email: str) -> str:
    payload = {"sub": user_id, "email": email, "type": "access"}
    return jwt.encode(payload, get_jwt_secret(), algorithm=JWT_ALGORITHM)

def create_refresh_token(user_id: str) -> str:
    payload = {"sub": user_id, "type": "refresh"}
    return jwt.encode(payload, get_jwt_secret(), algorithm=JWT_ALGORITHM)

def set_auth_cookies(response: Response, access_token: str, refresh_token: Optional[str] = None) -> None:
    cookie_kwargs = {
        "httponly": True,
        "secure": COOKIE_SECURE,
        "samesite": "lax",
        "path": "/",
        "max_age": AUTH_COOKIE_MAX_AGE,
    }
    response.set_cookie(key="access_token", value=access_token, **cookie_kwargs)
    if refresh_token is not None:
        response.set_cookie(key="refresh_token", value=refresh_token, **cookie_kwargs)

async def get_current_user(request: Request) -> dict:
    token = request.cookies.get("access_token")
    if not token:
        auth_header = request.headers.get("Authorization", "")
        if auth_header.startswith("Bearer "):
            token = auth_header[7:]
    if not token:
        raise HTTPException(status_code=401, detail="Not authenticated")
    try:
        payload = jwt.decode(token, get_jwt_secret(), algorithms=[JWT_ALGORITHM], options={"verify_exp": False})
        if payload.get("type") != "access":
            raise HTTPException(status_code=401, detail="Invalid token type")
        user = await db.users.find_one({"_id": ObjectId(payload["sub"])})
        if not user:
            raise HTTPException(status_code=401, detail="User not found")
        ban_message = get_active_ban_message(user)
        if ban_message:
            raise HTTPException(status_code=403, detail=ban_message)
        user["_id"] = str(user["_id"])
        user.pop("password_hash", None)
        subscription = await get_active_paid_subscription_best_effort(user)
        user["active_paid_plan"] = subscription.get("plan") if subscription else None
        user["has_paid_subscription"] = bool(subscription)
        user["subscription_expires_at"] = subscription.get("expires_at") if subscription else None
        trial_offer = get_trial_offer_state(user)
        user["trial_offer_plan"] = trial_offer.get("plan") if trial_offer else user.get("trial_offer_plan")
        user["trial_offer_status"] = trial_offer.get("status") if trial_offer else user.get("trial_offer_status")
        user["trial_offer_expires_at"] = trial_offer.get("expires_at") if trial_offer else user.get("trial_offer_expires_at")
        user["trial_offer_granted_at"] = trial_offer.get("granted_at") if trial_offer else user.get("trial_offer_granted_at")
        user["trial_offer_dismissed_for_date"] = trial_offer.get("dismissed_for_date") if trial_offer else user.get("trial_offer_dismissed_for_date")
        user["trial_offer_visible"] = bool(trial_offer and trial_offer.get("visible"))
        user["compliance_status"] = get_compliance_status(user)
        user["agreement_version_accepted"] = get_agreement_version_accepted(user)
        user.update(get_user_power_context(user))
        return user
    except jwt.ExpiredSignatureError:
        raise HTTPException(status_code=401, detail="Token expired")
    except jwt.InvalidTokenError:
        raise HTTPException(status_code=401, detail="Invalid token")


async def get_current_user_optional(request: Request) -> Optional[dict]:
    try:
        return await get_current_user(request)
    except HTTPException as exc:
        if exc.status_code == 401:
            return None
        raise

# Roles
INTERNAL_ROLES = [
    "owner",
    "coo",
    "cao",
    "aceo",
    "acoo",
    "cmo",
    "cto",
    "cfo",
    "cro",
    "cco",
    "admin",
    "qc_officer",
    "support_agent",
]
EXTERNAL_ROLES = ["label_owner", "label_manager", "artist", "viewer"]
ALL_ROLES = INTERNAL_ROLES + EXTERNAL_ROLES
TEAM_ENABLED_PLANS = {"label", "manager", "enterprise"}
BRANDING_ENABLED_PLANS = {"label", "partner", "enterprise"}
SELF_SERVE_PAID_PLANS = {"label", "manager", "growth", "enterprise"}
TRIAL_OFFER_DAYS = 7
TRIAL_REMINDER_DAYS = 2
TRIAL_REMINDER_SCAN_INTERVAL_SECONDS = max(3600, int(os.environ.get("TRIAL_REMINDER_SCAN_INTERVAL_SECONDS", "21600") or 21600))
PAID_SUBSCRIPTION_DAYS = 365
PAID_PLAN_UPGRADE_ORDER = {
    "manager": 0,
    "growth": 1,
    "label": 2,
    "enterprise": 3,
}
BOARD_ACCESS_MIN_LEVEL = 8
DEPT_HEAD_MIN_LEVEL = 7
SEAT_STATUS_ACTIVE = "active"
SEAT_STATUS_VACANT = "vacant"
ROLE_POWER_LEVELS = {
    "owner": 10,
    "coo": 9,
    "cao": 8,
    "aceo": 8,
    "acoo": 8,
    "cmo": 7,
    "cto": 7,
    "cfo": 7,
    "cro": 7,
    "cco": 7,
    "admin": 6,
    "qc_officer": 5,
    "support_agent": 4,
    "label_owner": 3,
    "label_manager": 2,
    "manager": 2,
    "partner": 2,
    "artist": 1,
    "viewer": 0,
}
ROLE_SEAT_TITLES = {
    "owner": "Chairman",
    "coo": "Vice Chairman",
    "cao": "Chief Administrative Officer",
    "aceo": "Assistant Chief Executive Officer",
    "acoo": "Assistant Chief Operating Officer",
    "cmo": "Chief Marketing Officer",
    "cto": "Chief Technology Officer",
    "cfo": "Chief Financial Officer",
    "cro": "Chief Revenue Officer",
    "cco": "Chief Compliance Officer",
    "admin": "Operations Administrator",
    "qc_officer": "Quality Control Officer",
    "support_agent": "Support Agent",
    "label_owner": "Label Owner",
    "label_manager": "Label Manager",
    "manager": "Artist+",
    "partner": "Partner",
    "artist": "Artist",
    "viewer": "Viewer",
}
ROLE_DEPARTMENTS = {
    "owner": "Boardroom",
    "coo": "Operations",
    "cao": "Administration",
    "aceo": "Executive Office",
    "acoo": "Operations",
    "cmo": "Marketing",
    "cto": "Technology",
    "cfo": "Finance",
    "cro": "Revenue",
    "cco": "Compliance",
    "admin": "Operations",
    "qc_officer": "Distribution",
    "support_agent": "Support",
    "label_owner": "Label",
    "label_manager": "Label",
    "manager": "Management",
    "partner": "Partnerships",
    "artist": "Artist",
    "viewer": "Viewer",
}
ADMIN_PLAN_ORDER = {
    "enterprise": 0,
    "label": 1,
    "growth": 2,
    "manager": 3,
    "partner": 4,
    "artist": 5,
}
ADMIN_PLAN_LABELS = {
    "enterprise": "Enterprise",
    "label": "Label",
    "growth": "Growth",
    "manager": "Artist+",
    "partner": "Partner",
    "artist": "Artist",
}


def get_user_plan(user: dict) -> str:
    for field in ("active_paid_plan", "plan", "current_plan", "subscription_plan", "plan_type"):
        value = (user.get(field) or "").strip().lower()
        if value:
            return value
    return ""


def has_video_distribution_access(user: Optional[dict]) -> bool:
    normalized_user = user or {}
    if normalized_user.get("role") in INTERNAL_ROLES:
        return True
    if normalized_user.get("role") == "viewer":
        return False
    return get_user_plan(normalized_user) == "enterprise"


def get_admin_plan(user: Optional[dict], release: Optional[dict] = None) -> str:
    plan = get_user_plan(user or {})
    if not plan and user and (user.get("role") or "").strip().lower() in {"label_owner", "label_manager"}:
        plan = "label"
    if plan not in ADMIN_PLAN_ORDER:
        plan = "artist"
    return plan


def get_admin_plan_rank(user: Optional[dict], release: Optional[dict] = None) -> int:
    return ADMIN_PLAN_ORDER.get(get_admin_plan(user, release), len(ADMIN_PLAN_ORDER))


def normalize_seat_status(value: Optional[str]) -> str:
    normalized = (value or SEAT_STATUS_ACTIVE).strip().lower()
    if normalized not in {SEAT_STATUS_ACTIVE, SEAT_STATUS_VACANT}:
        raise HTTPException(status_code=400, detail="Invalid seat status")
    return normalized


def normalize_seat_limit(value: Any) -> Optional[int]:
    if value is None or value == "":
        return None
    try:
        limit = int(float(value))
    except (TypeError, ValueError):
        raise HTTPException(status_code=400, detail="Seat limit must be a whole number")
    if limit < 0:
        raise HTTPException(status_code=400, detail="Seat limit cannot be negative")
    return limit


def normalize_power_level(value: Optional[int | str]) -> int:
    try:
        level = int(value if value is not None else 0)
    except (TypeError, ValueError):
        raise HTTPException(status_code=400, detail="Invalid power level")
    if level < 0 or level > 10:
        raise HTTPException(status_code=400, detail="Power level must be between 0 and 10")
    return level


def get_user_role_key(user: Optional[dict]) -> str:
    return (user or {}).get("role", "").strip().lower()


def get_user_power_level(user: Optional[dict]) -> int:
    if not user:
        return 0
    if get_user_seat_status(user) == SEAT_STATUS_VACANT:
        return 0
    raw = user.get("power_level")
    if raw is not None and str(raw).strip() != "":
        return normalize_power_level(raw)
    return ROLE_POWER_LEVELS.get(get_user_role_key(user), 0)


def get_user_seat_title(user: Optional[dict]) -> str:
    if not user:
        return "Unassigned"
    explicit = (user.get("seat_title") or "").strip()
    if explicit:
        return explicit
    role_key = get_user_role_key(user)
    return ROLE_SEAT_TITLES.get(role_key, role_key.replace("_", " ").title() if role_key else "Unassigned")


def get_user_seat_department(user: Optional[dict]) -> str:
    if not user:
        return "Unassigned"
    explicit = (user.get("seat_department") or "").strip()
    if explicit:
        return explicit
    role_key = get_user_role_key(user)
    return ROLE_DEPARTMENTS.get(role_key, "General")


def get_user_seat_status(user: Optional[dict]) -> str:
    return normalize_seat_status((user or {}).get("seat_status") or (user or {}).get("seat_state") or SEAT_STATUS_ACTIVE)


def is_vacant_seat(user: Optional[dict]) -> bool:
    return get_user_seat_status(user) == SEAT_STATUS_VACANT


def get_user_seat_label(user: Optional[dict]) -> str:
    return f"{(user or {}).get('name') or (user or {}).get('email') or 'Unassigned'} - {get_user_seat_title(user)}"


def get_user_power_context(user: Optional[dict]) -> dict:
    role = get_user_role_key(user)
    return {
        "power_level": get_user_power_level(user),
        "seat_title": get_user_seat_title(user),
        "seat_department": get_user_seat_department(user),
        "seat_status": get_user_seat_status(user),
        "is_vacant": is_vacant_seat(user),
        "role": role,
    }


def require_board_access(user: dict) -> None:
    if get_user_power_level(user) < BOARD_ACCESS_MIN_LEVEL:
        raise HTTPException(status_code=403, detail="Board access required")


def require_dept_head(user: dict, dept_name: str) -> None:
    if get_user_power_level(user) < DEPT_HEAD_MIN_LEVEL:
        raise HTTPException(status_code=403, detail=f"{dept_name} department head access required")
    department = get_user_seat_department(user).strip().lower()
    if department != dept_name.strip().lower():
        raise HTTPException(status_code=403, detail=f"{dept_name} department access required")


def vice_chairman_override(user: dict, dept_name: str) -> bool:
    if get_user_power_level(user) >= 9:
        return True
    if get_user_role_key(user) == "coo":
        return True
    return False


def get_admin_plan_label(plan: Optional[str]) -> str:
    normalized = (plan or "").strip().lower()
    return ADMIN_PLAN_LABELS.get(normalized, (normalized or "Unknown").title())


def parse_iso_datetime(value: Optional[str]) -> Optional[datetime]:
    if not value:
        return None
    try:
        return datetime.fromisoformat(value.replace("Z", "+00:00"))
    except Exception:
        return None


async def get_active_paid_subscription(user: dict) -> Optional[dict]:
    user_id = str(user.get("_id") or "").strip()
    if not user_id:
        return None

    user_plan = (user.get("active_paid_plan") or user.get("plan") or "").strip().lower()
    user_subscription_status = (user.get("subscription_status") or "").strip().lower()
    user_subscription_period_end = parse_iso_datetime(user.get("subscription_current_period_end"))
    if user_plan in SELF_SERVE_PAID_PLANS and user_subscription_status in {"active", "trialing", "canceling"}:
        if user_subscription_status == "canceling" and not user_subscription_period_end:
            return None
        if not user_subscription_period_end:
            fallback_days = TRIAL_OFFER_DAYS if user_subscription_status == "trialing" else PAID_SUBSCRIPTION_DAYS
            user_subscription_period_end = datetime.now(timezone.utc) + timedelta(days=fallback_days)
        if user_subscription_period_end <= datetime.now(timezone.utc) and user_subscription_status != "canceling":
            return None
        return {
            "plan": user_plan,
            "expires_at": user_subscription_period_end.isoformat(),
            "subscription_id": user.get("subscription_id"),
            "session_id": user.get("subscription_session_id"),
            "payment_status": user.get("subscription_status"),
            "subscription_status": user_subscription_status,
        }

    canceled_at = parse_iso_datetime(user.get("subscription_canceled_at"))
    subscription_status = user_subscription_status
    subscription_period_end = user_subscription_period_end
    if subscription_status == "canceled" and canceled_at and not subscription_period_end:
        return None

    paid_transactions = await db.payment_transactions.find(
        {"user_id": user_id, "payment_status": "paid"},
        {"_id": 0}
    ).sort("created_at", -1).to_list(25)

    now = datetime.now(timezone.utc)
    for txn in paid_transactions:
        plan = (txn.get("plan") or "").strip().lower()
        if plan not in SELF_SERVE_PAID_PLANS:
            continue

        created_at = parse_iso_datetime(txn.get("created_at"))
        if not created_at:
            continue
        if canceled_at and created_at <= canceled_at:
            continue

        expires_at = subscription_period_end or (created_at + timedelta(days=PAID_SUBSCRIPTION_DAYS))
        if expires_at <= now:
            continue

        return {
            **txn,
            "plan": plan,
            "expires_at": expires_at.isoformat(),
        }

    return None


async def get_active_paid_subscription_best_effort(user: dict, timeout_seconds: float = 3.0) -> Optional[dict]:
    try:
        return await asyncio.wait_for(get_active_paid_subscription(user), timeout=timeout_seconds)
    except asyncio.TimeoutError:
        logger.warning("Timed out resolving active paid subscription for user %s", user.get("_id"))
        return None
    except Exception as exc:
        logger.warning("Failed to resolve active paid subscription for user %s: %s", user.get("_id"), exc)
        return None


def get_trial_offer_state(user: dict) -> Optional[dict]:
    status = (user.get("trial_offer_status") or "").strip().lower()
    plan = (user.get("trial_offer_plan") or "").strip().lower()
    if status != "preselected" or plan not in SELF_SERVE_PAID_PLANS:
        return None

    current_subscription_status = (user.get("subscription_status") or "").strip().lower()
    if user.get("has_paid_subscription") or current_subscription_status in {"active", "trialing", "canceling"}:
        return None

    expires_at = parse_iso_datetime(user.get("trial_offer_expires_at"))
    if expires_at and expires_at <= datetime.now(timezone.utc):
        return None

    return {
        "status": status,
        "plan": plan,
        "expires_at": expires_at.isoformat() if expires_at else None,
        "granted_at": user.get("trial_offer_granted_at"),
        "granted_by": user.get("trial_offer_granted_by"),
        "dismissed_for_date": (user.get("trial_offer_dismissed_for_date") or "").strip() or None,
        "visible": True,
        "dismissed_today": False,
    }


def parse_stripe_timestamp(value) -> Optional[datetime]:
    if value is None or value == "":
        return None
    if isinstance(value, datetime):
        return value if value.tzinfo else value.replace(tzinfo=timezone.utc)
    try:
        return datetime.fromtimestamp(int(value), tz=timezone.utc)
    except Exception:
        return parse_iso_datetime(str(value))


def extract_stripe_subscription_id(obj: dict) -> Optional[str]:
    if not isinstance(obj, dict):
        return None
    subscription = obj.get("subscription")
    if isinstance(subscription, dict):
        return (subscription.get("id") or "").strip() or None
    if isinstance(subscription, str):
        return subscription.strip() or None
    subscription_data = obj.get("subscription_data")
    if isinstance(subscription_data, dict):
        nested = subscription_data.get("subscription")
        if isinstance(nested, dict):
            return (nested.get("id") or "").strip() or None
        if isinstance(nested, str):
            return nested.strip() or None
    return None


async def update_billing_state_from_stripe_status(
    *,
    user_id: Optional[str],
    txn: Optional[dict],
    event_type: str,
    stripe_status: Optional[str] = None,
    cancel_at_period_end: Optional[bool] = None,
    current_period_end: Optional[datetime] = None,
    canceled_at: Optional[datetime] = None,
    invoice_status: Optional[str] = None,
    payment_status: Optional[str] = None,
) -> None:
    now = datetime.now(timezone.utc).isoformat()
    normalized_stripe_status = (stripe_status or invoice_status or "").strip().lower()
    normalized_event_type = (event_type or "").strip().lower()
    current_period_end_value = current_period_end.isoformat() if current_period_end else None
    user_update = {
        "updated_at": now,
        "subscription_last_stripe_event": normalized_event_type or None,
        "subscription_last_stripe_event_at": now,
    }
    txn_update = {
        "updated_at": now,
        "stripe_event_type": normalized_event_type or None,
        "stripe_last_event_at": now,
    }

    subscription_id = (txn.get("subscription_id") or "").strip() if txn else ""
    session_id = (txn.get("session_id") or "").strip() if txn else ""
    if subscription_id:
        user_update["subscription_id"] = subscription_id
        txn_update["subscription_id"] = subscription_id
    if session_id:
        user_update["subscription_session_id"] = session_id
        txn_update["session_id"] = session_id

    if payment_status:
        txn_update["payment_status"] = payment_status

    if normalized_event_type in {"customer.subscription.deleted"} or normalized_stripe_status == "canceled":
        user_update.update({
            "plan": "artist",
            "subscription_status": "canceled",
            "subscription_canceled_at": (canceled_at or datetime.now(timezone.utc)).isoformat(),
            "subscription_canceled_reason": "Canceled in Stripe",
            "subscription_canceled_by": None,
            "subscription_cancel_at_period_end": False,
            "subscription_current_period_end": None,
        })
        if txn:
            txn_update.update({
                "subscription_status": "canceled",
                "subscription_canceled_at": user_update["subscription_canceled_at"],
                "subscription_canceled_reason": "Canceled in Stripe",
                "subscription_canceled_by": None,
                "subscription_cancel_at_period_end": False,
                "subscription_current_period_end": None,
            })
    elif cancel_at_period_end:
        user_update.update({
            "subscription_status": "canceling",
            "subscription_canceled_at": None,
            "subscription_canceled_reason": "Canceled in Stripe",
            "subscription_canceled_by": None,
            "subscription_cancel_at_period_end": True,
            "subscription_current_period_end": current_period_end_value,
        })
        if txn:
            txn_update.update({
                "subscription_status": "canceling",
                "subscription_canceled_at": None,
                "subscription_canceled_reason": "Canceled in Stripe",
                "subscription_canceled_by": None,
                "subscription_cancel_at_period_end": True,
                "subscription_current_period_end": current_period_end_value,
            })
    elif normalized_stripe_status in {"active", "trialing"}:
        user_update.update({
            "subscription_status": "active" if normalized_stripe_status == "active" else "trialing",
            "subscription_canceled_at": None,
            "subscription_canceled_reason": None,
            "subscription_canceled_by": None,
            "subscription_cancel_at_period_end": bool(cancel_at_period_end),
            "subscription_current_period_end": current_period_end_value,
        })
        if normalized_stripe_status == "trialing":
            user_update.update({
                "trial_reminder_email_status": None,
                "trial_reminder_email_sent_at": None,
                "trial_reminder_email_error": None,
            })
        if txn:
            txn_update.update({
                "subscription_status": "active" if normalized_stripe_status == "active" else "trialing",
                "subscription_canceled_at": None,
                "subscription_canceled_reason": None,
                "subscription_canceled_by": None,
                "subscription_cancel_at_period_end": bool(cancel_at_period_end),
                "subscription_current_period_end": current_period_end_value,
            })
            if normalized_stripe_status == "trialing":
                txn_update.update({
                    "trial_reminder_email_status": None,
                    "trial_reminder_email_sent_at": None,
                    "trial_reminder_email_error": None,
                })
    elif normalized_stripe_status in {"past_due", "unpaid", "incomplete", "incomplete_expired", "paused"}:
        user_update.update({
            "subscription_status": normalized_stripe_status,
            "subscription_cancel_at_period_end": bool(cancel_at_period_end),
            "subscription_current_period_end": current_period_end_value,
        })
        if txn:
            txn_update.update({
                "subscription_status": normalized_stripe_status,
                "subscription_cancel_at_period_end": bool(cancel_at_period_end),
                "subscription_current_period_end": current_period_end_value,
            })
    else:
        user_update.update({
            "subscription_status": normalized_stripe_status or (txn.get("subscription_status") if txn else None),
            "subscription_cancel_at_period_end": bool(cancel_at_period_end),
            "subscription_current_period_end": current_period_end_value,
        })
        if txn:
            txn_update.update({
                "subscription_status": normalized_stripe_status or txn.get("subscription_status"),
                "subscription_cancel_at_period_end": bool(cancel_at_period_end),
                "subscription_current_period_end": current_period_end_value,
            })

    if user_id:
        await db.users.update_one({"_id": resolve_user_record_id(user_id)}, {"$set": user_update})
    if txn and txn.get("subscription_id"):
        await db.payment_transactions.update_one({"subscription_id": txn["subscription_id"]}, {"$set": txn_update})


async def sync_user_subscription_from_stripe_event(event: dict) -> Optional[dict]:
    event_type = (event.get("type") or "").strip().lower()
    data_object = ((event.get("data") or {}).get("object") or {})
    metadata = data_object.get("metadata") if isinstance(data_object.get("metadata"), dict) else {}
    subscription_id = extract_stripe_subscription_id(data_object)
    if not subscription_id and event_type.startswith("customer.subscription"):
        subscription_id = (data_object.get("id") or "").strip() or None
    session_id = ""
    if event_type.startswith("checkout.session"):
        session_id = (data_object.get("id") or "").strip()
    elif isinstance(metadata, dict):
        session_id = (metadata.get("session_id") or metadata.get("checkout_session_id") or "").strip()

    txn = None
    if subscription_id:
        txn = await db.payment_transactions.find_one(
            {"subscription_id": subscription_id},
            {"_id": 0},
            sort=[("created_at", -1)],
        )
    if not txn and session_id:
        txn = await db.payment_transactions.find_one(
            {"session_id": session_id},
            {"_id": 0},
            sort=[("created_at", -1)],
        )
    if not txn:
        payment_intent_id = extract_stripe_object_id(data_object.get("payment_intent"))
        if not payment_intent_id and event_type.startswith("payment_intent"):
            payment_intent_id = (data_object.get("id") or "").strip() or None
        if payment_intent_id:
            txn = await db.payment_transactions.find_one(
                {"payment_intent": payment_intent_id},
                {"_id": 0},
                sort=[("created_at", -1)],
            )
    if not txn:
        return None

    user_id = (txn.get("user_id") or "").strip()
    if not user_id:
        return txn

    now = datetime.now(timezone.utc).isoformat()
    current_period_end = parse_stripe_timestamp(data_object.get("current_period_end"))
    if not current_period_end and event_type.startswith("invoice"):
        invoice_lines = data_object.get("lines") if isinstance(data_object.get("lines"), dict) else {}
        if isinstance(invoice_lines, dict):
            for line in invoice_lines.get("data") or []:
                if not isinstance(line, dict):
                    continue
                period = line.get("period") if isinstance(line.get("period"), dict) else {}
                current_period_end = parse_stripe_timestamp((period or {}).get("end"))
                if current_period_end:
                    break
    cancel_at_period_end = bool(data_object.get("cancel_at_period_end"))
    status = (data_object.get("status") or "").strip().lower()
    plan = (txn.get("plan") or "").strip().lower()
    payment_status = None
    invoice_status = None

    if event_type in {"invoice.paid"}:
        invoice_status = "active"
        payment_status = "paid"
        if not current_period_end:
            current_period_end = parse_stripe_timestamp(data_object.get("period_end"))
    elif event_type in {"invoice.payment_failed", "invoice.payment_action_required"}:
        invoice_status = "past_due"
        payment_status = "failed"
    elif event_type == "payment_intent.succeeded":
        payment_status = "paid"
    elif event_type == "payment_intent.payment_failed":
        payment_status = "failed"
        invoice_status = "past_due"
    elif event_type == "checkout.session.completed":
        if (data_object.get("mode") or "").strip().lower() == "subscription" or subscription_id:
            invoice_status = "active"
            payment_status = "paid"
            if status in {"completed", "paid"}:
                status = "active"
    elif event_type == "checkout.session.async_payment_failed":
        invoice_status = "incomplete"
        payment_status = "failed"
    elif event_type == "checkout.session.expired":
        invoice_status = "incomplete_expired"
        payment_status = "failed"

    if event_type == "customer.subscription.deleted" or status == "canceled":
        await update_billing_state_from_stripe_status(
            user_id=user_id,
            txn=txn,
            event_type=event_type,
            stripe_status="canceled",
            current_period_end=None,
            canceled_at=parse_stripe_timestamp(data_object.get("canceled_at")) or datetime.now(timezone.utc),
            payment_status=payment_status,
        )
        return

    if event_type == "customer.subscription.updated" or event_type == "customer.subscription.created":
        normalized_status = status or txn.get("subscription_status") or "active"
        await update_billing_state_from_stripe_status(
            user_id=user_id,
            txn=txn,
            event_type=event_type,
            stripe_status=normalized_status,
            cancel_at_period_end=cancel_at_period_end,
            current_period_end=current_period_end,
            canceled_at=parse_stripe_timestamp(data_object.get("canceled_at")),
            payment_status=payment_status,
        )
        if normalized_status in {"active", "trialing"} and plan in SELF_SERVE_PAID_PLANS:
            await db.users.update_one(
                {"_id": resolve_user_record_id(user_id)},
                {"$set": {
                    "plan": plan,
                    "active_paid_plan": plan,
                    "updated_at": now,
                }},
            )
        if normalized_status == "trialing" and plan in SELF_SERVE_PAID_PLANS and txn and txn.get("trial_offer_applied"):
            await send_trial_activation_email_for_transaction({**txn, "trial_offer_plan": txn.get("trial_offer_plan") or plan})
        return txn

    if event_type in {
        "invoice.paid",
        "invoice.payment_failed",
        "invoice.payment_action_required",
        "payment_intent.succeeded",
        "payment_intent.payment_failed",
        "checkout.session.completed",
        "checkout.session.async_payment_failed",
        "checkout.session.expired",
    }:
        await update_billing_state_from_stripe_status(
            user_id=user_id,
            txn=txn,
            event_type=event_type,
            stripe_status=invoice_status,
            cancel_at_period_end=cancel_at_period_end,
            current_period_end=current_period_end,
            canceled_at=parse_stripe_timestamp(data_object.get("canceled_at")),
            invoice_status=invoice_status,
            payment_status=payment_status,
        )
        if payment_status == "paid" and event_type in {"invoice.paid", "checkout.session.completed", "payment_intent.succeeded"}:
            await db.users.update_one(
                {"_id": resolve_user_record_id(user_id)},
                {"$set": {
                    "plan": plan or (txn.get("plan") or "").strip().lower() or "artist",
                    "active_paid_plan": plan or (txn.get("plan") or "").strip().lower() or "artist",
                    "updated_at": now,
                }},
            )
            if (plan or (txn.get("plan") or "").strip().lower()) == "enterprise" and txn.get("enterprise_application_id"):
                await db.partner_applications.update_one(
                    {"id": txn["enterprise_application_id"]},
                    {"$set": {"status": "paid", "paid_at": now, "processed_at": now}},
                )
        return txn

    return txn


def get_paid_plan_upgrade_rank(plan: Optional[str]) -> int:
    normalized = (plan or "").strip().lower()
    return PAID_PLAN_UPGRADE_ORDER.get(normalized, -1)


def extract_stripe_object_id(value) -> Optional[str]:
    if isinstance(value, str):
        return value.strip() or None
    if isinstance(value, dict):
        return (value.get("id") or "").strip() or None
    return (getattr(value, "id", None) or "").strip() or None


async def get_checkout_session_payment_intent_id(session_id: str) -> Optional[str]:
    session_id = (session_id or "").strip()
    if not session_id or not STRIPE_API_KEY:
        return None
    try:
        session = await asyncio.to_thread(
            stripe.checkout.Session.retrieve,
            session_id,
            expand=["payment_intent", "subscription.latest_invoice.payment_intent"],
        )
    except Exception as exc:
        logger.warning("Unable to retrieve checkout session %s for refund lookup: %s", session_id, exc)
        return None

    payment_intent_id = extract_stripe_object_id(getattr(session, "payment_intent", None))
    if payment_intent_id:
        return payment_intent_id

    subscription = getattr(session, "subscription", None)
    latest_invoice = getattr(subscription, "latest_invoice", None) if subscription else None
    if latest_invoice:
        return extract_stripe_object_id(getattr(latest_invoice, "payment_intent", None))
    return None


async def get_checkout_session_subscription_id(session_id: str) -> Optional[str]:
    session_id = (session_id or "").strip()
    if not session_id or not STRIPE_API_KEY:
        return None
    try:
        session = await asyncio.to_thread(
            stripe.checkout.Session.retrieve,
            session_id,
            expand=["subscription"],
        )
    except Exception as exc:
        logger.warning("Unable to retrieve checkout session %s for subscription lookup: %s", session_id, exc)
        return None
    return extract_stripe_object_id(getattr(session, "subscription", None))


async def get_stripe_subscription_item_id(subscription_id: str) -> Optional[str]:
    subscription_id = (subscription_id or "").strip()
    if not subscription_id or not STRIPE_API_KEY:
        return None
    try:
        subscription = await asyncio.to_thread(
            stripe.Subscription.retrieve,
            subscription_id,
            expand=["items.data.price"],
        )
    except Exception as exc:
        logger.warning("Unable to retrieve Stripe subscription %s for item lookup: %s", subscription_id, exc)
        return None

    items = getattr(subscription, "items", None)
    data = getattr(items, "data", None) or []
    if not data:
        return None
    return extract_stripe_object_id(data[0])


def calculate_prorated_plan_refund_amount(transaction: dict, *, as_of: Optional[datetime] = None) -> int:
    amount_total = int(transaction.get("amount_total") or 0)
    if amount_total <= 0:
        return 0

    created_at = parse_iso_datetime(transaction.get("created_at"))
    if not created_at:
        return 0

    expires_at = created_at + timedelta(days=PAID_SUBSCRIPTION_DAYS)
    current_time = as_of or datetime.now(timezone.utc)
    if current_time >= expires_at:
        return 0

    total_seconds = max(1, int((expires_at - created_at).total_seconds()))
    remaining_seconds = max(0, int((expires_at - current_time).total_seconds()))
    refund_amount = int(round(amount_total * (remaining_seconds / total_seconds)))
    return max(0, min(amount_total, refund_amount))


async def maybe_refund_previous_plan_for_upgrade(current_transaction: dict, upgraded_plan: str) -> Optional[dict]:
    previous_transaction_id = (current_transaction.get("upgrade_from_transaction_id") or "").strip()
    if not previous_transaction_id:
        return None

    previous_txn = await db.payment_transactions.find_one({"id": previous_transaction_id}, {"_id": 0})
    if not previous_txn:
        logger.warning("Upgrade refund skipped because previous transaction %s was not found", previous_transaction_id)
        return None

    if (previous_txn.get("refund_status") or "").strip().lower() == "refunded" or previous_txn.get("refund_processed_at"):
        return previous_txn

    previous_plan = (previous_txn.get("plan") or "").strip().lower()
    if get_paid_plan_upgrade_rank(upgraded_plan) <= get_paid_plan_upgrade_rank(previous_plan):
        logger.info(
            "Skipping plan refund because %s -> %s is not an upgrade",
            previous_plan,
            upgraded_plan,
        )
        return previous_txn

    refund_amount = calculate_prorated_plan_refund_amount(previous_txn)
    if refund_amount <= 0:
        logger.info("Skipping plan refund for %s because no refundable balance remains", previous_transaction_id)
        return previous_txn

    payment_intent_id = (previous_txn.get("payment_intent") or "").strip() or await get_checkout_session_payment_intent_id(previous_txn.get("session_id"))
    if not payment_intent_id:
        await db.payment_transactions.update_one(
            {"id": previous_transaction_id},
            {"$set": {
                "refund_status": "manual_review",
                "refund_error": "Missing payment intent for refund",
                "refund_requested_at": datetime.now(timezone.utc).isoformat(),
                "updated_at": datetime.now(timezone.utc).isoformat(),
            }}
        )
        logger.warning("Unable to refund previous plan transaction %s because payment intent is missing", previous_transaction_id)
        return previous_txn

    now = datetime.now(timezone.utc).isoformat()
    lock_result = await db.payment_transactions.find_one_and_update(
        {
            "id": previous_transaction_id,
            "$or": [
                {"refund_status": {"$exists": False}},
                {"refund_status": None},
                {"refund_status": {"$nin": ["processing", "refunded"]}},
            ],
        },
        {"$set": {
            "refund_status": "processing",
            "refund_requested_at": now,
            "refund_amount": refund_amount,
            "updated_at": now,
        }},
        return_document=ReturnDocument.BEFORE,
    )
    if not lock_result:
        return previous_txn

    try:
        refund = await asyncio.to_thread(
            stripe.Refund.create,
            payment_intent=payment_intent_id,
            amount=refund_amount,
            reason="requested_by_customer",
            metadata={
                "upgrade_from_transaction_id": previous_transaction_id,
                "upgrade_to_plan": upgraded_plan,
                "upgrade_to_transaction_id": current_transaction.get("id") or "",
            },
        )
    except Exception as exc:
        logger.exception("Failed to refund previous plan transaction %s", previous_transaction_id)
        await db.payment_transactions.update_one(
            {"id": previous_transaction_id},
            {"$set": {
                "refund_status": "failed",
                "refund_error": str(exc),
                "updated_at": datetime.now(timezone.utc).isoformat(),
            }}
        )
        return previous_txn

    await db.payment_transactions.update_one(
        {"id": previous_transaction_id},
        {"$set": {
            "payment_status": "refunded",
            "status": "refunded",
            "refund_status": "refunded",
            "refund_processed_at": datetime.now(timezone.utc).isoformat(),
            "refund_amount": getattr(refund, "amount", refund_amount),
            "refund_currency": getattr(refund, "currency", previous_txn.get("currency") or "usd"),
            "refund_id": getattr(refund, "id", None),
            "refund_payment_intent": payment_intent_id,
            "updated_at": datetime.now(timezone.utc).isoformat(),
        }}
    )
    current_transaction_id = (current_transaction.get("id") or "").strip()
    if current_transaction_id:
        await db.payment_transactions.update_one(
            {"id": current_transaction_id},
            {"$set": {
                "upgrade_refund_status": "refunded",
                "upgrade_refund_amount": getattr(refund, "amount", refund_amount),
                "upgrade_refunded_transaction_id": previous_transaction_id,
                "updated_at": datetime.now(timezone.utc).isoformat(),
            }}
        )
    return {
        **previous_txn,
        "refund_status": "refunded",
        "refund_amount": getattr(refund, "amount", refund_amount),
        "refund_id": getattr(refund, "id", None),
        "refund_payment_intent": payment_intent_id,
    }


async def cancel_paid_subscription_for_user(user: dict, admin: dict, reason: Optional[str] = None) -> dict:
    current_subscription = await get_active_paid_subscription(user)
    if not current_subscription:
        raise HTTPException(status_code=400, detail="This user does not have an active paid subscription")

    subscription_id = (current_subscription.get("subscription_id") or "").strip() or await get_checkout_session_subscription_id(current_subscription.get("session_id"))
    if not subscription_id:
        raise HTTPException(status_code=400, detail="Unable to locate the Stripe subscription to cancel")

    canceled_at = datetime.now(timezone.utc).isoformat()
    cancel_reason = (reason or "").strip() or "Canceled by admin"

    if STRIPE_API_KEY:
        try:
            await asyncio.to_thread(stripe.Subscription.delete, subscription_id)
        except Exception as exc:
            logger.exception("Failed to cancel Stripe subscription %s for user %s", subscription_id, user.get("email"))
            raise HTTPException(status_code=502, detail=f"Stripe cancellation failed: {exc}") from exc

    user_record_id = resolve_user_record_id(user.get("_id"))
    await db.users.update_one(
        {"_id": user_record_id},
        {"$set": {
            "plan": "artist",
            "subscription_status": "canceled",
            "subscription_canceled_at": canceled_at,
            "subscription_canceled_reason": cancel_reason,
            "subscription_canceled_by": admin.get("_id"),
            "subscription_cancel_at_period_end": False,
            "subscription_current_period_end": None,
            "team_access_enabled": False if user.get("plan") in SELF_SERVE_PAID_PLANS else user.get("team_access_enabled", False),
            "updated_at": canceled_at,
        }},
    )

    txn_id = (current_subscription.get("id") or "").strip()
    if txn_id:
        await db.payment_transactions.update_one(
            {"id": txn_id},
            {"$set": {
                "subscription_status": "canceled",
                "subscription_canceled_at": canceled_at,
                "subscription_canceled_reason": cancel_reason,
                "subscription_canceled_by": admin.get("_id"),
                "subscription_cancel_at_period_end": False,
                "subscription_current_period_end": None,
                "updated_at": canceled_at,
            }},
        )

    return {
        "subscription_id": subscription_id,
        "canceled_at": canceled_at,
        "reason": cancel_reason,
        "previous_plan": current_subscription.get("plan"),
    }


async def send_trial_offer_email(*, to_email: str, user_name: Optional[str], plan: str, billing_url: str, expires_at: Optional[str]) -> Optional[dict]:
    plan_label = plan.title()
    safe_name = escape(user_name or "there")
    safe_url = escape(billing_url)
    safe_expires = escape(expires_at or "soon")
    html = f"""
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 640px; margin: 0 auto; background: #0a0a0a; padding: 32px; border-radius: 12px;">
        <h2 style="color: #ffffff; margin: 0 0 12px 0; font-size: 22px;">You have been preselected for a free trial</h2>
        <p style="color: #9ca3af; font-size: 15px; line-height: 1.6; margin: 0 0 20px 0;">
            Hi {safe_name}, your account has been selected for a 7-day free {escape(plan_label)} trial.
            Open Billing Center to review the offer, dismiss it for today, or start the checkout flow when you are ready.
        </p>
        <div style="background: #111111; border: 1px solid #222222; border-radius: 10px; padding: 20px; margin-bottom: 20px;">
            <p style="color: #ffffff; margin: 0 0 8px 0; font-size: 14px; font-weight: 600;">Trial details</p>
            <p style="color: #9ca3af; margin: 0; font-size: 14px;">Plan: {escape(plan_label)}</p>
            <p style="color: #9ca3af; margin: 6px 0 0 0; font-size: 14px;">Offer window ends: {safe_expires}</p>
        </div>
        <div style="text-align: center; margin: 24px 0;">
            <a href="{safe_url}" style="display:inline-block;background:#0070f3;color:#ffffff;text-decoration:none;padding:14px 22px;border-radius:8px;font-weight:600;">
                Open Billing Center
            </a>
        </div>
        <p style="color: #9ca3af; text-align: center; font-size: 13px; margin: 0;">
            If this was unexpected, you can ignore the email or dismiss the notice from your dashboard.
        </p>
    </div>
    """
    subject = f"You have been preselected for a {TRIAL_OFFER_DAYS}-day free {plan_label} trial"
    return await send_notification_email(to_email, subject, html)


def render_trial_status_email_html(*, heading: str, body: str, plan: str, billing_url: str, trial_ends_at: Optional[str], cta_label: str, helper_text: str) -> str:
    plan_label = plan.title()
    safe_url = escape(billing_url)
    safe_plan = escape(plan_label)
    safe_trial_ends = escape(trial_ends_at or "soon")
    safe_body = body.replace("\n", " ").strip()
    safe_helper = helper_text.replace("\n", " ").strip()
    return f"""
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 640px; margin: 0 auto; background: #0a0a0a; padding: 32px; border-radius: 12px;">
        <h2 style="color: #ffffff; margin: 0 0 12px 0; font-size: 22px;">{escape(heading)}</h2>
        <p style="color: #9ca3af; font-size: 15px; line-height: 1.6; margin: 0 0 20px 0;">{safe_body}</p>
        <div style="background: #111111; border: 1px solid #222222; border-radius: 10px; padding: 20px; margin-bottom: 20px;">
            <p style="color: #ffffff; margin: 0 0 8px 0; font-size: 14px; font-weight: 600;">Trial details</p>
            <p style="color: #9ca3af; margin: 0; font-size: 14px;">Plan: {safe_plan}</p>
            <p style="color: #9ca3af; margin: 6px 0 0 0; font-size: 14px;">Trial ends: {safe_trial_ends}</p>
        </div>
        <div style="text-align: center; margin: 24px 0;">
            <a href="{safe_url}" style="display:inline-block;background:#0070f3;color:#ffffff;text-decoration:none;padding:14px 22px;border-radius:8px;font-weight:600;">
                {escape(cta_label)}
            </a>
        </div>
        <p style="color: #9ca3af; text-align: center; font-size: 13px; margin: 0;">{safe_helper}</p>
    </div>
    """


async def send_trial_activated_email(*, to_email: str, user_name: Optional[str], plan: str, billing_url: str, trial_ends_at: Optional[str]) -> Optional[dict]:
    plan_label = plan.title()
    safe_name = escape(user_name or "there")
    html = render_trial_status_email_html(
        heading="Your free trial is active",
        body=(
            f"Hi {safe_name}, your {plan_label} free trial has been activated. "
            "You can review the plan, manage the subscription, or make changes from Billing Center."
        ),
        plan=plan_label,
        billing_url=billing_url,
        trial_ends_at=trial_ends_at or "soon",
        cta_label="Open Billing Center",
        helper_text="We’ll keep you posted before the trial converts to a paid subscription.",
    )
    subject = f"Your free {plan_label} trial is active"
    return await send_notification_email(to_email, subject, html)


async def send_trial_reminder_email(*, to_email: str, user_name: Optional[str], plan: str, billing_url: str, trial_ends_at: Optional[str], days_left: int) -> Optional[dict]:
    plan_label = plan.title()
    safe_name = escape(user_name or "there")
    day_label = "day" if days_left == 1 else "days"
    html = render_trial_status_email_html(
        heading=f"Your free trial ends in {days_left} {day_label}",
        body=(
            f"Hi {safe_name}, your {plan_label} free trial is ending soon. "
            f"Billing will resume in about {days_left} {day_label} unless you change or cancel your plan."
        ),
        plan=plan_label,
        billing_url=billing_url,
        trial_ends_at=trial_ends_at or "soon",
        cta_label="Review Billing",
        helper_text="If you want to change plan before billing, Billing Center has the upgrade, downgrade, and cancel controls.",
    )
    subject = f"Your free {plan_label} trial ends in {days_left} {day_label}"
    return await send_notification_email(to_email, subject, html)


async def send_trial_activation_email_for_transaction(transaction: dict) -> Optional[dict]:
    txn_id = (transaction.get("id") or "").strip()
    if not txn_id:
        return None

    now = datetime.now(timezone.utc).isoformat()
    locked_transaction = await db.payment_transactions.find_one_and_update(
        {
            "id": txn_id,
            "$or": [
                {"trial_activation_email_status": {"$exists": False}},
                {"trial_activation_email_status": None},
                {"trial_activation_email_status": {"$in": ["failed"]}},
            ],
        },
        {"$set": {
            "trial_activation_email_status": "processing",
            "trial_activation_email_attempted_at": now,
            "updated_at": now,
        }},
        return_document=ReturnDocument.BEFORE,
    )
    if not locked_transaction:
        return None

    recipient_email = (locked_transaction.get("user_email") or transaction.get("user_email") or "").strip()
    user_id = (locked_transaction.get("user_id") or transaction.get("user_id") or "").strip()
    user_name = None
    trial_ends_at = None
    if user_id:
        try:
            user_record = await db.users.find_one(
                {"_id": resolve_user_record_id(user_id)},
                {"_id": 0, "name": 1, "artist_name": 1, "label_name": 1, "subscription_current_period_end": 1},
            )
            if user_record:
                user_name = (user_record.get("name") or user_record.get("artist_name") or user_record.get("label_name") or "").strip() or None
                trial_ends_at = (user_record.get("subscription_current_period_end") or "").strip() or None
                recipient_email = recipient_email or (user_record.get("email") or "").strip()
        except Exception:
            pass

    if not recipient_email:
        await db.payment_transactions.update_one(
            {"id": txn_id},
            {"$set": {
                "trial_activation_email_status": "failed",
                "trial_activation_email_error": "Missing recipient email",
                "updated_at": now,
            }},
        )
        return None

    plan = (locked_transaction.get("trial_offer_plan") or locked_transaction.get("plan") or transaction.get("trial_offer_plan") or transaction.get("plan") or "label").strip().lower()
    billing_url = f"{FRONTEND_URL}/billing"
    subject_result = None
    try:
        subject_result = await send_trial_activated_email(
            to_email=recipient_email,
            user_name=user_name,
            plan=plan,
            billing_url=billing_url,
            trial_ends_at=trial_ends_at,
        )
    except Exception as exc:
        await db.payment_transactions.update_one(
            {"id": txn_id},
            {"$set": {
                "trial_activation_email_status": "failed",
                "trial_activation_email_error": str(exc),
                "updated_at": datetime.now(timezone.utc).isoformat(),
            }},
        )
        logger.exception("Failed to send trial activation email for %s", txn_id)
        return None

    if not subject_result:
        await db.payment_transactions.update_one(
            {"id": txn_id},
            {"$set": {
                "trial_activation_email_status": "failed",
                "trial_activation_email_error": "Email delivery not configured or failed",
                "updated_at": datetime.now(timezone.utc).isoformat(),
            }},
        )
        return None

    await db.payment_transactions.update_one(
        {"id": txn_id},
        {"$set": {
            "trial_activation_email_status": "sent",
            "trial_activation_email_sent_at": datetime.now(timezone.utc).isoformat(),
            "trial_activation_email_error": None,
            "updated_at": datetime.now(timezone.utc).isoformat(),
        }},
    )
    return subject_result


async def send_trial_reminder_email_for_user(user: dict, *, days_left: int) -> Optional[dict]:
    user_id = str(user.get("_id") or "").strip()
    if not user_id:
        return None

    now = datetime.now(timezone.utc).isoformat()
    locked_user = await db.users.find_one_and_update(
        {
            "_id": resolve_user_record_id(user_id),
            "$or": [
                {"trial_reminder_email_status": {"$exists": False}},
                {"trial_reminder_email_status": None},
                {"trial_reminder_email_status": {"$in": ["failed"]}},
            ],
        },
        {"$set": {
            "trial_reminder_email_status": "processing",
            "trial_reminder_email_attempted_at": now,
            "updated_at": now,
        }},
        return_document=ReturnDocument.BEFORE,
    )
    if not locked_user:
        return None

    recipient_email = (locked_user.get("email") or "").strip()
    user_name = (locked_user.get("name") or locked_user.get("artist_name") or locked_user.get("label_name") or "").strip() or None
    plan = (locked_user.get("subscription_plan") or locked_user.get("active_paid_plan") or locked_user.get("plan") or "").strip().lower()
    trial_ends_at = (locked_user.get("subscription_current_period_end") or "").strip() or None

    if not recipient_email or not trial_ends_at:
        await db.users.update_one(
            {"_id": resolve_user_record_id(user_id)},
            {"$set": {
                "trial_reminder_email_status": "failed",
                "trial_reminder_email_error": "Missing recipient email or trial end date",
                "updated_at": now,
            }},
        )
        return None

    try:
        email_result = await send_trial_reminder_email(
            to_email=recipient_email,
            user_name=user_name,
            plan=plan or "trial",
            billing_url=f"{FRONTEND_URL}/billing",
            trial_ends_at=trial_ends_at,
            days_left=days_left,
        )
    except Exception as exc:
        await db.users.update_one(
            {"_id": resolve_user_record_id(user_id)},
            {"$set": {
                "trial_reminder_email_status": "failed",
                "trial_reminder_email_error": str(exc),
                "updated_at": datetime.now(timezone.utc).isoformat(),
            }},
        )
        logger.exception("Failed to send trial reminder email for %s", user_id)
        return None

    if not email_result:
        await db.users.update_one(
            {"_id": resolve_user_record_id(user_id)},
            {"$set": {
                "trial_reminder_email_status": "failed",
                "trial_reminder_email_error": "Email delivery not configured or failed",
                "updated_at": datetime.now(timezone.utc).isoformat(),
            }},
        )
        return None

    sent_at = datetime.now(timezone.utc).isoformat()
    await db.users.update_one(
        {"_id": resolve_user_record_id(user_id)},
        {"$set": {
            "trial_reminder_email_status": "sent",
            "trial_reminder_email_sent_at": sent_at,
            "trial_reminder_email_days_left": days_left,
            "trial_reminder_email_error": None,
            "updated_at": sent_at,
        }},
    )
    return email_result


async def grant_trial_offer_for_user(user: dict, admin: dict, *, plan: str, days: int = TRIAL_OFFER_DAYS) -> dict:
    normalized_plan = (plan or "").strip().lower()
    if normalized_plan not in SELF_SERVE_PAID_PLANS:
        raise HTTPException(status_code=400, detail="Trial offers can only be granted for Artist+, Growth, or Label plans")

    current_subscription = await get_active_paid_subscription(user)
    if current_subscription:
        raise HTTPException(status_code=400, detail="This account already has an active paid subscription")

    grant_days = max(1, min(int(days or TRIAL_OFFER_DAYS), 30))
    now_dt = datetime.now(timezone.utc)
    now = now_dt.isoformat()
    expires_at = (now_dt + timedelta(days=grant_days)).isoformat()
    update_fields = {
        "trial_offer_status": "preselected",
        "trial_offer_plan": normalized_plan,
        "trial_offer_granted_at": now,
        "trial_offer_granted_by": str(admin.get("_id") or ""),
        "trial_offer_expires_at": expires_at,
        "trial_offer_dismissed_for_date": None,
        "trial_offer_dismissed_at": None,
        "trial_offer_revoked_at": None,
        "trial_offer_revoked_by": None,
        "trial_offer_claimed_at": None,
        "updated_at": now,
    }
    user_record_id = resolve_user_record_id(user.get("_id"))
    await db.users.update_one({"_id": user_record_id}, {"$set": update_fields})

    billing_url = f"{FRONTEND_URL}/billing"
    email_result = None
    if user.get("email"):
        email_result = await send_trial_offer_email(
            to_email=user["email"],
            user_name=user.get("name") or user.get("artist_name") or user.get("label_name"),
            plan=normalized_plan,
            billing_url=billing_url,
            expires_at=expires_at,
        )

    return {
        "trial_offer_status": "preselected",
        "trial_offer_plan": normalized_plan,
        "trial_offer_granted_at": now,
        "trial_offer_expires_at": expires_at,
        "email_sent": bool(email_result),
    }


async def revoke_trial_offer_for_user(user: dict, admin: dict, reason: Optional[str] = None) -> dict:
    now = datetime.now(timezone.utc).isoformat()
    update_fields = {
        "trial_offer_status": "revoked",
        "trial_offer_plan": None,
        "trial_offer_granted_at": None,
        "trial_offer_granted_by": None,
        "trial_offer_expires_at": None,
        "trial_offer_dismissed_for_date": None,
        "trial_offer_dismissed_at": None,
        "trial_offer_revoked_at": now,
        "trial_offer_revoked_by": str(admin.get("_id") or ""),
        "trial_offer_revoked_reason": (reason or "").strip() or "Revoked by admin",
        "updated_at": now,
    }
    user_record_id = resolve_user_record_id(user.get("_id"))
    await db.users.update_one({"_id": user_record_id}, {"$set": update_fields})
    return {
        "trial_offer_status": "revoked",
        "revoked_at": now,
        "reason": update_fields["trial_offer_revoked_reason"],
    }


async def cancel_paid_subscription_at_period_end_for_user(user: dict, reason: Optional[str] = None) -> dict:
    current_subscription = await get_active_paid_subscription(user)
    if not current_subscription:
        raise HTTPException(status_code=400, detail="This user does not have an active paid subscription")

    plan = (current_subscription.get("plan") or "").strip().lower()
    if plan not in SELF_SERVE_PAID_PLANS:
        raise HTTPException(status_code=400, detail="This plan can only be canceled from the admin billing center")

    subscription_id = (current_subscription.get("subscription_id") or "").strip() or await get_checkout_session_subscription_id(current_subscription.get("session_id"))
    if not subscription_id:
        raise HTTPException(status_code=400, detail="Unable to locate the Stripe subscription to cancel")

    if not STRIPE_API_KEY:
        raise HTTPException(status_code=500, detail="Stripe is not configured")

    try:
        subscription = await asyncio.to_thread(stripe.Subscription.modify, subscription_id, cancel_at_period_end=True)
    except Exception as exc:
        logger.exception("Failed to schedule Stripe subscription cancellation %s for user %s", subscription_id, user.get("email"))
        raise HTTPException(status_code=502, detail=f"Stripe cancellation failed: {exc}") from exc

    canceled_at = parse_stripe_timestamp(getattr(subscription, "canceled_at", None))
    current_period_end = parse_stripe_timestamp(getattr(subscription, "current_period_end", None))
    subscription_status = (getattr(subscription, "status", None) or current_subscription.get("subscription_status") or "active").strip().lower()
    cancel_reason = (reason or "").strip() or "Canceled by user from account settings"

    await update_billing_state_from_stripe_status(
        user_id=str(user.get("_id") or ""),
        txn=current_subscription,
        event_type="customer.subscription.updated",
        stripe_status=subscription_status,
        cancel_at_period_end=True,
        current_period_end=current_period_end,
        canceled_at=canceled_at,
        payment_status=current_subscription.get("payment_status"),
    )

    user_record_id = resolve_user_record_id(user.get("_id"))
    await db.users.update_one(
        {"_id": user_record_id},
        {"$set": {
            "subscription_status": "canceling",
            "subscription_canceled_at": None,
            "subscription_canceled_reason": cancel_reason,
            "subscription_canceled_by": user.get("_id"),
            "subscription_cancel_at_period_end": True,
            "subscription_current_period_end": current_period_end.isoformat() if current_period_end else user.get("subscription_current_period_end"),
            "updated_at": datetime.now(timezone.utc).isoformat(),
        }},
    )

    return {
        "subscription_id": subscription_id,
        "canceled_at": canceled_at.isoformat() if canceled_at else None,
        "reason": cancel_reason,
        "current_period_end": current_period_end.isoformat() if current_period_end else None,
        "previous_plan": plan,
    }


def has_branding_access(user: dict) -> bool:
    plan = get_user_plan(user)
    if plan not in BRANDING_ENABLED_PLANS:
        return False
    if plan in SELF_SERVE_PAID_PLANS:
        return bool(user.get("has_paid_subscription") and user.get("active_paid_plan") == plan)
    return True


ADMIN_PANEL_ROLE_ACCESS = {
    "queue": {"owner", "admin", "qc_officer"},
    "release_manager": {"owner", "admin", "qc_officer"},
    "takedowns": {"owner", "admin", "qc_officer"},
    "partners": {"owner", "admin"},
    "careers": {"owner", "admin"},
    "tickets": {"owner", "admin", "support_agent"},
    "users": {"owner", "admin"},
    "export": {"owner", "admin", "qc_officer"},
    "bank": {"owner", "admin"},
    "special_access": {"owner", "admin", "qc_officer"},
    "lyrics": {"owner", "admin", "qc_officer"},
    "staff": {"owner"},
    "marketing": {"owner", "admin"},
    "compliance": {"owner", "admin"},
    "affiliates": {"owner"},
    "content_id": {"owner", "cao", "cco", "admin", "qc_officer", "support_agent"},
}


def require_admin_panel_access(user: dict, panel: str) -> None:
    allowed_roles = ADMIN_PANEL_ROLE_ACCESS.get(panel, set())
    if user.get("role") not in allowed_roles:
        raise HTTPException(status_code=403, detail="Admin access required")


def classify_release_admin_bucket(owner: dict, release: dict) -> tuple[str, str]:
    plan = (owner.get("plan") or "").strip().lower()
    role = (owner.get("role") or "").strip().lower()
    if plan == "manager" or release.get("assigned_artist_name"):
        title = owner.get("label_name") or owner.get("name") or owner.get("email") or "Artist+ Account"
        return "manager_managed", title
    if plan in {"label", "enterprise", "partner"} or role in {"label_owner", "label_manager"} or owner.get("label_name"):
        title = owner.get("label_name") or owner.get("name") or owner.get("email") or "Label Account"
        return "label_accounts", title
    title = owner.get("artist_name") or owner.get("name") or owner.get("email") or "Artist Account"
    return "artist_accounts", title

# Pydantic Models
class UserRegister(BaseModel):
    email: EmailStr
    password: str
    name: str
    role: str = "artist"
    agreement_version_accepted: Optional[int] = 3
    dob: Optional[str] = None
    guardian_name: Optional[str] = None
    guardian_agreement: Optional[bool] = False
    agreement_version: Optional[str] = None

class UserLogin(BaseModel):
    email: EmailStr
    password: str

class UserResponse(BaseModel):
    id: str
    email: str
    name: str
    role: str
    power_level: int = 0
    seat_title: Optional[str] = None
    seat_department: Optional[str] = None
    seat_status: Optional[str] = None
    label_name: Optional[str] = None
    artist_name: Optional[str] = None
    legal_name: Optional[str] = None
    plan: Optional[str] = None
    onboarding_complete: bool = False
    team_id: Optional[str] = None
    team_access_enabled: bool = False
    enterprise_portal_enabled: bool = False
    enterprise_access_enabled: bool = False
    enterprise_partner: bool = False
    compliance_status: str = "PENDING"
    agreement_version_accepted: Optional[int] = 3
    w9_uploaded: bool = False
    w9_verified: bool = False
    created_at: str

class OnboardingPlan(BaseModel):
    plan: str  # artist, label

class OnboardingProfile(BaseModel):
    legal_name: str
    artist_name: str
    label_name: Optional[str] = None


class UserProfileUpdate(BaseModel):
    legal_name: Optional[str] = None
    artist_name: Optional[str] = None
    label_name: Optional[str] = None


class ComplianceVerificationUpdate(BaseModel):
    w9_verified: bool


class ComplianceUploadResponse(BaseModel):
    message: str
    uploaded: bool
    file_path: str
    compliance_status: str = "PENDING"


class AgreementAcceptanceResponse(BaseModel):
    message: str
    agreement_version_accepted: int = 3


def has_uploaded_w9(user: dict) -> bool:
    return bool(
        user.get("w9_uploaded")
        or user.get("w9_status") == "uploaded"
        or user.get("tax_form_uploaded")
        or user.get("tax_form_status") == "uploaded"
        or user.get("w9_document_path")
        or user.get("tax_form_path")
    )


def get_compliance_status(user: dict) -> str:
    status = (user.get("compliance_status") or "").strip().upper()
    if status in {"PENDING", "VERIFIED"}:
        return status
    if is_w9_verified(user):
        return "VERIFIED"
    return "PENDING"


def is_w9_verified(user: dict) -> bool:
    return bool(user.get("w9_verified"))


def get_agreement_version_accepted(user: dict) -> int:
    try:
        value = int(user.get("agreement_version_accepted") or 0)
    except (TypeError, ValueError):
        value = 0
    return max(0, value)


def agreement_is_accepted(user: dict) -> bool:
    return get_agreement_version_accepted(user) >= 3


def parse_iso_date(value: Optional[str]) -> Optional[datetime]:
    if not value:
        return None
    try:
        parsed = datetime.fromisoformat(value)
        return parsed
    except ValueError:
        return None


def calculate_age(dob_value: Optional[str]) -> Optional[int]:
    parsed = parse_iso_date(dob_value)
    if not parsed:
        return None
    today = datetime.now(timezone.utc).date()
    birth_date = parsed.date()
    years = today.year - birth_date.year - ((today.month, today.day) < (birth_date.month, birth_date.day))
    return years


def normalize_tier_title(value: Optional[str]) -> str:
    normalized = (value or "").strip()
    if not normalized:
        return ""
    letters = "".join(re.findall(r"[A-Za-z]", normalized))
    if len(letters) >= 5 and letters == letters.upper() and letters != letters.lower():
        raise HTTPException(status_code=400, detail="Song title cannot be written in all caps")
    return normalized


def require_verified_tax_form(user: dict) -> None:
    if get_compliance_status(user) != "VERIFIED":
        raise HTTPException(status_code=403, detail="Tax compliance required")


def require_agreement_version_accepted(user: dict) -> None:
    if not agreement_is_accepted(user):
        raise HTTPException(status_code=403, detail="Agreement acceptance required")


def validate_compliance_upload(file: UploadFile) -> str:
    filename = (file.filename or "").strip().lower()
    extension = Path(filename).suffix.lower()
    if extension not in {".pdf", ".jpg", ".jpeg", ".png"}:
        raise HTTPException(status_code=400, detail="Compliance upload must be a PDF, JPG, or PNG file")
    content_type = (file.content_type or "").lower()
    if extension == ".pdf" and content_type not in {"application/pdf", "application/x-pdf", "application/octet-stream"}:
        raise HTTPException(status_code=400, detail="Compliance upload must be a PDF file")
    if extension in {".jpg", ".jpeg"} and content_type not in {"image/jpeg", "image/jpg", "application/octet-stream"}:
        raise HTTPException(status_code=400, detail="Compliance upload must be a JPG file")
    if extension == ".png" and content_type not in {"image/png", "application/octet-stream"}:
        raise HTTPException(status_code=400, detail="Compliance upload must be a PNG file")
    return extension


def get_compliance_encryption_secret() -> str:
    return os.environ.get("COMPLIANCE_FILE_ENCRYPTION_SECRET", "").strip() or get_jwt_secret()


def get_compliance_encryption_key() -> bytes:
    return hashlib.sha256(get_compliance_encryption_secret().encode("utf-8")).digest()


def encrypt_compliance_document(contents: bytes) -> bytes:
    nonce = secrets.token_bytes(COMPLIANCE_FILE_NONCE_SIZE)
    ciphertext = AESGCM(get_compliance_encryption_key()).encrypt(nonce, contents, None)
    return COMPLIANCE_FILE_ENCRYPTION_MAGIC + nonce + ciphertext


def is_encrypted_compliance_document(contents: bytes) -> bool:
    return contents.startswith(COMPLIANCE_FILE_ENCRYPTION_MAGIC)


def decrypt_compliance_document(contents: bytes) -> bytes:
    if not is_encrypted_compliance_document(contents):
        return contents
    prefix_len = len(COMPLIANCE_FILE_ENCRYPTION_MAGIC)
    nonce = contents[prefix_len:prefix_len + COMPLIANCE_FILE_NONCE_SIZE]
    ciphertext = contents[prefix_len + COMPLIANCE_FILE_NONCE_SIZE:]
    return AESGCM(get_compliance_encryption_key()).decrypt(nonce, ciphertext, None)


def build_compliance_storage_path(stored_name: str) -> Path:
    return COMPLIANCE_UPLOAD_DIR / f"{stored_name}.enc"


def resolve_compliance_document_path(user: dict) -> Optional[Path]:
    stored_path = (user.get("compliance_document_path") or user.get("w9_document_path") or "").strip()
    if not stored_path:
        return None
    if stored_path.startswith("gdrive://"):
        return None
    candidate = Path(stored_path)
    if candidate.is_absolute():
        return candidate
    if stored_path.startswith("secure_docs/"):
        return Path(stored_path)
    if stored_path.startswith("uploads/"):
        return UPLOADS_ROOT / stored_path.removeprefix("uploads/")
    return SECURE_DOCS_ROOT / candidate


def get_compliance_drive_file_id(user: dict) -> Optional[str]:
    stored = (user.get("compliance_drive_file_id") or user.get("w9_drive_file_id") or "").strip()
    if stored:
        return stored
    stored_path = (user.get("compliance_document_path") or user.get("w9_document_path") or "").strip()
    if stored_path.startswith("gdrive://"):
        return stored_path.removeprefix("gdrive://").strip() or None
    return None


def get_compliance_drive_folder_id(user: dict) -> Optional[str]:
    stored = (user.get("compliance_drive_folder_id") or user.get("w9_drive_folder_id") or "").strip()
    return stored or None


def resolve_user_record_id(user_id):
    raw_id = user_id
    if isinstance(raw_id, ObjectId):
        return raw_id
    text_id = str(raw_id or "").strip()
    if ObjectId.is_valid(text_id):
        return ObjectId(text_id)
    return text_id


def resolve_label_finance_owner_id(user: dict):
    team_owner_id = get_effective_team_id(user) or user.get("_id")
    return resolve_user_record_id(team_owner_id)


async def log_compliance_event(*, admin_user: dict, artist_user: dict, action: str, occurred_at: datetime) -> None:
    admin_name = (admin_user.get("name") or admin_user.get("email") or "Admin").strip()
    artist_name = (
        artist_user.get("artist_name")
        or artist_user.get("name")
        or artist_user.get("legal_name")
        or artist_user.get("email")
        or "Artist"
    ).strip()
    event_message = f"{admin_name} {action} {artist_name} on {occurred_at.strftime('%B %d, %Y')}"
    await db.compliance_events.insert_one(
        {
            "type": "tax_form_verification",
            "action": action,
            "message": event_message,
            "admin_user_id": str(admin_user.get("_id") or ""),
            "admin_user_name": admin_name,
            "artist_user_id": str(artist_user.get("_id") or ""),
            "artist_name": artist_name,
            "occurred_at": occurred_at.isoformat(),
            "created_at": datetime.now(timezone.utc).isoformat(),
        }
    )
    logger.info(event_message)


async def log_audit_event(
    *,
    actor_user: dict,
    action: str,
    subject: str,
    note: Optional[str] = None,
    department: Optional[str] = None,
    occurred_at: Optional[datetime] = None,
) -> None:
    audit_logs = getattr(db, "audit_logs", None)
    if audit_logs is None:
        return

    occurred = occurred_at or datetime.now(timezone.utc)
    actor_name = (actor_user.get("name") or actor_user.get("email") or "System").strip()
    seat_title = get_user_seat_title(actor_user)
    department_name = department or get_user_seat_department(actor_user)
    log_line = f"[{occurred.strftime('%H:%M')}] [{actor_name} - {seat_title}] | {action.upper()} | {subject}"
    if note:
        log_line = f"{log_line} | Note: {note}"
    await audit_logs.insert_one(
            {
            "id": str(uuid.uuid4()),
            "occurred_at": occurred.isoformat(),
            "actor_user_id": str(actor_user.get("_id") or ""),
            "actor_name": actor_name,
            "seat_title": seat_title,
            "power_level": get_user_power_level(actor_user),
            "department": department_name,
            "action": action.upper(),
            "subject": subject,
            "note": note,
            "log_line": log_line,
            "created_at": datetime.now(timezone.utc).isoformat(),
        }
    )
    logger.info(log_line)


YOUTUBE_RESOLUTION_STATUS_LABELS = {
    "CLEARING": "Clearing",
    "WHITELISTED": "Whitelisted",
    "DISPUTE_RESOLVED": "Dispute Resolved",
}

YOUTUBE_RESOLUTION_TYPE_LABELS = {
    "whitelist": "Whitelist Request",
    "dispute": "Dispute",
}

YOUTUBE_CONTENT_ID_PARTNER_EMAIL = (os.environ.get("YOUTUBE_CONTENT_ID_PARTNER_EMAIL") or "").strip() or None
YOUTUBE_CONTENT_ID_PARTNER_WEBHOOK = (os.environ.get("YOUTUBE_CONTENT_ID_PARTNER_WEBHOOK") or "").strip() or None


def normalize_youtube_resolution_status(value: Optional[str], default: str = "CLEARING") -> str:
    normalized = (value or default).strip().upper().replace(" ", "_")
    if normalized == "RESOLVED":
        return "DISPUTE_RESOLVED"
    return normalized if normalized in YOUTUBE_RESOLUTION_STATUS_LABELS else default


def normalize_youtube_resolution_type(value: Optional[str]) -> str:
    normalized = (value or "").strip().lower()
    return normalized if normalized in YOUTUBE_RESOLUTION_TYPE_LABELS else "dispute"


def get_youtube_resolution_status_label(status: Optional[str]) -> str:
    normalized = normalize_youtube_resolution_status(status)
    return YOUTUBE_RESOLUTION_STATUS_LABELS.get(normalized, "Clearing")


async def _resolve_release_details_for_content_id(release_id: Optional[str]) -> tuple[Optional[dict], Optional[dict]]:
    if not release_id:
        return None, None

    release = await db.releases.find_one({"id": release_id}, {"_id": 0})
    if not release:
        return None, None

    owner = None
    owner_id = release.get("user_id")
    if owner_id:
        try:
            owner = await db.users.find_one({"_id": ObjectId(owner_id)}, {"password_hash": 0})
        except Exception:
            owner = None

    return release, owner


def serialize_youtube_resolution_case(case_doc: dict) -> dict:
    release = case_doc.get("release") or {}
    return {
        "id": case_doc.get("id"),
        "type": case_doc.get("type"),
        "type_label": YOUTUBE_RESOLUTION_TYPE_LABELS.get((case_doc.get("type") or "").strip().lower(), "Dispute"),
        "status": case_doc.get("status") or "CLEARING",
        "status_label": get_youtube_resolution_status_label(case_doc.get("status")),
        "channel_url": case_doc.get("channel_url"),
        "video_url": case_doc.get("video_url"),
        "claim_id": case_doc.get("claim_id"),
        "processing_target": case_doc.get("processing_target"),
        "notes": case_doc.get("notes"),
        "release_id": case_doc.get("release_id"),
        "release_title": case_doc.get("release_title") or release.get("title"),
        "release_of_claim_generated_at": case_doc.get("release_of_claim_generated_at"),
        "release_of_claim_generated_by": case_doc.get("release_of_claim_generated_by"),
        "resolved_at": case_doc.get("resolved_at"),
        "resolved_by_name": case_doc.get("resolved_by_name"),
        "resolved_by_email": case_doc.get("resolved_by_email"),
        "resolution_notes": case_doc.get("resolution_notes"),
        "label_name": case_doc.get("label_name"),
        "label_email": case_doc.get("label_email"),
        "created_by_name": case_doc.get("created_by_name"),
        "created_by_email": case_doc.get("created_by_email"),
        "created_at": case_doc.get("created_at"),
        "updated_at": case_doc.get("updated_at"),
        "release": {
            "id": release.get("id"),
            "title": release.get("title"),
            "artist_name": release.get("artist_name"),
            "label_name": release.get("label_name"),
            "owner_name": release.get("owner_name"),
            "owner_email": release.get("owner_email"),
        } if release else None,
    }


def render_youtube_release_packet(case_doc: dict) -> dict:
    release = case_doc.get("release") or {}
    release_title = (release.get("title") or case_doc.get("release_title") or "Untitled release").strip()
    owner_name = (release.get("owner_name") or case_doc.get("label_name") or release.get("label_name") or "The Record Base label").strip()
    owner_email = (release.get("owner_email") or case_doc.get("label_email") or "").strip()
    channel_url = (case_doc.get("channel_url") or "").strip()
    video_url = (case_doc.get("video_url") or "").strip()
    claim_id = (case_doc.get("claim_id") or "").strip()
    body_lines = [
        "Hello YouTube Rights Team,",
        "",
        "Please release the claim for the following content:",
        f"Release: {release_title}",
        f"Claim ID: {claim_id or 'N/A'}",
        f"Claimed Video: {video_url or 'N/A'}",
        f"Whitelisted Channel: {channel_url or 'N/A'}",
        f"Label/Owner: {owner_name}",
    ]
    if owner_email:
        body_lines.append(f"Contact Email: {owner_email}")
    body_lines.extend([
        "",
        "The Record Base Compliance Team has reviewed this case and approved the claim release.",
        "",
        "Thank you,",
        "The Record Base Compliance Team",
    ])
    body = "\n".join(body_lines)
    subject = f"Release of Claim - {release_title}"
    return {
        "subject": subject,
        "body": body,
        "mailto_url": f"mailto:copyright@youtube.com?subject={quote_plus(subject)}&body={quote_plus(body)}",
        "api_payload": {
            "claim_id": claim_id,
            "video_url": video_url,
            "release_title": release_title,
            "whitelisted_channel_url": channel_url or None,
            "owner_name": owner_name,
            "owner_email": owner_email or None,
        },
    }


def render_youtube_silver_resolution_email_html(case_doc: dict) -> str:
    release = case_doc.get("release") or {}
    release_title = escape((release.get("title") or case_doc.get("release_title") or "your release").strip())
    claim_id = escape((case_doc.get("claim_id") or "N/A").strip())
    video_url = escape((case_doc.get("video_url") or "N/A").strip())
    channel_url = escape((case_doc.get("channel_url") or "N/A").strip())
    resolved_at = escape((case_doc.get("resolved_at") or datetime.now(timezone.utc).isoformat()).replace("T", " ").split("+")[0])
    return f"""
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 640px; margin: 0 auto; background: linear-gradient(180deg, #f8fafc 0%, #e5e7eb 100%); padding: 24px; border-radius: 20px; border: 1px solid rgba(148,163,184,0.35);">
      <div style="background: linear-gradient(135deg, #d1d5db 0%, #ffffff 50%, #cbd5e1 100%); border-radius: 16px; padding: 24px; border: 1px solid rgba(255,255,255,0.8); box-shadow: 0 10px 30px rgba(15,23,42,0.12);">
        <div style="display: inline-flex; align-items: center; gap: 8px; padding: 8px 12px; border-radius: 999px; background: rgba(17,24,39,0.06); color: #111827; font-size: 12px; font-weight: 700; letter-spacing: 0.16em; text-transform: uppercase;">
          The Record Base Compliance Team
        </div>
        <h2 style="color: #111827; margin: 18px 0 10px; font-size: 24px; line-height: 1.2;">Your YouTube claim has been successfully cleared</h2>
        <p style="color: #374151; font-size: 15px; line-height: 1.7; margin: 0 0 18px;">
          The Record Base Compliance Team has resolved the claim for <strong>{release_title}</strong>.
        </p>
        <div style="border-radius: 14px; border: 1px solid rgba(17,24,39,0.08); background: rgba(255,255,255,0.72); padding: 18px; color: #111827;">
          <p style="margin: 0 0 8px;"><strong>Claim ID:</strong> {claim_id}</p>
          <p style="margin: 0 0 8px;"><strong>Video:</strong> {video_url}</p>
          <p style="margin: 0 0 8px;"><strong>Channel:</strong> {channel_url}</p>
          <p style="margin: 0;"><strong>Resolved:</strong> {resolved_at}</p>
        </div>
        <p style="color: #4b5563; font-size: 13px; line-height: 1.6; margin: 18px 0 0;">
          If anything changes, reply to this email and our team can review the case again.
        </p>
      </div>
    </div>
    """


async def _send_youtube_content_id_partner_task(case_doc: dict) -> None:
    release_packet = render_youtube_release_packet(case_doc)
    release_title = (case_doc.get("release_title") or case_doc.get("release", {}).get("title") or "Untitled release").strip()
    subject = f"Content ID Whitelist Request - {release_title}"
    html = f"""
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 620px; margin: 0 auto; background: #0a0a0a; padding: 32px; border-radius: 12px; color: #f3f4f6;">
      <h2 style="margin: 0 0 16px 0; font-size: 20px; color: #ffffff;">Content ID Whitelist Request</h2>
      <p style="margin: 0 0 8px 0; color: #d1d5db;">Channel URL: <strong>{escape(case_doc.get('channel_url') or 'N/A')}</strong></p>
      <p style="margin: 0 0 8px 0; color: #d1d5db;">Processing target: <strong>{escape((case_doc.get('processing_target') or 'manual_admin_hub').replace('_', ' ').title())}</strong></p>
      <p style="margin: 0 0 8px 0; color: #d1d5db;">Release: <strong>{escape(release_title)}</strong></p>
      <p style="margin: 0; color: #d1d5db;">Release packet preview is attached to the admin queue for review.</p>
      <pre style="margin-top: 20px; white-space: pre-wrap; background: rgba(255,255,255,0.05); padding: 16px; border-radius: 10px; color: #e5e7eb;">{escape(release_packet['body'])}</pre>
    </div>
    """

    if YOUTUBE_CONTENT_ID_PARTNER_WEBHOOK:
        payload = {
            "case_id": case_doc.get("id"),
            "type": case_doc.get("type"),
            "status": case_doc.get("status"),
            "channel_url": case_doc.get("channel_url"),
            "release": case_doc.get("release"),
            "notes": case_doc.get("notes"),
            "created_at": case_doc.get("created_at"),
        }

        def _post_webhook():
            requests.post(YOUTUBE_CONTENT_ID_PARTNER_WEBHOOK, json=payload, timeout=30)

        try:
            await asyncio.to_thread(_post_webhook)
            return
        except Exception as exc:
            logger.error(f"Failed to send YouTube Content ID webhook: {exc}")

    if YOUTUBE_CONTENT_ID_PARTNER_EMAIL:
        try:
            await send_notification_email(YOUTUBE_CONTENT_ID_PARTNER_EMAIL, subject, html)
            return
        except Exception as exc:
            logger.error(f"Failed to send YouTube Content ID partner email: {exc}")

    await send_admin_alert_email(
        subject=f"Content ID whitelist request queued: {release_title}",
        html=html,
    )


async def send_youtube_resolution_email_to_label(case_doc: dict) -> None:
    recipient_email = (case_doc.get("label_email") or case_doc.get("release", {}).get("owner_email") or "").strip()
    if not recipient_email:
        return
    await send_notification_email(
        recipient_email,
        "Your YouTube claim has been successfully cleared by The Record Base Compliance Team",
        render_youtube_silver_resolution_email_html(case_doc),
    )


def get_plan_compliance_rules(plan: Optional[str]) -> dict:
    normalized = (plan or "artist").strip().lower()
    if normalized == "partner":
        return {
            "royalty_split": 95,
            "priority_upload_queue": True,
            "multi_artist_profiles": False,
            "custom_pline_cline": False,
        }
    if normalized == "manager":
        return {
            "royalty_split": 90,
            "priority_upload_queue": False,
            "multi_artist_profiles": True,
            "custom_pline_cline": False,
        }
    if normalized == "label":
        return {
            "royalty_split": 100,
            "priority_upload_queue": False,
            "multi_artist_profiles": True,
            "custom_pline_cline": True,
        }
    return {
        "royalty_split": 90,
        "priority_upload_queue": False,
        "multi_artist_profiles": False,
        "custom_pline_cline": False,
    }


def get_release_queue_priority_for_user(user: dict) -> str:
    if get_user_plan(user) == "enterprise":
        return "high"
    return "normal"


async def log_legal_consent(*, user_id: str, email: str, request: Request, accepted_terms: str, guardian_name: Optional[str] = None, dob: Optional[str] = None) -> None:
    consent_doc = {
        "id": str(uuid.uuid4()),
        "user_id": user_id,
        "user_email": email,
        "accepted_terms": accepted_terms,
        "accepted_at": datetime.now(timezone.utc).isoformat(),
        "ip_address": request.client.host if request.client else None,
        "user_agent": request.headers.get("user-agent"),
        "dob": dob,
        "guardian_name": guardian_name,
    }
    await db.legal_consents.insert_one(consent_doc)


class BillingSummaryResponse(BaseModel):
    current_plan: Optional[str] = None
    role: Optional[str] = None
    recent_transactions: List[dict] = []
    recommended_upgrades: List[dict] = []


class AdminQueueUpdate(BaseModel):
    priority: Optional[str] = None
    admin_internal_notes: Optional[str] = None


class OwnerVaultPasswordUpdate(BaseModel):
    current_password: Optional[str] = None
    new_password: str


class OwnerVaultUnlockRequest(BaseModel):
    password: str


class OwnerVaultFilePasswordUpdate(BaseModel):
    current_password: Optional[str] = None
    new_password: str


class OwnerVaultFileUnlockRequest(BaseModel):
    password: str


class MarketingSettings(BaseModel):
    theme_key: Optional[str] = "midnight"
    accent_color: Optional[str] = "#0070f3"
    headline: Optional[str] = None
    fan_message: Optional[str] = None
    enable_email_capture: Optional[bool] = True


class ReleaseCreate(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    title: str
    distribution_mode: Optional[str] = "music"
    genre: str
    language: str
    release_date: str
    release_time: Optional[str] = "00:00"
    primary_artists: List[dict | str] = []
    featured_artists: Optional[List[dict | str]] = []
    producers: Optional[List[str]] = []
    remixers: Optional[List[str]] = []
    spotify_uri: Optional[str] = None
    apple_uri: Optional[str] = None
    sublabel_name: Optional[str] = None
    is_transfer: Optional[bool] = False
    original_release_date: Optional[str] = None
    original_upc: Optional[str] = None
    original_isrc: Optional[str] = None
    upc: Optional[str] = None
    isrc: Optional[str] = None
    p_line: Optional[str] = None
    c_line: Optional[str] = None
    tracks: Optional[List[dict]] = []
    generate_codes: bool = False
    collaborator_splits: Optional[List[dict]] = []
    credits: Optional[List[dict]] = []
    songwriter_names: Optional[List[str]] = []
    is_new_artist: Optional[bool] = False
    instagram_handle: Optional[str] = None
    tiktok_handle: Optional[str] = None
    explicit: Optional[bool] = None
    is_explicit: Optional[bool] = Field(default=None, alias="is_explicit")
    rights_certified: bool = True
    social_media_sound_pack: bool = False
    social_media_sound_pack_rights_confirmed: bool = False
    assigned_artist_key: Optional[str] = None
    assigned_artist_name: Optional[str] = None
    internal_notes: Optional[str] = None
    vevo_channel_action: Optional[str] = None
    vevo_channel_reference: Optional[str] = None
    vevo_channel_review_status: Optional[str] = None
    video_beta_acknowledged: Optional[bool] = None
    marketing_settings: Optional[MarketingSettings] = None

class ReleaseUpdate(BaseModel):
    title: Optional[str] = None
    status: Optional[str] = None
    distribution_mode: Optional[str] = None
    genre: Optional[str] = None
    language: Optional[str] = None
    release_time: Optional[str] = None
    release_date: Optional[str] = None
    sublabel_name: Optional[str] = None
    is_transfer: Optional[bool] = None
    original_release_date: Optional[str] = None
    original_upc: Optional[str] = None
    original_isrc: Optional[str] = None
    primary_artists: Optional[List[dict | str]] = None
    featured_artists: Optional[List[dict | str]] = None
    spotify_uri: Optional[str] = None
    apple_uri: Optional[str] = None
    collaborator_splits: Optional[List[dict]] = None
    tracks: Optional[List[dict]] = None
    upc: Optional[str] = None
    isrc: Optional[str] = None
    p_line: Optional[str] = None
    c_line: Optional[str] = None
    explicit: Optional[bool] = None
    is_explicit: Optional[bool] = Field(default=None, alias="is_explicit")
    social_media_sound_pack: Optional[bool] = None
    social_media_sound_pack_rights_confirmed: Optional[bool] = None
    assigned_artist_key: Optional[str] = None
    assigned_artist_name: Optional[str] = None
    internal_notes: Optional[str] = None
    vevo_channel_action: Optional[str] = None
    vevo_channel_reference: Optional[str] = None
    vevo_channel_review_status: Optional[str] = None
    video_beta_acknowledged: Optional[bool] = None
    marketing_settings: Optional[MarketingSettings] = None


class VevoChannelSignupCreate(BaseModel):
    artist_name: str
    vevo_channel_name: str
    pr_photo_url: Optional[str] = None
    youtube_oac_link: Optional[str] = None
    label_name: Optional[str] = None
    contact_name: Optional[str] = None
    contact_email: Optional[str] = None
    notes: Optional[str] = None


class VevoChannelSignupUpdate(BaseModel):
    review_status: Optional[str] = None
    notes: Optional[str] = None
    artist_name: Optional[str] = None
    vevo_channel_name: Optional[str] = None
    pr_photo_url: Optional[str] = None
    youtube_oac_link: Optional[str] = None
    label_name: Optional[str] = None
    contact_name: Optional[str] = None
    contact_email: Optional[str] = None
    payment_status: Optional[str] = None


class MarkDistributedRequest(BaseModel):
    upc: Optional[str] = None
    isrc: Optional[str] = None


class RejectReleaseRequest(BaseModel):
    reason: Optional[str] = None


class MarkStoreRejectedRequest(BaseModel):
    reason: Optional[str] = None


class PreSaveSignupCreate(BaseModel):
    email: EmailStr


class SpotifyPreSaveStartCreate(BaseModel):
    email: EmailStr


class FixerRequestCreate(BaseModel):
    release_id: str
    platform: str
    issue_type: str
    details: str


class LyricsSubmissionCreate(BaseModel):
    release_id: str
    track_number: Optional[int] = None
    lyrics: str


class AdminReviewUpdate(BaseModel):
    status: str
    notes: Optional[str] = None


class AdminBanUserRequest(BaseModel):
    duration_days: Optional[int] = None
    reason: Optional[str] = None


class AdminCancelSubscriptionRequest(BaseModel):
    reason: Optional[str] = None


class CancelMySubscriptionRequest(BaseModel):
    reason: Optional[str] = None


class ChangeMySubscriptionPlanRequest(BaseModel):
    plan: str


class AdminTrialOfferRequest(BaseModel):
    plan: str
    days: int = 7
    reason: Optional[str] = None


class AdminTrialOfferRevokeRequest(BaseModel):
    reason: Optional[str] = None


class MarketingBroadcastRequest(BaseModel):
    subject: str = Field(min_length=1, max_length=120)
    body: str = Field(min_length=1, max_length=10000)
    recipient_scope: str = Field(default="all_users")


class GenericSpecialAccessCreate(BaseModel):
    request_type: str
    release_id: str
    details: str


class PublicReleaseLinkResponse(BaseModel):
    id: str
    title: str
    primary_artists: List[str]
    artwork_url: Optional[str] = None
    audio_url: Optional[str] = None
    can_stream: bool = False
    spotify_uri: Optional[str] = None
    apple_uri: Optional[str] = None
    spotify_release_url: Optional[str] = None
    apple_music_release_url: Optional[str] = None
    label_name: Optional[str] = None
    release_date: Optional[str] = None
    pre_save_eligible: bool = False
    is_live: bool = False
    smart_link_url: Optional[str] = None
    pre_save_url: Optional[str] = None
    promo_slug: Optional[str] = None
    platform_links: dict = {}
    marketing_settings: Optional[dict] = None


def serialize_release(release: dict) -> dict:
    serialized = _json_safe_value(dict(release))
    if "_id" in serialized:
        serialized["_id"] = str(serialized["_id"])
    serialized["label_name"] = get_release_display_label(serialized)
    serialized["upc"] = sanitize_display_code(serialized.get("upc"))
    serialized["isrc"] = sanitize_display_code(serialized.get("isrc"))
    serialized["tracks"] = [
        {
            **_json_safe_value(track),
            "isrc": sanitize_display_code(track.get("isrc")),
            "audio_url": build_public_upload_url(track.get("audio_path")),
        }
        for track in (serialized.get("tracks") or [])
    ]
    serialized.update(build_release_urls(serialized))
    serialized["download_audio_url"] = build_public_upload_url(serialized.get("audio_path"))
    serialized["download_artwork_url"] = build_public_upload_url(serialized.get("artwork_path"))
    serialized["download_video_url"] = build_public_upload_url(serialized.get("video_path"))
    serialized["platform_links"] = build_platform_links(serialized)
    serialized["marketing_settings"] = normalize_marketing_settings(serialized.get("marketing_settings"))
    serialized["moderation_insight"] = build_release_moderation_insight(serialized)
    serialized["workflow_status"] = normalize_release_workflow_status(serialized)
    return serialized


def normalize_admin_priority(value: Optional[str]) -> str:
    normalized = (value or "normal").strip().lower()
    if normalized not in {"low", "normal", "high", "urgent"}:
        raise HTTPException(status_code=400, detail="Invalid admin priority")
    return normalized


def normalize_release_workflow_status(release: dict) -> str:
    if release.get("edit_pending_review"):
        return "edited"
    if release.get("status") == "owner_review":
        return "owner_review"
    if release.get("status") == "pending":
        return "team_review" if release.get("owner_approval_required") else "pending"
    return release.get("status", "draft")


def build_admin_queue_ai_summary_source(release: dict) -> dict:
    tracks = release.get("tracks") or []
    collaborators = release.get("collaborator_splits") or []
    moderation_insight = build_release_moderation_insight(release)

    return {
        "release_id": release.get("id"),
        "title": release.get("title"),
        "primary_artists": extract_artist_names(release),
        "genre": release.get("genre"),
        "language": release.get("language"),
        "release_date": release.get("release_date"),
        "track_count": len(tracks),
        "track_titles_sample": [track.get("title") for track in tracks if track.get("title")][:8],
        "explicit": bool(release.get("is_explicit") or release.get("explicit")),
        "rights_certified": bool(release.get("rights_certified")),
        "workflow_status": normalize_release_workflow_status(release),
        "moderation_status": release.get("moderation_status"),
        "moderation_reason": release.get("moderation_reason"),
        "moderation_insight": moderation_insight,
        "verification_status": release.get("verification_status"),
        "is_transfer": bool(release.get("is_transfer")),
        "collaborator_split_count": len(collaborators) if isinstance(collaborators, list) else 0,
        "admin_priority": normalize_admin_priority(release.get("admin_priority") or "normal"),
    }


def normalize_admin_queue_ai_summary_text(value: Optional[str]) -> Optional[str]:
    if not value:
        return None
    cleaned = re.sub(r"\s+\n", "\n", str(value)).strip()
    cleaned = re.sub(r"\n{4,}", "\n\n", cleaned).strip()
    cleaned = cleaned.replace("```", "")
    cleaned = re.sub(r"\"([^\"]{121,})\"", lambda m: f"\"{m.group(1)[:120].rstrip()}…\"", cleaned)
    lines = []
    for line in cleaned.splitlines():
        if len(line) > 320:
            lines.append(line[:320].rstrip() + "…")
        else:
            lines.append(line)
    cleaned = "\n".join(lines).strip()
    if len(cleaned) > 1200:
        cleaned = cleaned[:1200].rstrip() + "…"
    return cleaned or None


def build_admin_queue_ai_summary_fallback(source: dict) -> str:
    title = source.get("title") or "Untitled release"
    artists = source.get("primary_artists") or []
    artist_text = ", ".join([item for item in artists if item]) or "Unknown artist"
    track_count = int(source.get("track_count") or 0)
    release_date = source.get("release_date") or "—"
    moderation_status = source.get("moderation_status") or "PENDING"
    moderation_reason = source.get("moderation_reason") or ""
    priority = (source.get("admin_priority") or "normal").capitalize()

    lines = []
    lines.append(f"{title} — {artist_text}.")
    lines.append(f"Tracks: {track_count} • Release date: {release_date} • Priority: {priority}")
    lines.append(
        "Compliance: "
        + ("Explicit" if source.get("explicit") else "Clean")
        + (" • Rights certified" if source.get("rights_certified") else " • Rights NOT certified")
    )
    lines.append(f"Moderation: {moderation_status}" + (f" ({moderation_reason})" if moderation_reason else ""))

    insight = source.get("moderation_insight") or {}
    if isinstance(insight, dict):
        insight_reason = (insight.get("reason") or insight.get("error") or "").strip()
        if insight_reason:
            lines.append(f"Insight: {insight_reason[:220]}{'…' if len(insight_reason) > 220 else ''}")

    if source.get("verification_status") in {"requested", "responded", "internal_review"}:
        lines.append(f"Verification: {source.get('verification_status')}")

    return "\n".join([line for line in lines if line]).strip()


async def generate_admin_queue_ai_summary(release: dict) -> dict:
    now = datetime.now(timezone.utc).isoformat()
    source = build_admin_queue_ai_summary_source(release)

    model = (os.environ.get("ADMIN_QUEUE_AI_MODEL") or "").strip()
    api_key = (os.environ.get("OPENAI_API_KEY") or "").strip()
    enabled = os.environ.get("ADMIN_QUEUE_AI_ENABLED", "true").lower() not in {"0", "false", "no"}

    if not enabled:
        summary = build_admin_queue_ai_summary_fallback(source)
        return {
            "admin_ai_summary": normalize_admin_queue_ai_summary_text(summary),
            "admin_ai_summary_provider": "disabled",
            "admin_ai_summary_model": None,
            "admin_ai_summary_updated_at": now,
            "admin_ai_summary_source_version": 1,
        }

    if not api_key or not model:
        summary = build_admin_queue_ai_summary_fallback(source)
        return {
            "admin_ai_summary": normalize_admin_queue_ai_summary_text(summary),
            "admin_ai_summary_provider": "fallback",
            "admin_ai_summary_model": None,
            "admin_ai_summary_updated_at": now,
            "admin_ai_summary_source_version": 1,
            "admin_ai_summary_note": "Set OPENAI_API_KEY and ADMIN_QUEUE_AI_MODEL to enable LLM summaries.",
        }

    try:
        from openai import OpenAI  # type: ignore

        client = OpenAI(api_key=api_key)
        system_prompt = (
            "Write a concise internal admin summary of a music release queue item based only on the provided JSON.\n"
            "Rules:\n"
            "- Do not include lyrics or any copyrighted excerpts.\n"
            "- Do not quote or reproduce long strings from the input (max 10 consecutive words).\n"
            "- Do not invent facts; if unknown, say unknown.\n"
            "- Keep it under ~6 short lines.\n"
            "Output format:\n"
            "Line 1: one-sentence overview.\n"
            "Line 2+: short bullets starting with '-'."
        )
        user_prompt = json.dumps(source, ensure_ascii=False)

        completion = client.chat.completions.create(
            model=model,
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
            temperature=0.2,
            max_tokens=260,
        )
        text = (completion.choices[0].message.content or "").strip()
        summary = normalize_admin_queue_ai_summary_text(text) or build_admin_queue_ai_summary_fallback(source)
        return {
            "admin_ai_summary": summary,
            "admin_ai_summary_provider": "openai",
            "admin_ai_summary_model": model,
            "admin_ai_summary_updated_at": now,
            "admin_ai_summary_source_version": 1,
        }
    except Exception as e:
        summary = build_admin_queue_ai_summary_fallback(source)
        return {
            "admin_ai_summary": normalize_admin_queue_ai_summary_text(summary),
            "admin_ai_summary_provider": "fallback_error",
            "admin_ai_summary_model": model or None,
            "admin_ai_summary_updated_at": now,
            "admin_ai_summary_source_version": 1,
            "admin_ai_summary_error": str(e)[:220],
        }


def build_career_listing_ai_source(request_data: dict) -> dict:
    def split_lines(text: Optional[str]) -> List[str]:
        return [line.strip() for line in (text or "").splitlines() if line.strip()]

    return {
        "title": (request_data.get("title") or "").strip(),
        "department": (request_data.get("department") or "").strip(),
        "location": (request_data.get("location") or "").strip(),
        "employment_type": (request_data.get("employment_type") or "full-time").strip(),
        "summary": (request_data.get("summary") or "").strip(),
        "description": (request_data.get("description") or "").strip(),
        "responsibilities": split_lines(request_data.get("responsibilities_text")),
        "requirements": split_lines(request_data.get("requirements_text")),
        "salary_range": (request_data.get("salary_range") or "").strip() or None,
        "prompt": (request_data.get("prompt") or "").strip(),
    }


def normalize_career_listing_prompt(prompt: str) -> str:
    text = (prompt or "").strip()
    if not text:
        return ""
    text = re.sub(r"(?i)^\s*(please\s+)?(write|make|create|generate)\s+(me\s+)?(a\s+)?prompt\s+to\s+generate\s+(a\s+)?listing\s+for\s+", "Create a careers listing for ", text)
    text = re.sub(r"(?i)^\s*(please\s+)?(write|make|create|generate)\s+(me\s+)?(a\s+)?prompt\s+to\s+create\s+(a\s+)?listing\s+for\s+", "Create a careers listing for ", text)
    text = re.sub(r"(?i)^\s*(please\s+)?(write|make|create|generate)\s+(me\s+)?(a\s+)?prompt\s+to\s+", "Create a careers listing for ", text)
    text = re.sub(r"(?i)^\s*(please\s+)?(write|make|create|generate)\s+(me\s+)?(a\s+)?listing\s+for\s+", "Create a careers listing for ", text)
    text = re.sub(r"(?i)\bprompt\b", "", text)
    text = re.sub(r"\s{2,}", " ", text).strip()
    if text and not text.endswith("."):
        text += "."
    return text


def extract_career_role_hint(prompt: str) -> dict:
    text = (prompt or "").strip().lower()
    if not text:
        return {}

    role_map = [
        (r"\b(cco|chief compliance officer)\b", {"title": "Chief Compliance Officer", "department": "Compliance"}),
        (r"\b(cmo|chief marketing officer)\b", {"title": "Chief Marketing Officer", "department": "Marketing"}),
        (r"\b(cto|chief technology officer)\b", {"title": "Chief Technology Officer", "department": "Technology"}),
        (r"\b(cfo|chief financial officer)\b", {"title": "Chief Financial Officer", "department": "Finance"}),
        (r"\b(coo|chief operating officer)\b", {"title": "Chief Operating Officer", "department": "Operations"}),
        (r"\b(ceo|chief executive officer)\b", {"title": "Chief Executive Officer", "department": "Leadership"}),
        (r"\bartist relations\b", {"title": "Artist Relations Manager", "department": "Artist Relations"}),
        (r"\boperations\b", {"title": "Operations Manager", "department": "Operations"}),
        (r"\bpartnerships?\b", {"title": "Partnerships Manager", "department": "Partnerships"}),
        (r"\bmarketing\b", {"title": "Marketing Manager", "department": "Marketing"}),
        (r"\bcompliance\b", {"title": "Compliance Manager", "department": "Compliance"}),
    ]
    for pattern, payload in role_map:
        if re.search(pattern, text):
            return payload
    return {}


def extract_career_listing_focus(prompt: str) -> str:
    text = (prompt or "").strip().lower()
    if not text:
        return ""
    if any(keyword in text for keyword in ["song", "songs", "track", "tracks", "approve", "approving", "review", "compliance"]):
        return "review songs, approve release-ready submissions, and keep the catalog clean"
    return ""


def build_career_listing_role_templates(title: str, department: str, role_hint: dict, prompt: str = "") -> tuple[list[str], list[str]]:
    normalized_department = (department or "Operations").strip().lower()
    normalized_title = (title or "Open Role").strip()
    focus = extract_career_listing_focus(prompt)

    if normalized_department == "compliance":
        responsibilities = [
            focus if focus else "Review songs, metadata, and release materials for accuracy and policy compliance",
            "Help prevent copyright issues, fraudulent uploads, and fake-stream activity",
            "Coordinate with operations and leadership on risk flags and escalations",
            "Keep documentation clean for rights, clearances, and release approvals",
        ]
        requirements = [
            "Strong attention to detail and judgement",
            "Understanding of music rights, metadata, and release compliance",
            "Ability to spot issues early and communicate them clearly",
            "Comfort working across ops, legal, and product partners",
        ]
        return responsibilities, requirements

    if normalized_department == "artist relations":
        responsibilities = [
            "Support artists through release coordination and day-to-day communication",
            "Keep release timelines, approvals, and deliverables organized",
            "Partner with internal teams to solve issues quickly and calmly",
            "Maintain an artist-first experience across every interaction",
        ]
        requirements = [
            "Strong communication and organization skills",
            "Experience working with artists, clients, or partners",
            "Comfort managing multiple moving pieces at once",
            "A calm, service-oriented approach",
        ]
        return responsibilities, requirements

    if normalized_department == "marketing":
        responsibilities = [
            "Support campaigns, launches, and artist-facing promotion plans",
            "Coordinate creative assets and timelines across internal stakeholders",
            "Help develop clear messaging that connects with fans",
            "Track campaign execution and follow through on details",
        ]
        requirements = [
            "Strong written communication and organization",
            "Experience with digital marketing or content coordination",
            "Good taste and attention to brand presentation",
            "Ability to move quickly and stay organized",
        ]
        return responsibilities, requirements

    if normalized_department == "technology":
        responsibilities = [
            "Build and maintain the internal tools that power releases and operations",
            "Collaborate on APIs, product workflows, and platform reliability",
            "Keep systems stable, secure, and easy for the team to use",
            "Translate product needs into practical technical solutions",
        ]
        requirements = [
            "Experience with modern web or backend systems",
            "Strong problem-solving and debugging skills",
            "Comfort working across product and operations",
            "Ability to ship clean, maintainable code",
        ]
        return responsibilities, requirements

    if normalized_department == "finance":
        responsibilities = [
            "Support financial tracking, reporting, and payout coordination",
            "Keep budgets, records, and payment workflows organized",
            "Partner with leadership on revenue and expense visibility",
            "Maintain accuracy and discretion in all financial processes",
        ]
        requirements = [
            "Strong attention to detail and organization",
            "Experience with finance, bookkeeping, or operations support",
            "Ability to work with sensitive information carefully",
            "Clear communication and follow-through",
        ]
        return responsibilities, requirements

    responsibilities = [
        f"Support {normalized_department} workflows and day-to-day execution",
        "Collaborate with the team to ship clean, timely work",
        "Keep communication organized across projects and stakeholders",
        f"Bring a strong {normalized_title.lower()} mindset to every task",
    ]
    requirements = [
        "Strong communication and organization skills",
        "Comfort working in a fast-paced, collaborative environment",
        "Relevant experience or a strong portfolio for the role",
        "Attention to detail and follow-through",
    ]
    return responsibilities, requirements


def build_career_listing_long_description(title: str, department: str, prompt: str, summary: Optional[str] = None) -> str:
    normalized_department = (department or "Operations").strip().lower()
    normalized_title = (title or "Open Role").strip()
    normalized_prompt = normalize_career_listing_prompt(prompt)
    focus = extract_career_listing_focus(prompt)

    if normalized_department == "compliance":
        parts = [
            summary
            or f"We are looking for a {normalized_title.lower()} who can help protect the release process, review songs carefully, and keep our catalog clean and ready for distribution.",
            f"This role spends time reviewing tracks, metadata, and release materials to make sure each submission is accurate, complete, and aligned with platform and rights requirements.",
            f"You will work closely with operations and leadership to flag issues early, prevent avoidable mistakes, and keep the approval process moving without unnecessary friction.",
            f"{focus.capitalize() + '.' if focus else 'The right person will bring excellent judgment, strong communication, and a steady approach to every release review.'}",
        ]
        return "\n\n".join(parts)

    if normalized_department == "artist relations":
        parts = [
            summary
            or f"We are hiring a {normalized_title.lower()} to support artists through release coordination, communication, and day-to-day execution.",
            "This role helps make the release experience feel organized and personal by keeping timelines, approvals, and deliverables on track from start to finish.",
            "You will partner with internal teams to solve problems quickly, communicate clearly with artists, and make sure nothing important slips through the cracks.",
            "The best fit will be service-minded, highly organized, and able to move quickly while still keeping the artist experience first.",
        ]
        return "\n\n".join(parts)

    if normalized_department == "marketing":
        parts = [
            summary
            or f"We are looking for a {normalized_title.lower()} to support campaigns, launches, and artist-facing promotion across the label.",
            "This role helps shape the way releases are presented by coordinating assets, timelines, messaging, and rollout details across the team.",
            "You will keep campaigns moving, help the company communicate with clarity, and make sure the creative side of the work stays organized and on schedule.",
            "The right candidate will be thoughtful, fast-moving, and confident balancing creative execution with operational follow-through.",
        ]
        return "\n\n".join(parts)

    if normalized_department == "technology":
        parts = [
            summary
            or f"We are looking for a {normalized_title.lower()} to help build and maintain the internal systems that power releases and team operations.",
            "This role supports the tools, APIs, and workflows that keep the platform reliable, practical, and easy for the team to use day to day.",
            "You will translate product needs into technical solutions, help stabilize existing systems, and make sure new features are shipped cleanly.",
            "The best fit will care about maintainable code, clear communication, and building software that genuinely helps the business operate better.",
        ]
        return "\n\n".join(parts)

    if normalized_department == "finance":
        parts = [
            summary
            or f"We are looking for a {normalized_title.lower()} to support financial tracking, reporting, and payout coordination across the company.",
            "This role helps keep budgets, records, and payment workflows organized so leadership has a clear view of revenue and expense activity.",
            "You will work carefully with sensitive information, maintain clean records, and help make sure financial processes are accurate and dependable.",
            "The right person will be detail-oriented, trustworthy, and comfortable keeping the numbers side of the business in order.",
        ]
        return "\n\n".join(parts)

    parts = [
        summary or f"We are hiring a {normalized_title.lower()} to help move work forward across {normalized_department}.",
        f"This role supports the {normalized_department} team by keeping projects, communication, and day-to-day execution organized and moving.",
        normalized_prompt or f"The person in this seat will help keep the work aligned, reliable, and ready for the next step.",
        "We are looking for someone who can take ownership, collaborate well, and help the team stay focused on quality and follow-through.",
    ]
    return "\n\n".join(parts)


def build_career_listing_ai_prompt_payload(source: dict) -> dict:
    prompt = (source.get("prompt") or "").strip()
    normalized_prompt = normalize_career_listing_prompt(prompt)
    role_hint = extract_career_role_hint(prompt)
    hints = {
        "title": source.get("title") or None,
        "department": source.get("department") or None,
        "location": source.get("location") or None,
        "employment_type": source.get("employment_type") or None,
        "summary": source.get("summary") or None,
        "description": source.get("description") or None,
        "responsibilities": source.get("responsibilities") or [],
        "requirements": source.get("requirements") or [],
        "salary_range": source.get("salary_range") or None,
    }
    return {
        "prompt": prompt,
        "normalized_prompt": normalized_prompt,
        "role_hint": role_hint,
        "hints": hints,
        "instruction": (
            "Use the prompt as the primary brief. If the hints are empty, infer the entire listing from the prompt. "
            "If hints are present, use them only as light context and do not let them prevent you from completing missing fields. "
            "Never echo the user's prompt verbatim; translate it into a polished job listing."
        ),
    }


def build_career_listing_ai_fallback(source: dict) -> dict:
    prompt = (source.get("prompt") or "").strip()
    normalized_prompt = normalize_career_listing_prompt(prompt)
    role_hint = extract_career_role_hint(prompt)
    focus = extract_career_listing_focus(prompt)
    title = source.get("title") or role_hint.get("title") or "Open Role"
    department = source.get("department") or role_hint.get("department") or "Operations"
    location = source.get("location") or "Remote"
    employment_type = normalize_career_employment_type(source.get("employment_type") or "full-time")
    normalized_department = department.lower().strip()

    if normalized_department == "compliance":
        summary = source.get("summary") or (
            "We are hiring a Chief Compliance Officer to review songs, approve clean submissions, and keep the catalog compliant."
            if title.lower().startswith("chief compliance officer")
            else "We are hiring a compliance lead to review songs, approve clean submissions, and keep the catalog compliant."
        )
        description = source.get("description") or (
            f"This role owns song review, release approvals, rights checks, and metadata quality across the catalog. "
            f"{focus.capitalize() + '.' if focus else 'You will help keep every release accurate, compliant, and ready to go live.'}"
        )
    else:
        summary = source.get("summary") or (
            f"We are hiring a {title.lower()} to help move work forward across {department.lower()}."
        )
        description = source.get("description") or (
            f"The Record Base is looking for a {title.lower()} who can support the {department.lower()} team, "
            f"work well in a fast-moving environment, and help keep releases and internal workflows running smoothly."
        )

    role_responsibilities, role_requirements = build_career_listing_role_templates(title, department, role_hint, prompt)
    responsibilities = source.get("responsibilities") or role_responsibilities
    requirements = source.get("requirements") or role_requirements

    return {
        "title": title,
        "department": department,
        "location": location,
        "employment_type": employment_type,
        "summary": summary,
        "description": description,
        "responsibilities": responsibilities,
        "requirements": requirements,
        "salary_range": source.get("salary_range"),
    }


def ensure_career_listing_description(source: dict, draft: dict) -> str:
    prompt = (source.get("prompt") or "").strip()
    description = (draft.get("description") or "").strip()
    if len(description.split()) >= 45 and len(description) >= 250:
        return description

    return build_career_listing_long_description(
        draft.get("title") or source.get("title") or "Open Role",
        draft.get("department") or source.get("department") or "Operations",
        prompt,
        draft.get("summary") or source.get("summary") or None,
    )


def parse_json_object(value: str) -> Optional[dict]:
    cleaned = (value or "").strip().replace("```json", "").replace("```", "").strip()
    match = re.search(r"\{[\s\S]*\}", cleaned)
    if not match:
        return None
    try:
        parsed = json.loads(match.group(0))
    except json.JSONDecodeError:
        return None
    return parsed if isinstance(parsed, dict) else None


async def generate_career_listing_draft(request_data: dict) -> dict:
    now = datetime.now(timezone.utc).isoformat()
    source = build_career_listing_ai_source(request_data)

    model = (
        os.environ.get("ADMIN_CAREERS_AI_MODEL")
        or os.environ.get("ADMIN_QUEUE_AI_MODEL")
        or ""
    ).strip()
    api_key = (os.environ.get("OPENAI_API_KEY") or "").strip()
    enabled = os.environ.get("ADMIN_CAREERS_AI_ENABLED", os.environ.get("ADMIN_QUEUE_AI_ENABLED", "true")).lower() not in {"0", "false", "no"}

    if not enabled:
        draft = build_career_listing_ai_fallback(source)
        draft["description"] = ensure_career_listing_description(source, draft)
        return {
            "career_listing_draft": draft,
            "career_listing_ai_provider": "disabled",
            "career_listing_ai_model": None,
            "career_listing_ai_updated_at": now,
            "career_listing_ai_source_version": 1,
        }

    if not api_key or not model:
        draft = build_career_listing_ai_fallback(source)
        draft["description"] = ensure_career_listing_description(source, draft)
        return {
            "career_listing_draft": draft,
            "career_listing_ai_provider": "fallback",
            "career_listing_ai_model": None,
            "career_listing_ai_updated_at": now,
            "career_listing_ai_source_version": 1,
            "career_listing_ai_note": "Set OPENAI_API_KEY and ADMIN_CAREERS_AI_MODEL to enable AI listing drafts.",
        }

    try:
        from openai import OpenAI  # type: ignore

        client = OpenAI(api_key=api_key)
        system_prompt = (
            "Draft a polished careers listing for The Record Base using only the supplied input.\n"
            "Rules:\n"
            "- Do not invent company-specific facts, compensation, or benefits.\n"
            "- Keep the tone professional, crisp, and artist-first.\n"
            "- Return JSON only with keys: title, department, location, employment_type, summary, description, responsibilities, requirements, salary_range.\n"
            "- responsibilities and requirements must be arrays of concise bullet strings.\n"
            "- If salary_range is unknown, use null.\n"
            "- If a prompt is provided, use it as the main creative brief and follow it closely.\n"
            "- Do not depend on prefilled fields to complete the listing.\n"
            "- If the prompt is the only input, infer the full listing from it.\n"
        )
        user_prompt = json.dumps(build_career_listing_ai_prompt_payload(source), ensure_ascii=False)

        completion = client.chat.completions.create(
            model=model,
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
            temperature=0.4,
            max_tokens=900,
        )
        text = (completion.choices[0].message.content or "").strip()
        parsed = parse_json_object(text) or {}

        draft = build_career_listing_ai_fallback({
            **source,
            "title": parsed.get("title") or source.get("title"),
            "department": parsed.get("department") or source.get("department"),
            "location": parsed.get("location") or source.get("location"),
            "employment_type": parsed.get("employment_type") or source.get("employment_type"),
            "summary": parsed.get("summary") or source.get("summary"),
            "description": parsed.get("description") or source.get("description"),
            "responsibilities": parsed.get("responsibilities") or source.get("responsibilities"),
            "requirements": parsed.get("requirements") or source.get("requirements"),
            "salary_range": parsed.get("salary_range") if "salary_range" in parsed else source.get("salary_range"),
        })
        draft["description"] = ensure_career_listing_description(source, draft)
        return {
            "career_listing_draft": draft,
            "career_listing_ai_provider": "openai",
            "career_listing_ai_model": model,
            "career_listing_ai_updated_at": now,
            "career_listing_ai_source_version": 1,
        }
    except Exception as exc:
        draft = build_career_listing_ai_fallback(source)
        draft["description"] = ensure_career_listing_description(source, draft)
        return {
            "career_listing_draft": draft,
            "career_listing_ai_provider": "fallback_error",
            "career_listing_ai_model": model or None,
            "career_listing_ai_updated_at": now,
            "career_listing_ai_source_version": 1,
            "career_listing_ai_error": str(exc)[:220],
        }

class TeamMemberInvite(BaseModel):
    email: EmailStr
    role: str  # label_manager, artist, viewer
    name: str


def serialize_invite(invite: dict) -> dict:
    serialized = dict(invite)
    if "_id" in serialized:
        serialized["_id"] = str(serialized["_id"])
    return serialized

class TicketCreate(BaseModel):
    subject: str
    message: str
    category: str = "general"


class TicketReplyCreate(BaseModel):
    message: str


class VerificationResponseCreate(BaseModel):
    message: str
    evidence_link: Optional[str] = None


class HelpArticleCreate(BaseModel):
    title: str
    slug: Optional[str] = None
    category: str
    summary: str
    body: str
    audience: Optional[str] = "all"
    published: bool = True


class HelpArticleUpdate(BaseModel):
    title: Optional[str] = None
    slug: Optional[str] = None
    category: Optional[str] = None
    summary: Optional[str] = None
    body: Optional[str] = None
    audience: Optional[str] = None
    published: Optional[bool] = None


class NewsPostCreate(BaseModel):
    title: str
    slug: Optional[str] = None
    category: Optional[str] = "general"
    summary: str
    body: str
    cover_image_url: Optional[str] = None
    featured: bool = False
    published: bool = True


class NewsPostUpdate(BaseModel):
    title: Optional[str] = None
    slug: Optional[str] = None
    category: Optional[str] = None
    summary: Optional[str] = None
    body: Optional[str] = None
    cover_image_url: Optional[str] = None
    featured: Optional[bool] = None
    published: Optional[bool] = None


class AnnouncementBannerUpdate(BaseModel):
    enabled: Optional[bool] = None
    title: Optional[str] = None
    message: Optional[str] = None
    cta_label: Optional[str] = None
    cta_url: Optional[str] = None
    tone: Optional[str] = None
    dismissible: Optional[bool] = None


class LegalSectionUpdate(BaseModel):
    title: str
    body: str


class LegalPageUpdate(BaseModel):
    eyebrow: Optional[str] = None
    title: Optional[str] = None
    subtitle: Optional[str] = None
    last_updated: Optional[str] = None
    intro: Optional[str] = None
    badge_text: Optional[str] = None
    callout_title: Optional[str] = None
    callout_body: Optional[str] = None
    callout_tone: Optional[str] = None
    sections: Optional[List[LegalSectionUpdate]] = None


class SiteStaffCardCreate(BaseModel):
    slot_key: Optional[str] = None
    name: str
    title: str
    support_role: Optional[str] = None
    message: Optional[str] = None
    description: Optional[str] = None
    image_url: Optional[str] = None
    pages: List[str] = Field(default_factory=lambda: ["pricing", "careers"])
    section: Optional[str] = None
    order_index: int = 0
    vacant: bool = False
    abbreviation: Optional[str] = None
    active: bool = True


class SiteStaffCardUpdate(BaseModel):
    slot_key: Optional[str] = None
    name: Optional[str] = None
    title: Optional[str] = None
    support_role: Optional[str] = None
    message: Optional[str] = None
    description: Optional[str] = None
    image_url: Optional[str] = None
    pages: Optional[List[str]] = None
    section: Optional[str] = None
    order_index: Optional[int] = None
    vacant: Optional[bool] = None
    abbreviation: Optional[str] = None
    active: Optional[bool] = None


class AffiliatePageCreate(BaseModel):
    slug: Optional[str] = None
    name: str
    title: Optional[str] = None
    headline: str
    description: Optional[str] = None
    discount_percent: int = 10
    recommended_plan: Optional[str] = "artist"
    promo_code: Optional[str] = None
    button_label: Optional[str] = "Claim Offer"
    image_url: Optional[str] = None
    active: bool = True
    order_index: int = 0


class AffiliatePageUpdate(BaseModel):
    slug: Optional[str] = None
    name: Optional[str] = None
    title: Optional[str] = None
    headline: Optional[str] = None
    description: Optional[str] = None
    discount_percent: Optional[int] = None
    recommended_plan: Optional[str] = None
    promo_code: Optional[str] = None
    button_label: Optional[str] = None
    image_url: Optional[str] = None
    active: Optional[bool] = None
    order_index: Optional[int] = None


class LabelSiteStaffEntry(BaseModel):
    name: str
    title: str
    image_url: Optional[str] = None
    description: Optional[str] = None
    order_index: int = 0


class LabelSiteArtistEntry(BaseModel):
    name: str
    headline: Optional[str] = None
    image_url: Optional[str] = None
    public_slug: Optional[str] = None
    order_index: int = 0


class LabelSiteCreate(BaseModel):
    slug: Optional[str] = None
    label_name: str
    headline: str
    about: str
    hero_image_url: Optional[str] = None
    website_url: Optional[str] = None
    instagram_url: Optional[str] = None
    tiktok_url: Optional[str] = None
    youtube_url: Optional[str] = None
    contact_email: Optional[EmailStr] = None
    active: bool = True
    staff: List[LabelSiteStaffEntry] = Field(default_factory=list)
    artists: List[LabelSiteArtistEntry] = Field(default_factory=list)


class LabelSiteUpdate(BaseModel):
    slug: Optional[str] = None
    label_name: Optional[str] = None
    headline: Optional[str] = None
    about: Optional[str] = None
    hero_image_url: Optional[str] = None
    website_url: Optional[str] = None
    instagram_url: Optional[str] = None
    tiktok_url: Optional[str] = None
    youtube_url: Optional[str] = None
    contact_email: Optional[EmailStr] = None
    active: Optional[bool] = None
    staff: Optional[List[LabelSiteStaffEntry]] = None
    artists: Optional[List[LabelSiteArtistEntry]] = None


class ArtistSiteCreate(BaseModel):
    slug: Optional[str] = None
    artist_name: str
    headline: str
    about: str
    hero_image_url: Optional[str] = None
    website_url: Optional[str] = None
    spotify_url: Optional[str] = None
    apple_music_url: Optional[str] = None
    instagram_url: Optional[str] = None
    tiktok_url: Optional[str] = None
    youtube_url: Optional[str] = None
    contact_email: Optional[EmailStr] = None
    cta_label: Optional[str] = None
    cta_url: Optional[str] = None
    active: bool = True


class ArtistSiteUpdate(BaseModel):
    slug: Optional[str] = None
    artist_name: Optional[str] = None
    headline: Optional[str] = None
    about: Optional[str] = None
    hero_image_url: Optional[str] = None
    website_url: Optional[str] = None
    spotify_url: Optional[str] = None
    apple_music_url: Optional[str] = None
    instagram_url: Optional[str] = None
    tiktok_url: Optional[str] = None
    youtube_url: Optional[str] = None
    contact_email: Optional[EmailStr] = None
    cta_label: Optional[str] = None
    cta_url: Optional[str] = None
    active: Optional[bool] = None


DEFAULT_SITE_STAFF_CARDS = [
    {
        "slot_key": "leadership-jaxon",
        "name": "Jaxon West",
        "title": "CEO",
        "support_role": "Chairman Of The Board",
        "image_url": "/staff/jaxon-west.jpg",
        "message": "Directs The Record Base with the experience to lead the company forward.",
        "description": "CEO and creative lead behind the company vision.",
        "pages": ["pricing", "careers"],
        "section": "leadership",
        "order_index": 10,
        "vacant": False,
        "abbreviation": "JW",
        "active": True,
    },
    {
        "slot_key": "leadership-daniel",
        "name": "Daniel Mennenga",
        "title": "COO",
        "support_role": "Vice Chairman Of The Board",
        "image_url": "/staff/danielphoto.jpg",
        "message": "Leads operations and supports Jaxon across the business.",
        "description": "COO focused on execution, support, and internal coordination.",
        "pages": ["pricing", "careers"],
        "section": "leadership",
        "order_index": 20,
        "vacant": False,
        "abbreviation": "DM",
        "active": True,
    },
    {
        "slot_key": "board-cao",
        "name": "Chief Administrative Officer",
        "title": "CAO",
        "support_role": "Board Member",
        "message": "We keep the business organized and accountable.",
        "description": "Handles governance, contracts, and internal administration.",
        "pages": ["pricing", "careers"],
        "section": "executive",
        "order_index": 30,
        "vacant": True,
        "abbreviation": "CAO",
        "active": True,
    },
    {
        "slot_key": "board-aceo",
        "name": "Chief Assistant Executive Officer",
        "title": "ACEO",
        "support_role": "Board Member",
        "message": "We keep the leadership bench ready for growth.",
        "description": "Vacant seat reserved for assistant executive oversight and board participation.",
        "pages": ["pricing", "careers"],
        "section": "executive",
        "order_index": 40,
        "vacant": True,
        "abbreviation": "ACEO",
        "active": True,
    },
    {
        "slot_key": "board-acoo",
        "name": "Chief Assistant Chief Operating Officer",
        "title": "ACOO",
        "support_role": "Board Member",
        "message": "We support operations with room to expand.",
        "description": "Vacant seat reserved for assistant operational leadership and board participation.",
        "pages": ["pricing", "careers"],
        "section": "executive",
        "order_index": 50,
        "vacant": True,
        "abbreviation": "ACOO",
        "active": True,
    },
    {
        "slot_key": "dept-cco",
        "name": "Chief Compliance Officer",
        "title": "CCO",
        "support_role": None,
        "message": "We don't allow fake streams or stolen music.",
        "description": "Oversees metadata integrity, copyright protection, and anti-fraud compliance.",
        "pages": ["pricing", "careers"],
        "section": "department_head",
        "order_index": 60,
        "vacant": True,
        "abbreviation": "CCO",
        "active": True,
    },
    {
        "slot_key": "dept-cmo",
        "name": "Chief Marketing Officer",
        "title": "CMO",
        "support_role": None,
        "message": "We help our artists get heard.",
        "description": "Leads brand development, discovery, playlisting, and social growth.",
        "pages": ["pricing", "careers"],
        "section": "department_head",
        "order_index": 70,
        "vacant": True,
        "abbreviation": "CMO",
        "active": True,
    },
    {
        "slot_key": "dept-cto",
        "name": "Chief Technology Officer",
        "title": "CTO",
        "support_role": None,
        "message": "Our software is the future.",
        "description": "Architects the distribution engine, APIs, infrastructure, and security.",
        "pages": ["pricing", "careers"],
        "section": "department_head",
        "order_index": 80,
        "vacant": True,
        "abbreviation": "CTO",
        "active": True,
    },
    {
        "slot_key": "dept-cfo",
        "name": "Chief Financial Officer",
        "title": "CFO",
        "support_role": None,
        "message": "We keep the numbers clean.",
        "description": "Manages budgeting, reporting, and financial oversight.",
        "pages": ["pricing", "careers"],
        "section": "department_head",
        "order_index": 90,
        "vacant": True,
        "abbreviation": "CFO",
        "active": True,
    },
    {
        "slot_key": "dept-cro",
        "name": "Chief Revenue Officer",
        "title": "CRO",
        "support_role": None,
        "message": "We grow the company without losing the artist focus.",
        "description": "Guides partnerships, monetization, and long-term revenue strategy.",
        "pages": ["pricing", "careers"],
        "section": "department_head",
        "order_index": 100,
        "vacant": True,
        "abbreviation": "CRO",
        "active": True,
    },
]


class PartnerApplication(BaseModel):
    instagram: Optional[str] = None
    spotify: Optional[str] = None
    youtube: Optional[str] = None
    monthly_listeners: Optional[int] = None
    description: str


class PlanInquiryCreate(BaseModel):
    plan_type: str
    company_name: Optional[str] = None
    website: Optional[str] = None
    primary_genre: Optional[str] = None
    top_artist_link: Optional[str] = None
    team_size: Optional[int] = None
    roster_size: Optional[int] = None
    seat_count: Optional[int] = None
    seat_contacts: Optional[List[dict]] = None
    catalog_size: Optional[int] = None
    monthly_listeners: Optional[int] = None
    instagram: Optional[str] = None
    spotify: Optional[str] = None
    youtube: Optional[str] = None
    admin_1_name: Optional[str] = None
    admin_1_email: Optional[EmailStr] = None
    admin_2_name: Optional[str] = None
    admin_2_email: Optional[EmailStr] = None
    admin_3_name: Optional[str] = None
    admin_3_email: Optional[EmailStr] = None
    terms_accepted: Optional[bool] = None
    description: str


class CareerListingCreate(BaseModel):
    title: str
    department: str
    location: str
    employment_type: str = "full-time"
    summary: str
    description: str
    responsibilities: List[str] = []
    requirements: List[str] = []
    featured: bool = False
    active: bool = True
    salary_range: Optional[str] = None


class CareerListingUpdate(BaseModel):
    title: Optional[str] = None
    department: Optional[str] = None
    location: Optional[str] = None
    employment_type: Optional[str] = None
    summary: Optional[str] = None
    description: Optional[str] = None
    responsibilities: Optional[List[str]] = None
    requirements: Optional[List[str]] = None
    featured: Optional[bool] = None
    active: Optional[bool] = None
    salary_range: Optional[str] = None


class CareerListingGenerateRequest(BaseModel):
    title: Optional[str] = None
    department: Optional[str] = None
    location: Optional[str] = None
    employment_type: Optional[str] = None
    summary: Optional[str] = None
    description: Optional[str] = None
    responsibilities_text: Optional[str] = None
    requirements_text: Optional[str] = None
    salary_range: Optional[str] = None
    prompt: Optional[str] = None


class CareerApplicationCreate(BaseModel):
    listing_id: str
    listing_title: str
    full_name: str
    email: EmailStr
    location: Optional[str] = None
    portfolio_url: Optional[str] = None
    linkedin_url: Optional[str] = None
    resume_url: Optional[str] = None
    experience: Optional[str] = None
    cover_letter: str
    availability: Optional[str] = None


class CareerApplicationStatusUpdate(BaseModel):
    status: str
    notes: Optional[str] = None


class CareerApplicationBulkDeleteRequest(BaseModel):
    ids: List[str] = []


class PreSaveAudienceUpdate(BaseModel):
    status: Optional[str] = None
    tags: Optional[List[str]] = None
    notes: Optional[str] = None


class ArtistProfileSignupCreate(BaseModel):
    email: EmailStr
    name: Optional[str] = None
    source: Optional[str] = "public_profile"


class ArtistProfileCreate(BaseModel):
    name: str
    spotify_uri: Optional[str] = None
    apple_id: Optional[str] = None
    instagram: Optional[str] = None
    tiktok: Optional[str] = None
    youtube: Optional[str] = None
    website: Optional[str] = None
    notes: Optional[str] = None
    status: Optional[str] = "needs_links"
    tags: Optional[List[str]] = []
    is_new_artist: bool = False
    hometown: Optional[str] = None
    headline: Optional[str] = None
    press_kit_url: Optional[str] = None
    mailing_list_intro: Optional[str] = None


class ArtistProfileUpdate(BaseModel):
    name: Optional[str] = None
    spotify_uri: Optional[str] = None
    apple_id: Optional[str] = None
    instagram: Optional[str] = None
    tiktok: Optional[str] = None
    youtube: Optional[str] = None
    website: Optional[str] = None
    notes: Optional[str] = None
    status: Optional[str] = None
    tags: Optional[List[str]] = None
    is_new_artist: Optional[bool] = None
    hometown: Optional[str] = None
    headline: Optional[str] = None
    press_kit_url: Optional[str] = None
    mailing_list_intro: Optional[str] = None


class PublicArtistProfileResponse(BaseModel):
    id: str
    name: str
    public_slug: str
    spotify_uri: Optional[str] = None
    apple_id: Optional[str] = None
    instagram: Optional[str] = None
    tiktok: Optional[str] = None
    youtube: Optional[str] = None
    website: Optional[str] = None
    notes: Optional[str] = None
    tags: List[str] = []
    status: Optional[str] = None
    releases: List[dict] = []
    hometown: Optional[str] = None
    headline: Optional[str] = None
    press_kit_url: Optional[str] = None
    mailing_list_intro: Optional[str] = None
    signup_count: int = 0
    featured_release: Optional[dict] = None


class ReleaseCommentCreate(BaseModel):
    message: str


class ReleaseApprovalRequestCreate(BaseModel):
    assignee_email: EmailStr
    assignee_name: Optional[str] = None
    note: Optional[str] = None
    due_at: Optional[str] = None
    request_type: Optional[str] = "general"


class ReleaseApprovalDecisionUpdate(BaseModel):
    status: str
    message: Optional[str] = None


class NotificationReadUpdate(BaseModel):
    is_read: bool = True


class PublicTakedownRequestCreate(BaseModel):
    name: str
    email: EmailStr
    infringing_link: str
    reason: str


class BadgeEligibilityCheckCreate(BaseModel):
    youtube_url: str

class WithdrawalRequest(BaseModel):
    amount: float
    payment_method: str
    payment_details: str


class PayoutProfileUpdate(BaseModel):
    payment_method: str
    payment_details: str


class BankAdjustmentRequest(BaseModel):
    target_user_id: str
    amount: float
    reason: str

class ForgotPasswordRequest(BaseModel):
    email: EmailStr

class ResetPasswordRequest(BaseModel):
    token: str
    password: str

# Create the app
app = FastAPI(title="The Record Base API")
api_router = APIRouter(prefix="/api")
_catalog_reconciliation_task: Optional[asyncio.Task] = None
_catalog_reconciliation_stop = asyncio.Event()
_billing_trial_reminder_task: Optional[asyncio.Task] = None
_billing_trial_reminder_stop = asyncio.Event()
_chromaprint_reconciliation_cursor: Optional[str] = None
ensure_upload_dirs()
app.mount("/uploads", StaticFiles(directory="uploads"), name="uploads")


@app.middleware("http")
async def maintenance_mode_middleware(request: Request, call_next):
    allowed_during_maintenance = {
        "/api/public/site-status",
        "/api/public/music-note-badge-check",
    }
    if MAINTENANCE_MODE and request.url.path.startswith("/api/") and request.url.path not in allowed_during_maintenance:
        return JSONResponse(
            status_code=503,
            content={
                "detail": MAINTENANCE_MESSAGE,
                "code": "maintenance",
                "maintenance_mode": True,
            },
        )
    return await call_next(request)

# Auth routes
@api_router.post("/auth/register")
async def register(user_data: UserRegister, response: Response, request: Request):
    email = user_data.email.lower()
    existing = await db.users.find_one({"email": email})
    if existing:
        raise HTTPException(status_code=400, detail="Email already registered")

    age = calculate_age(user_data.dob)
    if age is None:
        raise HTTPException(status_code=400, detail="Date of birth is required")
    if age < 13:
        raise HTTPException(status_code=400, detail="You must be at least 13 years old to register")
    guardian_name = (user_data.guardian_name or "").strip() or None
    if 13 <= age < 18:
        if not guardian_name:
            raise HTTPException(status_code=400, detail="Parent or guardian name is required for artists under 18")
        if not user_data.guardian_agreement:
            raise HTTPException(status_code=400, detail="Parent or guardian agreement is required for artists under 18")

    hashed = hash_password(user_data.password)
    user_doc = {
        "email": email,
        "password_hash": hashed,
        "name": user_data.name,
        "role": "artist",
        "power_level": ROLE_POWER_LEVELS["artist"],
        "seat_title": ROLE_SEAT_TITLES["artist"],
        "seat_department": ROLE_DEPARTMENTS["artist"],
        "seat_status": SEAT_STATUS_ACTIVE,
        "agreement_version_accepted": 3,
        "label_name": None,
        "artist_name": None,
        "legal_name": None,
        "compliance_status": "PENDING",
        "dob": user_data.dob,
        "guardian_name": guardian_name,
        "guardian_agreement": bool(user_data.guardian_agreement),
        "plan": None,
        "onboarding_complete": False,
        "team_id": None,
        "team_access_enabled": False,
        "enterprise_portal_enabled": False,
        "enterprise_access_enabled": False,
        "enterprise_partner": False,
        "team_seat_limit": None,
        "seat_limit": None,
        "max_team_seats": None,
        "w9_uploaded": False,
        "w9_verified": False,
        "bank_balance": 0.0,
        "wallet_balance": 0.0,
        "created_at": datetime.now(timezone.utc).isoformat()
    }
    result = await db.users.insert_one(user_doc)
    user_id = str(result.inserted_id)
    
    access_token = create_access_token(user_id, email)
    refresh_token = create_refresh_token(user_id)
    
    set_auth_cookies(response, access_token, refresh_token)

    await log_legal_consent(
        user_id=user_id,
        email=email,
        request=request,
        accepted_terms=user_data.agreement_version or "master_agreement_v3",
        guardian_name=guardian_name,
        dob=user_data.dob,
    )
    
    return {
        "id": user_id,
        "email": email,
        "name": user_data.name,
        "role": user_doc["role"],
        "power_level": user_doc["power_level"],
        "seat_title": user_doc["seat_title"],
        "seat_department": user_doc["seat_department"],
        "seat_status": user_doc["seat_status"],
        "onboarding_complete": False,
        "team_access_enabled": False,
        "enterprise_portal_enabled": False,
        "enterprise_access_enabled": False,
        "enterprise_partner": False,
        "team_seat_limit": None,
        "seat_limit": None,
        "max_team_seats": None,
        "compliance_status": "PENDING",
        "agreement_version_accepted": 3,
        "w9_uploaded": False,
        "w9_verified": False,
        "created_at": user_doc["created_at"],
        "has_paid_subscription": False,
        "active_paid_plan": None,
        "token": access_token
    }

@api_router.post("/auth/login")
async def login(credentials: UserLogin, response: Response, request: Request):
    email = credentials.email.lower()
    identifier = f"{request.client.host}:{email}"
    
    # Check brute force
    attempts = await db.login_attempts.find_one({"identifier": identifier})
    if attempts and attempts.get("count", 0) >= 5:
        lockout_time = attempts.get("locked_until")
        if lockout_time and datetime.fromisoformat(lockout_time) > datetime.now(timezone.utc):
            raise HTTPException(status_code=429, detail="Too many failed attempts. Try again later.")
    
    user = await db.users.find_one({"email": email})
    if not user:
        await increment_login_attempts(identifier)
        raise HTTPException(status_code=401, detail="Invalid credentials")

    ban_message = get_active_ban_message(user)
    if ban_message:
        raise HTTPException(status_code=403, detail=ban_message)
    
    if not verify_password(credentials.password, user["password_hash"]):
        await increment_login_attempts(identifier)
        raise HTTPException(status_code=401, detail="Invalid credentials")
    
    # Clear attempts on success
    await db.login_attempts.delete_one({"identifier": identifier})
    
    user_id = str(user["_id"])
    access_token = create_access_token(user_id, email)
    refresh_token = create_refresh_token(user_id)
    
    set_auth_cookies(response, access_token, refresh_token)
    subscription = await get_active_paid_subscription_best_effort({"_id": user_id})
    
    return {
        "id": user_id,
        "email": user["email"],
        "name": user["name"],
        "role": user["role"],
        "power_level": get_user_power_level(user),
        "seat_title": get_user_seat_title(user),
        "seat_department": get_user_seat_department(user),
        "seat_status": get_user_seat_status(user),
        "label_name": user.get("label_name"),
        "artist_name": user.get("artist_name"),
        "legal_name": user.get("legal_name"),
        "plan": user.get("plan"),
        "active_paid_plan": subscription.get("plan") if subscription else None,
        "has_paid_subscription": bool(subscription),
        "subscription_expires_at": subscription.get("expires_at") if subscription else None,
        "onboarding_complete": user.get("onboarding_complete", False),
        "team_id": user.get("team_id"),
        "team_access_enabled": user.get("team_access_enabled", False),
        "enterprise_portal_enabled": user.get("enterprise_portal_enabled", False),
        "enterprise_access_enabled": user.get("enterprise_access_enabled", False),
        "enterprise_partner": user.get("enterprise_partner", False),
        "team_seat_limit": user.get("team_seat_limit"),
        "seat_limit": user.get("seat_limit"),
        "max_team_seats": user.get("max_team_seats"),
        "compliance_status": get_compliance_status(user),
        "agreement_version_accepted": get_agreement_version_accepted(user),
        "w9_uploaded": has_uploaded_w9(user),
        "w9_verified": is_w9_verified(user),
        "created_at": user.get("created_at"),
        "bank_balance": get_user_available_funds(user),
        "token": access_token
    }

async def increment_login_attempts(identifier: str):
    await db.login_attempts.update_one(
        {"identifier": identifier},
        {
            "$inc": {"count": 1},
            "$set": {"locked_until": (datetime.now(timezone.utc) + timedelta(minutes=15)).isoformat()}
        },
        upsert=True
    )

@api_router.post("/auth/logout")
async def logout(response: Response):
    response.delete_cookie("access_token", path="/")
    response.delete_cookie("refresh_token", path="/")
    response.delete_cookie(OWNER_VAULT_ACCESS_COOKIE, path="/")
    response.delete_cookie(OWNER_VAULT_FILE_ACCESS_COOKIE, path="/")
    return {"message": "Logged out"}


@api_router.post("/user/accept-agreement")
async def accept_agreement(request: Request):
    user = await get_current_user(request)
    now = datetime.now(timezone.utc).isoformat()
    client_ip = request.headers.get("x-forwarded-for", "").split(",")[0].strip() or (request.client.host if request.client else None)
    user_agent = request.headers.get("user-agent")

    await db.users.update_one(
        {"_id": ObjectId(user["_id"])},
        {"$set": {"agreement_version_accepted": 3, "agreement_accepted_at": now, "agreement_accepted_ip_address": client_ip, "agreement_accepted_user_agent": user_agent, "updated_at": now}},
    )
    await db.legal_consents.insert_one({
        "id": str(uuid.uuid4()),
        "user_id": user["_id"],
        "user_email": user.get("email"),
        "accepted_terms": "master_agreement_v3",
        "agreement_version_accepted": 3,
        "accepted_at": now,
        "ip_address": client_ip,
        "user_agent": user_agent,
    })
    return {"message": "Agreement accepted", "agreement_version_accepted": 3, "accepted_at": now, "ip_address": client_ip}

@api_router.get("/auth/me")
async def get_me(request: Request):
    user = await get_current_user(request)
    return {
        "id": user["_id"],
        "email": user["email"],
        "name": user["name"],
        "role": user["role"],
        "power_level": get_user_power_level(user),
        "seat_title": get_user_seat_title(user),
        "seat_department": get_user_seat_department(user),
        "seat_status": get_user_seat_status(user),
        "label_name": user.get("label_name"),
        "artist_name": user.get("artist_name"),
        "legal_name": user.get("legal_name"),
        "plan": user.get("plan"),
        "active_paid_plan": user.get("active_paid_plan"),
        "has_paid_subscription": user.get("has_paid_subscription", False),
        "subscription_expires_at": user.get("subscription_expires_at"),
        "onboarding_complete": user.get("onboarding_complete", False),
        "team_id": user.get("team_id"),
        "team_access_enabled": user.get("team_access_enabled", False),
        "enterprise_portal_enabled": user.get("enterprise_portal_enabled", False),
        "enterprise_access_enabled": user.get("enterprise_access_enabled", False),
        "enterprise_partner": user.get("enterprise_partner", False),
        "team_seat_limit": user.get("team_seat_limit"),
        "seat_limit": user.get("seat_limit"),
        "max_team_seats": user.get("max_team_seats"),
        "compliance_status": get_compliance_status(user),
        "agreement_version_accepted": get_agreement_version_accepted(user),
        "w9_uploaded": has_uploaded_w9(user),
        "w9_verified": is_w9_verified(user),
        "wallet_balance": get_user_available_funds(user),
        "bank_balance": get_user_available_funds(user),
        "created_at": user.get("created_at")
    }


@api_router.post("/compliance/upload")
async def upload_compliance_document(request: Request, file: UploadFile = File(...)):
    user = await get_current_user(request)
    require_non_viewer(user, "Viewer accounts cannot upload compliance documents")

    extension = validate_compliance_upload(file)
    timestamp = datetime.now(timezone.utc).strftime("%Y%m%d%H%M%S")
    legal_name = _sanitize_drive_component(user.get("legal_name") or user.get("artist_name") or user.get("name") or "Unknown", fallback="Unknown")
    stored_name = f"{user['_id']}_{legal_name}_TaxForm_{timestamp}{extension}"
    stored_path = build_compliance_storage_path(stored_name)

    contents = await file.read()
    await file.close()
    if not contents:
        raise HTTPException(status_code=400, detail="Compliance document is empty")

    COMPLIANCE_UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
    stored_path.write_bytes(encrypt_compliance_document(contents))
    del contents

    now = datetime.now(timezone.utc)
    update_fields = {
        "w9_uploaded": True,
        "w9_verified": False,
        "compliance_status": "PENDING",
        "compliance_document_path": f"secure_docs/compliance/{stored_name}.enc",
        "w9_document_path": f"secure_docs/compliance/{stored_name}.enc",
        "compliance_drive_file_id": None,
        "w9_drive_file_id": None,
        "compliance_drive_folder_id": None,
        "w9_drive_folder_id": None,
        "compliance_drive_file_name": stored_name,
        "compliance_drive_mime_type": file.content_type or "application/octet-stream",
        "w9_uploaded_at": now.isoformat(),
        "updated_at": now.isoformat(),
    }
    user_record_id = resolve_user_record_id(user.get("_id"))
    update_result = await db.users.update_one({"_id": user_record_id}, {"$set": update_fields})
    if not getattr(update_result, "matched_count", 0) and user_record_id != str(user_record_id):
        await db.users.update_one({"_id": str(user_record_id)}, {"$set": update_fields})
    return {
        "message": "Compliance document uploaded",
        "uploaded": True,
        "file_path": update_fields["w9_document_path"],
        "compliance_status": update_fields["compliance_status"],
        "drive_file_name": update_fields["compliance_drive_file_name"],
    }

@api_router.post("/auth/refresh")
async def refresh_token(request: Request, response: Response):
    refresh_tok = request.cookies.get("refresh_token")
    if not refresh_tok:
        raise HTTPException(status_code=401, detail="No refresh token")
    try:
        payload = jwt.decode(refresh_tok, get_jwt_secret(), algorithms=[JWT_ALGORITHM], options={"verify_exp": False})
        if payload.get("type") != "refresh":
            raise HTTPException(status_code=401, detail="Invalid token type")
        user = await db.users.find_one({"_id": ObjectId(payload["sub"])})
        if not user:
            raise HTTPException(status_code=401, detail="User not found")
        access_token = create_access_token(str(user["_id"]), user["email"])
        set_auth_cookies(response, access_token, refresh_tok)
        return {"message": "Token refreshed", "token": access_token}
    except jwt.ExpiredSignatureError:
        raise HTTPException(status_code=401, detail="Refresh token expired")
    except jwt.InvalidTokenError:
        raise HTTPException(status_code=401, detail="Invalid refresh token")

# Password Reset
@api_router.post("/auth/forgot-password")
async def forgot_password(data: ForgotPasswordRequest):
    email = data.email.lower()
    user = await db.users.find_one({"email": email})
    # Always return success to prevent email enumeration
    if not user:
        return {"message": "If that email exists, a reset link has been sent."}
    
    # Generate reset token (expires in 1 hour)
    reset_token = secrets.token_urlsafe(32)
    await db.password_resets.update_one(
        {"email": email},
        {"$set": {
            "email": email,
            "token": reset_token,
            "expires_at": (datetime.now(timezone.utc) + timedelta(hours=1)).isoformat(),
            "used": False
        }},
        upsert=True
    )
    
    frontend_url = os.environ.get("FRONTEND_URL", "http://localhost:3000")
    reset_link = f"{frontend_url}/reset-password?token={reset_token}"
    
    html = f"""
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; background: #0a0a0a; padding: 32px; border-radius: 12px;">
        <div style="text-align: center; margin-bottom: 24px;">
            <div style="display: inline-block; background: #0070f3; width: 40px; height: 40px; border-radius: 8px; line-height: 40px; color: white; font-weight: bold; font-size: 20px;">R</div>
        </div>
        <h2 style="color: #ffffff; text-align: center; margin: 0 0 8px 0; font-size: 20px;">Reset Your Password</h2>
        <p style="color: #9ca3af; text-align: center; margin: 0 0 24px 0; font-size: 14px;">
            Click the button below to set a new password. This link expires in 1 hour.
        </p>
        <div style="text-align: center; margin-bottom: 24px;">
            <a href="{reset_link}" style="display: inline-block; background: #0070f3; color: white; text-decoration: none; padding: 12px 32px; border-radius: 8px; font-weight: 600; font-size: 14px;">
                Reset Password
            </a>
        </div>
        <p style="color: #4b5563; text-align: center; font-size: 12px; margin: 0;">
            If you didn't request this, you can safely ignore this email.
        </p>
        <p style="color: #6b7280; text-align: center; font-size: 12px; margin-top: 16px;">
            The Record Base
        </p>
    </div>
    """
    
    await send_notification_email(
        to_email=email,
        subject="Reset your password - The Record Base",
        html=html
    )
    
    return {"message": "If that email exists, a reset link has been sent."}

@api_router.post("/auth/reset-password")
async def reset_password(data: ResetPasswordRequest):
    record = await db.password_resets.find_one({"token": data.token, "used": False})
    if not record:
        raise HTTPException(status_code=400, detail="Invalid or expired reset link")
    
    if datetime.fromisoformat(record["expires_at"]) < datetime.now(timezone.utc):
        raise HTTPException(status_code=400, detail="Reset link has expired")
    
    if len(data.password) < 8:
        raise HTTPException(status_code=400, detail="Password must be at least 8 characters")
    
    hashed = hash_password(data.password)
    await db.users.update_one({"email": record["email"]}, {"$set": {"password_hash": hashed}})
    await db.password_resets.update_one({"token": data.token}, {"$set": {"used": True}})
    
    return {"message": "Password reset successfully. You can now log in."}

@api_router.post("/payments/create-checkout")
async def create_checkout(request: Request):
    user = await get_current_user(request)
    body = await request.json()
    origin_url = body.get("origin_url", "")
    plan = body.get("plan", "label")
    referral_slug = (body.get("referral_slug") or "").strip().lower()
    promo_code_input = (body.get("promo_code") or "").strip()
    application_id = (body.get("application_id") or "").strip()
    
    if not origin_url:
        raise HTTPException(status_code=400, detail="Origin URL required")
    
    plan_config = get_paid_plan_config(plan)
    if not STRIPE_API_KEY:
        raise HTTPException(status_code=500, detail="Stripe not configured")
    enterprise_application = None
    if plan == "enterprise":
        enterprise_application = await get_approved_enterprise_application_for_user(user, application_id or None)
        if not enterprise_application:
            raise HTTPException(
                status_code=403,
                detail="Enterprise checkout is only available after CAO approval. Please wait for the approval email.",
            )
    
    success_url = f"{origin_url}/payment/success?session_id={{CHECKOUT_SESSION_ID}}"
    cancel_url = f"{origin_url}/pricing"
    referral_page = None
    discounts = None
    metadata = {
        "user_id": str(user["_id"]),
        "user_email": user["email"],
        "plan": plan,
        "price_id": plan_config["price_id"],
    }
    if enterprise_application:
        metadata["enterprise_application_id"] = enterprise_application.get("id")
        enterprise_seat_contacts = enterprise_application.get("seat_contacts") or []
        enterprise_seat_count = enterprise_application.get("seat_count") or len(enterprise_seat_contacts)
        try:
            enterprise_seat_count = max(int(enterprise_seat_count), 0)
        except Exception:
            enterprise_seat_count = len(enterprise_seat_contacts)
        enterprise_extra_seats = max(enterprise_seat_count - 10, 0)
        metadata["enterprise_seat_count"] = str(enterprise_seat_count)
        metadata["enterprise_extra_seats"] = str(enterprise_extra_seats)
    trial_offer = get_trial_offer_state(user)
    trial_offer_active = bool(trial_offer and trial_offer.get("visible") and trial_offer.get("plan") == plan)

    current_subscription = await get_active_paid_subscription(user)
    if current_subscription:
        current_plan = (current_subscription.get("plan") or "").strip().lower()
        current_rank = get_paid_plan_upgrade_rank(current_plan)
        target_rank = get_paid_plan_upgrade_rank(plan)
        if current_plan and current_plan == plan:
            pass
        elif current_rank > target_rank >= 0:
            raise HTTPException(
                status_code=400,
                detail="Plan downgrades are not available from checkout. Please contact support if you need help changing plans.",
            )
        elif current_rank >= 0 and target_rank > current_rank:
            metadata["upgrade_from_plan"] = current_plan
            metadata["upgrade_from_transaction_id"] = current_subscription.get("id")
            metadata["upgrade_from_session_id"] = current_subscription.get("session_id")

    if referral_slug:
        referral_page = await db.affiliate_pages.find_one({"slug": normalize_affiliate_slug(referral_slug)}, {"_id": 0})
        if referral_page and referral_page.get("active", True):
            referral_promo_code = resolve_affiliate_promo_code(referral_page)
            cancel_url = f"{origin_url}/pricing?ref={quote_plus(referral_page.get('slug') or referral_slug)}"
            metadata.update({
                "referral_slug": referral_page.get("slug"),
                "affiliate_page_id": referral_page.get("id"),
                "affiliate_name": referral_page.get("name"),
                "affiliate_promo_code": referral_promo_code,
            })
            promo_code_input = promo_code_input or referral_promo_code or ""

    if promo_code_input:
        promo_code_id = await resolve_stripe_promotion_code_id(promo_code_input)
        if promo_code_id:
            discounts = [{"promotion_code": promo_code_id}]
            metadata["promo_code"] = promo_code_input
        elif referral_page and referral_page.get("stripe_promotion_code_id"):
            discounts = [{"promotion_code": referral_page["stripe_promotion_code_id"]}]
            metadata["promo_code"] = referral_page.get("promo_code") or promo_code_input
        else:
            metadata["promo_code"] = promo_code_input
            metadata["promo_code_lookup"] = "not_found"
    elif referral_page and referral_page.get("stripe_promotion_code_id"):
        discounts = [{"promotion_code": referral_page["stripe_promotion_code_id"]}]

    line_items = [
        {
            "price": plan_config["price_id"],
            "quantity": 1,
        }
    ]
    if plan == "enterprise" and enterprise_application:
        enterprise_extra_seats = max(int(metadata.get("enterprise_extra_seats") or 0), 0)
        if enterprise_extra_seats > 0:
            line_items.append({
                "price_data": {
                    "currency": "usd",
                    "unit_amount": 200,
                    "product_data": {
                        "name": "Additional Enterprise Seat",
                        "description": "Additional white-label seat beyond the included 10 seats",
                    },
                    "recurring": {
                        "interval": "month",
                    },
                },
                "quantity": enterprise_extra_seats,
            })

    session_kwargs = {
        "mode": "subscription",
        "success_url": success_url,
        "cancel_url": cancel_url,
        "client_reference_id": str(user["_id"]),
        "customer_email": user["email"],
        "line_items": line_items,
        "metadata": metadata,
    }
    if trial_offer_active:
        session_kwargs["subscription_data"] = {
            "trial_period_days": TRIAL_OFFER_DAYS,
            "metadata": {
                "trial_offer_status": trial_offer.get("status"),
                "trial_offer_plan": trial_offer.get("plan"),
                "trial_offer_granted_at": trial_offer.get("granted_at") or "",
            },
        }
        metadata["trial_offer_applied"] = "true"
        metadata["trial_offer_plan"] = plan
    if discounts:
        session_kwargs["discounts"] = discounts
    else:
        session_kwargs["allow_promotion_codes"] = True

    try:
        session = await asyncio.to_thread(stripe.checkout.Session.create, **session_kwargs)
    except Exception as exc:
        logger.exception("Stripe checkout session creation failed for user %s and plan %s", user.get("email"), plan)
        raise HTTPException(status_code=502, detail=f"Stripe checkout failed: {exc}") from exc
    
    # Create payment transaction record
    await db.payment_transactions.insert_one({
        "id": str(uuid.uuid4()),
        "session_id": session.id,
        "user_id": user["_id"],
        "user_email": user["email"],
        "amount": None,
        "currency": "usd",
        "plan": plan,
        "purpose": "plan_subscription",
        "price_id": plan_config["price_id"],
        "payment_status": "pending",
        "referral_slug": referral_page.get("slug") if referral_page else None,
        "affiliate_page_id": referral_page.get("id") if referral_page else None,
        "affiliate_name": referral_page.get("name") if referral_page else None,
        "affiliate_promo_code": resolve_affiliate_promo_code(referral_page) if referral_page else None,
        "upgrade_from_plan": metadata.get("upgrade_from_plan"),
        "upgrade_from_transaction_id": metadata.get("upgrade_from_transaction_id"),
        "upgrade_from_session_id": metadata.get("upgrade_from_session_id"),
        "enterprise_application_id": metadata.get("enterprise_application_id"),
        "enterprise_seat_count": metadata.get("enterprise_seat_count"),
        "enterprise_extra_seats": metadata.get("enterprise_extra_seats"),
        "trial_offer_applied": trial_offer_active,
        "trial_offer_plan": plan if trial_offer_active else None,
        "created_at": datetime.now(timezone.utc).isoformat()
    })
    
    return {"url": session.url, "session_id": session.id}


@api_router.post("/payments/create-video-checkout")
async def create_video_checkout(request: Request):
    user = await get_current_user(request)
    body = await request.json()
    origin_url = body.get("origin_url", "")
    release_id = (body.get("release_id") or "").strip()
    promo_code_input = (body.get("promo_code") or "").strip()

    if not origin_url:
        raise HTTPException(status_code=400, detail="Origin URL required")
    if not release_id:
        raise HTTPException(status_code=400, detail="Release ID required")

    release = await db.releases.find_one({"id": release_id})
    if not release:
        raise HTTPException(status_code=404, detail="Release not found")
    if not can_access_release(user, release):
        raise HTTPException(status_code=403, detail="Access denied")
    if not has_video_distribution_access(user):
        raise HTTPException(status_code=403, detail="Viewer accounts cannot start video checkout")
    if (release.get("distribution_mode") or "music").strip().lower() != "video":
        raise HTTPException(status_code=400, detail="This checkout is only for video distribution releases")
    if not await is_vevo_channel_ready(release):
        raise HTTPException(status_code=400, detail="Set up a Vevo channel in the dashboard before starting video payment")

    release_marked_paid = is_release_marked_video_paid(release)
    paid_transaction_exists = await has_paid_video_distribution_transaction(release_id)
    if release_marked_paid and paid_transaction_exists:
        raise HTTPException(status_code=400, detail="This video release is already paid for")
    if release_marked_paid and not paid_transaction_exists:
        logger.warning(
            "Clearing stale video payment state for release %s before creating checkout",
            release_id,
        )
        await db.releases.update_one(
            {"id": release_id},
            {"$set": {
                "video_distribution_payment_status": "unpaid",
                "video_distribution_paid_at": None,
                "video_distribution_checkout_session_id": None,
                "video_distribution_amount_total": None,
                "video_distribution_currency": None,
                "updated_at": datetime.now(timezone.utc).isoformat(),
            }}
        )

    video_config = get_video_distribution_config()
    success_url = f"{origin_url}/payment/success?session_id={{CHECKOUT_SESSION_ID}}&flow=video"
    cancel_url = f"{origin_url}/upload?mode=video&releaseId={release_id}"

    metadata = {
        "user_id": str(user["_id"]),
        "user_email": user["email"],
        "purpose": "video_distribution",
        "release_id": release_id,
        "price_id": video_config["price_id"],
    }

    discounts = None
    if promo_code_input:
        promo_code_id = await resolve_stripe_promotion_code_id(promo_code_input)
        if promo_code_id:
            discounts = [{"promotion_code": promo_code_id}]
            metadata["promo_code"] = promo_code_input
        else:
            metadata["promo_code"] = promo_code_input
            metadata["promo_code_lookup"] = "not_found"

    session_kwargs = {
        "mode": "payment",
        "success_url": success_url,
        "cancel_url": cancel_url,
        "client_reference_id": str(user["_id"]),
        "customer_email": user["email"],
        "line_items": [
            {
                "price": video_config["price_id"],
                "quantity": 1,
            }
        ],
        "metadata": metadata,
    }
    if discounts:
        session_kwargs["discounts"] = discounts
    else:
        session_kwargs["allow_promotion_codes"] = True

    try:
        session = await asyncio.to_thread(stripe.checkout.Session.create, **session_kwargs)
    except Exception as exc:
        logger.exception("Stripe checkout session creation failed for video release %s", release_id)
        raise HTTPException(status_code=502, detail=f"Stripe checkout failed: {exc}") from exc

    await db.payment_transactions.insert_one({
        "id": str(uuid.uuid4()),
        "session_id": session.id,
        "user_id": user["_id"],
        "user_email": user["email"],
        "amount": None,
        "amount_total": None,
        "currency": "usd",
        "purpose": "video_distribution",
        "release_id": release_id,
        "price_id": video_config["price_id"],
        "payment_status": "pending",
        "status": "open",
        "created_at": datetime.now(timezone.utc).isoformat(),
    })

    await db.releases.update_one(
        {"id": release_id},
        {"$set": {
            "video_distribution_payment_status": "pending",
            "video_distribution_checkout_session_id": session.id,
            "video_distribution_price_id": video_config["price_id"],
            "updated_at": datetime.now(timezone.utc).isoformat(),
        }}
    )

    return {"url": session.url, "session_id": session.id, "release_id": release_id}


@api_router.post("/payments/create-vevo-channel-checkout")
async def create_vevo_channel_checkout(request: Request):
    user = await get_current_user(request)
    body = await request.json()
    origin_url = body.get("origin_url", "")
    release_id = (body.get("release_id") or "").strip()
    promo_code_input = (body.get("promo_code") or "").strip()

    if not origin_url:
        raise HTTPException(status_code=400, detail="Origin URL required")
    vevo_config = get_vevo_channel_creation_config()
    is_release_flow = bool(release_id)
    if is_release_flow:
        release = await db.releases.find_one({"id": release_id})
        if not release:
            raise HTTPException(status_code=404, detail="Release not found")
        if not can_access_release(user, release):
            raise HTTPException(status_code=403, detail="Access denied")
        if (release.get("distribution_mode") or "music").strip().lower() != "video":
            raise HTTPException(status_code=400, detail="This checkout is only for video distribution releases")
        if (release.get("vevo_channel_action") or "").strip().lower() != "create":
            raise HTTPException(status_code=400, detail="This release is not requesting a new Vevo channel")
        if (release.get("vevo_channel_review_status") or "").strip().lower() != "approved":
            raise HTTPException(status_code=400, detail="This Vevo channel request must be approved before payment can start")

        release_marked_paid = (release.get("vevo_channel_payment_status") or "").strip().lower() == "paid" or bool(release.get("vevo_channel_paid_at"))
        paid_transaction_exists = await has_paid_vevo_channel_transaction(release_id)
        if release_marked_paid and paid_transaction_exists:
            raise HTTPException(status_code=400, detail="This Vevo channel request is already paid for")
        if release_marked_paid and not paid_transaction_exists:
            logger.warning(
                "Clearing stale Vevo payment state for release %s before creating checkout",
                release_id,
            )
            await db.releases.update_one(
                {"id": release_id},
                {"$set": {
                    "vevo_channel_payment_status": "unpaid",
                    "vevo_channel_paid_at": None,
                    "vevo_channel_checkout_session_id": None,
                    "vevo_channel_price_id": None,
                    "vevo_channel_product_id": None,
                    "updated_at": datetime.now(timezone.utc).isoformat(),
                }}
            )

    success_url = (
        f"{origin_url}/payment/success?session_id={{CHECKOUT_SESSION_ID}}&flow=vevo_channel"
        if is_release_flow
        else f"{origin_url}/payment/success?session_id={{CHECKOUT_SESSION_ID}}&flow=vevo_channel_signup"
    )
    cancel_url = (
        f"{origin_url}/music?type=video&tab=vevo&releaseId={release_id}"
        if is_release_flow
        else f"{origin_url}/vevo/create"
    )

    metadata = {
        "user_id": str(user["_id"]),
        "user_email": user["email"],
        "purpose": "vevo_channel_creation",
        "release_id": release_id,
        "price_id": vevo_config["price_id"],
        "product_id": vevo_config["product_id"],
    }

    discounts = None
    if promo_code_input:
        promo_code_id = await resolve_stripe_promotion_code_id(promo_code_input)
        if promo_code_id:
            discounts = [{"promotion_code": promo_code_id}]
            metadata["promo_code"] = promo_code_input
        else:
            metadata["promo_code"] = promo_code_input
            metadata["promo_code_lookup"] = "not_found"

    session_kwargs = {
        "mode": "payment",
        "success_url": success_url,
        "cancel_url": cancel_url,
        "client_reference_id": str(user["_id"]),
        "customer_email": user["email"],
        "line_items": [
            {
                "price": vevo_config["price_id"],
                "quantity": 1,
            }
        ],
        "metadata": metadata,
    }
    if discounts:
        session_kwargs["discounts"] = discounts
    else:
        session_kwargs["allow_promotion_codes"] = True

    try:
        session = await asyncio.to_thread(stripe.checkout.Session.create, **session_kwargs)
    except Exception as exc:
        logger.exception("Stripe checkout session creation failed for Vevo channel release %s", release_id)
        raise HTTPException(status_code=502, detail=f"Stripe checkout failed: {exc}") from exc

    await db.payment_transactions.insert_one({
        "id": str(uuid.uuid4()),
        "session_id": session.id,
        "user_id": user["_id"],
        "user_email": user["email"],
        "amount": None,
        "amount_total": None,
        "currency": "usd",
        "purpose": "vevo_channel_creation" if is_release_flow else "vevo_channel_signup",
        "release_id": release_id or None,
        "price_id": vevo_config["price_id"],
        "product_id": vevo_config["product_id"],
        "payment_status": "pending",
        "status": "open",
        "created_at": datetime.now(timezone.utc).isoformat(),
    })

    if is_release_flow:
        await db.releases.update_one(
            {"id": release_id},
            {"$set": {
                "vevo_channel_payment_status": "pending",
                "vevo_channel_checkout_session_id": session.id,
                "vevo_channel_price_id": vevo_config["price_id"],
                "vevo_channel_product_id": vevo_config["product_id"],
                "updated_at": datetime.now(timezone.utc).isoformat(),
            }}
        )

    return {"url": session.url, "session_id": session.id, "release_id": release_id}


@api_router.post("/payments/create-vevo-channel-signup-checkout")
async def create_vevo_channel_signup_checkout(request: Request):
    user = await get_current_user(request)
    body = await request.json()
    origin_url = body.get("origin_url", "")
    promo_code_input = (body.get("promo_code") or "").strip()

    if not origin_url:
        raise HTTPException(status_code=400, detail="Origin URL required")

    vevo_config = get_vevo_channel_creation_config()
    signup_id = str(uuid.uuid4())
    now = datetime.now(timezone.utc).isoformat()
    signup_doc = {
        "id": signup_id,
        "user_id": user["_id"],
        "user_email": user["email"],
        "artist_name": None,
        "vevo_channel_name": None,
        "pr_photo_url": None,
        "youtube_oac_link": None,
        "label_name": user.get("label_name") or user.get("artist_name") or None,
        "contact_name": user.get("name") or user.get("artist_name") or None,
        "contact_email": user.get("email"),
        "notes": None,
        "payment_status": "pending",
        "review_status": "pending",
        "review_notes": None,
        "reviewed_at": None,
        "reviewed_by": None,
        "checkout_session_id": None,
        "price_id": vevo_config["price_id"],
        "product_id": vevo_config["product_id"],
        "paid_at": None,
        "submitted_at": None,
        "created_at": now,
        "updated_at": now,
    }
    await db.vevo_channel_signups.insert_one(signup_doc)

    success_url = f"{origin_url}/payment/success?session_id={{CHECKOUT_SESSION_ID}}&flow=vevo_channel_signup"
    cancel_url = f"{origin_url}/vevo/create"
    metadata = {
        "user_id": str(user["_id"]),
        "user_email": user["email"],
        "purpose": "vevo_channel_signup",
        "signup_id": signup_id,
        "price_id": vevo_config["price_id"],
        "product_id": vevo_config["product_id"],
    }

    discounts = None
    if promo_code_input:
        promo_code_id = await resolve_stripe_promotion_code_id(promo_code_input)
        if promo_code_id:
            discounts = [{"promotion_code": promo_code_id}]
            metadata["promo_code"] = promo_code_input
        else:
            metadata["promo_code"] = promo_code_input
            metadata["promo_code_lookup"] = "not_found"

    session_kwargs = {
        "mode": "payment",
        "success_url": success_url,
        "cancel_url": cancel_url,
        "client_reference_id": str(user["_id"]),
        "customer_email": user["email"],
        "line_items": [
            {
                "price": vevo_config["price_id"],
                "quantity": 1,
            }
        ],
        "metadata": metadata,
    }
    if discounts:
        session_kwargs["discounts"] = discounts
    else:
        session_kwargs["allow_promotion_codes"] = True

    try:
        session = await asyncio.to_thread(stripe.checkout.Session.create, **session_kwargs)
    except Exception as exc:
        logger.exception("Stripe checkout session creation failed for VEVO signup")
        raise HTTPException(status_code=502, detail=f"Stripe checkout failed: {exc}") from exc

    await db.payment_transactions.insert_one({
        "id": str(uuid.uuid4()),
        "session_id": session.id,
        "user_id": user["_id"],
        "user_email": user["email"],
        "amount": None,
        "amount_total": None,
        "currency": "usd",
        "purpose": "vevo_channel_signup",
        "signup_id": signup_id,
        "release_id": None,
        "price_id": vevo_config["price_id"],
        "product_id": vevo_config["product_id"],
        "payment_status": "pending",
        "status": "open",
        "created_at": now,
    })

    await db.vevo_channel_signups.update_one(
        {"id": signup_id},
        {"$set": {
            "checkout_session_id": session.id,
            "updated_at": datetime.now(timezone.utc).isoformat(),
        }},
    )

    return {"url": session.url, "session_id": session.id, "signup_id": signup_id}


@api_router.post("/payments/create-artist-site-checkout")
async def create_artist_site_checkout(request: Request):
    user = await get_current_user(request)
    body = await request.json()
    origin_url = body.get("origin_url", "")
    site_slug = (body.get("site_slug") or "").strip().lower()

    if not origin_url:
        raise HTTPException(status_code=400, detail="Origin URL required")
    require_artist_site_plan(user)

    site = await load_artist_site_for_user(user)
    if site_slug and site.get("slug") != site_slug:
        raise HTTPException(status_code=400, detail="Artist site slug does not match the current draft")

    if has_free_artist_site_access(user):
        now = datetime.now(timezone.utc).isoformat()
        await db.artist_sites.update_one(
            {"owner_key": resolve_artist_site_owner(user)},
            {"$set": {
                "payment_status": "paid",
                "active": True,
                "paid_at": now,
                "payment_amount": 0,
                "payment_currency": "usd",
                "checkout_session_id": None,
                "updated_at": now,
            }},
            upsert=True,
        )
        return {
            "free": True,
            "payment_status": "paid",
            "artist_site_id": site.get("id"),
            "artist_site_slug": site.get("slug"),
            "message": "Artist website is included on your plan.",
        }

    if (site.get("payment_status") or "").strip().lower() == "paid":
        raise HTTPException(status_code=400, detail="This artist website is already unlocked")

    success_url = f"{origin_url}/payment/success?session_id={{CHECKOUT_SESSION_ID}}&flow=artist_site"
    cancel_url = f"{origin_url}/artist-site"

    metadata = {
        "user_id": str(user["_id"]),
        "user_email": user["email"],
        "purpose": "artist_site_purchase",
        "artist_site_id": site.get("id"),
        "artist_site_slug": site.get("slug"),
        "amount": "1.00",
    }

    session_kwargs = {
        "mode": "payment",
        "success_url": success_url,
        "cancel_url": cancel_url,
        "client_reference_id": str(user["_id"]),
        "customer_email": user["email"],
        "line_items": [
            {
                "price_data": {
                    "currency": "usd",
                    "unit_amount": 100,
                    "product_data": {
                        "name": "Artist Website Forever",
                        "description": "One-time purchase for a public artist website on The Record Base",
                    },
                },
                "quantity": 1,
            }
        ],
        "metadata": metadata,
    }

    try:
        session = await asyncio.to_thread(stripe.checkout.Session.create, **session_kwargs)
    except Exception as exc:
        logger.exception("Stripe checkout session creation failed for artist site %s", site.get("slug"))
        raise HTTPException(status_code=502, detail=f"Stripe checkout failed: {exc}") from exc

    now = datetime.now(timezone.utc).isoformat()
    transaction_doc = {
        "id": str(uuid.uuid4()),
        "session_id": session.id,
        "user_id": user["_id"],
        "user_email": user["email"],
        "amount": 1.0,
        "amount_total": None,
        "currency": "usd",
        "purpose": "artist_site_purchase",
        "artist_site_id": site.get("id"),
        "artist_site_slug": site.get("slug"),
        "payment_status": "pending",
        "status": "open",
        "created_at": now,
    }
    await db.payment_transactions.insert_one(transaction_doc)
    await db.artist_sites.update_one(
        {"owner_key": resolve_artist_site_owner(user)},
        {"$set": {
            "payment_status": "pending",
            "checkout_session_id": session.id,
            "updated_at": now,
        }},
        upsert=True,
    )

    return {"url": session.url, "session_id": session.id, "artist_site_id": site.get("id"), "artist_site_slug": site.get("slug")}


@api_router.post("/payments/create-priority-release-checkout")
async def create_priority_release_checkout(request: Request):
    user = await get_current_user(request)
    body = await request.json()
    origin_url = body.get("origin_url", "")
    release_id = (body.get("release_id") or "").strip()

    if not origin_url:
        raise HTTPException(status_code=400, detail="Origin URL required")
    if not release_id:
        raise HTTPException(status_code=400, detail="Release ID required")
    if not STRIPE_API_KEY:
        raise HTTPException(status_code=500, detail="Stripe not configured")

    release = await db.releases.find_one({"id": release_id}, {"_id": 0})
    if not release:
        raise HTTPException(status_code=404, detail="Release not found")
    if not can_access_release(user, release):
        raise HTTPException(status_code=403, detail="Access denied")
    if (release.get("admin_priority") or "").strip().lower() == "urgent" or (release.get("priority_release_payment_status") or "").strip().lower() == "paid":
        raise HTTPException(status_code=400, detail="Priority release is already active for this submission")

    priority_config = get_priority_release_config()
    distribution_mode = (release.get("distribution_mode") or "music").strip().lower()
    release_title = (release.get("title") or "Untitled release").strip()
    primary_artists = release.get("primary_artists") or []
    artist_names = ", ".join(
        [
            str(artist.get("name") if isinstance(artist, dict) else artist).strip()
            for artist in primary_artists
            if str(artist.get("name") if isinstance(artist, dict) else artist).strip()
        ]
    )

    success_url = f"{origin_url}/payment/success?session_id={{CHECKOUT_SESSION_ID}}&flow=priority_release"
    cancel_path = "/videos" if distribution_mode == "video" else "/music"
    cancel_url = f"{origin_url}{cancel_path}"

    metadata = {
        "user_id": str(user["_id"]),
        "user_email": user["email"],
        "purpose": "priority_release",
        "release_id": release_id,
        "release_title": release_title,
        "distribution_mode": distribution_mode,
    }

    session_kwargs = {
        "mode": "payment",
        "success_url": success_url,
        "cancel_url": cancel_url,
        "client_reference_id": str(user["_id"]),
        "customer_email": user["email"],
        "line_items": [
            {
                "price_data": {
                    "currency": "usd",
                    "unit_amount": priority_config["amount_cents"],
                    "product_data": {
                        "name": priority_config["display_name"],
                        "description": "Move this release to the top of the queue and alert the approval team.",
                    },
                },
                "quantity": 1,
            }
        ],
        "metadata": metadata,
    }

    try:
        session = await asyncio.to_thread(stripe.checkout.Session.create, **session_kwargs)
    except Exception as exc:
        logger.exception("Stripe checkout session creation failed for priority release %s", release_id)
        raise HTTPException(status_code=502, detail=f"Stripe checkout failed: {exc}") from exc

    now = datetime.now(timezone.utc).isoformat()
    await db.payment_transactions.insert_one({
        "id": str(uuid.uuid4()),
        "session_id": session.id,
        "user_id": user["_id"],
        "user_email": user["email"],
        "amount": priority_config["amount_cents"] / 100,
        "amount_total": None,
        "currency": "usd",
        "purpose": "priority_release",
        "release_id": release_id,
        "release_title": release_title,
        "primary_artists": primary_artists,
        "distribution_mode": distribution_mode,
        "price_id": None,
        "payment_status": "pending",
        "status": "open",
        "created_at": now,
    })
    await db.releases.update_one(
        {"id": release_id},
        {"$set": {
            "priority_release_payment_status": "pending",
            "priority_release_checkout_session_id": session.id,
            "priority_release_price_amount": priority_config["amount_cents"],
            "priority_release_requested_at": now,
            "updated_at": now,
        }},
    )

    return {
        "url": session.url,
        "session_id": session.id,
        "release_id": release_id,
        "distribution_mode": distribution_mode,
        "release_title": release_title,
        "artist_names": artist_names,
    }

@api_router.get("/payments/status/{session_id}")
async def check_payment_status(session_id: str, request: Request):
    user = await get_current_user(request)

    if not STRIPE_API_KEY:
        raise HTTPException(status_code=500, detail="Stripe not configured")

    session = await asyncio.to_thread(
        stripe.checkout.Session.retrieve,
        session_id,
        expand=["payment_intent", "subscription.latest_invoice.payment_intent"],
    )
    payment_status = session.payment_status
    status = session.status
    amount_total = session.amount_total
    currency = session.currency
    payment_intent_id = extract_stripe_object_id(getattr(session, "payment_intent", None))
    subscription_id = extract_stripe_object_id(getattr(session, "subscription", None))
    
    # Update payment transaction
    txn = await db.payment_transactions.find_one({"session_id": session_id})
    if txn and str(txn.get("user_id")) != str(user["_id"]):
        raise HTTPException(status_code=403, detail="This checkout session does not belong to the current account")
    if txn and txn.get("payment_status") != "paid":
        await db.payment_transactions.update_one(
            {"session_id": session_id},
            {"$set": {
                "payment_status": payment_status,
                "status": status,
                "amount_total": amount_total,
                "currency": currency,
                "payment_intent": payment_intent_id,
                "subscription_id": subscription_id,
                "updated_at": datetime.now(timezone.utc).isoformat()
            }}
        )

        if payment_status == "paid":
            purpose = (txn.get("purpose") or "plan_subscription").strip().lower()
            if purpose == "video_distribution":
                release_id = (txn.get("release_id") or "").strip()
                if release_id:
                    await db.releases.update_one(
                        {"id": release_id},
                        {"$set": {
                            "video_distribution_payment_status": "paid",
                            "video_distribution_paid_at": datetime.now(timezone.utc).isoformat(),
                            "video_distribution_checkout_session_id": session_id,
                            "video_distribution_amount_total": amount_total,
                            "video_distribution_currency": currency,
                            "updated_at": datetime.now(timezone.utc).isoformat(),
                        }}
                    )
            elif purpose == "vevo_channel_creation":
                release_id = (txn.get("release_id") or "").strip()
                if release_id:
                    await db.releases.update_one(
                        {"id": release_id},
                        {"$set": {
                            "vevo_channel_payment_status": "paid",
                            "vevo_channel_paid_at": datetime.now(timezone.utc).isoformat(),
                            "vevo_channel_checkout_session_id": session_id,
                            "updated_at": datetime.now(timezone.utc).isoformat(),
                        }}
                    )
            elif purpose == "vevo_channel_signup":
                signup_id = (txn.get("signup_id") or "").strip()
                if signup_id:
                    await db.vevo_channel_signups.update_one(
                        {"id": signup_id},
                        {"$set": {
                            "payment_status": "paid",
                            "paid_at": datetime.now(timezone.utc).isoformat(),
                            "checkout_session_id": session_id,
                            "updated_at": datetime.now(timezone.utc).isoformat(),
                        }},
                    )
            elif purpose == "artist_site_purchase":
                site_id = (txn.get("artist_site_id") or "").strip()
                site_slug = (txn.get("artist_site_slug") or "").strip()
                site_query = {"id": site_id} if site_id else {"slug": site_slug}
                if site_query:
                    await db.artist_sites.update_one(
                        site_query,
                        {"$set": {
                            "payment_status": "paid",
                            "active": True,
                            "paid_at": datetime.now(timezone.utc).isoformat(),
                            "checkout_session_id": session_id,
                            "payment_amount": amount_total,
                            "payment_currency": currency,
                            "updated_at": datetime.now(timezone.utc).isoformat(),
                        }},
                    )
            elif purpose == "priority_release":
                await apply_priority_release_checkout(
                    txn,
                    amount_total=amount_total,
                    currency=currency,
                    session_id=session_id,
                )
            else:
                # Upgrade user to label plan if paid (only once)
                plan = (txn.get("plan") or "label").strip().lower()
                if plan not in SELF_SERVE_PAID_PLANS:
                    plan = "label"
                await db.users.update_one(
                    {"_id": ObjectId(txn["user_id"])},
                    {"$set": {
                        "plan": plan,
                        "plan_upgraded_at": datetime.now(timezone.utc).isoformat(),
                        "subscription_status": "active",
                        "subscription_canceled_at": None,
                        "subscription_canceled_reason": None,
                        "subscription_canceled_by": None,
                    }}
                )
                if (txn.get("upgrade_from_transaction_id") or "").strip():
                    await maybe_refund_previous_plan_for_upgrade(
                        {**txn, "payment_intent": payment_intent_id, "subscription_id": subscription_id},
                        plan,
                    )
                referral_slug = (txn.get("referral_slug") or "").strip().lower()
                if referral_slug:
                    await db.affiliate_pages.update_one(
                        {"slug": referral_slug},
                        {
                            "$inc": {"conversion_count": 1},
                            "$set": {"last_converted_at": datetime.now(timezone.utc).isoformat(), "updated_at": datetime.now(timezone.utc).isoformat()},
                        },
                    )
            if purpose == "priority_release":
                await send_priority_release_alert_email_for_transaction(
                    {
                        **txn,
                        "amount_total": amount_total,
                        "currency": currency,
                        "payment_status": payment_status,
                        "status": status,
                        "payment_intent": payment_intent_id,
                        "subscription_id": subscription_id,
                    }
                )
    if txn and payment_status == "paid":
        await send_payment_receipt_email_for_transaction(
            {
                **txn,
                "amount_total": amount_total,
                "currency": currency,
                "payment_status": payment_status,
                "status": status,
                "payment_intent": payment_intent_id,
                "subscription_id": subscription_id,
            }
        )
    
    return {
        "status": status,
        "payment_status": payment_status,
        "amount_total": amount_total,
        "currency": currency,
        "plan": txn.get("plan") if txn else None,
        "purpose": txn.get("purpose") if txn else None,
        "release_id": txn.get("release_id") if txn else None,
        "signup_id": txn.get("signup_id") if txn else None,
        "distribution_mode": txn.get("distribution_mode") if txn else None,
        "artist_site_slug": txn.get("artist_site_slug") if txn else None,
    }


@api_router.get("/vevo/channel-signups/me")
async def get_my_vevo_channel_signup(request: Request):
    user = await get_current_user(request)
    signup = await get_latest_vevo_channel_signup(user["_id"])
    if not signup:
        return {"signup": None, "has_approved_channel": await has_approved_user_vevo_channel(user["_id"])}
    return {
        "signup": signup,
        "has_approved_channel": await has_approved_user_vevo_channel(user["_id"]),
    }


async def get_vevo_eligible_artist_options(user: dict) -> List[dict]:
    options: list[dict] = []
    seen_names: set[str] = set()

    def add_option(name: Optional[str], *, source: str = "account", release_id: Optional[str] = None) -> None:
        normalized = (name or "").strip()
        if not normalized:
            return
        key = normalized.lower()
        if key in seen_names:
            return
        seen_names.add(key)
        options.append({
            "name": normalized,
            "source": source,
            "release_id": release_id,
        })

    paid_release_query = {
        "user_id": user["_id"],
        "$or": [
            {"vevo_channel_payment_status": "paid"},
            {"vevo_channel_review_status": "approved"},
            {"vevo_channel_paid_at": {"$ne": None}},
        ],
    }
    releases = await db.releases.find(
        paid_release_query,
        {"_id": 0, "id": 1, "primary_artists": 1, "assigned_artist_name": 1},
    ).to_list(200)
    for release in releases:
        add_option(release.get("assigned_artist_name"), source="release", release_id=release.get("id"))
        for artist_name in release.get("primary_artists") or []:
            add_option(artist_name, source="release", release_id=release.get("id"))

    signup_records = await db.vevo_channel_signups.find(
        {"user_id": user["_id"], "payment_status": "paid"},
        {"_id": 0, "id": 1, "artist_name": 1, "vevo_channel_name": 1},
    ).to_list(50)
    for signup in signup_records:
        add_option(signup.get("artist_name"), source="signup", release_id=signup.get("id"))
        add_option(signup.get("vevo_channel_name"), source="signup", release_id=signup.get("id"))

    return options


@api_router.get("/vevo/artist-options")
async def get_vevo_artist_options(request: Request):
    user = await get_current_user(request)
    return {"items": await get_vevo_eligible_artist_options(user)}


@api_router.post("/vevo/channel-signups")
async def submit_vevo_channel_signup(payload: VevoChannelSignupCreate, request: Request):
    user = await get_current_user(request)
    if not payload.artist_name.strip():
        raise HTTPException(status_code=400, detail="Artist name is required")
    if not payload.vevo_channel_name.strip():
        raise HTTPException(status_code=400, detail="VEVO channel name is required")
    if len(payload.vevo_channel_name.strip()) > 20:
        raise HTTPException(status_code=400, detail="VEVO channel name must be 20 characters or fewer")

    eligible_artists = await get_vevo_eligible_artist_options(user)
    eligible_names = {item["name"].strip().lower() for item in eligible_artists if item.get("name")}
    if not eligible_names:
        raise HTTPException(status_code=400, detail="No VEVO-eligible artists are available yet")
    if payload.artist_name.strip().lower() not in eligible_names:
        raise HTTPException(status_code=400, detail="Choose a VEVO-eligible artist from the dropdown")

    signup = await db.vevo_channel_signups.find_one(
        {
            "user_id": user["_id"],
            "payment_status": "paid",
        },
        {"_id": 0},
        sort=[("updated_at", -1)],
    )
    if not signup:
        raise HTTPException(status_code=400, detail="Pay the setup fee before submitting the VEVO signup")

    now = datetime.now(timezone.utc).isoformat()
    update_doc = {
        "artist_name": payload.artist_name.strip(),
        "vevo_channel_name": payload.vevo_channel_name.strip(),
        "pr_photo_url": (payload.pr_photo_url or "").strip() or None,
        "youtube_oac_link": (payload.youtube_oac_link or "").strip() or None,
        "label_name": (payload.label_name or "").strip() or None,
        "contact_name": (payload.contact_name or "").strip() or None,
        "contact_email": (payload.contact_email or "").strip() or None,
        "notes": (payload.notes or "").strip() or None,
        "review_status": "pending",
        "submitted_at": now,
        "updated_at": now,
    }
    await db.vevo_channel_signups.update_one({"id": signup["id"]}, {"$set": update_doc})
    return {"message": "Vevo signup submitted", "signup_id": signup["id"], "review_status": "pending"}


@api_router.get("/billing/summary")
async def get_billing_summary(request: Request):
    user = await get_current_user(request)
    billing_user = user
    billing_owner_id = resolve_label_finance_owner_id(user)
    current_user_id = resolve_user_record_id(user.get("_id"))
    if billing_owner_id != current_user_id:
        owner_doc = await db.users.find_one({"_id": billing_owner_id})
        if owner_doc:
            billing_user = owner_doc

    trial_offer = get_trial_offer_state(billing_user)

    transactions = await db.payment_transactions.find(
        {"user_id": billing_owner_id},
        {"_id": 0}
    ).sort("created_at", -1).to_list(20)

    selected_plan = (billing_user.get("plan") or "").strip().lower() or None
    active_paid_plan = (billing_user.get("active_paid_plan") or "").strip().lower() or None
    display_plan = active_paid_plan or selected_plan or "artist"
    subscription_status = (billing_user.get("subscription_status") or "").strip().lower() or ("active" if billing_user.get("has_paid_subscription") else None)
    issue_states = {"past_due", "unpaid", "incomplete", "incomplete_expired", "paused"}
    billing_status = (
        "canceling"
        if subscription_status == "canceling" and billing_user.get("has_paid_subscription")
        else subscription_status
        if subscription_status in {"active", "trialing"} and billing_user.get("has_paid_subscription")
        else subscription_status
        if subscription_status in issue_states
        else "selected"
        if selected_plan in {"manager", "growth", "label"} and not billing_user.get("has_paid_subscription")
        else "free"
    )
    account_plan = active_paid_plan or "artist"
    recommended_upgrades = []
    if account_plan not in {"manager", "growth", "label"}:
        recommended_upgrades.extend([
            {
                "plan": "manager",
                "label": "Artist+",
                "price": "$5/year",
                "description": "Light convenience tools, saved defaults, and reusable templates.",
            },
            {
                "plan": "growth",
                "label": "Growth",
                "price": "$7/year",
                "description": "More analytics, daily stats, and stronger release control.",
            },
            {
                "plan": "label",
                "label": "Label",
                "price": "$10/year",
                "description": "100% royalties, custom branding, team management, and split tools.",
            },
        ])
    elif account_plan == "manager":
        recommended_upgrades.append({
            "plan": "growth",
            "label": "Growth",
            "price": "$7/year",
            "description": "More analytics, daily stats, and stronger release control.",
        })
        recommended_upgrades.append({
            "plan": "label",
            "label": "Label",
            "price": "$10/year",
            "description": "Unlock custom branding, withdrawals, and stronger label controls.",
        })
    elif account_plan == "growth":
        recommended_upgrades.append({
            "plan": "label",
            "label": "Label",
            "price": "$10/year",
            "description": "Unlock custom branding, withdrawals, and stronger label controls.",
        })

    paid_transactions = [item for item in transactions if item.get("payment_status") == "paid"]
    latest_paid_transaction = next(
        (
            item for item in paid_transactions
            if (item.get("plan") or "").strip().lower() == (billing_user.get("active_paid_plan") or "").strip().lower()
        ),
        None,
    )
    renewal_date = None
    if billing_user.get("subscription_current_period_end"):
        renewal_date = billing_user.get("subscription_current_period_end")
    if latest_paid_transaction and latest_paid_transaction.get("created_at"):
        try:
            if not renewal_date:
                renewal_date = (datetime.fromisoformat(latest_paid_transaction["created_at"]) + timedelta(days=365)).date().isoformat()
        except Exception:
            if not renewal_date:
                renewal_date = None

    paid_transaction_count = len(paid_transactions)

    return {
        "current_plan": display_plan,
        "selected_plan": selected_plan,
        "active_paid_plan": active_paid_plan,
        "role": user.get("role"),
        "has_paid_subscription": bool(billing_user.get("has_paid_subscription")),
        "subscription_status": subscription_status,
        "subscription_cancel_at_period_end": bool(billing_user.get("subscription_cancel_at_period_end")),
        "subscription_current_period_end": billing_user.get("subscription_current_period_end"),
        "trial_offer": trial_offer,
        "subscription_last_stripe_event": billing_user.get("subscription_last_stripe_event"),
        "subscription_last_stripe_event_at": billing_user.get("subscription_last_stripe_event_at"),
        "billing_status": billing_status,
        "renewal_date": renewal_date,
        "invoice_count": paid_transaction_count,
        "latest_paid_transaction": {
            "id": latest_paid_transaction.get("id"),
            "plan": latest_paid_transaction.get("plan"),
            "amount_total": latest_paid_transaction.get("amount_total"),
            "currency": latest_paid_transaction.get("currency") or "usd",
            "created_at": latest_paid_transaction.get("created_at"),
        } if latest_paid_transaction else None,
        "payment_method_hint": "Stripe subscription checkout" if latest_paid_transaction else None,
        "recent_transactions": [
            {
                "id": item.get("id"),
                "session_id": item.get("session_id"),
                "plan": item.get("plan"),
                "payment_status": item.get("payment_status"),
                "status": item.get("status"),
                "amount_total": item.get("amount_total"),
                "currency": item.get("currency") or "usd",
                "created_at": item.get("created_at"),
                "updated_at": item.get("updated_at"),
            }
            for item in paid_transactions
        ],
        "recommended_upgrades": recommended_upgrades,
    }


@api_router.post("/billing/cancel-my-subscription")
async def cancel_my_subscription(payload: CancelMySubscriptionRequest, request: Request):
    user = await get_current_user(request)
    if user.get("role") == "viewer":
        raise HTTPException(status_code=403, detail="Viewer accounts cannot manage subscriptions")

    current_subscription = await get_active_paid_subscription(user)
    if not current_subscription:
        raise HTTPException(status_code=400, detail="You do not have an active paid subscription")

    plan = (current_subscription.get("plan") or "").strip().lower()
    if plan not in SELF_SERVE_PAID_PLANS:
        raise HTTPException(status_code=403, detail="This plan must be canceled from the admin billing center")

    result = await cancel_paid_subscription_at_period_end_for_user(user, payload.reason)
    return {
        "message": "Subscription set to cancel at period end",
        **result,
    }


@api_router.post("/billing/change-my-subscription")
async def change_my_subscription(payload: ChangeMySubscriptionPlanRequest, request: Request):
    user = await get_current_user(request)
    if user.get("role") == "viewer":
        raise HTTPException(status_code=403, detail="Viewer accounts cannot manage subscriptions")

    target_plan = (payload.plan or "").strip().lower()
    if target_plan not in SELF_SERVE_PAID_PLANS:
        raise HTTPException(status_code=400, detail="Unsupported subscription plan")

    current_subscription = await get_active_paid_subscription(user)
    if not current_subscription:
        raise HTTPException(status_code=400, detail="You do not have an active paid subscription")

    current_plan = (current_subscription.get("plan") or "").strip().lower()
    if current_plan == target_plan:
        return {
            "message": "You are already on this plan",
            "plan": target_plan,
        }

    if current_plan not in SELF_SERVE_PAID_PLANS:
        raise HTTPException(status_code=403, detail="This plan must be changed from the admin billing center")

    if not STRIPE_API_KEY:
        raise HTTPException(status_code=500, detail="Stripe is not configured")

    subscription_id = (current_subscription.get("subscription_id") or "").strip() or await get_checkout_session_subscription_id(current_subscription.get("session_id"))
    if not subscription_id:
        raise HTTPException(status_code=400, detail="Unable to locate the Stripe subscription to update")

    subscription_item_id = await get_stripe_subscription_item_id(subscription_id)
    if not subscription_item_id:
        raise HTTPException(status_code=400, detail="Unable to locate the Stripe subscription item to update")

    target_config = get_paid_plan_config(target_plan)
    try:
        subscription = await asyncio.to_thread(
            stripe.Subscription.modify,
            subscription_id,
            items=[{"id": subscription_item_id, "price": target_config["price_id"]}],
            cancel_at_period_end=False,
            proration_behavior="create_prorations",
        )
    except Exception as exc:
        logger.exception("Failed to change Stripe subscription %s for user %s", subscription_id, user.get("email"))
        raise HTTPException(status_code=502, detail=f"Stripe plan change failed: {exc}") from exc

    now = datetime.now(timezone.utc).isoformat()
    current_period_end = parse_stripe_timestamp(getattr(subscription, "current_period_end", None))
    subscription_status = (getattr(subscription, "status", None) or current_subscription.get("subscription_status") or "active").strip().lower()
    cancel_at_period_end = bool(getattr(subscription, "cancel_at_period_end", False))
    canceled_at = parse_stripe_timestamp(getattr(subscription, "canceled_at", None))

    current_txn = None
    if subscription_id:
        current_txn = await db.payment_transactions.find_one({"subscription_id": subscription_id}, {"_id": 0})
    if not current_txn and current_subscription.get("session_id"):
        current_txn = await db.payment_transactions.find_one({"session_id": current_subscription.get("session_id")}, {"_id": 0})

    await update_billing_state_from_stripe_status(
        user_id=str(user.get("_id") or ""),
        txn=current_txn,
        event_type="customer.subscription.updated",
        stripe_status=subscription_status,
        cancel_at_period_end=cancel_at_period_end,
        current_period_end=current_period_end,
        canceled_at=canceled_at,
        payment_status=(current_txn or {}).get("payment_status") if current_txn else current_subscription.get("payment_status"),
    )

    user_record_id = resolve_user_record_id(user.get("_id"))
    await db.users.update_one(
        {"_id": user_record_id},
        {"$set": {
            "plan": target_plan,
            "active_paid_plan": target_plan,
            "plan_upgraded_at": now,
            "subscription_status": subscription_status,
            "subscription_cancel_at_period_end": cancel_at_period_end,
            "subscription_current_period_end": current_period_end.isoformat() if current_period_end else user.get("subscription_current_period_end"),
            "subscription_canceled_at": None,
            "subscription_canceled_reason": None,
            "subscription_canceled_by": None,
            "updated_at": now,
        }},
    )

    if current_txn:
        txn_update = {
            "plan": target_plan,
            "subscription_status": subscription_status,
            "subscription_cancel_at_period_end": cancel_at_period_end,
            "subscription_current_period_end": current_period_end.isoformat() if current_period_end else None,
            "updated_at": now,
        }
        await db.payment_transactions.update_one({"id": current_txn.get("id")}, {"$set": txn_update})

    return {
        "message": "Subscription plan updated",
        "subscription_id": subscription_id,
        "previous_plan": current_plan,
        "plan": target_plan,
        "subscription_status": subscription_status,
        "current_period_end": current_period_end.isoformat() if current_period_end else None,
        "cancel_at_period_end": cancel_at_period_end,
    }


@api_router.post("/billing/trial-offer/dismiss")
async def dismiss_trial_offer(request: Request):
    user = await get_current_user(request)
    trial_offer = get_trial_offer_state(user)
    if not trial_offer:
        raise HTTPException(status_code=400, detail="No active trial offer to dismiss")

    today = datetime.now(timezone.utc).date().isoformat()
    now = datetime.now(timezone.utc).isoformat()
    await db.users.update_one(
        {"_id": resolve_user_record_id(user.get("_id"))},
        {"$set": {
            "trial_offer_dismissed_for_date": today,
            "trial_offer_dismissed_at": now,
            "updated_at": now,
        }},
    )
    return {
        "message": "Trial offer dismissed for today",
        "dismissed_for_date": today,
    }

@app.post("/api/webhook/stripe")
async def stripe_webhook(request: Request):
    body = await request.body()
    signature = request.headers.get("Stripe-Signature", "")
    
    try:
        if not STRIPE_API_KEY or StripeCheckout is None:
            return {"status": "error", "message": "Stripe not configured"}

        host_url = str(request.base_url).rstrip("/")
        webhook_url = f"{host_url}api/webhook/stripe"
        stripe_checkout = StripeCheckout(api_key=STRIPE_API_KEY, webhook_url=webhook_url)
        webhook_response = await stripe_checkout.handle_webhook(body, signature)

        if webhook_response.payment_status == "paid":
            metadata = webhook_response.metadata or {}
            user_id = metadata.get("user_id")
            plan = (metadata.get("plan") or "label").strip().lower()
            purpose = (metadata.get("purpose") or "plan_subscription").strip().lower()
            checkout_session = await asyncio.to_thread(
                stripe.checkout.Session.retrieve,
                webhook_response.session_id,
                expand=["payment_intent", "subscription.latest_invoice.payment_intent"],
            )
            payment_intent_id = extract_stripe_object_id(getattr(checkout_session, "payment_intent", None))
            subscription_id = extract_stripe_object_id(getattr(checkout_session, "subscription", None))
            
            # Update transaction
            await db.payment_transactions.update_one(
                {"session_id": webhook_response.session_id},
                {"$set": {
                    "payment_status": "paid",
                    "event_type": webhook_response.event_type,
                    "amount_total": getattr(webhook_response, "amount_total", None),
                    "currency": getattr(webhook_response, "currency", None),
                    "payment_intent": payment_intent_id,
                    "subscription_id": subscription_id,
                    "updated_at": datetime.now(timezone.utc).isoformat()
                }}
            )

            if purpose == "video_distribution":
                release_id = (metadata.get("release_id") or "").strip()
                if release_id:
                    await db.releases.update_one(
                        {"id": release_id},
                        {"$set": {
                            "video_distribution_payment_status": "paid",
                            "video_distribution_paid_at": datetime.now(timezone.utc).isoformat(),
                            "video_distribution_checkout_session_id": webhook_response.session_id,
                            "updated_at": datetime.now(timezone.utc).isoformat(),
                        }}
                    )
            elif purpose == "vevo_channel_creation":
                release_id = (metadata.get("release_id") or "").strip()
                if release_id:
                    await db.releases.update_one(
                        {"id": release_id},
                        {"$set": {
                            "vevo_channel_payment_status": "paid",
                            "vevo_channel_paid_at": datetime.now(timezone.utc).isoformat(),
                            "vevo_channel_checkout_session_id": webhook_response.session_id,
                            "updated_at": datetime.now(timezone.utc).isoformat(),
                        }}
                    )
            elif purpose == "vevo_channel_signup":
                signup_id = (metadata.get("signup_id") or "").strip()
                if signup_id:
                    await db.vevo_channel_signups.update_one(
                        {"id": signup_id},
                        {"$set": {
                            "payment_status": "paid",
                            "paid_at": datetime.now(timezone.utc).isoformat(),
                            "checkout_session_id": webhook_response.session_id,
                            "updated_at": datetime.now(timezone.utc).isoformat(),
                        }},
                    )
            elif purpose == "priority_release":
                txn = await db.payment_transactions.find_one({"session_id": webhook_response.session_id}, {"_id": 0})
                if txn:
                    await apply_priority_release_checkout(
                        txn,
                        amount_total=getattr(webhook_response, "amount_total", None),
                        currency=getattr(webhook_response, "currency", None),
                        session_id=webhook_response.session_id,
                    )
                    await send_priority_release_alert_email_for_transaction(
                        {
                            **txn,
                            "amount_total": getattr(webhook_response, "amount_total", None),
                            "currency": getattr(webhook_response, "currency", None),
                            "payment_status": "paid",
                            "status": getattr(webhook_response, "status", None),
                            "payment_intent": payment_intent_id,
                            "subscription_id": subscription_id,
                        }
                    )
            else:
                if plan not in SELF_SERVE_PAID_PLANS:
                    plan = "label"
                
                # Upgrade user plan
                if user_id:
                    await db.users.update_one(
                        {"_id": ObjectId(user_id)},
                        {"$set": {
                            "plan": plan,
                            "plan_upgraded_at": datetime.now(timezone.utc).isoformat(),
                            "subscription_status": "active",
                            "subscription_canceled_at": None,
                            "subscription_canceled_reason": None,
                            "subscription_canceled_by": None,
                        }}
                    )
                txn = await db.payment_transactions.find_one({"session_id": webhook_response.session_id}, {"_id": 0})
                if txn and (txn.get("upgrade_from_transaction_id") or "").strip():
                    await maybe_refund_previous_plan_for_upgrade(
                        {**txn, "payment_intent": payment_intent_id, "subscription_id": subscription_id},
                        plan,
                    )
            paid_transaction = await db.payment_transactions.find_one({"session_id": webhook_response.session_id}, {"_id": 0})
            if paid_transaction:
                if (paid_transaction.get("purpose") or "").strip().lower() == "plan_subscription" and paid_transaction.get("trial_offer_applied"):
                    await send_trial_activation_email_for_transaction(paid_transaction)
                await send_payment_receipt_email_for_transaction(paid_transaction)

        try:
            stripe_event = json.loads(body.decode("utf-8") if isinstance(body, (bytes, bytearray)) else body)
        except Exception:
            stripe_event = {}
        if isinstance(stripe_event, dict):
            raw_event_type = (stripe_event.get("type") or "").strip().lower()
            if raw_event_type.startswith("customer.subscription") or raw_event_type in {
                "invoice.paid",
                "invoice.payment_failed",
                "invoice.payment_action_required",
                "payment_intent.succeeded",
                "payment_intent.payment_failed",
                "checkout.session.completed",
                "checkout.session.async_payment_failed",
                "checkout.session.expired",
            }:
                synced_txn = await sync_user_subscription_from_stripe_event(stripe_event)
                if synced_txn and (
                    raw_event_type in {"invoice.paid", "payment_intent.succeeded"}
                    or (
                        raw_event_type == "checkout.session.completed"
                        and ((stripe_event.get("data") or {}).get("object") or {}).get("payment_status") == "paid"
                    )
                ):
                    await send_payment_receipt_email_for_transaction(synced_txn)

        return {"status": "ok"}
    except Exception as e:
        logger.error(f"Stripe webhook error: {e}")
        return {"status": "error", "message": str(e)}

# Onboarding routes
@api_router.post("/onboarding/plan")
async def set_plan(plan_data: OnboardingPlan, request: Request):
    user = await get_current_user(request)
    # Artist and Label can be selected during onboarding. Other plans flow through pricing.
    if plan_data.plan not in ["artist", "label"]:
        raise HTTPException(status_code=400, detail="Invalid onboarding plan. Use the pricing page for Partner, Artist+, Growth, Label, or Enterprise.")
    await db.users.update_one({"_id": ObjectId(user["_id"])}, {"$set": {"plan": plan_data.plan}})
    return {"message": "Plan selected", "plan": plan_data.plan}

@api_router.post("/onboarding/profile")
async def set_profile(profile_data: OnboardingProfile, request: Request):
    user = await get_current_user(request)
    label_name = profile_data.label_name or profile_data.artist_name
    if not has_branding_access(user):
        label_name = profile_data.artist_name
    update_data = {
        "legal_name": profile_data.legal_name,
        "artist_name": profile_data.artist_name,
        "label_name": label_name,
        "onboarding_complete": True
    }
    await db.users.update_one({"_id": ObjectId(user["_id"])}, {"$set": update_data})
    return {"message": "Profile updated", "onboarding_complete": True}


@api_router.patch("/auth/profile")
async def update_profile(profile_data: UserProfileUpdate, request: Request):
    user = await get_current_user(request)

    update_data = {}
    if profile_data.legal_name is not None:
        update_data["legal_name"] = profile_data.legal_name.strip()
    if profile_data.artist_name is not None:
        update_data["artist_name"] = profile_data.artist_name.strip()
    if profile_data.label_name is not None:
        update_data["label_name"] = profile_data.label_name.strip()

    update_data = {key: value for key, value in update_data.items() if value}
    if not update_data:
        raise HTTPException(status_code=400, detail="No profile fields provided")

    if "label_name" in update_data and not has_branding_access(user):
        raise HTTPException(status_code=403, detail="Only partner, label, and enterprise users can set a custom label name")

    if "artist_name" in update_data and not has_branding_access(user) and "label_name" not in update_data:
        update_data["label_name"] = update_data["artist_name"]

    await db.users.update_one({"_id": ObjectId(user["_id"])}, {"$set": update_data})
    updated_user = await db.users.find_one({"_id": ObjectId(user["_id"])})

    return {
        "id": str(updated_user["_id"]),
        "email": updated_user["email"],
        "name": updated_user["name"],
        "role": updated_user["role"],
        "label_name": updated_user.get("label_name"),
        "artist_name": updated_user.get("artist_name"),
        "legal_name": updated_user.get("legal_name"),
        "plan": updated_user.get("plan"),
        "onboarding_complete": updated_user.get("onboarding_complete", False),
        "team_id": updated_user.get("team_id"),
        "team_access_enabled": updated_user.get("team_access_enabled", False),
        "enterprise_portal_enabled": updated_user.get("enterprise_portal_enabled", False),
        "enterprise_access_enabled": updated_user.get("enterprise_access_enabled", False),
        "enterprise_partner": updated_user.get("enterprise_partner", False),
        "team_seat_limit": updated_user.get("team_seat_limit"),
        "seat_limit": updated_user.get("seat_limit"),
        "max_team_seats": updated_user.get("max_team_seats"),
        "wallet_balance": updated_user.get("wallet_balance", 0.0),
        "created_at": updated_user.get("created_at")
    }

# Partner application
@api_router.post("/partner/apply")
async def apply_partner(application: PartnerApplication, request: Request):
    user = await get_current_user_optional(request)

    await create_plan_inquiry(user, PlanInquiryCreate(
        plan_type="partner",
        instagram=application.instagram,
        spotify=application.spotify,
        youtube=application.youtube,
        monthly_listeners=application.monthly_listeners,
        description=application.description,
    ))
    return {"message": "Application submitted"}


@api_router.post("/plans/inquiries")
async def create_plan_inquiry_endpoint(inquiry: PlanInquiryCreate, request: Request):
    user = await get_current_user_optional(request)
    created = await create_plan_inquiry(user, inquiry)
    if user:
        try:
            await log_activity_event(
                action="plan_inquiry_created",
                message=f"Submitted a {created.get('plan_type')} application.",
                actor=user,
                team_id=get_effective_team_id(user),
                metadata={"plan_type": created.get("plan_type")},
            )
        except Exception as exc:
            # Inquiry creation should succeed even if activity logging is unavailable.
            logger.exception("Failed to log plan inquiry activity for %s: %s", created.get("id"), exc)
    return {"message": "Inquiry submitted", "inquiry": created}


@api_router.get("/plans/inquiries")
async def get_plan_inquiry_history(request: Request):
    user = await get_current_user(request)
    inquiries = await db.partner_applications.find(
        {"user_id": user["_id"]},
        {"_id": 0}
    ).sort("created_at", -1).to_list(50)
    return [serialize_partner_application(inquiry) for inquiry in inquiries]


# Careers
@api_router.get("/careers/listings")
async def get_career_listings():
    listings = await db.career_listings.find(
        {"active": True},
        {"_id": 0}
    ).sort([("featured", -1), ("created_at", -1)]).to_list(100)
    return listings


async def send_career_application_status_email_safe(*, to_email: str, application: dict, status: str, notes: Optional[str] = None) -> None:
    try:
        await send_career_application_status_email(to_email=to_email, application=application, status=status, notes=notes)
    except Exception as exc:
        logger.exception("Failed to send career application email for %s: %s", application.get("id"), exc)


@api_router.post("/careers/apply")
async def submit_career_application(
    request: Request,
    background_tasks: BackgroundTasks,
    listing_id: str = Form(...),
    listing_title: str = Form(...),
    full_name: str = Form(...),
    email: EmailStr = Form(...),
    resume_file: UploadFile = File(...),
    cover_letter: str = Form(...),
    location: Optional[str] = Form(None),
    portfolio_url: Optional[str] = Form(None),
    linkedin_url: Optional[str] = Form(None),
    experience: Optional[str] = Form(None),
    availability: Optional[str] = Form(None),
):
    try:
        listing = await db.career_listings.find_one({"id": listing_id, "active": True})
        if not listing:
            raise HTTPException(status_code=404, detail="Career listing not found")

        user = None
        try:
            user = await get_current_user(request)
        except Exception as exc:
            logger.info("Skipping auth context for public career application: %s", exc)
            user = None

        resume_extension = validate_upload_file(
            resume_file,
            allowed_extensions={"pdf", "doc", "docx"},
            max_bytes=10 * 1024 * 1024,
            label="Resume",
        )
        resume_content = await resume_file.read()
        if len(resume_content) > 10 * 1024 * 1024:
            raise HTTPException(status_code=400, detail="Resume exceeds the 10MB upload limit")

        application_id = str(uuid.uuid4())
        RESUME_UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
        resume_path = RESUME_UPLOAD_DIR / f"{application_id}_resume.{resume_extension}"
        resume_path.write_bytes(resume_content)
        resume_stored_path = str(resume_path)

        application_doc = {
            "id": application_id,
            "listing_id": listing_id,
            "listing_title": listing_title or listing.get("title"),
            "full_name": full_name,
            "email": email.lower(),
            "location": location,
            "portfolio_url": portfolio_url,
            "linkedin_url": linkedin_url,
            "resume_url": build_public_upload_url(resume_stored_path),
            "resume_original_filename": resume_file.filename,
            "resume_size_bytes": len(resume_content),
            "resume_uploaded_at": datetime.now(timezone.utc).isoformat(),
            "resume_path": resume_stored_path,
            "experience": experience,
            "cover_letter": cover_letter,
            "availability": availability,
            "status": "submitted",
            "created_at": datetime.now(timezone.utc).isoformat(),
            "submitted_by_user_id": str(user["_id"]) if user else None,
            "submitted_by_user_email": user["email"] if user else None,
        }
        await db.career_applications.insert_one(application_doc)
        background_tasks.add_task(
            send_career_application_status_email_safe,
            to_email=email.lower(),
            application=application_doc,
            status="submitted",
        )
        return {"message": "Application submitted", "application": application_doc}
    except HTTPException:
        raise
    except Exception as exc:
        logger.exception("Career application submission failed")
        trace = traceback.format_exc(limit=5)
        logger.error("Career application submission traceback:\n%s", trace)
        raise HTTPException(
            status_code=500,
            detail=f"Career application submission failed ({type(exc).__name__}): {exc}",
        )


@api_router.get("/admin/careers/listings")
async def get_admin_career_listings(request: Request):
    user = await get_current_user(request)
    require_admin_panel_access(user, "careers")

    listings = await db.career_listings.find({}, {"_id": 0}).sort([("featured", -1), ("created_at", -1)]).to_list(100)
    return listings


@api_router.post("/admin/careers/listings/generate")
async def generate_admin_career_listing(request_data: CareerListingGenerateRequest, request: Request):
    user = await get_current_user(request)
    require_admin_panel_access(user, "careers")

    return await generate_career_listing_draft(request_data.model_dump())


@api_router.post("/admin/careers/listings")
async def create_admin_career_listing(listing_data: CareerListingCreate, request: Request):
    user = await get_current_user(request)
    require_admin_panel_access(user, "careers")

    title = listing_data.title.strip()
    if not title:
        raise HTTPException(status_code=400, detail="Job title is required")

    now = datetime.now(timezone.utc).isoformat()
    listing_doc = {
        "id": str(uuid.uuid4()),
        "slug": slugify_text(title),
        "title": title,
        "department": listing_data.department.strip(),
        "location": listing_data.location.strip(),
        "employment_type": normalize_career_employment_type(listing_data.employment_type),
        "summary": listing_data.summary.strip(),
        "description": listing_data.description.strip(),
        "responsibilities": [item.strip() for item in listing_data.responsibilities if item and item.strip()],
        "requirements": [item.strip() for item in listing_data.requirements if item and item.strip()],
        "featured": bool(listing_data.featured),
        "active": bool(listing_data.active),
        "salary_range": (listing_data.salary_range or "").strip() or None,
        "created_at": now,
        "updated_at": now,
        "created_by_user_id": str(user["_id"]),
        "created_by_user_email": user["email"],
    }
    await db.career_listings.insert_one(listing_doc)
    return {"message": "Career listing created", "listing": serialize_career_listing(listing_doc)}


@api_router.patch("/admin/careers/listings/{listing_id}")
async def update_admin_career_listing(listing_id: str, listing_data: CareerListingUpdate, request: Request):
    user = await get_current_user(request)
    require_admin_panel_access(user, "careers")

    existing = await db.career_listings.find_one({"id": listing_id})
    if not existing:
        raise HTTPException(status_code=404, detail="Career listing not found")

    update_fields = {"updated_at": datetime.now(timezone.utc).isoformat()}
    if listing_data.title is not None:
        title = listing_data.title.strip()
        if not title:
            raise HTTPException(status_code=400, detail="Job title is required")
        update_fields["title"] = title
        update_fields["slug"] = slugify_text(title)
    if listing_data.department is not None:
        update_fields["department"] = listing_data.department.strip()
    if listing_data.location is not None:
        update_fields["location"] = listing_data.location.strip()
    if listing_data.employment_type is not None:
        update_fields["employment_type"] = normalize_career_employment_type(listing_data.employment_type)
    if listing_data.summary is not None:
        update_fields["summary"] = listing_data.summary.strip()
    if listing_data.description is not None:
        update_fields["description"] = listing_data.description.strip()
    if listing_data.responsibilities is not None:
        update_fields["responsibilities"] = [item.strip() for item in listing_data.responsibilities if item and item.strip()]
    if listing_data.requirements is not None:
        update_fields["requirements"] = [item.strip() for item in listing_data.requirements if item and item.strip()]
    if listing_data.featured is not None:
        update_fields["featured"] = bool(listing_data.featured)
    if listing_data.active is not None:
        update_fields["active"] = bool(listing_data.active)
    if listing_data.salary_range is not None:
        update_fields["salary_range"] = (listing_data.salary_range or "").strip() or None

    await db.career_listings.update_one({"id": listing_id}, {"$set": update_fields})
    updated = await db.career_listings.find_one({"id": listing_id}, {"_id": 0})
    return {"message": "Career listing updated", "listing": updated}


@api_router.delete("/admin/careers/listings/{listing_id}")
async def delete_admin_career_listing(listing_id: str, request: Request):
    user = await get_current_user(request)
    require_admin_panel_access(user, "careers")

    result = await db.career_listings.delete_one({"id": listing_id})
    if not result.deleted_count:
        raise HTTPException(status_code=404, detail="Career listing not found")
    return {"message": "Career listing deleted"}


@api_router.get("/admin/careers/applications")
async def get_admin_career_applications(request: Request):
    user = await get_current_user(request)
    require_admin_panel_access(user, "careers")

    applications = await db.career_applications.find({}, {"_id": 0}).sort("created_at", -1).to_list(200)
    return [serialize_career_application(application) for application in applications]


@api_router.delete("/admin/careers/applications/{application_id}")
async def delete_admin_career_application(application_id: str, request: Request):
    user = await get_current_user(request)
    require_admin_panel_access(user, "careers")

    application = await db.career_applications.find_one({"id": application_id})
    if not application:
        raise HTTPException(status_code=404, detail="Application not found")

    remove_career_application_resume(application)
    await db.career_applications.delete_one({"id": application_id})
    return {"message": "Application deleted"}


@api_router.post("/admin/careers/applications/bulk-delete")
async def bulk_delete_admin_career_applications(request_data: CareerApplicationBulkDeleteRequest, request: Request):
    user = await get_current_user(request)
    require_admin_panel_access(user, "careers")

    ids = [item for item in request_data.ids if item]
    if not ids:
        raise HTTPException(status_code=400, detail="No application IDs provided")

    applications = await db.career_applications.find({"id": {"$in": ids}}, {"_id": 0}).to_list(len(ids))
    for application in applications:
        remove_career_application_resume(application)

    result = await db.career_applications.delete_many({"id": {"$in": ids}})
    return {"message": "Applications deleted", "deleted_count": result.deleted_count}


@api_router.patch("/admin/careers/applications/{application_id}")
async def update_admin_career_application(application_id: str, update_data: CareerApplicationStatusUpdate, request: Request):
    user = await get_current_user(request)
    require_admin_panel_access(user, "careers")

    existing = await db.career_applications.find_one({"id": application_id})
    if not existing:
        raise HTTPException(status_code=404, detail="Application not found")

    normalized_status = normalize_career_application_status(update_data.status)
    if normalized_status not in {"submitted", "new", "reviewed", "interview", "rejected", "hired"}:
        raise HTTPException(status_code=400, detail="Invalid application status")

    if normalized_status == "new":
        normalized_status = "submitted"

    update_fields = {
        "status": normalized_status,
        "updated_at": datetime.now(timezone.utc).isoformat(),
    }
    if normalized_status not in {"new", "submitted"}:
        update_fields["reviewed_at"] = datetime.now(timezone.utc).isoformat()
    if update_data.notes is not None:
        update_fields["notes"] = update_data.notes.strip() or None

    result = await db.career_applications.update_one({"id": application_id}, {"$set": update_fields})
    updated = await db.career_applications.find_one({"id": application_id}, {"_id": 0})
    if normalized_status != (existing.get("status") or "").strip().lower():
        try:
            await send_career_application_status_email(
                to_email=updated.get("email") or existing.get("email"),
                application=updated or existing,
                status=normalized_status,
                notes=update_data.notes,
            )
        except Exception as exc:
            logger.error("Failed to send career application status email: %s", exc)
    return {"message": "Application updated", "application": updated}

# Release/Music routes
@api_router.post("/releases")
async def create_release(release_data: ReleaseCreate, request: Request):
    user = await get_current_user(request)
    require_non_viewer(user, "Viewer accounts cannot create releases")
    distribution_mode = (release_data.distribution_mode or "music").strip().lower()
    vevo_channel_action = (release_data.vevo_channel_action or "").strip().lower() or None
    vevo_channel_reference = (release_data.vevo_channel_reference or "").strip() or None
    vevo_channel_review_status = normalize_vevo_channel_review_status(release_data.vevo_channel_review_status)
    if distribution_mode == "video":
        if not has_video_distribution_access(user):
            raise HTTPException(status_code=403, detail="Enterprise plan access is required to create video releases")
        if not release_data.video_beta_acknowledged:
            raise HTTPException(status_code=400, detail="Please acknowledge the video distribution checklist")
        if vevo_channel_action not in {None, "existing", "create"}:
            raise HTTPException(status_code=400, detail="Invalid Vevo channel action")
        if not vevo_channel_action:
            raise HTTPException(status_code=400, detail="Choose an existing Vevo channel or request a new one in the dashboard")
        if vevo_channel_action == "existing" and not vevo_channel_reference:
            raise HTTPException(status_code=400, detail="An existing Vevo channel ID or URL is required")
        if vevo_channel_action == "create" and vevo_channel_review_status not in {None, "pending"}:
            raise HTTPException(status_code=400, detail="New Vevo channel requests start as pending")
    parent_label_name = get_release_brand_name(user)
    sublabel_name = (release_data.sublabel_name or "").strip() or None
    brand_name = sublabel_name if has_branding_access(user) and sublabel_name else parent_label_name
    explicit_value = get_release_explicit_value(release_data)
    plan_rules = get_plan_compliance_rules(get_user_plan(user))
    
    title = normalize_tier_title(release_data.title)
    upc = (release_data.upc or "").strip() or None
    isrc = (release_data.isrc or "").strip() or None
    original_release_date = (release_data.original_release_date or "").strip() or None
    original_upc = (release_data.original_upc or "").strip() or None
    original_isrc = (release_data.original_isrc or "").strip() or None
    is_transfer = bool(release_data.is_transfer)
    collaborator_splits = parse_collaborator_splits(release_data.collaborator_splits)

    if is_transfer and not (original_release_date and original_upc and original_isrc):
        raise HTTPException(status_code=400, detail="Original release date, original UPC, and original ISRC are required for transfers")
    if not release_data.rights_certified:
        raise HTTPException(status_code=400, detail="You must certify that you own the rights to this audio and artwork")
    
    # Normalize artists - accept both dicts and plain strings for backward compatibility
    primary_artists = []
    for a in release_data.primary_artists:
        if isinstance(a, dict):
            primary_artists.append(normalize_artist_profile_links(a))
        else:
            primary_artists.append({"name": str(a), "isNewArtist": False})
    
    tracks = normalize_release_tracks(release_data, genre=release_data.genre, language=release_data.language, primary_artists=primary_artists)
    primary_track = tracks[0]
    featured_artists = normalize_featured_artist_entries(release_data.featured_artists or [])
    for track in tracks:
        for artist in track.get("featured_artists_full", []):
            key = (artist.get("name", "") or "").strip().lower()
            if not key or any((existing.get("name", "") or "").strip().lower() == key for existing in featured_artists):
                continue
            featured_artists.append(artist)
    
    # Extract artist name lists for CSV/display
    primary_names = [a.get("name", "") for a in primary_artists]
    featured_names = [a.get("name", "") for a in featured_artists]
    
    # Determine new artist status from any primary artist
    has_new_artist = bool(release_data.is_new_artist) or any(a.get("isNewArtist", False) for a in primary_artists)
    
    # Enforce: new artists have no store URIs
    spotify_uri = None if has_new_artist else normalize_spotify_artist_uri(release_data.spotify_uri)
    apple_uri = None if has_new_artist else normalize_apple_artist_id(release_data.apple_uri)
    
    release_doc = {
        "id": str(uuid.uuid4()),
        "user_id": resolve_label_finance_owner_id(user),
        "team_id": get_effective_team_id(user),
        "parent_label_name": parent_label_name,
        "sublabel_name": sublabel_name,
        "label_name": brand_name,
        "title": title,
        "distribution_mode": distribution_mode,
        "genre": release_data.genre,
        "language": release_data.language,
        "release_date": release_data.release_date,
        "release_time": release_data.release_time,
        "primary_artists": primary_names,
        "primary_artists_full": primary_artists,
        "featured_artists": featured_names,
        "featured_artists_full": featured_artists,
        "producers": release_data.producers,
        "remixers": release_data.remixers,
        "spotify_uri": spotify_uri,
        "apple_uri": apple_uri,
        "is_transfer": is_transfer,
        "original_release_date": original_release_date,
        "original_upc": original_upc,
        "original_isrc": original_isrc,
        "upc": upc,
        "isrc": isrc or primary_track.get("isrc"),
        "tracks": tracks,
        "collaborator_splits": collaborator_splits,
        "owner_split_percent": max(0.0, round(100.0 - sum(split["share_percent"] for split in collaborator_splits), 4)),
        "credits": normalize_credit_entries(release_data.credits or primary_track.get("credits", [])),
        "songwriter_names": release_data.songwriter_names or primary_track.get("songwriter_names", []),
        "is_new_artist": has_new_artist,
        "instagram_handle": release_data.instagram_handle,
        "tiktok_handle": release_data.tiktok_handle,
        "explicit": explicit_value,
        "is_explicit": explicit_value,
        "rights_certified": True,
        "social_media_sound_pack": bool(release_data.social_media_sound_pack),
        "social_media_sound_pack_rights_confirmed": bool(release_data.social_media_sound_pack_rights_confirmed),
        "assigned_artist_key": (release_data.assigned_artist_key or "").strip() or None,
        "assigned_artist_name": (release_data.assigned_artist_name or "").strip() or None,
        "internal_notes": (release_data.internal_notes or "").strip() or None,
        "vevo_channel_action": vevo_channel_action,
        "vevo_channel_reference": vevo_channel_reference,
        "vevo_channel_review_status": "pending" if distribution_mode == "video" and vevo_channel_action == "create" else None,
        "vevo_channel_reviewed_at": None,
        "vevo_channel_reviewed_by": None,
        "vevo_channel_review_notes": None,
        "vevo_channel_payment_status": "unpaid" if distribution_mode == "video" and vevo_channel_action == "create" else None,
        "vevo_channel_paid_at": None,
        "vevo_channel_checkout_session_id": None,
        "vevo_channel_price_id": None,
        "vevo_channel_product_id": None,
        "video_beta_acknowledged": bool(release_data.video_beta_acknowledged) if distribution_mode == "video" else None,
        "video_distribution_payment_status": "included" if distribution_mode == "video" else None,
        "video_distribution_paid_at": None,
        "video_distribution_checkout_session_id": None,
        "video_distribution_amount_total": None,
        "video_distribution_currency": None,
        "video_distribution_price_id": None,
        "admin_priority": get_release_queue_priority_for_user(user),
        "admin_internal_notes": None,
        "marketing_settings": normalize_marketing_settings(release_data.marketing_settings.model_dump() if release_data.marketing_settings else None),
        "owner_approval_required": bool(user.get("team_id") and user.get("role") in {"label_manager", "artist"}),
        "rights_certified_at": datetime.now(timezone.utc).isoformat(),
        "rights_certified_ip": request.client.host if request.client else None,
        "artwork_path": None,
        "video_path": None,
        "audio_path": None,
        "status": "draft",
        "takedown_date": None,
        "moderation_status": "PENDING",
        "moderation_reason": None,
        "moderation_checked_at": None,
        "moderation_details": None,
        "verification_status": None,
        "verification_requested_at": None,
        "verification_notes": None,
        "verification_response_at": None,
        "verification_response_message": None,
        "is_exported": False,
        "exported_at": None,
        "p_line": (release_data.p_line or "").strip() if plan_rules["custom_pline_cline"] else f"℗ {datetime.now().year} The Record Base",
        "c_line": (release_data.c_line or "").strip() if plan_rules["custom_pline_cline"] else f"© {datetime.now().year} The Record Base",
        "streams": 0,
        "revenue": 0.0,
        "created_at": datetime.now(timezone.utc).isoformat(),
        "updated_at": datetime.now(timezone.utc).isoformat()
    }
    if plan_rules["custom_pline_cline"]:
        release_doc["p_line"] = release_doc["p_line"] or f"℗ {datetime.now().year} {brand_name}"
        release_doc["c_line"] = release_doc["c_line"] or f"© {datetime.now().year} {brand_name}"
    release_doc["promo_slug"] = await build_release_slug(release_doc["title"], primary_names, release_doc["id"])
    await db.releases.insert_one(release_doc)
    await sync_release_split_records(release_doc)
    await log_activity_event(
        action="release_created",
        message=f'Created release draft "{release_doc["title"]}".',
        actor=user,
        release=release_doc,
        metadata={"status": release_doc.get("status")},
    )
    if user.get("email"):
        await send_release_share_link_email(user["email"], release_doc)
    return {"id": release_doc["id"], "message": "Release created", "upc": upc, "isrc": isrc}

@api_router.get("/releases")
async def get_releases(request: Request, status: Optional[str] = None, owned_only: bool = Query(True)):
    user = await get_current_user(request)
    query = {}
    
    if user["role"] in INTERNAL_ROLES:
        if owned_only:
            query["user_id"] = user["_id"]
        if status:
            query["status"] = status
    else:
        query.update(get_release_scope_query(user))
        if status:
            query["status"] = status
    
    releases = await db.releases.find(query, {"_id": 0}).sort("created_at", -1).to_list(100)
    return [serialize_release(release) for release in releases]

@api_router.get("/releases/{release_id}")
async def get_release(release_id: str, request: Request):
    user = await get_current_user(request)
    release = await db.releases.find_one({"id": release_id}, {"_id": 0})
    if not release:
        raise HTTPException(status_code=404, detail="Release not found")
    
    if not can_access_release(user, release):
        raise HTTPException(status_code=403, detail="Access denied")

    return serialize_release(release)


@api_router.get("/releases/{release_id}/command-center")
async def get_release_command_center(release_id: str, request: Request):
    user = await get_current_user(request)
    release = await db.releases.find_one({"id": release_id}, {"_id": 0})
    if not release:
        raise HTTPException(status_code=404, detail="Release not found")
    if not can_access_release(user, release):
        raise HTTPException(status_code=403, detail="Access denied")

    signups = await db.pre_save_signups.find(
        {"release_id": release_id},
        {"_id": 0}
    ).sort("created_at", -1).to_list(250)
    latest_activity = await db.activity_events.find(
        {"release_id": release_id},
        {"_id": 0}
    ).sort("created_at", -1).to_list(25)
    comments = await db.release_comments.find(
        {"release_id": release_id},
        {"_id": 0}
    ).sort("created_at", -1).to_list(50)
    approvals = await db.release_approval_requests.find(
        {"release_id": release_id},
        {"_id": 0}
    ).sort("created_at", -1).to_list(50)
    members = await get_release_team_members(release)

    fan_status_breakdown = {status: 0 for status in sorted(FAN_CRM_STATUSES)}
    spotify_connected = 0
    notified_live = 0
    for signup in signups:
        status = normalize_fan_crm_status(signup.get("status"))
        fan_status_breakdown[status] = fan_status_breakdown.get(status, 0) + 1
        if signup.get("spotify_connected_at"):
            spotify_connected += 1
        if signup.get("notified_live_at"):
            notified_live += 1

    release_serialized = serialize_release(release)
    return {
        "release": release_serialized,
        "readiness": compute_release_readiness(release_serialized),
        "split_preview": build_split_preview(release_serialized),
        "campaign_kit": build_release_campaign_kit(release_serialized),
        "fan_summary": {
            "total_signups": len(signups),
            "spotify_connected": spotify_connected,
            "notified_live": notified_live,
            "status_breakdown": fan_status_breakdown,
            "recent_signups": [
                {
                    **signup,
                    "status": normalize_fan_crm_status(signup.get("status")),
                    "tags": normalize_fan_tags(signup.get("tags")),
                    "notes": (signup.get("notes") or "").strip() or None,
                }
                for signup in signups[:8]
            ],
        },
        "activity": [serialize_activity_event(item) for item in latest_activity],
        "collaboration": build_release_collaboration_summary(comments, approvals, members),
    }


@api_router.get("/releases/{release_id}/campaign-kit")
async def get_release_campaign_kit(release_id: str, request: Request):
    user = await get_current_user(request)
    release = await db.releases.find_one({"id": release_id}, {"_id": 0})
    if not release:
        raise HTTPException(status_code=404, detail="Release not found")
    if not can_access_release(user, release):
        raise HTTPException(status_code=403, detail="Access denied")
    return build_release_campaign_kit(serialize_release(release))


@api_router.post("/releases/{release_id}/comments")
async def create_release_comment(release_id: str, payload: ReleaseCommentCreate, request: Request):
    user = await get_current_user(request)
    require_non_viewer(user, "Viewer accounts cannot comment on releases")
    release = await db.releases.find_one({"id": release_id}, {"_id": 0})
    if not release:
        raise HTTPException(status_code=404, detail="Release not found")
    if not can_access_release(user, release):
        raise HTTPException(status_code=403, detail="Access denied")

    message = payload.message.strip()
    if not message:
        raise HTTPException(status_code=400, detail="Comment message is required")

    comment_doc = {
        "id": str(uuid.uuid4()),
        "release_id": release_id,
        "message": message[:2500],
        "author_id": user.get("_id"),
        "author_name": user.get("name") or user.get("email"),
        "author_email": user.get("email"),
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    await db.release_comments.insert_one(comment_doc)
    await log_activity_event(
        action="release_comment_added",
        message=f'Added a comment on "{release.get("title", "Untitled Release")}".',
        actor=user,
        release=release,
        metadata={"comment_id": comment_doc["id"]},
    )

    mentions = extract_comment_mentions(message)
    if mentions:
        team_members = await get_release_team_members(release)
        valid_emails = {member.get("email") for member in team_members if member.get("email")}
        for email in mentions:
            if email in valid_emails and email != (user.get("email") or "").lower():
                await send_release_comment_mention_email(
                    to_email=email,
                    release=release,
                    actor_name=user.get("name") or user.get("email") or "A teammate",
                    comment_message=message[:1200],
                )
                await create_user_notification(
                    user_email=email,
                    title=f'Mentioned on {release.get("title", "a release")}',
                    body=f'{user.get("name") or user.get("email") or "A teammate"} mentioned you in the command center.',
                    notification_type="mention",
                    link=f'/music/{release_id}/command-center',
                    metadata={"release_id": release_id, "comment_id": comment_doc["id"]},
                )

    return serialize_release_comment(comment_doc)


@api_router.post("/releases/{release_id}/approval-requests")
async def create_release_approval_request(release_id: str, payload: ReleaseApprovalRequestCreate, request: Request):
    user = await get_current_user(request)
    require_non_viewer(user, "Viewer accounts cannot request approvals")
    release = await db.releases.find_one({"id": release_id}, {"_id": 0})
    if not release:
        raise HTTPException(status_code=404, detail="Release not found")
    if not can_access_release(user, release):
        raise HTTPException(status_code=403, detail="Access denied")

    assignee_email = payload.assignee_email.lower().strip()
    team_members = await get_release_team_members(release)
    assignee = next((member for member in team_members if member.get("email") == assignee_email), None)
    if not assignee and assignee_email != (release.get("owner_email") or "").lower():
        raise HTTPException(status_code=400, detail="Approval requests can only be sent to current team members")

    approval_doc = {
        "id": str(uuid.uuid4()),
        "release_id": release_id,
        "created_by_id": user.get("_id"),
        "created_by_name": user.get("name") or user.get("email"),
        "created_by_email": user.get("email"),
        "assignee_email": assignee_email,
        "assignee_name": payload.assignee_name or (assignee.get("name") if assignee else None),
        "note": (payload.note or "").strip() or None,
        "due_at": (payload.due_at or "").strip() or None,
        "request_type": normalize_approval_request_type(payload.request_type),
        "status": "pending",
        "decision_message": None,
        "decision_at": None,
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    await db.release_approval_requests.insert_one(approval_doc)
    await log_activity_event(
        action="release_approval_requested",
        message=f'Requested {approval_doc["request_type"].replace("_", " ")} approval from {assignee_email}.',
        actor=user,
        release=release,
        metadata={"approval_id": approval_doc["id"], "assignee_email": assignee_email},
    )
    await send_release_approval_requested_email(
        to_email=assignee_email,
        assignee_name=approval_doc.get("assignee_name"),
        release=release,
        note=approval_doc.get("note"),
        request_type=approval_doc["request_type"],
    )
    await create_user_notification(
        user_email=assignee_email,
        title=f'Approval requested for {release.get("title", "a release")}',
        body=f'You were asked to review {approval_doc["request_type"].replace("_", " ")} for this release.',
        notification_type="approval_request",
        link=f'/music/{release_id}/command-center',
        metadata={"release_id": release_id, "approval_id": approval_doc["id"]},
    )
    return serialize_release_approval_request(approval_doc)


@api_router.patch("/releases/{release_id}/approval-requests/{approval_id}")
async def update_release_approval_request(release_id: str, approval_id: str, payload: ReleaseApprovalDecisionUpdate, request: Request):
    user = await get_current_user(request)
    require_non_viewer(user, "Viewer accounts cannot respond to approvals")
    release = await db.releases.find_one({"id": release_id}, {"_id": 0})
    if not release:
        raise HTTPException(status_code=404, detail="Release not found")
    if not can_access_release(user, release):
        raise HTTPException(status_code=403, detail="Access denied")

    approval = await db.release_approval_requests.find_one({"id": approval_id, "release_id": release_id}, {"_id": 0})
    if not approval:
        raise HTTPException(status_code=404, detail="Approval request not found")

    status = normalize_approval_request_status(payload.status)
    if status == "pending":
        raise HTTPException(status_code=400, detail="Approval status must be approved or changes_requested")

    user_email = (user.get("email") or "").lower()
    if user_email != (approval.get("assignee_email") or "").lower() and user.get("role") not in INTERNAL_ROLES:
        raise HTTPException(status_code=403, detail="Only the assignee can update this approval")

    decision_at = datetime.now(timezone.utc).isoformat()
    decision_message = (payload.message or "").strip() or None
    await db.release_approval_requests.update_one(
        {"id": approval_id, "release_id": release_id},
        {"$set": {
            "status": status,
            "decision_message": decision_message,
            "decision_at": decision_at,
            "decided_by_name": user.get("name") or user.get("email"),
            "decided_by_email": user.get("email"),
        }}
    )
    updated = await db.release_approval_requests.find_one({"id": approval_id, "release_id": release_id}, {"_id": 0})
    await log_activity_event(
        action="release_approval_updated",
        message=f'{user.get("name") or user.get("email") or "A teammate"} marked an approval as {status.replace("_", " ")}.',
        actor=user,
        release=release,
        metadata={"approval_id": approval_id, "status": status},
    )
    creator_email = approval.get("created_by_email")
    if creator_email and creator_email.lower() != user_email:
        await send_release_approval_status_email(
            to_email=creator_email,
            release=release,
            status=status,
            message=decision_message,
        )
        await create_user_notification(
            user_email=creator_email,
            title=f'Approval updated for {release.get("title", "your release")}',
            body=f'{user.get("name") or user.get("email") or "A teammate"} marked the request as {status.replace("_", " ")}.',
            notification_type="approval_status",
            link=f'/music/{release_id}/command-center',
            metadata={"release_id": release_id, "approval_id": approval_id, "status": status},
        )
    return serialize_release_approval_request(updated)


@api_router.get("/notifications")
async def get_notifications(request: Request, limit: int = Query(25, ge=1, le=100)):
    user = await get_current_user(request)
    email = (user.get("email") or "").lower()
    query = {"$or": [{"user_id": str(user["_id"])}]}
    if email:
        query["$or"].append({"user_email": email})

    notifications = await db.notifications.find(query, {"_id": 0}).sort("created_at", -1).to_list(limit)
    unread_count = await db.notifications.count_documents({**query, "is_read": False})
    return {
        "items": [serialize_notification(item) for item in notifications],
        "unread_count": unread_count,
    }


@api_router.post("/notifications/read-all")
async def mark_all_notifications_read(request: Request):
    user = await get_current_user(request)
    email = (user.get("email") or "").lower()
    query = {"$or": [{"user_id": str(user["_id"])}]}
    if email:
        query["$or"].append({"user_email": email})

    await db.notifications.update_many(query, {"$set": {"is_read": True, "read_at": datetime.now(timezone.utc).isoformat()}})
    return {"message": "Notifications marked as read"}


@api_router.post("/notifications/{notification_id}/read")
async def mark_notification_read(notification_id: str, payload: NotificationReadUpdate, request: Request):
    user = await get_current_user(request)
    email = (user.get("email") or "").lower()
    notification = await db.notifications.find_one({"id": notification_id})
    if not notification:
        raise HTTPException(status_code=404, detail="Notification not found")

    if str(notification.get("user_id") or "") != str(user.get("_id")) and (notification.get("user_email") or "").lower() != email:
        raise HTTPException(status_code=403, detail="Access denied")

    await db.notifications.update_one(
        {"id": notification_id},
        {"$set": {
            "is_read": bool(payload.is_read),
            "read_at": datetime.now(timezone.utc).isoformat() if payload.is_read else None,
        }}
    )
    updated = await db.notifications.find_one({"id": notification_id}, {"_id": 0})
    return serialize_notification(updated)


@api_router.get("/public/releases/{release_ref}")
async def get_public_release_link(release_ref: str):
    release = await get_release_by_ref(release_ref)
    if not release:
        raise HTTPException(status_code=404, detail="Release not found")

    if release.get("status") not in {"approved", "distributed", "takedown_requested"}:
        raise HTTPException(status_code=404, detail="Release not available")
    return serialize_public_release(release)


@api_router.get("/public/releases/{release_ref}/pre-save")
async def get_public_pre_save_release(release_ref: str):
    release = await get_release_by_ref(release_ref)
    if not release:
        raise HTTPException(status_code=404, detail="Release not found")

    return serialize_public_release(release)


@api_router.get("/public/releases/{release_id}/stream")
async def stream_public_release_audio(release_id: str):
    release = await db.releases.find_one({"id": release_id}, {"_id": 0, "status": 1, "audio_path": 1, "release_date": 1})
    if not release:
        raise HTTPException(status_code=404, detail="Release not found")
    if release.get("status") != "distributed":
        raise HTTPException(status_code=403, detail="Audio streaming is only available after distribution")
    if not is_release_live_by_date(release.get("release_date")):
        raise HTTPException(status_code=403, detail="Audio streaming is only available on or after the release date")

    audio_path = release.get("audio_path")
    if not audio_path:
        raise HTTPException(status_code=404, detail="Audio not available")

    path = Path(audio_path)
    if not path.exists() or not path.is_file():
        raise HTTPException(status_code=404, detail="Audio file not found")

    extension = path.suffix.lower()
    media_type = {
        ".mp3": "audio/mpeg",
        ".wav": "audio/wav",
        ".flac": "audio/flac",
        ".m4a": "audio/mp4",
    }.get(extension, "application/octet-stream")

    return FileResponse(
        path,
        media_type=media_type,
        content_disposition_type="inline",
        headers={
            "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
            "Pragma": "no-cache",
            "Expires": "0",
            "X-Robots-Tag": "noindex, nofollow, noarchive",
            "X-Content-Type-Options": "nosniff",
            "Content-Security-Policy": "default-src 'none'",
        },
    )


@api_router.get("/releases/{release_id}/video-preview")
async def stream_release_video_preview(release_id: str, request: Request):
    user = await get_current_user(request)
    release = await db.releases.find_one({"id": release_id}, {"_id": 0})
    if not release:
        raise HTTPException(status_code=404, detail="Release not found")
    if not can_access_release(user, release):
        raise HTTPException(status_code=403, detail="Access denied")
    if (release.get("distribution_mode") or "music").strip().lower() != "video":
        raise HTTPException(status_code=400, detail="Video preview is only available for video releases")

    preview_path = await ensure_video_preview_file(release)
    if preview_path and preview_path.exists():
        return FileResponse(
            preview_path,
            media_type="video/mp4",
            content_disposition_type="inline",
            headers={
                "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
                "Pragma": "no-cache",
                "Expires": "0",
                "X-Robots-Tag": "noindex, nofollow, noarchive",
                "X-Content-Type-Options": "nosniff",
                "Content-Security-Policy": "default-src 'none'",
            },
        )

    video_path = release.get("video_path")
    if not video_path:
        raise HTTPException(status_code=404, detail="Video not available")

    path = Path(video_path)
    if not path.exists() or not path.is_file():
        raise HTTPException(status_code=404, detail="Video file not found")

    extension = path.suffix.lower()
    media_type = {
        ".mp4": "video/mp4",
        ".mov": "video/quicktime",
        ".m4v": "video/mp4",
    }.get(extension, "application/octet-stream")

    return FileResponse(
        path,
        media_type=media_type,
        content_disposition_type="inline",
        headers={
            "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
            "Pragma": "no-cache",
            "Expires": "0",
            "X-Robots-Tag": "noindex, nofollow, noarchive",
            "X-Content-Type-Options": "nosniff",
            "Content-Security-Policy": "default-src 'none'",
        },
    )


@api_router.api_route("/public/releases/{release_ref}/pre-save", methods=["GET", "POST"])
async def public_release_pre_save(release_ref: str, request: Request):
    release = await get_release_by_ref(release_ref)
    if not release:
        raise HTTPException(status_code=404, detail="Release not found")

    if request.method == "GET":
        return serialize_public_release(release)

    if release.get("status") not in {"approved", "distributed"}:
        raise HTTPException(status_code=400, detail="Pre-save is only available for upcoming releases")

    release_date = release.get("release_date")
    if not release_date:
        raise HTTPException(status_code=400, detail="Release date is required for pre-save")

    try:
        if is_release_live_by_date(release_date):
            raise HTTPException(status_code=400, detail="Pre-save is only available before release day")
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid release date")

    try:
        payload = PreSaveSignupCreate.model_validate(await request.json())
    except Exception as exc:
        raise HTTPException(status_code=422, detail="Invalid pre-save payload") from exc

    normalized_email = payload.email.strip().lower()
    pre_save_signups = getattr(db, "pre_save_signups", None)
    if pre_save_signups is None:
        return {"message": "Pre-save request captured"}

    existing = await pre_save_signups.find_one({"release_id": release["id"], "email": normalized_email})
    if existing:
        return {"message": "You are already on the pre-save list"}

    signup_doc = {
        "id": str(uuid.uuid4()),
        "release_id": release["id"],
        "email": normalized_email,
        "status": "new",
        "tags": [],
        "notes": None,
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    await pre_save_signups.insert_one(signup_doc)
    await log_activity_event(
        action="pre_save_signup",
        message=f'Captured a new pre-save signup for "{release.get("title", "Untitled Release")}".',
        release=release,
        metadata={"email": normalized_email},
    )
    return {"message": "Pre-save request captured"}


@api_router.post("/public/releases/{release_ref}/spotify-pre-save")
async def start_spotify_pre_save(release_ref: str, payload: SpotifyPreSaveStartCreate):
    if not spotify_is_configured():
        raise HTTPException(status_code=503, detail="Spotify pre-save is not configured yet")

    release = await db.releases.find_one({"$or": [{"id": release_ref}, {"promo_slug": release_ref}]}, {"_id": 0})
    if not release:
        raise HTTPException(status_code=404, detail="Release not found")
    if release.get("status") not in {"approved", "distributed"}:
        raise HTTPException(status_code=400, detail="Spotify pre-save is only available for upcoming releases")

    release_date = release.get("release_date")
    if not release_date:
        raise HTTPException(status_code=400, detail="Release date is required for pre-save")

    try:
        if is_release_live_by_date(release_date):
            raise HTTPException(status_code=400, detail="Spotify pre-save is only available before release day")
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid release date")

    normalized_email = payload.email.strip().lower()
    existing = await db.pre_save_signups.find_one({"release_id": release["id"], "email": normalized_email})
    if not existing:
        await db.pre_save_signups.insert_one({
            "id": str(uuid.uuid4()),
            "release_id": release["id"],
            "email": normalized_email,
            "created_at": datetime.now(timezone.utc).isoformat(),
        })

    state = secrets.token_urlsafe(24)
    await db.spotify_pre_save_sessions.insert_one({
        "id": str(uuid.uuid4()),
        "state": state,
        "release_id": release["id"],
        "release_ref": release_ref,
        "email": normalized_email,
        "created_at": datetime.now(timezone.utc).isoformat(),
    })
    return {"auth_url": build_spotify_auth_url(state)}


@api_router.get("/public/spotify/callback")
async def spotify_pre_save_callback(code: Optional[str] = None, state: Optional[str] = None, error: Optional[str] = None):
    if error:
        return Response(status_code=302, headers={"Location": f"{FRONTEND_URL}/pre-save?spotify_error={quote_plus(error)}"})
    if not code or not state:
        raise HTTPException(status_code=400, detail="Missing Spotify callback parameters")

    session = await db.spotify_pre_save_sessions.find_one({"state": state}, {"_id": 0})
    if not session:
        raise HTTPException(status_code=400, detail="Spotify session expired")

    try:
        token_payload = await spotify_exchange_code_for_tokens(code)
    except HTTPException as exc:
        logger.error(f"Spotify authorization code exchange failed: {exc.detail}")
        return Response(status_code=302, headers={"Location": f"{FRONTEND_URL}/pre-save/{session.get('release_ref') or session['release_id']}?spotify_error={quote_plus(str(exc.detail))}"})

    access_token = token_payload.get("access_token")
    refresh_token = token_payload.get("refresh_token")
    expires_in = int(token_payload.get("expires_in", 3600) or 3600)
    if not access_token:
        raise HTTPException(status_code=502, detail="Spotify authorization did not return an access token")

    now = datetime.now(timezone.utc)
    expires_at = (now + timedelta(seconds=max(expires_in - 60, 0))).isoformat()
    spotify_user_id = None
    pre_save_signups = getattr(db, "pre_save_signups", None)
    signup_filter = {"release_id": session["release_id"], "email": session["email"]}
    existing_signup = None
    if pre_save_signups is not None:
        existing_signup = await pre_save_signups.find_one(signup_filter, {"_id": 0})
        if not existing_signup:
            existing_signup = {
                "id": str(uuid.uuid4()),
                "release_id": session["release_id"],
                "email": session["email"],
                "status": "new",
                "tags": [],
                "notes": None,
                "created_at": now.isoformat(),
            }
            await pre_save_signups.insert_one(existing_signup)
    try:
        spotify_profile = await spotify_get_json("https://api.spotify.com/v1/me", access_token)
        spotify_user_id = spotify_profile.get("id")
    except HTTPException as exc:
        logger.warning(f"Spotify profile lookup failed during pre-save callback: {exc.detail}")

    update_doc = {
        "spotify_connected_at": now.isoformat(),
        "spotify_access_token": access_token,
        "spotify_token_expires_at": expires_at,
    }
    if refresh_token:
        update_doc["spotify_refresh_token"] = refresh_token
    else:
        logger.warning(f"Spotify callback for session {session.get('id')} did not return a refresh token")
    if spotify_user_id:
        update_doc["spotify_user_id"] = spotify_user_id

    if pre_save_signups is not None:
        await pre_save_signups.update_one(signup_filter, {"$set": update_doc}, upsert=True)
        if not (existing_signup or {}).get("spotify_presave_link_sent_at"):
            release = await get_release_by_ref(session["release_ref"] or session["release_id"])
            if release:
                try:
                    await send_spotify_presave_link_email(session["email"], release)
                    await pre_save_signups.update_one(
                        signup_filter,
                        {"$set": {
                            "spotify_presave_link_sent_at": now.isoformat(),
                            "spotify_presave_link_url": build_release_urls(release).get("pre_save_url"),
                        }},
                    )
                except Exception as exc:
                    logger.error(f"Failed to send Spotify pre-save link email for signup {session.get('id')}: {exc}")
    await db.spotify_pre_save_sessions.delete_one({"state": state})
    release_ref = session.get("release_ref") or session["release_id"]
    return Response(status_code=302, headers={"Location": f"{FRONTEND_URL}/pre-save/{release_ref}?spotify=connected"})


@api_router.get("/audience/pre-saves")
async def get_pre_save_audience(request: Request, release_id: Optional[str] = None):
    user = await get_current_user(request)

    release_query = get_release_scope_query(user)
    release_query["status"] = {"$in": ["approved", "distributed", "takedown_requested"]}
    if release_id:
        release_query["id"] = release_id

    releases = await db.releases.find(release_query, {"_id": 0, "id": 1, "title": 1, "release_date": 1, "primary_artists": 1}).to_list(500)
    if not releases:
        return {
            "summary": {
                "total_signups": 0,
                "spotify_connected": 0,
                "notified_live": 0,
                "release_count": 0,
            },
            "releases": [],
            "signups": [],
        }

    release_map = {item["id"]: item for item in releases}
    release_ids = list(release_map.keys())
    signups = await db.pre_save_signups.find(
        {"release_id": {"$in": release_ids}},
        {"_id": 0}
    ).sort("created_at", -1).to_list(2000)

    enriched_signups = []
    spotify_connected = 0
    notified_live = 0
    status_summary = {status: 0 for status in sorted(FAN_CRM_STATUSES)}
    for signup in signups:
        related_release = release_map.get(signup.get("release_id"))
        if not related_release:
            continue
        has_spotify = bool(signup.get("spotify_connected_at"))
        was_notified = bool(signup.get("notified_live_at"))
        crm_status = normalize_fan_crm_status(signup.get("status"))
        if has_spotify:
            spotify_connected += 1
        if was_notified:
            notified_live += 1
        status_summary[crm_status] = status_summary.get(crm_status, 0) + 1
        enriched_signups.append({
            **signup,
            "release_title": related_release.get("title"),
            "release_date": related_release.get("release_date"),
            "primary_artists": related_release.get("primary_artists", []),
            "spotify_connected": has_spotify,
            "notified_live": was_notified,
            "status": crm_status,
            "tags": normalize_fan_tags(signup.get("tags")),
            "notes": (signup.get("notes") or "").strip() or None,
        })

    return {
        "summary": {
            "total_signups": len(enriched_signups),
            "spotify_connected": spotify_connected,
            "notified_live": notified_live,
            "release_count": len(releases),
            "status_breakdown": status_summary,
        },
        "releases": releases,
        "signups": enriched_signups,
    }


@api_router.patch("/audience/pre-saves/{signup_id}")
async def update_pre_save_audience_entry(signup_id: str, payload: PreSaveAudienceUpdate, request: Request):
    user = await get_current_user(request)
    signup = await db.pre_save_signups.find_one({"id": signup_id}, {"_id": 0})
    if not signup:
        raise HTTPException(status_code=404, detail="Fan record not found")

    release = await db.releases.find_one({"id": signup.get("release_id")}, {"_id": 0})
    if not release:
        raise HTTPException(status_code=404, detail="Release not found")
    if not can_access_release(user, release):
        raise HTTPException(status_code=403, detail="Access denied")

    update_doc = {"updated_at": datetime.now(timezone.utc).isoformat()}
    if payload.status is not None:
        update_doc["status"] = normalize_fan_crm_status(payload.status)
    if payload.tags is not None:
        update_doc["tags"] = normalize_fan_tags(payload.tags)
    if payload.notes is not None:
        update_doc["notes"] = (payload.notes or "").strip()[:280] or None

    await db.pre_save_signups.update_one({"id": signup_id}, {"$set": update_doc})
    updated_signup = await db.pre_save_signups.find_one({"id": signup_id}, {"_id": 0})
    await log_activity_event(
        action="fan_record_updated",
        message=f'Updated a fan CRM record for "{release.get("title", "Untitled Release")}".',
        actor=user,
        release=release,
        metadata={"signup_id": signup_id, "status": updated_signup.get("status")},
    )
    return {
        **updated_signup,
        "status": normalize_fan_crm_status(updated_signup.get("status")),
        "tags": normalize_fan_tags(updated_signup.get("tags")),
        "notes": (updated_signup.get("notes") or "").strip() or None,
    }


@api_router.get("/releases/{release_id}/verification-request")
async def get_release_verification_request(release_id: str, request: Request):
    user = await get_current_user(request)
    release = await db.releases.find_one({"id": release_id}, {"_id": 0})
    if not release:
        raise HTTPException(status_code=404, detail="Release not found")

    if not can_access_release(user, release):
        raise HTTPException(status_code=403, detail="Access denied")

    if not release.get("verification_status"):
        raise HTTPException(status_code=404, detail="No verification request found for this release")

    return {
        "id": release["id"],
        "title": release.get("title"),
        "status": release.get("status"),
        "moderation_status": release.get("moderation_status"),
        "verification_status": release.get("verification_status"),
        "verification_requested_at": release.get("verification_requested_at"),
        "verification_notes": release.get("verification_notes"),
        "moderation_reason": release.get("moderation_reason"),
    }


@api_router.post("/releases/{release_id}/verification-response")
async def submit_release_verification_response(release_id: str, payload: VerificationResponseCreate, request: Request):
    user = await get_current_user(request)
    release = await db.releases.find_one({"id": release_id})
    if not release:
        raise HTTPException(status_code=404, detail="Release not found")

    if not can_access_release(user, release):
        raise HTTPException(status_code=403, detail="Access denied")

    if release.get("verification_status") not in {"requested", "responded"}:
        raise HTTPException(status_code=400, detail="This release is not currently awaiting verification")

    verification_message = payload.message.strip()
    if not verification_message:
        raise HTTPException(status_code=400, detail="Verification details are required")

    submitted_at = datetime.now(timezone.utc).isoformat()
    evidence_link = (payload.evidence_link or "").strip()
    ticket_body = verification_message
    if evidence_link:
        ticket_body = f"{ticket_body}\n\nEvidence link: {evidence_link}"

    ticket_doc = {
        "id": str(uuid.uuid4()),
        "user_id": user["_id"],
        "user_email": user["email"],
        "user_name": user["name"],
        "subject": f"Verification Response: {release.get('title', 'Untitled Release')}",
        "message": ticket_body,
        "category": "verification",
        "status": "open",
        "release_id": release_id,
        "created_at": submitted_at
    }
    await db.tickets.insert_one(ticket_doc)

    response_note = verification_message
    if evidence_link:
        response_note = f"{verification_message}\nEvidence link: {evidence_link}"

    await db.releases.update_one(
        {"id": release_id},
        {"$set": {
            "verification_status": "responded",
            "verification_response_at": submitted_at,
            "verification_response_message": response_note,
            "updated_at": submitted_at,
        }}
    )

    return {"message": "Verification response submitted", "ticket_id": ticket_doc["id"]}


@api_router.get("/artists/library")
async def get_artist_library(request: Request):
    user = await get_current_user(request)

    releases = await db.releases.find(
        get_release_scope_query(user),
        {"_id": 0, "primary_artists_full": 1, "featured_artists_full": 1}
    ).to_list(500)

    artist_map = {}

    def merge_artist(artist: dict, artist_type: str):
        name = (artist.get("name") or "").strip()
        if not name:
            return

        key = normalize_artist_library_key(name)
        if not key:
            return

        existing = artist_map.get(key)
        if not existing:
            existing = {
                "key": key,
                "id": artist.get("id"),
                "name": name,
                "isNewArtist": bool(artist.get("isNewArtist", False)),
                "spotifyUri": artist.get("spotifyUri") or "",
                "appleId": artist.get("appleId") or "",
                "instagram": artist.get("instagram") or "",
                "tiktok": artist.get("tiktok") or "",
                "status": artist.get("status") or "needs_links",
                "tags": artist.get("tags") or [],
                "showSocials": bool(artist.get("instagram") or artist.get("tiktok")),
                "types": set([artist_type]),
                "usage_count": 1,
            }
            artist_map[key] = existing
            return

        existing["usage_count"] += 1
        existing["types"].add(artist_type)
        if not existing["spotifyUri"] and artist.get("spotifyUri"):
            existing["spotifyUri"] = artist["spotifyUri"]
        if not existing["appleId"] and artist.get("appleId"):
            existing["appleId"] = artist["appleId"]
        if not existing["instagram"] and artist.get("instagram"):
            existing["instagram"] = artist["instagram"]
        if not existing["tiktok"] and artist.get("tiktok"):
            existing["tiktok"] = artist["tiktok"]
        if not existing.get("id") and artist.get("id"):
            existing["id"] = artist.get("id")
        if existing.get("status") == "needs_links" and artist.get("status"):
            existing["status"] = artist.get("status")
        if artist.get("tags"):
            existing["tags"] = normalize_roster_tags([*(existing.get("tags") or []), *artist.get("tags")])
        existing["showSocials"] = bool(existing["instagram"] or existing["tiktok"])
        existing["isNewArtist"] = existing["isNewArtist"] and bool(artist.get("isNewArtist", False))

    for release in releases:
        for artist in release.get("primary_artists_full", []):
            if isinstance(artist, dict):
                merge_artist(artist, "primary")
        for artist in release.get("featured_artists_full", []):
            if isinstance(artist, dict):
                merge_artist(artist, "featured")

    if has_artist_roster_access(user):
        artist_profiles = await db.artist_profiles.find(
            get_artist_profile_scope_query(user),
            {"_id": 0, "id": 1, "name": 1, "spotify_uri": 1, "apple_id": 1, "instagram": 1, "tiktok": 1, "is_new_artist": 1, "status": 1, "tags": 1}
        ).sort("name", 1).to_list(500)
        for profile in artist_profiles:
            merge_artist({
                "id": profile.get("id"),
                "name": profile.get("name"),
                "isNewArtist": bool(profile.get("is_new_artist", False)),
                "spotifyUri": profile.get("spotify_uri") or "",
                "appleId": profile.get("apple_id") or "",
                "instagram": profile.get("instagram") or "",
                "tiktok": profile.get("tiktok") or "",
                "status": profile.get("status") or "needs_links",
                "tags": profile.get("tags") or [],
            }, "saved")

    artists = []
    for artist in artist_map.values():
        artist["types"] = sorted(list(artist["types"]))
        artists.append(artist)

    artists.sort(key=lambda artist: (-artist["usage_count"], artist["name"].lower()))
    return artists


@api_router.get("/public/artists/{artist_ref}")
async def get_public_artist_profile(artist_ref: str):
    artist = await db.artist_profiles.find_one(
        {"$or": [{"id": artist_ref}, {"public_slug": artist_ref}]},
        {"_id": 0}
    )
    if not artist:
        candidates = await db.artist_profiles.find({}, {"_id": 0}).to_list(1000)
        artist = next((item for item in candidates if build_artist_profile_slug(item.get("name"), item.get("key")) == artist_ref), None)
    if not artist:
        raise HTTPException(status_code=404, detail="Artist profile not found")

    release_candidates = await db.releases.find(
        {"status": {"$in": ["approved", "distributed", "takedown_requested"]}},
        {"_id": 0}
    ).sort("release_date", -1).to_list(1000)

    releases = []
    for release in release_candidates:
        if not _release_mentions_artist(release, artist):
            continue
        serialized = serialize_release(release)
        releases.append({
            "id": serialized.get("id"),
            "title": serialized.get("title"),
            "release_date": serialized.get("release_date"),
            "status": serialized.get("status"),
            "artwork_url": build_public_upload_url(release.get("artwork_path")),
            "smart_link_url": serialized.get("smart_link_url"),
            "pre_save_url": serialized.get("pre_save_url"),
            "label_name": serialized.get("label_name"),
            "tracks": serialized.get("tracks") or [],
        })

    signup_count = await db.artist_profile_signups.count_documents({"artist_id": artist.get("id")})
    featured_release = releases[0] if releases else None

    return {
        "id": artist.get("id"),
        "name": artist.get("name"),
        "public_slug": artist.get("public_slug") or build_artist_profile_slug(artist.get("name"), artist.get("key")),
        "spotify_uri": artist.get("spotify_uri"),
        "apple_id": artist.get("apple_id"),
        "instagram": artist.get("instagram"),
        "tiktok": artist.get("tiktok"),
        "youtube": artist.get("youtube"),
        "website": artist.get("website"),
        "notes": artist.get("notes"),
        "tags": artist.get("tags") or [],
        "status": artist.get("status"),
        "releases": releases,
        "hometown": artist.get("hometown"),
        "headline": artist.get("headline"),
        "press_kit_url": artist.get("press_kit_url"),
        "mailing_list_intro": artist.get("mailing_list_intro"),
        "signup_count": signup_count,
        "featured_release": featured_release,
    }


@api_router.post("/public/artists/{artist_ref}/subscribe")
async def subscribe_to_public_artist_profile(artist_ref: str, payload: ArtistProfileSignupCreate):
    artist = await db.artist_profiles.find_one(
        {"$or": [{"id": artist_ref}, {"public_slug": artist_ref}]},
        {"_id": 0}
    )
    if not artist:
        raise HTTPException(status_code=404, detail="Artist profile not found")

    email = payload.email.lower().strip()
    source = normalize_artist_signup_source(payload.source)
    existing = await db.artist_profile_signups.find_one({"artist_id": artist.get("id"), "email": email})
    now = datetime.now(timezone.utc).isoformat()
    signup_doc = {
        "artist_id": artist.get("id"),
        "artist_name": artist.get("name"),
        "email": email,
        "name": (payload.name or "").strip() or None,
        "source": source,
        "created_at": now,
        "updated_at": now,
    }

    if existing:
        await db.artist_profile_signups.update_one(
            {"artist_id": artist.get("id"), "email": email},
            {"$set": {"source": source, "name": signup_doc["name"], "updated_at": now}}
        )
    else:
        signup_doc["id"] = str(uuid.uuid4())
        await db.artist_profile_signups.insert_one(signup_doc)

    await send_artist_profile_signup_email(
        to_email=email,
        artist_name=artist.get("name", "this artist"),
        profile_url=f"{FRONTEND_URL}/artist/{artist.get('public_slug') or artist.get('id')}",
    )
    return {"message": "You are subscribed", "already_subscribed": bool(existing)}


@api_router.get("/enterprise/artists")
async def get_enterprise_artists(request: Request):
    user = await get_current_user(request)
    if not has_artist_roster_access(user):
        raise HTTPException(status_code=403, detail="Artist roster is only available on Artist+, Label, and Enterprise plans")

    artists = await db.artist_profiles.find(
        get_artist_profile_scope_query(user),
        {"_id": 0}
    ).sort("created_at", -1).to_list(500)

    for artist in artists:
        if artist.get("public_slug"):
            continue
        generated_slug = await ensure_unique_artist_slug(build_artist_profile_slug(artist.get("name"), artist.get("key")), artist_id=artist.get("id"))
        await db.artist_profiles.update_one({"id": artist["id"]}, {"$set": {"public_slug": generated_slug}})
        artist["public_slug"] = generated_slug

    releases = await db.releases.find(
        get_release_scope_query(user),
        {"_id": 0, "id": 1, "title": 1, "release_date": 1, "status": 1, "assigned_artist_name": 1, "primary_artists": 1}
    ).to_list(1000)

    release_lookup = {}
    for release in releases:
        candidate_names = set((release.get("primary_artists") or []) + ([release.get("assigned_artist_name")] if release.get("assigned_artist_name") else []))
        normalized_candidates = {normalize_artist_library_key(name) for name in candidate_names if normalize_artist_library_key(name)}
        for key in normalized_candidates:
            release_lookup.setdefault(key, []).append({
                "id": release.get("id"),
                "title": release.get("title"),
                "release_date": release.get("release_date"),
                "status": release.get("status"),
            })

    enriched = []
    for artist in artists:
        key = artist.get("key") or normalize_artist_library_key(artist.get("name"))
        linked_releases = sorted(
            release_lookup.get(key, []),
            key=lambda item: (item.get("release_date") or "", item.get("title") or ""),
            reverse=True,
        )
        readiness = compute_artist_profile_readiness(artist)
        enriched.append({
            **serialize_artist_profile(artist),
            "public_slug": artist.get("public_slug") or build_artist_profile_slug(artist.get("name"), artist.get("key")),
            "linked_release_count": len(linked_releases),
            "linked_releases_preview": linked_releases[:3],
            "latest_release_date": linked_releases[0].get("release_date") if linked_releases else None,
            "readiness": readiness,
        })

    return enriched


@api_router.post("/enterprise/artists")
async def create_enterprise_artist(artist_data: ArtistProfileCreate, request: Request):
    user = await get_current_user(request)
    if not has_artist_roster_access(user):
        raise HTTPException(status_code=403, detail="Artist roster is only available on Artist+, Label, and Enterprise plans")

    name = artist_data.name.strip()
    if not name:
        raise HTTPException(status_code=400, detail="Artist name is required")

    key = normalize_artist_library_key(name)
    public_slug = await ensure_unique_artist_slug(build_artist_profile_slug(name, key))

    now = datetime.now(timezone.utc).isoformat()
    artist_doc = {
        "id": str(uuid.uuid4()),
        "owner_user_id": get_artist_profile_owner_id(user),
        "team_id": get_effective_team_id(user),
        "key": key,
        "public_slug": public_slug,
        "name": name,
        "spotify_uri": normalize_spotify_artist_uri(artist_data.spotify_uri),
        "apple_id": normalize_apple_artist_id(artist_data.apple_id),
        "instagram": (artist_data.instagram or "").strip() or None,
        "tiktok": (artist_data.tiktok or "").strip() or None,
        "youtube": (artist_data.youtube or "").strip() or None,
        "website": (artist_data.website or "").strip() or None,
        "notes": (artist_data.notes or "").strip() or None,
        "status": normalize_roster_status(artist_data.status),
        "tags": normalize_roster_tags(artist_data.tags),
        "is_new_artist": bool(artist_data.is_new_artist),
        "hometown": (artist_data.hometown or "").strip() or None,
        "headline": (artist_data.headline or "").strip() or None,
        "press_kit_url": (artist_data.press_kit_url or "").strip() or None,
        "mailing_list_intro": (artist_data.mailing_list_intro or "").strip() or None,
        "created_at": now,
        "updated_at": now,
    }
    await db.artist_profiles.insert_one(artist_doc)
    await log_activity_event(
        action="artist_profile_created",
        message=f'Created artist profile "{name}".',
        actor=user,
        team_id=get_effective_team_id(user),
        metadata={"artist_id": artist_doc["id"], "public_slug": public_slug},
    )
    artist_doc.pop("_id", None)
    return serialize_artist_profile(artist_doc)


@api_router.patch("/enterprise/artists/{artist_id}")
async def update_enterprise_artist(artist_id: str, artist_data: ArtistProfileUpdate, request: Request):
    user = await get_current_user(request)
    if not has_artist_roster_access(user):
        raise HTTPException(status_code=403, detail="Artist roster is only available on Artist+, Label, and Enterprise plans")

    existing = await db.artist_profiles.find_one({"$and": [{"id": artist_id}, get_artist_profile_scope_query(user)]})
    if not existing:
        raise HTTPException(status_code=404, detail="Artist profile not found")

    update_doc = {}
    if artist_data.name is not None:
        name = artist_data.name.strip()
        if not name:
            raise HTTPException(status_code=400, detail="Artist name is required")
        update_doc["name"] = name
        update_doc["key"] = normalize_artist_library_key(name)
        update_doc["public_slug"] = await ensure_unique_artist_slug(build_artist_profile_slug(name, update_doc["key"]), artist_id=artist_id)
    if artist_data.spotify_uri is not None:
        update_doc["spotify_uri"] = normalize_spotify_artist_uri(artist_data.spotify_uri)
    if artist_data.apple_id is not None:
        update_doc["apple_id"] = normalize_apple_artist_id(artist_data.apple_id)
    if artist_data.instagram is not None:
        update_doc["instagram"] = artist_data.instagram.strip() or None
    if artist_data.tiktok is not None:
        update_doc["tiktok"] = artist_data.tiktok.strip() or None
    if artist_data.youtube is not None:
        update_doc["youtube"] = artist_data.youtube.strip() or None
    if artist_data.website is not None:
        update_doc["website"] = artist_data.website.strip() or None
    if artist_data.notes is not None:
        update_doc["notes"] = artist_data.notes.strip() or None
    if artist_data.status is not None:
        update_doc["status"] = normalize_roster_status(artist_data.status)
    if artist_data.tags is not None:
        update_doc["tags"] = normalize_roster_tags(artist_data.tags)
    if artist_data.is_new_artist is not None:
        update_doc["is_new_artist"] = bool(artist_data.is_new_artist)
    if artist_data.hometown is not None:
        update_doc["hometown"] = artist_data.hometown.strip() or None
    if artist_data.headline is not None:
        update_doc["headline"] = artist_data.headline.strip() or None
    if artist_data.press_kit_url is not None:
        update_doc["press_kit_url"] = artist_data.press_kit_url.strip() or None
    if artist_data.mailing_list_intro is not None:
        update_doc["mailing_list_intro"] = artist_data.mailing_list_intro.strip() or None

    update_doc["updated_at"] = datetime.now(timezone.utc).isoformat()
    await db.artist_profiles.update_one({"$and": [{"id": artist_id}, get_artist_profile_scope_query(user)]}, {"$set": update_doc})
    updated = await db.artist_profiles.find_one({"$and": [{"id": artist_id}, get_artist_profile_scope_query(user)]}, {"_id": 0})
    await log_activity_event(
        action="artist_profile_updated",
        message=f'Updated artist profile "{updated.get("name", "Artist")}".',
        actor=user,
        team_id=get_effective_team_id(user),
        metadata={"artist_id": updated["id"], "public_slug": updated.get("public_slug")},
    )
    return serialize_artist_profile(updated)


@api_router.post("/enterprise/artists/import")
async def import_enterprise_artists(request: Request, file: UploadFile = File(...)):
    user = await get_current_user(request)
    if not has_artist_roster_access(user):
        raise HTTPException(status_code=403, detail="Artist roster is only available on Artist+, Label, and Enterprise plans")

    filename = (file.filename or "").lower()
    if not filename.endswith(".csv"):
        raise HTTPException(status_code=400, detail="Please upload a CSV file")

    raw_bytes = await file.read()
    try:
        decoded = raw_bytes.decode("utf-8-sig")
    except UnicodeDecodeError:
        raise HTTPException(status_code=400, detail="CSV must be UTF-8 encoded")

    reader = csv.DictReader(io.StringIO(decoded))
    created = 0
    updated = 0
    skipped = 0
    now = datetime.now(timezone.utc).isoformat()

    for row in reader:
        name = (row.get("name") or row.get("artist_name") or "").strip()
        if not name:
            skipped += 1
            continue

        key = normalize_artist_library_key(name)
        existing = await db.artist_profiles.find_one({"$and": [{"key": key}, get_artist_profile_scope_query(user)]})
        doc = {
            "name": name,
            "key": key,
            "public_slug": await ensure_unique_artist_slug(build_artist_profile_slug(name, key), artist_id=existing.get("id") if existing else None),
            "spotify_uri": (row.get("spotify_uri") or row.get("spotify") or "").strip() or None,
            "apple_id": (row.get("apple_id") or row.get("apple") or "").strip() or None,
            "instagram": (row.get("instagram") or "").strip() or None,
            "tiktok": (row.get("tiktok") or "").strip() or None,
            "youtube": (row.get("youtube") or "").strip() or None,
            "website": (row.get("website") or "").strip() or None,
            "hometown": (row.get("hometown") or "").strip() or None,
            "headline": (row.get("headline") or row.get("public_headline") or "").strip() or None,
            "press_kit_url": (row.get("press_kit_url") or row.get("press_kit") or "").strip() or None,
            "mailing_list_intro": (row.get("mailing_list_intro") or "").strip() or None,
            "notes": (row.get("notes") or "").strip() or None,
            "status": normalize_roster_status(row.get("status") or "needs_links"),
            "tags": normalize_roster_tags((row.get("tags") or "").split(",")),
            "is_new_artist": str(row.get("is_new_artist") or "").strip().lower() in {"1", "true", "yes", "y"},
            "updated_at": now,
        }
        if existing:
            await db.artist_profiles.update_one({"id": existing["id"]}, {"$set": doc})
            updated += 1
        else:
            doc.update({
                "id": str(uuid.uuid4()),
                "owner_user_id": get_artist_profile_owner_id(user),
                "team_id": get_effective_team_id(user),
                "created_at": now,
            })
            await db.artist_profiles.insert_one(doc)
            created += 1

    artists = await db.artist_profiles.find(get_artist_profile_scope_query(user), {"_id": 0}).sort("created_at", -1).to_list(500)
    return {
        "created": created,
        "updated": updated,
        "skipped": skipped,
        "artists": [serialize_artist_profile(artist) for artist in artists],
    }


@api_router.delete("/enterprise/artists/{artist_id}")
async def delete_enterprise_artist(artist_id: str, request: Request):
    user = await get_current_user(request)
    if not has_artist_roster_access(user):
        raise HTTPException(status_code=403, detail="Artist roster is only available on Artist+, Label, and Enterprise plans")

    result = await db.artist_profiles.delete_one({"$and": [{"id": artist_id}, get_artist_profile_scope_query(user)]})
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Artist profile not found")
    return {"message": "Artist deleted"}

async def update_release(
    release_id: str,
    update_data: ReleaseUpdate,
    request: Request,
    background_tasks: Optional[BackgroundTasks] = None,
):
    if background_tasks is None:
        background_tasks = BackgroundTasks()
    user = await get_current_user(request)
    require_non_viewer(user, "Viewer accounts cannot edit releases")
    release = await db.releases.find_one({"id": release_id})
    if not release:
        raise HTTPException(status_code=404, detail="Release not found")
    
    if not can_access_release(user, release):
        raise HTTPException(status_code=403, detail="Access denied")

    update_dict = {k: v for k, v in update_data.model_dump(by_alias=True).items() if v is not None}
    now = datetime.now(timezone.utc).isoformat()
    update_dict["updated_at"] = now
    plan_rules = get_plan_compliance_rules(get_user_plan(user))
    distribution_mode = (update_dict.get("distribution_mode") or release.get("distribution_mode") or "music").strip().lower()
    vevo_channel_action = (update_dict.get("vevo_channel_action") or release.get("vevo_channel_action") or "").strip().lower() or None
    vevo_channel_reference = (update_dict.get("vevo_channel_reference") or release.get("vevo_channel_reference") or "").strip() or None
    vevo_channel_review_status = normalize_vevo_channel_review_status(update_dict.get("vevo_channel_review_status") or release.get("vevo_channel_review_status"))
    if distribution_mode == "video":
        if not has_video_distribution_access(user):
            raise HTTPException(status_code=403, detail="Viewer accounts cannot edit video releases")
        if not (update_dict.get("video_beta_acknowledged") if "video_beta_acknowledged" in update_dict else release.get("video_beta_acknowledged")):
            raise HTTPException(status_code=400, detail="Please acknowledge the video distribution checklist")
        if vevo_channel_action not in {None, "existing", "create"}:
            raise HTTPException(status_code=400, detail="Invalid Vevo channel action")
        if not vevo_channel_action:
            raise HTTPException(status_code=400, detail="Choose an existing Vevo channel or request a new one in the dashboard")
        if vevo_channel_action == "existing" and not vevo_channel_reference:
            raise HTTPException(status_code=400, detail="An existing Vevo channel ID or URL is required")
        if vevo_channel_action == "create" and vevo_channel_review_status is None:
            vevo_channel_review_status = "pending"
        if (release.get("video_distribution_payment_status") or "").strip().lower() != "paid":
            update_dict["video_distribution_payment_status"] = "unpaid"

    if "title" in update_dict:
        update_dict["title"] = normalize_tier_title(update_dict["title"])

    if "primary_artists" in update_dict:
        normalized_primary = []
        for artist in update_dict["primary_artists"] or []:
            normalized_primary.append(normalize_artist_profile_links(artist) if isinstance(artist, dict) else {"name": str(artist), "isNewArtist": False})
        update_dict["primary_artists_full"] = normalized_primary
        update_dict["primary_artists"] = [artist.get("name", "").strip() for artist in normalized_primary if artist.get("name", "").strip()]

    if "featured_artists" in update_dict:
        normalized_featured = []
        for artist in update_dict["featured_artists"] or []:
            normalized_featured.append(artist if isinstance(artist, dict) else {"name": str(artist)})
        update_dict["featured_artists_full"] = normalized_featured
        update_dict["featured_artists"] = [artist.get("name", "").strip() for artist in normalized_featured if artist.get("name", "").strip()]

    if "collaborator_splits" in update_dict:
        collaborator_splits = parse_collaborator_splits(update_dict.get("collaborator_splits"))
        update_dict["collaborator_splits"] = collaborator_splits
        update_dict["owner_split_percent"] = max(0.0, round(100.0 - sum(split["share_percent"] for split in collaborator_splits), 4))

    if "tracks" in update_dict:
        normalized_primary_artists = update_dict.get("primary_artists_full") or release.get("primary_artists_full") or []
        genre_value = update_dict.get("genre") or release.get("genre")
        language_value = update_dict.get("language") or release.get("language")
        update_dict["tracks"] = normalize_release_tracks(
            ReleaseCreate(
                title=update_dict.get("title") or release.get("title"),
                genre=genre_value,
                language=language_value,
                release_date=update_dict.get("release_date") or release.get("release_date"),
                release_time=update_dict.get("release_time") or release.get("release_time") or "00:00",
                primary_artists=normalized_primary_artists,
                featured_artists=update_dict.get("featured_artists_full") or release.get("featured_artists_full") or [],
                tracks=update_dict.get("tracks") or [],
                rights_certified=True,
            ),
            genre=genre_value,
            language=language_value,
            primary_artists=normalized_primary_artists,
        )
        if update_dict["tracks"]:
            update_dict["isrc"] = update_dict.get("isrc") or update_dict["tracks"][0].get("isrc") or release.get("isrc")
            merged_featured = normalize_featured_artist_entries(update_dict.get("featured_artists_full") or release.get("featured_artists_full") or [])
            for track in update_dict["tracks"]:
                for artist in track.get("featured_artists_full", []):
                    key = (artist.get("name", "") or "").strip().lower()
                    if not key or any((existing.get("name", "") or "").strip().lower() == key for existing in merged_featured):
                        continue
                    merged_featured.append(artist)
            update_dict["featured_artists_full"] = merged_featured
            update_dict["featured_artists"] = [artist.get("name", "").strip() for artist in merged_featured if artist.get("name", "").strip()]

    if "is_explicit" in update_dict:
        update_dict["explicit"] = bool(update_dict["is_explicit"])
        update_dict["is_explicit"] = bool(update_dict["is_explicit"])
    elif "explicit" in update_dict:
        update_dict["is_explicit"] = bool(update_dict["explicit"])

    if "social_media_sound_pack" in update_dict:
        update_dict["social_media_sound_pack"] = bool(update_dict["social_media_sound_pack"])
    if "social_media_sound_pack_rights_confirmed" in update_dict:
        update_dict["social_media_sound_pack_rights_confirmed"] = bool(update_dict["social_media_sound_pack_rights_confirmed"])

    if "sublabel_name" in update_dict:
        parent_label_name = release.get("parent_label_name") or get_release_brand_name(user)
        sublabel_name = (update_dict.get("sublabel_name") or "").strip() or None
        brand_name = sublabel_name if has_branding_access(user) and sublabel_name else parent_label_name
        update_dict["sublabel_name"] = sublabel_name
        update_dict["label_name"] = brand_name
        if not plan_rules["custom_pline_cline"]:
            update_dict["p_line"] = f"℗ {datetime.now().year} The Record Base"
            update_dict["c_line"] = f"© {datetime.now().year} The Record Base"

    if "p_line" in update_dict or "c_line" in update_dict:
        if plan_rules["custom_pline_cline"]:
            if "p_line" in update_dict:
                update_dict["p_line"] = (update_dict.get("p_line") or "").strip() or release.get("p_line") or f"℗ {datetime.now().year} {release.get('label_name') or get_release_brand_name(user)}"
            if "c_line" in update_dict:
                update_dict["c_line"] = (update_dict.get("c_line") or "").strip() or release.get("c_line") or f"© {datetime.now().year} {release.get('label_name') or get_release_brand_name(user)}"
        else:
            update_dict["p_line"] = f"℗ {datetime.now().year} The Record Base"
            update_dict["c_line"] = f"© {datetime.now().year} The Record Base"

    if "assigned_artist_key" in update_dict:
        update_dict["assigned_artist_key"] = (update_dict.get("assigned_artist_key") or "").strip() or None
    if "assigned_artist_name" in update_dict:
        update_dict["assigned_artist_name"] = (update_dict.get("assigned_artist_name") or "").strip() or None
    if "internal_notes" in update_dict:
        update_dict["internal_notes"] = (update_dict.get("internal_notes") or "").strip() or None
    if "vevo_channel_action" in update_dict:
        update_dict["vevo_channel_action"] = (update_dict.get("vevo_channel_action") or "").strip().lower() or None
    if "vevo_channel_reference" in update_dict:
        update_dict["vevo_channel_reference"] = (update_dict.get("vevo_channel_reference") or "").strip() or None
    if "vevo_channel_review_status" in update_dict:
        update_dict["vevo_channel_review_status"] = normalize_vevo_channel_review_status(update_dict.get("vevo_channel_review_status"))
    if "vevo_channel_action" in update_dict and (update_dict.get("vevo_channel_action") or release.get("vevo_channel_action")) == "create":
        update_dict["vevo_channel_review_status"] = update_dict.get("vevo_channel_review_status") or release.get("vevo_channel_review_status") or "pending"
        update_dict["vevo_channel_reviewed_at"] = update_dict.get("vevo_channel_reviewed_at") if "vevo_channel_reviewed_at" in update_dict else release.get("vevo_channel_reviewed_at")
        update_dict["vevo_channel_reviewed_by"] = update_dict.get("vevo_channel_reviewed_by") if "vevo_channel_reviewed_by" in update_dict else release.get("vevo_channel_reviewed_by")
        update_dict["vevo_channel_review_notes"] = update_dict.get("vevo_channel_review_notes") if "vevo_channel_review_notes" in update_dict else release.get("vevo_channel_review_notes")
        update_dict["vevo_channel_payment_status"] = update_dict.get("vevo_channel_payment_status") or release.get("vevo_channel_payment_status") or "unpaid"
    if "vevo_channel_payment_status" in update_dict:
        update_dict["vevo_channel_payment_status"] = (update_dict.get("vevo_channel_payment_status") or "").strip().lower() or None
    if "vevo_channel_price_id" in update_dict:
        update_dict["vevo_channel_price_id"] = (update_dict.get("vevo_channel_price_id") or "").strip() or None
    if "vevo_channel_product_id" in update_dict:
        update_dict["vevo_channel_product_id"] = (update_dict.get("vevo_channel_product_id") or "").strip() or None
    if "video_beta_acknowledged" in update_dict:
        update_dict["video_beta_acknowledged"] = bool(update_dict["video_beta_acknowledged"]) if distribution_mode == "video" else None
    if "marketing_settings" in update_dict:
        update_dict["marketing_settings"] = normalize_marketing_settings(update_dict.get("marketing_settings"))
    if "spotify_uri" in update_dict:
        update_dict["spotify_uri"] = normalize_spotify_artist_uri(update_dict.get("spotify_uri"))
    if "apple_uri" in update_dict:
        update_dict["apple_uri"] = normalize_apple_artist_id(update_dict.get("apple_uri"))
    if "upc" in update_dict:
        update_dict["upc"] = (update_dict.get("upc") or "").strip() or None
    if "isrc" in update_dict:
        update_dict["isrc"] = (update_dict.get("isrc") or "").strip() or None

    if any(key in update_dict for key in {"title", "primary_artists", "primary_artists_full"}):
        update_dict["promo_slug"] = await build_release_slug(
            update_dict.get("title") or release.get("title"),
            update_dict.get("primary_artists") or release.get("primary_artists") or [],
            release_id=release_id,
        )

    should_resubmit_for_review = release.get("status") != "draft"
    if should_resubmit_for_review:
        next_status = "owner_review" if release.get("owner_approval_required") else "pending"
        update_dict.update({
            "status": next_status,
            "edit_pending_review": True,
            "edit_submitted_at": now,
            "edit_revision_count": int(release.get("edit_revision_count", 0) or 0) + 1,
            "rejection_reason": None,
            "rejected_at": None,
            "rejected_by": None,
            "store_rejection_reason": None,
            "store_rejected_at": None,
            "store_rejected_by": None,
            "moderation_reason": None,
            "moderation_checked_at": None,
            "moderation_details": None,
            "verification_status": None,
            "verification_requested_at": None,
            "verification_notes": None,
            "verification_response_at": None,
            "verification_response_message": None,
            "is_exported": False,
            "exported_at": None,
            "moderation_status": "PENDING" if next_status == "owner_review" else "PROCESSING",
        })
        await _delete_internal_approved_catalog_entries(release_id)
        await _delete_chromaprint_catalog_entries(release_id)

    await db.releases.update_one({"id": release_id}, {"$set": update_dict})
    updated_release = await db.releases.find_one({"id": release_id})
    await sync_release_split_records(updated_release)
    await log_activity_event(
        action="release_updated",
        message=f'Updated release "{updated_release.get("title", "Untitled Release")}".',
        actor=user,
        release=updated_release,
        metadata={"resubmitted": should_resubmit_for_review, "status": updated_release.get("status")},
    )

    if should_resubmit_for_review and update_dict.get("moderation_status") == "PROCESSING" and updated_release.get("audio_path"):
        background_tasks.add_task(run_release_moderation_pipeline, release_id)
    if should_resubmit_for_review and update_dict.get("moderation_status") == "PROCESSING" and is_video_distribution_release(updated_release) and updated_release.get("video_path"):
        background_tasks.add_task(run_video_distribution_moderation_pipeline, release_id)

    if should_resubmit_for_review:
        return {
            "message": "Release edits saved and sent back into review",
            "status": updated_release.get("status"),
            "edit_pending_review": True,
        }
    return {"message": "Release updated"}


@api_router.patch("/releases/{release_id}")
async def update_release_route(
    release_id: str,
    update_data: ReleaseUpdate,
    request: Request,
    background_tasks: BackgroundTasks,
):
    return await update_release(release_id, update_data, request, background_tasks)

@api_router.post("/releases/{release_id}/submit")
async def submit_release(release_id: str, request: Request, background_tasks: BackgroundTasks):
    user = await get_current_user(request)
    require_non_viewer(user, "Viewer accounts cannot submit releases")
    release = await db.releases.find_one({"id": release_id})
    if not release:
        raise HTTPException(status_code=404, detail="Release not found")
    
    if not can_access_release(user, release):
        raise HTTPException(status_code=403, detail="Access denied")

    distribution_mode = (release.get("distribution_mode") or "music").strip().lower()
    tracks = release.get("tracks") or []
    if distribution_mode == "video":
        if not has_video_distribution_access(user):
            raise HTTPException(status_code=403, detail="Viewer accounts cannot submit video releases")
        if not await is_vevo_channel_ready(release):
            raise HTTPException(status_code=400, detail="A Vevo channel must be set up before submitting this video release")
        if not release.get("video_path"):
            raise HTTPException(status_code=400, detail="A video file must be uploaded before submission")
    elif tracks and any(not track.get("audio_path") for track in tracks):
        raise HTTPException(status_code=400, detail="Every track must have an uploaded audio file before submission")
    
    now = datetime.now(timezone.utc).isoformat()
    next_status = "owner_review" if release.get("owner_approval_required") else "pending"
    next_priority = get_release_queue_priority_for_user(user)
    update_fields = {"status": next_status, "submitted_at": now, "updated_at": now}
    if next_priority:
        update_fields["admin_priority"] = next_priority
    await db.releases.update_one(
        {"id": release_id}, 
        {"$set": update_fields}
    )
    updated_release = {**release, **update_fields}
    await log_activity_event(
        action="release_submitted",
        message=f'Submitted "{release.get("title", "Untitled Release")}" for review.',
        actor=user,
        release=updated_release,
        metadata={"status": next_status},
    )
    if next_status == "owner_review":
        return {"message": "Release submitted for owner review"}
    if is_video_distribution_release(release):
        background_tasks.add_task(run_video_distribution_moderation_pipeline, release_id)
    else:
        background_tasks.add_task(run_release_moderation_pipeline, release_id)
    return {"message": "Release submitted for review"}


@api_router.post("/releases/{release_id}/owner-approve")
async def owner_approve_release(release_id: str, request: Request, background_tasks: BackgroundTasks):
    user = await get_current_user(request)
    release = await db.releases.find_one({"id": release_id})
    if not release:
        raise HTTPException(status_code=404, detail="Release not found")

    if release.get("status") != "owner_review":
        raise HTTPException(status_code=400, detail="This release is not awaiting owner review")

    if user["role"] not in INTERNAL_ROLES:
        effective_team_id = get_effective_team_id(user)
        if user.get("role") != "label_owner" or effective_team_id != release.get("team_id"):
            raise HTTPException(status_code=403, detail="Only the team owner can approve this release")

    now = datetime.now(timezone.utc).isoformat()
    await db.releases.update_one(
        {"id": release_id},
        {"$set": {
            "status": "pending",
            "edit_pending_review": False,
            "owner_reviewed_at": now,
            "owner_reviewed_by": user.get("_id"),
            "moderation_status": "PROCESSING",
            "moderation_reason": None,
            "moderation_checked_at": None,
            "moderation_details": None,
            "updated_at": now,
        }}
    )
    updated_release = await db.releases.find_one({"id": release_id})
    await log_activity_event(
        action="owner_approved_release",
        message=f'Approved "{release.get("title", "Untitled Release")}" for platform review.',
        actor=user,
        release=updated_release,
        metadata={"status": updated_release.get("status")},
    )
    background_tasks.add_task(run_release_moderation_pipeline, release_id)
    return {"message": "Release approved for platform review"}

@api_router.delete("/releases/{release_id}")
async def delete_release(release_id: str, request: Request):
    user = await get_current_user(request)
    require_non_viewer(user, "Viewer accounts cannot manage takedowns")
    release = await db.releases.find_one({"id": release_id})
    if not release:
        raise HTTPException(status_code=404, detail="Release not found")
    
    if not can_access_release(user, release):
        raise HTTPException(status_code=403, detail="Access denied")

    local_only_statuses = {"draft", "owner_review", "pending", "approved", "rejected", "store_rejected"}
    if release.get("status") in local_only_statuses:
        if release.get("status") != "approved":
            cleanup_release_files(release)
        await db.releases.delete_one({"id": release_id})
        for collection_name in ("royalty_splits", "release_comments", "release_approval_requests", "activity_events", "pre_save_signups"):
            collection = getattr(db, collection_name, None)
            if collection is not None:
                await collection.delete_many({"release_id": release_id})
        return {"message": "Draft release deleted"}

    if release.get("status") == "takedown_requested":
        return {"message": "Takedown already requested", "status": "takedown_requested", "takedown_date": release.get("takedown_date")}

    request_date = datetime.now(timezone.utc).isoformat()
    await db.releases.update_one(
        {"id": release_id},
        {"$set": {
            "status": "takedown_requested",
            "takedown_date": request_date,
            "takedown_request_date": request_date,
            "updated_at": request_date
        }}
    )
    await send_takedown_requested_email(release)
    return {"message": "Takedown requested", "status": "takedown_requested", "takedown_date": request_date}


@api_router.post("/releases/{release_id}/request-takedown")
async def request_takedown(release_id: str, request: Request):
    user = await get_current_user(request)
    require_non_viewer(user, "Viewer accounts cannot manage takedowns")
    release = await db.releases.find_one({"id": release_id})
    if not release:
        raise HTTPException(status_code=404, detail="Release not found")

    if not can_access_release(user, release):
        raise HTTPException(status_code=403, detail="Access denied")

    if release.get("status") in {"draft", "owner_review", "pending", "rejected", "store_rejected"}:
        raise HTTPException(status_code=400, detail="Only distributed releases can be sent to the takedown queue")

    if release.get("status") == "takedown_requested":
        return {"message": "Takedown already requested"}

    request_date = datetime.now(timezone.utc).isoformat()
    await db.releases.update_one(
        {"id": release_id},
        {"$set": {
            "status": "takedown_requested",
            "takedown_date": request_date,
            "takedown_request_date": request_date,
            "updated_at": request_date
        }}
    )
    await send_takedown_requested_email(release)
    return {"message": "Takedown requested", "status": "takedown_requested", "takedown_date": request_date}

# File upload routes
@api_router.post("/releases/{release_id}/artwork")
async def upload_artwork(release_id: str, request: Request, file: UploadFile = File(...)):
    try:
        user = await get_current_user(request)
        require_non_viewer(user, "Viewer accounts cannot upload artwork")
        release = await db.releases.find_one({"id": release_id})
        if not release:
            raise HTTPException(status_code=404, detail="Release not found")
        if not can_access_release(user, release):
            raise HTTPException(status_code=403, detail="Access denied")

        ext = validate_upload_file(
            file,
            allowed_extensions={"jpg", "jpeg", "png", "webp"},
            max_bytes=15 * 1024 * 1024,
            label="Artwork",
        )
        content = await file.read()
        if len(content) > 15 * 1024 * 1024:
            raise HTTPException(status_code=400, detail="Artwork exceeds the 15MB upload limit")

        for existing_path in get_artwork_file_candidates(release_id):
            remove_file_if_exists(existing_path)

        path = ARTWORK_UPLOAD_DIR / f"{release_id}_artwork.{ext}"
        path.write_bytes(content)

        stored_path = str(path)
        await db.releases.update_one(
            {"id": release_id},
            {"$set": {
                "artwork_path": stored_path,
                "artwork_original_filename": file.filename,
                "artwork_size_bytes": len(content),
                "artwork_uploaded_at": datetime.now(timezone.utc).isoformat(),
                "updated_at": datetime.now(timezone.utc).isoformat(),
            }}
        )

        return {"message": "Artwork uploaded", "path": stored_path, "url": build_public_upload_url(stored_path)}
    except HTTPException:
        raise
    except Exception as exc:
        logger.exception("Artwork upload failed for release %s", release_id)
        raise HTTPException(status_code=500, detail=f"Artwork upload failed: {exc}")


@api_router.post("/releases/{release_id}/video")
async def upload_video(release_id: str, request: Request, file: UploadFile = File(...)):
    try:
        user = await get_current_user(request)
        require_non_viewer(user, "Viewer accounts cannot upload video")
        release = await db.releases.find_one({"id": release_id})
        if not release:
            raise HTTPException(status_code=404, detail="Release not found")
        if not can_access_release(user, release):
            raise HTTPException(status_code=403, detail="Access denied")
        if (release.get("distribution_mode") or "music").strip().lower() != "video":
            raise HTTPException(status_code=400, detail="Video uploads are only available for video distribution releases")
        if not has_video_distribution_access(user):
            raise HTTPException(status_code=403, detail="Enterprise plan access is required to upload video")
        if not await is_vevo_channel_ready(release):
            raise HTTPException(status_code=402, detail="A Vevo channel must be set up in the dashboard before uploading the video")
        payment_status = (release.get("video_distribution_payment_status") or "").strip().lower()
        if get_user_plan(user) == "enterprise" and not payment_status:
            payment_status = "included"
        if payment_status not in {"paid", "included"}:
            raise HTTPException(status_code=402, detail="Video payment is required before uploading the file")

        ext = validate_upload_file(
            file,
            allowed_extensions={"mp4", "mov", "m4v"},
            max_bytes=5 * 1024 * 1024 * 1024,
            label="Video file",
        )

        path = get_video_file_path(release_id, ext)
        temp_path = path.with_name(f"{path.name}.part")
        for existing_path in get_video_file_candidates(release_id):
            remove_file_if_exists(existing_path)
        try:
            bytes_written = await stream_upload_file_to_path(
                file,
                temp_path,
                max_bytes=5 * 1024 * 1024 * 1024,
            )
            os.replace(temp_path, path)
        except Exception:
            remove_file_if_exists(temp_path)
            raise
        stored_path = str(path)

        await db.releases.update_one(
            {"id": release_id},
            {"$set": {
                "video_path": stored_path,
                "video_original_filename": file.filename,
                "video_size_bytes": bytes_written,
                "video_uploaded_at": datetime.now(timezone.utc).isoformat(),
                "video_distribution_payment_status": "included" if get_user_plan(user) == "enterprise" else "unpaid",
                "video_distribution_paid_at": release.get("video_distribution_paid_at"),
                "video_distribution_checkout_session_id": release.get("video_distribution_checkout_session_id"),
                "video_distribution_price_id": release.get("video_distribution_price_id"),
                "video_distribution_amount_total": release.get("video_distribution_amount_total"),
                "video_distribution_currency": release.get("video_distribution_currency"),
                "updated_at": datetime.now(timezone.utc).isoformat(),
            }}
        )

        return {"message": "Video uploaded", "path": stored_path, "url": build_public_upload_url(stored_path)}
    except HTTPException:
        raise
    except Exception as exc:
        logger.exception("Video upload failed for release %s", release_id)
        raise HTTPException(status_code=500, detail=f"Video upload failed: {exc}")

@api_router.post("/releases/{release_id}/tracks/{track_number}/audio")
async def upload_track_audio(release_id: str, track_number: int, request: Request, background_tasks: BackgroundTasks, file: UploadFile = File(...)):
    try:
        user = await get_current_user(request)
        require_non_viewer(user, "Viewer accounts cannot upload audio")
        release = await db.releases.find_one({"id": release_id})
        if not release:
            raise HTTPException(status_code=404, detail="Release not found")
        if not can_access_release(user, release):
            raise HTTPException(status_code=403, detail="Access denied")
        tracks = release.get("tracks") or []
        if not isinstance(tracks, list):
            raise HTTPException(status_code=400, detail="Release track list is invalid")
        if track_number < 1 or track_number > len(tracks):
            raise HTTPException(status_code=404, detail="Track not found")
        track_entry = tracks[track_number - 1]
        if not isinstance(track_entry, dict):
            raise HTTPException(status_code=400, detail=f"Track {track_number} is invalid")

        extension = validate_upload_file(
            file,
            allowed_extensions={"wav", "mp3", "flac", "m4a"},
            max_bytes=200 * 1024 * 1024,
            label="Audio file",
        )

        content = await file.read()
        if len(content) > 200 * 1024 * 1024:
            raise HTTPException(status_code=400, detail="Audio file exceeds the 200MB upload limit")
        existing_path = tracks[track_number - 1].get("audio_path")
        if existing_path:
            remove_file_if_exists(Path(existing_path))

        path = get_audio_file_path(release_id) if track_number == 1 else get_track_audio_file_path(release_id, track_number, extension)
        path.write_bytes(content)

        stored_path = str(path)
        track_entry["audio_path"] = stored_path
        track_entry["audio_uploaded"] = True
        track_entry["audio_url"] = build_public_upload_url(stored_path)
        track_entry["audio_original_filename"] = file.filename
        track_entry["audio_size_bytes"] = len(content)
        track_entry["audio_uploaded_at"] = datetime.now(timezone.utc).isoformat()
        first_track_path = tracks[0].get("audio_path") if tracks and isinstance(tracks[0], dict) else None
        moderation_status = "PENDING" if release.get("owner_approval_required") else "PROCESSING"
        await db.releases.update_one(
            {"id": release_id},
            {"$set": {
                "audio_path": first_track_path,
                "tracks": tracks,
                "moderation_status": moderation_status,
                "moderation_reason": None,
                "moderation_checked_at": None,
                "moderation_details": None,
                "updated_at": datetime.now(timezone.utc).isoformat()
            }}
        )
        if not release.get("owner_approval_required"):
            background_tasks.add_task(run_release_moderation_pipeline, release_id)

        return {"message": "Track audio uploaded", "path": stored_path, "url": build_public_upload_url(stored_path)}
    except HTTPException:
        raise
    except Exception as exc:
        logger.exception("Track upload failed for release %s track %s", release_id, track_number)
        raise HTTPException(status_code=500, detail=f"Track upload failed: {exc}")


async def upload_audio(
    release_id: str,
    request: Request,
    file: UploadFile,
    background_tasks: Optional[BackgroundTasks] = None,
):
    if background_tasks is None:
        background_tasks = BackgroundTasks()
    return await upload_track_audio(release_id, 1, request, background_tasks, file)


@api_router.post("/releases/{release_id}/audio")
async def upload_audio_route(
    release_id: str,
    request: Request,
    background_tasks: BackgroundTasks,
    file: UploadFile = File(...),
):
    return await upload_audio(release_id, request, file, background_tasks)

# Dashboard stats
@api_router.get("/dashboard/stats")
async def get_dashboard_stats(request: Request, owned_only: bool = Query(True)):
    user = await get_current_user(request)
    
    if user["role"] in INTERNAL_ROLES and not owned_only:
        query = {}
    else:
        query = get_release_scope_query(user)
    
    total_releases = await db.releases.count_documents(query)
    approved_releases = await db.releases.count_documents({**query, "status": {"$in": ["approved", "distributed"]}})
    pending_releases = await db.releases.count_documents({**query, "status": {"$in": ["draft", "owner_review", "pending", "processing"]}})
    owner_review_releases = await db.releases.count_documents({**query, "status": "owner_review"})
    roster_query = get_artist_profile_scope_query(user) if user["role"] not in INTERNAL_ROLES or owned_only else {}
    roster_total = await db.artist_profiles.count_documents(roster_query)
    roster_ready = await db.artist_profiles.count_documents({**roster_query, "status": "ready"})
    roster_active = await db.artist_profiles.count_documents({**roster_query, "status": "active"})

    assigned_pipeline = [
        {"$match": {**query, "assigned_artist_name": {"$nin": [None, ""]}}},
        {"$group": {"_id": "$assigned_artist_name", "count": {"$sum": 1}}},
        {"$sort": {"count": -1, "_id": 1}},
        {"$limit": 5},
    ]
    assigned_artists = await db.releases.aggregate(assigned_pipeline).to_list(5)
    
    # Build earnings and imported stream activity chart data from royalty transaction history
    scope_users = [user]
    if should_scope_bank_to_label_team(user):
        scoped_users = await get_label_bank_scope_users(user)
        if scoped_users:
            scope_users = scoped_users
    scope_user_ids = collect_scope_user_identifiers(scope_users)
    transaction_history = await db.transaction_history.find(
        {"user_id": {"$in": scope_user_ids}},
        {"_id": 0, "created_at": 1, "amount": 1, "estimated_amount": 1, "stream_count": 1, "source_platform": 1, "period": 1, "description": 1, "type": 1}
    ).sort("created_at", 1).to_list(250)

    earnings_by_month = {}
    streams_by_month = {}
    platform_streams = {"spotify": 0, "deezer": 0, "meta": 0, "tiktok": 0, "apple music": 0, "shazam": 0, "other": 0}
    total_earnings = 0.0
    estimated_payment = 0.0
    for entry in transaction_history:
        amount = float(entry.get("amount", 0) or 0)
        entry_type = (entry.get("type") or "").strip().lower()
        estimated_amount = float(entry.get("estimated_amount", 0) or 0)
        total_earnings += amount
        if estimated_amount and entry_type == "estimate":
            estimated_payment += estimated_amount
        elif entry_type == "estimate":
            estimated_payment += amount
        stream_count = int(float(entry.get("stream_count", 0) or 0) or 0)
        source_platform = (entry.get("source_platform") or "other").strip().lower()
        if source_platform not in platform_streams:
            source_platform = "other"
        platform_streams[source_platform] = platform_streams.get(source_platform, 0) + max(0, stream_count)

        created_at = entry.get("created_at")
        try:
            label = datetime.fromisoformat(created_at).strftime("%b %Y")
        except Exception:
            label = "Unknown"
        earnings_by_month[label] = round(earnings_by_month.get(label, 0.0) + amount, 2)
        streams_by_month[label] = int(streams_by_month.get(label, 0) + max(0, stream_count))

    earnings_data = [{"label": label, "earnings": max(0.0, amount)} for label, amount in earnings_by_month.items()]
    stream_activity_data = [{"label": label, "streams": int(count)} for label, count in streams_by_month.items()]
    display_earnings = round(max(0.0, total_earnings), 2)
    total_streams = sum(max(0, int(float(entry.get("stream_count", 0) or 0) or 0)) for entry in transaction_history)
    if total_streams <= 0:
        pipeline = [
            {"$match": query},
            {"$group": {"_id": None, "total_streams": {"$sum": {"$ifNull": ["$streams", 0]}}, "total_revenue": {"$sum": {"$ifNull": ["$revenue", 0]}}}}
        ]
        result = await db.releases.aggregate(pipeline).to_list(1)
        totals = result[0] if result else {"total_streams": 0, "total_revenue": 0}
        total_streams = int(totals.get("total_streams", 0) or 0)
    estimated_streams = sum(count for platform_name, count in platform_streams.items() if platform_name != "other")

    return {
        "total_releases": total_releases,
        "approved_releases": approved_releases,
        "pending_releases": pending_releases,
        "owner_review_releases": owner_review_releases,
        "total_streams": total_streams,
        "total_revenue": display_earnings,
        "total_earnings": display_earnings,
        "wallet_balance": user.get("wallet_balance", 0),
        "estimated_payment": round(estimated_payment, 2),
        "estimated_stream_rate": USAGE_ESTIMATED_STREAM_RATE,
        "estimated_streams": estimated_streams,
        "earnings_data": earnings_data,
        "stream_activity_data": stream_activity_data,
        "stream_platform_activity": platform_streams,
        "roster_total": roster_total,
        "roster_ready": roster_ready,
        "roster_active": roster_active,
        "assigned_artists": [{"name": entry.get("_id"), "count": entry.get("count", 0)} for entry in assigned_artists],
    }

@api_router.get("/bank/monthly-statement.csv")
async def download_bank_monthly_statement_csv(request: Request, period: Optional[str] = Query(None)):
    user = await get_current_user(request)
    if user["role"] == "viewer":
        raise HTTPException(status_code=403, detail="Access denied to bank")

    rows, statement_period = await build_monthly_bank_statement_rows(user, period=period)
    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow([
        "period",
        "user_name",
        "email",
        "role",
        "credits",
        "debits",
        "net_total",
        "estimated_income",
        "stream_count",
        "pending_withdrawals",
        "wallet_balance",
        "bank_balance",
        "transaction_count",
    ])
    for row in rows:
        writer.writerow([
            row["period"],
            row["user_name"],
            row["email"],
            row["role"],
            f'{row["credits"]:.2f}',
            f'{row["debits"]:.2f}',
            f'{row["net_total"]:.2f}',
            f'{row["estimated_income"]:.2f}',
            row["stream_count"],
            f'{row["pending_withdrawals"]:.2f}',
            f'{row["wallet_balance"]:.2f}',
            f'{row["bank_balance"]:.2f}',
            row["transaction_count"],
        ])

    output.seek(0)
    filename = f"bank-statement-{statement_period}.csv"
    return Response(
        content=output.getvalue(),
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )

# Bank/Wallet routes
ALLOWED_PAYOUT_METHODS = {"bank_transfer", "venmo", "cash_app"}

@api_router.get("/bank/summary")
async def get_bank_summary(request: Request):
    user = await get_current_user(request)
    if user["role"] in ["viewer"]:
        raise HTTPException(status_code=403, detail="Access denied to bank")

    scope_type = "personal"
    scope_users = [user]
    if should_scope_bank_to_label_team(user):
        scoped_users = await get_label_bank_scope_users(user)
        if scoped_users:
            scope_users = scoped_users
            scope_type = "label_team"

    scope_user_ids = collect_scope_user_identifiers(scope_users)

    withdrawals = await db.withdrawals.find({"user_id": {"$in": scope_user_ids}}, {"_id": 0}).sort("created_at", -1).to_list(20)
    splits = await db.royalty_splits.find({"owner_id": {"$in": scope_user_ids}}, {"_id": 0}).to_list(50)
    transactions = await db.transactions.find({"user_id": {"$in": scope_user_ids}}, {"_id": 0}).sort("created_at", -1).to_list(100)
    if not transactions:
        transactions = await db.transaction_history.find({"user_id": {"$in": scope_user_ids}}, {"_id": 0}).sort("created_at", -1).to_list(100)
    transaction_summary = summarize_bank_transactions(transactions)
    release_titles = await build_release_titles_map(transaction_summary["release_ids"])
    for release_id, bucket in transaction_summary["release_earnings"].items():
        bucket["release_title"] = release_titles.get(release_id, bucket["release_title"])

    release_breakdown = sorted(transaction_summary["release_earnings"].values(), key=lambda item: (-item["total_earnings"], item["release_title"].lower()))
    period_breakdown = sorted(transaction_summary["period_earnings"].values(), key=lambda item: item["period"], reverse=True)
    team_artist_breakdown, team_artist_totals = ([], {"artist_count": 0, "total_available_balance": 0.0, "total_net_income": 0.0, "total_pending_withdrawals": 0.0})
    if can_manage_artist_earnings(user) and user.get("role") not in INTERNAL_ROLES:
        team_artist_breakdown, team_artist_totals = await build_team_artist_bank_breakdown(user)

    display_balance = get_nonnegative_available_funds(user)
    if scope_type == "label_team":
        display_balance = round(max(0.0, team_artist_totals.get("total_available_balance", display_balance)), 2)
    
    return {
        "scope_type": scope_type,
        "wallet_balance": display_balance,
        "bank_balance": display_balance,
        "can_request_payout": bool(
            user.get("role") in INTERNAL_ROLES
            or (can_manage_artist_earnings(user) and get_compliance_status(user) == "VERIFIED")
        ),
        "is_read_only": not can_manage_artist_earnings(user),
        "can_manage_artist_earnings": bool(can_manage_artist_earnings(user) and user.get("role") not in INTERNAL_ROLES),
        "personal_wallet_balance": user.get("wallet_balance", 0),
        "personal_bank_balance": user.get("bank_balance", 0),
        "pending_withdrawals": sum(w["amount"] for w in withdrawals if w["status"] == "pending"),
        "withdrawals": withdrawals,
        "payout_profile": user.get("payout_profile"),
        "splits": splits,
        "transaction_history": transactions,
        "transactions": transactions,
        "net_income": transaction_summary["net_income"],
        "release_breakdown": release_breakdown,
        "period_breakdown": period_breakdown,
        "team_artist_breakdown": team_artist_breakdown,
        "team_artist_totals": team_artist_totals,
    }


@api_router.post("/bank/payout-profile")
async def save_payout_profile(payload: PayoutProfileUpdate, request: Request):
    user = await get_current_user(request)
    if user["role"] == "viewer" or not can_manage_artist_earnings(user):
        raise HTTPException(status_code=403, detail="Access denied")

    payment_method = (payload.payment_method or "").strip()
    payment_details = (payload.payment_details or "").strip()
    if payment_method not in ALLOWED_PAYOUT_METHODS:
        raise HTTPException(status_code=400, detail="Please choose a valid payout method")
    if not payment_details:
        raise HTTPException(status_code=400, detail="Payment details are required")

    now = datetime.now(timezone.utc).isoformat()
    payout_profile = {
        "payment_method": payment_method,
        "payment_details": payment_details,
        "updated_at": now,
    }
    await db.users.update_one(
        {"_id": ObjectId(user["_id"])},
        {"$set": {"payout_profile": payout_profile, "updated_at": now}},
    )
    return {"message": "Payout profile saved", "payout_profile": payout_profile}


@api_router.post("/bank/adjustments")
async def create_bank_adjustment(payload: BankAdjustmentRequest, request: Request):
    user = await get_current_user(request)
    if user.get("role") not in INTERNAL_ROLES:
        raise HTTPException(status_code=403, detail="Only internal staff can adjust earnings")

    try:
        target_object_id = ObjectId(payload.target_user_id)
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid artist account")

    target_user = await db.users.find_one({"_id": target_object_id})
    if not target_user:
        raise HTTPException(status_code=404, detail="Artist account not found")

    if target_user.get("role") in INTERNAL_ROLES:
        raise HTTPException(status_code=400, detail="Internal staff accounts cannot be adjusted")

    amount = round(float(payload.amount or 0), 2)
    if amount == 0:
        raise HTTPException(status_code=400, detail="Adjustment amount must be greater than zero or less than zero")

    reason = (payload.reason or "").strip()
    if not reason:
        raise HTTPException(status_code=400, detail="A reason is required for earnings adjustments")

    await db.users.update_one(
        {"_id": target_object_id},
        {"$inc": {"wallet_balance": amount, "bank_balance": amount}},
    )
    created_at = datetime.now(timezone.utc).isoformat()
    await create_transaction_entry(
        user_id=str(target_object_id),
        release_id=None,
        amount=amount,
        source="Manual Adjustment",
        entry_type="Credit" if amount > 0 else "Adjustment",
        description=f"Manual adjustment: {reason}",
        created_at=created_at,
        extra={
            "adjusted_by_user_id": user["_id"],
            "adjusted_by_email": user.get("email"),
            "adjustment_reason": reason,
            "is_manual_adjustment": True,
        },
    )

    return {"message": "Earnings adjustment applied"}

@api_router.post("/bank/withdraw")
async def request_withdrawal(withdrawal: WithdrawalRequest, request: Request):
    user = await get_current_user(request)
    if user["role"] == "viewer" or not can_manage_artist_earnings(user):
        raise HTTPException(status_code=403, detail="Access denied")
    require_verified_tax_form(user)
    
    available_funds = get_user_available_funds(user)
    if withdrawal.amount > available_funds:
        raise HTTPException(status_code=400, detail="Insufficient balance")

    payout_profile = user.get("payout_profile") or {}
    payment_method = (withdrawal.payment_method or "").strip() or (payout_profile.get("payment_method") or "")
    payment_details = (withdrawal.payment_details or "").strip() or (payout_profile.get("payment_details") or "")
    if payment_method not in ALLOWED_PAYOUT_METHODS:
        raise HTTPException(status_code=400, detail="Please choose a valid payout method")
    if not payment_details:
        raise HTTPException(status_code=400, detail="Payment details are required")
    
    created_at = datetime.now(timezone.utc).isoformat()
    withdrawal_doc = {
        "id": str(uuid.uuid4()),
        "user_id": user["_id"],
        "user_name": user.get("name"),
        "user_email": user.get("email"),
        "amount": withdrawal.amount,
        "payment_method": payment_method,
        "payment_details": payment_details,
        "status": "pending",
        "created_at": created_at
    }
    await db.withdrawals.insert_one(withdrawal_doc)
    await create_transaction_entry(
        user_id=user["_id"],
        release_id=None,
        amount=-abs(withdrawal.amount),
        source="Payout Request",
        entry_type="Withdrawal",
        status="pending",
        description=f"Payout request via {payment_method}",
        created_at=created_at,
    )

    admin_email = os.environ.get("ADMIN_NOTIFICATION_EMAIL") or SENDER_EMAIL
    await send_notification_email(
        admin_email,
        f"Payout Request: {user.get('name', user.get('email'))}",
        f"""
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; background: #0a0a0a; padding: 32px; border-radius: 12px;">
            <h2 style="color: #ffffff; margin: 0 0 12px 0; font-size: 20px;">New Payout Request</h2>
            <p style="color: #9ca3af; font-size: 14px; margin: 0 0 20px 0;">A user requested a payout from The Record Base bank dashboard.</p>
            <div style="background: #111111; border: 1px solid #222222; border-radius: 8px; padding: 20px;">
                <p style="color: #6b7280; font-size: 13px; margin: 0 0 6px 0;">User</p>
                <p style="color: #ffffff; font-size: 14px; margin: 0 0 12px 0;">{user.get("name")} ({user.get("email")})</p>
                <p style="color: #6b7280; font-size: 13px; margin: 0 0 6px 0;">Amount</p>
                <p style="color: #ffffff; font-size: 14px; margin: 0 0 12px 0;">${withdrawal.amount:.2f}</p>
                <p style="color: #6b7280; font-size: 13px; margin: 0 0 6px 0;">Method</p>
                <p style="color: #ffffff; font-size: 14px; margin: 0;">{withdrawal.payment_method}</p>
            </div>
        </div>
        """
    )
    return {"message": "Withdrawal requested", "id": withdrawal_doc["id"]}

# Team routes
@api_router.get("/team")
async def get_team(request: Request):
    user = await get_current_user(request)
    if not has_team_access(user) and user["role"] != "label_owner":
        return {"members": [], "invites": []}
    
    team_id = user.get("team_id") or user["_id"]
    raw_members = await db.users.find({"team_id": team_id}, {"password_hash": 0}).to_list(50)
    members = []
    for member in raw_members:
        serialized_member = dict(member)
        if "_id" in serialized_member:
            serialized_member["id"] = str(serialized_member["_id"])
            serialized_member.pop("_id", None)
        members.append(serialized_member)
    
    # Add owner
    if user["role"] == "label_owner":
        owner_data = {
            "id": str(user["_id"]),
            "email": user["email"],
            "name": user["name"],
            "role": "label_owner",
            "is_owner": True
        }
        members = [owner_data] + members
    
    invites = await db.team_invites.find({"team_id": team_id, "status": "pending"}, {"_id": 0}).to_list(20)
    
    return {"members": members, "invites": invites}

@api_router.post("/team/invite")
async def invite_member(invite_data: TeamMemberInvite, request: Request):
    user = await get_current_user(request)
    if not has_team_access(user) and user["role"] not in ["owner", "admin"]:
        raise HTTPException(status_code=403, detail="Team access is not enabled for this account")
    if not can_manage_team_members(user):
        raise HTTPException(status_code=403, detail="Only team owners, managers, or admins can invite")
    
    if invite_data.role not in ["label_manager", "artist", "viewer"]:
        raise HTTPException(status_code=400, detail="Invalid role")
    
    team_id = user.get("team_id") or user["_id"]
    label_name = user.get("label_name") or user.get("artist_name") or "The Record Base"
    invite_id = str(uuid.uuid4())
    invite_link = f"{FRONTEND_URL}/invite/{invite_id}"

    invite_doc = {
        "id": invite_id,
        "team_id": team_id,
        "email": invite_data.email.lower(),
        "name": invite_data.name,
        "role": invite_data.role,
        "status": "pending",
        "invited_by": user["_id"],
        "label_name": label_name,
        "invite_link": invite_link,
        "created_at": datetime.now(timezone.utc).isoformat()
    }
    await db.team_invites.insert_one(invite_doc)
    await log_activity_event(
        action="team_invite_sent",
        message=f'Invited {invite_doc["email"]} to the team as {invite_doc["role"].replace("_", " ")}.',
        actor=user,
        team_id=str(team_id),
        metadata={"invite_id": invite_doc["id"], "role": invite_doc["role"]},
    )
    email_result = await send_invite_email(invite_doc["email"], label_name, invite_link)
    cao_email_result = await send_team_invite_cao_email(invite_doc=invite_doc, invited_by=user)
    await create_user_notification(
        user_email=invite_doc["email"],
        title=f'Invitation to join {label_name}',
        body=f'You were invited as a {invite_doc["role"].replace("_", " ")}.',
        notification_type="team_invite",
        link=f'/invite/{invite_doc["id"]}',
        metadata={"invite_id": invite_doc["id"], "role": invite_doc["role"]},
    )
    return {
        "message": "Invite sent",
        "id": invite_doc["id"],
        "invite_link": invite_link,
        "email_sent": email_result.get("sent", False),
        "cao_email_sent": cao_email_result.get("sent", False),
    }


@api_router.patch("/team/members/{member_id}")
async def update_team_member(member_id: str, request: Request):
    user = await get_current_user(request)
    if not can_manage_team_members(user):
        raise HTTPException(status_code=403, detail="Only team owners, managers, or admins can edit team roles")

    body = await request.json()
    new_role = (body.get("role") or "").strip()
    if new_role not in {"label_manager", "artist", "viewer"}:
        raise HTTPException(status_code=400, detail="Invalid role")

    team_id = user.get("team_id") or user.get("_id")
    try:
        member_object_id = ObjectId(member_id)
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid team member id")

    member = await db.users.find_one({"_id": member_object_id})
    if not member:
        raise HTTPException(status_code=404, detail="Team member not found")
    if member.get("team_id") != team_id:
        raise HTTPException(status_code=403, detail="This team member does not belong to your team")
    if member.get("role") == "label_owner":
        raise HTTPException(status_code=400, detail="Owner role cannot be changed here")
    if str(member.get("_id")) == str(user.get("_id")) and user.get("role") in {"label_manager", "admin"}:
        raise HTTPException(status_code=400, detail="You cannot change your own team role")

    await db.users.update_one(
        {"_id": member["_id"]},
        {"$set": {"role": new_role}}
    )
    await log_activity_event(
        action="team_member_role_updated",
        message=f'Changed {member.get("email", "a team member")} to {new_role.replace("_", " ")}.',
        actor=user,
        team_id=str(team_id),
        metadata={"member_id": member_id, "role": new_role},
    )

    updated_member = await db.users.find_one({"_id": member["_id"]}, {"_id": 0, "password_hash": 0})
    return {"message": "Team member updated", "member": updated_member}


@api_router.patch("/team/invites/{invite_id}")
async def update_team_invite(invite_id: str, request: Request):
    user = await get_current_user(request)
    if not can_manage_team_members(user):
        raise HTTPException(status_code=403, detail="Only team owners, managers, or admins can edit invite roles")

    body = await request.json()
    new_role = (body.get("role") or "").strip()
    if new_role not in {"label_manager", "artist", "viewer"}:
        raise HTTPException(status_code=400, detail="Invalid role")

    team_id = user.get("team_id") or user.get("_id")
    invite = await db.team_invites.find_one({"id": invite_id})
    if not invite:
        raise HTTPException(status_code=404, detail="Invite not found")
    if invite.get("team_id") != team_id:
        raise HTTPException(status_code=403, detail="This invite does not belong to your team")
    if invite.get("status") != "pending":
        raise HTTPException(status_code=400, detail="Only pending invites can be edited")

    await db.team_invites.update_one(
        {"id": invite_id},
        {"$set": {"role": new_role, "updated_at": datetime.now(timezone.utc).isoformat()}}
    )
    await log_activity_event(
        action="team_invite_updated",
        message=f'Updated a pending invite to {new_role.replace("_", " ")}.',
        actor=user,
        team_id=str(team_id),
        metadata={"invite_id": invite_id, "role": new_role},
    )
    updated_invite = await db.team_invites.find_one({"id": invite_id}, {"_id": 0})
    return {"message": "Invite updated", "invite": updated_invite}


@api_router.get("/team/invites/{invite_id}")
async def get_team_invite(invite_id: str):
    invite = await db.team_invites.find_one({"id": invite_id})
    if not invite:
        raise HTTPException(status_code=404, detail="Invite not found")
    if invite.get("status") != "pending":
        raise HTTPException(status_code=400, detail="Invite is no longer available")

    return {
        "id": invite["id"],
        "email": invite.get("email"),
        "name": invite.get("name"),
        "role": invite.get("role"),
        "label_name": invite.get("label_name", "The Record Base"),
        "invite_link": invite.get("invite_link"),
        "created_at": invite.get("created_at"),
        "status": invite.get("status"),
    }


@api_router.post("/team/invites/{invite_id}/accept")
async def accept_team_invite(invite_id: str, request: Request):
    user = await get_current_user(request)
    invite = await db.team_invites.find_one({"id": invite_id})
    if not invite:
        raise HTTPException(status_code=404, detail="Invite not found")
    if invite.get("status") != "pending":
        raise HTTPException(status_code=400, detail="Invite is no longer available")

    invite_email = invite.get("email", "").lower()
    user_email = user.get("email", "").lower()
    if invite_email and invite_email != user_email:
        raise HTTPException(status_code=403, detail="This invite belongs to a different email address")

    existing_team_id = user.get("team_id")
    if existing_team_id and existing_team_id != invite.get("team_id"):
        raise HTTPException(status_code=400, detail="You are already assigned to another label team")

    if user.get("role") in INTERNAL_ROLES:
        raise HTTPException(status_code=400, detail="Internal staff accounts cannot accept label invites")

    accepted_at = datetime.now(timezone.utc).isoformat()
    user_update = {
        "team_id": invite.get("team_id"),
        "role": invite.get("role", user.get("role", "artist")),
        "label_name": invite.get("label_name", user.get("label_name")),
        "onboarding_complete": True,
        "updated_at": accepted_at,
    }

    await db.users.update_one({"_id": ObjectId(user["_id"])}, {"$set": user_update})
    await db.team_invites.update_one(
        {"id": invite_id},
        {"$set": {
            "status": "accepted",
            "accepted_by": user["_id"],
            "accepted_at": accepted_at
        }}
    )
    await log_activity_event(
        action="team_invite_accepted",
        message=f'{user.get("name", user.get("email", "A teammate"))} joined the team.',
        actor=user,
        team_id=invite.get("team_id"),
        metadata={"invite_id": invite_id, "role": invite.get("role")},
    )
    inviter = await db.users.find_one({"_id": ObjectId(invite["invited_by"])}, {"email": 1}) if invite.get("invited_by") and ObjectId.is_valid(str(invite.get("invited_by"))) else None
    if inviter and inviter.get("email"):
        await create_user_notification(
            user_email=inviter.get("email"),
            title=f'{user.get("name") or user.get("email") or "A teammate"} accepted your invite',
            body=f'{invite.get("label_name", "Your team")} has a new {invite.get("role", "member").replace("_", " ")}.',
            notification_type="team_invite_accepted",
            link='/team',
            metadata={"invite_id": invite_id, "team_id": invite.get("team_id")},
        )

    return {
        "message": "Invite accepted",
        "team_id": invite.get("team_id"),
        "role": invite.get("role"),
        "label_name": invite.get("label_name", "The Record Base"),
    }

# Support tickets
@api_router.post("/tickets")
async def create_ticket(ticket_data: TicketCreate, request: Request):
    user = await get_current_user(request)
    require_non_viewer(user, "Viewer accounts cannot contact support")
    created_at = datetime.now(timezone.utc).isoformat()
    status_history = _append_ticket_status_event(
        [],
        event_type="created",
        status="waiting_on_admin",
        actor=user,
        note="Ticket opened",
        created_at=created_at,
    )
    ticket_doc = {
        "id": str(uuid.uuid4()),
        "user_id": user["_id"],
        "user_email": user["email"],
        "user_name": user["name"],
        "subject": ticket_data.subject,
        "message": ticket_data.message,
        "category": ticket_data.category,
        "status": "waiting_on_admin",
        "created_at": created_at,
        "updated_at": created_at,
        "status_history": status_history,
    }
    await db.tickets.insert_one(ticket_doc)
    await db.ticket_messages.insert_one({
        "id": str(uuid.uuid4()),
        "ticket_id": ticket_doc["id"],
        "sender_id": user["_id"],
        "message": ticket_data.message.strip(),
        "created_at": created_at,
        "is_admin_reply": False,
    })
    return {"message": "Ticket created", "id": ticket_doc["id"]}


@api_router.get("/help/articles")
async def get_help_articles():
    articles = await db.help_articles.find({"published": True}, {"_id": 0}).sort("updated_at", -1).to_list(100)
    return [serialize_help_article(article) for article in articles]


@api_router.get("/public/site-announcement")
async def get_public_site_announcement():
    banner = await db.site_settings.find_one({"key": "global_announcement"}, {"_id": 0})
    return serialize_announcement_banner(banner)


@api_router.get("/public/site-staff")
async def get_public_site_staff():
    cards = await load_site_staff_cards(include_inactive=False)
    return cards


def resolve_label_site_owner(user: dict) -> str:
    team_id = get_effective_team_id(user)
    if team_id:
        return str(team_id)
    return str(user.get("_id") or "")


async def load_label_site_for_user(user: dict) -> dict:
    owner_key = resolve_label_site_owner(user)
    query = {"owner_key": owner_key}
    site = await db.label_sites.find_one(query, {"_id": 0})
    if site:
        return serialize_label_site(site)
    label_name = user.get("label_name") or user.get("artist_name") or user.get("name") or "Label Website"
    return serialize_label_site({
        "id": str(uuid.uuid4()),
        "slug": normalize_label_site_slug(None, label_name),
        "label_name": label_name,
        "headline": f"{label_name} on The Record Base",
        "about": "Build your label home page, roster page, and about page from one place.",
        "hero_image_url": None,
        "website_url": None,
        "instagram_url": None,
        "tiktok_url": None,
        "youtube_url": None,
        "contact_email": user.get("email"),
        "active": True,
        "staff": [],
        "artists": [],
        "owner_key": owner_key,
        "created_at": None,
        "updated_at": None,
    })


def resolve_artist_site_owner(user: dict) -> str:
    return str(user.get("_id") or "")


async def load_artist_site_for_user(user: dict) -> dict:
    owner_key = resolve_artist_site_owner(user)
    query = {"owner_key": owner_key}
    site = await db.artist_sites.find_one(query, {"_id": 0})
    if site:
        return serialize_artist_site(site)
    artist_name = user.get("artist_name") or user.get("name") or "Artist Website"
    return serialize_artist_site({
        "id": str(uuid.uuid4()),
        "slug": normalize_artist_site_slug(None, artist_name),
        "artist_name": artist_name,
        "headline": f"Official site for {artist_name}",
        "about": "Use this page to introduce your music, story, and links. Unlock the live site for a one-time $1 payment.",
        "hero_image_url": None,
        "website_url": None,
        "spotify_url": None,
        "apple_music_url": None,
        "instagram_url": None,
        "tiktok_url": None,
        "youtube_url": None,
        "contact_email": user.get("email"),
        "cta_label": "Listen Now",
        "cta_url": None,
        "active": False,
        "payment_status": "unpaid",
        "owner_key": owner_key,
        "owner_user_id": str(user.get("_id") or ""),
        "owner_team_id": None,
        "created_at": None,
        "updated_at": None,
    })


def require_artist_site_plan(user: dict) -> None:
    if not has_artist_site_access(user):
        raise HTTPException(status_code=403, detail="Artist websites are available on the Artist plan")


async def require_artist_site_editor_access(user: dict) -> dict:
    site = await load_artist_site_for_user(user)
    if has_free_artist_site_access(user):
        return site
    if (site.get("payment_status") or "").strip().lower() == "paid":
        return site
    raise HTTPException(status_code=402, detail="Unlock the artist website for $1 to access this page")


@api_router.get("/public/label-sites/{slug}")
async def get_public_label_site(slug: str):
    site = await db.label_sites.find_one({"slug": normalize_label_site_slug(slug)}, {"_id": 0})
    if not site or not site.get("active", True):
        raise HTTPException(status_code=404, detail="Label site not found")
    return serialize_label_site(site)


@api_router.get("/label-site/me")
async def get_my_label_site(request: Request):
    user = await get_current_user(request)
    if not has_team_access(user):
        raise HTTPException(status_code=403, detail="Label site access is required")
    return await load_label_site_for_user(user)


@api_router.put("/label-site/me")
async def save_my_label_site(site: LabelSiteCreate | LabelSiteUpdate, request: Request):
    user = await get_current_user(request)
    if not has_team_access(user):
        raise HTTPException(status_code=403, detail="Label site access is required")

    owner_key = resolve_label_site_owner(user)
    existing = await db.label_sites.find_one({"owner_key": owner_key}, {"_id": 0})
    now = datetime.now(timezone.utc).isoformat()
    payload = {key: value for key, value in site.model_dump().items() if value is not None}
    slug = normalize_label_site_slug(payload.get("slug") or (existing or {}).get("slug"), payload.get("label_name") or (existing or {}).get("label_name") or user.get("label_name") or user.get("artist_name") or user.get("name") or "")
    slug_conflict = await db.label_sites.find_one({"slug": slug, "owner_key": {"$ne": owner_key}}, {"_id": 0})
    if slug_conflict:
        raise HTTPException(status_code=409, detail="That label site slug is already in use")

    merged = {
        **(existing or {}),
        **payload,
        "slug": slug,
        "owner_key": owner_key,
        "owner_user_id": str(user.get("_id") or ""),
        "owner_team_id": str(get_effective_team_id(user)) if get_effective_team_id(user) else None,
        "label_name": (payload.get("label_name") or (existing or {}).get("label_name") or user.get("label_name") or user.get("artist_name") or user.get("name") or "Label").strip(),
        "headline": (payload.get("headline") or (existing or {}).get("headline") or f"{user.get('label_name') or user.get('artist_name') or user.get('name') or 'Label'} on The Record Base").strip(),
        "about": (payload.get("about") or (existing or {}).get("about") or "Use this page to introduce the label, its staff, and its artists.").strip(),
        "hero_image_url": (payload.get("hero_image_url") or (existing or {}).get("hero_image_url") or None),
        "website_url": (payload.get("website_url") or (existing or {}).get("website_url") or None),
        "instagram_url": (payload.get("instagram_url") or (existing or {}).get("instagram_url") or None),
        "tiktok_url": (payload.get("tiktok_url") or (existing or {}).get("tiktok_url") or None),
        "youtube_url": (payload.get("youtube_url") or (existing or {}).get("youtube_url") or None),
        "contact_email": (payload.get("contact_email") or (existing or {}).get("contact_email") or user.get("email")),
        "active": bool(payload.get("active") if "active" in payload else (existing or {}).get("active", True)),
        "staff": payload.get("staff") if "staff" in payload else (existing or {}).get("staff", []),
        "artists": payload.get("artists") if "artists" in payload else (existing or {}).get("artists", []),
        "updated_at": now,
        "created_at": (existing or {}).get("created_at") or now,
    }
    if not existing:
        merged["id"] = str(uuid.uuid4())
    await db.label_sites.update_one({"owner_key": owner_key}, {"$set": merged}, upsert=True)
    return serialize_label_site(merged)


@api_router.post("/label-site/me/upload-image")
async def upload_label_site_image(request: Request, file: UploadFile = File(...)):
    user = await get_current_user(request)
    if not has_team_access(user):
        raise HTTPException(status_code=403, detail="Label site access is required")
    return await upload_image_file(file, upload_dir=LABEL_SITE_UPLOAD_DIR, url_prefix="/uploads/label-sites")


@api_router.post("/public/music-note-badge-check")
async def check_music_note_badge(payload: BadgeEligibilityCheckCreate):
    return evaluate_music_note_badge_eligibility(payload.youtube_url)


@api_router.get("/public/artist-sites/{slug}")
async def get_public_artist_site(slug: str):
    site = await db.artist_sites.find_one({"slug": normalize_artist_site_slug(slug)}, {"_id": 0})
    if not site or not site.get("active", True) or (site.get("payment_status") or "").strip().lower() != "paid":
        raise HTTPException(status_code=404, detail="Artist site not found")
    return serialize_artist_site(site)


@api_router.get("/artist-site/me")
async def get_my_artist_site(request: Request):
    user = await get_current_user(request)
    return await require_artist_site_editor_access(user)


@api_router.put("/artist-site/me")
async def save_my_artist_site(site: ArtistSiteCreate | ArtistSiteUpdate, request: Request):
    user = await get_current_user(request)
    await require_artist_site_editor_access(user)

    owner_key = resolve_artist_site_owner(user)
    existing = await db.artist_sites.find_one({"owner_key": owner_key}, {"_id": 0})
    now = datetime.now(timezone.utc).isoformat()
    payload = {key: value for key, value in site.model_dump().items() if value is not None}
    slug = normalize_artist_site_slug(
        payload.get("slug") or (existing or {}).get("slug"),
        payload.get("artist_name") or (existing or {}).get("artist_name") or user.get("artist_name") or user.get("name") or "",
    )
    slug_conflict = await db.artist_sites.find_one({"slug": slug, "owner_key": {"$ne": owner_key}}, {"_id": 0})
    if slug_conflict:
        raise HTTPException(status_code=409, detail="That artist site slug is already in use")

    merged = {
        **(existing or {}),
        **payload,
        "slug": slug,
        "owner_key": owner_key,
        "owner_user_id": str(user.get("_id") or ""),
        "owner_team_id": str(get_effective_team_id(user)) if get_effective_team_id(user) else None,
        "artist_name": (payload.get("artist_name") or (existing or {}).get("artist_name") or user.get("artist_name") or user.get("name") or "Artist").strip(),
        "headline": (payload.get("headline") or (existing or {}).get("headline") or f"Official site for {user.get('artist_name') or user.get('name') or 'this artist'}").strip(),
        "about": (payload.get("about") or (existing or {}).get("about") or "Introduce your music, links, and story on a simple public site.").strip(),
        "hero_image_url": (payload.get("hero_image_url") or (existing or {}).get("hero_image_url") or None),
        "website_url": (payload.get("website_url") or (existing or {}).get("website_url") or None),
        "spotify_url": (payload.get("spotify_url") or (existing or {}).get("spotify_url") or None),
        "apple_music_url": (payload.get("apple_music_url") or (existing or {}).get("apple_music_url") or None),
        "instagram_url": (payload.get("instagram_url") or (existing or {}).get("instagram_url") or None),
        "tiktok_url": (payload.get("tiktok_url") or (existing or {}).get("tiktok_url") or None),
        "youtube_url": (payload.get("youtube_url") or (existing or {}).get("youtube_url") or None),
        "contact_email": (payload.get("contact_email") or (existing or {}).get("contact_email") or user.get("email")),
        "cta_label": (payload.get("cta_label") or (existing or {}).get("cta_label") or "Listen Now"),
        "cta_url": (payload.get("cta_url") or (existing or {}).get("cta_url") or None),
        "active": bool(payload.get("active") if "active" in payload else (existing or {}).get("active", False)),
        "payment_status": "paid" if has_free_artist_site_access(user) else (existing or {}).get("payment_status") or "unpaid",
        "payment_amount": (existing or {}).get("payment_amount"),
        "payment_currency": (existing or {}).get("payment_currency"),
        "checkout_session_id": (existing or {}).get("checkout_session_id"),
        "paid_at": datetime.now(timezone.utc).isoformat() if has_free_artist_site_access(user) else (existing or {}).get("paid_at"),
        "updated_at": now,
        "created_at": (existing or {}).get("created_at") or now,
    }
    if has_free_artist_site_access(user):
        merged["active"] = True
        merged["payment_amount"] = 0
        merged["payment_currency"] = "usd"
        merged["checkout_session_id"] = None
    if not existing:
        merged["id"] = str(uuid.uuid4())
    await db.artist_sites.update_one({"owner_key": owner_key}, {"$set": merged}, upsert=True)
    return serialize_artist_site(merged)


@api_router.post("/artist-site/me/upload-image")
async def upload_artist_site_image(request: Request, file: UploadFile = File(...)):
    user = await get_current_user(request)
    await require_artist_site_editor_access(user)
    return await upload_image_file(file, upload_dir=ARTIST_SITE_UPLOAD_DIR, url_prefix="/uploads/artist-sites")


@api_router.get("/admin/site-staff")
async def get_admin_site_staff(request: Request):
    user = await get_current_user(request)
    if user.get("role") != "owner":
        raise HTTPException(status_code=403, detail="Owner access required")
    cards = await load_site_staff_cards(include_inactive=True)
    return cards


@api_router.post("/admin/site-staff")
async def create_site_staff_card(payload: SiteStaffCardCreate, request: Request):
    user = await get_current_user(request)
    if user.get("role") != "owner":
        raise HTTPException(status_code=403, detail="Owner access required")

    now = datetime.now(timezone.utc).isoformat()
    slot_key = normalize_site_staff_slot_key(payload.slot_key, payload.name, payload.title)
    card_doc = {
        "id": str(uuid.uuid4()),
        "slot_key": slot_key,
        "name": payload.name.strip(),
        "title": payload.title.strip(),
        "support_role": (payload.support_role or "").strip() or None,
        "message": (payload.message or "").strip() or None,
        "description": (payload.description or "").strip() or None,
        "image_url": resolve_site_staff_image_url(payload.image_url),
        "pages": normalize_site_staff_pages(payload.pages),
        "section": normalize_site_staff_section(payload.section),
        "order_index": int(payload.order_index or 0),
        "vacant": bool(payload.vacant),
        "abbreviation": (payload.abbreviation or "").strip() or None,
        "active": bool(payload.active),
        "created_at": now,
        "updated_at": now,
    }
    await db.site_staff_cards.update_one({"slot_key": slot_key}, {"$set": card_doc}, upsert=True)
    return serialize_site_staff_card(card_doc)


@api_router.patch("/admin/site-staff/{card_id}")
async def update_site_staff_card(card_id: str, payload: SiteStaffCardUpdate, request: Request):
    user = await get_current_user(request)
    if user.get("role") != "owner":
        raise HTTPException(status_code=403, detail="Owner access required")

    defaults = _site_staff_default_map()
    existing = await db.site_staff_cards.find_one({"$or": [{"id": card_id}, {"slot_key": card_id}]})
    default_card = defaults.get(card_id)
    if not existing and not default_card:
        raise HTTPException(status_code=404, detail="Staff card not found")

    base = dict(default_card or {})
    if existing:
        base.update(existing)
    update_dict = {key: value for key, value in payload.model_dump().items() if value is not None}
    if "slot_key" in update_dict:
        update_dict["slot_key"] = normalize_site_staff_slot_key(update_dict["slot_key"], update_dict.get("name") or base.get("name") or "", update_dict.get("title") or base.get("title") or "")
    if "name" in update_dict:
        update_dict["name"] = update_dict["name"].strip()
    if "title" in update_dict:
        update_dict["title"] = update_dict["title"].strip()
    if "support_role" in update_dict:
        update_dict["support_role"] = (update_dict["support_role"] or "").strip() or None
    if "message" in update_dict:
        update_dict["message"] = (update_dict["message"] or "").strip() or None
    if "description" in update_dict:
        update_dict["description"] = (update_dict["description"] or "").strip() or None
    if "image_url" in update_dict:
        update_dict["image_url"] = resolve_site_staff_image_url(update_dict["image_url"])
    if "pages" in update_dict:
        update_dict["pages"] = normalize_site_staff_pages(update_dict["pages"])
    if "section" in update_dict:
        update_dict["section"] = normalize_site_staff_section(update_dict["section"])
    if "order_index" in update_dict:
        update_dict["order_index"] = int(update_dict["order_index"] or 0)
    if "abbreviation" in update_dict:
        update_dict["abbreviation"] = (update_dict["abbreviation"] or "").strip() or None
    if "active" in update_dict:
        update_dict["active"] = bool(update_dict["active"])
    if "vacant" in update_dict:
        update_dict["vacant"] = bool(update_dict["vacant"])

    merged = {**base, **update_dict}
    merged["slot_key"] = merged.get("slot_key") or card_id
    merged["id"] = merged.get("id") or str(uuid.uuid4())
    merged["updated_at"] = datetime.now(timezone.utc).isoformat()
    merged.setdefault("created_at", merged["updated_at"])
    await db.site_staff_cards.update_one({"slot_key": merged["slot_key"]}, {"$set": merged}, upsert=True)
    return serialize_site_staff_card(merged)


@api_router.delete("/admin/site-staff/{card_id}")
async def delete_site_staff_card(card_id: str, request: Request):
    user = await get_current_user(request)
    if user.get("role") != "owner":
        raise HTTPException(status_code=403, detail="Owner access required")

    defaults = _site_staff_default_map()
    result = await db.site_staff_cards.delete_one({"$or": [{"id": card_id}, {"slot_key": card_id}]})
    if result.deleted_count == 0 and card_id in defaults:
        now = datetime.now(timezone.utc).isoformat()
        await db.site_staff_cards.update_one(
            {"slot_key": card_id},
            {"$set": {
                "id": str(uuid.uuid4()),
                "slot_key": card_id,
                "active": False,
                "updated_at": now,
                "created_at": now,
            }},
            upsert=True,
        )
        return {"message": "Default staff card hidden"}
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Staff card not found")
    return {"message": "Staff card deleted"}


@api_router.post("/admin/site-staff/upload-image")
async def upload_site_staff_image(request: Request, file: UploadFile = File(...)):
    user = await get_current_user(request)
    if user.get("role") != "owner":
        raise HTTPException(status_code=403, detail="Owner access required")

    extension = validate_upload_file(file, allowed_extensions={"jpg", "jpeg", "png", "webp"}, max_bytes=8 * 1024 * 1024, label="Image")
    image_dir = SITE_STAFF_UPLOAD_DIR
    image_dir.mkdir(parents=True, exist_ok=True)
    file_id = uuid.uuid4().hex
    filename = f"{file_id}.{extension}"
    path = image_dir / filename
    try:
        contents = await file.read()
        path.write_bytes(contents)
    finally:
        await file.close()

    return {
        "message": "Image uploaded",
        "image_url": f"/uploads/site-staff/{filename}",
        "filename": filename,
    }


@api_router.get("/public/affiliates/{slug}")
async def get_public_affiliate_page(slug: str):
    page = await db.affiliate_pages.find_one({"slug": normalize_affiliate_slug(slug)}, {"_id": 0})
    if not page or not page.get("active", True):
        raise HTTPException(status_code=404, detail="Referral page not found")
    now = datetime.now(timezone.utc).isoformat()
    await db.affiliate_pages.update_one(
        {"id": page.get("id")},
        {"$inc": {"view_count": 1}, "$set": {"last_viewed_at": now, "updated_at": now}},
    )
    page["view_count"] = int(page.get("view_count") or 0) + 1
    page["updated_at"] = now
    return serialize_affiliate_page(page)


@api_router.post("/public/affiliates/{slug}/click")
async def track_affiliate_click(slug: str):
    page = await db.affiliate_pages.find_one({"slug": normalize_affiliate_slug(slug)}, {"_id": 0})
    if not page or not page.get("active", True):
        raise HTTPException(status_code=404, detail="Referral page not found")
    now = datetime.now(timezone.utc).isoformat()
    await db.affiliate_pages.update_one(
        {"id": page.get("id")},
        {"$inc": {"click_count": 1}, "$set": {"last_clicked_at": now, "updated_at": now}},
    )
    return {"message": "Click tracked"}


@api_router.get("/admin/affiliates")
async def get_admin_affiliate_pages(request: Request):
    user = await get_current_user(request)
    require_admin_panel_access(user, "affiliates")
    return await load_affiliate_pages(include_inactive=True)


@api_router.post("/admin/affiliates")
async def create_admin_affiliate_page(payload: AffiliatePageCreate, request: Request):
    user = await get_current_user(request)
    require_admin_panel_access(user, "affiliates")

    now = datetime.now(timezone.utc).isoformat()
    slug = normalize_affiliate_slug(payload.slug, payload.name)
    existing = await db.affiliate_pages.find_one({"slug": slug}, {"_id": 0})
    if existing:
        raise HTTPException(status_code=409, detail="That referral slug is already in use")
    page_doc = {
        "id": str(uuid.uuid4()),
        "slug": slug,
        "name": payload.name.strip(),
        "title": (payload.title or "").strip() or None,
        "headline": payload.headline.strip(),
        "description": (payload.description or "").strip() or None,
        "discount_percent": normalize_affiliate_discount_percent(payload.discount_percent),
        "recommended_plan": normalize_affiliate_plan(payload.recommended_plan),
        "promo_code": normalize_affiliate_code(payload.promo_code, slug),
        "button_label": (payload.button_label or "Claim Offer").strip() or "Claim Offer",
        "image_url": resolve_affiliate_image_url(payload.image_url),
        "active": bool(payload.active),
        "order_index": int(payload.order_index or 0),
        "view_count": 0,
        "click_count": 0,
        "conversion_count": 0,
        "created_at": now,
        "updated_at": now,
        "created_by_user_id": str(user.get("_id") or ""),
        "created_by_name": user.get("name"),
        "stripe_coupon_id": None,
        "stripe_promotion_code_id": None,
        "stripe_coupon_percent_off": None,
        "stripe_sync_status": "pending",
        "stripe_sync_error": None,
        "stripe_synced_at": None,
    }

    if STRIPE_API_KEY:
        try:
            page_doc.update(await sync_affiliate_stripe_codes(page_doc))
        except HTTPException:
            raise
        except Exception as exc:
            page_doc["stripe_sync_status"] = "error"
            page_doc["stripe_sync_error"] = str(exc)[:220]

    page_doc["promo_code"] = resolve_affiliate_promo_code(page_doc)

    await db.affiliate_pages.update_one({"slug": slug}, {"$set": page_doc}, upsert=True)
    return serialize_affiliate_page(page_doc)


@api_router.patch("/admin/affiliates/{page_id}")
async def update_admin_affiliate_page(page_id: str, payload: AffiliatePageUpdate, request: Request):
    user = await get_current_user(request)
    require_admin_panel_access(user, "affiliates")

    existing = await db.affiliate_pages.find_one({"$or": [{"id": page_id}, {"slug": page_id}]}, {"_id": 0})
    if not existing:
        raise HTTPException(status_code=404, detail="Referral page not found")

    update_dict = {key: value for key, value in payload.model_dump().items() if value is not None}
    if "slug" in update_dict:
        update_dict["slug"] = normalize_affiliate_slug(update_dict["slug"], update_dict.get("name") or existing.get("name") or "")
        slug_conflict = await db.affiliate_pages.find_one({"slug": update_dict["slug"], "id": {"$ne": existing["id"]}}, {"_id": 0})
        if slug_conflict:
            raise HTTPException(status_code=409, detail="That referral slug is already in use")
    if "name" in update_dict:
        update_dict["name"] = update_dict["name"].strip()
    if "title" in update_dict:
        update_dict["title"] = (update_dict["title"] or "").strip() or None
    if "headline" in update_dict:
        update_dict["headline"] = update_dict["headline"].strip()
    if "description" in update_dict:
        update_dict["description"] = (update_dict["description"] or "").strip() or None
    if "discount_percent" in update_dict:
        update_dict["discount_percent"] = normalize_affiliate_discount_percent(update_dict["discount_percent"])
    if "recommended_plan" in update_dict:
        update_dict["recommended_plan"] = normalize_affiliate_plan(update_dict["recommended_plan"])
    if "promo_code" in update_dict:
        slug_for_code = update_dict.get("slug") or existing.get("slug") or existing.get("name") or ""
        update_dict["promo_code"] = normalize_affiliate_code(update_dict["promo_code"], slug_for_code)
    if "button_label" in update_dict:
        update_dict["button_label"] = (update_dict["button_label"] or "").strip() or "Claim Offer"
    if "image_url" in update_dict:
        update_dict["image_url"] = resolve_affiliate_image_url(update_dict["image_url"])
    if "active" in update_dict:
        update_dict["active"] = bool(update_dict["active"])
    if "order_index" in update_dict:
        update_dict["order_index"] = int(update_dict["order_index"] or 0)

    merged = {**existing, **update_dict}
    merged["promo_code"] = resolve_affiliate_promo_code(merged)
    if STRIPE_API_KEY:
        try:
            merged.update(await sync_affiliate_stripe_codes(merged))
        except Exception as exc:
            merged["stripe_sync_status"] = "error"
            merged["stripe_sync_error"] = str(exc)[:220]

    merged["updated_at"] = datetime.now(timezone.utc).isoformat()
    await db.affiliate_pages.update_one({"id": existing["id"]}, {"$set": merged}, upsert=True)
    return serialize_affiliate_page(merged)


@api_router.delete("/admin/affiliates/{page_id}")
async def delete_admin_affiliate_page(page_id: str, request: Request):
    user = await get_current_user(request)
    require_admin_panel_access(user, "affiliates")

    page = await db.affiliate_pages.find_one({"$or": [{"id": page_id}, {"slug": page_id}]}, {"_id": 0})
    if not page:
        raise HTTPException(status_code=404, detail="Referral page not found")

    if page.get("stripe_promotion_code_id"):
        try:
            await asyncio.to_thread(stripe.PromotionCode.modify, page["stripe_promotion_code_id"], active=False)
        except Exception as exc:
            logger.warning("Failed to deactivate affiliate promotion code %s: %s", page["stripe_promotion_code_id"], exc)

    await db.affiliate_pages.delete_one({"id": page["id"]})
    return {"message": "Referral page deleted"}


@api_router.post("/admin/affiliates/upload-image")
async def upload_admin_affiliate_image(request: Request, file: UploadFile = File(...)):
    user = await get_current_user(request)
    require_admin_panel_access(user, "affiliates")

    extension = validate_upload_file(file, allowed_extensions={"jpg", "jpeg", "png", "webp"}, max_bytes=8 * 1024 * 1024, label="Image")
    image_dir = AFFILIATE_UPLOAD_DIR
    image_dir.mkdir(parents=True, exist_ok=True)
    file_id = uuid.uuid4().hex
    filename = f"{file_id}.{extension}"
    path = image_dir / filename
    try:
        contents = await file.read()
        path.write_bytes(contents)
    finally:
        await file.close()

    return {
        "message": "Image uploaded",
        "image_url": f"/uploads/affiliates/{filename}",
        "filename": filename,
    }


@api_router.post("/admin/affiliates/{page_id}/sync-stripe")
async def sync_admin_affiliate_stripe(page_id: str, request: Request):
    user = await get_current_user(request)
    require_admin_panel_access(user, "affiliates")

    page = await db.affiliate_pages.find_one({"$or": [{"id": page_id}, {"slug": page_id}]}, {"_id": 0})
    if not page:
        raise HTTPException(status_code=404, detail="Referral page not found")

    synced = await sync_affiliate_stripe_codes(page)
    merged = {**page, **synced, "updated_at": datetime.now(timezone.utc).isoformat()}
    await db.affiliate_pages.update_one({"id": page["id"]}, {"$set": merged}, upsert=True)
    return serialize_affiliate_page(merged)


@api_router.get("/public/news")
async def get_public_news_posts():
    posts = await db.news_posts.find({"published": True}, {"_id": 0}).sort([("featured", -1), ("published_at", -1), ("updated_at", -1)]).to_list(100)
    return [serialize_news_post(post) for post in posts]


@api_router.get("/public/news/{slug}")
async def get_public_news_post(slug: str):
    post = await db.news_posts.find_one({"slug": slug, "published": True}, {"_id": 0})
    if not post:
        raise HTTPException(status_code=404, detail="News post not found")
    return serialize_news_post(post)


@api_router.post("/public/takedown-request")
async def create_public_takedown_request(payload: PublicTakedownRequestCreate):
    request_doc = {
        "id": str(uuid.uuid4()),
        "name": payload.name.strip(),
        "email": payload.email.lower(),
        "infringing_link": payload.infringing_link.strip(),
        "reason": payload.reason.strip(),
        "status": "open",
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    await db.public_takedown_requests.insert_one(request_doc)
    await send_public_takedown_email(
        name=request_doc["name"],
        email=request_doc["email"],
        infringing_link=request_doc["infringing_link"],
        reason=request_doc["reason"],
    )
    return {"message": "Takedown request submitted", "id": request_doc["id"]}

@api_router.get("/tickets")
async def get_tickets(request: Request):
    user = await get_current_user(request)
    require_non_viewer(user, "Viewer accounts cannot access support")
    if user["role"] in INTERNAL_ROLES:
        tickets = await db.tickets.find({}, {"_id": 0}).sort("updated_at", -1).to_list(100)
    else:
        tickets = await db.tickets.find({"user_id": user["_id"]}, {"_id": 0}).sort("updated_at", -1).to_list(50)
    serialized = []
    for ticket in tickets:
        messages = await get_ticket_thread(ticket)
        serialized.append(serialize_ticket(ticket, messages))
    return serialized


@api_router.get("/tickets/{ticket_id}")
async def get_ticket(ticket_id: str, request: Request):
    user = await get_current_user(request)
    require_non_viewer(user, "Viewer accounts cannot access support")
    ticket = await db.tickets.find_one({"id": ticket_id}, {"_id": 0})
    if not ticket:
        raise HTTPException(status_code=404, detail="Ticket not found")

    if user["role"] not in INTERNAL_ROLES and ticket.get("user_id") != user["_id"]:
        raise HTTPException(status_code=403, detail="Access denied")

    messages = await get_ticket_thread(ticket)
    return serialize_ticket(ticket, messages)


@api_router.post("/tickets/{ticket_id}/reply")
async def reply_to_ticket(ticket_id: str, payload: TicketReplyCreate, request: Request):
    user = await get_current_user(request)
    require_non_viewer(user, "Viewer accounts cannot contact support")
    ticket = await db.tickets.find_one({"id": ticket_id})
    if not ticket:
        raise HTTPException(status_code=404, detail="Ticket not found")

    is_admin_reply = user["role"] in INTERNAL_ROLES
    if not is_admin_reply and ticket.get("user_id") != user["_id"]:
        raise HTTPException(status_code=403, detail="Access denied")

    message = payload.message.strip()
    if not message:
        raise HTTPException(status_code=400, detail="Reply message is required")

    created_at = datetime.now(timezone.utc).isoformat()
    next_status = "waiting_on_user" if is_admin_reply else "waiting_on_admin"
    message_doc = {
        "id": str(uuid.uuid4()),
        "ticket_id": ticket_id,
        "sender_id": user["_id"],
        "message": message,
        "created_at": created_at,
        "is_admin_reply": is_admin_reply,
    }
    await db.ticket_messages.insert_one(message_doc)
    updated_ticket = await db.tickets.find_one({"id": ticket_id})
    status_history = list(updated_ticket.get("status_history") or []) if updated_ticket else []
    status_history = _append_ticket_status_event(
        status_history,
        event_type="reply",
        status=next_status,
        actor=user,
        note=message,
        created_at=created_at,
    )
    if updated_ticket:
        await db.tickets.update_one(
            {"id": ticket_id},
            {"$set": {"status_history": status_history}},
        )
    await db.tickets.update_one(
        {"id": ticket_id},
        {"$set": {
            "status": next_status,
            "updated_at": created_at,
            "handled_by": user["_id"] if is_admin_reply else ticket.get("handled_by"),
            "last_message_at": created_at,
        }}
    )

    recipient_email = None
    if is_admin_reply:
        recipient_email = ticket.get("user_email")
    else:
        admin_email = os.environ.get("ADMIN_NOTIFICATION_EMAIL")
        recipient_email = admin_email or None

    if recipient_email:
        await send_ticket_reply_email(ticket, recipient_email, is_admin_recipient=not is_admin_reply)
        if is_admin_reply:
            await create_user_notification(
                user_id=ticket.get("user_id"),
                user_email=ticket.get("user_email"),
                title=f'New support reply on ticket #{ticket.get("id")}',
                body=ticket.get("subject") or "There is a new reply waiting in support.",
                notification_type="support_reply",
                link=f'/support/tickets/{ticket_id}',
                metadata={"ticket_id": ticket_id},
            )

    updated_ticket = await db.tickets.find_one({"id": ticket_id}, {"_id": 0})
    messages = await get_ticket_thread(updated_ticket)
    return serialize_ticket(updated_ticket, messages)


@api_router.get("/admin/help-articles")
async def admin_get_help_articles(request: Request):
    user = await get_current_user(request)
    if user.get("role") not in {"owner", "admin", "support_agent"}:
        raise HTTPException(status_code=403, detail="Access denied")
    articles = await db.help_articles.find({}, {"_id": 0}).sort("updated_at", -1).to_list(200)
    return [serialize_help_article(article) for article in articles]


@api_router.post("/admin/help-articles")
async def admin_create_help_article(payload: HelpArticleCreate, request: Request):
    user = await get_current_user(request)
    if user.get("role") not in {"owner", "admin", "support_agent"}:
        raise HTTPException(status_code=403, detail="Access denied")

    now = datetime.now(timezone.utc).isoformat()
    title = payload.title.strip()
    summary = payload.summary.strip()
    body = payload.body.strip()
    if not title or not summary or not body:
        raise HTTPException(status_code=400, detail="Title, summary, and body are required")

    article_doc = {
        "id": str(uuid.uuid4()),
        "title": title,
        "slug": slugify_text(payload.slug or title),
        "category": (payload.category or "general").strip().lower().replace(" ", "_"),
        "summary": summary,
        "body": body,
        "audience": (payload.audience or "all").strip().lower(),
        "published": bool(payload.published),
        "created_by": user.get("email"),
        "created_at": now,
        "updated_at": now,
    }
    await db.help_articles.insert_one(article_doc)
    return serialize_help_article(article_doc)


@api_router.patch("/admin/help-articles/{article_id}")
async def admin_update_help_article(article_id: str, payload: HelpArticleUpdate, request: Request):
    user = await get_current_user(request)
    if user.get("role") not in {"owner", "admin", "support_agent"}:
        raise HTTPException(status_code=403, detail="Access denied")

    article = await db.help_articles.find_one({"id": article_id}, {"_id": 0})
    if not article:
        raise HTTPException(status_code=404, detail="Article not found")

    update_dict = {key: value for key, value in payload.model_dump().items() if value is not None}
    if "title" in update_dict:
        update_dict["title"] = update_dict["title"].strip()
    if "summary" in update_dict:
        update_dict["summary"] = update_dict["summary"].strip()
    if "body" in update_dict:
        update_dict["body"] = update_dict["body"].strip()
    if "slug" in update_dict:
        update_dict["slug"] = slugify_text(update_dict["slug"] or article.get("title"))
    if "category" in update_dict:
        update_dict["category"] = (update_dict["category"] or "general").strip().lower().replace(" ", "_")
    if "audience" in update_dict:
        update_dict["audience"] = (update_dict["audience"] or "all").strip().lower()
    update_dict["updated_at"] = datetime.now(timezone.utc).isoformat()
    await db.help_articles.update_one({"id": article_id}, {"$set": update_dict})
    updated = await db.help_articles.find_one({"id": article_id}, {"_id": 0})
    return serialize_help_article(updated)


@api_router.get("/admin/news")
async def admin_get_news_posts(request: Request):
    user = await get_current_user(request)
    if user.get("role") not in {"owner", "admin"}:
        raise HTTPException(status_code=403, detail="Access denied")
    posts = await db.news_posts.find({}, {"_id": 0}).sort("updated_at", -1).to_list(200)
    return [serialize_news_post(post) for post in posts]


@api_router.post("/admin/news")
async def admin_create_news_post(payload: NewsPostCreate, request: Request):
    user = await get_current_user(request)
    if user.get("role") not in {"owner", "admin"}:
        raise HTTPException(status_code=403, detail="Access denied")

    now = datetime.now(timezone.utc).isoformat()
    title = payload.title.strip()
    summary = payload.summary.strip()
    body = payload.body.strip()
    if not title or not summary or not body:
        raise HTTPException(status_code=400, detail="Title, summary, and body are required")

    slug = await ensure_unique_news_slug(payload.slug or title)
    published = bool(payload.published)
    post_doc = {
        "id": str(uuid.uuid4()),
        "title": title,
        "slug": slug,
        "category": (payload.category or "general").strip().lower().replace(" ", "_"),
        "summary": summary,
        "body": body,
        "cover_image_url": (payload.cover_image_url or "").strip() or None,
        "featured": bool(payload.featured),
        "published": published,
        "published_at": now if published else None,
        "created_by": user.get("email"),
        "created_at": now,
        "updated_at": now,
    }
    await db.news_posts.insert_one(post_doc)
    return serialize_news_post(post_doc)


@api_router.patch("/admin/news/{post_id}")
async def admin_update_news_post(post_id: str, payload: NewsPostUpdate, request: Request):
    user = await get_current_user(request)
    if user.get("role") not in {"owner", "admin"}:
        raise HTTPException(status_code=403, detail="Access denied")

    post = await db.news_posts.find_one({"id": post_id}, {"_id": 0})
    if not post:
        raise HTTPException(status_code=404, detail="News post not found")

    update_dict = {key: value for key, value in payload.model_dump().items() if value is not None}
    if "title" in update_dict:
        update_dict["title"] = update_dict["title"].strip()
    if "summary" in update_dict:
        update_dict["summary"] = update_dict["summary"].strip()
    if "body" in update_dict:
        update_dict["body"] = update_dict["body"].strip()
    if "slug" in update_dict:
        update_dict["slug"] = await ensure_unique_news_slug(update_dict["slug"] or post.get("title"), post_id=post_id)
    if "category" in update_dict:
        update_dict["category"] = (update_dict["category"] or "general").strip().lower().replace(" ", "_")
    if "cover_image_url" in update_dict:
        update_dict["cover_image_url"] = (update_dict["cover_image_url"] or "").strip() or None

    if "published" in update_dict:
        update_dict["published"] = bool(update_dict["published"])
        if update_dict["published"] and not post.get("published_at"):
            update_dict["published_at"] = datetime.now(timezone.utc).isoformat()

    update_dict["updated_at"] = datetime.now(timezone.utc).isoformat()
    await db.news_posts.update_one({"id": post_id}, {"$set": update_dict})
    updated = await db.news_posts.find_one({"id": post_id}, {"_id": 0})
    return serialize_news_post(updated)


@api_router.delete("/admin/news/{post_id}")
async def admin_delete_news_post(post_id: str, request: Request):
    user = await get_current_user(request)
    if user.get("role") not in {"owner", "admin"}:
        raise HTTPException(status_code=403, detail="Access denied")

    result = await db.news_posts.delete_one({"id": post_id})
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="News post not found")
    return {"message": "News post deleted"}


@api_router.get("/admin/site-announcement")
async def admin_get_site_announcement(request: Request):
    user = await get_current_user(request)
    if user.get("role") not in {"owner", "admin"}:
        raise HTTPException(status_code=403, detail="Access denied")
    banner = await db.site_settings.find_one({"key": "global_announcement"}, {"_id": 0})
    return serialize_announcement_banner(banner)


@api_router.patch("/admin/site-announcement")
async def admin_update_site_announcement(payload: AnnouncementBannerUpdate, request: Request):
    user = await get_current_user(request)
    if user.get("role") not in {"owner", "admin"}:
        raise HTTPException(status_code=403, detail="Access denied")

    existing = await db.site_settings.find_one({"key": "global_announcement"}, {"_id": 0})
    now = datetime.now(timezone.utc).isoformat()
    update_dict = {key: value for key, value in payload.model_dump().items() if value is not None}

    if "title" in update_dict:
        update_dict["title"] = update_dict["title"].strip()
    if "message" in update_dict:
        update_dict["message"] = update_dict["message"].strip()
    if "cta_label" in update_dict:
        update_dict["cta_label"] = (update_dict["cta_label"] or "").strip() or None
    if "cta_url" in update_dict:
        update_dict["cta_url"] = (update_dict["cta_url"] or "").strip() or None
    if "tone" in update_dict:
        tone = (update_dict["tone"] or "info").strip().lower()
        update_dict["tone"] = tone if tone in {"info", "success", "warning", "critical"} else "info"
    if "dismissible" in update_dict:
        update_dict["dismissible"] = bool(update_dict["dismissible"])

    if existing:
        update_dict["updated_at"] = now
        update_dict["updated_by"] = user.get("email")
        await db.site_settings.update_one({"key": "global_announcement"}, {"$set": update_dict})
        banner = await db.site_settings.find_one({"key": "global_announcement"}, {"_id": 0})
        return serialize_announcement_banner(banner)

    banner_doc = {
        "key": "global_announcement",
        "enabled": False,
        "title": "",
        "message": "",
        "cta_label": None,
        "cta_url": None,
        "tone": "info",
        "dismissible": True,
        "created_at": now,
        "updated_at": now,
        "updated_by": user.get("email"),
    }
    banner_doc.update(update_dict)
    await db.site_settings.insert_one(banner_doc)
    return serialize_announcement_banner(banner_doc)


@api_router.get("/public/legal-pages/{slug}")
async def get_public_legal_page(slug: str):
    normalized_slug = slug.strip().lower()
    if normalized_slug not in LEGAL_PAGE_DEFAULTS:
        raise HTTPException(status_code=404, detail="Legal page not found")
    page = await db.site_settings.find_one({"key": legal_page_storage_key(normalized_slug)}, {"_id": 0})
    return serialize_legal_page(page, normalized_slug)


@api_router.get("/admin/legal-pages")
async def get_admin_legal_pages(request: Request):
    user = await get_current_user(request)
    if user.get("role") not in {"owner", "admin"}:
        raise HTTPException(status_code=403, detail="Access denied")

    pages = []
    for slug in LEGAL_PAGE_ORDER:
        page = await db.site_settings.find_one({"key": legal_page_storage_key(slug)}, {"_id": 0})
        pages.append(serialize_legal_page(page, slug))
    return pages


@api_router.patch("/admin/legal-pages/{slug}")
async def update_admin_legal_page(slug: str, payload: LegalPageUpdate, request: Request):
    user = await get_current_user(request)
    if user.get("role") not in {"owner", "admin"}:
        raise HTTPException(status_code=403, detail="Access denied")

    normalized_slug = slug.strip().lower()
    if normalized_slug not in LEGAL_PAGE_DEFAULTS:
        raise HTTPException(status_code=404, detail="Legal page not found")

    key = legal_page_storage_key(normalized_slug)
    existing = await db.site_settings.find_one({"key": key}, {"_id": 0})
    now = datetime.now(timezone.utc).isoformat()
    update_dict = {key: value for key, value in payload.model_dump().items() if value is not None}

    if "eyebrow" in update_dict:
        update_dict["eyebrow"] = update_dict["eyebrow"].strip()
    if "title" in update_dict:
        update_dict["title"] = update_dict["title"].strip()
    if "subtitle" in update_dict:
        update_dict["subtitle"] = (update_dict["subtitle"] or "").strip() or None
    if "last_updated" in update_dict:
        update_dict["last_updated"] = (update_dict["last_updated"] or "").strip() or None
    if "intro" in update_dict:
        update_dict["intro"] = (update_dict["intro"] or "").strip() or None
    if "badge_text" in update_dict:
        update_dict["badge_text"] = (update_dict["badge_text"] or "").strip() or None
    if "callout_title" in update_dict:
        update_dict["callout_title"] = (update_dict["callout_title"] or "").strip() or None
    if "callout_body" in update_dict:
        update_dict["callout_body"] = (update_dict["callout_body"] or "").strip() or None
    if "callout_tone" in update_dict:
        tone = (update_dict["callout_tone"] or "info").strip().lower()
        update_dict["callout_tone"] = tone if tone in {"info", "success", "warning", "critical"} else "info"
    if "sections" in update_dict:
        update_dict["sections"] = _normalize_legal_sections(update_dict["sections"])

    merged = {**get_default_legal_page(normalized_slug), **(existing or {}), **update_dict}
    merged["key"] = key
    merged["slug"] = normalized_slug
    merged["updated_at"] = now
    merged["updated_by"] = user.get("email")
    merged = serialize_legal_page(merged, normalized_slug)
    if existing:
        merged["created_at"] = existing.get("created_at") or now
        await db.site_settings.update_one({"key": key}, {"$set": merged}, upsert=True)
    else:
        merged["created_at"] = now
        await db.site_settings.insert_one(merged)
    return merged

# Tools routes
class YoutubeOacRequest(BaseModel):
    channel_id: str
    topic_link: Optional[str] = None
    release_id: str

class SpotifyVerificationRequest(BaseModel):
    spotify_uri: str
    release_id: str


class YoutubeWhitelistCreateRequest(BaseModel):
    channel_url: str
    label_name: Optional[str] = None
    label_email: Optional[EmailStr] = None
    release_id: Optional[str] = None
    notes: Optional[str] = None
    processing_target: Optional[str] = None


class YoutubeDisputeCreateRequest(BaseModel):
    video_url: str
    claim_id: str
    release_id: str
    evidence_notes: Optional[str] = None
    label_name: Optional[str] = None
    label_email: Optional[EmailStr] = None


class YoutubeResolutionUpdateRequest(BaseModel):
    status: str
    notes: Optional[str] = None

@api_router.post("/tools/youtube-oac-request")
async def youtube_oac_request(data: YoutubeOacRequest, request: Request):
    user = await get_current_user(request)
    require_non_viewer(user, "Viewer accounts cannot use tools")
    release = await db.releases.find_one({"id": data.release_id}, {"_id": 0})
    oac_doc = {
        "id": str(uuid.uuid4()),
        "type": "youtube_oac",
        "user_id": user["_id"],
        "user_email": user["email"],
        "release_id": data.release_id,
        "channel_id": data.channel_id,
        "topic_link": data.topic_link,
        "status": "pending",
        "created_at": datetime.now(timezone.utc).isoformat()
    }
    await db.special_access_requests.insert_one(oac_doc)
    await send_admin_alert_email(
        subject=f"New YouTube OAC Request: {(release or {}).get('title', 'Untitled Release')}",
        html=f"""
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; background: #0a0a0a; padding: 32px; border-radius: 12px;">
            <h2 style="color: #ffffff; margin: 0 0 16px 0; font-size: 20px;">New YouTube OAC Request</h2>
            <p style="color: #9ca3af; font-size: 14px; margin: 0;">{user['email']} requested OAC support for <strong>{(release or {}).get('title', 'a release')}</strong>.</p>
        </div>
        """
    )
    await send_notification_email(
        user["email"],
        "YouTube OAC Request Received",
        """
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; background: #0a0a0a; padding: 32px; border-radius: 12px;">
            <p style="color: #ffffff; font-size: 14px; margin: 0;">We received your YouTube OAC request and sent it to the admin queue.</p>
        </div>
        """
    )
    return {"message": "YouTube OAC request submitted", "id": oac_doc["id"]}

@api_router.post("/tools/spotify-verification-request")
async def spotify_verification_request(data: SpotifyVerificationRequest, request: Request):
    user = await get_current_user(request)
    require_non_viewer(user, "Viewer accounts cannot use tools")
    release = await db.releases.find_one({"id": data.release_id}, {"_id": 0})
    spotify_doc = {
        "id": str(uuid.uuid4()),
        "type": "spotify_verification",
        "user_id": user["_id"],
        "user_email": user["email"],
        "release_id": data.release_id,
        "spotify_uri": data.spotify_uri,
        "status": "pending",
        "created_at": datetime.now(timezone.utc).isoformat()
    }
    await db.special_access_requests.insert_one(spotify_doc)
    await send_admin_alert_email(
        subject=f"New Spotify Verification Request: {(release or {}).get('title', 'Untitled Release')}",
        html=f"""
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; background: #0a0a0a; padding: 32px; border-radius: 12px;">
            <h2 style="color: #ffffff; margin: 0 0 16px 0; font-size: 20px;">New Spotify Verification Request</h2>
            <p style="color: #9ca3af; font-size: 14px; margin: 0;">{user['email']} requested Spotify verification support for <strong>{(release or {}).get('title', 'a release')}</strong>.</p>
        </div>
        """
    )
    await send_notification_email(
        user["email"],
        "Spotify Verification Request Received",
        """
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; background: #0a0a0a; padding: 32px; border-radius: 12px;">
            <p style="color: #ffffff; font-size: 14px; margin: 0;">We received your Spotify verification request and sent it to the admin queue.</p>
        </div>
        """
    )
    return {"message": "Spotify verification request submitted", "id": spotify_doc["id"]}


@api_router.post("/tools/fixer-request")
async def create_fixer_request(data: FixerRequestCreate, request: Request):
    user = await get_current_user(request)
    require_non_viewer(user, "Viewer accounts cannot use tools")
    release = await db.releases.find_one({"id": data.release_id}, {"_id": 0})
    if not release:
        raise HTTPException(status_code=404, detail="Release not found")
    if not can_access_release(user, release):
        raise HTTPException(status_code=403, detail="Access denied")

    details = data.details.strip()
    if not details:
        raise HTTPException(status_code=400, detail="Request details are required")

    fixer_doc = {
        "id": str(uuid.uuid4()),
        "type": "fixer_request",
        "user_id": user["_id"],
        "user_email": user["email"],
        "release_id": data.release_id,
        "release_title": release.get("title"),
        "platform": data.platform.strip().lower(),
        "issue_type": data.issue_type.strip().lower(),
        "details": details,
        "status": "pending",
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    await db.special_access_requests.insert_one(fixer_doc)
    await send_admin_alert_email(
        subject=f"New Fixer Request: {release.get('title', 'Untitled Release')}",
        html=f"""
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; background: #0a0a0a; padding: 32px; border-radius: 12px;">
            <h2 style="color: #ffffff; margin: 0 0 16px 0; font-size: 20px;">New Fixer Request</h2>
            <div style="background: #111111; border: 1px solid #222222; border-radius: 8px; padding: 20px;">
                <p style="color: #6b7280; font-size: 13px; margin: 0 0 6px 0;">User</p>
                <p style="color: #ffffff; font-size: 14px; margin: 0 0 12px 0;">{user['email']}</p>
                <p style="color: #6b7280; font-size: 13px; margin: 0 0 6px 0;">Release</p>
                <p style="color: #ffffff; font-size: 14px; margin: 0 0 12px 0;">{release.get('title', 'Untitled Release')}</p>
                <p style="color: #6b7280; font-size: 13px; margin: 0 0 6px 0;">Platform</p>
                <p style="color: #ffffff; font-size: 14px; margin: 0 0 12px 0;">{fixer_doc['platform'].replace('_', ' ')}</p>
                <p style="color: #6b7280; font-size: 13px; margin: 0 0 6px 0;">Issue Type</p>
                <p style="color: #ffffff; font-size: 14px; margin: 0 0 12px 0;">{fixer_doc['issue_type'].replace('_', ' ')}</p>
                <p style="color: #6b7280; font-size: 13px; margin: 0 0 6px 0;">Details</p>
                <p style="color: #ffffff; font-size: 14px; margin: 0; white-space: pre-wrap;">{details}</p>
            </div>
        </div>
        """
    )
    await send_notification_email(
        user["email"],
        f"Fixer Request Received: {release.get('title', 'Your release')}",
        f"""
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; background: #0a0a0a; padding: 32px; border-radius: 12px;">
            <h2 style="color: #ffffff; margin: 0 0 12px 0; font-size: 20px;">We received your fixer request</h2>
            <p style="color: #9ca3af; font-size: 14px; margin: 0 0 20px 0;">
                We logged your request for <strong>{release.get('title', 'your release')}</strong> on {fixer_doc['platform'].replace('_', ' ')}.
            </p>
            <p style="color: #ffffff; font-size: 14px; margin: 0;">Issue: {fixer_doc['issue_type'].replace('_', ' ')}</p>
        </div>
        """
    )
    return {"message": "Fixer request submitted", "id": fixer_doc["id"]}


@api_router.post("/tools/special-access-request")
async def create_generic_special_access_request(data: GenericSpecialAccessCreate, request: Request):
    user = await get_current_user(request)
    require_non_viewer(user, "Viewer accounts cannot use tools")
    release = await db.releases.find_one({"id": data.release_id}, {"_id": 0})
    if not release:
        raise HTTPException(status_code=404, detail="Release not found")
    if not can_access_release(user, release):
        raise HTTPException(status_code=403, detail="Access denied")

    request_type = (data.request_type or "").strip().lower()
    if request_type not in {"content_id", "social_media_back", "spotify_promo", "playlist_pitch"}:
        raise HTTPException(status_code=400, detail="Unsupported request type")

    details = data.details.strip()
    if not details:
        raise HTTPException(status_code=400, detail="Request details are required")

    request_doc = {
        "id": str(uuid.uuid4()),
        "type": request_type,
        "user_id": user["_id"],
        "user_email": user["email"],
        "release_id": data.release_id,
        "release_title": release.get("title"),
        "details": details,
        "status": "pending",
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    await db.special_access_requests.insert_one(request_doc)
    request_labels = {
        "content_id": "Social Media Pack",
        "social_media_back": "Social Media Pack",
        "spotify_promo": "Spotify Promo Campaign",
        "playlist_pitch": "Spotify Playlist Prioritizing",
    }
    request_label = request_labels.get(request_type, "Special Access")
    await send_admin_alert_email(
        subject=f"New {request_label} Request: {release.get('title', 'Untitled Release')}",
        html=f"""
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; background: #0a0a0a; padding: 32px; border-radius: 12px;">
            <h2 style="color: #ffffff; margin: 0 0 16px 0; font-size: 20px;">New {request_label} Request</h2>
            <div style="background: #111111; border: 1px solid #222222; border-radius: 8px; padding: 20px;">
                <p style="color: #6b7280; font-size: 13px; margin: 0 0 6px 0;">User</p>
                <p style="color: #ffffff; font-size: 14px; margin: 0 0 12px 0;">{user['email']}</p>
                <p style="color: #6b7280; font-size: 13px; margin: 0 0 6px 0;">Release</p>
                <p style="color: #ffffff; font-size: 14px; margin: 0 0 12px 0;">{release.get('title', 'Untitled Release')}</p>
                <p style="color: #6b7280; font-size: 13px; margin: 0 0 6px 0;">Details</p>
                <p style="color: #ffffff; font-size: 14px; margin: 0; white-space: pre-wrap;">{details}</p>
            </div>
        </div>
        """
    )
    await send_notification_email(
        user["email"],
        f"{request_label} Request Received",
        f"""
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; background: #0a0a0a; padding: 32px; border-radius: 12px;">
            <h2 style="color: #ffffff; margin: 0 0 12px 0; font-size: 20px;">We received your request</h2>
            <p style="color: #9ca3af; font-size: 14px; margin: 0;">Your {request_label.lower()} request for <strong>{release.get('title', 'your release')}</strong> is now pending review.</p>
        </div>
        """
    )
    return {"message": "Special access request submitted", "id": request_doc["id"]}


@api_router.get("/tools/lyrics")
async def get_my_lyrics_submissions(request: Request):
    user = await get_current_user(request)
    require_non_viewer(user, "Viewer accounts cannot use tools")
    submissions = await db.lyrics_submissions.find({"user_id": user["_id"]}, {"_id": 0}).sort("created_at", -1).to_list(200)
    return submissions


@api_router.post("/tools/lyrics")
async def create_lyrics_submission(data: LyricsSubmissionCreate, request: Request):
    user = await get_current_user(request)
    require_non_viewer(user, "Viewer accounts cannot use tools")
    release = await db.releases.find_one({"id": data.release_id}, {"_id": 0})
    if not release:
        raise HTTPException(status_code=404, detail="Release not found")
    if not can_access_release(user, release):
        raise HTTPException(status_code=403, detail="Access denied")

    lyrics_text = data.lyrics.strip()
    if not lyrics_text:
        raise HTTPException(status_code=400, detail="Lyrics are required")

    track_number = data.track_number
    track_title = None
    if track_number is not None:
        track = next((item for item in release.get("tracks") or [] if int(item.get("track_number") or 0) == int(track_number)), None)
        if not track:
            raise HTTPException(status_code=400, detail="Track not found on this release")
        track_title = track.get("title")

    existing = await db.lyrics_submissions.find_one({
        "release_id": data.release_id,
        "track_number": track_number,
        "user_id": user["_id"],
    })

    now = datetime.now(timezone.utc).isoformat()
    if existing:
        await db.lyrics_submissions.update_one(
            {"id": existing["id"]},
            {"$set": {
                "lyrics": lyrics_text,
                "track_title": track_title,
                "status": "pending",
                "admin_notes": None,
                "updated_at": now,
            }}
        )
        await send_admin_alert_email(
            subject=f"Lyrics Resubmitted: {release.get('title', 'Untitled Release')}",
            html=f"""
            <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; background: #0a0a0a; padding: 32px; border-radius: 12px;">
                <h2 style="color: #ffffff; margin: 0 0 16px 0; font-size: 20px;">Lyrics Resubmitted</h2>
                <p style="color: #9ca3af; font-size: 14px; margin: 0 0 12px 0;">{user['email']} updated lyrics for <strong>{release.get('title', 'Untitled Release')}</strong>{f' track {track_number}' if track_number is not None else ''}.</p>
            </div>
            """
        )
        await send_notification_email(
            user["email"],
            f"Lyrics Resubmitted: {release.get('title', 'Your release')}",
            f"""
            <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; background: #0a0a0a; padding: 32px; border-radius: 12px;">
                <p style="color: #ffffff; font-size: 14px; margin: 0;">Your lyrics update is back in the review queue.</p>
            </div>
            """
        )
        return {"message": "Lyrics submission updated", "id": existing["id"]}

    submission_doc = {
        "id": str(uuid.uuid4()),
        "user_id": user["_id"],
        "user_email": user["email"],
        "release_id": data.release_id,
        "release_title": release.get("title"),
        "track_number": track_number,
        "track_title": track_title,
        "lyrics": lyrics_text,
        "status": "pending",
        "admin_notes": None,
        "created_at": now,
        "updated_at": now,
    }
    await db.lyrics_submissions.insert_one(submission_doc)
    await send_admin_alert_email(
        subject=f"New Lyrics Submission: {release.get('title', 'Untitled Release')}",
        html=f"""
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; background: #0a0a0a; padding: 32px; border-radius: 12px;">
            <h2 style="color: #ffffff; margin: 0 0 16px 0; font-size: 20px;">New Lyrics Submission</h2>
            <div style="background: #111111; border: 1px solid #222222; border-radius: 8px; padding: 20px;">
                <p style="color: #6b7280; font-size: 13px; margin: 0 0 6px 0;">User</p>
                <p style="color: #ffffff; font-size: 14px; margin: 0 0 12px 0;">{user['email']}</p>
                <p style="color: #6b7280; font-size: 13px; margin: 0 0 6px 0;">Release</p>
                <p style="color: #ffffff; font-size: 14px; margin: 0 0 12px 0;">{release.get('title', 'Untitled Release')}</p>
                <p style="color: #6b7280; font-size: 13px; margin: 0 0 6px 0;">Target</p>
                <p style="color: #ffffff; font-size: 14px; margin: 0;">{track_title or 'Release-level lyrics'}</p>
            </div>
        </div>
        """
    )
    await send_notification_email(
        user["email"],
        f"Lyrics Submitted: {release.get('title', 'Your release')}",
        f"""
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; background: #0a0a0a; padding: 32px; border-radius: 12px;">
            <p style="color: #ffffff; font-size: 14px; margin: 0;">Your lyrics were submitted and are waiting for admin approval.</p>
        </div>
        """
    )
    return {"message": "Lyrics submitted for review", "id": submission_doc["id"]}

@api_router.get("/tools/vault")
async def get_vault(request: Request):
    user = await get_current_user(request)
    require_non_viewer(user, "Viewer accounts cannot use tools")
    scope_query = get_release_scope_query(user)
    scope_query["status"] = {"$ne": "deleted"}
    releases = await db.releases.find(
        scope_query,
        {"_id": 0, "id": 1, "title": 1, "artwork_path": 1, "audio_path": 1}
    ).sort("created_at", -1).to_list(500)
    return [serialize_release(release) for release in releases]

# Admin routes
@api_router.get("/admin/youtube-resolution")
async def get_youtube_resolution_center(request: Request):
    user = await get_current_user(request)
    require_admin_panel_access(user, "content_id")

    cases = await db.youtube_content_id_cases.find({}, {"_id": 0}).sort("created_at", -1).to_list(500)
    serialized_cases = [serialize_youtube_resolution_case(case) for case in cases]
    recent_logs = await db.audit_logs.find(
        {"department": "Content ID"},
        {"_id": 0},
    ).sort("occurred_at", -1).to_list(20)

    pending_count = sum(1 for case in serialized_cases if (case.get("status") or "").upper() == "CLEARING")
    whitelist_count = sum(1 for case in serialized_cases if case.get("type") == "whitelist")
    dispute_count = sum(1 for case in serialized_cases if case.get("type") == "dispute")

    return {
        "items": serialized_cases,
        "count": len(serialized_cases),
        "pending_count": pending_count,
        "whitelist_count": whitelist_count,
        "dispute_count": dispute_count,
        "audit_log": recent_logs,
    }


@api_router.post("/admin/youtube-resolution/whitelist")
async def create_youtube_whitelist_request(
    data: YoutubeWhitelistCreateRequest,
    request: Request,
    background_tasks: BackgroundTasks,
):
    user = await get_current_user(request)
    require_admin_panel_access(user, "content_id")

    normalized_url, error = _normalize_youtube_link(data.channel_url)
    if error:
        raise HTTPException(status_code=400, detail=error)

    parsed_url = urlparse(normalized_url)
    if _youtube_link_type(parsed_url) != "channel":
        raise HTTPException(status_code=400, detail="Please provide a YouTube channel URL.")

    channel_url = _youtube_channel_url(parsed_url)
    release, owner = await _resolve_release_details_for_content_id(data.release_id)
    now = datetime.now(timezone.utc).isoformat()
    case_doc = {
        "id": str(uuid.uuid4()),
        "type": "whitelist",
        "status": "CLEARING",
        "channel_url": channel_url,
        "input_channel_url": (data.channel_url or "").strip(),
        "label_name": (data.label_name or (owner or {}).get("label_name") or "").strip() or None,
        "label_email": (data.label_email or (owner or {}).get("email") or "").strip() or None,
        "release_id": (data.release_id or "").strip() or None,
        "release_title": (release or {}).get("title"),
        "notes": (data.notes or "").strip() or None,
        "processing_target": (data.processing_target or "manual_admin_hub").strip() or "manual_admin_hub",
        "release": {
            "id": (release or {}).get("id"),
            "title": (release or {}).get("title"),
            "artist_name": (release or {}).get("artist_name"),
            "label_name": (release or {}).get("label_name"),
            "owner_name": (owner or {}).get("name"),
            "owner_email": (owner or {}).get("email"),
        } if release else None,
        "created_by_user_id": str(user.get("_id") or ""),
        "created_by_name": (user.get("name") or user.get("email") or "Admin").strip(),
        "created_by_email": user.get("email"),
        "created_at": now,
        "updated_at": now,
    }
    await db.youtube_content_id_cases.insert_one(case_doc)
    background_tasks.add_task(_send_youtube_content_id_partner_task, case_doc)
    await log_audit_event(
        actor_user=user,
        action="CREATE_WHITELIST_REQUEST",
        subject=f"YouTube whitelist request for {channel_url}",
        note=f"Target: {case_doc['processing_target']}",
        department="Content ID",
    )
    return {
        "message": "Whitelist request added to the Content ID queue",
        "item": serialize_youtube_resolution_case(case_doc),
    }


@api_router.post("/admin/youtube-resolution/disputes")
async def create_youtube_dispute_request(data: YoutubeDisputeCreateRequest, request: Request):
    user = await get_current_user(request)
    require_admin_panel_access(user, "content_id")

    normalized_video_url, error = _normalize_youtube_link(data.video_url)
    if error:
        raise HTTPException(status_code=400, detail=error)

    parsed_video_url = urlparse(normalized_video_url)
    if _youtube_link_type(parsed_video_url) != "video":
        raise HTTPException(status_code=400, detail="Please provide the claimed YouTube video link.")
    claim_id = (data.claim_id or "").strip()
    if not claim_id:
        raise HTTPException(status_code=400, detail="Claim ID is required.")
    release_id = (data.release_id or "").strip()
    if not release_id:
        raise HTTPException(status_code=400, detail="Evidence release is required.")

    release, owner = await _resolve_release_details_for_content_id(release_id)
    if not release:
        raise HTTPException(status_code=404, detail="Release not found.")

    now = datetime.now(timezone.utc).isoformat()
    case_doc = {
        "id": str(uuid.uuid4()),
        "type": "dispute",
        "status": "CLEARING",
        "video_url": normalized_video_url,
        "claim_id": claim_id,
        "label_name": (data.label_name or (owner or {}).get("label_name") or "").strip() or None,
        "label_email": (data.label_email or (owner or {}).get("email") or "").strip() or None,
        "release_id": release.get("id"),
        "release_title": release.get("title"),
        "notes": (data.evidence_notes or "").strip() or None,
        "release": {
            "id": release.get("id"),
            "title": release.get("title"),
            "artist_name": release.get("artist_name"),
            "label_name": release.get("label_name"),
            "owner_name": (owner or {}).get("name"),
            "owner_email": (owner or {}).get("email"),
        },
        "created_by_user_id": str(user.get("_id") or ""),
        "created_by_name": (user.get("name") or user.get("email") or "Admin").strip(),
        "created_by_email": user.get("email"),
        "created_at": now,
        "updated_at": now,
    }
    await db.youtube_content_id_cases.insert_one(case_doc)
    await log_audit_event(
        actor_user=user,
        action="CREATE_DISPUTE",
        subject=f"YouTube dispute for {release.get('title')}",
        note=f"Claim {case_doc['claim_id']}",
        department="Content ID",
    )
    return {
        "message": "Dispute request added to the Content ID queue",
        "item": serialize_youtube_resolution_case(case_doc),
    }


@api_router.post("/admin/youtube-resolution/{case_id}/release-of-claim")
async def generate_youtube_release_of_claim(case_id: str, request: Request):
    user = await get_current_user(request)
    require_admin_panel_access(user, "content_id")

    case_doc = await db.youtube_content_id_cases.find_one({"id": case_id}, {"_id": 0})
    if not case_doc:
        raise HTTPException(status_code=404, detail="Content ID case not found")

    packet = render_youtube_release_packet(case_doc)
    now = datetime.now(timezone.utc).isoformat()
    await db.youtube_content_id_cases.update_one(
        {"id": case_id},
        {
            "$set": {
                "release_of_claim_generated_at": now,
                "release_of_claim_generated_by": (user.get("name") or user.get("email") or "Admin").strip(),
                "updated_at": now,
            }
        },
    )
    await log_audit_event(
        actor_user=user,
        action="GENERATE_RELEASE_PACKET",
        subject=f"YouTube release packet for {(case_doc.get('release_title') or case_doc.get('release', {}).get('title') or 'release')}",
        note=f"Claim {case_doc.get('claim_id') or 'N/A'}",
        department="Content ID",
    )
    return {
        "message": "Release packet generated",
        "packet": packet,
    }


@api_router.post("/admin/youtube-resolution/{case_id}/resolve")
async def resolve_youtube_resolution_case(case_id: str, data: YoutubeResolutionUpdateRequest, request: Request):
    user = await get_current_user(request)
    require_admin_panel_access(user, "content_id")

    case_doc = await db.youtube_content_id_cases.find_one({"id": case_id}, {"_id": 0})
    if not case_doc:
        raise HTTPException(status_code=404, detail="Content ID case not found")

    normalized_status = normalize_youtube_resolution_status(data.status)
    if case_doc.get("type") == "whitelist" and normalized_status != "WHITELISTED":
        raise HTTPException(status_code=400, detail="Whitelist requests can only be marked Whitelisted.")
    if case_doc.get("type") == "dispute" and normalized_status != "DISPUTE_RESOLVED":
        raise HTTPException(status_code=400, detail="Disputes can only be marked Dispute Resolved.")

    now = datetime.now(timezone.utc).isoformat()
    resolved_by_name = (user.get("name") or user.get("email") or "Admin").strip()
    update_doc = {
        "status": normalized_status,
        "resolution_notes": (data.notes or "").strip() or None,
        "resolved_at": now,
        "resolved_by_name": resolved_by_name,
        "resolved_by_email": user.get("email"),
        "updated_at": now,
    }
    await db.youtube_content_id_cases.update_one({"id": case_id}, {"$set": update_doc})

    updated_case = {**case_doc, **update_doc}
    await log_audit_event(
        actor_user=user,
        action="RESOLVE_WHITELIST" if case_doc.get("type") == "whitelist" else "RESOLVE_DISPUTE",
        subject=f"YouTube {case_doc.get('type')} case for {(case_doc.get('release_title') or case_doc.get('release', {}).get('title') or case_doc.get('channel_url') or 'case')}",
        note=data.notes,
        department="Content ID",
    )

    if case_doc.get("type") == "dispute":
        try:
            await send_youtube_resolution_email_to_label(updated_case)
        except Exception as exc:
            logger.error(f"Failed to send YouTube resolution email: {exc}")

    return {
        "message": "Content ID case resolved",
        "item": serialize_youtube_resolution_case(updated_case),
    }


@api_router.get("/admin/youtube-resolution/releases")
async def get_youtube_resolution_release_options(request: Request):
    user = await get_current_user(request)
    require_admin_panel_access(user, "content_id")

    releases = await db.releases.find({}, {"_id": 0}).sort("created_at", -1).to_list(1000)
    user_ids = list({release.get("user_id") for release in releases if release.get("user_id")})
    owners = []
    for user_id in user_ids:
        try:
            owners.append(await db.users.find_one({"_id": ObjectId(user_id)}, {"password_hash": 0}))
        except Exception:
            continue

    owner_map = {}
    for owner in owners:
        if not owner:
            continue
        owner_map[str(owner["_id"])] = {
            "id": str(owner["_id"]),
            "email": owner.get("email"),
            "name": owner.get("name"),
            "artist_name": owner.get("artist_name"),
            "label_name": owner.get("label_name"),
            "role": owner.get("role"),
        }

    options = []
    for release in releases:
        owner = owner_map.get(str(release.get("user_id") or ""), {})
        options.append({
            "id": release.get("id"),
            "title": release.get("title"),
            "artist_name": release.get("artist_name"),
            "label_name": release.get("label_name"),
            "owner_name": owner.get("name"),
            "owner_email": owner.get("email"),
            "created_at": release.get("created_at"),
        })

    return {"items": options, "count": len(options)}


@api_router.get("/admin/releases/library")
async def get_admin_release_library(request: Request):
    user = await get_current_user(request)
    require_admin_panel_access(user, "release_manager")

    releases = await db.releases.find({}, {"_id": 0}).sort("created_at", -1).to_list(1000)
    user_ids = list({release.get("user_id") for release in releases if release.get("user_id")})
    owners = []
    for user_id in user_ids:
        try:
            owner_key = ObjectId(str(user_id))
            owners.append(await db.users.find_one({"_id": owner_key}, {"password_hash": 0}))
        except Exception:
            continue

    owner_map = {}
    for owner in owners:
        if not owner:
            continue
        owner_plan = get_admin_plan(owner)
        owner_map[str(owner["_id"])] = {
            "id": str(owner["_id"]),
            "email": owner.get("email"),
            "name": owner.get("name"),
            "artist_name": owner.get("artist_name"),
            "label_name": owner.get("label_name"),
            "plan": owner_plan,
            "role": owner.get("role"),
            "team_id": owner.get("team_id"),
            "plan_rank": get_admin_plan_rank(owner),
        }

    grouped = {
        "manager_managed": {},
        "label_accounts": {},
        "artist_accounts": {},
    }

    for release in releases:
        serialized = serialize_release(release)
        owner = owner_map.get(str(release.get("user_id") or ""), {
            "id": release.get("user_id"),
            "email": None,
            "name": "Unknown account",
            "artist_name": None,
            "label_name": release.get("label_name"),
            "plan": "artist",
            "role": None,
            "team_id": release.get("team_id"),
            "plan_rank": ADMIN_PLAN_ORDER["artist"],
        })
        category, title = classify_release_admin_bucket(owner, release)
        key = f"{category}:{title}:{owner.get('id')}"
        if key not in grouped[category]:
            grouped[category][key] = {
                "key": key,
                "title": title,
                "owner": owner,
                "category": category,
                "releases": [],
            }
        grouped[category][key]["releases"].append({
            **serialized,
            "owner": owner,
        })

    ordered_categories = [
        ("manager_managed", "Manager Managed Accounts"),
        ("label_accounts", "Label Accounts"),
        ("artist_accounts", "Artist Accounts"),
    ]
    sections = []
    for category_key, category_label in ordered_categories:
        groups = list(grouped[category_key].values())
        groups.sort(key=lambda group: (
            group.get("owner", {}).get("plan_rank", len(ADMIN_PLAN_ORDER)),
            (group["title"] or "").lower(),
        ))
        for group in groups:
            group["releases"].sort(key=lambda release: release.get("created_at") or "", reverse=True)
        if groups:
            sections.append({
                "category": category_key,
                "label": category_label,
                "groups": groups,
                "plan_rank": min(group.get("owner", {}).get("plan_rank", len(ADMIN_PLAN_ORDER)) for group in groups),
            })

    sections.sort(key=lambda section: (section.get("plan_rank", len(ADMIN_PLAN_ORDER)), section["label"].lower()))

    return sections


@api_router.get("/admin/queue")
async def get_admin_queue(request: Request, distribution_mode: Optional[str] = Query(None)):
    user = await get_current_user(request)
    require_admin_panel_access(user, "queue")

    query = {"status": "pending"}
    normalized_distribution_mode = (distribution_mode or "").strip().lower()
    if normalized_distribution_mode in {"music", "video"}:
        query["distribution_mode"] = normalized_distribution_mode

    releases = await db.releases.find(query, {"_id": 0}).to_list(250)
    user_ids = list({release.get("user_id") for release in releases if release.get("user_id")})
    owners = []
    for user_id in user_ids:
        try:
            owners.append(await db.users.find_one({"_id": ObjectId(user_id)}, {"password_hash": 0}))
        except Exception:
            continue

    owner_map = {}
    for owner in owners:
        if not owner:
            continue
        owner_map[str(owner["_id"])] = {
            "id": str(owner["_id"]),
            "email": owner.get("email"),
            "name": owner.get("name"),
            "artist_name": owner.get("artist_name"),
            "label_name": owner.get("label_name"),
            "plan": get_admin_plan(owner),
            "role": owner.get("role"),
            "team_id": owner.get("team_id"),
            "plan_rank": get_admin_plan_rank(owner),
        }

    priority_rank = {"urgent": 0, "high": 1, "normal": 2, "low": 3}
    releases.sort(
        key=lambda release: (
            priority_rank.get((release.get("admin_priority") or "normal").lower(), 2),
            owner_map.get(str(release.get("user_id") or ""), {}).get("plan_rank", ADMIN_PLAN_ORDER["artist"]),
            release.get("release_date") or "9999-12-31",
            release.get("created_at") or "",
        )
    )
    serialized_releases = []
    for release in releases:
        serialized = serialize_release(release)
        serialized["owner"] = owner_map.get(str(release.get("user_id") or ""))
        serialized_releases.append(serialized)
    return serialized_releases


@api_router.get("/admin/vevo-channels")
async def get_admin_vevo_channels(request: Request, status: Optional[str] = Query(None)):
    user = await get_current_user(request)
    require_admin_panel_access(user, "queue")

    query = {
        "distribution_mode": "video",
        "vevo_channel_action": "create",
    }
    normalized_status = (status or "").strip().lower()
    if normalized_status in {"pending", "approved", "rejected"}:
        query["vevo_channel_review_status"] = normalized_status

    releases = await db.releases.find(query, {"_id": 0}).sort("created_at", -1).to_list(250)
    user_ids = list({release.get("user_id") for release in releases if release.get("user_id")})
    owners = []
    for user_id in user_ids:
        try:
            owners.append(await db.users.find_one({"_id": ObjectId(user_id)}, {"password_hash": 0}))
        except Exception:
            continue

    owner_map = {}
    for owner in owners:
        if not owner:
            continue
        owner_map[str(owner["_id"])] = {
            "id": str(owner["_id"]),
            "email": owner.get("email"),
            "name": owner.get("name"),
            "artist_name": owner.get("artist_name"),
            "label_name": owner.get("label_name"),
            "plan": get_admin_plan(owner),
            "role": owner.get("role"),
            "team_id": owner.get("team_id"),
            "plan_rank": get_admin_plan_rank(owner),
        }

    payload = []
    for release in releases:
        serialized = serialize_release(release)
        serialized["owner"] = owner_map.get(str(release.get("user_id") or ""))
        payload.append(serialized)
    return payload


@api_router.get("/admin/vevo-signups")
async def get_admin_vevo_signups(request: Request, status: Optional[str] = Query(None)):
    user = await get_current_user(request)
    require_admin_panel_access(user, "queue")

    query = {}
    normalized_status = (status or "").strip().lower()
    if normalized_status in {"pending", "approved", "rejected"}:
        query["review_status"] = normalized_status

    signups = await db.vevo_channel_signups.find(query, {"_id": 0}).sort("created_at", -1).to_list(250)
    signups = [
        signup
        for signup in signups
        if (signup.get("payment_status") or "").strip().lower() == "paid" or signup.get("submitted_at")
    ]
    user_ids = list({signup.get("user_id") for signup in signups if signup.get("user_id")})
    owners = []
    for user_id in user_ids:
        try:
            owners.append(await db.users.find_one({"_id": user_id}, {"password_hash": 0}))
        except Exception:
            continue

    owner_map = {}
    for owner in owners:
        if not owner:
            continue
        owner_map[str(owner["_id"])] = {
            "id": str(owner["_id"]),
            "email": owner.get("email"),
            "name": owner.get("name"),
            "artist_name": owner.get("artist_name"),
            "label_name": owner.get("label_name"),
            "plan": get_admin_plan(owner),
            "role": owner.get("role"),
            "team_id": owner.get("team_id"),
            "plan_rank": get_admin_plan_rank(owner),
        }

    payload = []
    for signup in signups:
        serialized = dict(signup)
        user_id = signup.get("user_id")
        if user_id is not None:
            serialized["user_id"] = str(user_id)
        serialized["owner"] = owner_map.get(str(user_id))
        payload.append(serialized)
    return payload


class AdminVevoChannelUpdateRequest(BaseModel):
    status: str
    notes: Optional[str] = None


@api_router.patch("/admin/vevo-channels/{release_id}")
async def update_admin_vevo_channel(release_id: str, payload: AdminVevoChannelUpdateRequest, request: Request):
    user = await get_current_user(request)
    require_admin_panel_access(user, "queue")

    release = await db.releases.find_one({"id": release_id})
    if not release:
        raise HTTPException(status_code=404, detail="Release not found")
    if (release.get("distribution_mode") or "").strip().lower() != "video" or (release.get("vevo_channel_action") or "").strip().lower() != "create":
        raise HTTPException(status_code=400, detail="This release does not have a Vevo channel request")

    status_value = normalize_vevo_channel_review_status(payload.status)
    if status_value not in {"pending", "approved", "rejected"}:
        raise HTTPException(status_code=400, detail="Invalid VEVO channel review status")

    now = datetime.now(timezone.utc).isoformat()
    update_doc = {
        "vevo_channel_review_status": status_value,
        "vevo_channel_reviewed_at": now,
        "vevo_channel_reviewed_by": user.get("_id"),
        "vevo_channel_review_notes": (payload.notes or "").strip() or None,
        "updated_at": now,
    }
    if status_value == "pending":
        update_doc["vevo_channel_reviewed_by"] = None
        update_doc["vevo_channel_reviewed_at"] = None
    await db.releases.update_one({"id": release_id}, {"$set": update_doc})
    return {"message": "Vevo channel review updated", "status": status_value}


class AdminVevoSignupUpdateRequest(BaseModel):
    status: str
    notes: Optional[str] = None


@api_router.patch("/admin/vevo-signups/{signup_id}")
async def update_admin_vevo_signup(signup_id: str, payload: AdminVevoSignupUpdateRequest, request: Request):
    user = await get_current_user(request)
    require_admin_panel_access(user, "queue")

    signup = await db.vevo_channel_signups.find_one({"id": signup_id})
    if not signup:
        raise HTTPException(status_code=404, detail="VEVO signup not found")

    status_value = normalize_vevo_channel_review_status(payload.status)
    if status_value not in {"pending", "approved", "rejected"}:
        raise HTTPException(status_code=400, detail="Invalid VEVO signup review status")

    now = datetime.now(timezone.utc).isoformat()
    update_doc = {
        "review_status": status_value,
        "reviewed_at": now,
        "reviewed_by": user.get("_id"),
        "review_notes": (payload.notes or "").strip() or None,
        "updated_at": now,
    }
    if status_value == "pending":
        update_doc["reviewed_by"] = None
        update_doc["reviewed_at"] = None

    await db.vevo_channel_signups.update_one({"id": signup_id}, {"$set": update_doc})

    if status_value == "approved":
        await db.users.update_one(
            {"_id": signup["user_id"]},
            {"$set": {
                "vevo_channel_status": "approved",
                "vevo_channel_review_status": "approved",
                "vevo_channel_reference": signup.get("vevo_channel_name") or signup.get("artist_name"),
                "vevo_channel_name": signup.get("vevo_channel_name") or signup.get("artist_name"),
                "vevo_channel_approved_at": now,
                "updated_at": now,
            }},
        )
    elif status_value == "pending":
        await db.users.update_one(
            {"_id": signup["user_id"]},
            {"$set": {
                "vevo_channel_status": "pending",
                "vevo_channel_review_status": "pending",
                "updated_at": now,
            }},
        )
    elif status_value == "rejected":
        await db.users.update_one(
            {"_id": signup["user_id"]},
            {"$set": {
                "vevo_channel_status": "rejected",
                "vevo_channel_review_status": "rejected",
                "vevo_channel_rejected_at": now,
                "updated_at": now,
            }},
        )

    return {"message": "Vevo signup updated", "status": status_value}


class AdminReleaseAiSummaryRequest(BaseModel):
    force_refresh: bool = False


async def _generate_admin_release_ai_summary(
    release_id: str,
    request: Request,
    force_refresh: bool = False,
):
    user = await get_current_user(request)
    require_admin_panel_access(user, "queue")

    release = await db.releases.find_one({"id": release_id})
    if not release:
        raise HTTPException(status_code=404, detail="Release not found")

    if not force_refresh and release.get("admin_ai_summary"):
        return {
            "release_id": release_id,
            "admin_ai_summary": release.get("admin_ai_summary"),
            "admin_ai_summary_provider": release.get("admin_ai_summary_provider"),
            "admin_ai_summary_model": release.get("admin_ai_summary_model"),
            "admin_ai_summary_updated_at": release.get("admin_ai_summary_updated_at"),
            "admin_ai_summary_source_version": release.get("admin_ai_summary_source_version"),
        }

    summary_doc = await generate_admin_queue_ai_summary(release)
    await db.releases.update_one({"id": release_id}, {"$set": summary_doc})
    return {"release_id": release_id, **summary_doc}


@api_router.get("/admin/releases/{release_id}/ai-summary")
async def generate_admin_release_ai_summary_get(
    release_id: str,
    request: Request,
    force_refresh: bool = False,
):
    return await _generate_admin_release_ai_summary(release_id, request, force_refresh)


@api_router.post("/admin/releases/{release_id}/ai-summary")
async def generate_admin_release_ai_summary_post(
    release_id: str,
    request: Request,
    payload: AdminReleaseAiSummaryRequest = AdminReleaseAiSummaryRequest(),
):
    return await _generate_admin_release_ai_summary(release_id, request, payload.force_refresh)


@api_router.patch("/admin/releases/{release_id}/queue")
async def update_admin_queue_settings(release_id: str, payload: AdminQueueUpdate, request: Request):
    user = await get_current_user(request)
    require_admin_panel_access(user, "queue")

    release = await db.releases.find_one({"id": release_id}, {"_id": 0, "id": 1})
    if not release:
        raise HTTPException(status_code=404, detail="Release not found")

    update_doc = {"admin_queue_updated_at": datetime.now(timezone.utc).isoformat(), "admin_queue_updated_by": user["_id"]}
    if payload.priority is not None:
        update_doc["admin_priority"] = normalize_admin_priority(payload.priority)
    if payload.admin_internal_notes is not None:
        update_doc["admin_internal_notes"] = (payload.admin_internal_notes or "").strip() or None

    await db.releases.update_one({"id": release_id}, {"$set": update_doc})
    return {"message": "Queue settings updated"}


@api_router.get("/admin/takedowns")
async def get_admin_takedowns(request: Request):
    user = await get_current_user(request)
    require_admin_panel_access(user, "takedowns")

    releases = await db.releases.find({
        "status": "takedown_requested",
        "exported_at": {"$nin": [None, ""]},
    }).sort("takedown_date", 1).to_list(200)
    return [serialize_release(release) for release in releases]


@api_router.get("/admin/takedowns/summary")
async def get_admin_takedown_summary(request: Request):
    user = await get_current_user(request)
    require_admin_panel_access(user, "takedowns")

    release_count = await db.releases.count_documents({
        "status": "takedown_requested",
        "exported_at": {"$nin": [None, ""]},
    })
    public_count = await db.public_takedown_requests.count_documents({"status": "open"})
    return {
        "release_count": release_count,
        "public_count": public_count,
        "total_count": release_count + public_count,
    }


@api_router.get("/admin/public-takedown-requests")
async def get_admin_public_takedown_requests(request: Request):
    user = await get_current_user(request)
    require_admin_panel_access(user, "takedowns")

    requests = await db.public_takedown_requests.find({}, {"_id": 0}).sort("created_at", -1).to_list(200)
    return requests


@api_router.patch("/admin/public-takedown-requests/{request_id}")
async def update_admin_public_takedown_request(request_id: str, request: Request, status: str = Query(...)):
    user = await get_current_user(request)
    require_admin_panel_access(user, "takedowns")

    await db.public_takedown_requests.update_one(
        {"id": request_id},
        {"$set": {"status": status, "updated_at": datetime.now(timezone.utc).isoformat()}}
    )
    return {"message": "Public takedown request updated"}


@api_router.delete("/admin/releases/{release_id}/purge")
async def purge_release(release_id: str, request: Request):
    user = await get_current_user(request)
    require_admin_panel_access(user, "queue")

    release = await db.releases.find_one({"id": release_id})
    if not release:
        raise HTTPException(status_code=404, detail="Release not found")

    await _delete_internal_approved_catalog_entries(release_id)
    await _delete_chromaprint_catalog_entries(release_id)
    cleanup_release_files(release)
    await db.releases.delete_one({"id": release_id})
    return {"message": "Release purged"}

@api_router.post("/admin/releases/{release_id}/approve")
async def approve_release(release_id: str, request: Request, force: bool = Query(False)):
    user = await get_current_user(request)
    require_admin_panel_access(user, "queue")

    release = await db.releases.find_one({"id": release_id})
    if not release:
        raise HTTPException(status_code=404, detail="Release not found")
    if release.get("moderation_status") == "FLAGGED":
        raise HTTPException(status_code=400, detail=release.get("moderation_reason") or "Release is flagged by moderation.")
    if release.get("moderation_status") != "CLEARED" and not force:
        raise HTTPException(status_code=400, detail="Release moderation has not cleared yet.")
    
    approved_at = datetime.now(timezone.utc).isoformat()
    await db.releases.update_one(
        {"id": release_id},
        {
            "$set": {
                "status": "approved",
                "edit_pending_review": False,
                "approved_by": user["_id"],
                "approved_at": approved_at,
                "approval_override": bool(force),
            },
            "$push": {
                "moderation_history": {
                    "status": "approved",
                    "reason": "Approved by admin override." if force else "Approved by admin.",
                    "checked_at": approved_at,
                    "approval_override": bool(force),
                }
            },
        }
    )
    updated_release = {
        **release,
        "status": "approved",
        "edit_pending_review": False,
        "approved_by": user["_id"],
        "approved_at": approved_at,
        "approval_override": bool(force),
    }
    internal_catalog_result = await _store_internal_approved_catalog_entries(updated_release)
    if internal_catalog_result.get("available") is False:
        logger.warning("Internal approved catalog unavailable while approving %s: %s", release_id, internal_catalog_result.get("reason"))
    asyncio.create_task(_store_chromaprint_catalog_entries_background(updated_release))

    release_owner = await get_release_owner(release)
    if release_owner and release_owner.get("email"):
        subject = f"Release Approved: {release.get('title', 'Your release')}"
        html = f"""
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; background: #0a0a0a; padding: 32px; border-radius: 12px;">
            <div style="text-align: center; margin-bottom: 24px;">
                <div style="display: inline-block; background: #10b981; width: 40px; height: 40px; border-radius: 8px; line-height: 40px; color: white; font-weight: bold; font-size: 20px;">R</div>
            </div>
            <h2 style="color: #ffffff; text-align: center; margin: 0 0 8px 0; font-size: 20px;">
                Your Release Was Approved
            </h2>
            <p style="color: #9ca3af; text-align: center; margin: 0 0 24px 0; font-size: 14px;">
                <strong>{release.get("title", "Untitled Release")}</strong> has been approved by The Record Base team.
            </p>
            <div style="background: #111111; border: 1px solid #222222; border-radius: 8px; padding: 20px; margin-bottom: 24px;">
                <p style="color: #6b7280; font-size: 13px; margin: 0 0 8px 0;">Status</p>
                <p style="color: #ffffff; font-size: 14px; margin: 0;">Approved and ready for the next step.</p>
            </div>
            <p style="color: #9ca3af; text-align: center; font-size: 13px;">
                You can log in to The Record Base to track the rest of the release process.
            </p>
        </div>
        """
        await send_notification_email(
            to_email=release_owner["email"],
            subject=subject,
            html=html
        )
        await create_user_notification(
            user_email=release_owner["email"],
            title=f'Release approved: {release.get("title", "Your release")}',
            body='Your release was approved and is ready for the next step.',
            notification_type="release_approved",
            link='/music',
            metadata={"release_id": release_id},
        )
    return {"message": "Release approved"}


@api_router.post("/admin/releases/{release_id}/rescan-moderation")
async def rescan_release_moderation(release_id: str, request: Request):
    user = await get_current_user(request)
    require_admin_panel_access(user, "queue")

    release = await db.releases.find_one({"id": release_id}, {"_id": 0})
    if not release:
        raise HTTPException(status_code=404, detail="Release not found")

    await run_release_moderation_pipeline(release_id)
    updated_release = await db.releases.find_one({"id": release_id}, {"_id": 0})
    if not updated_release:
        raise HTTPException(status_code=404, detail="Release not found")
    return serialize_release(updated_release)

@api_router.post("/admin/releases/{release_id}/reject")
async def reject_release(release_id: str, request: Request, reason: str = Query(...)):
    user = await get_current_user(request)
    require_admin_panel_access(user, "queue")

    release = await db.releases.find_one({"id": release_id})
    if not release:
        raise HTTPException(status_code=404, detail="Release not found")
    
    await db.releases.update_one(
        {"id": release_id},
        {"$set": {
            "status": "rejected",
            "edit_pending_review": False,
            "rejected_by": user["_id"],
            "rejection_reason": reason,
            "rejected_at": datetime.now(timezone.utc).isoformat(),
        }}
    )
    await _delete_internal_approved_catalog_entries(release_id)
    await _delete_chromaprint_catalog_entries(release_id)

    release_owner = await get_release_owner(release)
    if release_owner and release_owner.get("email"):
        subject = f"Action Required: {release.get('title', 'Your release')} needs updates"
        html = f"""
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; background: #0a0a0a; padding: 32px; border-radius: 12px;">
            <div style="text-align: center; margin-bottom: 24px;">
                <div style="display: inline-block; background: #0070f3; width: 40px; height: 40px; border-radius: 8px; line-height: 40px; color: white; font-weight: bold; font-size: 20px;">R</div>
            </div>
            <h2 style="color: #ffffff; text-align: center; margin: 0 0 8px 0; font-size: 20px;">
                Action Required On Your Submission
            </h2>
            <p style="color: #9ca3af; text-align: center; margin: 0 0 24px 0; font-size: 14px;">
                Your release <strong>{release.get("title", "Untitled Release")}</strong> needs updates before it can be approved.
            </p>
            <div style="background: #111111; border: 1px solid #222222; border-radius: 8px; padding: 20px; margin-bottom: 24px;">
                <p style="color: #6b7280; font-size: 13px; margin: 0 0 8px 0;">Review notes</p>
                <p style="color: #ffffff; font-size: 14px; margin: 0;">{reason}</p>
            </div>
            <p style="color: #9ca3af; text-align: center; font-size: 13px;">
                Log in to The Record Base, update your release, and resubmit when ready.
            </p>
        </div>
        """
        await send_notification_email(
            to_email=release_owner["email"],
            subject=subject,
            html=html
        )
        await create_user_notification(
            user_email=release_owner["email"],
            title=f'Change requested: {release.get("title", "Your release")}',
            body=reason,
            notification_type="release_rejected",
            link=f'/upload?releaseId={release_id}',
            metadata={"release_id": release_id},
        )

    return {"message": "Release rejected"}


@api_router.post("/admin/releases/{release_id}/request-verification")
async def request_release_verification(release_id: str, request: Request):
    user = await get_current_user(request)
    require_admin_panel_access(user, "queue")

    release = await db.releases.find_one({"id": release_id})
    if not release:
        raise HTTPException(status_code=404, detail="Release not found")

    verification_requested_at = datetime.now(timezone.utc).isoformat()
    verification_reason = release.get("moderation_reason") or "This release needs manual verification before approval."
    verification_link = f"{FRONTEND_URL}/verification/{release_id}"

    await db.releases.update_one(
        {"id": release_id},
        {"$set": {
            "verification_status": "requested",
            "verification_requested_at": verification_requested_at,
            "verification_notes": verification_reason,
            "verification_response_at": None,
            "verification_response_message": None,
            "updated_at": verification_requested_at,
        }}
    )

    release_owner = await get_release_owner(release)
    if release_owner and release_owner.get("email"):
        subject = f"Verification Required: {release.get('title', 'Your release')}"
        html = f"""
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; background: #0a0a0a; padding: 32px; border-radius: 12px;">
            <div style="text-align: center; margin-bottom: 24px;">
                <div style="display: inline-block; background: #0070f3; width: 40px; height: 40px; border-radius: 8px; line-height: 40px; color: white; font-weight: bold; font-size: 20px;">R</div>
            </div>
            <h2 style="color: #ffffff; text-align: center; margin: 0 0 8px 0; font-size: 20px;">
                Verification Required
            </h2>
            <p style="color: #9ca3af; text-align: center; margin: 0 0 24px 0; font-size: 14px;">
                Your release <strong>{release.get("title", "Untitled Release")}</strong> requires manual verification before we can approve it.
            </p>
            <div style="background: #111111; border: 1px solid #222222; border-radius: 8px; padding: 20px; margin-bottom: 24px;">
                <p style="color: #6b7280; font-size: 13px; margin: 0 0 8px 0;">Verification note</p>
                <p style="color: #ffffff; font-size: 14px; margin: 0;">{verification_reason}</p>
            </div>
            <div style="text-align: center; margin-bottom: 24px;">
                <a href="{verification_link}" style="display: inline-block; background: #0070f3; color: white; text-decoration: none; padding: 12px 28px; border-radius: 8px; font-weight: 600; font-size: 14px;">
                    Open Verification Portal
                </a>
            </div>
            <p style="color: #9ca3af; text-align: center; font-size: 13px;">
                Use the verification portal to send the details or links we need for review.
            </p>
        </div>
        """
        await send_notification_email(
            to_email=release_owner["email"],
            subject=subject,
            html=html
        )
        await create_user_notification(
            user_email=release_owner["email"],
            title=f'Verification required: {release.get("title", "Your release")}',
            body=verification_reason,
            notification_type="verification_requested",
            link=f'/verification/{release_id}',
            metadata={"release_id": release_id},
        )

    return {"message": "Verification required email sent"}


@api_router.post("/admin/releases/{release_id}/accept-verification")
async def accept_release_verification(release_id: str, request: Request):
    user = await get_current_user(request)
    require_admin_panel_access(user, "queue")

    release = await db.releases.find_one({"id": release_id})
    if not release:
        raise HTTPException(status_code=404, detail="Release not found")

    accepted_at = datetime.now(timezone.utc).isoformat()
    await db.releases.update_one(
        {"id": release_id},
        {"$set": {
            "moderation_status": "CLEARED",
            "moderation_reason": None,
            "verification_status": "verified",
            "verification_notes": "Verified and cleared by admin.",
            "updated_at": accepted_at,
            "moderation_checked_at": accepted_at,
        }}
    )

    release_owner = await get_release_owner(release)
    if release_owner and release_owner.get("email"):
        subject = f"Verification Accepted: {release.get('title', 'Your release')}"
        html = f"""
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; background: #0a0a0a; padding: 32px; border-radius: 12px;">
            <div style="text-align: center; margin-bottom: 24px;">
                <div style="display: inline-block; background: #10b981; width: 40px; height: 40px; border-radius: 8px; line-height: 40px; color: white; font-weight: bold; font-size: 20px;">R</div>
            </div>
            <h2 style="color: #ffffff; text-align: center; margin: 0 0 8px 0; font-size: 20px;">
                Verification Complete
            </h2>
            <p style="color: #9ca3af; text-align: center; margin: 0 0 24px 0; font-size: 14px;">
                Your release <strong>{release.get("title", "Untitled Release")}</strong> has passed manual verification and is now cleared for approval.
            </p>
            <div style="background: #111111; border: 1px solid #222222; border-radius: 8px; padding: 20px; margin-bottom: 24px;">
                <p style="color: #6b7280; font-size: 13px; margin: 0 0 8px 0;">Status</p>
                <p style="color: #ffffff; font-size: 14px; margin: 0;">Verification accepted. Your release is back in the approval flow.</p>
            </div>
            <p style="color: #9ca3af; text-align: center; font-size: 13px;">
                We will keep you posted as the release moves through review.
            </p>
        </div>
        """
        await send_notification_email(
            to_email=release_owner["email"],
            subject=subject,
            html=html
        )
        await create_user_notification(
            user_email=release_owner["email"],
            title=f'Verification accepted: {release.get("title", "Your release")}',
            body='Your release passed manual verification and is back in the approval flow.',
            notification_type="verification_accepted",
            link='/music',
            metadata={"release_id": release_id},
        )
    return {"message": "Release verification accepted"}

@api_router.get("/admin/partners")
async def get_partner_applications(request: Request):
    user = await get_current_user(request)
    require_admin_panel_access(user, "partners")
    
    applications = await db.partner_applications.find({}, {"_id": 0}).sort("created_at", -1).to_list(100)
    return [serialize_partner_application(application) for application in applications]

@api_router.post("/admin/partners/{app_id}/approve")
async def approve_partner(app_id: str, request: Request):
    user = await get_current_user(request)
    require_admin_panel_access(user, "partners")
    
    app = await db.partner_applications.find_one({"id": app_id})
    if not app:
        raise HTTPException(status_code=404, detail="Application not found")
    
    approved_plan = app.get("plan_type", "partner")
    user_email = app.get("user_email")
    processed_at = datetime.now(timezone.utc).isoformat()

    if approved_plan == "enterprise":
        await db.partner_applications.update_one(
            {"id": app_id},
            {"$set": {"status": "approved_pending_payment", "approved_at": processed_at, "processed_at": processed_at}},
        )
        if user_email:
            seat_count = int(app.get("seat_count") or len(app.get("seat_contacts") or []) or 0)
            extra_seats = max(seat_count - 10, 0)
            checkout_link = f"{FRONTEND_URL}/onboarding/enterprise?checkout=1&application_id={quote_plus(app_id)}"
            html = f"""
            <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; background: #0a0a0a; padding: 32px; border-radius: 12px;">
                <div style="text-align: center; margin-bottom: 24px;">
                    <div style="display: inline-block; background: #f59e0b; width: 40px; height: 40px; border-radius: 8px; line-height: 40px; color: white; font-weight: bold; font-size: 20px;">R</div>
                </div>
                <h2 style="color: #ffffff; text-align: center; margin: 0 0 8px 0; font-size: 20px;">
                    Your Enterprise Application Is Approved
                </h2>
                <p style="color: #9ca3af; text-align: center; margin: 0 0 24px 0; font-size: 14px;">
                    CAO approved your white-label application. Click below to continue to Stripe and activate your enterprise plan.
                </p>
                <div style="background: #111111; border: 1px solid #222222; border-radius: 8px; padding: 20px; margin-bottom: 24px;">
                    <p style="color: #6b7280; font-size: 13px; margin: 0 0 8px 0;">Seats</p>
                    <p style="color: #ffffff; font-size: 14px; margin: 0;">{seat_count} total seats{f' ({extra_seats} overage)' if extra_seats else ''}</p>
                    <p style="color: #9ca3af; font-size: 13px; margin: 8px 0 0 0;">10 seats are included. Additional seats add $2/month each.</p>
                </div>
                <div style="text-align: center; margin-bottom: 24px;">
                    <a href="{checkout_link}" style="display: inline-block; background: #f59e0b; color: #111111; text-decoration: none; padding: 12px 32px; border-radius: 8px; font-weight: 700; font-size: 14px;">
                        Proceed to Stripe
                    </a>
                </div>
                <p style="color: #9ca3af; text-align: center; font-size: 13px;">
                    This link opens the enterprise application page and unlocks checkout for your approved account.
                </p>
                <p style="color: #6b7280; text-align: center; font-size: 12px; margin-top: 16px;">
                    The Record Base &mdash; White-label service for labels and agencies.
                </p>
            </div>
            """
            await send_notification_email(
                to_email=user_email,
                subject="Enterprise application approved - The Record Base",
                html=html,
            )
        return {"message": "Enterprise application approved and checkout email sent", "email_sent": bool(user_email)}

    await db.partner_applications.update_one({"id": app_id}, {"$set": {"status": "approved", "processed_at": processed_at}})
    await db.users.update_one({"_id": ObjectId(app["user_id"])}, {"$set": {"plan": approved_plan}})

    # Send approval email
    if user_email:
        plan_label = approved_plan.title()
        royalty_line = {
            "partner": "95%",
            "manager": "Collaborative",
            "enterprise": "Custom",
        }.get(approved_plan, "Included")
        delivery_line = {
            "partner": "Priority",
            "manager": "Roster-first workflow",
            "enterprise": "White-glove",
        }.get(approved_plan, "Priority")
        html = f"""
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; background: #0a0a0a; padding: 32px; border-radius: 12px;">
            <div style="text-align: center; margin-bottom: 24px;">
                <div style="display: inline-block; background: #0070f3; width: 40px; height: 40px; border-radius: 8px; line-height: 40px; color: white; font-weight: bold; font-size: 20px;">R</div>
            </div>
            <h2 style="color: #ffffff; text-align: center; margin: 0 0 8px 0; font-size: 20px;">
                Your {plan_label} Plan Is Ready
            </h2>
            <p style="color: #9ca3af; text-align: center; margin: 0 0 24px 0; font-size: 14px;">
                Your application has been approved.
            </p>
            <div style="background: #111111; border: 1px solid #222222; border-radius: 8px; padding: 20px; margin-bottom: 24px;">
                <table style="width: 100%; border-collapse: collapse;">
                    <tr>
                        <td style="color: #6b7280; font-size: 13px; padding: 6px 0;">Plan</td>
                        <td style="color: #0070f3; font-size: 13px; padding: 6px 0; text-align: right; font-weight: 600;">{plan_label}</td>
                    </tr>
                    <tr>
                        <td style="color: #6b7280; font-size: 13px; padding: 6px 0;">Royalties</td>
                        <td style="color: #10b981; font-size: 13px; padding: 6px 0; text-align: right; font-weight: 600;">{royalty_line}</td>
                    </tr>
                    <tr>
                        <td style="color: #6b7280; font-size: 13px; padding: 6px 0;">Delivery</td>
                        <td style="color: #ffffff; font-size: 13px; padding: 6px 0; text-align: right;">{delivery_line}</td>
                    </tr>
                    <tr>
                        <td style="color: #6b7280; font-size: 13px; padding: 6px 0;">Store Mapping</td>
                        <td style="color: #ffffff; font-size: 13px; padding: 6px 0; text-align: right;">{ "Spotify + Apple" if approved_plan == "partner" else "Tailored onboarding" }</td>
                    </tr>
                </table>
            </div>
            <p style="color: #9ca3af; text-align: center; font-size: 13px;">
                Log in to your dashboard to start using your new plan features.
            </p>
            <p style="color: #6b7280; text-align: center; font-size: 12px; margin-top: 16px;">
                The Record Base &mdash; Your music, your brand, everywhere.
            </p>
        </div>
        """
        await send_notification_email(to_email=user_email, subject=f"You're in! {plan_label} Plan Approved - The Record Base", html=html)
    
    return {"message": f"{approved_plan.title()} inquiry approved", "email_sent": bool(user_email)}

@api_router.post("/admin/partners/{app_id}/reject")
async def reject_partner(app_id: str, request: Request):
    user = await get_current_user(request)
    require_admin_panel_access(user, "partners")
    
    app = await db.partner_applications.find_one({"id": app_id})
    if not app:
        raise HTTPException(status_code=404, detail="Application not found")
    
    await db.partner_applications.update_one({"id": app_id}, {"$set": {"status": "rejected", "processed_at": datetime.now(timezone.utc).isoformat()}})
    
    # Send rejection email
    user_email = app.get("user_email")
    if user_email:
        plan_label = app.get("plan_type", "partner").title()
        html = f"""
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; background: #0a0a0a; padding: 32px; border-radius: 12px;">
            <div style="text-align: center; margin-bottom: 24px;">
                <div style="display: inline-block; background: #0070f3; width: 40px; height: 40px; border-radius: 8px; line-height: 40px; color: white; font-weight: bold; font-size: 20px;">R</div>
            </div>
            <h2 style="color: #ffffff; text-align: center; margin: 0 0 8px 0; font-size: 20px;">
                {plan_label} Inquiry Update
            </h2>
            <p style="color: #9ca3af; text-align: center; margin: 0 0 24px 0; font-size: 14px;">
                Unfortunately, your request was not approved at this time. You can continue using your current plan and reach back out in the future.
            </p>
            <p style="color: #6b7280; text-align: center; font-size: 12px; margin-top: 16px;">
                The Record Base
            </p>
        </div>
        """
        await send_notification_email(to_email=user_email, subject=f"{plan_label} Inquiry Update - The Record Base", html=html)
    
    return {"message": "Inquiry rejected", "email_sent": bool(user_email)}

@api_router.get("/admin/tickets")
async def get_admin_tickets(request: Request):
    user = await get_current_user(request)
    require_admin_panel_access(user, "tickets")
    
    tickets = await db.tickets.find({}, {"_id": 0}).sort("updated_at", -1).to_list(100)
    serialized = []
    for ticket in tickets:
        messages = await get_ticket_thread(ticket)
        serialized.append(serialize_ticket(ticket, messages))
    return serialized


@api_router.get("/admin/tickets/summary")
async def get_admin_ticket_summary(request: Request):
    user = await get_current_user(request)
    require_admin_panel_access(user, "tickets")

    waiting_on_admin = await db.tickets.count_documents({"status": "waiting_on_admin"})
    open_total = await db.tickets.count_documents({"status": {"$ne": "resolved"}})
    return {
        "waiting_on_admin": waiting_on_admin,
        "open_total": open_total,
    }

@api_router.patch("/admin/tickets/{ticket_id}")
async def update_ticket(ticket_id: str, request: Request, status: str = Query(...)):
    user = await get_current_user(request)
    require_admin_panel_access(user, "tickets")

    allowed_statuses = {"open", "waiting_on_user", "waiting_on_admin", "resolved"}
    if status not in allowed_statuses:
        raise HTTPException(status_code=400, detail="Invalid ticket status")

    ticket = await db.tickets.find_one({"id": ticket_id})
    if not ticket:
        raise HTTPException(status_code=404, detail="Ticket not found")
    status_history = _append_ticket_status_event(
        list(ticket.get("status_history") or []),
        event_type="status_change",
        status=status,
        actor=user,
        note=f"Ticket marked {status.replace('_', ' ')}",
    )
    await db.tickets.update_one(
        {"id": ticket_id},
        {"$set": {"status": status, "handled_by": user["_id"], "updated_at": datetime.now(timezone.utc).isoformat(), "status_history": status_history}}
    )
    return {"message": "Ticket updated"}

# Admin Users Management
@api_router.get("/admin/users")
async def get_all_users(request: Request):
    user = await get_current_user(request)
    require_admin_panel_access(user, "users")
    
    users_cursor = await db.users.find({}, {"password_hash": 0}).sort("created_at", -1).to_list(500)
    users_list = []
    for u in users_cursor:
        subscription = await get_active_paid_subscription(u)
        u["active_paid_plan"] = subscription.get("plan") if subscription else None
        u["has_paid_subscription"] = bool(subscription)
        u["subscription_expires_at"] = subscription.get("expires_at") if subscription else None
        u["id"] = str(u.pop("_id"))
        users_list.append(u)
    return users_list


@api_router.get("/admin/compliance")
async def get_compliance_queue(request: Request):
    user = await get_current_user(request)
    require_admin_panel_access(user, "compliance")

    candidates = await db.users.find(
        {
            "$or": [
                {"compliance_document_path": {"$exists": True, "$ne": ""}},
                {"w9_document_path": {"$exists": True, "$ne": ""}},
                {"w9_uploaded": True},
            ]
        },
        {"password_hash": 0},
    ).sort("created_at", -1).to_list(500)

    items = []
    for item in candidates:
        item_id = item.pop("_id", None)
        items.append({
            "id": str(item_id) if item_id else None,
            "name": item.get("name"),
            "email": item.get("email"),
            "role": item.get("role"),
            "plan": item.get("plan"),
            "compliance_status": get_compliance_status(item),
            "compliance_document_path": item.get("compliance_document_path") or item.get("w9_document_path"),
            "compliance_uploaded_at": item.get("w9_uploaded_at"),
            "updated_at": item.get("updated_at"),
        })
    return items


async def _download_owner_only_compliance_document(user_id: str, request: Request):
    await require_owner_vault_file_access(request)

    try:
        target_object_id = ObjectId(user_id)
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid user id")

    target = await db.users.find_one({"_id": target_object_id})
    if not target:
        raise HTTPException(status_code=404, detail="User not found")

    doc_path = resolve_compliance_document_path(target)
    if not doc_path or not doc_path.exists():
        raise HTTPException(status_code=404, detail="Compliance document not found")

    raw_contents = doc_path.read_bytes()
    if is_encrypted_compliance_document(raw_contents):
        try:
            raw_contents = decrypt_compliance_document(raw_contents)
        except Exception as exc:
            raise HTTPException(status_code=500, detail="Failed to decrypt compliance document") from exc

    suffix = Path(doc_path.name.removesuffix(".enc")).suffix.lower()
    media_type = {
        ".pdf": "application/pdf",
        ".jpg": "image/jpeg",
        ".jpeg": "image/jpeg",
        ".png": "image/png",
    }.get(suffix, "application/octet-stream")
    filename = doc_path.name.removesuffix(".enc")
    headers = {"Content-Disposition": f'inline; filename="{filename}"'}
    return Response(content=raw_contents, media_type=media_type, headers=headers)


@api_router.get("/admin/compliance/{user_id}/document")
async def download_compliance_document(user_id: str, request: Request):
    return await _download_owner_only_compliance_document(user_id, request)


@api_router.get("/admin/owner-vault/{user_id}/document")
async def download_owner_vault_document(user_id: str, request: Request):
    return await _download_owner_only_compliance_document(user_id, request)


@api_router.post("/admin/compliance/{user_id}/verify")
async def verifyTaxForm(user_id: str, request: Request):
    admin = await get_current_user(request)
    require_admin_panel_access(admin, "compliance")

    try:
        target_object_id = ObjectId(user_id)
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid user id")

    target = await db.users.find_one({"_id": target_object_id})
    if not target:
        raise HTTPException(status_code=404, detail="User not found")
    if not resolve_compliance_document_path(target):
        raise HTTPException(status_code=400, detail="No compliance file has been uploaded for this user")

    now_dt = datetime.now(timezone.utc)
    now = now_dt.isoformat()
    await db.users.update_one(
        {"_id": target_object_id},
        {
            "$set": {
                "compliance_status": "VERIFIED",
                "w9_verified": True,
                "compliance_verified_at": now,
                "updated_at": now,
            }
        },
    )
    await log_compliance_event(
        admin_user=admin,
        artist_user=target,
        action="verified",
        occurred_at=now_dt,
    )
    await log_audit_event(
        actor_user=admin,
        action="authorized",
        subject=f"Compliance {target.get('name') or target.get('email')}",
        note="Verified tax form",
        department="Compliance",
        occurred_at=now_dt,
    )
    return {
        "message": "Compliance status updated",
        "compliance_status": "VERIFIED",
        "verified_at": now,
    }


@api_router.get("/admin/owner-vault")
async def get_owner_vault(request: Request):
    await require_owner_vault_access(request)

    documents = await db.users.find(
        {
            "$or": [
                {"compliance_document_path": {"$exists": True, "$ne": ""}},
                {"w9_document_path": {"$exists": True, "$ne": ""}},
                {"w9_uploaded": True},
                {"w9_verified": True},
                {"compliance_document_removed_at": {"$exists": True, "$ne": None}},
            ]
        },
        {"password_hash": 0},
    ).sort("created_at", -1).to_list(500)

    items = []
    for doc in documents:
        doc_id = doc.pop("_id", None)
        items.append({
            "id": str(doc_id) if doc_id else None,
            "name": doc.get("name"),
            "email": doc.get("email"),
            "role": doc.get("role"),
            "plan": doc.get("plan"),
            "compliance_status": get_compliance_status(doc),
            "compliance_document_path": doc.get("compliance_document_path") or doc.get("w9_document_path"),
            "compliance_uploaded_at": doc.get("w9_uploaded_at"),
            "compliance_document_removed_at": doc.get("compliance_document_removed_at"),
            "updated_at": doc.get("updated_at"),
        })

    return {
        "storage_mode": "local-encrypted",
        "storage_path": str(COMPLIANCE_UPLOAD_DIR),
        "items": items,
    }


@api_router.get("/admin/owner-vault/access")
async def get_owner_vault_access(request: Request):
    user = await get_current_user(request)
    if user.get("role") != "owner":
        raise HTTPException(status_code=403, detail="Owner access required")
    password_hash = await get_owner_vault_password_hash()
    unlocked = False
    access_token = request.cookies.get(OWNER_VAULT_ACCESS_COOKIE)
    if access_token:
        try:
            payload = jwt.decode(access_token, get_jwt_secret(), algorithms=[JWT_ALGORITHM], options={"verify_exp": False})
            unlocked = payload.get("type") == "owner_vault" and bool(payload.get("sub"))
        except jwt.InvalidTokenError:
            unlocked = False
    return {
        "password_configured": bool(password_hash),
        "unlocked": unlocked,
    }


@api_router.get("/admin/owner-vault/file-access")
async def get_owner_vault_file_access(request: Request):
    user = await get_current_user(request)
    if user.get("role") != "owner":
        raise HTTPException(status_code=403, detail="Owner access required")
    password_hash = await get_owner_vault_file_password_hash()
    unlocked = False
    access_token = request.cookies.get(OWNER_VAULT_FILE_ACCESS_COOKIE)
    if access_token:
        try:
            payload = jwt.decode(access_token, get_jwt_secret(), algorithms=[JWT_ALGORITHM], options={"verify_exp": False})
            unlocked = payload.get("type") == "owner_vault_file" and bool(payload.get("sub"))
        except jwt.InvalidTokenError:
            unlocked = False
    return {
        "password_configured": bool(password_hash),
        "unlocked": unlocked,
    }


@api_router.post("/admin/owner-vault/unlock")
async def unlock_owner_vault(payload: OwnerVaultUnlockRequest, response: Response, request: Request):
    user = await get_current_user(request)
    if user.get("role") != "owner":
        raise HTTPException(status_code=403, detail="Owner access required")

    password_hash = await get_owner_vault_password_hash()
    if not password_hash:
        raise HTTPException(status_code=400, detail="Owner vault password has not been set yet")
    if not verify_password(payload.password, password_hash):
        raise HTTPException(status_code=401, detail="Invalid owner vault password")

    access_token = create_owner_vault_token(str(user.get("_id") or ""))
    response.set_cookie(key=OWNER_VAULT_ACCESS_COOKIE, value=access_token, httponly=True, secure=COOKIE_SECURE, samesite="lax", path="/")
    return {
        "message": "Owner vault unlocked",
        "password_configured": True,
        "unlocked": True,
    }


@api_router.post("/admin/owner-vault/file-unlock")
async def unlock_owner_vault_files(payload: OwnerVaultFileUnlockRequest, response: Response, request: Request):
    user = await get_current_user(request)
    if user.get("role") != "owner":
        raise HTTPException(status_code=403, detail="Owner access required")

    vault_access_token = request.cookies.get(OWNER_VAULT_ACCESS_COOKIE)
    if not vault_access_token:
        raise HTTPException(status_code=403, detail="Owner vault password required")
    try:
        vault_payload = jwt.decode(vault_access_token, get_jwt_secret(), algorithms=[JWT_ALGORITHM], options={"verify_exp": False})
    except jwt.InvalidTokenError:
        raise HTTPException(status_code=403, detail="Owner vault password required")
    if vault_payload.get("type") != "owner_vault" or not vault_payload.get("sub"):
        raise HTTPException(status_code=403, detail="Owner vault password required")

    password_hash = await get_owner_vault_file_password_hash()
    if not password_hash:
        raise HTTPException(status_code=400, detail="Owner vault file password has not been set yet")
    if not verify_password(payload.password, password_hash):
        raise HTTPException(status_code=401, detail="Invalid owner vault file password")

    file_access_token = create_owner_vault_file_token(str(user.get("_id") or ""))
    response.set_cookie(key=OWNER_VAULT_FILE_ACCESS_COOKIE, value=file_access_token, httponly=True, secure=COOKIE_SECURE, samesite="lax", path="/")
    return {
        "message": "Owner vault files unlocked",
        "password_configured": True,
        "unlocked": True,
    }


@api_router.post("/admin/owner-vault/file-lock")
async def lock_owner_vault_files(response: Response, request: Request):
    user = await get_current_user(request)
    if user.get("role") != "owner":
        raise HTTPException(status_code=403, detail="Owner access required")

    response.delete_cookie(OWNER_VAULT_FILE_ACCESS_COOKIE, path="/")
    return {
        "message": "Owner vault files locked",
        "unlocked": False,
    }


@api_router.post("/admin/owner-vault/password")
async def set_owner_vault_password(payload: OwnerVaultPasswordUpdate, request: Request):
    user = await get_current_user(request)
    if user.get("role") != "owner":
        raise HTTPException(status_code=403, detail="Owner access required")

    new_password = (payload.new_password or "").strip()
    if len(new_password) < 8:
        raise HTTPException(status_code=400, detail="Owner vault password must be at least 8 characters")

    existing_hash = await get_owner_vault_password_hash()
    current_password = (payload.current_password or "").strip()
    if existing_hash:
        if not current_password:
            raise HTTPException(status_code=400, detail="Current owner vault password is required")
        if not verify_password(current_password, existing_hash):
            raise HTTPException(status_code=401, detail="Invalid current owner vault password")

    now = datetime.now(timezone.utc).isoformat()
    await db.site_settings.update_one(
        {"key": OWNER_VAULT_SETTINGS_KEY},
        {"$set": {
            "key": OWNER_VAULT_SETTINGS_KEY,
            "password_hash": hash_password(new_password),
            "updated_at": now,
            "updated_by": user.get("email"),
        }},
        upsert=True,
    )
    return {
        "message": "Owner vault password saved",
        "password_configured": True,
    }


@api_router.post("/admin/owner-vault/file-password")
async def set_owner_vault_file_password(payload: OwnerVaultFilePasswordUpdate, request: Request):
    user = await get_current_user(request)
    if user.get("role") != "owner":
        raise HTTPException(status_code=403, detail="Owner access required")

    new_password = (payload.new_password or "").strip()
    if len(new_password) < 8:
        raise HTTPException(status_code=400, detail="Owner vault file password must be at least 8 characters")

    existing_hash = await get_owner_vault_file_password_hash()
    current_password = (payload.current_password or "").strip()
    if existing_hash:
        if not current_password:
            raise HTTPException(status_code=400, detail="Current owner vault file password is required")
        if not verify_password(current_password, existing_hash):
            raise HTTPException(status_code=401, detail="Invalid current owner vault file password")

    now = datetime.now(timezone.utc).isoformat()
    await db.site_settings.update_one(
        {"key": OWNER_VAULT_FILE_SETTINGS_KEY},
        {"$set": {
            "key": OWNER_VAULT_FILE_SETTINGS_KEY,
            "password_hash": hash_password(new_password),
            "updated_at": now,
            "updated_by": user.get("email"),
        }},
        upsert=True,
    )
    return {
        "message": "Owner vault file password saved",
        "password_configured": True,
    }


@api_router.delete("/admin/owner-vault/{user_id}/document")
async def delete_owner_vault_document(user_id: str, request: Request):
    user = await require_owner_vault_file_access(request)

    target = await db.users.find_one({"_id": ObjectId(user_id)})
    if not target:
        raise HTTPException(status_code=404, detail="User not found")

    document_path = (target.get("compliance_document_path") or target.get("w9_document_path") or "").strip()
    drive_file_id = get_compliance_drive_file_id(target)

    if drive_file_id:
        _delete_drive_file(drive_file_id)
    elif document_path:
        resolved_path = resolve_compliance_document_path(target)
        if resolved_path and resolved_path.exists():
            try:
                resolved_path.unlink()
            except OSError as exc:
                raise HTTPException(status_code=502, detail="Failed to delete compliance document") from exc

    now = datetime.now(timezone.utc).isoformat()
    update_fields = {
        "compliance_document_path": None,
        "w9_document_path": None,
        "compliance_drive_file_id": None,
        "w9_drive_file_id": None,
        "compliance_drive_folder_id": None,
        "w9_drive_folder_id": None,
        "compliance_drive_file_name": None,
        "compliance_drive_mime_type": None,
        "w9_uploaded": False,
        "w9_uploaded_at": None,
        "compliance_document_removed_at": now,
        "compliance_document_removed_by": user.get("_id"),
        "updated_at": now,
    }
    if target.get("w9_verified"):
        update_fields["compliance_status"] = "VERIFIED"

    await db.users.update_one({"_id": ObjectId(user_id)}, {"$set": update_fields})

    return {
        "message": "Compliance document deleted",
        "compliance_status": "VERIFIED" if target.get("w9_verified") else get_compliance_status({**target, **update_fields}),
        "document_deleted": True,
    }


@api_router.get("/admin/audit-log")
async def get_audit_log(request: Request, limit: int = Query(100, ge=1, le=500)):
    user = await get_current_user(request)
    require_board_access(user)

    logs = await db.audit_logs.find({}, {"_id": 0}).sort("occurred_at", -1).to_list(limit)
    return {
        "items": logs,
        "count": len(logs),
        "seat": get_user_power_context(user),
    }


@api_router.get("/admin/boardroom")
async def get_boardroom_summary(request: Request):
    user = await get_current_user(request)
    require_board_access(user)

    compliance_counts = await db.users.aggregate([
        {
            "$group": {
                "_id": "$compliance_status",
                "count": {"$sum": 1},
            }
        }
    ]).to_list(length=10)
    compliance_map = {str(item["_id"] or "PENDING").upper(): item["count"] for item in compliance_counts}
    total_users = await db.users.count_documents({})
    total_releases = await db.releases.count_documents({})
    total_pending_withdrawals = await db.withdrawals.count_documents({"status": "pending"})
    recent_logs = await db.audit_logs.find({}, {"_id": 0}).sort("occurred_at", -1).to_list(10)

    return {
        "seat": get_user_power_context(user),
        "revenue": {
            "total_users": total_users,
            "total_releases": total_releases,
            "pending_withdrawals": total_pending_withdrawals,
        },
        "compliance": {
            "verified": compliance_map.get("VERIFIED", 0),
            "pending": compliance_map.get("PENDING", 0),
        },
        "tech_health": {
            "status": "operational",
            "note": "Core API reachable",
        },
        "audit_log": recent_logs,
    }


@api_router.post("/admin/boardroom/chromaprint/fetch")
async def fetch_boardroom_chromaprint_catalog(request: Request):
    user = await get_current_user(request)
    require_board_access(user)

    summary = await _backfill_all_chromaprint_catalog_entries(skip_existing=True)
    return {
        "message": "Chromaprint catalog fetch complete",
        **summary,
    }


@api_router.get("/admin/boardroom/chromaprint")
async def get_boardroom_chromaprint_catalog(request: Request, limit: int = Query(50000, ge=1, le=50000)):
    user = await get_current_user(request)
    require_board_access(user)

    entries = await _list_chromaprint_catalog_entries(limit=limit)
    return {
        "items": entries,
        "count": len(entries),
    }


@api_router.post("/admin/boardroom/chromaprint/import/preview")
async def preview_boardroom_chromaprint_import(
    request: Request,
    csv_file: UploadFile = File(...),
    audio_archive: UploadFile = File(...),
):
    user = await get_current_user(request)
    require_board_access(user)

    return await _process_chromaprint_import_package(csv_file, audio_archive, persist_files=False)


@api_router.post("/admin/boardroom/chromaprint/import")
async def import_boardroom_chromaprint_library(
    request: Request,
    csv_file: UploadFile = File(...),
    audio_archive: UploadFile = File(...),
):
    user = await get_current_user(request)
    require_board_access(user)

    return await _process_chromaprint_import_package(csv_file, audio_archive, persist_files=True)


@api_router.get("/admin/marketing/audience-summary")
async def get_marketing_audience_summary(request: Request):
    user = await get_current_user(request)
    require_admin_panel_access(user, "marketing")

    recipients = await get_marketing_broadcast_recipients("all_users")
    total_users = await db.users.count_documents({})
    return {
        "recipient_scope": "all_users",
        "recipient_count": len(recipients),
        "total_users": total_users,
    }


@api_router.post("/admin/marketing/broadcast")
async def send_marketing_broadcast_endpoint(payload: MarketingBroadcastRequest, request: Request):
    user = await get_current_user(request)
    require_admin_panel_access(user, "marketing")

    subject = payload.subject.strip()
    body = payload.body.strip()
    if not subject:
        raise HTTPException(status_code=400, detail="Subject is required")
    if not body:
        raise HTTPException(status_code=400, detail="Message body is required")
    if not is_email_delivery_configured():
        raise HTTPException(status_code=500, detail="Email delivery is not configured")

    result = await send_marketing_broadcast(subject=subject, body=body, recipient_scope=payload.recipient_scope)
    result["sender"] = {
        "user_id": user.get("_id"),
        "email": user.get("email"),
    }
    result["sent_at"] = datetime.now(timezone.utc).isoformat()
    return result

@api_router.patch("/admin/users/{user_id}")
async def update_user(user_id: str, request: Request):
    admin = await get_current_user(request)
    if admin["role"] not in ["owner", "admin"]:
        raise HTTPException(status_code=403, detail="Not authorized")
    
    body = await request.json()
    update_fields = {}
    
    allowed_plans = ["artist", "partner", "manager", "growth", "label", "enterprise"]
    allowed_roles = [
        "label_owner", "label_manager", "artist", "viewer",
        "owner", "coo", "cao", "aceo", "acoo", "cmo", "cto", "cfo", "cro", "cco",
        "admin", "qc_officer", "support_agent"
    ]
    
    # Prevent owner from accidentally downgrading themselves
    if user_id == admin["_id"] and "role" in body and body["role"] != "owner":
        raise HTTPException(status_code=400, detail="Cannot change your own owner role")
    
    if "plan" in body and body["plan"] in allowed_plans:
        update_fields["plan"] = body["plan"]
    if "role" in body and body["role"] in allowed_roles:
        update_fields["role"] = body["role"]
        if "power_level" not in body:
            update_fields["power_level"] = ROLE_POWER_LEVELS.get(body["role"], 0)
        if "seat_title" not in body:
            update_fields["seat_title"] = ROLE_SEAT_TITLES.get(body["role"], body["role"].replace("_", " ").title())
        if "seat_department" not in body:
            update_fields["seat_department"] = ROLE_DEPARTMENTS.get(body["role"], "General")
        if "seat_status" not in body:
            update_fields["seat_status"] = SEAT_STATUS_ACTIVE
    if "team_access_enabled" in body:
        update_fields["team_access_enabled"] = bool(body["team_access_enabled"])
    if "enterprise_portal_enabled" in body:
        update_fields["enterprise_portal_enabled"] = bool(body["enterprise_portal_enabled"])
    if "enterprise_access_enabled" in body:
        update_fields["enterprise_access_enabled"] = bool(body["enterprise_access_enabled"])
    if "enterprise_partner" in body:
        update_fields["enterprise_partner"] = bool(body["enterprise_partner"])
    if "team_seat_limit" in body or "seat_limit" in body or "max_team_seats" in body:
        seat_limit = normalize_seat_limit(body.get("team_seat_limit", body.get("seat_limit", body.get("max_team_seats"))))
        update_fields["team_seat_limit"] = seat_limit
        update_fields["seat_limit"] = seat_limit
        update_fields["max_team_seats"] = seat_limit
    if "w9_verified" in body:
        update_fields["w9_verified"] = bool(body["w9_verified"])
    if "power_level" in body:
        update_fields["power_level"] = normalize_power_level(body["power_level"])
    if "seat_title" in body:
        update_fields["seat_title"] = (body["seat_title"] or "").strip() or None
    if "seat_department" in body:
        update_fields["seat_department"] = (body["seat_department"] or "").strip() or None
    if "seat_status" in body:
        update_fields["seat_status"] = normalize_seat_status(body["seat_status"])

    if not update_fields:
        raise HTTPException(status_code=400, detail="No valid fields to update")
    
    update_fields["updated_at"] = datetime.now(timezone.utc).isoformat()
    
    result = await db.users.update_one({"_id": ObjectId(user_id)}, {"$set": update_fields})
    if result.matched_count == 0:
        raise HTTPException(status_code=404, detail="User not found")

    updated_user = await db.users.find_one({"_id": ObjectId(user_id)})
    if updated_user:
        await log_audit_event(
            actor_user=admin,
            action="authorized",
            subject=f"User {updated_user.get('name') or updated_user.get('email')}",
            note="Updated user seat and permission settings",
            department="Boardroom",
            occurred_at=datetime.now(timezone.utc),
        )
    
    return {"message": "User updated", "updated_fields": list(update_fields.keys())}


@api_router.post("/admin/users/{user_id}/ban")
async def ban_user(user_id: str, payload: AdminBanUserRequest, request: Request):
    admin = await get_current_user(request)
    if admin["role"] not in ["owner", "admin"]:
        raise HTTPException(status_code=403, detail="Not authorized")

    target = await db.users.find_one({"_id": ObjectId(user_id)})
    if not target:
        raise HTTPException(status_code=404, detail="User not found")
    if target.get("role") == "owner":
        raise HTTPException(status_code=400, detail="Owner accounts cannot be banned")

    duration_days = payload.duration_days
    if duration_days is not None and duration_days <= 0:
        raise HTTPException(status_code=400, detail="Ban duration must be greater than zero")

    now = datetime.now(timezone.utc)
    banned_until = None
    if duration_days is not None:
        banned_until = (now + timedelta(days=duration_days)).isoformat()

    reason = (payload.reason or "").strip() or "Account banned due to a policy or copyright violation review."
    await db.users.update_one(
        {"_id": ObjectId(user_id)},
        {"$set": {
            "banned_at": now.isoformat(),
            "banned_until": banned_until,
            "banned_reason": reason,
            "banned_by": admin["_id"],
            "updated_at": now.isoformat(),
        }},
    )
    return {"message": "User banned", "banned_until": banned_until}


@api_router.post("/admin/users/{user_id}/cancel-subscription")
async def cancel_user_subscription(user_id: str, payload: AdminCancelSubscriptionRequest, request: Request):
    admin = await get_current_user(request)
    if admin["role"] not in ["owner", "admin"]:
        raise HTTPException(status_code=403, detail="Not authorized")

    target = await db.users.find_one({"_id": ObjectId(user_id)})
    if not target:
        raise HTTPException(status_code=404, detail="User not found")

    result = await cancel_paid_subscription_for_user(target, admin, payload.reason)
    return {
        "message": "Subscription canceled and account moved to Artist",
        **result,
    }


@api_router.post("/admin/users/{user_id}/trial-offer")
async def grant_user_trial_offer(user_id: str, payload: AdminTrialOfferRequest, request: Request):
    admin = await get_current_user(request)
    if admin["role"] not in ["owner", "admin"]:
        raise HTTPException(status_code=403, detail="Not authorized")

    target = await db.users.find_one({"_id": ObjectId(user_id)})
    if not target:
        raise HTTPException(status_code=404, detail="User not found")

    result = await grant_trial_offer_for_user(target, admin, plan=payload.plan, days=payload.days)
    return {
        "message": "Trial offer granted",
        **result,
    }


@api_router.post("/admin/users/{user_id}/trial-offer/revoke")
async def revoke_user_trial_offer(user_id: str, payload: AdminTrialOfferRevokeRequest, request: Request):
    admin = await get_current_user(request)
    if admin["role"] not in ["owner", "admin"]:
        raise HTTPException(status_code=403, detail="Not authorized")

    target = await db.users.find_one({"_id": ObjectId(user_id)})
    if not target:
        raise HTTPException(status_code=404, detail="User not found")

    result = await revoke_trial_offer_for_user(target, admin, payload.reason)
    return {
        "message": "Trial offer revoked",
        **result,
    }


@api_router.post("/admin/users/{user_id}/unban")
async def unban_user(user_id: str, request: Request):
    admin = await get_current_user(request)
    if admin["role"] not in ["owner", "admin"]:
        raise HTTPException(status_code=403, detail="Not authorized")

    target = await db.users.find_one({"_id": ObjectId(user_id)})
    if not target:
        raise HTTPException(status_code=404, detail="User not found")

    await db.users.update_one(
        {"_id": ObjectId(user_id)},
        {"$set": {
            "banned_at": None,
            "banned_until": None,
            "banned_reason": None,
            "banned_by": None,
            "updated_at": datetime.now(timezone.utc).isoformat(),
        }},
    )
    return {"message": "User unbanned"}

# CSV Export (Too Lost)
@api_router.get("/admin/export/pending-count")
async def export_pending_count(request: Request):
    user = await get_current_user(request)
    require_admin_panel_access(user, "export")
    count = await db.releases.count_documents({"status": "approved", "is_exported": {"$ne": True}})
    return {"pending_count": count}


@api_router.get("/admin/export/pending")
async def export_pending_releases(request: Request):
    user = await get_current_user(request)
    require_admin_panel_access(user, "export")

    releases = await db.releases.find(
        {"status": "approved", "is_exported": {"$ne": True}}
    ).sort("created_at", 1).to_list(500)
    owner_ids = [release.get("user_id") for release in releases if release.get("user_id")]
    owners = []
    for owner_id in owner_ids:
        try:
            owner_key = owner_id if isinstance(owner_id, ObjectId) else ObjectId(owner_id)
            owner = await db.users.find_one({"_id": owner_key}, {"password_hash": 0})
            if owner:
                owners.append(owner)
        except Exception:
            continue
    owner_map = {str(owner["_id"]): owner for owner in owners if owner}
    serialized = []
    for release in releases:
        item = serialize_release(release)
        owner = owner_map.get(str(release.get("user_id")))
        if owner:
            item["owner"] = {
                "id": str(owner["_id"]),
                "email": owner.get("email"),
                "name": owner.get("name"),
                "w9_verified": is_w9_verified(owner),
            }
        serialized.append(item)
    return serialized


@api_router.post("/admin/releases/{release_id}/mark-distributed")
async def mark_release_distributed(release_id: str, payload: MarkDistributedRequest, request: Request):
    user = await get_current_user(request)
    require_admin_panel_access(user, "export")

    release = await db.releases.find_one({"id": release_id})
    if not release:
        raise HTTPException(status_code=404, detail="Release not found")
    if release.get("moderation_status") == "FLAGGED":
        raise HTTPException(status_code=400, detail=release.get("moderation_reason") or "Flagged releases cannot be distributed.")
    if release.get("moderation_status") != "CLEARED":
        raise HTTPException(status_code=400, detail="Release moderation has not cleared yet.")
    owner = None
    if release.get("user_id"):
        try:
            owner_key = release.get("user_id") if isinstance(release.get("user_id"), ObjectId) else ObjectId(release.get("user_id"))
            owner = await db.users.find_one({"_id": owner_key}, {"password_hash": 0})
        except Exception:
            owner = None
    distributed_at = datetime.now(timezone.utc).isoformat()
    update_fields = {
        "status": "distributed",
        "edit_pending_review": False,
        "is_exported": True,
        "exported_at": distributed_at,
        "updated_at": distributed_at,
    }

    upc = (payload.upc or "").strip()
    isrc = (payload.isrc or "").strip()
    if upc == "Not Assigned":
        upc = ""
    if isrc == "Not Assigned":
        isrc = ""
    update_fields["upc"] = sanitize_export_code(upc) or None
    update_fields["isrc"] = sanitize_export_code(isrc) or None

    await db.releases.update_one({"id": release_id}, {"$set": update_fields})
    updated_release = {**release, **update_fields}
    await log_activity_event(
        action="release_marked_distributed",
        message=f'Marked "{release.get("title", "Untitled Release")}" as distributed.',
        actor=user,
        release=updated_release,
        metadata={"status": "distributed"},
    )
    await log_audit_event(
        actor_user=user,
        action="authorized",
        subject=f"Release {release.get('title', 'Untitled Release')}",
        note="Marked as distributed",
        department="Distribution",
        occurred_at=datetime.now(timezone.utc),
    )
    spotify_result = await attempt_spotify_presaves_for_release(updated_release)
    notified_count = await notify_pre_save_signups_release_live(updated_release)
    return {
        "message": "Release marked as distributed",
        "exported_at": distributed_at,
        "spotify_pre_saves": spotify_result,
        "live_notification_count": notified_count,
    }


@api_router.post("/admin/releases/{release_id}/reject-release")
async def reject_release_from_export(release_id: str, payload: RejectReleaseRequest, request: Request):
    user = await get_current_user(request)
    require_admin_panel_access(user, "export")

    release = await db.releases.find_one({"id": release_id})
    if not release:
        raise HTTPException(status_code=404, detail="Release not found")

    reason = (payload.reason or "").strip() or "Rejected by the admin team."
    rejected_at = datetime.now(timezone.utc).isoformat()
    update_fields = {
        "status": "rejected",
        "edit_pending_review": False,
        "rejection_reason": reason,
        "rejected_by": user.get("_id"),
        "rejected_at": rejected_at,
        "updated_at": rejected_at,
    }

    await db.releases.update_one({"id": release_id}, {"$set": update_fields})
    updated_release = {**release, **update_fields}
    await _delete_internal_approved_catalog_entries(release_id)
    await _delete_chromaprint_catalog_entries(release_id)
    await log_activity_event(
        action="release_rejected",
        message=f'Rejected "{release.get("title", "Untitled Release")}".',
        actor=user,
        release=updated_release,
        metadata={"status": "rejected", "reason": reason},
    )
    await log_audit_event(
        actor_user=user,
        action="authorized",
        subject=f"Release {release.get('title', 'Untitled Release')}",
        note="Rejected release from export queue",
        department="Distribution",
        occurred_at=datetime.now(timezone.utc),
    )

    release_owner = await get_release_owner(release)
    if release_owner and release_owner.get("email"):
        await send_release_rejected_email(
            to_email=release_owner["email"],
            release=release,
            reason=reason,
        )
        await create_user_notification(
            user_email=release_owner["email"],
            title=f'Change requested: {release.get("title", "Your release")}',
            body=reason,
            notification_type="release_rejected",
            link=f'/upload?releaseId={release_id}',
            metadata={"release_id": release_id},
        )

    return {"message": "Release rejected", "rejected_at": rejected_at}


@api_router.post("/admin/releases/{release_id}/mark-store-rejected")
async def mark_release_store_rejected(release_id: str, payload: MarkStoreRejectedRequest, request: Request):
    user = await get_current_user(request)
    require_admin_panel_access(user, "release_manager")

    release = await db.releases.find_one({"id": release_id})
    if not release:
        raise HTTPException(status_code=404, detail="Release not found")

    rejected_at = datetime.now(timezone.utc).isoformat()
    rejection_reason = (payload.reason or "").strip() or "Rejected by stores."
    await db.releases.update_one(
        {"id": release_id},
        {
            "$set": {
                "status": "store_rejected",
                "store_rejection_reason": rejection_reason,
                "store_rejected_at": rejected_at,
                "store_rejected_by": user.get("_id"),
                "updated_at": rejected_at,
            }
        },
    )
    await _delete_internal_approved_catalog_entries(release_id)
    await _delete_chromaprint_catalog_entries(release_id)
    return {"message": "Release marked as rejected by stores", "rejected_at": rejected_at}


@api_router.post("/admin/releases/{release_id}/mark-store-accepted")
async def mark_release_store_accepted(release_id: str, request: Request):
    user = await get_current_user(request)
    require_admin_panel_access(user, "release_manager")

    release = await db.releases.find_one({"id": release_id})
    if not release:
        raise HTTPException(status_code=404, detail="Release not found")
    if release.get("status") != "store_rejected":
        raise HTTPException(status_code=400, detail="Only store-rejected releases can be accepted by stores")

    accepted_at = datetime.now(timezone.utc).isoformat()
    update_fields = {
        "status": "distributed",
        "edit_pending_review": False,
        "is_exported": True,
        "exported_at": release.get("exported_at") or accepted_at,
        "store_rejection_reason": None,
        "store_rejected_at": None,
        "store_rejected_by": None,
        "updated_at": accepted_at,
    }

    await db.releases.update_one({"id": release_id}, {"$set": update_fields})
    updated_release = {**release, **update_fields}
    await log_activity_event(
        action="release_marked_store_accepted",
        message=f'Restored "{release.get("title", "Untitled Release")}" to distributed after store acceptance.',
        actor=user,
        release=updated_release,
        metadata={"status": "distributed"},
    )
    return {"message": "Release marked as accepted by stores", "accepted_at": accepted_at}


@api_router.get("/admin/releases/{release_id}/assets.zip")
async def download_release_assets_zip(release_id: str, request: Request):
    user = await get_current_user(request)
    require_admin_panel_access(user, "export")

    release = await db.releases.find_one({"id": release_id})
    if not release:
        raise HTTPException(status_code=404, detail="Release not found")

    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED) as archive:
        artwork_path = release.get("artwork_path")
        if artwork_path and Path(artwork_path).exists():
            archive.write(artwork_path, arcname=Path(artwork_path).name)

        for track in release.get("tracks", []) or []:
            track_path = track.get("audio_path")
            if track_path and Path(track_path).exists():
                archive.write(track_path, arcname=Path(track_path).name)

    filename = f"{release_id}_assets.zip"
    return Response(
        content=buffer.getvalue(),
        media_type="application/zip",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


async def process_royalty_report_file(file: UploadFile) -> dict:
    content = await file.read()
    try:
        decoded = content.decode("utf-8-sig")
    except UnicodeDecodeError:
        decoded = content.decode("latin-1")

    reader = csv.DictReader(io.StringIO(decoded))
    if not reader.fieldnames:
        raise HTTPException(status_code=400, detail="CSV file is missing headers")

    header_names = {str(name).strip().lower() for name in (reader.fieldnames or []) if str(name).strip()}
    filename_lower = (file.filename or "").strip().lower()
    usage_summary_platform = None
    for platform_key, aliases in [
        ("spotify", ("spotify",)),
        ("deezer", ("deezer",)),
        ("meta", ("meta", "facebook", "instagram")),
        ("tiktok", ("tiktok", "tik tok")),
        ("apple music", ("apple", "apple music", "itunes")),
        ("shazam", ("shazam",)),
    ]:
        if any(alias in filename_lower for alias in aliases):
            usage_summary_platform = platform_key
            break
    is_spotify_stream_export = {"song name", "artist name", "isrc", "streams"}.issubset(header_names) and "net amount" not in header_names and "description" not in header_names
    is_usage_summary_export = bool(usage_summary_platform) or {"song name", "artist name", "isrc"}.issubset(header_names) and (
        "streams" in header_names or "usage total" in header_names or "creations" in header_names or "video views" in header_names
    ) and "net amount" not in header_names and "description" not in header_names
    if is_usage_summary_export and not usage_summary_platform:
        if "usage total" in header_names or "creations" in header_names:
            usage_summary_platform = "meta"
        elif "video views" in header_names:
            usage_summary_platform = "tiktok"
        else:
            usage_summary_platform = "spotify"
    count_field_candidates = {
        "spotify": ("streams", "stream count", "stream_count", "plays", "usage total", "usage_total"),
        "deezer": ("streams", "stream count", "stream_count", "plays", "usage total", "usage_total"),
        "meta": ("usage total", "usage_total", "streams", "creations", "video views", "views", "plays"),
        "tiktok": ("creations", "usage total", "usage_total", "video views", "views", "streams", "plays"),
        "apple music": ("streams", "stream count", "stream_count", "plays", "usage total", "usage_total"),
        "shazam": ("usage total", "usage_total", "shazams", "streams", "plays"),
        "other": ("streams", "stream count", "stream_count", "plays", "usage total", "usage_total", "creations", "video views", "views"),
    }

    releases = await db.releases.find(
        {},
        {
            "_id": 0,
            "id": 1,
            "user_id": 1,
            "title": 1,
            "release_date": 1,
            "upc": 1,
            "isrc": 1,
            "primary_artists": 1,
            "assigned_artist_name": 1,
            "tracks": 1,
            "release_link": 1,
            "smart_link_url": 1,
        },
    ).to_list(5000)

    release_lookup: dict[str, dict] = {}
    releases_by_isrc: dict[str, list[str]] = {}
    releases_by_upc: dict[str, list[str]] = {}
    releases_by_title_artist: dict[tuple[str, str], list[str]] = {}
    releases_by_track_title_artist: dict[tuple[str, str], list[str]] = {}
    for release in releases:
        release_id = release.get("id")
        if not release_id:
            continue
        release_lookup[release_id] = release

        release_isrc = sanitize_export_code(release.get("isrc"))
        if release_isrc:
            releases_by_isrc.setdefault(release_isrc, []).append(release_id)

        release_upc = sanitize_export_code(release.get("upc"))
        if release_upc:
            releases_by_upc.setdefault(release_upc, []).append(release_id)

        release_title = normalize_import_text(release.get("title"))
        release_artist = normalize_import_artist_text(get_release_primary_artist_text(release))
        if release_title and release_artist:
            releases_by_title_artist.setdefault((release_title, release_artist), []).append(release_id)

        for track in release.get("tracks") or []:
            track_title = normalize_import_text(track.get("title"))
            track_artist = release_artist
            if track_title and track_artist:
                releases_by_track_title_artist.setdefault((track_title, track_artist), []).append(release_id)
            track_isrc = sanitize_export_code(track.get("isrc"))
            if track_isrc:
                releases_by_isrc.setdefault(track_isrc, []).append(release_id)

    imported_rows = 0
    matched_rows = 0
    total_amount = 0.0
    total_streams = 0
    estimated_payment = 0.0
    updated_user_ids = set()
    estimated_artist_totals: dict[str, dict[str, Any]] = {}
    platform_breakdown: dict[str, dict[str, Any]] = {}

    def record_estimated_artist(user_id: Any, amount: float, stream_count: int, role: str, source_platform: str) -> None:
        if not user_id:
            return
        user_key = str(user_id)
        bucket = estimated_artist_totals.setdefault(
            user_key,
            {"user_id": user_key, "estimated_income": 0.0, "estimated_streams": 0, "role": role, "source_platforms": set()},
        )
        bucket["estimated_income"] = round(float(bucket["estimated_income"] or 0.0) + float(amount or 0.0), 2)
        bucket["estimated_streams"] = int(bucket["estimated_streams"] or 0) + int(stream_count or 0)
        bucket["role"] = role or bucket.get("role") or "artist"
        bucket["source_platforms"].add(source_platform)

    for row in reader:
        imported_rows += 1
        song_name = get_csv_value(row, "song name", "track title", "title", "release title")
        artist_name = get_csv_value(row, "artist name", "primary artist", "artist", "artists")
        amount_raw = get_csv_value(row, "net amount", "net_amount", "amount", "royalty_amount", "earnings")
        if amount_raw in {None, ""}:
            amount = 0.0
        else:
            try:
                amount = float(amount_raw)
            except (TypeError, ValueError):
                amount = 0.0

        row_platform = usage_summary_platform or "other"
        description = get_csv_value(row, "description", "memo")
        if description:
            description_lower = description.lower()
            if "spotify" in description_lower:
                row_platform = "spotify"
            elif "apple music" in description_lower or "apple" in description_lower:
                row_platform = "apple music"
            elif "deezer" in description_lower:
                row_platform = "deezer"
            elif "tiktok" in description_lower or "tik tok" in description_lower:
                row_platform = "tiktok"
            elif "meta" in description_lower or "facebook" in description_lower or "instagram" in description_lower:
                row_platform = "meta"
            elif "shazam" in description_lower:
                row_platform = "shazam"

        stream_count_raw = get_csv_value(row, *count_field_candidates.get(row_platform, count_field_candidates["other"]))
        try:
            stream_count = int(float(stream_count_raw)) if stream_count_raw not in {None, ""} else 1
        except (TypeError, ValueError):
            stream_count = 1
        if stream_count <= 0:
            stream_count = 1

        isrc = sanitize_export_code(get_csv_value(row, "isrc", "track_isrc"))
        upc = sanitize_export_code(get_csv_value(row, "upc", "release_upc"))
        period = get_csv_value(row, "period", "statement_period", "month") or "Royalty Import"
        if not description:
            description = song_name or f"{period} Royalties"
        description_lower = description.lower()
        platform = row_platform
        if platform == "other":
            if "spotify" in description_lower:
                platform = "spotify"
            elif "apple music" in description_lower or "apple" in description_lower:
                platform = "apple music"

        platform_totals = platform_breakdown.setdefault(platform, {"rows": 0, "amount": 0.0, "streams": 0})
        platform_totals["rows"] = int(platform_totals["rows"]) + 1
        platform_totals["amount"] = round(float(platform_totals["amount"]) + amount, 2)
        platform_totals["streams"] = int(platform_totals.get("streams") or 0) + stream_count

        matched_release_id = None
        if isrc:
            isrc_candidates = list(dict.fromkeys(releases_by_isrc.get(isrc, [])))
            if len(isrc_candidates) == 1:
                matched_release_id = isrc_candidates[0]
        if not matched_release_id and upc:
            upc_candidates = list(dict.fromkeys(releases_by_upc.get(upc, [])))
            if len(upc_candidates) == 1:
                matched_release_id = upc_candidates[0]
        if not matched_release_id and song_name and artist_name:
            row_title = normalize_import_text(song_name)
            row_artist = normalize_import_artist_text(artist_name)
            title_artist_candidates = list(dict.fromkeys(releases_by_title_artist.get((row_title, row_artist), [])))
            if len(title_artist_candidates) == 1:
                matched_release_id = title_artist_candidates[0]
            elif not title_artist_candidates:
                track_candidates = list(dict.fromkeys(releases_by_track_title_artist.get((row_title, row_artist), [])))
                if len(track_candidates) == 1:
                    matched_release_id = track_candidates[0]

        if not matched_release_id and is_spotify_stream_export and song_name and artist_name:
            row_title = normalize_import_text(song_name)
            row_artist = normalize_import_artist_text(artist_name)
            for candidate_release_id, candidate_release in release_lookup.items():
                candidate_title = normalize_import_text(candidate_release.get("title"))
                candidate_artist = normalize_import_artist_text(get_release_primary_artist_text(candidate_release))
                if candidate_title == row_title and candidate_artist and row_artist and candidate_artist == row_artist:
                    matched_release_id = candidate_release_id
                    break

        if not matched_release_id:
            continue

        release = release_lookup.get(matched_release_id)
        if not release:
            release = await db.releases.find_one({"id": matched_release_id})
        if not release:
            continue

        matched_rows += 1
        total_amount += amount
        total_streams += stream_count
        if is_spotify_stream_export or is_usage_summary_export or platform in {"spotify", "deezer", "meta", "tiktok", "apple music", "shazam"}:
            estimated_payment = round(estimated_payment + (stream_count * USAGE_ESTIMATED_STREAM_RATE), 2)
            platform_totals["estimated_payment"] = round(float(platform_totals.get("estimated_payment") or 0.0) + (stream_count * USAGE_ESTIMATED_STREAM_RATE), 2)
            platform_totals["estimated_rate"] = USAGE_ESTIMATED_STREAM_RATE
        elif amount:
            estimated_payment = round(estimated_payment + amount, 2)
            platform_totals["estimated_payment"] = round(float(platform_totals.get("estimated_payment") or 0.0) + amount, 2)
            platform_totals["estimated_rate"] = None
        created_at = datetime.now(timezone.utc).isoformat()
        release_id = release.get("id") or str(release.get("_id") or "")
        release_user_id = release.get("user_id")
        if not release_id:
            continue
        if not release_user_id:
            logger.warning("Skipping royalty import for %s because the release is missing a user_id", release_id)
            continue
        try:
            current_streams = int(float(release.get("streams") or 0) or 0)
        except (TypeError, ValueError):
            current_streams = 0
        try:
            current_revenue = float(release.get("revenue") or 0.0)
        except (TypeError, ValueError):
            current_revenue = 0.0
        await db.releases.update_one(
            {"id": release_id},
            {"$set": {
                "streams": current_streams + stream_count,
                "revenue": round(current_revenue + amount, 2),
                "updated_at": created_at,
            }},
        )
        collaborator_splits = release.get("collaborator_splits", [])
        owner_amount = round(amount * (get_owner_split_percent(release) / 100.0), 2)
        distributed_total = owner_amount
        usage_estimated_total = round(stream_count * USAGE_ESTIMATED_STREAM_RATE, 2) if (is_spotify_stream_export or is_usage_summary_export) else 0.0
        estimated_owner_amount = round(usage_estimated_total * (get_owner_split_percent(release) / 100.0), 2) if usage_estimated_total else 0.0

        if owner_amount:
            await db.users.update_one(
                {"_id": ObjectId(release_user_id)},
                {"$inc": {"wallet_balance": owner_amount, "bank_balance": owner_amount}}
            )
            updated_user_ids.add(str(release_user_id))
            await create_transaction_entry(
                user_id=release_user_id,
                release_id=release_id,
                amount=owner_amount,
                source=period,
                entry_type="Credit",
                description=description,
                created_at=created_at,
                extra={
                    "gross_amount": amount,
                    "stream_count": stream_count,
                    "period": period,
                    "source_platform": platform,
                    "upc": upc or None,
                    "isrc": isrc or None,
                    "split_role": "owner",
                },
            )

        if estimated_owner_amount:
            record_estimated_artist(release_user_id, estimated_owner_amount, stream_count, "owner", platform)
            await create_transaction_entry(
                user_id=release_user_id,
                release_id=release_id,
                amount=0.0,
                source=period,
                entry_type="Estimate",
                description=f"Estimated usage payout for {description}",
                created_at=created_at,
                extra={
                    "estimated_amount": estimated_owner_amount,
                    "estimated_gross_amount": usage_estimated_total,
                    "stream_count": stream_count,
                    "period": period,
                    "source_platform": platform,
                    "upc": upc or None,
                    "isrc": isrc or None,
                    "split_role": "owner",
                },
            )

        for index, split in enumerate(collaborator_splits):
            collaborator_amount = round(amount * (float(split.get("share_percent", 0) or 0) / 100.0), 2)
            if index == len(collaborator_splits) - 1:
                collaborator_amount = round(amount - distributed_total, 2)
            distributed_total = round(distributed_total + collaborator_amount, 2)
            if collaborator_amount <= 0:
                continue

            collaborator_user = await db.users.find_one({"email": normalize_split_email(split.get("email"))})
            if not collaborator_user:
                continue

            await db.users.update_one(
                {"_id": collaborator_user["_id"]},
                {"$inc": {"wallet_balance": collaborator_amount, "bank_balance": collaborator_amount}}
            )
            updated_user_ids.add(str(collaborator_user["_id"]))
            await create_transaction_entry(
                user_id=collaborator_user["_id"],
                release_id=release_id,
                amount=collaborator_amount,
                source=period,
                entry_type="Credit",
                description=f"{description} (Split from {', '.join(extract_artist_names(release)) or release.get('title', 'release')})",
                created_at=created_at,
                extra={
                    "gross_amount": amount,
                    "stream_count": stream_count,
                    "period": period,
                    "source_platform": platform,
                    "upc": upc or None,
                    "isrc": isrc or None,
                    "split_role": "collaborator",
                    "split_email": normalize_split_email(split.get("email")),
                },
            )

            if usage_estimated_total:
                collaborator_estimated_amount = round(usage_estimated_total * (float(split.get("share_percent", 0) or 0) / 100.0), 2)
                if collaborator_estimated_amount > 0:
                    record_estimated_artist(collaborator_user["_id"], collaborator_estimated_amount, stream_count, "collaborator", platform)
                    await create_transaction_entry(
                        user_id=collaborator_user["_id"],
                        release_id=release_id,
                        amount=0.0,
                        source=period,
                        entry_type="Estimate",
                        description=f"Estimated usage payout for {description} (Split from {', '.join(extract_artist_names(release)) or release.get('title', 'release')})",
                        created_at=created_at,
                        extra={
                            "estimated_amount": collaborator_estimated_amount,
                            "estimated_gross_amount": usage_estimated_total,
                            "stream_count": stream_count,
                            "period": period,
                            "source_platform": platform,
                            "upc": upc or None,
                            "isrc": isrc or None,
                            "split_role": "collaborator",
                            "split_email": normalize_split_email(split.get("email")),
                        },
                    )

    estimated_artist_breakdown = []
    estimated_user_ids = []
    for user_key in estimated_artist_totals.keys():
        try:
            estimated_user_ids.append(ObjectId(user_key))
        except Exception:
            continue
    estimated_users: dict[str, dict] = {}
    if estimated_user_ids:
        user_docs = await db.users.find(
            {"_id": {"$in": estimated_user_ids}},
            {"_id": 1, "name": 1, "email": 1, "artist_name": 1, "role": 1},
        ).to_list(len(estimated_user_ids))
        estimated_users = {str(doc["_id"]): doc for doc in user_docs}

    for user_key, bucket in estimated_artist_totals.items():
        user_doc = estimated_users.get(user_key, {})
        estimated_artist_breakdown.append({
            "user_id": user_key,
            "name": user_doc.get("artist_name") or user_doc.get("name") or user_doc.get("email") or bucket.get("role") or "Unknown artist",
            "email": user_doc.get("email"),
            "role": user_doc.get("role") or bucket.get("role") or "artist",
            "estimated_income": round(float(bucket.get("estimated_income") or 0.0), 2),
            "estimated_streams": int(bucket.get("estimated_streams") or 0),
            "source_platforms": sorted(bucket.get("source_platforms") or []),
        })
    estimated_artist_breakdown.sort(key=lambda item: (-float(item.get("estimated_income") or 0.0), item.get("name", "").lower()))

    return {
        "message": "Royalty import completed",
        "imported_rows": imported_rows,
        "matched_rows": matched_rows,
        "total_amount": round(total_amount, 2),
        "total_streams": total_streams,
        "estimated_payment": round(estimated_payment, 2),
        "estimated_stream_rate": USAGE_ESTIMATED_STREAM_RATE if (is_spotify_stream_export or is_usage_summary_export) else None,
        "users_updated": len(updated_user_ids),
        "platform_breakdown": platform_breakdown,
        "estimated_artist_breakdown": estimated_artist_breakdown,
        "source_format": f"usage_summary_{usage_summary_platform}" if is_usage_summary_export else ("spotify_stream_export" if is_spotify_stream_export else "royalty_statement"),
    }


@api_router.post("/admin/import-royalties")
async def import_royalties_csv(request: Request, file: UploadFile = File(...)):
    user = await get_current_user(request)
    require_admin_panel_access(user, "bank")
    return await process_royalty_report_file(file)


@api_router.post("/admin/upload-report")
async def upload_distributor_report(request: Request, file: UploadFile = File(...)):
    user = await get_current_user(request)
    require_admin_panel_access(user, "bank")
    return await process_royalty_report_file(file)


@api_router.post("/admin/boardroom/royalties/import")
async def upload_boardroom_royalty_report(request: Request, file: UploadFile = File(...)):
    user = await get_current_user(request)
    require_board_access(user)
    return await process_royalty_report_file(file)


@api_router.get("/admin/upload-report/sample")
async def download_sample_royalty_report(request: Request):
    user = await get_current_user(request)
    require_admin_panel_access(user, "bank")

    if not ROYALTY_REPORT_SAMPLE_PATH.exists():
        raise HTTPException(status_code=404, detail="Sample royalty report not found")

    return FileResponse(
        ROYALTY_REPORT_SAMPLE_PATH,
        media_type="text/csv",
        filename=ROYALTY_REPORT_SAMPLE_PATH.name,
    )


@api_router.get("/admin/boardroom/royalties/sample")
async def download_boardroom_sample_royalty_report(request: Request):
    user = await get_current_user(request)
    require_board_access(user)

    if not ROYALTY_REPORT_SAMPLE_PATH.exists():
        raise HTTPException(status_code=404, detail="Sample royalty report not found")

    return FileResponse(
        ROYALTY_REPORT_SAMPLE_PATH,
        media_type="text/csv",
        filename=ROYALTY_REPORT_SAMPLE_PATH.name,
    )


@api_router.get("/admin/bank/summary")
async def get_admin_bank_summary(request: Request):
    user = await get_current_user(request)
    require_admin_panel_access(user, "bank")

    pending_withdrawals = await db.withdrawals.find({"status": "pending"}, {"_id": 0}).sort("created_at", -1).to_list(100)
    total_funds = await db.users.aggregate([
        {"$project": {"effective_balance": {"$ifNull": ["$bank_balance", "$wallet_balance"]}}},
        {"$group": {"_id": None, "total": {"$sum": "$effective_balance"}}}
    ]).to_list(1)
    adjustable_users = await db.users.find(
        {"role": {"$nin": list(INTERNAL_ROLES)}},
        {"password_hash": 0},
    ).sort("created_at", -1).to_list(500)
    for adjustable_user in adjustable_users:
        adjustable_user["id"] = str(adjustable_user.pop("_id"))
    return {
        "pending_withdrawals": pending_withdrawals,
        "pending_count": len(pending_withdrawals),
        "total_platform_balance": round(float((total_funds[0] if total_funds else {}).get("total", 0) or 0), 2),
        "adjustable_users": adjustable_users,
    }


@api_router.post("/admin/withdrawals/{withdrawal_id}/complete")
async def complete_withdrawal(withdrawal_id: str, request: Request):
    user = await get_current_user(request)
    require_admin_panel_access(user, "bank")

    withdrawal = await db.withdrawals.find_one({"id": withdrawal_id})
    if not withdrawal:
        raise HTTPException(status_code=404, detail="Withdrawal not found")
    if withdrawal.get("status") != "pending":
        raise HTTPException(status_code=400, detail="Withdrawal has already been processed")

    completed_at = datetime.now(timezone.utc).isoformat()
    amount = round(float(withdrawal.get("amount", 0) or 0), 2)
    await db.withdrawals.update_one(
        {"id": withdrawal_id},
        {
            "$set": {
                "status": "completed",
                "completed_at": completed_at,
                "completed_by": user.get("email") or user.get("name") or "admin",
            }
        },
    )
    await log_audit_event(
        actor_user=user,
        action="authorized",
        subject=f"Withdrawal {withdrawal_id}",
        note="Completed payout batch",
        department="Finance",
        occurred_at=datetime.now(timezone.utc),
    )

    withdrawal_transaction_query = {
        "user_id": withdrawal["user_id"],
        "source": "Payout Request",
        "type": "Withdrawal",
        "status": "pending",
        "amount": -abs(amount),
    }
    await db.transactions.update_many(withdrawal_transaction_query, {"$set": {"status": "completed"}})
    await db.transaction_history.update_many(withdrawal_transaction_query, {"$set": {"status": "completed"}})

    await send_payout_completed_email(
        to_email=withdrawal.get("user_email") or "",
        user_name=withdrawal.get("user_name"),
        amount=amount,
        payment_method=withdrawal.get("payment_method") or "Manual payout",
    )
    await create_user_notification(
        user_id=withdrawal.get("user_id"),
        user_email=withdrawal.get("user_email"),
        title="Payout completed",
        body=f'${amount:.2f} was marked paid via {withdrawal.get("payment_method") or "manual payout"}.',
        notification_type="payout_completed",
        link='/bank',
        metadata={"withdrawal_id": withdrawal_id, "amount": amount},
    )

    return {"message": "Withdrawal marked as completed"}

@api_router.get("/admin/export/csv")
async def export_csv(request: Request):
    user = await get_current_user(request)
    require_admin_panel_access(user, "export")
    
    # Only pull approved, non-exported releases
    releases = await db.releases.find(
        {"status": "approved", "is_exported": {"$ne": True}}
    ).to_list(1000)
    
    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow([
        "title", "primary_artists", "featured_artists", "genre", "language",
        "release_date", "upc", "isrc", "label_name", "p_line", "c_line",
        "spotify_uri", "apple_uri", "is_new_artist", "is_explicit",
        "audio_url", "artwork_url",
        "instagram_handle", "artist_socials"
    ])
    
    release_ids = []
    for r in releases:
        release_ids.append(r.get("id"))
        is_new = r.get("is_new_artist", False)
        
        # Build per-artist socials string
        artist_socials_parts = []
        instagram_handles = []
        for a in r.get("primary_artists_full", []):
            name = a.get("name", "")
            ig = a.get("instagram", "")
            tt = a.get("tiktok", "")
            if ig:
                instagram_handles.append(ig)
            if ig or tt:
                artist_socials_parts.append(f"{name}(IG:{ig}|TT:{tt})")
        for a in r.get("featured_artists_full", []):
            name = a.get("name", "")
            ig = a.get("instagram", "")
            tt = a.get("tiktok", "")
            if ig:
                instagram_handles.append(ig)
            if ig or tt:
                artist_socials_parts.append(f"{name}(IG:{ig}|TT:{tt})")

        if not instagram_handles and r.get("instagram_handle"):
            instagram_handles.append(r["instagram_handle"])

        label_name = r.get("label_name") or "The Record Base"
        explicit_value = "YES" if (r.get("is_explicit") or r.get("explicit", False)) else "NO"
        upc_value = sanitize_export_code(r.get("upc"))
        isrc_value = sanitize_export_code(r.get("isrc"))
        
        writer.writerow([
            r.get("title", ""),
            ", ".join(r.get("primary_artists", [])),
            ", ".join(r.get("featured_artists", [])),
            r.get("genre", ""),
            r.get("language", ""),
            r.get("release_date", ""),
            upc_value,
            isrc_value,
            label_name,
            r.get("p_line", f"℗ {datetime.now().year} {label_name}"),
            r.get("c_line", f"© {datetime.now().year} {label_name}"),
            "" if is_new else r.get("spotify_uri", "") or "",
            "" if is_new else r.get("apple_uri", "") or "",
            "YES" if is_new else "NO",
            explicit_value,
            build_export_audio_url(r),
            build_export_artwork_url(r),
            ", ".join(dict.fromkeys(filter(None, instagram_handles))),
            "; ".join(artist_socials_parts)
        ])
    
    # Stamp exported releases
    if release_ids:
        await db.releases.update_many(
            {"id": {"$in": release_ids}},
            {"$set": {"is_exported": True, "exported_at": datetime.now(timezone.utc).isoformat()}}
        )
    
    output.seek(0)
    return Response(
        content=output.getvalue(),
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=too_lost_export.csv"}
    )


@api_router.post("/enterprise/catalog/import-too-lost")
async def import_too_lost_catalog(request: Request, file: UploadFile = File(...)):
    user = await get_current_user(request)
    if not has_enterprise_portal_access(user):
        raise HTTPException(status_code=403, detail="Enterprise portal access is required")

    content = await file.read()
    try:
        decoded = content.decode("utf-8-sig")
    except UnicodeDecodeError:
        decoded = content.decode("latin-1")

    reader = csv.DictReader(io.StringIO(decoded))
    if not reader.fieldnames:
        raise HTTPException(status_code=400, detail="CSV file is missing headers")

    releases = await db.releases.find(
        get_release_scope_query(user),
        {
            "_id": 0,
            "id": 1,
            "title": 1,
            "release_date": 1,
            "upc": 1,
            "isrc": 1,
            "primary_artists": 1,
            "assigned_artist_name": 1,
            "label_name": 1,
            "tracks": 1,
            "updated_at": 1,
        },
    ).to_list(5000)

    releases_by_upc: dict[str, list[str]] = {}
    releases_by_signature: dict[tuple[str, str, str], list[str]] = {}
    releases_by_loose_signature: dict[tuple[str, str], list[str]] = {}
    release_lookup: dict[str, dict] = {}
    for release in releases:
        release_id = release.get("id")
        if not release_id:
            continue
        release_lookup[release_id] = release

        release_upc = sanitize_export_code(release.get("upc"))
        if release_upc:
            releases_by_upc.setdefault(release_upc, []).append(release_id)

        signature = build_import_release_signature(release)
        releases_by_signature.setdefault(signature, []).append(release_id)
        releases_by_loose_signature.setdefault(signature[:2], []).append(release_id)

    rows_processed = 0
    rows_matched = 0
    rows_unmatched = 0
    grouped_rows: dict[str, list[dict]] = {}
    skipped_rows: list[dict] = []

    for row_index, row in enumerate(reader, start=1):
        rows_processed += 1
        normalized_row = {
            "row_number": row_index,
            "release_id": get_csv_value(row, "release id"),
            "catalog_number": get_csv_value(row, "catalog number"),
            "release_title": get_csv_value(row, "release title"),
            "primary_artist": get_csv_value(row, "primary artist"),
            "release_date": get_csv_value(row, "release date"),
            "track_title": get_csv_value(row, "track title"),
            "track_version": get_csv_value(row, "track version"),
            "upc": sanitize_export_code(get_csv_value(row, "upc")),
            "isrc": sanitize_export_code(get_csv_value(row, "isrc", "track_isrc")),
        }

        if not any([normalized_row["upc"], normalized_row["isrc"], normalized_row["release_title"], normalized_row["primary_artist"], normalized_row["track_title"]]):
            rows_unmatched += 1
            skipped_rows.append({
                "row_number": row_index,
                "reason": "empty_row",
            })
            continue

        matched_release_id: Optional[str] = None
        matched_reason = ""

        if normalized_row["upc"]:
            upc_candidates = releases_by_upc.get(normalized_row["upc"], [])
            if len(upc_candidates) == 1:
                matched_release_id = upc_candidates[0]
                matched_reason = "upc"
            elif len(upc_candidates) > 1:
                rows_unmatched += 1
                skipped_rows.append({
                    "row_number": row_index,
                    "reason": "ambiguous_upc",
                    "upc": normalized_row["upc"],
                })
                continue

        if not matched_release_id:
            exact_signature = (
                normalize_import_text(normalized_row["release_title"]),
                normalize_import_text(normalized_row["primary_artist"]),
                normalize_import_date(normalized_row["release_date"]),
            )
            exact_candidates = releases_by_signature.get(exact_signature, [])
            if len(exact_candidates) == 1:
                matched_release_id = exact_candidates[0]
                matched_reason = "title_artist_date"
            elif len(exact_candidates) > 1:
                rows_unmatched += 1
                skipped_rows.append({
                    "row_number": row_index,
                    "reason": "ambiguous_title_artist_date",
                    "title": normalized_row["release_title"],
                    "primary_artist": normalized_row["primary_artist"],
                    "release_date": normalized_row["release_date"],
                })
                continue

        if not matched_release_id:
            loose_signature = (
                normalize_import_text(normalized_row["release_title"]),
                normalize_import_text(normalized_row["primary_artist"]),
            )
            loose_candidates = releases_by_loose_signature.get(loose_signature, [])
            if len(loose_candidates) == 1:
                matched_release_id = loose_candidates[0]
                matched_reason = "title_artist"
            elif len(loose_candidates) > 1:
                rows_unmatched += 1
                skipped_rows.append({
                    "row_number": row_index,
                    "reason": "ambiguous_title_artist",
                    "title": normalized_row["release_title"],
                    "primary_artist": normalized_row["primary_artist"],
                })
                continue

        if not matched_release_id:
            rows_unmatched += 1
            skipped_rows.append({
                "row_number": row_index,
                "reason": "no_match",
                "title": normalized_row["release_title"],
                "primary_artist": normalized_row["primary_artist"],
                "upc": normalized_row["upc"] or None,
                "isrc": normalized_row["isrc"] or None,
            })
            continue

        rows_matched += 1
        grouped_rows.setdefault(matched_release_id, []).append({
            **normalized_row,
            "matched_reason": matched_reason,
        })

    updated_releases = []
    total_upc_updates = 0
    total_isrc_updates = 0
    total_track_updates = 0
    now = datetime.now(timezone.utc).isoformat()

    for release_id, rows in grouped_rows.items():
        release = release_lookup.get(release_id)
        if not release:
            continue

        update_fields: dict = {}
        updated_fields: list[str] = []
        current_upc = sanitize_export_code(release.get("upc"))
        current_isrc = sanitize_export_code(release.get("isrc"))
        tracks = copy.deepcopy(release.get("tracks") or [])

        new_upc = next((row.get("upc") for row in rows if row.get("upc")), "")
        if new_upc and new_upc != current_upc:
            update_fields["upc"] = new_upc
            updated_fields.append("upc")
            total_upc_updates += 1

        primary_track_isrc = None
        release_title_signature = normalize_import_text(release.get("title"))
        first_track_signature = build_track_signature(tracks[0]) if tracks else ("", "")

        for row in rows:
            row_isrc = row.get("isrc")
            if not row_isrc:
                continue

            matched_track_index = None
            if tracks:
                if len(tracks) == 1:
                    matched_track_index = 0
                else:
                    row_track_signature = build_import_row_track_signature(row)
                    if row_track_signature[0]:
                        for track_index, track in enumerate(tracks):
                            track_signature = build_track_signature(track)
                            if row_track_signature[0] == track_signature[0] and (
                                not row_track_signature[1] or row_track_signature[1] == track_signature[1]
                            ):
                                matched_track_index = track_index
                                break
                    if matched_track_index is None and row_track_signature[0] and (
                        row_track_signature[0] == release_title_signature or row_track_signature == first_track_signature
                    ):
                        matched_track_index = 0

            if matched_track_index is not None and matched_track_index < len(tracks):
                track_entry = tracks[matched_track_index]
                current_track_isrc = sanitize_export_code(track_entry.get("isrc"))
                if current_track_isrc != row_isrc:
                    track_entry["isrc"] = row_isrc
                    total_track_updates += 1
                    updated_fields.append(f"tracks.{matched_track_index}.isrc")
                if matched_track_index == 0 and not primary_track_isrc:
                    primary_track_isrc = row_isrc
            elif not tracks or len(tracks) <= 1:
                if not primary_track_isrc:
                    primary_track_isrc = row_isrc

        if primary_track_isrc and primary_track_isrc != current_isrc:
            update_fields["isrc"] = primary_track_isrc
            updated_fields.append("isrc")
            total_isrc_updates += 1

        if tracks != (release.get("tracks") or []):
            update_fields["tracks"] = tracks
            updated_fields.append("tracks")

        if update_fields:
            update_fields["updated_at"] = now
            await db.releases.update_one({"id": release_id}, {"$set": update_fields})
            updated_releases.append({
                "release_id": release_id,
                "title": release.get("title"),
                "updated_fields": updated_fields,
                "matched_rows": len(rows),
                "match_source": rows[0].get("matched_reason") or "unknown",
            })

    return {
        "message": "Too Lost catalog sync completed",
        "rows_processed": rows_processed,
        "rows_matched": rows_matched,
        "rows_unmatched": rows_unmatched,
        "releases_matched": len(grouped_rows),
        "releases_updated": len(updated_releases),
        "upc_updates": total_upc_updates,
        "isrc_updates": total_isrc_updates,
        "track_updates": total_track_updates,
        "updated_releases": updated_releases[:25],
        "skipped_rows": skipped_rows[:25],
        "safety_note": "Only UPC, ISRC, track ISRC, and updated_at were touched. Release links, artwork, and workflow status were left unchanged.",
    }


def _split_import_cell(value: Optional[str]) -> List[str]:
    parts = re.split(r"\s*(?:;|\||\n)\s*", (value or "").strip())
    return [part.strip() for part in parts if part and part.strip()]


def _parse_import_boolean(value: Optional[str]) -> Optional[bool]:
    normalized = (value or "").strip().lower()
    if not normalized:
        return None
    if normalized in {"true", "yes", "y", "1", "on"}:
        return True
    if normalized in {"false", "no", "n", "0", "off"}:
        return False
    return None


def _first_import_value(rows: List[dict], *names: str) -> str:
    for row in rows:
        value = get_csv_value(row, *names)
        if value:
            return value
    return ""


def _parse_artist_names_cell(value: Optional[str]) -> List[str]:
    raw = (value or "").strip()
    if not raw:
        return []
    return [item for item in _split_import_cell(raw) if item]


def _parse_credit_entries_cell(value: Optional[str]) -> List[dict]:
    credits = []
    for item in _split_import_cell(value):
        match = re.match(r"^(?P<name>[^:(]+?)(?:\s*[:(]\s*(?P<role>.+?)\s*\)?)?$", item)
        if not match:
            continue
        name = (match.group("name") or "").strip()
        role = (match.group("role") or "").strip()
        if not name:
            continue
        if role:
            credits.append({"name": name, "role": role})
        else:
            credits.append({"name": name})
    return credits


async def _process_song_metadata_import(file: UploadFile, user: dict, *, apply_updates: bool) -> dict:
    filename = (file.filename or "").strip().lower()
    if filename.endswith((".numbers", ".xlsx", ".xls")):
        raise HTTPException(
            status_code=400,
            detail="Please export the spreadsheet as CSV first. This import panel reads row-based CSV exports.",
        )

    content = await file.read()
    if not content.strip():
        raise HTTPException(status_code=400, detail="The uploaded file is empty")

    try:
        decoded = content.decode("utf-8-sig")
    except UnicodeDecodeError:
        decoded = content.decode("latin-1")

    if not decoded.strip():
        raise HTTPException(status_code=400, detail="The uploaded file is empty")

    sample = decoded[:4096]
    try:
        dialect = csv.Sniffer().sniff(sample, delimiters=",\t;|")
    except csv.Error:
        dialect = csv.excel

    reader = csv.DictReader(io.StringIO(decoded), dialect=dialect)
    if not reader.fieldnames:
        raise HTTPException(status_code=400, detail="CSV file is missing headers")

    release_scope_query = {} if user.get("role") in INTERNAL_ROLES else get_release_scope_query(user)
    releases = await db.releases.find(
        release_scope_query,
        {
            "_id": 0,
            "id": 1,
            "catalog_number": 1,
            "title": 1,
            "release_date": 1,
            "release_time": 1,
            "upc": 1,
            "isrc": 1,
            "primary_artists": 1,
            "primary_artists_full": 1,
            "featured_artists": 1,
            "featured_artists_full": 1,
            "genre": 1,
            "language": 1,
            "explicit": 1,
            "is_explicit": 1,
            "sublabel_name": 1,
            "label_name": 1,
            "parent_label_name": 1,
            "p_line": 1,
            "c_line": 1,
            "spotify_uri": 1,
            "apple_uri": 1,
            "assigned_artist_name": 1,
            "assigned_artist_key": 1,
            "internal_notes": 1,
            "tracks": 1,
            "release_link": 1,
            "smart_link_url": 1,
            "updated_at": 1,
        },
    ).to_list(5000)

    releases_by_upc: dict[str, list[str]] = {}
    releases_by_catalog_number: dict[str, list[str]] = {}
    releases_by_link: dict[str, list[str]] = {}
    releases_by_track_id: dict[str, list[tuple[str, int]]] = {}
    releases_by_signature: dict[tuple[str, str, str], list[str]] = {}
    releases_by_loose_signature: dict[tuple[str, str], list[str]] = {}
    releases_by_track_signature: dict[tuple[str, str, str], list[str]] = {}
    release_lookup: dict[str, dict] = {}
    for release in releases:
        release_id = release.get("id")
        if not release_id:
            continue
        release_lookup[release_id] = release

        release_upc = sanitize_export_code(release.get("upc"))
        if release_upc:
            releases_by_upc.setdefault(release_upc, []).append(release_id)

        catalog_number = normalize_import_text(release.get("catalog_number"))
        if catalog_number:
            releases_by_catalog_number.setdefault(catalog_number, []).append(release_id)

        release_link = normalize_import_url(release.get("release_link") or release.get("smart_link_url"))
        if release_link:
            releases_by_link.setdefault(release_link, []).append(release_id)

        signature = build_import_release_signature(release)
        releases_by_signature.setdefault(signature, []).append(release_id)
        releases_by_loose_signature.setdefault(signature[:2], []).append(release_id)

        release_artist_text = normalize_import_artist_text(get_release_primary_artist_text(release))
        release_date = normalize_import_date(release.get("release_date"))
        for track_index, track in enumerate(release.get("tracks") or []):
            track_title = normalize_import_text(track.get("title"))
            if not track_title:
                continue
            track_version = normalize_track_version_text(track.get("version") or track.get("track_version"))
            releases_by_track_signature.setdefault((track_title, release_artist_text, release_date), []).append(release_id)
            if track_version:
                releases_by_track_signature.setdefault((f"{track_title} {track_version}", release_artist_text, release_date), []).append(release_id)

            track_id = str(track.get("id") or track.get("track_id") or track.get("source_id") or "").strip()
            if track_id:
                releases_by_track_id.setdefault(track_id, []).append((release_id, track_index))

        root_track_id = str(release.get("track_id") or release.get("source_id") or "").strip()
        if root_track_id:
            releases_by_track_id.setdefault(root_track_id, []).append((release_id, 0))

    rows_processed = 0
    rows_matched = 0
    rows_unmatched = 0
    grouped_rows: dict[str, list[dict]] = {}
    skipped_rows: list[dict] = []

    for row_index, row in enumerate(reader, start=1):
        rows_processed += 1
        normalized_row = {
            "row_number": row_index,
            "release_id": get_csv_value(row, "release id", "id"),
            "catalog_number": get_csv_value(row, "catalog number", "catalog_number"),
            "release_title": get_csv_value(row, "release title", "song name", "song_title", "title"),
            "primary_artist": get_csv_value(row, "primary artist", "primary artists", "artist name", "artist", "artists"),
            "release_date": get_csv_value(row, "release date", "date"),
            "track_title": get_csv_value(row, "track title", "song title", "title"),
            "track_version": get_csv_value(row, "track version"),
            "track_listing": get_csv_value(row, "track listing", "track number", "track"),
            "track_id": get_csv_value(row, "track id", "track_id", "source id"),
            "upc": sanitize_export_code(get_csv_value(row, "upc", "release upc")),
            "isrc": sanitize_export_code(get_csv_value(row, "isrc", "track_isrc")),
            "release_link": get_csv_value(row, "release link", "release_url", "link"),
        }

        if not any([normalized_row["release_id"], normalized_row["catalog_number"], normalized_row["release_link"], normalized_row["track_id"], normalized_row["upc"], normalized_row["isrc"], normalized_row["release_title"], normalized_row["primary_artist"], normalized_row["track_title"]]):
            rows_unmatched += 1
            skipped_rows.append({
                "row_number": row_index,
                "reason": "empty_row",
            })
            continue

        matched_release_id: Optional[str] = None
        matched_reason = ""

        if normalized_row["release_id"] and normalized_row["release_id"] in release_lookup:
            matched_release_id = normalized_row["release_id"]
            matched_reason = "release_id"

        if not matched_release_id and normalized_row["catalog_number"]:
            catalog_candidates = releases_by_catalog_number.get(normalize_import_text(normalized_row["catalog_number"]), [])
            if len(catalog_candidates) == 1:
                matched_release_id = catalog_candidates[0]
                matched_reason = "catalog_number"
            elif len(catalog_candidates) > 1:
                rows_unmatched += 1
                skipped_rows.append({
                    "row_number": row_index,
                    "reason": "ambiguous_catalog_number",
                    "catalog_number": normalized_row["catalog_number"],
                })
                continue

        if not matched_release_id and normalized_row["release_link"]:
            link_candidates = releases_by_link.get(normalize_import_url(normalized_row["release_link"]), [])
            if len(link_candidates) == 1:
                matched_release_id = link_candidates[0]
                matched_reason = "release_link"
            elif len(link_candidates) > 1:
                rows_unmatched += 1
                skipped_rows.append({
                    "row_number": row_index,
                    "reason": "ambiguous_release_link",
                    "release_link": normalized_row["release_link"],
                })
                continue

        if not matched_release_id and normalized_row["track_id"]:
            track_candidates = releases_by_track_id.get(str(normalized_row["track_id"]).strip(), [])
            unique_release_candidates = list({release_id for release_id, _ in track_candidates})
            if len(unique_release_candidates) == 1:
                matched_release_id = unique_release_candidates[0]
                matched_reason = "track_id"
            elif len(unique_release_candidates) > 1:
                rows_unmatched += 1
                skipped_rows.append({
                    "row_number": row_index,
                    "reason": "ambiguous_track_id",
                    "track_id": normalized_row["track_id"],
                })
                continue

        if not matched_release_id and normalized_row["upc"]:
            upc_candidates = releases_by_upc.get(normalized_row["upc"], [])
            if len(upc_candidates) == 1:
                matched_release_id = upc_candidates[0]
                matched_reason = "upc"
            elif len(upc_candidates) > 1:
                rows_unmatched += 1
                skipped_rows.append({
                    "row_number": row_index,
                    "reason": "ambiguous_upc",
                    "upc": normalized_row["upc"],
                })
                continue

        if not matched_release_id:
            exact_signature = (
                normalize_import_text(normalized_row["release_title"]),
                normalize_import_artist_text(normalized_row["primary_artist"]),
                normalize_import_date(normalized_row["release_date"]),
            )
            exact_candidates = releases_by_signature.get(exact_signature, [])
            if len(exact_candidates) == 1:
                matched_release_id = exact_candidates[0]
                matched_reason = "title_artist_date"
            elif len(exact_candidates) > 1:
                rows_unmatched += 1
                skipped_rows.append({
                    "row_number": row_index,
                    "reason": "ambiguous_title_artist_date",
                    "title": normalized_row["release_title"],
                    "primary_artist": normalized_row["primary_artist"],
                    "release_date": normalized_row["release_date"],
                })
                continue

        if not matched_release_id:
            loose_signature = (
                normalize_import_text(normalized_row["release_title"]),
                normalize_import_artist_text(normalized_row["primary_artist"]),
            )
            loose_candidates = releases_by_loose_signature.get(loose_signature, [])
            if len(loose_candidates) == 1:
                matched_release_id = loose_candidates[0]
                matched_reason = "title_artist"
            elif len(loose_candidates) > 1:
                rows_unmatched += 1
                skipped_rows.append({
                    "row_number": row_index,
                    "reason": "ambiguous_title_artist",
                    "title": normalized_row["release_title"],
                    "primary_artist": normalized_row["primary_artist"],
                })
                continue

        if not matched_release_id and normalized_row["track_title"]:
            row_track_signature = (
                normalize_import_text(normalized_row["track_title"]),
                normalize_import_artist_text(normalized_row["primary_artist"]),
                normalize_import_date(normalized_row["release_date"]),
            )
            track_candidates = releases_by_track_signature.get(row_track_signature, [])
            if len(track_candidates) == 1:
                matched_release_id = track_candidates[0]
                matched_reason = "track_title"
            elif len(track_candidates) > 1:
                rows_unmatched += 1
                skipped_rows.append({
                    "row_number": row_index,
                    "reason": "ambiguous_track_title",
                    "track_title": normalized_row["track_title"],
                    "primary_artist": normalized_row["primary_artist"],
                })
                continue

        if not matched_release_id:
            row_title = normalize_import_text(normalized_row["release_title"] or normalized_row["track_title"])
            row_artist = normalize_import_artist_text(normalized_row["primary_artist"])
            row_date = normalize_import_date(normalized_row["release_date"])
            for candidate_release_id, candidate_release in release_lookup.items():
                candidate_title = normalize_import_text(candidate_release.get("title"))
                candidate_artist = normalize_import_artist_text(get_release_primary_artist_text(candidate_release))
                candidate_date = normalize_import_date(candidate_release.get("release_date"))
                title_overlap = (
                    row_title
                    and candidate_title
                    and (
                        row_title == candidate_title
                        or row_title in candidate_title
                        or candidate_title in row_title
                    )
                )
                artist_overlap = not row_artist or row_artist == candidate_artist
                date_overlap = not row_date or row_date == candidate_date
                if title_overlap and artist_overlap and date_overlap:
                    matched_release_id = candidate_release_id
                    matched_reason = "fuzzy_title_overlap"
                    break

        if not matched_release_id:
            rows_unmatched += 1
            skipped_rows.append({
                "row_number": row_index,
                "reason": "no_match",
                "title": normalized_row["release_title"],
                "primary_artist": normalized_row["primary_artist"],
                "upc": normalized_row["upc"] or None,
                "isrc": normalized_row["isrc"] or None,
            })
            continue

        rows_matched += 1
        grouped_rows.setdefault(matched_release_id, []).append({
            **normalized_row,
            "matched_reason": matched_reason,
            "raw_row": row,
        })

    updated_releases = []
    now = datetime.now(timezone.utc).isoformat()
    plan_rules = get_plan_compliance_rules(get_user_plan(user))

    for release_id, rows in grouped_rows.items():
        release = release_lookup.get(release_id)
        if not release:
            continue

        update_fields: dict = {}
        updated_fields: list[str] = []
        tracks = copy.deepcopy(release.get("tracks") or [])

        new_title = _first_import_value(rows, "release title", "song name", "song_title", "title")
        if new_title:
            new_title = normalize_tier_title(new_title)
            if new_title != (release.get("title") or ""):
                update_fields["title"] = new_title
                updated_fields.append("title")

        primary_artist_text = _first_import_value(rows, "primary artist", "primary artists", "artist name", "artist", "artists")
        if primary_artist_text:
            primary_artist_names = _parse_artist_names_cell(primary_artist_text)
            if primary_artist_names:
                current_primary = [name for name in (release.get("primary_artists") or []) if name]
                if primary_artist_names != current_primary:
                    update_fields["primary_artists"] = primary_artist_names
                    update_fields["primary_artists_full"] = [{"name": name, "isNewArtist": False} for name in primary_artist_names]
                    updated_fields.append("primary_artists")

        featured_artist_text = _first_import_value(rows, "featured artists", "featured_artist", "featured")
        if featured_artist_text:
            featured_artist_names = _parse_artist_names_cell(featured_artist_text)
            if featured_artist_names:
                current_featured = [name for name in (release.get("featured_artists") or []) if name]
                if featured_artist_names != current_featured:
                    update_fields["featured_artists"] = featured_artist_names
                    update_fields["featured_artists_full"] = [{"name": name} for name in featured_artist_names]
                    updated_fields.append("featured_artists")

        release_date_value = _first_import_value(rows, "release date", "date")
        if release_date_value:
            normalized_release_date = normalize_import_date(release_date_value)
            if normalized_release_date and normalized_release_date != (release.get("release_date") or ""):
                update_fields["release_date"] = normalized_release_date
                updated_fields.append("release_date")

        release_time_value = _first_import_value(rows, "release time", "time")
        if release_time_value and release_time_value != (release.get("release_time") or ""):
            update_fields["release_time"] = release_time_value
            updated_fields.append("release_time")

        for field_name, aliases in [
            ("genre", ("genre", "release genre")),
            ("language", ("language", "release language")),
            ("spotify_uri", ("spotify uri", "spotify_uri")),
            ("apple_uri", ("apple uri", "apple_uri")),
            ("assigned_artist_name", ("assigned artist name", "assigned_artist_name")),
            ("internal_notes", ("internal notes", "notes", "admin notes")),
            ("original_release_date", ("original release date", "transfer release date")),
            ("original_upc", ("original upc",)),
            ("original_isrc", ("original isrc",)),
            ("upc", ("upc", "release upc")),
            ("isrc", ("isrc", "track_isrc")),
            ("sublabel_name", ("sublabel name", "label", "sub label")),
            ("p_line", ("p line", "p_line")),
            ("c_line", ("c line", "c_line")),
        ]:
            if field_name == "isrc":
                value_candidates = list(dict.fromkeys(row.get("isrc") for row in rows if row.get("isrc")))
                value = value_candidates[0] if len(value_candidates) == 1 else ""
            else:
                value = _first_import_value(rows, *aliases)
            if not value:
                continue
            if field_name in {"upc", "isrc", "original_upc", "original_isrc"}:
                value = sanitize_export_code(value)
            elif field_name in {"p_line", "c_line", "assigned_artist_name", "internal_notes", "sublabel_name", "genre", "language", "release_time", "spotify_uri", "apple_uri", "original_release_date"}:
                value = value.strip()

            if field_name == "sublabel_name":
                parent_label_name = release.get("parent_label_name") or get_release_brand_name(user)
                brand_name = value if has_branding_access(user) and value else parent_label_name
                if value != (release.get("sublabel_name") or ""):
                    update_fields["sublabel_name"] = value or None
                    update_fields["label_name"] = brand_name
                    updated_fields.extend(["sublabel_name", "label_name"])
                continue

            if field_name in {"p_line", "c_line"} and not plan_rules["custom_pline_cline"]:
                default_line = f"℗ {datetime.now().year} The Record Base" if field_name == "p_line" else f"© {datetime.now().year} The Record Base"
                if default_line != (release.get(field_name) or ""):
                    update_fields[field_name] = default_line
                    updated_fields.append(field_name)
                continue

            if value and value != (release.get(field_name) or ""):
                update_fields[field_name] = value
                updated_fields.append(field_name)

        explicit_value = _parse_import_boolean(_first_import_value(rows, "explicit", "is explicit", "is_explicit"))
        if explicit_value is not None and explicit_value != bool(release.get("is_explicit", release.get("explicit", False))):
            update_fields["explicit"] = explicit_value
            update_fields["is_explicit"] = explicit_value
            updated_fields.extend(["explicit", "is_explicit"])

        if "primary_artists" in update_fields:
            new_primary_artist_names = update_fields.get("primary_artists") or []
            if tracks:
                for track in tracks:
                    track["primary_artists"] = list(new_primary_artist_names)

        release_track_title = _first_import_value(rows, "track title", "song title", "track_title")
        release_track_version = _first_import_value(rows, "track version")
        release_track_listing = _first_import_value(rows, "track listing", "track number", "track")
        release_track_id = _first_import_value(rows, "track id", "track_id", "source id")
        release_track_genre = _first_import_value(rows, "track genre")
        release_track_language = _first_import_value(rows, "track language")
        release_track_songwriters = _first_import_value(rows, "track songwriter names", "songwriter names")
        release_track_credits = _first_import_value(rows, "track credit entries")
        release_track_number_raw = _first_import_value(rows, "track number", "track")
        try:
            release_track_number = int(release_track_number_raw) if release_track_number_raw else None
        except (TypeError, ValueError):
            release_track_number = None

        if tracks:
            matched_track_index = None
            if release_track_id:
                for index, track in enumerate(tracks):
                    candidate_track_id = str(track.get("id") or track.get("track_id") or track.get("source_id") or "").strip()
                    if candidate_track_id and candidate_track_id == str(release_track_id).strip():
                        matched_track_index = index
                        break
            if matched_track_index is None and release_track_listing and str(release_track_listing).strip().isdigit():
                release_track_number = int(str(release_track_listing).strip())
            if matched_track_index is None and release_track_number and 1 <= release_track_number <= len(tracks):
                matched_track_index = release_track_number - 1
            elif matched_track_index is None and release_track_title:
                if len(tracks) == 1:
                    matched_track_index = 0
                else:
                    row_track_signature = (
                        normalize_import_text(release_track_title),
                        normalize_import_text(release_track_version),
                    )
                    if row_track_signature[0]:
                        for index, track in enumerate(tracks):
                            track_signature = build_track_signature(track)
                            if row_track_signature[0] == track_signature[0] and (
                                not row_track_signature[1] or row_track_signature[1] == track_signature[1]
                            ):
                                matched_track_index = index
                                break
                    if matched_track_index is None:
                        release_title_signature = normalize_import_text(release.get("title"))
                        if row_track_signature[0] and row_track_signature[0] == release_title_signature:
                            matched_track_index = 0

            if matched_track_index is None and len(tracks) == 1:
                matched_track_index = 0

            if matched_track_index is not None and matched_track_index < len(tracks):
                track_entry = tracks[matched_track_index]
                track_updates = {}
                track_updated_fields = []
                effective_track_title = release_track_title or (new_title if len(tracks) == 1 else "")
                row_track_isrc = sanitize_export_code(row.get("isrc"))

                if effective_track_title and effective_track_title != (track_entry.get("title") or ""):
                    track_updates["title"] = normalize_tier_title(effective_track_title)
                    track_updated_fields.append("title")
                if row_track_isrc and row_track_isrc != sanitize_export_code(track_entry.get("isrc")):
                    track_updates["isrc"] = row_track_isrc
                    track_updated_fields.append("isrc")
                if release_track_genre and release_track_genre != (track_entry.get("genre") or ""):
                    track_updates["genre"] = release_track_genre
                    track_updated_fields.append("genre")
                if release_track_language and release_track_language != (track_entry.get("language") or ""):
                    track_updates["language"] = release_track_language
                    track_updated_fields.append("language")
                if release_track_songwriters:
                    songwriter_names = _parse_artist_names_cell(release_track_songwriters)
                    if songwriter_names and songwriter_names != (track_entry.get("songwriter_names") or []):
                        track_updates["songwriter_names"] = songwriter_names
                        track_updated_fields.append("songwriter_names")
                if release_track_credits:
                    credits = _parse_credit_entries_cell(release_track_credits)
                    if credits and credits != (track_entry.get("credits") or []):
                        track_updates["credits"] = credits
                        track_updated_fields.append("credits")
                if track_updates:
                    track_entry.update(track_updates)
                    updated_fields.extend([f"tracks.{matched_track_index}.{field}" for field in track_updated_fields])

        if "title" in update_fields or "primary_artists" in update_fields or "primary_artists_full" in update_fields:
            update_fields["promo_slug"] = await build_release_slug(
                update_fields.get("title") or release.get("title"),
                update_fields.get("primary_artists") or release.get("primary_artists") or [],
                release_id=release_id,
            )
            updated_fields.append("promo_slug")

        if tracks != (release.get("tracks") or []):
            update_fields["tracks"] = tracks
            updated_fields.append("tracks")

        if not update_fields:
            continue

        update_fields["updated_at"] = now
        updated_fields.append("updated_at")
        if apply_updates:
            await db.releases.update_one({"id": release_id}, {"$set": update_fields})
        updated_releases.append({
            "release_id": release_id,
            "title": update_fields.get("title") or release.get("title"),
            "primary_artists": update_fields.get("primary_artists") or release.get("primary_artists") or [],
            "updated_fields": sorted(set(updated_fields)),
            "matched_rows": len(rows),
            "match_source": rows[0].get("matched_reason") or "unknown",
            "applied": apply_updates,
        })

    return {
        "message": "Song metadata import completed" if apply_updates else "Song metadata preview completed",
        "rows_processed": rows_processed,
        "rows_matched": rows_matched,
        "rows_unmatched": rows_unmatched,
        "releases_matched": len(grouped_rows),
        "releases_updated": len(updated_releases),
        "updated_releases": updated_releases[:25],
        "skipped_rows": skipped_rows[:25],
        "applied_updates": apply_updates,
        "match_rules": "Release ID, UPC, exact title + artist + date, then loose title + artist",
        "safety_note": "Only the populated metadata fields were touched. Audio, artwork, and workflow state were left unchanged.",
    }


@api_router.post("/admin/catalog/import-song-metadata")
async def import_admin_song_metadata(request: Request, file: UploadFile = File(...), apply_updates: bool = Form(False)):
    user = await get_current_user(request)
    require_admin_panel_access(user, "release_manager")

    return await _process_song_metadata_import(file, user, apply_updates=apply_updates)


# Admin Special Access Requests
@api_router.get("/admin/special-access")
async def get_special_access_requests(request: Request):
    user = await get_current_user(request)
    require_admin_panel_access(user, "special_access")
    
    requests_list = await db.special_access_requests.find({}, {"_id": 0}).sort("created_at", -1).to_list(100)
    return requests_list


@api_router.get("/admin/lyrics")
async def get_admin_lyrics(request: Request, status: Optional[str] = None):
    user = await get_current_user(request)
    require_admin_panel_access(user, "lyrics")

    query = {}
    if status:
        query["status"] = status
    submissions = await db.lyrics_submissions.find(query, {"_id": 0}).sort("created_at", -1).to_list(200)
    return submissions


@api_router.patch("/admin/lyrics/{submission_id}")
async def update_admin_lyrics(submission_id: str, payload: AdminReviewUpdate, request: Request):
    user = await get_current_user(request)
    require_admin_panel_access(user, "lyrics")

    status = (payload.status or "").strip().lower()
    if status not in {"approved", "rejected", "pending"}:
        raise HTTPException(status_code=400, detail="Invalid status")

    submission = await db.lyrics_submissions.find_one({"id": submission_id}, {"_id": 0})
    if not submission:
        raise HTTPException(status_code=404, detail="Lyrics submission not found")

    result = await db.lyrics_submissions.update_one(
        {"id": submission_id},
        {"$set": {
            "status": status,
            "admin_notes": (payload.notes or "").strip() or None,
            "reviewed_by": user["_id"],
            "reviewed_at": datetime.now(timezone.utc).isoformat(),
            "updated_at": datetime.now(timezone.utc).isoformat(),
        }}
    )
    if result.modified_count == 0:
        raise HTTPException(status_code=404, detail="Lyrics submission not found")

    if submission.get("user_email"):
        status_label = status.replace("_", " ").title()
        notes_text = (payload.notes or "").strip()
        await send_notification_email(
            submission["user_email"],
            f"Lyrics {status_label}: {submission.get('release_title', 'Your release')}",
            f"""
            <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; background: #0a0a0a; padding: 32px; border-radius: 12px;">
                <h2 style="color: #ffffff; margin: 0 0 12px 0; font-size: 20px;">Lyrics {status_label}</h2>
                <p style="color: #9ca3af; font-size: 14px; margin: 0 0 16px 0;">
                    Your lyrics submission for <strong>{submission.get('release_title', 'your release')}</strong>{f" ({submission.get('track_title')})" if submission.get('track_title') else ''} was marked <strong>{status}</strong>.
                </p>
                {f'<div style="background: #111111; border: 1px solid #222222; border-radius: 8px; padding: 16px;"><p style="color: #6b7280; font-size: 13px; margin: 0 0 6px 0;">Admin Notes</p><p style="color: #ffffff; font-size: 14px; margin: 0; white-space: pre-wrap;">{notes_text}</p></div>' if notes_text else ''}
            </div>
            """
        )
    return {"message": "Lyrics submission updated"}

@api_router.patch("/admin/special-access/{request_id}")
async def update_special_access_request(request_id: str, request: Request, status: str = Query(...)):
    user = await get_current_user(request)
    require_admin_panel_access(user, "special_access")
    
    # Fetch the request first to get user email
    sa_request = await db.special_access_requests.find_one({"id": request_id})
    if not sa_request:
        raise HTTPException(status_code=404, detail="Request not found")
    
    result = await db.special_access_requests.update_one(
        {"id": request_id},
        {"$set": {"status": status, "processed_by": user["_id"], "processed_at": datetime.now(timezone.utc).isoformat()}}
    )
    if result.modified_count == 0:
        raise HTTPException(status_code=404, detail="Request not found")
    
    # Send email notification
    user_email = sa_request.get("user_email")
    request_type_lookup = {
        "youtube_oac": "YouTube OAC",
        "spotify_verification": "Spotify for Artists Verification",
        "fixer_request": "Fixer Tool",
        "content_id": "Social Media Pack",
        "social_media_back": "Social Media Pack",
        "spotify_promo": "Spotify Promo Campaign",
        "playlist_pitch": "Spotify Playlist Prioritization",
    }
    request_type = request_type_lookup.get(sa_request.get("type"), "Special Access")
    
    if user_email and status in ["approved", "rejected"]:
        status_label = "Approved" if status == "approved" else "Rejected"
        status_color = "#10b981" if status == "approved" else "#ef4444"
        
        html = f"""
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; background: #0a0a0a; padding: 32px; border-radius: 12px;">
            <div style="text-align: center; margin-bottom: 24px;">
                <div style="display: inline-block; background: #0070f3; width: 40px; height: 40px; border-radius: 8px; line-height: 40px; color: white; font-weight: bold; font-size: 20px;">R</div>
            </div>
            <h2 style="color: #ffffff; text-align: center; margin: 0 0 8px 0; font-size: 20px;">
                {request_type} Request {status_label}
            </h2>
            <p style="color: #9ca3af; text-align: center; margin: 0 0 24px 0; font-size: 14px;">
                Your request has been reviewed by our team.
            </p>
            <div style="background: #111111; border: 1px solid #222222; border-radius: 8px; padding: 20px; margin-bottom: 24px;">
                <table style="width: 100%; border-collapse: collapse;">
                    <tr>
                        <td style="color: #6b7280; font-size: 13px; padding: 6px 0;">Type</td>
                        <td style="color: #ffffff; font-size: 13px; padding: 6px 0; text-align: right;">{request_type}</td>
                    </tr>
                    <tr>
                        <td style="color: #6b7280; font-size: 13px; padding: 6px 0;">Status</td>
                        <td style="color: {status_color}; font-size: 13px; padding: 6px 0; text-align: right; font-weight: 600;">{status_label}</td>
                    </tr>
                    <tr>
                        <td style="color: #6b7280; font-size: 13px; padding: 6px 0;">Processed</td>
                        <td style="color: #ffffff; font-size: 13px; padding: 6px 0; text-align: right;">{datetime.now(timezone.utc).strftime('%B %d, %Y')}</td>
                    </tr>
                </table>
            </div>
            <p style="color: #6b7280; text-align: center; font-size: 12px; margin: 0;">
                The Record Base &mdash; Your music, your brand, everywhere.
            </p>
        </div>
        """
        
        await send_notification_email(
            to_email=user_email,
            subject=f"Your {request_type} Request has been {status_label}",
            html=html
        )
    
    return {"message": f"Request {status}", "email_sent": bool(user_email and status in ["approved", "rejected"])}

# Admin Staff Management
class StaffCreate(BaseModel):
    name: str
    email: EmailStr
    password: str
    role: str

@api_router.get("/admin/staff")
async def get_staff(request: Request):
    user = await get_current_user(request)
    if user["role"] != "owner":
        raise HTTPException(status_code=403, detail="Owner access required")
    
    staff_cursor = await db.users.find(
        {"role": {"$in": INTERNAL_ROLES}},
        {"password_hash": 0}
    ).sort("created_at", -1).to_list(100)
    
    staff = []
    for s in staff_cursor:
        s["id"] = str(s.pop("_id"))
        staff.append(s)
    
    return staff

@api_router.post("/admin/staff")
async def create_staff(staff_data: StaffCreate, request: Request):
    user = await get_current_user(request)
    if user["role"] != "owner":
        raise HTTPException(status_code=403, detail="Owner access required")
    
    if staff_data.role not in ["admin", "qc_officer", "support_agent"]:
        raise HTTPException(status_code=400, detail="Invalid role")
    
    email = staff_data.email.lower()
    existing = await db.users.find_one({"email": email})
    if existing:
        raise HTTPException(status_code=400, detail="Email already registered")
    
    hashed = hash_password(staff_data.password)
    staff_doc = {
        "email": email,
        "password_hash": hashed,
        "name": staff_data.name,
        "role": staff_data.role,
        "power_level": ROLE_POWER_LEVELS.get(staff_data.role, 0),
        "seat_title": ROLE_SEAT_TITLES.get(staff_data.role, staff_data.role.replace("_", " ").title()),
        "seat_department": ROLE_DEPARTMENTS.get(staff_data.role, "General"),
        "seat_status": SEAT_STATUS_ACTIVE,
        "agreement_version_accepted": 3,
        "label_name": None,
        "artist_name": None,
        "legal_name": staff_data.name,
        "plan": "admin",
        "onboarding_complete": True,
        "team_id": None,
        "bank_balance": 0.0,
        "wallet_balance": 0.0,
        "created_at": datetime.now(timezone.utc).isoformat()
    }
    result = await db.users.insert_one(staff_doc)
    return {"message": "Staff member created", "id": str(result.inserted_id)}

@api_router.delete("/admin/staff/{user_id}")
async def delete_staff(user_id: str, request: Request):
    user = await get_current_user(request)
    if user["role"] != "owner":
        raise HTTPException(status_code=403, detail="Owner access required")
    
    target = await db.users.find_one({"_id": ObjectId(user_id)})
    if not target:
        raise HTTPException(status_code=404, detail="User not found")
    
    if target["role"] == "owner":
        raise HTTPException(status_code=400, detail="Cannot delete owner account")
    
    await db.users.delete_one({"_id": ObjectId(user_id)})
    return {"message": "Staff member deleted"}

# Health check
@api_router.api_route("/", methods=["GET", "HEAD"])
async def root():
    return {"message": "The Record Base API", "version": APP_VERSION}


@api_router.get("/public/site-status")
async def get_public_site_status():
    help_articles_count = await db.help_articles.count_documents({"published": True})
    announcement = serialize_announcement_banner(
        await db.site_settings.find_one({"key": "global_announcement"}, {"_id": 0})
    )
    overview = build_public_status_overview(
        maintenance_mode=MAINTENANCE_MODE,
        version=APP_VERSION,
        help_articles_count=help_articles_count,
        announcement=announcement,
    )
    return {
        "maintenance_mode": MAINTENANCE_MODE,
        "message": MAINTENANCE_MESSAGE if MAINTENANCE_MODE else None,
        "version": APP_VERSION,
        "help_articles_count": help_articles_count,
        "announcement": announcement,
        "overview": overview,
    }

# Include router
app.include_router(api_router)

# CORS
app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=build_cors_allow_origins(),
    allow_origin_regex=r"^https://([a-z0-9-]+\.)?therecordbase\.com$",
    allow_methods=["*"],
    allow_headers=["*"],
)

# Seed admin on startup
async def seed_admin():
    admin_email = os.environ.get("ADMIN_EMAIL", "jaxon@therecordbase.com")
    admin_password = os.environ.get("ADMIN_PASSWORD", "therecordbaseadmin$$1")
    
    existing = await db.users.find_one({"email": admin_email})
    if existing is None:
        hashed = hash_password(admin_password)
        await db.users.insert_one({
            "email": admin_email,
            "password_hash": hashed,
            "name": "Jaxon",
            "role": "owner",
            "power_level": ROLE_POWER_LEVELS["owner"],
            "seat_title": ROLE_SEAT_TITLES["owner"],
            "seat_department": ROLE_DEPARTMENTS["owner"],
            "seat_status": SEAT_STATUS_ACTIVE,
            "agreement_version_accepted": 3,
            "label_name": "The Record Base",
            "artist_name": None,
            "legal_name": "Jaxon Admin",
            "plan": "admin",
            "onboarding_complete": True,
            "team_id": None,
            "bank_balance": 0.0,
            "wallet_balance": 0.0,
            "created_at": datetime.now(timezone.utc).isoformat()
        })
        logger.info(f"Admin user created: {admin_email}")
    elif not verify_password(admin_password, existing["password_hash"]):
        await db.users.update_one({"email": admin_email}, {"$set": {"password_hash": hash_password(admin_password)}})
        logger.info(f"Admin password updated: {admin_email}")
    
    # Write credentials
    creds_path = Path(__file__).resolve().parent.parent / "memory" / "test_credentials.md"
    creds_path.parent.mkdir(parents=True, exist_ok=True)
    creds_path.write_text(f"""# Test Credentials

## Admin (Owner)
- Email: {admin_email}
- Password: {admin_password}
- Role: owner

## Auth Endpoints
- POST /api/auth/register
- POST /api/auth/login
- POST /api/auth/logout
- GET /api/auth/me
- POST /api/auth/refresh
""")


async def seed_help_articles():
    if await db.help_articles.count_documents({}) > 0:
        return

    now = datetime.now(timezone.utc).isoformat()
    articles = [
        {
            "id": str(uuid.uuid4()),
            "title": "Release Delivery Timelines",
            "slug": "release-delivery-timelines",
            "category": "delivery",
            "summary": "How long delivery usually takes by plan and release state.",
            "body": "Artist plan: standard review and delivery windows. Partner plan: faster queue priority for approved releases. Artist+, Growth, Label, and Enterprise plans: priority operations support with the fastest internal turnaround. Final store timing can still vary by platform and release complexity.",
            "audience": "all",
            "published": True,
            "created_by": "system",
            "created_at": now,
            "updated_at": now,
        },
        {
            "id": str(uuid.uuid4()),
            "title": "Royalties Explained",
            "slug": "royalties-explained",
            "category": "royalties",
            "summary": "A plain-English breakdown of percentages, splits, and payouts.",
            "body": "Your plan decides your base royalty percentage. Label owners can also configure collaborator splits so earnings are divided automatically. Payout availability depends on finalized reporting periods, completed imports, and any pending withdrawal reviews.",
            "audience": "all",
            "published": True,
            "created_by": "system",
            "created_at": now,
            "updated_at": now,
        },
        {
            "id": str(uuid.uuid4()),
            "title": "Release Review Standards",
            "slug": "release-review-standards",
            "category": "review",
            "summary": "What our team checks before a release moves to store delivery.",
            "body": "We review artwork quality, metadata accuracy, rights confirmation, artist mapping, and track-level details like titles, codes, and credits. Incomplete releases may be sent back for changes so stores do not reject them later.",
            "audience": "all",
            "published": True,
            "created_by": "system",
            "created_at": now,
            "updated_at": now,
        },
    ]
    await db.help_articles.insert_many(articles)

@app.on_event("startup")
async def startup():
    global _catalog_reconciliation_task, _billing_trial_reminder_task
    _catalog_reconciliation_stop.clear()
    _billing_trial_reminder_stop.clear()
    ensure_upload_dirs()
    await db.users.create_index("email", unique=True)
    await db.login_attempts.create_index("identifier")
    await db.releases.create_index("user_id")
    await db.releases.create_index("status")
    await db.help_articles.create_index("slug", unique=True)
    await db.news_posts.create_index("slug", unique=True)
    await db.site_settings.create_index("key", unique=True)
    await db.career_applications.update_many(
        {"$or": [
            {"status": "new"},
            {"status": {"$exists": False}},
            {"status": ""},
        ]},
        {"$set": {"status": "submitted"}},
    )
    await seed_admin()
    await seed_help_articles()
    if CHROMAPRINT_ENABLE_AUTO_RECONCILIATION and (_catalog_reconciliation_task is None or _catalog_reconciliation_task.done()):
        _catalog_reconciliation_task = asyncio.create_task(_catalog_reconciliation_loop())
    elif not CHROMAPRINT_ENABLE_AUTO_RECONCILIATION:
        logger.info("Chromaprint auto reconciliation is disabled by configuration.")
    if _billing_trial_reminder_task is None or _billing_trial_reminder_task.done():
        _billing_trial_reminder_task = asyncio.create_task(_billing_trial_reminder_loop())
    logger.info("The Record Base API started")

@app.on_event("shutdown")
async def shutdown():
    global _catalog_reconciliation_task, _billing_trial_reminder_task
    _catalog_reconciliation_stop.set()
    _billing_trial_reminder_stop.set()
    if _catalog_reconciliation_task and not _catalog_reconciliation_task.done():
        _catalog_reconciliation_task.cancel()
        try:
            await _catalog_reconciliation_task
        except asyncio.CancelledError:
            pass
    _catalog_reconciliation_task = None
    if _billing_trial_reminder_task and not _billing_trial_reminder_task.done():
        _billing_trial_reminder_task.cancel()
        try:
            await _billing_trial_reminder_task
        except asyncio.CancelledError:
            pass
    _billing_trial_reminder_task = None
    client.close()
