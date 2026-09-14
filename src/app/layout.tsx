import type { Metadata } from "next";
import { headers } from "next/headers";
// Self-hosted Geist fonts (Vercel) — the same design default as
// next/font/google's Geist, but bundled from node_modules so no network
// fetch is needed at build time.
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import "./globals.css";

import { THEME_BOOT_SCRIPT } from "@/components/ui/theme-toggle";
import { APP_DESCRIPTION, APP_NAME, APP_TAGLINE } from "@/lib/constants";
import { SITE_URL } from "@/lib/seo";

export const metadata: Metadata = {
  // Resolves relative canonical/Open Graph URLs. Set NEXT_PUBLIC_SITE_URL in
  // production, or canonicals would point at localhost (see docs/DEPLOYMENT.md).
  metadataBase: new URL(SITE_URL),
  title: {
    default: `${APP_NAME} — ${APP_TAGLINE}`,
    template: `%s | ${APP_NAME}`,
  },
  description: APP_DESCRIPTION,
  applicationName: APP_NAME,
  // Default to NOT indexable. Most routes in this app are authenticated and
  // carry academic data; public pages opt back in explicitly via
  // `publicMetadata()`. Failing closed means a new route cannot be indexed by
  // accident — only by deliberate choice.
  robots: { index: false, follow: false },
  formatDetection: { telephone: false, address: false, email: false },
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  // CSP nonce minted by src/proxy.ts. Reading headers() makes every route
  // dynamic, which nonce-based CSP requires anyway (a static shell could not
  // carry a per-request nonce). No route here is user-independent enough to
  // be worth a static exception.
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  return (
    <html
      lang="en"
      className={`${GeistSans.variable} ${GeistMono.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <head>
        <script nonce={nonce} dangerouslySetInnerHTML={{ __html: THEME_BOOT_SCRIPT }} />
      </head>
      <body className="flex min-h-full flex-col">
        <a href="#main" className="bg-primary text-primary-foreground sr-only rounded-lg px-3 py-2 focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[100]">
          Skip to content
        </a>
        {children}
      </body>
    </html>
  );
}
