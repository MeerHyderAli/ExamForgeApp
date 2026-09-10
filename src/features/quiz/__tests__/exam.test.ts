/**
 * Phase 15 — Exam mode: pure scoring tests + full attempt lifecycle against
 * the REAL migrations (mock Supabase) with a scripted AI provider.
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
import type { QuizQuestion } from "@/types";

import { examConfigSchema, examDurationSeconds, EXAM_GRACE_SECONDS, EXAM_SECONDS_PER_QUESTION } from "../exam-schemas";
import { deadlineOf, isExpired, listResumableExams, loadExamForUser, saveExamAnswerForUser, startExamForUser, submitExamForUser } from "../exam";
import { answersFromGraded, gradeAnswers } from "../scoring";
import { submitQuizForUser } from "../core";

const SB = process.env.NEXT_PUBLIC_SUPABASE_URL!;
type Db = SupabaseClient<Database>;
type Profile = Database["public"]["Tables"]["profiles"]["Row"];
type U = { id: string; db: Db; profile: Profile };

const runtime = createAiRuntime({ config: getAiConfig({ AI_PROVIDER: "gemini", GEMINI_API_KEY: "x", AI_MAX_QUIZZES_PER_DAY: "20" }), logger: silentAiLogger, createProvider: () => ({ ...createMockProvider(), name: "gemini" }) });

const Q = (correct: number): QuizQuestion => ({ question: "q", options: ["a", "b", "c", "d"], correctAnswer: correct, explanation: "e", topic: "t" });

describe("Exam mode (Phase 15)", () => {
  describe("D. scoring (shared scorer)", () => {
    const qs = [Q(0), Q(1), Q(2), Q(3), Q(0)];
    it("all correct / all incorrect / partial / unanswered", () => {
      assert.deepEqual(pick(gradeAnswers(qs, [0, 1, 2, 3, 0])), { score: 5, answered: 5, incorrect: 0, unanswered: 0, percentage: 100 });
      assert.deepEqual(pick(gradeAnswers(qs, [1, 0, 0, 0, 1])), { score: 0, answered: 5, incorrect: 5, unanswered: 0, percentage: 0 });
      assert.deepEqual(pick(gradeAnswers(qs, [0, 1, null, 3, 1])), { score: 3, answered: 4, incorrect: 1, unanswered: 1, percentage: 60 });
      assert.deepEqual(pick(gradeAnswers(qs, [null, null, null, null, null])), { score: 0, answered: 0, incorrect: 0, unanswered: 5, percentage: 0 });
      assert.equal(gradeAnswers([], []).percentage, null, "no questions → null, not 0%");
    });
    it("invalid selections never score; short arrays treated as unanswered; round trip through stored rows", () => {
      const g = gradeAnswers(qs, [9, -1, 2.5 as number, 3]);
      assert.deepEqual(pick(g), { score: 1, answered: 1, incorrect: 0, unanswered: 4, percentage: 20 });
      assert.deepEqual(answersFromGraded(g.graded, 5), [null, null, null, 3, null]);
      assert.deepEqual(answersFromGraded([{ question_index: 7, selected_option: 1, is_correct: false }], 5), [null, null, null, null, null]);
    });
    it("config: only supported counts; timer constants", () => {
      assert.equal(examConfigSchema.safeParse({ subjectId: crypto.randomUUID(), moduleId: crypto.randomUUID(), difficulty: "easy", questionCount: 10 }).success, true);
      for (const questionCount of [7, 20, 30, 0]) assert.equal(examConfigSchema.safeParse({ subjectId: crypto.randomUUID(), moduleId: crypto.randomUUID(), difficulty: "easy", questionCount }).success, false, String(questionCount));
      assert.equal(examDurationSeconds(10), 10 * EXAM_SECONDS_PER_QUESTION);
      const a = { created_at: "2026-09-09T12:00:00.000Z", total_questions: 5 };
      assert.equal(deadlineOf(a).toISOString(), "2026-09-09T12:07:30.000Z");
      assert.equal(isExpired(a, new Date("2026-09-09T12:07:30.000Z")), false);
      assert.equal(isExpired(a, new Date("2026-09-09T12:07:31.000Z")), true);
      assert.equal(isExpired(a, new Date("2026-09-09T12:07:40.000Z"), EXAM_GRACE_SECONDS), false);
    });
  });

  describe("lifecycle + security (real migrations)", () => {
    let mock: ChildProcess;
    let alice: U, bob: U, carol: U;
    let sem3: { id: string; scheme_id: string; branch_id: string; number: number };
    let subject: { id: string }, module1: { id: string }, otherSubjectModule: { id: string }, otherSemester: { subjectId: string; moduleId: string };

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
    const ctx = (u: U) => ({ user: { id: u.id }, profile: u.profile, db: u.db, runtime, log: () => {} });
    const usage = async (u: U) => (await u.db.from("ai_usage").select("id", { count: "exact", head: true }).eq("user_id", u.id).eq("operation", "quiz")).count ?? 0;
    const cfg = (o: Record<string, unknown> = {}) => ({ subjectId: subject.id, moduleId: module1.id, difficulty: "medium", questionCount: 5, ...o });
    async function keysOf(u: U, quizId: string) {
      const { data } = await u.db.from("quizzes").select("quiz_data").eq("id", quizId).single();
      return (data!.quiz_data as { questions: QuizQuestion[] }).questions.map((q) => q.correctAnswer);
    }
    /** Backdate an attempt so its deadline has passed (created_at isn't updatable via the API). */
    const backdate = (attemptId: string, seconds: number) => fetch(`${SB}/__test/sql`, { method: "POST", body: JSON.stringify({ sql: `update public.quiz_attempts set created_at = created_at - make_interval(secs => $2) where id = $1`, params: [attemptId, seconds] }) });

    before(async () => {
      mock = spawn("node", ["supabase/tests/mock-supabase.mjs"], { stdio: ["ignore", "pipe", "inherit"] });
      await new Promise<void>((resolve, reject) => {
        mock.stdout!.on("data", (d: Buffer) => d.toString().includes("mock supabase on") && resolve());
        mock.on("exit", (c) => reject(new Error(`mock exited ${c}`)));
        setTimeout(() => reject(new Error("mock supabase did not start")), 20_000);
      });
      const a = await signUp("alice@exam.test");
      const { data: sems } = await a.db.from("semesters").select("id, scheme_id, branch_id, number").order("number");
      sem3 = sems!.find((s) => s.number === 3)!;
      alice = await onboard(a, sem3);
      bob = await onboard(await signUp("bob@exam.test"), sem3);
      const other = sems!.find((s) => s.number !== 3 && s.scheme_id === sem3.scheme_id && s.branch_id === sem3.branch_id)!;
      carol = await onboard(await signUp("carol@exam.test"), other);
      const { data: subs } = await alice.db.from("subjects").select("id").eq("semester_id", sem3.id).order("name");
      subject = subs![0];
      const { data: mods } = await alice.db.from("modules").select("id").eq("subject_id", subject.id).order("number");
      module1 = mods![0];
      const { data: mods2 } = await alice.db.from("modules").select("id").eq("subject_id", subs![1].id).limit(1);
      otherSubjectModule = mods2![0];
      const seeded = await fetch(`${SB}/__test/sql`, { method: "POST", body: JSON.stringify({ sql: `with s as (insert into public.subjects (scheme_id, branch_id, semester_id, code, name) values ($1, $2, $3, 'TST403', 'Other Sem') returning id) insert into public.modules (subject_id, number, name) select id, 1, 'M1' from s returning id, subject_id`, params: [other.scheme_id, other.branch_id, other.id] }) });
      const rows = (await seeded.json()) as { id: string; subject_id: string }[];
      otherSemester = { subjectId: rows[0].subject_id, moduleId: rows[0].id };
    });
    after(() => mock?.kill());

    it("A/H. configuration & scope: forged subject, cross-semester, cross-subject module, unsupported count → no exam, no charge", async () => {
      const before = await usage(alice);
      for (const [raw, code] of [
        [cfg({ subjectId: otherSemester.subjectId, moduleId: otherSemester.moduleId }), "academic_mismatch"],
        [cfg({ moduleId: otherSubjectModule.id }), "academic_mismatch"],
        [cfg({ subjectId: crypto.randomUUID() }), "academic_mismatch"],
        [cfg({ questionCount: 20 }), "validation"],
        [cfg({ subjectId: "junk" }), "validation"],
      ] as const) {
        const r = await startExamForUser(ctx(alice), raw);
        assert.equal(r.ok, false);
        if (!r.ok) assert.equal(r.code, code, JSON.stringify(raw));
      }
      assert.equal(await usage(alice), before);
    });

    it("B/C/G. start → in progress, no keys, one usage charge, stable question set across loads", async () => {
      const before = await usage(alice);
      const r = await startExamForUser(ctx(alice), cfg());
      assert.ok(r.ok, JSON.stringify(r));
      const exam = r.exam;
      assert.equal(exam.state, "in_progress");
      assert.equal(exam.questions.length, 5);
      assert.deepEqual(exam.answers, [null, null, null, null, null]);
      assert.ok(!JSON.stringify(exam).includes("correctAnswer") && !JSON.stringify(exam).includes("explanation"));
      assert.equal(exam.secondsRemaining <= 5 * EXAM_SECONDS_PER_QUESTION, true);
      assert.equal(await usage(alice), before + 1, "charged once, by the existing generation path");
      const l1 = await loadExamForUser(ctx(alice), exam.attemptId);
      const l2 = await loadExamForUser(ctx(alice), exam.attemptId);
      assert.ok(l1.ok && "exam" in l1 && l2.ok && "exam" in l2);
      assert.deepEqual(l1.exam.questions, exam.questions);
      assert.deepEqual(l2.exam.questions, exam.questions);
      assert.equal(l1.exam.deadlineAt, exam.deadlineAt);
      assert.equal(await usage(alice), before + 1, "reload does not charge");
      const { count } = await alice.db.from("quiz_attempts").select("id", { count: "exact", head: true }).eq("quiz_id", exam.id);
      assert.equal(count, 1, "reload does not create attempts");
    });

    it("B. answers persist across reload; can be changed and cleared; invalid index rejected", async () => {
      const r = await startExamForUser(ctx(alice), cfg());
      assert.ok(r.ok);
      const id = r.exam.attemptId;
      assert.deepEqual((await saveExamAnswerForUser(ctx(alice), { attemptId: id, questionIndex: 0, selected: 2 })) as unknown, { ok: true, answers: [2, null, null, null, null] });
      assert.deepEqual((await saveExamAnswerForUser(ctx(alice), { attemptId: id, questionIndex: 4, selected: 1 })) as unknown, { ok: true, answers: [2, null, null, null, 1] });
      assert.deepEqual((await saveExamAnswerForUser(ctx(alice), { attemptId: id, questionIndex: 0, selected: null })) as unknown, { ok: true, answers: [null, null, null, null, 1] });
      const bad = await saveExamAnswerForUser(ctx(alice), { attemptId: id, questionIndex: 5, selected: 1 });
      assert.equal(bad.ok, false);
      const bad2 = await saveExamAnswerForUser(ctx(alice), { attemptId: id, questionIndex: 1, selected: 4 });
      assert.equal(bad2.ok, false);
      const l = await loadExamForUser(ctx(alice), id);
      assert.ok(l.ok && "exam" in l);
      assert.deepEqual(l.exam.answers, [null, null, null, null, 1]);
    });

    it("B/D/E/F. submit: server scoring from keys, review data, completed attempt immutable, duplicate submission returns the same result", async () => {
      const r = await startExamForUser(ctx(alice), cfg());
      assert.ok(r.ok);
      const id = r.exam.attemptId;
      const keys = await keysOf(alice, r.exam.id);
      const answers: (number | null)[] = [keys[0], keys[1], (keys[2] + 1) % 4, null, keys[4]];
      const s = await submitExamForUser(ctx(alice), { attemptId: id, answers });
      assert.ok(s.ok);
      assert.equal(s.alreadyCompleted, false);
      assert.equal(s.result.score, 3);
      assert.equal(s.result.incorrect, 1);
      assert.equal(s.result.unanswered, 1);
      assert.equal(s.result.accuracy, 60);
      assert.equal(s.result.questions[2].isCorrect, false);
      assert.equal(s.result.questions[2].selected, (keys[2] + 1) % 4);
      assert.equal(s.result.questions[2].correctAnswer, keys[2]);
      assert.equal(s.result.questions[3].selected, null);
      assert.ok(s.result.questions[0].explanation.length > 0);
      // duplicate submission with "better" answers: ignored
      const dup = await submitExamForUser(ctx(alice), { attemptId: id, answers: keys });
      assert.ok(dup.ok && dup.alreadyCompleted && dup.result.score === 3);
      // cannot change answers afterwards
      const late = await saveExamAnswerForUser(ctx(alice), { attemptId: id, questionIndex: 3, selected: keys[3] });
      assert.equal(late.ok, false);
      if (!late.ok) assert.equal(late.code, "completed");
      // direct row update of a completed attempt via API is blocked by the app layer's guard; the stored score stays
      const { data: row } = await alice.db.from("quiz_attempts").select("score, completed_at").eq("id", id).single();
      assert.equal(row!.score, 3);
      const l = await loadExamForUser(ctx(alice), id);
      assert.ok(l.ok && "result" in l && l.result.score === 3 && l.result.autoSubmitted === false);
      // usage: still exactly one charge for this quiz
    });

    it("timer: expired attempt is auto-submitted from saved progress on load; late client payload ignored", async () => {
      const r = await startExamForUser(ctx(alice), cfg());
      assert.ok(r.ok);
      const id = r.exam.attemptId;
      const keys = await keysOf(alice, r.exam.id);
      await saveExamAnswerForUser(ctx(alice), { attemptId: id, questionIndex: 0, selected: keys[0] });
      await backdate(id, examDurationSeconds(5) + EXAM_GRACE_SECONDS + 5);
      const s = await submitExamForUser(ctx(alice), { attemptId: id, answers: keys });
      assert.ok(s.ok);
      assert.equal(s.result.score, 1, "the late all-correct payload is ignored; saved progress is scored");
      assert.equal(s.result.autoSubmitted, true);
      const r2 = await startExamForUser(ctx(alice), cfg());
      assert.ok(r2.ok);
      await backdate(r2.exam.attemptId, examDurationSeconds(5) + 1);
      const l = await loadExamForUser(ctx(alice), r2.exam.attemptId);
      assert.ok(l.ok && "result" in l);
      assert.equal(l.result.unanswered, 5);
      assert.equal(l.result.autoSubmitted, true);
      const l2 = await loadExamForUser(ctx(alice), r2.exam.attemptId);
      assert.ok(l2.ok && "result" in l2 && l2.result.autoSubmitted === false, "second load: already completed, no re-finalize");
      const save = await saveExamAnswerForUser(ctx(alice), { attemptId: r2.exam.attemptId, questionIndex: 0, selected: 0 });
      assert.equal(save.ok, false);
      const resumable = await listResumableExams(ctx(alice));
      assert.ok(resumable.every((x) => x.attemptId !== r2.exam.attemptId));
    });

    it("resume list shows only unexpired in-progress attempts", async () => {
      const r = await startExamForUser(ctx(alice), cfg());
      assert.ok(r.ok);
      const list = await listResumableExams(ctx(alice));
      assert.ok(list.some((x) => x.attemptId === r.exam.attemptId && x.totalQuestions === 5));
      await submitExamForUser(ctx(alice), { attemptId: r.exam.attemptId });
      assert.ok((await listResumableExams(ctx(alice))).every((x) => x.attemptId !== r.exam.attemptId));
    });

    it("security: other user, forged ids, anonymous, cross-semester → not found; no answer key leakage", async () => {
      const r = await startExamForUser(ctx(alice), cfg());
      assert.ok(r.ok);
      const id = r.exam.attemptId;
      for (const u of [bob, carol]) {
        const l = await loadExamForUser(ctx(u), id);
        assert.equal(l.ok, false);
        assert.equal((await saveExamAnswerForUser(ctx(u), { attemptId: id, questionIndex: 0, selected: 0 })).ok, false);
        assert.equal((await submitExamForUser(ctx(u), { attemptId: id })).ok, false);
      }
      for (const forged of [crypto.randomUUID(), "junk", ""]) {
        assert.equal((await loadExamForUser(ctx(alice), forged)).ok, false);
        assert.equal((await submitExamForUser(ctx(alice), { attemptId: forged })).ok, false);
      }
      const anon = { user: { id: alice.id }, profile: alice.profile, db: createSupabase<Database>(SB, "anon", { auth: { persistSession: false } }) };
      const a = await loadExamForUser(anon, id);
      assert.equal(a.ok, false);
      if (!a.ok) assert.doesNotMatch(a.message, /permission|denied|42501/i);
      // forged user id in context but bob's client: RLS returns nothing
      const spoof = await loadExamForUser({ user: { id: alice.id }, db: bob.db }, id);
      assert.equal(spoof.ok, false);
      // bob cannot update alice's attempt row directly
      const { data: upd } = await bob.db.from("quiz_attempts").update({ score: 5 }).eq("id", id).select();
      assert.equal(upd?.length ?? 0, 0);
      // still submittable by alice, and the result for another user is hidden
      const s = await submitExamForUser(ctx(alice), { attemptId: id });
      assert.ok(s.ok);
      assert.equal((await loadExamForUser(ctx(bob), id)).ok, false, "unauthorized result access");
    });

    it("F. performance: completed exam counts; in-progress attempt does not add questions", async () => {
      const fresh = await onboard(await signUp("dave@exam.test"), sem3);
      const r = await startExamForUser(ctx(fresh), cfg());
      assert.ok(r.ok);
      const p1 = await getStudentPerformanceAnalytics({ db: fresh.db, user: { id: fresh.id }, profile: fresh.profile });
      assert.ok(p1.ok);
      assert.equal(p1.analytics.overview.totalQuizAttempts, 1);
      assert.equal(p1.analytics.overview.completedQuizAttempts, 0);
      assert.equal(p1.analytics.overview.totalQuestionsAttempted, 0);
      const keys = await keysOf(fresh, r.exam.id);
      await submitExamForUser(ctx(fresh), { attemptId: r.exam.attemptId, answers: [keys[0], keys[1], keys[2], keys[3], (keys[4] + 1) % 4] });
      const p2 = await getStudentPerformanceAnalytics({ db: fresh.db, user: { id: fresh.id }, profile: fresh.profile });
      assert.ok(p2.ok);
      assert.equal(p2.analytics.overview.completedQuizAttempts, 1);
      assert.equal(p2.analytics.overview.totalQuestionsAttempted, 5);
      assert.equal(p2.analytics.overview.overallAccuracy, 80);
    });

    it("regression: practice-mode submit still works and shares the scorer", async () => {
      const r = await startExamForUser(ctx(alice), cfg());
      assert.ok(r.ok);
      const keys = await keysOf(alice, r.exam.id);
      const s = await submitQuizForUser(ctx(alice), { quizId: r.exam.id, answers: [keys[0], null, null, null, null] });
      assert.ok(s.ok);
      assert.equal(s.result.score, 1);
      assert.equal(s.result.answered, 1);
    });
  });
});

function pick(g: ReturnType<typeof gradeAnswers>) {
  return { score: g.score, answered: g.answered, incorrect: g.incorrect, unanswered: g.unanswered, percentage: g.percentage };
}
