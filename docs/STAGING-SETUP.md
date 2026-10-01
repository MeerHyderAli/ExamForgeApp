# Staging Setup Runbook — Phase 44

> Goal: make a future real staging run repeatable and safe.
>
> This runbook does not contain secrets and does not claim staging is already
> provisioned. It separates agent-executable commands from dashboard/manual work.

## 0. Ground rules

- Use synthetic users and data only.
- Never use production Supabase, production R2, Razorpay Live Mode, production AI
  keys or real student data in staging.
- Never commit `.env.local`, downloaded credentials, access tokens, webhook
  secrets, service-role keys or provider keys.
- Run `npm run staging:preflight` before deployment once staging variables are
  securely supplied.
- Treat a passing preflight as configuration-shape validation only; it is not a
  substitute for real browser/provider/RLS validation.

## 1. Prerequisites

| Item | Who/where | Status in Phase 44 |
| --- | --- | --- |
| Node 22 / npm | Agent/local | Available (`.nvmrc=22`) |
| Git branch `arena/01a0b34a-examforgeapp` | Agent/local | Available |
| Vercel project/token or dashboard access | Manual/secure env | NOT AVAILABLE in Phase 44 |
| Supabase staging project access | Manual/secure env | NOT AVAILABLE in Phase 44 |
| Cloudflare R2 staging bucket access | Manual/secure env | NOT AVAILABLE in Phase 44 |
| Razorpay Test Mode dashboard/API access | Manual/secure env | NOT AVAILABLE in Phase 44 |
| AI provider staging key | Manual/secure env | NOT AVAILABLE in Phase 44 |
| Browser automation/manual browser | Agent/manual | Not executed in Phase 44 |

Agent-executable baseline:

```bash
git status --short
npm ci
npm test
npm run typecheck
npm run lint
npm run build
npm audit --audit-level=high
```

## 2. Create isolated Supabase staging project

Manual/dashboard:

1. Create a new Supabase project dedicated to staging.
2. Choose a region near the staging hosting region.
3. Record variable names only in run notes; store values in secure environment:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY`
4. Configure Auth URL settings after a staging domain/preview URL exists:
   - Site URL: staging origin.
   - Redirect URLs: staging origin and any preview URL pattern needed.
5. Do not import production data.

Agent-executable once CLI/token/project ref are securely available:

```bash
supabase link --project-ref <staging-project-ref>
supabase db push
```

If the Supabase CLI is unavailable, use the dashboard SQL/migration workflow only
if it preserves the exact ordered migration history. Do not manually recreate
schema objects when migrations already define them.

## 3. Configure database and apply migrations

Use repository migrations only:

```bash
find supabase/migrations -maxdepth 1 -type f -name '*.sql' | sort
# Expect 25 migration files through 20260923000001_pyq_extraction_hardening.sql
supabase db push
```

Post-apply verification SQL examples (agent can run if SQL access is available):

```sql
-- Migration history/order: inspect Supabase migration table in dashboard/CLI.
-- RLS enabled on public tables.
select schemaname, tablename, rowsecurity
from pg_tables
where schemaname = 'public'
order by tablename;

-- Policies exist.
select schemaname, tablename, policyname, cmd
from pg_policies
where schemaname = 'public'
order by tablename, policyname;

-- Functions/RPCs exist and are not unexpectedly public writable.
select n.nspname as schema, p.proname as function_name, p.prosecdef as security_definer
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
order by p.proname;

