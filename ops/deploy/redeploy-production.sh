#!/usr/bin/env bash

set -euo pipefail

cd /home/ubuntu/the-record-base-distro
if ! sudo test -s /etc/letsencrypt/live/wl.therecordbase.com/fullchain.pem || ! sudo test -s /etc/letsencrypt/live/wl.therecordbase.com/privkey.pem; then
  echo "Missing the wl.therecordbase.com TLS certificate; issue it before deployment:" >&2
  echo "  sudo certbot certonly --webroot -w /var/www/certbot -d wl.therecordbase.com" >&2
  exit 1
fi
if ! getent hosts distrogrid.therecordbase.com >/dev/null 2>&1; then
  echo "distrogrid.therecordbase.com does not resolve; add its production DNS record before deployment." >&2
  exit 1
fi
if ! sudo openssl x509 -in /etc/letsencrypt/live/therecordbase.com/fullchain.pem -noout -ext subjectAltName 2>/dev/null | grep -Fq 'DNS:distrogrid.therecordbase.com'; then
  echo "The therecordbase.com TLS certificate does not cover distrogrid.therecordbase.com." >&2
  echo "Issue or renew the certificate with that hostname before installing the updated nginx configuration." >&2
  exit 1
fi

git fetch origin main
git reset --hard origin/main
.venv/bin/pip install -r backend/requirements.txt
printf 'REACT_APP_BACKEND_URL=https://therecordbase.com\n' > frontend/.env.production
cd frontend
npm ci --no-audit --no-fund --legacy-peer-deps
BUILD_TMP=/tmp/therecordbase-frontend-build
rm -rf "$BUILD_TMP"
DISABLE_ESLINT_PLUGIN=true BUILD_PATH="$BUILD_TMP" TRB_SEO_AFFILIATE_API="${TRB_SEO_AFFILIATE_API:-https://therecordbase.com/api/public/affiliates/jaxonwest}" npm run build:trb
cd ..

sudo install -d -o root -g ubuntu -m 0750 /etc/therecordbase
if [[ ! -f /etc/therecordbase/backend.env ]]; then
  echo "Missing /etc/therecordbase/backend.env; refusing to restart the API." >&2
  exit 1
fi
sudo chown root:ubuntu /etc/therecordbase/backend.env
sudo chmod 0640 /etc/therecordbase/backend.env
CRM_ENABLED=0
SKIP_CRM_DEPLOYMENT=${SKIP_CRM_DEPLOYMENT:-0}
if [[ "$SKIP_CRM_DEPLOYMENT" == "1" ]]; then
  echo "CRM deployment skipped by SKIP_CRM_DEPLOYMENT=1."
  CRM_ENABLED=0
elif sudo test -r /etc/therecordbase/crm-api.env \
  && sudo test -r /etc/therecordbase/crm-worker.env \
  && sudo test -r /etc/therecordbase/crm-migrate.env \
  && sudo test -r /etc/therecordbase/crm-roles.env; then
  CRM_ENABLED=1
else
  echo "CRM deployment skipped: crm-api.env, crm-worker.env, crm-migrate.env, and crm-roles.env must all be provisioned." >&2
  echo "The isolated /crm routes will remain unavailable without affecting the existing TRB deployment." >&2
fi

sudo install -m 0644 ops/systemd/therecordbase.slice /etc/systemd/system/therecordbase.slice
sudo systemctl daemon-reload

DEPLOY_VERSION=$(git rev-parse --short HEAD)
DEPLOY_ENV_TMP=$(mktemp /tmp/therecordbase-deploy-env.XXXXXX)
printf 'APP_VERSION=%s\n' "$DEPLOY_VERSION" > "$DEPLOY_ENV_TMP"
sudo install -m 0644 "$DEPLOY_ENV_TMP" /etc/therecordbase/deploy.env
rm -f "$DEPLOY_ENV_TMP"

