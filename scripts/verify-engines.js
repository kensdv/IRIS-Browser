/* End-to-end verification for IRIS Browser.
 * Drives the real Electron app via Playwright, then talks to the launched
 * Chromium over CDP to prove fingerprint injection, cookie application,
 * extension loading, the default landing page, and window branding.
 */
const { _electron: electron } = require("playwright");
const CDP = require("chrome-remote-interface");
const http = require("http");
const path = require("path");
const fs = require("fs");
const { execFileSync } = require("child_process");

const shotDir = path.resolve("ui-shots");
fs.mkdirSync(shotDir, { recursive: true });

const results = [];
function pass(name, detail) {
  results.push({ name, ok: true, detail });
  console.log(`PASS ${name}${detail ? ` :: ${detail}` : ""}`);
}
function fail(name, detail) {
  results.push({ name, ok: false, detail });
  console.log(`FAIL ${name}${detail ? ` :: ${detail}` : ""}`);
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function apiGet(port, token, path) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      { host: "127.0.0.1", port, path, method: "GET", headers: { Authorization: `Bearer ${token}` } },
      (res) => {
        let body = "";
        res.on("data", (c) => (body += c));
        res.on("end", () => resolve({ status: res.statusCode, body }));
      }
    );
    req.on("error", reject);
    req.setTimeout(5000, () => req.destroy(new Error("API timeout")));
    req.end();
  });
}

function getJson(port, requestPath) {
  return new Promise((resolve, reject) => {
    http
      .get({ host: "127.0.0.1", port, path: requestPath, timeout: 4000 }, (res) => {
        let body = "";
        res.on("data", (chunk) => (body += chunk));
        res.on("end", () => {
          try {
            resolve(JSON.parse(body));
          } catch (error) {
            reject(error);
          }
        });
      })
      .on("error", reject);
  });
}

async function waitForRunning(win, profileId, timeoutMs = 25000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const inst = await win.evaluate((id) => window.iris.browser.getInstance(id), profileId);
    if (inst && inst.status === "running") return inst;
    await sleep(400);
  }
  return null;
}

function profileDataDir(profileId) {
  return path.join(process.env.APPDATA || "", "iris-browser", "profiles", profileId, "chrome-data");
}

