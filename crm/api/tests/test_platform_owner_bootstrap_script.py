from pathlib import Path


REPO_ROOT = Path(__file__).resolve().parents[3]
BOOTSTRAP_SCRIPT = REPO_ROOT / "ops" / "crm" / "bootstrap-platform-owner.sh"
PRODUCTION_ENV = REPO_ROOT / "crm" / "infra" / "production-environment.template"
MIGRATION_ENV = (
    REPO_ROOT / "crm" / "infra" / "production-migration-environment.template"
)
DEPLOY_SCRIPT = REPO_ROOT / "ops" / "deploy" / "deploy-crm-release.sh"


def test_platform_owner_bootstrap_keeps_the_temporary_password_out_of_arguments_and_logs():
    script = BOOTSTRAP_SCRIPT.read_text(encoding="utf-8")

    assert script.index("set +x") < script.index("set -euo pipefail")
    assert 'export PATH="/usr/sbin:/usr/bin:/sbin:/bin"' in script
    assert script.count("read -r -s") == 2
    assert 'OWNER_EMAIL="jaxon@jaxonwestmusic.com"' in script
    assert 'OWNER_FULL_NAME="Jaxon West"' in script
    assert 'TEMP_PASSWORD_ENV="CRM_PLATFORM_OWNER_TEMP_PASSWORD"' in script
    assert 'export CRM_PLATFORM_OWNER_TEMP_PASSWORD="$TEMP_PASSWORD"' in script
    assert '"$TEMP_PASSWORD_ENV must not be stored in $env_file."' in script
    assert "provision-setup" in script
    assert "PROVISION_PLATFORM_OWNER_SETUP" in script
    assert '--email "$OWNER_EMAIL"' in script
    assert "--temporary-password-env" in script
    assert "--password" not in script
    assert 'echo "$TEMP_PASSWORD"' not in script
    assert 'printf \'%s\' "$TEMP_PASSWORD"' not in script


def test_platform_owner_bootstrap_uses_the_protected_schema_owner_connection():
    script = BOOTSTRAP_SCRIPT.read_text(encoding="utf-8")

    assert 'CRM_ENV_FILE="/etc/therecordbase/crm.env"' in script
    assert (
        'CRM_MIGRATION_ENV_FILE="/etc/therecordbase/crm-migrate.env"' in script
    )
    assert "root:root:600" in script
    assert 'export CRM_DATABASE_URL="$CRM_MIGRATION_DATABASE_URL"' in script
    assert 'PYTHON_BIN="$CRM_CURRENT_LINK/venv/bin/python"' in script
    assert 'APP_ROOT="$CRM_CURRENT_LINK/app"' in script


def test_temporary_platform_owner_password_is_not_a_persistent_env_setting():
    for template in (PRODUCTION_ENV, MIGRATION_ENV):
        content = template.read_text(encoding="utf-8")
        assert "\nCRM_PLATFORM_OWNER_TEMP_PASSWORD=" not in content
        assert "Do not store CRM_PLATFORM_OWNER_TEMP_PASSWORD" in content or (
            "Never add CRM_PLATFORM_OWNER_TEMP_PASSWORD" in content
        )


def test_normal_deployment_requires_but_never_runs_the_privileged_bootstrap():
    deploy = DEPLOY_SCRIPT.read_text(encoding="utf-8")

    assert "ops/crm/bootstrap-platform-owner.sh" in deploy
    assert "CRM platform-owner bootstrap must be executable." in deploy
    assert "PROVISION_PLATFORM_OWNER_SETUP" not in deploy
    assert "CRM_PLATFORM_OWNER_TEMP_PASSWORD" not in deploy
