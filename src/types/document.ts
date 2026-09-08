import type { Subject } from "./academic";
import type { Tables, TablesInsert } from "./database";

/**
 * Academic source document types, mirroring `document_sources`.
 *
 * The allowed values are also enforced by CHECK constraints in the database
 * (`document_sources_type_valid`, `document_sources_status_valid`,
 * `document_sources_exam_month_valid`).
 */

export const DOCUMENT_TYPES = ["syllabus", "question_paper"] as const;
export type DocumentType = (typeof DOCUMENT_TYPES)[number];

export const DOCUMENT_STATUSES = [
  "uploaded",
  "extracting",
  "extracted",
  "analyzing",
  "processed",
  "failed",
] as const;
export type DocumentStatus = (typeof DOCUMENT_STATUSES)[number];

/** VTU examination sessions currently modelled. Stored lowercase. */
export const EXAM_MONTHS = ["june", "december"] as const;
export type ExamMonth = (typeof EXAM_MONTHS)[number];

export const EXAM_YEAR_MIN = 2000;
export const EXAM_YEAR_MAX = 2100;

export type DocumentSource = Omit<
  Tables<"document_sources">,
  "document_type" | "status" | "exam_month"
> & {
  document_type: DocumentType;
  status: DocumentStatus;
  exam_month: ExamMonth | null;
};

export type DocumentSourceInsert = Omit<
  TablesInsert<"document_sources">,
  "created_at" | "updated_at" | "document_type" | "status" | "exam_month"
> & {
  document_type: DocumentType;
  exam_month: ExamMonth | null;
};

/** A document joined with its subject (for admin lists). */
export type DocumentSourceWithSubject = DocumentSource & { subject: Subject };

export const DOCUMENT_TYPE_LABELS: Record<DocumentType, string> = {
  syllabus: "Syllabus",
  question_paper: "Question Paper",
};

export const DOCUMENT_STATUS_LABELS: Record<DocumentStatus, string> = {
  uploaded: "Uploaded",
  extracting: "Extracting",
  extracted: "Extracted",
  analyzing: "Analyzing",
  processed: "Processed",
  failed: "Failed",
};

export const EXAM_MONTH_LABELS: Record<ExamMonth, string> = {
  june: "June",
  december: "December",
};
