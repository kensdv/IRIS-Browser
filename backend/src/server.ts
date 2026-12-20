import { buildApp } from "./app";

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
