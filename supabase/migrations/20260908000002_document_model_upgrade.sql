-- ============================================================================
-- ExamForge — Phase 11A.1: document management model upgrade
-- ----------------------------------------------------------------------------
-- Forward-only, data-preserving upgrade of public.document_sources.
--
-- What changes and why
--  * Scope: VTU syllabi are semester-wide and PYQs may be combined, so
--    scheme/branch/semester become the mandatory scope and subject/module are
--    conditional. Existing rows are back-filled from their subject.
--  * Types: 'question_paper' → 'pyq'; new 'important_questions'.
--  * Metadata: title (display name), original_filename (renamed file_name),
--    description, admin_notes (never student-facing), source attribution.
--  * PYQ session: exam_month (june|december) → exam_session
--    (jan|jun|jul|dec|other|unknown), optional; exam_year optional.
--  * Lifecycle: publication_status (draft|published|archived) is separate
--    from processing_status (pending|processing|ready|failed, renamed from
--    `status`). Nothing student-facing reads either yet.
--  * Files: PDF, JPEG, PNG.
--  * Dedup: checksum → sha256 (nullable for future tolerance; the app always
--    writes it). Unique per (semester, sha256) instead of (subject, checksum)
--    so a combined semester-level file and its subject-level copy cannot
--    both exist. The one-paper-per-session index is dropped (combined and
--    undated papers are now legal).
--  * No hard delete: the DELETE grant/policy is removed; documents are
--    archived instead. A column-scoped UPDATE grant enables publish/archive.
--
-- Migration strategy for existing rows (decision, see docs/HANDOFF.md):
--  * publication_status = 'draft'   — nothing has ever been student-visible;
--                                      an admin publishes explicitly.
--  * processing_status  = mapping of the old status:
--        uploaded → pending, extracting|extracted|analyzing → processing,
--        processed → ready, failed → failed.
--  * analysis_enabled   = true       — they are syllabus / pyq documents.
--  * title              = original file name (admins can retitle later).
--  * legacy syllabi     = subject_id cleared (semester-wide model); the
--                          original subject is appended to admin_notes.
--  * storage_key, sha256, uploaded_by, timestamps are untouched, so every
--    existing R2 object stays addressable and signed URLs keep working.
--
-- Processing status (intended use, Phase 11B): documents with
-- analysis_enabled = true are inserted as 'pending'; a server-side job later
-- moves them to 'processing' → 'ready' | 'failed' (error_message set only
-- when failed). Documents with analysis_enabled = false (direct important
-- questions) are inserted as 'ready' because nothing needs to happen to
-- them. Publication is orthogonal: a 'ready' document may still be 'draft'.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Drop constraints / indexes that encode the old model
-- ----------------------------------------------------------------------------
alter table public.document_sources
  drop constraint document_sources_type_valid,
  drop constraint document_sources_status_valid,
  drop constraint document_sources_mime_valid,
  drop constraint document_sources_file_name_not_blank,
  drop constraint document_sources_checksum_sha256,
  drop constraint document_sources_exam_month_valid,
  drop constraint document_sources_exam_metadata_matches_type,
  drop constraint document_sources_error_only_when_failed;

drop index public.document_sources_subject_checksum_unique_idx;
drop index public.document_sources_question_paper_session_unique_idx;
drop index public.document_sources_status_idx;

-- ----------------------------------------------------------------------------
-- 2. Renames (data preserved)
-- ----------------------------------------------------------------------------
alter table public.document_sources rename column file_name  to original_filename;
alter table public.document_sources rename column checksum   to sha256;
alter table public.document_sources rename column exam_month to exam_session;
alter table public.document_sources rename column status     to processing_status;

-- ----------------------------------------------------------------------------
-- 3. New columns
-- ----------------------------------------------------------------------------
alter table public.document_sources
  add column scheme_id          uuid,
  add column branch_id          uuid,
  add column semester_id        uuid,
  add column module_id          uuid references public.modules (id) on delete restrict,
  add column title              text,
  add column description        text,
  add column admin_notes        text,
  add column source_type        text not null default 'unknown',
  add column source_name        text,
  add column source_url         text,
  add column publication_status text not null default 'draft',
  add column analysis_enabled   boolean not null default true;

