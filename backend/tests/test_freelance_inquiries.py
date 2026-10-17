import asyncio
import importlib
import os
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest
from fastapi import HTTPException


os.environ.setdefault("MONGO_URL", "mongodb://localhost:27017")
os.environ.setdefault("DB_NAME", "test_db")
os.environ.setdefault("JWT_SECRET", "test-secret")

server = importlib.import_module("backend.server")


class FakeFreelanceInquiries:
    def __init__(self, recent_count=0):
        self.recent_count = recent_count
        self.inserted = []
        self.last_count_query = None

    async def count_documents(self, query):
        self.last_count_query = query
        return self.recent_count

    async def insert_one(self, document):
        self.inserted.append(dict(document))
        return SimpleNamespace(inserted_id="mongo-id")


def test_freelance_inquiry_is_available_during_site_maintenance():
    assert "/api/public/freelance/inquiries" in server.MAINTENANCE_ALLOWED_API_PATHS


def test_jaxon_west_music_admin_routes_are_first_party_and_available_during_maintenance():
    assert "https://jaxonwestmusic.com" in server.build_cors_allow_origins()
    assert "https://www.jaxonwestmusic.com" in server.build_cors_allow_origins()
    assert {
        "/api/freelance/admin/login",
        "/api/freelance/admin/change-password",
        "/api/freelance/admin/logout",
        "/api/freelance/admin/session",
        "/api/freelance/admin/contacts",
        "/api/freelance/admin/inquiries",
        "/api/freelance/admin/email",
        "/api/freelance/admin/email-campaigns",
        "/api/freelance/admin/invoices",
    }.issubset(server.MAINTENANCE_ALLOWED_API_PATHS)
    assert "/api/freelance/admin/contacts/" in server.MAINTENANCE_ALLOWED_API_PREFIXES
    assert "/api/freelance/admin/inquiries/" in server.MAINTENANCE_ALLOWED_API_PREFIXES


def test_jaxon_west_music_temporary_password_is_burned_after_first_login(monkeypatch):
    credential = {
        "key": server.FREELANCE_ADMIN_CREDENTIAL_KEY,
        "password_hash": "test-hash",
        "must_change_password": True,
    }

    class FakeCredentials:
        def __init__(self, modified_count):
            self.modified_count = modified_count

        async def find_one(self, query, projection=None):
            return credential

        async def update_one(self, query, update, upsert=False):
            return SimpleNamespace(modified_count=self.modified_count)

    class FakeAttempts:
        async def count_documents(self, query):
            return 0

        async def delete_many(self, query):
            return SimpleNamespace(deleted_count=0)

    request = SimpleNamespace(client=SimpleNamespace(host="127.0.0.1"))
    payload = server.FreelanceAdminLoginRequest(password="temporary-test-password")
    monkeypatch.setattr(server, "verify_password", lambda password, password_hash: True)

    monkeypatch.setattr(
        server,
        "db",
        SimpleNamespace(
            freelance_admin_credentials=FakeCredentials(modified_count=1),
            freelance_admin_login_attempts=FakeAttempts(),
        ),
    )
    response = server.Response()
    result = asyncio.run(server.login_freelance_admin(payload, request, response))
    assert result == {"authenticated": False, "must_change_password": True}
    assert server.FREELANCE_ADMIN_SETUP_COOKIE in response.headers["set-cookie"]

    monkeypatch.setattr(
        server,
        "db",
        SimpleNamespace(
            freelance_admin_credentials=FakeCredentials(modified_count=0),
            freelance_admin_login_attempts=FakeAttempts(),
        ),
    )
    with pytest.raises(HTTPException) as exc_info:
        asyncio.run(server.login_freelance_admin(payload, request, server.Response()))
    assert exc_info.value.status_code == 403


