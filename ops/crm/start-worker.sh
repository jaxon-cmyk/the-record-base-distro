#!/usr/bin/env bash

set -euo pipefail

readonly REPO_ROOT="${CRM_REPO_ROOT:-/home/ubuntu/the-record-base-distro}"
readonly PYTHON_BIN="${CRM_PYTHON_BIN:-$REPO_ROOT/.venv-crm/bin/python}"

: "${CRM_DATABASE_URL:?CRM_DATABASE_URL must be set in the dedicated CRM environment}"
: "${CRM_TEMPORAL_ADDRESS:?CRM_TEMPORAL_ADDRESS must be set in the dedicated CRM environment}"

export PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1

cd "$REPO_ROOT"
exec "$PYTHON_BIN" -m crm.api.worker
