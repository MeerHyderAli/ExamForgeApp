# Razorpay Test Checkout — `invalid_vpa`, `SERVER_ERROR`, and missing UPI

## Executive summary

Neither browser error is an ExamForge bug, and **"no UPI option" is an external
Razorpay account limitation, not application code.** The subscription
architecture is correct and unchanged. Two legitimate code improvements were
made: (1) the browser checkout now handles Razorpay's `payment.failed` event and
shows a safe, actionable message; (2) the server checkout create/verify paths now
emit sanitized diagnostics instead of swallowing provider failures silently.

## 1. Flow audit (no architecture change)

Traced and confirmed the existing **Subscriptions** flow (not one-time Orders):

```
/plans (public key only)
 → createBillingCheckoutAction  → cancel/claim session, validate plan amount+cadence+currency,
                                   POST /v1/subscriptions with server-owned notes  → subscription_id
 → RazorpayCheckout (browser)   → new Razorpay({ key, subscription_id, ... }).open()
 → auth payment inside Razorpay's hosted iframe (card/UPI)
 → handler(response)            → verifyBillingCheckoutAction (HMAC + provider refetch + notes/owner)
 → billing_apply_razorpay_event (token-protected, idempotent local write)
 → webhook /api/webhooks/razorpay (HMAC, event-id uniqueness) = lifecycle authority
 → has_plus_entitlement() / resolver = ONLY entitlement gate
```

The browser adapter passes `subscription_id` (never `order_id`), a public
`rzp_test_` key, and no secret. Server never accepts a client subscription ID,
amount, plan ID, or "success" flag.

## 2. Root cause — `invalid_vpa`

```
{ "code":"BAD_REQUEST_ERROR", "description":"Invalid VPA...", "reason":"invalid_vpa",
  "source":"customer", "step":"payment_initiation" }
```

