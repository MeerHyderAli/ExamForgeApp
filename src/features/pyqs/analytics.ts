import { PYQ_EXAM_SESSION_LABELS, type PyqAnalyticsRow, type PyqExamSession } from "@/types";

export const PYQ_COVERAGE_THRESHOLDS = {
  limited: { min: 1, max: 2 },
  partial: { min: 3, max: 5 },
  good: { min: 6 },
} as const;

export type PyqCoverageStatus = "NO_DATA" | "LIMITED" | "PARTIAL" | "GOOD";

export interface PyqDistributionItem {
  value: string;
  label: string;
  count: number;
}

export interface PyqYearSessionDistributionItem extends PyqDistributionItem {
  year: number;
  session: string;
  sessionLabel: string;
}

export interface PyqCoverageInsight {
  totalPublishedPapers: number;
  classifiedPapers: number;
  unclassifiedPapers: number;
  coverageStatus: PyqCoverageStatus;
  years: PyqDistributionItem[];
  sessions: PyqDistributionItem[];
  yearSessions: PyqYearSessionDistributionItem[];
  branches: PyqDistributionItem[];
  schemes: PyqDistributionItem[];
  semesters: PyqDistributionItem[];
  subjects: PyqDistributionItem[];
  oldestYear: number | null;
  latestYear: number | null;
  yearRangeLabel: string;
  sessionCount: number;
  moduleCoverageSupported: false;
  moduleCoverageMessage: string;
  repeatedQuestionAnalysisSupported: false;
  repeatedQuestionAnalysisMessage: string;
  topicAnalysisSupported: false;
  topicAnalysisMessage: string;
}

export function pyqCoverageStatus(totalPublishedPapers: number): PyqCoverageStatus {
  if (totalPublishedPapers <= 0) return "NO_DATA";
  if (totalPublishedPapers <= PYQ_COVERAGE_THRESHOLDS.limited.max) return "LIMITED";
  if (totalPublishedPapers <= PYQ_COVERAGE_THRESHOLDS.partial.max) return "PARTIAL";
  return "GOOD";
}

export function pyqCoverageStatusLabel(status: PyqCoverageStatus): string {
  switch (status) {
    case "NO_DATA": return "No data";
    case "LIMITED": return "Limited";
    case "PARTIAL": return "Partial";
    case "GOOD": return "Good";
  }
}

export function pyqCoverageStatusDescription(status: PyqCoverageStatus): string {
  switch (status) {
    case "NO_DATA": return "No published PYQ papers are stored for this scope.";
    case "LIMITED": return "A small number of published PYQ papers are stored for this scope.";
    case "PARTIAL": return "Several published PYQ papers are stored for this scope.";
    case "GOOD": return "Many published PYQ papers are stored for this scope.";
  }
}

function sessionLabel(value: string): string {
  return value in PYQ_EXAM_SESSION_LABELS ? PYQ_EXAM_SESSION_LABELS[value as PyqExamSession] : value;
}

function items(rows: PyqAnalyticsRow[], facet: string): PyqDistributionItem[] {
  return rows
    .filter((row) => row.facet === facet && row.count > 0)
    .map((row) => ({ value: row.value, label: facet === "session" ? sessionLabel(row.value) : row.label, count: row.count }));
}

function summary(rows: PyqAnalyticsRow[], value: string): number {
  return rows.find((row) => row.facet === "summary" && row.value === value)?.count ?? 0;
}

export function buildPyqCoverageInsight(rows: PyqAnalyticsRow[]): PyqCoverageInsight {
  const years = items(rows, "year").sort((a, b) => Number(b.value) - Number(a.value));
  const sessions = items(rows, "session").sort((a, b) => sessionLabel(a.value).localeCompare(sessionLabel(b.value)));
  const yearSessions = items(rows, "year_session")
    .map((item) => {
      const [yearRaw, session] = item.value.split(":");
      const year = Number(yearRaw);
      return { ...item, year, session, sessionLabel: sessionLabel(session), label: `${year} · ${sessionLabel(session)}` };
    })
    .sort((a, b) => b.year - a.year || a.sessionLabel.localeCompare(b.sessionLabel));
  const numericYears = years.map((year) => Number(year.value)).filter(Number.isFinite);
  const latestYear = numericYears.length ? Math.max(...numericYears) : null;
  const oldestYear = numericYears.length ? Math.min(...numericYears) : null;
  const totalPublishedPapers = summary(rows, "total") || summary(rows, "total_published");
  const coverageStatus = pyqCoverageStatus(totalPublishedPapers);
  return {
    totalPublishedPapers,
    classifiedPapers: summary(rows, "classified"),
    unclassifiedPapers: summary(rows, "unclassified"),
    coverageStatus,
    years,
    sessions,
    yearSessions,
    branches: items(rows, "branch").sort((a, b) => b.count - a.count || a.label.localeCompare(b.label)),
    schemes: items(rows, "scheme").sort((a, b) => b.count - a.count || a.label.localeCompare(b.label)),
    semesters: items(rows, "semester").sort((a, b) => b.count - a.count || a.label.localeCompare(b.label)),
    subjects: items(rows, "subject").sort((a, b) => b.count - a.count || a.label.localeCompare(b.label)),
    oldestYear,
    latestYear,
    yearRangeLabel: oldestYear && latestYear ? (oldestYear === latestYear ? String(latestYear) : `${oldestYear}–${latestYear}`) : "No years available",
    sessionCount: sessions.length,
    moduleCoverageSupported: false,
    moduleCoverageMessage: "Module-level PYQ coverage is unavailable because stored PYQ files do not contain module-level classification.",
    repeatedQuestionAnalysisSupported: false,
    repeatedQuestionAnalysisMessage: "Exact normalized question repetition is available separately only for verified extracted questions; this paper-coverage card does not infer repeats from whole PDFs.",
    topicAnalysisSupported: false,
    topicAnalysisMessage: "Topic-level analysis is unavailable because ExamForge does not infer topics from filenames, question text, or AI extraction.",
  };
}

export function hasQuestionLevelPyqData(): true {
  return true;
}
