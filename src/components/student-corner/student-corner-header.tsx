import { AcademicScopeLine } from "@/components/layout/academic-scope-line";
import { PageHeader } from "@/components/ui/page-header";
import type { AcademicProfile } from "@/types";

/** Title + the student's real academic scope line. */
export function StudentCornerHeader({ academic }: { academic: AcademicProfile | null }) {
  return (
    <PageHeader eyebrow="Resources" title="Student Corner" description="Syllabus, previous year papers and important questions for your semester.">
      <AcademicScopeLine academic={academic} />
    </PageHeader>
  );
}
