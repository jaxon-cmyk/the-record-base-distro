#!/usr/bin/env bash

set -euo pipefail

readonly REPO_ROOT="${CRM_REPO_ROOT:-/home/ubuntu/the-record-base-distro}"
readonly PYTHON_BIN="${CRM_PYTHON_BIN:-$REPO_ROOT/.venv-crm/bin/python}"

: "${CRM_DATABASE_URL:?CRM_DATABASE_URL must be set in the dedicated CRM environment}"
: "${CRM_JWT_SECRET:?CRM_JWT_SECRET must be set in the dedicated CRM environment}"
: "${CRM_REFRESH_SECRET:?CRM_REFRESH_SECRET must be set in the dedicated CRM environment}"
if [[ -n "${CRM_WORKER_DATABASE_URL:-}" ]]; then
  echo "CRM_WORKER_DATABASE_URL must not be visible to the CRM API process." >&2
  exit 1
fi

CRM_API_HOST="${CRM_API_HOST:-127.0.0.1}"
CRM_API_PORT="${CRM_API_PORT:-8010}"
CRM_WEB_CONCURRENCY="${CRM_WEB_CONCURRENCY:-1}"
CRM_UVICORN_LIMIT_CONCURRENCY="${CRM_UVICORN_LIMIT_CONCURRENCY:-200}"
CRM_UVICORN_LIMIT_MAX_REQUESTS="${CRM_UVICORN_LIMIT_MAX_REQUESTS:-10000}"
CRM_UVICORN_BACKLOG="${CRM_UVICORN_BACKLOG:-1024}"
CRM_UVICORN_TIMEOUT_KEEP_ALIVE="${CRM_UVICORN_TIMEOUT_KEEP_ALIVE:-10}"

if [[ ! "$CRM_WEB_CONCURRENCY" =~ ^[1-9][0-9]*$ ]]; then
  echo "CRM_WEB_CONCURRENCY must be a positive integer." >&2
  exit 1
fi
if (( CRM_WEB_CONCURRENCY > 1 )); then
  echo "Capping CRM_WEB_CONCURRENCY at 1 so the core API keeps priority on the 16 GB / 3 OCPU Oracle host profile." >&2
  CRM_WEB_CONCURRENCY=1
fi
if [[ ! "$CRM_UVICORN_LIMIT_CONCURRENCY" =~ ^[1-9][0-9]*$ ]]; then
  echo "CRM_UVICORN_LIMIT_CONCURRENCY must be a positive integer." >&2
  exit 1
fi
if (( CRM_UVICORN_LIMIT_CONCURRENCY > 200 )); then
  echo "Capping CRM_UVICORN_LIMIT_CONCURRENCY at 200 for the 16 GB / 3 OCPU Oracle host profile." >&2
  CRM_UVICORN_LIMIT_CONCURRENCY=200
fi

export CRM_API_HOST CRM_API_PORT CRM_WEB_CONCURRENCY
export CRM_UVICORN_LIMIT_CONCURRENCY CRM_UVICORN_LIMIT_MAX_REQUESTS
export CRM_UVICORN_BACKLOG CRM_UVICORN_TIMEOUT_KEEP_ALIVE
export PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1

cd "$REPO_ROOT"

exec "$PYTHON_BIN" -m uvicorn crm.api.app:app \
  --host "$CRM_API_HOST" \
  --port "$CRM_API_PORT" \
  --workers "$CRM_WEB_CONCURRENCY" \
  --limit-concurrency "$CRM_UVICORN_LIMIT_CONCURRENCY" \
  --limit-max-requests "$CRM_UVICORN_LIMIT_MAX_REQUESTS" \
  --backlog "$CRM_UVICORN_BACKLOG" \
  --timeout-keep-alive "$CRM_UVICORN_TIMEOUT_KEEP_ALIVE" \
  --proxy-headers \
  --forwarded-allow-ips "127.0.0.1"
