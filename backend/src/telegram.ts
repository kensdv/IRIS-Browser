import type { FastifyInstance } from "fastify";
import type { AppDeps } from "./app";
import {
  createPurchase,
  fulfillPurchase,
  getPlan,
  getPlans,
  paymentsSummary,
  publicPurchase,
  refundPurchase
} from "./commerce";

function escapeHtml(value: any): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function formatDate(ts?: number): string {
  if (!ts) return "—";
  return new Date(ts).toISOString().replace("T", " ").slice(0, 16) + " UTC";
}

function formatMoney(amount: number, currency: string): string {
  if (currency === "XTR") return `${amount} Stars`;
  if (currency === "USD") return `$${(Number(amount || 0) / 100).toFixed(2)}`;
  return `${amount} ${currency}`;
}

function isAdmin(chatId: string | undefined): boolean {
  if (!chatId) return false;
  const configured = String(process.env.TELEGRAM_ADMIN_CHAT_IDS || "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
  if (configured.length === 0) return false;
  return configured.includes(String(chatId));
}

async function telegramApi(token: string | null, method: string, payload: Record<string, any>): Promise<any> {
  if (!token) return { ok: true, result: {} };
  try {
    const response = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });
    const json = await response.json().catch(() => null);
    if (json && json.ok === false) {
      console.warn(`[telegram] ${method} failed:`, json.description || json);
    }
    return json;
  } catch (error) {
    console.warn(`[telegram] ${method} error:`, (error as Error).message);
    return null;
  }
}

async function sendMessage(
  token: string | null,
  chatId: string | number,
  text: string,
  replyMarkup?: any
): Promise<void> {
  await telegramApi(token, "sendMessage", {
    chat_id: chatId,
    text,
    parse_mode: "HTML",
    disable_web_page_preview: true,
    ...(replyMarkup ? { reply_markup: replyMarkup } : {})
  });
}

async function answerCallback(token: string | null, id: string, text?: string): Promise<void> {
  await telegramApi(token, "answerCallbackQuery", {
    callback_query_id: id,
    ...(text ? { text } : {})
  });
}

async function sendPlanInvoice(
  deps: AppDeps,
  token: string | null,
  chatId: string | number,
  fromId: string | undefined,
  planId: string,
  email?: string,
  name?: string
): Promise<void> {
  const plan = await getPlan(deps.store, planId);
  if (!plan) {
    await sendMessage(token, chatId, "Plan not found. Send /plans to see available plans.");
    return;
  }
  const { purchase } = await createPurchase(deps, {
    planId: plan.id,
    email,
    name,
    telegramId: fromId,
    chatId,
    provider: "telegram"
  });

  const providerToken = String(process.env.TELEGRAM_PROVIDER_TOKEN || "").trim();
  const useStars = !providerToken;
  const currency = useStars ? "XTR" : String(plan.currency || "USD");
  const amount = useStars ? Number(plan.stars || 1) : Number(plan.priceCents || 0);
  const prices = [{ label: plan.name, amount }];
  const payload = JSON.stringify({ purchaseId: purchase._id, planId: plan.id });

  const invoicePayload: Record<string, any> = {
    chat_id: chatId,
    title: plan.name,
    description: `${plan.description}\n\n${plan.maxInstances} active instance(s) · ${plan.durationDays} days`,
    payload,
    currency,
    prices
  };
  if (providerToken) invoicePayload.provider_token = providerToken;
  const result = await telegramApi(token, "sendInvoice", invoicePayload);
  if (!result || result.ok === false) {
    await deps.store.updateOne(
      "purchases",
      { _id: purchase._id },
      { $set: { status: "failed", updatedAt: Date.now(), failureReason: result?.description || "sendInvoice failed" } }
    );
    await sendMessage(
      token,
      chatId,
      `Could not create the Telegram invoice for <b>${escapeHtml(plan.name)}</b>. Please try /buy again or contact support.`
    );
    return;
  }
  await sendMessage(
    token,
    chatId,
    `🧾 Invoice created for <b>${escapeHtml(plan.name)}</b> — ${formatMoney(amount, currency)}.\n` +
      `Purchase ID: <code>${purchase._id}</code>\n\n` +
      `Tap <b>Pay</b> above. Your license key arrives here automatically after payment.`
  );
}

async function listPlansMessage(token: string | null, chatId: string | number, deps: AppDeps): Promise<void> {
  const plans = await getPlans(deps.store);
  const lines = plans.map(
    (plan) =>
      `• <b>${escapeHtml(plan.name)}</b> — ${formatMoney(plan.priceCents, plan.currency)} one-time\n` +
      `  ${escapeHtml(plan.description)}\n` +
      `  /buy ${plan.id}`
  );
  const keyboard = {
    inline_keyboard: plans.map((plan) => [
      {
        text: `Buy ${plan.name} — ${formatMoney(plan.priceCents, plan.currency)}`,
        callback_data: `buy:${plan.id}`
      }
    ])
  };
  await sendMessage(
    token,
    chatId,
    `🛒 <b>IRIS Browser plans</b>\n\n${lines.join("\n\n")}\n\n` +
      `Tap a button below, or send <code>/buy &lt;plan&gt; [email]</code> to attach an email to the purchase.`,
    keyboard
  );
}

