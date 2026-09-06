# Database (Supabase / PostgreSQL)

Schema, security policies, and seed data for ExamForge AI live here as
plain SQL migrations. The database is fully reproducible — never create
tables by hand in the dashboard.

```
supabase/
├── config.toml                  # Supabase CLI config
├── migrations/
│   ├── 20260906000001_initial_schema.sql       # tables, constraints, FKs, indexes, triggers
│   ├── 20260906000002_rls_policies.sql         # grants + Row Level Security
│   └── 20260906000003_seed_academic_data.sql   # 2022 scheme, CSE/ISE/AIML, sample subjects
└── tests/
    └── run.mjs                  # offline migration + RLS test harness (PGlite)
```

## Applying the migrations

**Option A — Supabase CLI (recommended)**

```bash
npx supabase login
npx supabase link --project-ref <your-project-ref>
npx supabase db push
```

**Option B — SQL editor**

Open the Supabase dashboard → SQL Editor and run the three files in order.
They are idempotent where it matters (the seed uses `ON CONFLICT DO NOTHING`)
but the schema file is meant to be run once on an empty project.

## Testing locally (no Supabase project needed)

```bash
npm run db:test
```

Runs every migration against an in-process Postgres 17 (PGlite) prepared to
look like Supabase (`auth.users`, `auth.uid()`, `anon` / `authenticated` /
`service_role` roles) and asserts the Phase 3 requirements: automatic
profile creation, RLS isolation between users, read-only academic data,
CHECK / UNIQUE / FK constraints, and cascade safety.

## Running the app offline against the migrations

```bash
node supabase/tests/mock-supabase.mjs        # mock GoTrue + mini PostgREST on :54321
NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321 NEXT_PUBLIC_SUPABASE_ANON_KEY=dev npm run dev
```

The mock runs the real migrations in PGlite and enforces RLS per request,
so signup → onboarding → dashboard can be exercised end-to-end without a
Supabase project. `SKIP_SEED=1` starts with empty academic tables.

## Adding academic data

Append rows to the `VALUES` lists in `…_seed_academic_data.sql` (or create a
new migration that follows the same pattern). Everything is keyed by natural
keys — scheme name, branch code, semester number, subject code — so re-running
is safe and new rows are simply added.

To retire a scheme / branch / subject, set `is_active = false`. Do **not**
delete academic rows that students have used; the foreign keys are
`ON DELETE RESTRICT` and will refuse.

## Schema overview

```
schemes ─┬─ semesters ─┬─ subjects ─── modules
branches ┘             │      │           │
                       │      ├── generated_answers ── saved_answers
profiles (1:1 auth.users)     └── quizzes ── quiz_attempts
```

| Table | Access (authenticated role) |
| --- | --- |
| schemes, branches, semesters, subjects, modules | SELECT (active rows) |
| profiles | SELECT / UPDATE own row (`full_name`, academic ids, `onboarding_completed`) |
| generated_answers | SELECT / INSERT / DELETE own |
| quizzes | SELECT / INSERT / DELETE own |
| quiz_attempts | SELECT / INSERT / UPDATE (`score`, `answers`, `completed_at`) own |
| saved_answers | SELECT / INSERT (own answers only) / DELETE own |

`anon` has no table access. `service_role` bypasses RLS (server-side only).

## Regenerating TypeScript types

`src/types/database.ts` mirrors this schema in the Supabase CLI format. After
a schema change you can regenerate it from a linked project:

```bash
npx supabase gen types typescript --linked > src/types/database.ts
```
