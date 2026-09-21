-- ============================================================================
-- ExamForge — Phase 33: dedicated PYQ domain
-- ----------------------------------------------------------------------------
-- Adds a separate Previous Year Question Paper domain, intentionally NOT using
-- document_sources / Notes / Resources. Primary hierarchy:
--   Branch -> Exam Year -> Exam Session -> PYQ Collection -> PYQ Files
-- Optional classification uses the existing canonical academic catalog only.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Tables
-- ----------------------------------------------------------------------------
create table public.pyq_collections (
  id                  uuid primary key default gen_random_uuid(),
  branch_id           uuid not null references public.branches (id) on delete restrict,
  exam_year           integer not null,
  exam_session        text not null,
  title               text not null,
  description         text,
  publication_status  text not null default 'draft',
  created_by          uuid not null references public.profiles (id) on delete restrict,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),

  constraint pyq_collections_year_valid check (exam_year between 2000 and 2100),
  constraint pyq_collections_session_valid check (exam_session in ('jan', 'jun', 'jul', 'dec', 'other')),
  constraint pyq_collections_publication_status_valid check (publication_status in ('draft', 'published', 'archived')),
  constraint pyq_collections_title_not_blank check (length(trim(title)) > 0),
  constraint pyq_collections_title_length check (char_length(title) <= 180),
  constraint pyq_collections_description_length check (description is null or char_length(description) <= 2000),
  constraint pyq_collections_branch_year_session_unique unique (branch_id, exam_year, exam_session)
);

comment on table public.pyq_collections is
  'Phase 33: PYQ collection organized by canonical branch + exam year + controlled exam session. Separate from document_sources.';
comment on column public.pyq_collections.exam_session is
  'Controlled simple month value for PYQs: jan, jun, jul, dec, other.';

create table public.pyq_files (
  id                  uuid primary key default gen_random_uuid(),
  collection_id       uuid not null references public.pyq_collections (id) on delete restrict,
  original_filename   text not null,
  title               text,
  storage_provider    text not null default 'r2',
  storage_key         text not null,
  mime_type           text not null default 'application/pdf',
  file_size           bigint not null,
  checksum            text not null,
  publication_status  text not null default 'draft',

  -- Optional post-upload classification; never required at upload time.
  scheme_id           uuid references public.schemes (id) on delete restrict,
  semester_id         uuid references public.semesters (id) on delete restrict,
  subject_id          uuid references public.subjects (id) on delete restrict,
  subject_code        text,
  source_name         text,
  description         text,

  uploaded_by         uuid not null references public.profiles (id) on delete restrict,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),

  constraint pyq_files_filename_not_blank check (length(trim(original_filename)) > 0),
  constraint pyq_files_title_length check (title is null or char_length(title) <= 180),
  constraint pyq_files_storage_provider_valid check (storage_provider = 'r2'),
  constraint pyq_files_storage_key_not_blank check (length(trim(storage_key)) > 0),
  constraint pyq_files_storage_key_server_path check (storage_key ~ '^pyqs/[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}\.pdf$'),
  constraint pyq_files_mime_pdf check (mime_type = 'application/pdf'),
  constraint pyq_files_size_positive check (file_size > 0),
  constraint pyq_files_checksum_sha256 check (checksum ~ '^[0-9a-f]{64}$'),
  constraint pyq_files_publication_status_valid check (publication_status in ('draft', 'published', 'archived')),
  constraint pyq_files_subject_code_length check (subject_code is null or char_length(subject_code) <= 40),
  constraint pyq_files_source_name_length check (source_name is null or char_length(source_name) <= 120),
  constraint pyq_files_description_length check (description is null or char_length(description) <= 2000),
  constraint pyq_files_classification_cascade check (
    (scheme_id is not null or (semester_id is null and subject_id is null))
    and (semester_id is not null or subject_id is null)
  )
);

comment on table public.pyq_files is
  'Phase 33: individual PDFs extracted from ZIP or multi-PDF upload. Private R2 key is never exposed to students.';
comment on column public.pyq_files.subject_code is
  'Optional admin-entered code for discovery when canonical subject classification is unknown.';

