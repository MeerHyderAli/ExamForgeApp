/** Phase 20 — /assistant components server-rendered against fixtures (no browser; interaction states asserted on source). */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { describe, it } from "node:test";

import { renderToStaticMarkup } from "react-dom/server";
import { AppRouterContext, type AppRouterInstance } from "next/dist/shared/lib/app-router-context.shared-runtime";

process.env.NEXT_PUBLIC_SUPABASE_URL = "http://127.0.0.1:54321";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon";

import { AssistantChat } from "@/components/assistant/assistant-chat";
import { AssistantHeader } from "@/components/assistant/assistant-header";
import { AssistantLinkCard } from "@/components/assistant/assistant-link-card";
import { AssistantMessage } from "@/components/assistant/assistant-message";
import { AssistantScope } from "@/components/assistant/assistant-scope";
import { APP_NAV_LINKS, MOBILE_NAV_LINKS } from "@/components/layout/nav-links";
import type { AiUsageStatus } from "@/lib/ai";
import { starterPromptsFor, toSubjectOptions } from "../context";
import type { AssistantSelection } from "../types";

const router = { push: () => {}, replace: () => {}, back: () => {}, forward: () => {}, refresh: () => {}, prefetch: () => Promise.resolve() } as unknown as AppRouterInstance;
const html = (el: React.ReactElement) => renderToStaticMarkup(<AppRouterContext.Provider value={router}>{el}</AppRouterContext.Provider>);
const text = (h: string) => h.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&#x27;/g, "'").replace(/\s+/g, " ");
const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const S = U(1);
const subjects = toSubjectOptions([{ id: S, name: "Data Structures", code: "BCS304", is_active: true, modules: [{ id: U(101), name: "Arrays", number: 1 }, { id: U(102), name: "Stacks", number: 2 }] }]);
const none: AssistantSelection = { subject: null, module: null };
const subj: AssistantSelection = { subject: subjects[0], module: null };
const mod: AssistantSelection = { subject: subjects[0], module: subjects[0].modules[1] };
const usage = { allowed: true, used: 1, limit: 50, remaining: 49, resetsAt: "2026-09-12T00:00:00Z" } as unknown as AiUsageStatus;

