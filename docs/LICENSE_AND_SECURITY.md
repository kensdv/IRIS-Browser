# IRIS License, Telegram Bot & Security

## License format

IRIS licenses are delivered by the Telegram bot after payment:

```
IRIS-XXXX-XXXX-XXXX
```

Users sign in on the **License key** tab. The same license works on any IRIS installation (Windows/macOS/Linux), but **one active browser instance at a time**.

## MongoDB setup

Set the connection string before launching IRIS:

```powershell
$env:IRIS_MONGODB_URI = "mongodb+srv://user:pass@cluster.example.net/"
$env:IRIS_MONGODB_DB  = "iris_browser"   # optional, default: iris_browser
```

Or create `%APPDATA%\iris-browser\mongodb-uri.txt` containing the URI.

When MongoDB is not configured, IRIS uses an AES-256-GCM encrypted local store at `%APPDATA%\iris-browser\auth-store.enc` so login and licensing still work offline.

### Collections

`licenses`

```json
{
  "key": "IRIS-ABCD-EFGH-JKLM",
  "email": "buyer@example.com",
  "name": "Buyer Name",
  "plan": "starter",
  "status": "active",
  "maxInstances": 1,
  "expiresAt": 1790000000000,
  "createdAt": 1760000000000,
  "lastSeenAt": 1760000000000
}
```

`users`

```json
{
  "email": "buyer@example.com",
  "name": "Buyer Name",
  "workspace": "My workspace",
  "role": "owner",
  "plan": "starter",
  "licenseKey": "IRIS-ABCD-EFGH-JKLM",
  "passwordHash": "scrypt hash",
  "passwordSalt": "hex",
  "totpEnabled": false,
  "totpSecret": null,
  "createdAt": 1760000000000,
  "lastLoginAt": 1760000000000
}
```

`sessions`

```json
{
  "token": "random 64 hex",
  "userId": "ObjectId",
  "licenseKey": "IRIS-ABCD-EFGH-JKLM",
  "deviceId": "stable machine hash",
  "hostname": "DESKTOP-PC",
  "platform": "win32 x64 · 10.0.26300",
  "appVersion": "0.1.27",
  "createdAt": 1760000000000,
  "lastSeenAt": 1760000000000,
  "expiresAt": 1762592000000
}
```

The Telegram bot only needs to insert an active document into `licenses` (and optionally `users`); IRIS creates the user/session on first license login.

## Single-instance license lock

- On license login IRIS checks `sessions` for the same `licenseKey` with a different `deviceId` whose `lastSeenAt` is within 120 seconds.
- If `maxInstances` (default 1) is reached, login is rejected with the hostname of the active device.
- Each running app sends a heartbeat every 25 seconds. Revoking a device in **Security → Device sessions** removes its session and the other app is signed out on its next heartbeat.
- `maxInstances` can be increased in the license document if you ever sell multi-instance plans.

## Security features

- **Fingerprint protection**: coherent UA, navigator, screen, hardware, WebGL/canvas, fonts, timezone and locale per profile.
- **IP / DNS / WebRTC protection**: per-profile proxy relay, WebRTC leak guard, egress/geo matching.
- **Cache, session & history isolation**: unique Chromium data directory per profile, saved tabs and cache clearing.
- **Canvas 2D & WebGL protection**: deterministic noise seeds, vendor/renderer alignment.
- **Cookies & extensions**: per-profile cookie jars, extension assignments, wallet vault storage.
- **2FA (TOTP)**: enable in **Security → Two-factor authentication**; required for license and email logins.
- **Device session tracking**: list devices, current device badge, revoke/sign out remotely.
- **No-password sharing**: share profile links with roles (Full access / Can edit / Can run) without sharing passwords.
- **Permissions & team**: invite by email with folder and permission scopes in Team.
- **Encryption**: scrypt password hashing, AES-256-GCM local store; use TLS/at-rest encryption on MongoDB.
- **Chrome engine**: system/bundled Chromium with health check and automatic binary resolution.
