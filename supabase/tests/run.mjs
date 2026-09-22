#!/usr/bin/env node
/**
 * Offline migration + RLS test harness.
 *
 * Runs every file in supabase/migrations/ against an in-process Postgres
 * (PGlite, WASM) that has been prepared to look like a Supabase project:
 * an `auth.users` table, `auth.uid()`, and the `anon` / `authenticated` /
 * `service_role` roles. It then exercises the schema as two different
 * authenticated users and asserts every Phase 3 testing requirement.
 *
 * Usage:   node supabase/tests/run.mjs
 * Needs:   npm i --no-save @electric-sql/pglite   (not a project dependency)
 *
 * This is a development aid — it is not part of the Next.js build.
 */
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { PGlite } from "@electric-sql/pglite";

const here = path.dirname(fileURLToPath(import.meta.url));
const migrationsDir = path.join(here, "..", "migrations");

const db = new PGlite();
let passed = 0;
let failed = 0;

async function q(sql, params = []) {
  return (await db.query(sql, params)).rows;
}

async function ok(name, fn) {
  try {
    await fn();
    passed++;
    console.log(`  ✓ ${name}`);
  } catch (e) {
    failed++;
    console.log(`  ✗ ${name}\n      ${e.message.split("\n")[0]}`);
  }
}

/** Expect the SQL to fail with an error message matching `re`. */
async function rejects(sql, re, params = []) {
  try {
    await db.query(sql, params);
  } catch (e) {
    if (re.test(e.message)) return;
    throw new Error(`wrong error: ${e.message}`);
  }
  throw new Error("expected failure but statement succeeded");
}

function assert(cond, msg) {
  if (!cond) throw new Error(msg ?? "assertion failed");
}

/** Run `fn` as an authenticated user (or anon) inside a transaction. */
async function as(userId, fn) {
  await db.exec("begin");
  try {
    if (userId) {
      await db.exec("set local role authenticated");
      await db.query("select set_config('request.jwt.claim.sub', $1, true)", [userId]);
    } else {
      await db.exec("set local role anon");
    }
    return await fn();
  } finally {
    await db.exec("rollback");
  }
}

/** Same as `as` but commits (for setup that later tests depend on). */
async function asCommit(userId, fn) {
  await db.exec("begin");
  try {
    await db.exec("set local role authenticated");
    await db.query("select set_config('request.jwt.claim.sub', $1, true)", [userId]);
    const r = await fn();
    await db.exec("commit");
    return r;
  } catch (e) {
    await db.exec("rollback");
    throw e;
  }
}

// ---------------------------------------------------------------------------
// 1. Simulate the Supabase platform pieces the migrations depend on
// ---------------------------------------------------------------------------
await db.exec(`
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin bypassrls;
  grant usage on schema public to anon, authenticated, service_role;
  -- Supabase's default privileges: API roles get ALL on new public tables.
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;

  create schema auth;
  create table auth.users (
    id uuid primary key default gen_random_uuid(),
    email text,
    raw_user_meta_data jsonb default '{}'::jsonb
  );
  create function auth.uid() returns uuid language sql stable as $$
    select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
  $$;
`);

// ---------------------------------------------------------------------------
// 2. Apply migrations in order
// ---------------------------------------------------------------------------
console.log("Applying migrations");
const files = (await readdir(migrationsDir)).filter((f) => f.endsWith(".sql")).sort();
// A legacy Phase 11A document is inserted right before the Phase 11A.1
// migration runs, so the "existing rows survive migration" test below is real.
const LEGACY_DOC_ID = "00000000-0000-4000-8000-00000000d0c1";
const LEGACY_QP_ID = "00000000-0000-4000-8000-00000000d0c2";
const LEGACY_SHA = "1".repeat(64);
for (const f of files) {
  if (f.includes("document_model_upgrade")) {
    const [legacyUser] = await q("insert into auth.users (email, raw_user_meta_data) values ('legacy-admin@example.com', '{}') returning id");
    const [legacySubject] = await q("select id from public.subjects where code = 'BCS303' limit 1");
    await q(
      `insert into public.document_sources (id, subject_id, document_type, file_name, storage_key, file_size, checksum, uploaded_by, status)
       values ($1, $2, 'syllabus', 'Old Syllabus.pdf', 'documents/legacy/syllabus.pdf', 10, $3, $4, 'processed')`,
      [LEGACY_DOC_ID, legacySubject.id, LEGACY_SHA, legacyUser.id]);
    await q(
      `insert into public.document_sources (id, subject_id, document_type, file_name, storage_key, file_size, checksum, uploaded_by, exam_month, exam_year)
       values ($1, $2, 'question_paper', 'Old QP.pdf', 'documents/legacy/qp.pdf', 10, $3, $4, 'june', 2023)`,
      [LEGACY_QP_ID, legacySubject.id, "2".repeat(64), legacyUser.id]);
  }
  const sql = await readFile(path.join(migrationsDir, f), "utf8");
  await db.exec(sql);
  console.log(`  ✓ ${f}`);
}

// Re-run the seed to prove idempotency.
await ok("seed migration is idempotent (re-run adds nothing)", async () => {
  const before = await q("select count(*)::int c from public.modules");
  const seedFile = files.find((f) => f.includes("seed_academic_data"));
  await db.exec(await readFile(path.join(migrationsDir, seedFile), "utf8"));
  const after = await q("select count(*)::int c from public.modules");
  assert(before[0].c === after[0].c && after[0].c > 0, `modules ${before[0].c} -> ${after[0].c}`);
});

// ---------------------------------------------------------------------------
// 3. Auth → profile trigger
// ---------------------------------------------------------------------------
console.log("\nProfiles / auth trigger");
const [alice] = await q(
  `insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id`,
  ["alice@example.com", JSON.stringify({ full_name: "Alice Kumar" })]
);
const [bob] = await q(
  `insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id`,
  ["bob@example.com", JSON.stringify({})]
);
const [carol] = await q(
  `insert into auth.users (email, raw_user_meta_data) values ($1, null) returning id`,
  ["carol@example.com"]
);

await ok("signup automatically creates a profile with matching id", async () => {
  const rows = await q("select id, email, full_name from public.profiles where id = $1", [alice.id]);
  assert(rows.length === 1 && rows[0].id === alice.id, "profile missing");
  assert(rows[0].full_name === "Alice Kumar" && rows[0].email === "alice@example.com");
});
await ok("trigger tolerates missing / null metadata", async () => {
  const b = await q("select full_name from public.profiles where id = $1", [bob.id]);
  const c = await q("select full_name from public.profiles where id = $1", [carol.id]);
  assert(b[0].full_name === null && c[0].full_name === null);
});
await ok("email change in auth.users is mirrored to profile", async () => {
  await q("update auth.users set email = 'carol.new@example.com' where id = $1", [carol.id]);
  const c = await q("select email from public.profiles where id = $1", [carol.id]);
  assert(c[0].email === "carol.new@example.com");
});
await ok("updated_at changes automatically on profile update", async () => {
  await q("update public.profiles set updated_at = now() - interval '1 day' where id = $1", [bob.id]);
  const before = await q("select updated_at from public.profiles where id = $1", [bob.id]);
  await q("update public.profiles set full_name = 'Bob' where id = $1", [bob.id]);
  const after = await q("select updated_at from public.profiles where id = $1", [bob.id]);
  assert(new Date(after[0].updated_at) > new Date(before[0].updated_at));
});
await ok("deleting an auth user removes the profile", async () => {
  await q("delete from auth.users where id = $1", [carol.id]);
  const c = await q("select 1 from public.profiles where id = $1", [carol.id]);
  assert(c.length === 0);
});

// Academic fixture ids
const [{ scheme_id, branch_id, semester_id }] = await q(`
  select sem.scheme_id, sem.branch_id, sem.id as semester_id
  from public.semesters sem
  join public.schemes s on s.id = sem.scheme_id
  join public.branches b on b.id = sem.branch_id
  where s.name = '2022 Scheme' and b.code = 'CSE' and sem.number = 3`);
const [{ other_semester_id }] = await q(`
  select sem.id as other_semester_id from public.semesters sem
  join public.branches b on b.id = sem.branch_id where b.code = 'ISE' and sem.number = 3`);
const [python] = await q(
  "select id from public.subjects where code = 'BPLCK105B' and semester_id = $1", [semester_id]);
const [os] = await q(
  "select id from public.subjects where code = 'BCS303' and semester_id = $1", [semester_id]);
const [pyMod1] = await q("select id from public.modules where subject_id = $1 and number = 1", [python.id]);
const [osMod1] = await q("select id from public.modules where subject_id = $1 and number = 1", [os.id]);

console.log("\nProfiles RLS");
await ok("user can read own profile only", async () => {
  await as(alice.id, async () => {
    const rows = await q("select id from public.profiles");
    assert(rows.length === 1 && rows[0].id === alice.id, `saw ${rows.length} rows`);
  });
});
await ok("user can update own profile (onboarding)", async () => {
  await asCommit(alice.id, async () => {
    const r = await q(
      `update public.profiles set scheme_id=$1, branch_id=$2, semester_id=$3, onboarding_completed=true
       where id=$4 returning onboarding_completed`,
      [scheme_id, branch_id, semester_id, alice.id]);
    assert(r.length === 1 && r[0].onboarding_completed === true);
  });
});
await ok("user cannot update another user's profile (0 rows)", async () => {
  await as(alice.id, async () => {
    const r = await q("update public.profiles set full_name='x' where id=$1 returning id", [bob.id]);
    assert(r.length === 0);
  });
});
await ok("user cannot change protected profile columns (email/id)", async () => {
  await as(alice.id, () => rejects(
    "update public.profiles set email='h@x.com' where id=$1", /permission denied/, [alice.id]));
});
await ok("user cannot insert or delete profiles", async () => {
  await as(alice.id, () => rejects(
    "insert into public.profiles (id) values (gen_random_uuid())", /permission denied/));
  await as(alice.id, () => rejects("delete from public.profiles", /permission denied/));
});
await ok("semester must belong to the chosen scheme+branch", async () => {
  await as(alice.id, () => rejects(
    "update public.profiles set semester_id=$1 where id=$2",
    /violates foreign key constraint "profiles_semester_matches_scheme_branch"/,
    [other_semester_id, alice.id]));
});
await ok("onboarding_completed=true requires full academic profile", async () => {
  await as(bob.id, () => rejects(
    "update public.profiles set onboarding_completed=true where id=$1",
    /profiles_onboarding_requires_academics/, [bob.id]));
});

console.log("\nAcademic data RLS");
await ok("authenticated users can read all academic tables", async () => {
  await as(alice.id, async () => {
    for (const t of ["schemes", "branches", "semesters", "subjects", "modules"]) {
      const rows = await q(`select count(*)::int c from public.${t}`);
      assert(rows[0].c > 0, `${t} empty`);
    }
  });
});
await ok("anon cannot read academic tables", async () => {
  await as(null, () => rejects("select * from public.schemes", /permission denied/));
});
await ok("regular users cannot insert/update/delete academic data (Phase 32: admin-only RLS on every write incl. delete)", async () => {
  // Phase 32 granted column-scoped INSERT/UPDATE to `authenticated`, but the
  // admin-only RLS policies reject a non-admin: the row-level policy fails,
  // not the table privilege.
  await as(alice.id, () => rejects(
    "insert into public.schemes (name) values ('hack')", /row-level security/));
  // UPDATE's USING clause simply matches no rows for a non-admin → 0 rows
  // changed, no error and no data touched.
  await as(alice.id, async () => {
    const before = await q("select name from public.branches order by code");
    await q("update public.branches set name='hack'");
    const after = await q("select name from public.branches order by code");
    assert(JSON.stringify(before) === JSON.stringify(after), "non-admin update must change nothing");
  });
  await as(alice.id, () => rejects(
    "insert into public.semesters (scheme_id, branch_id, number) values ($1,$2,4)", /row-level security/, [scheme_id, branch_id]));
  await as(alice.id, () => rejects(
    "insert into public.subjects (scheme_id, branch_id, semester_id, name) values ($1,$2,$3,'Hack')", /row-level security/, [scheme_id, branch_id, semester_id]));
  await as(alice.id, () => rejects(
    "insert into public.modules (subject_id, number, name) values ($1,99,'Hack')", /row-level security/, [python.id]));
  // Phase 32 follow-up: DELETE is granted to `authenticated` but the admin-only
  // DELETE RLS policy matches NO rows for a non-admin → 0 rows deleted, no error
  // and nothing destroyed. Prove the catalog rows survive a non-admin delete.
  await as(alice.id, async () => {
    await q("delete from public.modules");
    await q("delete from public.subjects");
    await q("delete from public.semesters");
    await q("delete from public.branches");
    await q("delete from public.schemes");
    assert((await q("select 1 from public.schemes")).length > 0, "non-admin delete must not remove schemes");
    assert((await q("select 1 from public.subjects")).length > 0, "non-admin delete must not remove subjects");
    assert((await q("select 1 from public.modules")).length > 0, "non-admin delete must not remove modules");
  });
  // The guarded RPC also refuses a non-admin outright.
  await as(alice.id, () => rejects(
    "select public.delete_academic_entity('scheme', $1)", /admin privilege required/, [scheme_id]));
  await as(alice.id, () => rejects(
    "select * from public.academic_entity_dependents('scheme', $1)", /admin privilege required/, [scheme_id]));
});
await ok("inactive subjects are hidden from students", async () => {
  await q("update public.subjects set is_active=false where id=$1", [os.id]);
  await as(alice.id, async () => {
    const r = await q("select 1 from public.subjects where id=$1", [os.id]);
    assert(r.length === 0);
  });
  await q("update public.subjects set is_active=true where id=$1", [os.id]);
});

console.log("\nGenerated answers");
const answerId = await asCommit(alice.id, async () => {
  const r = await q(
    `insert into public.generated_answers (user_id, subject_id, module_id, question, answer, marks, mode)
     values ($1,$2,$3,'What is Python?','Python is...',5,'exam') returning id`,
    [alice.id, python.id, pyMod1.id]);
  return r[0].id;
});
await ok("user can insert and read own answers", async () => {
  await as(alice.id, async () => {
    const r = await q("select id from public.generated_answers");
    assert(r.length === 1 && r[0].id === answerId);
  });
});
await ok("other users cannot see the answer", async () => {
  await as(bob.id, async () => {
    const r = await q("select id from public.generated_answers");
    assert(r.length === 0);
  });
});
await ok("user cannot insert an answer for someone else", async () => {
  await as(bob.id, () => rejects(
    `insert into public.generated_answers (user_id, subject_id, module_id, question, answer, marks, mode)
     values ($1,$2,$3,'q','a',2,'exam')`, /row-level security/, [alice.id, python.id, pyMod1.id]));
});
await ok("invalid marks rejected", async () => {
  await as(alice.id, () => rejects(
    `insert into public.generated_answers (user_id, subject_id, module_id, question, answer, marks, mode)
     values ($1,$2,$3,'q','a',7,'exam')`, /generated_answers_marks_valid/, [alice.id, python.id, pyMod1.id]));
  await as(alice.id, () => rejects(
    `insert into public.generated_answers (user_id, subject_id, module_id, question, answer, marks, mode)
     values ($1,$2,$3,'q','a',null,'exam')`, /generated_answers_marks_valid/, [alice.id, python.id, pyMod1.id]));
  await as(alice.id, () => rejects(
    `insert into public.generated_answers (user_id, subject_id, module_id, question, answer, marks, mode)
     values ($1,$2,$3,'q','a',5,'learn')`, /generated_answers_marks_valid/, [alice.id, python.id, pyMod1.id]));
  await asCommit(alice.id, () => q(
    `insert into public.generated_answers (user_id, subject_id, module_id, question, answer, marks, mode)
     values ($1,$2,$3,'learn q','a',null,'learn')`, [alice.id, python.id, pyMod1.id]));
});
await ok("invalid mode rejected", async () => {
  await as(alice.id, () => rejects(
    `insert into public.generated_answers (user_id, subject_id, module_id, question, answer, marks, mode)
     values ($1,$2,$3,'q','a',2,'chat')`, /generated_answers_mode_valid/, [alice.id, python.id, pyMod1.id]));
});
await ok("module must belong to the subject", async () => {
  await as(alice.id, () => rejects(
    `insert into public.generated_answers (user_id, subject_id, module_id, question, answer, marks, mode)
     values ($1,$2,$3,'q','a',2,'exam')`,
    /generated_answers_module_matches_subject/, [alice.id, python.id, osMod1.id]));
});
await ok("user cannot update answers (no grant)", async () => {
  await as(alice.id, () => rejects(
    "update public.generated_answers set answer='x'", /permission denied/));
});
await ok("other user cannot delete the answer (0 rows)", async () => {
  await as(bob.id, async () => {
    const r = await q("delete from public.generated_answers where id=$1 returning id", [answerId]);
    assert(r.length === 0);
  });
});

console.log("\nSaved answers");
await ok("user can save own answer once; duplicate rejected", async () => {
  await as(alice.id, async () => {
    await q("insert into public.saved_answers (user_id, generated_answer_id) values ($1,$2)", [alice.id, answerId]);
    await rejects(
      "insert into public.saved_answers (user_id, generated_answer_id) values ($1,$2)",
      /saved_answers_user_answer_unique/, [alice.id, answerId]);
  });
});
await ok("user cannot save someone else's answer", async () => {
  await as(bob.id, () => rejects(
    "insert into public.saved_answers (user_id, generated_answer_id) values ($1,$2)",
    /row-level security/, [bob.id, answerId]));
});
await ok("deleting the answer cascades to the bookmark", async () => {
  await as(alice.id, async () => {
    await q("insert into public.saved_answers (user_id, generated_answer_id) values ($1,$2)", [alice.id, answerId]);
    await q("delete from public.generated_answers where id=$1", [answerId]);
    const r = await q("select 1 from public.saved_answers");
    assert(r.length === 0);
  });
});

console.log("\nQuizzes & attempts");
const quizId = await asCommit(alice.id, async () => {
  const r = await q(
    `insert into public.quizzes (user_id, subject_id, module_id, difficulty, question_count, quiz_data)
     values ($1,$2,$3,'medium',5,'{"questions":[]}') returning id`, [alice.id, python.id, pyMod1.id]);
  return r[0].id;
});
await ok("invalid difficulty rejected", async () => {
  await as(alice.id, () => rejects(
    `insert into public.quizzes (user_id, subject_id, module_id, difficulty, question_count)
     values ($1,$2,$3,'insane',5)`, /quizzes_difficulty_valid/, [alice.id, python.id, pyMod1.id]));
});
await ok("non-positive question_count rejected", async () => {
  await as(alice.id, () => rejects(
    `insert into public.quizzes (user_id, subject_id, module_id, difficulty, question_count)
     values ($1,$2,$3,'easy',0)`, /quizzes_question_count_valid/, [alice.id, python.id, pyMod1.id]));
});
await ok("other users cannot see the quiz", async () => {
  await as(bob.id, async () => {
    assert((await q("select 1 from public.quizzes")).length === 0);
  });
});
await ok("owner can create an attempt; others cannot", async () => {
  await as(alice.id, async () => {
    await q("insert into public.quiz_attempts (quiz_id, user_id, total_questions) values ($1,$2,5)", [quizId, alice.id]);
  });
  await as(bob.id, () => rejects(
    "insert into public.quiz_attempts (quiz_id, user_id, total_questions) values ($1,$2,5)",
    /row-level security/, [quizId, bob.id]));
});
await ok("negative score / score > total rejected", async () => {
  await as(alice.id, () => rejects(
    "insert into public.quiz_attempts (quiz_id, user_id, total_questions, score) values ($1,$2,5,-1)",
    /quiz_attempts_score_valid/, [quizId, alice.id]));
  await as(alice.id, () => rejects(
    "insert into public.quiz_attempts (quiz_id, user_id, total_questions, score) values ($1,$2,5,6)",
    /quiz_attempts_score_valid/, [quizId, alice.id]));
});
await ok("owner can complete an attempt; attempts hidden from others", async () => {
  await as(alice.id, async () => {
    const [a] = await q(
      "insert into public.quiz_attempts (quiz_id, user_id, total_questions) values ($1,$2,5) returning id",
      [quizId, alice.id]);
    const r = await q(
      "update public.quiz_attempts set score=4, completed_at=now(), answers='[{\"q\":0}]' where id=$1 returning score",
      [a.id]);
    assert(r[0].score === 4);
    await rejects("update public.quiz_attempts set user_id=$1 where id=$2", /permission denied/, [bob.id, a.id]);
  });
  await as(bob.id, async () => {
    assert((await q("select 1 from public.quiz_attempts")).length === 0);
  });
});

