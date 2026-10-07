import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";

import { BILLING_INTERVALS, type BillingInterval, type PlanOffer } from "@/lib/entitlements/pricing";
import type { SubscriptionStatus } from "@/types/entitlements";

const RAZORPAY_API = "https://api.razorpay.com/v1";

/**
 * Hard ceiling for a single Razorpay HTTP call. Razorpay responds well under
 * this; the bound only exists so an unreachable or stalled provider fails
 * closed instead of holding a request open forever.
 */
export const RAZORPAY_REQUEST_TIMEOUT_MS = 15_000;
const subscriptionId = z.string().regex(/^sub_[A-Za-z0-9]+$/).max(255);
const planId = z.string().regex(/^plan_[A-Za-z0-9]+$/).max(255);
const unixTimestamp = z.number().int().nonnegative().nullable().optional();

export class RazorpayConfigurationError extends Error {
  constructor(message = "Razorpay Test Mode is not configured.") {
    super(message);
    this.name = "RazorpayConfigurationError";
  }
}

export class RazorpayApiError extends Error {
  constructor(
    readonly status: number,
    message = "Razorpay could not complete this request.",
    /** Sanitized provider error code (e.g. BAD_REQUEST_ERROR); never a secret. */
    readonly providerCode: string | null = null
  ) {
    super(message);
    this.name = "RazorpayApiError";
  }
}

export interface RazorpayConfig {
  keyId: string;
  keySecret: string;
  webhookSecret: string;
  mutationToken: string;
  plans: Record<BillingInterval, string>;
  totalCount: number;
}

export type RazorpaySubscription = {
  id: string;
  planId: string;
  status: string;
  currentStart: number | null;
  currentEnd: number | null;
  hasScheduledChanges: boolean;
  notes: Record<string, string>;
  createdAt: number | null;
};

export type RazorpayPlanPeriod = "daily" | "weekly" | "monthly" | "yearly";

export type RazorpayPlan = {
  id: string;
  amount: number;
  currency: string;
  /** Razorpay recurring cadence; this must match the offer shown to students. */
  period: RazorpayPlanPeriod;
  interval: number;
};

const configSchema = z.object({
  RAZORPAY_KEY_ID: z.string().regex(/^rzp_test_[A-Za-z0-9]+$/, "Razorpay Test Mode key ID required").max(255),
  RAZORPAY_KEY_SECRET: z.string().min(1).max(1024),
  RAZORPAY_WEBHOOK_SECRET: z.string().min(1).max(1024),
  EXAMFORGE_BILLING_MUTATION_TOKEN: z.string().min(32).max(1024),
  RAZORPAY_PLUS_MONTHLY_PLAN_ID: planId,
  RAZORPAY_PLUS_SEMESTER_PLAN_ID: planId,
  RAZORPAY_PLUS_ANNUAL_PLAN_ID: planId,
  RAZORPAY_SUBSCRIPTION_TOTAL_COUNT: z.coerce.number().int().min(1).max(120).default(10),
});

export type RazorpayConfigEnv = Partial<Record<keyof z.input<typeof configSchema>, string | undefined>>;

function environment(): RazorpayConfigEnv {
  return {
    RAZORPAY_KEY_ID: process.env.RAZORPAY_KEY_ID,
    RAZORPAY_KEY_SECRET: process.env.RAZORPAY_KEY_SECRET,
    RAZORPAY_WEBHOOK_SECRET: process.env.RAZORPAY_WEBHOOK_SECRET,
    EXAMFORGE_BILLING_MUTATION_TOKEN: process.env.EXAMFORGE_BILLING_MUTATION_TOKEN,
    RAZORPAY_PLUS_MONTHLY_PLAN_ID: process.env.RAZORPAY_PLUS_MONTHLY_PLAN_ID,
    RAZORPAY_PLUS_SEMESTER_PLAN_ID: process.env.RAZORPAY_PLUS_SEMESTER_PLAN_ID,
    RAZORPAY_PLUS_ANNUAL_PLAN_ID: process.env.RAZORPAY_PLUS_ANNUAL_PLAN_ID,
    RAZORPAY_SUBSCRIPTION_TOTAL_COUNT: process.env.RAZORPAY_SUBSCRIPTION_TOTAL_COUNT,
  };
}

