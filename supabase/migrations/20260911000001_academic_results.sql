-- ============================================================================
-- ExamForge — VTU Academic Utilities (Phase 24)
-- ----------------------------------------------------------------------------
-- Student-entered semester-result facts. This is intentionally separate from
-- generated answers, quiz attempts, study progress, Performance Analytics,
-- and Readiness. It stores no USN, marks, uploaded grade cards, or derived
-- SGPA/CGPA values: GPA values are recalculated from the subject facts by the
-- server-side domain layer for every view/mutation.
--
-- The model is source/status/version ready:
--   MANUAL / RECORDED is the only writer-supported state in Phase 24;
--   SUPERSEDED is reserved for a future reviewed version/provider workflow;
--   version supports optimistic editing, and only one recorded term can exist
--   per user + scheme + semester.
-- ============================================================================

create table public.academic_results (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null references public.profiles (id) on delete cascade,
  scheme_id         uuid not null references public.schemes (id) on delete restrict,
  semester_number   integer not null,
  source            text not null default 'MANUAL',
  status            text not null default 'RECORDED',
  version           integer not null default 1,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),

  constraint academic_results_semester_number_valid check (semester_number between 1 and 8),
  constraint academic_results_source_valid check (source in ('MANUAL')),
  constraint academic_results_status_valid check (status in ('RECORDED', 'SUPERSEDED')),
  constraint academic_results_version_positive check (version >= 1)
);

comment on table public.academic_results is
  'Phase 24: private student-entered semester result headers. Results are academic facts, not AI, quiz, progress, performance, or readiness data.';
comment on column public.academic_results.source is
  'Provenance of result facts. Phase 24 only allows MANUAL; future reviewed providers must use a separate audited workflow.';
comment on column public.academic_results.status is
  'RECORDED is the user-visible current record. SUPERSEDED reserves version history without overwriting prior facts.';
comment on column public.academic_results.version is
  'Optimistic edit version; incremented atomically by update_academic_result.';

create unique index academic_results_one_recorded_term_per_user_idx
  on public.academic_results (user_id, scheme_id, semester_number)
  where status = 'RECORDED';
create index academic_results_user_updated_idx
  on public.academic_results (user_id, updated_at desc);

create trigger academic_results_set_updated_at
  before update on public.academic_results
  for each row execute function public.set_updated_at();

create table public.academic_result_subjects (
  id              uuid primary key default gen_random_uuid(),
  result_id       uuid not null references public.academic_results (id) on delete cascade,
  position        integer not null,
  course_code     text,
  course_name     text not null,
  credits         integer not null,
  grade           text not null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),

  constraint academic_result_subjects_position_valid check (position between 1 and 100),
  constraint academic_result_subjects_course_code_not_blank check (course_code is null or length(trim(course_code)) > 0),
  constraint academic_result_subjects_course_name_not_blank check (length(trim(course_name)) > 0),
  constraint academic_result_subjects_credits_valid check (credits between 0 and 30),
  constraint academic_result_subjects_grade_valid check (grade in ('O', 'A+', 'A', 'B+', 'B', 'C', 'P', 'F', 'DX', 'AU', 'AB', 'PP', 'NP', 'IC', 'W')),
  -- 22OB 6.2 identifies PP/NP as non-credit and IC/W as no-credit. All
  -- grade-bearing courses retain a positive entered credit value.
  constraint academic_result_subjects_credit_grade_shape_valid check (
    (grade in ('PP', 'NP', 'IC', 'W') and credits = 0)
    or (grade not in ('PP', 'NP', 'IC', 'W') and credits between 1 and 30)
  ),
  constraint academic_result_subjects_result_position_unique unique (result_id, position)
);

comment on table public.academic_result_subjects is
  'Phase 24: user-entered course code/title, credits, and letter grade. These facts are the sole persisted basis for calculated GPA values.';
comment on column public.academic_result_subjects.grade is
  '2022 B.E./B.Tech. grade identifiers from clauses 22OB 2.22 and 6.1–6.2; application calculation handling is scheme-registry controlled.';

create index academic_result_subjects_result_position_idx
  on public.academic_result_subjects (result_id, position);

create trigger academic_result_subjects_set_updated_at
  before update on public.academic_result_subjects
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Atomic, session-owned mutations
-- ---------------------------------------------------------------------------
-- PostgREST has no client transaction spanning a parent and child bulk write.
-- These SECURITY INVOKER functions keep a term and all its subject facts
-- atomic while using the caller's RLS identity (not a service/admin bypass).
-- The only owner value comes from auth.uid(); the client cannot provide one.

