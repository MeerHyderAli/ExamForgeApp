import type { Database, Tables, TablesInsert, TablesUpdate } from "./database";
import { EXAM_YEAR_MAX, EXAM_YEAR_MIN, PUBLICATION_STATUSES, type PublicationStatus } from "./document";

/**
 * Phase 33 PYQ sessions: simple month-style values, intentionally separate
 * from the legacy document_sources PYQ path and without an "unknown" state.
 */
export const PYQ_EXAM_SESSIONS = ["jan", "jun", "jul", "dec", "other"] as const;
export type PyqExamSession = (typeof PYQ_EXAM_SESSIONS)[number];

export const PYQ_EXAM_SESSION_LABELS: Record<PyqExamSession, string> = {
  jan: "January",
  jun: "June",
  jul: "July",
  dec: "December",
  other: "Other",
};

export const PYQ_PUBLICATION_STATUSES = PUBLICATION_STATUSES;
export type PyqPublicationStatus = PublicationStatus;

export const PYQ_EXAM_YEAR_MIN = EXAM_YEAR_MIN;
export const PYQ_EXAM_YEAR_MAX = EXAM_YEAR_MAX;

export type PyqCollection = Tables<"pyq_collections">;
export type PyqCollectionInsert = TablesInsert<"pyq_collections">;
export type PyqCollectionUpdate = TablesUpdate<"pyq_collections">;
export type PyqFile = Tables<"pyq_files">;
export type PyqFileInsert = TablesInsert<"pyq_files">;
export type PyqFileUpdate = TablesUpdate<"pyq_files">;

export type StudentPyqCollection = Database["public"]["Views"]["student_pyq_collections"]["Row"];
export type StudentPyqFile = Database["public"]["Views"]["student_pyq_files"]["Row"];
export type PyqFilterCount = Database["public"]["Functions"]["get_student_pyq_filter_counts"]["Returns"][number];
export type PyqAnalyticsRow = Database["public"]["Functions"]["get_student_pyq_analytics"]["Returns"][number];
