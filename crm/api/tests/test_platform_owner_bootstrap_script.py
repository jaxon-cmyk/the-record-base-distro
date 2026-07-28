from pathlib import Path
import shutil
import stat
import subprocess


REPO_ROOT = Path(__file__).resolve().parents[3]
BOOTSTRAP_SCRIPT = REPO_ROOT / "ops" / "crm" / "bootstrap-platform-owner.sh"
PRODUCTION_ENV = REPO_ROOT / "crm" / "infra" / "production-environment.template"
WORKER_ENV = (
    REPO_ROOT / "crm" / "infra" / "production-worker-environment.template"
)
MIGRATION_ENV = (
    REPO_ROOT / "crm" / "infra" / "production-migration-environment.template"
)
ROLE_ENV = REPO_ROOT / "crm" / "infra" / "production-role-environment.template"
DEPLOY_SCRIPT = REPO_ROOT / "ops" / "deploy" / "deploy-crm-release.sh"
API_UNIT = REPO_ROOT / "ops" / "systemd" / "therecordbase-crm-api.service"
WORKER_UNIT = REPO_ROOT / "ops" / "systemd" / "therecordbase-crm-worker.service"
LOCAL_COMPOSE = REPO_ROOT / "crm" / "infra" / "docker-compose.yml"
ROLE_PROVISION_SCRIPT = (
    REPO_ROOT / "crm" / "infra" / "postgres" / "provision-runtime-roles.sh"
)
LOCAL_ENV_INIT = REPO_ROOT / "ops" / "crm" / "init-local-env.sh"
CRM_CI_WORKFLOW = REPO_ROOT / ".github" / "workflows" / "crm-ci.yml"


def _compose_service_block(content: str, service: str, next_service: str) -> str:
    start = content.index(f"\n  {service}:\n")
    end = content.index(f"\n  {next_service}:\n", start)
    return content[start:end]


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

    assert 'CRM_API_ENV_FILE="/etc/therecordbase/crm-api.env"' in script
    assert (
        'CRM_MIGRATION_ENV_FILE="/etc/therecordbase/crm-migrate.env"' in script
    )
    assert "root:root:600" in script
    assert 'export CRM_DATABASE_URL="$CRM_MIGRATION_DATABASE_URL"' in script
    assert 'PYTHON_BIN="$CRM_CURRENT_LINK/venv/bin/python"' in script
    assert 'APP_ROOT="$CRM_CURRENT_LINK/app"' in script


def test_temporary_platform_owner_password_is_not_a_persistent_env_setting():
    for template in (PRODUCTION_ENV, WORKER_ENV, MIGRATION_ENV, ROLE_ENV):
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


def test_api_and_worker_use_distinct_accounts_and_process_secret_files():
    api_unit = API_UNIT.read_text(encoding="utf-8")
    worker_unit = WORKER_UNIT.read_text(encoding="utf-8")
    deploy = DEPLOY_SCRIPT.read_text(encoding="utf-8")
    role_environment = ROLE_ENV.read_text(encoding="utf-8")

    assert "User=therecordbase-crm-api" in api_unit
    assert "EnvironmentFile=/etc/therecordbase/crm-api.env" in api_unit
    assert "UnsetEnvironment=CRM_WORKER_DATABASE_URL" in api_unit
    assert "User=therecordbase-crm-worker" in worker_unit
    assert "EnvironmentFile=/etc/therecordbase/crm-worker.env" in worker_unit
    assert "crm-roles.env" not in api_unit
    assert "crm-roles.env" not in worker_unit
    assert "UnsetEnvironment=CRM_DATABASE_URL" in worker_unit
    assert "ensure_service_account therecordbase-crm-api" in deploy
    assert "ensure_service_account therecordbase-crm-worker" in deploy
    assert 'CRM_WORKER_ENV_FILE="/etc/therecordbase/crm-worker.env"' in deploy
    assert 'CRM_ROLE_ENV_FILE="/etc/therecordbase/crm-roles.env"' in deploy
    assert deploy.count(
        'sh "$REPO_ROOT/crm/infra/postgres/provision-runtime-roles.sh"'
    ) == 2
    assert deploy.index("upgrade head") < deploy.rindex(
        'sh "$REPO_ROOT/crm/infra/postgres/provision-runtime-roles.sh"'
    ) < deploy.index("crm.migrations.verify_runtime_role")
    assert "clear_role_provisioning_environment" in deploy
    assert "CRM_API_POSTGRES_PASSWORD=CRM_RUNTIME_PASSWORD" in role_environment
    assert "CRM_WORKER_POSTGRES_PASSWORD=CRM_WORKER_PASSWORD" in role_environment
    for forbidden_role_file_key in (
        "CRM_DATABASE_URL=",
        "CRM_JWT_SECRET=",
        "CRM_STRIPE_RESTRICTED_KEY=",
        "CRM_GEMINI_API_KEY=",
        "CRM_GOOGLE_CLIENT_SECRET=",
    ):
        assert forbidden_role_file_key not in role_environment


