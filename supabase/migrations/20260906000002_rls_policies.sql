-- ============================================================================
-- ExamForge AI (VTU Prep AI) — Phase 3: Row Level Security & privileges
-- ============================================================================
--
-- Two layers of protection are used together:
--
--  1. TABLE / COLUMN PRIVILEGES (GRANT / REVOKE) decide which *operations* a
--     role may attempt at all. Supabase grants ALL on new public tables to
--     `anon` and `authenticated` by default — we revoke that and grant back
--     only what the app needs. The `service_role` (used by the admin client
--     for seeding / trusted jobs) keeps full access and bypasses RLS.
--
--  2. ROW LEVEL SECURITY policies decide which *rows* an allowed operation
--     may touch. All policies are scoped to `authenticated` and compare
--     against `(select auth.uid())` — the sub-select lets Postgres evaluate
--     it once per statement instead of once per row.
--
-- Summary
--   academic tables  : authenticated SELECT only (active rows); no writes.
--   profiles         : own row SELECT / UPDATE (limited columns); no INSERT
--                      (trigger creates it) / DELETE (cascade from auth).
--   generated_answers: own rows SELECT / INSERT / DELETE.
--   quizzes          : own rows SELECT / INSERT / DELETE.
--   quiz_attempts    : own rows SELECT / INSERT / UPDATE (to finish an
--                      in-progress attempt).
--   saved_answers    : own rows SELECT / INSERT (only for own answers) /
--                      DELETE.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 0. Lock down: anon gets nothing, authenticated starts from zero
-- ----------------------------------------------------------------------------
revoke all on all tables in schema public from anon, authenticated;

-- Trigger functions must not be callable directly by API roles.
revoke execute on function public.handle_new_user()          from anon, authenticated, public;
revoke execute on function public.handle_user_email_updated() from anon, authenticated, public;
revoke execute on function public.set_updated_at()           from anon, authenticated, public;

-- ============================================================================
-- 1. ACADEMIC HIERARCHY — public read-only reference data
-- ============================================================================
alter table public.schemes   enable row level security;
alter table public.branches  enable row level security;
alter table public.semesters enable row level security;
alter table public.subjects  enable row level security;
alter table public.modules   enable row level security;

grant select on public.schemes, public.branches, public.semesters,
                public.subjects, public.modules
  to authenticated;

-- Only active schemes / branches / subjects are visible to students.
-- Inactive rows are hidden rather than deleted so historical student data
-- (answers, quizzes) keeps its references intact.
create policy "schemes: authenticated can read active"
  on public.schemes for select to authenticated
  using (is_active);

create policy "branches: authenticated can read active"
  on public.branches for select to authenticated
  using (is_active);

create policy "semesters: authenticated can read"
  on public.semesters for select to authenticated
  using (true);

create policy "subjects: authenticated can read active"
  on public.subjects for select to authenticated
  using (is_active);

create policy "modules: authenticated can read"
  on public.modules for select to authenticated
  using (true);

-- No INSERT / UPDATE / DELETE policies and no such grants: academic data is
-- managed only through migrations / the service role.

-- ============================================================================
-- 2. PROFILES
-- ============================================================================
alter table public.profiles enable row level security;

-- Column-level UPDATE grant: `id`, `email`, `created_at`, `updated_at` are
-- managed by triggers / auth and cannot be changed through the API.
grant select on public.profiles to authenticated;
grant update (full_name, scheme_id, branch_id, semester_id, onboarding_completed)
  on public.profiles to authenticated;

create policy "profiles: users can read own"
  on public.profiles for select to authenticated
  using (id = (select auth.uid()));

create policy "profiles: users can update own"
  on public.profiles for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- No INSERT policy: rows are created by the on_auth_user_created trigger.
-- No DELETE policy: rows disappear via ON DELETE CASCADE from auth.users.

-- ============================================================================
-- 3. GENERATED ANSWERS
-- ============================================================================
alter table public.generated_answers enable row level security;

grant select, insert, delete on public.generated_answers to authenticated;

create policy "generated_answers: users can read own"
  on public.generated_answers for select to authenticated
  using (user_id = (select auth.uid()));

create policy "generated_answers: users can insert own"
  on public.generated_answers for insert to authenticated
  with check (user_id = (select auth.uid()));

create policy "generated_answers: users can delete own"
  on public.generated_answers for delete to authenticated
  using (user_id = (select auth.uid()));

-- ============================================================================
-- 4. QUIZZES
-- ============================================================================
alter table public.quizzes enable row level security;

grant select, insert, delete on public.quizzes to authenticated;

create policy "quizzes: users can read own"
  on public.quizzes for select to authenticated
  using (user_id = (select auth.uid()));

create policy "quizzes: users can insert own"
  on public.quizzes for insert to authenticated
  with check (user_id = (select auth.uid()));

create policy "quizzes: users can delete own"
  on public.quizzes for delete to authenticated
  using (user_id = (select auth.uid()));

-- ============================================================================
-- 5. QUIZ ATTEMPTS
-- ============================================================================
alter table public.quiz_attempts enable row level security;

-- UPDATE is needed to complete an in-progress attempt (score / answers /
-- completed_at). `quiz_id` and `user_id` are immutable via column grants.
grant select, insert on public.quiz_attempts to authenticated;
grant update (score, answers, completed_at) on public.quiz_attempts to authenticated;

create policy "quiz_attempts: users can read own"
  on public.quiz_attempts for select to authenticated
  using (user_id = (select auth.uid()));

-- An attempt can only be created for a quiz the user owns.
create policy "quiz_attempts: users can insert own"
  on public.quiz_attempts for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.quizzes q
      where q.id = quiz_id and q.user_id = (select auth.uid())
    )
  );

create policy "quiz_attempts: users can update own"
  on public.quiz_attempts for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- ============================================================================
-- 6. SAVED ANSWERS
-- ============================================================================
alter table public.saved_answers enable row level security;

grant select, insert, delete on public.saved_answers to authenticated;

create policy "saved_answers: users can read own"
  on public.saved_answers for select to authenticated
  using (user_id = (select auth.uid()));

-- Users may only bookmark answers they generated themselves.
create policy "saved_answers: users can insert own"
  on public.saved_answers for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.generated_answers ga
      where ga.id = generated_answer_id and ga.user_id = (select auth.uid())
    )
  );

create policy "saved_answers: users can delete own"
  on public.saved_answers for delete to authenticated
  using (user_id = (select auth.uid()));
