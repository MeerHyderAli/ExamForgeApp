-- ============================================================================
-- ExamForge — Phase 32 follow-up: safe, dependency-aware academic DELETE
-- ----------------------------------------------------------------------------
-- Archive/restore (is_active) remains the PRIMARY way to retire catalog rows.
-- This migration adds a NARROW, deliberate delete path for genuinely disposable
-- catalog rows (e.g. a scheme/branch/semester/subject/module created by mistake
-- with no student or content data attached yet).
--
-- Design (see docs/ACADEMIC-CATALOG-DELETE.md):
--   * NO `on delete cascade` is added anywhere. Every existing catalog FK stays
--     `on delete restrict`, so Postgres is the ultimate backstop.
--   * NO historical/student/content row is ever deleted to satisfy a catalog
--     delete. A row with ANY protected dependent is BLOCKED — the admin must
--     archive instead.
--   * Two dependency-aware functions:
--       - `academic_entity_dependents(kind, id)` → real DB counts (never
--         hardcoded), the single source of truth for the "why blocked" UI;
--       - `delete_academic_entity(kind, id)` → re-counts inside one
--         transaction and RAISES if any dependent exists, then deletes.
--   * Admin-only DELETE RLS policies on all five catalog tables. Students have
--     no delete policy and can delete nothing.
--
-- This migration is additive: it creates policies/functions only. No data is
-- modified, no column/constraint is dropped, no existing behaviour changes.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Admin-only DELETE RLS policies (students: none)
-- ----------------------------------------------------------------------------
-- `public.is_admin()` (Phase 11A) is SECURITY DEFINER and client-unforgeable.
-- These allow the row to be deleted ONLY by an admin AND only when no FK
-- dependent blocks it (the FK RESTRICT and the function checks below do the
-- dependency enforcement; RLS does the actor check).
create policy "schemes: admins can delete"
  on public.schemes for delete to authenticated using (public.is_admin());
create policy "branches: admins can delete"
  on public.branches for delete to authenticated using (public.is_admin());
create policy "semesters: admins can delete"
  on public.semesters for delete to authenticated using (public.is_admin());
create policy "subjects: admins can delete"
  on public.subjects for delete to authenticated using (public.is_admin());
create policy "modules: admins can delete"
  on public.modules for delete to authenticated using (public.is_admin());

grant delete on public.schemes   to authenticated;
grant delete on public.branches  to authenticated;
grant delete on public.semesters to authenticated;
grant delete on public.subjects  to authenticated;
grant delete on public.modules   to authenticated;

