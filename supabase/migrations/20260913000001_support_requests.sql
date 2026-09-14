-- ============================================================================
-- ExamForge — Help, support, and resource requests (Phase 25)
-- ----------------------------------------------------------------------------
-- Private, student-submitted requests. This workflow is intentionally separate
-- from AI, academic-result facts, preparation analytics, and Student Corner
-- documents. It stores neither credentials nor attachments. Resource requests
-- may reference the student's current academic scope at submission time; that
-- scope is retained on the request and is never retroactively reassigned when
-- a profile changes.
-- ============================================================================

create table public.support_requests (
  id                        uuid primary key default gen_random_uuid(),
  user_id                   uuid not null references public.profiles (id) on delete cascade,
  request_type              text not null,
  title                     text not null,
  description               text not null,
  status                    text not null default 'OPEN',
  priority                  text not null default 'NORMAL',

  -- Student-visible resolution text and staff-only working notes are separate.
  student_visible_response  text,
  internal_note             text,

  -- Bug / feature-specific facts. They remain NULL for unrelated request types.
  bug_expected_behavior     text,
  bug_reproduction_details  text,
  feature_why_useful        text,

  -- Resource request context, captured at submission time when applicable.
  resource_type             text,
  scheme_id                 uuid references public.schemes (id) on delete restrict,
  branch_id                 uuid references public.branches (id) on delete restrict,
  semester_id               uuid references public.semesters (id) on delete restrict,
  subject_id                uuid references public.subjects (id) on delete restrict,
  module_id                 uuid references public.modules (id) on delete restrict,
  requested_session         text,
  requested_year            integer,

  resolved_at               timestamptz,
  closed_at                 timestamptz,
  created_at                timestamptz not null default now(),
  updated_at                timestamptz not null default now(),

  constraint support_requests_type_valid
    check (request_type in ('BUG_REPORT', 'ACCOUNT_HELP', 'RESOURCE_REQUEST', 'FEATURE_REQUEST', 'GENERAL_HELP')),
  constraint support_requests_status_valid
    check (status in ('OPEN', 'IN_PROGRESS', 'WAITING_FOR_STUDENT', 'RESOLVED', 'CLOSED')),
  constraint support_requests_priority_valid
    check (priority in ('LOW', 'NORMAL', 'HIGH')),
  constraint support_requests_title_valid
    check (length(trim(title)) between 1 and 160),
  constraint support_requests_description_valid
    check (length(trim(description)) between 1 and 4000),
  constraint support_requests_student_response_length
    check (student_visible_response is null or length(trim(student_visible_response)) between 1 and 4000),
  constraint support_requests_internal_note_length
    check (internal_note is null or length(trim(internal_note)) between 1 and 4000),
  constraint support_requests_bug_expected_length
    check (bug_expected_behavior is null or length(trim(bug_expected_behavior)) between 1 and 2000),
  constraint support_requests_bug_reproduction_length
    check (bug_reproduction_details is null or length(trim(bug_reproduction_details)) between 1 and 4000),
  constraint support_requests_feature_why_length
    check (feature_why_useful is null or length(trim(feature_why_useful)) between 1 and 2000),
  constraint support_requests_resource_type_valid
    check (resource_type is null or resource_type in ('NOTES', 'IMPORTANT_QUESTIONS', 'PREVIOUS_YEAR_PAPERS', 'SOLUTIONS', 'STUDY_MATERIAL')),
  constraint support_requests_requested_session_valid
    check (requested_session is null or requested_session in ('jan', 'jun', 'jul', 'dec', 'other', 'unknown')),
  constraint support_requests_requested_year_valid
    check (requested_year is null or requested_year between 2000 and 2100),

  -- Keep the academic hierarchy internally consistent when it is recorded.
  constraint support_requests_semester_matches_scheme_branch
    foreign key (semester_id, scheme_id, branch_id)
    references public.semesters (id, scheme_id, branch_id) on delete restrict,
  constraint support_requests_subject_matches_semester
    foreign key (subject_id, semester_id)
    references public.subjects (id, semester_id) on delete restrict,
  constraint support_requests_module_matches_subject
    foreign key (module_id, subject_id)
    references public.modules (id, subject_id) on delete restrict,
  constraint support_requests_module_requires_subject
    check (module_id is null or subject_id is not null),

  -- Request-type fields must never be smuggled onto an unrelated request.
  constraint support_requests_type_metadata_matches
    check (
      (
        request_type = 'BUG_REPORT'
        and bug_expected_behavior is not null
        and feature_why_useful is null
        and resource_type is null
        and scheme_id is null and branch_id is null and semester_id is null
        and subject_id is null and module_id is null
        and requested_session is null and requested_year is null
      )
      or (
        request_type = 'FEATURE_REQUEST'
        and feature_why_useful is not null
        and bug_expected_behavior is null and bug_reproduction_details is null
        and resource_type is null
        and scheme_id is null and branch_id is null and semester_id is null
        and subject_id is null and module_id is null
        and requested_session is null and requested_year is null
      )
      or (
        request_type = 'RESOURCE_REQUEST'
        and resource_type is not null
        and scheme_id is not null and branch_id is not null and semester_id is not null
        and bug_expected_behavior is null and bug_reproduction_details is null
        and feature_why_useful is null
      )
      or (
        request_type in ('ACCOUNT_HELP', 'GENERAL_HELP')
        and bug_expected_behavior is null and bug_reproduction_details is null
        and feature_why_useful is null and resource_type is null
        and scheme_id is null and branch_id is null and semester_id is null
        and subject_id is null and module_id is null
        and requested_session is null and requested_year is null
      )
    )
);

