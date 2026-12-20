"""Standalone Selah listening service. Its database and sessions are separate from TRB."""
import hashlib
import asyncio
import hmac
import json
import math
import os
import re
import secrets
import shutil
import sqlite3
import subprocess
import time
import uuid
import wave
import tempfile
from contextlib import contextmanager
from pathlib import Path
from functools import lru_cache
from typing import Literal, Optional
from urllib.parse import quote

import httpx
from fastapi import BackgroundTasks, Depends, FastAPI, File, HTTPException, Request, Response, UploadFile
from fastapi.responses import FileResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, ConfigDict, Field

ROOT = Path(__file__).resolve().parent
STATE = Path(os.environ.get("SELAH_STATE_DIR", "/private/tmp/selah-local"))
ORIGIN = os.environ.get("SELAH_ORIGIN", "http://127.0.0.1:5180").rstrip("/")
TRB_API = os.environ.get("SELAH_TRB_API", "http://127.0.0.1:8001/api")
COOKIE_PATH = "/selah/"
SESSION_SECONDS = 60 * 60 * 24 * 30
SEED_DEMOS = os.environ.get("SELAH_SEED_DEMOS") == "1"
app = FastAPI(title="Selah", version="2.0.0", docs_url=None, redoc_url=None, openapi_url=None)


@contextmanager
def database():
    STATE.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(STATE / "selah.sqlite3", timeout=15)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys=ON")
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def rows(sql, args=()):
    with database() as conn:
        return [dict(r) for r in conn.execute(sql, args).fetchall()]


def one(sql, args=()):
    result = rows(sql, args)
    return result[0] if result else None


def execute(sql, args=()):
    with database() as conn:
        conn.execute(sql, args)


def uid():
    return uuid.uuid4().hex


def audit(user, action, target, details):
    execute("INSERT INTO audit(id,actor,action,target,details,created) VALUES(?,?,?,?,?,?)",
            (uid(), user["id"], action, target, json.dumps(details), time.time()))


def initialize():
    (STATE / "media").mkdir(parents=True, exist_ok=True)
    with database() as c:
        c.execute("PRAGMA journal_mode=WAL")
        c.executescript("""
        CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, name TEXT NOT NULL, password TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'active', created REAL NOT NULL);
        CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), expires REAL NOT NULL);
        CREATE TABLE IF NOT EXISTS artists(id TEXT PRIMARY KEY, user_id TEXT UNIQUE, name TEXT NOT NULL, bio TEXT NOT NULL DEFAULT '', genre TEXT NOT NULL DEFAULT 'Christian', image TEXT NOT NULL DEFAULT '', badge TEXT NOT NULL DEFAULT 'none', status TEXT NOT NULL DEFAULT 'pending', demo INTEGER NOT NULL DEFAULT 0, created REAL NOT NULL);
        CREATE TABLE IF NOT EXISTS releases(id TEXT PRIMARY KEY, artist_id TEXT NOT NULL REFERENCES artists(id), title TEXT NOT NULL, type TEXT NOT NULL DEFAULT 'Single', genre TEXT NOT NULL DEFAULT 'Christian', description TEXT NOT NULL DEFAULT '', artwork TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'draft', featured INTEGER NOT NULL DEFAULT 0, rights_confirmed INTEGER NOT NULL DEFAULT 0, demo INTEGER NOT NULL DEFAULT 0, review_note TEXT NOT NULL DEFAULT '', created REAL NOT NULL);
        CREATE TABLE IF NOT EXISTS tracks(id TEXT PRIMARY KEY, release_id TEXT NOT NULL REFERENCES releases(id), title TEXT NOT NULL, audio TEXT NOT NULL, duration REAL NOT NULL, position INTEGER NOT NULL DEFAULT 1);
        CREATE TABLE IF NOT EXISTS likes(user_id TEXT NOT NULL REFERENCES users(id), track_id TEXT NOT NULL REFERENCES tracks(id), created REAL NOT NULL, PRIMARY KEY(user_id,track_id));
        CREATE TABLE IF NOT EXISTS follows(user_id TEXT NOT NULL REFERENCES users(id), artist_id TEXT NOT NULL REFERENCES artists(id), PRIMARY KEY(user_id,artist_id));
        CREATE TABLE IF NOT EXISTS playlists(id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), name TEXT NOT NULL, created REAL NOT NULL);
        CREATE TABLE IF NOT EXISTS playlist_tracks(playlist_id TEXT NOT NULL REFERENCES playlists(id) ON DELETE CASCADE,track_id TEXT NOT NULL REFERENCES tracks(id),position INTEGER NOT NULL,PRIMARY KEY(playlist_id,track_id));
        CREATE TABLE IF NOT EXISTS prayers(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id),body TEXT NOT NULL,visibility TEXT NOT NULL,status TEXT NOT NULL,created REAL NOT NULL);
        CREATE TABLE IF NOT EXISTS prayer_support(prayer_id TEXT NOT NULL REFERENCES prayers(id) ON DELETE CASCADE,user_id TEXT NOT NULL REFERENCES users(id),PRIMARY KEY(prayer_id,user_id));
        CREATE TABLE IF NOT EXISTS plays(id INTEGER PRIMARY KEY,track_id TEXT NOT NULL REFERENCES tracks(id),listener TEXT NOT NULL,bucket INTEGER NOT NULL,created REAL NOT NULL,UNIQUE(track_id,listener,bucket));
        CREATE TABLE IF NOT EXISTS audit(id TEXT PRIMARY KEY,actor TEXT NOT NULL,action TEXT NOT NULL,target TEXT NOT NULL,details TEXT NOT NULL,created REAL NOT NULL);
        CREATE TABLE IF NOT EXISTS auth_limits(key TEXT PRIMARY KEY,attempts INTEGER NOT NULL,expires REAL NOT NULL);
        CREATE INDEX IF NOT EXISTS release_status ON releases(status,created);
        CREATE INDEX IF NOT EXISTS plays_created ON plays(created);
        CREATE INDEX IF NOT EXISTS session_expires ON sessions(expires);
        CREATE TABLE IF NOT EXISTS trb_release_links(release_id TEXT PRIMARY KEY REFERENCES releases(id),user_id TEXT NOT NULL,source_release_id TEXT NOT NULL,UNIQUE(user_id,source_release_id));
        CREATE TABLE IF NOT EXISTS trb_sync_jobs(id TEXT PRIMARY KEY,user_id TEXT NOT NULL,status TEXT NOT NULL,error TEXT,created REAL NOT NULL);
        CREATE TABLE IF NOT EXISTS bible_bookmarks(user_id TEXT NOT NULL REFERENCES users(id),book INTEGER NOT NULL,chapter INTEGER NOT NULL,verse INTEGER NOT NULL,created REAL NOT NULL,PRIMARY KEY(user_id,book,chapter,verse));
        """)
        if 'banner' not in {r[1] for r in c.execute('PRAGMA table_info(artists)')}:
            c.execute("ALTER TABLE artists ADD COLUMN banner TEXT NOT NULL DEFAULT ''")
        if not SEED_DEMOS:
            c.execute("UPDATE releases SET status='hidden' WHERE demo=1")
            c.execute("UPDATE artists SET status='suspended',badge='none' WHERE demo=1")
        if SEED_DEMOS and c.execute("SELECT COUNT(*) FROM artists").fetchone()[0] == 0:
            names = ["Selah Sessions", "The Morning Collective", "Grace Notes", "Stillwater"]
            arts = ["still", "light", "morning", "ocean"]
            for i, name in enumerate(names):
                c.execute("INSERT INTO artists(id,name,bio,genre,image,status,demo,created) VALUES(?,?,?,?,?,?,?,?)",
                          (f"demo-artist-{i}", name, "Original instrumental previews from the Selah demonstration collection.", "Instrumental", f"assets/{arts[i]}.jpg", "active", 1, time.time()))
            seeds = [("Be Still", 0, "still", "Worship"), ("First Light", 1, "light", "Gospel"), ("Wilderness", 0, "wilderness", "Instrumental"), ("New Every Morning", 2, "morning", "CCM"), ("Deeper Waters", 3, "ocean", "Worship"), ("Desert Bloom", 1, "desert", "Instrumental"), ("Heavenward", 2, "sky", "Gospel"), ("Higher Ground", 3, "mountain", "CCM")]
            for i, (title, artist, art, genre) in enumerate(seeds):
                c.execute("INSERT INTO releases(id,artist_id,title,genre,artwork,status,featured,rights_confirmed,demo,created) VALUES(?,?,?,?,?,?,?,?,?,?)", (f"demo-release-{i}", f"demo-artist-{artist}", title, genre, f"assets/{art}.jpg", "published", int(i < 3), 1, 1, time.time() - i * 600))
                c.execute("INSERT INTO tracks(id,release_id,title,audio,duration) VALUES(?,?,?,?,?)", (f"demo-track-{i}", f"demo-release-{i}", title, f"assets/preview-{i}.wav", 36))