/** Returns null for missing, malformed, or non-Test Mode configuration. */
export function getRazorpayConfig(env: RazorpayConfigEnv = environment()): RazorpayConfig | null {
  const parsed = configSchema.safeParse(env);
  if (!parsed.success) return null;
  const value = parsed.data;
  return {
    keyId: value.RAZORPAY_KEY_ID,
    keySecret: value.RAZORPAY_KEY_SECRET,
    webhookSecret: value.RAZORPAY_WEBHOOK_SECRET,
    mutationToken: value.EXAMFORGE_BILLING_MUTATION_TOKEN,
    plans: {
      MONTHLY: value.RAZORPAY_PLUS_MONTHLY_PLAN_ID,
      SEMESTER: value.RAZORPAY_PLUS_SEMESTER_PLAN_ID,
      ANNUAL: value.RAZORPAY_PLUS_ANNUAL_PLAN_ID,
    },
    totalCount: value.RAZORPAY_SUBSCRIPTION_TOTAL_COUNT,
  };
}

/** Safe client-facing configuration: no secret, webhook secret or mutation token. */
export function getRazorpayPublicConfig(env: RazorpayConfigEnv = environment()): { keyId: string } | null {
  const config = getRazorpayConfig(env);
  return config ? { keyId: config.keyId } : null;
}

function basicAuth(config: RazorpayConfig): string {
  return `Basic ${Buffer.from(`${config.keyId}:${config.keySecret}`).toString("base64")}`;
}

function safeProviderMessage(value: unknown): string {
  if (!value || typeof value !== "object") return "Razorpay could not complete this request.";
  const error = (value as { error?: { description?: unknown } }).error;
  return typeof error?.description === "string" && error.description.trim()
    ? error.description.slice(0, 240)
    : "Razorpay could not complete this request.";
}

/**
 * Razorpay's machine-readable error code (e.g. BAD_REQUEST_ERROR). Only a short
 * uppercase token is retained; descriptions, credentials and any free-form
 * provider text are never surfaced through this path.
 */
function safeProviderCode(value: unknown): string | null {
  if (!value || typeof value !== "object") return null;
  const code = (value as { error?: { code?: unknown } }).error?.code;
  return typeof code === "string" && /^[A-Z0-9_]{1,64}$/.test(code) ? code : null;
}

function stringNotes(value: unknown): Record<string, string> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return Object.fromEntries(Object.entries(value).filter((entry): entry is [string, string] => typeof entry[1] === "string"));
}

function parseSubscription(value: unknown): RazorpaySubscription {
  const raw = value as Record<string, unknown>;
  const id = subscriptionId.parse(raw.id);
  return {
    id,
    planId: planId.parse(raw.plan_id),
    status: z.string().min(1).max(100).parse(raw.status).toLowerCase(),
    currentStart: unixTimestamp.parse(raw.current_start) ?? null,
    currentEnd: unixTimestamp.parse(raw.current_end) ?? null,
    hasScheduledChanges: raw.has_scheduled_changes === true,
    notes: stringNotes(raw.notes),
    createdAt: unixTimestamp.parse(raw.created_at) ?? null,
  };
}

