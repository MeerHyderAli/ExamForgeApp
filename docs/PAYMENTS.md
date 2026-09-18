# Razorpay Test Mode billing (Phases 27 and 31)

> **Phase 31 status:** offline lifecycle/security/configuration checks are **VERIFIED**;
> real Razorpay Test Dashboard plans, Checkout, payment, cancellation and webhook delivery
> are **BLOCKED / NOT TESTED** in this sandbox. See
> [`PHASE-31-DIAGNOSTIC.md`](./PHASE-31-DIAGNOSTIC.md) for the dated diagnosis,
> exact acceptance run, verification evidence and handoff backlog.
>
> **Scope: Razorpay Test Mode only.** This is not a live-payment, settlement,
> tax, invoice, refund, advertisement, or production-webhook rollout guide.
> No live `rzp_live_` key is accepted by the application.

Phase 27 adds payment collection around the existing Phase 26 entitlement
model; it does **not** create another authorization system. The source chain
is deliberately:

```text
Razorpay Test subscription → verified lifecycle record → Phase 26 resolver → feature entitlement gate
```

A browser callback, a price in the UI, a Razorpay plan ID, or a client-side
"success" message can never grant Plus. `public.has_plus_entitlement()` and
`getMyEntitlements()` remain the only authorization path, and fail to Free for
missing, malformed, elapsed, non-active, or unavailable subscription data.

## 1. What is in the repository

- `src/lib/payments/razorpay.ts` is the only Razorpay REST/config/HMAC adapter.
  It is `server-only`; no Razorpay secret is imported into a client component.
- `/plans` uses a public **Test Mode key ID** only after full server/database
  preflight. Otherwise it remains explicitly informational **and shows a visible,
  disabled Upgrade to Plus control with the reason**, rather than looking as if
  Plus payment initiation does not exist. The account Plan & access card shows
  interval, state, renewal/end state, and an authenticated cancellation action.
- Before provider subscription creation, the server verifies the selected Test
  Plan ID, INR amount/currency and exact recurring cadence: Monthly
  `monthly/1`, Semester `monthly/6`, Annual `yearly/1`. This prevents price-only
  configuration from representing the wrong billing frequency.
- A new checkout claim that fails before any provider-create request may be
  released only by its owner through `billing_abandon_unprepared_checkout`;
  claims with a retained provider subscription ID are never removed by this
  recovery path.
- Checkout creation accepts only the billing interval. The server selects the
  Plus offer, Razorpay plan, amount check, user, provider notes, and local
  checkout claim. A user cannot send a provider ID, price, plan, status, or
  another user ID.
- `POST /api/webhooks/razorpay` reads `request.text()` exactly once, verifies
  `x-razorpay-signature` before parsing, then writes through the protected
  lifecycle RPC. It intentionally bypasses the app proxy so it has no
  unrelated auth refresh work before the raw request boundary.
- `/admin/billing` is a database-admin-gated, read-only diagnostic list. It
  has no grant, status edit, cancel, or entitlement override control.

## 2. Configuration

Set these **server-only** variables in local development or the hosting
platform's encrypted environment settings. Never add a `NEXT_PUBLIC_` version
of a secret and never paste a value in source, logs, issue text, or a client
request.

| Variable | Required to enable Test checkout | Meaning |
| --- | --- | --- |
| `RAZORPAY_KEY_ID` | yes | Test Mode public key ID, strictly `rzp_test_…`; this is the only Razorpay value sent to Checkout |
| `RAZORPAY_KEY_SECRET` | yes | Test Mode API/signature secret |
| `RAZORPAY_WEBHOOK_SECRET` | yes | Dashboard endpoint secret used for raw webhook HMAC validation |
| `EXAMFORGE_BILLING_MUTATION_TOKEN` | yes | 32+ character high-entropy server-to-database writer capability; not a Razorpay credential |
| `RAZORPAY_PLUS_MONTHLY_PLAN_ID` | yes | Razorpay Test Plan ID for the monthly Plus offer |
| `RAZORPAY_PLUS_SEMESTER_PLAN_ID` | yes | Razorpay Test Plan ID for the semester Plus offer |
| `RAZORPAY_PLUS_ANNUAL_PLAN_ID` | yes | Razorpay Test Plan ID for the annual Plus offer |
| `RAZORPAY_SUBSCRIPTION_TOTAL_COUNT` | no | 1–120 provider billing cycles; default `10`, never an entitlement rule |
| `EXAMFORGE_PLUS_*_PRICE_INR` | no | Display/product metadata only; defaults Monthly ₹149, Semester ₹299, Annual ₹499. The adapter rejects a provider-plan amount that does not match. |

The exact template is in [`.env.example`](../.env.example). Removing any
required item, using a live key, invalid plan ID, failed plan lookup, absent DB
writer capability, or failed Supabase preflight keeps `/plans` informational
and rejects the server action. It cannot fall open to Plus.

### Provision the protected database writer capability

