# Monetization & Entitlements (Phase 26)

## Purpose and boundary

Phase 26 defines **authorization vocabulary and entitlement resolution**, not commerce. ExamForge now has two provider-neutral plans:

- `FREE`
- `PLUS`

The required separation is deliberate:

```text
future payment event → future subscription lifecycle write → entitlement resolver → feature gate
```

Feature/application code asks the entitlement resolver or a small policy helper. It does **not** read a payment-provider record, billing interval, product id, cookie, URL parameter, client state, or local storage value. Prices are presentation metadata only and are never authorization input.

The Phase 26 migration itself did **not** implement a provider. Phase 27 now adds a tightly scoped Razorpay **Test Mode** adapter around this same source chain; its detailed security, lifecycle, configuration, and manual Dashboard process are in [`PAYMENTS.md`](./PAYMENTS.md). Live billing, settlement, tax/invoicing, refunds, and entitlement overrides remain out of scope. Phase 28 separately implements the `ADS_ENABLED`-driven advertising boundary; see [`ADVERTISING.md`](./ADVERTISING.md).

## Central vocabulary

`src/types/entitlements.ts` is the typed, client-safe vocabulary.

### Plans and subscription states

| Vocabulary | Values |
| --- | --- |
| Plan | `FREE`, `PLUS` |
| Subscription state | `TRIALING`, `ACTIVE`, `PAST_DUE`, `CANCELLED`, `EXPIRED`, `PAUSED` |

Only a current `PLUS` subscription in `TRIALING` or `ACTIVE` status is entitlement-bearing. It must have a valid start time at/before now and a valid end time after now. `PAST_DUE`, `CANCELLED`, `EXPIRED`, `PAUSED`, unknown states, future starts, bad/missing timestamps, missing data, and resolver failures all produce Free access.

### Entitlements

| Key | Free | Plus | Current implementation boundary |
| --- | --- | --- | --- |
| `ADS_ENABLED` | `true` | `false` | Phase 28 server advertising decision only; configuration/consent failure renders no provider. |
| `PREMIUM_RESOURCES` | `false` | `true` | Enforced in database visibility and signed-key resolution. |
| `RESOURCE_ON_DEMAND` | `false` | `true` | Eligibility seam only; no paid fulfillment or automatic route exists. |
| `PRIORITY_RESOURCE_REQUESTS` | `false` | `true` | Eligibility seam only; Phase 25 request behavior/status remains unchanged. |
| `PRIORITY_SUPPORT` | `false` | `true` | Eligibility seam only; no SLA, rerouting, queue mutation, or promised response time. |
| `ADVANCED_ANALYTICS` | `false` | `true` | Eligibility seam only; existing Performance/Readiness calculations are unchanged. |
| `AI_ANSWER_LIMIT` | `AI_MAX_ANSWERS_PER_DAY` (default `50`) | `UNLIMITED` | Uses the existing `ai_usage` `answer` bucket. |
| `AI_QUIZ_LIMIT` | `AI_MAX_QUIZZES_PER_DAY` (default `20`) | `UNLIMITED` | Uses the existing `ai_usage` `quiz` bucket. |
| `AI_ASSISTANT_LIMIT` | answer limit | `UNLIMITED` | Assistant still uses the existing `answer` bucket. |
| `EXAM_SIMULATION_LIMIT` | quiz limit | `UNLIMITED` | Exam Simulation still uses the existing `quiz` bucket. |

`UNLIMITED` is the explicit string literal exported by the entitlement vocabulary. It is never encoded as a very large number. Usage UI renders a human-readable unlimited message rather than subtracting from a sentinel.

## Subscription source and resolver

Migration `20260914000001_monetization_entitlements.sql` creates `public.subscriptions` with:

- owning `user_id`;
- `plan`, lifecycle `status`, generic `provider`, and `provider_subscription_id`;
- `starts_at`, `ends_at`, `cancel_at_period_end`, `cancelled_at`, `created_at`, and `updated_at`;
- date checks, unique provider subscription identity, and one current lifecycle row per user.

The table has RLS enabled and **no anon/authenticated base-table grants**. Users cannot read, create, update, cancel, reactivate, or forge active subscriptions through the API. Phase 27 adds only narrow authenticated checkout RPCs (owner from `auth.uid()`, non-entitling local state) plus a separate token-protected verified lifecycle writer; it still never accepts browser-supplied status, plan, provider ID, or owner fields. See [`PAYMENTS.md`](./PAYMENTS.md) for the exact boundary.

The only runtime source is the security-definer `get_my_entitlement_state()` RPC. It derives the account from `auth.uid()` and returns only the limited source fields needed by the server resolver—never provider identifiers, price, interval, product, or another user's data. `getMyEntitlements()` in `src/lib/entitlements/resolver.ts` returns a stable `EntitlementSnapshot`; malformed/unavailable/unknown data returns the same Free snapshot rather than throwing or granting access. `my_subscription_status` is a separate owner-only safe account projection with no provider identifiers; it is informational and is never used to authorize a feature.

There is **no entitlement override table or bypass** in Phase 26. This is an intentional secure deferral: an operator cannot grant access via an environment variable, cookie, client flag, or ad-hoc app endpoint. If a future override is required, it must be a dedicated, auditable, time-bounded server/admin-only record with grant/revoke actor, reason, timestamps, RLS, and tests. It must flow through the same resolver rather than bypass it.

