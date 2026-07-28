from __future__ import annotations

import hashlib
import hmac
import json
import re
import time
from datetime import timedelta
from typing import Any

from httpx import ASGITransport, AsyncClient
from pydantic import SecretStr, ValidationError
import pytest
from sqlalchemy import func, select

from crm.api.app import app
from crm.api.config import Settings, get_settings
from crm.api.database import SessionFactory
from crm.api.models import (
    IdempotencyRecord,
    Membership,
    Organization,
    OrganizationSubscription,
    StripeWebhookEvent,
    User,
    utc_now,
)
from crm.api.security import hash_password
from crm.api.stripe_billing import get_stripe_gateway

from .conftest import csrf_headers, signup


STRIPE_IDS = {
    "stripe_product_starter": "prod_starter_test",
    "stripe_product_pro": "prod_pro_test",
    "stripe_product_agency": "prod_agency_test",
    "stripe_product_enterprise": "prod_enterprise_test",
    "stripe_price_starter_monthly": "price_starter_monthly_test",
    "stripe_price_starter_annual": "price_starter_annual_test",
    "stripe_price_pro_monthly": "price_pro_monthly_test",
    "stripe_price_pro_annual": "price_pro_annual_test",
    "stripe_price_agency_monthly": "price_agency_monthly_test",
    "stripe_price_agency_annual": "price_agency_annual_test",
}


@pytest.fixture
def stripe_settings(monkeypatch: pytest.MonkeyPatch):
    settings = get_settings()
    monkeypatch.setattr(settings, "stripe_restricted_key", SecretStr("rk_test_billing"))
    monkeypatch.setattr(settings, "stripe_webhook_secret", SecretStr("whsec_billing_test"))
    for name, value in STRIPE_IDS.items():
        monkeypatch.setattr(settings, name, value)
    monkeypatch.setattr(
        settings,
        "stripe_checkout_success_url",
        "https://crm.example.test/billing/success?session_id={CHECKOUT_SESSION_ID}",
    )
    monkeypatch.setattr(
        settings, "stripe_checkout_cancel_url", "https://crm.example.test/pricing"
    )
    monkeypatch.setattr(
        settings, "stripe_portal_return_url", "https://crm.example.test/app"
    )
    monkeypatch.setattr(
        settings,
        "stripe_enterprise_sales_url",
        "https://crm.example.test/contact-sales",
    )
    get_stripe_gateway.cache_clear()
    yield settings
    app.dependency_overrides.pop(get_stripe_gateway, None)
    get_stripe_gateway.cache_clear()


class FakeStripeGateway:
    def __init__(self) -> None:
        self.checkout_calls: list[tuple[dict[str, Any], str]] = []
        self.portal_calls: list[tuple[dict[str, Any], str]] = []
        self.subscription: dict[str, Any] | None = None

    async def create_checkout_session(
        self, params: dict[str, Any], *, idempotency_key: str
    ) -> dict[str, Any]:
        self.checkout_calls.append((params, idempotency_key))
        return {
            "id": "cs_test_checkout",
            "url": "https://checkout.stripe.test/session",
            "expires_at": int((utc_now() + timedelta(minutes=30)).timestamp()),
        }

    async def create_portal_session(
        self, params: dict[str, Any], *, idempotency_key: str
    ) -> dict[str, Any]:
        self.portal_calls.append((params, idempotency_key))
        return {
            "id": "bps_test_portal",
            "url": "https://billing.stripe.test/session",
        }

    async def retrieve_subscription(self, subscription_id: str) -> dict[str, Any]:
        assert self.subscription is not None
        return self.subscription


def _configure_fake_gateway(fake: FakeStripeGateway) -> None:
    app.dependency_overrides[get_stripe_gateway] = lambda: fake


