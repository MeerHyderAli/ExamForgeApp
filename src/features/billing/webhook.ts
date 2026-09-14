import "server-only";

import { verifyWebhookSignature, type RazorpayConfig } from "@/lib/payments/razorpay";

export type WebhookOutcome = "APPLIED" | "DUPLICATE" | "IGNORED" | "STALE";

export interface RazorpayWebhookDependencies {
  config: RazorpayConfig | null;
  apply(eventId: string, rawBody: string, mutationToken: string): Promise<WebhookOutcome>;
}

export type RazorpayWebhookResult =
  | { status: 200; body: { ok: true; outcome: WebhookOutcome } }
  | { status: 401 | 503 | 500; body: { ok: false } };

/** Pure request boundary: raw body is validated before it is parsed anywhere. */
export async function processRazorpayWebhook(
  input: { rawBody: string; signature: string | null; eventId: string | null },
  deps: RazorpayWebhookDependencies
): Promise<RazorpayWebhookResult> {
  if (!deps.config) return { status: 503, body: { ok: false } };
  if (!input.eventId || !verifyWebhookSignature(input.rawBody, input.signature, deps.config.webhookSecret)) {
    return { status: 401, body: { ok: false } };
  }
  try {
    const outcome = await deps.apply(input.eventId, input.rawBody, deps.config.mutationToken);
    return { status: 200, body: { ok: true, outcome } };
  } catch {
    // A verified message not persisted safely must receive a retryable result.
    return { status: 500, body: { ok: false } };
  }
}
