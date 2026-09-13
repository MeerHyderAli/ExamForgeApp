/** Phase 24 result mutations against real migrations + RLS via mock Supabase. */
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { after, before, describe, it } from "node:test";

import { createClient as createSupabase, type SupabaseClient } from "@supabase/supabase-js";

import { getAcademicResult, getAcademicScheme, listAcademicResults } from "@/lib/data/academic-results";
import type { Database } from "@/types/database";

import { createResultForUser, deleteResultForUser, updateResultForUser } from "../results";

process.env.NEXT_PUBLIC_SUPABASE_URL = "http://127.0.0.1:54321";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon";

const SB = process.env.NEXT_PUBLIC_SUPABASE_URL;
type Db = SupabaseClient<Database>;
type User = { id: string; db: Db };

async function signUp(email: string): Promise<User> {
  const response = await fetch(`${SB}/auth/v1/signup`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password: "password123", data: { full_name: `Test ${email}` } }),
  });
  const session = (await response.json()) as { access_token: string; user: { id: string } };
  return {
    id: session.user.id,
    db: createSupabase<Database>(SB, "anon", {
      auth: { persistSession: false },
      global: { headers: { authorization: `Bearer ${session.access_token}` } },
    }),
  };
}

const context = (user: User) => ({ user: { id: user.id }, db: user.db });
const raw = (schemeId: string, semesterNumber = 1) => ({
  schemeId,
  semesterNumber,
  subjects: [
    { courseCode: " bcs 301 ", courseName: "  Mathematics   for CSE ", credits: "4", grade: " a " },
    { courseCode: "AUD01", courseName: "Audit course", credits: 1, grade: "au" },
  ],
});

