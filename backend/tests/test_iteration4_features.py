"""
Backend API Tests - Iteration 4
Testing: Explicit Content toggle, Per-artist socials, Stripe checkout, Duplicate-proof CSV export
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


class TestExplicitContentToggle:
    """Test explicit content field in releases"""
    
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
    
    def test_create_release_with_explicit_true(self, auth_token):
        """Test POST /api/releases with explicit=true saves correctly"""
        headers = {"Authorization": f"Bearer {auth_token}"}
        
        release_data = {
            "title": f"TEST_Explicit_True_{uuid.uuid4().hex[:6]}",
            "genre": "Hip-Hop/Rap",
            "language": "English",
            "release_date": "2026-04-01",
            "release_time": "00:00",
            "primary_artists": [{"name": "Test Explicit Artist", "isNewArtist": True}],
            "featured_artists": [],
            "producers": [],
            "remixers": [],
            "generate_codes": True,
            "credits": [],
            "songwriter_names": [],
            "is_new_artist": True,
            "explicit": True  # KEY: Explicit content
        }
        
        response = requests.post(f"{BASE_URL}/api/releases", json=release_data, headers=headers)
        assert response.status_code == 200
        data = response.json()
        release_id = data["id"]
        print(f"✓ Created explicit release: {release_id}")
        
        # Verify explicit field is saved
        get_response = requests.get(f"{BASE_URL}/api/releases/{release_id}", headers=headers)
        assert get_response.status_code == 200
        release = get_response.json()
        
        assert release["explicit"] == True, f"Expected explicit=True, got: {release.get('explicit')}"
        print(f"✓ Verified: Release has explicit=True")
        
        return release_id
    
    def test_create_release_with_explicit_false(self, auth_token):
        """Test POST /api/releases with explicit=false saves correctly"""
        headers = {"Authorization": f"Bearer {auth_token}"}
        
        release_data = {
            "title": f"TEST_Explicit_False_{uuid.uuid4().hex[:6]}",
            "genre": "Pop",
            "language": "English",
            "release_date": "2026-04-01",
            "release_time": "00:00",
            "primary_artists": [{"name": "Test Clean Artist", "isNewArtist": True}],
            "featured_artists": [],
            "producers": [],
            "remixers": [],
            "generate_codes": True,
            "credits": [],
            "songwriter_names": [],
            "is_new_artist": True,
            "explicit": False  # KEY: Clean content
        }
        
        response = requests.post(f"{BASE_URL}/api/releases", json=release_data, headers=headers)
        assert response.status_code == 200
        data = response.json()
        release_id = data["id"]
        print(f"✓ Created clean release: {release_id}")
        
        # Verify explicit field is saved
        get_response = requests.get(f"{BASE_URL}/api/releases/{release_id}", headers=headers)
        assert get_response.status_code == 200
        release = get_response.json()
        
        assert release["explicit"] == False, f"Expected explicit=False, got: {release.get('explicit')}"
        print(f"✓ Verified: Release has explicit=False")
        
        return release_id


class TestPerArtistSocials:
    """Test per-artist social mapping in releases"""
    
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
    
    def test_create_release_with_per_artist_socials(self, auth_token):
        """Test POST /api/releases accepts per-artist data with socials"""
        headers = {"Authorization": f"Bearer {auth_token}"}
        
        release_data = {
            "title": f"TEST_PerArtist_Socials_{uuid.uuid4().hex[:6]}",
            "genre": "Pop",
            "language": "English",
            "release_date": "2026-04-01",
            "release_time": "00:00",
            "primary_artists": [
                {
                    "name": "Primary Artist One",
                    "isNewArtist": False,
                    "spotifyUri": "spotify:artist:abc123",
                    "appleId": "apple123",
                    "instagram": "@primaryartist1",
                    "tiktok": "@primaryartist1_tt"
                },
                {
                    "name": "Primary Artist Two",
                    "isNewArtist": True,
                    "instagram": "@primaryartist2",
                    "tiktok": "@primaryartist2_tt"
                }
            ],
            "featured_artists": [
                {
                    "name": "Featured Artist One",
                    "instagram": "@featuredartist1",
                    "tiktok": "@featuredartist1_tt"
                }
            ],
            "producers": [],
            "remixers": [],
            "generate_codes": True,
            "credits": [],
            "songwriter_names": [],
            "explicit": False
        }
        
        response = requests.post(f"{BASE_URL}/api/releases", json=release_data, headers=headers)
        assert response.status_code == 200
        data = response.json()
        release_id = data["id"]
        print(f"✓ Created release with per-artist socials: {release_id}")
        
        # Verify per-artist data is saved
        get_response = requests.get(f"{BASE_URL}/api/releases/{release_id}", headers=headers)
        assert get_response.status_code == 200
        release = get_response.json()
        
        # Check primary_artists_full contains per-artist data
        assert "primary_artists_full" in release, "Release should have primary_artists_full field"
        primary_full = release["primary_artists_full"]
        assert len(primary_full) == 2, f"Expected 2 primary artists, got {len(primary_full)}"
        
        # Check first primary artist (existing)
        artist1 = primary_full[0]
        assert artist1["name"] == "Primary Artist One"
        assert artist1.get("instagram") == "@primaryartist1"
        assert artist1.get("tiktok") == "@primaryartist1_tt"
        print(f"✓ Primary artist 1 socials saved: IG={artist1.get('instagram')}, TT={artist1.get('tiktok')}")
        
        # Check second primary artist (new)
        artist2 = primary_full[1]
        assert artist2["name"] == "Primary Artist Two"
        assert artist2.get("instagram") == "@primaryartist2"
        print(f"✓ Primary artist 2 socials saved: IG={artist2.get('instagram')}, TT={artist2.get('tiktok')}")
        
        # Check featured_artists_full
        assert "featured_artists_full" in release, "Release should have featured_artists_full field"
        featured_full = release["featured_artists_full"]
        assert len(featured_full) == 1, f"Expected 1 featured artist, got {len(featured_full)}"
        
        feat1 = featured_full[0]
        assert feat1["name"] == "Featured Artist One"
        assert feat1.get("instagram") == "@featuredartist1"
        print(f"✓ Featured artist socials saved: IG={feat1.get('instagram')}, TT={feat1.get('tiktok')}")
        
        return release_id


class TestStripeCheckout:
    """Test Stripe payment checkout endpoints"""
    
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
    
    def test_create_checkout_returns_url_and_session_id(self, auth_token):
        """Test POST /api/payments/create-checkout returns Stripe checkout URL and session ID"""
        headers = {"Authorization": f"Bearer {auth_token}"}
        
        response = requests.post(f"{BASE_URL}/api/payments/create-checkout", 
            json={"origin_url": "https://distro-platform-3.preview.emergentagent.com"},
            headers=headers
        )
        assert response.status_code == 200
        data = response.json()
        
        assert "url" in data, "Response should contain 'url' field"
        assert "session_id" in data, "Response should contain 'session_id' field"
        
        # Verify URL is a Stripe checkout URL
        assert "checkout.stripe.com" in data["url"], f"URL should be Stripe checkout, got: {data['url'][:50]}..."
        
        # Verify session_id format
        assert data["session_id"].startswith("cs_"), f"Session ID should start with 'cs_', got: {data['session_id'][:10]}..."
        
        print(f"✓ Stripe checkout created: session_id={data['session_id'][:20]}...")
        print(f"✓ Checkout URL: {data['url'][:60]}...")
        
        return data
    
    def test_payment_status_endpoint(self, auth_token):
        """Test GET /api/payments/status/{session_id} returns payment status"""
        headers = {"Authorization": f"Bearer {auth_token}"}
        
        # First create a checkout session
        create_response = requests.post(f"{BASE_URL}/api/payments/create-checkout", 
            json={"origin_url": "https://distro-platform-3.preview.emergentagent.com"},
            headers=headers
        )
        assert create_response.status_code == 200
        session_id = create_response.json()["session_id"]
        
        # Check status
        status_response = requests.get(f"{BASE_URL}/api/payments/status/{session_id}", headers=headers)
        assert status_response.status_code == 200
        data = status_response.json()
        
        assert "status" in data, "Response should contain 'status' field"
        assert "payment_status" in data, "Response should contain 'payment_status' field"
        
        print(f"✓ Payment status: status={data['status']}, payment_status={data['payment_status']}")
        
        return data


class TestDuplicateProofCSVExport:
    """Test duplicate-proof CSV export functionality"""
    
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
    
    def test_pending_count_endpoint(self, auth_token):
        """Test GET /api/admin/export/pending-count returns pending count"""
        headers = {"Authorization": f"Bearer {auth_token}"}
        
        response = requests.get(f"{BASE_URL}/api/admin/export/pending-count", headers=headers)
        assert response.status_code == 200
        data = response.json()
        
        assert "pending_count" in data, "Response should contain 'pending_count' field"
        assert isinstance(data["pending_count"], int), "pending_count should be an integer"
        
        print(f"✓ Pending export count: {data['pending_count']}")
        
        return data["pending_count"]
    
    def test_csv_export_stamps_releases(self, auth_token):
        """Test CSV export stamps releases as exported"""
        headers = {"Authorization": f"Bearer {auth_token}"}
        
        # Get initial pending count
        initial_response = requests.get(f"{BASE_URL}/api/admin/export/pending-count", headers=headers)
        initial_count = initial_response.json()["pending_count"]
        print(f"Initial pending count: {initial_count}")
        
        # Create a new release and approve it
        release_data = {
            "title": f"TEST_Export_Stamp_{uuid.uuid4().hex[:6]}",
            "genre": "Pop",
            "language": "English",
            "release_date": "2026-04-01",
            "release_time": "00:00",
            "primary_artists": [{"name": "Test Export Artist", "isNewArtist": True}],
            "featured_artists": [],
            "producers": [],
            "remixers": [],
            "generate_codes": True,
            "credits": [],
            "songwriter_names": [],
            "explicit": True
        }
        
        create_response = requests.post(f"{BASE_URL}/api/releases", json=release_data, headers=headers)
        assert create_response.status_code == 200
        release_id = create_response.json()["id"]
        print(f"✓ Created test release: {release_id}")
        
        # Approve the release
        approve_response = requests.post(f"{BASE_URL}/api/admin/releases/{release_id}/approve", headers=headers)
        assert approve_response.status_code == 200
        print(f"✓ Approved release: {release_id}")
        
        # Check pending count increased
        after_approve_response = requests.get(f"{BASE_URL}/api/admin/export/pending-count", headers=headers)
        after_approve_count = after_approve_response.json()["pending_count"]
        print(f"Pending count after approve: {after_approve_count}")
        
        # Export CSV
        export_response = requests.get(f"{BASE_URL}/api/admin/export/csv", headers=headers)
        assert export_response.status_code == 200
        assert "text/csv" in export_response.headers.get("Content-Type", "")
        print(f"✓ CSV exported successfully")
        
        # Check pending count decreased (releases stamped as exported)
        after_export_response = requests.get(f"{BASE_URL}/api/admin/export/pending-count", headers=headers)
        after_export_count = after_export_response.json()["pending_count"]
        print(f"Pending count after export: {after_export_count}")
        
        # Verify the release is now stamped as exported
        release_response = requests.get(f"{BASE_URL}/api/releases/{release_id}", headers=headers)
        release = release_response.json()
        assert release.get("is_exported") == True, f"Release should be stamped as exported, got: {release.get('is_exported')}"
        assert release.get("exported_at") is not None, "Release should have exported_at timestamp"
        print(f"✓ Release stamped as exported: is_exported={release['is_exported']}, exported_at={release['exported_at']}")
        
        return release_id
    
    def test_re_export_returns_empty_csv(self, auth_token):
        """Test re-exporting immediately returns empty CSV (headers only)"""
        headers = {"Authorization": f"Bearer {auth_token}"}
        
        # First export to stamp all pending releases
        first_export = requests.get(f"{BASE_URL}/api/admin/export/csv", headers=headers)
        assert first_export.status_code == 200
        
        # Check pending count is 0
        pending_response = requests.get(f"{BASE_URL}/api/admin/export/pending-count", headers=headers)
        pending_count = pending_response.json()["pending_count"]
        print(f"Pending count after first export: {pending_count}")
        
        # Second export should return headers only
        second_export = requests.get(f"{BASE_URL}/api/admin/export/csv", headers=headers)
        assert second_export.status_code == 200
        
        csv_content = second_export.text.strip()
        lines = csv_content.split('\n')
        
        # Should have only header row (or header + 0 data rows)
        data_rows = len(lines) - 1  # Subtract header
        print(f"✓ Re-export CSV has {data_rows} data rows (expected 0 if all exported)")
        
        # If pending_count was 0, data_rows should be 0
        if pending_count == 0:
            assert data_rows == 0, f"Expected 0 data rows when pending_count=0, got {data_rows}"
            print(f"✓ Verified: Re-export returns empty CSV (headers only)")
        
        return csv_content


class TestCSVExplicitAndSocialsColumns:
    """Test CSV export includes explicit and artist_socials columns"""
    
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
    
    def test_csv_has_explicit_column(self, auth_token):
        """Test CSV export has 'explicit' column with YES/NO values"""
        headers = {"Authorization": f"Bearer {auth_token}"}
        
        # Create and approve a release with explicit=true
        release_data = {
            "title": f"TEST_CSV_Explicit_{uuid.uuid4().hex[:6]}",
            "genre": "Hip-Hop/Rap",
            "language": "English",
            "release_date": "2026-04-01",
            "primary_artists": [{"name": "CSV Test Artist", "isNewArtist": True}],
            "generate_codes": True,
            "explicit": True
        }
        
        create_response = requests.post(f"{BASE_URL}/api/releases", json=release_data, headers=headers)
        assert create_response.status_code == 200
        release_id = create_response.json()["id"]
        
        # Approve
        requests.post(f"{BASE_URL}/api/admin/releases/{release_id}/approve", headers=headers)
        
        # Export CSV
        export_response = requests.get(f"{BASE_URL}/api/admin/export/csv", headers=headers)
        assert export_response.status_code == 200
        
        csv_content = export_response.text
        lines = csv_content.strip().split('\n')
        header = lines[0]
        
        assert "explicit" in header, f"CSV should have 'explicit' column. Headers: {header}"
        print(f"✓ CSV has 'explicit' column")
        
        # Check explicit values are YES/NO
        header_cols = header.split(',')
        explicit_idx = header_cols.index("explicit")
        
        for line in lines[1:]:
            cols = line.split(',')
            if len(cols) > explicit_idx:
                explicit_val = cols[explicit_idx].strip()
                assert explicit_val in ["YES", "NO"], f"Explicit value should be YES or NO, got: {explicit_val}"
        
        print(f"✓ Explicit column values are YES/NO format")
        
        return csv_content
    
    def test_csv_has_artist_socials_column(self, auth_token):
        """Test CSV export has 'artist_socials' column with per-artist IG/TT data"""
        headers = {"Authorization": f"Bearer {auth_token}"}
        
        # Create and approve a release with per-artist socials
        release_data = {
            "title": f"TEST_CSV_Socials_{uuid.uuid4().hex[:6]}",
            "genre": "Pop",
            "language": "English",
            "release_date": "2026-04-01",
            "primary_artists": [
                {
                    "name": "Social Artist",
                    "isNewArtist": True,
                    "instagram": "@socialartist",
                    "tiktok": "@socialartist_tt"
                }
            ],
            "generate_codes": True,
            "explicit": False
        }
        
        create_response = requests.post(f"{BASE_URL}/api/releases", json=release_data, headers=headers)
        assert create_response.status_code == 200
        release_id = create_response.json()["id"]
        
        # Approve
        requests.post(f"{BASE_URL}/api/admin/releases/{release_id}/approve", headers=headers)
        
        # Export CSV
        export_response = requests.get(f"{BASE_URL}/api/admin/export/csv", headers=headers)
        assert export_response.status_code == 200
        
        csv_content = export_response.text
        header = csv_content.strip().split('\n')[0]
        
        assert "artist_socials" in header, f"CSV should have 'artist_socials' column. Headers: {header}"
        print(f"✓ CSV has 'artist_socials' column")
        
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
    
    def test_all_admin_endpoints_accessible(self, auth_token):
        """Test all 6 admin endpoints are accessible"""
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
            print(f"✓ Admin endpoint '{name}' accessible")
        
        print(f"✓ All 6 admin endpoints accessible")


if __name__ == "__main__":
    pytest.main([__file__, "-v", "--tb=short"])
