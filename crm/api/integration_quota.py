from __future__ import annotations

import asyncio
import hashlib
import time
from functools import lru_cache
from typing import Literal

from redis.asyncio import Redis
from redis.exceptions import RedisError

from .config import get_settings


CredentialQuotaPriority = Literal["normal", "recovery"]
_PROVIDER_WINDOW_SECONDS = 60
_WORKSPACE_WINDOW_SECONDS = 3_600
_RECIPIENT_WINDOW_SECONDS = 86_400
_COOLDOWN_SECONDS = 60
_MAX_MEMORY_COUNTERS = 20_000
_CONSUME_MANY_SCRIPT = """
for index, key in ipairs(KEYS) do
  local current = tonumber(redis.call('GET', key) or '0')
  local request_limit = tonumber(ARGV[((index - 1) * 2) + 1])
  if current >= request_limit then
    return index
  end
end
for index, key in ipairs(KEYS) do
  local current = redis.call('INCR', key)
  if current == 1 then
    redis.call('EXPIRE', key, tonumber(ARGV[((index - 1) * 2) + 2]))
  end
end
return 0
"""


class CredentialQuotaError(RuntimeError):
    def __init__(self, code: str, *, retry_after_seconds: int) -> None:
        self.code = code
        self.retry_after_seconds = retry_after_seconds
        super().__init__(f"Credential provider quota guard failed: {code}")


@lru_cache(maxsize=4)
def _redis(url: str) -> Redis:
    return Redis.from_url(url, decode_responses=True)


