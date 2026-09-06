-- ============================================================================
-- ExamForge AI (VTU Prep AI) — Phase 3: initial database schema
-- ============================================================================
--
-- Creates the core tables, constraints, foreign keys, indexes, and triggers.
-- Row Level Security policies live in the next migration
-- (20260906000002_rls_policies.sql); academic seed data in the one after.
--
-- Academic hierarchy:   scheme → branch → semester → subject → module
-- Student data:         profiles, generated_answers, quizzes, quiz_attempts,
--                       saved_answers
--
-- Design notes
--  * UUID primary keys everywhere (gen_random_uuid() is built into PG 13+).
--  * Enumerated values (marks, mode, difficulty) use CHECK constraints rather
--    than Postgres enums — simpler to evolve and readable from the client.
--  * Deleting ACADEMIC rows never cascades into STUDENT data: every reference
--    from student tables to academic tables is ON DELETE RESTRICT. Retire
--    academic rows with `is_active = false` instead of deleting them.
--  * Deleting a user (auth.users) cascades through profiles into all of that
--    user's own data, which is the desired account-deletion behaviour.
--  * Composite foreign keys guarantee that denormalised hierarchy columns stay
--    consistent (a subject's semester really belongs to the subject's
--    scheme + branch; an answer's module really belongs to its subject).
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Shared helper: keep `updated_at` current on UPDATE
-- ----------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

comment on function public.set_updated_at() is
  'Trigger function: sets NEW.updated_at = now() before an UPDATE.';

-- ============================================================================
-- ACADEMIC HIERARCHY (public, read-only reference data)
-- ============================================================================

-- ----------------------------------------------------------------------------
-- schemes — VTU academic schemes (e.g. "2022 Scheme")
-- ----------------------------------------------------------------------------
create table public.schemes (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  year        integer,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),

  constraint schemes_name_unique unique (name),
  constraint schemes_year_valid check (year is null or year between 2000 and 2100)
);

comment on table public.schemes is 'VTU academic schemes (2021, 2022, ...).';

-- ----------------------------------------------------------------------------
-- branches — engineering branches (CSE, ISE, AIML, ...)
-- ----------------------------------------------------------------------------
create table public.branches (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  code        text not null,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),

  constraint branches_code_unique unique (code),
  constraint branches_code_format check (code = upper(code) and code ~ '^[A-Z0-9]{2,10}$')
);

comment on table public.branches is 'Engineering branches offered by VTU.';

-- ----------------------------------------------------------------------------
-- semesters — a semester within a (scheme, branch)
-- ----------------------------------------------------------------------------
create table public.semesters (
  id          uuid primary key default gen_random_uuid(),
  number      integer not null,
  scheme_id   uuid not null references public.schemes (id) on delete restrict,
  branch_id   uuid not null references public.branches (id) on delete restrict,
  created_at  timestamptz not null default now(),

  constraint semesters_number_valid check (number between 1 and 8),
  -- one row per (scheme, branch, semester number)
  constraint semesters_scheme_branch_number_unique unique (scheme_id, branch_id, number),
  -- target for composite FKs that must prove "this semester belongs to
  -- this scheme + branch"
  constraint semesters_id_scheme_branch_unique unique (id, scheme_id, branch_id)
);

comment on table public.semesters is 'Semesters (1-8) per scheme and branch.';

create index semesters_branch_id_idx on public.semesters (branch_id);

-- ----------------------------------------------------------------------------
-- subjects — a subject taught in a semester
-- ----------------------------------------------------------------------------
create table public.subjects (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  code        text,
  scheme_id   uuid not null references public.schemes (id) on delete restrict,
  branch_id   uuid not null references public.branches (id) on delete restrict,
  semester_id uuid not null references public.semesters (id) on delete restrict,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),

  constraint subjects_name_not_blank check (length(trim(name)) > 0),
  -- The semester must belong to the same scheme + branch as the subject.
  constraint subjects_semester_matches_scheme_branch
    foreign key (semester_id, scheme_id, branch_id)
    references public.semesters (id, scheme_id, branch_id)
    on delete restrict,
  -- No duplicate subject names within a semester ...
  constraint subjects_semester_name_unique unique (semester_id, name),
  -- ... target for the composite FK from modules/answers/quizzes
  constraint subjects_id_semester_unique unique (id, semester_id)
);

