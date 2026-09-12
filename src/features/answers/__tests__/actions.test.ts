/**
 * Integration tests for the Ask AI server action against the REAL
 * migrations (PGlite via the mock Supabase server) and the REAL Phase 6
 * runtime with scripted providers. No network, no keys.
 *
 * Runs `supabase/tests/mock-supabase.mjs` on :54321 for the duration.
 */
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { after, before, beforeEach, describe, it } from "node:test";

import {
  createClient as createSupabase,
  type SupabaseClient,
} from "@supabase/supabase-js";

import type { Database } from "@/types/database";

// --- environment must be set before the modules under test are imported ----
process.env.NEXT_PUBLIC_SUPABASE_URL = "http://127.0.0.1:54321";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon";
process.env.AI_PROVIDER = "mock";
process.env.AI_MAX_ANSWERS_PER_DAY = "50";

const SB = process.env.NEXT_PUBLIC_SUPABASE_URL;

type Db = SupabaseClient<Database>;
const admin = () =>
  createSupabase<Database>(SB, "anon", { auth: { persistSession: false } });

async function signUp(
  email: string,
): Promise<{ id: string; db: Db; token: string }> {
  const res = await fetch(`${SB}/auth/v1/signup`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      email,
      password: "password123",
      data: { full_name: "Test " + email },
    }),
  });
  const s = (await res.json()) as {
    access_token: string;
    user: { id: string };
  };
  const db = createSupabase<Database>(SB, "anon", {
    auth: { persistSession: false },
    global: { headers: { authorization: `Bearer ${s.access_token}` } },
  });
  return { id: s.user.id, db, token: s.access_token };
}

// --- system under test (framework-free core with injected context) --------
import {
  generateAnswerForUser,
  listModulesForProfile,
  toggleSavedAnswer,
} from "../generate";
import { getAiConfig } from "@/lib/ai/config";
import { createAiRuntime } from "@/lib/ai/factory";
import {
  AIAuthenticationError,
  AIProviderError,
  AITimeoutError,
} from "@/lib/ai/errors";
import { silentAiLogger } from "@/lib/ai/logger";
import { createMockProvider } from "@/lib/ai/providers/mock";
import type { AIProvider } from "@/lib/ai/types";

type Behaviour = "ok" | "server" | "auth" | "timeout";
let behaviour: Behaviour = "ok";
let providerCalls = 0;
const scripted: AIProvider = {
  name: "gemini",
  model: "scripted",
  async complete(input) {
    providerCalls++;
    if (behaviour === "server")
      throw new AIProviderError("gemini: 503", {
        provider: "gemini",
        status: 503,
      });
    if (behaviour === "auth")
      throw new AIAuthenticationError("gemini: 401", {
        provider: "gemini",
        status: 401,
      });
    if (behaviour === "timeout")
      throw new AITimeoutError("gemini: timeout", { provider: "gemini" });
    return createMockProvider().complete(input);
  },
};
const runtime = createAiRuntime({
  config: getAiConfig({
    AI_PROVIDER: "gemini",
    GEMINI_API_KEY: "x",
    AI_MAX_ANSWERS_PER_DAY: "3",
  }),
  logger: silentAiLogger,
  createProvider: () => scripted,
});

type Ctx = {
  user: { id: string };
  profile: Database["public"]["Tables"]["profiles"]["Row"];
  db: Db;
};
let current: Ctx;
const logs: string[] = [];
const ctx = () => ({ ...current, runtime, log: (e: string) => logs.push(e) });
const actions = {
  generateAnswerAction: (raw: unknown) => generateAnswerForUser(ctx(), raw),
  fetchModulesForSubject: (id: string) => listModulesForProfile(ctx(), id),
  toggleSavedAnswerAction: (input: {
    generatedAnswerId: string;
    saved: boolean;
  }) => toggleSavedAnswer(ctx(), input),
};

