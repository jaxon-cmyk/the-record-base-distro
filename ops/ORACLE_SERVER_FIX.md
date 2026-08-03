# Oracle Server Fix Runbook

This repo expects:

- the frontend build to be served by nginx from `frontend/build`
- the backend to run on `127.0.0.1:8001`
- nginx to proxy `/api` to the backend
- the backend to expose uploaded files from `/uploads`

## What I could verify from code

- The frontend calls `process.env.REACT_APP_BACKEND_URL + '/api'`
- The backend registers routes under `/api`
- The backend serves uploads from `/uploads`
- The backend defaults `FRONTEND_URL` to `https://therecordbase.com`

## Files added in this repo

- `ops/nginx/therecordbase.conf`
- `ops/systemd/therecordbase-backend.service`
- `ops/systemd/therecordbase.slice`
- `ops/pm2/record-base-api.config.cjs`

## Oracle VM commands

Run these on the Oracle Ubuntu instance as `ubuntu`.

### 1. Verify the public IP attached to the VM

```bash
hostname -I
ip addr show
curl -4 ifconfig.me
```

The public IP reported externally should be `161.153.8.124`.

### 2. Build the frontend for same-origin nginx proxying

```bash
cd /home/ubuntu/the-record-base-distro/frontend
printf 'REACT_APP_BACKEND_URL=https://therecordbase.com\n' | sudo tee .env.production
npm ci
npm run build
```

### 3. Create the backend environment file

```bash
sudo mkdir -p /etc/therecordbase
sudo nano /etc/therecordbase/backend.env
```

Use:

```env
MONGO_URL=<your mongo connection string>
DB_NAME=<your database name>
JWT_SECRET=<your jwt secret>
FRONTEND_URL=https://therecordbase.com
ADMIN_FRONTEND_URL=https://admin.therecordbase.com
PUBLIC_API_BASE_URL=https://therecordbase.com
B2B_FRONTEND_URL=https://b2b.therecordbase.com
CORS_ORIGINS=https://therecordbase.com,https://www.therecordbase.com,https://portal.therecordbase.com,https://admin.therecordbase.com,https://b2b.therecordbase.com
UPLOADS_DIR=/home/ubuntu/the-record-base-distro/uploads
# 16 GB / 3 OCPU Oracle host profile. The launcher caps higher stale values as a
# safeguard, but keep these values in the environment file too.
WEB_CONCURRENCY=3
MONGO_MAX_POOL_SIZE=24
MONGO_MIN_POOL_SIZE=2
ALLOW_ADMIN_BOOTSTRAP=true
ADMIN_EMAIL=jaxon@jaxonwestmusic.com
ADMIN_PASSWORD=<set a strong password>
B2B_SUPER_ADMIN_EMAIL=owner@therecordbase.com
B2B_SUPER_ADMIN_PASSWORD=<set a strong B2B owner password>
B2B_DEMO_SEED_ENABLED=false
# Only set these if B2B_DEMO_SEED_ENABLED=true in a non-production demo environment.
B2B_DEMO_OWNER_PASSWORD=
B2B_DEMO_ADMIN_PASSWORD=
B2B_DEMO_ARTIST_PASSWORD=
RESEND_API_KEY=<if used>
SENDER_EMAIL=noreply@therecordbase.com
STRIPE_API_KEY=<if used>
# Legacy standalone Sandbox Export lab only. The Admin Export queue integration
# below uses the environment-scoped TOOLOST_* values instead.
TOOLOST_SANDBOX_CLIENT_ID=a1f09ea4-70a2-4625-9ee7-6660aad07385
TOOLOST_SANDBOX_CLIENT_SECRET=<your Too Lost sandbox client secret>
TOOLOST_SANDBOX_REDIRECT_URI=https://therecordbase.com/api
TOOLOST_SANDBOX_API_BASE_URL=https://api-sandbox.toolost.com/v1
TOOLOST_SANDBOX_AUTHORIZE_URL=https://sandbox.toolost.com/oauth/authorize
TOOLOST_SANDBOX_REGISTER_URL=https://sandbox.toolost.com/oauth/register
TOOLOST_SANDBOX_TOKEN_URL=https://sandbox.toolost.com/oauth/token
# Required: set this explicitly. Never rely on an omitted or misspelled value.
# Missing/invalid values fail closed to sandbox; sandbox submissions use hidden
# copies and never remove the source release from the real export queue.
TOOLOST_ENVIRONMENT=sandbox
TOOLOST_CLIENT_ID=<your Too Lost sandbox client ID>
TOOLOST_CLIENT_SECRET=<your Too Lost sandbox client secret>
TOOLOST_REDIRECT_URI=https://therecordbase.com/api
TOOLOST_SCOPES="read:catalog read:analytics read:releases read:profile read:preferences write:releases write:preferences read:earnings read:audience read:sales"
# Safety controls: keep at least 500 calls unused and cap each fixed minute at
# 25 calls. Even two adjacent buckets total at most 50, below Too Lost Free's
# 60 requests in any rolling minute.
TOOLOST_MONTHLY_CALL_BUDGET=4500
# Never lower this below 500, even if the plan changes.
TOOLOST_REMOTE_CALL_RESERVE=500
TOOLOST_REQUESTS_PER_MINUTE=25
# Use a long random value; changing it invalidates the stored OAuth token.
TOOLOST_TOKEN_ENCRYPTION_SECRET=<long random secret>
```

