"""
P0 Feature Tests for The Record Base
Tests: Upload Engine Step 2, Admin Special Access, Admin Staff, CSV Export, Email Notifications
"""
import pytest
import requests
import os

BASE_URL = os.environ.get('REACT_APP_BACKEND_URL', '').rstrip('/')

# Admin credentials
ADMIN_EMAIL = os.environ.get("TRB_TEST_ADMIN_EMAIL", "").strip()
ADMIN_PASSWORD = os.environ.get("TRB_TEST_ADMIN_PASSWORD", "")
pytestmark = pytest.mark.skipif(
    not (BASE_URL and ADMIN_EMAIL and ADMIN_PASSWORD),
    reason="Set REACT_APP_BACKEND_URL, TRB_TEST_ADMIN_EMAIL, and TRB_TEST_ADMIN_PASSWORD to run remote integration tests.",
)


class TestAuthAndLogin:
    """Test admin login and authentication"""
    
    def test_api_health(self):
        """Test API is running"""
        response = requests.get(f"{BASE_URL}/api/")
        assert response.status_code == 200
        data = response.json()
        assert data["message"] == "The Record Base API"
        print("API health check passed")
    
    def test_admin_login(self):
        """Test admin login with correct credentials"""
        response = requests.post(f"{BASE_URL}/api/auth/login", json={
            "email": ADMIN_EMAIL,
            "password": ADMIN_PASSWORD
        })
        assert response.status_code == 200
        data = response.json()
        assert "token" in data
        assert data["email"] == ADMIN_EMAIL
        assert data["role"] == "owner"
        print(f"Admin login successful: {data['name']} ({data['role']})")
        return data["token"]


class TestReleaseCreation:
    """Test release creation with new vs existing artist"""
    
    @pytest.fixture
    def auth_token(self):
        """Get admin auth token"""
        response = requests.post(f"{BASE_URL}/api/auth/login", json={
            "email": ADMIN_EMAIL,
            "password": ADMIN_PASSWORD
        })
        if response.status_code == 200:
            return response.json()["token"]
        pytest.skip("Admin login failed")
    
    def test_create_release_new_artist(self, auth_token):
        """Test POST /api/releases with is_new_artist=true stores spotify_uri and apple_uri as null"""
        headers = {"Authorization": f"Bearer {auth_token}"}
        
        release_data = {
            "title": "TEST_New_Artist_Release",
            "genre": "Pop",
            "language": "English",
            "release_date": "2026-03-01",
            "release_time": "00:00",
            "primary_artists": ["TEST_New_Artist"],
            "featured_artists": [],
            "producers": [],
            "remixers": [],
            "spotify_uri": "spotify:artist:should_be_ignored",  # Should be ignored for new artist
            "apple_uri": "apple_id_should_be_ignored",  # Should be ignored for new artist
            "generate_codes": True,
            "credits": [],
            "songwriter_names": [],
            "is_new_artist": True,  # KEY: This is a new artist
            "instagram_handle": "@testartist",
            "tiktok_handle": "@testartist"
        }
        
        response = requests.post(f"{BASE_URL}/api/releases", json=release_data, headers=headers)
        assert response.status_code == 200
        data = response.json()
        assert "id" in data
        release_id = data["id"]
        print(f"Created release: {release_id}")
        
        # Verify the release was stored with null URIs
        get_response = requests.get(f"{BASE_URL}/api/releases/{release_id}", headers=headers)
        assert get_response.status_code == 200
        release = get_response.json()
        
        # KEY ASSERTION: New artist should have null spotify_uri and apple_uri
        assert release["is_new_artist"] == True
        assert release["spotify_uri"] is None, f"Expected spotify_uri to be null for new artist, got: {release['spotify_uri']}"
        assert release["apple_uri"] is None, f"Expected apple_uri to be null for new artist, got: {release['apple_uri']}"
        print(f"Verified: New artist release has spotify_uri=null, apple_uri=null")
        
        return release_id
    
    def test_create_release_existing_artist(self, auth_token):
        """Test POST /api/releases with is_new_artist=false preserves spotify_uri and apple_uri"""
        headers = {"Authorization": f"Bearer {auth_token}"}
        
        release_data = {
            "title": "TEST_Existing_Artist_Release",
            "genre": "Rock",
            "language": "English",
            "release_date": "2026-03-15",
            "release_time": "00:00",
            "primary_artists": ["TEST_Existing_Artist"],
            "featured_artists": [],
            "producers": [],
            "remixers": [],
            "spotify_uri": "spotify:artist:1234567890",  # Should be preserved
            "apple_uri": "apple_artist_id_123",  # Should be preserved
            "generate_codes": True,
            "credits": [],
            "songwriter_names": [],
            "is_new_artist": False,  # KEY: This is an existing artist
            "instagram_handle": "@existingartist",
            "tiktok_handle": "@existingartist"
        }
        
        response = requests.post(f"{BASE_URL}/api/releases", json=release_data, headers=headers)
        assert response.status_code == 200
        data = response.json()
        release_id = data["id"]
        print(f"Created release: {release_id}")
        
        # Verify the release was stored with URIs
        get_response = requests.get(f"{BASE_URL}/api/releases/{release_id}", headers=headers)
        assert get_response.status_code == 200
        release = get_response.json()
        
        # KEY ASSERTION: Existing artist should have spotify_uri and apple_uri preserved
        assert release["is_new_artist"] == False
        assert release["spotify_uri"] == "spotify:artist:1234567890", f"Expected spotify_uri to be preserved, got: {release['spotify_uri']}"
        assert release["apple_uri"] == "apple_artist_id_123", f"Expected apple_uri to be preserved, got: {release['apple_uri']}"
        print(f"Verified: Existing artist release has spotify_uri and apple_uri preserved")
        
        return release_id