comment on table public.support_requests is
  'Phase 25: private in-app student help, bug, feature, and resource requests. Not a support chat, ticket attachment store, AI input, or academic-performance record.';
comment on column public.support_requests.internal_note is
  'Admin-only working note. Deliberately omitted from student_support_requests.';
comment on column public.support_requests.student_visible_response is
  'Admin response that the request owner may read in the in-app request detail.';
comment on column public.support_requests.scheme_id is
  'Resource-request academic scope at creation time; it is retained historically and is never inferred from a later profile selection.';

create index support_requests_user_updated_idx
  on public.support_requests (user_id, updated_at desc);
create index support_requests_status_updated_idx
  on public.support_requests (status, updated_at desc);
create index support_requests_type_status_updated_idx
  on public.support_requests (request_type, status, updated_at desc);

create trigger support_requests_set_updated_at
  before update on public.support_requests
  for each row execute function public.set_updated_at();

-- The insert contract is intentionally narrow even if a client bypasses the
-- UI: ownership comes from auth.uid() and staff workflow fields begin at their
-- documented defaults. Column grants are the first boundary; this trigger is
-- the database invariant behind them.
create or replace function public.enforce_support_request_insert()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.user_id <> (select auth.uid()) then
    raise exception 'support request ownership must match the signed-in user' using errcode = '42501';
  end if;
  if new.status <> 'OPEN' or new.priority <> 'NORMAL'
    or new.student_visible_response is not null or new.internal_note is not null
    or new.resolved_at is not null or new.closed_at is not null then
    raise exception 'support request staff fields are server controlled' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger support_requests_enforce_insert
  before insert on public.support_requests
  for each row execute function public.enforce_support_request_insert();

-- Explicit lifecycle: admins may retain a status while adding a response/note,
-- but cannot make arbitrary state jumps. Timestamp fields are server-derived.
create or replace function public.apply_support_request_lifecycle()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not (select public.is_admin()) then
    raise exception 'admin access required' using errcode = '42501';
  end if;

  if new.status <> old.status and not (
    (old.status = 'OPEN' and new.status in ('IN_PROGRESS', 'WAITING_FOR_STUDENT', 'RESOLVED', 'CLOSED'))
    or (old.status = 'IN_PROGRESS' and new.status in ('WAITING_FOR_STUDENT', 'RESOLVED', 'CLOSED'))
    or (old.status = 'WAITING_FOR_STUDENT' and new.status in ('IN_PROGRESS', 'RESOLVED', 'CLOSED'))
    or (old.status = 'RESOLVED' and new.status in ('IN_PROGRESS', 'CLOSED'))
  ) then
    raise exception 'invalid support request status transition' using errcode = '22023';
  end if;

  if new.status = 'RESOLVED' and old.status <> 'RESOLVED' then
    new.resolved_at = now();
  elsif new.status not in ('RESOLVED', 'CLOSED') then
    new.resolved_at = null;
  end if;

  if new.status = 'CLOSED' and old.status <> 'CLOSED' then
    new.closed_at = now();
  elsif new.status <> 'CLOSED' then
    new.closed_at = null;
  end if;

  return new;