Set or rotate the primary owner password with the hidden-input helper. It writes
the three admin bootstrap settings to `/etc/therecordbase/backend.env`, restricts
the file to root and the backend service group (`0640`), and restarts the active
backend:

```bash
sudo ./ops/admin/set-owner-password.sh
```

Do not put live credentials in this first configuration. Keep
`TOOLOST_ENVIRONMENT=sandbox` explicit until every sandbox check below passes. The
backend selects and enforces the matching Too Lost API, authorize, and token hosts
for the configured environment.

#### Too Lost sandbox preflight and one-release smoke test

Too Lost converts non-FLAC sources to FLAC before upload. Verify both media tools
under the same `ubuntu` account used by the backend service:

```bash
sudo -u ubuntu env PATH=/usr/local/bin:/usr/bin:/bin sh -c 'command -v ffmpeg'
sudo -u ubuntu env PATH=/usr/local/bin:/usr/bin:/bin sh -c 'command -v ffprobe'
sudo -u ubuntu ffmpeg -version
sudo -u ubuntu ffprobe -version
```

If either command is missing, install the Ubuntu `ffmpeg` package before testing:

```bash
sudo apt-get update
sudo apt-get install -y ffmpeg
```

Before starting the backend, fail the deployment check unless the environment and
safety values are exactly the sandbox values intended for testing:

```bash
test "$(sudo awk -F= '$1 == "TOOLOST_ENVIRONMENT" { print $2 }' /etc/therecordbase/backend.env)" = "sandbox"
test "$(sudo awk -F= '$1 == "TOOLOST_MONTHLY_CALL_BUDGET" { print $2 }' /etc/therecordbase/backend.env)" = "4500"
test "$(sudo awk -F= '$1 == "TOOLOST_REQUESTS_PER_MINUTE" { print $2 }' /etc/therecordbase/backend.env)" = "25"
test "$(sudo awk -F= '$1 == "TOOLOST_REMOTE_CALL_RESERVE" { print $2 }' /etc/therecordbase/backend.env)" -ge 500
```

After completing the backend and nginx steps below, restart the backend and perform
exactly one end-to-end WAV test:

```bash
sudo systemctl restart therecordbase-backend
sudo systemctl status therecordbase-backend --no-pager
```

1. Open Admin → Export and confirm the status card says **Too Lost Sandbox API**
   and **25 / minute**. Stop if it says Production.
2. Click **Connect Too Lost** (or **Reconnect**) and complete OAuth with the
   sandbox app. Click **Test connection** once and require a successful `/me`
   response.
3. Choose one cleared release already waiting in this export queue whose original
   audio upload is a `.wav` file. Using WAV is required for this smoke test because
   it exercises the server's FFmpeg-to-FLAC conversion path.
4. Click **Test in Too Lost Sandbox** once. Do not retry while the first request is
   running.
5. Require a sandbox-success message, a recorded Too Lost sandbox release ID, and
   no conversion or upload error in the backend journal. Confirm the original
   release is still present in Admin → Export and has not moved to
   `pending_distribution`.
6. Confirm the Too Lost usage card increased, remains below the 4,500 local call
   budget, and still reports a remote reserve of at least 500 calls.

```bash
sudo journalctl -u therecordbase-backend --since "15 minutes ago" --no-pager
```

#### Exact sandbox-to-production switch

