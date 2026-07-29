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
    self_serve: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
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
    is_platform_owner: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    password_setup_required: Mapped[bool] = mapped_column(
        Boolean, default=False, nullable=False
    )


class Organization(Base, IdentityMixin, MutableMixin):
    __tablename__ = "organizations"
    __table_args__ = (
        Index("ix_organization_internal", "is_internal", "deleted_at"),
    )

    name: Mapped[str] = mapped_column(String(160), nullable=False)
    slug: Mapped[str] = mapped_column(String(100), unique=True, index=True, nullable=False)
    plan_code: Mapped[str] = mapped_column(String(32), nullable=False)
    plan_version: Mapped[int] = mapped_column(Integer, nullable=False)
    trial_ends_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    status: Mapped[str] = mapped_column(String(32), default="trialing", nullable=False)
    active_contact_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    is_internal: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)

    workspaces: Mapped[list["Workspace"]] = relationship(back_populates="organization")


class OrganizationSubscription(Base, IdentityMixin, MutableMixin):
    __tablename__ = "organization_subscriptions"
    __table_args__ = (
        UniqueConstraint("organization_id", name="uq_subscription_organization"),
        UniqueConstraint("organization_id", "id", name="uq_subscription_org_id"),
        UniqueConstraint("stripe_customer_id", name="uq_subscription_stripe_customer"),
        UniqueConstraint("stripe_subscription_id", name="uq_subscription_stripe_subscription"),
        Index("ix_subscription_status_plan", "status", "plan_code"),
    )

    organization_id: Mapped[str] = mapped_column(
        ForeignKey("organizations.id", ondelete="RESTRICT"), nullable=False
    )
    stripe_customer_id: Mapped[Optional[str]] = mapped_column(String(100))
    stripe_subscription_id: Mapped[Optional[str]] = mapped_column(String(100))
    plan_code: Mapped[str] = mapped_column(String(32), nullable=False)
    plan_version: Mapped[int] = mapped_column(Integer, nullable=False)
    billing_interval: Mapped[str] = mapped_column(String(16), nullable=False)
    status: Mapped[str] = mapped_column(String(32), nullable=False)
    cancel_at_period_end: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    current_period_start: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    current_period_end: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    trial_start: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    trial_end: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    canceled_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    ended_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    currency: Mapped[str] = mapped_column(String(3), default="USD", nullable=False)
    unit_amount_cents: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    latest_stripe_event_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    latest_stripe_event_id: Mapped[Optional[str]] = mapped_column(String(100))


class BillingInvoice(Base, IdentityMixin, TimestampMixin):
    __tablename__ = "billing_invoices"
    __table_args__ = (
        UniqueConstraint("stripe_invoice_id", name="uq_billing_invoice_stripe"),
        Index("ix_billing_invoice_org_created", "organization_id", "created_at", "id"),
        Index("ix_billing_invoice_status", "status", "created_at"),
        ForeignKeyConstraint(
            ["organization_id", "subscription_id"],
            ["organization_subscriptions.organization_id", "organization_subscriptions.id"],
            name="fk_billing_invoice_subscription_org",
            ondelete="RESTRICT",
        ),
    )

    organization_id: Mapped[str] = mapped_column(
        ForeignKey("organizations.id", ondelete="RESTRICT"), nullable=False
    )
    subscription_id: Mapped[Optional[str]] = mapped_column(String(36))
    stripe_invoice_id: Mapped[str] = mapped_column(String(100), nullable=False)
    stripe_subscription_id: Mapped[Optional[str]] = mapped_column(String(100))
    status: Mapped[str] = mapped_column(String(32), nullable=False)
    currency: Mapped[str] = mapped_column(String(3), default="USD", nullable=False)
    subtotal_cents: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    total_cents: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    amount_due_cents: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    amount_paid_cents: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    amount_remaining_cents: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    hosted_invoice_url: Mapped[Optional[str]] = mapped_column(Text)
    invoice_pdf_url: Mapped[Optional[str]] = mapped_column(Text)
    period_start: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    period_end: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    due_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    paid_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    stripe_created_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    latest_stripe_event_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    latest_stripe_event_id: Mapped[Optional[str]] = mapped_column(String(100))


