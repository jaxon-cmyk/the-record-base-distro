"""
Backend API Tests - Iteration 3
Testing: Pricing ($0/$0/$10), Release Delete, Password Reset, Admin features
"""
import pytest
import requests
import os

BASE_URL = os.environ.get('REACT_APP_BACKEND_URL', '').rstrip('/')

# Test credentials
ADMIN_EMAIL = os.environ.get("TRB_TEST_ADMIN_EMAIL", "").strip()
ADMIN_PASSWORD = os.environ.get("TRB_TEST_ADMIN_PASSWORD", "")
pytestmark = pytest.mark.skipif(
    not (BASE_URL and ADMIN_EMAIL and ADMIN_PASSWORD),
    reason="Set REACT_APP_BACKEND_URL, TRB_TEST_ADMIN_EMAIL, and TRB_TEST_ADMIN_PASSWORD to run remote integration tests.",
)

class TestHealthAndAuth:
    """Health check and authentication tests"""
    
    def test_api_health(self):
        """Test API is running"""
        response = requests.get(f"{BASE_URL}/api/")
        assert response.status_code == 200
        data = response.json()
        assert "message" in data
        print(f"✓ API health check passed: {data['message']}")
    
    def test_admin_login(self):
        """Test admin login with correct credentials"""
        response = requests.post(f"{BASE_URL}/api/auth/login", json={
            "email": ADMIN_EMAIL,
            "password": ADMIN_PASSWORD
        })
        assert response.status_code == 200
        data = response.json()
        assert "token" in data
        assert data["role"] == "owner"
        assert data["email"] == ADMIN_EMAIL
        print(f"✓ Admin login successful: {data['name']} ({data['role']})")
        return data["token"]
    
    def test_admin_login_wrong_password(self):
        """Test login with wrong password returns 401"""
        response = requests.post(f"{BASE_URL}/api/auth/login", json={
            "email": ADMIN_EMAIL,
            "password": "wrongpassword"
        })
        assert response.status_code == 401
        print("✓ Wrong password correctly rejected")


class TestPasswordReset:
    """Password reset flow tests"""
    
    def test_forgot_password_endpoint(self):
        """Test forgot password endpoint returns success (prevents email enumeration)"""
        response = requests.post(f"{BASE_URL}/api/auth/forgot-password", json={
            "email": "test@example.com"
        })
        assert response.status_code == 200
        data = response.json()
        assert "message" in data
        print(f"✓ Forgot password endpoint works: {data['message']}")
    
    def test_forgot_password_with_existing_email(self):
        """Test forgot password with admin email"""
        response = requests.post(f"{BASE_URL}/api/auth/forgot-password", json={
            "email": ADMIN_EMAIL
        })
        assert response.status_code == 200
        data = response.json()
        assert "message" in data
        print(f"✓ Forgot password for existing email: {data['message']}")
    
    def test_reset_password_invalid_token(self):
        """Test reset password with invalid token returns 400"""
        response = requests.post(f"{BASE_URL}/api/auth/reset-password", json={
            "token": "invalid_token_12345",
            "password": "newpassword123"
        })
        assert response.status_code == 400
        data = response.json()
        assert "detail" in data
        print(f"✓ Invalid token correctly rejected: {data['detail']}")


class TestReleaseDelete:
    """Release deletion tests"""
    
    @pytest.fixture
    def admin_session(self):
        """Get authenticated admin session"""
        session = requests.Session()
        response = session.post(f"{BASE_URL}/api/auth/login", json={
            "email": ADMIN_EMAIL,
            "password": ADMIN_PASSWORD
        })
        assert response.status_code == 200
        token = response.json()["token"]
        session.headers.update({"Authorization": f"Bearer {token}"})
        return session
    
    @pytest.fixture
    def test_user_session(self):
        """Create and login a test user"""
        session = requests.Session()
        import uuid
        test_email = f"test_delete_{uuid.uuid4().hex[:8]}@example.com"
        
        # Register
        response = session.post(f"{BASE_URL}/api/auth/register", json={
            "email": test_email,
            "password": "testpass123",
            "name": "Test Delete User"
        })
        if response.status_code == 200:
            token = response.json()["token"]
            session.headers.update({"Authorization": f"Bearer {token}"})
            return session, response.json()["id"]
        return None, None
    
    def test_create_and_delete_release_as_user(self, test_user_session):
        """Test user can create and delete their own release"""
        session, user_id = test_user_session
        if not session:
            pytest.skip("Could not create test user")
        
        # Create release
        release_data = {
            "title": "TEST_Delete_Release",
            "genre": "Pop",
            "language": "English",
            "release_date": "2026-03-01",
            "primary_artists": ["Test Artist"],
            "generate_codes": True
        }
        create_response = session.post(f"{BASE_URL}/api/releases", json=release_data)
        assert create_response.status_code == 200
        release_id = create_response.json()["id"]
        print(f"✓ Created test release: {release_id}")
        
        # Delete release
        delete_response = session.delete(f"{BASE_URL}/api/releases/{release_id}")
        assert delete_response.status_code == 200
        data = delete_response.json()
        assert data["message"] == "Release deleted"
        print(f"✓ User deleted their own release: {release_id}")
        
        # Verify deletion
        get_response = session.get(f"{BASE_URL}/api/releases/{release_id}")
        assert get_response.status_code == 404
        print("✓ Release confirmed deleted (404)")
    
    def test_admin_can_delete_any_release(self, admin_session, test_user_session):
        """Test admin can delete any user's release"""
        user_session, user_id = test_user_session
        if not user_session:
            pytest.skip("Could not create test user")
        
        # Create release as user
        release_data = {
            "title": "TEST_Admin_Delete_Release",
            "genre": "Rock",
            "language": "English",
            "release_date": "2026-03-01",
            "primary_artists": ["Test Artist"],
            "generate_codes": True
        }
        create_response = user_session.post(f"{BASE_URL}/api/releases", json=release_data)
        assert create_response.status_code == 200
        release_id = create_response.json()["id"]
        print(f"✓ User created release: {release_id}")
        
        # Admin deletes user's release
        delete_response = admin_session.delete(f"{BASE_URL}/api/releases/{release_id}")
        assert delete_response.status_code == 200
        data = delete_response.json()
        assert data["message"] == "Release deleted"
        print(f"✓ Admin deleted user's release: {release_id}")


