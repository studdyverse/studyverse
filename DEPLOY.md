# Publishing Studyverse

One small Linux server runs the website, the API and the database. Cloudflare R2 stores the study files and videos
(it charges nothing for downloads, which keeps a ₹5 plan viable). Caddy provides HTTPS.

Why not Vercel's free plan: its Hobby tier is for non-commercial use, and this is a paid product.
A single server also becomes the home for live video rooms later, which need open UDP ports.

## What you need
- A domain name (any registrar).
- A Linux server: Ubuntu 24.04, at least 2 GB RAM. Check current prices at DigitalOcean, Hetzner, Vultr or similar.
- A Cloudflare account (free) for R2 file storage.

## 1. Prepare the files on your Windows PC
In `E:\STUDYVERSE\App` run `pnpm --filter @studyverse/db exec prisma migrate dev --name library` once, so the
database changes for the library exist as a migration. Then, from `E:\STUDYVERSE`:

    tar -czf studyverse.tgz --exclude=node_modules --exclude=.next --exclude=.data --exclude=.env --exclude=.git App

Use this archive, not an older one: it contains your `prisma/migrations` folder.

## 2. Cloudflare R2 (file storage)
1. Cloudflare dashboard, R2, create a bucket named `studyverse-library`. Keep it private.
2. R2, Manage API tokens, create a token with Object Read and Write on that bucket. Copy the Access Key ID and Secret.
   The Account ID is shown on the R2 overview page.
3. Bucket, Settings, CORS policy, add (use your real domain):

       [{"AllowedOrigins":["https://studyverse.example"],"AllowedMethods":["PUT"],"AllowedHeaders":["Content-Type"],"MaxAgeSeconds":3600}]

   Without this the admin upload page fails in the browser.

## 3. Set up the server
Connect: `ssh root@YOUR_SERVER_IP`. Then:

    apt update && apt upgrade -y
    apt install -y ufw postgresql debian-keyring debian-archive-keyring apt-transport-https curl gpg
    curl -fsSL https://deb.nodesource.com/setup_24.x | bash -
    apt install -y nodejs
    npm install -g pnpm@12.29.0 pm2
    curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
    curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' | tee /etc/apt/sources.list.d/caddy-stable.list
    apt update && apt install -y caddy
    ufw allow OpenSSH && ufw allow 80 && ufw allow 443 && ufw --force enable

## 4. Create the database
    sudo -u postgres psql

    CREATE USER studyverse WITH PASSWORD 'CHOOSE-A-LONG-PASSWORD' CREATEDB;
    CREATE DATABASE studyverse OWNER studyverse;
    \q

## 5. Upload and configure the app
From your PC: `scp studyverse.tgz root@YOUR_SERVER_IP:/root/`. On the server:

    cd /root && tar -xzf studyverse.tgz && cd App
    cp .env.example .env
    nano .env

Set at least:

    NODE_ENV=production
    DATABASE_URL=postgresql://studyverse:YOUR-DB-PASSWORD@localhost:5432/studyverse
    WEB_ORIGIN=https://studyverse.example
    COOKIE_SECRET=<new value: openssl rand -base64 48>
    R2_ACCOUNT_ID=...  R2_ACCESS_KEY_ID=...  R2_SECRET_ACCESS_KEY=...  R2_BUCKET=studyverse-library
    GOOGLE_CLIENT_ID=...  GOOGLE_CLIENT_SECRET=...
    RAZORPAY_KEY_ID=...  RAZORPAY_KEY_SECRET=...  RAZORPAY_WEBHOOK_SECRET=...

Then: `cp .env packages/db/.env`. Use a NEW `COOKIE_SECRET`; never reuse the one from your PC.

## 6. Install, create tables, build, start
    pnpm install
    pnpm --filter @studyverse/db exec prisma migrate deploy
    pnpm --filter @studyverse/web build
    pm2 start deploy/ecosystem.config.cjs
    pm2 save
    pm2 startup        # run the command it prints, then: pm2 save

## 7. Domain and HTTPS
1. At your domain's DNS, add an `A` record for `studyverse.example` pointing to the server IP (in Cloudflare DNS, use "DNS only").
2. `cp deploy/Caddyfile.example /etc/caddy/Caddyfile`, edit the domain, then `systemctl reload caddy`.
3. Open `https://studyverse.example`.