class TestAdminSpecialAccess:
    """Test Admin Special Access page endpoints"""
    
    @pytest.fixture
    def auth_token(self):
        """Get admin auth token"""
        response = requests.post(f"{BASE_URL}/api/auth/login", json={
            "email": ADMIN_EMAIL,
            "password": ADMIN_PASSWORD
        })
        if response.status_code == 200:
            return response.json()["token"]
        pytest.skip("Admin login failed")
    
    def test_get_special_access_requests(self, auth_token):
        """Test GET /api/admin/special-access returns request list"""
        headers = {"Authorization": f"Bearer {auth_token}"}
        
        response = requests.get(f"{BASE_URL}/api/admin/special-access", headers=headers)
        assert response.status_code == 200
        data = response.json()
        assert isinstance(data, list)
        print(f"Found {len(data)} special access requests")
        
        # Check structure if there are requests
        if len(data) > 0:
            req = data[0]
            assert "id" in req
            assert "type" in req
            assert "status" in req
            assert "user_email" in req
            print(f"Sample request: type={req['type']}, status={req['status']}")
        
        return data
    
    def test_update_special_access_approved(self, auth_token):
        """Test PATCH /api/admin/special-access/{id}?status=approved returns email_sent:true"""
        headers = {"Authorization": f"Bearer {auth_token}"}
        
        # First get existing requests
        get_response = requests.get(f"{BASE_URL}/api/admin/special-access", headers=headers)
        requests_list = get_response.json()
        
        if len(requests_list) == 0:
            # Create a test request first
            print("No existing requests, creating test YouTube OAC request...")
            create_response = requests.post(f"{BASE_URL}/api/tools/youtube-oac-request", 
                json={
                    "channel_id": "UC_TEST_CHANNEL_123",
                    "topic_link": "https://youtube.com/channel/test",
                    "release_id": "test-release-id"
                },
                headers=headers
            )
            assert create_response.status_code == 200
            
            # Get the new request
            get_response = requests.get(f"{BASE_URL}/api/admin/special-access", headers=headers)
            requests_list = get_response.json()
        
        # Find a pending request or use the first one
        test_request = None
        for req in requests_list:
            if req["status"] == "pending":
                test_request = req
                break
        
        if not test_request and len(requests_list) > 0:
            test_request = requests_list[0]
        
        if not test_request:
            pytest.skip("No special access requests available for testing")
        
        request_id = test_request["id"]
        print(f"Testing approval on request: {request_id}")
        
        # Update to approved
        response = requests.patch(
            f"{BASE_URL}/api/admin/special-access/{request_id}?status=approved",
            headers=headers
        )
        assert response.status_code == 200
        data = response.json()
        
        # KEY ASSERTION: email_sent should be true
        assert "email_sent" in data, "Response should contain email_sent field"
        assert data["email_sent"] == True, f"Expected email_sent=true, got: {data['email_sent']}"
        print(f"Verified: Special access approval returns email_sent=true")
        
        return data