def test_local_compose_does_not_share_privileged_or_unrelated_secrets():
    compose = LOCAL_COMPOSE.read_text(encoding="utf-8")
    migrate = _compose_service_block(compose, "migrate", "postgres-runtime-grants")
    runtime_grants = _compose_service_block(
        compose, "postgres-runtime-grants", "api"
    )
    api = _compose_service_block(compose, "api", "worker")
    worker = _compose_service_block(compose, "worker", "web")
    temporal_postgres = _compose_service_block(
        compose, "temporal-postgres", "redis"
    )
    temporal = _compose_service_block(compose, "temporal", "temporal-ui")

    assert "&crm_application_environment" not in compose
    assert "*crm_application_environment" not in compose

    assert "CRM_MIGRATION_DATABASE_URL:" in migrate
    for unrelated_name in (
        "CRM_DATABASE_URL:",
        "CRM_WORKER_DATABASE_URL:",
        "CRM_JWT_SECRET:",
        "CRM_STRIPE_RESTRICTED_KEY:",
        "CRM_GEMINI_API_KEY:",
        "CRM_GOOGLE_CLIENT_SECRET:",
    ):
        assert unrelated_name not in migrate

    assert "CRM_DATABASE_URL:" in api
    assert "postgresql+asyncpg://crm_runtime:${CRM_API_POSTGRES_PASSWORD" in api
    assert "${CRM_POSTGRES_USER" not in api
    assert "${CRM_POSTGRES_PASSWORD" not in api
    assert "CRM_MIGRATION_DATABASE_URL:" not in api
    assert "CRM_WORKER_DATABASE_URL:" not in api
    assert "postgres-runtime-grants:" in api

    assert "PGPASSWORD:" in runtime_grants
    assert "CRM_API_POSTGRES_PASSWORD:" in runtime_grants
    assert "CRM_WORKER_POSTGRES_PASSWORD:" in runtime_grants

    assert "CRM_WORKER_DATABASE_URL:" in worker
    assert "crm_api_unavailable:disabled@127.0.0.1:1" in worker
    assert "CRM_MIGRATION_DATABASE_URL:" not in worker
    assert "${CRM_JWT_SECRET" not in worker
    assert "${CRM_REFRESH_SECRET" not in worker
    assert "${CRM_ACTION_TOKEN_SECRET" not in worker
    for api_only_secret in (
        "CRM_STRIPE_RESTRICTED_KEY:",
        "CRM_STRIPE_WEBHOOK_SECRET:",
        "CRM_RESEND_API_KEY:",
        "CRM_RESEND_WEBHOOK_SECRET:",
        "CRM_TWILIO_WEBHOOK_ACCOUNTS_JSON:",
        "CRM_GEMINI_API_KEY:",
    ):
        assert api_only_secret not in worker

    assert "CRM_TEMPORAL_POSTGRES_PASSWORD:" in temporal_postgres
    assert "crm_temporal_postgres_data" in temporal_postgres
    assert "POSTGRES_SEEDS: temporal-postgres" in temporal
    assert "CRM_TEMPORAL_POSTGRES_PASSWORD" in temporal
    assert "CRM_POSTGRES_PASSWORD" not in temporal
    assert "CRM_POSTGRES_USER" not in temporal


