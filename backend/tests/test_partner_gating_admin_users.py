"""
Test Suite for Partner Application Gating, Admin Users Page, and Owner Self-Downgrade Protection
Tests the following features:
1. Partner plan gating - POST /api/onboarding/plan with plan='partner' returns 400
2. Admin Users endpoints - GET/PATCH /api/admin/users
3. Owner self-downgrade protection - PATCH /api/admin/users/{id} with role change on owner
4. Partner application flow - POST /api/partner/apply creates application with id field
5. Partner approve/reject with email sending
"""

import pytest
import requests
import os
import uuid

BASE_URL = os.environ.get('REACT_APP_BACKEND_URL', '').rstrip('/')

# Test credentials
ADMIN_EMAIL = os.environ.get("TRB_TEST_ADMIN_EMAIL", "").strip()
ADMIN_PASSWORD = os.environ.get("TRB_TEST_ADMIN_PASSWORD", "")
pytestmark = pytest.mark.skipif(
    not (BASE_URL and ADMIN_EMAIL and ADMIN_PASSWORD),
    reason="Set REACT_APP_BACKEND_URL, TRB_TEST_ADMIN_EMAIL, and TRB_TEST_ADMIN_PASSWORD to run remote integration tests.",
)


class TestHealthAndAuth:
    """Basic health and authentication tests"""
    
    def test_api_health(self):
        """Test API is running"""
        response = requests.get(f"{BASE_URL}/api/")
        assert response.status_code == 200
        data = response.json()
        assert "message" in data
        print(f"API Health: {data}")
    
    def test_admin_login(self):
        """Test admin login with correct credentials"""
        session = requests.Session()
        response = session.post(f"{BASE_URL}/api/auth/login", json={
            "email": ADMIN_EMAIL,
            "password": ADMIN_PASSWORD
        })
        assert response.status_code == 200, f"Login failed: {response.text}"
        data = response.json()
        assert data["role"] == "owner", f"Expected role 'owner', got '{data.get('role')}'"
        assert data["plan"] in ["label", "admin"], f"Expected plan 'label' or 'admin', got '{data.get('plan')}'"
        print(f"Admin login successful: role={data['role']}, plan={data['plan']}")
        return session, data


class TestPartnerPlanGating:
    """Test that partner plan cannot be self-selected during onboarding"""
    
    @pytest.fixture
    def test_user_session(self):
        """Create a test user and return session"""
        session = requests.Session()
        test_email = f"test_partner_gating_{uuid.uuid4().hex[:8]}@test.com"
        
        # Register new user
        response = session.post(f"{BASE_URL}/api/auth/register", json={
            "email": test_email,
            "password": "testpass123",
            "name": "Test Partner Gating"
        })
        assert response.status_code == 200, f"Registration failed: {response.text}"
        return session, test_email
    
    def test_partner_plan_blocked(self, test_user_session):
        """POST /api/onboarding/plan with plan='partner' should return 400"""
        session, email = test_user_session
        
        response = session.post(f"{BASE_URL}/api/onboarding/plan", json={
            "plan": "partner"
        })
        
        assert response.status_code == 400, f"Expected 400, got {response.status_code}: {response.text}"
        data = response.json()
        assert "partner" in data.get("detail", "").lower() or "application" in data.get("detail", "").lower(), \
            f"Expected error about partner requiring application, got: {data}"
        print(f"Partner plan correctly blocked: {data}")
    
    def test_artist_plan_allowed(self, test_user_session):
        """POST /api/onboarding/plan with plan='artist' should succeed"""
        session, email = test_user_session
        
        response = session.post(f"{BASE_URL}/api/onboarding/plan", json={
            "plan": "artist"
        })
        
        assert response.status_code == 200, f"Expected 200, got {response.status_code}: {response.text}"
        data = response.json()
        assert data.get("plan") == "artist"
        print(f"Artist plan allowed: {data}")
    
    def test_label_plan_allowed(self, test_user_session):
        """POST /api/onboarding/plan with plan='label' should succeed"""
        session, email = test_user_session
        
        response = session.post(f"{BASE_URL}/api/onboarding/plan", json={
            "plan": "label"
        })
        
        assert response.status_code == 200, f"Expected 200, got {response.status_code}: {response.text}"
        data = response.json()
        assert data.get("plan") == "label"
        print(f"Label plan allowed: {data}")


