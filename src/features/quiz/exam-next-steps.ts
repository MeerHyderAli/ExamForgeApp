import { classifyPerformance } from "@/features/performance/metrics";
import type { PerformanceStatus } from "@/features/performance/types";

/**
 * Post-exam guidance reuses the Phase 12 classification thresholds
 * (strong ≥75, average ≥50, needs work <50, insufficient data <5 questions)
 * so the result screen never disagrees with /performance.
 */
export interface ExamNextStep {
  href: string;
  label: string;
  description: string;
}

export const EXAM_STATUS_COPY: Record<PerformanceStatus, { label: string; message: string }> = {
  strong: { label: "Strong", message: "Excellent — you know this module well. Review the few mistakes, then move on." },
  average: { label: "Average", message: "Good foundation. Go through the missed questions and their explanations." },
  needs_improvement: { label: "Needs work", message: "Focus on this module before your next attempt." },
  insufficient_data: { label: "Not enough data", message: "Answer more questions for a reliable status." },
};

export function examStatus(total: number, score: number): PerformanceStatus {
  return classifyPerformance(total, total > 0 ? (score / total) * 100 : null);
}

export function examNextSteps(status: PerformanceStatus, subjectId: string, moduleId: string): ExamNextStep[] {
  const practice = { href: `/quiz?mode=exam&subject=${encodeURIComponent(subjectId)}&module=${encodeURIComponent(moduleId)}`, label: "Take another exam", description: "Same module, new questions." };
  const iq = { href: "/important-questions", label: "Review Important Questions", description: "Likely exam questions for your subjects." };
  const plan = { href: "/study-plan", label: "Open Study Plan", description: "Your prioritised modules for this week." };
  const corner = { href: `/student-corner?subject=${encodeURIComponent(subjectId)}`, label: "Study this module", description: "Notes and resources for the subject." };
  if (status === "strong") return [practice, iq, plan];
  return [corner, iq, plan];
}
