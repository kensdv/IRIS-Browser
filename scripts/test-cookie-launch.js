/*
 * Launch one imported profile exactly like the app does and ask Facebook who
 * it thinks is logged in.
 *
 *   npx electron scripts/test-cookie-launch.js [profileId]
 */
const path = require("path");
const { app } = require("electron");

const root = path.join(__dirname, "..");
const { setUserDataPath } = require(path.join(root, "dist/main/db/index.js"));
const repositories = require(path.join(root, "dist/main/db/repositories/index.js"));
const { BrowserService } = require(path.join(root, "dist/main/browser/BrowserService.js"));
const CDP = require("chrome-remote-interface");

app.whenReady().then(async () => {
  setUserDataPath(path.join(process.env.APPDATA || "", "iris-browser"));

  let profileId = process.argv[2];
  if (!profileId || profileId === ".") {
    const platform = process.argv[3] || "facebook";
    const rows = repositories.profilesRepository
      .list()
      .filter((profile) => profile.icon === `social:${platform}`);
    const withCookies = rows.find((profile) => repositories.cookiesRepository.list(profile.id).length > 0);
    profileId = withCookies && withCookies.id;
  }
  if (!profileId) {
    console.error("No Facebook profile with cookies found.");
    app.quit();
    return;
  }

  const profile = repositories.profilesRepository.getById(profileId);
  const cookies = repositories.cookiesRepository.list(profileId);
  const cUser = cookies.find((cookie) => cookie.name === "c_user");
  const START = {
    "social:facebook": "https://www.facebook.com/me",
    "social:google": "https://myaccount.google.com/",
    "social:youtube": "https://www.youtube.com/",
    "social:tiktok": "https://www.tiktok.com/profile",
    "social:instagram": "https://www.instagram.com/"
  };
  const startUrl = START[profile.icon] || "https://example.com/";
  console.log(`profile ${profile.name} (${profileId}) cookies=${cookies.length} c_user=${cUser && cUser.value}`);

  const service = new BrowserService();
  const fingerprint = profile.fingerprint_json ? JSON.parse(profile.fingerprint_json) : undefined;
  let instance;
  try {
    instance = await service.launch(
      profileId,
      profile.fingerprint_mode || "random",
      undefined,
      fingerprint,
      startUrl
    );
    console.log(`launched pid=${instance.pid} port=${instance.port}`);

    await new Promise((resolve) => setTimeout(resolve, 9000));

    const client = await CDP({ port: instance.port });
    await client.Runtime.enable();
    const { result } = await client.Runtime.evaluate({
      expression: "({ url: location.href, text: document.body ? document.body.innerText.slice(0, 400) : '' })",
      returnByValue: true
    });
    console.log("page", JSON.stringify(result.value));
    const all = await client.Network.getAllCookies();
    console.log(
      "browser cookies",
      (all.cookies || []).length,
      "has c_user",
      (all.cookies || []).some((cookie) => cookie.name === "c_user")
    );
    await client.close();
  } catch (error) {
    console.error("FAILED", error && error.message ? error.message : error);
  } finally {
    if (instance) service.stop(profileId);
    setTimeout(() => app.quit(), 1500);
  }
});
