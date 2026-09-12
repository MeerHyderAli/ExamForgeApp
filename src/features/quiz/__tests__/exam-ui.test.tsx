/** Phase 15 — exam components server-rendered against fixtures (no browser). */
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { renderToStaticMarkup } from "react-dom/server";
import { AppRouterContext, type AppRouterInstance } from "next/dist/shared/lib/app-router-context.shared-runtime";

process.env.NEXT_PUBLIC_SUPABASE_URL = "http://127.0.0.1:54321";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon";

import { ExamHeader, formatClock } from "@/components/quiz/exam-header";
import { ExamQuestionNav } from "@/components/quiz/exam-question-nav";
import { ExamQuestionReview } from "@/components/quiz/exam-question-review";
import { ExamResultView } from "@/components/quiz/exam-result";
import { ExamReview } from "@/components/quiz/exam-review";
import { ExamRunner } from "@/components/quiz/exam-runner";
import { ExamSubmitDialog } from "@/components/quiz/exam-submit-dialog";
import { ModeSelector } from "@/components/quiz/mode-selector";
import { QuizFlow } from "@/components/quiz/quiz-flow";
import { PreparationPractice } from "@/components/exam-prep/preparation-practice";
import { examHref } from "@/features/exam-prep/links";
import type { ActiveExam, ExamResult } from "@/features/quiz/exam";
import { EXAM_STATUS_COPY, examNextSteps, examStatus } from "@/features/quiz/exam-next-steps";

const router = { push: () => {}, replace: () => {}, back: () => {}, forward: () => {}, refresh: () => {}, prefetch: () => Promise.resolve() } as unknown as AppRouterInstance;
const html = (el: React.ReactElement) => renderToStaticMarkup(<AppRouterContext.Provider value={router}>{el}</AppRouterContext.Provider>);
const text = (h: string) => h.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ");
const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const noop = () => {};

const meta = { id: U(1), subject: { id: U(2), name: "Data Structures", code: "BCS304" }, module: { id: U(3), number: 2, name: "Stacks" }, difficulty: "medium" as const, questionCount: 5 as const, createdAt: "2026-09-09T12:00:00Z" };
const q = (n: number) => ({ question: `Question text ${n}`, options: [`opt${n}a`, `opt${n}b`, `opt${n}c`, `opt${n}d`] });
const exam: ActiveExam = { ...meta, attemptId: U(9), state: "in_progress", questions: [q(1), q(2), q(3)], answers: [1, null, null], startedAt: meta.createdAt, deadlineAt: "2026-09-09T12:04:30Z", secondsRemaining: 200 };
const result: ExamResult = {
  ...meta,
  state: "completed",
  attemptId: U(9),
  score: 2,
  total: 3,
  percentage: 67,
  accuracy: 67,
  answered: 2,
  incorrect: 0,
  unanswered: 1,
  autoSubmitted: false,
  completedAt: "2026-09-09T12:03:00Z",
  questions: [
    { ...q(1), correctAnswer: 1, selected: 1, isCorrect: true, explanation: "Because one.", topic: "t" },
    { ...q(2), correctAnswer: 0, selected: 0, isCorrect: true, explanation: "", topic: "t" },
    { ...q(3), correctAnswer: 2, selected: null, isCorrect: false, explanation: "Because three.", topic: "t" },
  ],
};

