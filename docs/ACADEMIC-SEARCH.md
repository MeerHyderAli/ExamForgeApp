# Academic Search & Discovery

Phase 40 added a protected `/search` experience for deterministic academic discovery across the existing student-visible ecosystem. Phase 41 turns it into a connected discovery workflow by adding contextual entry points and result-continuity affordances while reusing the same Phase 40 server-side search engine.

> Search is deterministic metadata/text matching. It is not semantic or AI-powered.

## Purpose

Academic Search helps an onboarded student find existing ExamForge academic content without creating another resource model. Search results always link back into existing canonical routes:

- Subjects → `/subjects/[subjectId]`
- Student Corner resources → `/student-corner?...`
- PYQs → `/pyqs?...`
- Important Questions → `/important-questions?...`
- Answers → `/answers/[id]`

The intended Phase 41 flow is: student context page → `/search` → canonical resource → Subject Hub / Exam Prep / Study Plan / related resource, without introducing duplicate route aliases or a second resource hierarchy.

## Discoverability and cross-feature entry points

`/search` remains in the authenticated app navigation as a desktop/secondary entry. It is intentionally not added to the mobile bottom tab bar; mobile users can still reach it through the existing header page-search dialog because `/search` is part of `APP_NAV_LINKS`.

Phase 41 contextual entry points:

- My Semester: "Search your semester" → `/search` (profile-derived current semester remains authoritative).
- Subject Hub: "Search this subject" → `/search?subject=<subjectId>[&module=<moduleId>]` from the already-validated hub context.
- Student Corner: "Search academic resources" → note/resource-scoped search while preserving validated subject/module context when selected.
- PYQs: "Search PYQs" → `/search?type=pyq` with valid year/session UI filters when present; branch/scheme/semester are not carried because search uses the student's profile scope.
- Important Questions: "Search questions" → `/search?type=important-question` with validated subject/module context.
- Answers: "Search your answers" → `/search?type=answer` with the library's applied subject/module context.
- Exam Prep: selected-subject workspace card → `/search?subject=...&module=...` from the validated Exam Prep selection.
- Study Plan: scoped plan and tasks expose "Find resources" links only when a task/scope has canonical subject ids; text-only tasks do not invent filters.

These are links only. They do not authorize data access; `/search` revalidates every subject/module parameter against the current student's profile-scoped tree.

## Supported resource types

The typed result model is:

```ts
type AcademicSearchResultType =
  | "subject"
  | "note"
  | "pyq"
  | "important-question"
  | "answer";
```

### Subjects

Search fields:

- subject name
- subject code

Returned metadata:

- subject id, name, code
- credits when available
- semester/branch context from the authenticated profile

### Notes / Student Corner resources

Search reads only the `student_documents` projection. The view and request scope keep rows student-visible and entitlement-aware.

Search fields:

- title
- description
- student-visible source label/name
- subject name/code when available
- module number/name when available
- safe document type and exam metadata when present

Never returned:

- storage keys
- R2 paths
- admin notes
- source URLs
- unpublished/private/archived metadata
- extraction internals

### PYQs

Search reads published `student_pyq_files` metadata only.

Search fields:

- collection title
- file title/display filename
- exam year/session
- subject name/code when classified
- safe source/description metadata

Raw PDF contents and extracted PYQ questions are not searched in Phase 40.

### Important Questions

Search reads only `student_important_questions`.

Search fields:

- question text
- marks
- priority label
- subject/module labels from the authorized tree

No admin/source/generation/confidence/evidence metadata exists in the returned DTO.

### Answers

Search reads only the authenticated student's own `generated_answers` rows, constrained to active current-semester subjects.

Search fields:

- stored question text
- marks/mode metadata
- subject/module labels from the authorized tree

Search results link to the existing `/answers/[id]` detail route. Other users' answers are never queried or returned.

## Academic scope

`/search` requires `requireOnboardedUser()`.

The authoritative academic scope is taken only from the server-loaded profile:

- `scheme_id`
- `branch_id`
- `semester_id`

The route does not trust `scheme`, `branch`, or `semester` query parameters. Subject/module filters are resolved against the already-authorized active subject tree for the profile semester. Invalid, malformed, inactive or foreign subject filters produce a safe empty/invalid-filter state rather than broadening the search. A stale or cross-subject module under a valid subject is discarded while keeping the valid subject context; a module without a valid subject is rejected instead of widening to semester scope.

## URL state and filters

Supported query parameters:

- `q` — search query
- `type` — `all`, `subject`, `note`, `pyq`, `important-question`, `answer`
- `subject` — current-semester subject UUID
- `module` — module UUID belonging to the selected subject
- `year` — PYQ exam year only
- `session` — PYQ session only
- `page`
- `pageSize`

`year` and `session` remain the canonical serialized names because they match the existing PYQ route vocabulary. `examYear` and `examSession` are accepted as inbound aliases for compatibility but generated links serialize back to `year`/`session`.

Type aliases such as `notes`, `pyqs`, `important_questions`, and `answers` normalize to the canonical type values.

