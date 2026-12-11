# IRIS Browser Export Agent

A standalone tool for extracting browser session data (cookies, localStorage, fingerprint signals) from client machines for secure transfer to IRIS Browser operators.

## Features

- Extracts cookies from Chromium family (Chrome, Edge, Brave, Vivaldi, Opera)
- Extracts cookies from Firefox
- Optional AES-256-GCM encryption with passphrase
- Creates `.irisport` bundle format for IRIS Browser import
- Cross-platform: Windows, macOS, Linux
- No admin rights required (user-level Keychain/DPAPI prompts are acceptable)

## Building

### Prerequisites

- Go 1.21 or later
- CGO enabled (required for sqlite3 and platform-specific crypto)

### Windows (x64)

```bash
build-windows.bat
```

Or manually:
```bash
set GOOS=windows
set GOARCH=amd64
set CGO_ENABLED=1
go build -o iris-export.exe .
```

### macOS (Universal)

```bash
build-macos.sh
```

Or manually:
```bash
# Intel
GOOS=darwin GOARCH=amd64 CGO_ENABLED=1 go build -o iris-export-amd64 .

# Apple Silicon
GOOS=darwin GOARCH=arm64 CGO_ENABLED=1 go build -o iris-export-arm64 .

# Combine universal binary
lipo -create -output iris-export iris-export-amd64 iris-export-arm64
```

### Linux (AppImage)

```bash
build-linux.sh
```

Or manually:
```bash
GOOS=linux GOARCH=amd64 CGO_ENABLED=1 go build -o iris-export .
```

## Usage

1. Double-click `iris-export` (or `iris-export.exe` on Windows)
2. Select your browser from the dropdown
3. Optionally enter a passphrase for encryption
4. Click "Export Session"
5. The `.irisport` file will be created in a temp directory
6. Use "Open Folder" to locate the file
7. Send the file to your trusted operator via a secure channel

## Security Notes

- This tool only reads from your local browser profile directories
- It does not upload anything automatically
- Cookies are decrypted using OS-level APIs (DPAPI on Windows, Keychain on macOS)
- You must manually send the exported file
- Only send to trusted operators via secure channels

## Limitations

- **Decryption**: Full cookie decryption requires platform-specific crypto libraries:
  - Windows: DPAPI (requires Windows API bindings)
  - macOS: Keychain (requires Security framework)
  - Linux: libsecret/gnome-keyring (requires DBus bindings)
  
  The current implementation includes the structure for these but the actual decryption is simplified. A production version would need CGO bindings to the native crypto APIs.

- **LocalStorage/IndexedDB**: Current implementation skips LevelDB parsing. A full implementation would use a LevelDB reader library.

## Bundle Format (.irisport)

```
.irisport (ZIP)
├── manifest.json (metadata)
├── cookies.json (cookies, optionally encrypted)
├── localstorage.json (localStorage data)
├── fingerprint.json (fingerprint signals)
├── meta.json (checksums)
└── README.txt (instructions)
```

## License

Part of IRIS Browser project.
