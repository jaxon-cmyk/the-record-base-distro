import asyncio
import importlib
import os
from types import SimpleNamespace

import pytest
from fastapi import HTTPException
from pydantic import ValidationError


os.environ.setdefault("MONGO_URL", "mongodb://localhost:27017")
os.environ.setdefault("DB_NAME", "test_db")
os.environ.setdefault("JWT_SECRET", "test-secret")

server = importlib.import_module("backend.server")


class FakeArtistProfiles:
    def __init__(self, count, docs=None):
        self.count = count
        self.docs = list(docs) if docs is not None else [
            {"name": f"Artist {index}", "key": f"artist {index}"}
            for index in range(count)
        ]

    async def count_documents(self, _query):
        return self.count

    def find(self, *_args, **_kwargs):
        return FakeCursor(self.docs)


class FakeAffiliatePages:
    async def find_one(self, *_args, **_kwargs):
        return None


class FakePaymentTransactions:
    def __init__(self):
        self.inserted = []

    async def insert_one(self, doc):
        self.inserted.append(dict(doc))
        return SimpleNamespace(inserted_id=doc["id"])


class FakeUpdateCollection:
    def __init__(self, docs):
        self.docs = [dict(doc) for doc in docs]

    async def update_one(self, query, update):
        for doc in self.docs:
            if all(str(doc.get(key)) == str(value) for key, value in query.items()):
                doc.update(update.get("$set", {}))
                return SimpleNamespace(matched_count=1, modified_count=1)
        return SimpleNamespace(matched_count=0, modified_count=0)


class FakeCursor:
    def __init__(self, docs):
        self.docs = list(docs)

    async def to_list(self, _limit):
        return list(self.docs)


class FakeReleases:
    def __init__(self, docs=None):
        self.docs = list(docs or [])

    def find(self, *_args, **_kwargs):
        return FakeCursor(self.docs)


class FakeGiveawayPaymentTransactions(FakePaymentTransactions):
    def __init__(self, docs=None):
        super().__init__()
        self.docs = list(docs or [])

    async def find_one(self, *_args, **_kwargs):
        return None

    def find(self, *_args, **_kwargs):
        return FakeCursor(self.docs)


class FakeGiveawayMetrics:
    def __init__(self):
        self.updated = []

    async def find_one(self, *_args, **_kwargs):
        return None

    async def update_one(self, query, update, **kwargs):
        self.updated.append((query, update, kwargs))
        return SimpleNamespace(matched_count=1, modified_count=1)


class FakeUsers:
    def __init__(self):
        self.updated = []

    async def update_one(self, query, update):
        self.updated.append((query, update))
        return SimpleNamespace(matched_count=1, modified_count=1)


class FakeCheckoutRequest:
    def __init__(self, payload):
        self.payload = payload

    async def json(self):
        return dict(self.payload)


def test_new_plan_price_ids_and_legacy_configs_are_available():
    assert server.get_paid_plan_config("musician")["price_id"] == "price_1TbpB1FsKFZProJ1Allixg6F"
    assert server.get_paid_plan_config("musician")["product_id"] == "prod_Ub1Dbwz9DJDCun"
    assert server.PLAN_CATALOG["trb_core"]["price"] == "Paid program"
    assert server.PLAN_CATALOG["trb_grow"]["price"] == "Paid program"
    assert server.PLAN_CATALOG["trb_select"]["price"] == "Paid program"
    assert "amount_cents" not in server.PLAN_CATALOG["trb_core"]
    assert "price_id" not in server.PLAN_CATALOG["trb_core"]
    with pytest.raises(HTTPException) as exc_info:
        server.get_paid_plan_config("trb_core")
    assert exc_info.value.status_code == 400
    assert server.get_paid_plan_config("musician_pro")["price_id"] == "price_1TbpBhFsKFZProJ1e5vM9yik"
    assert server.get_paid_plan_config("musician_pro")["product_id"] == "prod_Ub1Enm68CLkCr3"
    assert server.get_paid_plan_config("label")["price_id"] == "price_1TbpCvFsKFZProJ187vquy9F"
    assert server.get_paid_plan_config("label")["product_id"] == "prod_Ub1Fsv11MgGm24"
    assert server.get_paid_plan_config("label")["amount_cents"] == 3099
    assert server.get_paid_plan_config("api_portal")["price_id"] == "price_1TbpDQFsKFZProJ1dXnYX74K"
    assert server.get_paid_plan_config("api_portal")["product_id"] == "prod_Ub1FP0tFAElUiH"
    assert server.get_paid_plan_config("api_portal")["amount_cents"] == 3099
    assert server.get_paid_plan_config("enterprise")["price_id"]
    assert server.get_paid_plan_config("manager")["legacy"] is True
    assert server.get_paid_plan_config("growth")["legacy"] is True