NGINX_TARGET=/etc/nginx/sites-available/therecordbase.conf
NGINX_ENABLED=/etc/nginx/sites-enabled/therecordbase.conf
STORE_NGINX_SOURCE=ops/nginx/store.therecordbase.com.conf
STORE_NGINX_TARGET=/etc/nginx/sites-available/store.therecordbase.com.conf
STORE_NGINX_ENABLED=/etc/nginx/sites-enabled/store.therecordbase.com.conf
STORE_NGINX_LEGACY_ENABLED=/etc/nginx/sites-enabled/store.therecordbase.com
if sudo test -e /etc/nginx/sites-enabled/store.therecordbase.com.live.conf || sudo test -L /etc/nginx/sites-enabled/store.therecordbase.com.live.conf; then
  STORE_NGINX_SOURCE=ops/nginx/store.therecordbase.com.live.conf
  STORE_NGINX_TARGET=/etc/nginx/sites-available/store.therecordbase.com.live.conf
  STORE_NGINX_ENABLED=/etc/nginx/sites-enabled/store.therecordbase.com.live.conf
fi
NGINX_BACKUP_DIR=$(mktemp -d /tmp/therecordbase-nginx.XXXXXX)
NGINX_HAD_CONFIG=0
NGINX_HAD_ENABLED=0
STORE_NGINX_HAD_CONFIG=0
STORE_NGINX_HAD_ENABLED=0
DEPLOY_SUCCESS=0
PM2_STOPPED=0
PM2_TRB_STOPPED=0
PM2_LEGACY_STOPPED=0
BACKEND_READY=0
CRM_DEPLOYED=0
CRM_ROLLBACK_DIR=""
TRB_FRONTEND_SWITCHED=0
TRB_FRONTEND_BACKUP_DIR=$(mktemp -d /tmp/therecordbase-frontend-rollback.XXXXXX)

if sudo test -e "$NGINX_TARGET" || sudo test -L "$NGINX_TARGET"; then
  sudo cp -a "$NGINX_TARGET" "$NGINX_BACKUP_DIR/target"
  NGINX_HAD_CONFIG=1
fi
if sudo test -e "$NGINX_ENABLED" || sudo test -L "$NGINX_ENABLED"; then
  sudo cp -a "$NGINX_ENABLED" "$NGINX_BACKUP_DIR/enabled"
  NGINX_HAD_ENABLED=1
fi
if sudo test -e "$STORE_NGINX_TARGET" || sudo test -L "$STORE_NGINX_TARGET"; then
  sudo cp -a "$STORE_NGINX_TARGET" "$NGINX_BACKUP_DIR/store-target"
  STORE_NGINX_HAD_CONFIG=1
fi
if sudo test -e "$STORE_NGINX_ENABLED" || sudo test -L "$STORE_NGINX_ENABLED"; then
  sudo cp -a "$STORE_NGINX_ENABLED" "$NGINX_BACKUP_DIR/store-enabled"
  STORE_NGINX_HAD_ENABLED=1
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
  sudo rm -f "$STORE_NGINX_TARGET" "$STORE_NGINX_ENABLED"
  if [[ "$STORE_NGINX_HAD_CONFIG" == "1" ]]; then
    sudo cp -a "$NGINX_BACKUP_DIR/store-target" "$STORE_NGINX_TARGET"
  fi
  if [[ "$STORE_NGINX_HAD_ENABLED" == "1" ]]; then
    sudo cp -a "$NGINX_BACKUP_DIR/store-enabled" "$STORE_NGINX_ENABLED"
  fi
  sudo nginx -t >/dev/null 2>&1 && sudo systemctl reload nginx || true
  if [[ "$CRM_DEPLOYED" == "1" && -n "$CRM_ROLLBACK_DIR" ]]; then
    ops/deploy/rollback-crm-release.sh "$CRM_ROLLBACK_DIR" || true
    CRM_DEPLOYED=0
  fi
  if [[ -n "$CRM_ROLLBACK_DIR" ]]; then
    sudo rm -rf "$CRM_ROLLBACK_DIR" >/dev/null 2>&1 || true
  fi
  if [[ "$TRB_FRONTEND_SWITCHED" == "1" ]]; then
    echo "Deployment failed; restoring the previous TRB and Jaxon West Creative frontend." >&2
    rsync -a --delete "$TRB_FRONTEND_BACKUP_DIR"/ frontend/build/ || true
    TRB_FRONTEND_SWITCHED=0
  fi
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
  rm -rf "$TRB_FRONTEND_BACKUP_DIR" "$BUILD_TMP" >/dev/null 2>&1 || true
}
trap restore_nginx EXIT

