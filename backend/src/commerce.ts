import crypto from "crypto";
import type { BackendConfig } from "./config";
import type { Store } from "./store";
import { FieldCipher, makeLicenseKey, sha256 } from "./security";

export interface CommerceDeps {
  config: BackendConfig;
  store: Store;
  cipher: FieldCipher;
}

export interface PlanSeed {
  id: string;
  name: string;
  description: string;
  priceCents: number;
  currency: string;
  stars: number;
  durationDays: number;
  maxInstances: number;
  features: string[];
  active: boolean;
  sortOrder: number;
}

export const DEFAULT_PLANS: PlanSeed[] = [
  {
    id: "standard",
    name: "IRIS Browser — Standard",
    description: "One-time licence for one active browser instance on any computer.",
    priceCents: 10000,
    currency: "USD",
    stars: 5000,
    durationDays: 365,
    maxInstances: 1,
    features: ["1 active instance", "All fingerprint protections", "Proxy & WebRTC guard", "Wallet Hub", "Updates included"],
    active: true,
    sortOrder: 1
  },
  {
    id: "pro",
    name: "IRIS Browser — Pro",
    description: "One-time licence for two simultaneous browser instances.",
    priceCents: 25000,
    currency: "USD",
    stars: 12500,
    durationDays: 365,
    maxInstances: 2,
    features: ["2 active instances", "Everything in Standard", "Priority support"],
    active: true,
    sortOrder: 2
  },
  {
    id: "team",
    name: "IRIS Browser — Team",
    description: "One-time licence for up to five simultaneous browser instances.",
    priceCents: 50000,
    currency: "USD",
    stars: 25000,
    durationDays: 365,
    maxInstances: 5,
    features: ["5 active instances", "Everything in Pro", "Team sharing & permissions"],
    active: true,
    sortOrder: 3
  }
];

const now = () => Date.now();

export async function seedPlans(store: Store): Promise<void> {
  for (const plan of DEFAULT_PLANS) {
    const existing = await store.findOne("plans", { id: plan.id });
    if (!existing) {
      await store.insert("plans", {
        ...plan,
        createdAt: now(),
        updatedAt: now()
      });
    }
  }
}

export async function getPlans(store: Store): Promise<any[]> {
  const plans = await store.find("plans", { active: true }, { sort: { sortOrder: 1 } });
  return plans.length > 0 ? plans : DEFAULT_PLANS;
}

export async function getPlan(store: Store, planId: string): Promise<any | null> {
  let id = String(planId || "standard").toLowerCase();
  if (["starter", "basic", "license", "licence"].includes(id)) id = "standard";
  const plan = await store.findOne("plans", { id });
  if (plan) return plan;
  return DEFAULT_PLANS.find((item) => item.id === id) || null;
}

export async function issueLicense(
  deps: CommerceDeps,
  payload: {
    email?: string;
    name?: string;
    plan?: string;
    planId?: string;
    planName?: string;
    maxInstances?: number;
    durationDays?: number;
    expiresAt?: number;
    paymentId?: string;
    purchaseId?: string;
    issuedBy?: string;
    telegramId?: string;
  }
) {
  const key = makeLicenseKey();
  const keyHash = sha256(key);
  const createdAt = now();
  const expiresAt = payload.expiresAt || createdAt + (payload.durationDays || 365) * 24 * 60 * 60 * 1000;
  const license = await deps.store.insert("licenses", {
    keyHash,
    keyPrefix: key.slice(0, 9),
    keyEnc: deps.cipher.encrypt(key),
    email: payload.email ? String(payload.email).trim().toLowerCase() : undefined,
    name: payload.name || undefined,
    plan: payload.plan || "standard",
    planId: payload.planId || payload.plan || "standard",
    planName: payload.planName || undefined,
    status: "active",
    maxInstances: Math.max(1, Number(payload.maxInstances || 1)),
    expiresAt,
    paymentId: payload.paymentId || undefined,
    purchaseId: payload.purchaseId || undefined,
    issuedBy: payload.issuedBy || "api",
    telegramId: payload.telegramId || undefined,
    createdAt,
    updatedAt: createdAt
  });
  return { license, key };
}

