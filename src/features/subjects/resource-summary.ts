import "server-only";

import { z } from "zod";

import { getMyStudyPlanWithProgress } from "@/features/study-progress/core";
import { countGeneratedAnswersForUser } from "@/lib/data/answers";
import { countPublishedQuestionsForProfile } from "@/lib/data/important-questions";
import { countPublishedPyqFiles, type StudentPyqFilters } from "@/lib/data/pyqs";
import { countPublishedDocumentsForProfile, type StudentScope } from "@/lib/data/student-documents";
import type { DbClient } from "@/lib/data/types";
import {
  answersHref,
  examPrepHref,
  importantQuestionsHref,
  studentCornerHref,
  studyPlanHref,
  subjectHubHref,
} from "@/lib/navigation/academic-context";
import type { Module, ProfileWithAcademics, SubjectWithModules } from "@/types";

export const SUBJECT_HUB_MESSAGES = {
  invalidSubject: "That subject is not available in your academic context.",
  unavailable: "This subject overview is temporarily unavailable. Please try again.",
} as const;

export interface SubjectHubAcademicLabels {
  schemeName: string | null;
  branchName: string | null;
  semesterNumber: number | null;
}

export interface SubjectHubResolvedContext {
  subject: SubjectWithModules;
  module: Module | null;
  scope: { subjectId: string; moduleId: string | null };
  academic: SubjectHubAcademicLabels;
}

export type SubjectHubResolveResult =
  | { ok: true; value: SubjectHubResolvedContext }
  | { ok: false; reason: "invalid_subject" | "unauthorized_subject" };

export interface SubjectResourceCount {
  count: number | null;
  status: "available" | "unavailable";
  scope: "subject" | "module";
  /** True when a module is selected but the underlying domain has no module relationship. */
  moduleUnsupported: boolean;
}

export interface StudyTaskSummary extends SubjectResourceCount {
  completedToday: number | null;
  nextTaskTitle: string | null;
}

export interface SubjectResourceSummary {
  subject: SubjectHubResolvedContext["subject"];
  module: Module | null;
  academic: SubjectHubAcademicLabels;
  notes: SubjectResourceCount;
  pyqs: SubjectResourceCount;
  importantQuestions: SubjectResourceCount;
  answers: SubjectResourceCount;
  studyPlan: StudyTaskSummary;
  examPrepAvailable: boolean;
  links: {
    notes: string;
    pyqs: string;
    importantQuestions: string;
    answers: string;
    examPrep: string;
    studyPlan: string;
  };
}

export interface SubjectResourceSummaryContext {
  db: DbClient;
  user: { id: string };
  profile: ProfileWithAcademics;
  now?: Date;
}

export interface SummaryDeps {
  countNotes: typeof countPublishedDocumentsForProfile;
  countPyqs: typeof countPublishedPyqFiles;
  countImportantQuestions: typeof countPublishedQuestionsForProfile;
  countAnswers: typeof countGeneratedAnswersForUser;
  getStudyPlan: typeof getMyStudyPlanWithProgress;
}

const DEFAULT_DEPS: SummaryDeps = {
  countNotes: countPublishedDocumentsForProfile,
  countPyqs: countPublishedPyqFiles,
  countImportantQuestions: countPublishedQuestionsForProfile,
  countAnswers: countGeneratedAnswersForUser,
  getStudyPlan: getMyStudyPlanWithProgress,
};

const uuid = z.uuid();

type ParamValue = string | string[] | undefined;
const first = (v: ParamValue) => (Array.isArray(v) ? v[0] : v);

function normalizedUuid(value: unknown): string | null {
  const parsed = uuid.safeParse(value);
  return parsed.success ? parsed.data.toLowerCase() : null;
}

export function resolveSubjectHubContext(params: {
  subjectId: unknown;
  searchParams?: Record<string, ParamValue>;
  subjects: readonly SubjectWithModules[];
  profile: Pick<ProfileWithAcademics, "scheme_id" | "branch_id" | "semester_id" | "academic">;
}): SubjectHubResolveResult {
  const subjectId = normalizedUuid(params.subjectId);
  if (!subjectId) return { ok: false, reason: "invalid_subject" };

  const subject = params.subjects.find(
    (s) =>
      s.id.toLowerCase() === subjectId &&
      s.is_active &&
      s.scheme_id === params.profile.scheme_id &&
      s.branch_id === params.profile.branch_id &&
      s.semester_id === params.profile.semester_id
  );
  if (!subject) return { ok: false, reason: "unauthorized_subject" };

  const moduleId = normalizedUuid(first(params.searchParams?.module));
  const selectedModule = moduleId ? subject.modules.find((m) => m.id.toLowerCase() === moduleId && m.is_active) ?? null : null;

  return {
    ok: true,
    value: {
      subject,
      module: selectedModule,
      scope: { subjectId: subject.id, moduleId: selectedModule?.id ?? null },
      academic: {
        schemeName: params.profile.academic?.scheme?.name ?? null,
        branchName: params.profile.academic?.branch?.name ?? null,
        semesterNumber: params.profile.academic?.semester?.number ?? null,
      },
    },
  };
}

function visibilityScope(profile: Pick<ProfileWithAcademics, "scheme_id" | "branch_id" | "semester_id">): StudentScope {
  return { scheme_id: profile.scheme_id, branch_id: profile.branch_id, semester_id: profile.semester_id };
}

function unavailable(scope: "subject" | "module", moduleUnsupported = false): SubjectResourceCount {
  return { count: null, status: "unavailable", scope, moduleUnsupported };
}

