# Staging Test Data Plan — Phase 44

> Minimal deterministic synthetic dataset for a future real staging validation.
> Do not use real student data. Do not document passwords or tokens.

## 1. Principles

- Use staging Supabase only.
- Use synthetic emails/names only.
- Prefer existing migration-seeded academic catalog where possible.
- Keep the dataset small, deterministic and easy to reset.
- Create only data needed to validate security boundaries and the primary E2E
  flow.
- Do not add seed code in Phase 44; manual/admin UI creation is acceptable for
  the first real staging run.

## 2. Synthetic identities

| Identity | Suggested email pattern | Purpose | Notes |
| --- | --- | --- | --- |
| Student A | `student.a+staging@example.test` | Primary E2E user and owner-data checks | Onboarded to Scheme A / Branch A / Semester A. |
| Student B | `student.b+staging@example.test` | Cross-user/IDOR denial checks | Prefer different branch/semester if catalog permits. |
| Admin | `admin+staging@example.test` | Admin support/catalog/PYQ/resource checks | `profiles.role='admin'` in staging only. |
| Anonymous | no account | Public/protected route checks | Verify redirects/noindex. |

Never record passwords in Git, docs, screenshots, issue comments or chat.

## 3. Academic catalog baseline

Use existing migrations first. If extra staging rows are needed, create synthetic
catalog records with obvious names:

| Entity | Suggested synthetic value | Purpose |
| --- | --- | --- |
| Scheme | `STAGING-2026 Scheme` | Clear staging-only marker. |
| Branch A | `STG-CSE` / `Staging Computer Science` | Student A scope. |
| Branch B | `STG-ECE` / `Staging Electronics` | Student B or cross-branch checks. |
| Semester A | Semester `3` | Student A current semester. |
| Semester B | Semester `4` or branch-specific semester | Cross-semester checks. |
| Subject A1 | `STG301 Data Structures` | Search, Subject Hub, resources. |
| Subject A2 | `STG302 Operating Systems` | Multiple-subject checks. |
| Subject B1 | `STG401 Signals` | Cross-branch/semester denial checks. |
| Modules | `Module 1`–`Module 3` per subject | Filters, planner, quiz, IQ and resource scope. |

If the existing seeded VTU catalog is sufficient, use it instead and record exact
IDs only in secure run notes, not in committed docs.

## 4. Student profiles

| Profile | Required state |
| --- | --- |
| Student A | `onboarding_completed=true`, full name synthetic, assigned Scheme/Branch/Semester A. |
| Student B | `onboarding_completed=true`, full name synthetic, assigned Scheme/Branch/Semester B or same semester with separate ownership where needed. |
| Admin | `role='admin'`; academic fields may be set if the UI requires a profile context. |

## 5. Student Corner resources

Create via Admin Documents UI or existing admin actions.

| Resource | Scope | Status | Entitlement | Purpose |
| --- | --- | --- | --- | --- |
| `STG Core Note — DS Module 1` | Student A subject/module | Published | CORE | Student A visible; storage signed URL works. |
| `STG Premium Note — DS Module 2` | Student A subject/module | Published | PREMIUM | Free-vs-Plus entitlement and storage-key denial. |
| `STG Draft Note — Hidden` | Student A subject/module | Draft/unpublished | CORE | Student must not see. |
| `STG Archived Note — Hidden` | Student A subject/module | Archived | CORE | Student must not see. |
| `STG Other Scope Note` | Student B scope | Published | CORE | Student A search/list denial. |

Use small non-sensitive PDFs/DOCX files. Avoid large datasets.

## 6. PYQ dataset

Create via Admin PYQ UI.

| PYQ item | Scope | Status | Purpose |
| --- | --- | --- | --- |
| `STG PYQ Collection 2024 Dec` | Branch/Scheme/Semester/Subject A | Published | Browse/filter/search/signed PDF. |
| `STG PYQ File 2024 Dec.pdf` | Same collection | Published | Signed PDF open/download. |
| `STG PYQ Collection 2023 Jun` | Same or related scope | Published | Year/session filters. |
| `STG Draft PYQ` | Same scope | Draft/unpublished | Student hidden. |
| `STG Archived PYQ` | Same scope | Archived | Student hidden. |
| `STG Other Scope PYQ` | Student B branch/semester | Published | Student A scope denial. |

If extraction validation is available later, use one normal text PDF, one
multi-page PDF, one scanned/image PDF, and one malformed PDF. Phase 44 does not
add OCR/AI/extraction behavior.

## 7. Important Questions

| Question | Scope | Status | Purpose |
| --- | --- | --- | --- |
| `STG Explain stack overflow in two marks` | Subject A / Module 1 | Published | Student-visible IQ and search. |
| `STG Draft internal question` | Subject A / Module 2 | Draft/unpublished | Must be hidden from students. |
| `STG Other Scope question` | Student B subject/module | Published | Student A denial. |

Admin-only fields/source metadata must never render to students.

## 8. Answers

Create through existing Ask AI/manual generation flow where possible.

| Answer | Owner | Scope | Purpose |
| --- | --- | --- | --- |
| `STG Student A answer — stack question` | Student A | Subject A / Module 1 | Search own answer, open detail, filters. |
| `STG Student B answer — private` | Student B | Student B subject/module | Student A direct `/answers/<id>` must be not found/denied. |

Do not use real provider calls unless Phase 43/44 real AI validation is explicitly
being executed with staging credentials.

## 9. Planner / progress / quiz history

| Data | Owner | Purpose |
| --- | --- | --- |
| Completed study progress row for Subject A Module 1 | Student A | Progress history and readiness input. |
| Incomplete/current task row or planned task | Student A | Study Plan UI. |
| Completed quiz/exam attempt | Student A | Performance/readiness non-empty state. |
| Separate progress/attempt row | Student B | Cross-user denial. |

Keep the dataset small: one or two attempts are enough for smoke; add multiple
attempts only when testing trend/readiness edge states.

## 10. Results

| Result | Owner | Purpose |
| --- | --- | --- |
| `STG Student A Semester Result` | Student A | Result list/detail/edit/version behavior. |
| `STG Student B Semester Result` | Student B | Student A denial. |

Use synthetic subject grades/credits only. Do not use real marks/USN/college data.

## 11. Support requests

| Request | Owner | Purpose |
| --- | --- | --- |
| `STG Student A support request` | Student A | Student own list/detail. |
| `STG Student B support request` | Student B | Student A denial. |
| `STG Resource request with Student A scope` | Student A | Academic validation and pinned context. |

Admin should see queue/detail according to existing admin semantics; students
must not see internal notes/staff fields.

## 12. Billing / entitlement states

Use Razorpay Test Mode only, or controlled staging DB lifecycle states where
explicitly needed.

Minimum states for validation:

| State | Purpose |
| --- | --- |
| Free/no subscription | Default behavior; CORE visible, PREMIUM locked. |
| Pending checkout claim | Recovery/abandonment behavior. |
| Active Plus Test subscription | Premium entitlement. |
| Scheduled cancellation / paid-through | Retain access until paid-through end. |
| Cancelled/expired/past-due | Fail closed to Free. |

Never create production subscriptions.

## 13. Reset/cleanup

After staging validation:

- delete synthetic users only from staging;
- delete staging R2 objects only from staging bucket;
- clear Test Mode subscriptions if needed in Razorpay dashboard;
- keep enough run notes to reproduce failures, but never store secrets.
