import { DOCUMENT_TYPES, type DocumentType } from "@/types/document";

/**
 * Student Corner presentation mapping — the only place document types are
 * turned into student-facing labels. Backed by the real `document_type`
 * CHECK values (`DOCUMENT_TYPES`); no invented categories. "Study
 * materials"/"Other" from the brief have no database type yet and are
 * intentionally NOT shown as empty categories. Icons live in `./icons.ts`
 * (UI-only, keeps this module usable in server/test contexts).
 */
export interface ResourceCategory {
  type: DocumentType;
  /** Filter pill label. */
  label: string;
  /** Badge on a card. */
  badge: string;
  description: string;
  /** Empty-state sentence for this category. */
  emptyMessage: string;
}

export const RESOURCE_CATEGORIES: readonly ResourceCategory[] = [
  {
    type: "pyq",
    label: "Previous Year Papers",
    badge: "Previous Year Paper",
    description: "Past VTU question papers for your subjects.",
    emptyMessage: "No previous year papers available yet.",
  },
  {
    type: "important_questions",
    label: "Important Questions",
    badge: "Important Questions",
    description: "Curated question banks by subject and module.",
    emptyMessage: "No important questions available yet.",
  },
  {
    type: "syllabus",
    label: "Syllabus",
    badge: "Syllabus",
    description: "Official semester and subject syllabi.",
    emptyMessage: "No syllabus documents available yet.",
  },
];

for (const t of DOCUMENT_TYPES) {
  if (!RESOURCE_CATEGORIES.some((c) => c.type === t)) throw new Error(`Missing Student Corner category for ${t}`);
}

export function categoryFor(type: DocumentType): ResourceCategory {
  return RESOURCE_CATEGORIES.find((c) => c.type === type) ?? RESOURCE_CATEGORIES[0]!;
}

export type FileKind = "pdf" | "image";

export function fileKind(mimeType: string): FileKind {
  return mimeType.startsWith("image/") ? "image" : "pdf";
}

export const FILE_KIND_LABELS: Record<FileKind, string> = { pdf: "PDF", image: "Image" };
