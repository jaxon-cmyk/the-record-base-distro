import asyncio
import importlib
import os
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock

import pytest


os.environ.setdefault("MONGO_URL", "mongodb://localhost:27017")
os.environ.setdefault("DB_NAME", "test_db")
os.environ.setdefault("JWT_SECRET", "test-secret")

server = importlib.import_module("backend.server")


class MutableCollection:
    def __init__(self, docs=None):
        self.docs = [dict(doc) for doc in (docs or [])]

    def _matches(self, query, doc):
        for key, expected in (query or {}).items():
            if key == "$or":
                if not any(self._matches(clause, doc) for clause in expected):
                    return False
                continue
            if key == "$and":
                if not all(self._matches(clause, doc) for clause in expected):
                    return False
                continue
            actual = doc.get(key)
            if isinstance(expected, dict):
                if "$in" in expected and not any(str(actual) == str(item) for item in expected["$in"]):
                    return False
                if "$nin" in expected and any(str(actual) == str(item) for item in expected["$nin"]):
                    return False
                if "$ne" in expected and str(actual) == str(expected["$ne"]):
                    return False
                if "$exists" in expected and bool(expected["$exists"]) != (key in doc):
                    return False
                if "$lte" in expected and (actual is None or str(actual) > str(expected["$lte"])):
                    return False
                if "$gte" in expected and (actual is None or str(actual) < str(expected["$gte"])):
                    return False
                continue
            if str(actual) != str(expected):
                return False
        return True

    async def find_one(self, query, projection=None, sort=None):
        matches = [doc for doc in self.docs if self._matches(query, doc)]
        if sort:
            for field, direction in reversed(sort):
                matches.sort(key=lambda item: item.get(field) or "", reverse=direction == -1)
        if not matches:
            return None
        doc = dict(matches[0])
        if projection and projection.get("_id") == 0:
            doc.pop("_id", None)
        return doc

    async def insert_one(self, doc):
        self.docs.append(dict(doc))
        return SimpleNamespace(inserted_id=doc.get("id"))

    async def update_one(self, query, update, upsert=False):
        for doc in self.docs:
            if self._matches(query, doc):
                doc.update(update.get("$set", {}))
                for key, value in update.get("$inc", {}).items():
                    doc[key] = (doc.get(key) or 0) + value
                for key, value in update.get("$setOnInsert", {}).items():
                    doc.setdefault(key, value)
                return SimpleNamespace(matched_count=1, modified_count=1)
        if upsert:
            inserted = {key: value for key, value in query.items() if not key.startswith("$") and not isinstance(value, dict)}
            inserted.update(update.get("$setOnInsert", {}))
            inserted.update(update.get("$set", {}))
            self.docs.append(inserted)
            return SimpleNamespace(matched_count=0, modified_count=0, upserted_id=inserted.get("id"))
        return SimpleNamespace(matched_count=0, modified_count=0)

    async def update_many(self, query, update):
        modified = 0
        for doc in self.docs:
            if self._matches(query, doc):
                doc.update(update.get("$set", {}))
                modified += 1
        return SimpleNamespace(matched_count=modified, modified_count=modified)

    async def count_documents(self, query):
        return sum(1 for doc in self.docs if self._matches(query, doc))


def make_db(*, users=None, applications=None, transactions=None):
    return SimpleNamespace(
        users=MutableCollection(users),
        verification_applications=MutableCollection(applications),
        payment_transactions=MutableCollection(transactions),
        artist_profiles=MutableCollection([]),
        store_releases=MutableCollection([]),
        social_posts=MutableCollection([]),
        social_comments=MutableCollection([]),
        social_reports=MutableCollection([]),
        social_user_follows=MutableCollection([]),
    )


def test_basewire_plan_catalog_has_agreed_prices_and_badge_rules():
    payload = server.build_verification_subscription_catalog_payload()
    plans = {item["id"]: item for item in payload["plans"]}

    assert (plans["basic"]["monthly_amount_cents"], plans["basic"]["yearly_amount_cents"]) == (149, 1499)
    assert (plans["verified"]["monthly_amount_cents"], plans["verified"]["yearly_amount_cents"]) == (299, 2999)
    assert (plans["verified_plus"]["monthly_amount_cents"], plans["verified_plus"]["yearly_amount_cents"]) == (599, 5999)
    assert plans["basic"]["badge_types"] == []
    assert plans["verified"]["badge_types"] == ["blue"]
    assert plans["verified_plus"]["badge_types"] == ["blue", "gold"]
    assert payload["manual_review_required_for_badges"] is True
    assert payload["id_verification_required"] is False


def test_basic_checkout_is_subscription_mode_and_uses_basewire_copy(monkeypatch):
    user = {"_id": "user-1", "email": "artist@example.com", "role": "artist"}
    fake_db = make_db(users=[user])
    captured = {}

    def fake_create(**kwargs):
        captured.update(kwargs)
        return SimpleNamespace(id="cs_basic", url="https://checkout.stripe.test/basic")

    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "STRIPE_API_KEY", "sk_test")
    monkeypatch.setattr(server, "ensure_stripe_customer_for_user", AsyncMock(return_value="cus_basic"))
    monkeypatch.setattr(server.stripe.checkout.Session, "create", fake_create)

    result = asyncio.run(server.create_basic_verification_subscription_checkout(
        user,
        billing_interval="month",
        origin_url="https://therecordbase.com",
    ))

    assert captured["mode"] == "subscription"
    assert captured["idempotency_key"].startswith("trb-basewire-basic-user-1-")
    assert captured["success_url"].endswith("flow=trb_today_basic")
    assert captured["cancel_url"].endswith("/social/verification")
    assert captured["line_items"][0]["price_data"]["unit_amount"] == 149
    assert captured["line_items"][0]["price_data"]["product_data"]["name"] == "TRB Today Basic"
    assert result["billing_status"] == "checkout_pending"
    assert fake_db.payment_transactions.docs[0]["purpose"] == "verification_subscription"
    assert fake_db.users.docs[0]["verification_subscription_status"] == "checkout_pending"


def test_basic_checkout_resumes_existing_open_session_without_duplicate(monkeypatch):
    user = {
        "_id": "user-1",
        "email": "artist@example.com",
        "verification_subscription_plan_tier": "basic",
        "verification_subscription_billing_interval": "month",
        "verification_subscription_status": "checkout_pending",
        "verification_subscription_session_id": "cs_open",
    }
    transaction = {"id": "txn-1", "session_id": "cs_open", "user_id": "user-1", "purpose": "verification_subscription"}
    fake_db = make_db(users=[user], transactions=[transaction])
    create = Mock(side_effect=AssertionError("a second Checkout Session must not be created"))

    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "STRIPE_API_KEY", "sk_test")
    monkeypatch.setattr(
        server.stripe.checkout.Session,
        "retrieve",
        lambda *_args, **_kwargs: SimpleNamespace(status="open", url="https://checkout.stripe.test/resume"),
    )
    monkeypatch.setattr(server.stripe.checkout.Session, "create", create)

    result = asyncio.run(server.create_basic_verification_subscription_checkout(
        user,
        billing_interval="month",
        origin_url="https://therecordbase.com",
    ))

    assert result["url"].endswith("/resume")
    assert result["resumed"] is True
    assert len(fake_db.payment_transactions.docs) == 1
    create.assert_not_called()


def test_expired_basic_checkout_can_create_a_replacement(monkeypatch):
    user = {
        "_id": "user-expired",
        "email": "expired@example.com",
        "verification_subscription_plan_tier": "basic",
        "verification_subscription_billing_interval": "month",
        "verification_subscription_status": "checkout_pending",
        "verification_subscription_session_id": "cs_expired",
    }
    old_transaction = {
        "id": "txn-expired",
        "session_id": "cs_expired",
        "user_id": "user-expired",
        "purpose": "verification_subscription",
        "subscription_status": "checkout_pending",
        "payment_status": "pending",
    }
    fake_db = make_db(users=[user], transactions=[old_transaction])
    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "STRIPE_API_KEY", "sk_test")
    monkeypatch.setattr(server, "ensure_stripe_customer_for_user", AsyncMock(return_value="cus_expired"))
    monkeypatch.setattr(
        server.stripe.checkout.Session,
        "retrieve",
        lambda *_args, **_kwargs: SimpleNamespace(status="expired", url=None),
    )
    monkeypatch.setattr(
        server.stripe.checkout.Session,
        "create",
        lambda **_kwargs: SimpleNamespace(id="cs_replacement", url="https://checkout.stripe.test/replacement"),
    )

    result = asyncio.run(server.create_basic_verification_subscription_checkout(
        user,
        billing_interval="month",
        origin_url="https://therecordbase.com",
    ))

    assert result["session_id"] == "cs_replacement"
    assert fake_db.payment_transactions.docs[0]["subscription_status"] == "expired"
    assert len(fake_db.payment_transactions.docs) == 2
    assert fake_db.users.docs[0]["verification_subscription_session_id"] == "cs_replacement"


def test_basic_checkout_retry_reuses_idempotency_after_local_persistence_race(monkeypatch):
    class FailOnceCheckoutStateCollection(MutableCollection):
        def __init__(self, docs):
            super().__init__(docs)
            self.failed = False

        async def update_one(self, query, update, upsert=False):
            if (
                not self.failed
                and update.get("$set", {}).get("verification_subscription_status") == "checkout_pending"
            ):
                self.failed = True
                return SimpleNamespace(matched_count=0, modified_count=0)
            return await super().update_one(query, update, upsert=upsert)

    user = {"_id": "user-retry-basic", "email": "retry-basic@example.com", "role": "artist"}
    fake_db = make_db(users=[])
    fake_db.users = FailOnceCheckoutStateCollection([user])
    captured_keys = []

    def create_session(**kwargs):
        captured_keys.append(kwargs["idempotency_key"])
        return SimpleNamespace(id="cs_same", url="https://checkout.stripe.test/same")

    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "STRIPE_API_KEY", "sk_test")
    monkeypatch.setattr(server, "ensure_stripe_customer_for_user", AsyncMock(return_value="cus_same"))
    monkeypatch.setattr(server.stripe.checkout.Session, "create", create_session)

    with pytest.raises(server.HTTPException) as first_exc:
        asyncio.run(server.create_basic_verification_subscription_checkout(
            user,
            billing_interval="month",
            origin_url="https://therecordbase.com",
        ))
    assert first_exc.value.status_code == 409

    result = asyncio.run(server.create_basic_verification_subscription_checkout(
        user,
        billing_interval="month",
        origin_url="https://therecordbase.com",
    ))
    assert result["session_id"] == "cs_same"
    assert captured_keys[0] == captured_keys[1]
    assert len(fake_db.payment_transactions.docs) == 1


def test_badge_application_setup_saves_card_without_charging(monkeypatch):
    user = {"_id": "user-1", "email": "artist@example.com", "role": "artist"}
    fake_db = make_db(users=[user])
    captured = {}

    def fake_create(**kwargs):
        captured.update(kwargs)
        return SimpleNamespace(id="cs_setup", url="https://checkout.stripe.test/setup")

    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "STRIPE_API_KEY", "sk_test")
    monkeypatch.setattr(server, "ensure_stripe_customer_for_user", AsyncMock(return_value="cus_verified"))
    monkeypatch.setattr(server.stripe.checkout.Session, "create", fake_create)

    result = asyncio.run(server.create_verification_application_setup_checkout(
        user,
        application_id="app-1",
        plan_tier="verified",
        billing_interval="year",
        origin_url="https://therecordbase.com",
    ))

    assert captured["mode"] == "setup"
    assert captured["idempotency_key"] == "trb-verification-setup-app-1-initial"
    assert captured["currency"] == "usd"
    assert "line_items" not in captured
    assert captured["success_url"].startswith("https://therecordbase.com/social/verification?verification_setup=complete")
    assert result["billing_status"] == "awaiting_payment_method"
    transaction = fake_db.payment_transactions.docs[0]
    assert transaction["amount"] == 0
    assert transaction["checkout_amount_cents"] == 2999
    assert transaction["payment_status"] == "pending"


