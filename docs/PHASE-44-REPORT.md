# Phase 44 Report — Staging Provisioning Runbook & Environment Setup Foundation

## 1. Objective

Prepare ExamForgeApp for a clean LOCAL → STAGING → PRODUCTION lifecycle by
making future staging provisioning repeatable, documented, safe, and
agent-executable where secure tooling/credentials are actually available.

This was an infrastructure/readiness phase. No product features, academic-domain
changes, AI/search/payment rewrites, database migrations or UI redesigns were
introduced.

## 2. Starting commit

- `c08aced Phase 43 staging provisioning readiness`

## 3. Final commit

- Final Phase 44 commit is recorded in the agent final response after commit/push.
  A Git commit cannot self-reference its own hash inside a tracked file without
  changing that hash.

## 4. Branch

- `arena/01a0b34a-examforgeapp`

## 5. Files changed

- `package.json`
  - Added `staging:preflight` script.
  - Updated `next` from `16.3.4` to `16.3.8` after a critical audit advisory.
  - Aligned `eslint-config-next` to `16.3.8`.
- `package-lock.json`
  - Lockfile updates for Next.js/Next tooling `16.3.8`.
- `scripts/staging-preflight.mjs`
  - New offline, secret-safe staging/prod environment preflight.
- `docs/ENVIRONMENT-MATRIX.md`
  - New authoritative LOCAL/STAGING/PRODUCTION environment inventory.
- `docs/STAGING-SETUP.md`
  - New step-by-step staging provisioning runbook.
- `docs/STAGING-TEST-DATA.md`
  - New synthetic staging data plan.
- `docs/STAGING-SECURITY-CHECKLIST.md`
  - New staging auth/RLS/IDOR/R2/CSP/secrets/security checklist.
- `docs/DEPLOYMENT.md`
  - Added Phase 44 staging workflow links and preflight guidance.
- `docs/QA.md`
  - Added staging preflight guidance and local-vs-staging distinction.
- `docs/PRODUCTION-READINESS.md`
  - Updated Phase 44 readiness framing and Next.js version.
- `docs/HANDOFF.md`
  - Added Phase 44 DONE/BLOCKED/DEFERRED handoff status.
- `docs/PHASE-44-REPORT.md`
  - This report.

## 6. Environment inventory

Created `docs/ENVIRONMENT-MATRIX.md` covering:

- LOCAL / STAGING / PRODUCTION separation.
- Public/client-safe variables.
- Server-only secrets.
- Provider-specific configuration.
- Build-time settings.
- Test harness variables.
- R2, Razorpay, AI, Supabase, document-processing and advertising variables.

Important decisions documented:

- Repository uses `R2_BUCKET_NAME`; `R2_BUCKET` is not used.
- No `R2_PUBLIC_BASE_URL` is used; storage remains private bucket + signed URL.
- `NEXT_PUBLIC_SITE_URL` is required for staging/production canonical/SEO output.
- `AI_PROVIDER=mock` is local/CI only, not real staging validation.
- Razorpay key IDs must remain Test Mode (`rzp_test_...`) under current Phase 27 architecture.

## 7. Staging runbook changes

Created `docs/STAGING-SETUP.md` with these sections:

1. Prerequisites
2. Create isolated Supabase staging project
3. Configure database and apply migrations
4. Verify RLS with test identities
5. Configure staging storage/R2
6. Configure Vercel staging/preview
7. Configure environment variables
8. Configure Razorpay Test Mode
9. Configure AI providers
10. Create synthetic test users
11. Seed minimal academic/test data
12. Deploy
13. Run automated QA
14. Run browser QA
15. Run security/IDOR tests
16. Run payment tests
17. Run resource/R2 tests
18. Capture logs
19. Production-readiness gate
20. Rollback / cleanup

Every step distinguishes agent-executable commands from manual/dashboard work and
secure credentials that must be supplied outside Git/chat.

## 8. Security changes

Code/security changes:

- Added `scripts/staging-preflight.mjs`, an offline shape validator that:
  - never prints secret values;
  - validates `NEXT_PUBLIC_SITE_URL` is non-local HTTPS for staging/production;
  - requires Supabase URL/anon/service-role shape for staging readiness;
  - requires complete R2 variables for storage/PYQ validation;
  - requires real AI provider selection/key for staging;
  - rejects Razorpay Live key IDs and requires `rzp_test_...`;
  - validates Razorpay plan ID shape and mutation-token length;
  - scans `NEXT_PUBLIC_*` variable names for secret-like names;
  - exits non-zero when mandatory staging configuration is missing.

Dependency security:

- `npm ci` initially surfaced a critical `next` advisory:
  - `Next.js: Remote Code Execution in next/og ImageResponse`
  - affected range `>=16.2.0 <16.3.6`
- Fixed by updating:
  - `next` `16.3.4` → `16.3.8`
  - `eslint-config-next` `16.3.4` → `16.3.8`
- `npm audit --audit-level=high` then reported `found 0 vulnerabilities`.

No CSP relaxation, payment weakening, RLS change, storage architecture change or
product behavior change was introduced.

## 9. Deployment changes

