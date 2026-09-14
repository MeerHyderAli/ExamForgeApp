import { listSubjectsWithModules } from "@/lib/data/academic";
import { createSupportRequest, updateAdminSupportRequest } from "@/lib/data/support-requests";
import { DataError, type DbClient } from "@/lib/data/types";
import { academicContextFromParams } from "@/lib/navigation/academic-context";
import type { Profile, SupportRequestInsert } from "@/types";
import { canTransitionSupportStatus } from "@/types";

import {
  adminSupportUpdateSchema,
  createSupportRequestSchema,
  supportFieldErrors,
  type AdminSupportUpdateInput,
  type CreateSupportRequestInput,
  type SupportFieldErrors,
} from "./schemas";

export const SUPPORT_MESSAGES = {
  unavailable: "We couldn't save your request. Please try again.",
  missing: "That request no longer exists, changed elsewhere, or is not available to this account.",
  academicContext: "Your academic context is unavailable. Complete or refresh your profile and try again.",
  invalidSubject: "Choose a subject from your current academic context.",
  invalidModule: "Choose a module that belongs to the selected subject.",
  updateUnavailable: "We couldn't update this request. Please try again.",
  invalidTransition: "That status change is not allowed from the request's current status.",
} as const;

export type CreateSupportMutation =
  | { ok: true; requestId: string }
  | { ok: false; message?: string; fieldErrors?: SupportFieldErrors };

export type AdminSupportMutation = { ok: true; requestId: string } | { ok: false; message?: string; fieldErrors?: SupportFieldErrors };

export interface StudentSupportContext {
  user: { id: string };
  profile: Pick<Profile, "scheme_id" | "branch_id" | "semester_id">;
  db: DbClient;
}

export interface AdminSupportContext {
  db: DbClient;
}

function blankRequestMetadata(): Omit<
  SupportRequestInsert,
  "user_id" | "request_type" | "title" | "description" | "bug_expected_behavior" | "bug_reproduction_details" | "feature_why_useful" | "resource_type" | "scheme_id" | "branch_id" | "semester_id"
> {
  return {
    subject_id: null,
    module_id: null,
    requested_session: null,
    requested_year: null,
  };
}

async function resourceInsert(
  ctx: StudentSupportContext,
  input: Extract<CreateSupportRequestInput, { requestType: "RESOURCE_REQUEST" }>
): Promise<{ ok: true; values: SupportRequestInsert } | { ok: false; fieldErrors: SupportFieldErrors }> {
  const { scheme_id, branch_id, semester_id } = ctx.profile;
  if (!scheme_id || !branch_id || !semester_id) return { ok: false, fieldErrors: { description: SUPPORT_MESSAGES.academicContext } };

  const subjects = await listSubjectsWithModules(ctx.db, { semesterId: semester_id });
  // Reuse the Phase 17 parse + authorised-tree resolution boundary. UUID shape
  // is validated first by Zod; this additionally rejects a valid but foreign
  // subject/module and never queries an attacker-provided ID directly.
  const resolved = academicContextFromParams(
    { subject: input.subjectId ?? undefined, module: input.moduleId ?? undefined },
    subjects
  );
  if (input.subjectId && !resolved.subject) return { ok: false, fieldErrors: { subjectId: SUPPORT_MESSAGES.invalidSubject } };
  if (input.moduleId && !resolved.module) return { ok: false, fieldErrors: { moduleId: SUPPORT_MESSAGES.invalidModule } };

  return {
    ok: true,
    values: {
      user_id: ctx.user.id,
      request_type: input.requestType,
      title: input.title,
      description: input.description,
      bug_expected_behavior: null,
      bug_reproduction_details: null,
      feature_why_useful: null,
      resource_type: input.resourceType,
      scheme_id,
      branch_id,
      semester_id,
      subject_id: resolved.context.subjectId,
      module_id: resolved.context.moduleId,
      requested_session: input.requestedSession,
      requested_year: input.requestedYear,
    },
  };
}

function basicInsert(ctx: StudentSupportContext, input: Exclude<CreateSupportRequestInput, { requestType: "RESOURCE_REQUEST" }>): SupportRequestInsert {
  const shared = {
    user_id: ctx.user.id,
    request_type: input.requestType,
    title: input.title,
    bug_expected_behavior: null,
    bug_reproduction_details: null,
    feature_why_useful: null,
    resource_type: null,
    scheme_id: null,
    branch_id: null,
    semester_id: null,
    ...blankRequestMetadata(),
  };
  switch (input.requestType) {
    case "BUG_REPORT":
      return {
        ...shared,
        description: input.whatHappened,
        bug_expected_behavior: input.bugExpectedBehavior,
        bug_reproduction_details: input.bugReproductionDetails,
      };
    case "FEATURE_REQUEST":
      return { ...shared, description: input.description, feature_why_useful: input.featureWhyUseful };
    case "ACCOUNT_HELP":
    case "GENERAL_HELP":
      return { ...shared, description: input.description };
  }
}

/**
 * Closed server-side create service. Browser payloads cannot set ownership,
 * status, priority, staff responses, notes, or academic scheme/branch/semester
 * IDs. Resource context is derived from the signed-in profile and authorizes
 * optional subject/module IDs against its current subject tree.
 */
export async function createSupportRequestForUser(ctx: StudentSupportContext, raw: unknown): Promise<CreateSupportMutation> {
  const parsed = createSupportRequestSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, fieldErrors: supportFieldErrors(parsed.error) };

  let values: SupportRequestInsert;
  try {
    if (parsed.data.requestType === "RESOURCE_REQUEST") {
      const resource = await resourceInsert(ctx, parsed.data);
      if (!resource.ok) return resource;
      values = resource.values;
    } else {
      values = basicInsert(ctx, parsed.data);
    }
    const request = await createSupportRequest(ctx.db, values);
    return { ok: true, requestId: request.id };
  } catch (error) {
    // The RLS/database boundary intentionally provides no distinction between
    // a forged context and an unavailable private record.
    if (error instanceof DataError) return { ok: false, message: SUPPORT_MESSAGES.unavailable };
    return { ok: false, message: SUPPORT_MESSAGES.unavailable };
  }
}

function validatedAdminUpdate(raw: unknown): { ok: true; input: AdminSupportUpdateInput } | { ok: false; fieldErrors: SupportFieldErrors } {
  const parsed = adminSupportUpdateSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, fieldErrors: supportFieldErrors(parsed.error) };
  if (!canTransitionSupportStatus(parsed.data.expectedStatus, parsed.data.status)) {
    return { ok: false, fieldErrors: { status: SUPPORT_MESSAGES.invalidTransition } };
  }
  return { ok: true, input: parsed.data };
}

/** Admin update service; DB RLS and lifecycle trigger re-check this authorization/transition. */
export async function updateSupportRequestForAdmin(ctx: AdminSupportContext, raw: unknown): Promise<AdminSupportMutation> {
  const checked = validatedAdminUpdate(raw);
  if (!checked.ok) return checked;
  try {
    const result = await updateAdminSupportRequest(ctx.db, checked.input);
    return result ? { ok: true, requestId: result.id } : { ok: false, message: SUPPORT_MESSAGES.missing };
  } catch {
    return { ok: false, message: SUPPORT_MESSAGES.updateUnavailable };
  }
}
