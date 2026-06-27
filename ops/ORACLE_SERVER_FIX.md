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
WEB_CONCURRENCY=4
MONGO_MAX_POOL_SIZE=40
MONGO_MIN_POOL_SIZE=2
ADMIN_EMAIL=jaxon@therecordbase.com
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
TOOLOST_SANDBOX_CLIENT_ID=a1f09ea4-70a2-4625-9ee7-6660aad07385
TOOLOST_SANDBOX_CLIENT_SECRET=<your Too Lost sandbox client secret>
TOOLOST_SANDBOX_REDIRECT_URI=https://therecordbase.com/api
TOOLOST_SANDBOX_API_BASE_URL=https://api-sandbox.toolost.com/v1
TOOLOST_SANDBOX_AUTHORIZE_URL=https://sandbox.toolost.com/oauth/authorize
TOOLOST_SANDBOX_REGISTER_URL=https://sandbox.toolost.com/oauth/register
TOOLOST_SANDBOX_TOKEN_URL=https://sandbox.toolost.com/oauth/token
TONEGRID_ENV=sandbox
TONEGRID_API_BASE_URL=https://api-sandbox.tonegrid.pro/api
TONEGRID_API_KEY=<your ToneGrid sandbox API key>
TONEGRID_WEBHOOK_SECRET=<your ToneGrid sandbox webhook signing secret>
TONEGRID_SANDBOX_API_BASE_URL=https://api-sandbox.tonegrid.pro/api
TONEGRID_SANDBOX_API_KEY=<your ToneGrid sandbox API key>
TONEGRID_SANDBOX_WEBHOOK_SECRET=<your ToneGrid sandbox webhook signing secret>
TONEGRID_LIVE_API_BASE_URL=https://api.tonegrid.pro
TONEGRID_LIVE_API_KEY=<your ToneGrid live API key>
TONEGRID_LIVE_WEBHOOK_SECRET=<your ToneGrid live webhook signing secret>
```

Keep `TONEGRID_ENV=sandbox`, `TONEGRID_API_BASE_URL=https://api-sandbox.tonegrid.pro/api`, and `TONEGRID_API_KEY=<sandbox key>` while testing. Store the live key now, but do not point `TONEGRID_API_KEY` at the live key until production delivery is intentionally enabled in code and operations.

In ToneGrid, create the sandbox webhook subscription with:

```text
URL: https://therecordbase.com/api/webhooks/tonegrid
Events: ingestion.*, release.dsp.*.*
```

Save the returned sandbox webhook secret into `TONEGRID_WEBHOOK_SECRET` and `TONEGRID_SANDBOX_WEBHOOK_SECRET`.

### 4. Install and enable the persistent backend service

```bash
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
pm2 logs record-base-api --lines 100
```

If PM2 still reports `No module named uvicorn`, install the backend dependencies into the repo virtualenv and retry:

```bash
cd /home/ubuntu/the-record-base-distro
python3 -m venv .venv
.venv/bin/pip install -r backend/requirements.txt
pm2 restart record-base-api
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
