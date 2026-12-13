import fs from "fs";
import path from "path";
import { pathToFileURL } from "url";
import { app } from "electron";
import { buildGenericIconSvg, BrandingProfile } from "./ProfileBranding";

interface LandingProfile extends BrandingProfile {
  name?: string;
  icon?: string;
  source_os?: string;
}

function buildFaviconPng(svg: string): Promise<string> {
  try {
    const sharp = require("sharp");
    return sharp(Buffer.from(svg))
      .resize(64, 64)
      .png()
      .toBuffer()
      .then((buffer: Buffer) => `data:image/png;base64,${buffer.toString("base64")}`);
  } catch {
    return Promise.resolve(
      `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`
    );
  }
}

/**
 * The default IRIS start page. One classic, static page shared by every
 * profile: the mark, the name, and what the tool does. No per-profile file
 * names and no generated UUIDs.
 */
function buildHtml(iconSvg: string, favicon: string): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>IRIS Browser</title>
<link rel="icon" type="image/png" href="${favicon}">
<style>
  :root {
    color-scheme: light dark;
    --bg: #f5f7fa;
    --panel: #ffffff;
    --line: #d8e0ea;
    --text: #101828;
    --muted: #475467;
    --accent: #2563eb;
    --soft: #eef3fb;
    --font: "Segoe UI", "Inter", system-ui, -apple-system, sans-serif;
  }
  @media (prefers-color-scheme: dark) {
    :root {
      --bg: #0e1116;
      --panel: #151a21;
      --line: #2a3442;
      --text: #f2f4f7;
      --muted: #b8c0cc;
      --accent: #5b8def;
      --soft: #1a2029;
    }
  }
  * { box-sizing: border-box; }
  html, body { height: 100%; margin: 0; }
  body {
    font-family: var(--font);
    color: var(--text);
    background: var(--bg);
    display: grid;
    place-items: center;
    padding: 32px 20px;
  }
  main { width: min(880px, 100%); text-align: center; }
  .mark { width: 96px; height: 96px; margin: 0 auto 18px; display: block; }
  h1 { margin: 0; font-size: clamp(26px, 4vw, 38px); font-weight: 650; letter-spacing: -0.02em; }
  .tagline { margin: 10px auto 0; max-width: 620px; color: var(--muted); font-size: 15px; line-height: 1.6; }
  .features {
    margin: 34px auto 0;
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 12px;
    text-align: left;
  }
  .feature {
    border: 1px solid var(--line);
    border-radius: 12px;
    background: var(--panel);
    padding: 16px 16px 15px;
  }
  .feature strong { display: block; font-size: 13px; font-weight: 600; }
  .feature span { display: block; margin-top: 5px; color: var(--muted); font-size: 12px; line-height: 1.5; }
  .feature .dot {
    display: inline-block; width: 7px; height: 7px; border-radius: 50%;
    background: var(--accent); margin-right: 8px; vertical-align: 1px;
  }
  footer { margin-top: 28px; color: var(--muted); font-size: 11px; letter-spacing: 0.04em; text-transform: uppercase; }
  @media (max-width: 700px) {
    .features { grid-template-columns: 1fr; }
  }
</style>
</head>
<body>
  <main>
    <div class="mark">${iconSvg}</div>
    <h1>IRIS Browser</h1>
    <p class="tagline">
      A classic, local-first browser workspace for isolated profiles. Cookies,
      storage, fingerprints and extensions stay inside each profile.
    </p>
    <section class="features" aria-label="Features">
      <div class="feature"><strong><span class="dot"></span>Isolated profiles</strong><span>Every profile has its own cookies, storage, cache and extensions.</span></div>
      <div class="feature"><strong><span class="dot"></span>Fingerprint control</strong><span>Consistent canvas, WebGL, fonts, locale and hardware signals.</span></div>
      <div class="feature"><strong><span class="dot"></span>Import everything</strong><span>Cookies, history, cards, passwords and extensions from real browsers.</span></div>
      <div class="feature"><strong><span class="dot"></span>Proxy per profile</strong><span>HTTP, SOCKS and authenticated proxies with a direct fallback.</span></div>
      <div class="feature"><strong><span class="dot"></span>Resume work</strong><span>Tabs are saved on close and reopen in the same profile.</span></div>
      <div class="feature"><strong><span class="dot"></span>Local-first</strong><span>Profiles, cookies and tokens stay on this machine.</span></div>
    </section>
    <footer>IRIS Browser · local workspace</footer>
  </main>
</body>
</html>`;
}

/**
 * Write the shared IRIS start page once and return its file:// URL. The page
 * is the same for every profile; only the browser profile itself is isolated.
 */
export async function getLandingPageUrl(_profile: LandingProfile): Promise<string> {
  const dir = path.join(app.getPath("userData"), "landing");
  fs.mkdirSync(dir, { recursive: true });

  // Remove the old per-profile pages that produced UUID file names.
  try {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.isFile() && entry.name.endsWith(".html") && entry.name !== "index.html") {
        fs.rmSync(path.join(dir, entry.name), { force: true });
      }
    }
  } catch {
    // Cleanup is best effort.
  }

  const file = path.join(dir, "index.html");
  const iconSvg = buildGenericIconSvg();
  const favicon = await buildFaviconPng(iconSvg);
  fs.writeFileSync(file, buildHtml(iconSvg, favicon), "utf8");
  return pathToFileURL(file).href;
}