// --- fixtures ---------------------------------------------------------------
let alice: Awaited<ReturnType<typeof signUp>>;
let bob: Awaited<ReturnType<typeof signUp>>;
let sem3: { id: string; scheme_id: string; branch_id: string };
let subject: { id: string; name: string };
let module1: { id: string };
let otherSubjectModule: { id: string };
let otherSemesterSubject: { id: string; moduleId: string };

async function setProfile(
  u: { id: string; db: Db },
  sem: typeof sem3 | null,
  completed = true,
) {
  const patch = sem
    ? {
        scheme_id: sem.scheme_id,
        branch_id: sem.branch_id,
        semester_id: sem.id,
        onboarding_completed: completed,
      }
    : {
        scheme_id: null,
        branch_id: null,
        semester_id: null,
        onboarding_completed: false,
      };
  const { error } = await u.db.from("profiles").update(patch).eq("id", u.id);
  assert.ifError(error);
  const { data } = await u.db
    .from("profiles")
    .select("*")
    .eq("id", u.id)
    .single();
  return data!;
}

describe("Ask AI core (real migrations + scripted provider)", () => {
  let mock: ChildProcess;
  before(async () => {
    mock = spawn("node", ["supabase/tests/mock-supabase.mjs"], {
      stdio: ["ignore", "pipe", "inherit"],
    });
    await new Promise<void>((resolve, reject) => {
      mock.stdout!.on(
        "data",
        (d: Buffer) => d.toString().includes("mock supabase on") && resolve(),
      );
      mock.on("exit", (c) => reject(new Error(`mock exited ${c}`)));
      setTimeout(
        () => reject(new Error("mock supabase did not start")),
        20_000,
      );
    });
  });
  after(() => mock?.kill());
  before(async () => {
    alice = await signUp("alice@actions.test");
    bob = await signUp("bob@actions.test");
    const { data: sems } = await alice.db
      .from("semesters")
      .select("id, scheme_id, branch_id, number")
      .order("number");
    sem3 = sems!.find((s) => s.number === 3)!;
    const { data: subs } = await alice.db
      .from("subjects")
      .select("id, name")
      .eq("semester_id", sem3.id)
      .order("name");
    subject = subs![0];
    const { data: mods } = await alice.db
      .from("modules")
      .select("id")
      .eq("subject_id", subject.id)
      .order("number");
    module1 = mods![0];
    const { data: mods2 } = await alice.db
      .from("modules")
      .select("id")
      .eq("subject_id", subs![1].id)
      .limit(1);
    void admin;
    otherSubjectModule = mods2![0];
    const { data: osub } = await alice.db
      .from("subjects")
      .select("id, semester_id")
      .neq("semester_id", sem3.id)
      .limit(1);
    const { data: omod } = await alice.db
      .from("modules")
      .select("id")
      .eq("subject_id", osub![0].id)
      .limit(1);
    otherSemesterSubject = { id: osub![0].id, moduleId: omod![0].id };
  });

  beforeEach(async () => {
    behaviour = "ok";
    providerCalls = 0;
    const profile = await setProfile(alice, sem3);
    current = { user: { id: alice.id }, profile, db: alice.db };
  });

  const valid = () => ({
    mode: "exam" as const,
    marks: 5 as const,
    subjectId: subject.id,
    moduleId: module1.id,
    question: "Explain the working principle of a semiconductor diode.",
  });

  const usageCount = async (u: { id: string; db: Db }) =>
    (await u.db.from("ai_usage").select("id", { count: "exact", head: true }))
      .count ?? 0;
  const answerCount = async (u: { id: string; db: Db }) =>
    (
      await u.db
        .from("generated_answers")
        .select("id", { count: "exact", head: true })
    ).count ?? 0;

  // ---------------------------------------------------------------------------
  describe("context scoping", () => {
    it("a profile without a completed academic selection cannot generate (no subject can match)", async () => {
      const profile = await setProfile(alice, null);
      current = { user: { id: alice.id }, profile, db: alice.db };
      const r = await actions.generateAnswerAction(valid());
      assert.equal(!r.ok && r.code, "academic_mismatch");
      assert.equal(providerCalls, 0);
    });
  });

  describe("validation", () => {
    it("rejects missing subject / module, invalid question, invalid marks — without calling AI", async () => {
      const cases: Array<[string, Record<string, unknown>, string]> = [
        ["subject", { ...valid(), subjectId: undefined }, "subjectId"],
        ["module", { ...valid(), moduleId: "" }, "moduleId"],
        ["question", { ...valid(), question: "why?" }, "question"],
        ["marks", { ...valid(), marks: 7 }, "marks"],
      ];
      for (const [label, input, field] of cases) {
        const r = await actions.generateAnswerAction(input);
        assert.equal(r.ok, false, label);
        assert.equal(!r.ok && r.code, "validation", label);
        assert.ok(
          !r.ok && r.fieldErrors && field in r.fieldErrors,
          `${label}: ${JSON.stringify(!r.ok && r.fieldErrors)}`,
        );
      }
      assert.equal(providerCalls, 0);
    });

    it("learn mode does not require marks and stores NULL marks", async () => {
      const r = await actions.generateAnswerAction({
        ...valid(),
        mode: "learn",
        marks: undefined,
      });
      assert.ok(r.ok, JSON.stringify(r));
      assert.equal(r.result.mode, "learn");
      assert.equal(r.result.marks, null);
      assert.ok("summary" in r.result.answer, "learn response shape");
      const { data } = await alice.db
        .from("generated_answers")
        .select("marks, mode")
        .eq("id", r.result.id!)
        .single();
      assert.deepEqual(data, { marks: null, mode: "learn" });
    });
  });

  describe("academic integrity", () => {
    it("rejects a subject outside the user's scheme/branch/semester", async () => {
      const r = await actions.generateAnswerAction({
        ...valid(),
        subjectId: otherSemesterSubject.id,
        moduleId: otherSemesterSubject.moduleId,
      });
      assert.equal(!r.ok && r.code, "academic_mismatch");
      assert.equal(providerCalls, 0);
    });

    it("rejects a module that belongs to a different subject", async () => {
      const r = await actions.generateAnswerAction({
        ...valid(),
        moduleId: otherSubjectModule.id,
      });
      assert.equal(!r.ok && r.code, "academic_mismatch");
      assert.equal(providerCalls, 0);
    });

    it("fetchModulesForSubject refuses subjects outside the profile", async () => {
      const r = await actions.fetchModulesForSubject(otherSemesterSubject.id);
      assert.equal(r.ok, false);
      const ok = await actions.fetchModulesForSubject(subject.id);
      assert.ok(ok.ok && ok.items.length > 0);
    });
  });

  describe("usage limits", () => {
    it("successful generation records exactly one usage row and persists the answer", async () => {
      const u0 = await usageCount(alice),
        a0 = await answerCount(alice);
      const r = await actions.generateAnswerAction(valid());
      assert.ok(r.ok, JSON.stringify(r));
      assert.equal(r.result.persisted, true);
      assert.equal(await usageCount(alice), u0 + 1);
      assert.equal(await answerCount(alice), a0 + 1);
      assert.equal(r.usage.used, u0 + 1);
    });

    it("failed generation (provider 5xx → unavailable) does NOT consume usage or store anything", async () => {
      behaviour = "server";
      const u0 = await usageCount(alice),
        a0 = await answerCount(alice);
      const r = await actions.generateAnswerAction(valid());
      assert.equal(!r.ok && r.code, "ai_unavailable");
      assert.equal(
        !r.ok && r.message,
        "AI generation is temporarily unavailable. Please try again shortly.",
      );
      assert.equal(await usageCount(alice), u0);
      assert.equal(await answerCount(alice), a0);
      assert.ok(providerCalls >= 1);
    });

    it("timeout and auth errors map to safe messages", async () => {
      behaviour = "timeout";
      let r = await actions.generateAnswerAction(valid());
      assert.equal(!r.ok && r.code, "ai_timeout");
      behaviour = "auth";
      r = await actions.generateAnswerAction(valid());
      assert.equal(!r.ok && r.code, "ai_unavailable");
      assert.doesNotMatch(JSON.stringify(r), /gemini|401|Bearer/);
    });

    it("blocks generation at the daily limit and does not call the provider", async () => {
      // limit is 50 (AI_MAX_ANSWERS_PER_DAY) — fill bob up directly.
      const profile = await setProfile(bob, sem3);
      current = { user: { id: bob.id }, profile, db: bob.db };
      const fill = await bob.db
        .from("ai_usage")
        .insert(Array.from({ length: 50 }, () => ({ user_id: bob.id, operation: "answer" })))
        .select("id");
      assert.ifError(fill.error);
      assert.equal(fill.data?.length, 50);
      const a0 = await answerCount(bob);
      const r = await actions.generateAnswerAction(valid());
      assert.equal(!r.ok && r.code, "limit_reached");
      assert.equal(
        !r.ok && r.message,
        "You've reached today's answer limit. Please try again tomorrow.",
      );
      assert.equal(providerCalls, 0);
      assert.equal(await answerCount(bob), a0);
      assert.equal(await usageCount(bob), 50);
    });
  });

  describe("persistence & isolation", () => {
    it("users cannot read each other's answers; save is idempotent and owner-only", async () => {
      const r = await actions.generateAnswerAction(valid());
      assert.ok(r.ok);
      const id = r.result.id!;

      const s1 = await actions.toggleSavedAnswerAction({
        generatedAnswerId: id,
        saved: true,
      });
      const s2 = await actions.toggleSavedAnswerAction({
        generatedAnswerId: id,
        saved: true,
      });
      assert.deepEqual(
        [s1, s2],
        [
          { ok: true, saved: true },
          { ok: true, saved: true },
        ],
      );
      const { count } = await alice.db
        .from("saved_answers")
        .select("id", { count: "exact", head: true })
        .eq("generated_answer_id", id);
      assert.equal(count, 1, "no duplicate bookmark");

      const profile = await setProfile(bob, sem3);
      current = { user: { id: bob.id }, profile, db: bob.db };
      const { data: bobSees } = await bob.db
        .from("generated_answers")
        .select("id")
        .eq("id", id);
      assert.equal(bobSees!.length, 0);
      const s3 = await actions.toggleSavedAnswerAction({
        generatedAnswerId: id,
        saved: true,
      });
      assert.equal(s3.ok, false);

      current = {
        user: { id: alice.id },
        profile: await setProfile(alice, sem3),
        db: alice.db,
      };
      assert.deepEqual(
        await actions.toggleSavedAnswerAction({
          generatedAnswerId: id,
          saved: false,
        }),
        { ok: true, saved: false },
      );
    });

    it("dashboard count/recent list reflect new answers via the existing data functions", async () => {
      const { getDashboardStats } = await import("@/lib/data/dashboard");
      const { listRecentAnswers } = await import("@/lib/data/answers");
      const before = await getDashboardStats(alice.db, alice.id);
      const r = await actions.generateAnswerAction({
        ...valid(),
        question: "Compare BJT and MOSFET switching characteristics.",
      });
      assert.ok(r.ok);
      const after = await getDashboardStats(alice.db, alice.id);
      assert.equal(after.answersGenerated, before.answersGenerated + 1);
      const recent = await listRecentAnswers(alice.db, {
        userId: alice.id,
        limit: 1,
      });
      assert.equal(
        recent[0].question,
        "Compare BJT and MOSFET switching characteristics.",
      );
      assert.equal(recent[0].subject?.name, subject.name);
    });
  });

  describe("AI integration", () => {
    it("exam and learn requests reach the right prompt/operation", async () => {
      const seen: string[] = [];
      const orig = scripted.complete;
      scripted.complete = async (input) => {
        seen.push(input.messages.system.slice(0, 60));
        return orig.call(scripted, input);
      };
      try {
        await actions.generateAnswerAction(valid());
        await actions.generateAnswerAction({
          ...valid(),
          mode: "learn",
          marks: undefined,
        });
      } finally {
        scripted.complete = orig;
      }
      assert.match(seen[0], /VTU|examination/i);
      assert.match(seen[1], /teacher/i);
    });
  });
});
