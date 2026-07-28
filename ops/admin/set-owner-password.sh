#!/usr/bin/env bash

set -euo pipefail

ENV_FILE="${BACKEND_ENV_FILE:-/etc/therecordbase/backend.env}"
ADMIN_EMAIL="jaxon@jaxonwestmusic.com"

if [[ $EUID -ne 0 ]]; then
  echo "Run this command with sudo so it can update $ENV_FILE." >&2
  exit 1
fi

if [[ ! -f "$ENV_FILE" ]]; then
  echo "Missing $ENV_FILE." >&2
  exit 1
fi

read -r -s -p "New password for $ADMIN_EMAIL: " password
printf '\n'
read -r -s -p "Confirm password: " confirmation
printf '\n'

if [[ "$password" != "$confirmation" ]]; then
  echo "Passwords do not match." >&2
  exit 1
fi
if (( ${#password} < 12 || ${#password} > 128 )); then
  echo "Password must be between 12 and 128 characters." >&2
  exit 1
fi
if [[ "$password" != "${password# }" || "$password" != "${password% }" ]]; then
  echo "Password cannot begin or end with a space." >&2
  exit 1
fi
if [[ "$password" == \"*\" || "$password" == \'*\' ]]; then
  echo "Password cannot be wrapped in matching quote characters." >&2
  exit 1
fi

env_dir=$(dirname "$ENV_FILE")
backend_user="${SUDO_USER:-ubuntu}"
if ! id "$backend_user" >/dev/null 2>&1; then
  echo "Backend service user does not exist: $backend_user" >&2
  exit 1
fi
backend_group=$(id -gn "$backend_user")

tmp_file=$(mktemp "$env_dir/.backend.env.XXXXXX")
cleanup() {
  rm -f "$tmp_file"
}
trap cleanup EXIT

found_allow=0
found_email=0
found_password=0
while IFS= read -r line || [[ -n "$line" ]]; do
  case "$line" in
    ALLOW_ADMIN_BOOTSTRAP=*)
      printf 'ALLOW_ADMIN_BOOTSTRAP=true\n' >> "$tmp_file"
      found_allow=1
      ;;
    ADMIN_EMAIL=*)
      printf 'ADMIN_EMAIL=%s\n' "$ADMIN_EMAIL" >> "$tmp_file"
      found_email=1
      ;;
    ADMIN_PASSWORD=*)
      printf 'ADMIN_PASSWORD=%s\n' "$password" >> "$tmp_file"
      found_password=1
      ;;
    *)
      printf '%s\n' "$line" >> "$tmp_file"
      ;;
  esac
done < "$ENV_FILE"

(( found_allow )) || printf 'ALLOW_ADMIN_BOOTSTRAP=true\n' >> "$tmp_file"
(( found_email )) || printf 'ADMIN_EMAIL=%s\n' "$ADMIN_EMAIL" >> "$tmp_file"
(( found_password )) || printf 'ADMIN_PASSWORD=%s\n' "$password" >> "$tmp_file"

chown root:"$backend_group" "$tmp_file"
chmod 0640 "$tmp_file"
mv "$tmp_file" "$ENV_FILE"
trap - EXIT
unset password confirmation

if command -v pm2 >/dev/null 2>&1 && sudo -u "$backend_user" pm2 describe TheRecordBase >/dev/null 2>&1; then
  sudo -u "$backend_user" pm2 restart TheRecordBase >/dev/null
elif systemctl list-unit-files therecordbase-backend.service >/dev/null 2>&1; then
  systemctl restart therecordbase-backend
else
  echo "Password saved, but no supported backend service was found to restart." >&2
  exit 1
fi

echo "Admin password saved and backend restarted for $ADMIN_EMAIL."
unset ADMIN_EMAIL backend_group backend_user