# Build, migrate, and activate the isolated CRM release before exposing its
# routes. The helper records enough state for this script's failure trap to
# restore the previous web/API/worker release if any later health check fails.
if [[ "$CRM_ENABLED" == "1" ]]; then
  CRM_ROLLBACK_DIR=$(mktemp -d /tmp/therecordbase-crm-rollback.XXXXXX)
  ops/deploy/deploy-crm-release.sh "$DEPLOY_VERSION" "$CRM_ROLLBACK_DIR"
  CRM_DEPLOYED=1
fi

sudo rm -f "$STORE_NGINX_LEGACY_ENABLED"
sudo install -m 0644 ops/nginx/therecordbase.conf "$NGINX_TARGET"
sudo ln -sfn "$NGINX_TARGET" "$NGINX_ENABLED"
sudo install -m 0644 "$STORE_NGINX_SOURCE" "$STORE_NGINX_TARGET"
sudo ln -sfn "$STORE_NGINX_TARGET" "$STORE_NGINX_ENABLED"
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
TRB_SLICE_MEMORY_MAX=$(sudo systemctl show therecordbase.slice --property=MemoryMax --value)
TRB_SLICE_MEMORY_HIGH=$(sudo systemctl show therecordbase.slice --property=MemoryHigh --value)
EXPECTED_MEMORY_MAX=$((10 * 1024 * 1024 * 1024))
EXPECTED_SLICE_MEMORY_MAX=$((13 * 1024 * 1024 * 1024))
if [[ ! "$BACKEND_MEMORY_MAX" =~ ^[0-9]+$ ]] || (( BACKEND_MEMORY_MAX <= 0 || BACKEND_MEMORY_MAX > EXPECTED_MEMORY_MAX )); then
  echo "Backend memory ceiling is not safely applied (MemoryMax=$BACKEND_MEMORY_MAX)." >&2
  exit 1
fi
if [[ ! "$BACKEND_MEMORY_HIGH" =~ ^[0-9]+$ ]] || (( BACKEND_MEMORY_HIGH <= 0 || BACKEND_MEMORY_HIGH >= BACKEND_MEMORY_MAX )); then
  echo "Backend memory pressure threshold is not safely applied (MemoryHigh=$BACKEND_MEMORY_HIGH, MemoryMax=$BACKEND_MEMORY_MAX)." >&2
  exit 1
fi
if [[ ! "$TRB_SLICE_MEMORY_MAX" =~ ^[0-9]+$ ]] || (( TRB_SLICE_MEMORY_MAX != EXPECTED_SLICE_MEMORY_MAX )); then
  echo "TRB aggregate memory ceiling is not safely applied (MemoryMax=$TRB_SLICE_MEMORY_MAX)." >&2
  exit 1
fi
if [[ ! "$TRB_SLICE_MEMORY_HIGH" =~ ^[0-9]+$ ]] || (( TRB_SLICE_MEMORY_HIGH <= 0 || TRB_SLICE_MEMORY_HIGH >= TRB_SLICE_MEMORY_MAX )); then
  echo "TRB aggregate memory pressure threshold is not safely applied (MemoryHigh=$TRB_SLICE_MEMORY_HIGH, MemoryMax=$TRB_SLICE_MEMORY_MAX)." >&2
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

# Activate the already-built TRB/Jaxon West Creative bundle only after the
# backend and the optional isolated CRM release are healthy. Keep a complete
# copy so any later nginx or public-route failure restores the previous bundle.
mkdir -p frontend/build
rsync -a --delete frontend/build/ "$TRB_FRONTEND_BACKUP_DIR"/
rsync -a --delete "$BUILD_TMP"/ frontend/build/
TRB_FRONTEND_SWITCHED=1

