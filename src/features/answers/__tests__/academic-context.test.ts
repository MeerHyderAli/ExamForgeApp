/**
 * Regression: PostgREST refuses to embed a relation when more than one FK
 * path exists (profiles→semesters, generated_answers→modules,
 * quizzes→modules all have a plain FK *and* a composite integrity FK).
 * The data layer must pass an explicit constraint hint, and the hint must
 * name a constraint that really exists in the migrations.
 *
 * The mock Supabase server enforces the same ambiguity rule as PostgREST,
 * so these tests fail exactly the way production did before the fix.
 */
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { readFile, readdir } from "node:fs/promises";
import { after, before, describe, it } from "node:test";

import { PGlite } from "@electric-sql/pglite";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import { listRecentAnswers } from "@/lib/data/answers";
import { getProfileWithAcademics } from "@/lib/data/profiles";
import { listRecentQuizzes } from "@/lib/data/quizzes";
import type { Database } from "@/types/database";

const SB = "http://127.0.0.1:54321";

describe("academic context lookup (profiles → semesters) is unambiguous", () => {
  let mock: ChildProcess;
  let db: SupabaseClient<Database>;
  let userId: string;

  before(async () => {
    mock = spawn("node", ["supabase/tests/mock-supabase.mjs"], { stdio: ["ignore", "pipe", "inherit"] });
    await new Promise<void>((resolve, reject) => {
      mock.stdout!.on("data", (d: Buffer) => d.toString().includes("mock supabase on") && resolve());
      mock.on("exit", (c) => reject(new Error(`mock exited ${c}`)));
      setTimeout(() => reject(new Error("mock supabase did not start")), 20_000);
    });
    const res = await fetch(`${SB}/auth/v1/signup`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: "ctx@test.dev", password: "password123", data: { full_name: "Ctx" } }),
    });
    const s = (await res.json()) as { access_token: string; user: { id: string } };
    userId = s.user.id;
    db = createClient<Database>(SB, "anon", {
      auth: { persistSession: false },
      global: { headers: { authorization: `Bearer ${s.access_token}` } },
    });
    const { data: sem } = await db.from("semesters").select("id, scheme_id, branch_id").eq("number", 3).limit(1).single();
    const { error } = await db
      .from("profiles")
      .update({ scheme_id: sem!.scheme_id, branch_id: sem!.branch_id, semester_id: sem!.id, onboarding_completed: true })
      .eq("id", userId);
    assert.ifError(error);
  });
  after(() => mock?.kill());

  it("the schema really has two FK paths for each hinted relation (the reason hints are required)", async () => {
    const pg = new PGlite();
    await pg.exec(`create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
      create schema auth; create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb default '{}');
      create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;`);
    for (const f of (await readdir("supabase/migrations")).filter((f) => f.endsWith(".sql")).sort()) {
      await pg.exec(await readFile(`supabase/migrations/${f}`, "utf8"));
    }
    const fks = async (from: string, to: string) =>
      (
        await pg.query<{ conname: string }>(
          `select conname from pg_constraint where contype='f' and conrelid=$1::regclass and confrelid=$2::regclass order by 1`,
          [`public.${from}`, `public.${to}`]
        )
      ).rows.map((r) => r.conname);

    // Exact constraint names used by the data layer's hints:
    assert.deepEqual(await fks("profiles", "semesters"), ["profiles_semester_id_fkey", "profiles_semester_matches_scheme_branch"]);
    assert.deepEqual(await fks("generated_answers", "modules"), ["generated_answers_module_id_fkey", "generated_answers_module_matches_subject"]);
    assert.deepEqual(await fks("quizzes", "modules"), ["quizzes_module_id_fkey", "quizzes_module_matches_subject"]);
    // Single-path relations need no hint:
    assert.equal((await fks("profiles", "schemes")).length, 1);
    assert.equal((await fks("profiles", "branches")).length, 1);
    await pg.close();
  });

  it("getProfileWithAcademics loads scheme, branch and semester", async () => {
    const p = await getProfileWithAcademics(db, userId);
    assert.ok(p, "profile row");
    assert.ok(p.academic, "academic context present");
    assert.equal(p.academic.semester?.number, 3);
    assert.ok(p.academic.scheme?.name);
    assert.ok(p.academic.branch?.code);
    // The embedded semester must be the one selected via the plain FK.
    const { data: row } = await db.from("profiles").select("semester_id").eq("id", userId).single();
    assert.equal(p.academic.semester?.id, row!.semester_id);
  });

  it("an unhinted profiles→semesters embed is rejected (proves the guard is active)", async () => {
    const { error } = await db.from("profiles").select("*, semester:semesters(*)").eq("id", userId).maybeSingle();
    assert.ok(error, "expected PostgREST-style ambiguity error");
    assert.match(error.message, /more than one relationship/);
  });

  it("recent answers / quizzes queries (modules embed) are also unambiguous", async () => {
    assert.deepEqual(await listRecentAnswers(db, { userId, limit: 1 }), []);
    assert.deepEqual(await listRecentQuizzes(db, { userId, limit: 1 }), []);
  });
});