class TestAdminUsersEndpoint:
    """Test Admin Users management endpoints"""
    
    @pytest.fixture
    def admin_session(self):
        """Login as admin and return session"""
        session = requests.Session()
        response = session.post(f"{BASE_URL}/api/auth/login", json={
            "email": ADMIN_EMAIL,
            "password": ADMIN_PASSWORD
        })
        assert response.status_code == 200, f"Admin login failed: {response.text}"
        return session
    
    def test_get_all_users(self, admin_session):
        """GET /api/admin/users should return list of all users"""
        response = admin_session.get(f"{BASE_URL}/api/admin/users")
        
        assert response.status_code == 200, f"Expected 200, got {response.status_code}: {response.text}"
        users = response.json()
        assert isinstance(users, list), "Expected list of users"
        assert len(users) > 0, "Expected at least one user"
        
        # Check user structure
        user = users[0]
        assert "id" in user, "User should have 'id' field"
        assert "email" in user, "User should have 'email' field"
        assert "role" in user, "User should have 'role' field"
        assert "plan" in user or user.get("plan") is None, "User should have 'plan' field"
        assert "created_at" in user, "User should have 'created_at' field"
        
        print(f"Found {len(users)} users")
        for u in users[:3]:
            print(f"  - {u.get('email')}: role={u.get('role')}, plan={u.get('plan')}")
    
    def test_get_users_requires_admin(self):
        """GET /api/admin/users should require admin role"""
        # Create a regular user
        session = requests.Session()
        test_email = f"test_regular_{uuid.uuid4().hex[:8]}@test.com"
        
        response = session.post(f"{BASE_URL}/api/auth/register", json={
            "email": test_email,
            "password": "testpass123",
            "name": "Regular User"
        })
        assert response.status_code == 200
        
        # Try to access admin users endpoint
        response = session.get(f"{BASE_URL}/api/admin/users")
        assert response.status_code == 403, f"Expected 403 for non-admin, got {response.status_code}"
        print("Non-admin correctly blocked from /admin/users")
    
    def test_update_user_plan_and_role(self, admin_session):
        """PATCH /api/admin/users/{id} should update user plan and role"""
        # First create a test user to update
        test_session = requests.Session()
        test_email = f"test_update_{uuid.uuid4().hex[:8]}@test.com"
        
        response = test_session.post(f"{BASE_URL}/api/auth/register", json={
            "email": test_email,
            "password": "testpass123",
            "name": "Test Update User"
        })
        assert response.status_code == 200
        user_id = response.json()["id"]
        
        # Update the user's plan and role
        response = admin_session.patch(f"{BASE_URL}/api/admin/users/{user_id}", json={
            "plan": "partner",
            "role": "artist"
        })
        
        assert response.status_code == 200, f"Expected 200, got {response.status_code}: {response.text}"
        data = response.json()
        assert "updated_fields" in data
        print(f"User updated: {data}")
        
        # Verify the update by getting all users
        response = admin_session.get(f"{BASE_URL}/api/admin/users")
        users = response.json()
        updated_user = next((u for u in users if u["id"] == user_id), None)
        assert updated_user is not None
        assert updated_user["plan"] == "partner", f"Expected plan 'partner', got '{updated_user.get('plan')}'"
        assert updated_user["role"] == "artist", f"Expected role 'artist', got '{updated_user.get('role')}'"
        print(f"Verified user update: plan={updated_user['plan']}, role={updated_user['role']}")

    def test_update_user_enterprise_access_flags(self, admin_session):
        """PATCH /api/admin/users/{id} should update enterprise access flags"""
        test_session = requests.Session()
        test_email = f"test_enterprise_access_{uuid.uuid4().hex[:8]}@test.com"

        response = test_session.post(f"{BASE_URL}/api/auth/register", json={
            "email": test_email,
            "password": "testpass123",
            "name": "Enterprise Access User"
        })
        assert response.status_code == 200
        user_id = response.json()["id"]

        response = admin_session.patch(f"{BASE_URL}/api/admin/users/{user_id}", json={
            "enterprise_portal_enabled": True,
            "enterprise_access_enabled": True,
        })

        assert response.status_code == 200, f"Expected 200, got {response.status_code}: {response.text}"

        me_response = test_session.get(f"{BASE_URL}/api/auth/me")
        assert me_response.status_code == 200, f"Expected 200, got {me_response.status_code}: {me_response.text}"
        me = me_response.json()
        assert me["enterprise_portal_enabled"] is True
        assert me["enterprise_access_enabled"] is True

        response = admin_session.get(f"{BASE_URL}/api/admin/users")
        users = response.json()
        updated_user = next((u for u in users if u["id"] == user_id), None)
        assert updated_user is not None
        assert updated_user["enterprise_portal_enabled"] is True
        assert updated_user["enterprise_access_enabled"] is True


