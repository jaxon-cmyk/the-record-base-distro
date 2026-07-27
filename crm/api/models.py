from __future__ import annotations

import secrets
import time
import uuid
from datetime import datetime, timezone
from typing import Any, Optional, Union

from sqlalchemy import (
    Boolean,
    DateTime,
    ForeignKey,
    ForeignKeyConstraint,
    Index,
    Integer,
    Numeric,
    String,
    Text,
    UniqueConstraint,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship
from sqlalchemy.types import JSON


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


def new_uuid() -> str:
    """Return an RFC 9562 UUIDv7 on every supported Python runtime."""

    uuid7 = getattr(uuid, "uuid7", None)
    if uuid7:
        return str(uuid7())

    unix_ms = int(time.time() * 1_000) & ((1 << 48) - 1)
    random_a = secrets.randbits(12)
    random_b = secrets.randbits(62)
    value = (
        (unix_ms << 80)
        | (0x7 << 76)
        | (random_a << 64)
        | (0b10 << 62)
        | random_b
    )
    return str(uuid.UUID(int=value))


JSONType = JSON().with_variant(JSONB, "postgresql")


class Base(DeclarativeBase):
    pass


class IdentityMixin:
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)


class TimestampMixin:
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utc_now, nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utc_now, onupdate=utc_now, nullable=False
    )


class MutableMixin(TimestampMixin):
    version: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    deleted_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))


class PlanVersion(Base, IdentityMixin, TimestampMixin):
    __tablename__ = "plan_versions"
    __table_args__ = (
        UniqueConstraint("code", "version", name="uq_plan_code_version"),
        Index("ix_plan_active", "code", "active"),
    )

    code: Mapped[str] = mapped_column(String(32), nullable=False)
    version: Mapped[int] = mapped_column(Integer, nullable=False)
    display_name: Mapped[str] = mapped_column(String(80), nullable=False)
    monthly_cents: Mapped[int] = mapped_column(Integer, nullable=False)
    annual_cents: Mapped[int] = mapped_column(Integer, nullable=False)
    trial_days: Mapped[int] = mapped_column(Integer, default=14, nullable=False)
    entitlements: Mapped[dict[str, Any]] = mapped_column(
        JSONType, default=dict, nullable=False
    )
    active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    effective_from: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utc_now, nullable=False
    )


class User(Base, IdentityMixin, MutableMixin):
    __tablename__ = "users"

    email: Mapped[str] = mapped_column(String(320), unique=True, index=True, nullable=False)
    full_name: Mapped[str] = mapped_column(String(160), nullable=False)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    email_verified_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)


class Organization(Base, IdentityMixin, MutableMixin):
    __tablename__ = "organizations"

    name: Mapped[str] = mapped_column(String(160), nullable=False)
    slug: Mapped[str] = mapped_column(String(100), unique=True, index=True, nullable=False)
    plan_code: Mapped[str] = mapped_column(String(32), nullable=False)
    plan_version: Mapped[int] = mapped_column(Integer, nullable=False)
    trial_ends_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    status: Mapped[str] = mapped_column(String(32), default="trialing", nullable=False)
    active_contact_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)

    workspaces: Mapped[list["Workspace"]] = relationship(back_populates="organization")


class Workspace(Base, IdentityMixin, MutableMixin):
    __tablename__ = "workspaces"
    __table_args__ = (
        UniqueConstraint("organization_id", "slug", name="uq_workspace_org_slug"),
        UniqueConstraint("organization_id", "id", name="uq_workspace_org_id"),
        Index("ix_workspace_org", "organization_id", "deleted_at"),
    )

    organization_id: Mapped[str] = mapped_column(
        ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False
    )
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    slug: Mapped[str] = mapped_column(String(100), nullable=False)
    timezone: Mapped[str] = mapped_column(String(64), default="America/New_York", nullable=False)
    currency: Mapped[str] = mapped_column(String(3), default="USD", nullable=False)

    organization: Mapped[Organization] = relationship(back_populates="workspaces")


