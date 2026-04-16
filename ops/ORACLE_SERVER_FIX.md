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
- `ops/nginx/forbidden.html`
- `ops/nginx/maintenance.html`
- `ops/systemd/therecordbase-backend.service`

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
PUBLIC_API_BASE_URL=https://therecordbase.com
CORS_ORIGINS=https://www.therecordbase.com
UPLOADS_DIR=/home/ubuntu/the-record-base-distro/uploads
ADMIN_EMAIL=jaxon@therecordbase.com
ADMIN_PASSWORD=<set a strong password>
RESEND_API_KEY=<if used>
SENDER_EMAIL=noreply@therecordbase.com
STRIPE_API_KEY=<if used>
```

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

Make sure `ops/nginx/maintenance.html` and `ops/nginx/forbidden.html` are deployed with the repo at `/home/ubuntu/the-record-base-distro/ops/nginx/maintenance.html` and `/home/ubuntu/the-record-base-distro/ops/nginx/forbidden.html`, because nginx will serve those files directly during 500/502/503/504 and 403 responses.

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
sudo certbot --nginx -d therecordbase.com -d www.therecordbase.com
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
curl -I https://therecordbase.com/api/
openssl s_client -connect therecordbase.com:443 -servername therecordbase.com </dev/null 2>/dev/null | openssl x509 -noout -subject -issuer -dates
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

- `therecordbase.com` and `www.therecordbase.com` terminate TLS in nginx
- nginx serves the SPA from `frontend/build`
- nginx proxies `/api` and `/uploads` to `127.0.0.1:8001`
- the backend runs persistently under systemd
- OCI allows inbound `80` and `443`
- the subnet route table sends `0.0.0.0/0` to the Internet Gateway
