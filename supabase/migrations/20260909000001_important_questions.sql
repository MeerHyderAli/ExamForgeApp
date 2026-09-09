-- ============================================================================
-- ExamForge — Phase 11C: Important Questions intelligence & management
-- ----------------------------------------------------------------------------
-- Forward-only. Nothing existing is altered or dropped.
--
--  1. public.important_question_generations — one row per AI generation
--     attempt for a (scheme, branch, semester, subject). Internal/admin-only.
--     The partial unique index on (subject_id) WHERE status IN
--     ('pending','processing') is the database-level concurrency guard:
--     a second generation for the same subject cannot even be inserted.
--  2. public.important_questions — curated exam questions, module-wise.
--     Same academic composite-FK integrity pattern as document_sources:
--     the row's semester must belong to its scheme/branch, the subject to
--     the semester, the module to the subject. Internal columns
--     (source_type, source_document_id, generation_run_id, ai_confidence,
--     evidence, admin_notes) never reach students.
--  3. public.student_important_questions — student-safe, self-authorizing
--     view (same design as student_documents): PUBLISHED rows inside the
--     caller's own onboarded scheme/branch/semester, safe columns only.
--
--  Deletion: like document_sources, rows are archived rather than deleted.
--  Only DRAFT rows may be deleted by admins (policy below) — used for
--  discarding unwanted AI output during review. Academic FKs are RESTRICT;
--  a generation row is never deleted (no grant), so history stays intact;
--  source_document_id is SET NULL if a document is ever removed.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Generation runs
-- ----------------------------------------------------------------------------
create table public.important_question_generations (
  id                       uuid primary key default gen_random_uuid(),
  scheme_id                uuid not null references public.schemes (id) on delete restrict,
  branch_id                uuid not null references public.branches (id) on delete restrict,
  semester_id              uuid not null references public.semesters (id) on delete restrict,
  subject_id               uuid not null references public.subjects (id) on delete restrict,
  requested_by             uuid references public.profiles (id) on delete set null,
  status                   text not null default 'pending',
  model_provider           text,
  model_name               text,
  source_document_count    integer not null default 0,
  syllabus_document_count  integer not null default 0,
  pyq_document_count       integer not null default 0,
  question_count           integer not null default 0,
  skipped_duplicate_count  integer not null default 0,
  input_hash               text not null,
  prompt_version           text not null,
  -- Concise, admin-facing evidence summary returned by the model (never shown to students).
  analysis_summary         text,
  error_code               text,
  created_at               timestamptz not null default now(),
  completed_at             timestamptz,

  constraint iq_generations_semester_matches_scheme_branch
    foreign key (semester_id, scheme_id, branch_id)
    references public.semesters (id, scheme_id, branch_id) on delete restrict,
  constraint iq_generations_subject_matches_semester
    foreign key (subject_id, semester_id)
    references public.subjects (id, semester_id) on delete restrict,
  constraint iq_generations_status_valid
    check (status in ('pending', 'processing', 'completed', 'failed')),
  constraint iq_generations_counts_nonnegative
    check (source_document_count >= 0 and syllabus_document_count >= 0 and pyq_document_count >= 0
           and question_count >= 0 and skipped_duplicate_count >= 0),
  constraint iq_generations_input_hash_format
    check (input_hash ~ '^[0-9a-f]{64}$'),
  constraint iq_generations_error_only_when_failed
    check (status = 'failed' or error_code is null),
  constraint iq_generations_completed_at_when_done
    check ((status in ('completed', 'failed')) = (completed_at is not null))
);

comment on table public.important_question_generations is
  'Phase 11C: one row per AI important-question generation attempt (subject scope). Internal/admin-only — never exposed to students.';

-- Concurrency guard: at most ONE active (pending/processing) run per subject.
create unique index iq_generations_one_active_per_subject_idx
  on public.important_question_generations (subject_id)
  where status in ('pending', 'processing');

-- "Does an identical completed generation already exist?" + admin history.
create index iq_generations_subject_hash_idx
  on public.important_question_generations (subject_id, input_hash, status, created_at desc);
create index iq_generations_scope_idx
  on public.important_question_generations (scheme_id, branch_id, semester_id, created_at desc);

alter table public.important_question_generations enable row level security;
revoke all on public.important_question_generations from anon, authenticated, service_role, public;
grant select, insert, update on public.important_question_generations to authenticated;

create policy "iq_generations: admins can read"
  on public.important_question_generations for select to authenticated
  using (public.is_admin());
create policy "iq_generations: admins can insert"
  on public.important_question_generations for insert to authenticated
  with check (public.is_admin());
create policy "iq_generations: admins can update"
  on public.important_question_generations for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- ----------------------------------------------------------------------------
