#!/usr/bin/env bash
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
ENV_FILE="$REPO_ROOT/crm/infra/.env"
COMPOSE_FILE="$REPO_ROOT/crm/infra/docker-compose.yml"

if ! command -v docker >/dev/null 2>&1; then
  echo "Docker with Compose is required for the one-command CRM stack." >&2
  exit 1
fi

if [[ ! -f "$ENV_FILE" ]]; then
  "$REPO_ROOT/ops/crm/init-local-env.sh"
fi

docker compose --env-file "$ENV_FILE" -f "$COMPOSE_FILE" up -d --build

set -a
# shellcheck disable=SC1090
source "$ENV_FILE"
set +a

WEB_PORT="${CRM_WEB_PORT:-5174}"
API_PORT="${CRM_API_PORT:-8010}"
API_HEALTH="http://127.0.0.1:${API_PORT}/api/crm/v1/health"
WEB_URL="http://127.0.0.1:${WEB_PORT}/crm/"

for _ in $(seq 1 60); do
  if curl -fsS --connect-timeout 2 --max-time 4 "$API_HEALTH" >/dev/null \
    && curl -fsS --connect-timeout 2 --max-time 4 "$WEB_URL" >/dev/null; then
    echo "CRM is ready: $WEB_URL"
    exit 0
  fi
  sleep 2
done

echo "CRM containers started, but the health gate did not pass within two minutes." >&2
docker compose --env-file "$ENV_FILE" -f "$COMPOSE_FILE" ps >&2
exit 1