class TestAdminFeatures:
    """Admin panel feature tests"""
    
    @pytest.fixture
    def admin_session(self):
        """Get authenticated admin session"""
        session = requests.Session()
        response = session.post(f"{BASE_URL}/api/auth/login", json={
            "email": ADMIN_EMAIL,
            "password": ADMIN_PASSWORD
        })
        assert response.status_code == 200
        token = response.json()["token"]
        session.headers.update({"Authorization": f"Bearer {token}"})
        return session
    
    def test_admin_queue_access(self, admin_session):
        """Test admin can access release queue"""
        response = admin_session.get(f"{BASE_URL}/api/admin/queue")
        assert response.status_code == 200
        data = response.json()
        assert isinstance(data, list)
        print(f"✓ Admin queue accessible, {len(data)} pending releases")
    
    def test_admin_partners_access(self, admin_session):
        """Test admin can access partner applications"""
        response = admin_session.get(f"{BASE_URL}/api/admin/partners")
        assert response.status_code == 200
        data = response.json()
        assert isinstance(data, list)
        print(f"✓ Admin partners accessible, {len(data)} applications")
    
    def test_admin_tickets_access(self, admin_session):
        """Test admin can access support tickets"""
        response = admin_session.get(f"{BASE_URL}/api/admin/tickets")
        assert response.status_code == 200
        data = response.json()
        assert isinstance(data, list)
        print(f"✓ Admin tickets accessible, {len(data)} tickets")
    
    def test_admin_special_access_requests(self, admin_session):
        """Test admin can access special access requests"""
        response = admin_session.get(f"{BASE_URL}/api/admin/special-access")
        assert response.status_code == 200
        data = response.json()
        assert isinstance(data, list)
        print(f"✓ Admin special access accessible, {len(data)} requests")
    
    def test_admin_staff_access(self, admin_session):
        """Test admin can access staff management"""
        response = admin_session.get(f"{BASE_URL}/api/admin/staff")
        assert response.status_code == 200
        data = response.json()
        assert isinstance(data, list)
        print(f"✓ Admin staff accessible, {len(data)} staff members")
    
    def test_admin_csv_export(self, admin_session):
        """Test admin can export CSV"""
        response = admin_session.get(f"{BASE_URL}/api/admin/export/csv")
        assert response.status_code == 200
        assert "text/csv" in response.headers.get("Content-Type", "")
        print("✓ Admin CSV export works")


class TestPartnerApplication:
    """Partner application tests"""
    
    @pytest.fixture
    def user_session(self):
        """Create and login a test user"""
        session = requests.Session()
        import uuid
        test_email = f"test_partner_{uuid.uuid4().hex[:8]}@example.com"
        
        response = session.post(f"{BASE_URL}/api/auth/register", json={
            "email": test_email,
            "password": "testpass123",
            "name": "Test Partner User"
        })
        if response.status_code == 200:
            token = response.json()["token"]
            session.headers.update({"Authorization": f"Bearer {token}"})
            return session
        return None
    
    def test_partner_application_submit(self, user_session):
        """Test user can submit partner application"""
        if not user_session:
            pytest.skip("Could not create test user")
        
        response = user_session.post(f"{BASE_URL}/api/partner/apply", json={
            "instagram": "@testartist",
            "spotify": "spotify:artist:test123",
            "youtube": "https://youtube.com/test",
            "monthly_listeners": 5000,
            "description": "Test application for partner program"
        })
        assert response.status_code == 200
        data = response.json()
        assert data["message"] == "Application submitted"
        print("✓ Partner application submitted successfully")


class TestOnboarding:
    """Onboarding flow tests"""
    
    @pytest.fixture
    def new_user_session(self):
        """Create a new user for onboarding tests"""
        session = requests.Session()
        import uuid
        test_email = f"test_onboard_{uuid.uuid4().hex[:8]}@example.com"
        
        response = session.post(f"{BASE_URL}/api/auth/register", json={
            "email": test_email,
            "password": "testpass123",
            "name": "Test Onboard User"
        })
        if response.status_code == 200:
            token = response.json()["token"]
            session.headers.update({"Authorization": f"Bearer {token}"})
            return session
        return None
    
    def test_set_artist_plan(self, new_user_session):
        """Test setting artist plan (free)"""
        if not new_user_session:
            pytest.skip("Could not create test user")
        
        response = new_user_session.post(f"{BASE_URL}/api/onboarding/plan", json={
            "plan": "artist"
        })
        assert response.status_code == 200
        data = response.json()
        assert data["plan"] == "artist"
        print("✓ Artist plan (free) set successfully")
    
    def test_set_label_plan(self, new_user_session):
        """Test setting label plan ($10/year)"""
        if not new_user_session:
            pytest.skip("Could not create test user")
        
        response = new_user_session.post(f"{BASE_URL}/api/onboarding/plan", json={
            "plan": "label"
        })
        assert response.status_code == 200
        data = response.json()
        assert data["plan"] == "label"
        print("✓ Label plan ($10/year) set successfully")


if __name__ == "__main__":
    pytest.main([__file__, "-v", "--tb=short"])
