/**
 * Profile & account settings (Phase 10) against the REAL migrations via the
 * mock Supabase (PGlite + RLS). Alice and Bob; Alice must never touch Bob.
 * Password changes use an injected auth adapter that records calls, so no
 * password ever leaves the test and the exact mechanism is asserted.
 */
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { after, before, beforeEach, describe, it } from "node:test";

import { createClient as createSupabase, type SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/types/database";

process.env.NEXT_PUBLIC_SUPABASE_URL = "http://127.0.0.1:54321";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon";

const SB = process.env.NEXT_PUBLIC_SUPABASE_URL;
type Db = SupabaseClient<Database>;

async function signUp(email: string): Promise<{ id: string; email: string; db: Db }> {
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
  return { id: s.user.id, email, db };
}

import { changePasswordForUser, updateAcademicsForUser, updateNameForUser, type PasswordAuthOps } from "../settings";
import { changePasswordSchema, fullNameSchema, updateAcademicsSchema } from "../schemas";
import { getProfile, getProfileWithAcademics } from "@/lib/data/profiles";
import { countGeneratedAnswers } from "@/lib/data/answers";
import { countSavedAnswers } from "@/lib/data/saved-answers";

type U = Awaited<ReturnType<typeof signUp>>;
let alice: U, bob: U;
type Sem = { id: string; scheme_id: string; branch_id: string; number: number };
let sems: Sem[];
let sem3: Sem; // alice's starting point
let otherPair: Sem; // same scheme? different branch — a semester alice can legitimately move to
let subj: { id: string }, mod: { id: string };

async function setAcademics(u: U, s: Sem) {
  const { error } = await u.db
    .from("profiles")
    .update({ scheme_id: s.scheme_id, branch_id: s.branch_id, semester_id: s.id, onboarding_completed: true })
    .eq("id", u.id);
  assert.ifError(error);
}
const ctx = (u: U) => ({ user: { id: u.id, email: u.email }, db: u.db });

describe("Profile settings (real migrations, two users)", () => {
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
    alice = await signUp("alice@settings.test");
    bob = await signUp("bob@settings.test");
    const { data } = await alice.db.from("semesters").select("id, scheme_id, branch_id, number").order("number");
    sems = data!;
    sem3 = sems.find((s) => s.number === 3)!;
    otherPair = sems.find((s) => s.branch_id !== sem3.branch_id || s.scheme_id !== sem3.scheme_id) ?? sems.find((s) => s.id !== sem3.id)!;
    await setAcademics(alice, sem3);
    await setAcademics(bob, sem3);
    const { data: subs } = await alice.db.from("subjects").select("id").eq("semester_id", sem3.id).limit(1);
    subj = subs![0];
    const { data: mods } = await alice.db.from("modules").select("id").eq("subject_id", subj.id).limit(1);
    mod = mods![0];
  });

  beforeEach(async () => {
    await setAcademics(alice, sem3);
    await alice.db.from("profiles").update({ full_name: "Alice Original" }).eq("id", alice.id);
    await bob.db.from("profiles").update({ full_name: "Bob Original" }).eq("id", bob.id);
  });

  // --- loading -------------------------------------------------------------
  describe("profile loading", () => {
    it("loads own profile with human-readable academic names", async () => {
      const p = await getProfileWithAcademics(alice.db, alice.id);
      assert.ok(p);
      assert.equal(p!.full_name, "Alice Original");
      assert.ok(p!.academic?.scheme?.name);
      assert.ok(p!.academic?.branch?.name);
      assert.equal(p!.academic?.semester?.number, 3);
    });
    it("another user's profile / unknown id resolve to null (RLS), not an error", async () => {
      assert.equal(await getProfileWithAcademics(alice.db, bob.id), null);
      assert.equal(await getProfile(alice.db, "11111111-1111-4111-8111-111111111111"), null);
    });
  });

  // --- name ----------------------------------------------------------------
  describe("name update", () => {
    it("normalises whitespace and persists", async () => {
      const r = await updateNameForUser(ctx(alice), { fullName: "   Meer     Hyder Ali   " });
      assert.ok(r.ok, JSON.stringify(r));
      if (r.ok) assert.equal(r.profile.full_name, "Meer Hyder Ali");
      assert.equal((await getProfile(alice.db, alice.id))!.full_name, "Meer Hyder Ali");
    });
    it("rejects empty / whitespace / wrong type / too long with field errors", async () => {
      for (const bad of [{ fullName: "" }, { fullName: "    " }, { fullName: 42 }, {}, { fullName: "x".repeat(101) }, { fullName: "A" }]) {
        const r = await updateNameForUser(ctx(alice), bad);
        assert.equal(r.ok, false, JSON.stringify(bad));
        if (!r.ok) assert.ok(r.fieldErrors?.fullName, JSON.stringify(bad));
      }
      assert.equal((await getProfile(alice.db, alice.id))!.full_name, "Alice Original");
    });
    it("schema: signup-consistent bounds (2–100) after normalisation", () => {
      assert.equal(fullNameSchema.parse("  a   b  "), "a b");
      assert.ok(!fullNameSchema.safeParse(" a ").success);
    });
    it("alice's update never touches bob (RLS)", async () => {
      // even a direct attempt with bob's id in the filter is a no-op
      const { data } = await alice.db.from("profiles").update({ full_name: "Hacked" }).eq("id", bob.id).select("id");
      assert.equal(data?.length, 0);
      await updateNameForUser(ctx(alice), { fullName: "Alice Renamed" });
      assert.equal((await getProfile(bob.db, bob.id))!.full_name, "Bob Original");
    });
  });

  // --- academics -----------------------------------------------------------
  describe("academic update", () => {
    it("valid combination succeeds and only academic columns change", async () => {
      const before = await getProfile(alice.db, alice.id);
      const r = await updateAcademicsForUser(ctx(alice), { schemeId: otherPair.scheme_id, branchId: otherPair.branch_id, semesterId: otherPair.id });
      assert.ok(r.ok, JSON.stringify(r));
      const after = (await getProfile(alice.db, alice.id))!;
      assert.equal(after.semester_id, otherPair.id);
      assert.equal(after.branch_id, otherPair.branch_id);
      assert.equal(after.scheme_id, otherPair.scheme_id);
      assert.equal(after.full_name, before!.full_name);
      assert.equal(after.onboarding_completed, true);
      assert.equal(after.email, before!.email);
    });
    it("rejects invalid ids, foreign uuids, and semester/scheme/branch mismatches", async () => {
      const fake = "11111111-1111-4111-8111-111111111111";
      const cases: [Record<string, unknown>, string][] = [
        [{ schemeId: "nope", branchId: sem3.branch_id, semesterId: sem3.id }, "schemeId"],
        [{ schemeId: sem3.scheme_id, branchId: 12, semesterId: sem3.id }, "branchId"],
        [{ schemeId: sem3.scheme_id, branchId: sem3.branch_id }, "semesterId"],
        [{ schemeId: fake, branchId: sem3.branch_id, semesterId: sem3.id }, "schemeId"],
        [{ schemeId: sem3.scheme_id, branchId: fake, semesterId: sem3.id }, "branchId"],
        [{ schemeId: sem3.scheme_id, branchId: sem3.branch_id, semesterId: fake }, "semesterId"],
      ];
      // semester from another (scheme, branch) pair
      if (otherPair.branch_id !== sem3.branch_id || otherPair.scheme_id !== sem3.scheme_id) {
        cases.push([{ schemeId: sem3.scheme_id, branchId: sem3.branch_id, semesterId: otherPair.id }, "semesterId"]);
      }
      for (const [input, field] of cases) {
        const r = await updateAcademicsForUser(ctx(alice), input);
        assert.equal(r.ok, false, JSON.stringify(input));
        if (!r.ok) assert.ok(r.fieldErrors?.[field as "schemeId"], `${JSON.stringify(input)} → ${JSON.stringify(r)}`);
      }
      assert.equal((await getProfile(alice.db, alice.id))!.semester_id, sem3.id);
    });
    it("does not delete or modify existing answers, quizzes or bookmarks", async () => {
      const { data: ans } = await alice.db
        .from("generated_answers")
        .insert({ user_id: alice.id, subject_id: subj.id, module_id: mod.id, question: "Kept after semester change?", answer: "Yes.", marks: 5, mode: "exam" })
        .select("id")
        .single();
      await alice.db.from("saved_answers").insert({ user_id: alice.id, generated_answer_id: ans!.id });
      const { data: quiz } = await alice.db
        .from("quizzes")
        .insert({ user_id: alice.id, subject_id: subj.id, module_id: mod.id, difficulty: "easy", question_count: 5, quiz_data: { questions: [] } })
        .select("id")
        .single();
      const a0 = await countGeneratedAnswers(alice.db, alice.id);
      const s0 = await countSavedAnswers(alice.db, alice.id);

      const r = await updateAcademicsForUser(ctx(alice), { schemeId: otherPair.scheme_id, branchId: otherPair.branch_id, semesterId: otherPair.id });
      assert.ok(r.ok);

      assert.equal(await countGeneratedAnswers(alice.db, alice.id), a0);
      assert.equal(await countSavedAnswers(alice.db, alice.id), s0);
      const { data: keptAns } = await alice.db.from("generated_answers").select("subject_id, module_id, question").eq("id", ans!.id).single();
      assert.equal(keptAns?.subject_id, subj.id); // historical reference unchanged
      assert.equal(keptAns?.module_id, mod.id);
      const { data: keptQuiz } = await alice.db.from("quizzes").select("subject_id").eq("id", quiz!.id).single();
      assert.equal(keptQuiz?.subject_id, subj.id);
    });
    it("alice cannot change bob's academics", async () => {
      const { data } = await alice.db.from("profiles").update({ semester_id: otherPair.id, branch_id: otherPair.branch_id, scheme_id: otherPair.scheme_id }).eq("id", bob.id).select("id");
      assert.equal(data?.length, 0);
      await updateAcademicsForUser(ctx(alice), { schemeId: otherPair.scheme_id, branchId: otherPair.branch_id, semesterId: otherPair.id });
      const b = (await getProfile(bob.db, bob.id))!;
      assert.equal(b.semester_id, sem3.id);
      assert.equal(b.branch_id, sem3.branch_id);
      assert.equal(b.scheme_id, sem3.scheme_id);
    });
    it("schema shape", () => {
      assert.ok(!updateAcademicsSchema.safeParse({ schemeId: sem3.scheme_id, branchId: sem3.branch_id, semesterId: "x" }).success);
    });
  });

  // --- password ------------------------------------------------------------
  describe("password change", () => {
    type Call = { kind: "signIn"; email: string } | { kind: "update" };
    function adapter(o: { signIn?: unknown; update?: unknown } = {}) {
      const calls: Call[] = [];
      const seen: string[] = [];
      const ops: PasswordAuthOps = {
        async signInWithPassword({ email, password }) {
          calls.push({ kind: "signIn", email });
          seen.push(password);
          return { error: o.signIn ?? null };
        },
        async updatePassword(password) {
          calls.push({ kind: "update" });
          seen.push(password);
          return { error: o.update ?? null };
        },
      };
      return { ops, calls, seen };
    }
    const user = { user: { email: "alice@settings.test" } };
    const good = { currentPassword: "oldpass123", newPassword: "newpass456", confirmNewPassword: "newpass456" };

    it("re-authenticates with the current password, then calls updateUser — in that order", async () => {
      const a = adapter();
      const r = await changePasswordForUser(user, a.ops, good);
      assert.deepEqual(r, { ok: true });
      assert.deepEqual(a.calls, [{ kind: "signIn", email: "alice@settings.test" }, { kind: "update" }]);
      assert.deepEqual(a.seen, ["oldpass123", "newpass456"]);
    });
    it("wrong current password → field error, new password never sent", async () => {
      const a = adapter({ signIn: { code: "invalid_credentials", status: 400, message: "Invalid login credentials" } });
      const r = await changePasswordForUser(user, a.ops, good);
      assert.equal(r.ok, false);
      if (!r.ok) assert.equal(r.fieldErrors?.currentPassword, "Incorrect current password.");
      assert.deepEqual(a.calls.map((c) => c.kind), ["signIn"]);
      assert.ok(!a.seen.includes("newpass456"));
    });
    it("validation: policy (8–72), confirmation match, must differ, all required — no auth calls", async () => {
      const a = adapter();
      const bad = [
        { ...good, newPassword: "short", confirmNewPassword: "short" },
        { ...good, confirmNewPassword: "different1" },
        { currentPassword: "same12345", newPassword: "same12345", confirmNewPassword: "same12345" },
        { newPassword: "newpass456", confirmNewPassword: "newpass456" },
        { ...good, newPassword: "x".repeat(73), confirmNewPassword: "x".repeat(73) },
      ];
      for (const input of bad) {
        const r = await changePasswordForUser(user, a.ops, input);
        assert.equal(r.ok, false, JSON.stringify(input));
        if (!r.ok) assert.ok(r.fieldErrors && Object.keys(r.fieldErrors).length > 0);
      }
      assert.equal(a.calls.length, 0);
      assert.ok(changePasswordSchema.safeParse(good).success);
    });
    it("provider failures map to safe messages; nothing sensitive in results", async () => {
      for (const [update, expectField, expectMsg] of [
        [{ code: "weak_password", message: "Password should be at least 6 characters" }, "newPassword", undefined],
        [{ code: "same_password", message: "New password should be different from the old password." }, "newPassword", undefined],
        [{ code: "reauthentication_needed", message: "Reauthentication needed" }, undefined, /sign out and sign in again/],
        [{ code: "unexpected_failure", message: "pq: SUPER SECRET internal detail" }, undefined, /Unable to update password/],
      ] as const) {
        const a = adapter({ update });
        const r = await changePasswordForUser(user, a.ops, good);
        assert.equal(r.ok, false);
        if (!r.ok) {
          if (expectField) assert.ok(r.fieldErrors?.[expectField]);
          if (expectMsg) assert.match(r.message ?? "", expectMsg);
          const dump = JSON.stringify(r);
          assert.ok(!dump.includes("oldpass123") && !dump.includes("newpass456") && !dump.includes("SECRET"), dump);
        }
      }
    });
    it("no email on the session → safe failure, no auth calls", async () => {
      const a = adapter();
      const r = await changePasswordForUser({ user: { email: null } }, a.ops, good);
      assert.equal(r.ok, false);
      assert.equal(a.calls.length, 0);
    });
  });
});
