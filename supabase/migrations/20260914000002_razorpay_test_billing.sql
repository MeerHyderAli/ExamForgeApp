-- ============================================================================
-- ExamForge — Phase 27: Razorpay Test Mode billing lifecycle
-- ----------------------------------------------------------------------------
-- Razorpay remains an adapter. `subscriptions` stays the provider-neutral
-- entitlement source and only verified/server-authorised lifecycle writes can
-- make a record ACTIVE. No payment credential is stored here.
--
-- A narrow server-to-database mutation token is deliberately distinct from an
-- admin override. The deployment operator provisions its high-entropy value
-- into a no-client-grant table; without it lifecycle writes fail closed.
-- ============================================================================


-- Billing offer/product metadata is intentionally separate from the FREE/PLUS
-- authorization plan. Nullable fields keep the Phase 26 provider-neutral
-- records valid until a payment provider manages them.
alter table public.subscriptions
  add column billing_interval text,
  add column provider_plan_id text,
  add column checkout_session_id uuid,
  add column provider_status text,
  add column checkout_verified_at timestamptz,
  add column last_provider_event_id text,
  add column last_provider_event_at timestamptz;

alter table public.subscriptions
  add constraint subscriptions_billing_interval_valid
    check (billing_interval is null or billing_interval in ('MONTHLY', 'SEMESTER', 'ANNUAL')),
  add constraint subscriptions_provider_plan_id_valid
    check (provider_plan_id is null or length(btrim(provider_plan_id)) between 1 and 255),
  add constraint subscriptions_provider_status_valid
    check (provider_status is null or length(btrim(provider_status)) between 1 and 100),
  add constraint subscriptions_last_event_id_valid
    check (last_provider_event_id is null or length(btrim(last_provider_event_id)) between 1 and 255);

comment on column public.subscriptions.billing_interval is
  'Commercial offer interval. It maps to PLUS but is never an authorization plan.';
comment on column public.subscriptions.provider_plan_id is
  'Provider product reference retained for reconciliation only; entitlement code never reads it.';
comment on column public.subscriptions.provider_status is
  'Last provider lifecycle value for diagnosis only; normalized status remains the entitlement input.';

-- A short, server-created claim serializes browser requests before an external
-- subscription is created. It is not a payment record and cannot grant Plus.
create table public.billing_checkout_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  billing_interval text not null check (billing_interval in ('MONTHLY', 'SEMESTER', 'ANNUAL')),
  provider text not null default 'razorpay' check (provider = 'razorpay'),
  provider_plan_id text,
  provider_subscription_id text,
  state text not null default 'CREATING' check (state in ('CREATING', 'READY', 'ABANDONED')),
  expires_at timestamptz not null default (now() + interval '30 minutes'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint billing_checkout_sessions_plan_id_valid check (provider_plan_id is null or length(btrim(provider_plan_id)) between 1 and 255),
  constraint billing_checkout_sessions_subscription_id_valid check (provider_subscription_id is null or length(btrim(provider_subscription_id)) between 1 and 255)
);
create trigger billing_checkout_sessions_set_updated_at
  before update on public.billing_checkout_sessions
  for each row execute function public.set_updated_at();
alter table public.billing_checkout_sessions enable row level security;
revoke all on public.billing_checkout_sessions from anon, authenticated, public;

-- Persistent event idempotency/audit. Store the signed raw body fingerprint,
-- not the raw payload, which can contain provider payment/customer fields.
create table public.billing_webhook_events (
  id uuid primary key default gen_random_uuid(),
  provider text not null check (provider = 'razorpay'),
  provider_event_id text not null check (length(btrim(provider_event_id)) between 1 and 255),
  event_type text not null check (length(btrim(event_type)) between 1 and 120),
  provider_subscription_id text,
  subscription_id uuid references public.subscriptions(id) on delete set null,
  occurred_at timestamptz,
  payload_fingerprint text not null check (payload_fingerprint ~ '^[0-9a-f]{32}$'),
  outcome text not null check (outcome in ('RECEIVED', 'APPLIED', 'IGNORED', 'STALE')),
  outcome_reason text,
  received_at timestamptz not null default now(),
  processed_at timestamptz
);
create unique index billing_webhook_events_provider_event_unique
  on public.billing_webhook_events (provider, provider_event_id);
