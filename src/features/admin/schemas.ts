import { z } from "zod";

import {
  DOCUMENT_TYPES,
  DOCX_MIME,
  RESOURCE_ACCESS_LEVELS,
  type DocumentMimeType,
  type DocumentType,
  EXAM_SESSIONS,
  EXAM_YEAR_MAX,
  EXAM_YEAR_MIN,
  PROCESSING_STATUSES,
  PUBLICATION_STATUSES,
  type PublicationStatus,
  SOURCE_TYPES,
} from "@/types";

/**
 * Admin document validation (Phase 11A / 11A.1). The const arrays in
 * `@/types` are the single source of truth; the same values and scope rules
 * are CHECK-constrained in the database. Everything here is UX-agnostic and
 * authoritative — the client form only mirrors it.
 */

// Configurable ceiling for PDFs (DOCUMENT_MAX_UPLOAD_MB, default 20) — shared with next.config.ts.
export { DEFAULT_MAX_UPLOAD_MB, getMaxUploadBytes, getMaxUploadMb } from "@/lib/storage/upload-limit";

export const PDF_MIME = "application/pdf";
/** Images are capped independently of the PDF limit. */
export const IMAGE_MAX_BYTES = 10 * 1024 * 1024;

export const documentTypeSchema = z.enum(DOCUMENT_TYPES);
export const resourceAccessSchema = z.enum(RESOURCE_ACCESS_LEVELS);
export const publicationStatusSchema = z.enum(PUBLICATION_STATUSES);
export const processingStatusSchema = z.enum(PROCESSING_STATUSES);
export const examSessionSchema = z.enum(EXAM_SESSIONS);
export const sourceTypeSchema = z.enum(SOURCE_TYPES);
export const examYearSchema = z.coerce.number().int().min(EXAM_YEAR_MIN).max(EXAM_YEAR_MAX);

const uuid = z.string().uuid("Please make a selection.");
const blankToUndefined = (v: unknown) => (v == null || (typeof v === "string" && v.trim() === "") ? undefined : v);
const optionalUuid = z.preprocess(blankToUndefined, uuid.optional());
const optionalText = (max: number) =>
  z.preprocess(blankToUndefined, z.string().trim().max(max, `Must be at most ${max} characters.`).optional());