After applying migrations, an operator with direct database-owner access must
store the **same** high-entropy value as `EXAMFORGE_BILLING_MUTATION_TOKEN` in
the private single-row `public.billing_mutation_token_config.token_value`.
There is intentionally no application, admin page, RPC readback, service-role
client, or environment-variable admin bypass for this setup. The table has
RLS enabled and no anon/authenticated grant; ordinary users can only preflight
a boolean through `billing_mutation_token_is_configured()`.

Treat the row as an internal service capability: provision it over a trusted
operator channel, do not put the literal in versioned SQL, and rotate the DB
value and hosting variable together. A mismatch safely turns verified event
writes into retryable failures; it must be corrected before enabling checkout.
The table stores this internal capability rather than payment credentials;
Razorpay key/secret/webhook values are never stored in the database.

## 3. Test Dashboard setup — MANUAL / NOT TESTED here

1. Sign in to the **Razorpay Test Mode** Dashboard. Confirm the mode indicator
   is Test Mode before creating anything.
2. Create three recurring Test Plans that represent the commercial offers:
   `PLUS_MONTHLY`, `PLUS_SEMESTER`, and `PLUS_ANNUAL`. Use INR and amounts
   that exactly match the optional display variables (or their defaults), with
   these **required** cadences: Monthly `monthly`/interval `1`; Semester
   `monthly`/interval `6`; Annual `yearly`/interval `1`. The application now
   rejects an amount-matching plan with another cadence. Copy only their
   `plan_…` IDs to the three server variables. The application maps all three
   to authorization plan `PLUS`; it never infers access from the IDs.
3. Add Test API key ID/secret and a distinct webhook secret to the hosting
   environment. Add the protected DB writer capability described above.
4. Apply `20260914000002_razorpay_test_billing.sql` **and**
   `20260914000003_billing_checkout_recovery.sql` through the normal Supabase
   migration process. Confirm `/plans` exposes enabled Checkout only after
   complete setup; a missing database capability must keep it informational
   with disabled explanatory controls, not create a provider subscription.
5. In Dashboard → Webhooks, add the public HTTPS endpoint
   `https://<test-host>/api/webhooks/razorpay` and configure the same webhook
   secret. Select subscription lifecycle events: `subscription.authenticated`,
   `activated`, `charged`, `pending`, `halted`, `cancelled`, `completed`,
   `paused`, `resumed`, and `updated` (plus any Dashboard-equivalent delivery
   names). Do not point Dashboard at `localhost` or a private preview URL.
6. Use Razorpay's Test subscription/authentication flow and test card/account
   data supplied by Razorpay. Confirm the server receives Dashboard deliveries
   and the diagnostic page reflects lifecycle state. Do **not** use a live key
   or real payment.

Real Dashboard availability, plan creation fields, Checkout behavior, webhook
delivery/retry, cancellation, renewal/retry simulation, and email/settlement
behavior were **not tested in this sandbox**.

### 3a. Test Mode payment methods and test credentials

Payment-instrument validation is owned entirely by Razorpay. ExamForge never
stores, validates, or hardcodes a card number, VPA, CVV, or OTP. When a student
hits an in-checkout failure, the browser adapter surfaces Razorpay's sanitized
`error.code`/`error.reason` as a safe, actionable message
(`describeRazorpayCheckoutFailure`) and never claims the plan changed.

**Recurring subscriptions accept a narrower set of methods than one-time
orders.** Per Razorpay's Subscriptions FAQ, the eligible methods are:

- **Cards** (credit/debit) — generally available; must be a *domestic* card on a
  domestic account, and the issuing bank must be live for recurring mandates
  (otherwise Razorpay shows *"card does not support recurring payments"*).
- **UPI AutoPay** — **early access; must be enabled per-merchant by Razorpay
  Support. It cannot be turned on from the Dashboard.** This is an external
  account dependency, not an application setting — no Checkout option ExamForge
  passes can force UPI to appear.
- **eMandate / NetBanking** — limited access; also merchant-enabled by Razorpay.

Documented Test Mode credentials (use **only** these, never a real card/VPA):

| Method | Test credential | Notes |
| --- | --- | --- |
| UPI (if enabled) | `success@razorpay` / `failure@razorpay` | Documented test VPAs; a personal VPA returns `invalid_vpa`. |
| Card — subscription auth (domestic Visa) | `4718 6091 0820 4366` | Any future expiry, any random CVV. |
| Card — subscription auth (domestic MC debit) | `5104 0600 0000 0008` | Any future expiry, any random CVV. |

> International cards (e.g. `5104 0155 5555 5558`, `4012 8888 8888 1881`) are
> rejected on a domestic-only account with *"International cards are not
> supported"*. `invalid_vpa` and provider `SERVER_ERROR` originate inside
> Razorpay's hosted checkout (`api.razorpay.com/v1/standard_checkout/...`), not
> in ExamForge. Console noise from `loader.min.js` probing `localhost:*` (device
> fingerprinting / loopback CORS) is Razorpay's SDK and is harmless.

