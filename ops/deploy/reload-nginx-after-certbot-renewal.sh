#!/usr/bin/env bash
set -euo pipefail

# Certbot runs this deploy hook only after a certificate has actually renewed.
systemctl reload nginx
