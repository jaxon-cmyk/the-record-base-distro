from __future__ import annotations

import hashlib
import json
import math
from datetime import datetime, timedelta, timezone
from typing import Annotated, Any, Mapping

from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request, status
from sqlalchemy import and_, func, or_, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from ..alpha_services import require_idempotency_key
from ..config import get_settings
from ..database import (
    get_db,
    set_stripe_event_identity,
    set_stripe_organization,
)
from ..dependencies import (
    OrganizationContext,
    PlatformOwnerDep,
    require_organization_permission,
)
from ..models import (
    BillingInvoice,
    IdempotencyRecord,
    Membership,
    Organization,
    OrganizationSubscription,
    PlanVersion,
    RefreshSession,
    StripeWebhookEvent,
    UsageEntry,
    User,
    Workspace,
    utc_now,
)
from ..schemas import (
    BillingInvoicePage,
    BillingInvoiceRead,
    BillingPlanOption,
    BillingSubscriptionRead,
    BillingSummary,
    CheckoutSessionCreate,
    CheckoutSessionRead,
    EnterpriseSubscriptionProvision,
    OrganizationUsageSummary,
    PlatformBillingOverview,
    PlatformCustomerPage,
    PlatformCustomerRead,
    PlatformOrganizationPlanUpdate,
    PlatformSubscriptionPage,
    PlatformSubscriptionRead,
    PlatformTransactionPage,
    PlatformTransactionRead,
    PlatformUserPage,
    PlatformUserRead,
    PlatformUserStatusUpdate,
    PortalSessionRead,
    StripeWebhookResponse,
)
from ..services import decode_cursor, encode_cursor, record_audit
from ..stripe_billing import (
    StripeBillingGateway,
    StripeBillingUnavailable,
    StripeWebhookVerificationError,
    get_stripe_gateway,
    integration_identifier,
    provider_idempotency_key,
)


router = APIRouter(tags=["billing"])
settings = get_settings()

_BILLING_ROLES = {"organization_owner", "organization_admin", "billing_admin"}
_SELF_SERVE_PLANS = {"starter", "pro", "agency"}
_LIVE_SUBSCRIPTION_STATUSES = {"trialing", "active", "past_due", "unpaid", "paused"}
_KNOWN_SUBSCRIPTION_STATUSES = {
    "incomplete",
    "incomplete_expired",
    "trialing",
    "active",
    "past_due",
    "canceled",
    "unpaid",
    "paused",
}
_SUBSCRIPTION_EVENTS = {
    "customer.subscription.created",
    "customer.subscription.updated",
    "customer.subscription.deleted",
}
_INVOICE_EVENTS = {
    "invoice.created",
    "invoice.finalized",
    "invoice.paid",
    "invoice.payment_failed",
    "invoice.payment_action_required",
    "invoice.voided",
    "invoice.marked_uncollectible",
}


class WebhookMappingError(ValueError):
    def __init__(self, code: str):
        super().__init__(code)
        self.code = code


async def _billing_reader(
    context: Annotated[
        OrganizationContext, Depends(require_organization_permission("billing.read"))
    ],
) -> OrganizationContext:
    if context.membership.role not in _BILLING_ROLES:
        raise HTTPException(status_code=404, detail="Organization not found")
    return context


async def _billing_writer(
    context: Annotated[
        OrganizationContext, Depends(require_organization_permission("billing.write"))
    ],
) -> OrganizationContext:
    if context.membership.role not in _BILLING_ROLES:
        raise HTTPException(status_code=404, detail="Organization not found")
    return context


BillingReader = Annotated[OrganizationContext, Depends(_billing_reader)]
BillingWriter = Annotated[OrganizationContext, Depends(_billing_writer)]
StripeGateway = Annotated[StripeBillingGateway, Depends(get_stripe_gateway)]


def _as_utc(value: datetime) -> datetime:
    return (
        value.replace(tzinfo=timezone.utc)
        if value.tzinfo is None
        else value.astimezone(timezone.utc)
    )


def _stripe_datetime(value: object) -> datetime | None:
    if isinstance(value, bool):
        return None
    if isinstance(value, (int, float)):
        try:
            return datetime.fromtimestamp(value, tz=timezone.utc)
        except (OverflowError, OSError, ValueError):
            return None
    return None


def _mapping(value: object) -> Mapping[str, Any]:
    return value if isinstance(value, Mapping) else {}


def _stripe_id(value: object) -> str | None:
    if isinstance(value, str) and value:
        return value
    candidate = _mapping(value).get("id")
    return candidate if isinstance(candidate, str) and candidate else None


def _safe_int(value: object, default: int = 0) -> int:
    if isinstance(value, bool):
        return default
    try:
        return int(value)  # type: ignore[arg-type]
    except (TypeError, ValueError, OverflowError):
        return default


def _request_hash(payload: Mapping[str, Any]) -> str:
    encoded = json.dumps(payload, sort_keys=True, separators=(",", ":")).encode()
    return hashlib.sha256(encoded).hexdigest()


async def _idempotency_replay(
    db: AsyncSession,
    *,
    user_id: str,
    path: str,
    key: str,
    request_hash: str,
) -> dict[str, Any] | None:
    existing = await db.scalar(
        select(IdempotencyRecord).where(
            IdempotencyRecord.user_id == user_id,
            IdempotencyRecord.method == "POST",
            IdempotencyRecord.path == path,
            IdempotencyRecord.idempotency_key == key,
        )
    )
    if not existing:
        return None
    if existing.request_hash != request_hash:
        raise HTTPException(status_code=409, detail="Idempotency-Key payload conflict")
    body = existing.response_body
    if not isinstance(body, dict):
        raise HTTPException(status_code=409, detail="Idempotent response is unavailable")
    return body


def _store_idempotency(
    db: AsyncSession,
    *,
    user_id: str,
    path: str,
    key: str,
    request_hash: str,
    response_body: dict[str, Any],
) -> None:
    db.add(
        IdempotencyRecord(
            user_id=user_id,
            workspace_id=None,
            method="POST",
            path=path,
            idempotency_key=key,
            request_hash=request_hash,
            response_status=200,
            response_body=response_body,
            expires_at=utc_now() + timedelta(days=1),
        )
    )


async def _commit_idempotent_response(
    db: AsyncSession,
    *,
    user_id: str,
    path: str,
    key: str,
    request_hash: str,
    response_body: dict[str, Any],
) -> dict[str, Any]:
    _store_idempotency(
        db,
        user_id=user_id,
        path=path,
        key=key,
        request_hash=request_hash,
        response_body=response_body,
    )
    try:
        await db.commit()
        return response_body
    except IntegrityError:
        await db.rollback()
        replay = await _idempotency_replay(
            db,
            user_id=user_id,
            path=path,
            key=key,
            request_hash=request_hash,
        )
        if replay is None:
            raise
        return replay


async def _latest_plans(db: AsyncSession) -> dict[str, PlanVersion]:
    rows = list(
        await db.scalars(
            select(PlanVersion)
            .where(PlanVersion.active.is_(True))
            .order_by(PlanVersion.code.asc(), PlanVersion.version.desc())
        )
    )
    plans: dict[str, PlanVersion] = {}
    for row in rows:
        plans.setdefault(row.code, row)
    return plans


