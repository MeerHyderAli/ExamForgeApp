import { z } from "zod";

import {
  PUBLICATION_STATUSES,
  PYQ_EXAM_SESSION_LABELS,
  PYQ_EXAM_SESSIONS,
  PYQ_EXAM_YEAR_MAX,
  PYQ_EXAM_YEAR_MIN,
  type PyqExamSession,
} from "@/types";

export { PYQ_EXAM_SESSION_LABELS, PYQ_EXAM_SESSIONS, PYQ_EXAM_YEAR_MAX, PYQ_EXAM_YEAR_MIN };

export const PYQ_UPLOAD_LIMITS = {
  maxZipBytes: 20 * 1024 * 1024,
  maxExtractedBytes: 60 * 1024 * 1024,
  maxFiles: 60,
  maxIndividualFileBytes: 20 * 1024 * 1024,
  maxCompressionRatio: 20,
  maxNestingDepth: 3,
  maxMultiPdfFiles: 60,
} as const;

export const PYQ_UPLOAD_LIMIT_LABELS = {
  maxZip: "20 MB ZIP",
  maxExtracted: "60 MB extracted total",
  maxFiles: "60 files",
  maxIndividual: "20 MB per PDF",
  maxCompressionRatio: "20:1 compression ratio",
  maxNestingDepth: "3 path segments",
} as const;

const uuid = z.string().uuid();
const optionalUuid = z.preprocess((v) => (v === "" || v == null ? null : v), uuid.nullable());
const optionalText = (max: number) =>
  z.preprocess((v) => {
    if (typeof v !== "string") return null;
    const trimmed = v.trim();
    return trimmed ? trimmed : null;
  }, z.string().max(max).nullable());

export const pyqExamSessionSchema = z.enum(PYQ_EXAM_SESSIONS);
export const pyqPublicationStatusSchema = z.enum(PUBLICATION_STATUSES);

function normalizeQuerySession(value: unknown): unknown {
  if (typeof value !== "string") return value;
  const normalized = value.trim().toLowerCase().replace(/[\s-]+/g, "_");
  const aliases: Record<string, PyqExamSession> = {
    january: "jan",
    jan: "jan",
    june: "jun",
    jun: "jun",
    july: "jul",
    jul: "jul",
    december: "dec",
    dec: "dec",
    other: "other",
  };
  return aliases[normalized] ?? normalized;
}

export const pyqQueryExamSessionSchema = z.preprocess(normalizeQuerySession, pyqExamSessionSchema);

export const createPyqCollectionSchema = z.object({
  branchId: uuid,
  examYear: z.coerce.number().int().min(PYQ_EXAM_YEAR_MIN).max(PYQ_EXAM_YEAR_MAX),
  examSession: pyqExamSessionSchema,
  title: z.string().trim().min(3).max(180),
  description: optionalText(2000),
});

export const collectionIdSchema = z.object({ collectionId: uuid });
export const pyqFileIdSchema = z.object({ fileId: uuid });

export const updatePyqCollectionSchema = collectionIdSchema.extend({
  title: z.string().trim().min(3).max(180),
  description: optionalText(2000),
});

export const setPyqCollectionStatusSchema = collectionIdSchema.extend({ status: pyqPublicationStatusSchema });
export const setPyqFileStatusSchema = pyqFileIdSchema.extend({ status: pyqPublicationStatusSchema });

export const updatePyqFileMetadataSchema = pyqFileIdSchema.extend({
  title: optionalText(180),
  subjectCode: optionalText(40),
  sourceName: optionalText(120),
  description: optionalText(2000),
  schemeId: optionalUuid,
  semesterId: optionalUuid,
  subjectId: optionalUuid,
});

export const studentPyqQuerySchema = z.object({
  branch: z.string().uuid().optional(),
  year: z.coerce.number().int().min(PYQ_EXAM_YEAR_MIN).max(PYQ_EXAM_YEAR_MAX).optional(),
  session: pyqQueryExamSessionSchema.optional(),
  scheme: z.string().uuid().optional(),
  semester: z.string().uuid().optional(),
  subject: z.string().uuid().optional(),
  code: z.string().trim().max(40).optional(),
  collection: z.string().uuid().optional(),
  paper: z.string().uuid().optional(),
  page: z.coerce.number().int().min(1).max(1000).optional(),
});

export function examSessionLabel(session: string): string {
  return session in PYQ_EXAM_SESSION_LABELS
    ? PYQ_EXAM_SESSION_LABELS[session as PyqExamSession]
    : session;
}