Only switch after the WAV sandbox smoke test passes. Stop the backend first so no
request can run while credentials and environment are being changed:

```bash
sudo systemctl stop therecordbase-backend
sudo nano /etc/therecordbase/backend.env
```

Change all three values together, leaving the 4,500 monthly budget, minimum 500
remote reserve, 25 RPM guard, redirect URI, scopes, and encryption secret intact:

```env
TOOLOST_ENVIRONMENT=production
TOOLOST_CLIENT_ID=<your approved Too Lost live client ID>
TOOLOST_CLIENT_SECRET=<your approved Too Lost live client secret>
```

Validate the non-secret controls before starting the service:

```bash
test "$(sudo awk -F= '$1 == "TOOLOST_ENVIRONMENT" { print $2 }' /etc/therecordbase/backend.env)" = "production"
test "$(sudo awk -F= '$1 == "TOOLOST_MONTHLY_CALL_BUDGET" { print $2 }' /etc/therecordbase/backend.env)" = "4500"
test "$(sudo awk -F= '$1 == "TOOLOST_REQUESTS_PER_MINUTE" { print $2 }' /etc/therecordbase/backend.env)" = "25"
test "$(sudo awk -F= '$1 == "TOOLOST_REMOTE_CALL_RESERVE" { print $2 }' /etc/therecordbase/backend.env)" -ge 500
sudo systemctl start therecordbase-backend
sudo systemctl status therecordbase-backend --no-pager
```

Return to Admin → Export and require the status card to say **Too Lost
Production API**. Sandbox and production OAuth tokens are stored separately, so
click **Connect Too Lost** or **Reconnect** and authorize the live app even if a
previous token exists. Run **Test connection** once. Do not submit a live release
until the production `/me` test passes and the card still shows **25 / minute**.
After the first live submission, confirm it alone moves from the export queue to
`pending_distribution`; all other approved releases must remain in the export
queue until individually sent.

### 4. Install and enable the persistent backend service

```bash
sudo cp /home/ubuntu/the-record-base-distro/ops/systemd/therecordbase.slice /etc/systemd/system/therecordbase.slice
sudo cp /home/ubuntu/the-record-base-distro/ops/systemd/therecordbase-backend.service /etc/systemd/system/therecordbase-backend.service
sudo systemctl daemon-reload
sudo systemctl enable therecordbase-backend
sudo systemctl restart therecordbase-backend
sudo systemctl status therecordbase-backend --no-pager
```

### 5. Verify the backend locally before nginx

```bash
curl -I http://127.0.0.1:8001/api/
curl http://127.0.0.1:8001/api/
ss -ltnp | grep 8001
journalctl -u therecordbase-backend -n 100 --no-pager
```

You should get a `200` response from `/api/`.

### Optional: Run the backend with PM2 instead of systemd

If you prefer PM2, use the repo config so it starts the backend from the project virtualenv instead of `/usr/bin/python3`.

```bash
cd /home/ubuntu/the-record-base-distro
pm2 delete record-base-api || true
pm2 start ops/pm2/record-base-api.config.cjs
pm2 save
pm2 status
pm2 logs TheRecordBase --lines 100
```

If PM2 still reports `No module named uvicorn`, install the backend dependencies into the repo virtualenv and retry:

```bash
cd /home/ubuntu/the-record-base-distro
python3 -m venv .venv
.venv/bin/pip install -r backend/requirements.txt
pm2 restart TheRecordBase
```

### 6. Install the nginx server block and make it the default

```bash
sudo cp /home/ubuntu/the-record-base-distro/ops/nginx/therecordbase.conf /etc/nginx/sites-available/therecordbase.conf
sudo ln -sf /etc/nginx/sites-available/therecordbase.conf /etc/nginx/sites-enabled/therecordbase.conf
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t
sudo systemctl reload nginx
sudo nginx -T | sed -n '/server_name therecordbase.com/,/}/p'
```

This avoids falling through to a Certbot-generated default `404`.

Make sure `frontend/public/maintenance.html` and `frontend/public/forbidden.html` are included in the frontend build, because `npm run build` will copy them into `frontend/build` and nginx will serve them directly during 500/502/503/504 and 403 responses.

### 6a. Confirm the active nginx config and build output

Run these checks after you deploy:

```bash
ls -l /etc/nginx/sites-enabled
sudo nginx -T | rg -n "server_name therecordbase.com|server_name .*portal\\.therecordbase\\.com|error_page 403|error_page 500 502 503 504|proxy_intercept_errors|root /home/ubuntu/the-record-base-distro/frontend/build"
ls -l /home/ubuntu/the-record-base-distro/frontend/build/index.html
ls -l /home/ubuntu/the-record-base-distro/frontend/build/maintenance.html
ls -l /home/ubuntu/the-record-base-distro/frontend/build/forbidden.html
curl -I http://127.0.0.1/
curl -I https://therecordbase.com/
```

You want to see:
- `therecordbase.conf` linked in `/etc/nginx/sites-enabled`
- the `therecordbase.com` server block in `nginx -T`
- `index.html`, `maintenance.html`, and `forbidden.html` inside `frontend/build`
- `200` or your custom branded error page instead of the default nginx screen

If `nginx -t` complains about a duplicate `default_server`, remove `default_server` from this site block and from any other enabled nginx site that still claims port 80 or 443 as the default.

If you see warnings about conflicting `server_name` entries, that means another enabled nginx file is still being loaded. Check `sudo ls -l /etc/nginx/sites-enabled` and disable any extra site that still points at the same domain or IP before reloading nginx.

### 7. Verify nginx is serving the frontend and proxying `/api`

```bash
curl -I http://127.0.0.1
curl -I http://127.0.0.1/api/
curl -I -H 'Host: therecordbase.com' http://127.0.0.1
curl -I -H 'Host: therecordbase.com' http://127.0.0.1/api/
```

### 8. Verify Ubuntu firewall rules

Check UFW if installed:

```bash
sudo ufw status verbose
```

If UFW is active:

```bash
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw reload
```

Check nftables and iptables:

```bash
sudo nft list ruleset
sudo iptables -S
sudo iptables -L -n
```

If iptables is blocking inbound traffic:

```bash
sudo iptables -I INPUT -p tcp --dport 80 -j ACCEPT
sudo iptables -I INPUT -p tcp --dport 443 -j ACCEPT
```

### 9. Verify or repair HTTPS with Certbot

If the certificate is not already present:

```bash
sudo apt-get update
sudo apt-get install -y certbot python3-certbot-nginx
sudo certbot --nginx -d therecordbase.com -d www.therecordbase.com -d portal.therecordbase.com -d admin.therecordbase.com
```

If Certbot saves the certificate but cannot install it because nginx does not have a matching `server_name` block yet:

```bash
sudo nginx -t
sudo systemctl reload nginx
sudo certbot install --cert-name therecordbase.com
```

If the certificate still does not include the admin host, expand it explicitly:

```bash
sudo certbot --nginx --cert-name therecordbase.com --expand -d therecordbase.com -d www.therecordbase.com -d portal.therecordbase.com -d admin.therecordbase.com
```

If the certificate exists but nginx is misconfigured:

```bash
sudo certbot certificates
sudo nginx -t
sudo systemctl reload nginx
```

### 10. Verify the live site from the VM

```bash
curl -I https://therecordbase.com
curl -I https://www.therecordbase.com
curl -I https://portal.therecordbase.com
curl -I https://admin.therecordbase.com
curl -I https://therecordbase.com/api/
openssl s_client -connect admin.therecordbase.com:443 -servername admin.therecordbase.com </dev/null 2>/dev/null | openssl x509 -noout -subject -issuer -dates
```

## OCI network checks

These must be correct in Oracle Cloud, or the VM can work locally but still fail publicly.

### Security list or NSG

Inbound TCP must allow:

- `0.0.0.0/0` to destination port `80`
- `0.0.0.0/0` to destination port `443`

If you use OCI CLI, inspect:

```bash
oci network vnic get --vnic-id <VNIC_OCID>
oci network subnet get --subnet-id <SUBNET_OCID>
oci network security-list get --security-list-id <SECURITY_LIST_OCID>
oci network route-table get --rt-id <ROUTE_TABLE_OCID>
```

### Route table

There must be a route:

- destination `0.0.0.0/0`
- target type `Internet Gateway`

## Expected final state

- `therecordbase.com`, `www.therecordbase.com`, `portal.therecordbase.com`, and `admin.therecordbase.com` terminate TLS in nginx
- nginx serves the SPA from `frontend/build`
- nginx proxies `/api` and `/uploads` to `127.0.0.1:8001`
- the backend runs persistently under systemd
- OCI allows inbound `80` and `443`
- the subnet route table sends `0.0.0.0/0` to the Internet Gateway
