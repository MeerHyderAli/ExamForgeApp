// Mock Supabase: GoTrue (auth) + a small PostgREST subset over PGlite running
// the project's real migrations, with RLS enforced per request via
// `set local role authenticated` + request.jwt.claim.sub.
import http from "node:http";
import { readdir, readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

const MIG = new URL("../migrations/", import.meta.url).pathname;
const db = new PGlite();
await db.exec(`
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  grant usage on schema public to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  create schema auth;
  create table auth.users (id uuid primary key default gen_random_uuid(), email text, raw_user_meta_data jsonb default '{}'::jsonb);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;`);
const skipSeed = process.env.SKIP_SEED === "1";
for (const f of (await readdir(MIG)).filter((f) => f.endsWith(".sql")).sort()) {
  if (skipSeed && f.includes("seed")) continue;
  await db.exec(await readFile(`${MIG}/${f}`, "utf8"));
}
console.log("migrations applied", skipSeed ? "(no seed)" : "");

const users = new Map(), sessions = new Map();
const tok = () => Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);
const session = (u) => { const t = tok(); sessions.set(t, u); return { access_token: t, token_type: "bearer", expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: tok(), user: u }; };

// --- tiny PostgREST -------------------------------------------------------
// table -> { alias -> [table, fkcol] }            (many-to-one: row[fk] = child.id)
// table -> { alias -> [table, "<-", fkcol] }      (one-to-many: child[fk] = row.id)
const EMB = {
  profiles: { scheme: ["schemes", "scheme_id"], branch: ["branches", "branch_id"], semester: ["semesters", "semester_id"], schemes: ["schemes", "scheme_id"], branches: ["branches", "branch_id"], semesters: ["semesters", "semester_id"] },
  generated_answers: { subject: ["subjects", "subject_id"], subjects: ["subjects", "subject_id"], module: ["modules", "module_id"], modules: ["modules", "module_id"], saved_answers: ["saved_answers", "<-", "generated_answer_id"] },
  quizzes: { subject: ["subjects", "subject_id"], subjects: ["subjects", "subject_id"], module: ["modules", "module_id"], modules: ["modules", "module_id"], quiz_attempts: ["quiz_attempts", "<-", "quiz_id"] },
  subjects: { modules: ["modules", "<-", "subject_id"] },
  document_sources: { subject: ["subjects", "subject_id"], subjects: ["subjects", "subject_id"], module: ["modules", "module_id"], modules: ["modules", "module_id"] },
  pyq_collections: { branch: ["branches", "branch_id"], branches: ["branches", "branch_id"], files: ["pyq_files", "<-", "collection_id"], pyq_files: ["pyq_files", "<-", "collection_id"] },
  pyq_files: { collection: ["pyq_collections", "collection_id"], pyq_collections: ["pyq_collections", "collection_id"], scheme: ["schemes", "scheme_id"], schemes: ["schemes", "scheme_id"], semester: ["semesters", "semester_id"], semesters: ["semesters", "semester_id"], subject: ["subjects", "subject_id"], subjects: ["subjects", "subject_id"] },
  important_questions: { subject: ["subjects", "subject_id"], subjects: ["subjects", "subject_id"], module: ["modules", "module_id"], modules: ["modules", "module_id"] },
  saved_answers: { generated_answer: ["generated_answers", "generated_answer_id"], generated_answers: ["generated_answers", "generated_answer_id"] },
  academic_results: { schemes: ["schemes", "scheme_id"], academic_result_subjects: ["academic_result_subjects", "<-", "result_id"] },
};
function parseSelect(table, sel) {
  const cols = [], embeds = [];
  let depth = 0, cur = "";
  for (const ch of sel) { if (ch === "(") depth++; if (ch === ")") depth--; if (ch === "," && depth === 0) { cols.push(cur); cur = ""; } else cur += ch; }
  if (cur) cols.push(cur);
  const plain = [];
  for (const c of cols) {
    const m = c.match(/^(?:(\w+):)?(\w+)(?:!(\w+))?\((.*)\)$/);
    if (m) { const alias = m[1] ?? m[2]; const hint = m[3]; const spec = (EMB[table] ?? {})[m[2]] ?? [m[2], null]; const reverse = spec[1] === "<-"; embeds.push({ alias, table: spec[0], fk: reverse ? spec[2] : spec[1], reverse, cols: m[4].trim() || "*", hint }); }
    else plain.push(c);
  }
  const fkCols = embeds.filter((e) => !e.reverse).map((e) => e.fk).filter(Boolean);
  const needId = embeds.some((e) => e.reverse) ? ["id"] : [];
  const plainCols = plain.length ? [...new Set([...plain, ...fkCols, ...needId])].join(",") : "*";
  return { plain: plainCols, embeds, hidden: plain.length && !plain.includes("*") ? [...fkCols, ...needId].filter((c) => !plain.includes(c)) : [] };
}
const OPS = { eq: "=", gte: ">=", lte: "<=", gt: ">", lt: "<", neq: "<>", like: "like", ilike: "ilike" };
async function rest(req, res, body, u, user) {
  const table = u.pathname.replace("/rest/v1/", "");
  const params = [];
  const P = (v) => { params.push(v); return `$${params.length}`; };
  const where = [];
  let order = "", limit = "", offset = "", select = "*";
  for (const [k, v] of u.searchParams) {
    if (k === "select" || k === "on_conflict") { if (k === "select") select = v; }
    else if (k === "order") order = " order by " + v.split(",").map((o) => { const [c, ...f] = o.split("."); return `"${c}" ${f.includes("desc") ? "desc" : "asc"}${f.includes("nullslast") ? " nulls last" : f.includes("nullsfirst") ? " nulls first" : ""}`; }).join(",");
    else if (k === "limit") limit = ` limit ${+v}`;
    else if (k === "offset") offset = ` offset ${+v}`;
    else { const [op, ...rest] = v.split("."); const val = rest.join("."); const filterValue = (value) => P(k === "is_active" ? value === "true" : value); if (OPS[op]) where.push(`"${k}" ${OPS[op]} ${filterValue(val)}`); else if (op === "is") where.push(`"${k}" is ${val}`); else if (op === "not") { const [op2, ...r2] = rest; const v2 = r2.join("."); if (op2 === "is") where.push(`"${k}" is not ${v2}`); else if (OPS[op2]) where.push(`not ("${k}" ${OPS[op2]} ${filterValue(v2)})`); } else if (op === "in") where.push(`"${k}" in (${val.slice(1, -1).split(",").map((x) => filterValue(x)).join(",")})`); }
  }
  const { plain, embeds, hidden } = parseSelect(table, select);
  for (const e of embeds) {
    if (e.reverse) continue;
    const fks = (await db.query(`select conname from pg_constraint where contype='f' and conrelid=$1::regclass and confrelid=$2::regclass`, [`public.${table}`, `public.${e.table}`])).rows.map((r) => r.conname);
    if (e.hint && !fks.includes(e.hint) && e.hint !== "inner") { res.writeHead(400, { "content-type": "application/json" }); return res.end(JSON.stringify({ code: "PGRST200", message: `Could not find a relationship between '${table}' and '${e.table}' using the hint '${e.hint}'` })); }
    if (!e.hint && fks.length > 1) { res.writeHead(300, { "content-type": "application/json" }); return res.end(JSON.stringify({ code: "PGRST201", message: `Could not embed because more than one relationship was found for '${table}' and '${e.table}'` })); }
  }
  const w = where.length ? " where " + where.join(" and ") : "";
  const prefer = req.headers.prefer ?? "";
  let sql;
  const innerRev = embeds.filter((e) => e.reverse && e.hint === "inner").map((e) => ` and exists (select 1 from "${e.table}" x where x."${e.fk}" = "${table}".id)`).join("");
  const w2 = innerRev ? (w ? w + innerRev : " where true" + innerRev) : w;
  if (req.method === "GET" || req.method === "HEAD") {
    if (/count=exact/.test(prefer) && req.method === "HEAD") sql = `select count(*)::int c from "${table}"${w2}`;
    else if (/count=exact/.test(prefer)) sql = `select ${plain}, (select count(*) from "${table}"${w2})::int __total from "${table}"${w2}${order}${limit}${offset}`;
    else sql = `select ${plain} from "${table}"${w2}${order}${limit}${offset}`;
  } else if (req.method === "POST") {
    const rows = Array.isArray(body) ? body : [body]; const keys = Object.keys(rows[0]);
    // PostgREST upsert: Prefer resolution=merge-duplicates + ?on_conflict=col
    const onConflict = u.searchParams.get("on_conflict");
    const upsert = /merge-duplicates/.test(prefer) && onConflict ? ` on conflict ("${onConflict.replace(/[^a-z0-9_,]/g, "")}") do update set ${keys.filter((k) => k !== onConflict).map((k) => `"${k}" = excluded."${k}"`).join(",")}` : "";
    // PostgREST only returns the explicitly requested representation. Honour
    // that projection so column-level privacy tests match hosted Supabase.
    sql = `insert into "${table}" (${keys.map((k) => `"${k}"`).join(",")}) values ${rows.map((r) => `(${keys.map((k) => P(typeof r[k] === "object" && r[k] !== null ? JSON.stringify(r[k]) : r[k])).join(",")})`).join(",")}${upsert} returning ${plain}`;
  } else if (req.method === "PATCH") {
    const keys = Object.keys(body);
    sql = `update "${table}" set ${keys.map((k) => `"${k}" = ${P(typeof body[k] === "object" && body[k] !== null ? JSON.stringify(body[k]) : body[k])}`).join(",")}${w} returning ${plain}`;
  } else if (req.method === "DELETE") sql = `delete from "${table}"${w} returning *`;

  const send = (s, o, h = {}) => { res.writeHead(s, { "content-type": "application/json", ...h }); res.end(JSON.stringify(o)); };
  await db.exec("begin");
  try {
    if (user) { await db.exec("set local role authenticated"); await db.query("select set_config('request.jwt.claim.sub', $1, true)", [user.id]); }
    else await db.exec("set local role anon");
    let rows = (await db.query(sql, params)).rows;
    for (const e of embeds) for (const r of rows) {
      const fk = e.fk ?? `${e.table.replace(/s$/, "")}_id`;
      if (e.reverse) r[e.alias] = (await db.query(`select ${e.cols} from "${e.table}" where "${fk}" = $1`, [r.id])).rows;
      else r[e.alias] = r[fk] == null ? null : (await db.query(`select ${e.cols} from "${e.table}" where id = $1`, [r[fk]])).rows[0] ?? null;
    }
    for (const r of rows) for (const h of hidden) delete r[h];
    await db.exec("commit");
    if (/count=exact/.test(prefer) && req.method === "HEAD") { res.writeHead(206, { "content-range": `0-0/${rows[0].c}`, "content-type": "application/json" }); return res.end(); }
    if (/count=exact/.test(prefer)) { const total = rows[0]?.__total ?? (await db.query(`select count(*)::int c from "${table}"${w2}`, params)).rows[0].c; for (const r of rows) delete r.__total; res.writeHead(206, { "content-range": `0-${Math.max(0, rows.length - 1)}/${total}`, "content-type": "application/json" }); return res.end(JSON.stringify(rows)); }
    const acceptSingle = /vnd\.pgrst\.object/.test(req.headers.accept ?? "");
    if (acceptSingle) { if (rows.length !== 1) return send(406, { code: "PGRST116", message: "JSON object requested, multiple (or no) rows returned", details: `${rows.length} rows` }); return send(200, rows[0]); }
    if (req.method !== "GET" && !/return=representation/.test(prefer)) return send(204, null);
    return send(req.method === "POST" ? 201 : 200, rows);
  } catch (e) {
    await db.exec("rollback");
    const code = e.message.match(/SQLSTATE (\d{5})/)?.[1] ?? (/violates row-level/.test(e.message) ? "42501" : /permission denied/.test(e.message) ? "42501" : /violates foreign key/.test(e.message) ? "23503" : /unique/.test(e.message) ? "23505" : /check constraint/.test(e.message) ? "23514" : "P0001");
    console.log("  [rest error]", req.method, table, code, e.message.split("\n")[0]);
    return send(code === "42501" ? 401 : 400, { code, message: e.message, details: null, hint: null });
  }
}

