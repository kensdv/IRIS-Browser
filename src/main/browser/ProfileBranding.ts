import fs from "fs";
import path from "path";
import crypto from "crypto";
import { spawnSync } from "child_process";
import { app } from "electron";

/**
 * Branding for launched browser profiles.
 *
 * A launched profile is a Chromium process, so its taskbar/window icon comes
 * from the executable. To show IRIS branding instead of the Chrome logo, we
 * build a hard-linked mirror of the browser installation once, copy its
 * executable per profile, replace the icon group with the IRIS logo plus the
 * profile's tag (emoji/letter badge), and update the version strings.
 */

export interface BrandingProfile {
  id: string;
  name?: string;
  icon?: string;
}

const ICON_SIZES = [16, 20, 24, 32, 40, 48, 64, 128, 256];
const BADGE_COLORS = ["#0B7285", "#0F7B52", "#B7791F", "#1A7F8C", "#2F9E6B", "#0A5E6E", "#3F8F5A", "#8A6A1F"];

function shortHash(value: string): string {
  return crypto.createHash("sha1").update(value).digest("hex").slice(0, 10);
}

function safeName(value: string): string {
  return value.replace(/[^a-zA-Z0-9_-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 48) || "profile";
}

function badgeColor(profile: BrandingProfile): string {
  const key = profile.icon || profile.name || profile.id;
  let hash = 0;
  for (let i = 0; i < key.length; i++) hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
  return BADGE_COLORS[hash % BADGE_COLORS.length];
}

let cachedLogoDataUri: string | null | undefined;

function readLogoDataUri(): string | null {
  if (cachedLogoDataUri !== undefined) return cachedLogoDataUri;
  const candidates = [
    path.join(app.getAppPath(), "assets", "branding", "aura-logo.png"),
    path.join(process.resourcesPath, "app.asar", "assets", "branding", "aura-logo.png"),
    path.join(process.resourcesPath, "assets", "branding", "aura-logo.png"),
    path.join(app.getAppPath(), "assets", "branding", "aura-logo-1024.png"),
    path.join(process.resourcesPath, "app.asar", "assets", "branding", "aura-logo-1024.png")
  ];
  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate)) {
        cachedLogoDataUri = `data:image/png;base64,${fs.readFileSync(candidate).toString("base64")}`;
        return cachedLogoDataUri;
      }
    } catch {
      // Try the next location.
    }
  }
  cachedLogoDataUri = null;
  return null;
}

function readLogoInner(): string {
  const dataUri = readLogoDataUri();
  if (dataUri) {
    return `<image href="${dataUri}" x="0" y="0" width="64" height="64" preserveAspectRatio="xMidYMid slice"/>`;
  }
  // Minimal fallback: deep teal disc with an Aura cyan/green ribbon.
  return `
    <circle cx="32" cy="32" r="30" fill="#0E1C22"/>
    <path d="M 14 44 C 22 20, 42 20, 50 44" fill="none" stroke="#2DD4E8" stroke-width="7" stroke-linecap="round"/>
    <path d="M 14 20 C 22 44, 42 44, 50 20" fill="none" stroke="#3FD99B" stroke-width="7" stroke-linecap="round"/>
    <circle cx="32" cy="32" r="5" fill="#E7B567"/>`;
}

function escapeXml(value: string): string {
  return value.replace(/[<>&"']/g, (ch) => {
    switch (ch) {
      case "<": return "&lt;";
      case ">": return "&gt;";
      case "&": return "&amp;";
      case '"': return "&quot;";
      default: return "&apos;";
    }
  });
}

