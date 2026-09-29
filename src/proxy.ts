import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";

import { getAdvertisingConfig } from "@/lib/advertising/config";
import { advertisingCspSources, type AdvertisingCspSources } from "@/lib/advertising/csp";

/**
 * Next.js proxy (the renamed `middleware`) — runs before every matched
 * request on the server.
 *
 * Responsibilities:
 * 1. Refresh the Supabase auth session so expiring access tokens are
 *    renewed server-side (writes updated cookies to the response).
 * 2. Redirect unauthenticated users away from protected routes.
 *
 * Route-level server components (see `src/features/auth/guards.ts`) remain
 * the authoritative check for rendering; the proxy only adds fast redirects
 * and token refresh.
 */

const PROTECTED_PREFIXES = [
  "/dashboard",
  "/onboarding",
  "/my-semester",
  "/search",
  "/student-corner",
  "/pyqs",
  "/important-questions",
  "/answers",
  "/exam-prep",
  "/ask",
  "/assistant",
  "/quiz",
  "/saved",
  "/performance",
  "/study-plan",
  "/subjects",
  "/readiness",
  "/progress",
  "/results",
  "/profile",
  "/support",
  "/admin",
] as const;

/**
 * Content-Security-Policy (Phase 23). Per-request nonce: Next.js reads the
 * `'nonce-…'` token from the request's CSP header and stamps it on every
 * framework/bundle/inline script it emits; the root layout stamps the same
 * nonce on the theme boot script. `'strict-dynamic'` lets nonce'd scripts
 * load their own chunks without allow-listing hosts.
 *
 * - script-src: nonce + strict-dynamic (dev additionally needs unsafe-eval
 *   for React's error-stack reconstruction — never in production).
 * - style-src 'unsafe-inline': React/Radix emit `style=""` attributes in
 *   SSR HTML (progress bars, popover positioning). A style nonce does not
 *   cover attributes, and style injection is not a script-execution vector.
 * - connect-src: self + the Supabase origin (browser client on the
 *   password-reset page; @supabase/ssr in the browser). Dev adds ws: for HMR.
 * - R2 signed URLs are top-level navigations (window.open / <a download>),
 *   not fetches, so they need no CSP allowance.
 * - Frames are denied except Razorpay's configured Test Mode Checkout; objects
 *   and remote images/fonts remain denied (Geist is self-hosted).
 */
function buildCsp(nonce: string, supabaseUrl: string | undefined, advertising: AdvertisingCspSources): string {
  const dev = process.env.NODE_ENV === "development";
  const supabaseOrigin = (() => {
    try {
      return supabaseUrl ? new URL(supabaseUrl).origin : "";
    } catch {
      return "";
    }
  })();
  return [
    "default-src 'self'",
    // Razorpay Checkout is loaded only by the configured Test Mode billing UI.
    // Its public SDK is isolated from app authorization and carries no secret.
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic' https://checkout.razorpay.com ${advertising.script.join(" ")}${dev ? " 'unsafe-eval'" : ""}`.trim(),
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' blob: data: ${advertising.image.join(" ")}`.trim(),
    "font-src 'self'",
    `connect-src 'self' ${supabaseOrigin} ${advertising.connect.join(" ")}${dev ? " ws: wss:" : ""}`.trim(),
    `frame-src https://api.razorpay.com https://checkout.razorpay.com ${advertising.frame.join(" ")}`.trim(),
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
}

function isProtectedPath(pathname: string): boolean {
  return PROTECTED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
}

export async function proxy(request: NextRequest) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  // CSP nonce: must reach the renderer via the *request* headers (Next reads
  // it from there) and the browser via the response headers.
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  // Provider origins are added only for a complete, valid AdSense setup.
  // This keeps the default policy unchanged and never uses wildcards.
  const csp = buildCsp(nonce, supabaseUrl, advertisingCspSources(getAdvertisingConfig()));
  request.headers.set("x-nonce", nonce);
  request.headers.set("content-security-policy", csp);

  // Supabase not configured yet — skip auth handling. Auth-dependent pages
  // surface a clear "configuration required" state via the app error
  // boundary instead of failing every request here.
  if (!supabaseUrl || !supabaseAnonKey) {
    const bare = NextResponse.next({ request });
    bare.headers.set("Content-Security-Policy", csp);
    return bare;
  }

  const response = NextResponse.next({ request });
  response.headers.set("Content-Security-Policy", csp);

  const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        cookiesToSet.forEach(({ name, value, options }) => {
          // Keep the in-flight request consistent for any downstream logic.
          request.cookies.set(name, value);
          response.cookies.set(name, value, options);
        });
        // Auth cookie writes must never be cached by CDNs/reverse proxies.
        Object.entries(headers).forEach(([key, value]) =>
          response.headers.set(key, value)
        );
      },
    },
  });

  // IMPORTANT: do not remove — validates/refreshes the session token and
  // writes any updated cookies to the response.
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user && isProtectedPath(request.nextUrl.pathname)) {
    const redirectUrl = request.nextUrl.clone();
    redirectUrl.pathname = "/auth/login";
    redirectUrl.search = "";
    redirectUrl.searchParams.set("next", request.nextUrl.pathname);
    const redirectResponse = NextResponse.redirect(redirectUrl);
    redirectResponse.headers.set("Content-Security-Policy", csp);
    return redirectResponse;
  }

  return response;
}

export const config = {
  // Run on all routes except static assets and the dependency-free health
  // check (which must not touch Supabase).
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|icon.svg|api/health|api/webhooks/razorpay|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|css|js|map|txt|woff2?)$).*)",
  ],
};
