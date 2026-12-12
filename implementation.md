# IRIS Browser Installer Implementation Guide

## Overview

This guide documents the complete implementation of a professional Windows installer for IRIS Browser, styled to match the Octo Browser installer wizard with custom branding, multi-page flow, and polished UI.

## Target Installer Style

The installer follows a classic Windows wizard pattern with 5 pages:

1. **Welcome Page** - Branded introduction with company info
2. **License Agreement** - Optional (can be skipped for simplicity)
3. **Installation Folder** - Directory selection
4. **Ready to Install** - Summary before installation
5. **Installing** - Progress bar with status updates
6. **Installation Complete** - Finish with optional launch option

## Technologies Used

- **electron-builder** - Build framework
- **NSIS (Nullsoft Scriptable Install System)** - Windows installer generator
- **Modern UI (MUI2)** - NSIS UI library for wizard-style installers
- **Custom NSIS Script** - For branding and customization

## Implementation

### 1. Package.json Configuration

```json
{
  "build": {
    "appId": "com.iris.browser",
    "productName": "IRIS Browser",
    "directories": {
      "output": "release"
    },
    "files": [
      "dist/**/*",
      "assets/**/*"
    ],
    "win": {
      "target": "nsis"
    },
    "nsis": {
      "oneClick": false,
      "perMachine": true,
      "allowToChangeInstallationDirectory": true,
      "deleteAppDataOnUninstall": false,
      "installerIcon": "assets/branding/icons/icon-256x256.ico",
      "uninstallerIcon": "assets/branding/icons/icon-256x256.ico",
      "installerHeader": "assets/installer/installer-header.bmp",
      "installerSidebar": "assets/installer/installer-sidebar.bmp",
      "createDesktopShortcut": true,
      "createStartMenuShortcut": true,
      "shortcutName": "IRIS Browser"
    }
  }
}
```

**Key Settings:**
- `oneClick: false` - Enables multi-page wizard
- `allowToChangeInstallationDirectory: true` - Shows folder selection page
- `installerIcon` - Custom icon for installer executable
- `installerHeader` - Header image (recommended: 150x57 BMP)
- `installerSidebar` - Sidebar image (recommended: 164x314 BMP)

### 2. Custom NSIS Script

Create `build/installer.nsh` for additional customization:

```nsis
; Custom NSIS script for IRIS Browser installer
; This file is included by electron-builder

!define MUI_CUSTOMFUNCTION_ABORT onUserAbort
!define MUI_CUSTOMFUNCTION_UNABORT onUserAbort

; Custom branding
!define PRODUCT_NAME "IRIS Browser"
!define COMPANY_NAME "IRIS"
!define PRODUCT_VERSION "0.0.1"

; Welcome page customization
!define MUI_WELCOMEPAGE_TITLE "Welcome to the ${PRODUCT_NAME} Setup Wizard"
!define MUI_WELCOMEPAGE_TEXT "The Setup Wizard will install ${PRODUCT_NAME} on your computer.$\r$\n$\r$\nClick 'Next' to continue or 'Cancel' to exit the Setup Wizard."

; Directory page customization
!define MUI_DIRECTORYPAGE_TEXT_TOP "Select the folder where you want ${PRODUCT_NAME} to be installed."
!define MUI_DIRECTORYPAGE_TEXT_DESTINATION "Installation Folder"

; Finish page customization
!define MUI_FINISHPAGE_TITLE "Completing the ${PRODUCT_NAME} Setup Wizard"
!define MUI_FINISHPAGE_TEXT "${PRODUCT_NAME} has been installed on your computer.$\r$\n$\r$\nClick 'Finish' to close the Setup Wizard."
!define MUI_FINISHPAGE_RUN "$INSTDIR\IRIS Browser.exe"
!define MUI_FINISHPAGE_RUN_TEXT "Launch ${PRODUCT_NAME}"

; Abort function
Function onUserAbort
  MessageBox MB_YESNO "Are you sure you want to cancel the installation?" IDYES NoCancelAbort
  Abort
  NoCancelAbort:
FunctionEnd

Function un.onUserAbort
  MessageBox MB_YESNO "Are you sure you want to cancel the uninstallation?" IDYES NoCancelUninstall
  Abort
  NoCancelUninstall:
FunctionEnd
```

### 3. Branding Assets

Create the following assets in `assets/installer/`:

#### Header Image (`installer-header.bmp`)
- **Dimensions:** 150x57 pixels
- **Format:** 24-bit BMP
- **Content:** IRIS Browser logo on the right, gradient background
- **Colors:** Burgundy (#4A0E1A) to gold gradient

#### Sidebar Image (`installer-sidebar.bmp`)
- **Dimensions:** 164x314 pixels
- **Format:** 24-bit BMP
- **Content:** Full IRIS Browser logo vertically centered
- **Background:** Dark burgundy (#2A0A12)

#### Installer Icon (`icon-256x256.ico`)
- **Dimensions:** 256x256 pixels (required by electron-builder)
- **Format:** ICO with multiple sizes (16, 32, 48, 64, 128, 256)
- **Content:** IRIS Browser icon

### 4. Enhanced package.json with Custom Script

```json
{
  "build": {
    "appId": "com.iris.browser",
    "productName": "IRIS Browser",
    "directories": {
      "output": "release"
    },
    "files": [
      "dist/**/*",
      "assets/**/*"
    ],
    "win": {
      "target": [
        {
          "target": "nsis",
          "arch": ["x64"]
        }
      ]
    },
    "nsis": {
      "oneClick": false,
      "perMachine": true,
      "allowToChangeInstallationDirectory": true,
      "deleteAppDataOnUninstall": false,
      "installerIcon": "assets/branding/icons/icon-256x256.ico",
      "uninstallerIcon": "assets/branding/icons/icon-256x256.ico",
      "installerHeader": "assets/installer/installer-header.bmp",
      "installerSidebar": "assets/installer/installer-sidebar.bmp",
      "createDesktopShortcut": true,
      "createStartMenuShortcut": true,
      "shortcutName": "IRIS Browser",
      "include": "build/installer.nsh"
    }
  }
}
```

### 5. Build Command

```bash
npm run package
```

This will generate:
- `release/IRIS Browser Setup 0.0.1.exe` - The installer
- `release/win-unpacked/` - Unpacked application (for testing)

## Installer Flow

### Page 1: Welcome
- **Title:** "Welcome to the IRIS Browser Setup Wizard"
- **Text:** "The Setup Wizard will install IRIS Browser on your computer. Click 'Next' to continue or 'Cancel' to exit the Setup Wizard."
- **Sidebar:** IRIS logo
- **Buttons:** [Back (disabled)] [Next] [Cancel]

### Page 2: License (Optional)
- Can be added by setting `displayLicense: true` in nsis config
- Shows LICENSE.md content
- **Buttons:** [Back] [I Agree] [Cancel]

### Page 3: Installation Folder
- **Title:** "Select Installation Folder"
- **Text:** "This is the folder where IRIS Browser will be installed."
- **Default:** `C:\Program Files\IRIS Browser\`
- **Browse Button:** Opens folder selection dialog
- **Buttons:** [Back] [Next] [Cancel]

### Page 4: Ready to Install
- **Title:** "Ready to Install"
- **Text:** "The Setup Wizard is ready to begin the IRIS Browser installation. Click 'Install' to begin the installation. If you want to review or change any of your installation settings, click 'Back'. Click 'Cancel' to exit the wizard."
- **Summary:** Shows installation path
- **Buttons:** [Back] [Install] [Cancel]

### Page 5: Installing
- **Title:** "Installing IRIS Browser"
- **Progress Bar:** Visual progress indicator
- **Status Text:** "Extracting files...", "Creating shortcuts...", etc.
- **Buttons:** [Cancel] (allows abort during install)

### Page 6: Complete
- **Title:** "Completing the IRIS Browser Setup Wizard"
- **Text:** "IRIS Browser has been installed on your computer. Click 'Finish' to close the Setup Wizard."
- **Checkbox:** "Launch IRIS Browser" (checked by default)
- **Buttons:** [Back] [Finish]

## Advanced Customization

### Adding Pre-Install Checks

In `build/installer.nsh`:

```nsis
Function .onInit
  ; Check if already installed
  ReadRegStr $0 HKLM "Software\Microsoft\Windows\CurrentVersion\Uninstall\${PRODUCT_NAME}" "UninstallString"
  StrCmp $0 "" done

  MessageBox MB_YESNO "IRIS Browser is already installed. Do you want to uninstall the previous version?" IDYES doUninstall
  Abort

  doUninstall:
  ExecWait '$0 /S _?=$INSTDIR'
  done:
FunctionEnd
```

### Adding Post-Install Actions

```nsis
Section PostInstall
  ; Create data directory
  CreateDirectory "$APPDATA\IRIS Browser"

  ; Copy default configuration
  CopyFiles "$INSTDIR\config\default.json" "$APPDATA\IRIS Browser\config.json"

  ; Register file associations
  WriteRegStr HKCR ".iris" "" "IRIS.Browser.Profile"
  WriteRegStr HKCR "IRIS.Browser.Profile" "" "IRIS Browser Profile"
  WriteRegStr HKCR "IRIS.Browser.Profile\DefaultIcon" "" "$INSTDIR\IRIS Browser.exe,0"
  WriteRegStr HKCR "IRIS.Browser.Profile\shell\open\command" "" '"$INSTDIR\IRIS Browser.exe" "%1"'
SectionEnd
```

### Custom Progress Page

```nsis
!define MUI_INSTFILESPAGE_COLORS "FFFFFF 4A0E1A"
!define MUI_INSTFILESPAGE_PROGRESSBAR "smooth"
```

## Troubleshooting

### Issue: Installer shows "Installation failed"
**Cause:** Missing `installerIcon` or icon size too small
**Fix:** Ensure icon is 256x256 pixels minimum

### Issue: Sidebar image not showing
**Cause:** BMP format or dimensions incorrect
**Fix:** Use exact 164x314 pixels, 24-bit BMP

### Issue: "One or more issues caused the setup to fail"
**Cause:** Syntax error in custom NSIS script
**Fix:** Check `build/installer.nsh` for typos, test with NSIS compiler directly

### Issue: Install path contains spaces causes issues
**Cause:** NSIS path handling
**Fix:** Always quote paths in custom script: `"$INSTDIR\file.exe"`

## Testing

1. **Test Clean Install:**
   ```bash
   npm run package
   # Run installer on clean VM
   ```

2. **Test Upgrade:**
   ```bash
   # Install version 0.0.1
   # Install version 0.0.2
   # Verify settings preserved
   ```

3. **Test Uninstall:**
   ```bash
   # Go to Apps & Features
   # Uninstall IRIS Browser
   # Verify all files removed (except AppData)
   ```

4. **Test Custom Paths:**
   ```bash
   # Install to custom folder like D:\IRIS Browser
   # Verify app launches correctly
   ```

## File Structure

```
IRIS-Browser/
├── assets/
│   ├── branding/
│   │   └── icons/
│   │       └── icon-256x256.ico  # Installer icon
│   └── installer/
│       ├── installer-header.bmp  # 150x57 header image
│       └── installer-sidebar.bmp # 164x314 sidebar image
├── build/
│   └── installer.nsh              # Custom NSIS script
├── dist/                          # Build output
├── release/                       # Installer output
│   └── IRIS Browser Setup 0.0.1.exe
└── package.json                   # Build configuration
```

## Branding Guidelines

### Color Palette
- **Primary:** Burgundy #4A0E1A
- **Secondary:** Gold #D4AF37
- **Dark:** #2A0A12
- **Light:** #F5E6D3

### Typography
- **Font:** Segoe UI (Windows default)
- **Title Size:** 12pt
- **Body Size:** 9pt

### Logo Usage
- Logo should be high contrast on dark backgrounds
- Maintain minimum 16px padding
- Use consistent placement (top-right for header, centered for sidebar)

## Uninstaller Customization

The uninstaller automatically:
- Removes all installed files
- Removes start menu shortcuts
- Removes desktop shortcuts
- Does NOT remove user data (AppData)

To customize uninstaller, add to `build/installer.nsh`:

```nsis
Section Uninstall
  ; Remove custom directories
  RMDir /r "$APPDATA\IRIS Browser\cache"

  ; Remove registry entries
  DeleteRegKey HKCR ".iris"
  DeleteRegKey HKCR "IRIS.Browser.Profile"
SectionEnd
```

## Code Signing (Future)

To sign the installer (requires purchased certificate):

```json
{
  "build": {
    "win": {
      "certificateFile": "path/to/certificate.pfx",
      "certificatePassword": "your-password"
    }
  }
}
```

## References

- [electron-builder NSIS Configuration](https://www.electron.build/configuration/nsis)
- [NSIS Documentation](https://nsis.sourceforge.io/Docs/)
- [NSIS Modern UI 2.0](https://nsis.sourceforge.io/Docs/AppendixC.html)
- [NSIS Scripting Reference](https://nsis.sourceforge.io/Docs/Chapter4.html)

## Version History

- **v0.0.1** - Initial implementation with multi-page wizard

