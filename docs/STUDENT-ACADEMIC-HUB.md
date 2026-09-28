# Student Academic Resource Hub

Phase 38 adds a subject-context academic hub that composes existing student domains without creating a new academic hierarchy or merging domain tables.

## Route

- `/subjects/[subjectId]`
- Optional module context: `/subjects/[subjectId]?module=<module-id>`

The route is a gateway only. It does not replace `/student-corner`, `/pyqs`, `/important-questions`, `/answers`, `/exam-prep`, or `/study-plan`.

## Validation

The route parameter is never trusted by itself.

Server flow:

1. Require an authenticated, onboarded profile.
2. Load the student profile's semester subject tree with modules.
3. Keep only active subjects that match the profile's scheme, branch, and semester.
4. Resolve `[subjectId]` against that authorised tree.
5. Resolve optional `?module=` only if the module belongs to the resolved subject and is active.
6. Fall back safely with `notFound()` for malformed or unauthorised subject routes; invalid modules are dropped to subject scope.

Existing destination routes still use canonical query parameters:

- `subject`
- `module`

## Resource summary composition

`src/features/subjects/resource-summary.ts` provides the reusable server-side summary layer.

It composes existing domains using bounded, RLS-aware reads:

- Student Corner resources via `student_documents`
- PYQ papers via `student_pyq_files` / existing PYQ count helper
- Important Questions via `student_important_questions`
- Answers via the caller's own `generated_answers`
- Study Plan via the existing deterministic planner/progress overlay
- Exam Prep through contextual navigation only

No browser-side fan-out requests are used for the six cards. The hub page computes the summary server-side and passes only safe counts, labels, and links to the UI.

## Count semantics

Counts are visibility-aware and never use admin tables directly in the UI payload.

- Student Corner resources: published, student-visible, entitled rows from `student_documents`; subject scope includes semester-wide resources, module scope uses exact `module_id`.
- PYQs: published/student-visible papers only; PYQs remain subject-level because the PYQ domain does not support `module_id`.
- Important Questions: published/student-visible rows; module scope is used when selected.
- Answers: only the authenticated student's own answer-library rows; module scope is used when selected.
- Study Plan: existing deterministic study tasks filtered by the validated subject/module context; no new tasks are created.
- Exam Prep: available as a link into the existing workspace; the hub does not duplicate the Exam Prep UI.

Empty states avoid fake zero-as-content copy. For example, the UI says no published PYQs are currently available rather than presenting an unexplained “0 papers” badge.

## Module behavior

Module filtering is used only where the underlying domain already supports it.

- Student Corner resources: module-supported.
- Important Questions: module-supported.
- Answers: module-supported.
- Study Plan: module-supported through the existing planner scope rules.
- PYQs: not module-supported; the card explicitly stays subject-level when a module is selected.
- Exam Prep: link preserves subject/module so the existing workspace validates and applies the context.

Unsupported module relationships are not fabricated.

## Entitlement behavior

Phase 38 does not change monetization or entitlement decisions.

Student Corner resource counts use the existing entitlement-gated `student_documents` view. Premium resource metadata remains protected. The hub can display existing premium-context copy, but it does not introduce new entitlement types or payment flows.

PYQs remain free/CORE according to the existing PYQ domain.

## Security and privacy

The hub does not expose:

- admin notes
- R2 storage keys
- internal storage paths
- checksums
- unpublished rows
- archived rows
- PYQ extraction metadata
- support/private data
- provider secrets

The UI payload consists of validated subject/module labels, safe counts, and contextual links.

## Non-goals

Phase 38 does not add AI, OCR, RAG, embeddings, semantic search, question prediction, new academic tables, duplicate resource tables, a `/study` route, payment changes, readiness/performance formula changes, or PYQ extraction changes.

---

## Phase 39: My Semester dashboard

Phase 39 adds `/my-semester`, a protected student-facing overview of the authenticated student's current academic scope.

### Route

- `/my-semester`
- Optional UI-only filter: `/my-semester?filter=notes|pyqs|important-questions|study-tasks`

The filter never changes academic authority. Scheme, branch and semester always come from the onboarded profile.

### Scope derivation

Server flow:

1. Require authenticated, onboarded profile.
2. Read the current profile academic scope: scheme, branch and semester.
3. Load the canonical semester subject tree once.
4. Keep only active subjects matching the profile's scheme, branch and semester.
5. Link every subject card to the Phase 38 subject hub: `/subjects/[subjectId]`.

`?scheme=`, `?branch=` and `?semester=` are not accepted as authority for the page.

### Subject ordering

Subjects stay in canonical academic catalog order from `listSubjectsWithModules()`:

- code order where available;
- then name order;
- modules by module number.

The page does not sort by weakness, performance, PYQ frequency, AI recommendation or any inferred priority.

### Resource count semantics

Counts are factual availability counts, not preparation scores.

- Notes/resources: visible rows from `student_documents`; subject-level counts include semester-wide rows consistently with the Phase 38 subject hub.
- PYQs: existing publication-aware PYQ subject facet counts; PYQs remain CORE/free.
- Important Questions: visible rows from `student_important_questions`.
- Answers: the authenticated student's own `generated_answers` for current semester subjects.
- Study tasks: existing deterministic Study Plan tasks grouped by subject; no task is created by visiting the page.

Coverage cards mean “subjects with at least one visible item in this category.” They do not mean “fully prepared.”

### Performance and readiness

`/my-semester` reuses existing engines only:

- Performance comes from `getStudentPerformanceAnalytics()`.
- Readiness comes from the existing readiness engine's pure `computeExamReadiness()` over the same performance/trend DTO.

No performance formula, readiness formula, quiz scoring rule or study-plan priority rule is changed.

### Entitlement behavior

Entitlements are unchanged. Premium resource metadata remains protected by `student_documents`; the dashboard sees only resources visible to the current user. PYQs remain CORE/free.

### Dashboard integration

`/dashboard` includes a compact “My Semester” gateway card showing current semester/branch labels and active subject count. It links to `/my-semester` and does not duplicate the full semester dashboard.

### Security model

The My Semester payload contains safe labels, counts and subject hub links only. It does not include admin notes, storage keys, R2 paths, checksums, PYQ extraction internals, support data, provider secrets or other students' data.

### Performance model

The summary layer batches by domain:

- one canonical subject-tree load;
- one resource-count composition call;
- one Study Plan/progress overlay;
- one Performance/Readiness composition call.

It does not issue one resource query per subject, download PDFs, parse PYQs, run extraction, or invoke background workers.