def test_setup_completion_moves_existing_application_into_manual_queue(monkeypatch):
    application = {
        "id": "app-1",
        "user_id": "user-1",
        "status": "awaiting_payment_method",
        "billing_status": "awaiting_payment_method",
    }
    transaction = {
        "id": "txn-setup",
        "session_id": "cs_setup",
        "user_id": "user-1",
        "purpose": "verification_subscription_setup",
        "application_id": "app-1",
        "stripe_customer_id": "cus_1",
    }
    fake_db = make_db(users=[{"_id": "user-1"}], applications=[application], transactions=[transaction])
    monkeypatch.setattr(server, "db", fake_db)

    result = asyncio.run(server.apply_verification_setup_checkout(
        transaction,
        session_id="cs_setup",
        setup_intent_id="seti_1",
        payment_method_id="pm_1",
    ))

    assert result["ready"] is True
    assert fake_db.verification_applications.docs[0]["status"] == "pending"
    assert fake_db.verification_applications.docs[0]["billing_status"] == "pending_review"
    assert fake_db.verification_applications.docs[0]["stripe_payment_method_id"] == "pm_1"
    assert fake_db.users.docs[0]["verification_subscription_status"] == "pending_review"
    assert fake_db.payment_transactions.docs[0]["payment_status"] == "verified"

    repeated = asyncio.run(server.apply_verification_setup_checkout(
        fake_db.payment_transactions.docs[0],
        session_id="cs_setup",
        setup_intent_id="seti_1",
        payment_method_id="pm_1",
    ))
    assert repeated["ready"] is True
    assert fake_db.verification_applications.docs[0]["status"] == "pending"
    assert len(fake_db.verification_applications.docs) == 1


def test_stale_setup_completion_cannot_reopen_rejected_application_or_user(monkeypatch):
    application = {
        "id": "app-rejected",
        "user_id": "user-1",
        "status": "rejected",
        "billing_status": "not_charged",
        "payment_method_status": "pending",
    }
    user = {
        "_id": "user-1",
        "verification_subscription_status": "application_rejected",
    }
    transaction = {
        "id": "txn-stale",
        "session_id": "cs_stale",
        "user_id": "user-1",
        "purpose": "verification_subscription_setup",
        "application_id": "app-rejected",
        "payment_status": "pending",
        "subscription_status": "awaiting_payment_method",
    }
    fake_db = make_db(users=[user], applications=[application], transactions=[transaction])
    monkeypatch.setattr(server, "db", fake_db)

    result = asyncio.run(server.apply_verification_setup_checkout(
        transaction,
        session_id="cs_stale",
        setup_intent_id="seti_stale",
        payment_method_id="pm_stale",
    ))

    assert result["ignored"] is True
    assert result["application_status"] == "rejected"
    assert fake_db.verification_applications.docs[0] == application
    assert fake_db.users.docs[0] == user
    assert fake_db.payment_transactions.docs[0] == transaction


def test_setup_completion_losing_status_compare_and_set_does_not_touch_billing(monkeypatch):
    class RacingApplications(MutableCollection):
        async def update_one(self, query, update, upsert=False):
            if query.get("status") == "awaiting_payment_method":
                self.docs[0]["status"] = "rejected"
                self.docs[0]["billing_status"] = "not_charged"
                return SimpleNamespace(matched_count=0, modified_count=0)
            return await super().update_one(query, update, upsert=upsert)

    application = {
        "id": "app-race",
        "user_id": "user-race",
        "status": "awaiting_payment_method",
        "billing_status": "awaiting_payment_method",
    }
    user = {"_id": "user-race", "verification_subscription_status": "awaiting_payment_method"}
    transaction = {
        "id": "txn-race",
        "session_id": "cs-race",
        "user_id": "user-race",
        "purpose": "verification_subscription_setup",
        "application_id": "app-race",
        "payment_status": "pending",
    }
    fake_db = make_db(users=[user], transactions=[transaction])
    fake_db.verification_applications = RacingApplications([application])
    monkeypatch.setattr(server, "db", fake_db)

    result = asyncio.run(server.apply_verification_setup_checkout(
        transaction,
        session_id="cs-race",
        setup_intent_id="seti-race",
        payment_method_id="pm-race",
    ))

    assert result["ignored"] is True
    assert result["application_status"] == "rejected"
    assert fake_db.users.docs[0] == user
    assert fake_db.payment_transactions.docs[0] == transaction


def test_resume_reconciles_completed_setup_without_requiring_another_checkout_url(monkeypatch):
    application = {
        "id": "app-complete-setup",
        "user_id": "user-complete-setup",
        "status": "awaiting_payment_method",
        "billing_status": "awaiting_payment_method",
        "plan_tier": "verified",
        "billing_interval": "month",
    }
    user = {
        "_id": "user-complete-setup",
        "email": "complete@example.com",
        "role": "artist",
        "verification_subscription_status": "awaiting_payment_method",
    }
    transaction = {
        "id": "txn-complete-setup",
        "session_id": "cs-complete-setup",
        "user_id": "user-complete-setup",
        "purpose": "verification_subscription_setup",
        "application_id": "app-complete-setup",
        "stripe_customer_id": "cus-complete-setup",
        "payment_status": "pending",
    }
    fake_db = make_db(users=[user], applications=[application], transactions=[transaction])
    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "STRIPE_API_KEY", "sk_test")
    monkeypatch.setattr(server, "get_current_user", AsyncMock(return_value=user))
    monkeypatch.setattr(
        server.stripe.checkout.Session,
        "retrieve",
        lambda *_args, **_kwargs: SimpleNamespace(
            status="complete",
            url=None,
            setup_intent=SimpleNamespace(id="seti-complete", payment_method=SimpleNamespace(id="pm-complete")),
        ),
    )

    result = asyncio.run(server.resume_verification_payment_setup(
        "app-complete-setup",
        server.VerificationPaymentSetupResume(origin_url="https://therecordbase.com"),
        SimpleNamespace(),
    ))

    assert result["reconciled"] is True
    assert result["url"] is None
    assert result["billing_status"] == "pending_review"
    assert fake_db.verification_applications.docs[0]["status"] == "pending"
    assert fake_db.users.docs[0]["verification_subscription_status"] == "pending_review"


def test_application_collects_typed_evidence_and_never_requests_id(monkeypatch):
    user = {"_id": "user-1", "email": "artist@example.com", "role": "artist", "name": "Artist"}
    fake_db = make_db(users=[user])
    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "get_current_user", AsyncMock(return_value=user))
    monkeypatch.setattr(server, "create_verification_application_setup_checkout", AsyncMock(return_value={
        "url": "https://checkout.stripe.test/setup",
        "session_id": "cs_setup",
        "stripe_customer_id": "cus_1",
    }))

    result = asyncio.run(server.apply_for_verification(
        server.VerificationApplicationCreate(
            plan="verified",
            billing_interval="month",
            origin_url="https://therecordbase.com",
            verification_type="blue",
            evidence_summary="I control the artist website and catalog.",
            evidence_items=[
                {"type": "official_website", "url": "https://artist.example.com"},
                {"type": "trb_catalog_ownership", "description": "My releases are in TRB."},
                {"type": "written_explanation", "description": "The account represents my artist project."},
            ],
        ),
        SimpleNamespace(),
    ))

    application = fake_db.verification_applications.docs[0]
    assert application["status"] == "awaiting_payment_method"
    assert [item["type"] for item in application["evidence_items"]] == [
        "official_website",
        "trb_catalog_ownership",
        "written_explanation",
    ]
    assert application["id_verification_required"] is False
    assert result["plan_tier"] == "verified"


def test_revoked_account_can_start_a_new_paid_badge_application(monkeypatch):
    user = {
        "_id": "revoked-user",
        "email": "revoked@example.com",
        "role": "artist",
        "name": "Revoked Artist",
        "verification_status": "revoked",
        "verification_subscription_status": "canceled",
    }
    old_application = {
        "id": "old-revoked-application",
        "user_id": "revoked-user",
        "plan_tier": "verified",
        "billing_interval": "month",
        "verification_type": "blue",
        "status": "revoked",
        "billing_status": "canceled",
        "reapply_allowed": True,
        "created_at": "2026-07-22T00:00:00+00:00",
    }
    fake_db = make_db(users=[user], applications=[old_application])
    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "get_current_user", AsyncMock(return_value=user))
    monkeypatch.setattr(server, "create_verification_application_setup_checkout", AsyncMock(return_value={
        "url": "https://checkout.stripe.test/reapply",
        "session_id": "cs_reapply",
        "stripe_customer_id": "cus_reapply",
    }))

    result = asyncio.run(server.apply_for_verification(
        server.VerificationApplicationCreate(
            plan="verified",
            billing_interval="month",
            origin_url="https://therecordbase.com",
            verification_type="blue",
            evidence_summary="I am submitting updated public evidence for a new review.",
        ),
        SimpleNamespace(),
    ))

    assert len(fake_db.verification_applications.docs) == 2
    assert result["application"]["status"] == "awaiting_payment_method"
    assert result["url"] == "https://checkout.stripe.test/reapply"


def test_removed_badge_can_replace_unfinished_basic_checkout_with_new_application(monkeypatch):
    user = {
        "_id": "removed-user",
        "email": "removed@example.com",
        "role": "artist",
        "name": "Removed Artist",
        "verification_status": "revoked",
        "verification_subscription_plan_tier": "basic",
        "verification_subscription_status": "checkout_pending",
        "verification_subscription_session_id": "cs_old_basic",
    }
    old_application = {
        "id": "old-approved-application",
        "user_id": "removed-user",
        "plan_tier": "verified",
        "billing_interval": "month",
        "verification_type": "blue",
        "status": "approved",
        "billing_status": "included",
        "created_at": "2026-07-22T00:00:00+00:00",
    }
    old_checkout = {
        "id": "txn-old-basic",
        "session_id": "cs_old_basic",
        "user_id": "removed-user",
        "purpose": "verification_subscription",
        "payment_status": "pending",
        "subscription_status": "checkout_pending",
    }
    fake_db = make_db(users=[user], applications=[old_application], transactions=[old_checkout])
    expire = Mock(return_value=SimpleNamespace(id="cs_old_basic", status="expired"))
    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "STRIPE_API_KEY", "sk_test")
    monkeypatch.setattr(server, "get_current_user", AsyncMock(return_value=user))
    monkeypatch.setattr(server.stripe.checkout.Session, "retrieve", Mock(return_value=SimpleNamespace(id="cs_old_basic", status="open")))
    monkeypatch.setattr(server.stripe.checkout.Session, "expire", expire)
    monkeypatch.setattr(server, "create_verification_application_setup_checkout", AsyncMock(return_value={
        "url": "https://checkout.stripe.test/new-badge",
        "session_id": "cs_new_badge",
        "stripe_customer_id": "cus_removed",
    }))

    result = asyncio.run(server.apply_for_verification(
        server.VerificationApplicationCreate(
            plan="verified",
            billing_interval="month",
            origin_url="https://therecordbase.com",
            verification_type="blue",
            evidence_summary="Updated public evidence for a completely new badge review.",
        ),
        SimpleNamespace(),
    ))

    expire.assert_called_once_with("cs_old_basic")
    assert fake_db.payment_transactions.docs[0]["subscription_status"] == "expired"
    assert fake_db.users.docs[0]["verification_subscription_status"] == "expired"
    assert fake_db.users.docs[0]["verification_subscription_session_id"] is None
    assert len(fake_db.verification_applications.docs) == 2
    assert result["application"]["status"] == "awaiting_payment_method"
    assert result["url"] == "https://checkout.stripe.test/new-badge"


def test_verification_status_marks_revoked_account_as_badge_removed(monkeypatch):
    user = {"_id": "removed-status-user", "role": "artist", "verification_status": "revoked"}
    fake_db = make_db(users=[user])
    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "get_current_user", AsyncMock(return_value=user))

    result = asyncio.run(server.get_my_verification_status(SimpleNamespace()))

    assert result["verified"] is False
    assert result["badge_removed"] is True


def test_gold_requires_verified_plus_even_for_an_eligible_organization(monkeypatch):
    user = {"_id": "label-1", "email": "label@example.com", "role": "label_owner", "label_name": "Example Label"}
    monkeypatch.setattr(server, "get_current_user", AsyncMock(return_value=user))

    with pytest.raises(server.HTTPException) as exc_info:
        asyncio.run(server.apply_for_verification(
            server.VerificationApplicationCreate(
                plan="verified",
                origin_url="https://therecordbase.com",
                verification_type="gold",
                evidence_summary="Official label website and roster evidence.",
            ),
            SimpleNamespace(),
        ))

    assert exc_info.value.status_code == 403
    assert "Verified+" in exc_info.value.detail