async def _create_organization_member(
    organization_id: str, *, email: str, role: str, workspace_id: str | None = None
) -> User:
    async with SessionFactory() as db:
        user = User(
            email=email,
            full_name=role.replace("_", " ").title(),
            password_hash=hash_password("correct-horse-123"),
            email_verified_at=utc_now(),
        )
        db.add(user)
        await db.flush()
        db.add(
            Membership(
                user_id=user.id,
                organization_id=organization_id,
                workspace_id=workspace_id,
                role=role,
            )
        )
        await db.commit()
        return user


async def _login(client: AsyncClient, email: str) -> None:
    response = await client.post(
        "/api/crm/v1/auth/login",
        json={"email": email, "password": "correct-horse-123"},
    )
    assert response.status_code == 200, response.text


def _subscription_object(
    organization_id: str,
    *,
    subscription_id: str = "sub_test_pro",
    customer_id: str = "cus_test_org",
    product_id: str = "prod_pro_test",
    price_id: str = "price_pro_monthly_test",
    status: str = "active",
    plan_code: str = "pro",
    amount: int = 24_900,
    extra_product_id: str | None = None,
) -> dict[str, Any]:
    now = int(time.time())
    items = [
        {
            "quantity": 1,
            "current_period_start": now,
            "current_period_end": now + 2_592_000,
            "price": {
                "id": price_id,
                "product": product_id,
                "currency": "usd",
                "unit_amount": amount,
                "recurring": {"interval": "month", "interval_count": 1},
            },
        }
    ]
    if extra_product_id:
        items.append(
            {
                "quantity": 1,
                "current_period_start": now,
                "current_period_end": now + 2_592_000,
                "price": {
                    "id": "price_unrecognized_extra",
                    "product": extra_product_id,
                    "currency": "usd",
                    "unit_amount": 1_000,
                    "recurring": {"interval": "month", "interval_count": 1},
                },
            }
        )
    return {
        "id": subscription_id,
        "object": "subscription",
        "customer": customer_id,
        "status": status,
        "cancel_at_period_end": False,
        "metadata": {
            "organization_id": organization_id,
            "plan_code": plan_code,
            "plan_version": "1",
            "billing_interval": "monthly",
        },
        "items": {"data": items},
        "trial_start": None,
        "trial_end": None,
    }


def _signed_event(
    event_id: str,
    event_type: str,
    obj: dict[str, Any],
    *,
    created: int | None = None,
) -> tuple[bytes, str]:
    now = int(time.time())
    payload = json.dumps(
        {
            "id": event_id,
            "object": "event",
            "api_version": "2026-06-24.dahlia",
            "created": created or now,
            "livemode": False,
            "type": event_type,
            "data": {"object": obj},
        },
        separators=(",", ":"),
    ).encode()
    signature = hmac.new(
        b"whsec_billing_test", f"{now}.".encode() + payload, hashlib.sha256
    ).hexdigest()
    return payload, f"t={now},v1={signature}"


async def test_checkout_uses_hosted_subscription_trial_and_local_idempotency(
    client: AsyncClient, stripe_settings
) -> None:
    session = await signup(client, email="billing-owner@example.com")
    organization_id = session["organization"]["id"]
    fake = FakeStripeGateway()
    _configure_fake_gateway(fake)
    headers = {**csrf_headers(client), "Idempotency-Key": "checkout-one"}
    response = await client.post(
        f"/api/crm/v1/organizations/{organization_id}/billing/checkout",
        headers=headers,
        json={"plan_code": "pro", "billing_interval": "monthly"},
    )
    assert response.status_code == 200, response.text
    assert response.json()["session_id"] == "cs_test_checkout"
    assert len(fake.checkout_calls) == 1
    params, provider_key = fake.checkout_calls[0]
    assert params["mode"] == "subscription"
    assert params["line_items"] == [
        {"price": "price_pro_monthly_test", "quantity": 1}
    ]
    assert params["automatic_tax"] == {"enabled": False}
    assert "payment_method_types" not in params
    assert params["payment_method_collection"] == "always"
    assert params["subscription_data"]["trial_period_days"] == 14
    assert params["subscription_data"]["trial_settings"] == {
        "end_behavior": {"missing_payment_method": "cancel"}
    }
    assert re.fullmatch(r"crm_subscription_[a-z]{8}", params["integration_identifier"])
    assert provider_key.startswith("crm_checkout_")
    assert "checkout-one" not in provider_key

    replay = await client.post(
        f"/api/crm/v1/organizations/{organization_id}/billing/checkout",
        headers=headers,
        json={"plan_code": "pro", "billing_interval": "monthly"},
    )
    assert replay.status_code == 200
    assert replay.json() == response.json()
    assert len(fake.checkout_calls) == 1
    conflict = await client.post(
        f"/api/crm/v1/organizations/{organization_id}/billing/checkout",
        headers=headers,
        json={"plan_code": "agency", "billing_interval": "monthly"},
    )
    assert conflict.status_code == 409
    async with SessionFactory() as db:
        assert (
            await db.scalar(select(func.count(IdempotencyRecord.id)))
        ) == 1


