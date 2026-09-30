# Staging Validation — Phase 43

> Date: 2026-09-30. Branch: `arena/01a0b34a-examforgeapp`.
>
> Phase 43 objective was to provision/validate isolated real staging across
> Vercel, hosted Supabase, R2, Razorpay Test Mode, real AI provider, browser E2E
> and observability. This document records what was actually possible in this
> session.

## 1. Outcome

**Staging infrastructure could not be provisioned in this session.**

No Vercel deployment, hosted Supabase project, R2 bucket, Razorpay Test Mode
lifecycle, real AI provider call, browser E2E, responsive-device, keyboard,
screen-reader or staging observability validation was performed.

The codebase baseline from Phase 42 remains intact and Phase 43 local gates still pass:

- Correct branch: `arena/01a0b34a-examforgeapp`.
- Phase 42 commit at session start: `929698c Phase 42 production readiness validation`.
- Workspace was clean before Phase 43 documentation edits.
- `/pyqs` and `/subjects` remain in `NON_INDEXABLE_PREFIXES`.
- SEO regression coverage for protected academic surfaces remains present.
- `brace-expansion` remains remediated to `1.1.21` and `5.0.12` in `package-lock.json`.
- Phase 43 final local gates passed: `npm ci`, focused `npm run seo:test`,
  `npm test`, `npm run typecheck`, `npm run lint`, `npm run build`,
  `npm audit --audit-level=high`, local production-build
  `node scripts/qa-smoke.mjs`, and `git diff --check`.
- Phase 43 exact counts: focused SEO **14/0**, `db:test` **177/0**, Node/UI
  suites **886/0**, total `npm test` assertions **1,063/0**, local
  production-build smoke **165/0**.

## 2. Environment inventory

No secret values were printed or documented. The table records presence/status
only.

| Area | Status | Evidence / notes |
| --- | --- | --- |
| Local env files | missing | Only `.env.example` is present. No `.env`, `.env.local`, staging env file or production env file exists in the workspace. |
| Vercel CLI | missing | `vercel` command unavailable. |
| Vercel project metadata | missing | No `.vercel` project metadata found. |
| Vercel token/project IDs | missing | `VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID` unset. |
| Supabase CLI | missing | `supabase` command unavailable. |
| Supabase staging credentials | missing | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_ACCESS_TOKEN`, `SUPABASE_PROJECT_REF` unset. |
| R2 staging credentials | missing | `R2_ACCOUNT_ID`, `R2_BUCKET_NAME`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` unset. |
| Razorpay Test Mode | missing | Test key/secret/webhook/plan IDs and billing mutation token unset. |
| Real AI provider | missing | `GEMINI_API_KEY`, `GROQ_API_KEY`, `OPENROUTER_API_KEY` unset; `AI_PROVIDER` unset. |
| Site URL | missing | `NEXT_PUBLIC_SITE_URL` unset in the shell; staging canonical URL cannot be configured. |
| GitHub environments | configured names only | GitHub API exposed environment names `Preview` and `Production`, but not usable secrets. |
| GitHub secrets | not validated | `gh secret list` returned HTTP 403, so secret names/values were not accessible. |
| Browser automation | not validated | No browser automation was configured/used. |

## 3. Infrastructure provisioning blockers

| Required Phase 43 capability | Blocking condition |
| --- | --- |
| Vercel staging deploy | No Vercel CLI, token or project metadata. |
| Hosted Supabase staging | No Supabase CLI, access token, project ref or staging public/service credentials. |
| Staging migrations | No hosted staging project connection. |
| Test accounts | No staging auth project to create Student A, Student B or Admin. |
| Staging data | No staging database/storage to seed. |
| R2 validation | No staging R2 credentials/bucket. |
| Razorpay Test Mode | No Test Mode credentials, webhook secret, plan IDs or public staging webhook URL. |
| Real AI validation | No provider key or configured staging runtime. |
| Browser E2E | No deployed staging URL and no real browser automation/manual browser session used. |
| Observability | No staging deployment/logging backend to inspect. |

## 4. Test accounts

No staging test accounts were created because no hosted staging Supabase project
was available.

Required accounts for the next successful run:

| Account | Required purpose | Created in Phase 43? |
| --- | --- | --- |
| Student A | Primary E2E and owner data checks | No |
| Student B | Cross-user/RLS/IDOR denial checks | No |
| Admin | Admin-only support/catalog/billing checks | No |
| Anonymous | Public/protected-route checks | Not applicable without staging |

Never document passwords, tokens or refresh/access cookies.

## 5. Test data strategy for the next staging run

No staging test data was created in this session. The minimal seed set for the
next staging validation should include:

- Academic catalog: at least one scheme, two branches where useful, two
  semesters, several subjects and modules.
- Student Corner: published CORE note, published PREMIUM note, unpublished note,
  archived note.
- PYQ: published collection, published PDF, unpublished/archived example, at
  least two year/session combinations where possible.
- Important Questions: one published and one unpublished question.
- Answers: one generated answer owned by Student A and one by Student B.
- Planner/progress: representative task/progress rows for Student A and Student B.
- Results: private result records for Student A and Student B.
- Support: separate Student A and Student B requests.
- Billing: staging/Test-only subscription records or provider lifecycle as needed.

