import ast
from pathlib import Path


REPO_ROOT = Path(__file__).resolve().parents[2]
SOURCE_PATH = REPO_ROOT / "backend" / "distrogrid_api.py"


def module_constants():
    tree = ast.parse(SOURCE_PATH.read_text(encoding="utf-8"))
    result = {}
    for node in tree.body:
        if isinstance(node, ast.Assign) and len(node.targets) == 1 and isinstance(node.targets[0], ast.Name):
            if node.targets[0].id in {"PORTAL_PLANS", "API_PLANS", "API_SCOPES", "TENANT_PERMISSIONS"}:
                result[node.targets[0].id] = ast.literal_eval(node.value)
    return result


def test_public_plan_prices_and_capacity_are_stable():
    constants = module_constants()
    assert constants["PORTAL_PLANS"]["starter"]["monthly"] == 100
    assert constants["PORTAL_PLANS"]["starter"]["annual"] == 1_000
    assert constants["PORTAL_PLANS"]["starter"]["submissions"] == 2_000
    assert constants["PORTAL_PLANS"]["pro"]["submissions"] == 5_000
    assert constants["PORTAL_PLANS"]["scale"]["artists"] == 1_000
    assert constants["API_PLANS"]["launch"]["monthly"] == 149
    assert constants["API_PLANS"]["growth"]["requests"] == 250_000
    assert constants["API_PLANS"]["scale"]["rpm"] == 1_000


def test_each_account_plan_exposes_specific_feature_entitlements():
    constants = module_constants()
    assert "label_review" in constants["PORTAL_PLANS"]["starter"]["features"]
    assert "artist_self_service" in constants["PORTAL_PLANS"]["pro"]["features"]
    assert "api_keys" not in constants["PORTAL_PLANS"]["scale"]["features"]
    assert "bulk_metadata" not in constants["PORTAL_PLANS"]["pro"]["features"]
    assert "sso_scim" not in constants["PORTAL_PLANS"]["enterprise"]["features"]
    assert "release_api" in constants["API_PLANS"]["launch"]["features"]
    assert "signed_webhooks" in constants["API_PLANS"]["growth"]["features"]
    assert "batch_operations" not in constants["API_PLANS"]["growth"]["features"]
    assert "ddex_ingestion" not in constants["API_PLANS"]["enterprise"]["features"]
    assert constants["PORTAL_PLANS"]["starter"]["staff"] == 3
    assert constants["PORTAL_PLANS"]["pro"]["staff"] == 10
    assert constants["API_PLANS"]["scale"]["keys"] == 25
    source = SOURCE_PATH.read_text(encoding="utf-8")
    assert '"entitlements": tenant_entitlements(tenant)' in source


def test_distrogrid_api_is_separate_from_account_api_portal():
    source = SOURCE_PATH.read_text(encoding="utf-8")
    scopes = module_constants()["API_SCOPES"]
    assert 'public_api = APIRouter(prefix="/api/distrogrid/v1"' in source
    assert "releases:write" in scopes
    assert "royalties:read" in scopes
    assert 'prefix = "dg_live_" if payload.environment == "live" else "dg_test_"' in source


def test_distrogrid_uses_canonical_release_collection_only():
    source = SOURCE_PATH.read_text(encoding="utf-8")
    assert "db.releases" in source
    assert "distrogrid_tenant_id" in source
    assert "NamespacedMongoDb" not in source
    assert "distrogrid_releases" not in source


def test_old_b2b_router_is_not_mounted():
    source = (REPO_ROOT / "backend" / "server.py").read_text(encoding="utf-8")
    assert "include_router(b2b_api.b2b_router)" not in source
    assert "include_router(distrogrid_api.router)" in source


def test_applications_capture_exact_plan_billing_and_capacity():
    source = SOURCE_PATH.read_text(encoding="utf-8")
    assert 'portal_plan: Optional[Literal["starter", "pro", "scale", "enterprise"]]' in source
    assert 'api_plan: Optional[Literal["launch", "growth", "scale", "enterprise"]]' in source
    assert 'billing_cycle: Literal["monthly", "annual"]' in source
    assert "expected_submissions: Optional[int]" in source
    assert 'HTTPException(422, "Choose a white-label portal plan")' in source
    assert 'HTTPException(422, "Choose a DistroGrid API plan")' in source


