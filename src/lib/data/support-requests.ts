import "server-only";

import type {
  AdminSupportRequest,
  StudentSupportRequest,
  SupportRequestInsert,
  SupportRequestPriority,
  SupportRequestStatus,
  SupportRequestType,
} from "@/types";

import { DataError, type DbClient } from "./types";

export interface StudentSupportRequestFilters {
  requestType?: SupportRequestType;
  status?: SupportRequestStatus;
}

export interface AdminSupportRequestFilters extends StudentSupportRequestFilters {
  priority?: SupportRequestPriority;
}

const STUDENT_SELECT = "*";
const ADMIN_SELECT = "*";

function studentRow(row: StudentSupportRequest): StudentSupportRequest {
  return row;
}

function adminRow(row: AdminSupportRequest): AdminSupportRequest {
  return row;
}

/** The self-authorizing safe view has no internal-note or requester columns. */
export async function listStudentSupportRequests(
  db: DbClient,
  filters: StudentSupportRequestFilters = {},
  limit = 100
): Promise<StudentSupportRequest[]> {
  let query = db
    .from("student_support_requests")
    .select(STUDENT_SELECT)
    .order("updated_at", { ascending: false })
    .limit(Math.min(Math.max(limit, 1), 100));
  if (filters.requestType) query = query.eq("request_type", filters.requestType);
  if (filters.status) query = query.eq("status", filters.status);
  const { data, error } = await query;
  if (error) throw new DataError(error.message, error.code);
  return (data ?? []).map((row) => studentRow(row as StudentSupportRequest));
}

/** Missing, malformed, and cross-user IDs all resolve to null at the safe view boundary. */
export async function getStudentSupportRequest(db: DbClient, requestId: string): Promise<StudentSupportRequest | null> {
  const { data, error } = await db
    .from("student_support_requests")
    .select(STUDENT_SELECT)
    .eq("id", requestId)
    .maybeSingle();
  if (error) throw new DataError(error.message, error.code);
  return data ? studentRow(data as StudentSupportRequest) : null;
}

/** Inserts only the student-writable columns. The server action supplies the session user ID. */
export async function createSupportRequest(db: DbClient, input: SupportRequestInsert): Promise<{ id: string }> {
  const { data, error } = await db.from("support_requests").insert(input).select("id").single();
  if (error) throw new DataError(error.message, error.code);
  return data;
}

/** Admin-only view. Its database predicate is a second authorization layer. */
export async function listAdminSupportRequests(
  db: DbClient,
  filters: AdminSupportRequestFilters = {},
  limit = 100
): Promise<AdminSupportRequest[]> {
  let query = db
    .from("admin_support_requests")
    .select(ADMIN_SELECT)
    .order("updated_at", { ascending: false })
    .limit(Math.min(Math.max(limit, 1), 100));
  if (filters.requestType) query = query.eq("request_type", filters.requestType);
  if (filters.status) query = query.eq("status", filters.status);
  if (filters.priority) query = query.eq("priority", filters.priority);
  const { data, error } = await query;
  if (error) throw new DataError(error.message, error.code);
  return (data ?? []).map((row) => adminRow(row as AdminSupportRequest));
}

/** Admin-only detail, deliberately null for a student or an unknown ID. */
export async function getAdminSupportRequest(db: DbClient, requestId: string): Promise<AdminSupportRequest | null> {
  const { data, error } = await db
    .from("admin_support_requests")
    .select(ADMIN_SELECT)
    .eq("id", requestId)
    .maybeSingle();
  if (error) throw new DataError(error.message, error.code);
  return data ? adminRow(data as AdminSupportRequest) : null;
}

/**
 * Admin mutation with an expected current status. The RLS policy allows only
 * admins; an empty return deliberately joins stale/missing/non-admin cases.
 */
export async function updateAdminSupportRequest(
  db: DbClient,
  input: {
    requestId: string;
    expectedStatus: SupportRequestStatus;
    status: SupportRequestStatus;
    priority: SupportRequestPriority;
    studentVisibleResponse: string | null;
    internalNote: string | null;
  }
): Promise<{ id: string } | null> {
  const { data, error } = await db
    .from("support_requests")
    .update({
      status: input.status,
      priority: input.priority,
      student_visible_response: input.studentVisibleResponse,
      internal_note: input.internalNote,
    })
    .eq("id", input.requestId)
    .eq("status", input.expectedStatus)
    .select("id")
    .maybeSingle();
  if (error) throw new DataError(error.message, error.code);
  return data;
}

export interface AdminSupportStats {
  active: number;
  open: number;
  waitingForStudent: number;
  resolved: number;
}

function countView(db: DbClient) {
  return db.from("admin_support_requests").select("*", { count: "exact", head: true });
}

type CountQuery = ReturnType<typeof countView>;

async function countRequests(db: DbClient, apply: (query: CountQuery) => CountQuery): Promise<number> {
  const { count, error } = await apply(countView(db));
  if (error) throw new DataError(error.message, error.code);
  return count ?? 0;
}

/** Small fixed set of indexed aggregate queries for the admin support hub. */
export async function getAdminSupportStats(db: DbClient): Promise<AdminSupportStats> {
  const [open, inProgress, waitingForStudent, resolved] = await Promise.all([
    countRequests(db, (query) => query.eq("status", "OPEN")),
    countRequests(db, (query) => query.eq("status", "IN_PROGRESS")),
    countRequests(db, (query) => query.eq("status", "WAITING_FOR_STUDENT")),
    countRequests(db, (query) => query.eq("status", "RESOLVED")),
  ]);
  return { active: open + inProgress + waitingForStudent, open, waitingForStudent, resolved };
}