initialize()


@app.middleware("http")
async def protections(request, call_next):
    if request.method not in {"GET", "HEAD", "OPTIONS"}:
        origin = request.headers.get("origin")
        if (origin and origin.rstrip("/") != ORIGIN) or request.headers.get("sec-fetch-site") == "cross-site":
            return Response(json.dumps({"detail": "Cross-site requests are not allowed"}), status_code=403, media_type="application/json")
        length = request.headers.get("content-length", "0")
        if length.isdigit() and int(length) > 85 * 1024 * 1024:
            return Response(status_code=413)
        if request.url.path.startswith(("/api/", "/selah/api/")) and "multipart/form-data" not in request.headers.get("content-type", "") and request.method in {"POST", "PATCH", "PUT"}:
            if not request.headers.get("content-type", "").startswith("application/json"):
                return Response(json.dumps({"detail": "Use application/json"}), status_code=415, media_type="application/json")
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    response.headers["X-Frame-Options"] = "SAMEORIGIN"
    response.headers["Content-Security-Policy"] = "default-src 'self'; script-src 'self'; style-src 'self' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data:; media-src 'self' blob:; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'self'; form-action 'self'"
    if request.url.path.startswith(("/api/", "/selah/api/")):
        response.headers["Cache-Control"] = "no-store"
    return response


def password_hash(password, salt=None):
    salt = salt or secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode(), salt.encode(), 600000).hex()
    return salt + ":" + digest


def public_user(user):
    return {k: user[k] for k in ("id", "name", "email", "status") if k in user} | {"admin": bool(user.get("admin")), "source": user.get("source", "selah")}


async def trb_identity(request):
    token = request.cookies.get("access_token")
    if not token:
        return None
    try:
        async with httpx.AsyncClient(timeout=8) as client:
            result = await client.get(TRB_API + "/auth/me", headers={"Authorization": "Bearer " + token, "Host": "therecordbase.com"})
        data = result.json() if result.status_code == 200 else {}
    except (httpx.HTTPError, ValueError):
        return None
    if not data.get("id") or data.get("must_change_password") or data.get("seat_status") in {"suspended", "disabled", "inactive"}:
        return None
    identity = {"id": "trb-" + str(data["id"]), "name": data["name"], "email": data["email"], "admin": data.get("role") in {"owner", "admin"}, "source": "trb", "status": "active"}
    execute("INSERT OR IGNORE INTO users(id,email,name,password,created) VALUES(?,?,?,?,?)", (identity["id"], "trb:" + data["email"], data["name"], "!trb-managed", time.time()))
    return identity


async def optional_user(request: Request):
    staff = await trb_identity(request)
    if staff:
        return staff
    token = request.cookies.get("selah_session", "")
    if not token:
        return None
    return one("SELECT u.id,u.name,u.email,u.status FROM users u JOIN sessions s ON s.user_id=u.id WHERE s.token=? AND s.expires>? AND u.status='active'", (hashlib.sha256(token.encode()).hexdigest(), time.time()))


async def require_user(user=Depends(optional_user)):
    if not user:
        raise HTTPException(401, "Sign in to continue")
    return user


async def require_admin(user=Depends(require_user)):
    if not user.get("admin"):
        raise HTTPException(403, "TRB owner or admin access is required")
    return user


def session(response, user_id):
    token = secrets.token_urlsafe(48)
    execute("DELETE FROM sessions WHERE expires<?", (time.time(),))
    execute("INSERT INTO sessions VALUES(?,?,?)", (hashlib.sha256(token.encode()).hexdigest(), user_id, time.time() + SESSION_SECONDS))
    response.set_cookie("selah_session", token, httponly=True, secure=ORIGIN.startswith("https:"), samesite="lax", path=COOKIE_PATH, max_age=SESSION_SECONDS)


class Register(BaseModel):
    name: str = Field(min_length=2, max_length=80)
    email: str = Field(min_length=5, max_length=254)
    password: str = Field(min_length=10, max_length=200)


class Login(BaseModel):
    email: str = Field(max_length=254)
    password: str = Field(max_length=200)