-- ----------------------------------------------------------------------------
-- 4. Back-fill existing rows
-- ----------------------------------------------------------------------------
update public.document_sources d
set scheme_id   = s.scheme_id,
    branch_id   = s.branch_id,
    semester_id = s.semester_id
from public.subjects s
where s.id = d.subject_id;

update public.document_sources
set title = original_filename
where title is null;

update public.document_sources
set document_type = 'pyq'
where document_type = 'question_paper';

update public.document_sources
set exam_session = case exam_session when 'june' then 'jun' when 'december' then 'dec' else exam_session end;

update public.document_sources
set processing_status = case processing_status
  when 'uploaded'   then 'pending'
  when 'extracting' then 'processing'
  when 'extracted'  then 'processing'
  when 'analyzing'  then 'processing'
  when 'processed'  then 'ready'
  else processing_status            -- 'failed' stays
end;

-- ----------------------------------------------------------------------------
-- 5. Tighten columns now that data is consistent
-- ----------------------------------------------------------------------------
alter table public.document_sources
  alter column scheme_id   set not null,
  alter column branch_id   set not null,
  alter column semester_id set not null,
  alter column title       set not null,
  alter column subject_id  drop not null,
  alter column sha256      drop not null,
  alter column processing_status set default 'pending';

-- Phase 11A forced every syllabus under one subject. Under the corrected
-- model a syllabus is semester-wide, so detach it and keep the original
-- subject in admin_notes (the R2 key is unchanged, so nothing is lost).
update public.document_sources d
set admin_notes = concat_ws(E'\n', d.admin_notes,
      'Migrated from Phase 11A: originally filed under subject '
      || coalesce(s.code || ' — ', '') || s.name || ' (' || s.id || ').'),
    subject_id  = null
from public.subjects s
where s.id = d.subject_id and d.document_type = 'syllabus';

-- Academic relationships (same composite-FK pattern as subjects/modules):
--   semester must belong to (scheme, branch); subject must belong to the
--   semester; module must belong to the subject.
alter table public.document_sources
  add constraint document_sources_scheme_id_fkey
    foreign key (scheme_id) references public.schemes (id) on delete restrict,
  add constraint document_sources_branch_id_fkey
    foreign key (branch_id) references public.branches (id) on delete restrict,
  add constraint document_sources_semester_id_fkey
    foreign key (semester_id) references public.semesters (id) on delete restrict,
  add constraint document_sources_semester_matches_scheme_branch
    foreign key (semester_id, scheme_id, branch_id)
    references public.semesters (id, scheme_id, branch_id) on delete restrict,
  add constraint document_sources_subject_matches_semester
    foreign key (subject_id, semester_id)
    references public.subjects (id, semester_id) on delete restrict,
  add constraint document_sources_module_matches_subject
    foreign key (module_id, subject_id)
    references public.modules (id, subject_id) on delete restrict;

