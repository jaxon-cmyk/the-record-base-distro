from __future__ import annotations

import asyncio
import hashlib
import hmac
import secrets
from datetime import datetime, timedelta, timezone
from typing import Any

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError, VerifyMismatchError
from fastapi import HTTPException, Request, Response, status

from .config import get_settings


ACCESS_COOKIE = "crm_access"
REFRESH_COOKIE = "crm_refresh"
CSRF_COOKIE = "crm_csrf"
CSRF_HEADER = "X-CSRF-Token"
JWT_ALGORITHM = "HS256"

password_hasher = PasswordHasher(time_cost=3, memory_cost=65_536, parallelism=2)
_password_semaphore: asyncio.Semaphore | None = None


def _hash_semaphore() -> asyncio.Semaphore:
    global _password_semaphore
    if _password_semaphore is None:
        _password_semaphore = asyncio.Semaphore(
            get_settings().password_hash_concurrency
        )
    return _password_semaphore


def hash_password(password: str) -> str:
    return password_hasher.hash(password)


def verify_password(password: str, password_hash: str) -> bool:
    try:
        return password_hasher.verify(password_hash, password)
    except (VerifyMismatchError, VerificationError, InvalidHashError):
        return False


async def hash_password_async(password: str) -> str:
    async with _hash_semaphore():
        return await asyncio.to_thread(hash_password, password)


async def verify_password_async(password: str, password_hash: str) -> bool:
    async with _hash_semaphore():
        return await asyncio.to_thread(verify_password, password, password_hash)


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def create_action_token(identifier: str, purpose: str, subject: str) -> str:
    """Create a reproducible opaque token without persisting raw token material."""

    settings = get_settings()
    secret = settings.action_token_secret or settings.refresh_secret
    message = f"{identifier}:{purpose}:{subject}".encode("utf-8")
    signature = hmac.new(secret.encode("utf-8"), message, hashlib.sha256).hexdigest()
    return f"{identifier}.{signature}"


def new_csrf_token() -> str:
    return secrets.token_urlsafe(32)


def create_token(
    *, user_id: str, token_type: str, csrf_token: str, jti: str, ttl_seconds: int
) -> tuple[str, datetime]:
    settings = get_settings()
    now = utc_now()
    expires_at = now + timedelta(seconds=ttl_seconds)
    secret = settings.jwt_secret if token_type == "access" else settings.refresh_secret
    payload = {
        "sub": user_id,
        "typ": token_type,
        "jti": jti,
        "csrf": hash_token(csrf_token),
        "iat": int(now.timestamp()),
        "nbf": int(now.timestamp()),
        "exp": int(expires_at.timestamp()),
        "iss": "crm-api",
        "aud": "crm-web",
    }
    return jwt.encode(payload, secret, algorithm=JWT_ALGORITHM), expires_at


def decode_token(token: str, expected_type: str) -> dict[str, Any]:
    settings = get_settings()
    secret = settings.jwt_secret if expected_type == "access" else settings.refresh_secret
    try:
        payload = jwt.decode(
            token,
            secret,
            algorithms=[JWT_ALGORITHM],
            issuer="crm-api",
            audience="crm-web",
        )
    except jwt.PyJWTError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired session",
        ) from exc
    if payload.get("typ") != expected_type or not payload.get("sub"):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid session token",
        )
    return payload


def require_csrf(request: Request, payload: dict[str, Any]) -> None:
    cookie_value = request.cookies.get(CSRF_COOKIE)
    header_value = request.headers.get(CSRF_HEADER)
    if (
        not cookie_value
        or not header_value
        or not hmac.compare_digest(cookie_value, header_value)
        or not hmac.compare_digest(hash_token(cookie_value), str(payload.get("csrf", "")))
    ):
        raise HTTPException(status_code=403, detail="CSRF validation failed")


def set_session_cookies(
    response: Response, *, access_token: str, refresh_token: str, csrf_token: str
) -> None:
    settings = get_settings()
    common = {
        "secure": settings.cookie_secure,
        "samesite": settings.cookie_samesite,
        "path": "/",
    }
    response.set_cookie(
        ACCESS_COOKIE,
        access_token,
        httponly=True,
        max_age=settings.access_token_ttl_seconds,
        **common,
    )
    response.set_cookie(
        REFRESH_COOKIE,
        refresh_token,
        httponly=True,
        max_age=settings.refresh_token_ttl_seconds,
        **common,
    )
    response.set_cookie(
        CSRF_COOKIE,
        csrf_token,
        httponly=False,
        max_age=settings.refresh_token_ttl_seconds,
        **common,
    )


def clear_session_cookies(response: Response) -> None:
    settings = get_settings()
    common = {
        "secure": settings.cookie_secure,
        "samesite": settings.cookie_samesite,
        "path": "/",
    }
    response.delete_cookie(ACCESS_COOKIE, httponly=True, **common)
    response.delete_cookie(REFRESH_COOKIE, httponly=True, **common)
    response.delete_cookie(CSRF_COOKIE, httponly=False, **common)
