# ExamForge — Production deployment (Phase 23)

Repeatable, secret-free description of how ExamForge is built, configured,
deployed, verified and rolled back. Variable **names** only — never values.
Local/dev setup lives in `docs/SETUP.md`; the QA recipe in `docs/QA.md`.

> **Status honesty.** Phase 43 attempted staging provisioning but did not
> validate a hosted staging or production deployment. Anything marked
> local/repository-side was verified in this repo; anything requiring Vercel,
> hosted Supabase, R2, Razorpay, AI providers, browser tooling, DNS or production
> dashboards remains MANUAL unless a dated verification note says otherwise.
>
> Phase 43 required limitation: **Staging infrastructure could not be provisioned
> in this session.**

## Phase 43 deployment status

- Current branch for this session: `arena/01a0b34a-examforgeapp`.
- Local baseline from Phase 42 remains intact with Next.js `16.3.8` and React
  `19.2.8`.
- Deployment config present in this checkout: `.github/workflows/ci.yml`.
- `vercel` CLI unavailable; no `.vercel` project metadata found; `VERCEL_TOKEN`,
  `VERCEL_ORG_ID` and `VERCEL_PROJECT_ID` unset. No Vercel staging deploy was
  performed.
- `supabase` CLI unavailable; `SUPABASE_ACCESS_TOKEN`, `SUPABASE_PROJECT_REF`,
  staging Supabase URL/anon/service credentials unset. No hosted Supabase
  migration/RLS validation was performed.
- Provider credentials for R2, Razorpay Test Mode and real AI providers were
  unset. No external provider validation was performed.
- GitHub API exposed environment names `Preview` and `Production`, but no usable
  staging credentials. `gh secret list` was not accessible (HTTP 403).
- Dedicated staging attempt record: [`STAGING-VALIDATION.md`](./STAGING-VALIDATION.md).
- Historical production notes in older phase records must not be treated as Phase
  43 validation; re-run the deployment smoke matrix below on a fresh staging
  deployment before any production launch decision.

---

## 1. Architecture

| Layer | Technology | Where it runs |
|---|---|---|
| Web app | Next.js 16 (App Router, Server Components, Server Actions), React 19 | Hosting platform (Node.js runtime) |
| Auth + DB | Supabase (Postgres + GoTrue), accessed with the **anon key + RLS** via `@supabase/ssr`; per-request server client | Supabase project |
| Object storage | Cloudflare R2, **private bucket**, server-minted presigned GET URLs (`R2_URL_TTL_SECONDS`, default 900 s) | Cloudflare |
| AI | Provider chain (Gemini → Groq → OpenRouter free-only; `mock` offline), server-only keys, schema-validated output, 30 s default timeout, one retry | Server actions only |
| Advertising | Optional `ADS_ENABLED`-driven server AdSlot; no-network test provider or consent-gated non-personalized AdSense adapter; no custom targeting | Selected Free-user study surfaces only |
| Edge logic | `src/proxy.ts`: session refresh, protected-route redirect, CSP nonce | Same host |

No service-role key is used by application code (`src/lib/supabase/admin.ts`
exists but is never imported — test-enforced). No route handler mutates
state; the only API routes are `/api/health` (liveness) and `/api/ai/test`
(404 in production).

## 2. Environments

| Environment | Purpose | Supabase | R2 bucket | AI | Secrets live in |
|---|---|---|---|---|---|
| Local dev | Developer machine | Personal dev project (or mock on :54321) | dev bucket or unset (uploads disabled) | `mock` (or own key) | `.env.local` (git-ignored) |
| CI | GitHub Actions | PGlite + in-repo mock; **no real project** | in-memory | `mock` | none needed (placeholders only) |
| Preview | Every PR deployment | **Separate staging project** (never production) | staging bucket | free-tier key, low quotas | Hosting "Preview" scope |
| Production | `main` | Production project | production bucket | production keys | Hosting "Production" scope |

