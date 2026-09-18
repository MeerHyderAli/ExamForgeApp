/**
 * Phase 32 — Academic Catalog admin core against the REAL migrations
 * (PGlite + RLS via the mock Supabase). Alice = onboarded student,
 * Bob = admin. No service role anywhere: writes rely on the Phase 32
 * admin-only RLS policies + the caller's session.
 */
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { after, before, describe, it } from "node:test";

import { createClient as createSupabase } from "@supabase/supabase-js";

import type { Database } from "@/types/database";

process.env.NEXT_PUBLIC_SUPABASE_URL = "http://127.0.0.1:54321";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon";
const SB = process.env.NEXT_PUBLIC_SUPABASE_URL;

import {
  CATALOG_MESSAGES,
  createBranchForAdmin,
  createModuleForAdmin,
  createSchemeForAdmin,
  createSemesterForAdmin,
  createSubjectForAdmin,
  deleteEntityForAdmin,
  getEntityDependentsForAdmin,
  reorderModulesForAdmin,
  updateSchemeForAdmin,
  updateSubjectForAdmin,
} from "../academics/core";
import { listModulesForAdmin, listSubjectsForAdmin } from "@/lib/data/academic";

async function signUp(email: string) {
  const res = await fetch(`${SB}/auth/v1/signup`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password: "password123", data: { full_name: "Test " + email } }),
  });
  const s = (await res.json()) as { access_token: string; user: { id: string } };
  const db = createSupabase<Database>(SB, "anon", { auth: { persistSession: false }, global: { headers: { authorization: `Bearer ${s.access_token}` } } });
  return { id: s.user.id, email, db };
}
type U = Awaited<ReturnType<typeof signUp>>;

