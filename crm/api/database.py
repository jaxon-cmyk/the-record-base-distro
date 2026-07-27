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