-- ----------------------------------------------------------------------------
-- 2. Dependency counts (real, from the DB)
-- ----------------------------------------------------------------------------
-- Returns one row per dependent kind that has count > 0. An empty result means
-- the entity is safe to delete. COUNTS ONLY — never any row data.
--
-- SECURITY DEFINER (with an empty search_path) so the counts are COMPLETE even
-- across dependent tables the calling admin cannot read row-by-row under RLS
-- (e.g. other students' generated_answers/quizzes/study_progress). It refuses
-- to run for non-admins, so it never leaks counts to a student.
create or replace function public.academic_entity_dependents(
  p_kind text,
  p_id uuid
)
returns table (dependent text, count bigint)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'admin privilege required' using errcode = '42501';
  end if;
  if p_id is null then
    raise exception 'id is required' using errcode = '22004';
  end if;

  if p_kind = 'scheme' then
    return query
      select d.dependent, d.count from (
        select 'semesters'::text, count(*) from public.semesters where scheme_id = p_id
        union all select 'subjects', count(*) from public.subjects where scheme_id = p_id
        union all select 'profiles', count(*) from public.profiles where scheme_id = p_id
        union all select 'documents', count(*) from public.document_sources where scheme_id = p_id
        union all select 'question_generations', count(*) from public.important_question_generations where scheme_id = p_id
        union all select 'important_questions', count(*) from public.important_questions where scheme_id = p_id
        union all select 'academic_results', count(*) from public.academic_results where scheme_id = p_id
        union all select 'support_requests', count(*) from public.support_requests where scheme_id = p_id
      ) d(dependent, count)
      where d.count > 0;

  elsif p_kind = 'branch' then
    return query
      select d.dependent, d.count from (
        select 'semesters'::text, count(*) from public.semesters where branch_id = p_id
        union all select 'subjects', count(*) from public.subjects where branch_id = p_id
        union all select 'profiles', count(*) from public.profiles where branch_id = p_id
        union all select 'documents', count(*) from public.document_sources where branch_id = p_id
        union all select 'question_generations', count(*) from public.important_question_generations where branch_id = p_id
        union all select 'important_questions', count(*) from public.important_questions where branch_id = p_id
        union all select 'support_requests', count(*) from public.support_requests where branch_id = p_id
      ) d(dependent, count)
      where d.count > 0;

  elsif p_kind = 'semester' then
    return query
      select d.dependent, d.count from (
        select 'subjects'::text, count(*) from public.subjects where semester_id = p_id
        union all select 'profiles', count(*) from public.profiles where semester_id = p_id
        union all select 'documents', count(*) from public.document_sources where semester_id = p_id
        union all select 'question_generations', count(*) from public.important_question_generations where semester_id = p_id
        union all select 'important_questions', count(*) from public.important_questions where semester_id = p_id
        union all select 'support_requests', count(*) from public.support_requests where semester_id = p_id
      ) d(dependent, count)
      where d.count > 0;

  elsif p_kind = 'subject' then
    return query
      select d.dependent, d.count from (
        select 'modules'::text, count(*) from public.modules where subject_id = p_id
        union all select 'answers', count(*) from public.generated_answers where subject_id = p_id
        union all select 'quizzes', count(*) from public.quizzes where subject_id = p_id
        union all select 'study_progress', count(*) from public.study_progress where subject_id = p_id
        union all select 'documents', count(*) from public.document_sources where subject_id = p_id
        union all select 'question_generations', count(*) from public.important_question_generations where subject_id = p_id
        union all select 'important_questions', count(*) from public.important_questions where subject_id = p_id
        union all select 'support_requests', count(*) from public.support_requests where subject_id = p_id
      ) d(dependent, count)
      where d.count > 0;

  elsif p_kind = 'module' then
    return query
      select d.dependent, d.count from (
        select 'answers'::text, count(*) from public.generated_answers where module_id = p_id
        union all select 'quizzes', count(*) from public.quizzes where module_id = p_id
        union all select 'study_progress', count(*) from public.study_progress where module_id = p_id
        union all select 'documents', count(*) from public.document_sources where module_id = p_id
        union all select 'important_questions', count(*) from public.important_questions where module_id = p_id
        union all select 'support_requests', count(*) from public.support_requests where module_id = p_id
      ) d(dependent, count)
      where d.count > 0;

  else
    raise exception 'unknown academic entity kind: %', p_kind using errcode = '22023';
  end if;
end;
$$;

comment on function public.academic_entity_dependents(text, uuid) is
  'Phase 32: real dependency counts for a catalog entity (scheme/branch/semester/subject/module). Admin-only; counts only, no row data. Empty result = safe to delete.';

revoke all on function public.academic_entity_dependents(text, uuid) from public, anon;
grant execute on function public.academic_entity_dependents(text, uuid) to authenticated;

-- ----------------------------------------------------------------------------
-- 3. Guarded delete
-- ----------------------------------------------------------------------------
-- Re-counts dependents inside the same transaction and RAISES if any exist, so
-- a direct RPC call cannot bypass the application checks. SECURITY INVOKER: it
-- runs under the caller's identity, so the admin-only DELETE RLS policy and the
-- FK RESTRICT backstop both still apply. A non-admin caller changes nothing.
create or replace function public.delete_academic_entity(
  p_kind text,
  p_id uuid
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_blockers integer;
  v_deleted integer;
begin
  if not public.is_admin() then
    raise exception 'admin privilege required' using errcode = '42501';
  end if;
  if p_kind not in ('scheme', 'branch', 'semester', 'subject', 'module') then
    raise exception 'unknown academic entity kind: %', p_kind using errcode = '22023';
  end if;
  if p_id is null then
    raise exception 'id is required' using errcode = '22004';
  end if;

  -- Any dependent at all blocks the delete: archive instead.
  select coalesce(sum(count), 0) into v_blockers
  from public.academic_entity_dependents(p_kind, p_id);

  if v_blockers > 0 then
    raise exception 'cannot delete %: % dependent record(s) exist; archive instead', p_kind, v_blockers
      using errcode = '23503';
  end if;

  if p_kind = 'scheme' then
    delete from public.schemes where id = p_id;
  elsif p_kind = 'branch' then
    delete from public.branches where id = p_id;
  elsif p_kind = 'semester' then
    delete from public.semesters where id = p_id;
  elsif p_kind = 'subject' then
    delete from public.subjects where id = p_id;
  elsif p_kind = 'module' then
    delete from public.modules where id = p_id;
  end if;

  get diagnostics v_deleted = row_count;
  if v_deleted = 0 then
    -- Either the row is gone, or RLS matched nothing (non-admin). is_admin was
    -- already proven, so this means the row no longer exists.
    raise exception 'that % no longer exists', p_kind using errcode = 'P0002';
  end if;
end;
$$;

comment on function public.delete_academic_entity(text, uuid) is
  'Phase 32: delete a catalog entity ONLY when it has zero dependents (re-checked transactionally); otherwise raises. Admin-gated + SECURITY INVOKER so RLS and FK RESTRICT still apply. Archive remains the primary path.';

revoke all on function public.delete_academic_entity(text, uuid) from public, anon;
grant execute on function public.delete_academic_entity(text, uuid) to authenticated;