def _plan_option(plan: PlanVersion) -> BillingPlanOption:
    has_prices = all(
        settings.stripe_price_ids.get((plan.code, interval))
        for interval in ("monthly", "annual")
    )
    has_product = bool(settings.stripe_product_ids.get(plan.code))
    return BillingPlanOption(
        code=plan.code,
        display_name=plan.display_name,
        monthly_cents=plan.monthly_cents,
        annual_cents=plan.annual_cents,
        checkout_available=bool(
            plan.self_serve
            and plan.code in _SELF_SERVE_PLANS
            and has_prices
            and has_product
            and settings.stripe_billing_configured
        ),
        sales_assisted=not plan.self_serve,
    )


def _subscription_read(subscription: OrganizationSubscription) -> BillingSubscriptionRead:
    return BillingSubscriptionRead.model_validate(subscription)


@router.get(
    "/organizations/{organization_id}/billing/summary",
    response_model=BillingSummary,
)
async def billing_summary(
    context: BillingReader,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> BillingSummary:
    subscription = await db.scalar(
        select(OrganizationSubscription).where(
            OrganizationSubscription.organization_id == context.organization.id,
            OrganizationSubscription.deleted_at.is_(None),
        )
    )
    plans = await _latest_plans(db)
    return BillingSummary(
        organization_id=context.organization.id,
        plan_code=context.organization.plan_code,
        plan_version=context.organization.plan_version,
        organization_status=context.organization.status,
        trial_ends_at=context.organization.trial_ends_at,
        stripe_configured=settings.stripe_billing_configured,
        enterprise_sales_url=settings.stripe_enterprise_sales_url,
        subscription=_subscription_read(subscription) if subscription else None,
        plans=[_plan_option(plan) for plan in plans.values()],
    )


async def _organization_billing_email(
    db: AsyncSession, organization_id: str, fallback: str
) -> str:
    owner_email = await db.scalar(
        select(User.email)
        .join(Membership, Membership.user_id == User.id)
        .where(
            Membership.organization_id == organization_id,
            Membership.workspace_id.is_(None),
            Membership.role == "organization_owner",
            Membership.deleted_at.is_(None),
            User.deleted_at.is_(None),
            User.is_active.is_(True),
        )
        .order_by(Membership.created_at.asc())
    )
    return owner_email or fallback


@router.post(
    "/organizations/{organization_id}/billing/checkout",
    response_model=CheckoutSessionRead,
)
async def create_checkout_session(
    payload: CheckoutSessionCreate,
    request: Request,
    context: BillingWriter,
    gateway: StripeGateway,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> CheckoutSessionRead:
    key = require_idempotency_key(request)
    path = request.url.path
    request_hash = _request_hash(payload.model_dump(mode="json"))
    replay = await _idempotency_replay(
        db,
        user_id=context.user.id,
        path=path,
        key=key,
        request_hash=request_hash,
    )
    if replay is not None:
        return CheckoutSessionRead.model_validate(replay)

    plan = await db.scalar(
        select(PlanVersion)
        .where(
            PlanVersion.code == payload.plan_code,
            PlanVersion.active.is_(True),
            PlanVersion.self_serve.is_(True),
        )
        .order_by(PlanVersion.version.desc())
    )
    if not plan or plan.code not in _SELF_SERVE_PLANS:
        raise HTTPException(status_code=422, detail="Plan requires sales approval")
    price_id = settings.stripe_price_ids.get((plan.code, payload.billing_interval))
    product_id = settings.stripe_product_ids.get(plan.code)
    if not settings.stripe_billing_configured or not price_id or not product_id:
        raise HTTPException(status_code=503, detail="CRM subscription billing is unavailable")

    subscription = await db.scalar(
        select(OrganizationSubscription).where(
            OrganizationSubscription.organization_id == context.organization.id,
            OrganizationSubscription.deleted_at.is_(None),
        )
    )
    if (
        subscription
        and subscription.stripe_subscription_id
        and subscription.status in _LIVE_SUBSCRIPTION_STATUSES
    ):
        raise HTTPException(
            status_code=409,
            detail="Manage the existing subscription in the billing portal",
        )

    subscription_data: dict[str, Any] = {
        "metadata": {
            "organization_id": context.organization.id,
            "plan_code": plan.code,
            "plan_version": str(plan.version),
            "billing_interval": payload.billing_interval,
        }
    }
    if not subscription:
        trial_end = context.organization.trial_ends_at
        if trial_end:
            remaining_seconds = (_as_utc(trial_end) - utc_now()).total_seconds()
            if remaining_seconds > 0:
                subscription_data["trial_period_days"] = min(
                    plan.trial_days, max(1, math.ceil(remaining_seconds / 86_400))
                )
                subscription_data["trial_settings"] = {
                    "end_behavior": {"missing_payment_method": "cancel"}
                }

    checkout_params: dict[str, Any] = {
        "mode": "subscription",
        "line_items": [{"price": price_id, "quantity": 1}],
        "automatic_tax": {"enabled": False},
        "payment_method_collection": "always",
        "client_reference_id": context.organization.id,
        "metadata": {
            "organization_id": context.organization.id,
            "plan_code": plan.code,
            "plan_version": str(plan.version),
            "billing_interval": payload.billing_interval,
            "product_id": product_id,
        },
        "subscription_data": subscription_data,
        "success_url": settings.stripe_checkout_success_url,
        "cancel_url": settings.stripe_checkout_cancel_url,
        "integration_identifier": integration_identifier(context.organization.id, key),
    }
    if subscription and subscription.stripe_customer_id:
        checkout_params["customer"] = subscription.stripe_customer_id
    else:
        checkout_params["customer_email"] = await _organization_billing_email(
            db, context.organization.id, context.user.email
        )

    try:
        stripe_session = await gateway.create_checkout_session(
            checkout_params,
            idempotency_key=provider_idempotency_key(
                "checkout", context.organization.id, context.user.id, key
            ),
        )
    except StripeBillingUnavailable as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    session_id = _stripe_id(stripe_session.get("id"))
    session_url = stripe_session.get("url")
    if not session_id or not isinstance(session_url, str) or not session_url.startswith("https://"):
        raise HTTPException(status_code=502, detail="Stripe Checkout returned an invalid session")
    response = CheckoutSessionRead(
        session_id=session_id,
        url=session_url,
        expires_at=_stripe_datetime(stripe_session.get("expires_at")),
    )
    response_body = response.model_dump(mode="json")
    record_audit(
        db,
        organization_id=context.organization.id,
        workspace_id=None,
        actor_user_id=context.user.id,
        action="billing.checkout_session_created",
        target_type="organization",
        target_id=context.organization.id,
        after={"plan_code": plan.code, "billing_interval": payload.billing_interval},
        request_id=getattr(request.state, "request_id", None),
    )
    stored = await _commit_idempotent_response(
        db,
        user_id=context.user.id,
        path=path,
        key=key,
        request_hash=request_hash,
        response_body=response_body,
    )
    return CheckoutSessionRead.model_validate(stored)


@router.post(
    "/organizations/{organization_id}/billing/portal",
    response_model=PortalSessionRead,
)
async def create_portal_session(
    request: Request,
    context: BillingWriter,
    gateway: StripeGateway,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> PortalSessionRead:
    key = require_idempotency_key(request)
    path = request.url.path
    request_hash = _request_hash({"organization_id": context.organization.id})
    replay = await _idempotency_replay(
        db,
        user_id=context.user.id,
        path=path,
        key=key,
        request_hash=request_hash,
    )
    if replay is not None:
        return PortalSessionRead.model_validate(replay)
    subscription = await db.scalar(
        select(OrganizationSubscription).where(
            OrganizationSubscription.organization_id == context.organization.id,
            OrganizationSubscription.deleted_at.is_(None),
        )
    )
    if not subscription or not subscription.stripe_customer_id:
        raise HTTPException(status_code=409, detail="No Stripe billing profile exists")
    try:
        stripe_session = await gateway.create_portal_session(
            {
                "customer": subscription.stripe_customer_id,
                "return_url": settings.stripe_portal_return_url,
            },
            idempotency_key=provider_idempotency_key(
                "portal", context.organization.id, context.user.id, key
            ),
        )
    except StripeBillingUnavailable as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    session_id = _stripe_id(stripe_session.get("id"))
    session_url = stripe_session.get("url")
    if not session_id or not isinstance(session_url, str) or not session_url.startswith("https://"):
        raise HTTPException(status_code=502, detail="Stripe Billing Portal returned an invalid session")
    response = PortalSessionRead(session_id=session_id, url=session_url)
    response_body = response.model_dump(mode="json")
    record_audit(
        db,
        organization_id=context.organization.id,
        workspace_id=None,
        actor_user_id=context.user.id,
        action="billing.portal_session_created",
        target_type="organization",
        target_id=context.organization.id,
        request_id=getattr(request.state, "request_id", None),
    )
    stored = await _commit_idempotent_response(
        db,
        user_id=context.user.id,
        path=path,
        key=key,
        request_hash=request_hash,
        response_body=response_body,
    )
    return PortalSessionRead.model_validate(stored)


@router.get(
    "/organizations/{organization_id}/billing/invoices",
    response_model=BillingInvoicePage,
)
async def list_billing_invoices(
    context: BillingReader,
    db: Annotated[AsyncSession, Depends(get_db)],
    cursor: str | None = None,
    limit: int = Query(default=50, ge=1, le=100),
) -> BillingInvoicePage:
    query = select(BillingInvoice).where(
        BillingInvoice.organization_id == context.organization.id
    )
    if cursor:
        try:
            created_at, entity_id = decode_cursor(cursor)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail="Invalid cursor") from exc
        query = query.where(
            or_(
                BillingInvoice.created_at < created_at,
                and_(BillingInvoice.created_at == created_at, BillingInvoice.id < entity_id),
            )
        )
    rows = list(
        await db.scalars(
            query.order_by(BillingInvoice.created_at.desc(), BillingInvoice.id.desc()).limit(
                limit + 1
            )
        )
    )
    page = rows[:limit]
    return BillingInvoicePage(
        items=[BillingInvoiceRead.model_validate(item) for item in page],
        next_cursor=(
            encode_cursor(page[-1].created_at, page[-1].id)
            if len(rows) > limit and page
            else None
        ),
    )


@router.get(
    "/organizations/{organization_id}/billing/usage",
    response_model=OrganizationUsageSummary,
)
async def organization_billing_usage(
    context: BillingReader,
    db: Annotated[AsyncSession, Depends(get_db)],
    period_start: datetime | None = None,
    period_end: datetime | None = None,
) -> OrganizationUsageSummary:
    now = utc_now()
    start = _as_utc(period_start) if period_start else now.replace(
        day=1, hour=0, minute=0, second=0, microsecond=0
    )
    end = _as_utc(period_end) if period_end else now
    if end <= start or end - start > timedelta(days=366):
        raise HTTPException(status_code=422, detail="Invalid usage period")
    totals = (
        await db.execute(
            select(
                func.coalesce(func.sum(UsageEntry.customer_cost_cents), 0),
                func.coalesce(func.sum(UsageEntry.provider_cost_cents), 0),
                func.coalesce(func.sum(UsageEntry.platform_fee_cents), 0),
            )
            .join(Workspace, Workspace.id == UsageEntry.workspace_id)
            .where(
                Workspace.organization_id == context.organization.id,
                Workspace.deleted_at.is_(None),
                UsageEntry.occurred_at >= start,
                UsageEntry.occurred_at < end,
            )
        )
    ).one()
    workspace_count = await db.scalar(
        select(func.count(Workspace.id)).where(
            Workspace.organization_id == context.organization.id,
            Workspace.deleted_at.is_(None),
        )
    )
    return OrganizationUsageSummary(
        organization_id=context.organization.id,
        period_start=start,
        period_end=end,
        customer_cost_cents=int(totals[0]),
        provider_cost_cents=int(totals[1]),
        platform_fee_cents=int(totals[2]),
        workspace_count=int(workspace_count or 0),
    )


def _metadata(value: Mapping[str, Any]) -> Mapping[str, Any]:
    return _mapping(value.get("metadata"))


def _subscription_details(invoice: Mapping[str, Any]) -> Mapping[str, Any]:
    parent = _mapping(invoice.get("parent"))
    details = _mapping(parent.get("subscription_details"))
    if details:
        return details
    return _mapping(invoice.get("subscription_details"))


def _event_organization_id(event_type: str, obj: Mapping[str, Any]) -> str | None:
    candidates: list[object] = [_metadata(obj).get("organization_id")]
    if event_type in _INVOICE_EVENTS:
        candidates.append(_metadata(_subscription_details(obj)).get("organization_id"))
    for candidate in candidates:
        if isinstance(candidate, str) and len(candidate) == 36:
            return candidate
    return None


def _subscription_id(event_type: str, obj: Mapping[str, Any]) -> str | None:
    if event_type == "checkout.session.completed":
        return _stripe_id(obj.get("subscription"))
    if event_type in _SUBSCRIPTION_EVENTS:
        return _stripe_id(obj.get("id"))
    if event_type in _INVOICE_EVENTS:
        details = _subscription_details(obj)
        return _stripe_id(details.get("subscription")) or _stripe_id(obj.get("subscription"))
    return None


def _customer_id(obj: Mapping[str, Any]) -> str | None:
    return _stripe_id(obj.get("customer")) or _stripe_id(obj.get("customer_account"))


def _subscription_items(obj: Mapping[str, Any]) -> list[Mapping[str, Any]]:
    data = _mapping(obj.get("items")).get("data")
    if not isinstance(data, list):
        return []
    return [item for item in data if isinstance(item, Mapping)]


def _price_details(
    obj: Mapping[str, Any],
) -> tuple[str | None, str | None, str | None, int, str]:
    items = _subscription_items(obj)
    if not items:
        return None, None, None, 0, "USD"
    total = 0
    currency: str | None = None
    intervals: set[str] = set()
    first_price_id: str | None = None
    first_product_id: str | None = None
    for item in items:
        price = _mapping(item.get("price"))
        price_id = _stripe_id(price.get("id"))
        product_id = _stripe_id(price.get("product"))
        item_currency = str(price.get("currency") or "usd").upper()
        if currency is None:
            currency = item_currency
        elif currency != item_currency:
            raise WebhookMappingError("mixed_subscription_currencies")
        recurring = _mapping(price.get("recurring"))
        interval = recurring.get("interval")
        interval_count = _safe_int(recurring.get("interval_count"), 1)
        if interval == "month" and interval_count == 1:
            intervals.add("monthly")
        elif interval == "year" and interval_count == 1:
            intervals.add("annual")
        else:
            intervals.add("custom")
        quantity = max(1, _safe_int(item.get("quantity"), 1))
        total += _safe_int(price.get("unit_amount")) * quantity
        first_price_id = first_price_id or price_id
        first_product_id = first_product_id or product_id
    billing_interval = next(iter(intervals)) if len(intervals) == 1 else "custom"
    return first_price_id, first_product_id, billing_interval, total, currency or "USD"


def _subscription_periods(
    obj: Mapping[str, Any],
) -> tuple[datetime | None, datetime | None]:
    start = _stripe_datetime(obj.get("current_period_start"))
    end = _stripe_datetime(obj.get("current_period_end"))
    items = _subscription_items(obj)
    if not start:
        starts = [
            value
            for item in items
            if (value := _stripe_datetime(item.get("current_period_start"))) is not None
        ]
        start = min(starts) if starts else None
    if not end:
        ends = [
            value
            for item in items
            if (value := _stripe_datetime(item.get("current_period_end"))) is not None
        ]
        end = max(ends) if ends else None
    return start, end


async def _plan_for_event(
    db: AsyncSession,
    *,
    event_type: str,
    obj: Mapping[str, Any],
    forced_plan_code: str | None = None,
) -> tuple[PlanVersion, str, int, str]:
    metadata = _metadata(obj)
    price_id, product_id, detected_interval, detected_amount, currency = _price_details(obj)
    if forced_plan_code == "enterprise":
        expected_product = settings.stripe_product_enterprise
        product_ids = {
            _stripe_id(_mapping(item.get("price")).get("product"))
            for item in _subscription_items(obj)
        }
        if not expected_product or product_ids != {expected_product}:
            raise WebhookMappingError("enterprise_product_mismatch")
        if currency != "USD":
            raise WebhookMappingError("enterprise_currency_mismatch")
        plan_code = "enterprise"
        interval = detected_interval or "custom"
    elif event_type == "checkout.session.completed":
        plan_code = str(metadata.get("plan_code") or "")
        interval = str(metadata.get("billing_interval") or "")
        if plan_code not in _SELF_SERVE_PLANS or interval not in {"monthly", "annual"}:
            raise WebhookMappingError("checkout_metadata_invalid")
        expected_product = settings.stripe_product_ids.get(plan_code)
        if metadata.get("product_id") != expected_product:
            raise WebhookMappingError("checkout_product_mismatch")
        detected_amount = 0
    else:
        reverse_prices = {
            value: key for key, value in settings.stripe_price_ids.items() if value
        }
        mapping = reverse_prices.get(price_id)
        if not mapping:
            raise WebhookMappingError("unrecognized_subscription_price")
        plan_code, interval = mapping
        if metadata.get("plan_code") not in {None, "", plan_code}:
            raise WebhookMappingError("subscription_plan_metadata_mismatch")
        if product_id != settings.stripe_product_ids.get(plan_code):
            raise WebhookMappingError("subscription_product_mismatch")
        if detected_interval != interval or currency != "USD":
            raise WebhookMappingError("subscription_price_terms_mismatch")

    requested_version = _safe_int(metadata.get("plan_version"), 0)
    plan_query = select(PlanVersion).where(PlanVersion.code == plan_code)
    if requested_version:
        plan_query = plan_query.where(PlanVersion.version == requested_version)
    else:
        plan_query = plan_query.where(PlanVersion.active.is_(True)).order_by(
            PlanVersion.version.desc()
        )
    plan = await db.scalar(plan_query)
    if not plan or (forced_plan_code is None and not plan.self_serve):
        raise WebhookMappingError("plan_version_unavailable")
    if event_type == "checkout.session.completed":
        detected_amount = (
            plan.monthly_cents if interval == "monthly" else plan.annual_cents
        )
    return plan, interval, detected_amount, currency


async def _apply_subscription(
    db: AsyncSession,
    *,
    organization: Organization,
    event: Mapping[str, Any],
    event_type: str,
    obj: Mapping[str, Any],
    forced_plan_code: str | None = None,
) -> tuple[OrganizationSubscription, bool]:
    stripe_subscription_id = _subscription_id(event_type, obj)
    stripe_customer_id = _customer_id(obj)
    if not stripe_subscription_id or not stripe_subscription_id.startswith("sub_"):
        raise WebhookMappingError("subscription_id_missing")
    if not stripe_customer_id or not stripe_customer_id.startswith(("cus_", "acct_")):
        raise WebhookMappingError("customer_id_missing")

    plan, billing_interval, amount_cents, currency = await _plan_for_event(
        db,
        event_type=event_type,
        obj=obj,
        forced_plan_code=forced_plan_code,
    )
    event_at = _stripe_datetime(event.get("created")) or utc_now()
    event_id = str(event.get("id") or "")[:100]
    subscription = await db.scalar(
        select(OrganizationSubscription)
        .where(OrganizationSubscription.organization_id == organization.id)
        .with_for_update()
    )
    if subscription and subscription.latest_stripe_event_at:
        if event_at < _as_utc(subscription.latest_stripe_event_at):
            return subscription, False
    if (
        event_type == "checkout.session.completed"
        and subscription
        and subscription.stripe_subscription_id == stripe_subscription_id
    ):
        # Subscription events are authoritative for lifecycle state. Checkout
        # completion may arrive later (or in the same Stripe second), so it can
        # only establish a subscription that we have not seen yet.
        return subscription, False
    if subscription and subscription.stripe_subscription_id not in {
        None,
        stripe_subscription_id,
    }:
        if subscription.status in _LIVE_SUBSCRIPTION_STATUSES:
            raise WebhookMappingError("organization_has_another_live_subscription")
    if subscription and subscription.stripe_customer_id not in {None, stripe_customer_id}:
        raise WebhookMappingError("stripe_customer_mismatch")

    if event_type == "checkout.session.completed":
        subscription_status = "trialing"
        period_start = None
        period_end = None
        trial_start = None
        trial_end = organization.trial_ends_at
        canceled_at = None
        ended_at = None
        cancel_at_period_end = False
    else:
        subscription_status = str(obj.get("status") or "")
        if subscription_status not in _KNOWN_SUBSCRIPTION_STATUSES:
            raise WebhookMappingError("subscription_status_invalid")
        if event_type == "customer.subscription.deleted":
            subscription_status = "canceled"
        period_start, period_end = _subscription_periods(obj)
        trial_start = _stripe_datetime(obj.get("trial_start"))
        trial_end = _stripe_datetime(obj.get("trial_end"))
        canceled_at = _stripe_datetime(obj.get("canceled_at"))
        ended_at = _stripe_datetime(obj.get("ended_at"))
        cancel_at_period_end = bool(obj.get("cancel_at_period_end", False))

    if subscription is None:
        subscription = OrganizationSubscription(
            organization_id=organization.id,
            stripe_customer_id=stripe_customer_id,
            stripe_subscription_id=stripe_subscription_id,
            plan_code=plan.code,
            plan_version=plan.version,
            billing_interval=billing_interval,
            status=subscription_status,
        )
        db.add(subscription)
    else:
        subscription.version += 1
        subscription.stripe_customer_id = stripe_customer_id
        subscription.stripe_subscription_id = stripe_subscription_id
        subscription.plan_code = plan.code
        subscription.plan_version = plan.version
        subscription.billing_interval = billing_interval
        subscription.status = subscription_status
    subscription.cancel_at_period_end = cancel_at_period_end
    subscription.current_period_start = period_start
    subscription.current_period_end = period_end
    subscription.trial_start = trial_start
    subscription.trial_end = trial_end
    subscription.canceled_at = canceled_at
    subscription.ended_at = ended_at
    subscription.currency = currency
    subscription.unit_amount_cents = max(0, amount_cents)
    subscription.latest_stripe_event_at = event_at
    subscription.latest_stripe_event_id = event_id
    await db.flush()

    organization.plan_code = plan.code
    organization.plan_version = plan.version
    organization.status = subscription_status
    organization.trial_ends_at = trial_end
    organization.version += 1
    await db.execute(
        BillingInvoice.__table__.update()
        .where(
            BillingInvoice.organization_id == organization.id,
            BillingInvoice.stripe_subscription_id == stripe_subscription_id,
            BillingInvoice.subscription_id.is_(None),
        )
        .values(subscription_id=subscription.id)
    )
    return subscription, True


def _https_url(value: object) -> str | None:
    return value if isinstance(value, str) and value.startswith("https://") else None


async def _apply_invoice(
    db: AsyncSession,
    *,
    organization: Organization,
    event: Mapping[str, Any],
    event_type: str,
    obj: Mapping[str, Any],
) -> tuple[BillingInvoice, bool]:
    stripe_invoice_id = _stripe_id(obj.get("id"))
    if not stripe_invoice_id or not stripe_invoice_id.startswith("in_"):
        raise WebhookMappingError("invoice_id_missing")
    stripe_subscription_id = _subscription_id(event_type, obj)
    subscription = None
    if stripe_subscription_id:
        subscription = await db.scalar(
            select(OrganizationSubscription).where(
                OrganizationSubscription.organization_id == organization.id,
                OrganizationSubscription.stripe_subscription_id == stripe_subscription_id,
                OrganizationSubscription.deleted_at.is_(None),
            )
        )
    event_at = _stripe_datetime(event.get("created")) or utc_now()
    event_id = str(event.get("id") or "")[:100]
    invoice = await db.scalar(
        select(BillingInvoice)
        .where(BillingInvoice.stripe_invoice_id == stripe_invoice_id)
        .with_for_update()
    )
    if invoice and invoice.organization_id != organization.id:
        raise WebhookMappingError("invoice_organization_mismatch")
    if invoice and invoice.latest_stripe_event_at:
        if event_at < _as_utc(invoice.latest_stripe_event_at):
            return invoice, False
    invoice_status = str(obj.get("status") or "draft")[:32]
    status_transitions = _mapping(obj.get("status_transitions"))
    if invoice is None:
        invoice = BillingInvoice(
            organization_id=organization.id,
            subscription_id=subscription.id if subscription else None,
            stripe_invoice_id=stripe_invoice_id,
            stripe_subscription_id=stripe_subscription_id,
            status=invoice_status,
        )
        db.add(invoice)
    else:
        invoice.subscription_id = subscription.id if subscription else invoice.subscription_id
        invoice.stripe_subscription_id = stripe_subscription_id
        invoice.status = invoice_status
    invoice.currency = str(obj.get("currency") or "usd").upper()[:3]
    invoice.subtotal_cents = _safe_int(obj.get("subtotal"))
    invoice.total_cents = _safe_int(obj.get("total"))
    invoice.amount_due_cents = _safe_int(obj.get("amount_due"))
    invoice.amount_paid_cents = _safe_int(obj.get("amount_paid"))
    invoice.amount_remaining_cents = _safe_int(obj.get("amount_remaining"))
    invoice.hosted_invoice_url = _https_url(obj.get("hosted_invoice_url"))
    invoice.invoice_pdf_url = _https_url(obj.get("invoice_pdf"))
    invoice.period_start = _stripe_datetime(obj.get("period_start"))
    invoice.period_end = _stripe_datetime(obj.get("period_end"))
    invoice.due_at = _stripe_datetime(obj.get("due_date"))
    invoice.paid_at = _stripe_datetime(status_transitions.get("paid_at"))
    invoice.stripe_created_at = _stripe_datetime(obj.get("created"))
    invoice.latest_stripe_event_at = event_at
    invoice.latest_stripe_event_id = event_id
    if (
        subscription
        and event_type in {"invoice.payment_failed", "invoice.payment_action_required"}
    ):
        if organization.status not in {"canceled", "incomplete_expired"}:
            organization.status = "past_due"
            organization.version += 1
        if subscription.status not in {"canceled", "incomplete_expired"}:
            subscription.status = "past_due"
            subscription.version += 1
    return invoice, True


async def _process_stripe_event(
    db: AsyncSession,
    *,
    event: Mapping[str, Any],
    event_type: str,
    obj: Mapping[str, Any],
) -> tuple[str, str | None, str | None]:
    if event_type not in _SUBSCRIPTION_EVENTS | _INVOICE_EVENTS | {
        "checkout.session.completed"
    }:
        return "ignored", None, "event_type_unhandled"
    organization_id = _event_organization_id(event_type, obj)
    if not organization_id:
        return "ignored", None, "organization_metadata_missing"
    await set_stripe_organization(db, organization_id)
    organization = await db.scalar(
        select(Organization).where(
            Organization.id == organization_id,
            Organization.deleted_at.is_(None),
        )
    )
    if not organization:
        return "ignored", organization_id, "organization_not_found"
    if event_type == "checkout.session.completed" or event_type in _SUBSCRIPTION_EVENTS:
        subscription, changed = await _apply_subscription(
            db,
            organization=organization,
            event=event,
            event_type=event_type,
            obj=obj,
        )
        target_type = "organization_subscription"
        target_id = subscription.id
    else:
        invoice, changed = await _apply_invoice(
            db,
            organization=organization,
            event=event,
            event_type=event_type,
            obj=obj,
        )
        target_type = "billing_invoice"
        target_id = invoice.id
    if not changed:
        return "ignored", organization_id, "stale_event"
    record_audit(
        db,
        organization_id=organization_id,
        workspace_id=None,
        actor_user_id=None,
        action=f"billing.stripe.{event_type}",
        target_type=target_type,
        target_id=target_id,
        after={"stripe_event_id": str(event.get("id") or "")[:100]},
    )
    return "processed", organization_id, None


@router.post(
    "/billing/webhooks/stripe",
    response_model=StripeWebhookResponse,
    include_in_schema=True,
)
async def stripe_webhook(
    request: Request,
    gateway: StripeGateway,
    db: Annotated[AsyncSession, Depends(get_db)],
    stripe_signature: Annotated[str | None, Header(alias="Stripe-Signature")] = None,
) -> StripeWebhookResponse:
    if not stripe_signature:
        raise HTTPException(status_code=400, detail="Stripe-Signature header is required")
    payload = await request.body()
    if len(payload) > 1_048_576:
        raise HTTPException(status_code=413, detail="Stripe webhook payload is too large")
    try:
        event = gateway.construct_event(payload, stripe_signature)
    except StripeWebhookVerificationError as exc:
        raise HTTPException(status_code=400, detail="Invalid Stripe webhook") from exc
    event_id = event.get("id")
    event_type = event.get("type")
    api_version = event.get("api_version")
    event_created_at = _stripe_datetime(event.get("created"))
    if (
        not isinstance(event_id, str)
        or not event_id.startswith("evt_")
        or not isinstance(event_type, str)
        or not event_created_at
    ):
        raise HTTPException(status_code=400, detail="Invalid Stripe event envelope")
    if api_version != settings.stripe_api_version:
        raise HTTPException(status_code=400, detail="Unsupported Stripe webhook API version")
    restricted_key = settings.stripe_restricted_key
    expected_livemode = bool(
        restricted_key
        and restricted_key.get_secret_value().startswith("rk_live_")
    )
    if bool(event.get("livemode")) != expected_livemode:
        raise HTTPException(status_code=400, detail="Stripe webhook mode mismatch")
    obj = _mapping(_mapping(event.get("data")).get("object"))
    if not obj:
        raise HTTPException(status_code=400, detail="Invalid Stripe event object")

    await set_stripe_event_identity(db, event_id)
    existing = await db.scalar(
        select(StripeWebhookEvent).where(StripeWebhookEvent.stripe_event_id == event_id)
    )
    if existing:
        return StripeWebhookResponse(duplicate=True)
    event_record = StripeWebhookEvent(
        organization_id=None,
        stripe_event_id=event_id,
        event_type=event_type[:100],
        object_id=_stripe_id(obj.get("id")),
        api_version=str(api_version)[:40],
        livemode=bool(event.get("livemode")),
        payload_sha256=hashlib.sha256(payload).hexdigest(),
        status="processing",
        stripe_created_at=event_created_at,
    )
    db.add(event_record)
    try:
        await db.flush()
    except IntegrityError:
        await db.rollback()
        await set_stripe_event_identity(db, event_id)
        return StripeWebhookResponse(duplicate=True)

    try:
        event_status, organization_id, error_code = await _process_stripe_event(
            db,
            event=event,
            event_type=event_type,
            obj=obj,
        )
    except WebhookMappingError as exc:
        event_status, organization_id, error_code = "ignored", None, exc.code
    except Exception as exc:
        await db.rollback()
        raise HTTPException(status_code=503, detail="Stripe event processing failed") from exc
    event_record.organization_id = organization_id
    event_record.status = event_status
    event_record.error_code = error_code
    event_record.processed_at = utc_now()
    try:
        await db.commit()
    except IntegrityError as exc:
        await db.rollback()
        await set_stripe_event_identity(db, event_id)
        duplicate = await db.scalar(
            select(StripeWebhookEvent.id).where(
                StripeWebhookEvent.stripe_event_id == event_id
            )
        )
        if duplicate:
            return StripeWebhookResponse(duplicate=True)
        raise HTTPException(status_code=503, detail="Stripe event processing failed") from exc
    return StripeWebhookResponse()


def _platform_subscription_read(
    subscription: OrganizationSubscription, organization: Organization
) -> PlatformSubscriptionRead:
    values = BillingSubscriptionRead.model_validate(subscription).model_dump()
    return PlatformSubscriptionRead(
        **values,
        organization_id=organization.id,
        organization_name=organization.name,
        stripe_customer_id=subscription.stripe_customer_id,
        stripe_subscription_id=subscription.stripe_subscription_id,
    )


def _platform_transaction_read(
    invoice: BillingInvoice, organization: Organization
) -> PlatformTransactionRead:
    values = BillingInvoiceRead.model_validate(invoice).model_dump()
    return PlatformTransactionRead(
        **values,
        organization_id=organization.id,
        organization_name=organization.name,
        stripe_invoice_id=invoice.stripe_invoice_id,
    )


@router.get("/admin/customers", response_model=PlatformCustomerPage)
async def platform_customers(
    _owner: PlatformOwnerDep,
    db: Annotated[AsyncSession, Depends(get_db)],
    search: str | None = Query(default=None, min_length=1, max_length=160),
    cursor: str | None = None,
    limit: int = Query(default=50, ge=1, le=100),
) -> PlatformCustomerPage:
    """Return a tenant-safe customer directory for the platform owner console."""

    owner_email = (
        select(User.email)
        .join(Membership, Membership.user_id == User.id)
        .where(
            Membership.organization_id == Organization.id,
            Membership.workspace_id.is_(None),
            Membership.role == "organization_owner",
            Membership.deleted_at.is_(None),
            User.deleted_at.is_(None),
        )
        .order_by(Membership.created_at.asc())
        .limit(1)
        .correlate(Organization)
        .scalar_subquery()
    )
    members_count = (
        select(func.count(func.distinct(Membership.user_id)))
        .where(
            Membership.organization_id == Organization.id,
            Membership.deleted_at.is_(None),
        )
        .correlate(Organization)
        .scalar_subquery()
    )
    workspaces_count = (
        select(func.count(Workspace.id))
        .where(
            Workspace.organization_id == Organization.id,
            Workspace.deleted_at.is_(None),
        )
        .correlate(Organization)
        .scalar_subquery()
    )
    query = (
        select(
            Organization,
            OrganizationSubscription,
            owner_email.label("owner_email"),
            members_count.label("members_count"),
            workspaces_count.label("workspaces_count"),
        )
        .outerjoin(
            OrganizationSubscription,
            and_(
                OrganizationSubscription.organization_id == Organization.id,
                OrganizationSubscription.deleted_at.is_(None),
            ),
        )
        .where(
            Organization.deleted_at.is_(None),
            Organization.is_internal.is_(False),
        )
    )
    if search:
        pattern = f"%{search.strip().lower()}%"
        query = query.where(
            or_(
                func.lower(Organization.name).like(pattern),
                func.lower(Organization.slug).like(pattern),
                func.lower(func.coalesce(owner_email, "")).like(pattern),
            )
        )
    if cursor:
        try:
            created_at, entity_id = decode_cursor(cursor)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail="Invalid cursor") from exc
        query = query.where(
            or_(
                Organization.created_at < created_at,
                and_(
                    Organization.created_at == created_at,
                    Organization.id < entity_id,
                ),
            )
        )
    rows = (
        await db.execute(
            query.order_by(Organization.created_at.desc(), Organization.id.desc()).limit(
                limit + 1
            )
        )
    ).all()
    page = rows[:limit]
    return PlatformCustomerPage(
        items=[
            PlatformCustomerRead(
                organization_id=organization.id,
                organization_name=organization.name,
                organization_slug=organization.slug,
                organization_status=organization.status,
                plan_code=organization.plan_code,
                owner_email=email,
                members_count=int(member_count or 0),
                workspaces_count=int(workspace_count or 0),
                active_contacts=organization.active_contact_count,
                subscription_status=subscription.status if subscription else None,
                stripe_customer_id=(subscription.stripe_customer_id if subscription else None),
                created_at=organization.created_at,
            )
            for organization, subscription, email, member_count, workspace_count in page
        ],
        next_cursor=(
            encode_cursor(page[-1][0].created_at, page[-1][0].id)
            if len(rows) > limit and page
            else None
        ),
    )


@router.get("/admin/users", response_model=PlatformUserPage)
async def platform_users(
    _owner: PlatformOwnerDep,
    db: Annotated[AsyncSession, Depends(get_db)],
    search: str | None = Query(default=None, min_length=1, max_length=160),
    cursor: str | None = None,
    limit: int = Query(default=50, ge=1, le=100),
) -> PlatformUserPage:
    query = select(User).where(User.deleted_at.is_(None))
    if search:
        pattern = f"%{search.strip().lower()}%"
        query = query.where(
            or_(func.lower(User.email).like(pattern), func.lower(User.full_name).like(pattern))
        )
    if cursor:
        try:
            created_at, entity_id = decode_cursor(cursor)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail="Invalid cursor") from exc
        query = query.where(
            or_(
                User.created_at < created_at,
                and_(User.created_at == created_at, User.id < entity_id),
            )
        )
    rows = list(
        await db.scalars(
            query.order_by(User.created_at.desc(), User.id.desc()).limit(limit + 1)
        )
    )
    page = rows[:limit]
    access_by_user: dict[str, list[tuple[str, str]]] = {user.id: [] for user in page}
    if page:
        access_rows = (
            await db.execute(
                select(Membership.user_id, Organization.name, Membership.role)
                .join(Organization, Organization.id == Membership.organization_id)
                .where(
                    Membership.user_id.in_([user.id for user in page]),
                    Membership.deleted_at.is_(None),
                    Organization.deleted_at.is_(None),
                )
                .order_by(Organization.name.asc(), Membership.role.asc())
            )
        ).all()
        for user_id, organization_name, role in access_rows:
            access_by_user[user_id].append((organization_name, role))
    return PlatformUserPage(
        items=[
            PlatformUserRead(
                user_id=user.id,
                email=user.email,
                full_name=user.full_name,
                is_active=user.is_active,
                is_platform_owner=user.is_platform_owner,
                organization_names=list(dict.fromkeys(item[0] for item in access_by_user[user.id])),
                roles=list(dict.fromkeys(item[1] for item in access_by_user[user.id])),
                created_at=user.created_at,
            )
            for user in page
        ],
        next_cursor=(
            encode_cursor(page[-1].created_at, page[-1].id)
            if len(rows) > limit and page
            else None
        ),
    )