## Feature gates and AI quota integration

- `hasEntitlement()` is the central boolean gate and `getEntitlementLimit()` is the central finite-or-`UNLIMITED` limit accessor; `shouldShowAds()` and `supportEntitlementBoundary()` are small policy seams.
- `src/lib/ai/usage.ts` remains the sole usage implementation and `ai_usage` remains the sole counter. It queries `getMyEntitlements()` for its limit, but writes no plan/quota data and creates no additional tracker.
- Ask uses the answer entitlement; Assistant asks for the assistant entitlement while preserving the same answer tracker; practice quizzes use the quiz entitlement; Exam Simulation asks for the exam entitlement while preserving the quiz tracker.
- Existing Free limits, counting semantics, and error behavior remain unchanged. A resolver anomaly falls back to those Free limits.
- The client receives a resolved usage status only for UX. Disabled buttons, local state, hidden controls, forged action payloads, plan URL parameters, and local storage cannot increase access because generation and document access re-resolve server-side/database-side.

## Resource access

`document_sources.resource_access` is a check-constrained `CORE | PREMIUM` field. The migration defaults all existing rows to `CORE`, preserving current Student Corner availability. The existing admin document upload form has a small, admin-gated **Student access** selector for new documents; omitted/invalid values resolve to/reject in favor of `CORE`. Broad historical/bulk access-tier editing is deferred.

Premium enforcement happens in both required backstops:

1. `student_documents` returns a published, academic-scope row only when it is `CORE` or `has_plus_entitlement()` is true.
2. `get_student_document_key(uuid)` repeats the same check before returning a private storage key for server-side presigning.

Therefore hiding a card is not the protection: a Free user cannot list premium metadata, fetch it by guessed id, or mint a signed URL/key. Core resources, support, and resource-request behavior remain Free-functional. A valid Plus user sees a safe `resource_access` label and the existing View/Download path still rechecks server/database authorization.

## Plans and account UI

- `/plans` is a Free/Plus comparison and becomes an Upgrade surface only when complete Razorpay **Test Mode** and protected DB-writer setup is available. Otherwise it is explicitly informational; configuration absence cannot appear to grant or collect payment.
- `src/lib/entitlements/pricing.ts` centralizes display/product INR metadata for `MONTHLY`, `SEMESTER`, and `ANNUAL`; all map to `PLUS`. `EXAMFORGE_PLUS_MONTHLY_PRICE_INR`, `EXAMFORGE_PLUS_SEMESTER_PRICE_INR`, and `EXAMFORGE_PLUS_ANNUAL_PRICE_INR` default to ₹149/₹299/₹499 and are validated against the provider Test Plan. Changing one never changes authorization.
- Profile includes a truthful Plan & access card with safe interval/lifecycle/end data and server-owned cancellation. It never exposes provider or payment references.
- `LockedFeatureCta` remains a safe link to `/plans`; Student Corner enforcement remains at the database boundary.

## Validation coverage

Automated coverage includes:

- pure plan vocabulary, explicit unlimited values, billing separation, ad/support policy seams, malformed/unknown/expired subscription source fail-closed behavior, and usage-status handling;
- SSR coverage for locked CTA, Test-setup-unavailable pricing, existing subscription management state, and truthful Free/Plus account surfaces;
- real-migration/RLS coverage for no API access to subscriptions, anonymous RPC denial, subscription constraints, current Plus visibility/key access, Free/cross-user denial, and `EXPIRED`/`PAUSED`/`PAST_DUE`/`CANCELLED`/elapsed-period revocation;
- admin upload validation and Core/Premium classification regression coverage;
- the full repository regression and production-build HTTP smoke described in `QA.md`.

## Phase 27 Test Mode implementation and remaining launch backlog

Phase 27 now implements the first item **for Razorpay Test Mode only**: server-only provider adapter, server-selected checkout creation, signature verification, raw-body idempotent webhooks, provider lifecycle synchronization, end-of-period cancellation, read-only diagnostics, and regression/RLS coverage. The complete procedure and exact semantics are in [`PAYMENTS.md`](./PAYMENTS.md). It is not a statement that Dashboard or real payment flows were performed.

Before any broader monetization launch, explicitly design, implement, review, and test:

1. real Razorpay Test Dashboard setup and browser/device/accessibility verification, then a separately reviewed Live Mode rollout if ever approved;
2. a dedicated audited/time-bounded entitlement override process if operations truly need one (none exists now);
3. customer billing/support operations, entitlement-change notifications, resource-on-demand fulfillment ownership, priority-policy wording (without unsupported SLA claims), and premium-resource editing/bulk tooling;
4. real ad-provider/CMP account setup, deployed-browser/CSP verification, legal/privacy review, and any future measurement policy—Phase 28 deliberately stores no impressions, clicks, or profiles;
5. pricing/product rollout, offers, taxes, GST/invoice requirements, ledger/receipt retention, refunds, legal terms, privacy disclosures, and finance reconciliation;
6. production migration rollout, live Supabase/R2 authorization verification, monitoring/audit logs, alerting, rate limits, abuse controls, and browser/device/accessibility QA.
