-- ============================================================================
-- ExamForge — Phase 37: PYQ extraction hardening
-- ----------------------------------------------------------------------------
-- Additive hardening for deterministic PYQ extraction: current source/version
-- visibility, transactional job claim/complete helpers, state-machine checks,
-- and job/file provenance enforcement. No AI, OCR provider, queue, or external
-- worker is introduced.
-- ============================================================================

create or replace function public.current_pyq_extractor_version()
returns text
language sql
immutable
security definer
set search_path = ''
as $$
  select 'pyq-deterministic-v1'::text;
$$;

comment on function public.current_pyq_extractor_version() is
  'Phase 37: deterministic PYQ extractor version used by student-safe currentness filters.';

alter table public.pyq_extraction_jobs
  add constraint pyq_extraction_jobs_id_file_unique unique (id, pyq_file_id);

alter table public.pyq_questions
  add constraint pyq_questions_job_file_match
  foreign key (extraction_job_id, pyq_file_id)
  references public.pyq_extraction_jobs (id, pyq_file_id)
  on delete cascade;

create or replace function public.pyq_extraction_job_transition_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.status not in ('PENDING', 'PROCESSING') then
      raise exception 'invalid initial pyq extraction status: %', new.status using errcode = '23514';
    end if;
    if new.status = 'PROCESSING' then
      new.started_at := coalesce(new.started_at, now());
      new.completed_at := null;
    end if;
    return new;
  end if;

  if old.status = new.status then
    return new;
  end if;

  if old.status = 'PENDING' and new.status = 'PROCESSING' then
    new.started_at := coalesce(new.started_at, now());
    new.completed_at := null;
    return new;
  end if;

  if old.status = 'PROCESSING' and new.status in ('COMPLETED', 'NEEDS_REVIEW', 'FAILED') then
    new.completed_at := coalesce(new.completed_at, now());
    return new;
  end if;

  if old.status in ('COMPLETED', 'NEEDS_REVIEW', 'FAILED') and new.status = 'PROCESSING' then
    new.started_at := coalesce(new.started_at, now());
    new.completed_at := null;
    return new;
  end if;

  raise exception 'invalid pyq extraction status transition: % -> %', old.status, new.status using errcode = '23514';
end;
$$;

create trigger pyq_extraction_jobs_transition_guard
  before insert or update of status on public.pyq_extraction_jobs
  for each row execute function public.pyq_extraction_job_transition_guard();

