/**
 * Answer library (Phase 9) against the REAL migrations via the mock
 * Supabase (PGlite + RLS). Two users: alice owns answers, bob must see none.
 */
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { after, before, describe, it } from "node:test";

import { createClient as createSupabase, type SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/types/database";

process.env.NEXT_PUBLIC_SUPABASE_URL = "http://127.0.0.1:54321";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon";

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

import { deleteAnswerForUser, loadAnswerDetail, loadAnswerLibrary } from "../library";
import { answerLibraryQuery, hasActiveFilters, parseAnswerLibraryParams } from "../library-schemas";
import { toggleSavedAnswer } from "../generate";
import { countGeneratedAnswers, listRecentAnswers } from "@/lib/data/answers";
import { countSavedAnswers } from "@/lib/data/saved-answers";

type Profile = Database["public"]["Tables"]["profiles"]["Row"];
type U = { id: string; db: Db; profile: Profile };

let alice: U;
let bob: U;
let sem3: { id: string; scheme_id: string; branch_id: string };
let subjA: { id: string; name: string };
let subjB: { id: string; name: string };
let modA1: string, modA2: string, modB1: string;
const ids: string[] = []; // alice's answers, insertion order

async function onboard(u: { id: string; db: Db }): Promise<U> {
  const { error } = await u.db
    .from("profiles")
    .update({ scheme_id: sem3.scheme_id, branch_id: sem3.branch_id, semester_id: sem3.id, onboarding_completed: true })
    .eq("id", u.id);
  assert.ifError(error);
  const { data } = await u.db.from("profiles").select("*").eq("id", u.id).single();
  return { ...u, profile: data! };
}

async function insertAnswer(u: U, o: { subject: string; module: string; question: string; marks: 2 | 5 | 10 | null; mode: "exam" | "learn"; created_at?: string }) {
  const { data, error } = await u.db
    .from("generated_answers")
    .insert({
      user_id: u.id,
      subject_id: o.subject,
      module_id: o.module,
      question: o.question,
      answer: `## Answer\n\nBody for: ${o.question}`,
      marks: o.marks,
      mode: o.mode,
      ...(o.created_at ? { created_at: o.created_at } : {}),
    })
    .select("id")
    .single();
  assert.ifError(error);
  return data!.id as string;
}

const ctx = (u: U) => ({ user: { id: u.id }, profile: u.profile, db: u.db });
const P = (raw: Record<string, string | undefined> = {}) => parseAnswerLibraryParams(raw);

describe("Answer library (real migrations, two users)", () => {
  let mock: ChildProcess;
  before(async () => {
    mock = spawn("node", ["supabase/tests/mock-supabase.mjs"], { stdio: ["ignore", "pipe", "inherit"] });
    if (process.env.MOCK_DEBUG) mock.stdout!.on("data", (d: Buffer) => process.stderr.write(d));
    await new Promise<void>((resolve, reject) => {
      mock.stdout!.on("data", (d: Buffer) => d.toString().includes("mock supabase on") && resolve());
      mock.on("exit", (c) => reject(new Error(`mock exited ${c}`)));
      setTimeout(() => reject(new Error("mock supabase did not start")), 20_000);
    });
  });
  after(() => mock?.kill());

  before(async () => {
    const a = await signUp("alice@library.test");
    const b = await signUp("bob@library.test");
    const { data: sems } = await a.db.from("semesters").select("id, scheme_id, branch_id, number").order("number");
    sem3 = sems!.find((s) => s.number === 3)!;
    alice = await onboard(a);
    bob = await onboard(b);
    const { data: subs } = await alice.db.from("subjects").select("id, name").eq("semester_id", sem3.id).order("name");
    [subjA, subjB] = subs!;
    const { data: ma } = await alice.db.from("modules").select("id").eq("subject_id", subjA.id).order("number");
    [modA1, modA2] = ma!.map((m) => m.id);
    const { data: mb } = await alice.db.from("modules").select("id").eq("subject_id", subjB.id).order("number");
    modB1 = mb![0].id;

    // 12 answers for alice, deterministic timestamps (oldest first)
    const t0 = Date.parse("2026-09-01T00:00:00Z");
    const specs = [
      { subject: subjA.id, module: modA1, question: "Explain Schrödinger's time independent wave equation.", marks: 10 as const, mode: "exam" as const },
      { subject: subjA.id, module: modA1, question: "Define wave function normalisation.", marks: 2 as const, mode: "exam" as const },
      { subject: subjA.id, module: modA2, question: "What is a WAVE packet?", marks: null, mode: "learn" as const },
      { subject: subjB.id, module: modB1, question: "Explain stack overflow in recursion.", marks: 5 as const, mode: "exam" as const },
      { subject: subjB.id, module: modB1, question: "Describe queue operations.", marks: null, mode: "learn" as const },
    ];
    for (let i = 0; i < 12; i++) {
      const sp = specs[i % specs.length];
      ids.push(await insertAnswer(alice, { ...sp, question: i < specs.length ? sp.question : `${sp.question} (copy ${i})`, created_at: new Date(t0 + i * 60_000).toISOString() }));
    }
    // bob has one answer of his own
    await insertAnswer(bob, { subject: subjA.id, module: modA1, question: "Bob's private question about waves", marks: 5, mode: "exam" });
  });

  const newest = () => [...ids].reverse();

  describe("URL params", () => {
    it("validates and falls back safely", () => {
      const p = P({ q: "  wave  ", subject: "not-a-uuid", marks: "7", mode: "hard", page: "-3" });
      assert.equal(p.q, "wave");
      assert.equal(p.subject, undefined);
      assert.equal(p.marks, undefined);
      assert.equal(p.mode, undefined);
      assert.equal(p.page, undefined);
      assert.equal(P({ marks: "10", mode: "learn", page: "2" }).marks, 10);
      assert.equal(P({ q: "x".repeat(500) }).q, undefined); // too long → dropped, not crash
      assert.equal(P({ q: "" }).q, undefined);
      assert.equal(hasActiveFilters(P({})), false);
      assert.equal(hasActiveFilters(P({ q: "a" })), true);
      assert.equal(answerLibraryQuery(P({ q: "wave", page: "1" })), "?q=wave");
      assert.equal(answerLibraryQuery(P({ mode: "exam", page: "3" })), "?mode=exam&page=3");
    });
    it("11E: saved param — only 'true'/'1' enable the Saved view; it round-trips and is not an 'active filter'", () => {
      assert.equal(P({ saved: "true" }).saved, true);
      assert.equal(P({ saved: "1" }).saved, true);
      assert.equal(P({ saved: "false" }).saved, undefined);
      assert.equal(P({ saved: "yes" }).saved, undefined);
      assert.equal(P({}).saved, undefined);
      assert.equal(answerLibraryQuery(P({ saved: "true", q: "wave" })), "?saved=true&q=wave");
      assert.equal(hasActiveFilters(P({ saved: "true" })), false, "the tab itself is not a filter to clear");
    });
  });

  describe("navigation (11E)", () => {
    it("Saved is gone from primary navigation and dashboard quick actions; Answers remains; /saved is a redirect", async () => {
      // lucide icons cannot load under the react-server test condition, so inspect the source of truth directly.
      const { readFile } = await import("node:fs/promises");
      const nav = await readFile("src/components/layout/nav-links.ts", "utf8");
      assert.match(nav, /href: "\/answers"/);
      assert.doesNotMatch(nav, /href: "\/saved"/);
      const quick = await readFile("src/components/dashboard/quick-actions.tsx", "utf8");
      assert.match(quick, /href: "\/answers"/);
      assert.doesNotMatch(quick, /"\/saved"/);
      const redirect = await readFile("src/app/(protected)/(app)/saved/page.tsx", "utf8");
      assert.match(redirect, /permanentRedirect\(`\/answers\?/);
      assert.match(redirect, /sp\.set\("saved", "true"\)/);
      const tabs = await readFile("src/components/answers/answer-tabs.tsx", "utf8");
      assert.match(tabs, /aria-current=\{t\.active \? "page" : undefined\}/, "active tab is announced, not colour-only");
      assert.match(tabs, /aria-label="Answer views"/);
    });
  });

  describe("history list", () => {
    it("alice sees only her answers, newest first, paginated, no bodies", async () => {
      const v = await loadAnswerLibrary(ctx(alice), P({}));
      assert.equal(v.page.total, 12);
      assert.equal(v.page.items.length, 10);
      assert.deepEqual(v.page.items.map((i) => i.id), newest().slice(0, 10));
      assert.equal(v.isEmptyLibrary, false);
      for (const it of v.page.items) {
        assert.ok(!("answer" in it), "list rows must not carry the body");
        assert.ok(it.subject?.name);
        assert.ok(it.module?.number);
        assert.equal(it.saved_at, null);
      }
      const p2 = await loadAnswerLibrary(ctx(alice), P({ page: "2" }));
      assert.deepEqual(p2.page.items.map((i) => i.id), newest().slice(10));
      const p9 = await loadAnswerLibrary(ctx(alice), P({ page: "9" }));
      assert.equal(p9.page.items.length, 0);
      assert.equal(p9.page.total, 12);
      assert.equal(p9.isEmptyLibrary, false);
    });
    it("bob sees only his own; a fresh user gets the empty-library state", async () => {
      const v = await loadAnswerLibrary(ctx(bob), P({}));
      assert.equal(v.page.total, 1);
      assert.match(v.page.items[0].question, /Bob's/);
      const carol = await onboard(await signUp("carol@library.test"));
      const e = await loadAnswerLibrary(ctx(carol), P({}));
      assert.equal(e.page.total, 0);
      assert.equal(e.isEmptyLibrary, true);
    });
    it("filter subjects come from the user's semester", async () => {
      const v = await loadAnswerLibrary(ctx(alice), P({}));
      assert.ok(v.subjects.some((s) => s.id === subjA.id));
      assert.equal(v.modules.length, 0);
    });
  });

  describe("search", () => {
    it("question search is case-insensitive, trimmed, literal", async () => {
      const a = await loadAnswerLibrary(ctx(alice), P({ q: "WAVE" }));
      const b = await loadAnswerLibrary(ctx(alice), P({ q: "  wave " }));
      assert.ok(a.page.total >= 3);
      assert.equal(a.page.total, b.page.total);
      assert.ok(a.page.items.every((i) => /wave/i.test(i.question)));
      assert.ok(!a.page.items.some((i) => /Bob's/.test(i.question)));
      const pct = await loadAnswerLibrary(ctx(alice), P({ q: "%" }));
      assert.equal(pct.page.total, 0); // wildcard escaped
      assert.equal(pct.isEmptyLibrary, false); // "no matches", not "no answers"
    });
    it("empty search = normal results", async () => {
      const v = await loadAnswerLibrary(ctx(alice), P({ q: "   " }));
      assert.equal(v.page.total, 12);
    });
  });

  describe("filters", () => {
    it("subject / module / marks / mode individually and combined", async () => {
      const bySubj = await loadAnswerLibrary(ctx(alice), P({ subject: subjA.id }));
      assert.ok(bySubj.page.total > 0 && bySubj.page.items.every((i) => i.subject?.id === subjA.id));
      assert.ok(bySubj.modules.length >= 2);
      const byMod = await loadAnswerLibrary(ctx(alice), P({ subject: subjA.id, module: modA2 }));
      assert.ok(byMod.page.total > 0 && byMod.page.items.every((i) => i.module?.id === modA2));
      const byMarks = await loadAnswerLibrary(ctx(alice), P({ marks: "10" }));
      assert.ok(byMarks.page.total > 0 && byMarks.page.items.every((i) => i.marks === 10));
      const byMode = await loadAnswerLibrary(ctx(alice), P({ mode: "learn" }));
      assert.ok(byMode.page.total > 0 && byMode.page.items.every((i) => i.mode === "learn"));
      const combo = await loadAnswerLibrary(ctx(alice), P({ q: "wave", subject: subjA.id, module: modA1, marks: "10", mode: "exam" }));
      assert.ok(combo.page.total > 0);
      assert.ok(combo.page.items.every((i) => i.module?.id === modA1 && i.marks === 10 && i.mode === "exam" && /wave/i.test(i.question)));
    });
    it("module not in selected subject is dropped; foreign subject is ignored", async () => {
      const v = await loadAnswerLibrary(ctx(alice), P({ subject: subjB.id, module: modA1 }));
      assert.equal(v.applied.module, undefined);
      assert.ok(v.page.items.every((i) => i.subject?.id === subjB.id));
      const { data: other } = await alice.db.from("subjects").select("id").neq("semester_id", sem3.id).limit(1);
      const w = await loadAnswerLibrary(ctx(alice), P({ subject: other![0].id }));
      assert.equal(w.applied.subject, undefined);
      assert.equal(w.page.total, 12);
    });
  });

  describe("detail", () => {
    it("owner gets the full body; bob and unknown ids get null", async () => {
      const d = await loadAnswerDetail(ctx(alice), ids[0]);
      assert.ok(d);
      assert.match(d!.answer, /## Answer/);
      assert.equal(d!.subject?.id, subjA.id);
      assert.equal(d!.saved_at, null);
      assert.equal(await loadAnswerDetail(ctx(bob), ids[0]), null);
      assert.equal(await loadAnswerDetail(ctx(alice), "11111111-1111-4111-8111-111111111111"), null);
      assert.equal(await loadAnswerDetail(ctx(alice), "garbage"), null);
    });
  });

  describe("saved answers", () => {
    it("save → listed in /saved with saved_at; duplicate save idempotent; unsave keeps the answer", async () => {
      const s0 = await countSavedAnswers(alice.db, alice.id);
      assert.deepEqual(await toggleSavedAnswer(ctx(alice), { generatedAnswerId: ids[0], saved: true }), { ok: true, saved: true });
      assert.deepEqual(await toggleSavedAnswer(ctx(alice), { generatedAnswerId: ids[0], saved: true }), { ok: true, saved: true });
      assert.equal(await countSavedAnswers(alice.db, alice.id), s0 + 1);

      const detail = await loadAnswerDetail(ctx(alice), ids[0]);
      assert.ok(detail?.saved_at);
      const hist = await loadAnswerLibrary(ctx(alice), P({ page: "2" }));
      assert.ok(hist.page.items.find((i) => i.id === ids[0])?.saved_at);

      const saved = await loadAnswerLibrary(ctx(alice), P({}), { savedOnly: true });
      assert.equal(saved.page.total, 1);
      assert.equal(saved.page.items[0].id, ids[0]);
      assert.equal(saved.isEmptyLibrary, false);
      // filters + search work on /saved too
      assert.equal((await loadAnswerLibrary(ctx(alice), P({ q: "schrödinger" }), { savedOnly: true })).page.total, 1);
      assert.equal((await loadAnswerLibrary(ctx(alice), P({ mode: "learn" }), { savedOnly: true })).page.total, 0);
      assert.equal((await loadAnswerLibrary(ctx(alice), P({ mode: "learn" }), { savedOnly: true })).isEmptyLibrary, false);

      assert.deepEqual(await toggleSavedAnswer(ctx(alice), { generatedAnswerId: ids[0], saved: false }), { ok: true, saved: false });
      assert.equal(await countSavedAnswers(alice.db, alice.id), s0);
      assert.ok(await loadAnswerDetail(ctx(alice), ids[0]), "unsave must not delete the answer");
      const none = await loadAnswerLibrary(ctx(alice), P({}), { savedOnly: true });
      assert.equal(none.page.total, 0);
      assert.equal(none.isEmptyLibrary, true);
    });
    it("11E: Saved view via ?saved=true — pre-existing bookmarks appear; composes with subject/module/search; unsave updates; unsaved idempotent", async () => {
      // "Existing data": a bookmark inserted directly (as earlier releases did), not through the toggle.
      const { error } = await alice.db.from("saved_answers").insert({ user_id: alice.id, generated_answer_id: ids[3] });
      assert.ifError(error);
      await toggleSavedAnswer(ctx(alice), { generatedAnswerId: ids[0], saved: true });

      const savedView = await loadAnswerLibrary(ctx(alice), P({ saved: "true" }));
      assert.equal(savedView.applied.saved, true);
      assert.deepEqual(savedView.page.items.map((i) => i.id).sort(), [ids[0], ids[3]].sort(), "legacy + new bookmark both listed");
      assert.ok(savedView.page.items.every((i) => i.saved_at), "saved view only returns saved rows");
      const all = await loadAnswerLibrary(ctx(alice), P({}));
      assert.equal(all.applied.saved, undefined);
      assert.ok(all.page.total > savedView.page.total, "All view includes unsaved rows too");

      // Saved + subject / module / search compose.
      assert.equal((await loadAnswerLibrary(ctx(alice), P({ saved: "true", subject: subjA.id }))).page.total, 1);
      assert.equal((await loadAnswerLibrary(ctx(alice), P({ saved: "true", subject: subjB.id }))).page.total, 1);
      assert.equal((await loadAnswerLibrary(ctx(alice), P({ saved: "true", subject: subjA.id, module: modA1 }))).page.total, 1);
      assert.equal((await loadAnswerLibrary(ctx(alice), P({ saved: "true", subject: subjA.id, module: modA2 }))).page.total, 0);
      assert.equal((await loadAnswerLibrary(ctx(alice), P({ saved: "true", q: "recursion" }))).page.total, 1);
      assert.equal((await loadAnswerLibrary(ctx(alice), P({ saved: "true", q: "recursion", subject: subjA.id }))).page.total, 0, "composed to empty, not an error");
      const filteredEmpty = await loadAnswerLibrary(ctx(alice), P({ saved: "true", q: "zzz-nothing" }));
      assert.equal(filteredEmpty.isEmptyLibrary, false, "filtered-empty ≠ no saved answers");

      // Unsave from the Saved view; unsaving again is a safe no-op.
      assert.deepEqual(await toggleSavedAnswer(ctx(alice), { generatedAnswerId: ids[3], saved: false }), { ok: true, saved: false });
      assert.deepEqual(await toggleSavedAnswer(ctx(alice), { generatedAnswerId: ids[3], saved: false }), { ok: true, saved: false });
      assert.deepEqual((await loadAnswerLibrary(ctx(alice), P({ saved: "true" }))).page.items.map((i) => i.id), [ids[0]]);
      await toggleSavedAnswer(ctx(alice), { generatedAnswerId: ids[0], saved: false });
      assert.equal((await loadAnswerLibrary(ctx(alice), P({ saved: "true" }))).isEmptyLibrary, true, "Saved empty state");
    });
    it("bob cannot save alice's answer by id, nor read her saved rows", async () => {
      const r = await toggleSavedAnswer(ctx(bob), { generatedAnswerId: ids[1], saved: true });
      assert.equal(r.ok, false);
      assert.match((r as { message: string }).message, /saved status/);
      const { data } = await bob.db.from("saved_answers").select("id").eq("generated_answer_id", ids[1]);
      assert.equal(data?.length, 0);
      await toggleSavedAnswer(ctx(alice), { generatedAnswerId: ids[1], saved: true });
      const { data: spy } = await bob.db.from("saved_answers").select("id");
      assert.equal(spy?.length, 0);
      assert.equal((await loadAnswerLibrary(ctx(bob), P({}), { savedOnly: true })).page.total, 0);
      assert.equal((await loadAnswerLibrary(ctx(bob), P({ saved: "true" }))).page.total, 0);
      // bob cannot unsave alice's bookmark either, and cannot read her answer by id
      assert.equal((await toggleSavedAnswer(ctx(bob), { generatedAnswerId: ids[1], saved: false })).ok, true, "RLS no-op reported generically");
      const { data: still } = await alice.db.from("saved_answers").select("id").eq("generated_answer_id", ids[1]);
      assert.equal(still?.length, 1, "alice's bookmark survives bob's attempt");
      assert.equal(await loadAnswerDetail(ctx(bob), ids[1]), null);
      await toggleSavedAnswer(ctx(alice), { generatedAnswerId: ids[1], saved: false });
    });
  });

  describe("delete", () => {
    it("bob cannot delete alice's answer (no-op, generic failure, no leak)", async () => {
      const r = await deleteAnswerForUser(ctx(bob), ids[2]);
      assert.equal(r.ok, false);
      if (!r.ok) assert.equal(r.message, "We couldn't delete this answer. Please try again.");
      assert.ok(await loadAnswerDetail(ctx(alice), ids[2]));
      assert.equal((await deleteAnswerForUser(ctx(alice), "nope")).ok, false);
      assert.equal((await deleteAnswerForUser(ctx(alice), "11111111-1111-4111-8111-111111111111")).ok, false);
    });
    it("owner delete removes the answer AND its saved row (cascade); counts update", async () => {
      const target = ids[3];
      await toggleSavedAnswer(ctx(alice), { generatedAnswerId: target, saved: true });
      const a0 = await countGeneratedAnswers(alice.db, alice.id);
      const s0 = await countSavedAnswers(alice.db, alice.id);
      assert.deepEqual(await deleteAnswerForUser(ctx(alice), target), { ok: true });
      assert.equal(await loadAnswerDetail(ctx(alice), target), null);
      assert.equal(await countGeneratedAnswers(alice.db, alice.id), a0 - 1);
      assert.equal(await countSavedAnswers(alice.db, alice.id), s0 - 1);
      const { data: orphan } = await alice.db.from("saved_answers").select("id").eq("generated_answer_id", target);
      assert.equal(orphan?.length, 0);
      assert.ok(!(await listRecentAnswers(alice.db, { userId: alice.id, limit: 20 })).some((a) => a.id === target));
      assert.equal((await loadAnswerLibrary(ctx(alice), P({}))).page.total, 11);
    });
  });
});
