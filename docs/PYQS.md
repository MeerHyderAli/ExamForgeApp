# PYQ Collections, Discovery, Analytics, and Deterministic Question Extraction (Phases 33–36)

The Previous Year Question Paper (PYQ) feature is a dedicated domain. It remains separate from the Notes/Resources `document_sources` hierarchy and uses the existing canonical academic catalog only for optional classification.

## Architecture

Existing Notes/Resources keep their original structure:

```text
Scheme → Branch → Semester → Subject → Module → Resources/Notes
```

PYQs use this primary hierarchy:

```text
Branch → Exam Year → Exam Session → PYQ Collection → Individual Question Papers
```

Optional metadata may point to canonical `schemes`, `semesters`, and `subjects`, but uploaders should leave those fields `NULL` unless the match is confident. Phase 34 did not introduce a second academic catalog, did not move PYQs into `document_sources`, and did not make PYQs premium.

## Migration order

Apply migrations in order:

1. Existing migrations through `20260918000003_academic_catalog_delete.sql`.
2. `20260919000001_pyq_domain.sql` — PYQ tables, RLS, student-safe views, storage-key resolver, delete helpers.
3. `20260920000001_pyq_discovery_counts.sql` — additive Phase 34 counts RPC for the student library.
4. `20260921000001_pyq_analytics.sql` — additive Phase 35 factual PYQ coverage analytics RPCs.
5. `20260922000001_pyq_question_extraction.sql` — additive Phase 36 deterministic extraction jobs, extracted questions, verified-question view, and exact normalized question analytics.

## Database model

### `pyq_collections`

- `branch_id` references canonical `branches`.
- `exam_year` is constrained to `2000..2100`.
- `exam_session` is controlled: `jan`, `jun`, `jul`, `dec`, `other`.
- `publication_status`: `draft`, `published`, `archived`.
- Unique identity: `(branch_id, exam_year, exam_session)`.

### `pyq_files`

- Each file belongs to one collection.
- Stores private R2 metadata: `storage_provider`, `storage_key`, `mime_type`, `file_size`, `checksum`.
- Optional classification: `scheme_id`, `semester_id`, `subject_id`.
- Optional discovery metadata: `subject_code`, `source_name`, `description`.

Important constraints and indexes:

- `storage_key` must match the server-generated pattern `pyqs/{branchId}/{collectionId}/{uuid}.pdf`.
- `mime_type` is constrained to `application/pdf`.
- SHA-256 checksums must be 64 lowercase hex characters.
- Duplicate protection:
  - global unique `storage_key`;
  - unique `(collection_id, checksum)`;
  - unique `(collection_id, lower(original_filename))`.

## RLS and student-safe access

Base PYQ tables are admin-only under RLS. Students do not read raw `pyq_files`, so private `storage_key` and `checksum` never leave the server/browser boundary.

Student-facing access uses:

- `student_pyq_collections` security-definer view;
- `student_pyq_files` security-definer view;
- `get_student_pyq_file_key(uuid)` security-definer RPC;
- `get_student_pyq_filter_counts(...)` security-definer RPC.

The views/RPCs replicate the student row filters:

- authenticated user required;
- collection must be `published`;
- file must be `published`;
- branch must be active;
- optional scheme/semester/subject classification must still point to active catalog rows.

PYQs are CORE/free. Student visibility is all active published branch PYQs, not only the student's onboarded branch.

## Student discovery (`/pyqs`)

Phase 34 expands `/pyqs` into a library surface while preserving the Phase 33 route and security model.

Server-side filters:

- Branch;
- Exam Year;
- Exam Session;
- Collection;
- optional Scheme;
- optional Semester;
- optional Subject;
- optional Subject code.

URL state is stable and shareable, for example:

```text
/pyqs?branch=<branch-id>&year=2025&session=jan
/pyqs?branch=<branch-id>&year=2025&session=jan&scheme=<scheme-id>&semester=<semester-id>&subject=<subject-id>
/pyqs?branch=<branch-id>&paper=<file-id>
```

`January`, `June`, `July`, `December`, and `Other` query values are normalized to the stored simple session codes. Malformed UUIDs, out-of-range years, invalid sessions, cross-branch semesters/subjects, and unpublished collection deep links fail safely.

### Counts and facets

`get_student_pyq_filter_counts(...)` returns publication-aware counts for:

- branches;
- years;
- sessions;
- schemes;
- semesters;
- subjects.

Counts are fetched through one RPC rather than per-option queries. Academic facets omit unclassified files; branch/year/session facets still count published unclassified papers so those papers remain discoverable when optional academic filters are clear.

### Empty states

The student UI differentiates:

- no published PYQs for a branch;
- no papers for a selected exam year;
- no papers for a selected exam session;
- no papers after optional academic filters, with copy explaining that unclassified papers may exist under the same branch/year/session.

### Selected-paper context and related papers

`paper=<file-id>` selects a published file only if it is visible through the student view and matches the current filters. Related navigation is bounded and published-only, prioritizing:

1. same subject;
2. same semester + branch;
3. same branch + session + nearby years.

The related list is limited by `PYQ_RELATED_LIMIT` and never exposes storage keys.

### Pagination and performance bounds

- File results are paginated at 24 per page.
- Collection preview is bounded.
- Student discovery uses server-side filtering, not a full-library client payload.
- Contextual Student Corner / Exam Prep PYQ links use one counts RPC to decide whether subject, semester, branch, or plain `/pyqs` is the safest target.

## Admin workflow (`/admin/pyqs`)

Admins can:

- create Branch/Year/Session collections;
- preview ZIP imports;
- preview multi-PDF imports;
- import valid PDFs as draft `pyq_files`;
- optionally classify files using active canonical Scheme → Semester → Subject;
- publish/archive/restore collections;
- publish/archive/restore individual files;
- permanently delete files with R2 cleanup reporting;
- permanently delete collections only when no files depend on them.

Phase 34 adds quality visibility without blocking valid unclassified uploads:

- draft/published/archived collection counts;
- zero-file collection indicators;
- unclassified-file indicators;
- duplicate visible filename indicators within the selected collection;
- visible storage-key collision indicators;
- suspicious metadata indicators, including unusual subject-code/checksum/storage-key shape.

Absent optional classification is a warning/visibility signal, not a publication blocker.

## Upload workflow

Both upload modes create the same `pyq_files` rows.

### ZIP upload

```text
Admin uploads ZIP
→ ZIP parsed in memory
→ entries inspected
→ security limits enforced
→ valid PDFs extracted
→ PDF magic bytes validated
→ duplicate probes run
→ individual PDFs stored in private R2
→ pyq_files rows inserted as draft
→ storage cleanup attempted on DB insertion failure
```

The original ZIP is never stored-and-served to students.

### Multiple PDF upload

```text
Admin selects PDFs
→ each file validated independently
→ duplicate names/checksums detected
→ preview statuses returned
→ valid PDFs imported as draft
```

Invalid, duplicate, or unsupported files are not silently published.

## ZIP security

The ZIP parser rejects or flags:

- path traversal (`..` segments), including JSZip `unsafeOriginalName` values;
- absolute paths;
- Windows drive paths;
- excessive nesting depth;
- nested archives (`zip`, `rar`, `7z`, `tar`, `gz`, etc.);
- excessive file count;
- excessive compressed/extracted ratio;
- excessive extracted total size;
- malformed/corrupted ZIPs;
- duplicate names inside the archive;
- unsupported file types;
- executable/script/HTML/SVG files;
- `.pdf` files whose bytes do not start with `%PDF-`.

No uploaded filename is used as an R2 path. Storage keys are server-generated only:

```text
pyqs/{branchId}/{collectionId}/{uuid}.pdf
```

## Upload limits

Current server-side limits are defined in `src/features/pyqs/schemas.ts`:

- maximum ZIP upload size: 20 MB;
- maximum extracted total size: 60 MB;
- maximum file count: 60;
- maximum individual PDF size: 20 MB;
- maximum compression ratio: 20:1;
- maximum ZIP path nesting depth: 3 path segments.

If an archive exceeds a hard limit, it is rejected safely before import. No student publication occurs during import; imported files remain draft until an admin publishes them.

## R2 storage and signed URLs

PYQ PDFs use the existing private Cloudflare R2 abstraction (`getDocumentStorage()`). The bucket remains private.

Student flow:

```text
onboarded student action
→ published PYQ checked through student view
→ storage key resolved through get_student_pyq_file_key()
→ short-lived signed URL generated server-side
→ URL returned for preview/download
```

