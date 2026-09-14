# Local & Cloud Setup Guide (Phases 1–6)

One-time manual setup to run ExamForge AI against a **real** Supabase
project and a **real** AI provider. Everything in the repo is already
built to work once these steps are done — no code changes required.

> Never paste keys into chat, commits, or issues. `.env.local` is
> git-ignored; keep secrets there only.

---

## 0. Prerequisites (PC)

| Tool | Version | Check |
| --- | --- | --- |
| Node.js | 20.9+ (22 recommended) | `node -v` |
| npm | 10+ | `npm -v` |
| Git | any recent | `git -v` |
| Supabase CLI | latest (via `npx`, no install needed) | `npx supabase -v` |

```bash
git clone https://github.com/MeerHyderAli/ExamForgeApp.git
cd ExamForgeApp
git checkout arena/01a0754c-examforgeapp   # or main once PR #2 is merged
npm install
cp .env.example .env.local
```

---

## 1. Supabase project (Phases 2–5)

### 1.1 Create the project
1. https://supabase.com/dashboard → **New project**.
2. Name: `examforge-ai` (anything). Region: **ap-south-1 (Mumbai)** for
   Bengaluru users. Set a strong database password and **save it** — the
   CLI needs it.
3. Wait until the project status is *Active*.

### 1.2 Collect keys → `.env.local`
Dashboard → **Project Settings → API**:

| Dashboard field | `.env.local` key |
| --- | --- |
| Project URL | `NEXT_PUBLIC_SUPABASE_URL` |
| `anon` `public` key | `NEXT_PUBLIC_SUPABASE_ANON_KEY` |
| `service_role` `secret` key | `SUPABASE_SERVICE_ROLE_KEY` (server-only; optional for normal use) |

> If your dashboard shows the newer *Publishable / Secret* keys instead,
> use **Publishable** for the anon key and **Secret** for service role.

### 1.3 Apply the database migrations
```bash
npx supabase login                       # opens browser once
npx supabase link --project-ref <ref>    # <ref> = the id in your project URL
npx supabase db push                     # applies supabase/migrations/*.sql in order
```
When prompted for the database password, use the one from 1.1.

**Verify** in Dashboard → **Table Editor**: you should see `schemes`,
`branches`, `semesters`, `subjects`, `modules`, `profiles`,
`generated_answers`, `quizzes`, `quiz_attempts`, `saved_answers`, and
`schemes` should contain *2022 Scheme*, `branches` CSE/ISE/AIML.

<details>
<summary>Alternative without the CLI</summary>

Dashboard → **SQL Editor** → run these three files in order, each as a
new query: `supabase/migrations/20260906000001_initial_schema.sql`,
`…000002_rls_policies.sql`, `…000003_seed_academic_data.sql`.
</details>

### 1.4 Auth configuration
Dashboard → **Authentication → URL Configuration**:

- **Site URL:** `http://localhost:3000`
- **Redirect URLs:** add
  - `http://localhost:3000/**`
  - later, your Vercel URL, e.g. `https://examforge.vercel.app/**`

Dashboard → **Authentication → Providers → Email**:

- *Enable Email provider*: ON
- *Confirm email*: your choice.
  - **ON (default)** — real flow; signup shows "check your email". The
    free tier's built-in mailer is rate-limited (~2–4 emails/hour) — fine
    for testing, not for real users.
  - **OFF** — signup logs in immediately (fastest for development).

Dashboard → **Authentication → Email Templates** (optional): the
*Reset password* template must keep `{{ .ConfirmationURL }}`; the app's
`/auth/reset-password` page handles the rest.

### 1.5 Smoke test the auth + DB stack
```bash
npm run dev
```
1. http://localhost:3000/auth/signup → create an account.
2. (Confirm email if enabled.) You should land on **/onboarding**.
3. Dashboard → **Table Editor → profiles**: a row with your id exists,
   `full_name` filled from signup, `onboarding_completed = false`.
   ✅ This proves the `on_auth_user_created` trigger works.
4. Complete onboarding → **/dashboard** shows your branch/semester;
   `profiles` row now has `onboarding_completed = true`.
5. Log out, log in again → straight to `/dashboard`.

---

## 2. AI provider key (Phase 6)

The app reads the **primary** provider from `AI_PROVIDER` and only
*requires* that provider's key. Any other keys you add are used
automatically as fallbacks (order: gemini → groq → openrouter, starting
from the primary) when the primary is rate-limited, down, or times out.
Start with **Gemini** (generous free tier, native structured JSON
output); add a Groq key so a free-tier 429 doesn't stop the app.

