#!/usr/bin/env bash

set -euo pipefail

if [[ $# -ne 2 ]]; then
  echo "Usage: $0 DEPLOY_VERSION ROLLBACK_STATE_DIRECTORY" >&2
  exit 2
fi

readonly DEPLOY_VERSION="$1"
readonly STATE_DIR="$2"
readonly REPO_ROOT="/home/ubuntu/the-record-base-distro"
readonly RELEASES_ROOT="/opt/therecordbase-crm/releases"
readonly CURRENT_LINK="/opt/therecordbase-crm/current"
readonly CRM_API_ENV_FILE="/etc/therecordbase/crm-api.env"
readonly CRM_WORKER_ENV_FILE="/etc/therecordbase/crm-worker.env"
readonly CRM_MIGRATION_ENV_FILE="/etc/therecordbase/crm-migrate.env"
readonly CRM_ROLE_ENV_FILE="/etc/therecordbase/crm-roles.env"
readonly DEPLOY_ENV_TARGET="/etc/therecordbase/crm-deploy.env"
readonly API_UNIT_TARGET="/etc/systemd/system/therecordbase-crm-api.service"
readonly WORKER_UNIT_TARGET="/etc/systemd/system/therecordbase-crm-worker.service"

cd "$REPO_ROOT"

for required_file in \
  crm/api/requirements.txt \
  crm/api/app.py \
  crm/api/worker.py \
  crm/infra/postgres/provision-runtime-roles.sh \
  crm/migrations/alembic.ini \
  crm/web/package.json \
  crm/web/package-lock.json \
  ops/crm/bootstrap-platform-owner.sh \
  ops/crm/start-api.sh \
  ops/crm/start-worker.sh; do
  if [[ ! -f "$required_file" ]]; then
    echo "Missing required CRM deploy input: $required_file" >&2
    exit 1
  fi
done

# Availability check only. A normal deploy must never create or re-arm a
# platform owner; an authorized operator runs the bootstrap explicitly once.
if [[ ! -x ops/crm/bootstrap-platform-owner.sh ]]; then
  echo "CRM platform-owner bootstrap must be executable." >&2
  exit 1
fi

verify_secret_env_file() {
  local env_file="$1"
  if ! sudo test -r "$env_file"; then
    echo "Missing $env_file; refusing to deploy the isolated CRM." >&2
    exit 1
  fi
  if [[ "$(sudo stat -c '%U:%G:%a' "$env_file")" != "root:root:600" ]]; then
    echo "$env_file must be owned by root:root with mode 0600." >&2
    exit 1
  fi
}

verify_secret_env_file "$CRM_API_ENV_FILE"
verify_secret_env_file "$CRM_WORKER_ENV_FILE"
verify_secret_env_file "$CRM_MIGRATION_ENV_FILE"
verify_secret_env_file "$CRM_ROLE_ENV_FILE"

reject_env_keys() {
  local env_file="$1"
  shift
  local key
  for key in "$@"; do
    if sudo grep -Eq "^[[:space:]]*${key}[[:space:]]*=" "$env_file"; then
      echo "$env_file contains forbidden process credential $key." >&2
      exit 1
    fi
  done
}

reject_env_keys \
  "$CRM_API_ENV_FILE" \
  CRM_API_POSTGRES_PASSWORD \
  CRM_WORKER_DATABASE_URL \
  CRM_WORKER_POSTGRES_PASSWORD \
  CRM_MIGRATION_DATABASE_URL
reject_env_keys \
  "$CRM_WORKER_ENV_FILE" \
  CRM_DATABASE_URL \
  CRM_MIGRATION_DATABASE_URL \
  CRM_API_POSTGRES_PASSWORD \
  CRM_WORKER_POSTGRES_PASSWORD \
  CRM_STRIPE_RESTRICTED_KEY \
  CRM_STRIPE_WEBHOOK_SECRET \
  CRM_GEMINI_API_KEY \
  CRM_TWILIO_WEBHOOK_ACCOUNTS_JSON \
  CRM_RESEND_API_KEY \
  CRM_RESEND_WEBHOOK_SECRET
reject_env_keys \
  "$CRM_MIGRATION_ENV_FILE" \
  CRM_API_POSTGRES_PASSWORD \
  CRM_WORKER_POSTGRES_PASSWORD \
  CRM_DATABASE_URL \
  CRM_WORKER_DATABASE_URL
reject_env_keys \
  "$CRM_ROLE_ENV_FILE" \
  CRM_DATABASE_URL \
  CRM_WORKER_DATABASE_URL \
  CRM_MIGRATION_DATABASE_URL \
  CRM_JWT_SECRET \
  CRM_REFRESH_SECRET \
  CRM_ACTION_TOKEN_SECRET \
  CRM_STRIPE_RESTRICTED_KEY \
  CRM_GEMINI_API_KEY \
  CRM_GOOGLE_CLIENT_SECRET \
  CRM_TWILIO_WEBHOOK_ACCOUNTS_JSON \
  CRM_RESEND_API_KEY

ensure_service_account() {
  local account="$1"
  if ! getent passwd "$account" >/dev/null; then
    sudo useradd \
      --system \
      --user-group \
      --home-dir /nonexistent \
      --no-create-home \
      --shell /usr/sbin/nologin \
      "$account"
  fi
  if [[ "$(id -u "$account")" == "0" ]]; then
    echo "CRM service account $account must not be root." >&2
    exit 1
  fi
  if ! getent group "$account" >/dev/null; then
    echo "CRM service account $account must have its own same-named group." >&2
    exit 1
  fi
}

ensure_service_account therecordbase-crm-api
ensure_service_account therecordbase-crm-worker
if [[ "$(id -u therecordbase-crm-api)" == "$(id -u therecordbase-crm-worker)" ]]; then
  echo "CRM API and worker must use different Unix service accounts." >&2
  exit 1
fi

load_env_file() {
  local env_file="$1"
  local line key value
  while IFS= read -r line || [[ -n "$line" ]]; do
    line="${line%$'\r'}"
    [[ -z "$line" || "$line" == \#* || "$line" != *=* ]] && continue
    key="${line%%=*}"
    value="${line#*=}"
    key="${key//[[:space:]]/}"
    [[ "$key" =~ ^[A-Za-z_][A-Za-z0-9_]*$ ]] || continue
    if [[ "$value" =~ ^\"(.*)\"$ ]]; then
      value="${BASH_REMATCH[1]}"
    elif [[ "$value" =~ ^\'(.*)\'$ ]]; then
      value="${BASH_REMATCH[1]}"
    fi
    export "$key=$value"
  done < <(sudo cat "$env_file")
}

clear_role_provisioning_environment() {
  unset \
    PGHOST \
    PGPORT \
    PGDATABASE \
    PGUSER \
    PGPASSWORD \
    PGSSLMODE \
    CRM_API_POSTGRES_PASSWORD \
    CRM_WORKER_POSTGRES_PASSWORD
}

load_public_web_build_env() {
  local env_file="$1"
  local line key value
  while IFS= read -r line || [[ -n "$line" ]]; do
    line="${line%$'\r'}"
    [[ -z "$line" || "$line" == \#* || "$line" != *=* ]] && continue
    key="${line%%=*}"
    value="${line#*=}"
    key="${key//[[:space:]]/}"
    [[ "$key" == "CRM_STRIPE_ENTERPRISE_SALES_URL" ]] || continue
    if [[ "$value" =~ ^\"(.*)\"$ ]]; then
      value="${BASH_REMATCH[1]}"
    elif [[ "$value" =~ ^\'(.*)\'$ ]]; then
      value="${BASH_REMATCH[1]}"
    fi
    if [[ "$value" != https://* \
      || "$value" == *REPLACE* \
      || "$value" == *replace* \
      || "$value" == *CHANGE_ME* \
      || "$value" == *change_me* \
      || "$value" == *PLACEHOLDER* \
      || "$value" == *placeholder* \
      || "$value" == *EXAMPLE* \
      || "$value" == *example* ]]; then
      echo "CRM_STRIPE_ENTERPRISE_SALES_URL must be an HTTPS destination for the production CRM web build." >&2
      exit 1
    fi
    # This is the only crm-api.env value exposed to Vite. Stripe keys, webhook
    # secrets, catalog IDs, and all other server settings remain unavailable to
    # the frontend build process.
    export "VITE_CRM_ENTERPRISE_SALES_URL=$value"
    return
  done < <(sudo cat "$env_file")

  echo "Missing CRM_STRIPE_ENTERPRISE_SALES_URL in $env_file." >&2
  exit 1
}

mkdir -p "$STATE_DIR"
chmod 0700 "$STATE_DIR"

if sudo test -L "$CURRENT_LINK"; then
  sudo readlink -f "$CURRENT_LINK" > "$STATE_DIR/previous-release"
else
  : > "$STATE_DIR/previous-release"
fi

if sudo test -f "$DEPLOY_ENV_TARGET"; then
  sudo cp "$DEPLOY_ENV_TARGET" "$STATE_DIR/deploy.env"
  touch "$STATE_DIR/had-deploy-env"
fi
if sudo test -f "$API_UNIT_TARGET"; then
  sudo cp "$API_UNIT_TARGET" "$STATE_DIR/api.service"
  touch "$STATE_DIR/had-api-unit"
fi
if sudo test -f "$WORKER_UNIT_TARGET"; then
  sudo cp "$WORKER_UNIT_TARGET" "$STATE_DIR/worker.service"
  touch "$STATE_DIR/had-worker-unit"
fi
if sudo systemctl is-active --quiet therecordbase-crm-api; then
  touch "$STATE_DIR/api-was-active"
fi
if sudo systemctl is-active --quiet therecordbase-crm-worker; then
  touch "$STATE_DIR/worker-was-active"
fi
if sudo systemctl is-enabled --quiet therecordbase-crm-api; then
  touch "$STATE_DIR/api-was-enabled"
fi
if sudo systemctl is-enabled --quiet therecordbase-crm-worker; then
  touch "$STATE_DIR/worker-was-enabled"
fi

DEPLOY_COMPLETE=0
rollback_on_failure() {
  if [[ "$DEPLOY_COMPLETE" == "1" ]]; then
    return
  fi
  "$REPO_ROOT/ops/deploy/rollback-crm-release.sh" "$STATE_DIR" || true
}
trap rollback_on_failure EXIT

readonly RELEASE_ID="${DEPLOY_VERSION}-$(date -u +%Y%m%d%H%M%S)"
readonly NEW_RELEASE="$RELEASES_ROOT/$RELEASE_ID"
printf '%s\n' "$NEW_RELEASE" > "$STATE_DIR/new-release"

sudo install -d -o ubuntu -g ubuntu -m 0755 /opt/therecordbase-crm "$RELEASES_ROOT"
install -d -m 0755 "$NEW_RELEASE/app/crm" "$NEW_RELEASE/bin" "$NEW_RELEASE/public/crm"

# Package only the standalone CRM source. The release never includes the TRB
# backend, frontend, environment, uploads, or runtime state.
rsync -a \
  --exclude 'web/' \
  --exclude 'infra/' \
  crm/ "$NEW_RELEASE/app/crm/"
install -m 0755 ops/crm/start-api.sh "$NEW_RELEASE/bin/start-api.sh"
install -m 0755 ops/crm/start-worker.sh "$NEW_RELEASE/bin/start-worker.sh"

python3 -m venv "$NEW_RELEASE/venv"
"$NEW_RELEASE/venv/bin/pip" install --disable-pip-version-check -r crm/api/requirements.txt

load_public_web_build_env "$CRM_API_ENV_FILE"
cd crm/web
npm ci --no-audit --no-fund
npm run build
cd "$REPO_ROOT"
unset VITE_CRM_ENTERPRISE_SALES_URL

if [[ ! -s crm/web/dist/index.html ]]; then
  echo "CRM web build did not produce crm/web/dist/index.html." >&2
  exit 1
fi
if ! grep -Fq '<div id="crm-root">' crm/web/dist/index.html; then
  echo "CRM web build is missing its independent crm-root mount point." >&2
  exit 1
fi
rsync -a --delete crm/web/dist/ "$NEW_RELEASE/public/crm/"

# Create/harden the exact non-owner roles before migrations. The protected role
# file is never loaded by either application service, and its passwords are
# removed from the deployment environment immediately after psql exits.
if ! command -v psql >/dev/null 2>&1; then
  echo "psql is required to provision isolated CRM runtime roles." >&2
  exit 1
fi
load_env_file "$CRM_ROLE_ENV_FILE"
sh "$REPO_ROOT/crm/infra/postgres/provision-runtime-roles.sh"
clear_role_provisioning_environment

# Migrations run from the packaged release against the dedicated CRM database.
# Production migrations must remain backward compatible with the previous app
# release because automatic schema downgrades are intentionally unsafe.
load_env_file "$CRM_API_ENV_FILE"
load_env_file "$CRM_WORKER_ENV_FILE"
load_env_file "$CRM_MIGRATION_ENV_FILE"
cd "$NEW_RELEASE/app"
"$NEW_RELEASE/venv/bin/alembic" -c crm/migrations/alembic.ini upgrade head

# Reapply grants after new objects exist, revoke immutable-ledger mutations,
# then erase raw role passwords before verifying or starting either service.
load_env_file "$CRM_ROLE_ENV_FILE"
sh "$REPO_ROOT/crm/infra/postgres/provision-runtime-roles.sh"
clear_role_provisioning_environment
"$NEW_RELEASE/venv/bin/python" -m crm.migrations.verify_runtime_role
cd "$REPO_ROOT"

CRM_WORKER_ENABLED="${CRM_WORKER_ENABLED:-true}"
case "$CRM_WORKER_ENABLED" in
  true|false) ;;
  *)
    echo "CRM_WORKER_ENABLED must be true or false." >&2
    exit 1
    ;;
esac

DEPLOY_ENV_TMP="$(mktemp /tmp/therecordbase-crm-deploy-env.XXXXXX)"
{
  printf 'CRM_APP_VERSION=%s\n' "$DEPLOY_VERSION"
  printf 'CRM_REPO_ROOT=%s\n' "$CURRENT_LINK/app"
  printf 'CRM_PYTHON_BIN=%s\n' "$CURRENT_LINK/venv/bin/python"
} > "$DEPLOY_ENV_TMP"
sudo install -m 0644 "$DEPLOY_ENV_TMP" "$DEPLOY_ENV_TARGET"
rm -f "$DEPLOY_ENV_TMP"

sudo install -m 0644 ops/systemd/therecordbase.slice /etc/systemd/system/therecordbase.slice
sudo install -m 0644 ops/systemd/therecordbase-crm-api.service "$API_UNIT_TARGET"
sudo install -m 0644 ops/systemd/therecordbase-crm-worker.service "$WORKER_UNIT_TARGET"
sudo ln -sfn "$NEW_RELEASE" "$CURRENT_LINK"
touch "$STATE_DIR/current-switched"

sudo systemctl daemon-reload
TRB_SLICE_MEMORY_MAX=$(sudo systemctl show therecordbase.slice --property=MemoryMax --value)
TRB_SLICE_MEMORY_HIGH=$(sudo systemctl show therecordbase.slice --property=MemoryHigh --value)
EXPECTED_TRB_SLICE_MEMORY_MAX=$((13 * 1024 * 1024 * 1024))
if [[ ! "$TRB_SLICE_MEMORY_MAX" =~ ^[0-9]+$ ]] || (( TRB_SLICE_MEMORY_MAX != EXPECTED_TRB_SLICE_MEMORY_MAX )); then
  echo "TRB aggregate memory ceiling is not safely applied (MemoryMax=$TRB_SLICE_MEMORY_MAX)." >&2
  exit 1
fi
if [[ ! "$TRB_SLICE_MEMORY_HIGH" =~ ^[0-9]+$ ]] || (( TRB_SLICE_MEMORY_HIGH <= 0 || TRB_SLICE_MEMORY_HIGH >= TRB_SLICE_MEMORY_MAX )); then
  echo "TRB aggregate memory pressure threshold is not safely applied (MemoryHigh=$TRB_SLICE_MEMORY_HIGH, MemoryMax=$TRB_SLICE_MEMORY_MAX)." >&2
  exit 1
fi
sudo systemctl enable therecordbase-crm-api
sudo systemctl restart therecordbase-crm-api
if [[ "$CRM_WORKER_ENABLED" == "true" ]]; then
  sudo systemctl enable therecordbase-crm-worker
  sudo systemctl restart therecordbase-crm-worker
else
  sudo systemctl disable --now therecordbase-crm-worker >/dev/null 2>&1 || true
fi

CRM_API_READY=0
for _ in {1..45}; do
  if curl -fsS --connect-timeout 1 --max-time 3 \
    http://127.0.0.1:8010/api/crm/v1/health \
    | grep -Fq '"status":"ok"'; then
    CRM_API_READY=1
    break
  fi
  sleep 1
done

if [[ "$CRM_API_READY" != "1" ]]; then
  sudo systemctl status therecordbase-crm-api --no-pager >&2 || true
  sudo journalctl -u therecordbase-crm-api -n 100 --no-pager >&2 || true
  exit 1
fi

if [[ "$CRM_WORKER_ENABLED" == "true" ]]; then
  for _ in {1..5}; do
    if ! sudo systemctl is-active --quiet therecordbase-crm-worker; then
      sudo systemctl status therecordbase-crm-worker --no-pager >&2 || true
      sudo journalctl -u therecordbase-crm-worker -n 100 --no-pager >&2 || true
      exit 1
    fi
    sleep 1
  done
fi

DEPLOY_COMPLETE=1
trap - EXIT