console.log("\nAcademic integrity & cascade safety");
await ok("duplicate semester / subject / module combinations rejected", async () => {
  await rejects("insert into public.semesters (scheme_id, branch_id, number) values ($1,$2,3)",
    /semesters_scheme_branch_number_unique/, [scheme_id, branch_id]);
  await rejects(
    "insert into public.subjects (scheme_id, branch_id, semester_id, name) values ($1,$2,$3,'Programming in Python')",
    /subjects_semester_name_unique/, [scheme_id, branch_id, semester_id]);
  await rejects(
    "insert into public.subjects (scheme_id, branch_id, semester_id, name, code) values ($1,$2,$3,'Other','BPLCK105B')",
    /subjects_semester_code_unique_idx/, [scheme_id, branch_id, semester_id]);
  await rejects("insert into public.modules (subject_id, number, name) values ($1,1,'dup')",
    /modules_subject_number_unique/, [python.id]);
});
await ok("invalid semester / module numbers and branch codes rejected", async () => {
  // Phase 32 widened the semester range to 1..12; 13 is still rejected.
  await rejects("insert into public.semesters (scheme_id, branch_id, number) values ($1,$2,13)",
    /semesters_number_valid/, [scheme_id, branch_id]);
  await rejects("insert into public.modules (subject_id, number, name) values ($1,0,'x')",
    /modules_number_positive/, [python.id]);
  await rejects("insert into public.branches (name, code) values ('x','cse')", /branches_code_format/);
});
await ok("subject's semester must belong to its scheme+branch", async () => {
  await rejects(
    "insert into public.subjects (scheme_id, branch_id, semester_id, name) values ($1,$2,$3,'Mismatch')",
    /subjects_semester_matches_scheme_branch/, [scheme_id, branch_id, other_semester_id]);
});
await ok("deleting academic rows referenced by student data is blocked (no cascade)", async () => {
  await rejects("delete from public.subjects where id=$1", /violates foreign key/, [python.id]);
  await rejects("delete from public.modules where id=$1", /violates foreign key/, [pyMod1.id]);
  await rejects("delete from public.semesters where id=$1", /violates foreign key/, [semester_id]);
  await rejects("delete from public.schemes where id=$1", /violates foreign key/, [scheme_id]);
  const quizzes = await q("select count(*)::int c from public.quizzes");
  assert(quizzes[0].c === 1, "student data lost");
});
await ok("RLS is enabled on every public table", async () => {
  const rows = await q(
    "select relname from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and relkind='r' and not relrowsecurity");
  assert(rows.length === 0, `RLS off on: ${rows.map((r) => r.relname).join(", ")}`);
});
await ok("anon has no privileges on any public table", async () => {
  const rows = await q(
    "select table_name, privilege_type from information_schema.role_table_grants where grantee='anon' and table_schema='public'");
  assert(rows.length === 0, JSON.stringify(rows));
});


// ---------------------------------------------------------------------------
// AI usage (Phase 6)
// ---------------------------------------------------------------------------
console.log("\nAI usage");
await ok("users can insert and count their own ai_usage rows only", async () => {
  await asCommit(alice.id, async () => {
    await q("insert into public.ai_usage (user_id, operation) values ($1,'answer'),($1,'answer'),($1,'quiz')", [alice.id]);
  });
  await as(alice.id, async () => {
    const mine = await q("select count(*)::int c from public.ai_usage where operation='answer'");
    assert(mine[0].c === 2, `alice sees ${mine[0].c}`);
  });
  await as(bob.id, async () => {
    const theirs = await q("select count(*)::int c from public.ai_usage");
    assert(theirs[0].c === 0, `bob sees ${theirs[0].c}`);
  });
});
await ok("ai_usage rejects rows for other users and unknown operations", async () => {
  await as(bob.id, async () => {
    await rejects("insert into public.ai_usage (user_id, operation) values ($1,'answer')", /row-level security/, [alice.id]);
  });
  await as(alice.id, async () => {
    await rejects("insert into public.ai_usage (user_id, operation) values ($1,'essay')", /ai_usage_operation_check/, [alice.id]);
  });
});
await ok("ai_usage is append-only for users (no update/delete privilege)", async () => {
  await as(alice.id, async () => {
    await rejects("delete from public.ai_usage where user_id=$1", /permission denied/, [alice.id]);
  });
  await as(alice.id, async () => {
    await rejects("update public.ai_usage set created_at=now() where user_id=$1", /permission denied/, [alice.id]);
  });
});

console.log("\nAdmin role & document_sources (Phase 11A)");
await ok("profiles.role defaults to student for existing and new users", async () => {
  const rows = await q("select role from public.profiles where id in ($1,$2)", [alice.id, bob.id]);
  assert(rows.length === 2 && rows.every((r) => r.role === "student"), JSON.stringify(rows));
});
await ok("role accepts only student|admin", async () => {
  await rejects("update public.profiles set role='superuser' where id=$1", /profiles_role_valid/, [alice.id]);
});
await ok("students cannot change their own role (column privilege)", async () => {
  await as(alice.id, () => rejects("update public.profiles set role='admin' where id=$1", /permission denied/, [alice.id]));
  const r = await q("select role from public.profiles where id=$1", [alice.id]);
  assert(r[0].role === "student");
});
await ok("students still update the Phase 10 columns", async () => {
  await as(alice.id, async () => {
    const r = await q("update public.profiles set full_name='Alice K' where id=$1 returning full_name, role", [alice.id]);
    assert(r.length === 1 && r[0].full_name === "Alice K" && r[0].role === "student");
  });
});
await ok("is_admin() reflects the caller only", async () => {
  await q("update public.profiles set role='admin' where id=$1", [bob.id]);
  await as(alice.id, async () => assert((await q("select public.is_admin() a"))[0].a === false));
  await as(bob.id, async () => assert((await q("select public.is_admin() a"))[0].a === true));
  await as(null, () => rejects("select public.is_admin()", /permission denied/));
});
const CK = "a".repeat(64);
// Base scope of the seeded 2022/CSE/sem-3 subjects (python, os) — filled from `python`.
const [pyScope] = await q("select scheme_id, branch_id, semester_id from public.subjects where id=$1", [python.id]);
const SCOPE = [pyScope.scheme_id, pyScope.branch_id, pyScope.semester_id];
const docCols = "scheme_id, branch_id, semester_id, subject_id, module_id, document_type, title, original_filename, storage_key, file_size, mime_type, sha256, uploaded_by";
let keyN = 0;
/** INSERT helper: returns the SQL + params for one document. */
function docInsert({ subject = null, module = null, type, sha = null, mime = "application/pdf", user = bob.id, extra = "", extraVals = [] }) {
  keyN++;
  const cols = docCols + (extra ? ", " + extra : "");
  const base = [...SCOPE, subject, module, type, `Doc ${keyN}`, `doc-${keyN}.pdf`, `k/${keyN}`, 10, mime, sha, user];
  const ph = [...base, ...extraVals].map((_, i) => `$${i + 1}`).join(",");
  return [`insert into public.document_sources (${cols}) values (${ph}) returning *`, [...base, ...extraVals]];
}
const insertDoc = (o) => q(...docInsert(o)).then((r) => r[0]);
const rejectDoc = (o, re) => rejects(...[docInsert(o)[0], re, docInsert(o)[1]]);

await ok("10. legacy documents survive the 11A.1 migration with back-filled scope and mapped statuses", async () => {
  const [d] = await q("select * from public.document_sources where id=$1", [LEGACY_DOC_ID]);
  assert(d, "legacy row missing");
  assert(d.scheme_id && d.branch_id && d.semester_id, "scope not back-filled");
  const [s] = await q("select scheme_id, branch_id, semester_id, id from public.subjects where code = 'BCS303' limit 1");
  assert(d.semester_id === s.semester_id && d.scheme_id === s.scheme_id && d.branch_id === s.branch_id, "scope mismatch");
  assert(d.subject_id === null && d.admin_notes.includes(s.id), "legacy syllabus detached from subject, subject kept in admin_notes");
  assert(d.title === "Old Syllabus.pdf" && d.original_filename === "Old Syllabus.pdf", "title/filename");
  assert(d.storage_key === "documents/legacy/syllabus.pdf" && d.sha256 === LEGACY_SHA, "storage key / hash changed");
  // 11B resets the mapped "ready" to pending: no extraction exists for it yet.
  assert(d.publication_status === "draft" && d.processing_status === "pending" && d.analysis_enabled === true, JSON.stringify(d));
  const [qp] = await q("select * from public.document_sources where id=$1", [LEGACY_QP_ID]);
  assert(qp.document_type === "pyq" && qp.exam_session === "jun" && qp.exam_year === 2023 && qp.processing_status === "pending", JSON.stringify(qp));
  assert(qp.subject_id === s.id, "legacy pyq keeps its subject");
});
await ok("11/12. student cannot read/insert/update document_sources", async () => {
  await as(alice.id, () => rejectDoc({ type: "syllabus", sha: CK, user: alice.id }, /row-level security/));
  await as(alice.id, async () => assert((await q("select count(*)::int c from public.document_sources"))[0].c === 0));
  await as(alice.id, async () => assert((await q("update public.document_sources set publication_status='published' where id=$1 returning id", [LEGACY_DOC_ID])).length === 0));
});
let docId;
await ok("1/21. admin can insert a semester-level syllabus; defaults draft/pending/analysis on", async () => {
  docId = await asCommit(bob.id, async () => {
    const r = await insertDoc({ type: "syllabus", sha: CK });
    assert(r.subject_id === null && r.module_id === null, "syllabus must be semester-level");
    assert(r.publication_status === "draft" && r.processing_status === "pending" && r.analysis_enabled === true && r.source_type === "unknown", JSON.stringify(r));
    return r.id;
  });
});
await ok("admin cannot insert on behalf of another user", async () => {
  await as(bob.id, () => rejectDoc({ type: "syllabus", sha: "b".repeat(64), user: alice.id }, /row-level security/));
});
await ok("2/3. syllabus cannot have subject_id or module_id", async () => {
  await rejectDoc({ type: "syllabus", subject: python.id }, /document_sources_scope_matches_type/);
  await rejectDoc({ type: "syllabus", subject: python.id, module: pyMod1.id }, /document_sources_scope_matches_type/);
});
await ok("4/5/6. pyq works with or without subject, never with module; exam metadata optional", async () => {
  const a = await insertDoc({ type: "pyq" });
  assert(a.subject_id === null && a.exam_year === null && a.exam_session === null);
  const b = await insertDoc({ type: "pyq", subject: python.id, extra: "exam_year, exam_session", extraVals: [2025, "jan"] });
  assert(b.subject_id === python.id && b.exam_year === 2025 && b.exam_session === "jan");
  await rejectDoc({ type: "pyq", subject: python.id, module: pyMod1.id }, /document_sources_scope_matches_type/);
  await rejectDoc({ type: "pyq", extra: "exam_session", extraVals: ["march"] }, /document_sources_exam_session_valid/);
  await rejectDoc({ type: "pyq", extra: "exam_year", extraVals: [1999] }, /document_sources_exam_year_valid/);
  // exam metadata is only for pyq
  await rejectDoc({ type: "syllabus", extra: "exam_year", extraVals: [2024] }, /document_sources_exam_metadata_only_for_pyq/);
  await rejectDoc({ type: "important_questions", extra: "exam_session", extraVals: ["jun"] }, /document_sources_exam_metadata_only_for_pyq/);
});
await ok("7. important_questions at semester, subject and module level", async () => {
  const a = await insertDoc({ type: "important_questions", mime: "image/jpeg" });
  const b = await insertDoc({ type: "important_questions", subject: python.id, mime: "image/png" });
  const c = await insertDoc({ type: "important_questions", subject: python.id, module: pyMod1.id });
  assert(a.subject_id === null && b.subject_id === python.id && c.module_id === pyMod1.id);
});
await ok("8. module cannot exist without subject (any type)", async () => {
  await rejectDoc({ type: "important_questions", module: pyMod1.id }, /document_sources_module_requires_subject|document_sources_module_matches_subject/);
});
await ok("9. academic integrity: module must belong to subject; subject to semester; semester to scheme+branch", async () => {
  await rejectDoc({ type: "important_questions", subject: python.id, module: osMod1.id }, /document_sources_module_matches_subject/);
  const [foreign] = await q("select id from public.subjects where semester_id=$1 limit 1", [other_semester_id]);
  await rejectDoc({ type: "pyq", subject: foreign.id }, /document_sources_subject_matches_semester/);
  keyN++;
  await rejects(`insert into public.document_sources (${docCols}) values ($1,$2,$3,null,null,'syllabus','t','f.pdf',$4,10,'application/pdf',null,$5)`,
    /document_sources_semester_matches_scheme_branch/, [pyScope.scheme_id, pyScope.branch_id, other_semester_id, `k/${keyN}`, bob.id]);
});
await ok("document_sources rejects invalid type/status/mime/hash/source/url/title", async () => {
  await rejectDoc({ type: "notes" }, /document_sources_type_valid|document_sources_scope_matches_type/);
  await rejectDoc({ type: "question_paper" }, /document_sources_type_valid|document_sources_scope_matches_type/);
  await rejectDoc({ type: "syllabus", mime: "application/msword" }, /document_sources_mime_valid/);
  await rejectDoc({ type: "syllabus", sha: "nothex" }, /document_sources_sha256_hex/);
  await rejectDoc({ type: "syllabus", extra: "processing_status", extraVals: ["done"] }, /document_sources_processing_status_valid/);
  await rejectDoc({ type: "syllabus", extra: "publication_status", extraVals: ["live"] }, /document_sources_publication_status_valid/);
  await rejectDoc({ type: "syllabus", extra: "source_type", extraVals: ["random"] }, /document_sources_source_type_valid/);
  await rejectDoc({ type: "syllabus", extra: "source_url", extraVals: ["javascript:alert(1)"] }, /document_sources_source_url_format/);
  keyN++;
  await rejects(`insert into public.document_sources (${docCols}) values ($1,$2,$3,null,null,'syllabus','   ','f.pdf',$4,10,'application/pdf',null,$5)`,
    /document_sources_title_length/, [...SCOPE, `k/${keyN}`, bob.id]);
  await rejectDoc({ type: "syllabus", extra: "error_message", extraVals: ["x"] }, /document_sources_error_only_when_failed/);
});
await ok("18. duplicate sha256 per semester rejected; NULL sha256 rows never collide", async () => {
  await rejectDoc({ type: "pyq", subject: python.id, sha: CK }, /document_sources_semester_sha256_unique_idx/);
  const [foreign] = await q("select id from public.subjects where semester_id=$1 limit 1", [other_semester_id]);
  keyN++;
  const [sc] = await q("select scheme_id, branch_id from public.semesters where id=$1", [other_semester_id]);
  const r = await q(`insert into public.document_sources (${docCols}) values ($1,$2,$3,$4,null,'pyq','t','f.pdf',$5,10,'application/pdf',$6,$7) returning id`,
    [sc.scheme_id, sc.branch_id, other_semester_id, foreign.id, `k/${keyN}`, CK, bob.id]);
  assert(r.length === 1, "same bytes in another semester are allowed");
  await insertDoc({ type: "syllabus" });
  await insertDoc({ type: "syllabus" });
});
await ok("22/23/24/25. lifecycle: admin publishes and archives via scoped UPDATE; students cannot; scope/storage not updatable", async () => {
  await as(bob.id, async () => {
    const r = await q("update public.document_sources set publication_status='published' where id=$1 returning publication_status", [docId]);
    assert(r[0].publication_status === "published");
    const r2 = await q("update public.document_sources set publication_status='archived', admin_notes='old' where id=$1 returning publication_status, admin_notes", [docId]);
    assert(r2[0].publication_status === "archived" && r2[0].admin_notes === "old");
    const r3 = await q("select id from public.document_sources where id=$1", [docId]);
    assert(r3.length === 1, "archived row still exists (recoverable)");
  });
  for (const sql of [
    "update public.document_sources set semester_id=$2 where id=$1",
    "update public.document_sources set storage_key='x' where id=$1",
    "update public.document_sources set analysis_enabled=false where id=$1",
    "update public.document_sources set subject_id=null where id=$1",
    // (DELETE became admin-only in Phase 11D — covered in its own block below.)
  ]) {
    await as(bob.id, () => rejects(sql, /permission denied/, sql.includes("$2") ? [docId, other_semester_id] : [docId]));
  }
  await as(alice.id, async () => {
    assert((await q("update public.document_sources set publication_status='published' where id=$1 returning id", [docId])).length === 0);
  });
  // Phase 11D: DELETE is granted but RLS restricts it to admins → 0 rows for a student.
  await as(alice.id, async () => assert((await q("delete from public.document_sources where id=$1 returning id", [docId])).length === 0));
  assert((await q("select count(*)::int c from public.document_sources where id=$1", [docId]))[0].c === 1);
});
console.log("\nDocument processing (Phase 11B)");
await ok("10. document_extractions exists with the expected columns; document_sources accepts docx + skipped", async () => {
  const cols = (await q("select column_name from information_schema.columns where table_schema='public' and table_name='document_extractions'")).map((r) => r.column_name);
  for (const c of ["id", "document_id", "extraction_status", "extraction_method", "extracted_text", "page_count", "character_count", "word_count", "language", "text_quality_score", "ocr_pages", "source_sha256", "error_code", "error_message", "processed_at", "created_at", "updated_at"]) assert(cols.includes(c), `${c} missing`);
  keyN++;
  await asCommit(bob.id, async () => {
    const [d] = await q(`insert into public.document_sources (${docCols}) values ($1,$2,$3,null,null,'syllabus','Docx syllabus','s.docx',$4,10,'application/vnd.openxmlformats-officedocument.wordprocessingml.document',null,$5) returning mime_type, processing_status`,
      [scheme_id, branch_id, semester_id, `k/${keyN}`, bob.id]);
    assert(d.mime_type.endsWith("wordprocessingml.document") && d.processing_status === "pending");
  });
  keyN++;
  await as(bob.id, () => rejects(`insert into public.document_sources (${docCols}) values ($1,$2,$3,null,null,'syllabus','Doc','s.doc',$4,10,'application/msword',null,$5)`, /document_sources_mime_valid/, [scheme_id, branch_id, semester_id, `k/${keyN}`, bob.id]));
  await asCommit(bob.id, async () => {
    const r = await q("update public.document_sources set processing_status='skipped' where id=$1 returning processing_status", [docId]);
    assert(r[0].processing_status === "skipped");
    await q("update public.document_sources set processing_status='pending' where id=$1", [docId]);
  });
});
await ok("11/12. extraction references a document; one extraction per document; integrity checks", async () => {
  await as(bob.id, () => rejects("insert into public.document_extractions (document_id) values (gen_random_uuid())", /foreign key/));
  await asCommit(bob.id, async () => {
    const [e] = await q("insert into public.document_extractions (document_id) values ($1) returning *", [docId]);
    assert(e.extraction_status === "pending" && e.character_count === 0 && e.updated_at);
  });
  await as(bob.id, () => rejects("insert into public.document_extractions (document_id) values ($1)", /duplicate key|unique/, [docId]));
  await as(bob.id, () => rejects("update public.document_extractions set extraction_status='completed' where document_id=$1", /document_extractions_completed_has_text/, [docId]));
  await as(bob.id, () => rejects("update public.document_extractions set extraction_method='ai_magic' where document_id=$1", /document_extractions_method_valid/, [docId]));
  await as(bob.id, () => rejects("update public.document_extractions set text_quality_score=101 where document_id=$1", /document_extractions_quality_range/, [docId]));
  await as(bob.id, () => rejects("update public.document_extractions set error_message='x' where document_id=$1", /document_extractions_error_only_when_failed/, [docId]));
  await asCommit(bob.id, async () => {
    const [e] = await q("update public.document_extractions set extraction_status='completed', extraction_method='pdf_native', extracted_text='MODULE 1', character_count=8, word_count=2, text_quality_score=90, processed_at=now() where document_id=$1 returning extraction_status, updated_at > created_at as bumped", [docId]);
    assert(e.extraction_status === "completed" && e.bumped === true, JSON.stringify(e));
  });
});
await ok("13-17. students cannot read/insert/update/delete extractions; admins can read; nobody can delete", async () => {
  await as(alice.id, async () => assert((await q("select count(*)::int c from public.document_extractions"))[0].c === 0));
  await as(alice.id, async () => assert((await q("select id from public.document_extractions where document_id=$1", [docId])).length === 0));
  await as(alice.id, () => rejects("insert into public.document_extractions (document_id) values ($1)", /row-level security/, [docId]));
  await as(alice.id, async () => assert((await q("update public.document_extractions set extracted_text='hacked' where document_id=$1 returning id", [docId])).length === 0));
  await as(alice.id, () => rejects("delete from public.document_extractions where document_id=$1", /permission denied/, [docId]));
  await as(bob.id, () => rejects("delete from public.document_extractions where document_id=$1", /permission denied/, [docId]));
  await as(null, () => rejects("select * from public.document_extractions", /permission denied/));
  await as(bob.id, async () => assert((await q("select extracted_text from public.document_extractions where document_id=$1", [docId]))[0].extracted_text === "MODULE 1"));
  const scols = (await q("select column_name from information_schema.columns where table_schema='public' and table_name='student_documents'")).map((r) => r.column_name);
  assert(!scols.includes("extracted_text"));
});
console.log("\nStudent Corner foundation (Phase 11A.1)");
// alice is onboarded into (scheme_id, branch_id, semester_id) = 2022/CSE/sem 3 (see profiles tests).
// bob is admin. Build: published in-scope subject doc, published semester-wide doc, draft in-scope,
// archived in-scope, published out-of-scope (ISE sem 3).
const [sc2] = await q("select scheme_id, branch_id from public.semesters where id=$1", [other_semester_id]);
const pubIn = await insertDoc({ type: "pyq", subject: python.id, extra: "publication_status, admin_notes, exam_year, exam_session", extraVals: ["published", "top secret", 2025, "jan"] });
const pubSem = await insertDoc({ type: "syllabus", extra: "publication_status", extraVals: ["published"] });
const draftIn = await insertDoc({ type: "important_questions", subject: python.id, module: pyMod1.id, extra: "publication_status", extraVals: ["draft"] });
const archIn = await insertDoc({ type: "pyq", extra: "publication_status", extraVals: ["archived"] });
keyN++;
const [pubOut] = await q(`insert into public.document_sources (${docCols}, publication_status) values ($1,$2,$3,null,null,'syllabus','Other sem','f.pdf',$4,10,'application/pdf',null,$5,'published') returning id`,
  [sc2.scheme_id, sc2.branch_id, other_semester_id, `k/${keyN}`, bob.id]);

