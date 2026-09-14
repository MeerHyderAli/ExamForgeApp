/** Phase 25 support services against actual migrations + RLS via mock Supabase. */
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { readFile } from "node:fs/promises";
import { after, before, describe, it } from "node:test";

import { createClient as createSupabase, type SupabaseClient } from "@supabase/supabase-js";

import { getAdminSupportRequest, getStudentSupportRequest, listStudentSupportRequests } from "@/lib/data/support-requests";
import type { Database } from "@/types/database";

import { createSupportRequestForUser, updateSupportRequestForAdmin } from "../support";

process.env.NEXT_PUBLIC_SUPABASE_URL = "http://127.0.0.1:54321";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon";

const SB = process.env.NEXT_PUBLIC_SUPABASE_URL;
type Db = SupabaseClient<Database>;
type User = { id: string; db: Db };
type Scope = { scheme_id: string; branch_id: string; semester_id: string };

async function signUp(email: string): Promise<User> {
  const response = await fetch(`${SB}/auth/v1/signup`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password: "password123", data: { full_name: `Test ${email}` } }),
  });
  const session = (await response.json()) as { access_token: string; user: { id: string } };
  return {
    id: session.user.id,
    db: createSupabase<Database>(SB, "anon", { auth: { persistSession: false }, global: { headers: { authorization: `Bearer ${session.access_token}` } } }),
  };
}

async function testSql(sql: string, params: unknown[] = []) {
  const response = await fetch(`${SB}/__test/sql`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ sql, params }) });
  assert.equal(response.status, 200);
  return (await response.json()) as Array<Record<string, unknown>>;
}

async function setRole(userId: string, role: "student" | "admin") {
  const response = await fetch(`${SB}/__test/set-role`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ userId, role }) });
  assert.equal(response.status, 200);
}