/** Ask Windows for the window icon (WM_GETICON) of the browser that owns this profile. */
function readWindowIcon(userDataDir, pngPath) {
  const dir = userDataDir.replace(/'/g, "''");
  const png = pngPath.replace(/\\/g, "\\\\").replace(/'/g, "''");
  const script = `
Add-Type -AssemblyName System.Drawing
$dir = '${dir}'
$target = $null
foreach ($proc in Get-Process) {
  if ($proc.MainWindowHandle -eq 0) { continue }
  $cmd = (Get-CimInstance Win32_Process -Filter "ProcessId=$($proc.Id)" -ErrorAction SilentlyContinue).CommandLine
  if ($cmd -and $cmd.Contains($dir)) { $target = $proc; break }
}
if (-not $target) { 'NO_WINDOW'; exit 1 }
$code = @'
using System;
using System.Runtime.InteropServices;
public class IrisProbeIcon {
  [DllImport("user32.dll")] public static extern IntPtr SendMessage(IntPtr h, int m, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] public static extern IntPtr GetClassLongPtr(IntPtr h, int n);
}
'@
Add-Type -TypeDefinition $code
$window = [IrisProbeIcon]::SendMessage($target.MainWindowHandle, 0x7F, [IntPtr]1, [IntPtr]0)
$class = [IrisProbeIcon]::GetClassLongPtr($target.MainWindowHandle, -14)
"PID=$($target.Id) WND=$window CLASS=$class TITLE=$($target.MainWindowTitle)"
if ($window -ne 0) {
  $icon = [System.Drawing.Icon]::FromHandle($window)
  $icon.ToBitmap().Save('${png}', [System.Drawing.Imaging.ImageFormat]::Png)
}
`;
  return execFileSync("powershell.exe", ["-NoProfile", "-Command", script], {
    encoding: "utf8",
    timeout: 30000
  }).trim();
}

(async () => {
  let app;
  const createdProfiles = [];
  let createdProxyId = null;
  let createdExtensionId = null;
  try {
    app = await electron.launch({ args: ["."], env: { ...process.env, IRIS_DEV: "0" } });
    const win = await app.firstWindow();
    await win.waitForSelector("#root > *", { timeout: 20000 });
    await win.waitForFunction(() => typeof window.iris !== "undefined", null, { timeout: 20000 });
    pass("app shell renders", await win.title());

    try {
      await win.screenshot({ path: path.join(shotDir, "dashboard.png") });
      pass("ui screenshot", "ui-shots/dashboard.png");
    } catch (e) {
      fail("ui screenshot", e.message);
    }

    const presets = await win.evaluate(() => window.iris.fingerprint.getPresets());
    if (!presets || presets.length === 0) throw new Error("no fingerprint presets");
    const preset = presets[0];
    pass("fingerprint presets", `${presets.length} presets, using ${preset.id}`);

    const expected = await win.evaluate(
      (id) => window.iris.fingerprint.generate("preset", id),
      preset.id
    );
    pass("fingerprint generation", `${expected.userAgent.slice(0, 42)}...`);

    // 1. Create a profile with no start URL so it must open the IRIS landing page.
    const profile = await win.evaluate(
      (id) =>
        window.iris.profiles.create({
          name: "E2E Engine Profile",
          icon: "🧪",
          fingerprint_mode: "preset",
          fingerprint_preset_id: id
        }),
      preset.id
    );
    createdProfiles.push(profile.id);
    pass("profile create", `${profile.id} start_url=${profile.start_url}`);

    // 2. Install the probe extension and attach it to the profile.
    const fixture = path.resolve("tests", "fixtures", "probe-extension");
    const extension = await win.evaluate(
      (source) =>
        window.iris.extensions.create({
          name: "IRIS Probe Extension",
          source: "folder",
          path: source,
          auto_update: 0
        }),
      fixture
    );
    createdExtensionId = extension.id;
    await win.evaluate(
      (args) => window.iris.extensions.setAssignments(args.profileId, [args.extensionId]),
      { profileId: profile.id, extensionId: extension.id }
    );
    pass("extension install", `${extension.id} <- ${fixture}`);

    // 3. Import a leading-dot cookie with a seconds expiry, as EditThisCookie does.
    const parsed = await win.evaluate(() =>
      window.iris.cookies.parseImport(
        JSON.stringify([
          {
            domain: ".example.com",
            name: "iris_e2e",
            value: "ok",
            path: "/",
            expirationDate: Math.floor(Date.now() / 1000) + 86400,
            httpOnly: false,
            secure: true,
            sameSite: "lax"
          }
        ])
      )
    );
    const cookie = parsed.cookies[0];
    if (cookie && cookie.domain === ".example.com" && cookie.expires > Date.now()) {
      pass("cookie normalization", `domain=${cookie.domain} expires=${cookie.expires}`);
    } else {
      fail("cookie normalization", JSON.stringify(cookie));
    }
    const imported = await win.evaluate(
      (args) => window.iris.cookies.import(args.id, args.cookies, "overwrite"),
      { id: profile.id, cookies: parsed.cookies }
    );
    pass(
      "cookie parse+import",
      `parsed=${parsed.cookies.length} added=${imported.added} updated=${imported.updated} failed=${imported.failed || 0}`
    );

    // 4. Launch. No start URL -> IRIS landing page, then we navigate to the probe page.
    const instance = await win.evaluate(
      (args) =>
        window.iris.browser.launch(
          args.id,
          "preset",
          args.presetId,
          undefined,
          undefined,
          true,
          undefined
        ),
      { id: profile.id, presetId: preset.id }
    );
    const running = await waitForRunning(win, profile.id);
    if (!running) throw new Error("profile did not reach running state");
    pass("profile launch", `pid=${running.pid} port=${running.port}`);

    // 5. Landing page, extension, cookies, and fingerprint over CDP.
    let client;
    try {
      await sleep(2500);
      const targets = await getJson(running.port, "/json/list");
      const pages = targets.filter((target) => target.type === "page");
      const landingTarget = pages.find((target) => target.url.startsWith("file://"));
      if (landingTarget) {
        pass("default landing page target", landingTarget.url);
      } else {
        fail("default landing page target", pages.map((target) => target.url).join(", "));
      }

      const targetId = landingTarget ? landingTarget.id : pages[0].id;
      client = await CDP({ port: running.port, host: "127.0.0.1", target: targetId });
      await client.Page.enable();
      await client.Runtime.enable();
      await client.Network.enable();

      const commandLine = await client.Browser.getBrowserCommandLine().catch(() => null);
      const browserArgs = (commandLine && commandLine.arguments) || [];
      const automationFlag = browserArgs.find(
        (arg) => arg === "--enable-automation" || arg.startsWith("--disable-blink-features")
      );
      if (automationFlag) {
        fail("no automation banner flags", automationFlag);
      } else {
        pass("no automation banner flags", "no --enable-automation / --disable-blink-features");
      }

      if (landingTarget) {
        const landing = await client.Runtime.evaluate({
          expression: `({
            title: document.title,
            heading: (document.querySelector("h1") || {}).textContent || "",
            favicon: (document.querySelector('link[rel="icon"]') || {}).href || "",
            hasCard: !!document.querySelector(".card"),
            hasSearch: !!document.querySelector('form.search input'),
            bodyBg: getComputedStyle(document.body).backgroundColor
          })`,
          returnByValue: true
        });
        const value = landing.result.value;
        const landingOk =
          value.title.includes("IRIS Browser") &&
          value.heading.includes("IRIS Browser") &&
          value.favicon.startsWith("data:image/") &&
          value.hasCard &&
          value.hasSearch;
        if (landingOk) {
          pass("default landing page", `${value.title} / ${value.bodyBg}`);
        } else {
          fail("default landing page", JSON.stringify(value));
        }
        try {
          const shot = await client.Page.captureScreenshot({ format: "png" });
          fs.writeFileSync(path.join(shotDir, "landing.png"), Buffer.from(shot.data, "base64"));
        } catch {}
      }

      await client.Page.navigate({ url: "https://example.com/" });
      await sleep(2500);

      const pageInfo = await client.Runtime.evaluate({
        expression: `({
          title: document.title,
          marker: document.documentElement.getAttribute("data-iris-extension"),
          cookie: document.cookie,
          webdriver: navigator.webdriver,
          href: location.href
        })`,
        returnByValue: true
      });
      const page = pageInfo.result.value;
      if (page.marker === "loaded") {
        pass("extension content script", `marker=${page.marker} on ${page.href}`);
      } else {
        fail("extension content script", JSON.stringify(page));
      }
      if (page.cookie.includes("iris_e2e=ok")) {
        pass("cookie visible to page", page.cookie);
      } else {
        fail("cookie visible to page", page.cookie || "(empty)");
      }
      if (page.webdriver === false) {
        pass("navigator.webdriver hidden", "false");
      } else {
        fail("navigator.webdriver hidden", String(page.webdriver));
      }

      const allCookies = await client.Network.getAllCookies();
      const applied = allCookies.cookies.find((c) => c.name === "iris_e2e");
      if (applied && applied.value === "ok" && applied.domain === ".example.com" && applied.expires * 1000 > Date.now()) {
        pass("cookie applied to browser", `${applied.domain}${applied.path} expires=${applied.expires}`);
      } else {
        fail("cookie applied to browser", JSON.stringify(applied || null));
      }

      await client.Page.reload({ ignoreCache: true });
      await sleep(1500);
      const evalRes = await client.Runtime.evaluate({
        expression: `JSON.stringify({
          userAgent: navigator.userAgent,
          platform: navigator.platform,
          language: navigator.language,
          hardwareConcurrency: navigator.hardwareConcurrency,
          screenWidth: screen.width,
          screenHeight: screen.height
        })`,
        returnByValue: true
      });
      const actual = JSON.parse(evalRes.result.value);
      const uaOk = actual.userAgent === expected.userAgent;
      const platformOk = actual.platform === expected.platform;
      const langOk = actual.language === expected.language;
      if (uaOk && platformOk && langOk) {
        pass("fingerprint injection", `UA/platform/language match preset (${actual.platform})`);
      } else {
        fail(
          "fingerprint injection",
          `ua=${uaOk} platform=${platformOk} language=${langOk}\n  expectedUA=${expected.userAgent}\n  actualUA=${actual.userAgent}`
        );
      }
    } finally {
      if (client) await client.close().catch(() => {});
    }

    // 6. Window icon: the profile-tagged ICO must be set on the browser window.
    try {
      await sleep(3500);
      const output = readWindowIcon(
        profileDataDir(profile.id),
        path.join(shotDir, "window-icon.png")
      );
      if (/WND=(\d+)/.test(output) && !/WND=0\b/.test(output)) {
        pass("profile window icon", output);
      } else {
        fail("profile window icon", output);
      }
    } catch (error) {
      fail("profile window icon", error.message);
    }

    // 7. Local API.
    const api = await win.evaluate(async () => ({
      token: await window.iris.api.getToken(),
      port: await window.iris.api.getPort(),
      enabled: await window.iris.api.isEnabled()
    }));
    if (!api.enabled) {
      fail("local API", "disabled in settings");
    } else {
      const res = await apiGet(api.port, api.token, "/api/v1/status");
      if (res.status === 200 && res.body.includes('"status":"running"')) {
        pass("local API", `GET /api/v1/status -> ${res.status}`);
      } else {
        fail("local API", `status=${res.status} body=${res.body.slice(0, 80)}`);
      }
      const list = await apiGet(api.port, api.token, "/api/v1/profiles");
      if (list.status === 200 && list.body.includes(profile.id)) {
        pass("local API profile list", "created profile visible");
      } else {
        fail("local API profile list", `status=${list.status}`);
      }
    }

    // 8. Egress pre-flight wiring (best effort; requires network).
    try {
      const egress = await win.evaluate(() => window.iris.egress.getCurrent());
      if (egress && egress.egress && egress.egress.ip) {
        pass("egress lookup", `${egress.egress.country}/${egress.egress.city} ${egress.egress.ipType}`);
      } else {
        fail("egress lookup", JSON.stringify(egress));
      }
    } catch (e) {
      fail("egress lookup", e.message);
    }

    // 9. Proxy assignment + launch through a proxy.
    const proxy = await win.evaluate(() =>
      window.iris.proxies.create({ label: "E2E Dead Proxy", type: "http", host: "127.0.0.1", port: 9 })
    );
    createdProxyId = proxy.id;
    const proxyProfile = await win.evaluate(
      (args) =>
        window.iris.profiles.create({
          name: "E2E Proxy Profile",
          fingerprint_mode: "random",
          proxy_id: args.proxyId,
          start_url: "about:blank"
        }),
      { proxyId: proxy.id }
    );
    createdProfiles.push(proxyProfile.id);
    await win.evaluate(
      (args) => window.iris.browser.launch(args.id, "random", undefined, undefined, "about:blank", true, args.proxyId),
      { id: proxyProfile.id, proxyId: proxy.id }
    );
    const proxyRunning = await waitForRunning(win, proxyProfile.id);
    if (proxyRunning) {
      pass("proxy assignment + launch", `pid=${proxyRunning.pid} port=${proxyRunning.port}`);
      await win.evaluate((id) => window.iris.browser.stop(id), proxyProfile.id);
    } else {
      fail("proxy assignment + launch", "did not reach running state");
    }

    // 10. Fingerprint verifier (headless Chrome + verifier.html).
    try {
      const report = await win.evaluate(
        (args) => window.iris.fingerprint.verify("preset", args.presetId, undefined, true),
        { presetId: preset.id }
      );
      if (report && typeof report.score === "number") {
        pass("fingerprint verifier", `score=${report.score} checks=${(report.results || []).length}`);
      } else {
        fail("fingerprint verifier", JSON.stringify(report).slice(0, 120));
      }
    } catch (e) {
      fail("fingerprint verifier", e.message);
    }

    // 11. Stop + cleanup.
    await win.evaluate((id) => window.iris.browser.stop(id), profile.id);
    pass("profile stop", profile.id);

    if (createdExtensionId) {
      await win.evaluate((id) => window.iris.extensions.delete(id), createdExtensionId).catch(() => {});
    }
    for (const id of createdProfiles) {
      await win.evaluate((pid) => window.iris.profiles.purge(pid), id).catch(() => {});
    }
    if (createdProxyId) {
      await win.evaluate((id) => window.iris.proxies.delete(id), createdProxyId).catch(() => {});
    }
    pass("cleanup", "profiles purged, extension removed, proxy removed");
  } catch (error) {
    fail("harness", error.stack || error.message);
  } finally {
    if (app) {
      await Promise.race([app.close().catch(() => {}), sleep(8000)]);
    }
  }

  const failed = results.filter((r) => !r.ok);
  console.log(`\nRESULT ${results.length - failed.length}/${results.length} checks passed`);
  if (failed.length) {
    console.log("FAILED CHECKS:");
    for (const f of failed) console.log(` - ${f.name}: ${f.detail}`);
  }
  process.exit(failed.length ? 1 : 0);
})();
