# IRIS Local HTTP API

IRIS exposes a local JSON API for automation clients. The server binds to
`127.0.0.1` only.

- Default base URL: `http://127.0.0.1:50325/api/v1`
- The port can be changed in Settings (`apiPort`).
- The API is enabled by default. It can be disabled in Settings (`apiEnabled`).

## Authentication

Every request except CORS preflight (`OPTIONS`) must send a Bearer token:

```http
Authorization: Bearer <token>
```

The primary token is the value returned by `settingsRepository.getOrCreateApiToken`
and is shown in the app's API settings. Tokens created in the `api_tokens` table
are also accepted.

Missing or invalid tokens return `401`:

```json
{ "error": "Unauthorized" }
```

## Conventions

- Request and response bodies are JSON unless an export format is requested.
- Field names use `snake_case`, matching the database DTOs.
- Errors return a JSON object with an `error` string:
  - `400` invalid input / invalid JSON
  - `401` missing or invalid token
  - `404` resource not found
  - `409` conflict (for example, profile already running or protected from API deletion)
  - `413` request body larger than 5 MB
  - `429` rate limit exceeded
  - `500` unexpected server error
- Rate limit: **120 requests per minute per token**. When exceeded, the response is
  `429` and includes a `Retry-After` header.
- CORS preflight is supported for local automation clients. The server answers
  `OPTIONS` with `204` and allows `Authorization` and `Content-Type` headers.

## Endpoint overview

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/status` | Server status, counts, API version, uptime, running instances |
| `GET` | `/health` | Lightweight health check |
| `GET` | `/profiles` | List profiles. Filters: `search`, `folder_id`, `tag_id`, `archived`, `limit`, `offset`, `sort`, `order` |
| `POST` | `/profiles` | Create a profile. Accepts all `CreateProfile` fields plus `tags` |
| `GET` | `/profiles/:id` | Get one profile with tags and current instance |
| `PATCH` | `/profiles/:id` | Update a profile (also accepts `tags` to replace tags) |
| `DELETE` | `/profiles/:id` | Soft delete. Use `?permanent=true` to purge |
| `POST` | `/profiles/:id/start` | Launch a profile |
| `POST` | `/profiles/:id/stop` | Stop a profile |
| `GET` | `/profiles/:id/ws` | Get the CDP WebSocket endpoint for a running profile |
| `POST` | `/profiles/:id/clone` | Clone a profile. Body: `{ "count": 1 }` |
| `POST` | `/profiles/batch` | Batch `start`, `stop`, `delete`, `tag`, or `folder` |
| `POST` | `/profiles/one-time` | Create, launch, and auto-delete an ephemeral profile |
| `GET` | `/profiles/:id/cookies` | List cookies |
| `PUT` | `/profiles/:id/cookies` | Replace or import a cookie array |
| `GET` | `/profiles/:id/cookies/export?format=json\|netscape` | Export cookies |
| `GET` | `/folders` | List folders |
| `POST` | `/folders` | Create a folder |
| `PATCH` | `/folders/:id` | Update a folder |
| `DELETE` | `/folders/:id` | Delete a folder (profiles are moved to root) |
| `GET` | `/tags` | List tags |
| `POST` | `/tags` | Create a tag |
| `PATCH` | `/tags/:id` | Update a tag |
| `DELETE` | `/tags/:id` | Delete a tag |
| `GET` | `/proxies` | List proxies |
| `POST` | `/proxies` | Create a proxy |
| `PATCH` | `/proxies/:id` | Update a proxy |
| `DELETE` | `/proxies/:id` | Delete a proxy |
| `POST` | `/proxies/:id/check` | Check a proxy and update its status |
| `GET` | `/templates` | List templates |
| `POST` | `/templates` | Create a template |
| `PATCH` | `/templates/:id` | Update a template |
| `DELETE` | `/templates/:id` | Delete a template |
| `POST` | `/templates/:id/activate` | Make a template the active template |
| `GET` | `/tasks` | List tasks. Optional filter: `profile_id` |
| `POST` | `/tasks` | Create a task |
| `PATCH` | `/tasks/:id` | Update a task |
| `DELETE` | `/tasks/:id` | Delete a task |
| `POST` | `/tasks/:id/resolve` | Resolve a task |
| `GET` | `/extensions` | List extensions |
| `POST` | `/extensions` | Create an extension |
| `DELETE` | `/extensions/:id` | Delete an extension |

## Profiles

### List profiles

```http
GET /api/v1/profiles?search=shop&folder_id=<folder-id>&tag_id=<tag-id>&archived=false&limit=50&offset=0&sort=name&order=asc
Authorization: Bearer <token>
```

`archived` accepts `true`, `false`, or `all`. The default is `false`.
`folder_id=null` (or `none` / `root`) filters profiles without a folder.
`sort` accepts `name`, `created`, `last_launched`, or `status`; `order` accepts
`asc` or `desc`. You may also use `sort=-created` or `sort=name:asc`.

The response keeps the original `profiles` array and adds pagination metadata:

```json
{
  "profiles": [
    {
      "id": "…",
      "name": "Shop A",
      "note": null,
      "status": "active",
      "folder_id": null,
      "start_url": "https://example.com",
      "proxy_id": null,
      "fingerprint_mode": "random",
      "last_launched_at": 1760000000000,
      "running": false,
      "cdpPort": null
    }
  ],
  "total": 1,
  "limit": 50,
  "offset": 0
}
```

### Create a profile

Accepts every `CreateProfile` field, including `icon`, `note`, `folder_id`,
`proxy_id`, `start_urls_json`, `storage_json`, and a `tags` array of tag ids.
JSON-valued fields may be sent as strings or as objects/arrays.

```bash
curl -X POST http://127.0.0.1:50325/api/v1/profiles \
  -H "Authorization: Bearer $IRIS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Shop A",
    "note": "US storefront",
    "folder_id": null,
    "proxy_id": "proxy-id",
    "fingerprint_mode": "random",
    "start_url": "https://example.com",
    "start_urls_json": ["https://example.com"],
    "tags": ["tag-id"]
  }'
