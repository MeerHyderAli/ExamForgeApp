# Phase 31 — Monetization, advertising, and performance diagnostic

**Date:** 2026-09-14  
**Scope:** targeted reliability, conversion clarity, advertising-policy verification, and
server-rendering/navigation diagnostics. This is **not** a live-payment or real-advertising
launch record.

## Status legend

- **VERIFIED** — executed in this workspace with the evidence stated.
- **BLOCKED** — requires credentials, a deployed environment, or browser tooling absent here.
- **NOT TESTED** — intentionally not represented as completed.
- **NOT APPLICABLE** — outside this phase or deliberately unsupported.

## Executive diagnosis

### Why Plus payment initiation appeared to have no buttons

**VERIFIED — two separate conditions were responsible.**

1. This sandbox has no complete Razorpay Test Mode configuration or private database
   mutation capability. Checkout is deliberately fail-closed in that state; it must not
   open a provider UI that cannot be safely verified.
2. The prior incomplete-setup pricing state explained the absence in prose but offered
   no visible action control. It was therefore easy to read as “there is no Plus payment
   option.” The page now shows a visible, disabled **Upgrade to Plus** control for every
   signed-in Free billing option, with the exact explanation that secure Test Mode setup
   is unavailable. It does not fake a checkout or block Free access.

When setup is complete, checkout controls are rendered only for a signed-in user without
an existing lifecycle state. Signed-out people receive **Sign in to upgrade**. Current
Plus/pending/paused users receive **Manage subscription**, not a second checkout CTA.

Additional reproducible provider-preflight defects were addressed:

- **VERIFIED:** a Razorpay Plan must now match the displayed offer’s ID, INR price **and
  cadence** before a provider subscription is created: Monthly = `monthly/1`, Semester
  = `monthly/6`, Annual = `yearly/1`. A price-only match could otherwise represent a
  different recurring product.
- **VERIFIED:** a newly created local checkout claim that fails *before* any provider
  creation attempt (for example invalid local offer/provider-plan validation) is released
  by the owner-only `billing_abandon_unprepared_checkout` RPC. It cannot delete a claim
  that has a provider subscription ID, so uncertainty after a provider call remains
  protected rather than retried blindly.
- **VERIFIED by focused unit test:** a blocked/transient Razorpay Checkout SDK load clears
  only the component’s failed script/promise, permitting a later explicit click to retry.
  Concurrent clicks still share one in-flight request.

No live payment, Test payment, Razorpay plan lookup, browser Checkout callback,
subscription cancellation, or webhook delivery was performed. Those remain **BLOCKED**,
not failed or successful.

### Why advertising was invisible

**VERIFIED — invisibility is normally intentional and fail-closed.** Advertising defaults
to `EXAMFORGE_AD_PROVIDER=none`. Even with a provider setting, the server renders no slot
for an invalid/partial configuration, an unconfirmed entitlement resolution, an
unconfigured placement, unknown/denied consent (real provider), a current Plus account,
or any prohibited route. `test` is a labelled no-network development fixture and is
explicitly invalid in `NODE_ENV=production`; it can never make a production build show a
fake ad.

The previous local production probe was discarded because it did not verify fixture SQL,
HTTP status, redirects, or the session cookie. It is not evidence either way.

A corrected local development-only probe was subsequently run using a real-migration
PGlite mock Supabase, an onboarded fixture, manual status assertions, and
`EXAMFORGE_AD_PROVIDER=test`:

| Scenario | Result |
| --- | --- |
| Confirmed Free `/dashboard` | **VERIFIED:** labelled `data-ad-provider="test"` no-network slot |
| Confirmed Free `/student-corner` | **VERIFIED:** labelled `data-ad-provider="test"` no-network slot |
| `/quiz` prohibited surface | **VERIFIED:** no ad/provider markup |
| Current `PLUS` + `ACTIVE` entitlement on `/dashboard` | **VERIFIED:** no ad/provider markup |

This verifies application policy and the safe development fixture only. No network ad was
requested or served. Real CMP behavior, ad-provider fill, browser network/CSP behavior,
and deployed eligibility are **BLOCKED**.

### Sign-in, navigation, and server-response lag

**VERIFIED observations:** protected requests pass through `src/proxy.ts`, which validates
or refreshes the Supabase user before rendering. The protected layout then remains the
authoritative session/onboarding guard. Mock logs show more than one auth/profile read on
some protected renders: proxy token refresh and the route/layout guard are distinct
security responsibilities. This phase did not remove either because doing so would weaken
session validation without evidence of a meaningful user-facing gain.

Targeted, low-risk waterfall and feedback fixes were made:

- `getProfileWithAcademics()` now uses React request caching for repeated same-request
  reads using the same inputs; RLS and request isolation are retained.
- Dashboard academic labels and readiness begin concurrently inside its streamed Hero.
  Dashboard entitlement resolution is reused for its adjacent Free upgrade CTA and
  advertising decision instead of resolving it twice.
- AI usage starts the independent count query and entitlement RPC together. A focused
  regression proves the entitlement RPC starts before an unresolved count is released.