Updated `docs/DEPLOYMENT.md` to add a clearly separated Phase 44 staging
provisioning workflow:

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

Production instructions were preserved. No deployment platform was changed.

## 10. Automated tests

LOCAL AUTOMATED VALIDATION: PASS

- `npm ci`: PASS, 615 packages installed, 616 packages audited, `found 0 vulnerabilities`
- `npm test`: PASS
- DB/RLS inside `npm test`: **177 passed, 0 failed**
- Node/UI suites inside `npm test`: **886 passed, 0 failed**
- Total recorded `npm test` assertions: **1,063 passed, 0 failed**
- Local production-build smoke: **165 passed, 0 failed**

## 11. Typecheck

- `npm run typecheck`: PASS

## 12. Lint

- `npm run lint`: PASS

## 13. Build

- `npm run build`: PASS
- Build ran on Next.js `16.3.8`.

## 14. Audit

- Initial Phase 44 `npm ci` surfaced a new critical `next` advisory.
- Targeted non-major update applied: `next`/`eslint-config-next` `16.3.8`.
- Final `npm audit --audit-level=high`: PASS, `found 0 vulnerabilities`.

## 15. Smoke tests

- Local production-build mock smoke: PASS — **165 passed, 0 failed**.
- Environment used mock Supabase and `AI_PROVIDER=mock`.
- This is local HTTP smoke, not real browser/staging validation.

## 16. What was actually executed

Actually executed in Phase 44:

- Baseline repo audit from clean Phase 43 commit.
- Env variable inventory from code/config/docs.
- Added offline staging preflight and npm script.
- Ran `npm run staging:preflight` in the current credential-less environment:
  - exit `1` as intended;
  - `8 passed, 17 failed`;
  - printed names/status only;
  - confirmed missing staging configuration is detected.
- Ran preflight with placeholder-shaped non-secret test values:
  - exit `0`;
  - `25 passed, 0 failed`;
  - confirmed no placeholder secret values are printed.
- Created/updated Phase 44 docs.
- Updated Next.js/Next ESLint config to remediate the audit advisory.
- Ran all local automated gates listed in this report.

## 17. What could not be executed

REAL STAGING VALIDATION: NOT EXECUTED

Could not execute:

- Vercel staging deployment.
- Hosted Supabase migration/RLS validation.
- Staging R2 bucket/private object/signed URL validation.
- Razorpay Test Mode Checkout/webhook/cancellation lifecycle.
- Real AI provider requests/failures/fallbacks.
- Real browser E2E.
- Responsive-device validation.
- Keyboard validation.
- Screen-reader validation.
- Staging performance/log/observability review.

Reason: required external tooling/credentials were unavailable in this session.

Staging infrastructure could not be provisioned in this session.

## 18. External infrastructure blockers

Still blocked until securely supplied:

- Vercel project/token or dashboard access.
- Supabase staging project URL, anon key, service-role key, CLI token/project ref.
- R2 staging account/bucket/access keys.
- Razorpay Test Mode key/secret/webhook secret/plan IDs/mutation token.
- AI provider staging key(s).
- Staging `NEXT_PUBLIC_SITE_URL`.
- Browser automation/manual browser and staging log access.

## 19. Manual testing status

MANUAL BROWSER VALIDATION: NOT EXECUTED

No manual browser, dashboard, provider-console or staging-environment tests were
performed. Manual steps are documented for the future in `docs/STAGING-SETUP.md`.

## 20. Browser testing status

BROWSER TESTING: NOT EXECUTED

No Playwright/Puppeteer/Chromium/manual browser flow was run. Do not infer browser
readiness from local HTTP smoke.

## 21. Staging testing status

REAL STAGING VALIDATION: NOT EXECUTED

Phase 44 prepared staging runbooks and preflight only. It did not deploy, seed,
open, browse, pay, upload, download, call providers or inspect logs in real
staging.

## 22. Remaining backlog

BLOCKED UNTIL REAL STAGING:

- hosted Supabase validation;
- real R2 validation;
- real Razorpay Test Mode validation;
- real webhook validation;
- real AI provider validation;
- Vercel deployment validation;
- browser E2E;
- responsive testing;
- keyboard testing;
- screen-reader testing;
- staging performance;
- production/staging logs and observability;
- real payment cancellation lifecycle;
- real signed URL expiry;
- real storage access isolation.

DEFERRED / PRODUCT BACKLOG:

- any new product feature;
- semantic/vector/RAG search;
- new PYQ intelligence;
- new payment provider or Live Mode promotion;
- new academic hierarchy;
- new analytics product;
- observability SaaS selection/implementation.

## 23. Phase 44 readiness conclusion

Phase 44 status: COMPLETE for repository staging-readiness foundation.

The repository now has:

- authoritative environment matrix;
- staging setup runbook;
- Supabase/R2/Razorpay/AI staging procedures;
- synthetic test-data plan;
- staging security checklist;
- offline staging preflight;
- updated deployment/QA/readiness/handoff docs;
- clean local automated validation after dependency security remediation.

Production readiness is **not** claimed. Real staging validation remains blocked
until external infrastructure/tooling/credentials are securely provided.