```

`201 Created`:

```json
{
  "profile": { "id": "…", "name": "Shop A", "status": "active" },
  "tags": [{ "id": "tag-id", "name": "shopping", "color": "#6366f1" }]
}
```

### Get / update / delete a profile

```http
GET /api/v1/profiles/<profile-id>
PATCH /api/v1/profiles/<profile-id>
DELETE /api/v1/profiles/<profile-id>
DELETE /api/v1/profiles/<profile-id>?permanent=true
```

`GET` returns `{ "profile": {...}, "tags": [...], "instance": {...} | null }`.

`PATCH` accepts any `UpdateProfile` field and `tags` (the tags array replaces the
profile's current tags).

`DELETE` performs a soft delete by default. With `?permanent=true` the profile is
purged from the database. If the profile has `protect_api_delete = 1`, deletion
returns `409`:

```json
{ "error": "Profile is protected from API deletion" }
```

### Start / stop a profile

```bash
curl -X POST http://127.0.0.1:50325/api/v1/profiles/<profile-id>/start \
  -H "Authorization: Bearer $IRIS_TOKEN"
```

`200 OK`:

```json
{
  "profileId": "…",
  "pid": 12345,
  "port": 9222,
  "wsEndpoint": "ws://127.0.0.1:9222",
  "status": "starting",
  "startedAt": 1760000000000
}
```

If the profile is already running, the response is `409` and includes the current
`port`, `pid`, and `wsEndpoint`.

```bash
curl -X POST http://127.0.0.1:50325/api/v1/profiles/<profile-id>/stop \
  -H "Authorization: Bearer $IRIS_TOKEN"
```

```json
{
  "success": true,
  "stopped": true,
  "profileId": "…",
  "pid": 12345,
  "port": 9222,
  "wsEndpoint": "ws://127.0.0.1:9222"
}
```

### Clone

```http
POST /api/v1/profiles/<profile-id>/clone
Content-Type: application/json

{ "count": 3 }
```

Returns `201` with `{ "profiles": [...], "count": 3 }`.

### Batch operations

```http
POST /api/v1/profiles/batch
Content-Type: application/json

{
  "ids": ["profile-1", "profile-2"],
  "action": "start",
  "payload": {}
}
```

Supported actions and payloads:

| Action | Payload |
| --- | --- |
| `start` | none |
| `stop` | none |
| `delete` | `{ "permanent": true }` optional |
| `tag` | `{ "tag_id": "…" }` or `{ "tag_ids": ["…"] }`, optional `{ "remove": true }` |
| `folder` | `{ "folder_id": "…" }` or `{ "folder_id": null }` for root |

The response reports each id independently:

```json
{
  "success": true,
  "results": [
    { "id": "profile-1", "success": true },
    { "id": "profile-2", "success": false, "error": "Profile already running" }
  ]
}
```

### One-time profiles

Creates a profile, launches it, and marks it ephemeral. **One-time profiles are
automatically deleted when their browser process stops** (including crashes).
There is no separate cleanup call.

```bash
curl -X POST http://127.0.0.1:50325/api/v1/profiles/one-time \
  -H "Authorization: Bearer $IRIS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "fingerprint_mode": "random",
    "proxy_id": null,
    "start_url": "https://example.com"
  }'