create index billing_webhook_events_subscription_received_idx
  on public.billing_webhook_events (subscription_id, received_at desc);
alter table public.billing_webhook_events enable row level security;
revoke all on public.billing_webhook_events from anon, authenticated, public;

-- The sole record is populated by a privileged operator during deployment with
-- the high-entropy EXAMFORGE_BILLING_MUTATION_TOKEN value. This is an internal
-- writer capability, not a Razorpay/payment credential. It has no client grants
-- and no in-app setup endpoint, preventing an admin/user from enrolling a token.
create table public.billing_mutation_token_config (
  singleton boolean primary key default true check (singleton),
  token_value text not null check (length(token_value) between 32 and 512),
  configured_at timestamptz not null default now()
);
alter table public.billing_mutation_token_config enable row level security;
revoke all on public.billing_mutation_token_config from anon, authenticated, public;
comment on table public.billing_mutation_token_config is
  'Deployment-provisioned internal writer capability for the narrowly scoped billing event RPC. No application/admin write path exists.';

-- Make checkout session references auditable after the session table exists.
alter table public.subscriptions
  add constraint subscriptions_checkout_session_id_fkey
  foreign key (checkout_session_id) references public.billing_checkout_sessions(id) on delete set null;
create unique index subscriptions_checkout_session_unique
  on public.subscriptions (checkout_session_id) where checkout_session_id is not null;

-- Account surface includes lifecycle/offer data, but never provider IDs, plan
-- IDs, payment references, event ids, or payment amounts.
create or replace view public.my_subscription_status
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
    s.updated_at,
    s.billing_interval
  from public.subscriptions s
  where s.user_id = (select auth.uid());
revoke all on public.my_subscription_status from anon, authenticated, service_role, public;
grant select on public.my_subscription_status to authenticated;

-- Admin diagnostic projection. It is a read-only view restricted by the
-- existing database-backed is_admin() predicate; it is not an entitlement
-- override or subscription writer.
create view public.admin_billing_subscriptions
  with (security_invoker = false)
as
  select
    s.id,
    s.user_id,
    p.full_name as user_name,
    p.email as user_email,
    s.plan,
    s.billing_interval,
    s.provider,
    s.provider_subscription_id,
    s.provider_plan_id,
    s.status,
    s.provider_status,
    s.starts_at,
    s.ends_at,
    s.cancel_at_period_end,
    s.cancelled_at,
    s.checkout_verified_at,
    s.last_provider_event_id,
    s.last_provider_event_at,
    s.created_at,
    s.updated_at
  from public.subscriptions s
  join public.profiles p on p.id = s.user_id
  where public.is_admin();
revoke all on public.admin_billing_subscriptions from anon, authenticated, service_role, public;
grant select on public.admin_billing_subscriptions to authenticated;

