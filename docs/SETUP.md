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

The app reads **one** provider from `AI_PROVIDER` and only needs *that*
provider's key. Start with **Gemini** (generous free tier, good for
structured JSON quizzes); keep a Groq key as a fallback.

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

### 2.3 OpenRouter (optional, many models)
1. https://openrouter.ai/keys → create key. Some models are free (`:free`
   suffix); others need credits.
2. `AI_PROVIDER=openrouter` + `OPENROUTER_API_KEY=sk-or-...`.

### 2.4 Usage limits
```
AI_MAX_ANSWERS_PER_DAY=50
AI_MAX_QUIZZES_PER_DAY=20
```
Per-user daily caps enforced server-side from Phase 7/8. Tune freely.

> Switching providers later is an env change only — no code changes.

---

## 3. Final `.env.local` shape

```dotenv
NEXT_PUBLIC_SUPABASE_URL=https://xxxxxxxxxxxx.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=eyJ...
SUPABASE_SERVICE_ROLE_KEY=eyJ...          # server-only, optional

AI_PROVIDER=gemini
GEMINI_API_KEY=AIza...
GROQ_API_KEY=                             # only if AI_PROVIDER=groq
OPENROUTER_API_KEY=                       # only if AI_PROVIDER=openrouter

AI_MAX_ANSWERS_PER_DAY=50
AI_MAX_QUIZZES_PER_DAY=20
```

Restart `npm run dev` after editing `.env.local` — Next.js reads it at
startup only.

---

## 4. Verification checklist

```bash
npx tsc --noEmit     # 0 errors
npm run lint         # 0 problems
npm run build        # succeeds
npm run db:test      # 40 passed (offline; proves the migration files)
```

- [ ] Signup creates a `profiles` row automatically
- [ ] Onboarding lists 2022 Scheme, CSE/ISE/AIML, semesters 1–8
- [ ] Dashboard shows name + branch + semester
- [ ] Table Editor → `profiles` shows only *your* row when viewed with the
      anon key (RLS) — quick check: Dashboard → **SQL Editor** →
      `select * from profiles;` returns all rows (service role), while the
      app only ever sees the signed-in user's row
- [ ] `AI_PROVIDER` set and its key present (used from Phase 6)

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

## 6. Later: production (Phase 12)

Handled in Phase 12 — Vercel project, the same env vars in Vercel → Settings
→ Environment Variables, and adding the Vercel URL to Supabase Redirect
URLs / Site URL. Nothing to do now.
