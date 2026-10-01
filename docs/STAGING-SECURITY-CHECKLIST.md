# Staging Security Checklist — Phase 44

> Use this checklist only against isolated staging/test resources. Do not run
> destructive checks against production.

## 1. Authentication

| Case | Method | Expected | Result |
| --- | --- | --- | --- |
| Anonymous `/dashboard` | Browser/HTTP | Redirect to `/auth/login?next=/dashboard` | Pending real staging |
| Anonymous protected academic route (`/search`, `/pyqs`, `/subjects/<id>`) | Browser/HTTP | Redirect to login | Pending real staging |
| Anonymous public route (`/`, `/plans`, calculators) | Browser/HTTP | 200, no private data | Pending real staging |
| Invalid login | Browser | Safe error, no stack/secret | Pending real staging |
| Logout | Browser | Session cleared, protected routes redirect | Pending real staging |
| Expired/invalid session | Browser/API | Treated as anonymous; no 500 | Pending real staging |

## 2. Authorization / IDOR

| Case | Actor | Expected | Result |
| --- | --- | --- | --- |
| Student A opens Student B answer URL | Student A | 404/not found/denied; no body leak | Pending real staging |
| Student A searches Student B answer text | Student A | Not returned | Pending real staging |
| Student A opens Student B support request | Student A | 404/not found/denied; no internal fields | Pending real staging |
| Student A reads Student B progress/result | Student A | Denied/hidden | Pending real staging |
| Student A uses foreign subject query param | Student A | Dropped/denied safely; scope not broadened | Pending real staging |
| Student A uses foreign module under own subject | Student A | Module dropped/denied safely | Pending real staging |
| Student accesses `/admin` | Student | Redirect/denied; never admin content | Pending real staging |
| Student attempts catalog write | Student/API | Denied by RLS/grants | Pending real staging |
| Student attempts payment state write | Student/API | Denied by RLS/grants | Pending real staging |
| Admin opens admin support/catalog/PYQ surfaces | Admin | Allowed according to existing semantics | Pending real staging |

## 3. RLS direct checks

Run via Supabase SQL editor/API using staging test sessions where safe.

| Table/domain | Anonymous | Student A | Student B | Admin | Expected |
| --- | --- | --- | --- | --- | --- |
| `profiles` | no private rows | own only | own only | admin semantics only | own-row isolation |
| `generated_answers` | none | own only | own only | no broad access unless implemented | cross-user denial |
| `saved_answers` | none | own only | own only | no broad access unless implemented | cross-user denial |
| `study_progress` | none | own only | own only | no broad access unless implemented | cross-user denial |
| `academic_results` | none | own only | own only | no broad access unless implemented | cross-user denial |
| support student view | none | own only | own only | staff/admin view separate | internal notes hidden from students |
| academic catalog | read only where intended | read only active scope | read only active scope | admin writes where permitted | no student writes |
| document sources | none for students directly | no direct private table access | no direct private table access | admin lifecycle | views/functions enforce publication/scope |
| `student_documents` view | none | in-scope published only | in-scope published only | not auth source | archived/draft hidden |
| PYQ views | none | published/scope only | published/scope only | admin lifecycle | private storage keys hidden |
| billing tables | none | own projection only | own projection only | read-only diagnostics only | provider state private |

## 4. Private content and storage

| Case | Expected | Result |
| --- | --- | --- |
| Published CORE resource in scope | Listed; authorized signed URL works | Pending real staging |
| Published PREMIUM resource for Free user | Metadata/locked UI only; no storage key/signed URL | Pending real staging |
| Unpublished resource | Not listed/searchable | Pending real staging |
| Archived resource | Not listed/searchable | Pending real staging |
| Out-of-scope resource | Not listed/searchable; signed URL action denies | Pending real staging |
| Direct R2 object URL without signature | Denied | Pending real staging |
| Expired signed URL | Denied by R2 | Pending real staging |
| Storage key in student HTML/RSC | Never present | Pending real staging |

## 5. Server Actions and input validation

