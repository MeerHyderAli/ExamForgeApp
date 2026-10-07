# Phase 46 Report — Application-Wide Reliability & Failure-Mode Hardening

## 1. Objective

Harden the existing ExamForge application against realistic failure, boundary,
concurrency, stale-state, dependency and recovery scenarios, so that when an
existing feature does not work perfectly the outcome is safe, deterministic,
recoverable, understandable, correctly authorized, free of secret leakage and
covered by automated tests.

This was a reliability phase. No product feature, academic hierarchy, database
domain, AI capability, search architecture, payment provider, planner, PYQ
architecture, notification system or staging infrastructure was added. No
migration was created.

## 2. Baseline commit

- `b664ab8 Phase 45 student academic experience polish`

## 3. Final commit

- Recorded in the agent final response after commit and push. A commit cannot
  contain its own hash.

## 4. Failure-mode inventory

The audit classified each inspected failure path as
**A** safe and correct, **B** safe but poor UX, **C** unsafe, **D** incorrect
state, or **E** untested.

| Area | Failure modes inspected | Result |
|---|---|---|
| Authentication | anonymous, expired session, missing user, missing profile, not onboarded, incomplete academic context, DB error during profile read | A — `requireUser`/`requireOnboardedUser` fail closed; a profile read error is treated as "not onboarded" rather than a lockout or redirect loop |
| Academic scope | missing/inactive scheme, branch, semester, subject, module; stale and cross-subject IDs; forged URL params | A — profile is authoritative, URL params are UI state, tree-first validation rejects stale IDs, no "all subjects" fallback |
| Student resources | missing/unpublished/archived document, entitlement lookup, presign failure, double-click | A — server action re-authorizes and returns typed safe failures; buttons disable while pending; no storage key is exposed |
| PYQs | missing collection, zero-file collection, missing/archived file, presign failure, pagination bounds | A — typed `ok:false` states with distinct empty vs failure copy |
| Important Questions | missing/unpublished/archived question, stale context | A — scope verified server-side, typed error codes |
| Answers | generation failure, malformed provider output, deleted answer, saved-answer race | A — AI errors mapped through `mapAiError`; delete/save return typed results |
| Quizzes / exams | duplicate submit, repeat submit, refresh, expired attempt, stale attempt, concurrent submit, scorer failure | A — `finalize` re-reads the attempt and returns `alreadyCompleted` instead of double-scoring; expiry handled with existing timer rules |
| Study plan / progress | duplicate completion, concurrent completion, invalid/foreign task, inactive subject | A — insert is idempotent per (user, task_key, UTC day) with `23505` recovery; task validated against the generated plan |
| Performance / readiness | no data, partial data, missing related entity, derived-data failure | A — `ok:false` unavailable states distinct from empty states |
| Results | invalid marks/credits, duplicate subject, stale version, concurrent edit/delete | A — version-aware RPC and version-matched delete; unique violation mapped to a field error |
| Search | empty/whitespace/huge query, invalid type, invalid/over-max page and pageSize, invalid UUID, stale subject/module | A — all inputs normalized and clamped (`SEARCH_MAX_PAGE`, `SEARCH_MAX_PAGE_SIZE`); no unbounded query |
| Support | missing/unauthorized request, duplicate mutation, invalid status transition | A — ownership enforced by RLS, transitions validated, admin metadata withheld |
| Billing | provider unavailable, malformed response, verification failure, ownership mismatch, duplicate verification, duplicate/stale webhook, cancellation failure | A for logic, **C for transport** — see D1; a provider failure never grants entitlement |
| AI | provider unavailable, timeout, malformed/empty output, quota exhaustion, fallback, config error | A — bounded per-request timeout, typed errors, user-safe messages, no key or raw payload exposure |
| R2 | missing object, permission error, network error, malformed response, presign failure | A for mapping, **C for transport** — see D2 |
| Server actions | auth, authorization, validation, error mapping, duplicate invocation | A — stable typed result contracts; no raw exception returned |
| API routes | method, content type, malformed body, oversized body, signature, replay | A except oversized body — see D3; raw webhook body is still verified before any parse |
| Concurrency | payments, quiz submit, study progress, results, support, AI persistence, extraction | A — existing unique constraints, version checks and event-id idempotency hold |
| Stale data | archived subject, unpublished collection, task for inactive subject, dead deep links | A for data safety, **B for presentation** — see D4 |
| Error boundaries | route failures, `notFound()`, loading states | **B** — see D4 and D5 |

## 5. Defects found

**D1 — Razorpay provider calls had no timeout (unsafe transport).**
`createRazorpayAdapter` issued `fetch` with no abort signal. Node's fetch has
no total-request timeout, so an unreachable or stalled Razorpay endpoint could
hold a checkout, verification or cancellation server action open indefinitely.