### 2.1 Gemini (recommended primary)
1. https://aistudio.google.com/apikey → **Create API key** (a Google
   account is enough; no billing needed for the free tier).
2. `.env.local`:
   ```
   AI_PROVIDER=gemini
   GEMINI_API_KEY=AIza...
   ```
Free-tier limits (as of 2026, verify in AI Studio): ~15 requests/min,
~1,500 requests/day on the Flash models — plenty for development.

### 2.2 Groq (fast fallback)
1. https://console.groq.com/keys → **Create API key**.
2. To switch: `AI_PROVIDER=groq` + `GROQ_API_KEY=gsk_...`.

### 2.3 OpenRouter (last-resort fallback, free tier only)
1. https://openrouter.ai/keys → create key (no credits needed).
2. Add `OPENROUTER_API_KEY=sk-or-...`.

By default ExamForge uses OpenRouter's **Free Models Router**
(`openrouter/free`), which picks any currently available free model, and
sends a **cost guard** (`provider.max_price = 0`) with every request, so
paid endpoints are refused rather than billed — even if you later set
`OPENROUTER_MODEL` to a paid model. Free-tier accounts get ~50 free
requests/day (1,000/day after a one-time $10 credit purchase). Set
`OPENROUTER_FREE_ONLY=false` only if you deliberately want paid models.

### 2.4 Usage limits, models, timeout
```
AI_MAX_ANSWERS_PER_DAY=50
AI_MAX_QUIZZES_PER_DAY=20
# optional:
# GEMINI_MODEL=gemini-3.6-flash
# GROQ_MODEL=llama-3.3-70b-versatile
# OPENROUTER_MODEL=openrouter/free
# OPENROUTER_FREE_ONLY=true
# AI_REQUEST_TIMEOUT_MS=30000
```
Per-user daily caps (rolling 24 h) are tracked in the `ai_usage` table
and enforced by Phase 7/8 server actions. Tune freely.

### 2.5 Apply the Phase 6/7 migrations
Phase 6 added `20260907000001_ai_usage.sql`; Phase 7 added
`20260907000002_generated_answers_marks_nullable.sql` (learn-mode answers
store `marks = NULL`). Run `npx supabase db push` again (same as 1.3).
Verify: Table Editor shows `ai_usage` with RLS enabled, and
`generated_answers.marks` is nullable.

### 2.6 Smoke-test the AI stack (dev only)
With `npm run dev` running and while **logged in** in the browser:

- Open http://localhost:3000/api/ai/test → JSON with `config.chain`
  (providers + models, never keys), `health.ok: true`, and your usage.
- From the browser console (same tab, so cookies are sent):
  ```js
  await (await fetch("/api/ai/test", { method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ kind: "answer", marks: 5, mode: "exam" }) })).json()
  ```
  → `{ ok: true, meta: { provider, model, fallbackUsed, durationMs }, answer: {...} }`.
  Use `{ "kind": "quiz", "difficulty": "easy", "questionCount": 5 }` for quizzes.
- Failure shapes: `kind: "authentication"` → wrong key; `kind: "configuration"`
  → wrong model name / missing key; `kind: "unavailable"` → every provider
  failed transiently (check `detail`).

The route returns 404 in production builds and 401 when logged out.

> Switching providers later is an env change only — no code changes.

---

## 2A. Cloudflare R2 + first admin (Phase 11A)

Optional — the student app works without it. Needed only for the admin
document area (`/admin`).

### 2A.1 Apply the Phase 11A / 11A.1 migrations
```bash
npx supabase db push        # applies 20260908000001_admin_documents.sql,
                            #         20260908000002_document_model_upgrade.sql
                            #     and 20260908000003_student_documents.sql
```
(or paste each file, in order, into the SQL Editor). 11A adds
`profiles.role` (default `student`), the `is_admin()` helper and the
`document_sources` table with admin-only RLS. 11A.1 upgrades
`document_sources` in place (semester-level scope, `pyq` /
`important_questions` types, title/description/admin notes/source
attribution, `publication_status` + `processing_status`, PDF/JPEG/PNG,
`sha256`). The third file adds the read-only `student_documents` view and
`get_student_document_key()` (students see published documents of their
own scheme/branch/semester only) plus a composite index; it changes no
existing data. Existing documents are preserved: scope is back-filled from
their subject, they become `draft`, and legacy syllabi are detached from
their subject (the original subject is noted in `admin_notes`). Nothing in
R2 changes. Existing users are untouched apart from gaining
`role = 'student'`.

