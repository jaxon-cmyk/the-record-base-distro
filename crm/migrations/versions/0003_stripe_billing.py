"""Add standalone CRM Stripe subscription billing.

Revision ID: 0003_stripe_billing
Revises: 0002_external_alpha
Create Date: 2026-07-27
"""

from __future__ import annotations

from collections.abc import Sequence
from datetime import datetime, timezone

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision: str = "0003_stripe_billing"
down_revision: str | None = "0002_external_alpha"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_JSON = sa.JSON().with_variant(postgresql.JSONB(), "postgresql")
_NOW = datetime(2026, 7, 27, tzinfo=timezone.utc)
_ENTERPRISE_PLAN_ID = "10000000-0000-4000-8000-000000000004"


def _identity() -> sa.Column:
    return sa.Column("id", sa.String(length=36), primary_key=True)


def _timestamps() -> tuple[sa.Column, sa.Column]:
    return (
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )


def _mutable() -> tuple[sa.Column, sa.Column, sa.Column, sa.Column]:
    created_at, updated_at = _timestamps()
    return (
        created_at,
        updated_at,
        sa.Column("version", sa.Integer(), nullable=False),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
    )


def upgrade() -> None:
    op.add_column(
        "users",
        sa.Column(
            "is_platform_owner",
            sa.Boolean(),
            nullable=False,
            server_default=sa.false(),
        ),
    )
    op.add_column(
        "plan_versions",
        sa.Column("self_serve", sa.Boolean(), nullable=False, server_default=sa.true()),
    )

    plan_versions = sa.table(
        "plan_versions",
        sa.column("id", sa.String(length=36)),
        sa.column("code", sa.String(length=32)),
        sa.column("version", sa.Integer()),
        sa.column("display_name", sa.String(length=80)),
        sa.column("monthly_cents", sa.Integer()),
        sa.column("annual_cents", sa.Integer()),
        sa.column("trial_days", sa.Integer()),
        sa.column("entitlements", _JSON),
        sa.column("active", sa.Boolean()),
        sa.column("self_serve", sa.Boolean()),
        sa.column("effective_from", sa.DateTime(timezone=True)),
        sa.column("created_at", sa.DateTime(timezone=True)),
        sa.column("updated_at", sa.DateTime(timezone=True)),
    )
    op.bulk_insert(
        plan_versions,
        [
            {
                "id": _ENTERPRISE_PLAN_ID,
                "code": "enterprise",
                "version": 1,
                "display_name": "Enterprise",
                "monthly_cents": 0,
                "annual_cents": 0,
                "trial_days": 0,
                "entitlements": {
                    "workspaces": -1,
                    "staff": -1,
                    "active_contacts": -1,
                    "published_workflows": -1,
                    "ai_mode": "autopilot",
                    "api_access": True,
                    "white_label": True,
                    "usage_rebilling": True,
                    "blueprints": True,
                    "sales_assisted": True,
                },
                "active": True,
                "self_serve": False,
                "effective_from": _NOW,
                "created_at": _NOW,
                "updated_at": _NOW,
            }
        ],
    )

    op.create_table(
        "organization_subscriptions",
        _identity(),
        sa.Column(
            "organization_id",
            sa.String(length=36),
            sa.ForeignKey("organizations.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column("stripe_customer_id", sa.String(length=100), nullable=True),
        sa.Column("stripe_subscription_id", sa.String(length=100), nullable=True),
        sa.Column("plan_code", sa.String(length=32), nullable=False),
        sa.Column("plan_version", sa.Integer(), nullable=False),
        sa.Column("billing_interval", sa.String(length=16), nullable=False),
        sa.Column("status", sa.String(length=32), nullable=False),
        sa.Column("cancel_at_period_end", sa.Boolean(), nullable=False),
        sa.Column("current_period_start", sa.DateTime(timezone=True), nullable=True),
        sa.Column("current_period_end", sa.DateTime(timezone=True), nullable=True),
        sa.Column("trial_start", sa.DateTime(timezone=True), nullable=True),
        sa.Column("trial_end", sa.DateTime(timezone=True), nullable=True),
        sa.Column("canceled_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("ended_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("currency", sa.String(length=3), nullable=False),
        sa.Column("unit_amount_cents", sa.Integer(), nullable=False),
        sa.Column("latest_stripe_event_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("latest_stripe_event_id", sa.String(length=100), nullable=True),
        *_mutable(),
        sa.UniqueConstraint("organization_id", name="uq_subscription_organization"),
        sa.UniqueConstraint("organization_id", "id", name="uq_subscription_org_id"),
        sa.UniqueConstraint(
            "stripe_customer_id", name="uq_subscription_stripe_customer"
        ),
        sa.UniqueConstraint(
            "stripe_subscription_id", name="uq_subscription_stripe_subscription"
        ),
    )
    op.create_index(
        "ix_subscription_status_plan",
        "organization_subscriptions",
        ["status", "plan_code"],
    )

    op.create_table(
        "billing_invoices",
        _identity(),
        sa.Column(
            "organization_id",
            sa.String(length=36),
            sa.ForeignKey("organizations.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column("subscription_id", sa.String(length=36), nullable=True),
        sa.Column("stripe_invoice_id", sa.String(length=100), nullable=False),
        sa.Column("stripe_subscription_id", sa.String(length=100), nullable=True),
        sa.Column("status", sa.String(length=32), nullable=False),
        sa.Column("currency", sa.String(length=3), nullable=False),
        sa.Column("subtotal_cents", sa.Integer(), nullable=False),
        sa.Column("total_cents", sa.Integer(), nullable=False),
        sa.Column("amount_due_cents", sa.Integer(), nullable=False),
        sa.Column("amount_paid_cents", sa.Integer(), nullable=False),
        sa.Column("amount_remaining_cents", sa.Integer(), nullable=False),
        sa.Column("hosted_invoice_url", sa.Text(), nullable=True),
        sa.Column("invoice_pdf_url", sa.Text(), nullable=True),
        sa.Column("period_start", sa.DateTime(timezone=True), nullable=True),
        sa.Column("period_end", sa.DateTime(timezone=True), nullable=True),
        sa.Column("due_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("paid_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("stripe_created_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("latest_stripe_event_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("latest_stripe_event_id", sa.String(length=100), nullable=True),
        *_timestamps(),
        sa.ForeignKeyConstraint(
            ["organization_id", "subscription_id"],
            ["organization_subscriptions.organization_id", "organization_subscriptions.id"],
            name="fk_billing_invoice_subscription_org",
            ondelete="RESTRICT",
        ),
        sa.UniqueConstraint("stripe_invoice_id", name="uq_billing_invoice_stripe"),
    )
    op.create_index(
        "ix_billing_invoice_org_created",
        "billing_invoices",
        ["organization_id", "created_at", "id"],
    )
    op.create_index(
        "ix_billing_invoice_status", "billing_invoices", ["status", "created_at"]
    )

    op.create_table(
        "stripe_webhook_events",
        _identity(),
        sa.Column(
            "organization_id",
            sa.String(length=36),
            sa.ForeignKey("organizations.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("stripe_event_id", sa.String(length=100), nullable=False),
        sa.Column("event_type", sa.String(length=100), nullable=False),
        sa.Column("object_id", sa.String(length=100), nullable=True),
        sa.Column("api_version", sa.String(length=40), nullable=True),
        sa.Column("livemode", sa.Boolean(), nullable=False),
        sa.Column("payload_sha256", sa.String(length=64), nullable=False),
        sa.Column("status", sa.String(length=24), nullable=False),
        sa.Column("error_code", sa.String(length=80), nullable=True),
        sa.Column("stripe_created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("received_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("processed_at", sa.DateTime(timezone=True), nullable=True),
        sa.UniqueConstraint("stripe_event_id", name="uq_stripe_webhook_event"),
    )
    op.create_index(
        "ix_stripe_webhook_received", "stripe_webhook_events", ["received_at"]
    )

    if op.get_bind().dialect.name == "postgresql":
        _install_postgresql_security()


def _install_postgresql_security() -> None:
    op.execute(
        """
        CREATE OR REPLACE FUNCTION crm_is_platform_owner()
        RETURNS boolean
        LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
        AS $$
          SELECT EXISTS (
            SELECT 1 FROM users
            WHERE id = current_setting('crm.user_id', true)
              AND is_platform_owner
              AND is_active
              AND deleted_at IS NULL
          )
        $$
        """
    )
    op.execute(
        """
        CREATE OR REPLACE FUNCTION crm_stripe_can_access_organization(target_organization_id text)
        RETURNS boolean
        LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
        AS $$
          SELECT target_organization_id = current_setting(
            'crm.stripe_organization_id', true
          )
        $$
        """
    )
    for table_name in ("organization_subscriptions", "billing_invoices"):
        op.execute(f"ALTER TABLE {table_name} ENABLE ROW LEVEL SECURITY")
        op.execute(
            f"CREATE POLICY crm_billing_organization_isolation ON {table_name} "
            "USING (crm_can_access_organization(organization_id) "
            "OR crm_is_platform_owner() "
            "OR crm_stripe_can_access_organization(organization_id)) "
            "WITH CHECK (crm_can_access_organization(organization_id) "
            "OR crm_is_platform_owner() "
            "OR crm_stripe_can_access_organization(organization_id))"
        )
    op.execute("ALTER TABLE stripe_webhook_events ENABLE ROW LEVEL SECURITY")
    op.execute(
        """
        CREATE POLICY crm_stripe_event_isolation ON stripe_webhook_events
        USING (
          crm_is_platform_owner()
          OR (organization_id IS NOT NULL AND crm_can_access_organization(organization_id))
          OR stripe_event_id = current_setting('crm.stripe_event_id', true)
        )
        WITH CHECK (
          crm_is_platform_owner()
          OR (organization_id IS NOT NULL AND crm_can_access_organization(organization_id))
          OR stripe_event_id = current_setting('crm.stripe_event_id', true)
        )
        """
    )
    op.execute(
        """
        CREATE OR REPLACE FUNCTION crm_reject_processed_stripe_event_mutation()
        RETURNS trigger
        LANGUAGE plpgsql
        AS $$
        BEGIN
          IF TG_OP = 'DELETE' OR OLD.status <> 'processing' THEN
            RAISE EXCEPTION 'stripe_webhook_events is immutable after processing'
              USING ERRCODE = '55000';
          END IF;
          RETURN NEW;
        END
        $$
        """
    )
    op.execute(
        """
        CREATE TRIGGER crm_stripe_webhook_events_immutable
        BEFORE UPDATE OR DELETE ON stripe_webhook_events
        FOR EACH ROW EXECUTE FUNCTION crm_reject_processed_stripe_event_mutation()
        """
    )

    # Platform-owner and verified Stripe writes produce the same immutable audit
    # evidence as tenant operations without granting either access to other tenants.
    op.execute("DROP POLICY IF EXISTS crm_audit_isolation ON audit_events")
    op.execute(
        """
        CREATE POLICY crm_audit_isolation ON audit_events
        USING (
          crm_is_platform_owner()
          OR (workspace_id IS NOT NULL AND (
            crm_can_access_workspace(workspace_id)
            OR crm_public_can_access_workspace(workspace_id)
          ))
          OR crm_can_access_organization(organization_id)
          OR crm_stripe_can_access_organization(organization_id)
        )
        WITH CHECK (
          crm_is_platform_owner()
          OR (workspace_id IS NOT NULL AND (
            crm_can_access_workspace(workspace_id)
            OR crm_public_can_access_workspace(workspace_id)
          ))
          OR crm_can_access_organization(organization_id)
          OR crm_stripe_can_access_organization(organization_id)
        )
        """
    )


def downgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        op.execute("DROP POLICY IF EXISTS crm_audit_isolation ON audit_events")
        op.execute(
            "CREATE POLICY crm_audit_isolation ON audit_events "
            "USING ((workspace_id IS NOT NULL AND (crm_can_access_workspace(workspace_id) "
            "OR crm_public_can_access_workspace(workspace_id))) "
            "OR crm_can_access_organization(organization_id)) "
            "WITH CHECK ((workspace_id IS NOT NULL AND (crm_can_access_workspace(workspace_id) "
            "OR crm_public_can_access_workspace(workspace_id))) "
            "OR crm_can_access_organization(organization_id))"
        )
        op.execute(
            "DROP TRIGGER IF EXISTS crm_stripe_webhook_events_immutable "
            "ON stripe_webhook_events"
        )
        op.execute(
            "DROP FUNCTION IF EXISTS crm_reject_processed_stripe_event_mutation()"
        )
        op.execute(
            "DROP POLICY IF EXISTS crm_stripe_event_isolation ON stripe_webhook_events"
        )
        for table_name in ("billing_invoices", "organization_subscriptions"):
            op.execute(
                f"DROP POLICY IF EXISTS crm_billing_organization_isolation ON {table_name}"
            )
        op.execute("DROP FUNCTION IF EXISTS crm_stripe_can_access_organization(text)")
        op.execute("DROP FUNCTION IF EXISTS crm_is_platform_owner()")

    op.drop_table("stripe_webhook_events")
    op.drop_index("ix_billing_invoice_status", table_name="billing_invoices")
    op.drop_index("ix_billing_invoice_org_created", table_name="billing_invoices")
    op.drop_table("billing_invoices")
    op.drop_index(
        "ix_subscription_status_plan", table_name="organization_subscriptions"
    )
    op.drop_table("organization_subscriptions")
    op.execute(
        sa.text("DELETE FROM plan_versions WHERE id = :id").bindparams(
            id=_ENTERPRISE_PLAN_ID
        )
    )
    op.drop_column("plan_versions", "self_serve")
    op.drop_column("users", "is_platform_owner")
