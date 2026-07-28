#!/usr/bin/env bash

# Never allow an inherited xtrace setting to print secret-expanded commands.
set +x
set -euo pipefail
umask 077
export PATH="/usr/sbin:/usr/bin:/sbin:/bin"

readonly CRM_API_ENV_FILE="/etc/therecordbase/crm-api.env"
readonly CRM_MIGRATION_ENV_FILE="/etc/therecordbase/crm-migrate.env"
readonly CRM_CURRENT_LINK="/opt/therecordbase-crm/current"
readonly OWNER_EMAIL="jaxon@jaxonwestmusic.com"
readonly OWNER_FULL_NAME="Jaxon West"
readonly TEMP_PASSWORD_ENV="CRM_PLATFORM_OWNER_TEMP_PASSWORD"

TEMP_PASSWORD="${CRM_PLATFORM_OWNER_TEMP_PASSWORD:-}"
CONFIRMATION=""

cleanup() {
  unset TEMP_PASSWORD CONFIRMATION CRM_PLATFORM_OWNER_TEMP_PASSWORD
  unset CRM_DATABASE_URL CRM_MIGRATION_DATABASE_URL
}
trap cleanup EXIT INT TERM

if [[ "${EUID}" -ne 0 ]]; then
  echo "Run this one-time production bootstrap with sudo." >&2
  exit 1
fi

for required_file in "$CRM_API_ENV_FILE" "$CRM_MIGRATION_ENV_FILE"; do
  if [[ ! -f "$required_file" || ! -r "$required_file" ]]; then
    echo "Missing protected CRM environment file: $required_file" >&2
    exit 1
  fi
  if [[ "$(stat -c '%U:%G:%a' "$required_file")" != "root:root:600" ]]; then
    echo "$required_file must be owned by root:root with mode 0600." >&2
    exit 1
  fi
done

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
    if [[ "$key" == "$TEMP_PASSWORD_ENV" ]]; then
      echo "$TEMP_PASSWORD_ENV must not be stored in $env_file." >&2
      exit 1
    fi
    if [[ "$value" =~ ^\"(.*)\"$ ]]; then
      value="${BASH_REMATCH[1]}"
    elif [[ "$value" =~ ^\'(.*)\'$ ]]; then
      value="${BASH_REMATCH[1]}"
    fi
    export "$key=$value"
  done < "$env_file"
}

load_env_file "$CRM_API_ENV_FILE"
load_env_file "$CRM_MIGRATION_ENV_FILE"

: "${CRM_MIGRATION_DATABASE_URL:?Missing CRM_MIGRATION_DATABASE_URL}"
export CRM_DATABASE_URL="$CRM_MIGRATION_DATABASE_URL"
unset CRM_MIGRATION_DATABASE_URL

readonly PYTHON_BIN="$CRM_CURRENT_LINK/venv/bin/python"
readonly APP_ROOT="$CRM_CURRENT_LINK/app"
if [[ ! -x "$PYTHON_BIN" || ! -d "$APP_ROOT/crm" ]]; then
  echo "The deployed CRM release is unavailable at $CRM_CURRENT_LINK." >&2
  exit 1
fi

if [[ -z "$TEMP_PASSWORD" ]]; then
  if [[ ! -t 0 ]]; then
    echo "$TEMP_PASSWORD_ENV must be supplied through a protected one-time environment when no terminal is attached." >&2
    exit 1
  fi
  IFS= read -r -s -p "Temporary CRM platform-owner password: " TEMP_PASSWORD
  printf '\n' >&2
  IFS= read -r -s -p "Confirm temporary password: " CONFIRMATION
  printf '\n' >&2
  if [[ "$TEMP_PASSWORD" != "$CONFIRMATION" ]]; then
    echo "Temporary passwords do not match." >&2
    exit 2
  fi
fi

export CRM_PLATFORM_OWNER_TEMP_PASSWORD="$TEMP_PASSWORD"
cd "$APP_ROOT"
"$PYTHON_BIN" -m crm.api.platform_owner provision-setup \
  --email "$OWNER_EMAIL" \
  --full-name "$OWNER_FULL_NAME" \
  --temporary-password-env \
  --confirm PROVISION_PLATFORM_OWNER_SETUP

echo "Platform-owner setup was provisioned for $OWNER_EMAIL. The temporary password was not printed."
echo "Sign in at /crm/login immediately and replace it with a permanent password."