Rules: preview ≠ production data, separate R2 credentials per bucket,
production AI keys never set on Preview or CI, `.env*` never committed
(`.gitignore` already excludes everything but `.env.example`).

## 2A. Staging provisioning workflow (Phase 44)

Phase 44 adds a repeatable staging foundation; it does **not** claim that real
staging has been provisioned. Use these docs as the source of truth before any
manual/infrastructure run:

- Environment inventory: [`ENVIRONMENT-MATRIX.md`](./ENVIRONMENT-MATRIX.md)
- Step-by-step staging runbook: [`STAGING-SETUP.md`](./STAGING-SETUP.md)
- Synthetic data plan: [`STAGING-TEST-DATA.md`](./STAGING-TEST-DATA.md)
- Security/IDOR checklist: [`STAGING-SECURITY-CHECKLIST.md`](./STAGING-SECURITY-CHECKLIST.md)
- Phase 43 provisioning result: [`STAGING-VALIDATION.md`](./STAGING-VALIDATION.md)

Recommended staging sequence:

```text
secure credentials/tooling supplied
→ npm run staging:preflight
→ apply Supabase migrations to isolated staging
→ configure R2 staging bucket
→ configure Razorpay Test Mode + webhook
→ configure real staging AI provider/quotas
→ deploy current branch to Vercel preview/staging
→ run local automated gates
→ run browser E2E + responsive/a11y checks
→ run RLS/IDOR/security/provider checks
→ review staging logs
→ update production-readiness gate with actual evidence
```

The offline preflight command is intentionally strict and secret-free:

```bash
npm run staging:preflight
```

It prints variable names/status only, rejects local/non-HTTPS site URLs for
staging, rejects Razorpay Live key IDs, requires a real AI provider for staging,
and exits non-zero for missing mandatory staging configuration. A passing
preflight is **not** real provider validation; it only confirms the environment
shape is ready for deployment checks.

## 3. Hosting

**Target: Vercel** (repository side prepared; project creation is MANUAL).
Why: first-class Next 16 App Router / Server Actions / Proxy support,
per-environment encrypted env vars, PR preview deployments from GitHub,
managed HTTPS + custom domains, Node.js runtime (needed by `unpdf`,
`mammoth`, AWS SDK). No `vercel.json` is required — defaults are correct:

| Setting | Value |
|---|---|
| Framework | Next.js (auto-detected) |
| Node.js | 22.x (`.nvmrc` = `22`; `engines.node = ">=20.9 <23"`) |
| Install | `npm ci` |
| Build | `npm run build` (`next build`) |
| Output | Next.js default (no `output:` override) |
| Function region | pick the region closest to the Supabase project (Supabase → Settings → General) |
| Function duration | Fluid Compute default 300 s ≥ `AI_REQUEST_TIMEOUT_MS` (≤120 s) and `DOCUMENT_PROCESSING_TIMEOUT_MS` (90 s). No `maxDuration` override needed |
| Body size | Server Action limit = `DOCUMENT_MAX_UPLOAD_MB` + 1 MB, evaluated at **build** time (see `next.config.ts`) — set the variable for the Build step too |

Self-hosting alternative: `npm ci && npm run build && npm start` behind any
TLS-terminating reverse proxy that forwards `Host`/`X-Forwarded-Host`/
`X-Forwarded-Proto` (Server Action origin check and password-reset links
depend on them).

## 4. Environment variables

The authoritative LOCAL / STAGING / PRODUCTION inventory is now
[`ENVIRONMENT-MATRIX.md`](./ENVIRONMENT-MATRIX.md). The table below is retained
as a deployment quick reference.

Classification: **P** = public (inlined into the browser bundle), **S** =
server-only secret, **C** = server-only config (not secret), **B** = also
read at build time, **T** = test/dev only.

