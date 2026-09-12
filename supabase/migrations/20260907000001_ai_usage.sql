-- ============================================================================
-- ExamForge — AI usage tracking (Phase 6)
-- ----------------------------------------------------------------------------
-- One row per AI generation *attempt* (answer or quiz), used to enforce
-- per-user daily limits (AI_MAX_ANSWERS_PER_DAY / AI_MAX_QUIZZES_PER_DAY).
--
-- Why a separate table instead of counting generated_answers / quizzes?
--   * Attempts are recorded BEFORE the provider call, so failed or abandoned
--     generations still count — a user cannot burn provider quota for free.
--   * Rows are append-only from the user's side: they can read and insert
--     their own rows but never update or delete them, so limits cannot be
--     reset by deleting history (generated_answers / quizzes are deletable).
--   * Keeps the product tables free of accounting concerns.
--
-- Deliberately minimal: no provider/model/token columns (those are logged
-- server-side only, never tied to user rows).
-- ============================================================================

create table public.ai_usage (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles (id) on delete cascade,
  operation  text not null,
  created_at timestamptz not null default now(),

  constraint ai_usage_operation_check check (operation in ('answer', 'quiz'))
);

comment on table public.ai_usage is
  'Append-only log of AI generation attempts per user, used for daily rate limits.';

-- Serves "count my <operation> rows in the last 24h" — the only query pattern.
create index ai_usage_user_operation_created_idx
  on public.ai_usage (user_id, operation, created_at desc);

-- ----------------------------------------------------------------------------
-- RLS: users may read and append their own rows only. No UPDATE / DELETE.
-- ----------------------------------------------------------------------------
alter table public.ai_usage enable row level security;

-- Supabase default privileges grant ALL to the API roles on new tables;
-- start from zero (same convention as 20260906000002_rls_policies.sql).
revoke all on public.ai_usage from anon, authenticated;

grant select, insert on public.ai_usage to authenticated;

create policy "ai_usage: users can read own"
  on public.ai_usage for select to authenticated
  using (user_id = (select auth.uid()));

create policy "ai_usage: users can insert own"
  on public.ai_usage for insert to authenticated
  with check (user_id = (select auth.uid()));
