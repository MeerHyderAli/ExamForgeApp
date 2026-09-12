/**
 * Phase 17 — destinations actually receive, validate and apply context,
 * against the REAL migrations (mock Supabase): quiz page resolution, answers
 * library, scoped study plan (+ shared completion), progress hrefs, and the
 * security matrix (anon / own / other-semester / cross-subject / forged /
 * malformed / module-without-subject).
 */
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { after, before, describe, it } from "node:test";

import { createClient as createSupabase, type SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/types/database";

process.env.NEXT_PUBLIC_SUPABASE_URL ??= "http://127.0.0.1:54321";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??= "anon";
process.env.AI_PROVIDER = "mock";

import { getAiConfig } from "@/lib/ai/config";
import { createAiRuntime } from "@/lib/ai/factory";
import { silentAiLogger } from "@/lib/ai/logger";
import { createMockProvider } from "@/lib/ai/providers/mock";
import { loadAnswerLibrary } from "@/features/answers/library";
import { parseAnswerLibraryParams } from "@/features/answers/library-schemas";
import { toSubjectOptions } from "@/features/exam-prep/selection";
import { listMySubjectsWithModules } from "@/features/important-questions/core";
import { getStudentPerformanceAnalytics } from "@/features/performance/core";
import { generateQuizForUser, submitQuizForUser } from "@/features/quiz/core";
import { parseResourceFilters } from "@/features/student-corner/filters";
import { completeStudyTaskForUser, getMyStudyPlanWithProgress, getMyStudyProgress, scopePlanTasks } from "@/features/study-progress/core";
import { listSubjectsWithModules } from "@/lib/data/academic";

import { academicContextFromParams } from "../academic-context";

const SB = process.env.NEXT_PUBLIC_SUPABASE_URL!;
type Db = SupabaseClient<Database>;
type Profile = Database["public"]["Tables"]["profiles"]["Row"];
type U = { id: string; db: Db; profile: Profile };
const runtime = createAiRuntime({ config: getAiConfig({ AI_PROVIDER: "gemini", GEMINI_API_KEY: "x", AI_MAX_QUIZZES_PER_DAY: "20" }), logger: silentAiLogger, createProvider: () => ({ ...createMockProvider(), name: "gemini" }) });
const FORGED = "00000000-0000-4000-8000-00000000dead";

describe("Deep links (Phase 17, real migrations)", () => {
  let mock: ChildProcess;
  let alice: U, bob: U, anon: Db;
  let sem3: { id: string; scheme_id: string; branch_id: string; number: number };
  let DS: { id: string; modules: { id: string; number: number }[] }, OS: { id: string; modules: { id: string; number: number }[] };
  let otherSemSubject: { id: string; module_id: string };

  const sql = (q: string, params: unknown[] = []) => fetch(`${SB}/__test/sql`, { method: "POST", body: JSON.stringify({ sql: q, params }) }).then((r) => r.json() as Promise<Record<string, string>[]>);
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
  /** What every page does: tree from the session profile, then resolve the URL against it. */
  const pageResolve = async (u: U, params: Record<string, string | string[] | undefined>) => {
    const tree = await listSubjectsWithModules(u.db, { semesterId: u.profile.semester_id! });
    return academicContextFromParams(params, tree.filter((s) => s.is_active)).context;
  };

  before(async () => {
    mock = spawn("node", ["supabase/tests/mock-supabase.mjs"], { stdio: ["ignore", "pipe", "inherit"] });
    await new Promise<void>((resolve, reject) => {
      mock.stdout!.on("data", (d: Buffer) => d.toString().includes("mock supabase on") && resolve());
      mock.on("exit", (c) => reject(new Error(`mock exited ${c}`)));
      setTimeout(() => reject(new Error("mock supabase did not start")), 20_000);
    });
    anon = createSupabase<Database>(SB, "anon", { auth: { persistSession: false } });
    const a = await signUp("alice@links.test");
    const { data: sems } = await a.db.from("semesters").select("id, scheme_id, branch_id, number").order("number");
    sem3 = sems!.find((s) => s.number === 3)!;
    alice = await onboard(a);
    bob = await onboard(await signUp("bob@links.test"));
    const tree = await listSubjectsWithModules(alice.db, { semesterId: sem3.id });
    const withMods = tree.filter((s) => s.is_active && s.modules.length >= 2);
    assert.ok(withMods.length >= 2, "seed has two subjects with modules");
    [DS, OS] = withMods.map((s) => ({ id: s.id, modules: [...s.modules].sort((x, y) => x.number - y.number).map((m) => ({ id: m.id, number: m.number })) }));
    // A subject in ANOTHER semester of the same scheme/branch (never in alice's tree).
    const sem4 = sems!.find((s) => s.number !== 3 && s.scheme_id === sem3.scheme_id && s.branch_id === sem3.branch_id) ?? null;
    const semId = sem4?.id ?? (await sql("insert into public.semesters (scheme_id, branch_id, number) values ($1,$2,7) returning id", [sem3.scheme_id, sem3.branch_id]))[0].id;
    const [sub] = await sql("insert into public.subjects (semester_id, scheme_id, branch_id, code, name, is_active) values ($1,$2,$3,'ZZZ999','Other Semester Subject', true) returning id", [semId, sem3.scheme_id, sem3.branch_id]);
    const [mod] = await sql("insert into public.modules (subject_id, number, name) values ($1, 1, 'Other M1') returning id", [sub.id]);
    otherSemSubject = { id: sub.id, module_id: mod.id };
  });
  after(() => mock?.kill());

  describe("A. shared resolution against the session tree", () => {
    it("own subject / own module / cross-subject module / other-semester / forged / malformed / module without subject", async () => {
      assert.deepEqual(await pageResolve(alice, { subject: DS.id }), { subjectId: DS.id, moduleId: null });
      assert.deepEqual(await pageResolve(alice, { subject: DS.id, module: DS.modules[1].id }), { subjectId: DS.id, moduleId: DS.modules[1].id });
      assert.deepEqual(await pageResolve(alice, { subject: DS.id, module: OS.modules[0].id }), { subjectId: DS.id, moduleId: null }, "cross-subject module → subject kept");
      assert.deepEqual(await pageResolve(alice, { subject: otherSemSubject.id, module: otherSemSubject.module_id }), { subjectId: null, moduleId: null }, "other-semester subject is not in the tree");
      assert.deepEqual(await pageResolve(alice, { subject: FORGED, module: DS.modules[0].id }), { subjectId: null, moduleId: null });
      assert.deepEqual(await pageResolve(alice, { subject: "not-a-uuid", module: "x" }), { subjectId: null, moduleId: null });
      assert.deepEqual(await pageResolve(alice, { module: DS.modules[0].id }), { subjectId: null, moduleId: null });
    });
    it("anon cannot even load a tree (RLS) → no context, no data", async () => {
      await assert.rejects(listSubjectsWithModules(anon, { semesterId: sem3.id }));
    });
  });

  describe("B. Answers library (/answers?subject=&module=[&saved=true])", () => {
    it("valid context applied; cross-subject module dropped; other-semester/forged subject dropped; saved preserved; user isolation", async () => {
      const ok = await loadAnswerLibrary(ctx(alice), parseAnswerLibraryParams({ subject: DS.id, module: DS.modules[0].id }));
      assert.equal(ok.applied.subject, DS.id);
      assert.equal(ok.applied.module, DS.modules[0].id);
      assert.ok(ok.modules.every((m) => m.subject_id === DS.id), "module list is the selected subject's only");
      const cross = await loadAnswerLibrary(ctx(alice), parseAnswerLibraryParams({ subject: DS.id, module: OS.modules[0].id }));
      assert.equal(cross.applied.subject, DS.id);
      assert.equal(cross.applied.module, undefined);
      const other = await loadAnswerLibrary(ctx(alice), parseAnswerLibraryParams({ subject: otherSemSubject.id, module: otherSemSubject.module_id, saved: "true" }));
      assert.equal(other.applied.subject, undefined);
      assert.equal(other.applied.module, undefined);
      assert.equal(other.applied.saved, true, "Saved view survives invalid context");
      const forged = await loadAnswerLibrary(ctx(alice), parseAnswerLibraryParams({ subject: FORGED }));
      assert.equal(forged.applied.subject, undefined);
      const bad = await loadAnswerLibrary(ctx(alice), parseAnswerLibraryParams({ subject: "zzz", module: "undefined" }));
      assert.equal(bad.applied.subject, undefined);
      // isolation: alice's generated answer is never listed for bob, regardless of context
      const { data: ga } = await alice.db.from("generated_answers").insert({ user_id: alice.id, subject_id: DS.id, module_id: DS.modules[0].id, question: "Q?", answer: "## A", marks: 5, mode: "exam" }).select("id").single();
      assert.ok(ga);
      const bobView = await loadAnswerLibrary(ctx(bob), parseAnswerLibraryParams({ subject: DS.id, module: DS.modules[0].id }));
      assert.equal(bobView.page.items.length, 0);
      const aliceView = await loadAnswerLibrary(ctx(alice), parseAnswerLibraryParams({ subject: DS.id, module: DS.modules[0].id }));
      assert.equal(aliceView.page.items.length, 1);
    });
  });

  describe("C. Important Questions + Student Corner context", () => {
    it("IQ page resolution uses the same tree; Student Corner filters keep semester-wide semantics", async () => {
      const tree = await listMySubjectsWithModules({ db: alice.db, scope: { scheme_id: alice.profile.scheme_id, branch_id: alice.profile.branch_id, semester_id: alice.profile.semester_id } });
      assert.ok(tree.ok);
      const okCtx = academicContextFromParams({ subject: DS.id, module: DS.modules[1].id }, tree.items).context;
      assert.deepEqual(okCtx, { subjectId: DS.id, moduleId: DS.modules[1].id });
      assert.deepEqual(academicContextFromParams({ subject: DS.id, module: OS.modules[0].id }, tree.items).context, { subjectId: DS.id, moduleId: null }, "IQ fallback: subject kept, all modules");
      assert.deepEqual(academicContextFromParams({ subject: otherSemSubject.id }, tree.items).context, { subjectId: null, moduleId: null }, "IQ fallback: unfiltered");
      const f = parseResourceFilters({ subject: DS.id, module: OS.modules[0].id }, tree.items);
      assert.deepEqual([f.subjectId, f.moduleId], [DS.id, null]);
      const f2 = parseResourceFilters({ subject: otherSemSubject.id, module: otherSemSubject.module_id }, tree.items);
      assert.deepEqual([f2.subjectId, f2.moduleId], [null, null]);
    });
  });

  describe("D. Scoped Study Plan + shared completion", () => {
    it("global unchanged; subject/module scope filters the same tasks; scoped Start Here; completion shared; no leakage", async () => {
      // first activity so the planner has tasks (Phase 12C rule)
      const g = await generateQuizForUser(ctx(alice), { subjectId: DS.id, moduleId: DS.modules[0].id, difficulty: "medium", questionCount: 5 });
      assert.ok(g.ok, JSON.stringify(g));
      const { data: qd } = await alice.db.from("quizzes").select("quiz_data").eq("id", g.quiz.id).single();
      const keys = (qd!.quiz_data as { questions: { correctAnswer: number }[] }).questions.map((q) => q.correctAnswer);
      const s = await submitQuizForUser(ctx(alice), { quizId: g.quiz.id, answers: keys.map((k, i) => (i < 2 ? k : (k + 1) % 4)) });
      assert.ok(s.ok);

      const global = await getMyStudyPlanWithProgress(ctx(alice));
      assert.ok(global.ok && global.value.plan.tasks.length > 0);
      const all = global.value.plan.tasks;
      const dsTasks = all.filter((t) => t.subjectId === DS.id);
      assert.ok(dsTasks.length > 0, "DS has tasks after the quiz");

      const subj = await getMyStudyPlanWithProgress(ctx(alice), { subjectId: DS.id, moduleId: null });
      assert.ok(subj.ok);
      assert.deepEqual(subj.value.plan.tasks.map((t) => t.id), dsTasks.map((t) => t.id), "subject scope = exactly the global plan's DS tasks, same order");
      assert.ok(subj.value.plan.tasks.every((t) => t.subjectId === DS.id), "no unrelated subject leaks");
      assert.equal(subj.value.startHere?.id, dsTasks[0].id, "scoped Start Here is the first DS task, not the global one");

      const mod = await getMyStudyPlanWithProgress(ctx(alice), { subjectId: DS.id, moduleId: DS.modules[0].id });
      assert.ok(mod.ok);
      assert.ok(mod.value.plan.tasks.length > 0);
      assert.ok(mod.value.plan.tasks.every((t) => t.subjectId === DS.id && (t.moduleId === null || t.moduleId === DS.modules[0].id)), "module scope: that module + subject-level tasks only");
      assert.deepEqual(mod.value.plan.tasks.map((t) => t.id), scopePlanTasks(all, { subjectId: DS.id, moduleId: DS.modules[0].id }).map((t) => t.id), "pure filter of the generated plan — nothing invented");
      const otherModule = await getMyStudyPlanWithProgress(ctx(alice), { subjectId: DS.id, moduleId: DS.modules[1].id });
      assert.ok(otherModule.ok);
      assert.ok(otherModule.value.plan.tasks.every((t) => t.moduleId !== DS.modules[0].id), "module 1 tasks never appear under module 2");

      // completing from the scoped view = the same record the global view reads
      const target = mod.value.startHere!;
      const c = await completeStudyTaskForUser(ctx(alice), target.id);
      assert.ok(c.ok && c.done);
      const globalAfter = await getMyStudyPlanWithProgress(ctx(alice));
      assert.ok(globalAfter.ok);
      assert.ok(globalAfter.value.completedTaskIds.includes(target.id), "global view shows the scoped completion");
      const modAfter = await getMyStudyPlanWithProgress(ctx(alice), { subjectId: DS.id, moduleId: DS.modules[0].id });
      assert.ok(modAfter.ok);
      assert.ok(modAfter.value.completedTaskIds.includes(target.id));
      assert.notEqual(modAfter.value.startHere?.id, target.id, "scoped Start Here advanced");
      const { count } = await alice.db.from("study_progress").select("id", { count: "exact", head: true }).eq("task_key", target.id);
      assert.equal(count, 1, "one completion record, no scoped duplicate");

      // scope with no tasks → empty list, no fallback invented
      const none = await getMyStudyPlanWithProgress(ctx(alice), { subjectId: OS.id, moduleId: OS.modules[0].id });
      assert.ok(none.ok);
      assert.equal(none.value.plan.tasks.filter((t) => t.subjectId !== OS.id).length, 0);
      if (none.value.plan.tasks.length === 0) {
        assert.equal(none.value.startHere, null);
        assert.equal(none.value.allDoneFallback, null, "empty scope is not 'all done'");
      }
      // performance untouched by scoping/completion
      const p = await getStudentPerformanceAnalytics({ db: alice.db, user: { id: alice.id }, profile: alice.profile });
      assert.ok(p.ok && p.analytics.overview.totalQuizAttempts === 1);
    });
    it("bob's scoped plan never contains alice's context and completion is bounded by RLS", async () => {
      const b = await getMyStudyPlanWithProgress(ctx(bob), { subjectId: DS.id, moduleId: DS.modules[0].id });
      assert.ok(b.ok);
      assert.equal(b.value.completedTaskIds.length, 0);
      const { count } = await bob.db.from("study_progress").select("id", { count: "exact", head: true });
      assert.equal(count, 0);
    });
  });

  describe("E. Progress hrefs carry context only when it resolves", () => {
    it("quiz item → result page + exam-prep context; task item → contextual route; nothing guessed", async () => {
      const r = await getMyStudyProgress(ctx(alice), "all");
      assert.ok(r.ok);
      const items = r.overview.days.flatMap((d) => d.items);
      const quiz = items.find((i) => i.kind !== "study_task_completed")!;
      assert.match(quiz.href, /^\/quiz\/result\//);
      assert.equal(quiz.contextHref, `/exam-prep?subject=${DS.id}&module=${DS.modules[0].id}`);
      const task = items.find((i) => i.kind === "study_task_completed")!;
      assert.equal(task.contextHref, `/exam-prep?subject=${DS.id}${task.moduleId ? `&module=${task.moduleId}` : ""}`);
      assert.match(task.href, new RegExp(`subject=${DS.id}`), "task CTA carries its recorded subject");
      for (const i of items) assert.doesNotMatch(i.href + (i.contextHref ?? ""), /undefined|null|=&/);
      assert.ok(!JSON.stringify(r.overview).includes(alice.id), "no user id in the DTO");
    });
  });

  describe("F. quiz page resolution (same helper the page uses)", () => {
    it("practice/exam preselection: valid, cross-subject module, forged, other semester", async () => {
      const tree = (await listSubjectsWithModules(alice.db, { semesterId: sem3.id })).filter((s) => s.is_active);
      const opts = toSubjectOptions(tree);
      assert.equal(academicContextFromParams({ mode: "exam", subject: DS.id, module: DS.modules[1].id }, opts).module?.id, DS.modules[1].id);
      const cross = academicContextFromParams({ subject: DS.id, module: OS.modules[0].id }, opts);
      assert.equal(cross.subject?.id, DS.id);
      assert.equal(cross.module, null);
      assert.equal(academicContextFromParams({ subject: FORGED }, opts).subject, null);
      assert.equal(academicContextFromParams({ subject: otherSemSubject.id, module: otherSemSubject.module_id }, opts).subject, null);
    });
  });
});