def throttle(request, email, registration=False):
    key = hashlib.sha256((str(request.client.host) + ":" + email.lower() + (":signup" if registration else "")).encode()).hexdigest()
    limit = one("SELECT * FROM auth_limits WHERE key=?", (key,))
    if limit and limit["expires"] > time.time() and limit["attempts"] >= 8:
        raise HTTPException(429, "Too many attempts. Please wait 15 minutes.")
    execute("INSERT INTO auth_limits VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET attempts=CASE WHEN expires<? THEN 1 ELSE attempts+1 END,expires=CASE WHEN expires<? THEN excluded.expires ELSE expires END", (key, 1, time.time() + 900, time.time(), time.time()))
    return key


@app.get("/api/health")
def health():
    return {"status": "ok", "service": "selah", "version": "2.0.0", "database": bool(one("SELECT 1 AS ok")), "commerce_enabled": False}


@app.post("/api/auth/register")
def register(payload: Register, request: Request, response: Response):
    email, name = payload.email.strip().lower(), payload.name.strip()
    if not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", email) or not name:
        raise HTTPException(422, "Enter a valid email and display name")
    throttle(request, email, True)
    user = {"id": uid(), "email": email, "name": name, "status": "active"}
    try:
        execute("INSERT INTO users(id,email,name,password,created) VALUES(?,?,?,?,?)", (user["id"], email, name, password_hash(payload.password), time.time()))
    except sqlite3.IntegrityError:
        raise HTTPException(409, "This email is already registered. Sign in instead.")
    session(response, user["id"])
    return public_user(user)


@app.post("/api/auth/login")
def login(payload: Login, request: Request, response: Response):
    email = payload.email.strip().lower()
    key = throttle(request, email)
    user = one("SELECT * FROM users WHERE email=?", (email,))
    stored = user["password"] if user and ":" in user["password"] else "missing:" + "0" * 64
    candidate = password_hash(payload.password, stored.split(":")[0])
    if not user or not hmac.compare_digest(candidate, stored) or user["status"] != "active":
        raise HTTPException(401, "Email or password is incorrect")
    execute("DELETE FROM auth_limits WHERE key=?", (key,))
    session(response, user["id"])
    return public_user(user)


@app.post("/api/auth/logout")
def logout(request: Request, response: Response):
    token = request.cookies.get("selah_session", "")
    execute("DELETE FROM sessions WHERE token=?", (hashlib.sha256(token.encode()).hexdigest(),))
    response.delete_cookie("selah_session", path=COOKIE_PATH)
    return {"ok": True}


@app.get("/api/me")
def me(user=Depends(optional_user)):
    if not user:
        return {"user": None}
    return {"user": public_user(user), "artist": one("SELECT * FROM artists WHERE user_id=?", (user["id"],))}


def catalog_release(release):
    release["tracks"] = rows("SELECT t.id,t.release_id,t.title,t.duration,t.position FROM tracks t WHERE release_id=? ORDER BY position,id", (release["id"],))
    return release


@app.get("/api/catalog")
async def catalog():
    releases = rows("SELECT r.*,a.name artist_name,a.badge,a.demo artist_demo FROM releases r JOIN artists a ON a.id=r.artist_id WHERE r.status='published' AND a.status='active' ORDER BY r.created DESC")
    allowed = await asyncio.to_thread(active_imports)
    source_links = {r["release_id"]: (r["user_id"], r["source_release_id"]) for r in rows("SELECT * FROM trb_release_links")}
    releases = [r for r in releases if r["id"] not in source_links or source_links[r["id"]] in allowed]
    artists = rows("SELECT a.*,COUNT(DISTINCT r.id) release_count,(SELECT COUNT(*) FROM follows WHERE artist_id=a.id) followers FROM artists a JOIN releases r ON r.artist_id=a.id AND r.status='published' WHERE a.status='active' GROUP BY a.id ORDER BY a.name")
    artists = [a for a in artists if any(r["artist_id"] == a["id"] for r in releases)]
    for artist in artists:
        artist.pop("user_id", None)
    for release in releases:
        release.pop("review_note", None)
        release.pop("rights_confirmed", None)
    return {"releases": [catalog_release(r) for r in releases], "artists": artists, "commerce_enabled": False}


@app.get("/api/charts")
async def charts(days: int = 30):
    if days not in {7, 30}:
        raise HTTPException(422, 'Choose the weekly or monthly chart')
    public = await catalog()
    visible = {t["id"] for r in public["releases"] for t in r["tracks"]}
    return [r for r in rows("SELECT t.id,COUNT(p.id) plays FROM tracks t JOIN releases r ON r.id=t.release_id JOIN artists a ON a.id=r.artist_id LEFT JOIN plays p ON p.track_id=t.id AND p.created>? WHERE r.status='published' AND a.status='active' GROUP BY t.id ORDER BY plays DESC,r.created DESC LIMIT 100", (time.time() - days * 86400,)) if r["id"] in visible]