| Variable | Class | Required in prod | Notes |
|---|---|---|---|
| `NEXT_PUBLIC_SITE_URL` | P, B | **yes** | Absolute public origin (e.g. `https://examforge.example.com`). Drives canonical URLs, Open Graph, `sitemap.xml` and `robots.txt`. **Without it these fall back to `http://localhost:3000` and localhost canonicals get published to search engines.** Added in Phase 30 |
| `NEXT_PUBLIC_SUPABASE_URL` | P, B | yes | Also used to build the CSP `connect-src` |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | P, B | yes | RLS-scoped; safe to expose |
| `SUPABASE_SERVICE_ROLE_KEY` | S | **no** | Not used by the app. Do not set on hosting unless a future server job needs it |
| `AI_PROVIDER` | C | yes | `gemini` \| `groq` \| `openrouter` \| `mock`. **Never `mock` in production** (mock is not a fallback; production would return sample content) |
| `GEMINI_API_KEY` / `GROQ_API_KEY` / `OPENROUTER_API_KEY` | S | key for `AI_PROVIDER` required; others optional (enable fallback) | |
| `GEMINI_MODEL` / `GROQ_MODEL` / `OPENROUTER_MODEL` | C | no | Defaults in `.env.example` |
| `OPENROUTER_FREE_ONLY` | C | no | default `true` — refuses paid endpoints |
| `AI_REQUEST_TIMEOUT_MS` | C | no | 1 000–120 000, default 30 000 |
| `AI_MAX_ANSWERS_PER_DAY` / `AI_MAX_QUIZZES_PER_DAY` | C | recommended | Per-user daily quota (assistant shares the answers bucket) |
| `RAZORPAY_KEY_ID` | C | no | **Test Mode only** `rzp_test_…` key. Returned by a server action to Razorpay Checkout only when all billing setup is valid; never use a live key. |
| `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` | S | no | Test Mode REST/Checkout-verification secret and raw webhook HMAC secret; never browser-exposed. |
| `EXAMFORGE_BILLING_MUTATION_TOKEN` | S | no | 32+ char server-to-DB lifecycle writer capability. The matching protected DB value must be provisioned separately; see `PAYMENTS.md`. Not an admin override. |
| `RAZORPAY_PLUS_MONTHLY_PLAN_ID`, `RAZORPAY_PLUS_SEMESTER_PLAN_ID`, `RAZORPAY_PLUS_ANNUAL_PLAN_ID` | C | no | Razorpay **Test** `plan_…` IDs. All map to authorization plan `PLUS`; provider plan IDs never authorize features. |
| `RAZORPAY_SUBSCRIPTION_TOTAL_COUNT` | C | no | 1–120, default 10 provider cycles; never an entitlement rule. |
| `EXAMFORGE_PLUS_MONTHLY_PRICE_INR`, `EXAMFORGE_PLUS_SEMESTER_PRICE_INR`, `EXAMFORGE_PLUS_ANNUAL_PRICE_INR` | C | no | Display/product validation metadata; defaults ₹149/₹299/₹499 and must match corresponding Test Plan amount. |
| `EXAMFORGE_AD_PROVIDER` | C | no | `none` (default), `test` (never production), or `adsense`; missing/invalid configuration renders no ads. |
| `EXAMFORGE_ADSENSE_CLIENT_ID` | C | no | Validated publisher identifier; passed only to an already eligible, consented provider slot. No `NEXT_PUBLIC_*` provider configuration is used. |
| `EXAMFORGE_ADSENSE_NON_PERSONALIZED` | C | no | Must be exactly `true`; Phase 28 does not permit personalized/custom-targeted delivery. |
| `EXAMFORGE_ADSENSE_SLOT_*` | C | no | Digit-only ID for one approved placement; unset placement renders nothing. See `ADVERTISING.md`. |
| `R2_ACCOUNT_ID`, `R2_BUCKET_NAME` | C | yes (for resources) | Bucket names are not secrets |
| `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` | S | yes (for resources) | Token scoped to the one bucket, Object Read & Write |
| `R2_ENDPOINT` | C | no | Override only for non-default endpoints |
| `R2_URL_TTL_SECONDS` | C | no | 60–3600, default 900 |
| `DOCUMENT_MAX_UPLOAD_MB` | C, B | no | 1–100, default 20; **build + runtime** |
| `DOCUMENT_MAX_PAGES`, `DOCUMENT_MAX_OCR_PAGES`, `DOCUMENT_PROCESSING_TIMEOUT_MS`, `DOCUMENT_MAX_EXTRACTED_CHARACTERS`, `DOCUMENT_MIN_TEXT_QUALITY_SCORE`, `DOCUMENT_MIN_TEXT_CHARACTERS`, `DOCUMENT_OCR_PROVIDER` | C | no | Phase 11B tuning |
| `NODE_ENV` | C | set by platform | `production` disables `/api/ai/test` and CSP dev relaxations |
| `MOCK_DEBUG`, `SKIP_SEED`, `APP`, `SB` | T | never | Test harness / smoke script only |