Use only synthetic non-real-person data.

## 6. Validation matrix

| Domain | Real staging validation status | Reason |
| --- | --- | --- |
| Authentication | NOT TESTED | No hosted Supabase/staging deployment. |
| Onboarding / Academic Profile | NOT TESTED | No staging test accounts. |
| My Semester | NOT TESTED | No staging deployment/data. |
| Subject Hub | NOT TESTED | No staging deployment/data. |
| Search | NOT TESTED | No staging deployment/data/browser. |
| Student Corner | NOT TESTED | No staging R2/database/deployment. |
| PYQs | NOT TESTED | No staging R2/database/deployment. |
| Important Questions | NOT TESTED | No staging database/deployment. |
| Answers | NOT TESTED | No staging database/deployment. |
| Exam Prep | NOT TESTED | No staging deployment/browser. |
| Study Plan / Progress | NOT TESTED | No staging database/deployment/browser. |
| Performance / Readiness | NOT TESTED | No staging data/deployment/browser. |
| Results | NOT TESTED | No staging database/deployment/browser. |
| Support | NOT TESTED | No staging database/deployment/browser. |
| Billing / Plus | NOT TESTED | No Razorpay Test Mode/staging deployment. |
| R2 signed URLs | NOT TESTED | No staging R2 credentials/bucket. |
| Real AI provider | NOT TESTED | No provider credentials/runtime. |
| CSP/security headers on staging | NOT TESTED | No staging URL/browser. |
| SEO/robots on staging | NOT TESTED | No staging URL/site origin. |
| Responsive UX | NOT TESTED | No browser/device validation. |
| Keyboard accessibility | NOT TESTED | No browser validation. |
| Screen reader | NOT TESTED | Screen-reader validation not performed. |
| Observability/logs | NOT TESTED | No staging deployment/log backend. |

## 7. Security test matrix

The following matrix records the required staging checks and the Phase 43 actual
result. Local automated coverage remains covered by Phase 42/43 regression gates,
but local mocks are not real staging validation.

| Attack/Case | Student | Admin | Expected | Phase 43 actual |
| --- | --- | --- | --- | --- |
| Student B data | deny | admin only where semantics permit | isolated | NOT TESTED in staging |
| Other semester | deny | scoped admin | isolated | NOT TESTED in staging |
| Other branch | deny | scoped admin | isolated | NOT TESTED in staging |
| Other subject | deny/drop safely | admin | isolated | NOT TESTED in staging |
| Other module | deny/drop safely | admin | isolated | NOT TESTED in staging |
| Other answer | deny/not found | no access unless existing admin semantics | isolated | NOT TESTED in staging |
| Admin route | deny | allow | protected | NOT TESTED in staging |
| Private R2 object | deny direct public access | authorized only | private | NOT TESTED in staging |
| Raw storage key | never exposed | never exposed | safe | NOT TESTED in staging |
| Service role | never exposed | never exposed | safe | NOT TESTED in staging |
| Open redirect | deny | deny | safe | NOT TESTED in staging |
| Protected SEO route | noindex/disallow | noindex/disallow | private | Locally regression-tested; staging NOT TESTED |

## 8. Browser, responsive and accessibility findings

No browser, responsive-device, keyboard, screen-reader, axe, Lighthouse or manual
browser validation was performed in Phase 43.

Required next-run browser flow:

1. Open staging.
2. Login as Student A.
3. Verify/complete onboarding.
4. Navigate through My Semester → Subject Hub → Search → result → resource → PYQ
   → Important Question → Answer → Exam Prep → Study Plan → Progress →
   Performance → Readiness → Results → Support → Profile → Logout.
5. Exercise refresh/back/forward where practical.
6. Repeat selected checks at 320/360/390/414/768/1024/1280/1440 px.
7. Perform real keyboard and screen-reader checks.

## 9. Performance and observability

No real staging measurements were captured. Do not use local mock timings as
staging performance evidence.

Required next-run measurements:

- Staging response timing for `/dashboard`, `/my-semester`, `/search`,
  `/subjects/[subjectId]`, `/student-corner`, `/pyqs`, `/exam-prep`.
- Browser console errors.
- Request counts where tooling allows.
- Vercel/runtime logs.
- Supabase errors/RLS denials.
- R2/Razorpay/AI errors.
- CSP violations.

## 10. Production readiness gate after Phase 43 provisioning attempt

Definitions:

- GREEN = actually validated sufficiently in real staging/real environment.
- YELLOW = implemented/local validated, but real external/staging validation is
  incomplete or unavailable.
- RED = known critical security/data-loss/payment/deployment/core-workflow failure.