class CredentialProviderQuotaGuard:
    """Shared, privacy-safe caps around provider-backed credential checks.

    Production uses Redis as the cross-process authority and fails closed when
    it is unavailable. Raw workspace, user, and recipient values are never put
    into Redis keys. Normal traffic leaves explicit recovery headroom.
    """

    def __init__(self) -> None:
        self._memory: dict[str, tuple[int, float]] = {}
        self._memory_cooldowns: dict[str, float] = {}
        self._lock = asyncio.Lock()

    @staticmethod
    def _digest(value: str) -> str:
        return hashlib.sha256(value.encode("utf-8")).hexdigest()[:32]

    @staticmethod
    def _effective_limit(hard_limit: int, priority: CredentialQuotaPriority) -> int:
        if priority == "recovery":
            return hard_limit
        reserve = get_settings().provider_credential_recovery_reserve_percent
        return max(1, hard_limit * (100 - reserve) // 100)

    def _counter_key(
        self, *, provider: str, scope: str, window_seconds: int
    ) -> str:
        settings = get_settings()
        bucket = int(time.time() // window_seconds)
        namespace = self._digest(settings.environment.lower())
        return f"crm:credential-quota:{namespace}:{provider}:{scope}:{bucket}"

    def _cooldown_key(self, provider: str, workspace_id: str) -> str:
        settings = get_settings()
        namespace = self._digest(settings.environment.lower())
        workspace = self._digest(workspace_id)
        return (
            f"crm:credential-quota:{namespace}:{provider}:"
            f"workspace:{workspace}:cooldown"
        )

    async def _consume_many_memory(
        self, checks: list[tuple[str, int, int, int]]
    ) -> int | None:
        now = time.monotonic()
        async with self._lock:
            if len(self._memory) >= _MAX_MEMORY_COUNTERS:
                self._memory = {
                    item_key: value
                    for item_key, value in self._memory.items()
                    if value[1] > now
                }
            current_values: list[tuple[int, float]] = []
            for index, (key, limit, ttl, _) in enumerate(checks):
                count, expires_at = self._memory.get(key, (0, now + ttl))
                if expires_at <= now:
                    count, expires_at = 0, now + ttl
                if count >= limit:
                    return index
                current_values.append((count, expires_at))
            for (key, _, _, _), (count, expires_at) in zip(
                checks, current_values, strict=True
            ):
                self._memory[key] = (count + 1, expires_at)
            return None

    async def _consume_many(
        self, checks: list[tuple[str, int, int, int]]
    ) -> int | None:
        settings = get_settings()
        if not settings.redis_url:
            return await self._consume_many_memory(checks)
        keys = [key for key, _, _, _ in checks]
        arguments = [
            value
            for _, limit, ttl, _ in checks
            for value in (limit, ttl)
        ]
        try:
            result = await _redis(settings.redis_url).eval(
                _CONSUME_MANY_SCRIPT, len(keys), *keys, *arguments
            )
        except RedisError:
            if settings.environment.lower() == "production":
                raise CredentialQuotaError(
                    "quota_guard_unavailable", retry_after_seconds=60
                ) from None
            return await self._consume_many_memory(checks)
        blocked_index = int(result or 0)
        return blocked_index - 1 if blocked_index else None

    async def _cooldown_active(self, provider: str, workspace_id: str) -> bool:
        settings = get_settings()
        key = self._cooldown_key(provider, workspace_id)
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
            if settings.environment.lower() == "production":
                raise CredentialQuotaError(
                    "quota_guard_unavailable", retry_after_seconds=60
                ) from None
            return False

    async def check(
        self,
        *,
        provider: str,
        workspace_id: str,
        user_id: str,
        recipient: str | None = None,
        priority: CredentialQuotaPriority = "normal",
    ) -> None:
        settings = get_settings()
        if priority == "normal" and await self._cooldown_active(
            provider, workspace_id
        ):
            raise CredentialQuotaError(
                "provider_cooldown", retry_after_seconds=_COOLDOWN_SECONDS
            )

        checks = [
            (
                self._counter_key(
                    provider=provider,
                    scope="global",
                    window_seconds=_PROVIDER_WINDOW_SECONDS,
                ),
                self._effective_limit(
                    settings.provider_credential_global_limit_per_minute,
                    priority,
                ),
                _PROVIDER_WINDOW_SECONDS * 2,
                _PROVIDER_WINDOW_SECONDS,
            ),
            (
                self._counter_key(
                    provider=provider,
                    scope=f"workspace:{self._digest(workspace_id)}",
                    window_seconds=_WORKSPACE_WINDOW_SECONDS,
                ),
                self._effective_limit(
                    settings.provider_credential_workspace_limit_per_hour,
                    priority,
                ),
                _WORKSPACE_WINDOW_SECONDS * 2,
                _WORKSPACE_WINDOW_SECONDS,
            ),
            (
                self._counter_key(
                    provider=provider,
                    scope=f"user:{self._digest(user_id)}",
                    window_seconds=_WORKSPACE_WINDOW_SECONDS,
                ),
                self._effective_limit(
                    settings.provider_credential_user_limit_per_hour,
                    priority,
                ),
                _WORKSPACE_WINDOW_SECONDS * 2,
                _WORKSPACE_WINDOW_SECONDS,
            ),
        ]
        if recipient:
            checks.append(
                (
                    self._counter_key(
                        provider=provider,
                        scope=(
                            f"recipient:{self._digest(workspace_id)}:"
                            f"{self._digest(recipient.lower())}"
                        ),
                        window_seconds=_RECIPIENT_WINDOW_SECONDS,
                    ),
                    self._effective_limit(
                        settings.provider_credential_recipient_limit_per_day,
                        priority,
                    ),
                    _RECIPIENT_WINDOW_SECONDS * 2,
                    _RECIPIENT_WINDOW_SECONDS,
                )
            )

        blocked_index = await self._consume_many(checks)
        if blocked_index is not None:
            raise CredentialQuotaError(
                "rate_limited",
                retry_after_seconds=checks[blocked_index][3],
            )

    async def observe_provider_rate_limit(
        self, provider: str, *, workspace_id: str
    ) -> None:
        settings = get_settings()
        key = self._cooldown_key(provider, workspace_id)
        if not settings.redis_url:
            async with self._lock:
                self._memory_cooldowns[key] = time.monotonic() + _COOLDOWN_SECONDS
            return
        try:
            await _redis(settings.redis_url).set(
                key, "1", ex=_COOLDOWN_SECONDS
            )
        except RedisError:
            # The current provider error still controls the response; the next
            # production check fails closed if Redis remains unavailable.
            return

    async def clear_local_state(self) -> None:
        async with self._lock:
            self._memory.clear()
            self._memory_cooldowns.clear()


credential_provider_quota_guard = CredentialProviderQuotaGuard()
