#!/usr/bin/env bash
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
ENV_FILE="$REPO_ROOT/crm/infra/.env"
TEMPLATE_FILE="$REPO_ROOT/crm/infra/environment.template"

if [[ -e "$ENV_FILE" ]]; then
  echo "CRM local environment already exists: $ENV_FILE"
  exit 0
fi

if ! command -v openssl >/dev/null 2>&1; then
  echo "openssl is required to generate isolated CRM development secrets." >&2
  exit 1
fi

POSTGRES_PASSWORD="$(openssl rand -hex 24)"
REDIS_PASSWORD="$(openssl rand -hex 24)"
CLICKHOUSE_PASSWORD="$(openssl rand -hex 24)"
S3_ACCESS_KEY="$(openssl rand -hex 12)"
S3_SECRET_KEY="$(openssl rand -hex 32)"
JWT_SECRET="$(openssl rand -hex 48)"
REFRESH_SECRET="$(openssl rand -hex 48)"
ACTION_TOKEN_SECRET="$(openssl rand -hex 48)"

cp "$TEMPLATE_FILE" "$ENV_FILE"
python3 - "$ENV_FILE" \
  "$POSTGRES_PASSWORD" \
  "$REDIS_PASSWORD" \
  "$CLICKHOUSE_PASSWORD" \
  "$S3_ACCESS_KEY" \
  "$S3_SECRET_KEY" \
  "$JWT_SECRET" \
  "$REFRESH_SECRET" \
  "$ACTION_TOKEN_SECRET" <<'PY'
from pathlib import Path
import sys

path = Path(sys.argv[1])
replacements = {
    "CHANGE_ME_LOCAL_POSTGRES_PASSWORD": sys.argv[2],
    "CHANGE_ME_LOCAL_REDIS_PASSWORD": sys.argv[3],
    "CHANGE_ME_LOCAL_CLICKHOUSE_PASSWORD": sys.argv[4],
    "CHANGE_ME_LOCAL_S3_ACCESS_KEY": sys.argv[5],
    "CHANGE_ME_LOCAL_S3_SECRET_KEY": sys.argv[6],
    "CHANGE_ME_GENERATE_AT_LEAST_32_RANDOM_BYTES": sys.argv[7],
    "CHANGE_ME_GENERATE_A_DIFFERENT_32_RANDOM_BYTES": sys.argv[8],
    "CHANGE_ME_GENERATE_A_THIRD_32_RANDOM_BYTE_SECRET": sys.argv[9],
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
