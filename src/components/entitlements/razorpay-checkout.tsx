"use client";

import { CreditCard } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { createBillingCheckoutAction, verifyBillingCheckoutAction } from "@/features/billing/actions";
import type { BillingInterval } from "@/types/billing";

interface RazorpayResponse {
  razorpay_payment_id: string;
  razorpay_subscription_id: string;
  razorpay_signature: string;
}

declare global {
  interface Window {
    Razorpay?: new (options: {
      key: string;
      subscription_id: string;
      name: string;
      description: string;
      prefill?: { email?: string };
      handler: (response: RazorpayResponse) => void;
      modal?: { ondismiss?: () => void };
      theme?: { color?: string };
    }) => { open(): void };
  }
}

let checkoutScript: Promise<boolean> | null = null;
function loadRazorpayCheckout(): Promise<boolean> {
  if (typeof window === "undefined") return Promise.resolve(false);
  if (window.Razorpay) return Promise.resolve(true);
  if (checkoutScript) return checkoutScript;
  checkoutScript = new Promise((resolve) => {
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.async = true;
    script.onload = () => resolve(Boolean(window.Razorpay));
    script.onerror = () => resolve(false);
    document.head.appendChild(script);
  });
  return checkoutScript;
}

/** Browser adapter only: it gets a public Test Mode key + server-made subscription ID, never a secret or entitlement. */
export function RazorpayCheckout({ keyId, interval }: { keyId: string; interval: BillingInterval }) {
  const router = useRouter();
  const inFlight = useRef(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<{ variant: "success" | "destructive" | "info"; text: string } | null>(null);

  async function start() {
    if (inFlight.current) return;
    inFlight.current = true;
    setLoading(true);
    setMessage(null);
    let opened = false;
    try {
      const result = await createBillingCheckoutAction({ billingInterval: interval });
      if (!result.ok) {
        setMessage({ variant: result.code === "pending" ? "info" : "destructive", text: result.message });
        if (result.code === "pending") router.refresh();
        return;
      }
      if (result.checkout.keyId !== keyId || !(await loadRazorpayCheckout()) || !window.Razorpay) {
        setMessage({ variant: "destructive", text: "Secure checkout could not be loaded. Please try again." });
        return;
      }
      const checkout = result.checkout;
      const checkoutWindow = new window.Razorpay({
        key: checkout.keyId,
        subscription_id: checkout.subscriptionId,
        name: checkout.displayName,
        description: checkout.description,
        prefill: checkout.prefill,
        theme: { color: "#2563eb" },
        modal: { ondismiss: () => { inFlight.current = false; setLoading(false); setMessage({ variant: "info", text: "Checkout was cancelled. Your plan has not changed." }); } },
        handler: async (response) => {
          setLoading(true);
          try {
            const verified = await verifyBillingCheckoutAction({ checkoutSessionId: checkout.checkoutSessionId, ...response });
            setMessage({ variant: verified.ok ? (verified.status === "ACTIVE" ? "success" : "info") : "destructive", text: verified.message });
            if (verified.ok) router.refresh();
          } catch {
            setMessage({ variant: "destructive", text: "Payment verification could not be completed. Your plan has not changed." });
          } finally {
            setLoading(false);
            inFlight.current = false;
          }
        },
      });
      checkoutWindow.open();
      opened = true;
      // The Razorpay handler/dismiss callback owns the final state; keep the
      // local control disabled while the hosted checkout is open.
    } catch {
      setMessage({ variant: "destructive", text: "Secure checkout could not be started. Please try again." });
    } finally {
      if (!opened) inFlight.current = false;
    }
  }

  return (
    <div className="space-y-2">
      <Button type="button" variant="primary" fullWidth loading={loading} onClick={() => void start()}>
        <CreditCard aria-hidden /> Upgrade to Plus
      </Button>
      {message ? <Alert variant={message.variant}><AlertTitle>{message.variant === "success" ? "Verified" : message.variant === "info" ? "Billing update" : "Checkout unavailable"}</AlertTitle><AlertDescription>{message.text}</AlertDescription></Alert> : null}
    </div>
  );
}
