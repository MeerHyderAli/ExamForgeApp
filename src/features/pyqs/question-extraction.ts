import { createHash } from "node:crypto";

import { PYQ_QUESTION_EXTRACTOR_VERSION } from "./extraction-constants";

export { PYQ_QUESTION_EXTRACTOR_VERSION };

export type PyqExtractionStatus = "PENDING" | "PROCESSING" | "COMPLETED" | "FAILED" | "NEEDS_REVIEW";
export type PyqQuestionState = "EXTRACTED" | "NEEDS_REVIEW" | "VERIFIED";

export interface ExtractedPyqQuestionCandidate {
  questionNumber: number | null;
  questionLabel: string;
  section: string | null;
  questionText: string;
  marks: number | null;
  pageStart: number | null;
  pageEnd: number | null;
  extractionState: PyqQuestionState;
  extractionConfidence: number;
  sourceTextHash: string;
}

export interface ParsedPyqQuestions {
  status: Extract<PyqExtractionStatus, "COMPLETED" | "NEEDS_REVIEW">;
  questions: ExtractedPyqQuestionCandidate[];
  errorCode: string | null;
  errorMessage: string | null;
}

function hashHex(text: string): string {
  return createHash("sha256").update(text).digest("hex");
}

export function normalizeQuestionTextForHash(text: string): string {
  return text
    .normalize("NFKC")
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/[‐‑‒–—―]/g, "-")
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, " ")
    .replace(/[.,;:!?]+$/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function sourceTextHash(text: string): string {
  return hashHex(normalizeQuestionTextForHash(text));
}

function normalizeLine(line: string): string {
  return line.normalize("NFKC").replace(/[\t ]+/g, " ").trim();
}

function isNoiseLine(line: string): boolean {
  return NOISE_RE.test(line);
}

const SECTION_RE = /^(?:SECTION|Section|PART|Part|UNIT|Unit)\s+([A-Z]|[IVX]{1,5}|\d{1,2})(?:\s*[-–:]\s*.*)?$/;
const NOISE_RE = /^(?:page\s+\d+(?:\s+of\s+\d+)?|\d+\s*\/\s*\d+|usn\s*[:\-]?(?:\s.*)?|date\s*[:\-].*|time\s*[:\-].*|max\.?\s*marks\s*[:\-].*|(?:b\.?e\.?|btech|degree)\s+examination|question\s+paper|examforge\s+synthetic\s+university)$/i;
const MARK_PATTERNS = [
  /\((\d{1,2})\s*marks?\)/i,
  /\[(\d{1,2})\]/,
  /\b(\d{1,2})\s*M\b/i,
  /\b(\d{1,2})\s*marks?\b/i,
];

function extractMarks(text: string): { text: string; marks: number | null } {
  for (const pattern of MARK_PATTERNS) {
    const match = text.match(pattern);
    if (!match) continue;
    const marks = Number(match[1]);
    if (Number.isInteger(marks) && marks > 0 && marks <= 100) {
      return { text: text.replace(match[0], " ").replace(/\s+/g, " ").trim(), marks };
    }
  }
  return { text, marks: null };
}

function questionBoundary(line: string): { label: string; number: number | null; rest: string } | null {
  const normalized = normalizeLine(line);
  if (!normalized) return null;

  const patterns = [
    /^Q\s*(\d{1,2})(?:\s*\(([a-z])\))?\s*[.)\-–:]?\s+(.+)$/i,
    /^(\d{1,2})\s*\(([a-z])\)\s+(.+)$/i,
    /^(\d{1,2})(?:[.)])\s+(.+)$/,
  ];

  for (const pattern of patterns) {
    const match = normalized.match(pattern);
    if (!match) continue;
    if (pattern === patterns[0]) {
      const n = Number(match[1]);
      const suffix = match[2] ? `(${match[2].toLowerCase()})` : "";
      return { label: `Q${n}${suffix}`, number: n, rest: match[3].trim() };
    }
    if (pattern === patterns[1]) {
      const n = Number(match[1]);
      return { label: `${n}(${match[2].toLowerCase()})`, number: n, rest: match[3].trim() };
    }
    const n = Number(match[1]);
    return { label: String(n), number: n, rest: match[2].trim() };
  }
  return null;
}

interface ActiveQuestion {
  label: string;
  number: number | null;
  section: string | null;
  lines: string[];
  pageStart: number | null;
  pageEnd: number | null;
}

function finishQuestion(active: ActiveQuestion | null): ExtractedPyqQuestionCandidate | null {
  if (!active) return null;
  const raw = active.lines.map(normalizeLine).filter(Boolean).join(" ").replace(/\s+/g, " ").trim();
  if (raw.length < 12) return null;
  const marksResult = extractMarks(raw);
  const questionText = marksResult.text.trim();
  if (questionText.length < 12) return null;
  return {
    questionNumber: active.number,
    questionLabel: active.label,
    section: active.section,
    questionText,
    marks: marksResult.marks,
    pageStart: active.pageStart,
    pageEnd: active.pageEnd,
    extractionState: "EXTRACTED",
    extractionConfidence: 1,
    sourceTextHash: sourceTextHash(questionText),
  };
}

export function parsePyqQuestionsFromText(rawText: string): ParsedPyqQuestions {
  const pages = rawText.split("\f");
  let section: string | null = null;
  let active: ActiveQuestion | null = null;
  const questions: ExtractedPyqQuestionCandidate[] = [];

  for (let pageIndex = 0; pageIndex < pages.length; pageIndex++) {
    const pageNo = pages.length > 1 ? pageIndex + 1 : null;
    for (const originalLine of pages[pageIndex].split(/\r?\n/)) {
      const line = normalizeLine(originalLine);
      if (!line) continue;
      if (isNoiseLine(line)) continue;
      if (SECTION_RE.test(line)) {
        section = line.toUpperCase();
        continue;
      }
      const boundary = questionBoundary(line);
      if (boundary) {
        const done = finishQuestion(active);
        if (done) questions.push(done);
        active = {
          label: boundary.label,
          number: boundary.number,
          section,
          lines: [boundary.rest],
          pageStart: pageNo,
          pageEnd: pageNo,
        };
        continue;
      }
      if (active) {
        active.lines.push(line);
        active.pageEnd = pageNo;
      }
    }
  }

  const done = finishQuestion(active);
  if (done) questions.push(done);

  if (questions.length === 0) {
    return {
      status: "NEEDS_REVIEW",
      questions: [],
      errorCode: "no_question_boundaries",
      errorMessage: "No deterministic question boundaries were found. Review the source PDF manually.",
    };
  }

  const labels = new Set<string>();
  let duplicateLabel = false;
  for (const q of questions) {
    const key = `${q.section ?? ""}:${q.questionLabel}`;
    if (labels.has(key)) duplicateLabel = true;
    labels.add(key);
  }

  return {
    status: duplicateLabel ? "NEEDS_REVIEW" : "COMPLETED",
    questions: duplicateLabel ? questions.map((q) => ({ ...q, extractionState: "NEEDS_REVIEW" as const, extractionConfidence: 0.5 })) : questions,
    errorCode: duplicateLabel ? "ambiguous_duplicate_labels" : null,
    errorMessage: duplicateLabel ? "Duplicate question labels were detected. Review extracted questions before verification." : null,
  };
}