def test_jaxon_west_music_invoice_creates_itemized_stripe_invoice_and_emails_contact(monkeypatch):
    inquiry = {
        "id": "inquiry-1",
        "name": "Artist Name",
        "email": "artist@example.com",
        "project_title": "New single",
        "service_label": "Dolby Atmos mix and master",
    }
    created_items = []
    stored_invoices = []

    class FakeInquiries:
        async def find_one(self, query, projection=None):
            return dict(inquiry)

        async def update_one(self, query, update):
            return SimpleNamespace(matched_count=1)

    class FakeInvoices:
        async def insert_one(self, invoice):
            stored_invoices.append(dict(invoice))
            return SimpleNamespace(inserted_id="invoice-doc")

        async def update_one(self, query, update):
            return SimpleNamespace(matched_count=1)

    def create_customer(**kwargs):
        assert kwargs["email"] == "artist@example.com"
        return SimpleNamespace(id="cus_jwm")

    def create_invoice(**kwargs):
        assert kwargs["collection_method"] == "send_invoice"
        assert kwargs["pending_invoice_items_behavior"] == "exclude"
        return SimpleNamespace(id="in_jwm_draft")

    def create_invoice_item(**kwargs):
        created_items.append(kwargs)
        return SimpleNamespace(id=f"ii_{len(created_items)}")

    def finalize_invoice(invoice_id, **kwargs):
        assert invoice_id == "in_jwm_draft"
        return SimpleNamespace(id="in_jwm_final", hosted_invoice_url="https://invoice.stripe.test/pay", invoice_pdf="https://invoice.stripe.test/pdf", status="open")

    monkeypatch.setattr(server, "JAXONWESTMUSIC_STRIPE_API_KEY", "sk_jwm_test")
    monkeypatch.setattr(server, "require_freelance_admin", AsyncMock())
    monkeypatch.setattr(server, "send_jaxonwestmusic_email", AsyncMock(return_value={"sent": True}))
    monkeypatch.setattr(server, "db", SimpleNamespace(freelance_inquiries=FakeInquiries(), freelance_admin_invoices=FakeInvoices()))
    monkeypatch.setattr(server.stripe.Customer, "create", create_customer)
    monkeypatch.setattr(server.stripe.Invoice, "create", create_invoice)
    monkeypatch.setattr(server.stripe.InvoiceItem, "create", create_invoice_item)
    monkeypatch.setattr(server.stripe.Invoice, "finalize_invoice", finalize_invoice)

    payload = server.FreelanceAdminInvoiceCreate(
        inquiry_id="inquiry-1",
        due_days=14,
        memo="Final delivery",
        email_message="Thanks for working with me.",
        items=[
            {"description": "Dolby Atmos mix", "quantity": 1, "unit_amount_cents": 15000},
            {"description": "Stereo master", "quantity": 2, "unit_amount_cents": 5000},
        ],
    )
    result = asyncio.run(server.create_freelance_admin_invoice(payload, SimpleNamespace()))

    assert result["email_sent"] is True
    assert result["invoice"]["total_cents"] == 25000
    assert len(created_items) == 2
    assert created_items[1]["amount"] == 10000
    assert created_items[0]["api_key"] == "sk_jwm_test"
    assert stored_invoices[0]["stripe_invoice_id"] == "in_jwm_final"
    assert stored_invoices[0]["hosted_invoice_url"] == "https://invoice.stripe.test/pay"


