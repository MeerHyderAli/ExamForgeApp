import type { Scheme } from "@/types";

/**
 * The only VTU rule set encoded in this phase. A database scheme must match
 * this registry exactly before any grade or GPA rule is applied. This keeps a
 * new/incomplete academic-data row from accidentally inheriting 2022 rules.
 *
 * Source: VTU, Regulations (Award of Bachelor of Engineering/Technology
 * Degree) Regulations, 2022, final 02 May 2023, clauses 22OB 6.1, 6.2, 6.6
 * and 6.7. The full authority and scope notes live in
 * docs/ACADEMIC-UTILITIES.md.
 */
export const VTU_BE_BTECH_2022_SCHEME_KEY = "vtu-be-btech-2022" as const;

export const ACADEMIC_GRADES = ["O", "A+", "A", "B+", "B", "C", "P", "F", "DX", "AU", "AB", "PP", "NP", "IC", "W"] as const;
export type AcademicGrade = (typeof ACADEMIC_GRADES)[number];

export const ACADEMIC_GRADE_LABELS: Record<AcademicGrade, string> = {
  O: "Outstanding",
  "A+": "Excellent",
  A: "Very Good",
  "B+": "Good",
  B: "Above Average",
  C: "Average",
  P: "Pass",
  F: "Fail",
  DX: "Attendance/CIE requirement not met",
  AU: "Satisfactory in an audit course",
  AB: "Absent for the course",
  PP: "Passed in a non-credit course",
  NP: "Not passed in a non-credit course",
  IC: "Incomplete",
  W: "Dropped or withdrawn",
};

export type GradeCalculationTreatment = "weighted" | "excluded" | "needs_resolution";

export interface GradeRule {
  readonly gradePoint: number | null;
  /** How the grade behaves in a semester SGPA calculation. */
  readonly sgpa: GradeCalculationTreatment;
  /** How the grade behaves in a cumulative CGPA calculation. */
  readonly cgpa: GradeCalculationTreatment;
}

export interface AcademicSchemeRule {
  readonly key: typeof VTU_BE_BTECH_2022_SCHEME_KEY;
  readonly displayName: string;
  readonly maxSemesterNumber: number;
  readonly grades: Readonly<Record<AcademicGrade, GradeRule>>;
  readonly cgpaPercentageMultiplier: number | null;
  readonly authority: {
    readonly title: string;
    readonly url: string;
    readonly publishedOn: string;
    readonly clauses: readonly string[];
  };
}

const WEIGHTED = (gradePoint: number): GradeRule => ({ gradePoint, sgpa: "weighted", cgpa: "weighted" });

/**
 * `DX` expressly has no CGPA credits under 22OB 6.2, but the regulation does
 * not give this app a safe standalone SGPA treatment for an unresolved term.
 * We therefore preserve it as a fact, exclude it only from the cumulative
 * denominator, and make the SGPA unavailable until the record is resolved.
 * `AB` and `IC` also require a later official outcome before this utility can
 * calculate a GPA. Audit/non-credit placeholders are excluded exactly as
 * stated by the regulation.
 */
export const VTU_BE_BTECH_2022_RULE: AcademicSchemeRule = {
  key: VTU_BE_BTECH_2022_SCHEME_KEY,
  displayName: "VTU B.E./B.Tech. 2022 Scheme",
  maxSemesterNumber: 8,
  grades: {
    O: WEIGHTED(10),
    "A+": WEIGHTED(9),
    A: WEIGHTED(8),
    "B+": WEIGHTED(7),
    B: WEIGHTED(6),
    C: WEIGHTED(5),
    P: WEIGHTED(4),
    F: WEIGHTED(0),
    DX: { gradePoint: 0, sgpa: "needs_resolution", cgpa: "excluded" },
    AU: { gradePoint: 0, sgpa: "excluded", cgpa: "excluded" },
    AB: { gradePoint: null, sgpa: "needs_resolution", cgpa: "needs_resolution" },
    PP: { gradePoint: 0, sgpa: "excluded", cgpa: "excluded" },
    NP: { gradePoint: 0, sgpa: "excluded", cgpa: "excluded" },
    IC: { gradePoint: null, sgpa: "needs_resolution", cgpa: "needs_resolution" },
    W: { gradePoint: null, sgpa: "excluded", cgpa: "excluded" },
  },
  // Clause 22OB 6.7 says this conversion "may be used" for employment /
  // higher studies. It is not a substitute for an official grade card.
  cgpaPercentageMultiplier: 10,
  authority: {
    title: "VTU (Award of Bachelor of Engineering/Technology Degree) Regulations, 2022",
    url: "https://vtu.ac.in/wp-content/uploads/2023/05/Regulations-Clr-BE-BTECH-2022-611-02052023.pdf",
    publishedOn: "2023-05-02",
    clauses: ["22OB 1.1–1.2", "22OB 2.22–2.23", "22OB 6.1–6.2", "22OB 6.6–6.7"],
  },
};

/** The data needed to select a rule; no UI or database client is involved. */
export type SchemeIdentity = Pick<Scheme, "id" | "name" | "year">;

/**
 * Public calculators do not query a student's account or academic data. This
 * is the registry identity for their one documented rule set; it is not a
 * database foreign key and cannot be used to save a result.
 */
export const PUBLIC_VTU_BE_BTECH_2022_SCHEME: SchemeIdentity = {
  id: VTU_BE_BTECH_2022_SCHEME_KEY,
  name: "2022 Scheme",
  year: 2022,
};

/**
 * Explicit, intentionally narrow registry lookup. The seeded `2022 Scheme`
 * record denotes the B.E./B.Tech. 2022 scheme; every other row is unsupported
 * until a separate authoritative rule record is added and documented.
 */
export function getAcademicSchemeRule(scheme: SchemeIdentity): AcademicSchemeRule | null {
  return scheme.year === 2022 && scheme.name.trim() === "2022 Scheme" ? VTU_BE_BTECH_2022_RULE : null;
}

export function isAcademicGrade(value: string): value is AcademicGrade {
  return (ACADEMIC_GRADES as readonly string[]).includes(value);
}