def test_artist_identity_and_admin_invitation_contracts_are_tenant_scoped():
    source = SOURCE_PATH.read_text(encoding="utf-8")
    assert '@router.get("/artists")' in source
    assert '@router.post("/artists", status_code=201)' in source
    assert '"owner_user_id": user["id"]' in source
    assert '@router.post("/tenant/invitations", status_code=201)' in source
    assert 'Depends(require_tenant_roles("owner", "admin"))' in source
    assert '@router.post("/public/invitations/accept", status_code=201)' in source
    assert 'result.pop("token_hash", None)' in source
    assert 'query["distrogrid_submitter_id"] = owner_user_id' in source
    assert 'query["distrogrid_submitter_id"] = user["id"]' in source
    assert '@router.patch("/artists/{artist_id}")' in source
    assert '**artist_identity_query(user)' in source
    assert '@router.patch("/tenant/members/{member_id}")' in source
    assert '@router.post("/tenant/invitations/{invitation_id}/cancel")' in source
    assert 'STAFF_ROLES = {"owner", "admin", "staff", "reviewer", "finance", "support"}' in source
    assert "enforce_staff_capacity" in source


def test_release_upload_requires_trb_style_primary_assets_before_submission():
    source = SOURCE_PATH.read_text(encoding="utf-8")
    assert '@router.post("/releases/{release_id}/artwork")' in source
    assert '@router.post("/releases/{release_id}/tracks/{track_number}/audio")' in source
    assert 'Artwork and audio for every track are required' in source
    assert 'asset_uploader' in source
    assert 'Confirm the rights declaration before submitting' in source


def test_role_mutations_and_admin_control_center_are_server_enforced():
    source = SOURCE_PATH.read_text(encoding="utf-8")
    assert 'ARTIST_WRITE_ROLES = ARTIST_ROLES | {"owner", "admin", "staff"}' in source
    assert 'RELEASE_WRITE_ROLES = ARTIST_ROLES' in source
    assert 'Artist management permission required' in source
    assert 'Release editing permission required' in source
    assert 'You cannot change your own role or suspend your own account' in source
    assert 'Verify KYB before activating this tenant' in source
    for route in [
        '/admin/releases', '/admin/api-customers', '/admin/pricing', '/admin/domains',
        '/admin/billing', '/admin/royalties', '/admin/audit', '/admin/system-health',
    ]:
        assert route in source


def test_tenant_permissions_and_self_service_api_keys_are_enforced():
    source = SOURCE_PATH.read_text(encoding="utf-8")
    constants = module_constants()
    assert "releases:approve" in constants["TENANT_PERMISSIONS"]
    assert "team:manage" in constants["TENANT_PERMISSIONS"]
    assert "api:manage" in constants["TENANT_PERMISSIONS"]
    assert '"reviewer": {"releases:view", "releases:approve"}' in source
    assert 'require_tenant_permission(user, "releases:approve")' in source
    assert 'require_tenant_permission(user, "team:manage")' in source
    assert '@router.get("/tenant/api-keys")' in source
    assert '@router.post("/tenant/api-keys", status_code=201)' in source
    assert '@router.post("/tenant/api-keys/{key_id}/revoke")' in source


def test_tenant_staff_can_only_review_the_submission_queue():
    source = SOURCE_PATH.read_text(encoding="utf-8")
    ui = (REPO_ROOT / "frontend" / "src" / "distrogrid" / "DistroGridApp.js").read_text(encoding="utf-8")
    assert '"owner": TENANT_PERMISSIONS - {"releases:create"}' in source
    assert '"admin": TENANT_PERMISSIONS - {"releases:create"}' in source
    assert '"staff": {"releases:view", "releases:approve", "artists:manage"}' in source
    assert 'RELEASE_WRITE_ROLES = ARTIST_ROLES' in source
    assert 'permissions.discard("releases:create")' in source
    assert 'queue_only=False' in source  # Staff can inspect the catalog; the queue view filters submissions.
    assert "releases.filter(r=>r.distrogrid_label_status==='submitted')" in ui
    assert 'release.get("distrogrid_label_status") != "submitted"' in source
    assert 'decision: Literal["approve", "request_changes", "reject"]' in source
    assert 'A reason is required for this decision' in source
    assert 'const canCreateRelease = user => isArtistAccount(user)' in ui
    assert "const title=artistAccount?'Releases':'Release queue'" in ui
    assert "decide('reject')" in ui


