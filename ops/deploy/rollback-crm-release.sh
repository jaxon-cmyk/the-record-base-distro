#!/usr/bin/env bash

set -euo pipefail

if [[ $# -ne 1 ]]; then
  echo "Usage: $0 ROLLBACK_STATE_DIRECTORY" >&2
  exit 2
fi

readonly STATE_DIR="$1"
readonly RELEASES_ROOT="/opt/therecordbase-crm/releases"
readonly CURRENT_LINK="/opt/therecordbase-crm/current"
readonly DEPLOY_ENV_TARGET="/etc/therecordbase/crm-deploy.env"
readonly API_UNIT_TARGET="/etc/systemd/system/therecordbase-crm-api.service"
readonly WORKER_UNIT_TARGET="/etc/systemd/system/therecordbase-crm-worker.service"

if [[ ! -d "$STATE_DIR" ]]; then
  exit 0
fi

read_state() {
  local name="$1"
  if [[ -f "$STATE_DIR/$name" ]]; then
    sed -n '1p' "$STATE_DIR/$name"
  fi
}

restore_file() {
  local marker="$1"
  local backup="$2"
  local target="$3"

  if [[ -f "$STATE_DIR/$marker" ]]; then
    sudo install -m 0644 "$STATE_DIR/$backup" "$target"
  else
    sudo rm -f "$target"
  fi
}

echo "Rolling the standalone CRM back to its pre-deploy release." >&2

if [[ -f "$STATE_DIR/current-switched" ]]; then
  PREVIOUS_RELEASE="$(read_state previous-release)"
  if [[ -n "$PREVIOUS_RELEASE" && "$PREVIOUS_RELEASE" == "$RELEASES_ROOT/"* && -d "$PREVIOUS_RELEASE" ]]; then
    sudo ln -sfn "$PREVIOUS_RELEASE" "$CURRENT_LINK"
  else
    sudo rm -f "$CURRENT_LINK"
  fi
fi

restore_file had-deploy-env deploy.env "$DEPLOY_ENV_TARGET"
restore_file had-api-unit api.service "$API_UNIT_TARGET"
restore_file had-worker-unit worker.service "$WORKER_UNIT_TARGET"
sudo systemctl daemon-reload

if [[ -f "$STATE_DIR/api-was-active" ]]; then
  sudo systemctl restart therecordbase-crm-api || true
else
  sudo systemctl stop therecordbase-crm-api >/dev/null 2>&1 || true
fi

if [[ -f "$STATE_DIR/worker-was-active" ]]; then
  sudo systemctl restart therecordbase-crm-worker || true
else
  sudo systemctl stop therecordbase-crm-worker >/dev/null 2>&1 || true
fi

if [[ ! -f "$STATE_DIR/api-was-enabled" ]]; then
  sudo systemctl disable therecordbase-crm-api >/dev/null 2>&1 || true
fi
if [[ ! -f "$STATE_DIR/worker-was-enabled" ]]; then
  sudo systemctl disable therecordbase-crm-worker >/dev/null 2>&1 || true
fi

NEW_RELEASE="$(read_state new-release)"
PREVIOUS_RELEASE="$(read_state previous-release)"
if [[ -n "$NEW_RELEASE" && "$NEW_RELEASE" == "$RELEASES_ROOT/"* && "$NEW_RELEASE" != "$PREVIOUS_RELEASE" && -d "$NEW_RELEASE" ]]; then
  sudo rm -rf "$NEW_RELEASE"
fi
