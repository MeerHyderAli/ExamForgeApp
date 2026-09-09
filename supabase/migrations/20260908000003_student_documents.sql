-- ============================================================================
-- ExamForge — Phase 11A.1 (part 2): Student Corner foundation
-- ----------------------------------------------------------------------------
-- Students get READ access to PUBLISHED documents inside their own academic
-- scope through `public.student_documents`. No student UI renders it yet;
-- the data layer and the authorization are prepared here.
--
-- Design
--  * `document_sources` itself stays ADMIN-ONLY (Phase 11A/11A.1 policies and
--    grants are untouched). Students therefore can never select admin_notes,
--    storage_key, sha256, uploaded_by, error_message, original_filename or
--    processing internals — those columns are simply not reachable.
--  * `student_documents` is a view that (a) lists only student-safe columns
--    and (b) carries the authorization predicate itself:
--        publication_status = 'published'
--        AND the row's scheme/branch/semester equal the calling user's
--            onboarded profile.
--    It is a definer view on purpose: the base-table RLS ("admins only") must
--    NOT apply to it, and the predicate above is the entire access rule.
--    Everything else stays identical for admins (they read the base table).
--  * Signed URLs remain server-side: students never see storage_key. The
--    server re-checks the same scope through this view, then resolves the
--    key with the admin-independent `get_student_document_key()` helper —
--    a SECURITY DEFINER function that returns the key only when the caller
--    may see the document. No service-role usage anywhere.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Student-safe, self-authorizing view
-- ----------------------------------------------------------------------------
create view public.student_documents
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
    d.updated_at
  from public.document_sources d
  where d.publication_status = 'published'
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
  'Student-safe projection of document_sources: published rows in the caller''s own scheme/branch/semester only, without admin notes, storage keys, hashes, uploader or processing internals.';

-- Supabase default privileges grant ALL on new relations (views included) to
-- the API roles; strip everything and hand back SELECT only. Writes through
-- the view are therefore impossible for every API role.
revoke all on public.student_documents from anon, authenticated, service_role, public;
grant select on public.student_documents to authenticated;

-- ----------------------------------------------------------------------------
-- 2. Storage-key resolver for student signed URLs
-- ----------------------------------------------------------------------------
-- Returns the object key iff the caller is allowed to see the document
-- (same predicate as the view). Used only by the server before presigning;
-- the key itself is never returned to the browser.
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
  'Server-side helper: storage key of a published document inside the caller''s academic scope, else NULL. Never expose the result to clients.';

revoke execute on function public.get_student_document_key(uuid) from anon, public;
grant  execute on function public.get_student_document_key(uuid) to authenticated;

-- ----------------------------------------------------------------------------
-- 3. Index for the student read path
-- ----------------------------------------------------------------------------
-- Student Corner always filters on the full scope + published, then narrows
-- by type / subject and orders newest-first. One composite partial index
-- serves that whole family of queries; the 11A.1 single-column indexes keep
-- serving the admin filters.
create index document_sources_student_scope_idx
  on public.document_sources (scheme_id, branch_id, semester_id, document_type, subject_id, created_at desc)
  where publication_status = 'published';
