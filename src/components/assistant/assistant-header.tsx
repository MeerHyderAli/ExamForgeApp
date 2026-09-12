import { AcademicScopeLine } from "@/components/layout/academic-scope-line";
import { PageHeader } from "@/components/ui/page-header";
import type { AcademicProfile } from "@/types";

/** Title + the student's real academic scope line. */
export function AssistantHeader({ academic }: { academic: AcademicProfile | null }) {
  return (
    <PageHeader eyebrow="AI" title="AI Learning Assistant" description="Understand concepts, make sense of your performance and readiness, and decide what to study next — grounded in your own ExamForge data.">
      <AcademicScopeLine academic={academic} />
    </PageHeader>
  );
}
