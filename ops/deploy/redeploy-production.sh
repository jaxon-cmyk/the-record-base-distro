#!/usr/bin/env bash

set -euo pipefail

cd /home/ubuntu/the-record-base-distro
git fetch origin main
git reset --hard origin/main
.venv/bin/pip install -r backend/requirements.txt
printf 'REACT_APP_BACKEND_URL=https://therecordbase.com\n' > frontend/.env.production
cd frontend
npm ci --no-audit --no-fund
BUILD_TMP=/tmp/therecordbase-frontend-build
rm -rf "$BUILD_TMP"
BUILD_PATH="$BUILD_TMP" npm run build
rsync -a --delete "$BUILD_TMP"/ ./build/
cd ..

if [[ ! -f /etc/therecordbase/backend.env ]]; then
  echo "Missing /etc/therecordbase/backend.env; refusing to restart the API." >&2
  exit 1
fi

DEPLOY_VERSION=$(git rev-parse --short HEAD)
DEPLOY_ENV_TMP=$(mktemp /tmp/therecordbase-deploy-env.XXXXXX)
printf 'APP_VERSION=%s\n' "$DEPLOY_VERSION" > "$DEPLOY_ENV_TMP"
sudo install -m 0644 "$DEPLOY_ENV_TMP" /etc/therecordbase/deploy.env
rm -f "$DEPLOY_ENV_TMP"

NGINX_TARGET=/etc/nginx/sites-available/therecordbase.conf
NGINX_ENABLED=/etc/nginx/sites-enabled/therecordbase.conf
NGINX_BACKUP_DIR=$(mktemp -d /tmp/therecordbase-nginx.XXXXXX)
NGINX_HAD_CONFIG=0
NGINX_HAD_ENABLED=0
DEPLOY_SUCCESS=0
PM2_STOPPED=0
PM2_TRB_STOPPED=0
PM2_LEGACY_STOPPED=0
BACKEND_READY=0

if sudo test -e "$NGINX_TARGET" || sudo test -L "$NGINX_TARGET"; then
  sudo cp -a "$NGINX_TARGET" "$NGINX_BACKUP_DIR/target"
  NGINX_HAD_CONFIG=1
fi
if sudo test -e "$NGINX_ENABLED" || sudo test -L "$NGINX_ENABLED"; then
  sudo cp -a "$NGINX_ENABLED" "$NGINX_BACKUP_DIR/enabled"
  NGINX_HAD_ENABLED=1
fi

restore_nginx() {
  if [[ "$DEPLOY_SUCCESS" == "1" ]]; then
    return
  fi
  echo "Deployment failed; restoring the previous nginx configuration." >&2
  if [[ "$NGINX_HAD_CONFIG" == "1" ]]; then
    sudo rm -f "$NGINX_TARGET"
    sudo cp -a "$NGINX_BACKUP_DIR/target" "$NGINX_TARGET"
  else
    sudo rm -f "$NGINX_TARGET"
  fi
  sudo rm -f "$NGINX_ENABLED"
  if [[ "$NGINX_HAD_ENABLED" == "1" ]]; then
    sudo cp -a "$NGINX_BACKUP_DIR/enabled" "$NGINX_ENABLED"
  fi
  sudo nginx -t >/dev/null 2>&1 && sudo systemctl reload nginx || true
  if [[ "$BACKEND_READY" != "1" && "$PM2_STOPPED" == "1" ]] && command -v pm2 >/dev/null 2>&1; then
    sudo systemctl stop therecordbase-backend >/dev/null 2>&1 || true
    if [[ "$PM2_TRB_STOPPED" == "1" ]]; then
      pm2 restart TheRecordBase >/dev/null 2>&1 || true
    fi
    if [[ "$PM2_LEGACY_STOPPED" == "1" ]]; then
      pm2 restart record-base-api >/dev/null 2>&1 || true
    fi
  fi
  sudo rm -rf "$NGINX_BACKUP_DIR" >/dev/null 2>&1 || true
}
trap restore_nginx EXIT

sudo install -m 0644 ops/nginx/therecordbase.conf "$NGINX_TARGET"
sudo ln -sfn "$NGINX_TARGET" "$NGINX_ENABLED"
NGINX_TEST_OUTPUT=$(sudo nginx -t 2>&1) || {
  echo "$NGINX_TEST_OUTPUT" >&2
  exit 1
}
if echo "$NGINX_TEST_OUTPUT" | grep -Eiq 'conflicting server name|duplicate'; then
  echo "$NGINX_TEST_OUTPUT" >&2
  echo "Nginx reported a conflicting or duplicate server block; refusing to reload." >&2
  exit 1
