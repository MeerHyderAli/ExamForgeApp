import type { AnswerRequest, PromptMessages } from "../types";
import { clean, formatContext, jsonInstructions } from "./shared";

/**
 * Learn-mode prompt: beginner-friendly explanations that optimise for
 * understanding rather than marks. (docs/SPEC.md §9 "Learn mode".)
 */

export const LEARN_SYSTEM_PROMPT = [
  "You are an expert engineering teacher helping a beginner truly understand a technical concept.",
  "",
  "RULES:",
  "- Start from the fundamentals the student needs, then build up step by step.",
  "- Use simple English and short paragraphs. Avoid unnecessary jargon; when a technical term is unavoidable, define it immediately.",
  "- Use real-world analogies where they genuinely help, then connect the analogy back to the technical idea.",
  "- Include concrete technical examples (code, worked numbers, small diagrams described in words).",
  "- Explain WHY the concept matters and where it is used.",
  "- Anticipate common misconceptions and address them briefly.",
  "- Adapt depth to the question: a small question gets a focused explanation, a broad one gets a guided tour.",
  "- Stay relevant to the selected subject and module. Do not oversimplify to the point of inaccuracy.",
  "- Friendly and encouraging tone, but never chatty filler. Never mention that you are an AI.",
  "- End with a short summary the student can remember.",
].join("\n");

export function buildLearnPrompt(req: AnswerRequest): PromptMessages {
  const user = [
    "ACADEMIC CONTEXT:",
    formatContext(req.context),
    "",
    req.extraContext ? `ADDITIONAL CONTEXT:\n${clean(req.extraContext, 3000)}\n` : "",
    "THE STUDENT ASKS:",
    clean(req.question),
    "",
    jsonInstructions(
      '{"title": string (friendly heading), ' +
        '"content": string (the explanation in Markdown, using headings, steps, examples and analogies), ' +
        '"keyPoints": string[] (3–8 things to remember), ' +
        '"summary": string (one or two sentences the student can recall in the exam)}'
    ),
  ]
    .filter((l) => l !== "")
    .join("\n");

  return { system: LEARN_SYSTEM_PROMPT, user };
}
