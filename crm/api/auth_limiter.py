from __future__ import annotations

import asyncio
import hashlib
import time

from fastapi import HTTPException
from redis.asyncio import Redis
from redis.exceptions import RedisError

from .config import get_settings


class LoginRateLimiter:
    def __init__(self) -> None:
        self.settings = get_settings()
        self.redis = (
            Redis.from_url(self.settings.redis_url, decode_responses=True)
            if self.settings.redis_url
            else None
        )
        self._memory: dict[str, tuple[int, float]] = {}
        self._lock = asyncio.Lock()

    @staticmethod
    def _digest(value: str) -> str:
        return hashlib.sha256(value.encode("utf-8")).hexdigest()[:32]

    def _keys(self, ip_address: str, email: str) -> tuple[str, str]:
        return (
            f"crm:login:ip:{self._digest(ip_address)}",
            f"crm:login:email:{self._digest(email.lower())}",
        )

    async def _memory_check(
        self,
        keys: tuple[str, ...],
        *,
        limits: tuple[int, ...],
        window_seconds: int,
    ) -> bool:
        now = time.monotonic()
        async with self._lock:
            allowed = True
            for key, limit in zip(keys, limits, strict=True):
                count, expires_at = self._memory.get(key, (0, 0.0))
                if expires_at <= now:
                    count = 0
                    expires_at = now + window_seconds
                count += 1
                self._memory[key] = (count, expires_at)
                if count > limit:
                    allowed = False
            return allowed

    async def check(self, ip_address: str, email: str) -> None:
        keys = self._keys(ip_address or "unknown", email)
        if self.redis:
            try:
                async with self.redis.pipeline(transaction=True) as pipeline:
                    for key in keys:
                        pipeline.incr(key)
                        pipeline.expire(
                            key, self.settings.login_window_seconds, nx=True
                        )
                    results = await pipeline.execute()
                counts = (int(results[0]), int(results[2]))
                allowed = (
                    counts[0] <= self.settings.login_ip_attempt_limit
                    and counts[1] <= self.settings.login_attempt_limit
                )
            except RedisError as exc:
                if self.settings.environment.lower() == "production":
                    raise HTTPException(
                        status_code=503,
                        detail="Authentication protection is temporarily unavailable",
                    ) from exc
                allowed = await self._memory_check(
                    keys,
                    limits=(
                        self.settings.login_ip_attempt_limit,
                        self.settings.login_attempt_limit,
                    ),
                    window_seconds=self.settings.login_window_seconds,
                )
        else:
            allowed = await self._memory_check(
                keys,
                limits=(
                    self.settings.login_ip_attempt_limit,
                    self.settings.login_attempt_limit,
                ),
                window_seconds=self.settings.login_window_seconds,
            )
        if not allowed:
            raise HTTPException(
                status_code=429,
                detail="Too many login attempts; try again later",
                headers={"Retry-After": str(self.settings.login_window_seconds)},
            )

    async def reset_email(self, email: str) -> None:
        key = self._keys("unused", email)[1]
        if self.redis:
            try:
                await self.redis.delete(key)
            except RedisError:
                if self.settings.environment.lower() == "production":
                    return
        async with self._lock:
            self._memory.pop(key, None)

    async def check_signup(self, ip_address: str) -> None:
        key = f"crm:signup:ip:{self._digest(ip_address or 'unknown')}"
        if self.redis:
            try:
                async with self.redis.pipeline(transaction=True) as pipeline:
                    pipeline.incr(key)
                    pipeline.expire(
                        key, self.settings.signup_window_seconds, nx=True
                    )
                    results = await pipeline.execute()
                allowed = int(results[0]) <= self.settings.signup_attempt_limit
            except RedisError as exc:
                if self.settings.environment.lower() == "production":
                    raise HTTPException(
                        status_code=503,
                        detail="Authentication protection is temporarily unavailable",
                    ) from exc
                allowed = await self._memory_check(
                    (key,),
                    limits=(self.settings.signup_attempt_limit,),
                    window_seconds=self.settings.signup_window_seconds,
                )
        else:
            allowed = await self._memory_check(
                (key,),
                limits=(self.settings.signup_attempt_limit,),
                window_seconds=self.settings.signup_window_seconds,
            )
        if not allowed:
            raise HTTPException(
                status_code=429,
                detail="Too many signup attempts; try again later",
                headers={"Retry-After": str(self.settings.signup_window_seconds)},
            )

    async def check_account_action(
        self, ip_address: str, email: str, purpose: str
    ) -> None:
        """Rate-limit reset/verification delivery without sharing login counters."""

        keys = (
            f"crm:account-action:{purpose}:ip:{self._digest(ip_address or 'unknown')}",
            f"crm:account-action:{purpose}:email:{self._digest(email.lower())}",
        )
        limits = (self.settings.login_ip_attempt_limit, self.settings.login_attempt_limit)
        if self.redis:
            try:
                async with self.redis.pipeline(transaction=True) as pipeline:
                    for key in keys:
                        pipeline.incr(key)
                        pipeline.expire(key, self.settings.login_window_seconds, nx=True)
                    results = await pipeline.execute()
                allowed = int(results[0]) <= limits[0] and int(results[2]) <= limits[1]
            except RedisError as exc:
                if self.settings.environment.lower() == "production":
                    raise HTTPException(
                        status_code=503,
                        detail="Authentication protection is temporarily unavailable",
                    ) from exc
                allowed = await self._memory_check(
                    keys, limits=limits, window_seconds=self.settings.login_window_seconds
                )
        else:
            allowed = await self._memory_check(
                keys, limits=limits, window_seconds=self.settings.login_window_seconds
            )
        if not allowed:
            raise HTTPException(
                status_code=429,
                detail="Too many requests; try again later",
                headers={"Retry-After": str(self.settings.login_window_seconds)},
            )


