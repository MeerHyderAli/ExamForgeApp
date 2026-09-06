# ExamForge AI — Product Specification

> **VTU Prep AI** — Your AI-powered VTU exam preparation companion.
>
> This document is the canonical product + architecture specification for all
> build phases. It is kept in-repo so every development session (human or
> agent) works from the same source of truth.

AI-powered study assistant for Visvesvaraya Technological University (VTU)
engineering students.

**IMPORTANT:** Build a functional full-stack application with clean
architecture, reusable components, proper database integration,
authentication, and AI integration — not a static prototype. Maintain
architectural consistency throughout the project.

---

## 1. PRODUCT PURPOSE

The problem: VTU engineering students struggle with:

- Finding exam-ready answers.
- Understanding how much to write for different marks.
- Getting answers aligned with their specific subject and module.
- Identifying important concepts.
- Practicing through quizzes.
- Switching between learning concepts and preparing exam answers.

Generic AI tools (ChatGPT, etc.) provide answers but do not automatically
understand VTU academic context, marks structure, subject, module, scheme, or
exam-answer formatting.

The application provides:

1. VTU exam-ready answers.
2. Marks-based answer generation.
3. Beginner-friendly explanations.
4. AI-generated quizzes.
5. Subject and module context.
6. Saved study materials.

## 2. TARGET USERS

Primary: VTU engineering students (undergraduate).

Initial branches:

- Computer Science Engineering
- Information Science Engineering
- Artificial Intelligence and Machine Learning

Architecture must allow adding more branches later.

## 3. APPLICATION NAME

- Application name: **VTU Prep AI**
- Tagline: **Your AI-powered VTU exam preparation companion.**

## 4. CORE MVP FEATURES

### A. Authentication (Phase 2 — DONE)

Sign up, log in, log out, reset password. Supabase Authentication. Store
additional student profile information.

### B. Student Academic Profile (Phase 4)

Onboarding after signup: Full name, VTU Scheme, Branch, Semester
(e.g. Scheme: 2022, Branch: CSE, Semester: 3). Stored in the database;
updatable later.

### C. Subject Selection (Phase 3/4)

Scheme → Branch → Semester → Subject → Module. Hierarchical academic
structure, e.g. Scheme 2022 → CSE → Sem 3 → Programming in Python →
Module 1 – Introduction to Python. Sample seed data initially. **Do NOT
hardcode the structure in frontend components** — academic data lives in the
database.

### D. AI Exam Answer Generator (Phase 7 — main feature)

