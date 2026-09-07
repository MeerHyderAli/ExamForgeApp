import type { AcademicContext } from "../types";

/** Human-readable academic context block reused by every prompt. */
export function formatContext(ctx: AcademicContext): string {
  const lines = [
    ctx.scheme ? `Scheme: ${ctx.scheme}` : null,
    ctx.branch ? `Branch: ${ctx.branch}` : null,
    ctx.semester ? `Semester: ${ctx.semester}` : null,
    `Subject: ${ctx.subject}`,
    `Module: ${ctx.module}`,
  ].filter(Boolean);
  return lines.join("\n");
}

/** Strict JSON instructions appended to every structured prompt. */
export function jsonInstructions(shapeDescription: string): string {
  return [
    "OUTPUT FORMAT (strict):",
    "Return ONLY a single JSON object — no Markdown fences, no commentary before or after.",
    `Shape: ${shapeDescription}`,
    "All strings must be valid JSON strings (escape quotes and newlines).",
  ].join("\n");
}

/** Prompt used for the single malformed-output retry. */
export function repairInstructions(): string {
  return (
    "Your previous reply was not valid JSON matching the required shape. " +
    "Return the SAME content again as ONE valid JSON object only, with no Markdown fences and no extra text."
  );
}

/** Defensive trimming of free-text user input placed into prompts. */
export function clean(text: string, max = 2000): string {
  return text.replace(/\s+/g, " ").trim().slice(0, max);
}
