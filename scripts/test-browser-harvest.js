/*
 * Run with Electron so `app.getPath("userData")` and the native SQLite
 * modules match the real app:
 *
 *   npx electron scripts/test-browser-harvest.js "C:\path\to\IRIS-COOKIES.zip" [--dry] [--password SECRET]
 */
const path = require("path");
const { app } = require("electron");

const root = path.join(__dirname, "..");
const { setUserDataPath } = require(path.join(root, "dist/main/db/index.js"));
const { BrowserDataService } = require(path.join(root, "dist/main/browserData/browserDataService.js"));

const args = process.argv.slice(2).filter((arg) => arg !== ".");
const zipPath = args.find((arg) => !arg.startsWith("--"));
const dry = args.includes("--dry");
const password = (() => {
  const index = args.indexOf("--password");
  return index >= 0 ? args[index + 1] : undefined;
})();

if (!zipPath) {
  console.error("Give an IRIS harvest zip path.");
  process.exit(1);
}

app.whenReady().then(async () => {
  try {
    const userData = path.join(process.env.APPDATA || "", "iris-browser");
    // Running a script with `electron` uses Electron's own userData folder by
    // default; point it at the real app folder so chrome-data lands where the
    // app will look for it.
    app.setPath("userData", userData);
    setUserDataPath(userData);

    const service = new BrowserDataService();
    const catalog = await service.inspectZip(zipPath, password);
    console.log(
      "catalog",
      JSON.stringify(
        {
          zip: catalog.zipName,
          hostname: catalog.hostname,
          collectedAt: catalog.collectedAt,
          profiles: catalog.profiles.map((profile) => ({
            folder: profile.folder,
            browser: profile.browser,
            profile: profile.profile,
            cookies: profile.cookies,
            history: profile.history,
            bookmarks: profile.bookmarks,
            extensions: profile.extensions,
            hasData: profile.hasData
          }))
        },
        null,
        2
      )
    );

    if (dry) {
      app.quit();
      return;
    }

    const result = await service.importAllFromZip({ zipPath, password });
    console.log(
      "result",
      JSON.stringify(
        {
          groupName: result.groupName,
          created: result.profiles.map((profile) => ({
            id: profile.profileId,
            name: profile.name,
            folder: profile.folder,
            cookies: profile.imported.cookiesAdded,
            history: profile.imported.history,
            bookmarks: profile.imported.bookmarks,
            extensions: profile.imported.extensionsImported,
            files: profile.imported.filesCopied,
            warnings: profile.imported.warnings
          })),
          warnings: result.warnings
        },
        null,
        2
      )
    );
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
  } finally {
    app.quit();
  }
});