Student enters a question (e.g. "Explain global and local variables in
Python"), selects Subject, Module, and Marks (2 / 5 / 10). The AI generates a
marks-appropriate, academically structured answer:

- **2 Marks:** short definition, key explanation, one concise example if relevant.
- **5 Marks:** definition, explanation, important points, syntax/diagram if applicable, example.
- **10 Marks:** introduction, definition, detailed explanation, subsections, syntax, example, diagram description if relevant, advantages/applications/conclusion where appropriate.

### E. Two AI Modes

- **EXAM MODE** — formal VTU examination-ready answers: academic, structured,
  clear headings, suitable length for marks, no conversational language,
  examples when appropriate.
- **LEARN MODE** — beginner-friendly: simple English, real-world analogies,
  step-by-step, examples.

UI must clearly allow switching between modes.

### F. Quiz Generator (Phase 8)

Student selects Subject, Module, Difficulty (Easy/Medium/Hard), length
(5 or 10 questions). AI generates multiple-choice questions, each with:
question, four options, correct answer, explanation. Interactive quiz
completion. After completion show: score, correct answers, incorrect
answers, explanations, weak topics. Store quiz attempts in the database.

### G. Saved Answers (Phase 9)

Save / view / delete / search AI-generated answers. Each saved answer
includes: question, generated answer, subject, module, marks, mode, date
created.

### H. Dashboard (Phase 5)

Welcome message, academic profile, recently generated answers, recent
quizzes, quick actions (Ask AI, Generate Quiz, Saved Answers, Profile).
Clean and focused design.

## 5. UI PAGES

Public:

- `/` — Landing page
- `/auth/login`
- `/auth/signup`
- `/auth/forgot-password`

Private:

- `/onboarding`
- `/dashboard`
- `/ask`
- `/quiz`
- `/quiz/[id]`
- `/quiz/[id]/results`
- `/saved`
- `/profile`

## 6. LANDING PAGE DESIGN

Navigation: Logo, Features, How It Works, Login, Get Started.

Hero:

- Headline: **Prepare Smarter. Score Better.**
- Subheadline: AI-powered VTU exam preparation personalized for your
  subject, module, and marks.
- Primary CTA: **Start Studying Free**
- Secondary CTA: **Explore Features**

Features:

1. Exam Ready Answers — structured answers for 2/5/10 marks.
2. Learn Mode — difficult concepts in simple language.
3. AI Quizzes — personalized quizzes.
4. VTU Context — answers based on scheme, branch, semester, subject, module.

How it works: 1. Select your subject. 2. Ask your question. 3. Choose marks
and mode. 4. Get your personalized answer.

Design: modern SaaS education product — not a generic college project.

## 7. DESIGN SYSTEM

Next.js, TypeScript, Tailwind CSS, shadcn/ui.

Principles: clean, modern, minimal, professional, student-friendly,
responsive, mobile-friendly. Generous whitespace, card-based UI, clear
typography hierarchy, consistent spacing, subtle animations, good
empty/loading/error states.

Avoid: excessive gradients, too many colors, cluttered dashboards, overly
rounded everything, generic AI-generated UI patterns.

## 8. DATABASE ARCHITECTURE

Supabase PostgreSQL. Tables:

**PROFILES** — id, full_name, email, scheme_id, branch_id, semester_id,
created_at, updated_at

**SCHEMES** — id, name, year, created_at

**BRANCHES** — id, name, code, created_at

**SEMESTERS** — id, number, branch_id, scheme_id

**SUBJECTS** — id, name, code, branch_id, semester_id, scheme_id

**MODULES** — id, name, number, subject_id

**GENERATED_ANSWERS** — id, user_id, subject_id, module_id, question,
answer, marks, mode, created_at

**QUIZZES** — id, user_id, subject_id, module_id, difficulty,
question_count, quiz_data, created_at

**QUIZ_ATTEMPTS** — id, quiz_id, user_id, score, total_questions, answers,
completed_at

**SAVED_ANSWERS** — id, user_id, generated_answer_id, created_at

Proper foreign keys. Row Level Security on: profiles, generated answers,
quizzes, quiz attempts, saved answers (users access only their own data).

## 9. AI ARCHITECTURE

**Do not tightly couple the application to any single AI provider.**
Use an AI Provider Abstraction Layer. Start with a free/low-cost
provider with a generous free tier; the provider must be replaceable
without major frontend/business-logic changes.

Possible providers: Google Gemini free tier, Groq free tier, OpenRouter
free models, Hugging Face inference, other suitable providers.

### AI provider structure

```
src/lib/ai/
  provider.ts      # common interface
  types.ts
  factory.ts       # provider selection (centralized)
  config.ts        # Zod-validated env config (exists since Phase 2)
  providers/
    gemini.ts
    groq.ts
    openrouter.ts
    mock.ts
  prompts/
    exam-mode.ts
    learn-mode.ts
    quiz.ts
  schemas/
    answer-schema.ts
    quiz-schema.ts
```

Common interface (conceptual): `AIProvider` with `generateAnswer()` and
`generateQuiz()`. The rest of the application communicates only with this
interface. Frontend components never talk to a provider directly; API routes
go through the abstraction layer. Provider is replaceable via configuration.

### Provider configuration

Environment variables: `AI_PROVIDER` (e.g. `gemini`). Supported values:
`gemini`, `groq`, `openrouter`, `mock`. Selection logic centralized. No
provider-specific code scattered through the app.

### AI API security

Never expose AI API keys in frontend code. All AI requests go through
server-side API routes: `/api/ai/generate-answer`,
`/api/ai/generate-quiz`. The route validates auth, validates input with
Zod, retrieves academic context, constructs prompts internally, calls the
provider through the abstraction layer, validates the response, and
returns structured data. The frontend must not construct system prompts.

### Exam mode system prompt

> You are an academic AI assistant specialized in helping VTU engineering
> students prepare for university examinations. Generate answers suitable
> for VTU engineering examinations.
>
> Context: Scheme: {scheme}, Branch: {branch}, Semester: {semester},
> Subject: {subject}, Module: {module}, Question: {question}, Marks: {marks}
>
> Rules: Answer the exact question asked. Maintain academic accuracy. Use
> clear headings and subheadings. Adjust answer length according to marks.
> Include definitions where appropriate. Include technical explanations.
> Include syntax, formulas, diagrams, tables, or examples when relevant. Do
> not add unnecessary information. Do not mention that you are an AI. Do not
> invent academic facts. If unsure about factual information, clearly
> indicate uncertainty. Use simple but academically appropriate English.
> Keep the answer relevant to the selected VTU subject and module. Do not
> generate unrelated topics. Prioritize clarity and exam usefulness.
>
> Marks formatting:
> - 2 marks: concise and direct answer (definition/direct explanation, key
>   concept, short example only if necessary).
> - 5 marks: moderate structured explanation (definition, core explanation,
>   important points, syntax/formula/diagram description where relevant,
>   example where appropriate).
> - 10 marks: detailed well-structured examination answer (introduction,
>   definition, detailed explanation with clear subsections, technical
>   concepts, syntax/formulas/tables/diagram descriptions where relevant,
>   example, applications/advantages/conclusion where appropriate).
>
> Return clean Markdown.

### Learn mode system prompt

> You are an expert engineering teacher helping a beginner understand
> technical concepts.
>
> Context: Scheme, Branch, Semester, Subject, Module, Question (as above).
>
> Rules: Explain from basic concepts. Use simple English. Break complex
> concepts into smaller steps. Use real-world analogies when useful. Include
> technical examples. Avoid unnecessary jargon. Assume the student may be
> learning the topic for the first time. Explain why the concept matters.
> Keep explanations relevant to the selected academic subject. End with a
> short summary. Do not oversimplify to the point of inaccuracy.
>
> Return clean Markdown.

### AI response validation

Never blindly trust AI output. Validate before sending to users.

Answers: not empty, valid text, within configured limits, no malformed data.

Quizzes: valid JSON, required number of questions, exactly four options per
question, valid correct-answer index, explanation exists, topic exists. Use
Zod schemas.

### AI failure handling

Handle: provider timeout, quota exceeded, rate limits, invalid response,
provider outage, network errors. Never expose raw provider errors.
User-friendly message, e.g. "AI generation is temporarily unavailable.
Please try again in a few moments."

### AI usage control

Configurable limits from environment (not hardcoded):
`MAX_ANSWERS_PER_DAY`, `MAX_QUIZZES_PER_DAY`. Prepare for future
subscription plans (Free: limited daily generations; Premium: higher/
unlimited) — do not implement payments in v1.

### Provider switching

Switching providers requires only: adding/updating a provider adapter,
updating environment variables, updating configuration. Must NOT require
changes to: frontend UI, database structure, authentication, API routes,
business logic, quiz interface, answer interface.

## 10. QUIZ AI SYSTEM

Separate API route: `/api/ai/generate-quiz`. Input: subject, module,
difficulty, number_of_questions. Uses the same AI Provider Abstraction
Layer (never a specific provider directly).

Required JSON output:

```json
{
  "questions": [
    {
      "question": "Question text",
      "options": ["Option 1", "Option 2", "Option 3", "Option 4"],
      "correctAnswer": 0,
      "explanation": "Explanation of the correct answer",
      "topic": "Topic name"
    }
  ]
}
```

Request structured JSON where the provider supports it; otherwise safe
parsing + validation. Validate with Zod before storing. On validation
failure: retry once if appropriate, else user-friendly error.

### Quiz system prompt

> You are an academic quiz generator for VTU engineering students. Generate
> multiple-choice questions based strictly on the following academic
> context: Subject: {subject}, Module: {module}, Difficulty: {difficulty},
> Number of questions: {number_of_questions}.
>
> Rules: Generate exactly the requested number of questions. Each question
> must have exactly four options. Only one option must be correct. Questions
> must be academically accurate. Questions must be relevant to the selected
> subject and module. Difficulty must match the requested level. Avoid
> duplicate questions. Provide a clear explanation for the correct answer.
> Assign a topic to every question. Do not include questions outside the
> selected module.
>
> Return only valid JSON matching the required schema.

## 11. SECURITY

Supabase authentication, protected routes, server-side API validation,
environment variables, rate-limiting preparation, Zod input validation,
Supabase RLS, server-side AI provider calls, AI usage-limit preparation.

Never expose: Supabase service role keys, AI provider API keys, internal
provider configuration. All secrets server-side only.

## 12. ERROR HANDLING

Proper loading (AI generation), error (AI API), empty (no saved answers),
network (connection failure), and authentication (unauthorized access)
states. User-friendly messages.

## 13. PROJECT STRUCTURE

```
src/
  app/
  components/
    ui/
    layout/
    dashboard/
    study/
    quiz/
  features/
    auth/
    answers/
    quiz/
    profile/
  hooks/
  lib/
    supabase/
    ai/
      providers/
      prompts/
      schemas/
    utils/
  types/
```

Avoid putting everything in `page.tsx` files. Reusable components.

## 14. ENVIRONMENT VARIABLES

```
NEXT_PUBLIC_SUPABASE_URL
NEXT_PUBLIC_SUPABASE_ANON_KEY
SUPABASE_SERVICE_ROLE_KEY
AI_PROVIDER
GEMINI_API_KEY
GROQ_API_KEY
OPENROUTER_API_KEY
AI_MAX_ANSWERS_PER_DAY
AI_MAX_QUIZZES_PER_DAY
```

Only the selected provider's key is required. Development example:
`AI_PROVIDER=gemini` + `GEMINI_API_KEY=...`. Switching:
`AI_PROVIDER=groq` + `GROQ_API_KEY=...` — no frontend changes.

## 15. DEVELOPMENT RULES

TypeScript everywhere; proper types; avoid `any`; reusable components;
frontend/business-logic separation; validate all inputs; loading states;
error handling; clean readable code; no unnecessary dependencies; no
unmarked placeholder code; no hardcoded API keys; no hardcoded academic
data in React components; responsive; server-side operations where
appropriate; no single-provider coupling; all AI through the abstraction
layer; provider switching via configuration; respect free-tier limits;
usage limits to prevent abuse.

## 16. DEVELOPMENT PROCESS (PHASES)

Build phase by phase; test and fix each phase before proceeding.

- **Phase 1 — Project initialization** ✅
  Next.js, TypeScript, Tailwind, shadcn/ui, Supabase client structure,
  Zod, folder structure, env template, base layout.
- **Phase 2 — Authentication** ✅
  Signup, login, logout, forgot/reset password, protected routes,
  session handling.
- **Phase 3 — Database architecture**
  Schema, FKs, RLS policies, profile creation, academic hierarchy, seed
  sample data.
- **Phase 4 — Student onboarding**
  Full name, scheme, branch, semester. No dashboard access until
  onboarding complete.
- **Phase 5 — Dashboard**
  Welcome, academic profile summary, recent answers, recent quizzes,
  quick actions.
- **Phase 6 — AI infrastructure**
  Provider interface, factory, config, prompts, Zod response validation,
  error handling; one free-tier provider configured; test server-side.
- **Phase 7 — AI answer generator**
  `/ask`: subject, module, marks, mode; validation, loading, generation,
  Markdown rendering, error handling, save.
- **Phase 8 — Quiz generator**
  Subject, module, difficulty, count; JSON validation, interactive quiz,
  scoring, explanations, results, weak topics, attempt storage.
- **Phase 9 — Saved answers**
  Save/view/search/delete/open; ownership validation.
- **Phase 10 — Error handling & polish**
  Loading/error/empty states, responsiveness, form validation,
  accessibility, navigation, performance, dead-code removal.
- **Phase 11 — Testing**
  Auth, protected routes, DB ops, AI generation, invalid inputs, API/
  provider failures, quiz generation, saving, mobile.
- **Phase 12 — Deployment**
  Vercel (front+back), Supabase (DB+auth), production env vars, auth
  redirect URLs, security settings, test deployed app.

## 17. GROUND RULES

Complete each phase only; verify (no build errors, no TS errors, dev
server runs) before stopping. Do not jump ahead. Maintain awareness of the
full architecture across all phases.
