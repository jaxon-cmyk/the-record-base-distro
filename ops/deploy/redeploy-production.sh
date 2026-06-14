#!/usr/bin/env bash

set -euo pipefail

cd /home/ubuntu/the-record-base-distro
git fetch origin main
git reset --hard origin/main
.venv/bin/pip install -r backend/requirements.txt
printf 'REACT_APP_BACKEND_URL=https://therecordbase.com\n' > frontend/.env.production
cd frontend
BUILD_TMP=/tmp/therecordbase-frontend-build
rm -rf "$BUILD_TMP"
BUILD_PATH="$BUILD_TMP" npm run build
rsync -a --delete "$BUILD_TMP"/ ./build/
cd ..
pm2 restart TheRecordBase
sudo systemctl reload nginx
