#!/usr/bin/env bash
# Narrow, atomic standalone deployment. Never resets or restarts the TRB application.
set -euo pipefail
if [[ $# != 2 || ! "$2" =~ ^[a-zA-Z0-9-]+$ ]]; then
    echo "Usage: deploy.sh ARCHIVE RELEASE_NAME" >&2
    exit 2
fi
archive="$1"
version="$2"
release="/opt/selah/releases/$version"
nginx_target=/etc/nginx/sites-available/therecordbase.conf
backup="/var/backups/selah-deploy-$version"
previous="$(readlink -f /opt/selah/current 2>/dev/null || true)"
sudo install -d -m 0755 /opt/selah/releases /etc/nginx/snippets
sudo install -d -m 0700 "$backup"
sudo cp -a "$nginx_target" "$backup/nginx.conf"
for file in /etc/nginx/snippets/selah.conf /etc/systemd/system/selah.service /etc/systemd/system/selah-backup.service /etc/systemd/system/selah-backup.timer; do
    if sudo test -f "$file"; then sudo cp -a "$file" "$backup/$(basename "$file")"; fi
done
nginx_before="$(sudo sha256sum "$nginx_target" | cut -d' ' -f1)"
success=0
routing_changed=0
service_changed=0
rollback() {
    if [[ "$success" == 1 ]]; then return; fi
    echo "Selah deployment failed; restoring its previous routing and service." >&2
    if [[ "$routing_changed" == 1 ]]; then
        sudo cp -a "$backup/nginx.conf" "$nginx_target"
        if sudo test -f "$backup/selah.conf"; then sudo cp -a "$backup/selah.conf" /etc/nginx/snippets/selah.conf; else sudo rm -f /etc/nginx/snippets/selah.conf; fi
    fi
    if [[ "$service_changed" == 1 ]]; then
        for file in /etc/systemd/system/selah.service /etc/systemd/system/selah-backup.service /etc/systemd/system/selah-backup.timer; do
            if sudo test -f "$backup/$(basename "$file")"; then sudo cp -a "$backup/$(basename "$file")" "$file"; else sudo rm -f "$file"; fi
        done
    fi
    if [[ "$service_changed" == 1 && -n "$previous" && -d "$previous" ]]; then
        sudo ln -sfn "$previous" /opt/selah/current
        sudo systemctl daemon-reload
        sudo systemctl restart selah || true
    elif [[ "$service_changed" == 1 ]]; then
        sudo systemctl stop selah selah-backup.timer 2>/dev/null || true
        sudo systemctl daemon-reload
    fi
    sudo nginx -t && sudo systemctl reload nginx || true
    echo "Rollback retained at $backup" >&2
}
trap rollback EXIT
if sudo test -e "$release"; then echo "Release path already exists" >&2; exit 1; fi
sudo install -d -m 0755 "$release"
sudo tar -xzf "$archive" -C "$release" --no-same-owner
sudo chmod -R a+rX "$release"
if ! id selah >/dev/null 2>&1; then sudo useradd --system --user-group --home-dir /var/lib/selah --no-create-home --shell /usr/sbin/nologin selah; fi
sudo install -d -o selah -g selah -m 0750 /var/lib/selah
if [[ ! -x /opt/selah/venv/bin/python ]]; then sudo python3 -m venv /opt/selah/venv; fi
sudo /opt/selah/venv/bin/python -m pip install --disable-pip-version-check -q -r "$release/requirements.txt"
sudo /opt/selah/venv/bin/python -m py_compile "$release/server.py"
if [[ "$nginx_before" != "$(sudo sha256sum "$nginx_target" | cut -d' ' -f1)" ]]; then echo "Nginx changed during preparation; refusing to overwrite concurrent changes" >&2; exit 1; fi
sudo install -m 0644 "$release/ops/nginx.conf" /etc/nginx/snippets/selah.conf
routing_changed=1
sudo python3 - "$nginx_target" <<'PY'
import pathlib,sys
p=pathlib.Path(sys.argv[1]);source=p.read_text();include='    include /etc/nginx/snippets/selah.conf;'
if include not in source:
    blocks=source.split('server {');matches=0
    for i,block in enumerate(blocks):
        if 'listen 443' in block and 'server_name therecordbase.com ' in block:
            lines=block.splitlines()
            for j,line in enumerate(lines):
                if 'server_name therecordbase.com ' in line:
                    lines.insert(j+1,include);break
            blocks[i]='\n'.join(lines)+'\n';matches+=1
    if matches!=1: raise SystemExit('Canonical HTTPS server block was not uniquely identified')
    p.write_text('server {'.join(blocks))
PY
service_changed=1
sudo install -m 0644 "$release/ops/selah.service" /etc/systemd/system/selah.service
sudo install -m 0644 "$release/ops/selah-backup.service" /etc/systemd/system/selah-backup.service
sudo install -m 0644 "$release/ops/selah-backup.timer" /etc/systemd/system/selah-backup.timer
sudo nginx -t
sudo ln -sfn "$release" /opt/selah/current
sudo systemctl daemon-reload
sudo systemctl enable selah >/dev/null
sudo systemctl restart selah
ready=0
for attempt in {1..20}; do
    if curl --fail --silent http://127.0.0.1:8020/selah/api/health >/dev/null; then ready=1; break; fi
    sleep 1
done
if [[ "$ready" != 1 ]]; then sudo journalctl -u selah -n 35 --no-pager; exit 1; fi
sudo systemctl reload nginx
public_ready=0
for attempt in {1..15}; do
    if curl --fail --silent https://therecordbase.com/selah/api/health | /opt/selah/venv/bin/python -c 'import json,sys; data=json.load(sys.stdin); assert data.get("status")=="ok" and data.get("service")=="selah"' 2>/dev/null; then public_ready=1; break; fi
    sleep 1
done
if [[ "$public_ready" != 1 ]]; then echo "The public route did not return Selah health JSON" >&2; exit 1; fi
curl --fail --silent https://therecordbase.com/selah/ >/dev/null
test "$(curl -s -o /dev/null -w '%{http_code}' https://therecordbase.com/selah/api/admin)" = 401
sudo systemctl is-active --quiet therecordbase-backend
sudo systemctl is-active --quiet nginx
sudo systemctl enable --now selah-backup.timer >/dev/null
sudo systemctl start selah-backup.service
success=1
echo
echo "Selah deployed: https://therecordbase.com/selah/"
echo "Release: $release"
echo "Rollback: $backup"