// Minimal PostgREST RPC: `select public.fn(named args)` under the caller's role; scalar/composite result.
async function rpc(req, res, body, u, user) {
  const fn = u.pathname.replace("/rest/v1/rpc/", "").replace(/[^a-z0-9_]/g, "");
  const send = (s, o) => { res.writeHead(s, { "content-type": "application/json" }); res.end(JSON.stringify(o)); };
  const names = Object.keys(body ?? {});
  const args = names.map((n, i) => `"${n.replace(/[^a-z0-9_]/g, "")}" => $${i + 1}`).join(", ");
  await db.exec("begin");
  try {
    if (user) { await db.exec("set local role authenticated"); await db.query("select set_config('request.jwt.claim.sub', $1, true)", [user.id]); }
    else await db.exec("set local role anon");
    // Calling in FROM expands a composite return exactly once. Selecting a
    // composite expression with `.*` can evaluate a volatile writer once per
    // field, which would break the atomic result RPC in this adapter.
    const { rows } = await db.query(`select * from public."${fn}"(${args})`, names.map((n) => body[n]));
    // Set-returning functions (`returns table`/`setof`) surface as a JSON array
    // on real PostgREST regardless of row count; scalar/single-composite
    // functions surface as a single value. Mirror that so multi-row results
    // (e.g. academic_entity_dependents) aren't lossily collapsed here.
    const retset = await db.query(
      "select p.proretset from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname='public' and p.proname=$1 limit 1",
      [fn]
    );
    const isSet = retset.rows[0]?.proretset === true;
    // PostgREST commits successful RPC calls. This matters for the atomic
    // result mutations and makes this test adapter match hosted Supabase.
    await db.exec("commit");
    if (isSet) return send(200, rows);
    const one = rows[0] ?? null;
    const scalar = one && Object.keys(one).length === 1 && Object.prototype.hasOwnProperty.call(one, fn) ? one[fn] : one;
    return send(200, scalar);
  } catch (e) {
    await db.exec("rollback");
    // Prefer the real SQLSTATE the function raised (matches hosted PostgREST);
    // fall back to message sniffing only when PGlite didn't surface a code.
    const code = e.code
      ? e.code
      : /permission denied|row-level security/.test(e.message)
        ? "42501"
        : /unique constraint/.test(e.message)
          ? "23505"
          : /foreign key/.test(e.message)
            ? "23503"
            : /check constraint/.test(e.message)
              ? "23514"
              : "P0001";
    console.log("  [rpc error]", fn, code, e.message.split("\n")[0]);
    return send(code === "42501" ? 401 : 400, { code, message: e.message, details: null, hint: null });
  }
}

