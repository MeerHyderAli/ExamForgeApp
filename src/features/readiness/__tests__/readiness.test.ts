/**
 * Phase 19 — Exam readiness. Pure decision-matrix tests over the Phase 12A
 * analytics + Phase 13 trend, plus loader/security tests against the REAL
 * migrations via the mock Supabase.
 */
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { after, before, describe, it } from "node:test";

import { createClient as createSupabase, type SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/types/database";
import type { SubjectWithModules } from "@/types";
import type { AttemptFact, PerformanceSourceData } from "@/lib/data/performance";

process.env.NEXT_PUBLIC_SUPABASE_URL = "http://127.0.0.1:54321";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon";

import { computePerformanceAnalytics, computePerformanceTrend } from "@/features/performance/core";
import {
  READINESS_DECLINE_THRESHOLD,
  READINESS_MIN_COVERAGE_PERCENT,
  READINESS_MIN_QUESTIONS,
  READINESS_ORDER,
  READINESS_STATUSES,
  READINESS_STRONG_ACCURACY,
  READINESS_TREND_WINDOW,
  READINESS_WEAK_ACCURACY,
} from "../constants";
import { classifyReadiness, compareReadiness, computeExamReadiness, computeReadinessOverview, computeSubjectReadiness, getExamReadiness } from "../core";
import type { SubjectReadiness } from "../types";

const NOW = new Date("2026-09-09T12:00:00Z");
const DAY = 86_400_000;
const daysAgo = (d: number) => new Date(NOW.getTime() - d * DAY).toISOString();
const SCOPE = { scheme_id: "scheme", branch_id: "branch", semester_id: "sem" };

function subject(id: string, name: string, moduleCount: number): SubjectWithModules {
  return {
    id,
    name,
    code: id.toUpperCase(),
    credits: null,
    scheme_id: "scheme",
    branch_id: "branch",
    semester_id: "sem",
    is_active: true,
    created_at: daysAgo(300),
    updated_at: daysAgo(300),
    modules: Array.from({ length: moduleCount }, (_, i) => ({ id: `${id}-m${i + 1}`, subject_id: id, number: i + 1, name: `Topic ${i + 1}`, is_active: true, created_at: daysAgo(300), updated_at: daysAgo(300) })),
  } as SubjectWithModules;
}
let seq = 0;
function att(module: string, score: number, total: number, at = daysAgo(3), completed = true): AttemptFact {
  seq++;
  return { id: `a${seq}`, quizId: `q${seq}`, subjectId: module.split("-m")[0], moduleId: module, score, totalQuestions: total, createdAt: at, completedAt: completed ? at : null };
}
const DS = subject("ds", "Data Structures", 5);
const MATH = subject("math", "Mathematics", 5);
const PHY = subject("phy", "Physics", 3);
const CHEM = subject("chem", "Chemistry", 2);
const SUBJECTS = [DS, MATH, PHY, CHEM];

function source(attempts: AttemptFact[], subjects = SUBJECTS, truncated = false): PerformanceSourceData {
  return { subjects, attempts, answers: [], saved: [], truncated, historyAttempts: attempts, historySince: daysAgo(180), historyTruncated: false };
}
/** Full pipeline: attempts → analytics + 30-day trend → readiness for one subject id. */
function readinessOf(attempts: AttemptFact[], subjectId: string, opts: { trend?: boolean; subjects?: SubjectWithModules[] } = {}): SubjectReadiness {
  const src = source(attempts, opts.subjects ?? SUBJECTS);
  const analytics = computePerformanceAnalytics(src, SCOPE, NOW);
  const trend = opts.trend === false ? null : computePerformanceTrend(src, SCOPE, READINESS_TREND_WINDOW, NOW);
  const r = computeExamReadiness(analytics, trend, { subjectId: null, moduleId: null }, { complete: true, now: NOW });
  return r.subjects.find((s) => s.subjectId === subjectId)!;
}
/** Spread `total` questions at `accuracy`% over each of the given modules. */
function cover(subjectId: string, modules: number[], score: number, total: number, at = daysAgo(3)) {
  return modules.map((n) => att(`${subjectId}-m${n}`, score, total, at));
}

describe("Exam readiness (Phase 19)", () => {
  describe("A. constants reuse Performance semantics", () => {
    it("thresholds are the Phase 12A/13 values; coverage 100 %; window 30", () => {
      assert.equal(READINESS_MIN_QUESTIONS, 5);
      assert.equal(READINESS_STRONG_ACCURACY, 75);
      assert.equal(READINESS_WEAK_ACCURACY, 50);
      assert.equal(READINESS_MIN_COVERAGE_PERCENT, 100);
      assert.equal(READINESS_DECLINE_THRESHOLD, 5);
      assert.equal(READINESS_TREND_WINDOW, 30);
      assert.deepEqual([...READINESS_STATUSES].sort((a, b) => READINESS_ORDER[a] - READINESS_ORDER[b]), ["NEEDS_REVISION", "INSUFFICIENT_DATA", "NOT_STARTED", "BUILDING", "ALMOST_READY", "READY"]);
    });
  });

  describe("B. decision matrix (classifyReadiness)", () => {
    const base = { completedAttempts: 5, questionsAnswered: 50, accuracy: 80, subjectStatus: "strong" as const, weakModuleCount: 0, moduleCoveragePercent: 100, recentTrend: "stable" as const, recentDelta: 1 };
    it("CASE 1: 0 attempts → NOT_STARTED", () => assert.equal(classifyReadiness({ ...base, completedAttempts: 0, questionsAnswered: 0, accuracy: null, subjectStatus: "insufficient_data" }), "NOT_STARTED"));
    it("CASE 2: 3 questions at 100 % → INSUFFICIENT_DATA", () => assert.equal(classifyReadiness({ ...base, completedAttempts: 1, questionsAnswered: 3, accuracy: 100, subjectStatus: "insufficient_data" }), "INSUFFICIENT_DATA"));
    it("exactly 5 questions is enough evidence", () => assert.equal(classifyReadiness({ ...base, questionsAnswered: 5 }), "READY"));
    it("CASE 3: 50 q, 80 %, 5/5, no weak → READY", () => assert.equal(classifyReadiness(base), "READY"));
    it("CASE 4: 50 q, 80 %, 4/5 → ALMOST_READY", () => assert.equal(classifyReadiness({ ...base, moduleCoveragePercent: 80 }), "ALMOST_READY"));
    it("CASE 5: 50 q, 80 %, 5/5, one weak module → NEEDS_REVISION", () => assert.equal(classifyReadiness({ ...base, weakModuleCount: 1 }), "NEEDS_REVISION"));
    it("CASE 6: 50 q, 60 %, 5/5, no weak module → BUILDING (average band 50–74.9)", () => assert.equal(classifyReadiness({ ...base, accuracy: 60, subjectStatus: "average" }), "BUILDING"));
    it("subject accuracy < 50 → NEEDS_REVISION even without a classified weak module", () => assert.equal(classifyReadiness({ ...base, accuracy: 40, subjectStatus: "needs_improvement" }), "NEEDS_REVISION"));
    it("stable 76 % with full coverage is READY (no over-penalising)", () => assert.equal(classifyReadiness({ ...base, accuracy: 76 }), "READY"));
    it("74.9 % is BUILDING, 75 % is READY (strong boundary inclusive)", () => {
      assert.equal(classifyReadiness({ ...base, accuracy: 74.9, subjectStatus: "average" }), "BUILDING");
      assert.equal(classifyReadiness({ ...base, accuracy: 75 }), "READY");
    });
    it("recent decline (declining, Δ ≤ −5) blocks READY → ALMOST_READY; smaller drops / stable / improving do not", () => {
      assert.equal(classifyReadiness({ ...base, recentTrend: "declining", recentDelta: -5 }), "ALMOST_READY");
      assert.equal(classifyReadiness({ ...base, recentTrend: "declining", recentDelta: -12.5 }), "ALMOST_READY");
      assert.equal(classifyReadiness({ ...base, recentTrend: "improving", recentDelta: 9 }), "READY");
      assert.equal(classifyReadiness({ ...base, recentTrend: "insufficient_data", recentDelta: null }), "READY");
      assert.equal(classifyReadiness({ ...base, recentTrend: null, recentDelta: null }), "READY");
    });
    it("decline + weak module → NEEDS_REVISION wins (risk first); decline + low coverage → ALMOST_READY", () => {
      assert.equal(classifyReadiness({ ...base, weakModuleCount: 1, recentTrend: "declining", recentDelta: -9 }), "NEEDS_REVISION");
      assert.equal(classifyReadiness({ ...base, moduleCoveragePercent: 60, recentTrend: "declining", recentDelta: -9 }), "ALMOST_READY");
    });
    it("weak module outranks low coverage; low evidence outranks weak module", () => {
      assert.equal(classifyReadiness({ ...base, weakModuleCount: 2, moduleCoveragePercent: 40 }), "NEEDS_REVISION");
      assert.equal(classifyReadiness({ ...base, questionsAnswered: 4, weakModuleCount: 1 }), "INSUFFICIENT_DATA");
    });
  });

  describe("C. subject readiness from real analytics", () => {
    it("spec §26: 81 % overall, 5/5 covered, Module 3 weak → NEEDS_REVISION with focus on Module 3", () => {
      const r = readinessOf([...cover("ds", [1, 2, 4, 5], 18, 20), att("ds-m3", 9, 20)], "ds");
      assert.equal(r.status, "NEEDS_REVISION");
      assert.equal(r.accuracy, 81);
      assert.equal(r.moduleCoveragePercent, 100);
      assert.deepEqual(r.criticalModules.map((m) => m.moduleNumber), [3]);
      assert.equal(r.focusModules[0].moduleId, "ds-m3");
      assert.equal(r.primaryAction.href, "/quiz?subject=ds&module=ds-m3");
      assert.equal(r.primaryAction.label, "Practice Module 3 — Topic 3");
      assert.match(r.explanation, /Module 3 — Topic 3 is below the improvement threshold/);
    });
    it("spec §27: 92 % on M1 only, 1/5 coverage → ALMOST_READY, never READY; next step = start Module 2", () => {
      const r = readinessOf([att("math-m1", 23, 25)], "math");
      assert.equal(r.status, "ALMOST_READY");
      assert.equal(r.accuracy, 92);
      assert.equal(r.modulesAttempted, 1);
      assert.equal(r.moduleCoveragePercent, 20);
      assert.equal(r.unattemptedModuleCount, 4);
      assert.equal(r.weakModuleCount, 0);
      assert.equal(r.primaryAction.label, "Start Module 2 — Topic 2");
      assert.equal(r.primaryAction.href, "/quiz?subject=math&module=math-m2");
      assert.match(r.explanation, /4 modules have not been practised yet \(1 of 5 modules practised\)/);
    });
    it("spec §28: no attempts → NOT_STARTED, accuracy null, action = start a quiz in the subject", () => {
      const r = readinessOf([], "phy");
      assert.equal(r.status, "NOT_STARTED");
      assert.equal(r.accuracy, null);
      assert.equal(r.completedAttempts, 0);
      assert.equal(r.modulesAttempted, 0);
      assert.ok(r.modules.every((m) => m.state === "not_attempted"));
      // focus = every unattempted module, so the first concrete step is Module 1
      assert.equal(r.primaryAction.href, "/quiz?subject=phy&module=phy-m1");
      assert.equal(r.primaryAction.label, "Start Module 1 — Topic 1");
    });
    it("spec §29: 3 questions at 100 % → INSUFFICIENT_DATA (module too is insufficient_data)", () => {
      const r = readinessOf([att("chem-m1", 3, 3)], "chem");
      assert.equal(r.status, "INSUFFICIENT_DATA");
      assert.equal(r.accuracy, 100);
      assert.equal(r.modules[0].state, "insufficient_data");
      assert.equal(r.modules[1].state, "not_attempted");
      assert.match(r.explanation, /Only 3 completed questions so far — at least 5 are needed/);
    });
    it("spec §30: 82 %, 80 questions, 5/5, no weak, stable → READY with exam-prep primary + timed-exam secondary", () => {
      const r = readinessOf([...cover("ds", [1, 2, 3, 4, 5], 13, 16), ...cover("ds", [1, 2, 3, 4, 5], 13, 16, daysAgo(40))], "ds");
      assert.equal(r.status, "READY");
      assert.equal(r.accuracy, 81.3);
      assert.equal(r.questionsAnswered, 160);
      assert.equal(r.recentTrend, "stable");
      assert.equal(r.criticalModules.length, 0);
      assert.equal(r.primaryAction.kind, "exam_prep");
      assert.equal(r.primaryAction.href, "/exam-prep?subject=ds");
      assert.equal(r.secondaryActions[0].href, "/quiz?mode=exam&subject=ds");
      assert.match(r.explanation, /All 5 modules practised with 81\.3% accuracy over 160 questions\. No module currently needs improvement\./);
    });
    it("BUILDING: 62 % with 3/5 coverage → building; explanation states coverage; focus = unattempted", () => {
      const r = readinessOf(cover("ds", [1, 2, 3], 6, 10), "ds");
      assert.equal(r.status, "BUILDING");
      assert.equal(r.accuracy, 60);
      assert.equal(r.modulesAttempted, 3);
      assert.equal(r.primaryAction.label, "Start Module 4 — Topic 4");
      assert.match(r.explanation, /Preparation is underway: 60% accuracy over 30 questions, 3 of 5 modules practised/);
    });
    it("recent decline: strong all-time, full coverage, but 30-day trend declining by ≥5 pp → ALMOST_READY", () => {
      const r = readinessOf([...cover("ds", [1, 2, 3, 4, 5], 19, 20, daysAgo(40)), ...cover("ds", [1, 2, 3, 4, 5], 15, 20, daysAgo(5))], "ds");
      assert.equal(r.accuracy, 85);
      assert.equal(r.recentTrend, "declining");
      assert.equal(r.recentDelta, -20);
      assert.equal(r.status, "ALMOST_READY");
      assert.match(r.explanation, /declined by 20 percentage points/);
      // the same evidence with the trend unavailable is READY (recency rule disabled, not guessed)
      assert.equal(readinessOf([...cover("ds", [1, 2, 3, 4, 5], 19, 20, daysAgo(40)), ...cover("ds", [1, 2, 3, 4, 5], 15, 20, daysAgo(5))], "ds", { trend: false }).status, "READY");
    });
    it("improving trend is not required: stable READY and improving READY both allowed", () => {
      const r = readinessOf([...cover("ds", [1, 2, 3, 4, 5], 14, 20, daysAgo(40)), ...cover("ds", [1, 2, 3, 4, 5], 18, 20, daysAgo(5))], "ds");
      assert.equal(r.recentTrend, "improving");
      assert.equal(r.status, "READY");
    });
    it("insufficient-data module (1 question) counts as attempted for coverage but is a P3 focus, not weak", () => {
      const r = readinessOf([...cover("ds", [1, 2, 3, 4], 9, 10), att("ds-m5", 1, 1)], "ds");
      assert.equal(r.modulesAttempted, 5);
      assert.equal(r.weakModuleCount, 0);
      assert.equal(r.modules[4].state, "insufficient_data");
      assert.equal(r.status, "READY", "coverage complete, strong, no weak module");
      assert.deepEqual(r.focusModules.map((m) => m.moduleId), ["ds-m5"]);
    });
    it("focus order: critical (worst first) → unattempted → insufficient; each module once", () => {
      const r = readinessOf([att("ds-m1", 2, 10), att("ds-m2", 4, 10), att("ds-m3", 1, 1), att("ds-m4", 9, 10)], "ds");
      assert.deepEqual(r.focusModules.map((m) => m.moduleId), ["ds-m1", "ds-m2", "ds-m5", "ds-m3"]);
      assert.equal(new Set(r.focusModules.map((m) => m.moduleId)).size, r.focusModules.length);
      assert.equal(r.secondaryActions.filter((a) => a.kind === "study_plan").length, 1, "no duplicate buttons per module");
    });
  });

  describe("D. aggregation, eligibility, scope", () => {
    it("weighted accuracy: 9/10 + 1/2 = 10/12 = 83.3 % (not 70 %)", () => {
      const r = readinessOf([att("chem-m1", 9, 10), att("chem-m2", 1, 2)], "chem");
      assert.equal(r.accuracy, 83.3);
      assert.equal(r.questionsAnswered, 12);
      assert.equal(r.completedAttempts, 2);
    });
    it("in-progress attempts count for nothing: no coverage, no questions, NOT_STARTED", () => {
      const r = readinessOf([att("phy-m1", 10, 10, daysAgo(1), false)], "phy");
      assert.equal(r.status, "NOT_STARTED");
      assert.equal(r.modulesAttempted, 0);
    });
    it("future-dated completed attempts count for all-time coverage/accuracy exactly as Performance does, but never for the 30-day trend", () => {
      const r = readinessOf([...cover("ds", [1, 2, 3, 4, 5], 9, 10, daysAgo(-2))], "ds");
      assert.equal(r.completedAttempts, 5, "Phase 12A all-time counts do not filter by now");
      assert.equal(r.recentAccuracy, null);
      assert.equal(r.recentTrend, "insufficient_data");
    });
    it("score clamped and total 0 ignored; one attempt is counted exactly once", () => {
      const r = readinessOf([att("chem-m1", 15, 10), att("chem-m1", -5, 10), att("chem-m2", 3, 0)], "chem");
      assert.equal(r.completedAttempts, 2);
      assert.equal(r.questionsAnswered, 20);
      assert.equal(r.accuracy, 50);
      assert.equal(r.modules[1].state, "not_attempted");
    });
    it("cross-subject: a module id belonging to another subject never feeds this subject", () => {
      const r = readinessOf([...cover("math", [1, 2, 3, 4, 5], 10, 10)], "ds");
      assert.equal(r.status, "NOT_STARTED");
      assert.equal(readinessOf([...cover("math", [1, 2, 3, 4, 5], 10, 10)], "math").status, "READY");
    });
    it("out-of-scope subjects (other branch — the semester filter itself is a query, tested in F) and unknown modules are dropped by the shared scope filter", () => {
      const foreign = { ...subject("old", "Old Subject", 1), branch_id: "other-branch" } as SubjectWithModules;
      const r = computeExamReadiness(computePerformanceAnalytics(source([att("old-m1", 10, 10), att("zz-m1", 10, 10)], [...SUBJECTS, foreign]), SCOPE, NOW), null, { subjectId: null, moduleId: null }, { complete: true, now: NOW });
      assert.ok(!r.subjects.some((s) => s.subjectId === "old"));
      assert.equal(r.hasEvidence, false);
    });
  });

  describe("E. overview, ordering, selection, completeness", () => {
    const attempts = [
      ...cover("ds", [1, 2, 3, 4, 5], 9, 10), // READY
      att("math-m1", 23, 25), // ALMOST_READY
      att("chem-m1", 3, 3), // INSUFFICIENT_DATA
      // phy: NOT_STARTED
    ];
    it("counts are mutually consistent and sum to the subject count; order is risk-first then name", () => {
      const r = computeExamReadiness(computePerformanceAnalytics(source(attempts), SCOPE, NOW), null, { subjectId: null, moduleId: null }, { complete: true, now: NOW });
      assert.equal(r.overview.subjectCount, 4);
      assert.equal(Object.values(r.overview.counts).reduce((a, b) => a + b, 0), 4);
      assert.deepEqual(r.overview.counts, { NEEDS_REVISION: 0, INSUFFICIENT_DATA: 1, NOT_STARTED: 1, BUILDING: 0, ALMOST_READY: 1, READY: 1 });
      assert.deepEqual(
        r.subjects.map((s) => s.status),
        ["INSUFFICIENT_DATA", "NOT_STARTED", "ALMOST_READY", "READY"]
      );
      assert.equal(r.hasEvidence, true);
      assert.equal(r.trendWindow, 30);
      assert.equal(r.computedAt, NOW.toISOString());
    });
    it("compareReadiness ties break by name; overview of empty list is all zeros", () => {
      const a = readinessOf([], "phy");
      const b = readinessOf([], "chem");
      assert.ok(compareReadiness(a, b) > 0, "Chemistry before Physics");
      assert.deepEqual(computeReadinessOverview([]).counts, { NEEDS_REVISION: 0, INSUFFICIENT_DATA: 0, NOT_STARTED: 0, BUILDING: 0, ALMOST_READY: 0, READY: 0 });
    });
    it("selection: valid subject+module resolved; module of another subject dropped; unknown subject → none", () => {
      const analytics = computePerformanceAnalytics(source(attempts), SCOPE, NOW);
      const both = computeExamReadiness(analytics, null, { subjectId: "ds", moduleId: "ds-m3" }, { complete: true, now: NOW });
      assert.equal(both.selection.subject?.subjectId, "ds");
      assert.equal(both.selection.module?.moduleId, "ds-m3");
      const cross = computeExamReadiness(analytics, null, { subjectId: "ds", moduleId: "math-m1" }, { complete: true, now: NOW });
      assert.equal(cross.selection.subject?.subjectId, "ds");
      assert.equal(cross.selection.module, null);
      const none = computeExamReadiness(analytics, null, { subjectId: "nope", moduleId: "ds-m3" }, { complete: true, now: NOW });
      assert.equal(none.selection.subject, null);
      assert.equal(none.selection.module, null);
    });
    it("complete=false is carried through unchanged", () => {
      const r = computeExamReadiness(computePerformanceAnalytics(source(attempts), SCOPE, NOW), null, { subjectId: null, moduleId: null }, { complete: false, now: NOW });
      assert.equal(r.complete, false);
    });
    it("computeSubjectReadiness is deterministic and never exposes raw rows", () => {
      const perf = computePerformanceAnalytics(source(attempts), SCOPE, NOW).subjects[0];
      const a = computeSubjectReadiness(perf, null);
      const b = computeSubjectReadiness(perf, null);
      assert.deepEqual(a, b);
      assert.ok(!("attempts" in a) && !("quizId" in a));
    });
  });

  describe("F. loader & security (real migrations)", () => {
    const SB = process.env.NEXT_PUBLIC_SUPABASE_URL!;
    type Db = SupabaseClient<Database>;
    type Profile = Database["public"]["Tables"]["profiles"]["Row"];
    type U = { id: string; db: Db; profile: Profile };
    let mock: ChildProcess;
    let alice: U;
    let bob: U;
    let sem3: { id: string; scheme_id: string; branch_id: string; number: number };
    let other: typeof sem3;
    let subjA: { id: string; modules: string[] };
    let subjB: { id: string; modules: string[] };
    let foreignSubject: string;
    let foreignModule: string;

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
      const a = await signUp("alice@readiness.test");
      const b = await signUp("bob@readiness.test");
      const { data: sems } = await a.db.from("semesters").select("id, scheme_id, branch_id, number").order("number");
      sem3 = sems!.find((s) => s.number === 3)!;
      other = sems!.find((s) => s.number !== 3 && s.scheme_id === sem3.scheme_id && s.branch_id === sem3.branch_id)!;
      alice = await onboard(a, sem3);
      bob = await onboard(b, sem3);
      const { data: subs } = await alice.db.from("subjects").select("id, modules(id, number)").eq("semester_id", sem3.id).order("name");
      const pick = (i: number) => ({ id: subs![i].id, modules: [...subs![i].modules].sort((x, y) => x.number - y.number).map((m) => m.id) });
      subjA = pick(0);
      subjB = pick(1);
      // alice: subject A fully covered & strong (READY); subject B: one weak module + one in-progress + one future attempt
      for (const m of subjA.modules) await attemptAt(alice, subjA.id, m, 9, 10, daysAgo(4));
      await attemptAt(alice, subjB.id, subjB.modules[0], 2, 10, daysAgo(2));
      await attemptAt(alice, subjB.id, subjB.modules[1], 10, 10, daysAgo(1), false);
      await attemptAt(alice, subjB.id, subjB.modules[1], 10, 10, daysAgo(-3));
      // seeded other-semester subject for cross-semester checks
      const seeded = await fetch(`${SB}/__test/sql`, {
        method: "POST",
        body: JSON.stringify({
          sql: `with s as (insert into public.subjects (scheme_id, branch_id, semester_id, code, name) values ($1, $2, $3, 'RDY401', 'Readiness Foreign') returning id)
                insert into public.modules (subject_id, number, name) select id, 1, 'Module 1' from s returning id, subject_id`,
          params: [other.scheme_id, other.branch_id, other.id],
        }),
      });
      const rows = (await seeded.json()) as { id: string; subject_id: string }[];
      foreignModule = rows[0].id;
      foreignSubject = rows[0].subject_id;
      await attemptAt(alice, foreignSubject, foreignModule, 10, 10, daysAgo(1));
      // bob: only a tiny quiz in subject A
      await attemptAt(bob, subjA.id, subjA.modules[0], 2, 2, daysAgo(1));
    });
    after(() => mock?.kill());

    it("own data: subject A READY, subject B NEEDS_REVISION (weak module; in-progress & future rows behave as in Performance)", async () => {
      const r = await getExamReadiness(ctx(alice), {});
      assert.ok(r.ok);
      const A = r.readiness.subjects.find((s) => s.subjectId === subjA.id)!;
      const B = r.readiness.subjects.find((s) => s.subjectId === subjB.id)!;
      assert.equal(A.status, "READY");
      assert.equal(A.moduleCoveragePercent, 100);
      assert.equal(A.accuracy, 90);
      assert.equal(B.status, "NEEDS_REVISION");
      assert.equal(B.criticalModules[0].moduleId, subjB.modules[0]);
      assert.equal(B.modules.find((m) => m.moduleId === subjB.modules[1])!.completedAttempts, 1, "the future-dated completed attempt counts once; the in-progress one never");
      assert.equal(r.readiness.subjects[0].status, "NEEDS_REVISION", "risk-first ordering");
      assert.equal(r.readiness.complete, true);
      assert.ok(!r.readiness.subjects.some((s) => s.subjectId === foreignSubject), "other-semester subject absent");
    });
    it("URL context: valid subject+module; forged module (other subject) dropped; forged subject (other semester) → no selection; malformed ignored", async () => {
      const ok = await getExamReadiness(ctx(alice), { subject: subjB.id, module: subjB.modules[0] });
      assert.ok(ok.ok);
      assert.equal(ok.readiness.selection.subject?.subjectId, subjB.id);
      assert.equal(ok.readiness.selection.module?.moduleId, subjB.modules[0]);
      const cross = await getExamReadiness(ctx(alice), { subject: subjB.id, module: subjA.modules[0] });
      assert.ok(cross.ok);
      assert.equal(cross.readiness.selection.subject?.subjectId, subjB.id);
      assert.equal(cross.readiness.selection.module, null);
      const foreign = await getExamReadiness(ctx(alice), { subject: foreignSubject, module: foreignModule });
      assert.ok(foreign.ok);
      assert.equal(foreign.readiness.selection.subject, null);
      const bad = await getExamReadiness(ctx(alice), { subject: "not-a-uuid'; drop table quizzes; --", module: ["x", "y"] });
      assert.ok(bad.ok);
      assert.equal(bad.readiness.selection.subject, null);
      assert.equal(bad.readiness.subjects.length, ok.readiness.subjects.length);
    });
    it("other user sees only their own evidence (INSUFFICIENT_DATA on A, NOT_STARTED on B); forged user id yields no evidence", async () => {
      const r = await getExamReadiness(ctx(bob), {});
      assert.ok(r.ok);
      assert.equal(r.readiness.subjects.find((s) => s.subjectId === subjA.id)!.status, "INSUFFICIENT_DATA");
      assert.equal(r.readiness.subjects.find((s) => s.subjectId === subjB.id)!.status, "NOT_STARTED");
      const forged = await getExamReadiness({ ...ctx(bob), user: { id: alice.id } }, {});
      assert.ok(forged.ok);
      assert.equal(forged.readiness.hasEvidence, false);
    });
    it("anonymous client → safe failure result, never a thrown DB error", async () => {
      const anon = createSupabase<Database>(SB, "anon", { auth: { persistSession: false } });
      const r = await getExamReadiness({ db: anon, user: { id: alice.id }, profile: alice.profile, now: NOW }, {});
      assert.equal(r.ok, false);
      if (!r.ok) assert.match(r.message, /couldn't load/);
    });
    it("cross-semester: alice moved to the other semester sees only the foreign subject (READY there), none of semester 3", async () => {
      const moved = { ...alice.profile, scheme_id: other.scheme_id, branch_id: other.branch_id, semester_id: other.id };
      const r = await getExamReadiness({ ...ctx(alice), profile: moved }, { subject: subjA.id });
      assert.ok(r.ok);
      assert.ok(!r.readiness.subjects.some((s) => s.subjectId === subjA.id));
      assert.equal(r.readiness.selection.subject, null, "semester-3 subject id is not selectable from another semester");
      assert.equal(r.readiness.subjects.find((s) => s.subjectId === foreignSubject)!.status, "READY");
    });
    it("completing a quiz changes readiness on reload; a study-task completion does not touch accuracy/coverage", async () => {
      const before = await getExamReadiness(ctx(bob), {});
      assert.ok(before.ok);
      const { error } = await bob.db.from("study_progress").insert({ user_id: bob.id, activity_type: "study_task", task_key: `PRACTICE_WEAK_MODULE:${subjB.id}:${subjB.modules[0]}`, subject_id: subjB.id, module_id: subjB.modules[0], completed_on: "2026-09-09" });
      assert.ifError(error);
      const mid = await getExamReadiness(ctx(bob), {});
      assert.ok(mid.ok);
      assert.deepEqual(mid.readiness.subjects.map((s) => [s.status, s.accuracy, s.modulesAttempted]), before.readiness.subjects.map((s) => [s.status, s.accuracy, s.modulesAttempted]));
      for (const m of subjB.modules) await attemptAt(bob, subjB.id, m, 8, 10, daysAgo(1));
      const after = await getExamReadiness(ctx(bob), {});
      assert.ok(after.ok);
      assert.equal(after.readiness.subjects.find((s) => s.subjectId === subjB.id)!.status, "READY");
    });
    it("loader issues no readiness-specific queries beyond the Performance bulk set (5 `from` calls)", async () => {
      let calls = 0;
      const counting = new Proxy(alice.db, {
        get(target, prop, recv) {
          if (prop === "from") return (...args: Parameters<typeof target.from>) => (calls++, target.from(...args));
          return Reflect.get(target, prop, recv);
        },
      }) as typeof alice.db;
      const r = await getExamReadiness({ ...ctx(alice), db: counting }, { subject: subjA.id });
      assert.ok(r.ok);
      assert.equal(calls, 5);
    });
  });
});