class TestAdminStaff:
    """Test Admin Staff management endpoints"""
    
    @pytest.fixture
    def auth_token(self):
        """Get admin auth token"""
        response = requests.post(f"{BASE_URL}/api/auth/login", json={
            "email": ADMIN_EMAIL,
            "password": ADMIN_PASSWORD
        })
        if response.status_code == 200:
            return response.json()["token"]
        pytest.skip("Admin login failed")
    
    def test_get_staff_list(self, auth_token):
        """Test GET /api/admin/staff returns staff list with 'id' field properly populated"""
        headers = {"Authorization": f"Bearer {auth_token}"}
        
        response = requests.get(f"{BASE_URL}/api/admin/staff", headers=headers)
        assert response.status_code == 200
        data = response.json()
        assert isinstance(data, list)
        print(f"Found {len(data)} staff members")
        
        # KEY ASSERTION: Each staff member should have 'id' field (not MISSING)
        for staff in data:
            assert "id" in staff, f"Staff member missing 'id' field: {staff}"
            assert staff["id"] is not None, f"Staff member has null 'id': {staff}"
            assert staff["id"] != "MISSING", f"Staff member has 'MISSING' id: {staff}"
            assert len(staff["id"]) > 0, f"Staff member has empty 'id': {staff}"
            print(f"Staff: {staff['name']} ({staff['role']}) - id: {staff['id'][:8]}...")
        
        # Verify Jaxon (owner) is in the list
        owner_found = False
        for staff in data:
            if staff["email"] == ADMIN_EMAIL and staff["role"] == "owner":
                owner_found = True
                print(f"Verified: Owner (Jaxon) found in staff list")
                break
        
        assert owner_found, "Owner (Jaxon) should be in staff list"
        
        return data
    
    def test_create_staff_member(self, auth_token):
        """Test POST /api/admin/staff creates new staff member"""
        headers = {"Authorization": f"Bearer {auth_token}"}
        
        import uuid
        test_email = f"test_staff_{uuid.uuid4().hex[:8]}@therecordbase.com"
        
        staff_data = {
            "name": "TEST Staff Member",
            "email": test_email,
            "password": "testpassword123",
            "role": "qc_officer"
        }
        
        response = requests.post(f"{BASE_URL}/api/admin/staff", json=staff_data, headers=headers)
        assert response.status_code == 200
        data = response.json()
        assert "id" in data
        print(f"Created staff member: {data['id']}")
        
        # Verify staff member appears in list
        get_response = requests.get(f"{BASE_URL}/api/admin/staff", headers=headers)
        staff_list = get_response.json()
        
        found = False
        for staff in staff_list:
            if staff["email"] == test_email:
                found = True
                assert staff["role"] == "qc_officer"
                print(f"Verified: New staff member found in list")
                break
        
        assert found, "New staff member should appear in staff list"
        
        return data["id"]


