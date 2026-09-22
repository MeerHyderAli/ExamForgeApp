-- ============================================================================
-- ExamForge — Phase 36: deterministic PYQ question extraction
-- ----------------------------------------------------------------------------
-- Adds derived question extraction state for PYQ PDFs. Original PDFs remain the
-- authoritative source. No AI, embeddings, vector store, OCR provider, or
-- external queue is introduced by this schema.
-- ============================================================================

create table public.pyq_extraction_jobs (
  id                 uuid primary key default gen_random_uuid(),
  pyq_file_id        uuid not null references public.pyq_files (id) on delete cascade,
  status             text not null default 'PENDING',
  attempt_count      integer not null default 0,
  started_at         timestamptz,
  completed_at       timestamptz,
  error_code         text,
  error_message      text,
  extractor_version  text not null,
  source_checksum    text,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),

  constraint pyq_extraction_jobs_file_unique unique (pyq_file_id),
  constraint pyq_extraction_jobs_status_valid check (status in ('PENDING', 'PROCESSING', 'COMPLETED', 'FAILED', 'NEEDS_REVIEW')),
  constraint pyq_extraction_jobs_attempt_count_valid check (attempt_count >= 0),
  constraint pyq_extraction_jobs_checksum_valid check (source_checksum is null or source_checksum ~ '^[0-9a-f]{64}$'),
  constraint pyq_extraction_jobs_error_length check (error_code is null or char_length(error_code) <= 80),
  constraint pyq_extraction_jobs_message_length check (error_message is null or char_length(error_message) <= 500),
  constraint pyq_extraction_jobs_extractor_version_not_blank check (length(trim(extractor_version)) > 0)
);

comment on table public.pyq_extraction_jobs is
  'Phase 36: one retryable deterministic extraction state row per PYQ file. Derived data only; original PDF remains authoritative.';

create table public.pyq_questions (
  id                    uuid primary key default gen_random_uuid(),
  pyq_file_id           uuid not null references public.pyq_files (id) on delete cascade,
  extraction_job_id     uuid not null references public.pyq_extraction_jobs (id) on delete cascade,
  question_number       integer,
  section               text,
  question_label        text not null,
  question_text         text not null,
  marks                 integer,
  page_start            integer,
  page_end              integer,
  extraction_state      text not null default 'EXTRACTED',
  extraction_confidence numeric(3,2) not null default 1.00,
  source_text_hash      text not null,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),

  constraint pyq_questions_label_not_blank check (length(trim(question_label)) > 0),
  constraint pyq_questions_text_not_blank check (length(trim(question_text)) > 0),
  constraint pyq_questions_text_length check (char_length(question_text) <= 12000),
  constraint pyq_questions_section_length check (section is null or char_length(section) <= 120),
  constraint pyq_questions_marks_valid check (marks is null or marks between 1 and 100),
  constraint pyq_questions_page_start_valid check (page_start is null or page_start > 0),
  constraint pyq_questions_page_end_valid check (page_end is null or page_end > 0),
  constraint pyq_questions_page_order_valid check (page_start is null or page_end is null or page_end >= page_start),
  constraint pyq_questions_state_valid check (extraction_state in ('EXTRACTED', 'NEEDS_REVIEW', 'VERIFIED')),
  constraint pyq_questions_confidence_valid check (extraction_confidence >= 0 and extraction_confidence <= 1),
  constraint pyq_questions_hash_valid check (source_text_hash ~ '^[0-9a-f]{64}$')
);

comment on table public.pyq_questions is
  'Phase 36: deterministic, source-grounded question records derived from PYQ PDFs. Not predictions and not verified unless marked VERIFIED.';

create index pyq_extraction_jobs_file_idx on public.pyq_extraction_jobs (pyq_file_id);
create index pyq_extraction_jobs_status_idx on public.pyq_extraction_jobs (status);
create index pyq_questions_file_idx on public.pyq_questions (pyq_file_id);
create index pyq_questions_job_idx on public.pyq_questions (extraction_job_id);
create index pyq_questions_state_idx on public.pyq_questions (extraction_state);
create index pyq_questions_hash_idx on public.pyq_questions (source_text_hash);

create trigger pyq_extraction_jobs_set_updated_at
  before update on public.pyq_extraction_jobs
  for each row execute function public.set_updated_at();

create trigger pyq_questions_set_updated_at
  before update on public.pyq_questions
  for each row execute function public.set_updated_at();

