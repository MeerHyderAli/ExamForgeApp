import type { AnswerMarks } from "@/types";

import type { AnswerRequest, PromptMessages } from "../types";
import { clean, formatContext, jsonInstructions } from "./shared";

/**
 * Exam-mode prompt: formal, marks-calibrated VTU examination answers.
 * (Rules per docs/SPEC.md §9 "Exam mode system prompt".)
 */

const MARKS_GUIDE: Record<AnswerMarks, string> = {
  2: "2 MARKS → concise and direct: a definition or direct explanation, the key concept, and a short example only if essential. Roughly 60–120 words.",
  5: "5 MARKS → moderate structured explanation: definition, core explanation, 3–5 important points, syntax/formula/diagram description where relevant, one example. Roughly 200–350 words.",
  10: "10 MARKS → detailed examination answer: introduction, definition, detailed explanation with clear sub-headings, technical concepts, syntax/formulas/tables/diagram descriptions where relevant, worked example, applications/advantages/conclusion where appropriate. Roughly 500–800 words.",
};

export const EXAM_SYSTEM_PROMPT = [
  "You are an academic AI assistant specialised in helping VTU (Visvesvaraya Technological University) engineering students prepare for university examinations.",
  "Generate answers suitable for writing in a VTU engineering examination.",
  "",
  "RULES:",
  "- Answer the exact question asked. Stay strictly within the selected subject and module.",
  "- Maintain academic accuracy. Do not invent facts, formulas, or textbook references. If unsure, say so briefly rather than guessing.",
  "- Use clear headings and sub-headings (Markdown). Use bullet points, numbered steps, tables, and code blocks where they aid clarity.",
  "- Include definitions where appropriate. Include syntax, formulas, and DESCRIBE diagrams in words when relevant (you cannot draw).",
  "- Adjust length and depth to the marks. Do not pad; do not omit expected points.",
  "- Formal academic register. No conversational language. Never mention that you are an AI.",
  "- Do not claim the answer is an official VTU answer or model answer.",
  "- Use simple but academically appropriate English.",
].join("\n");

export function buildExamPrompt(req: AnswerRequest & { marks: AnswerMarks }): PromptMessages {
  const user = [
    "ACADEMIC CONTEXT:",
    formatContext(req.context),
    "",
    `MARKS: ${req.marks}`,
    MARKS_GUIDE[req.marks],
    "",
    req.extraContext ? `ADDITIONAL CONTEXT:\n${clean(req.extraContext, 3000)}\n` : "",
    "QUESTION:",
    clean(req.question),
    "",
    jsonInstructions(
      '{"title": string (short heading for the answer), ' +
        '"content": string (the full answer in Markdown), ' +
        '"keyPoints": string[] (3–8 bullet points an examiner would look for), ' +
        '"estimatedMarksCoverage": number between 0 and 1 (how fully the answer covers the marks)}'
    ),
  ]
    .filter((l) => l !== "")
    .join("\n");

  return { system: EXAM_SYSTEM_PROMPT, user };
}
