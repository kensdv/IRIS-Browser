# IRIS Cloud Backend — Architecture & Data Model

## Recommendation

**Start with MongoDB Atlas (M0 free → M2/M5 paid) because the desktop app already has MongoDB auth/license integration.**
Use it for accounts, licenses, sessions, devices, teams, permissions, payments and profile metadata.

For a more rigid relational core (invoices, teams, audit/reporting), **PostgreSQL (Neon or Supabase)** is the better long-term fit.
Either is cost-efficient if large blobs (cookies, wallet vaults, harvest zips) live in object storage, not the database.

### Suggested production stack

| Layer | Choice | Why |
|---|---|---|
| API | Node.js + TypeScript + Fastify | Same language/types as Electron app, fast, low memory |
| Validation | Zod | Shared request schemas |
| Database | MongoDB Atlas M0/M2 (or Neon Postgres) | Free/cheap start, managed backups |
| Object storage | Cloudflare R2 (10 GB free) or Backblaze B2 | Cookies, wallet vaults, profile archives |
| Cache/locks | Upstash Redis free tier | Rate limits, single-instance license locks, heartbeat |
| Bot | Telegram Bot API webhook | License issuance after payment |
| Payments | Telegram Stars / Stripe / crypto provider | Webhook → license creation |
| Hosting | Fly.io / Railway / Hetzner VPS | Low-cost always-on API |
| Auth | License key + JWT access (15 min) + rotating refresh token | Revocable sessions, device tracking |
| 2FA | TOTP (RFC 6238) | Google Authenticator/Authy/1Password |
| Encryption | TLS + AES-256-GCM for sensitive fields | License keys, proxy passwords, vault metadata |

## Cost comparison (approx.)

| Option | Free | Paid entry | Notes |
|---|---|---|---|
| MongoDB Atlas M0/M2 | 512 MB shared | ~$9–$25/mo | Fastest path; already integrated |
| Neon Postgres | 0.5 GB | ~$19/mo | Branching, strong SQL integrity |
| Supabase | 500 MB DB + 1 GB storage | ~$25/mo | Postgres + auth + storage |
| Cloudflare R2 | 10 GB storage | $0.015/GB-mo | No egress fees; ideal for blobs |
| Upstash Redis | 500k commands/mo | usage-based | Heartbeat/locks/rate limit |
| Hetzner VPS + Postgres | — | ~€5–€8/mo | Cheapest at scale, you manage backups |

**Practical budget:** Atlas M0 + R2 + Upstash free + Fly.io/Railway small instance = $0–$10/month until real traffic.
Store large per-profile archives in R2 and keep only metadata/pointers in the database.

## MongoDB collections

All documents include `createdAt`, `updatedAt`; sensitive fields are encrypted at rest.

### `users`
```json
{
  "_id": "ObjectId",
  "email": "buyer@example.com",
  "name": "Buyer Name",
  "workspaceId": "ObjectId",
  "role": "owner",
  "plan": "starter",
  "licenseKeyHash": "sha256",
  "passwordHash": "scrypt/argon2",
  "passwordSalt": "hex",
  "totpEnabled": false,
  "totpSecret": "encrypted",
  "status": "active",
  "lastLoginAt": 1760000000000
}
```
Indexes: unique `email`; unique sparse `licenseKeyHash`; `workspaceId`.

### `workspaces`
```json
{ "_id": "ObjectId", "name": "Romeo Studio", "ownerId": "ObjectId", "plan": "starter", "createdAt": 1760000000000 }
```

### `licenses`
```json
{
  "_id": "ObjectId",
  "keyHash": "sha256",
  "keyPrefix": "IRIS-5LGQ",
  "email": "buyer@example.com",
  "plan": "starter",
  "status": "active",
  "maxInstances": 1,
  "expiresAt": 1790000000000,
  "paymentId": "ObjectId",
  "issuedBy": "telegram-bot",
  "lastSeenAt": 1760000000000
}
```
Indexes: unique `keyHash`; `email`; `expiresAt`; partial TTL for revoked/expired if desired.

### `sessions` (device tracking + single-instance lock)
```json
{
  "_id": "ObjectId",
  "tokenHash": "sha256",
  "userId": "ObjectId",
  "licenseId": "ObjectId",
  "deviceId": "stable machine hash",
  "hostname": "DESKTOP-PC",
  "platform": "win32 x64",
  "appVersion": "0.1.27",
  "ip": "203.0.113.10",
  "location": "Lagos, NG",
  "createdAt": 1760000000000,
  "lastSeenAt": 1760000000000,
  "expiresAt": 1762592000000,
  "revokedAt": null
}
```
Indexes: unique `tokenHash`; `{ licenseId, deviceId, lastSeenAt }`; TTL on `expiresAt`.

### `devices`
One row per machine per user/license, with name, OS, firstSeen, lastSeen, trusted flag.