await ok("35/36/37/38-40. student_documents returns only PUBLISHED rows in the student's own scope", async () => {
  await as(alice.id, async () => {
    const rows = await q("select id from public.student_documents order by created_at");
    const ids = rows.map((r) => r.id);
    assert(ids.includes(pubIn.id) && ids.includes(pubSem.id), "published in-scope rows visible");
    assert(!ids.includes(draftIn.id), "draft hidden");
    assert(!ids.includes(archIn.id), "archived hidden");
    assert(!ids.includes(pubOut.id), "other semester/branch hidden");
    assert(ids.every((id) => [pubIn.id, pubSem.id].includes(id)), "nothing else leaks");
  });
});
await ok("41. student cannot read a draft/out-of-scope document by id, nor touch document_sources directly", async () => {
  await as(alice.id, async () => {
    assert((await q("select id from public.student_documents where id=$1", [draftIn.id])).length === 0);
    assert((await q("select id from public.student_documents where id=$1", [pubOut.id])).length === 0);
    assert((await q("select id from public.student_documents where id=$1", [pubIn.id])).length === 1);
  });
  // base table: RLS yields zero rows for students (even for published docs) — admin_notes is unreachable
  await as(alice.id, async () => assert((await q("select admin_notes from public.document_sources where id=$1", [pubIn.id])).length === 0));
});
await ok("44. student_documents exposes no admin-only columns", async () => {
  const cols = (await q("select column_name from information_schema.columns where table_schema='public' and table_name='student_documents'")).map((r) => r.column_name);
  for (const c of ["admin_notes", "storage_key", "sha256", "uploaded_by", "error_message", "original_filename", "source_url", "processing_status", "analysis_enabled", "publication_status"]) assert(!cols.includes(c), `${c} exposed`);
  for (const c of ["id", "title", "document_type", "subject_id", "module_id", "exam_year", "exam_session", "mime_type"]) assert(cols.includes(c), `${c} missing`);
});
await ok("42/43. subject filtering: subject rows plus semester-wide rows (subject_id is null) are distinguishable", async () => {
  await as(alice.id, async () => {
    const subjectOnly = await q("select id from public.student_documents where subject_id=$1", [python.id]);
    assert(subjectOnly.length === 1 && subjectOnly[0].id === pubIn.id);
    const withSemesterWide = await q("select id, subject_id from public.student_documents where subject_id=$1 or subject_id is null", [python.id]);
    assert(withSemesterWide.length === 2 && withSemesterWide.some((r) => r.subject_id === null));
  });
});
await ok("45/46/47. get_student_document_key: key for published in-scope docs only; NULL for draft, archived, other scope; anon denied", async () => {
  await as(alice.id, async () => {
    assert((await q("select public.get_student_document_key($1) k", [pubIn.id]))[0].k === pubIn.storage_key);
    assert((await q("select public.get_student_document_key($1) k", [draftIn.id]))[0].k === null);
    assert((await q("select public.get_student_document_key($1) k", [archIn.id]))[0].k === null);
    assert((await q("select public.get_student_document_key($1) k", [pubOut.id]))[0].k === null);
  });
  await as(null, () => rejects("select public.get_student_document_key($1)", /permission denied/, [pubIn.id]));
  // a user who is NOT onboarded sees nothing
  await q("update public.profiles set onboarding_completed=false where id=$1", [bob.id]);
  await as(bob.id, async () => {
    assert((await q("select count(*)::int c from public.student_documents"))[0].c === 0);
    assert((await q("select public.get_student_document_key($1) k", [pubIn.id]))[0].k === null);
  });
});
await ok("student view is read-only and students still cannot write document_sources", async () => {
  await as(alice.id, () => rejects("update public.student_documents set title='x' where id=$1", /permission denied|cannot update|not updatable|does not exist/, [pubIn.id]));
  await as(alice.id, async () => assert((await q("update public.document_sources set publication_status='archived' where id=$1 returning id", [pubIn.id])).length === 0));
  await as(alice.id, () => rejects("insert into public.document_sources (id) values (gen_random_uuid())", /permission denied|null value|row-level/));
});
await ok("14. legacy R2 references intact after all migrations", async () => {
  const [d] = await q("select storage_key, sha256 from public.document_sources where id=$1", [LEGACY_DOC_ID]);
  assert(d.storage_key === "documents/legacy/syllabus.pdf" && d.sha256 === LEGACY_SHA);
});
await ok("anon has no access to document_sources", async () => {
  await as(null, () => rejects("select * from public.document_sources", /permission denied/));
});
console.log("\nImportant questions (Phase 11C)");
const [pyMod2] = await q("select id from public.modules where subject_id = $1 and number = 2", [python.id]);
const [otherSubj] = await q("select id from public.subjects where semester_id = $1 limit 1", [other_semester_id]);
const [otherMod] = await q("select id from public.modules where subject_id = $1 limit 1", [otherSubj.id]);
const IQ_COLS = "scheme_id, branch_id, semester_id, subject_id, module_id, question, marks, priority, source_type, publication_status";
const iq = (over = {}) => {
  const v = { scheme_id, branch_id, semester_id, subject_id: python.id, module_id: pyMod1.id, question: "Explain the concept of abstract data types.", marks: 10, priority: "very_important", source_type: "admin_manual", publication_status: "draft", ...over };
  return [v.scheme_id, v.branch_id, v.semester_id, v.subject_id, v.module_id, v.question, v.marks, v.priority, v.source_type, v.publication_status];
};
const IQ_INSERT = `insert into public.important_questions (${IQ_COLS}) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) returning *`;
const HASH = "a".repeat(64);
await ok("tables/view exist with the expected columns", async () => {
  const cols = (await q("select column_name from information_schema.columns where table_schema='public' and table_name='important_questions'")).map((r) => r.column_name);
  for (const c of ["id", "scheme_id", "branch_id", "semester_id", "subject_id", "module_id", "question", "marks", "priority", "source_type", "source_document_id", "generation_run_id", "ai_confidence", "publication_status", "created_at", "updated_at"]) assert(cols.includes(c), `${c} missing`);
  const gcols = (await q("select column_name from information_schema.columns where table_schema='public' and table_name='important_question_generations'")).map((r) => r.column_name);
  for (const c of ["id", "scheme_id", "branch_id", "semester_id", "subject_id", "status", "model_provider", "model_name", "source_document_count", "syllabus_document_count", "pyq_document_count", "input_hash", "error_code", "created_at", "completed_at"]) assert(gcols.includes(c), `${c} missing`);
  const vcols = (await q("select column_name from information_schema.columns where table_schema='public' and table_name='student_important_questions'")).map((r) => r.column_name);
  for (const c of ["source_type", "source_document_id", "generation_run_id", "ai_confidence", "evidence", "admin_notes", "publication_status", "created_by"]) assert(!vcols.includes(c), `${c} exposed to students`);
  for (const c of ["id", "scheme_id", "branch_id", "semester_id", "subject_id", "module_id", "question", "marks", "priority", "created_at", "updated_at"]) assert(vcols.includes(c), `${c} missing from view`);
  const idx = (await q("select indexname from pg_indexes where schemaname='public' and tablename in ('important_questions','important_question_generations')")).map((r) => r.indexname);
  for (const i of ["important_questions_student_scope_idx", "important_questions_admin_subject_idx", "iq_generations_one_active_per_subject_idx", "iq_generations_subject_hash_idx"]) assert(idx.includes(i), `${i} missing`);
});
let iqDraft, iqPub, iqArch, iqOut;
await ok("admin inserts questions; CHECK constraints reject bad priority/source/status/marks/blank/oversized question", async () => {
  await asCommit(bob.id, async () => {
    [iqDraft] = await q(IQ_INSERT, iq());
    [iqPub] = await q(IQ_INSERT, iq({ publication_status: "published", question: "Define arrays and describe row-major representation.", marks: 5, priority: "important" }));
    [iqArch] = await q(IQ_INSERT, iq({ publication_status: "archived", question: "Archived question.", marks: null, priority: "frequently_asked" }));
    assert(iqDraft.source_type === "admin_manual" && iqDraft.publication_status === "draft" && iqDraft.updated_at);
  });
  const [sc2] = await q("select scheme_id, branch_id from public.semesters where id=$1", [other_semester_id]);
  await asCommit(bob.id, async () => {
    [iqOut] = await q(IQ_INSERT, iq({ scheme_id: sc2.scheme_id, branch_id: sc2.branch_id, semester_id: other_semester_id, subject_id: otherSubj.id, module_id: otherMod.id, publication_status: "published", question: "Other-scope published question." }));
  });
  await as(bob.id, () => rejects(IQ_INSERT, /important_questions_priority_valid/, iq({ priority: "urgent" })));
  await as(bob.id, () => rejects(IQ_INSERT, /important_questions_source_type_valid/, iq({ source_type: "hacker" })));
  await as(bob.id, () => rejects(IQ_INSERT, /important_questions_publication_status_valid/, iq({ publication_status: "live" })));
  await as(bob.id, () => rejects(IQ_INSERT, /important_questions_marks_valid/, iq({ marks: 11 })));
  await as(bob.id, () => rejects(IQ_INSERT, /important_questions_marks_valid/, iq({ marks: -5 })));
  await as(bob.id, () => rejects(IQ_INSERT, /important_questions_question_not_blank/, iq({ question: "   " })));
  await as(bob.id, () => rejects(IQ_INSERT, /important_questions_question_length/, iq({ question: "x".repeat(2001) })));
  await as(bob.id, () => rejects(IQ_INSERT, /important_questions_ai_rows_have_run/, iq({ source_type: "ai_generated" })));
});
await ok("composite FKs: module must belong to subject, subject to semester, semester to scheme/branch", async () => {
  await as(bob.id, () => rejects(IQ_INSERT, /important_questions_module_matches_subject/, iq({ module_id: osMod1.id })));
  await as(bob.id, () => rejects(IQ_INSERT, /important_questions_subject_matches_semester|important_questions_module_matches_subject/, iq({ subject_id: otherSubj.id, module_id: otherMod.id })));
  await as(bob.id, () => rejects(IQ_INSERT, /important_questions_semester_matches_scheme_branch|important_questions_subject_matches_semester/, iq({ semester_id: other_semester_id })));
  await as(bob.id, () => rejects(IQ_INSERT, /foreign key/, iq({ module_id: "00000000-0000-0000-0000-000000000000" })));
});
let genId;
await ok("generation runs: constraints, one active run per subject, error only when failed, completed_at consistency", async () => {
  await asCommit(bob.id, async () => {
    [{ id: genId }] = await q("insert into public.important_question_generations (scheme_id, branch_id, semester_id, subject_id, input_hash, prompt_version, status) values ($1,$2,$3,$4,$5,'v1','processing') returning id", [scheme_id, branch_id, semester_id, python.id, HASH]);
  });
  await as(bob.id, () => rejects("insert into public.important_question_generations (scheme_id, branch_id, semester_id, subject_id, input_hash, prompt_version) values ($1,$2,$3,$4,$5,'v1')", /iq_generations_one_active_per_subject_idx|duplicate key/, [scheme_id, branch_id, semester_id, python.id, HASH]));
  await as(bob.id, () => rejects("insert into public.important_question_generations (scheme_id, branch_id, semester_id, subject_id, input_hash, prompt_version) values ($1,$2,$3,$4,'nothex','v1')", /iq_generations_input_hash_format/, [scheme_id, branch_id, semester_id, os.id]));
  await as(bob.id, () => rejects("insert into public.important_question_generations (scheme_id, branch_id, semester_id, subject_id, input_hash, prompt_version, status) values ($1,$2,$3,$4,$5,'v1','running')", /iq_generations_status_valid/, [scheme_id, branch_id, semester_id, os.id, HASH]));
  await as(bob.id, () => rejects("insert into public.important_question_generations (scheme_id, branch_id, semester_id, subject_id, input_hash, prompt_version) values ($1,$2,$3,$4,$5,'v1')", /iq_generations_subject_matches_semester/, [scheme_id, branch_id, semester_id, otherSubj.id, HASH]));
  await as(bob.id, () => rejects("update public.important_question_generations set error_code='x' where id=$1", /iq_generations_error_only_when_failed/, [genId]));
  await as(bob.id, () => rejects("update public.important_question_generations set status='completed' where id=$1", /iq_generations_completed_at_when_done/, [genId]));
  await asCommit(bob.id, async () => {
    const r = await q("update public.important_question_generations set status='completed', completed_at=now() where id=$1 and status in ('pending','processing') returning id", [genId]);
    assert(r.length === 1);
    // once completed, a new run for the same subject is allowed again
    const [{ id: g2 }] = await q("insert into public.important_question_generations (scheme_id, branch_id, semester_id, subject_id, input_hash, prompt_version, status, error_code, completed_at) values ($1,$2,$3,$4,$5,'v1','failed','generation_failed',now()) returning id", [scheme_id, branch_id, semester_id, python.id, HASH]);
    assert(g2);
  });
  await asCommit(bob.id, async () => {
    const [row] = await q("insert into public.important_questions (scheme_id, branch_id, semester_id, subject_id, module_id, question, priority, source_type, generation_run_id, ai_confidence) values ($1,$2,$3,$4,$5,'AI question','important','ai_generated',$6,80) returning ai_confidence", [scheme_id, branch_id, semester_id, python.id, pyMod2.id, genId]);
    assert(row.ai_confidence === 80);
  });
  await as(bob.id, () => rejects("insert into public.important_questions (scheme_id, branch_id, semester_id, subject_id, module_id, question, priority, source_type, generation_run_id, ai_confidence) values ($1,$2,$3,$4,$5,'AI question','important','ai_generated',$6,101)", /important_questions_confidence_range/, [scheme_id, branch_id, semester_id, python.id, pyMod2.id, genId]));
  await as(bob.id, () => rejects("delete from public.important_question_generations where id=$1", /permission denied/, [genId]));
});
await ok("RLS: students cannot read/insert/update/delete important_questions or generations; anon denied", async () => {
  await as(alice.id, async () => assert((await q("select count(*)::int c from public.important_questions"))[0].c === 0));
  await as(alice.id, async () => assert((await q("select count(*)::int c from public.important_question_generations"))[0].c === 0));
  await as(alice.id, () => rejects(IQ_INSERT, /row-level security/, iq()));
  await as(alice.id, () => rejects(IQ_INSERT, /row-level security/, iq({ source_type: "document_extracted" })));
  await as(alice.id, async () => assert((await q("update public.important_questions set publication_status='published' where id=$1 returning id", [iqDraft.id])).length === 0));
  await as(alice.id, async () => assert((await q("delete from public.important_questions where id=$1 returning id", [iqDraft.id])).length === 0));
  await as(alice.id, () => rejects("insert into public.important_question_generations (scheme_id, branch_id, semester_id, subject_id, input_hash, prompt_version) values ($1,$2,$3,$4,$5,'v1')", /row-level security/, [scheme_id, branch_id, semester_id, os.id, HASH]));
  await as(null, () => rejects("select * from public.important_questions", /permission denied/));
  await as(null, () => rejects("select * from public.student_important_questions", /permission denied/));
});
await ok("student_important_questions: published + own scope only; drafts/archived/other scope/ID guessing hidden; read-only", async () => {
  await as(alice.id, async () => {
    const ids = (await q("select id from public.student_important_questions")).map((r) => r.id);
    assert(ids.includes(iqPub.id), "published in-scope visible");
    assert(!ids.includes(iqDraft.id), "draft hidden");
    assert(!ids.includes(iqArch.id), "archived hidden");
    assert(!ids.includes(iqOut.id), "other scope hidden");
    assert((await q("select id from public.student_important_questions where id=$1", [iqOut.id])).length === 0, "direct id guessing");
    assert((await q("select id from public.student_important_questions where id=$1", [iqDraft.id])).length === 0);
    // forged filters cannot widen: scope predicate is inside the view
    assert((await q("select id from public.student_important_questions where subject_id=$1", [otherSubj.id])).length === 0);
    assert((await q("select id from public.student_important_questions where module_id=$1", [otherMod.id])).length === 0);
    assert((await q("select id from public.student_important_questions where semester_id=$1", [other_semester_id])).length === 0);
  });
  await as(alice.id, () => rejects("update public.student_important_questions set question='x' where id=$1", /permission denied|cannot update|not updatable/, [iqPub.id]));
  await as(alice.id, () => rejects("insert into public.student_important_questions (id) values (gen_random_uuid())", /permission denied|cannot insert|not insertable|null value/));
  await as(alice.id, () => rejects("delete from public.student_important_questions where id=$1", /permission denied|cannot delete|not deletable/, [iqPub.id]));
  // not-onboarded users see nothing
  await q("update public.profiles set onboarding_completed=false where id=$1", [bob.id]);
  await as(bob.id, async () => assert((await q("select count(*)::int c from public.student_important_questions"))[0].c === 0));
});
await ok("admins may delete only drafts; publish/archive via update; updated_at bumps", async () => {
  await asCommit(bob.id, async () => {
    assert((await q("delete from public.important_questions where id=$1 returning id", [iqPub.id])).length === 0, "published not deletable");
    assert((await q("delete from public.important_questions where id=$1 returning id", [iqArch.id])).length === 0, "archived not deletable");
    const [u] = await q("update public.important_questions set publication_status='archived' where id=$1 returning publication_status, updated_at > created_at as bumped", [iqPub.id]);
    assert(u.publication_status === "archived" && u.bumped === true);
    assert((await q("delete from public.important_questions where id=$1 returning id", [iqDraft.id])).length === 1, "draft deletable");
  });
});
console.log("\nDocument deletion (Phase 11D)");
await ok("admins can hard-delete documents; extraction cascades; question links null out; generation history stays", async () => {
  const doc = await insertDoc({ subject: python.id, type: "pyq", sha: "d".repeat(64) });
  await q("insert into public.document_extractions (document_id, extraction_status, extraction_method, extracted_text, character_count, word_count, text_quality_score, processed_at, source_sha256) values ($1,'completed','pdf_native','t',1,1,90,now(),$2)", [doc.id, "d".repeat(64)]);
  const [g] = await q("insert into public.important_question_generations (scheme_id, branch_id, semester_id, subject_id, status, input_hash, prompt_version, error_code, completed_at) values ($1,$2,$3,$4,'failed',$5,'iq-v1','generation_failed',now()) returning id", [...SCOPE, python.id, "f".repeat(64)]);
  const [qq] = await q(IQ_INSERT + "", iq({ publication_status: "published" }));
  await q("update public.important_questions set source_document_id=$1, generation_run_id=$2, source_type='ai_generated' where id=$3", [doc.id, g.id, qq.id]);
  await asCommit(bob.id, async () => {
    const del = await q("delete from public.document_sources where id=$1 returning id", [doc.id]);
    assert(del.length === 1, "admin delete");
  });
  assert((await q("select count(*)::int c from public.document_extractions where document_id=$1", [doc.id]))[0].c === 0, "extraction cascaded");
  const [after] = await q("select source_document_id, generation_run_id, publication_status from public.important_questions where id=$1", [qq.id]);
  assert(after && after.source_document_id === null && after.generation_run_id === g.id && after.publication_status === "published", "question kept, link nulled");
  assert((await q("select count(*)::int c from public.important_question_generations where id=$1", [g.id]))[0].c === 1, "run history kept");
});
await ok("students and anon cannot delete documents or extractions", async () => {
  const doc = await insertDoc({ subject: python.id, type: "pyq", sha: "e".repeat(64) });
  await as(alice.id, async () => assert((await q("delete from public.document_sources where id=$1 returning id", [doc.id])).length === 0));
  await as(alice.id, () => rejects("delete from public.document_extractions where document_id=$1", /permission denied/, [doc.id]));
  await as(bob.id, () => rejects("delete from public.document_extractions where document_id=$1", /permission denied/, [doc.id]), "even admins have no direct extraction delete — only the cascade");
  await as(null, () => rejects("delete from public.document_sources where id=$1", /permission denied/, [doc.id]));
  assert((await q("select count(*)::int c from public.document_sources where id=$1", [doc.id]))[0].c === 1);
});
await ok("archived → draft restore is allowed by the column-scoped update grant", async () => {
  const doc = await insertDoc({ subject: python.id, type: "pyq", sha: null, extra: "publication_status", extraVals: ["archived"] });
  await asCommit(bob.id, async () => {
    const [r] = await q("update public.document_sources set publication_status='draft' where id=$1 returning publication_status", [doc.id]);
    assert(r.publication_status === "draft");
  });
});
await q("update public.profiles set role='student' where id=$1", [bob.id]);