**D2 — R2 storage calls had no timeout (unsafe transport).**
The `S3Client` was constructed without a request handler configuration. The
Node handler defaults to no connection or request timeout, so one stalled
storage connection could hang an upload, download or presign request forever.

**D3 — The Razorpay webhook accepted an unbounded body.**
The raw body was read and HMAC-verified at any size, so an oversized payload
was hashed before it could be rejected.

**D4 — Authenticated routes had no shared failure boundary.**
Only six app routes declared `error.tsx`. A failure anywhere else escaped to
the root boundary, which replaces the entire app shell and can show the
"Supabase is not configured" copy that is misleading for a runtime data
failure, with no route-level recovery path.

**D5 — `notFound()` had no in-shell boundary.**
`/subjects/[subjectId]` and `/support/requests/[requestId]` call `notFound()`
for archived, unpublished or out-of-scope records, which rendered the default
bare 404 — visually indistinguishable from a server failure, outside the app
shell, and with no recovery links.

No defect required a migration, schema change, authorization change, formula
change or architectural redesign. No unsafe (C) or incorrect-state (D) defect
was found in authorization, entitlement, scoring, idempotency or scope logic.

## 6. Fixes implemented

- **D1** — added `RAZORPAY_REQUEST_TIMEOUT_MS` (15s) and attached
  `AbortSignal.timeout(...)` to every adapter call, while still honouring a
  caller-supplied signal. An abort maps to the existing
  `RazorpayApiError(0, "temporarily unavailable")`, so the failure is generic,
  non-retrying, and cannot grant entitlement.
- **D2** — added `R2_CONNECTION_TIMEOUT_MS` (5s) and `R2_REQUEST_TIMEOUT_MS`
  (30s) through a new exported `r2ClientConfig()` used by `createR2Storage`.
  Existing `StorageOperationError` mapping is unchanged.
- **D3** — added `RAZORPAY_WEBHOOK_MAX_BYTES` (1 MB) to the pure webhook
  boundary. An oversized body returns `413` before signature verification and
  before any persistence. Raw-body handling for HMAC verification is unchanged.
- **D4** — added `src/app/(protected)/(app)/error.tsx`: a group-level failure
  boundary that keeps the app shell, states that nothing was changed, and
  offers retry plus a dashboard link. It renders no error text, digest or stack.
- **D5** — added `src/app/(protected)/(app)/not-found.tsx`: an in-shell
  "not available" state that explains a missing/unpublished/out-of-scope item,
  deliberately omits "Try again", and never reveals whether the record exists
  for another user.

Deliberately not changed: timer rules, SGPA/CGPA formulas, performance and
readiness math, deterministic search ranking, PYQ extraction, entitlement
resolution, AI provider architecture, and existing retry/fallback policy.

## 7. Files changed

- `src/lib/payments/razorpay.ts`
- `src/lib/storage/r2.ts`
- `src/features/billing/webhook.ts`
- `src/app/(protected)/(app)/error.tsx` (new)
- `src/app/(protected)/(app)/not-found.tsx` (new)
- `src/lib/payments/__tests__/razorpay.test.ts`
- `src/features/billing/__tests__/webhook.test.ts`
- `src/lib/storage/__tests__/r2.test.ts` (new)
- `src/features/qa/__tests__/failure-boundaries-ui.test.tsx` (new)
- `package.json` (new `storage:test` script wired into `npm test`)
- `package-lock.json` (`npm audit fix`, non-breaking)
- `docs/HANDOFF.md`
- `docs/PHASE-46-REPORT.md` (new)

## 8. Tests added

- **Razorpay transport** — asserts every provider call carries an abort signal,
  the timeout constant is finite and sane, and an aborted call surfaces as
  `RazorpayApiError` status `0` whose message contains no abort or provider
  detail.
- **Webhook body bound** — asserts an oversized, *correctly signed* payload is
  rejected `413` without invoking the persistence callback, while a normal
  event of the same shape is still applied.
- **R2 bounds** — asserts the declared timeouts are finite and ordered, that
  they are actually applied to the resolved `NodeHttpHandler`, that the secret
  key is not serialised outside the credentials object, and that
  Content-Disposition file names are sanitised and never empty.
- **Failure boundaries** — asserts the failure boundary is generic, states
  nothing was changed, offers recovery, and leaks none of a hostile error's
  SQLSTATE, digest, stack, path, Supabase/Razorpay/R2 markers; asserts the
  not-found boundary is distinguishable, omits "Try again", and reveals nothing
  about other users' records.

No existing assertion was weakened or removed.

## 9. Security verification

- No schema, RLS policy, authorization check, entitlement rule or payment
  signature path was modified.
- The webhook still verifies the HMAC over the exact unparsed raw body; the new
  size check inspects length only and runs before hashing.
- A provider timeout now fails closed: no local lifecycle write, no retry, no
  entitlement change.