function parsePlan(value: unknown): RazorpayPlan {
  // Razorpay exposes recurring cadence at the Plan entity level, separate from
  // item.amount/currency. Reading both prevents a ₹299 monthly plan from being
  // presented as a six-month Semester offer merely because its price matches.
  const raw = value as { id?: unknown; period?: unknown; interval?: unknown; item?: { amount?: unknown; currency?: unknown } };
  return {
    id: planId.parse(raw.id),
    amount: z.number().int().positive().parse(raw.item?.amount),
    currency: z.string().length(3).parse(raw.item?.currency).toUpperCase(),
    period: z.enum(["daily", "weekly", "monthly", "yearly"]).parse(raw.period),
    interval: z.number().int().min(1).max(120).parse(raw.interval),
  };
}

/** Constant-time HMAC comparison, shared by Checkout and raw webhook validation. */
export function verifyRazorpayHmac(payload: string, signature: string, secret: string): boolean {
  if (!payload || !secret || !/^[0-9a-f]{64}$/i.test(signature)) return false;
  const expected = createHmac("sha256", secret).update(payload, "utf8").digest();
  const received = Buffer.from(signature, "hex");
  return received.length === expected.length && timingSafeEqual(received, expected);
}

/** Razorpay subscription checkout signature = HMAC(payment_id|server subscription_id). */
export function verifyCheckoutSignature(paymentId: unknown, expectedSubscriptionId: string, signature: unknown, secret: string): boolean {
  if (typeof paymentId !== "string" || !/^pay_[A-Za-z0-9]+$/.test(paymentId) || typeof signature !== "string") return false;
  return verifyRazorpayHmac(`${paymentId}|${expectedSubscriptionId}`, signature, secret);
}

/** Razorpay webhook signature must be evaluated against the exact raw request text. */
export function verifyWebhookSignature(rawBody: string, signature: string | null, secret: string): boolean {
  return typeof signature === "string" && verifyRazorpayHmac(rawBody, signature, secret);
}

export function normalizeRazorpayStatus(status: string): SubscriptionStatus {
  switch (status.toLowerCase()) {
    case "active": return "ACTIVE";
    case "paused": return "PAUSED";
    case "cancelled": return "CANCELLED";
    case "completed":
    case "expired": return "EXPIRED";
    // Razorpay's created/authenticated state and payment failures never grant
    // Plus. PAST_DUE is the closest existing provider-neutral fail-closed state.
    case "created":
    case "authenticated":
    case "pending":
    case "halted":
    default: return "PAST_DUE";
  }
}

export function unixToIso(value: number | null): string | null {
  return value === null || !Number.isFinite(value) ? null : new Date(value * 1000).toISOString();
}

/** Converts a verified provider snapshot into the minimal event envelope the token-protected DB writer accepts. */
export function razorpayEventBody(event: string, subscription: RazorpaySubscription, createdAt = Math.floor(Date.now() / 1000)): string {
  return JSON.stringify({
    event,
    created_at: createdAt,
    payload: {
      subscription: {
        entity: {
          id: subscription.id,
          plan_id: subscription.planId,
          status: subscription.status,
          current_start: subscription.currentStart,
          current_end: subscription.currentEnd,
          has_scheduled_changes: subscription.hasScheduledChanges,
          notes: subscription.notes,
        },
      },
    },
  });
}

export interface RazorpayAdapter {
  createSubscription(input: { planId: string; totalCount: number; userId: string; checkoutSessionId: string }): Promise<RazorpaySubscription>;
  fetchSubscription(id: string): Promise<RazorpaySubscription>;
  fetchPlan(id: string): Promise<RazorpayPlan>;
  cancelSubscription(id: string, cancelAtCycleEnd: boolean): Promise<RazorpaySubscription>;
}

/**
 * Thin server-only REST adapter. Razorpay API shapes do not leave this module;
 * callers receive normalized minimal records and never provider credentials.
 */