console.log("\nStudy progress (Phase 16)");
const spSubject = (await q("select id from public.subjects where code = 'BCS303' limit 1"))[0];
const spModule = (await q("select id from public.modules where subject_id=$1 order by number limit 1", [spSubject.id]))[0];
const spOtherModule = (await q("select m.id from public.modules m join public.subjects s on s.id = m.subject_id where s.id <> $1 limit 1", [spSubject.id]))[0];
const spKey = `PRACTICE_QUIZ:${spSubject.id}:${spModule.id}`;
await ok("users insert and read their own study_progress rows only; anon sees nothing", async () => {
  await asCommit(alice.id, async () => {
    const r = await q("insert into public.study_progress (user_id, activity_type, task_type, task_key, subject_id, module_id) values ($1,'study_task','PRACTICE_QUIZ',$2,$3,$4) returning completed_on, completed_at", [alice.id, spKey, spSubject.id, spModule.id]);
    assert(r.length === 1 && r[0].completed_on && r[0].completed_at, "server timestamps set");
  });
  await as(alice.id, async () => assert((await q("select count(*)::int c from public.study_progress"))[0].c === 1));
  await as(bob.id, async () => assert((await q("select count(*)::int c from public.study_progress"))[0].c === 0, "bob sees none"));
  await as(null, () => rejects("select count(*) from public.study_progress", /permission denied/));
});
await ok("same task on the same day is unique; next day is a new row (repeatable)", async () => {
  await as(alice.id, () => rejects("insert into public.study_progress (user_id, activity_type, task_type, task_key, subject_id, module_id) values ($1,'study_task','PRACTICE_QUIZ',$2,$3,$4)", /study_progress_once_per_day/, [alice.id, spKey, spSubject.id, spModule.id]));
  await asCommit(alice.id, async () => {
    const r = await q("insert into public.study_progress (user_id, activity_type, task_type, task_key, subject_id, module_id, completed_at, completed_on) values ($1,'study_task','PRACTICE_QUIZ',$2,$3,$4, now() - interval '1 day', (now() - interval '1 day')::date) returning id", [alice.id, spKey, spSubject.id, spModule.id]);
    assert(r.length === 1);
  });
  await as(alice.id, async () => assert((await q("select count(*)::int c from public.study_progress where task_key=$1", [spKey]))[0].c === 2));
});
await ok("study_progress rejects other users, bad types/keys, cross-subject modules and updates", async () => {
  await as(bob.id, () => rejects("insert into public.study_progress (user_id, activity_type, task_key) values ($1,'study_task','REVIEW_SAVED_ANSWERS:-:-')", /row-level security/, [alice.id]));
  await as(alice.id, () => rejects("insert into public.study_progress (user_id, activity_type, task_key) values ($1,'page_view','REVIEW_SAVED_ANSWERS:-:-')", /study_progress_activity_type_valid/, [alice.id]));
  await as(alice.id, () => rejects("insert into public.study_progress (user_id, activity_type, task_type, task_key) values ($1,'study_task','MASTER_EVERYTHING','REVIEW_SAVED_ANSWERS:-:-')", /study_progress_task_type_valid/, [alice.id]));
  await as(alice.id, () => rejects("insert into public.study_progress (user_id, activity_type, task_key) values ($1,'study_task','junk')", /study_progress_task_key_format/, [alice.id]));
  await as(alice.id, () => rejects("insert into public.study_progress (user_id, activity_type, task_key, subject_id, module_id) values ($1,'study_task',$2,$3,$4)", /study_progress_module_matches_subject/, [alice.id, `REVIEW_MODULE:${spSubject.id}:${spOtherModule.id}`, spSubject.id, spOtherModule.id]));
  await as(alice.id, () => rejects("insert into public.study_progress (user_id, activity_type, task_key, module_id) values ($1,'study_task',$2,$3)", /study_progress_module_requires_subject|study_progress_module_matches_subject/, [alice.id, `REVIEW_MODULE:-:${spModule.id}`, spModule.id]));
  await as(alice.id, () => rejects("insert into public.study_progress (user_id, activity_type, task_key, subject_id) values ($1,'study_task',$2,'00000000-0000-4000-8000-000000000099')", /foreign key/, [alice.id, "REVIEW_MODULE:00000000-0000-4000-8000-000000000099:-"]));
  await as(alice.id, () => rejects("update public.study_progress set completed_at = now() where user_id=$1", /permission denied/, [alice.id]));
});
await ok("users can delete (undo) only their own study_progress rows", async () => {
  await as(bob.id, async () => assert((await q("delete from public.study_progress where user_id=$1 returning id", [alice.id])).length === 0));
  await asCommit(alice.id, async () => {
    const r = await q("delete from public.study_progress where task_key=$1 and completed_on = (now() at time zone 'utc')::date returning id", [spKey]);
    assert(r.length === 1, "today's row removed");
  });
  assert((await q("select count(*)::int c from public.study_progress where user_id=$1", [alice.id]))[0].c === 1, "yesterday's history kept");
});


console.log("\nAcademic results (Phase 24)");
const resultSubjects = JSON.stringify([
  { course_code: "BCS301", course_name: "Mathematics", credits: 4, grade: "A" },
  { course_code: "BCS302", course_name: "Audit course", credits: 1, grade: "AU" },
  { course_code: "BCS303", course_name: "Data Structures", credits: 3, grade: "F" },
]);
let academicResultId;
let academicResultVersion;
await ok("manual academic result functions atomically write owned facts with source/status/version defaults", async () => {
  await asCommit(alice.id, async () => {
    const [result] = await q(
      "select * from public.create_academic_result($1, 1, $2::jsonb)",
      [scheme_id, resultSubjects]
    );
    assert(result.user_id === alice.id && result.scheme_id === scheme_id, "owner/scheme stored");
    assert(result.semester_number === 1 && result.source === "MANUAL" && result.status === "RECORDED" && result.version === 1, JSON.stringify(result));
    academicResultId = result.id;
    academicResultVersion = result.version;
    const subjects = await q("select position, course_code, course_name, credits, grade from public.academic_result_subjects where result_id=$1 order by position", [result.id]);
    assert(subjects.length === 3 && subjects[0].position === 1 && subjects[2].grade === "F", JSON.stringify(subjects));
  });
});
await ok("academic result RLS is private; anon has no access", async () => {
  await as(alice.id, async () => {
    assert((await q("select id from public.academic_results where id=$1", [academicResultId])).length === 1);
    assert((await q("select id from public.academic_result_subjects where result_id=$1", [academicResultId])).length === 3);
  });
  await as(bob.id, async () => {
    assert((await q("select id from public.academic_results where id=$1", [academicResultId])).length === 0);
    assert((await q("select id from public.academic_result_subjects where result_id=$1", [academicResultId])).length === 0);
  });
  await as(null, () => rejects("select * from public.academic_results", /permission denied/));
  await as(null, () => rejects("select * from public.academic_result_subjects", /permission denied/));
  await as(null, () => rejects("select * from public.create_academic_result($1,2,$2::jsonb)", /permission denied/, [scheme_id, resultSubjects]));
});
await ok("academic result constraints and policies reject forged ownership, derived-state edits, invalid grade shapes, and duplicate recorded terms", async () => {
  await as(bob.id, () => rejects(
    "insert into public.academic_results (user_id, scheme_id, semester_number) values ($1,$2,2)",
    /row-level security/,
    [alice.id, scheme_id]
  ));
  await as(bob.id, () => rejects(
    "insert into public.academic_result_subjects (result_id, position, course_name, credits, grade) values ($1,1,'Forged',3,'A')",
    /row-level security/,
    [academicResultId]
  ));
  await as(alice.id, () => rejects(
    "update public.academic_results set source='PROVIDER' where id=$1",
    /permission denied/,
    [academicResultId]
  ));
  await as(alice.id, () => rejects(
    "insert into public.academic_result_subjects (result_id, position, course_name, credits, grade) values ($1,9,'Bad non-credit',1,'PP')",
    /academic_result_subjects_credit_grade_shape_valid/,
    [academicResultId]
  ));
  await as(alice.id, () => rejects(
    "insert into public.academic_result_subjects (result_id, position, course_name, credits, grade) values ($1,9,'Bad grade',3,'E')",
    /academic_result_subjects_grade_valid/,
    [academicResultId]
  ));
  await as(alice.id, () => rejects(
    "select public.create_academic_result($1, 1, $2::jsonb)",
    /academic_results_one_recorded_term_per_user_idx/,
    [scheme_id, resultSubjects]
  ));
});
await ok("atomic result edit replaces facts, increments the expected version, and stale/cross-user edits are safe no-ops", async () => {
  const edited = JSON.stringify([
    { course_code: "BCS301", course_name: "Mathematics", credits: 4, grade: "O" },
    { course_code: "BCS303", course_name: "Data Structures", credits: 3, grade: "A+" },
  ]);
  await asCommit(alice.id, async () => {
    const [result] = await q(
      "select * from public.update_academic_result($1,$2,$3,1,$4::jsonb)",
      [academicResultId, academicResultVersion, scheme_id, edited]
    );
    assert(result.id === academicResultId && result.version === 2, JSON.stringify(result));
    academicResultVersion = result.version;
    const subjects = await q("select course_code, grade from public.academic_result_subjects where result_id=$1 order by position", [academicResultId]);
    assert(JSON.stringify(subjects.map((s) => [s.course_code, s.grade])) === JSON.stringify([["BCS301", "O"], ["BCS303", "A+"]]), JSON.stringify(subjects));
  });
  await as(alice.id, async () => {
    const stale = await q("select public.update_academic_result($1,1,$2,1,$3::jsonb) as result", [academicResultId, scheme_id, edited]);
    assert(stale[0].result === null, "stale version is no-op");
  });
  await as(bob.id, async () => {
    const result = await q("select public.update_academic_result($1,$2,$3,1,$4::jsonb) as result", [academicResultId, academicResultVersion, scheme_id, edited]);
    assert(result[0].result === null, "other user's id is indistinguishable from absent");
    assert((await q("delete from public.academic_results where id=$1 returning id", [academicResultId])).length === 0);
  });
});
await ok("deleting an owned result cascades only its private subject facts", async () => {
  await asCommit(alice.id, async () => {
    assert((await q("delete from public.academic_results where id=$1 returning id", [academicResultId])).length === 1);
  });
  assert((await q("select id from public.academic_result_subjects where result_id=$1", [academicResultId])).length === 0);
});

console.log("\nHelp, support & resource requests (Phase 25)");
let supportRequestId;
let resourceRequestId;
await ok("students can submit only owned, default-open requests through the narrow insert contract", async () => {
  await asCommit(alice.id, async () => {
    const [created] = await q(
      "insert into public.support_requests (user_id, request_type, title, description) values ($1,'GENERAL_HELP','Need help with Study Plan','Where can I review my plan?') returning id",
      [alice.id]
    );
    supportRequestId = created.id;
    const [safe] = await q("select request_type, status, priority, title, student_visible_response from public.student_support_requests where id=$1", [created.id]);
    assert(safe.request_type === "GENERAL_HELP" && safe.status === "OPEN" && safe.priority === "NORMAL", JSON.stringify(safe));
    assert(safe.student_visible_response === null, "no forged staff response");

    const [resource] = await q(
      `insert into public.support_requests
        (user_id, request_type, title, description, resource_type, scheme_id, branch_id, semester_id, subject_id, module_id, requested_session, requested_year)
       values ($1,'RESOURCE_REQUEST','Need Python notes','Please add concise notes for revision.','NOTES',$2,$3,$4,$5,$6,'dec',2025)
       returning id`,
      [alice.id, scheme_id, branch_id, semester_id, python.id, pyMod1.id]
    );
    resourceRequestId = resource.id;
  });
});
await ok("student view is owner-only and never exposes internal notes or requester identity", async () => {
  await as(alice.id, async () => {
    const rows = await q("select id, resource_type, scheme_name, subject_name from public.student_support_requests where id in ($1,$2) order by id", [supportRequestId, resourceRequestId]);
    assert(rows.length === 2 && rows.some((r) => r.resource_type === "NOTES" && r.subject_name), JSON.stringify(rows));
  });
  // Each expected error gets its own transaction because Postgres aborts the
  // transaction after a privilege failure.
  await as(alice.id, () => rejects("select internal_note from public.support_requests where id=$1", /permission denied/, [supportRequestId]));
  await as(alice.id, () => rejects("select internal_note from public.student_support_requests where id=$1", /column .*internal_note.* does not exist/, [supportRequestId]));
  await as(alice.id, () => rejects("select title from public.support_requests where id=$1", /permission denied/, [supportRequestId]));
  await as(bob.id, async () => {
    assert((await q("select id from public.student_support_requests where id=$1", [supportRequestId])).length === 0, "cross-user request hidden");
  });
  await as(null, () => rejects("select * from public.student_support_requests", /permission denied/));
});
await ok("students cannot forge status, priority, resolution, ownership, or a foreign resource hierarchy", async () => {
  await as(alice.id, () => rejects(
    "insert into public.support_requests (user_id, request_type, title, description, status) values ($1,'GENERAL_HELP','forged','x','CLOSED')",
    /permission denied|staff fields/,
    [alice.id]
  ));
  await as(bob.id, () => rejects(
    "insert into public.support_requests (user_id, request_type, title, description) values ($1,'GENERAL_HELP','forged owner','x')",
    /row-level security|ownership/,
    [alice.id]
  ));
  await as(alice.id, async () => assert((await q("update public.support_requests set priority='HIGH', status='RESOLVED' where id=$1 returning id", [supportRequestId])).length === 0, "student update is a safe no-op"));
  await as(alice.id, () => rejects(
    `insert into public.support_requests
      (user_id, request_type, title, description, resource_type, scheme_id, branch_id, semester_id, subject_id, module_id)
     values ($1,'RESOURCE_REQUEST','Bad module','x','NOTES',$2,$3,$4,$5,$6)`,
    /support_requests_module_matches_subject/,
    [alice.id, scheme_id, branch_id, semester_id, python.id, osMod1.id]
  ));
});
await ok("database-backed admins alone can read staff data and follow the explicit lifecycle", async () => {
  await q("update public.profiles set role='admin' where id=$1", [bob.id]);
  await as(bob.id, async () => {
    const [before] = await q("select internal_note, requester_email, status from public.admin_support_requests where id=$1", [supportRequestId]);
    assert(before.status === "OPEN" && before.requester_email === "alice@example.com", JSON.stringify(before));
  });
  await asCommit(bob.id, async () => {
    const [updated] = await q(
      "update public.support_requests set status='IN_PROGRESS', priority='HIGH', student_visible_response='We are checking this.', internal_note='Private triage detail' where id=$1 and status='OPEN' returning id",
      [supportRequestId]
    );
    assert(updated.id === supportRequestId);
    const [resolved] = await q(
      "update public.support_requests set status='RESOLVED', student_visible_response='The study plan is available from the navigation.' where id=$1 and status='IN_PROGRESS' returning id",
      [supportRequestId]
    );
    assert(resolved.id === supportRequestId);
    const [state] = await q("select status, resolved_at, closed_at from public.admin_support_requests where id=$1", [supportRequestId]);
    assert(state.status === "RESOLVED" && state.resolved_at && state.closed_at === null, JSON.stringify(state));
    const [closed] = await q("update public.support_requests set status='CLOSED' where id=$1 returning id", [supportRequestId]);
    assert(closed.id === supportRequestId);
    const [closedState] = await q("select closed_at, resolved_at from public.admin_support_requests where id=$1", [supportRequestId]);
    assert(closedState.closed_at && closedState.resolved_at, JSON.stringify(closedState));
  });
  await as(bob.id, () => rejects("update public.support_requests set status='OPEN' where id=$1", /invalid support request status transition/, [supportRequestId]));
  await as(alice.id, async () => {
    const [safe] = await q("select status, student_visible_response from public.student_support_requests where id=$1", [supportRequestId]);
    assert(safe.status === "CLOSED" && safe.student_visible_response.includes("study plan"), JSON.stringify(safe));
  });
});
await ok("resource context remains pinned after a later profile change", async () => {
  await q("update public.profiles set scheme_id=(select scheme_id from public.semesters where id=$1), branch_id=(select branch_id from public.semesters where id=$1), semester_id=$1 where id=$2", [other_semester_id, alice.id]);
  await as(alice.id, async () => {
    const [pinned] = await q("select scheme_name, branch_name, semester_number, subject_name, module_name from public.student_support_requests where id=$1", [resourceRequestId]);
    assert(pinned.scheme_name === "2022 Scheme" && pinned.branch_name === "Computer Science and Engineering" && pinned.semester_number === 3 && pinned.subject_name && pinned.module_name, JSON.stringify(pinned));
  });
  await q("update public.profiles set role='student' where id=$1", [bob.id]);
});

