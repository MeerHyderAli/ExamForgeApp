/**
 * Quiz core integration tests: REAL migrations (PGlite mock Supabase) +
 * REAL AI runtime with a scripted provider. No network, no keys.
 */
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { after, before, beforeEach, describe, it } from "node:test";

import { createClient as createSupabase, type SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/types/database";

process.env.NEXT_PUBLIC_SUPABASE_URL = "http://127.0.0.1:54321";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon";
process.env.AI_PROVIDER = "mock";
process.env.AI_MAX_QUIZZES_PER_DAY = "20";

const SB = process.env.NEXT_PUBLIC_SUPABASE_URL;
type Db = SupabaseClient<Database>;

async function signUp(email: string): Promise<{ id: string; db: Db }> {
  const res = await fetch(`${SB}/auth/v1/signup`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password: "password123", data: { full_name: "Test " + email } }),
  });
  const s = (await res.json()) as { access_token: string; user: { id: string } };
  const db = createSupabase<Database>(SB, "anon", {
    auth: { persistSession: false },
    global: { headers: { authorization: `Bearer ${s.access_token}` } },
  });
  return { id: s.user.id, db };
}

import { generateQuizForUser, loadActiveQuiz, submitQuizForUser } from "../core";
import { getAiConfig } from "@/lib/ai/config";
import { AIAuthenticationError, AIProviderError, AITimeoutError } from "@/lib/ai/errors";
import { createAiRuntime } from "@/lib/ai/factory";
import { silentAiLogger } from "@/lib/ai/logger";
import { createMockProvider } from "@/lib/ai/providers/mock";
import type { AIProvider } from "@/lib/ai/types";

type Behaviour = "ok" | "server" | "auth" | "timeout" | "malformed" | "wrong_count" | "dup_options" | "bad_index";
let behaviour: Behaviour = "ok";
let providerCalls = 0;
const good = createMockProvider();
const scripted: AIProvider = {
  name: "gemini",
  model: "scripted",
  async complete(input) {
    providerCalls++;
    if (behaviour === "server") throw new AIProviderError("gemini: 503", { provider: "gemini", status: 503 });
    if (behaviour === "auth") throw new AIAuthenticationError("gemini: 401", { provider: "gemini", status: 401 });
    if (behaviour === "timeout") throw new AITimeoutError("gemini: timeout", { provider: "gemini" });
    if (behaviour === "malformed") return { text: "Sure! Here is your quiz: ...", model: "scripted" };
    const base = JSON.parse((await good.complete(input)).text) as {
      questions: { question: string; options: string[]; correctAnswer: number; explanation: string; topic: string }[];
    };
    if (behaviour === "wrong_count") base.questions.pop();
    if (behaviour === "dup_options") base.questions[0].options[1] = base.questions[0].options[0];
    if (behaviour === "bad_index") base.questions[0].correctAnswer = 4;
    return { text: JSON.stringify(base), model: "scripted" };
  },
};
const LIMIT = 20; // checkAiUsage reads process.env; keep in sync with AI_MAX_QUIZZES_PER_DAY above
const runtime = createAiRuntime({
  config: getAiConfig({ AI_PROVIDER: "gemini", GEMINI_API_KEY: "x", AI_MAX_QUIZZES_PER_DAY: String(LIMIT) }),
  logger: silentAiLogger,
  createProvider: () => scripted,
});

type Profile = Database["public"]["Tables"]["profiles"]["Row"];
type Ctx = { user: { id: string }; profile: Profile; db: Db };
let current: Ctx;
const logs: string[] = [];
const ctx = () => ({ ...current, runtime, log: (e: string) => logs.push(e) });
const gen = (raw: unknown) => generateQuizForUser(ctx(), raw);
const submit = (raw: unknown) => submitQuizForUser(ctx(), raw);

let alice: Awaited<ReturnType<typeof signUp>>;
let bob: Awaited<ReturnType<typeof signUp>>;
let sem3: { id: string; scheme_id: string; branch_id: string };
let subject: { id: string; name: string };
let module1: { id: string };
let otherSubjectModule: { id: string };
let otherSemesterSubject: { id: string; moduleId: string };

async function setProfile(u: { id: string; db: Db }, sem: typeof sem3 | null, completed = true) {
  const patch = sem
    ? { scheme_id: sem.scheme_id, branch_id: sem.branch_id, semester_id: sem.id, onboarding_completed: completed }
    : { scheme_id: null, branch_id: null, semester_id: null, onboarding_completed: false };
  const { error } = await u.db.from("profiles").update(patch).eq("id", u.id);
  assert.ifError(error);
  const { data } = await u.db.from("profiles").select("*").eq("id", u.id).single();
  return data!;
}