export function publicPurchase(purchase: any, cipher: FieldCipher) {
  if (!purchase) return null;
  const licenseKey = purchase.licenseId ? cipher.decrypt(purchase.licenseKeyEnc) : undefined;
  return {
    id: purchase._id,
    planId: purchase.planId,
    planName: purchase.planName,
    email: purchase.email,
    name: purchase.name,
    telegramId: purchase.telegramId,
    chatId: purchase.chatId,
    amount: purchase.amount,
    currency: purchase.currency,
    provider: purchase.provider,
    providerPaymentId: purchase.providerPaymentId,
    status: purchase.status,
    licenseId: purchase.licenseId || null,
    licenseKey: licenseKey || undefined,
    createdAt: purchase.createdAt,
    updatedAt: purchase.updatedAt,
    paidAt: purchase.paidAt || null,
    fulfilledAt: purchase.fulfilledAt || null,
    refundedAt: purchase.refundedAt || null,
    cancelledAt: purchase.cancelledAt || null
  };
}

export async function createPurchase(
  deps: CommerceDeps,
  payload: {
    planId?: string;
    email?: string;
    name?: string;
    telegramId?: string;
    chatId?: string | number;
    provider?: string;
    currency?: string;
    amount?: number;
    metadata?: any;
  }
) {
  const plan = await getPlan(deps.store, payload.planId || "standard");
  if (!plan) throw new Error("Plan not found");
  const createdAt = now();
  const purchase = await deps.store.insert("purchases", {
    planId: plan.id,
    planName: plan.name,
    email: payload.email ? String(payload.email).trim().toLowerCase() : undefined,
    name: payload.name || undefined,
    telegramId: payload.telegramId ? String(payload.telegramId) : undefined,
    chatId: payload.chatId != null ? String(payload.chatId) : undefined,
    amount: payload.amount != null ? Number(payload.amount) : plan.priceCents,
    currency: payload.currency || plan.currency || "USD",
    provider: payload.provider || "telegram",
    providerPaymentId: null,
    status: "pending",
    licenseId: null,
    licenseKeyEnc: null,
    metadata: payload.metadata || {},
    createdAt,
    updatedAt: createdAt
  });
  return { purchase, plan };
}

export async function fulfillPurchase(
  deps: CommerceDeps,
  purchaseId: string,
  paymentInfo: {
    provider?: string;
    providerPaymentId?: string;
    amount?: number;
    currency?: string;
    telegramId?: string;
    email?: string;
    name?: string;
  } = {}
) {
  const purchase = await deps.store.findOne("purchases", { _id: purchaseId });
  if (!purchase) throw new Error("Purchase not found");
  if (purchase.licenseId) {
    const license = await deps.store.findOne("licenses", { _id: purchase.licenseId });
    const key = license ? deps.cipher.decrypt(license.keyEnc) : "";
    return { purchase, license, key, alreadyFulfilled: true };
  }
  const plan = (await getPlan(deps.store, purchase.planId)) || DEFAULT_PLANS[0];
  const email = purchase.email || paymentInfo.email;
  const name = purchase.name || paymentInfo.name;
  const providerPaymentId = paymentInfo.providerPaymentId || purchase.providerPaymentId || `purchase-${purchase._id}`;
  const amount = paymentInfo.amount != null ? Number(paymentInfo.amount) : purchase.amount;
  const currency = paymentInfo.currency || purchase.currency;
  const provider = paymentInfo.provider || purchase.provider || "telegram";

  const issued = await issueLicense(deps, {
    email,
    name,
    plan: plan.id,
    planId: plan.id,
    planName: plan.name,
    maxInstances: plan.maxInstances,
    durationDays: plan.durationDays,
    paymentId: providerPaymentId,
    purchaseId: purchase._id,
    telegramId: purchase.telegramId || paymentInfo.telegramId,
    issuedBy: provider
  });

  const paidAt = now();
  const updatedPurchase = await deps.store.updateOne(
    "purchases",
    { _id: purchase._id },
    {
      $set: {
        status: "fulfilled",
        provider,
        providerPaymentId,
        amount,
        currency,
        email: email || purchase.email,
        name: name || purchase.name,
        licenseId: issued.license._id,
        licenseKeyEnc: issued.license.keyEnc,
        paidAt,
        fulfilledAt: paidAt,
        updatedAt: paidAt
      }
    }
  );

  let payment = await deps.store.findOne("payments", { providerPaymentId });
  const paymentDoc: any = {
    provider,
    providerPaymentId,
    purchaseId: purchase._id,
    planId: plan.id,
    plan: plan.id,
    email: email || null,
    name: name || null,
    telegramId: purchase.telegramId || paymentInfo.telegramId || null,
    amount,
    currency,
    status: "paid",
    licenseId: issued.license._id,
    workspaceId: null,
    updatedAt: paidAt
  };
  if (payment) {
    payment = await deps.store.updateOne("payments", { _id: payment._id }, { $set: paymentDoc });
  } else {
    payment = await deps.store.insert("payments", { ...paymentDoc, createdAt: paidAt });
  }

  await deps.store.insert("auditLogs", {
    workspaceId: null,
    userId: null,
    action: "purchase.fulfilled",
    entity: "purchase",
    entityId: purchase._id,
    metadata: { planId: plan.id, amount, currency, licenseId: issued.license._id, provider },
    createdAt: paidAt
  });

  return {
    purchase: updatedPurchase,
    license: issued.license,
    key: issued.key,
    payment,
    alreadyFulfilled: false
  };
}