console.log("\nMonetization & entitlements (Phase 26)");
let premiumDocumentId;
await ok("subscription schema is provider-neutral and API users cannot read, create, or forge subscription state", async () => {
  await as(alice.id, () => rejects("select * from public.subscriptions", /permission denied/));
  await as(alice.id, () => rejects(
    "insert into public.subscriptions (user_id, plan, status, provider, provider_subscription_id, starts_at, ends_at) values ($1,'PLUS','ACTIVE','forged','forged-sub',now(),now()+interval '1 day')",
    /permission denied/,
    [alice.id]
  ));
  await as(null, () => rejects("select public.get_my_entitlement_state()", /permission denied/));
  await as(null, () => rejects("select public.has_plus_entitlement()", /permission denied/));
  await rejects(
    "insert into public.subscriptions (user_id, plan, status, provider, provider_subscription_id, starts_at, ends_at) values ($1,'PLUS','ACTIVE','provider','bad-range',now(),now())",
    /subscriptions_dates_valid/,
    [alice.id]
  );
});
await ok("premium document metadata and storage keys are fail-closed until a current Plus subscription exists", async () => {
  // Restore Alice to the CSE scope used by the document fixture after the Phase 25 pinned-scope test.
  await q("update public.profiles set scheme_id=$1, branch_id=$2, semester_id=$3, onboarding_completed=true where id=$4", [scheme_id, branch_id, semester_id, alice.id]);
  const [doc] = await q(
    "insert into public.document_sources (scheme_id, branch_id, semester_id, subject_id, document_type, title, original_filename, storage_key, file_size, mime_type, publication_status, resource_access, uploaded_by) values ($1,$2,$3,$4,'pyq','Plus-only PYQ','plus.pdf','documents/plus/private.pdf',10,'application/pdf','published','PREMIUM',$5) returning id",
    [scheme_id, branch_id, semester_id, python.id, bob.id]
  );
  premiumDocumentId = doc.id;
  await as(alice.id, async () => {
    assert((await q("select id from public.student_documents where id=$1", [premiumDocumentId])).length === 0, "Free user saw premium metadata");
    const [key] = await q("select public.get_student_document_key($1) as key", [premiumDocumentId]);
    assert(key.key === null, "Free user received premium storage key");
    const [state] = await q("select * from public.get_my_entitlement_state()");
    assert(state.subscription_plan === null && state.subscription_status === null, JSON.stringify(state));
  });
  await q(
    "insert into public.subscriptions (user_id, plan, status, provider, provider_subscription_id, starts_at, ends_at) values ($1,'PLUS','ACTIVE','test-provider','alice-plus-1',now()-interval '1 hour',now()+interval '1 day')",
    [alice.id]
  );
  await as(alice.id, async () => {
    const [visible] = await q("select id, resource_access from public.student_documents where id=$1", [premiumDocumentId]);
    assert(visible.id === premiumDocumentId && visible.resource_access === "PREMIUM", JSON.stringify(visible));
    const [key] = await q("select public.get_student_document_key($1) as key", [premiumDocumentId]);
    assert(key.key === "documents/plus/private.pdf", "current Plus user did not receive key");
    const [status] = await q("select * from public.my_subscription_status");
    assert(status.plan === "PLUS" && status.status === "ACTIVE" && !("provider" in status) && !("provider_subscription_id" in status), JSON.stringify(status));
  });
  await as(bob.id, async () => {
    assert((await q("select * from public.my_subscription_status")).length === 0, "cross-user subscription status leaked");
    assert((await q("select id from public.student_documents where id=$1", [premiumDocumentId])).length === 0, "cross-user premium document leaked");
  });
});
await ok("expired, paused, past-due and cancelled Plus records cannot retain premium document access", async () => {
  for (const status of ["EXPIRED", "PAUSED", "PAST_DUE", "CANCELLED"]) {
    await q("update public.subscriptions set status=$1, cancelled_at=case when $1='CANCELLED' then now() else null end where user_id=$2", [status, alice.id]);
    await as(alice.id, async () => {
      assert((await q("select id from public.student_documents where id=$1", [premiumDocumentId])).length === 0, `${status} exposed premium metadata`);
      const [key] = await q("select public.get_student_document_key($1) as key", [premiumDocumentId]);
      assert(key.key === null, `${status} exposed premium key`);
    });
  }
  await q("update public.subscriptions set status='ACTIVE', ends_at=now()-interval '1 minute' where user_id=$1", [alice.id]);
  await as(alice.id, async () => assert((await q("select id from public.student_documents where id=$1", [premiumDocumentId])).length === 0, "expired period exposed premium metadata"));
});

// ---------------------------------------------------------------------------
// Phase 27 — Razorpay Test Mode lifecycle storage and write boundaries
// ---------------------------------------------------------------------------
console.log("\nRazorpay Test Mode billing lifecycle (Phase 27)");
const BILLING_TOKEN = "test-only-billing-mutation-token-at-least-32-characters";
let phase27CheckoutSessionId;
let phase27ProviderSubscriptionId;
await q("delete from public.subscriptions where user_id=$1", [alice.id]);
await q("insert into public.billing_mutation_token_config (token_value) values ($1)", [BILLING_TOKEN]);

await ok("billing tables stay private while the account projection omits all provider/payment references", async () => {
  await as(alice.id, () => rejects("select * from public.billing_checkout_sessions", /permission denied/));
  await as(alice.id, () => rejects("select * from public.billing_webhook_events", /permission denied/));
  await as(alice.id, () => rejects("select * from public.billing_mutation_token_config", /permission denied/));
  await as(null, () => rejects("select public.billing_claim_checkout('MONTHLY')", /permission denied/));
  await as(alice.id, async () => {
    const [configured] = await q("select public.billing_mutation_token_is_configured() as configured");
    assert(configured.configured === true, "setup preflight did not return only its boolean");
  });
});

await ok("only the owner can abandon a pre-provider checkout claim; it cannot touch a recorded subscription", async () => {
  await as(null, () => rejects("select public.billing_abandon_unprepared_checkout(gen_random_uuid())", /permission denied/));
  let abandonedId;
  await asCommit(bob.id, async () => {
    const [claim] = await q("select * from public.billing_claim_checkout('ANNUAL')");
    abandonedId = claim.checkout_session_id;
    const [abandoned] = await q("select public.billing_abandon_unprepared_checkout($1) as abandoned", [abandonedId]);
    assert(abandoned.abandoned === true, JSON.stringify(abandoned));
    const [newClaim] = await q("select * from public.billing_claim_checkout('ANNUAL')");
    assert(newClaim.checkout_state === "CLAIMED" && newClaim.checkout_session_id !== abandonedId, JSON.stringify(newClaim));
    const [notAbandoned] = await q("select public.billing_abandon_unprepared_checkout($1) as abandoned", [newClaim.checkout_session_id]);
    assert(notAbandoned.abandoned === true);
  });
});

await ok("authenticated checkout RPCs accept only the caller's valid interval and create a non-entitling pending record", async () => {
  await as(alice.id, () => rejects("select * from public.billing_claim_checkout('FORGED')", /invalid billing interval/));
  await asCommit(alice.id, async () => {
    const [claim] = await q("select * from public.billing_claim_checkout('MONTHLY')");
    assert(claim.checkout_state === "CLAIMED" && claim.provider_subscription_id === null, JSON.stringify(claim));
    phase27CheckoutSessionId = claim.checkout_session_id;
  });
  await as(alice.id, () => rejects("select public.billing_set_checkout_plan($1,'not-a-plan')", /invalid provider plan/, [phase27CheckoutSessionId]));
  await asCommit(alice.id, async () => {
    const [set] = await q("select public.billing_set_checkout_plan($1,'plan_monthly1') as set", [phase27CheckoutSessionId]);
    assert(set.set === true);
    const [attached] = await q("select * from public.billing_attach_checkout_subscription($1,'sub_phase27abc','plan_monthly1')", [phase27CheckoutSessionId]);
    phase27ProviderSubscriptionId = attached.provider_subscription_id;
    assert(attached.subscription_status === "PAST_DUE", JSON.stringify(attached));
    const [entitled] = await q("select public.has_plus_entitlement() as entitled");
    assert(entitled.entitled === false, "creating/attaching checkout granted Plus");
    const [safe] = await q("select * from public.my_subscription_status");
    assert(safe.billing_interval === "MONTHLY" && !("provider" in safe) && !("provider_subscription_id" in safe) && !("provider_plan_id" in safe), JSON.stringify(safe));
  });
  await as(bob.id, async () => {
    assert((await q("select * from public.billing_get_checkout_subscription($1)", [phase27CheckoutSessionId])).length === 0, "cross-user checkout lookup leaked");
    await rejects("select * from public.billing_attach_checkout_subscription($1,'sub_bobabc','plan_monthly1')", /checkout session unavailable/, [phase27CheckoutSessionId]);
  });
});

function phase27Event(event, status, overrides = {}) {
  const now = Math.floor(Date.now() / 1000);
  return JSON.stringify({
    event,
    created_at: now,
    payload: { subscription: { entity: {
      id: phase27ProviderSubscriptionId, plan_id: "plan_monthly1", status,
      current_start: now - 60, current_end: now + 86400,
      has_scheduled_changes: false,
      notes: { examforge_user_id: alice.id, examforge_checkout_session_id: phase27CheckoutSessionId },
      ...overrides,
    } } },
  });
}

await ok("only the server capability can apply lifecycle events; activation, duplicate delivery and ordering are persisted safely", async () => {
  const activated = phase27Event("subscription.activated", "active");
  await as(alice.id, () => rejects("select public.billing_apply_razorpay_event('event_no_token',$1,'wrong-token')", /billing event rejected/, [activated]));
  await asCommit(alice.id, async () => {
    const [applied] = await q("select public.billing_apply_razorpay_event('event_active_1',$1,$2) as outcome", [activated, BILLING_TOKEN]);
    assert(applied.outcome === "APPLIED", JSON.stringify(applied));
    const [entitled] = await q("select public.has_plus_entitlement() as entitled");
    assert(entitled.entitled === true, "verified active lifecycle event did not unlock Plus");
    const [duplicate] = await q("select public.billing_apply_razorpay_event('event_active_1',$1,$2) as outcome", [activated, BILLING_TOKEN]);
    assert(duplicate.outcome === "DUPLICATE", JSON.stringify(duplicate));
  });
  const [events] = await q("select count(*)::int count from public.billing_webhook_events where provider_event_id='event_active_1'");
  assert(events.count === 1, "duplicate event was persisted twice");
  const mismatch = phase27Event("subscription.updated", "active", { notes: { examforge_user_id: bob.id, examforge_checkout_session_id: phase27CheckoutSessionId } });
  await asCommit(alice.id, async () => {
    const [ignored] = await q("select public.billing_apply_razorpay_event('event_mismatch_2',$1,$2) as outcome", [mismatch, BILLING_TOKEN]);
    assert(ignored.outcome === "IGNORED", JSON.stringify(ignored));
    const [entitled] = await q("select public.has_plus_entitlement() as entitled");
    assert(entitled.entitled === true, "mismatched notes changed entitlement");
  });
});

await ok("pending, halted, paused, cancelled and unknown states fail closed; a scheduled active cancellation retains only its verified period", async () => {
  for (const [id, status] of [["event_pending_3", "pending"], ["event_halted_4", "halted"], ["event_paused_5", "paused"], ["event_unknown_6", "unexpected"]]) {
    await asCommit(alice.id, async () => {
      const [result] = await q("select public.billing_apply_razorpay_event($1,$2,$3) as outcome", [id, phase27Event("subscription.updated", status), BILLING_TOKEN]);
      assert(result.outcome === "APPLIED", `${status}: ${JSON.stringify(result)}`);
      const [entitled] = await q("select public.has_plus_entitlement() as entitled");
      assert(entitled.entitled === false, `${status} retained Plus`);
    });
  }
  await asCommit(alice.id, async () => {
    const scheduled = phase27Event("subscription.updated", "active", { has_scheduled_changes: true });
    const [result] = await q("select public.billing_apply_razorpay_event('event_scheduled_7',$1,$2) as outcome", [scheduled, BILLING_TOKEN]);
    assert(result.outcome === "APPLIED");
    const [entitled] = await q("select public.has_plus_entitlement() as entitled");
    assert(entitled.entitled === true, "verified scheduled cancellation lost paid-through access");
    const [cancelled] = await q("select public.billing_apply_razorpay_event('event_cancelled_8',$1,$2) as outcome", [phase27Event("subscription.cancelled", "cancelled"), BILLING_TOKEN]);
    assert(cancelled.outcome === "APPLIED");
    const [after] = await q("select public.has_plus_entitlement() as entitled");
    assert(after.entitled === false, "cancelled state retained Plus");
  });
  const [scheduledRow] = await q("select status, cancel_at_period_end, ends_at > now() as paid_through from public.subscriptions where provider_subscription_id=$1", [phase27ProviderSubscriptionId]);
  assert(scheduledRow.status === "CANCELLED" && scheduledRow.paid_through, JSON.stringify(scheduledRow));
});

await ok("unknown event types are persisted as ignored and database-backed admins get read-only diagnostics", async () => {
  await asCommit(alice.id, async () => {
    const [unknown] = await q("select public.billing_apply_razorpay_event('event_unknown_type_9',$1,$2) as outcome", [phase27Event("subscription.future_event", "active"), BILLING_TOKEN]);
    assert(unknown.outcome === "IGNORED", JSON.stringify(unknown));
    const [withoutSubscription] = await q("select public.billing_apply_razorpay_event('event_unknown_no_subscription_10',$1,$2) as outcome", [JSON.stringify({ event: "invoice.future" }), BILLING_TOKEN]);
    assert(withoutSubscription.outcome === "IGNORED", JSON.stringify(withoutSubscription));
    const [malformed] = await q("select public.billing_apply_razorpay_event('event_malformed_11',$1,$2) as outcome", ["not json", BILLING_TOKEN]);
    assert(malformed.outcome === "IGNORED", JSON.stringify(malformed));
  });
  await as(alice.id, async () => assert((await q("select * from public.admin_billing_subscriptions")).length === 0, "student read admin billing diagnostics"));
  await q("update public.profiles set role='admin' where id=$1", [bob.id]);
  await as(bob.id, async () => {
    const [diagnostic] = await q("select provider_subscription_id, provider_plan_id, status from public.admin_billing_subscriptions where provider_subscription_id=$1", [phase27ProviderSubscriptionId]);
    assert(diagnostic.provider_subscription_id === phase27ProviderSubscriptionId && diagnostic.provider_plan_id === "plan_monthly1", JSON.stringify(diagnostic));
  });
  await q("update public.profiles set role='student' where id=$1", [bob.id]);
});

console.log("\nPhase 22 QA — cross-user mutation matrix");
await ok("bob cannot update/delete alice's quiz attempt, answer or bookmark (0 rows, no error leak); anon sees nothing", async () => {
  const attemptId = await asCommit(alice.id, async () => {
    const [a] = await q("insert into public.quiz_attempts (quiz_id, user_id, total_questions) values ($1,$2,5) returning id", [quizId, alice.id]);
    return a.id;
  });
  await as(bob.id, async () => {
    assert((await q("update public.quiz_attempts set score=5, completed_at=now() where id=$1 returning id", [attemptId])).length === 0);
    assert((await q("delete from public.generated_answers where id=$1 returning id", [answerId])).length === 0);
    assert((await q("delete from public.saved_answers where generated_answer_id=$1 returning id", [answerId])).length === 0);
    assert((await q("select 1 from public.quiz_attempts where id=$1", [attemptId])).length === 0);
  });
  // no UPDATE grant on generated_answers at all (stronger than RLS filtering)
  await as(bob.id, () => rejects("update public.generated_answers set answer='pwned' where id=$1", /permission denied/, [answerId]));
  // forged user_id on insert is rejected by WITH CHECK, not silently rewritten
  await as(bob.id, () => rejects("insert into public.quiz_attempts (quiz_id, user_id, total_questions) values ($1,$2,5)", /row-level security|permission denied|violates/, [quizId, alice.id]));
  for (const t of ["quiz_attempts", "generated_answers", "saved_answers", "quizzes", "study_progress", "ai_usage", "profiles"]) {
    await as(null, () => rejects(`select 1 from public.${t} limit 1`, /permission denied/));
  }
  await as(alice.id, async () => {
    const [a] = await q("select score, completed_at from public.quiz_attempts where id=$1", [attemptId]);
    assert(a.score === null || a.score === 0, "alice's attempt was not modified by bob");
    assert(a.completed_at === null);
  });
});

// ---------------------------------------------------------------------------
// Phase 32 — Academic Catalog management
// ---------------------------------------------------------------------------
console.log("\nPhase 32 — Academic Catalog");

await ok("new columns exist with active defaults and credits nullable", async () => {
  const sem = await q("select is_active from public.semesters where id=$1", [semester_id]);
  assert(sem[0].is_active === true, "semester default is_active");
  const mod = await q("select is_active from public.modules where id=$1", [pyMod1.id]);
  assert(mod[0].is_active === true, "module default is_active");
  const sub = await q("select credits from public.subjects where id=$1", [python.id]);
  assert(sub[0].credits === null, "subject credits default null");
});

await ok("semester range widened to 1..12 but still validated", async () => {
  // 12 now allowed, 0 and 13 rejected. Use service role (bypasses RLS) to test
  // the CHECK constraint itself, cleaning up afterwards.
  const [s12] = await q("insert into public.semesters (scheme_id, branch_id, number, is_active) values ($1,$2,12,true) returning id", [scheme_id, branch_id]);
  assert(s12.id, "semester 12 should insert");
  await q("delete from public.semesters where id=$1", [s12.id]);
  await rejects("insert into public.semesters (scheme_id, branch_id, number) values ($1,$2,13)", /semesters_number_valid/, [scheme_id, branch_id]);
  await rejects("insert into public.semesters (scheme_id, branch_id, number) values ($1,$2,0)", /semesters_number_valid/, [scheme_id, branch_id]);
});

await ok("subject credits validated (0..30)", async () => {
  await q("update public.subjects set credits=4 where id=$1", [python.id]);
  const r = await q("select credits from public.subjects where id=$1", [python.id]);
  assert(r[0].credits === 4);
  await rejects("update public.subjects set credits=31 where id=$1", /subjects_credits_valid/, [python.id]);
  await rejects("update public.subjects set credits=-1 where id=$1", /subjects_credits_valid/, [python.id]);
  await q("update public.subjects set credits=null where id=$1", [python.id]);
});

await ok("students see only active semesters and modules", async () => {
  await q("update public.semesters set is_active=false where id=$1", [other_semester_id]);
  await q("update public.modules set is_active=false where id=$1", [osMod1.id]);
  await as(alice.id, async () => {
    assert((await q("select 1 from public.semesters where id=$1", [other_semester_id])).length === 0, "archived semester hidden");
    assert((await q("select 1 from public.modules where id=$1", [osMod1.id])).length === 0, "archived module hidden");
    // active ones still visible
    assert((await q("select 1 from public.semesters where id=$1", [semester_id])).length === 1);
    assert((await q("select 1 from public.modules where id=$1", [pyMod1.id])).length === 1);
  });
  await q("update public.semesters set is_active=true where id=$1", [other_semester_id]);
  await q("update public.modules set is_active=true where id=$1", [osMod1.id]);
});

await ok("archiving a module never breaks a student's historical answer", async () => {
  // Alice has a generated answer on pyMod1 (created earlier in the suite).
  const owned = await asCommit(alice.id, async () => {
    const [a] = await q(
      "insert into public.generated_answers (user_id, subject_id, module_id, question, answer, marks, mode) values ($1,$2,$3,'Q','A',5,'exam') returning id",
      [alice.id, python.id, pyMod1.id]);
    return a.id;
  });
  await q("update public.modules set is_active=false where id=$1", [pyMod1.id]);
  await as(alice.id, async () => {
    // The module dropped out of catalog discovery...
    assert((await q("select 1 from public.modules where id=$1", [pyMod1.id])).length === 0, "archived module hidden from discovery");
    // ...but the owned answer row is still fully readable.
    const r = await q("select id, module_id from public.generated_answers where id=$1", [owned]);
    assert(r.length === 1 && r[0].module_id === pyMod1.id, "historical answer intact");
  });
  await q("update public.modules set is_active=true where id=$1", [pyMod1.id]);
  await q("delete from public.generated_answers where id=$1", [owned]);
});

