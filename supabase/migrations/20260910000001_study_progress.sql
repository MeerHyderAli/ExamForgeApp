-- ============================================================================
-- ExamForge — Study progress (Phase 16)
-- ----------------------------------------------------------------------------
-- Persistent record of EXPLICIT study-workflow completions (today: Study Plan
-- tasks). This is workflow history, NOT academic evidence:
--   * quiz/exam results stay in quiz_attempts (never copied here);
--   * generated/saved answers stay in their own tables;
--   * performance analytics (Phase 12A/13) do not read this table.
--
-- Identity & repeatability
--   task_key is the planner's deterministic task id
--   (`${TYPE}:${subjectId|-}:${moduleId|-}`). A task can legitimately be
--   completed again on a later day, so idempotency is per (user, task_key,
--   completed_on): a second click / retry / refresh on the same day is a
--   no-op, while completing the same task next week creates a new history
--   row. `completed_on` is derived server-side (UTC date) — never from the
--   client.
--
-- Retention: rows are kept indefinitely (personal study history); the UI
-- reads a bounded recent window. Deleting the profile cascades.
-- ============================================================================

create table public.study_progress (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references public.profiles (id) on delete cascade,
  activity_type  text not null,
  task_type      text,
  task_key       text not null,
  subject_id     uuid references public.subjects (id) on delete restrict,
  module_id      uuid references public.modules (id) on delete restrict,
  completed_at   timestamptz not null default now(),
  completed_on   date not null default (now() at time zone 'utc')::date,
  created_at     timestamptz not null default now(),

  constraint study_progress_activity_type_valid
    check (activity_type in ('study_task')),
  constraint study_progress_task_type_valid
    check (task_type is null or task_type in
      ('PRACTICE_QUIZ', 'REVIEW_IMPORTANT_QUESTIONS', 'REVIEW_SAVED_ANSWERS', 'STUDY_MATERIAL', 'REVIEW_MODULE')),
  constraint study_progress_task_key_format
    check (task_key ~ '^[A-Z_]+:([0-9a-f-]{36}|-):([0-9a-f-]{36}|-)$'),
  -- a module always implies its subject, and must belong to it
  constraint study_progress_module_requires_subject
    check (module_id is null or subject_id is not null),
  constraint study_progress_module_matches_subject
    foreign key (module_id, subject_id)
    references public.modules (id, subject_id)
    on delete restrict,
  constraint study_progress_once_per_day unique (user_id, task_key, completed_on)
);

comment on table public.study_progress is
  'Phase 16: explicit study-workflow completions (study plan tasks). Not academic performance; quiz/exam results live in quiz_attempts.';

-- "my recent history" and "my completions today" are the only query patterns.
create index study_progress_user_completed_idx
  on public.study_progress (user_id, completed_at desc);

-- ----------------------------------------------------------------------------
-- RLS: own rows only. Students may read, add and remove (undo) their own
-- completions; there is no UPDATE path (a completion is not editable) and no
-- admin access — this is personal data.
-- ----------------------------------------------------------------------------
alter table public.study_progress enable row level security;
revoke all on public.study_progress from anon, authenticated;
grant select, insert, delete on public.study_progress to authenticated;

create policy "study_progress: users can read own"
  on public.study_progress for select to authenticated
  using (user_id = (select auth.uid()));

create policy "study_progress: users can insert own"
  on public.study_progress for insert to authenticated
  with check (user_id = (select auth.uid()));

create policy "study_progress: users can delete own"
  on public.study_progress for delete to authenticated
  using (user_id = (select auth.uid()));