create or replace view public.student_pyq_questions
with (security_invoker = false)
as
  select
    q.id,
    q.pyq_file_id,
    q.question_number,
    q.section,
    q.question_label,
    q.question_text,
    q.marks,
    q.page_start,
    q.page_end,
    q.source_text_hash,
    q.created_at,
    q.updated_at,
    f.collection_id,
    c.branch_id,
    b.code as branch_code,
    b.name as branch_name,
    c.exam_year,
    c.exam_session,
    c.title as collection_title,
    f.scheme_id,
    sch.name as scheme_name,
    f.semester_id,
    sem.number as semester_number,
    f.subject_id,
    sub.name as subject_name,
    coalesce(f.subject_code, sub.code) as subject_code
  from public.pyq_questions q
  join public.pyq_extraction_jobs j on j.id = q.extraction_job_id and j.pyq_file_id = q.pyq_file_id
  join public.pyq_files f on f.id = q.pyq_file_id
  join public.pyq_collections c on c.id = f.collection_id
  join public.branches b on b.id = c.branch_id
  left join public.schemes sch on sch.id = f.scheme_id
  left join public.semesters sem on sem.id = f.semester_id
  left join public.subjects sub on sub.id = f.subject_id
  where (select auth.uid()) is not null
    and c.publication_status = 'published'
    and f.publication_status = 'published'
    and j.status = 'COMPLETED'
    and q.extraction_state = 'VERIFIED'
    and b.is_active
    and (f.scheme_id is null or sch.is_active)
    and (f.semester_id is null or sem.is_active)
    and (f.subject_id is null or sub.is_active);

comment on view public.student_pyq_questions is
  'Phase 36: student-safe verified extracted PYQ questions. Visibility inherits the published parent PYQ file/collection and active catalog filters.';

create or replace function public.get_student_pyq_question_analytics(
  p_branch_id uuid default null,
  p_scheme_id uuid default null,
  p_semester_id uuid default null,
  p_subject_id uuid default null
)
returns table (facet text, value text, label text, count integer)
language sql
stable
security definer
set search_path = ''
as $$
  with visible as (
    select * from public.student_pyq_questions q
    where (p_branch_id is null or q.branch_id = p_branch_id)
      and (p_scheme_id is null or q.scheme_id = p_scheme_id)
      and (p_semester_id is null or q.semester_id = p_semester_id)
      and (p_subject_id is null or q.subject_id = p_subject_id)
  ), repeated as (
    select source_text_hash, count(*)::integer as occurrences
    from visible
    group by source_text_hash
    having count(*) > 1
  )
  select 'summary'::text, 'questions'::text, 'Verified extracted questions'::text, count(*)::integer from visible
  union all
  select 'summary'::text, 'distinct_normalized'::text, 'Distinct normalized question texts'::text, count(distinct source_text_hash)::integer from visible
  union all
  select 'summary'::text, 'repeated_normalized'::text, 'Repeated normalized question texts'::text, count(*)::integer from repeated
  union all
  select 'repeated_question'::text, v.source_text_hash, left(min(v.question_text), 180), count(*)::integer
  from visible v
  join repeated r on r.source_text_hash = v.source_text_hash
  group by v.source_text_hash
  union all
  select 'year'::text, exam_year::text, exam_year::text, count(*)::integer
  from visible group by exam_year
  union all
  select 'session'::text, exam_session, exam_session, count(*)::integer
  from visible group by exam_session;
$$;

comment on function public.get_student_pyq_question_analytics(uuid, uuid, uuid, uuid) is
  'Phase 36: verified question-level exact normalized-text analytics from published PYQs only. Deterministic counts only; no semantic similarity or predictions.';

alter table public.pyq_extraction_jobs enable row level security;
alter table public.pyq_questions enable row level security;

revoke all on public.pyq_extraction_jobs from public, anon, authenticated;
revoke all on public.pyq_questions from public, anon, authenticated;
revoke all on public.student_pyq_questions from public, anon, authenticated, service_role;
revoke all on function public.get_student_pyq_question_analytics(uuid, uuid, uuid, uuid) from public, anon;

grant select, insert, update, delete on public.pyq_extraction_jobs to authenticated;
grant select, insert, update, delete on public.pyq_questions to authenticated;
grant select on public.student_pyq_questions to authenticated;
grant execute on function public.get_student_pyq_question_analytics(uuid, uuid, uuid, uuid) to authenticated;

create policy "pyq_extraction_jobs: admins can read"
  on public.pyq_extraction_jobs for select to authenticated
  using (public.is_admin());
create policy "pyq_extraction_jobs: admins can insert"
  on public.pyq_extraction_jobs for insert to authenticated
  with check (public.is_admin());
create policy "pyq_extraction_jobs: admins can update"
  on public.pyq_extraction_jobs for update to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy "pyq_extraction_jobs: admins can delete"
  on public.pyq_extraction_jobs for delete to authenticated
  using (public.is_admin());

create policy "pyq_questions: admins can read"
  on public.pyq_questions for select to authenticated
  using (public.is_admin());
create policy "pyq_questions: admins can insert"
  on public.pyq_questions for insert to authenticated
  with check (public.is_admin());
create policy "pyq_questions: admins can update"
  on public.pyq_questions for update to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy "pyq_questions: admins can delete"
  on public.pyq_questions for delete to authenticated
  using (public.is_admin());
