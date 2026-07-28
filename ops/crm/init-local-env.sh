#!/usr/bin/env bash
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
ENV_FILE="$REPO_ROOT/crm/infra/.env"
TEMPLATE_FILE="$REPO_ROOT/crm/infra/environment.template"

umask 077

secure_hex() {
  local bytes="$1"
  if ! command -v openssl >/dev/null 2>&1; then
    echo "openssl is required to generate isolated CRM development secrets." >&2
    exit 1
  fi
  openssl rand -hex "$bytes"
}

append_missing_secret() {
  local key="$1"
  local bytes="$2"
  local generated
  if grep -Eq "^[[:space:]]*${key}=[^[:space:]]+" "$ENV_FILE"; then
    return
  fi
  generated="$(secure_hex "$bytes")"
  printf '\n%s=%s\n' "$key" "$generated" >> "$ENV_FILE"
  ADDED_SECRET_COUNT=$((ADDED_SECRET_COUNT + 1))
}

if [[ -e "$ENV_FILE" ]]; then
  ADDED_SECRET_COUNT=0
  # Add only secrets introduced after the original local environment format.
  # Existing values are never sourced, printed, regenerated, or overwritten.
  append_missing_secret CRM_API_POSTGRES_PASSWORD 24
  append_missing_secret CRM_WORKER_POSTGRES_PASSWORD 24
  append_missing_secret CRM_TEMPORAL_POSTGRES_PASSWORD 24
  append_missing_secret CRM_WORKER_JWT_SECRET 48
  append_missing_secret CRM_WORKER_REFRESH_SECRET 48
  append_missing_secret CRM_WORKER_ACTION_TOKEN_SECRET 48
  DATABASE_URL_UPGRADED="$(python3 - "$ENV_FILE" <<'PY'
from pathlib import Path
import re
import sys
from urllib.parse import quote, urlsplit, urlunsplit

path = Path(sys.argv[1])
values: dict[str, str] = {}
for raw_line in path.read_text(encoding="utf-8").splitlines():
    line = raw_line.strip()
    if not line or line.startswith("#") or "=" not in line:
        continue
    key, value = line.split("=", 1)
    if re.fullmatch(r"[A-Za-z_][A-Za-z0-9_]*", key.strip()):
        values[key.strip()] = value.strip().strip("'\"")

password = values.get("CRM_API_POSTGRES_PASSWORD", "")
current_url = values.get("CRM_DATABASE_URL", "")
if not password:
    raise SystemExit("CRM_API_POSTGRES_PASSWORD upgrade failed")

if current_url.startswith("postgresql+asyncpg://"):
    parsed = urlsplit(current_url)
    if parsed.username == "crm_runtime":
        print("0")
        raise SystemExit(0)
    host = parsed.hostname or "127.0.0.1"
    if ":" in host and not host.startswith("["):
        host = f"[{host}]"
    if parsed.port:
        host = f"{host}:{parsed.port}"
    path_and_query = (parsed.path, parsed.query, parsed.fragment)
else:
    host = f"127.0.0.1:{values.get('CRM_POSTGRES_PORT', '5433')}"
    path_and_query = (f"/{values.get('CRM_POSTGRES_DB', 'crm')}", "", "")

runtime_url = urlunsplit(
    (
        "postgresql+asyncpg",
        f"crm_runtime:{quote(password, safe='')}@{host}",
        path_and_query[0],
        path_and_query[1],
        path_and_query[2],
    )
)
with path.open("a", encoding="utf-8") as output:
    output.write(f"\nCRM_DATABASE_URL={runtime_url}\n")
print("1")
PY
)"
  chmod 0600 "$ENV_FILE"
  if [[ "$ADDED_SECRET_COUNT" -gt 0 ]]; then
    echo "Upgraded CRM local environment with $ADDED_SECRET_COUNT missing isolated secrets: $ENV_FILE"
  else
    echo "CRM local environment already initialized: $ENV_FILE"
  fi
  if [[ "$DATABASE_URL_UPGRADED" == "1" ]]; then
    echo "Updated the local API DSN to the non-owner crm_runtime role."
  fi
  exit 0
fi

