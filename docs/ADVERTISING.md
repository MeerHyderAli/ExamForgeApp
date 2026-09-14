# Advertising architecture (Phases 28 and 31)

> **Phase 31 status:** advertising remains disabled by default; the corrected
> development-only no-network fixture verifies Free-shows / current-Plus-hides /
> prohibited-Quiz-hides. No real provider, CMP, browser network, or deployed
> advertising result is claimed. See [`PHASE-31-DIAGNOSTIC.md`](./PHASE-31-DIAGNOSTIC.md).

## Status and non-goals

Phase 28 adds a small, **opt-in** advertising boundary for Free accounts. It
is disabled by default (`EXAMFORGE_AD_PROVIDER=none`) and has no database
migration, ad impression/click storage, profiling, payment change, or impact
on academic functionality. The repository has **not** been connected to a real
ad-provider account.

Advertising is neither a subscription system nor an entitlement source:

```text
trusted Phase 26 subscription source
  → centralized entitlement resolver
  → ADS_ENABLED
  → server AdSlot decision
  → configured provider adapter (only after consent)
```

A provider can never make a Free/Plus decision. Razorpay/Test Mode is not read
by this layer, and advertisement state can never grant or revoke Plus.

## Entitlement and failure policy

- Confirmed Free resolver output has `ADS_ENABLED = true`.
- Verified current Plus has `ADS_ENABLED = false`; `AdSlot` returns `null`, so
  there is no provider component, script, request, or reserved slot to hide.
- A syntactically valid expired/cancelled/non-entitling subscription resolves
  to Free as defined by Phase 26, so advertising may be eligible.
- A failed, absent, malformed, or ambiguous entitlement RPC is distinct from a
  confirmed Free state for this optional integration. It renders **nothing**;
  the ad provider is not initialized.
- Missing/invalid provider configuration, an unsupported placement, an
  unconfigured slot, denied/unknown consent, a blocked network, script error,
  provider queue error, or no-fill never blocks a page or academic action.

`getMyEntitlements()` retains its existing feature-authorization contract.
`getMyEntitlementResolution()` adds only a server-side source-integrity flag
for optional privacy-sensitive integrations; feature gates must continue using
the existing entitlement snapshot helpers.

## Controlled placements

The vocabulary in `src/lib/advertising/types.ts` is closed:

| Approved vocabulary | Current route integration |
| --- | --- |
| `DASHBOARD` | `/dashboard`, once at the end of the study dashboard |
| `STUDENT_CORNER` | `/student-corner`, after the successfully loaded resource surface |
| `STUDY_PLAN` | `/study-plan`, after a successfully loaded plan |
| `PERFORMANCE` | `/performance`, after a successfully loaded dashboard |
| `RESOURCE_LIST`, `RESULTS`, `READINESS` | Reserved, **not rendered in Phase 28** |

Every surface uses the server component `<AdSlot placement="…" />`; pages do
not import an ad provider or invent strings. The current cap is one optional
slot on each of the four listed routes per page render.

### Prohibited surfaces

No advertising component is integrated in active quiz/exam questions or
results, answer submission, timers, navigation, checkout/plans, auth/password
flows, Profile/security controls, Support forms, AI Ask/Assistant conversation,
error states, or admin pages. In particular, ads are never placed inside Exam
Mode, between questions, or over the timer/submit controls. Results remain
ad-free in this initial rollout because they contain private academic facts.

## Provider-neutral boundary

- `src/lib/advertising/types.ts` owns `AdProvider`, `AdSlot`,
  `AdPlacement`, and `AdRenderDecision`.
- `src/lib/advertising/config.ts` validates one central provider setting and
  maps only allowed placement environment names to a provider slot.
- `src/lib/advertising/decision.ts` is server-only. It combines a confirmed
  resolver result, a known placement, and valid config into the sole render
  decision.
- `src/components/advertising/ad-slot.tsx` is the server boundary. It passes a
  safe placement/provider DTO—not an entitlement, user ID, academic field,
  payment reference, or raw config—to `ad-slot-client.tsx`.
- `src/components/advertising/providers/adsense-provider.tsx` is the only
  Google-specific adapter. Replacing a provider does not require route edits.

## Configuration

All settings are server configuration and intentionally have no
`NEXT_PUBLIC_*` name. They are listed in `.env.example`.

| Variable | Required for | Rule |
| --- | --- | --- |
| `EXAMFORGE_AD_PROVIDER` | any provider | `none` (default), `test`, or `adsense` |
| `EXAMFORGE_ADSENSE_CLIENT_ID` | AdSense | `ca-pub-` plus 16 digits |
| `EXAMFORGE_ADSENSE_NON_PERSONALIZED` | AdSense | must be exactly `true` |
| `EXAMFORGE_ADSENSE_SLOT_<PLACEMENT>` | each rendered AdSense placement | 6–20 digits; unset means that placement renders nothing |

`test` is a labelled, no-network development preview and is explicitly
rejected when `NODE_ENV=production`. It is not an advertisement and can never
be used to show fake production ads. `adsense` requires a valid client ID,
non-personalized flag, and at least one valid centrally configured slot.
Invalid or partial input disables rendering.

