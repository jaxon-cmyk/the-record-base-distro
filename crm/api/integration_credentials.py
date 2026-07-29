from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Mapping

from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncSession

from .config import Settings, get_settings
from .models import IntegrationConnection, IntegrationCredential
from .providers import IntegrationCredentialCipher


BYO_CREDENTIAL_PROVIDERS = frozenset({"twilio", "resend", "gemini"})


class IntegrationCredentialError(RuntimeError):
    """A sanitized credential-vault failure safe for logs and API responses."""

    def __init__(self, code: str) -> None:
        self.code = code
        super().__init__(f"Integration credential operation failed: {code}")


@dataclass(frozen=True)
class EncryptedIntegrationCredential:
    ciphertext: str
    key_version: str


class IntegrationCredentialVault:
    """Provider/workspace/connection-bound authenticated credential storage.

    Only an active key encrypts new values. Previous keys are decrypt-only so
    deployments can re-encrypt rows before retiring an old master key.
    """

    def __init__(
        self,
        *,
        active_key_id: str,
        keys: Mapping[str, str],
    ) -> None:
        if active_key_id not in keys:
            raise IntegrationCredentialError("vault_not_configured")
        self.active_key_id = active_key_id
        try:
            self._ciphers = {
                key_id: IntegrationCredentialCipher(key)
                for key_id, key in keys.items()
            }
        except ValueError as exc:
            raise IntegrationCredentialError("vault_key_invalid") from exc

    @classmethod
    def from_settings(
        cls, settings: Settings | None = None
    ) -> "IntegrationCredentialVault":
        resolved = settings or get_settings()
        keys = resolved.workspace_credential_encryption_keys
        if not keys:
            raise IntegrationCredentialError("vault_not_configured")
        return cls(
            active_key_id=resolved.workspace_credential_encryption_key_id,
            keys=keys,
        )

    def encrypt(
        self,
        *,
        workspace_id: str,
        connection_id: str,
        provider: str,
        credentials: Mapping[str, str],
    ) -> EncryptedIntegrationCredential:
        if provider not in BYO_CREDENTIAL_PROVIDERS:
            raise IntegrationCredentialError("provider_not_supported")
        if not credentials or any(
            not isinstance(key, str)
            or not key
            or not isinstance(value, str)
            or not value
            for key, value in credentials.items()
        ):
            raise IntegrationCredentialError("credential_payload_invalid")
        payload = {
            "schema_version": 1,
            "source": "workspace_byo",
            "provider": provider,
            "workspace_id": workspace_id,
            "integration_connection_id": connection_id,
            "credentials": dict(credentials),
        }
        try:
            ciphertext = self._ciphers[self.active_key_id].encrypt_mapping(payload)
        except (TypeError, ValueError) as exc:
            raise IntegrationCredentialError("credential_encrypt_failed") from exc
        return EncryptedIntegrationCredential(
            ciphertext=ciphertext,
            key_version=self.active_key_id,
        )

    def has_key(self, key_version: str) -> bool:
        """Return whether this deployment can decrypt a stored key version."""

        return key_version in self._ciphers

    def decrypt(
        self,
        credential: IntegrationCredential,
        *,
        workspace_id: str,
        connection_id: str,
        provider: str,
    ) -> dict[str, str]:
        if provider not in BYO_CREDENTIAL_PROVIDERS:
            raise IntegrationCredentialError("provider_not_supported")
        cipher = self._ciphers.get(credential.key_version)
        if cipher is None:
            raise IntegrationCredentialError("credential_key_unavailable")
        try:
            payload = cipher.decrypt_mapping(credential.ciphertext)
        except ValueError as exc:
            raise IntegrationCredentialError("credential_decrypt_failed") from exc
        if (
            payload.get("schema_version") != 1
            or payload.get("source") != "workspace_byo"
            or payload.get("provider") != provider
            or payload.get("workspace_id") != workspace_id
            or payload.get("integration_connection_id") != connection_id
            or credential.provider != provider
            or credential.workspace_id != workspace_id
            or credential.integration_connection_id != connection_id
        ):
            raise IntegrationCredentialError("credential_binding_invalid")
        raw_credentials = payload.get("credentials")
        if not isinstance(raw_credentials, dict) or not raw_credentials:
            raise IntegrationCredentialError("credential_payload_invalid")
        normalized: dict[str, str] = {}
        for key, value in raw_credentials.items():
            if (
                not isinstance(key, str)
                or not key
                or not isinstance(value, str)
                or not value
            ):
                raise IntegrationCredentialError("credential_payload_invalid")
            normalized[key] = value
        return normalized

    def rotate(
        self,
        credential: IntegrationCredential,
        *,
        workspace_id: str,
        connection_id: str,
        provider: str,
    ) -> bool:
        """Re-encrypt one row with the active key; return whether it changed."""

        if credential.key_version == self.active_key_id:
            return False
        credentials = self.decrypt(
            credential,
            workspace_id=workspace_id,
            connection_id=connection_id,
            provider=provider,
        )
        encrypted = self.encrypt(
            workspace_id=workspace_id,
            connection_id=connection_id,
            provider=provider,
            credentials=credentials,
        )
        credential.ciphertext = encrypted.ciphertext
        credential.key_version = encrypted.key_version
        return True


