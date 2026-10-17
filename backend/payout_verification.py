"""Fail-closed eligibility checks for a future payout-verification workflow.

This module does not collect identity documents, create Didit sessions, or
grant approvals. Its caller must only use records created by a trusted review
process. Do not enable enforcement until that process and customer UI exist.
"""

import hashlib
import hmac
import json
from datetime import datetime, timezone


def payout_destination_fingerprint(secret, user_id, method, details):
    """Bind an approval to one account and payout destination without storing it here."""
    values = [str(value or "").strip() for value in (user_id, method, details)]
    if not secret or not all(values):
        raise ValueError("Payout verification needs a secret, account, method and destination")
    message = json.dumps(values, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    return hmac.new(str(secret).encode("utf-8"), message, hashlib.sha256).hexdigest()


def payout_verification_issue(record, *, user_id, method, details, secret, workflow_id, now=None):
    """Return a non-sensitive reason until every independent condition is met."""
    if not secret or not workflow_id:
        return "verification_unavailable"
    if not isinstance(record, dict):
        return "verification_required"
    if record.get("status") != "approved" or record.get("revoked_at"):
        return "verification_required"
    if record.get("provider") != "didit" or record.get("workflow_id") != workflow_id:
        return "verification_required"
    if record.get("identity_status") != "approved" or not record.get("provider_session_id"):
        return "verification_required"
    if record.get("age_category") not in {"adult", "minor"}:
        return "verification_required"
    if record.get("age_category") == "minor" and record.get("guardian_verified") is not True:
        return "verification_required"
    if record.get("account_ownership_verified") is not True or record.get("payout_authorization_verified") is not True:
        return "verification_required"
    try:
        expires = datetime.fromisoformat(str(record.get("expires_at") or "").replace("Z", "+00:00"))
        current = now or datetime.now(timezone.utc)
        if expires.tzinfo is None or current.tzinfo is None or expires <= current:
            return "verification_required"
        expected = payout_destination_fingerprint(secret, user_id, method, details)
        actual = record.get("destination_fingerprint")
        if not isinstance(actual, str) or not hmac.compare_digest(expected, actual):
            return "verification_required"
    except (ValueError, TypeError):
        return "verification_required"
    return None
