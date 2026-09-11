/**
 * Phase 16 — study progress: pure history assembly + full lifecycle against
 * the REAL migrations (mock Supabase). Quiz/exam attempts are produced by the
 * real Phase 8/15 flows so history scores are compared to quiz_attempts.
 */
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { after, before, describe, it } from "node:test";

import { createClient as createSupabase, type SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/types/database";

process.env.NEXT_PUBLIC_SUPABASE_URL = "http://127.0.0.1:54321";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon";
process.env.AI_PROVIDER = "mock";
process.env.AI_MAX_QUIZZES_PER_DAY = "20";

import { getAiConfig } from "@/lib/ai/config";
import { createAiRuntime } from "@/lib/ai/factory";
import { silentAiLogger } from "@/lib/ai/logger";
import { createMockProvider } from "@/lib/ai/providers/mock";
import { getStudentPerformanceAnalytics } from "@/features/performance/core";
import { generateQuizForUser, submitQuizForUser } from "@/features/quiz/core";
import { startExamForUser, submitExamForUser } from "@/features/quiz/exam";
import { getMyStudyPlan } from "@/features/study-planner/core";
import type { QuizAttempt } from "@/types";

import { HISTORY_ITEM_LIMIT } from "../constants";
import { completeStudyTaskForUser, getMyStudyPlanWithProgress, getMyStudyProgress, getRecentProgressSummary, uncompleteStudyTaskForUser } from "../core";
import { attemptKind, buildHistoryItems, dayKey, dayLabel, groupByDay } from "../history";

const SB = process.env.NEXT_PUBLIC_SUPABASE_URL!;
type Db = SupabaseClient<Database>;
type Profile = Database["public"]["Tables"]["profiles"]["Row"];
type U = { id: string; db: Db; profile: Profile };
const runtime = createAiRuntime({ config: getAiConfig({ AI_PROVIDER: "gemini", GEMINI_API_KEY: "x", AI_MAX_QUIZZES_PER_DAY: "20" }), logger: silentAiLogger, createProvider: () => ({ ...createMockProvider(), name: "gemini" }) });
const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

describe("Study progress (Phase 16)", () => {
  describe("history assembly (pure)", () => {
    const subjects = [{ id: U(1), name: "DS", code: "BCS304", modules: [{ id: U(11), name: "Stacks", number: 2 }] }];
    const quizzes = [{ id: U(5), subject_id: U(1), module_id: U(11) }];
    const att = (o: Partial<QuizAttempt>): QuizAttempt => ({ id: U(9), quiz_id: U(5), user_id: U(99), score: 3, total_questions: 5, answers: [], created_at: "2026-09-09T10:00:00Z", completed_at: "2026-09-09T10:00:00Z", ...o });
    it("attempt kind: practice (create+complete together) vs exam (completed later)", () => {
      assert.equal(attemptKind(att({ completed_at: "2026-09-09T10:00:01Z" })), "quiz_completed");
      assert.equal(attemptKind(att({ completed_at: "2026-09-09T10:05:00Z" })), "exam_completed");
      assert.equal(attemptKind(att({ completed_at: null })), "quiz_completed");
    });
    it("builds items newest-first from authoritative rows; skips in-progress and orphaned attempts; no user ids", () => {
      const items = buildHistoryItems({
        attempts: [att({}), att({ id: U(8), completed_at: null }), att({ id: U(7), quiz_id: U(6), completed_at: "2026-09-09T12:00:00Z" })],
        quizzes,
        tasks: [{ id: U(20), task_type: "PRACTICE_QUIZ", task_key: `PRACTICE_QUIZ:${U(1)}:${U(11)}`, subject_id: U(1), module_id: U(11), completed_at: "2026-09-09T11:00:00Z" }, { id: U(21), task_type: "BOGUS", task_key: "X:-:-", subject_id: null, module_id: null, completed_at: "2026-09-08T11:00:00Z" }],
        subjects,
      });
      assert.deepEqual(items.map((i) => i.id), [`task:${U(20)}`, `attempt:${U(9)}`, `task:${U(21)}`]);
      assert.deepEqual(items[1].score, { score: 3, total: 5 });
      assert.equal(items[1].detail, "DS · Module 2");
      assert.equal(items[1].href, `/quiz/result/${U(9)}`);
      assert.equal(items[0].title, "Completed study task: practice quiz");
      assert.equal(items[2].title, "Completed study task");
      assert.ok(!JSON.stringify(items).includes(U(99)));
    });
    it("groups by IST day with Today/Yesterday labels", () => {
      const now = new Date("2026-09-10T06:00:00Z");
      assert.equal(dayKey("2026-09-09T19:00:00Z"), "2026-09-10", "00:30 IST is the next day");
      assert.equal(dayLabel("2026-09-10", now), "Today");
      assert.equal(dayLabel("2026-09-09", now), "Yesterday");
      assert.match(dayLabel("2026-09-01", now), /1 Sept? 2026/);
      const items = buildHistoryItems({ attempts: [att({}), att({ id: U(7), completed_at: "2026-09-10T03:00:00Z" })], quizzes, tasks: [], subjects });
      const days = groupByDay(items, now);
      assert.deepEqual(days.map((d) => [d.label, d.items.length]), [["Today", 1], ["Yesterday", 1]]);
    });
  });

  describe("lifecycle + security (real migrations)", () => {
    let mock: ChildProcess;
    let alice: U, bob: U;
    let sem3: { id: string; scheme_id: string; branch_id: string; number: number };
    let subject: { id: string }, module1: { id: string };

    async function signUp(email: string) {
      const res = await fetch(`${SB}/auth/v1/signup`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "password123", data: { full_name: "T" } }) });
      const s = (await res.json()) as { access_token: string; user: { id: string } };
      return { id: s.user.id, db: createSupabase<Database>(SB, "anon", { auth: { persistSession: false }, global: { headers: { authorization: `Bearer ${s.access_token}` } } }) };
    }
    async function onboard(u: { id: string; db: Db }): Promise<U> {
      await u.db.from("profiles").update({ scheme_id: sem3.scheme_id, branch_id: sem3.branch_id, semester_id: sem3.id, onboarding_completed: true }).eq("id", u.id);
      const { data } = await u.db.from("profiles").select("*").eq("id", u.id).single();
      return { ...u, profile: data! };
    }
    const ctx = (u: U) => ({ user: { id: u.id }, profile: u.profile, db: u.db, runtime, log: () => {} });
    const cfg = { get subjectId() { return subject.id; }, get moduleId() { return module1.id; }, difficulty: "medium", questionCount: 5 };
    async function keysOf(u: U, quizId: string) {
      const { data } = await u.db.from("quizzes").select("quiz_data").eq("id", quizId).single();
      return (data!.quiz_data as { questions: { correctAnswer: number }[] }).questions.map((q) => q.correctAnswer);
    }
    const perf = async (u: U) => {
      const r = await getStudentPerformanceAnalytics({ db: u.db, user: { id: u.id }, profile: u.profile });
      assert.ok(r.ok);
      return r.analytics.overview;
    };

    before(async () => {
      mock = spawn("node", ["supabase/tests/mock-supabase.mjs"], { stdio: ["ignore", "pipe", "inherit"] });
      await new Promise<void>((resolve, reject) => {
        mock.stdout!.on("data", (d: Buffer) => d.toString().includes("mock supabase on") && resolve());
        mock.on("exit", (c) => reject(new Error(`mock exited ${c}`)));
        setTimeout(() => reject(new Error("mock supabase did not start")), 20_000);
      });
      const a = await signUp("alice@progress.test");
      const { data: sems } = await a.db.from("semesters").select("id, scheme_id, branch_id, number").order("number");
      sem3 = sems!.find((s) => s.number === 3)!;
      alice = await onboard(a);
      bob = await onboard(await signUp("bob@progress.test"));
      const { data: subs } = await alice.db.from("subjects").select("id").eq("semester_id", sem3.id).order("name");
      subject = subs![0];
      const { data: mods } = await alice.db.from("modules").select("id").eq("subject_id", subject.id).order("number");
      module1 = mods![0];
    });
    after(() => mock?.kill());

    it("fresh student: empty history, no continue when the plan has no tasks yet or a Start Here otherwise", async () => {
      const r = await getMyStudyProgress(ctx(alice));
      assert.ok(r.ok);
      assert.equal(r.overview.days.length, 0);
      assert.deepEqual(r.overview.totals, { tasksCompleted: 0, quizzesCompleted: 0, examsCompleted: 0, modulesWithRecentActivity: 0 });
      assert.ok(r.overview.subjects.length > 0 && r.overview.subjects.every((s) => s.modulesWithActivity === 0 && s.lastAccuracy === null));
      const plan = await getMyStudyPlan(ctx(alice));
      assert.ok(plan.ok && plan.plan.tasks.length === 0, "planner starts after first activity (Phase 12C)");
      assert.equal(r.overview.continueStudying, null);
      // first activity: a completed practice quiz → the planner now has tasks
      const g = await generateQuizForUser(ctx(alice), cfg);
      assert.ok(g.ok);
      const keys = await keysOf(alice, g.quiz.id);
      const sub = await submitQuizForUser(ctx(alice), { quizId: g.quiz.id, answers: [keys[0], keys[1], null, null, null] });
      assert.ok(sub.ok && sub.result.score === 2);
      const r2 = await getMyStudyProgress(ctx(alice));
      assert.ok(r2.ok);
      assert.equal(r2.overview.totals.quizzesCompleted, 1);
      assert.equal(r2.overview.continueStudying?.source, "start_here");
    });

    it("B/E. completing a plan task persists, is idempotent, advances Start Here, survives reload, can be undone", async () => {
      const before = await getMyStudyPlanWithProgress(ctx(alice));
      assert.ok(before.ok && before.value.plan.tasks.length >= 2, "planner has tasks after the first quiz");
      const [t1, t2] = before.value.plan.tasks;
      assert.equal(before.value.startHere?.id, t1.id);
      const p0 = await perf(alice);

      const c1 = await completeStudyTaskForUser(ctx(alice), t1.id);
      assert.deepEqual(c1, { ok: true, taskId: t1.id, done: true, alreadyDone: false });
      const c2 = await completeStudyTaskForUser(ctx(alice), t1.id);
      assert.deepEqual(c2, { ok: true, taskId: t1.id, done: true, alreadyDone: true }, "duplicate is a no-op");
      const { count } = await alice.db.from("study_progress").select("id", { count: "exact", head: true }).eq("task_key", t1.id);
      assert.equal(count, 1);

      const after1 = await getMyStudyPlanWithProgress(ctx(alice)); // "reload"
      assert.ok(after1.ok);
      assert.deepEqual(after1.value.completedTaskIds, [t1.id]);
      assert.equal(after1.value.startHere?.id, t2.id, "Start Here advances");

      const hist = await getMyStudyProgress(ctx(alice));
      assert.ok(hist.ok);
      assert.equal(hist.overview.totals.tasksCompleted, 1);
      assert.equal(hist.overview.days[0].label, "Today");
      assert.equal(hist.overview.days[0].items[0].kind, "study_task_completed");
      assert.equal(hist.overview.continueStudying?.title, t2.title);

      // F. performance isolation
      assert.deepEqual(await perf(alice), p0, "task completion never changes performance");

      const u = await uncompleteStudyTaskForUser(ctx(alice), t1.id);
      assert.ok(u.ok && !u.done);
      const after2 = await getMyStudyPlanWithProgress(ctx(alice));
      assert.ok(after2.ok && after2.value.startHere?.id === t1.id);
    });

    it("all tasks done → deterministic fallback (quick revision), Start Here null", async () => {
      const p = await getMyStudyPlanWithProgress(ctx(alice));
      assert.ok(p.ok);
      for (const t of p.value.plan.tasks) assert.ok((await completeStudyTaskForUser(ctx(alice), t.id)).ok);
      const done = await getMyStudyPlanWithProgress(ctx(alice));
      assert.ok(done.ok);
      assert.equal(done.value.startHere, null);
      assert.ok(done.value.allDoneFallback && done.value.allDoneFallback.href.startsWith("/"));
      const prog = await getMyStudyProgress(ctx(alice));
      assert.ok(prog.ok && prog.overview.continueStudying?.source === "quick_revision");
      for (const t of p.value.plan.tasks) await uncompleteStudyTaskForUser(ctx(alice), t.id);
    });

    it("A/H. invalid, forged, foreign and cross-semester task ids are rejected without writing", async () => {
      const { count: before } = await alice.db.from("study_progress").select("id", { count: "exact", head: true });
      for (const [raw, code] of [
        ["junk", "validation"],
        [42, "validation"],
        [`PRACTICE_QUIZ:${U(1)}:${U(2)}`, "not_in_plan"], // forged subject/module
        [`PRACTICE_QUIZ:${subject.id}:${U(2)}`, "not_in_plan"], // module not in subject
        ["MASTER_ALL:-:-", "not_in_plan"],
      ] as const) {
        const r = await completeStudyTaskForUser(ctx(alice), raw);
        assert.equal(r.ok, false);
        if (!r.ok) assert.equal(r.code, code, String(raw));
      }
      const { count: after } = await alice.db.from("study_progress").select("id", { count: "exact", head: true });
      assert.equal(after, before);
    });

    it("C/D. completed practice quiz and exam appear in history with quiz_attempts scores; in-progress exam is 'continue', not history", async () => {
      const e = await startExamForUser(ctx(alice), cfg);
      assert.ok(e.ok);
      const mid = await getMyStudyProgress(ctx(alice));
      assert.ok(mid.ok);
      assert.equal(mid.overview.continueStudying?.source, "in_progress_exam");
      assert.equal(mid.overview.continueStudying?.href, `/quiz/exam/${e.exam.attemptId}`);
      assert.equal(mid.overview.totals.examsCompleted, 0);
      assert.equal(mid.overview.totals.quizzesCompleted, 1);

      await new Promise((r) => setTimeout(r, 2100)); // exam heuristic: completed ≥2s after creation
      const ekeys = await keysOf(alice, e.exam.id);
      const es = await submitExamForUser(ctx(alice), { attemptId: e.exam.attemptId, answers: [ekeys[0], ekeys[1], ekeys[2], ekeys[3], (ekeys[4] + 1) % 4] });
      assert.ok(es.ok && es.result.score === 4);

      const h = await getMyStudyProgress(ctx(alice));
      assert.ok(h.ok);
      const items = h.overview.days.flatMap((d) => d.items);
      const exam = items.find((i) => i.kind === "exam_completed");
      const quiz = items.find((i) => i.kind === "quiz_completed");
      assert.ok(exam && quiz);
      const { data: rows } = await alice.db.from("quiz_attempts").select("id, score, total_questions").in("id", [exam.id.slice(8), quiz.id.slice(8)]);
      for (const row of rows!) {
        const it = items.find((i) => i.id === `attempt:${row.id}`)!;
        assert.deepEqual(it.score, { score: row.score, total: row.total_questions }, "history score == quiz_attempts");
      }
      assert.equal(exam.href, `/quiz/result/${e.exam.attemptId}`);
      assert.equal(h.overview.totals.examsCompleted, 1);
      assert.equal(h.overview.totals.quizzesCompleted, 1);
      assert.ok(items.map((i) => i.at).every((t, i, a) => i === 0 || a[i - 1] >= t), "newest first");
      const sp = h.overview.subjects.find((x) => x.subjectId === subject.id)!;
      assert.equal(sp.quizzesCompleted, 2);
      assert.equal(sp.modulesWithActivity, 1);
      assert.equal(sp.lastAccuracy, 80, "most recent completed attempt in the subject");
      assert.ok(sp.lastActivityAt);

      const summary = await getRecentProgressSummary(ctx(alice), { subjectId: subject.id, limit: 3 });
      assert.ok(summary && summary.items.length >= 2 && summary.items.every((i) => i.subjectId === subject.id));
      const other = await getRecentProgressSummary(ctx(alice), { subjectId: U(1), limit: 3 });
      assert.equal(other?.items.length, 0);
    });

    it("window + limit: 'recent' excludes old rows, 'all' includes them; limit is bounded", async () => {
      const old = new Date(Date.now() - 40 * 86_400_000).toISOString();
      await fetch(`${SB}/__test/sql`, { method: "POST", body: JSON.stringify({ sql: `insert into public.study_progress (user_id, activity_type, task_type, task_key, subject_id, module_id, completed_at, completed_on) values ($1,'study_task','REVIEW_MODULE',$2,$3,$4,$5::timestamptz,($5::timestamptz)::date)`, params: [alice.id, `REVIEW_MODULE:${subject.id}:${module1.id}`, subject.id, module1.id, old] }) });
      const recent = await getMyStudyProgress(ctx(alice), "recent");
      const all = await getMyStudyProgress(ctx(alice), "all");
      assert.ok(recent.ok && all.ok);
      const recentIds = recent.overview.days.flatMap((d) => d.items).map((i) => i.id);
      const allIds = all.overview.days.flatMap((d) => d.items).map((i) => i.id);
      assert.equal(allIds.length, recentIds.length + 1);
      assert.equal(all.overview.window, "all");
      assert.ok(allIds.length <= HISTORY_ITEM_LIMIT);
      assert.equal(recent.overview.totals.tasksCompleted, all.overview.totals.tasksCompleted, "totals count all sources, not the window");
    });

    it("security: bob sees none of alice's history; forged user id in ctx is bounded by RLS; anon gets a safe error", async () => {
      const b = await getMyStudyProgress(ctx(bob));
      assert.ok(b.ok);
      assert.equal(b.overview.days.length, 0);
      assert.equal(b.overview.totals.quizzesCompleted, 0);
      const spoof = await getMyStudyProgress({ ...ctx(bob), user: { id: alice.id } });
      assert.ok(spoof.ok && spoof.overview.days.length === 0, "RLS, not the ctx id, decides visibility");
      const { data: direct } = await bob.db.from("study_progress").select("id").eq("user_id", alice.id);
      assert.equal(direct?.length ?? 0, 0);
      const anon = await getMyStudyProgress({ ...ctx(alice), db: createSupabase<Database>(SB, "anon", { auth: { persistSession: false } }) });
      assert.equal(anon.ok, false);
      if (!anon.ok) assert.doesNotMatch(anon.message, /permission|denied|42501/i);
      const spoofWrite = await completeStudyTaskForUser({ ...ctx(bob), user: { id: alice.id } }, `PRACTICE_QUIZ:${subject.id}:${module1.id}`);
      if (spoofWrite.ok) {
        // bob's own plan may legitimately contain this task; the row must still be bob's (RLS) — never alice's
        const { data } = await alice.db.from("study_progress").select("id").eq("task_key", `PRACTICE_QUIZ:${subject.id}:${module1.id}`).eq("user_id", alice.id).eq("completed_on", new Date().toISOString().slice(0, 10));
        assert.equal(data?.length ?? 0, 0);
      }
    });
    it("Phase 22 concurrency: parallel task completions → one row; parallel exam submissions → one identical result", async () => {
      const plan = await getMyStudyPlanWithProgress(ctx(alice));
      assert.ok(plan.ok && plan.value.plan.tasks.length >= 1);
      const task = plan.value.plan.tasks[0];
      await uncompleteStudyTaskForUser(ctx(alice), task.id);
      const results = await Promise.all(Array.from({ length: 5 }, () => completeStudyTaskForUser(ctx(alice), task.id)));
      assert.ok(results.every((r) => r.ok && r.done), "every duplicate resolves ok (idempotent)");
      const { count } = await alice.db.from("study_progress").select("id", { count: "exact", head: true }).eq("task_key", task.id).eq("completed_on", new Date().toISOString().slice(0, 10));
      assert.equal(count, 1, "exactly one persisted completion");
      await uncompleteStudyTaskForUser(ctx(alice), task.id);

      const e = await startExamForUser(ctx(alice), cfg);
      assert.ok(e.ok);
      await new Promise((r) => setTimeout(r, 2100));
      const ekeys = await keysOf(alice, e.exam.id);
      const answers = [ekeys[0], ekeys[1], null, null, null];
      const subs = await Promise.all(Array.from({ length: 4 }, () => submitExamForUser(ctx(alice), { attemptId: e.exam.attemptId, answers })));
      assert.ok(subs.every((r) => r.ok), "duplicate submissions never error");
      const scores = new Set(subs.map((r) => (r.ok ? r.result.score : -1)));
      assert.deepEqual([...scores], [2], "all concurrent submissions report the same server score");
      const { data: rows } = await alice.db.from("quiz_attempts").select("id, score, completed_at").eq("id", e.exam.attemptId);
      assert.equal(rows?.length, 1);
      assert.equal(rows![0].score, 2);
    });
  });
});
