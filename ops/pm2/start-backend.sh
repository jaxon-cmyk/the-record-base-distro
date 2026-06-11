#!/usr/bin/env bash

set -euo pipefail

REPO_ROOT="/home/ubuntu/the-record-base-distro"
ENV_FILE="/etc/therecordbase/backend.env"

cd "$REPO_ROOT"

set -a
source "$ENV_FILE"
set +a

exec "$REPO_ROOT/.venv/bin/python" -m uvicorn backend.server:app --host 127.0.0.1 --port 8001
