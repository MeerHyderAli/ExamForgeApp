/**
 * Phase 18 — Long-term performance history. Pure trend tests for the 90-day
 * window (weekly buckets, boundaries, sample sizes, subject/module history)
 * plus date-scoped loading and security against the REAL migrations.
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

import { DEFAULT_TREND_WINDOW, TREND_BUCKET_DAYS, TREND_MAX_HISTORY_DAYS, TREND_MIN_QUESTIONS, TREND_WINDOWS } from "../constants";
import { computePerformanceAnalytics, computePerformanceTrend, getStudentPerformanceAnalytics, trendHistorySince } from "../core";
import { bucketize, computeTrend, parseTrendWindow, sampleSize, type TrendInput } from "../trends";
import { listAttemptFacts, loadPerformanceSourceData } from "@/lib/data/performance";

const NOW = new Date("2026-09-09T12:00:00Z");
const DAY = 86_400_000;
const daysAgo = (d: number) => new Date(NOW.getTime() - d * DAY).toISOString();
const msAgo = (ms: number) => new Date(NOW.getTime() - ms).toISOString();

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
    created_at: daysAgo(400),
    updated_at: daysAgo(400),
    modules: Array.from({ length: moduleCount }, (_, i) => ({ id: `${id}-m${i + 1}`, subject_id: id, number: i + 1, name: `Topic ${i + 1}`, is_active: true, created_at: daysAgo(400), updated_at: daysAgo(400) })),
  } as SubjectWithModules;
}
let seq = 0;
function att(module: string, score: number, total: number, at: string, completed = true): AttemptFact {
  seq++;
  return { id: `a${seq}`, quizId: `q${seq}`, subjectId: module.split("-m")[0], moduleId: module, score, totalQuestions: total, createdAt: at, completedAt: completed ? at : null };
}
const SUBJECTS = [subject("ds", "Data Structures", 2), subject("os", "Operating Systems", 1), subject("db", "DBMS", 1)];
const input = (attempts: AttemptFact[], extra: Partial<TrendInput> = {}): TrendInput => ({ subjects: SUBJECTS, attempts, answers: [], saved: [], complete: true, ...extra });
const SCOPE = { scheme_id: "scheme", branch_id: "branch", semester_id: "sem" };

describe("Long-term performance history (Phase 18)", () => {
  describe("A. windows & parsing", () => {
    it("supported windows are exactly 7, 30, 90 — default 30, buckets daily/weekly/weekly", () => {
      assert.deepEqual([...TREND_WINDOWS], [7, 30, 90]);
      assert.equal(DEFAULT_TREND_WINDOW, 30);
      assert.deepEqual(TREND_BUCKET_DAYS, { 7: 1, 30: 7, 90: 7 });
      assert.equal(TREND_MAX_HISTORY_DAYS, 180);
    });
    it("parseTrendWindow: 90 accepted; abc / 999 / -1 / 14 / 60 / 180 / '' / arrays fall back to 30", () => {
      assert.equal(parseTrendWindow("90", 30), 90);
      for (const bad of ["abc", "999", "-1", "14", "60", "180", "", "9e1", null, {}, []]) assert.equal(parseTrendWindow(bad, 30), 30, String(bad));
    });
    it("trendHistorySince is now − 180 days (ISO)", () => {
      assert.equal(trendHistorySince(NOW), daysAgo(180));
    });
  });

  describe("B. 90-day buckets", () => {
    it("90-day window → 13 weekly buckets: 12 full weeks + one clipped 6-day bucket, oldest first", () => {
      const pts = bucketize([], 90, NOW);
      assert.equal(pts.length, 13);
      assert.equal(pts[12].periodEnd, NOW.toISOString());
      assert.equal(pts[12].periodStart, daysAgo(7));
      assert.equal(pts[0].periodStart, daysAgo(90));
      assert.equal(pts[0].periodEnd, daysAgo(84));
      for (let i = 1; i < 13; i++) assert.equal(pts[i].periodStart, pts[i - 1].periodEnd, "contiguous");
    });
    it("empty weeks are preserved with accuracy null and sample none (never 0 %)", () => {
      const pts = bucketize([att("ds-m1", 8, 10, daysAgo(3)), att("ds-m1", 4, 10, daysAgo(50))], 90, NOW);
      assert.equal(pts.filter((p) => p.accuracy !== null).length, 2);
      assert.equal(pts[12].accuracy, 80);
      assert.equal(pts[12].sample, "normal");
      const week50 = pts.find((p) => Date.parse(p.periodStart) < Date.parse(daysAgo(50)) && Date.parse(p.periodEnd) >= Date.parse(daysAgo(50)))!;
      assert.equal(week50.accuracy, 40);
      for (const p of pts) {
        if (p.questionsAnswered !== 0) continue;
        assert.equal(p.accuracy, null);
        assert.equal(p.sample, "none");
        assert.equal(p.quizAttempts, 0);
      }
    });
    it("bucket exposes questions and attempts; accuracy is Σcorrect/Σquestions not an average of attempt percentages", () => {
      const pts = bucketize([att("ds-m1", 10, 10, daysAgo(1)), att("ds-m2", 0, 30, daysAgo(2))], 90, NOW);
      const last = pts[12];
      assert.equal(last.quizAttempts, 2);
      assert.equal(last.questionsAnswered, 40);
      assert.equal(last.accuracy, 25);
    });
    it("7- and 30-day bucket behaviour is unchanged (7 daily; 4 weeks + 2 days)", () => {
      assert.equal(bucketize([], 7, NOW).length, 7);
      const p30 = bucketize([], 30, NOW);
      assert.equal(p30.length, 5);
      assert.equal(p30[0].periodEnd, daysAgo(28));
    });
  });

  describe("C. 90-day periods & boundaries", () => {
    it("current = (now−90d, now], previous = (now−180d, now−90d]", () => {
      const t = computeTrend(input([]), 90, NOW);
      assert.equal(t.window, 90);
      assert.equal(t.currentStart, daysAgo(90));
      assert.equal(t.previousStart, daysAgo(180));
      assert.equal(t.end, NOW.toISOString());
      assert.equal(t.bucketDays, 7);
    });
    it("exactly-on-boundary: now counts (current); now−90d counts as PREVIOUS; now−180d is excluded", () => {
      const t = computeTrend(input([att("ds-m1", 10, 10, NOW.toISOString()), att("ds-m1", 0, 10, daysAgo(90)), att("ds-m1", 10, 10, daysAgo(180))]), 90, NOW);
      assert.equal(t.overall.currentQuestions, 10);
      assert.equal(t.overall.currentAccuracy, 100);
      assert.equal(t.overall.previousQuestions, 10);
      assert.equal(t.overall.previousAccuracy, 0);
    });
    it("just inside/outside: 1 ms after now−90d is current; 1 ms after now−180d is previous; 1 ms before is out", () => {
      const t = computeTrend(input([att("ds-m1", 5, 10, msAgo(90 * DAY - 1)), att("ds-m1", 10, 10, msAgo(180 * DAY - 1)), att("ds-m1", 0, 10, msAgo(180 * DAY + 1))]), 90, NOW);
      assert.equal(t.overall.currentAccuracy, 50);
      assert.equal(t.overall.previousAccuracy, 100);
      assert.equal(t.overall.previousQuestions, 10);
    });
    it("future-dated and in-progress attempts are ignored everywhere", () => {
      const t = computeTrend(input([att("ds-m1", 10, 10, msAgo(-1)), att("ds-m1", 10, 10, daysAgo(1), false), att("ds-m1", 3, 10, daysAgo(2))]), 90, NOW);
      assert.equal(t.overall.currentQuestions, 10);
      assert.equal(t.overall.currentAccuracy, 30);
      assert.equal(t.activity.current.completedQuizzes, 1);
      assert.ok(t.points.every((p) => p.quizAttempts <= 1));
    });
    it("score is clamped to [0, total] and total 0 attempts are ignored", () => {
      const t = computeTrend(input([att("ds-m1", 15, 10, daysAgo(1)), att("ds-m1", -3, 10, daysAgo(2)), att("ds-m1", 4, 0, daysAgo(3))]), 90, NOW);
      assert.equal(t.overall.currentQuestions, 20);
      assert.equal(t.overall.currentAccuracy, 50);
      assert.equal(t.overall.currentQuizAttempts, 2);
    });
  });

  describe("D. aggregates & trend status over 90 days", () => {
    it("all current-period attempts aggregate; previous period compared; improving with the Phase 13 ±5 pp rule", () => {
      const attempts = [att("ds-m1", 7, 10, daysAgo(2)), att("os-m1", 8, 10, daysAgo(40)), att("db-m1", 6, 10, daysAgo(89)), att("ds-m1", 5, 10, daysAgo(100)), att("os-m1", 6, 10, daysAgo(170))];
      const t = computeTrend(input(attempts), 90, NOW);
      assert.equal(t.overall.currentQuestions, 30);
      assert.equal(t.overall.currentQuizAttempts, 3);
      assert.equal(t.overall.currentAccuracy, 70);
      assert.equal(t.overall.previousQuestions, 20);
      assert.equal(t.overall.previousAccuracy, 55);
      assert.equal(t.overall.accuracyDelta, 15);
      assert.equal(t.overall.trend, "improving");
    });
    it("declining / stable use the same thresholds regardless of window", () => {
      const dec = computeTrend(input([att("ds-m1", 5, 10, daysAgo(1)), att("ds-m1", 6, 10, daysAgo(100))]), 90, NOW);
      assert.equal(dec.overall.trend, "declining");
      const st = computeTrend(input([att("ds-m1", 62, 100, daysAgo(1)), att("ds-m1", 58, 100, daysAgo(100))]), 90, NOW);
      assert.equal(st.overall.accuracyDelta, 4);
      assert.equal(st.overall.trend, "stable");
      const edge = computeTrend(input([att("ds-m1", 65, 100, daysAgo(1)), att("ds-m1", 60, 100, daysAgo(100))]), 90, NOW);
      assert.equal(edge.overall.trend, "improving", "Δ = +5 exactly is improving");
    });
    it("current-only / previous-only / no attempts → insufficient_data with honest nulls", () => {
      const cur = computeTrend(input([att("ds-m1", 9, 10, daysAgo(10))]), 90, NOW);
      assert.equal(cur.overall.trend, "insufficient_data");
      assert.equal(cur.overall.previousAccuracy, null);
      assert.equal(cur.overall.currentAccuracy, 90);
      const prev = computeTrend(input([att("ds-m1", 9, 10, daysAgo(100))]), 90, NOW);
      assert.equal(prev.overall.currentAccuracy, null);
      assert.equal(prev.overall.previousAccuracy, 90);
      assert.equal(prev.overall.trend, "insufficient_data");
      const none = computeTrend(input([]), 90, NOW);
      assert.equal(none.hasQuizHistory, false);
      assert.equal(none.overall.accuracyDelta, null);
    });
    it("5-question threshold: 4 vs 4 questions is insufficient, 5 vs 5 classifies", () => {
      const low = computeTrend(input([att("ds-m1", 4, 4, daysAgo(1)), att("ds-m1", 0, 4, daysAgo(100))]), 90, NOW);
      assert.equal(low.overall.currentAccuracy, 100);
      assert.equal(low.overall.trend, "insufficient_data");
      const ok = computeTrend(input([att("ds-m1", 5, 5, daysAgo(1)), att("ds-m1", 0, 5, daysAgo(100))]), 90, NOW);
      assert.equal(ok.overall.trend, "improving");
    });
  });

  describe("E. sample-size hints", () => {
    it("0 → none, 1 and 4 → low, 5 and more → normal", () => {
      assert.equal(sampleSize(0), "none");
      assert.equal(sampleSize(1), "low");
      assert.equal(sampleSize(TREND_MIN_QUESTIONS - 1), "low");
      assert.equal(sampleSize(TREND_MIN_QUESTIONS), "normal");
      assert.equal(sampleSize(50), "normal");
    });
    it("bucket sample follows its own question count; a 1-question bucket still reports an accuracy", () => {
      const pts = bucketize([att("ds-m1", 1, 1, daysAgo(1)), att("ds-m1", 2, 4, daysAgo(10)), att("ds-m1", 5, 5, daysAgo(20))], 90, NOW);
      const [a, b, c] = [pts[12], pts[11], pts[10]];
      assert.deepEqual([a.accuracy, a.sample, a.quizAttempts, a.questionsAnswered], [100, "low", 1, 1]);
      assert.deepEqual([b.accuracy, b.sample], [50, "low"]);
      assert.deepEqual([c.accuracy, c.sample], [100, "normal"]);
    });
  });

  describe("F. subject & module history", () => {
    const attempts = [
      att("ds-m1", 9, 10, daysAgo(3)),
      att("ds-m2", 8, 10, daysAgo(30)),
      att("ds-m1", 4, 10, daysAgo(120)),
      att("ds-m2", 8, 10, daysAgo(150)),
      att("os-m1", 3, 10, daysAgo(5)),
      att("os-m1", 9, 10, daysAgo(95)),
    ];
    it("per-subject current/previous/delta/questions/attempts/status; subject with no attempts is insufficient_data, never weak", () => {
      const t = computeTrend(input(attempts), 90, NOW);
      const ds = t.subjectTrends.find((s) => s.subjectId === "ds")!;
      assert.deepEqual([ds.currentAccuracy, ds.previousAccuracy, ds.accuracyDelta, ds.currentQuestions, ds.currentQuizAttempts, ds.previousQuizAttempts, ds.trend], [85, 60, 25, 20, 2, 2, "improving"]);
      const os = t.subjectTrends.find((s) => s.subjectId === "os")!;
      assert.deepEqual([os.currentAccuracy, os.previousAccuracy, os.accuracyDelta, os.trend], [30, 90, -60, "declining"]);
      const db = t.subjectTrends.find((s) => s.subjectId === "db")!;
      assert.equal(db.trend, "insufficient_data");
      assert.equal(db.currentAccuracy, null);
      assert.deepEqual(
        t.subjectTrends.map((s) => s.subjectId),
        ["ds", "os", "db"],
        "Phase 13 order: improving → declining → stable → insufficient"
      );
    });
    it("every current-semester module is listed once with its own progression, in trend order", () => {
      const t = computeTrend(input(attempts), 90, NOW);
      assert.equal(t.moduleTrends.length, 4);
      assert.equal(new Set(t.moduleTrends.map((m) => m.moduleId)).size, 4);
      const m1 = t.moduleTrends.find((m) => m.moduleId === "ds-m1")!;
      assert.deepEqual([m1.currentAccuracy, m1.previousAccuracy, m1.trend, m1.subjectId, m1.moduleNumber], [90, 40, "improving", "ds", 1]);
      const m2 = t.moduleTrends.find((m) => m.moduleId === "ds-m2")!;
      assert.deepEqual([m2.currentAccuracy, m2.previousAccuracy, m2.trend], [80, 80, "stable"]);
      assert.equal(t.moduleTrends.find((m) => m.moduleId === "db-m1")!.trend, "insufficient_data");
      assert.deepEqual(
        t.moduleTrends.map((m) => m.moduleId),
        ["ds-m1", "os-m1", "ds-m2", "db-m1"]
      );
      assert.deepEqual(t.improvingModules.map((m) => m.moduleId), ["ds-m1"]);
      assert.deepEqual(t.decliningModules.map((m) => m.moduleId), ["os-m1"]);
    });
    it("same source gives consistent 7/30/90 views (deterministic, pure)", () => {
      const a = computeTrend(input(attempts), 90, NOW);
      const b = computeTrend(input(attempts), 90, NOW);
      assert.deepEqual(a, b);
      const t30 = computeTrend(input(attempts), 30, NOW);
      assert.equal(t30.overall.currentQuestions, 20, "ds@3d + os@5d (ds@30d is exactly on the boundary → previous)");
      assert.equal(t30.overall.previousQuestions, 10);
    });
  });

  describe("G. source horizon (pure core)", () => {
    const base = { subjects: SUBJECTS, answers: [], saved: [], truncated: false, historySince: daysAgo(180), historyTruncated: false };
    it("trend uses the date-bounded historyAttempts, not the all-time list; analytics still use all-time attempts", () => {
      const recent = att("ds-m1", 9, 10, daysAgo(1));
      const old = att("ds-m1", 1, 10, daysAgo(300));
      const t = computePerformanceTrend({ ...base, attempts: [old], historyAttempts: [recent] }, SCOPE, 90, NOW);
      assert.equal(t.overall.currentAccuracy, 90);
      assert.equal(t.hasQuizHistory, true);
      const a = computePerformanceAnalytics({ ...base, attempts: [old, recent], historyAttempts: [recent] }, SCOPE, NOW);
      assert.equal(a.overview.totalQuizAttempts, 2, "all-time analytics unchanged by the horizon");
      assert.equal(a.overview.overallAccuracy, 50);
    });
    it("a capped all-time read no longer marks the trend incomplete when the bounded history is complete", () => {
      const t = computePerformanceTrend({ ...base, attempts: [], truncated: true, historyAttempts: [att("ds-m1", 9, 10, daysAgo(1)), att("ds-m1", 2, 10, daysAgo(100))] }, SCOPE, 90, NOW);
      assert.equal(t.complete, true);
      assert.equal(t.overall.trend, "improving");
      const capped = computePerformanceTrend({ ...base, attempts: [], truncated: true, historyTruncated: true, historyAttempts: [att("ds-m1", 9, 10, daysAgo(1)), att("ds-m1", 2, 10, daysAgo(100))] }, SCOPE, 90, NOW);
      assert.equal(capped.complete, false);
      assert.equal(capped.overall.trend, "insufficient_data");
    });
    it("out-of-scope module attempts in the history are dropped by the shared tree filter", () => {
      const t = computePerformanceTrend({ ...base, attempts: [], historyAttempts: [att("zz-m9", 10, 10, daysAgo(1)), att("ds-m1", 5, 10, daysAgo(1))] }, SCOPE, 90, NOW);
      assert.equal(t.overall.currentQuestions, 10);
      assert.equal(t.overall.currentAccuracy, 50);
    });
  });

  describe("H. data layer & security (real migrations)", () => {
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
    let modA2: string;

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
    async function attemptAt(u: U, subject: string, module: string, score: number, total: number, at: string, completed = true) {
      const { data: quiz, error } = await u.db.from("quizzes").insert({ user_id: u.id, subject_id: subject, module_id: module, difficulty: "easy", question_count: total, quiz_data: { questions: [] } }).select("id").single();
      assert.ifError(error);
      const { error: e2 } = await u.db.from("quiz_attempts").insert({ quiz_id: quiz!.id, user_id: u.id, score, total_questions: total, answers: [], created_at: at, completed_at: completed ? at : null });
      assert.ifError(e2);
    }
    const ctx = (u: U) => ({ db: u.db, user: { id: u.id }, profile: u.profile, now: NOW });

    before(async () => {
      mock = spawn("node", ["supabase/tests/mock-supabase.mjs"], { stdio: ["ignore", "pipe", "inherit"] });
      await new Promise<void>((resolve, reject) => {
        mock.stdout!.on("data", (d: Buffer) => d.toString().includes("mock supabase on") && resolve());
        mock.on("exit", (c) => reject(new Error(`mock exited ${c}`)));
        setTimeout(() => reject(new Error("mock supabase did not start")), 20_000);
      });
      const a = await signUp("alice@history.test");
      const b = await signUp("bob@history.test");
      const { data: sems } = await a.db.from("semesters").select("id, scheme_id, branch_id, number").order("number");
      sem3 = sems!.find((s) => s.number === 3)!;
      other = sems!.find((s) => s.number !== 3 && s.scheme_id === sem3.scheme_id && s.branch_id === sem3.branch_id)!;
      alice = await onboard(a, sem3);
      bob = await onboard(b, sem3);
      const { data: subs } = await alice.db.from("subjects").select("id").eq("semester_id", sem3.id).order("name");
      subjA = subs![0].id;
      const { data: mods } = await alice.db.from("modules").select("id").eq("subject_id", subjA).order("number");
      modA1 = mods![0].id;
      modA2 = mods![1].id;
      // alice: 90-day current = 80 % (2 quizzes), previous 90 = 40 %, one 200-day-old quiz (outside horizon), one in-progress, one future
      await attemptAt(alice, subjA, modA1, 8, 10, daysAgo(2));
      await attemptAt(alice, subjA, modA2, 8, 10, daysAgo(60));
      await attemptAt(alice, subjA, modA1, 4, 10, daysAgo(120));
      await attemptAt(alice, subjA, modA1, 0, 10, daysAgo(200));
      await attemptAt(alice, subjA, modA1, 10, 10, daysAgo(1), false);
      await attemptAt(alice, subjA, modA1, 10, 10, daysAgo(-3));
      // bob: one quiz only
      await attemptAt(bob, subjA, modA1, 10, 10, daysAgo(1));
    });
    after(() => mock?.kill());

    it("90-day trend from real rows: aggregate, previous comparison, ignores future/in-progress, 13 weekly buckets", async () => {
      const r = await getStudentPerformanceAnalytics(ctx(alice), { trendWindow: 90 });
      assert.ok(r.ok && r.trend);
      const t = r.trend;
      assert.equal(t.window, 90);
      assert.equal(t.complete, true);
      assert.equal(t.points.length, 13);
      assert.equal(t.overall.currentAccuracy, 80);
      assert.equal(t.overall.currentQuizAttempts, 2);
      assert.equal(t.overall.previousAccuracy, 40);
      assert.equal(t.overall.trend, "improving");
      assert.equal(t.points[12].quizAttempts, 1, "the future and in-progress attempts are not in the newest week");
      assert.equal(t.points.reduce((n, p) => n + p.quizAttempts, 0), 2);
      const sa = t.subjectTrends.find((s) => s.subjectId === subjA)!;
      assert.equal(sa.trend, "improving");
      const m2 = t.moduleTrends.find((m) => m.moduleId === modA2)!;
      assert.equal(m2.currentAccuracy, 80);
      assert.equal(m2.trend, "insufficient_data", "module 2 has no previous-period data");
      assert.equal(r.analytics.overview.completedQuizAttempts, 5, "all-time analytics still count the 200-day-old and future rows as before");
    });
    it("7- and 30-day views from the same source behave as in Phase 13", async () => {
      const r30 = await getStudentPerformanceAnalytics(ctx(alice), { trendWindow: 30 });
      assert.ok(r30.ok && r30.trend);
      assert.equal(r30.trend.overall.currentAccuracy, 80);
      assert.equal(r30.trend.overall.previousAccuracy, null, "the 60-day-old quiz sits exactly on now−60d, the EXCLUSIVE start of (now−60, now−30]");
      assert.equal(r30.trend.overall.trend, "insufficient_data");
      const r7 = await getStudentPerformanceAnalytics(ctx(alice), { trendWindow: 7 });
      assert.ok(r7.ok && r7.trend);
      assert.equal(r7.trend.points.length, 7);
      assert.equal(r7.trend.overall.currentAccuracy, 80);
      assert.equal(r7.trend.overall.previousAccuracy, null);
    });
    it("date-scoped read: completedAfter returns only completed attempts after the instant, newest first", async () => {
      const facts = await listAttemptFacts(alice.db, alice.id, { completedAfter: daysAgo(180) });
      assert.deepEqual(
        facts.map((f) => f.completedAt),
        [daysAgo(-3), daysAgo(2), daysAgo(60), daysAgo(120)]
      );
      assert.ok(facts.every((f) => f.completedAt !== null));
    });
    it("loader: historyAttempts is the horizon-filtered subset, historySince echoed, no extra query when uncapped", async () => {
      let calls = 0;
      const counting = new Proxy(alice.db, {
        get(target, prop, recv) {
          if (prop === "from") return (...args: Parameters<typeof target.from>) => (calls++, target.from(...args));
          return Reflect.get(target, prop, recv);
        },
      }) as typeof alice.db;
      const src = await loadPerformanceSourceData(counting, { userId: alice.id, semesterId: sem3.id, historySince: daysAgo(180) });
      assert.equal(calls, 5);
      assert.equal(src.historySince, daysAgo(180));
      assert.equal(src.historyTruncated, false);
      assert.equal(src.attempts.length, 6);
      assert.equal(src.historyAttempts.length, 4);
      assert.ok(src.historyAttempts.every((a) => a.completedAt !== null && Date.parse(a.completedAt) > Date.parse(daysAgo(180))));
    });
    it("anonymous cannot read; another user sees only their own; forged user id yields nothing", async () => {
      const anon = createSupabase<Database>(SB, "anon", { auth: { persistSession: false } });
      await assert.rejects(loadPerformanceSourceData(anon, { userId: alice.id, semesterId: sem3.id, historySince: daysAgo(180) }), /permission denied/);
      const r = await getStudentPerformanceAnalytics(ctx(bob), { trendWindow: 90 });
      assert.ok(r.ok && r.trend);
      assert.equal(r.trend.overall.currentQuizAttempts, 1);
      assert.equal(r.trend.overall.currentAccuracy, 100);
      assert.equal(r.trend.overall.previousAccuracy, null);
      const forged = await getStudentPerformanceAnalytics({ ...ctx(bob), user: { id: alice.id } }, { trendWindow: 90 });
      assert.ok(forged.ok && forged.trend);
      assert.equal(forged.trend.hasQuizHistory, false);
      assert.equal((await listAttemptFacts(bob.db, alice.id, { completedAfter: daysAgo(180) })).length, 0);
    });
    it("cross-semester: a profile in another semester sees none of the semester-3 history in any window", async () => {
      const moved = { ...alice.profile, scheme_id: other.scheme_id, branch_id: other.branch_id, semester_id: other.id };
      for (const w of TREND_WINDOWS) {
        const r = await getStudentPerformanceAnalytics({ ...ctx(alice), profile: moved }, { trendWindow: w });
        assert.ok(r.ok && r.trend);
        assert.equal(r.trend.hasQuizHistory, false, `window ${w}`);
        assert.equal(r.trend.subjectTrends.length, 0);
      }
    });
    it("low-sample state from real rows: one 1-question quiz → accuracy shown, sample low, trend insufficient", async () => {
      const carol = await onboard(await signUp("carol@history.test"), sem3);
      await attemptAt(carol, subjA, modA1, 1, 1, daysAgo(1));
      const r = await getStudentPerformanceAnalytics(ctx(carol), { trendWindow: 90 });
      assert.ok(r.ok && r.trend);
      assert.equal(r.trend.overall.currentAccuracy, 100);
      assert.equal(r.trend.overall.currentQuestions, 1);
      assert.equal(r.trend.overall.trend, "insufficient_data");
      assert.equal(r.trend.points[12].sample, "low");
    });
  });
});