describe("Exam UI (Phase 15)", () => {
  it("mode selector: links for both modes, current marked, preselection carried", () => {
    const h = html(<ModeSelector mode="exam" extraParams={{ subject: U(2), module: U(3) }} />);
    assert.match(h, /aria-label="Quiz mode"/);
    assert.match(h, /aria-current="page"[^>]*href="\/quiz\?mode=exam&amp;subject=[^"]+&amp;module=[^"]+"/);
    assert.match(h, /href="\/quiz\?subject=[^"]+&amp;module=[^"]+"/);
    assert.match(text(h), /Exam simulation \(selected\)/);
    assert.match(text(html(<ModeSelector mode="practice" />)), /Practice \(selected\)/);
  });

  it("runner: current question announced, saved answers restored, nav states not colour-only, first unanswered opened", () => {
    const h = html(<ExamRunner exam={exam} />);
    assert.match(text(h), /Question 2 of 3/, "opens at the first unanswered question");
    assert.match(text(h), /1 of 3 answered/);
    assert.match(h, /aria-label="Question 1, answered"/);
    assert.match(h, /aria-label="Question 2, not answered, current"/);
    assert.match(h, /aria-current="step"/);
    assert.match(h, /role="progressbar"/);
    assert.match(h, /role="radiogroup"/);
    assert.match(text(h), /Question text 2/);
    assert.doesNotMatch(h, /correctAnswer|Explanation/);
    assert.match(text(h), /Previous/);
    assert.match(text(h), /Next/);
    assert.match(text(h), /Review/);
    assert.match(h, /aria-label="Time remaining 3:20"/);
    assert.match(text(h), /Exam/);
    // last question shows Submit
    const last = html(<ExamRunner exam={{ ...exam, answers: [1, 2, null] }} />);
    assert.match(text(last), /Question 3 of 3/);
    assert.match(text(last), /Submit exam/);
    // all answered → starts at question 1
    assert.match(text(html(<ExamRunner exam={{ ...exam, answers: [1, 2, 0] }} />)), /Question 1 of 3/);
  });

  it("header clock formatting and warnings", () => {
    assert.equal(formatClock(200), "3:20");
    assert.equal(formatClock(0), "0:00");
    assert.equal(formatClock(3600), "60:00");
    const h = html(<ExamHeader subject="DS" module={{ number: 1, name: "M" }} difficulty="hard" secondsRemaining={60} onExpire={noop} />);
    assert.match(h, /aria-live="assertive"/);
    assert.match(text(h), /1 minute remaining/);
    assert.match(text(h), /Hard/);
  });

  it("question nav + review screen: counts, grid, return/submit", () => {
    const nav = html(<ExamQuestionNav answers={[0, null]} current={1} onSelect={noop} />);
    assert.match(nav, /aria-label="Question 1, answered"/);
    assert.match(nav, /aria-label="Question 2, not answered, current"/);
    const r = text(html(<ExamReview answers={[0, null, null, 2, null]} onJump={noop} onReturn={noop} onSubmit={noop} pending={false} />));
    assert.match(r, /Review before submitting/);
    assert.match(r, /Answered 2 \/ 5/);
    assert.match(r, /Unanswered 3/);
    assert.match(r, /Return to exam/);
    assert.match(r, /Submit exam/);
  });

  it("submit dialog: accessible alertdialog with unanswered count and both actions", () => {
    const h = html(<ExamSubmitDialog unanswered={3} pending={false} onCancel={noop} onConfirm={noop} />);
    assert.match(h, /role="alertdialog"/);
    assert.match(h, /aria-labelledby="exam-submit-title"/);
    assert.match(h, /aria-describedby="exam-submit-desc"/);
    const t = text(h);
    assert.match(t, /Submit exam\?/);
    assert.match(t, /3 questions are unanswered/);
    assert.match(t, /Continue reviewing/);
    assert.match(t, /Submit exam/);
    assert.match(text(html(<ExamSubmitDialog unanswered={1} pending={false} onCancel={noop} onConfirm={noop} />)), /1 question is unanswered/);
    assert.match(text(html(<ExamSubmitDialog unanswered={0} pending={true} onCancel={noop} onConfirm={noop} />)), /All questions are answered.*Submitting/);
  });

  it("result: score, correct/incorrect/unanswered, accuracy, status, CTAs, next steps, review", () => {
    const h = html(<ExamResultView result={result} />);
    const t = text(h);
    assert.match(t, /2 \/ 3/);
    assert.match(t, /67%/);
    assert.match(t, /Correct 2/);
    assert.match(t, /Incorrect 0/);
    assert.match(t, /Unanswered 1/);
    assert.match(t, /Status: Not enough data/, "3 questions < classification minimum → honest status");
    assert.match(h, /href="\/performance"/);
    assert.match(h, /href="\/study-plan"/);
    assert.match(h, /href="\/important-questions"/);
    assert.match(h, /href="\/quiz\?mode=exam"/);
    assert.match(t, /Question review/);
    assert.match(t, /Explanation: Because one\./);
    assert.match(t, /You didn't answer this question/);
    assert.match(t, /\(correct answer\)/);
    assert.doesNotMatch(t, /Explanation: *Because three\.[^]*Explanation: *$/);
    // no invented explanation for the empty one
    assert.equal((t.match(/Explanation:/g) ?? []).length, 2);
    assert.match(text(html(<ExamResultView result={{ ...result, autoSubmitted: true }} />)), /Time ran out/);
    const none = html(<ExamResultView result={{ ...result, score: 0, accuracy: null, total: 0, questions: [], answered: 0, unanswered: 0 }} />);
    assert.match(text(none), /Accuracy —/);
  });

  it("question review marks selected vs correct textually", () => {
    const h = text(html(<ExamQuestionReview questions={[{ ...q(1), correctAnswer: 0, selected: 3, isCorrect: false, explanation: "e", topic: "t" }]} />));
    assert.match(h, /opt1a \(correct answer\)/);
    assert.match(h, /opt1d \(your answer\)/);
    assert.match(h, /Incorrect/);
  });

  it("next steps reuse performance thresholds", () => {
    assert.equal(examStatus(10, 8), "strong");
    assert.equal(examStatus(10, 5), "average");
    assert.equal(examStatus(10, 2), "needs_improvement");
    assert.equal(examStatus(3, 3), "insufficient_data");
    assert.equal(examStatus(0, 0), "insufficient_data");
    assert.ok(EXAM_STATUS_COPY.strong.label);
    const strong = examNextSteps("strong", U(2), U(3));
    assert.match(strong[0].href, /^\/quiz\?mode=exam&subject=/);
    const weak = examNextSteps("needs_improvement", U(2), U(3));
    assert.match(weak[0].href, /^\/student-corner\?subject=/);
    assert.ok(weak.some((s) => s.href === "/study-plan") && weak.some((s) => s.href === "/important-questions"));
  });

  it("quiz flow: exam mode config with preselected subject, resume banner, practice unchanged", () => {
    const subjects = [{ id: U(2), name: "DS", code: "BCS304", is_active: true }] as unknown as Parameters<typeof QuizFlow>[0]["subjects"];
    const h = html(<QuizFlow academic={null} subjects={subjects} subjectsError={null} initialUsage={null} mode="exam" preselect={{ subjectId: U(2) }} resumable={[{ attemptId: U(9), totalQuestions: 5, secondsRemaining: 300 }]} />);
    assert.match(h, new RegExp(`<option value="${U(2)}"[^>]*selected=""`), "subject preselected");
    assert.match(text(h), /Start Exam/);
    assert.match(text(h), /Exam settings/);
    assert.match(text(h), /You have an exam in progress/);
    assert.match(h, new RegExp(`href="/quiz/exam/${U(9)}"`));
    assert.match(text(h), /Resume \(5 questions, 5 min left\)/);
    const p = html(<QuizFlow academic={null} subjects={subjects} subjectsError={null} initialUsage={null} />);
    assert.match(text(p), /Generate Quiz/);
    assert.doesNotMatch(text(p), /exam in progress|Start Exam/);
  });

  it("exam prep practice card links to the exam with the selection", () => {
    assert.equal(examHref(U(2), U(3)), `/quiz?mode=exam&subject=${U(2)}&module=${U(3)}`);
    assert.equal(examHref(null, U(3)), "/quiz?mode=exam");
    const sel = { subject: { id: U(2), name: "DS", code: "X" }, module: { id: U(3), number: 2, name: "Stacks" } } as unknown as Parameters<typeof PreparationPractice>[0]["selection"];
    const h = html(<PreparationPractice selection={sel} saved={{ count: 0, href: "/answers?saved=true" } as unknown as Parameters<typeof PreparationPractice>[0]["saved"]} />);
    assert.match(h, new RegExp(`href="/quiz\\?mode=exam&amp;subject=${U(2)}&amp;module=${U(3)}"`));
    assert.match(text(h), /Take an exam/);
    assert.match(text(h), /Practice quiz/);
  });
});
