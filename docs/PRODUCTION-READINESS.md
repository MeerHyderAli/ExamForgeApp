# Production Readiness — Phase 44 Staging Setup Foundation & Launch Gate

> Date: 2026-10-01. Branch: `arena/01a0b34a-examforgeapp`.
>
> Phase 44 built a repeatable staging provisioning foundation on top of the
> Phase 43 baseline. This was an infrastructure/readiness phase only: no product
> features, no new search engine, no semantic/vector/RAG/AI search, no architecture
> rewrite and no production mutation.
>
> Honesty rule: this document records only work actually executed in this
> session. Do not infer browser, screen-reader, mobile-device, provider,
> hosted-Supabase, Vercel, production, or real staging validation from local
> build/test/smoke success.

---

## 1. Executive summary

**Final Phase 44 recommendation:** the repository is better prepared for a
repeatable isolated staging run, but **not ready for production launch** from
this session.

Reason: Phase 44 added a secret-free environment matrix, staging runbook,
synthetic data plan, security checklist and offline staging preflight. Real
staging credentials/tooling are still unavailable in this session, so no Vercel
staging deploy, hosted Supabase validation, R2 validation, Razorpay Test Mode
lifecycle, real AI provider validation, browser validation, responsive testing,
screen-reader testing or staging observability review was executed.

Required limitation statement: **Real staging validation was not executed in this
session.**

No RED production-readiness blocker was discovered, but this is because real
staging/browser/provider validation still did not run. External readiness areas
remain YELLOW until validated against isolated staging.

Dedicated records:

- Phase 43 provisioning attempt: [`STAGING-VALIDATION.md`](./STAGING-VALIDATION.md)
- Phase 44 setup foundation: [`PHASE-44-REPORT.md`](./PHASE-44-REPORT.md)
- Staging setup runbook: [`STAGING-SETUP.md`](./STAGING-SETUP.md)

---

## 1A. Local baseline retained and re-verified

The Phase 42/43 local validation baseline remains intact. Phase 44 re-ran the
full local gates after adding staging runbooks/preflight and after updating
Next.js to remediate a new critical advisory:

- `npm ci` passed: 615 packages installed, 616 packages audited, `found 0 vulnerabilities`;
- `npm test` passed with `db:test` **177/0**, Node/UI suites **886/0**, total
  recorded assertions **1,063/0**; this includes the SEO test script;
- local production-build QA smoke passed **165/0**;
- `npm run typecheck`, `npm run lint`, `npm run build` and
  `npm audit --audit-level=high` passed;
- `git diff --check` passed;
- protected SEO coverage for `/pyqs` and `/subjects` remains fixed;
- transitive `brace-expansion` advisories remain remediated in `package-lock.json`;
- new `next` advisory was remediated by updating `next` and `eslint-config-next`
  to `16.3.8`.

These are local results, not real staging validation.

---

## 2. Phase 44 environment inventory

### Runtime and framework versions

| Item | Observed / configured |
| --- | --- |
| Node runtime in sandbox | `v22.22.3` |
| npm | `10.9.8` |
| `.nvmrc` | `22` |
| `package.json` engines | `node >=20.9 <23` |
| Next.js | `16.3.8` |
| React | `19.2.8` |
| TypeScript | `^5` |
| ESLint | `^9` |

### Deployment and migration inventory

| Item | Result |
| --- | --- |
| Deployment config found | `.github/workflows/ci.yml` |
| Vercel CLI | unavailable in this session |
| Supabase CLI | unavailable in this session |
| GitHub CLI | available |
| `.vercel` project metadata | not present |
| Supabase migrations | 25 SQL files through `20260923000001_pyq_extraction_hardening.sql` |

### Environment variables checked

Checked by name only; no secret values were printed or stored.