def test_plan_compliance_rules_match_new_catalog():
    artist_rules = server.get_plan_compliance_rules("artist")
    assert artist_rules["royalty_split"] == 90
    assert artist_rules["artist_limit"] == 1
    assert artist_rules["distribution_target"] == "limited"
    assert artist_rules["custom_pline_cline"] is False

    musician_rules = server.get_plan_compliance_rules("musician")
    assert musician_rules["royalty_split"] == 100
    assert musician_rules["artist_limit"] == 1
    assert musician_rules["distribution_target"] == "all_stores"
    assert musician_rules["custom_pline_cline"] is False

    trb_core_rules = server.get_plan_compliance_rules("trb_core")
    assert trb_core_rules["royalty_split"] == 100
    assert trb_core_rules["artist_limit"] is None
    assert trb_core_rules["distribution_target"] == "all_stores"
    assert trb_core_rules["custom_pline_cline"] is True

    trb_select_rules = server.get_plan_compliance_rules("trb_select")
    assert trb_select_rules["artist_limit"] is None
    assert trb_select_rules["custom_pline_cline"] is True

    musician_pro_rules = server.get_plan_compliance_rules("musician_pro")
    assert musician_pro_rules["artist_limit"] == 5
    assert musician_pro_rules["custom_pline_cline"] is True

    api_rules = server.get_plan_compliance_rules("api_portal")
    assert api_rules["royalty_split"] == 100
    assert api_rules["artist_limit"] == 5
    assert api_rules["distribution_target"] == "api_ingestion"
    assert api_rules["custom_pline_cline"] is True

    label_rules = server.get_plan_compliance_rules("label")
    assert label_rules["artist_limit"] is None
    assert label_rules["royalty_split"] == 100


def test_roster_limits_block_artist_and_musician_after_one_profile(monkeypatch):
    monkeypatch.setattr(server, "db", SimpleNamespace(artist_profiles=FakeArtistProfiles(1)))

    for plan in ("artist", "musician"):
        user = {"_id": "user-1", "role": "artist", "plan": plan, "active_paid_plan": plan}
        with pytest.raises(HTTPException) as exc_info:
            asyncio.run(server.enforce_artist_roster_limit(user, additional_count=1))
        assert exc_info.value.status_code == 403


def test_artist_slots_combine_saved_profiles_and_release_primary_artists(monkeypatch):
    user = {"_id": "user-1", "role": "artist", "plan": "musician", "active_paid_plan": "musician", "has_paid_subscription": True}
    monkeypatch.setattr(server, "db", SimpleNamespace(
        artist_profiles=FakeArtistProfiles(1, [{"name": "Jaxon West", "key": "jaxon west"}]),
        releases=FakeReleases([{ "id": "release-1", "primary_artists_full": [{"name": "Jaxon West"}] }]),
    ))

    # The profile and release share the one slot.
    asyncio.run(server.enforce_artist_roster_limit(user, artist_names=[{"name": "Jaxon West"}]))

    with pytest.raises(HTTPException) as exc_info:
        asyncio.run(server.enforce_artist_roster_limit(user, artist_names=[{"name": "New Primary Artist"}]))
    assert exc_info.value.status_code == 403
    assert "Featured artists do not" in exc_info.value.detail


def test_artist_slot_update_can_replace_its_primary_artist(monkeypatch):
    user = {"_id": "user-1", "role": "artist", "plan": "musician", "active_paid_plan": "musician", "has_paid_subscription": True}
    monkeypatch.setattr(server, "db", SimpleNamespace(
        artist_profiles=FakeArtistProfiles(0),
        releases=FakeReleases([{ "id": "release-1", "primary_artists_full": [{"name": "Old Artist"}] }]),
    ))

    asyncio.run(server.enforce_artist_roster_limit(
        user,
        artist_names=[{"name": "Replacement Artist"}],
        exclude_release_id="release-1",
    ))