class StripeWebhookEvent(Base, IdentityMixin):
    __tablename__ = "stripe_webhook_events"
    __table_args__ = (
        UniqueConstraint("stripe_event_id", name="uq_stripe_webhook_event"),
        Index("ix_stripe_webhook_received", "received_at"),
    )

    organization_id: Mapped[Optional[str]] = mapped_column(
        ForeignKey("organizations.id", ondelete="SET NULL")
    )
    stripe_event_id: Mapped[str] = mapped_column(String(100), nullable=False)
    event_type: Mapped[str] = mapped_column(String(100), nullable=False)
    object_id: Mapped[Optional[str]] = mapped_column(String(100))
    api_version: Mapped[Optional[str]] = mapped_column(String(40))
    livemode: Mapped[bool] = mapped_column(Boolean, nullable=False)
    payload_sha256: Mapped[str] = mapped_column(String(64), nullable=False)
    status: Mapped[str] = mapped_column(String(24), nullable=False)
    error_code: Mapped[Optional[str]] = mapped_column(String(80))
    stripe_created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    received_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utc_now, nullable=False
    )
    processed_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))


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


class IntegrationConnection(Base, IdentityMixin, MutableMixin):
    """Non-secret workspace connection metadata.

    Provider credentials live either in the CRM secret manager or the separate
    RLS-protected encrypted credential table. ``secret_reference`` remains an
    opaque locator and is never returned by the public API.
    """

    __tablename__ = "integration_connections"
    __table_args__ = (
        UniqueConstraint("workspace_id", "provider", name="uq_integration_workspace_provider"),
        Index("uq_integration_workspace_id", "workspace_id", "id", unique=True),
        Index(
            "uq_integration_workspace_id_provider",
            "workspace_id",
            "id",
            "provider",
            unique=True,
        ),
        Index(
            "uq_google_integration_external_account_active",
            "external_account_id",
            unique=True,
            postgresql_where=text(
                "provider = 'google' "
                "AND external_account_id IS NOT NULL "
                "AND deleted_at IS NULL"
            ),
            sqlite_where=text(
                "provider = 'google' "
                "AND external_account_id IS NOT NULL "
                "AND deleted_at IS NULL"
            ),
        ),
        Index("ix_integration_workspace_status", "workspace_id", "status", "provider"),
    )

    workspace_id: Mapped[str] = mapped_column(
        ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False
    )
    provider: Mapped[str] = mapped_column(String(40), nullable=False)
    status: Mapped[str] = mapped_column(String(24), default="disconnected", nullable=False)
    external_account_id: Mapped[Optional[str]] = mapped_column(String(160))
    secret_reference: Mapped[Optional[str]] = mapped_column(String(500))
    scopes: Mapped[list[str]] = mapped_column(JSONType, default=list, nullable=False)
    capabilities: Mapped[dict[str, Any]] = mapped_column(JSONType, default=dict, nullable=False)
    last_health_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    last_event_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    last_error_code: Mapped[Optional[str]] = mapped_column(String(80))


class IntegrationCredential(Base, IdentityMixin, TimestampMixin):
    """Authenticated ciphertext for one workspace provider connection."""

    __tablename__ = "integration_credentials"
    __table_args__ = (
        UniqueConstraint(
            "integration_connection_id", name="uq_integration_credential_connection"
        ),
        Index("ix_integration_credential_workspace", "workspace_id", "provider"),
        ForeignKeyConstraint(
            ["workspace_id", "integration_connection_id", "provider"],
            [
                "integration_connections.workspace_id",
                "integration_connections.id",
                "integration_connections.provider",
            ],
            name="fk_integration_credential_connection_binding",
            ondelete="CASCADE",
        ),
    )

    workspace_id: Mapped[str] = mapped_column(String(36), nullable=False)
    integration_connection_id: Mapped[str] = mapped_column(String(36), nullable=False)
    provider: Mapped[str] = mapped_column(String(40), nullable=False)
    ciphertext: Mapped[str] = mapped_column(Text, nullable=False)
    key_version: Mapped[str] = mapped_column(String(40), default="v1", nullable=False)


class IntegrationOAuthState(Base, IdentityMixin):
    """One-time OAuth state; raw state and PKCE verifier are never persisted."""

    __tablename__ = "integration_oauth_states"
    __table_args__ = (
        UniqueConstraint("token_hash", name="uq_integration_oauth_state_hash"),
        Index(
            "ix_integration_oauth_state_lookup",
            "user_id",
            "workspace_id",
            "provider",
            "used_at",
        ),
        Index("ix_integration_oauth_state_expiry", "expires_at"),
    )

    user_id: Mapped[str] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    workspace_id: Mapped[str] = mapped_column(
        ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False
    )
    provider: Mapped[str] = mapped_column(String(40), nullable=False)
    token_hash: Mapped[str] = mapped_column(String(64), nullable=False)
    code_verifier_ciphertext: Mapped[str] = mapped_column(Text, nullable=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    used_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utc_now, nullable=False
    )


