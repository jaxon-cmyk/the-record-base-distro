import requests
import sys
from datetime import datetime
import json

class RecordBaseAPITester:
    def __init__(self, base_url="https://distro-platform-3.preview.emergentagent.com"):
        self.base_url = base_url
        self.token = None
        self.admin_token = None
        self.tests_run = 0
        self.tests_passed = 0
        self.user_id = None
        self.release_id = None

    def run_test(self, name, method, endpoint, expected_status, data=None, headers=None, use_admin=False):
        """Run a single API test"""
        url = f"{self.base_url}/api/{endpoint}"
        test_headers = {'Content-Type': 'application/json'}
        
        # Use admin token if specified
        token_to_use = self.admin_token if use_admin else self.token
        if token_to_use:
            test_headers['Authorization'] = f'Bearer {token_to_use}'
        
        if headers:
            test_headers.update(headers)

        self.tests_run += 1
        print(f"\n🔍 Testing {name}...")
        print(f"   URL: {url}")
        
        try:
            if method == 'GET':
                response = requests.get(url, headers=test_headers)
            elif method == 'POST':
                response = requests.post(url, json=data, headers=test_headers)
            elif method == 'PATCH':
                response = requests.patch(url, json=data, headers=test_headers)
            elif method == 'DELETE':
                response = requests.delete(url, headers=test_headers)

            success = response.status_code == expected_status
            if success:
                self.tests_passed += 1
                print(f"✅ Passed - Status: {response.status_code}")
                try:
                    return success, response.json() if response.content else {}
                except:
                    return success, {}
            else:
                print(f"❌ Failed - Expected {expected_status}, got {response.status_code}")
                try:
                    error_data = response.json()
                    print(f"   Error: {error_data}")
                except:
                    print(f"   Response: {response.text}")

            return success, {}

        except Exception as e:
            print(f"❌ Failed - Error: {str(e)}")
            return False, {}

    def test_health_check(self):
        """Test API health"""
        success, response = self.run_test(
            "API Health Check",
            "GET",
            "",
            200
        )
        return success

    def test_admin_login(self):
        """Test admin login"""
        success, response = self.run_test(
            "Admin Login",
            "POST",
            "auth/login",
            200,
            data={"email": "jaxon@therecordbase.com", "password": "therecordbaseadmin$$1"}
        )
        if success and 'token' in response:
            self.admin_token = response['token']
            print(f"   Admin token obtained")
            return True
        return False

    def test_user_registration(self):
        """Test user registration"""
        timestamp = datetime.now().strftime('%H%M%S')
        test_email = f"test_user_{timestamp}@test.com"
        
        success, response = self.run_test(
            "User Registration",
            "POST",
            "auth/register",
            200,
            data={
                "email": test_email,
                "password": "TestPass123!",
                "name": f"Test User {timestamp}",
                "role": "label_owner"
            }
        )
        if success and 'token' in response:
            self.token = response['token']
            self.user_id = response['id']
            print(f"   User token obtained, ID: {self.user_id}")
            return True
        return False

    def test_user_login(self):
        """Test user login with existing credentials"""
        success, response = self.run_test(
            "User Login",
            "POST",
            "auth/login",
            200,
            data={"email": "jaxon@therecordbase.com", "password": "therecordbaseadmin$$1"}
        )
        if success and 'token' in response:
            self.token = response['token']
            self.user_id = response['id']
            return True
        return False

    def test_get_me(self):
        """Test get current user"""
        success, response = self.run_test(
            "Get Current User",
            "GET",
            "auth/me",
            200
        )
        return success

    def test_onboarding_plan(self):
        """Test onboarding plan selection"""
        success, response = self.run_test(
            "Onboarding Plan Selection",
            "POST",
            "onboarding/plan",
            200,
            data={"plan": "artist"}
        )
        return success

    def test_onboarding_profile(self):
        """Test onboarding profile setup"""
        success, response = self.run_test(
            "Onboarding Profile Setup",
            "POST",
            "onboarding/profile",
            200,
            data={
                "legal_name": "Test Artist Legal",
                "artist_name": "Test Artist",
                "label_name": "Test Label"
            }
        )
        return success

    def test_dashboard_stats(self):
        """Test dashboard stats"""
        success, response = self.run_test(
            "Dashboard Stats",
            "GET",
            "dashboard/stats",
            200
        )
        if success:
            print(f"   Stats: {response}")
        return success

    def test_create_release(self):
        """Test release creation"""
        success, response = self.run_test(
            "Create Release",
            "POST",
            "releases",
            200,
            data={
                "title": "Test Release",
                "genre": "Pop",
                "language": "English",
                "release_date": "2026-12-31",
                "release_time": "00:00",
                "primary_artists": ["Test Artist"],
                "featured_artists": [],
                "producers": [],
                "remixers": [],
                "spotify_uri": None,
                "apple_uri": None,
                "upc": None,
                "isrc": None,
                "generate_codes": True,
                "credits": [],
                "songwriter_names": []
            }
        )
        if success and 'id' in response:
            self.release_id = response['id']
            print(f"   Release ID: {self.release_id}")
            return True
        return False

    def test_get_releases(self):
        """Test get releases"""
        success, response = self.run_test(
            "Get Releases",
            "GET",
            "releases",
            200
        )
        if success:
            print(f"   Found {len(response)} releases")
        return success

    def test_admin_queue(self):
        """Test admin queue access"""
        success, response = self.run_test(
            "Admin Queue",
            "GET",
            "admin/queue",
            200,
            use_admin=True
        )
        if success:
            print(f"   Queue has {len(response)} pending releases")
        return success

    def test_admin_export_csv(self):
        """Test admin CSV export"""
        url = f"{self.base_url}/api/admin/export/csv"
        headers = {'Authorization': f'Bearer {self.admin_token}'}
        
        self.tests_run += 1
        print(f"\n🔍 Testing Admin CSV Export...")
        
        try:
            response = requests.get(url, headers=headers)
            success = response.status_code == 200
            
            if success:
                self.tests_passed += 1
                print(f"✅ Passed - Status: {response.status_code}")
                print(f"   Content-Type: {response.headers.get('Content-Type')}")
                print(f"   Content-Length: {len(response.content)} bytes")
                return True
            else:
                print(f"❌ Failed - Status: {response.status_code}")
                return False
                
        except Exception as e:
            print(f"❌ Failed - Error: {str(e)}")
            return False

    def test_youtube_oac_request(self):
        """Test YouTube OAC request"""
        if not self.release_id:
            print("   Skipping - No release ID available")
            return True
            
        success, response = self.run_test(
            "YouTube OAC Request",
            "POST",
            "tools/youtube-oac-request",
            200,
            data={
                "channel_id": "UC1234567890abcdef",
                "topic_link": "https://www.youtube.com/channel/UC1234567890abcdef",
                "release_id": self.release_id
            }
        )
        if success and 'id' in response:
            print(f"   YouTube OAC Request ID: {response['id']}")
        return success

    def test_spotify_verification_request(self):
        """Test Spotify verification request"""
        if not self.release_id:
            print("   Skipping - No release ID available")
            return True
            
        success, response = self.run_test(
            "Spotify Verification Request",
            "POST",
            "tools/spotify-verification-request",
            200,
            data={
                "spotify_uri": "spotify:artist:1234567890abcdef",
                "release_id": self.release_id
            }
        )
        if success and 'id' in response:
            print(f"   Spotify Verification Request ID: {response['id']}")
        return success

    def test_tools_vault(self):
        """Test tools vault access"""
        success, response = self.run_test(
            "Tools Vault",
            "GET",
            "tools/vault",
            200
        )
        if success:
            print(f"   Vault has {len(response)} approved releases")
        return success

    def test_logout(self):
        """Test logout"""
        success, response = self.run_test(
            "Logout",
            "POST",
            "auth/logout",
            200
        )
        return success

