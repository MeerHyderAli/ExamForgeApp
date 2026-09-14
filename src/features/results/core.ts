import {
  getAcademicSchemeRule,
  isAcademicGrade,
  type AcademicGrade,
  type AcademicSchemeRule,
  type GradeCalculationTreatment,
  type SchemeIdentity,
} from "./schemes";

/** Student-supplied course facts. Derived GPA values are never accepted here. */
export interface ResultSubjectFact {
  readonly courseCode?: string | null;
  readonly courseName: string;
  readonly credits: number;
  readonly grade: string;
}

export interface SemesterResultFact {
  readonly semesterNumber: number;
  readonly subjects: readonly ResultSubjectFact[];
}

export type CalculationErrorCode =
  | "UNSUPPORTED_SCHEME"
  | "INVALID_SUBJECT"
  | "INVALID_SEMESTER"
  | "DUPLICATE_SEMESTER"
  | "NO_CALCULABLE_CREDITS"
  | "GRADE_NEEDS_RESOLUTION"
  | "INVALID_CGPA"
  | "INVALID_SEMESTER_GPA"
  | "INVALID_TARGET_INPUT"
  | "UNREACHABLE_TARGET";

export interface CalculationError {
  readonly ok: false;
  readonly code: CalculationErrorCode;
  readonly message: string;
  readonly grades?: readonly string[];
}

export interface CalculationSuccess<T> {
  readonly ok: true;
  readonly value: T;
}

export type CalculationResult<T> = CalculationSuccess<T> | CalculationError;

export interface GpaCalculation {
  /** Rounded to two decimal places for display, per 22OB 6.6. */
  readonly gpa: number;
  /** Sum of Ci × Gi, retained for an exact weighted cumulative calculation. */
  readonly qualityPoints: number;
  /** Credits which entered this specific calculation. */
  readonly includedCredits: number;
  /** Grades such as AU / PP that were deliberately left out. */
  readonly excludedSubjects: number;
  /** An F contributes 0 points, but is still a fact the view can surface. */
  readonly hasFailedCourses: boolean;
}

export interface AcademicSummary {
  readonly schemeKey: string;
  readonly semesterResults: readonly {
    readonly semesterNumber: number;
    readonly calculation: CalculationResult<GpaCalculation>;
  }[];
  readonly cumulative: CalculationResult<GpaCalculation>;
}

export interface CgpaTargetPlan {
  readonly targetCgpa: number;
  readonly currentCgpa: number;
  readonly completedCredits: number;
  readonly plannedCredits: number;
  readonly requiredAverage: number;
  readonly bestPossibleCgpa: number;
  readonly alreadyAtTarget: boolean;
}

const MAX_COURSE_CREDITS = 30;

function failure(code: CalculationErrorCode, message: string, grades?: readonly string[]): CalculationError {
  return grades ? { ok: false, code, message, grades } : { ok: false, code, message };
}

