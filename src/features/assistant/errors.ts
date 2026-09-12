/** User-safe error codes for the assistant (same shape as Ask). Internals never cross this boundary. */
export type AssistantErrorCode = "validation" | "academic_mismatch" | "limit_reached" | "ai_unavailable" | "ai_timeout" | "ai_config" | "unavailable";

export const ASSISTANT_ERROR_MESSAGES: Record<AssistantErrorCode, string> = {
  validation: "Please enter a message (up to 1500 characters) and try again.",
  academic_mismatch: "The selected subject or module doesn't belong to your academic profile. Please choose again.",
  limit_reached: "You've reached today's AI limit. Please try again tomorrow.",
  ai_unavailable: "The assistant is temporarily unavailable. Please try again shortly.",
  ai_timeout: "The assistant took too long to respond. Please try again.",
  ai_config: "The assistant isn't configured yet. Please contact support.",
  unavailable: "Something went wrong on our side. Please try again.",
};