def test_jaxon_west_music_webhook_only_updates_jwm_invoice_records(monkeypatch):
    updates = []

    class FakeInvoices:
        async def update_one(self, query, update):
            updates.append((query, update))
            return SimpleNamespace(matched_count=1)

    async def body():
        return b"{}"

    request = SimpleNamespace(body=body, headers={"Stripe-Signature": "sig_test"})
    monkeypatch.setattr(server, "JAXONWESTMUSIC_STRIPE_API_KEY", "sk_jwm_test")
    monkeypatch.setattr(server, "JAXONWESTMUSIC_STRIPE_WEBHOOK_SECRET", "whsec_jwm_test")
    monkeypatch.setattr(server, "db", SimpleNamespace(freelance_admin_invoices=FakeInvoices()))
    monkeypatch.setattr(
        server.stripe.Webhook,
        "construct_event",
        lambda body, signature, secret: {
            "type": "invoice.paid",
            "data": {"object": {"status": "paid", "metadata": {"source": "jaxonwestmusic_admin", "freelance_invoice_id": "invoice-1"}}},
        },
    )

    result = asyncio.run(server.jaxonwestmusic_stripe_webhook(request))

    assert result == {"received": True}
    assert updates[0][0] == {"id": "invoice-1"}
    assert updates[0][1]["$set"]["status"] == "paid"


def test_jaxon_west_music_admin_can_create_manual_crm_contact(monkeypatch):
    inserted = []

    class FakeContacts:
        async def find_one(self, query, projection=None):
            return None

        async def insert_one(self, document):
            inserted.append(dict(document))
            return SimpleNamespace(inserted_id="contact-1")

    monkeypatch.setattr(server, "require_freelance_admin", AsyncMock())
    monkeypatch.setattr(server, "db", SimpleNamespace(freelance_inquiries=FakeContacts()))
    payload = server.FreelanceAdminContactCreate(
        name="Jordan Lee",
        email="Jordan@Example.com",
        company="North Star Records",
        phone="555-0100",
        project_title="Album mix",
        service="Mixing",
        project_notes="Referral from an existing client.",
    )

    result = asyncio.run(server.create_freelance_admin_contact(payload, SimpleNamespace()))

    assert result["contact"]["source"] == "manual_crm_contact"
    assert inserted[0]["email"] == "jordan@example.com"
    assert inserted[0]["service_label"] == "Mixing"


@pytest.mark.parametrize(
    "service_key",
    [
        "jaxon_dolby_atmos",
        "jaxon_feature",
        "jaxon_company_ad",
        "jaxon_brand_deal",
    ],
)
def test_freelance_jaxon_service_is_supported(service_key):
    assert service_key in server.FREELANCE_SERVICE_LABELS


def build_payload(**overrides):
    data = {
        "name": "Artist Name",
        "email": "Artist@Example.com",
        "project_title": "New single",
        "service": "jaxon_dolby_atmos",
        "target_deadline": "2026-09-01",
        "demo_url": "https://example.com/private-demo",
        "budget": "$250-$500",
        "project_notes": "The vocal needs more clarity and the chorus should feel wider.",
        "rights_confirmed": True,
    }
    data.update(overrides)
    return server.FreelanceInquiryCreate(**data)


def build_request():
    return SimpleNamespace(
        headers={"x-forwarded-for": "203.0.113.10"},
        client=SimpleNamespace(host="127.0.0.1"),
    )


def test_freelance_inquiry_isolated_storage_and_email(monkeypatch):
    collection = FakeFreelanceInquiries()
    email_sender = AsyncMock(return_value={"sent": True})
    monkeypatch.setattr(server.db, "freelance_inquiries", collection, raising=False)
    monkeypatch.setattr(server, "send_jaxonwestmusic_email", email_sender)

    result = asyncio.run(server.create_freelance_inquiry(build_payload(), build_request()))

    assert result["inquiry_id"]
    assert len(collection.inserted) == 1
    stored = collection.inserted[0]
    assert stored["email"] == "artist@example.com"
    assert stored["service_label"] == "Jaxon West Creative - Dolby Atmos mix and master"
    assert stored["source"] == "freelance_landing_page"
    assert "ip_address" not in stored
    assert len(stored["ip_hash"]) == 64
    email_sender.assert_awaited_once()
    assert email_sender.await_args.args[0] == "jaxonswest@gmail.com"
    assert email_sender.await_args.kwargs["reply_to_email"] == "artist@example.com"