/** Build the SVG for one profile tag (emoji, or the profile initial). */
export function buildIconSvg(profile: BrandingProfile): string {
  const logo = readLogoInner();
  const color = badgeColor(profile);
  const raw = (profile.icon || "").trim();
  // A single emoji is drawn as a glyph; anything else uses the first letter.
  const isSingleGlyph = raw.length > 0 && Array.from(raw).length <= 2;
  const glyph = isSingleGlyph
    ? escapeXml(raw)
    : escapeXml((profile.name || "IRIS").trim().charAt(0).toUpperCase() || "I");
  const fontSize = isSingleGlyph ? 54 : 60;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" width="256" height="256">
    <defs><clipPath id="irisMarkClip"><rect x="0" y="0" width="256" height="256" rx="56" ry="56"/></clipPath></defs>
    <g clip-path="url(#irisMarkClip)"><g transform="scale(4)">${logo}</g></g>
    <circle cx="196" cy="196" r="56" fill="#ffffff"/>
    <circle cx="196" cy="196" r="47" fill="${color}"/>
    <text x="196" y="${196 + fontSize * 0.36}" font-family="Segoe UI Emoji, Apple Color Emoji, Noto Color Emoji, Segoe UI, Arial, sans-serif" font-size="${fontSize}" font-weight="600" fill="#ffffff" text-anchor="middle">${glyph}</text>
  </svg>`;
}

function packIco(images: { width: number; height: number; data: Buffer }[]): Buffer {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);
  const entries = Buffer.alloc(16 * images.length);
  let offset = 6 + entries.length;
  images.forEach((image, index) => {
    const entry = index * 16;
    entries.writeUInt8(image.width >= 256 ? 0 : image.width, entry);
    entries.writeUInt8(image.height >= 256 ? 0 : image.height, entry + 1);
    entries.writeUInt8(0, entry + 2);
    entries.writeUInt8(0, entry + 3);
    entries.writeUInt16LE(1, entry + 4);
    entries.writeUInt16LE(32, entry + 6);
    entries.writeUInt32LE(image.data.length, entry + 8);
    entries.writeUInt32LE(offset, entry + 12);
    offset += image.data.length;
  });
  return Buffer.concat([header, entries, ...images.map((image) => image.data)]);
}

async function buildIcoFromSvg(svgText: string, target: string): Promise<void> {
  const sharp = require("sharp");
  const svg = Buffer.from(svgText);
  const images: { width: number; height: number; data: Buffer }[] = [];
  for (const size of ICON_SIZES) {
    images.push({
      width: size,
      height: size,
      data: await sharp(svg).resize(size, size).png().toBuffer()
    });
  }
  fs.writeFileSync(target, packIco(images));
}

async function buildIco(profile: BrandingProfile, target: string): Promise<void> {
  await buildIcoFromSvg(buildIconSvg(profile), target);
}

/** The plain IRIS mark, without a profile badge. */
export function buildGenericIconSvg(): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" width="256" height="256">
    <defs><clipPath id="irisMarkClip"><rect x="0" y="0" width="256" height="256" rx="56" ry="56"/></clipPath></defs>
    <g clip-path="url(#irisMarkClip)"><g transform="scale(4)">${readLogoInner()}</g></g>
  </svg>`;
}

function findChromeDll(sourceDir: string): string | undefined {
  const candidates = [path.join(sourceDir, "chrome.dll")];
  try {
    for (const entry of fs.readdirSync(sourceDir, { withFileTypes: true })) {
      if (entry.isDirectory() && /^\d+\.\d+/.test(entry.name)) {
        candidates.push(path.join(sourceDir, entry.name, "chrome.dll"));
      }
    }
  } catch {
    // Fall through to the candidates already collected.
  }
  return candidates.find((candidate) => fs.existsSync(candidate));
}

function patchDllResources(dllPath: string, icoPath: string): void {
  const ResEdit = require("resedit");
  const original = fs.readFileSync(dllPath);
  const executable = ResEdit.NtExecutable.from(original, { ignoreCert: true });
  const resources = ResEdit.NtExecutableResource.from(executable);

  const iconFile = ResEdit.Data.IconFile.from(fs.readFileSync(icoPath));
  const iconData = iconFile.icons.map((icon: { data: Buffer }) => icon.data);
  for (const group of resources.entries.filter((entry: { type: number }) => entry.type === 14)) {
    ResEdit.Resource.IconGroupEntry.replaceIconsForResource(
      resources.entries,
      group.id,
      group.lang,
      iconData
    );
  }

  try {
    const versionInfos = ResEdit.Resource.VersionInfo.fromEntries(resources.entries);
    if (versionInfos.length > 0) {
      const info = versionInfos[0];
      info.setStringValues(
        { lang: 1033, codepage: 1200 },
        {
          ProductName: "IRIS Browser",
          FileDescription: "IRIS Browser",
          CompanyName: "IRIS",
          CompanyShortName: "IRIS",
          ProductShortName: "IRIS Browser"
        }
      );
      info.outputToResourceEntries(resources.entries);
    }
  } catch {
    // Version info is cosmetic; the icon still changes the window class icon.
  }

  resources.outputResource(executable);
  const temp = `${dllPath}.iris-tmp`;
  fs.writeFileSync(temp, Buffer.from(executable.generate()));
  fs.rmSync(dllPath, { force: true });
  fs.renameSync(temp, dllPath);
}

/**
 * Chrome loads its window-class icon from chrome.dll, not from chrome.exe.
 * Replace that icon once per engine mirror so the title bar and taskbar stop
 * showing the Chrome logo even before the per-profile icon helper runs.
 */