class TestOwnerSelfDowngradeProtection:
    """Test that owner cannot downgrade their own role"""
    
    def test_owner_cannot_change_own_role(self):
        """PATCH /api/admin/users/{id} with role change on current admin owner returns 400"""
        session = requests.Session()
        
        # Login as admin
        response = session.post(f"{BASE_URL}/api/auth/login", json={
            "email": ADMIN_EMAIL,
            "password": ADMIN_PASSWORD
        })
        assert response.status_code == 200
        admin_id = response.json()["id"]
        
        # Try to change own role
        response = session.patch(f"{BASE_URL}/api/admin/users/{admin_id}", json={
            "role": "admin"  # Trying to downgrade from owner to admin
        })
        
        assert response.status_code == 400, f"Expected 400, got {response.status_code}: {response.text}"
        data = response.json()
        assert "owner" in data.get("detail", "").lower() or "cannot" in data.get("detail", "").lower(), \
            f"Expected error about cannot change owner role, got: {data}"
        print(f"Owner self-downgrade correctly blocked: {data}")
    
    def test_owner_can_change_own_plan(self):
        """Owner should be able to change their own plan (just not role)"""
        session = requests.Session()
        
        # Login as admin
        response = session.post(f"{BASE_URL}/api/auth/login", json={
            "email": ADMIN_EMAIL,
            "password": ADMIN_PASSWORD
        })
        assert response.status_code == 200
        admin_id = response.json()["id"]
        original_plan = response.json().get("plan")
        
        # Change own plan (should work)
        response = session.patch(f"{BASE_URL}/api/admin/users/{admin_id}", json={
            "plan": "label"
        })
        
        # This should succeed since we're only changing plan, not role
        assert response.status_code == 200, f"Expected 200, got {response.status_code}: {response.text}"
        print(f"Owner can change own plan: {response.json()}")
        
        # Restore original plan if needed
        if original_plan and original_plan != "label":
            session.patch(f"{BASE_URL}/api/admin/users/{admin_id}", json={
                "plan": original_plan
            })


