-- ============================================================================
-- ExamForge — Phase 11A: admin role + academic source documents
-- ----------------------------------------------------------------------------
-- 1. profiles.role        — database-backed authorization ('student'|'admin').
-- 2. public.is_admin()    — SECURITY DEFINER helper used by RLS policies.
-- 3. document_sources     — metadata for syllabus / question-paper PDFs whose
--                           bytes live in object storage (Cloudflare R2).
--
-- Design notes
--  * `role` is a CHECK-constrained text column (project convention: no
--    Postgres enums). Existing rows and the signup trigger default to
--    'student' via the column default — the trigger is NOT modified.
--  * Users can never write `role`: the profiles UPDATE grant is column-scoped
--    (full_name, scheme_id, branch_id, semester_id, onboarding_completed) and
--    `role` is deliberately not added to it. Promotion is a manual SQL step
--    run by the project owner (see docs/SETUP.md).
--  * `is_admin()` runs as definer so document policies can consult
--    `profiles` without recursing through the profiles SELECT policy. It only
--    ever reveals a boolean about the CALLER.
--  * Only admins can read or manage document_sources in Phase 11A. Students
--    get no grant at all (raw PDFs are not a student-facing feature yet).
--  * Processing statuses beyond 'uploaded' are reserved for later phases;
--    nothing in this phase transitions them.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. profiles.role
-- ----------------------------------------------------------------------------
alter table public.profiles
  add column role text not null default 'student';

alter table public.profiles
  add constraint profiles_role_valid check (role in ('student', 'admin'));

comment on column public.profiles.role is
  'Authorization role: student (default) or admin. Never writable through the API.';

-- Cheap lookup for the admin policies below.
create index profiles_role_admin_idx on public.profiles (id) where role = 'admin';

-- ----------------------------------------------------------------------------
-- 2. is_admin() — "is the calling user an admin?"
-- ----------------------------------------------------------------------------
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = (select auth.uid())
      and p.role = 'admin'
  );
$$;

comment on function public.is_admin() is
  'True when the current auth.uid() has profiles.role = ''admin''. Used by RLS.';

revoke execute on function public.is_admin() from anon, public;
grant  execute on function public.is_admin() to authenticated;

-- ----------------------------------------------------------------------------
-- 3. document_sources
-- ----------------------------------------------------------------------------
create table public.document_sources (
  id                uuid primary key default gen_random_uuid(),
  subject_id        uuid not null references public.subjects (id) on delete restrict,
  document_type     text not null,

  file_name         text not null,
  storage_provider  text not null default 'r2',
  storage_key       text not null,
  file_size         bigint not null,
  mime_type         text not null default 'application/pdf',
  checksum          text not null,

  exam_month        text,
  exam_year         integer,

  status            text not null default 'uploaded',
  error_message     text,

  -- Deleting an admin account must not erase the academic dataset:
  -- demote / reassign first (RESTRICT), rather than cascading.
  uploaded_by       uuid not null references public.profiles (id) on delete restrict,

  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),

  constraint document_sources_type_valid
    check (document_type in ('syllabus', 'question_paper')),
  constraint document_sources_status_valid
    check (status in ('uploaded', 'extracting', 'extracted', 'analyzing', 'processed', 'failed')),
  constraint document_sources_provider_valid
    check (storage_provider in ('r2')),
  constraint document_sources_mime_valid
    check (mime_type = 'application/pdf'),
  constraint document_sources_file_name_not_blank
    check (length(trim(file_name)) between 1 and 255),
  constraint document_sources_storage_key_not_blank
    check (length(storage_key) between 1 and 512),
  constraint document_sources_storage_key_unique unique (storage_key),
  constraint document_sources_file_size_positive
    check (file_size > 0),
  -- SHA-256, lowercase hex
  constraint document_sources_checksum_sha256
    check (checksum ~ '^[0-9a-f]{64}$'),
  constraint document_sources_exam_month_valid
    check (exam_month is null or exam_month in ('june', 'december')),
  constraint document_sources_exam_year_valid
    check (exam_year is null or exam_year between 2000 and 2100),
  -- Question papers REQUIRE an exam session; syllabi must not carry one.
  constraint document_sources_exam_metadata_matches_type check (
    (document_type = 'question_paper' and exam_month is not null and exam_year is not null)
    or
    (document_type = 'syllabus' and exam_month is null and exam_year is null)
  ),
  -- error_message is only meaningful for failed documents.
  constraint document_sources_error_only_when_failed
    check (status = 'failed' or error_message is null)
);

comment on table public.document_sources is
  'Admin-managed academic source PDFs (syllabus, previous-year question papers). Bytes live in object storage; this is metadata only.';
comment on column public.document_sources.storage_key is
  'Deterministic object key in the storage provider (never derived from the original file name).';
comment on column public.document_sources.checksum is
  'SHA-256 (hex) of the uploaded bytes; used for exact-duplicate detection.';

create trigger document_sources_set_updated_at
  before update on public.document_sources
  for each row execute function public.set_updated_at();

-- Duplicate protection -------------------------------------------------------
-- The same bytes may not be uploaded twice for the same subject.
create unique index document_sources_subject_checksum_unique_idx
  on public.document_sources (subject_id, checksum);

-- One question paper per (subject, session). Corrected papers replace the
-- old one by deleting it first. Syllabi are not session-scoped and may have
-- several revisions, so only the checksum rule applies to them.
create unique index document_sources_question_paper_session_unique_idx
  on public.document_sources (subject_id, exam_year, exam_month)
  where document_type = 'question_paper';

-- Query patterns: per-subject listing, status/type filters, newest first.
create index document_sources_subject_id_idx   on public.document_sources (subject_id);
create index document_sources_status_idx       on public.document_sources (status);
create index document_sources_type_idx         on public.document_sources (document_type);
create index document_sources_created_at_idx   on public.document_sources (created_at desc);
create index document_sources_uploaded_by_idx  on public.document_sources (uploaded_by);

-- ----------------------------------------------------------------------------
-- RLS: admins only. Students have no privileges on this table at all.
-- ----------------------------------------------------------------------------
alter table public.document_sources enable row level security;

revoke all on public.document_sources from anon, authenticated;

-- No UPDATE grant in this phase: nothing edits metadata or transitions
-- status yet. Later phases add a scoped grant (status, error_message).
grant select, insert, delete on public.document_sources to authenticated;

create policy "document_sources: admins can read"
  on public.document_sources for select to authenticated
  using (public.is_admin());

create policy "document_sources: admins can insert as themselves"
  on public.document_sources for insert to authenticated
  with check (public.is_admin() and uploaded_by = (select auth.uid()));

create policy "document_sources: admins can delete"
  on public.document_sources for delete to authenticated
  using (public.is_admin());