fi

sudo install -m 0644 ops/systemd/therecordbase-backend.service /etc/systemd/system/therecordbase-backend.service
sudo systemctl daemon-reload

if command -v pm2 >/dev/null 2>&1; then
  if pm2 describe TheRecordBase >/dev/null 2>&1; then
    pm2 stop TheRecordBase
    PM2_STOPPED=1
    PM2_TRB_STOPPED=1
  fi
  if pm2 describe record-base-api >/dev/null 2>&1; then
    pm2 stop record-base-api
    PM2_STOPPED=1
    PM2_LEGACY_STOPPED=1
  fi
fi

if ! sudo systemctl enable --now therecordbase-backend; then
  exit 1
fi
sudo systemctl restart therecordbase-backend

BACKEND_MEMORY_MAX=$(sudo systemctl show therecordbase-backend --property=MemoryMax --value)
BACKEND_MEMORY_HIGH=$(sudo systemctl show therecordbase-backend --property=MemoryHigh --value)
EXPECTED_MEMORY_MAX=$((18 * 1024 * 1024 * 1024))
if [[ ! "$BACKEND_MEMORY_MAX" =~ ^[0-9]+$ ]] || (( BACKEND_MEMORY_MAX <= 0 || BACKEND_MEMORY_MAX > EXPECTED_MEMORY_MAX )); then
  echo "Backend memory ceiling is not safely applied (MemoryMax=$BACKEND_MEMORY_MAX)." >&2
  exit 1
fi
if [[ ! "$BACKEND_MEMORY_HIGH" =~ ^[0-9]+$ ]] || (( BACKEND_MEMORY_HIGH <= 0 || BACKEND_MEMORY_HIGH >= BACKEND_MEMORY_MAX )); then
  echo "Backend memory pressure threshold is not safely applied (MemoryHigh=$BACKEND_MEMORY_HIGH, MemoryMax=$BACKEND_MEMORY_MAX)." >&2
  exit 1
fi

for _ in {1..30}; do
  if curl -fsS --connect-timeout 1 --max-time 2 http://127.0.0.1:8001/api/ | grep -q '"message"'; then
    BACKEND_READY=1
    break
  fi
  sleep 1
done
if [[ "$BACKEND_READY" != "1" ]]; then
  sudo systemctl status therecordbase-backend --no-pager >&2 || true
  sudo journalctl -u therecordbase-backend -n 100 --no-pager >&2 || true
  exit 1
fi

if [[ "$PM2_STOPPED" == "1" ]]; then
  pm2 save --force
  pm2 delete TheRecordBase >/dev/null 2>&1 || true
  pm2 delete record-base-api >/dev/null 2>&1 || true
  pm2 save --force
fi

sudo systemctl reload nginx
PUBLIC_HEADERS=$(mktemp /tmp/therecordbase-headers.XXXXXX)
PUBLIC_BODY=$(mktemp /tmp/therecordbase-body.XXXXXX)
curl -fsS --connect-timeout 5 --max-time 20 -D "$PUBLIC_HEADERS" -o "$PUBLIC_BODY" https://therecordbase.com/api/
grep -Eiq '^content-type:.*application/json' "$PUBLIC_HEADERS"
grep -q '"message"' "$PUBLIC_BODY"
grep -Fq "\"version\":\"$DEPLOY_VERSION\"" "$PUBLIC_BODY"

curl -fsS --connect-timeout 5 --max-time 20 -D "$PUBLIC_HEADERS" -o "$PUBLIC_BODY" https://therecordbase.com/awards
grep -Eiq '^content-type:.*text/html' "$PUBLIC_HEADERS"
grep -Fq '<div id="root">' "$PUBLIC_BODY"

curl -fsS --connect-timeout 5 --max-time 20 -D "$PUBLIC_HEADERS" -o "$PUBLIC_BODY" https://therecordbase.com/freelance/
grep -Eiq '^content-type:.*text/html' "$PUBLIC_HEADERS"
grep -Fq '<div id="root">' "$PUBLIC_BODY"
if grep -Fq 'Maintenance mode' "$PUBLIC_BODY"; then
  echo "Freelance SPA health check returned the maintenance page." >&2
  exit 1
fi

DEPLOY_SUCCESS=1
trap - EXIT
sudo rm -rf "$NGINX_BACKUP_DIR" || true
rm -f "$PUBLIC_HEADERS" "$PUBLIC_BODY" || true
echo "Deployed $DEPLOY_VERSION; backend JSON, awards, and freelance SPA health checks passed."
