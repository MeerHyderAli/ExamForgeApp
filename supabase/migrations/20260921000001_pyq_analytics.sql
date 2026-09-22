-- ============================================================================
-- ExamForge — Phase 35: PYQ analytics
-- ----------------------------------------------------------------------------
-- Adds publication-aware aggregate RPCs for factual PYQ preparation insights.
-- This is additive only: no Phase 33/34 table, RLS, storage, entitlement, or
-- academic-catalog contract is weakened or replaced.
-- ============================================================================

create or replace function public.get_student_pyq_analytics(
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
      sub.code as subject_code,
      (f.scheme_id is not null or f.semester_id is not null or f.subject_id is not null) as is_classified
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
  ), filtered as (
    select * from visible
    where (p_branch_id is null or branch_id = p_branch_id)
      and (p_scheme_id is null or scheme_id = p_scheme_id)
      and (p_semester_id is null or semester_id = p_semester_id)
      and (p_subject_id is null or subject_id = p_subject_id)
  )
  select 'summary'::text, 'total'::text, 'Published papers'::text, count(*)::integer from filtered
  union all
  select 'summary'::text, 'classified'::text, 'Classified papers'::text, count(*) filter (where is_classified)::integer from filtered
  union all
  select 'summary'::text, 'unclassified'::text, 'Unclassified papers'::text, count(*) filter (where not is_classified)::integer from filtered
  union all
  select 'branch'::text, branch_id::text, branch_code || ' — ' || branch_name, count(*)::integer
  from filtered group by branch_id, branch_code, branch_name
  union all
  select 'year'::text, exam_year::text, exam_year::text, count(*)::integer
  from filtered group by exam_year
  union all
  select 'session'::text, exam_session, exam_session, count(*)::integer
  from filtered group by exam_session
  union all
  select 'year_session'::text, exam_year::text || ':' || exam_session, exam_year::text || ' · ' || exam_session, count(*)::integer
  from filtered group by exam_year, exam_session
  union all
  select 'scheme'::text, scheme_id::text, coalesce(scheme_name, 'Scheme'), count(*)::integer
  from filtered where scheme_id is not null group by scheme_id, scheme_name
  union all
  select 'semester'::text, semester_id::text, 'Semester ' || semester_number::text, count(*)::integer
  from filtered where semester_id is not null group by semester_id, semester_number
  union all
  select 'subject'::text, subject_id::text, coalesce(subject_code || ' — ', '') || subject_name, count(*)::integer
  from filtered where subject_id is not null group by subject_id, subject_code, subject_name;
$$;

comment on function public.get_student_pyq_analytics(uuid, uuid, uuid, uuid) is
  'Phase 35: authenticated, publication-aware PYQ aggregate analytics for student preparation insights. Returns observed stored-paper counts only; it does not predict exams.';

revoke all on function public.get_student_pyq_analytics(uuid, uuid, uuid, uuid) from public, anon;
grant execute on function public.get_student_pyq_analytics(uuid, uuid, uuid, uuid) to authenticated;

create or replace function public.get_admin_pyq_analytics()
returns table (facet text, value text, label text, count integer)
language sql
stable
security definer
set search_path = ''
as $$
  with admin_allowed as (
    select public.is_admin() as ok
  ), published as (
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
      sub.code as subject_code,
      (f.scheme_id is not null or f.semester_id is not null or f.subject_id is not null) as is_classified
    from public.pyq_files f
    join public.pyq_collections c on c.id = f.collection_id
    join public.branches b on b.id = c.branch_id
    left join public.schemes sch on sch.id = f.scheme_id
    left join public.semesters sem on sem.id = f.semester_id
    left join public.subjects sub on sub.id = f.subject_id
    where (select ok from admin_allowed)
      and c.publication_status = 'published'
      and f.publication_status = 'published'
  ), collections as (
    select c.publication_status
    from public.pyq_collections c
    where (select ok from admin_allowed)
  ), files as (
    select f.publication_status
    from public.pyq_files f
    where (select ok from admin_allowed)
  )
  select 'summary'::text, 'total_published'::text, 'Published papers'::text, count(*)::integer from published having (select ok from admin_allowed)
  union all
  select 'summary'::text, 'classified'::text, 'Classified published papers'::text, count(*) filter (where is_classified)::integer from published having (select ok from admin_allowed)
  union all
  select 'summary'::text, 'unclassified'::text, 'Unclassified published papers'::text, count(*) filter (where not is_classified)::integer from published having (select ok from admin_allowed)
  union all
  select 'collection_status'::text, publication_status, publication_status, count(*)::integer from collections group by publication_status
  union all
  select 'file_status'::text, publication_status, publication_status, count(*)::integer from files group by publication_status
  union all
  select 'branch'::text, branch_id::text, branch_code || ' — ' || branch_name, count(*)::integer
  from published group by branch_id, branch_code, branch_name
  union all
  select 'year'::text, exam_year::text, exam_year::text, count(*)::integer
  from published group by exam_year
  union all
  select 'session'::text, exam_session, exam_session, count(*)::integer
  from published group by exam_session
  union all
  select 'year_session'::text, exam_year::text || ':' || exam_session, exam_year::text || ' · ' || exam_session, count(*)::integer
  from published group by exam_year, exam_session
  union all
  select 'scheme'::text, scheme_id::text, coalesce(scheme_name, 'Scheme'), count(*)::integer
  from published where scheme_id is not null group by scheme_id, scheme_name
  union all
  select 'semester'::text, semester_id::text, 'Semester ' || semester_number::text, count(*)::integer
  from published where semester_id is not null group by semester_id, semester_number
  union all
  select 'subject'::text, subject_id::text, coalesce(subject_code || ' — ', '') || subject_name, count(*)::integer
  from published where subject_id is not null group by subject_id, subject_code, subject_name;
$$;

comment on function public.get_admin_pyq_analytics() is
  'Phase 35: admin-only aggregate PYQ content coverage analytics. Returns counts only; no storage keys, no predictions, no rankings.';

revoke all on function public.get_admin_pyq_analytics() from public, anon;
grant execute on function public.get_admin_pyq_analytics() to authenticated;