## 8. Make yourself the library admin
Create your account on the live site, then on the server:

    cd /root/App && pnpm --filter @studyverse/api make-admin you@example.com

Sign out and in, and "Manage library" appears on your account page.

## 9. Turn on real payments and Google
- Razorpay: finish KYC, switch to Live Mode, create live keys, put them in `.env`. Add a webhook to
  `https://studyverse.example/api/webhooks/razorpay` for `payment.captured` and `order.paid`, with its own secret in
  `RAZORPAY_WEBHOOK_SECRET`. Turn on automatic capture. Razorpay needs Privacy Policy, Terms, Refund and Contact pages
  on your site before it approves you.
- Google: add `https://studyverse.example/api/auth/google/callback` as an authorised redirect URI, and move the consent
  screen from Testing to In production so anyone can sign in.
- After editing `.env`: `pm2 restart all --update-env`.

## 10. Backups and updates
Daily database backup:

    crontab -e
    0 3 * * * sudo -u postgres pg_dump studyverse | gzip > /root/backup-$(date +\%F).sql.gz

Copy backups off the server regularly. To update the app: upload a new archive, extract it, then
`pnpm install`, `pnpm --filter @studyverse/db exec prisma migrate deploy`, `pnpm --filter @studyverse/web build`, `pm2 restart all`.

## Not covered here
- Live video rooms (LiveKit) arrive with Phase 3 and need UDP ports opened.
- App Store and Play Store releases: see the notes in the project README about store billing rules.

## Publishing from GitHub

### Put the project on GitHub (once, on your PC)
1. Install Git for Windows (git-scm.com) and make a free GitHub account.
2. On github.com click New repository. Name it `studyverse`, choose **Private**, and do NOT add a README. Click Create.
3. In PowerShell, in your project folder:

       git config --global user.name "Your Name"
       git config --global user.email "you@example.com"
       git init -b main
       git add .
       git ls-files | findstr /i "\.env$"

   The last command must print nothing. If it lists a `.env` file, stop and do not commit.

       git commit -m "Studyverse"
       git remote add origin https://github.com/YOUR-USERNAME/studyverse.git
       git push -u origin main

   A browser window opens the first time so you can sign in to GitHub.
4. Commit the database migration folder too. It is created by `prisma migrate dev` and lives in `packages/db/prisma/migrations`.

### Let the server read your private repository (once, on the server)

    ssh-keygen -t ed25519 -f ~/.ssh/github_deploy -N ""
    cat ~/.ssh/github_deploy.pub

Copy the printed line. On GitHub open the repository, Settings, Deploy keys, Add deploy key, paste it, leave write access OFF. Then:

    printf 'Host github.com\n  IdentityFile ~/.ssh/github_deploy\n  IdentitiesOnly yes\n' >> ~/.ssh/config
    ssh -T git@github.com        # type yes; it should greet you
    cd /root && git clone git@github.com:YOUR-USERNAME/studyverse.git App

Then follow this guide from step 5 (create `.env`, install, migrate, build, start), skipping the upload.

### Publish an update (every time)
On your PC: `git add .`, `git commit -m "what changed"`, `git push`. On the server: `cd /root/App && bash deploy/update.sh`.

### Automatic publishing (optional)
`.github/workflows/ci-deploy.yml` tests every push and can publish by itself.
1. On your PC make a separate key: `ssh-keygen -t ed25519 -f studyverse_ci -N ""`.
2. Append the contents of `studyverse_ci.pub` to `~/.ssh/authorized_keys` on the server.
3. In the repository: Settings, Secrets and variables, Actions. Add secrets `SERVER_HOST` (the server IP), `SERVER_USER` (for example `root`) and `SERVER_SSH_KEY` (the whole contents of the private file `studyverse_ci`). Add the variable `AUTO_DEPLOY` with the value `true`.
4. Delete `studyverse_ci` from your PC afterwards.

From then on, every push to `main` that passes the tests goes live. If GitHub warns that an action version is old, raise its version number in the workflow file.