async def workspace_byo_credential(
    db: AsyncSession,
    *,
    workspace_id: str,
    provider: str,
    lock: bool = False,
    require_connected: bool = False,
) -> tuple[IntegrationConnection, IntegrationCredential] | None:
    if provider not in BYO_CREDENTIAL_PROVIDERS:
        raise IntegrationCredentialError("provider_not_supported")
    connection_query = select(IntegrationConnection).where(
        IntegrationConnection.workspace_id == workspace_id,
        IntegrationConnection.provider == provider,
        IntegrationConnection.deleted_at.is_(None),
    )
    if require_connected:
        connection_query = connection_query.where(
            IntegrationConnection.status == "connected"
        )
    if lock:
        connection_query = connection_query.with_for_update()
    connection = await db.scalar(connection_query)
    if connection is None:
        return None
    credential_query = select(IntegrationCredential).where(
        IntegrationCredential.workspace_id == workspace_id,
        IntegrationCredential.integration_connection_id == connection.id,
        IntegrationCredential.provider == provider,
    )
    if lock:
        credential_query = credential_query.with_for_update()
    credential = await db.scalar(credential_query)
    if credential is None:
        return None
    return connection, credential


async def load_workspace_byo_credentials(
    db: AsyncSession,
    *,
    workspace_id: str,
    provider: str,
    require_connected: bool = True,
) -> tuple[IntegrationConnection, dict[str, str]] | None:
    if provider not in BYO_CREDENTIAL_PROVIDERS:
        raise IntegrationCredentialError("provider_not_supported")

    # PostgreSQL RLS denies encrypted rows to ordinary workspace membership
    # contexts. The AI runtime opens this transaction-local scope only around
    # its credential lookup; the policy itself permits this bypass for Gemini
    # and memberships authorized to run AI. Admin credential-management paths
    # use the separate manager policy and do not need this scope.
    opens_runtime_scope = bool(
        provider == "gemini"
        and db.bind
        and db.bind.dialect.name == "postgresql"
    )
    if opens_runtime_scope:
        await db.execute(
            text(
                "SELECT set_config("
                "'crm.integration_credential_provider', :provider, true)"
            ),
            {"provider": provider},
        )
    try:
        pair = await workspace_byo_credential(
            db,
            workspace_id=workspace_id,
            provider=provider,
            require_connected=require_connected,
        )
    finally:
        if opens_runtime_scope:
            await db.execute(
                text(
                    "SELECT set_config("
                    "'crm.integration_credential_provider', '', true)"
                )
            )
    if pair is None:
        return None
    connection, credential = pair
    vault = IntegrationCredentialVault.from_settings()
    credentials = vault.decrypt(
        credential,
        workspace_id=workspace_id,
        connection_id=connection.id,
        provider=provider,
    )
    return connection, credentials