```

`201 Created`:

```json
{
  "profile": { "id": "…", "name": "One-time 2026-01-01T00:00:00.000Z" },
  "instance": {
    "profileId": "…",
    "pid": 12345,
    "port": 9222,
    "wsEndpoint": "ws://127.0.0.1:9222",
    "status": "starting",
    "startedAt": 1760000000000
  },
  "ephemeral": true
}
```

`fingerprint_mode` may be `preset`, `random` (default), or `manual`. Preset mode
requires `fingerprint_preset_id`; manual mode requires `fingerprint_json`.

## Cookies

### List cookies

```http
GET /api/v1/profiles/<profile-id>/cookies
```

```json
{
  "cookies": [
    {
      "id": "…",
      "profile_id": "…",
      "domain": ".example.com",
      "name": "session",
      "value": "abc",
      "path": "/",
      "expires": 1760000000000,
      "http_only": 1,
      "secure": 1,
      "same_site": "lax"
    }
  ]
}
```

### Replace / import cookies

```http
PUT /api/v1/profiles/<profile-id>/cookies
Content-Type: application/json

{
  "cookies": [
    {
      "domain": ".example.com",
      "name": "session",
      "value": "abc",
      "path": "/",
      "expires": 1760000000000,
      "httpOnly": true,
      "secure": true,
      "sameSite": "lax"
    }
  ]
}
```

The body may also be a bare cookie array. By default the existing cookie jar is
replaced. Use `?replace=false` (or `"replace": false`) to import without
clearing. Optional `?policy=skip|overwrite|keep_both` controls conflicts; the
default is `overwrite`.

Cookie fields accept both camelCase (`httpOnly`, `sameSite`) and snake_case
(`http_only`, `same_site`). `sameSite` accepts `strict`, `lax`, `none`, or
`no_restriction`.

Response:

```json
{
  "success": true,
  "replace": true,
  "result": { "added": 1, "skipped": 0, "updated": 0, "failed": 0 },
  "cookies": [{ "…": "…" }]
}
```

### Export cookies

```http
GET /api/v1/profiles/<profile-id>/cookies/export?format=json
GET /api/v1/profiles/<profile-id>/cookies/export?format=netscape
```

`format=json` returns the cookie array as JSON. `format=netscape` returns a
Netscape `cookies.txt` document (`text/plain`). Both downloads include a
`Content-Disposition` filename.

## Folders, tags, proxies, templates, tasks, extensions

All collection endpoints return an object keyed by the resource name:

```json
{ "folders": [] }
{ "tags": [] }
{ "proxies": [] }
{ "templates": [] }
{ "tasks": [] }
{ "extensions": [] }
```

Create endpoints return `201` with `{ "<resource>": {...} }`. Update endpoints
return `200` with the updated resource. Delete endpoints return
`{ "success": true }`.

### Proxies

Create requires `label`, `type` (`http`, `https`, `socks4`, `socks5`, or `ssh`),
`host`, and `port`. Optional fields include credentials and the Octo-parity
geo/network metadata.

```http
POST /api/v1/proxies/<proxy-id>/check
```

Returns `{ "result": { "proxyId": "…", "success": true, ... } }` and updates the
proxy's `last_status`.

### Templates

```http
POST /api/v1/templates/<template-id>/activate
```

Makes the template active and deactivates any previously active template.

### Tasks

Create requires `profile_id`, `name`, and `due_at` (Unix milliseconds or an ISO
date string).

```http
POST /api/v1/tasks/<task-id>/resolve
```

Marks the task `resolved` and sets `resolved_at`.

### Extensions

Create requires `name` and `source` (`webstore`, `file`, or `folder`).

## Wallet vault (`wallet_vault`)

Reads MetaMask and Phantom vaults directly from a profile's Chromium
`Local Extension Settings` LevelDB (works while the profile is stopped).

```http
GET /api/v1/wallet_vault?profileId=<profileId>
POST /api/v1/wallet_vault
Authorization: Bearer <token>
Content-Type: application/json

{ "profileId": "<profileId>", "extensionId": "nkbihfbeogaeaoehlefnkodbefgpgknn", "password": "..." }
```

- `extensionId` + `password` decrypts that vault and returns the plaintext / BIP-39 mnemonic.
- `extensionId` alone extracts the vault details.
- Omit `extensionId` with `"decrypt": true` (or a `wordlist`) to decrypt all wallet vaults for the profile.

The same operation is available from the app's **Wallet Hub** page and as a CLI:

```bash
npm run wallet_vault -- "<profile>/Local Extension Settings/<extension-id>" --password "..."
```

## Status and health

`GET /status` keeps the original fields and adds counts, API version, and uptime:

```json
{
  "status": "running",
  "version": "1.0.0",
  "apiVersion": "v1",
  "uptime": 123,
  "activeProfiles": 1,
  "counts": {
    "profiles": 12,
    "activeProfiles": 11,
    "archivedProfiles": 1,
    "folders": 3,
    "tags": 4,
    "proxies": 2,
    "templates": 1,
    "tasks": 5,
    "extensions": 2
  },
  "instances": [
    { "profileId": "…", "pid": 12345, "port": 9222, "status": "running" }
  ]
}
```

`GET /health` returns:

```json
{
  "status": "ok",
  "version": "1.0.0",
  "apiVersion": "v1",
  "uptime": 123,
  "timestamp": "2026-01-01T00:00:00.000Z"
}
```
