import { z } from "zod";

import { EXAM_SESSIONS, RESOURCE_REQUEST_TYPES, SUPPORT_REQUEST_PRIORITIES, SUPPORT_REQUEST_STATUSES, SUPPORT_REQUEST_TYPES } from "@/types";

const REQUIRED = "This field is required.";

const text = (label: string, max: number) =>
  z
    .string(REQUIRED)
    .trim()
    .transform((value) => value.replace(/\s+/g, " "))
    .pipe(z.string().min(1, `${label} is required.`).max(max, `${label} is too long.`));

const optionalText = (label: string, max: number) =>
  z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? null : value),
    z
      .string()
      .trim()
      .transform((value) => value.replace(/\s+/g, " "))
      .pipe(z.string().min(1, `${label} cannot be blank.`).max(max, `${label} is too long.`))
      .nullable()
  );

const optionalUuid = (label: string) =>
  z.preprocess((value) => (value === "" || value === undefined ? null : value), z.uuid(`Choose a valid ${label}.`).nullable());

const optionalYear = z.preprocess(
  (value) => (value === "" || value === undefined || value === null ? null : value),
  z.coerce.number().int("Year must be a whole number.").min(2000, "Enter a year from 2000 onwards.").max(2100, "Enter a year up to 2100.").nullable()
);

const noExtra = {
  bugExpectedBehavior: z.never().optional(),
  bugReproductionDetails: z.never().optional(),
  featureWhyUseful: z.never().optional(),
  resourceType: z.never().optional(),
  subjectId: z.never().optional(),
  moduleId: z.never().optional(),
  requestedSession: z.never().optional(),
  requestedYear: z.never().optional(),
};

const generalRequestSchema = z
  .object({
    requestType: z.enum(["ACCOUNT_HELP", "GENERAL_HELP"]),
    title: text("Title", 160),
    description: text("Description", 4000),
    ...noExtra,
  })
  .strict();

const bugRequestSchema = z
  .object({
    requestType: z.literal("BUG_REPORT"),
    title: text("Bug title", 160),
    whatHappened: text("What happened", 4000),
    bugExpectedBehavior: text("Expected behaviour", 2000),
    bugReproductionDetails: optionalText("Reproduction details", 4000),
  })
  .strict();

const featureRequestSchema = z
  .object({
    requestType: z.literal("FEATURE_REQUEST"),
    title: text("Feature title", 160),
    description: text("Description", 4000),
    featureWhyUseful: text("Why this helps", 2000),
  })
  .strict();

const resourceRequestSchema = z
  .object({
    requestType: z.literal("RESOURCE_REQUEST"),
    title: text("Request title", 160),
    description: text("Description", 4000),
    resourceType: z.enum(RESOURCE_REQUEST_TYPES, "Choose the resource you need."),
    subjectId: optionalUuid("subject"),
    moduleId: optionalUuid("module"),
    requestedSession: z.preprocess(
      (value) => (value === "" || value === undefined ? null : value),
      z.enum(EXAM_SESSIONS, "Choose a supported exam session.").nullable()
    ),
    requestedYear: optionalYear,
  })
  .strict()
  .superRefine((value, ctx) => {
    if (value.moduleId && !value.subjectId) {
      ctx.addIssue({ code: "custom", path: ["subjectId"], message: "Choose a subject before choosing a module." });
    }
  });

/** Closed, request-type-specific browser contract. No identity/staff fields exist here. */
export const createSupportRequestSchema = z.discriminatedUnion("requestType", [
  generalRequestSchema,
  bugRequestSchema,
  featureRequestSchema,
  resourceRequestSchema,
]);
export type CreateSupportRequestInput = z.infer<typeof createSupportRequestSchema>;

export const supportRequestIdSchema = z.uuid("That request is no longer valid.");

export const adminSupportUpdateSchema = z
  .object({
    requestId: supportRequestIdSchema,
    expectedStatus: z.enum(SUPPORT_REQUEST_STATUSES),
    status: z.enum(SUPPORT_REQUEST_STATUSES),
    priority: z.enum(SUPPORT_REQUEST_PRIORITIES),
    studentVisibleResponse: optionalText("Student-visible response", 4000),
    internalNote: optionalText("Internal note", 4000),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (value.status === "RESOLVED" && value.expectedStatus !== "RESOLVED" && !value.studentVisibleResponse) {
      ctx.addIssue({
        code: "custom",
        path: ["studentVisibleResponse"],
        message: "Add a student-visible resolution before marking this request resolved.",
      });
    }
  });
export type AdminSupportUpdateInput = z.infer<typeof adminSupportUpdateSchema>;

export type SupportField =
  | "requestType"
  | "title"
  | "description"
  | "whatHappened"
  | "bugExpectedBehavior"
  | "bugReproductionDetails"
  | "featureWhyUseful"
  | "resourceType"
  | "subjectId"
  | "moduleId"
  | "requestedSession"
  | "requestedYear"
  | "requestId"
  | "expectedStatus"
  | "status"
  | "priority"
  | "studentVisibleResponse"
  | "internalNote";

export type SupportFieldErrors = Partial<Record<SupportField, string>>;

export function supportFieldErrors(error: z.ZodError): SupportFieldErrors {
  const out: SupportFieldErrors = {};
  for (const issue of error.issues) {
    const root = issue.path[0];
    const key = typeof root === "string" ? (root as SupportField) : "description";
    if (!out[key]) out[key] = issue.message;
  }
  return out;
}

/** Query string contracts are intentionally separate from mutation contracts. */
export const studentRequestFiltersSchema = z
  .object({
    type: z.enum(SUPPORT_REQUEST_TYPES).optional(),
    status: z.enum(SUPPORT_REQUEST_STATUSES).optional(),
  })
  .strict();

export const adminRequestFiltersSchema = studentRequestFiltersSchema
  .extend({ priority: z.enum(SUPPORT_REQUEST_PRIORITIES).optional() })
  .strict();