comment on table public.subjects is 'Subjects per scheme / branch / semester.';
comment on column public.subjects.code is 'VTU subject code, e.g. BPLCK105B. Optional.';

-- ... and no duplicate subject codes within a semester (when a code is set).
create unique index subjects_semester_code_unique_idx
  on public.subjects (semester_id, code)
  where code is not null;

create index subjects_scheme_id_idx on public.subjects (scheme_id);
create index subjects_branch_id_idx on public.subjects (branch_id);
-- semester_id is the leading column of subjects_semester_name_unique.

-- ----------------------------------------------------------------------------
-- modules — numbered modules within a subject
-- ----------------------------------------------------------------------------
create table public.modules (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  number      integer not null,
  subject_id  uuid not null references public.subjects (id) on delete cascade,
  created_at  timestamptz not null default now(),

  constraint modules_number_positive check (number > 0),
  constraint modules_name_not_blank check (length(trim(name)) > 0),
  constraint modules_subject_number_unique unique (subject_id, number),
  -- target for composite FKs proving "this module belongs to this subject"
  constraint modules_id_subject_unique unique (id, subject_id)
);

comment on table public.modules is 'Modules (units) within a subject. Deleting a subject removes its modules.';
-- subject_id is the leading column of modules_subject_number_unique.

-- ============================================================================
-- STUDENT DATA
-- ============================================================================

-- ----------------------------------------------------------------------------
-- profiles — one row per auth user (1:1 with auth.users)
-- ----------------------------------------------------------------------------
create table public.profiles (
  id                    uuid primary key references auth.users (id) on delete cascade,
  full_name             text,
  email                 text,
  scheme_id             uuid references public.schemes (id) on delete restrict,
  branch_id             uuid references public.branches (id) on delete restrict,
  semester_id           uuid references public.semesters (id) on delete restrict,
  onboarding_completed  boolean not null default false,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),

  -- If a semester is chosen it must belong to the chosen scheme + branch.
  -- (MATCH SIMPLE: not enforced while any of the three columns is NULL.)
  constraint profiles_semester_matches_scheme_branch
    foreign key (semester_id, scheme_id, branch_id)
    references public.semesters (id, scheme_id, branch_id)
    on delete restrict,
  -- Onboarding can only be marked complete once the academic profile is set.
  constraint profiles_onboarding_requires_academics check (
    onboarding_completed = false
    or (
      full_name is not null
      and scheme_id is not null
      and branch_id is not null
      and semester_id is not null
    )
  )
);

comment on table public.profiles is
  'Student profile, extends auth.users 1:1. Created automatically by trigger on signup.';

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- generated_answers — AI generated answers (feature arrives in Phase 7)
-- ----------------------------------------------------------------------------
create table public.generated_answers (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles (id) on delete cascade,
  subject_id  uuid not null references public.subjects (id) on delete restrict,
  module_id   uuid not null references public.modules (id) on delete restrict,
  question    text not null,
  answer      text not null,
  marks       integer not null,
  mode        text not null,
  created_at  timestamptz not null default now(),

  constraint generated_answers_question_not_blank check (length(trim(question)) > 0),
  constraint generated_answers_answer_not_blank   check (length(trim(answer)) > 0),
  constraint generated_answers_marks_valid check (marks in (2, 5, 10)),
  constraint generated_answers_mode_valid  check (mode in ('exam', 'learn')),
  -- The module must belong to the subject.
  constraint generated_answers_module_matches_subject
    foreign key (module_id, subject_id)
    references public.modules (id, subject_id)
    on delete restrict
);

comment on table public.generated_answers is 'AI-generated exam/learn answers, owned by a user.';

create index generated_answers_user_created_idx
  on public.generated_answers (user_id, created_at desc);
create index generated_answers_subject_id_idx on public.generated_answers (subject_id);
create index generated_answers_module_id_idx  on public.generated_answers (module_id);

-- ----------------------------------------------------------------------------
-- quizzes — AI generated quizzes (feature arrives in Phase 8)
-- ----------------------------------------------------------------------------
create table public.quizzes (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references public.profiles (id) on delete cascade,
  subject_id      uuid not null references public.subjects (id) on delete restrict,
  module_id       uuid not null references public.modules (id) on delete restrict,
  difficulty      text not null,
  question_count  integer not null,
  quiz_data       jsonb not null default '{"questions": []}'::jsonb,
  created_at      timestamptz not null default now(),

  constraint quizzes_difficulty_valid check (difficulty in ('easy', 'medium', 'hard')),
  constraint quizzes_question_count_valid check (question_count between 1 and 50),
  constraint quizzes_quiz_data_shape check (jsonb_typeof(quiz_data -> 'questions') = 'array'),
  constraint quizzes_module_matches_subject
    foreign key (module_id, subject_id)
    references public.modules (id, subject_id)
    on delete restrict
);

