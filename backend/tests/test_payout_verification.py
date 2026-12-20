from datetime import datetime, timedelta, timezone
import asyncio
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest

from backend.payout_verification import payout_destination_fingerprint, payout_verification_issue
from backend.tests.test_bank_integrity import bank, request
from backend.tests.test_api_contract import server


NOW = datetime(2026, 10, 17, tzinfo=timezone.utc)
ARGS = dict(user_id="artist-1", method="venmo", details="@artist", secret="test-only-secret", workflow_id="payout-identity")


def approved_record(**updates):
    record = {
        "status": "approved",
        "provider": "didit",
        "workflow_id": ARGS["workflow_id"],
        "identity_status": "approved",
        "provider_session_id": "session-1",
        "age_category": "adult",
        "account_ownership_verified": True,
        "payout_authorization_verified": True,
        "expires_at": (NOW + timedelta(days=1)).isoformat(),
        "destination_fingerprint": payout_destination_fingerprint(
            ARGS["secret"], ARGS["user_id"], ARGS["method"], ARGS["details"]
        ),
    }
    record.update(updates)
    return record


def test_verified_identity_and_independent_payout_authorization_are_required():
    assert payout_verification_issue(approved_record(), **ARGS, now=NOW) is None
    for field in ("identity_status", "account_ownership_verified", "payout_authorization_verified"):
        assert payout_verification_issue(approved_record(**{field: None}), **ARGS, now=NOW) == "verification_required"


@pytest.mark.parametrize("field,value", [
    ("status", "pending"), ("provider", "other"), ("workflow_id", "signup-age"),
    ("provider_session_id", ""), ("age_category", "unknown"),
    ("expires_at", "bad-date"), ("expires_at", "2026-10-17T00:00:00+00:00"),
    ("expires_at", "2026-10-18T00:00:00"), ("revoked_at", "2026-10-17"),
])
def test_untrusted_incomplete_expired_or_revoked_records_fail_closed(field, value):
    assert payout_verification_issue(approved_record(**{field: value}), **ARGS, now=NOW) == "verification_required"


def test_minor_requires_separate_guardian_verification():
    assert payout_verification_issue(approved_record(age_category="minor"), **ARGS, now=NOW) == "verification_required"
    assert payout_verification_issue(approved_record(age_category="minor", guardian_verified=True), **ARGS, now=NOW) is None


@pytest.mark.parametrize("field,value", [("user_id", "other-artist"), ("method", "paypal"), ("details", "@other")])
def test_approval_does_not_transfer_to_a_different_account_or_destination(field, value):
    args = {**ARGS, field: value}
    assert payout_verification_issue(approved_record(), **args, now=NOW) == "verification_required"


def test_missing_configuration_fails_closed():
    assert payout_verification_issue(approved_record(), **{**ARGS, "secret": ""}, now=NOW) == "verification_unavailable"
    assert payout_verification_issue(approved_record(), **{**ARGS, "workflow_id": ""}, now=NOW) == "verification_unavailable"


def test_enabled_gate_rejects_unverified_payout_without_reserving_funds(bank, monkeypatch):
    monkeypatch.setattr(server, "PAYOUT_VERIFICATION_ENFORCEMENT_ENABLED", True)
    monkeypatch.setattr(server, "DIDIT_PAYOUT_WORKFLOW_ID", ARGS["workflow_id"])
    monkeypatch.setattr(server, "PAYOUT_VERIFICATION_FINGERPRINT_SECRET", ARGS["secret"])
    with pytest.raises(server.HTTPException) as exc_info:
        asyncio.run(request())
    assert exc_info.value.status_code == 403
    assert exc_info.value.detail["code"] == "verification_required"
    assert bank.users.docs[0]["bank_balance"] == 10.0
    assert bank.withdrawals.docs == []


def test_signup_kyc_approval_is_not_payout_authorization(bank, monkeypatch):
    user = {**bank.users.docs[0], "signup_kyc_status": "approved", "age_verified": True}
    monkeypatch.setattr(server, "get_current_user", AsyncMock(return_value=user))
    monkeypatch.setattr(server, "PAYOUT_VERIFICATION_ENFORCEMENT_ENABLED", True)
    monkeypatch.setattr(server, "DIDIT_PAYOUT_WORKFLOW_ID", ARGS["workflow_id"])
    monkeypatch.setattr(server, "PAYOUT_VERIFICATION_FINGERPRINT_SECRET", ARGS["secret"])
    with pytest.raises(server.HTTPException) as exc_info:
        asyncio.run(request())
    assert exc_info.value.detail["code"] == "verification_required"
    assert not bank.withdrawals.docs


def test_gate_allows_only_a_matching_reviewed_destination(bank, monkeypatch):
    record = approved_record(expires_at="2099-01-01T00:00:00+00:00")
    record["destination_fingerprint"] = payout_destination_fingerprint(ARGS["secret"], "artist-1", "venmo", "@test")
    user = {**bank.users.docs[0], "payout_verification": record}
    monkeypatch.setattr(server, "get_current_user", AsyncMock(return_value=user))
    monkeypatch.setattr(server, "PAYOUT_VERIFICATION_ENFORCEMENT_ENABLED", True)
    monkeypatch.setattr(server, "DIDIT_PAYOUT_WORKFLOW_ID", ARGS["workflow_id"])
    monkeypatch.setattr(server, "PAYOUT_VERIFICATION_FINGERPRINT_SECRET", ARGS["secret"])
    result = asyncio.run(request())
    assert result["message"] == "Withdrawal requested"
    assert len(bank.withdrawals.docs) == 1


def test_approval_is_compared_again_when_reserving(bank, monkeypatch):
    record = approved_record(expires_at="2099-01-01T00:00:00+00:00")
    record["destination_fingerprint"] = payout_destination_fingerprint(ARGS["secret"], "artist-1", "venmo", "@test")
    user = {**bank.users.docs[0], "payout_verification": record}
    monkeypatch.setattr(server, "get_current_user", AsyncMock(return_value=user))
    monkeypatch.setattr(server, "PAYOUT_VERIFICATION_ENFORCEMENT_ENABLED", True)
    monkeypatch.setattr(server, "DIDIT_PAYOUT_WORKFLOW_ID", ARGS["workflow_id"])
    monkeypatch.setattr(server, "PAYOUT_VERIFICATION_FINGERPRINT_SECRET", ARGS["secret"])

    async def revoked_before_reservation(query, update):
        assert query["payout_verification"] == record
        return SimpleNamespace(matched_count=0)

    monkeypatch.setattr(bank.users, "update_one", revoked_before_reservation)
    with pytest.raises(server.HTTPException) as exc_info:
        asyncio.run(request())
    assert exc_info.value.status_code == 409
    assert not bank.withdrawals.docs


def test_gate_is_disabled_in_the_staged_release():
    assert server.PAYOUT_VERIFICATION_ENFORCEMENT_ENABLED is False
