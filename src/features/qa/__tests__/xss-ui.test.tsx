/**
 * Phase 22 — XSS / model-output rendering layer.
 *
 * Renders real components with hostile user-generated and AI-generated
 * content and asserts the HTML never contains executable markup. React
 * escapes text nodes by construction; these tests guard the places where
 * that is NOT automatic: Markdown (react-markdown), `href` attributes,
 * `<mark>` highlighting built from a user query, and dynamic regexes.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { readFile } from "node:fs/promises";
import { renderToStaticMarkup } from "react-dom/server";
import { AppRouterContext, type AppRouterInstance } from "next/dist/shared/lib/app-router-context.shared-runtime";

import { Markdown } from "@/components/ask/markdown";
import { QuickActions } from "@/components/dashboard/quick-actions";
import { AssistantMessage } from "@/components/assistant/assistant-message";
import { StudentQuestionList } from "@/components/important-questions/student-question-list";
import { StudentResourceCard } from "@/components/student-corner/student-resource-card";
import { studyStreakFromDays } from "@/components/study-progress/progress-summary";
import { buildAcademicNames } from "@/features/student-corner/filters";
import type { SubjectWithModules } from "@/types";
import type { StudentSafeDocument } from "@/types/document";
import type { StudentImportantQuestion } from "@/types/important-question";

const router = { push: () => {}, replace: () => {}, back: () => {}, forward: () => {}, refresh: () => {}, prefetch: () => Promise.resolve() } as unknown as AppRouterInstance;
const html = (el: React.ReactElement) => renderToStaticMarkup(<AppRouterContext.Provider value={router}>{el}</AppRouterContext.Provider>);
const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

const PAYLOADS = [
  "<script>alert(1)</script>",
  '<img src=x onerror="alert(1)">',
  '<a href="javascript:alert(1)">x</a>',
  "<svg/onload=alert(1)>",
  "javascript:alert(1)",
  "{{7*7}} ${7*7}",
  "\"'><iframe srcdoc='<script>alert(1)</script>'>",
];

/** No live tag survives: anything that looks like an element boundary must be escaped. */
function assertNoActiveMarkup(h: string, label: string) {
  assert.doesNotMatch(h, /<script/i, `${label}: <script`);
  assert.doesNotMatch(h, /<iframe/i, `${label}: <iframe`);
  assert.doesNotMatch(h, /<svg[^>]*onload/i, `${label}: svg onload`);
  // Inline handlers only count inside a real tag (escaped text such as `&lt;img onerror=&quot;…` is safe).
  for (const tag of h.match(/<[a-z][^>]*>/gi) ?? []) assert.doesNotMatch(tag, /\son[a-z]+=/i, `${label}: inline handler in ${tag}`);
  assert.doesNotMatch(h, /href="javascript:/i, `${label}: javascript: href`);
  assert.doesNotMatch(h, /href="data:/i, `${label}: data: href`);
}

const subject = { id: U(1), name: "Data Structures", code: "BCS304", is_active: true, semester_id: U(9), credits: 4, created_at: "", updated_at: "", modules: [{ id: U(101), subject_id: U(1), name: "Arrays", number: 1, description: null, created_at: "", updated_at: "" }] } as unknown as SubjectWithModules;

describe("Markdown renderer (AI output)", () => {
  it("raw HTML, script, event handlers and javascript:/data: links are neutralised; http(s) links are hardened", () => {
    const content = [...PAYLOADS, "[bad](javascript:alert(1))", "[data](data:text/html,<script>alert(1)</script>)", "[ok](https://vtu.ac.in)", "![img](https://evil.example/x.png)", "**bold**", "| a | b |\n|---|---|\n| <b>x</b> | y |", "`<script>`", "\n\n<details><summary>x</summary>y</details>"].join("\n\n");
    const h = html(<Markdown content={content} />);
    assertNoActiveMarkup(h, "markdown");
    assert.doesNotMatch(h, /<img/i, "images are never rendered from model output");
    assert.match(h, /<a href="https:\/\/vtu\.ac\.in" target="_blank" rel="noopener noreferrer">ok<\/a>/);
    assert.match(h, /<strong>bold<\/strong>/);
    assert.match(h, /<a target="_blank" rel="noopener noreferrer">bad<\/a>/, "javascript: link keeps its text but loses its href");
  });
  it("malformed Markdown never throws", () => {
    for (const m of ["[unclosed(", "```\nno end", "* * * **", "#".repeat(500), "[](", "> > > >\n\n|||", "\u0000\uFFFF\uD800"]) {
      assert.doesNotThrow(() => html(<Markdown content={m} />), m);
    }
  });
});

describe("Assistant turns (model actions & sources)", () => {
  it("action/source hrefs are rendered verbatim as app links; hostile titles are escaped", () => {
    const h = html(
      <AssistantMessage
        message={{
          id: "a1",
          role: "assistant",
          content: PAYLOADS.join(" "),
          actions: [{ kind: "quiz", label: PAYLOADS[1], href: "/quiz?subject=" + U(1) }] as never,
          sources: [{ kind: "performance", label: PAYLOADS[0], href: "/performance" }] as never,
        }}
      />
    );
    assertNoActiveMarkup(h, "assistant");
    assert.match(h, /href="\/quiz\?subject=/);
  });
});

describe("Student Corner resource card (user search highlight + admin titles)", () => {
  const names = buildAcademicNames([subject]);
  const doc = (title: string): StudentSafeDocument =>
    ({ id: U(7), scheme_id: U(2), branch_id: U(3), semester_id: U(9), subject_id: U(1), module_id: U(101), document_type: "pyq", title, description: PAYLOADS[1], mime_type: "application/pdf", file_size: 1024, exam_session: "Dec", exam_year: 2024, source_type: "admin_upload", source_name: null, created_at: "2025-01-01T00:00:00Z", updated_at: "2025-01-01T00:00:00Z" }) as unknown as StudentSafeDocument;
  it("hostile title/description and highlight query are escaped; regex metacharacters in the query never throw", () => {
    for (const q of ["<script>", "(", "[", "*+?", "\\", ".*", "a|b", PAYLOADS[1]]) {
      const h = html(<StudentResourceCard doc={doc(`Title ${PAYLOADS[0]} (2024) [set-1]`)} names={names} highlight={q} />);
      assertNoActiveMarkup(h, `resource q=${q}`);
    }
    const h = html(<StudentResourceCard doc={doc("Arrays and Stacks")} names={names} highlight="stacks" />);
    assert.match(h, /<mark[^>]*>Stacks<\/mark>/, "case-insensitive highlight works");
    assert.match(h, /aria-label="View resource: Arrays and Stacks"/);
    assert.match(h, /aria-label="Download resource: Arrays and Stacks"/);
  });
});

describe("Important Questions list (published question text)", () => {
  it("hostile question text is escaped; Explain CTA URL-encodes it", () => {
    const q: StudentImportantQuestion = { id: U(50), scheme_id: U(2), branch_id: U(3), semester_id: U(9), subject_id: U(1), module_id: U(101), question: `Explain ${PAYLOADS[0]} & "quotes" ${PAYLOADS[2]}`, marks: 10, priority: "very_important", created_at: "", updated_at: "" };
    const h = html(<StudentQuestionList questions={[q]} subjects={[subject]} />);
    assertNoActiveMarkup(h, "iq");
    const explain = h.match(/href="(\/assistant\?[^"]+)"/)?.[1] ?? "";
    assert.ok(explain.includes("q=Explain"), "explain link present");
    assert.ok(!/[<>"]/.test(explain), "query is URL-encoded");
  });
});

describe("study-streak preview (UI-only, derived)", () => {
  it("consecutive days from the most recent; gaps break it; duplicates and order are irrelevant; empty → 0", () => {
    assert.equal(studyStreakFromDays([]), 0);
    assert.equal(studyStreakFromDays(["2026-09-11"]), 1);
    assert.equal(studyStreakFromDays(["2026-09-09", "2026-09-11", "2026-09-10", "2026-09-10"]), 3);
    assert.equal(studyStreakFromDays(["2026-09-11", "2026-09-09"]), 1);
    assert.equal(studyStreakFromDays(["2026-03-01", "2026-02-28"]), 2, "month boundary");
  });
});

describe("dashboard and Ask AI layout regressions", () => {
  it("prioritizes six dashboard actions and puts mobile context/settings before the question", async () => {
    const dashboard = html(<QuickActions />);
    const disclosureAt = dashboard.indexOf("<details");
    assert.ok(disclosureAt > 0, "less-frequent dashboard actions are behind a native disclosure");
    const primary = dashboard.slice(0, disclosureAt);
    const more = dashboard.slice(disclosureAt);

    for (const label of ["Ask AI", "Generate Quiz", "Student Corner", "Important Questions", "Study Plan", "Progress"]) {
      assert.match(primary, new RegExp(`>${label}<`), `${label} is a primary action`);
    }
    for (const label of ["AI Learning Assistant", "Answers", "Results", "Performance", "Exam Prep", "Exam Readiness"]) {
      assert.doesNotMatch(primary, new RegExp(`>${label}<`), `${label} is not in the initial action grid`);
      assert.match(more, new RegExp(`>${label}<`), `${label} remains available in More tools`);
    }
    assert.match(more, /<summary[^>]*>.*More tools.*6 more/, "the disclosure names its purpose and count");

    const askForm = await readFile("src/components/ask/ask-form.tsx", "utf8");
    assert.ok(
      askForm.indexOf("secondary column") < askForm.indexOf("primary column"),
      "the form DOM order puts context and answer settings before the question"
    );
    assert.match(askForm, /order-1 space-y-6 lg:order-2/, "context/settings lead on small screens");
    assert.match(askForm, /order-2 space-y-6 lg:order-1/, "the question remains in the left desktop column");
  });
});
