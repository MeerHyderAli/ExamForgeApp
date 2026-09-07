import type { QuizDifficulty } from "@/types";

import type { PromptMessages, QuizRequest } from "../types";
import { clean, formatContext, jsonInstructions } from "./shared";

/** Quiz prompt: strictly structured MCQs. (docs/SPEC.md §10.) */

const DIFFICULTY_GUIDE: Record<QuizDifficulty, string> = {
  easy: "EASY → direct recall of definitions, terminology and basic facts from the module. One-step reasoning.",
  medium: "MEDIUM → application and comparison: apply a concept to a small scenario, identify the correct output/result, or distinguish between related ideas. Two-step reasoning.",
  hard: "HARD → analysis and synthesis: multi-step reasoning, tricky edge cases, subtle distinctions, and plausible distractors that reflect common misconceptions.",
};

export const QUIZ_SYSTEM_PROMPT = [
  "You are an academic quiz generator for VTU engineering students.",
  "Generate multiple-choice questions based STRICTLY on the given subject and module.",
  "",
  "RULES:",
  "- Generate exactly the requested number of questions — no more, no fewer.",
  "- Each question has exactly FOUR options. Exactly ONE option is correct.",
  "- Options must be distinct, similar in length and style, and free of giveaways like 'all of the above'.",
  "- Questions must be academically accurate and unambiguous. Do not invent facts.",
  "- Match the requested difficulty. Cover different topics within the module; avoid duplicate or near-duplicate questions.",
  "- Provide a clear explanation of WHY the correct answer is right (and, briefly, why the others are not).",
  "- Assign a short topic label to every question.",
  "- correctAnswer is the ZERO-BASED index (0, 1, 2 or 3) of the correct option. Randomise its position across questions.",
].join("\n");

export function buildQuizPrompt(req: QuizRequest): PromptMessages {
  const user = [
    "ACADEMIC CONTEXT:",
    formatContext(req.context),
    "",
    `DIFFICULTY: ${req.difficulty}`,
    DIFFICULTY_GUIDE[req.difficulty],
    "",
    `NUMBER OF QUESTIONS: ${req.questionCount}`,
    "",
    req.extraContext ? `ADDITIONAL CONTEXT:\n${clean(req.extraContext, 3000)}\n` : "",
    jsonInstructions(
      `{"questions": [ exactly ${req.questionCount} items of ` +
        '{"question": string, "options": [string, string, string, string], ' +
        '"correctAnswer": 0|1|2|3, "explanation": string, "topic": string} ]}'
    ),
  ]
    .filter((l) => l !== "")
    .join("\n");

  return { system: QUIZ_SYSTEM_PROMPT, user };
}