### `profiles`
Metadata only; heavy data lives in R2.
```json
{
  "_id": "ObjectId",
  "workspaceId": "ObjectId",
  "ownerId": "ObjectId",
  "name": "Facebook John",
  "folderId": "ObjectId",
  "tagIds": ["ObjectId"],
  "proxyId": "ObjectId",
  "fingerprintMode": "preset",
  "fingerprint": { },
  "startUrl": "https://facebook.com",
  "status": "active",
  "archiveKey": "workspaces/.../profiles/.../bundle.zip",
  "archiveSize": 12345678,
  "lastLaunchedAt": 1760000000000,
  "launchCount": 12,
  "createdAt": 1760000000000,
  "updatedAt": 1760000000000
}
```
Indexes: `{ workspaceId, updatedAt }`; `{ workspaceId, folderId }`; text index on `name`.

### `folders`, `tags`, `proxies`, `extensions`, `tasks`, `templates`
Workspace-scoped CRUD collections. `proxies` stores encrypted `password`; `extensions` stores metadata + R2 pointer; `tasks` has status + dueAt index.

### `profileShares`
```json
{
  "profileId": "ObjectId",
  "workspaceId": "ObjectId",
  "granteeEmail": "va@example.com",
  "granteeUserId": "ObjectId",
  "role": "full_access | edit | run",
  "permissions": { "run": true, "edit": false, "share": false, "delete": false },
  "tokenHash": "sha256",
  "expiresAt": null,
  "revokedAt": null,
  "createdAt": 1760000000000
}
```
Indexes: unique `tokenHash`; `{ profileId, granteeEmail }`.

### `teamMembers` / `invitations`
Invite by email with role, folderIds, permissions; accept via token; no passwords shared.

### `payments` / `subscriptions`
Payment provider id, amount, currency, status, licenseId, raw webhook payload; idempotency key unique.

### `auditLogs`
`workspaceId`, `userId`, `action`, `entity`, `entityId`, `ip`, `metadata`, `createdAt`. TTL optional (e.g. 180 days).

### `heartbeats` (optional)
Could be merged into `sessions.lastSeenAt`; use Redis key `license:{id}:active` with TTL 120s for fast single-instance checks.

## API surface (v1)

```
POST /v1/auth/signup
POST /v1/auth/license-login      { licenseKey, totpCode? }
POST /v1/auth/login              { email, password, totpCode? }
POST /v1/auth/refresh
POST /v1/auth/logout
GET  /v1/auth/me
POST /v1/auth/heartbeat          -> { valid, reason? }
POST /v1/auth/2fa/setup
POST /v1/auth/2fa/enable
POST /v1/auth/2fa/disable

GET    /v1/devices
DELETE /v1/devices/:id

GET    /v1/workspaces
POST   /v1/workspaces
GET    /v1/profiles              ?folder=&tag=&q=
POST   /v1/profiles
GET    /v1/profiles/:id
PATCH  /v1/profiles/:id
DELETE /v1/profiles/:id
POST   /v1/profiles/:id/archive  -> presigned R2 upload URL
GET    /v1/profiles/:id/archive  -> presigned download URL
POST   /v1/profiles/:id/share
DELETE /v1/profiles/:id/share/:shareId

GET/POST/PATCH/DELETE /v1/proxies
GET/POST/PATCH/DELETE /v1/folders
GET/POST/PATCH/DELETE /v1/tags
GET/POST/PATCH/DELETE /v1/tasks
GET  /v1/team/members
POST /v1/team/invite
POST /v1/team/accept

POST /v1/bot/telegram/webhook    -> issues license after payment
POST /v1/payments/webhook        -> records payment + license
```

## License issuance flow (Telegram bot)

1. User pays in Telegram bot; bot receives payment confirmation.
2. Bot calls backend `POST /v1/licenses/issue` with `paymentId`, `telegramId`, `email?`, `plan`.
3. Backend generates `IRIS-XXXX-XXXX-XXXX` (CSPRNG), stores **hash + prefix**, returns full key **once** to bot.
4. Bot sends the key to the user.
5. User enters key in IRIS → backend validates hash, checks status/expiry, enforces one active session, returns JWT + refresh token.

## Rigidity & security rules

- Every query is scoped by `workspaceId` (multi-tenant isolation).
- License key and refresh token stored as SHA-256 hashes; plaintext shown once.
- Rate-limit login/heartbeat/license attempts per IP + license prefix.
- Device session lock: atomic check + insert (Mongo transaction or Redis `SET NX` with TTL).
- Validate all payloads with Zod; reject unknown fields.
- Webhooks verified by signature; idempotency keys prevent double-issued licenses.
- Daily automated backups; point-in-time recovery on paid Atlas/Neon plans.
- Object storage keys never public; use short-lived presigned URLs.
- All timestamps UTC milliseconds; indexes on workspace/foreign keys and sort fields.