sudo systemctl reload nginx
PUBLIC_HEADERS=$(mktemp /tmp/therecordbase-headers.XXXXXX)
PUBLIC_BODY=$(mktemp /tmp/therecordbase-body.XXXXXX)
curl -fsS --connect-timeout 5 --max-time 20 -D "$PUBLIC_HEADERS" -o "$PUBLIC_BODY" https://therecordbase.com/api/
grep -Eiq '^content-type:.*application/json' "$PUBLIC_HEADERS"
grep -q '"message"' "$PUBLIC_BODY"
grep -Fq "\"version\":\"$DEPLOY_VERSION\"" "$PUBLIC_BODY"

if [[ "$CRM_ENABLED" == "1" ]]; then
  # Every client-side entry point must resolve to the CRM bundle when opened
  # directly or refreshed. This prevents the canonical host's main TRB SPA
  # from silently swallowing CRM deep links.
  for CRM_ROUTE in \
    crm \
    crm/login \
    crm/signup \
    crm/enterprise \
    crm/reset-password \
    crm/app/deep-link-check/dashboard \
    crm/admin; do
    curl -fsS --connect-timeout 5 --max-time 20 -D "$PUBLIC_HEADERS" -o "$PUBLIC_BODY" "https://therecordbase.com/$CRM_ROUTE"
    grep -Eiq '^content-type:.*text/html' "$PUBLIC_HEADERS"
    grep -Fq '<div id="crm-root">' "$PUBLIC_BODY"
  done

  curl -fsS --connect-timeout 5 --max-time 20 -D "$PUBLIC_HEADERS" -o "$PUBLIC_BODY" https://therecordbase.com/api/crm/v1/health
  grep -Eiq '^content-type:.*application/json' "$PUBLIC_HEADERS"
  grep -Fq '"status":"ok"' "$PUBLIC_BODY"
  grep -Fq '"service":"crm-api"' "$PUBLIC_BODY"

  curl -fsS --connect-timeout 5 --max-time 20 -D "$PUBLIC_HEADERS" -o "$PUBLIC_BODY" https://therecordbase.com/crm/manifest.webmanifest
  grep -Eiq '^content-type:.*application/manifest\+json' "$PUBLIC_HEADERS"
  grep -Fq '"start_url": "/crm/app"' "$PUBLIC_BODY"
fi

# Exact host-boundary checks prevent CRM paths from silently falling through
# to the existing admin, portal, support, B2B, or storefront applications.
for CRM_BLOCKED_HOST in \
  admin.therecordbase.com \
  portal.therecordbase.com \
  support.therecordbase.com \
  b2b.therecordbase.com \
  distrogrid.therecordbase.com \
  store.therecordbase.com; do
  for CRM_BLOCKED_PATH in crm/login api/crm/v1/health; do
    CRM_BLOCKED_STATUS=$(curl -sS --connect-timeout 5 --max-time 20 -o /dev/null -w '%{http_code}' "https://$CRM_BLOCKED_HOST/$CRM_BLOCKED_PATH")
    if [[ "$CRM_BLOCKED_STATUS" != "404" ]]; then
      echo "CRM host isolation failed for $CRM_BLOCKED_HOST/$CRM_BLOCKED_PATH (HTTP $CRM_BLOCKED_STATUS)." >&2
      exit 1
    fi
  done
done

curl -fsS --connect-timeout 5 --max-time 20 -D "$PUBLIC_HEADERS" -o "$PUBLIC_BODY" https://therecordbase.com/awards
grep -Eiq '^content-type:.*text/html' "$PUBLIC_HEADERS"
grep -Fq '<div id="root">' "$PUBLIC_BODY"

for SPA_ROUTE in pricing product-suite news social/signup login mastering staff; do
  curl -fsS --connect-timeout 5 --max-time 20 -D "$PUBLIC_HEADERS" -o "$PUBLIC_BODY" "https://therecordbase.com/$SPA_ROUTE"
  grep -Eiq '^content-type:.*text/html' "$PUBLIC_HEADERS"
  grep -Fq '<div id="root">' "$PUBLIC_BODY"
done

