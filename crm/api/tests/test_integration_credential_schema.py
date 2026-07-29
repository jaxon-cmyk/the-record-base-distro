from __future__ import annotations

import pytest
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

from crm.api.database import SessionFactory
from crm.api.models import (
    IntegrationConnection,
    IntegrationCredential,
    Workspace,
    utc_now,
)

from .conftest import signup


def test_credential_model_binds_workspace_connection_and_provider() -> None:
    constraint = next(
        foreign_key
        for foreign_key in IntegrationCredential.__table__.foreign_key_constraints
        if foreign_key.name == "fk_integration_credential_connection_binding"
    )

    assert constraint.column_keys == [
        "workspace_id",
        "integration_connection_id",
        "provider",
    ]
    assert [element.target_fullname for element in constraint.elements] == [
        "integration_connections.workspace_id",
        "integration_connections.id",
        "integration_connections.provider",
    ]

    google_account_index = next(
        index
        for index in IntegrationConnection.__table__.indexes
        if index.name == "uq_google_integration_external_account_active"
    )
    assert google_account_index.unique is True
    assert [column.name for column in google_account_index.columns] == [
        "external_account_id"
    ]
    expected_predicate = (
        "provider = 'google' AND external_account_id IS NOT NULL "
        "AND deleted_at IS NULL"
    )
    assert str(google_account_index.dialect_options["postgresql"]["where"]) == (
        expected_predicate
    )
    assert str(google_account_index.dialect_options["sqlite"]["where"]) == (
        expected_predicate
    )


@pytest.mark.asyncio
async def test_credential_provider_must_match_its_connection(client) -> None:
    session = await signup(client, email="credential-binding@example.com")
    workspace_id = session["workspace"]["id"]

    async with SessionFactory() as db:
        connection = IntegrationConnection(
            workspace_id=workspace_id,
            provider="gemini",
            status="connected",
        )
        db.add(connection)
        await db.commit()
        connection_id = connection.id
        connection_provider = connection.provider

        db.add(
            IntegrationCredential(
                workspace_id=workspace_id,
                integration_connection_id=connection_id,
                provider="resend",
                ciphertext="authenticated-ciphertext-placeholder",
                key_version="v1",
            )
        )
        with pytest.raises(IntegrityError):
            await db.commit()
        await db.rollback()

        matching = IntegrationCredential(
            workspace_id=workspace_id,
            integration_connection_id=connection_id,
            provider="gemini",
            ciphertext="authenticated-ciphertext-placeholder",
            key_version="v1",
        )
        db.add(matching)
        await db.commit()

        persisted = await db.scalar(
            select(IntegrationCredential).where(
                IntegrationCredential.id == matching.id
            )
        )
        assert persisted is not None
        assert persisted.provider == connection_provider


@pytest.mark.asyncio
async def test_active_google_account_is_reserved_even_while_disconnected(client) -> None:
    session = await signup(client, email="google-reservation@example.com")
    organization_id = session["organization"]["id"]
    first_workspace_id = session["workspace"]["id"]
    google_subject = "google-subject-reserved-across-workspaces"

    async with SessionFactory() as db:
        second_workspace = Workspace(
            organization_id=organization_id,
            name="Second Workspace",
            slug="second-workspace-google-reservation",
            timezone="UTC",
            currency="USD",
        )
        db.add(second_workspace)
        await db.commit()
        second_workspace_id = second_workspace.id

        db.add(
            IntegrationConnection(
                workspace_id=first_workspace_id,
                provider="google",
                status="connected",
                external_account_id=google_subject,
            )
        )
        await db.commit()

        db.add(
            IntegrationConnection(
                workspace_id=second_workspace_id,
                provider="google",
                status="disconnected",
                external_account_id=google_subject,
                last_error_code="revoke_pending",
            )
        )
        with pytest.raises(IntegrityError):
            await db.commit()
        await db.rollback()

        db.add(
            IntegrationConnection(
                workspace_id=second_workspace_id,
                provider="google",
                status="disconnected",
                external_account_id=google_subject,
                deleted_at=utc_now(),
            )
        )
        db.add(
            IntegrationConnection(
                workspace_id=second_workspace_id,
                provider="twilio",
                status="connected",
                external_account_id=google_subject,
            )
        )
        await db.commit()