describe("AssistantChat (initial render)", () => {
  it("empty state: labelled textarea, accessible send button, hint, no conversation yet", () => {
    const h = html(<AssistantChat selection={none} starterPrompts={starterPromptsFor(none)} initialUsage={usage} />);
    assert.match(h, /<label[^>]*for="([^"]+)"[^>]*>Your message<\/label>/);
    const id = h.match(/<label[^>]*for="([^"]+)"/)![1];
    assert.ok(h.includes(`<textarea`) && h.includes(`id="${id}"`), "textarea wired to the label");
    assert.match(h, /<button[^>]*type="submit"[^>]*disabled[^>]*>.*Send/);
    assert.match(h, /data-assistant-empty/);
    assert.match(text(h), /49 of 50 AI requests left today \(shared with Ask AI\)/);
    assert.match(h, /role="status"[^>]*aria-live="polite"/);
    assert.match(h, /<h2 [^>]*class="sr-only">Conversation<\/h2>/);
    assert.doesNotMatch(h, /Thinking…|Couldn/);
  });

  it("starter prompts adapt to no-context / subject / module", () => {
    const a = text(html(<AssistantChat selection={none} starterPrompts={starterPromptsFor(none)} initialUsage={null} />));
    assert.match(a, /Explain a VTU engineering concept.*Help me plan my revision.*What should I study next\?/);
    const b = text(html(<AssistantChat selection={subj} starterPrompts={starterPromptsFor(subj)} initialUsage={null} />));
    assert.match(b, /What should I focus on in this subject\?.*Explain the difficult topics.*Help me revise this subject/);
    assert.match(html(<AssistantChat selection={subj} starterPrompts={starterPromptsFor(subj)} initialUsage={null} />), /placeholder="Ask about Data Structures…"/);
    const c = html(<AssistantChat selection={mod} starterPrompts={starterPromptsFor(mod)} initialUsage={null} />);
    assert.match(text(c), /Explain this module simply.*Give me an example.*Quiz me on this module/);
    assert.equal((c.match(/data-starter-prompt/g) ?? []).length, 3);
    assert.match(c, /aria-label="Starter prompts"/);
  });

  it("quota exhausted: textarea and starters disabled with a plain-language notice", () => {
    const h = html(<AssistantChat selection={none} starterPrompts={starterPromptsFor(none)} initialUsage={{ ...usage, allowed: false, used: 50, remaining: 0 }} />);
    assert.match(h, /<textarea[^>]*disabled/);
    assert.match(text(h), /reached today's AI limit/);
    const starters = h.match(/<button[^>]*data-starter-prompt[^>]*>/g) ?? [];
    assert.equal(starters.length, 3);
    assert.ok(starters.every((b) => /\bdisabled\b/.test(b)), "starter buttons disabled");
  });

  it("interaction states exist in source: loading announcement, error alert with retry, bounded history, ids-only payload, no focus stealing", async () => {
    const src = await readFile(new URL("../../../components/assistant/assistant-chat.tsx", import.meta.url), "utf8");
    assert.match(src, /Thinking…/);
    assert.match(src, /role="alert"/);
    assert.match(src, />\s*Retry\s*</);
    assert.match(src, /messages\.slice\(-ASSISTANT_HISTORY_MAX\)/);
    assert.match(src, /askAssistantAction\(\{ message: content, history, subjectId: selection\.subject\?\.id \?\? null, moduleId: selection\.module\?\.id \?\? null \}\)/);
    assert.doesNotMatch(src, /from "@\/features\/(performance|readiness|study-planner)/, "client never imports the analytics engines");
    assert.doesNotMatch(src, /\.focus\(\)/, "focus stays where the student left it");
    assert.match(src, /inFlight\.current/, "double-submit guard");
  });
});

