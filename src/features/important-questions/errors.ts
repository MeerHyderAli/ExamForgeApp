export type ImportantQuestionErrorCode =
  | "validation"
  | "academic_mismatch"
  | "not_found"
  | "unauthorized"
  | "unavailable"
  | "invalid_transition"
  | "no_syllabus"
  | "no_pyqs"
  | "no_ready_documents"
  | "document_scope_mismatch"
  | "already_generating"
  | "identical_generation_exists"
  | "generation_failed"
  | "ai_timeout"
  | "ai_config"
  | "invalid_response"
  | "no_questions";

export const IMPORTANT_QUESTION_MESSAGES: Record<ImportantQuestionErrorCode, string> = {
  validation: "Please check the highlighted fields.",
  academic_mismatch: "The selected scheme, branch, semester, subject and module do not form a valid academic scope.",
  not_found: "This question could not be found.",
  unauthorized: "You don't have permission to perform this action.",
  unavailable: "Something went wrong on our side. Please try again.",
  invalid_transition: "That status change is not allowed for this question.",
  no_syllabus: "No processed syllabus document is available for this subject.",
  no_pyqs: "No processed previous-year question papers are available for this subject.",
  no_ready_documents: "None of the selected documents are ready for AI analysis. Process them first.",
  document_scope_mismatch: "One or more selected documents do not belong to this subject's academic scope.",
  already_generating: "Another important-question generation is currently running for this subject.",
  identical_generation_exists: "An identical generation already exists for these documents.",
  generation_failed: "AI generation failed. No questions were saved.",
  ai_timeout: "The AI took too long to analyse the documents. No questions were saved.",
  ai_config: "AI generation isn't configured yet. Add a provider key to enable it.",
  invalid_response: "The AI returned an unusable result. No questions were saved.",
  no_questions: "The AI did not produce any new questions (everything was a duplicate of existing questions).",
};
