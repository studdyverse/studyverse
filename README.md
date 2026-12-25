# Studyverse

Study Together. Grow Together. Web, iOS and Android from one Next.js codebase.

## Requirements
Node 24+ (Capacitor 9 CLI), pnpm 12, Docker.

## First run
```bash
cp .env.example .env && cp .env packages/db/.env
docker compose up -d
# set COOKIE_SECRET in .env (openssl rand -base64 48)
pnpm install                 # runs prisma generate
pnpm db:migrate -- --name init
pnpm dev                     # web on :3000, API on :4000
```

## Payments (Razorpay)
1. Put your test key id and secret in `.env`.
2. In the Razorpay dashboard add a webhook to `<public API URL>/api/webhooks/razorpay`
   for `payment.captured` and `order.paid`, with its own secret in `RAZORPAY_WEBHOOK_SECRET`.
3. Turn on automatic capture for the account. Uncaptured payments are not activated.
   Locally, expose the API with a tunnel to receive webhooks.

## Mobile shells
```bash
cd apps/web
export CAPACITOR_SERVER_URL=https://your-production-url
pnpm cap:add:ios && pnpm cap:add:android   # once
pnpm cap:sync                              # after changing capacitor.config.ts or plugins
```
Web deploys reach both apps with no store release. Rebuild the shells only when native plugins or permissions change.

## Checks
```bash
pnpm typecheck && pnpm test
pnpm --filter @studyverse/web e2e   # needs: pnpm exec playwright install
```

## Study library
Admins upload notes and videos at `/admin/library`; subscribers open them at `/library`.
```bash
pnpm --filter @studyverse/api make-admin you@example.com   # after creating the account on the site
```
On your own computer files are saved in `apps/api/.data/storage`. In production they go to Cloudflare R2 (see `DEPLOY.md`).
Videos are served as plain MP4 or WebM, so compress them to 720p or lower before uploading (HandBrake works well).

## Publishing
See `DEPLOY.md`.