async def test_enterprise_is_not_available_through_public_signup(
    client: AsyncClient,
) -> None:
    plans = await client.get("/api/crm/v1/plans")
    assert plans.status_code == 200
    assert [item["code"] for item in plans.json()] == ["starter", "pro", "agency"]
    response = await client.post(
        "/api/crm/v1/auth/signup",
        json={
            "email": "enterprise-self-serve@example.com",
            "password": "correct-horse-123",
            "full_name": "Enterprise Self Serve",
            "organization_name": "Enterprise Attempt",
            "workspace_name": "Main",
            "plan_code": "enterprise",
        },
    )
    assert response.status_code == 422


async def test_tenant_billing_roles_and_platform_owner_are_separate(
    client: AsyncClient, stripe_settings
) -> None:
    session = await signup(client, email="tenant-owner@example.com")
    organization_id = session["organization"]["id"]
    workspace_id = session["workspace"]["id"]
    organization_admin = await _create_organization_member(
        organization_id,
        email="organization-admin@example.com",
        role="organization_admin",
    )
    await _create_organization_member(
        organization_id,
        email="billing-admin@example.com",
        role="billing_admin",
    )
    await _create_organization_member(
        organization_id,
        email="workspace-admin@example.com",
        role="workspace_admin",
        workspace_id=workspace_id,
    )

    for email, expected in (
        ("organization-admin@example.com", 200),
        ("billing-admin@example.com", 200),
        ("workspace-admin@example.com", 404),
    ):
        async with AsyncClient(
            transport=ASGITransport(app=app), base_url="http://testserver"
        ) as member_client:
            await _login(member_client, email)
            response = await member_client.get(
                f"/api/crm/v1/organizations/{organization_id}/billing/summary"
            )
            assert response.status_code == expected, (email, response.text)
            assert (
                await member_client.get("/api/crm/v1/admin/billing/overview")
            ).status_code == 404

    assert (await client.get("/api/crm/v1/admin/billing/overview")).status_code == 404
    assert (await client.get("/api/crm/v1/admin/customers")).status_code == 404
    async with SessionFactory() as db:
        owner = await db.get(User, session["user"]["id"])
        assert owner
        owner.is_platform_owner = True
        await db.commit()
    overview = await client.get("/api/crm/v1/admin/billing/overview")
    assert overview.status_code == 200, overview.text
    assert overview.json()["organizations_total"] == 1
    customers = await client.get("/api/crm/v1/admin/customers?search=tenant-owner")
    assert customers.status_code == 200, customers.text
    assert customers.json()["items"] == [
        {
            "organization_id": organization_id,
            "organization_name": "Example Company",
            "organization_slug": "example-company",
            "organization_status": "trialing",
            "plan_code": "starter",
            "owner_email": "tenant-owner@example.com",
            "members_count": 4,
            "workspaces_count": 1,
            "active_contacts": 0,
            "subscription_status": None,
            "stripe_customer_id": None,
            "created_at": customers.json()["items"][0]["created_at"],
        }
    ]
    users = await client.get("/api/crm/v1/admin/users?search=organization-admin")
    assert users.status_code == 200, users.text
    assert users.json()["items"][0]["email"] == "organization-admin@example.com"
    assert users.json()["items"][0]["is_active"] is True
    suspended = await client.patch(
        f"/api/crm/v1/admin/users/{organization_admin.id}/status",
        headers=csrf_headers(client),
        json={
            "is_active": False,
            "reason": "Approved access suspension",
            "confirmation": "UPDATE_USER_ACCESS",
        },
    )
    assert suspended.status_code == 200, suspended.text
    assert suspended.json()["is_active"] is False
    changed_plan = await client.patch(
        f"/api/crm/v1/admin/organizations/{organization_id}/plan",
        headers=csrf_headers(client),
        json={
            "plan_code": "pro",
            "reason": "Approved trial upgrade",
            "confirmation": "UPDATE_UNBILLED_PLAN",
        },
    )
    assert changed_plan.status_code == 200, changed_plan.text
    assert changed_plan.json()["plan_code"] == "pro"