class ProviderWebhookEvent(Base, IdentityMixin):
    """Signature-verified provider event receipt without sensitive payload storage."""

    __tablename__ = "provider_webhook_events"
    __table_args__ = (
        UniqueConstraint("provider", "provider_event_id", name="uq_provider_webhook_event"),
        Index("ix_provider_webhook_received", "provider", "received_at"),
        Index("ix_provider_webhook_workspace", "workspace_id", "received_at"),
    )

    workspace_id: Mapped[Optional[str]] = mapped_column(
        ForeignKey("workspaces.id", ondelete="SET NULL")
    )
    provider: Mapped[str] = mapped_column(String(40), nullable=False)
    provider_event_id: Mapped[str] = mapped_column(String(200), nullable=False)
    external_account_id: Mapped[Optional[str]] = mapped_column(String(160))
    event_type: Mapped[str] = mapped_column(String(120), nullable=False)
    payload_sha256: Mapped[str] = mapped_column(String(64), nullable=False)
    status: Mapped[str] = mapped_column(String(24), nullable=False)
    error_code: Mapped[Optional[str]] = mapped_column(String(80))
    received_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utc_now, nullable=False
    )
    processed_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))


class AIWorkspacePolicy(Base, IdentityMixin, MutableMixin):
    __tablename__ = "ai_workspace_policies"
    __table_args__ = (
        UniqueConstraint("workspace_id", name="uq_ai_policy_workspace"),
    )

    workspace_id: Mapped[str] = mapped_column(
        ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False
    )
    mode: Mapped[str] = mapped_column(String(24), default="observe", nullable=False)
    kill_switch: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    business_name: Mapped[str] = mapped_column(String(160), default="", nullable=False)
    business_summary: Mapped[str] = mapped_column(Text, default="", nullable=False)
    offering_summary: Mapped[str] = mapped_column(Text, default="", nullable=False)
    ideal_customer_profile: Mapped[str] = mapped_column(Text, default="", nullable=False)
    tone: Mapped[str] = mapped_column(String(200), default="clear, helpful, and concise", nullable=False)
    qualification_questions: Mapped[list[str]] = mapped_column(
        JSONType, default=list, nullable=False
    )
    prohibited_claims: Mapped[list[str]] = mapped_column(
        JSONType, default=list, nullable=False
    )
    max_daily_runs: Mapped[int] = mapped_column(Integer, default=50, nullable=False)


class AIAgentRun(Base, IdentityMixin):
    __tablename__ = "ai_agent_runs"
    __table_args__ = (
        UniqueConstraint("workspace_id", "idempotency_key", name="uq_ai_run_workspace_key"),
        Index("ix_ai_run_workspace_created", "workspace_id", "created_at", "id"),
        ForeignKeyConstraint(
            ["workspace_id", "contact_id"],
            ["contacts.workspace_id", "contacts.id"],
            name="fk_ai_run_contact_workspace",
            ondelete="RESTRICT",
        ),
    )

    workspace_id: Mapped[str] = mapped_column(String(36), nullable=False)
    policy_id: Mapped[str] = mapped_column(
        ForeignKey("ai_workspace_policies.id", ondelete="RESTRICT"), nullable=False
    )
    contact_id: Mapped[str] = mapped_column(String(36), nullable=False)
    requested_by_user_id: Mapped[Optional[str]] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL")
    )
    provider: Mapped[str] = mapped_column(String(40), default="gemini", nullable=False)
    model: Mapped[str] = mapped_column(String(100), nullable=False)
    mode: Mapped[str] = mapped_column(String(24), nullable=False)
    task: Mapped[str] = mapped_column(String(24), nullable=False)
    channel: Mapped[str] = mapped_column(String(24), nullable=False)
    goal: Mapped[str] = mapped_column(String(500), nullable=False)
    status: Mapped[str] = mapped_column(String(24), nullable=False)
    prompt_sha256: Mapped[str] = mapped_column(String(64), nullable=False)
    evidence: Mapped[dict[str, Any]] = mapped_column(JSONType, default=dict, nullable=False)
    output: Mapped[Optional[dict[str, Any]]] = mapped_column(JSONType)
    input_tokens: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    output_tokens: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    total_tokens: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    error_code: Mapped[Optional[str]] = mapped_column(String(80))
    idempotency_key: Mapped[str] = mapped_column(String(200), nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utc_now, nullable=False
    )
    completed_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))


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