export function createRazorpayAdapter(config: RazorpayConfig, request: typeof fetch = fetch): RazorpayAdapter {
  async function call(path: string, init?: RequestInit): Promise<unknown> {
    let response: Response;
    try {
      response = await request(`${RAZORPAY_API}${path}`, {
        ...init,
        headers: { authorization: basicAuth(config), "content-type": "application/json", ...(init?.headers ?? {}) },
        cache: "no-store",
        // A provider call must never hang a server action indefinitely. The
        // abort surfaces as the same "temporarily unavailable" failure as any
        // other transport error, so no retry or entitlement change happens.
        signal: init?.signal ?? AbortSignal.timeout(RAZORPAY_REQUEST_TIMEOUT_MS),
      });
    } catch {
      throw new RazorpayApiError(0, "Razorpay is temporarily unavailable. Please try again.");
    }
    const body: unknown = await response.json().catch(() => null);
    if (!response.ok) throw new RazorpayApiError(response.status, safeProviderMessage(body), safeProviderCode(body));
    return body;
  }

  return {
    async fetchPlan(id) {
      return parsePlan(await call(`/plans/${encodeURIComponent(planId.parse(id))}`));
    },
    async createSubscription(input) {
      const checkedPlan = planId.parse(input.planId);
      const body = {
        plan_id: checkedPlan,
        total_count: input.totalCount,
        quantity: 1,
        customer_notify: true,
        notes: {
          examforge_user_id: input.userId,
          examforge_checkout_session_id: input.checkoutSessionId,
        },
      };
      return parseSubscription(await call("/subscriptions", { method: "POST", body: JSON.stringify(body) }));
    },
    async fetchSubscription(id) {
      return parseSubscription(await call(`/subscriptions/${encodeURIComponent(subscriptionId.parse(id))}`));
    },
    async cancelSubscription(id, cancelAtCycleEnd) {
      // The default user-facing policy is cancel at the paid period end, which
      // keeps an ACTIVE paid period running and lets Razorpay emit lifecycle
      // events. Razorpay REJECTS `cancel_at_cycle_end: true` (HTTP 400) when the
      // subscription has no running billing cycle (created/authenticated/pending/
      // halted) — those states do not grant Plus, so the caller cancels them
      // immediately instead. No client can set this field or cancel a foreign
      // provider subscription; the boolean is decided server-side from the
      // verified provider status.
      return parseSubscription(await call(`/subscriptions/${encodeURIComponent(subscriptionId.parse(id))}/cancel`, {
        method: "POST",
        body: JSON.stringify({ cancel_at_cycle_end: cancelAtCycleEnd }),
      }));
    },
  };
}

export function configuredPlanFor(interval: BillingInterval, config: RazorpayConfig): string {
  if (!(BILLING_INTERVALS as readonly string[]).includes(interval)) throw new RazorpayConfigurationError("Choose a valid billing interval.");
  return config.plans[interval];
}

/** The exact recurring cadence expected for each displayed Plus billing option. */
export function expectedRazorpayPlanCadence(interval: BillingInterval): Pick<RazorpayPlan, "period" | "interval"> {
  switch (interval) {
    case "MONTHLY": return { period: "monthly", interval: 1 };
    case "SEMESTER": return { period: "monthly", interval: 6 };
    case "ANNUAL": return { period: "yearly", interval: 1 };
  }
}

/** Validate selected product metadata before a provider subscription is created. */
export async function validateRazorpayPlan(adapter: RazorpayAdapter, offer: PlanOffer, configuredPlanId: string): Promise<void> {
  if (offer.amountInr === null) throw new RazorpayConfigurationError("The selected Plus offer has no published price.");
  const providerPlan = await adapter.fetchPlan(configuredPlanId);
  const cadence = expectedRazorpayPlanCadence(offer.interval);
  if (
    providerPlan.id !== configuredPlanId ||
    providerPlan.currency !== offer.currency ||
    providerPlan.amount !== offer.amountInr * 100 ||
    providerPlan.period !== cadence.period ||
    providerPlan.interval !== cadence.interval
  ) {
    throw new RazorpayConfigurationError("The selected Plus offer is not configured correctly. Please contact support.");
  }
}
