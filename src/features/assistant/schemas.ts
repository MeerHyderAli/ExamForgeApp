import { z } from "zod";

import { ASSISTANT_HISTORY_MAX, ASSISTANT_MESSAGE_MAX } from "./constants";

/** Client → server contract for one assistant turn. Everything else is loaded server-side. */
export const assistantTurnSchema = z.object({
  message: z.string().trim().min(1).max(ASSISTANT_MESSAGE_MAX),
  history: z.array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().trim().min(1).max(3000) })).max(ASSISTANT_HISTORY_MAX).default([]),
  subjectId: z.uuid().nullable().optional(),
  moduleId: z.uuid().nullable().optional(),
});

export type AssistantTurnInput = z.infer<typeof assistantTurnSchema>;

/** Client-side helper for the counter / disabled CTA (server re-validates). */
export function messageProblem(text: string): string | null {
  const t = text.trim();
  if (!t) return "Please enter a message.";
  if (t.length > ASSISTANT_MESSAGE_MAX) return `Please keep your message under ${ASSISTANT_MESSAGE_MAX} characters.`;
  return null;
}