-- SECURITY DEFINER functions should use controlled search_path where required.
select n.nspname as schema, p.proname, p.proconfig
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.prosecdef
order by p.proname;
```

Verification checklist:

- all migrations applied without error;
- no duplicate/manual schema objects;
- RLS enabled on every public table that stores app data;
- anonymous has no write grants;
- students cannot write catalog/admin/payment tables;
- functions/RPCs and grants match migration intent;
- academic catalog seed exists and is internally consistent;
- support, payment, PYQ and extraction tables/functions exist;
- no production data copied.

## 4. Verify RLS with test identities

Create synthetic users only:

- Student A: onboarded in one scheme/branch/semester.
- Student B: separate identity; preferably different branch/semester if catalog permits.
- Admin: role set to `admin` in staging only.
- Anonymous: no session.

Test both through app routes and direct Supabase/API-level access where safe:

| Check | Expected |
| --- | --- |
| Anonymous protected app route | Redirect to `/auth/login?next=...` |
| Anonymous public route | 200, no private data |
| Student A reads own profile/data | Allowed |
| Student A reads Student B private rows | Denied/hidden |
| Student A reads admin support/catalog private data | Denied |
| Student A writes catalog/payment state | Denied |
| Student B reads Student A answer/support/progress/result | Denied/hidden |
| Admin accesses admin support/catalog surfaces | Allowed according to existing semantics |
| Archived/unpublished resources | Hidden from students |
| Cross-subject/module query params | Dropped or denied safely; never broaden scope |

## 5. Configure staging storage/R2

Preferred: **separate staging bucket**.

Manual/dashboard:

1. Create a private R2 bucket for staging, e.g. `examforge-staging`.
2. Create an API token scoped to that bucket with Object Read & Write only.
3. Store these values securely:
   - `R2_ACCOUNT_ID`
   - `R2_ACCESS_KEY_ID`
   - `R2_SECRET_ACCESS_KEY`
   - `R2_BUCKET_NAME`
   - optional `R2_URL_TTL_SECONDS`
4. Do not enable a public bucket URL or wildcard CORS.

Agent-executable checks after deploy:

- admin upload small synthetic PDF/DOCX;
- publish as CORE/PREMIUM as needed;
- student in scope can request signed URL;
- signed URL opens/downloads;
- signed URL expires after TTL;
- out-of-scope student cannot mint signed URL;
- archived/unpublished resource is hidden;
- direct unauthenticated object URL fails;
- deletion behavior is documented; known orphan reconciliation remains backlog.

## 6. Configure Vercel staging/preview

Manual/dashboard or agent if Vercel CLI/token/project metadata are available:

1. Link the GitHub repo to a Vercel project.
2. Use Node 22 (`.nvmrc`).
3. Build command: `npm run build`.
4. Install command: `npm ci`.
5. Configure Preview/Staging environment variables from
   `docs/ENVIRONMENT-MATRIX.md`.
6. Set `NEXT_PUBLIC_SITE_URL` to the actual staging/preview URL before validating
   SEO/canonical behavior.
7. Never attach production Supabase/R2/AI/payment secrets to Preview.

Agent-executable once configured:

```bash
npm run staging:preflight
vercel deploy --target=preview
```

If using Vercel GitHub previews instead of CLI, record the preview URL and run
preflight in the environment before relying on the deploy.

## 7. Configure environment variables

Use `docs/ENVIRONMENT-MATRIX.md` as source of truth.

Minimum for full staging validation:

- Public/site: `NEXT_PUBLIC_SITE_URL`
- Supabase: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`,
  `SUPABASE_SERVICE_ROLE_KEY`
- R2: `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`,
  `R2_BUCKET_NAME`
- AI: `AI_PROVIDER` set to a real provider and the selected provider key
- Razorpay Test Mode: `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`,
  `RAZORPAY_WEBHOOK_SECRET`, `EXAMFORGE_BILLING_MUTATION_TOKEN`, the three
  `RAZORPAY_PLUS_*_PLAN_ID` values
- Build/runtime limits as needed: `DOCUMENT_MAX_UPLOAD_MB`, AI quotas/timeouts

Run:

```bash
npm run staging:preflight
```

Expected: all required staging categories `[OK]`, optional categories `[SKIP]`,
no secret values printed.

## 8. Configure Razorpay Test Mode

Manual/dashboard:

1. Use Razorpay **Test Mode** only.
2. Create three Test Plans matching app offers:
   - Monthly: amount must match `EXAMFORGE_PLUS_MONTHLY_PRICE_INR`.
   - Semester: amount/cadence must match semester offer.
   - Annual: amount/cadence must match annual offer.
3. Store Test IDs securely:
   - `RAZORPAY_KEY_ID` must be `rzp_test_...`.
   - `RAZORPAY_KEY_SECRET`.
   - `RAZORPAY_PLUS_MONTHLY_PLAN_ID`.
   - `RAZORPAY_PLUS_SEMESTER_PLAN_ID`.
   - `RAZORPAY_PLUS_ANNUAL_PLAN_ID`.
4. Generate `RAZORPAY_WEBHOOK_SECRET` and `EXAMFORGE_BILLING_MUTATION_TOKEN`.
5. Configure webhook endpoint:
   - `https://<staging-origin>/api/webhooks/razorpay`
6. Subscribe to subscription/payment lifecycle events documented in
   `docs/PAYMENTS.md`.

Staging payment validation later:

- plans page renders truthful setup state;
- checkout preparation succeeds;
- Test Checkout succeeds;
- checkout signature is verified;
- webhook signature is verified;
- duplicate webhook is idempotent;
- subscription state maps to entitlement;
- cancellation-at-cycle-end preserves paid-through access while active;
- failed/past-due/cancelled states fail closed;
- provider IDs never become an authorization source.

Do not weaken HMAC checks or Test Mode key validation to make sandbox behavior pass.

## 9. Configure AI providers

Do not add AI capabilities. Configure existing provider abstraction only.

Manual/dashboard:

1. Choose staging provider: `gemini`, `groq`, or `openrouter`.
2. Set only needed staging key(s): `GEMINI_API_KEY`, `GROQ_API_KEY`,
   `OPENROUTER_API_KEY`.
3. Use conservative staging quotas:
   - `AI_MAX_ANSWERS_PER_DAY`
   - `AI_MAX_QUIZZES_PER_DAY`
4. Keep `OPENROUTER_FREE_ONLY=true` unless paid endpoint use is explicitly
   approved.
