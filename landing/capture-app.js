/*
 * Capture fresh product imagery from the installed IRIS Browser.
 *
 * Usage:  node landing/capture-app.js
 * Output: landing/assets/img/app-*.png
 *
 * The script launches the installed Windows build (not the dev server) against
 * a throwaway user-data directory, seeds a small set of clearly fictional
 * profiles/proxies/templates, forces the dark Aura workspace, and walks the
 * main tabs at a 16:10 marketing frame. Your real IRIS data is untouched.
 */
const { _electron: electron } = require("playwright");
const os = require("os");
const path = require("path");
const fs = require("fs");

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const OUT = path.join(__dirname, "assets", "img");
const INSTALLED = path.join(process.env.LOCALAPPDATA || "", "Programs", "IRIS Browser", "IRIS Browser.exe");
const CAPTURE_DATA = path.join(os.tmpdir(), "iris-landing-capture");

async function clickText(win, pattern) {
  return win.evaluate(
    ({ source, flags }) => {
      const re = new RegExp(source, flags);
      const candidates = Array.from(document.querySelectorAll("button, [role=button], [role=tab], a"));
      const match = candidates.find((el) => re.test((el.textContent || "").replace(/\s+/g, " ").trim()));
      if (!match) return false;
      match.click();
      return true;
    },
    { source: pattern.source, flags: pattern.flags }
  );
}

async function shot(win, name) {
  await sleep(1000);
  const file = path.join(OUT, name);
  await win.screenshot({ path: file });
  console.log("saved", path.relative(process.cwd(), file));
}