-- 2. Important questions
-- ----------------------------------------------------------------------------
create table public.important_questions (
  id                   uuid primary key default gen_random_uuid(),
  scheme_id            uuid not null references public.schemes (id) on delete restrict,
  branch_id            uuid not null references public.branches (id) on delete restrict,
  semester_id          uuid not null references public.semesters (id) on delete restrict,
  subject_id           uuid not null references public.subjects (id) on delete restrict,
  module_id            uuid not null references public.modules (id) on delete restrict,
  question             text not null,
  marks                integer,
  priority             text not null,
  source_type          text not null,
  source_document_id   uuid references public.document_sources (id) on delete set null,
  generation_run_id    uuid references public.important_question_generations (id) on delete restrict,
  ai_confidence        integer,
  -- Short evidence summary from generation (e.g. "asked in Dec 2023, Jun 2024"); admin-only.
  evidence             text,
  admin_notes          text,
  publication_status   text not null default 'draft',
  created_by           uuid references public.profiles (id) on delete set null,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),

  constraint important_questions_semester_matches_scheme_branch
    foreign key (semester_id, scheme_id, branch_id)
    references public.semesters (id, scheme_id, branch_id) on delete restrict,
  constraint important_questions_subject_matches_semester
    foreign key (subject_id, semester_id)
    references public.subjects (id, semester_id) on delete restrict,
  constraint important_questions_module_matches_subject
    foreign key (module_id, subject_id)
    references public.modules (id, subject_id) on delete restrict,
  constraint important_questions_question_not_blank
    check (length(trim(question)) > 0),
  constraint important_questions_question_length
    check (length(question) <= 2000),
  -- Same marks vocabulary as generated_answers (VTU 2/5/10-mark pattern) plus common 4/6/8/20.
  constraint important_questions_marks_valid
    check (marks is null or marks in (1, 2, 3, 4, 5, 6, 7, 8, 10, 12, 15, 16, 20)),
  constraint important_questions_priority_valid
    check (priority in ('very_important', 'important', 'frequently_asked')),
  constraint important_questions_source_type_valid
    check (source_type in ('ai_generated', 'admin_manual', 'document_extracted')),
  constraint important_questions_publication_status_valid
    check (publication_status in ('draft', 'published', 'archived')),
  constraint important_questions_confidence_range
    check (ai_confidence is null or (ai_confidence between 0 and 100)),
  -- AI rows always trace back to their run; manual rows never carry AI metadata.
  constraint important_questions_ai_rows_have_run
    check (source_type <> 'ai_generated' or generation_run_id is not null),
  constraint important_questions_manual_rows_have_no_ai_metadata
    check (source_type <> 'admin_manual' or (generation_run_id is null and ai_confidence is null))
);

comment on table public.important_questions is
  'Phase 11C: module-wise important questions (manual, AI-generated or document-derived). Students read only through student_important_questions.';
comment on column public.important_questions.ai_confidence is
  'Internal model self-assessment (0–100) of how well the sources support the question. NOT an exam probability; never shown to students.';

create trigger important_questions_set_updated_at
  before update on public.important_questions
  for each row execute function public.set_updated_at();

-- Student read path: full scope + published, narrowed by subject/module/priority, ordered by module then age.
create index important_questions_student_scope_idx
  on public.important_questions (scheme_id, branch_id, semester_id, subject_id, module_id, priority, created_at)
  where publication_status = 'published';
-- Admin list / review: by subject, status, source, newest first; by generation run.
create index important_questions_admin_subject_idx
  on public.important_questions (subject_id, publication_status, source_type, created_at desc);
create index important_questions_generation_run_idx
  on public.important_questions (generation_run_id)
  where generation_run_id is not null;
create index important_questions_module_idx
  on public.important_questions (module_id);

alter table public.important_questions enable row level security;
revoke all on public.important_questions from anon, authenticated, service_role, public;
grant select, insert, update, delete on public.important_questions to authenticated;

create policy "important_questions: admins can read"
  on public.important_questions for select to authenticated
  using (public.is_admin());
create policy "important_questions: admins can insert"
  on public.important_questions for insert to authenticated
  with check (public.is_admin());
create policy "important_questions: admins can update"
  on public.important_questions for update to authenticated
  using (public.is_admin()) with check (public.is_admin());
-- Only drafts are deletable (discarding unwanted AI output during review).
-- Published/archived rows are academic history: archive instead.
create policy "important_questions: admins can delete drafts"
  on public.important_questions for delete to authenticated
  using (public.is_admin() and publication_status = 'draft');

-- ----------------------------------------------------------------------------
-- 3. Student-safe, self-authorizing view
-- ----------------------------------------------------------------------------
create view public.student_important_questions
  with (security_invoker = false)
as
  select
    iq.id,
    iq.scheme_id,
    iq.branch_id,
    iq.semester_id,
    iq.subject_id,
    iq.module_id,
    iq.question,
    iq.marks,
    iq.priority,
    iq.created_at,
    iq.updated_at
  from public.important_questions iq
  where iq.publication_status = 'published'
    and exists (
      select 1
      from public.profiles p
      where p.id = (select auth.uid())
        and p.onboarding_completed
        and p.scheme_id   = iq.scheme_id
        and p.branch_id   = iq.branch_id
        and p.semester_id = iq.semester_id
    );

comment on view public.student_important_questions is
  'Student-safe projection of important_questions: published rows in the caller''s own scheme/branch/semester only; no source, generation, confidence or notes.';

revoke all on public.student_important_questions from anon, authenticated, service_role, public;
grant select on public.student_important_questions to authenticated;
