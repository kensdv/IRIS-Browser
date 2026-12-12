/* End-to-end engine verification for IRIS Browser.
 * Drives the real Electron app via Playwright, then talks to the launched
 * Chromium over CDP to prove fingerprint injection and cookie application.
 */
const { _electron: electron } = require("playwright");
const CDP = require("chrome-remote-interface");
const http = require("http");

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

async function waitForRunning(win, profileId, timeoutMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const inst = await win.evaluate((id) => window.iris.browser.getInstance(id), profileId);
    if (inst && inst.status === "running") return inst;
    await sleep(400);
  }
  return null;
}

(async () => {
  let app;
  const createdProfiles = [];
  let createdProxyId = null;
  try {
    app = await electron.launch({ args: ["."], env: { ...process.env, IRIS_DEV: "0" } });
    const win = await app.firstWindow();
    await win.waitForSelector("#root > *", { timeout: 20000 });
    await win.waitForFunction(() => typeof window.iris !== "undefined", null, { timeout: 20000 });
    pass("app shell renders", await win.title());

    try {
      await win.screenshot({ path: "phaseB-ui.png" });
      pass("ui screenshot", "phaseB-ui.png");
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

    // 1. Create a profile with a known preset.
    const profile = await win.evaluate(
      (id) => window.iris.profiles.create({ name: "E2E Engine Profile", fingerprint_mode: "preset", fingerprint_preset_id: id, start_url: "https://example.com" }),
      preset.id
    );
    createdProfiles.push(profile.id);
    pass("profile create", profile.id);

    // 2. Parse + import a cookie in Netscape format.
    const parsed = await win.evaluate(() =>
      window.iris.cookies.parseImport(
        "# Netscape HTTP Cookie File\n.example.com\tTRUE\t/\tTRUE\t1999999999\tiris_e2e\tok\n"
      )
    );
    const imported = await win.evaluate(
      (args) => window.iris.cookies.import(args.id, args.cookies, "overwrite"),
      { id: profile.id, cookies: parsed.cookies }
    );
    pass("cookie parse+import", `parsed=${parsed.cookies.length} added=${imported.added} updated=${imported.updated} failed=${imported.failed || 0}`);

    // 3. Launch the browser.
    const instance = await win.evaluate(
      (args) =>
        window.iris.browser.launch(
          args.id,
          "preset",
          args.presetId,
          undefined,
          "https://example.com",
          true,
          undefined
        ),
      { id: profile.id, presetId: preset.id }
    );
    const running = await waitForRunning(win, profile.id);
    if (!running) throw new Error("profile did not reach running state");
    pass("profile launch", `pid=${running.pid} port=${running.port}`);

    // 4. Connect over CDP, reload so the injected script runs, then read signals.
    let client;
    try {
      client = await CDP({ port: running.port, host: "127.0.0.1" });
      await client.Page.enable();
      await client.Runtime.enable();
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

      // Cookie presence in the browser profile (CDP, independent of page load).
      const cookies = await client.Network.getAllCookies();
      const cookie = cookies.cookies.find((c) => c.name === "iris_e2e");
      if (cookie && cookie.value === "ok") {
        pass("cookie applied to browser", `${cookie.domain}${cookie.path}`);
      } else {
        fail("cookie applied to browser", "iris_e2e not found");
      }
    } finally {
      if (client) await client.close().catch(() => {});
    }

    // 5. Local API.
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

    // 6. Egress pre-flight wiring (best effort; requires network).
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

    // 7. Proxy assignment + launch through a proxy.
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
    const proxyInst = await win.evaluate(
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

    // 8. Fingerprint verifier (headless Chrome + verifier.html).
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

    // 9. Stop + cleanup.
    await win.evaluate((id) => window.iris.browser.stop(id), profile.id);
    pass("profile stop", profile.id);

    for (const id of createdProfiles) {
      await win.evaluate((pid) => window.iris.profiles.purge(pid), id).catch(() => {});
    }
    if (createdProxyId) {
      await win.evaluate((id) => window.iris.proxies.delete(id), createdProxyId).catch(() => {});
    }
    pass("cleanup", "profiles purged, proxy removed");
  } catch (error) {
    fail("harness", error.stack || error.message);
  } finally {
    if (app) await app.close().catch(() => {});
  }

  const failed = results.filter((r) => !r.ok);
  console.log(`\nRESULT ${results.length - failed.length}/${results.length} checks passed`);
  if (failed.length) {
    console.log("FAILED CHECKS:");
    for (const f of failed) console.log(` - ${f.name}: ${f.detail}`);
  }
  process.exit(failed.length ? 1 : 0);
})();
