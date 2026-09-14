import type { Module, Subject } from "./academic";
import type { Database, Tables, TablesInsert } from "./database";

/**
 * Academic source document types, mirroring `document_sources`
 * (Phase 11A, upgraded in Phase 11A.1).
 *
 * Every const array below is also CHECK-constrained in the database
 * (`document_sources_*_valid`), so the DB remains the source of truth and
 * these are typed views of the same values.
 */

export const DOCUMENT_TYPES = ["syllabus", "pyq", "important_questions"] as const;
export type DocumentType = (typeof DOCUMENT_TYPES)[number];

/** CORE is visible to every scoped student; PREMIUM is Plus-entitled only. */
export const RESOURCE_ACCESS_LEVELS = ["CORE", "PREMIUM"] as const;
export type ResourceAccess = (typeof RESOURCE_ACCESS_LEVELS)[number];
export const RESOURCE_ACCESS_LABELS: Record<ResourceAccess, string> = {
  CORE: "Core (Free)",
  PREMIUM: "Premium (Plus)",
};

/** draft → published → archived. Archived stays in the table (recoverable). */
export const PUBLICATION_STATUSES = ["draft", "published", "archived"] as const;
export type PublicationStatus = (typeof PUBLICATION_STATUSES)[number];

/** Phase 11B pipeline state — independent of publication. */
export const PROCESSING_STATUSES = ["pending", "processing", "ready", "failed", "skipped"] as const;
export type ProcessingStatus = (typeof PROCESSING_STATUSES)[number];

/** VTU examination sessions. Stored lowercase; `unknown` when not determinable. */
export const EXAM_SESSIONS = ["jan", "jun", "jul", "dec", "other", "unknown"] as const;
export type ExamSession = (typeof EXAM_SESSIONS)[number];

export const SOURCE_TYPES = ["official", "faculty", "examforge", "external", "unknown"] as const;
export type SourceType = (typeof SOURCE_TYPES)[number];

export const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
export const DOCUMENT_MIME_TYPES = ["application/pdf", DOCX_MIME, "image/jpeg", "image/png"] as const;
export type DocumentMimeType = (typeof DOCUMENT_MIME_TYPES)[number];

export const EXAM_YEAR_MIN = 2000;
export const EXAM_YEAR_MAX = 2100;

type Narrowed = {
  document_type: DocumentType;
  resource_access: ResourceAccess;
  publication_status: PublicationStatus;
  processing_status: ProcessingStatus;
  exam_session: ExamSession | null;
  source_type: SourceType;
  mime_type: DocumentMimeType;
};

export type DocumentSource = Omit<Tables<"document_sources">, keyof Narrowed> & Narrowed;

export type DocumentSourceInsert = Omit<
  TablesInsert<"document_sources">,
  "created_at" | "updated_at" | keyof Narrowed
> & {
  document_type: DocumentType;
  exam_session: ExamSession | null;
  source_type: SourceType;
  mime_type: DocumentMimeType;
  /** Omitted uploads use the database's safe CORE default. */
  resource_access?: ResourceAccess;
  publication_status?: PublicationStatus;
  processing_status?: ProcessingStatus;
};

/** A document joined with its optional subject / module (for admin lists). */
export type DocumentSourceWithScope = DocumentSource & {
  subject: Subject | null;
  module: Module | null;
};

/**
 * Student-safe projection: everything an eventual student-facing feature may
 * see. `admin_notes`, `source_url`, `storage_key`, `uploaded_by`,
 * `error_message` and `original_filename` are deliberately absent. No
 * student route uses this yet (Phase 11A.1 keeps documents admin-only); it
 * exists so the boundary is defined — and tested — before it is needed.
 */
/**
 * What a student may see about a document. Mirrors the `student_documents`
 * view exactly: no admin notes, storage key, hash, uploader, processing
 * state or source URL, and no publication_status (everything a student can
 * see is published by construction).
 */
/** Row shape of the `student_documents` view (the `Tables<>` helper only covers tables). */
export type StudentDocumentRow = Database["public"]["Views"]["student_documents"]["Row"];

export type StudentSafeDocument = Omit<StudentDocumentRow, "document_type" | "source_type" | "resource_access"> & {
  document_type: DocumentType;
  source_type: SourceType;
  resource_access: ResourceAccess;
};

export const DOCUMENT_TYPE_LABELS: Record<DocumentType, string> = {
  syllabus: "Syllabus",
  pyq: "Previous Year Question Paper",
  important_questions: "Important Questions",
};

export const DOCUMENT_TYPE_SHORT_LABELS: Record<DocumentType, string> = {
  syllabus: "Syllabus",
  pyq: "PYQ",
  important_questions: "Important Qs",
};

export const PUBLICATION_STATUS_LABELS: Record<PublicationStatus, string> = {
  draft: "Draft",
  published: "Published",
  archived: "Archived",
};

export const PROCESSING_STATUS_LABELS: Record<ProcessingStatus, string> = {
  pending: "Not processed",
  processing: "Processing",
  ready: "Ready",
  failed: "Failed",
  skipped: "Not analysed",
};

export const EXAM_SESSION_LABELS: Record<ExamSession, string> = {
  jan: "January",
  jun: "June",
  jul: "July",
  dec: "December",
  other: "Other",
  unknown: "Unknown",
};

export const SOURCE_TYPE_LABELS: Record<SourceType, string> = {
  official: "Official (VTU)",
  faculty: "Faculty material",
  examforge: "ExamForge",
  external: "External",
  unknown: "Unknown",
};

export const DOCUMENT_MIME_LABELS: Record<DocumentMimeType, string> = {
  "application/pdf": "PDF",
  [DOCX_MIME]: "DOCX",
  "image/jpeg": "JPEG",
  "image/png": "PNG",
};

// ------------------------------------------------------------ Phase 11B

/** How text was obtained — distinct from `document_type`. */
export const EXTRACTION_METHODS = ["pdf_native", "docx_native", "ocr", "manual"] as const;
export type ExtractionMethod = (typeof EXTRACTION_METHODS)[number];

export const EXTRACTION_STATUSES = ["pending", "processing", "completed", "failed"] as const;
export type ExtractionStatus = (typeof EXTRACTION_STATUSES)[number];

type ExtractionNarrowed = {
  extraction_status: ExtractionStatus;
  extraction_method: ExtractionMethod | null;
};

export type DocumentExtraction = Omit<Tables<"document_extractions">, keyof ExtractionNarrowed> & ExtractionNarrowed;

export const EXTRACTION_METHOD_LABELS: Record<ExtractionMethod, string> = {
  pdf_native: "PDF native text",
  docx_native: "DOCX native text",
  ocr: "OCR",
  manual: "Manual",
};

/**
 * Phase 11C consumes this: a document is analysable when it opted in, its
 * pipeline finished and the text passed quality validation.
 */
export function isAnalysisReady(
  doc: Pick<DocumentSource, "analysis_enabled" | "processing_status">,
  extraction: Pick<DocumentExtraction, "extraction_status" | "text_quality_score"> | null,
  minQuality: number
): boolean {
  return (
    doc.analysis_enabled &&
    doc.processing_status === "ready" &&
    extraction?.extraction_status === "completed" &&
    (extraction.text_quality_score ?? 0) >= minQuality
  );
}