Exam year/session filters apply only to PYQ-compatible searches (`type=pyq` or `type=all`). If a non-PYQ type such as `note`, `important-question`, or `answer` is selected, PYQ-only year/session params are cleared/ignored in parsed state and omitted from generated links. Clearing a subject clears the module. Clearing a module preserves the subject. Generated links preserve only supported, valid parameters; malformed values normalize safely and never become authorization.

Module filters apply only to resource types with module context; PYQs and subject results are not fabricated as module-level data.

## Normalization

Reusable server utility: `src/features/search/normalize.ts`.

Normalization performs:

- trim
- Unicode NFKD normalization
- combining-mark removal
- deterministic lowercase
- control-character removal
- punctuation-to-space handling
- repeated whitespace collapse

Query bounds:

- minimum normalized length: 2 characters
- maximum normalized length: 100 characters

Empty, punctuation-only, one-character, and oversized queries return safe no-query/invalid-query states. User text never becomes raw SQL.

## Matching and ranking

Ranking is deterministic and explainable:

1. exact normalized field match — score 400
2. prefix match — score 300
3. token/word containment — score 200
4. substring containment — score 100
5. no match — excluded

Ties are deterministic:

1. score descending
2. resource type order: Subject, Resource, PYQ, Important Question, Answer
3. canonical subject/module ordering where available
4. created timestamp where appropriate
5. title
6. stable id

This is not AI relevance, semantic relevance, fuzzy matching, typo tolerance, stemming or personalization.

## Pagination

Pagination is server-side and bounded.

- default page size: 20
- maximum page size: 50
- maximum accepted page: 10
- maximum candidate window per domain: `page * pageSize + 1`, capped at 501

The UI reports a bounded-window match count and `hasMore`. It intentionally avoids a database-wide `COUNT(*)` for search results.

## Security model

The search service is server-only and uses the normal authenticated Supabase client. It does not use service-role access.

Controls:

- authenticated-only protected route
- onboarded-profile requirement
- profile-derived scheme/branch/semester scope
- active subject/module tree validation
- student-safe views for documents/PYQs/IQs
- owner-only answer query by `user_id`
- current-semester active subject restriction for answers
- defensive result-side scope filtering
- no raw storage paths, signed URLs, checksums, extraction internals, admin notes, provider secrets or other-user data in result DTOs

## Result continuity and empty states

Result cards show the resource type, title, subject, module where applicable, semester/year/session when useful, and Plus text for premium resources. The primary action always opens the canonical resource destination. When a result has subject context, secondary actions may link to the Subject Hub and Exam Prep using the existing contextual deep-linking helpers; these links never replace the canonical primary destination.

When a valid server-validated subject/module context is active, the search page displays it explicitly and offers:

- View subject
- Clear module (only when a valid module is active)
- Clear subject (also clears module)

No context banner is rendered from untrusted raw query text alone.

Empty-state behavior:

- no query: explains searchable domains and offers a subject-browsing path;
- no results: shows the query/active filters, a clear-filters action, and browse alternatives;
- subject/module-scoped no results: offers Subject Hub and subject-only search paths;
- PYQ-filtered no results: offers removal of year/session and `/pyqs` browsing;
- invalid query/filter/error: generic, safe copy only; no database/provider internals.

## Accessibility / responsive notes

The Phase 41 changes remain semantic links/buttons/forms — no clickable `div`s. Search controls are labelled, helper text is associated with fields, result links have meaningful labels, pagination remains keyboard-usable, selected navigation uses text/ARIA in addition to colour, and mobile layouts use wrapping/flex/grid patterns to avoid horizontal overflow. These are code-level/static assertions; real screen-reader/device/browser testing must be reported separately if performed.

## Entitlement behavior

Search itself is CORE/free.

Resource visibility still comes from existing entitlement behavior. Search reads only what the current user can already see through `student_documents`; it does not unlock premium files, signed URLs or storage keys. If a visible result has `resource_access = PREMIUM`, the UI may label it as Plus, but the existing Student Corner resource action still enforces access and presigning rules.

## Performance decisions

The browser never fans out across domains. `/search` uses a server-side composition service under `src/features/search/`.

Per request:

- load the profile once through the route guard
- load the current active subject tree once
- validate filters against that tree
- query only requested/compatible domains
- query each domain with bounded row windows
- merge/rank/paginate server-side

No PDF download, PYQ extraction, OCR, AI call, queue, cron, embeddings, vector index or external search service is used.

## Database / indexing

No Phase 40 migration or speculative index was added.

Reasoning:

- the first implementation is bounded, profile-scoped and metadata-only;
- existing views/tables already expose safe student metadata;
- broad indexing should be based on real production measurements.

Future full-text or targeted indexes can be considered after observing real data volume and query patterns. Phase 40 deliberately does not add `pg_trgm`, `pgvector`, embeddings, or vector search infrastructure.

## Limitations

Deferred intentionally:

- semantic search
- embeddings/vector search
- typo tolerance/fuzzy matching
- search analytics
- question-level PYQ search
- raw PDF/OCR text search
- extracted PYQ question search
- admin search
- public/global search
- personalized ranking
- recent-search history
- saved searches
