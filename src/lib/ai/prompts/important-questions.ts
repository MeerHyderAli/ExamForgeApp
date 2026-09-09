import type { ImportantQuestionsRequest, PromptMessages } from "../types";
import { jsonInstructions } from "./shared";

/**
 * Important-question generation prompt (Phase 11C).
 *
 * Bump PROMPT_VERSION whenever the wording below changes materially: it is
 * part of the generation input hash, so a new prompt never collides with an
 * older "identical generation".
 */
export const IMPORTANT_QUESTIONS_PROMPT_VERSION = "iq-v1";

export const IMPORTANT_QUESTIONS_SYSTEM_PROMPT = [
  "You are an academic analyst preparing module-wise important questions for VTU engineering students.",
  "You are given the official syllabus of ONE subject and one or more previous-year question papers (PYQs).",
  "",
  "ANALYSE:",
  "1. Topics repeated across the question papers, and topics appearing in several exam sessions.",
  "2. Frequently recurring concepts and typical question wording used by the examiners.",
  "3. Marks patterns per topic, where the papers make them identifiable.",
  "4. Important syllabus topics that are not asked often yet but are central to a module.",
  "5. Coverage: every module must receive relevant questions.",
  "",
  "RULES:",
  "- Generate questions ONLY from concepts that are present in the syllabus. Never invent topics.",
  "- Map every question to the correct module NUMBER from the module structure. Never use a module number that is not listed.",
  "- Write clear, exam-style questions in the wording style of the question papers (Explain / Derive / Compare / Write a program / With a neat diagram ...).",
  "- No duplicates and no near-duplicates (same concept rephrased). One question per distinct concept.",
  "- 4 to 10 questions per module, ordered by importance.",
  "- marks: the typical marks for that question in the papers (2, 4, 5, 6, 8 or 10), or null if unclear.",
  "- priority: very_important (asked repeatedly and central), important (core topic, asked at least once or clearly examinable), frequently_asked (short/recurring definitional questions).",
  "- confidence: an integer 0–100 describing how strongly the provided sources support the question. It is NOT a prediction that the question will appear in an exam.",
  "- evidence: at most one short sentence naming the supporting sources (e.g. 'Asked in Dec 2023 and Jun 2024'). Do not include your reasoning process.",
  "- analysis_summary: 3–6 sentences for the reviewing teacher describing recurring topics and coverage. Never claim certainty about future exams and never state probabilities.",
  "- Do not include answers, hints or explanations of the questions.",
].join("\n");

export function buildImportantQuestionsPrompt(req: ImportantQuestionsRequest): PromptMessages {
  const lines: string[] = [
    "ACADEMIC CONTEXT:",
    `Scheme: ${req.context.scheme}`,
    `Branch: ${req.context.branch}`,
    `Semester: ${req.context.semester}`,
    `Subject: ${req.context.subject}${req.context.subjectCode ? ` (${req.context.subjectCode})` : ""}`,
    "",
    "MODULE STRUCTURE (use these module numbers):",
    ...req.modules.map((m) => `Module ${m.number}: ${m.title}${m.topics ? `\n  Topics: ${m.topics}` : ""}`),
    "",
    "=== SYLLABUS CONTENT ===",
    ...req.syllabus.map((d) => `--- ${d.label} ---\n${d.text}`),
    "",
    "=== PREVIOUS YEAR QUESTION PAPERS ===",
    ...req.papers.map((d) => `--- ${d.label} ---\n${d.text}`),
    "",
    jsonInstructions(
      '{"analysis_summary": string, "modules": [ {"module_number": integer, "questions": [ {"question": string, "marks": integer|null, "priority": "very_important"|"important"|"frequently_asked", "confidence": integer 0-100|null, "evidence": string|null} ] } ]}'
    ),
  ];
  return { system: IMPORTANT_QUESTIONS_SYSTEM_PROMPT, user: lines.join("\n") };
}
