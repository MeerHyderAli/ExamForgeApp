# ExamForge — QA checklist (Phase 44)

Repeatable QA matrix. Status values: **VERIFIED** (or historical **PASS**) /
**FAIL** / **BLOCKED** / **NOT TESTED**. “Automated” means covered by `npm test` or
`scripts/qa-smoke.mjs`. BLOCKED items need a real browser, device or production
infrastructure unavailable in this sandbox — they are **not** passes.

**Phase 43 verification/provisioning result:** Phase 43 confirmed the Phase 42
local baseline remains present, but real staging could not be provisioned.
`vercel` and `supabase` CLIs are unavailable; Vercel/Supabase/R2/Razorpay/AI
staging credentials and `NEXT_PUBLIC_SITE_URL` are unset; only `.env.example` is
present; GitHub exposes environment names `Preview` and `Production` but not
usable secrets. **Staging infrastructure could not be provisioned in this
session.** Therefore Vercel staging, hosted Supabase, R2, Razorpay Test Mode,
real AI provider, browser E2E, responsive-device, keyboard, screen-reader and
observability validation remain BLOCKED/NOT TESTED.

Phase 44 re-ran the complete local regression gates after adding staging
runbooks/preflight and updating Next.js to `16.3.8`: `npm ci`, `npm test`,
`npm run typecheck`, `npm run lint`, `npm run build`, `npm audit --audit-level=high`,
local production-build `node scripts/qa-smoke.mjs`, and `git diff --check` all
passed. Exact counts: `db:test` **177/0**; Node/UI suites **886/0**; total
`npm test` assertions **1,063/0**; production-build mock HTTP smoke **165/0**;
final audit: `found 0 vulnerabilities`. See
[`STAGING-VALIDATION.md`](./STAGING-VALIDATION.md),
[`PRODUCTION-READINESS.md`](./PRODUCTION-READINESS.md), and
[`PHASE-44-REPORT.md`](./PHASE-44-REPORT.md).

Phase 44 also added an authoritative environment matrix, staging setup runbook,
synthetic data plan, security checklist and `npm run staging:preflight`. In the
credential-less sandbox, `npm run staging:preflight` exits `1` as intended with
**8 passed, 17 failed**. With placeholder-shaped non-secret variables it exits
`0` with **25 passed, 0 failed** and prints no secret values. This is offline
environment-shape validation only, not staging/provider validation.

## How to run everything

```bash
npm test                     # all Node/UI runners + DB/RLS (PGlite), including Phase 42/43/44 regressions
npm run staging:preflight    # offline staging env shape check; fails until real staging vars are supplied
npm run monetization:test    # resolver/config/ad-support policy tests
npm run monetization-ui:test # locked CTA, pricing and account SSR tests
npm run payments:test        # Razorpay cadence, recovery, HMAC/core, pricing and SDK-loader checks
npm run advertising:test     # policy/config/CSP/consent + SSR/provider-loader checks
npm run typecheck            # next typegen + strict tsc
npm run lint
npm run build

# Production-build HTTP smoke (no browser, no real credentials)
printf 'NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321\nNEXT_PUBLIC_SUPABASE_ANON_KEY=anon\nNEXT_PUBLIC_SITE_URL=http://127.0.0.1:3000\nAI_PROVIDER=mock\n' > .env.local
node supabase/tests/mock-supabase.mjs &      # mock GoTrue + PostgREST over the real migrations (stop it before `npm test` — the suites spawn their own on :54321)
npm run build && npx next start -p 3000 &
node scripts/qa-smoke.mjs                    # 165 checks; exit 1 on any failure
```

Phase 46 added one focused reliability suite, already included in `npm test`:

```bash
npm run storage:test         # R2 connection/request timeout bounds + Content-Disposition sanitisation
```

Reliability failure modes (provider timeout, oversized webhook body, route
failure and not-found boundaries) are covered by deterministic mocked tests in
`payments:test`, `storage:test` and `qa-ui:test`. They are not browser or real
provider validation.

`npm run staging:preflight` is not part of the local pass/fail gate in this
credential-less sandbox: it is expected to exit non-zero until secure staging
Vercel/Supabase/R2/Razorpay/AI variables are supplied. When it passes, it still
validates configuration shape only — not real connectivity or browser behavior.

## Matrix

