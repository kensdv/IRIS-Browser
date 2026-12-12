import fs from "fs";
import path from "path";
import { pathToFileURL } from "url";
import { app } from "electron";
import { buildIconSvg, BrandingProfile } from "./ProfileBranding";

interface LandingProfile extends BrandingProfile {
  name?: string;
  icon?: string;
  source_os?: string;
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => {
    switch (character) {
      case "&": return "&amp;";
      case "<": return "&lt;";
      case ">": return "&gt;";
      case '"': return "&quot;";
      default: return "&#39;";
    }
  });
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

function buildHtml(profile: LandingProfile, iconSvg: string, favicon: string): string {
  const name = escapeHtml((profile.name || "Profile").trim() || "Profile");
  const os = escapeHtml((profile.source_os || "Windows").trim() || "Windows");
  const initial = escapeHtml((profile.name || "I").trim().charAt(0).toUpperCase() || "I");

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${name} — IRIS Browser</title>
<link rel="icon" type="image/png" href="${favicon}">
<style>
  :root {
    color-scheme: dark;
    --bg: #10060a;
    --bg-2: #1b0a11;
    --panel: rgba(255, 255, 255, 0.055);
    --panel-strong: rgba(255, 255, 255, 0.085);
    --line: rgba(255, 255, 255, 0.12);
    --text: #f7f1ea;
    --muted: #b7a8a2;
    --gold: #d4af37;
    --gold-soft: #f0d47a;
    --burgundy: #8b2e3e;
    --shadow: 0 30px 90px rgba(0, 0, 0, 0.55);
    --font: "Segoe UI", "Inter", system-ui, -apple-system, sans-serif;
  }
  * { box-sizing: border-box; }
  html, body { height: 100%; margin: 0; }
  body {
    font-family: var(--font);
    color: var(--text);
    background:
      radial-gradient(1100px 700px at 18% 0%, rgba(139, 46, 62, 0.42), transparent 60%),
      radial-gradient(900px 620px at 88% 12%, rgba(212, 175, 55, 0.16), transparent 58%),
      radial-gradient(800px 800px at 50% 115%, rgba(139, 46, 62, 0.22), transparent 62%),
      linear-gradient(160deg, var(--bg), var(--bg-2) 55%, #0b0407);
    min-height: 100%;
    overflow-x: hidden;
  }
  .halo {
    position: fixed;
    inset: -20%;
    pointer-events: none;
    background:
      radial-gradient(circle at 30% 30%, rgba(212, 175, 55, 0.08), transparent 35%),
      radial-gradient(circle at 70% 70%, rgba(139, 46, 62, 0.12), transparent 40%);
    filter: blur(8px);
  }
  .grain {
    position: fixed;
    inset: 0;
    pointer-events: none;
    opacity: 0.16;
    background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='120' height='120'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='2'/%3E%3C/filter%3E%3Crect width='120' height='120' filter='url(%23n)' opacity='.35'/%3E%3C/svg%3E");
    mix-blend-mode: soft-light;
  }
  .page {
    position: relative;
    min-height: 100vh;
    display: flex;
    flex-direction: column;
    padding: 28px 34px 26px;
  }
  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
  }
  .brand {
    display: flex;
    align-items: center;
    gap: 10px;
    letter-spacing: 0.24em;
    font-weight: 600;
    font-size: 14px;
    color: var(--text);
  }
  .brand-dot {
    width: 9px; height: 9px; border-radius: 50%;
    background: linear-gradient(135deg, var(--gold-soft), var(--burgundy));
    box-shadow: 0 0 18px rgba(212, 175, 55, 0.55);
  }
  .profile-chip {
    display: flex;
    align-items: center;
    gap: 9px;
    padding: 7px 12px 7px 8px;
    border: 1px solid var(--line);
    border-radius: 999px;
    background: rgba(16, 6, 10, 0.5);
    backdrop-filter: blur(14px);
    color: var(--muted);
    font-size: 12px;
  }
  .profile-chip .avatar {
    width: 26px; height: 26px; border-radius: 50%;
    display: grid; place-items: center;
    background: linear-gradient(135deg, rgba(212, 175, 55, 0.25), rgba(139, 46, 62, 0.5));
    border: 1px solid rgba(212, 175, 55, 0.45);
    color: var(--text);
    font-weight: 600;
  }
  main {
    flex: 1;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 42px 0 32px;
  }
  .card {
    width: min(760px, 100%);
    padding: 38px 42px 34px;
    border: 1px solid var(--line);
    border-radius: 26px;
    background: linear-gradient(180deg, var(--panel-strong), var(--panel));
    box-shadow: var(--shadow);
    backdrop-filter: blur(22px);
    position: relative;
    overflow: hidden;
  }
  .card::before {
    content: "";
    position: absolute;
    inset: 0;
    border-radius: inherit;
    padding: 1px;
    background: linear-gradient(130deg, rgba(212, 175, 55, 0.55), transparent 30%, transparent 70%, rgba(139, 46, 62, 0.55));
    -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0);
    -webkit-mask-composite: xor;
    mask-composite: exclude;
    pointer-events: none;
  }
  .logo-wrap {
    display: flex;
    justify-content: center;
    margin-bottom: 18px;
    filter: drop-shadow(0 16px 38px rgba(139, 46, 62, 0.45));
  }
  .logo-wrap svg { width: 116px; height: 116px; }
  h1 {
    margin: 0;
    text-align: center;
    font-size: clamp(26px, 4vw, 38px);
    letter-spacing: -0.02em;
    font-weight: 650;
  }
  h1 .accent {
    background: linear-gradient(100deg, var(--gold-soft), #f7f1ea 45%, #d9a7b2);
    -webkit-background-clip: text;
    background-clip: text;
    color: transparent;
  }
  .subtitle {
    margin: 10px auto 0;
    max-width: 520px;
    text-align: center;
    color: var(--muted);
    font-size: 14px;
    line-height: 1.55;
  }
  .search {
    display: flex;
    gap: 10px;
    margin: 28px auto 0;
    width: min(560px, 100%);
    padding: 7px;
    border: 1px solid var(--line);
    border-radius: 16px;
    background: rgba(10, 4, 7, 0.5);
    box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.05);
  }
  .search input {
    flex: 1;
    min-width: 0;
    border: 0;
    outline: 0;
    background: transparent;
    color: var(--text);
    font: inherit;
    font-size: 14px;
    padding: 10px 12px;
  }
  .search input::placeholder { color: #8d7f7a; }
  .search button {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    border: 0;
    border-radius: 11px;
    padding: 10px 16px;
    font: inherit;
    font-size: 13px;
    font-weight: 600;
    color: #24130a;
    background: linear-gradient(135deg, var(--gold-soft), var(--gold));
    cursor: pointer;
    box-shadow: 0 8px 20px rgba(212, 175, 55, 0.22);
  }
  .search button:hover { filter: brightness(1.06); }
  .quick {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 8px;
    margin-top: 22px;
  }
  .quick a {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    padding: 8px 12px;
    border: 1px solid var(--line);
    border-radius: 10px;
    background: rgba(255, 255, 255, 0.03);
    color: var(--muted);
    font-size: 12px;
    text-decoration: none;
    transition: 160ms ease;
  }
  .quick a:hover {
    color: var(--text);
    border-color: rgba(212, 175, 55, 0.4);
    background: rgba(212, 175, 55, 0.08);
    transform: translateY(-1px);
  }
  .quick a span.dot {
    width: 6px; height: 6px; border-radius: 50%;
    background: var(--gold);
    opacity: 0.75;
  }
  footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 14px;
    color: #8d7f7a;
    font-size: 11px;
    letter-spacing: 0.02em;
  }
  footer .right { display: flex; align-items: center; gap: 8px; }
  footer .badge {
    padding: 4px 8px;
    border: 1px solid var(--line);
    border-radius: 999px;
    color: var(--muted);
  }
  @media (max-width: 560px) {
    .page { padding: 20px 18px; }
    .card { padding: 28px 20px 24px; border-radius: 20px; }
    .profile-chip .label { display: none; }
    footer { flex-direction: column; align-items: flex-start; }
  }
