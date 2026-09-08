import { z } from "zod";

import {
  DOCUMENT_STATUSES,
  DOCUMENT_TYPES,
  EXAM_MONTHS,
  EXAM_YEAR_MAX,
  EXAM_YEAR_MIN,
} from "@/types";

/**
 * Admin document validation (Phase 11A). The const arrays in `@/types` are
 * the single source of truth; the same values are CHECK-constrained in the
 * database.
 */

/** Upload ceiling in bytes. Override with DOCUMENT_MAX_UPLOAD_MB (1–100). */
export const DEFAULT_MAX_UPLOAD_MB = 20;
export function getMaxUploadBytes(raw: string | undefined = process.env.DOCUMENT_MAX_UPLOAD_MB): number {
  const mb = Number(raw);
  const safe = Number.isInteger(mb) && mb >= 1 && mb <= 100 ? mb : DEFAULT_MAX_UPLOAD_MB;
  return safe * 1024 * 1024;
}

export const PDF_MIME = "application/pdf";

export const documentTypeSchema = z.enum(DOCUMENT_TYPES);
export const documentStatusSchema = z.enum(DOCUMENT_STATUSES);
export const examMonthSchema = z.enum(EXAM_MONTHS);
export const examYearSchema = z.coerce.number().int().min(EXAM_YEAR_MIN).max(EXAM_YEAR_MAX);

const uuid = z.string().uuid("Please make a selection.");

const academicContext = {
  schemeId: uuid,
  branchId: uuid,
  semesterId: uuid,
  subjectId: uuid,
};

/** Form fields (everything except the file bytes). */
export const uploadDocumentSchema = z
  .object({
    ...academicContext,
    documentType: documentTypeSchema,
    examMonth: z.preprocess((v) => (v === "" || v == null ? undefined : v), examMonthSchema.optional()),
    examYear: z.preprocess((v) => (v === "" || v == null ? undefined : v), examYearSchema.optional()),
  })
  .superRefine((v, ctx) => {
    if (v.documentType === "question_paper") {
      if (!v.examMonth) ctx.addIssue({ code: "custom", path: ["examMonth"], message: "Exam month is required for question papers." });
      if (v.examYear === undefined) ctx.addIssue({ code: "custom", path: ["examYear"], message: "Exam year is required for question papers." });
    }
  })
  .transform(({ examMonth, examYear, ...rest }) =>
    rest.documentType === "question_paper"
      ? { ...rest, documentType: "question_paper" as const, examMonth: examMonth!, examYear: examYear! }
      : { ...rest, documentType: "syllabus" as const, examMonth: null, examYear: null }
  );

export type UploadDocumentInput = z.infer<typeof uploadDocumentSchema>;

export const deleteDocumentSchema = z.object({ documentId: uuid });

export const documentFiltersSchema = z.object({
  scheme: z.string().uuid().optional(),
  branch: z.string().uuid().optional(),
  semester: z.string().uuid().optional(),
  subject: z.string().uuid().optional(),
  type: documentTypeSchema.optional(),
  status: documentStatusSchema.optional(),
});
export type DocumentFiltersInput = z.infer<typeof documentFiltersSchema>;

export interface UploadFieldErrors {
  schemeId?: string;
  branchId?: string;
  semesterId?: string;
  subjectId?: string;
  documentType?: string;
  examMonth?: string;
  examYear?: string;
  file?: string;
}

/** %PDF- magic bytes. Checked server-side in addition to extension + MIME. */
const PDF_SIGNATURE = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d]);

export interface FileCheck {
  name: string;
  type: string;
  size: number;
  /** First bytes of the file (at least 5). */
  head: Uint8Array;
}

/** Returns an error message, or null when the file looks like a valid PDF. */
export function validatePdfFile(file: FileCheck, maxBytes: number): string | null {
  const name = file.name.trim();
  if (!name || file.size === 0) return "Please choose a PDF file.";
  if (!/\.pdf$/i.test(name)) return "Only PDF files are accepted.";
  if (file.type && file.type !== PDF_MIME && file.type !== "application/x-pdf") return "Only PDF files are accepted.";
  if (file.size > maxBytes) return `File is too large. Maximum size is ${Math.floor(maxBytes / (1024 * 1024))} MB.`;
  if (file.head.length < PDF_SIGNATURE.length || PDF_SIGNATURE.some((b, i) => file.head[i] !== b))
    return "This file does not appear to be a valid PDF.";
  return null;
}

/** Original filename kept for display only — trimmed and bounded, never used for storage paths. */
export function sanitizeFileName(name: string): string {
  const cleaned = name.replace(/[\u0000-\u001f\u007f]/g, "").trim();
  return (cleaned || "document.pdf").slice(0, 255);
}