def test_notification_email_uses_custom_from_address_with_smtp(monkeypatch):
    sent_messages = []

    class FakeSMTP:
        def __init__(self, host, port, timeout):
            assert (host, port, timeout) == ("smtp.example.com", 587, 30)

        def __enter__(self):
            return self

        def __exit__(self, exc_type, exc, traceback):
            return False

        def starttls(self):
            return None

        def login(self, username, password):
            assert (username, password) == ("smtp-user", "smtp-password")

        def send_message(self, message):
            sent_messages.append(message)

    monkeypatch.setenv("SMTP_HOST", "smtp.example.com")
    monkeypatch.setenv("SMTP_USERNAME", "smtp-user")
    monkeypatch.setenv("SMTP_PASSWORD", "smtp-password")
    monkeypatch.setattr(server.smtplib, "SMTP", FakeSMTP)

    result = asyncio.run(server.send_notification_email(
        "jaxonswest@gmail.com",
        "New inquiry",
        "<p>Project details</p>",
        reply_to_email="artist@example.com",
        from_email="freelance@therecordbase.com",
    ))

    assert result == {"sent": True, "provider": "smtp"}
    assert len(sent_messages) == 1
    assert sent_messages[0]["From"] == "freelance@therecordbase.com"
    assert sent_messages[0]["To"] == "jaxonswest@gmail.com"
    assert sent_messages[0]["Reply-To"] == "artist@example.com"


def test_notification_email_uses_custom_from_address_with_resend(monkeypatch):
    sent_params = []

    def fake_resend_send(params):
        sent_params.append(dict(params))
        return {"id": "email-id"}

    monkeypatch.delenv("SMTP_HOST", raising=False)
    monkeypatch.delenv("SMTP_USERNAME", raising=False)
    monkeypatch.delenv("SMTP_PASSWORD", raising=False)
    monkeypatch.setattr(server.resend, "api_key", "test-key")
    monkeypatch.setattr(server.resend.Emails, "send", fake_resend_send)

    result = asyncio.run(server.send_notification_email(
        "jaxonswest@gmail.com",
        "New inquiry",
        "<p>Project details</p>",
        reply_to_email="artist@example.com",
        from_email="freelance@therecordbase.com",
    ))

    assert result == {"id": "email-id"}
    assert sent_params == [{
        "from": "freelance@therecordbase.com",
        "to": ["jaxonswest@gmail.com"],
        "subject": "New inquiry",
        "html": server.wrap_email_html("<p>Project details</p>"),
        "reply_to": "artist@example.com",
    }]


def test_jaxonwestmusic_email_uses_its_own_resend_key(monkeypatch):
    requests_made = []

    class FakeResponse:
        def raise_for_status(self):
            return None

        def json(self):
            return {"id": "jwm-email-id"}

    def fake_post(url, *, headers, json, timeout):
        requests_made.append({"url": url, "headers": headers, "json": json, "timeout": timeout})
        return FakeResponse()

    monkeypatch.setattr(server, "JAXONWESTMUSIC_RESEND_API_KEY", "re_jwm_test")
    monkeypatch.setattr(server.requests, "post", fake_post)

    result = asyncio.run(server.send_jaxonwestmusic_email(
        "client@example.com",
        "Invoice ready",
        "<p>Your invoice is ready.</p>",
    ))

    assert result == {"id": "jwm-email-id"}
    assert requests_made == [{
        "url": "https://api.resend.com/emails",
        "headers": {"Authorization": "Bearer re_jwm_test"},
        "json": {
            "from": server.FREELANCE_INQUIRY_SENDER_EMAIL,
            "to": ["client@example.com"],
            "subject": "Invoice ready",
            "html": "<p>Your invoice is ready.</p>",
            "reply_to": "jaxonswest@gmail.com",
        },
        "timeout": 30,
    }]


