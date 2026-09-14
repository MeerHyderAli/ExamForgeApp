import { z } from "zod";

import { ACADEMIC_GRADES } from "./schemes";

const REQUIRED_MESSAGE = "This field is required.";
const normalText = (label: string, max: number) =>
  z
    .string(REQUIRED_MESSAGE)
    .trim()
    .transform((value) => value.replace(/\s+/g, " "))
    .pipe(z.string().min(1, `${label} is required.`).max(max, `${label} is too long.`));

const courseCodeSchema = z
  .string()
  .trim()
  .transform((value) => value.replace(/\s+/g, " ").toUpperCase() || null)
  .pipe(z.string().max(50, "Course code is too long.").nullable());

const gradeSchema = z
  .string(REQUIRED_MESSAGE)
  .trim()
  .transform((value) => value.toUpperCase())
  .pipe(z.enum(ACADEMIC_GRADES, "Choose a supported VTU 2022 grade."));

export const resultSubjectSchema = z
  .object({
    courseCode: courseCodeSchema,
    courseName: normalText("Course title", 160),
    credits: z.coerce.number("Credits are required.").int("Credits must be a whole number.").min(0, "Credits cannot be negative.").max(30, "Credits must be 30 or less."),
    grade: gradeSchema,
  })
  .strict()
  .superRefine((subject, ctx) => {
    if (["PP", "NP", "IC", "W"].includes(subject.grade)) {
      if (subject.credits !== 0) {
        ctx.addIssue({ code: "custom", path: ["credits"], message: `${subject.grade} is a non-credit or no-credit grade and must use 0 credits.` });
      }
    } else if (subject.credits === 0) {
      ctx.addIssue({ code: "custom", path: ["credits"], message: "A grade-bearing course needs at least 1 credit." });
    }
  });

export const resultBaseSchema = z
  .object({
    schemeId: z.uuid("Choose a valid scheme."),
    semesterNumber: z.coerce.number("Choose a semester.").int("Semester must be a whole number.").min(1, "Semester must be at least 1.").max(8, "Semester must be 8 or less."),
    subjects: z.array(resultSubjectSchema).min(1, "Add at least one course.").max(30, "A result can contain at most 30 courses."),
  })
  .strict();

export const createAcademicResultSchema = resultBaseSchema;
export type CreateAcademicResultInput = z.infer<typeof createAcademicResultSchema>;

export const updateAcademicResultSchema = resultBaseSchema
  .extend({
    resultId: z.uuid("That result is no longer valid."),
    expectedVersion: z.coerce.number().int().min(1),
  })
  .strict();
export type UpdateAcademicResultInput = z.infer<typeof updateAcademicResultSchema>;

export const resultIdSchema = z.uuid("That result is no longer valid.");
export const deleteAcademicResultSchema = z
  .object({
    resultId: resultIdSchema,
    expectedVersion: z.coerce.number().int().min(1),
  })
  .strict();

/** Client-only calculator input: current CGPA is deliberately not a saved result value. */
export const targetCalculatorSchema = z
  .object({
    currentCgpa: z.coerce.number("Current CGPA is required.").min(0, "Current CGPA cannot be negative.").max(10, "Current CGPA must be 10 or less."),
    completedCredits: z.coerce.number("Completed credits are required.").int("Completed credits must be a whole number.").min(0),
    plannedCredits: z.coerce.number("Planned credits are required.").int("Planned credits must be a whole number.").min(1, "Plan at least 1 future credit.").max(240, "Planned credits must be 240 or less."),
    targetCgpa: z.coerce.number("Target CGPA is required.").min(0, "Target CGPA cannot be negative.").max(10, "Target CGPA must be 10 or less."),
  })
  .strict();
export type TargetCalculatorInput = z.infer<typeof targetCalculatorSchema>;

export type ResultFieldErrors = Partial<Record<"schemeId" | "semesterNumber" | "subjects" | "resultId" | "expectedVersion", string>>;

export function resultFieldErrors(error: z.ZodError): ResultFieldErrors {
  const out: ResultFieldErrors = {};
  for (const issue of error.issues) {
    const root = issue.path[0];
    const key = root === "schemeId" || root === "semesterNumber" || root === "subjects" || root === "resultId" || root === "expectedVersion" ? root : "subjects";
    if (!out[key]) out[key] = issue.message;
  }
  return out;
}
