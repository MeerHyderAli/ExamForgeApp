/** Phase 19 — /readiness components server-rendered against readiness DTOs built by the real pure engine. */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { describe, it } from "node:test";

import { renderToStaticMarkup } from "react-dom/server";

process.env.NEXT_PUBLIC_SUPABASE_URL = "http://127.0.0.1:54321";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon";

import { MOBILE_NAV_LINKS } from "@/components/layout/nav-links";
import { ReadinessLinkCard } from "@/components/readiness/readiness-link-card";
import { ReadinessStatusBadge } from "@/components/readiness/readiness-status-badge";
import { ReadinessEmptyState, ReadinessView } from "@/components/readiness/readiness-view";
import { SubjectReadinessCard } from "@/components/readiness/subject-readiness-card";
import { computePerformanceAnalytics, computePerformanceTrend } from "@/features/performance/core";
import type { AttemptFact, PerformanceSourceData } from "@/lib/data/performance";
import type { SubjectWithModules } from "@/types";
import { READINESS_STATUSES } from "../constants";
import { computeExamReadiness } from "../core";
import type { ExamReadiness } from "../types";

const html = (el: React.ReactElement) => renderToStaticMarkup(el);
/** `<a data-action="X" ... href="H">LABEL<` regardless of the class attribute in between. */
const action = (kind: string, href: string, label?: string) => new RegExp(`<a data-action="${kind}"[^>]*href="${href.replace(/[?]/g, "\\?")}">${label ? label.replace(/[()]/g, "\\$&") + "<" : ""}`);
const text = (h: string) => h.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&#x27;/g, "'").replace(/\s+/g, " ");

const NOW = new Date("2026-09-09T12:00:00Z");
const DAY = 86_400_000;
const daysAgo = (d: number) => new Date(NOW.getTime() - d * DAY).toISOString();
const SCOPE = { scheme_id: "scheme", branch_id: "branch", semester_id: "sem" };
const UUID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const S_DS = UUID(1);
const S_MATH = UUID(2);
const S_PHY = UUID(3);
/** Module uuid derived from its subject uuid: distinct per subject, still a valid v4-shaped uuid. */
const M = (s: string, n: number) => `1111${s.slice(-2)}00-0000-4000-8000-0000000000${String(n).padStart(2, "0")}`;

function subject(id: string, name: string, code: string, count: number): SubjectWithModules {
  return {
    id,
    name,
    code,
    credits: null,
    scheme_id: "scheme",
    branch_id: "branch",
    semester_id: "sem",
    is_active: true,
    created_at: daysAgo(300),
    updated_at: daysAgo(300),
    modules: Array.from({ length: count }, (_, i) => ({ id: M(id, i + 1), subject_id: id, number: i + 1, name: ["Arrays", "Stacks", "Trees", "Graphs", "Hashing"][i], is_active: true, created_at: daysAgo(300), updated_at: daysAgo(300) })),
  } as SubjectWithModules;
}
const SUBJECTS = [subject(S_DS, "Data Structures", "BCS304", 5), subject(S_MATH, "Mathematics", "BMATS301", 5), subject(S_PHY, "Physics", "BPHY", 3)];
let seq = 0;
const att = (moduleId: string, score: number, total: number, at = daysAgo(3)): AttemptFact => (seq++, { id: `a${seq}`, quizId: `q${seq}`, subjectId: "", moduleId, score, totalQuestions: total, createdAt: at, completedAt: at });
const cover = (s: string, mods: number[], score: number, total: number, at?: string) => mods.map((n) => att(M(s, n), score, total, at));

function build(attempts: AttemptFact[], selection = { subjectId: null as string | null, moduleId: null as string | null }, complete = true): ExamReadiness {
  const src: PerformanceSourceData = { subjects: SUBJECTS, attempts, answers: [], saved: [], truncated: false, historyAttempts: attempts, historySince: daysAgo(180), historyTruncated: false };
  const analytics = computePerformanceAnalytics(src, SCOPE, NOW);
  return computeExamReadiness(analytics, computePerformanceTrend(src, SCOPE, 30, NOW), selection, { complete, now: NOW });
}
// DS: NEEDS_REVISION (Module 3 weak); MATH: ALMOST_READY (1/5); PHY: NOT_STARTED
const MIXED = [...cover(S_DS, [1, 2, 4, 5], 18, 20), att(M(S_DS, 3), 9, 20), att(M(S_MATH, 1), 23, 25)];

