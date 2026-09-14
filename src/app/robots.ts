import type { MetadataRoute } from "next";

import { NON_INDEXABLE_PREFIXES, SITE_URL, absoluteUrl } from "@/lib/seo";

/**
 * robots.txt (Phase 30).
 *
 * This is a crawler-cooperation signal, NOT a security control. Private routes
 * are protected by authentication, server-side guards and RLS; the disallow
 * list here only keeps well-behaved crawlers from wasting budget on routes that
 * would redirect them to the login page anyway.
 *
 * Note the deliberate consequence: listing a prefix here discloses that the
 * path exists. That is acceptable — these are unguessable-to-nobody app routes
 * with no secret in the path itself, and never a user-specific URL.
 */
export const dynamic = "force-dynamic";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: NON_INDEXABLE_PREFIXES.map((prefix) => `${prefix}/`),
      },
    ],
    sitemap: absoluteUrl("/sitemap.xml"),
    host: SITE_URL,
  };
}