-- ----------------------------------------------------------------------------
-- 2. Indexes / duplicate prevention
-- ----------------------------------------------------------------------------
create index pyq_collections_branch_idx on public.pyq_collections (branch_id);
create index pyq_collections_year_session_idx on public.pyq_collections (exam_year desc, exam_session);
create index pyq_collections_publication_status_idx on public.pyq_collections (publication_status);
create index pyq_collections_created_at_idx on public.pyq_collections (created_at desc);

create index pyq_files_collection_idx on public.pyq_files (collection_id);
create index pyq_files_publication_status_idx on public.pyq_files (publication_status);
create index pyq_files_scheme_idx on public.pyq_files (scheme_id) where scheme_id is not null;
create index pyq_files_semester_idx on public.pyq_files (semester_id) where semester_id is not null;
create index pyq_files_subject_idx on public.pyq_files (subject_id) where subject_id is not null;
create index pyq_files_subject_code_idx on public.pyq_files (upper(subject_code)) where subject_code is not null;
create index pyq_files_created_at_idx on public.pyq_files (created_at desc);

create unique index pyq_files_storage_key_unique_idx on public.pyq_files (storage_key);
create unique index pyq_files_collection_checksum_unique_idx on public.pyq_files (collection_id, checksum);
create unique index pyq_files_collection_filename_unique_idx on public.pyq_files (collection_id, lower(original_filename));

-- ----------------------------------------------------------------------------
-- 3. Triggers: updated_at + optional classification integrity
-- ----------------------------------------------------------------------------
create trigger pyq_collections_set_updated_at
  before update on public.pyq_collections
  for each row execute function public.set_updated_at();

create trigger pyq_files_set_updated_at
  before update on public.pyq_files
  for each row execute function public.set_updated_at();

create or replace function public.validate_pyq_file_classification()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_branch_id uuid;
begin
  select c.branch_id into v_branch_id
  from public.pyq_collections c
  where c.id = new.collection_id;

  if v_branch_id is null then
    raise exception 'pyq collection does not exist' using errcode = '23503';
  end if;

  if new.scheme_id is null and (new.semester_id is not null or new.subject_id is not null) then
    raise exception 'scheme_id is required when semester_id or subject_id is set'
      using errcode = '23514', constraint = 'pyq_files_classification_cascade';
  end if;

  if new.semester_id is null and new.subject_id is not null then
    raise exception 'semester_id is required when subject_id is set'
      using errcode = '23514', constraint = 'pyq_files_classification_cascade';
  end if;

  if new.scheme_id is not null then
    perform 1 from public.schemes s where s.id = new.scheme_id and s.is_active;
    if not found then
      raise exception 'selected scheme is not active or does not exist' using errcode = '23503';
    end if;
  end if;

  if new.semester_id is not null then
    perform 1
    from public.semesters sem
    where sem.id = new.semester_id
      and sem.scheme_id = new.scheme_id
      and sem.branch_id = v_branch_id
      and sem.is_active;
    if not found then
      raise exception 'selected semester does not belong to the PYQ collection branch/scheme or is archived'
        using errcode = '23503';
    end if;
  end if;

  if new.subject_id is not null then
    perform 1
    from public.subjects sub
    where sub.id = new.subject_id
      and sub.scheme_id = new.scheme_id
      and sub.branch_id = v_branch_id
      and sub.semester_id = new.semester_id
      and sub.is_active;
    if not found then
      raise exception 'selected subject does not belong to the PYQ collection branch/scheme/semester or is archived'
        using errcode = '23503';
    end if;
  end if;

  new.original_filename = trim(new.original_filename);
  new.subject_code = nullif(upper(trim(coalesce(new.subject_code, ''))), '');
  new.title = nullif(trim(coalesce(new.title, '')), '');
  new.source_name = nullif(trim(coalesce(new.source_name, '')), '');
  new.description = nullif(trim(coalesce(new.description, '')), '');

  return new;
end;
$$;

comment on function public.validate_pyq_file_classification() is
  'Phase 33: enforces optional PYQ scheme/semester/subject classification against the canonical active academic catalog and the collection branch.';

