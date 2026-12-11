import type { ipcMain } from 'electron';

export interface DiscoveredProfile {
  browser: string;
  browserPath: string;
  profilePath: string;
  displayName: string;
  cookieCount: number;
  lastModified: number;
  isLocked: boolean;
  estimatedLogins: number;
}

export interface BrowserInstallation {
  name: string;
  path: string;
  userDataDir: string;
}

export class DiscoveryService {
  static async discoverBrowsers(): Promise<BrowserInstallation[]> {
    const platform = process.platform;

    switch (platform) {
      case 'win32':
        return this.discoverBrowsersWindows();
      case 'darwin':
        return this.discoverBrowsersMacOS();
      case 'linux':
        return this.discoverBrowsersLinux();
      default:
        return [];
    }
  }

  private static async discoverBrowsersWindows(): Promise<BrowserInstallation[]> {
    const browsers: BrowserInstallation[] = [];
    const homeDir = process.env.USERPROFILE || '';
    const localAppData = process.env.LOCALAPPDATA || '';
    const roamingAppData = process.env.APPDATA || '';
    const programFiles = process.env.ProgramFiles || '';
    const programFilesX86 = process.env['ProgramFiles(x86)'] || '';

    const candidates = [
      {
        name: 'Chrome',
        userDataDir: `${localAppData}\\Google\\Chrome\\User Data`,
        exePath: `${programFiles}\\Google\\Chrome\\Application\\chrome.exe`,
      },
      {
        name: 'Edge',
        userDataDir: `${localAppData}\\Microsoft\\Edge\\User Data`,
        exePath: `${programFilesX86}\\Microsoft\\Edge\\Application\\msedge.exe`,
      },
      {
        name: 'Brave',
        userDataDir: `${localAppData}\\BraveSoftware\\Brave-Browser\\User Data`,
        exePath: `${programFiles}\\BraveSoftware\\Brave-Browser\\Application\\brave.exe`,
      },
      {
        name: 'Vivaldi',
        userDataDir: `${localAppData}\\Vivaldi\\User Data`,
        exePath: `${programFiles}\\Vivaldi\\Application\\vivaldi.exe`,
      },
      {
        name: 'Opera',
        userDataDir: `${roamingAppData}\\Opera Software\\Opera Stable`,
        exePath: `${programFiles}\\Opera\\opera.exe`,
      },
      {
        name: 'Firefox',
        userDataDir: `${roamingAppData}\\Mozilla\\Firefox\\Profiles`,
        exePath: `${programFiles}\\Mozilla Firefox\\firefox.exe`,
      },
    ];

    const fs = require('fs');
    for (const c of candidates) {
      if (fs.existsSync(c.userDataDir)) {
        browsers.push({
          name: c.name,
          path: c.exePath,
          userDataDir: c.userDataDir,
        });
      }
    }

    return browsers;
  }

  private static async discoverBrowsersMacOS(): Promise<BrowserInstallation[]> {
    const browsers: BrowserInstallation[] = [];
    const homeDir = process.env.HOME || '';

    const candidates = [
      {
        name: 'Chrome',
        userDataDir: `${homeDir}/Library/Application Support/Google/Chrome`,
        path: '/Applications/Google Chrome.app',
      },
      {
        name: 'Edge',
        userDataDir: `${homeDir}/Library/Application Support/Microsoft Edge`,
        path: '/Applications/Microsoft Edge.app',
      },
      {
        name: 'Brave',
        userDataDir: `${homeDir}/Library/Application Support/BraveSoftware/Brave-Browser`,
        path: '/Applications/Brave Browser.app',
      },
      {
        name: 'Vivaldi',
        userDataDir: `${homeDir}/Library/Application Support/Vivaldi`,
        path: '/Applications/Vivaldi.app',
      },
      {
        name: 'Opera',
        userDataDir: `${homeDir}/Library/Application Support/com.operasoftware.Opera`,
        path: '/Applications/Opera.app',
      },
      {
        name: 'Firefox',
        userDataDir: `${homeDir}/Library/Application Support/Firefox`,
        path: '/Applications/Firefox.app',
      },
    ];

    const fs = require('fs');
    for (const c of candidates) {
      if (fs.existsSync(c.userDataDir)) {
        browsers.push({
          name: c.name,
          path: c.path,
          userDataDir: c.userDataDir,
        });
      }
    }

    return browsers;
  }