| Area | Gate | Evidence | Remaining action |
| --- | --- | --- | --- |
| Build | YELLOW | Local build gates pass, but no hosted Vercel staging build/deploy occurred. | Re-run in Vercel staging. |
| Automated tests | GREEN | Local automated suites remain the validation source. | Re-run after any staging fix. |
| Authentication | YELLOW | Local coverage only. | Validate hosted Supabase auth/session/email. |
| Authorization/RLS | YELLOW | Local DB/RLS only. | Validate hosted Supabase policies/grants/RPCs. |
| Academic scoping | YELLOW | Local tests/smoke only. | Validate Student A/B/Admin on staging. |
| Search | YELLOW | Local tests only. | Validate realistic staging search data/browser flow. |
| Student Corner | YELLOW | Local/mock only. | Validate real R2/database/browser. |
| PYQs | YELLOW | Local/mock only. | Validate real PDFs/R2/PYQ scope. |
| Important Questions | YELLOW | Local/mock only. | Validate published/unpublished scope on staging. |
| Answers | YELLOW | Local/mock only. | Validate cross-user answer denial on staging. |
| Exam Prep | YELLOW | Local/mock only. | Validate browser flow on staging. |
| Study Plan | YELLOW | Local/mock only. | Validate task/progress persistence on staging. |
| Progress | YELLOW | Local/mock only. | Validate Student A/B isolation on staging. |
| Performance | YELLOW | Local/mock only. | Validate real staging attempts/history. |
| Readiness | YELLOW | Local/mock only. | Validate real staging readiness states. |
| Results | YELLOW | Local/mock only. | Validate result ownership/version/edit/delete on staging. |
| Support | YELLOW | Local/mock only. | Validate owner/admin boundary on staging. |
| Monetization | YELLOW | Local automated only. | Validate staging subscription states. |
| Razorpay | YELLOW | Local Test Mode adapter/core only. | Validate real Razorpay Test Checkout/webhook/cancel/renewal. |
| R2 | YELLOW | Local mock only. | Validate private bucket and signed URL lifecycle. |
| AI | YELLOW | Local mock/offline only. | Validate real provider request/quota/timeout/failure. |
| Security headers/CSP | YELLOW | Local production-build smoke only. | Validate deployed HTTP responses and browser console. |
| SEO | YELLOW | Local regression only. | Validate staging `NEXT_PUBLIC_SITE_URL`, robots, sitemap, noindex. |
| Responsive UX | YELLOW | No real browser validation. | Test viewport matrix. |
| Accessibility | YELLOW | No real keyboard/screen-reader validation. | Perform keyboard/screen-reader/contrast checks. |
| Deployment | YELLOW | No Vercel staging deployment. | Provision and deploy staging. |
| Observability | YELLOW | No staging logs/monitoring. | Configure/review logs, uptime and alerts. |

No RED issue was discovered because real staging validation could not be executed.
This does not mean production is ready; it means the critical external evidence is
still missing.

## 11. Staging success criteria status

| Criterion | Status |
| --- | --- |
| Isolated staging environment exists | NOT MET |
| Staging Supabase connected | NOT MET |
| All migrations applied to staging | NOT MET |
| RLS verified with real accounts | NOT MET |
| Student A exists | NOT MET |
| Student B exists | NOT MET |
| Admin exists | NOT MET |
| Real academic catalog exists in staging | NOT MET |
| Realistic resources exist in staging | NOT MET |
| Staging R2 connected if configured | NOT MET |
| Vercel staging deployed | NOT MET |
| `NEXT_PUBLIC_SITE_URL` correct | NOT MET |
| Authentication works in staging | NOT TESTED |
| Academic scoping works in staging | NOT TESTED |
| Search works in staging | NOT TESTED |
| Student Corner works in staging | NOT TESTED |
| PYQs work in staging | NOT TESTED |
| Important Questions work in staging | NOT TESTED |
| Answers work in staging | NOT TESTED |
| Exam Prep works in staging | NOT TESTED |
| Study Plan works in staging | NOT TESTED |
| Performance works in staging | NOT TESTED |
| Readiness works in staging | NOT TESTED |
| Results works in staging | NOT TESTED |
| Support works in staging | NOT TESTED |
| Razorpay Test Mode validated if configured | NOT TESTED |
| AI provider validated if configured | NOT TESTED |
| CSP checked in browser | NOT TESTED |
| Security headers checked on staging | NOT TESTED |
| SEO/private noindex checked on staging | NOT TESTED |
| Responsive validation performed | NOT TESTED |
| Keyboard validation performed | NOT TESTED |
| Screen-reader validation performed | NOT TESTED |
| Logs reviewed | NOT TESTED |
| No production data modified | MET |
| Local regression suite still passes | MET after final Phase 43 gates |
| Production readiness gate updated | MET in documentation |

## 12. Required provisioning inputs for a future Phase 43 rerun

Provide these through the secure Arena/environment mechanism, never in chat:

- Vercel staging project linkage or token/project/org IDs with deploy access.
- Hosted Supabase staging project URL, anon key, service role key and migration
  access token/project ref.
- Cloudflare R2 staging account/bucket/access keys.
- Razorpay Test Mode public key, secret, webhook secret, Test plan IDs and
  billing mutation token.
- AI provider staging key(s) and selected `AI_PROVIDER`.
- Staging `NEXT_PUBLIC_SITE_URL`.
- Any observability/log access needed to inspect staging errors.