create or replace function public.claim_pyq_extraction_job(
  p_file_id uuid,
  p_extractor_version text,
  p_source_checksum text,
  p_force_replace boolean default false
)
returns table (
  id uuid,
  pyq_file_id uuid,
  status text,
  attempt_count integer,
  started_at timestamptz,
  completed_at timestamptz,
  error_code text,
  error_message text,
  extractor_version text,
  source_checksum text,
  created_at timestamptz,
  updated_at timestamptz,
  claim_result text
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_job public.pyq_extraction_jobs%rowtype;
  v_file public.pyq_files%rowtype;
begin
  if not public.is_admin() then
    raise exception 'admin privileges required' using errcode = '42501';
  end if;

  if p_source_checksum is null or p_source_checksum !~ '^[0-9a-f]{64}$' then
    raise exception 'invalid source checksum' using errcode = '23514';
  end if;

  if p_extractor_version is null or length(trim(p_extractor_version)) = 0 then
    raise exception 'invalid extractor version' using errcode = '23514';
  end if;

  select * into v_file from public.pyq_files where pyq_files.id = p_file_id for update;
  if not found then
    return;
  end if;

  select * into v_job from public.pyq_extraction_jobs where pyq_extraction_jobs.pyq_file_id = p_file_id for update;

  if found and v_job.status = 'PROCESSING' then
    return query select v_job.id, v_job.pyq_file_id, v_job.status, v_job.attempt_count, v_job.started_at, v_job.completed_at,
      v_job.error_code, v_job.error_message, v_job.extractor_version, v_job.source_checksum, v_job.created_at, v_job.updated_at,
      'already_processing'::text;
    return;
  end if;

  if found
     and v_job.status = 'COMPLETED'
     and v_job.source_checksum = p_source_checksum
     and v_job.extractor_version = p_extractor_version
     and not p_force_replace then
    return query select v_job.id, v_job.pyq_file_id, v_job.status, v_job.attempt_count, v_job.started_at, v_job.completed_at,
      v_job.error_code, v_job.error_message, v_job.extractor_version, v_job.source_checksum, v_job.created_at, v_job.updated_at,
      'already_current'::text;
    return;
  end if;

  if not found then
    insert into public.pyq_extraction_jobs (
      pyq_file_id,
      status,
      attempt_count,
      started_at,
      completed_at,
      error_code,
      error_message,
      extractor_version,
      source_checksum
    ) values (
      p_file_id,
      'PROCESSING',
      1,
      now(),
      null,
      null,
      null,
      p_extractor_version,
      p_source_checksum
    ) returning * into v_job;
  else
    update public.pyq_extraction_jobs
       set status = 'PROCESSING',
           attempt_count = v_job.attempt_count + 1,
           started_at = now(),
           completed_at = null,
           error_code = null,
           error_message = null,
           extractor_version = p_extractor_version,
           source_checksum = p_source_checksum
     where pyq_extraction_jobs.id = v_job.id
     returning * into v_job;
  end if;

  return query select v_job.id, v_job.pyq_file_id, v_job.status, v_job.attempt_count, v_job.started_at, v_job.completed_at,
    v_job.error_code, v_job.error_message, v_job.extractor_version, v_job.source_checksum, v_job.created_at, v_job.updated_at,
    'claimed'::text;
end;
$$;

comment on function public.claim_pyq_extraction_job(uuid, text, text, boolean) is
  'Phase 37: atomically claims one deterministic PYQ extraction job for an admin, preventing concurrent PROCESSING jobs.';

create or replace function public.complete_pyq_extraction_job(
  p_job_id uuid,
  p_status text,
  p_error_code text,
  p_error_message text,
  p_source_checksum text,
  p_questions jsonb default '[]'::jsonb
)
returns public.pyq_extraction_jobs
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_job public.pyq_extraction_jobs%rowtype;
  v_question jsonb;
begin
  if not public.is_admin() then
    raise exception 'admin privileges required' using errcode = '42501';
  end if;

  if p_status not in ('COMPLETED', 'NEEDS_REVIEW', 'FAILED') then
    raise exception 'invalid terminal pyq extraction status: %', p_status using errcode = '23514';
  end if;

  select * into v_job from public.pyq_extraction_jobs where id = p_job_id for update;
  if not found then
    raise exception 'pyq extraction job not found' using errcode = 'P0002';
  end if;

  if v_job.status <> 'PROCESSING' then
    raise exception 'pyq extraction job is not processing' using errcode = '23514';
  end if;

  if p_source_checksum is null or p_source_checksum !~ '^[0-9a-f]{64}$' then
    raise exception 'invalid source checksum' using errcode = '23514';
  end if;

  if p_questions is null or jsonb_typeof(p_questions) <> 'array' then
    raise exception 'questions payload must be a JSON array' using errcode = '23514';
  end if;

  delete from public.pyq_questions where pyq_file_id = v_job.pyq_file_id;

  if p_status in ('COMPLETED', 'NEEDS_REVIEW') then
    for v_question in select * from jsonb_array_elements(p_questions)
    loop
      insert into public.pyq_questions (
        pyq_file_id,
        extraction_job_id,
        question_number,
        section,
        question_label,
        question_text,
        marks,
        page_start,
        page_end,
        extraction_state,
        extraction_confidence,
        source_text_hash
      ) values (
        v_job.pyq_file_id,
        v_job.id,
        nullif(v_question->>'question_number', '')::integer,
        nullif(v_question->>'section', ''),
        v_question->>'question_label',
        v_question->>'question_text',
        nullif(v_question->>'marks', '')::integer,
        nullif(v_question->>'page_start', '')::integer,
        nullif(v_question->>'page_end', '')::integer,
        coalesce(nullif(v_question->>'extraction_state', ''), 'EXTRACTED'),
        coalesce(nullif(v_question->>'extraction_confidence', '')::numeric, 1.00),
        v_question->>'source_text_hash'
      );
    end loop;
  end if;

  update public.pyq_extraction_jobs
     set status = p_status,
         error_code = p_error_code,
         error_message = p_error_message,
         source_checksum = p_source_checksum,
         completed_at = now()
   where id = v_job.id
   returning * into v_job;

  return v_job;
end;
$$;

comment on function public.complete_pyq_extraction_job(uuid, text, text, text, text, jsonb) is
  'Phase 37: transactionally replaces derived PYQ questions and completes a claimed extraction job.';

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
    and j.source_checksum = f.checksum
    and j.extractor_version = public.current_pyq_extractor_version()
    and q.extraction_state = 'VERIFIED'
    and b.is_active
    and (f.scheme_id is null or sch.is_active)
    and (f.semester_id is null or sem.is_active)
    and (f.subject_id is null or sub.is_active);

grant execute on function public.current_pyq_extractor_version() to authenticated;
grant execute on function public.claim_pyq_extraction_job(uuid, text, text, boolean) to authenticated;
grant execute on function public.complete_pyq_extraction_job(uuid, text, text, text, text, jsonb) to authenticated;

revoke all on function public.current_pyq_extractor_version() from public, anon;
revoke all on function public.claim_pyq_extraction_job(uuid, text, text, boolean) from public, anon;
revoke all on function public.complete_pyq_extraction_job(uuid, text, text, text, text, jsonb) from public, anon;