async def test_portal_requires_customer_and_uses_fixed_return_url(
    client: AsyncClient, stripe_settings
) -> None:
    session = await signup(client, email="portal-owner@example.com", plan_code="pro")
    organization_id = session["organization"]["id"]
    fake = FakeStripeGateway()
    _configure_fake_gateway(fake)
    missing = await client.post(
        f"/api/crm/v1/organizations/{organization_id}/billing/portal",
        headers={**csrf_headers(client), "Idempotency-Key": "portal-missing"},
        json={},
    )
    assert missing.status_code == 409
    async with SessionFactory() as db:
        db.add(
            OrganizationSubscription(
                organization_id=organization_id,
                stripe_customer_id="cus_portal",
                stripe_subscription_id="sub_portal",
                plan_code="pro",
                plan_version=1,
                billing_interval="monthly",
                status="active",
                currency="USD",
                unit_amount_cents=24_900,
            )
        )
        await db.commit()
    response = await client.post(
        f"/api/crm/v1/organizations/{organization_id}/billing/portal",
        headers={**csrf_headers(client), "Idempotency-Key": "portal-one"},
        json={},
    )
    assert response.status_code == 200, response.text
    assert fake.portal_calls[0][0] == {
        "customer": "cus_portal",
        "return_url": "https://crm.example.test/app",
    }


async def test_verified_webhook_is_deduplicated_and_older_events_do_not_regress_state(
    client: AsyncClient, stripe_settings
) -> None:
    session = await signup(client, email="webhook-owner@example.com")
    organization_id = session["organization"]["id"]
    active_object = _subscription_object(organization_id)
    authoritative_created = int(time.time())
    payload, signature = _signed_event(
        "evt_subscription_active",
        "customer.subscription.created",
        active_object,
        created=authoritative_created,
    )
    invalid = await client.post(
        "/api/crm/v1/billing/webhooks/stripe",
        content=payload,
        headers={"Stripe-Signature": "t=1,v1=invalid"},
    )
    assert invalid.status_code == 400
    response = await client.post(
        "/api/crm/v1/billing/webhooks/stripe",
        content=payload,
        headers={"Stripe-Signature": signature},
    )
    assert response.status_code == 200, response.text
    assert response.json() == {"received": True, "duplicate": False}
    duplicate = await client.post(
        "/api/crm/v1/billing/webhooks/stripe",
        content=payload,
        headers={"Stripe-Signature": signature},
    )
    assert duplicate.status_code == 200
    assert duplicate.json()["duplicate"] is True

    checkout_payload, checkout_signature = _signed_event(
        "evt_checkout_same_second",
        "checkout.session.completed",
        {
            "id": "cs_test_same_second",
            "customer": "cus_test_org",
            "subscription": "sub_test_pro",
            "metadata": {
                "organization_id": organization_id,
                "plan_code": "pro",
                "plan_version": "1",
                "billing_interval": "monthly",
                "product_id": "prod_pro_test",
            },
        },
        created=authoritative_created,
    )
    checkout = await client.post(
        "/api/crm/v1/billing/webhooks/stripe",
        content=checkout_payload,
        headers={"Stripe-Signature": checkout_signature},
    )
    assert checkout.status_code == 200, checkout.text

    older_object = _subscription_object(organization_id, status="canceled")
    older_payload, older_signature = _signed_event(
        "evt_subscription_older_delete",
        "customer.subscription.deleted",
        older_object,
        created=int(time.time()) - 60,
    )
    older = await client.post(
        "/api/crm/v1/billing/webhooks/stripe",
        content=older_payload,
        headers={"Stripe-Signature": older_signature},
    )
    assert older.status_code == 200, older.text
    async with SessionFactory() as db:
        organization = await db.get(Organization, organization_id)
        subscription = await db.scalar(
            select(OrganizationSubscription).where(
                OrganizationSubscription.organization_id == organization_id
            )
        )
        assert organization and organization.status == "active"
        assert subscription and subscription.status == "active"
        assert await db.scalar(select(func.count(StripeWebhookEvent.id))) == 3


