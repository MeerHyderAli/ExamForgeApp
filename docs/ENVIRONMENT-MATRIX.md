# Environment Matrix — Phase 44

> Purpose: one authoritative, secret-free inventory of ExamForge environment
> variables and LOCAL / STAGING / PRODUCTION separation.
>
> Do not commit real values. Do not paste secrets into chat or documentation.
> Only variable names and safe configuration rules belong here.

## 1. Environment separation policy

| Environment | Purpose | Data | External providers | Secrets location |
| --- | --- | --- | --- | --- |
| LOCAL | Developer machine and offline validation | Mock/PGlite/dev-only data only | Mock Supabase on `:54321`, `AI_PROVIDER=mock`, R2 unset or dev bucket | `.env.local` only; git-ignored |
| STAGING | Real integration validation before production | Synthetic test students/admins and synthetic academic data only | Separate Supabase project, separate R2 bucket, Razorpay Test Mode, staging AI credentials/limits | Hosting Preview/Staging environment or secure Arena env, never repo |
| PRODUCTION | Real users and real data | Production data only | Production Supabase, production R2, production AI credentials. Razorpay Live only after an explicit future payment-mode promotion; current code accepts Test Mode keys only. | Hosting Production environment / provider dashboards |

Never:

- point local development at production Supabase;
- use production R2 credentials in staging;
- use Razorpay Live keys in staging;
- copy real student data into staging;
- commit secrets;
- put server-only secrets in `NEXT_PUBLIC_*` variables;
- use `AI_PROVIDER=mock` for real staging or production validation;
- expose storage keys, service-role keys, provider keys, webhook secrets or billing mutation tokens to browsers or logs.

## 2. Classification legend

| Label | Meaning |
| --- | --- |
| Public | Browser/client-safe by design; value may be inlined into client bundle. |
| Server-only | Must never be exposed to browser code. |
| Secret | Credential/token/key; never log values. |
| Config | Non-secret setting. |
| Build-time | Read during build/start as well as runtime. |
| Provider | External provider-specific. |
| Optional | Code has a safe default or feature remains disabled. |
| Required for staging | Required to perform the full Phase 43/44 staging validation target. |
| Required for production | Required before production launch unless the feature is deliberately disabled. |

## 3. Application runtime variables

| Variable | Class | Local | Staging | Production | Notes |
| --- | --- | --- | --- | --- | --- |
| `NEXT_PUBLIC_SITE_URL` | Public, Config, Build-time | Optional; localhost fallback acceptable | **Required**; explicit non-local `https://...` staging origin | **Required**; canonical production origin | Drives canonical URLs, Open Graph, `sitemap.xml`, `robots.txt`. Missing deploy value falls back to `http://localhost:3000`, which must not be published. |
| `NEXT_PUBLIC_SUPABASE_URL` | Public, Config, Build-time | Required for real local app; mock URL for tests | **Required**; staging Supabase project URL | **Required**; production Supabase URL | Also used in CSP `connect-src`. Must not point staging/prod at localhost. |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Public, Config, Build-time | Required for real local app/tests | **Required** | **Required** | RLS-scoped anon key; client-safe by Supabase design. |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-only, Secret | Optional; only for trusted local admin/seeding jobs | Required for controlled staging admin/seeding verification; never browser-exposed | Optional for app runtime; set only for trusted server jobs if needed | Bypasses RLS. `src/lib/supabase/admin.ts` is `server-only`. |
| `NODE_ENV` | Config | Set by tooling | Set by platform (`production` on Vercel previews) | Set by platform (`production`) | Controls dev CSP relaxations and `/api/ai/test` production 404. |
| `NEXT_TELEMETRY_DISABLED` | Config | Optional | Optional | Optional | CI uses `1`; not required by app logic. |

## 4. AI variables

| Variable | Class | Local | Staging | Production | Notes |
| --- | --- | --- | --- | --- | --- |
| `AI_PROVIDER` | Server-only, Config, Provider | `mock` recommended | **Required real provider**: `gemini`, `groq` or `openrouter` for real validation | **Required real provider** | `mock` is deterministic/offline and never part of fallback. |
| `GEMINI_API_KEY` | Server-only, Secret, Provider | Required only if `AI_PROVIDER=gemini` | Required if selected; optional fallback otherwise | Required if selected; optional fallback otherwise | Never expose to client. |
| `GROQ_API_KEY` | Server-only, Secret, Provider | Required only if `AI_PROVIDER=groq` | Required if selected; optional fallback otherwise | Required if selected; optional fallback otherwise | Never expose to client. |
| `OPENROUTER_API_KEY` | Server-only, Secret, Provider | Required only if `AI_PROVIDER=openrouter` | Required if selected; optional fallback otherwise | Required if selected; optional fallback otherwise | Pair with free-only guard unless deliberately changed. |
| `GEMINI_MODEL` | Server-only, Config, Provider | Optional | Optional | Optional | Default: `gemini-3.6-flash`. |
| `GROQ_MODEL` | Server-only, Config, Provider | Optional | Optional | Optional | Default: `llama-3.3-70b-versatile`. |
| `OPENROUTER_MODEL` | Server-only, Config, Provider | Optional | Optional | Optional | Default: `openrouter/free`. |
| `OPENROUTER_FREE_ONLY` | Server-only, Config, Provider | Optional | Recommended `true` | Recommended unless paid endpoint explicitly approved | Default `true`; refuses paid endpoints. |
| `AI_REQUEST_TIMEOUT_MS` | Server-only, Config | Optional | Optional, set low enough for staging | Optional | Integer `1000–120000`; default `30000`. |
| `AI_MAX_ANSWERS_PER_DAY` | Server-only, Config | Optional | Recommended low staging quota | Required/recommended quota | Positive integer; default `50`. Assistant uses answers bucket. |
| `AI_MAX_QUIZZES_PER_DAY` | Server-only, Config | Optional | Recommended low staging quota | Required/recommended quota | Positive integer; default `20`. |