def test_gold_verified_plus_still_requires_an_organization_and_accepts_eligible_label(monkeypatch):
    artist = {"_id": "artist-1", "email": "artist@example.com", "role": "artist", "name": "Artist"}
    monkeypatch.setattr(server, "get_current_user", AsyncMock(return_value=artist))

    with pytest.raises(server.HTTPException) as exc_info:
        asyncio.run(server.apply_for_verification(
            server.VerificationApplicationCreate(
                plan="verified_plus",
                origin_url="https://therecordbase.com",
                verification_type="gold",
                evidence_summary="I would like an organization badge for this profile.",
            ),
            SimpleNamespace(),
        ))
    assert exc_info.value.status_code == 403
    assert "organization" in exc_info.value.detail.lower()

    label = {
        "_id": "label-1",
        "email": "label@example.com",
        "role": "label_owner",
        "label_name": "Example Label",
    }
    fake_db = make_db(users=[label])
    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "get_current_user", AsyncMock(return_value=label))
    monkeypatch.setattr(server, "create_verification_application_setup_checkout", AsyncMock(return_value={
        "url": "https://checkout.stripe.test/setup",
        "session_id": "cs_gold",
        "stripe_customer_id": "cus_gold",
    }))

    result = asyncio.run(server.apply_for_verification(
        server.VerificationApplicationCreate(
            plan="verified_plus",
            origin_url="https://therecordbase.com",
            verification_type="gold",
            evidence_summary="Official label website, roster, and account history.",
        ),
        SimpleNamespace(),
    ))
    assert result["application"]["verification_type"] == "gold"
    assert result["application"]["plan_tier"] == "verified_plus"


def test_approved_badge_activates_only_after_successful_subscription_charge(monkeypatch):
    future_end = datetime.now(timezone.utc) + timedelta(days=30)
    application = {
        "id": "app-1",
        "user_id": "user-1",
        "plan_tier": "verified",
        "billing_interval": "month",
        "stripe_customer_id": "cus_1",
        "stripe_payment_method_id": "pm_1",
        "status": "approved_pending_activation",
    }
    target = {"_id": "user-1", "email": "artist@example.com", "role": "artist"}
    fake_db = make_db(users=[target], applications=[application])
    captured = {}

    def fake_subscription_create(**kwargs):
        captured.update(kwargs)
        return SimpleNamespace(
            id="sub_1",
            status="active",
            current_period_end=int(future_end.timestamp()),
            latest_invoice=SimpleNamespace(payment_intent=SimpleNamespace(id="pi_1")),
        )

    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "STRIPE_API_KEY", "sk_test")
    monkeypatch.setitem(server.VERIFICATION_SUBSCRIPTION_CATALOG["verified"], "monthly_price_id", "price_verified_month")
    monkeypatch.setattr(server.stripe.Subscription, "create", fake_subscription_create)
    sync_profiles = AsyncMock()
    monkeypatch.setattr(server, "sync_account_verification_to_artist_profiles", sync_profiles)

    result = asyncio.run(server.activate_approved_verification_subscription(
        application,
        target,
        verification_type="blue",
        admin={"_id": "owner-1", "role": "owner"},
    ))

    assert captured["items"] == [{"price": "price_verified_month", "quantity": 1}]
    assert captured["payment_behavior"] == "default_incomplete"
    assert captured["default_payment_method"] == "pm_1"
    assert result["activated"] is True
    assert fake_db.verification_applications.docs[0]["status"] == "approved"
    assert fake_db.users.docs[0]["verification_status"] == "verified"
    assert fake_db.users.docs[0]["verification_source"] == "verification_subscription"
    assert fake_db.payment_transactions.docs[0]["payment_status"] == "paid"
    sync_profiles.assert_awaited_once()


def test_missing_verified_price_leaves_approval_pending_without_badge_or_charge(monkeypatch):
    application = {
        "id": "app-1",
        "user_id": "user-1",
        "plan_tier": "verified",
        "billing_interval": "month",
        "stripe_customer_id": "cus_1",
        "stripe_payment_method_id": "pm_1",
    }
    target = {"_id": "user-1", "email": "artist@example.com", "role": "artist"}
    fake_db = make_db(users=[target], applications=[application])
    create = Mock(side_effect=AssertionError("Stripe must not be called without a configured Price"))

    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "STRIPE_API_KEY", "sk_test")
    monkeypatch.setitem(server.VERIFICATION_SUBSCRIPTION_CATALOG["verified"], "monthly_price_id", None)
    monkeypatch.setattr(server.stripe.Subscription, "create", create)

    result = asyncio.run(server.activate_approved_verification_subscription(
        application,
        target,
        verification_type="blue",
        admin={"_id": "owner-1", "role": "owner"},
    ))

    assert result == {
        "activated": False,
        "activation_status": "price_not_configured",
        "configuration_required": True,
    }
    assert fake_db.verification_applications.docs[0]["status"] == "approved_pending_activation"
    assert "verification_status" not in fake_db.users.docs[0]
    create.assert_not_called()


def test_incomplete_approval_exposes_stripe_recovery_and_invoice_paid_grants_badge(monkeypatch):
    application = {
        "id": "app-sca",
        "user_id": "user-sca",
        "plan_tier": "verified",
        "billing_interval": "month",
        "stripe_customer_id": "cus_sca",
        "stripe_payment_method_id": "pm_sca",
        "status": "approved_pending_activation",
        "decided_at": "2026-07-23T00:00:00+00:00",
        "verification_type": "blue",
    }
    target = {"_id": "user-sca", "email": "sca@example.com", "role": "artist"}
    fake_db = make_db(users=[target], applications=[application])
    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "STRIPE_API_KEY", "sk_test")
    monkeypatch.setitem(server.VERIFICATION_SUBSCRIPTION_CATALOG["verified"], "monthly_price_id", "price_verified_month")
    monkeypatch.setattr(
        server.stripe.Subscription,
        "create",
        lambda **_kwargs: SimpleNamespace(
            id="sub_sca",
            status="incomplete",
            current_period_end=None,
            latest_invoice=SimpleNamespace(
                hosted_invoice_url="https://invoice.stripe.com/i/acct/test",
                payment_intent=SimpleNamespace(id="pi_sca"),
            ),
        ),
    )
    sync_profiles = AsyncMock()
    monkeypatch.setattr(server, "sync_account_verification_to_artist_profiles", sync_profiles)

    pending = asyncio.run(server.activate_approved_verification_subscription(
        application,
        target,
        verification_type="blue",
        admin={"_id": "owner-1", "role": "owner"},
    ))

    assert pending["activated"] is False
    assert pending["activation_status"] == "incomplete"
    assert pending["activation_payment_url"].startswith("https://invoice.stripe.com/")
    assert "verification_status" not in fake_db.users.docs[0]
    assert fake_db.verification_applications.docs[0]["status"] == "approved_pending_activation"

    transaction = fake_db.payment_transactions.docs[0]
    asyncio.run(server.sync_verification_subscription_from_stripe_event(
        transaction,
        event_type="invoice.paid",
        data_object={
            "id": "in_sca",
            "subscription": "sub_sca",
            "status": "paid",
            "lines": {"data": [{"period": {"end": int((datetime.now(timezone.utc) + timedelta(days=30)).timestamp())}}]},
        },
    ))

    assert fake_db.users.docs[0]["verification_status"] == "verified"
    assert fake_db.users.docs[0]["verification_source"] == "verification_subscription"
    assert fake_db.verification_applications.docs[0]["status"] == "approved"
    sync_profiles.assert_awaited_once()


def test_rejection_records_not_charged_and_never_creates_subscription(monkeypatch):
    application = {
        "id": "app-1",
        "user_id": "user-1",
        "user_email": "artist@example.com",
        "plan_tier": "verified",
        "billing_interval": "month",
        "verification_type": "blue",
        "status": "pending",
        "payment_method_status": "ready",
    }
    target = {"_id": "user-1", "email": "artist@example.com", "role": "artist"}
    fake_db = make_db(users=[target], applications=[application])
    create = Mock(side_effect=AssertionError("a rejected application must not be charged"))

    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "get_current_user", AsyncMock(return_value={"_id": "owner-1", "role": "owner"}))
    monkeypatch.setattr(server.stripe.Subscription, "create", create)
    monkeypatch.setattr(server, "log_audit_event", AsyncMock())

    result = asyncio.run(server.review_admin_verification_application(
        "app-1",
        server.VerificationApplicationReviewUpdate(status="rejected", reason="Evidence did not establish control."),
        SimpleNamespace(),
    ))

    assert result["application"]["billing_status"] == "not_charged"
    assert fake_db.verification_applications.docs[0]["activation_status"] == "rejected_without_charge"
    assert fake_db.users.docs[0]["verification_last_application_status"] == "rejected"
    assert "verification_status" not in fake_db.users.docs[0]
    create.assert_not_called()


def test_reject_is_blocked_after_paid_application_was_approved(monkeypatch):
    application = {
        "id": "app-active",
        "user_id": "user-1",
        "plan_tier": "verified",
        "verification_type": "blue",
        "status": "approved",
    }
    target = {"_id": "user-1", "email": "artist@example.com", "role": "artist"}
    fake_db = make_db(users=[target], applications=[application])
    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "get_current_user", AsyncMock(return_value={"_id": "owner-1", "role": "owner"}))

    with pytest.raises(server.HTTPException) as exc_info:
        asyncio.run(server.review_admin_verification_application(
            "app-active",
            server.VerificationApplicationReviewUpdate(status="rejected", reason="Use revoke instead."),
            SimpleNamespace(),
        ))
    assert exc_info.value.status_code == 400
    assert "revoked" in exc_info.value.detail.lower()


def test_paid_revocation_removes_badge_stops_renewal_and_blocks_webhook_regrant(monkeypatch):
    future_end = datetime.now(timezone.utc) + timedelta(days=18)
    application = {
        "id": "app-revoke",
        "user_id": "user-revoke",
        "plan_tier": "verified",
        "billing_interval": "month",
        "status": "approved",
        "billing_status": "active",
        "verification_type": "blue",
        "decided_at": "2026-07-23T00:00:00+00:00",
        "stripe_subscription_id": "sub_revoke",
    }
    target = {
        "_id": "user-revoke",
        "email": "artist@example.com",
        "role": "artist",
        "verification_status": "verified",
        "verification_type": "blue",
        "verification_source": "verification_subscription",
        "verification_subscription_application_id": "app-revoke",
        "verification_subscription_id": "sub_revoke",
        "verification_subscription_plan_tier": "verified",
        "verification_subscription_billing_interval": "month",
        "verification_subscription_status": "active",
    }
    transaction = {
        "id": "txn-revoke",
        "user_id": "user-revoke",
        "purpose": "verification_subscription",
        "application_id": "app-revoke",
        "plan_tier": "verified",
        "billing_interval": "month",
        "subscription_id": "sub_revoke",
        "subscription_status": "active",
        "payment_status": "paid",
    }
    fake_db = make_db(users=[target], applications=[application], transactions=[transaction])
    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "STRIPE_API_KEY", "sk_test")
    modify = Mock(side_effect=AssertionError("badge revocation must not leave the old subscription active"))
    monkeypatch.setattr(server.stripe.Subscription, "modify", modify)
    cancel = Mock(return_value=SimpleNamespace(id="sub_revoke", status="canceled"))
    monkeypatch.setattr(server.stripe.Subscription, "cancel", cancel)
    sync_profiles = AsyncMock()
    monkeypatch.setattr(server, "sync_account_verification_to_artist_profiles", sync_profiles)

    result = asyncio.run(server.revoke_verification_application_and_billing(
        application,
        target,
        actor={"_id": "owner-1", "role": "owner"},
        reason="Account no longer represents the verified identity.",
    ))

    cancel.assert_called_once_with("sub_revoke")
    modify.assert_not_called()
    assert result["billing_status"] == "canceled"
    assert fake_db.verification_applications.docs[0]["status"] == "revoked"
    assert fake_db.users.docs[0]["verification_status"] == "revoked"
    assert fake_db.users.docs[0]["verification_subscription_status"] == "canceled"
    assert fake_db.payment_transactions.docs[0]["subscription_cancel_at_period_end"] is False

    asyncio.run(server.sync_verification_subscription_from_stripe_event(
        fake_db.payment_transactions.docs[0],
        event_type="invoice.paid",
        data_object={"id": "in_after_revoke", "subscription": "sub_revoke", "status": "paid"},
    ))
    assert fake_db.users.docs[0]["verification_status"] == "revoked"
    assert fake_db.verification_applications.docs[0]["status"] == "revoked"
    assert fake_db.users.docs[0]["verification_subscription_status"] == "canceled"