Origin: **Razorpay's hosted checkout** (`api.razorpay.com/v1/standard_checkout/
payments/validate`), triggered by entering a VPA Razorpay could not resolve. In
Test Mode only the documented test VPAs work: **`success@razorpay`** /
**`failure@razorpay`**. A personal/real VPA is rejected. `source:"customer"`
confirms it is input-side, not ExamForge. ExamForge correctly does **not**
validate or store VPAs.

## 3. Root cause — `SERVER_ERROR`

```
{ "code":"SERVER_ERROR", "description":"We are facing some trouble...", "reason":"NA", ... }
```

Origin: **Razorpay's own payment-create endpoint** (`.../standard_checkout/
payments/create`, HTTP 500). A provider-side failure of that specific auth
payment attempt — transient, or the chosen instrument/bank does not support the
recurring mandate. It is not returned by any ExamForge endpoint (ExamForge only
calls `/v1/subscriptions` create + verification, both server-side). The
previously-observed console `loader.min.js → localhost:*.png` refusals and
loopback-CORS blocks are Razorpay SDK device-fingerprinting and are harmless.

## 4. Root cause — no UPI option (the actual blocker)

Per Razorpay's **Subscriptions FAQ**, methods for *subscriptions* are: Cards
(general), **UPI (early access)**, eMandate (limited access). Critically:
*"How do I enable/disable payment methods for Subscriptions? Contact our support
team. This cannot be done from the Dashboard."*

Therefore **UPI AutoPay for subscriptions must be enabled per-merchant by
Razorpay Support** (commonly gated on completed KYC). No Checkout option
ExamForge can pass forces it to appear. This is an **external account dependency
— marked BLOCKED**, per the task's own instruction not to fake it.

Action required on the Razorpay account (outside this codebase):
1. Complete KYC / account activation in Test/Live as applicable.
2. Request "UPI for Subscriptions (UPI AutoPay)" enablement from Razorpay Support.
3. Until then, use **domestic card** subscription authentication
   (`4718 6091 0820 4366`) to test the full lifecycle.

## 5. Files changed

| File | Change |
| --- | --- |
| `src/components/entitlements/razorpay-loader.ts` | Added `describeRazorpayCheckoutFailure()` (safe mapping of `invalid_vpa` / `SERVER_ERROR` / unknown; Test-Mode UPI nudge without hardcoding the test VPA) and `isRazorpayTestKey()`. |
| `src/components/entitlements/razorpay-checkout.tsx` | Registered `checkoutWindow.on("payment.failed", …)` to surface the safe message and re-enable the control; never claims success. Typed the `.on()` handler. |
| `src/features/billing/core.ts` | Renamed logger to `billingLogger`; added `safeFailureDetail()`; the `createCheckoutForUser` and `verifyCheckoutForUser` catch blocks now log `checkout.create_failed` / `checkout.verify_failed` with sanitized `{kind, status, providerCode}` instead of swallowing the error. |
| `src/components/entitlements/__tests__/razorpay-loader.test.tsx` | +5 tests for the failure mapper and test-key classifier. |
| `docs/PAYMENTS.md` | New §3a: Test Mode payment methods, domestic-vs-international, UPI external dependency, documented test credentials. |

No change to: subscription architecture, the Razorpay cancel operation
(`cancel_at_cycle_end:true`), entitlement/period semantics, webhook handler, or
any credential handling.

## 6. Error-handling behavior (before → after)

- **Before:** an in-checkout `invalid_vpa`/`SERVER_ERROR` produced no ExamForge
  message (no `payment.failed` listener); server create/verify failures returned
  a generic message with zero diagnostics.
- **After:** the student sees, for UPI in Test Mode, *"Razorpay rejected the UPI
  ID. In Test Mode, use the documented Razorpay test UPI ID."*; for provider/
  server failures, *"Razorpay could not complete this payment. Please retry. Your
  plan has not changed."* Server logs carry sanitized `{kind,status,providerCode}`
  under `[billing] checkout.create_failed` / `checkout.verify_failed`.

## 7. Secrets

Never logged/returned: `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`,
`EXAMFORGE_BILLING_MUTATION_TOKEN`, Authorization headers, card/CVV/OTP/VPA, or
full provider payloads. Safe diagnostics only: operation name, HTTP status,
sanitized provider code, subscription-ID suffix. Key ID (`rzp_test_…`) is public
and is the only identifier read client-side.

## 8. Cancellation regression

The cancellation fix from the prior change is intact (typed categories, strict
auth→validate→provider-cancel→local-write sequence, idempotent already-scheduled
handling, `cancel_at_cycle_end:true`, no immediate revocation). Its user message
was already standardized to *"We couldn't cancel the subscription right now.
Please try again."* — the older `"couldn't update your cancellation"` string in
the screenshot predates that fix. **Relationship to this issue:** if the
underlying Razorpay account cannot authenticate a subscription (no working
method / KYC), there will be no `ACTIVE` subscription to cancel, so both symptoms
share the same external root — account payment-method enablement.

## 9. Verification (local, mock mode)

| Check | Result |
| --- | --- |
| `npm test` | **813 passed, 0 failed** |
| `npm run db:test` | included in `npm test`, pass |
| typecheck (`tsc --noEmit`) | clean for changed files; `next build` type gen passes |
| `npm run lint` | clean |
| `npm run build` | success |
| `npm audit` | 0 vulnerabilities |
| `node scripts/qa-smoke.mjs` | **155 passed, 0 failed** |

New payment tests: 5 (failure mapping) + existing 34 billing/payment tests green.

## 10. Required real Test Mode verification — status

Per the definition of done
(`TEST MODE PAYMENT → SERVER VERIFICATION → WEBHOOK/LIFECYCLE → PLUS ENTITLEMENT
→ CANCELLATION AT CYCLE END`), the end-to-end real run is **NOT COMPLETE** and
cannot be from this sandbox — it needs the live Razorpay Test Dashboard, real
Test plan IDs/keys, a public webhook endpoint, and browser interaction.

- **UPI path:** **BLOCKED** — requires Razorpay to enable UPI-for-Subscriptions
  on the merchant account (external). `success@razorpay` will only work once UPI
  appears at checkout.
- **Card path:** **READY to run on staging** — use domestic card
  `4718 6091 0820 4366`, click **Success** on the mock bank page, then verify:
  callback → server verification → webhook lifecycle → Plus entitlement →
  Profile shows Plus → cancel-at-cycle-end keeps Plus through paid-through.

**Do not declare Razorpay fixed on a successful Checkout popup alone.** The code
and diagnostics are in place; the remaining step is the external account
enablement + a real staging card run.
