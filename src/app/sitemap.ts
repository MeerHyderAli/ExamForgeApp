import type { MetadataRoute } from "next";

import { PUBLIC_ROUTES, absoluteUrl } from "@/lib/seo";

/**
 * sitemap.xml (Phase 30).
 *
 * Built from the explicit `PUBLIC_ROUTES` allowlist in `@/lib/seo`, so a route
 * can only appear here if a human opted it in. No user-specific or
 * authenticated URL is ever emitted — there are no per-user public pages in
 * this product, and there must not be.
 *
 * `lastModified` is intentionally omitted rather than set to `new Date()`:
 * a build timestamp is not a content-modification date, and emitting one on
 * every request would tell crawlers these pages change constantly when they
 * do not.
 */
export const dynamic = "force-dynamic";

export default function sitemap(): MetadataRoute.Sitemap {
  return PUBLIC_ROUTES.map((route) => ({
    url: absoluteUrl(route.path),
    changeFrequency: route.changeFrequency,
    priority: route.priority,
  }));
}