describe("academic-result server service (real RLS)", () => {
  it("only resolves an active scheme for a result write", async () => {
    const update = async (active: boolean) => {
      const response = await fetch(`${SB}/__test/sql`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ sql: "update public.schemes set is_active=$1 where id=$2", params: [active, schemeId] }),
      });
      assert.equal(response.status, 200);
    };

    await update(false);
    try {
      assert.equal(await getAcademicScheme(alice.db, schemeId), null);
      const rejected = await createResultForUser(context(alice), raw(schemeId, 8));
      assert.equal(rejected.ok, false);
      if (!rejected.ok) assert.ok(rejected.fieldErrors?.schemeId);
    } finally {
      await update(true);
    }
  });

  let mock: ChildProcess;
  let alice: User;
  let bob: User;
  let schemeId: string;

  before(async () => {
    mock = spawn("node", ["supabase/tests/mock-supabase.mjs"], { stdio: ["ignore", "pipe", "inherit"] });
    await new Promise<void>((resolve, reject) => {
      mock.stdout!.on("data", (data: Buffer) => data.toString().includes("mock supabase on") && resolve());
      mock.on("exit", (code) => reject(new Error(`mock exited ${code}`)));
      setTimeout(() => reject(new Error("mock Supabase did not start")), 20_000);
    });
    alice = await signUp("alice@results.test");
    bob = await signUp("bob@results.test");
    const { data, error } = await alice.db.from("schemes").select("id").eq("name", "2022 Scheme").single();
    assert.ifError(error);
    schemeId = data!.id;
  });

  after(() => mock?.kill());

  it("normalises validated course facts, persists no client GPA, and recalculates from the stored facts", async () => {
    const result = await createResultForUser(context(alice), raw(schemeId));
    assert.ok(result.ok, JSON.stringify(result));
    if (!result.ok) return;

    const stored = await getAcademicResult(alice.db, result.resultId);
    assert.ok(stored);
    assert.equal(stored!.user_id, alice.id);
    assert.equal(stored!.source, "MANUAL");
    assert.equal(stored!.status, "RECORDED");
    assert.equal(stored!.version, 1);
    assert.deepEqual(
      stored!.subjects.map((subject) => [subject.course_code, subject.course_name, subject.credits, subject.grade]),
      [["BCS 301", "Mathematics for CSE", 4, "A"], ["AUD01", "Audit course", 1, "AU"]]
    );

    // A grade point/CGPA was never part of the persisted write contract.
    assert.deepEqual(Object.keys(stored!).sort(), ["created_at", "id", "scheme", "scheme_id", "semester_number", "source", "status", "subjects", "updated_at", "user_id", "version"]);
  });

  it("rejects forged ownership/derived fields, malformed IDs and unsupported schemes before mutating", async () => {
    const forged = await createResultForUser(context(alice), { ...raw(schemeId, 2), userId: bob.id, sgpa: 10, cgpa: 10 });
    assert.equal(forged.ok, false);
    if (!forged.ok) assert.ok(forged.fieldErrors?.subjects, JSON.stringify(forged));

    const malformed = await createResultForUser(context(alice), { ...raw("not-a-uuid", 2) });
    assert.equal(malformed.ok, false);
    if (!malformed.ok) assert.ok(malformed.fieldErrors?.schemeId);

    const unsupported = await createResultForUser(context(alice), { ...raw(schemeId, 2), subjects: [{ courseCode: "X", courseName: "Course", credits: 3, grade: "E" }] });
    assert.equal(unsupported.ok, false);
    if (!unsupported.ok) assert.ok(unsupported.fieldErrors?.subjects);

    const scheme = await alice.db.from("schemes").insert({ name: "2021 Scheme", year: 2021 }).select("id").single();
    // Reference-data RLS correctly disallows a student inserting a scheme;
    // emulate an unknown UUID instead to prove the action fails closed.
    assert.ok(scheme.error);
    const unknown = await createResultForUser(context(alice), raw("00000000-0000-4000-8000-000000000099", 2));
    assert.equal(unknown.ok, false);
    if (!unknown.ok) assert.ok(unknown.fieldErrors?.schemeId);
  });

  it("RLS hides result history from another user and action updates reject a cross-user ID safely", async () => {
    const aliceRecords = await listAcademicResults(alice.db, alice.id);
    assert.equal(aliceRecords.length, 1);
    assert.equal((await listAcademicResults(bob.db, alice.id)).length, 0);
    assert.equal(await getAcademicResult(bob.db, aliceRecords[0].id), null);

    const attacked = await updateResultForUser(context(bob), {
      ...raw(schemeId),
      resultId: aliceRecords[0].id,
      expectedVersion: aliceRecords[0].version,
    });
    assert.deepEqual(attacked, { ok: false, message: "This result doesn't exist, you don't have access to it, or it was changed elsewhere." });
    assert.equal((await getAcademicResult(alice.db, aliceRecords[0].id))!.version, 1);
  });

  it("handles duplicate records and versions without overwriting current facts", async () => {
    const duplicate = await createResultForUser(context(alice), raw(schemeId));
    assert.equal(duplicate.ok, false);
    if (!duplicate.ok) assert.match(duplicate.fieldErrors?.semesterNumber ?? "", /already exists/);

    const record = (await listAcademicResults(alice.db, alice.id))[0];
    const updated = await updateResultForUser(context(alice), {
      ...raw(schemeId),
      resultId: record.id,
      expectedVersion: record.version,
      subjects: [{ courseCode: "BCS301", courseName: "Mathematics", credits: 4, grade: "O" }],
    });
    assert.ok(updated.ok, JSON.stringify(updated));
    if (!updated.ok) return;
    assert.equal(updated.version, 2);

    const stale = await updateResultForUser(context(alice), {
      ...raw(schemeId),
      resultId: record.id,
      expectedVersion: 1,
    });
    assert.deepEqual(stale, { ok: false, message: "This result doesn't exist, you don't have access to it, or it was changed elsewhere." });
    const current = await getAcademicResult(alice.db, record.id);
    assert.equal(current!.version, 2);
    assert.equal(current!.subjects[0].grade, "O");
  });

  it("requires a valid current version before delete and leaves other user data untouched", async () => {
    const record = (await listAcademicResults(alice.db, alice.id))[0];
    const stale = await deleteResultForUser(context(alice), { resultId: record.id, expectedVersion: 1 });
    assert.equal(stale.ok, false);
    assert.ok(await getAcademicResult(alice.db, record.id));

    const forged = await deleteResultForUser(context(bob), { resultId: record.id, expectedVersion: record.version });
    assert.equal(forged.ok, false);
    assert.ok(await getAcademicResult(alice.db, record.id));

    const deleted = await deleteResultForUser(context(alice), { resultId: record.id, expectedVersion: record.version });
    assert.deepEqual(deleted, { ok: true });
    assert.equal(await getAcademicResult(alice.db, record.id), null);
  });
});
