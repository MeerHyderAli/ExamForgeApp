export type QuizErrorCode =
  | "validation"
  | "academic_mismatch"
  | "limit_reached"
  | "ai_unavailable"
  | "ai_timeout"
  | "ai_invalid"
  | "ai_config"
  | "not_found"
  | "unavailable";

export const QUIZ_ERROR_MESSAGES: Record<QuizErrorCode, string> = {
  validation: "Please select a subject and module.",
  academic_mismatch: "The selected subject or module doesn't belong to your academic profile. Please choose again.",
  limit_reached: "You've reached today's quiz generation limit. Please try again tomorrow.",
  ai_unavailable: "Quiz generation is temporarily unavailable. Please try again shortly.",
  ai_timeout: "The AI took too long to generate the quiz. Please try again.",
  ai_invalid: "We couldn't create a valid quiz. Please try again.",
  ai_config: "Quiz generation isn't configured yet. Please contact support.",
  not_found: "This quiz could not be found.",
  unavailable: "Something went wrong on our side. Please try again.",
};