def test_incomplete_subscription_is_canceled_immediately_when_revoked(monkeypatch):
    application = {
        "id": "app-incomplete",
        "user_id": "user-incomplete",
        "plan_tier": "verified",
        "status": "approved_pending_activation",
        "billing_status": "incomplete",
        "stripe_subscription_id": "sub_incomplete",
    }
    target = {
        "_id": "user-incomplete",
        "verification_subscription_id": "sub_incomplete",
        "verification_subscription_status": "incomplete",
    }
    transaction = {
        "id": "txn-incomplete",
        "user_id": "user-incomplete",
        "purpose": "verification_subscription",
        "application_id": "app-incomplete",
        "subscription_id": "sub_incomplete",
        "subscription_status": "incomplete",
    }
    fake_db = make_db(users=[target], applications=[application], transactions=[transaction])
    cancel = Mock(return_value=SimpleNamespace(id="sub_incomplete", status="canceled"))
    modify = Mock(side_effect=AssertionError("incomplete subscriptions must be canceled immediately"))
    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "STRIPE_API_KEY", "sk_test")
    monkeypatch.setattr(server.stripe.Subscription, "cancel", cancel)
    monkeypatch.setattr(server.stripe.Subscription, "modify", modify)
    monkeypatch.setattr(server, "sync_account_verification_to_artist_profiles", AsyncMock())

    result = asyncio.run(server.revoke_verification_application_and_billing(
        application,
        target,
        actor={"_id": "owner-1", "role": "owner"},
        reason="Application revoked before payment completed.",
    ))

    cancel.assert_called_once_with("sub_incomplete")
    modify.assert_not_called()
    assert result["billing_status"] == "canceled"
    assert result["cancellation_mode"] == "immediate"


def test_non_owner_social_admin_cannot_decide_or_charge_verification(monkeypatch):
    create = Mock(side_effect=AssertionError("non-owner review must never reach Stripe"))
    monkeypatch.setattr(server, "get_current_user", AsyncMock(return_value={"_id": "admin-1", "role": "admin"}))
    monkeypatch.setattr(server.stripe.Subscription, "create", create)

    with pytest.raises(server.HTTPException) as exc_info:
        asyncio.run(server.review_admin_verification_application(
            "app-1",
            server.VerificationApplicationReviewUpdate(status="approved"),
            SimpleNamespace(),
        ))

    assert exc_info.value.status_code == 403
    create.assert_not_called()


def test_owner_can_assign_official_badge_to_external_account_and_admin_cannot(monkeypatch):
    target = {"_id": "external-1", "email": "partner@different-domain.example", "role": "artist"}
    fake_db = make_db(users=[target])
    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "get_current_user", AsyncMock(return_value={"_id": "owner-1", "role": "owner"}))
    monkeypatch.setattr(server, "sync_account_verification_to_artist_profiles", AsyncMock())
    monkeypatch.setattr(server, "log_audit_event", AsyncMock())

    result = asyncio.run(server.update_admin_user_verification_status(
        "external-1",
        server.VerificationStatusUpdate(
            status="verified",
            verification_type="gray",
            reason="Authorized Record Base representative.",
        ),
        SimpleNamespace(),
    ))

    assert result["verification_type"] == "gray"
    assert fake_db.users.docs[0]["verification_source"] == "official_record_base"
    assert fake_db.users.docs[0]["official_record_base_badge_reason"] == "Authorized Record Base representative."

    monkeypatch.setattr(server, "get_current_user", AsyncMock(return_value={"_id": "admin-1", "role": "admin"}))
    with pytest.raises(server.HTTPException) as exc_info:
        asyncio.run(server.update_admin_user_verification_status(
            "external-1",
            server.VerificationStatusUpdate(status="unverified", reason="Remove badge."),
            SimpleNamespace(),
        ))
    assert exc_info.value.status_code == 403


def test_official_badge_requires_owner_audit_reason(monkeypatch):
    target = {"_id": "external-1", "email": "partner@example.com", "role": "artist"}
    fake_db = make_db(users=[target])
    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "get_current_user", AsyncMock(return_value={"_id": "owner-1", "role": "owner"}))

    with pytest.raises(server.HTTPException) as exc_info:
        asyncio.run(server.update_admin_user_verification_status(
            "external-1",
            server.VerificationStatusUpdate(status="verified", verification_type="gray"),
            SimpleNamespace(),
    ))

    assert exc_info.value.status_code == 400
    assert "note" in exc_info.value.detail.lower()
    assert "verification_status" not in fake_db.users.docs[0]


def test_non_owner_social_admin_cannot_directly_grant_blue_badge(monkeypatch):
    target = {"_id": "artist-1", "email": "artist@example.com", "role": "artist"}
    fake_db = make_db(users=[target])
    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "get_current_user", AsyncMock(return_value={"_id": "admin-1", "role": "admin"}))

    with pytest.raises(server.HTTPException) as exc_info:
        asyncio.run(server.update_admin_user_verification_status(
            "artist-1",
            server.VerificationStatusUpdate(status="verified", verification_type="blue", reason="Manual grant."),
            SimpleNamespace(),
        ))

    assert exc_info.value.status_code == 403
    assert "verification_status" not in fake_db.users.docs[0]


def test_owner_can_directly_assign_and_remove_any_badge_for_any_account(monkeypatch):
    target = {"_id": "artist-1", "email": "artist@example.com", "role": "artist"}
    fake_db = make_db(users=[target])
    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "get_current_user", AsyncMock(return_value={"_id": "owner-1", "role": "owner"}))
    sync_profiles = AsyncMock()
    audit = AsyncMock()
    monkeypatch.setattr(server, "sync_account_verification_to_artist_profiles", sync_profiles)
    monkeypatch.setattr(server, "log_audit_event", audit)

    for badge_type, expected_source in (
        ("blue", "manual_admin"),
        ("gold", "manual_admin"),
        ("gray", "official_record_base"),
    ):
        result = asyncio.run(server.update_admin_user_verification_status(
            "artist-1",
            server.VerificationStatusUpdate(
                status="verified",
                verification_type=badge_type,
                reason=f"Owner selected {badge_type} badge.",
            ),
            SimpleNamespace(),
        ))
        assert result["verification_type"] == badge_type
        assert fake_db.users.docs[0]["verification_status"] == "verified"
        assert fake_db.users.docs[0]["verification_type"] == badge_type
        assert fake_db.users.docs[0]["verification_source"] == expected_source

    result = asyncio.run(server.update_admin_user_verification_status(
        "artist-1",
        server.VerificationStatusUpdate(status="revoked", reason="Owner removed the badge."),
        SimpleNamespace(),
    ))

    assert result["verification_status"] == "revoked"
    assert result["verification_type"] is None
    assert fake_db.users.docs[0]["verification_type"] is None
    assert fake_db.users.docs[0]["verification_source"] is None
    assert sync_profiles.await_count == 4
    assert audit.await_count == 4


def test_owner_direct_badge_change_requires_an_audit_reason(monkeypatch):
    target = {"_id": "artist-1", "email": "artist@example.com", "role": "artist"}
    fake_db = make_db(users=[target])
    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "get_current_user", AsyncMock(return_value={"_id": "owner-1", "role": "owner"}))

    with pytest.raises(server.HTTPException) as exc_info:
        asyncio.run(server.update_admin_user_verification_status(
            "artist-1",
            server.VerificationStatusUpdate(status="verified", verification_type="blue"),
            SimpleNamespace(),
        ))

    assert exc_info.value.status_code == 400
    assert "note" in exc_info.value.detail.lower()
    assert "verification_status" not in fake_db.users.docs[0]


def test_cancel_keeps_badge_until_period_end_then_deleted_event_removes_it(monkeypatch):
    future_end = datetime.now(timezone.utc) + timedelta(days=20)
    user = {
        "_id": "user-1",
        "email": "artist@example.com",
        "role": "artist",
        "verification_status": "verified",
        "verification_type": "blue",
        "verification_source": "verification_subscription",
        "verification_subscription_plan_tier": "verified",
        "verification_subscription_billing_interval": "month",
        "verification_subscription_status": "active",
        "verification_subscription_id": "sub_1",
        "verification_subscription_application_id": "app-1",
    }
    application = {"id": "app-1", "status": "approved", "verification_type": "blue", "decided_at": "2026-07-23T00:00:00+00:00"}
    transaction = {
        "id": "txn-1",
        "user_id": "user-1",
        "purpose": "verification_subscription",
        "application_id": "app-1",
        "plan_tier": "verified",
        "billing_interval": "month",
        "subscription_id": "sub_1",
        "subscription_status": "active",
        "payment_status": "paid",
    }
    fake_db = make_db(users=[user], applications=[application], transactions=[transaction])
    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "STRIPE_API_KEY", "sk_test")
    monkeypatch.setattr(server, "get_current_user", AsyncMock(return_value=dict(user)))
    monkeypatch.setattr(
        server.stripe.Subscription,
        "modify",
        lambda *_args, **_kwargs: SimpleNamespace(current_period_end=int(future_end.timestamp())),
    )
    sync_profiles = AsyncMock()
    monkeypatch.setattr(server, "sync_account_verification_to_artist_profiles", sync_profiles)

    canceled = asyncio.run(server.cancel_verification_subscription(
        server.VerificationSubscriptionCancel(reason="Taking a break."),
        SimpleNamespace(),
    ))

    assert canceled["billing_status"] == "canceling"
    assert fake_db.users.docs[0]["verification_status"] == "verified"
    assert server.user_is_verified(fake_db.users.docs[0]) is True

    asyncio.run(server.sync_verification_subscription_from_stripe_event(
        fake_db.payment_transactions.docs[0],
        event_type="customer.subscription.deleted",
        data_object={"id": "sub_1", "status": "canceled"},
    ))

    assert fake_db.users.docs[0]["verification_status"] == "unverified"
    assert fake_db.users.docs[0]["verification_type"] is None
    assert server.user_is_verified(fake_db.users.docs[0]) is False
    sync_profiles.assert_awaited_once()


def test_payment_status_reconciles_setup_before_webhook(monkeypatch):
    user = {"_id": "user-1", "email": "artist@example.com"}
    application = {"id": "app-1", "user_id": "user-1", "status": "awaiting_payment_method"}
    transaction = {
        "id": "txn-setup",
        "session_id": "cs_setup",
        "user_id": "user-1",
        "purpose": "verification_subscription_setup",
        "application_id": "app-1",
        "plan_tier": "verified",
        "billing_interval": "month",
        "stripe_customer_id": "cus_1",
        "payment_status": "pending",
        "subscription_status": "awaiting_payment_method",
    }
    fake_db = make_db(users=[user], applications=[application], transactions=[transaction])
    session = SimpleNamespace(
        payment_status="no_payment_required",
        status="complete",
        amount_total=0,
        currency="usd",
        payment_intent=None,
        subscription=None,
        setup_intent=SimpleNamespace(id="seti_1", payment_method=SimpleNamespace(id="pm_1")),
    )
    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "STRIPE_API_KEY", "sk_test")
    monkeypatch.setattr(server, "get_current_user", AsyncMock(return_value=user))
    monkeypatch.setattr(server.stripe.checkout.Session, "retrieve", lambda *_args, **_kwargs: session)

    result = asyncio.run(server.check_payment_status("cs_setup", SimpleNamespace()))

    assert result["verification_payment_method_status"] == "ready"
    assert result["billing_status"] == "pending_review"
    assert fake_db.verification_applications.docs[0]["status"] == "pending"


