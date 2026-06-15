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
sudo mkdir -p "$CERTBOT_WEBROOT"
sudo sed "s/__CLIENT_PORTAL_DOMAIN__/$DOMAIN/g" "$TEMPLATE_PATH" | sudo tee "$OUTPUT_PATH" >/dev/null
sudo certbot certonly --webroot -w "$CERTBOT_WEBROOT" -d "$DOMAIN"
sudo ln -sfn "$OUTPUT_PATH" "$ENABLED_DIR/white-label-$DOMAIN.conf"
sudo nginx -t
sudo systemctl reload nginx

echo "White-label portal provisioned: https://$DOMAIN"
