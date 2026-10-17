from pathlib import Path


REPO_ROOT = Path(__file__).resolve().parents[2]
NGINX_CONFIG = REPO_ROOT / "ops" / "nginx" / "therecordbase.conf"
DEPLOY_SCRIPT = REPO_ROOT / "ops" / "deploy" / "redeploy-production.sh"
STORE_NGINX_CONFIGS = [
    REPO_ROOT / "ops" / "nginx" / "store.therecordbase.com.conf",
    REPO_ROOT / "ops" / "nginx" / "store.therecordbase.com.live.conf",
]


def test_awards_spa_route_bypasses_static_asset_directory_collision():
    config = NGINX_CONFIG.read_text(encoding="utf-8")

    # The IP fallback, public host, and admin host all serve the same React build.
    assert config.count("location = /awards {") == 3
    assert config.count("location = /awards/ {") == 3
    assert config.count("try_files /index.html =404;") >= 6


def test_freelance_spa_route_bypasses_static_asset_directory_collision():
    config = NGINX_CONFIG.read_text(encoding="utf-8")

    # Every host serving the React build must force the route to index.html
    # instead of treating public/freelance as a browsable directory.
    assert config.count("location = /freelance {") == 3
    assert config.count("location = /freelance/ {") == 3
    assert config.count('add_header Cache-Control "no-cache, no-store, must-revalidate";') >= 6


def test_staff_spa_route_bypasses_static_asset_directory_collision():
    config = NGINX_CONFIG.read_text(encoding="utf-8")

    assert config.count("location = /staff {") == 3
    assert config.count("location = /staff/ {") == 3

    for store_config in STORE_NGINX_CONFIGS:
        store_text = store_config.read_text(encoding="utf-8")
        assert store_text.count("location = /awards {") == 1
        assert store_text.count("location = /awards/ {") == 1
        assert store_text.count("location = /freelance {") == 1
        assert store_text.count("location = /freelance/ {") == 1
        assert store_text.count("location = /staff {") == 1
        assert store_text.count("location = /staff/ {") == 1


def test_store_api_preserves_backend_json_errors():
    for store_config in STORE_NGINX_CONFIGS:
        store_text = store_config.read_text(encoding="utf-8")
        assert "proxy_intercept_errors on;" not in store_text
        assert store_text.count("proxy_intercept_errors off;") >= 2
        assert 'proxy_set_header Connection "upgrade";' not in store_text
        assert "proxy_set_header Connection $trb_connection_upgrade;" in store_text


def test_crm_routes_are_canonical_host_only_and_deployment_checks_the_boundary():
    config = NGINX_CONFIG.read_text(encoding="utf-8")
    deploy_text = DEPLOY_SCRIPT.read_text(encoding="utf-8")

    # The address fallback, canonical/shared vhost, and admin vhost must each
    # handle CRM paths explicitly. The shared vhost gates them by Host while
    # the other two return 404, so they can never fall through to a TRB SPA.
    assert config.count("location = /api/crm {") == 3
    assert config.count("location ^~ /api/crm/ {") == 3
    assert config.count("location = /crm {") == 3
    assert config.count("location ^~ /crm/ {") == 3
    assert config.count("if ($host != therecordbase.com) {") >= 6

    for store_config in STORE_NGINX_CONFIGS:
        store_text = store_config.read_text(encoding="utf-8")
        assert "location = /api/crm {\n        return 404;\n    }" in store_text
        assert "location ^~ /api/crm/ {\n        return 404;\n    }" in store_text
        assert "location = /crm {\n        return 404;\n    }" in store_text
        assert "location ^~ /crm/ {\n        return 404;\n    }" in store_text

    for blocked_host in [
        "admin.therecordbase.com",
        "portal.therecordbase.com",
        "support.therecordbase.com",
        "b2b.therecordbase.com",
        "distrogrid.therecordbase.com",
        "store.therecordbase.com",
    ]:
        assert blocked_host in deploy_text
    assert "for CRM_BLOCKED_PATH in crm/login api/crm/v1/health" in deploy_text


def test_deploy_installs_and_checks_every_managed_site_surface():
    deploy_text = DEPLOY_SCRIPT.read_text(encoding="utf-8")

    assert 'sudo install -m 0644 "$STORE_NGINX_SOURCE" "$STORE_NGINX_TARGET"' in deploy_text
    for expected_url in [
        "https://admin.therecordbase.com/login",
        "https://portal.therecordbase.com/login",
        "https://support.therecordbase.com/support",
        "https://distrogrid.therecordbase.com/",
        "https://store.therecordbase.com/stores",
        "https://wl.therecordbase.com/",
        "https://status.therecordbase.com/",
    ]:
        assert expected_url in deploy_text

    assert "https://store.therecordbase.com/api/auth/me" in deploy_text


def test_distrogrid_host_is_managed_and_api_v1_isolated_from_trb_api_portal():
    config = NGINX_CONFIG.read_text(encoding="utf-8")

    assert config.count("distrogrid.therecordbase.com") >= 4
    assert "return 308 https://distrogrid.therecordbase.com$request_uri;" in config
    assert "rewrite ^/api/v1/(.*)$ /api/distrogrid/v1/$1 break;" in config


def test_deploy_keeps_trb_and_jaxon_west_creative_independent_from_crm_builds():
    deploy_text = DEPLOY_SCRIPT.read_text(encoding="utf-8")
    package_text = (REPO_ROOT / "frontend" / "package.json").read_text(encoding="utf-8")

    assert '"build:trb": "craco build"' in package_text
    assert 'BUILD_PATH="$BUILD_TMP" npm run build:trb' in deploy_text
    assert 'TRB_FRONTEND_BACKUP_DIR=$(mktemp -d /tmp/therecordbase-frontend-rollback.' in deploy_text
    assert 'rsync -a --delete "$TRB_FRONTEND_BACKUP_DIR"/ frontend/build/' in deploy_text
    assert 'rsync -a --delete "$BUILD_TMP"/ frontend/build/' in deploy_text

    for route in [
        "freelance",
        "freelance/services",
        "freelance/pricing",
        "freelance/work",
        "freelance/jaxon",
        "freelance/contact",
    ]:
        assert route in deploy_text
