from __future__ import annotations

from collections.abc import AsyncIterator

from sqlalchemy import event, text
from sqlalchemy.ext.asyncio import (
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)
from sqlalchemy.pool import StaticPool
from sqlalchemy.orm import Session as SyncSession

from .config import get_settings


settings = get_settings()

_engine_options: dict[str, object] = {"pool_pre_ping": True}
if settings.database_url.startswith("sqlite+"):
    _engine_options.update(
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
else:
    _engine_options.update(pool_size=10, max_overflow=20)

engine = create_async_engine(settings.database_url, **_engine_options)


if settings.database_url.startswith("sqlite+"):
    @event.listens_for(engine.sync_engine, "connect")
    def _enable_sqlite_foreign_keys(dbapi_connection: object, _: object) -> None:
        cursor = dbapi_connection.cursor()  # type: ignore[attr-defined]
        try:
            cursor.execute("PRAGMA foreign_keys=ON")
        finally:
            cursor.close()


SessionFactory = async_sessionmaker(
    engine,
    class_=AsyncSession,
    expire_on_commit=False,
    autoflush=False,
)


@event.listens_for(SyncSession, "after_begin")
def _restore_tenant_user(
    session: SyncSession, transaction: object, connection: object
) -> None:
    """Reapply the RLS identity after commits open a new transaction."""

    user_id = session.info.get("crm_user_id")
    if user_id and connection.dialect.name == "postgresql":
        connection.execute(
            text("SELECT set_config('crm.user_id', :user_id, true)"),
            {"user_id": user_id},
        )
    public_form = session.info.get("crm_public_form")
    if public_form and connection.dialect.name == "postgresql":
        connection.execute(
            text("SELECT set_config('crm.public_form', :slug, true)"),
            {"slug": public_form},
        )
    public_calendar = session.info.get("crm_public_calendar")
    if public_calendar and connection.dialect.name == "postgresql":
        connection.execute(
            text("SELECT set_config('crm.public_calendar', :slug, true)"),
            {"slug": public_calendar},
        )
    action_token_hash = session.info.get("crm_action_token_hash")
    if action_token_hash and connection.dialect.name == "postgresql":
        connection.execute(
            text("SELECT set_config('crm.action_token_hash', :token_hash, true)"),
            {"token_hash": action_token_hash},
        )
    invitation_token_hash = session.info.get("crm_invitation_token_hash")
    if invitation_token_hash and connection.dialect.name == "postgresql":
        connection.execute(
            text("SELECT set_config('crm.invitation_token_hash', :token_hash, true)"),
            {"token_hash": invitation_token_hash},
        )
    stripe_event_id = session.info.get("crm_stripe_event_id")
    if stripe_event_id and connection.dialect.name == "postgresql":
        connection.execute(
            text("SELECT set_config('crm.stripe_event_id', :event_id, true)"),
            {"event_id": stripe_event_id},
        )
    stripe_organization_id = session.info.get("crm_stripe_organization_id")
    if stripe_organization_id and connection.dialect.name == "postgresql":
        connection.execute(
            text("SELECT set_config('crm.stripe_organization_id', :organization_id, true)"),
            {"organization_id": stripe_organization_id},
        )
    provider_event_id = session.info.get("crm_provider_event_id")
    if provider_event_id and connection.dialect.name == "postgresql":
        connection.execute(
            text("SELECT set_config('crm.provider_event_id', :event_id, true)"),
            {"event_id": provider_event_id},
        )


async def get_db() -> AsyncIterator[AsyncSession]:
    async with SessionFactory() as session:
        try:
            yield session
        except Exception:
            await session.rollback()
            raise


async def set_tenant_user(session: AsyncSession, user_id: str) -> None:
    """Apply the transaction-local identity consumed by PostgreSQL RLS policies."""

    session.info["crm_user_id"] = user_id
    if session.bind and session.bind.dialect.name == "postgresql":
        await session.execute(
            text("SELECT set_config('crm.user_id', :user_id, true)"),
            {"user_id": user_id},
        )


async def set_public_form(session: AsyncSession, slug: str) -> None:
    session.info["crm_public_form"] = slug
    if session.bind and session.bind.dialect.name == "postgresql":
        await session.execute(
            text("SELECT set_config('crm.public_form', :slug, true)"), {"slug": slug}
        )


async def set_public_calendar(session: AsyncSession, slug: str) -> None:
    session.info["crm_public_calendar"] = slug
    if session.bind and session.bind.dialect.name == "postgresql":
        await session.execute(
            text("SELECT set_config('crm.public_calendar', :slug, true)"),
            {"slug": slug},
        )


async def set_action_token_hash(session: AsyncSession, token_hash: str) -> None:
    session.info["crm_action_token_hash"] = token_hash
    if session.bind and session.bind.dialect.name == "postgresql":
        await session.execute(
            text("SELECT set_config('crm.action_token_hash', :token_hash, true)"),
            {"token_hash": token_hash},
        )


async def set_invitation_token_hash(session: AsyncSession, token_hash: str) -> None:
    session.info["crm_invitation_token_hash"] = token_hash
    if session.bind and session.bind.dialect.name == "postgresql":
        await session.execute(
            text("SELECT set_config('crm.invitation_token_hash', :token_hash, true)"),
            {"token_hash": token_hash},
        )


async def set_stripe_event_identity(session: AsyncSession, event_id: str) -> None:
    """Scope an unauthenticated, signature-verified Stripe webhook transaction."""

    session.info["crm_stripe_event_id"] = event_id
    if session.bind and session.bind.dialect.name == "postgresql":
        await session.execute(
            text("SELECT set_config('crm.stripe_event_id', :event_id, true)"),
            {"event_id": event_id},
        )


async def set_stripe_organization(session: AsyncSession, organization_id: str) -> None:
    """Grant a verified Stripe event access to exactly one organization."""

    session.info["crm_stripe_organization_id"] = organization_id
    if session.bind and session.bind.dialect.name == "postgresql":
        await session.execute(
            text("SELECT set_config('crm.stripe_organization_id', :organization_id, true)"),
            {"organization_id": organization_id},
        )


async def set_provider_event_identity(session: AsyncSession, event_id: str) -> None:
    """Scope a signature-verified provider webhook transaction to one receipt."""

    session.info["crm_provider_event_id"] = event_id
    if session.bind and session.bind.dialect.name == "postgresql":
        await session.execute(
            text("SELECT set_config('crm.provider_event_id', :event_id, true)"),
            {"event_id": event_id},
        )
