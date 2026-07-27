#!/usr/bin/env bash
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
ENV_FILE="$REPO_ROOT/crm/infra/.env"
COMPOSE_FILE="$REPO_ROOT/crm/infra/docker-compose.yml"

if [[ ! -f "$ENV_FILE" ]]; then
  echo "No CRM local environment exists; nothing to stop."
  exit 0
fi

docker compose --env-file "$ENV_FILE" -f "$COMPOSE_FILE" down
