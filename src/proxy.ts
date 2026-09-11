import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";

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
  "/student-corner",
  "/important-questions",
  "/answers",
  "/exam-prep",
  "/ask",
  "/assistant",
  "/quiz",
  "/saved",
  "/performance",
  "/study-plan",
  "/readiness",
  "/progress",
  "/profile",
  "/admin",
] as const;

function isProtectedPath(pathname: string): boolean {
  return PROTECTED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
}

export async function proxy(request: NextRequest) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  // Supabase not configured yet — skip auth handling. Auth-dependent pages
  // surface a clear "configuration required" state via the app error
  // boundary instead of failing every request here.
  if (!supabaseUrl || !supabaseAnonKey) {
    return NextResponse.next();
  }

  const response = NextResponse.next({ request });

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
    return NextResponse.redirect(redirectUrl);
  }

  return response;
}

export const config = {
  // Run on all routes except static assets.
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|icon.svg|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|css|js|map|txt|woff2?)$).*)",
  ],
};