## Consent, privacy, and student data

Phase 28 intentionally does **not** claim legal/regulatory compliance and does
not add a consent banner, CMP, cookie writer, database record, user profile,
behavioral profile, impression log, or click log. Real-provider loading stays
blocked until the first-party cookie `examforge_advertising_consent=granted`
is set by a separately reviewed consent-management implementation and the
`examforge-advertising-consent-change` event is dispatched. `unknown` and
`denied` render nothing.

The only supported real-provider request is non-personalized (`data-npa="1"`).
ExamForge sends no custom targeting data and never forwards marks, grades,
academic history, results, SGPA/CGPA, quiz/exam answers or performance,
readiness, study activity, AI conversations, support requests, internal user
IDs, provider subscription IDs, or payment data. The provider adapter receives
only the public publisher ID, central provider slot ID, and fixed placement.

A production legal/privacy review must determine applicable consent, notice,
retention, child/student protections, jurisdictional requirements, and the
provider's current policy before a real provider is enabled. Do not treat a
manually forged browser cookie as consent; integrate an approved CMP first.

## Lazy loading, layout, accessibility, and failures

For a consented Free user with a configured provider, the AdSense adapter uses
`IntersectionObserver` with a small root margin, an asynchronous one-time
script loader, and a shared promise/DOM ID to prevent duplicate script tags.
It reserves a modest `min-h-24` only for that eligible slot. It removes its
container after script/queue failure and never shows student-facing provider
errors. Normal ad blockers and no-fill are therefore non-fatal.

The test preview and real container use an `<aside>` with an explicit
Advertisement label; they do not imitate buttons, academic cards, close
controls, or required interactions. Existing responsive `w-full`, overflow,
spacing, focus-ring, light/dark token, reduced-motion, sidebar, sticky-header,
and mobile-bottom-navigation conventions are reused. Browser/device/assistive
technology verification is still required before enabling a real provider.

## CSP

`src/proxy.ts` appends provider sources only for a complete valid AdSense
configuration. The narrow set is:

- `script-src`: `https://pagead2.googlesyndication.com`
- `connect-src`: that origin plus `https://googleads.g.doubleclick.net`
- `frame-src`: those origins plus `https://tpc.googlesyndication.com`
- `img-src`: the same three narrow origins

No `*`, `unsafe-inline`, or `unsafe-eval` is added for advertising. `script-src`
continues to use the existing nonce and `strict-dynamic`. If the provider
requires an additional origin in a deployed browser, do not broaden the policy
blindly: identify the exact request, review it, add the smallest documented
origin in `src/lib/advertising/csp.ts`, add a regression test, then recheck the
browser console.

## Exact real-provider setup (manual; not performed)

1. Complete account/policy approval with the intended provider. Decide whether
   serving advertisements to the target student audience is appropriate.
2. Complete privacy/legal review and deploy a reviewed consent manager. It must
   write `examforge_advertising_consent=granted` only after valid consent and
   emit `examforge-advertising-consent-change`; keep unknown/denied as no-ad.
3. Create only the desired responsive AdSense units for the four current
   approved placements. Do **not** create/use units for exams, AI, support,
   auth, checkout, or results.
4. In the applicable deployment environment set `EXAMFORGE_AD_PROVIDER=adsense`,
   `EXAMFORGE_ADSENSE_CLIENT_ID`, `EXAMFORGE_ADSENSE_NON_PERSONALIZED=true`, and
   only the required `EXAMFORGE_ADSENSE_SLOT_*` variables. Do not use live
   payment credentials, add `NEXT_PUBLIC_` secrets, or commit values.
5. Redeploy so the server-side config and CSP rebuild. Verify a Free user with
   granted consent receives at most one slot per approved page; verify an
   active Plus account has no slot, script, network request, or blank space.
6. With DevTools Network/Console, validate the exact CSP source set, ad-blocker
   behavior, no sensitive request parameters, script failure/no-fill behavior,
   keyboard/focus order, screen-reader label, 320/360/390/768/1024+ layouts,
   light/dark modes, and no mobile-navigation/sticky-header overlap.

## Automated verification

`npm run advertising:test` contains 13 offline checks: entitlement/placement
decisions, expired vs malformed lifecycle behavior, configuration validation,
no sensitive decision data, consent handling, narrow CSP, prohibited-route
source guards, accessible SSR, lazy no-consent markup, script URL/loading,
duplicate prevention, failed-load cleanup/retry, and provider queue failure
containment. It passed in Phase 31, as did the full `npm test` regression and
production-build mock smoke recorded in `docs/QA.md`.

Phase 31 also ran a **development-only, no-network** integration probe with
`EXAMFORGE_AD_PROVIDER=test`, an onboarded mock user, verified HTTP statuses,
and an entitlement-RPC assertion after inserting a current Plus fixture. It
confirmed labelled test slots for Free Dashboard and Student Corner, no markup
on Quiz, and no markup for the active-Plus Dashboard. This is application
policy evidence only—not a real ad request, CMP, fill, browser or deployed
provider result.
