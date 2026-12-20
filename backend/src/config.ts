import path from "path";

export interface BackendConfig {
  host: string;
  port: number;
  mongoUri: string | null;
  mongoDb: string;
  dataFile: string;
  storageDir: string;
  tokenSecret: string;
  botSecret: string;
  paymentSecret: string;
  telegramBotToken: string | null;
  publicUrl: string;
  encryptionKey: string;
  sessionDays: number;
  activeWindowMs: number;
}

export function loadConfig(): BackendConfig {
  const root =
    path.basename(__dirname) === "src"
      ? path.resolve(__dirname, "..", "..")
      : path.resolve(__dirname, "..");
  return {
    host: process.env.HOST || "0.0.0.0",
    port: Number(process.env.PORT || 8787),
    mongoUri: (process.env.MONGODB_URI || process.env.IRIS_MONGODB_URI || "").trim() || null,
    mongoDb: process.env.MONGODB_DB || process.env.IRIS_MONGODB_DB || "iris_browser",
    dataFile: process.env.BACKEND_DATA_FILE || path.join(root, "backend", "data", "db.json"),
    storageDir: process.env.STORAGE_DIR || path.join(root, "backend", "data", "uploads"),
    tokenSecret: process.env.IRIS_BACKEND_SECRET || "change-me-in-production",
    botSecret: process.env.IRIS_BOT_SECRET || process.env.IRIS_BACKEND_SECRET || "iris-bot-secret",
    paymentSecret: process.env.PAYMENT_WEBHOOK_SECRET || process.env.IRIS_BOT_SECRET || "iris-payment-secret",
    telegramBotToken: process.env.TELEGRAM_BOT_TOKEN || null,
    publicUrl: (process.env.PUBLIC_URL || "").replace(/\/$/, ""),
    encryptionKey: process.env.IRIS_ENCRYPTION_KEY || process.env.IRIS_BACKEND_SECRET || "iris-local-encryption-key",
    sessionDays: Number(process.env.SESSION_DAYS || 30),
    activeWindowMs: Number(process.env.ACTIVE_WINDOW_MS || 120_000)
  };
}