class AuthActionToken(Base, IdentityMixin):
    """Single-use account lifecycle token; only a non-reversible digest is retained."""

    __tablename__ = "auth_action_tokens"
    __table_args__ = (
        Index("ix_auth_action_user_purpose", "user_id", "purpose", "used_at"),
        Index("ix_auth_action_expiry", "expires_at"),
    )

    user_id: Mapped[str] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    purpose: Mapped[str] = mapped_column(String(40), nullable=False)
    token_hash: Mapped[str] = mapped_column(String(64), unique=True, nullable=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    used_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utc_now, nullable=False
    )


class OrganizationInvitation(Base, IdentityMixin, TimestampMixin):
    __tablename__ = "organization_invitations"
    __table_args__ = (
        UniqueConstraint(
            "organization_id", "idempotency_key", name="uq_invitation_org_key"
        ),
        Index("ix_invitation_org_status", "organization_id", "status", "created_at"),
        Index("ix_invitation_email_status", "email", "status"),
    )

    organization_id: Mapped[str] = mapped_column(
        ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False
    )
    email: Mapped[str] = mapped_column(String(320), nullable=False)
    role: Mapped[str] = mapped_column(String(40), nullable=False)
    workspace_ids: Mapped[list[str]] = mapped_column(JSONType, default=list, nullable=False)
    permissions: Mapped[list[str]] = mapped_column(JSONType, default=list, nullable=False)
    token_hash: Mapped[str] = mapped_column(String(64), unique=True, nullable=False)
    status: Mapped[str] = mapped_column(String(24), default="pending", nullable=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    accepted_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    invited_by_user_id: Mapped[Optional[str]] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL")
    )
    idempotency_key: Mapped[str] = mapped_column(String(200), nullable=False)


class ConsentRecord(Base, IdentityMixin):
    __tablename__ = "consent_records"
    __table_args__ = (
        Index("ix_consent_contact_channel", "workspace_id", "contact_id", "channel", "created_at"),
        ForeignKeyConstraint(
            ["workspace_id", "contact_id"],
            ["contacts.workspace_id", "contacts.id"],
            name="fk_consent_contact_workspace",
            ondelete="RESTRICT",
        ),
    )

    workspace_id: Mapped[str] = mapped_column(String(36), nullable=False)
    contact_id: Mapped[str] = mapped_column(String(36), nullable=False)
    channel: Mapped[str] = mapped_column(String(24), nullable=False)
    status: Mapped[str] = mapped_column(String(24), nullable=False)
    source: Mapped[str] = mapped_column(String(80), nullable=False)
    evidence: Mapped[dict[str, Any]] = mapped_column(JSONType, default=dict, nullable=False)
    legal_basis: Mapped[Optional[str]] = mapped_column(String(80))
    recorded_by_user_id: Mapped[Optional[str]] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL")
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utc_now, nullable=False
    )


class LeadForm(Base, IdentityMixin, MutableMixin):
    __tablename__ = "lead_forms"
    __table_args__ = (
        UniqueConstraint("workspace_id", "slug", name="uq_lead_form_workspace_slug"),
        UniqueConstraint("workspace_id", "id", name="uq_lead_form_workspace_id"),
        Index("ix_lead_form_workspace", "workspace_id", "status", "created_at"),
        ForeignKeyConstraint(
            ["workspace_id", "pipeline_id"],
            ["pipelines.workspace_id", "pipelines.id"],
            name="fk_lead_form_pipeline_workspace",
            ondelete="RESTRICT",
        ),
        ForeignKeyConstraint(
            ["workspace_id", "pipeline_id", "stage_id"],
            ["pipeline_stages.workspace_id", "pipeline_stages.pipeline_id", "pipeline_stages.id"],
            name="fk_lead_form_stage_workspace",
            ondelete="RESTRICT",
        ),
    )

    workspace_id: Mapped[str] = mapped_column(
        ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False
    )
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    slug: Mapped[str] = mapped_column(String(120), unique=True, nullable=False)
    status: Mapped[str] = mapped_column(String(24), default="draft", nullable=False)
    fields: Mapped[list[dict[str, Any]]] = mapped_column(JSONType, default=list, nullable=False)
    pipeline_id: Mapped[Optional[str]] = mapped_column(String(36))
    stage_id: Mapped[Optional[str]] = mapped_column(String(36))
    create_opportunity: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    opportunity_name: Mapped[str] = mapped_column(
        String(180), default="New lead", nullable=False
    )