class Membership(Base, IdentityMixin, MutableMixin):
    __tablename__ = "memberships"
    __table_args__ = (
        Index(
            "uq_membership_org_scope",
            "user_id",
            "organization_id",
            unique=True,
            postgresql_where=text("workspace_id IS NULL AND deleted_at IS NULL"),
            sqlite_where=text("workspace_id IS NULL AND deleted_at IS NULL"),
        ),
        Index(
            "uq_membership_workspace_scope",
            "user_id",
            "workspace_id",
            unique=True,
            postgresql_where=text("workspace_id IS NOT NULL AND deleted_at IS NULL"),
            sqlite_where=text("workspace_id IS NOT NULL AND deleted_at IS NULL"),
        ),
        Index("ix_membership_workspace_user", "workspace_id", "user_id", "deleted_at"),
        Index("ix_membership_org_user", "organization_id", "user_id", "deleted_at"),
        ForeignKeyConstraint(
            ["organization_id", "workspace_id"],
            ["workspaces.organization_id", "workspaces.id"],
            name="fk_membership_workspace_org",
            ondelete="CASCADE",
        ),
    )

    user_id: Mapped[str] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    organization_id: Mapped[str] = mapped_column(
        ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False
    )
    workspace_id: Mapped[Optional[str]] = mapped_column(String(36))
    role: Mapped[str] = mapped_column(String(40), nullable=False)
    permissions: Mapped[list[str]] = mapped_column(JSONType, default=list, nullable=False)

    user: Mapped[User] = relationship()
    organization: Mapped[Organization] = relationship(overlaps="workspace")
    workspace: Mapped[Optional[Workspace]] = relationship(overlaps="organization")


class RefreshSession(Base, IdentityMixin, TimestampMixin):
    __tablename__ = "refresh_sessions"
    __table_args__ = (Index("ix_refresh_user", "user_id", "revoked_at"),)

    user_id: Mapped[str] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    family_id: Mapped[str] = mapped_column(String(36), index=True, nullable=False)
    token_hash: Mapped[str] = mapped_column(String(64), unique=True, nullable=False)
    csrf_hash: Mapped[str] = mapped_column(String(64), nullable=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    revoked_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    replaced_by_id: Mapped[Optional[str]] = mapped_column(String(36))
    user_agent: Mapped[Optional[str]] = mapped_column(String(500))
    ip_address: Mapped[Optional[str]] = mapped_column(String(64))


class Contact(Base, IdentityMixin, MutableMixin):
    __tablename__ = "contacts"
    __table_args__ = (
        Index("ix_contact_workspace_created", "workspace_id", "created_at", "id"),
        Index("ix_contact_workspace_email", "workspace_id", "email"),
        UniqueConstraint("workspace_id", "id", name="uq_contact_workspace_id"),
    )

    workspace_id: Mapped[str] = mapped_column(
        ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False
    )
    first_name: Mapped[str] = mapped_column(String(100), default="", nullable=False)
    last_name: Mapped[str] = mapped_column(String(100), default="", nullable=False)
    email: Mapped[Optional[str]] = mapped_column(String(320))
    phone: Mapped[Optional[str]] = mapped_column(String(40))
    company_name: Mapped[Optional[str]] = mapped_column(String(160))
    status: Mapped[str] = mapped_column(String(40), default="lead", nullable=False)
    owner_user_id: Mapped[Optional[str]] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL")
    )
    tags: Mapped[list[str]] = mapped_column(JSONType, default=list, nullable=False)
    custom_fields: Mapped[dict[str, Any]] = mapped_column(
        JSONType, default=dict, nullable=False
    )


class Pipeline(Base, IdentityMixin, MutableMixin):
    __tablename__ = "pipelines"
    __table_args__ = (
        Index("ix_pipeline_workspace", "workspace_id", "deleted_at"),
        Index(
            "uq_pipeline_workspace_default",
            "workspace_id",
            unique=True,
            postgresql_where=text("is_default AND deleted_at IS NULL"),
            sqlite_where=text("is_default = 1 AND deleted_at IS NULL"),
        ),
        UniqueConstraint("workspace_id", "id", name="uq_pipeline_workspace_id"),
    )

    workspace_id: Mapped[str] = mapped_column(
        ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False
    )
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    is_default: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)