def test_admin_tenant_setup_uses_one_time_owner_onboarding():
    source = SOURCE_PATH.read_text(encoding="utf-8")
    assert "setup_token = secrets.token_urlsafe(40)" in source
    assert '"role": "owner", "permissions": normalized_permissions("owner")' in source
    assert '"artist_signup_enabled": payload.artist_signup_enabled' in source
    assert '"label_review_required": payload.label_review_required' in source
    assert '"warning": "The owner setup link is shown once."' in source


def test_admin_tenant_setup_supports_email_or_manual_live_onboarding():
    source = SOURCE_PATH.read_text(encoding="utf-8")
    frontend = (REPO_ROOT / "frontend" / "src" / "pages" / "admin" / "DistroGrid.js").read_text(encoding="utf-8")
    assert 'onboarding_method: Literal["email", "manual"] = "email"' in source
    assert 'status: Literal["active"] = "active"' in source
    assert 'email_sender=send_notification_email' in (REPO_ROOT / "backend" / "server.py").read_text(encoding="utf-8")
    assert '"setup_url": setup_url, "setup_email": setup_email' in source
    assert "Create login for them" in frontend
    assert "Email secure setup" in frontend
    assert "environment:'live'" in frontend
    assert "Create live tenant" in frontend


def test_tenant_portal_slug_routing_and_custom_domain_controls_are_wired():
    source = SOURCE_PATH.read_text(encoding="utf-8")
    app = (REPO_ROOT / "frontend" / "src" / "App.js").read_text(encoding="utf-8")
    portal = (REPO_ROOT / "frontend" / "src" / "distrogrid" / "DistroGridApp.js").read_text(encoding="utf-8")
    admin = (REPO_ROOT / "frontend" / "src" / "pages" / "admin" / "DistroGrid.js").read_text(encoding="utf-8")
    assert '@router.get("/public/portal-context/by-slug/{portal_slug}")' in source
    assert '@router.patch("/tenant/portal-slug")' in source
    assert '@router.post("/tenant/portal-domain")' in source
    assert '@router.put("/admin/tenants/{tenant_id}/portal-slug")' in source
    assert 'payload.portal_slug' in source and 'route_tenant.get("id") != tenant.get("id")' in source
    assert 'getDistroGridPortalBySlug(distroGridPathSlug)' in app
    assert 'const portalBasePath = window.location.pathname.toLowerCase().startsWith(`/distrogrid/${distroGridPathSlug}`)' in app
    assert 'BrowserRouter basename={portalBasePath}' in app
    assert 'window.location.pathname.match(/^\/(?!pricing' in app
    assert 'portal_slug:portal?.portal_slug||undefined' in portal
    assert '`${newPrefix}${pathname' in portal
    assert '"artist_login_path": "/login"' in source
    assert "import Upload from '../pages/Upload'" in portal
    assert '<Upload runtime={runtime}/>' in portal
    assert 'query = {"id": release_id, "distrogrid_tenant_id": tenant_id}' in source
    assert 'query["distrogrid_submitter_id"] = user["id"]' in source
    assert 'artistCanSeeAdminLinks' not in portal
    assert 'TRB moderation' not in portal
    assert 'TRB-STYLE UPLOAD' not in portal
    assert 'form onSubmit={requestDomain}' in portal
    assert 'Save domain & show setup record' in portal
    assert 'Portal URL name' in admin and 'Set portal URL' in admin


