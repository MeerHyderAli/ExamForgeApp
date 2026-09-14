"use client";

import { useRef, useState } from "react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { cancelBillingSubscriptionAction } from "@/features/billing/actions";

/** Cancellation always resolves the subscription owner on the server; no provider ID reaches this component. */
export function CancelSubscriptionButton() {
  const inFlight = useRef(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function cancel() {
    if (inFlight.current || !window.confirm("Cancel Plus at the end of the current billing period?")) return;
    inFlight.current = true;
    setLoading(true);
    setMessage(null);
    try {
      const result = await cancelBillingSubscriptionAction();
      setMessage(result.message);
      if (result.ok) window.location.reload();
    } catch {
      setMessage("Cancellation could not be completed. Please try again.");
    } finally {
      setLoading(false);
      inFlight.current = false;
    }
  }

  return (
    <div className="space-y-2">
      <Button type="button" size="sm" variant="outline" loading={loading} onClick={() => void cancel()}>
        Cancel subscription
      </Button>
      {message ? <Alert variant="info"><AlertDescription>{message}</AlertDescription></Alert> : null}
    </div>
  );
}