- The new boundaries are leak-tested against SQLSTATE, digests, stacks, file
  paths, Supabase/Razorpay/R2 identifiers and service-role markers.
- The R2 secret remains server-only; no public bucket or permanent URL exists.
- Full DB/RLS suite (177 checks) and the HTTP smoke suite (165 checks,
  including cross-student isolation, noindex and Server Action origin
  rejection) pass unchanged.

## 10. Concurrency / idempotency verification

Re-verified, not re-implemented:

- Quiz/exam submission re-reads the attempt and returns `alreadyCompleted`
  rather than scoring twice.
- Study task completion is unique per (user, task_key, UTC day) and recovers
  from a concurrent insert via `23505`.
- Academic result edit and delete are version-matched.
- Razorpay webhooks are deduplicated by provider event ID with
  `APPLIED`/`DUPLICATE`/`IGNORED`/`STALE` outcomes, and a persistence failure
  returns a retryable `500`.
- Resource and PYQ action buttons disable while a request is in flight.

No generic idempotency infrastructure was added; no gap required it.

## 11. Error-handling verification

- Users receive what failed, whether anything changed, and what to do next.
- No stack, SQLSTATE, Supabase error, provider body, storage key, webhook
  secret, API key or internal path reaches a student surface.
- Empty data and failed requests remain distinct across Student Corner, PYQs,
  Important Questions, Answers, Exam Prep, Study Plan, Progress, Performance,
  Readiness, Results, Search, Support and Billing; no backend failure is
  silently rendered as "no results".
- 404 is now visually and semantically distinct from a server failure.

## 12. Automated verification

- `npm ci`: PASS — 568 packages added, 569 audited
- `npm test`: PASS
  - DB/RLS: **177 passed, 0 failed**
  - Node/UI suites: **902 passed, 0 failed**
  - Total: **1,079 passed, 0 failed**
- `npm run typecheck`: PASS
- `npm run lint`: PASS
- `npm run build`: PASS on Next.js `16.3.8`
- `npm audit --audit-level=high`: PASS (exit 0)
- Local production-build smoke with mock Supabase and mock AI: PASS —
  **165 passed, 0 failed**

### Dependency advisory note

New upstream advisories appeared after Phase 45 and are unrelated to this
phase's code: `sharp` (high), `source-map-js` (high) and the
`sprintf-js`/`argparse`/`mammoth` chain (moderate). The two high advisories
were resolved with a non-breaking `npm audit fix` (lockfile only). The
remaining three moderate advisories are **not** fixed because the only offered
fix is a breaking downgrade to `mammoth@0.3.29`, which would regress DOCX
extraction. They are below the `--audit-level=high` gate and are recorded as a
tracked backlog item.

## 13. Manual testing status

- Browser testing: **NOT EXECUTED**
- Responsive/device testing: **NOT EXECUTED**
- Keyboard testing: **NOT EXECUTED**
- Screen-reader testing: **NOT EXECUTED**

No failure mode in this report was manually exercised in a browser. All
evidence is from static review and automated tests with deterministic mocks.

## 14. External validation status

- REAL STAGING VALIDATION: **NOT EXECUTED**
- REAL SUPABASE VALIDATION: **NOT EXECUTED**
- REAL R2 VALIDATION: **NOT EXECUTED**
- REAL RAZORPAY VALIDATION: **NOT EXECUTED**
- REAL AI VALIDATION: **NOT EXECUTED**
- BROWSER VALIDATION: **NOT EXECUTED**
- VERCEL: **NOT EXECUTED**

Staging infrastructure could not be provisioned in this session. The new
Razorpay and R2 timeouts are verified by unit tests against the client
configuration and a simulated abort, not against the real providers.

## 15. Deferred items

- Playwright/browser E2E and visual regression.
- Real staging validation; real Supabase, R2, Razorpay Test Mode and AI
  provider failure injection.
- Device and screen-reader testing.
- `mammoth`/`sprintf-js` moderate advisory chain (needs a non-regressing DOCX
  extraction path).
- Centralized observability and request correlation IDs.
- Advanced retry and distributed idempotency infrastructure.
- Background job/queue system for extraction.
- Richer support threads, notifications, semantic search, extracted PYQ search,
  answer PDF export, analytics caching, richer resource previews.

## 16. Final conclusion

The application was already strongly hardened at the logic layer: authorization,
scope resolution, idempotency, version safety, entitlement fail-closure and
error mapping were all audited and found safe and correct, so no behavioural
rewrite was warranted.

The genuine gaps were at the transport and presentation edges, and all five are
now fixed and regression-tested: Razorpay and R2 calls are time-bounded, the
webhook rejects oversized payloads before hashing, authenticated routes keep
the app shell on failure with a leak-free recoverable message, and a missing or
out-of-scope record is now clearly distinguishable from a server error.

All local gates pass. Production readiness is not claimed, and no external or
manual validation was performed.