async function seedDemoData(win) {
  const result = await win.evaluate(async () => {
    const iris = window.iris;
    const existing = await iris.profiles.list();
    if (existing.length > 0) return { skipped: true, profiles: existing.length };

    const presets = await iris.fingerprint.getPresets();
    const pick = (needle) => (presets.find((p) => (p.name || "").toLowerCase().includes(needle)) || presets[0]).id;

    const mkFolder = async (name, color) => (await iris.folders.create({ name, color })).id;
    const fEcom = await mkFolder("E-commerce", "#2dd4e8");
    const fSocial = await mkFolder("Social", "#3fd99b");
    const fCrypto = await mkFolder("Crypto", "#e7b567");
    const fCreators = await mkFolder("Creators", "#c4a1ff");

    const mkTag = async (name, color) => (await iris.tags.create({ name, color })).id;
    const tWarm = await mkTag("Warmup", "#e7b567");
    const tVip = await mkTag("VIP", "#2dd4e8");
    const tEu = await mkTag("EU", "#3fd99b");

    const mkProxy = async (data) => (await iris.proxies.create(data)).id;
    const pDe = await mkProxy({
      label: "Frankfurt · Residential", type: "socks5", host: "de-fra.iris-exit.net", port: 1080,
      username: "iris_demo", password: "demo", country: "Germany", country_code: "DE", city: "Frankfurt",
      isp: "Iris Demo Fiber", connection_type: "residential", timezone: "Europe/Berlin"
    });
    const pFr = await mkProxy({
      label: "Paris · Fiber", type: "http", host: "fr-par.iris-exit.net", port: 8080,
      username: "iris_demo", password: "demo", country: "France", country_code: "FR", city: "Paris",
      isp: "Iris Demo Telecom", connection_type: "residential", timezone: "Europe/Paris"
    });
    const pUs = await mkProxy({
      label: "Ashburn · Datacenter", type: "socks5", host: "us-ash.iris-exit.net", port: 1080,
      username: "iris_demo", password: "demo", country: "United States", country_code: "US", city: "Ashburn",
      isp: "Iris Demo Cloud", connection_type: "hosting", timezone: "America/New_York"
    });
    const pGb = await mkProxy({
      label: "London · Mobile", type: "https", host: "gb-lon.iris-exit.net", port: 8443,
      username: "iris_demo", password: "demo", country: "United Kingdom", country_code: "GB", city: "London",
      isp: "Iris Demo Mobile", connection_type: "mobile", timezone: "Europe/London"
    });
    const pSg = await mkProxy({
      label: "Singapore · Residential", type: "socks5", host: "sg-sin.iris-exit.net", port: 1080,
      username: "iris_demo", password: "demo", country: "Singapore", country_code: "SG", city: "Singapore",
      isp: "Iris Demo Fiber", connection_type: "residential", timezone: "Asia/Singapore"
    });

    const geo = (country, city, timezone) => JSON.stringify({ country, city, timezone });
    const mkProfile = async (p) => {
      const created = await iris.profiles.create({
        name: p.name,
        note: p.note,
        folder_id: p.folder,
        fingerprint_mode: "preset",
        fingerprint_preset_id: p.preset,
        proxy_id: p.proxy,
        egress_mode: "proxy",
        expected_geo_json: geo(p.country, p.city, p.timezone),
        start_url: p.url,
        icon: p.icon
      });
      for (const tag of p.tags) await iris.profiles.addTag(created.id, tag);
      return created.id;
    };

    await mkProfile({ name: "Atelier Nord", note: "Berlin storefront · warmup complete", folder: fEcom, preset: pick("windows-11-chrome-131"), proxy: pDe, country: "Germany", city: "Berlin", timezone: "Europe/Berlin", url: "https://example.com", icon: "🛍️", tags: [tWarm, tEu] });
    await mkProfile({ name: "Maison Lumen", note: "Paris boutique · card testing", folder: fEcom, preset: pick("macos-sonoma-chrome"), proxy: pFr, country: "France", city: "Paris", timezone: "Europe/Paris", url: "https://example.com", icon: "🕯️", tags: [tWarm] });
    await mkProfile({ name: "Kite Supply Co.", note: "US marketplace seller", folder: fEcom, preset: pick("windows-11-chrome-131"), proxy: pUs, country: "United States", city: "Ashburn", timezone: "America/New_York", url: "https://example.com", icon: "🪁", tags: [tWarm] });
    await mkProfile({ name: "Northstar Tickets", note: "London events desk", folder: fSocial, preset: pick("windows-11-chrome-131"), proxy: pGb, country: "United Kingdom", city: "London", timezone: "Europe/London", url: "https://example.com", icon: "🎟️", tags: [tVip, tEu] });
    await mkProfile({ name: "Sable Crypto Desk", note: "Singapore · airdrop research", folder: fCrypto, preset: pick("macos-sonoma-chrome"), proxy: pSg, country: "Singapore", city: "Singapore", timezone: "Asia/Singapore", url: "https://example.com", icon: "◈", tags: [tVip] });
    await mkProfile({ name: "Mara · Studio", note: "Creator channel · US audience", folder: fCreators, preset: pick("windows-11-chrome-131"), proxy: pUs, country: "United States", city: "Ashburn", timezone: "America/New_York", url: "https://example.com", icon: "🎬", tags: [tWarm] });
    await mkProfile({ name: "Field Notes EU", note: "Research profile · Frankfurt", folder: fCreators, preset: pick("linux-ubuntu-chrome"), proxy: pDe, country: "Germany", city: "Frankfurt", timezone: "Europe/Berlin", url: "https://example.com", icon: "📓", tags: [tEu] });
    await mkProfile({ name: "Harbour Goods", note: "UK storefront · backup identity", folder: fEcom, preset: pick("windows-11-chrome-131"), proxy: pGb, country: "United Kingdom", city: "London", timezone: "Europe/London", url: "https://example.com", icon: "⚓", tags: [tWarm] });

    const tpl = async (name, note, icon, folder, proxy, tags, startUrls) => {
      await iris.templates.create({
        name, note, icon, folder_id: folder, fingerprint_mode: "random", proxy_ids_json: JSON.stringify([proxy]),
        tag_ids_json: JSON.stringify(tags), start_urls_json: JSON.stringify(startUrls), active: 0
      });
    };
    await tpl("Clean Windows", "Neutral Windows 11 identity for everyday browsing.", "🪟", fEcom, pUs, [tWarm], ["https://example.com"]);
    await tpl("US E-commerce", "Marketplace and checkout flow with a US exit.", "🛒", fEcom, pUs, [tWarm, tVip], ["https://example.com", "https://example.org"]);
    await tpl("Social Media", "Creator channels on a residential connection.", "💬", fSocial, pGb, [tWarm], ["https://example.com"]);
    await tpl("Crypto & Airdrops", "Isolated research profile for launchpads.", "◈", fCrypto, pSg, [tVip], ["https://example.com"]);

    return { skipped: false, presets: presets.length, names: presets.slice(0, 6).map((p) => `${p.id}:${p.name}`) };
  });
  console.log("seed", JSON.stringify(result));
}