login_rate_limiter = LoginRateLimiter()


class PublicWriteRateLimiter:
    """Bound anonymous public requests without retaining raw PII."""

    def __init__(self) -> None:
        self.settings = get_settings()
        self.redis = (
            Redis.from_url(self.settings.redis_url, decode_responses=True)
            if self.settings.redis_url
            else None
        )
        self._memory: dict[str, tuple[int, float]] = {}
        self._lock = asyncio.Lock()

    @staticmethod
    def _digest(value: str) -> str:
        return hashlib.sha256(value.encode("utf-8")).hexdigest()[:32]

    async def _memory_increment(self, key: str, limit: int) -> bool:
        now = time.monotonic()
        async with self._lock:
            count, expires_at = self._memory.get(key, (0, 0.0))
            if expires_at <= now:
                count = 0
                expires_at = now + self.settings.public_write_window_seconds
            count += 1
            self._memory[key] = (count, expires_at)
            return count <= limit

    async def _increment(self, key: str, limit: int) -> bool:
        if self.redis:
            try:
                async with self.redis.pipeline(transaction=True) as pipeline:
                    pipeline.incr(key)
                    pipeline.expire(
                        key, self.settings.public_write_window_seconds, nx=True
                    )
                    results = await pipeline.execute()
                return int(results[0]) <= limit
            except RedisError as exc:
                if self.settings.environment.lower() == "production":
                    raise HTTPException(
                        status_code=503,
                        detail="Public request protection is temporarily unavailable",
                    ) from exc
        return await self._memory_increment(key, limit)

    async def check(
        self,
        *,
        purpose: str,
        ip_address: str,
        target: str,
        identity: str,
    ) -> None:
        purpose_key = self._digest(purpose)
        ip_key = f"crm:public-write:{purpose_key}:ip:{self._digest(ip_address or 'unknown')}"
        if not await self._increment(ip_key, self.settings.public_write_ip_limit):
            raise HTTPException(
                status_code=429,
                detail="Too many public requests; try again later",
                headers={"Retry-After": str(self.settings.public_write_window_seconds)},
            )

        identity_key = (
            f"crm:public-write:{purpose_key}:identity:"
            f"{self._digest(f'{target.lower()}:{identity.lower()}')}"
        )
        if not await self._increment(
            identity_key, self.settings.public_write_identity_limit
        ):
            raise HTTPException(
                status_code=429,
                detail="Too many public requests; try again later",
                headers={"Retry-After": str(self.settings.public_write_window_seconds)},
            )

    async def check_read(
        self,
        *,
        purpose: str,
        ip_address: str,
        target: str,
        variant: str,
    ) -> None:
        """Protect provider-backed reads with a roomier, separately keyed quota."""

        purpose_key = self._digest(purpose)
        ip_limit = max(60, self.settings.public_write_ip_limit * 4)
        # A popular booking day must not become unavailable after only a few
        # dozen legitimate visitors. The calendar-wide ceiling remains the
        # hard provider-amplification guard; this bucket limits one date without
        # being lower than a normal per-IP browsing allowance.
        variant_limit = max(120, self.settings.public_read_target_limit // 2)
        # This calendar-wide ceiling prevents date-variant amplification while
        # remaining high enough for normal cached slot browsing and bookings.
        aggregate_target_limit = self.settings.public_read_target_limit
        ip_key = (
            f"crm:public-read:{purpose_key}:ip:"
            f"{self._digest(ip_address or 'unknown')}"
        )
        if not await self._increment(ip_key, ip_limit):
            raise HTTPException(
                status_code=429,
                detail="Too many availability requests; try again later",
                headers={"Retry-After": str(self.settings.public_write_window_seconds)},
            )
        aggregate_target_key = (
            f"crm:public-read:{purpose_key}:target-all:"
            f"{self._digest(target.lower())}"
        )
        if not await self._increment(
            aggregate_target_key, aggregate_target_limit
        ):
            raise HTTPException(
                status_code=429,
                detail="Too many availability requests; try again later",
                headers={"Retry-After": str(self.settings.public_write_window_seconds)},
            )
        target_key = (
            f"crm:public-read:{purpose_key}:target:"
            f"{self._digest(f'{target.lower()}:{variant.lower()}')}"
        )
        if not await self._increment(target_key, variant_limit):
            raise HTTPException(
                status_code=429,
                detail="Too many availability requests; try again later",
                headers={"Retry-After": str(self.settings.public_write_window_seconds)},
            )

    async def clear_local_state(self) -> None:
        """Reset only the process-local fallback used by isolated test runs."""

        async with self._lock:
            self._memory.clear()


public_write_rate_limiter = PublicWriteRateLimiter()