def main():
    print("🚀 Starting The Record Base API Tests")
    print("=" * 50)
    
    tester = RecordBaseAPITester()
    
    # Test sequence
    tests = [
        ("API Health Check", tester.test_health_check),
        ("Admin Login", tester.test_admin_login),
        ("User Registration", tester.test_user_registration),
        ("Get Current User", tester.test_get_me),
        ("Onboarding Plan", tester.test_onboarding_plan),
        ("Onboarding Profile", tester.test_onboarding_profile),
        ("Dashboard Stats", tester.test_dashboard_stats),
        ("Create Release", tester.test_create_release),
        ("Get Releases", tester.test_get_releases),
        ("YouTube OAC Request", tester.test_youtube_oac_request),
        ("Spotify Verification Request", tester.test_spotify_verification_request),
        ("Tools Vault", tester.test_tools_vault),
        ("Admin Queue", tester.test_admin_queue),
        ("Admin CSV Export", tester.test_admin_export_csv),
        ("Logout", tester.test_logout)
    ]
    
    failed_tests = []
    
    for test_name, test_func in tests:
        try:
            if not test_func():
                failed_tests.append(test_name)
        except Exception as e:
            print(f"❌ {test_name} - Exception: {str(e)}")
            failed_tests.append(test_name)
    
    # Print results
    print("\n" + "=" * 50)
    print(f"📊 Test Results: {tester.tests_passed}/{tester.tests_run} passed")
    
    if failed_tests:
        print(f"\n❌ Failed Tests:")
        for test in failed_tests:
            print(f"   - {test}")
    else:
        print("\n✅ All tests passed!")
    
    return 0 if len(failed_tests) == 0 else 1

if __name__ == "__main__":
    sys.exit(main())