def test_payment_setup_resume_is_strictly_scoped_to_application_owner(monkeypatch):
    application = {
        "id": "app-other",
        "user_id": "other-user",
        "status": "awaiting_payment_method",
        "plan_tier": "verified",
        "billing_interval": "month",
    }
    fake_db = make_db(users=[{"_id": "user-1"}], applications=[application])
    create_setup = AsyncMock()
    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "get_current_user", AsyncMock(return_value={"_id": "user-1", "role": "artist"}))
    monkeypatch.setattr(server, "create_verification_application_setup_checkout", create_setup)

    with pytest.raises(server.HTTPException) as exc_info:
        asyncio.run(server.resume_verification_payment_setup(
            "app-other",
            server.VerificationPaymentSetupResume(origin_url="https://therecordbase.com"),
            SimpleNamespace(),
        ))

    assert exc_info.value.status_code == 404
    create_setup.assert_not_awaited()


def test_activation_retry_reconciles_existing_incomplete_subscription_without_duplicate(monkeypatch):
    application = {
        "id": "app-retry",
        "user_id": "user-retry",
        "plan_tier": "verified",
        "billing_interval": "month",
        "stripe_customer_id": "cus_retry",
        "stripe_payment_method_id": "pm_retry",
        "status": "approved_pending_activation",
    }
    target = {"_id": "user-retry", "email": "retry@example.com", "role": "artist"}
    transaction = {
        "id": "txn-retry",
        "user_id": "user-retry",
        "purpose": "verification_subscription",
        "application_id": "app-retry",
        "plan_tier": "verified",
        "billing_interval": "month",
        "subscription_id": "sub_retry",
        "subscription_status": "incomplete",
        "payment_status": "pending",
    }
    fake_db = make_db(users=[target], applications=[application], transactions=[transaction])
    retrieve = Mock(return_value=SimpleNamespace(
        id="sub_retry",
        status="incomplete",
        latest_invoice=SimpleNamespace(hosted_invoice_url="https://invoice.stripe.com/i/retry"),
    ))
    create = Mock(side_effect=AssertionError("retry must not create a second subscription"))
    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "STRIPE_API_KEY", "sk_test")
    monkeypatch.setattr(server.stripe.Subscription, "retrieve", retrieve)
    monkeypatch.setattr(server.stripe.Subscription, "create", create)

    result = asyncio.run(server.activate_approved_verification_subscription(
        application,
        target,
        verification_type="blue",
        admin={"_id": "owner-1", "role": "owner"},
    ))

    assert result["activated"] is False
    assert result["activation_status"] == "incomplete"
    assert result["subscription_id"] == "sub_retry"
    retrieve.assert_called_once_with("sub_retry", expand=["latest_invoice.payment_intent"])
    create.assert_not_called()
    assert len(fake_db.payment_transactions.docs) == 1


def test_activation_retry_finds_lost_subscription_by_application_metadata(monkeypatch):
    application = {
        "id": "app-lost-response",
        "user_id": "user-lost-response",
        "plan_tier": "verified",
        "billing_interval": "month",
        "stripe_customer_id": "cus_lost",
        "stripe_payment_method_id": "pm_lost",
        "status": "approved_pending_activation",
    }
    target = {"_id": "user-lost-response", "email": "lost@example.com", "role": "artist"}
    transaction = {
        "id": "txn-lost-response",
        "user_id": "user-lost-response",
        "purpose": "verification_subscription",
        "application_id": "app-lost-response",
        "stripe_customer_id": "cus_lost",
        "payment_method": "pm_lost",
        "subscription_status": "activation_failed",
    }
    candidate = SimpleNamespace(
        id="sub_found",
        status="incomplete",
        metadata={"application_id": "app-lost-response"},
        latest_invoice=SimpleNamespace(hosted_invoice_url="https://invoice.stripe.com/i/found"),
    )
    fake_db = make_db(users=[target], applications=[application], transactions=[transaction])
    list_subscriptions = Mock(return_value=SimpleNamespace(data=[candidate]))
    create = Mock(side_effect=AssertionError("found subscription must be reconciled, not duplicated"))
    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "STRIPE_API_KEY", "sk_test")
    monkeypatch.setattr(server.stripe.Subscription, "list", list_subscriptions)
    monkeypatch.setattr(server.stripe.Subscription, "create", create)

    result = asyncio.run(server.activate_approved_verification_subscription(
        application,
        target,
        verification_type="blue",
        admin={"_id": "owner-1", "role": "owner"},
    ))

    assert result["subscription_id"] == "sub_found"
    assert result["activation_status"] == "incomplete"
    assert fake_db.payment_transactions.docs[0]["subscription_id"] == "sub_found"
    list_subscriptions.assert_called_once_with(
        customer="cus_lost",
        status="all",
        limit=100,
        expand=["data.latest_invoice.payment_intent"],
    )
    create.assert_not_called()


def test_activation_retry_creates_once_after_stripe_confirms_no_existing_subscription(monkeypatch):
    application = {
        "id": "app-confirmed-none",
        "user_id": "user-confirmed-none",
        "plan_tier": "verified",
        "billing_interval": "month",
        "stripe_customer_id": "cus_none",
        "stripe_payment_method_id": "pm_none",
        "status": "approved_pending_activation",
    }
    target = {"_id": "user-confirmed-none", "email": "none@example.com", "role": "artist"}
    transaction = {
        "id": "txn-confirmed-none",
        "user_id": "user-confirmed-none",
        "purpose": "verification_subscription",
        "application_id": "app-confirmed-none",
        "stripe_customer_id": "cus_none",
        "payment_method": "pm_none",
        "subscription_status": "activation_failed",
    }
    fake_db = make_db(users=[target], applications=[application], transactions=[transaction])
    list_subscriptions = Mock(return_value=SimpleNamespace(data=[]))
    create = Mock(return_value=SimpleNamespace(
        id="sub_created_once",
        status="active",
        current_period_end=int((datetime.now(timezone.utc) + timedelta(days=30)).timestamp()),
        latest_invoice=SimpleNamespace(payment_intent=SimpleNamespace(id="pi_created_once")),
    ))
    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "STRIPE_API_KEY", "sk_test")
    monkeypatch.setitem(server.VERIFICATION_SUBSCRIPTION_CATALOG["verified"], "monthly_price_id", "price_verified_month")
    monkeypatch.setattr(server.stripe.Subscription, "list", list_subscriptions)
    monkeypatch.setattr(server.stripe.Subscription, "create", create)
    monkeypatch.setattr(server, "sync_account_verification_to_artist_profiles", AsyncMock())

    result = asyncio.run(server.activate_approved_verification_subscription(
        application,
        target,
        verification_type="blue",
        admin={"_id": "owner-1", "role": "owner"},
    ))

    assert result["activated"] is True
    assert result["subscription_id"] == "sub_created_once"
    assert create.call_count == 1
    assert len(fake_db.payment_transactions.docs) == 1


def test_complete_but_unpaid_basic_checkout_waits_for_payment(monkeypatch):
    user = {
        "_id": "basic-user",
        "verification_subscription_plan_tier": "basic",
        "verification_subscription_status": "checkout_pending",
    }
    transaction = {
        "id": "txn-basic",
        "session_id": "cs_basic",
        "user_id": "basic-user",
        "purpose": "verification_subscription",
        "plan_tier": "basic",
        "billing_interval": "month",
        "subscription_status": "checkout_pending",
        "payment_status": "pending",
    }
    fake_db = make_db(users=[user], transactions=[transaction])
    monkeypatch.setattr(server, "db", fake_db)

    asyncio.run(server.sync_verification_subscription_from_stripe_event(
        transaction,
        event_type="checkout.session.completed",
        data_object={
            "id": "cs_basic",
            "status": "complete",
            "payment_status": "unpaid",
            "subscription": "sub_basic",
        },
    ))

    assert fake_db.payment_transactions.docs[0]["subscription_status"] == "payment_pending"
    assert fake_db.payment_transactions.docs[0]["payment_status"] == "pending"
    assert fake_db.users.docs[0]["verification_subscription_status"] == "payment_pending"
    assert server.get_social_post_character_limit(fake_db.users.docs[0]) == 280

    asyncio.run(server.sync_verification_subscription_from_stripe_event(
        fake_db.payment_transactions.docs[0],
        event_type="invoice.paid",
        data_object={"id": "in_basic", "status": "paid", "subscription": "sub_basic"},
    ))
    assert fake_db.users.docs[0]["verification_subscription_status"] == "active"
    assert server.get_social_post_character_limit(fake_db.users.docs[0]) == 1000


def test_stale_invoice_paid_cannot_reactivate_terminal_canceled_subscription(monkeypatch):
    user = {
        "_id": "user-terminal",
        "verification_status": "verified",
        "verification_type": "blue",
        "verification_source": "verification_subscription",
        "verification_subscription_plan_tier": "verified",
        "verification_subscription_status": "active",
        "verification_subscription_id": "sub_terminal",
        "verification_subscription_application_id": "app-terminal",
    }
    application = {
        "id": "app-terminal",
        "status": "approved",
        "decided_at": "2026-07-23T00:00:00+00:00",
        "verification_type": "blue",
    }
    transaction = {
        "id": "txn-terminal",
        "user_id": "user-terminal",
        "purpose": "verification_subscription",
        "application_id": "app-terminal",
        "plan_tier": "verified",
        "billing_interval": "month",
        "subscription_id": "sub_terminal",
        "subscription_status": "active",
        "payment_status": "paid",
    }
    fake_db = make_db(users=[user], applications=[application], transactions=[transaction])
    sync_profiles = AsyncMock()
    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "sync_account_verification_to_artist_profiles", sync_profiles)

    asyncio.run(server.sync_verification_subscription_from_stripe_event(
        transaction,
        event_type="customer.subscription.deleted",
        data_object={"id": "sub_terminal", "status": "canceled"},
    ))
    asyncio.run(server.sync_verification_subscription_from_stripe_event(
        fake_db.payment_transactions.docs[0],
        event_type="invoice.paid",
        data_object={"id": "in_stale", "status": "paid", "subscription": "sub_terminal"},
    ))

    assert fake_db.payment_transactions.docs[0]["subscription_status"] == "canceled"
    assert fake_db.payment_transactions.docs[0]["stripe_ignored_event_type"] == "invoice.paid"
    assert fake_db.users.docs[0]["verification_status"] == "unverified"
    assert fake_db.users.docs[0]["verification_subscription_status"] == "canceled"
    sync_profiles.assert_awaited_once()


def test_older_stripe_event_cannot_regress_newer_subscription_state(monkeypatch):
    user = {
        "_id": "ordered-user",
        "verification_subscription_plan_tier": "basic",
        "verification_subscription_status": "payment_pending",
    }
    transaction = {
        "id": "txn-ordered",
        "user_id": "ordered-user",
        "purpose": "verification_subscription",
        "plan_tier": "basic",
        "billing_interval": "month",
        "subscription_id": "sub-ordered",
        "subscription_status": "payment_pending",
        "payment_status": "pending",
    }
    fake_db = make_db(users=[user], transactions=[transaction])
    monkeypatch.setattr(server, "db", fake_db)

    asyncio.run(server.sync_verification_subscription_from_stripe_event(
        transaction,
        event_type="invoice.paid",
        data_object={"id": "in-new", "status": "paid", "subscription": "sub-ordered"},
        stripe_event_id="evt-new",
        stripe_event_created=200,
    ))
    asyncio.run(server.sync_verification_subscription_from_stripe_event(
        fake_db.payment_transactions.docs[0],
        event_type="invoice.payment_failed",
        data_object={"id": "in-old", "status": "open", "subscription": "sub-ordered"},
        stripe_event_id="evt-old",
        stripe_event_created=100,
    ))

    assert fake_db.payment_transactions.docs[0]["subscription_status"] == "active"
    assert fake_db.users.docs[0]["verification_subscription_status"] == "active"


