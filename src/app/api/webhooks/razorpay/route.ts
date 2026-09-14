import { NextResponse } from "next/server";

import { processRazorpayWebhook } from "@/features/billing/webhook";
import { applyRazorpayProviderEvent } from "@/lib/data/billing";
import { getRazorpayConfig } from "@/lib/payments/razorpay";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Razorpay Test Mode receiver. `request.text()` is intentionally read once and
 * handed unchanged to the raw-body HMAC verifier; do not JSON.parse/reformat it
 * before `processRazorpayWebhook` returns.
 */
export async function POST(request: Request) {
  const rawBody = await request.text();
  const result = await processRazorpayWebhook(
    {
      rawBody,
      signature: request.headers.get("x-razorpay-signature"),
      eventId: request.headers.get("x-razorpay-event-id"),
    },
    {
      config: getRazorpayConfig(),
      async apply(eventId, body, mutationToken) {
        const db = await createClient();
        return applyRazorpayProviderEvent(db, eventId, body, mutationToken);
      },
    }
  );
  return NextResponse.json(result.body, { status: result.status, headers: { "Cache-Control": "no-store" } });
}