-- ----------------------------------------------------------------------------
-- 6. CHECK constraints for the new model
-- ----------------------------------------------------------------------------
alter table public.document_sources
  add constraint document_sources_type_valid
    check (document_type in ('syllabus', 'pyq', 'important_questions')),

  -- Scope rules per type. (module ⇒ subject is enforced for every type.)
  add constraint document_sources_module_requires_subject
    check (module_id is null or subject_id is not null),
  add constraint document_sources_scope_matches_type check (
    (document_type = 'syllabus'            and subject_id is null and module_id is null)
    or
    (document_type = 'pyq'                 and module_id is null)
    or
    (document_type = 'important_questions')
  ),

  add constraint document_sources_title_length
    check (length(trim(title)) between 1 and 200),
  add constraint document_sources_original_filename_length
    check (length(trim(original_filename)) between 1 and 255),
  add constraint document_sources_description_length
    check (description is null or length(description) <= 2000),
  add constraint document_sources_admin_notes_length
    check (admin_notes is null or length(admin_notes) <= 4000),

  add constraint document_sources_mime_valid
    check (mime_type in ('application/pdf', 'image/jpeg', 'image/png')),
  add constraint document_sources_sha256_hex
    check (sha256 is null or sha256 ~ '^[0-9a-f]{64}$'),

  add constraint document_sources_exam_session_valid
    check (exam_session is null or exam_session in ('jan', 'jun', 'jul', 'dec', 'other', 'unknown')),
  -- Exam metadata only makes sense on PYQs (both remain optional there).
  add constraint document_sources_exam_metadata_only_for_pyq
    check (document_type = 'pyq' or (exam_session is null and exam_year is null)),

  add constraint document_sources_source_type_valid
    check (source_type in ('official', 'faculty', 'examforge', 'external', 'unknown')),
  add constraint document_sources_source_name_length
    check (source_name is null or length(trim(source_name)) between 1 and 200),
  add constraint document_sources_source_url_format
    check (source_url is null or (length(source_url) <= 2048 and source_url ~ '^https?://')),

  add constraint document_sources_publication_status_valid
    check (publication_status in ('draft', 'published', 'archived')),
  add constraint document_sources_processing_status_valid
    check (processing_status in ('pending', 'processing', 'ready', 'failed')),
  add constraint document_sources_error_only_when_failed
    check (processing_status = 'failed' or error_message is null);

-- ----------------------------------------------------------------------------
-- 7. Indexes for the new query patterns
-- ----------------------------------------------------------------------------
-- Exact-duplicate protection: the same bytes at most once per semester
-- (covers subject-level and semester-level copies alike). NULL sha256 rows
-- are ignored by the unique index, so legacy/hash-less rows never collide.
create unique index document_sources_semester_sha256_unique_idx
  on public.document_sources (semester_id, sha256)
  where sha256 is not null;

create index document_sources_semester_id_idx         on public.document_sources (semester_id);
create index document_sources_scheme_branch_idx       on public.document_sources (scheme_id, branch_id);
create index document_sources_module_id_idx           on public.document_sources (module_id) where module_id is not null;
create index document_sources_publication_status_idx  on public.document_sources (publication_status);
create index document_sources_processing_status_idx   on public.document_sources (processing_status);

-- ----------------------------------------------------------------------------
-- 8. Comments
-- ----------------------------------------------------------------------------
comment on table  public.document_sources is
  'Admin-managed academic source files (syllabus, PYQ, important questions) as PDF/JPEG/PNG. Bytes live in private object storage; this is metadata only.';
comment on column public.document_sources.title is
  'Human-readable display name (never the raw filename).';
comment on column public.document_sources.original_filename is
  'Name of the uploaded file, for admin reference only.';
comment on column public.document_sources.admin_notes is
  'Internal admin notes. Must never be returned to students.';
comment on column public.document_sources.sha256 is
  'SHA-256 (hex) of the uploaded bytes; NULL only for rows whose hash is unknown.';
comment on column public.document_sources.publication_status is
  'draft → published → archived (archived is recoverable; there is no hard delete).';
comment on column public.document_sources.processing_status is
  'Phase 11B pipeline state: pending → processing → ready | failed. Independent of publication_status.';
comment on column public.document_sources.analysis_enabled is
  'Whether future extraction/AI analysis should process this document (false for directly uploaded important questions).';

-- ----------------------------------------------------------------------------
-- 9. Privileges & RLS: no hard delete; scoped UPDATE for lifecycle/metadata
-- ----------------------------------------------------------------------------
drop policy "document_sources: admins can delete" on public.document_sources;
revoke delete on public.document_sources from authenticated;

-- Admins may edit descriptive metadata and the publication lifecycle. The
-- academic scope, storage pointers, hash, uploader and processing columns
-- are NOT updatable through the API (processing belongs to a server job in
-- Phase 11B and will get its own scoped grant then).
grant update (title, description, admin_notes, source_type, source_name, source_url, publication_status)
  on public.document_sources to authenticated;

create policy "document_sources: admins can update"
  on public.document_sources for update to authenticated
  using (public.is_admin())
  with check (public.is_admin());
