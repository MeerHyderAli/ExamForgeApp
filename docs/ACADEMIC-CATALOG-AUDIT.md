# Academic Catalog + Unified Study Materials — Audit & Design

> **Status: AUDIT + DESIGN ONLY. No database, route, or feature changes have
> been made.** This document is for review before any implementation.
>
> **Phase-number note:** the repository already ships a **Phase 31**
> (monetization/advertising/performance diagnostics — see
> `docs/PHASE-31-DIAGNOSTIC.md`). To avoid a collision this initiative is
> referred to here as the **Academic Catalog initiative** and, when a number is
> needed, **Phase 32**. Confirm the number before implementing.

Legend used throughout: **EXISTING** (already in the codebase) ·
**RECOMMENDED** (proposed new work) · **REQUIRES MIGRATION** (data/schema move
needed) · **DEFERRED** (explicitly out of this initiative's first stages).

---

## 1. CURRENT ACADEMIC ARCHITECTURE (EXISTING)

The academic hierarchy is **already fully database-driven** and has been since
Phase 3. This is the single most important finding: **a canonical
academic catalog already exists** — it is not hardcoded, and we must **reuse it,
not rebuild it**.

| Entity | Table | Source of truth | Key | Parent FKs | `is_active`? | Admin mgmt | Student read |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Scheme | `public.schemes` | DB (seeded) | `uuid` | — | ✅ | ❌ migration/service-role only | RLS: active only |
| Branch | `public.branches` | DB (seeded) | `uuid` | — | ✅ | ❌ migration/service-role only | RLS: active only |
| Semester | `public.semesters` | DB (seeded) | `uuid` | `scheme_id`, `branch_id` | **❌ (gap)** | ❌ migration/service-role only | RLS: all rows |
| Subject | `public.subjects` | DB (seeded) | `uuid` | `scheme_id`, `branch_id`, `semester_id` | ✅ | ❌ migration/service-role only | RLS: active only |
| Module | `public.modules` | DB (seeded) | `uuid` | `subject_id` | **❌ (gap)** | ❌ migration/service-role only | RLS: all rows |

**Structural strengths already in place (do not redesign):**

- **UUID primary keys** everywhere (stable IDs already exist).
- **Composite foreign keys** enforce hierarchy integrity end-to-end:
  - `semesters` exposes `unique (id, scheme_id, branch_id)`; subjects/documents/
    IQ/support all prove *"this semester belongs to this scheme+branch"*.
  - `subjects` exposes `unique (id, semester_id)`; modules/documents/IQ prove
    *"this subject belongs to this semester"*.
  - `modules` exposes `unique (id, subject_id)`; answers/quizzes/documents/IQ/
    study-progress prove *"this module belongs to this subject"*.
- **Uniqueness already enforced:** `schemes.name`, `branches.code` (with an
  uppercase `^[A-Z0-9]{2,10}$` format check), `semesters (scheme_id, branch_id,
  number)`, `subjects (semester_id, name)`, partial-unique
  `subjects (semester_id, code) where code is not null`,
  `modules (subject_id, number)`.
- **Value checks:** `semesters.number between 1 and 8`, `modules.number > 0`,
  `schemes.year between 2000 and 2100`.
- **Deletion policy already correct:** every student/content reference into
  academic tables is `ON DELETE RESTRICT`; the documented convention is
  *"retire with `is_active = false`, never delete."* Modules are the exception
  (`subjects → modules` is `ON DELETE CASCADE`, intentional).
- **RLS:** academic tables are readable by `authenticated` only, with
  active-only policies for schemes/branches/subjects. **No INSERT/UPDATE/DELETE
  grants or policies exist** — academic mutation is currently *only* possible
  through migrations or the service-role admin client. There is **no
  `/admin/academics` UI**.

**Read/data layer (EXISTING):** `src/lib/data/academic.ts` —
`listSchemes`, `listBranches`, `listSemesters`, `listSubjects`,
`listSubjectsWithModules`, `listModules`, `getSubject`, `getModule`. All
`server-only`, all take an injected `DbClient`. UI never calls
`supabase.from()` directly. Types in `src/types/academic.ts` derive from
`src/types/database.ts` (the generated `Database` type is the single source of
truth for table shapes).

**Profile academic fields (EXISTING):** `profiles.scheme_id`, `branch_id`,
`semester_id` (nullable, all FK `RESTRICT`), plus a composite FK proving the
semester matches the scheme+branch, plus a CHECK that `onboarding_completed`
requires all four of `full_name/scheme/branch/semester`. Column-level UPDATE
grant lets a user change only these four + `onboarding_completed`. `role`
(`student`/`admin`, Phase 11A) is on `profiles` and is **never** API-writable.

**Selection cascade UI (EXISTING):**
- Student onboarding/profile: `fetchSchemes/fetchBranches/fetchSemesters`
  (`src/features/profile/actions.ts`).
- Admin uploads: `src/components/admin/academic-cascade.tsx`
  (Scheme→Branch→Semester→Subject→Module), reusing the same profile actions
  plus `fetchSubjectsForSemester`/`fetchModulesForSubjectAdmin`.

**Deep-linking (EXISTING, Phase 17):** `src/lib/navigation/academic-context.ts`
provides `parse → resolve → build` for canonical `?subject=<uuid>&module=<uuid>`
params. The critical invariant: **URL ids are context, never authorization** —
every route loads the student's authorized subject tree from the session
profile first and only keeps ids that resolve against it. `CONTEXT_ROUTES`
enumerates the 8 destinations that honor these params.

---

## 2. CURRENT CONTENT ARCHITECTURE (EXISTING)

Three distinct content domains, each already carrying **canonical academic
UUID foreign keys** (not free text):

### 2a. Resources ("Student Corner") — `public.document_sources`
- Admin-managed source files (syllabus / `pyq` / `important_questions`) stored
  in Cloudflare R2; the table holds metadata only (`storage_key`, `sha256`,
  `mime_type`, `file_size`, uploader, admin notes, source attribution).
- Academic scope columns: `scheme_id`, `branch_id`, `semester_id` (all NOT
  NULL), `subject_id` (nullable — syllabi are semester-wide), `module_id`
  (nullable), all wired with the same composite FK integrity as subjects.
- Lifecycle: `publication_status` (draft→published→archived) separate from
  `processing_status` (pending→processing→ready|failed|skipped).
- Monetization: `resource_access` (`CORE`|`PREMIUM`), added in Phase 26.
- **Routes:** admin `/admin/documents`, `/admin/documents/[id]`; student
  `/student-corner`.
- **Student read path:** `public.student_documents` — a
  `security_invoker = false` (definer) **view** that self-authorizes: only
  `published` rows in the caller's own scheme/branch/semester, only
  student-safe columns, and `resource_access = 'CORE' OR has_plus_entitlement()`
  for premium gating (Phase 26). Signed URLs come from
  `get_student_document_key()` (SECURITY DEFINER; re-checks the same predicate;
  key never sent to the browser).
- Data layer: admin `src/lib/data/documents.ts`; student
  `src/lib/data/student-documents.ts`. Extractions:
  `document_extractions` (admin-only, one current row per document).

### 2b. Important Questions — `public.important_questions`
- Full canonical scope: `scheme_id`, `branch_id`, `semester_id`, `subject_id`,
  `module_id` **all NOT NULL** (module-wise by design), with composite FK
  integrity.
- Provenance: `source_type` (`ai_generated`/`admin_manual`/`document_extracted`),
  `source_document_id` (FK `SET NULL`), `generation_run_id`, `ai_confidence`,
  `evidence`, `admin_notes` (all admin-only, never student-facing).
- AI generation runs: `public.important_question_generations` (one row per
  attempt; partial-unique `(subject_id) where status in ('pending','processing')`
  is the concurrency guard).
- Lifecycle: `publication_status` (draft→published→archived); only *drafts* are
  deletable.
- **Routes:** admin `/admin/important-questions` (+ `/new`, `/generate`,
  `/generate/[id]`); student `/important-questions`.
- **Student read path:** `public.student_important_questions` — same
  self-authorizing definer-view pattern (published + own scope + safe columns).
- Data layer: `src/lib/data/important-questions.ts`,
  `src/lib/data/important-question-generations.ts`.

### 2c. Answers — `public.generated_answers` (+ `public.saved_answers`)
- **Per-user AI output**, not admin content. Scope columns: `subject_id`,
  `module_id` (both NOT NULL, module∈subject composite FK). `marks` (2/5/10,
  nullable for learn mode), `mode` (exam/learn).
- **No scheme/branch/semester columns** — they are implied transitively
  through `subject_id` and were never needed because answers are always
  generated inside the student's own onboarded scope.
- RLS: strict own-rows SELECT/INSERT/DELETE. `saved_answers` bookmarks own
  answers only (cascades on answer delete).
- **Routes:** `/ask` (generate), `/answers` + `/answers/[id]`
  (`?saved=true` view), `/saved` (redirect).
- Data layer: `src/lib/data/answers.ts`, `src/lib/data/saved-answers.ts`;
  feature core `src/features/answers/`.

### 2d. The de-facto "unified" surface already exists: `/exam-prep` (Phase 14)
`src/features/exam-prep/core.ts` already orchestrates, **per selected
subject/module**, all three domains together: published resources + published
important questions + answers/saved + quiz + performance + a next-step. It is
"unified UX over shared academic context, separate domain tables" — i.e.
**exactly the Part G target, already prototyped.** This is the strongest
foundation for the unified Study Materials experience.

### Other academic-aware features (EXISTING)
| Feature | Academic reference | Notes |
| --- | --- | --- |
| Study Planner (`/study-plan`) | derived from performance (subject/module ids) | pure; no own academic columns |
| Study Progress (`/progress`) | `study_progress.subject_id`, `module_id` (FK RESTRICT, composite) | task_key encodes ids |
| Performance / Trends (`/performance`) | via `quiz_attempts → quizzes.subject_id/module_id` | analytics only |
| Readiness (`/readiness`) | derived from performance | no own columns |
| AI Assistant (`/assistant`) | subject/module context, server-built | shares AI quota |
| Support resource requests | `support_requests.scheme_id…module_id` (all FK, composite) | captured at submit |
| Results (`/results`) | `academic_results.scheme_id` + **`semester_number` (integer, not FK)** | see §3 & §5 |

---

## 3. SCHEME RULES vs ACADEMIC STRUCTURE (EXISTING — keep separate)

This separation **already exists and is clean.** Do not merge them.

- **ACADEMIC STRUCTURE** = the database catalog (`schemes/branches/semesters/
  subjects/modules`) described in §1. Data, keyed by UUID.
- **SCHEME RULES** = `src/features/results/schemes.ts` — a **code registry**
  (`VTU_BE_BTECH_2022_RULE`) holding grade points, SGPA/CGPA treatments, the
  `cgpaPercentageMultiplier`, `maxSemesterNumber`, and the cited VTU authority.
  It is intentionally **not** database-driven: `getAcademicSchemeRule(scheme)`
  matches a DB scheme to the rule only when `year === 2022 && name === "2022
  Scheme"`, so an incomplete/new catalog row can never silently inherit 2022
  math.

**How they coexist under the new catalog (RECOMMENDED, minimal):**
- The catalog remains pure structure. The rules registry remains pure
  calculation. The bridge stays the deliberately narrow
  `getAcademicSchemeRule()` lookup keyed on `(name, year)`.
- Admin catalog CRUD (Part D) may create/rename schemes, but **creating a
  scheme row never grants it calculation rules**. A scheme without a registry
  match simply has no SGPA/CGPA/percentage utility (current, correct behavior).
- **Non-goal (reaffirmed):** do not replace or database-drive the SGPA/CGPA
  rules. If future schemes need rules, that is a separate, documented registry
  addition with its own authority citation and tests — not part of catalog CRUD.
- **One caveat to preserve:** `academic_results.semester_number` is an integer
  (1–8) validated against the *registry's* `maxSemesterNumber`, **not** an FK to
  `semesters`. This is deliberate (results are private facts independent of the
  live catalog and must survive catalog archival). **Do not "upgrade"
  `academic_results` to a `semester_id` FK** — it would couple private records
  to structure churn. Leave Results untouched.

---

## 4. HARDCODED / DUPLICATED / STRING-BASED DATA (findings)

Overall: **academic data is impressively non-duplicated.** Everything is
keyed by UUID through composite FKs. The findings are small and mostly
"gaps," not "duplication":

1. **DEFERRED / non-issue — academic *names* passed to AI as strings.**
   `src/features/answers/generate.ts` (and quiz/assistant/IQ) build a
   human-readable context block (`Scheme: … / Subject: name (code) / Module:
   N: name`) from **already-resolved DB rows**. This is correct: the *keys*
   are canonical UUIDs; only the *prompt text* is names. No change needed
   (see §11-K).

2. **RECOMMENDED — `semesters` and `modules` lack `is_active`.** Schemes,
   branches, subjects can be archived; semesters and modules cannot. Part B
   asks for module archive/deactivate and non-8-semester programs. This is a
   real gap → add `is_active` to both (REQUIRES MIGRATION).

3. **RECOMMENDED — `semesters.number` is hard-capped `between 1 and 8`.** Part B
   explicitly says *"Do not assume every program must have exactly 8
   semesters."* The CHECK should widen (e.g. `between 1 and 12`) to allow other
   programs. (REQUIRES MIGRATION; low risk — widening a range.)

4. **RECOMMENDED — `subjects` has no `credits` column.** Part B wants subject
   credits "where applicable." Currently credits live only inside private
   `academic_result_subjects` (student-entered facts). Add nullable
   `subjects.credits` for catalog metadata (REQUIRES MIGRATION). *Keep it
   separate from Results — the catalog credit is reference metadata, the result
   credit is the student's entered fact.*

5. **RECOMMENDED — `modules` has no `is_active`; ordering uses `number`.**
   Reordering is already expressible via `number` (unique per subject), but
   there is no archive. Add `is_active` (item 2). Reorder = admin updates
   `number` values.

6. **Minor — free-text academic labels in navigation/breadcrumbs** (e.g.
   `breadcrumbs.tsx` maps `/admin/important-questions → "Important Questions"`).
   These are UI route labels, **not** academic data. No change.

7. **Non-issue — quiz `topic` and IQ `evidence` free text.** These are AI
   content fields, not academic-hierarchy references. No change.

8. **Confirmed no second hierarchy:** there is exactly **one** academic
   hierarchy. Every content/feature table references it. **Do not create a
   competing hierarchy** (explicit non-goal).

---

## 5. RECOMMENDED CANONICAL DATA MODEL

**Principle: extend the existing tables in place. Do NOT create new academic
tables.** The canonical model already is Scheme→Branch→Semester→Subject→Module
with UUID keys and composite-FK integrity. The only additions:

### Schema deltas (REQUIRES MIGRATION — one forward-only migration)

```
schemes    : (unchanged)  id, name UNIQUE, year, is_active, created_at
branches   : (unchanged)  id, name, code UNIQUE, is_active, created_at
semesters  : + is_active boolean not null default true
             ~ semesters_number_valid: widen 1..8  →  1..12  (config-safe cap)
subjects   : + credits smallint null  check (credits is null or credits between 0 and 30)
             (name UNIQUE per semester, code partial-UNIQUE per semester — unchanged)
modules    : + is_active boolean not null default true
             (title = existing `name`; order = existing `number`, unique per subject)
```

Notes / rationale:
- **Stable IDs:** keep existing UUIDs. Never change a PK.
- **Subject fields required by Part B:** code ✅ (`code`), name ✅ (`name`),
  credits → **add**, scheme/branch/semester ✅ (FKs), active/archive ✅
  (`is_active`).
- **Module fields required by Part B:** number/order ✅ (`number`), title ✅
  (`name`), subject relationship ✅ (`subject_id`), active/archive → **add**.
- **Non-8-semester support:** widen the semester CHECK; `is_active` lets a
  program expose only the semesters it uses.
- **Prevent invalid relationships & duplicates:** already enforced by existing
  composite FKs + unique constraints (see §1). New admin writes must go through
  these same constraints (they will, since RLS admin policies write the same
  tables).
- **Archive over delete:** already the convention; new `is_active` flags extend
  it to semesters/modules. Destructive delete stays disallowed for anything a
  student/content row can reference (FK RESTRICT already blocks it at the DB).

### Student visibility rule change (REQUIRES MIGRATION — RLS)
Currently semesters/modules RLS is `using (true)`. After adding `is_active`,
change to `using (is_active)` **and** verify the two student definer-views
(`student_documents`, `student_important_questions`) and data-layer reads
filter out inactive semesters/modules. (Careful: archiving a module a student
already has answers in must not break history — history reads go through
own-row RLS on `generated_answers`, not the catalog, so they are safe.)

---

## 6. SCHEME-RULES INTEGRATION (RECOMMENDED)

Covered in §3. Summary of the rule to encode in the implementation:

- Catalog CRUD lives in a **new admin namespace** and touches only structure
  tables.
- `src/features/results/schemes.ts` is **untouched**. `getAcademicSchemeRule()`
  remains the only bridge.
- Creating/renaming a scheme in the catalog has **zero** effect on
  SGPA/CGPA/percentage behavior unless `(name, year)` happens to match the
  registry — which only `2022 Scheme` does today.
- Document this explicitly so a future admin does not expect a new scheme to
  "just calculate."

---

## 7. ADMIN ACADEMIC MANAGEMENT DESIGN (RECOMMENDED)

New surface: **`/admin/academics`** (admin-only, under the existing
`(admin)` route group + `requireAdmin()` guard). It manages **structure only**.

### Sub-navigation (progressive drill-down mirroring the hierarchy)
```
/admin/academics                       → schemes list + create
/admin/academics/schemes/[id]          → scheme edit/archive + its branches? (see note)
/admin/academics/branches              → branches list + create/edit/archive
/admin/academics/[scheme]/[branch]     → semesters for the pair + create
/admin/academics/subjects?semester=…   → subjects in a semester + create/edit/archive
/admin/academics/subjects/[id]/modules → modules for a subject + create/reorder/edit/archive
```
(Exact URL shapes are a design detail; the key is **controlled selectors**, not
free-text typing — reuse `AcademicCascade`.)

> Note on branches: branches are currently **global** (not per-scheme); a
> `semester` ties a `(scheme, branch)` pair. Keep branches global (matches VTU
> reality and existing data) — the pairing happens at the semester level.

### Operations & validation (all admin-only)
| Op | Validation (mostly already DB-enforced) |
| --- | --- |
| Create/edit scheme | `name` unique (`schemes_name_unique`), `year` 2000–2100 |
| Archive scheme | set `is_active=false`; block hard delete (FK RESTRICT) |
| Create/edit branch | `code` unique + `^[A-Z0-9]{2,10}$`; `name` required |
| Archive branch | `is_active=false` |
| Create semester | `number` within widened range; unique per (scheme,branch); parents active |
| Archive semester | `is_active=false` (new) |
| Create/edit subject | `name` unique per semester; `code` unique per semester if set; parents active; credits 0–30 |
| Archive subject | `is_active=false` (existing) |
| Create/reorder module | `number` > 0, unique per subject; reorder = swap `number`s; parent subject active |
| Edit/archive module | `is_active=false` (new) |

### Guard rails (RECOMMENDED)
- **Admin-only mutation** enforced at **two layers**: server action
  `requireAdmin()` + **new RLS INSERT/UPDATE policies gated on `is_admin()`**
  (mirroring `document_sources`). Today academic tables have *no* write
  policies; this initiative adds them, scoped to admins only.
- **Reject archiving a parent with active children** in the UI/core (friendly
  message) even though FK RESTRICT already blocks hard delete. Prefer
  "archive cascades to a warning," not silent orphaning.
- **No hard delete** exposed in UI for anything referenced by content/student
  rows. A "delete" affordance, if any, is only for **empty, never-referenced**
  drafts (parallel to IQ "delete drafts only").
- Reuse existing error vocabulary style (`ADMIN_MESSAGES`).

### Data/feature layout (RECOMMENDED, matches repo conventions)
- `src/lib/data/academic.ts` → add admin writers
  (`createScheme`, `updateScheme`, `archiveScheme`, … `reorderModules`).
- `src/features/admin/academics/` → framework-free `core.ts` (validation +
  DB calls) + `schemas.ts` (Zod) + `actions.ts` (`"use server"`,
  `requireAdmin`).
- `src/components/admin/academics/*` → list/form/reorder UIs reusing
  `AcademicCascade`, `NativeSelect`.

---

## 8. UNIFIED STUDY MATERIALS DESIGN (RECOMMENDED)

**Goal:** make Resources + Important Questions + Answers feel like *one* study
area organized by academic context — **UNIFIED UX + SHARED ACADEMIC CONTEXT,
separate domain tables** (explicit non-goal: no giant generic content table).

**Leverage what exists:** `/exam-prep` already renders all three per
subject/module. The unified experience is largely a **navigation + presentation
consolidation** on top of the existing domain tables and student views — not a
data-model change.

### Conceptual model
```
Study Materials
  → Subject (from the student's authorized tree)
    → Module
      ├── Resources            (student_documents view)
      ├── Important Questions   (student_important_questions view)
      └── Answers               (generated_answers, own rows)
```

### Recommended UX (no route renames yet)
- Introduce a **Study Materials landing** concept that lists the student's
  subjects and, on drill-in, shows a **tabbed/segmented module view** with the
  three content types — reusing `buildAcademicHref` so every card deep-links
  with `?subject=&module=`.
- Two safe options for *where* it lives (decide at review):
  - **(A) Minimal, reversible:** keep routes as-is; add a "Study Materials"
    grouping in nav that points at existing pages with shared context, and
    enrich `/exam-prep` (or `/student-corner`) to present the three tabs. No
    route/redirect risk.
  - **(B) New shell route** `/study` that composes the three existing student
    data layers behind one page (server component; parallel independent reads;
    each degrades independently). Old routes remain and redirect/coexist.
- **Do NOT rename `/student-corner` yet.** See §9 for the redirect strategy if
  a rename is later approved.

### Data (RECOMMENDED — reuse, do not merge)
- Read via the existing student views + `generated_answers` own-rows.
- A thin `src/features/study-materials/core.ts` orchestrator (modeled on
  `exam-prep/core.ts`) can assemble the per-module DTO from the three sources
  in parallel. No new tables.

---

## 9. STUDENT EXPERIENCE & THE STUDENT-CORNER RENAME (RECOMMENDED / DEFERRED)

- Workflow: Study Materials → subject → module → {Resources | Important
  Questions | Answers}, all context-preserving via canonical `?subject=&module=`.
- **Rename question:** "Student Corner" → "Study Materials" is reasonable
  *nomenclature*, but **DEFER the route rename.** If approved later, the safe
  strategy:
  1. Add the new route (`/study-materials` or `/study`) as the canonical page.
  2. Keep `/student-corner` as a **permanent redirect** (307/permanent) to the
     new route, preserving query string (so Phase 17 deep links and any
     bookmarks keep working).
  3. Update `nav-links.ts` label/`href` and `CONTEXT_ROUTES.studentCorner` in
     lockstep, plus `studentCornerHref()`.
  4. Update breadcrumbs + tests.
- Until then: preserve `/student-corner`, its deep links, and
  `studentCornerHref`.

---

## 10. MIGRATION / BACKWARD-COMPATIBILITY PLAN

### What data exists and how it is affected
| Data | Table | Impact of this initiative |
| --- | --- | --- |
| Schemes/branches/semesters/subjects/modules | catalog | **In place**; add columns (`is_active`, `credits`), widen a CHECK. No row rewrites. |
| Student profiles | `profiles` | Unchanged (FKs already RESTRICT). |
| Results | `academic_results*` | **Untouched** (keeps `semester_number` integer; see §3). |
| Resources | `document_sources` | Unchanged; already canonical. |
| Important Questions | `important_questions*` | Unchanged; already canonical. |
| Answers / Saved | `generated_answers`, `saved_answers` | Unchanged. |
| Planner/Performance/Readiness/Progress | derived / `study_progress` | Unchanged. |
| Support requests | `support_requests` | Unchanged. |
| AI context | built from resolved rows | Unchanged. |

### Migration strategy (REQUIRES MIGRATION — but small & forward-only)
1. **One additive migration** (`2026xxxx_academic_catalog.sql`):
   `ALTER TABLE … ADD COLUMN is_active …` (semesters, modules; default true so
   all existing rows stay visible), `ADD COLUMN credits` (subjects), widen
   `semesters_number_valid`, add admin **RLS write policies + grants** on the
   five catalog tables, tighten semesters/modules SELECT to `using (is_active)`.
2. **No data destruction, no re-keying, no orphaning.** Defaults keep every
   existing row active and visible.
3. **Deep-link / URL compatibility:** unchanged — `?subject=&module=` still
   resolve against the (now archive-aware) authorized tree. Archived
   subjects/modules simply drop out of the tree, so a stale deep link falls
   back safely (subject→null or module→null), exactly as Phase 17 already does.
4. **Backfill (optional, DEFERRED):** populate `subjects.credits` for the
   seeded 2022 subjects in a later seed migration; null is safe meanwhile.
5. **No second hierarchy created.** Everything reuses existing tables.

---

## 11. RLS / SECURITY PLAN (RECOMMENDED)

| Requirement | Mechanism |
| --- | --- |
| Admin-only academic mutation | New RLS INSERT/UPDATE policies `using/with check (public.is_admin())` on schemes/branches/semesters/subjects/modules + matching column grants; server actions also `requireAdmin()`. |
| Students read only active/authorized entities | Existing active-only policies + new `is_active` filters on semesters/modules; student views already scope to own scheme/branch/semester. |
| FK integrity | Existing composite FKs (unchanged) enforce all parent/child relationships and `id∈parent` proofs. |
| No cross-user access | Student content tables keep own-rows RLS; catalog is read-only reference for students. |
| No entitlement / premium bypass | `document_sources.resource_access` + `has_plus_entitlement()` in `student_documents` view **unchanged**; do not touch monetization. |
| No signed-URL bypass | `get_student_document_key()` (SECURITY DEFINER, re-checks scope + entitlement) **unchanged**; keys never leave the server. |
| Arbitrary academic ids rejected | URL ids resolved against the authorized tree only (Phase 17); admin writes constrained by FK + admin RLS. |
| Malformed deep-link params | `parseAcademicContext` UUID-validates and drops bad values; unchanged. |
| Archived entities handled safely | New `is_active` filters hide them from students; history reads use own-row RLS, not the catalog, so they never break. |
| Admin notes / storage keys / private data never exposed to AI | AI context built from safe resolved fields only; unchanged. |

**Two-layer rule (reaffirmed):** authorization is server + RLS; URL/query
params are context only.

---

## 12. IMPACT ON EXISTING FEATURES

| Feature | Impact | Action |
| --- | --- | --- |
| Onboarding / Profile cascade | Must hide archived semesters (new) | Filter `is_active` in `listSemesters` reads / policies |
| Admin document upload cascade | Selectors should not offer archived entities | Filter in admin reads |
| Ask AI / Quiz / Assistant | None (resolve from authorized tree) | Verify archived subject/module rejected gracefully |
| Answers library | None | — |
| Student Corner / Important Questions | Archived catalog rows drop out | Verify views + reads filter active |
| Exam Prep | Basis for unified UX | Optionally extend; no breaking change |
| Study Planner / Performance / Progress / Readiness | Derived; none direct | Verify archived-module history still renders |
| Results (SGPA/CGPA) | **None — do not touch** | Regression-test unchanged |
| Support resource requests | None (captured ids remain valid via RESTRICT) | — |
| Monetization / Advertising / Auth / Dashboard | **None — non-goals** | Do not change |
| Deep links (Phase 17) | Compatible; archived → safe fallback | Regression-test |

---

## 13. IMPLEMENTATION PHASE PLAN (RECOMMENDED — small, safe, ordered)

Each stage is independently shippable and reversible; do not start until this
report is approved.

1. **Catalog schema delta** — additive migration (`is_active` on
   semesters/modules, `credits` on subjects, widen semester CHECK, admin RLS
   write policies/grants, active-only SELECT on semesters/modules). Update
   `src/types/database.ts` + `src/types/academic.ts`. Extend `db:test`.
2. **Academic data-layer writers** — `src/lib/data/academic.ts` admin
   create/update/archive/reorder functions + active-only read filters.
3. **`/admin/academics` UI** — feature core/schemas/actions + components;
   controlled cascade selectors; validation + friendly errors.
4. **Student academic-context hardening** — ensure archived
   semesters/modules/subjects are excluded from every student read and the
   authorized tree; deep-link fallbacks verified.
5. **Resources integration** — confirm `document_sources` selectors use the
   catalog admin cascade; no data change (already canonical).
6. **Important Questions integration** — same confirmation; keep manual + AI
   workflows intact.
7. **Answers integration** — confirm answers resolve subject/module from the
   (archive-aware) authorized tree.
8. **Unified Study Materials UX** — Option A or B from §8 (reuse
   `/exam-prep` orchestration pattern); shared context navigation; no table
   merge.
9. **Deep-link compatibility** — verify/adjust `CONTEXT_ROUTES` + hrefs;
   add redirects only if a route is renamed (kept DEFERRED).
10. **Regression + security testing** — full `npm test`, `db:test`, deep-link,
    entitlement, signed-URL, results-calculation suites.

---

## 14. TEST PLAN

Add to the existing offline harnesses (`npm run db:test` = PGlite migrations +
RLS; feature `*.test.ts(x)` via tsx; `scripts/qa-smoke.mjs`).

- **DB constraints:** new `is_active` defaults; widened semester CHECK; subject
  `credits` bounds; all existing unique/composite-FK constraints still enforced.
- **RLS:** admin CAN insert/update catalog; **student/anon CANNOT**; students
  read only active rows; two-user isolation.
- **Admin CRUD:** create/edit/archive each entity; duplicate name/code
  rejection; invalid semester number; duplicate module number; invalid/archived
  parent rejection; reorder correctness.
- **Archive behavior:** archived entity hidden from student reads/tree/views;
  history over an archived module still renders for its owner; FK RESTRICT
  blocks hard delete of referenced rows.
- **Student read:** `student_documents` / `student_important_questions` exclude
  archived-scope rows; scope pinned from profile.
- **Hierarchy validation:** module∈subject, subject∈semester, semester∈
  (scheme,branch) all still proven.
- **Content relationships:** resource/IQ/answer academic FKs intact.
- **Premium/CORE + signed URLs:** `has_plus_entitlement()` gating and
  `get_student_document_key()` unchanged and passing (no bypass).
- **Deep links:** valid `?subject=&module=` resolve; archived/invalid fall back
  safely; malformed rejected.
- **Results calculations:** SGPA/CGPA/percentage suites unchanged (registry
  untouched).
- **Planner/exam-prep/performance/readiness:** compatibility with archived
  entities.
- **AI academic context:** context built from safe fields only; no admin
  notes/keys leak.
- **Full regression:** `npm test`, `typecheck`, `lint`, build, qa-smoke.

---

## 15. RISKS / OPEN QUESTIONS

1. **Phase number collision** — "Phase 31" is already used. Confirm this is
   Phase 32 (or another free number).
2. **Tightening semesters/modules SELECT to `is_active`** could hide rows some
   read path assumed always visible. Mitigation: audit all reads in Stage 1;
   default `true` so nothing is hidden until an admin archives.
3. **Where should the unified UX live** — enrich `/exam-prep` / `/student-corner`
   (Option A, safest) vs a new `/study` shell (Option B)? Needs a product call.
4. **Student-Corner rename** — do we rename to "Study Materials" now (label
   only), later (route + redirect), or never? Defaulting to DEFER.
5. **Subject credits source** — catalog `credits` is reference metadata,
   distinct from the student-entered `academic_result_subjects.credits`.
   Confirm we keep them separate (recommended) and do not cross-wire.
6. **Branch/scheme relationship** — branches are global; only semesters pair
   scheme+branch. Confirm we keep branches global (recommended; matches data).
7. **`academic_results.semester_number`** — confirm we deliberately keep it a
   free integer (not an FK) to decouple private records from catalog churn.
8. **Reorder concurrency** — reordering modules mutates `number` (unique per
   subject); need a transactional/temp-offset strategy to avoid transient
   unique-violations. Handle in Stage 2.

---

## 16. WHAT MUST NOT BE CHANGED

- **Do not** create a second/competing academic hierarchy or duplicate academic
  tables — extend the existing five tables in place.
- **Do not** merge Resources / Important Questions / Answers into one generic
  content table.
- **Do not** replace or database-drive the SGPA/CGPA/percentage rules
  (`src/features/results/schemes.ts`), and **do not** convert
  `academic_results.semester_number` into an FK.
- **Do not** touch monetization/entitlements (`resource_access`,
  `has_plus_entitlement()`), advertising, authentication, or redesign the
  dashboard.
- **Do not** weaken RLS, the student definer-views, or `get_student_document_key`
  signed-URL protection; **no** entitlement/premium/signed-URL bypass.
- **Do not** hard-delete academic rows that student/content data can reference
  (keep FK RESTRICT + archive-over-delete).
- **Do not** rename `/student-corner` (or any Phase 17 route) in this pass;
  preserve existing URLs and deep links.
- **Do not** scrape or auto-import external VTU data.
- **Do not** implement anything until this report is reviewed and approved.
```