async function usageCount(u: { id: string; db: Db }) {
  const { count } = await u.db.from("ai_usage").select("id", { count: "exact", head: true }).eq("user_id", u.id).eq("operation", "quiz");
  return count ?? 0;
}

describe("Quiz core (real migrations + scripted provider)", () => {
  let mock: ChildProcess;
  before(async () => {
    mock = spawn("node", ["supabase/tests/mock-supabase.mjs"], { stdio: ["ignore", "pipe", "inherit"] });
    await new Promise<void>((resolve, reject) => {
      mock.stdout!.on("data", (d: Buffer) => d.toString().includes("mock supabase on") && resolve());
      mock.on("exit", (c) => reject(new Error(`mock exited ${c}`)));
      setTimeout(() => reject(new Error("mock supabase did not start")), 20_000);
    });
  });
  after(() => mock?.kill());
  before(async () => {
    alice = await signUp("alice@quiz.test");
    bob = await signUp("bob@quiz.test");
    const { data: sems } = await alice.db.from("semesters").select("id, scheme_id, branch_id, number").order("number");
    sem3 = sems!.find((s) => s.number === 3)!;
    const { data: subs } = await alice.db.from("subjects").select("id, name").eq("semester_id", sem3.id).order("name");
    subject = subs![0];
    const { data: mods } = await alice.db.from("modules").select("id").eq("subject_id", subject.id).order("number");
    module1 = mods![0];
    const { data: mods2 } = await alice.db.from("modules").select("id").eq("subject_id", subs![1].id).limit(1);
    otherSubjectModule = mods2![0];
    const { data: osub } = await alice.db.from("subjects").select("id, semester_id").neq("semester_id", sem3.id).limit(1);
    const { data: omod } = await alice.db.from("modules").select("id").eq("subject_id", osub![0].id).limit(1);
    otherSemesterSubject = { id: osub![0].id, moduleId: omod![0].id };
  });

  beforeEach(async () => {
    behaviour = "ok";
    providerCalls = 0;
    const profile = await setProfile(alice, sem3);
    current = { user: { id: alice.id }, profile, db: alice.db };
  });

  const valid = (over: Record<string, unknown> = {}) => ({
    subjectId: subject.id,
    moduleId: module1.id,
    difficulty: "medium",
    questionCount: 5,
    ...over,
  });

  // --- validation ----------------------------------------------------------
  describe("validation", () => {
    it("rejects missing selection with field errors, provider not called", async () => {
      const r = await gen({ difficulty: "medium", questionCount: 5 });
      assert.equal(r.ok, false);
      if (!r.ok) {
        assert.equal(r.code, "validation");
        assert.ok(r.fieldErrors?.subjectId);
        assert.ok(r.fieldErrors?.moduleId);
      }
      assert.equal(providerCalls, 0);
    });
    it("rejects unsupported count / difficulty", async () => {
      for (const over of [{ questionCount: 7 }, { questionCount: 100 }, { difficulty: "expert" }]) {
        const r = await gen(valid(over));
        assert.equal(r.ok, false);
        if (!r.ok) assert.equal(r.code, "validation");
      }
      assert.equal(providerCalls, 0);
    });
  });

  // --- academic integrity ------------------------------------------------
  describe("academic integrity", () => {
    it("rejects a subject outside the user's semester", async () => {
      const r = await gen(valid({ subjectId: otherSemesterSubject.id, moduleId: otherSemesterSubject.moduleId }));
      assert.equal(r.ok, false);
      if (!r.ok) assert.equal(r.code, "academic_mismatch");
      assert.equal(providerCalls, 0);
    });
    it("rejects a module that belongs to a different subject", async () => {
      const r = await gen(valid({ moduleId: otherSubjectModule.id }));
      assert.equal(r.ok, false);
      if (!r.ok) assert.equal(r.code, "academic_mismatch");
      assert.equal(providerCalls, 0);
    });
    it("rejects an un-onboarded profile (no semester)", async () => {
      current.profile = await setProfile(alice, null);
      const r = await gen(valid());
      assert.equal(r.ok, false);
      if (!r.ok) assert.equal(r.code, "academic_mismatch");
      assert.equal(providerCalls, 0);
    });
  });

  // --- generation ----------------------------------------------------------
  describe("generation", () => {
    it("returns an ActiveQuiz with NO answer keys, persists the row and consumes quota", async () => {
      const u0 = await usageCount(alice);
      const r = await gen(valid({ questionCount: 10, difficulty: "hard" }));
      assert.ok(r.ok, JSON.stringify(r));
      if (!r.ok) return;
      assert.equal(r.quiz.questions.length, 10);
      assert.equal(r.quiz.difficulty, "hard");
      assert.equal(r.quiz.subject.id, subject.id);
      assert.equal(r.quiz.module.id, module1.id);
      for (const q of r.quiz.questions) {
        assert.deepEqual(Object.keys(q).sort(), ["options", "question"]);
        assert.equal(q.options.length, 4);
      }
      assert.ok(!JSON.stringify(r.quiz).includes("correctAnswer"));
      assert.ok(!JSON.stringify(r.quiz).includes("explanation"));
      assert.equal(providerCalls, 1);
      assert.equal(await usageCount(alice), u0 + 1);
      assert.equal(r.usage?.used, u0 + 1);
      const { data: row } = await alice.db.from("quizzes").select("id, user_id, difficulty, question_count, quiz_data").eq("id", r.quiz.id).single();
      assert.equal(row?.user_id, alice.id);
      assert.equal(row?.question_count, 10);
      assert.equal(row?.difficulty, "hard");
      assert.equal((row?.quiz_data as { questions: unknown[] }).questions.length, 10);
    });

    for (const [b, code] of [
      ["server", "ai_unavailable"],
      ["auth", "ai_unavailable"],
      ["timeout", "ai_timeout"],
      ["malformed", "ai_invalid"],
      ["wrong_count", "ai_invalid"],
      ["dup_options", "ai_invalid"],
      ["bad_index", "ai_invalid"],
    ] as const) {
      it(`${b} provider response → ${code}, nothing saved, no quota consumed`, async () => {
        behaviour = b;
        const u0 = await usageCount(alice);
        const r = await gen(valid({ difficulty: "easy" }));
        assert.equal(r.ok, false);
        if (!r.ok) {
          assert.equal(r.code, code);
          assert.ok(!/gemini|groq|openrouter|503|401/i.test(r.message), r.message);
        }
        assert.equal(await usageCount(alice), u0);
        const { count } = await alice.db.from("quizzes").select("id", { count: "exact", head: true }).eq("user_id", alice.id).eq("difficulty", "easy");
        assert.equal(count, 0);
      });
    }

    it("blocks at the daily limit without calling the provider", async () => {
      // fresh user: ai_usage rows cannot be deleted (no delete grant), so quota is per-user state
      const carol = await signUp("carol@quiz.test");
      const profile = await setProfile(carol, sem3);
      const cctx = { user: { id: carol.id }, profile, db: carol.db, runtime };
      // fill the window directly (append-only table, insert grant) rather than 20 generations
      const { error } = await carol.db.from("ai_usage").insert(Array.from({ length: LIMIT }, () => ({ user_id: carol.id, operation: "quiz" as const })));
      assert.ifError(error);
      providerCalls = 0;
      const r = await generateQuizForUser(cctx, valid());
      assert.equal(r.ok, false);
      if (!r.ok) {
        assert.equal(r.code, "limit_reached");
        assert.match(r.message, /limit/i);
        assert.equal(r.usage?.allowed, false);
      }
      assert.equal(providerCalls, 0);
      assert.equal(await usageCount(carol), LIMIT);
    });
  });

  // --- submission ----------------------------------------------------------
  describe("submission", () => {
    // mock provider: correctAnswer = i % 4
    const perfect = (n: number) => Array.from({ length: n }, (_, i) => i % 4);

    it("scores a full attempt server-side and returns the answer key + explanations", async () => {
      const g = await gen(valid());
      assert.ok(g.ok);
      if (!g.ok) return;
      const r = await submit({ quizId: g.quiz.id, answers: perfect(5) });
      assert.ok(r.ok, JSON.stringify(r));
      if (!r.ok) return;
      assert.equal(r.result.score, 5);
      assert.equal(r.result.total, 5);
      assert.equal(r.result.percentage, 100);
      assert.equal(r.result.answered, 5);
      assert.equal(r.result.questions.length, 5);
      for (const q of r.result.questions) {
        assert.equal(typeof q.correctAnswer, "number");
        assert.ok(q.explanation.length > 0);
        assert.equal(q.isCorrect, true);
      }
      const { data: attempts } = await alice.db.from("quiz_attempts").select("score, total_questions, completed_at, answers").eq("quiz_id", g.quiz.id);
      assert.equal(attempts?.length, 1);
      assert.equal(attempts![0].score, 5);
      assert.equal(attempts![0].total_questions, 5);
      assert.ok(attempts![0].completed_at);
      assert.equal((attempts![0].answers as unknown[]).length, 5);
    });

    it("handles partial + unanswered + wrong answers", async () => {
      const g = await gen(valid());
      assert.ok(g.ok);
      if (!g.ok) return;
      // q0 correct(0), q1 wrong(0 vs 1), q2 null, q3 correct(3), q4 wrong(1 vs 0)
      const r = await submit({ quizId: g.quiz.id, answers: [0, 0, null, 3, 1] });
      assert.ok(r.ok);
      if (!r.ok) return;
      assert.equal(r.result.score, 2);
      assert.equal(r.result.percentage, 40);
      assert.equal(r.result.answered, 4);
      assert.equal(r.result.questions[2].selected, null);
      assert.equal(r.result.questions[2].isCorrect, false);
      assert.equal(r.result.questions[1].isCorrect, false);
      const { data: attempts } = await alice.db.from("quiz_attempts").select("answers").eq("quiz_id", g.quiz.id);
      const stored = attempts![0].answers as { question_index: number; selected_option: number; is_correct: boolean }[];
      assert.equal(stored.length, 4); // unanswered not stored
      assert.ok(!stored.some((a) => a.question_index === 2));
    });

    it("rejects wrong answer length and out-of-range indexes", async () => {
      const g = await gen(valid());
      assert.ok(g.ok);
      if (!g.ok) return;
      const short = await submit({ quizId: g.quiz.id, answers: [0, 1] });
      assert.equal(short.ok, false);
      if (!short.ok) assert.equal(short.code, "validation");
      const bad = await submit({ quizId: g.quiz.id, answers: [0, 1, 2, 3, 9] });
      assert.equal(bad.ok, false);
      if (!bad.ok) assert.equal(bad.code, "validation");
      const { count } = await alice.db.from("quiz_attempts").select("id", { count: "exact", head: true }).eq("quiz_id", g.quiz.id);
      assert.equal(count, 0);
    });

    it("unknown quiz id → not_found", async () => {
      const r = await submit({ quizId: "11111111-1111-4111-8111-111111111111", answers: [0, 0, 0, 0, 0] });
      assert.equal(r.ok, false);
      if (!r.ok) assert.equal(r.code, "not_found");
    });

    it("dashboard helpers reflect completed attempts", async () => {
      const { listRecentQuizzes, countCompletedQuizzes } = await import("@/lib/data/quizzes");
      const before = await countCompletedQuizzes(alice.db, alice.id);
      const g = await gen(valid());
      assert.ok(g.ok);
      if (!g.ok) return;
      assert.equal(await countCompletedQuizzes(alice.db, alice.id), before); // generated, not completed
      assert.ok((await submit({ quizId: g.quiz.id, answers: perfect(5) })).ok);
      assert.equal(await countCompletedQuizzes(alice.db, alice.id), before + 1);
      const recent = await listRecentQuizzes(alice.db, { userId: alice.id, limit: 5 });
      assert.ok(recent.some((q) => q.id === g.quiz.id));
    });
  });

  // --- isolation -----------------------------------------------------------
  describe("isolation (RLS)", () => {
    it("bob cannot load or submit alice's quiz; nothing recorded", async () => {
      const g = await gen(valid());
      assert.ok(g.ok);
      if (!g.ok) return;
      const bobProfile = await setProfile(bob, sem3);
      const bobCtx = { user: { id: bob.id }, profile: bobProfile, db: bob.db, runtime };

      const seen = await loadActiveQuiz({ db: bob.db }, g.quiz.id);
      assert.equal(seen.ok, false);
      if (!seen.ok) assert.equal(seen.code, "not_found");
      const r = await submitQuizForUser(bobCtx, { quizId: g.quiz.id, answers: [0, 1, 2, 3, 0] });
      assert.equal(r.ok, false);
      if (!r.ok) assert.equal(r.code, "not_found");

      const { count } = await alice.db.from("quiz_attempts").select("id", { count: "exact", head: true }).eq("quiz_id", g.quiz.id);
      assert.equal(count, 0);
      // direct insert bypassing the core is also blocked by RLS
      const { error } = await bob.db.from("quiz_attempts").insert({ quiz_id: g.quiz.id, user_id: bob.id, total_questions: 5 });
      assert.ok(error);
      // and bob can't even see the quiz row
      const { data } = await bob.db.from("quizzes").select("id").eq("id", g.quiz.id);
      assert.equal(data?.length, 0);
    });

    it("loadActiveQuiz for the owner strips answer keys", async () => {
      const g = await gen(valid());
      assert.ok(g.ok);
      if (!g.ok) return;
      const q = await loadActiveQuiz({ db: alice.db }, g.quiz.id);
      assert.ok(q.ok);
      assert.ok(!JSON.stringify(q).includes("correctAnswer"));
      if (q.ok) assert.equal(q.quiz.questions.length, 5);
    });
  });
});
