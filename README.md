# VTU Prep AI

**Your AI-powered VTU exam preparation companion.**

An AI-powered study platform for Visvesvaraya Technological University (VTU)
engineering students. It generates exam-ready answers sized to the marks (2 /
5 / 10), explains difficult concepts in beginner-friendly language, and builds
personalized AI quizzes — all aligned to the student's scheme, branch,
semester, subject, and module.

> Project codename: **ExamForge AI**.

## Tech stack

| Layer              | Technology                                        |
| ------------------ | ------------------------------------------------- |
| Framework          | [Next.js 16](https://nextjs.org) (App Router)     |
| Language           | TypeScript (strict)                               |
| Styling            | Tailwind CSS v4 + [shadcn/ui](https://ui.shadcn.com) |
| Database / Auth    | Supabase (PostgreSQL + Auth, RLS)                 |
| AI                 | Provider-agnostic abstraction layer (Gemini / Groq / OpenRouter / mock) |
| Validation         | Zod                                               |

## Getting started

### Prerequisites

- Node.js 20.9+ (developed on Node 22)
- npm 10+

### 1. Install dependencies

```bash
npm install
```

### 2. Configure environment variables

```bash
cp .env.example .env.local
```

Then fill in the values in `.env.local` (step-by-step guide: [`docs/SETUP.md`](docs/SETUP.md)):

- **Supabase** — `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`.
  These come from your Supabase project → Settings → API. The application does
  **not** use `SUPABASE_SERVICE_ROLE_KEY`; admin authorization is database/RLS
  backed.
- **AI provider** — set `AI_PROVIDER` to the provider you want to use
  (`gemini`, `groq`, `openrouter`, or `mock`) and configure **only that
  provider's** API key. `mock` requires no key and works fully offline for
  local development.
- **Optional Razorpay Test Mode billing** — follow [`docs/PAYMENTS.md`](docs/PAYMENTS.md)
  to configure Test keys, three Test Plan IDs, the protected database writer
  capability, and the webhook. Leave these unset for an informational `/plans`
  page; never configure live keys.
- **Optional advertising boundary** — disabled by default. See
  [`docs/ADVERTISING.md`](docs/ADVERTISING.md) before enabling the non-network
  development preview or a consent-gated provider integration.

> Only one AI provider key is required at a time. Switching providers later
> is an environment change (`AI_PROVIDER=...` + the new key) — no code
> changes in the UI, database, or business logic.

### 3. Run the development server

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

### Other scripts

```bash
npm run build   # production build
npm run start   # serve the production build
npm run lint    # ESLint
npx tsc --noEmit  # type check
npm run db:test   # run database migrations + RLS tests offline
npm run monetization:test    # Phase 26 resolver and policy tests
npm run monetization-ui:test # Phase 26 pricing/account SSR tests
npm run payments:test        # Phase 27 Razorpay adapter, server flow, webhook, and pricing UI tests
npm run advertising:test     # Phase 28 ad entitlement/config/provider-boundary tests
```

## Project structure

```
src/
├── app/                    # Next.js App Router (routes, root layout)
│   ├── layout.tsx          # Root layout (fonts, metadata, theme)
│   ├── page.tsx            # Home page (temporary placeholder)
│   └── globals.css         # Tailwind v4 + shadcn/ui theme tokens
├── components/
│   ├── ui/                 # shadcn/ui primitives (button, card, input, …)
│   ├── layout/             # App shell: header, primary nav, mobile tab bar, user menu
│   ├── onboarding/         # Onboarding wizard (name → scheme → branch → semester)
│   ├── dashboard/          # Dashboard widgets (welcome, quick actions, stats, activity)
│   ├── dashboard/          # Dashboard widgets
│   ├── study/              # Answer-generation UI (Ask AI)
│   └── quiz/               # Quiz UI
├── features/               # Feature-level logic (auth, answers, quiz, profile)
│   └── answers/            # Ask AI: schemas, framework-free core (generate.ts),
│                           # "use server" actions, integration tests
├── hooks/                  # Shared React hooks
├── lib/
│   ├── supabase/           # Supabase clients (browser / server / admin)
│   ├── data/               # Data access layer (academic, profiles, answers, quizzes, saved-answers)
│   ├── ai/                 # AI Provider Abstraction Layer (server-only)
│   │   ├── index.ts        # Public API: generateAnswer / generateQuiz / usage
│   │   ├── config.ts       # Centralized, Zod-validated AI configuration
│   │   ├── factory.ts      # Lazy provider factory + ordered fallback chain
│   │   ├── runner.ts       # Timeout, JSON extraction, Zod validation, 1 retry
│   │   ├── errors.ts       # Normalized AIError hierarchy
│   │   ├── usage.ts        # Daily usage limits (ai_usage table)
│   │   ├── providers/      # gemini (official SDK), groq, openrouter, mock
│   │   ├── prompts/        # exam / learn / quiz prompt builders
│   │   ├── schemas/        # Zod response schemas (+ JSON Schema hints)
│   │   └── __tests__/      # node:test unit tests (npm run ai:test)
│   ├── constants.ts        # App identity constants
│   └── utils.ts            # cn() and shared utilities
└── types/                  # Shared domain types (academic model, user,
                            # answers, quizzes) derived from types/database.ts
supabase/
├── migrations/             # SQL migrations: schema, RLS policies, seed data
└── tests/run.mjs           # Offline migration + RLS tests (npm run db:test)
app/api/ai/test/route.ts    # Dev-only, authenticated AI smoke-test endpoint
components/ask/             # Ask AI UI: form, answer view, safe Markdown renderer
components/assistant/       # AI Learning Assistant UI (chat, scope chips, link card)
```

## Architecture notes

- **Authentication** — Supabase Auth with the App Router pattern:
  - `src/proxy.ts` (Next 16 proxy, renamed `middleware`) refreshes the session token
    on every request and fast-redirects unauthenticated users from protected routes
    to `/auth/login?next=…`.
  - `src/features/auth/guards.ts` (`requireUser` / `requireGuest`) are server-side
    guards used by the `(protected)` layout and the login/signup pages — the
    authoritative, server-rendered checks.
  - All auth logic lives in `src/features/auth/actions.ts` (server actions,
    Zod-validated); UI forms never talk to Supabase directly (except the reset
    page's one-time code exchange, per Supabase's recommended PKCE flow).
  - Raw Supabase errors are never shown — mapped to friendly messages in
    `src/features/auth/errors.ts`.
- **Database** — Supabase PostgreSQL, fully defined by SQL migrations in
  `supabase/migrations/` (see [`supabase/README.md`](supabase/README.md)):
  - Academic hierarchy `schemes → branches → semesters → subjects → modules`
    is public read-only reference data; student tables (`profiles`,
    `generated_answers`, `quizzes`, `quiz_attempts`, `saved_answers`) are
    isolated per user with Row Level Security.
  - Profiles are created automatically by a database trigger on signup.
  - `src/types/database.ts` is the single source of truth for table types;
    all Supabase queries live in `src/lib/data/` (never in UI components).
- **AI provider abstraction** — the app talks to a common AI interface;
  concrete providers are adapters selected at runtime from
  `AI_PROVIDER` (see `src/lib/ai/config.ts`). Frontend components never
  call an AI provider directly; all AI work happens in server-side API
  routes behind the abstraction layer.
- **Security** — Supabase Row Level Security scopes every user's data to
  themselves. AI provider keys and the Supabase service role key are
  server-side only (`server-only` imports enforce this at build time).
- **No academic data in components** — schemes, branches, semesters,
  subjects, and modules are database records (seeded in a later phase);
  the UI only consumes them through typed API responses.

## Roadmap (build phases)

- [x] **Phase 1** — Project foundation (framework, design system, structure)
- [x] **Phase 2** — Authentication (Supabase Auth)
- [x] **Phase 3** — Database architecture (schema, RLS, seed data)
- [x] **Phase 4** — Student onboarding
- [x] **Phase 5** — Dashboard
- [x] **Phase 6** — AI infrastructure (provider abstraction)
- [x] **Phase 7** — AI answer generator (`/ask`)
- [x] **Phase 8** — Quiz generator (`/quiz`)
- [x] **Phase 9** — Answer library (`/answers`, `/answers/[id]`; `/saved` merged into `/answers?saved=true` in 11E)
- [x] **Phase 10** — Profile & account settings (`/profile`)
- [x] **Phase 11A** — Admin dashboard & academic document management (`/admin`, `/admin/documents`)
- [x] **Phase 11A.1** — Document model upgrade (semester-level syllabus, flexible PYQ scope, important questions, PDF/JPEG/PNG, publish/archive lifecycle) + Student Corner foundation (scoped, student-safe read layer)
- [x] **Phase 11A.2** — Student Corner UI (`/student-corner`: scoped resource discovery, category/subject/module filters, search, secure View/Download)
- [x] **Phase 11B** — Document processing (PDF/DOCX/image text extraction, quality scoring, OCR provider interface, admin extraction viewer)
- [x] **Phase 11C** — Important Questions (`/admin/important-questions`: manual curation + AI generation from processed syllabus/PYQ documents with admin review; `/important-questions`: module-wise published questions scoped to the student's semester)
- [x] **Phase 11D** — Admin document lifecycle: archive → restore (to draft) and permanent deletion with DB cascade + R2 cleanup
- [x] **Phase 11E** — Answers/Saved consolidation: one answer library at `/answers` with an All / Saved view (`?saved=true`); `/saved` redirects
- [x] **Phase 12A** — Student performance analytics engine (backend only: `src/features/performance/`, `src/lib/data/performance.ts`; overview, per-subject/per-module accuracy & status, strongest/weakest, activity windows, deterministic recommendations; no UI yet)
- [x] **Phase 12B** — Performance dashboard UI (`/performance`: overall accuracy hero, study statistics, recommended next steps with CTAs, subject cards with expandable module breakdown, focus/strongest areas, study activity; empty & partial states; no charts, no AI)
- [x] **Phase 16** — Persistent study progress & revision history (`/progress`: day-grouped history of completed quizzes, exams and study-plan tasks, 30-day/all filter, subject progress, "Continue studying"; planner task completion persisted server-side in `study_progress` with same-day idempotency and undo; one migration)
- [x] **Phase 17** — Contextual deep linking & scoped navigation (canonical `?subject=<uuid>&module=<uuid>` across quiz/exam, important questions, answers, student corner, study plan and exam prep; server-validated against the student's authorized subject tree — URL is context, never authorization; performance/progress rows deep-link into them; no new page, table or dependency)
- [x] **Phase 18** — Long-term performance history (`/performance?trend=90` alongside 7/30; weekly buckets with per-bucket quiz/question counts and low-sample hints; history summary in percentage points; subject → module progression with contextual links; trends read a date-bounded 180-day horizon; no snapshot table, no migration)
- [x] **Phase 19** — Exam readiness system (`/readiness`; per-subject NOT_STARTED / INSUFFICIENT_DATA / NEEDS_REVISION / BUILDING / ALMOST_READY / READY derived from existing performance analytics — 5-question minimum, 75 % strong, 100 % module coverage, 30-day decline blocks READY; focus modules and one concrete next action; `?subject=&module=` deep links; no new table, dependency or engine)
- [x] **Phase 15** — Exam simulation (`/quiz?mode=exam`: timed, server-persisted attempt at `/quiz/exam/<id>`, answers saved as you go, explicit submit with review, immutable result at `/quiz/result/<id>` with question review and next steps; shares generation, usage limits and scoring with the practice quiz; no migration)
- [x] **Phase 14** — Exam preparation workspace (`/exam-prep?subject=&module=`: validated URL selection, study materials incl. semester-wide, important questions, answers/saved, quiz, performance & trend, deterministic next step reusing the planner; orchestration only, no migration)
- [x] **Phase 13** — Performance trends & academic progress (`/performance` “Progress over time”: 7/30-day windows via `?trend=`, current vs previous period, weighted accuracy, improving/declining/stable/insufficient classification, accessible SVG chart, subject/module trends, activity comparison; no AI, no migration)
- [x] **Phase 12C** — Study Planner & Revision Workflow (`/study-plan`: deterministic P1–P4 module priorities from Phase 12A statuses, ordered task list with session-only completion, Start Here, Quick Revision; no AI, no migration)
- [x] **Phase 20** — AI Learning Assistant (`/assistant`, `?subject=&module=`: conversational explanation layer over performance, readiness, study plan, published important questions and Student Corner; server-built trusted context, closed action enum with server-generated links, safe Markdown, shared AI quota; same provider chain as Ask; non-persistent v1; no migration, no dependency)
- [x] **Phase 21** — Modern UI/UX redesign (ExamForge design system: semantic light/dark tokens, typography scale, shared primitives, collapsible sidebar + 6-tab mobile nav, redesigned pages; UI only — no logic, schema or dependency changes)
- [x] **Phase 22** — Comprehensive testing & QA (layered suites + production-build HTTP smoke, security/XSS/RLS matrices, header hardening, `docs/QA.md` checklist; browser verification pending)
- [x] **Phase 23** — Production infrastructure & deployment readiness (nonce-based CSP + HSTS, `/api/health`, GitHub Actions CI, Node pin, `docs/DEPLOYMENT.md`: environments, env inventory, Supabase/R2/AI production procedure, DNS/TLS, migration promotion, rollback, launch checklist; actual hosting/DNS/provider setup is manual and documented)
- [x] **Phase 24** — VTU Academic Utilities (private manual results plus local SGPA/CGPA calculators for the explicit supported VTU scheme; no scraping or result import)
- [x] **Phase 25** — Help, Support & Resource Requests (in-app owner-safe support workflow and admin queue; no email/chat/attachments/auto fulfilment)
- [x] **Phase 26** — Monetization & Entitlement Architecture (`FREE`/`PLUS` authorization, fail-closed subscription resolver, Core/Premium resource enforcement, pricing/account information only; no payment, checkout, ads or billing)
- [x] **Phase 27** — Razorpay **Test Mode** payments & subscription lifecycle (server-only adapter, verified Checkout/webhooks, idempotent lifecycle/RLS, cancellation, billing diagnostics; dashboard/manual Test Mode completion remains documented in [`docs/PAYMENTS.md`](docs/PAYMENTS.md)). Live payments and settlement remain out of scope.
- [x] **Phase 28** — Advertising architecture & integration boundary (`ADS_ENABLED`-driven server AdSlot, controlled placements, no-network test provider, consent-gated non-personalized AdSense adapter, narrow conditional CSP; real provider/CMP/browser verification remains manual in [`docs/ADVERTISING.md`](docs/ADVERTISING.md))
- [ ] **Phase 29** — Academic ranking / VTU data investigation (not started; requires separate authority, privacy, product, and data-source review)
