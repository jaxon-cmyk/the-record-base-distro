from __future__ import annotations

import asyncio
import hashlib
import time
from functools import lru_cache
from typing import Literal

from redis.asyncio import Redis
from redis.exceptions import RedisError

from .config import get_settings
from .providers import GoogleOAuthError


GoogleQuotaPriority = Literal["normal", "recovery"]
_WINDOW_SECONDS = 60
_COOLDOWN_SECONDS = 60
_COUNTER_TTL_SECONDS = _WINDOW_SECONDS * 2
_MAX_MEMORY_COUNTERS = 10_000
_CONSUME_SCRIPT = """
local current = tonumber(redis.call('GET', KEYS[1]) or '0')
local request_limit = tonumber(ARGV[1])
if current >= request_limit then
  return 0
end
current = redis.call('INCR', KEYS[1])
if current == 1 then
  redis.call('EXPIRE', KEYS[1], tonumber(ARGV[2]))
end
return 1
"""


@lru_cache(maxsize=4)
def _redis(url: str) -> Redis:
    return Redis.from_url(url, decode_responses=True)


class GoogleProviderQuotaGuard:
    """Shared Google-project guard with reserved retry/recovery headroom.

    Every outbound HTTP request consumes the project bucket. Workspace
    operations also consume a workspace bucket before any provider call. In
    production Redis is the shared authority across API and worker processes;
    provider work fails closed if that authority cannot be reached.
    """

    def __init__(self) -> None:
        self._memory: dict[str, tuple[int, float]] = {}
        self._memory_cooldowns: dict[str, float] = {}
        self._lock = asyncio.Lock()

    @staticmethod
    def _digest(value: str) -> str:
        return hashlib.sha256(value.encode()).hexdigest()[:32]

    def _project_namespace(self) -> str:
        settings = get_settings()
        client_id = (settings.google_client_id or "unconfigured").strip()
        return self._digest(f"{settings.environment.lower()}:{client_id}")

    def _counter_key(self, scope: str) -> str:
        bucket = int(time.time() // _WINDOW_SECONDS)
        return f"crm:google-quota:{self._project_namespace()}:{scope}:{bucket}"

    def _cooldown_key(self) -> str:
        return f"crm:google-quota:{self._project_namespace()}:cooldown"

    @staticmethod
    def _effective_limit(hard_limit: int, priority: GoogleQuotaPriority) -> int:
        if priority == "recovery":
            return hard_limit
        reserve = get_settings().google_quota_recovery_reserve_percent
        return max(1, hard_limit * (100 - reserve) // 100)

    async def _consume_memory(self, key: str, limit: int) -> bool:
        now = time.monotonic()
        async with self._lock:
            if len(self._memory) >= _MAX_MEMORY_COUNTERS:
                self._memory = {
                    item_key: value
                    for item_key, value in self._memory.items()
                    if value[1] > now
                }
            count, expires_at = self._memory.get(
                key, (0, now + _COUNTER_TTL_SECONDS)
            )
            if expires_at <= now:
                count, expires_at = 0, now + _COUNTER_TTL_SECONDS
            if count >= limit:
                return False
            self._memory[key] = (count + 1, expires_at)
            return True

    async def _consume(self, key: str, limit: int) -> bool:
        settings = get_settings()
        if not settings.redis_url:
            return await self._consume_memory(key, limit)
        try:
            result = await _redis(settings.redis_url).eval(
                _CONSUME_SCRIPT,
                1,
                key,
                limit,
                _COUNTER_TTL_SECONDS,
            )
        except RedisError:
            raise GoogleOAuthError(
                "quota_guard_unavailable", retryable=True
            ) from None
        return int(result or 0) == 1

    async def _cooldown_active(self) -> bool:
        settings = get_settings()
        key = self._cooldown_key()
        if not settings.redis_url:
            async with self._lock:
                expires_at = self._memory_cooldowns.get(key, 0.0)
                if expires_at <= time.monotonic():
                    self._memory_cooldowns.pop(key, None)
                    return False
                return True
        try:
            return bool(await _redis(settings.redis_url).exists(key))
        except RedisError:
            raise GoogleOAuthError(
                "quota_guard_unavailable", retryable=True
            ) from None

    async def check_project(
        self, priority: GoogleQuotaPriority = "normal"
    ) -> None:
        settings = get_settings()
        if priority == "normal" and await self._cooldown_active():
            raise GoogleOAuthError("rate_limited", retryable=True, status_code=429)
        hard_limit = settings.google_project_request_limit_per_minute
        allowed = await self._consume(
            self._counter_key("project"),
            self._effective_limit(hard_limit, priority),
        )
        if not allowed:
            raise GoogleOAuthError("rate_limited", retryable=True, status_code=429)

    async def check_workspace(
        self,
        workspace_id: str,
        priority: GoogleQuotaPriority = "normal",
    ) -> None:
        settings = get_settings()
        hard_limit = settings.google_workspace_request_limit_per_minute
        workspace_key = self._digest(workspace_id)
        allowed = await self._consume(
            self._counter_key(f"workspace:{workspace_key}"),
            self._effective_limit(hard_limit, priority),
        )
        if not allowed:
            raise GoogleOAuthError("rate_limited", retryable=True, status_code=429)

    async def observe_response(self, status_code: int) -> None:
        if status_code not in {403, 429}:
            return
        settings = get_settings()
        key = self._cooldown_key()
        if not settings.redis_url:
            async with self._lock:
                self._memory_cooldowns[key] = (
                    time.monotonic() + _COOLDOWN_SECONDS
                )
            return
        try:
            await _redis(settings.redis_url).set(
                key, "1", ex=_COOLDOWN_SECONDS
            )
        except RedisError:
            # The provider response still controls this request. The next
            # request's fail-closed quota check will surface Redis unavailability.
            return

    async def clear_local_state(self) -> None:
        async with self._lock:
            self._memory.clear()
            self._memory_cooldowns.clear()


google_provider_quota_guard = GoogleProviderQuotaGuard()