create or replace function public.create_academic_result(
  p_scheme_id uuid,
  p_semester_number integer,
  p_subjects jsonb
)
returns public.academic_results
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_result public.academic_results;
begin
  if (select auth.uid()) is null then
    raise exception 'authentication required' using errcode = '28000';
  end if;
  if jsonb_typeof(p_subjects) <> 'array' or jsonb_array_length(p_subjects) = 0 then
    raise exception 'at least one subject is required' using errcode = '22023';
  end if;

  insert into public.academic_results (user_id, scheme_id, semester_number, source, status)
  values ((select auth.uid()), p_scheme_id, p_semester_number, 'MANUAL', 'RECORDED')
  returning * into v_result;

  insert into public.academic_result_subjects (result_id, position, course_code, course_name, credits, grade)
  select
    v_result.id,
    j.ordinality,
    s.course_code,
    s.course_name,
    s.credits,
    s.grade
  from jsonb_array_elements(p_subjects) with ordinality as j(subject, ordinality)
  cross join lateral jsonb_to_record(j.subject) as s(
    course_code text,
    course_name text,
    credits integer,
    grade text
  );

  return v_result;
end;
$$;

create or replace function public.update_academic_result(
  p_result_id uuid,
  p_expected_version integer,
  p_scheme_id uuid,
  p_semester_number integer,
  p_subjects jsonb
)
returns public.academic_results
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_result public.academic_results;
begin
  if (select auth.uid()) is null then
    raise exception 'authentication required' using errcode = '28000';
  end if;
  if jsonb_typeof(p_subjects) <> 'array' or jsonb_array_length(p_subjects) = 0 then
    raise exception 'at least one subject is required' using errcode = '22023';
  end if;

  update public.academic_results
  set scheme_id = p_scheme_id,
      semester_number = p_semester_number,
      version = version + 1
  where id = p_result_id
    and user_id = (select auth.uid())
    and status = 'RECORDED'
    and version = p_expected_version
  returning * into v_result;

  if not found then
    return null;
  end if;

  delete from public.academic_result_subjects where result_id = v_result.id;

  insert into public.academic_result_subjects (result_id, position, course_code, course_name, credits, grade)
  select
    v_result.id,
    j.ordinality,
    s.course_code,
    s.course_name,
    s.credits,
    s.grade
  from jsonb_array_elements(p_subjects) with ordinality as j(subject, ordinality)
  cross join lateral jsonb_to_record(j.subject) as s(
    course_code text,
    course_name text,
    credits integer,
    grade text
  );

  return v_result;
end;
$$;

-- `auth.uid()` is evaluated by SECURITY INVOKER functions under the caller's
-- role. Supabase grants this in hosted projects; declare it explicitly so the
-- permission remains true for fresh/self-hosted deployments too.
grant usage on schema auth to authenticated;

revoke all on function public.create_academic_result(uuid, integer, jsonb) from public, anon, authenticated;
revoke all on function public.update_academic_result(uuid, integer, uuid, integer, jsonb) from public, anon, authenticated;
grant execute on function public.create_academic_result(uuid, integer, jsonb) to authenticated;
grant execute on function public.update_academic_result(uuid, integer, uuid, integer, jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- RLS: private result headers and course facts, never public/anonymous.
-- ---------------------------------------------------------------------------
alter table public.academic_results enable row level security;
alter table public.academic_result_subjects enable row level security;

revoke all on public.academic_results, public.academic_result_subjects from anon, authenticated;
grant select, insert, delete on public.academic_results to authenticated;
grant update (scheme_id, semester_number, version) on public.academic_results to authenticated;
grant select, insert, delete on public.academic_result_subjects to authenticated;

create policy "academic_results: users can read own"
  on public.academic_results for select to authenticated
  using (user_id = (select auth.uid()));

create policy "academic_results: users can insert own"
  on public.academic_results for insert to authenticated
  with check (user_id = (select auth.uid()));

create policy "academic_results: users can update own"
  on public.academic_results for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "academic_results: users can delete own"
  on public.academic_results for delete to authenticated
  using (user_id = (select auth.uid()));

create policy "academic_result_subjects: users can read own"
  on public.academic_result_subjects for select to authenticated
  using (
    exists (
      select 1 from public.academic_results r
      where r.id = result_id and r.user_id = (select auth.uid())
    )
  );

create policy "academic_result_subjects: users can insert own"
  on public.academic_result_subjects for insert to authenticated
  with check (
    exists (
      select 1 from public.academic_results r
      where r.id = result_id and r.user_id = (select auth.uid())
    )
  );

create policy "academic_result_subjects: users can delete own"
  on public.academic_result_subjects for delete to authenticated
  using (
    exists (
      select 1 from public.academic_results r
      where r.id = result_id and r.user_id = (select auth.uid())
    )
  );
