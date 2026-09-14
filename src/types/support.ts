import type { Database, Tables } from "./database";
import type { ExamSession } from "./document";

/** Support values mirror the Phase 25 database constraints. */
export const SUPPORT_REQUEST_TYPES = ["BUG_REPORT", "ACCOUNT_HELP", "RESOURCE_REQUEST", "FEATURE_REQUEST", "GENERAL_HELP"] as const;
export type SupportRequestType = (typeof SUPPORT_REQUEST_TYPES)[number];

export const SUPPORT_REQUEST_STATUSES = ["OPEN", "IN_PROGRESS", "WAITING_FOR_STUDENT", "RESOLVED", "CLOSED"] as const;
export type SupportRequestStatus = (typeof SUPPORT_REQUEST_STATUSES)[number];

export const SUPPORT_REQUEST_PRIORITIES = ["LOW", "NORMAL", "HIGH"] as const;
export type SupportRequestPriority = (typeof SUPPORT_REQUEST_PRIORITIES)[number];

export const RESOURCE_REQUEST_TYPES = ["NOTES", "IMPORTANT_QUESTIONS", "PREVIOUS_YEAR_PAPERS", "SOLUTIONS", "STUDY_MATERIAL"] as const;
export type ResourceRequestType = (typeof RESOURCE_REQUEST_TYPES)[number];

export const SUPPORT_REQUEST_TYPE_LABELS: Record<SupportRequestType, string> = {
  BUG_REPORT: "Bug report",
  ACCOUNT_HELP: "Account help",
  RESOURCE_REQUEST: "Resource request",
  FEATURE_REQUEST: "Feature request",
  GENERAL_HELP: "General help",
};

export const SUPPORT_REQUEST_STATUS_LABELS: Record<SupportRequestStatus, string> = {
  OPEN: "Open",
  IN_PROGRESS: "In progress",
  WAITING_FOR_STUDENT: "Waiting for you",
  RESOLVED: "Resolved",
  CLOSED: "Closed",
};

export const SUPPORT_REQUEST_PRIORITY_LABELS: Record<SupportRequestPriority, string> = {
  LOW: "Low",
  NORMAL: "Normal",
  HIGH: "High",
};

export const RESOURCE_REQUEST_TYPE_LABELS: Record<ResourceRequestType, string> = {
  NOTES: "Notes",
  IMPORTANT_QUESTIONS: "Important questions",
  PREVIOUS_YEAR_PAPERS: "Previous-year papers",
  SOLUTIONS: "Solutions",
  STUDY_MATERIAL: "Study material",
};

/** Staff lifecycle. Staying in the same state is allowed for a response/note update. */
export const SUPPORT_STATUS_TRANSITIONS: Readonly<Record<SupportRequestStatus, readonly SupportRequestStatus[]>> = {
  OPEN: ["IN_PROGRESS", "WAITING_FOR_STUDENT", "RESOLVED", "CLOSED"],
  IN_PROGRESS: ["WAITING_FOR_STUDENT", "RESOLVED", "CLOSED"],
  WAITING_FOR_STUDENT: ["IN_PROGRESS", "RESOLVED", "CLOSED"],
  RESOLVED: ["IN_PROGRESS", "CLOSED"],
  CLOSED: [],
};

export function canTransitionSupportStatus(from: SupportRequestStatus, to: SupportRequestStatus): boolean {
  return from === to || SUPPORT_STATUS_TRANSITIONS[from].includes(to);
}

type StudentRow = Database["public"]["Views"]["student_support_requests"]["Row"];
type AdminRow = Database["public"]["Views"]["admin_support_requests"]["Row"];

type RequestNarrowing = {
  request_type: SupportRequestType;
  status: SupportRequestStatus;
  priority: SupportRequestPriority;
  resource_type: ResourceRequestType | null;
  requested_session: ExamSession | null;
};

/** Projection returned to a student; internal notes and requester identity do not exist here. */
export type StudentSupportRequest = Omit<StudentRow, keyof RequestNarrowing> & RequestNarrowing;

/** Admin-only projection. It is never used by a student route or action result. */
export type AdminSupportRequest = Omit<AdminRow, keyof RequestNarrowing> & RequestNarrowing;

/** Columns a server action may supply during a student-created request. */
export type SupportRequestInsert = Pick<
  Tables<"support_requests">,
  | "user_id"
  | "request_type"
  | "title"
  | "description"
  | "bug_expected_behavior"
  | "bug_reproduction_details"
  | "feature_why_useful"
  | "resource_type"
  | "scheme_id"
  | "branch_id"
  | "semester_id"
  | "subject_id"
  | "module_id"
  | "requested_session"
  | "requested_year"
>;