await ok("admins can insert, edit and archive catalog entities via RLS", async () => {
  await q("update public.profiles set role='admin' where id=$1", [bob.id]);
  await asCommit(bob.id, async () => {
    // scheme
    const [sc] = await q("insert into public.schemes (name, year) values ('2099 Test Scheme', 2099) returning id");
    await q("update public.schemes set is_active=false where id=$1", [sc.id]);
    // branch
    const [br] = await q("insert into public.branches (name, code) values ('Test Branch','TST') returning id");
    // semester for the new pair
    const [se] = await q("insert into public.semesters (scheme_id, branch_id, number) values ($1,$2,1) returning id", [sc.id, br.id]);
    // subject in it
    const [su] = await q("insert into public.subjects (scheme_id, branch_id, semester_id, name, code, credits) values ($1,$2,$3,'Test Subject','TST101',3) returning id", [sc.id, br.id, se.id]);
    await q("update public.subjects set name='Renamed Subject' where id=$1", [su.id]);
    // modules
    const [m1] = await q("insert into public.modules (subject_id, number, name) values ($1,1,'M1') returning id", [su.id]);
    const [m2] = await q("insert into public.modules (subject_id, number, name) values ($1,2,'M2') returning id", [su.id]);
    assert(m1.id && m2.id);
  });
  await q("update public.profiles set role='student' where id=$1", [bob.id]);
});

await ok("admin duplicate/hierarchy validation still enforced by DB", async () => {
  await q("update public.profiles set role='admin' where id=$1", [bob.id]);
  // Each rejection runs in its own transaction (an error aborts the whole
  // enclosing transaction), so wrap each `rejects` in its own `as` block.
  await as(bob.id, () => rejects("insert into public.schemes (name) values ('2022 Scheme')", /schemes_name_unique/));
  await as(bob.id, () => rejects("insert into public.branches (name, code) values ('Dup','CSE')", /branches_code_unique/));
  await as(bob.id, () => rejects("insert into public.semesters (scheme_id, branch_id, number) values ($1,$2,3)", /semesters_scheme_branch_number_unique/, [scheme_id, branch_id]));
  await as(bob.id, () => rejects("insert into public.subjects (scheme_id, branch_id, semester_id, name) values ($1,$2,$3,'Programming in Python')", /subjects_semester_name_unique/, [scheme_id, branch_id, semester_id]));
  await as(bob.id, () => rejects("insert into public.modules (subject_id, number, name) values ($1,1,'dup')", /modules_subject_number_unique/, [python.id]));
  // module of an unrelated subject cannot be smuggled
  await as(bob.id, () => rejects("insert into public.subjects (scheme_id, branch_id, semester_id, name) values ($1,$2,$3,'Mismatch')", /subjects_semester_matches_scheme_branch/, [scheme_id, branch_id, other_semester_id]));
  await q("update public.profiles set role='student' where id=$1", [bob.id]);
});

await ok("reorder_subject_modules renumbers atomically for an admin", async () => {
  await q("update public.profiles set role='admin' where id=$1", [bob.id]);
  const ids = (await q("select id from public.modules where subject_id=$1 order by number", [python.id])).map((r) => r.id);
  assert(ids.length === 5, `expected 5 python modules, got ${ids.length}`);
  const reversed = [...ids].reverse();
  await asCommit(bob.id, async () => {
    await q("select public.reorder_subject_modules($1, $2::uuid[])", [python.id, reversed]);
  });
  const after = (await q("select id from public.modules where subject_id=$1 order by number", [python.id])).map((r) => r.id);
  assert(JSON.stringify(after) === JSON.stringify(reversed), "modules not reordered");
  // restore original order
  await asCommit(bob.id, async () => {
    await q("select public.reorder_subject_modules($1, $2::uuid[])", [python.id, ids]);
  });
  await q("update public.profiles set role='student' where id=$1", [bob.id]);
});

await ok("reorder_subject_modules rejects an incomplete id list (no partial writes)", async () => {
  await q("update public.profiles set role='admin' where id=$1", [bob.id]);
  const ids = (await q("select id from public.modules where subject_id=$1 order by number", [python.id])).map((r) => r.id);
  const before = (await q("select id, number from public.modules where subject_id=$1 order by number", [python.id]));
  await as(bob.id, () => rejects("select public.reorder_subject_modules($1, $2::uuid[])", /exactly once|did not match/, [python.id, ids.slice(0, 3)]));
  const after = (await q("select id, number from public.modules where subject_id=$1 order by number", [python.id]));
  assert(JSON.stringify(before) === JSON.stringify(after), "failed reorder must not change anything");
  await q("update public.profiles set role='student' where id=$1", [bob.id]);
});

await ok("non-admin cannot reorder modules (RLS: 0 rows changed)", async () => {
  const ids = (await q("select id from public.modules where subject_id=$1 order by number", [python.id])).map((r) => r.id);
  const before = (await q("select id, number from public.modules where subject_id=$1 order by number", [python.id]));
  await as(alice.id, async () => {
    await q("select public.reorder_subject_modules($1, $2::uuid[])", [python.id, [...ids].reverse()]);
  });
  const after = (await q("select id, number from public.modules where subject_id=$1 order by number", [python.id]));
  assert(JSON.stringify(before) === JSON.stringify(after), "non-admin reorder must change nothing");
});

// ---------------------------------------------------------------------------
// Phase 32 follow-up — dependency-aware catalog DELETE. Archive stays primary;
// delete is only allowed when zero dependents. See
// supabase/migrations/20260918000003_academic_catalog_delete.sql.
// ---------------------------------------------------------------------------
await ok("academic_entity_dependents reports real DB counts and blocks in-use rows for an admin", async () => {
  await q("update public.profiles set role='admin' where id=$1", [bob.id]);
  await as(bob.id, async () => {
    // `python` has 5 modules → subject blocked with a modules count.
    const subjDeps = await q("select dependent, count from public.academic_entity_dependents('subject', $1) order by dependent", [python.id]);
    const mods = subjDeps.find((d) => d.dependent === "modules");
    assert(mods && Number(mods.count) === 5, `expected 5 module dependents, saw ${JSON.stringify(subjDeps)}`);
    // The 2022/CSE scheme is used by profiles/subjects/semesters → blocked.
    const schemeDeps = await q("select dependent, count from public.academic_entity_dependents('scheme', $1)", [scheme_id]);
    assert(schemeDeps.length > 0, "in-use scheme must report dependents");
  });
  await q("update public.profiles set role='student' where id=$1", [bob.id]);
});

await ok("delete_academic_entity BLOCKS a subject that still has modules (nothing destroyed)", async () => {
  await q("update public.profiles set role='admin' where id=$1", [bob.id]);
  const beforeMods = (await q("select count(*)::int c from public.modules where subject_id=$1", [python.id]))[0].c;
  await as(bob.id, () => rejects("select public.delete_academic_entity('subject', $1)", /dependent record|archive instead/, [python.id]));
  const afterMods = (await q("select count(*)::int c from public.modules where subject_id=$1", [python.id]))[0].c;
  assert(beforeMods === afterMods && afterMods === 5, "blocked subject delete must not touch modules");
  assert((await q("select 1 from public.subjects where id=$1", [python.id])).length === 1, "blocked subject must survive");
  await q("update public.profiles set role='student' where id=$1", [bob.id]);
});

await ok("delete_academic_entity BLOCKS a module referenced by a student's answer (history preserved)", async () => {
  await q("update public.profiles set role='admin' where id=$1", [bob.id]);
  // Give pyMod1 a student dependency: an owned answer.
  const owned = await asCommit(alice.id, async () => {
    const r = await q(
      `insert into public.generated_answers (user_id, subject_id, module_id, question, answer, marks, mode)
       values ($1,$2,$3,'q','a',5,'exam') returning id`, [alice.id, python.id, pyMod1.id]);
    return r[0].id;
  });
  await as(bob.id, async () => {
    const deps = await q("select dependent, count from public.academic_entity_dependents('module', $1)", [pyMod1.id]);
    assert(deps.some((d) => d.dependent === "answers" && Number(d.count) >= 1), "module answer dependency must be counted");
  });
  await as(bob.id, () => rejects("select public.delete_academic_entity('module', $1)", /dependent record|archive instead/, [pyMod1.id]));
  assert((await q("select 1 from public.modules where id=$1", [pyMod1.id])).length === 1, "blocked module must survive");
  assert((await q("select 1 from public.generated_answers where id=$1", [owned])).length === 1, "student answer must be preserved");
  await q("delete from public.generated_answers where id=$1", [owned]);
  await q("update public.profiles set role='student' where id=$1", [bob.id]);
});

await ok("delete_academic_entity SAFELY deletes a fresh, dependency-free hierarchy for an admin", async () => {
  await q("update public.profiles set role='admin' where id=$1", [bob.id]);
  const created = await asCommit(bob.id, async () => {
    const [sc] = await q("insert into public.schemes (name, year) values ('Delete Me Scheme', 2098) returning id");
    const [br] = await q("insert into public.branches (name, code) values ('Delete Me Branch','DELME') returning id");
    const [se] = await q("insert into public.semesters (scheme_id, branch_id, number) values ($1,$2,1) returning id", [sc.id, br.id]);
    const [su] = await q("insert into public.subjects (scheme_id, branch_id, semester_id, name) values ($1,$2,$3,'Delete Me Subject') returning id", [sc.id, br.id, se.id]);
    const [mo] = await q("insert into public.modules (subject_id, number, name) values ($1,1,'Delete Me Module') returning id", [su.id]);
    return { sc: sc.id, br: br.id, se: se.id, su: su.id, mo: mo.id };
  });
  // Delete bottom-up: module → subject → semester → branch → scheme.
  await asCommit(bob.id, async () => {
    await q("select public.delete_academic_entity('module', $1)", [created.mo]);
    await q("select public.delete_academic_entity('subject', $1)", [created.su]);
    await q("select public.delete_academic_entity('semester', $1)", [created.se]);
    await q("select public.delete_academic_entity('branch', $1)", [created.br]);
    await q("select public.delete_academic_entity('scheme', $1)", [created.sc]);
  });
  assert((await q("select 1 from public.modules where id=$1", [created.mo])).length === 0, "module should be deleted");
  assert((await q("select 1 from public.subjects where id=$1", [created.su])).length === 0, "subject should be deleted");
  assert((await q("select 1 from public.semesters where id=$1", [created.se])).length === 0, "semester should be deleted");
  assert((await q("select 1 from public.branches where id=$1", [created.br])).length === 0, "branch should be deleted");
  assert((await q("select 1 from public.schemes where id=$1", [created.sc])).length === 0, "scheme should be deleted");
  await q("update public.profiles set role='student' where id=$1", [bob.id]);
});

await ok("delete_academic_entity rejects an unknown kind and a missing id", async () => {
  await q("update public.profiles set role='admin' where id=$1", [bob.id]);
  await as(bob.id, () => rejects("select public.delete_academic_entity('teacher', $1)", /unknown academic entity kind/, [scheme_id]));
  await as(bob.id, () => rejects("select public.delete_academic_entity('scheme', $1)", /no longer exists/, ["00000000-0000-0000-0000-000000000000"]));
  await q("update public.profiles set role='student' where id=$1", [bob.id]);
});

// ---------------------------------------------------------------------------
// Phase 32 — Stage 6/9: archived content is fail-safe behind the SECURITY
// DEFINER student views + storage-key resolver (they bypass RLS, so they must
// carry their own active-subject/active-module guard).
// ---------------------------------------------------------------------------
await ok("archived subject hides its published resource from the student view + key resolver", async () => {
  // Publish a subject-scoped resource in Alice's exact scope on `python`.
  const doc = await insertDoc({ type: "important_questions", subject: python.id });
  await q("update public.document_sources set publication_status='published' where id=$1", [doc.id]);
  await as(alice.id, async () => {
    assert((await q("select 1 from public.student_documents where id=$1", [doc.id])).length === 1, "published resource visible while active");
    assert((await q("select public.get_student_document_key($1) as k", [doc.id]))[0].k === doc.storage_key, "key resolves while active");
  });
  // Archive the subject: the resource must disappear from the view AND the key resolver.
  await q("update public.subjects set is_active=false where id=$1", [python.id]);
  await as(alice.id, async () => {
    assert((await q("select 1 from public.student_documents where id=$1", [doc.id])).length === 0, "archived-subject resource leaked to student view");
    assert((await q("select public.get_student_document_key($1) as k", [doc.id]))[0].k === null, "archived-subject key resolver leaked a storage key");
  });
  // Restore: content returns (archiving is reversible, nothing deleted).
  await q("update public.subjects set is_active=true where id=$1", [python.id]);
  await as(alice.id, async () => {
    assert((await q("select 1 from public.student_documents where id=$1", [doc.id])).length === 1, "restore did not bring the resource back");
  });
  await q("delete from public.document_sources where id=$1", [doc.id]);
});

await ok("archived module hides its published resource from the student view", async () => {
  const doc = await insertDoc({ type: "important_questions", subject: python.id, module: pyMod1.id });
  await q("update public.document_sources set publication_status='published' where id=$1", [doc.id]);
  await as(alice.id, async () => assert((await q("select 1 from public.student_documents where id=$1", [doc.id])).length === 1, "module resource visible while active"));
  await q("update public.modules set is_active=false where id=$1", [pyMod1.id]);
  await as(alice.id, async () => {
    assert((await q("select 1 from public.student_documents where id=$1", [doc.id])).length === 0, "archived-module resource leaked");
    assert((await q("select public.get_student_document_key($1) as k", [doc.id]))[0].k === null, "archived-module key leaked");
  });
  await q("update public.modules set is_active=true where id=$1", [pyMod1.id]);
  await q("delete from public.document_sources where id=$1", [doc.id]);
});

await ok("archived subject/module hides its published important question from the student view", async () => {
  const [iq] = await q(
    `insert into public.important_questions
       (scheme_id, branch_id, semester_id, subject_id, module_id, question, marks, priority, source_type, publication_status)
     values ($1,$2,$3,$4,$5,'What is a B+ tree?',10,'important','admin_manual','published') returning id`,
    [scheme_id, branch_id, semester_id, python.id, pyMod1.id]);
  await as(alice.id, async () => assert((await q("select 1 from public.student_important_questions where id=$1", [iq.id])).length === 1, "IQ visible while active"));
  await q("update public.subjects set is_active=false where id=$1", [python.id]);
  await as(alice.id, async () => assert((await q("select 1 from public.student_important_questions where id=$1", [iq.id])).length === 0, "archived-subject IQ leaked"));
  await q("update public.subjects set is_active=true where id=$1", [python.id]);
  await q("update public.modules set is_active=false where id=$1", [pyMod1.id]);
  await as(alice.id, async () => assert((await q("select 1 from public.student_important_questions where id=$1", [iq.id])).length === 0, "archived-module IQ leaked"));
  await q("update public.modules set is_active=true where id=$1", [pyMod1.id]);
  await q("delete from public.important_questions where id=$1", [iq.id]);
});

await ok("semester-wide resource (no subject/module) stays visible regardless of subject archive state", async () => {
  const doc = await insertDoc({ type: "syllabus" });
  await q("update public.document_sources set publication_status='published' where id=$1", [doc.id]);
  await q("update public.subjects set is_active=false where id=$1", [python.id]);
  await as(alice.id, async () => assert((await q("select 1 from public.student_documents where id=$1", [doc.id])).length === 1, "semester-wide doc wrongly hidden"));
  await q("update public.subjects set is_active=true where id=$1", [python.id]);
  await q("delete from public.document_sources where id=$1", [doc.id]);
});


console.log("\nPYQ domain (Phase 33)");
await q("update public.profiles set role='admin' where id=$1", [bob.id]);
const [{ ise_branch_id, ise_scheme_id, ise_semester_id, ise_subject_id }] = await q(`
  select b.id as ise_branch_id, sem.scheme_id as ise_scheme_id, sem.id as ise_semester_id, sub.id as ise_subject_id
  from public.branches b
  join public.semesters sem on sem.branch_id = b.id
  join public.subjects sub on sub.semester_id = sem.id
  where b.code = 'ISE'
  limit 1`);
let pyqYear = 2040;
let pyqHash = 1000;
const nextPyqYear = () => pyqYear++;
const nextSha = () => (pyqHash++).toString(16).padStart(64, "0");
const newUuid = async () => (await q("select gen_random_uuid() as id"))[0].id;
async function adminPyqCollection({ branch = branch_id, year = nextPyqYear(), session = "jan", status = "draft", title = null } = {}) {
  return asCommit(bob.id, async () => (await q(
    `insert into public.pyq_collections (branch_id, exam_year, exam_session, title, description, publication_status, created_by)
     values ($1,$2,$3,$4,null,$5,$6) returning *`,
    [branch, year, session, title ?? `PYQ ${year} ${session}`, status, bob.id]))[0]);
}
async function adminPyqFile(collection, opts = {}) {
  const id = opts.id ?? await newUuid();
  const checksum = opts.checksum ?? nextSha();
  const key = opts.storage_key ?? `pyqs/${collection.branch_id}/${collection.id}/${id}.pdf`;
  return asCommit(bob.id, async () => (await q(
    `insert into public.pyq_files
       (id, collection_id, original_filename, title, storage_key, mime_type, file_size, checksum, publication_status,
        scheme_id, semester_id, subject_id, subject_code, uploaded_by)
     values ($1,$2,$3,null,$4,'application/pdf',10,$5,$6,$7,$8,$9,$10,$11) returning *`,
    [id, collection.id, opts.original_filename ?? `${checksum.slice(0, 8)}.pdf`, key, checksum, opts.status ?? "draft",
      opts.scheme_id ?? null, opts.semester_id ?? null, opts.subject_id ?? null, opts.subject_code ?? null, bob.id]))[0]);
}
async function adminPyqExtraction(file, opts = {}) {
  return asCommit(bob.id, async () => {
    const sourceChecksum = opts.source_checksum ?? file.checksum;
    const extractorVersion = opts.extractor_version ?? "pyq-deterministic-v1";
    const [claimed] = await q(
      `select * from public.claim_pyq_extraction_job($1,$2,$3,true)`,
      [file.id, extractorVersion, sourceChecksum]);
    const payload = (opts.questions ?? []).map((item) => ({
      question_number: item.question_number ?? null,
      section: item.section ?? null,
      question_label: item.question_label,
      question_text: item.question_text,
      marks: item.marks ?? null,
      page_start: item.page_start ?? null,
      page_end: item.page_end ?? null,
      extraction_state: item.extraction_state ?? "VERIFIED",
      extraction_confidence: item.extraction_confidence ?? 1,
      source_text_hash: item.source_text_hash ?? nextSha(),
    }));
    const [job] = await q(
      `select * from public.complete_pyq_extraction_job($1,$2,$3,$4,$5,$6::jsonb)`,
      [claimed.id, opts.status ?? "COMPLETED", opts.error_code ?? null, opts.error_message ?? null, sourceChecksum, JSON.stringify(payload)]);
    return job;
  });
}

await ok("PYQ tables, views and key resolver exist", async () => {
  for (const rel of ["pyq_collections", "pyq_files", "student_pyq_collections", "student_pyq_files"]) {
    assert((await q("select to_regclass($1) as r", [`public.${rel}`]))[0].r === rel, `${rel} missing`);
  }
  assert((await q("select proname from pg_proc where proname='get_student_pyq_file_key'")).length === 1, "key resolver missing");
});

await ok("1. admin can create a PYQ collection", async () => {
  const year = nextPyqYear();
  await asCommit(bob.id, async () => {
    const rows = await q(
      `insert into public.pyq_collections (branch_id, exam_year, exam_session, title, created_by)
       values ($1,$2,'jan','Admin PYQ',$3) returning id`, [branch_id, year, bob.id]);
    assert(rows.length === 1, "admin insert failed");
  });
});

await ok("2. non-admin cannot create a PYQ collection", async () => {
  await as(alice.id, () => rejects(
    `insert into public.pyq_collections (branch_id, exam_year, exam_session, title, created_by)
     values ($1,$2,'jun','Nope',$3)`, /row-level security|permission denied/, [branch_id, nextPyqYear(), alice.id]));
});

await ok("3. student cannot create a PYQ file", async () => {
  const c = await adminPyqCollection();
  const id = await newUuid();
  await as(alice.id, () => rejects(
    `insert into public.pyq_files (id, collection_id, original_filename, storage_key, file_size, checksum, uploaded_by)
     values ($1,$2,'hack.pdf',$3,10,$4,$5)`, /row-level security|permission denied|pyq collection does not exist/,
    [id, c.id, `pyqs/${c.branch_id}/${c.id}/${id}.pdf`, nextSha(), alice.id]));
});

