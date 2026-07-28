#!/usr/bin/env bash

set -euo pipefail

readonly REPO_ROOT="${CRM_REPO_ROOT:-/home/ubuntu/the-record-base-distro}"
readonly PYTHON_BIN="${CRM_PYTHON_BIN:-$REPO_ROOT/.venv-crm/bin/python}"

: "${CRM_WORKER_DATABASE_URL:?CRM_WORKER_DATABASE_URL must be set in the dedicated worker environment}"
: "${CRM_TEMPORAL_ADDRESS:?CRM_TEMPORAL_ADDRESS must be set in the dedicated CRM environment}"

# The shared Settings model requires CRM_DATABASE_URL, but worker code always
# opens CRM_WORKER_DATABASE_URL. Override any inherited value with a deliberately
# non-routable sentinel so this process can never gain the API runtime role.
export CRM_DATABASE_URL="postgresql+asyncpg://crm_api_unavailable:disabled@127.0.0.1:1/crm_api_unavailable"

export PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1

cd "$REPO_ROOT"
exec "$PYTHON_BIN" -m crm.api.worker
