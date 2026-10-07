/**
 * Phase 46 — authenticated app failure/not-available boundaries.
 *
 * These two boundaries are the last thing a student sees when a page throws
 * or calls `notFound()`, so they are the final place internal detail could
 * leak. The tests assert they stay generic, stay distinguishable from one
 * another, and always offer a recovery path.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { renderToStaticMarkup } from "react-dom/server";
import { AppRouterContext, type AppRouterInstance } from "next/dist/shared/lib/app-router-context.shared-runtime";

import AppError from "@/app/(protected)/(app)/error";
import AppNotFound from "@/app/(protected)/(app)/not-found";

const router = { push: () => {}, replace: () => {}, back: () => {}, forward: () => {}, refresh: () => {}, prefetch: () => Promise.resolve() } as unknown as AppRouterInstance;
const html = (el: React.ReactElement) => renderToStaticMarkup(<AppRouterContext.Provider value={router}>{el}</AppRouterContext.Provider>);

/** Fragments that must never reach a student-facing failure screen. */
const LEAKS = [
  "PGRST",
  "23505",
  "SQLSTATE",
  "supabase",
  "service_role",
  "r2.cloudflarestorage.com",
  "rzp_test_",
  "razorpay",
  "at Object.<anonymous>",
  "/home/",
  "src/features",
  "AbortError",
];

describe("authenticated app failure boundary", () => {
  const boundaryError = Object.assign(
    new Error('relation "public.documents" does not exist (SQLSTATE 42P01) at /home/app/src/features/pyqs/core.ts'),
    { digest: "4242424242" }
  );

  it("shows a generic, recoverable message without internal detail", () => {
    const markup = html(<AppError error={boundaryError} reset={() => {}} />);
    assert.match(markup, /We couldn&#x27;t load this page|We couldn't load this page/);
    assert.match(markup, /Nothing was changed/);
    assert.match(markup, /Try again/);
    assert.match(markup, /href="\/dashboard"/);
  });

  it("never renders the thrown error, its digest or a stack", () => {
    const markup = html(<AppError error={boundaryError} reset={() => {}} />).toLowerCase();
    assert.equal(markup.includes("42p01"), false);
    assert.equal(markup.includes("4242424242"), false);
    assert.equal(markup.includes("does not exist"), false);
    for (const leak of LEAKS) assert.equal(markup.includes(leak.toLowerCase()), false, `leaked: ${leak}`);
  });
});

describe("authenticated app not-available boundary", () => {
  it("explains a missing or out-of-scope item without suggesting a server failure", () => {
    const markup = html(<AppNotFound />);
    assert.match(markup, /isn&#x27;t available|isn't available/);
    assert.match(markup, /no longer published|no longer exists/);
    assert.match(markup, /href="\/dashboard"/);
    assert.match(markup, /href="\/search"/);
    // A 404 must not be dressed up as a transient error the user should retry.
    assert.equal(/Try again/.test(markup), false);
  });

  it("does not reveal whether the record exists for another student", () => {
    const markup = html(<AppNotFound />).toLowerCase();
    for (const leak of LEAKS) assert.equal(markup.includes(leak.toLowerCase()), false, `leaked: ${leak}`);
    assert.equal(markup.includes("another student"), false);
    assert.equal(markup.includes("permission"), false);
  });

  it("is distinguishable from the failure boundary", () => {
    const failure = html(<AppError error={new Error("boom")} reset={() => {}} />);
    const missing = html(<AppNotFound />);
    assert.notEqual(failure, missing);
    assert.equal(failure.includes("isn&#x27;t available"), false);
  });
});
