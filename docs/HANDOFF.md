# Development Handoff / Current State

> Read this before starting any phase. Full product spec: [`docs/SPEC.md`](./SPEC.md).

## Session state (as of Phase 3 completion)

- **Branch:** `arena/01a0754c-examforgeapp` (Phase 2 = PR #2, Phase 3 on
  top). Phase 1 is merged in `main` (PR #1).
- All work is pushed to GitHub — no local-only patches.

## Phase status

| Phase | Status |
| --- | --- |
| 1 — Foundation | ✅ Merged (PR #1) |
| 2 — Authentication | ✅ PR #2 |
| 3 — Database architecture | ✅ Done (same branch) |
| 4 — Student onboarding | ⬜ Next |
| 5–12 | ⬜ (see `docs/SPEC.md` §16) |

## Architecture decisions already made (do not redo)

- **Next.js 16** (App Router, Turbopack, React 19). Breaking changes vs
  older versions — see `node_modules/next/dist/docs/` (bundled, authoritative):
  - `cookies()`, `headers()`, `params`, `searchParams` are **async only**.
  - `middleware.ts` is renamed **`proxy.ts`** (named export `proxy`),
    Node.js runtime only. The app proxy lives at `src/proxy.ts`.
  - `next lint` is gone — use `eslint` directly (`npm run lint`).
  - Route types (`PageProps`, `LayoutProps`) are generated: run
    `npx next typegen` after adding routes.
- **Supabase auth pattern** (App Router):
  - `src/proxy.ts` — session token refresh + unauthenticated redirects for
    protected routes (`/dashboard /onboarding /ask /quiz /saved /profile`),
    with `?next=` (validated in `src/features/auth/redirects.ts`).
  - `src/features/auth/guards.ts` — `requireUser()` / `requireGuest(next?)`
    server-side guards (authoritative checks in layouts/pages).
  - Server actions in `src/features/auth/actions.ts` (Zod schemas in
    `schemas.ts`, error mapping in `errors.ts`).
  - Auth-dependent pages are `force-dynamic`.
  - Current supabase-js API note: password update is
    `supabase.auth.updateUser({ password })` (`updatePassword` is gone in
    the installed version).
- **AI abstraction** (built in Phase 6, foundation exists):
  - `src/lib/ai/config.ts` — the ONLY place AI env vars are read
    (`AI_PROVIDER` = gemini|groq|openrouter|mock, keys, daily limits),
    Zod-validated. `mock` needs no key (offline dev).
  - `providers/`, `prompts/`, `schemas/` are placeholder folders.
- **Supabase clients:** `src/lib/supabase/{client,server,admin}.ts`
  (browser / server / service-role, `server-only` guarded), all typed with
  `Database` from `src/types/database.ts`. Do not create duplicate clients.
- **Database (Phase 3):** everything is in `supabase/migrations/` — see
  `supabase/README.md`. Key decisions:
  - Academic tables are read-only for users (RLS + no write grants);
    manage them via migrations / service role. Retire with `is_active=false`,
    never delete (student FKs are `ON DELETE RESTRICT`).
  - `profiles` rows are created by the `on_auth_user_created` trigger
    (full_name from user metadata). Users can UPDATE only `full_name`,
    `scheme_id`, `branch_id`, `semester_id`, `onboarding_completed`
    (column-level grant); `onboarding_completed=true` requires all four
    academic/name fields (CHECK) and the semester must belong to the chosen
    scheme+branch (composite FK).
  - Composite FKs also guarantee `module ∈ subject` for answers/quizzes.
  - `marks ∈ {2,5,10}`, `mode ∈ {exam,learn}`, `difficulty ∈ {easy,medium,hard}`
    are CHECK constraints (mirrored by the const arrays in `src/types/`).
  - Data access: `src/lib/data/*` (server-only; pass in a client). UI never
    calls `supabase.from()` directly.
  - Verify with `npm run db:test` (PGlite, offline — needs
    `npm i --no-save @electric-sql/pglite` once).
  - Phase 4 must: after login, if `profile.onboarding_completed` is false
    send the user to `/onboarding`; the form reads schemes/branches/
    semesters via `src/lib/data/academic.ts` and saves via
    `updateProfile()`.
- **Design system:** Tailwind v4 + shadcn/ui (new-york, neutral, CSS
  variables). Base components in `src/components/ui/`. Fonts: **self-hosted
  Geist via the `geist` npm package** (Google Fonts is unreachable in the
  dev sandbox — keep it that way).

## Sandbox-specific notes

- `ui.shadcn.com` and `fonts.googleapis.com` are **blocked** in the dev
  sandbox. shadcn/ui was configured manually (`components.json` is
  standard, so `npx shadcn@latest add <comp>` works on a normal machine).
  For new UI components in-sandbox, copy the standard shadcn source.
- No Supabase project is configured in the sandbox. Phase 2 was verified
  against a **mock GoTrue server** (scratch script, not committed).
  Auth pages show a friendly "Supabase not configured" state (via
  `src/app/error.tsx`) until env vars are set.
- User must fill `.env.local` from `.env.example` with their Supabase
  project values (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`;
  `SUPABASE_SERVICE_ROLE_KEY` only for trusted admin jobs) and apply the
  migrations with `npx supabase db push` (or paste them into the SQL editor).

## Verification standard per phase (from the spec)

`npx tsc --noEmit` → 0 errors; `npm run lint` → 0 errors; `npm run build`
→ passes; `npm run dev` → runs; plus functional tests appropriate to the
phase. Commit per phase with a descriptive message; do not jump ahead of
the phase instructions.

## Repo conventions

- Types: `src/types/` (academic hierarchy, user, answers, quizzes — mirror
  the DB schema in SPEC §8).
- Constants: `src/lib/constants.ts` (app identity); option lists (marks,
  modes, difficulties) live next to their types.
- Folder map: `components/{ui,layout,dashboard,study,quiz}`,
  `features/{auth,answers,quiz,profile}`, `lib/{supabase,ai}`, `hooks/`.
- Academic data (schemes/branches/semesters/subjects/modules) comes from
  the database — never hardcoded in components.
