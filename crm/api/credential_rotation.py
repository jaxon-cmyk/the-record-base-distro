from __future__ import annotations

import argparse
import asyncio
from collections import Counter
import json
import os
import re
from typing import Any, Mapping

from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)

from .integration_credentials import (
    BYO_CREDENTIAL_PROVIDERS,
    IntegrationCredentialError,
    IntegrationCredentialVault,
)
from .models import (
    AuditEvent,
    IntegrationConnection,
    IntegrationCredential,
    Workspace,
)


_KEY_ID = re.compile(r"^[A-Za-z0-9_.-]{1,64}$")
_CONFIRMATION = "ROTATE_WORKSPACE_CREDENTIALS"


def _vault_from_environment() -> IntegrationCredentialVault:
    active_key_id = os.environ.get(
        "CRM_WORKSPACE_CREDENTIAL_ENCRYPTION_KEY_ID", "v1"
    ).strip()
    active_key = os.environ.get(
        "CRM_WORKSPACE_CREDENTIAL_ENCRYPTION_KEY", ""
    ).strip()
    previous_raw = os.environ.get(
        "CRM_WORKSPACE_CREDENTIAL_PREVIOUS_KEYS_JSON", "{}"
    ).strip()
    if not _KEY_ID.fullmatch(active_key_id) or not active_key:
        raise RuntimeError("Workspace credential master key is not configured")
    try:
        previous = json.loads(previous_raw or "{}")
    except json.JSONDecodeError as exc:
        raise RuntimeError("Previous workspace credential key registry is invalid") from exc
    if not isinstance(previous, dict) or any(
        not isinstance(key_id, str)
        or not _KEY_ID.fullmatch(key_id)
        or not isinstance(value, str)
        or not value.strip()
        for key_id, value in previous.items()
    ):
        raise RuntimeError("Previous workspace credential key registry is invalid")
    keys = {key_id: value.strip() for key_id, value in previous.items()}
    if active_key_id in keys and keys[active_key_id] != active_key:
        raise RuntimeError("Active workspace credential key ID conflicts with registry")
    keys[active_key_id] = active_key
    return IntegrationCredentialVault(active_key_id=active_key_id, keys=keys)


def _has_rotation_database_authority(
    authority: Mapping[str, Any] | None,
) -> bool:
    return authority is not None and (
        bool(authority["is_superuser"])
        or bool(authority["bypasses_rls"])
        or (
            bool(authority["owns_credential_table"])
            and not bool(authority["forces_rls"])
        )
    )


async def _assert_rotation_database_authority(engine: AsyncEngine) -> None:
    """Prove that inventory cannot be silently filtered by tenant RLS."""

    if engine.dialect.name != "postgresql":
        raise RuntimeError(
            "Credential rotation requires PostgreSQL and an operations database role"
        )
    async with engine.connect() as connection:
        authority = (
            await connection.execute(
                text(
                    """
                    SELECT
                        current_user AS role_name,
                        role.rolsuper AS is_superuser,
                        role.rolbypassrls AS bypasses_rls,
                        credential_table.relforcerowsecurity AS forces_rls,
                        pg_get_userbyid(credential_table.relowner) = current_user
                            AS owns_credential_table
                    FROM pg_roles AS role
                    JOIN pg_class AS credential_table
                      ON credential_table.oid = to_regclass('integration_credentials')
                    WHERE role.rolname = current_user
                    """
                )
            )
        ).mappings().one_or_none()
    if not _has_rotation_database_authority(authority):
        raise RuntimeError(
            "CRM_MIGRATION_DATABASE_URL must use the integration_credentials "
            "table owner or an approved PostgreSQL RLS-bypass operations role"
        )