`NEXT_PUBLIC_SITE_URL` **is required for staging and production**. It is the
canonical public origin used by SEO metadata, Open Graph URLs, `sitemap.xml` and
`robots.txt`. If it is missing, these SEO surfaces intentionally fall back to
`http://localhost:3000`, which is acceptable only for local development and must
not be published to crawlers.

Password-reset links and Supabase auth emails still depend on the platform request
origin and Supabase Auth URL configuration; keep those aligned with the same
canonical origin. Client-bundle exposure is test-enforced (`qa:test`): no secret
may be exposed through a `NEXT_PUBLIC_*` name.

## 5. Supabase (production project) — MANUAL

1. Create a **new** project for production (region near the hosting region).
2. **Migrations** — source of truth `supabase/migrations/` (25 files as of
   Phase 42, timestamp-ordered, all forward-only, none destructive). Apply in
   order:
   ```bash
   supabase link --project-ref <prod-ref>
   supabase db push            # applies pending migrations in filename order
   ```
   Clean-database applicability is verified by `db:test`, which applies all
   migrations to an empty PGlite Postgres before running the migration/RLS/grant
   assertions. Phase 42 local result: **177 passed, 0 failed**.
3. **Auth → URL Configuration**: Site URL = `https://<canonical-domain>`;
   Redirect URLs = `https://<canonical-domain>/**` plus, for previews,
   `https://*-<team>.vercel.app/**`. Remove `http://localhost:3000/**` from
   the **production** project.
4. **Auth → Providers → Email**: Confirm email ON; configure a real SMTP
   sender (Auth → SMTP) — the built-in mailer is rate-limited to a few
   emails/hour and unsuitable for students.