def test_freelance_inquiry_honeypot_is_a_noop(monkeypatch):
    collection = FakeFreelanceInquiries()
    email_sender = AsyncMock()
    monkeypatch.setattr(server.db, "freelance_inquiries", collection, raising=False)
    monkeypatch.setattr(server, "send_jaxonwestmusic_email", email_sender)

    result = asyncio.run(
        server.create_freelance_inquiry(
            build_payload(company_website="https://spam.example"),
            build_request(),
        )
    )

    assert "received" in result["message"].lower()
    assert collection.inserted == []
    email_sender.assert_not_awaited()


def test_freelance_inquiry_without_project_link_does_not_require_rights_confirmation(monkeypatch):
    collection = FakeFreelanceInquiries()
    email_sender = AsyncMock(return_value={"sent": True})
    monkeypatch.setattr(server.db, "freelance_inquiries", collection, raising=False)
    monkeypatch.setattr(server, "send_jaxonwestmusic_email", email_sender)

    result = asyncio.run(
        server.create_freelance_inquiry(
            build_payload(demo_url=None, rights_confirmed=False),
            build_request(),
        )
    )

    assert result["inquiry_id"]
    assert collection.inserted[0]["demo_url"] is None
    email_sender.assert_awaited_once()


@pytest.mark.parametrize(
    ("overrides", "detail"),
    [
        ({"service": "unsupported"}, "Choose a supported service"),
        ({"rights_confirmed": False}, "Confirm that you have permission"),
        ({"demo_url": "not-a-url"}, "complete http or https URL"),
    ],
)
def test_freelance_inquiry_rejects_invalid_project_details(monkeypatch, overrides, detail):
    collection = FakeFreelanceInquiries()
    monkeypatch.setattr(server.db, "freelance_inquiries", collection, raising=False)

    with pytest.raises(HTTPException) as exc_info:
        asyncio.run(server.create_freelance_inquiry(build_payload(**overrides), build_request()))

    assert detail in exc_info.value.detail
    assert collection.inserted == []


def test_freelance_inquiry_rate_limit(monkeypatch):
    collection = FakeFreelanceInquiries(recent_count=5)
    monkeypatch.setattr(server.db, "freelance_inquiries", collection, raising=False)

    with pytest.raises(HTTPException) as exc_info:
        asyncio.run(server.create_freelance_inquiry(build_payload(), build_request()))

    assert exc_info.value.status_code == 429
    assert collection.inserted == []


class _FakeBootstrapCredentials:
    def __init__(self):
        self.stored = None

    async def find_one(self, query, projection=None):
        return self.stored

    async def update_one(self, query, update, upsert=False):
        self.stored = dict(update["$setOnInsert"])
        return SimpleNamespace(modified_count=0, upserted_id="new")


def test_jaxon_west_music_bootstrap_requires_env_password(monkeypatch):
    credentials = _FakeBootstrapCredentials()
    monkeypatch.setattr(server, "db", SimpleNamespace(freelance_admin_credentials=credentials))
    monkeypatch.delenv(server.FREELANCE_ADMIN_BOOTSTRAP_PASSWORD_ENV, raising=False)

    with pytest.raises(HTTPException) as exc_info:
        asyncio.run(server._get_or_bootstrap_freelance_admin_credential())
    assert exc_info.value.status_code == 503
    assert credentials.stored is None


def test_jaxon_west_music_bootstrap_hashes_env_password(monkeypatch):
    credentials = _FakeBootstrapCredentials()
    monkeypatch.setattr(server, "db", SimpleNamespace(freelance_admin_credentials=credentials))
    monkeypatch.setenv(server.FREELANCE_ADMIN_BOOTSTRAP_PASSWORD_ENV, "bootstrap-test-password")

    credential = asyncio.run(server._get_or_bootstrap_freelance_admin_credential())
    assert credential["must_change_password"] is True
    assert server.verify_password("bootstrap-test-password", credential["password_hash"])