class PipelineStage(Base, IdentityMixin, MutableMixin):
    __tablename__ = "pipeline_stages"
    __table_args__ = (
        Index(
            "uq_stage_pipeline_position",
            "pipeline_id",
            "position",
            unique=True,
            postgresql_where=text("deleted_at IS NULL"),
            sqlite_where=text("deleted_at IS NULL"),
        ),
        Index("ix_stage_workspace_pipeline", "workspace_id", "pipeline_id", "deleted_at"),
        UniqueConstraint(
            "workspace_id", "pipeline_id", "id", name="uq_stage_workspace_pipeline_id"
        ),
        ForeignKeyConstraint(
            ["workspace_id", "pipeline_id"],
            ["pipelines.workspace_id", "pipelines.id"],
            name="fk_stage_pipeline_workspace",
            ondelete="CASCADE",
        ),
    )

    workspace_id: Mapped[str] = mapped_column(String(36), nullable=False)
    pipeline_id: Mapped[str] = mapped_column(String(36), nullable=False)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    position: Mapped[int] = mapped_column(Integer, nullable=False)
    probability: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    color: Mapped[str] = mapped_column(String(16), default="#64748b", nullable=False)


class Opportunity(Base, IdentityMixin, MutableMixin):
    __tablename__ = "opportunities"
    __table_args__ = (
        Index("ix_opportunity_workspace_created", "workspace_id", "created_at", "id"),
        Index("ix_opportunity_pipeline_stage", "pipeline_id", "stage_id", "deleted_at"),
        UniqueConstraint("workspace_id", "id", name="uq_opportunity_workspace_id"),
        ForeignKeyConstraint(
            ["workspace_id", "pipeline_id"],
            ["pipelines.workspace_id", "pipelines.id"],
            name="fk_opportunity_pipeline_workspace",
            ondelete="RESTRICT",
        ),
        ForeignKeyConstraint(
            ["workspace_id", "pipeline_id", "stage_id"],
            [
                "pipeline_stages.workspace_id",
                "pipeline_stages.pipeline_id",
                "pipeline_stages.id",
            ],
            name="fk_opportunity_stage_pipeline_workspace",
            ondelete="RESTRICT",
        ),
        ForeignKeyConstraint(
            ["workspace_id", "contact_id"],
            ["contacts.workspace_id", "contacts.id"],
            name="fk_opportunity_contact_workspace",
            ondelete="RESTRICT",
        ),
    )

    workspace_id: Mapped[str] = mapped_column(String(36), nullable=False)
    pipeline_id: Mapped[str] = mapped_column(String(36), nullable=False)
    stage_id: Mapped[str] = mapped_column(String(36), nullable=False)
    contact_id: Mapped[Optional[str]] = mapped_column(String(36))
    owner_user_id: Mapped[Optional[str]] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL")
    )
    name: Mapped[str] = mapped_column(String(180), nullable=False)
    status: Mapped[str] = mapped_column(String(32), default="open", nullable=False)
    value_cents: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    currency: Mapped[str] = mapped_column(String(3), default="USD", nullable=False)
    expected_close_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    closed_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))


class Task(Base, IdentityMixin, MutableMixin):
    __tablename__ = "tasks"
    __table_args__ = (
        Index("ix_task_workspace_created", "workspace_id", "created_at", "id"),
        Index("ix_task_workspace_due", "workspace_id", "due_at", "status"),
        ForeignKeyConstraint(
            ["workspace_id", "contact_id"],
            ["contacts.workspace_id", "contacts.id"],
            name="fk_task_contact_workspace",
            ondelete="RESTRICT",
        ),
        ForeignKeyConstraint(
            ["workspace_id", "opportunity_id"],
            ["opportunities.workspace_id", "opportunities.id"],
            name="fk_task_opportunity_workspace",
            ondelete="RESTRICT",
        ),
    )

    workspace_id: Mapped[str] = mapped_column(
        ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False
    )
    title: Mapped[str] = mapped_column(String(240), nullable=False)
    description: Mapped[Optional[str]] = mapped_column(Text)
    status: Mapped[str] = mapped_column(String(32), default="open", nullable=False)
    priority: Mapped[str] = mapped_column(String(20), default="normal", nullable=False)
    due_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    assignee_user_id: Mapped[Optional[str]] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL")
    )
    contact_id: Mapped[Optional[str]] = mapped_column(String(36))
    opportunity_id: Mapped[Optional[str]] = mapped_column(String(36))
    completed_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))