@pytest.mark.parametrize(
    ("event_type", "data_object"),
    [
        ("customer.subscription.deleted", {"id": "sub-old", "status": "canceled"}),
        ("invoice.payment_failed", {"id": "in-old-failed", "status": "open", "subscription": "sub-old"}),
    ],
)
def test_old_subscription_event_cannot_overwrite_new_membership(monkeypatch, event_type, data_object):
    new_membership = {
        "_id": "generation-user",
        "verification_status": "verified",
        "verification_type": "gold",
        "verification_source": "verification_subscription",
        "verification_subscription_plan_tier": "verified_plus",
        "verification_subscription_billing_interval": "year",
        "verification_subscription_status": "active",
        "verification_subscription_id": "sub-new",
        "verification_subscription_application_id": "app-new",
        "verification_subscription_session_id": "cs-new",
    }
    old_application = {
        "id": "app-old",
        "user_id": "generation-user",
        "status": "revoked",
        "decided_at": "2026-07-01T00:00:00+00:00",
        "verification_type": "blue",
    }
    old_transaction = {
        "id": "txn-old",
        "session_id": "cs-old",
        "user_id": "generation-user",
        "purpose": "verification_subscription",
        "application_id": "app-old",
        "plan_tier": "verified",
        "billing_interval": "month",
        "subscription_id": "sub-old",
        "subscription_status": "canceled",
        "payment_status": "failed",
    }
    fake_db = make_db(
        users=[new_membership],
        applications=[old_application],
        transactions=[old_transaction],
    )
    sync_profiles = AsyncMock()
    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "STRIPE_API_KEY", "")
    monkeypatch.setattr(server, "sync_account_verification_to_artist_profiles", sync_profiles)

    asyncio.run(server.sync_verification_subscription_from_stripe_event(
        old_transaction,
        event_type=event_type,
        data_object=data_object,
    ))

    stored_user = fake_db.users.docs[0]
    assert stored_user["verification_subscription_status"] == "active"
    assert stored_user["verification_subscription_id"] == "sub-new"
    assert stored_user["verification_subscription_application_id"] == "app-new"
    assert stored_user["verification_subscription_session_id"] == "cs-new"
    assert stored_user["verification_status"] == "verified"
    assert stored_user["verification_type"] == "gold"
    assert fake_db.payment_transactions.docs[0]["subscription_status"] == "canceled"
    sync_profiles.assert_not_awaited()


def test_new_checkout_session_wins_while_old_subscription_id_is_retained(monkeypatch):
    user = {
        "_id": "checkout-generation-user",
        "verification_status": "unverified",
        "verification_subscription_plan_tier": "basic",
        "verification_subscription_status": "checkout_pending",
        "verification_subscription_id": "sub-old",
        "verification_subscription_application_id": "app-old",
        "verification_subscription_session_id": "cs-new-checkout",
    }
    old_application = {
        "id": "app-old",
        "user_id": "checkout-generation-user",
        "status": "revoked",
        "decided_at": "2026-07-01T00:00:00+00:00",
    }
    old_transaction = {
        "id": "txn-old-checkout-generation",
        "session_id": "cs-old-checkout",
        "user_id": "checkout-generation-user",
        "purpose": "verification_subscription",
        "application_id": "app-old",
        "plan_tier": "verified",
        "billing_interval": "month",
        "subscription_id": "sub-old",
        "subscription_status": "canceled",
        "payment_status": "failed",
    }
    fake_db = make_db(users=[user], applications=[old_application], transactions=[old_transaction])
    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "STRIPE_API_KEY", "")
    monkeypatch.setattr(server, "sync_account_verification_to_artist_profiles", AsyncMock())

    asyncio.run(server.sync_verification_subscription_from_stripe_event(
        old_transaction,
        event_type="customer.subscription.deleted",
        data_object={"id": "sub-old", "status": "canceled"},
    ))

    stored_user = fake_db.users.docs[0]
    assert stored_user["verification_subscription_status"] == "checkout_pending"
    assert stored_user["verification_subscription_session_id"] == "cs-new-checkout"
    assert stored_user["verification_subscription_id"] == "sub-old"


def test_payment_status_cannot_replay_checkout_over_failed_renewal(monkeypatch):
    user = {
        "_id": "status-user",
        "verification_subscription_plan_tier": "basic",
        "verification_subscription_status": "past_due",
        "verification_subscription_id": "sub-status",
    }
    transaction = {
        "id": "txn-status",
        "session_id": "cs-status",
        "user_id": "status-user",
        "purpose": "verification_subscription",
        "plan_tier": "basic",
        "billing_interval": "month",
        "subscription_id": "sub-status",
        "subscription_status": "past_due",
        "payment_status": "failed",
        "stripe_last_event_id": "evt-failed-renewal",
        "stripe_last_event_created": 200,
    }
    fake_db = make_db(users=[user], transactions=[transaction])
    completed_checkout = SimpleNamespace(
        id="cs-status",
        status="complete",
        payment_status="paid",
        amount_total=149,
        currency="usd",
        payment_intent="pi-status",
        setup_intent=None,
        subscription="sub-status",
    )
    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "STRIPE_API_KEY", "sk_test")
    monkeypatch.setattr(server, "get_current_user", AsyncMock(return_value=user))
    monkeypatch.setattr(server.stripe.checkout.Session, "retrieve", lambda *_args, **_kwargs: completed_checkout)
    monkeypatch.setattr(
        server.stripe.Subscription,
        "retrieve",
        Mock(side_effect=AssertionError("historical Checkout must not re-read or reactivate the subscription")),
    )

    result = asyncio.run(server.check_payment_status("cs-status", SimpleNamespace()))

    assert result["billing_status"] == "past_due"
    assert result["transaction_payment_status"] == "failed"
    assert fake_db.payment_transactions.docs[0]["subscription_status"] == "past_due"
    assert fake_db.users.docs[0]["verification_subscription_status"] == "past_due"
    assert fake_db.payment_transactions.docs[0]["verification_sync_lock_id"] is None


def test_invoice_paid_webhook_bypasses_checkout_session_fulfillment(monkeypatch):
    raw_event = {
        "id": "evt-invoice-paid",
        "created": 200,
        "type": "invoice.paid",
        "data": {
            "object": {
                "id": "in-renewal",
                "status": "paid",
                "subscription": "sub-renewal",
            },
        },
    }

    class FakeRequest:
        headers = {"Stripe-Signature": "signed"}
        base_url = "https://api.therecordbase.test/"

        async def body(self):
            return server.json.dumps(raw_event).encode("utf-8")

    class FakeStripeCheckout:
        async def handle_webhook(self, _body, _signature):
            return SimpleNamespace(
                payment_status="paid",
                metadata={"purpose": "verification_subscription", "user_id": "renewal-user"},
                event_type="invoice.paid",
                session_id="in-renewal",
            )

    raw_sync = AsyncMock(return_value={
        "id": "txn-renewal",
        "purpose": "verification_subscription",
        "user_id": "renewal-user",
    })
    receipt = AsyncMock()
    monkeypatch.setattr(server, "STRIPE_API_KEY", "sk_test")
    monkeypatch.setattr(server, "StripeCheckout", lambda **_kwargs: FakeStripeCheckout())
    monkeypatch.setattr(
        server.stripe.checkout.Session,
        "retrieve",
        Mock(side_effect=AssertionError("invoice events are not Checkout Sessions")),
    )
    monkeypatch.setattr(server, "sync_user_subscription_from_stripe_event", raw_sync)
    monkeypatch.setattr(server, "send_payment_receipt_email_for_transaction", receipt)

    result = asyncio.run(server.stripe_webhook(FakeRequest(), SimpleNamespace()))

    assert result == {"status": "ok"}
    raw_sync.assert_awaited_once_with(raw_event)
    receipt.assert_awaited_once()


def test_application_artist_badge_follows_paid_status_and_restores(monkeypatch):
    user = {
        "_id": "artist-billing-user",
        "verification_status": "verified",
        "verification_type": "blue",
        "verification_source": "verification_subscription",
        "verification_subscription_plan_tier": "verified",
        "verification_subscription_status": "active",
        "verification_subscription_id": "sub-artist-billing",
        "verification_subscription_application_id": "app-artist-billing",
    }
    application = {
        "id": "app-artist-billing",
        "user_id": "artist-billing-user",
        "artist_id": "artist-billing",
        "status": "approved",
        "decided_at": "2026-07-23T00:00:00+00:00",
        "verification_type": "blue",
    }
    transaction = {
        "id": "txn-artist-billing",
        "user_id": "artist-billing-user",
        "purpose": "verification_subscription",
        "application_id": "app-artist-billing",
        "plan_tier": "verified",
        "billing_interval": "month",
        "subscription_id": "sub-artist-billing",
        "subscription_status": "active",
        "payment_status": "paid",
    }
    fake_db = make_db(users=[user], applications=[application], transactions=[transaction])
    fake_db.artist_profiles = MutableCollection([{
        "id": "artist-billing",
        "verification_status": "verified",
        "verification_type": "blue",
        "verified_by_trb": True,
        "verification_source": "verification_application",
        "verification_application_id": "app-artist-billing",
    }])
    fake_db.store_releases = MutableCollection([{
        "id": "release-artist-billing",
        "artist_id": "artist-billing",
        "verified_by_trb": True,
    }])
    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "STRIPE_API_KEY", "")
    monkeypatch.setattr(server, "sync_account_verification_to_artist_profiles", AsyncMock())

    asyncio.run(server.sync_verification_subscription_from_stripe_event(
        transaction,
        event_type="invoice.payment_failed",
        data_object={"id": "in-failed", "status": "open", "subscription": "sub-artist-billing"},
    ))

    assert server.serialize_artist_profile(fake_db.artist_profiles.docs[0])["verified"] is False
    assert fake_db.store_releases.docs[0]["verified_by_trb"] is False

    asyncio.run(server.sync_verification_subscription_from_stripe_event(
        fake_db.payment_transactions.docs[0],
        event_type="invoice.paid",
        data_object={"id": "in-paid", "status": "paid", "subscription": "sub-artist-billing"},
    ))

    assert server.serialize_artist_profile(fake_db.artist_profiles.docs[0])["verified"] is True
    assert fake_db.artist_profiles.docs[0]["verification_application_id"] == "app-artist-billing"
    assert fake_db.store_releases.docs[0]["verified_by_trb"] is True

    asyncio.run(server.sync_verification_subscription_from_stripe_event(
        fake_db.payment_transactions.docs[0],
        event_type="customer.subscription.deleted",
        data_object={"id": "sub-artist-billing", "status": "canceled"},
    ))

    assert server.serialize_artist_profile(fake_db.artist_profiles.docs[0])["verified"] is False
    assert fake_db.store_releases.docs[0]["verified_by_trb"] is False


@pytest.mark.parametrize(
    ("replacement_source", "replacement_application_id"),
    [
        ("verification_application", "newer-app"),
        ("manual_admin", None),
    ],
)
def test_old_paid_application_cannot_change_replacement_artist_badge(
    monkeypatch,
    replacement_source,
    replacement_application_id,
):
    application = {
        "id": "old-app",
        "artist_id": "replacement-artist",
    }
    fake_db = make_db(applications=[application])
    fake_db.artist_profiles = MutableCollection([{
        "id": "replacement-artist",
        "verification_status": "verified",
        "verification_type": "blue",
        "verified_by_trb": True,
        "verification_source": replacement_source,
        "verification_application_id": replacement_application_id,
    }])
    fake_db.store_releases = MutableCollection([{
        "id": "replacement-release",
        "artist_id": "replacement-artist",
        "verified_by_trb": True,
    }])
    monkeypatch.setattr(server, "db", fake_db)

    asyncio.run(server.sync_verification_application_artist_badge(
        application,
        verified=False,
        now="2026-07-23T12:00:00+00:00",
    ))

    assert fake_db.artist_profiles.docs[0]["verification_status"] == "verified"
    assert fake_db.artist_profiles.docs[0]["verification_source"] == replacement_source
    assert fake_db.store_releases.docs[0]["verified_by_trb"] is True

    asyncio.run(server.sync_verification_application_artist_badge(
        application,
        verified=True,
        now="2026-07-23T13:00:00+00:00",
    ))

    assert fake_db.artist_profiles.docs[0]["verification_status"] == "verified"
    assert fake_db.artist_profiles.docs[0]["verification_source"] == replacement_source
    assert fake_db.artist_profiles.docs[0]["verification_application_id"] == replacement_application_id
    assert fake_db.store_releases.docs[0]["verified_by_trb"] is True