function available(count: number, scope: "subject" | "module", moduleUnsupported = false): SubjectResourceCount {
  return { count, status: "available", scope, moduleUnsupported };
}

export const buildSubjectHubHref = subjectHubHref;

export function buildSubjectHubLinks(params: {
  profile: Pick<ProfileWithAcademics, "scheme_id" | "branch_id" | "semester_id">;
  subjectId: string;
  moduleId: string | null;
}): SubjectResourceSummary["links"] {
  const pyqFilters: StudentPyqFilters = {
    branchId: params.profile.branch_id,
    schemeId: params.profile.scheme_id,
    semesterId: params.profile.semester_id,
    subjectId: params.subjectId,
  };
  const pyqHref = (() => {
    const p = new URLSearchParams();
    if (pyqFilters.branchId) p.set("branch", pyqFilters.branchId);
    if (pyqFilters.schemeId) p.set("scheme", pyqFilters.schemeId);
    if (pyqFilters.semesterId) p.set("semester", pyqFilters.semesterId);
    p.set("subject", params.subjectId);
    return `/pyqs?${p.toString()}`;
  })();

  return {
    notes: studentCornerHref(params.subjectId, params.moduleId),
    pyqs: pyqHref,
    importantQuestions: importantQuestionsHref(params.subjectId, params.moduleId),
    answers: answersHref(params.subjectId, params.moduleId),
    examPrep: examPrepHref(params.subjectId, params.moduleId),
    studyPlan: studyPlanHref(params.subjectId, params.moduleId),
  };
}

export async function loadSubjectResourceSummary(
  ctx: SubjectResourceSummaryContext,
  resolved: SubjectHubResolvedContext,
  deps: SummaryDeps = DEFAULT_DEPS
): Promise<SubjectResourceSummary> {
  const scope = visibilityScope(ctx.profile);
  const subjectId = resolved.subject.id;
  const moduleId = resolved.module?.id ?? null;
  const moduleScope = moduleId ? "module" : "subject";
  const links = buildSubjectHubLinks({ profile: ctx.profile, subjectId, moduleId });

  const noteFilters = moduleId
    ? { subjectId, moduleId }
    : { subjectId, includeSemesterWide: true };
  const pyqFilters: StudentPyqFilters = {
    branchId: ctx.profile.branch_id,
    schemeId: ctx.profile.scheme_id,
    semesterId: ctx.profile.semester_id,
    subjectId,
  };
  const questionFilters = moduleId ? { subjectId, moduleId } : { subjectId };

  const [notes, pyqs, importantQuestions, answers, studyPlan] = await Promise.all([
    deps.countNotes(ctx.db, scope, noteFilters).then((count) => available(count, moduleScope)).catch(() => unavailable(moduleScope)),
    deps.countPyqs(ctx.db, pyqFilters).then((count) => available(count, "subject", Boolean(moduleId))).catch(() => unavailable("subject", Boolean(moduleId))),
    deps.countImportantQuestions(ctx.db, scope, questionFilters).then((count) => available(count, moduleScope)).catch(() => unavailable(moduleScope)),
    deps.countAnswers(ctx.db, { userId: ctx.user.id, filters: { subjectId, ...(moduleId ? { moduleId } : {}) } }).then((count) => available(count, moduleScope)).catch(() => unavailable(moduleScope)),
    deps
      .getStudyPlan({ db: ctx.db, user: ctx.user, profile: ctx.profile, now: ctx.now }, { subjectId, moduleId })
      .then((result): StudyTaskSummary => {
        if (!result.ok) return { ...unavailable(moduleScope), completedToday: null, nextTaskTitle: null };
        return {
          ...available(result.value.plan.tasks.length, moduleScope),
          completedToday: result.value.completedTaskIds.length,
          nextTaskTitle: result.value.startHere?.title ?? result.value.allDoneFallback?.title ?? null,
        };
      })
      .catch((): StudyTaskSummary => ({ ...unavailable(moduleScope), completedToday: null, nextTaskTitle: null })),
  ]);

  return {
    subject: resolved.subject,
    module: resolved.module,
    academic: resolved.academic,
    notes,
    pyqs,
    importantQuestions,
    answers,
    studyPlan,
    examPrepAvailable: true,
    links,
  };
}

export function resourceCountText(kind: "notes" | "pyqs" | "importantQuestions" | "answers" | "studyPlan", count: SubjectResourceCount): string {
  if (count.status === "unavailable" || count.count === null) return "Temporarily unavailable";
  if (count.count === 0) {
    switch (kind) {
      case "notes":
        return count.scope === "module" ? "No published resources are currently available for this module." : "No published resources are currently available for this subject.";
      case "pyqs":
        return "No published PYQs are currently available for this subject.";
      case "importantQuestions":
        return "No published Important Questions are currently available.";
      case "answers":
        return "No answers are available in your library for this context.";
      case "studyPlan":
        return "No study tasks are currently available for this context.";
    }
  }
  switch (kind) {
    case "notes":
      return `${count.count} published ${count.count === 1 ? "resource" : "resources"}`;
    case "pyqs":
      return `${count.count} published ${count.count === 1 ? "paper" : "papers"}`;
    case "importantQuestions":
      return `${count.count} published ${count.count === 1 ? "question" : "questions"}`;
    case "answers":
      return `${count.count} available ${count.count === 1 ? "answer" : "answers"}`;
    case "studyPlan":
      return `${count.count} ${count.count === 1 ? "study task" : "study tasks"}`;
  }
}