async def test_invoice_webhook_populates_tenant_and_platform_views(
    client: AsyncClient, stripe_settings
) -> None:
    session = await signup(client, email="invoice-owner@example.com")
    organization_id = session["organization"]["id"]
    subscription_payload, subscription_signature = _signed_event(
        "evt_invoice_subscription",
        "customer.subscription.created",
        _subscription_object(organization_id),
    )
    assert (
        await client.post(
            "/api/crm/v1/billing/webhooks/stripe",
            content=subscription_payload,
            headers={"Stripe-Signature": subscription_signature},
        )
    ).status_code == 200
    now = int(time.time())
    invoice_object = {
        "id": "in_test_paid",
        "object": "invoice",
        "customer": "cus_test_org",
        "status": "paid",
        "currency": "usd",
        "subtotal": 24_900,
        "total": 24_900,
        "amount_due": 24_900,
        "amount_paid": 24_900,
        "amount_remaining": 0,
        "hosted_invoice_url": "https://invoice.stripe.test/hosted",
        "invoice_pdf": "https://invoice.stripe.test/pdf",
        "period_start": now,
        "period_end": now + 2_592_000,
        "created": now,
        "status_transitions": {"paid_at": now},
        "parent": {
            "subscription_details": {
                "subscription": "sub_test_pro",
                "metadata": {"organization_id": organization_id},
            }
        },
    }
    invoice_payload, invoice_signature = _signed_event(
        "evt_invoice_paid", "invoice.paid", invoice_object
    )
    response = await client.post(
        "/api/crm/v1/billing/webhooks/stripe",
        content=invoice_payload,
        headers={"Stripe-Signature": invoice_signature},
    )
    assert response.status_code == 200, response.text

    failed_old_invoice = {
        **invoice_object,
        "id": "in_test_old_subscription_failed",
        "status": "open",
        "amount_paid": 0,
        "amount_remaining": 24_900,
        "parent": {
            "subscription_details": {
                "subscription": "sub_old_replaced",
                "metadata": {"organization_id": organization_id},
            }
        },
    }
    failed_payload, failed_signature = _signed_event(
        "evt_old_invoice_failed", "invoice.payment_failed", failed_old_invoice
    )
    failed_response = await client.post(
        "/api/crm/v1/billing/webhooks/stripe",
        content=failed_payload,
        headers={"Stripe-Signature": failed_signature},
    )
    assert failed_response.status_code == 200, failed_response.text
    async with SessionFactory() as db:
        organization = await db.get(Organization, organization_id)
        subscription = await db.scalar(
            select(OrganizationSubscription).where(
                OrganizationSubscription.organization_id == organization_id
            )
        )
        assert organization and organization.status == "active"
        assert subscription and subscription.status == "active"

    invoices = await client.get(
        f"/api/crm/v1/organizations/{organization_id}/billing/invoices"
    )
    assert invoices.status_code == 200
    paid_invoice = next(
        item
        for item in invoices.json()["items"]
        if item["hosted_invoice_url"] == "https://invoice.stripe.test/hosted"
        and item["status"] == "paid"
    )
    assert paid_invoice["amount_paid_cents"] == 24_900

    async with SessionFactory() as db:
        owner = await db.get(User, session["user"]["id"])
        assert owner
        owner.is_platform_owner = True
        await db.commit()
    overview = await client.get("/api/crm/v1/admin/billing/overview")
    assert overview.status_code == 200
    assert overview.json()["invoice_revenue_cents"] == 24_900
    transactions = await client.get("/api/crm/v1/admin/billing/transactions")
    assert transactions.status_code == 200
    assert {item["stripe_invoice_id"] for item in transactions.json()["items"]} == {
        "in_test_paid",
        "in_test_old_subscription_failed",
    }

    async with SessionFactory() as db:
        subscription = await db.scalar(
            select(OrganizationSubscription).where(
                OrganizationSubscription.organization_id == organization_id
            )
        )
        assert subscription
        subscription.deleted_at = utc_now()
        await db.commit()
    overview = await client.get("/api/crm/v1/admin/billing/overview")
    assert overview.json()["subscriptions_total"] == 0
    subscriptions = await client.get("/api/crm/v1/admin/billing/subscriptions")
    assert subscriptions.json()["items"] == []

    async with SessionFactory() as db:
        organization = await db.get(Organization, organization_id)
        assert organization
        organization.deleted_at = utc_now()
        await db.commit()
    overview = await client.get("/api/crm/v1/admin/billing/overview")
    assert overview.json()["organizations_total"] == 0
    assert overview.json()["invoice_revenue_cents"] == 0
    transactions = await client.get("/api/crm/v1/admin/billing/transactions")
    assert transactions.json()["items"] == []


