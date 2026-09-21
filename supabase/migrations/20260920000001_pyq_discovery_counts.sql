-- ============================================================================
-- ExamForge — Phase 34: PYQ discovery counts
-- ----------------------------------------------------------------------------
-- Adds one read-only, publication-aware counts RPC for the student PYQ library.
-- It does not alter the Phase 33 PYQ tables, storage contract, RLS policies,
-- entitlements, or academic catalog relationships.
-- ============================================================================

create or replace function public.get_student_pyq_filter_counts(
  p_branch_id uuid default null,
  p_exam_year integer default null,
  p_exam_session text default null,
  p_scheme_id uuid default null,
  p_semester_id uuid default null,
  p_subject_id uuid default null,
  p_subject_code text default null
)
returns table (facet text, value text, label text, count integer)
language sql
stable
security definer
set search_path = ''
as $$
  with visible as (
    select
      f.id,
      c.branch_id,
      b.code as branch_code,
      b.name as branch_name,
      c.exam_year,
      c.exam_session,
      f.scheme_id,
      sch.name as scheme_name,
      f.semester_id,
      sem.number as semester_number,
      f.subject_id,
      sub.name as subject_name,
      coalesce(f.subject_code, sub.code) as subject_code
    from public.pyq_files f
    join public.pyq_collections c on c.id = f.collection_id
    join public.branches b on b.id = c.branch_id
    left join public.schemes sch on sch.id = f.scheme_id
    left join public.semesters sem on sem.id = f.semester_id
    left join public.subjects sub on sub.id = f.subject_id
    where (select auth.uid()) is not null
      and c.publication_status = 'published'
      and f.publication_status = 'published'
      and b.is_active
      and (f.scheme_id is null or sch.is_active)
      and (f.semester_id is null or sem.is_active)
      and (f.subject_id is null or sub.is_active)
  )
  select 'branch'::text, branch_id::text, branch_code || ' — ' || branch_name, count(*)::integer
  from visible
  where (p_exam_year is null or exam_year = p_exam_year)
    and (p_exam_session is null or exam_session = p_exam_session)
    and (p_scheme_id is null or scheme_id = p_scheme_id)
    and (p_semester_id is null or semester_id = p_semester_id)
    and (p_subject_id is null or subject_id = p_subject_id)
    and (nullif(trim(coalesce(p_subject_code, '')), '') is null or upper(subject_code) = upper(trim(p_subject_code)))
  group by branch_id, branch_code, branch_name

  union all

  select 'year'::text, exam_year::text, exam_year::text, count(*)::integer
  from visible
  where (p_branch_id is null or branch_id = p_branch_id)
    and (p_exam_session is null or exam_session = p_exam_session)
    and (p_scheme_id is null or scheme_id = p_scheme_id)
    and (p_semester_id is null or semester_id = p_semester_id)
    and (p_subject_id is null or subject_id = p_subject_id)
    and (nullif(trim(coalesce(p_subject_code, '')), '') is null or upper(subject_code) = upper(trim(p_subject_code)))
  group by exam_year

  union all

  select 'session'::text, exam_session, exam_session, count(*)::integer
  from visible
  where (p_branch_id is null or branch_id = p_branch_id)
    and (p_exam_year is null or exam_year = p_exam_year)
    and (p_scheme_id is null or scheme_id = p_scheme_id)
    and (p_semester_id is null or semester_id = p_semester_id)
    and (p_subject_id is null or subject_id = p_subject_id)
    and (nullif(trim(coalesce(p_subject_code, '')), '') is null or upper(subject_code) = upper(trim(p_subject_code)))
  group by exam_session

  union all

  select 'scheme'::text, scheme_id::text, coalesce(scheme_name, 'Scheme'), count(*)::integer
  from visible
  where scheme_id is not null
    and (p_branch_id is null or branch_id = p_branch_id)
    and (p_exam_year is null or exam_year = p_exam_year)
    and (p_exam_session is null or exam_session = p_exam_session)
    and (p_semester_id is null or semester_id = p_semester_id)
    and (p_subject_id is null or subject_id = p_subject_id)
    and (nullif(trim(coalesce(p_subject_code, '')), '') is null or upper(subject_code) = upper(trim(p_subject_code)))
  group by scheme_id, scheme_name

  union all

  select 'semester'::text, semester_id::text, 'Semester ' || semester_number::text, count(*)::integer
  from visible
  where semester_id is not null
    and (p_branch_id is null or branch_id = p_branch_id)
    and (p_exam_year is null or exam_year = p_exam_year)
    and (p_exam_session is null or exam_session = p_exam_session)
    and (p_scheme_id is null or scheme_id = p_scheme_id)
    and (p_subject_id is null or subject_id = p_subject_id)
    and (nullif(trim(coalesce(p_subject_code, '')), '') is null or upper(subject_code) = upper(trim(p_subject_code)))
  group by semester_id, semester_number

  union all

  select 'subject'::text, subject_id::text, coalesce(subject_code || ' — ', '') || subject_name, count(*)::integer
  from visible
  where subject_id is not null
    and (p_branch_id is null or branch_id = p_branch_id)
    and (p_exam_year is null or exam_year = p_exam_year)
    and (p_exam_session is null or exam_session = p_exam_session)
    and (p_scheme_id is null or scheme_id = p_scheme_id)
    and (p_semester_id is null or semester_id = p_semester_id)
    and (nullif(trim(coalesce(p_subject_code, '')), '') is null or upper(subject_code) = upper(trim(p_subject_code)))
  group by subject_id, subject_code, subject_name;
$$;

comment on function public.get_student_pyq_filter_counts(uuid, integer, text, uuid, uuid, uuid, text) is
  'Phase 34: publication-aware, student-safe PYQ facet counts for branch/year/session and optional scheme/semester/subject discovery. Counts published PYQ files only.';

revoke all on function public.get_student_pyq_filter_counts(uuid, integer, text, uuid, uuid, uuid, text) from public, anon;
grant execute on function public.get_student_pyq_filter_counts(uuid, integer, text, uuid, uuid, uuid, text) to authenticated;