</style>
</head>
<body>
  <div class="halo"></div>
  <div class="grain"></div>
  <div class="page">
    <header>
      <div class="brand"><span class="brand-dot"></span> IRIS</div>
      <div class="profile-chip">
        <span class="avatar">${initial}</span>
        <span class="label">${name}</span>
      </div>
    </header>
    <main>
      <section class="card">
        <div class="logo-wrap">${iconSvg}</div>
        <h1>Welcome to <span class="accent">IRIS Browser</span></h1>
        <p class="subtitle">
          This is an isolated profile. Cookies, storage, fingerprints and extensions
          stay inside <strong>${name}</strong> and never touch another profile.
        </p>
        <form class="search" action="https://www.google.com/search" method="get">
          <input name="q" type="search" placeholder="Search the web or enter an address" autocomplete="off" autofocus>
          <button type="submit">Search</button>
        </form>
        <nav class="quick" aria-label="Quick links">
          <a href="https://www.google.com"><span class="dot"></span>Google</a>
          <a href="https://www.youtube.com"><span class="dot"></span>YouTube</a>
          <a href="https://github.com"><span class="dot"></span>GitHub</a>
          <a href="https://x.com"><span class="dot"></span>X</a>
          <a href="https://www.reddit.com"><span class="dot"></span>Reddit</a>
          <a href="https://mail.google.com"><span class="dot"></span>Gmail</a>
        </nav>
      </section>
    </main>
    <footer>
      <span>IRIS Browser · isolated profile session</span>
      <span class="right"><span class="badge">${os}</span><span class="badge">Local workspace</span></span>
    </footer>
  </div>
</body>
</html>`;
}

/**
 * Write a self-contained IRIS landing page for a profile and return its
 * file:// URL. The page carries the profile's own icon as its favicon, so the
 * first tab is branded instead of showing the stock Chrome icon.
 */
export async function getLandingPageUrl(profile: LandingProfile): Promise<string> {
  const dir = path.join(app.getPath("userData"), "landing");
  fs.mkdirSync(dir, { recursive: true });
  const safeId = (profile.id || "profile").replace(/[^a-zA-Z0-9_-]/g, "_");
  const file = path.join(dir, `${safeId}.html`);
  const iconSvg = buildIconSvg({
    id: profile.id,
    name: profile.name,
    icon: profile.icon
  });
  const favicon = await buildFaviconPng(iconSvg);
  fs.writeFileSync(file, buildHtml(profile, iconSvg, favicon), "utf8");
  return pathToFileURL(file).href;
}
