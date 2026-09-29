import { pyqHref } from "@/features/pyqs/core";
import { answersHref, buildAcademicHref, CONTEXT_ROUTES, importantQuestionsHref, subjectHubHref } from "@/lib/navigation/academic-context";
import type { PyqExamSession } from "@/types";
import type { DocumentType } from "@/types/document";

import type { AcademicSearchResultType } from "./types";

export interface AcademicSearchDestinationInput {
  type: AcademicSearchResultType;
  id: string;
  subjectId?: string | null;
  moduleId?: string | null;
  branchId?: string | null;
  schemeId?: string | null;
  semesterId?: string | null;
  examYear?: number | null;
  examSession?: PyqExamSession | null;
  documentType?: DocumentType | null;
}

/**
 * Single routing table for search results. All destinations are existing
 * canonical student routes; search never invents a duplicate detail page.
 */
export function getAcademicSearchDestination(input: AcademicSearchDestinationInput): string {
  switch (input.type) {
    case "subject":
      return subjectHubHref(input.id);
    case "note":
      return buildAcademicHref(CONTEXT_ROUTES.studentCorner, { subjectId: input.subjectId ?? null, moduleId: input.moduleId ?? null }, { type: input.documentType ?? undefined });
    case "pyq":
      return pyqHref({
        branchId: input.branchId ?? null,
        schemeId: input.schemeId ?? null,
        semesterId: input.semesterId ?? null,
        subjectId: input.subjectId ?? null,
        examYear: input.examYear ?? null,
        examSession: input.examSession ?? null,
        selectedPaperId: input.id,
      });
    case "important-question":
      return importantQuestionsHref(input.subjectId ?? null, input.moduleId ?? null);
    case "answer":
      // `/answers/[id]` is the existing canonical detail route for a single
      // owned answer. Fall back to the library context only if an id is absent
      // (which should never happen for valid search results).
      return input.id ? `/answers/${input.id}` : answersHref(input.subjectId ?? null, input.moduleId ?? null);
  }
}

export function isInternalAcademicDestination(href: string): boolean {
  return href.startsWith("/") && !href.startsWith("//") && !/[\u0000-\u001f\u007f]/.test(href);
}