class TestPartnerApplicationFlow:
    """Test partner application creation and admin approval/rejection"""
    
    @pytest.fixture
    def test_user_with_application(self):
        """Create a test user and submit partner application"""
        session = requests.Session()
        test_email = f"test_partner_app_{uuid.uuid4().hex[:8]}@test.com"
        
        # Register
        response = session.post(f"{BASE_URL}/api/auth/register", json={
            "email": test_email,
            "password": "testpass123",
            "name": "Test Partner Applicant"
        })
        assert response.status_code == 200
        user_id = response.json()["id"]
        
        # Complete onboarding with artist plan first
        session.post(f"{BASE_URL}/api/onboarding/plan", json={"plan": "artist"})
        session.post(f"{BASE_URL}/api/onboarding/profile", json={
            "legal_name": "Test Legal Name",
            "artist_name": "Test Artist"
        })
        
        # Submit partner application
        response = session.post(f"{BASE_URL}/api/partner/apply", json={
            "instagram": "@testartist",
            "spotify": "spotify:artist:test123",
            "youtube": "https://youtube.com/testartist",
            "monthly_listeners": 50000,
            "description": "Test application for partner program"
        })
        assert response.status_code == 200, f"Partner application failed: {response.text}"
        
        return session, test_email, user_id
    
    def test_partner_application_has_id(self, test_user_with_application):
        """POST /api/partner/apply creates application with id field"""
        session, email, user_id = test_user_with_application
        
        # Login as admin to check applications
        admin_session = requests.Session()
        admin_session.post(f"{BASE_URL}/api/auth/login", json={
            "email": ADMIN_EMAIL,
            "password": ADMIN_PASSWORD
        })
        
        response = admin_session.get(f"{BASE_URL}/api/admin/partners")
        assert response.status_code == 200
        applications = response.json()
        
        # Find our application
        app = next((a for a in applications if a.get("user_email") == email), None)
        assert app is not None, f"Application not found for {email}"
        assert "id" in app, "Application should have 'id' field"
        assert app["status"] == "pending", f"Expected status 'pending', got '{app.get('status')}'"
        assert app["user_email"] == email
        print(f"Partner application created with id: {app['id']}, status: {app['status']}")
        
        return app["id"]
    
    def test_partner_approve_sends_email(self):
        """POST /api/admin/partners/{id}/approve upgrades user and sends email"""
        # Create a fresh application
        session = requests.Session()
        test_email = f"test_approve_{uuid.uuid4().hex[:8]}@test.com"
        
        # Register and apply
        response = session.post(f"{BASE_URL}/api/auth/register", json={
            "email": test_email,
            "password": "testpass123",
            "name": "Test Approve User"
        })
        assert response.status_code == 200
        user_id = response.json()["id"]
        
        session.post(f"{BASE_URL}/api/onboarding/plan", json={"plan": "artist"})
        session.post(f"{BASE_URL}/api/onboarding/profile", json={
            "legal_name": "Test Legal",
            "artist_name": "Test Artist"
        })
        session.post(f"{BASE_URL}/api/partner/apply", json={
            "description": "Test for approval"
        })
        
        # Login as admin
        admin_session = requests.Session()
        admin_session.post(f"{BASE_URL}/api/auth/login", json={
            "email": ADMIN_EMAIL,
            "password": ADMIN_PASSWORD
        })
        
        # Get application ID
        response = admin_session.get(f"{BASE_URL}/api/admin/partners")
        applications = response.json()
        app = next((a for a in applications if a.get("user_email") == test_email), None)
        assert app is not None
        app_id = app["id"]
        
        # Approve
        response = admin_session.post(f"{BASE_URL}/api/admin/partners/{app_id}/approve")
        assert response.status_code == 200, f"Approve failed: {response.text}"
        data = response.json()
        assert data.get("email_sent") == True, f"Expected email_sent:true, got: {data}"
        print(f"Partner approved, email_sent: {data.get('email_sent')}")
        
        # Verify user plan upgraded
        response = admin_session.get(f"{BASE_URL}/api/admin/users")
        users = response.json()
        user = next((u for u in users if u["id"] == user_id), None)
        assert user is not None
        assert user["plan"] == "partner", f"Expected plan 'partner', got '{user.get('plan')}'"
        print(f"User plan upgraded to: {user['plan']}")
    
    def test_partner_reject_sends_email(self):
        """POST /api/admin/partners/{id}/reject sends rejection email"""
        # Create a fresh application
        session = requests.Session()
        test_email = f"test_reject_{uuid.uuid4().hex[:8]}@test.com"
        
        # Register and apply
        response = session.post(f"{BASE_URL}/api/auth/register", json={
            "email": test_email,
            "password": "testpass123",
            "name": "Test Reject User"
        })
        assert response.status_code == 200
        
        session.post(f"{BASE_URL}/api/onboarding/plan", json={"plan": "artist"})
        session.post(f"{BASE_URL}/api/onboarding/profile", json={
            "legal_name": "Test Legal",
            "artist_name": "Test Artist"
        })
        session.post(f"{BASE_URL}/api/partner/apply", json={
            "description": "Test for rejection"
        })
        
        # Login as admin
        admin_session = requests.Session()
        admin_session.post(f"{BASE_URL}/api/auth/login", json={
            "email": ADMIN_EMAIL,
            "password": ADMIN_PASSWORD
        })
        
        # Get application ID
        response = admin_session.get(f"{BASE_URL}/api/admin/partners")
        applications = response.json()
        app = next((a for a in applications if a.get("user_email") == test_email), None)
        assert app is not None
        app_id = app["id"]
        
        # Reject
        response = admin_session.post(f"{BASE_URL}/api/admin/partners/{app_id}/reject")
        assert response.status_code == 200, f"Reject failed: {response.text}"
        data = response.json()
        assert data.get("email_sent") == True, f"Expected email_sent:true, got: {data}"
        print(f"Partner rejected, email_sent: {data.get('email_sent')}")