def test_past_due_membership_can_be_canceled_immediately(monkeypatch):
    user = {
        "_id": "past-due-user",
        "email": "pastdue@example.com",
        "verification_status": "verified",
        "verification_type": "blue",
        "verification_source": "verification_subscription",
        "verification_subscription_plan_tier": "verified",
        "verification_subscription_billing_interval": "month",
        "verification_subscription_status": "past_due",
        "verification_subscription_id": "sub_past_due",
        "verification_subscription_application_id": "app-past-due",
    }
    transaction = {
        "id": "txn-past-due",
        "user_id": "past-due-user",
        "purpose": "verification_subscription",
        "application_id": "app-past-due",
        "subscription_id": "sub_past_due",
        "subscription_status": "past_due",
    }
    application = {"id": "app-past-due", "status": "approved_pending_activation", "billing_status": "past_due"}
    fake_db = make_db(users=[user], applications=[application], transactions=[transaction])
    cancel = Mock(return_value=SimpleNamespace(id="sub_past_due", status="canceled"))
    modify = Mock(side_effect=AssertionError("past-due membership must cancel immediately"))
    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "STRIPE_API_KEY", "sk_test")
    monkeypatch.setattr(server, "get_current_user", AsyncMock(return_value=dict(user)))
    monkeypatch.setattr(server.stripe.Subscription, "cancel", cancel)
    monkeypatch.setattr(server.stripe.Subscription, "modify", modify)
    sync_profiles = AsyncMock()
    monkeypatch.setattr(server, "sync_account_verification_to_artist_profiles", sync_profiles)

    result = asyncio.run(server.cancel_verification_subscription(
        server.VerificationSubscriptionCancel(reason="Stop payment retries."),
        SimpleNamespace(),
    ))

    cancel.assert_called_once_with("sub_past_due")
    modify.assert_not_called()
    assert result["billing_status"] == "canceled"
    assert result["cancellation_mode"] == "immediate"
    assert fake_db.users.docs[0]["verification_status"] == "unverified"
    assert fake_db.payment_transactions.docs[0]["subscription_status"] == "canceled"
    assert fake_db.verification_applications.docs[0]["status"] == "revoked"
    sync_profiles.assert_awaited_once()


def test_canceling_membership_is_idempotent_without_another_stripe_call(monkeypatch):
    user = {
        "_id": "canceling-user",
        "verification_subscription_plan_tier": "basic",
        "verification_subscription_billing_interval": "month",
        "verification_subscription_status": "canceling",
        "verification_subscription_current_period_end": "2026-08-23T00:00:00+00:00",
    }
    modify = Mock(side_effect=AssertionError("already-canceling status must be idempotent"))
    cancel = Mock(side_effect=AssertionError("already-canceling status must be idempotent"))
    monkeypatch.setattr(server, "get_current_user", AsyncMock(return_value=user))
    monkeypatch.setattr(server.stripe.Subscription, "modify", modify)
    monkeypatch.setattr(server.stripe.Subscription, "cancel", cancel)

    result = asyncio.run(server.cancel_verification_subscription(
        server.VerificationSubscriptionCancel(),
        SimpleNamespace(),
    ))
    assert result["billing_status"] == "canceling"
    assert result["cancellation_mode"] == "period_end"
    modify.assert_not_called()
    cancel.assert_not_called()


def test_stripe_cancel_failure_does_not_mutate_local_membership(monkeypatch):
    user = {
        "_id": "active-user",
        "email": "active@example.com",
        "verification_subscription_plan_tier": "basic",
        "verification_subscription_billing_interval": "month",
        "verification_subscription_status": "active",
        "verification_subscription_id": "sub_active",
    }
    transaction = {
        "id": "txn-active",
        "user_id": "active-user",
        "purpose": "verification_subscription",
        "subscription_id": "sub_active",
        "subscription_status": "active",
    }
    fake_db = make_db(users=[user], transactions=[transaction])
    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "STRIPE_API_KEY", "sk_test")
    monkeypatch.setattr(server, "get_current_user", AsyncMock(return_value=dict(user)))
    monkeypatch.setattr(server.stripe.Subscription, "modify", Mock(side_effect=RuntimeError("stripe unavailable")))

    with pytest.raises(server.HTTPException) as exc_info:
        asyncio.run(server.cancel_verification_subscription(
            server.VerificationSubscriptionCancel(reason="Cancel renewal."),
            SimpleNamespace(),
        ))
    assert exc_info.value.status_code == 502
    assert fake_db.users.docs[0] == user
    assert fake_db.payment_transactions.docs[0] == transaction


def test_revocation_cancellation_failure_can_be_retried_to_success(monkeypatch):
    application = {
        "id": "app-retry-revoke",
        "user_id": "user-retry-revoke",
        "plan_tier": "verified",
        "status": "approved",
        "billing_status": "active",
        "verification_type": "blue",
        "stripe_subscription_id": "sub-retry-revoke",
    }
    target = {
        "_id": "user-retry-revoke",
        "role": "artist",
        "verification_status": "verified",
        "verification_type": "blue",
        "verification_source": "verification_subscription",
        "verification_subscription_status": "active",
        "verification_subscription_id": "sub-retry-revoke",
        "verification_subscription_application_id": "app-retry-revoke",
    }
    transaction = {
        "id": "txn-retry-revoke",
        "user_id": "user-retry-revoke",
        "purpose": "verification_subscription",
        "application_id": "app-retry-revoke",
        "subscription_id": "sub-retry-revoke",
        "subscription_status": "active",
    }
    fake_db = make_db(users=[target], applications=[application], transactions=[transaction])
    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "STRIPE_API_KEY", "sk_test")
    monkeypatch.setattr(server, "get_current_user", AsyncMock(return_value={"_id": "owner-1", "role": "owner"}))
    monkeypatch.setattr(server, "log_audit_event", AsyncMock())
    monkeypatch.setattr(server, "sync_account_verification_to_artist_profiles", AsyncMock())
    modify = Mock(side_effect=AssertionError("revocation retries must cancel immediately"))
    cancel = Mock(side_effect=[
        RuntimeError("temporary Stripe outage"),
        SimpleNamespace(id="sub-retry-revoke", status="canceled"),
    ])
    monkeypatch.setattr(server.stripe.Subscription, "modify", modify)
    monkeypatch.setattr(server.stripe.Subscription, "cancel", cancel)
    monkeypatch.setattr(
        server.stripe.Subscription,
        "retrieve",
        Mock(return_value=SimpleNamespace(
            id="sub-retry-revoke",
            status="active",
            cancel_at_period_end=False,
        )),
    )

    with pytest.raises(server.HTTPException) as first_exc:
        asyncio.run(server.review_admin_verification_application(
            "app-retry-revoke",
            server.VerificationApplicationReviewUpdate(status="revoked", reason="Identity no longer controlled."),
            SimpleNamespace(),
        ))
    assert first_exc.value.status_code == 502
    assert fake_db.verification_applications.docs[0]["status"] == "revocation_pending_cancellation"
    assert fake_db.users.docs[0]["verification_subscription_status"] == "cancellation_failed"

    result = asyncio.run(server.review_admin_verification_application(
        "app-retry-revoke",
        server.VerificationApplicationReviewUpdate(status="revoked", reason="Retry Stripe cancellation."),
        SimpleNamespace(),
    ))
    assert result["application"]["status"] == "revoked"
    assert result["revocation"]["billing_status"] == "canceled"
    assert result["revocation"]["cancellation_mode"] == "immediate"
    modify.assert_not_called()
    assert cancel.call_count == 2


def test_shared_reservation_blocks_overlapping_basic_and_badge_creation(monkeypatch):
    user = {"_id": "user-lock", "email": "lock@example.com"}
    fake_db = make_db(users=[user])
    monkeypatch.setattr(server, "db", fake_db)

    first = asyncio.run(server.acquire_verification_flow_reservation(user, "basic_checkout"))
    with pytest.raises(server.HTTPException) as exc_info:
        asyncio.run(server.acquire_verification_flow_reservation(user, "badge_application"))
    assert exc_info.value.status_code == 409

    asyncio.run(server.release_verification_flow_reservation(user, first))
    second = asyncio.run(server.acquire_verification_flow_reservation(user, "badge_application"))
    assert second != first


def test_legacy_store_badge_routes_reject_non_owner_before_mutation(monkeypatch):
    monkeypatch.setattr(server, "get_current_user", AsyncMock(return_value={"_id": "admin-1", "role": "admin"}))
    monkeypatch.setattr(server, "require_admin_panel_access", lambda *_args, **_kwargs: None)

    with pytest.raises(server.HTTPException) as artist_exc:
        asyncio.run(server.admin_store_update_artist_badge(
            "artist-1",
            server.AdminStoreArtistBadgeUpdate(verified=True, reason="Manual badge."),
            SimpleNamespace(),
        ))
    assert artist_exc.value.status_code == 403

    with pytest.raises(server.HTTPException) as account_exc:
        asyncio.run(server.admin_store_update_account_verification(
            "user-1",
            server.VerificationStatusUpdate(status="verified", verification_type="blue"),
            SimpleNamespace(),
        ))
    assert account_exc.value.status_code == 403


def test_paid_member_post_limit_is_enforced_at_publish_boundary(monkeypatch):
    free_user = {"_id": "free-user", "email": "free@example.com", "role": "artist"}
    monkeypatch.setattr(server, "get_current_user", AsyncMock(return_value=free_user))

    with pytest.raises(server.HTTPException) as exc_info:
        asyncio.run(server.create_social_post(server.SocialPostCreate(body="x" * 281), SimpleNamespace()))
    assert exc_info.value.status_code == 422
    assert "280" in exc_info.value.detail

    member = {
        "_id": "member-user",
        "email": "member@example.com",
        "role": "artist",
        "verification_subscription_plan_tier": "basic",
        "verification_subscription_status": "canceling",
        "verification_subscription_current_period_end": (
            datetime.now(timezone.utc) + timedelta(days=10)
        ).isoformat(),
    }
    fake_db = make_db(users=[member])
    fake_db.social_posts = MutableCollection([])
    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "get_current_user", AsyncMock(return_value=member))
    monkeypatch.setattr(server, "evaluate_social_auto_moderation", AsyncMock(return_value={"matched": False, "enabled": True}))
    monkeypatch.setattr(server, "record_social_auto_moderation_event", AsyncMock())
    monkeypatch.setattr(server, "log_activity_event", AsyncMock())
    monkeypatch.setattr(server, "serialize_social_post", AsyncMock(side_effect=lambda post, _viewer: post))

    result = asyncio.run(server.create_social_post(server.SocialPostCreate(body="x" * 1000), SimpleNamespace()))
    assert result["published"] is True
    assert len(result["post"]["body"]) == 1000
    assert len(fake_db.social_posts.docs[0]["body"]) == 1000


def test_existing_official_badge_blocks_new_applications_and_legacy_overwrite(monkeypatch):
    official_user = {
        "_id": "official-user",
        "email": "official@example.com",
        "role": "artist",
        "verification_status": "verified",
        "verification_type": "gray",
        "verification_source": "official_record_base",
    }
    get_artist = AsyncMock(side_effect=AssertionError("verified account must be rejected before profile mutation"))
    monkeypatch.setattr(server, "get_current_user", AsyncMock(return_value=official_user))
    monkeypatch.setattr(server, "get_or_create_my_artist_profile", get_artist)

    with pytest.raises(server.HTTPException) as legacy_exc:
        asyncio.run(server.request_my_artist_profile_verification(
            server.ArtistProfileVerificationRequest(evidence_summary="Official account ownership evidence."),
            SimpleNamespace(),
        ))
    assert legacy_exc.value.status_code == 409
    get_artist.assert_not_awaited()

    with pytest.raises(server.HTTPException) as basewire_exc:
        asyncio.run(server.apply_for_verification(
            server.VerificationApplicationCreate(
                plan="verified",
                origin_url="https://therecordbase.com",
                evidence_summary="Official account ownership evidence.",
            ),
            SimpleNamespace(),
        ))
    assert basewire_exc.value.status_code == 409

    application = {
        "id": "legacy-race",
        "user_id": "official-user",
        "artist_id": "artist-1",
        "plan_tier": "legacy_entitled",
        "verification_type": "blue",
        "status": "pending",
    }
    fake_db = make_db(users=[official_user], applications=[application])
    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "get_current_user", AsyncMock(return_value={"_id": "owner-1", "role": "owner"}))
    monkeypatch.setattr(server, "log_audit_event", AsyncMock())
    sync_profiles = AsyncMock()
    monkeypatch.setattr(server, "sync_account_verification_to_artist_profiles", sync_profiles)

    result = asyncio.run(server.review_admin_verification_application(
        "legacy-race",
        server.VerificationApplicationReviewUpdate(status="approved"),
        SimpleNamespace(),
    ))
    assert result["activation"]["preserved_existing_badge"] is True
    assert fake_db.users.docs[0]["verification_type"] == "gray"
    assert fake_db.users.docs[0]["verification_source"] == "official_record_base"
    sync_profiles.assert_not_awaited()