(async () => {
  if (!fs.existsSync(INSTALLED)) {
    console.error("Installed IRIS Browser not found at", INSTALLED);
    process.exit(1);
  }
  fs.mkdirSync(OUT, { recursive: true });
  if (process.env.IRIS_CAPTURE_KEEP !== "1") fs.rmSync(CAPTURE_DATA, { recursive: true, force: true });

  let app;
  try {
    app = await electron.launch({
      executablePath: INSTALLED,
      args: [`--user-data-dir=${CAPTURE_DATA}`],
      env: { ...process.env, IRIS_DEV: "0" }
    });
    const win = await app.firstWindow();
    await win.waitForFunction(() => typeof window.iris !== "undefined", null, { timeout: 30000 });
    await sleep(1000);

    const userData = await app.evaluate(({ app: electronApp }) => electronApp.getPath("userData"));
    console.log("userData", userData);

    await win.evaluate(async () => {
      try {
        await window.iris.settings.setOnboardingCompleted(true);
      } catch {}
      try {
        await window.iris.settings.set({ theme: "dark" });
      } catch {}
      try {
        localStorage.setItem("iris.setting.theme", JSON.stringify("dark"));
      } catch {}
    });
    await app.evaluate(({ BrowserWindow }) => {
      const w = BrowserWindow.getAllWindows()[0];
      if (!w) return;
      w.unmaximize();
      w.setContentSize(1440, 900);
      w.center();
    });
    await win.reload();
    await win.waitForFunction(() => typeof window.iris !== "undefined", null, { timeout: 30000 });
    await sleep(1600);

    await seedDemoData(win);
    await win.reload();
    await win.waitForFunction(() => typeof window.iris !== "undefined", null, { timeout: 30000 });
    await sleep(2000);

    for (let i = 0; i < 4; i++) {
      const clicked = await clickText(win, /^(Get Started|Continue|Done|Skip|Finish)$/i);
      if (!clicked) break;
      await sleep(600);
    }

    await clickText(win, /^Profiles/);
    await shot(win, "app-profiles.png");

    await clickText(win, /^Proxies & VPN/);
    await shot(win, "app-proxies.png");

    await clickText(win, /^Templates/);
    await shot(win, "app-templates.png");

    await clickText(win, /^Team/);
    await shot(win, "app-team.png");

    await clickText(win, /^Action Log/);
    await shot(win, "app-log.png");

    await clickText(win, /^Settings/);
    await shot(win, "app-settings.png");

    await clickText(win, /^Profiles/);
    await sleep(700);
    const opened = await clickText(win, /Create Profile/i);
    if (opened) {
      await shot(win, "app-create-profile.png");
      await win.keyboard.press("Escape");
    }
    console.log("CAPTURE_OK");
  } catch (error) {
    console.error("CAPTURE_ERROR", error.stack || error.message);
    process.exitCode = 1;
  } finally {
    if (app) await Promise.race([app.close().catch(() => {}), sleep(5000)]);
    process.exit(process.exitCode || 0);
  }
})();