class LeadSubmission(Base, IdentityMixin):
    __tablename__ = "lead_submissions"
    __table_args__ = (
        UniqueConstraint("form_id", "idempotency_key", name="uq_submission_form_key"),
        Index("ix_submission_workspace_created", "workspace_id", "created_at", "id"),
        ForeignKeyConstraint(
            ["workspace_id", "form_id"],
            ["lead_forms.workspace_id", "lead_forms.id"],
            name="fk_submission_form_workspace",
            ondelete="RESTRICT",
        ),
        ForeignKeyConstraint(
            ["workspace_id", "contact_id"],
            ["contacts.workspace_id", "contacts.id"],
            name="fk_submission_contact_workspace",
            ondelete="RESTRICT",
        ),
        ForeignKeyConstraint(
            ["workspace_id", "opportunity_id"],
            ["opportunities.workspace_id", "opportunities.id"],
            name="fk_submission_opportunity_workspace",
            ondelete="RESTRICT",
        ),
    )

    workspace_id: Mapped[str] = mapped_column(String(36), nullable=False)
    form_id: Mapped[str] = mapped_column(String(36), nullable=False)
    contact_id: Mapped[str] = mapped_column(String(36), nullable=False)
    opportunity_id: Mapped[Optional[str]] = mapped_column(String(36))
    idempotency_key: Mapped[str] = mapped_column(String(200), nullable=False)
    payload: Mapped[dict[str, Any]] = mapped_column(JSONType, default=dict, nullable=False)
    provenance: Mapped[dict[str, Any]] = mapped_column(JSONType, default=dict, nullable=False)
    contact_created: Mapped[bool] = mapped_column(Boolean, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utc_now, nullable=False
    )


class Conversation(Base, IdentityMixin, MutableMixin):
    __tablename__ = "conversations"
    __table_args__ = (
        UniqueConstraint("workspace_id", "id", name="uq_conversation_workspace_id"),
        UniqueConstraint("workspace_id", "idempotency_key", name="uq_conversation_workspace_key"),
        Index("ix_conversation_workspace_updated", "workspace_id", "updated_at", "id"),
        ForeignKeyConstraint(
            ["workspace_id", "contact_id"],
            ["contacts.workspace_id", "contacts.id"],
            name="fk_conversation_contact_workspace",
            ondelete="RESTRICT",
        ),
    )

    workspace_id: Mapped[str] = mapped_column(String(36), nullable=False)
    contact_id: Mapped[str] = mapped_column(String(36), nullable=False)
    channel: Mapped[str] = mapped_column(String(24), nullable=False)
    status: Mapped[str] = mapped_column(String(24), default="open", nullable=False)
    idempotency_key: Mapped[str] = mapped_column(String(200), nullable=False)
    last_message_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))


class ConversationMessage(Base, IdentityMixin):
    __tablename__ = "conversation_messages"
    __table_args__ = (
        UniqueConstraint("workspace_id", "idempotency_key", name="uq_message_workspace_key"),
        Index("ix_message_conversation_created", "conversation_id", "created_at", "id"),
        ForeignKeyConstraint(
            ["workspace_id", "conversation_id"],
            ["conversations.workspace_id", "conversations.id"],
            name="fk_message_conversation_workspace",
            ondelete="CASCADE",
        ),
        ForeignKeyConstraint(
            ["workspace_id", "contact_id"],
            ["contacts.workspace_id", "contacts.id"],
            name="fk_message_contact_workspace",
            ondelete="RESTRICT",
        ),
    )

    workspace_id: Mapped[str] = mapped_column(String(36), nullable=False)
    conversation_id: Mapped[str] = mapped_column(String(36), nullable=False)
    contact_id: Mapped[str] = mapped_column(String(36), nullable=False)
    channel: Mapped[str] = mapped_column(String(24), nullable=False)
    direction: Mapped[str] = mapped_column(String(16), default="outbound", nullable=False)
    body: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[str] = mapped_column(String(32), default="sandbox_sent", nullable=False)
    idempotency_key: Mapped[str] = mapped_column(String(200), nullable=False)
    sent_by_user_id: Mapped[Optional[str]] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL")
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utc_now, nullable=False
    )