def test_social_artist_badge_comes_from_linked_account_not_listener_milestone():
    artist = {
        "id": "artist-1",
        "owner_user_id": "user-1",
        "verified_by_trb": True,
        "verification_status": "verified",
        "verification_type": "blue",
    }
    unverified_owner = {"_id": "user-1", "verification_status": "unverified"}
    verified, verification_type = server.get_social_artist_account_verification(artist, {"user-1": unverified_owner})
    assert verified is False
    assert verification_type is None

    verified_owner = {
        "_id": "user-1",
        "verification_status": "verified",
        "verification_type": "gold",
        "verification_source": "manual_admin",
    }
    verified, verification_type = server.get_social_artist_account_verification(artist, {"user-1": verified_owner})
    assert verified is True
    assert verification_type == "gold"


def test_canceling_benefits_expire_even_if_deleted_webhook_is_missed():
    user = {
        "verification_status": "verified",
        "verification_type": "blue",
        "verification_source": "verification_subscription",
        "verification_subscription_plan_tier": "verified",
        "verification_subscription_status": "canceling",
        "verification_subscription_current_period_end": (
            datetime.now(timezone.utc) - timedelta(minutes=1)
        ).isoformat(),
    }
    assert server.get_social_post_character_limit(user) == 280
    assert server.get_verification_subscription_summary(user)["active"] is False
    assert server.user_is_verified(user) is False


def test_stale_approval_processing_lease_can_be_recovered(monkeypatch):
    application = {
        "id": "app-stale-approval",
        "user_id": "user-stale-approval",
        "plan_tier": "legacy_entitled",
        "status": "approval_processing",
        "approval_processing_expires_at": (datetime.now(timezone.utc) - timedelta(minutes=1)).isoformat(),
        "verification_type": "blue",
    }
    target = {"_id": "user-stale-approval", "role": "artist", "verification_status": "unverified"}
    fake_db = make_db(users=[target], applications=[application])
    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "get_current_user", AsyncMock(return_value={"_id": "owner-1", "role": "owner"}))
    monkeypatch.setattr(server, "sync_account_verification_to_artist_profiles", AsyncMock())
    monkeypatch.setattr(server, "log_audit_event", AsyncMock())

    result = asyncio.run(server.review_admin_verification_application(
        "app-stale-approval",
        server.VerificationApplicationReviewUpdate(status="approved", reason="Recover stale approval."),
        SimpleNamespace(),
    ))
    assert result["application"]["status"] == "approved"
    assert fake_db.users.docs[0]["verification_status"] == "verified"


def test_direct_paid_badge_update_preserves_subscription_source_and_later_expires(monkeypatch):
    target = {
        "_id": "paid-label",
        "email": "label@example.com",
        "role": "label_owner",
        "label_name": "Paid Label",
        "verification_status": "verified",
        "verification_type": "blue",
        "verification_source": "verification_subscription",
        "verification_subscription_plan_tier": "verified_plus",
        "verification_subscription_billing_interval": "month",
        "verification_subscription_status": "active",
        "verification_subscription_id": "sub_paid_label",
        "verification_subscription_application_id": "app-paid-label",
    }
    application = {
        "id": "app-paid-label",
        "user_id": "paid-label",
        "status": "approved",
        "decided_at": "2026-07-23T00:00:00+00:00",
        "verification_type": "blue",
    }
    transaction = {
        "id": "txn-paid-label",
        "user_id": "paid-label",
        "purpose": "verification_subscription",
        "application_id": "app-paid-label",
        "plan_tier": "verified_plus",
        "billing_interval": "month",
        "subscription_id": "sub_paid_label",
        "subscription_status": "active",
        "payment_status": "paid",
    }
    fake_db = make_db(users=[target], applications=[application], transactions=[transaction])
    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "get_current_user", AsyncMock(return_value={"_id": "owner-1", "role": "owner"}))
    monkeypatch.setattr(server, "log_audit_event", AsyncMock())
    sync_profiles = AsyncMock()
    monkeypatch.setattr(server, "sync_account_verification_to_artist_profiles", sync_profiles)

    result = asyncio.run(server.update_admin_user_verification_status(
        "paid-label",
        server.VerificationStatusUpdate(status="verified", verification_type="gold", reason="Organization badge approved."),
        SimpleNamespace(),
    ))

    assert result["verification_type"] == "gold"
    assert fake_db.users.docs[0]["verification_source"] == "verification_subscription"
    assert fake_db.verification_applications.docs[0]["verification_type"] == "gold"

    asyncio.run(server.sync_verification_subscription_from_stripe_event(
        fake_db.payment_transactions.docs[0],
        event_type="customer.subscription.deleted",
        data_object={"id": "sub_paid_label", "status": "canceled"},
    ))
    assert fake_db.users.docs[0]["verification_status"] == "unverified"
    assert fake_db.users.docs[0]["verification_type"] is None


def test_invoice_paid_does_not_overwrite_official_badge(monkeypatch):
    user = {
        "_id": "official-paid",
        "verification_status": "verified",
        "verification_type": "gray",
        "verification_source": "official_record_base",
        "verification_subscription_plan_tier": "verified",
        "verification_subscription_status": "past_due",
        "verification_subscription_id": "sub_official",
    }
    application = {
        "id": "app-official",
        "status": "approved",
        "decided_at": "2026-07-23T00:00:00+00:00",
        "verification_type": "blue",
    }
    transaction = {
        "id": "txn-official",
        "user_id": "official-paid",
        "purpose": "verification_subscription",
        "application_id": "app-official",
        "plan_tier": "verified",
        "billing_interval": "month",
        "subscription_id": "sub_official",
        "subscription_status": "past_due",
        "payment_status": "failed",
    }
    fake_db = make_db(users=[user], applications=[application], transactions=[transaction])
    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "sync_account_verification_to_artist_profiles", AsyncMock())

    asyncio.run(server.sync_verification_subscription_from_stripe_event(
        transaction,
        event_type="invoice.paid",
        data_object={"id": "in_official", "status": "paid", "subscription": "sub_official"},
    ))

    assert fake_db.users.docs[0]["verification_type"] == "gray"
    assert fake_db.users.docs[0]["verification_source"] == "official_record_base"
    assert fake_db.users.docs[0]["verification_subscription_status"] == "active"


def test_non_owner_cannot_enable_included_verification_eligibility(monkeypatch):
    monkeypatch.setattr(server, "get_current_user", AsyncMock(return_value={"_id": "admin-1", "role": "admin"}))
    monkeypatch.setattr(server, "require_admin_panel_access", lambda *_args, **_kwargs: None)

    with pytest.raises(server.HTTPException) as exc_info:
        asyncio.run(server.update_admin_user_verification_eligibility(
            "user-1",
            server.VerificationEligibilityUpdate(verification_eligible_override=True, reason="Manual eligibility."),
            SimpleNamespace(),
        ))
    assert exc_info.value.status_code == 403


def test_basewire_routes_are_exposed_in_openapi():
    paths = server.app.openapi()["paths"]
    expected = {
        "/api/verification/plans": "get",
        "/api/verification/subscribe": "post",
        "/api/verification/apply": "post",
        "/api/verification/applications/{application_id}/payment-setup": "post",
        "/api/verification/subscription/cancel": "post",
        "/api/social/me/access": "get",
        "/api/social/me/warnings/acknowledge": "post",
    }
    for path, method in expected.items():
        assert method in paths[path]


def test_admin_social_warning_suspend_ban_and_restore_are_social_only(monkeypatch):
    user_id = server.ObjectId()
    user = {
        "_id": user_id,
        "email": "artist@example.com",
        "name": "Test Artist",
        "role": "artist",
    }
    fake_db = make_db(users=[user])
    admin = {"_id": server.ObjectId(), "email": "moderator@example.com", "role": "owner"}
    restriction_email = AsyncMock()
    monkeypatch.setattr(server, "db", fake_db)
    monkeypatch.setattr(server, "get_current_user", AsyncMock(return_value=admin))
    monkeypatch.setattr(server, "require_admin_panel_access", lambda *_args, **_kwargs: None)
    monkeypatch.setattr(server, "log_audit_event", AsyncMock())
    monkeypatch.setattr(server, "send_trb_today_restriction_email", restriction_email)

    warned = asyncio.run(server.update_admin_social_user_restriction(
        str(user_id),
        server.SocialUserRestrictionUpdate(action="warn", reason="Please stop posting spam."),
        SimpleNamespace(),
    ))
    assert warned["user"]["social_warning_count"] == 1
    assert warned["user"]["social_warning"]["reason"] == "Please stop posting spam."
    assert server.get_active_social_suspension(fake_db.users.docs[0]) is None
    with pytest.raises(server.HTTPException) as exc_info:
        server.require_social_not_suspended(fake_db.users.docs[0], "create posts")
    assert exc_info.value.status_code == 428

    monkeypatch.setattr(server, "get_current_user", AsyncMock(return_value=fake_db.users.docs[0]))
    acknowledged = asyncio.run(server.acknowledge_my_social_warning(SimpleNamespace()))
    assert acknowledged["social_warning"] is None
    assert server.get_pending_social_warning(fake_db.users.docs[0]) is None
    server.require_social_not_suspended(fake_db.users.docs[0], "create posts")
    monkeypatch.setattr(server, "get_current_user", AsyncMock(return_value=admin))

    suspended = asyncio.run(server.update_admin_social_user_restriction(
        str(user_id),
        server.SocialUserRestrictionUpdate(action="suspend", duration_days=7, reason="Repeated spam."),
        SimpleNamespace(),
    ))
    assert suspended["user"]["social_suspension"]["type"] == "suspension"
    assert suspended["user"]["social_suspension"]["suspended_until"]
    assert fake_db.users.docs[0].get("banned_at") is None
    with pytest.raises(server.HTTPException) as exc_info:
        server.require_social_not_suspended(fake_db.users.docs[0], "create posts")
    assert exc_info.value.status_code == 423

    banned = asyncio.run(server.update_admin_social_user_restriction(
        str(user_id),
        server.SocialUserRestrictionUpdate(action="ban", reason="Persistent abuse after suspension."),
        SimpleNamespace(),
    ))
    assert banned["user"]["social_suspension"]["type"] == "ban"
    assert fake_db.users.docs[0]["social_banned_at"]
    assert fake_db.users.docs[0].get("banned_at") is None

    restored = asyncio.run(server.update_admin_social_user_restriction(
        str(user_id),
        server.SocialUserRestrictionUpdate(action="clear", reason="Appeal approved."),
        SimpleNamespace(),
    ))
    assert restored["user"]["social_suspension"] is None
    assert fake_db.users.docs[0].get("social_banned_at") is None
    assert fake_db.users.docs[0].get("banned_at") is None
    assert [call.kwargs["event"] for call in restriction_email.await_args_list] == [
        "warned",
        "suspended",
        "banned",
        "restored",
    ]


def test_social_restriction_email_explains_main_account_is_unchanged(monkeypatch):
    send_event = AsyncMock(return_value={"sent": True})
    monkeypatch.setattr(server, "send_trb_today_event_email", send_event)

    asyncio.run(server.send_trb_today_restriction_email(
        target={"email": "artist@example.com"},
        event="banned",
        reason="Repeated threats.",
    ))

    body = send_event.await_args.kwargs["body"]
    assert "applies only to TRB Today" in body
    assert "main Record Base account" in body
    assert "distribution" in body