export async function refundPurchase(deps: CommerceDeps, purchaseId: string, reason = "refunded") {
  const purchase = await deps.store.findOne("purchases", { _id: purchaseId });
  if (!purchase) throw new Error("Purchase not found");
  if (purchase.status === "refunded") {
    return { purchase, alreadyRefunded: true, license: null };
  }
  const at = now();
  let license: any = null;
  if (purchase.licenseId) {
    license = await deps.store.updateOne(
      "licenses",
      { _id: purchase.licenseId },
      { $set: { status: "revoked", updatedAt: at } }
    );
    const sessions = await deps.store.find("sessions", { licenseId: purchase.licenseId, revokedAt: null });
    for (const session of sessions) {
      await deps.store.updateOne("sessions", { _id: session._id }, { $set: { revokedAt: at } });
    }
  }
  if (purchase.providerPaymentId) {
    const payment = await deps.store.findOne("payments", { providerPaymentId: purchase.providerPaymentId });
    if (payment) {
      await deps.store.updateOne("payments", { _id: payment._id }, { $set: { status: "refunded", updatedAt: at, refundReason: reason } });
    }
  }
  const updated = await deps.store.updateOne(
    "purchases",
    { _id: purchaseId },
    { $set: { status: "refunded", refundedAt: at, updatedAt: at, refundReason: reason } }
  );
  await deps.store.insert("auditLogs", {
    workspaceId: null,
    userId: null,
    action: "purchase.refunded",
    entity: "purchase",
    entityId: purchaseId,
    metadata: { reason, licenseId: purchase.licenseId || null },
    createdAt: at
  });
  return { purchase: updated, license, alreadyRefunded: false };
}

export async function paymentsSummary(store: Store) {
  const payments = await store.find("payments", {});
  const purchases = await store.find("purchases", {});
  const paid = payments.filter((p) => p.status === "paid");
  const refunded = payments.filter((p) => p.status === "refunded");
  const revenue = paid.reduce((sum, p) => sum + Number(p.amount || 0), 0);
  const refundedAmount = refunded.reduce((sum, p) => sum + Number(p.amount || 0), 0);
  return {
    payments: payments.length,
    paid: paid.length,
    pending: payments.filter((p) => p.status === "pending").length,
    refunded: refunded.length,
    failed: payments.filter((p) => p.status === "failed").length,
    revenue,
    refundedAmount,
    netRevenue: revenue - refundedAmount,
    purchases: purchases.length,
    purchasesPending: purchases.filter((p) => p.status === "pending").length,
    purchasesFulfilled: purchases.filter((p) => p.status === "fulfilled").length,
    purchasesRefunded: purchases.filter((p) => p.status === "refunded").length,
    currency: "USD"
  };
}
