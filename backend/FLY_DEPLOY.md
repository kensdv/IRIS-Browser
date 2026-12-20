# Deploy IRIS Backend to Fly.io

Files already prepared: `backend/Dockerfile`, `backend/fly.toml`, `backend/package.json`, `backend/tsconfig.json`.

## 1. Install Fly CLI

```powershell
iwr https://fly.io/install.ps1 -useb | iex
fly version
```

Restart the terminal if `fly` is not found.

## 2. Log in / sign up

```powershell
fly auth signup
# or if you already have an account:
fly auth login
```

## 3. Pick a unique app name and region

Edit `backend/fly.toml`:
- change `app = "iris-api-kimspa"` to something unique, e.g. `iris-api-romeo`
- `primary_region`: `lhr` (London), `fra` (Frankfurt) or `iad` (US East)

Or let Fly generate it on launch.

## 4. Create the app (from the backend folder)

```powershell
cd "C:\Users\USER\Desktop\IRIS Broswer\backend"
fly launch --no-deploy
```

If asked to copy config, say **No** (use the existing `fly.toml`).

## 5. Create a 1 GB volume for archive uploads

```powershell
fly volumes create iris_data --region lhr --size 1
```

Use the same region as `primary_region` in `fly.toml`. If you later move storage to Cloudflare R2, you can remove the `[mounts]` block.

## 6. Set secrets

Read the Atlas URI from `backend/.env` and run:

```powershell
fly secrets set `
  MONGODB_URI="mongodb://kimberleehowell24_db_user:a3ckVKuNug07j0DM@ac-gbo2eeq-shard-00-00.i103eyl.mongodb.net:27017,ac-gbo2eeq-shard-00-01.i103eyl.mongodb.net:27017,ac-gbo2eeq-shard-00-02.i103eyl.mongodb.net:27017/iris_browser?ssl=true&replicaSet=atlas-7hplw9-shard-0&authSource=admin&retryWrites=true&w=majority" `
  MONGODB_DB="iris_browser" `
  IRIS_BACKEND_SECRET="<from backend/.env>" `
  IRIS_BOT_SECRET="<from backend/.env>" `
  PAYMENT_WEBHOOK_SECRET="<from backend/.env>" `
  IRIS_ENCRYPTION_KEY="<from backend/.env>" `
  PUBLIC_URL="https://<your-app>.fly.dev"
```

Optional Telegram secrets:

```powershell
fly secrets set TELEGRAM_BOT_TOKEN="123456:ABC..." TELEGRAM_WEBHOOK_SECRET="some-random-secret"
```

You can also pass everything in one line without PowerShell backticks.

## 7. Deploy

```powershell
fly deploy
```

Check logs:

```powershell
fly logs
```

## 8. Verify

```powershell
curl https://<your-app>.fly.dev/health
```

Expected:

```json
{ "ok": true, "service": "iris-backend", "store": "mongodb", "database": "iris_browser" }
```

## 9. Atlas network access

In MongoDB Atlas → **Network Access**, add Fly.io egress IPs or temporarily `0.0.0.0/0` so the API can reach Atlas. If it already works from your machine only, add `0.0.0.0/0` for Fly first, then tighten later.

## 10. Custom domain (optional)

In Cloudflare DNS add:

```
CNAME  api  <your-app>.fly.dev  (Proxied or DNS-only)
```

Then in Fly:

```powershell
fly certs add api.irisbrowser.vip
```

Update `PUBLIC_URL`:

```powershell
fly secrets set PUBLIC_URL="https://api.irisbrowser.vip"
fly deploy
```

## 11. Point IRIS desktop app to the API

Set on the client machine / build:

```powershell
$env:IRIS_BACKEND_URL = "https://<your-app>.fly.dev"
```

Restart IRIS. Signup, license login, devices, 2FA and profiles now use the Fly-hosted API + Atlas.

## 12. Telegram webhook

```powershell
curl "https://api.telegram.org/bot<TELEGRAM_BOT_TOKEN>/setWebhook?url=https://<your-app>.fly.dev/v1/bot/telegram/webhook&secret_token=<TELEGRAM_WEBHOOK_SECRET>"
```

## Cost / scaling notes

- `shared-cpu-1x` + 256 MB + 1 GB volume is roughly **$3–$5/month**.
- `auto_stop_machines = "off"` keeps heartbeat/webhooks responsive.
- Use `fly scale memory 512` if you see memory pressure.
- For zero-disk object storage, switch `/v1/storage/*` to Cloudflare R2 presigned URLs later.
- Useful commands: `fly status`, `fly logs`, `fly secrets list`, `fly ssh console`, `fly apps destroy <app>`.
