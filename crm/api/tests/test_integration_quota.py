from __future__ import annotations

import pytest

from crm.api.config import get_settings
from crm.api.integration_quota import (
    CredentialQuotaError,
    credential_provider_quota_guard,
)


async def test_credential_quota_reserves_recovery_capacity(monkeypatch):
    settings = get_settings()
    monkeypatch.setattr(settings, "redis_url", None)
    monkeypatch.setattr(
        settings, "provider_credential_recovery_reserve_percent", 20
    )
    monkeypatch.setattr(
        settings, "provider_credential_user_limit_per_hour", 5
    )
    monkeypatch.setattr(
        settings, "provider_credential_workspace_limit_per_hour", 100
    )
    monkeypatch.setattr(
        settings, "provider_credential_global_limit_per_minute", 100
    )
    await credential_provider_quota_guard.clear_local_state()

    for _ in range(4):
        await credential_provider_quota_guard.check(
            provider="gemini", workspace_id="workspace", user_id="user"
        )
    with pytest.raises(CredentialQuotaError, match="rate_limited"):
        await credential_provider_quota_guard.check(
            provider="gemini", workspace_id="workspace", user_id="user"
        )
    # Recovery uses the one deliberately reserved slot.
    await credential_provider_quota_guard.check(
        provider="gemini",
        workspace_id="workspace",
        user_id="user",
        priority="recovery",
    )


async def test_credential_quota_hashes_recipient_and_opens_provider_cooldown(
    monkeypatch,
):
    settings = get_settings()
    monkeypatch.setattr(settings, "redis_url", None)
    await credential_provider_quota_guard.clear_local_state()
    recipient = "private-recipient@example.com"

    await credential_provider_quota_guard.check(
        provider="resend",
        workspace_id="workspace",
        user_id="user",
        recipient=recipient,
    )
    assert recipient not in repr(credential_provider_quota_guard._memory)

    await credential_provider_quota_guard.observe_provider_rate_limit(
        "resend", workspace_id="workspace"
    )
    with pytest.raises(CredentialQuotaError, match="provider_cooldown"):
        await credential_provider_quota_guard.check(
            provider="resend", workspace_id="workspace", user_id="another-user"
        )
    # A BYO provider cooldown never pauses another workspace's credentials.
    await credential_provider_quota_guard.check(
        provider="resend",
        workspace_id="another-workspace",
        user_id="another-user",
        recipient="another@example.com",
    )
    # Recovery/cleanup traffic is not blocked by a provider cooldown.
    await credential_provider_quota_guard.check(
        provider="resend",
        workspace_id="another-workspace",
        user_id="another-user",
        recipient="another@example.com",
        priority="recovery",
    )


async def test_rejected_check_does_not_consume_other_quota_buckets(monkeypatch):
    settings = get_settings()
    monkeypatch.setattr(settings, "redis_url", None)
    monkeypatch.setattr(
        settings, "provider_credential_recovery_reserve_percent", 0
    )
    monkeypatch.setattr(
        settings, "provider_credential_user_limit_per_hour", 1
    )
    monkeypatch.setattr(
        settings, "provider_credential_workspace_limit_per_hour", 10
    )
    monkeypatch.setattr(
        settings, "provider_credential_global_limit_per_minute", 2
    )
    await credential_provider_quota_guard.clear_local_state()

    await credential_provider_quota_guard.check(
        provider="gemini", workspace_id="workspace-a", user_id="user-a"
    )
    with pytest.raises(CredentialQuotaError, match="rate_limited"):
        await credential_provider_quota_guard.check(
            provider="gemini", workspace_id="workspace-a", user_id="user-a"
        )

    # The rejected duplicate did not consume the final global slot.
    await credential_provider_quota_guard.check(
        provider="gemini", workspace_id="workspace-b", user_id="user-b"
    )


async def test_recipient_quota_is_private_to_each_workspace(monkeypatch):
    settings = get_settings()
    monkeypatch.setattr(settings, "redis_url", None)
    monkeypatch.setattr(
        settings, "provider_credential_recovery_reserve_percent", 0
    )
    monkeypatch.setattr(
        settings, "provider_credential_recipient_limit_per_day", 1
    )
    monkeypatch.setattr(
        settings, "provider_credential_user_limit_per_hour", 10
    )
    monkeypatch.setattr(
        settings, "provider_credential_workspace_limit_per_hour", 10
    )
    monkeypatch.setattr(
        settings, "provider_credential_global_limit_per_minute", 10
    )
    await credential_provider_quota_guard.clear_local_state()

    for workspace_id in ("workspace-a", "workspace-b"):
        await credential_provider_quota_guard.check(
            provider="resend",
            workspace_id=workspace_id,
            user_id=f"user-{workspace_id}",
            recipient="shared-consultant@example.com",
        )
