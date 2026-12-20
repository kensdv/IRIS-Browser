import type { FastifyInstance } from "fastify";
import type { AppDeps } from "./app";

type IssueLicense = (
  deps: AppDeps,
  payload: {
    email?: string;
    name?: string;
    plan?: string;
    maxInstances?: number;
    expiresAt?: number;
    paymentId?: string;
    issuedBy?: string;
    telegramId?: string;
  }
) => Promise<{ license: any; key: string }>;

async function sendMessage(token: string | null, chatId: string | number, text: string): Promise<void> {
  if (!token) return;
  try {
    await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text, parse_mode: "HTML", disable_web_page_preview: true })
    });
  } catch {
    // Bot messaging is best effort; the webhook still succeeds.
  }
}

async function answerPreCheckout(token: string | null, queryId: string): Promise<void> {
  if (!token) return;
  try {
    await fetch(`https://api.telegram.org/bot${token}/answerPreCheckoutQuery`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pre_checkout_query_id: queryId, ok: true })
    });
  } catch {
    // Best effort.
  }
}

export function registerTelegramRoutes(app: FastifyInstance, deps: AppDeps, issueLicense: IssueLicense): void {
  app.post("/v1/bot/telegram/webhook", async (request: any) => {
    const expectedSecret = process.env.TELEGRAM_WEBHOOK_SECRET;
    if (expectedSecret) {
      const got = String(request.headers["x-telegram-bot-api-secret-token"] || "");
      if (got !== expectedSecret) {
        return { ok: true, ignored: true };
      }
    }
    const update = request.body || {};
    const token = deps.config.telegramBotToken;

    if (update.pre_checkout_query) {
      await answerPreCheckout(token, update.pre_checkout_query.id);
      return { ok: true };
    }

    const message = update.message || update.edited_message;
    if (!message) return { ok: true };

    const chatId = message.chat?.id;
    const fromId = message.from?.id != null ? String(message.from.id) : undefined;
    const text = String(message.text || "").trim();

    if (message.successful_payment) {
      const payment = message.successful_payment;
      const paymentId = String(
        payment.telegram_payment_charge_id || payment.provider_payment_charge_id || `tg-${fromId}-${Date.now()}`
      );
      let meta: any = {};
      try {
        meta = payment.invoice_payload ? JSON.parse(payment.invoice_payload) : {};
      } catch {
        meta = {};
      }
      const email = meta.email || undefined;
      const name = meta.name || [message.from?.first_name, message.from?.last_name].filter(Boolean).join(" ") || "IRIS User";
      const plan = meta.plan || "starter";

      let license = await deps.store.findOne("licenses", { paymentId });
      let key: string;
      if (license) {
        key = deps.cipher.decrypt(license.keyEnc);
      } else {
        const issued = await issueLicense(deps, {
          email,
          name,
          plan,
          paymentId,
          telegramId: fromId,
          issuedBy: "telegram-bot"
        });
        license = issued.license;
        key = issued.key;
        await deps.store.insert("payments", {
          provider: "telegram",
          providerPaymentId: paymentId,
          telegramId: fromId,
          email,
          name,
          amount: Number(payment.total_amount || 0) / 100,
          currency: String(payment.currency || "USD"),
          plan,
          status: "paid",
          workspaceId: null,
          licenseId: license._id,
          createdAt: Date.now(),
          updatedAt: Date.now()
        });
      }

      const reply =
        `✅ Payment received — your IRIS license is ready.\n\n` +
        `<code>${key}</code>\n\n` +
        `Open IRIS Browser → License key → paste this key.\n` +
        `It works on any computer, with one active browser instance at a time.`;
      await sendMessage(token, chatId, reply);
      return { ok: true, licenseKey: key };
    }

    if (text.startsWith("/start")) {
      await sendMessage(
        token,
        chatId,
        `👋 Welcome to <b>IRIS Browser</b>.\n\n` +
          `Buy a license here in the bot. After payment you receive a key like <code>IRIS-XXXX-XXXX-XXXX</code>.\n` +
          `Paste it into IRIS → License key. One license = one active browser at a time, on any computer.`
      );
    } else if (text.startsWith("/license")) {
      await sendMessage(
        token,
        chatId,
        `Your license key is sent automatically after payment.\nIf you lost it, send your payment receipt or contact support.`
      );
    }
    return { ok: true };
  });
}
