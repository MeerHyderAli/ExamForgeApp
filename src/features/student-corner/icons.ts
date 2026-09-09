import type { LucideIcon } from "lucide-react";
import { BookOpen, FileQuestion, FileText, Image as ImageIcon, Star } from "lucide-react";

import type { DocumentType } from "@/types/document";

import type { FileKind } from "./constants";

/** Icons for Student Corner categories / file kinds (UI-only companion of `constants.ts`). */
export const CATEGORY_ICONS: Record<DocumentType, LucideIcon> = {
  pyq: FileQuestion,
  important_questions: Star,
  syllabus: BookOpen,
};

export const FILE_KIND_ICONS: Record<FileKind, LucideIcon> = { pdf: FileText, image: ImageIcon };
