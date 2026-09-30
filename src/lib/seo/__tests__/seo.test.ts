/**
 * Phase 30 — public SEO boundary.
 *
 * These tests exist to stop three specific regressions:
 *   1. a private/authenticated route becoming indexable,
 *   2. personal academic data leaking into crawler-visible metadata,
 *   3. copy that claims official VTU results/ranking (Phase 29 NO-GO).
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import robots from "@/app/robots";
import sitemap from "@/app/sitemap";
import {
  NON_INDEXABLE_PREFIXES,
  PUBLIC_ROUTES,
  absoluteUrl,
  noIndexMetadata,
  publicMetadata,
  websiteJsonLd,
} from "@/lib/seo";

describe("Phase 30 — public route allowlist", () => {
  it("only lists genuinely public routes and never a private prefix", () => {
    // Widened to `string` deliberately: with the `as const` literal types TS
    // proves these sets are disjoint and rejects the comparison outright. That
    // compile-time proof is the real guarantee; this keeps a runtime guard for
    // future edits that relax the types.
    const privatePrefixes: readonly string[] = NON_INDEXABLE_PREFIXES;
    for (const route of PUBLIC_ROUTES) {
      const path: string = route.path;
      const isPrivate = privatePrefixes.some(
        (prefix) => path === prefix || path.startsWith(`${prefix}/`)
      );
      assert.equal(isPrivate, false, `${path} is under a non-indexable prefix`);
    }
  });

  it("covers every public surface the product actually exposes", () => {
    const paths = PUBLIC_ROUTES.map((r) => r.path);
    assert.deepEqual(
      [...paths].sort(),
      ["/", "/calculators/cgpa", "/calculators/cgpa-target", "/calculators/sgpa", "/plans"]
    );
  });

  it("never exposes a user-specific or dynamic URL segment", () => {
    for (const route of PUBLIC_ROUTES) {
      assert.doesNotMatch(route.path, /\[|\]|:|\?/, `${route.path} looks parameterised`);
    }
  });

  it("keeps every protected academic surface non-indexable", () => {
    for (const prefix of [
      "/dashboard", "/my-semester", "/search", "/subjects", "/student-corner", "/pyqs",
      "/important-questions", "/answers", "/exam-prep", "/study-plan", "/performance",
      "/readiness", "/results", "/support", "/profile", "/admin",
    ]) {
      assert.ok(NON_INDEXABLE_PREFIXES.includes(prefix as (typeof NON_INDEXABLE_PREFIXES)[number]), `${prefix} must stay non-indexable`);
    }
  });
});

describe("Phase 30 — sitemap.xml", () => {
  it("emits absolute URLs for exactly the allowlisted public routes", () => {
    const entries = sitemap();
    assert.equal(entries.length, PUBLIC_ROUTES.length);
    for (const entry of entries) {
      assert.match(entry.url, /^https?:\/\//, "sitemap URLs must be absolute");
    }
    assert.deepEqual(
      entries.map((e) => e.url).sort(),
      PUBLIC_ROUTES.map((r) => absoluteUrl(r.path)).sort()
    );
  });

  it("contains no authenticated or academic-data route", () => {
    const urls = sitemap().map((e) => e.url);
    for (const prefix of NON_INDEXABLE_PREFIXES) {
      for (const url of urls) {
        assert.doesNotMatch(
          new URL(url).pathname,
          new RegExp(`^${prefix}(/|$)`),
          `${url} exposes ${prefix}`
        );
      }
    }
  });
});

describe("Phase 30 — robots.txt", () => {
  it("disallows every protected prefix and points at the sitemap", () => {
    const result = robots();
    const rule = Array.isArray(result.rules) ? result.rules[0] : result.rules;
    const disallow = [rule?.disallow ?? []].flat();
    for (const prefix of NON_INDEXABLE_PREFIXES) {
      assert.ok(
        disallow.includes(`${prefix}/`),
        `robots.txt does not disallow ${prefix}`
      );
    }
    assert.match(String(result.sitemap), /\/sitemap\.xml$/);
  });

  it("still allows the public root so the site can be indexed at all", () => {
    const result = robots();
    const rule = Array.isArray(result.rules) ? result.rules[0] : result.rules;
    assert.equal([rule?.allow ?? []].flat()[0], "/");
  });
});

describe("Phase 30 — metadata safety", () => {
  it("marks public pages indexable with a canonical URL", () => {
    const meta = publicMetadata({
      title: "SGPA calculator",
      description: "Credit-weighted SGPA calculator.",
      path: "/calculators/sgpa",
    });
    assert.equal(meta.robots && typeof meta.robots === "object" && meta.robots.index, true);
    assert.equal(meta.alternates?.canonical, absoluteUrl("/calculators/sgpa"));
    assert.ok(meta.openGraph);
    assert.ok(meta.twitter);
  });

  it("marks private pages noindex/nofollow and withholds any description", () => {
    const meta = noIndexMetadata("Results");
    assert.ok(meta.robots && typeof meta.robots === "object");
    assert.equal((meta.robots as { index: boolean }).index, false);
    assert.equal((meta.robots as { follow: boolean }).follow, false);
    assert.equal(meta.description, undefined);
  });

  it("keeps personal academic identifiers out of generated public metadata", () => {
    const serialised = JSON.stringify([
      publicMetadata({ title: "Plans", description: "Compare plans.", path: "/plans" }),
      websiteJsonLd(),
    ]);
    assert.doesNotMatch(serialised, /\bUSN\b|\bSGPA\b|\bCGPA\b|marks|grade card|subscription|razorpay|payment/i);
  });
});

describe("Phase 30 — structured data honesty", () => {
  it("is valid JSON with only WebSite and SoftwareApplication nodes", () => {
    const parsed = JSON.parse(websiteJsonLd()) as {
      "@context": string;
      "@graph": { "@type": string }[];
    };
    assert.equal(parsed["@context"], "https://schema.org");
    assert.deepEqual(
      parsed["@graph"].map((n) => n["@type"]).sort(),
      ["SoftwareApplication", "WebSite"]
    );
  });

  it("asserts no rating, review, endorsement, or FAQ markup", () => {
    const raw = websiteJsonLd();
    assert.doesNotMatch(
      raw,
      /aggregateRating|ratingValue|reviewCount|Review|FAQPage|Question|accreditedBy|award/i
    );
  });

  it("makes no official-VTU or ranking claim (Phase 29 NO-GO)", () => {
    const raw = `${websiteJsonLd()} ${JSON.stringify(
      publicMetadata({ title: "Plans", description: "Compare plans.", path: "/plans" })
    )}`;
    assert.doesNotMatch(raw, /official VTU|rank list|university rank|class rank|your rank/i);
  });
});
