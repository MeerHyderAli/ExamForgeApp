/**
 * Phase 22 — security unit layer.
 *
 * Fast, pure checks for the pieces that gate cross-origin/cross-user risk
 * without needing a database: open-redirect validation, canonical URL
 * hardening (malformed / duplicate / encoded / foreign ids), the proxy's
 * protected-route list vs. the real app routes, and env-var exposure.
 */
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { describe, it } from "node:test";

import { safeRedirectPath } from "@/features/auth/redirects";
import { buildAcademicHref, parseAcademicContext, resolveAcademicContext } from "@/lib/navigation/academic-context";

const S1 = "11111111-1111-4111-8111-111111111111";
const M1 = "22222222-2222-4222-8222-222222222222";
const S2 = "33333333-3333-4333-8333-333333333333";
const M2 = "44444444-4444-4444-8444-444444444444";
const tree = [
  { id: S1, modules: [{ id: M1 }] },
  { id: S2, modules: [{ id: M2 }] },
];

describe("open redirect: safeRedirectPath", () => {
  it("accepts same-origin relative paths only", () => {
    assert.equal(safeRedirectPath("/dashboard"), "/dashboard");
    assert.equal(safeRedirectPath("/quiz?subject=x&mode=exam"), "/quiz?subject=x&mode=exam");
  });
  it("rejects absolute, protocol-relative, backslash, control-char and non-string targets", () => {
    for (const bad of [
      "https://evil.example",
      "//evil.example",
      "/\\evil.example", // browsers normalise "\" → "/" ⇒ protocol-relative (Phase 22 fix)
      "/\\\\evil.example",
      "javascript:alert(1)",
      "dashboard",
      "/a\r\nLocation: https://evil",
      "/\u0000",
      "/" + "a".repeat(2048),
      "",
    ]) {
      assert.equal(safeRedirectPath(bad), undefined, JSON.stringify(bad));
    }
    assert.equal(safeRedirectPath(["/dashboard"]), undefined);
    assert.equal(safeRedirectPath(undefined), undefined);
  });
});

describe("canonical URL hardening: parse/resolve academic context", () => {
  it("malformed, duplicate, encoded and unknown params never throw and never broaden scope", () => {
    const cases: Record<string, string | string[] | undefined>[] = [
      { subject: "not-a-uuid", module: M1 },
      { subject: ["x", S1], module: [M1, "y"] }, // duplicate params: first wins, invalid → null
      { subject: S1.toUpperCase(), module: M1.toUpperCase() },
      { subject: "%27%20OR%201%3D1", module: "<script>" },
      { subject: S1 + "'; drop table subjects;--" },
      { subject: undefined, module: M1 }, // module without subject
      { foo: "bar" },
      {},
    ];
    for (const c of cases) {
      const ctx = parseAcademicContext(c);
      const r = resolveAcademicContext(ctx, tree);
      assert.ok(r.subject === null || tree.some((t) => t.id === r.subject!.id));
      if (r.module) assert.ok(r.subject!.modules.some((m) => m.id === r.module!.id));
    }
    assert.deepEqual(parseAcademicContext({ subject: S1.toUpperCase(), module: M1.toUpperCase() }), { subjectId: S1, moduleId: M1 });
    assert.deepEqual(parseAcademicContext({ module: M1 }), { subjectId: null, moduleId: null });
    assert.deepEqual(parseAcademicContext({ subject: ["x", S1] }), { subjectId: null, moduleId: null });
  });
  it("foreign / cross-subject ids: module discarded, subject retained; unknown subject drops both", () => {
    assert.deepEqual(resolveAcademicContext({ subjectId: S1, moduleId: M2 }, tree).module, null);
    assert.equal(resolveAcademicContext({ subjectId: S1, moduleId: M2 }, tree).subject?.id, S1);
    const foreign = resolveAcademicContext({ subjectId: "55555555-5555-4555-8555-555555555555", moduleId: M1 }, tree);
    assert.equal(foreign.subject, null);
    assert.equal(foreign.module, null);
  });
  it("href builder encodes extra params (no query/HTML injection through q=)", () => {
    const href = buildAcademicHref("/assistant", { subjectId: S1 }, { q: 'a&b=c"<x>' });
    assert.ok(!href.includes('"') && !href.includes("<") && href.includes("q=a%26b%3Dc"));
    assert.ok(href.startsWith("/assistant?"));
  });
});

describe("route protection: proxy prefixes cover every (protected) route group", () => {
  it("each top-level folder under src/app/(protected) is in PROTECTED_PREFIXES (or covered by the layout guard)", async () => {
    const proxy = await readFile(new URL("../../../proxy.ts", import.meta.url), "utf8");
    const listed = [...proxy.matchAll(/^\s+"(\/[a-z-]+)",$/gm)].map((m) => m[1]);
    assert.ok(listed.includes("/dashboard") && listed.includes("/admin"));
    const groups = ["(app)", "onboarding"];
    const routes = new Set<string>();
    for (const g of groups) {
      const dir = new URL(`../../../app/(protected)/${g}/`, import.meta.url);
      for (const e of await readdir(dir, { withFileTypes: true })) if (e.isDirectory()) routes.add(`/${e.name}`);
    }
    routes.add("/onboarding");
    // Every protected route must at least be guarded by the (protected) layout's requireUser().
    const layout = await readFile(new URL("../../../app/(protected)/layout.tsx", import.meta.url), "utf8");
    assert.match(layout, /requireUser\(\)/);
    // Phase 22 fix: /answers, /exam-prep, /important-questions, /student-corner were missing from the proxy
    // list (layout guard still redirected, but without ?next= continuity). Every route is now listed.
    assert.deepEqual([...routes].filter((r) => !listed.includes(r)), []);
  });
});

describe("environment exposure", () => {
  it("no secret is referenced through a NEXT_PUBLIC_ name and the service-role client is never imported by app code", async () => {
    const root = new URL("../../../", import.meta.url);
    const files: string[] = [];
    async function walk(dir: URL) {
      for (const e of await readdir(dir, { withFileTypes: true })) {
        const child = new URL(`${e.name}${e.isDirectory() ? "/" : ""}`, dir);
        if (e.isDirectory()) await walk(child);
        else if (/\.(ts|tsx)$/.test(e.name)) files.push(child.pathname);
      }
    }
    await walk(root);
    const offenders: string[] = [];
    for (const f of files) {
      const src = await readFile(f, "utf8");
      if (/NEXT_PUBLIC_[A-Z_]*(SECRET|SERVICE|API_KEY|PRIVATE)/.test(src)) offenders.push(f);
      if (!f.endsWith("/lib/supabase/admin.ts") && !f.includes("__tests__") && /from "@\/lib\/supabase\/admin"/.test(src)) offenders.push(`${f} imports admin client`);
    }
    assert.deepEqual(offenders, []);
  });
});
