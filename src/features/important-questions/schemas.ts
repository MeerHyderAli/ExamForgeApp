import { z } from "zod";

import { PUBLICATION_STATUSES } from "@/types/document";
import {
  IMPORTANT_QUESTION_MARKS,
  IMPORTANT_QUESTION_MAX_LENGTH,
  IMPORTANT_QUESTION_PRIORITIES,
  IMPORTANT_QUESTION_SOURCE_TYPES,
} from "@/types/important-question";

/**
 * Important-question input schemas (Phase 11C). `source_type` is
 * deliberately absent from every admin-facing schema: manual creation
 * always sets `admin_manual` server-side; generation sets `ai_generated`.
 */

const uuid = z.string().uuid();

/** Empty strings from <select>/<input> become undefined. */
const optionalUuid = z.preprocess((v) => (v === "" || v === null ? undefined : v), uuid.optional());

export const marksSchema = z.preprocess(
  (v) => (v === "" || v === null || v === undefined ? null : typeof v === "string" ? Number(v) : v),
  z
    .number({ message: "Marks must be a number." })
    .int("Marks must be a whole number.")
    .refine((m) => (IMPORTANT_QUESTION_MARKS as readonly number[]).includes(m), {
      message: `Marks must be one of ${IMPORTANT_QUESTION_MARKS.join(", ")}.`,
    })
    .nullable()
);

export const questionTextSchema = z
  .string({ message: "Question is required." })
  .trim()
  .min(10, "Question must be at least 10 characters.")
  .max(IMPORTANT_QUESTION_MAX_LENGTH, `Question must be at most ${IMPORTANT_QUESTION_MAX_LENGTH} characters.`);

export const prioritySchema = z.enum(IMPORTANT_QUESTION_PRIORITIES, { message: "Choose a priority." });
export const sourceTypeSchema = z.enum(IMPORTANT_QUESTION_SOURCE_TYPES);
export const questionPublicationSchema = z.enum(PUBLICATION_STATUSES);

export const createImportantQuestionSchema = z
  .object({
    schemeId: uuid,
    branchId: uuid,
    semesterId: uuid,
    subjectId: uuid,
    moduleId: uuid,
    question: questionTextSchema,
    marks: marksSchema,
    priority: prioritySchema,
    publicationStatus: z.enum(["draft", "published"]).default("draft"),
    adminNotes: z.preprocess((v) => (v === "" ? null : v), z.string().trim().max(1000).nullable().optional()),
  })
  .strict(); // rejects sourceType / generationRunId / aiConfidence injection

export type CreateImportantQuestionInput = z.infer<typeof createImportantQuestionSchema>;

export const updateImportantQuestionSchema = z
  .object({
    id: uuid,
    question: questionTextSchema.optional(),
    marks: marksSchema.optional(),
    priority: prioritySchema.optional(),
    moduleId: uuid.optional(),
    adminNotes: z.preprocess((v) => (v === "" ? null : v), z.string().trim().max(1000).nullable().optional()),
    publicationStatus: questionPublicationSchema.optional(),
  })
  .strict();

export type UpdateImportantQuestionInput = z.infer<typeof updateImportantQuestionSchema>;

export const questionIdSchema = z.object({ id: uuid }).strict();

export const bulkStatusSchema = z
  .object({
    ids: z.array(uuid).min(1).max(200),
    status: z.enum(["published", "archived", "draft"]),
  })
  .strict();

export const bulkDeleteDraftsSchema = z.object({ ids: z.array(uuid).min(1).max(200) }).strict();

/** draft → published|archived; published → archived|draft (unpublish); archived → draft (restore for review). */
export const QUESTION_TRANSITIONS: Record<(typeof PUBLICATION_STATUSES)[number], readonly (typeof PUBLICATION_STATUSES)[number][]> = {
  draft: ["published", "archived"],
  published: ["archived", "draft"],
  archived: ["draft"],
};

export const adminQuestionFiltersSchema = z.object({
  scheme: optionalUuid,
  branch: optionalUuid,
  semester: optionalUuid,
  subject: optionalUuid,
  module: optionalUuid,
  priority: z.preprocess((v) => (v === "" ? undefined : v), prioritySchema.optional()),
  status: z.preprocess((v) => (v === "" ? undefined : v), questionPublicationSchema.optional()),
  source: z.preprocess((v) => (v === "" ? undefined : v), sourceTypeSchema.optional()),
  run: optionalUuid,
  q: z.preprocess((v) => (typeof v === "string" ? v.trim().slice(0, 100) : undefined), z.string().optional()),
});

export type AdminQuestionFilters = z.infer<typeof adminQuestionFiltersSchema>;

// ------------------------------------------------------------ generation

export const generationSourcesSchema = z
  .object({
    schemeId: uuid,
    branchId: uuid,
    semesterId: uuid,
    subjectId: uuid,
  })
  .strict();

export const generateImportantQuestionsSchema = generationSourcesSchema
  .extend({
    syllabusDocumentIds: z.array(uuid).min(1, "Select at least one syllabus document.").max(10),
    pyqDocumentIds: z.array(uuid).min(1, "Select at least one question paper.").max(20),
    /** Explicit "Generate Again" after the identical-generation notice. */
    force: z.boolean().default(false),
  })
  .strict();

export type GenerateImportantQuestionsInput = z.infer<typeof generateImportantQuestionsSchema>;

// --------------------------------------------------------------- student

export const studentQuestionFiltersSchema = z
  .object({
    subjectId: uuid.optional(),
    moduleId: uuid.optional(),
    priority: prioritySchema.optional(),
    marks: z.number().int().refine((m) => (IMPORTANT_QUESTION_MARKS as readonly number[]).includes(m)).optional(),
    limit: z.number().int().min(1).max(500).optional(),
  })
  .strict();

export type StudentQuestionFilters = z.infer<typeof studentQuestionFiltersSchema>;
