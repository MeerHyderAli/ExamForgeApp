# Academic Catalog — Safe Delete design (Part B)

Archive/restore remains the PRIMARY action. Delete is an additional, deliberate,
dependency-aware action for genuinely disposable catalog rows. This document
records the real foreign-key dependency inventory (read from the migrations),
the delete policy per entity, and the two-layer authorization model.

## 1. Real FK dependency inventory (from `supabase/migrations/`)

Every dependent below references a catalog row with `ON DELETE RESTRICT`
(Postgres blocks the delete while any dependent row exists) **except** the one
noted cascade. "Protected" = historical student data or admin content that must
never be silently destroyed to satisfy a catalog delete.

| Catalog entity | Dependent table.column | On delete | Protected? |
|---|---|---|---|
| **scheme** | `semesters.scheme_id` | RESTRICT | structural (child catalog) |
| | `subjects.scheme_id` | RESTRICT | structural (child catalog) |
| | `profiles.scheme_id` | RESTRICT | **yes** (a student selected it) |
| | `document_sources.scheme_id` | RESTRICT | **yes** (admin content) |
| | `important_question_generations.scheme_id` | RESTRICT | **yes** (content/audit) |
| | `important_questions.scheme_id` | RESTRICT | **yes** (admin content) |
| | `academic_results.scheme_id` | RESTRICT | **yes** (student results) |
| | `support_requests.scheme_id` | RESTRICT | **yes** (student history) |
| **branch** | `semesters.branch_id` | RESTRICT | structural (child catalog) |
| | `subjects.branch_id` | RESTRICT | structural (child catalog) |
| | `profiles.branch_id` | RESTRICT | **yes** |
| | `document_sources.branch_id` | RESTRICT | **yes** |
| | `important_question_generations.branch_id` | RESTRICT | **yes** |
| | `important_questions.branch_id` | RESTRICT | **yes** |
| | `support_requests.branch_id` | RESTRICT | **yes** |
| **semester** | `subjects.semester_id` | RESTRICT | structural (child catalog) |
| | `profiles.semester_id` | RESTRICT | **yes** |
| | `document_sources.semester_id` | RESTRICT | **yes** |
| | `important_question_generations.semester_id` | RESTRICT | **yes** |
| | `important_questions.semester_id` | RESTRICT | **yes** |
| | `support_requests.semester_id` | RESTRICT | **yes** |
| **subject** | `modules.subject_id` | RESTRICT | structural (child catalog) |
| | `generated_answers.subject_id` | RESTRICT | **yes** (student AI history) |
| | `quizzes.subject_id` | RESTRICT | **yes** (student quiz history) |
| | `study_progress.subject_id` | RESTRICT | **yes** (student progress) |
| | `document_sources.subject_id` | RESTRICT | **yes** |
| | `important_question_generations.subject_id` | RESTRICT | **yes** |
| | `important_questions.subject_id` | RESTRICT | **yes** |
| | `support_requests.subject_id` | RESTRICT | **yes** |
| **module** | `generated_answers.module_id` | RESTRICT | **yes** |
| | `quizzes.module_id` | RESTRICT | **yes** |
| | `study_progress.module_id` | RESTRICT | **yes** |
| | `document_sources.module_id` | RESTRICT | **yes** |
| | `important_questions.module_id` | RESTRICT | **yes** |
| | `support_requests.module_id` | RESTRICT | **yes** |

Notes:
- `quiz_attempts` / `saved_answers` / `academic_result_subjects` have **no**
  catalog FK; they hang off `quizzes` / `generated_answers` / `academic_results`
  respectively (those cascade from their own parent, not from the catalog), so
  they never need a direct catalog dependency check.
- `academic_results.semester_number` is a plain integer, intentionally NOT an
  FK (per standing constraint) — deleting a semester never touches it.
- `modules.subject_id` is RESTRICT (a subject with modules is blocked until the
  modules themselves are gone). Modules are the only leaf; a module has only
  protected dependents.

## 2. Delete policy per entity

An entity is **safe to delete** only when it has ZERO dependents in every
"protected" table above AND zero child catalog rows. Otherwise the delete is
**blocked** and the admin is told to archive instead (archive is always
offered and is the default).

- **Module** — deletable only when no generated_answers / quizzes /
  study_progress / document_sources / important_questions / support_requests
  reference it. (A module is a leaf; there is no catalog child.)
- **Subject** — deletable only when it has no modules AND no direct protected
  dependents. (Because modules are RESTRICT, "has modules" already blocks it;
  we still report both so the admin knows what to clear.)
- **Semester** — deletable only when it has no subjects AND no protected
  dependents.
- **Branch** — deletable only when it has no semesters, no subjects, and no
  protected dependents.
- **Scheme** — deletable only when it has no semesters, no subjects, and no
  protected dependents.

This is enforced in THREE places (defence in depth):
1. Application: a typed dependency-count function returns real DB counts; the
   action refuses to call delete when any count > 0.
2. Database function: `public.delete_academic_entity(kind, id)` re-counts every
   dependent inside one transaction and RAISES if any exist — so even a direct
   RPC call cannot bypass the checks.
3. Postgres FK `ON DELETE RESTRICT` — the ultimate backstop; a delete that
   somehow reached a referenced row still fails atomically.

No `ON DELETE CASCADE` is added anywhere. No historical/student/content row is
ever deleted to satisfy a catalog delete.

## 3. Authorization (two layers, unchanged model)

- Application: every delete server action calls `requireAdminActor()` first
  (the admin layout is not a security boundary) and validates the id is a UUID
  and the `kind` is one of the five known entities before doing anything.
- Database: a new admin-only DELETE RLS policy per catalog table
  (`using (public.is_admin())`), plus the dependency-checking
  `delete_academic_entity()` function which is `SECURITY INVOKER` (runs as the
  caller, so RLS still applies) with `set search_path = ''`. Students have NO
  delete policy and cannot delete anything.

## 4. Dependency counting

`public.academic_entity_dependents(p_kind text, p_id uuid)` returns a typed row
of named counts (child catalog + each protected table). It is `SECURITY DEFINER`
with `set search_path = ''` **only** so the count is complete regardless of the
admin's per-row RLS on some dependent tables (e.g. other students'
generated_answers) — it returns COUNTS ONLY, never any row data, and begins by
raising unless `public.is_admin()`. This is the single source of truth for the
"why is this blocked" UI; counts are never hardcoded.

## 5. UI (extends `/admin/academics`, no redesign)

Each row keeps its existing Archive/Restore control as the primary action. A
secondary, visually de-emphasised "Delete…" opens a deliberate confirm dialog
that first shows the live dependency counts:
- zero dependents → explicit typed confirmation → delete;
- any dependents → delete is disabled with a clear "Archive instead" message
  listing the real counts.