def test_incomplete_drafts_can_be_saved_repeatedly_before_submission_validation():
    """Saving a draft must not require the fields enforced only on submit."""
    source = SOURCE_PATH.read_text(encoding="utf-8")
    assert 'title: Optional[str] = Field(default=None, max_length=200)' in source
    assert 'label_name: Optional[str] = Field(default=None, max_length=160)' in source
    assert 'title: Optional[str] = Field(default=None, min_length=1, max_length=200)' not in source
    assert 'label_name: Optional[str] = Field(default=None, min_length=1, max_length=160)' not in source
    assert 'validation_error = release_is_ready_for_label_review(release)' in source


def test_tenant_staff_can_browse_the_catalog_but_only_approve_the_submission_queue():
    source = SOURCE_PATH.read_text(encoding="utf-8")
    ui = (REPO_ROOT / "frontend" / "src" / "distrogrid" / "DistroGridApp.js").read_text(encoding="utf-8")
    assert '"owner": TENANT_PERMISSIONS - {"releases:create"}' in source
    assert '"admin": TENANT_PERMISSIONS - {"releases:create"}' in source
    assert '"staff": {"releases:view", "releases:approve", "artists:manage"}' in source
    assert 'RELEASE_WRITE_ROLES = ARTIST_ROLES' in source
    assert 'permissions.discard("releases:create")' in source
    assert 'queue_only=False' in source
    assert "const queue=artistAccount?releases:releases.filter(r=>r.distrogrid_label_status==='submitted');" in ui
    assert 'decision: Literal["approve", "request_changes", "reject"]' in source
    assert 'A reason is required for this decision' in source
    assert 'const canCreateRelease = user => isArtistAccount(user)' in ui
    assert "const title=artistAccount?'Releases':'Release queue'" in ui
    assert "decide('reject')" in ui


def test_label_approval_requires_trb_staff_queue_review_before_delivery():
    """A tenant approval must become the normal TRB queue item, never an export."""
    source = SOURCE_PATH.read_text(encoding="utf-8")
    server = (REPO_ROOT / "backend" / "server.py").read_text(encoding="utf-8")
    portal = (REPO_ROOT / "frontend" / "src" / "distrogrid" / "DistroGridApp.js").read_text(encoding="utf-8")

    assert '"status": "pending", "moderation_status": "PENDING"' in source
    assert '"distrogrid_quality_queue_at": timestamp' in source
    assert "Do not advance them through the automatic" in source
    assert 'query = {"status": "pending"}' in server
    assert 'check("distrogrid_staff_review", not release.get("distrogrid_quality_queue_at")' in (REPO_ROOT / "backend" / "release_auto_review.py").read_text(encoding="utf-8")
    assert '"status": "approved"' in server
    assert '"status": {"$in": ["approved", "dummy_store_accepted"]}' in server
    assert "Approved releases then move through quality checks and TRB staff review before delivery." in portal
    assert "Checks run automatically; staff approves" in portal


def test_portal_operational_email_is_verified_scoped_and_audited():
    source = SOURCE_PATH.read_text(encoding="utf-8")
    portal = (REPO_ROOT / "frontend" / "src" / "distrogrid" / "DistroGridApp.js").read_text(encoding="utf-8")
    api = (REPO_ROOT / "frontend" / "src" / "distrogrid" / "api.js").read_text(encoding="utf-8")
    assert "emails:send" in module_constants()["TENANT_PERMISSIONS"]
    assert '@router.post("/tenant/emails/send")' in source
    assert 'recipient_user_id' in source
    assert '"tenant_id": user["tenant_id"]' in source
    assert 'verification.get("status") != "verified"' in source
    assert 'idempotency_key' in source
    assert 'db.distrogrid_portal_email_log' in source
    assert 'include_standard_footer=False' in source
    assert 'sendTenantPortalEmail' in api
    assert 'Send email' in portal
    assert 'one-to-one operational message' in portal


