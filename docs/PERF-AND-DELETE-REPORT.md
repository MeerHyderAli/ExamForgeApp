# Performance investigation + Safe academic catalog DELETE — Final report

Branch `arena/01a0b34a-examforgeapp`. Commits: `681945d` (Part A perf),
`4e06907` (Part B delete). Based on Phase 32 (`e23d2f4`).

Status legend: **VERIFIED** (measured/tested here), **BLOCKED** (correctly
prevented by design), **NOT TESTED** (needs a real environment we don't have),
**NOT APPLICABLE**.

All timings are production mode (`next start`) against the offline mock Supabase
(`supabase/tests/mock-supabase.mjs`), never dev-mode. Round-trip counts come
from the mock's per-request log for a single isolated render.

---

## 1. Scope & method
- **Part A** — investigate lag in sign-in, post-login redirect, protected page
  load, and navigation across Dashboard / Student Corner / Exam Prep / Results /
  Performance / Readiness / Study Plan. Establish a BEFORE baseline, fix only
  evidence-backed duplication with request-level memoization, re-measure.
- **Part B** — add a dependency-aware DELETE for the academic catalog
  (scheme/branch/semester/subject/module) with archive remaining primary.
- Method: production build; mock GoTrue+PostgREST for RLS-faithful behaviour;
  timings are TTFB+full-body medians over 8 warm samples; round-trips counted
  from the request log.

## 2. Environment separation (Part A7)
- App-level latency was measured in isolation (localhost → `next start` →
  in-process mock DB). This removes real network/DNS/TLS and hosted-Postgres
  RTT from the numbers.
- **Domain / Vercel / real-network latency: NOT TESTED.** We have no production
  domain or hosted Supabase in this sandbox. We did NOT assume the missing
  custom domain causes latency; the app-level findings stand on their own.
- Because the mock DB answers in ~0ms, wall-clock deltas here understate the
  real-world benefit of removing a round-trip; the durable, environment-
  independent metric is the **round-trip count**, reported below.

## 3. Root causes found (evidence-backed)
Per authenticated app-page render (BEFORE), the mock request log showed:
1. **Two `GET /rest/v1/profiles`** — the app-layout onboarding guard's plain
   `select *` plus a second joined `select *,scheme,branch,semester` in the
   page (`getProfileWithAcademics`). The existing `cache()` on
   `getProfileWithAcademics(db, userId)` never deduplicated because each caller
   passed a fresh `db` object, so the memo key never matched.
2. **Two `POST /rpc/get_my_entitlement_state`** on pages with ads — one for the
   dashboard monetization section and one inside each self-fetching `<AdSlot>`
   (the resolver took `db` and was not memoised).
3. Two `GET /auth/v1/user` per render — the proxy/middleware refresh plus
   `requireUser()`. This is the intended `@supabase/ssr` pattern and was **left
   unchanged** (not a bug).

## 4. Changes made (Part A2/A3/A4) — request-level memoization only
- `src/features/profile/guards.ts`: new `loadProfileWithAcademics(userId)` — the
  single React-`cache`d joined profile read, keyed ONLY by `userId` (it creates
  its own RLS-scoped client internally). `loadProfile(userId)` derives from it
  with no extra query. `requireOnboardedUser()` now returns
  `ProfileWithAcademics` (a strict superset of `Profile`).
- Pages read `profile.academic` directly instead of a second fetch: dashboard,
  profile, student-corner, exam-prep, performance, readiness, study-plan, ask,
  assistant, important-questions, quiz.
- `src/lib/entitlements/request.ts`: `resolveMyEntitlementsForRequest()` — a
  React-`cache`d, self-clienting wrapper so the dashboard section and every
  `<AdSlot>` share one entitlement RPC per request. Wired into `ad-slot.tsx`
  and the dashboard.
- **Not done (by rule):** no auth weakening, no client-trusted authz, no
  long-lived caching of user-specific authorization (React `cache` is
  per-request only), no RLS bypass, no server→client conversion, no speculative
  indexes, no speculative optimization.

## 5. Round-trip results (Part A8) — VERIFIED
Isolated single render, mock request log:

| Route | `profiles` reads BEFORE → AFTER | entitlement RPC BEFORE → AFTER |
|---|---|---|
| /dashboard | 2 → **1** | 2 → **1** |
| /student-corner | 2 → **1** | 2 → **1** |
| /exam-prep | 2 → **1** | n/a |
| /performance | 2 → **1** | 1 → 1 |
| /readiness | 2 → **1** | n/a |
| /study-plan | 2 → **1** | 1 → 1 |
| /profile | 2 → **1** | 1 → 1 |

`auth/v1/user` remains 2 per render on every page (intentional, unchanged).

`/student-corner` previously issued its own page-level `getMyEntitlements(db)`
(content gating) AND an `<AdSlot>` entitlement resolve. It now resolves
entitlements ONCE via `resolveMyEntitlementsForRequest()` and derives both the
gating snapshot and the ad eligibility from that single resolution → **1** RPC
(VERIFIED in the request log).

## 6. Wall-clock timings (context only — see §2)
Production, median ms, 8 warm samples (localhost + in-process mock DB):

| Route | BEFORE | AFTER |
|---|---|---|
| /dashboard | 102 | 99 |
| /student-corner | 47 | 45 |
| /exam-prep | 57 | 44 |
| /results | 26 | 28 |
| /performance | 47 | 41 |
| /readiness | 36 | 36 |
| /study-plan | 59 | 51 |
| /profile | 35 | 27 |
| /auth/login (anon) | 9.7 | 7.9 |
| / (landing) | 10.5 | 8.5 |

These deltas are within run-to-run noise on a ~0ms-RTT DB and are NOT claimed as
the improvement. On hosted Supabase each removed round-trip is a real
per-request RTT saved; that magnitude is **NOT TESTED** here.

## 7. Client bundle (A5), loading UX (A6), navigation (A3)
- **A5:** No unnecessary `"use client"` found on the audited pages; the heavy
  client components are genuinely interactive (academics manager, onboarding
  wizard, ask form). No large-library swaps were warranted → **no change**
  (avoiding speculative churn).
- **A6:** Every app route already has a `loading.tsx`; the dashboard already
  streams per-widget with `Suspense` + `Promise.all`. **No change needed.**
- **A3:** The app layout now performs a single cached profile await (no
  waterfall); `revalidatePath` calls are all post-mutation and correctly scoped.
  **No unnecessary refreshes found.**

## 8. Part B — dependency inventory (from migrations)
Full table in `docs/ACADEMIC-CATALOG-DELETE.md`. Every catalog FK is
`ON DELETE RESTRICT` (Postgres blocks deletes while dependents exist) except the
structural `modules.subject_id`. Protected dependents include profiles,
document_sources, important_questions(+generations), academic_results,
support_requests, generated_answers, quizzes, study_progress. `quiz_attempts`,
`saved_answers`, `academic_result_subjects` have no catalog FK (they cascade
from their own parents). `academic_results.semester_number` stays an integer
(never converted to an FK), so semester deletes never touch it.

## 9. Part B — implementation
- Migration `20260918000003_academic_catalog_delete.sql` (additive):
  admin-only DELETE RLS + grant on all five tables (students: none);
  `academic_entity_dependents(kind,id)` (real counts, admin-only, counts-only,
  SECURITY DEFINER `search_path=''`); `delete_academic_entity(kind,id)`
  (transactional re-check, raises if any dependent, SECURITY INVOKER
  `search_path=''`). No `ON DELETE CASCADE` added.
- App: typed RPC wrappers (data), `getEntityDependentsForAdmin` +
  `deleteEntityForAdmin` (core, error-code mapping), `academicEntitySchema` +
  client-safe `DEPENDENT_LABELS` (schemas), admin-gated `fetch/deleteEntityAction`.
- UI: secondary, de-emphasised `DeleteEntityButton` on every row (Archive stays
  primary) that fetches live counts and blocks with "archive instead" when
  dependents exist; `ConfirmDialog` gained `confirmDisabled`.

## 10. Part B — authorization (two layers + fail-safe)
- App: every action proves `requireAdminActor()` first and validates
  `kind` ∈ 5 known values + UUID id before anything runs.
- DB: admin-only DELETE RLS policy per table + both functions refuse non-admins
  (`is_admin()`), plus FK RESTRICT backstop. Students can delete nothing;
  malformed ids and unknown kinds fail safe; no arbitrary-table delete.

## 11. Part B — end-to-end QA (Part D) — VERIFIED
Direct HTTP against the running app + mock (real RLS):

| Scenario | Result |
|---|---|
| Admin dependency counts for in-use subject | `[{modules:5}]`, 200 — **VERIFIED** |
| Admin delete of subject-with-modules | 400 / SQLSTATE 23503, subject survives — **BLOCKED** (correct) |
| Student reads dependency counts | 401 admin-required — **BLOCKED** (correct) |
| Student delete | 401 admin-required — **BLOCKED** (correct) |
| Admin delete of fresh dependency-free scheme | deps `[]`, delete 200, row gone — **VERIFIED** |
| Admin delete unknown kind (`teacher`) | 400 rejected — **VERIFIED** |
| Admin delete missing id | 400 rejected — **VERIFIED** |
| `/admin/academics` renders for admin with Delete controls | 200, controls present — **VERIFIED** |

## 12. Automated tests (Part B9 + Part C)
- `supabase/tests/run.mjs` (`db:test`): **124 / 0** — includes the rewritten
  non-admin write test (DELETE now granted-but-RLS-gated → 0 rows) and 5 new
  delete tests (counts, blocked subject, blocked module preserving a student
  answer, safe bottom-up hierarchy delete, unknown kind + missing id).
- `academics.test.ts` (`academics:test`): **11 / 0** — +4 delete tests
  (blocked-with-modules, safe delete, student cannot delete/read counts,
  malformed id + unknown kind), against real migrations + RLS.
- `admin:test`: 27 / 0.
- Mock fidelity fixes (set-returning RPCs return arrays; real SQLSTATE surfaced)
  verified against billing/monetization/results/quiz suites — no regression.

## 13. Full regression (Part C) — VERIFIED
- `npm test` (all 40 suites): **0 fail, 0 cancelled**.
- `npm run db:test`: 124/0 · `academics:test`: 11/0.
- `npm run typecheck`: clean · `npm run lint`: clean.
- `npm run build`: OK (client bundle has no server-only leak).
- `npm audit`: **0 vulnerabilities**.
- `scripts/qa-smoke.mjs` (155 checks): **155 / 0**.

## 14. Constraints honoured
No second academic hierarchy; no merged content tables; no `/study`; no route
renames; no dashboard redesign; Razorpay/advertising/auth/monetization/AI/
SGPA-CGPA/study-progress semantics untouched; migrations additive and data-
preserving; academic mutations admin-only at app AND DB layers; archive
preferred over deletion; no `ON DELETE CASCADE` added; no RLS/signed-URL
weakening; `academic_results.semester_number` still integer; Phase 17
`?subject=&module=` deep links preserved.

## 15. NOT TESTED / NOT APPLICABLE
- Real domain / Vercel / network latency — **NOT TESTED** (no prod environment).
- Real hosted-Supabase RTT benefit of the removed round-trips — **NOT TESTED**
  (magnitude is environment-dependent; direction is certain).
- Human browser click-through of the delete dialog — **NOT TESTED** as a manual
  human session; the server-action path is covered by automated integration
  tests and the page renders 200 with controls present.

## 16. Known residual / follow-up (non-blocking)
- None outstanding from this pass. (The earlier `/student-corner` double
  entitlement RPC was collapsed to one — see §5.)

## 17. Deliverables
- Code: commits `681945d`, `4e06907` on `arena/01a0b34a-examforgeapp` (pushed).
- Migration: `supabase/migrations/20260918000003_academic_catalog_delete.sql`.
- Docs: `docs/ACADEMIC-CATALOG-DELETE.md`, this report, `docs/HANDOFF.md` (Part A
  + Part B sections).
