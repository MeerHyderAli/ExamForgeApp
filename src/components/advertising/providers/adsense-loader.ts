export const ADSENSE_SCRIPT_ID = "examforge-adsense-sdk";
const ADSENSE_SCRIPT_ORIGIN = "https://pagead2.googlesyndication.com";

export interface AdSenseScriptElement {
  id: string;
  src: string;
  async: boolean;
  crossOrigin: string | null;
  onload: (() => void) | null;
  onerror: (() => void) | null;
  remove?: () => void;
}

export interface AdSenseScriptDocument {
  getElementById(id: string): AdSenseScriptElement | null;
  createElement(tag: "script"): AdSenseScriptElement;
  head: { appendChild(node: AdSenseScriptElement): unknown };
}

export interface AdSenseWindow {
  adsbygoogle?: unknown[];
}

export interface AdSenseScriptProvider {
  clientId: string;
}

let loading: Promise<void> | null = null;

/** The only module that knows AdSense's script URL and global queue. */
export function adSenseScriptUrl(clientId: string): string {
  return `${ADSENSE_SCRIPT_ORIGIN}/pagead/js/adsbygoogle.js?client=${encodeURIComponent(clientId)}`;
}

/**
 * Asynchronously loads the provider only after entitlement, placement and
 * consent gates have passed. The shared promise plus id guard prevent duplicate
 * insertion across multiple eligible placements.
 */
export function ensureAdSenseScript(documentRef: AdSenseScriptDocument, provider: AdSenseScriptProvider): Promise<void> {
  if (loading) return loading;
  if (documentRef.getElementById(ADSENSE_SCRIPT_ID)) return Promise.resolve();

  let script: AdSenseScriptElement;
  const promise = new Promise<void>((resolve, reject) => {
    script = documentRef.createElement("script");
    script.id = ADSENSE_SCRIPT_ID;
    script.async = true;
    script.crossOrigin = "anonymous";
    script.src = adSenseScriptUrl(provider.clientId);
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("Advertising provider script unavailable."));
    documentRef.head.appendChild(script);
  });
  loading = promise;
  void promise.catch(() => {
    // Failed optional provider loads must be retryable and leave no stale tag.
    if (loading === promise) loading = null;
    script.remove?.();
  });
  return promise;
}

/** A provider queue error is optional content failure, never an app failure. */
export function requestAdSenseSlot(windowRef: AdSenseWindow): boolean {
  try {
    const queue = (windowRef.adsbygoogle ??= []);
    queue.push({});
    return true;
  } catch {
    return false;
  }
}

/** Test-only reset; production code has no reason to call this. */
export function resetAdSenseLoaderForTests(): void {
  loading = null;
}
