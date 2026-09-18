import { z } from "zod";

/**
 * Academic Catalog admin validation (Phase 32).
 *
 * The database is the ultimate source of truth — every rule here is also a
 * constraint (unique names/codes, semester range, credits range, composite
 * FKs). These schemas give friendly, field-level messages BEFORE the write
 * and normalise input; the DB still rejects anything that slips through.
 */

const uuid = z.string().uuid("Please make a selection.");
const blankToUndefined = (v: unknown) => (v == null || (typeof v === "string" && v.trim() === "") ? undefined : v);

/** VTU-style branch code: 2–10 uppercase letters/digits (matches branches_code_format). */
export const BRANCH_CODE_RE = /^[A-Z0-9]{2,10}$/;

export const SEMESTER_NUMBER_MIN = 1;
export const SEMESTER_NUMBER_MAX = 12;
export const SCHEME_YEAR_MIN = 2000;
export const SCHEME_YEAR_MAX = 2100;
export const SUBJECT_CREDITS_MIN = 0;
export const SUBJECT_CREDITS_MAX = 30;
export const MODULE_NUMBER_MIN = 1;
export const MODULE_NUMBER_MAX = 50;

const name = (max: number) =>
  z.string().trim().min(1, "This field is required.").max(max, `Must be at most ${max} characters.`);

const optionalYear = z.preprocess(
  blankToUndefined,
  z.coerce
    .number({ message: "Enter a valid year." })
    .int("Enter a valid year.")
    .min(SCHEME_YEAR_MIN, `Year must be ${SCHEME_YEAR_MIN} or later.`)
    .max(SCHEME_YEAR_MAX, `Year must be ${SCHEME_YEAR_MAX} or earlier.`)
    .nullish()
);

const optionalCredits = z.preprocess(
  blankToUndefined,
  z.coerce
    .number({ message: "Enter valid credits." })
    .int("Credits must be a whole number.")
    .min(SUBJECT_CREDITS_MIN, `Credits cannot be negative.`)
    .max(SUBJECT_CREDITS_MAX, `Credits must be at most ${SUBJECT_CREDITS_MAX}.`)
    .nullish()
);

const optionalCode = (validate?: (code: string) => boolean, message?: string) =>
  z.preprocess(
    blankToUndefined,
    z
      .string()
      .trim()
      .max(20, "Code must be at most 20 characters.")
      .refine((c) => !validate || validate(c), message ?? "Invalid code.")
      .nullish()
  );

// ---- Schemes ----
export const createSchemeSchema = z.object({
  name: name(120),
  year: optionalYear,
  isActive: z.coerce.boolean().optional(),
});
export const updateSchemeSchema = createSchemeSchema.extend({ id: uuid });

// ---- Branches ----
export const createBranchSchema = z.object({
  name: name(120),
  code: z
    .string()
    .trim()
    .min(2, "Code must be 2–10 characters.")
    .max(10, "Code must be 2–10 characters.")
    .transform((c) => c.toUpperCase())
    .refine((c) => BRANCH_CODE_RE.test(c), "Use 2–10 letters or digits (e.g. CSE, AIML)."),
  isActive: z.coerce.boolean().optional(),
});
export const updateBranchSchema = createBranchSchema.extend({ id: uuid });

// ---- Semesters ----
export const createSemesterSchema = z.object({
  schemeId: uuid,
  branchId: uuid,
  number: z.coerce
    .number({ message: "Enter a semester number." })
    .int("Semester must be a whole number.")
    .min(SEMESTER_NUMBER_MIN, `Semester must be between ${SEMESTER_NUMBER_MIN} and ${SEMESTER_NUMBER_MAX}.`)
    .max(SEMESTER_NUMBER_MAX, `Semester must be between ${SEMESTER_NUMBER_MIN} and ${SEMESTER_NUMBER_MAX}.`),
  isActive: z.coerce.boolean().optional(),
});
export const updateSemesterSchema = z.object({
  id: uuid,
  number: createSemesterSchema.shape.number,
  isActive: z.coerce.boolean().optional(),
});

// ---- Subjects ----
export const createSubjectSchema = z.object({
  schemeId: uuid,
  branchId: uuid,
  semesterId: uuid,
  name: name(200),
  code: optionalCode(),
  credits: optionalCredits,
  isActive: z.coerce.boolean().optional(),
});
export const updateSubjectSchema = z.object({
  id: uuid,
  name: name(200),
  code: optionalCode(),
  credits: optionalCredits,
  isActive: z.coerce.boolean().optional(),
});

// ---- Modules ----
export const createModuleSchema = z.object({
  subjectId: uuid,
  name: name(200),
  number: z.coerce
    .number({ message: "Enter a module number." })
    .int("Module number must be a whole number.")
    .min(MODULE_NUMBER_MIN, `Module number must be between ${MODULE_NUMBER_MIN} and ${MODULE_NUMBER_MAX}.`)
    .max(MODULE_NUMBER_MAX, `Module number must be between ${MODULE_NUMBER_MIN} and ${MODULE_NUMBER_MAX}.`),
  isActive: z.coerce.boolean().optional(),
});
export const updateModuleSchema = z.object({
  id: uuid,
  name: name(200),
  number: createModuleSchema.shape.number,
  isActive: z.coerce.boolean().optional(),
});

export const reorderModulesSchema = z.object({
  subjectId: uuid,
  orderedIds: z.array(uuid).min(1, "Provide the module order."),
});

export const archiveSchema = z.object({ id: uuid, isActive: z.coerce.boolean() });

/** The five catalog entity kinds a delete/dependency check can target. */
export const ACADEMIC_ENTITY_KINDS = ["scheme", "branch", "semester", "subject", "module"] as const;
export type AcademicEntityKind = (typeof ACADEMIC_ENTITY_KINDS)[number];
export const academicEntitySchema = z.object({
  kind: z.enum(ACADEMIC_ENTITY_KINDS),
  id: uuid,
});
export type AcademicEntityInput = z.infer<typeof academicEntitySchema>;

/**
 * Friendly labels for the dependent kinds returned by the DB dependency check.
 * Kept here (client-safe, no server-only imports) so the admin delete dialog
 * can render them without pulling the server data layer into the client bundle.
 */
export const DEPENDENT_LABELS: Record<string, string> = {
  semesters: "semesters",
  subjects: "subjects",
  modules: "modules",
  profiles: "student profiles",
  documents: "resource documents",
  question_generations: "question generation runs",
  important_questions: "important questions",
  academic_results: "student results",
  support_requests: "support requests",
  answers: "AI answers",
  quizzes: "quizzes",
  study_progress: "study progress records",
};

export type CreateSchemeInput = z.infer<typeof createSchemeSchema>;
export type CreateBranchInput = z.infer<typeof createBranchSchema>;
export type CreateSemesterInput = z.infer<typeof createSemesterSchema>;
export type CreateSubjectInput = z.infer<typeof createSubjectSchema>;
export type CreateModuleInput = z.infer<typeof createModuleSchema>;

export type CatalogFieldErrors = Record<string, string>;

export function toCatalogFieldErrors(error: z.ZodError): CatalogFieldErrors {
  const out: CatalogFieldErrors = {};
  for (const issue of error.issues) {
    const key = issue.path[0];
    if (typeof key === "string" && !(key in out)) out[key] = issue.message;
  }
  return out;
}