Uploads: PDF and DOCX up to `DOCUMENT_MAX_UPLOAD_MB` (default 20), JPEG/PNG
up to 10 MB. Documents are never deleted from the admin UI — publish or
archive.

The fourth file (`20260908000004_document_extractions.sql`, Phase 11B) adds
the admin-only `document_extractions` table (extracted text + statistics,
one row per document) and lets admins update `processing_status`. Students
have no access to it. No existing data changes.

### 2A.1a Document processing (Phase 11B)
Processing is started by an admin from `/admin/documents` (Process / Retry /
Reprocess) and runs inside that request; nothing runs in the background. All
limits are optional environment variables with safe defaults:

| Variable | Default | Meaning |
| --- | --- | --- |
| `DOCUMENT_MAX_PAGES` | `300` | PDFs with more pages fail with `too_many_pages` |
| `DOCUMENT_MAX_OCR_PAGES` | `20` | Maximum pages sent to OCR (scanned PDFs) |
| `DOCUMENT_PROCESSING_TIMEOUT_MS` | `90000` | Whole-document time budget (`timeout`) |
| `DOCUMENT_MAX_EXTRACTED_CHARACTERS` | `1500000` | Larger results fail (`too_much_text`); text is never truncated |
| `DOCUMENT_MIN_TEXT_QUALITY_SCORE` | `60` | 0–100 gate; below it native text is treated as unusable |
| `DOCUMENT_MIN_TEXT_CHARACTERS` | `200` | Minimum usable characters |
| `DOCUMENT_OCR_PROVIDER` | `none` | OCR backend. With `none`, scanned PDFs and images fail with a clear "OCR not configured" message instead of producing empty text |

No OCR vendor is bundled or required. PDF text and DOCX extraction work
offline with no credentials. Keep the timeout below your host's request
timeout (Vercel functions default to 60 s on Hobby — set
`DOCUMENT_PROCESSING_TIMEOUT_MS=50000` there).

### 2A.1b Important Questions (Phase 11C)
Apply `supabase/migrations/20260909000001_important_questions.sql` after the
Phase 11B migration (SQL editor or `supabase db push`). It only adds the two
new tables and the `student_important_questions` view; nothing existing is
altered. No new environment variables: AI
generation uses the provider configured in section 2.6 and runs inside the
admin's request (bounded by `AI_REQUEST_TIMEOUT_MS`; on Vercel Hobby keep it
under 60 s). Generated questions are always saved as **drafts** and must be
published by an admin from `/admin/important-questions`.

### 2A.1d Study progress (Phase 16)
Apply `supabase/migrations/20260910000001_study_progress.sql` after all earlier
migrations. It creates `public.study_progress` (explicit study-plan task
completions only; quiz/exam history is read from `quiz_attempts`), with
owner-only SELECT/INSERT/DELETE policies, no UPDATE grant, nothing for `anon`
and no admin access. No new environment variables.

### 2A.1c Document deletion (Phase 11D)
Apply `supabase/migrations/20260909000002_document_deletion.sql` (one grant +
one admin-only DELETE policy). Deleting a document removes its row and
extraction, nulls the source link on important questions (they are kept),
and then deletes the R2 object with the existing credentials (`DeleteObject`
permission is part of the "Object Read & Write" token). If the object delete
fails, the admin sees a warning and the key is logged server-side as
`document.delete.orphaned_object` for manual cleanup in the R2 dashboard.
No new environment variables.

### 2A.2 Create the R2 bucket and credentials
1. Cloudflare dashboard → **R2 Object Storage** → **Create bucket**, e.g.
   `examforge-documents`. Leave it **private** — do **not** enable public
   access or a custom domain. The application accesses documents
   server-side; when an admin opens a PDF the server (after `requireAdmin()`)
   mints a presigned URL that expires after 15 minutes.
2. On the R2 overview page copy the **Account ID**.
3. **Manage R2 API Tokens** → **Create API token**:
   - Permissions: **Object Read & Write**
   - Specify bucket: only the bucket from step 1
   - TTL: as you prefer
4. Copy the **Access Key ID** and **Secret Access Key** (shown once).

### 2A.3 Configure `.env.local`
```dotenv
R2_ACCOUNT_ID=<account id>
R2_ACCESS_KEY_ID=<access key id>
R2_SECRET_ACCESS_KEY=<secret access key>
R2_BUCKET_NAME=examforge-documents
# R2_URL_TTL_SECONDS=900    # optional presigned-URL lifetime, 60–3600
```
All of these are server-only (no `NEXT_PUBLIC_` prefix); the secret never
reaches the browser. Restart `npm run dev` afterwards. When all four are
missing, `/admin` still loads, lists existing documents and shows
"Document storage is not configured" with uploads disabled. When only
*some* are set, `/admin` shows "partially configured" naming the missing
variables (never their values) — fix them; a partial client is never built.