if ! command -v openssl >/dev/null 2>&1; then
  echo "openssl is required to generate isolated CRM development secrets." >&2
  exit 1
fi

POSTGRES_PASSWORD="$(openssl rand -hex 24)"
API_POSTGRES_PASSWORD="$(openssl rand -hex 24)"
WORKER_POSTGRES_PASSWORD="$(openssl rand -hex 24)"
TEMPORAL_POSTGRES_PASSWORD="$(openssl rand -hex 24)"
REDIS_PASSWORD="$(openssl rand -hex 24)"
CLICKHOUSE_PASSWORD="$(openssl rand -hex 24)"
S3_ACCESS_KEY="$(openssl rand -hex 12)"
S3_SECRET_KEY="$(openssl rand -hex 32)"
JWT_SECRET="$(openssl rand -hex 48)"
REFRESH_SECRET="$(openssl rand -hex 48)"
ACTION_TOKEN_SECRET="$(openssl rand -hex 48)"
WORKER_JWT_SECRET="$(openssl rand -hex 48)"
WORKER_REFRESH_SECRET="$(openssl rand -hex 48)"
WORKER_ACTION_TOKEN_SECRET="$(openssl rand -hex 48)"

cp "$TEMPLATE_FILE" "$ENV_FILE"
python3 - "$ENV_FILE" \
  "$POSTGRES_PASSWORD" \
  "$API_POSTGRES_PASSWORD" \
  "$WORKER_POSTGRES_PASSWORD" \
  "$TEMPORAL_POSTGRES_PASSWORD" \
  "$REDIS_PASSWORD" \
  "$CLICKHOUSE_PASSWORD" \
  "$S3_ACCESS_KEY" \
  "$S3_SECRET_KEY" \
  "$JWT_SECRET" \
  "$REFRESH_SECRET" \
  "$ACTION_TOKEN_SECRET" \
  "$WORKER_JWT_SECRET" \
  "$WORKER_REFRESH_SECRET" \
  "$WORKER_ACTION_TOKEN_SECRET" <<'PY'
from pathlib import Path
import sys

path = Path(sys.argv[1])
replacements = {
    "CHANGE_ME_LOCAL_POSTGRES_PASSWORD": sys.argv[2],
    "CHANGE_ME_LOCAL_API_POSTGRES_PASSWORD": sys.argv[3],
    "CHANGE_ME_LOCAL_WORKER_POSTGRES_PASSWORD": sys.argv[4],
    "CHANGE_ME_LOCAL_TEMPORAL_POSTGRES_PASSWORD": sys.argv[5],
    "CHANGE_ME_LOCAL_REDIS_PASSWORD": sys.argv[6],
    "CHANGE_ME_LOCAL_CLICKHOUSE_PASSWORD": sys.argv[7],
    "CHANGE_ME_LOCAL_S3_ACCESS_KEY": sys.argv[8],
    "CHANGE_ME_LOCAL_S3_SECRET_KEY": sys.argv[9],
    "CHANGE_ME_GENERATE_AT_LEAST_32_RANDOM_BYTES": sys.argv[10],
    "CHANGE_ME_GENERATE_A_DIFFERENT_32_RANDOM_BYTES": sys.argv[11],
    "CHANGE_ME_GENERATE_A_THIRD_32_RANDOM_BYTE_SECRET": sys.argv[12],
    "CHANGE_ME_GENERATE_WORKER_ONLY_RANDOM_VALUE_AT_LEAST_32_BYTES": sys.argv[13],
    "CHANGE_ME_GENERATE_A_DIFFERENT_WORKER_ONLY_32_BYTE_VALUE": sys.argv[14],
    "CHANGE_ME_GENERATE_A_THIRD_WORKER_ONLY_32_BYTE_VALUE": sys.argv[15],
}
value = path.read_text()
for marker, replacement in replacements.items():
    value = value.replace(marker, replacement)
unhandled = [
    line for line in value.splitlines()
    if line and not line.lstrip().startswith("#") and "=CHANGE_ME" in line
]
if unhandled:
    raise SystemExit("The CRM environment template contains an unhandled placeholder")
path.write_text(value)
PY

chmod 0600 "$ENV_FILE"
echo "Created isolated CRM development environment: $ENV_FILE"