| Area | Layer | Status | Evidence / notes |
|---|---|---|---|
| **Authentication** | smoke | PASS | 17 protected prefixes → 307 `/auth/login?next=`; garbage cookie = anonymous; logged-in user bounced from `/auth/login`; un-onboarded → `/onboarding`; bad password → 400 from GoTrue |
| Session expiration | unit/smoke | PASS (partial) | Proxy refreshes tokens via `getUser()`; expired/invalid cookie treated as anonymous. Real token expiry against Supabase not exercised (BLOCKED: no live project) |
| Open redirect (`?next=`) | unit+smoke | PASS | `safeRedirectPath` rejects absolute, `//`, backslash (**fixed in Phase 22**), CRLF, control chars, >2 KB |
| **Authorization / RLS** | DB (PGlite, real migrations) | VERIFIED (local) | **177** checks over the full 25-file migration set, including owner-safe views, entitlement boundaries, private billing tables/token, owner-only checkout RPCs, cross-user denial, idempotent events, fail-closed state transitions, paid-through scheduled cancellation, read-only admin diagnostics, PYQ/extraction hardening and Phase 42 regression coverage. Hosted Supabase staging RLS remains NOT TESTED. |
| Cross-user via server actions | integration | PASS | quiz/exam/answers/planner/assistant suites: bob never sees alice; forged ids → not_found |
| **Academic scope** | unit+integration+DB | PASS | Foreign semester/branch/scheme subject → rejected or dropped; cross-subject module → module dropped, subject kept; malformed/nonexistent UUID → null (never broadens). Resource requests record the submitting profile scope and reject foreign subject/module pairs. |
| **Navigation / canonical URLs** | unit+smoke | PASS | 8 context pages × 10 hostile query strings → 200, no error boundary, foreign module never in rendered links |
| **Dashboard** | UI+smoke | PASS | Renders; links built by Phase 17 builders; no other user's identity in HTML |
| **Student Corner** | integration+UI+smoke | PASS | Filters/URL state/highlight; storage keys never in HTML; unpublished hidden (RLS view); Phase 26 additionally denies Free users premium metadata and signed-key access in the database; pagination/server search = known backlog |
| **Important Questions** | integration+UI+smoke | PASS | Student view has no admin columns (asserted); official vs AI source distinguishable in admin only by design; local bookmarks unchanged |
| **Answers** | integration+smoke | PASS | All/Saved tabs, `/saved` → 308 with params, malformed id → 404, user isolation |
| **Quiz (practice)** | integration+UI | PASS | Configure→generate→submit→score→review; duplicate submit idempotent; cross-user blocked; unfinished-attempt refresh = known limitation |
| **Exam mode** | integration+UI | PASS | Server-side timer authoritative (late payload ignored, auto-submit on load); resume; duplicate submit returns same result; completed attempt immutable |
| **Quiz scoring** | unit | PASS | all/none/mixed/unanswered/zero-total/malformed/duplicate; shared scorer for both modes |
| **Study plan** | integration+UI | PASS | Priority order, Start Here, optimistic complete + revert, all-done, scoped/empty scope |
| **Progress** | integration+UI | PASS | recent/all ranges, history kinds, 100-item cap documented (pagination backlog) |
| **Performance** | unit+integration+UI | PASS | Weighted accuracy; zero/one/incomplete/multiple attempts; future/old timestamps |
| **Trends** | unit | PASS | 7/30/90 windows; exact-boundary (start exclusive, end inclusive); future & in-progress excluded; 90-day = 13 weekly buckets |
| **Readiness** | unit+integration+UI | PASS | All six states reachable and deterministic; decline/coverage/weak-module rules; truncated data → complete=false |
| **Exam Prep** | integration+UI+smoke | PASS | Module always belongs to selected subject (cross-subject module dropped) |
| **AI Assistant** | integration+UI | PASS | Intent gating loads only relevant context; server-built hrefs; injection in message/history stays in data sections; forged ids ignored |
| **AI output security** | UI (Phase 22) | PASS | `<script>`, `onerror`, `javascript:`/`data:` links, HTML, images, malformed Markdown → escaped/neutralised; unknown actions rejected by schema |
| **AI quota** | integration | PASS | Limit reached before provider call; failures never consume quota; global race = known backlog |
| **Profile** | integration | PASS | Name/academic validation, cross-user, password change order (re-auth → update), no secrets in results; session-revocation backlog preserved |
| **Admin** | integration+DB+smoke | PASS | Student `/admin` → redirect; upload validation, processing, IQ lifecycle, hard delete, restore; storage cleanup behaviour tested with in-memory storage. Phase 25 adds database-role-gated `/admin/support`, fixed status counts, internal-note isolation, and lifecycle update coverage. |
| Document security | integration | PASS | Invalid PDF/DOCX, DOC rejected, oversize, unpublished/deleted hidden, extraction admin-only |
| **Storage (R2)** | integration | PASS (mock) | Signed-URL contract tested with in-memory storage; **real R2 not verified** (BLOCKED) |
| **Monetization / entitlement authorization** | unit+DB/RLS+UI+smoke | PASS | Typed Free/Plus vocabulary and resolver remain provider-neutral; malformed/unknown/future/expired/paused/past-due/cancelled sources fail closed to Free; premium metadata/key access is DB-enforced; `UNLIMITED` is explicit. Razorpay Test Mode is isolated from authorization. |
| **Razorpay Test Mode billing** | adapter+core+webhook+DB/RLS+SSR | VERIFIED (automated) | Focused payment tests cover Test-only config, provider shape, Checkout/webhook HMAC, raw body handling, forged claims, duplicate checkout protection, retained-ID verification, cancellation ownership, safe pricing UI, **exact plan cadence**, owner-only pre-provider recovery, and transient Checkout-SDK load retry. DB coverage adds lifecycle/idempotency/RLS. **Dashboard/real Checkout/webhook/cancel/renewal: BLOCKED / NOT TESTED.** |
| **Advertising architecture** | policy+SSR+loader+mock integration | VERIFIED (automated/fixture) | **13** focused policy/SSR/loader checks cover Free vs Plus/expired/malformed eligibility, controlled/prohibited placement, test/AdSense config, non-personalized/consent gating, no sensitive decision data, narrow CSP, labelled SSR slot, lazy behavior and failure containment. A Phase 31 development-only no-network probe with verified fixture/RPC/HTTP status showed Free Dashboard + Student Corner test slots, and no Quiz/current-Plus markup. **Real provider/CMP/browser/network/deployed behavior: BLOCKED.** |
| **Help & Support** | DB+service+UI+smoke | PASS | 5 support service tests + 4 static UI tests; the 99-case migration/RLS suite verifies anon/owner/cross-user/staff-field/admin-transition/pinned-context plus Phase 26 entitlement boundaries. Production smoke covers all support entry/list routes, owner detail denial, and admin queue/detail/internal-note visibility. Phase 26 preserves the existing Free behavior; priority eligibility has no SLA or queue behavior yet. |
| Support email/chat/attachments | product/manual | NOT IMPLEMENTED | Deliberately out of scope. Contact is in-app only; no support email delivery, support chat, reply thread, attachment, AI agent, or auto fulfillment exists. |
| **Server actions / CSRF** | smoke+framework | PASS | Next.js Server Actions enforce `Origin` == `Host` (verified: foreign-origin POST aborted). The Razorpay webhook route is the sole lifecycle Route Handler; it verifies raw HMAC and persistent idempotency before mutation and is not browser-authenticated. |
| **XSS** | UI (Phase 25) | PASS | Markdown, assistant turns, resource card highlight (regex metachars), IQ text, and support title/description/response content are rendered as escaped text; no raw support HTML injection. |
| **Public SEO surface** | unit+smoke | PASS (automated) | 14 unit checks (allowlist/sitemap/robots/metadata safety/JSON-LD honesty/protected academic prefixes) + 13 landing checks + 4 smoke checks. Verified over HTTP locally: public pages `index, follow`; protected academic/app pages including `/dashboard`, `/my-semester`, `/search`, `/subjects/<id>`, `/student-corner`, `/pyqs`, `/answers`, `/results` and `/performance` are `noindex, nofollow`; canonical + OG/Twitter present on public pages; JSON-LD nonced; no `USN/SGPA/CGPA/marks/payment` in metadata; no fabricated rating/review/FAQ markup; Phase 29 ranking claims absent. **Real crawler/Search Console behaviour: NOT TESTED.** |
| **Landing page (Phase 2 cleanup)** | unit+smoke | PASS | Obsolete "Phase 2 complete — authentication ready" badge removed with its imports (not CSS-hidden); asserted absent in source and in served HTML. Server component, zero page-level client JS, no images. |
| **Security headers** | smoke | PASS | `X-Content-Type-Options`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, `X-DNS-Prefetch-Control`, no `X-Powered-By` (**added in Phase 22**). CSP deferred to Phase 23 |
| **Dependency audit** | `npm audit --audit-level=high` | PASS | Phase 42 initially found one transitive `brace-expansion` high-severity advisory; `npm audit fix` updated only lockfile transitive entries and the gate now reports 0 vulnerabilities. |
| **Secrets audit** | grep | PASS | No key/JWT/PEM patterns in tracked files; `.env.local` git-ignored; service-role client never imported by app code (test-enforced) |
| **Env exposure** | unit | PASS | Only `NEXT_PUBLIC_SUPABASE_URL/ANON_KEY` are public; test forbids `NEXT_PUBLIC_*SECRET/SERVICE/API_KEY*` |
| **Error states** | UI+smoke | PASS | Error boundaries render friendly cards; malformed ids → 404 not 500; provider failure → safe codes |
| **Loading states** | UI | PASS (SSR) | Skeletons/`loading.tsx` present; `aria-busy` on pending buttons; double-submit guarded by `inFlight` refs |
| **Empty states** | UI+smoke | PASS | New-student flow renders EmptyState with CTA on every page (smoke runs as a fresh student) |
| **Query counts** | observed | PASS | Mock request log per page: bounded, constant per render (no per-row queries). See HANDOFF §22 numbers |
| **Responsive** (320–1440) | browser | **BLOCKED** | No browser in sandbox. Manual checklist below |
| **Desktop / sidebar** | browser | **BLOCKED** | Collapse state, sticky header, wide displays |
| **Mobile nav = 6 tabs** | unit | PASS | `MOBILE_NAV_LINKS.length === 6` test-enforced; safe-area/overlap BLOCKED |
| **Accessibility (automated)** | SSR assertions | PASS (partial) | Landmarks, `<h1>`, labels, `aria-current/pressed/live`, progressbar attributes asserted in UI suites; no axe run (no browser) |
| **Keyboard** | browser | **BLOCKED** | |
| **Screen reader** | browser+AT | **BLOCKED** | Not performed |
| **Reduced motion** | source | PASS (static) | All motion utilities wrapped in `prefers-reduced-motion`; no functionality depends on animation. Visual check BLOCKED |
| **Dark mode / contrast** | browser | **BLOCKED** | Tokens defined; visual contrast not measured |
| **Concurrency** | integration | PASS (partial) | 5 parallel task completions → exactly 1 row; 4 parallel exam submissions → identical server score, one completed row (`study-progress.test.ts`); two-browser-tab UX BLOCKED; quota race = known backlog |
| **Server-action input contracts** | unit (Phase 22) | PASS | `schemas.test.ts`: 14 schemas × 12 junk values; forged/non-UUID ids; extra/injected fields (`role`, `userId`, `readiness`) stripped; bounds on arrays/history/passwords |
| **CSP / HSTS / health (Phase 23)** | smoke + unit | PASS (local automated) | Nonce'd CSP on every local production-build response incl. redirects; all `<script>` tags carry the request nonce; nonce unique per request; no `unsafe-inline/eval` in production `script-src`; HSTS 2 y; `/api/health` = `{ok:true}`, `no-store`, no env/deps. **Deployed browser console/CSP check was NOT TESTED in Phase 42.** |
| **Caching isolation** | unit + build | PASS | All routes `ƒ` dynamic; no `revalidate`/`unstable_cache`/`"use cache"` (test-enforced) |
| **Real deployment smoke / DNS / TLS / R2 / AI / email** | manual | BLOCKED / NOT TESTED | **Staging infrastructure could not be provisioned in this session.** No Phase 43 Vercel/Supabase/R2/Razorpay/AI/email/DNS/TLS/browser validation was performed. See `docs/DEPLOYMENT.md` §13, `docs/STAGING-VALIDATION.md`, and `docs/PRODUCTION-READINESS.md`. |
| **Flaky-test audit** | review | PASS | No `Math.random` in assertions (one used for unique fixture text); wall-clock reads are only "row completed now" fixtures; trend/date tests use a fixed UTC clock; the one real timing wait is the exam ≥2 s heuristic (`setTimeout(2100)`, deterministic, ×3 runs ≈ 6 s); suites are order-independent (each spawns its own mock DB) |