The browser never receives a raw storage key or permanent public URL.

## Optional academic classification

Classification is optional and never required during upload.

When set, the database trigger enforces:

- `semester_id` and `subject_id` cannot be set without `scheme_id`;
- `subject_id` cannot be set without `semester_id`;
- selected scheme must be active;
- selected semester must belong to the collection branch and selected scheme;
- selected subject must belong to the selected semester, selected scheme, and collection branch;
- archived catalog rows cannot be used for new/updated classification.

If classification is not known confidently, leave it null. `subject_code` may be stored as lightweight discovery metadata without asserting canonical subject identity.

## Integrations

- Student Corner links to `/pyqs` with subject/semester context only when publication-aware counts show contextual PYQs exist; otherwise it falls back safely to branch or `/pyqs`.
- Exam Prep uses the same safe contextual-link resolver.
- No `/study` route was added.
- Existing `/student-corner`, `/exam-prep`, `/pyqs`, and `/admin/pyqs` routes remain unchanged.

## Deletion rules

Archive is the default retirement path.

Permanent delete rules:

- Collections can be deleted only when `pyq_entity_dependents('collection', id)` returns no files.
- Files can be deleted through `delete_pyq_file(uuid)`, which returns the private storage key for server-side cleanup.
- If R2 cleanup fails after DB deletion, the action reports `storageCleanup: "failed"`; it does not falsely report a fully clean deletion.

## Phase 35 analytics model

Phase 35 adds a factual PYQ analytics layer. It answers preparation-coverage questions from the PYQs stored in ExamForge; it does **not** predict exam questions.

Additive migration:

- `20260921000001_pyq_analytics.sql`

New aggregate RPCs:

- `get_student_pyq_analytics(branch, scheme, semester, subject)` — authenticated, publication-aware, student-safe counts.
- `get_admin_pyq_analytics()` — database-admin-only coverage counts for `/admin/pyqs`.

Both return aggregate rows only: `facet`, `value`, `label`, `count`. They never return storage keys, checksums, uploaded-by metadata, private R2 paths, unpublished paper metadata to students, or any provider secret.

### Counting semantics

All Phase 35 student analytics count **published PYQ files under published collections only**. Draft and archived files/collections are excluded.

A paper is counted at most once per facet:

- one published file counts once toward its branch;
- once toward its exam year;
- once toward its exam session;
- once toward its year/session bucket;
- once toward its semester when `semester_id` is present;
- once toward its subject when `subject_id` is present.

Unclassified published papers remain valid and discoverable through branch/year/session analytics, but they are not attributed to a subject, semester, module, or topic.

`0 papers stored` means only that ExamForge has no matching **published stored PYQ**. It does not mean VTU did not conduct an exam.

### Coverage states

Coverage states describe how many stored published papers exist for a scope. They are not academic quality rankings.

Thresholds are centralized in `src/features/pyqs/analytics.ts`:

- `NO_DATA`: 0 published papers;
- `LIMITED`: 1–2 published papers;
- `PARTIAL`: 3–5 published papers;
- `GOOD`: 6+ published papers.

UI language should say `PYQ coverage: Good`, meaning the stored dataset has many papers for that scope. It must not say or imply that a question is likely, expected, or guaranteed.

### Subject insights

For a selected subject, Exam Prep can show:

- total published PYQ papers classified to that subject;
- available years;
- available sessions;
- oldest/latest stored paper year;
- year/session distribution;
- classified/unclassified counts for that filtered scope;
- a filtered `/pyqs` link when subject PYQs exist.

If no subject-classified PYQs exist, the UI says no published PYQs are currently available for that subject. It does not infer from filenames or unclassified papers.

### Study Plan integration

Study Plan may display contextual PYQ availability for a validated selected subject. This is informational only. Study-plan priority calculations are not changed by PYQ availability.

### Performance and Readiness

Performance and Readiness formulas are unchanged. Phase 35 does not mix PYQ counts into quiz scores, readiness scores, trends, SGPA/CGPA, or any student performance formula.

### Admin analytics

`/admin/pyqs` includes aggregate content-coverage information:

- total published papers;
- branch coverage;
- year/session distribution;
- classified vs unclassified published papers;
- semester and subject coverage where metadata exists;
- collection/file status counts through the admin RPC.

This is a content-quality tool only. It does not create student, college, or institution rankings.