def test_trb_select_program_plans_have_unlimited_roster(monkeypatch):
    monkeypatch.setattr(server, "db", SimpleNamespace(artist_profiles=FakeArtistProfiles(25)))

    for plan in ("trb_core", "trb_grow", "trb_select"):
        user = {"_id": "user-1", "role": "artist", "plan": plan, "active_paid_plan": plan}
        assert asyncio.run(server.enforce_artist_roster_limit(user, additional_count=1)) is None


def test_roster_limits_do_not_use_unpaid_selected_paid_plan(monkeypatch):
    monkeypatch.setattr(server, "db", SimpleNamespace(artist_profiles=FakeArtistProfiles(1)))

    for plan in ("musician_pro", "label", "api_portal"):
        user = {
            "_id": "user-1",
            "role": "artist",
            "plan": plan,
            "active_paid_plan": None,
            "has_paid_subscription": False,
        }
        with pytest.raises(HTTPException) as exc_info:
            asyncio.run(server.enforce_artist_roster_limit(user, additional_count=1))
        assert exc_info.value.status_code == 403


def test_roster_limits_allow_musician_pro_until_five_profiles(monkeypatch):
    user = {
        "_id": "user-1",
        "role": "artist",
        "plan": "musician_pro",
        "active_paid_plan": "musician_pro",
        "has_paid_subscription": True,
    }

    monkeypatch.setattr(server, "db", SimpleNamespace(artist_profiles=FakeArtistProfiles(4)))
    asyncio.run(server.enforce_artist_roster_limit(user, additional_count=1))

    monkeypatch.setattr(server, "db", SimpleNamespace(artist_profiles=FakeArtistProfiles(5)))
    with pytest.raises(HTTPException) as exc_info:
        asyncio.run(server.enforce_artist_roster_limit(user, additional_count=1))
    assert exc_info.value.status_code == 403


def test_roster_limits_allow_active_label_and_label_team_members(monkeypatch):
    monkeypatch.setattr(server, "db", SimpleNamespace(artist_profiles=FakeArtistProfiles(25)))

    active_label_user = {
        "_id": "user-1",
        "role": "artist",
        "plan": "label",
        "active_paid_plan": "label",
        "has_paid_subscription": True,
    }
    team_artist_user = {
        "_id": "user-2",
        "role": "artist",
        "team_id": "team-1",
        "plan": "artist",
    }

    asyncio.run(server.enforce_artist_roster_limit(active_label_user, additional_count=1))
    asyncio.run(server.enforce_artist_roster_limit(team_artist_user, additional_count=1))


def test_branding_access_forced_for_artist_and_musician_allowed_pro_plus():
    assert server.has_branding_access({"role": "artist", "plan": "artist"}) is False
    assert server.has_branding_access({
        "role": "artist",
        "plan": "musician",
        "active_paid_plan": "musician",
        "has_paid_subscription": True,
    }) is False
    assert server.has_branding_access({
        "role": "artist",
        "plan": "trb_core",
        "active_paid_plan": "trb_core",
        "has_paid_subscription": True,
    }) is False
    assert server.get_release_brand_name({
        "role": "artist",
        "plan": "trb_core",
        "active_paid_plan": "trb_core",
        "has_paid_subscription": True,
        "label_name": "Ignored Label",
    }) == "The Record Base"
    assert server.has_branding_access({
        "role": "artist",
        "plan": "musician_pro",
        "active_paid_plan": "musician_pro",
        "has_paid_subscription": True,
    }) is True
    assert server.has_branding_access({
        "role": "artist",
        "plan": "api_portal",
        "active_paid_plan": "api_portal",
        "has_paid_subscription": True,
    }) is True