async function sendLicenseMessage(
  deps: AppDeps,
  token: string | null,
  chatId: string | number,
  key: string,
  planName?: string,
  expiresAt?: number
): Promise<void> {
  await sendMessage(
    token,
    chatId,
    `✅ <b>Payment received — your IRIS license is ready.</b>\n\n` +
      `<code>${escapeHtml(key)}</code>\n\n` +
      (planName ? `Plan: <b>${escapeHtml(planName)}</b>\n` : "") +
      (expiresAt ? `Valid until: ${formatDate(expiresAt)}\n` : "") +
      `\nOpen <b>IRIS Browser → License key</b> and paste this key.\n` +
      `Works on any computer; one active browser instance at a time.\n\n` +
      `Commands: /license · /purchases · /plans · /help`
  );
}

async function purchasesMessage(
  deps: AppDeps,
  token: string | null,
  chatId: string | number,
  fromId: string | undefined
): Promise<void> {
  const purchases = await deps.store.find(
    "purchases",
    { $or: [{ telegramId: fromId || "__none__" }, { chatId: String(chatId) }] },
    { sort: { createdAt: -1 }, limit: 10 }
  );
  if (purchases.length === 0) {
    await sendMessage(token, chatId, "No purchases yet. Send /plans to buy a license.");
    return;
  }
  const lines = purchases.map((item) => {
    const pub = publicPurchase(item, deps.cipher);
    const keyLine = pub?.licenseKey ? `\n  Key: <code>${escapeHtml(pub.licenseKey)}</code>` : "";
    return (
      `• <b>${escapeHtml(item.planName || item.planId)}</b> — ${escapeHtml(item.status)} · ${formatMoney(item.amount, item.currency)}\n` +
      `  ID: <code>${item._id}</code> · ${formatDate(item.createdAt)}${keyLine}`
    );
  });
  await sendMessage(token, chatId, `📦 <b>Your purchases</b>\n\n${lines.join("\n\n")}`);
}

async function licenseMessage(
  deps: AppDeps,
  token: string | null,
  chatId: string | number,
  fromId: string | undefined
): Promise<void> {
  const licenses = await deps.store.find("licenses", { telegramId: fromId || "__none__" }, { sort: { createdAt: -1 }, limit: 10 });
  if (licenses.length === 0) {
    await sendMessage(token, chatId, "No license found for this Telegram account yet. Send /plans to purchase one.");
    return;
  }
  const lines = licenses.map((license) => {
    const key = deps.cipher.decrypt(license.keyEnc);
    return (
      `• <b>${escapeHtml(license.planName || license.plan)}</b> — ${escapeHtml(license.status)}\n` +
      `  Key: <code>${escapeHtml(key)}</code>\n` +
      `  Expires: ${formatDate(license.expiresAt)} · max ${license.maxInstances || 1} instance(s)`
    );
  });
  await sendMessage(token, chatId, `🔑 <b>Your licenses</b>\n\n${lines.join("\n\n")}`);
}

async function paymentsMessage(deps: AppDeps, token: string | null, chatId: string | number): Promise<void> {
  const summary = await paymentsSummary(deps.store);
  const payments = await deps.store.find("payments", {}, { sort: { createdAt: -1 }, limit: 10 });
  const lines = payments.map((payment) => {
    const pub = publicPurchase(
      payment.purchaseId ? { _id: payment.purchaseId, planName: payment.plan, status: payment.status, amount: payment.amount, currency: payment.currency } : null,
      deps.cipher
    );
    return (
      `• ${escapeHtml(payment.provider || "manual")} · ${escapeHtml(payment.status)} · ${formatMoney(payment.amount, payment.currency || "USD")}\n` +
      `  ${escapeHtml(payment.email || payment.telegramId || "—")} · ${formatDate(payment.createdAt)}` +
      (payment.purchaseId ? `\n  Purchase: <code>${payment.purchaseId}</code>` : "") +
      (pub ? "" : "")
    );
  });
  await sendMessage(
    token,
    chatId,
    `💳 <b>Payment manager</b>\n\n` +
      `Paid: <b>${summary.paid}</b> · Pending: <b>${summary.pending}</b> · Refunded: <b>${summary.refunded}</b> · Failed: <b>${summary.failed}</b>\n` +
      `Revenue: <b>$${(summary.revenue / 100).toFixed(2)}</b> · Refunded: <b>$${(summary.refundedAmount / 100).toFixed(2)}</b> · Net: <b>$${(summary.netRevenue / 100).toFixed(2)}</b>\n` +
      `Purchases: <b>${summary.purchases}</b> (${summary.purchasesFulfilled} fulfilled, ${summary.purchasesPending} pending, ${summary.purchasesRefunded} refunded)\n\n` +
      (lines.length ? lines.join("\n") : "No payments recorded yet.") +
      `\n\nUse <code>/refund &lt;purchaseId&gt;</code> or <code>/cancel &lt;purchaseId&gt;</code>.`
  );
}