#### Upload size limit
The maximum PDF size is `DOCUMENT_MAX_UPLOAD_MB` (default **20**, allowed
1–100). The same value is consumed twice by one parser
(`src/lib/storage/upload-limit.ts`):

| Layer | Limit | When read |
| --- | --- | --- |
| Next.js Server Action body (`next.config.ts`) | `DOCUMENT_MAX_UPLOAD_MB + 1` MB (room for form fields) | build / `next dev` start |
| Application validation (`validatePdfFile`) | exactly `DOCUMENT_MAX_UPLOAD_MB` MB, before any R2 call | every request |

**Changing the variable requires restarting `npm run dev` or re-running
`npm run build`** — Next.js evaluates its configuration at startup. If the
two ever differ (variable changed at runtime only), the smaller limit wins
and the form reports "The upload was rejected. Maximum size is N MB."

### 2A.4 Promote the first administrator (manual SQL, one time)
There is deliberately no UI, env-var bypass or "first user" rule for this.
`public.profiles` has `id` (= `auth.users.id`), `email` (mirrored from
`auth.users` by trigger) and `role text` (`student` | `admin`, default
`student`). In Dashboard → **SQL Editor**:

```sql
-- 1. find your user (confirms the email is spelled as stored)
select id, email, role from public.profiles where email = 'you@example.com';

-- 2. promote
update public.profiles set role = 'admin' where email = 'you@example.com';

-- 3. confirm
select id, email, role from public.profiles where role = 'admin';
```

4. Reload the app (no sign-out needed — the role is read from the database
   on every request). **Admin** appears in the avatar menu.
5. Open `/admin`; a student account visiting the same URL is sent to
   `/dashboard`.
Students cannot set this column (`role` is excluded from the UPDATE grant).
To demote: `update public.profiles set role = 'student' where email = '…';`

---

## 3. Final `.env.local` shape

```dotenv
NEXT_PUBLIC_SITE_URL=            # optional locally (defaults to http://localhost:3000); REQUIRED in production for canonical URLs/sitemap
NEXT_PUBLIC_SUPABASE_URL=https://xxxxxxxxxxxx.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=eyJ...
# No SUPABASE_SERVICE_ROLE_KEY: the app uses RLS/database-backed roles only.

AI_PROVIDER=gemini
GEMINI_API_KEY=AIza...
GROQ_API_KEY=gsk_...                      # optional: automatic fallback
OPENROUTER_API_KEY=                       # optional: automatic fallback

AI_MAX_ANSWERS_PER_DAY=50
AI_MAX_QUIZZES_PER_DAY=20

# optional — Razorpay Test Mode billing (Phase 27); see docs/PAYMENTS.md.
# Never use live keys or NEXT_PUBLIC_ names for any of these.
RAZORPAY_KEY_ID=rzp_test_...
RAZORPAY_KEY_SECRET=
RAZORPAY_WEBHOOK_SECRET=
EXAMFORGE_BILLING_MUTATION_TOKEN=
RAZORPAY_PLUS_MONTHLY_PLAN_ID=plan_...
RAZORPAY_PLUS_SEMESTER_PLAN_ID=plan_...
RAZORPAY_PLUS_ANNUAL_PLAN_ID=plan_...

# optional — advertising boundary (Phase 28); disabled unless explicitly set.
# `test` is a no-network preview and is rejected in production. A real provider
# remains blocked until a reviewed consent manager provides consent; see docs/ADVERTISING.md.
EXAMFORGE_AD_PROVIDER=none
# EXAMFORGE_ADSENSE_CLIENT_ID=ca-pub-1234567890123456
# EXAMFORGE_ADSENSE_NON_PERSONALIZED=true
# EXAMFORGE_ADSENSE_SLOT_DASHBOARD=
# EXAMFORGE_ADSENSE_SLOT_STUDENT_CORNER=
# EXAMFORGE_ADSENSE_SLOT_STUDY_PLAN=
# EXAMFORGE_ADSENSE_SLOT_PERFORMANCE=

# optional — admin document storage (Phase 11A)
R2_ACCOUNT_ID=
R2_ACCESS_KEY_ID=
R2_SECRET_ACCESS_KEY=
R2_BUCKET_NAME=
```

Restart `npm run dev` after editing `.env.local` — Next.js reads it at
startup only.

---