/** Form fields (everything except the file bytes). */
export const uploadDocumentSchema = z
  .object({
    documentType: documentTypeSchema,
    resourceAccess: z.preprocess(blankToUndefined, resourceAccessSchema.default("CORE")),
    schemeId: uuid,
    branchId: uuid,
    semesterId: uuid,
    subjectId: optionalUuid,
    moduleId: optionalUuid,
    title: z.string().trim().min(1, "Title is required.").max(200, "Title must be at most 200 characters."),
    description: optionalText(2000),
    adminNotes: optionalText(4000),
    sourceType: z.preprocess(blankToUndefined, sourceTypeSchema.default("unknown")),
    sourceName: optionalText(200),
    sourceUrl: z.preprocess(
      blankToUndefined,
      z.string().trim().max(2048).url("Enter a valid http(s) URL.").regex(/^https?:\/\//i, "Enter a valid http(s) URL.").optional()
    ),
    examSession: z.preprocess(blankToUndefined, examSessionSchema.optional()),
    examYear: z.preprocess(blankToUndefined, examYearSchema.optional()),
    /** Checkbox: "on" / "true" / "1" → true; absent → type default. */
    analysisEnabled: z.preprocess(
      (v) => (v == null || v === "" ? undefined : v === true || v === "on" || v === "true" || v === "1"),
      z.boolean().optional()
    ),
  })
  .superRefine((v, ctx) => {
    // Scope rules — identical to document_sources_scope_matches_type + module_requires_subject.
    if (v.documentType === "syllabus") {
      if (v.subjectId) ctx.addIssue({ code: "custom", path: ["subjectId"], message: "A syllabus covers the whole semester; do not choose a subject." });
      if (v.moduleId) ctx.addIssue({ code: "custom", path: ["moduleId"], message: "A syllabus cannot be assigned to a module." });
    }
    if (v.documentType === "pyq" && v.moduleId)
      ctx.addIssue({ code: "custom", path: ["moduleId"], message: "Question papers cannot be assigned to a module." });
    if (v.moduleId && !v.subjectId)
      ctx.addIssue({ code: "custom", path: ["moduleId"], message: "Choose the subject the module belongs to." });
    if (v.documentType !== "pyq") {
      if (v.examSession) ctx.addIssue({ code: "custom", path: ["examSession"], message: "Exam session only applies to question papers." });
      if (v.examYear !== undefined) ctx.addIssue({ code: "custom", path: ["examYear"], message: "Exam year only applies to question papers." });
    }
  })
  .transform((v) => ({
    documentType: v.documentType,
    resourceAccess: v.resourceAccess,
    schemeId: v.schemeId,
    branchId: v.branchId,
    semesterId: v.semesterId,
    subjectId: v.documentType === "syllabus" ? null : (v.subjectId ?? null),
    moduleId: v.documentType === "important_questions" ? (v.moduleId ?? null) : null,
    title: v.title,
    description: v.description ?? null,
    adminNotes: v.adminNotes ?? null,
    sourceType: v.sourceType,
    sourceName: v.sourceName ?? null,
    sourceUrl: v.sourceUrl ?? null,
    examSession: v.documentType === "pyq" ? (v.examSession ?? null) : null,
    examYear: v.documentType === "pyq" ? (v.examYear ?? null) : null,
    analysisEnabled: v.analysisEnabled ?? defaultAnalysisEnabled(v.documentType),
  }));

export type UploadDocumentInput = z.infer<typeof uploadDocumentSchema>;

/** Directly uploaded important questions need no extraction/AI pass. */
export function defaultAnalysisEnabled(type: DocumentType): boolean {
  return type !== "important_questions";
}

/**
 * Publication lifecycle (Phase 11D adds restore). Archived documents are
 * restored to DRAFT — never straight to published — so an admin reviews
 * them before students can see them again. Extraction data is kept.
 */
export const PUBLICATION_TRANSITIONS: Record<PublicationStatus, readonly PublicationStatus[]> = {
  draft: ["published", "archived"],
  published: ["archived"],
  archived: ["draft"],
};

export function canTransitionPublication(from: PublicationStatus, to: PublicationStatus): boolean {
  return PUBLICATION_TRANSITIONS[from].includes(to);
}

export const documentIdSchema = z.object({ documentId: uuid });
export const setPublicationStatusSchema = z.object({
  documentId: uuid,
  status: z.enum(["draft", "published", "archived"]),
});
export const deleteDocumentSchema = z.object({ documentId: uuid }).strict();

export const documentFiltersSchema = z.object({
  scheme: z.string().uuid().optional(),
  branch: z.string().uuid().optional(),
  semester: z.string().uuid().optional(),
  subject: z.string().uuid().optional(),
  type: documentTypeSchema.optional(),
  publication: publicationStatusSchema.optional(),
  processing: processingStatusSchema.optional(),
});
export type DocumentFiltersInput = z.infer<typeof documentFiltersSchema>;

export interface UploadFieldErrors {
  documentType?: string;
  resourceAccess?: string;
  schemeId?: string;
  branchId?: string;
  semesterId?: string;
  subjectId?: string;
  moduleId?: string;
  title?: string;
  description?: string;
  adminNotes?: string;
  sourceType?: string;
  sourceName?: string;
  sourceUrl?: string;
  examSession?: string;
  examYear?: string;
  analysisEnabled?: string;
  file?: string;
}

// --------------------------------------------------------------------- files

const SIGNATURES: { mime: DocumentMimeType; ext: RegExp; magic: number[]; label: string }[] = [
  { mime: "application/pdf", ext: /\.pdf$/i, magic: [0x25, 0x50, 0x44, 0x46, 0x2d], label: "PDF" }, // %PDF-
  // DOCX is a ZIP container (PK\x03\x04); the OOXML structure is verified again by the extractor.
  { mime: DOCX_MIME, ext: /\.docx$/i, magic: [0x50, 0x4b, 0x03, 0x04], label: "DOCX" },
  { mime: "image/jpeg", ext: /\.(jpe?g)$/i, magic: [0xff, 0xd8, 0xff], label: "image" },
  { mime: "image/png", ext: /\.png$/i, magic: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], label: "image" },
];
const MIME_ALIASES: Record<string, DocumentMimeType> = {
  "application/pdf": "application/pdf",
  "application/x-pdf": "application/pdf",
  [DOCX_MIME]: DOCX_MIME,
  // Browsers occasionally label .docx generically; the magic bytes + extension still decide.
  "application/octet-stream": DOCX_MIME,
  "application/zip": DOCX_MIME,
  "image/jpeg": "image/jpeg",
  "image/jpg": "image/jpeg",
  "image/pjpeg": "image/jpeg",
  "image/png": "image/png",
};
export const ACCEPTED_FILE_TYPES_LABEL = "PDF, DOCX, PNG, JPG, JPEG";
/** `accept` attribute for the upload input. */
export const ACCEPTED_FILE_TYPES_ATTR = `.pdf,.docx,.png,.jpg,.jpeg,application/pdf,${DOCX_MIME},image/png,image/jpeg`;