  private static async discoverBrowsersLinux(): Promise<BrowserInstallation[]> {
    const browsers: BrowserInstallation[] = [];
    const homeDir = process.env.HOME || '';

    const candidates = [
      {
        name: 'Chrome',
        userDataDir: `${homeDir}/.config/google-chrome`,
        path: '',
      },
      {
        name: 'Chromium',
        userDataDir: `${homeDir}/.config/chromium`,
        path: '',
      },
      {
        name: 'Edge',
        userDataDir: `${homeDir}/.config/microsoft-edge`,
        path: '',
      },
      {
        name: 'Brave',
        userDataDir: `${homeDir}/.config/BraveSoftware/Brave-Browser`,
        path: '',
      },
      {
        name: 'Vivaldi',
        userDataDir: `${homeDir}/.config/vivaldi`,
        path: '',
      },
      {
        name: 'Opera',
        userDataDir: `${homeDir}/.config/opera`,
        path: '',
      },
      {
        name: 'Firefox',
        userDataDir: `${homeDir}/.mozilla/firefox`,
        path: '',
      },
    ];

    const fs = require('fs');
    for (const c of candidates) {
      if (fs.existsSync(c.userDataDir)) {
        browsers.push({
          name: c.name,
          path: c.path,
          userDataDir: c.userDataDir,
        });
      }
    }

    return browsers;
  }

  static async discoverProfiles(): Promise<DiscoveredProfile[]> {
    const browsers = await this.discoverBrowsers();
    const profiles: DiscoveredProfile[] = [];

    for (const browser of browsers) {
      if (['Chrome', 'Edge', 'Brave', 'Vivaldi', 'Opera', 'Chromium'].includes(browser.name)) {
        const browserProfiles = await this.discoverChromiumProfiles(browser);
        profiles.push(...browserProfiles);
      } else if (browser.name === 'Firefox') {
        const browserProfiles = await this.discoverFirefoxProfiles(browser);
        profiles.push(...browserProfiles);
      }
    }

    return profiles;
  }

  private static async discoverChromiumProfiles(browser: BrowserInstallation): Promise<DiscoveredProfile[]> {
    const profiles: DiscoveredProfile[] = [];
    const fs = require('fs');
    const path = require('path');

    // Read Local State for profile info
    let profileInfo: any = {};
    const localStatePath = path.join(browser.userDataDir, 'Local State');
    if (fs.existsSync(localStatePath)) {
      try {
        const data = fs.readFileSync(localStatePath, 'utf-8');
        profileInfo = JSON.parse(data);
      } catch (e) {
        // Continue without profile info
      }
    }

    // Enumerate profile directories
    const entries = fs.readdirSync(browser.userDataDir, { withFileTypes: true });

    for (const entry of entries) {
      if (!entry.isDirectory()) continue;

      const profileName = entry.name;

      // Skip system profiles
      if (profileName === 'System Profile' || profileName === 'Guest Profile') continue;

      const profilePath = path.join(browser.userDataDir, profileName);

      // Get display name from info_cache
      let displayName = profileName;
      try {
        if (profileInfo.profile?.info_cache?.[profileName]?.name) {
          displayName = profileInfo.profile.info_cache[profileName].name;
        }
      } catch (e) {
        // Use default name
      }

      // Count cookies
      const cookieCount = await this.countChromiumCookies(profilePath);

      // Get last modified
      let lastModified = 0;
      try {
        const stats = fs.statSync(profilePath);
        lastModified = stats.mtimeMs;
      } catch (e) {
        // Skip if stat fails
      }

      // Check if locked
      const isLocked = this.isChromiumProfileLocked(profilePath);

      // Estimate logins
      const estimatedLogins = await this.estimateLoginsChromium(profilePath);

      profiles.push({
        browser: browser.name,
        browserPath: browser.path,
        profilePath,
        displayName,
        cookieCount,
        lastModified,
        isLocked,
        estimatedLogins,
      });
    }

    return profiles;
  }

  private static async discoverFirefoxProfiles(browser: BrowserInstallation): Promise<DiscoveredProfile[]> {
    const profiles: DiscoveredProfile[] = [];
    const fs = require('fs');
    const path = require('path');

    // Parse profiles.ini
    const profilesIniPath = path.join(browser.userDataDir, 'profiles.ini');
    if (!fs.existsSync(profilesIniPath)) {
      return profiles;
    }

    const iniContent = fs.readFileSync(profilesIniPath, 'utf-8');
    const lines = iniContent.split('\n');

    let currentProfile: any = null;

    for (const line of lines) {
      const trimmed = line.trim();

      if (trimmed.startsWith('[Profile')) {
        if (currentProfile) {
          const profilePath = currentProfile.isRelative
            ? path.join(browser.userDataDir, currentProfile.path)
            : currentProfile.path;

          const cookieCount = await this.countFirefoxCookies(profilePath);

          let lastModified = 0;
          try {
            const stats = fs.statSync(profilePath);
            lastModified = stats.mtimeMs;
          } catch (e) {
            // Skip
          }

          const isLocked = this.isFirefoxProfileLocked(profilePath);
          const estimatedLogins = await this.estimateLoginsFirefox(profilePath);

          profiles.push({
            browser: browser.name,
            browserPath: browser.path,
            profilePath,
            displayName: currentProfile.name || 'Default',
            cookieCount,
            lastModified,
            isLocked,
            estimatedLogins,
          });
        }
        currentProfile = { path: '', name: '', isRelative: false };
      } else if (trimmed.startsWith('Path=')) {
        if (currentProfile) currentProfile.path = trimmed.substring(5);
      } else if (trimmed.startsWith('Name=')) {
        if (currentProfile) currentProfile.name = trimmed.substring(5);
      } else if (trimmed.startsWith('IsRelative=')) {
        if (currentProfile) currentProfile.isRelative = trimmed.substring(11) === '1';
      }
    }

    return profiles;
  }