for SPA_URL in \
  https://admin.therecordbase.com/login \
  https://admin.therecordbase.com/staff \
  https://portal.therecordbase.com/login \
  https://portal.therecordbase.com/staff \
  https://support.therecordbase.com/support \
  https://distrogrid.therecordbase.com/ \
  https://distrogrid.therecordbase.com/demo \
  https://store.therecordbase.com/stores \
  https://store.therecordbase.com/staff; do
  curl -fsSL --connect-timeout 5 --max-time 20 -D "$PUBLIC_HEADERS" -o "$PUBLIC_BODY" "$SPA_URL"
  grep -Eiq '^content-type:.*text/html' "$PUBLIC_HEADERS"
  grep -Fq '<div id="root">' "$PUBLIC_BODY"
done

curl -fsS --connect-timeout 5 --max-time 20 -D "$PUBLIC_HEADERS" -o "$PUBLIC_BODY" https://distrogrid.therecordbase.com/api/distrogrid/plans
grep -Eiq '^content-type:.*application/json' "$PUBLIC_HEADERS"
grep -Fq '"starter"' "$PUBLIC_BODY"
grep -Fq '"launch"' "$PUBLIC_BODY"

# Expected unauthenticated API failures must stay JSON instead of being
# intercepted and replaced with the storefront maintenance page.
curl -sS --connect-timeout 5 --max-time 20 -D "$PUBLIC_HEADERS" -o "$PUBLIC_BODY" https://store.therecordbase.com/api/auth/me
grep -Eiq '^content-type:.*application/json' "$PUBLIC_HEADERS"
grep -Fq '"detail"' "$PUBLIC_BODY"

# The white-label DNS target should present its own valid certificate and
# redirect to the canonical site; this catches stale/conflicting nginx vhosts.
curl -fsS --connect-timeout 5 --max-time 20 --max-redirs 0 -D "$PUBLIC_HEADERS" -o /dev/null https://wl.therecordbase.com/
grep -Eiq '^location:[[:space:]]*https://therecordbase\.com/' "$PUBLIC_HEADERS"

# The external Incident.io status page is canonical at its root, not /status.
curl -fsSL --connect-timeout 5 --max-time 20 -D "$PUBLIC_HEADERS" -o "$PUBLIC_BODY" https://status.therecordbase.com/
grep -Eiq '^content-type:.*text/html' "$PUBLIC_HEADERS"
grep -Fq 'The Record Base' "$PUBLIC_BODY"

for FREELANCE_ROUTE in \
  freelance \
  freelance/services \
  freelance/pricing \
  freelance/work \
  freelance/jaxon \
  freelance/contact; do
  curl -fsS --connect-timeout 5 --max-time 20 -D "$PUBLIC_HEADERS" -o "$PUBLIC_BODY" "https://therecordbase.com/$FREELANCE_ROUTE"
  grep -Eiq '^content-type:.*text/html' "$PUBLIC_HEADERS"
  grep -Fq '<div id="root">' "$PUBLIC_BODY"
  if grep -Fq 'Maintenance mode' "$PUBLIC_BODY"; then
    echo "Jaxon West Creative health check returned the maintenance page for /$FREELANCE_ROUTE." >&2
    exit 1
  fi
done

DEPLOY_SUCCESS=1
trap - EXIT
sudo rm -rf "$NGINX_BACKUP_DIR" || true
rm -rf "$TRB_FRONTEND_BACKUP_DIR" "$BUILD_TMP" || true
if [[ -n "$CRM_ROLLBACK_DIR" ]]; then
  sudo rm -rf "$CRM_ROLLBACK_DIR" || true
fi
rm -f "$PUBLIC_HEADERS" "$PUBLIC_BODY" || true
if [[ "$CRM_ENABLED" == "1" ]]; then
  echo "Deployed $DEPLOY_VERSION; TRB and standalone CRM API/web/worker, host isolation, portals, storefront, white-label TLS, status, and freelance health checks passed."
else
  echo "Deployed $DEPLOY_VERSION; TRB health checks passed and standalone CRM deployment remains disabled pending its isolated environment."
fi