### Module, question, and topic limitations

Phase 33/34 stores whole PYQ paper files. The current schema does **not** store:

- individual question text;
- extracted topics;
- PYQ `module_id` classification;
- question-level metadata.

Therefore Phase 35 intentionally does **not** implement:

- repeated-question analysis;
- topic analysis;
- module-level PYQ coverage counts;
- question-bank generation.

The UI states: `Module-level PYQ coverage is unavailable because stored PYQ files do not contain module-level classification.`

Question-level repetition analysis requires a future additive extraction/storage design. Filenames, titles, or subject codes must not be used as question text or topic evidence.

## Future AI/extraction extension point

The schema keeps file-level rows with stable IDs, checksums, optional catalog classification, source metadata, and publication lifecycle. Future phases can add separate extraction/OCR/question-frequency tables referencing `pyq_files` without changing the PYQ upload hierarchy.

Phases 33–35 do **not** perform AI extraction, OCR, scraping, RAG, answer generation, topic inference, repeated-question inference, or VTU data inference.

## Phase 36 — deterministic PDF question extraction

Phase 36 adds optional structured question records derived from uploaded PYQ PDFs:

```text
PYQ Collection → PYQ File → Extraction Job → Extracted Questions
```

The original uploaded PDF remains authoritative. Extracted question rows are derived metadata only and never replace, rewrite, or modify the original PDF/R2 object.

### Explicit no-AI policy

PYQ question extraction is deterministic only:

- no LLMs;
- no Gemini/Groq/OpenAI/OpenRouter calls;
- no embeddings;
- no vector database;
- no RAG;
- no AI topic classification;
- no AI question generation;
- no semantic similarity;
- no predictions.

If a value cannot be reliably derived from the source text, it is stored as `NULL`/unavailable or the job/question is marked `NEEDS_REVIEW`.

### New tables

#### `pyq_extraction_jobs`

One retryable state row per `pyq_files` row:

- `pyq_file_id` — source paper, unique per job row;
- `status` — `PENDING`, `PROCESSING`, `COMPLETED`, `FAILED`, `NEEDS_REVIEW`;
- `attempt_count`;
- `started_at`, `completed_at`, `created_at`, `updated_at`;
- `error_code`, `error_message` — safe labels only, not raw stack traces;
- `extractor_version` — currently `pyq-deterministic-v1`;
- `source_checksum` — SHA-256 of the source bytes processed during the attempt.

#### `pyq_questions`

Each extracted question is always linked back to one source file and one extraction job:

- `pyq_file_id` — required provenance; no detached question rows;
- `extraction_job_id`;
- `question_number` — integer when safely parsed;
- `question_label` — e.g. `1`, `Q2`, `4(a)`;
- `section` — clear headings such as `SECTION A`, `PART B`, `UNIT I` only;
- `question_text`;
- `marks` — optional, only when a supported pattern is present;
- `page_start`, `page_end` — PDF page provenance when available, otherwise `NULL`;
- `extraction_state` — `EXTRACTED`, `NEEDS_REVIEW`, `VERIFIED`;
- `extraction_confidence` — deterministic confidence marker from `0.00..1.00` for admin review, not an AI score;
- `source_text_hash` — SHA-256 of deterministic normalized question text.

Question rows intentionally do **not** include `module_id`, topics, predictions, semantic scores, or AI confidence. A section/unit in a paper is not mapped to a VTU module.

### Deterministic PDF text and parser behavior

The Phase 36 extraction action reuses the existing server-side deterministic PDF text reader in `src/lib/extraction/pdf.ts` (`unpdf`). It does not call the generic OCR/provider chain.

Pipeline:

```text
Admin action
→ admin guard
→ load pyq_files row
→ private storage download by server-side storage key
→ SHA-256 source checksum
→ native PDF text extraction with page separators
→ Unicode/whitespace normalization
→ conservative question boundary parsing
→ idempotent replacement of derived question rows
→ job status update
```

Supported question boundary patterns are intentionally conservative:

- `1. Question text`
- `1) Question text`
- `Q1. Question text`
- `Q1 Question text`
- `1(a) Question text`
- `1 (a) Question text`

Supported marks patterns:

- `(10 Marks)` / `(10 marks)`
- `[10]`
- `10M`
- `10 Marks`

Supported section headings:

- `SECTION A`
- `PART B`
- `UNIT I`

Unsupported/ambiguous cases are not guessed. Examples: scanned image-only PDFs with no extractable text, repeated labels in one parsed section, unclear numbering, or marks not matching supported patterns. These produce `NEEDS_REVIEW`, safe errors, or `NULL` marks/pages rather than fabricated values.

### Admin review and retry

`/admin/pyqs` now shows per-file extraction metadata:

- extraction status;
- last run timestamp;
- extractor version;
- attempt count;
- safe error message;
- extracted question count;
- verified count;
- needs-review count.

Admins can:

- run/retry deterministic extraction for a stored PDF;
- inspect extracted question text and page provenance;
- edit question number, label, section, marks, page range, and text;
- mark rows `EXTRACTED`, `NEEDS_REVIEW`, or `VERIFIED`.

Retry is idempotent for derived data: it reprocesses the original PDF, increments `attempt_count`, updates checksum/version/status, and replaces the extracted rows for that file. It does not modify the original PDF.

### Student visibility and publication policy

Students always retain access to the authoritative PDF through the existing signed-URL flow.

Structured question rows are student-visible only through `student_pyq_questions`, which requires:

- authenticated user;
- parent collection `published`;
- parent file `published`;
- active branch and active optional academic catalog rows;
- extraction job `COMPLETED`;
- question `extraction_state = 'VERIFIED'`.

Students never receive:

- private storage keys;
- checksums;
- raw extraction job internals;
- stack traces;
- admin notes;
- draft/archived parent rows;
- unverified extracted questions.

### Exact normalized repetition analytics

Phase 36 adds `get_student_pyq_question_analytics(...)` for verified structured question data only. Inclusion policy:

- published collection;
- published file;
- completed extraction job;
- verified question rows;
- active catalog filters;
- matching optional branch/scheme/semester/subject filters.

Duplicate/frequency detection uses only exact deterministic normalized-text hashes. It is not semantic similarity. The student-facing wording is:

> Same normalized question text found in N stored papers.

Do not describe repeats as “important”, “likely”, “expected”, “guaranteed”, or predictive.

### Exam Prep and Study Plan integration

Exam Prep now displays a separate “PYQ Question Insights” card when a subject is selected. It shows verified extracted-question counts and exact normalized repetitions only.

Study Plan shows a compact contextual “structured PYQ questions available” card for the selected subject. Study-plan priorities and scoring are unchanged.

No performance/readiness/SGPA/CGPA/quiz formulas were changed.

### Operational limits

- Normal `/pyqs` rendering does not parse PDFs.
- Extraction is a manual/server-side admin action; no external queue service is required.
- Extraction is bounded by PDF page limit in the deterministic PDF reader.
- Checksum/version/status metadata avoids treating derived rows as authoritative source data.
- Source access is limited to authorized stored PYQ PDFs; no arbitrary filesystem paths are accepted.

## Phase 37 — extraction QA, bounded bulk operations, and hardening

Phase 37 hardens the Phase 36 deterministic extraction pipeline without adding AI, OCR providers, queues, or a student-facing question bank.

### Extractor versioning and currentness

The active deterministic extractor version is defined in `src/features/pyqs/extraction-constants.ts` and mirrored by the database function `current_pyq_extractor_version()`.

A verified question is student-visible only when all of these are true:

```text
parent collection is published
parent file is published
job.status = COMPLETED
job.source_checksum = pyq_files.checksum
job.extractor_version = current_pyq_extractor_version()
question.extraction_state = VERIFIED
active catalog filters pass
```

This means stale derived data is hidden automatically when the stored source checksum changes or the extractor version changes. Phase 37 does not add a separate `STALE` database status; stale/current is deterministic comparison state. Admin UI displays stale/current based on the same checksum/version rule.

### Source checksum behavior

At extraction time the server:

1. loads the authorized `pyq_files` row;
2. downloads the private stored PDF;
3. calculates SHA-256 of the bytes;
4. compares it to `pyq_files.checksum`;
5. refuses extraction with a safe source-mismatch message if the bytes do not match the stored file record;
6. stores the checksum on the extraction job when a job is claimed/completed.

If a source PDF is replaced through data-preserving metadata updates, previously verified derived rows stop appearing to students until the file is re-extracted and reviewed for the new checksum/version.

### State machine