def test_api_portal_checkout_uses_new_price_and_legacy_checkout_is_hidden(monkeypatch):
    captured = {}
    transactions = FakePaymentTransactions()

    async def fake_current_user(_request):
        return {"_id": "user-1", "role": "artist", "email": "artist@example.com", "plan": "artist"}

    async def fake_active_paid_subscription(_user):
        return None

    def fake_create(**kwargs):
        captured.update(kwargs)
        return SimpleNamespace(id="cs_test", url="https://checkout.stripe.test/session")

    monkeypatch.setattr(server, "STRIPE_API_KEY", "sk_test")
    monkeypatch.setattr(server.stripe.checkout.Session, "create", fake_create)
    monkeypatch.setattr(server, "get_current_user", fake_current_user)
    monkeypatch.setattr(server, "get_active_paid_subscription", fake_active_paid_subscription)
    monkeypatch.setattr(server, "db", SimpleNamespace(
        affiliate_pages=FakeAffiliatePages(),
        payment_transactions=transactions,
    ))

    result = asyncio.run(server.create_checkout(FakeCheckoutRequest({
        "origin_url": "https://therecordbase.com",
        "plan": "api_portal",
    })))

    assert result["session_id"] == "cs_test"
    assert captured["mode"] == "subscription"
    assert captured["line_items"][0]["price"] == "price_1TbpDQFsKFZProJ1dXnYX74K"
    assert transactions.inserted[0]["plan"] == "api_portal"
    assert transactions.inserted[0]["price_id"] == "price_1TbpDQFsKFZProJ1dXnYX74K"
    assert transactions.inserted[0]["checkout_amount_cents"] == 3099

    with pytest.raises(HTTPException) as exc_info:
        asyncio.run(server.create_checkout(FakeCheckoutRequest({
            "origin_url": "https://therecordbase.com",
            "plan": "trb_core",
        })))
    assert exc_info.value.status_code == 400

    with pytest.raises(HTTPException) as exc_info:
        asyncio.run(server.create_checkout(FakeCheckoutRequest({
            "origin_url": "https://therecordbase.com",
            "plan": "manager",
        })))
    assert exc_info.value.status_code == 400


def test_trb_select_program_plan_requires_selective_inquiry_for_onboarding(monkeypatch):
    users = FakeUsers()

    async def fake_current_user(_request):
        return {
            "_id": "64f000000000000000000001",
            "role": "artist",
            "email": "artist@example.com",
            "plan": "artist",
            "has_paid_subscription": False,
        }

    monkeypatch.setattr(server, "get_current_user", fake_current_user)
    monkeypatch.setattr(server, "db", SimpleNamespace(users=users))

    with pytest.raises(HTTPException) as exc_info:
        asyncio.run(server.set_plan(server.OnboardingPlan(plan="trb_select"), SimpleNamespace()))
    assert exc_info.value.status_code == 400
    assert "selective" in exc_info.value.detail.lower()
    assert users.updated == []

    with pytest.raises(HTTPException) as exc_info:
        asyncio.run(server.set_plan(server.OnboardingPlan(plan="musician_pro"), SimpleNamespace()))
    assert exc_info.value.status_code == 400


def test_giveaway_checkout_claims_access_without_stripe(monkeypatch):
    transactions = FakeGiveawayPaymentTransactions()
    metrics = FakeGiveawayMetrics()
    users = FakeUsers()

    async def fake_current_user(_request):
        return {
            "_id": "user-1",
            "role": "artist",
            "email": "artist@example.com",
            "plan": "artist",
            "signup_card_check_status": "verified",
            "default_payment_method_id": "pm_test",
        }

    async def fake_active_paid_subscription(_user):
        return None

    def fake_create(**kwargs):
        raise AssertionError("Giveaway checkout should not create a Stripe session")

    monkeypatch.setattr(server, "STRIPE_API_KEY", "")
    monkeypatch.setattr(server.stripe.checkout.Session, "create", fake_create)
    monkeypatch.setattr(server, "get_current_user", fake_current_user)
    monkeypatch.setattr(server, "get_active_paid_subscription", fake_active_paid_subscription)
    monkeypatch.setattr(server, "db", SimpleNamespace(
        affiliate_pages=FakeAffiliatePages(),
        giveaway_metrics=metrics,
        payment_transactions=transactions,
        users=users,
    ))

    result = asyncio.run(server.create_checkout(FakeCheckoutRequest({
        "origin_url": "https://therecordbase.com",
        "plan": "musician",
        "promo_code": "GIVEAWAY",
    })))

    assert result["claimed"] is True
    assert result["plan"] == "musician"
    assert result["session_id"].startswith("giveaway_")
    assert result["url"] == "https://therecordbase.com/dashboard?giveaway=claimed&plan=musician"
    assert transactions.inserted[0]["campaign"] == "giveaway"
    assert transactions.inserted[0]["payment_status"] == "paid"
    assert transactions.inserted[0]["amount_total"] == 0
    assert users.updated[0][1]["$set"]["active_paid_plan"] == "musician"
    assert users.updated[0][1]["$set"]["has_paid_subscription"] is True
    assert metrics.updated[0][1]["$inc"]["plans.musician.redemption_count"] == 1