## Phase 33 PYQ QA addendum

| Area | Method | Status | Notes |
| --- | --- | --- | --- |
| PYQ database domain | `npm run db:test` | PASS | 29 PYQ-specific DB/RLS checks plus existence checks: admin create, non-admin denial, student denial, published/draft/archived visibility, all-branch browseability, branch FK, duplicate collection, unclassified file insert, optional classification, cross-branch rejection, duplicate checksum/name, storage-key privacy, resolver auth, draft/archived resolver denial, archive/restore/delete, and RLS enabled. |
| ZIP security | `npm run pyqs:test` | PASS | 14 import-security tests: valid ZIP, traversal, absolute path, Windows path, nesting depth, nested archives, duplicate names, huge file count, extracted-size/compression bomb, invalid ZIP, fake PDF/HTML/SVG, executable/script extension, multi-PDF duplicate names, and server-generated storage key shape. |
| Student `/pyqs` | typecheck/build/smoke/static review + `pyqs-ui:test` | PASS (automated) | Server-side filters and pagination implemented; signed URL action re-checks published view + resolver. `/pyqs` is protected by the proxy and appears in the production build. Component smoke test renders filters, cards, and Preview/Download actions. Browser preview/download flow still requires manual verification. |
| Admin `/admin/pyqs` | typecheck/build/static review + `pyqs-ui:test` | PASS (automated) | Create collection, ZIP/multi-PDF preview/import, optional classification, lifecycle, and dependency-aware delete actions implemented. `/admin/pyqs` appears in the production build. Component smoke test renders create/upload/classification controls. Browser upload UX still requires manual verification. |