The database enforces legal job transitions with `pyq_extraction_job_transition_guard()`:

```text
INSERT: PENDING or PROCESSING only
PENDING    → PROCESSING
PROCESSING → COMPLETED | NEEDS_REVIEW | FAILED
COMPLETED  → PROCESSING
NEEDS_REVIEW → PROCESSING
FAILED     → PROCESSING
```

Invalid transitions fail at the database layer. The UI disabling is only convenience, not correctness.

### Concurrency and transactional replacement

Phase 37 adds admin-only RPCs:

- `claim_pyq_extraction_job(file_id, extractor_version, source_checksum, force_replace)`
- `complete_pyq_extraction_job(job_id, status, error_code, error_message, source_checksum, questions_json)`

`claim_pyq_extraction_job` locks the PYQ file/job row, prevents a second concurrent `PROCESSING` job for the same file, and returns safe claim results such as `claimed`, `already_processing`, or `already_current`.

`complete_pyq_extraction_job` runs in one database transaction. It replaces derived questions and completes the job together. Failed completions store no question rows and cannot appear as completed/verified data.

### Retry and idempotency

Manual single-file retry is explicit replacement. It claims the job, hides existing derived data while processing, and transactionally replaces the derived question set on completion.

Bulk extraction uses `force_replace=false`; current files are skipped as `already_current` to avoid unnecessary repeated parsing.

Repeated extraction of the same source/version produces one coherent current dataset. Duplicate active jobs and duplicate derived question sets are prevented by the one-row-per-file job model plus transactional replacement.

### PDF safety limits

Phase 37 centralizes extraction limits in `PYQ_EXTRACTION_LIMITS`:

- max PDF bytes: 20 MB;
- max PDF pages: 80;
- max extracted text: 500,000 characters;
- max detected questions: 250;
- max bulk batch: 10 files per request.

Limit failures use safe error labels such as “PDF exceeds extraction size limit.” and do not expose parser stacks, storage paths, signed URLs, or raw exceptions.

### Parser fixture coverage and header/footer handling

Synthetic tests now cover:

- standard numbered questions;
- `1)` style numbering;
- `Q1` / `Q1.` style labels;
- `1(a)` / `1 (a)` sub-question labels;
- multiple sections;
- marks;
- multi-page questions;
- questions beginning on a new page;
- blank lines;
- repeated page headers/footers;
- USN/date/page-number noise;
- ambiguous duplicate labels;
- ambiguous numbering without question text;
- corrupt PDF bytes;
- unexpected Unicode and whitespace;
- mixed numbering styles.

Noise removal remains conservative. It handles specific safe patterns such as `Page 1 of 2`, `USN`, `Date:`, `Time:`, `Max Marks:`, and a synthetic test header. It does not attempt universal university-format parsing.

### Bounded bulk extraction

`/admin/pyqs` supports selecting multiple visible files and running deterministic extraction for a bounded batch. The current limit is 10 files per request.

Bulk extraction:

- requires admin authorization;
- validates UUIDs;
- deduplicates selected file IDs;
- processes at most the configured batch size;
- uses the same private-storage/source-checksum validation as single extraction;
- skips already-current files;
- returns per-file result messages;
- never creates an external queue or background worker.

### Admin filtering and management

The selected collection’s files can be filtered by extraction state:

- `NOT_RUN`
- `PENDING`
- `PROCESSING`
- `COMPLETED`
- `NEEDS_REVIEW`
- `FAILED`
- `STALE`

The admin UI shows status, current/stale badge, extractor version, attempt count, last run timestamp, question count, verified count, and needs-review count. It does not expose storage keys or private R2 paths.

### Question edit concurrency

Admin question review forms submit the row’s `updated_at` timestamp. The server updates only when `updated_at` still matches. If another admin or retry changed the row, the update returns a safe conflict message and requires refresh.

### Observability

Extraction logs are structured and safe. They may include:

- operation name;
- `pyq_file_id`;
- extraction job ID;
- extractor version;
- status;
- duration;
- question count;
- safe error code.

Logs do not include question text, PDF text, storage keys, R2 signed URLs, secrets, or raw PDF contents.

### Performance

Normal student rendering for `/pyqs`, `/exam-prep`, and `/study-plan` does not download PDFs or run extraction. Student question insights use SQL/RPC-backed aggregate rows from current verified data only.