def test_giveaway_checkout_requires_card_check_before_claim(monkeypatch):
    captured = {}
    transactions = FakeGiveawayPaymentTransactions()
    users = FakeUsers()

    async def fake_current_user(_request):
        return {"_id": "user-1", "role": "artist", "email": "artist@example.com", "plan": "artist"}

    async def fake_active_paid_subscription(_user):
        return None

    async def fake_customer(_user):
        return "cus_test"

    def fake_create(**kwargs):
        captured.update(kwargs)
        return SimpleNamespace(id="cs_card_check", url="https://checkout.stripe.test/card-check")

    monkeypatch.setattr(server, "STRIPE_API_KEY", "sk_test")
    monkeypatch.setattr(server.stripe.checkout.Session, "create", fake_create)
    monkeypatch.setattr(server, "get_current_user", fake_current_user)
    monkeypatch.setattr(server, "get_active_paid_subscription", fake_active_paid_subscription)
    monkeypatch.setattr(server, "ensure_stripe_customer_for_user", fake_customer)
    monkeypatch.setattr(server, "db", SimpleNamespace(
        affiliate_pages=FakeAffiliatePages(),
        giveaway_metrics=FakeGiveawayMetrics(),
        payment_transactions=transactions,
        users=users,
    ))

    result = asyncio.run(server.create_checkout(FakeCheckoutRequest({
        "origin_url": "https://therecordbase.com",
        "plan": "musician",
        "promo_code": "GIVEAWAY",
    })))

    assert result["requires_card_check"] is True
    assert result["url"] == "https://checkout.stripe.test/card-check"
    assert captured["mode"] == "setup"
    assert captured["success_url"].endswith("next=%2Fgiveaway%3Fcheckout_plan%3Dmusician")
    assert transactions.inserted[0]["purpose"] == "signup_card_check"
    assert users.updated[0][1]["$set"]["signup_card_check_status"] == "pending"


@pytest.mark.parametrize("event_type,stripe_status", [
    ("customer.subscription.deleted", "canceled"),
    ("customer.subscription.updated", "past_due"),
])
def test_stripe_subscription_loss_clears_paid_entitlement_flags(monkeypatch, event_type, stripe_status):
    users = FakeUpdateCollection([{
        "_id": "user-1",
        "plan": "label",
        "active_paid_plan": "label",
        "has_paid_subscription": True,
    }])
    transactions = FakeUpdateCollection([{
        "id": "txn-1",
        "subscription_id": "sub-1",
        "plan": "label",
    }])
    monkeypatch.setattr(server, "db", SimpleNamespace(users=users, payment_transactions=transactions))

    asyncio.run(server.update_billing_state_from_stripe_status(
        user_id="user-1",
        txn=transactions.docs[0],
        event_type=event_type,
        stripe_status=stripe_status,
    ))

    assert users.docs[0]["active_paid_plan"] is None
    assert users.docs[0]["has_paid_subscription"] is False


def test_bio_links_are_included_only_with_a_paid_entitlement():
    assert server.has_bio_links_access({
        "role": "artist", "plan": "musician", "active_paid_plan": "musician", "has_paid_subscription": True,
    }) is True
    assert server.has_bio_links_access({
        "role": "artist", "plan": "musician", "active_paid_plan": None, "has_paid_subscription": False,
    }) is False
    assert server.has_bio_links_access({"role": "artist", "plan": "artist"}) is False
    assert server.has_bio_links_access({"role": "artist", "plan": "trb_select"}) is True


def test_release_upload_mode_defaults_to_normal_and_accepts_simple():
    required_fields = {
        "title": "Mode test release",
        "genre": "Pop",
        "language": "English",
        "release_date": "2026-10-01",
    }

    assert server.ReleaseCreate(**required_fields).upload_mode == "normal"
    assert server.ReleaseCreate(**required_fields, upload_mode="simple").upload_mode == "simple"

    with pytest.raises(ValidationError):
        server.ReleaseCreate(**required_fields, upload_mode="advanced")