async def test_platform_owner_links_only_validated_enterprise_subscription(
    client: AsyncClient, stripe_settings
) -> None:
    session = await signup(client, email="platform-owner@example.com")
    organization_id = session["organization"]["id"]
    async with SessionFactory() as db:
        owner = await db.get(User, session["user"]["id"])
        assert owner
        owner.is_platform_owner = True
        await db.commit()
    fake = FakeStripeGateway()
    _configure_fake_gateway(fake)
    fake.subscription = _subscription_object(
        organization_id,
        subscription_id="sub_enterprise_invalid",
        product_id="prod_enterprise_test",
        price_id="price_enterprise_quote",
        plan_code="enterprise",
        amount=80_000,
        extra_product_id="prod_unrecognized",
    )
    headers = {**csrf_headers(client), "Idempotency-Key": "enterprise-link-invalid"}
    invalid = await client.post(
        "/api/crm/v1/admin/billing/subscriptions/enterprise",
        headers=headers,
        json={
            "organization_id": organization_id,
            "stripe_subscription_id": "sub_enterprise_invalid",
            "confirmation": "LINK_APPROVED_ENTERPRISE_SUBSCRIPTION",
        },
    )
    assert invalid.status_code == 409

    fake.subscription = _subscription_object(
        organization_id,
        subscription_id="sub_enterprise_valid",
        product_id="prod_enterprise_test",
        price_id="price_enterprise_quote",
        plan_code="enterprise",
        amount=80_000,
    )
    valid = await client.post(
        "/api/crm/v1/admin/billing/subscriptions/enterprise",
        headers={**csrf_headers(client), "Idempotency-Key": "enterprise-link-valid"},
        json={
            "organization_id": organization_id,
            "stripe_subscription_id": "sub_enterprise_valid",
            "confirmation": "LINK_APPROVED_ENTERPRISE_SUBSCRIPTION",
        },
    )
    assert valid.status_code == 200, valid.text
    assert valid.json()["plan_code"] == "enterprise"
    assert valid.json()["unit_amount_cents"] == 80_000


