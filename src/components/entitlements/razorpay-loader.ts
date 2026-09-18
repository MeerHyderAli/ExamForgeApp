export const RAZORPAY_CHECKOUT_SCRIPT_ID = "examforge-razorpay-checkout-sdk";
const RAZORPAY_CHECKOUT_SCRIPT_URL = "https://checkout.razorpay.com/v1/checkout.js";

export interface RazorpayScriptElement {
  id: string;
  src: string;
  async: boolean;
  onload: (() => void) | null;
  onerror: (() => void) | null;
  remove?: () => void;
}

export interface RazorpayScriptDocument {
  getElementById(id: string): RazorpayScriptElement | null;
  createElement(tag: "script"): RazorpayScriptElement;
  head: { appendChild(node: RazorpayScriptElement): unknown };
}

export interface RazorpayCheckoutWindow {
  Razorpay?: unknown;
}

let loading: Promise<boolean> | null = null;

export function razorpayCheckoutScriptUrl(): string {
  return RAZORPAY_CHECKOUT_SCRIPT_URL;
}

/**
 * Loads the optional public Checkout SDK once. A rejected/blocked load removes
 * only our own script and clears the shared promise, so a later user click can
 * retry instead of being permanently stuck until a full-page reload.
 */
export function ensureRazorpayCheckout(
  documentRef: RazorpayScriptDocument,
  windowRef: RazorpayCheckoutWindow
): Promise<boolean> {
  if (windowRef.Razorpay) return Promise.resolve(true);
  if (loading) return loading;

  let script: RazorpayScriptElement;
  const promise = new Promise<boolean>((resolve) => {
    script = documentRef.createElement("script");
    script.id = RAZORPAY_CHECKOUT_SCRIPT_ID;
    script.src = razorpayCheckoutScriptUrl();
    script.async = true;
    script.onload = () => resolve(Boolean(windowRef.Razorpay));
    script.onerror = () => resolve(false);
    documentRef.head.appendChild(script);
  });
  loading = promise;
  void promise.then((loaded) => {
    if (!loaded && loading === promise) {
      loading = null;
      script.remove?.();
    }
  });
  return promise;
}

/** Test-only reset; production code has no reason to call this. */
export function resetRazorpayLoaderForTests(): void {
  loading = null;
}

/**
 * Shape of the `error` object Razorpay Checkout passes to a `payment.failed`
 * listener. Only the sanitized machine fields are read; descriptions and any
 * card/VPA/OTP data are never inspected or surfaced.
 */
export interface RazorpayCheckoutFailure {
  code?: unknown;
  reason?: unknown;
}

/**
 * Maps an in-checkout payment failure to a safe, actionable student message.
 * Razorpay owns all VPA/card validation; this only translates its sanitized
 * `code`/`reason` into guidance and never claims the plan changed. In Test Mode
 * an invalid VPA is nudged toward the documented Razorpay test UPI ID without
 * hardcoding that ID into the production UI.
 */
export function describeRazorpayCheckoutFailure(error: RazorpayCheckoutFailure | null | undefined, testMode: boolean): string {
  const reason = typeof error?.reason === "string" ? error.reason : "";
  const code = typeof error?.code === "string" ? error.code : "";
  if (reason === "invalid_vpa") {
    return testMode
      ? "Razorpay rejected the UPI ID. In Test Mode, use the documented Razorpay test UPI ID."
      : "Razorpay rejected the UPI ID. Please enter a valid UPI ID and try again.";
  }
  if (code === "SERVER_ERROR") {
    return "Razorpay could not complete this payment. Please retry. Your plan has not changed.";
  }
  return "Razorpay could not complete this payment. Your plan has not changed. Please try again.";
}

/** A public Test Mode key ID always begins with this prefix; the key ID is not a secret. */
export function isRazorpayTestKey(keyId: string): boolean {
  return keyId.startsWith("rzp_test_");
}