await ok("4. published collection is visible to students", async () => {
  const c = await adminPyqCollection({ status: "published" });
  await as(alice.id, async () => {
    const rows = await q("select id from public.student_pyq_collections where id=$1", [c.id]);
    assert(rows.length === 1, "published collection hidden");
  });
});

await ok("5. draft collection is not visible to students", async () => {
  const c = await adminPyqCollection({ status: "draft" });
  await as(alice.id, async () => assert((await q("select id from public.student_pyq_collections where id=$1", [c.id])).length === 0, "draft leaked"));
});

await ok("6. archived collection is not visible to students", async () => {
  const c = await adminPyqCollection({ status: "archived" });
  await as(alice.id, async () => assert((await q("select id from public.student_pyq_collections where id=$1", [c.id])).length === 0, "archived leaked"));
});

await ok("7. all active branches are browseable for published PYQs", async () => {
  const c = await adminPyqCollection({ branch: ise_branch_id, status: "published" });
  await as(alice.id, async () => assert((await q("select id from public.student_pyq_collections where id=$1", [c.id])).length === 1, "other branch published collection hidden"));
});

await ok("8. branch relationship is enforced for collections", async () => {
  await as(bob.id, () => rejects(
    `insert into public.pyq_collections (branch_id, exam_year, exam_session, title, created_by)
     values (gen_random_uuid(),$1,'jan','Bad branch',$2)`, /foreign key/, [nextPyqYear(), bob.id]));
});

await ok("9. duplicate collection for branch/year/session is rejected", async () => {
  const year = nextPyqYear();
  await adminPyqCollection({ year, session: "dec" });
  await as(bob.id, () => rejects(
    `insert into public.pyq_collections (branch_id, exam_year, exam_session, title, created_by)
     values ($1,$2,'dec','Duplicate',$3)`, /pyq_collections_branch_year_session_unique/, [branch_id, year, bob.id]));
});

await ok("10. admin can insert an unclassified draft PYQ file", async () => {
  const c = await adminPyqCollection();
  const f = await adminPyqFile(c);
  assert(f.collection_id === c.id && f.scheme_id === null && f.subject_id === null, "unclassified file insert failed");
});

await ok("11. valid optional subject classification succeeds", async () => {
  const c = await adminPyqCollection();
  const f = await adminPyqFile(c, { scheme_id, semester_id, subject_id: python.id, subject_code: "BPLCK105B" });
  assert(f.scheme_id === scheme_id && f.semester_id === semester_id && f.subject_id === python.id, "classification missing");
});

await ok("12. invalid academic classification cascade is rejected", async () => {
  const c = await adminPyqCollection();
  const id = await newUuid();
  await as(bob.id, () => rejects(
    `insert into public.pyq_files (id, collection_id, original_filename, storage_key, file_size, checksum, subject_id, uploaded_by)
     values ($1,$2,'bad.pdf',$3,10,$4,$5,$6)`, /classification_cascade|semester_id is required|scheme_id is required/,
    [id, c.id, `pyqs/${c.branch_id}/${c.id}/${id}.pdf`, nextSha(), python.id, bob.id]));
});

await ok("13. cross-branch subject classification fails", async () => {
  const c = await adminPyqCollection({ branch: branch_id });
  const id = await newUuid();
  await as(bob.id, () => rejects(
    `insert into public.pyq_files (id, collection_id, original_filename, storage_key, file_size, checksum, scheme_id, semester_id, subject_id, uploaded_by)
     values ($1,$2,'cross.pdf',$3,10,$4,$5,$6,$7,$8)`, /collection branch|foreign key/,
    [id, c.id, `pyqs/${c.branch_id}/${c.id}/${id}.pdf`, nextSha(), ise_scheme_id, ise_semester_id, ise_subject_id, bob.id]));
});

await ok("14. duplicate file checksum is rejected within a collection", async () => {
  const c = await adminPyqCollection();
  const checksum = nextSha();
  await adminPyqFile(c, { checksum, original_filename: "one.pdf" });
  await as(bob.id, async () => {
    const id = await newUuid();
    await rejects(
      `insert into public.pyq_files (id, collection_id, original_filename, storage_key, file_size, checksum, uploaded_by)
       values ($1,$2,'two.pdf',$3,10,$4,$5)`, /pyq_files_collection_checksum_unique/,
      [id, c.id, `pyqs/${c.branch_id}/${c.id}/${id}.pdf`, checksum, bob.id]);
  });
});

await ok("15. duplicate filename is rejected within a collection", async () => {
  const c = await adminPyqCollection();
  await adminPyqFile(c, { original_filename: "BCS501.pdf" });
  await as(bob.id, async () => {
    const id = await newUuid();
    await rejects(
      `insert into public.pyq_files (id, collection_id, original_filename, storage_key, file_size, checksum, uploaded_by)
       values ($1,$2,'bcs501.PDF',$3,10,$4,$5)`, /pyq_files_collection_filename_unique/,
      [id, c.id, `pyqs/${c.branch_id}/${c.id}/${id}.pdf`, nextSha(), bob.id]);
  });
});

await ok("16. students cannot read base PYQ tables or storage keys", async () => {
  const c = await adminPyqCollection({ status: "published" });
  const f = await adminPyqFile(c, { status: "published" });
  await as(alice.id, async () => {
    assert((await q("select id from public.pyq_files where id=$1", [f.id])).length === 0, "base pyq_files leaked through RLS");
    const safe = await q("select id, original_filename from public.student_pyq_files where id=$1", [f.id]);
    assert(safe.length === 1 && !("storage_key" in safe[0]), "student view leaked unsafe columns");
  });
});

await ok("17. signed URL key resolver requires authentication", async () => {
  const c = await adminPyqCollection({ status: "published" });
  const f = await adminPyqFile(c, { status: "published" });
  await as(null, () => rejects("select public.get_student_pyq_file_key($1)", /permission denied/, [f.id]));
});

await ok("18. published file under published collection can resolve a key", async () => {
  const c = await adminPyqCollection({ status: "published" });
  const f = await adminPyqFile(c, { status: "published" });
  await as(alice.id, async () => assert((await q("select public.get_student_pyq_file_key($1) as k", [f.id]))[0].k === f.storage_key, "key not returned"));
});

await ok("19. draft file cannot generate a signed URL key", async () => {
  const c = await adminPyqCollection({ status: "published" });
  const f = await adminPyqFile(c, { status: "draft" });
  await as(alice.id, async () => assert((await q("select public.get_student_pyq_file_key($1) as k", [f.id]))[0].k === null, "draft key leaked"));
});

await ok("20. archived file cannot generate a signed URL key", async () => {
  const c = await adminPyqCollection({ status: "published" });
  const f = await adminPyqFile(c, { status: "archived" });
  await as(alice.id, async () => assert((await q("select public.get_student_pyq_file_key($1) as k", [f.id]))[0].k === null, "archived key leaked"));
});

await ok("21. file under draft collection cannot generate a signed URL key", async () => {
  const c = await adminPyqCollection({ status: "draft" });
  const f = await adminPyqFile(c, { status: "published" });
  await as(alice.id, async () => assert((await q("select public.get_student_pyq_file_key($1) as k", [f.id]))[0].k === null, "draft collection key leaked"));
});

await ok("22. malformed IDs fail safely in key resolver", async () => {
  await as(alice.id, () => rejects("select public.get_student_pyq_file_key('not-a-uuid')", /invalid input syntax|invalid UUID/));
});

await ok("23. archive hides a published PYQ collection and file", async () => {
  const c = await adminPyqCollection({ status: "published" });
  const f = await adminPyqFile(c, { status: "published" });
  await asCommit(bob.id, async () => q("update public.pyq_collections set publication_status='archived' where id=$1", [c.id]));
  await as(alice.id, async () => {
    assert((await q("select id from public.student_pyq_collections where id=$1", [c.id])).length === 0, "archived collection visible");
    assert((await q("select id from public.student_pyq_files where id=$1", [f.id])).length === 0, "archived collection file visible");
  });
});

await ok("24. restore makes an archived published PYQ visible again", async () => {
  const c = await adminPyqCollection({ status: "archived" });
  await asCommit(bob.id, async () => q("update public.pyq_collections set publication_status='published' where id=$1", [c.id]));
  await as(alice.id, async () => assert((await q("select id from public.student_pyq_collections where id=$1", [c.id])).length === 1, "restored collection hidden"));
});

await ok("25. dependency-aware delete blocks a collection with files", async () => {
  const c = await adminPyqCollection();
  await adminPyqFile(c);
  await as(bob.id, () => rejects("select public.delete_pyq_collection($1)", /dependent file/, [c.id]));
});

await ok("26. safe deletion works for a dependency-free collection", async () => {
  const c = await adminPyqCollection();
  await asCommit(bob.id, async () => q("select public.delete_pyq_collection($1)", [c.id]));
  assert((await q("select 1 from public.pyq_collections where id=$1", [c.id])).length === 0, "collection survived delete");
});

await ok("27. safe deletion works for a PYQ file and returns its private key", async () => {
  const c = await adminPyqCollection();
  const f = await adminPyqFile(c);
  let rows;
  await asCommit(bob.id, async () => { rows = await q("select * from public.delete_pyq_file($1)", [f.id]); });
  assert(rows.length === 1 && rows[0].storage_key === f.storage_key, "delete did not return key");
  assert((await q("select 1 from public.pyq_files where id=$1", [f.id])).length === 0, "file survived delete");
});

await ok("28. students cannot delete PYQ records", async () => {
  const c = await adminPyqCollection();
  const f = await adminPyqFile(c);
  await asCommit(alice.id, async () => {
    assert((await q("delete from public.pyq_files where id=$1 returning id", [f.id])).length === 0, "student deleted file");
    assert((await q("delete from public.pyq_collections where id=$1 returning id", [c.id])).length === 0, "student deleted collection");
  });
  assert((await q("select 1 from public.pyq_files where id=$1", [f.id])).length === 1, "file missing after student delete");
});

await ok("29. PYQ RLS remains enabled", async () => {
  const rows = await q("select relname from pg_class where relname in ('pyq_collections','pyq_files','pyq_extraction_jobs','pyq_questions') and relrowsecurity");
  assert(rows.length === 4, "RLS disabled on a PYQ table");
});

console.log("\nPYQ discovery counts (Phase 34)");

await ok("30. student PYQ counts RPC exists and is authenticated-only", async () => {
  assert((await q("select proname from pg_proc where proname='get_student_pyq_filter_counts'")).length === 1, "counts RPC missing");
  await as(null, () => rejects(
    "select * from public.get_student_pyq_filter_counts(null::uuid,null::integer,null::text,null::uuid,null::uuid,null::uuid,null::text)",
    /permission denied/));
});

await ok("31. PYQ counts include published unclassified branch/year/session papers", async () => {
  const c = await adminPyqCollection({ branch: branch_id, year: nextPyqYear(), session: "jan", status: "published" });
  await adminPyqFile(c, { status: "published", original_filename: "unclassified-count.pdf" });
  await as(alice.id, async () => {
    const rows = await q(
      "select facet,value,count from public.get_student_pyq_filter_counts($1,null::integer,null::text,null::uuid,null::uuid,null::uuid,null::text)", [branch_id]);
    assert(rows.some((r) => r.facet === "branch" && r.value === branch_id && r.count >= 1), "branch count missing");
    assert(rows.some((r) => r.facet === "year" && r.value === String(c.exam_year) && r.count === 1), "year count missing");
    assert(rows.some((r) => r.facet === "session" && r.value === "jan" && r.count >= 1), "session count missing");
  });
});

await ok("32. PYQ counts are publication-aware and academic facets only count classified files", async () => {
  const year = nextPyqYear();
  const published = await adminPyqCollection({ branch: branch_id, year, session: "jun", status: "published" });
  const draftCollection = await adminPyqCollection({ branch: branch_id, year: nextPyqYear(), session: "jun", status: "draft" });
  await adminPyqFile(published, { status: "published", original_filename: "classified.pdf", scheme_id, semester_id, subject_id: python.id, subject_code: "BPLCK105B" });
  await adminPyqFile(published, { status: "draft", original_filename: "draft-file.pdf", scheme_id, semester_id, subject_id: python.id, subject_code: "BPLCK105B" });
  await adminPyqFile(draftCollection, { status: "published", original_filename: "draft-collection-file.pdf", scheme_id, semester_id, subject_id: python.id, subject_code: "BPLCK105B" });
  await as(alice.id, async () => {
    const rows = await q(
      "select facet,value,count from public.get_student_pyq_filter_counts($1,$2,'jun',null::uuid,null::uuid,null::uuid,null::text)", [branch_id, year]);
    assert(rows.some((r) => r.facet === "scheme" && r.value === scheme_id && r.count === 1), "scheme count included unpublished rows");
    assert(rows.some((r) => r.facet === "semester" && r.value === semester_id && r.count === 1), "semester count included unpublished rows");
    assert(rows.some((r) => r.facet === "subject" && r.value === python.id && r.count === 1), "subject count included unpublished rows");
  });
});

await ok("33. PYQ subject-code counts are case-insensitive and respect filters", async () => {
  const year = nextPyqYear();
  const jan = await adminPyqCollection({ branch: branch_id, year, session: "jan", status: "published" });
  const dec = await adminPyqCollection({ branch: branch_id, year: nextPyqYear(), session: "dec", status: "published" });
  await adminPyqFile(jan, { status: "published", original_filename: "case-code.pdf", scheme_id, semester_id, subject_id: os.id, subject_code: "BCS303" });
  await adminPyqFile(dec, { status: "published", original_filename: "other-code.pdf", scheme_id, semester_id, subject_id: python.id, subject_code: "BPLCK105B" });
  await as(alice.id, async () => {
    const rows = await q(
      "select facet,value,count from public.get_student_pyq_filter_counts($1,null::integer,null::text,null::uuid,null::uuid,null::uuid,'bcs303')", [branch_id]);
    assert(rows.some((r) => r.facet === "year" && r.value === String(year) && r.count === 1), "subject-code year count missing");
    assert(!rows.some((r) => r.facet === "year" && r.value === String(dec.exam_year)), "subject-code filter leaked another code");
  });
});

await ok("34. unclassified PYQ files can still be published and remain visible", async () => {
  const c = await adminPyqCollection({ status: "published" });
  const f = await adminPyqFile(c, { status: "draft", original_filename: "publish-unclassified.pdf" });
  await asCommit(bob.id, async () => q("update public.pyq_files set publication_status='published' where id=$1", [f.id]));
  await as(alice.id, async () => {
    const rows = await q("select id, scheme_id, semester_id, subject_id from public.student_pyq_files where id=$1", [f.id]);
    assert(rows.length === 1 && rows[0].scheme_id === null && rows[0].subject_id === null, "unclassified published file hidden");
  });
});

await ok("35. duplicate PYQ storage keys are rejected without deleting existing file rows", async () => {
  const c = await adminPyqCollection();
  const f = await adminPyqFile(c, { original_filename: "original-storage.pdf" });
  await as(bob.id, async () => {
    const id = await newUuid();
    await rejects(
      `insert into public.pyq_files (id, collection_id, original_filename, storage_key, file_size, checksum, uploaded_by)
       values ($1,$2,'collision.pdf',$3,10,$4,$5)`, /pyq_files_storage_key_unique_idx|duplicate key/,
      [id, c.id, f.storage_key, nextSha(), bob.id]);
  });
  assert((await q("select id from public.pyq_files where id=$1", [f.id])).length === 1, "original file was removed after collision");
});

console.log("\nPYQ analytics (Phase 35)");

await ok("36. student PYQ analytics RPC exists and is authenticated-only", async () => {
  assert((await q("select proname from pg_proc where proname='get_student_pyq_analytics'")).length === 1, "student analytics RPC missing");
  assert((await q("select proname from pg_proc where proname='get_admin_pyq_analytics'")).length === 1, "admin analytics RPC missing");
  await as(null, () => rejects(
    "select * from public.get_student_pyq_analytics(null::uuid,null::uuid,null::uuid,null::uuid)",
    /permission denied/));
});

await ok("37. student PYQ analytics are published-only and exclude drafts/archived rows", async () => {
  const [freshSubject] = await q(
    "insert into public.subjects (name, code, scheme_id, branch_id, semester_id) values ($1,$2,$3,$4,$5) returning id",
    [`Phase35 Analytics ${pyqHash}`, `P35A${pyqHash}`, scheme_id, branch_id, semester_id]);
  const year = nextPyqYear();
  const published = await adminPyqCollection({ branch: branch_id, year, session: "jul", status: "published" });
  const draftCollection = await adminPyqCollection({ branch: branch_id, year: nextPyqYear(), session: "jul", status: "draft" });
  const archivedCollection = await adminPyqCollection({ branch: branch_id, year: nextPyqYear(), session: "jul", status: "archived" });
  await adminPyqFile(published, { status: "published", original_filename: "analytics-published.pdf", scheme_id, semester_id, subject_id: freshSubject.id, subject_code: `P35A${pyqHash}` });
  await adminPyqFile(published, { status: "draft", original_filename: "analytics-draft-file.pdf", scheme_id, semester_id, subject_id: freshSubject.id, subject_code: `P35A${pyqHash}` });
  await adminPyqFile(published, { status: "archived", original_filename: "analytics-archived-file.pdf", scheme_id, semester_id, subject_id: freshSubject.id, subject_code: `P35A${pyqHash}` });
  await adminPyqFile(draftCollection, { status: "published", original_filename: "analytics-draft-collection.pdf", scheme_id, semester_id, subject_id: freshSubject.id, subject_code: `P35A${pyqHash}` });
  await adminPyqFile(archivedCollection, { status: "published", original_filename: "analytics-archived-collection.pdf", scheme_id, semester_id, subject_id: freshSubject.id, subject_code: `P35A${pyqHash}` });
  await as(alice.id, async () => {
    const rows = await q("select facet,value,count from public.get_student_pyq_analytics($1,null::uuid,null::uuid,$2)", [branch_id, freshSubject.id]);
    assert(rows.some((r) => r.facet === "summary" && r.value === "total" && r.count === 1), "unpublished rows counted");
    assert(rows.some((r) => r.facet === "year" && r.value === String(year) && r.count === 1), "published year missing");
  });
});

await ok("38. student PYQ analytics expose branch/year/session/year-session distributions", async () => {
  const year = nextPyqYear();
  const jan = await adminPyqCollection({ branch: branch_id, year, session: "jan", status: "published" });
  const dec = await adminPyqCollection({ branch: branch_id, year: nextPyqYear(), session: "dec", status: "published" });
  await adminPyqFile(jan, { status: "published", original_filename: "dist-jan.pdf" });
  await adminPyqFile(dec, { status: "published", original_filename: "dist-dec.pdf" });
  await as(alice.id, async () => {
    const rows = await q("select facet,value,count from public.get_student_pyq_analytics($1,null::uuid,null::uuid,null::uuid)", [branch_id]);
    assert(rows.some((r) => r.facet === "branch" && r.value === branch_id && r.count >= 2), "branch distribution missing");
    assert(rows.some((r) => r.facet === "year" && r.value === String(year) && r.count === 1), "year distribution missing");
    assert(rows.some((r) => r.facet === "session" && r.value === "jan" && r.count >= 1), "session distribution missing");
    assert(rows.some((r) => r.facet === "year_session" && r.value === `${year}:jan` && r.count === 1), "year/session distribution missing");
  });
});