function roundToTwo(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function ruleFor(scheme: SchemeIdentity): CalculationResult<AcademicSchemeRule> {
  const rule = getAcademicSchemeRule(scheme);
  return rule
    ? { ok: true, value: rule }
    : failure("UNSUPPORTED_SCHEME", "This scheme does not have an authoritative GPA rule in ExamForge yet.");
}

function validSubject(subject: ResultSubjectFact): boolean {
  return (
    typeof subject.courseName === "string" &&
    subject.courseName.trim().length > 0 &&
    Number.isInteger(subject.credits) &&
    subject.credits >= 0 &&
    subject.credits <= MAX_COURSE_CREDITS &&
    typeof subject.grade === "string" &&
    isAcademicGrade(subject.grade)
  );
}

function creditShapeIsValid(subject: ResultSubjectFact): boolean {
  // 22OB 6.2 calls PP/NP non-credit and IC/W no-credit placeholders.
  if (["PP", "NP", "IC", "W"].includes(subject.grade)) return subject.credits === 0;
  // Other grades represent a course and should retain its positive credit.
  return subject.credits > 0;
}

type CalculationKind = "sgpa" | "cgpa";

function calculateWithRule(
  rule: AcademicSchemeRule,
  subjects: readonly ResultSubjectFact[],
  kind: CalculationKind
): CalculationResult<GpaCalculation> {
  if (subjects.length === 0) {
    return failure("NO_CALCULABLE_CREDITS", "Add at least one course before calculating a GPA.");
  }

  for (const subject of subjects) {
    if (!validSubject(subject) || !creditShapeIsValid(subject)) {
      return failure("INVALID_SUBJECT", "Each course needs a supported grade and a valid credit value.");
    }
  }

  const unresolved = subjects
    .filter((subject) => rule.grades[subject.grade as AcademicGrade][kind] === "needs_resolution")
    .map((subject) => subject.grade);
  if (unresolved.length > 0) {
    return failure(
      "GRADE_NEEDS_RESOLUTION",
      kind === "sgpa"
        ? "This semester has a special grade that needs an official outcome before its SGPA can be calculated."
        : "This record has a special grade that needs an official outcome before its CGPA can be calculated.",
      [...new Set(unresolved)]
    );
  }

  let qualityPoints = 0;
  let includedCredits = 0;
  let excludedSubjects = 0;
  let hasFailedCourses = false;

  for (const subject of subjects) {
    const grade = subject.grade as AcademicGrade;
    const gradeRule = rule.grades[grade];
    const treatment: GradeCalculationTreatment = gradeRule[kind];
    if (treatment === "excluded") {
      excludedSubjects++;
      continue;
    }

    // `needs_resolution` was handled above. A non-null point is guaranteed
    // for every remaining weighted 2022 grade.
    const gradePoint = gradeRule.gradePoint;
    if (gradePoint === null) {
      return failure("GRADE_NEEDS_RESOLUTION", "This course does not yet have a GPA-bearing grade.", [grade]);
    }
    qualityPoints += subject.credits * gradePoint;
    includedCredits += subject.credits;
    if (grade === "F") hasFailedCourses = true;
  }

  if (includedCredits === 0) {
    return failure("NO_CALCULABLE_CREDITS", "This record has no GPA-bearing course credits.");
  }

  return {
    ok: true,
    value: {
      gpa: roundToTwo(qualityPoints / includedCredits),
      qualityPoints,
      includedCredits,
      excludedSubjects,
      hasFailedCourses,
    },
  };
}

/** Pure, scheme-aware SGPA. It never derives a grade from marks. */
export function calculateSgpa(scheme: SchemeIdentity, subjects: readonly ResultSubjectFact[]): CalculationResult<GpaCalculation> {
  const lookup = ruleFor(scheme);
  return lookup.ok ? calculateWithRule(lookup.value, subjects, "sgpa") : lookup;
}

/**
 * Pure, scheme-aware CGPA from the complete current set of subject facts.
 * This uses total quality points and credits — never an unweighted average of
 * already-rounded semester SGPAs.
 */
export function calculateCgpa(scheme: SchemeIdentity, subjects: readonly ResultSubjectFact[]): CalculationResult<GpaCalculation> {
  const lookup = ruleFor(scheme);
  return lookup.ok ? calculateWithRule(lookup.value, subjects, "cgpa") : lookup;
}

/**
 * Credit-weighted CGPA from already-issued semester SGPAs. This is used by
 * the standalone calculator when only grade-card SGPA values are available;
 * saved results instead use their more precise subject facts above.
 */
export function calculateCgpaFromSemesterGpas(
  scheme: SchemeIdentity,
  semesters: readonly { readonly sgpa: number; readonly credits: number }[]
): CalculationResult<GpaCalculation> {
  const lookup = ruleFor(scheme);
  if (!lookup.ok) return lookup;
  if (semesters.length === 0) return failure("NO_CALCULABLE_CREDITS", "Add at least one semester before calculating CGPA.");

  let qualityPoints = 0;
  let includedCredits = 0;
  for (const semester of semesters) {
    if (!Number.isFinite(semester.sgpa) || semester.sgpa < 0 || semester.sgpa > 10 || !Number.isInteger(semester.credits) || semester.credits < 1 || semester.credits > 30) {
      return failure("INVALID_SEMESTER_GPA", "Each semester needs an SGPA from 0 to 10 and 1 to 30 whole credits.");
    }
    qualityPoints += semester.sgpa * semester.credits;
    includedCredits += semester.credits;
  }

  return {
    ok: true,
    value: {
      gpa: roundToTwo(qualityPoints / includedCredits),
      qualityPoints,
      includedCredits,
      excludedSubjects: 0,
      hasFailedCourses: false,
    },
  };
}

/** A reusable term-by-term and cumulative summary for a single scheme. */
export function calculateAcademicSummary(scheme: SchemeIdentity, semesters: readonly SemesterResultFact[]): CalculationResult<AcademicSummary> {
  const lookup = ruleFor(scheme);
  if (!lookup.ok) return lookup;

  const numbers = new Set<number>();
  for (const semester of semesters) {
    if (!Number.isInteger(semester.semesterNumber) || semester.semesterNumber < 1 || semester.semesterNumber > lookup.value.maxSemesterNumber) {
      return failure("INVALID_SEMESTER", `Semester must be between 1 and ${lookup.value.maxSemesterNumber} for this scheme.`);
    }
    if (numbers.has(semester.semesterNumber)) {
      return failure("DUPLICATE_SEMESTER", "Only one current record can be used for each semester.");
    }
    numbers.add(semester.semesterNumber);
  }

  const ordered = [...semesters].sort((a, b) => a.semesterNumber - b.semesterNumber);
  const semesterResults = ordered.map((semester) => ({
    semesterNumber: semester.semesterNumber,
    calculation: calculateWithRule(lookup.value, semester.subjects, "sgpa"),
  }));
  const cumulative = calculateWithRule(lookup.value, ordered.flatMap((semester) => semester.subjects), "cgpa");

  return {
    ok: true,
    value: { schemeKey: lookup.value.key, semesterResults, cumulative },
  };
}

/**
 * VTU 2022 clause 22OB 6.7 conversion. The regulation says it "may be used"
 * for employment/higher studies; this result is an aid and not certification.
 */
export function convertCgpaToPercentage(scheme: SchemeIdentity, cgpa: number): CalculationResult<number> {
  const lookup = ruleFor(scheme);
  if (!lookup.ok) return lookup;
  if (!Number.isFinite(cgpa) || cgpa < 0 || cgpa > 10) {
    return failure("INVALID_CGPA", "CGPA must be a number from 0 to 10.");
  }
  if (lookup.value.cgpaPercentageMultiplier === null) {
    return failure("UNSUPPORTED_SCHEME", "This scheme has no authoritative CGPA-to-percentage conversion in ExamForge.");
  }
  return { ok: true, value: roundToTwo(cgpa * lookup.value.cgpaPercentageMultiplier) };
}

/**
 * Plans the weighted average required over a known future-credit total. Pass
 * exact (unrounded) `currentQualityPoints` from `GpaCalculation` where it is
 * available; calculator users can derive it from their entered current CGPA.
 */
export function planCgpaTarget(
  scheme: SchemeIdentity,
  input: {
    readonly currentQualityPoints: number;
    readonly completedCredits: number;
    readonly plannedCredits: number;
    readonly targetCgpa: number;
  }
): CalculationResult<CgpaTargetPlan> {
  const lookup = ruleFor(scheme);
  if (!lookup.ok) return lookup;

  const { currentQualityPoints, completedCredits, plannedCredits, targetCgpa } = input;
  if (
    !Number.isFinite(currentQualityPoints) ||
    !Number.isInteger(completedCredits) ||
    !Number.isInteger(plannedCredits) ||
    !Number.isFinite(targetCgpa) ||
    completedCredits < 0 ||
    plannedCredits <= 0 ||
    targetCgpa < 0 ||
    targetCgpa > 10 ||
    currentQualityPoints < 0 ||
    currentQualityPoints > completedCredits * 10
  ) {
    return failure("INVALID_TARGET_INPUT", "Enter valid completed credits, planned credits, current result, and a target from 0 to 10.");
  }

  const currentCgpa = completedCredits === 0 ? 0 : currentQualityPoints / completedCredits;
  const totalCredits = completedCredits + plannedCredits;
  const requiredAverage = (targetCgpa * totalCredits - currentQualityPoints) / plannedCredits;
  const bestPossibleCgpa = (currentQualityPoints + plannedCredits * 10) / totalCredits;

  if (requiredAverage > 10 + Number.EPSILON) {
    return failure("UNREACHABLE_TARGET", "That target cannot be reached with the planned credits at a maximum grade point of 10.");
  }

  return {
    ok: true,
    value: {
      targetCgpa,
      currentCgpa: roundToTwo(currentCgpa),
      completedCredits,
      plannedCredits,
      requiredAverage: roundToTwo(Math.max(0, requiredAverage)),
      bestPossibleCgpa: roundToTwo(bestPossibleCgpa),
      alreadyAtTarget: currentCgpa >= targetCgpa,
    },
  };
}

/** Convenience for the standalone target calculator, where a user knows CGPA rather than quality points. */
export function planCgpaTargetFromCurrentCgpa(
  scheme: SchemeIdentity,
  input: { readonly currentCgpa: number; readonly completedCredits: number; readonly plannedCredits: number; readonly targetCgpa: number }
): CalculationResult<CgpaTargetPlan> {
  if (!Number.isFinite(input.currentCgpa) || input.currentCgpa < 0 || input.currentCgpa > 10) {
    return failure("INVALID_CGPA", "Current CGPA must be a number from 0 to 10.");
  }
  if (input.completedCredits === 0 && input.currentCgpa !== 0) {
    return failure("INVALID_TARGET_INPUT", "Use a current CGPA of 0 when no GPA-bearing credits are completed.");
  }
  return planCgpaTarget(scheme, { ...input, currentQualityPoints: input.currentCgpa * input.completedCredits });
}