create trigger pyq_files_validate_classification
  before insert or update of collection_id, original_filename, scheme_id, semester_id, subject_id, subject_code, title, source_name, description
  on public.pyq_files
  for each row execute function public.validate_pyq_file_classification();

-- ----------------------------------------------------------------------------
-- 4. Student-safe SECURITY DEFINER views (no storage keys/checksums)
-- ----------------------------------------------------------------------------
create or replace view public.student_pyq_collections
  with (security_invoker = false)
as
  select
    c.id,
    c.branch_id,
    b.code as branch_code,
    b.name as branch_name,
    c.exam_year,
    c.exam_session,
    c.title,
    c.description,
    c.created_at,
    c.updated_at,
    (
      select count(*)::integer
      from public.pyq_files f
      where f.collection_id = c.id
        and f.publication_status = 'published'
    ) as file_count
  from public.pyq_collections c
  join public.branches b on b.id = c.branch_id
  where c.publication_status = 'published'
    and b.is_active;

comment on view public.student_pyq_collections is
  'Student-safe published PYQ collections. All active branches are browseable; storage keys are not exposed.';

create or replace view public.student_pyq_files
  with (security_invoker = false)
as
  select
    f.id,
    f.collection_id,
    c.branch_id,
    b.code as branch_code,
    b.name as branch_name,
    c.exam_year,
    c.exam_session,
    c.title as collection_title,
    f.original_filename,
    f.title,
    f.mime_type,
    f.file_size,
    f.scheme_id,
    sch.name as scheme_name,
    f.semester_id,
    sem.number as semester_number,
    f.subject_id,
    sub.name as subject_name,
    coalesce(f.subject_code, sub.code) as subject_code,
    f.source_name,
    f.description,
    f.created_at,
    f.updated_at
  from public.pyq_files f
  join public.pyq_collections c on c.id = f.collection_id
  join public.branches b on b.id = c.branch_id
  left join public.schemes sch on sch.id = f.scheme_id
  left join public.semesters sem on sem.id = f.semester_id
  left join public.subjects sub on sub.id = f.subject_id
  where c.publication_status = 'published'
    and f.publication_status = 'published'
    and b.is_active
    and (f.scheme_id is null or sch.is_active)
    and (f.semester_id is null or sem.is_active)
    and (f.subject_id is null or sub.is_active);

comment on view public.student_pyq_files is
  'Student-safe published PYQ file projection. No storage key or checksum; optional inactive classification is hidden fail-safe.';