class TestCSVExport:
    """Test CSV export functionality"""
    
    @pytest.fixture
    def auth_token(self):
        """Get admin auth token"""
        response = requests.post(f"{BASE_URL}/api/auth/login", json={
            "email": ADMIN_EMAIL,
            "password": ADMIN_PASSWORD
        })
        if response.status_code == 200:
            return response.json()["token"]
        pytest.skip("Admin login failed")
    
    def test_csv_export_new_artist_blank_uris(self, auth_token):
        """Test GET /api/admin/export/csv returns CSV where new artist rows have blank spotify_uri and apple_uri"""
        headers = {"Authorization": f"Bearer {auth_token}"}
        
        response = requests.get(f"{BASE_URL}/api/admin/export/csv", headers=headers)
        assert response.status_code == 200
        assert "text/csv" in response.headers.get("Content-Type", "")
        
        csv_content = response.text
        lines = csv_content.strip().split('\n')
        
        # Parse header
        header = lines[0].split(',')
        print(f"CSV Headers: {header}")
        
        # Find column indices
        spotify_idx = header.index("spotify_uri") if "spotify_uri" in header else -1
        apple_idx = header.index("apple_uri") if "apple_uri" in header else -1
        is_new_idx = header.index("is_new_artist") if "is_new_artist" in header else -1
        title_idx = header.index("title") if "title" in header else 0
        
        assert spotify_idx >= 0, "CSV should have spotify_uri column"
        assert apple_idx >= 0, "CSV should have apple_uri column"
        assert is_new_idx >= 0, "CSV should have is_new_artist column"
        
        print(f"CSV has {len(lines) - 1} data rows")
        
        # Check each row
        for i, line in enumerate(lines[1:], 1):
            # Simple CSV parsing (doesn't handle quoted commas)
            cols = line.split(',')
            if len(cols) > max(spotify_idx, apple_idx, is_new_idx):
                is_new = cols[is_new_idx].strip().upper()
                spotify = cols[spotify_idx].strip()
                apple = cols[apple_idx].strip()
                title = cols[title_idx].strip() if title_idx < len(cols) else "Unknown"
                
                if is_new == "YES":
                    # KEY ASSERTION: New artist should have blank URIs
                    assert spotify == "", f"Row {i} ({title}): New artist should have blank spotify_uri, got: '{spotify}'"
                    assert apple == "", f"Row {i} ({title}): New artist should have blank apple_uri, got: '{apple}'"
                    print(f"Row {i} ({title}): New artist - URIs correctly blank")
                elif is_new == "NO":
                    # Existing artist may have URIs populated
                    print(f"Row {i} ({title}): Existing artist - spotify_uri='{spotify}', apple_uri='{apple}'")
        
        print("CSV export validation passed")
        return csv_content


class TestAdminNavigation:
    """Test admin navigation has all 6 items"""
    
    @pytest.fixture
    def auth_token(self):
        """Get admin auth token"""
        response = requests.post(f"{BASE_URL}/api/auth/login", json={
            "email": ADMIN_EMAIL,
            "password": ADMIN_PASSWORD
        })
        if response.status_code == 200:
            return response.json()["token"]
        pytest.skip("Admin login failed")
    
    def test_admin_endpoints_accessible(self, auth_token):
        """Test all admin endpoints are accessible"""
        headers = {"Authorization": f"Bearer {auth_token}"}
        
        admin_endpoints = [
            ("/api/admin/queue", "Queue"),
            ("/api/admin/partners", "Partners"),
            ("/api/admin/tickets", "Tickets"),
            ("/api/admin/export/csv", "Export"),
            ("/api/admin/special-access", "Special Access"),
            ("/api/admin/staff", "Staff"),
        ]
        
        for endpoint, name in admin_endpoints:
            response = requests.get(f"{BASE_URL}{endpoint}", headers=headers)
            assert response.status_code == 200, f"{name} endpoint ({endpoint}) should return 200, got {response.status_code}"
            print(f"Admin endpoint '{name}' ({endpoint}) accessible: OK")
        
        print("All 6 admin endpoints accessible")


if __name__ == "__main__":
    pytest.main([__file__, "-v", "--tb=short"])
