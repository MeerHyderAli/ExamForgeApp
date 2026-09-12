/**
 * Stable, user-safe error codes returned by the answer actions. The UI maps
 * codes to copy; internals (provider names, SQL errors) never cross this
 * boundary.
 */
export type AskErrorCode =
  | "validation"
  | "academic_mismatch"
  | "limit_reached"
  | "ai_unavailable"
  | "ai_timeout"
  | "ai_config"
  | "unavailable";

export const ASK_ERROR_MESSAGES: Record<AskErrorCode, string> = {
  validation: "Please check the highlighted fields and try again.",
  academic_mismatch: "The selected subject or module doesn't belong to your academic profile. Please choose again.",
  limit_reached: "You've reached today's answer limit. Please try again tomorrow.",
  ai_unavailable: "AI generation is temporarily unavailable. Please try again shortly.",
  ai_timeout: "The AI took too long to respond. Please try again.",
  ai_config: "AI generation isn't configured yet. Please contact support.",
  unavailable: "Something went wrong on our side. Please try again.",
};