def _production_settings(**overrides: object) -> dict[str, object]:
    values: dict[str, object] = {
        "CRM_ENVIRONMENT": "production",
        "CRM_DATABASE_URL": "postgresql+asyncpg://crm@localhost/crm",
        "CRM_REDIS_URL": "rediss://localhost/0",
        "CRM_JWT_SECRET": "vY8qZ2mN7pR4tW9xC6bK3sF1hD5jL0aQ",
        "CRM_REFRESH_SECRET": "B4nM8zX2cV6lK0jH5gF9dS3aP7oI1uYq",
        "CRM_ACTION_TOKEN_SECRET": "Z9vQ4mR7tY2pL8dN5cK1sH6jF3aW0xBu",
        "CRM_COOKIE_SECURE": True,
        "CRM_ALLOWED_ORIGINS": "https://crm.example.test",
        "CRM_STRIPE_RESTRICTED_KEY": "rk_live_realistic_value_for_validation",
        "CRM_STRIPE_WEBHOOK_SECRET": "whsec_realistic_value_for_validation",
        "CRM_STRIPE_PRODUCT_STARTER": "prod_starter",
        "CRM_STRIPE_PRODUCT_PRO": "prod_pro",
        "CRM_STRIPE_PRODUCT_AGENCY": "prod_agency",
        "CRM_STRIPE_PRODUCT_ENTERPRISE": "prod_enterprise",
        "CRM_STRIPE_PRICE_STARTER_MONTHLY": "price_starter_monthly",
        "CRM_STRIPE_PRICE_STARTER_ANNUAL": "price_starter_annual",
        "CRM_STRIPE_PRICE_PRO_MONTHLY": "price_pro_monthly",
        "CRM_STRIPE_PRICE_PRO_ANNUAL": "price_pro_annual",
        "CRM_STRIPE_PRICE_AGENCY_MONTHLY": "price_agency_monthly",
        "CRM_STRIPE_PRICE_AGENCY_ANNUAL": "price_agency_annual",
        "CRM_STRIPE_CHECKOUT_SUCCESS_URL": "https://crm.example.test/success",
        "CRM_STRIPE_CHECKOUT_CANCEL_URL": "https://crm.example.test/pricing",
        "CRM_STRIPE_PORTAL_RETURN_URL": "https://crm.example.test/app",
        "CRM_STRIPE_ENTERPRISE_SALES_URL": "https://crm.example.test/contact-sales",
    }
    values.update(overrides)
    return values


def test_stripe_environment_mode_and_placeholder_validation() -> None:
    with pytest.raises(ValidationError):
        Settings(
            CRM_ENVIRONMENT="test",
            CRM_DATABASE_URL="sqlite+aiosqlite:///:memory:",
            CRM_JWT_SECRET="test-access-secret-that-is-longer-than-32-characters",
            CRM_REFRESH_SECRET="test-refresh-secret-that-is-longer-than-32-characters",
            CRM_STRIPE_RESTRICTED_KEY="rk_live_forbidden_outside_production",
        )
    with pytest.raises(ValidationError):
        Settings(**_production_settings(CRM_STRIPE_RESTRICTED_KEY="rk_test_wrong_mode"))
    with pytest.raises(ValidationError):
        Settings(
            **_production_settings(
                CRM_STRIPE_RESTRICTED_KEY="rk_live_REPLACE_WITH_REAL_KEY"
            )
        )


def test_production_settings_allow_explicit_billing_disabled_mode() -> None:
    settings = Settings(
        CRM_ENVIRONMENT="production",
        CRM_DATABASE_URL="postgresql+asyncpg://crm@localhost/crm",
        CRM_REDIS_URL="rediss://localhost/0",
        CRM_JWT_SECRET="vY8qZ2mN7pR4tW9xC6bK3sF1hD5jL0aQ",
        CRM_REFRESH_SECRET="B4nM8zX2cV6lK0jH5gF9dS3aP7oI1uYq",
        CRM_ACTION_TOKEN_SECRET="Z9vQ4mR7tY2pL8dN5cK1sH6jF3aW0xBu",
        CRM_COOKIE_SECURE=True,
        CRM_ALLOWED_ORIGINS="https://crm.example.test",
        CRM_BILLING_ENABLED=False,
    )

    assert settings.billing_enabled is False
    assert settings.stripe_billing_configured is False