def test_tenant_lifecycle_email_uses_portal_links_and_never_changes_release_state():
    source = SOURCE_PATH.read_text(encoding="utf-8")
    portal = (REPO_ROOT / "frontend" / "src" / "distrogrid" / "DistroGridApp.js").read_text(encoding="utf-8")
    server = (REPO_ROOT / "backend" / "server.py").read_text(encoding="utf-8")
    assert 'def tenant_portal_base_url(tenant: dict)' in source
    assert 'def tenant_portal_url(tenant: dict, path: str)' in source
    assert 'def tenant_transactional_email_ready(tenant: dict)' in source
    assert 'verification.get("status") == "verified"' in source
    assert 'async def notify_release_lifecycle(' in source
    assert 'background_tasks.add_task(notify_release_lifecycle' in source
    assert 'tenant_portal_url(tenant, f"/admin/workspace/releases/{release_id}")' in source
    assert 'tenant_portal_url(tenant, f"/workspace/releases/{release_id}")' in source
    assert 'data.invite_url||' in portal
    assert 'Invitation email sent from your verified portal sender.' in portal
    assert 'text: Optional[str] = None' in server


def test_artist_home_hides_tenant_operations_and_prioritizes_release_upload():
    ui = (REPO_ROOT / "frontend" / "src" / "distrogrid" / "DistroGridApp.js").read_text(encoding="utf-8")
    assert "const artistAccount=isArtistAccount(session.user);" in ui
    assert "Upload your release today." in ui
    assert "{!artistAccount&&<aside className=\"dg-panel dg-health\"" in ui
    assert "artistAccount?<section className=\"dg-entitlement-card\"" in ui


def test_admin_can_apply_a_tenant_specific_artist_capacity():
    source = SOURCE_PATH.read_text(encoding="utf-8")
    admin = (REPO_ROOT / "frontend" / "src" / "pages" / "admin" / "DistroGrid.js").read_text(encoding="utf-8")
    api = (REPO_ROOT / "frontend" / "src" / "lib" / "api.js").read_text(encoding="utf-8")
    assert 'class AdminTenantCapacityUpdate(BaseModel)' in source
    assert '@router.patch("/admin/tenants/{tenant_id}/capacity")' in source
    assert 'tenant.get("artist_limit") if tenant and tenant.get("artist_limit") is not None' in source
    assert '"artists": artist_limit' in source
    assert 'updateDistroGridTenantCapacity' in api
    assert 'Artist limit' in admin


def test_branded_portal_uses_the_uploaded_favicon_or_logo_as_a_tab_icon():
    portal = (REPO_ROOT / "frontend" / "src" / "distrogrid" / "DistroGridApp.js").read_text(encoding="utf-8")
    assert "document.querySelector('link[rel=\"icon\"]')" in portal
    assert "const portalIcon = branding.favicon_url || branding.logo_url;" in portal
    assert "data-distrogrid-favicon" in portal


def test_custom_domains_have_automatic_dns_and_certificate_provisioning_contracts():
    source = SOURCE_PATH.read_text(encoding="utf-8")
    portal = (REPO_ROOT / "frontend" / "src" / "distrogrid" / "DistroGridApp.js").read_text(encoding="utf-8")
    worker = (REPO_ROOT / "ops" / "deploy" / "provision-distrogrid-domains.py").read_text(encoding="utf-8")
    provisioner = (REPO_ROOT / "ops" / "deploy" / "provision-white-label-domain.sh").read_text(encoding="utf-8")
    service = (REPO_ROOT / "ops" / "systemd" / "therecordbase-distrogrid-domain-provision.service").read_text(encoding="utf-8")
    timer = (REPO_ROOT / "ops" / "systemd" / "therecordbase-distrogrid-domain-provision.timer").read_text(encoding="utf-8")
    assert 'DOMAIN_CNAME_TARGET' in source
    assert 'domain_connection_instructions' in source
    assert '@router.post("/tenant/portal-domain/check")' in source
    assert '@router.post("/internal/domains/{tenant_id}/provision-result")' in source
    assert 'secrets.compare_digest' in source
    assert 'status": "verified"' in source
    assert 'Connect a custom domain' in portal
    assert 'Check connection now' in portal
    assert 'DNS-only' in portal
    assert 'checkPortalDomain' in portal
    assert 'No tenant input is ever interpolated into a shell command.' in worker
    assert 'X-DistroGrid-Domain-Token' in worker
    assert '[PROVISIONER, hostname, TARGET]' in worker
    assert '--non-interactive --agree-tos --keep-until-expiring' in provisioner
    assert 'temporary HTTP-only vhost before ACME runs' in provisioner
    assert 'User=root' in service
    assert 'OnUnitActiveSec=10min' in timer