comment on table public.quizzes is 'AI-generated multiple-choice quizzes, owned by a user.';
comment on column public.quizzes.quiz_data is
  'Validated quiz JSON: {"questions": [{question, options[4], correctAnswer, explanation, topic}]}';

create index quizzes_user_created_idx on public.quizzes (user_id, created_at desc);
create index quizzes_subject_id_idx   on public.quizzes (subject_id);
create index quizzes_module_id_idx    on public.quizzes (module_id);

-- ----------------------------------------------------------------------------
-- quiz_attempts — a student's attempt at a quiz
-- ----------------------------------------------------------------------------
create table public.quiz_attempts (
  id               uuid primary key default gen_random_uuid(),
  quiz_id          uuid not null references public.quizzes (id) on delete cascade,
  user_id          uuid not null references public.profiles (id) on delete cascade,
  score            integer not null default 0,
  total_questions  integer not null,
  answers          jsonb not null default '[]'::jsonb,
  completed_at     timestamptz,
  created_at       timestamptz not null default now(),

  constraint quiz_attempts_score_valid check (score >= 0 and score <= total_questions),
  constraint quiz_attempts_total_positive check (total_questions > 0),
  constraint quiz_attempts_answers_shape check (jsonb_typeof(answers) = 'array')
);

comment on table public.quiz_attempts is 'Quiz attempts; completed_at is NULL while in progress.';

create index quiz_attempts_user_id_idx on public.quiz_attempts (user_id, created_at desc);
create index quiz_attempts_quiz_id_idx on public.quiz_attempts (quiz_id);

-- ----------------------------------------------------------------------------
-- saved_answers — bookmarks of generated answers
-- ----------------------------------------------------------------------------
create table public.saved_answers (
  id                   uuid primary key default gen_random_uuid(),
  user_id              uuid not null references public.profiles (id) on delete cascade,
  generated_answer_id  uuid not null references public.generated_answers (id) on delete cascade,
  created_at           timestamptz not null default now(),

  -- a user can save a given answer only once
  constraint saved_answers_user_answer_unique unique (user_id, generated_answer_id)
);

comment on table public.saved_answers is 'Bookmarked generated answers (one per user per answer).';

-- user_id is the leading column of saved_answers_user_answer_unique.
create index saved_answers_generated_answer_id_idx on public.saved_answers (generated_answer_id);

-- ============================================================================
-- AUTH → PROFILE SYNC
-- ============================================================================

-- ----------------------------------------------------------------------------
-- handle_new_user — create a profile row when an auth user is created.
--
-- SECURITY DEFINER so it can write to public.profiles regardless of the
-- caller (the auth admin API inserts into auth.users). `search_path = ''`
-- forces fully-qualified names and prevents search-path hijacking.
-- ----------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  meta_full_name text;
begin
  -- `full_name` is set by our signup action; `name` is what most OAuth
  -- providers supply. Missing / blank metadata is handled safely (NULL).
  meta_full_name := nullif(
    trim(coalesce(
      new.raw_user_meta_data ->> 'full_name',
      new.raw_user_meta_data ->> 'name'
    )),
    ''
  );

  insert into public.profiles (id, email, full_name)
  values (new.id, new.email, meta_full_name)
  on conflict (id) do nothing;   -- never create duplicate profiles

  return new;
end;
$$;

comment on function public.handle_new_user() is
  'Trigger function: creates public.profiles row for a new auth.users row.';

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ----------------------------------------------------------------------------
-- handle_user_email_updated — keep profiles.email in sync with auth.users.
-- ----------------------------------------------------------------------------
create or replace function public.handle_user_email_updated()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.email is distinct from old.email then
    update public.profiles
       set email = new.email
     where id = new.id;
  end if;
  return new;
end;
$$;

comment on function public.handle_user_email_updated() is
  'Trigger function: mirrors auth.users.email changes into public.profiles.email.';

create trigger on_auth_user_email_updated
  after update of email on auth.users
  for each row execute function public.handle_user_email_updated();