http.createServer(async (req, res) => {
  let b = ""; for await (const c of req) b += c; const j = b ? JSON.parse(b) : {}; const u = new URL(req.url, "http://x");
  const send = (s, o) => { res.writeHead(s, { "content-type": "application/json" }); res.end(JSON.stringify(o)); };
  const bearer = (req.headers.authorization || "").replace("Bearer ", "");
  const authUser = sessions.get(bearer) ?? null;
  console.log(" ", req.method, u.pathname + (u.search.length > 80 ? u.search.slice(0, 80) + "…" : u.search), authUser ? `(as ${authUser.email})` : "(anon)");
  if (u.pathname.startsWith("/rest/v1/rpc/")) return rpc(req, res, j, u, authUser);
  if (u.pathname.startsWith("/rest/v1/")) return rest(req, res, j, u, authUser);
  if (u.pathname === "/auth/v1/signup") {
    const { rows: [{ id }] } = await db.query("insert into auth.users (email, raw_user_meta_data) values ($1,$2) returning id", [j.email, JSON.stringify(j.data ?? {})]);
    const user = { id, email: j.email, aud: "authenticated", role: "authenticated", user_metadata: j.data ?? {}, app_metadata: {}, created_at: new Date().toISOString() };
    users.set(j.email, { ...user, password: j.password }); return send(200, session(user));
  }
  if (u.pathname === "/auth/v1/token") { const x = users.get(j.email); if (!x || x.password !== j.password) return send(400, { error: "invalid_grant", error_description: "Invalid login credentials" }); const user = { ...x }; delete user.password; return send(200, session(user)); }
  if (u.pathname === "/auth/v1/user" && req.method === "PUT") {
    if (!authUser) return send(401, { message: "invalid JWT" });
    if (typeof j.password === "string") { if (j.password.length < 6) return send(422, { code: "weak_password", error_code: "weak_password", msg: "Password should be at least 6 characters." }); const x = users.get(authUser.email); if (x && x.password === j.password) return send(422, { code: "same_password", error_code: "same_password", msg: "New password should be different from the old password." }); if (x) x.password = j.password; }
    return send(200, authUser);
  }
  if (u.pathname === "/auth/v1/user") return authUser ? send(200, authUser) : send(401, { message: "invalid JWT" });
  if (u.pathname === "/auth/v1/logout") return send(204, {});
  // TEST-ONLY: emulates the operator's manual `update profiles set role=...` SQL.
  if (u.pathname === "/__test/set-role") { await db.query("update public.profiles set role=$1 where id=$2", [j.role, j.userId]); return send(200, {}); }
  // TEST-ONLY: superuser SQL for fixtures the API can never create (e.g. legacy rows without a hash).
  if (u.pathname === "/__test/sql") { try { return send(200, (await db.query(j.sql, j.params ?? [])).rows); } catch (e) { return send(400, { message: e.message }); } }
  return send(404, { message: "nf " + u.pathname });
}).listen(54321, "0.0.0.0", () => console.log("mock supabase on 54321"));