def test_tenant_can_claim_only_its_own_managed_therecordbase_portal_hostname():
    source = SOURCE_PATH.read_text(encoding="utf-8")
    assert 'MANAGED_PORTAL_DOMAIN_SUFFIX = ".therecordbase.com"' in source
    assert 'def is_managed_portal_hostname(tenant: dict, hostname: str)' in source
    assert 'host == f"{slug}{MANAGED_PORTAL_DOMAIN_SUFFIX}"' in source
    assert 'host.endswith(MANAGED_PORTAL_DOMAIN_SUFFIX) and not is_managed_portal_hostname(tenant, host)' in source


def test_managed_therecordbase_portals_load_the_white_label_frontend():
    host_routing = (REPO_ROOT / "frontend" / "src" / "lib" / "portalHost.js").read_text(encoding="utf-8")
    assert 'RESERVED_RECORD_BASE_SUBDOMAINS' in host_routing
    assert 'isManagedDistroGridPortalSubdomain' in host_routing
    assert 'isPortalSubdomain(host) || isManagedDistroGridPortalSubdomain(host)' in host_routing


def test_distrogrid_has_a_separate_public_search_identity_and_private_portals_are_noindex():
    server = (REPO_ROOT / "backend" / "server.py").read_text(encoding="utf-8")
    portal = (REPO_ROOT / "frontend" / "src" / "distrogrid" / "DistroGridApp.js").read_text(encoding="utf-8")
    document_meta = (REPO_ROOT / "frontend" / "src" / "components" / "useDocumentMeta.js").read_text(encoding="utf-8")
    assert 'DISTROGRID_PUBLIC_HOSTNAME = "distrogrid.therecordbase.com"' in server
    assert 'def build_distrogrid_sitemap_entries()' in server
    assert 'def is_distrogrid_tenant_hostname(hostname: str)' in server
    assert 'Sitemap: {DISTROGRID_PUBLIC_URL}/sitemap.xml' in server
    assert 'entries = build_distrogrid_sitemap_entries()' in server
    assert "publicPage ? document.createElement('script')" in portal
    assert 'DistroGrid — Music distribution infrastructure' in portal
    assert 'DistroGrid API — Build your distribution product' in portal
    assert "publicPage ? 'index,follow' : 'noindex,follow'" in portal
    assert "'@type': 'SoftwareApplication'" in portal
    assert 'canonicalPath' in document_meta
    nginx_template = (REPO_ROOT / "ops" / "nginx" / "white-label-portal.example.conf").read_text(encoding="utf-8")
    assert 'location = /robots.txt' in nginx_template
    assert 'Disallow: /' in nginx_template


def test_branding_logo_is_a_validated_tenant_upload_not_an_external_link():
    source = SOURCE_PATH.read_text(encoding="utf-8")
    server = (REPO_ROOT / "backend" / "server.py").read_text(encoding="utf-8")
    portal = (REPO_ROOT / "frontend" / "src" / "distrogrid" / "DistroGridApp.js").read_text(encoding="utf-8")
    api = (REPO_ROOT / "frontend" / "src" / "distrogrid" / "api.js").read_text(encoding="utf-8")
    assert '@router.post("/tenant/branding/logo")' in source
    assert 'DistroGrid logo uploads are not configured' in source
    assert 'tenant.branding.logo_uploaded' in source
    assert 'branding_logo_uploader=store_distrogrid_branding_logo' in server
    assert 'DISTROGRID_BRANDING_UPLOAD_DIR' in server
    assert 'url_prefix="/uploads/distrogrid-branding"' in server
    assert 'label="Portal logo"' in server
    assert 'uploadBrandingLogo' in api
    assert 'Drop a logo here or choose a file' in portal
    assert 'image/jpeg,image/png,image/webp' in portal
    assert 'Before you request it' in portal
    assert 'wl.therecordbase.com' in portal