**If UPI does not appear at checkout, mark it BLOCKED on the external Razorpay
account** (request UPI-for-Subscriptions enablement from Razorpay Support and
complete KYC) rather than modifying application code. Card-based subscription
authentication remains the supported path meanwhile.

## 4. Checkout, verification, and cancellation flow

1. A signed-in student chooses only `MONTHLY`, `SEMESTER`, or `ANNUAL`.
2. `createBillingCheckoutAction` validates that exact enum, claims one
   short-lived local checkout session for `auth.uid()`, resolves the configured
   Plus plan and server offer, verifies the Razorpay Test Plan amount/currency,
   then creates a provider subscription with server-owned notes.
3. The local row starts `PAST_DUE`, with a short non-entitling period. A
   concurrent session sees `CREATING`/existing state and cannot create another
   provider subscription. A webhook race reuses the exact owned
   session/subscription instead of producing a duplicate.
4. Razorpay Standard Checkout receives only `key`, local checkout session ID,
   and the server-created `subscription_id`. On its handler callback, the
   server retrieves its own retained subscription ID, verifies
   `payment_id|subscription_id` with the API secret, fetches Razorpay again,
   verifies the notes/plan/owner, and sends a protected lifecycle event. A
   client-provided subscription ID never controls verification.
5. Webhooks are still the authority for asynchronous activation/renewal and
   retry evolution. The handler verifies the exact raw body with HMAC-SHA256,
   requires persistent `x-razorpay-event-id` uniqueness, and records an MD5
   privacy-preserving raw-body fingerprint (not payment payload) with outcome.
   The signature itself remains SHA-256; the fingerprint is not used as an
   authorization primitive.
6. The Manage/Cancel action resolves a Razorpay subscription only through the
   signed-in user's safe server lookup, fetches and validates provider notes
   before cancellation, calls Razorpay with `cancel_at_cycle_end: true`, and
   synchronizes the returned provider object through the same protected writer.
   It accepts no browser provider ID. UI copy says **scheduled** or **could not
   be completed**, never fabricated payment/cancellation success.

## 5. Lifecycle and ordering policy

| Razorpay/provider state | Local normalized state | Plus entitlement |
| --- | --- | --- |
| `active` with valid current start/end | `ACTIVE` | only while `starts_at ≤ now < ends_at` |
| `created`, `authenticated`, `pending`, `halted`, unknown | `PAST_DUE` | no |
| `paused` | `PAUSED` | no |
| `cancelled` | `CANCELLED` | no (provider has ended/terminated it) |
| `completed`, `expired` | `EXPIRED` | no |
| verified scheduled cancellation while provider stays `active` | `ACTIVE` + `cancel_at_period_end` | only verified paid-through current period |

Known event types are normalized as above. Unknown event names and unknown
subscription references are persistently marked `IGNORED` and receive HTTP 200
so provider retries do not amplify noise. Duplicate provider event IDs are
persistently marked `DUPLICATE` and HTTP 200. A timestamp older than the last
accepted provider event is stored as `STALE` and cannot roll state backward.
Equal provider timestamps are accepted in delivery order because Razorpay event
timestamps have coarse precision; operational diagnosis should consult the
stored event IDs and Dashboard if equal-time events disagree.

`subscription.checkout_verified` is an internal server synchronization event,
not an event accepted from an unverified browser. Pending/failed/halted/paused
and malformed current periods always fail closed. Renewal is a webhook update
to the existing row, never another Checkout. Plan change, pause/resume UI,
refunds, chargeback handling, grace periods, and migration between provider
plans are intentionally deferred; a student must cancel then choose a new
offer after the verified lifecycle reaches an end state.

## 6. Security review checklist

- There is no `SUPABASE_SERVICE_ROLE_KEY` in payment application code.
- Browser roles cannot read/write raw subscriptions, checkout session rows,
  webhook event rows, token configuration, provider IDs, plan IDs, prices, or
  payment credentials.
- Narrow authenticated RPCs derive owner from `auth.uid()` and can make only a
  non-entitling local record. The sole lifecycle writer requires the separate
  high-entropy server capability and validates notes, plan, period, and state.
- `/admin/billing` has independent database `is_admin()` filtering and is
  read-only. It is not an override path.
- CSP permits Razorpay's Test Checkout frame/script only; authorization remains
  entirely server/database-side.

## 7. Automated verification

The offline test suite covers Test-config rejection of live/missing keys,
server-only adapter HTTP shape, checkout/webhook HMACs, exact raw webhook
handling, invalid client claims, duplicate checkout prevention, retained-ID
checkout verification, cancellation ownership, RLS, token protection,
idempotent lifecycle events, state fail-closed behavior, paid-through scheduled
cancellation, unknown events, account projection redaction, admin diagnostics,
and pricing/account SSR states.

Run:

```bash
npm run payments:test
npm run db:test
npm test
npm run typecheck
npm run lint
npm run build
```

Automated checks do not replace the manual Razorpay Test Dashboard sequence
above. Live Mode remains strictly out of scope.
