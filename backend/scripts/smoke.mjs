// End-to-end backend smoke test using the JSON fallback store.
// Run: node backend/scripts/smoke.mjs (after npm run backend:build)
import { spawn } from "child_process";
import crypto from "crypto";
import fs from "fs";
import os from "os";
import path from "path";

const root = path.resolve(import.meta.dirname, "..", "..");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "iris-backend-smoke-"));
const port = 18000 + Math.floor(Math.random() * 1000);
const base = `http://127.0.0.1:${port}`;
const env = {
  ...process.env,
  PORT: String(port),
  HOST: "127.0.0.1",
  BACKEND_DATA_FILE: path.join(tmp, "db.json"),
  STORAGE_DIR: path.join(tmp, "uploads"),
  IRIS_BACKEND_SECRET: "smoke-secret",
  IRIS_BOT_SECRET: "smoke-bot",
  PAYMENT_WEBHOOK_SECRET: "smoke-pay",
  PUBLIC_URL: base,
  TELEGRAM_ADMIN_CHAT_IDS: "5566959029",
  TELEGRAM_BOT_TOKEN: "",
  MONGODB_URI: process.env.SMOKE_MONGODB_URI || "",
  MONGODB_DB: process.env.SMOKE_MONGODB_DB || "iris_browser_smoke"
};

const server = spawn(process.execPath, [path.join(root, "dist-backend", "server.js")], {
  cwd: root,
  env,
  stdio: ["ignore", "pipe", "pipe"]
});
let serverOut = "";
server.stdout.on("data", (d) => (serverOut += d.toString()));
server.stderr.on("data", (d) => (serverOut += d.toString()));

