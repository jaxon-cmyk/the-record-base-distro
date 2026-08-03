#!/usr/bin/env bash

set -euo pipefail

REPO_ROOT="/home/ubuntu/the-record-base-distro"
ENV_FILE="/etc/therecordbase/backend.env"

cd "$REPO_ROOT"

if [[ ! -r "$ENV_FILE" ]]; then
  echo "Cannot read $ENV_FILE as $(id -un). Ensure /etc/therecordbase is root:ubuntu 0750 and backend.env is root:ubuntu 0640." >&2
  exit 1
fi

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

WEB_CONCURRENCY="${WEB_CONCURRENCY:-3}"
BACKEND_HOST="${BACKEND_HOST:-127.0.0.1}"
BACKEND_PORT="${BACKEND_PORT:-8001}"
MONGO_MAX_POOL_SIZE="${MONGO_MAX_POOL_SIZE:-24}"
MONGO_MIN_POOL_SIZE="${MONGO_MIN_POOL_SIZE:-2}"
UVICORN_LIMIT_CONCURRENCY="${UVICORN_LIMIT_CONCURRENCY:-350}"
UVICORN_LIMIT_MAX_REQUESTS="${UVICORN_LIMIT_MAX_REQUESTS:-10000}"
UVICORN_BACKLOG="${UVICORN_BACKLOG:-2048}"
UVICORN_TIMEOUT_KEEP_ALIVE="${UVICORN_TIMEOUT_KEEP_ALIVE:-10}"
MALLOC_ARENA_MAX="${MALLOC_ARENA_MAX:-2}"
PYTHONUNBUFFERED="${PYTHONUNBUFFERED:-1}"

if [[ ! "$WEB_CONCURRENCY" =~ ^[1-9][0-9]*$ ]]; then
  echo "WEB_CONCURRENCY must be a positive integer." >&2
  exit 1
fi
if (( WEB_CONCURRENCY > 3 )); then
  echo "Capping WEB_CONCURRENCY at 3 for the 16 GB / 3 OCPU Oracle host profile." >&2
  WEB_CONCURRENCY=3
fi

if [[ ! "$MONGO_MAX_POOL_SIZE" =~ ^[1-9][0-9]*$ ]]; then
  echo "MONGO_MAX_POOL_SIZE must be a positive integer." >&2
  exit 1
fi
if (( MONGO_MAX_POOL_SIZE > 24 )); then
  echo "Capping MONGO_MAX_POOL_SIZE at 24 per worker for the 16 GB / 3 OCPU Oracle host profile." >&2
  MONGO_MAX_POOL_SIZE=24
fi
if [[ ! "$MONGO_MIN_POOL_SIZE" =~ ^[0-9]+$ ]] || (( MONGO_MIN_POOL_SIZE > MONGO_MAX_POOL_SIZE )); then
  echo "MONGO_MIN_POOL_SIZE must be a non-negative integer no larger than MONGO_MAX_POOL_SIZE." >&2
  exit 1
fi
if [[ ! "$UVICORN_LIMIT_CONCURRENCY" =~ ^[1-9][0-9]*$ ]]; then
  echo "UVICORN_LIMIT_CONCURRENCY must be a positive integer." >&2
  exit 1
fi
if (( UVICORN_LIMIT_CONCURRENCY > 350 )); then
  echo "Capping UVICORN_LIMIT_CONCURRENCY at 350 per worker for the 16 GB / 3 OCPU Oracle host profile." >&2
  UVICORN_LIMIT_CONCURRENCY=350
fi

export WEB_CONCURRENCY BACKEND_HOST BACKEND_PORT MONGO_MAX_POOL_SIZE MONGO_MIN_POOL_SIZE
export UVICORN_LIMIT_CONCURRENCY UVICORN_LIMIT_MAX_REQUESTS UVICORN_BACKLOG UVICORN_TIMEOUT_KEEP_ALIVE
export MALLOC_ARENA_MAX PYTHONUNBUFFERED

exec "$REPO_ROOT/.venv/bin/python" -m uvicorn backend.server:app \
  --host "$BACKEND_HOST" \
  --port "$BACKEND_PORT" \
  --workers "$WEB_CONCURRENCY" \
  --limit-concurrency "$UVICORN_LIMIT_CONCURRENCY" \
  --limit-max-requests "$UVICORN_LIMIT_MAX_REQUESTS" \
  --backlog "$UVICORN_BACKLOG" \
  --timeout-keep-alive "$UVICORN_TIMEOUT_KEEP_ALIVE" \
  --proxy-headers \
  --forwarded-allow-ips "127.0.0.1"