  private static async countChromiumCookies(profilePath: string): Promise<number> {
    const fs = require('fs');
    const path = require('path');

    let cookiesPath = path.join(profilePath, 'Network', 'Cookies');
    if (!fs.existsSync(cookiesPath)) {
      cookiesPath = path.join(profilePath, 'Cookies');
    }

    if (!fs.existsSync(cookiesPath)) {
      return 0;
    }

    // Try opening read-only with immutable flag
    try {
      const Database = require('better-sqlite3');
      const db = new Database(cookiesPath, { readonly: true });
      const result = db.prepare('SELECT COUNT(*) as count FROM cookies').get() as { count: number };
      db.close();
      return result.count;
    } catch (e) {
      // WAL-safe copy fallback would go here
      return 0;
    }
  }

  private static async countFirefoxCookies(profilePath: string): Promise<number> {
    const fs = require('fs');
    const path = require('path');

    const cookiesPath = path.join(profilePath, 'cookies.sqlite');
    if (!fs.existsSync(cookiesPath)) {
      return 0;
    }

    try {
      const Database = require('better-sqlite3');
      const db = new Database(cookiesPath, { readonly: true });
      const result = db.prepare('SELECT COUNT(*) as count FROM moz_cookies').get() as { count: number };
      db.close();
      return result.count;
    } catch (e) {
      return 0;
    }
  }

  private static isChromiumProfileLocked(profilePath: string): boolean {
    const fs = require('fs');
    const path = require('path');

    const lockPath = path.join(profilePath, 'SingletonLock');
    if (fs.existsSync(lockPath)) {
      return true;
    }

    // Try to open cookies DB
    let cookiesPath = path.join(profilePath, 'Network', 'Cookies');
    if (!fs.existsSync(cookiesPath)) {
      cookiesPath = path.join(profilePath, 'Cookies');
    }

    if (!fs.existsSync(cookiesPath)) {
      return false;
    }

    try {
      const Database = require('better-sqlite3');
      const db = new Database(cookiesPath, { readonly: true });
      db.prepare('SELECT 1 LIMIT 1').get();
      db.close();
      return false;
    } catch (e) {
      return true;
    }
  }

  private static isFirefoxProfileLocked(profilePath: string): boolean {
    const fs = require('fs');
    const path = require('path');

    const lockPath = path.join(profilePath, 'parent.lock');
    if (fs.existsSync(lockPath)) {
      return true;
    }

    const cookiesPath = path.join(profilePath, 'cookies.sqlite');
    if (!fs.existsSync(cookiesPath)) {
      return false;
    }

    try {
      const Database = require('better-sqlite3');
      const db = new Database(cookiesPath, { readonly: true });
      db.prepare('SELECT 1 LIMIT 1').get();
      db.close();
      return false;
    } catch (e) {
      return true;
    }
  }

  private static async estimateLoginsChromium(profilePath: string): Promise<number> {
    // Simplified: count distinct domains with cookies
    const fs = require('fs');
    const path = require('path');

    let cookiesPath = path.join(profilePath, 'Network', 'Cookies');
    if (!fs.existsSync(cookiesPath)) {
      cookiesPath = path.join(profilePath, 'Cookies');
    }

    if (!fs.existsSync(cookiesPath)) {
      return 0;
    }

    try {
      const Database = require('better-sqlite3');
      const db = new Database(cookiesPath, { readonly: true });
      const result = db.prepare('SELECT COUNT(DISTINCT host_key) as count FROM cookies').get() as { count: number };
      db.close();
      return result.count;
    } catch (e) {
      return 0;
    }
  }

  private static async estimateLoginsFirefox(profilePath: string): Promise<number> {
    const fs = require('fs');
    const path = require('path');

    const cookiesPath = path.join(profilePath, 'cookies.sqlite');
    if (!fs.existsSync(cookiesPath)) {
      return 0;
    }

    try {
      const Database = require('better-sqlite3');
      const db = new Database(cookiesPath, { readonly: true });
      const result = db.prepare('SELECT COUNT(DISTINCT host) as count FROM moz_cookies').get() as { count: number };
      db.close();
      return result.count;
    } catch (e) {
      return 0;
    }
  }
}