async function waitHealth() {
  for (let i = 0; i < 200; i++) {
    try {
      const res = await fetch(`${base}/health`);
      if (res.ok) return await res.json();
    } catch {}
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error("server did not start: " + serverOut);
}

let failures = 0;
function check(name, condition, detail) {
  if (condition) console.log("  PASS", name);
  else {
    failures++;
    console.log("  FAIL", name, detail || "");
  }
}

async function api(method, url, body, token, headers = {}) {
  const res = await fetch(`${base}${url}`, {
    method,
    headers: {
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers
    },
    body: body !== undefined ? JSON.stringify(body) : undefined
  });
  let json = null;
  try {
    json = await res.json();
  } catch {}
  return { status: res.status, json };
}

function base32Decode(input) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const clean = input.toUpperCase().replace(/=+$/g, "").replace(/[^A-Z2-7]/g, "");
  let bits = 0;
  let value = 0;
  const bytes = [];
  for (const char of clean) {
    const idx = alphabet.indexOf(char);
    if (idx < 0) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

function totp(secret) {
  const key = base32Decode(secret);
  const counter = Math.floor(Date.now() / 30000);
  const buf = Buffer.alloc(8);
  buf.writeUInt32BE(Math.floor(counter / 0x100000000), 0);
  buf.writeUInt32BE(counter >>> 0, 4);
  const hmac = crypto.createHmac("sha1", key).update(buf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binary =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  return String(binary % 1000000).padStart(6, "0");
}

try {
  const health = await waitHealth();
  console.log("health", health);
  check("health ok", health.ok === true);

  const email = `romeo+${Date.now()}@irisbrowser.vip`;
  const signup = await api("POST", "/v1/auth/signup", {
    email,
    password: "IrisDemo2026!",
    name: "Romeo Alvarez",
    workspace: "Romeo Studio",
    device: { deviceId: "device-A", hostname: "ROMEO-PC", platform: "win32 x64", appVersion: "0.1.27" }
  });
  check("signup", signup.status === 200 && signup.json?.ok === true, JSON.stringify(signup));
  const token = signup.json.session.token;
  const licenseKey = signup.json.licenseKey;
  check("license key format", /^IRIS-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(licenseKey || ""), licenseKey);

  const secondDevice = await api("POST", "/v1/auth/license-login", {
    licenseKey,
    device: { deviceId: "device-B", hostname: "ROMEO-LAPTOP", platform: "win32 x64", appVersion: "0.1.27" }
  });
  check("single-instance blocks second device", secondDevice.status === 409 && /already active/i.test(secondDevice.json?.error || ""), JSON.stringify(secondDevice));

  const sameDevice = await api("POST", "/v1/auth/license-login", {
    licenseKey,
    device: { deviceId: "device-A", hostname: "ROMEO-PC", platform: "win32 x64", appVersion: "0.1.27" }
  });
  check("same device license login", sameDevice.status === 200 && sameDevice.json?.ok === true, JSON.stringify(sameDevice));

  const me = await api("GET", "/v1/auth/me", undefined, token);
  check("me", me.status === 200 && me.json?.user?.email === email, JSON.stringify(me));

  const beat = await api("POST", "/v1/auth/heartbeat", {}, token);
  check("heartbeat", beat.status === 200 && beat.json?.valid === true, JSON.stringify(beat));

  const devices = await api("GET", "/v1/devices", undefined, token);
  check("devices list", devices.status === 200 && devices.json.devices.length >= 1, JSON.stringify(devices));

  // 2FA
  const setup = await api("POST", "/v1/auth/2fa/setup", {}, token);
  check("2fa setup", setup.status === 200 && setup.json.secret?.length >= 16, JSON.stringify(setup));
  const secret = setup.json.secret;
  const enabled = await api("POST", "/v1/auth/2fa/enable", { code: totp(secret) }, token);
  check("2fa enable", enabled.status === 200 && enabled.json.ok === true, JSON.stringify(enabled));
  await api("POST", "/v1/auth/logout", {}, token);
  const need2fa = await api("POST", "/v1/auth/license-login", {
    licenseKey,
    device: { deviceId: "device-A", hostname: "ROMEO-PC", platform: "win32 x64" }
  });
  check("license login requires 2fa", need2fa.status === 401 && need2fa.json?.requires2fa === true, JSON.stringify(need2fa));
  const with2fa = await api("POST", "/v1/auth/license-login", {
    licenseKey,
    totpCode: totp(secret),
    device: { deviceId: "device-A", hostname: "ROMEO-PC", platform: "win32 x64" }
  });
  check("license login with 2fa", with2fa.status === 200 && with2fa.json?.ok === true, JSON.stringify(with2fa));
  const token2 = with2fa.json.session.token;
  const disabled = await api("POST", "/v1/auth/2fa/disable", { code: totp(secret) }, token2);
  check("2fa disable", disabled.status === 200 && disabled.json.ok === true, JSON.stringify(disabled));

  // Workspace resources
  const folder = await api("POST", "/v1/folders", { name: "Facebook", color: "#00A67E" }, token2);
  check("create folder", folder.status === 200 && folder.json.item?._id, JSON.stringify(folder));
  const tag = await api("POST", "/v1/tags", { name: "new account", color: "#0EA5E9" }, token2);
  check("create tag", tag.status === 200 && tag.json.item?._id, JSON.stringify(tag));
  const proxy = await api("POST", "/v1/proxies", {
    label: "US Residential",
    type: "socks5",
    host: "127.0.0.1",
    port: 1080,
    username: "u",
    password: "p@ss",
    country_code: "US"
  }, token2);
  check("create proxy + password", proxy.status === 200 && proxy.json.item?.password === "p@ss", JSON.stringify(proxy));
  const proxyList = await api("GET", "/v1/proxies", undefined, token2);
  check("proxy decrypt on list", proxyList.status === 200 && proxyList.json.proxies?.[0]?.password === "p@ss", JSON.stringify(proxyList));

  const profile = await api("POST", "/v1/profiles", {
    name: "Facebook John",
    folderId: folder.json.item._id,
    tagIds: [tag.json.item._id],
    proxyId: proxy.json.item._id,
    startUrl: "https://facebook.com",
    fingerprintMode: "preset"
  }, token2);
  check("create profile", profile.status === 200 && profile.json.profile?._id, JSON.stringify(profile));
  const profileId = profile.json.profile._id;

  const patched = await api("PATCH", `/v1/profiles/${profileId}`, { note: "Main ad account" }, token2);
  check("update profile", patched.status === 200 && patched.json.profile?.note === "Main ad account", JSON.stringify(patched));
  const list = await api("GET", "/v1/profiles?q=Facebook", undefined, token2);
  check("list/search profiles", list.status === 200 && list.json.profiles?.length === 1, JSON.stringify(list));

  // Archive upload/download via signed URL
  const archive = await api("POST", `/v1/profiles/${profileId}/archive`, { size: 11, contentType: "application/zip" }, token2);
  check("presign upload", archive.status === 200 && archive.json.uploadUrl, JSON.stringify(archive));
  const putRes = await fetch(archive.json.uploadUrl, {
    method: "PUT",
    headers: { "Content-Type": "application/zip" },
    body: Buffer.from("hello-iris!")
  });
  check("upload archive", putRes.ok, String(putRes.status));
  const download = await api("GET", `/v1/profiles/${profileId}/archive`, undefined, token2);
  check("presign download", download.status === 200 && download.json.downloadUrl, JSON.stringify(download));
  const getRes = await fetch(download.json.downloadUrl);
  const got = Buffer.from(await getRes.arrayBuffer()).toString();
  check("download archive", getRes.ok && got === "hello-iris!", got);

  // Share link
  const share = await api("POST", `/v1/profiles/${profileId}/share`, { email: "va@example.com", role: "run" }, token2);
  check("share profile", share.status === 200 && share.json.token, JSON.stringify(share));
  const acceptShare = await api("POST", "/v1/shares/accept", { token: share.json.token });
  check("accept share", acceptShare.status === 200 && acceptShare.json.profile?.name === "Facebook John", JSON.stringify(acceptShare));

  // Team invite
  const invite = await api("POST", "/v1/team/invite", { email: "va@example.com", role: "member" }, token2);
  check("team invite", invite.status === 200 && invite.json.token, JSON.stringify(invite));
  const acceptInvite = await api("POST", "/v1/team/accept", { token: invite.json.token });
  check("team accept", acceptInvite.status === 200 && acceptInvite.json.member?.status === "active", JSON.stringify(acceptInvite));

  // Bot issue + payment webhook
  const botIssue = await api("POST", "/v1/licenses/issue", { email: "buyer@example.com", plan: "pro", paymentId: "pay-1" }, undefined, { "x-bot-secret": "smoke-bot" });
  check("bot issue license", botIssue.status === 200 && botIssue.json.licenseKey, JSON.stringify(botIssue));
  const botIssueAgain = await api("POST", "/v1/licenses/issue", { email: "buyer@example.com", plan: "pro", paymentId: "pay-1" }, undefined, { "x-bot-secret": "smoke-bot" });
  check("bot issue idempotent", botIssueAgain.json?.existing === true && botIssueAgain.json?.licenseKey === botIssue.json.licenseKey, JSON.stringify(botIssueAgain));

  const payment = await api("POST", "/v1/payments/webhook", {
    provider: "telegram",
    providerPaymentId: "tg-charge-1",
    email: "buyer2@example.com",
    name: "Buyer Two",
    amount: 100,
    currency: "USD",
    plan: "standard",
    status: "paid"
  }, undefined, { "x-webhook-secret": "smoke-pay" });
  check("payment webhook issues license", payment.status === 200 && /^IRIS-/.test(payment.json.licenseKey || ""), JSON.stringify(payment));
  const paymentAgain = await api("POST", "/v1/payments/webhook", {
    provider: "telegram",
    providerPaymentId: "tg-charge-1",
    email: "buyer2@example.com",
    amount: 100,
    currency: "USD",
    plan: "standard",
    status: "paid"
  }, undefined, { "x-webhook-secret": "smoke-pay" });
  check("payment webhook idempotent", paymentAgain.json?.idempotent === true, JSON.stringify(paymentAgain));

  // Telegram webhook successful_payment
  const tg = await api("POST", "/v1/bot/telegram/webhook", {
    update_id: 1,
    message: {
      message_id: 10,
      chat: { id: 12345 },
      from: { id: 12345, first_name: "Romeo" },
      successful_payment: {
        currency: "USD",
        total_amount: 10000,
        invoice_payload: JSON.stringify({ email: "romeo@example.com", plan: "standard" }),
        telegram_payment_charge_id: "tg-bot-charge-1"
      }
    }
  });
  check("telegram successful_payment issues license", tg.status === 200 && /^IRIS-/.test(tg.json.licenseKey || ""), JSON.stringify(tg));

  // Commerce: plans, purchases, payment manager
  const plans = await api("GET", "/v1/plans");
  check("plans seeded", plans.status === 200 && plans.json.plans?.length >= 3 && plans.json.plans.some((p) => p.id === "standard"), JSON.stringify(plans));
  const purchase = await api("POST", "/v1/purchases", { planId: "standard", email: "buyer3@example.com", name: "Buyer Three" }, token2);
  check("create purchase", purchase.status === 200 && purchase.json.purchase?.status === "pending", JSON.stringify(purchase));
  const purchaseId = purchase.json.purchase.id;
  const fulfilled = await api("POST", `/v1/purchases/${purchaseId}/fulfill`, { providerPaymentId: "api-fulfill-1" }, undefined, { "x-bot-secret": "smoke-bot" });
  check("fulfill purchase", fulfilled.status === 200 && /^IRIS-/.test(fulfilled.json.licenseKey || "") && fulfilled.json.purchase?.status === "fulfilled", JSON.stringify(fulfilled));
  const fulfilledAgain = await api("POST", `/v1/purchases/${purchaseId}/fulfill`, {}, undefined, { "x-bot-secret": "smoke-bot" });
  check("fulfill idempotent", fulfilledAgain.status === 200 && fulfilledAgain.json.alreadyFulfilled === true && fulfilledAgain.json.licenseKey === fulfilled.json.licenseKey, JSON.stringify(fulfilledAgain));
  const summary = await api("GET", "/v1/payments/summary", undefined, undefined, { "x-bot-secret": "smoke-bot" });
  check("payments summary", summary.status === 200 && summary.json.summary?.paid >= 1, JSON.stringify(summary));

  // Bot purchase flow
  const botStart = await api("POST", "/v1/bot/telegram/webhook", { update_id: 100, message: { message_id: 100, chat: { id: 5566959029 }, from: { id: 5566959029, first_name: "Romeo" }, text: "/plans" } });
  check("bot /plans", botStart.status === 200 && botStart.json.ok === true, JSON.stringify(botStart));
  const botBuy = await api("POST", "/v1/bot/telegram/webhook", { update_id: 101, message: { message_id: 101, chat: { id: 5566959029 }, from: { id: 5566959029, first_name: "Romeo" }, text: "/buy standard botbuyer@example.com" } });
  check("bot /buy creates invoice", botBuy.status === 200 && botBuy.json.ok === true, JSON.stringify(botBuy));
  const botPurchases = await api("GET", "/v1/purchases?email=botbuyer@example.com", undefined, undefined, { "x-bot-secret": "smoke-bot" });
  check("bot purchase recorded", botPurchases.status === 200 && botPurchases.json.purchases?.length === 1 && botPurchases.json.purchases[0].status === "pending", JSON.stringify(botPurchases));
  const botPurchaseId = botPurchases.json.purchases[0].id;
  const preCheckout = await api("POST", "/v1/bot/telegram/webhook", { update_id: 102, pre_checkout_query: { id: "pcq-1", from: { id: 5566959029 }, currency: "XTR", total_amount: 5000, invoice_payload: JSON.stringify({ purchaseId: botPurchaseId, planId: "standard" }) } });
  check("bot pre_checkout_query", preCheckout.status === 200 && preCheckout.json.ok === true, JSON.stringify(preCheckout));
  const botPaid = await api("POST", "/v1/bot/telegram/webhook", { update_id: 103, message: { message_id: 103, chat: { id: 5566959029 }, from: { id: 5566959029, first_name: "Romeo" }, successful_payment: { currency: "XTR", total_amount: 5000, invoice_payload: JSON.stringify({ purchaseId: botPurchaseId, planId: "standard" }), telegram_payment_charge_id: "tg-purchase-smoke-1" } } });
  check("bot successful_payment issues license", botPaid.status === 200 && /^IRIS-/.test(botPaid.json.licenseKey || ""), JSON.stringify(botPaid));
  const botPaidAgain = await api("POST", "/v1/bot/telegram/webhook", { update_id: 104, message: { message_id: 104, chat: { id: 5566959029 }, from: { id: 5566959029, first_name: "Romeo" }, successful_payment: { currency: "XTR", total_amount: 5000, invoice_payload: JSON.stringify({ purchaseId: botPurchaseId, planId: "standard" }), telegram_payment_charge_id: "tg-purchase-smoke-1" } } });
  check("bot payment idempotent", botPaidAgain.status === 200 && botPaidAgain.json.licenseKey === botPaid.json.licenseKey, JSON.stringify(botPaidAgain));
  const botPurchasesList = await api("POST", "/v1/bot/telegram/webhook", { update_id: 105, message: { message_id: 105, chat: { id: 5566959029 }, from: { id: 5566959029, first_name: "Romeo" }, text: "/purchases" } });
  check("bot /purchases", botPurchasesList.status === 200 && botPurchasesList.json.ok === true, JSON.stringify(botPurchasesList));
  const botLicenseCmd = await api("POST", "/v1/bot/telegram/webhook", { update_id: 106, message: { message_id: 106, chat: { id: 5566959029 }, from: { id: 5566959029, first_name: "Romeo" }, text: "/license" } });
  check("bot /license", botLicenseCmd.status === 200 && botLicenseCmd.json.ok === true, JSON.stringify(botLicenseCmd));
  const botPaymentsCmd = await api("POST", "/v1/bot/telegram/webhook", { update_id: 107, message: { message_id: 107, chat: { id: 5566959029 }, from: { id: 5566959029, first_name: "Romeo" }, text: "/payments" } });
  check("bot /payments admin", botPaymentsCmd.status === 200 && botPaymentsCmd.json.ok === true, JSON.stringify(botPaymentsCmd));
  const refund = await api("POST", `/v1/purchases/${botPurchaseId}/refund`, { reason: "smoke" }, undefined, { "x-bot-secret": "smoke-bot" });
  check("refund purchase revokes license", refund.status === 200 && refund.json.purchase?.status === "refunded" && refund.json.license?.status === "revoked", JSON.stringify(refund));
  const botRefundCmd = await api("POST", "/v1/bot/telegram/webhook", { update_id: 108, message: { message_id: 108, chat: { id: 5566959029 }, from: { id: 5566959029, first_name: "Romeo" }, text: "/refund " + purchaseId } });
  check("bot /refund", botRefundCmd.status === 200 && botRefundCmd.json.ok === true, JSON.stringify(botRefundCmd));

  const logs = await api("GET", "/v1/audit-logs", undefined, token2);
  check("audit logs", logs.status === 200 && logs.json.logs?.length >= 3, JSON.stringify(logs));
} catch (error) {
  failures++;
  console.error("SMOKE ERROR", error);
} finally {
  server.kill();
  await new Promise((r) => setTimeout(r, 300));
  try {
    fs.rmSync(tmp, { recursive: true, force: true });
  } catch {}
}

console.log(failures === 0 ? "\nBACKEND SMOKE OK" : `\nBACKEND SMOKE FAILED (${failures})`);
process.exit(failures === 0 ? 0 : 1);
