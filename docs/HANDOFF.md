# Development Handoff / Current State

> Read this before starting any phase. Full product spec: [`docs/SPEC.md`](./SPEC.md).

## Session state (as of Phase 2 completion)

- **Branch:** `arena/01a0751e-examforgeapp`
- **Commits:** `4d7dbd6` (Phase 1), `859dc90` (Phase 2)
- **Phase 1** PR was merged (or closed) by the user; **Phase 2 commit may
  still be local-only** — if a new session starts on a fresh workspace,
  apply the patch file in the workspace root:
  - `0001-Phase-2-Supabase-authentication.patch` (Phase 2 only — use when
    `main` already contains Phase 1)
  - `phase1-2-full.patch` (both phases — use when `main` is still at the
    initial commit)
  - Apply with `git am <file>` on the session branch, then push + PR.
- If the workspace persisted, the branch already has both commits — just
  push it (or cherry-pick `859dc90` onto the new session's branch if the
  platform assigns a different session branch).

## Phase status

| Phase | Status |
| --- | --- |
| 1 — Foundation | ✅ Merged (PR #1) |
| 2 — Authentication | ✅ Committed (`859dc90`), pending push/PR |
| 3 — Database architecture | ⬜ Next |
| 4–12 | ⬜ (see `docs/SPEC.md` §16) |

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
  (browser / server / service-role, `server-only` guarded). Do not create
  duplicate clients.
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
  `SUPABASE_SERVICE_ROLE_KEY` needed from Phase 3 for seeding).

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
