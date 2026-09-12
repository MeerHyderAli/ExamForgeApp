import { AcademicScopeLine } from "@/components/layout/academic-scope-line";
import { PageHeader } from "@/components/ui/page-header";
import type { AcademicProfile } from "@/types";

/** Title + the student's real academic scope line. */
export function ExamPrepHeader({ academic }: { academic: AcademicProfile | null }) {
  return (
    <PageHeader eyebrow="Workspace" title="Exam Preparation" description="Pick a subject and module, then move through questions, material, practice and review in one place.">
      <AcademicScopeLine academic={academic} />
    </PageHeader>
  );
}
