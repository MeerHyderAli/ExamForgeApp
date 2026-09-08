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
for (const f of files) {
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
await ok("regular users cannot insert/update/delete academic data", async () => {
  await as(alice.id, () => rejects(
    "insert into public.schemes (name) values ('hack')", /permission denied/));
  await as(alice.id, () => rejects(
    "update public.branches set name='hack'", /permission denied/));
  await as(alice.id, () => rejects("delete from public.subjects", /permission denied/));
  await as(alice.id, () => rejects("delete from public.modules", /permission denied/));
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
  await rejects("insert into public.semesters (scheme_id, branch_id, number) values ($1,$2,9)",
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
const docCols = "subject_id, document_type, file_name, storage_key, file_size, checksum, uploaded_by";
await ok("student cannot read/insert/delete document_sources", async () => {
  await as(alice.id, () => rejects(
    `insert into public.document_sources (${docCols}) values ($1,'syllabus','s.pdf','k/1.pdf',10,$2,$3)`,
    /row-level security/, [python.id, CK, alice.id]));
  await as(alice.id, async () => assert((await q("select count(*)::int c from public.document_sources"))[0].c === 0));
});
let docId;
await ok("admin can insert a syllabus as themselves and read it back", async () => {
  docId = await asCommit(bob.id, async () => {
    const r = await q(`insert into public.document_sources (${docCols}) values ($1,'syllabus','Syllabus.pdf','k/2.pdf',10,$2,$3) returning id, status, storage_provider, mime_type`, [python.id, CK, bob.id]);
    assert(r[0].status === "uploaded" && r[0].storage_provider === "r2" && r[0].mime_type === "application/pdf");
    return r[0].id;
  });
  await as(bob.id, async () => assert((await q("select count(*)::int c from public.document_sources"))[0].c === 1));
});
await ok("admin cannot insert on behalf of another user", async () => {
  await as(bob.id, () => rejects(
    `insert into public.document_sources (${docCols}) values ($1,'syllabus','s.pdf','k/3.pdf',10,$2,$3)`,
    /row-level security/, [python.id, "b".repeat(64), alice.id]));
});
await ok("document_sources rejects invalid type/status/month/year/checksum", async () => {
  await rejects(`insert into public.document_sources (${docCols}) values ($1,'notes','s.pdf','k/4.pdf',10,$2,$3)`, /document_sources_type_valid|document_sources_exam_metadata_matches_type/, [python.id, "c".repeat(64), bob.id]);
  await rejects(`insert into public.document_sources (${docCols}, status) values ($1,'syllabus','s.pdf','k/4.pdf',10,$2,$3,'done')`, /document_sources_status_valid/, [python.id, "c".repeat(64), bob.id]);
  await rejects(`insert into public.document_sources (${docCols}, exam_month, exam_year) values ($1,'question_paper','q.pdf','k/4.pdf',10,$2,$3,'march',2024)`, /document_sources_exam_month_valid|document_sources_exam_metadata_matches_type/, [python.id, "c".repeat(64), bob.id]);
  await rejects(`insert into public.document_sources (${docCols}, exam_month, exam_year) values ($1,'question_paper','q.pdf','k/4.pdf',10,$2,$3,'june',1999)`, /document_sources_exam_year_valid|document_sources_exam_metadata_matches_type/, [python.id, "c".repeat(64), bob.id]);
  await rejects(`insert into public.document_sources (${docCols}) values ($1,'syllabus','s.pdf','k/4.pdf',10,'nothex',$2)`, /document_sources_checksum_sha256/, [python.id, bob.id]);
});
await ok("question papers require exam session; syllabi must not have one", async () => {
  await rejects(`insert into public.document_sources (${docCols}) values ($1,'question_paper','q.pdf','k/5.pdf',10,$2,$3)`, /document_sources_exam_metadata_matches_type/, [python.id, "d".repeat(64), bob.id]);
  await rejects(`insert into public.document_sources (${docCols}, exam_month, exam_year) values ($1,'syllabus','s.pdf','k/5.pdf',10,$2,$3,'june',2024)`, /document_sources_exam_metadata_matches_type/, [python.id, "d".repeat(64), bob.id]);
});
await ok("duplicate checksum per subject and duplicate QP session are rejected", async () => {
  await rejects(`insert into public.document_sources (${docCols}) values ($1,'syllabus','again.pdf','k/6.pdf',10,$2,$3)`, /document_sources_subject_checksum_unique_idx/, [python.id, CK, bob.id]);
  await q(`insert into public.document_sources (${docCols}, exam_month, exam_year) values ($1,'question_paper','q.pdf','k/7.pdf',10,$2,$3,'june',2024)`, [python.id, "e".repeat(64), bob.id]);
  await rejects(`insert into public.document_sources (${docCols}, exam_month, exam_year) values ($1,'question_paper','q2.pdf','k/8.pdf',10,$2,$3,'june',2024)`, /document_sources_question_paper_session_unique_idx/, [python.id, "f".repeat(64), bob.id]);
});
await ok("nobody has UPDATE on document_sources yet; admin can delete", async () => {
  await as(bob.id, () => rejects("update public.document_sources set status='processed' where id=$1", /permission denied/, [docId]));
  await as(alice.id, async () => assert((await q("delete from public.document_sources where id=$1 returning id", [docId])).length === 0));
  await asCommit(bob.id, async () => assert((await q("delete from public.document_sources where id=$1 returning id", [docId])).length === 1));
});
await ok("anon has no access to document_sources", async () => {
  await as(null, () => rejects("select * from public.document_sources", /permission denied/));
});
await q("update public.profiles set role='student' where id=$1", [bob.id]);

console.log(`\n${passed} passed, ${failed} failed`);
await db.close();
process.exit(failed ? 1 : 0);