describe("Academic Catalog admin (Phase 32)", () => {
  let mock: ChildProcess;
  let alice: U;
  let bob: U;
  let schemeId: string;
  let branchId: string;

  before(async () => {
    mock = spawn("node", ["supabase/tests/mock-supabase.mjs"], { stdio: ["ignore", "pipe", "inherit"] });
    await new Promise<void>((resolve, reject) => {
      mock.stdout!.on("data", (d: Buffer) => d.toString().includes("mock supabase on") && resolve());
      mock.on("exit", (c) => reject(new Error(`mock exited ${c}`)));
      setTimeout(() => reject(new Error("mock supabase did not start")), 20_000);
    });
    alice = await signUp("alice@test.dev");
    bob = await signUp("bob@test.dev");
    await fetch(`${SB}/__test/set-role`, { method: "POST", body: JSON.stringify({ userId: bob.id, role: "admin" }) });
    const { data } = await bob.db.from("schemes").select("id").limit(1).single();
    schemeId = data!.id;
    const { data: br } = await bob.db.from("branches").select("id").eq("code", "CSE").single();
    branchId = br!.id;
  });
  after(() => mock?.kill());

  it("admin can create a scheme, branch, semester, subject and modules end-to-end", async () => {
    const sc = await createSchemeForAdmin(bob.db, { name: "2099 Test Scheme", year: 2099 });
    assert.equal(sc.ok, true);
    const br = await createBranchForAdmin(bob.db, { name: "Test Branch", code: "tst" });
    assert.equal(br.ok, true);
    assert.equal(br.ok && br.item.code, "TST", "code upper-cased");
    const se = await createSemesterForAdmin(bob.db, { schemeId: sc.ok ? sc.item.id : "", branchId: br.ok ? br.item.id : "", number: 1 });
    assert.equal(se.ok, true);
    const su = await createSubjectForAdmin(bob.db, {
      schemeId: sc.ok ? sc.item.id : "",
      branchId: br.ok ? br.item.id : "",
      semesterId: se.ok ? se.item.id : "",
      name: "Test Subject",
      code: "TST101",
      credits: 4,
    });
    assert.equal(su.ok, true);
    assert.equal(su.ok && su.item.credits, 4);
    const subjectId = su.ok ? su.item.id : "";
    const m1 = await createModuleForAdmin(bob.db, { subjectId, name: "Module 1", number: 1 });
    const m2 = await createModuleForAdmin(bob.db, { subjectId, name: "Module 2", number: 2 });
    assert.equal(m1.ok && m2.ok, true);
    const mods = await listModulesForAdmin(bob.db, { subjectId });
    assert.equal(mods.length, 2);
  });

  it("duplicate scheme name, branch code, semester number, subject name/code and module number are rejected with field errors", async () => {
    const dupScheme = await createSchemeForAdmin(bob.db, { name: "2022 Scheme", year: 2022 });
    assert.equal(dupScheme.ok, false);
    assert.equal(!dupScheme.ok && dupScheme.fieldErrors?.name, CATALOG_MESSAGES.duplicateScheme);

    const dupBranch = await createBranchForAdmin(bob.db, { name: "Dup", code: "CSE" });
    assert.equal(!dupBranch.ok && dupBranch.fieldErrors?.code, CATALOG_MESSAGES.duplicateBranchCode);

    const dupSem = await createSemesterForAdmin(bob.db, { schemeId, branchId, number: 3 });
    assert.equal(!dupSem.ok && dupSem.fieldErrors?.number, CATALOG_MESSAGES.duplicateSemester);

    const { data: sem3 } = await bob.db.from("semesters").select("id").eq("scheme_id", schemeId).eq("branch_id", branchId).eq("number", 3).single();
    const dupName = await createSubjectForAdmin(bob.db, { schemeId, branchId, semesterId: sem3!.id, name: "Programming in Python", code: null, credits: null });
    assert.equal(!dupName.ok && dupName.fieldErrors?.name, CATALOG_MESSAGES.duplicateSubjectName);
    const dupCode = await createSubjectForAdmin(bob.db, { schemeId, branchId, semesterId: sem3!.id, name: "Different Name", code: "BPLCK105B", credits: null });
    assert.equal(!dupCode.ok && dupCode.fieldErrors?.code, CATALOG_MESSAGES.duplicateSubjectCode);

    const { data: py } = await bob.db.from("subjects").select("id").eq("code", "BPLCK105B").eq("semester_id", sem3!.id).single();
    const dupMod = await createModuleForAdmin(bob.db, { subjectId: py!.id, name: "Dup", number: 1 });
    assert.equal(!dupMod.ok && dupMod.fieldErrors?.number, CATALOG_MESSAGES.duplicateModule);
  });

  it("rejects invalid inputs (bad semester number, bad credits, blank name) before touching the DB", async () => {
    const badSem = await createSemesterForAdmin(bob.db, { schemeId, branchId, number: 13 });
    assert.equal(!badSem.ok && Boolean(badSem.fieldErrors?.number), true);
    const badCredits = await createSubjectForAdmin(bob.db, { schemeId, branchId, semesterId: schemeId, name: "X", code: null, credits: 99 } as never);
    assert.equal(badCredits.ok, false);
    const blank = await createSchemeForAdmin(bob.db, { name: "   ", year: null } as never);
    assert.equal(!blank.ok && Boolean(blank.fieldErrors?.name), true);
  });

  it("cannot attach a subject to an inactive semester or a semester to an inactive scheme (inactive parent guard)", async () => {
    const sc = await createSchemeForAdmin(bob.db, { name: "Archived Scheme", year: 2098, isActive: false });
    assert.equal(sc.ok, true);
    const se = await createSemesterForAdmin(bob.db, { schemeId: sc.ok ? sc.item.id : "", branchId, number: 1 });
    assert.equal(se.ok, false);
    assert.equal(!se.ok && se.message, CATALOG_MESSAGES.inactiveParent);
  });

  it("a non-admin (student) cannot create or edit catalog entities", async () => {
    const create = await createSchemeForAdmin(alice.db, { name: "Student Hack Scheme", year: 2097 });
    assert.equal(create.ok, false, "student create must fail");
    // update returns not-found because the RLS UPDATE matches no rows for a non-admin.
    const { data: anyScheme } = await bob.db.from("schemes").select("id").limit(1).single();
    const update = await updateSchemeForAdmin(alice.db, { id: anyScheme!.id, name: "Hacked", year: 2022 });
    assert.equal(update.ok, false, "student update must fail");
    const { data: still } = await bob.db.from("schemes").select("name").eq("id", anyScheme!.id).single();
    assert.notEqual(still!.name, "Hacked");
  });

  it("reorder renumbers modules atomically; incomplete list is rejected without partial writes", async () => {
    const { data: py } = await bob.db.from("subjects").select("id, semester_id").eq("code", "BPLCK105B").limit(1).single();
    const before = await listModulesForAdmin(bob.db, { subjectId: py!.id });
    assert.ok(before.length >= 3);
    const reversed = [...before].reverse().map((m) => m.id);
    const ok = await reorderModulesForAdmin(bob.db, { subjectId: py!.id, orderedIds: reversed });
    assert.equal(ok.ok, true);
    const after = await listModulesForAdmin(bob.db, { subjectId: py!.id });
    assert.deepEqual(after.map((m) => m.id), reversed);

    const bad = await reorderModulesForAdmin(bob.db, { subjectId: py!.id, orderedIds: reversed.slice(0, 2) });
    assert.equal(bad.ok, false);
    const unchanged = await listModulesForAdmin(bob.db, { subjectId: py!.id });
    assert.deepEqual(unchanged.map((m) => m.id), reversed, "failed reorder must not change anything");
  });

  it("archiving (is_active=false) a subject hides it from students but not from admins", async () => {
    const { data: subs } = await bob.db.from("subjects").select("id").eq("is_active", true).limit(1).single();
    const archived = await updateSubjectForAdmin(bob.db, { id: subs!.id, name: "Archived Subject", code: null, credits: null, isActive: false });
    assert.equal(archived.ok, true);
    // Admin still sees it in the admin list (includes inactive).
    const { data: adminSees } = await bob.db.from("subjects").select("id, semester_id").eq("id", subs!.id).single();
    const adminList = await listSubjectsForAdmin(bob.db, { semesterId: adminSees!.semester_id });
    assert.equal(adminList.some((s) => s.id === subs!.id), true, "admin sees archived subject");
    // Student cannot (active-only RLS).
    const { data: studentSees } = await alice.db.from("subjects").select("id").eq("id", subs!.id).maybeSingle();
    assert.equal(studentSees, null, "student cannot see archived subject");
    // restore
    await updateSubjectForAdmin(bob.db, { id: subs!.id, name: "Restored", code: null, credits: null, isActive: true });
  });

  it("delete is blocked (never destructive) when a subject still has modules", async () => {
    const { data: py } = await bob.db.from("subjects").select("id").eq("code", "BPLCK105B").limit(1).single();
    const deps = await getEntityDependentsForAdmin(bob.db, { kind: "subject", id: py!.id });
    assert.equal(deps.ok, true);
    assert.equal(deps.ok && deps.deletable, false, "subject with modules is not deletable");
    assert.equal(deps.ok && deps.dependents.some((d) => d.dependent === "modules" && d.count > 0), true);
    const del = await deleteEntityForAdmin(bob.db, { kind: "subject", id: py!.id });
    assert.equal(del.ok, false, "blocked delete must fail");
    assert.equal(!del.ok && del.message, CATALOG_MESSAGES.deleteBlocked);
    const { data: still } = await bob.db.from("subjects").select("id").eq("id", py!.id).maybeSingle();
    assert.notEqual(still, null, "blocked subject must survive");
  });

  it("delete safely removes a fresh, dependency-free entity for an admin", async () => {
    const sc = await createSchemeForAdmin(bob.db, { name: "Disposable Scheme", year: 2097 });
    assert.equal(sc.ok, true);
    const id = sc.ok ? sc.item.id : "";
    const deps = await getEntityDependentsForAdmin(bob.db, { kind: "scheme", id });
    assert.equal(deps.ok && deps.deletable, true, "fresh scheme has no dependents");
    const del = await deleteEntityForAdmin(bob.db, { kind: "scheme", id });
    assert.equal(del.ok, true, "clean delete must succeed");
    const { data: gone } = await bob.db.from("schemes").select("id").eq("id", id).maybeSingle();
    assert.equal(gone, null, "deleted scheme must be gone");
  });

  it("a non-admin (student) cannot delete or read dependency counts", async () => {
    const { data: anyScheme } = await bob.db.from("schemes").select("id").limit(1).single();
    const del = await deleteEntityForAdmin(alice.db, { kind: "scheme", id: anyScheme!.id });
    assert.equal(del.ok, false, "student delete must fail");
    const deps = await getEntityDependentsForAdmin(alice.db, { kind: "scheme", id: anyScheme!.id });
    assert.equal(deps.ok, false, "student cannot read dependency counts");
    const { data: still } = await bob.db.from("schemes").select("id").eq("id", anyScheme!.id).maybeSingle();
    assert.notEqual(still, null, "scheme must survive a student delete attempt");
  });

  it("delete rejects a malformed id and an unknown kind (fails safe)", async () => {
    const badId = await deleteEntityForAdmin(bob.db, { kind: "scheme", id: "not-a-uuid" });
    assert.equal(badId.ok, false, "malformed id must be rejected");
    const badKind = await deleteEntityForAdmin(bob.db, { kind: "teacher", id: "00000000-0000-0000-0000-000000000000" } as never);
    assert.equal(badKind.ok, false, "unknown kind must be rejected");
  });
});