5. **Email templates**: "Reset password" must keep `{{ .ConfirmationURL }}`
   (the app's `/auth/reset-password` exchanges the code client-side).
6. **First admin**: one-time SQL `update profiles set role='admin' where id='<uuid>'`
   (docs/SETUP.md §2A.4). No env-var bypass exists by design.
7. **Backups**: Supabase Free = no automated backups; Pro = daily backups
   (7-day retention); PITR is a paid add-on. Decide the plan **before** real
   students sign up; document the choice in HANDOFF. Restoration is done from
   the dashboard (Database → Backups). Migrations are not reversible —
   recovery is forward-fix (new migration) or restore-from-backup.
8. **Indexes**: reviewed against the actual query patterns
   (`src/lib/data/*.ts`). Every hot path already has a covering index:
   `quiz_attempts (user_id, created_at desc)`, `quizzes (user_id, created_at desc)`,
   `generated_answers (user_id, created_at desc)`, `saved_answers` unique
   `(user_id, generated_answer_id)`, `study_progress (user_id, completed_at desc)`,
   `ai_usage (user_id, operation, created_at)`, `document_sources` student-scope
   composite, `important_questions` student-scope composite, `profiles` partial
   admin index. **No new index added** (none justified; nothing speculative).
   The `(user_id, completed_at desc)` order used by `/performance` is a
   filter+sort over the same user-scoped rows already selected via
   `user_id` — acceptable at current volumes; revisit with real query stats
   during a future performance review with real query statistics.

## 6. Cloudflare R2 — MANUAL

- Buckets: `examforge-dev`, `examforge-staging`, `examforge-prod` (names are
  suggestions; not secrets). One API token **per bucket**, Object Read & Write.
- Bucket stays **private**. No public bucket URL, no `r2.dev` domain.
- **CORS: none required.** The browser never fetches R2 with XHR/fetch — it
  navigates to the presigned URL (`window.open` / `<a download>`), so no
  cross-origin preflight occurs. Do not add a wildcard CORS rule.
- Presigned GET TTL default 15 min (`R2_URL_TTL_SECONDS`), disposition
  chosen server-side, URL minted only after the server authorized the
  student's academic scope + publication status.
- Known limitation (Phase 11D, backlog): if the DB delete succeeds but the R2
  delete fails, an orphaned object remains. Reconciliation deferred.
- **Real R2 verification: BLOCKED** in this environment (no credentials).
  Manual procedure: as admin upload a small non-sensitive PDF → publish →
  as a student in scope press *View* (URL opens, expires after TTL — reload
  after 15 min → 403 from R2) → as a student in another semester the
  resource is not listed and the action returns `not_found` → archive →
  permanent delete → object gone from the bucket.

## 7. AI provider — production

- Select via `AI_PROVIDER` on the server; the UI cannot choose a provider.
- Cost controls already in code: per-request timeout, `maxOutputTokens`
  (2 048–8 192 by operation), one retry, deterministic fallback chain,
  OpenRouter `max_price = 0` guard, per-user daily quotas (failed requests
  do not consume quota). Account-level spending caps must be configured in
  each provider console (**MANUAL**).
- Known backlog: quota check-then-increment race under parallel requests
  (bounded overshoot by a handful of requests; not a cost risk at current
  quotas).
- **Real provider verification: BLOCKED** here (no keys). After deploy:
  `/ask` one 2-mark question; `/quiz` one 5-question practice; `/assistant`
  one message; confirm `ai_usage` rows and no provider errors in logs.

## 8. CI/CD and branch workflow

`.github/workflows/ci.yml` (added Phase 23) runs on every PR and push to
`main`: `npm ci` → `npm run typecheck` (`next typegen && tsc --noEmit`) →
`npm run lint` → `npm test` (28 suites, PGlite + mock Supabase, mock AI —
**no live credentials**) → `npm run build` (two public placeholder vars).
Any failure fails the job.

Workflow: feature branch → PR → CI green + Vercel preview → review → merge
to `main` → production deployment. Recommended GitHub settings (**MANUAL**,
not configurable from here): protect `main` — require the `CI / verify`
check, require 1 review, block force-pushes and deletions; Vercel "Production
Branch" = `main`, previews for all other branches.

## 9. Domain, DNS, TLS — MANUAL

1. Vercel → Project → Domains: add `examforge.<tld>` and `www.examforge.<tld>`,
   set the apex as primary (www → 308 redirect to apex, handled by Vercel).
2. DNS at the registrar: apex `A 76.76.21.21` (or Vercel's current value),
   `www CNAME cname.vercel-dns.com`. TLS is issued automatically (Let's Encrypt).
3. Verify: `http://` → 308 `https://`; `www` → apex; no loop; auth email
   links land on the canonical host; a Server Action POST works (origin
   check passes because `X-Forwarded-Host` = canonical host).
4. Then update Supabase Site URL / Redirect URLs (§5.3).

## 10. Security posture (repository side, verified)

| Control | Implementation | Verified by |
|---|---|---|
| Content-Security-Policy | Per-request nonce minted in `src/proxy.ts`; Next stamps it on every framework/bundle script, root layout stamps the one hand-written inline script. `script-src 'self' 'nonce-…' 'strict-dynamic' https://checkout.razorpay.com`; a complete valid AdSense config adds only the narrow reviewed origins in `lib/advertising/csp.ts` (no wildcard). `frame-src` otherwise permits only Razorpay Checkout/API, with `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, `frame-ancestors 'none'`, `connect-src 'self' <SUPABASE_URL origin>`, `img-src 'self' blob: data:`, `font-src 'self'`. Providers are lazy/consent-gated. `style-src` keeps `'unsafe-inline'` (React/Radix inline `style=` attributes; not a script vector). Dev adds `'unsafe-eval'` + `ws:` only when `NODE_ENV=development` | smoke: header present, all `<script>` tags nonce'd, nonce unique per request, no `unsafe-*` in script-src; Razorpay source assertion; advertising config/CSP tests; `qa:test` source invariants |
| HSTS | `max-age=63072000; includeSubDomains` (no `preload`) | smoke |
| Frame protection | CSP `frame-ancestors 'none'` + `X-Frame-Options: DENY` | smoke |
| Other headers | `nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy` deny-list, `X-DNS-Prefetch-Control: off`, `X-Powered-By` removed | smoke |
| CSRF / webhook authenticity | Next.js Server-Action `Origin`/`X-Forwarded-Host` check; the Razorpay lifecycle Route Handler instead validates exact raw-body HMAC, persistent provider event ID, and a private server-to-DB writer capability before mutation | smoke: foreign-Origin action POST rejected; payment/DB tests exercise signature/idempotency |
| Open redirect | `safeRedirectPath` (rejects absolute, `//`, backslash, control chars, >2 KB) | unit + smoke |
| Caching isolation | Every route is dynamically rendered (`force-dynamic` on `(protected)`, `(app)`, `(admin)` layouts; nonce makes the rest dynamic). No `revalidate`, `unstable_cache` or `"use cache"` anywhere; auth cookie writes set `Cache-Control` via `@supabase/ssr` | `qa:test`; build output shows only `ƒ` routes |
| Rate limiting | **No application-level limiter.** Present protections: Supabase Auth built-in limits on sign-in/sign-up/reset; per-user daily AI quotas; upload size/type/page limits; Vercel platform DDoS mitigation. Remaining backlog: per-IP limits on signed-URL minting, quiz generation, and webhook abuse observability | documented |
| Secrets | none in tracked files (Phase 22 grep); `.env.local` excluded; `server-only` on every secret-reading module | `qa:test` |

**CSP final verification is a deployment task**: after the first preview
deploy, open dashboard, quiz, assistant, admin upload and the password-reset
page with DevTools console open and confirm zero CSP violation reports. If
advertising is enabled, repeat this with a consented Free account and a Plus
account; inspect exact provider requests and do not broaden sources blindly.
Known safe: R2 presigned URLs open as top-level navigations (no
`connect-src` needed). If Vercel Analytics/Speed Insights is enabled later,
`script-src` needs `https://va.vercel-scripts.com` and `connect-src`
`https://vitals.vercel-insights.com` — add via `buildCsp()` only.

## 11. Health check

`GET /api/health` → `{"ok":true}`, `Cache-Control: no-store`, bypasses the
proxy (no Supabase call). Answers "is the Node process serving?" only; no
env, version or dependency data. Dependency-aware health is a future operations backlog item.

## 12. Deployment procedure

```text
1. PR merged to main (CI green, preview smoke-checked)
2. Migrations first:  supabase db push   (production project)   ← if the PR contains a migration
3. Vercel auto-deploys main → production
4. Post-deploy smoke (§13)
```
Never ship app code that depends on a migration before the migration is
applied. If `db push` fails: stop; do **not** promote; diagnose; write a
forward-fix migration; re-run CI; retry.

## 13. Production smoke checklist

Automated equivalent exists for a local production build
(`node scripts/qa-smoke.mjs`, 165 checks against the mock stack in Phase 42 — see
`docs/QA.md`). Against the real deployment, run manually with a **test
account** and a **test PDF** (non-destructive):

- **Anonymous**: `/` 200; `/auth/login` 200; `/dashboard` → 307 `/auth/login?next=/dashboard`; `/api/health` 200; headers present (CSP nonce, HSTS).
- **Authenticated**: sign up (email confirm arrives, link lands on canonical host) → onboarding → dashboard, student-corner, important-questions, answers, quiz, study-plan, progress, performance, readiness, exam-prep, assistant, profile all 200, no console CSP errors.
- **Security**: `?subject=<foreign uuid>` not adopted; `?next=https://evil` ignored; logout works; admin routes 404/redirect for a student.
- **Quiz**: practice create → answer → submit → result; exam create → refresh → resume → submit.
- **AI**: one answer, one assistant message; malformed input rejected; quota counter increments once.
- **Storage**: admin upload → publish → student View/Download → link dead after TTL.
- **Admin**: student cannot open `/admin`; admin can list, upload, extract, manage IQ.
- **Advertising (optional)**: follow `ADVERTISING.md` only after legal/privacy
  review and a consent manager. Verify Free/consented selected surfaces, Plus
  has no slot/script/request/space, no academic data in provider requests,
  no-fill/ad blocker/script failure, narrow CSP, and responsive/a11y behavior.

## 14. Rollback

**Application**: Vercel → Deployments → previous "Ready" production
deployment → *Promote to Production* (instant, immutable build). Then §13
anonymous + authenticated smoke.

**Database**: application rollback does not undo schema. Migrations are
forward-only; recover with a new forward-fix migration, or restore from
backup (Pro plan) if data is corrupted. No fake DOWN migrations exist.

**Storage**: never delete objects as part of a rollback.

**Environment variables**: change one at a time; Vercel keeps the previous
value visible in the deployment's env snapshot.

Emergency sequence: detect → stop promotion (pause auto-deploy / do not
merge) → promote last-good deployment → assess DB/storage impact → forward-fix
or restore → smoke → communicate.

## 15. Launch checklist

Phase 42 local/repository-side items are checked below. Hosted production/staging
items must be re-run and dated before launch; they were **not** validated in this
session because staging infrastructure was unavailable.

Application
- [x] Phase 42 local production build passes · [x] tests pass · [x] TypeScript · [x] lint
- [ ] canonical domain configured and verified on staging/production (MANUAL)
- [ ] HTTPS and redirects verified on the real host (MANUAL)
- [x] security headers/CSP implemented and smoke-verified locally
- [ ] browser console/network CSP check on deployed staging (MANUAL)

Supabase
- [x] repo contains 25 ordered migrations through `20260923000001_pyq_extraction_hardening.sql`
- [x] local `db:test` migration/RLS suite passed **177/0**
- [ ] hosted staging project linked and migrated with `supabase db push` (MANUAL)
- [ ] hosted RLS/functions/grants validated with Anonymous, Student A, Student B and Admin (MANUAL)
- [ ] backup/PITR plan chosen and restore tested (MANUAL)

R2
- [x] private bucket/signed-URL model exists in code and automated mocks
- [ ] real staging bucket, private object access, signed URL expiry and wrong-scope denial tested (MANUAL)

AI
- [x] provider abstraction, timeout, quota and mock/failure behavior tested locally
- [ ] real provider key/request/quota/timeout/fallback behavior tested on staging (MANUAL)

Razorpay
- [x] Test-only config, pricing validation, HMAC/webhook core and lifecycle tests pass locally
- [ ] real Razorpay Test Mode Checkout/webhook/cancel/renewal validated on staging (MANUAL)

Advertising
- [x] opt-in entitlement/provider boundary and no-network development provider tested locally
- [ ] provider account/policy approval, consent manager and deployed Free/Plus/browser behavior verified (MANUAL)

CI/CD
- [x] workflow committed and audited
- [ ] staging deploy of the current branch recorded (MANUAL)
- [ ] branch protection and promotion/rollback procedure verified (MANUAL)

Security (automated locally): open redirect · XSS/Markdown escaping · prompt injection boundaries · RLS · service-role isolation · env exposure · Server-Action origin.

Smoke (deployed staging/production): **NOT TESTED in Phase 42**.

## 16. Logging baseline

Logged (server): request errors with digest, provider error kinds and
provider names, document-processing status transitions. Never logged:
passwords, tokens/cookies, API keys, service-role keys, presigned URLs,
raw document text, prompt contents. Where to look: Vercel → Logs
(functions + proxy), Supabase → Logs (auth/postgres), Cloudflare R2 →
metrics, provider consoles. Structured logging, alerting, uptime and
cost dashboards remain a future operations backlog item; Phase 27 deliberately
stores only privacy-preserving billing event outcomes, not payment payloads.

## 17. Known limitations / new backlog (Phase 23)

| Item | Why deferred | Phase |
|---|---|---|
| No per-IP rate limiting (signed URL, quiz generation, login beyond Supabase defaults) | Needs a shared store (KV/Upstash) — a new dependency and infra decision | future operations |
| `style-src 'unsafe-inline'` | Inline `style=` attributes from React/Radix; hash/nonce cannot cover attributes | accept / revisit if a CSS-injection surface appears |
| Nonce CSP forces full dynamic rendering (home + auth pages lost static prerender) | Pages are tiny (≤20 kB, ~6 ms); acceptable | future perf review |
| 2–3 `auth/v1/user` calls per request | Caching backlog (Phase 22) | future performance work |
| Quota check-then-increment race | Phase 7 backlog | monetization phase |
| R2 orphan on partial delete | Phase 11D backlog | later |
| Preview deployments currently share production Supabase | Temporary sole-owner exception; preview data can affect production and must not be used by other users | Create and use a separate staging Supabase project before launch |
| Real Supabase / R2 / AI / DNS / browser verification | Most live verification remains manual; the production CSP zero-violation check is complete | at deploy time / launch |

## 18. Post-Phase-28 operations backlog

Error monitoring, structured logs, uptime checks on `/api/health` + a
login-path synthetic, alerting, Supabase/DB performance monitoring, R2 and
provider monitoring, webhook delivery alerting, quota/cost monitoring, backup
verification, analytics, incident response, SLOs/SLIs, dependency-aware health
endpoint, a separately reviewed Live Mode payment decision, and—separately—ad
provider account approval, consent/CMP, legal review, no-fill/ad-blocker
monitoring, and browser/CSP verification. See `PAYMENTS.md` for billing and
`ADVERTISING.md` for the optional ad boundary/manual setup.


## 19. SEO / indexing operations (Phase 30)

Implemented in `src/lib/seo.ts`, `src/app/sitemap.ts`, `src/app/robots.ts`.

**Indexing fails closed.** The root layout defaults to `robots: { index: false, follow:
false }`; only pages using `publicMetadata()` are indexable. Most routes in this app are
authenticated and carry academic data, so a new route is non-indexable until someone
deliberately opts it in. Do not invert this default.

**Single source of truth.** `PUBLIC_ROUTES` in `src/lib/seo.ts` drives both `sitemap.xml`
and `robots.txt`. To publish a new public page, add it there — and nowhere else. It is a
hand-maintained allowlist rather than a filesystem crawl precisely so that indexing stays
a human decision.

Currently public (5): `/`, `/plans`, `/calculators/sgpa`, `/calculators/cgpa`,
`/calculators/cgpa-target`.

**Post-deploy verification**

```bash
curl -s https://<domain>/robots.txt    # real origin; Disallow for all 24 non-indexable prefixes
curl -s https://<domain>/sitemap.xml   # exactly the 5 public routes, absolute URLs
curl -s https://<domain>/ | grep -o 'rel="canonical"[^>]*'
curl -s https://<domain>/dashboard | grep -o 'content="noindex, nofollow"'
```

- [ ] Confirm `NEXT_PUBLIC_SITE_URL` is set (else canonicals say `localhost`)
- [ ] Submit `sitemap.xml` to Google Search Console
- [ ] Confirm no authenticated route appears in the index
- [ ] Re-check JSON-LD renders with its CSP nonce (strict `script-src` blocks it otherwise)

**`robots.txt` is not a security control.** It only asks well-behaved crawlers not to
fetch those paths; authentication, server guards and RLS are what actually protect the
data. Never rely on it to keep anything private.
