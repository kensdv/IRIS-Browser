# IRIS Backend

Fastify + TypeScript API for IRIS accounts, Telegram-issued licenses, single-instance license locks, 2FA, device sessions, workspaces, profiles, proxies, folders, tags, extensions, tasks, templates, sharing, team invitations, payments, audit logs and profile archive storage.

## Run

```powershell
# 1. build
npm run backend:build

# 2. run (JSON fallback store, good for dev/tests)
npm run backend:start

# 3. run with MongoDB
$env:MONGODB_URI = "mongodb+srv://user:pass@cluster.example.net/"
$env:MONGODB_DB = "iris_browser"
$env:IRIS_BACKEND_SECRET = "long-random-secret"
$env:IRIS_BOT_SECRET = "telegram-bot-secret"
$env:PAYMENT_WEBHOOK_SECRET = "payment-webhook-secret"
$env:PUBLIC_URL = "https://api.irisbrowser.vip"
$env:TELEGRAM_BOT_TOKEN = "123456:ABC..."
npm run backend:start
```

`GET /health` reports `store: "mongodb"` or `store: "json"`.

## Smoke test

```powershell
npm run backend:build
npm run backend:smoke
```

Covers: signup, license login, single-instance block, heartbeat, devices, 2FA enable/login/disable, folder/tag/proxy/profile CRUD, signed archive upload/download, profile share link, team invite, bot license issue, payment webhook idempotency, Telegram `successful_payment`, audit logs.

## Connect the desktop app

Set `IRIS_BACKEND_URL` before starting IRIS (or package it in the environment). When set, the Electron app uses the HTTP backend for signup, license login, sessions, devices and 2FA. When unset it keeps the existing direct MongoDB/local encrypted store behavior.

```powershell
$env:IRIS_BACKEND_URL = "http://127.0.0.1:8787"
npm run dev
```

## Endpoints

```
GET  /health

POST /v1/auth/signup
POST /v1/auth/license-login
POST /v1/auth/login
POST /v1/auth/refresh
POST /v1/auth/logout
GET  /v1/auth/me
POST /v1/auth/heartbeat
POST /v1/auth/2fa/setup | /enable | /disable

GET    /v1/devices
DELETE /v1/devices/:id

GET/POST/PATCH /v1/workspaces[/:id]

GET/POST /v1/profiles
GET/PATCH/DELETE /v1/profiles/:id
POST/GET /v1/profiles/:id/archive      (signed PUT/GET URLs)
POST/GET /v1/profiles/:id/share[s]
DELETE /v1/profiles/:id/shares/:shareId
POST /v1/shares/accept

GET/POST/PATCH/DELETE /v1/folders
GET/POST/PATCH/DELETE /v1/tags
GET/POST/PATCH/DELETE /v1/proxies
GET/POST/PATCH/DELETE /v1/extensions
GET/POST/PATCH/DELETE /v1/tasks
GET/POST/PATCH/DELETE /v1/templates

GET  /v1/team/members
POST /v1/team/invite
POST /v1/team/accept
PATCH/DELETE /v1/team/members/:id

POST /v1/licenses/issue          (x-bot-secret)
GET  /v1/licenses/:id            (x-bot-secret)
POST /v1/licenses/:id/revoke     (x-bot-secret)

GET  /v1/payments
POST /v1/payments
POST /v1/payments/webhook        (x-webhook-secret)
POST /v1/bot/telegram/webhook

GET  /v1/audit-logs
```

## Telegram bot flow

1. Bot handles payment / pre-checkout query.
2. After payment, call `POST /v1/licenses/issue` with `x-bot-secret` (or send the Telegram `successful_payment` update to `/v1/bot/telegram/webhook`).
3. Bot sends the returned `IRIS-XXXX-XXXX-XXXX` key to the buyer.
4. Buyer enters it in IRIS → **License key**.
5. Same license on another machine is blocked while the first device is active (heartbeat every 25s); revoke in **Security → Device sessions**.

## Storage

Archive upload/download uses signed local URLs under `STORAGE_DIR` by default. To use Cloudflare R2 in production, replace the `/v1/storage/*` handlers with R2 presigned URLs (the API shape `{ uploadUrl, downloadUrl, method, headers }` stays the same).