def test_runtime_role_passwords_are_not_passed_in_psql_arguments():
    script = ROLE_PROVISION_SCRIPT.read_text(encoding="utf-8")

    assert "--set=crm_api_password" not in script
    assert "--set=crm_worker_password" not in script
    assert r"\getenv crm_api_password CRM_API_POSTGRES_PASSWORD" in script
    assert r"\getenv crm_worker_password CRM_WORKER_POSTGRES_PASSWORD" in script
    assert "CREATE ROLE crm_runtime" in script
    assert ":'crm_api_password'" in script
    assert ":'crm_worker_password'" in script


def test_local_env_generates_a_distinct_api_runtime_password():
    script = LOCAL_ENV_INIT.read_text(encoding="utf-8")

    assert 'API_POSTGRES_PASSWORD="$(openssl rand -hex 24)"' in script
    assert 'TEMPORAL_POSTGRES_PASSWORD="$(openssl rand -hex 24)"' in script
    assert '"$API_POSTGRES_PASSWORD"' in script
    assert '"CHANGE_ME_LOCAL_API_POSTGRES_PASSWORD": sys.argv[3]' in script
    assert '"CHANGE_ME_LOCAL_TEMPORAL_POSTGRES_PASSWORD": sys.argv[5]' in script


def test_existing_local_env_is_upgraded_without_rotating_existing_secrets(tmp_path):
    repo = tmp_path / "repo"
    script_path = repo / "ops" / "crm" / "init-local-env.sh"
    template_path = repo / "crm" / "infra" / "environment.template"
    env_path = repo / "crm" / "infra" / ".env"
    script_path.parent.mkdir(parents=True)
    template_path.parent.mkdir(parents=True)
    shutil.copy2(LOCAL_ENV_INIT, script_path)
    shutil.copy2(REPO_ROOT / "crm" / "infra" / "environment.template", template_path)
    env_path.write_text(
        "CRM_POSTGRES_PASSWORD=owner-secret-must-stay\n"
        "CRM_DATABASE_URL=postgresql+asyncpg://crm_local:owner-secret-must-stay@127.0.0.1:5433/crm\n"
        "CRM_WORKER_JWT_SECRET=existing-worker-secret-must-stay\n",
        encoding="utf-8",
    )

    subprocess.run(["bash", str(script_path)], check=True, capture_output=True, text=True)
    first_upgrade = env_path.read_text(encoding="utf-8")
    values = {
        line.split("=", 1)[0]: line.split("=", 1)[1]
        for line in first_upgrade.splitlines()
        if "=" in line
    }
    assert values["CRM_POSTGRES_PASSWORD"] == "owner-secret-must-stay"
    assert values["CRM_WORKER_JWT_SECRET"] == "existing-worker-secret-must-stay"
    assert values["CRM_DATABASE_URL"].startswith(
        "postgresql+asyncpg://crm_runtime:"
    )
    for key in (
        "CRM_API_POSTGRES_PASSWORD",
        "CRM_WORKER_POSTGRES_PASSWORD",
        "CRM_TEMPORAL_POSTGRES_PASSWORD",
        "CRM_WORKER_REFRESH_SECRET",
        "CRM_WORKER_ACTION_TOKEN_SECRET",
    ):
        assert len(values[key]) >= 48
    assert stat.S_IMODE(env_path.stat().st_mode) == 0o600

    subprocess.run(["bash", str(script_path)], check=True, capture_output=True, text=True)
    assert env_path.read_text(encoding="utf-8") == first_upgrade


def test_ci_provisions_both_runtime_roles_without_password_arguments():
    workflow = CRM_CI_WORKFLOW.read_text(encoding="utf-8")

    assert "CRM_API_POSTGRES_PASSWORD: crm-runtime-ci-password" in workflow
    assert "CREATE ROLE crm_runtime LOGIN PASSWORD" not in workflow
    assert workflow.count("sh crm/infra/postgres/provision-runtime-roles.sh") >= 2
