#!/usr/bin/env bash

set -euo pipefail

REPO_ROOT="/home/ubuntu/the-record-base-distro"
ENV_FILE="/etc/therecordbase/backend.env"

cd "$REPO_ROOT"

load_env_file() {
  local line key value
  while IFS= read -r line || [[ -n "$line" ]]; do
    line="${line%$''}"
    [[ -z "$line" || "$line" == \#* ]] && continue
    [[ "$line" != *=* ]] && continue

    key="${line%%=*}"
    value="${line#*=}"
    key="${key//[[:space:]]/}"

    [[ "$key" =~ ^[A-Za-z_][A-Za-z0-9_]*$ ]] || continue

    if [[ "$value" =~ ^"(.*)"$ ]]; then
      value="${BASH_REMATCH[1]}"
    elif [[ "$value" =~ ^'(.*)'$ ]]; then
      value="${BASH_REMATCH[1]}"
    fi

    export "$key=$value"
  done < "$ENV_FILE"
}

load_env_file

WEB_CONCURRENCY="${WEB_CONCURRENCY:-4}"
BACKEND_HOST="${BACKEND_HOST:-127.0.0.1}"
BACKEND_PORT="${BACKEND_PORT:-8001}"
MONGO_MAX_POOL_SIZE="${MONGO_MAX_POOL_SIZE:-40}"
MONGO_MIN_POOL_SIZE="${MONGO_MIN_POOL_SIZE:-2}"

export WEB_CONCURRENCY BACKEND_HOST BACKEND_PORT MONGO_MAX_POOL_SIZE MONGO_MIN_POOL_SIZE

exec "$REPO_ROOT/.venv/bin/python" -m uvicorn backend.server:app \
  --host "$BACKEND_HOST" \
  --port "$BACKEND_PORT" \
  --workers "$WEB_CONCURRENCY" \
  --proxy-headers \
  --forwarded-allow-ips "127.0.0.1"
