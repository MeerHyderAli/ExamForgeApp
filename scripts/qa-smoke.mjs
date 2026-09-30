#!/usr/bin/env node
/**
 * Phase 22 — production-build HTTP smoke suite.
 *
 * Runs against `next start` + `supabase/tests/mock-supabase.mjs` (see docs/QA.md
 * for the exact recipe). It is deliberately browser-free: it exercises the
 * real proxy (middleware), server components, RSC payloads and headers over
 * HTTP for anonymous and authenticated students.
 *
 *   APP=http://127.0.0.1:3000 SB=http://127.0.0.1:54321 node scripts/qa-smoke.mjs
 *
 * Exit code is non-zero on any failure. Never depends on real credentials.
 */
const APP = process.env.APP ?? "http://127.0.0.1:3000";
const SB = process.env.SB ?? "http://127.0.0.1:54321";
const SB_HOST = new URL(SB).hostname.split(".")[0]; // @supabase/ssr storage key uses the first host label
const COOKIE = `sb-${SB_HOST}-auth-token`;

let pass = 0;
let fail = 0;
const failures = [];
async function check(name, fn) {
  try {
    await fn();
    pass++;
    console.log(`  ✓ ${name}`);
  } catch (e) {
    fail++;
    failures.push(name);
    console.log(`  ✗ ${name}\n      ${String(e.message ?? e).split("\n")[0].slice(0, 300)}`);
  }
}
const eq = (a, b, m) => { if (a !== b) throw new Error(`${m ?? "expected"} ${JSON.stringify(b)}, got ${JSON.stringify(a)}`); };
const ok = (c, m) => { if (!c) throw new Error(m ?? "assertion failed"); };

async function sql(q, params = []) {
  const r = await fetch(`${SB}/__test/sql`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ sql: q, params }) });
  if (!r.ok) throw new Error(`sql failed: ${await r.text()}`);
  return r.json();
}
async function signUp(email, fullName) {
  const r = await fetch(`${SB}/auth/v1/signup`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "password123", data: { full_name: fullName } }) });
  const s = await r.json();
  if (!s.access_token) throw new Error("signup failed " + JSON.stringify(s).slice(0, 200));
  const session = { access_token: s.access_token, refresh_token: s.refresh_token ?? "r", expires_at: Math.floor(Date.now() / 1000) + 3600, expires_in: 3600, token_type: "bearer", user: s.user };
  const cookie = `${COOKIE}=base64-${Buffer.from(JSON.stringify(session)).toString("base64")}`;
  return { id: s.user.id, email, cookie, accessToken: s.access_token };
}
async function onboard(userId) {
  const [sem] = await sql("select s.id, s.scheme_id, s.branch_id from semesters s where s.number = 3 limit 1");
  await sql("update profiles set scheme_id=$1, branch_id=$2, semester_id=$3, onboarding_completed = true where id=$4", [sem.scheme_id, sem.branch_id, sem.id, userId]);
  return sem;
}
const get = (path, cookie, extra = {}) => fetch(APP + path, { redirect: "manual", headers: cookie ? { cookie, ...extra } : extra });
const loc = (r) => r.headers.get("location") ?? "";

const PROTECTED = ["/dashboard", "/my-semester", "/search", "/student-corner", "/important-questions", "/quiz", "/answers", "/performance", "/study-plan", "/exam-prep", "/progress", "/readiness", "/assistant", "/ask", "/pyqs", "/profile", "/saved", "/support", "/onboarding", "/admin"];

