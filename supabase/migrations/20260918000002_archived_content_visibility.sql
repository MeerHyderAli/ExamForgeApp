-- ============================================================================
-- Phase 32 — Stage 6 / Stage 9: archived-entity fail-safe for student content
-- ============================================================================
-- Context
-- -------
-- Published Resources and Important Questions are exposed to students through
-- two SECURITY DEFINER views (`student_documents`,
-- `student_important_questions`) and one SECURITY DEFINER storage-key resolver
-- (`get_student_document_key`). Because they run as definer they BYPASS the
-- Phase 32 active-only RLS on `subjects` / `modules`, so a piece of published
-- content whose subject or module was later archived would still be reachable
-- by a student (e.g. via a Phase 17 `?subject=&module=` deep link).
--
-- This migration makes those definer paths fail safe: content is student-
-- visible only when its subject (when set) AND its module (when set) are still
-- active. Nothing is deleted; archiving is fully reversible (restore the
-- subject/module and the content reappears). Historical student data
-- (answers, quizzes, saved answers, academic_results) is NOT touched.
--
-- IMPORTANT: the Phase 26/14 monetization gate is preserved verbatim — the
-- `resource_access` column, the `CORE OR has_plus_entitlement()` premium
-- predicate and all scope checks are kept exactly as-is. This migration ONLY
-- adds the active-subject / active-module guard. No RLS weakened, no
-- signed-URL / entitlement mechanism changed, no columns dropped (CREATE OR
-- REPLACE VIEW forbids that anyway — column lists match the current views).
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. student_documents — hide content of archived subjects/modules
-- ----------------------------------------------------------------------------
-- `subject_id` / `module_id` are nullable on document_sources (semester-wide
-- syllabi have no subject). NULL means "not scoped to that level", so it must
-- stay visible: only a NON-NULL id that points at an inactive row is hidden.
create or replace view public.student_documents
  with (security_invoker = false)
as
  select
    d.id,
    d.scheme_id,
    d.branch_id,
    d.semester_id,
    d.subject_id,
    d.module_id,
    d.document_type,
    d.title,
    d.description,
    d.mime_type,
    d.file_size,
    d.exam_session,
    d.exam_year,
    d.source_type,
    d.source_name,
    d.created_at,
    d.updated_at,
    d.resource_access
  from public.document_sources d
  where d.publication_status = 'published'
    and (d.resource_access = 'CORE' or public.has_plus_entitlement())
    and (
      d.subject_id is null
      or exists (select 1 from public.subjects s where s.id = d.subject_id and s.is_active)
    )
    and (
      d.module_id is null
      or exists (select 1 from public.modules m where m.id = d.module_id and m.is_active)
    )
    and exists (
      select 1
      from public.profiles p
      where p.id = (select auth.uid())
        and p.onboarding_completed
        and p.scheme_id   = d.scheme_id
        and p.branch_id   = d.branch_id
        and p.semester_id = d.semester_id
    );

comment on view public.student_documents is
  'Student-safe projection of published documents in the caller''s academic scope whose subject/module (when set) are still active. CORE is free; PREMIUM requires the fail-closed has_plus_entitlement() database predicate.';

revoke all on public.student_documents from anon, authenticated, service_role, public;
grant select on public.student_documents to authenticated;

-- ----------------------------------------------------------------------------
-- 2. get_student_document_key — same fail-safe before presigning
-- ----------------------------------------------------------------------------
-- The signed-URL path must not hand back a key for content whose subject or
-- module has been archived, even though the row still exists. The premium gate
-- is preserved unchanged.
create or replace function public.get_student_document_key(doc_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select d.storage_key
  from public.document_sources d
  where d.id = doc_id
    and d.publication_status = 'published'
    and (d.resource_access = 'CORE' or public.has_plus_entitlement())
    and (
      d.subject_id is null
      or exists (select 1 from public.subjects s where s.id = d.subject_id and s.is_active)
    )
    and (
      d.module_id is null
      or exists (select 1 from public.modules m where m.id = d.module_id and m.is_active)
    )
    and exists (
      select 1
      from public.profiles p
      where p.id = (select auth.uid())
        and p.onboarding_completed
        and p.scheme_id   = d.scheme_id
        and p.branch_id   = d.branch_id
        and p.semester_id = d.semester_id
    );
$$;

comment on function public.get_student_document_key(uuid) is
  'Server-side helper: storage key of a published document inside the caller''s academic scope whose subject/module (when set) are still active AND that the caller is entitled to (CORE or has_plus_entitlement()), else NULL. Never expose the result to clients.';

revoke execute on function public.get_student_document_key(uuid) from anon, public;
grant  execute on function public.get_student_document_key(uuid) to authenticated;

-- ----------------------------------------------------------------------------
-- 3. student_important_questions — hide questions of archived subjects/modules
-- ----------------------------------------------------------------------------
-- Both subject_id and module_id are NOT NULL on important_questions, so the
-- guard is a straight active check on each. (This view has no premium gate;
-- important questions are CORE.)
create or replace view public.student_important_questions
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
    and exists (select 1 from public.subjects s where s.id = iq.subject_id and s.is_active)
    and exists (select 1 from public.modules m where m.id = iq.module_id and m.is_active)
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
  'Student-safe projection of important_questions: published rows in the caller''s own scheme/branch/semester whose subject and module are still active; no source, generation, confidence or notes.';

revoke all on public.student_important_questions from anon, authenticated, service_role, public;
grant select on public.student_important_questions to authenticated;
