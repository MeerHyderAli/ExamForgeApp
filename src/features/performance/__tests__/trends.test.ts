/**
 * Phase 13 — Performance trends. Pure calculation tests + scope/security
 * against the REAL migrations via the mock Supabase.
 */
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { after, before, describe, it } from "node:test";

import { createClient as createSupabase, type SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/types/database";
import type { SubjectWithModules } from "@/types";
import type { AttemptFact } from "@/lib/data/performance";

process.env.NEXT_PUBLIC_SUPABASE_URL = "http://127.0.0.1:54321";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon";

import { TREND_BUCKET_DAYS, TREND_DELTA_THRESHOLD, TREND_MIN_QUESTIONS, TREND_WINDOWS } from "../constants";
import { computePerformanceTrend, getStudentPerformanceAnalytics } from "../core";
import { bucketize, classifyTrend, compareTrends, computeTrend, parseTrendWindow, summarize, type TrendInput } from "../trends";
import type { SubjectTrend } from "../types";

const NOW = new Date("2026-09-09T12:00:00Z");
const DAY = 86_400_000;
const daysAgo = (d: number) => new Date(NOW.getTime() - d * DAY).toISOString();

function subject(id: string, name: string, moduleCount: number): SubjectWithModules {
  return {
    id,
    name,
    code: null,
    credits: null,
    scheme_id: "scheme",
    branch_id: "branch",
    semester_id: "sem",
    is_active: true,
    created_at: daysAgo(200),
    updated_at: daysAgo(200),
    modules: Array.from({ length: moduleCount }, (_, i) => ({ id: `${id}-m${i + 1}`, subject_id: id, number: i + 1, name: `Topic ${i + 1}`, is_active: true, created_at: daysAgo(200), updated_at: daysAgo(200) })),
  } as SubjectWithModules;
}
let seq = 0;
function att(module: string, score: number, total: number, at: string, completed = true): AttemptFact {
  seq++;
  return { id: `a${seq}`, quizId: `q${seq}`, subjectId: module.split("-m")[0], moduleId: module, score, totalQuestions: total, createdAt: at, completedAt: completed ? at : null };
}
const SUBJECTS = [subject("ds", "Data Structures", 2), subject("os", "Operating Systems", 1), subject("db", "DBMS", 1), subject("cn", "Computer Networks", 1)];
const input = (attempts: AttemptFact[], extra: Partial<TrendInput> = {}): TrendInput => ({ subjects: SUBJECTS, attempts, answers: [], saved: [], complete: true, ...extra });
const P = (from: number, to: number) => ({ start: NOW.getTime() - from * DAY, end: NOW.getTime() - to * DAY });

describe("Performance trends (Phase 13)", () => {
  describe("A. buckets & periods", () => {
    it("7-day window → 7 daily buckets, oldest first, aligned to now", () => {
      const pts = bucketize([], 7, NOW);
      assert.equal(pts.length, 7);
      assert.equal(pts[6].periodEnd, NOW.toISOString());
      assert.equal(pts[0].periodStart, daysAgo(7));
      assert.ok(pts.every((p) => p.accuracy === null && p.quizAttempts === 0));
    });
    it("30-day window → 4 full weeks + a clipped 2-day bucket", () => {
      const pts = bucketize([], 30, NOW);
      assert.equal(TREND_BUCKET_DAYS[30], 7);
      assert.equal(pts.length, 5);
      assert.equal(pts[0].periodStart, daysAgo(30));
      assert.equal(pts[0].periodEnd, daysAgo(28));
      assert.equal(pts[4].periodStart, daysAgo(7));
    });
    it("boundary timestamps: bucket end inclusive, start exclusive; future ignored", () => {
      const exactlyDayAgo = daysAgo(1);
      const pts = bucketize([att("ds-m1", 5, 5, exactlyDayAgo), att("ds-m1", 0, 5, daysAgo(-1))], 7, NOW);
      const owner = pts.filter((p) => p.quizAttempts > 0);
      assert.equal(owner.length, 1);
      assert.equal(owner[0].periodEnd, exactlyDayAgo, "lands in the bucket that ENDS at that instant");
      assert.equal(pts.reduce((n, p) => n + p.quizAttempts, 0), 1, "future attempt ignored");
    });
    it("current vs previous period are equal length and adjacent", () => {
      const t = computeTrend(input([att("ds-m1", 4, 5, daysAgo(3)), att("ds-m1", 2, 5, daysAgo(40))]), 30, NOW);
      assert.equal(t.currentStart, daysAgo(30));
      assert.equal(t.previousStart, daysAgo(60));
      assert.equal(t.end, NOW.toISOString());
      assert.equal(t.overall.currentQuizAttempts, 1);
      assert.equal(t.overall.previousQuizAttempts, 1);
      // an attempt at exactly the boundary belongs to the PREVIOUS period (end inclusive)
      const b = computeTrend(input([att("ds-m1", 4, 5, daysAgo(30))]), 30, NOW);
      assert.equal(b.overall.previousQuizAttempts, 1);
      assert.equal(b.overall.currentQuizAttempts, 0);
    });
  });

  describe("B. accuracy", () => {
    it("is weighted by questions, never an average of percentages (unequal sizes)", () => {
      const s = summarize([att("ds-m1", 10, 10, daysAgo(1)), att("ds-m1", 1, 40, daysAgo(2))], P(30, 0), P(60, 30));
      // 11/50 = 22%, whereas averaging (100 + 2.5)/2 would be 51.25
      assert.equal(s.currentAccuracy, 22);
      assert.equal(s.currentQuestions, 50);
    });
    it("zero-question period/bucket → null accuracy, not 0", () => {
      const s = summarize([], P(30, 0), P(60, 30));
      assert.equal(s.currentAccuracy, null);
      assert.equal(s.previousAccuracy, null);
      assert.equal(s.accuracyDelta, null);
      assert.equal(bucketize([], 7, NOW)[0].accuracy, null);
    });
    it("only completed attempts count; in-progress attempts are excluded everywhere", () => {
      const t = computeTrend(input([att("ds-m1", 0, 10, daysAgo(1), false), att("ds-m1", 8, 10, daysAgo(2))]), 7, NOW);
      assert.equal(t.overall.currentQuizAttempts, 1);
      assert.equal(t.overall.currentQuestions, 10);
      assert.equal(t.overall.currentAccuracy, 80);
      assert.equal(t.activity.current.completedQuizzes, 1);
      assert.equal(t.points.reduce((n, p) => n + p.quizAttempts, 0), 1);
    });
  });

  describe("C. classification", () => {
    it("thresholds are centralised (5 pp, 5 questions)", () => {
      assert.equal(TREND_DELTA_THRESHOLD, 5);
      assert.equal(TREND_MIN_QUESTIONS, 5);
      assert.deepEqual([...TREND_WINDOWS], [7, 30, 90]);
    });
    it("improving / declining / stable with exact boundaries", () => {
      assert.equal(classifyTrend(55, 50, 10, 10), "improving");
      assert.equal(classifyTrend(54.9, 50, 10, 10), "stable");
      assert.equal(classifyTrend(45, 50, 10, 10), "declining");
      assert.equal(classifyTrend(45.1, 50, 10, 10), "stable");
      assert.equal(classifyTrend(50, 50, 10, 10), "stable");
    });
    it("insufficient_data when a period is missing or under the question minimum — never 'stable' by default", () => {
      assert.equal(classifyTrend(null, 50, 0, 10), "insufficient_data");
      assert.equal(classifyTrend(50, null, 10, 0), "insufficient_data");
      assert.equal(classifyTrend(50, 50, 4, 10), "insufficient_data");
      assert.equal(classifyTrend(50, 50, 10, 4), "insufficient_data");
      assert.equal(classifyTrend(50, 50, 5, 5), "stable");
    });
    it("incomplete source history forces insufficient_data and complete=false", () => {
      const t = computeTrend(input([att("ds-m1", 9, 10, daysAgo(1)), att("ds-m1", 2, 10, daysAgo(10))], { complete: false }), 7, NOW);
      assert.equal(t.complete, false);
      assert.equal(t.overall.trend, "insufficient_data");
      assert.equal(t.overall.accuracyDelta, 70, "numbers still reported, only the label is withheld");
      assert.ok(t.subjectTrends.every((s) => s.trend === "insufficient_data"));
    });
  });

  describe("D. subject & module trends", () => {
    const attempts = [
      // DS improving: 40% → 80%
      att("ds-m1", 4, 10, daysAgo(40)),
      att("ds-m1", 8, 10, daysAgo(5)),
      // OS declining: 80% → 40% (module os-m1)
      att("os-m1", 8, 10, daysAgo(40)),
      att("os-m1", 4, 10, daysAgo(5)),
      // DB stable: 60% → 62%
      att("db-m1", 6, 10, daysAgo(40)),
      att("db-m1", 31, 50, daysAgo(5)),
      // CN: nothing
    ];
    const t = computeTrend(input(attempts), 30, NOW);
    it("classifies each subject and includes subjects with no activity", () => {
      const by = Object.fromEntries(t.subjectTrends.map((s) => [s.subjectId, s]));
      assert.equal(by.ds.trend, "improving");
      assert.equal(by.ds.accuracyDelta, 40);
      assert.equal(by.os.trend, "declining");
      assert.equal(by.db.trend, "stable");
      assert.equal(by.cn.trend, "insufficient_data");
      assert.equal(by.cn.currentAccuracy, null);
      assert.equal(t.subjectTrends.length, 4);
    });
    it("orders improving → declining → stable → insufficient", () => {
      assert.deepEqual(
        t.subjectTrends.map((s) => s.subjectId),
        ["ds", "os", "db", "cn"]
      );
      assert.deepEqual(t.improvingSubjects.map((s) => s.subjectId), ["ds"]);
      assert.deepEqual(t.decliningSubjects.map((s) => s.subjectId), ["os"]);
    });
    it("within-group tie-breaks: delta, then questions, then name; declining sorts largest drop first", () => {
      const mk = (name: string, trend: SubjectTrend["trend"], delta: number | null, q: number): SubjectTrend => ({
        subjectId: name,
        subjectName: name,
        currentAccuracy: 50,
        previousAccuracy: 50,
        accuracyDelta: delta,
        trend,
        currentQuestions: q,
        previousQuestions: 10,
        currentQuizAttempts: 1,
        previousQuizAttempts: 1,
      });
      const sorted = [mk("B", "improving", 10, 10), mk("A", "improving", 10, 10), mk("C", "improving", 20, 5), mk("D", "declining", -5, 10), mk("E", "declining", -30, 10), mk("F", "improving", 10, 50)].sort(compareTrends);
      assert.deepEqual(
        sorted.map((s) => s.subjectId),
        ["C", "F", "A", "B", "E", "D"]
      );
    });
    it("module trends surface only improving/declining modules", () => {
      assert.deepEqual(t.improvingModules.map((m) => m.moduleId), ["ds-m1"]);
      assert.deepEqual(t.decliningModules.map((m) => m.moduleId), ["os-m1"]);
      assert.equal(t.improvingModules[0].subjectName, "Data Structures");
    });
    it("is deterministic regardless of input order", () => {
      const a = computeTrend(input(attempts), 30, NOW);
      const b = computeTrend(input([...attempts].reverse(), { subjects: [...SUBJECTS].reverse() }), 30, NOW);
      assert.deepEqual(a.subjectTrends, b.subjectTrends);
      assert.deepEqual(a.points, b.points);
    });
  });

  describe("E. activity", () => {
    it("compares completed quizzes, questions, generated and saved answers per period", () => {
      const t = computeTrend(
        input([att("ds-m1", 5, 10, daysAgo(2)), att("ds-m1", 5, 10, daysAgo(3)), att("ds-m1", 0, 10, daysAgo(4), false), att("ds-m1", 5, 20, daysAgo(40))], {
          answers: [
            { subjectId: "ds", moduleId: "ds-m1", createdAt: daysAgo(1) },
            { subjectId: "ds", moduleId: "ds-m1", createdAt: daysAgo(35) },
            { subjectId: "ds", moduleId: "ds-m1", createdAt: daysAgo(70) },
          ],
          saved: [{ createdAt: daysAgo(2) }],
        }),
        30,
        NOW
      );
      assert.deepEqual(t.activity.current, { completedQuizzes: 2, questionsAnswered: 20, generatedAnswers: 1, savedAnswers: 1 });
      assert.deepEqual(t.activity.previous, { completedQuizzes: 1, questionsAnswered: 20, generatedAnswers: 1, savedAnswers: 0 });
    });
    it("hasQuizHistory is false with no completed attempt and true otherwise", () => {
      assert.equal(computeTrend(input([att("ds-m1", 0, 5, daysAgo(1), false)]), 7, NOW).hasQuizHistory, false);
      assert.equal(computeTrend(input([att("ds-m1", 5, 5, daysAgo(100))]), 7, NOW).hasQuizHistory, true);
    });
    it("parseTrendWindow accepts only supported windows", () => {
      assert.equal(parseTrendWindow("7", 30), 7);
      assert.equal(parseTrendWindow("30", 7), 30);
      assert.equal(parseTrendWindow("90", 30), 90);
      assert.equal(parseTrendWindow("999", 30), 30);
      assert.equal(parseTrendWindow("-1", 30), 30);
      assert.equal(parseTrendWindow("14", 30), 30);
      assert.equal(parseTrendWindow("abc", 30), 30);
      assert.equal(parseTrendWindow(undefined, 7), 7);
    });
  });

  describe("F. scope / security (real migrations)", () => {
    const SB = process.env.NEXT_PUBLIC_SUPABASE_URL!;
    type Db = SupabaseClient<Database>;
    type Profile = Database["public"]["Tables"]["profiles"]["Row"];
    type U = { id: string; db: Db; profile: Profile };
    let mock: ChildProcess;
    let alice: U;
    let bob: U;
    let sem3: { id: string; scheme_id: string; branch_id: string; number: number };
    let other: typeof sem3;
    let subjA: string;
    let modA1: string;

    async function signUp(email: string) {
      const res = await fetch(`${SB}/auth/v1/signup`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "password123", data: { full_name: "T" } }) });
      const s = (await res.json()) as { access_token: string; user: { id: string } };
      return { id: s.user.id, db: createSupabase<Database>(SB, "anon", { auth: { persistSession: false }, global: { headers: { authorization: `Bearer ${s.access_token}` } } }) };
    }
    async function onboard(u: { id: string; db: Db }, sem: typeof sem3): Promise<U> {
      await u.db.from("profiles").update({ scheme_id: sem.scheme_id, branch_id: sem.branch_id, semester_id: sem.id, onboarding_completed: true }).eq("id", u.id);
      const { data } = await u.db.from("profiles").select("*").eq("id", u.id).single();
      return { ...u, profile: data! };
    }
    async function attemptAt(u: U, subject: string, module: string, score: number, total: number, at: string) {
      const { data: quiz, error } = await u.db.from("quizzes").insert({ user_id: u.id, subject_id: subject, module_id: module, difficulty: "easy", question_count: total, quiz_data: { questions: [] } }).select("id").single();
      assert.ifError(error);
      const { error: e2 } = await u.db.from("quiz_attempts").insert({ quiz_id: quiz!.id, user_id: u.id, score, total_questions: total, answers: [], created_at: at, completed_at: at });
      assert.ifError(e2);
    }

    before(async () => {
      mock = spawn("node", ["supabase/tests/mock-supabase.mjs"], { stdio: ["ignore", "pipe", "inherit"] });
      await new Promise<void>((resolve, reject) => {
        mock.stdout!.on("data", (d: Buffer) => d.toString().includes("mock supabase on") && resolve());
        mock.on("exit", (c) => reject(new Error(`mock exited ${c}`)));
        setTimeout(() => reject(new Error("mock supabase did not start")), 20_000);
      });
      const a = await signUp("alice@trends.test");
      const b = await signUp("bob@trends.test");
      const { data: sems } = await a.db.from("semesters").select("id, scheme_id, branch_id, number").order("number");
      sem3 = sems!.find((s) => s.number === 3)!;
      other = sems!.find((s) => s.number !== 3 && s.scheme_id === sem3.scheme_id && s.branch_id === sem3.branch_id)!;
      alice = await onboard(a, sem3);
      bob = await onboard(b, sem3);
      const { data: subs } = await alice.db.from("subjects").select("id").eq("semester_id", sem3.id).order("name");
      subjA = subs![0].id;
      const { data: mods } = await alice.db.from("modules").select("id").eq("subject_id", subjA).order("number");
      modA1 = mods![0].id;
      // alice: previous period 30%, current period 70% (improving); plus an out-of-semester attempt
      await attemptAt(alice, subjA, modA1, 3, 10, daysAgo(40));
      await attemptAt(alice, subjA, modA1, 7, 10, daysAgo(5));
      // seed data only covers semester 3 → create one subject/module in another semester (test SQL hook)
      const seeded = await fetch(`${SB}/__test/sql`, {
        method: "POST",
        body: JSON.stringify({
          sql: `with s as (insert into public.subjects (scheme_id, branch_id, semester_id, code, name) values ($1, $2, $3, 'TST401', 'Trend Test Subject') returning id)
                insert into public.modules (subject_id, number, name) select id, 1, 'Module 1' from s returning id, subject_id`,
          params: [other.scheme_id, other.branch_id, other.id],
        }),
      });
      const seededBody = await seeded.text();
      assert.equal(seeded.status, 200, seededBody);
      const rows = JSON.parse(seededBody) as { id: string; subject_id: string }[];
      await attemptAt(alice, rows[0].subject_id, rows[0].id, 10, 10, daysAgo(2));
      // bob: one perfect quiz now
      await attemptAt(bob, subjA, modA1, 10, 10, daysAgo(1));
    });
    after(() => mock?.kill());

    it("current user's valid history → improving trend for the current semester only", async () => {
      const r = await getStudentPerformanceAnalytics({ db: alice.db, user: { id: alice.id }, profile: alice.profile, now: NOW }, { trendWindow: 30 });
      assert.ok(r.ok && r.trend);
      const t = r.trend;
      assert.equal(t.complete, true);
      assert.equal(t.overall.previousAccuracy, 30);
      assert.equal(t.overall.currentAccuracy, 70, "the other-semester perfect quiz is NOT included");
      assert.equal(t.overall.trend, "improving");
      assert.equal(t.overall.currentQuizAttempts, 1);
      const sa = t.subjectTrends.find((s) => s.subjectId === subjA)!;
      assert.equal(sa.trend, "improving");
      assert.ok(t.subjectTrends.filter((s) => s.subjectId !== subjA).every((s) => s.trend === "insufficient_data"));
    });
    it("7-day window from the same source: previous period empty → insufficient_data", async () => {
      const r = await getStudentPerformanceAnalytics({ db: alice.db, user: { id: alice.id }, profile: alice.profile, now: NOW }, { trendWindow: 7 });
      assert.ok(r.ok && r.trend);
      assert.equal(r.trend.window, 7);
      assert.equal(r.trend.points.length, 7);
      assert.equal(r.trend.overall.previousAccuracy, null);
      assert.equal(r.trend.overall.trend, "insufficient_data");
    });
    it("another user's records never appear (bob sees only bob)", async () => {
      const r = await getStudentPerformanceAnalytics({ db: bob.db, user: { id: bob.id }, profile: bob.profile, now: NOW }, { trendWindow: 30 });
      assert.ok(r.ok && r.trend);
      assert.equal(r.trend.overall.currentAccuracy, 100);
      assert.equal(r.trend.overall.previousQuizAttempts, 0);
      const forged = await getStudentPerformanceAnalytics({ db: bob.db, user: { id: alice.id }, profile: bob.profile, now: NOW }, { trendWindow: 30 });
      assert.ok(forged.ok && forged.trend);
      assert.equal(forged.trend.hasQuizHistory, false);
    });
    it("another semester's profile scope excludes the semester-3 history", async () => {
      const r = await getStudentPerformanceAnalytics({ db: alice.db, user: { id: alice.id }, profile: { scheme_id: other.scheme_id, branch_id: other.branch_id, semester_id: other.id }, now: NOW }, { trendWindow: 30 });
      assert.ok(r.ok && r.trend);
      assert.equal(r.trend.overall.previousQuizAttempts, 0, "semester-3 attempts excluded");
      assert.equal(r.trend.overall.currentAccuracy, 100, "only the other-semester attempt is in scope");
    });
    it("out-of-tree module attempts are dropped by the shared scope filter (pure)", () => {
      const t = computePerformanceTrend(
        { subjects: SUBJECTS, attempts: [], answers: [], saved: [], truncated: false, historyAttempts: [att("zz-m1", 10, 10, daysAgo(1)), att("ds-m1", 5, 10, daysAgo(1))], historySince: daysAgo(180), historyTruncated: false },
        { scheme_id: "scheme", branch_id: "branch", semester_id: "sem" },
        7,
        NOW
      );
      assert.equal(t.overall.currentQuestions, 10);
      assert.equal(t.overall.currentAccuracy, 50);
    });
    it("anonymous client → ok:false, no detail", async () => {
      const anon = createSupabase<Database>(SB, "anon", { auth: { persistSession: false } });
      const r = await getStudentPerformanceAnalytics({ db: anon, user: { id: alice.id }, profile: alice.profile, now: NOW }, { trendWindow: 30 });
      assert.equal(r.ok, false);
      if (!r.ok) assert.doesNotMatch(r.message, /permission|denied/i);
    });
  });
});