end;
$$;

create trigger support_requests_apply_lifecycle
  before update on public.support_requests
  for each row execute function public.apply_support_request_lifecycle();

-- ---------------------------------------------------------------------------
-- RLS and narrow database privileges
-- ---------------------------------------------------------------------------
-- Students insert only their own facts. They cannot directly select the base
-- table (which contains internal_note), change any request, or set staff
-- fields. Admin reads use the admin-only view below; updates are RLS-restricted
-- to public.is_admin().
alter table public.support_requests enable row level security;
revoke all on public.support_requests from anon, authenticated;

-- `id` is needed by INSERT ... RETURNING id; `status` is needed by the
-- optimistic admin UPDATE predicate. Both are student-visible facts, while
-- sensitive staff fields stay inaccessible on the base table. RLS still
-- limits these columns to the request owner (or admins).
grant select (id, status) on public.support_requests to authenticated;
grant insert (
  user_id, request_type, title, description,
  bug_expected_behavior, bug_reproduction_details, feature_why_useful,
  resource_type, scheme_id, branch_id, semester_id, subject_id, module_id,
  requested_session, requested_year
) on public.support_requests to authenticated;
grant update (status, priority, student_visible_response, internal_note) on public.support_requests to authenticated;

create policy "support_requests: students insert own"
  on public.support_requests for insert to authenticated
  with check (user_id = (select auth.uid()));

create policy "support_requests: students read own id/status"
  on public.support_requests for select to authenticated
  using (user_id = (select auth.uid()) or public.is_admin());

create policy "support_requests: admins update"
  on public.support_requests for update to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- SECURITY DEFINER views are deliberately explicit rather than exposing the
-- base table's `internal_note` column to every authenticated role. The caller
-- identity remains available through auth.uid()/is_admin().
create view public.student_support_requests
with (security_barrier = true, security_invoker = false)
as
select
  r.id,
  r.request_type,
  r.title,
  r.description,
  r.status,
  r.priority,
  r.student_visible_response,
  r.bug_expected_behavior,
  r.bug_reproduction_details,
  r.feature_why_useful,
  r.resource_type,
  r.requested_session,
  r.requested_year,
  r.resolved_at,
  r.closed_at,
  r.created_at,
  r.updated_at,
  s.name as scheme_name,
  b.name as branch_name,
  sem.number as semester_number,
  sub.name as subject_name,
  sub.code as subject_code,
  mod.name as module_name,
  mod.number as module_number
from public.support_requests r
left join public.schemes s on s.id = r.scheme_id
left join public.branches b on b.id = r.branch_id
left join public.semesters sem on sem.id = r.semester_id
left join public.subjects sub on sub.id = r.subject_id
left join public.modules mod on mod.id = r.module_id
where r.user_id = (select auth.uid());

create view public.admin_support_requests
with (security_barrier = true, security_invoker = false)
as
select
  r.*,
  p.full_name as requester_name,
  p.email as requester_email,
  s.name as scheme_name,
  b.name as branch_name,
  sem.number as semester_number,
  sub.name as subject_name,
  sub.code as subject_code,
  mod.name as module_name,
  mod.number as module_number
from public.support_requests r
join public.profiles p on p.id = r.user_id
left join public.schemes s on s.id = r.scheme_id
left join public.branches b on b.id = r.branch_id
left join public.semesters sem on sem.id = r.semester_id
left join public.subjects sub on sub.id = r.subject_id
left join public.modules mod on mod.id = r.module_id
where (select public.is_admin());

revoke all on public.student_support_requests, public.admin_support_requests from public, anon, authenticated;
grant select on public.student_support_requests to authenticated;
grant select on public.admin_support_requests to authenticated;

comment on view public.student_support_requests is
  'Student-safe private projection of support requests. It intentionally excludes user_id and internal_note.';
comment on view public.admin_support_requests is
  'Admin-only support request projection with internal_note and requester identity.';