const stamp = Date.now();
const alice = await signUp(`alice${stamp}@example.com`, "Alice QA");
const bob = await signUp(`bob${stamp}@example.com`, "Bob QA");
const fresh = await signUp(`fresh${stamp}@example.com`, "Fresh QA");
const sem = await onboard(alice.id);
await onboard(bob.id);
const [subject] = await sql("select id from subjects where semester_id=$1 and is_active limit 1", [sem.id]);
const [mod] = await sql("select id from modules where subject_id=$1 order by number limit 1", [subject.id]);
// Deterministic foreign scope: a subject from another semester that actually has subjects
// (the seed has several semester rows without subjects; an unordered `limit 1` made this flaky — Phase 23).
const [foreignSubject] = await sql("select s.id from subjects s where s.semester_id <> $1 order by s.id limit 1", [sem.id]).catch(() => [null]);
const BAD_UUID = "ffffffff-ffff-4fff-8fff-ffffffffffff";

console.log("\nAuthentication / route protection");
for (const p of PROTECTED) {
  await check(`anonymous ${p} → 307 /auth/login?next=`, async () => {
    const r = await get(p);
    eq(r.status, 307);
    ok(loc(r).startsWith("/auth/login?next=" + encodeURIComponent(p)) || loc(r).startsWith(`${APP}/auth/login?next=`), `location ${loc(r)}`);
  });
}
await check("anonymous /auth/login renders 200 with form; ?next=//evil is dropped", async () => {
  const r = await get("/auth/login?next=//evil.example");
  eq(r.status, 200);
  const h = await r.text();
  ok(!/name="next"/.test(h), "hidden next field must not be rendered for an unsafe value");
});
await check("anonymous /auth/login?next=/quiz keeps a safe next", async () => {
  const h = await (await get("/auth/login?next=%2Fquiz")).text();
  ok(/name="next" value="\/quiz"/.test(h) || /value="\/quiz"[^>]*name="next"/.test(h), "hidden next field");
});
await check("invalid credentials rejected by GoTrue (400)", async () => {
  const r = await fetch(`${SB}/auth/v1/token?grant_type=password`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: alice.email, password: "wrong" }) });
  ok(r.status >= 400);
});
await check("garbage session cookie is treated as anonymous (no 500)", async () => {
  const r = await get("/dashboard", `${COOKIE}=base64-${Buffer.from("{not json").toString("base64")}`);
  eq(r.status, 307);
});
await check("authenticated user visiting /auth/login is redirected to the app", async () => {
  const r = await get("/auth/login", alice.cookie);
  eq(r.status, 307);
  ok(/\/dashboard/.test(loc(r)), loc(r));
});
await check("un-onboarded user is redirected from /dashboard to /onboarding", async () => {
  const r = await get("/dashboard", fresh.cookie);
  eq(r.status, 307);
  ok(/\/onboarding/.test(loc(r)), loc(r));
});
await check("un-onboarded user gets /onboarding 200", async () => {
  eq((await get("/onboarding", fresh.cookie)).status, 200);
});

console.log("\nPublic plan information");
await check("public /plans stays informational and leaks no checkout key when Test billing is absent", async () => {
  const r = await get("/plans");
  eq(r.status, 200);
  const h = await r.text();
  ok(/Choose the access that fits your preparation/.test(h), "plan heading present");
  ok(/Sign in to upgrade/.test(h), "anonymous upgrade path present");
  ok(!/rzp_test_|RAZORPAY_KEY_SECRET|EXAMFORGE_BILLING_MUTATION_TOKEN/.test(h), "billing configuration leaked");
  ok(!/checkout\.razorpay\.com/.test(h), "checkout SDK loaded without complete setup");
});