export interface FileCheck {
  name: string;
  type: string;
  size: number;
  /** First bytes of the file (at least 8). */
  head: Uint8Array;
}

export interface FileLimits {
  /** Applies to PDF and DOCX. */
  pdfMaxBytes: number;
  imageMaxBytes: number;
}

const isDocument = (mime: DocumentMimeType) => mime === "application/pdf" || mime === DOCX_MIME;

export type FileValidation = { ok: true; mime: DocumentMimeType } | { ok: false; error: string };

const mb = (bytes: number) => Math.floor(bytes / (1024 * 1024));

/**
 * Server-authoritative file check: extension, declared MIME (when present)
 * and magic bytes must all agree on ONE allowed type, and the size must fit
 * that type's limit. Returns the canonical MIME to store.
 */
export function validateDocumentFile(file: FileCheck, limits: FileLimits): FileValidation {
  const name = file.name.trim();
  if (!name || file.size === 0) return { ok: false, error: `Please choose a ${ACCEPTED_FILE_TYPES_LABEL} file.` };
  const byExt = SIGNATURES.find((s) => s.ext.test(name));
  if (!byExt) return { ok: false, error: `Only ${ACCEPTED_FILE_TYPES_LABEL} files are accepted.` };
  const declared = file.type ? MIME_ALIASES[file.type.toLowerCase()] : byExt.mime;
  // Generic aliases (octet-stream/zip) are only tolerated for .docx.
  const declaredOk = declared === byExt.mime || (byExt.mime === DOCX_MIME && declared === DOCX_MIME);
  if (!declared || !declaredOk) return { ok: false, error: `Only ${ACCEPTED_FILE_TYPES_LABEL} files are accepted.` };
  if (file.head.length < byExt.magic.length || byExt.magic.some((b, i) => file.head[i] !== b))
    return { ok: false, error: `This file does not appear to be a valid ${byExt.label}.` };
  const max = isDocument(byExt.mime) ? limits.pdfMaxBytes : limits.imageMaxBytes;
  if (file.size > max)
    return { ok: false, error: `File is too large. Maximum size is ${mb(max)} MB for ${isDocument(byExt.mime) ? "documents" : "images"}.` };
  return { ok: true, mime: byExt.mime };
}

/** Original filename kept for admin reference only — trimmed and bounded, never used for storage paths. */
export function sanitizeFileName(name: string): string {
  const cleaned = name.replace(/[\u0000-\u001f\u007f]/g, "").trim();
  return (cleaned || "document").slice(0, 255);
}