describe("Exam readiness UI (Phase 19)", () => {
  it("page: heading, summary counts (consistent), risk-first cards, legend with every status defined", () => {
    const r = build(MIXED);
    const h = html(<ReadinessView readiness={r} />);
    const t = text(h);
    assert.match(t, /Where you stand/);
    assert.match(t, /3 subjects in your current semester, judged from completed quizzes only\. This is a preparation indicator, not a prediction of exam results\./);
    assert.match(h, /data-summary-status="NEEDS_REVISION"[^]*?<dd[^>]*>1</);
    assert.match(h, /data-summary-status="ALMOST_READY"[^]*?<dd[^>]*>1</);
    assert.match(h, /data-summary-status="NOT_STARTED"[^]*?<dd[^>]*>1</);
    assert.match(h, /data-summary-status="READY"[^]*?<dd[^>]*>0</);
    const order = [...h.matchAll(/data-subject-readiness="([A-Z_]+)"/g)].map((m) => m[1]);
    assert.deepEqual(order, ["NEEDS_REVISION", "NOT_STARTED", "ALMOST_READY"]);
    assert.match(t, /What the statuses mean/);
    for (const s of READINESS_STATUSES) assert.ok(h.includes(`data-readiness="${s}"`), s);
    assert.match(t, /Strong quiz accuracy \(75% or more\), every module practised and no module needing improvement\./);
    assert.ok(h.includes('data-readiness-selection="all"'));
    for (const banned of ["chance of passing", "probability", "guaranteed", "will pass"]) assert.ok(!t.toLowerCase().includes(banned), banned);
  });

  it("subject scope links: All subjects + each subject with status hint; aria-current + (selected) on the active one; hrefs canonical", () => {
    const h = html(<ReadinessView readiness={build(MIXED, { subjectId: S_DS, moduleId: null })} />);
    assert.match(h, /aria-current="true"[^>]*href="\/readiness\?subject=00000000-0000-4000-8000-000000000001"/);
    assert.ok(h.includes('href="/readiness"'));
    assert.equal((h.match(/data-scope-option="selected"/g) ?? []).length, 1);
    assert.match(text(h), /Data Structures · Needs revision \(selected\)/);
    assert.ok(h.includes('data-readiness-selection="subject"'));
    assert.equal((h.match(/data-subject-readiness=/g) ?? []).length, 1, "only the selected subject card is shown");
    assert.match(text(h), /Data Structures readiness/);
  });

  it("NEEDS_REVISION card: evidence, explanation, 'Focus first: Module 3', primary Practice CTA + secondary study plan/exam prep with context", () => {
    const r = build(MIXED);
    const ds = r.subjects.find((s) => s.subjectId === S_DS)!;
    const h = html(<SubjectReadinessCard subject={ds} />);
    const t = text(h);
    assert.match(t, /Data Structures BCS304 Needs revision/);
    assert.match(t, /Accuracy 81% Questions 100 Completed quizzes 5 Modules practised 5\/5/);
    assert.match(t, /Module 3 — Trees is below the improvement threshold/);
    assert.match(t, /Focus first: Module 3 — Trees/);
    assert.match(h, action("practice_module", `/quiz?subject=${S_DS}&amp;module=${M(S_DS, 3)}`, "Practice Module 3 — Trees"));
    assert.match(h, action("study_plan", `/study-plan?subject=${S_DS}&amp;module=${M(S_DS, 3)}`, "Study plan for Module 3 — Trees"));
    assert.match(h, action("exam_prep", `/exam-prep?subject=${S_DS}&amp;module=${M(S_DS, 3)}`, "Open exam prep for Data Structures"));
    assert.ok(!t.includes("Last 30 days"), "no recent-trend line when the 30-day comparison is insufficient_data");
  });

  it("module status list: every module with a textual state, screen-reader names, contextual links incl. Student Corner; strong modules have no action links", () => {
    const ds = build(MIXED).subjects.find((s) => s.subjectId === S_DS)!;
    const h = html(<SubjectReadinessCard subject={ds} />);
    assert.match(h, /<summary[^>]*>Module status<span class="sr-only"> for Data Structures<\/span> \(5\)<\/summary>/);
    assert.ok(h.includes('aria-label="Modules of Data Structures"'));
    assert.match(text(h), /Module 3 — Trees — Needs revision 45% · 20 questions · 1 quiz/);
    assert.match(text(h), /Module 1 — Arrays — Strong 90% · 20 questions · 1 quiz/);
    assert.equal((h.match(/data-module-state="strong"/g) ?? []).length, 4);
    assert.equal((h.match(/aria-label="Actions for Data Structures — Module 3 — Trees"/g) ?? []).length, 1);
    assert.equal((h.match(/aria-label="Actions for Data Structures — Module 1 — Arrays"/g) ?? []).length, 0);
    assert.ok(h.includes(`href="/important-questions?subject=${S_DS}&amp;module=${M(S_DS, 3)}"`));
    assert.ok(h.includes(`href="/student-corner?subject=${S_DS}&amp;module=${M(S_DS, 3)}"`));
    assert.match(h, /Practice<span class="sr-only"> Data Structures — Module 3 — Trees<\/span>/);
  });

  it("ALMOST_READY card: 'Still to cover: Module 2 (+3 more)', Start CTA; NOT_STARTED card: no accuracy (—), Start Module 1", () => {
    const r = build(MIXED);
    const math = html(<SubjectReadinessCard subject={r.subjects.find((s) => s.subjectId === S_MATH)!} />);
    assert.match(text(math), /Almost ready/);
    assert.match(text(math), /Modules practised 1\/5/);
    assert.match(text(math), /Still to cover: Module 2 — Stacks \(\+3 more\)/);
    assert.match(math, action("practice_module", `/quiz?subject=${S_MATH}&amp;module=${M(S_MATH, 2)}`, "Start Module 2 — Stacks"));
    assert.match(text(math), /4 modules have not been practised yet/);
    const phy = html(<SubjectReadinessCard subject={r.subjects.find((s) => s.subjectId === S_PHY)!} />);
    assert.match(text(phy), /Not started/);
    assert.match(text(phy), /Accuracy — Questions 0 Completed quizzes 0 Modules practised 0\/3/);
    assert.ok(!text(phy).includes("0%"), "never 0 % ready");
    assert.match(phy, action("practice_module", `/quiz?subject=${S_PHY}&amp;module=${M(S_PHY, 1)}`, "Start Module 1 — Arrays"));
    assert.equal((phy.match(/data-module-state="not_attempted"/g) ?? []).length, 3);
  });

  it("READY and INSUFFICIENT_DATA cards", () => {
    const ready = build([...cover(S_DS, [1, 2, 3, 4, 5], 13, 16), ...cover(S_DS, [1, 2, 3, 4, 5], 13, 16, daysAgo(40))]).subjects.find((s) => s.subjectId === S_DS)!;
    const h = html(<SubjectReadinessCard subject={ready} />);
    assert.match(text(h), /Ready/);
    assert.match(text(h), /All 5 modules practised with 81\.3% accuracy over 160 questions\. No module currently needs improvement\./);
    assert.match(text(h), /Last 30 days: 81\.3% \(stable, 0 pp\)/);
    assert.match(h, action("exam_prep", `/exam-prep?subject=${S_DS}`, "Revise Data Structures"));
    assert.match(h, action("practice_subject", `/quiz?mode=exam&amp;subject=${S_DS}`, "Take a timed exam in Data Structures"));
    assert.ok(!h.includes("data-focus-module"), "no focus line when READY");
    const insufficient = build([att(M(S_PHY, 1), 3, 3)]).subjects.find((s) => s.subjectId === S_PHY)!;
    const hi = html(<SubjectReadinessCard subject={insufficient} />);
    assert.match(text(hi), /Insufficient data/);
    assert.match(text(hi), /Only 3 completed questions so far — at least 5 are needed before readiness can be judged\./);
    assert.match(text(hi), /Module 1 — Arrays — Too little data 100% · 3 questions · 1 quiz/);
  });

  it("module focus: ?subject&module highlights the module (aria-current + '(selected)'), shows the focus card and keeps overall subject status", () => {
    const r = build(MIXED, { subjectId: S_DS, moduleId: M(S_DS, 3) });
    const h = html(<ReadinessView readiness={r} />);
    assert.ok(h.includes('data-readiness-selection="module"'));
    assert.ok(h.includes(`data-module-focus="${M(S_DS, 3)}"`));
    assert.match(text(h), /Focus module Module 3 — Trees — Needs revision Overall Data Structures readiness stays\s+Needs revision/);
    assert.match(h, /<li class="bg-primary\/5 px-3 py-2" data-module-state="needs_improvement" aria-current="true">/);
    assert.match(text(h), /Module 3 — Trees — Needs revision \(selected\)/);
    assert.ok(h.includes("<details open"), "selected subject expands its module list");
  });

  it("empty state: no completed quiz anywhere → 'No exam readiness yet' + /quiz CTA, no cards; no subjects → profile hint", () => {
    const h = html(<ReadinessView readiness={build([])} />);
    assert.match(text(h), /No exam readiness yet\. Complete a quiz to start measuring your preparation\./);
    assert.match(h, /href="\/quiz">Start practicing</);
    assert.ok(!h.includes("data-subject-readiness"));
    assert.ok(html(<ReadinessEmptyState />).includes("Start practicing"));
    const none = { ...build([]), subjects: [], overview: { subjectCount: 0, counts: build([]).overview.counts } };
    assert.match(text(html(<ReadinessView readiness={none} />)), /No subjects are listed for your semester yet/);
  });

  it("incomplete source → hedge notice; complete → no notice", () => {
    assert.match(text(html(<ReadinessView readiness={build(MIXED, undefined, false)} />)), /based on partial data and recent-trend checks were skipped/);
    assert.ok(!text(html(<ReadinessView readiness={build(MIXED)} />)).includes("partial data"));
  });

  it("status badge: text + icon for each status (never colour alone)", () => {
    for (const s of READINESS_STATUSES) {
      const h = html(<ReadinessStatusBadge status={s} />);
      assert.ok(h.includes("<svg") && h.includes(`data-readiness="${s}"`));
      assert.ok(text(h).trim().length > 0);
    }
  });

  it("link card carries validated context to /readiness; module never without subject", () => {
    assert.ok(html(<ReadinessLinkCard />).includes('href="/readiness"'));
    assert.ok(html(<ReadinessLinkCard subjectId={S_DS} />).includes(`href="/readiness?subject=${S_DS}"`));
    assert.ok(html(<ReadinessLinkCard subjectId={S_DS} moduleId={M(S_DS, 2)} cta="View readiness" />).includes(`href="/readiness?subject=${S_DS}&amp;module=${M(S_DS, 2)}"`));
    assert.ok(html(<ReadinessLinkCard moduleId={M(S_DS, 2)} />).includes('href="/readiness"'));
  });

  it("integration points: exam-prep page, performance dashboard, study-plan view, nav, user menu, quick actions, proxy", async () => {
    const read = (p: string) => readFile(new URL(p, import.meta.url), "utf8");
    assert.match(await read("../../../app/(protected)/(app)/exam-prep/page.tsx"), /ReadinessLinkCard[^]*subjectId=\{selectedSubject\?\.id \?\? null\}/);
    assert.match(await read("../../../components/performance/performance-dashboard.tsx"), /<ReadinessLinkCard \/>/);
    assert.match(await read("../../../components/study-planner/study-plan-view.tsx"), /ReadinessLinkCard cta="Check exam readiness" subjectId=\{scope\.subjectId\} moduleId=\{scope\.moduleId\}/);
    const nav = await read("../../../components/layout/nav-links.ts");
    assert.match(nav, /href: "\/readiness", label: "Readiness", icon: Gauge, mobile: false/);
    // Assert the real invariant (not a count of `mobile: false` literals, which grows with every desktop-only link).
    assert.equal(MOBILE_NAV_LINKS.length, 6, "mobile tab bar still six items");
    assert.ok(!MOBILE_NAV_LINKS.some((l) => l.href === "/readiness"));
    assert.match(await read("../../../components/layout/user-menu.tsx"), /href="\/readiness"/);
    assert.match(await read("../../../components/dashboard/quick-actions.tsx"), /href: "\/readiness"/);
    assert.match(await read("../../../proxy.ts"), /"\/readiness"/);
    const page = await read("../../../app/(protected)/(app)/readiness/page.tsx");
    assert.match(page, /requireOnboardedUser\(\)/);
    assert.match(page, /getExamReadiness\(/);
    assert.ok(!/useState|useEffect|"use client"/.test(page));
  });

  it("no raw ids or DB fields as visible text", () => {
    const t = text(html(<ReadinessView readiness={build(MIXED, { subjectId: S_DS, moduleId: M(S_DS, 3) })} />));
    for (const forbidden of [S_DS, M(S_DS, 3), "user_id", "quiz_id", "completed_at", NOW.toISOString()]) assert.ok(!t.includes(forbidden), forbidden);
  });
});