@app.post("/api/tracks/{track_id}/play")
def record_play(track_id: str, request: Request):
    require_published_track(track_id)
    # At most one counted play per listener, track, and half-hour. No raw IP storage.
    listener = hashlib.sha256((str(request.client.host) + request.headers.get("user-agent", "")[:200]).encode()).hexdigest()
    execute("INSERT OR IGNORE INTO plays(track_id,listener,bucket,created) VALUES(?,?,?,?)", (track_id, listener, int(time.time() // 1800), time.time()))
    return {"ok": True}


def require_published_track(track_id):
    track = one("SELECT t.*,r.status,r.artist_id,a.status artist_status,a.user_id FROM tracks t JOIN releases r ON r.id=t.release_id JOIN artists a ON a.id=r.artist_id WHERE t.id=?", (track_id,))
    if not track or track["status"] != "published" or track["artist_status"] != "active" or not import_permitted(track["release_id"]):
        raise HTTPException(404, "Track not found")
    return track


@app.api_route("/api/tracks/{track_id}/stream", methods=["GET", "HEAD"])
async def stream(track_id: str, request: Request, user=Depends(optional_user)):
    track = one("SELECT t.*,r.status,r.artist_id,a.status artist_status,a.user_id FROM tracks t JOIN releases r ON r.id=t.release_id JOIN artists a ON a.id=r.artist_id WHERE t.id=?", (track_id,))
    if not track or not (track["status"] == "published" and track["artist_status"] == "active") and not (user and (user.get("admin") or user["id"] == track["user_id"])):
        raise HTTPException(404, "Track not found")
    if not await asyncio.to_thread(import_permitted, track["release_id"]):
        raise HTTPException(404, "This release is no longer shared on Selah")
    file = ROOT / "web" / track["audio"] if track["audio"].startswith("assets/") else STATE / "media" / track["audio"]
    if not file.is_file():
        raise HTTPException(404, "Audio file is unavailable")
    size = file.stat().st_size
    start, end, status = 0, size - 1, 200
    range_header = request.headers.get("range")
    if range_header:
        match = re.fullmatch(r"bytes=(\d*)-(\d*)", range_header)
        if not match or not any(match.groups()):
            raise HTTPException(416, "Invalid range", headers={"Content-Range": f"bytes */{size}"})
        left, right = match.groups()
        start = int(left) if left else max(0, size - int(right))
        end = min(int(right), size - 1) if right and left else size - 1
        if start >= size or end < start:
            raise HTTPException(416, "Invalid range", headers={"Content-Range": f"bytes */{size}"})
        status = 206
    headers = {"Accept-Ranges": "bytes", "Content-Length": str(end - start + 1)}
    if status == 206:
        headers["Content-Range"] = f"bytes {start}-{end}/{size}"
    media_type = {".wav": "audio/wav", ".mp3": "audio/mpeg", ".m4a": "audio/mp4", ".ogg": "audio/ogg", ".flac": "audio/flac"}.get(file.suffix, "application/octet-stream")
    def chunks():
        with file.open("rb") as handle:
            handle.seek(start)
            remaining = end - start + 1
            while remaining > 0:
                chunk = handle.read(min(65536, remaining))
                if not chunk:
                    break
                remaining -= len(chunk)
                yield chunk
    return Response(status_code=status, headers=headers, media_type=media_type) if request.method == "HEAD" else StreamingResponse(chunks(), status_code=status, headers=headers, media_type=media_type)


def studio_artist(user):
    artist = one("SELECT * FROM artists WHERE user_id=?", (user["id"],))
    if not artist:
        raise HTTPException(403, "Create your artist profile first")
    if artist["status"] == "suspended":
        raise HTTPException(403, "This artist profile is suspended. Contact Selah support.")
    return artist


class ArtistInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    name: str = Field(min_length=2, max_length=100)
    bio: str = Field(default="", max_length=3000)
    genre: str = Field(default="Christian", min_length=2, max_length=60)


@app.post("/api/studio/artist")
def create_artist(payload: ArtistInput, user=Depends(require_user)):
    if one("SELECT id FROM artists WHERE user_id=?", (user["id"],)):
        raise HTTPException(409, "You already have an artist profile")
    artist_id = uid()
    execute("INSERT INTO artists(id,user_id,name,bio,genre,created) VALUES(?,?,?,?,?,?)", (artist_id, user["id"], payload.name.strip(), payload.bio.strip(), payload.genre, time.time()))
    audit(user, "artist.created", artist_id, {"name": payload.name})
    return one("SELECT * FROM artists WHERE id=?", (artist_id,))


@app.patch("/api/studio/artist")
def update_artist(payload: ArtistInput, user=Depends(require_user)):
    artist = studio_artist(user)
    execute("UPDATE artists SET name=?,bio=?,genre=? WHERE id=?", (payload.name.strip(), payload.bio.strip(), payload.genre, artist["id"]))
    return {"ok": True}


@app.get("/api/studio")
def studio(user=Depends(require_user)):
    artist = one("SELECT * FROM artists WHERE user_id=?", (user["id"],))
    return {"artist": artist, "releases": [catalog_release(r) for r in rows("SELECT * FROM releases WHERE artist_id=? ORDER BY created DESC", (artist["id"],))] if artist else []}


class ReleaseInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    title: str = Field(min_length=1, max_length=150)
    type: Literal["Single", "EP", "Album"] = "Single"
    genre: str = Field(default="Christian", min_length=2, max_length=60)
    description: str = Field(default="", max_length=3000)
    rights_confirmed: bool


@app.post("/api/studio/releases")
def create_release(payload: ReleaseInput, user=Depends(require_user)):
    artist = studio_artist(user)
    if not payload.rights_confirmed:
        raise HTTPException(422, "Confirm that you hold the rights to share this music")
    if len(rows("SELECT id FROM releases WHERE artist_id=? AND status IN ('draft','pending')", (artist["id"],))) >= 30:
        raise HTTPException(429, "You have 30 releases awaiting review. Please finish or submit an existing draft.")
    release_id = uid()
    execute("INSERT INTO releases(id,artist_id,title,type,genre,description,rights_confirmed,created) VALUES(?,?,?,?,?,?,?,?)", (release_id, artist["id"], payload.title.strip(), payload.type, payload.genre, payload.description.strip(), 1, time.time()))
    return {"id": release_id}


def editable_release(release_id, user):
    release = one("SELECT r.*,a.user_id FROM releases r JOIN artists a ON a.id=r.artist_id WHERE r.id=?", (release_id,))
    if not release or release["user_id"] != user["id"]:
        raise HTTPException(404, "Release not found")
    studio_artist(user)
    if release["status"] not in {"draft", "rejected"}:
        raise HTTPException(409, "Only draft or returned releases can be edited")
    return release


async def save_upload(file, image=False):
    maximum = (8 if image else 80) * 1024 * 1024
    temp = STATE / "media" / (uid() + ".upload")
    try:
        count = 0
        with temp.open("wb") as out:
            while chunk := await file.read(65536):
                count += len(chunk)
                if count > maximum:
                    raise HTTPException(413, f"File exceeds the {8 if image else 80} MB limit")
                out.write(chunk)
        if image:
            from PIL import Image, ImageOps
            try:
                with Image.open(temp) as im:
                    if im.format not in {"PNG", "JPEG", "WEBP"} or im.width * im.height > 40_000_000:
                        raise ValueError("Unsupported image")
                    im.load()
                    converted = ImageOps.exif_transpose(im).convert("RGB")
                    converted.thumbnail((1600, 1600))
                    final = uid() + ".jpg"
                    converted.save(STATE / "media" / final, "JPEG", quality=90)
                return final, 0
            except Exception:
                raise HTTPException(422, "Upload a valid JPG, PNG, or WebP image, up to 40 megapixels")
        with temp.open("rb") as handle:
            head = handle.read(16)
        extension = ".wav" if head.startswith(b"RIFF") and head[8:12] == b"WAVE" else ".flac" if head.startswith(b"fLaC") else ".ogg" if head.startswith(b"OggS") else ".m4a" if head[4:8] == b"ftyp" else ".mp3" if head.startswith(b"ID3") or len(head) >= 2 and head[0] == 255 and head[1] & 224 == 224 else None
        if not extension:
            raise HTTPException(422, "Upload an MP3, WAV, FLAC, M4A, or Ogg audio file")
        try:
            if extension == ".wav":
                with wave.open(str(temp)) as recording:
                    duration = recording.getnframes() / recording.getframerate()
                    if recording.getnchannels() > 8 or recording.getsampwidth() > 4:
                        raise ValueError()
                    recording.setpos(max(0, recording.getnframes() - 1))
                    if len(recording.readframes(1)) != recording.getnchannels() * recording.getsampwidth():
                        raise ValueError()
            else:
                result = subprocess.run([os.environ.get("SELAH_FFPROBE", "ffprobe"), "-v", "error", "-protocol_whitelist", "file,pipe", "-show_entries", "format=duration:stream=codec_type", "-of", "json", str(temp)], capture_output=True, text=True, timeout=20, check=True)
                metadata = json.loads(result.stdout)
                duration = float(metadata["format"]["duration"])
                if not any(s["codec_type"] == "audio" for s in metadata.get("streams", [])):
                    raise ValueError()
            if not math.isfinite(duration) or not 1 <= duration <= 1800:
                raise ValueError()
        except (OSError, subprocess.SubprocessError, ValueError, KeyError, wave.Error, EOFError):
            raise HTTPException(422, "The audio could not be read. Use a valid recording between 1 second and 30 minutes.")
        final = uid() + extension
        temp.rename(STATE / "media" / final)
        return final, duration
    finally:
        temp.unlink(missing_ok=True)
        await file.close()


@app.post("/api/studio/releases/{release_id}/artwork")
async def upload_artwork(release_id: str, file: UploadFile = File(...), user=Depends(require_user)):
    editable_release(release_id, user)
    name, _ = await save_upload(file, True)
    execute("UPDATE releases SET artwork=? WHERE id=?", ("media/" + name, release_id))
    return {"artwork": "media/" + name}


@app.post("/api/studio/artist/image")
async def upload_artist_image(file: UploadFile = File(...), kind: Literal['image', 'banner'] = 'image', user=Depends(require_user)):
    artist = studio_artist(user)
    name, _ = await save_upload(file, True)
    execute(f"UPDATE artists SET {kind}=? WHERE id=?", ("media/" + name, artist["id"]))
    return {kind: "media/" + name}


@lru_cache(maxsize=1)
def bible_text():
    return json.loads((ROOT / 'web/assets/bible-kjv.json').read_text())


class BibleBookmark(BaseModel):
    model_config = ConfigDict(extra='forbid')
    book: int = Field(ge=0, le=65)
    chapter: int = Field(ge=1, le=150)
    verse: int = Field(ge=1, le=176)


def check_bible_reference(book, chapter, verse):
    books = bible_text()
    if not 0 <= book < len(books) or not 1 <= chapter <= len(books[book]['chapters']) or not 1 <= verse <= len(books[book]['chapters'][chapter - 1]):
        raise HTTPException(422, 'This verse does not exist in the King James Version')


@app.get('/api/bible/bookmarks')
def bookmarks(user=Depends(require_user)):
    return rows('SELECT book,chapter,verse,created FROM bible_bookmarks WHERE user_id=? ORDER BY created DESC', (user['id'],))


@app.put('/api/bible/bookmarks')
def bookmark_save(payload: BibleBookmark, user=Depends(require_user)):
    check_bible_reference(payload.book, payload.chapter, payload.verse)
    execute('INSERT OR IGNORE INTO bible_bookmarks VALUES(?,?,?,?,?)', (user['id'], payload.book, payload.chapter, payload.verse, time.time()))
    return {'saved': True}


@app.delete('/api/bible/bookmarks/{book}/{chapter}/{verse}')
def bookmark_remove(book: int, chapter: int, verse: int, user=Depends(require_user)):
    check_bible_reference(book, chapter, verse)
    execute('DELETE FROM bible_bookmarks WHERE user_id=? AND book=? AND chapter=? AND verse=?', (user['id'], book, chapter, verse))
    return {'saved': False}


@app.post("/api/studio/releases/{release_id}/tracks")
async def upload_track(release_id: str, file: UploadFile = File(...), user=Depends(require_user)):
    release = editable_release(release_id, user)
    count = one("SELECT COUNT(*) count FROM tracks WHERE release_id=?", (release_id,))["count"]
    if count >= 40:
        raise HTTPException(422, "A release can contain at most 40 tracks")
    name, duration = await save_upload(file)
    track_id = uid()
    title = Path(file.filename or release["title"]).stem[:150]
    execute("INSERT INTO tracks(id,release_id,title,audio,duration,position) VALUES(?,?,?,?,?,?)", (track_id, release_id, title, name, duration, count + 1))
    return {"id": track_id, "title": title, "duration": duration}


@app.post("/api/studio/releases/{release_id}/submit")
def submit_release(release_id: str, user=Depends(require_user)):
    release = editable_release(release_id, user)
    count = one("SELECT COUNT(*) count FROM tracks WHERE release_id=?", (release_id,))["count"]
    if not release["artwork"] or not count or not release["rights_confirmed"]:
        raise HTTPException(422, "Add cover art and at least one audio track, and confirm your rights")
    if release["type"] == "Single" and count > 3:
        raise HTTPException(422, "A single can contain at most 3 tracks")
    execute("UPDATE releases SET status='pending',review_note='' WHERE id=?", (release_id,))
    audit(user, "release.submitted", release_id, {"title": release["title"]})
    return {"ok": True, "status": "pending"}


@app.get("/api/library")
def library(user=Depends(require_user)):
    playlists = rows("SELECT * FROM playlists WHERE user_id=? ORDER BY created", (user["id"],))
    for p in playlists:
        p["tracks"] = [x["track_id"] for x in rows("SELECT pt.track_id FROM playlist_tracks pt JOIN tracks t ON t.id=pt.track_id JOIN releases r ON r.id=t.release_id JOIN artists a ON a.id=r.artist_id WHERE playlist_id=? AND r.status='published' AND a.status='active' ORDER BY pt.position", (p["id"],))]
    return {"likes": [r["track_id"] for r in rows("SELECT l.track_id FROM likes l JOIN tracks t ON t.id=l.track_id JOIN releases r ON r.id=t.release_id JOIN artists a ON a.id=r.artist_id WHERE l.user_id=? AND r.status='published' AND a.status='active' ORDER BY l.created DESC", (user["id"],))], "playlists": playlists, "follows": [r["artist_id"] for r in rows("SELECT artist_id FROM follows WHERE user_id=?", (user["id"],))]}


@app.put("/api/library/likes/{track_id}")
def like(track_id: str, user=Depends(require_user)):
    require_published_track(track_id)
    execute("INSERT OR IGNORE INTO likes VALUES(?,?,?)", (user["id"], track_id, time.time()))
    return {"ok": True}


@app.delete("/api/library/likes/{track_id}")
def unlike(track_id: str, user=Depends(require_user)):
    execute("DELETE FROM likes WHERE user_id=? AND track_id=?", (user["id"], track_id))
    return {"ok": True}


class PlaylistInput(BaseModel):
    name: str = Field(min_length=1, max_length=80)


@app.post("/api/playlists")
def playlist_create(payload: PlaylistInput, user=Depends(require_user)):
    if not payload.name.strip():
        raise HTTPException(422, "Give your playlist a name")
    playlist_id = uid()
    execute("INSERT INTO playlists VALUES(?,?,?,?)", (playlist_id, user["id"], payload.name.strip(), time.time()))
    return {"id": playlist_id}


def own_playlist(playlist_id, user):
    if not one("SELECT id FROM playlists WHERE id=? AND user_id=?", (playlist_id, user["id"])):
        raise HTTPException(404, "Playlist not found")


@app.patch("/api/playlists/{playlist_id}")
def playlist_rename(playlist_id: str, payload: PlaylistInput, user=Depends(require_user)):
    own_playlist(playlist_id, user)
    if not payload.name.strip():
        raise HTTPException(422, "Give your playlist a name")
    execute("UPDATE playlists SET name=? WHERE id=?", (payload.name.strip(), playlist_id))
    return {"ok": True}


@app.delete("/api/playlists/{playlist_id}")
def playlist_delete(playlist_id: str, user=Depends(require_user)):
    own_playlist(playlist_id, user)
    execute("DELETE FROM playlists WHERE id=?", (playlist_id,))
    return {"ok": True}


@app.put("/api/playlists/{playlist_id}/tracks/{track_id}")
def playlist_add(playlist_id: str, track_id: str, user=Depends(require_user)):
    own_playlist(playlist_id, user)
    require_published_track(track_id)
    execute("INSERT OR IGNORE INTO playlist_tracks VALUES(?,?,(SELECT COALESCE(MAX(position),0)+1 FROM playlist_tracks WHERE playlist_id=?))", (playlist_id, track_id, playlist_id))
    return {"ok": True}


@app.delete("/api/playlists/{playlist_id}/tracks/{track_id}")
def playlist_remove(playlist_id: str, track_id: str, user=Depends(require_user)):
    own_playlist(playlist_id, user)
    execute("DELETE FROM playlist_tracks WHERE playlist_id=? AND track_id=?", (playlist_id, track_id))
    return {"ok": True}


@app.put("/api/artists/{artist_id}/follow")
def follow(artist_id: str, user=Depends(require_user)):
    if not one("SELECT id FROM artists WHERE id=? AND status='active'", (artist_id,)):
        raise HTTPException(404, "Artist not found")
    execute("INSERT OR IGNORE INTO follows VALUES(?,?)", (user["id"], artist_id))
    return {"ok": True}


@app.delete("/api/artists/{artist_id}/follow")
def unfollow(artist_id: str, user=Depends(require_user)):
    execute("DELETE FROM follows WHERE user_id=? AND artist_id=?", (user["id"], artist_id))
    return {"ok": True}


class PrayerInput(BaseModel):
    body: str = Field(min_length=3, max_length=2000)
    visibility: Literal["private", "public"] = "private"


@app.get("/api/prayers")
def prayers(user=Depends(optional_user)):
    user_id = user["id"] if user else ""
    return rows("SELECT p.id,p.body,p.visibility,p.status,p.created,u.name,p.user_id=? own,(SELECT COUNT(*) FROM prayer_support WHERE prayer_id=p.id) support,(SELECT COUNT(*) FROM prayer_support WHERE prayer_id=p.id AND user_id=?) supported FROM prayers p JOIN users u ON u.id=p.user_id WHERE (p.visibility='public' AND p.status='approved') OR (p.user_id=? AND p.status!='deleted') ORDER BY p.created DESC LIMIT 200", (user_id, user_id, user_id))


@app.post("/api/prayers")
def prayer_create(payload: PrayerInput, user=Depends(require_user)):
    if not payload.body.strip():
        raise HTTPException(422, "Write your prayer first")
    if one("SELECT COUNT(*) count FROM prayers WHERE user_id=? AND created>?", (user["id"], time.time() - 3600))["count"] >= 10:
        raise HTTPException(429, "You can share up to 10 prayers per hour")
    prayer_id = uid()
    execute("INSERT INTO prayers VALUES(?,?,?,?,?,?)", (prayer_id, user["id"], payload.body.strip(), payload.visibility, "pending" if payload.visibility == "public" else "private", time.time()))
    return {"id": prayer_id}


@app.delete("/api/prayers/{prayer_id}")
def prayer_delete(prayer_id: str, user=Depends(require_user)):
    if not one("SELECT id FROM prayers WHERE id=? AND user_id=?", (prayer_id, user["id"])):
        raise HTTPException(404, "Prayer not found")
    execute("UPDATE prayers SET status='deleted' WHERE id=?", (prayer_id,))
    return {"ok": True}


@app.put("/api/prayers/{prayer_id}/support")
def prayer_support(prayer_id: str, user=Depends(require_user)):
    if not one("SELECT id FROM prayers WHERE id=? AND visibility='public' AND status='approved'", (prayer_id,)):
        raise HTTPException(404, "Prayer not found")
    execute("INSERT OR IGNORE INTO prayer_support VALUES(?,?)", (prayer_id, user["id"]))
    return {"ok": True}


@app.get("/api/admin")
def admin(user=Depends(require_admin)):
    return {"counts": {"listeners": one("SELECT COUNT(*) n FROM users")["n"], "artists": one("SELECT COUNT(*) n FROM artists WHERE demo=0")["n"], "verified": one("SELECT COUNT(*) n FROM artists WHERE badge!='none' AND demo=0")["n"], "pending_releases": one("SELECT COUNT(*) n FROM releases WHERE status='pending'")["n"], "pending_prayers": one("SELECT COUNT(*) n FROM prayers WHERE status='pending'")["n"], "plays": one("SELECT COUNT(*) n FROM plays p JOIN tracks t ON p.track_id=t.id JOIN releases r ON r.id=t.release_id WHERE r.demo=0")["n"]}, "artists": rows("SELECT a.*,u.email FROM artists a LEFT JOIN users u ON a.user_id=u.id WHERE a.demo=0 ORDER BY a.created DESC"), "releases": [catalog_release(r) for r in rows("SELECT r.*,a.name artist_name,a.badge FROM releases r JOIN artists a ON a.id=r.artist_id WHERE r.demo=0 ORDER BY r.created DESC")], "users": rows("SELECT id,email,name,status,created FROM users ORDER BY created DESC LIMIT 500"), "prayers": rows("SELECT p.*,u.name FROM prayers p JOIN users u ON u.id=p.user_id WHERE p.visibility='public' AND p.status!='deleted' ORDER BY p.created DESC LIMIT 200"), "audit": rows("SELECT * FROM audit ORDER BY created DESC LIMIT 100")}


class AdminArtist(BaseModel):
    badge: Literal["none", "verified", "official"]
    status: Literal["pending", "active", "suspended"]
    note: str = Field(min_length=3, max_length=1000)


@app.patch("/api/admin/artists/{artist_id}")
def artist_moderate(artist_id: str, payload: AdminArtist, user=Depends(require_admin)):
    artist = one("SELECT * FROM artists WHERE id=?", (artist_id,))
    if not artist:
        raise HTTPException(404, "Artist not found")
    execute("UPDATE artists SET badge=?,status=? WHERE id=?", (payload.badge, payload.status, artist_id))
    audit(user, "artist.moderated", artist_id, {"before": {"badge": artist["badge"], "status": artist["status"]}, "after": payload.model_dump()})
    return {"ok": True}


class AdminRelease(BaseModel):
    status: Literal["draft", "pending", "published", "rejected", "hidden"]
    featured: bool = False
    note: str = Field(min_length=3, max_length=1000)


@app.patch("/api/admin/releases/{release_id}")
def release_moderate(release_id: str, payload: AdminRelease, user=Depends(require_admin)):
    release = one("SELECT r.*,a.status artist_status FROM releases r JOIN artists a ON a.id=r.artist_id WHERE r.id=?", (release_id,))
    if not release:
        raise HTTPException(404, "Release not found")
    if payload.status == "published" and (release["artist_status"] != "active" or not release["rights_confirmed"] or not release["artwork"] or not one("SELECT id FROM tracks WHERE release_id=?", (release_id,))):
        raise HTTPException(422, "Activate the artist, confirm rights, and add artwork and audio before publishing")
    execute("UPDATE releases SET status=?,featured=?,review_note=? WHERE id=?", (payload.status, int(payload.featured), payload.note, release_id))
    audit(user, "release.moderated", release_id, {"before": release["status"], "after": payload.model_dump()})
    return {"ok": True}


class AdminPrayer(BaseModel):
    status: Literal["approved", "hidden", "pending"]


@app.patch("/api/admin/prayers/{prayer_id}")
def moderate_prayer(prayer_id: str, payload: AdminPrayer, user=Depends(require_admin)):
    if not one("SELECT id FROM prayers WHERE id=? AND visibility='public' AND status!='deleted'", (prayer_id,)):
        raise HTTPException(404, "Public prayer not found")
    execute("UPDATE prayers SET status=? WHERE id=?", (payload.status, prayer_id))
    audit(user, "prayer.moderated", prayer_id, payload.model_dump())
    return {"ok": True}


class AdminUser(BaseModel):
    status: Literal["active", "suspended"]


@app.patch("/api/admin/users/{user_id}")
def moderate_user(user_id: str, payload: AdminUser, user=Depends(require_admin)):
    if user_id.startswith("trb-"):
        raise HTTPException(422, "TRB staff accounts are managed in TRB")
    if not one("SELECT id FROM users WHERE id=?", (user_id,)):
        raise HTTPException(404, "Listener not found")
    with database() as c:
        c.execute("UPDATE users SET status=? WHERE id=?", (payload.status, user_id))
        if payload.status == "suspended":
            c.execute("DELETE FROM sessions WHERE user_id=?", (user_id,))
    audit(user, "user.moderated", user_id, payload.model_dump())
    return {"ok": True}


@app.get("/media/{filename}")
def image_file(filename: str):
    if not re.fullmatch(r"[a-f0-9]{32}\.jpg", filename):
        raise HTTPException(404)
    file = STATE / "media" / filename
    if not file.is_file():
        raise HTTPException(404)
    return FileResponse(file, media_type="image/jpeg")


def active_imports():
    if not one("SELECT release_id FROM trb_release_links LIMIT 1"):
        return set()
    key = os.environ.get("SELAH_BRIDGE_KEY", "")
    if not key:
        return set()
    try:
        with httpx.Client(timeout=8, trust_env=False) as client:
            response = client.get(TRB_API + "/selah/bridge/active-releases", headers={"Authorization": "Bearer " + key})
            response.raise_for_status()
        return {(r["user_id"], r["release_id"]) for r in response.json()["items"]}
    except (httpx.HTTPError, ValueError, KeyError):
        return set()  # Sharing fails closed while current permission cannot be checked.


def import_permitted(release_id):
    source = one("SELECT * FROM trb_release_links WHERE release_id=?", (release_id,))
    return not source or (source["user_id"], source["source_release_id"]) in active_imports()


def bridge_auth(request):
    key = os.environ.get("SELAH_BRIDGE_KEY", "")
    if not key or not hmac.compare_digest(request.headers.get("authorization", ""), "Bearer " + key):
        raise HTTPException(401, "Catalog connection authorization required")


class TRBSyncInput(BaseModel):
    user_id: str = Field(pattern=r"^[A-Za-z0-9_-]{1,100}$")


@app.post("/api/internal/trb-sync")
async def trb_sync(payload: TRBSyncInput, request: Request, background: BackgroundTasks):
    bridge_auth(request)
    job_id = uid()
    execute("INSERT INTO trb_sync_jobs VALUES(?,?,?,?,?)", (job_id, payload.user_id, "queued", None, time.time()))
    background.add_task(run_trb_sync, job_id)
    return {"id": job_id, "status": "queued"}


sync_lock = asyncio.Lock()


async def imported_file(client, url, name, image=False):
    maximum = (8 if image else 80) * 1024 * 1024
    with tempfile.SpooledTemporaryFile(max_size=1024 * 1024) as handle:
        size = 0
        async with client.stream("GET", url) as response:
            response.raise_for_status()
            async for chunk in response.aiter_bytes(65536):
                size += len(chunk)
                if size > maximum:
                    raise ValueError("An original media file exceeds Selah’s upload limit")
                handle.write(chunk)
        handle.seek(0)
        return await save_upload(UploadFile(file=handle, filename=name), image)


async def run_trb_sync(job_id):
    async with sync_lock:
        job = one("SELECT * FROM trb_sync_jobs WHERE id=?", (job_id,))
        if not job or job["status"] not in {"queued", "processing"}:
            return
        execute("UPDATE trb_sync_jobs SET status='processing',error=NULL WHERE id=?", (job_id,))
        user_id = job["user_id"]
        key = os.environ.get("SELAH_BRIDGE_KEY", "")
        revision = ""
        status, error = "awaiting_review", None
        try:
            async with httpx.AsyncClient(timeout=180, headers={"Authorization": "Bearer " + key}, trust_env=False, follow_redirects=False) as client:
                response = await client.get(TRB_API + "/selah/bridge/export/" + user_id)
                response.raise_for_status()
                source = response.json()
                revision = source.get("revision", "")
                selected = {r["id"] for r in source["releases"]} if source["active"] else set()
                for old in rows("SELECT * FROM trb_release_links WHERE user_id=?", (user_id,)):
                    if old["source_release_id"] not in selected:
                        execute("UPDATE releases SET status='hidden',featured=0 WHERE id=?", (old["release_id"],))
                if not source["active"]:
                    status = "withdrawn"
                else:
                    local_user = "trb-" + user_id
                    execute("INSERT OR IGNORE INTO users(id,email,name,password,created) VALUES(?,?,?,?,?)", (local_user, "trb:" + source["email"], source["artist_name"], "!trb-managed", time.time()))
                    artist = one("SELECT * FROM artists WHERE user_id=?", (local_user,))
                    artist_id = artist["id"] if artist else "trb-" + hashlib.sha256(user_id.encode()).hexdigest()[:32]
                    if not artist:
                        execute("INSERT INTO artists(id,user_id,name,bio,genre,created) VALUES(?,?,?,?,?,?)", (artist_id, local_user, source["artist_name"], "", "Christian", time.time()))
                    for release in source["releases"]:
                        prior = one("SELECT r.* FROM releases r JOIN trb_release_links l ON l.release_id=r.id WHERE l.user_id=? AND l.source_release_id=?", (user_id, release["id"]))
                        if prior and prior["artwork"] and one("SELECT COUNT(*) count FROM tracks WHERE release_id=?", (prior["id"],))["count"] == len(release["tracks"]):
                            if prior["status"] == "hidden":
                                execute("UPDATE releases SET status='pending',review_note='TRB artist renewed permission; review required' WHERE id=?", (prior["id"],))
                            continue
                        local_release = "trb-" + hashlib.sha256((user_id + ":" + release["id"]).encode()).hexdigest()[:32]
                        release_type = str(release.get("type") or "Single").title()
                        if release_type not in {"Single", "Ep", "Album"}:
                            release_type = "Single" if len(release["tracks"]) <= 3 else "Album"
                        if release_type == "Ep":
                            release_type = "EP"
                        execute("INSERT OR IGNORE INTO releases(id,artist_id,title,type,genre,rights_confirmed,status,created) VALUES(?,?,?,?,?,?,?,?)", (local_release, artist_id, release["title"], release_type, release["genre"], 1, "draft", time.time()))
                        execute("INSERT OR IGNORE INTO trb_release_links VALUES(?,?,?)", (local_release, user_id, release["id"]))
                        media_url = TRB_API + "/selah/bridge/media/" + user_id + "/" + quote(release["id"], safe="")
                        art, _ = await imported_file(client, media_url + "/artwork/1", "artwork.jpg", True)
                        execute("UPDATE releases SET artwork=? WHERE id=?", ("media/" + art, local_release))
                        for track in release["tracks"]:
                            track_id = "trb-" + hashlib.sha256((local_release + ":" + str(track["number"])).encode()).hexdigest()[:32]
                            if one("SELECT id FROM tracks WHERE id=?", (track_id,)):
                                continue
                            audio_name, duration = await imported_file(client, media_url + "/audio/" + str(track["number"]), track["title"])
                            execute("INSERT INTO tracks VALUES(?,?,?,?,?,?)", (track_id, local_release, track["title"], audio_name, duration, track["number"]))
                        # Consent is checked again before moving an imported release into review.
                        fresh = await client.get(TRB_API + "/selah/bridge/export/" + user_id)
                        fresh.raise_for_status()
                        latest = fresh.json()
                        allowed = latest.get("active") and release["id"] in {r["id"] for r in latest.get("releases", [])}
                        execute("UPDATE releases SET status=?,review_note=? WHERE id=?", ("pending" if allowed else "hidden", "Imported from the artist’s explicitly selected TRB releases. Review before publishing.", local_release))
                        audit({"id": local_user}, "release.imported_with_consent", local_release, {"source_release_id": release["id"], "consent_revision": revision})
                await client.post(TRB_API + "/selah/bridge/report", json={"user_id": user_id, "revision": revision, "status": status, "error": None})
            execute("UPDATE trb_sync_jobs SET status='complete' WHERE id=?", (job_id,))
        except Exception:
            error = "Some original artwork or audio could not be imported. Your permission is saved; contact TRB support or retry your selection."
            execute("UPDATE trb_sync_jobs SET status='failed',error=? WHERE id=?", (error, job_id))
            try:
                async with httpx.AsyncClient(timeout=10, trust_env=False) as client:
                    await client.post(TRB_API + "/selah/bridge/report", headers={"Authorization": "Bearer " + key}, json={"user_id": user_id, "revision": revision, "status": "needs_attention", "error": error})
            except httpx.HTTPError:
                pass


async def recover_imports():
    for job in rows("SELECT id FROM trb_sync_jobs WHERE status IN ('queued','processing')"):
        asyncio.create_task(run_trb_sync(job["id"]))


@app.get("/assets/preview-{number}.wav")
def demo_audio(number: int):
    if not SEED_DEMOS or not 0 <= number < 8:
        raise HTTPException(404)
    return FileResponse(ROOT / "web" / "assets" / f"preview-{number}.wav")


@app.get("/")
def index():
    return FileResponse(ROOT / "web" / "index.html", headers={"Cache-Control": "no-store"})


@app.get("/app.js")
def javascript():
    return FileResponse(ROOT / "web" / "app.js", media_type="application/javascript", headers={"Cache-Control": "no-cache"})


@app.get("/style.css")
def stylesheet():
    return FileResponse(ROOT / "web" / "style.css", media_type="text/css", headers={"Cache-Control": "no-cache"})


@app.get('/listen.css')
def listening_stylesheet():
    return FileResponse(ROOT / 'web/listen.css', media_type='text/css', headers={'Cache-Control': 'no-cache'})


app.mount("/assets", StaticFiles(directory=ROOT / "web" / "assets"), name="assets")
application = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
application.mount("/selah", app)
application.add_event_handler("startup", recover_imports)
