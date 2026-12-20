#!/usr/bin/env bash
set -euo pipefail

DOMAIN="${1:-}"
TARGET_HOST="${2:-wl.therecordbase.com}"
TEMPLATE_PATH="${TEMPLATE_PATH:-/home/ubuntu/the-record-base-distro/ops/nginx/white-label-portal.example.conf}"
AVAILABLE_DIR="${AVAILABLE_DIR:-/etc/nginx/sites-available}"
ENABLED_DIR="${ENABLED_DIR:-/etc/nginx/sites-enabled}"
CERTBOT_WEBROOT="${CERTBOT_WEBROOT:-/var/www/certbot}"

if [[ -z "$DOMAIN" ]]; then
  echo "Usage: $0 portal.clientlabel.com [expected-cname-target]"
  exit 1
fi

if [[ ! "$DOMAIN" =~ ^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)+$ ]]; then
  echo "Invalid domain: $DOMAIN"
  exit 1
fi

if [[ "$DOMAIN" == "$TARGET_HOST" ]]; then
  echo "$TARGET_HOST is only the DNS target. Provision a client portal hostname instead."
  exit 1
fi

if [[ ! -f "$TEMPLATE_PATH" ]]; then
  echo "Template not found: $TEMPLATE_PATH"
  exit 1
fi

RESOLVED_CNAME="$(dig +short "$DOMAIN" CNAME | tail -n 1 | sed 's/\.$//')"
if [[ "$RESOLVED_CNAME" != "$TARGET_HOST" ]]; then
  echo "$DOMAIN must CNAME to $TARGET_HOST before provisioning."
  echo "Current CNAME: ${RESOLVED_CNAME:-none}"
  exit 1
fi

OUTPUT_PATH="$AVAILABLE_DIR/white-label-$DOMAIN.conf"
ENABLED_PATH="$ENABLED_DIR/white-label-$DOMAIN.conf"
RENDERED_CONFIG=$(mktemp /tmp/therecordbase-white-label-config.XXXXXX)
HTTP_CONFIG=$(mktemp /tmp/therecordbase-white-label-http.XXXXXX)
ROLLBACK_DIR=$(mktemp -d /tmp/therecordbase-white-label-rollback.XXXXXX)
HAD_OUTPUT=0
HAD_ENABLED=0
PROVISION_SUCCESS=0

if sudo test -e "$OUTPUT_PATH" || sudo test -L "$OUTPUT_PATH"; then
  sudo cp -a "$OUTPUT_PATH" "$ROLLBACK_DIR/output"
  HAD_OUTPUT=1
fi
if sudo test -e "$ENABLED_PATH" || sudo test -L "$ENABLED_PATH"; then
  sudo cp -a "$ENABLED_PATH" "$ROLLBACK_DIR/enabled"
  HAD_ENABLED=1
fi

restore_white_label_config() {
  rm -f "$RENDERED_CONFIG" >/dev/null 2>&1 || true
  rm -f "$HTTP_CONFIG" >/dev/null 2>&1 || true
  if [[ "$PROVISION_SUCCESS" == "1" ]]; then
    sudo rm -rf "$ROLLBACK_DIR" >/dev/null 2>&1 || true
    return
  fi
  sudo rm -f "$OUTPUT_PATH" "$ENABLED_PATH"
  if [[ "$HAD_OUTPUT" == "1" ]]; then
    sudo cp -a "$ROLLBACK_DIR/output" "$OUTPUT_PATH"
  fi
  if [[ "$HAD_ENABLED" == "1" ]]; then
    sudo cp -a "$ROLLBACK_DIR/enabled" "$ENABLED_PATH"
  fi
  sudo nginx -t >/dev/null 2>&1 && sudo systemctl reload nginx || true
  sudo rm -rf "$ROLLBACK_DIR" >/dev/null 2>&1 || true
}
trap restore_white_label_config EXIT

sudo mkdir -p "$CERTBOT_WEBROOT"
sed "s/__CLIENT_PORTAL_DOMAIN__/$DOMAIN/g" "$TEMPLATE_PATH" > "$RENDERED_CONFIG"

# Install a temporary HTTP-only vhost before ACME runs. This makes HTTP-01
# explicit and safe even when the hostname has never had a TLS certificate.
cat > "$HTTP_CONFIG" <<EOF
server {
    listen 80;
    listen [::]:80;
    server_name $DOMAIN;

    location /.well-known/acme-challenge/ {
        root $CERTBOT_WEBROOT;
    }

    location / {
        return 302 https://\$host\$request_uri;
    }
}
EOF
sudo install -m 0644 "$HTTP_CONFIG" "$OUTPUT_PATH"
sudo ln -sfn "$OUTPUT_PATH" "$ENABLED_PATH"
sudo nginx -t
sudo systemctl reload nginx

# The host already has a registered Certbot account. --keep-until-expiring
# makes the command idempotent when a verified hostname is checked again.
sudo certbot certonly --webroot -w "$CERTBOT_WEBROOT" -d "$DOMAIN" --non-interactive --agree-tos --keep-until-expiring
sudo install -m 0644 "$RENDERED_CONFIG" "$OUTPUT_PATH"
sudo ln -sfn "$OUTPUT_PATH" "$ENABLED_PATH"
sudo nginx -t
sudo systemctl reload nginx

PROVISION_SUCCESS=1
trap - EXIT
rm -f "$RENDERED_CONFIG"
rm -f "$HTTP_CONFIG"
sudo rm -rf "$ROLLBACK_DIR"

echo "White-label portal provisioned: https://$DOMAIN"