- Primary navigation gives an honest non-blocking “Loading …” status, while route-level
  accessible skeletons cover Results, Ask, Quiz, Answers, Important Questions, and
  Progress. No prompt is inserted into auth, active questions/exams, timers, submission,
  or checkout.

**VERIFIED local production-build measurements, not deployed RUM:** with mock Supabase and
warm-ish HTTP requests, anonymous TTFB/total were `/api/health` **32.3/33.4 ms**, `/`
**28.9/29.2 ms**, `/plans` **73.4/76.2 ms**, and `/auth/login` **46.6/46.7 ms**. A warmed
authenticated fixture measured dashboard **39.8/73.2 ms**, Student Corner **15.6/33.2 ms**,
Performance **19.5/33.9 ms**, Results **15.2/18.2 ms**, Study Plan **13.3/40.8 ms**, Exam
Prep **14.4/50.1 ms**, Assistant **27.6/34.3 ms**, and Plans **12.7/13.8 ms**.

The build emitted **2,133.9 KiB** of static JavaScript uncompressed (largest ten files:
**1,410.2 KiB**). This is an artifact inventory, not route transfer, gzip/Brotli, bundle
attribution, JavaScript execution, hydration, LCP, INP, or a user-device measurement.

**BLOCKED:** deployed TTFB, client navigation traces, auth-provider timing, hydration
waterfalls, Core Web Vitals, and real-browser accessibility testing. There is no evidence
that a missing custom domain is the cause of slowness. A custom domain remains a product,
branding, TLS/DNS, and deployment decision—not a generic performance remedy.

## Product and conversion changes

**VERIFIED by source/UI tests:** `/plans` now shows exactly the implemented comparison:

| Free | Plus |
| --- | --- |
| ₹0; core Student Corner resources | Premium Student Corner resources |
| Configured daily limits for Ask AI, Assistant, and quiz generation | Unlimited Ask AI and Assistant requests |
| Exam Simulation uses the shared quiz-generation limit | Unlimited quiz and Exam Simulation generations |
| In-app support and resource requests | No ads on participating study pages **when advertising is configured** |

The Plus card starts at ₹149 and labels the three options truthfully: Monthly, Semester
(**6 months**), and Annual. It does **not** claim unimplemented analytics, priority
support, bespoke resources, score improvement, payment success, or universally ad-free
pages.

`UpgradeCta` is the centralized presentational component. It links to `/plans` only and
is used for genuinely locked features and, compactly, only after a configured Free quota
has actually been exhausted in Ask AI, Assistant, or quiz/exam generation. Server-side
quota and entitlement checks remain authoritative. Profile now labels the Free action
“Upgrade to Plus”; Plus retains plan management. These prompts neither disable core
features nor interrupt authentication, timers, question answering, answer submission, or
other critical flows.

## Razorpay Test Mode: exact external setup and acceptance run

Everything below is **BLOCKED in this sandbox** because no credentials, public test host,
or Razorpay Dashboard access was provided. Use only Test Mode; do not put any secret in a
`NEXT_PUBLIC_*` variable, source file, test fixture, issue, or log.

1. Apply every migration, including
   `20260914000002_razorpay_test_billing.sql` and
   `20260914000003_billing_checkout_recovery.sql`, to the intended Supabase project.
2. In Razorpay **Test Mode**, create the three INR recurring Plans whose IDs are assigned
   below. Their amounts are in rupees in configuration and paise at Razorpay:

   | Offer | Default price | Required Razorpay cadence | Variable |
   | --- | ---: | --- | --- |
   | Monthly | ₹149 | `monthly`, interval `1` | `RAZORPAY_PLUS_MONTHLY_PLAN_ID` |
   | Semester | ₹299 | `monthly`, interval `6` | `RAZORPAY_PLUS_SEMESTER_PLAN_ID` |
   | Annual | ₹499 | `yearly`, interval `1` | `RAZORPAY_PLUS_ANNUAL_PLAN_ID` |

   If product prices are changed, set the matching `EXAMFORGE_PLUS_*_PRICE_INR` values;
   the server rejects a fetched plan that disagrees on amount, currency, ID, or cadence.
3. Store server-only `RAZORPAY_KEY_ID` (strictly `rzp_test_…`),
   `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, all three plan IDs, and a unique
   32+ character `EXAMFORGE_BILLING_MUTATION_TOKEN` in the host’s encrypted environment.
   Optionally set `RAZORPAY_SUBSCRIPTION_TOTAL_COUNT` to 1–120.
4. With a database-owner connection, store the exact same mutation token in the private
   one-row `public.billing_mutation_token_config.token_value`. Do not expose it through
   an application page, RPC readback, or client.
5. Deploy to a public HTTPS **test** host. Add
   `https://<test-host>/api/webhooks/razorpay` in Razorpay Test Dashboard with the same
   webhook secret and lifecycle events: `subscription.authenticated`, `activated`,
   `charged`, `pending`, `halted`, `cancelled`, `completed`, `paused`, `resumed`, and
   `updated` (or current Dashboard equivalents). Do not point a provider at localhost or
   an Arena preview.
