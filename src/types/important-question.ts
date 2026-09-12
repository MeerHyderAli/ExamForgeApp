import type { Module, Subject } from "./academic";
import type { Database, Tables, TablesInsert } from "./database";
import type { PublicationStatus } from "./document";

/**
 * Important Questions (Phase 11C), mirroring `important_questions` and
 * `important_question_generations`. Every const array is also
 * CHECK-constrained in the database.
 */

export const IMPORTANT_QUESTION_PRIORITIES = ["very_important", "important", "frequently_asked"] as const;
export type ImportantQuestionPriority = (typeof IMPORTANT_QUESTION_PRIORITIES)[number];

export const IMPORTANT_QUESTION_PRIORITY_LABELS: Record<ImportantQuestionPriority, string> = {
  very_important: "Very Important",
  important: "Important",
  frequently_asked: "Frequently Asked",
};

export const IMPORTANT_QUESTION_SOURCE_TYPES = ["ai_generated", "admin_manual", "document_extracted"] as const;
export type ImportantQuestionSourceType = (typeof IMPORTANT_QUESTION_SOURCE_TYPES)[number];

export const IMPORTANT_QUESTION_SOURCE_LABELS: Record<ImportantQuestionSourceType, string> = {
  ai_generated: "AI generated",
  admin_manual: "Manual",
  document_extracted: "From document",
};

/** Marks accepted by `important_questions_marks_valid`. */
export const IMPORTANT_QUESTION_MARKS = [1, 2, 3, 4, 5, 6, 7, 8, 10, 12, 15, 16, 20] as const;
export type ImportantQuestionMarks = (typeof IMPORTANT_QUESTION_MARKS)[number];

/** Marks offered as quick filters / in forms (the common VTU pattern). */
export const IMPORTANT_QUESTION_COMMON_MARKS = [2, 5, 10] as const;

export const GENERATION_STATUSES = ["pending", "processing", "completed", "failed"] as const;
export type GenerationStatus = (typeof GENERATION_STATUSES)[number];

export const GENERATION_STATUS_LABELS: Record<GenerationStatus, string> = {
  pending: "Pending",
  processing: "Generating",
  completed: "Completed",
  failed: "Failed",
};

export const IMPORTANT_QUESTION_MAX_LENGTH = 2000;

type Row = Tables<"important_questions">;

/** Admin-side row with narrowed unions. Never send to students. */
export type ImportantQuestion = Omit<Row, "priority" | "source_type" | "publication_status"> & {
  priority: ImportantQuestionPriority;
  source_type: ImportantQuestionSourceType;
  publication_status: PublicationStatus;
};

export type ImportantQuestionInsert = TablesInsert<"important_questions">;

export type ImportantQuestionWithScope = ImportantQuestion & {
  subject: Subject | null;
  module: Module | null;
};

export type ImportantQuestionGenerationRow = Tables<"important_question_generations">;
export type ImportantQuestionGeneration = Omit<ImportantQuestionGenerationRow, "status"> & { status: GenerationStatus };

/** Row shape of the `student_important_questions` view. */
export type StudentImportantQuestionRow = Database["public"]["Views"]["student_important_questions"]["Row"];

/**
 * What a student may receive. Exactly the view columns with `priority`
 * narrowed — no source, generation, confidence, evidence or notes exist on
 * this type, so they cannot be serialised by accident.
 */
export type StudentImportantQuestion = Omit<StudentImportantQuestionRow, "priority"> & {
  priority: ImportantQuestionPriority;
};

/** Field names that must never appear in a student payload (asserted in tests). */
export const STUDENT_FORBIDDEN_FIELDS = [
  "source_type",
  "source_document_id",
  "generation_run_id",
  "ai_confidence",
  "evidence",
  "admin_notes",
  "publication_status",
  "created_by",
  "model_provider",
  "model_name",
] as const;