await ok("39. student PYQ analytics count subject/semester coverage and keep unclassified papers unattributed", async () => {
  const [freshSubject] = await q(
    "insert into public.subjects (name, code, scheme_id, branch_id, semester_id) values ($1,$2,$3,$4,$5) returning id",
    [`Phase35 Subject Coverage ${pyqHash}`, `P35S${pyqHash}`, scheme_id, branch_id, semester_id]);
  const year = nextPyqYear();
  const c = await adminPyqCollection({ branch: branch_id, year, session: "jun", status: "published" });
  await adminPyqFile(c, { status: "published", original_filename: "subject-classified.pdf", scheme_id, semester_id, subject_id: freshSubject.id, subject_code: `P35S${pyqHash}` });
  await adminPyqFile(c, { status: "published", original_filename: "subject-unclassified.pdf" });
  await as(alice.id, async () => {
    const subjectRows = await q("select facet,value,count from public.get_student_pyq_analytics($1,null::uuid,null::uuid,$2)", [branch_id, freshSubject.id]);
    assert(subjectRows.some((r) => r.facet === "summary" && r.value === "total" && r.count === 1), "subject total wrong");
    assert(subjectRows.some((r) => r.facet === "semester" && r.value === semester_id && r.count === 1), "semester coverage missing for subject");
    const branchRows = await q("select facet,value,count from public.get_student_pyq_analytics($1,null::uuid,null::uuid,null::uuid)", [branch_id]);
    assert(branchRows.some((r) => r.facet === "summary" && r.value === "unclassified" && r.count >= 1), "unclassified branch count missing");
    assert(!subjectRows.some((r) => r.facet === "subject" && r.count > 1), "unclassified paper was attributed to subject");
  });
});

await ok("40. admin PYQ analytics are admin-only and expose published coverage without storage keys", async () => {
  const c = await adminPyqCollection({ branch: branch_id, year: nextPyqYear(), session: "dec", status: "published" });
  await adminPyqFile(c, { status: "published", original_filename: "admin-analytics.pdf", scheme_id, semester_id, subject_id: os.id, subject_code: "BCS303" });
  await as(alice.id, async () => {
    const rows = await q("select * from public.get_admin_pyq_analytics()");
    assert(rows.length === 0, "student saw admin analytics");
  });
  await as(bob.id, async () => {
    const rows = await q("select * from public.get_admin_pyq_analytics()");
    assert(rows.some((r) => r.facet === "summary" && r.value === "total_published" && r.count >= 1), "admin published total missing");
    assert(rows.some((r) => r.facet === "subject" && r.value === os.id && r.count >= 1), "admin subject coverage missing");
    assert(!rows.some((r) => Object.prototype.hasOwnProperty.call(r, "storage_key")), "storage key leaked");
  });
});

await ok("41. PYQ extraction schema exists without module/topic inference columns", async () => {
  for (const rel of ["pyq_extraction_jobs", "pyq_questions", "student_pyq_questions"]) {
    assert((await q("select to_regclass($1) as r", [`public.${rel}`]))[0].r === rel, `${rel} missing`);
  }
  const cols = await q("select table_name, column_name from information_schema.columns where table_schema='public' and table_name in ('pyq_files','pyq_questions') and column_name in ('topic','module_id','predicted_module_id','ai_confidence')");
  assert(cols.length === 0, "unexpected topic/module/AI inference column exists");
  assert((await q("select proname from pg_proc where proname='get_student_pyq_question_analytics'")).length === 1, "question analytics RPC missing");
});

console.log("\nPYQ question extraction (Phase 36)");

await ok("42. only admins can mutate extraction jobs and question rows", async () => {
  const c = await adminPyqCollection({ status: "published" });
  const f = await adminPyqFile(c, { status: "published" });
  await as(alice.id, () => rejects(
    `insert into public.pyq_extraction_jobs (pyq_file_id, extractor_version) values ($1,'pyq-deterministic-v1')`,
    /row-level security|permission denied/, [f.id]));
  await asCommit(bob.id, async () => {
    const [job] = await q("insert into public.pyq_extraction_jobs (pyq_file_id, status, attempt_count, extractor_version) values ($1,'PROCESSING',1,'pyq-deterministic-v1') returning id", [f.id]);
    const rows = await q(
      `insert into public.pyq_questions (pyq_file_id, extraction_job_id, question_label, question_text, extraction_state, source_text_hash)
       values ($1,$2,'1','Explain deterministic parsing from stored PDF text.','VERIFIED',$3) returning id`,
      [f.id, job.id, "a".repeat(64)]);
    assert(rows.length === 1, "admin question insert failed");
  });
  await as(alice.id, async () => {
    assert((await q("select id from public.pyq_extraction_jobs where pyq_file_id=$1", [f.id])).length === 0, "job leaked through base table");
    assert((await q("select id from public.pyq_questions where pyq_file_id=$1", [f.id])).length === 0, "questions leaked through base table");
    assert((await q("update public.pyq_questions set extraction_state='VERIFIED' where pyq_file_id=$1 returning id", [f.id])).length === 0, "student updated hidden question row");
  });
});

await ok("43. student question view inherits published parent visibility and verified-only policy", async () => {
  const [freshSubject] = await q(
    "insert into public.subjects (name, code, scheme_id, branch_id, semester_id) values ($1,$2,$3,$4,$5) returning id",
    [`Phase36 Visibility ${pyqHash}`, `P36V${pyqHash}`, scheme_id, branch_id, semester_id]);
  const published = await adminPyqCollection({ branch: branch_id, year: nextPyqYear(), session: "jan", status: "published" });
  const draft = await adminPyqCollection({ branch: branch_id, year: nextPyqYear(), session: "jan", status: "draft" });
  const verifiedFile = await adminPyqFile(published, { status: "published", original_filename: "verified-visible.pdf", scheme_id, semester_id, subject_id: freshSubject.id, subject_code: `P36V${pyqHash}` });
  const draftFile = await adminPyqFile(published, { status: "draft", original_filename: "draft-hidden.pdf", scheme_id, semester_id, subject_id: freshSubject.id, subject_code: `P36V${pyqHash}` });
  const draftCollectionFile = await adminPyqFile(draft, { status: "published", original_filename: "draft-collection-hidden.pdf", scheme_id, semester_id, subject_id: freshSubject.id, subject_code: `P36V${pyqHash}` });
  await adminPyqExtraction(verifiedFile, { questions: [
    { question_label: "1", question_text: "Explain verified source grounded extraction.", extraction_state: "VERIFIED", source_text_hash: "b".repeat(64), page_start: 1, page_end: 1 },
    { question_label: "2", question_text: "Explain candidate extraction not visible to students.", extraction_state: "EXTRACTED", source_text_hash: "c".repeat(64), page_start: 1, page_end: 1 },
    { question_label: "3", question_text: "Explain review state not visible to students.", extraction_state: "NEEDS_REVIEW", source_text_hash: "d".repeat(64), page_start: 2, page_end: 2 },
  ] });
  await adminPyqExtraction(draftFile, { questions: [{ question_label: "1", question_text: "Hidden because file is draft.", extraction_state: "VERIFIED", source_text_hash: "e".repeat(64) }] });
  await adminPyqExtraction(draftCollectionFile, { questions: [{ question_label: "1", question_text: "Hidden because collection is draft.", extraction_state: "VERIFIED", source_text_hash: "f".repeat(64) }] });
  await as(alice.id, async () => {
    const rows = await q("select pyq_file_id, question_label, page_start, page_end from public.student_pyq_questions where subject_id=$1", [freshSubject.id]);
    assert(rows.length === 1, `expected only one verified visible question, got ${rows.length}`);
    assert(rows[0].pyq_file_id === verifiedFile.id && rows[0].question_label === "1", "wrong visible question");
    assert(rows[0].page_start === 1 && rows[0].page_end === 1, "page provenance missing");
    assert(!Object.prototype.hasOwnProperty.call(rows[0], "storage_key"), "storage key leaked");
    assert(!Object.prototype.hasOwnProperty.call(rows[0], "error_message"), "internal error leaked");
  });
  await asCommit(bob.id, async () => q("update public.pyq_files set publication_status='archived' where id=$1", [verifiedFile.id]));
  await as(alice.id, async () => {
    assert((await q("select id from public.student_pyq_questions where subject_id=$1", [freshSubject.id])).length === 0, "archived parent still exposed questions");
  });
});

await ok("44. question analytics count exact normalized repetitions only from verified published questions", async () => {
  const [freshSubject] = await q(
    "insert into public.subjects (name, code, scheme_id, branch_id, semester_id) values ($1,$2,$3,$4,$5) returning id",
    [`Phase36 Repeats ${pyqHash}`, `P36R${pyqHash}`, scheme_id, branch_id, semester_id]);
  const c1 = await adminPyqCollection({ branch: branch_id, year: nextPyqYear(), session: "jun", status: "published" });
  const c2 = await adminPyqCollection({ branch: branch_id, year: nextPyqYear(), session: "dec", status: "published" });
  const f1 = await adminPyqFile(c1, { status: "published", original_filename: "repeat-one.pdf", scheme_id, semester_id, subject_id: freshSubject.id, subject_code: `P36R${pyqHash}` });
  const f2 = await adminPyqFile(c2, { status: "published", original_filename: "repeat-two.pdf", scheme_id, semester_id, subject_id: freshSubject.id, subject_code: `P36R${pyqHash}` });
  const f3 = await adminPyqFile(c2, { status: "draft", original_filename: "repeat-draft.pdf", scheme_id, semester_id, subject_id: freshSubject.id, subject_code: `P36R${pyqHash}` });
  const repeatedHash = "1".repeat(64);
  await adminPyqExtraction(f1, { questions: [{ question_label: "1", question_text: "Explain paging and segmentation.", extraction_state: "VERIFIED", source_text_hash: repeatedHash }] });
  await adminPyqExtraction(f2, { questions: [
    { question_label: "1", question_text: "Explain paging and segmentation.", extraction_state: "VERIFIED", source_text_hash: repeatedHash },
    { question_label: "2", question_text: "Explain virtual memory basics.", extraction_state: "VERIFIED", source_text_hash: "2".repeat(64) },
    { question_label: "3", question_text: "Unverified exact repeat must not count.", extraction_state: "EXTRACTED", source_text_hash: repeatedHash },
  ] });
  await adminPyqExtraction(f3, { questions: [{ question_label: "1", question_text: "Draft exact repeat must not count.", extraction_state: "VERIFIED", source_text_hash: repeatedHash }] });
  await as(alice.id, async () => {
    const rows = await q("select facet,value,label,count from public.get_student_pyq_question_analytics($1,null::uuid,null::uuid,$2)", [branch_id, freshSubject.id]);
    assert(rows.some((r) => r.facet === "summary" && r.value === "questions" && r.count === 3), "verified question count wrong");
    assert(rows.some((r) => r.facet === "summary" && r.value === "distinct_normalized" && r.count === 2), "distinct hash count wrong");
    assert(rows.some((r) => r.facet === "summary" && r.value === "repeated_normalized" && r.count === 1), "repeated hash count wrong");
    assert(rows.some((r) => r.facet === "repeated_question" && r.value === repeatedHash && r.count === 2), "exact repeat row missing");
  });
});

await ok("45. extraction jobs are one-row-per-file with safe retry metadata", async () => {
  const c = await adminPyqCollection({ status: "published" });
  const f = await adminPyqFile(c, { status: "published" });
  await adminPyqExtraction(f, { status: "NEEDS_REVIEW", attempt_count: 1, error_code: "no_question_boundaries", error_message: "No deterministic question boundaries were found." });
  await as(bob.id, () => rejects(
    `insert into public.pyq_extraction_jobs (pyq_file_id, status, attempt_count, extractor_version) values ($1,'PROCESSING',2,'pyq-deterministic-v1')`,
    /pyq_extraction_jobs_file_unique|duplicate key/, [f.id]));
  await adminPyqExtraction(f, { status: "COMPLETED", attempt_count: 2, questions: [{ question_label: "1", question_text: "Explain retry replacement semantics.", extraction_state: "VERIFIED", source_text_hash: "3".repeat(64) }] });
  const jobs = await q("select status, attempt_count, error_code, source_checksum from public.pyq_extraction_jobs where pyq_file_id=$1", [f.id]);
  assert(jobs.length === 1 && jobs[0].status === "COMPLETED" && jobs[0].attempt_count === 2, "retry metadata not updated");
  assert(jobs[0].source_checksum === null || /^[0-9a-f]{64}$/.test(jobs[0].source_checksum), "checksum constraint not hexadecimal");
});

await ok("46. question constraints preserve provenance and conservative states", async () => {
  const c = await adminPyqCollection({ status: "published" });
  const f = await adminPyqFile(c, { status: "published" });
  const job = await adminPyqExtraction(f, { questions: [] });
  await as(bob.id, () => rejects(
    `insert into public.pyq_questions (pyq_file_id, extraction_job_id, question_label, question_text, marks, page_start, page_end, extraction_state, source_text_hash)
     values ($1,$2,'1','Bad page order for deterministic provenance.',5,5,2,'VERIFIED',$3)`,
    /pyq_questions_page_order_valid|violates check/, [f.id, job.id, "4".repeat(64)]));
  await as(bob.id, () => rejects(
    `insert into public.pyq_questions (pyq_file_id, extraction_job_id, question_label, question_text, extraction_state, source_text_hash)
     values ($1,$2,'1','Bad state should fail.','PREDICTED',$3)`,
    /pyq_questions_state_valid|violates check/, [f.id, job.id, "5".repeat(64)]));
  await as(bob.id, () => rejects(
    `insert into public.pyq_questions (pyq_file_id, extraction_job_id, question_label, question_text, extraction_confidence, extraction_state, source_text_hash)
     values ($1,$2,'1','Bad confidence should fail.',1.5,'VERIFIED',$3)`,
    /pyq_questions_confidence_valid|violates check/, [f.id, job.id, "6".repeat(64)]));
});

console.log("\nPYQ extraction hardening (Phase 37)");

await ok("47. extraction job state machine rejects illegal transitions", async () => {
  const c = await adminPyqCollection({ status: "published" });
  const f = await adminPyqFile(c, { status: "published" });
  await as(bob.id, () => rejects(
    `insert into public.pyq_extraction_jobs (pyq_file_id, status, attempt_count, extractor_version) values ($1,'COMPLETED',1,'pyq-deterministic-v1')`,
    /invalid initial pyq extraction status|violates check/, [f.id]));
  await asCommit(bob.id, async () => {
    const [job] = await q("insert into public.pyq_extraction_jobs (pyq_file_id, status, attempt_count, extractor_version) values ($1,'PROCESSING',1,'pyq-deterministic-v1') returning id", [f.id]);
    await q("update public.pyq_extraction_jobs set status='COMPLETED', source_checksum=$2 where id=$1", [job.id, f.checksum]);
    await rejects("update public.pyq_extraction_jobs set status='FAILED' where id=$1", /invalid pyq extraction status transition|violates check/, [job.id]);
  });
});

await ok("48. atomic claim prevents duplicate concurrent processing and detects current jobs", async () => {
  const c = await adminPyqCollection({ status: "published" });
  const f = await adminPyqFile(c, { status: "published" });
  await asCommit(bob.id, async () => {
    const [first] = await q("select * from public.claim_pyq_extraction_job($1,'pyq-deterministic-v1',$2,false)", [f.id, f.checksum]);
    assert(first.claim_result === "claimed" && first.status === "PROCESSING", "first claim failed");
    const [second] = await q("select * from public.claim_pyq_extraction_job($1,'pyq-deterministic-v1',$2,false)", [f.id, f.checksum]);
    assert(second.claim_result === "already_processing", "second claim did not detect processing");
    await q("select * from public.complete_pyq_extraction_job($1,'COMPLETED',null,null,$2,$3::jsonb)", [first.id, f.checksum, JSON.stringify([{ question_label: "1", question_text: "Explain atomic current extraction.", extraction_state: "VERIFIED", source_text_hash: "7".repeat(64) }])]);
    const [current] = await q("select * from public.claim_pyq_extraction_job($1,'pyq-deterministic-v1',$2,false)", [f.id, f.checksum]);
    assert(current.claim_result === "already_current", "current extraction was not detected");
    const [forced] = await q("select * from public.claim_pyq_extraction_job($1,'pyq-deterministic-v1',$2,true)", [f.id, f.checksum]);
    assert(forced.claim_result === "claimed" && forced.attempt_count === first.attempt_count + 1, "force replacement did not claim retry");
  });
});

await ok("49. stale source checksum hides verified questions and analytics", async () => {
  const [freshSubject] = await q(
    "insert into public.subjects (name, code, scheme_id, branch_id, semester_id) values ($1,$2,$3,$4,$5) returning id",
    [`Phase37 Stale ${pyqHash}`, `P37S${pyqHash}`, scheme_id, branch_id, semester_id]);
  const c = await adminPyqCollection({ branch: branch_id, status: "published" });
  const f = await adminPyqFile(c, { status: "published", scheme_id, semester_id, subject_id: freshSubject.id, subject_code: `P37S${pyqHash}` });
  await adminPyqExtraction(f, { questions: [{ question_label: "1", question_text: "Explain stale source exclusion.", extraction_state: "VERIFIED", source_text_hash: "8".repeat(64) }] });
  await as(alice.id, async () => assert((await q("select id from public.student_pyq_questions where pyq_file_id=$1", [f.id])).length === 1, "current question not visible"));
  await asCommit(bob.id, async () => q("update public.pyq_files set checksum=$2 where id=$1", [f.id, "9".repeat(64)]));
  await as(alice.id, async () => {
    assert((await q("select id from public.student_pyq_questions where pyq_file_id=$1", [f.id])).length === 0, "stale question remained visible");
    const rows = await q("select facet,value,count from public.get_student_pyq_question_analytics($1,null::uuid,null::uuid,$2)", [branch_id, freshSubject.id]);
    assert(rows.some((r) => r.facet === "summary" && r.value === "questions" && r.count === 0), "stale question counted in analytics");
  });
});

await ok("50. extractor version mismatch hides verified questions", async () => {
  const [freshSubject] = await q(
    "insert into public.subjects (name, code, scheme_id, branch_id, semester_id) values ($1,$2,$3,$4,$5) returning id",
    [`Phase37 Version ${pyqHash}`, `P37V${pyqHash}`, scheme_id, branch_id, semester_id]);
  const c = await adminPyqCollection({ branch: branch_id, status: "published" });
  const f = await adminPyqFile(c, { status: "published", scheme_id, semester_id, subject_id: freshSubject.id, subject_code: `P37V${pyqHash}` });
  await adminPyqExtraction(f, { extractor_version: "pyq-deterministic-v0", questions: [{ question_label: "1", question_text: "Explain version mismatch exclusion.", extraction_state: "VERIFIED", source_text_hash: "a".repeat(64) }] });
  await as(alice.id, async () => assert((await q("select id from public.student_pyq_questions where pyq_file_id=$1", [f.id])).length === 0, "old extractor version visible"));
});

await ok("51. failed replacement leaves no visible partial verified data", async () => {
  const c = await adminPyqCollection({ branch: branch_id, status: "published" });
  const f = await adminPyqFile(c, { status: "published" });
  await adminPyqExtraction(f, { questions: [{ question_label: "1", question_text: "Explain previous verified data.", extraction_state: "VERIFIED", source_text_hash: "b".repeat(64) }] });
  await adminPyqExtraction(f, { status: "FAILED", error_code: "extraction_failed", error_message: "PDF text extraction failed.", questions: [{ question_label: "2", question_text: "This payload must not be inserted on failure.", extraction_state: "VERIFIED", source_text_hash: "c".repeat(64) }] });
  await as(alice.id, async () => assert((await q("select id from public.student_pyq_questions where pyq_file_id=$1", [f.id])).length === 0, "failed replacement remained visible"));
  const storedQuestions = await q("select id from public.pyq_questions where pyq_file_id=$1", [f.id]);
  assert(storedQuestions.length === 0, "failed replacement stored question rows");
});

await ok("52. question rows must match their extraction job file", async () => {
  const c = await adminPyqCollection({ branch: branch_id, status: "published" });
  const f1 = await adminPyqFile(c, { status: "published", original_filename: "match-one.pdf" });
  const f2 = await adminPyqFile(c, { status: "published", original_filename: "match-two.pdf" });
  const job = await adminPyqExtraction(f1, { questions: [] });
  await as(bob.id, () => rejects(
    `insert into public.pyq_questions (pyq_file_id, extraction_job_id, question_label, question_text, extraction_state, source_text_hash)
     values ($1,$2,'1','Mismatched provenance should fail.','VERIFIED',$3)`,
    /pyq_questions_job_file_match|foreign key/, [f2.id, job.id, "d".repeat(64)]));
});

console.log(`\n${passed} passed, ${failed} failed`);
await db.close();
process.exit(failed ? 1 : 0);
