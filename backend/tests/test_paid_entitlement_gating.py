"""
Regression tests for paid-plan entitlement gating.

These tests verify that:
1. Public registration does not self-assign label ownership.
2. Selecting the label plan during onboarding does not grant paid label access.
"""

import os
import uuid

import pytest
import requests

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL", "").rstrip("/")


@pytest.fixture
def session():
    return requests.Session()


def register_user(session: requests.Session):
    email = f"paid_gate_{uuid.uuid4().hex[:8]}@test.com"
    response = session.post(f"{BASE_URL}/api/auth/register", json={
        "email": email,
        "password": "testpass123",
        "name": "Paid Gate Test User",
    })
    assert response.status_code == 200, response.text
    return email


def login_user(session: requests.Session, email: str):
    response = session.post(f"{BASE_URL}/api/auth/login", json={
        "email": email,
        "password": "testpass123",
    })
    assert response.status_code == 200, response.text
    return response.json()


def test_public_registration_starts_as_artist(session):
    email = register_user(session)
    data = login_user(session, email)

    assert data["role"] == "artist"
    assert data["has_paid_subscription"] is False
    assert data["active_paid_plan"] is None


def test_label_onboarding_does_not_grant_paid_access(session):
    email = register_user(session)
    login_user(session, email)

    onboarding_response = session.post(f"{BASE_URL}/api/onboarding/plan", json={"plan": "label"})
    assert onboarding_response.status_code == 200, onboarding_response.text

    me_response = session.get(f"{BASE_URL}/api/auth/me")
    assert me_response.status_code == 200, me_response.text
    me = me_response.json()
    assert me["plan"] == "label"
    assert me["has_paid_subscription"] is False
    assert me["active_paid_plan"] is None

    roster_response = session.get(f"{BASE_URL}/api/enterprise/artists")
    assert roster_response.status_code == 403, roster_response.text


def test_label_onboarding_enables_team_invites(session):
    email = register_user(session)
    login_user(session, email)

    onboarding_response = session.post(f"{BASE_URL}/api/onboarding/plan", json={"plan": "label"})
    assert onboarding_response.status_code == 200, onboarding_response.text

    invite_response = session.post(f"{BASE_URL}/api/team/invite", json={
        "email": f"{uuid.uuid4().hex[:8]}@test.com",
        "name": "Team Invite Test",
        "role": "artist",
    })
    assert invite_response.status_code == 200, invite_response.text
    data = invite_response.json()
    assert data["message"] == "Invite sent"
