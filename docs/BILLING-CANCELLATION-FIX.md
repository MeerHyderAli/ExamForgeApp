# Razorpay Subscription Cancellation — Root Cause & Fix

> **Update (2026-09-19) — second root cause found and fixed.** The diagnostics
> shipped in the first pass (below) did their job: on the **development** server the
> Cancel action surfaced `[billing] cancel.failed { category: "provider_error",
> status: 400, providerCode: "BAD_REQUEST_ERROR" }`. That is Razorpay rejecting
> `cancel_at_cycle_end: true` for a subscription that has **no running billing
> cycle**. The cancel request is now **state-aware** — see
> "[State-aware cancellation](#state-aware-cancellation-the-dev-only-400)" below.
> The original opaque-error write-up is preserved for context.

## State-aware cancellation (the dev-only 400)

**Symptom (development):** Cancel returned `{ ok:false, code:"unavailable" }`; the
new server log showed `category: "provider_error", status: 400,
providerCode: "BAD_REQUEST_ERROR"`.

**Root cause:** `cancel_at_cycle_end: true` asks Razorpay to *schedule* the
cancellation for the end of the **current billing cycle**. That is only meaningful
for a subscription whose status is `active` (a paid cycle is actually running).
Razorpay returns **HTTP 400 `BAD_REQUEST_ERROR`** when the subscription has no
running cycle — i.e. status `created`, `authenticated`, `pending`, or `halted`.
This is exactly the common Test Mode state: the first real charge has not fired, so
the subscription never reaches `active`, and every cycle-end cancel is rejected.

**Why cancelling those states immediately is safe:** Plus entitlement is granted
**only** for `active` (which maps to `ACTIVE`). The non-active cancellable states
map to `PAST_DUE` and are **not entitled** — cancelling them immediately removes no
paid access, so it does **not** violate the "keep paid Plus until period end"
guarantee.

**Fix:** the cancel decision is now derived from the verified provider status:

```
cancelAtCycleEnd = (fetchedProviderStatus === "active")
```

- `active` → `cancel_at_cycle_end: true` (schedule at cycle end; Plus persists to
  paid-through, then Razorpay emits the lifecycle events).
- `created` / `authenticated` / `pending` / `halted` → `cancel_at_cycle_end: false`
  (cancel immediately; these never grant Plus).

The idempotent short-circuit (provider already `cancelled` or
`has_scheduled_changes`) still runs **before** this decision, so a subscription that
already has a scheduled cancel is never re-cancelled.

The adapter no longer hardcodes the flag: `cancelSubscription(id, cancelAtCycleEnd)`
forwards the server-decided boolean verbatim. No client can set this field.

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

## Exact Razorpay operation (state-aware, verified)

`POST https://api.razorpay.com/v1/subscriptions/{id}/cancel`, HTTP Basic auth
`base64(KEY_ID:KEY_SECRET)`, with body:

- `{ "cancel_at_cycle_end": true }` when the fetched provider status is `active` —
  **cancel at end of current billing cycle**: the subscription stays active through
  its paid-through period, then Razorpay emits lifecycle events moving it to
  `cancelled`/`expired`.
- `{ "cancel_at_cycle_end": false }` when the fetched provider status is
  `created` / `authenticated` / `pending` / `halted` — **immediate cancel**, because
  cycle-end is invalid (HTTP 400) for a subscription with no running cycle and those
  states carry no Plus entitlement.

The boolean is decided server-side from the verified provider status; no client can
influence it.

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

1. Owner end-of-cycle cancel (status `active`) applies the verified lifecycle event
   and sends `cancel_at_cycle_end: true`
1b. **No running billing cycle** (`created`/`authenticated`/`pending`/`halted`) →
   immediate cancel (`cancel_at_cycle_end: false`), succeeds (regression guard for
   the dev-only HTTP 400)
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
12. End-to-end body check against the real adapter — `active` sends
    `cancel_at_cycle_end:true`, a non-active status sends `false`
13. Secrets never returned or logged
14. Already-cancelled summary → idempotent success

The Razorpay adapter unit test (`src/lib/payments/__tests__/razorpay.test.ts`) also
asserts the adapter forwards both `true` and `false` verbatim (no hardcoding).

Result: the billing core suite (now 15 scenarios) plus the Razorpay adapter suite
and all webhook/entitlement tests remain green.

## Regression (local, mock mode) — re-run after the state-aware fix

- `npm test` — **814 pass, 0 fail** (was 813; +1 new immediate-cancel scenario)
- `npm run payments:test` — 40 pass, 0 fail (billing core + adapter + checkout UI)
- `node_modules/.bin/tsc --noEmit` — no billing/payments errors
- `npm run lint` — clean
- `npm run build` — succeeds
- `node scripts/qa-smoke.mjs` (against `next start` + mock Supabase) — **155 passed, 0 failed**

## Confirmed cause and final verification

The dev-server failure is now explained: the sanitized diagnostic logged
`provider_error / 400 / BAD_REQUEST_ERROR`, which is Razorpay rejecting a cycle-end
cancel on a subscription with no running billing cycle. The state-aware fix sends an
immediate cancel for those states, so the request Razorpay previously rejected is
never issued.

To confirm end-to-end on a real Test Mode subscription:

- For a **non-active** subscription (the dev case): Cancel returns `ok:true`, the
  log shows `[billing] cancel.succeeded { cancelAtCycleEnd: false }`, and the
  subscription moves to `cancelled` immediately (no Plus was granted, so nothing is
  lost).
- For an **active** subscription: Cancel returns `ok:true` with the scheduled
  message, the log shows `cancel.succeeded { cancelAtCycleEnd: true }`, the local row
  reflects `cancel_at_period_end = true`, status stays `ACTIVE` through paid-through,
  and `/profile` shows the correct paid-through date.
- A repeated cancel logs `[billing] cancel.idempotent` and issues no second cancel.

If Cancel ever fails again, the sanitized category/status/providerCode in the server
log identifies the true cause (e.g. `provider_auth` from a mismatched key,
`config_missing`) instead of an opaque "unavailable".