async def inspect_and_rotate_credentials(
    session_factory: async_sessionmaker[AsyncSession],
    *,
    vault: IntegrationCredentialVault,
    apply: bool,
) -> dict[str, Any]:
    """Inventory every credential and optionally rotate it under a DB-owner role."""

    async with session_factory() as db:
        credential_ids = list(
            await db.scalars(
                select(IntegrationCredential.id)
                .where(
                    IntegrationCredential.provider.in_(BYO_CREDENTIAL_PROVIDERS)
                )
                .order_by(IntegrationCredential.id)
            )
        )

    key_versions: Counter[str] = Counter()
    providers: Counter[str] = Counter()
    failures: Counter[str] = Counter()
    rotated = 0
    metadata_repaired = 0
    for credential_id in credential_ids:
        async with session_factory() as db:
            query = (
                select(IntegrationCredential, IntegrationConnection, Workspace)
                .join(
                    IntegrationConnection,
                    (
                        IntegrationConnection.workspace_id
                        == IntegrationCredential.workspace_id
                    )
                    & (
                        IntegrationConnection.id
                        == IntegrationCredential.integration_connection_id
                    )
                    & (
                        IntegrationConnection.provider
                        == IntegrationCredential.provider
                    ),
                )
                .join(
                    Workspace,
                    Workspace.id == IntegrationCredential.workspace_id,
                )
                .where(IntegrationCredential.id == credential_id)
            )
            if apply:
                query = query.with_for_update()
            row = (await db.execute(query)).one_or_none()
            if row is None:
                failures["row_changed"] += 1
                continue
            credential, connection, workspace = row
            key_versions[credential.key_version] += 1
            providers[credential.provider] += 1
            try:
                vault.decrypt(
                    credential,
                    workspace_id=credential.workspace_id,
                    connection_id=credential.integration_connection_id,
                    provider=credential.provider,
                )
            except IntegrationCredentialError as exc:
                failures[exc.code] += 1
                await db.rollback()
                continue
            if not apply:
                await db.rollback()
                continue

            old_key_version = credential.key_version
            changed = vault.rotate(
                credential,
                workspace_id=credential.workspace_id,
                connection_id=credential.integration_connection_id,
                provider=credential.provider,
            )
            capabilities = dict(connection.capabilities or {})
            metadata_changed = (
                capabilities.get("_credential_key_version")
                != credential.key_version
            )
            if metadata_changed:
                capabilities["_credential_key_version"] = credential.key_version
                connection.capabilities = capabilities
                connection.version += 1
                metadata_repaired += 1
            if changed:
                rotated += 1
            if changed or metadata_changed:
                db.add(
                    AuditEvent(
                        organization_id=workspace.organization_id,
                        workspace_id=workspace.id,
                        actor_user_id=None,
                        action="integration.credentials.master_key_rotated",
                        target_type="integration_connection",
                        target_id=connection.id,
                        before={
                            "provider": credential.provider,
                            "key_version": old_key_version,
                        },
                        after={
                            "provider": credential.provider,
                            "key_version": credential.key_version,
                        },
                        request_id=None,
                    )
                )
            await db.commit()

    remaining_old_rows = sum(
        count
        for key_version, count in key_versions.items()
        if key_version != vault.active_key_id
    )
    if apply and not failures:
        remaining_old_rows = max(0, remaining_old_rows - rotated)
    return {
        "mode": "apply" if apply else "inventory",
        "active_key_id": vault.active_key_id,
        "rows_scanned": len(credential_ids),
        "rows_by_key_version": dict(sorted(key_versions.items())),
        "rows_by_provider": dict(sorted(providers.items())),
        "rotated": rotated,
        "metadata_repaired": metadata_repaired,
        "remaining_old_rows": remaining_old_rows,
        "failures": dict(sorted(failures.items())),
        "safe_to_retire_previous_keys": not failures and remaining_old_rows == 0,
    }


async def _run(args: argparse.Namespace) -> int:
    database_url = os.environ.get("CRM_MIGRATION_DATABASE_URL", "").strip()
    if not database_url:
        raise RuntimeError(
            "CRM_MIGRATION_DATABASE_URL is required; never run rotation with the API role"
        )
    vault = _vault_from_environment()
    engine = create_async_engine(database_url, pool_pre_ping=True)
    session_factory = async_sessionmaker(
        engine,
        class_=AsyncSession,
        expire_on_commit=False,
        autoflush=False,
    )
    try:
        await _assert_rotation_database_authority(engine)
        result = await inspect_and_rotate_credentials(
            session_factory, vault=vault, apply=args.apply
        )
    finally:
        await engine.dispose()
    print(json.dumps(result, sort_keys=True))
    return 0 if not result["failures"] else 2


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Inventory or rotate encrypted CRM workspace credentials"
    )
    parser.add_argument("--apply", action="store_true")
    parser.add_argument("--confirm")
    args = parser.parse_args()
    if args.apply and args.confirm != _CONFIRMATION:
        parser.error(f"--apply requires --confirm {_CONFIRMATION}")
    try:
        return asyncio.run(_run(args))
    except (IntegrationCredentialError, RuntimeError, ValueError) as exc:
        parser.error(str(exc))
    return 2


if __name__ == "__main__":
    raise SystemExit(main())
