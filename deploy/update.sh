#!/usr/bin/env bash
# Run on the server to publish the latest code from GitHub.
#   cd /root/App && bash deploy/update.sh
set -euo pipefail
cd "$(dirname "$0")/.."

git fetch origin main
git reset --hard origin/main          # .env files are untracked, so your settings are kept

pnpm install --frozen-lockfile
pnpm --filter @studyverse/db exec prisma migrate deploy
pnpm --filter @studyverse/web build

pm2 startOrReload deploy/ecosystem.config.cjs --update-env
pm2 save
echo "Published $(git rev-parse --short HEAD)"
