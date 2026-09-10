import { Badge } from "@/components/ui/badge";
import type { AcademicProfile } from "@/types";

export function StudyPlanHeader({ academic }: { academic: AcademicProfile | null }) {
  return (
    <header className="space-y-3">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Study Plan</h1>
        <p className="text-muted-foreground mt-1">What to study first, based on your quiz performance and study activity.</p>
      </div>
      <p className="text-muted-foreground flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
        {academic?.semester ? <Badge variant="secondary">Semester {academic.semester.number}</Badge> : null}
        <span>Rebuilt from your current-semester activity each time you open this page.</span>
      </p>
    </header>
  );
}
