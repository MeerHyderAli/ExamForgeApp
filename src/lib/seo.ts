/**
 * Public SEO helpers (Phase 30).
 *
 * Scope rule: this module may only ever describe **public, non-personalised**
 * routes. Metadata is served to crawlers and social scrapers, so it must never
 * carry user names, USNs, marks, SGPA/CGPA, result data, AI conversations,
 * subscription/payment identifiers, or internal IDs. Private routes get
 * `noIndexMetadata()` instead of a description.
 *
 * Every claim made here must be true of the shipped product. Phase 29 concluded
 * NO-GO on ranking, so no copy may imply official VTU results, rank lists, or
 * any university endorsement.
 */
import type { Metadata } from "next";

import { APP_DESCRIPTION, APP_NAME, APP_TAGLINE } from "@/lib/constants";

/**
 * Absolute origin used for canonical URLs and Open Graph. Configured with
 * `NEXT_PUBLIC_SITE_URL`. The localhost fallback keeps dev/test deterministic;
 * a deployment must set the real origin (see docs/DEPLOYMENT.md) or canonicals
 * would point at localhost.
 */
export const SITE_URL: string = (() => {
  const raw = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (!raw) return "http://localhost:3000";
  try {
    // Normalise away any trailing slash so `${SITE_URL}${path}` is stable.
    return new URL(raw).origin;
  } catch {
    return "http://localhost:3000";
  }
})();

export function absoluteUrl(path = "/"): string {
  return new URL(path, SITE_URL).toString();
}

/**
 * The complete set of genuinely public, indexable routes.
 *
 * Deliberately a hand-maintained allowlist rather than a filesystem crawl:
 * indexing is a security-adjacent decision, so a new route must be *explicitly*
 * opted in by a human. A crawl would silently index whatever gets added next.
 *
 * Auth routes (`/auth/*`) are intentionally excluded — they are publicly
 * reachable but have no search value and should not compete with `/`.
 */
export const PUBLIC_ROUTES = [
  { path: "/", changeFrequency: "monthly", priority: 1.0 },
  { path: "/plans", changeFrequency: "monthly", priority: 0.8 },
  { path: "/calculators/sgpa", changeFrequency: "yearly", priority: 0.7 },
  { path: "/calculators/cgpa", changeFrequency: "yearly", priority: 0.7 },
  { path: "/calculators/cgpa-target", changeFrequency: "yearly", priority: 0.6 },
] as const satisfies readonly {
  path: string;
  changeFrequency: "yearly" | "monthly" | "weekly";
  priority: number;
}[];

/**
 * Route prefixes that must never be indexed. Mirrors the proxy's protected
 * prefixes plus auth pages.
 *
 * This is a *defence-in-depth* signal only. Authentication, server-side guards
 * and RLS are what actually protect this data; robots directives are a
 * crawler-cooperation mechanism and are never a security control.
 */
export const NON_INDEXABLE_PREFIXES = [
  "/dashboard", "/onboarding", "/my-semester", "/search", "/student-corner", "/pyqs", "/important-questions",
  "/answers", "/exam-prep", "/subjects", "/ask", "/assistant", "/quiz", "/saved",
  "/performance", "/study-plan", "/readiness", "/progress", "/results",
  "/profile", "/support", "/admin", "/auth", "/api",
] as const;

/**
 * Metadata for a public page: canonical + Open Graph + Twitter.
 * `title` is passed through the root layout's `%s | APP_NAME` template.
 */
export function publicMetadata(input: {
  title: string;
  description: string;
  path: string;
  /** Set only for the site root, which uses the untemplated absolute title. */
  absoluteTitle?: string;
}): Metadata {
  const url = absoluteUrl(input.path);
  const ogTitle = input.absoluteTitle ?? `${input.title} | ${APP_NAME}`;
  return {
    title: input.absoluteTitle ? { absolute: input.absoluteTitle } : input.title,
    description: input.description,
    alternates: { canonical: url },
    openGraph: {
      type: "website",
      siteName: APP_NAME,
      title: ogTitle,
      description: input.description,
      url,
      locale: "en_IN",
    },
    twitter: {
      card: "summary",
      title: ogTitle,
      description: input.description,
    },
    robots: { index: true, follow: true },
  };
}

/**
 * Metadata for an authenticated/private page. Applies `noindex, nofollow` and
 * carries no description, so nothing about a user's academic data can leak
 * into a crawler's index or a social preview.
 */
export function noIndexMetadata(title: string): Metadata {
  return {
    title,
    robots: { index: false, follow: false, nocache: true },
  };
}

/**
 * JSON-LD for the site root.
 *
 * Only verifiable facts: the site itself and the application's identity. No
 * ratings, reviews, testimonials, accreditation, endorsement, or FAQ markup —
 * none of that is real, and fabricating it would be both a policy violation
 * and a lie to users.
 *
 * `offers` is omitted deliberately: a Free tier exists, but asserting price
 * structure in structured data is a commercial claim that should be reviewed
 * before publication.
 */
export function websiteJsonLd(): string {
  return JSON.stringify({
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebSite",
        "@id": `${SITE_URL}/#website`,
        url: SITE_URL,
        name: APP_NAME,
        description: APP_DESCRIPTION,
        inLanguage: "en-IN",
      },
      {
        "@type": "SoftwareApplication",
        "@id": `${SITE_URL}/#app`,
        name: APP_NAME,
        applicationCategory: "EducationalApplication",
        operatingSystem: "Web",
        url: SITE_URL,
        description: APP_TAGLINE,
      },
    ],
  });
}