| Class | Variables |
| --- | --- |
| Public/build | `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` |
| Server-only secrets | `SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`, `GROQ_API_KEY`, `OPENROUTER_API_KEY`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `EXAMFORGE_BILLING_MUTATION_TOKEN`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` |
| Server config / optional | `AI_PROVIDER`, provider model names, `OPENROUTER_FREE_ONLY`, AI quotas/timeouts, Razorpay Test plan IDs/price metadata/total count, R2 account/bucket/endpoint/TTL, document upload/processing limits |
| Deployment tokens checked | `VERCEL_TOKEN`, `SUPABASE_ACCESS_TOKEN`, `SUPABASE_PROJECT_REF` |

All checked staging/provider/deployment values were unset in this session.
Therefore **Staging infrastructure could not be provisioned in this session.**

---

## 3. Audit scope completed

Phase 44 re-audited package/config, Next config, proxy/middleware, environment
handling, `.env.example`, Supabase clients/config/migrations/RLS coverage, R2
storage config, AI config, Razorpay/billing code, health endpoint,
CSP/security headers, SEO/public URL behavior, smoke scripts, deployment scripts,
CI workflow and readiness/handoff/QA documentation. It built new staging
readiness docs and an offline preflight without changing product behavior.

Important audited files:

- `package.json`, `package-lock.json`, `.nvmrc`
- `.github/workflows/ci.yml`, `next.config.ts`, `src/proxy.ts`
- `.env.example`
- `src/lib/supabase/server.ts`, `src/lib/supabase/client.ts`, `src/lib/supabase/admin.ts`
- `src/lib/ai/config.ts`, `src/lib/storage/config.ts`
- `src/lib/payments/razorpay.ts`, `src/features/billing/core.ts`
- `src/lib/seo.ts`, `src/app/robots.ts`, `src/app/sitemap.ts`
- `scripts/qa-smoke.mjs`
- `supabase/migrations/`

No production data, production subscriptions, production R2 objects, Razorpay
Live Mode configuration, AI provider configuration, or hosted database was
mutated.

---

## 4. Bugs fixed in Phase 42

### 4.1 Protected academic routes missing from non-indexable SEO prefix list

**Finding:** `src/proxy.ts` protects `/pyqs` and `/subjects`, but
`src/lib/seo.ts` did not include those prefixes in `NON_INDEXABLE_PREFIXES`.
That meant `robots.txt` did not explicitly disallow those protected academic
surfaces, even though authentication and layout defaults still protected/noindexed
page content.

**Fix:** Added `/pyqs` and `/subjects` to `NON_INDEXABLE_PREFIXES`.

**Regression coverage:**

- Added `src/lib/seo/__tests__/seo.test.ts` assertion that protected academic
  surfaces remain non-indexable.
- Strengthened `scripts/qa-smoke.mjs` to verify robots/sitemap/noindex coverage
  for protected academic routes including `/pyqs`, `/subjects`, `/search`,
  `/student-corner`, IQ, Answers, Exam Prep, Study Plan, Performance, Readiness,
  Results, Support, Profile, Admin, Auth and API surfaces.

### 4.2 High-severity transitive audit advisory

**Finding:** Fresh `npm audit --audit-level=high` reported a high-severity
transitive `brace-expansion` advisory after `npm ci`.

**Fix:** Ran `npm audit fix`, which updated only transitive lockfile entries:

- `brace-expansion` `1.1.18` → `1.1.21`
- nested `brace-expansion` `5.0.9` → `5.0.12`

`npm audit --audit-level=high` then reported `found 0 vulnerabilities`.

### 4.3 Critical Next.js advisory during Phase 44

**Finding:** Phase 44 `npm ci`/audit surfaced a critical `next` advisory for
`next@16.3.4` affecting `>=16.2.0 <16.3.6`.

**Fix:** Applied the targeted non-major framework update:

- `next` `16.3.4` → `16.3.8`
- `eslint-config-next` `16.3.4` → `16.3.8`

`npm audit --audit-level=high` then reported `found 0 vulnerabilities`.

---

## 5. Automated verification performed

All commands below were executed locally in this session.

| Gate | Result |
| --- | --- |
| `npm ci` | PASS — 615 packages installed from lockfile; 616 packages audited; `found 0 vulnerabilities` |
| `npm test` | PASS — DB/RLS 177 passed, 0 failed; Node/UI suites 886 passed, 0 failed; total automated assertions recorded: 1,063 passed, 0 failed; includes SEO tests |
| `npm run typecheck` | PASS |
| `npm run lint` | PASS |
| `npm run build` | PASS — Next.js `16.3.8` production build completed; 9 static-generation steps completed; routes built dynamically under proxy |
| `npm audit --audit-level=high` | PASS — `found 0 vulnerabilities` after Next.js advisory remediation |
| `node scripts/qa-smoke.mjs` against production build + mock Supabase | PASS — 165 passed, 0 failed |
| `git diff --check` | PASS |

Smoke environment used local `next start` with mock Supabase and mock AI:

```text
NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321
NEXT_PUBLIC_SUPABASE_ANON_KEY=x
NEXT_PUBLIC_SITE_URL=http://127.0.0.1:3000
AI_PROVIDER=mock
```

This is a local production-build smoke, not hosted staging or browser validation.

---

## 6. Local functional validation summary

The production-build HTTP smoke exercised this local mock-backed path:

User/authentication guards → onboarding redirect handling → protected app pages →
My Semester → Search → Student Corner → PYQs → Important Questions → Answers →
Quiz/Exam Prep → Study Plan/Progress → Performance/Readiness → Results-adjacent
protected pages → Support → Billing/Plans where available.

Covered locally by automated smoke and/or unit/integration suites:

- Anonymous redirects for protected routes.
- Safe `?next=` handling and open-redirect rejection.
- Invalid credentials and garbage-session handling.
- Logged-in guest redirection away from auth pages.
- Onboarding-required user redirection.
- Student/admin boundary for admin routes.
- Support ownership/admin boundary.
- Academic URL-state hardening for malformed, duplicate, SQL-ish, cross-subject
  and out-of-scope query parameters.
- Search exact/malformed/long/wildcard-like query handling at local smoke level
  and deterministic Phase 40/41 unit/integration level.
- Protected academic route rendering with `<h1>` and `<main>`.
- Premium/storage/provider-secret leakage checks in student HTML.
- Public `/plans` behavior when billing setup is absent.

Not covered in this session: real hosted Supabase auth/session expiry/email,
real staging academic data, real R2 signed URLs, Razorpay Checkout/webhook Test
Mode, live AI-provider calls, real browser interactions, real mobile/desktop
viewports, real screen reader, Search Console/crawler behavior, production logs,
or deployed observability.

---

## 7. Security validation summary

Validated locally via code audit, source tests, DB/RLS tests and production-build
smoke:

- CSP with nonce on local production pages/redirects; smoke verifies no
  `unsafe-inline`/`unsafe-eval` in production `script-src` and every `<script>`
  carries the request nonce.
- `Strict-Transport-Security`, `X-Content-Type-Options`, `X-Frame-Options: DENY`,
  `Referrer-Policy`, `Permissions-Policy`, and no `X-Powered-By`.
- Foreign-origin Server Action POST rejected by Next.js.
- Service-role client is server-only and test-enforced not to be imported by app
  code.
- No service-role key, provider key, Razorpay secret, storage key, private URL,
  or other-user identity appeared in smoke-checked student HTML.
- Public SEO metadata omits personal academic/payment identifiers.
- RLS/migration suite passed 177 checks over the full ordered migration set.
- Protected academic route indexing now fails closed through default noindex plus
  explicit `robots.txt` disallows.

Limitations:

- Hosted Supabase RLS/grants/functions were not validated because no staging
  project/credentials/CLI were available.
- Deployed CSP console/network behavior was not tested in a browser.
- No penetration test, DAST scan, WAF/rate-limit validation, or production log
  review was performed.

---

## 8. Local performance measurement

Measured only against local production build + mock Supabase after warm-up. These
numbers are total HTTP response times from inside the sandbox, not browser Core
Web Vitals, hosted staging latency, CDN behavior, hydration cost, LCP, INP or CLS.

| Route | Status | Local total ms | Bytes |
| --- | ---: | ---: | ---: |
| `/api/health` | 200 | 3.5 | 11 |
| `/` | 200 | 9.1 | 40,606 |
| `/dashboard` | 200 | 72.9 | 199,612 |
| `/my-semester` | 200 | 63.7 | 136,109 |
| `/search?q=data&type=all` | 200 | 46.8 | 102,326 |
| `/subjects/<subjectId>` | 200 | 59.4 | 112,335 |
| `/student-corner` | 200 | 38.6 | 118,426 |
| `/pyqs` | 200 | 54.4 | 83,169 |
| `/exam-prep` | 200 | 53.7 | 98,129 |

Server logs after smoke/timing showed expected hostile-test messages only:
invalid/chunked garbage auth-cookie handling and a rejected foreign-origin Server
Action. No unexpected runtime error was observed locally.

---

## 9. Browser, responsive and accessibility status

No real browser automation/tooling was available in this session. No claim is
made for manual browser validation, real screen-reader validation, real device or
viewport validation, Lighthouse, axe, Core Web Vitals, keyboard traversal, colour
contrast, zoom, reduced motion, or light/dark visual review.

What was validated:

- Code/SSR assertions for landmarks, headings, labels, ARIA states/live regions,
  mobile-nav item count and route skeletons through existing automated suites.
- Smoke-level HTML presence of `<h1>` and `<main>` on protected pages.

Remaining manual/browser work:

- Keyboard flow: auth, dashboard, search, filters, quiz/exam, dialogs, support,
  billing and admin.
- Screen reader: VoiceOver/NVDA announcements for headings, forms, errors,
  filters, quiz states, readiness/progress status and dialogs.
- Responsive devices/viewports: 320/360/390/414/768/1024/1280/1440 px in light
  and dark mode, checking overflow, bottom-nav clearance and chart/card layouts.
- Browser console CSP/network review on a deployed staging URL.

---

## 10. External infrastructure status

**Staging infrastructure could not be provisioned in this session.**

| Domain | Phase 42 status |
| --- | --- |
| Vercel staging deploy | NOT TESTED — no Vercel CLI/token/project metadata |
| Supabase hosted staging | NOT TESTED — no access token/project ref/credentials/CLI |
| R2 | NOT TESTED — credentials unset |
| Razorpay Test Mode | NOT TESTED live — keys/secrets/plan IDs unset; automated adapter/core/webhook tests pass locally |
| AI providers | NOT TESTED live — provider keys unset; mock provider used locally |
| Search Console / crawler behavior | NOT TESTED |
| Browser/mobile/a11y tooling | NOT TESTED |
| Production data/subscriptions/objects | NOT TOUCHED |

---

## 11. Production readiness gate

GREEN means sufficiently validated in the available local environment. YELLOW
means implementation exists but validation is incomplete, generally because
hosted staging/provider/browser infrastructure was unavailable. RED means a known
critical blocker. Phase 43 found no RED blocker, but real staging validation did not run.

| Area | Gate | Evidence / remaining validation |
| --- | --- | --- |
| Build | YELLOW | Local `npm run build`, typecheck and lint passed in Phase 42/43, but hosted Vercel staging build/deploy was not tested. |
| Automated tests | GREEN | `npm test`: 177 DB/RLS + 886 Node/UI assertions = 1,063 passed, 0 failed. |
| Authentication | YELLOW | Local smoke covers redirects, invalid credentials, garbage cookies and onboarding. Real Supabase hosted auth/session/email/expiry not tested. |
| Authorization/RLS | YELLOW | 177 DB/RLS checks passed on local migrations. Hosted Supabase grants/policies/functions not tested. |
| Academic scoping | YELLOW | Unit/integration/smoke cover malformed and cross-scope params. Real staging data/accounts not tested. |
| Search | YELLOW | Phase 40/41 suites + smoke pass. Realistic staging academic data and browser flow not tested. |
| Student Corner | YELLOW | Local suites/smoke pass, no storage-key leak. Real R2 signed URL/open/download/expiry not tested. |
| PYQs | YELLOW | Local suites/smoke pass; SEO hardening added. Real staging files/extraction/browser PDF flow not tested. |
| Important Questions | YELLOW | Local suites/smoke pass. Real staging data/browser flow not tested. |
| Answers | YELLOW | Local suites/smoke pass. Real user browser flow not tested. |
| Exam Prep | YELLOW | Local suites/smoke pass. Real browser flow not tested. |
| Study Plan | YELLOW | Local suites/smoke pass. Browser interactions and two-tab behavior not tested. |
| Progress | YELLOW | Local suites/smoke pass. Real browser interactions not tested. |
| Performance | YELLOW | Local feature suites/smoke pass. Real staging/user data and browser validation not tested. |
| Readiness | YELLOW | Local suites/smoke pass. Real staging/user data and browser validation not tested. |
| Results | YELLOW | Local suites/build/smoke-adjacent checks pass. Real browser/manual flow not tested. |
| Support | YELLOW | Local ownership/admin smoke and suites pass. Real email/chat/attachments do not exist; deployed workflow not tested. |
| Monetization | YELLOW | Local entitlement/billing UI and DB tests pass. Real checkout lifecycle not tested. |
| Razorpay | YELLOW | Test-only config/HMAC/core/webhook tests pass. Real Razorpay Test Mode Checkout/webhook/cancel/renewal not tested. |
| R2 | YELLOW | Local storage contract/mocks pass. Real bucket/private object/signed URL expiry not tested. |
| AI | YELLOW | Mock provider and offline provider tests pass. Real provider quota/timeout/error behavior not tested. |
| Security headers/CSP | YELLOW | Local production-build smoke verifies headers/CSP on pages/redirects, but deployed staging HTTP responses and browser console were not tested. |
| SEO | YELLOW | Unit + smoke pass; `/pyqs` and `/subjects` fixed in non-indexable prefixes, but staging `NEXT_PUBLIC_SITE_URL`, robots, sitemap and private noindex were not tested on a real origin. |
| Responsive UX | YELLOW | Code/SSR partial checks only. No real viewport/device validation. |
| Accessibility | YELLOW | Code/SSR partial checks only. No real keyboard/screen-reader/axe validation. |
| Deployment | YELLOW | CI/deploy config audited; local build passes. Vercel/Supabase staging deploy not tested. |
| Observability | YELLOW | `/api/health` smoke passes. No error monitoring, uptime checks, alerting or log drain configured/validated. |

---

## 12. Production blockers and deferred backlog

### Production blockers from this session

No code-level RED blocker was found. However, production launch should remain
blocked until these non-code validation gates complete:

1. Provision isolated staging infrastructure and run the full staging flow.
2. Apply migrations to hosted staging Supabase and validate RLS/grants/functions
   with Anonymous, Student A, Student B and Admin test accounts.
3. Run Vercel staging deploy of the current branch with production-equivalent env.
4. Validate R2 private bucket, signed URL open/download/expiry/wrong-scope denial.
5. Validate Razorpay Test Mode Checkout, webhook HMAC/idempotency, cancellation,
   renewal and duplicate delivery.
6. Validate a real AI provider request, quota, timeout and fallback/error handling.
7. Complete browser QA: desktop/mobile responsive, keyboard, screen reader, visual
   contrast, light/dark, reduced motion, browser console and network/CSP.
8. Configure/validate observability, backups/PITR, uptime checks and alerting.
9. Complete privacy/legal/payment/ad-provider reviews as applicable.

### Deferred backlog

- Browser responsive matrix across key app surfaces.
- Screen-reader and keyboard pass with documented issues/fixes.
- Real staging academic dataset for search, Student Corner, PYQs, IQ, answers,
  exam prep, study plan, progress, performance and readiness.
- Provider-specific operational runbooks for Supabase, R2, Razorpay, AI and Vercel.
- Observability integration with strict PII/academic-data scrubbing.
- Search Console submission and crawler validation after `NEXT_PUBLIC_SITE_URL` is
  set to the real origin.

---

## 13. Required pre-production checklist

- [ ] Confirm `NEXT_PUBLIC_SITE_URL` is the canonical production origin.
- [ ] Confirm all server-only secrets are configured only as server/runtime env.
- [ ] Deploy to isolated staging and confirm no production data is used/mutated.
- [ ] Run all required local gates in CI on the exact deployment commit.
- [ ] Validate hosted Supabase migrations/RLS/functions and test accounts.
- [ ] Validate complete target flow in browser:
  User → Authentication → Onboarding / Academic Profile → My Semester → Subject
  Hub → Search → Notes / PYQs / Important Questions / Answers → Exam Prep →
  Study Plan / Progress → Performance / Readiness → Results → Support → Billing
  / Plus where applicable.
- [ ] Validate security headers/CSP/noindex/robots/sitemap on the deployed origin.
- [ ] Validate R2, Razorpay Test Mode and AI provider behavior on staging.
- [ ] Complete responsive, keyboard, screen-reader and realistic performance QA.
- [ ] Review logs for errors, secret leakage and PII/academic-data exposure.