class Calendar(Base, IdentityMixin, MutableMixin):
    __tablename__ = "calendars"
    __table_args__ = (
        UniqueConstraint("workspace_id", "slug", name="uq_calendar_workspace_slug"),
        UniqueConstraint("workspace_id", "id", name="uq_calendar_workspace_id"),
        Index("ix_calendar_workspace", "workspace_id", "created_at"),
        ForeignKeyConstraint(
            ["workspace_id", "integration_connection_id"],
            ["integration_connections.workspace_id", "integration_connections.id"],
            name="fk_calendar_integration_workspace",
            ondelete="RESTRICT",
        ),
    )

    workspace_id: Mapped[str] = mapped_column(
        ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False
    )
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    slug: Mapped[str] = mapped_column(String(120), unique=True, nullable=False)
    timezone: Mapped[str] = mapped_column(String(64), nullable=False)
    duration_minutes: Mapped[int] = mapped_column(Integer, default=30, nullable=False)
    availability: Mapped[dict[str, Any]] = mapped_column(JSONType, default=dict, nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    provider: Mapped[str] = mapped_column(String(24), default="crm", nullable=False)
    integration_connection_id: Mapped[Optional[str]] = mapped_column(String(36))
    provider_calendar_id: Mapped[Optional[str]] = mapped_column(String(1024))
    provider_calendar_name: Mapped[Optional[str]] = mapped_column(String(500))
    provider_status: Mapped[str] = mapped_column(
        String(32), default="not_connected", nullable=False
    )


class Appointment(Base, IdentityMixin, MutableMixin):
    __tablename__ = "appointments"
    __table_args__ = (
        UniqueConstraint("calendar_id", "idempotency_key", name="uq_appointment_calendar_key"),
        UniqueConstraint(
            "workspace_id",
            "provider",
            "provider_event_id",
            name="uq_appointment_provider_event",
        ),
        Index("ix_appointment_calendar_start", "calendar_id", "start_at", "status"),
        Index("ix_appointment_workspace_created", "workspace_id", "created_at", "id"),
        Index(
            "ix_appointment_provider_sync",
            "workspace_id",
            "provider_sync_status",
            "created_at",
        ),
        ForeignKeyConstraint(
            ["workspace_id", "calendar_id"],
            ["calendars.workspace_id", "calendars.id"],
            name="fk_appointment_calendar_workspace",
            ondelete="RESTRICT",
        ),
        ForeignKeyConstraint(
            ["workspace_id", "contact_id"],
            ["contacts.workspace_id", "contacts.id"],
            name="fk_appointment_contact_workspace",
            ondelete="RESTRICT",
        ),
    )

    workspace_id: Mapped[str] = mapped_column(String(36), nullable=False)
    calendar_id: Mapped[str] = mapped_column(String(36), nullable=False)
    contact_id: Mapped[str] = mapped_column(String(36), nullable=False)
    attendee_email_snapshot: Mapped[str] = mapped_column(String(320), nullable=False)
    attendee_display_name_snapshot: Mapped[str] = mapped_column(
        String(240), nullable=False
    )
    booking_request_hash: Mapped[Optional[str]] = mapped_column(String(64))
    start_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    end_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    timezone: Mapped[str] = mapped_column(String(64), nullable=False)
    status: Mapped[str] = mapped_column(String(24), default="confirmed", nullable=False)
    idempotency_key: Mapped[str] = mapped_column(String(200), nullable=False)
    provider: Mapped[str] = mapped_column(String(24), default="crm", nullable=False)
    provider_event_id: Mapped[Optional[str]] = mapped_column(String(1024))
    provider_event_etag: Mapped[Optional[str]] = mapped_column(String(512))
    provider_event_url: Mapped[Optional[str]] = mapped_column(String(2048))
    provider_sync_status: Mapped[str] = mapped_column(
        String(32), default="not_applicable", nullable=False
    )
    provider_last_error_code: Mapped[Optional[str]] = mapped_column(String(80))
    provider_synced_at: Mapped[Optional[datetime]] = mapped_column(
        DateTime(timezone=True)
    )


class WorkflowDefinition(Base, IdentityMixin, MutableMixin):
    __tablename__ = "workflow_definitions"
    __table_args__ = (
        UniqueConstraint("workspace_id", "id", name="uq_workflow_workspace_id"),
        Index("ix_workflow_workspace_status", "workspace_id", "status", "created_at"),
    )

    workspace_id: Mapped[str] = mapped_column(
        ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False
    )
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    trigger: Mapped[str] = mapped_column(String(80), nullable=False)
    actions: Mapped[list[dict[str, Any]]] = mapped_column(JSONType, default=list, nullable=False)
    status: Mapped[str] = mapped_column(String(24), default="draft", nullable=False)
    published_version: Mapped[Optional[int]] = mapped_column(Integer)
    last_publish_key: Mapped[Optional[str]] = mapped_column(String(200))


class WorkflowVersion(Base, IdentityMixin):
    __tablename__ = "workflow_versions"
    __table_args__ = (
        UniqueConstraint("workflow_id", "version", name="uq_workflow_version"),
        ForeignKeyConstraint(
            ["workspace_id", "workflow_id"],
            ["workflow_definitions.workspace_id", "workflow_definitions.id"],
            name="fk_workflow_version_workspace",
            ondelete="CASCADE",
        ),
    )

    workspace_id: Mapped[str] = mapped_column(String(36), nullable=False)
    workflow_id: Mapped[str] = mapped_column(String(36), nullable=False)
    version: Mapped[int] = mapped_column(Integer, nullable=False)
    trigger: Mapped[str] = mapped_column(String(80), nullable=False)
    actions: Mapped[list[dict[str, Any]]] = mapped_column(JSONType, default=list, nullable=False)
    published_by_user_id: Mapped[Optional[str]] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL")
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utc_now, nullable=False
    )