class TestAdminNavItems:
    """Test that admin nav has correct items"""
    
    def test_admin_partners_endpoint(self):
        """Verify /admin/partners endpoint exists"""
        session = requests.Session()
        session.post(f"{BASE_URL}/api/auth/login", json={
            "email": ADMIN_EMAIL,
            "password": ADMIN_PASSWORD
        })
        
        response = session.get(f"{BASE_URL}/api/admin/partners")
        assert response.status_code == 200
        print("Admin partners endpoint working")
    
    def test_admin_tickets_endpoint(self):
        """Verify /admin/tickets endpoint exists"""
        session = requests.Session()
        session.post(f"{BASE_URL}/api/auth/login", json={
            "email": ADMIN_EMAIL,
            "password": ADMIN_PASSWORD
        })
        
        response = session.get(f"{BASE_URL}/api/admin/tickets")
        assert response.status_code == 200
        print("Admin tickets endpoint working")
    
    def test_admin_special_access_endpoint(self):
        """Verify /admin/special-access endpoint exists"""
        session = requests.Session()
        session.post(f"{BASE_URL}/api/auth/login", json={
            "email": ADMIN_EMAIL,
            "password": ADMIN_PASSWORD
        })
        
        response = session.get(f"{BASE_URL}/api/admin/special-access")
        assert response.status_code == 200
        print("Admin special-access endpoint working")
    
    def test_admin_staff_endpoint(self):
        """Verify /admin/staff endpoint exists"""
        session = requests.Session()
        session.post(f"{BASE_URL}/api/auth/login", json={
            "email": ADMIN_EMAIL,
            "password": ADMIN_PASSWORD
        })
        
        response = session.get(f"{BASE_URL}/api/admin/staff")
        assert response.status_code == 200
        print("Admin staff endpoint working")
    
    def test_admin_users_endpoint(self):
        """Verify /admin/users endpoint exists"""
        session = requests.Session()
        session.post(f"{BASE_URL}/api/auth/login", json={
            "email": ADMIN_EMAIL,
            "password": ADMIN_PASSWORD
        })
        
        response = session.get(f"{BASE_URL}/api/admin/users")
        assert response.status_code == 200
        print("Admin users endpoint working")
    
    def test_admin_queue_endpoint(self):
        """Verify /admin/queue endpoint exists"""
        session = requests.Session()
        session.post(f"{BASE_URL}/api/auth/login", json={
            "email": ADMIN_EMAIL,
            "password": ADMIN_PASSWORD
        })
        
        response = session.get(f"{BASE_URL}/api/admin/queue")
        assert response.status_code == 200
        print("Admin queue endpoint working")
    
    def test_admin_export_endpoint(self):
        """Verify /admin/export/pending-count endpoint exists"""
        session = requests.Session()
        session.post(f"{BASE_URL}/api/auth/login", json={
            "email": ADMIN_EMAIL,
            "password": ADMIN_PASSWORD
        })
        
        response = session.get(f"{BASE_URL}/api/admin/export/pending-count")
        assert response.status_code == 200
        print("Admin export endpoint working")


if __name__ == "__main__":
    pytest.main([__file__, "-v"])
