import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { describe, it } from "node:test";

import { renderToStaticMarkup } from "react-dom/server";

process.env.NEXT_PUBLIC_SUPABASE_URL = "http://127.0.0.1:54321";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon";

import { CgpaCalculator, CgpaTargetCalculator, SgpaCalculator } from "@/components/results/gpa-calculators";
import { ResultCourseTable, ResultsHistory } from "@/components/results/result-summary";
import { MOBILE_NAV_LINKS } from "@/components/layout/nav-links";
import type { AcademicResultWithSubjects } from "@/lib/data/academic-results";

const html = (element: React.ReactElement) => renderToStaticMarkup(element);
const text = (markup: string) => markup.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#x27;/g, "'").replace(/\s+/g, " ");

const scheme = { id: "00000000-0000-4000-8000-000000000001", name: "2022 Scheme", year: 2022 };
const result: AcademicResultWithSubjects = {
  id: "00000000-0000-4000-8000-000000000002",
  user_id: "00000000-0000-4000-8000-000000000003",
  scheme_id: scheme.id,
  semester_number: 1,
  source: "MANUAL",
  status: "RECORDED",
  version: 1,
  created_at: "2026-09-13T00:00:00.000Z",
  updated_at: "2026-09-13T00:00:00.000Z",
  scheme,
  subjects: [
    { id: "00000000-0000-4000-8000-000000000004", result_id: "00000000-0000-4000-8000-000000000002", position: 1, course_code: "BCS301", course_name: "Math <img src=x onerror=alert(1)>", credits: 4, grade: "A", created_at: "2026-09-13T00:00:00.000Z", updated_at: "2026-09-13T00:00:00.000Z" },
    { id: "00000000-0000-4000-8000-000000000005", result_id: "00000000-0000-4000-8000-000000000002", position: 2, course_code: null, course_name: "Audit", credits: 1, grade: "AU", created_at: "2026-09-13T00:00:00.000Z", updated_at: "2026-09-13T00:00:00.000Z" },
  ],
};

describe("academic utilities UI", () => {
  it("keeps Results out of permanent mobile navigation and makes it a secondary dashboard utility", async () => {
    assert.ok(!MOBILE_NAV_LINKS.some((link) => link.href === "/results"));
    const nav = await readFile("src/components/layout/nav-links.ts", "utf8");
    assert.match(nav, /href: "\/results", label: "Results", icon: Calculator, mobile: false/);
    const dashboard = await readFile("src/components/dashboard/quick-actions.tsx", "utf8");
    assert.match(dashboard, /href: "\/results"/);
    assert.match(dashboard, /title: "Results"[\s\S]*?primary: false/);
    assert.match(dashboard, /preparation activity/);
  });

  it("keeps a labelled manual form limited to grade facts, with no USN/marks fields", async () => {
    // This is a client component (it needs App Router navigation after save),
    // so inspect the rendered source contract rather than mounting a fake
    // Next router in a server-markup test.
    const source = await readFile("src/components/results/result-form.tsx", "utf8");
    for (const label of ["Semester details", "Course code", "Course title", "Credits", "Grade", "Calculation preview"]) assert.match(source, new RegExp(label));
    assert.match(source, /aria-label=\{`Remove course \$\{index \+ 1\}`\}/);
    assert.match(source, /courseName: subject\.courseName/);
    assert.doesNotMatch(source, /courseName \|\| "Course"/);
    assert.doesNotMatch(source, /USN|marks|password|CAPTCHA/i);
  });

  it("renders private summary/history and escapes student-entered course text", () => {
    const history = html(<ResultsHistory results={[result]} />);
    assert.match(text(history), /Academic summary/);
    assert.match(text(history), /Credit-weighted from your recorded course grades — not an official VTU grade card/);
    assert.match(text(history), /Semester 1/);
    assert.match(text(history), /SGPA 8\.00/);

    const detail = html(<ResultCourseTable result={result} />);
    assert.match(detail, /Math &lt;img src=x onerror=alert\(1\)&gt;/);
    assert.doesNotMatch(detail, /<img src=x onerror/);
    assert.match(text(detail), /Student-entered facts; no marks, USN, uploaded grade card, or external result lookup is stored/);
  });

  it("renders all three local-only calculator surfaces with accessible controls and documented boundaries", () => {
    for (const element of [<SgpaCalculator key="sgpa" />, <CgpaCalculator key="cgpa" />, <CgpaTargetCalculator key="target" />]) {
      const markup = html(element);
      assert.match(text(markup), /VTU B\.E\.\/B\.Tech\. 2022 Scheme only/);
      assert.match(text(markup), /do not save data, fetch VTU results, or replace an official grade card/);
      assert.match(markup, /aria-live="polite"/);
    }
    const target = text(html(<CgpaTargetCalculator />));
    assert.match(target, /Current CGPA/);
    assert.match(target, /Completed GPA-bearing credits/);
    assert.match(target, /Planned future credits/);
    assert.match(target, /Target CGPA/);
  });
});