class WorkflowRun(Base, IdentityMixin):
    __tablename__ = "workflow_runs"
    __table_args__ = (
        UniqueConstraint("workflow_id", "idempotency_key", name="uq_workflow_run_key"),
        Index("ix_workflow_run_workspace_created", "workspace_id", "created_at", "id"),
        ForeignKeyConstraint(
            ["workspace_id", "workflow_id"],
            ["workflow_definitions.workspace_id", "workflow_definitions.id"],
            name="fk_workflow_run_workspace",
            ondelete="RESTRICT",
        ),
        ForeignKeyConstraint(
            ["workspace_id", "contact_id"],
            ["contacts.workspace_id", "contacts.id"],
            name="fk_workflow_run_contact_workspace",
            ondelete="RESTRICT",
        ),
    )

    workspace_id: Mapped[str] = mapped_column(String(36), nullable=False)
    workflow_id: Mapped[str] = mapped_column(String(36), nullable=False)
    workflow_version: Mapped[int] = mapped_column(Integer, nullable=False)
    contact_id: Mapped[str] = mapped_column(String(36), nullable=False)
    event: Mapped[str] = mapped_column(String(80), nullable=False)
    status: Mapped[str] = mapped_column(String(24), nullable=False)
    actions_executed: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    idempotency_key: Mapped[str] = mapped_column(String(200), nullable=False)
    error: Mapped[Optional[str]] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utc_now, nullable=False
    )


class OutboxEvent(Base, IdentityMixin):
    __tablename__ = "outbox_events"
    __table_args__ = (
        Index("ix_outbox_pending", "status", "available_at", "created_at"),
        Index("ix_outbox_workspace", "workspace_id", "created_at"),
        ForeignKeyConstraint(
            ["organization_id", "workspace_id"],
            ["workspaces.organization_id", "workspaces.id"],
            name="fk_outbox_workspace_org",
            ondelete="CASCADE",
        ),
    )

    organization_id: Mapped[Optional[str]] = mapped_column(
        ForeignKey("organizations.id", ondelete="CASCADE")
    )
    workspace_id: Mapped[Optional[str]] = mapped_column(String(36))
    event_type: Mapped[str] = mapped_column(String(100), nullable=False)
    aggregate_type: Mapped[str] = mapped_column(String(80), nullable=False)
    aggregate_id: Mapped[str] = mapped_column(String(36), nullable=False)
    payload: Mapped[dict[str, Any]] = mapped_column(JSONType, default=dict, nullable=False)
    status: Mapped[str] = mapped_column(String(24), default="pending", nullable=False)
    attempts: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    available_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utc_now, nullable=False
    )
    processed_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utc_now, nullable=False
    )