5. Configure provider-console spend caps where supported.

Staging validation later:

- AI answer generation;
- quiz generation;
- assistant response;
- timeout/failure behavior;
- fallback only where configured;
- `ai_usage` increments correctly;
- provider keys absent from browser/source maps/logs.

## 10. Create synthetic test users

Use Supabase Auth dashboard or app signup flow with synthetic emails. Do not use
real students.

Suggested identities are documented in `docs/STAGING-TEST-DATA.md`.

After signup, use the app onboarding flow or controlled SQL update to assign:

- Student A profile/scheme/branch/semester.
- Student B profile/scheme/branch/semester.
- Admin `profiles.role = 'admin'`.

Never document passwords. Store test credentials in a secure password manager or
secure test vault.

## 11. Seed minimal academic/test data

Use existing migrations/seed catalog first. Only add staging-specific rows that
are necessary for E2E validation.

Follow `docs/STAGING-TEST-DATA.md` for:

- resources;
- PYQs;
- important questions;
- generated answers;
- progress/planner;
- results;
- support requests;
- billing states.

Prefer manual/dashboard/admin UI creation unless a safe seed script is added in a
future phase. Phase 44 does not add seed code.

## 12. Deploy

Agent-executable once environment is configured:

```bash
npm ci
npm run staging:preflight
npm run typecheck
npm run lint
npm test
npm run build
vercel deploy --target=preview
```

Record:

- commit hash;
- staging URL;
- build result;
- environment scope used;
- migration status;
- preflight result;
- smoke/browser result.

## 13. Run automated QA

Against the local mock stack:

```bash
npm test
npm run typecheck
npm run lint
npm run build
npm audit --audit-level=high
```

Against staging, use real browser/API checks. Do not call local mock smoke “real
staging QA”.

Optional local production smoke before deploy:

```bash
node supabase/tests/mock-supabase.mjs
NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321 \
NEXT_PUBLIC_SUPABASE_ANON_KEY=x \
NEXT_PUBLIC_SITE_URL=http://127.0.0.1:3000 \
AI_PROVIDER=mock npm start -- -H 0.0.0.0 -p 3000
APP=http://127.0.0.1:3000 SB=http://127.0.0.1:54321 node scripts/qa-smoke.mjs
```

## 14. Run browser QA

Use Student A:

1. Open staging.
2. Login.
3. Verify/complete onboarding.
4. My Semester → Subject Hub → Search → result → resource.
5. PYQ → Important Question → Answer.
6. Exam Prep → Study Plan → Progress.
7. Performance → Readiness → Results.
8. Support → Profile → Logout.
9. Exercise refresh/back/forward where practical.

Do not claim this pass unless a real browser was used.

## 15. Run security/IDOR tests

Use `docs/STAGING-SECURITY-CHECKLIST.md`.

Minimum:

- Student A cannot read Student B answer/support/progress/result.
- Student A cannot access admin routes.
- Student cannot write catalog/payment state.
- Unpublished/archived resources are hidden.
- Raw storage keys never render.
- Service role key never reaches browser/logs.
- Cross-subject/module params do not broaden scope.
- Foreign-origin Server Action POST is rejected.

## 16. Run payment tests

Only after Razorpay Test Mode is configured:

1. Plans page.
2. Checkout preparation.
3. Test Checkout success.
4. Signature verification.
5. Webhook signature verification.
6. Duplicate webhook.
7. Entitlement projection.
8. Cancellation-at-cycle-end.
9. Paid-through semantics.
10. Past-due/cancelled fail-closed behavior.

Do not use Live Mode.

## 17. Run resource/R2 tests

- Admin upload note.
- Publish CORE and PREMIUM examples.
- Student in scope can view allowed resource.
- Free user cannot access PREMIUM storage key/URL.
- Signed URL expires.
- Direct object access is denied.
- Archived/unpublished rows are hidden.
- PYQ PDF signed URL behaves the same way.

## 18. Capture logs

Review:

- Vercel/runtime logs;
- Supabase logs/RLS errors;
- browser console;
- CSP violations;
- R2 errors;
- Razorpay webhook logs;
- AI provider errors/timeouts;
- 5xx responses;
- unhandled exceptions.

Classify findings:

- P0: security/data loss/payment corruption.
- P1: core workflow broken.
- P2: important UX/functionality.
- P3: minor issue.

Fix P0/P1. Fix P2 only when clearly scoped. Do not spend staging setup on P3.

## 19. Production-readiness gate

Update `docs/PRODUCTION-READINESS.md` only with results actually observed.

GREEN requires real staging validation for external areas. Local automated tests
alone are not enough to mark deployment, R2, Razorpay, AI, browser, responsive,
accessibility or observability GREEN.

## 20. Rollback / cleanup

- Delete synthetic test users only from staging.
- Delete staging R2 test objects only from staging bucket.
- Do not modify production data or production provider settings.
- If migrations fail in staging, write a forward fix or reset staging; never patch
  production manually.