describe("AssistantMessage", () => {
  it("user turn is plain text, labelled 'You'", () => {
    const h = html(
      <ul>
        <AssistantMessage message={{ id: "u1", role: "user", content: "<b>hi</b> & explain **stacks**" }} />
      </ul>
    );
    assert.match(h, /aria-label="You said"/);
    assert.match(h, /&lt;b&gt;hi&lt;\/b&gt; &amp; explain \*\*stacks\*\*/, "user text escaped, not rendered as Markdown/HTML");
  });

  it("assistant turn renders safe Markdown; raw HTML and javascript: links are neutralised", () => {
    const h = html(
      <ul>
        <AssistantMessage message={{ id: "a1", role: "assistant", content: "<script>alert(1)</script>\n\n**Stacks** are LIFO.\n\n- push\n- pop\n\n[bad](javascript:alert(1)) [ok](https://vtu.ac.in)\n\n<img src=x onerror=alert(1)>" }} />
      </ul>
    );
    assert.match(h, /aria-label="Assistant said"/);
    assert.match(h, /<strong>Stacks<\/strong>/);
    assert.match(h, /<li>push<\/li>/);
    assert.doesNotMatch(h, /<script|<img|onerror=/);
    assert.doesNotMatch(h, /href="javascript:/);
    assert.match(h, /<a href="https:\/\/vtu\.ac\.in" target="_blank" rel="noopener noreferrer">ok<\/a>/);
  });

  it("actions render as links to server-built hrefs with an explicit 'nothing happens automatically' note; sources list their systems", () => {
    const h = html(
      <ul>
        <AssistantMessage
          message={{
            id: "a2",
            role: "assistant",
            content: "Focus on Module 2.",
            actions: [{ kind: "PRACTICE_MODULE", label: "Practice Module 2", href: `/quiz?subject=${S}&module=${U(102)}` }, { kind: "VIEW_READINESS", label: "View exam readiness", href: `/readiness?subject=${S}` }],
            sources: [{ kind: "readiness", label: "Exam Readiness", href: `/readiness?subject=${S}` }, { kind: "performance", label: "Performance", href: "/performance" }],
          }}
        />
      </ul>
    );
    assert.match(h, /data-assistant-actions/);
    assert.match(h, new RegExp(`<a[^>]*data-action-kind="PRACTICE_MODULE"[^>]*href="/quiz\\?subject=${S}&amp;module=${U(102)}"[^>]*>(<span[^>]*>)?Practice Module 2`));
    assert.match(text(h), /nothing happens automatically/);
    assert.match(text(h), /Based on your ExamForge data from Exam Readiness and Performance \./);
    assert.doesNotMatch(h, /<form|type="submit"/, "actions are navigation only");
  });
});

describe("Header, scope, link card, nav", () => {
  it("header: h1 'AI Learning Assistant' + description + academic scope", () => {
    const h = html(<AssistantHeader academic={{ scheme: { name: "2022" }, branch: { name: "CSE" }, semester: { number: 3 } } as never} />);
    assert.match(h, /<h1[^>]*>AI Learning Assistant<\/h1>/);
    for (const re of [/2022/, /CSE/, /Semester 3/]) assert.match(text(h), re); // AcademicScopeLine: branch · semester · scheme
    assert.match(text(html(<AssistantHeader academic={null} />)), /academic details are unavailable/);
  });

  it("scope chips carry validated ids and mark the current selection", () => {
    const h = html(<AssistantScope subjects={subjects} selection={mod} />);
    assert.match(h, new RegExp(`<a[^>]*aria-current="true"[^>]*href="/assistant\\?subject=${S}&amp;module=${U(102)}">(<svg[^>]*>.*?</svg>)?Module 2`));
    assert.match(text(h), /Asking about Data Structures — Module 2: Stacks\./);
    assert.match(h, /href="\/assistant"/);
    assert.match(h, new RegExp(`href="/assistant\\?subject=${S}"`));
  });

  it("link card builds /assistant hrefs from the Phase 17 builder", () => {
    assert.match(html(<AssistantLinkCard />), /href="\/assistant"[^>]*>Ask Assistant|data-assistant-link[^>]*>Ask Assistant/);
    assert.match(html(<AssistantLinkCard cta="Ask what to improve" subjectId={S} moduleId={U(101)} />), new RegExp(`href="/assistant\\?subject=${S}&amp;module=${U(101)}"`));
    assert.match(html(<AssistantLinkCard subjectId={null} moduleId={U(101)} />), /href="\/assistant"/, "module without subject is never emitted");
  });

  it("navigation: desktop link present, mobile bottom nav unchanged at 6", () => {
    assert.ok(APP_NAV_LINKS.some((l) => l.href === "/assistant" && l.label === "AI Assistant"));
    assert.equal(MOBILE_NAV_LINKS.length, 6);
    assert.ok(!MOBILE_NAV_LINKS.some((l) => l.href === "/assistant"));
  });

  it("contextual entry points exist only on Performance, Readiness, Study Plan and Exam Prep", async () => {
    const read = (p: string) => readFile(new URL(`../../../${p}`, import.meta.url), "utf8");
    assert.match(await read("components/performance/performance-dashboard.tsx"), /AssistantLinkCard[^\n]*Ask about my performance/);
    assert.match(await read("components/readiness/readiness-view.tsx"), /AssistantLinkCard[^\n]*Ask what to improve/);
    assert.match(await read("components/study-planner/study-plan-view.tsx"), /AssistantLinkCard[^\n]*Ask about this plan/);
    assert.match(await read("app/(protected)/(app)/exam-prep/page.tsx"), /<AssistantLinkCard/);
    assert.match(await read("proxy.ts"), /"\/assistant"/);
  });
});