| Case | Expected | Result |
| --- | --- | --- |
| Foreign-origin Server Action POST | Rejected by framework/origin check | Pending real staging |
| Malformed UUID in URLs/actions | Safe validation error/404; no 500 | Pending real staging |
| Duplicate query params | Normalized safely; no scope broadening | Pending real staging |
| Oversized/malformed AI prompts | Rejected safely; no provider secret/error leak | Pending real staging |
| Document upload invalid MIME/oversize | Rejected before storage write | Pending real staging |
| Quiz/exam duplicate submission | Idempotent or safe existing behavior | Pending real staging |
| Support resource request foreign subject/module | Rejected or pinned to authorized context | Pending real staging |

## 6. Secrets and client exposure

| Case | Expected | Result |
| --- | --- | --- |
| Browser JS/source maps | No service-role/R2/Razorpay/AI/webhook/billing secrets | Pending real staging |
| HTML/RSC payload | No storage keys, private URLs, provider secrets or other-user data | Pending real staging |
| Error pages | No stack traces/secrets/provider raw bodies | Pending real staging |
| Logs | No secret values; provider errors sanitized | Pending real staging |
| `NEXT_PUBLIC_*` vars | Only intentionally public vars; no secret-like names | Covered by preflight shape scan; real env pending |

## 7. CSP and security headers

Inspect real staging responses and browser console.

| Header / behavior | Expected | Result |
| --- | --- | --- |
| `Content-Security-Policy` | Nonced scripts, `strict-dynamic`, no broad wildcards | Pending real staging |
| CSP nonce uniqueness | Different nonce per response | Pending real staging |
| Razorpay script/frame | Allowed only necessary Test Checkout origins | Pending real staging |
| Supabase connect-src | Staging Supabase origin allowed | Pending real staging |
| R2 signed resource | Top-level navigation works without broad `connect-src` | Pending real staging |
| `Strict-Transport-Security` | Present on HTTPS staging/prod | Pending real staging |
| `X-Content-Type-Options` | `nosniff` | Pending real staging |
| Frame protection | `X-Frame-Options: DENY` and CSP `frame-ancestors 'none'` | Pending real staging |
| `Referrer-Policy` | `strict-origin-when-cross-origin` | Pending real staging |
| `Permissions-Policy` | Sensitive features disabled | Pending real staging |
| `X-Powered-By` | Absent | Pending real staging |

## 8. SEO/privacy boundary

| Case | Expected | Result |
| --- | --- | --- |
| `/sitemap.xml` | Only public allowlist routes | Pending real staging |
| `/robots.txt` | Disallows protected prefixes including `/pyqs` and `/subjects` | Pending real staging |
| Public pages | Correct staging canonical/OpenGraph using `NEXT_PUBLIC_SITE_URL` | Pending real staging |
| Private pages | `noindex,nofollow`; no canonical | Pending real staging |
| Search/private academic routes | Not in sitemap; noindex | Pending real staging |
| Staging indexing policy | Do not submit staging to Search Console; consider provider-level auth/noindex as needed | Pending real staging |

## 9. Razorpay Test Mode security

| Case | Expected | Result |
| --- | --- | --- |
| `RAZORPAY_KEY_ID` shape | `rzp_test_...`; live key rejected | Covered by code/preflight; real env pending |
| Checkout signature | Verified server-side | Pending real staging |
| Webhook signature | Raw body HMAC verified | Pending real staging |
| Duplicate webhook | Idempotent | Pending real staging |
| Provider IDs | Never authorization source directly | Pending real staging |
| Cancellation/paid-through | Entitlement follows verified state | Pending real staging |
| Failed/past-due/cancelled | Fail closed to Free | Pending real staging |

## 10. AI provider security

| Case | Expected | Result |
| --- | --- | --- |
| Provider key exposure | Never in browser/logs | Pending real staging |
| Provider failure | Safe user message; no raw secret/error leak | Pending real staging |
| Fallback | Only on allowed provider/network/rate-limit/timeout/5xx cases | Pending real staging |
| Usage/quota | Increments according to existing semantics; no cross-user data | Pending real staging |
| Malformed input | Rejected safely | Pending real staging |

## 11. Sign-off template

For each run, record outside this repo or in a secret-free issue/comment:

- commit hash;
- staging URL;
- test account labels (no passwords);
- date/time;
- checklist rows passed/failed/skipped;
- P0/P1/P2/P3 findings;
- fixes/commits;
- explicit statement that production data was not touched.