6. Run and record this acceptance sequence with Razorpay’s current Test data: a signed-in
   Free user opens each checkout; invalid/failing setup remains non-entitling; a successful
   provider flow alone grants nothing until callback/server verification; valid Dashboard
   webhook activation creates current Plus; replay the same event; send stale/out-of-order
   events; test pending/halted/paused/expired outcomes; schedule end-of-cycle cancellation;
   confirm active paid-through access then expiry; test a renewal; inspect `/admin/billing`
   as an authorized database admin. Confirm a Free user cannot forge any lifecycle state.

See [`PAYMENTS.md`](./PAYMENTS.md) for protocol/security details.

## Advertising: exact external setup and acceptance run

**NOT APPLICABLE** to a payment rollout. Real advertising remains disabled unless all of
the following are complete; do not use the `test` provider in production.

1. Obtain/review the real provider account and target-student policy suitability.
2. Complete a jurisdiction-appropriate legal/privacy review and deploy an approved CMP.
   It must write `examforge_advertising_consent=granted` only after valid consent and
   dispatch `examforge-advertising-consent-change`; unknown/denied remains no-ad.
3. Configure only approved placements: Dashboard, Student Corner, Study Plan, and/or
   Performance. Set server-only `EXAMFORGE_AD_PROVIDER=adsense`, a valid
   `EXAMFORGE_ADSENSE_CLIENT_ID`, `EXAMFORGE_ADSENSE_NON_PERSONALIZED=true`, and only
   needed numeric `EXAMFORGE_ADSENSE_SLOT_*` values. Redeploy so server config and CSP
   agree.
4. In a real browser, verify Free-plus-granted-consent may have one secondary labelled
   slot on a configured approved page; a current Plus user, unknown/denied consent, bad
   config, and all prohibited pages have no script, request, slot, or blank reservation.
   Inspect network parameters, exact CSP violations, ad blockers/no-fill/error paths,
   keyboard focus, screen reader label, and 320/360/390/768/1024+ layouts.

See [`ADVERTISING.md`](./ADVERTISING.md) for the full privacy and CSP boundary.

## Verification performed

| Check | Status | Evidence |
| --- | --- | --- |
| Full automated suite | **VERIFIED** | `npm test` exited 0 on 2026-09-14 (about 8m 39s). |
| DB/RLS migrations | **VERIFIED** | `npm run db:test`: **105 passed, 0 failed**, including pre-provider checkout recovery ownership. |
| Focused payments | **VERIFIED** | `npm run payments:test` passed: cadence, checkout recovery, pricing and SDK loader coverage. |
| Focused advertising | **VERIFIED** | `npm run advertising:test` passed all **13** policy/SSR/loader checks. |
| Entitlement UI | **VERIFIED** | `npm run monetization-ui:test` passed all **5** checks. |
| AI concurrency | **VERIFIED** | `npm run ai:test` passed, including the unresolved-count concurrency regression. |
| Type/lint | **VERIFIED** | `npm run typecheck` and `npm run lint` exited 0. |
| Build/security scan | **VERIFIED** | Production `npm run build` with mock-safe variables exited 0; `npm audit --audit-level=high` found **0 vulnerabilities**. |
| Production-build mock HTTP smoke | **VERIFIED** | `scripts/qa-smoke.mjs`: **155 passed, 0 failed**. |
| Development no-network ad integration | **VERIFIED** | Corrected fixture/status-asserting probe described above passed. |
| Live Razorpay lifecycle | **BLOCKED** | No Test credentials, Dashboard, public test endpoint, or real money/test payment use. |
| Live ads/CMP delivery | **BLOCKED** | No approved provider/CMP or deployed browser. |
| Real browser UX/a11y and Core Web Vitals | **BLOCKED** | No browser/Lighthouse/Playwright/Chromium tooling. |
| Deployed Supabase/R2/auth and domain diagnosis | **BLOCKED** | No deployed credentials or instrumentation. |

## Backlog / handoff

1. **P0 — Razorpay Test Mode acceptance:** complete the exact acceptance run above before
   treating checkout as usable. Capture event IDs/outcomes without payment credentials or
   personal data. Do not enable Live Mode as part of this work.
2. **P0 — deployment data/security:** apply migrations and exercise live Supabase RLS,
   authentication refresh, private R2 signed URL expiry, and provider-error handling.
3. **P1 — consent/legal:** finish CMP, privacy/terms, target-student and jurisdictional
   review before any real advertising configuration.
4. **P1 — browser/performance baseline:** collect deployed navigation/server timing,
   LCP/INP/CLS, hydration/network waterfalls, browser a11y and responsive results on real
   representative devices/networks. Optimize only from those traces.
5. **P2 — operational observability:** introduce approved, PII-scrubbed error/uptime and
   payment-webhook alerting only after a data handling review. Never capture academic
   facts, AI conversations, payment references, or secrets by default.

No new payment architecture, client-side entitlement authority, entitlement bypass,
provider secret, live ad configuration, or unrelated redesign was introduced.