## Manual QA checklist (pending — requires a browser)

Run once on a deployed/preview build in light **and** dark mode:

1. **Widths** 320 / 360 / 390 / 768 / 1024 / 1280 / 1440: dashboard, quiz (config + player + results), exam player, Student Corner, Performance, Study Plan, Readiness, Exam Prep, Progress, Assistant, Help & Support forms/list/detail, and admin support queue/detail. Look for horizontal scroll, clipped cards, chart overflow, textarea overflow, content hidden behind the bottom tab bar (safe-area).
2. **Sidebar**: collapse/expand persists across reload; active pill correct on nested routes; sticky header doesn't overlap content.
3. **Keyboard**: Tab/Shift+Tab through login → dashboard → quiz → Help & Support; Space/Enter select MCQ options and native support filters; Escape closes dialogs (delete, confirm, submit-exam); focus returns to the trigger; no trap in the assistant/support textareas.
4. **Screen reader** (VoiceOver/NVDA): page `<h1>` announced; quiz options as radios with state; results ring value; readiness status text (not colour only); planner "Mark done" announces the task; assistant reply announced via live region; support fields/errors, status badges, filter labels, and admin internal-note separation are clear.
5. **Reduced motion** (OS setting): no hover-lift/press/fade; progress still updates.
6. **Contrast**: muted text, badges, focus rings, chart strokes in both themes (target WCAG AA).
7. **Concurrency**: open the same exam in two tabs; submit in one; the other must show the completed result, not resubmit.
8. **Real infra**: R2 signed URL open/download; expired URL denied; Supabase token refresh after expiry; email confirmation flow; apply the support/entitlement/billing migrations to live Supabase and test student creation, cross-user denial, admin response/status lifecycle, Core vs Premium document access, current/expired/paused/past-due/cancelled subscription outcomes, and a separately fulfilled Student Corner resource.
9. **Razorpay Test Mode, not Live Mode**: follow `docs/PAYMENTS.md` to create three Test Plans, provision Test values/private writer capability, add the public HTTPS webhook endpoint, then test authentication/activation, forged callback rejection, duplicate webhook delivery, pending/halted/recovery, end-of-cycle cancellation, renewal, and diagnostic visibility. Confirm checkout success alone does not grant Plus and Test Mode payments only. This is **NOT TESTED** here.
10. **Monetization surfaces**: visit `/plans` and Profile while billing setup is absent, while Free, while checkout is pending, and while verified Plus is active/scheduled to end. Verify wording is truthful, Test key/provider IDs/secrets never render, Free cannot list/mint Premium URLs, and `/admin/billing` offers no override. Verify the Core/Premium upload selection at mobile and desktop widths.
11. **Advertising (only after approved provider/CMP setup)**: with configuration absent, Free and Plus accounts see no slot/script/space. With a consented Free account and only a selected approved placement configured, verify one visually secondary, labelled responsive slot; a current Plus account produces no slot, script or network request. Exercise unknown/denied consent, ad blocker/no-fill/script failure, 320/360/390/768/1024+ widths, light/dark, zoom, keyboard focus, screen reader, mobile navigation/sticky-header clearance, and deployed CSP console/network. Confirm no academic/user/payment/custom-targeting data is in provider requests.