console.log("\nAuthenticated pages (student)");
const PAGES = ["/dashboard", "/my-semester", "/my-semester?filter=pyqs", "/search", "/search?q=data&type=all", "/search?q=%25%25%25%25%25&type=note&subject=not-a-uuid", "/search?q=" + "a".repeat(3000), "/student-corner", "/important-questions", "/quiz", "/quiz?mode=exam", "/answers", "/answers?saved=true", "/performance", "/performance?trend=90", "/study-plan", "/exam-prep", "/progress", "/progress?range=all", "/readiness", "/assistant", "/ask", "/pyqs", "/profile", "/support", "/support/contact", "/support/bug-report", "/support/feature-request", "/support/resource-request", "/support/requests"];
for (const p of PAGES) {
  await check(`alice ${p} → 200 with <h1> and <main>`, async () => {
    const r = await get(p, alice.cookie);
    eq(r.status, 200);
    const h = await r.text();
    ok(/<h1[\s>]/.test(h), "h1 present");
    ok(/<main[\s>]/.test(h), "main landmark");
    ok(!/Application error|Internal Server Error/.test(h), "no error page");
  });
}
await check("account plan surface truthfully defaults a missing subscription to Free", async () => {
  const h = await (await get("/profile", alice.cookie)).text();
  ok(/Plan &amp; access|Plan & access/.test(h), "account plan card present");
  ok(/Free/.test(h), "Free plan shown");
  ok(/No subscription record is currently available/.test(h), "absence is not fabricated as billing state");
});
await check("/saved → permanent redirect to /answers?saved=true (params carried)", async () => {
  const r = await get("/saved?subject=" + subject.id, alice.cookie);
  eq(r.status, 308);
  ok(loc(r).includes("/answers?") && loc(r).includes("saved=true") && loc(r).includes("subject="), loc(r));
});
await check("student /admin → denied (redirect), never 200", async () => {
  const r = await get("/admin", alice.cookie);
  ok(r.status === 307 || r.status === 308 || r.status === 403 || r.status === 404, `status ${r.status}`);
});
await check("student /admin/billing → denied (redirect), never 200", async () => {
  const r = await get("/admin/billing", alice.cookie);
  ok(r.status === 307 || r.status === 308 || r.status === 403 || r.status === 404, `status ${r.status}`);
});

