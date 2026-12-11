# IRIS Browser

<div align="center">

![IRIS Browser Logo](assets/branding/iris-logo-full.svg)

**An anti-detect browser for operators who need to work from anywhere, as anyone.**

[![Build Status](https://img.shields.io/badge/Build-passing-brightgreen)](https://github.com/kensdv/IRIS-Browser/actions)
[![License](https://img.shields.io/badge/License-ISC-blue.svg)](LICENSE)

</div>

---

## Table of Contents

- [Overview](#overview)
- [Features](#features)
- [Installation](#installation)
- [Quick Start](#quick-start)
- [Baby Steps Guide](#baby-steps-guide)
- [Architecture](#architecture)
- [Technology Stack](#technology-stack)
- [Usage](#usage)
- [Advanced Features](#advanced-features)
- [Remote Ingestion](#remote-ingestion)
- [Exporting Profiles](#exporting-profiles)
- [API & Automation](#api--automation)
- [Development](#development)
- [Contributing](#contributing)
- [License](#license)

---

## Overview

IRIS Browser is a privacy-focused desktop browser built on Electron that allows operators to:

- **Launch isolated browser sessions** with unique fingerprints
- **Spoof browser signals** (canvas, WebGL, audio, fonts, WebRTC)
- **Manage multiple profiles** with folders, tags, and search
- **Route through proxies** with health monitoring
- **Import remote environments** from clients via `.irisport` bundles
- **Export profiles** as portable `.iris` packages
- **Automate** via a local REST API

Designed for operators who need to maintain multiple digital identities across different geolocations and network conditions.

---

## Features

### Core Functionality

- **Profile Management**
  - Create unlimited browser profiles
  - Group profiles into folders
  - Tag profiles for organization
  - Search and filter profiles
  - Soft-delete (trash) with auto-purge
  - Bulk operations (move, tag, delete)

- **Fingerprint Engine**
  - 20+ configurable fingerprint presets
  - Custom manual fingerprint mode
  - Random fingerprint generation
  - Remote fingerprint reconstruction (from client machine)
  - Consistency validation engine with health scoring
  - Fingerprint verifier page to test signals

- **Proxy Management**
  - Add HTTP/SOCKS5 proxies
  - Import from URL or CSV
  - Bulk proxy checking (health, latency, IP type)
  - Assign proxies to profiles
  - Proxy credentials encrypted with Electron safeStorage

- **Cookie Management**
  - Import cookies from 5 formats (Netscape, EditThisCookie, Playwright, JSON, document.cookie)
  - Export cookies in multiple formats
  - Cookie storage in SQLite per profile
  - Cookies applied via CDP before first navigation

- **Egress Management**
  - Three egress modes: Proxy, VPN, Direct
  - GeoIP lookup and matching
  - Timezone/IP alignment validation
  - Pre-flight checks before browser launch
  - VPN session scheduler (multi-client guardrail)
  - Real-time egress monitoring (60-second polling)
  - Health score weighted by egress context

- **Remote Ingestion**
  - Import `.irisport` bundles from clients
  - Reconstruct fingerprints from client machine data
  - Apply cookies and localStorage
  - Egress data from client (country, city, IP type)
  - Optional passphrase encryption for bundles

- **Portable Bundles**
  - Export profiles as `.iris` ZIP packages
  - Include cookies, fingerprint, proxy credentials (optional encryption)
  - Import bundles to restore profiles
  - Share profiles between machines

- **Local Automation API**
  - REST API running on localhost
  - Create profiles, launch sessions, stop sessions
  - Query profile status and logs
  - Configurable port and auth token

- **Import from This Machine**
  - Discover all installed browsers (Chrome, Edge, Brave, Firefox, Vivaldi, Opera)
  - Enumerate all profiles within each browser
  - Import selected profiles as IRIS profiles
  - Read-only cookie extraction (no data modification)

---

## Installation

### Prerequisites

- **Windows 10/11** (x64)
- **Node.js** 18+ (for development)
- **Visual Studio Build Tools** (for `better-sqlite3` native module)

### Download Installer

Download the latest installer from the [Releases](https://github.com/kensdv/IRIS-Browser/releases) page:

```
IRIS Browser Setup 0.0.1.exe
```

Run the installer and follow the prompts.

### Development Setup

```bash
# Clone the repository
git clone https://github.com/kensdv/IRIS-Browser.git
cd IRIS-Browser

# Install dependencies
npm install

# Run in development mode
npm run dev

# Build for production
npm run build

# Create installer
npm run package
```

---

## Quick Start

### First Launch

1. **Create a Profile**
   - Click "New Profile" in the Profiles page
   - Choose a fingerprint preset (e.g., "Windows 11 + Chrome 131")
   - Name your profile
   - Optionally assign a folder and tags

2. **Assign a Proxy** (recommended)
   - Go to the Proxies page
   - Click "Add Proxy"
   - Enter proxy details (host, port, username, password)
   - Click "Check" to verify proxy health

3. **Launch the Session**
   - In Profiles, click the Play icon on your profile
   - Wait for the browser window to open
   - Your session is now isolated with the chosen fingerprint

### Using the Verifier

1. In your profile, click the "Verify" button
2. The verifier page opens in your session
3. Check the consistency report:
   - **Green** = signals are consistent
   - **Yellow** = warnings (may attract attention)
   - **Red** = errors (will attract detection)

---

## Baby Steps Guide

### Step 1: Create Your First Profile

```
1. Open IRIS Browser
2. Click "New Profile" button (Plus icon)
3. Name it "Work - US"
4. Select fingerprint preset: "Windows 11 + Chrome 131"
5. Click "Create"
```

**Result:** Your first profile appears in the list with status "stopped".

### Step 2: Add a Proxy

```
1. Click "Proxies" in the sidebar
2. Click "Add Proxy"
3. Enter:
   - Label: "US Residential - New York"
   - Type: HTTP
   - Host: your-proxy.com
   - Port: 8080
   - Username: your-user
   - Password: your-pass
4. Click "Check" to verify
5. Click "Add"
```

**Result:** Proxy appears in the list with a green/amber/red health badge.

### Step 3: Assign Proxy to Profile

```
1. Go back to Profiles
2. Click the Edit icon on your profile
3. In the "Proxy" dropdown, select your proxy
4. Click "Save"
```

**Result:** Profile now shows "US Residential - New York" under Proxy column.

### Step 4: Launch Your Session

```
1. Click the Play icon on your profile
2. Wait 3-5 seconds
3. A Chromium window opens
4. Check the session drawer to see instance status
```

**Result:** You're now browsing with the fingerprint and proxy you configured.

### Step 5: Verify Your Fingerprint

```
1. In the session drawer, click "Verify"
2. Wait for the verification page to load
3. Check the report:
   - UA vs Platform: should match
   - Vendor: Chrome = Google Inc.
   - Screen dimensions: should be plausible
   - Hardware: should be within typical ranges
```

**Result:** You see which signals are consistent and which need adjustment.

---

## Architecture

```
IRIS Browser
├── Main Process (Node.js)
│   ├── Browser Launcher (spawns Chromium)
│   ├── Process Manager (manages instances)
│   ├── IPC Handlers (bridges to renderer)
│   ├── SQLite Database (profiles, cookies, folders, tags, logs)
│   ├── Fingerprint Engine (generation, validation, verification)
│   ├── Proxy Service (health checking, import)
│   ├── Cookie Parser (import/export)
│   ├── Bundle Service (.iris export/import)
│   ├── Irisport Service (.irisport import, egress matching)
│   ├── Egress Service (geo lookup, pre-flight checks)
│   ├── Health Score Service (weighted scoring)
│   ├── Discovery Service (local browser detection)
│   └── API Server (local REST API)
├── Renderer Process (React + Vite)
│   ├── UI Components (Tailwind CSS + Lucide icons)
│   ├── Pages (Profiles, Fingerprint, Proxies, Cookies, Settings)
│   └── State Management (Zustand)
└── Preload Script
    └── Secure IPC bridge (typed API contract)
```

### Key Principles

- **Strict Architecture**: Main ↔ Preload ↔ Renderer all have clear contracts
- **Typed IPC**: All IPC channels are typed in `src/shared/ipc.ts`
- **No Native Modals**: All modals are React components
- **SQLite for Data**: Better performance and transactions than file-based storage
- **CDP for Injection**: Fingerprint signals injected via Chrome DevTools Protocol
- **Security**: Cookies encrypted at rest with Electron safeStorage

---

## Technology Stack

### Desktop Framework
- **Electron** 45.7.0 - Desktop app framework
- **Node.js** - Backend runtime
- **Chromium** - Embedded browser engine

### Frontend
- **React** 19.3.1 - UI framework
- **Vite** 8.4.2 - Build tool and dev server
- **TypeScript** 6.0.3 - Type safety
- **Tailwind CSS** 4.3.5 - Utility-first CSS
- **Lucide React** - Icon library
- **Zustand** - State management

### Backend
- **better-sqlite3** 13.2.0 - SQLite database with native bindings
- **chrome-remote-interface** 0.34.0 - CDP client for browser automation
- **node-fetch** 2.7.0 - HTTP client
- **https-proxy-agent** 7.0.5 - Proxy support for fetch
- **adm-zip** 0.5.16 - ZIP creation/extraction
- **crypto** - Node.js crypto module (AES-256-GCM)

### Testing
- **Vitest** 2.1.8 - Unit test runner
- **@vitest/coverage-v8** - Code coverage
- **Playwright** 1.49.1 - E2E testing

### Build Tools
- **electron-builder** 26.18.0 - Installer creation
- **TypeScript Compiler** - Main/preload builds
- **ESLint** 10.16.0 - Linting
- **Prettier** 3.10.2 - Code formatting

---

## Usage

### Profile Management

#### Creating a Profile

1. Navigate to the Profiles page
2. Click "New Profile"
3. Fill in:
   - **Name**: Profile identifier
   - **Note**: Optional description
   - **Folder**: Group organization
   - **Tags**: Quick filtering
   - **Fingerprint Mode**:
     - `preset`: Use a pre-configured fingerprint
     - `random`: Generate random values
     - `manual`: Specify exact values
     - `remote`: Reconstruct from client data
   - **Fingerprint Preset**: Select from 20+ options
   - **Start URL**: Optional URL to open on launch
4. Click "Create"

#### Editing a Profile

Click the Edit icon on a profile to modify:
- Name, note, folder, tags
- Fingerprint mode and preset
- Start URL
- Proxy assignment

#### Deleting Profiles

- Click the Trash icon to move to trash
- Trash is auto-purged after 30 days
- Click "Purge" to permanently delete

### Fingerprint Configuration

#### Preset Mode
Choose from predefined fingerprints for common setups:
- Windows 11 + Chrome 131
- macOS Sonoma + Safari
- Linux Ubuntu + Firefox
- And 17 more

#### Random Mode
Generate random plausible values for:
- User-Agent strings
- Platform
- Screen resolution
- Hardware concurrency
- Device memory
- WebGL vendor/renderer
- Font list

#### Manual Mode
Specify exact values for full control:
- User-Agent
- Platform
- Screen dimensions
- Hardware specs
- WebGL details
- Font set
- WebRTC mode

#### Remote Mode
Reconstruct fingerprint from `.irisport` bundle imported from a client machine:
- Uses client's browser data (UA, platform, screen, timezone, etc.)
- Operator's hardware does NOT leak into the fingerprint
- Incomplete fields fall back to OS/browser-consistent preset

### Proxy Management

#### Adding a Proxy

1. Go to Proxies page
2. Click "Add Proxy"
3. Enter proxy details:
   - **Label**: Friendly name
   - **Type**: HTTP or SOCKS5
   - **Host**: Proxy server address
   - **Port**: Proxy server port
   - **Username/Password**: Optional authentication
4. Click "Check" to verify health
5. Click "Add"

#### Importing Proxies

Click "Import" and provide:
- URL: `http://user:pass@host:port` format
- CSV: Upload a CSV file with proxy details

#### Checking Proxy Health

- Green: Proxy works, IP type as expected
- Amber: Commercial VPN range (may be flagged)
- Red: Datacenter IP (may be flagged)
- Grey: Offline or check failed

### Egress Configuration

#### Egress Modes

- **Proxy**: All traffic routes through assigned proxy
- **VPN**: Uses system VPN; OS egress must match expected geography
- **Direct**: Uses your real IP connection (amber badge)

#### Expected Geography

For Proxy and VPN modes, set expected geography:
- Country (e.g., US, GB, AE)
- Region (e.g., California, London, Dubai)
- City (e.g., San Francisco, London, Dubai)
- Timezone (e.g., America/Los_Angeles, Europe/London, Asia/Dubai)

#### Pre-flight Check

Before each launch, IRIS checks:
- Actual egress vs expected geography
- Timezone alignment
- IP type warnings (datacenter, VPN)
- Blocks launch if mismatch with corrective action message

---

## Advanced Features

### Fingerprint Consistency Engine

The consistency engine validates that your fingerprint signals are internally consistent:

- **UA vs Platform**: Mac UA should not report Win32 platform
- **Vendor**: Chrome requires "Google Inc." vendor
- **Screen Dimensions**: AvailHeight cannot exceed Height
- **Hardware**: CPU cores and RAM should be within plausible ranges
- **WebGL**: GPU vendor should match platform
- **Fonts**: Platform-specific fonts should match OS
- **Pixel Ratio**: 2x on macOS, 1x on Windows (typical)
- **Locale vs Language**: Locale should be in languages list

### Health Score

The health score (0-100) evaluates your profile's stealth:

- **IP Stability** (25 pts): Residential IP = full, VPN = partial, datacenter = 0
- **Timezone/IP Alignment** (25 pts): Timezone matches IP geography
- **Fingerprint Completeness** (20 pts): All required fields present
- **Cookie Freshness** (15 pts): Recent cookies
- **WebRTC Leak Status** (15 pts): No local IP leaks

Score includes egress context: "Score 82 - PROXY mode, Dubai residential IP, aligned"

### VPN Session Scheduler

When running VPN-mode profiles, IRIS:
- Polls OS egress every 60 seconds
- Shows which profiles are launchable (geography matches current VPN)
- Grey out profiles requiring different VPN location
- Shows red banner if VPN exit changes while session running
- Does not auto-kill sessions (operator decides)

### Automation API

IRIS exposes a local REST API for automation:

#### Enable API

1. Go to Settings → API
2. Click "Enable Local API"
3. Note the generated auth token
4. Default port: 3717

#### API Endpoints

```bash
# Get token
GET http://localhost:3717/api/token
Authorization: <your-token>

# Get all profiles
GET http://localhost:3717/api/profiles
Authorization: <your-token>

# Create profile
POST http://localhost:3717/api/profiles
Authorization: <your-token>
Content-Type: application/json
{
  "name": "My Profile",
  "fingerprint_mode": "preset",
  "fingerprint_preset_id": "windows-11-chrome-131"
}

# Launch profile
POST http://localhost:3717/api/profiles/:id/launch
Authorization: <your-token>

# Stop profile
POST http://localhost:3717/api/profiles/:id/stop
Authorization: <your-token>

# Get profile status
GET http://localhost:3717/api/profiles/:id
Authorization: <your-token>
```

---

## Remote Ingestion

### About .irisport Bundles

`.irisport` is a ZIP bundle format for transferring browser sessions from a client's machine to an operator.

### Importing a Bundle

1. Click "Import Remote" (Globe icon) in Profiles toolbar
2. Select the `.irisport` file
3. If encrypted, enter the passphrase
4. Review the import screen:
   - Source browser, OS, profile name
   - Cookie count, localStorage origins
   - Fingerprint completeness score
   - Client egress data (city, country, IP type)
   - Proxy hint (if present)
5. Choose egress mode:
   - **Use a proxy**: Pre-fill proxy search with client's geography
   - **Use my VPN**: Show expected geography requirement
   - **Use my direct connection**: Warning about real IP exposure
6. Click "Create Profile"

### Bundle Contents

```
.irisport
├── manifest.json         - Metadata (format version, source, timestamps)
├── cookies.json          - Encrypted cookies (AES-256-GCM)
├── localstorage.json     - Key-value localStorage data
├── fingerprint.json      - Fingerprint seed from client machine
├── egress.json           - Client's egress data (city, IP, type)
├── meta.json             - SHA-256 checksums
└── README.txt            - Instructions for the client
```

### Security

- Bundles can be encrypted with a passphrase
- Encryption uses AES-256-GCM
- Keys derived from passphrase via SHA-256
- Client's encryption key is read via OS (Keychain/DPAPI/libsecret)
- Master keys never persisted, only cached in memory during extraction

---

## Exporting Profiles

### Export as .iris Bundle

1. In Profiles, click the Download icon on a profile
2. Configure export options:
   - Include cookies
   - Include proxy credentials (encrypted)
   - Passphrase (optional)
3. Click "Export"
4. Save the `.iris` file

### Bundle Contents

```
.iris
├── manifest.json         - Profile metadata
├── cookies.json          - Profile cookies
├── fingerprint.json      - Fingerprint data
├── fingerprint_seed.json - Seed for reproducible fingerprints
├── localstorage.json     - localStorage data
├── proxy.json            - Proxy credentials (encrypted if enabled)
└── meta.json             - Checksums
```

### Sharing Profiles

Exported `.iris` bundles can be:
- Imported into other IRIS Browser installations
- Stored as backups
- Shared with team members (with caution - contains login sessions)

---

## Import from This Machine

### Discovery Dashboard

IRIS can discover and import profiles from browsers installed on your machine:

1. Click "Import from This Machine" (Monitor icon) in Profiles toolbar
2. IRIS scans for:
   - Windows: Chrome, Edge, Brave, Vivaldi, Opera, Firefox
   - macOS: Google Chrome, Microsoft Edge, Brave, Vivaldi, Opera, Firefox
   - Linux: Chrome, Chromium, Edge, Brave, Vivaldi, Opera, Firefox
3. Shows a table of all discovered profiles with:
   - Browser name
   - Profile display name
   - Cookie count
   - Estimated logged-in sites
   - Last modified time
   - Status (Ready / Locked)
4. Select profiles to import
5. Click "Import Selected"

### Lock Handling

- **Chromium**: Can import while browser is running (WAL-safe copy)
- **Firefox**: Must close Firefox to import (exclusive lock)
- Read-only access: Source browser files are never modified

### Encryption Keychain

- First scan shows a prompt: "IRIS needs to read your browser's cookie encryption key"
- macOS: Keychain approval dialog
- Windows: DPAPI (silent)
- Linux: libsecret prompt
- If denied: profiles import without cookies (metadata only)

---

## Development

### Project Structure

```
IRIS-Browser/
├── assets/               # Branding, icons, static files
├── build/                 # Build scripts
├── dist/                  # Compiled output
├── release/               # Installer output
├── src/
│   ├── main/              # Electron main process
│   │   ├── api/         # REST API server
│   │   ├── browser/     # Browser launcher, process manager
│   │   ├── cookies/     # Cookie parser, import/export
│   │   ├── db/          # SQLite migrations, repositories
│   │   ├── discovery/   # Local browser discovery
│   │   ├── egress/      # Egress service, geo lookup
│   │   ├── fingerprint/ # Fingerprint engine
│   │   ├── health/      # Health score service
│   │   ├── irisport/    # .irisport import service
│   │   ├── proxy/       # Proxy service
│   │   └── ipc-handlers.ts
│   ├── preload/          # Preload script (IPC bridge)
│   ├── renderer/         # React UI
│   │   ├── components/   # Reusable UI components
│   │   ├── pages/        # Main pages
│   │   └── styles/        # Theme and design system
│   └── shared/           # Shared types and IPC contracts
├── tests/                 # Test files
│   ├── e2e/             # Playwright E2E tests
│   ├── fixtures/         # Test fixtures
│   ├── slow/             # Slow tests (@slow tag)
│   └── unit/             # Unit tests
├── scripts/               # Utility scripts
└── package.json
```

### Running in Development

```bash
# Install dependencies
npm install

# Start development server
npm run dev

# This launches:
# - Vite dev server for React
# - TypeScript watcher for main/preload
# - Electron app with hot reload
```

### Building

```bash
# Build for production
npm run build

# Create installer
npm run package
```

### Testing

```bash
# Run unit tests
npm test

# Run tests with coverage
npm run test:coverage

# Run slow tests (browser launch)
npm run test:slow

# Run E2E tests
npm run test:e2e

# Run local validation
npm run validate:local
```

### Adding New IPC Channels

1. Add to `src/shared/ipc.ts`:
   ```typescript
   export interface YourFeatureIPC {
     doSomething: (arg: string) => Promise<Result>;
   }
   ```

2. Add to `IpcApi` interface

3. Add handler in `src/main/ipc-handlers.ts`:
   ```typescript
   ipcMain.handle("yourFeature:doSomething", async (_, arg) => {
     return yourService.doSomething(arg);
   });
   ```

4. Add to preload in `src/preload/index.ts`:
   ```typescript
   yourFeature: {
     doSomething: (arg) => ipcRenderer.invoke("yourFeature:doSomething", arg)
   }
   ```

5. Use in renderer:
   ```typescript
   const result = await window.iris.yourFeature.doSomething("test");
   ```

---

## Contributing

Contributions are welcome! Areas needing work:

- [ ] Cookie decryption (DPAPI/Keychain/libsecret)
- [ ] Full fingerprint extraction from local browsers
- [ ] macOS and Linux builds
- [ ] Real-time WebRTC proxy routing
- [ ] Additional fingerprint presets
- [ ] More locale/language presets
- [ ] E2E test coverage
- [ ] Documentation improvements

### Development Workflow

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Run tests: `npm test`
5. Build successfully: `npm run build`
6. Commit with conventional commits
7. Push and create a pull request

---

## License

ISC

---

## Credits

Built with:
- Electron
- React
- Vite
- Tailwind CSS
- Lucide Icons
- better-sqlite3
- chrome-remote-interface

---

## Contact

For issues, questions, or support, please open an issue on GitHub.