class AuditEvent(Base, IdentityMixin):
    __tablename__ = "audit_events"
    __table_args__ = (
        Index("ix_audit_workspace_created", "workspace_id", "created_at", "id"),
        Index("ix_audit_org_created", "organization_id", "created_at", "id"),
        ForeignKeyConstraint(
            ["organization_id", "workspace_id"],
            ["workspaces.organization_id", "workspaces.id"],
            name="fk_audit_workspace_org",
            ondelete="RESTRICT",
        ),
    )

    organization_id: Mapped[str] = mapped_column(
        ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False
    )
    workspace_id: Mapped[Optional[str]] = mapped_column(String(36))
    actor_user_id: Mapped[Optional[str]] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL")
    )
    action: Mapped[str] = mapped_column(String(100), nullable=False)
    target_type: Mapped[str] = mapped_column(String(80), nullable=False)
    target_id: Mapped[Optional[str]] = mapped_column(String(36))
    before: Mapped[Optional[dict[str, Any]]] = mapped_column(JSONType)
    after: Mapped[Optional[dict[str, Any]]] = mapped_column(JSONType)
    request_id: Mapped[Optional[str]] = mapped_column(String(100))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utc_now, nullable=False
    )


class UsageBudget(Base, IdentityMixin, MutableMixin):
    __tablename__ = "usage_budgets"
    __table_args__ = (
        UniqueConstraint("workspace_id", "period_start", name="uq_usage_budget_period"),
    )

    workspace_id: Mapped[str] = mapped_column(
        ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False
    )
    period_start: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    budget_cents: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    hard_limit: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    auto_replenish_cents: Mapped[int] = mapped_column(Integer, default=0, nullable=False)


class UsageEntry(Base, IdentityMixin):
    __tablename__ = "usage_entries"
    __table_args__ = (
        Index("ix_usage_workspace_occurred", "workspace_id", "occurred_at"),
        UniqueConstraint("provider", "provider_event_id", name="uq_usage_provider_event"),
    )

    workspace_id: Mapped[str] = mapped_column(
        ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False
    )
    category: Mapped[str] = mapped_column(String(50), nullable=False)
    provider: Mapped[str] = mapped_column(String(50), nullable=False)
    provider_event_id: Mapped[str] = mapped_column(String(160), nullable=False)
    quantity: Mapped[float] = mapped_column(Numeric(18, 6), nullable=False)
    provider_cost_cents: Mapped[int] = mapped_column(Integer, nullable=False)
    platform_fee_cents: Mapped[int] = mapped_column(Integer, nullable=False)
    customer_cost_cents: Mapped[int] = mapped_column(Integer, nullable=False)
    details: Mapped[dict[str, Any]] = mapped_column(JSONType, default=dict, nullable=False)
    occurred_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utc_now, nullable=False
    )


class IdempotencyRecord(Base, IdentityMixin):
    __tablename__ = "idempotency_records"
    __table_args__ = (
        UniqueConstraint(
            "user_id", "method", "path", "idempotency_key", name="uq_idempotency_request"
        ),
        Index("ix_idempotency_expiry", "expires_at"),
    )

    user_id: Mapped[str] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    workspace_id: Mapped[Optional[str]] = mapped_column(
        ForeignKey("workspaces.id", ondelete="CASCADE")
    )
    method: Mapped[str] = mapped_column(String(10), nullable=False)
    path: Mapped[str] = mapped_column(String(500), nullable=False)
    idempotency_key: Mapped[str] = mapped_column(String(200), nullable=False)
    request_hash: Mapped[str] = mapped_column(String(64), nullable=False)
    response_status: Mapped[int] = mapped_column(Integer, nullable=False)
    response_body: Mapped[Optional[Union[dict[str, Any], list[Any]]]] = mapped_column(JSONType)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utc_now, nullable=False
    )
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