console.log("\nHelp & Support ownership / admin boundary");
let supportRequestId;
await check("student-owned support detail is private and hides an internal note", async () => {
  const created = await fetch(`${SB}/rest/v1/support_requests?select=id`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${alice.accessToken}`, prefer: "return=representation" },
    body: JSON.stringify({ user_id: alice.id, request_type: "GENERAL_HELP", title: "Smoke support request", description: "Need help with the study plan." }),
  });
  eq(created.status, 201);
  supportRequestId = (await created.json())[0].id;
  const h = await (await get(`/support/requests/${supportRequestId}`, alice.cookie)).text();
  ok(/Smoke support request/.test(h), "request detail present");
  ok(!/Internal smoke-only note/.test(h), "internal note cannot appear before an admin writes it");
  const cross = await get(`/support/requests/${supportRequestId}`, bob.cookie);
  eq(cross.status, 404);
});
await check("admin support queue/detail render only for database-backed admins", async () => {
  const role = await fetch(`${SB}/__test/set-role`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ userId: alice.id, role: "admin" }) });
  eq(role.status, 200);
  const updated = await fetch(`${SB}/rest/v1/support_requests?id=eq.${supportRequestId}&status=eq.OPEN&select=id`, {
    method: "PATCH",
    headers: { "content-type": "application/json", authorization: `Bearer ${alice.accessToken}`, prefer: "return=representation" },
    body: JSON.stringify({ status: "RESOLVED", priority: "HIGH", student_visible_response: "The Study Plan is in the main navigation.", internal_note: "Internal smoke-only note" }),
  });
  eq(updated.status, 200);
  const queue = await get("/admin/support", alice.cookie);
  eq(queue.status, 200);
  const queueHtml = await queue.text();
  ok(/Support requests/.test(queueHtml));
  const billing = await get("/admin/billing", alice.cookie);
  eq(billing.status, 200);
  const billingHtml = await billing.text();
  ok(/Billing diagnostics/.test(billingHtml) && !/Grant Plus|Override/.test(billingHtml), "billing diagnostics must be read-only");
  const detail = await get(`/admin/support/${supportRequestId}`, alice.cookie);
  eq(detail.status, 200);
  const detailHtml = await detail.text();
  ok(/Internal smoke-only note/.test(detailHtml), "authorized admin sees internal note");
  const studentDetail = await get(`/support/requests/${supportRequestId}`, alice.cookie);
  ok(!(await studentDetail.text()).includes("Internal smoke-only note"), "student projection still hides internal note");
  await fetch(`${SB}/__test/set-role`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ userId: alice.id, role: "student" }) });
});

console.log("\nCanonical navigation & malformed URLs (must not crash)");
const CTX_PAGES = ["/student-corner", "/important-questions", "/quiz", "/answers", "/study-plan", "/exam-prep", "/readiness", "/assistant"];
const QS = [
  `?subject=${subject.id}&module=${mod.id}`,
  `?module=${mod.id}`,
  `?subject=not-a-uuid&module=<script>`,
  `?subject=${BAD_UUID}&module=${BAD_UUID}`,
  `?subject=${subject.id}&subject=${BAD_UUID}`,
  `?subject=${encodeURIComponent(subject.id.toUpperCase())}`,
  `?subject=${subject.id}&module=${BAD_UUID}`,
  `?unknown=1&page=-5&q=${encodeURIComponent("' OR 1=1 --")}&range=zzz&trend=1e9&mode=hack&type=../../etc/passwd`,
  `?q=${"a".repeat(3000)}`,
  foreignSubject ? `?subject=${foreignSubject.id}` : `?subject=${BAD_UUID}`,
];
for (const p of CTX_PAGES) {
  for (const qs of QS) {
    await check(`alice ${p}${qs.slice(0, 60)} → 200`, async () => {
      const r = await get(p + qs, alice.cookie);
      eq(r.status, 200);
      const h = await r.text();
      ok(!/Application error/.test(h), "no error boundary");
      // Next echoes the raw request URL in the RSC router-state payload, so scan rendered links only.
      if (foreignSubject && qs.includes(foreignSubject.id)) {
        const links = [...h.matchAll(/href="([^"]*)"/g)].map((m) => m[1]);
        ok(!links.some((x) => x.includes(`subject=${foreignSubject.id}`)) || p === "/assistant" || p === "/quiz", "foreign subject id must not become the selected scope");
      }
    });
  }
}
await check("cross-subject module is discarded, subject retained (exam-prep)", async () => {
  const [otherMod] = await sql("select m.id from modules m join subjects s on s.id=m.subject_id where s.semester_id=$1 and s.id<>$2 limit 1", [sem.id, subject.id]);
  const h = await (await get(`/exam-prep?subject=${subject.id}&module=${otherMod.id}`, alice.cookie)).text();
  // Next echoes the *request* URL in the RSC router state; only rendered links matter here.
  const hrefs = [...h.matchAll(/href="([^"]+)"/g)].map((m) => m[1]);
  ok(!hrefs.some((x) => x.includes(`module=${otherMod.id}`)), "foreign module id propagated into a rendered link");
  ok(hrefs.some((x) => x.includes(`subject=${subject.id}`)), "subject retained in links");
  ok(!/data-exam-prep-module="?${otherMod.id}/.test(h), "foreign module selected");
});
for (const p of ["/answers/not-a-uuid", `/answers/${BAD_UUID}`, "/quiz/exam/not-a-uuid", `/quiz/exam/${BAD_UUID}`, `/quiz/result/${BAD_UUID}`, "/does-not-exist"]) {
  await check(`alice ${p} → 404/redirect, never 500`, async () => {
    const r = await get(p, alice.cookie);
    ok(r.status === 404 || r.status === 307 || r.status === 308 || r.status === 200, `status ${r.status}`);
    ok(r.status !== 500);
  });
}

console.log("\nData boundary (RSC payload / HTML)");
await check("storage keys, service-role, provider keys never appear in student HTML", async () => {
  for (const p of ["/student-corner", "/exam-prep?subject=" + subject.id, "/pyqs", "/dashboard", "/important-questions"]) {
    const h = await (await get(p, alice.cookie)).text();
    ok(!/storage_key|r2_key|SUPABASE_SERVICE_ROLE|service_role|OPENROUTER_API_KEY|GROQ_API_KEY|GEMINI_API_KEY|R2_SECRET/.test(h), `${p} leaks internal names`);
    ok(!/admin_notes|ai_confidence|generation_run_id|publication_status|source_document_id/.test(h), `${p} leaks admin IQ metadata`);
  }
});
await check("bob's dashboard never contains alice's identity", async () => {
  const h = await (await get("/dashboard", bob.cookie)).text();
  ok(!h.includes(alice.email) && !h.includes("Alice QA"));
});

console.log("\nAdvertising defaults and provider boundary");
await check("advertising is opt-in: no provider script, slot, or placeholder renders with configuration absent", async () => {
  for (const path of ["/dashboard", "/student-corner", "/study-plan", "/performance"]) {
    const html = await (await get(path, alice.cookie)).text();
    ok(!/data-ad-provider|data-ad-placement|adsbygoogle|pagead2\.googlesyndication/i.test(html), `${path} rendered advertising without configuration`);
  }
});

console.log("\nSecurity headers (production build)");
await check("x-content-type-options / referrer-policy / x-frame-options present on HTML", async () => {
  const r = await get("/auth/login");
  eq(r.headers.get("x-content-type-options"), "nosniff");
  ok(r.headers.get("referrer-policy"), "referrer-policy");
  ok(r.headers.get("x-frame-options") || /frame-ancestors/.test(r.headers.get("content-security-policy") ?? ""), "frame protection");
  ok(r.headers.get("permissions-policy"), "permissions-policy");
});
await check("Phase 23: CSP with per-request nonce; every <script> carries it; no unsafe-inline/eval in script-src", async () => {
  const r = await get("/auth/login");
  const csp = r.headers.get("content-security-policy") ?? "";
  const m = csp.match(/'nonce-([^']+)'/);
  ok(m, "nonce in CSP header");
  ok(/frame-ancestors 'none'/.test(csp) && /object-src 'none'/.test(csp) && /base-uri 'self'/.test(csp) && /form-action 'self'/.test(csp), "hardening directives");
  const scriptSrc = csp.split(";").find((d) => d.trim().startsWith("script-src")) ?? "";
  ok(!/unsafe-inline|unsafe-eval/.test(scriptSrc), "script-src must not allow unsafe-inline/eval in production");
  ok(/https:\/\/checkout\.razorpay\.com/.test(scriptSrc), "CSP permits the configured Razorpay Test Checkout SDK only");
  ok(new RegExp(`connect-src [^;]*${SB.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`).test(csp), "connect-src allows the Supabase origin");
  const h = await r.text();
  const scripts = [...h.matchAll(/<script\b[^>]*>/g)].map((x) => x[0]);
  ok(scripts.length > 0, "page has scripts");
  const bad = scripts.filter((t) => !t.includes(`nonce="${m[1]}"`));
  ok(bad.length === 0, `scripts without the request nonce: ${bad.length}`);
  const r2 = await get("/auth/login");
  ok((r2.headers.get("content-security-policy") ?? "").match(/'nonce-([^']+)'/)?.[1] !== m[1], "nonce must differ per request");
});
await check("Phase 23: CSP also present on proxy redirects and authenticated pages", async () => {
  ok(/frame-ancestors/.test((await get("/dashboard")).headers.get("content-security-policy") ?? ""), "redirect");
  ok(/nonce-/.test((await get("/dashboard", alice.cookie)).headers.get("content-security-policy") ?? ""), "authenticated");
});
await check("Phase 23: Strict-Transport-Security present", async () => {
  ok(/max-age=\d{7,}/.test((await get("/")).headers.get("strict-transport-security") ?? ""), "hsts");
});
await check("Phase 23: /api/health is cheap, uncached and leaks nothing", async () => {
  const r = await get("/api/health");
  eq(r.status, 200);
  eq(r.headers.get("cache-control"), "no-store");
  const j = await r.json();
  eq(JSON.stringify(j), JSON.stringify({ ok: true }), "body");
});
await check("x-powered-by is not advertised", async () => {
  const r = await get("/auth/login");
  ok(!r.headers.get("x-powered-by"), "x-powered-by present");
});

console.log("\nPhase 30 — public SEO surface");
await check("Phase 30: /robots.txt serves and disallows every protected prefix", async () => {
  const r = await get("/robots.txt");
  eq(r.status, 200);
  const body = await r.text();
  for (const prefix of [
    "/dashboard", "/my-semester", "/search", "/subjects", "/student-corner", "/pyqs",
    "/important-questions", "/answers", "/exam-prep", "/study-plan", "/performance",
    "/readiness", "/results", "/support", "/profile", "/admin", "/api",
  ]) {
    ok(body.includes(`Disallow: ${prefix}/`), `missing Disallow for ${prefix}`);
  }
  ok(/Sitemap:\s*https?:\/\/\S+\/sitemap\.xml/.test(body), "sitemap reference");
});
await check("Phase 30: /sitemap.xml lists only public routes, never academic data", async () => {
  const r = await get("/sitemap.xml");
  eq(r.status, 200);
  const body = await r.text();
  for (const path of ["/calculators/sgpa", "/calculators/cgpa", "/plans"]) {
    ok(body.includes(path), `missing public route ${path}`);
  }
  for (const priv of [
    "/dashboard", "/my-semester", "/search", "/subjects", "/student-corner", "/pyqs",
    "/important-questions", "/answers", "/exam-prep", "/study-plan", "/performance",
    "/readiness", "/results", "/support", "/admin", "/profile", "/saved",
  ]) {
    ok(!new RegExp(`<loc>[^<]*${priv}(/|<)`).test(body), `sitemap exposes ${priv}`);
  }
});
await check("Phase 30: landing page is indexable, canonical, and free of Phase 2 status text", async () => {
  const r = await get("/");
  eq(r.status, 200);
  const h = await r.text();
  ok(!/Phase\s*\d+\s*complete/i.test(h), "obsolete phase badge still rendered");
  ok(!/authentication ready/i.test(h), "obsolete authentication-ready text still rendered");
  ok(/rel="canonical"/.test(h), "canonical link missing");
  ok(!/noindex/i.test(h), "landing page must not be noindex");
  ok(/application\/ld\+json/.test(h), "structured data missing");
  ok(!/aggregateRating|reviewCount|FAQPage/i.test(h), "fabricated structured data present");
});
await check("Phase 30: authenticated pages are noindex and leak no academic data to crawlers", async () => {
  for (const p of ["/dashboard", "/my-semester", "/search", `/subjects/${subject.id}`, "/student-corner", "/pyqs", "/answers", "/results", "/performance"]) {
    const h = await (await get(p, alice.cookie)).text();
    ok(/noindex/i.test(h), `${p} is missing a noindex robots directive`);
    ok(!/rel="canonical"/.test(h), `${p} must not publish a canonical URL`);
  }
});

console.log("\nServer actions (CSRF / origin)");
await check("server action POST from a foreign Origin is rejected", async () => {
  const r = await fetch(APP + "/dashboard", { method: "POST", redirect: "manual", headers: { cookie: alice.cookie, "next-action": "0".repeat(42), origin: "https://evil.example", "content-type": "text/plain;charset=UTF-8" }, body: "[]" });
  ok(r.status >= 400 || r.status === 303 || r.status === 307, `status ${r.status}`);
  const t = await r.text();
  ok(!/alice/i.test(t));
});

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) {
  console.log("Failures:\n - " + failures.join("\n - "));
  process.exit(1);
}