## 4. Verification checklist

```bash
npx tsc --noEmit     # 0 errors
npm run lint         # 0 problems
npm run build        # succeeds
npm run db:test      # 104 passed (offline; proves all migrations and Phase 27 billing/RLS lifecycle boundaries)
npm run payments:test # 16 passed (offline; Razorpay Test adapter, checkout server flow, HMAC/webhook, pricing SSR)
npm run advertising:test # 13 passed (offline; Phase 28 Free/Plus policy, config/CSP/consent, SSR and provider-loader boundary)
npm run ai:test      # 40 passed (offline; AI chain / prompts / schemas)
npm run ask:test     # 24 passed (offline; Ask AI core against real migrations)
npm run quiz:test    # 36 passed (offline; quiz generation/scoring/RLS + exam lifecycle against real migrations)
npm run quiz-ui:test # 10 passed (exam components server-rendered)
npm run answers:test # 13 passed (offline; answer library: list/search/filters/detail/save/delete/RLS)
npm run profile:test # 16 passed (profile & account settings)
npm run admin:test   # 26 passed (offline; admin role + documents with an in-memory storage adapter)
npm run student-corner:test # 26 passed (offline; student scoping, safe columns, signed-URL authorization, UI filter model)
npm run performance:test    # 100 passed (offline; analytics metrics/status/recommendations, Phase 13 trends, Phase 18 90-day history + RLS-scoped data tests)
npm run exam-prep:test      # 23 passed (offline; workspace assembly, URL validation, next-step order + real-migration scope tests)
npm run exam-prep-ui:test   # 8 passed (offline; /exam-prep components server-rendered against DTO fixtures)
npm run study-progress:test    # 10 passed (offline; Phase 16 completion lifecycle, history, security against real migrations)
npm run study-progress-ui:test # 7 passed (offline; /progress components + exam-prep card against DTO fixtures)
npm run navigation:test        # 17 passed (offline; Phase 17 subject/module context parse/validate/build matrix + planner scoping)
npm run navigation-ui:test     # 7 passed (offline; context-aware quiz/IQ/study-plan/progress components server-rendered)
npm run readiness:test         # 42 passed (offline; Phase 19 decision matrix, DTO assembly, security against real migrations)
npm run readiness-ui:test      # 13 passed (offline; /readiness components server-rendered against engine output)
npm run performance-ui:test # 46 passed (offline; /performance, progress-over-time and Phase 18 history components server-rendered against DTO fixtures + one real-migration run)
npm run study-planner:test  # 25 passed (offline; priorities, task generation, ordering, states, links + real-migration scope tests)
npm run study-planner-ui:test # 9 passed (offline; /study-plan components rendered against StudyPlan fixtures)
```

- [ ] Signup creates a `profiles` row automatically
- [ ] Onboarding lists 2022 Scheme, CSE/ISE/AIML, semesters 1–8
- [ ] Dashboard shows name + branch + semester
- [ ] Table Editor → `profiles` shows only *your* row when viewed with the
      anon key (RLS) — quick check: Dashboard → **SQL Editor** →
      `select * from profiles;` returns all rows (service role), while the
      app only ever sees the signed-in user's row
- [ ] `AI_PROVIDER` set and its key present; `GET /api/ai/test` shows `health.ok`

---

## 5. Troubleshooting

| Symptom | Fix |
| --- | --- |
| "Supabase is not configured" page | `.env.local` missing/empty `NEXT_PUBLIC_SUPABASE_*`; restart dev server |
| Signup works but `/onboarding` shows "Profile unavailable" | Migrations not applied → run `npx supabase db push` |
| Onboarding says "Academic data is currently unavailable" | Seed migration not applied, or RLS blocked → re-run `db push`; check `schemes` has rows |
| Email confirmation link opens localhost but says invalid | Redirect URL not whitelisted (1.4) or link expired (re-request) |
| `db push` asks for a password repeatedly | Use the *database* password from project creation, not your Supabase login |
| Free-tier email limit hit | Turn *Confirm email* OFF during development |

---

## 6. Production

See `docs/DEPLOYMENT.md` (Phase 23): hosting, environment inventory,
Supabase/R2/AI production configuration, CI/CD, domain/DNS, smoke tests,
rollback and the launch checklist. For the strictly separate Razorpay **Test
Mode** dashboard, plan, private writer-capability, and webhook procedure, see
`docs/PAYMENTS.md`; it is manual and has not been completed in this sandbox.
Advertising is disabled by default; its provider, consent, CSP, and manual
browser-validation process is in `docs/ADVERTISING.md`.