describe("support request service (real RLS)", () => {
  let mock: ChildProcess;
  let alice: User;
  let bob: User;
  let admin: User;
  let scope: Scope;
  let subjectId: string;
  let moduleId: string;
  let foreignModuleId: string;

  before(async () => {
    mock = spawn("node", ["supabase/tests/mock-supabase.mjs"], { stdio: ["ignore", "pipe", "inherit"] });
    await new Promise<void>((resolve, reject) => {
      mock.stdout!.on("data", (data: Buffer) => data.toString().includes("mock supabase on") && resolve());
      mock.on("exit", (code) => reject(new Error(`mock exited ${code}`)));
      setTimeout(() => reject(new Error("mock Supabase did not start")), 20_000);
    });
    alice = await signUp("alice@support.test");
    bob = await signUp("bob@support.test");
    admin = await signUp("admin@support.test");
    const [semester] = await testSql(
      "select sem.scheme_id, sem.branch_id, sem.id as semester_id from public.semesters sem join public.schemes s on s.id=sem.scheme_id join public.branches b on b.id=sem.branch_id where s.name='2022 Scheme' and b.code='CSE' and sem.number=3"
    );
    scope = semester as unknown as Scope;
    await testSql("update public.profiles set scheme_id=$1, branch_id=$2, semester_id=$3, onboarding_completed=true where id in ($4,$5)", [scope.scheme_id, scope.branch_id, scope.semester_id, alice.id, bob.id]);
    await setRole(admin.id, "admin");
    const { data, error } = await alice.db.from("subjects").select("id, modules(id)").eq("semester_id", scope.semester_id).limit(1).single();
    assert.ifError(error);
    subjectId = data!.id;
    moduleId = data!.modules[0]!.id;
    const [foreign] = await testSql("select m.id from public.modules m join public.subjects s on s.id=m.subject_id where s.semester_id <> $1 limit 1", [scope.semester_id]);
    foreignModuleId = foreign.id as string;
  });

  after(() => mock?.kill());

  it("validates a closed student payload and persists only server-owned fields", async () => {
    const result = await createSupportRequestForUser(
      { user: alice, profile: scope, db: alice.db },
      { requestType: "GENERAL_HELP", title: "  Need  help ", description: "  Where is my   Study Plan? " }
    );
    assert.ok(result.ok, JSON.stringify(result));
    if (!result.ok) return;
    const stored = await getStudentSupportRequest(alice.db, result.requestId);
    assert.ok(stored);
    assert.equal(stored.title, "Need help");
    assert.equal(stored.status, "OPEN");
    assert.equal(stored.priority, "NORMAL");
    assert.equal("internal_note" in stored, false, "student DTO cannot carry staff notes");

    const bug = await createSupportRequestForUser(
      { user: alice, profile: scope, db: alice.db },
      { requestType: "BUG_REPORT", title: "Quiz button", whatHappened: "The Submit button did not respond.", bugExpectedBehavior: "The result should be submitted.", bugReproductionDetails: "Open a practice quiz and tap Submit." }
    );
    const feature = await createSupportRequestForUser(
      { user: alice, profile: scope, db: alice.db },
      { requestType: "FEATURE_REQUEST", title: "Revision reminder", description: "A focused reminder would help.", featureWhyUseful: "It helps plan revision before an exam." }
    );
    assert.ok(bug.ok && feature.ok, JSON.stringify({ bug, feature }));
    const bugRecord = bug.ok ? await getStudentSupportRequest(alice.db, bug.requestId) : null;
    assert.equal(bugRecord?.bug_expected_behavior, "The result should be submitted.");

    const forged = await createSupportRequestForUser(
      { user: alice, profile: scope, db: alice.db },
      { requestType: "GENERAL_HELP", title: "Forged", description: "Try status", userId: bob.id, status: "CLOSED", priority: "HIGH", internalNote: "no" }
    );
    assert.equal(forged.ok, false);
    if (!forged.ok) assert.ok(forged.fieldErrors, JSON.stringify(forged));
    assert.equal((await listStudentSupportRequests(alice.db)).length, 3, "forged fields did not create another request");
  });

  it("pins resource scope server-side and rejects a valid-looking foreign module", async () => {
    const rejected = await createSupportRequestForUser(
      { user: alice, profile: scope, db: alice.db },
      { requestType: "RESOURCE_REQUEST", title: "Need notes", description: "Notes for revision", resourceType: "NOTES", subjectId, moduleId: foreignModuleId, requestedSession: "dec", requestedYear: "2025" }
    );
    assert.equal(rejected.ok, false);
    if (!rejected.ok) assert.match(rejected.fieldErrors?.moduleId ?? "", /belongs to the selected subject/);

    const created = await createSupportRequestForUser(
      { user: alice, profile: scope, db: alice.db },
      { requestType: "RESOURCE_REQUEST", title: "Need Python notes", description: "Concise notes for revision", resourceType: "NOTES", subjectId, moduleId, requestedSession: "dec", requestedYear: "2025" }
    );
    assert.ok(created.ok, JSON.stringify(created));
    if (!created.ok) return;
    const stored = await getStudentSupportRequest(alice.db, created.requestId);
    assert.equal(stored?.resource_type, "NOTES");
    assert.equal(stored?.requested_year, 2025);
    assert.ok(stored?.scheme_name && stored?.branch_name && stored?.semester_number === 3 && stored?.subject_name && stored?.module_name, JSON.stringify(stored));
  });

  it("enforces owner-only reads and makes another student's request ID safe", async () => {
    const [first] = await listStudentSupportRequests(alice.db);
    assert.ok(first);
    assert.equal((await listStudentSupportRequests(bob.db)).length, 0);
    assert.equal(await getStudentSupportRequest(bob.db, first.id), null);
  });

  it("allows only the database-backed admin path to update through allowed transitions", async () => {
    const [request] = await listStudentSupportRequests(alice.db);
    assert.ok(request);
    const denied = await updateSupportRequestForAdmin(
      { db: bob.db },
      { requestId: request.id, expectedStatus: "OPEN", status: "IN_PROGRESS", priority: "HIGH", studentVisibleResponse: "No", internalNote: "no" }
    );
    assert.equal(denied.ok, false, JSON.stringify(denied));

    const invalid = await updateSupportRequestForAdmin(
      { db: admin.db },
      { requestId: request.id, expectedStatus: "CLOSED", status: "OPEN", priority: "NORMAL", studentVisibleResponse: "", internalNote: "" }
    );
    assert.equal(invalid.ok, false);
    if (!invalid.ok) assert.match(invalid.fieldErrors?.status ?? "", /not allowed/);

    const updated = await updateSupportRequestForAdmin(
      { db: admin.db },
      { requestId: request.id, expectedStatus: "OPEN", status: "RESOLVED", priority: "HIGH", studentVisibleResponse: "Your Study Plan is available from navigation.", internalNote: "Checked the route." }
    );
    assert.ok(updated.ok, JSON.stringify(updated));
    const staff = await getAdminSupportRequest(admin.db, request.id);
    assert.equal(staff?.status, "RESOLVED");
    assert.equal(staff?.priority, "HIGH");
    assert.equal(staff?.internal_note, "Checked the route.");
    assert.ok(staff?.resolved_at);
    const student = await getStudentSupportRequest(alice.db, request.id);
    assert.equal(student?.student_visible_response, "Your Study Plan is available from navigation.");
    assert.equal("internal_note" in (student ?? {}), false);
  });

  it("keeps server actions independently guarded and never uses a service-role client", async () => {
    const actions = await readFile("src/features/support/actions.ts", "utf8");
    assert.match(actions, /requireOnboardedUser\(\)/);
    assert.match(actions, /requireAdminActor\(\)/);
    assert.doesNotMatch(actions, /SERVICE_ROLE|createAdminClient|SUPABASE_SERVICE_ROLE_KEY/);
  });
});
