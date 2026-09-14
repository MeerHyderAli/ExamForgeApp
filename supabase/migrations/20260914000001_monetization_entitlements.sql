-- ============================================================================
-- ExamForge — Phase 26: provider-neutral plans, subscriptions and entitlements
-- ----------------------------------------------------------------------------
-- This migration deliberately does NOT introduce payment collection,
-- checkout, webhooks, provider SDKs, ad scripts, or a service-role bypass.
-- Payment/product lifecycle work is deferred to Phase 27. Application code
-- resolves one safe entitlement DTO through get_my_entitlement_state(); it
-- never reads a payment-provider subscription id or trusts client plan state.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Provider-neutral subscription lifecycle (write path intentionally absent)
-- ----------------------------------------------------------------------------
create table public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  plan text not null check (plan in ('FREE', 'PLUS')),
  status text not null check (status in ('TRIALING', 'ACTIVE', 'PAST_DUE', 'CANCELLED', 'EXPIRED', 'PAUSED')),
  -- Generic identifiers: payment providers/products are not modelled here.
  provider text not null check (length(btrim(provider)) between 1 and 100),
  provider_subscription_id text not null check (length(btrim(provider_subscription_id)) between 1 and 255),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  cancel_at_period_end boolean not null default false,
  cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint subscriptions_dates_valid check (ends_at > starts_at),
  constraint subscriptions_cancelled_at_valid check (cancelled_at is null or cancelled_at >= starts_at)
);

comment on table public.subscriptions is
  'Provider-neutral subscription lifecycle records. Phase 26 has no application write path: provider/payment lifecycle processing is deferred.';
comment on column public.subscriptions.plan is
  'Authorization plan, not a billing interval or product. Future monthly/semester/annual products map to PLUS unless explicitly changed.';

create unique index subscriptions_provider_subscription_id_unique
  on public.subscriptions (provider, provider_subscription_id);
-- A user may have historical rows, but only one in-flight/current lifecycle row.
create unique index subscriptions_one_current_per_user
  on public.subscriptions (user_id)
  where status in ('TRIALING', 'ACTIVE', 'PAST_DUE', 'PAUSED');
create index subscriptions_user_updated_idx on public.subscriptions (user_id, updated_at desc);

create trigger subscriptions_set_updated_at
  before update on public.subscriptions
  for each row execute function public.set_updated_at();

alter table public.subscriptions enable row level security;
-- Supabase default table privileges are permissive; clients cannot create,
-- mutate or directly read payment-provider subscription records.
revoke all on public.subscriptions from anon, authenticated, public;

-- ----------------------------------------------------------------------------
-- 2. Safe self-service projections and database gate for premium documents
-- ----------------------------------------------------------------------------
-- The view intentionally omits provider and provider_subscription_id. It is
-- account/status information only; it is not consumed by feature authorization.
create view public.my_subscription_status
  with (security_invoker = false)
as
  select
    s.plan,
    s.status,
    s.starts_at,
    s.ends_at,
    s.cancel_at_period_end,
    s.cancelled_at,
    s.created_at,
    s.updated_at
  from public.subscriptions s
  where s.user_id = (select auth.uid());

comment on view public.my_subscription_status is
  'Safe account projection of the signed-in user''s subscription lifecycle. It excludes provider identifiers and grants no entitlement itself.';
revoke all on public.my_subscription_status from anon, authenticated, service_role, public;
grant select on public.my_subscription_status to authenticated;

-- Only a currently-valid Plus TRIALING/ACTIVE row unlocks premium resources.
-- A missing, expired, paused, past-due or cancelled record is always false.
create function public.has_plus_entitlement()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.subscriptions s
    where s.user_id = (select auth.uid())
      and s.plan = 'PLUS'
      and s.status in ('TRIALING', 'ACTIVE')
      and s.starts_at <= now()
      and s.ends_at > now()
  );
$$;

comment on function public.has_plus_entitlement() is
  'Fail-closed DB predicate for premium-resource access. Only current Plus trial/active subscriptions pass.';
revoke execute on function public.has_plus_entitlement() from anon, public;
grant execute on function public.has_plus_entitlement() to authenticated;

-- Server resolver input. auth.uid(), not an argument, identifies the owner.
-- Returning exactly one scalar row lets an unavailable/malformed source fail
-- closed in the application resolver without exposing provider identifiers.
create function public.get_my_entitlement_state()
returns table (
  subscription_plan text,
  subscription_status text,
  subscription_starts_at timestamptz,
  subscription_ends_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    s.plan,
    s.status,
    s.starts_at,
    s.ends_at
  from lateral (
    select plan, status, starts_at, ends_at
    from public.subscriptions
    where user_id = (select auth.uid())
    order by updated_at desc, created_at desc, id desc
    limit 1
  ) s
  right join lateral (select 1) always_one on true;
$$;

comment on function public.get_my_entitlement_state() is
  'Trusted source for the server entitlement resolver. Caller identity is auth.uid(); unavailable/malformed/non-current data resolves to Free in app code.';
revoke execute on function public.get_my_entitlement_state() from anon, public;
grant execute on function public.get_my_entitlement_state() to authenticated;

-- ----------------------------------------------------------------------------
-- 3. Resource classification and server-side access enforcement
-- ----------------------------------------------------------------------------
-- Existing rows default to CORE/free. There is no student write path. The
-- existing admin upload flow may classify a new document; broad historical
-- bulk/edit tooling is intentionally deferred.
alter table public.document_sources
  add column resource_access text not null default 'CORE'
  constraint document_sources_resource_access_valid check (resource_access in ('CORE', 'PREMIUM'));

comment on column public.document_sources.resource_access is
  'CORE is available to every scoped student; PREMIUM requires current Plus entitlement. Existing documents defaulted to CORE in Phase 26.';

-- This projection and the signed-url resolver are BOTH redefined. A React
-- filter alone would not protect object keys or signed URLs.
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
  'Student-safe projection of published documents in the caller''s academic scope. CORE is free; PREMIUM requires the fail-closed has_plus_entitlement() database predicate.';
revoke all on public.student_documents from anon, authenticated, service_role, public;
grant select on public.student_documents to authenticated;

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
  'Server-side storage-key resolver for CORE or currently entitled PREMIUM resources in the caller''s scope; returns NULL otherwise.';
revoke execute on function public.get_student_document_key(uuid) from anon, public;
grant execute on function public.get_student_document_key(uuid) to authenticated;

create index document_sources_student_premium_scope_idx
  on public.document_sources (scheme_id, branch_id, semester_id, resource_access, document_type, subject_id, created_at desc)
  where publication_status = 'published';
