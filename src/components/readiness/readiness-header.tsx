import { AcademicScopeLine } from "@/components/layout/academic-scope-line";
import { PageHeader } from "@/components/ui/page-header";
import type { AcademicProfile } from "@/types";

/** Title + the student's real academic scope line. */
export function ReadinessHeader({ academic }: { academic: AcademicProfile | null }) {
  return (
    <PageHeader eyebrow="Readiness" title="Exam Readiness" description="See where you stand before your exams — and what to revise first. Based on your completed quizzes, module coverage and recent trend.">
      <AcademicScopeLine academic={academic} />
    </PageHeader>
  );
}
