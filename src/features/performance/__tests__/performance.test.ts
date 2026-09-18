/**
 * Phase 12A — Student performance analytics engine.
 *
 * Part 1: pure unit tests on the metric / status / ranking / recommendation
 *         functions with in-memory fixtures (no database).
 * Part 2: auth + data tests against the REAL migrations via the mock
 *         Supabase (PGlite + RLS): own data only, forged ids, profile scope,
 *         empty state, anonymous failure.
 */
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { after, before, describe, it } from "node:test";

import { createClient as createSupabase, type SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/types/database";
import type { SubjectWithModules } from "@/types";
import type { AnswerFact, AttemptFact } from "@/lib/data/performance";

process.env.NEXT_PUBLIC_SUPABASE_URL = "http://127.0.0.1:54321";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon";

import { MAX_RECOMMENDATIONS, MINIMUM_QUESTIONS_FOR_CLASSIFICATION, PERFORMANCE_AVERAGE_THRESHOLD, PERFORMANCE_STRONG_THRESHOLD } from "../constants";
import { computePerformanceAnalytics, getStudentPerformanceAnalytics } from "../core";
import { aggregateAttempts, buildOverview, buildSubjectPerformance, calculateAccuracy, classifyPerformance, pickExtreme, summarizeActivity } from "../metrics";
import { generateStudyRecommendations } from "../recommendations";
import type { ModulePerformance, SubjectPerformance } from "../types";
import { listAttemptFacts, loadPerformanceSourceData } from "@/lib/data/performance";

// ---------------------------------------------------------------- fixtures

const NOW = new Date("2026-09-09T12:00:00Z");
const SINCE = new Date(NOW.getTime() - 180 * 86_400_000).toISOString();
const daysAgo = (d: number) => new Date(NOW.getTime() - d * 86_400_000).toISOString();

function subject(id: string, name: string, moduleCount: number, code: string | null = null): SubjectWithModules {
  return {
    id,
    name,
    code,
    credits: null,
    scheme_id: "scheme",
    branch_id: "branch",
    semester_id: "sem",
    is_active: true,
    created_at: daysAgo(100),
    updated_at: daysAgo(100),
    modules: Array.from({ length: moduleCount }, (_, i) => ({
      id: `${id}-m${i + 1}`,
      subject_id: id,
      number: i + 1,
      name: `Module ${i + 1} of ${name}`,
      is_active: true,
      created_at: daysAgo(100),
      updated_at: daysAgo(100),
    })),
  } as SubjectWithModules;
}

let seq = 0;
function attempt(o: { module: string; score: number; total: number; completed?: boolean; at?: string }): AttemptFact {
  seq++;
  const at = o.at ?? daysAgo(1);
  return { id: `att-${seq}`, quizId: `quiz-${seq}`, subjectId: o.module.split("-m")[0], moduleId: o.module, score: o.score, totalQuestions: o.total, createdAt: at, completedAt: o.completed === false ? null : at };
}
function answer(module: string, at = daysAgo(1)): AnswerFact {
  return { subjectId: module.split("-m")[0], moduleId: module, createdAt: at };
}

const SUBJECTS = [subject("chem", "Chemistry", 3), subject("math", "Mathematics", 2), subject("phys", "Physics", 2)];

// ------------------------------------------------------------ unit tests

describe("Performance analytics engine (Phase 12A)", () => {
  describe("accuracy", () => {
    it("computes correct/attempted × 100", () => assert.equal(calculateAccuracy(7, 10), 70));
    it("is null (not 0%) when nothing attempted", () => {
      assert.equal(calculateAccuracy(0, 0), null);
      assert.equal(calculateAccuracy(0, 5), 0);
    });
    it("rounds consistently to one decimal", () => {
      assert.equal(calculateAccuracy(2, 3), 66.7);
      assert.equal(calculateAccuracy(1, 3), 33.3);
      assert.equal(calculateAccuracy(1, 8), 12.5);
    });
  });

  describe("status classification", () => {
    it("centralised thresholds are 75 / 50 / 5", () => {
      assert.equal(PERFORMANCE_STRONG_THRESHOLD, 75);
      assert.equal(PERFORMANCE_AVERAGE_THRESHOLD, 50);
      assert.equal(MINIMUM_QUESTIONS_FOR_CLASSIFICATION, 5);
    });
    it("strong at ≥ 75", () => {
      assert.equal(classifyPerformance(10, 75), "strong");
      assert.equal(classifyPerformance(10, 100), "strong");
    });
    it("average at 50–74.9", () => {
      assert.equal(classifyPerformance(10, 50), "average");
      assert.equal(classifyPerformance(10, 74.9), "average");
    });
    it("needs_improvement below 50", () => {
      assert.equal(classifyPerformance(10, 49.9), "needs_improvement");
      assert.equal(classifyPerformance(10, 0), "needs_improvement");
    });
    it("insufficient_data below the minimum question count or with null accuracy", () => {
      assert.equal(classifyPerformance(4, 100), "insufficient_data");
      assert.equal(classifyPerformance(0, null), "insufficient_data");
      assert.equal(classifyPerformance(5, 100), "strong");
    });
  });

  describe("attempt aggregation", () => {
    it("counts only completed attempts toward questions/accuracy but all toward attempts", () => {
      const c = aggregateAttempts([attempt({ module: "chem-m1", score: 4, total: 5 }), attempt({ module: "chem-m1", score: 0, total: 5, completed: false })]);
      assert.deepEqual(c, { attempts: 2, completedAttempts: 1, questionsAttempted: 5, correctAnswers: 4, incorrectAnswers: 1, accuracy: 80 });
    });
    it("empty input → zero counts and null accuracy", () => {
      assert.deepEqual(aggregateAttempts([]), { attempts: 0, completedAttempts: 0, questionsAttempted: 0, correctAnswers: 0, incorrectAnswers: 0, accuracy: null });
    });
    it("incorrect = attempted − correct (skipped questions are incorrect)", () => {
      const c = aggregateAttempts([attempt({ module: "chem-m1", score: 3, total: 10 })]);
      assert.equal(c.incorrectAnswers, 7);
    });
  });

  describe("subject & module performance", () => {
    const attempts = [
      attempt({ module: "chem-m1", score: 9, total: 10 }),
      attempt({ module: "chem-m2", score: 2, total: 10 }),
      attempt({ module: "math-m1", score: 3, total: 5 }),
      attempt({ module: "math-m1", score: 2, total: 5, completed: false }),
      attempt({ module: "math-m2", score: 4, total: 4 }),
    ];
    const answers = [answer("chem-m1"), answer("chem-m1"), answer("phys-m1")];
    const perf = buildSubjectPerformance(SUBJECTS, attempts, answers);

    it("includes every subject and module, even with zero activity", () => {
      assert.deepEqual(perf.map((s) => s.subjectId), ["chem", "math", "phys"]);
      assert.equal(perf[2].attempts, 0);
      assert.equal(perf[2].status, "insufficient_data");
      assert.equal(perf[2].accuracy, null);
      assert.equal(perf[2].modules.length, 2);
      assert.equal(perf[2].answersGenerated, 1);
    });
    it("aggregates subject totals across modules (completed only)", () => {
      const chem = perf[0];
      assert.equal(chem.attempts, 2);
      assert.equal(chem.questionsAttempted, 20);
      assert.equal(chem.correctAnswers, 11);
      assert.equal(chem.incorrectAnswers, 9);
      assert.equal(chem.accuracy, 55);
      assert.equal(chem.status, "average");
      assert.equal(chem.answersGenerated, 2);
      const math = perf[1];
      assert.equal(math.attempts, 3);
      assert.equal(math.completedAttempts, 2);
      assert.equal(math.questionsAttempted, 9);
      assert.equal(math.accuracy, 77.8);
      assert.equal(math.status, "strong");
    });
    it("classifies modules independently and keeps module number order", () => {
      const chem = perf[0];
      assert.deepEqual(chem.modules.map((m) => m.moduleNumber), [1, 2, 3]);
      assert.deepEqual(chem.modules.map((m) => m.status), ["strong", "needs_improvement", "insufficient_data"]);
      const math2 = perf[1].modules[1];
      assert.equal(math2.accuracy, 100);
      assert.equal(math2.status, "insufficient_data", "4 questions < minimum");
    });
    it("ignores attempts/answers for modules outside the given subject tree", () => {
      const p = buildSubjectPerformance(SUBJECTS, [attempt({ module: "other-m1", score: 5, total: 5 })], [answer("other-m1")]);
      assert.ok(p.every((s) => s.attempts === 0 && s.answersGenerated === 0));
    });
    it("sorts modules by number and subjects stay in the given (academic) order", () => {
      const s = subject("x", "X", 3);
      const shuffled = { ...s, modules: [s.modules[2], s.modules[0], s.modules[1]] } as SubjectWithModules;
      const p = buildSubjectPerformance([shuffled], [], []);
      assert.deepEqual(p[0].modules.map((m) => m.moduleNumber), [1, 2, 3]);
    });
  });

  describe("strongest / weakest", () => {
    const mk = (name: string, accuracy: number | null, q: number, status: SubjectPerformance["status"]) => ({ subjectName: name, accuracy, questionsAttempted: q, status });
    it("excludes insufficient_data", () => {
      const items = [mk("A", 100, 3, "insufficient_data"), mk("B", 60, 10, "average")];
      assert.equal(pickExtreme(items, "strongest", (s) => s.subjectName)?.subjectName, "B");
      assert.equal(pickExtreme(items, "weakest", (s) => s.subjectName)?.subjectName, "B");
    });
    it("returns null when nothing is classified", () => {
      assert.equal(pickExtreme([mk("A", null, 0, "insufficient_data")], "strongest", (s) => s.subjectName), null);
      const none: ReturnType<typeof mk>[] = [];
      assert.equal(pickExtreme(none, "weakest", (s) => s.subjectName), null);
    });
    it("picks by accuracy, then more questions, then name", () => {
      const items = [mk("Zeta", 80, 10, "strong"), mk("Beta", 80, 10, "strong"), mk("Alpha", 80, 5, "strong"), mk("Low", 20, 5, "needs_improvement")];
      assert.equal(pickExtreme(items, "strongest", (s) => s.subjectName)?.subjectName, "Beta");
      assert.equal(pickExtreme(items, "weakest", (s) => s.subjectName)?.subjectName, "Low");
    });
    it("weakest tie-break also prefers more questions", () => {
      const items = [mk("A", 30, 5, "needs_improvement"), mk("B", 30, 20, "needs_improvement")];
      assert.equal(pickExtreme(items, "weakest", (s) => s.subjectName)?.subjectName, "B");
    });
  });

  describe("study activity", () => {
    it("counts events inside 7 / 30 day windows with injected now", () => {
      const s = summarizeActivity(
        {
          attempts: [attempt({ module: "chem-m1", score: 5, total: 5, at: daysAgo(2) }), attempt({ module: "chem-m1", score: 5, total: 5, at: daysAgo(20) }), attempt({ module: "chem-m1", score: 0, total: 5, completed: false, at: daysAgo(1) })],
          answers: [answer("chem-m1", daysAgo(3)), answer("chem-m1", daysAgo(40))],
          saved: [{ createdAt: daysAgo(6) }],
        },
        NOW
      );
      // 7d: attempt(2d) start+complete=2, in-progress(1d)=1, answer(3d)=1, saved(6d)=1 → 5
      assert.equal(s.activityLast7Days, 5);
      // 30d: + attempt(20d) start+complete=2 → 7
      assert.equal(s.activityLast30Days, 7);
      assert.equal(s.answersGeneratedLast7Days, 1);
      assert.equal(s.quizzesCompletedLast7Days, 1);
      assert.equal(s.lastActivityAt, daysAgo(1));
    });
    it("empty activity → zeros and null last activity", () => {
      assert.deepEqual(summarizeActivity({ attempts: [], answers: [], saved: [] }, NOW), { lastActivityAt: null, activityLast7Days: 0, activityLast30Days: 0, answersGeneratedLast7Days: 0, quizzesCompletedLast7Days: 0 });
    });
    it("ignores future-dated events", () => {
      const s = summarizeActivity({ attempts: [], answers: [answer("chem-m1", daysAgo(-1))], saved: [] }, NOW);
      assert.equal(s.activityLast7Days, 0);
    });
  });

  describe("overview", () => {
    it("totals across all subjects, counts active subjects, keeps null accuracy when empty", () => {
      const perf = buildSubjectPerformance(SUBJECTS, [], []);
      const o = buildOverview({ attempts: [], answersGenerated: 0, savedAnswers: 0, subjects: perf, strongestSubject: null, weakestSubject: null, lastStudyActivityAt: null });
      assert.equal(o.overallAccuracy, null);
      assert.equal(o.activeSubjects, 0);
      assert.equal(o.totalQuizAttempts, 0);
      const attempts = [attempt({ module: "chem-m1", score: 8, total: 10 }), attempt({ module: "math-m1", score: 1, total: 10, completed: false })];
      const perf2 = buildSubjectPerformance(SUBJECTS, attempts, []);
      const o2 = buildOverview({ attempts, answersGenerated: 3, savedAnswers: 1, subjects: perf2, strongestSubject: perf2[0], weakestSubject: perf2[0], lastStudyActivityAt: daysAgo(1) });
      assert.equal(o2.totalQuizAttempts, 2);
      assert.equal(o2.completedQuizAttempts, 1);
      assert.equal(o2.totalQuestionsAttempted, 10);
      assert.equal(o2.totalIncorrectAnswers, 2);
      assert.equal(o2.overallAccuracy, 80);
      assert.equal(o2.activeSubjects, 2);
      assert.equal(o2.strongestSubject?.subjectId, "chem");
    });
  });

  describe("recommendations", () => {
    const analytics = (attempts: AttemptFact[], answers: AnswerFact[], saved = 0) =>
      computePerformanceAnalytics({ subjects: SUBJECTS, attempts, answers, saved: Array.from({ length: saved }, () => ({ createdAt: daysAgo(1) })), truncated: false, historyAttempts: attempts, historySince: "1970-01-01T00:00:00.000Z", historyTruncated: false }, { scheme_id: "scheme", branch_id: "branch", semester_id: "sem" }, NOW);

    it("weak module → practice_quiz with highest priority", () => {
      const a = analytics([attempt({ module: "chem-m2", score: 1, total: 10 }), attempt({ module: "math-m1", score: 9, total: 10 })], []);
      const r = a.recommendations[0];
      assert.equal(r.type, "weak_module");
      assert.equal(r.moduleId, "chem-m2");
      assert.equal(r.subjectId, "chem");
      assert.equal(r.action, "practice_quiz");
      assert.equal(r.priority, 1);
      assert.match(r.description, /10%/);
    });
    it("weak subject without a weak module → view_important_questions", () => {
      // chem: m1 45% over 20 q? build: module accuracies 2/4 and 2/4 (insufficient) but subject 4/8 = 50 → average. Use 3/8.
      const a = analytics([attempt({ module: "chem-m1", score: 1, total: 4 }), attempt({ module: "chem-m2", score: 2, total: 4 })], []);
      const chem = a.subjects[0];
      assert.equal(chem.status, "needs_improvement");
      assert.ok(chem.modules.every((m) => m.status === "insufficient_data"));
      const r = a.recommendations.find((r) => r.type === "weak_subject");
      assert.ok(r);
      assert.equal(r.subjectId, "chem");
      assert.equal(r.action, "view_important_questions");
      assert.equal(a.recommendations.filter((r) => r.type === "weak_module").length, 0);
    });
    it("does not duplicate a weak subject already covered by its weak module", () => {
      const a = analytics([attempt({ module: "chem-m2", score: 1, total: 10 })], []);
      assert.equal(a.recommendations.filter((r) => r.subjectId === "chem" && r.type === "weak_subject").length, 0);
    });
    it("unstudied subjects get a start_subject suggestion (capped)", () => {
      const a = analytics([attempt({ module: "chem-m1", score: 9, total: 10 })], []);
      const starts = a.recommendations.filter((r) => r.type === "start_subject");
      assert.equal(starts.length, 2);
      assert.deepEqual(starts.map((s) => s.subjectId), ["math", "phys"]);
      assert.ok(starts.every((s) => s.priority === 3));
    });
    it("saved answers → review_saved_answers", () => {
      const a = analytics([attempt({ module: "chem-m1", score: 9, total: 10 })], [], 3);
      const r = a.recommendations.find((r) => r.type === "review_saved_answers");
      assert.ok(r);
      assert.equal(r.action, "review_answers");
      assert.match(r.description, /3 saved answers/);
    });
    it("no activity at all → single 'Start studying' explore_subject", () => {
      const a = analytics([], []);
      assert.equal(a.recommendations.length, 1);
      assert.equal(a.recommendations[0].title, "Start studying");
      assert.equal(a.recommendations[0].action, "explore_subject");
      assert.equal(a.recommendations[0].subjectId, "chem");
    });
    it("answers but no quizzes is NOT 'no activity'", () => {
      const a = analytics([], [answer("chem-m1")]);
      assert.ok(a.recommendations.every((r) => r.title !== "Start studying"));
      assert.ok(a.recommendations.some((r) => r.type === "start_subject"));
    });
    it("caps at MAX_RECOMMENDATIONS, orders by priority, and de-duplicates", () => {
      const attempts = ["chem-m1", "chem-m2", "chem-m3", "math-m1", "math-m2"].map((m) => attempt({ module: m, score: 1, total: 10 }));
      const a = analytics(attempts, [], 2);
      assert.equal(MAX_RECOMMENDATIONS, 5);
      assert.equal(a.recommendations.length, 5);
      assert.ok(a.recommendations.every((r) => r.type === "weak_module"));
      const ids = a.recommendations.map((r) => r.id);
      assert.equal(new Set(ids).size, ids.length);
      const prios = a.recommendations.map((r) => r.priority);
      assert.deepEqual(prios, [...prios].sort((x, y) => x - y));
    });
    it("pure function works directly on DTOs", () => {
      const perf = buildSubjectPerformance(SUBJECTS, [], []);
      const mods: ModulePerformance[] = perf.flatMap((s) => s.modules);
      const o = buildOverview({ attempts: [], answersGenerated: 0, savedAnswers: 4, subjects: perf, strongestSubject: null, weakestSubject: null, lastStudyActivityAt: null });
      const r = generateStudyRecommendations(o, perf, mods);
      assert.equal(r[0].type, "start_subject");
    });
  });

  describe("computePerformanceAnalytics (scope)", () => {
    it("filters subjects to the profile's scheme/branch and drops inactive ones", () => {
      const foreign = { ...subject("f", "Foreign", 1), scheme_id: "other" } as SubjectWithModules;
      const inactive = { ...subject("i", "Inactive", 1), is_active: false } as SubjectWithModules;
      const a = computePerformanceAnalytics({ subjects: [...SUBJECTS, foreign, inactive], attempts: [attempt({ module: "f-m1", score: 5, total: 5 })], answers: [], saved: [], truncated: false, historyAttempts: [], historySince: "1970-01-01T00:00:00.000Z", historyTruncated: false }, { scheme_id: "scheme", branch_id: "branch", semester_id: "sem" }, NOW);
      assert.deepEqual(a.subjects.map((s) => s.subjectId), ["chem", "math", "phys"]);
      assert.equal(a.overview.totalQuizAttempts, 0, "foreign-scope attempt not counted");
      assert.equal(a.computedAt, NOW.toISOString());
    });
    it("strongest/weakest module are exposed and deterministic", () => {
      const a = computePerformanceAnalytics({ subjects: SUBJECTS, attempts: [attempt({ module: "chem-m1", score: 9, total: 10 }), attempt({ module: "math-m1", score: 2, total: 10 })], answers: [], saved: [], truncated: false, historyAttempts: [], historySince: "1970-01-01T00:00:00.000Z", historyTruncated: false }, { scheme_id: "scheme", branch_id: "branch", semester_id: "sem" }, NOW);
      assert.equal(a.strongestModule?.moduleId, "chem-m1");
      assert.equal(a.weakestModule?.moduleId, "math-m1");
      assert.equal(a.strongestSubject?.subjectId, "chem");
      assert.equal(a.weakestSubject?.subjectId, "math");
    });
  });

  // ------------------------------------------------- auth & data (real DB)

  describe("auth & data (real migrations, two users)", () => {
    const SB = process.env.NEXT_PUBLIC_SUPABASE_URL!;
    type Db = SupabaseClient<Database>;
    type Profile = Database["public"]["Tables"]["profiles"]["Row"];
    type U = { id: string; db: Db; profile: Profile };

    let mock: ChildProcess;
    let alice: U;
    let bob: U;
    let carol: U; // onboarded, no activity
    let sem3: { id: string; scheme_id: string; branch_id: string };
    let subjA: { id: string; name: string };
    let modA1: string;
    let modA2: string;

    async function signUp(email: string): Promise<{ id: string; db: Db }> {
      const res = await fetch(`${SB}/auth/v1/signup`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, password: "password123", data: { full_name: "Test " + email } }),
      });
      const s = (await res.json()) as { access_token: string; user: { id: string } };
      const db = createSupabase<Database>(SB, "anon", { auth: { persistSession: false }, global: { headers: { authorization: `Bearer ${s.access_token}` } } });
      return { id: s.user.id, db };
    }
    async function onboard(u: { id: string; db: Db }): Promise<U> {
      const { error } = await u.db.from("profiles").update({ scheme_id: sem3.scheme_id, branch_id: sem3.branch_id, semester_id: sem3.id, onboarding_completed: true }).eq("id", u.id);
      assert.ifError(error);
      const { data } = await u.db.from("profiles").select("*").eq("id", u.id).single();
      return { ...u, profile: data! };
    }
    async function quizAttempt(u: U, o: { module: string; score: number; total: number; completed: boolean }) {
      const { data: quiz, error } = await u.db
        .from("quizzes")
        .insert({ user_id: u.id, subject_id: subjA.id, module_id: o.module, difficulty: "medium", question_count: o.total, quiz_data: { questions: [] } })
        .select("id")
        .single();
      assert.ifError(error);
      const { error: e2 } = await u.db.from("quiz_attempts").insert({ quiz_id: quiz!.id, user_id: u.id, score: o.score, total_questions: o.total, answers: [], completed_at: o.completed ? new Date().toISOString() : null });
      assert.ifError(e2);
    }
    async function genAnswer(u: U, module: string) {
      const { data, error } = await u.db.from("generated_answers").insert({ user_id: u.id, subject_id: subjA.id, module_id: module, question: `Q ${Math.random()}`, answer: "## A", marks: 5, mode: "exam" }).select("id").single();
      assert.ifError(error);
      return data!.id as string;
    }
    const ctx = (u: U) => ({ db: u.db, user: { id: u.id }, profile: u.profile, now: NOW });

    before(async () => {
      mock = spawn("node", ["supabase/tests/mock-supabase.mjs"], { stdio: ["ignore", "pipe", "inherit"] });
      if (process.env.MOCK_DEBUG) mock.stdout!.on("data", (d: Buffer) => process.stderr.write(d));
      await new Promise<void>((resolve, reject) => {
        mock.stdout!.on("data", (d: Buffer) => d.toString().includes("mock supabase on") && resolve());
        mock.on("exit", (c) => reject(new Error(`mock exited ${c}`)));
        setTimeout(() => reject(new Error("mock supabase did not start")), 20_000);
      });
      const a = await signUp("alice@performance.test");
      const b = await signUp("bob@performance.test");
      const c = await signUp("carol@performance.test");
      const { data: sems } = await a.db.from("semesters").select("id, scheme_id, branch_id, number").order("number");
      sem3 = sems!.find((s) => s.number === 3)!;
      alice = await onboard(a);
      bob = await onboard(b);
      carol = await onboard(c);
      const { data: subs } = await alice.db.from("subjects").select("id, name").eq("semester_id", sem3.id).order("name");
      subjA = subs![0];
      const { data: ma } = await alice.db.from("modules").select("id").eq("subject_id", subjA.id).order("number");
      [modA1, modA2] = ma!.map((m) => m.id);

      // alice: 2 completed + 1 in-progress attempt, 2 answers, 1 saved
      await quizAttempt(alice, { module: modA1, score: 4, total: 5, completed: true });
      await quizAttempt(alice, { module: modA2, score: 1, total: 5, completed: true });
      await quizAttempt(alice, { module: modA2, score: 0, total: 5, completed: false });
      const ans = await genAnswer(alice, modA1);
      await genAnswer(alice, modA2);
      const { error } = await alice.db.from("saved_answers").insert({ user_id: alice.id, generated_answer_id: ans });
      assert.ifError(error);
      // bob: his own perfect attempt + answer
      await quizAttempt(bob, { module: modA1, score: 10, total: 10, completed: true });
      await genAnswer(bob, modA1);
    });
    after(() => mock?.kill());

    it("returns only the student's own attempts, answers and saved answers", async () => {
      const r = await getStudentPerformanceAnalytics(ctx(alice));
      assert.ok(r.ok);
      const o = r.analytics.overview;
      assert.equal(o.totalQuizAttempts, 3);
      assert.equal(o.completedQuizAttempts, 2);
      assert.equal(o.totalQuestionsAttempted, 10);
      assert.equal(o.totalCorrectAnswers, 5);
      assert.equal(o.totalIncorrectAnswers, 5);
      assert.equal(o.overallAccuracy, 50);
      assert.equal(o.answersGenerated, 2);
      assert.equal(o.savedAnswers, 1);
      assert.equal(o.activeSubjects, 1);
      assert.ok(o.lastStudyActivityAt);
    });

    it("another user's activity never leaks (bob sees only bob)", async () => {
      const r = await getStudentPerformanceAnalytics(ctx(bob));
      assert.ok(r.ok);
      assert.equal(r.analytics.overview.totalQuizAttempts, 1);
      assert.equal(r.analytics.overview.overallAccuracy, 100);
      assert.equal(r.analytics.overview.answersGenerated, 1);
      assert.equal(r.analytics.overview.savedAnswers, 0);
    });

    it("forged user id in the context cannot read someone else's data (RLS + user filter)", async () => {
      const forged = await getStudentPerformanceAnalytics({ ...ctx(bob), user: { id: alice.id } });
      assert.ok(forged.ok);
      assert.equal(forged.analytics.overview.totalQuizAttempts, 0);
      assert.equal(forged.analytics.overview.answersGenerated, 0);
      assert.equal(forged.analytics.overview.savedAnswers, 0);
      const facts = await listAttemptFacts(bob.db, alice.id);
      assert.equal(facts.length, 0);
    });

    it("subject/module tree and metrics follow the profile's semester", async () => {
      const r = await getStudentPerformanceAnalytics(ctx(alice));
      assert.ok(r.ok);
      const { data: expected } = await alice.db.from("subjects").select("id").eq("semester_id", sem3.id);
      assert.equal(r.analytics.subjects.length, expected!.length);
      const sA = r.analytics.subjects.find((s) => s.subjectId === subjA.id)!;
      assert.equal(sA.attempts, 3);
      assert.equal(sA.accuracy, 50);
      const m1 = sA.modules.find((m) => m.moduleId === modA1)!;
      const m2 = sA.modules.find((m) => m.moduleId === modA2)!;
      assert.equal(m1.accuracy, 80);
      assert.equal(m1.status, "strong");
      assert.equal(m2.attempts, 2);
      assert.equal(m2.completedAttempts, 1);
      assert.equal(m2.accuracy, 20);
      assert.equal(m2.status, "needs_improvement");
      assert.equal(r.analytics.weakestModule?.moduleId, modA2);
      assert.equal(r.analytics.recommendations[0].type, "weak_module");
      assert.equal(r.analytics.recommendations[0].moduleId, modA2);
    });

    it("a different semester in the profile yields that semester's subjects with zero activity", async () => {
      const { data: sems } = await alice.db.from("semesters").select("id, scheme_id, branch_id, number").eq("scheme_id", sem3.scheme_id).eq("branch_id", sem3.branch_id).neq("id", sem3.id).limit(1);
      const other = sems![0];
      const r = await getStudentPerformanceAnalytics({ ...ctx(alice), profile: { scheme_id: other.scheme_id, branch_id: other.branch_id, semester_id: other.id } });
      assert.ok(r.ok);
      assert.equal(r.analytics.overview.totalQuizAttempts, 0, "activity of semester 3 is not attributed to another semester");
      assert.ok(r.analytics.subjects.every((s) => s.status === "insufficient_data"));
    });

    it("empty student (onboarded, no activity) gets a full zero-state without crashing", async () => {
      const r = await getStudentPerformanceAnalytics(ctx(carol));
      assert.ok(r.ok);
      const a = r.analytics;
      assert.equal(a.overview.totalQuizAttempts, 0);
      assert.equal(a.overview.overallAccuracy, null);
      assert.equal(a.overview.strongestSubject, null);
      assert.equal(a.weakestModule, null);
      assert.equal(a.overview.lastStudyActivityAt, null);
      assert.ok(a.subjects.length > 0);
      assert.ok(a.subjects.every((s) => s.status === "insufficient_data" && s.accuracy === null));
      assert.equal(a.recommendations.length, 1);
      assert.equal(a.recommendations[0].title, "Start studying");
    });

    it("profile without a semester returns an empty analytics object", async () => {
      const r = await getStudentPerformanceAnalytics({ ...ctx(carol), profile: { scheme_id: null, branch_id: null, semester_id: null } });
      assert.ok(r.ok);
      assert.equal(r.analytics.subjects.length, 0);
      assert.equal(r.analytics.overview.overallAccuracy, null);
    });

    it("anonymous client cannot read performance data (loader throws, core returns ok:false)", async () => {
      const anon = createSupabase<Database>(SB, "anon", { auth: { persistSession: false } });
      await assert.rejects(loadPerformanceSourceData(anon, { userId: alice.id, semesterId: sem3.id, historySince: SINCE }), /permission denied/);
      const r = await getStudentPerformanceAnalytics({ db: anon, user: { id: alice.id }, profile: alice.profile, now: NOW });
      assert.equal(r.ok, false);
      if (!r.ok) assert.match(r.message, /couldn't load/);
    });

    it("data loader does exactly five bulk queries (no per-subject/module fan-out)", async () => {
      let calls = 0;
      const counting = new Proxy(alice.db, {
        get(target, prop, recv) {
          if (prop === "from") return (...args: Parameters<typeof target.from>) => (calls++, target.from(...args));
          return Reflect.get(target, prop, recv);
        },
      }) as typeof alice.db;
      const src = await loadPerformanceSourceData(counting, { userId: alice.id, semesterId: sem3.id, historySince: SINCE });
      assert.equal(calls, 5);
      assert.ok(src.subjects.length > 1);
    });
  });
});