Existing behavior from code: selected real provider is primary; configured real
providers become fallback chain in fixed priority order `gemini → groq →
openrouter`, starting from the selected provider. Fallback happens for rate
limits, network errors, timeouts and provider 5xx errors only. Auth/config/input
errors do not fallback.

## 5. Cloudflare R2 variables

| Variable | Class | Local | Staging | Production | Notes |
| --- | --- | --- | --- | --- | --- |
| `R2_ACCOUNT_ID` | Server-only, Config, Provider | Optional; uploads disabled when unset | **Required** for resource/PYQ validation | Required if storage features enabled | Used to derive Cloudflare endpoint. |
| `R2_ACCESS_KEY_ID` | Server-only, Secret, Provider | Optional | **Required** | Required if storage enabled | Token must be scoped to staging bucket in staging. |
| `R2_SECRET_ACCESS_KEY` | Server-only, Secret, Provider | Optional | **Required** | Required if storage enabled | Never expose or log. |
| `R2_BUCKET_NAME` | Server-only, Config, Provider | Optional | **Required**; separate staging bucket preferred | Required; production bucket | Repository uses `R2_BUCKET_NAME`. `R2_BUCKET` is not used. |
| `R2_ENDPOINT` | Server-only, Config, Provider | Optional local S3-compatible stub | Optional | Optional | Only for non-default endpoint; Cloudflare default is derived. |
| `R2_URL_TTL_SECONDS` | Server-only, Config | Optional | Optional; set to short testable TTL if desired | Optional | Integer `60–3600`; default `900`. |

No `R2_PUBLIC_BASE_URL` is used by the application. The model is private bucket +
server-minted signed URLs only.

## 6. Razorpay Test Mode billing variables

| Variable | Class | Local | Staging | Production | Notes |
| --- | --- | --- | --- | --- | --- |
| `RAZORPAY_KEY_ID` | Server-selected public Test key ID, Provider Config | Optional | **Required** for Test Mode validation | Current code accepts Test Mode only | Must match `rzp_test_...`. Live keys are rejected by code. |
| `RAZORPAY_KEY_SECRET` | Server-only, Secret, Provider | Optional | **Required** | Required only for configured Test Mode until payment-mode promotion | Used for REST and checkout HMAC verification. |
| `RAZORPAY_WEBHOOK_SECRET` | Server-only, Secret, Provider | Optional | **Required** | Required for webhook validation | Raw webhook HMAC secret. |
| `EXAMFORGE_BILLING_MUTATION_TOKEN` | Server-only, Secret | Optional | **Required** | Required if billing lifecycle enabled | 32+ char app↔DB writer capability. Not an admin override. |
| `RAZORPAY_PLUS_MONTHLY_PLAN_ID` | Server-only, Config, Provider | Optional | **Required** for Test Mode | Required if billing enabled | Must match `plan_...`; maps to Plus monthly offer. |
| `RAZORPAY_PLUS_SEMESTER_PLAN_ID` | Server-only, Config, Provider | Optional | **Required** for Test Mode | Required if billing enabled | Must match `plan_...`; maps to Plus semester offer. |
| `RAZORPAY_PLUS_ANNUAL_PLAN_ID` | Server-only, Config, Provider | Optional | **Required** for Test Mode | Required if billing enabled | Must match `plan_...`; maps to Plus annual offer. |
| `RAZORPAY_SUBSCRIPTION_TOTAL_COUNT` | Server-only, Config, Provider | Optional | Optional | Optional | Integer `1–120`; default `10`. |
| `EXAMFORGE_PLUS_MONTHLY_PRICE_INR` | Server-only, Config | Optional | Recommended | Recommended | Defaults to `149`; must match Test Plan amount. |
| `EXAMFORGE_PLUS_SEMESTER_PRICE_INR` | Server-only, Config | Optional | Recommended | Recommended | Defaults to `299`; must match Test Plan amount. |
| `EXAMFORGE_PLUS_ANNUAL_PRICE_INR` | Server-only, Config | Optional | Recommended | Recommended | Defaults to `499`; must match Test Plan amount. |