export function registerTelegramRoutes(app: FastifyInstance, deps: AppDeps): void {
  app.post("/v1/bot/telegram/webhook", async (request: any) => {
    const expectedSecret = process.env.TELEGRAM_WEBHOOK_SECRET;
    if (expectedSecret) {
      const got = String(request.headers["x-telegram-bot-api-secret-token"] || "");
      if (got !== expectedSecret) return { ok: true, ignored: true };
    }
    const update = request.body || {};
    const token = deps.config.telegramBotToken;

    if (update.pre_checkout_query) {
      const query = update.pre_checkout_query;
      let payload: any = {};
      try {
        payload = JSON.parse(query.invoice_payload || "{}");
      } catch {
        payload = {};
      }
      const purchase = payload.purchaseId ? await deps.store.findOne("purchases", { _id: payload.purchaseId }) : null;
      if (payload.purchaseId && !purchase) {
        await telegramApi(token, "answerPreCheckoutQuery", {
          pre_checkout_query_id: query.id,
          ok: false,
          error_message: "Purchase not found. Please send /buy again."
        });
      } else if (purchase && purchase.status !== "pending") {
        await telegramApi(token, "answerPreCheckoutQuery", {
          pre_checkout_query_id: query.id,
          ok: false,
          error_message: `This purchase is already ${purchase.status}.`
        });
      } else {
        await telegramApi(token, "answerPreCheckoutQuery", {
          pre_checkout_query_id: query.id,
          ok: true
        });
      }
      return { ok: true };
    }

    if (update.callback_query) {
      const cq = update.callback_query;
      const data = String(cq.data || "");
      const chatId = cq.message?.chat?.id;
      const fromId = cq.from?.id != null ? String(cq.from.id) : undefined;
      await answerCallback(token, cq.id);
      if (data.startsWith("buy:") && chatId) {
        await sendPlanInvoice(deps, token, chatId, fromId, data.slice(4));
      }
      return { ok: true };
    }

    const message = update.message || update.edited_message;
    if (!message) return { ok: true };
    const chatId = message.chat?.id;
    const fromId = message.from?.id != null ? String(message.from.id) : undefined;
    const text = String(message.text || "").trim();

    if (message.successful_payment) {
      const payment = message.successful_payment;
      const providerPaymentId = String(
        payment.telegram_payment_charge_id || payment.provider_payment_charge_id || `tg-${fromId}-${Date.now()}`
      );
      let payload: any = {};
      try {
        payload = payment.invoice_payload ? JSON.parse(payment.invoice_payload) : {};
      } catch {
        payload = {};
      }
      let purchase = payload.purchaseId ? await deps.store.findOne("purchases", { _id: payload.purchaseId }) : null;
      if (!purchase) {
        const plan = await getPlan(deps.store, payload.planId || "standard");
        const created = await createPurchase(deps, {
          planId: plan?.id || "standard",
          telegramId: fromId,
          chatId,
          provider: "telegram",
          amount: Number(payment.total_amount || 0),
          currency: String(payment.currency || "USD")
        });
        purchase = created.purchase;
      }
      const name =
        purchase.name ||
        [message.from?.first_name, message.from?.last_name].filter(Boolean).join(" ") ||
        "IRIS User";
      const result = await fulfillPurchase(deps, purchase._id, {
        provider: "telegram",
        providerPaymentId,
        amount: Number(payment.total_amount || purchase.amount),
        currency: String(payment.currency || purchase.currency),
        telegramId: fromId,
        name
      });
      const planName = result.license?.planName || result.purchase?.planName;
      await sendLicenseMessage(deps, token, chatId, result.key, planName, result.license?.expiresAt);
      return { ok: true, licenseKey: result.key, purchaseId: purchase._id };
    }

    if (!text) return { ok: true };
    const [rawCommand, ...args] = text.split(/\s+/);
    const command = rawCommand.toLowerCase().split("@")[0];

    if (command === "/start" || command === "/help") {
      await sendMessage(
        token,
        chatId,
        `👋 Welcome to <b>IRIS Browser</b>.\n\n` +
          `Commands:\n` +
          `• /plans — see licence plans\n` +
          `• /buy &lt;plan&gt; [email] — create an invoice and pay\n` +
          `• /purchases — your purchase history\n` +
          `• /license — your licence keys\n` +
          `• /status &lt;purchaseId&gt; — check a purchase\n` +
          (isAdmin(chatId) ? `• /payments — payment manager\n• /refund &lt;purchaseId&gt; — refund a purchase\n• /cancel &lt;purchaseId&gt; — cancel a pending purchase\n` : "") +
          `\nAfter payment you receive an <code>IRIS-XXXX-XXXX-XXXX</code> key. Paste it into IRIS Browser → License key.\n` +
          `One licence works on any computer, with one active browser instance at a time.`
      );
      return { ok: true };
    }

    if (command === "/plans") {
      await listPlansMessage(token, chatId, deps);
      return { ok: true };
    }

    if (command === "/buy") {
      if (!args.length) {
        await listPlansMessage(token, chatId, deps);
        return { ok: true };
      }
      const planId = args[0].toLowerCase();
      const email = args[1] && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(args[1]) ? args[1] : undefined;
      const name = [message.from?.first_name, message.from?.last_name].filter(Boolean).join(" ") || undefined;
      await sendPlanInvoice(deps, token, chatId, fromId, planId, email, name);
      return { ok: true };
    }

    if (command === "/purchases" || command === "/orders") {
      await purchasesMessage(deps, token, chatId, fromId);
      return { ok: true };
    }

    if (command === "/license" || command === "/licence") {
      await licenseMessage(deps, token, chatId, fromId);
      return { ok: true };
    }

    if (command === "/status") {
      const id = args[0];
      if (!id) {
        await sendMessage(token, chatId, "Usage: <code>/status &lt;purchaseId&gt;</code>");
        return { ok: true };
      }
      const purchase = await deps.store.findOne("purchases", { _id: id });
      if (!purchase) {
        await sendMessage(token, chatId, "Purchase not found.");
        return { ok: true };
      }
      const pub = publicPurchase(purchase, deps.cipher);
      await sendMessage(
        token,
        chatId,
        `📦 <b>Purchase</b> <code>${purchase._id}</code>\n` +
          `Plan: ${escapeHtml(purchase.planName || purchase.planId)}\n` +
          `Status: <b>${escapeHtml(purchase.status)}</b>\n` +
          `Amount: ${formatMoney(purchase.amount, purchase.currency)}\n` +
          `Created: ${formatDate(purchase.createdAt)}` +
          (pub?.licenseKey ? `\nLicense: <code>${escapeHtml(pub.licenseKey)}</code>` : "")
      );
      return { ok: true };
    }

    if (command === "/payments") {
      if (!isAdmin(chatId)) {
        await sendMessage(token, chatId, "Admin only. Set TELEGRAM_ADMIN_CHAT_IDS to allow this chat.");
        return { ok: true };
      }
      await paymentsMessage(deps, token, chatId);
      return { ok: true };
    }

    if (command === "/refund") {
      if (!isAdmin(chatId)) {
        await sendMessage(token, chatId, "Admin only.");
        return { ok: true };
      }
      const id = args[0];
      if (!id) {
        await sendMessage(token, chatId, "Usage: <code>/refund &lt;purchaseId&gt;</code>");
        return { ok: true };
      }
      try {
        const result = await refundPurchase(deps, id, "telegram-admin");
        await sendMessage(
          token,
          chatId,
          result.alreadyRefunded
            ? `Purchase <code>${id}</code> was already refunded.`
            : `✅ Refunded purchase <code>${id}</code>. License revoked and sessions ended.`
        );
      } catch (error) {
        await sendMessage(token, chatId, `Refund failed: ${escapeHtml((error as Error).message)}`);
      }
      return { ok: true };
    }

    if (command === "/cancel") {
      if (!isAdmin(chatId)) {
        await sendMessage(token, chatId, "Admin only.");
        return { ok: true };
      }
      const id = args[0];
      if (!id) {
        await sendMessage(token, chatId, "Usage: <code>/cancel &lt;purchaseId&gt;</code>");
        return { ok: true };
      }
      const purchase = await deps.store.findOne("purchases", { _id: id });
      if (!purchase) {
        await sendMessage(token, chatId, "Purchase not found.");
        return { ok: true };
      }
      if (purchase.status !== "pending") {
        await sendMessage(token, chatId, `Purchase is already ${purchase.status}. Use /refund for fulfilled purchases.`);
        return { ok: true };
      }
      await deps.store.updateOne("purchases", { _id: id }, { $set: { status: "cancelled", cancelledAt: Date.now(), updatedAt: Date.now() } });
      await sendMessage(token, chatId, `✅ Cancelled pending purchase <code>${id}</code>.`);
      return { ok: true };
    }

    return { ok: true };
  });
}
