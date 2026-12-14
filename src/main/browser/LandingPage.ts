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
    --bg: #eef6f8;
    --panel: #ffffff;
    --line: #cfe1e6;
    --text: #0a1f24;
    --muted: #3c5a62;
    --accent: #0b7285;
    --accent-2: #0f7b52;
    --soft: #e2f2f5;
    --font: "Segoe UI", "Inter", system-ui, -apple-system, sans-serif;
  }
  @media (prefers-color-scheme: dark) {
    :root {
      --bg: #08141a;
      --panel: #12262e;
      --line: #1f3d47;
      --text: #eaf6f8;
      --muted: #b6cbd1;
      --accent: #2dd4e8;
      --accent-2: #3fd99b;
      --soft: #12262e;
    }
  }
  * { box-sizing: border-box; }
  html, body { margin: 0; }
  body {
    min-height: 100vh;
    font-family: var(--font);
    color: var(--text);
    background:
      radial-gradient(1100px 520px at 50% -180px, var(--soft), transparent 70%),
      var(--bg);
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 56px 24px;
  }
  main { width: min(880px, 100%); }
  .brand { text-align: center; }
  .mark {
    width: 76px;
    height: 76px;
    margin: 0 auto 18px;
    display: block;
    filter: drop-shadow(0 10px 24px rgba(45, 212, 232, 0.22));
    border-radius: 18px;
    overflow: hidden;
  }
  .mark svg { width: 100%; height: 100%; display: block; }
  h1 {
    margin: 0;
    font-size: clamp(28px, 4vw, 36px);
    font-weight: 650;
    letter-spacing: -0.025em;
    line-height: 1.15;
  }
  h1 .light { font-weight: 400; color: var(--muted); }
  .tagline {
    margin: 12px auto 0;
    max-width: 560px;
    color: var(--muted);
    font-size: 14.5px;
    line-height: 1.65;
  }
  .features {
    margin: 40px auto 0;
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 12px;
    text-align: left;
  }
  .feature {
    border: 1px solid var(--line);
    border-radius: 12px;
    background: var(--panel);
    padding: 17px 17px 16px;
  }
  .feature strong {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 13px;
    font-weight: 600;
    letter-spacing: -0.01em;
  }
  .feature span { display: block; margin-top: 7px; color: var(--muted); font-size: 12.5px; line-height: 1.55; }
  .feature .dot {
    flex: none;
    width: 6px; height: 6px; border-radius: 50%;
    background: linear-gradient(135deg, var(--accent), var(--accent-2));
  }
  .feature strong { color: var(--text); }
  .feature:hover { border-color: color-mix(in srgb, var(--accent) 45%, var(--line)); }
  footer {
    margin-top: 34px;
    text-align: center;
    color: var(--muted);
    font-size: 11px;
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }
  @media (max-width: 720px) {
    body { padding: 40px 18px; }
    .features { grid-template-columns: 1fr; gap: 10px; }
  }
</style>
</head>
<body>
  <main>
    <div class="brand">
      <div class="mark">${iconSvg}</div>
      <h1>IRIS <span class="light">Browser</span></h1>
      <p class="tagline">
        A classic, local-first browser workspace for isolated profiles. Cookies,
        storage, fingerprints and extensions stay inside each profile.
      </p>
    </div>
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
  // The logo carries intrinsic 256px width/height attributes; drop them so the
  // page's CSS controls the size and the mark cannot overflow its box.
  const inlineMark = iconSvg.replace(/\s(?:width|height)="[^"]*"/g, "");
  const favicon = await buildFaviconPng(iconSvg);
  fs.writeFileSync(file, buildHtml(inlineMark, favicon), "utf8");
  return pathToFileURL(file).href;
}
