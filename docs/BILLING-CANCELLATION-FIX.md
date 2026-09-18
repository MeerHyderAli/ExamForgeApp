# Razorpay Subscription Cancellation — Root Cause & Fix

## Symptom (staging)

Clicking **Cancel subscription** on `/profile` returned `POST /profile` **HTTP 200**
but the server action payload was:

```json
{ "ok": false, "code": "unavailable", "message": "We couldn't update your cancellation. Please try again." }
```

The 200 is expected — a Next.js Server Action always transports its result over a
200 response. Success/failure lives in the JSON payload, not the HTTP status.

## Root cause

`cancelSubscriptionForUser` in `src/features/billing/core.ts` wrapped its **entire**
body — dependency resolution, ownership load, provider fetch, provider cancel, and
the local DB write — in a single `try { … } catch { return { ok:false, code:"unavailable",
message: CANCELLATION_FAILED } }`.

Every distinct failure collapsed into the same opaque `code:"unavailable"` string with
**zero diagnostics**. Any of the following produced the identical staging message:

- Missing/incomplete billing config (`dependencies()` → `null`, or mutation token unconfigured)
- No manageable local subscription, or a DB error loading it
- Provider `fetchSubscription`/`cancelSubscription` failing with a `RazorpayApiError`
  (401/403 auth, 404 not-found, 400 validation) — the error already carried a `status`
  and a sanitized message, but core **discarded** it
- The token-protected local DB write (`billing_apply_razorpay_event`) failing

Because nothing was logged, staging could not tell which of these actually fired.

## What changed (files)

### `src/lib/payments/razorpay.ts`
- `RazorpayApiError` now also carries a **sanitized** `providerCode` (matches
  `^[A-Z0-9_]{1,64}$`, e.g. `BAD_REQUEST_ERROR`). No description, credential, or
  free-form provider text is retained on this field.
- `call()` extracts `safeProviderCode(body)` alongside the existing safe message.

### `src/features/billing/core.ts`
- New exported type `CancelFailureCategory` with the required categories:
  `config_missing`, `subscription_missing`, `provider_subscription_id_missing`,
  `ownership_mismatch`, `provider_auth`, `provider_not_found`, `provider_error`,
  `local_write_failed`, `internal`.
- `cancelSubscriptionForUser` rewritten with a strict, verifiable sequence:
  1. **Auth already resolved** by the action (`requireOnboardedUser`); ownership is
     resolved server-side from `auth.uid()` via `billing_get_manageable_subscription`
     — never from a browser-supplied subscription ID.
  2. **Config / readiness** guard → `config_missing`.
  3. **Load + validate** the owned subscription (`subscription_missing`,
     `provider_subscription_id_missing`).
  4. **Provider fetch** confirms plan + `notes.examforge_user_id` ownership
     (`ownership_mismatch`).
  5. **Idempotency**: if the provider already reports `cancelled` or
     `has_scheduled_changes`, re-sync local state and return success — **no second
     cancel is issued**.
  6. **Provider cancel** at end of cycle (`cancel_at_cycle_end: true`), mapping HTTP
     status to `provider_auth` (401/403), `provider_not_found` (404), or
     `provider_error` (other).
  7. **Only after** provider success, the local lifecycle write runs. A DB failure
     here is a **distinct** `local_write_failed` — it never reports success, so the
     already-scheduled provider cancellation is reconciled by a retry or webhook.
- A generic, secret-free user message is always returned; the real category and
  sanitized diagnostics (op, HTTP status, provider code, **subscription-ID suffix
  only**) go to a `ctx.log` sink (defaults to `console.error("[billing] …")`).
- The user-facing failure message was standardized to
  **"We couldn't cancel the subscription right now. Please try again."**

## Exact Razorpay operation (unchanged, verified)

`POST https://api.razorpay.com/v1/subscriptions/{id}/cancel` with body
`{ "cancel_at_cycle_end": true }`, HTTP Basic auth `base64(KEY_ID:KEY_SECRET)`.
This is **cancel at end of current billing cycle** — the subscription stays active
through its paid-through period, then Razorpay emits lifecycle events moving it to
`cancelled`/`expired`. Immediate cancellation is never requested (asserted by test).

## Entitlement / local-state semantics (unchanged)

Plus is gated only by `has_plus_entitlement()`. A scheduled cancellation stays
`ACTIVE` through the paid period (`cancel_at_period_end = true`), so the student keeps
Plus until period end, then falls back to Free. The click never revokes Plus
immediately. Local state is written exclusively through the idempotent,
token-protected `billing_apply_razorpay_event` writer.

## Security

Never logged/returned: key secret, webhook secret, mutation token, auth headers,
payment credentials, or full provider payloads. Logged only: op name, HTTP status,
sanitized provider error code, and the **last 6 chars** of the subscription ID. A
dedicated test asserts none of the three secrets appear in the result or logs.

## Tests

`src/features/billing/__tests__/core.test.ts` — new `subscription cancellation
(Razorpay end-of-cycle)` suite with the 14 required scenarios (mocked Razorpay, no
real creds):

1. Owner end-of-cycle cancel applies the verified lifecycle event
2. Unconfigured billing → `config_missing`, no provider call (unauth is guarded upstream)
3. Non-owner (provider notes mismatch) refused before any cancel
4. No manageable subscription → safe `not_found`, no provider call
5. Provider auth 401 → `provider_auth`, generic message, no local write
6. Provider 404 → `provider_not_found`
7. Provider 400 validation → `provider_error` (with sanitized `providerCode`)
8. Success updates local state via the mutation-token event writer
9. Provider-ok + DB write fails → `local_write_failed`, never false success
10. Plus persists: scheduled cancel keeps provider active
11. Repeated cancel is idempotent — no second cancel issued
12. Immediate cancel never requested (`{cancel_at_cycle_end:true}` body only)
13. Secrets never returned or logged
14. Already-cancelled summary → idempotent success

Result: **20/20** in the billing core suite (6 existing + 14 new); the Razorpay
adapter suite and all webhook/entitlement tests remain green.

## Regression (local, mock mode)

- `npm test` — all suites pass, 0 failures
- `npm run db:test` — included in `npm test`, pass
- `npx tsc --noEmit` — clean
- `npm run lint` — clean
- `npm run build` — succeeds
- `npm audit` — 0 vulnerabilities
- `node scripts/qa-smoke.mjs` — **155 passed, 0 failed**

## Remaining blocker (must complete before declaring "fixed" in production)

Per the task's definition of done, this is **not** verified fixed until a **real
Test Mode subscription on staging** is cancelled and observed end-to-end:

- The Cancel action returns `ok:true` with the scheduled-cancellation message.
- Server logs show `[billing] cancel.succeeded` (or `cancel.idempotent`) with the
  sanitized diagnostic — and, if it had been failing, the exact category/status now
  reveals the true staging cause (most likely `provider_auth` from a live/mismatched
  key, or `config_missing`).
- The local subscription row reflects `cancel_at_period_end = true`, status stays
  `ACTIVE` through paid-through, and the `/profile` UI shows the correct paid-through
  date.

The code now surfaces the real cause in staging logs instead of an opaque
"unavailable", which unblocks that final verification.