@router.patch("/admin/users/{user_id}/status", response_model=PlatformUserRead)
async def platform_user_status(
    user_id: str,
    payload: PlatformUserStatusUpdate,
    request: Request,
    owner: PlatformOwnerDep,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> PlatformUserRead:
    if user_id == owner.user.id:
        raise HTTPException(status_code=409, detail="Platform owners cannot suspend themselves")
    user = await db.scalar(
        select(User).where(User.id == user_id, User.deleted_at.is_(None)).with_for_update()
    )
    if not user:
        raise HTTPException(status_code=404, detail="CRM user not found")
    if user.is_platform_owner:
        raise HTTPException(status_code=409, detail="Revoke platform ownership before changing access")
    memberships = (
        await db.execute(
            select(Membership, Organization)
            .join(Organization, Organization.id == Membership.organization_id)
            .where(
                Membership.user_id == user.id,
                Membership.deleted_at.is_(None),
                Organization.deleted_at.is_(None),
            )
        )
    ).all()
    if not memberships:
        raise HTTPException(status_code=409, detail="CRM user has no auditable organization")
    before = user.is_active
    user.is_active = payload.is_active
    user.version += 1
    now = utc_now()
    if not payload.is_active:
        await db.execute(
            update(RefreshSession)
            .where(RefreshSession.user_id == user.id, RefreshSession.revoked_at.is_(None))
            .values(revoked_at=now)
        )
    seen_organizations: set[str] = set()
    for membership, organization in memberships:
        if organization.id in seen_organizations:
            continue
        seen_organizations.add(organization.id)
        record_audit(
            db,
            organization_id=organization.id,
            workspace_id=None,
            actor_user_id=owner.user.id,
            action="platform.user_access_updated",
            target_type="user",
            target_id=user.id,
            before={"is_active": before},
            after={"is_active": payload.is_active, "reason": payload.reason},
            request_id=getattr(request.state, "request_id", None),
        )
    await db.commit()
    return PlatformUserRead(
        user_id=user.id,
        email=user.email,
        full_name=user.full_name,
        is_active=user.is_active,
        is_platform_owner=user.is_platform_owner,
        organization_names=list(dict.fromkeys(row[1].name for row in memberships)),
        roles=list(dict.fromkeys(row[0].role for row in memberships)),
        created_at=user.created_at,
    )


@router.patch(
    "/admin/organizations/{organization_id}/plan",
    response_model=PlatformCustomerRead,
)
async def platform_organization_plan(
    organization_id: str,
    payload: PlatformOrganizationPlanUpdate,
    request: Request,
    owner: PlatformOwnerDep,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> PlatformCustomerRead:
    organization = await db.scalar(
        select(Organization)
        .where(
            Organization.id == organization_id,
            Organization.deleted_at.is_(None),
            Organization.is_internal.is_(False),
        )
        .with_for_update()
    )
    if not organization:
        raise HTTPException(status_code=404, detail="Organization not found")
    subscription = await db.scalar(
        select(OrganizationSubscription).where(
            OrganizationSubscription.organization_id == organization.id,
            OrganizationSubscription.deleted_at.is_(None),
        )
    )
    if subscription and subscription.status in _LIVE_SUBSCRIPTION_STATUSES:
        raise HTTPException(
            status_code=409,
            detail="This plan is Stripe-managed. Change its subscription in Stripe; the signed webhook will update CRM entitlements.",
        )
    plan = await db.scalar(
        select(PlanVersion)
        .where(PlanVersion.code == payload.plan_code, PlanVersion.active.is_(True))
        .order_by(PlanVersion.version.desc())
    )
    if not plan:
        raise HTTPException(status_code=422, detail="Plan is not available")
    before = {"plan_code": organization.plan_code, "plan_version": organization.plan_version}
    organization.plan_code = plan.code
    organization.plan_version = plan.version
    organization.version += 1
    record_audit(
        db,
        organization_id=organization.id,
        workspace_id=None,
        actor_user_id=owner.user.id,
        action="platform.unbilled_plan_updated",
        target_type="organization",
        target_id=organization.id,
        before=before,
        after={"plan_code": plan.code, "plan_version": plan.version, "reason": payload.reason},
        request_id=getattr(request.state, "request_id", None),
    )
    await db.commit()
    owner_email = await db.scalar(
        select(User.email)
        .join(Membership, Membership.user_id == User.id)
        .where(
            Membership.organization_id == organization.id,
            Membership.workspace_id.is_(None),
            Membership.role == "organization_owner",
            Membership.deleted_at.is_(None),
        )
        .order_by(Membership.created_at.asc())
    )
    members_count = await db.scalar(
        select(func.count(func.distinct(Membership.user_id))).where(
            Membership.organization_id == organization.id,
            Membership.deleted_at.is_(None),
        )
    )
    workspaces_count = await db.scalar(
        select(func.count(Workspace.id)).where(
            Workspace.organization_id == organization.id,
            Workspace.deleted_at.is_(None),
        )
    )
    return PlatformCustomerRead(
        organization_id=organization.id,
        organization_name=organization.name,
        organization_slug=organization.slug,
        organization_status=organization.status,
        plan_code=organization.plan_code,
        owner_email=owner_email,
        members_count=int(members_count or 0),
        workspaces_count=int(workspaces_count or 0),
        active_contacts=organization.active_contact_count,
        subscription_status=subscription.status if subscription else None,
        stripe_customer_id=subscription.stripe_customer_id if subscription else None,
        created_at=organization.created_at,
    )
@router.get("/admin/billing/overview", response_model=PlatformBillingOverview)
async def platform_billing_overview(
    _owner: PlatformOwnerDep,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> PlatformBillingOverview:
    organizations_total = await db.scalar(
        select(func.count(Organization.id)).where(
            Organization.deleted_at.is_(None),
            Organization.is_internal.is_(False),
        )
    )
    subscriptions = list(
        await db.scalars(
            select(OrganizationSubscription)
            .join(
                Organization,
                Organization.id == OrganizationSubscription.organization_id,
            )
            .where(
                OrganizationSubscription.deleted_at.is_(None),
                Organization.deleted_at.is_(None),
                Organization.is_internal.is_(False),
            )
        )
    )
    statuses = [item.status for item in subscriptions]
    mrr = 0
    for subscription in subscriptions:
        if subscription.status not in {"trialing", "active", "past_due"}:
            continue
        if subscription.billing_interval == "annual":
            mrr += round(subscription.unit_amount_cents / 12)
        else:
            mrr += subscription.unit_amount_cents
    month_start = utc_now().replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    invoice_totals = (
        await db.execute(
            select(
                func.coalesce(func.sum(BillingInvoice.amount_paid_cents), 0),
                func.coalesce(func.sum(BillingInvoice.amount_remaining_cents), 0),
            )
            .join(Organization, Organization.id == BillingInvoice.organization_id)
            .where(
                BillingInvoice.created_at >= month_start,
                Organization.deleted_at.is_(None),
                Organization.is_internal.is_(False),
            )
        )
    ).one()
    return PlatformBillingOverview(
        organizations_total=int(organizations_total or 0),
        subscriptions_total=len(subscriptions),
        active_subscriptions=statuses.count("active"),
        trialing_subscriptions=statuses.count("trialing"),
        past_due_subscriptions=statuses.count("past_due") + statuses.count("unpaid"),
        canceled_subscriptions=statuses.count("canceled")
        + statuses.count("incomplete_expired"),
        monthly_recurring_revenue_cents=mrr,
        annualized_recurring_revenue_cents=mrr * 12,
        invoice_revenue_cents=int(invoice_totals[0]),
        outstanding_cents=int(invoice_totals[1]),
        currency="USD",
    )


@router.get(
    "/admin/billing/subscriptions", response_model=PlatformSubscriptionPage
)
async def platform_billing_subscriptions(
    _owner: PlatformOwnerDep,
    db: Annotated[AsyncSession, Depends(get_db)],
    status_filter: str | None = Query(default=None, alias="status", max_length=32),
    plan_code: str | None = Query(default=None, max_length=32),
    cursor: str | None = None,
    limit: int = Query(default=50, ge=1, le=100),
) -> PlatformSubscriptionPage:
    query = select(OrganizationSubscription, Organization).join(
        Organization, Organization.id == OrganizationSubscription.organization_id
    ).where(
        OrganizationSubscription.deleted_at.is_(None),
        Organization.deleted_at.is_(None),
    )
    if status_filter:
        query = query.where(OrganizationSubscription.status == status_filter)
    if plan_code:
        query = query.where(OrganizationSubscription.plan_code == plan_code)
    if cursor:
        try:
            created_at, entity_id = decode_cursor(cursor)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail="Invalid cursor") from exc
        query = query.where(
            or_(
                OrganizationSubscription.created_at < created_at,
                and_(
                    OrganizationSubscription.created_at == created_at,
                    OrganizationSubscription.id < entity_id,
                ),
            )
        )
    rows = (
        await db.execute(
            query.order_by(
                OrganizationSubscription.created_at.desc(),
                OrganizationSubscription.id.desc(),
            ).limit(limit + 1)
        )
    ).all()
    page = rows[:limit]
    return PlatformSubscriptionPage(
        items=[_platform_subscription_read(row[0], row[1]) for row in page],
        next_cursor=(
            encode_cursor(page[-1][0].created_at, page[-1][0].id)
            if len(rows) > limit and page
            else None
        ),
    )


@router.get(
    "/admin/billing/transactions", response_model=PlatformTransactionPage
)
async def platform_billing_transactions(
    _owner: PlatformOwnerDep,
    db: Annotated[AsyncSession, Depends(get_db)],
    status_filter: str | None = Query(default=None, alias="status", max_length=32),
    cursor: str | None = None,
    limit: int = Query(default=50, ge=1, le=100),
) -> PlatformTransactionPage:
    query = select(BillingInvoice, Organization).join(
        Organization, Organization.id == BillingInvoice.organization_id
    ).where(Organization.deleted_at.is_(None))
    if status_filter:
        query = query.where(BillingInvoice.status == status_filter)
    if cursor:
        try:
            created_at, entity_id = decode_cursor(cursor)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail="Invalid cursor") from exc
        query = query.where(
            or_(
                BillingInvoice.created_at < created_at,
                and_(BillingInvoice.created_at == created_at, BillingInvoice.id < entity_id),
            )
        )
    rows = (
        await db.execute(
            query.order_by(BillingInvoice.created_at.desc(), BillingInvoice.id.desc()).limit(
                limit + 1
            )
        )
    ).all()
    page = rows[:limit]
    return PlatformTransactionPage(
        items=[_platform_transaction_read(row[0], row[1]) for row in page],
        next_cursor=(
            encode_cursor(page[-1][0].created_at, page[-1][0].id)
            if len(rows) > limit and page
            else None
        ),
    )


@router.post(
    "/admin/billing/subscriptions/enterprise",
    response_model=PlatformSubscriptionRead,
)
async def provision_enterprise_subscription(
    payload: EnterpriseSubscriptionProvision,
    request: Request,
    owner: PlatformOwnerDep,
    gateway: StripeGateway,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> PlatformSubscriptionRead:
    key = require_idempotency_key(request)
    path = request.url.path
    request_hash = _request_hash(payload.model_dump(mode="json"))
    replay = await _idempotency_replay(
        db,
        user_id=owner.user.id,
        path=path,
        key=key,
        request_hash=request_hash,
    )
    if replay is not None:
        return PlatformSubscriptionRead.model_validate(replay)
    organization = await db.scalar(
        select(Organization)
        .where(
            Organization.id == payload.organization_id,
            Organization.deleted_at.is_(None),
        )
        .with_for_update()
    )
    if not organization:
        raise HTTPException(status_code=404, detail="Organization not found")
    try:
        stripe_subscription = await gateway.retrieve_subscription(
            payload.stripe_subscription_id
        )
    except StripeBillingUnavailable as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    if _stripe_id(stripe_subscription.get("id")) != payload.stripe_subscription_id:
        raise HTTPException(status_code=409, detail="Stripe subscription identity mismatch")
    if _metadata(stripe_subscription).get("organization_id") != organization.id:
        raise HTTPException(
            status_code=409,
            detail="Stripe subscription organization metadata mismatch",
        )
    synthetic_event = {
        "id": f"enterprise_{hashlib.sha256(key.encode()).hexdigest()[:24]}",
        "created": int(utc_now().timestamp()),
    }
    try:
        subscription, _ = await _apply_subscription(
            db,
            organization=organization,
            event=synthetic_event,
            event_type="customer.subscription.updated",
            obj=stripe_subscription,
            forced_plan_code="enterprise",
        )
    except WebhookMappingError as exc:
        raise HTTPException(
            status_code=409, detail=f"Stripe enterprise subscription validation failed: {exc.code}"
        ) from exc
    record_audit(
        db,
        organization_id=organization.id,
        workspace_id=None,
        actor_user_id=owner.user.id,
        action="billing.enterprise_subscription_linked",
        target_type="organization_subscription",
        target_id=subscription.id,
        after={"stripe_subscription_id": payload.stripe_subscription_id},
        request_id=getattr(request.state, "request_id", None),
    )
    response = _platform_subscription_read(subscription, organization)
    stored = await _commit_idempotent_response(
        db,
        user_id=owner.user.id,
        path=path,
        key=key,
        request_hash=request_hash,
        response_body=response.model_dump(mode="json"),
    )
    return PlatformSubscriptionRead.model_validate(stored)
