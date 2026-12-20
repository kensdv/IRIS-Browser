import fs from "fs";
import path from "path";
import { buildApp } from "./app";

// Load backend/.env (or repo .env) when present; environment variables still win.
for (const envPath of [
  path.resolve(__dirname, "..", "backend", ".env"),
  path.resolve(__dirname, "..", ".env")
]) {
  try {
    if (fs.existsSync(envPath) && typeof (process as any).loadEnvFile === "function") {
      (process as any).loadEnvFile(envPath);
      break;
    }
  } catch {
    // Ignore malformed .env; process env remains the source of truth.
  }
}

async function main() {
  const { app, deps } = await buildApp();
  try {
    await app.listen({ host: deps.config.host, port: deps.config.port });
    console.log(
      `[IRIS backend] listening on http://${deps.config.host}:${deps.config.port} · store=${deps.store.kind}` +
        (deps.store.kind === "mongodb" ? ` (${deps.config.mongoDb})` : ` (${deps.config.dataFile})`)
    );
  } catch (error) {
    console.error("[IRIS backend] failed to start:", error);
    process.exit(1);
  }

  const shutdown = async () => {
    try {
      await app.close();
      await deps.store.close();
    } finally {
      process.exit(0);
    }
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