async function ensureEngineDllBranding(engineDir: string, sourceDir: string): Promise<void> {
  const marker = path.join(engineDir, ".iris-dll-branding.json");
  if (fs.existsSync(marker)) return;

  const dllPath = findChromeDll(engineDir);
  if (!dllPath) return;

  const iconRoot = path.join(app.getPath("userData"), "engines", "profile-icons");
  fs.mkdirSync(iconRoot, { recursive: true });
  const genericIco = path.join(iconRoot, "iris-generic.ico");
  if (!fs.existsSync(genericIco)) {
    await buildIcoFromSvg(buildGenericIconSvg(), genericIco);
  }

  patchDllResources(dllPath, genericIco);
  unblockFile(dllPath);
  signFile(dllPath);
  fs.writeFileSync(
    marker,
    JSON.stringify({ sourceDir, dll: path.basename(dllPath), patchedAt: Date.now() }, null, 2)
  );
}

/**
 * Remove the Mark-of-the-Web from files IRIS writes or hard-links. Windows can
 * otherwise treat a copied engine DLL/EXE as an internet download and block it
 * even when the file is local.
 */
function unblockFile(file: string): void {
  if (process.platform !== "win32" || !fs.existsSync(file)) return;
  try {
    const quoted = file.replace(/'/g, "''");
    spawnSync(
      "powershell",
      ["-NoProfile", "-NonInteractive", "-Command", `Unblock-File -LiteralPath '${quoted}'`],
      { windowsHide: true, stdio: "ignore", timeout: 10000 }
    );
  } catch {
    // Best effort.
  }
}

/**
 * Sign a generated DLL/EXE with a certificate already installed for the user.
 * Set IRIS_SIGN_THUMBPRINT to the certificate thumbprint to enable this.
 */
function signFile(file: string): void {
  const thumbprint = (process.env.IRIS_SIGN_THUMBPRINT || "").replace(/[^0-9A-Fa-f]/g, "");
  if (!thumbprint || process.platform !== "win32" || !fs.existsSync(file)) return;
  try {
    const quoted = file.replace(/'/g, "''");
    const script =
      `$cert = Get-ChildItem Cert:\\CurrentUser\\My | Where-Object { $_.Thumbprint -eq '${thumbprint}' } | Select-Object -First 1; ` +
      `if ($cert) { Set-AuthenticodeSignature -LiteralPath '${quoted}' -Certificate $cert ` +
      `-TimestampServer 'http://timestamp.digicert.com' | Out-Null }`;
    spawnSync("powershell", ["-NoProfile", "-NonInteractive", "-Command", script], {
      windowsHide: true,
      stdio: "ignore",
      timeout: 30000
    });
  } catch {
    // Signing is optional; an unsigned build still runs.
  }
}

function mirrorDirectory(source: string, target: string): void {
  fs.mkdirSync(target, { recursive: true });
  for (const entry of fs.readdirSync(source, { withFileTypes: true })) {
    const from = path.join(source, entry.name);
    const to = path.join(target, entry.name);
    if (entry.isDirectory()) {
      mirrorDirectory(from, to);
    } else if (entry.isFile()) {
      if (fs.existsSync(to)) continue;
      try {
        fs.linkSync(from, to);
      } catch {
        fs.copyFileSync(from, to);
      }
    }
  }
}

async function ensureEngineMirror(sourceExe: string): Promise<string> {
  const sourceDir = path.dirname(sourceExe);
  const version = path.basename(sourceDir).match(/^\d+\.\d+/) ? path.basename(sourceDir) : shortHash(sourceDir);
  const engineRoot = path.join(app.getPath("userData"), "engines");
  const engineDir = path.join(engineRoot, `chrome-${version}`);
  const marker = path.join(engineDir, ".iris-engine.json");

  if (!fs.existsSync(marker)) {
    mirrorDirectory(sourceDir, engineDir);
    fs.writeFileSync(
      marker,
      JSON.stringify({ source: sourceExe, mirroredAt: Date.now(), version }, null, 2)
    );
  }

  for (const name of ["chrome.exe", "chrome_proxy.exe"]) {
    unblockFile(path.join(engineDir, name));
  }

  try {
    await ensureEngineDllBranding(engineDir, sourceDir);
  } catch (error) {
    console.warn("[IRIS] Could not brand the engine window icon:", (error as Error).message);
  }

  // Remove other engine versions to bound disk usage (hard links keep the
  // current one cheap while the source installation still exists).
  try {
    for (const entry of fs.readdirSync(engineRoot, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const candidate = path.join(engineRoot, entry.name);
      if (candidate === engineDir) continue;
      fs.rmSync(candidate, { recursive: true, force: true });
    }
  } catch {
    // Cleanup is best effort.
  }

  const exeName = path.basename(sourceExe);
  const mirroredExe = path.join(engineDir, exeName);
  return fs.existsSync(mirroredExe) ? mirroredExe : sourceExe;
}

function patchExecutable(exePath: string, icoPath: string, profile: BrandingProfile): Buffer {
  const ResEdit = require("resedit");
  const original = fs.readFileSync(exePath);
  const exe = ResEdit.NtExecutable.from(original, { ignoreCert: true });
  const resources = ResEdit.NtExecutableResource.from(exe);

  const iconFile = ResEdit.Data.IconFile.from(fs.readFileSync(icoPath));
  const iconData = iconFile.icons.map((icon: { data: Buffer }) => icon.data);
  for (const group of resources.entries.filter((entry: { type: number }) => entry.type === 14)) {
    ResEdit.Resource.IconGroupEntry.replaceIconsForResource(
      resources.entries,
      group.id,
      group.lang,
      iconData
    );
  }

  try {
    const versionInfos = ResEdit.Resource.VersionInfo.fromEntries(resources.entries);
    if (versionInfos.length > 0) {
      const info = versionInfos[0];
      const description = `IRIS Browser — ${profile.name || "Profile"}`.slice(0, 120);
      info.setStringValues(
        { lang: 1033, codepage: 1200 },
        {
          ProductName: "IRIS Browser",
          FileDescription: description,
          CompanyName: "IRIS",
          LegalCopyright: "IRIS Browser",
          OriginalFilename: "IRIS Browser.exe",
          InternalName: "IRIS Browser"
        }
      );
      info.outputToResourceEntries(resources.entries);
    }
  } catch {
    // Version info is cosmetic; keep the icon even if this fails.
  }

  resources.outputResource(exe);
  return Buffer.from(exe.generate());
}

/** Build (or reuse) the per-profile icon and return its path. */
export async function getProfileIconPath(profile: BrandingProfile): Promise<string> {
  const tag = shortHash(`${profile.icon || ""}|${profile.name || ""}`);
  const iconRoot = path.join(app.getPath("userData"), "engines", "profile-icons");
  fs.mkdirSync(iconRoot, { recursive: true });
  const icoPath = path.join(iconRoot, `${tag}.ico`);
  if (!fs.existsSync(icoPath)) {
    await buildIco(profile, icoPath);
  }
  return icoPath;
}

/**
 * Return an executable for the profile: an IRIS-branded copy of the browser
 * binary when branding succeeds, otherwise the original binary.
 */
export async function getBrandedBrowserBinary(
  sourceExe: string,
  profile: BrandingProfile
): Promise<string> {
  try {
    if (process.platform !== "win32") return sourceExe;
    if (!fs.existsSync(sourceExe)) return sourceExe;

    const engineDir = path.dirname(await ensureEngineMirror(sourceExe));
    const tag = shortHash(`${profile.icon || ""}|${profile.name || ""}`);
    const fileName = `iris-${safeName(profile.id).slice(0, 12)}-${tag}.exe`;
    const brandedExe = path.join(engineDir, fileName);
    if (fs.existsSync(brandedExe)) return brandedExe;

    const iconRoot = path.join(app.getPath("userData"), "engines", "profile-icons");
    fs.mkdirSync(iconRoot, { recursive: true });
    const icoPath = path.join(iconRoot, `${tag}.ico`);
    if (!fs.existsSync(icoPath)) {
      await buildIco(profile, icoPath);
    }

    const mirroredExe = path.join(engineDir, path.basename(sourceExe));
    const patched = patchExecutable(mirroredExe, icoPath, profile);
    fs.writeFileSync(brandedExe, patched);
    unblockFile(brandedExe);
    signFile(brandedExe);

    // Drop previous branded copies for this profile (old icon/tag).
    try {
      const prefix = `iris-${safeName(profile.id).slice(0, 12)}-`;
      for (const entry of fs.readdirSync(engineDir)) {
        if (entry.startsWith(prefix) && entry !== fileName) {
          fs.rmSync(path.join(engineDir, entry), { force: true });
        }
      }
    } catch {
      // Best effort.
    }

    return brandedExe;
  } catch (error) {
    console.warn("[IRIS] Profile browser branding failed; using the original binary:", (error as Error).message);
    return sourceExe;
  }
}