create or replace function public.get_student_pyq_file_key(p_file_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select f.storage_key
  from public.pyq_files f
  join public.pyq_collections c on c.id = f.collection_id
  join public.branches b on b.id = c.branch_id
  left join public.schemes sch on sch.id = f.scheme_id
  left join public.semesters sem on sem.id = f.semester_id
  left join public.subjects sub on sub.id = f.subject_id
  where f.id = p_file_id
    and (select auth.uid()) is not null
    and c.publication_status = 'published'
    and f.publication_status = 'published'
    and b.is_active
    and (f.scheme_id is null or sch.is_active)
    and (f.semester_id is null or sem.is_active)
    and (f.subject_id is null or sub.is_active)
  limit 1;
$$;

comment on function public.get_student_pyq_file_key(uuid) is
  'Phase 33: returns a private R2 key only for a published PYQ visible through the student PYQ rules. Used server-side for short-lived signed URLs.';

-- ----------------------------------------------------------------------------
-- 5. Dependency-aware permanent delete helpers
-- ----------------------------------------------------------------------------
create or replace function public.pyq_entity_dependents(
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

  if p_kind = 'collection' then
    return query
      select d.dependent, d.count from (
        select 'pyq_files'::text, count(*) from public.pyq_files where collection_id = p_id
      ) d(dependent, count)
      where d.count > 0;
  elsif p_kind = 'file' then
    -- Future AI/OCR extraction tables should be added here before enabling
    -- destructive deletes against those dependents.
    return;
  else
    raise exception 'unknown pyq entity kind: %', p_kind using errcode = '22023';
  end if;
end;
$$;

comment on function public.pyq_entity_dependents(text, uuid) is
  'Phase 33: real dependency counts for PYQ collection/file deletes. Admin-only; counts only, no row data.';

create or replace function public.delete_pyq_collection(p_collection_id uuid)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_blockers bigint;
  v_deleted integer;
begin
  if not public.is_admin() then
    raise exception 'admin privilege required' using errcode = '42501';
  end if;
  if p_collection_id is null then
    raise exception 'id is required' using errcode = '22004';
  end if;

  select coalesce(sum(count), 0) into v_blockers
  from public.pyq_entity_dependents('collection', p_collection_id);

  if v_blockers > 0 then
    raise exception 'cannot delete PYQ collection: % dependent file(s) exist; archive instead', v_blockers
      using errcode = '23503';
  end if;

  delete from public.pyq_collections where id = p_collection_id;
  get diagnostics v_deleted = row_count;
  if v_deleted = 0 then
    raise exception 'that PYQ collection no longer exists' using errcode = 'P0002';
  end if;
end;
$$;

comment on function public.delete_pyq_collection(uuid) is
  'Phase 33: deletes a PYQ collection only when it has zero files. Admin-gated; RLS/FK RESTRICT remain backstops.';

create or replace function public.delete_pyq_file(p_file_id uuid)
returns table (storage_key text, original_filename text)
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'admin privilege required' using errcode = '42501';
  end if;
  if p_file_id is null then
    raise exception 'id is required' using errcode = '22004';
  end if;

  return query
    delete from public.pyq_files f
    where f.id = p_file_id
    returning f.storage_key, f.original_filename;

  if not found then
    raise exception 'that PYQ file no longer exists' using errcode = 'P0002';
  end if;
end;
$$;

comment on function public.delete_pyq_file(uuid) is
  'Phase 33: admin-only permanent PYQ file row delete returning the private storage key for server-side R2 cleanup.';

-- ----------------------------------------------------------------------------
-- 6. Grants / RLS
-- ----------------------------------------------------------------------------
alter table public.pyq_collections enable row level security;
alter table public.pyq_files enable row level security;

revoke all on public.pyq_collections from public, anon, authenticated;
revoke all on public.pyq_files from public, anon, authenticated;
revoke all on public.student_pyq_collections from public, anon, authenticated, service_role;
revoke all on public.student_pyq_files from public, anon, authenticated, service_role;
revoke all on function public.get_student_pyq_file_key(uuid) from public, anon;
revoke all on function public.pyq_entity_dependents(text, uuid) from public, anon;
revoke all on function public.delete_pyq_collection(uuid) from public, anon;
revoke all on function public.delete_pyq_file(uuid) from public, anon;

grant select, insert, update, delete on public.pyq_collections to authenticated;
grant select, insert, update, delete on public.pyq_files to authenticated;
grant select on public.student_pyq_collections to authenticated;
grant select on public.student_pyq_files to authenticated;
grant execute on function public.get_student_pyq_file_key(uuid) to authenticated;
grant execute on function public.pyq_entity_dependents(text, uuid) to authenticated;
grant execute on function public.delete_pyq_collection(uuid) to authenticated;
grant execute on function public.delete_pyq_file(uuid) to authenticated;

create policy "pyq_collections: admins can read"
  on public.pyq_collections for select to authenticated
  using (public.is_admin());
create policy "pyq_collections: admins can insert"
  on public.pyq_collections for insert to authenticated
  with check (public.is_admin() and created_by = (select auth.uid()));
create policy "pyq_collections: admins can update"
  on public.pyq_collections for update to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy "pyq_collections: admins can delete"
  on public.pyq_collections for delete to authenticated
  using (public.is_admin());

create policy "pyq_files: admins can read"
  on public.pyq_files for select to authenticated
  using (public.is_admin());
create policy "pyq_files: admins can insert"
  on public.pyq_files for insert to authenticated
  with check (public.is_admin() and uploaded_by = (select auth.uid()));
create policy "pyq_files: admins can update"
  on public.pyq_files for update to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy "pyq_files: admins can delete"
  on public.pyq_files for delete to authenticated
  using (public.is_admin());
