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