-- ---------------------------------------------------------------------------
-- Authenticated checkout-claim functions. They can only create non-entitling
-- PAST_DUE records for auth.uid(), never set status/plan/user IDs supplied by
-- a browser. The verified-event function below is the sole ACTIVE writer.
-- ---------------------------------------------------------------------------
create function public.billing_claim_checkout(p_billing_interval text)
returns table (
  checkout_session_id uuid,
  checkout_state text,
  provider_subscription_id text,
  subscription_status text
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_existing public.subscriptions%rowtype;
  v_session public.billing_checkout_sessions%rowtype;
begin
  if v_user_id is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;
  if p_billing_interval not in ('MONTHLY', 'SEMESTER', 'ANNUAL') then
    raise exception 'invalid billing interval' using errcode = '22023';
  end if;

  select * into v_existing
  from public.subscriptions
  where user_id = v_user_id
    and status in ('TRIALING', 'ACTIVE', 'PAST_DUE', 'PAUSED')
  order by updated_at desc, created_at desc, id desc
  limit 1
  for update;
  if found then
    return query select v_existing.checkout_session_id, 'EXISTING'::text, v_existing.provider_subscription_id, v_existing.status;
    return;
  end if;

  select * into v_session
  from public.billing_checkout_sessions
  where user_id = v_user_id and state = 'CREATING' and expires_at > now()
  order by created_at desc
  limit 1
  for update;
  if found then
    return query select v_session.id, v_session.state, v_session.provider_subscription_id, null::text;
    return;
  end if;

  insert into public.billing_checkout_sessions (user_id, billing_interval)
  values (v_user_id, p_billing_interval)
  returning * into v_session;
  -- `CLAIMED` tells the server that this invocation created the session. A
  -- later concurrent invocation receives stored `CREATING` and must not make
  -- a second provider subscription.
  return query select v_session.id, 'CLAIMED'::text, null::text, null::text;
end;
$$;
revoke execute on function public.billing_claim_checkout(text) from anon, public;
grant execute on function public.billing_claim_checkout(text) to authenticated;

create function public.billing_set_checkout_plan(p_checkout_session_id uuid, p_provider_plan_id text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
begin
  if v_user_id is null then raise exception 'authentication required' using errcode = '42501'; end if;
  if p_provider_plan_id !~ '^plan_[A-Za-z0-9]+$' then raise exception 'invalid provider plan' using errcode = '22023'; end if;
  update public.billing_checkout_sessions
     set provider_plan_id = p_provider_plan_id
   where id = p_checkout_session_id
     and user_id = v_user_id
     and state = 'CREATING'
     and expires_at > now();
  if not found then raise exception 'checkout session unavailable' using errcode = 'P0002'; end if;
  return true;
end;
$$;
revoke execute on function public.billing_set_checkout_plan(uuid, text) from anon, public;
grant execute on function public.billing_set_checkout_plan(uuid, text) to authenticated;

create function public.billing_attach_checkout_subscription(
  p_checkout_session_id uuid,
  p_provider_subscription_id text,
  p_provider_plan_id text
)
returns table (
  provider_subscription_id text,
  subscription_status text
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_session public.billing_checkout_sessions%rowtype;
  v_subscription public.subscriptions%rowtype;
begin
  if v_user_id is null then raise exception 'authentication required' using errcode = '42501'; end if;
  if p_provider_subscription_id !~ '^sub_[A-Za-z0-9]+$' or p_provider_plan_id !~ '^plan_[A-Za-z0-9]+$' then
    raise exception 'invalid provider reference' using errcode = '22023';
  end if;
  select * into v_session from public.billing_checkout_sessions
   where id = p_checkout_session_id and user_id = v_user_id and state = 'CREATING'
     and expires_at > now() and provider_plan_id = p_provider_plan_id
   for update;
  if not found then raise exception 'checkout session unavailable' using errcode = 'P0002'; end if;

  -- A webhook can arrive after Razorpay creates the provider subscription but
  -- before this browser request writes locally. Reusing exactly this owned
  -- session/subscription is safe; any other collision is rejected below.
  select s.* into v_subscription from public.subscriptions s
   where s.provider = 'razorpay' and s.provider_subscription_id = p_provider_subscription_id
   limit 1 for update;
  if found then
    if v_subscription.user_id = v_user_id and v_subscription.checkout_session_id = v_session.id
       and v_subscription.provider_plan_id = p_provider_plan_id then
      return query select v_subscription.provider_subscription_id, v_subscription.status;
      return;
    end if;
    raise exception 'provider subscription already belongs to another checkout' using errcode = '23505';
  end if;

  update public.billing_checkout_sessions
     set provider_subscription_id = p_provider_subscription_id, state = 'READY'
   where id = v_session.id;
  insert into public.subscriptions (
    user_id, plan, billing_interval, provider, provider_subscription_id,
    provider_plan_id, checkout_session_id, provider_status, status, starts_at, ends_at
  ) values (
    v_user_id, 'PLUS', v_session.billing_interval, 'razorpay', p_provider_subscription_id,
    p_provider_plan_id, v_session.id, 'created', 'PAST_DUE', now(), now() + interval '30 minutes'
  ) returning * into v_subscription;
  return query select v_subscription.provider_subscription_id, v_subscription.status;
exception when unique_violation then
  -- The unique current-subscription index is the final concurrent-request
  -- guard. Do not create another provider/local entitlement record.
  raise exception 'current subscription already exists' using errcode = '23505';
end;
$$;
revoke execute on function public.billing_attach_checkout_subscription(uuid, text, text) from anon, public;
grant execute on function public.billing_attach_checkout_subscription(uuid, text, text) to authenticated;

create function public.billing_get_checkout_subscription(p_checkout_session_id uuid)
returns table (
  provider_subscription_id text,
  provider_plan_id text,
  billing_interval text,
  subscription_status text
)
language sql
stable
security definer
set search_path = ''
as $$
  select s.provider_subscription_id, s.provider_plan_id, s.billing_interval, s.status
  from public.subscriptions s
  where s.checkout_session_id = p_checkout_session_id
    and s.user_id = (select auth.uid())
  limit 1;
$$;
revoke execute on function public.billing_get_checkout_subscription(uuid) from anon, public;
grant execute on function public.billing_get_checkout_subscription(uuid) to authenticated;

create function public.billing_get_manageable_subscription()
returns table (
  provider_subscription_id text,
  provider_plan_id text,
  billing_interval text,
  subscription_status text
)
language sql
stable
security definer
set search_path = ''
as $$
  select s.provider_subscription_id, s.provider_plan_id, s.billing_interval, s.status
  from public.subscriptions s
  where s.user_id = (select auth.uid())
    and s.provider = 'razorpay'
    and s.status in ('TRIALING', 'ACTIVE', 'PAST_DUE', 'PAUSED')
  order by s.updated_at desc, s.created_at desc, s.id desc
  limit 1;
$$;
revoke execute on function public.billing_get_manageable_subscription() from anon, public;
grant execute on function public.billing_get_manageable_subscription() to authenticated;

-- No secret value is exposed: creation routes can preflight this and surface a
-- setup message instead of opening a checkout that cannot be synchronized.
create function public.billing_mutation_token_is_configured()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.billing_mutation_token_config where singleton);
$$;
revoke execute on function public.billing_mutation_token_is_configured() from public;
grant execute on function public.billing_mutation_token_is_configured() to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Verified provider event application. The Next webhook handler first verifies
-- Razorpay's raw-body HMAC. This function separately verifies the narrowly
-- scoped server mutation token before recording idempotency and mutating state.
-- Thus a browser cannot call this function to mark a subscription ACTIVE.
-- ---------------------------------------------------------------------------
create function public.billing_apply_razorpay_event(
  p_provider_event_id text,
  p_raw_body text,
  p_mutation_token text
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_body jsonb;
  v_event_type text;
  v_provider_subscription_id text;
  v_provider_plan_id text;
  v_provider_status text;
  v_user_raw text;
  v_session_raw text;
  v_user_id uuid;
  v_session_id uuid;
  v_subscription public.subscriptions%rowtype;
  v_session public.billing_checkout_sessions%rowtype;
  v_event_id uuid;
  v_occurred_at timestamptz;
  v_normalized_status text;
  v_stale boolean := false;
  v_cancel_at_period_end boolean := false;
  v_start_at timestamptz;
  v_end_at timestamptz;
begin
  if p_provider_event_id is null or p_provider_event_id !~ '^[A-Za-z0-9_:-]{1,255}$' then
    raise exception 'billing event rejected' using errcode = '22023';
  end if;
  if p_mutation_token is null or not exists (
    select 1 from public.billing_mutation_token_config c
    where c.singleton and c.token_value = p_mutation_token
  ) then
    raise exception 'billing event rejected' using errcode = '42501';
  end if;
  begin
    v_body := p_raw_body::jsonb;
  exception when others then
    -- A signature-valid but malformed/future provider payload cannot mutate
    -- entitlement state. Persist/acknowledge it once instead of retrying it.
    insert into public.billing_webhook_events (provider, provider_event_id, event_type, payload_fingerprint, outcome, outcome_reason)
    values ('razorpay', p_provider_event_id, 'unparseable', md5(p_raw_body), 'IGNORED', 'invalid_json')
    on conflict (provider, provider_event_id) do nothing returning id into v_event_id;
    if v_event_id is null then return 'DUPLICATE'; end if;
    return 'IGNORED';
  end;
  v_event_type := coalesce(v_body ->> 'event', '');
  v_provider_subscription_id := coalesce(v_body #>> '{payload,subscription,entity,id}', '');
  v_provider_plan_id := coalesce(v_body #>> '{payload,subscription,entity,plan_id}', '');
  v_provider_status := lower(coalesce(v_body #>> '{payload,subscription,entity,status}', ''));
  if coalesce(v_body ->> 'created_at', '') ~ '^[0-9]{1,12}$' then
    v_occurred_at := to_timestamp((v_body ->> 'created_at')::double precision);
  else
    v_occurred_at := now();
  end if;
  v_user_raw := coalesce(v_body #>> '{payload,subscription,entity,notes,examforge_user_id}', '');
  v_session_raw := coalesce(v_body #>> '{payload,subscription,entity,notes,examforge_checkout_session_id}', '');
  if v_user_raw ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then v_user_id := v_user_raw::uuid; end if;
  if v_session_raw ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then v_session_id := v_session_raw::uuid; end if;

  insert into public.billing_webhook_events (
    provider, provider_event_id, event_type, provider_subscription_id,
    occurred_at, payload_fingerprint, outcome
  ) values (
    'razorpay', p_provider_event_id, left(coalesce(v_event_type, 'unknown'), 120),
    nullif(v_provider_subscription_id, ''), v_occurred_at,
    md5(p_raw_body), 'RECEIVED'
  ) on conflict (provider, provider_event_id) do nothing returning id into v_event_id;
  if v_event_id is null then return 'DUPLICATE'; end if;

  if v_event_type not in (
    'subscription.authenticated', 'subscription.activated', 'subscription.charged',
    'subscription.pending', 'subscription.halted', 'subscription.cancelled',
    'subscription.completed', 'subscription.paused', 'subscription.resumed',
    'subscription.updated', 'subscription.checkout_verified'
  ) then
    update public.billing_webhook_events set outcome='IGNORED', outcome_reason='unsupported_event', processed_at=now() where id=v_event_id;
    return 'IGNORED';
  end if;
  if v_provider_subscription_id !~ '^sub_[A-Za-z0-9]+$' then
    update public.billing_webhook_events set outcome='IGNORED', outcome_reason='invalid_provider_subscription_id', processed_at=now() where id=v_event_id;
    return 'IGNORED';
  end if;

  select s.* into v_subscription from public.subscriptions s
   where s.provider='razorpay' and s.provider_subscription_id=v_provider_subscription_id
   limit 1 for update;
  if not found and v_session_id is not null then
    select * into v_session from public.billing_checkout_sessions
      where id=v_session_id and user_id=v_user_id and provider='razorpay'
        and provider_plan_id=v_provider_plan_id
      limit 1 for update;
    if found then
      insert into public.subscriptions (
        user_id, plan, billing_interval, provider, provider_subscription_id,
        provider_plan_id, checkout_session_id, provider_status, status, starts_at, ends_at
      ) values (
        v_session.user_id, 'PLUS', v_session.billing_interval, 'razorpay',
        v_provider_subscription_id, v_provider_plan_id, v_session.id,
        v_provider_status, 'PAST_DUE', now(), now() + interval '30 minutes'
      ) returning * into v_subscription;
      update public.billing_checkout_sessions set provider_subscription_id=v_provider_subscription_id, state='READY' where id=v_session.id;
    end if;
  end if;
  if not found then
    update public.billing_webhook_events set outcome='IGNORED', outcome_reason='unknown_subscription', processed_at=now() where id=v_event_id;
    return 'IGNORED';
  end if;
  if v_user_id is null or v_user_id <> v_subscription.user_id
     or v_session_id is null or v_session_id <> v_subscription.checkout_session_id
     or v_provider_plan_id <> coalesce(v_subscription.provider_plan_id, '') then
    update public.billing_webhook_events set subscription_id=v_subscription.id, outcome='IGNORED', outcome_reason='ownership_or_plan_mismatch', processed_at=now() where id=v_event_id;
    return 'IGNORED';
  end if;
  if v_subscription.last_provider_event_at is not null and v_occurred_at < v_subscription.last_provider_event_at then
    update public.billing_webhook_events set subscription_id=v_subscription.id, outcome='STALE', outcome_reason='out_of_order_event', processed_at=now() where id=v_event_id;
    return 'STALE';
  end if;

  case v_provider_status
    when 'active' then v_normalized_status := 'ACTIVE';
    when 'paused' then v_normalized_status := 'PAUSED';
    when 'cancelled' then v_normalized_status := 'CANCELLED';
    when 'completed', 'expired' then v_normalized_status := 'EXPIRED';
    when 'created', 'authenticated', 'pending', 'halted' then v_normalized_status := 'PAST_DUE';
    else v_normalized_status := 'PAST_DUE';
  end case;
  if coalesce(v_body #>> '{payload,subscription,entity,current_start}', '') ~ '^[0-9]{1,12}$' then
    v_start_at := to_timestamp((v_body #>> '{payload,subscription,entity,current_start}')::double precision);
  end if;
  if coalesce(v_body #>> '{payload,subscription,entity,current_end}', '') ~ '^[0-9]{1,12}$' then
    v_end_at := to_timestamp((v_body #>> '{payload,subscription,entity,current_end}')::double precision);
  end if;
  if v_normalized_status = 'ACTIVE' and (v_start_at is null or v_end_at is null or v_end_at <= v_start_at) then
    v_normalized_status := 'PAST_DUE';
  end if;
  begin v_cancel_at_period_end := coalesce((v_body #>> '{payload,subscription,entity,has_scheduled_changes}')::boolean, false); exception when others then v_cancel_at_period_end := false; end;

  update public.subscriptions
     set status=v_normalized_status,
         provider_status=nullif(v_provider_status, ''),
         starts_at=coalesce(v_start_at, starts_at),
         ends_at=coalesce(v_end_at, ends_at),
         cancel_at_period_end=v_cancel_at_period_end,
         cancelled_at=case when v_normalized_status='CANCELLED' then coalesce(cancelled_at, now()) else null end,
         checkout_verified_at=case when v_event_type='subscription.checkout_verified' then now() else checkout_verified_at end,
         last_provider_event_id=p_provider_event_id,
         last_provider_event_at=v_occurred_at
   where id=v_subscription.id;
  update public.billing_webhook_events set subscription_id=v_subscription.id, outcome='APPLIED', processed_at=now() where id=v_event_id;
  return 'APPLIED';
end;
$$;
revoke execute on function public.billing_apply_razorpay_event(text, text, text) from public;
grant execute on function public.billing_apply_razorpay_event(text, text, text) to anon, authenticated;

-- Existing entitlement functions remain the only feature gate. Scheduled
-- cancellation stays ACTIVE through its paid period; immediate CANCELLED,
-- PAST_DUE, PAUSED, EXPIRED and unknown provider states are never entitled.
create or replace function public.has_plus_entitlement()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.subscriptions s
    where s.user_id = (select auth.uid())
      and s.plan = 'PLUS'
      and s.status in ('TRIALING', 'ACTIVE')
      and s.starts_at <= now()
      and s.ends_at > now()
  );
$$;
revoke execute on function public.has_plus_entitlement() from anon, public;
grant execute on function public.has_plus_entitlement() to authenticated;

-- Preserve the stable resolver contract while selecting the most recently
-- observed lifecycle record. It intentionally exposes no Razorpay fields.
create or replace function public.get_my_entitlement_state()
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
  select s.plan, s.status, s.starts_at, s.ends_at
  from lateral (
    select plan, status, starts_at, ends_at
    from public.subscriptions
    where user_id = (select auth.uid())
    order by updated_at desc, created_at desc, id desc
    limit 1
  ) s right join lateral (select 1) always_one on true;
$$;
revoke execute on function public.get_my_entitlement_state() from anon, public;
grant execute on function public.get_my_entitlement_state() to authenticated;