Phase 27 architecture is preserved: Razorpay provider IDs and callbacks never
authorize features directly; entitlement derives from app subscription state and
server-verified lifecycle transitions.

## 7. Document upload/extraction variables

| Variable | Class | Local | Staging | Production | Notes |
| --- | --- | --- | --- | --- | --- |
| `DOCUMENT_MAX_UPLOAD_MB` | Server-only Config, Build-time | Optional | Optional | Optional | Integer `1–100`; default `20`; affects Next Server Action body limit at build/start and runtime validation. |
| `DOCUMENT_MAX_PAGES` | Server-only, Config | Optional | Optional | Optional | Default from extraction config. |
| `DOCUMENT_MAX_OCR_PAGES` | Server-only, Config | Optional | Optional | Optional | OCR backend is not bundled. |
| `DOCUMENT_PROCESSING_TIMEOUT_MS` | Server-only, Config | Optional | Optional | Optional | Extraction timeout. |
| `DOCUMENT_MAX_EXTRACTED_CHARACTERS` | Server-only, Config | Optional | Optional | Optional | Extraction cap. |
| `DOCUMENT_MIN_TEXT_QUALITY_SCORE` | Server-only, Config | Optional | Optional | Optional | Quality threshold. |
| `DOCUMENT_MIN_TEXT_CHARACTERS` | Server-only, Config | Optional | Optional | Optional | Text threshold. |
| `DOCUMENT_OCR_PROVIDER` | Server-only, Config | Optional | Optional | Optional | `none` by default. Phase 44 does not add OCR. |

## 8. Advertising variables

| Variable | Class | Local | Staging | Production | Notes |
| --- | --- | --- | --- | --- | --- |
| `EXAMFORGE_AD_PROVIDER` | Server-only, Config | Optional; `none` or `test` | Optional; generally `none` | Optional; `adsense` only after policy/legal/CMP approval | `test` is rejected in production. |
| `EXAMFORGE_ADSENSE_CLIENT_ID` | Server-only, Config, Provider | Optional | Optional | Required only if AdSense enabled | Must match `ca-pub-<16 digits>`. |
| `EXAMFORGE_ADSENSE_NON_PERSONALIZED` | Server-only, Config | Optional | Optional | Required `true` if AdSense enabled | Personalized/custom targeting not permitted. |
| `EXAMFORGE_ADSENSE_SLOT_DASHBOARD` | Server-only, Config, Provider | Optional | Optional | Optional | Digit-only slot ID. |
| `EXAMFORGE_ADSENSE_SLOT_STUDENT_CORNER` | Server-only, Config, Provider | Optional | Optional | Optional | Digit-only slot ID. |
| `EXAMFORGE_ADSENSE_SLOT_STUDY_PLAN` | Server-only, Config, Provider | Optional | Optional | Optional | Digit-only slot ID. |
| `EXAMFORGE_ADSENSE_SLOT_PERFORMANCE` | Server-only, Config, Provider | Optional | Optional | Optional | Digit-only slot ID. |
| `EXAMFORGE_ADSENSE_SLOT_RESOURCE_LIST` | Server-only, Config, Provider | Optional | Optional | Optional | Digit-only slot ID. |
| `EXAMFORGE_ADSENSE_SLOT_RESULTS` | Server-only, Config, Provider | Optional | Optional | Optional | Digit-only slot ID. |
| `EXAMFORGE_ADSENSE_SLOT_READINESS` | Server-only, Config, Provider | Optional | Optional | Optional | Digit-only slot ID. |

Advertising remains optional and disabled by default.

## 9. Test harness / local automation variables

| Variable | Class | Scope | Notes |
| --- | --- | --- | --- |
| `APP` | Test/dev only | `scripts/qa-smoke.mjs` | App base URL; default `http://127.0.0.1:3000`. |
| `SB` | Test/dev only | `scripts/qa-smoke.mjs` | Mock Supabase URL; default `http://127.0.0.1:54321`. |
| `SKIP_SEED` | Test/dev only | `supabase/tests/mock-supabase.mjs` | `1` skips mock seed. |
| `MOCK_DEBUG` | Test/dev only | Select test suites | Enables verbose mock logs. |

## 10. Staging preflight

Run after secure staging variables are available:

```bash
npm run staging:preflight
```

The script validates configuration shape offline and prints names/status only:

- `NEXT_PUBLIC_SITE_URL` must be non-local `https://...`.
- Supabase URL/anon/service-role variables must be present.
- R2 variables must be complete for resource/PYQ validation.
- `AI_PROVIDER` must be a real provider in staging and the selected provider key
  must be present.
- Razorpay key must be `rzp_test_...`; live keys are rejected.
- `NEXT_PUBLIC_*` variable names are scanned for secret-like names.

A passing preflight is not real provider validation; it only means the environment
is shaped correctly for the next staging run.
